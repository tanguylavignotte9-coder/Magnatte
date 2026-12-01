import { arrondiCentime, devisTransaction } from '@magnatte/shared';
import { appliquerCommande, type Action } from './commandes.js';
import { creerEntrepriseSimulee, creerPersonne, prelever } from './entreprises.js';
import { estVille } from './init.js';
import { stockCible } from './marche.js';
import { kmTrajet, trajetDirect } from './ordres.js';
import type { Params } from './params.js';
import { estSaPhase } from './phases.js';
import { dureesTroncons } from './routes.js';
import { next, nextInt, shuffle, type RngState } from './rng.js';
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
  return commander(s, p, { type: 'acheter_vehicule', societe: societe.id, lieu, mode });
}

/**
 * Négociants initiaux : la flotte nominale (`transport.flotte_*`) est répartie entre `transport.negociants_nombre`
 * entreprises de tailles très inégales (un camion à plusieurs dizaines) ; les cargos et les avions vont aux plus
 * grosses. Chaque négociant paie ses véhicules (commande d'achat) puis garde un fonds de roulement.
 */
export function fonderNegociantsInitiaux(s: Etat, p: Params, rng: RngState): void {
  const n = p.negociants.nombre;
  const camions = repartirFlotte(Math.round(p.flotte.route), n, p.negociants.asymetrie);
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
    for (let k = 0; k < Math.round(p.flotte[mode]); k++)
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

// ---------- Politique de décision ----------

interface Opportunite {
  bien: number;
  destination: number;
  quantite: number;
  /** Profit net attendu et score (profit par minute de rotation). */
  net: number;
  score: number;
  /** Marge brute attendue (recette moins achat), pour comparer à la marge réalisée. */
  brute: number;
  km: number;
}

/** Raison la plus avancée de l'entonnoir d'une décision à vide (niveau croissant = plus proche d'une affaire). */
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
interface Entonnoir {
  niveau: number;
}

const arrondiBas = (x: number): number => Math.floor(x * 100) / 100;

/** Le stock local de carburant couvre-t-il le trajet (avec une marge) ? */
function carburantSuffisant(s: Etat, p: Params, mode: Mode, lieu: number, km: number): boolean {
  return s.marches[lieu * p.biens.length + p.carburant].stock >= 2 * p.consoCarburant[mode] * km;
}

/**
 * Marchandises déjà en route vers chaque marché, tous acteurs confondus (négociants, joueurs, ancien répartiteur) :
 * cargaisons des véhicules en trajet, cargaisons chargées qui vont partir, achats programmés dans une liste d'ordres
 * (acheter puis aller), expéditions de l'ancien répartiteur.
 */
export function enRouteVers(s: Etat, p: Params): Float64Array {
  const g = p.biens.length;
  const out = new Float64Array(s.carte.lieux.length * g);
  for (const e of s.expeditions) {
    if (e.vehicule === null && e.bien >= 0)
      out[e.chemin[e.chemin.length - 1] * g + e.bien] += e.quantite;
  }
  const expeditions = new Map(s.expeditions.map((e) => [e.id, e]));
  for (const v of s.vehicules) {
    const expedition = v.expedition === null ? undefined : expeditions.get(v.expedition);
    if (expedition !== undefined) {
      if (v.cargaison !== null)
        out[expedition.chemin[expedition.chemin.length - 1] * g + v.cargaison.bien] +=
          v.cargaison.quantite;
      continue;
    }
    if (v.statut !== 'ordres') continue;
    let bien = v.cargaison?.bien ?? -1;
    let quantite = v.cargaison?.quantite ?? 0;
    for (const o of v.ordres.slice(v.curseur)) {
      if (o.type === 'acheter' && bien < 0) {
        bien = o.bien;
        quantite = o.quantite;
      } else if (o.type === 'aller') {
        if (bien >= 0) out[o.destination * g + bien] += quantite;
        break;
      }
    }
  }
  return out;
}

/**
 * Meilleure affaire d'un véhicule depuis `origine` : acheter ici, vendre là-bas. Les prix sont ceux, publics,
 * des marchés (devis exact de la courbe d'impact), les marchandises déjà en route comptent dans le stock
 * attendu à l'arrivée, on n'achète que le stock au-dessus de la réserve, dans la limite de la trésorerie.
 */
function meilleureAffaire(
  s: Etat,
  p: Params,
  v: Vehicule,
  origine: number,
  tresorerie: number,
  enRoute: Float64Array,
  entonnoir?: Entonnoir,
): Opportunite | null {
  const g = p.biens.length;
  const n = s.carte.lieux.length;
  let meilleure: Opportunite | null = null;
  const atteint = (niveau: number): void => {
    if (entonnoir !== undefined && niveau > entonnoir.niveau) entonnoir.niveau = niveau;
  };
  const prixCarburant = s.marches[origine * g + p.carburant].prix;
  for (let d = 0; d < n; d++) {
    if (d === origine) continue;
    const trajet = trajetDirect(s, v, origine, d);
    if (trajet === null) continue;
    // Pas de départ sans carburant sur place (il est acheté au marché de départ).
    atteint(1);
    if (!carburantSuffisant(s, p, v.mode, origine, kmTrajet(trajet))) continue;
    atteint(2);
    const duree = dureesTroncons(trajet, p).reduce((a, b) => a + b, 0);
    const jours = duree / TICKS_PAR_JOUR;
    // Carburant, entretien et amortissement du véhicule pendant l'aller-retour.
    const fixes =
      p.consoCarburant[v.mode] * kmTrajet(trajet) * prixCarburant +
      (p.vehicule[v.mode].entretienJour +
        p.negociants.amortissementJour * p.vehicule[v.mode].prixAchat) *
        jours *
        2;
    for (let b = 0; b < g; b++) {
      const bien = p.biens[b];
      const mo = s.marches[origine * g + b];
      const md = s.marches[d * g + b];
      const cibleO = stockCible(mo, p);
      const cibleD = stockCible(md, p);
      const dispo = mo.stock - p.reserveOrigine * cibleO;
      const deficit = (cibleD - md.stock - enRoute[d * g + b]) * p.partComblee;
      if (dispo <= 0) continue;
      atteint(3);
      if (deficit <= 0) continue;
      atteint(4);
      let q = Math.min(p.capacite[v.mode] / bien.volume, dispo, deficit);
      if (q * bien.volume < p.lotMin) continue;
      atteint(5);
      const entreeO = {
        stock: mo.stock,
        cible: cibleO,
        prixBase: bien.prixBase,
        courbe: p.courbe,
      };
      let achat = devisTransaction(entreeO, q, 'achat').total;
      // Jamais plus d'une part de la trésorerie dans une cargaison (réserve contre un mauvais voyage).
      const dispoArgent = Math.max(
        0,
        Math.min(tresorerie * p.negociants.partCargaison, tresorerie - fixes),
      );
      if (achat > dispoArgent) {
        q = arrondiBas((q * dispoArgent) / achat);
        if (q * bien.volume < p.lotMin) {
          atteint(tresorerie * p.negociants.partCargaison < tresorerie - fixes ? 7 : 6);
          continue;
        }
        achat = devisTransaction(entreeO, q, 'achat').total;
      }
      q = arrondiBas(q);
      if (!(q > 0)) continue;
      atteint(8);
      const vente = devisTransaction(
        {
          stock: md.stock + enRoute[d * g + b],
          cible: cibleD,
          prixBase: bien.prixBase,
          courbe: p.courbe,
        },
        q,
        'vente',
      ).total;
      const cout = achat + fixes + p.valeurTemps * achat * jours;
      const net = vente - cout;
      if (net <= 0 || net < p.margeMin * cout) continue;
      const score = net / (2 * duree + 60);
      if (meilleure === null || score > meilleure.score)
        meilleure = {
          bien: b,
          destination: d,
          quantite: q,
          net,
          score,
          brute: vente - achat,
          km: kmTrajet(trajet),
        };
    }
  }
  return meilleure;
}

/** Si aucune affaire n'est possible ici : le lieu le plus prometteur du réseau du véhicule, sinon `null`. */
function meilleurePosition(
  s: Etat,
  p: Params,
  v: Vehicule,
  tresorerie: number,
  enRoute: Float64Array,
): number | null {
  let meilleur: { lieu: number; score: number } | null = null;
  for (let o = 0; o < s.carte.lieux.length; o++) {
    const trajet = o === v.lieu ? null : trajetDirect(s, v, v.lieu, o);
    if (trajet === null || !carburantSuffisant(s, p, v.mode, v.lieu, kmTrajet(trajet))) continue;
    const a = meilleureAffaire(s, p, { ...v, lieu: o }, o, tresorerie, enRoute);
    if (a !== null && (meilleur === null || a.score > meilleur.score))
      meilleur = { lieu: o, score: a.score };
  }
  return meilleur?.lieu ?? null;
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
    const jours = dureesTroncons(trajet, p).reduce((a, b) => a + b, 0) / TICKS_PAR_JOUR;
    const frais =
      p.consoCarburant[v.mode] * kmTrajet(trajet) * prixCarburant +
      (p.vehicule[v.mode].entretienJour +
        p.negociants.amortissementJour * p.vehicule[v.mode].prixAchat) *
        jours;
    const gain = recetteAttendue(s, p, d, bien, quantite, enRoute) - frais - local;
    if (gain > p.margeMin * local && (meilleur === null || gain > meilleur.gain))
      meilleur = { lieu: d, gain };
  }
  return meilleur?.lieu ?? null;
}

/**
 * Décision d'un négociant à sa phase : pour chaque véhicule libre, arrivé avec sa cargaison il la vend sur place (ou
 * va la vendre ailleurs si la vente locale serait à perte), à vide il prend la meilleure affaire du lieu (acheter,
 * aller) ou va se placer là où une affaire existe. Tout passe par les commandes des joueurs (`definir_ordres`,
 * `lancer_ordres`) ; la vente à l'arrivée est décidée à l'arrivée, avec les prix du moment.
 */
export function decisionNegociant(s: Etat, p: Params, societe: Societe): void {
  const libres = s.vehicules.filter((v) => v.societe === societe.id && estLibre(v));
  if (libres.length === 0) return;
  const enRoute = enRouteVers(s, p);
  const g = p.biens.length;
  const lancer = (v: Vehicule, ordres: Ordre[]): boolean =>
    commander(s, p, { type: 'definir_ordres', vehicule: v.id, ordres, boucle: false }) &&
    commander(s, p, { type: 'lancer_ordres', vehicule: v.id });
  for (const v of libres) {
    if (v.statut === 'bloque') s.compteurs.ordresBloquesNegociants++;
    if (v.cargaison !== null) {
      const ailleurs = autreDestination(s, p, { ...v, cargaison: v.cargaison }, enRoute);
      if (ailleurs !== null) {
        const { bien, quantite } = v.cargaison;
        if (
          lancer(v, [
            { type: 'aller', destination: ailleurs },
            { type: 'vendre', quantite: null },
          ])
        ) {
          enRoute[ailleurs * g + bien] += quantite;
          s.compteurs.negoReevaluations++;
          continue;
        }
      }
      lancer(v, [{ type: 'vendre', quantite: null }]);
      continue;
    }
    s.compteurs.negoDecisions++;
    const entonnoir: Entonnoir = { niveau: 0 };
    const affaire = meilleureAffaire(s, p, v, v.lieu, societe.tresorerie, enRoute, entonnoir);
    if (affaire !== null) {
      const ok = lancer(v, [
        { type: 'acheter', bien: affaire.bien, quantite: affaire.quantite },
        { type: 'aller', destination: affaire.destination },
      ]);
      if (ok && v.cargaison !== null) {
        enRoute[affaire.destination * g + affaire.bien] += affaire.quantite;
        s.compteurs.voyagesNegociants++;
        s.compteurs.negoMargeAttendue += affaire.brute;
        s.compteurs.negoKmCharge += affaire.km;
      }
      continue;
    }
    s.compteurs.negoSansAffaire++;
    s.compteurs[RAISONS[[0, 1, 2, 3, 4, 5, 5, 6, 7][entonnoir.niveau]]]++;
    const lieu = meilleurePosition(s, p, v, societe.tresorerie, enRoute);
    if (lieu !== null && commander(s, p, { type: 'deplacer', vehicule: v.id, destination: lieu })) {
      const trajet = trajetDirect(s, v, v.lieu, lieu);
      if (trajet !== null) s.compteurs.negoKmVide += kmTrajet(trajet);
    }
  }
}

/** Bilan quotidien d'un négociant (à sa phase du jour) : prélèvement du propriétaire, faillite si déficit prolongé. */
export function bilanNegociant(s: Etat, p: Params, societe: Societe): void {
  const nb = s.vehicules.filter((v) => v.societe === societe.id).length;
  const reserve = nb * p.negociants.fondsVehicule;
  if (societe.tresorerie > reserve)
    prelever(societe, (societe.tresorerie - reserve) * p.entreprises.partPrelevement);
  if (societe.tresorerie >= 0) societe.deficitDepuis = null;
  else if (societe.deficitDepuis === null) societe.deficitDepuis = s.tick;
  else if (s.tick - societe.deficitDepuis >= p.negociants.faillite) {
    for (const v of s.vehicules)
      if (v.societe === societe.id && v.cargaison !== null)
        s.compteurs.negoCargaisonsPerdues += v.cargaison.cout;
    faillite(s, societe, p);
    s.compteurs.faillitesNegociants++;
    s.compteurs.faillitesEntreprises--;
  }
  societe.tresorerie = arrondiCentime(societe.tresorerie);
}

/** Fondations de négociants : quand des marchés restent en déficit et que la flotte est sous son plafond. */
export function fondationsNegociants(s: Etat, p: Params): void {
  const c = p.negociants;
  if (c.creationMaxJour <= 0 || c.creationProbabilite <= 0) return;
  const g = p.biens.length;
  const flotte = s.vehicules.filter(
    (v) => s.societes.find((x) => x.id === v.societe)?.genre === 'simule',
  ).length;
  const nominal = p.flotte.route + p.flotte.mer + p.flotte.air;
  if (flotte >= nominal * c.flottePlafond) return;
  const flotteBasse = flotte < nominal * c.flotteSeuil;
  let marches = 0;
  let deficits = 0;
  s.marches.forEach((m, i) => {
    if (!estVille(s.carte.lieux[Math.floor(i / g)]) || p.biens[i % g].panier <= 0) return;
    marches++;
    if (m.stock < 0.7 * stockCible(m, p)) deficits++;
  });
  if (!flotteBasse && (marches === 0 || deficits / marches < c.creationSeuil)) return;
  const villes = villesDuMode(s, 'route');
  let crees = 0;
  while (crees < c.creationMaxJour && next(s) < c.creationProbabilite) {
    const taille = nextInt(s, 1, c.creationTaille);
    const lieu = villes[nextInt(s, 0, villes.length - 1)] ?? 0;
    const capital = taille * (p.vehicule.route.prixAchat + c.fondsVehicule);
    const societe = creerEntrepriseSimulee(s, 'transport', lieu, creerPersonne(s), capital);
    for (let k = 0; k < taille; k++) acheterVehicule(s, p, societe, lieu, 'route');
    s.compteurs.creationsNegociants++;
    crees++;
  }
}

/** Décisions des négociants (à leur phase) et vie quotidienne : bilans, fondations. */
export function decisionsNegociants(s: Etat, p: Params): void {
  for (const x of s.societes) {
    if (x.genre !== 'simule' || x.etat !== 'active' || x.secteur !== 'transport') continue;
    if (estSaPhase(s.tick, x.id, p.negociants.periodeDecision)) decisionNegociant(s, p, x);
    if (estSaPhase(s.tick, x.id, TICKS_PAR_JOUR)) bilanNegociant(s, p, x);
  }
  if (s.tick % TICKS_PAR_JOUR === 0) fondationsNegociants(s, p);
}
