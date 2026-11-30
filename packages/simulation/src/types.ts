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
  /** Véhicules des transporteurs simulés actuellement en route. */
  flotteEnRoute: Record<Mode, number>;
  /** Charge en transit sur chaque liaison. */
  chargeLiaisons: number[];
  bilan: Bilan;
  compteurs: Compteurs;
}
