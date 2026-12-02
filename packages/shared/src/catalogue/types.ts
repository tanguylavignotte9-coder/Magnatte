/** Types de lieu où un bâtiment peut être construit (villes et sites de ressources). */
export const TYPES_LIEU = [
  'megalopole',
  'grande_ville',
  'ville',
  'mine',
  'ferme',
  'foret',
  'puits',
  'peche',
] as const;
export type TypeLieuCatalogue = (typeof TYPES_LIEU)[number];

/** Types de sites de ressources (lieux sans habitants) : seuls ces sites fournissent une extraction. */
export const TYPES_SITE = ['mine', 'ferme', 'foret', 'puits', 'peche'] as const;

export type ClasseRessource = 'brute' | 'intermediaire' | 'finie';
export type ModeTransport = 'terre' | 'air' | 'eau';

export interface Ressource {
  id: string;
  nom: string;
  classe: ClasseRessource;
  poidsKg: number;
  volumeL: number;
  prixBase: number;
  /** Échangeable avec l'extérieur (ordres permanents des ports et aéroports). */
  echangeable: boolean;
  /** Types de sites qui fournissent cette ressource (extraction) ; vide si elle n'est pas extraite. */
  sitesExtraction: string[];
  description: string;
}

export interface LigneProduction {
  ressource: string;
  quantite: number;
}

export interface Production {
  id: string;
  nom: string;
  /** Aucune entrée : matière première extraite. */
  entrees: LigneProduction[];
  sorties: LigneProduction[];
  dureeTicks: number;
  coutCycle: number;
}

export interface TypeBatiment {
  id: string;
  nom: string;
  lieux: string[];
  productions: Production[];
  stockage: { ressources: string[]; capaciteL: number };
  salariesMax: number;
  payeJour: number;
  coutConstruction: number;
  coutJour: number;
  description: string;
}

export interface TypeVehicule {
  id: string;
  nom: string;
  mode: ModeTransport;
  /** km/h */
  vitesse: number;
  capaciteL: number;
  capaciteKg: number;
  /** Ressource consommée. */
  carburant: string;
  autonomieKm: number;
  /** Unités de la ressource de carburant par km. */
  consommationParKm: number;
  prixAchat: number;
  coutJour: number;
  description: string;
}

export interface Autorisation {
  type: string;
  max: number;
}

export interface TypeEntreprise {
  id: string;
  nom: string;
  /** Jouable (true) ou réservé aux PNJ (false). */
  joueur: boolean;
  /** Peut acheter pour revendre (intelligence « ressources » de négociant). */
  commerce: boolean;
  batiments: Autorisation[];
  vehicules: Autorisation[];
  description: string;
}

export interface Population {
  consommation: { ressource: string; quantite: number }[];
  /** Surcharges du nombre d'habitants par ville (identifiant de lieu en clé), vides par défaut. */
  habitantsVilles: Record<string, number>;
}

export interface Detaillants {
  ressources: string[];
  margeDetail: number;
  couvertureJours: number;
  partReversee: number;
}

export interface PnjInitiaux {
  lignes: { typeEntreprise: string; ville: string; nombre: number }[];
}

export interface Catalogue {
  ressources: Ressource[];
  batiments: TypeBatiment[];
  vehicules: TypeVehicule[];
  entreprises: TypeEntreprise[];
  population: Population;
  detaillants: Detaillants;
  pnj: PnjInitiaux;
}

/** Entités en liste (identifiant stable, création et suppression) et entités uniques (singletons). */
export const ENTITES_LISTE = ['ressources', 'batiments', 'vehicules', 'entreprises'] as const;
export const ENTITES_UNIQUES = ['population', 'detaillants', 'pnj'] as const;
export const ENTITES = [...ENTITES_LISTE, ...ENTITES_UNIQUES] as const;
export type EntiteListe = (typeof ENTITES_LISTE)[number];
export type EntiteUnique = (typeof ENTITES_UNIQUES)[number];
export type Entite = (typeof ENTITES)[number];

export const estEntiteListe = (e: string): e is EntiteListe =>
  (ENTITES_LISTE as readonly string[]).includes(e);
export const estEntite = (e: string): e is Entite => (ENTITES as readonly string[]).includes(e);

/** Erreur de catalogue : message en français destiné à l'administrateur. */
export class ErreurCatalogue extends Error {
  constructor(
    message: string,
    readonly problemes: string[] = [message],
  ) {
    super(message);
    this.name = 'ErreurCatalogue';
  }
}
