import type { Category, VariableType, VariableValue } from './variables/types.js';

/** Types échangés entre le serveur et le navigateur par l'API HTTP (JSON). */

export type Role = 'joueur' | 'admin';

export interface CompteInfo {
  id: number;
  nom: string;
  role: Role;
  actif: boolean;
  creeLe: number;
}

export interface SessionInfo {
  connecte: boolean;
  /** Vrai tant qu'aucun compte n'existe : la page d'accueil propose la création de l'admin. */
  initialisationRequise: boolean;
  compte: CompteInfo | null;
}

export interface VariableInfo {
  id: string;
  libelle: string;
  categorie: Category;
  type: VariableType;
  unite: string;
  min: number | null;
  max: number | null;
  defaut: VariableValue;
  description: string;
  redemarrage: boolean;
  valeur: VariableValue;
  modifiee: boolean;
  /** Variable « redémarrage requis » dont la valeur choisie n'est pas encore celle de la partie en cours. */
  enAttente: boolean;
}

export interface HistoriqueEntree {
  id: number;
  quand: number;
  auteur: string;
  variable: string;
  libelle: string;
  ancienne: VariableValue | null;
  nouvelle: VariableValue | null;
  origine: string;
}

export interface PresetInfo {
  nom: string;
  usine: boolean;
}

export interface DifferencePreset {
  id: string;
  libelle: string;
  a: VariableValue;
  b: VariableValue;
}

export interface EtatServeur {
  tick: number;
  jour: number;
  heureJeu: string;
  dateJeu: string;
  graine: number;
  dernierSnapshot: { tick: number; creeLe: number; taille: number } | null;
  nbSnapshots: number;
  derniereCopie: number | null;
  tailleBase: number;
  dureeMoyenneTickMs: number;
  erreursTick: number;
  joueursConnectes: number;
  demarreLe: number;
}

export interface LieuResume {
  id: number;
  nom: string;
  type: string;
  habitants: number;
}

export interface MarcheLieu {
  bien: string;
  nom: string;
  stock: number;
  prix: number;
  prixBase: number;
}

export interface LieuDetail extends LieuResume {
  marches: MarcheLieu[];
}

export const NOM_COOKIE_SESSION = 'magnatte_session';
/** Phrase à saisir pour confirmer le démarrage d'une nouvelle partie. */
export const CONFIRMATION_NOUVELLE_PARTIE = 'NOUVELLE PARTIE';

/** Valeurs de variables lisibles par tous les joueurs (pour le wiki) : tout sauf la catégorie Système. */
export interface WikiDonnees {
  valeurs: Record<string, number | boolean>;
}

/** Société vue par l'admin : liste de contrôle des trésoreries. */
export interface SocieteAdmin {
  id: number;
  nom: string;
  proprietaire: string;
  tresorerie: number;
  valeurNette: number;
  nbVehicules: number;
}
