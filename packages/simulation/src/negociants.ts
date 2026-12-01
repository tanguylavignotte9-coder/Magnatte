import { BIENS, arrondiCentime, devisTransaction } from '@magnatte/shared';
import { appliquerCommande, type Action } from './commandes.js';
import { creerEntrepriseSimulee, creerPersonne, prelever } from './entreprises.js';
import { estVille } from './init.js';
import { stockCible } from './marche.js';
import { kmTrajet, trajetDirect } from './ordres.js';
import type { Params } from './params.js';
import { estSaPhase } from './phases.js';
import { coutsTrajets, dureesTroncons, indexTrajet, kmDirects } from './routes.js';
import { next, nextInt, shuffle, type RngState } from './rng.js';
import { tracer, veutTracer } from './trace.js';
import { faillite } from './entreprises.js';
import {
  MODES,
  TICKS_PAR_JOUR,
  type Etat,
  type Mode,
  type Ordre,
  type Societe,
  type Vehicule,
} from './types.js';

/** Compte fictif des entreprises simulées : les mêmes commandes que les joueurs, avec ce compte comme auteur. */
const COMPTE_SIMULE = 0;

/** Exécute une commande de joueur pour le compte d'un négociant (même fonction, mêmes validations). */
function commander(s: Etat, p: Params, action: Action): boolean {
  return appliquerCommande(s, p, { tick: s.tick, compte: COMPTE_SIMULE, admin: false, action }).ok;
}

/** Villes (lieux habités) où un véhicule du mode peut apparaître. */
function villesDuMode(s: Etat, mode: Mode): number[] {
  return s.carte.lieux
    .filter((l) => estVille(l) && (mode === 'route' || (mode === 'mer' ? l.port : l.aeroport)))
    .map((l) => l.id);
}

/**
 * Répartit `total` véhicules entre `n` négociants selon une loi de rang exponentielle (taille ∝ exp(−4 × asymétrie ×
 * rang / n)), un véhicule au moins chacun : de un seul véhicule à plusieurs dizaines.
 */
export function repartirFlotte(total: number, n: number, asymetrie: number): number[] {
  const nb = Math.min(n, Math.max(0, total));
  if (nb === 0) return [];
  const poids = Array.from({ length: nb }, (_, i) => Math.exp((-4 * asymetrie * i) / nb));
  const somme = poids.reduce((a, b) => a + b, 0);
  const tailles = poids.map((w) => 1 + Math.floor(((total - nb) * w) / somme));
  let reste = total - tailles.reduce((a, b) => a + b, 0);
  for (let i = 0; reste > 0; i = (i + 1) % nb, reste--) tailles[i] = tailles[i] + 1;
  return tailles;
}

/** Achète un véhicule pour un négociant par la commande des joueurs (trésorerie débitée du prix d'achat). */
function acheterVehicule(s: Etat, p: Params, societe: Societe, lieu: number, mode: Mode): boolean {
  const ok = commander(s, p, { type: 'acheter_vehicule', societe: societe.id, lieu, mode });
  if (ok && veutTracer(1, societe.id))
    tracer(s, 'entreprise', 'vehicule_achat', 1, `${societe.nom} : achat d'un véhicule (${mode})`, {
      acteurId: societe.id,
      lieuId: lieu,
      detail: { mode, tresorerie: Math.round(societe.tresorerie) },
    });
  return ok;
}

/**
 * Négociants initiaux : la flotte initiale (camions dimensionnés sur la demande de transport, cargos et avions des variables) est répartie entre `transport.negociants_nombre`
 * entreprises de tailles très inégales (un camion à plusieurs dizaines) ; les cargos et les avions vont aux plus
 * grosses. Chaque négociant paie ses véhicules (commande d'achat) puis garde un fonds de roulement.
 */
export function fonderNegociantsInitiaux(
  s: Etat,
  p: Params,
  rng: RngState,
  flotte: Record<Mode, number>,
): void {
  const n = p.negociants.nombre;
  const camions = repartirFlotte(Math.round(flotte.route), n, p.negociants.asymetrie);
  const nb = camions.length;
  if (nb === 0) return;
  const parMode: Record<Mode, number[]> = {
    route: camions,
    mer: new Array<number>(nb).fill(0),
    air: new Array<number>(nb).fill(0),
  };
  for (const [mode, part] of [
    ['mer', 2],
    ['air', 3],
  ] as const) {
    const gros = Math.max(1, Math.ceil(nb / (part + 2)));
    for (let k = 0; k < Math.round(flotte[mode]); k++)
      parMode[mode][k % gros] = parMode[mode][k % gros] + 1;
  }
  const villes = new Map<Mode, number[]>(MODES.map((m) => [m, villesDuMode(s, m)]));
  for (let i = 0; i < nb; i++) {
    const vehicules = MODES.reduce((t, m) => t + parMode[m][i], 0);
    const prix = MODES.reduce((t, m) => t + parMode[m][i] * p.vehicule[m].prixAchat, 0);
    const capital = prix + vehicules * p.negociants.fondsVehicule;
    const places = shuffle(rng, villes.get(parMode.route[i] > 0 ? 'route' : 'mer') ?? []);
    const personne =
      s.personnes.length > 0 && next(rng) < p.entreprises.proprietaireExistant
        ? s.personnes[nextInt(rng, 0, s.personnes.length - 1)].id
        : creerPersonne(s);
    const societe = creerEntrepriseSimulee(s, 'transport', places[0] ?? 0, personne, capital);
    for (const mode of MODES) {
      const lieux = villes.get(mode) ?? [];
      for (let k = 0; k < parMode[mode][i]; k++)
        acheterVehicule(s, p, societe, lieux[nextInt(rng, 0, lieux.length - 1)] ?? 0, mode);
    }
  }
}

// ---------- Fret commun et politique de décision ----------

/** Niveaux de l'entonnoir des décisions à vide sans affaire (du plus lointain d'une affaire au plus proche). */
const RAISONS = [
  'negoRaisonChemin',
  'negoRaisonCarburant',
  'negoRaisonReserve',
  'negoRaisonDeficit',
  'negoRaisonQuantite',
  'negoRaisonFonds',
  'negoRaisonPlafond',
  'negoRaisonMarge',
] as const;
const [CHEMIN, CARBURANT, RESERVE, DEFICIT, QUANTITE, FONDS, PLAFOND, MARGE] = [
  0, 1, 2, 3, 4, 5, 6, 7,
];

/** Une route de fret possible : acheter le bien `b` en `o`, le vendre en `d` (un mode, un trajet direct). */
interface Offre {
  o: number;
  d: number;
  b: number;
  km: number;
  /** Durée du trajet (ticks) et valeur approchée d'un plein (écart de prix moins frais), sans impact de prix. */
  duree: number;
  valeur: number;
}

/** Offres d'un mode, triées par valeur décroissante, et meilleure valeur de départ par lieu (pour la tournée). */
interface OffresMode {
  liste: Offre[];
  valeurDepuis: Float64Array;
  /** Niveau d'entonnoir quand la liste est vide : pourquoi il n'existe aucune offre. */
  niveauVide: number;
  /**
   * Offres refusées dans ce tick pour une raison qui ne dépend pas du véhicule (réserve, déficit, lot minimal, marge
   * après impact des prix) et leur niveau : les choix du tick ne font qu'aggraver ces refus (réservations, marchandises
   * en route), donc aucun autre véhicule ne les réévalue. Sans cette mémoire, le budget d'évaluations d'un véhicule
   * s'épuise sur les offres que le classement approché surestime, avant d'atteindre les bonnes (décision 033).
   */
  refusees: Map<Offre, number>;
}

/**
 * Contexte de fret d'un tick, commun à tous les négociants qui décident : marchandises en route vers chaque marché,
 * marchandises à charger (véhicules en route vers leur origine) et offres par mode. Il se recalcule à partir de
 * l'état à chaque tick (aucun état caché) ; les choix du tick le mettent à jour pour que deux véhicules ne visent pas
 * le même déficit ni la même réserve.
 */
export interface Fret {
  enRoute: Float64Array;
  preleve: Float64Array;
  offres: Partial<Record<Mode, OffresMode>>;
  /** Distances (km) et durées (ticks) des trajets directs d'un mode, indexées par `indexTrajet` (NaN si impossible). */
  km: Float64Array;
  temps: Float64Array;
  /** Déplacements à vide depuis un lieu (par mode) : durée et coût vers chaque origine possible (NaN si impossible). */
  vide: Map<number, { duree: Float64Array; cout: Float64Array; km: Float64Array }>;
  /** Meilleures offres approchées depuis un lieu (par mode), mémorisées dans le tick. */
  candidats: Map<number, { offre: Offre; score: number }[]>;
  /** Niveau d'entonnoir d'un lieu sans aucune offre intéressante (aucune offre accessible, ou aucune qui rapporte). */
  sansCandidat: Map<number, number>;
}

const arrondiBas = (x: number): number => Math.floor(x * 100) / 100;

/** Le stock local de carburant couvre-t-il le trajet (avec une marge) ? */
function carburantSuffisant(s: Etat, p: Params, mode: Mode, lieu: number, km: number): boolean {
  return s.marches[lieu * p.biens.length + p.carburant].stock >= 2 * p.consoCarburant[mode] * km;
}

/** Coût de détention d'un véhicule pendant `ticks` : entretien et amortissement. */
const detention = (p: Params, mode: Mode, ticks: number): number =>
  (p.vehicule[mode].entretienJour + p.negociants.amortissementJour * p.vehicule[mode].prixAchat) *
  (ticks / TICKS_PAR_JOUR);

/**
 * Marchandises déjà en route vers chaque marché (cargaisons en trajet, cargaisons chargées qui vont partir, achats
 * programmés) et marchandises à charger à chaque origine (achats programmés par des véhicules qui n'ont pas encore
 * chargé), tous acteurs confondus (négociants, joueurs, expéditions de l'ancien répartiteur).
 */
export function enRouteVers(s: Etat, p: Params): { enRoute: Float64Array; preleve: Float64Array } {
  const g = p.biens.length;
  const enRoute = new Float64Array(s.carte.lieux.length * g);
  const preleve = new Float64Array(s.carte.lieux.length * g);
  for (const e of s.expeditions) {
    if (e.vehicule === null && e.bien >= 0)
      enRoute[e.chemin[e.chemin.length - 1] * g + e.bien] += e.quantite;
  }
  const expeditions = new Map(s.expeditions.map((e) => [e.id, e]));
  for (const v of s.vehicules) {
    const expedition = v.expedition === null ? undefined : expeditions.get(v.expedition);
    if (expedition !== undefined && v.cargaison !== null) {
      enRoute[expedition.chemin[expedition.chemin.length - 1] * g + v.cargaison.bien] +=
        v.cargaison.quantite;
      continue;
    }
    if (v.statut !== 'ordres') continue;
    let bien = v.cargaison?.bien ?? -1;
    let quantite = v.cargaison?.quantite ?? 0;
    let lieu = v.lieu;
    for (const o of v.ordres.slice(v.curseur)) {
      if (o.type === 'aller') {
        if (bien >= 0) {
          enRoute[o.destination * g + bien] += quantite;
          break;
        }
        lieu = o.destination;
      } else if (o.type === 'acheter' && bien < 0) {
        bien = o.bien;
        quantite = o.quantite;
        preleve[lieu * g + bien] += quantite;
      }
    }
  }
  return { enRoute, preleve };
}

/** Offres d'un mode : toutes les paires (origine avec stock au-dessus de la réserve, destination en déficit) à écart de prix positif. */
function construireOffres(s: Etat, p: Params, fret: Fret, mode: Mode): OffresMode {
  const g = p.biens.length;
  const n = s.carte.lieux.length;
  const liste: Offre[] = [];
  const valeurDepuis = new Float64Array(n);
  let sources = 0;
  let puits = 0;
  for (let b = 0; b < g; b++) {
    const bien = p.biens[b];
    const dispos: { o: number; q: number }[] = [];
    const manques: { d: number; q: number }[] = [];
    for (let l = 0; l < n; l++) {
      const m = s.marches[l * g + b];
      const cible = stockCible(m, p);
      const dispo = m.stock - p.reserveOrigine * cible - fret.preleve[l * g + b];
      if (dispo > 0) dispos.push({ o: l, q: dispo });
      const manque = (cible - m.stock - fret.enRoute[l * g + b]) * p.partComblee;
      if (manque > 0) manques.push({ d: l, q: manque });
    }
    sources += dispos.length;
    puits += manques.length;
    const charge = p.capacite[mode] / bien.volume;
    for (const { o, q: qo } of dispos) {
      const prixO = s.marches[o * g + b].prix;
      const prixCarburant = s.marches[o * g + p.carburant].prix;
      for (const { d, q: qd } of manques) {
        if (d === o) continue;
        const prixD = s.marches[d * g + b].prix;
        if (prixD <= prixO) continue;
        const q = Math.min(charge, qo, qd);
        if (q * bien.volume < p.lotMin) continue;
        const idx = indexTrajet(n, o, d, mode);
        const km = fret.km[idx];
        if (Number.isNaN(km)) continue;
        const duree = fret.temps[idx];
        const frais = p.consoCarburant[mode] * km * prixCarburant + detention(p, mode, duree);
        const valeur = (prixD - prixO) * q - frais;
        if (valeur <= 0 || valeur < p.margeMin * (prixO * q + frais)) continue;
        liste.push({ o, d, b, km, duree, valeur });
        if (valeur > valeurDepuis[o]) valeurDepuis[o] = valeur;
      }
    }
  }
  liste.sort((a, b) => b.valeur - a.valeur);
  return {
    liste,
    valeurDepuis,
    niveauVide: sources === 0 ? RESERVE : puits === 0 ? DEFICIT : MARGE,
    refusees: new Map(),
  };
}

/** Contexte de fret du tick (les offres de chaque mode sont construites à la demande). */
export function construireFret(s: Etat, p: Params): Fret {
  return {
    ...enRouteVers(s, p),
    offres: {},
    km: kmDirects(s.carte),
    temps: coutsTrajets(s.carte, p).temps,
    vide: new Map(),
    candidats: new Map(),
    sansCandidat: new Map(),
  };
}

/** Durée, coût et distance du déplacement à vide d'un véhicule de `mode` depuis `lieu` vers chaque origine (mémorisés dans le tick). */
export function videDepuis(s: Etat, p: Params, fret: Fret, mode: Mode, lieu: number) {
  const cle = lieu * 3 + MODES.indexOf(mode);
  let r = fret.vide.get(cle);
  if (r !== undefined) return r;
  const n = s.carte.lieux.length;
  const g = p.biens.length;
  const prixCarburant = s.marches[lieu * g + p.carburant].prix;
  r = {
    duree: new Float64Array(n),
    cout: new Float64Array(n),
    km: new Float64Array(n),
  };
  for (let o = 0; o < n; o++) {
    const idx = indexTrajet(n, lieu, o, mode);
    const km = o === lieu ? 0 : fret.km[idx];
    r.km[o] = km;
    r.duree[o] = o === lieu ? 0 : fret.temps[idx];
    r.cout[o] =
      o === lieu || Number.isNaN(km)
        ? 0
        : p.consoCarburant[mode] * km * prixCarburant + detention(p, mode, fret.temps[idx]);
  }
  fret.vide.set(cle, r);
  return r;
}

export function offresDuMode(s: Etat, p: Params, fret: Fret, mode: Mode): OffresMode {
  fret.offres[mode] ??= construireOffres(s, p, fret, mode);
  return fret.offres[mode];
}

/** Choix d'un véhicule : l'offre, la quantité, et ce que le déplacement à vide lui coûte. */
interface Choix {
  offre: Offre;
  quantite: number;
  net: number;
  brute: number;
  score: number;
  /** Kilomètres à vide jusqu'à l'origine. */
  kmVide: number;
}

/** Fractions de la quantité maximale essayées pour trouver celle qui maximise le profit après impact des prix. */
const FRACTIONS = [1, 0.75, 0.5, 0.3, 0.15] as const;

/**
 * Évalue une offre pour un véhicule : coût du déplacement à vide jusqu'à l'origine, quantité qui maximise le profit
 * attendu après impact sur le prix d'achat et sur le prix de vente (devis exacts, marchandises en route comprises),
 * dans la limite de la trésorerie, valeur de la tournée (meilleure affaire au départ de la destination). Renvoie le
 * choix, ou le niveau d'entonnoir où l'offre échoue.
 */
export function evaluerOffre(
  s: Etat,
  p: Params,
  v: Vehicule,
  tresorerie: number,
  fret: Fret,
  mode: OffresMode,
  offre: Offre,
): Choix | number {
  const g = p.biens.length;
  const { o, d, b } = offre;
  const tableVide = videDepuis(s, p, fret, v.mode, v.lieu);
  if (Number.isNaN(tableVide.km[o])) return CHEMIN;
  if (o !== v.lieu && !carburantSuffisant(s, p, v.mode, v.lieu, tableVide.km[o])) return CARBURANT;
  const vide = { km: tableVide.km[o], duree: tableVide.duree[o], cout: tableVide.cout[o] };
  if (!carburantSuffisant(s, p, v.mode, o, offre.km)) return CARBURANT;
  const bien = p.biens[b];
  const mo = s.marches[o * g + b];
  const md = s.marches[d * g + b];
  const cibleO = stockCible(mo, p);
  const cibleD = stockCible(md, p);
  const dispo = mo.stock - p.reserveOrigine * cibleO - fret.preleve[o * g + b];
  const deficit = (cibleD - md.stock - fret.enRoute[d * g + b]) * p.partComblee;
  const refuser = (niveau: number): number => {
    mode.refusees.set(offre, niveau);
    return niveau;
  };
  if (dispo <= 0) return refuser(RESERVE);
  if (deficit <= 0) return refuser(DEFICIT);
  const q0 = Math.min(p.capacite[v.mode] / bien.volume, dispo, deficit);
  if (q0 * bien.volume < p.lotMin) return refuser(QUANTITE);
  const jours = offre.duree / TICKS_PAR_JOUR;
  const fixes =
    p.consoCarburant[v.mode] * offre.km * s.marches[o * g + p.carburant].prix +
    detention(p, v.mode, 2 * offre.duree);
  const entreeO = { stock: mo.stock, cible: cibleO, prixBase: bien.prixBase, courbe: p.courbe };
  const entreeD = {
    stock: md.stock + fret.enRoute[d * g + b],
    cible: cibleD,
    prixBase: bien.prixBase,
    courbe: p.courbe,
  };
  const plafondArgent = tresorerie * p.negociants.partCargaison;
  const dispoArgent = Math.max(0, Math.min(plafondArgent, tresorerie - fixes - vide.cout));
  let meilleur: { q: number; net: number; brute: number; cout: number } | null = null;
  let niveau = QUANTITE;
  let limiteParArgent = false;
  for (const f of FRACTIONS) {
    let q = arrondiBas(q0 * f);
    if (q * bien.volume < p.lotMin) continue;
    let achat = devisTransaction(entreeO, q, 'achat').total;
    if (achat > dispoArgent) {
      limiteParArgent = true;
      q = arrondiBas((q * dispoArgent) / Math.max(achat, 1e-9));
      if (q * bien.volume < p.lotMin) {
        niveau = Math.max(niveau, plafondArgent < tresorerie - fixes - vide.cout ? PLAFOND : FONDS);
        continue;
      }
      achat = devisTransaction(entreeO, q, 'achat').total;
    }
    const vente = devisTransaction(entreeD, q, 'vente').total;
    const cout = achat + fixes + p.valeurTemps * achat * jours;
    const net = vente - cout;
    if (meilleur === null || net > meilleur.net) meilleur = { q, net, brute: vente - achat, cout };
  }
  if (meilleur === null) return niveau;
  if (meilleur.net <= 0 || meilleur.net < p.margeMin * meilleur.cout)
    return limiteParArgent ? MARGE : refuser(MARGE);
  const valeur = meilleur.net + p.negociants.poidsRetour * mode.valeurDepuis[d] - vide.cout;
  if (valeur <= 0) return MARGE;
  return {
    offre,
    quantite: meilleur.q,
    net: meilleur.net,
    brute: meilleur.brute,
    score: valeur / (vide.duree + offre.duree + 60),
    kmVide: vide.km,
  };
}

/**
 * Évaluation exacte des offres dans l'ordre de leur score approché : on s'arrête après `OFFRES_RETENUES` offres
 * acceptables, ou `OFFRES_EXAMINEES` offres examinées (borne technique du coût d'une décision).
 */
const OFFRES_RETENUES = 4;
/**
 * Évaluations coûteuses (devis avec impact) par décision. Les refus bon marché (chemin, carburant, réserve, déficit
 * déjà réservés) ne comptent pas. Égale à la liste approchée : le classement approché surestime beaucoup d'offres
 * (sur la masse de Sombrelac, 329 sur 404 sont refusées, la bonne est au rang 259), une limite plus basse affame la
 * masse (décision 033) ; les refus mémorisés dans le tick (`OffresMode.refusees`) bornent le coût.
 */
const OFFRES_EXAMINEES = 400;
/** Taille de la liste d'offres approchées gardée par lieu : assez grande pour que les offres réservées par les camions précédents ne masquent pas les suivantes. */
const OFFRES_CANDIDATES = 400;

/** Diagnostic d'une décision (trace détaillée) : entonnoir des offres examinées et leur sort. */
interface DiagnosticDecision {
  offres: number;
  candidates: number;
  /** Refus par raison (nom du compteur d'entonnoir) ; `memorises` : refus déjà connus dans le tick. */
  refus: Record<string, number>;
  memorises: number;
  evaluees: number;
  exemples: Record<string, unknown>[];
  retenues: Record<string, unknown>[];
}

const nouveauDiagnostic = (): DiagnosticDecision => ({
  offres: 0,
  candidates: 0,
  refus: {},
  memorises: 0,
  evaluees: 0,
  exemples: [],
  retenues: [],
});

/** Nombre d'exemples d'offres refusées gardés dans le détail d'une décision. */
const EXEMPLES_TRACE = 5;

function descriptionOffre(
  s: Etat,
  _p: Params,
  o: Offre,
  quantite?: number,
  net?: number,
): Record<string, unknown> {
  return {
    bien: BIENS[o.b].nom,
    origine: s.carte.lieux[o.o].nom,
    destination: s.carte.lieux[o.d].nom,
    km: Math.round(o.km),
    valeurApprochee: Math.round(o.valeur),
    ...(quantite === undefined ? {} : { quantite, gainNet: Math.round(net ?? 0) }),
  };
}

function noterRefus(
  diag: DiagnosticDecision,
  s: Etat,
  p: Params,
  offre: Offre,
  niveau: number,
  memorise: boolean,
): void {
  const raison = RAISONS[niveau] ?? 'inconnue';
  diag.refus[raison] = (diag.refus[raison] ?? 0) + 1;
  if (memorise) diag.memorises++;
  else diag.evaluees++;
  if (diag.exemples.length < EXEMPLES_TRACE && niveau >= QUANTITE)
    diag.exemples.push({ ...descriptionOffre(s, p, offre), refusee: raison });
}

/** Meilleure affaire d'un véhicule à l'arrêt, ou le niveau d'entonnoir atteint par la meilleure offre refusée. */
function meilleureAffaire(
  s: Etat,
  p: Params,
  v: Vehicule,
  tresorerie: number,
  fret: Fret,
  diag: DiagnosticDecision | null = null,
): Choix | number {
  const mode = offresDuMode(s, p, fret, v.mode);
  if (diag !== null) diag.offres = mode.liste.length;
  if (mode.liste.length === 0) return mode.niveauVide;
  const cle = v.lieu * 3 + MODES.indexOf(v.mode);
  let approchees = fret.candidats.get(cle);
  if (approchees === undefined) {
    // Classement approché : valeur du plein plus tournée, moins le déplacement à vide (sans devis), mémorisé par lieu et mode.
    const tableVide = videDepuis(s, p, fret, v.mode, v.lieu);
    const haut: { offre: Offre; score: number }[] = [];
    let accessibles = 0;
    for (const offre of mode.liste) {
      if (Number.isNaN(tableVide.km[offre.o])) continue;
      accessibles++;
      const valeur =
        offre.valeur +
        p.negociants.poidsRetour * mode.valeurDepuis[offre.d] -
        tableVide.cout[offre.o];
      if (valeur <= 0) continue;
      const score = valeur / (tableVide.duree[offre.o] + offre.duree + 60);
      if (haut.length === OFFRES_CANDIDATES && score <= haut[haut.length - 1].score) continue;
      let i = haut.length;
      while (i > 0 && haut[i - 1].score < score) i--;
      haut.splice(i, 0, { offre, score });
      if (haut.length > OFFRES_CANDIDATES) haut.pop();
    }
    approchees = haut;
    fret.candidats.set(cle, approchees);
    if (haut.length === 0) fret.sansCandidat.set(cle, accessibles > 0 ? MARGE : CHEMIN);
  }
  if (diag !== null) diag.candidates = approchees.length;
  let niveau = fret.sansCandidat.get(cle) ?? CHEMIN;
  let meilleur: Choix | null = null;
  let retenues = 0;
  let couteuses = 0;
  for (const { offre } of approchees) {
    const dejaRefusee = mode.refusees.get(offre);
    if (dejaRefusee !== undefined) {
      niveau = Math.max(niveau, dejaRefusee);
      if (diag !== null) noterRefus(diag, s, p, offre, dejaRefusee, true);
      continue;
    }
    const r = evaluerOffre(s, p, v, tresorerie, fret, mode, offre);
    if (typeof r === 'number') {
      niveau = Math.max(niveau, r);
      if (diag !== null) noterRefus(diag, s, p, offre, r, false);
      if (r >= QUANTITE && ++couteuses >= OFFRES_EXAMINEES) break;
    } else {
      retenues++;
      if (diag !== null) diag.retenues.push(descriptionOffre(s, p, r.offre, r.quantite, r.net));
      if (meilleur === null || r.score > meilleur.score) meilleur = r;
      if (retenues >= OFFRES_RETENUES) break;
    }
  }
  return meilleur ?? niveau;
}

/** Un véhicule est libre s'il est à l'arrêt (ordres terminés ou bloqués) et n'attend pas dans une file. */
const estLibre = (v: Vehicule): boolean =>
  v.expedition === null && v.attenteDepuis === null && v.statut !== 'ordres';

/** Recette attendue de la vente de `quantite` d'un bien dans un lieu, avec les marchandises déjà en route comptées dans le stock. */
function recetteAttendue(
  s: Etat,
  p: Params,
  lieu: number,
  bien: number,
  quantite: number,
  enRoute: Float64Array,
): number {
  const g = p.biens.length;
  const m = s.marches[lieu * g + bien];
  return devisTransaction(
    {
      stock: m.stock + enRoute[lieu * g + bien],
      cible: stockCible(m, p),
      prixBase: (p.biens[bien] as { prixBase: number }).prixBase,
      courbe: p.courbe,
    },
    quantite,
    'vente',
  ).total;
}

/**
 * Réévaluation à l'arrivée : si la vente sur place se ferait à perte (recette sous le coût d'achat), cherche parmi
 * les marchés proches (liaison directe, dans le rayon `transport.negociants_rayon_reevaluation`) celui dont la
 * recette attendue, déduction faite du trajet (carburant, entretien, amortissement), dépasse la vente locale d'au
 * moins `transport.marge_min`. Sinon `null` : le négociant vend sur place.
 */
function autreDestination(
  s: Etat,
  p: Params,
  v: Vehicule & { cargaison: NonNullable<Vehicule['cargaison']> },
  enRoute: Float64Array,
): number | null {
  const rayon = p.negociants.rayonReevaluation;
  const { bien, quantite, cout } = v.cargaison;
  const local = recetteAttendue(s, p, v.lieu, bien, quantite, new Float64Array(enRoute.length));
  if (!(rayon > 0) || local >= cout) return null;
  const prixCarburant = s.marches[v.lieu * p.biens.length + p.carburant].prix;
  let meilleur: { lieu: number; gain: number } | null = null;
  for (let d = 0; d < s.carte.lieux.length; d++) {
    if (d === v.lieu) continue;
    const trajet = trajetDirect(s, v, v.lieu, d);
    if (trajet === null || kmTrajet(trajet) > rayon) continue;
    if (!carburantSuffisant(s, p, v.mode, v.lieu, kmTrajet(trajet))) continue;
    const duree = dureesTroncons(trajet, p).reduce((a, b) => a + b, 0);
    const frais =
      p.consoCarburant[v.mode] * kmTrajet(trajet) * prixCarburant + detention(p, v.mode, duree);
    const gain = recetteAttendue(s, p, d, bien, quantite, enRoute) - frais - local;
    if (gain > p.margeMin * local && (meilleur === null || gain > meilleur.gain))
      meilleur = { lieu: d, gain };
  }
  return meilleur?.lieu ?? null;
}

/**
 * Décision d'un négociant à sa phase : pour chaque véhicule libre, arrivé avec sa cargaison il la vend sur place (ou
 * va la vendre ailleurs si la vente locale serait à perte) ; à vide il prend la meilleure affaire du fret commun (aller
 * à l'origine si besoin, acheter, aller), évaluée avec la quantité qui maximise le profit après impact et la valeur
 * du retour chargé. Tout passe par les commandes des joueurs (`definir_ordres`, `lancer_ordres`).
 */
export function decisionNegociant(
  s: Etat,
  p: Params,
  societe: Societe,
  fret: Fret = construireFret(s, p),
): void {
  const libres = s.vehicules.filter((v) => v.societe === societe.id && estLibre(v));
  if (libres.length === 0) return;
  const g = p.biens.length;
  const lancer = (v: Vehicule, ordres: Ordre[]): boolean =>
    commander(s, p, { type: 'definir_ordres', vehicule: v.id, ordres, boucle: false }) &&
    commander(s, p, { type: 'lancer_ordres', vehicule: v.id });
  for (const v of libres) {
    if (v.statut === 'bloque') {
      s.compteurs.ordresBloquesNegociants++;
      if (veutTracer(2, societe.id, v.id))
        tracer(s, 'transport', 'ordres_bloques', 2, `Véhicule n° ${v.id} : ordres bloqués`, {
          acteurId: societe.id,
          vehicule: v.id,
          lieuId: v.lieu,
          gravite: 'avertissement',
        });
    }
    if (v.cargaison !== null) {
      const ailleurs = autreDestination(s, p, { ...v, cargaison: v.cargaison }, fret.enRoute);
      if (ailleurs !== null) {
        const { bien, quantite } = v.cargaison;
        if (
          lancer(v, [
            { type: 'aller', destination: ailleurs },
            { type: 'vendre', quantite: null },
          ])
        ) {
          fret.enRoute[ailleurs * g + bien] += quantite;
          s.compteurs.negoReevaluations++;
          if (veutTracer(1, societe.id, v.id, bien))
            tracer(
              s,
              'transport',
              'reevaluation',
              1,
              `Véhicule n° ${v.id} : cargaison redirigée vers ${s.carte.lieux[ailleurs].nom}`,
              {
                acteurId: societe.id,
                vehicule: v.id,
                bienId: bien,
                lieuId: v.lieu,
                detail: { quantite, destination: s.carte.lieux[ailleurs].nom },
              },
            );
          continue;
        }
      }
      lancer(v, [{ type: 'vendre', quantite: null }]);
      continue;
    }
    s.compteurs.negoDecisions++;
    const diag = veutTracer(2, societe.id, v.id) ? nouveauDiagnostic() : null;
    const choix = meilleureAffaire(s, p, v, societe.tresorerie, fret, diag);
    if (typeof choix === 'number') {
      s.compteurs.negoSansAffaire++;
      s.compteurs[RAISONS[choix]]++;
      if (diag !== null)
        tracer(
          s,
          'transport',
          'sans_affaire',
          2,
          `Véhicule n° ${v.id} à ${s.carte.lieux[v.lieu].nom} : pas d'affaire (${RAISONS[choix]})`,
          {
            acteurId: societe.id,
            vehicule: v.id,
            lieuId: v.lieu,
            detail: {
              mode: v.mode,
              tresorerie: Math.round(societe.tresorerie),
              niveau: RAISONS[choix],
              ...diag,
            },
          },
        );
      continue;
    }
    const { o, d, b } = choix.offre;
    const ordres: Ordre[] = [
      ...(o === v.lieu ? [] : [{ type: 'aller', destination: o } as const]),
      { type: 'acheter', bien: b, quantite: choix.quantite },
      { type: 'aller', destination: d },
    ];
    if (lancer(v, ordres)) {
      fret.preleve[o * g + b] += choix.quantite;
      fret.enRoute[d * g + b] += choix.quantite;
      s.compteurs.voyagesNegociants++;
      s.compteurs.negoMargeAttendue += choix.brute;
      s.compteurs.negoKmCharge += choix.offre.km;
      s.compteurs.negoKmVide += choix.kmVide;
      if (veutTracer(1, societe.id, v.id, b))
        tracer(
          s,
          'transport',
          'depart',
          1,
          `Véhicule n° ${v.id} : ${choix.quantite} × ${BIENS[b].nom}, ${s.carte.lieux[o].nom} → ${s.carte.lieux[d].nom}`,
          {
            acteurId: societe.id,
            vehicule: v.id,
            bienId: b,
            lieuId: o,
            detail: {
              mode: v.mode,
              depuis: s.carte.lieux[v.lieu].nom,
              origine: s.carte.lieux[o].nom,
              destination: s.carte.lieux[d].nom,
              quantite: choix.quantite,
              kmCharge: Math.round(choix.offre.km),
              kmVide: Math.round(choix.kmVide),
              margeBrute: Math.round(choix.brute),
              gainNet: Math.round(choix.net),
              tresorerie: Math.round(societe.tresorerie),
              repositionnement: o !== v.lieu,
              ...(diag === null ? {} : { entonnoir: diag }),
            },
          },
        );
    }
  }
}

// ---------- Vie des négociants : rendement, flotte endogène, fondation ----------

/** Patrimoine d'exploitation : trésorerie, prélèvements du propriétaire, véhicules à leur prix d'achat, cargaisons à leur coût. */
function patrimoine(s: Etat, p: Params, societe: Societe): number {
  let total = societe.tresorerie + societe.prelevements;
  for (const v of s.vehicules) {
    if (v.societe !== societe.id) continue;
    total += p.vehicule[v.mode].prixAchat + (v.cargaison?.cout ?? 0);
  }
  return total;
}

/** Mode le plus nombreux de la flotte d'un négociant (la route en cas d'égalité) et prix d'achat moyen de ses véhicules. */
function profilFlotte(
  s: Etat,
  p: Params,
  societe: Societe,
): { nb: number; mode: Mode; prixMoyen: number } {
  const parMode: Record<Mode, number> = { route: 0, mer: 0, air: 0 };
  let prix = 0;
  for (const v of s.vehicules) {
    if (v.societe !== societe.id) continue;
    parMode[v.mode]++;
    prix += p.vehicule[v.mode].prixAchat;
  }
  const nb = parMode.route + parMode.mer + parMode.air;
  const mode = MODES.reduce<Mode>((m, x) => (parMode[x] > parMode[m] ? x : m), 'route');
  return { nb, mode, prixMoyen: nb > 0 ? prix / nb : p.vehicule.route.prixAchat };
}

/** Ferme proprement un négociant sans véhicule (sortie du marché, ce n'est pas une faillite). */
function fermer(s: Etat, p: Params, societe: Societe): void {
  faillite(s, societe, p, 'fermeture');
  s.compteurs.faillitesEntreprises--;
  s.compteurs.sortiesNegociants++;
}

/**
 * Règle de flotte d'un négociant (à son bilan quotidien, une fois mûr) : si le rendement lissé de ses véhicules
 * dépasse le seuil d'entrée il en achète (au plus `croissanceJour` de sa flotte, dans la limite de sa trésorerie) ; s'il
 * passe sous le seuil de sortie il revend des véhicules inutilisés, et ferme quand il n'en a plus.
 */
function ajusterFlotte(s: Etat, p: Params, societe: Societe): void {
  const c = p.negociants;
  // L'entrée (achat) répond à un manque de camions : le signal d'un début de partie est fiable dans ce sens (les
  // stocks initiaux font plutôt croire à un excès de camions). La sortie (revente) attend la maturité (décision 037).
  const mur = s.tick - societe.creeTick >= c.maturite;
  const { nb, mode } = profilFlotte(s, p, societe);
  // Arrondi aléatoire : un petit négociant ne double pas sa flotte chaque jour.
  const voulu = c.croissanceJour * nb;
  const pas = Math.floor(voulu) + (next(s) < voulu - Math.floor(voulu) ? 1 : 0);
  if (s.inactiviteFlotte < c.inactiviteEntree && societe.rendement > 0) {
    const prix = p.vehicule[mode].prixAchat;
    const modele = s.vehicules.find((v) => v.societe === societe.id && v.mode === mode);
    const lieu = modele?.lieu ?? societe.siege ?? 0;
    for (let k = 0; k < pas && societe.tresorerie >= prix + c.fondsVehicule; k++) {
      if (!acheterVehicule(s, p, societe, lieu, mode)) break;
      s.compteurs.vehiculesAchetesNegociants++;
    }
  } else if (mur && s.inactiviteFlotte > c.inactiviteSortie) {
    const inutilises = s.vehicules.filter(
      (v) =>
        v.societe === societe.id &&
        v.expedition === null &&
        v.cargaison === null &&
        v.statut !== 'ordres',
    );
    for (const v of inutilises.slice(0, pas)) {
      if (commander(s, p, { type: 'revendre_vehicule', vehicule: v.id })) {
        s.compteurs.vehiculesRevendusNegociants++;
        if (veutTracer(1, societe.id, v.id))
          tracer(
            s,
            'entreprise',
            'vehicule_revente',
            1,
            `${societe.nom} : revente du véhicule n° ${v.id}`,
            {
              acteurId: societe.id,
              vehicule: v.id,
              detail: { inactiviteFlotte: s.inactiviteFlotte },
            },
          );
      }
    }
    if (nb > 0 && s.vehicules.every((v) => v.societe !== societe.id)) fermer(s, p, societe);
  }
}

/**
 * Bilan quotidien d'un négociant (à sa phase du jour) : rendement lissé par véhicule, règle de flotte, prélèvement
 * du propriétaire, faillite si déficit prolongé.
 */
export function bilanNegociant(s: Etat, p: Params, societe: Societe): void {
  const c = p.negociants;
  const avant = profilFlotte(s, p, societe).nb;
  if (societe.patrimoineVeille !== 0 && avant > 0) {
    const jour = (patrimoine(s, p, societe) - societe.patrimoineVeille) / avant;
    societe.rendement += (jour - societe.rendement) / c.lissage;
  }
  ajusterFlotte(s, p, societe);
  if (societe.etat !== 'active') return;
  const nb = profilFlotte(s, p, societe).nb;
  const reserve = nb * c.fondsVehicule;
  if (societe.tresorerie > reserve)
    prelever(societe, (societe.tresorerie - reserve) * p.entreprises.partPrelevement);
  if (societe.tresorerie >= 0) societe.deficitDepuis = null;
  else if (societe.deficitDepuis === null) societe.deficitDepuis = s.tick;
  else if (s.tick - societe.deficitDepuis >= c.faillite) {
    for (const v of s.vehicules)
      if (v.societe === societe.id && v.cargaison !== null)
        s.compteurs.negoCargaisonsPerdues += v.cargaison.cout;
    faillite(s, societe, p);
    s.compteurs.faillitesNegociants++;
    s.compteurs.faillitesEntreprises--;
    return;
  }
  societe.tresorerie = arrondiCentime(societe.tresorerie);
  societe.patrimoineVeille = patrimoine(s, p, societe);
}

const mediane = (valeurs: number[]): number => {
  const tri = [...valeurs].sort((a, b) => a - b);
  return tri.length === 0 ? 0 : tri[Math.floor(tri.length / 2)];
};

/**
 * Fondations de négociants : quand le rendement médian des négociants mûrs dépasse le seuil d'entrée (des affaires
 * rentables ne sont pas servies), de nouveaux négociants peuvent se fonder (probabilité et plafond par jour).
 */
export function fondationsNegociants(s: Etat, p: Params): void {
  const c = p.negociants;
  if (c.creationMaxJour <= 0 || c.creationProbabilite <= 0) return;
  const murs = s.societes.filter(
    (x) =>
      x.genre === 'simule' &&
      x.etat === 'active' &&
      x.secteur === 'transport' &&
      s.tick - x.creeTick >= c.maturite,
  );
  if (murs.length === 0) return;
  if (s.inactiviteFlotte >= c.inactiviteEntree) return;
  if (mediane(murs.map((x) => x.rendement)) <= 0) return;
  const villes = villesDuMode(s, 'route');
  let crees = 0;
  while (crees < c.creationMaxJour && next(s) < c.creationProbabilite) {
    const taille = nextInt(s, 1, c.creationTaille);
    const lieu = villes[nextInt(s, 0, villes.length - 1)] ?? 0;
    const capital = taille * (p.vehicule.route.prixAchat + c.fondsVehicule);
    const societe = creerEntrepriseSimulee(s, 'transport', lieu, creerPersonne(s), capital);
    for (let k = 0; k < taille; k++) acheterVehicule(s, p, societe, lieu, 'route');
    societe.patrimoineVeille = patrimoine(s, p, societe);
    s.compteurs.creationsNegociants++;
    crees++;
  }
}

/** Décisions des négociants (à leur phase) et vie quotidienne : bilans, fondations. */
export function decisionsNegociants(s: Etat, p: Params): void {
  const actifs = s.societes.filter(
    (x) => x.genre === 'simule' && x.etat === 'active' && x.secteur === 'transport',
  );
  const dues = actifs.filter((x) => estSaPhase(s.tick, x.id, p.negociants.periodeDecision));
  if (dues.length > 0) {
    const fret = construireFret(s, p);
    for (const x of dues) decisionNegociant(s, p, x, fret);
  }
  for (const x of actifs) {
    if (x.etat === 'active' && estSaPhase(s.tick, x.id, TICKS_PAR_JOUR)) bilanNegociant(s, p, x);
  }
  if (s.tick % TICKS_PAR_JOUR === 0) {
    mettreAJourInactivite(s, p);
    fondationsNegociants(s, p);
  }
}

/**
 * Signal de flotte : chaque jour, part des camions des négociants sans affaire (libres, sans cargaison), lissée sur
 * `transport.negociants_lissage_jours`. Entre le seuil d'entrée et le seuil de sortie, la flotte ne change pas.
 */
export function mettreAJourInactivite(s: Etat, p: Params): void {
  const negociants = new Set(
    s.societes.filter((x) => x.genre === 'simule' && x.secteur === 'transport').map((x) => x.id),
  );
  let total = 0;
  let libres = 0;
  for (const v of s.vehicules) {
    if (v.mode !== 'route' || !negociants.has(v.societe)) continue;
    total++;
    if (estLibre(v) && v.cargaison === null) libres++;
  }
  if (total > 0) s.inactiviteFlotte += (libres / total - s.inactiviteFlotte) / p.negociants.lissage;
}
