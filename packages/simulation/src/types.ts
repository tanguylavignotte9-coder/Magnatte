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
  /** Demande structurelle, en unités par jour : habitants × panier, plus les intrants des sites présents (recalculée à chaque tick). */
  demande: number;
  /** Offre structurelle, en unités par jour : capacité installée des sites présents (recalculée à chaque tick). */
  offre: number;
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
  /** Première société du compte : offerte, sans frais récurrents. */
  offerte: boolean;
  /** Tick de la prochaine facturation des frais de société (ignoré si offerte). */
  prochaineFacture: number;
  /** Tick depuis lequel la trésorerie est négative, `null` sinon (faillite au-delà d'une durée). */
  deficitDepuis: number | null;
  /** Dernières transactions, la plus récente en dernier. */
  historique: Transaction[];
}

/** Cargaison d'un véhicule : un seul bien à la fois. `cout` = total payé à l'achat. */
export interface Cargaison {
  bien: number;
  quantite: number;
  cout: number;
}

/**
 * Ordre d'un véhicule, exécuté dans l'ordre de la liste. Les ordres d'entrepôt agissent dans la ville où
 * se trouve le véhicule ; une quantité `null` désigne tout ce qui est possible.
 */
export type Ordre =
  | { type: 'aller'; destination: number }
  | { type: 'acheter'; bien: number; quantite: number }
  | { type: 'vendre'; quantite: number | null }
  | { type: 'charger'; entrepot: number; bien: number; quantite: number }
  | { type: 'decharger'; entrepot: number; quantite: number | null };

export type TypeOrdre = Ordre['type'];

/** `arret` : rien à faire ; `ordres` : la liste s'exécute ; `bloque` : un ordre impossible a arrêté la liste. */
export type StatutOrdres = 'arret' | 'ordres' | 'bloque';

export type Acquisition = 'location' | 'achat';

export interface Vehicule {
  id: number;
  societe: number;
  /** Mode : camion (route), cargo (mer, ports) ou avion-cargo (air, aéroports). */
  mode: Mode;
  acquisition: Acquisition;
  /** Position sur le graphe : le lieu où il se trouve, ou le lieu de départ s'il est en route. */
  lieu: number;
  cargaison: Cargaison | null;
  ordres: Ordre[];
  /** Répéter la liste en boucle. */
  boucle: boolean;
  /** Indice de l'ordre en cours dans la liste. */
  curseur: number;
  statut: StatutOrdres;
  /** Dernier message sur l'exécution des ordres (raison d'un blocage, fin de liste). */
  message: string;
  /** Tick d'entrée dans la file de chargement d'un port ou d'un aéroport, `null` s'il n'attend pas. */
  attenteDepuis: number | null;
  /** Expédition en cours (le trajet), `null` à l'arrêt. */
  expedition: number | null;
  /** Tick de la prochaine facturation (location ou entretien). */
  prochaineFacture: number;
}

/** Stock de marchandises d'une société dans une ville : quantités et coûts d'achat, par bien. */
export interface Entrepot {
  id: number;
  societe: number;
  lieu: number;
  quantite: number[];
  cout: number[];
  prochaineFacture: number;
  /** Jours de suite où le loyer n'a pas pu être payé. */
  impayes: number;
}

/** Bâtiment de production : un bien produit, ses intrants livrés dans son stock, une sortie bornée. */
export interface Batiment {
  id: number;
  societe: number;
  lieu: number;
  bien: number;
  /** Stock d'intrants, par bien. */
  entree: number[];
  /** Stock de produits finis (le bien produit) en attente d'être chargés ou vendus. */
  sortie: number;
  prochaineFacture: number;
  /** Raison de l'arrêt de la production (`null` : elle tourne). */
  arret: 'intrants' | 'sortie_pleine' | null;
}

/** Quota de chargement d'un port ou d'un aéroport pour un jour de jeu (file d'attente des véhicules). */
export interface ChargementLieu {
  lieu: number;
  mode: Mode;
  jour: number;
  volume: number;
}

/** Choc d'offre régional : la production d'une masse terrestre (et d'un bien, ou de tous) est multipliée par `facteur`. */
export interface Choc {
  id: number;
  debut: number;
  fin: number;
  masse: 0 | 1;
  /** Bien touché, `null` pour tous. */
  bien: number | null;
  facteur: number;
}

/** Fait notable pour un joueur, lu par le serveur pour ses notifications. */
export interface EvenementJeu {
  id: number;
  tick: number;
  /** Compte concerné, `null` pour tous les joueurs. */
  compte: number | null;
  type:
    | 'vehicule_arrive'
    | 'ordres_termines'
    | 'ordres_bloques'
    | 'vehicule_repris'
    | 'tresorerie_basse'
    | 'production_arretee'
    | 'faillite'
    | 'evenement_regional';
  message: string;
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
  entrepots: Entrepot[];
  batiments: Batiment[];
  chargements: ChargementLieu[];
  evenements: EvenementJeu[];
  chocs: Choc[];
  prochainIdChoc: number;
  prochainIdSociete: number;
  prochainIdVehicule: number;
  prochainIdEntrepot: number;
  prochainIdBatiment: number;
  prochainIdEvenement: number;
  /** Véhicules des transporteurs simulés actuellement en route. */
  flotteEnRoute: Record<Mode, number>;
  /** Charge en transit sur chaque liaison. */
  chargeLiaisons: number[];
  bilan: Bilan;
  compteurs: Compteurs;
}
