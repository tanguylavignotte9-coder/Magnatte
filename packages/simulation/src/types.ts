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

/** Population d'une ville : état qui évolue lentement avec la satisfaction des besoins (zéros hors des villes). */
export interface Population {
  /** Habitants actuels, en milliers. */
  habitants: number;
  /** Habitants à la création du monde, en milliers : référence du plafond et du plancher. */
  initiale: number;
  /** Satisfaction des besoins lissée sur quelques jours (0 à 1). */
  satisfaction: number;
  /** Taux de croissance journalier appliqué au dernier calcul (fraction, négatif en déclin). */
  taux: number;
}

/** Personne fictive, propriétaire d'entreprises simulées (nom tiré de la graine du monde). */
export interface Personne {
  id: number;
  prenom: string;
  nom: string;
}

/**
 * Site de production d'une entreprise simulée : même modèle que le bâtiment d'un joueur (niveau, recette,
 * salaire abstrait), mais il traite directement avec le marché local. `capacite` est en unités par jour ;
 * un bâtiment standard du niveau de son bien a pour capacité `production.batiment_volume_niveau*`.
 */
export interface Producteur {
  id: number;
  /** Entreprise propriétaire. */
  societe: number;
  lieu: number;
  bien: number;
  /** Capacité actuelle (en montée en charge pour une entreprise fondée) et capacité cible décidée, qui compte dans la tension. */
  capacite: number;
  capaciteCible: number;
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
  /** Entreprises simulées : faillites et fondations depuis la création du monde. */
  faillitesEntreprises: number;
  creationsEntreprises: number;
  /** Négociants : fondations, faillites, voyages décidés, listes d'ordres bloquées. */
  creationsNegociants: number;
  faillitesNegociants: number;
  /** Négociants : fermetures propres (sans véhicule, rendement trop bas) et véhicules achetés ou revendus par la règle de flotte. */
  sortiesNegociants: number;
  vehiculesAchetesNegociants: number;
  vehiculesRevendusNegociants: number;
  voyagesNegociants: number;
  ordresBloquesNegociants: number;
  /** Diagnostic des négociants : ventes (nombre, nombre à perte, pertes et gains cumulés), dépenses de carburant et d'entretien, cargaisons perdues en faillite, décisions de véhicules libres (dont sans affaire), réévaluations à l'arrivée. */
  negoVentes: number;
  negoVentesAPerte: number;
  negoPertesVentes: number;
  negoGainsVentes: number;
  negoCarburant: number;
  negoEntretien: number;
  negoCargaisonsPerdues: number;
  negoDecisions: number;
  negoSansAffaire: number;
  negoReevaluations: number;
  /** Diagnostic V2 (prompt 9) : carburant brûlé par les véhicules, kilomètres décidés à vide et chargés, marge brute attendue à la décision, entonnoir des décisions à vide sans affaire (raison la plus avancée), causes de faillite des producteurs. */
  carburantVehicules: number;
  negoKmVide: number;
  negoKmCharge: number;
  negoMargeAttendue: number;
  negoRaisonChemin: number;
  negoRaisonCarburant: number;
  negoRaisonReserve: number;
  negoRaisonDeficit: number;
  negoRaisonQuantite: number;
  negoRaisonFonds: number;
  negoRaisonPlafond: number;
  negoRaisonMarge: number;
  faillProdIntrantsRares: number;
  faillProdIntrantsChers: number;
  faillProdProduitBas: number;
  faillProdAutre: number;
  expeditionsCreees: number;
  refusLiaison: number;
}

/** Valeurs initiales des compteurs de diagnostic des négociants. */
export const COMPTEURS_DIAGNOSTIC_NEGOCIANTS = {
  negoVentes: 0,
  negoVentesAPerte: 0,
  negoPertesVentes: 0,
  negoGainsVentes: 0,
  negoCarburant: 0,
  negoEntretien: 0,
  negoCargaisonsPerdues: 0,
  negoDecisions: 0,
  negoSansAffaire: 0,
  negoReevaluations: 0,
  carburantVehicules: 0,
  sortiesNegociants: 0,
  vehiculesAchetesNegociants: 0,
  vehiculesRevendusNegociants: 0,
  negoKmVide: 0,
  negoKmCharge: 0,
  negoMargeAttendue: 0,
  negoRaisonChemin: 0,
  negoRaisonCarburant: 0,
  negoRaisonReserve: 0,
  negoRaisonDeficit: 0,
  negoRaisonQuantite: 0,
  negoRaisonFonds: 0,
  negoRaisonPlafond: 0,
  negoRaisonMarge: 0,
  faillProdIntrantsRares: 0,
  faillProdIntrantsChers: 0,
  faillProdProduitBas: 0,
  faillProdAutre: 0,
} as const;

/** Nombre de ticks (minutes de jeu) dans un jour de jeu. */
export const TICKS_PAR_JOUR = 1440;

/** Ligne d'historique d'une société : montant positif = encaissement, négatif = dépense. */
export interface Transaction {
  tick: number;
  libelle: string;
  montant: number;
}

/**
 * Une entreprise : objet unique pour les joueurs (société) et les simulées. Pour un joueur, `proprietaire` est
 * le compte ; pour une entreprise simulée, `proprietaire` vaut 0 et `personne` désigne le propriétaire fictif.
 */
export interface Societe {
  id: number;
  genre: 'joueur' | 'simule';
  /** Identifiant du compte joueur propriétaire (0 pour une entreprise simulée). */
  proprietaire: number;
  /** Propriétaire fictif d'une entreprise simulée (`null` pour un joueur). */
  personne: number | null;
  /** Ville ou site du siège (`null` pour une société de joueur). */
  siege: number | null;
  /** Secteur d'activité (voir `secteurDeBien`, ou « transport »). */
  secteur: string;
  /** Tick de création. */
  creeTick: number;
  /** `faillite` : l'entreprise a disparu (elle reste dans l'annuaire quelque temps) ; seules les simulées y passent. */
  etat: 'active' | 'faillite';
  /** Tick de la faillite, `null` tant qu'elle est active. */
  finTick: number | null;
  /** Capital de départ d'une entreprise simulée (0 pour un joueur) et total prélevé depuis par son propriétaire. */
  capital: number;
  prelevements: number;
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
  /** Négociants : patrimoine d'exploitation de la veille et rendement lissé par véhicule et par jour (voir `bilanNegociant`). */
  patrimoineVeille: number;
  rendement: number;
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
  /** Population des villes, indice = lieu (zéros pour un lieu qui n'est pas une ville). */
  populations: Population[];
  producteurs: Producteur[];
  /** Personnes fictives propriétaires des entreprises simulées. */
  personnes: Personne[];
  prochainIdPersonne: number;
  prochainIdProducteur: number;
  /** Jours consécutifs de tension du monde sur chaque bien (demande structurelle près de la capacité décidée), un par bien. */
  tensions: number[];
  /** Part (lissée) des camions des négociants sans affaire : signal d'entrée et de sortie de la flotte. */
  inactiviteFlotte: number;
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
  /** Charge en transit sur chaque liaison. */
  chargeLiaisons: number[];
  bilan: Bilan;
  compteurs: Compteurs;
}
