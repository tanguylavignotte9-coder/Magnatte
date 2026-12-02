import type { Catalogue } from './catalogue/types.js';
import type { Periode } from './stats.js';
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

/** Réponse au chargement d'un preset : variables après application, et variables du preset disparues du registre (ignorées). */
export interface ChargementPreset {
  variables: VariableInfo[];
  ignorees: string[];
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

/** Population d'une ville : habitants actuels et initiaux, tendance du moment. */
export interface PopulationVille {
  habitants: number;
  initiale: number;
  /** Taux de croissance annuel équivalent du moment (fraction). */
  tauxAnnuel: number;
  tendance: 'croissance' | 'stable' | 'declin';
}

export interface LieuDetail extends LieuResume {
  marches: MarcheLieu[];
  /** `null` pour un lieu qui n'est pas une ville. */
  population: PopulationVille | null;
}

export const NOM_COOKIE_SESSION = 'magnatte_session';
/** Phrase à saisir pour confirmer le démarrage d'une nouvelle partie. */
export const CONFIRMATION_NOUVELLE_PARTIE = 'NOUVELLE PARTIE';

/** Valeurs de variables lisibles par tous les joueurs (pour le wiki) : tout sauf la catégorie Système. */
export interface WikiDonnees {
  valeurs: Record<string, number | boolean>;
  catalogue: Catalogue;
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

// ---------- Statistiques et historique (lecture seule, joueurs connectés) ----------

/** Série d'un bien dans un lieu : les flux sont en unités par jour de jeu, les autres valeurs à l'instant `t`. */
export interface SerieMarche {
  lieu: number;
  /** Ticks de jeu des échantillons (heure = origineMs + tick × 60 000). */
  t: number[];
  prix: number[];
  stock: number[];
  production: number[];
  consommation: number[];
  imports: number[];
  exports: number[];
}

export interface ReponseSeries {
  bien: string;
  periode: Periode;
  tickCourant: number;
  origineMs: number;
  series: SerieMarche[];
}

export interface ReponseIndices {
  periode: Periode;
  tickCourant: number;
  origineMs: number;
  /** Ticks des points des indices. */
  t: number[];
  /** Indice du panier des ménages sur tout le monde, base 100 = prix de base. */
  panier: number[];
  categories: { niveau: 1 | 2 | 3; serie: number[] }[];
  villes: { lieu: number; serie: number[] }[];
  /** Variation du prix moyen national et volatilité de chaque bien sur la période. */
  biens: { bien: string; variation: number; volatilite: number }[];
}

export interface BilanLieu {
  lieu: number;
  production: number;
  consommation: number;
  imports: number;
  exports: number;
  stock: number;
}

export interface ReponseBilans {
  bien: string;
  periode: Periode;
  /** Durée réellement couverte, en jours de jeu. */
  jours: number;
  lieux: BilanLieu[];
}

/** Historique d'un lieu pour tous les biens : mini-courbe de prix et bilans sur la période (fiche de ville). */
export interface ReponseVille {
  lieu: number;
  periode: Periode;
  jours: number;
  /** Population actuelle et tendance (`null` hors des villes). */
  populationVille: PopulationVille | null;
  /** Habitants de la ville (échantillon journalier, dernier point = maintenant) ; vide hors des villes. */
  population: number[];
  biens: {
    bien: string;
    prix: number[];
    production: number;
    consommation: number;
    imports: number;
    exports: number;
  }[];
}

/** Évolution de la population d'une ville sur la période. */
export interface EvolutionVille {
  lieu: number;
  nom: string;
  type: string;
  habitants: number;
  initiale: number;
  /** Variation sur la période (fraction). */
  evolution: number;
  serie: number[];
}

export interface ReponsePopulations {
  periode: Periode;
  jours: number;
  villes: EvolutionVille[];
}

export interface FluxPaire {
  origine: number;
  destination: number;
  quantite: number;
  expeditions: number;
}

export interface ReponseFlux {
  bien: string;
  periode: Periode;
  jours: number;
  /** Courants des transporteurs simulés entre villes, du plus fort au plus faible. */
  paires: FluxPaire[];
  /** Volumes par liaison (indice de la liste des liaisons du monde). */
  liaisons: { liaison: number; quantite: number }[];
  /** Vos propres flux : seulement ceux de vos camions. */
  miens: FluxPaire[];
  /** Part des importations du reste du monde dans l'approvisionnement (production + imports), en %. */
  partImports: number;
}

// ---------- Notifications et alertes ----------

export interface NotificationPublique {
  id: number;
  /** Instant de la notification (ms depuis l'époque Unix). */
  quand: number;
  type: string;
  message: string;
  lu: boolean;
}

/** Alerte de prix d'un joueur : se déclenche une fois, puis se réarme à la demande. */
export interface AlertePrix {
  id: number;
  /** Indice du bien. */
  bien: number;
  lieu: number;
  sens: 'haut' | 'bas';
  seuil: number;
  armee: boolean;
}

export interface ReponseNotifications {
  nonLues: number;
  notifications: NotificationPublique[];
  alertes: AlertePrix[];
  alertesMax: number;
}

// ---------- Classement et réglages de compte ----------

export type Confidentialite = 'joueur' | 'societe' | 'anonyme';

export interface LigneClassement {
  rang: number;
  /** Nom du joueur, de la société ou « Anonyme » selon le réglage de confidentialité du compte. */
  nom: string;
  valeurNette: number;
  moi: boolean;
}

export interface ReglagesCompte {
  confidentialite: Confidentialite;
  visiteFaite: boolean;
}

// ---------- Annuaire des entreprises (lecture seule, sessions valides) ----------

export type TailleEntreprise = 'petite' | 'moyenne' | 'grande' | 'tres_grande';

/**
 * Ce que l'annuaire dit d'une entreprise. Jamais exposés : trésorerie, comptes, cargaison, ordres, prix d'achat.
 */
export interface EntrepriseResume {
  id: number;
  /** Tick de la création (converti par le client en date de Paris). */
  creeTick: number;
  nom: string;
  genre: 'joueur' | 'simule';
  /** Nom du joueur (selon son réglage de confidentialité) ou de la personne fictive propriétaire. */
  proprietaire: string;
  secteur: string;
  secteurLibelle: string;
  siegeId: number | null;
  siege: string;
  etat: 'active' | 'faillite';
  taille: TailleEntreprise;
  tailleLibelle: string;
  nbSites: number;
  nbVehicules: number;
  /** Vrai pour une entreprise du joueur qui interroge (ses détails complets sont dans « Entreprises »). */
  moi: boolean;
}

export interface SiteAnnuaire {
  lieuId: number;
  lieu: string;
  /** Type d'installation : « production » ou « entrepôt ». */
  type: 'production' | 'entrepot';
  /** Bien produit (nom), `null` pour un entrepôt. */
  bien: string | null;
}

export interface EntrepriseFiche extends EntrepriseResume {
  /** Tick de la faillite pour une entreprise disparue, `null` sinon. */
  finTick: number | null;
  sites: SiteAnnuaire[];
  vehicules: { route: number; mer: number; air: number };
}

export interface ReponseAnnuaire {
  total: number;
  page: number;
  parPage: number;
  entreprises: EntrepriseResume[];
  /** Secteurs présents, pour le filtre (clé et libellé). */
  secteurs: { cle: string; libelle: string }[];
}
