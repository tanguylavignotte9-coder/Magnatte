import { INDEX_BIENS, type TypeLieu } from './data/index.js';
import type { ParisTime } from './paris-time.js';

/** Chemin WebSocket du serveur. */
export const WS_PATH = '/ws';
/** Chemin du point de santé HTTP. */
export const HEALTH_PATH = '/sante';
/** Taille maximale d'un message client, en octets. */
export const MAX_CLIENT_MESSAGE_BYTES = 1024;

// ---------- Intentions du joueur (client → serveur) ----------

/**
 * Ce que le joueur veut faire. Le serveur valide tout (propriété, valeurs) puis le moteur revalide
 * (argent, stock, position) : le client n'a aucune autorité.
 */
export type Intention =
  | { action: 'louer_camion'; societe: number; lieu: number }
  | { action: 'acheter_camion'; societe: number; lieu: number }
  | { action: 'rendre_camion'; vehicule: number }
  | { action: 'revendre_camion'; vehicule: number }
  | { action: 'acheter'; vehicule: number; bien: string; quantite: number }
  | { action: 'vendre'; vehicule: number; quantite: number }
  | { action: 'deplacer'; vehicule: number; destination: number }
  | { action: 'donner_argent'; societe: number; montant: number };

export type ClientMessage =
  | { type: 'ping' }
  /** `id` est choisi par le client : la réponse (`accuse`) le reprend. */
  | { type: 'intention'; id: number; intention: Intention };

const MONTANT_MAX = 1_000_000_000_000;

const entier = (x: unknown): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 1_000_000_000;
const quantite = (x: unknown): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= 1_000_000;

/** Valide une intention non fiable. Retourne `null` si elle est invalide. */
export function parseIntention(data: unknown): Intention | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  switch (m['action']) {
    case 'louer_camion':
    case 'acheter_camion':
      return entier(m['societe']) && entier(m['lieu'])
        ? { action: m['action'], societe: m['societe'], lieu: m['lieu'] }
        : null;
    case 'rendre_camion':
    case 'revendre_camion':
      return entier(m['vehicule']) ? { action: m['action'], vehicule: m['vehicule'] } : null;
    case 'acheter':
      return entier(m['vehicule']) &&
        typeof m['bien'] === 'string' &&
        m['bien'] in INDEX_BIENS &&
        quantite(m['quantite'])
        ? { action: 'acheter', vehicule: m['vehicule'], bien: m['bien'], quantite: m['quantite'] }
        : null;
    case 'vendre':
      return entier(m['vehicule']) && quantite(m['quantite'])
        ? { action: 'vendre', vehicule: m['vehicule'], quantite: m['quantite'] }
        : null;
    case 'deplacer':
      return entier(m['vehicule']) && entier(m['destination'])
        ? { action: 'deplacer', vehicule: m['vehicule'], destination: m['destination'] }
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

/** Valeurs de règles utiles au client (lues dans le registre, à jour à chaque tick). */
export interface ReglesJeu {
  vitesseCamion: number;
  capaciteCamion: number;
  locationJour: number;
  prixAchat: number;
  entretienJour: number;
  /** Fraction du prix d'achat récupérée à la revente. */
  revente: number;
  sensibilitePrix: number;
  prixMin: number;
  prixMax: number;
  /** Par bien : volume et prix de base. */
  volumes: number[];
  prixBase: number[];
  /** Panier des ménages par bien (unités par jour pour 1 000 habitants) : poids des indices. */
  paniers: number[];
}

/** Nombre de valeurs par couple (lieu, bien) dans le message `marches` : prix, stock, cible, prix de la veille. */
export const CHAMPS_MARCHE = 4;

export interface TransactionPublique {
  tick: number;
  libelle: string;
  montant: number;
}

export interface VehiculePublic {
  id: number;
  acquisition: 'location' | 'achat';
  /** Lieu où il se trouve, ou lieu de départ s'il est en route. */
  lieu: number;
  cargaison: { bien: number; quantite: number; cout: number } | null;
  destination: number | null;
  /** Trajet en cours : lieux traversés et tick d'arrivée à chacun. */
  trajet: { chemin: number[]; ticks: number[] } | null;
  /** Heure d'arrivée prévue (ms depuis l'époque Unix), `null` à l'arrêt. */
  arriveeMs: number | null;
  /** Coût récurrent par jour de jeu. */
  coutJour: number;
}

export interface SocietePublique {
  id: number;
  nom: string;
  tresorerie: number;
  valeurNette: number;
  historique: TransactionPublique[];
  vehicules: VehiculePublic[];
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
  a: number;
  b: number;
  t0: number;
  t1: number;
}

/** Transporteurs simulés en route : par liaison (indice), nombre d'expéditions de a vers b puis de b vers a. */
export type FluxPnj = [liaison: number, ab: number, ba: number][];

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
  | { type: 'flux'; tick: number; liaisons: FluxPnj }
  | { type: 'accuse'; id: number; ok: true; message: string }
  | { type: 'accuse'; id: number; ok: false; erreur: string };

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
  'accuse',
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
  const champ = exige[type] as string;
  return typeof msg[champ] === 'object' && msg[champ] !== null ? (msg as ServerMessage) : null;
}
