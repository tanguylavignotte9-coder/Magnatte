import { INDEX_BIENS, type TypeLieu } from './data/index.js';
import type { CourbePrix } from './marche.js';
import type { ParisTime } from './paris-time.js';
import type { EtatTrace, EvenementTrace } from './trace.js';

/** Chemin WebSocket du serveur. */
export const WS_PATH = '/ws';
/** Chemin du point de santé HTTP. */
export const HEALTH_PATH = '/sante';
/** Taille maximale d'un message client, en octets. */
export const MAX_CLIENT_MESSAGE_BYTES = 4096;

// ---------- Intentions du joueur (client → serveur) ----------

/**
 * Ce que le joueur veut faire. Le serveur valide tout (propriété, valeurs) puis le moteur revalide
 * (argent, stock, position) : le client n'a aucune autorité.
 */
export type EmplacementIntention = { type: 'vehicule' | 'entrepot' | 'batiment'; id: number };

/** Ordre d'un véhicule tel que l'envoie le client (les biens par identifiant). */
export type OrdreIntention =
  | { type: 'aller'; destination: number }
  | { type: 'acheter'; bien: string; quantite: number }
  | { type: 'vendre'; quantite: number | null }
  | { type: 'charger'; entrepot: number; bien: string; quantite: number }
  | { type: 'decharger'; entrepot: number; quantite: number | null };

export type Intention =
  | { action: 'louer_vehicule'; societe: number; lieu: number; mode: ModeLiaison }
  | { action: 'acheter_vehicule'; societe: number; lieu: number; mode: ModeLiaison }
  | { action: 'rendre_vehicule'; vehicule: number }
  | { action: 'revendre_vehicule'; vehicule: number }
  | { action: 'acheter'; cible: EmplacementIntention; bien: string; quantite: number }
  | { action: 'vendre'; source: EmplacementIntention; bien: string; quantite: number | null }
  | {
      action: 'transferer';
      de: EmplacementIntention;
      vers: EmplacementIntention;
      bien: string;
      quantite: number | null;
    }
  | { action: 'deplacer'; vehicule: number; destination: number }
  | { action: 'definir_ordres'; vehicule: number; ordres: OrdreIntention[]; boucle: boolean }
  | { action: 'lancer_ordres'; vehicule: number }
  | { action: 'arreter_ordres'; vehicule: number }
  | { action: 'louer_entrepot'; societe: number; lieu: number }
  | { action: 'rendre_entrepot'; entrepot: number }
  | { action: 'construire_batiment'; societe: number; lieu: number; bien: string }
  | { action: 'demolir_batiment'; batiment: number }
  | { action: 'creer_societe'; nom: string; payeur: number }
  | { action: 'virer_argent'; de: number; vers: number; montant: number }
  | { action: 'donner_argent'; societe: number; montant: number };

export type ClientMessage =
  | { type: 'ping' }
  /** `id` est choisi par le client : la réponse (`accuse`) le reprend. */
  | { type: 'intention'; id: number; intention: Intention }
  /** Abonnement au flux de trace (menu Debug) : refusé par le serveur sauf pour un administrateur. */
  | { type: 'debug'; abonne: boolean };

const MONTANT_MAX = 1_000_000_000_000;

const entier = (x: unknown): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 1_000_000_000;
const quantite = (x: unknown): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= 1_000_000;

const bienConnu = (x: unknown): x is string => typeof x === 'string' && x in INDEX_BIENS;
const mode = (x: unknown): x is ModeLiaison => x === 'route' || x === 'mer' || x === 'air';
/** Quantité facultative : un entier positif, ou `null` pour « tout ». */
const quantiteOuTout = (x: unknown): x is number | null => x === null || quantite(x);

function parseEmplacement(x: unknown): EmplacementIntention | null {
  if (typeof x !== 'object' || x === null) return null;
  const e = x as Record<string, unknown>;
  return (e['type'] === 'vehicule' || e['type'] === 'entrepot' || e['type'] === 'batiment') &&
    entier(e['id'])
    ? { type: e['type'], id: e['id'] }
    : null;
}

function parseOrdre(x: unknown): OrdreIntention | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  switch (o['type']) {
    case 'aller':
      return entier(o['destination']) ? { type: 'aller', destination: o['destination'] } : null;
    case 'acheter':
      return bienConnu(o['bien']) && quantite(o['quantite'])
        ? { type: 'acheter', bien: o['bien'], quantite: o['quantite'] }
        : null;
    case 'vendre':
      return quantiteOuTout(o['quantite']) ? { type: 'vendre', quantite: o['quantite'] } : null;
    case 'charger':
      return entier(o['entrepot']) && bienConnu(o['bien']) && quantite(o['quantite'])
        ? { type: 'charger', entrepot: o['entrepot'], bien: o['bien'], quantite: o['quantite'] }
        : null;
    case 'decharger':
      return entier(o['entrepot']) && quantiteOuTout(o['quantite'])
        ? { type: 'decharger', entrepot: o['entrepot'], quantite: o['quantite'] }
        : null;
    default:
      return null;
  }
}

/** Valide une intention non fiable. Retourne `null` si elle est invalide. */
export function parseIntention(data: unknown): Intention | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m['action']) {
    case 'louer_vehicule':
    case 'acheter_vehicule':
      return entier(m['societe']) && entier(m['lieu']) && mode(m['mode'])
        ? { action: m['action'], societe: m['societe'], lieu: m['lieu'], mode: m['mode'] }
        : null;
    case 'rendre_vehicule':
    case 'revendre_vehicule':
    case 'lancer_ordres':
    case 'arreter_ordres':
      return entier(m['vehicule']) ? { action: m['action'], vehicule: m['vehicule'] } : null;
    case 'acheter': {
      const cible = parseEmplacement(m['cible']);
      return cible !== null && bienConnu(m['bien']) && quantite(m['quantite'])
        ? { action: 'acheter', cible, bien: m['bien'], quantite: m['quantite'] }
        : null;
    }
    case 'vendre': {
      const source = parseEmplacement(m['source']);
      return source !== null && bienConnu(m['bien']) && quantiteOuTout(m['quantite'])
        ? { action: 'vendre', source, bien: m['bien'], quantite: m['quantite'] }
        : null;
    }
    case 'transferer': {
      const de = parseEmplacement(m['de']);
      const vers = parseEmplacement(m['vers']);
      return de !== null && vers !== null && bienConnu(m['bien']) && quantiteOuTout(m['quantite'])
        ? { action: 'transferer', de, vers, bien: m['bien'], quantite: m['quantite'] }
        : null;
    }
    case 'deplacer':
      return entier(m['vehicule']) && entier(m['destination'])
        ? { action: 'deplacer', vehicule: m['vehicule'], destination: m['destination'] }
        : null;
    case 'definir_ordres': {
      if (!entier(m['vehicule']) || !Array.isArray(m['ordres']) || m['ordres'].length > 100)
        return null;
      const ordres = (m['ordres'] as unknown[]).map(parseOrdre);
      return ordres.every((o) => o !== null) && typeof m['boucle'] === 'boolean'
        ? {
            action: 'definir_ordres',
            vehicule: m['vehicule'],
            ordres: ordres,
            boucle: m['boucle'],
          }
        : null;
    }
    case 'louer_entrepot':
      return entier(m['societe']) && entier(m['lieu'])
        ? { action: 'louer_entrepot', societe: m['societe'], lieu: m['lieu'] }
        : null;
    case 'rendre_entrepot':
      return entier(m['entrepot']) ? { action: 'rendre_entrepot', entrepot: m['entrepot'] } : null;
    case 'construire_batiment':
      return entier(m['societe']) && entier(m['lieu']) && bienConnu(m['bien'])
        ? {
            action: 'construire_batiment',
            societe: m['societe'],
            lieu: m['lieu'],
            bien: m['bien'],
          }
        : null;
    case 'demolir_batiment':
      return entier(m['batiment']) ? { action: 'demolir_batiment', batiment: m['batiment'] } : null;
    case 'creer_societe':
      return typeof m['nom'] === 'string' && m['nom'].length <= 80 && entier(m['payeur'])
        ? { action: 'creer_societe', nom: m['nom'], payeur: m['payeur'] }
        : null;
    case 'virer_argent':
      return entier(m['de']) &&
        entier(m['vers']) &&
        typeof m['montant'] === 'number' &&
        m['montant'] > 0 &&
        m['montant'] <= MONTANT_MAX
        ? { action: 'virer_argent', de: m['de'], vers: m['vers'], montant: m['montant'] }
        : null;
    case 'donner_argent':
      return entier(m['societe']) &&
        typeof m['montant'] === 'number' &&
        m['montant'] > 0 &&
        m['montant'] <= MONTANT_MAX
        ? { action: 'donner_argent', societe: m['societe'], montant: m['montant'] }
        : null;
    default:
      return null;
  }
}

/** Valide un message client non fiable. Retourne `null` s'il est invalide. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  if (m['type'] === 'ping') return { type: 'ping' };
  if (m['type'] === 'debug' && typeof m['abonne'] === 'boolean')
    return { type: 'debug', abonne: m['abonne'] };
  if (m['type'] === 'intention' && entier(m['id'])) {
    const intention = parseIntention(m['intention']);
    return intention === null ? null : { type: 'intention', id: m['id'], intention };
  }
  return null;
}

// ---------- Données publiques et état du joueur (serveur → client) ----------

export type ModeLiaison = 'route' | 'mer' | 'air';

export interface LieuPublic {
  id: number;
  nom: string;
  type: TypeLieu;
  x: number;
  y: number;
  masse: 0 | 1;
  port: boolean;
  aeroport: boolean;
  /** Habitants (0 pour un site de ressources). */
  habitants: number;
}

export interface LiaisonPublique {
  a: number;
  b: number;
  mode: ModeLiaison;
  km: number;
}

/** Le monde figé : envoyé une fois à la connexion. Les indices de biens suivent `BIENS`. */
export interface MondePublic {
  graine: number;
  lieux: LieuPublic[];
  liaisons: LiaisonPublique[];
  /** Couples (lieu, bien) où une entreprise simulée produit. */
  producteurs: { lieu: number; bien: number }[];
  /** Distance routière la plus courte entre deux lieux, en km (`null` : aucune route). */
  routeKm: (number | null)[][];
}

/** Règles d'un mode de transport, lues dans le registre. */
export interface ReglesVehicule {
  vitesse: number;
  capacite: number;
  locationJour: number;
  prixAchat: number;
  entretienJour: number;
  /** Fraction du prix d'achat récupérée à la revente. */
  revente: number;
  /** Carburant consommé par kilomètre. */
  consoCarburant: number;
  /** Volume chargeable par jour dans un port ou un aéroport (`null` pour la route). */
  chargementJour: number | null;
}

/** Valeurs de règles utiles au client (lues dans le registre, à jour à chaque tick). */
export interface ReglesJeu {
  vehicules: Record<ModeLiaison, ReglesVehicule>;
  /** Indice du bien carburant. */
  carburant: number;
  ordresMax: number;
  creationSociete: number;
  fraisSociete: number;
  entrepotLoyerJour: number;
  entrepotCapacite: number;
  /** Bâtiments par niveau de bien (1 à 3) : prix de construction, volume par jour, valeur comptable. */
  batiments: { cout: number; volumeJour: number; revente: number }[];
  courbePrix: CourbePrix;
  /** Par bien : volume et prix de base. */
  volumes: number[];
  prixBase: number[];
  /** Panier des ménages par bien (unités par jour pour 1 000 habitants) : poids des indices. */
  paniers: number[];
  /** Par bien : niveau (1 à 3) et intrants (indice du bien, quantité par unité produite). */
  niveaux: (1 | 2 | 3)[];
  intrants: { bien: number; qte: number }[][];
}

/** Nombre de valeurs par couple (lieu, bien) dans le message `marches` : prix, stock, cible, prix de la veille. */
export const CHAMPS_MARCHE = 4;

export interface TransactionPublique {
  tick: number;
  libelle: string;
  montant: number;
}

/** Ordre d'un véhicule dans l'état public : les biens par indice. */
export type OrdrePublic =
  | { type: 'aller'; destination: number }
  | { type: 'acheter'; bien: number; quantite: number }
  | { type: 'vendre'; quantite: number | null }
  | { type: 'charger'; entrepot: number; bien: number; quantite: number }
  | { type: 'decharger'; entrepot: number; quantite: number | null };

export interface VehiculePublic {
  id: number;
  mode: ModeLiaison;
  acquisition: 'location' | 'achat';
  /** Lieu où il se trouve, ou lieu de départ s'il est en route. */
  lieu: number;
  cargaison: { bien: number; quantite: number; cout: number } | null;
  /** Destination du trajet en cours. */
  destination: number | null;
  ordres: OrdrePublic[];
  boucle: boolean;
  curseur: number;
  statut: 'arret' | 'ordres' | 'bloque';
  /** Dernier message sur l'exécution des ordres. */
  message: string;
  /** Position dans la file de chargement du port ou de l'aéroport (1 = prochain), `null` s'il n'attend pas. */
  fileAttente: number | null;
  /** Trajet en cours : lieux traversés et tick d'arrivée à chacun. */
  trajet: { chemin: number[]; ticks: number[] } | null;
  /** Heure d'arrivée prévue (ms depuis l'époque Unix), `null` à l'arrêt. */
  arriveeMs: number | null;
  /** Coût récurrent par jour de jeu. */
  coutJour: number;
}

export interface EntrepotPublic {
  id: number;
  lieu: number;
  /** Quantité par bien (indice). */
  quantite: number[];
  volumeUtilise: number;
  capacite: number;
  loyerJour: number;
}

export interface BatimentPublic {
  id: number;
  lieu: number;
  bien: number;
  /** Stock d'intrants par bien (indice). */
  entree: number[];
  sortie: number;
  sortieMax: number;
  volumeJour: number;
  arret: 'intrants' | 'sortie_pleine' | null;
  salaireJour: number;
}

export interface SocietePublique {
  id: number;
  nom: string;
  /** Première société du compte : offerte, sans frais. */
  offerte: boolean;
  tresorerie: number;
  valeurNette: number;
  historique: TransactionPublique[];
  vehicules: VehiculePublic[];
  entrepots: EntrepotPublic[];
  batiments: BatimentPublic[];
}

export interface EtatJoueur {
  tick: number;
  /** Heure de jeu du tick courant (ms depuis l'époque Unix). */
  instantMs: number;
  societes: SocietePublique[];
}

/**
 * Ce que tous les joueurs savent d'un véhicule en mouvement : son identité, sa société et son propriétaire,
 * et le tronçon qu'il parcourt (de `a` vers `b`, entre les ticks `t0` et `t1`). Jamais la cargaison, les
 * ordres, la destination finale, la trésorerie ni le prix d'achat.
 */
export interface VehiculeVisible {
  id: number;
  societe: number;
  nomSociete: string;
  proprietaire: string;
  /** Véhicule d'un négociant simulé (affiché plus discrètement, en échantillon). */
  simule: boolean;
  a: number;
  b: number;
  t0: number;
  t1: number;
}

/** Transporteurs simulés en route : par liaison (indice), nombre d'expéditions de a vers b puis de b vers a. */
export type FluxNegociants = [liaison: number, ab: number, ba: number][];

export type ServerMessage =
  | { type: 'pong' }
  | ({ type: 'heure'; horodatage: number } & ParisTime)
  | { type: 'monde'; monde: MondePublic }
  | { type: 'regles'; regles: ReglesJeu }
  /** Tous les marchés : `CHAMPS_MARCHE` valeurs par couple (lieu, bien), lieu par lieu. */
  | { type: 'marches'; tick: number; valeurs: number[] }
  /** Un seul lieu (après une transaction) : mêmes champs, bien par bien. */
  | { type: 'marche'; lieu: number; valeurs: number[] }
  | { type: 'joueur'; joueur: EtatJoueur }
  /** Tous les véhicules en mouvement (envoyé seulement quand la liste change). */
  | { type: 'vehicules'; tick: number; vehicules: VehiculeVisible[] }
  | { type: 'flux'; tick: number; liaisons: FluxNegociants }
  /** Compteur de notifications non lues, envoyé quand il change. */
  | { type: 'notifications'; nonLues: number; derniere: string | null }
  | { type: 'accuse'; id: number; ok: true; message: string }
  | { type: 'accuse'; id: number; ok: false; erreur: string }
  /** Événements de trace récents et état de la trace (administrateurs abonnés seulement). */
  | { type: 'debug'; evenements: EvenementTrace[]; etat: EtatTrace };

export interface HealthResponse {
  statut: 'ok';
  horodatage: number;
}

const TYPES_SERVEUR = new Set([
  'pong',
  'heure',
  'monde',
  'regles',
  'marches',
  'marche',
  'joueur',
  'vehicules',
  'flux',
  'notifications',
  'accuse',
  'debug',
]);

/** Valide un message serveur côté client (forme générale ; le serveur est de confiance pour le contenu). */
export function parseServerMessage(raw: string): ServerMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const msg = data as Record<string, unknown>;
  const type = msg['type'];
  if (typeof type !== 'string' || !TYPES_SERVEUR.has(type)) return null;
  if (type === 'pong') return { type: 'pong' };
  if (type === 'heure') {
    return typeof msg['horodatage'] === 'number' &&
      typeof msg['date'] === 'string' &&
      typeof msg['heure'] === 'string'
      ? { type: 'heure', horodatage: msg['horodatage'], date: msg['date'], heure: msg['heure'] }
      : null;
  }
  if (type === 'accuse') {
    if (typeof msg['id'] !== 'number') return null;
    if (msg['ok'] === true && typeof msg['message'] === 'string')
      return { type: 'accuse', id: msg['id'], ok: true, message: msg['message'] };
    if (msg['ok'] === false && typeof msg['erreur'] === 'string')
      return { type: 'accuse', id: msg['id'], ok: false, erreur: msg['erreur'] };
    return null;
  }
  const exige: Record<string, string> = {
    monde: 'monde',
    regles: 'regles',
    joueur: 'joueur',
    marches: 'valeurs',
    marche: 'valeurs',
    vehicules: 'vehicules',
    flux: 'liaisons',
  };
  if (type === 'debug')
    return Array.isArray(msg['evenements']) && typeof msg['etat'] === 'object'
      ? (msg as ServerMessage)
      : null;
  if (type === 'notifications')
    return typeof msg['nonLues'] === 'number' ? (msg as ServerMessage) : null;
  const champ = exige[type] as string;
  return typeof msg[champ] === 'object' && msg[champ] !== null ? (msg as ServerMessage) : null;
}
