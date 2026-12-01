import { randomInt } from 'node:crypto';
import { statSync } from 'node:fs';
import {
  appliquerCommande,
  cloner,
  compilerParams,
  creerMonde,
  horlogeDeJeu,
  reprendre,
  step,
  verifierInvariants,
  type Action,
  type Commande,
  type Etat,
  type Params,
  type ResultatCommande,
} from '@magnatte/simulation';
import { getNumber, type EtatServeur, type Registry, type VariableValues } from '@magnatte/shared';
import { ecrireMeta, lireMeta, transaction, type Base } from './db.js';
import { journaliser, purgerJournal } from './journal.js';
import type { Trace } from './trace.js';
import type { SortieLog } from './journalisation.js';
import { creerCopie, listerCopies } from './sauvegardes.js';
import {
  chargerDernierSnapshot,
  compterSnapshots,
  dernierSnapshot,
  ecrireSnapshot,
  supprimerSnapshots,
  type InfoSnapshot,
} from './snapshots.js';

export interface OptionsMoteur {
  db: Base;
  /** Fichier de la base (pour en mesurer la taille) ; `null` en mémoire. */
  fichierBase: string | null;
  dossierCopies: string;
  registre: Registry;
  /** Horloge réelle injectée (ms depuis l'époque Unix). */
  maintenant: () => number;
  /** Horloge monotone pour mesurer la durée des ticks (ms). */
  chrono?: () => number;
  log: SortieLog;
  /** Tampon de trace du menu Debug (facultatif : les tests peuvent s'en passer). */
  trace?: Trace;
}

const FENETRE_DUREE_TICK = 60;

/**
 * Moteur côté serveur : fait avancer la simulation d'un tick par période réelle, relit les variables à
 * chaque tick, écrit snapshots et copies, et reprend après un arrêt sans rattraper le temps perdu.
 */
export class Moteur {
  etat: Etat;
  registre: Registry;
  private valeursActives: VariableValues;
  private params: Params;
  private parametresPour: Registry | null = null;
  private minuteur: NodeJS.Timeout | undefined;
  private dernierTickMs: number;
  private dernierSnapshotMs: number;
  private derniereCopieMs: number;
  private readonly durees: number[] = [];
  erreursTick = 0;
  /** Appelé après chaque tick (diffusion de l'état aux joueurs). */
  surTick: (() => void) | null = null;
  readonly demarreLe: number;

  private readonly db: Base;
  private readonly chrono: () => number;

  constructor(private readonly options: OptionsMoteur) {
    this.db = options.db;
    this.chrono = options.chrono ?? (() => performance.now());
    this.registre = options.registre;
    this.valeursActives = { ...options.registre.values };
    this.demarreLe = options.maintenant();
    this.dernierTickMs = this.demarreLe;

    const charge = chargerDernierSnapshot(this.db, (m) => options.log.erreur(m));
    if (charge === null) {
      this.params = this.compiler();
      this.etat = creerMonde(getNumber(this.registre, 'monde.graine'), this.params, this.demarreLe);
      options.log.info(`Nouveau monde créé (graine ${this.etat.graine}).`);
      this.ecrireSnapshotMonde();
    } else {
      this.etat = reprendre(charge.etat, this.demarreLe);
      this.params = this.compiler();
      options.log.info(
        `Monde repris au tick ${this.etat.tick} (snapshot du ${new Date(charge.info.creeLe).toISOString()}), sans rattraper le temps perdu.`,
      );
      journaliser(this.db, this.demarreLe, 'reprise', 'serveur', { tick: this.etat.tick });
      options.trace?.serveur(
        'persistance',
        'reprise',
        `Monde repris au tick ${this.etat.tick} (snapshot du ${new Date(charge.info.creeLe).toISOString()})`,
        { detail: { tick: this.etat.tick, snapshot: charge.info.tick } },
      );
    }
    if (charge !== null) {
      this.rejouerActions();
      reprendre(this.etat, this.demarreLe);
    }
    this.dernierSnapshotMs = dernierSnapshot(this.db)?.creeLe ?? this.demarreLe;
    this.derniereCopieMs = Number(lireMeta(this.db, 'derniere_copie') ?? 0);
  }

  /**
   * Après un crash : le monde repris est celui du dernier snapshot. On rejoue les ticks écoulés depuis (jusqu'au
   * dernier tick vu avant l'arrêt) avec les commandes du journal, à leur tick : le moteur étant déterministe,
   * on retrouve exactement l'état d'avant le crash, sans perdre aucune action de joueur. Le temps perdu pendant
   * l'arrêt, lui, n'est pas rattrapé.
   */
  private rejouerActions(): void {
    const cible = Number(lireMeta(this.db, 'tick_courant') ?? this.etat.tick);
    const lignes = this.db
      .prepare('SELECT tick, compte, admin, action FROM actions WHERE tick >= ? ORDER BY id')
      .all(this.etat.tick) as { tick: number; compte: number; admin: number; action: string }[];
    if (cible <= this.etat.tick && lignes.length === 0) return;
    const depart = this.etat.tick;
    let i = 0;
    for (;;) {
      while (i < lignes.length && (lignes[i] as { tick: number }).tick === this.etat.tick) {
        const l = lignes[i] as { tick: number; compte: number; admin: number; action: string };
        appliquerCommande(this.etat, this.params, {
          tick: l.tick,
          compte: l.compte,
          admin: l.admin === 1,
          action: JSON.parse(l.action) as Action,
        });
        i++;
      }
      if (this.etat.tick >= cible) break;
      step(this.etat, this.params);
    }
    this.options.log.info(
      `Journal rejoué : ${i} action(s), du tick ${depart} au tick ${this.etat.tick}.`,
    );
    this.options.trace?.serveur(
      'persistance',
      'journal_rejoue',
      `Journal rejoué : ${i} action(s), du tick ${depart} au tick ${this.etat.tick}`,
      { detail: { actions: i, depuis: depart, jusqua: this.etat.tick } },
    );
  }

  /** Valeurs utilisées par la simulation : les variables « redémarrage requis » restent figées. */
  private valeursEffectives(): VariableValues {
    const valeurs = { ...this.registre.values };
    for (const d of this.registre.definitions) {
      if (d.restartRequired) valeurs[d.id] = this.valeursActives[d.id] ?? d.defaultValue;
    }
    return valeurs;
  }

  private compiler(): Params {
    this.parametresPour = this.registre;
    return compilerParams(this.valeursEffectives());
  }

  /** Remplace le registre (modification de variable) : pris en compte au prochain tick. */
  definirRegistre(registre: Registry): void {
    this.registre = registre;
  }

  /** Variables « redémarrage requis » dont la valeur choisie diffère de la partie en cours. */
  enAttente(id: string): boolean {
    const def = this.registre.definitions.find((d) => d.id === id);
    return (
      def !== undefined &&
      def.restartRequired &&
      this.registre.values[id] !== (this.valeursActives[id] ?? def.defaultValue)
    );
  }

  private get dureeTickMs(): number {
    return getNumber(this.registre, 'systeme.duree_tick') * 1000;
  }

  /** Avance la simulation d'un tick. Une erreur est journalisée et le tick sauté : le serveur continue. */
  tick(): void {
    const debut = this.chrono();
    const maintenant = this.options.maintenant();
    const enRetard = maintenant - this.dernierTickMs > 3 * this.dureeTickMs;
    this.dernierTickMs = maintenant;
    if (this.parametresPour !== this.registre) {
      try {
        this.params = this.compiler();
      } catch (erreur) {
        this.options.log.erreur(
          `Variables inutilisables, anciens paramètres conservés : ${String(erreur)}`,
        );
        this.parametresPour = this.registre;
      }
    }
    const avant = cloner(this.etat);
    this.options.trace?.installer(this.etat.tick);
    try {
      step(this.etat, this.params);
    } catch (erreur) {
      this.erreursTick += 1;
      this.options.trace?.serveur(
        'systeme',
        'erreur_tick',
        `Erreur au tick ${this.etat.tick + 1}, tick sauté : ${String(erreur)}`,
        {
          gravite: 'erreur',
          detail: { message: String(erreur), pile: erreur instanceof Error ? erreur.stack : null },
        },
      );
      this.etat = avant;
      this.etat.tick += 1;
      this.options.log.erreur(`Erreur au tick ${this.etat.tick}, tick sauté : ${String(erreur)}`);
      journaliser(this.db, maintenant, 'erreur_tick', 'serveur', {
        tick: this.etat.tick,
        message: String(erreur),
      });
    }
    // Après une veille ou un blocage, on recale l'horloge de jeu : les ticks manqués sont sautés.
    if (enRetard) {
      reprendre(this.etat, maintenant);
      this.options.log.info('Retard détecté : horloge de jeu recalée, ticks manqués sautés.');
      this.options.trace?.serveur(
        'systeme',
        'retard',
        'Retard détecté : horloge de jeu recalée, ticks manqués sautés',
        { gravite: 'avertissement' },
      );
    }
    ecrireMeta(this.db, 'tick_courant', String(this.etat.tick));
    this.durees.push(this.chrono() - debut);
    if (this.durees.length > FENETRE_DUREE_TICK) this.durees.shift();
    this.surTick?.();
  }

  /**
   * Applique la commande d'un joueur entre deux ticks, c'est-à-dire au début du tick suivant : aucun temps
   * de jeu ne s'écoule entre la validation et l'application. Une erreur imprévue annule la commande.
   */
  appliquer(commande: Commande): ResultatCommande {
    const avant = cloner(this.etat);
    this.options.trace?.installer(this.etat.tick);
    try {
      const resultat = appliquerCommande(this.etat, this.params, commande);
      this.options.trace?.serveur(
        'joueur',
        resultat.ok ? 'commande_acceptee' : 'commande_refusee',
        `Commande « ${commande.action.type} » du compte ${commande.compte} : ${resultat.ok ? 'acceptée' : `refusée (${resultat.erreur})`}`,
        {
          gravite: resultat.ok ? 'info' : 'avertissement',
          detail: { compte: commande.compte, admin: commande.admin, action: commande.action },
        },
      );
      // Journal d'abord, réponse ensuite : une action acquittée survit à un crash. Sans journal, on annule.
      if (resultat.ok) this.journaliserAction(commande);
      return resultat;
    } catch (erreur) {
      this.etat = avant;
      this.options.log.erreur(`Erreur en appliquant une commande : ${String(erreur)}`);
      this.options.trace?.serveur(
        'systeme',
        'erreur_commande',
        `Erreur en appliquant une commande : ${String(erreur)}`,
        { gravite: 'erreur', detail: { message: String(erreur), action: commande.action } },
      );
      return { ok: false, erreur: 'Erreur interne : l’action a été annulée.' };
    }
  }

  private journaliserAction(c: Commande): void {
    this.db
      .prepare('INSERT INTO actions (tick, compte, admin, action) VALUES (?, ?, ?, ?)')
      .run(c.tick, c.compte, c.admin ? 1 : 0, JSON.stringify(c.action));
  }

  /** Tâches périodiques : snapshot, copie de la base, purge. Une erreur est journalisée sans arrêter le jeu. */
  maintenance(): void {
    const maintenant = this.options.maintenant();
    try {
      if (
        maintenant - this.dernierSnapshotMs >=
        getNumber(this.registre, 'systeme.frequence_sauvegarde') * 60_000
      ) {
        this.ecrireSnapshotMonde();
      }
      if (
        maintenant - this.derniereCopieMs >=
        getNumber(this.registre, 'systeme.frequence_copie_base') * 3_600_000
      ) {
        this.copierBase();
      }
      purgerJournal(this.db);
    } catch (erreur) {
      this.options.log.erreur(`Erreur de maintenance : ${String(erreur)}`);
      this.options.trace?.serveur(
        'systeme',
        'erreur_maintenance',
        `Erreur de maintenance : ${String(erreur)}`,
        {
          gravite: 'erreur',
        },
      );
    }
  }

  ecrireSnapshotMonde(): InfoSnapshot {
    const info = ecrireSnapshot(
      this.db,
      this.etat,
      this.options.maintenant(),
      getNumber(this.registre, 'systeme.snapshots_conserves'),
    );
    this.dernierSnapshotMs = info.creeLe;
    this.options.trace?.serveur(
      'persistance',
      'snapshot',
      `Snapshot du tick ${this.etat.tick} écrit (${Math.round(info.taille / 1024)} Ko)`,
      { detail: { tick: info.tick, taille: info.taille } },
    );
    // Le journal ne sert qu'à rejouer depuis le dernier snapshot : le reste est nettoyé.
    this.db.prepare('DELETE FROM actions WHERE tick <= ?').run(this.etat.tick);
    ecrireMeta(this.db, 'tick_courant', String(this.etat.tick));
    return info;
  }

  copierBase(): string {
    const maintenant = this.options.maintenant();
    const nom = creerCopie(
      this.db,
      this.options.dossierCopies,
      maintenant,
      getNumber(this.registre, 'systeme.copies_conservees'),
    );
    this.derniereCopieMs = maintenant;
    ecrireMeta(this.db, 'derniere_copie', String(maintenant));
    this.options.trace?.serveur('persistance', 'copie_base', `Copie de la base écrite : ${nom}`, {
      detail: { fichier: nom },
    });
    return nom;
  }

  /** Nouvelle partie : copie de sécurité, nouveau monde (toutes les variables prises en compte), anciens snapshots effacés. */
  nouvellePartie(graine: number | undefined, acteur: string): number {
    this.copierBase();
    const nouvelleGraine = graine ?? randomInt(1, 2_147_483_647);
    this.valeursActives = { ...this.registre.values };
    this.params = this.compiler();
    const maintenant = this.options.maintenant();
    this.etat = creerMonde(nouvelleGraine, this.params, maintenant);
    this.dernierTickMs = maintenant;
    transaction(this.db, () => {
      supprimerSnapshots(this.db);
      this.db.exec('DELETE FROM actions');
      this.ecrireSnapshotMonde();
      journaliser(this.db, maintenant, 'nouvelle_partie', acteur, { graine: nouvelleGraine });
    });
    this.options.trace?.serveur(
      'persistance',
      'nouvelle_partie',
      `Nouvelle partie (graine ${nouvelleGraine}) lancée par ${acteur}`,
      { gravite: 'avertissement', detail: { graine: nouvelleGraine, acteur } },
    );
    return nouvelleGraine;
  }

  /** Vérifie les invariants du monde (utile aux tests et au diagnostic). */
  invariants(): string[] {
    return verifierInvariants(this.etat, this.params);
  }

  /** Démarre la boucle : un tick à chaque période réelle, alignée sur l'horloge (minute pleine par défaut). */
  demarrer(): void {
    const planifier = (): void => {
      const periode = this.dureeTickMs;
      const maintenant = this.options.maintenant();
      const delai = periode - (maintenant % periode);
      this.minuteur = setTimeout(() => {
        try {
          this.tick();
          this.maintenance();
        } catch (erreur) {
          this.options.log.erreur(`Erreur de boucle : ${String(erreur)}`);
        }
        planifier();
      }, delai);
    };
    planifier();
  }

  /** Arrête la boucle et écrit un dernier snapshot. */
  arreter(): void {
    if (this.minuteur !== undefined) clearTimeout(this.minuteur);
    this.minuteur = undefined;
    this.options.trace?.retirer();
    try {
      this.ecrireSnapshotMonde();
    } catch (erreur) {
      this.options.log.erreur(`Snapshot final impossible : ${String(erreur)}`);
    }
  }

  dureeMoyenneTickMs(): number {
    if (this.durees.length === 0) return 0;
    return this.durees.reduce((a, b) => a + b, 0) / this.durees.length;
  }

  etatServeur(joueursConnectes: number): EtatServeur {
    const horloge = horlogeDeJeu(this.etat);
    const dernier = dernierSnapshot(this.db);
    let tailleBase = 0;
    if (this.options.fichierBase !== null) {
      for (const suffixe of ['', '-wal']) {
        try {
          tailleBase += statSync(this.options.fichierBase + suffixe).size;
        } catch {
          /* fichier absent */
        }
      }
    }
    return {
      tick: this.etat.tick,
      jour: this.etat.jour,
      heureJeu: horloge.heure,
      dateJeu: horloge.date,
      graine: this.etat.graine,
      dernierSnapshot:
        dernier === null
          ? null
          : { tick: dernier.tick, creeLe: dernier.creeLe, taille: dernier.taille },
      nbSnapshots: compterSnapshots(this.db),
      derniereCopie: this.derniereCopieMs > 0 ? this.derniereCopieMs : null,
      tailleBase,
      dureeMoyenneTickMs: this.dureeMoyenneTickMs(),
      erreursTick: this.erreursTick,
      joueursConnectes,
      demarreLe: this.demarreLe,
    };
  }

  /** Nombre de copies présentes (diagnostic). */
  nbCopies(): number {
    return listerCopies(this.options.dossierCopies).length;
  }

  /** Paramètres compilés utilisés par la simulation. */
  get parametres(): Params {
    return this.params;
  }
}
