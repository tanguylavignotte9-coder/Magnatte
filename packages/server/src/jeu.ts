import {
  BIENS,
  INDEX_BIENS,
  getNumber,
  type BatimentPublic,
  type CompteInfo,
  type Confidentialite,
  type LigneClassement,
  type EntrepotPublic,
  type EtatJoueur,
  type Intention,
  type LieuPublic,
  type ModeLiaison,
  type ReglesVehicule,
  type MondePublic,
  type ReglesJeu,
  type FluxPnj,
  type SocieteAdmin,
  type SocietePublique,
  type VehiculePublic,
  type VehiculeVisible,
} from '@magnatte/shared';
import {
  estVille,
  habitants,
  indexTrajet,
  instantDeJeu,
  positionFile,
  salaireJour,
  stockCible,
  trajetsDe,
  valeurNette,
  type Action,
  type Batiment,
  type Carte,
  type Entrepot,
  type Etat,
  type Marche,
  type Vehicule,
} from '@magnatte/simulation';
import type { Base } from './db.js';
import { journaliser } from './journal.js';
import type { Historique } from './historique.js';
import type { Limiteur } from './limiteur.js';
import type { Moteur } from './moteur.js';

export type ReponseIntention =
  { ok: true; message: string; lieu: number | null } | { ok: false; erreur: string };

const MS_PAR_TICK = 60_000;
const arrondi = (x: number, decimales = 2): number => {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
};

export interface DependancesJeu {
  moteur: Moteur;
  db: Base;
  maintenant: () => number;
  /** Comptes actifs (pour offrir leur première société après une nouvelle partie). */
  comptes: () => CompteInfo[];
  nomCompte: (id: number) => string | null;
  limiteIntentions: Limiteur;
  historique: Historique;
}

/**
 * Côté serveur du jeu : valide les intentions des joueurs (droits, forme, débit), les passe au moteur
 * sous forme de commandes datées et prépare les données publiques et l'état de chaque joueur.
 */
export class Jeu {
  private mondeEnCache: { carte: Carte; monde: MondePublic } | null = null;

  constructor(private readonly d: DependancesJeu) {}

  private get etat(): Etat {
    return this.d.moteur.etat;
  }

  /** Offre sa première société à un compte qui n'en a pas (idempotent : sûr après un crash ou une nouvelle partie). */
  assurerSociete(compte: CompteInfo): void {
    if (this.etat.societes.some((s) => s.proprietaire === compte.id)) return;
    this.d.moteur.appliquer({
      tick: this.etat.tick,
      compte: compte.id,
      admin: false,
      action: { type: 'offrir_societe', nom: `Société ${compte.nom}` },
    });
  }

  assurerSocietes(): void {
    for (const compte of this.d.comptes()) if (compte.actif) this.assurerSociete(compte);
  }

  // ---------- Intentions ----------

  /** Vérifie les droits les plus simples (société, véhicule, don admin) ; le moteur revalide tout le reste. */
  private autoriser(compte: CompteInfo, intention: Intention): string | null {
    const etat = this.etat;
    const societe = (id: number): boolean =>
      etat.societes.find((s) => s.id === id)?.proprietaire === compte.id;
    if ('societe' in intention && !societe(intention.societe))
      return 'Cette société ne vous appartient pas.';
    if ('payeur' in intention && !societe(intention.payeur))
      return 'Cette société ne vous appartient pas.';
    if ('de' in intention && typeof intention.de === 'number' && !societe(intention.de))
      return 'Cette société ne vous appartient pas.';
    if ('vers' in intention && typeof intention.vers === 'number' && !societe(intention.vers))
      return 'Cette société ne vous appartient pas.';
    if ('vehicule' in intention) {
      const vehicule = etat.vehicules.find((v) => v.id === intention.vehicule);
      if (vehicule === undefined || !societe(vehicule.societe))
        return 'Ce véhicule ne vous appartient pas.';
    }
    if (intention.action === 'donner_argent' && compte.role !== 'admin')
      return 'Action réservée aux administrateurs.';
    return null;
  }

  private versAction(intention: Intention): Action {
    const bien = (id: string): number => INDEX_BIENS[id] as number;
    switch (intention.action) {
      case 'acheter':
        return { ...intention, type: 'acheter', bien: bien(intention.bien) };
      case 'vendre':
        return { ...intention, type: 'vendre', bien: bien(intention.bien) };
      case 'transferer':
        return { ...intention, type: 'transferer', bien: bien(intention.bien) };
      case 'construire_batiment':
        return { ...intention, type: 'construire_batiment', bien: bien(intention.bien) };
      case 'definir_ordres':
        return {
          type: 'definir_ordres',
          vehicule: intention.vehicule,
          boucle: intention.boucle,
          ordres: intention.ordres.map((o) =>
            o.type === 'acheter' || o.type === 'charger' ? { ...o, bien: bien(o.bien) } : o,
          ),
        };
      default: {
        const { action, ...reste } = intention;
        return { type: action, ...reste } as Action;
      }
    }
  }

  traiter(compte: CompteInfo, intention: Intention): ReponseIntention {
    const cle = `compte:${compte.id}`;
    const attente = this.d.limiteIntentions.attente(cle);
    if (attente > 0)
      return {
        ok: false,
        erreur: `Trop d’actions à la suite : patientez ${Math.ceil(attente / 1000)} s.`,
      };
    this.d.limiteIntentions.enregistrer(cle);
    const refus = this.autoriser(compte, intention);
    if (refus !== null) return { ok: false, erreur: refus };
    const resultat = this.d.moteur.appliquer({
      tick: this.etat.tick,
      compte: compte.id,
      admin: compte.role === 'admin',
      action: this.versAction(intention),
    });
    if (!resultat.ok) return { ok: false, erreur: resultat.erreur };
    if (intention.action === 'donner_argent')
      journaliser(this.d.db, this.d.maintenant(), 'don_admin', compte.nom, {
        societe: intention.societe,
        montant: intention.montant,
      });
    if (intention.action === 'deplacer') this.noterFlux(compte.id, intention.vehicule);
    const lieu =
      intention.action === 'acheter' || intention.action === 'vendre'
        ? this.lieuDeStock(intention.action === 'acheter' ? intention.cible : intention.source)
        : undefined;
    return { ok: true, message: resultat.message, lieu: lieu ?? null };
  }

  /** Ville d'un emplacement de stock (pour rafraîchir son marché après une transaction). */
  private lieuDeStock(e: {
    type: 'vehicule' | 'entrepot' | 'batiment';
    id: number;
  }): number | undefined {
    const liste: { id: number; lieu: number }[] =
      e.type === 'vehicule'
        ? this.etat.vehicules
        : e.type === 'entrepot'
          ? this.etat.entrepots
          : this.etat.batiments;
    return liste.find((x) => x.id === e.id)?.lieu;
  }

  /** Vos propres flux : un camion chargé qui part est compté dans l'historique de son propriétaire seulement. */
  private noterFlux(compte: number, idVehicule: number): void {
    const v = this.etat.vehicules.find((x) => x.id === idVehicule);
    const ordre = v?.ordres[v.curseur];
    const destination = ordre?.type === 'aller' ? ordre.destination : undefined;
    if (v?.cargaison == null || destination === undefined) return;
    this.d.historique.noterFluxJoueur(
      compte,
      this.etat.tick,
      v.lieu,
      destination,
      v.cargaison.bien,
      v.cargaison.quantite,
    );
  }

  // ---------- Véhicules et flux visibles de tous ----------

  /** Tronçon en cours d'une expédition, ou `null` si elle est arrivée. */
  private troncon(e: Etat['expeditions'][number]): { i: number } | null {
    const tick = this.etat.tick;
    for (let i = 0; i + 1 < e.chemin.length; i++)
      if (tick < (e.ticks[i + 1] as number)) return { i };
    return null;
  }

  /**
   * Véhicules en mouvement de tous les joueurs : position (tronçon) et propriétaire, rien d'autre. Ceux des
   * négociants simulés ne sont envoyés qu'en échantillon stable (`systeme.negociants_affiches`) : voir
   * `docs/decisions/019`.
   */
  vehiculesVisibles(): VehiculeVisible[] {
    const noms = new Map<number, string>();
    const out: VehiculeVisible[] = [];
    const maxSimules = Math.max(
      0,
      Math.round(getNumber(this.d.moteur.registre, 'systeme.negociants_affiches')),
    );
    const nbSimules = this.etat.vehicules.reduce(
      (t, v) =>
        this.etat.societes.find((x) => x.id === v.societe)?.genre === 'simule' ? t + 1 : t,
      0,
    );
    const pas = maxSimules === 0 ? Infinity : Math.max(1, Math.ceil(nbSimules / maxSimules));
    const societes = new Map(this.etat.societes.map((x) => [x.id, x]));
    const expeditions = new Map(this.etat.expeditions.map((e) => [e.id, e]));
    for (const v of this.etat.vehicules) {
      const e = v.expedition === null ? undefined : expeditions.get(v.expedition);
      const societe = societes.get(v.societe);
      if (e === undefined || societe === undefined) continue;
      const simule = societe.genre === 'simule';
      if (simule && v.id % pas !== 0) continue;
      const seg = this.troncon(e);
      if (seg === null) continue;
      if (!noms.has(societe.id)) {
        const personne = this.etat.personnes.find((q) => q.id === societe.personne);
        noms.set(
          societe.id,
          simule
            ? personne === undefined
              ? '?'
              : `${personne.prenom} ${personne.nom}`
            : (this.d.nomCompte(societe.proprietaire) ?? '?'),
        );
      }
      out.push({
        id: v.id,
        societe: societe.id,
        nomSociete: societe.nom,
        proprietaire: noms.get(societe.id) as string,
        simule,
        a: e.chemin[seg.i] as number,
        b: e.chemin[seg.i + 1] as number,
        t0: e.ticks[seg.i] as number,
        t1: e.ticks[seg.i + 1] as number,
      });
    }
    return out;
  }

  /** Résumé des transporteurs simulés en route, par liaison : jamais le détail des expéditions. */
  fluxPnj(): FluxPnj {
    const liaisons = this.etat.carte.liaisons;
    const compte = new Map<number, [number, number]>();
    for (const e of this.etat.expeditions) {
      if (e.vehicule !== null) continue;
      const seg = this.troncon(e);
      if (seg === null) continue;
      const id = e.liaisons[seg.i] as number;
      const l = liaisons[id];
      if (l === undefined) continue;
      const c = compte.get(id) ?? [0, 0];
      c[e.chemin[seg.i] === l.a ? 0 : 1] += 1;
      compte.set(id, c);
    }
    return [...compte].map(([id, [ab, ba]]) => [id, ab, ba]);
  }

  // ---------- Données publiques ----------

  monde(): MondePublic {
    const carte = this.etat.carte;
    if (this.mondeEnCache?.carte === carte) return this.mondeEnCache.monde;
    const n = carte.lieux.length;
    const table = trajetsDe(carte).trajets;
    const lieux: LieuPublic[] = carte.lieux.map((l) => ({
      id: l.id,
      nom: l.nom,
      type: l.type,
      x: l.x,
      y: l.y,
      masse: l.masse,
      port: l.port,
      aeroport: l.aeroport,
      habitants: estVille(l) ? Math.round(habitants(l, this.d.moteur.parametres) * 1000) : 0,
    }));
    const routeKm = lieux.map((a) =>
      lieux.map((b) => {
        if (a.id === b.id) return 0;
        const trajet = table[indexTrajet(n, a.id, b.id, 'route')];
        return trajet == null
          ? null
          : arrondi(
              trajet.troncons.reduce((t, x) => t + x.km, 0),
              1,
            );
      }),
    );
    const monde: MondePublic = {
      graine: this.etat.graine,
      lieux,
      liaisons: carte.liaisons.map((l) => ({ a: l.a, b: l.b, mode: l.mode, km: arrondi(l.km, 1) })),
      producteurs: [
        ...new Map(
          this.etat.producteurs.map((f) => [`${f.lieu}/${f.bien}`, { lieu: f.lieu, bien: f.bien }]),
        ).values(),
      ],
      routeKm,
    };
    this.mondeEnCache = { carte, monde };
    return monde;
  }

  regles(): ReglesJeu {
    const p = this.d.moteur.parametres;
    const vehicule = (mode: ModeLiaison): ReglesVehicule => ({
      vitesse: p.vitesse[mode],
      capacite: p.capacite[mode],
      locationJour: p.vehicule[mode].locationJour,
      prixAchat: p.vehicule[mode].prixAchat,
      entretienJour: p.vehicule[mode].entretienJour,
      revente: p.vehicule[mode].revente,
      consoCarburant: p.consoCarburant[mode],
      chargementJour: mode === 'route' ? null : p.chargementJour[mode],
    });
    return {
      vehicules: { route: vehicule('route'), mer: vehicule('mer'), air: vehicule('air') },
      carburant: p.carburant,
      ordresMax: p.ordresMax,
      creationSociete: p.societe.creationCout,
      fraisSociete: p.societe.fraisJour,
      entrepotLoyerJour: p.entrepot.loyerJour,
      entrepotCapacite: p.entrepot.capacite,
      batiments: ([1, 2, 3] as const).map((n) => ({
        cout: p.batiment.cout[n],
        volumeJour: p.batiment.volumeJour[n],
        revente: p.batiment.revente,
      })),
      sensibilitePrix: p.sensibilitePrix,
      prixMin: p.prixMin,
      prixMax: p.prixMax,
      volumes: p.biens.map((b) => b.volume),
      prixBase: p.biens.map((b) => b.prixBase),
      paniers: p.biens.map((b) => b.panier),
      niveaux: p.biens.map((b) => b.niveau),
      intrants: p.biens.map((b) => b.intrants.map((i) => ({ bien: i.bien, qte: i.qte }))),
    };
  }

  /** Prix, stock, stock cible et prix de la veille de chaque bien dans un lieu. */
  valeursMarcheLieu(lieu: number): number[] {
    const p = this.d.moteur.parametres;
    const g = BIENS.length;
    const out: number[] = [];
    for (let b = 0; b < g; b++) {
      const m = this.etat.marches[lieu * g + b] as Marche;
      out.push(arrondi(m.prix), arrondi(m.stock), arrondi(stockCible(m, p)), arrondi(m.prixHier));
    }
    return out;
  }

  valeursMarches(): number[] {
    const out: number[] = [];
    for (let l = 0; l < this.etat.carte.lieux.length; l++) out.push(...this.valeursMarcheLieu(l));
    return out;
  }

  // ---------- État d'un joueur ----------

  private vehiculePublic(v: Vehicule): VehiculePublic {
    const e =
      v.expedition === null ? undefined : this.etat.expeditions.find((x) => x.id === v.expedition);
    const p = this.d.moteur.parametres;
    const ordreEnCours = v.ordres[v.curseur];
    return {
      id: v.id,
      mode: v.mode,
      acquisition: v.acquisition,
      lieu: v.lieu,
      cargaison: v.cargaison,
      destination: e === undefined ? null : (e.chemin[e.chemin.length - 1] ?? null),
      ordres: v.ordres,
      boucle: v.boucle,
      curseur: ordreEnCours === undefined ? v.ordres.length : v.curseur,
      statut: v.statut,
      message: v.message,
      fileAttente: positionFile(this.etat, v),
      trajet: e === undefined ? null : { chemin: e.chemin, ticks: e.ticks },
      arriveeMs: e === undefined ? null : this.etat.origineMs + e.arrivee * MS_PAR_TICK,
      coutJour:
        v.acquisition === 'location'
          ? p.vehicule[v.mode].locationJour
          : p.vehicule[v.mode].entretienJour,
    };
  }

  private entrepotPublic(e: Entrepot): EntrepotPublic {
    const p = this.d.moteur.parametres;
    return {
      id: e.id,
      lieu: e.lieu,
      quantite: e.quantite,
      volumeUtilise: arrondi(e.quantite.reduce((t, q, i) => t + q * (p.biens[i]?.volume ?? 0), 0)),
      capacite: p.entrepot.capacite,
      loyerJour: p.entrepot.loyerJour,
    };
  }

  private batimentPublic(b: Batiment): BatimentPublic {
    const p = this.d.moteur.parametres;
    const niveau = (p.biens[b.bien] as { niveau: 1 | 2 | 3 }).niveau;
    return {
      id: b.id,
      lieu: b.lieu,
      bien: b.bien,
      entree: b.entree.map((q) => arrondi(q)),
      sortie: arrondi(b.sortie),
      sortieMax: p.batiment.stockSortieJours * p.batiment.volumeJour[niveau],
      volumeJour: p.batiment.volumeJour[niveau],
      arret: b.arret,
      salaireJour: salaireJour(this.etat, p, b),
    };
  }

  etatJoueur(compteId: number): EtatJoueur {
    const p = this.d.moteur.parametres;
    const societes: SocietePublique[] = this.etat.societes
      .filter((s) => s.proprietaire === compteId)
      .map((s) => ({
        id: s.id,
        nom: s.nom,
        offerte: s.offerte,
        tresorerie: s.tresorerie,
        valeurNette: valeurNette(this.etat, p, s),
        historique: s.historique,
        vehicules: this.etat.vehicules
          .filter((v) => v.societe === s.id)
          .map((v) => this.vehiculePublic(v)),
        entrepots: this.etat.entrepots
          .filter((e) => e.societe === s.id)
          .map((e) => this.entrepotPublic(e)),
        batiments: this.etat.batiments
          .filter((b) => b.societe === s.id)
          .map((b) => this.batimentPublic(b)),
      }));
    return { tick: this.etat.tick, instantMs: instantDeJeu(this.etat), societes };
  }

  // ---------- Classement par valeur nette ----------

  /**
   * Classement de toutes les sociétés par valeur nette, visible de tous. Le nom affiché dépend du réglage de
   * confidentialité du compte : son nom de joueur (par défaut), le nom de sa société, ou « Anonyme ».
   */
  classement(compteId: number): LigneClassement[] {
    const p = this.d.moteur.parametres;
    const reglages = new Map(
      (
        this.d.db.prepare('SELECT compte, confidentialite FROM reglages_compte').all() as {
          compte: number;
          confidentialite: Confidentialite;
        }[]
      ).map((r) => [r.compte, r.confidentialite]),
    );
    return this.etat.societes
      .filter((s) => s.genre === 'joueur')
      .map((s) => ({ s, net: valeurNette(this.etat, p, s) }))
      .sort((a, b) => b.net - a.net)
      .map(({ s, net }, i) => {
        const mode = reglages.get(s.proprietaire) ?? 'joueur';
        return {
          rang: i + 1,
          nom:
            mode === 'anonyme'
              ? 'Anonyme'
              : mode === 'societe'
                ? s.nom
                : (this.d.nomCompte(s.proprietaire) ?? '?'),
          valeurNette: net,
          moi: s.proprietaire === compteId,
        };
      });
  }

  // ---------- Administration ----------

  societesAdmin(): SocieteAdmin[] {
    const p = this.d.moteur.parametres;
    return this.etat.societes
      .filter((s) => s.genre === 'joueur')
      .map((s) => ({
        id: s.id,
        nom: s.nom,
        proprietaire: this.d.nomCompte(s.proprietaire) ?? 'compte supprimé',
        tresorerie: s.tresorerie,
        valeurNette: valeurNette(this.etat, p, s),
        nbVehicules: this.etat.vehicules.filter((v) => v.societe === s.id).length,
      }));
  }

  /** Variables lisibles par tous (wiki) : tout sauf la catégorie Système. */
  valeursWiki(): Record<string, number | boolean> {
    const r = this.d.moteur.registre;
    const out: Record<string, number | boolean> = {};
    for (const def of r.definitions) {
      if (def.category !== 'Système') out[def.id] = r.values[def.id] ?? def.defaultValue;
    }
    return out;
  }
}
