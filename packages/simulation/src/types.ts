import type { TypeLieu } from '@magnatte/shared';

export type Mode = 'route' | 'mer' | 'air';
export const MODES: readonly Mode[] = ['route', 'mer', 'air'];

/** Ressource produite par un site : indice du bien et poids relatif entre sites producteurs. */
export interface Ressource {
  bien: number;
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
  /** Variation propre à la ville autour de la population de son type. */
  facteurTaille: number;
  ressources: Ressource[];
}

export interface Liaison {
  id: number;
  a: number;
  b: number;
  mode: Mode;
  km: number;
  /** Multiplie la capacité de base du mode (variable de transport). */
  facteurCapacite: number;
}

/** Carte du monde : générée depuis une graine puis figée. */
export interface Carte {
  graine: number;
  lieux: Lieu[];
  liaisons: Liaison[];
}

export interface Marche {
  stock: number;
  prix: number;
  /** Demande de référence lissée, en unités par jour (ménages et intrants). */
  demande: number;
  /** Offre locale lissée, en unités par jour. */
  offre: number;
  /** Demande cumulée depuis le dernier recalcul des moyennes (unités). */
  demAcc: number;
  offAcc: number;
  /** Multiplicateur de demande du jour. */
  choc: number;
  /** Cumuls de la journée : demande exprimée, demande satisfaite, demande de référence. */
  demJour: number;
  satJour: number;
  refJour: number;
  /**
   * Compteurs cumulés depuis la création du monde (unités), lus par l'historique du serveur : production
   * locale, consommation des ménages (obtenue et voulue), intrants consommés, importations et
   * exportations du reste du monde.
   */
  cumProd: number;
  cumConso: number;
  cumVoulu: number;
  cumIntrants: number;
  cumImport: number;
  cumExport: number;
  /** Bilan de la veille. */
  satHier: number;
  couvHier: number;
  prixHier: number;
}

export interface Producteur {
  lieu: number;
  bien: number;
  capacite: number;
  capaciteInitiale: number;
  /** Marge moyenne lissée. */
  marge: number;
  revenuJour: number;
  coutJour: number;
}

/** Une expédition : un chargement qui se déplace sur le graphe. Réutilisable par les véhicules des joueurs. */
export interface Expedition {
  id: number;
  proprietaire: string;
  bien: number;
  quantite: number;
  mode: Mode;
  vehicules: number;
  /** Lieux traversés, de l'origine à la destination. */
  chemin: number[];
  /** Liaisons empruntées (une de moins que le chemin). */
  liaisons: number[];
  /** Tick d'arrivée à chaque lieu du chemin (le premier est le tick de départ). */
  ticks: number[];
  /** Tick d'arrivée à destination. */
  arrivee: number;
  /** Charge totale (volume × quantité), retirée des liaisons à l'arrivée. */
  charge: number;
  cout: number;
  /** Véhicule d'un joueur qui porte la cargaison (`null` pour les transporteurs PNJ). */
  vehicule: number | null;
}

export interface Bilan {
  initial: number[];
  produit: number[];
  importe: number[];
  exporte: number[];
  consommeMenages: number[];
  consommeIntrants: number[];
}

export interface Compteurs {
  expeditionsCreees: number;
  refusFlotte: number;
  refusLiaison: number;
}

/** Nombre de ticks (minutes de jeu) dans un jour de jeu. */
export const TICKS_PAR_JOUR = 1440;

/** Ligne d'historique d'une société : montant positif = encaissement, négatif = dépense. */
export interface Transaction {
  tick: number;
  libelle: string;
  montant: number;
}

export interface Societe {
  id: number;
  /** Identifiant du compte joueur propriétaire (une société a un seul propriétaire). */
  proprietaire: number;
  nom: string;
  tresorerie: number;
  /** Dernières transactions, la plus récente en dernier. */
  historique: Transaction[];
}

/** Cargaison d'un véhicule : un seul bien à la fois. `cout` = total payé à l'achat. */
export interface Cargaison {
  bien: number;
  quantite: number;
  cout: number;
}

/** Ordre de transport : seul « aller à un lieu » existe en V1. */
export interface Ordre {
  type: 'aller';
  destination: number;
}

export type Acquisition = 'location' | 'achat';

export interface Vehicule {
  id: number;
  societe: number;
  acquisition: Acquisition;
  /** Position sur le graphe : le lieu où il se trouve, ou le lieu de départ s'il est en route. */
  lieu: number;
  cargaison: Cargaison | null;
  ordres: Ordre[];
  /** Expédition en cours (le trajet), `null` à l'arrêt. */
  expedition: number | null;
  /** Tick de la prochaine facturation (location ou entretien). */
  prochaineFacture: number;
}

/** Sentinelle JSON-compatible pour « aucune arrivée prévue ». */
export const AUCUNE_ARRIVEE = Number.MAX_SAFE_INTEGER;

/** État complet du monde : uniquement des données JSON, rien de caché. */
export interface Etat {
  version: number;
  graine: number;
  /** Ticks simulés depuis la création (1 tick = 1 minute de jeu). */
  tick: number;
  /** Instant (ms depuis l'époque Unix) correspondant au tick 0 : calé sur l'heure de Paris à la reprise. */
  origineMs: number;
  rng: number;
  jour: number;
  carte: Carte;
  /** Indice = lieu × nombre de biens + bien. */
  marches: Marche[];
  producteurs: Producteur[];
  expeditions: Expedition[];
  prochainIdExpedition: number;
  prochaineArrivee: number;
  societes: Societe[];
  vehicules: Vehicule[];
  prochainIdSociete: number;
  prochainIdVehicule: number;
  /** Véhicules des transporteurs simulés actuellement en route. */
  flotteEnRoute: Record<Mode, number>;
  /** Charge en transit sur chaque liaison. */
  chargeLiaisons: number[];
  bilan: Bilan;
  compteurs: Compteurs;
}
