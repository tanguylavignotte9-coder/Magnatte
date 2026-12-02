import type { TypeLieu } from '@magnatte/shared';
import type { Comptes } from './comptes.js';

/** Modes de transport (identiques à ceux du catalogue). */
export type Mode = 'terre' | 'eau' | 'air';
export const MODES: readonly Mode[] = ['terre', 'eau', 'air'];

/** Ressource extraite par un site : identifiant du catalogue et poids relatif entre sites. */
export interface RessourceLieu {
  ressource: string;
  poids: number;
}

export interface Lieu {
  id: number;
  nom: string;
  type: TypeLieu;
  x: number;
  y: number;
  /** Masse terrestre (0 ou 1). */
  masse: 0 | 1;
  port: boolean;
  aeroport: boolean;
  facteurTaille: number;
  ressources: RessourceLieu[];
}

export interface Liaison {
  id: number;
  a: number;
  b: number;
  mode: Mode;
  km: number;
  facteurCapacite: number;
}

/** Carte du monde : générée depuis une graine puis figée. */
export interface Carte {
  graine: number;
  lieux: Lieu[];
  liaisons: Liaison[];
}

/** Nombre de ticks (minutes de jeu) dans un jour de jeu. */
export const TICKS_PAR_JOUR = 1440;

/** Ville : habitants (nombre de personnes) et salariés employés par les bâtiments qui s'y rattachent. */
export interface Ville {
  lieu: number;
  habitants: number;
  employes: number;
}

/** Personne fictive, propriétaire d'une entreprise PNJ. */
export interface Personne {
  id: number;
  prenom: string;
  nom: string;
}

export type CategoriePaiement =
  | 'salaires'
  | 'batiments'
  | 'vehicules'
  | 'ressources'
  | 'transport'
  | 'production'
  | 'carburant'
  | 'capital'
  | 'autre';

/** Ligne d'historique d'une entreprise : montant en centimes, positif = encaissement. */
export interface Paiement {
  tick: number;
  categorie: CategoriePaiement;
  libelle: string;
  montant: number;
}

/** Quantité d'une ressource avec son coût décomposé (totaux en centimes). */
export interface Lot {
  q: number;
  achat: number;
  transport: number;
  production: number;
}
export type Stock = Record<string, Lot>;

export interface Entreprise {
  id: number;
  nom: string;
  /** Type du catalogue. */
  type: string;
  /** Compte de connexion du joueur propriétaire ; 0 pour un PNJ. */
  proprietaire: number;
  /** Propriétaire fictif d'un PNJ. */
  personne: number | null;
  /** Lieu du siège (ville). */
  siege: number;
  creeTick: number;
  /** Première entreprise du compte : offerte, sans frais récurrents. */
  offerte: boolean;
  prochaineFacture: number;
  /** Tick depuis lequel la trésorerie est négative, `null` sinon. */
  deficitDepuis: number | null;
  nbFaillites: number;
  historique: Paiement[];
}

export type EtatCycle =
  'arret' | 'repos' | 'en_cours' | 'attente_entrees' | 'attente_sortie' | 'attente_personnel';

export interface Batiment {
  id: number;
  entreprise: number;
  type: string;
  lieu: number;
  /** Ville de rattachement (salariés, paye, coûts). */
  ville: number;
  /** Production active (identifiant dans le type), `null` si aucune choisie. */
  production: string | null;
  /** Avancement du cycle en cours, en ticks de travail (sans objet hors du cycle). */
  progression: number;
  /** Vrai quand les entrées du cycle sont consommées et que le cycle est en cours. */
  enCours: boolean;
  /** Coûts (centimes) des entrées consommées par le cycle en cours, reportés sur les sorties. */
  coutEntrees: { achat: number; transport: number; production: number };
  cycle: EtatCycle;
  stock: Stock;
  /** Quantités réservées par des ordres de vente ou de transport (incluses dans le stock). */
  reserve: Record<string, number>;
  salariesVoulus: number;
  salaries: number;
}

export interface Deplacement {
  vers: number;
  depart: number;
  arrivee: number;
  km: number;
}

export type PhaseVehicule = 'libre' | 'vers_origine' | 'vers_destination' | 'attente_carburant';

export interface Vehicule {
  id: number;
  entreprise: number;
  type: string;
  lieu: number;
  /** Carburant à bord, en unités de la ressource de carburant. */
  carburant: number;
  cargaison: Stock;
  /** Ordre de transport accepté, `null` si libre. */
  transport: number | null;
  phase: PhaseVehicule;
  deplacement: Deplacement | null;
  prochaineFacture: number;
  achatTick: number;
  /** Dernier tick où le véhicule a fini une tâche (utilisation, étape 4). */
  libreDepuis: number;
}

export interface LigneOrdre {
  ressource: string;
  quantite: number;
  /** Prix unitaire en centimes. */
  prix: number;
}

/** Une partie d'un échange : une entreprise et son bâtiment, ou `entreprise: null` pour le commerce extérieur. */
export interface Partie {
  entreprise: number | null;
  batiment: number | null;
  lieu: number;
}

export type EtatOrdre = 'ouvert' | 'repondu' | 'en_transport' | 'livre' | 'expire' | 'annule';

/** Ordre de vente ou d'achat. Le créateur est le vendeur (vente) ou l'acheteur (achat). */
export interface Ordre {
  id: number;
  sens: 'vente' | 'achat';
  lignes: LigneOrdre[];
  vendeur: Partie | null;
  acheteur: Partie | null;
  creeTick: number;
  expireTick: number;
  etat: EtatOrdre;
  /** Entreprise qui a répondu (null tant que l'ordre est ouvert). */
  repondant: number | null;
  /** Séquestre en cours (centimes) : acompte payé à la réponse, libéré au vendeur à la livraison. */
  sequestre: number;
  /** Prix du transport (centimes), fixé à la réponse (par défaut distance × coût). */
  prixTransport: number;
  transport: number | null;
  /** Ordre créé par l'exécution d'un ordre permanent du commerce extérieur. */
  permanent: boolean;
}

export type EtatTransport = 'ouvert' | 'accepte' | 'charge' | 'livre' | 'expire' | 'annule';

export interface OrdreTransport {
  id: number;
  ordre: number;
  origine: Partie;
  destination: Partie;
  volumeL: number;
  poidsKg: number;
  /** Prix en centimes, payé par l'acheteur à la livraison. */
  prix: number;
  etat: EtatTransport;
  creeTick: number;
  expireTick: number;
  vehicule: number | null;
}

/** Fait notable pour un joueur, lu par le serveur pour ses notifications. */
export interface EvenementJeu {
  id: number;
  tick: number;
  /** Compte concerné, `null` pour tous les joueurs. */
  compte: number | null;
  type:
    | 'faillite'
    | 'relance'
    | 'tresorerie_basse'
    | 'production_arretee'
    | 'ordre_repondu'
    | 'ordre_livre'
    | 'ordre_expire'
    | 'vehicule_arrive';
  message: string;
}

export interface Compteurs {
  cyclesTermines: number;
  ordresCrees: number;
  ordresExecutes: number;
  ordresExpires: number;
  ordresAnnules: number;
  transportsLivres: number;
  faillites: number;
  relances: number;
  /** Valeur (centimes) importée et exportée par le commerce extérieur. */
  importations: number;
  exportations: number;
  pleinsCarburant: number;
}

/** État complet du monde : uniquement des données JSON, rien de caché. */
export interface Etat {
  version: number;
  graine: number;
  tick: number;
  /** Instant (ms depuis l'époque Unix) correspondant au tick 0. */
  origineMs: number;
  rng: number;
  jour: number;
  carte: Carte;
  /** Ville de rattachement de chaque lieu (une ville se rattache à elle-même). */
  rattachement: number[];
  /** Indice = lieu ; habitants nuls hors des villes. */
  villes: Ville[];
  comptes: Comptes;
  personnes: Personne[];
  entreprises: Entreprise[];
  batiments: Batiment[];
  vehicules: Vehicule[];
  ordres: Ordre[];
  ordresTransport: OrdreTransport[];
  evenements: EvenementJeu[];
  compteurs: Compteurs;
  prochainIdPersonne: number;
  prochainIdEntreprise: number;
  prochainIdBatiment: number;
  prochainIdVehicule: number;
  prochainIdOrdre: number;
  prochainIdTransport: number;
  prochainIdEvenement: number;
}
