import {
  BIENS,
  INDEX_BIENS,
  type CompteInfo,
  type EtatJoueur,
  type Intention,
  type LieuPublic,
  type MondePublic,
  type ReglesJeu,
  type SocieteAdmin,
  type SocietePublique,
  type VehiculePublic,
} from '@magnatte/shared';
import {
  creerSociete,
  estVille,
  habitants,
  indexTrajet,
  instantDeJeu,
  stockCible,
  trajetsDe,
  valeurNette,
  type Action,
  type Carte,
  type Etat,
  type Marche,
  type Vehicule,
} from '@magnatte/simulation';
import type { Base } from './db.js';
import { journaliser } from './journal.js';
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
    creerSociete(this.etat, this.d.moteur.parametres, compte.id, `Société ${compte.nom}`);
  }

  assurerSocietes(): void {
    for (const compte of this.d.comptes()) if (compte.actif) this.assurerSociete(compte);
  }

  // ---------- Intentions ----------

  /** Vérifie que l'intention porte sur une société ou un véhicule du compte. */
  private autoriser(compte: CompteInfo, intention: Intention): string | null {
    const etat = this.etat;
    if ('societe' in intention) {
      const societe = etat.societes.find((s) => s.id === intention.societe);
      if (societe?.proprietaire !== compte.id) return 'Cette société ne vous appartient pas.';
    }
    if ('vehicule' in intention) {
      const vehicule = etat.vehicules.find((v) => v.id === intention.vehicule);
      const societe = etat.societes.find((s) => s.id === vehicule?.societe);
      if (societe?.proprietaire !== compte.id) return 'Ce véhicule ne vous appartient pas.';
    }
    if (intention.action === 'donner_argent' && compte.role !== 'admin')
      return 'Action réservée aux administrateurs.';
    return null;
  }

  private versAction(intention: Intention): Action {
    if (intention.action === 'acheter')
      return {
        type: 'acheter',
        vehicule: intention.vehicule,
        bien: INDEX_BIENS[intention.bien] as number,
        quantite: intention.quantite,
      };
    const { action, ...reste } = intention;
    return { type: action, ...reste } as Action;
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
    const vehicule =
      'vehicule' in intention
        ? this.etat.vehicules.find((v) => v.id === intention.vehicule)
        : undefined;
    const lieu =
      intention.action === 'acheter' || intention.action === 'vendre' ? vehicule?.lieu : undefined;
    return { ok: true, message: resultat.message, lieu: lieu ?? null };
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
      producteurs: this.etat.producteurs.map((f) => ({ lieu: f.lieu, bien: f.bien })),
      routeKm,
    };
    this.mondeEnCache = { carte, monde };
    return monde;
  }

  regles(): ReglesJeu {
    const p = this.d.moteur.parametres;
    return {
      vitesseCamion: p.vitesse.route,
      capaciteCamion: p.capacite.route,
      locationJour: p.camion.locationJour,
      prixAchat: p.camion.prixAchat,
      entretienJour: p.camion.entretienJour,
      revente: p.camion.revente,
      sensibilitePrix: p.sensibilitePrix,
      prixMin: p.prixMin,
      prixMax: p.prixMax,
      volumes: p.biens.map((b) => b.volume),
      prixBase: p.biens.map((b) => b.prixBase),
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
    return {
      id: v.id,
      acquisition: v.acquisition,
      lieu: v.lieu,
      cargaison: v.cargaison,
      destination: v.ordres[0]?.destination ?? null,
      trajet: e === undefined ? null : { chemin: e.chemin, ticks: e.ticks },
      arriveeMs: e === undefined ? null : this.etat.origineMs + e.arrivee * MS_PAR_TICK,
      coutJour: v.acquisition === 'location' ? p.camion.locationJour : p.camion.entretienJour,
    };
  }

  etatJoueur(compteId: number): EtatJoueur {
    const p = this.d.moteur.parametres;
    const societes: SocietePublique[] = this.etat.societes
      .filter((s) => s.proprietaire === compteId)
      .map((s) => ({
        id: s.id,
        nom: s.nom,
        tresorerie: s.tresorerie,
        valeurNette: valeurNette(this.etat, p, s),
        historique: s.historique,
        vehicules: this.etat.vehicules
          .filter((v) => v.societe === s.id)
          .map((v) => this.vehiculePublic(v)),
      }));
    return { tick: this.etat.tick, instantMs: instantDeJeu(this.etat), societes };
  }

  // ---------- Administration ----------

  societesAdmin(): SocieteAdmin[] {
    const p = this.d.moteur.parametres;
    return this.etat.societes.map((s) => ({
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
