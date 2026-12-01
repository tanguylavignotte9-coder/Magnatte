import { estVille } from '../init.js';
import { margeLocale } from '../entreprises.js';
import { stockCible } from '../marche.js';
import type { Params } from '../params.js';
import { coutsTrajets, indexTrajet, trajetsDe } from '../routes.js';
import { MODES, TICKS_PAR_JOUR, type Etat, type Mode, type Producteur } from '../types.js';

/**
 * Instruments de diagnostic du banc d'essai (prompt 9, étape 1.A) : écart d'arbitrage exploitable, classes de
 * marchés, bilan physique par bien, utilisation réelle de la flotte, registre du cycle de vie des négociants.
 * Ils ne lisent que l'état : aucune incidence sur la simulation.
 */

/** Classe d'un marché : site de ressources (hors ville), marché mince (flux au plancher) ou ordinaire. */
export type ClasseMarche = 'site' | 'mince' | 'ordinaire';
export const CLASSES: readonly ClasseMarche[] = ['ordinaire', 'mince', 'site'];

export function classerMarches(
  etat: Etat,
  p: Params,
  epaisseur: number,
): { classes: Uint8Array; noms: readonly ClasseMarche[] } {
  const g = p.biens.length;
  const classes = new Uint8Array(etat.marches.length);
  etat.marches.forEach((m, i) => {
    const lieu = etat.carte.lieux[Math.floor(i / g)];
    const epais = Math.max(m.demande, p.poidsOffre * m.offre) > epaisseur * p.stockCibleMin;
    const classe: ClasseMarche = !estVille(lieu) ? 'site' : epais ? 'ordinaire' : 'mince';
    classes[i] = CLASSES.indexOf(classe);
  });
  return { classes, noms: CLASSES };
}

/** Une opportunité d'arbitrage exploitable : marge nette par unité (part du prix d'achat) et volume échangeable. */
export interface Ecart {
  marge: number;
  volume: number;
  origine?: number;
  destination?: number;
}

/**
 * Écarts exploitables pour un bien : paires de marchés reliées directement par un mode (camion, cargo ou avion), marge
 * nette du coût de transport et de la valeur du temps, et volume réellement échangeable (stock d'origine au-dessus de la
 * réserve, déficit de destination) d'au moins une cargaison du mode.
 */
export function ecartsExploitables(etat: Etat, p: Params, bien: number): Ecart[] {
  const g = p.biens.length;
  const n = etat.carte.lieux.length;
  const couts = coutsTrajets(etat.carte, p);
  const table = trajetsDe(etat.carte);
  const volume = p.biens[bien].volume;
  const prixBase = p.biens[bien].prixBase;
  const out: Ecart[] = [];
  for (let o = 0; o < n; o++) {
    const mo = etat.marches[o * g + bien];
    const dispo = mo.stock - p.reserveOrigine * stockCible(mo, p);
    if (dispo <= 0) continue;
    for (let d = 0; d < n; d++) {
      if (o === d) continue;
      const md = etat.marches[d * g + bien];
      const manque = stockCible(md, p) - md.stock;
      if (manque <= 0) continue;
      let meilleure: Ecart | null = null;
      for (const mode of MODES) {
        const idx = indexTrajet(n, o, d, mode);
        const trajet = table.trajets[idx];
        if (
          trajet === null ||
          trajet === undefined ||
          !trajet.troncons.every((t) => t.mode === mode)
        )
          continue;
        const cargaison = p.capacite[mode] / volume;
        const echangeable = Math.min(dispo, manque);
        if (echangeable < cargaison) continue;
        const rendu =
          mo.prix + volume * couts.cout[idx] + p.valeurTemps * mo.prix * (couts.temps[idx] / 1440);
        const marge = (md.prix - rendu) / Math.max(mo.prix, 0.01 * prixBase);
        if (meilleure === null || marge > meilleure.marge)
          meilleure = { marge, volume: echangeable, origine: o, destination: d };
      }
      if (meilleure !== null) out.push(meilleure);
    }
  }
  return out;
}

/** Résumé d'un jour pour un bien : marge pondérée par le volume (opportunités positives) et meilleure marge. */
export function resumeEcarts(ecarts: Ecart[]): { ponderee: number; meilleure: number } | null {
  const positifs = ecarts.filter((e) => e.marge > 0);
  if (positifs.length === 0) return ecarts.length > 0 ? { ponderee: 0, meilleure: 0 } : null;
  const poids = positifs.reduce((t, e) => t + e.volume, 0);
  return {
    ponderee: positifs.reduce((t, e) => t + e.marge * e.volume, 0) / poids,
    meilleure: Math.max(...positifs.map((e) => e.marge)),
  };
}

/** Utilisation instantanée de la flotte des véhicules de l'état (tous propriétaires) par mode. */
export interface Utilisation {
  charge: number;
  vide: number;
  /** Attente utile : file de chargement ou liste d'ordres en cours (le véhicule travaille sans rouler). */
  attente: number;
  /** Arrêt sans affaire : aucune expédition, aucun ordre en cours (inactivité). */
  inactif: number;
  /** Somme de l'attente et de l'inactivité (ancienne mesure « à l'arrêt »). */
  arret: number;
}

/** Un producteur disparu : âge, taille (capacité décidée), cause apparente, marge moyenne des 10 jours précédents. */
export interface FailliteProducteur {
  jour: number;
  ageJours: number;
  sites: number;
  capacite: number;
  biens: string[];
  cause: string;
  margeMoyenne10j: number;
}

export interface SuiviProducteurs {
  suivi: Map<
    number,
    { creeTick: number; sites: number; capacite: number; biens: string[]; marges: number[] }
  >;
  decedes: Set<number>;
  registre: FailliteProducteur[];
  naissances: number[];
  faillites: number[];
  /** Par jour et par bien : marge théorique pondérée par la capacité, utilisation de la capacité. */
  margeJour: number[][];
  utilisationJour: number[][];
  /** Par jour et par bien : importations et consommation (ménages + intrants) du jour. */
  importJour: number[][];
  consoJour: number[][];
  precedent: { produit: number[]; importe: number[]; conso: number[]; compteurs: number[] };
  /** Nombre d'entreprises de production actives par jour. */
  entreprisesJour: number[];
}

/** Bilan physique d'un bien, en unités, cumulé sur la période mesurée. */
export interface BilanBien {
  id: string;
  production: number;
  menages: number;
  intrants: number;
  carburantVehicules: number;
  importe: number;
  exporte: number;
  variationStock: number;
}

/** Un négociant disparu : âge, taille, capital, cause apparente. */
export interface FailliteNegociant {
  jour: number;
  ageJours: number;
  vehicules: number;
  capital: number;
  cause: string;
}

export interface Cycle {
  /** Naissances (hors départ) et faillites par jour. */
  naissances: number[];
  faillites: number[];
  suivi: Map<number, { creeTick: number; vehicules: number }>;
  decedes: Set<number>;
  registre: FailliteNegociant[];
}

/** Importations et consommation par masse terrestre (cumuls des marchés) : [masse][bien]. */
export interface CumulsMasses {
  importe: number[][];
  conso: number[][];
}

export interface SuiviMasses {
  /** [jour][masse][bien] */
  importJour: number[][][];
  consoJour: number[][][];
  /** [masse][jour] : prix relatif moyen du carburant dans les villes de la masse. */
  prixCarburant: number[][];
  precedent: CumulsMasses;
}

export function cumulsParMasse(etat: Etat, p: Params): CumulsMasses {
  const g = p.biens.length;
  const importe = [new Array<number>(g).fill(0), new Array<number>(g).fill(0)];
  const conso = [new Array<number>(g).fill(0), new Array<number>(g).fill(0)];
  etat.marches.forEach((m, i) => {
    const masse = etat.carte.lieux[Math.floor(i / g)].masse;
    const b = i % g;
    importe[masse][b] += m.cumImport;
    conso[masse][b] += m.cumConso + m.cumIntrants;
  });
  return { importe, conso };
}

/** À appeler chaque jour : flux du jour par masse terrestre et prix du carburant de ses villes. */
function suivreMasses(d: SuiviMasses, etat: Etat, p: Params): void {
  const g = p.biens.length;
  const courant = cumulsParMasse(etat, p);
  d.importJour.push(courant.importe.map((l, m) => l.map((x, b) => x - d.precedent.importe[m][b])));
  d.consoJour.push(courant.conso.map((l, m) => l.map((x, b) => x - d.precedent.conso[m][b])));
  d.precedent = courant;
  const somme = [0, 0];
  const villes = [0, 0];
  etat.marches.forEach((m, i) => {
    if (i % g !== p.carburant) return;
    const lieu = etat.carte.lieux[Math.floor(i / g)];
    if (!estVille(lieu)) return;
    somme[lieu.masse] += m.prix / p.biens[p.carburant].prixBase;
    villes[lieu.masse]++;
  });
  for (const m of [0, 1]) d.prixCarburant[m].push(villes[m] > 0 ? somme[m] / villes[m] : 1);
}

export interface Diagnostic {
  producteurs: SuiviProducteurs;
  classes: Uint8Array;
  /** Jours-marchés au plafond et au plancher, par classe, et jours-marchés par classe. */
  saturation: { haute: number[]; basse: number[]; total: number[] };
  /** Jours-marchés ordinaires au plafond et au plancher, par bien (où les prix collent-ils ?). */
  saturationParBien: { haute: number[]; basse: number[] };
  /** Par bien et par jour : marge pondérée exploitable et meilleure marge exploitable (jours où une paire existe). */
  ecartPondere: number[];
  ecartMeilleur: number[];
  /** Jours-biens sans aucune paire exploitable. */
  joursSansPaire: number;
  joursBiens: number;
  /** Échantillons horaires de l'utilisation des véhicules : par mode. */
  utilisation: Record<Mode, Utilisation>;
  echantillonsUtilisation: Record<Mode, number>;
  /** Série quotidienne du carburant : production, ménages, véhicules, importations, stock (en unités). */
  carburantJour: {
    production: number;
    menages: number;
    vehicules: number;
    importe: number;
    stock: number;
  }[];
  carburantPrecedent: { produit: number; menages: number; vehicules: number; importe: number };
  stockFinal: Float64Array;
  cycle: Cycle;
  /** Prix du carburant : relatif au prix de base, une valeur par jour (moyenne des villes). */
  prixCarburant: number[];
  /** Mesures par masse terrestre : importations et consommation par jour et par bien, prix du carburant par jour. */
  masses: SuiviMasses;
  /** Fondations de sites de production par couple (lieu, bien), depuis le départ. */
  fondationsParCouple: Map<string, number>;
  prochainIdProducteur: number;
  /** Flotte totale des négociants, une valeur par jour. */
  flotte: number[];
}

export function creerDiagnostic(etat: Etat, p: Params, epaisseur: number): Diagnostic {
  const { classes } = classerMarches(etat, p, epaisseur);
  const zeros = (): Record<Mode, number> => ({ route: 0, mer: 0, air: 0 });
  const vide = (): Record<Mode, Utilisation> => ({
    route: { charge: 0, vide: 0, attente: 0, inactif: 0, arret: 0 },
    mer: { charge: 0, vide: 0, attente: 0, inactif: 0, arret: 0 },
    air: { charge: 0, vide: 0, attente: 0, inactif: 0, arret: 0 },
  });
  const cycle: Cycle = {
    naissances: [],
    faillites: [],
    suivi: new Map(),
    decedes: new Set(),
    registre: [],
  };
  for (const x of etat.societes)
    if (x.genre === 'simule' && x.secteur === 'transport')
      cycle.suivi.set(x.id, { creeTick: x.creeTick, vehicules: 0 });
  const g = p.biens.length;
  const producteurs: SuiviProducteurs = {
    suivi: new Map(),
    decedes: new Set(),
    registre: [],
    naissances: [],
    faillites: [],
    margeJour: [],
    utilisationJour: [],
    importJour: [],
    consoJour: [],
    precedent: {
      produit: new Array<number>(g).fill(0),
      importe: new Array<number>(g).fill(0),
      conso: new Array<number>(g).fill(0),
      compteurs: [0, 0, 0, 0],
    },
    entreprisesJour: [],
  };
  return {
    producteurs,
    classes,
    saturation: {
      haute: CLASSES.map(() => 0),
      basse: CLASSES.map(() => 0),
      total: CLASSES.map(() => 0),
    },
    saturationParBien: {
      haute: new Array<number>(p.biens.length).fill(0),
      basse: new Array<number>(p.biens.length).fill(0),
    },
    ecartPondere: [],
    ecartMeilleur: [],
    joursSansPaire: 0,
    joursBiens: 0,
    utilisation: vide(),
    echantillonsUtilisation: zeros(),
    carburantJour: [],
    carburantPrecedent: { produit: 0, menages: 0, vehicules: 0, importe: 0 },
    stockFinal: new Float64Array(p.biens.length),
    cycle,
    prixCarburant: [],
    masses: {
      importJour: [],
      consoJour: [],
      prixCarburant: [[], []],
      precedent: cumulsParMasse(etat, p),
    },
    fondationsParCouple: new Map(),
    prochainIdProducteur: etat.prochainIdProducteur,
    flotte: [],
  };
}

/** À appeler une fois par heure de jeu : état de chaque véhicule (chargé en route, à vide en route, à l'arrêt). */
export function echantillonnerFlotte(d: Diagnostic, etat: Etat): void {
  for (const v of etat.vehicules) {
    const u = d.utilisation[v.mode];
    if (v.expedition !== null) {
      if (v.cargaison !== null) u.charge++;
      else u.vide++;
    } else if (v.attenteDepuis !== null || v.statut === 'ordres') {
      u.attente++;
      u.arret++;
    } else {
      u.inactif++;
      u.arret++;
    }
    d.echantillonsUtilisation[v.mode]++;
  }
}

function categorie(libelle: string): 'carburant' | 'entretien' | 'achat' | 'vente' | 'autre' {
  if (libelle.startsWith('Carburant')) return 'carburant';
  if (libelle.startsWith('Entretien') || libelle.startsWith('Location')) return 'entretien';
  if (libelle.startsWith('Achat')) return 'achat';
  if (libelle.startsWith('Vente')) return 'vente';
  return 'autre';
}

/** Cause apparente d'une faillite de négociant d'après son historique récent (flux de ses dernières transactions). */
function causeFaillite(x: Etat['societes'][number]): string {
  const somme = { carburant: 0, entretien: 0, achat: 0, vente: 0, autre: 0 };
  for (const t of x.historique) somme[categorie(t.libelle)] += t.montant;
  const marge = somme.vente + somme.achat;
  const frais = somme.carburant + somme.entretien;
  if (x.historique.length === 0) return 'sans activité';
  if (marge < 0) return 'ventes à perte';
  if (marge + frais < 0)
    return somme.carburant < somme.entretien ? 'carburant' : 'entretien et amortissement';
  return 'trésorerie immobilisée';
}

function suivreCycle(d: Diagnostic, etat: Etat, jour: number): void {
  const c = d.cycle;
  let nes = 0;
  let morts = 0;
  const vehicules = new Map<number, number>();
  for (const v of etat.vehicules) vehicules.set(v.societe, (vehicules.get(v.societe) ?? 0) + 1);
  for (const x of etat.societes) {
    if (x.genre !== 'simule' || x.secteur !== 'transport') continue;
    if (x.etat === 'active') {
      const connu = c.suivi.get(x.id);
      if (connu === undefined) {
        nes++;
        c.suivi.set(x.id, { creeTick: x.creeTick, vehicules: vehicules.get(x.id) ?? 0 });
      } else connu.vehicules = vehicules.get(x.id) ?? connu.vehicules;
    } else if (!c.decedes.has(x.id)) {
      c.decedes.add(x.id);
      morts++;
      const connu = c.suivi.get(x.id);
      c.registre.push({
        jour,
        ageJours: ((x.finTick ?? 0) - x.creeTick) / TICKS_PAR_JOUR,
        vehicules: connu?.vehicules ?? 0,
        capital: x.capital,
        cause: causeFaillite(x),
      });
    }
  }
  d.flotte.push(
    etat.societes
      .filter((x) => x.genre === 'simule' && x.secteur === 'transport' && x.etat === 'active')
      .reduce((t, x) => t + (vehicules.get(x.id) ?? 0), 0),
  );
  c.naissances.push(nes);
  c.faillites.push(morts);
}

/**
 * Producteurs : registre du cycle de vie, marge théorique et utilisation de la capacité par bien, importations et
 * consommation par bien et par jour. Marge théorique d'un site : (prix local de vente − coût des intrants aux prix
 * locaux − main-d'œuvre abstraite) / prix de vente.
 */
function suivreProducteurs(d: Diagnostic, etat: Etat, p: Params, jour: number): void {
  const g = p.biens.length;
  const sp = d.producteurs;
  const marge = new Array<number>(g).fill(0);
  const poids = new Array<number>(g).fill(0);
  const capaciteBien = new Array<number>(g).fill(0);
  const parSociete = new Map<number, Producteur[]>();
  for (const f of etat.producteurs) {
    const w = f.capacite * p.biens[f.bien].rendement;
    marge[f.bien] += margeLocale(etat, p, f.lieu, f.bien) * w;
    poids[f.bien] += w;
    capaciteBien[f.bien] += w;
    parSociete.set(f.societe, [...(parSociete.get(f.societe) ?? []), f]);
  }
  sp.margeJour.push(marge.map((x, b) => (poids[b] > 0 ? x / poids[b] : 0)));
  const bilan = etat.bilan;
  const produit = Array.from(bilan.produit);
  sp.utilisationJour.push(
    produit.map((x, b) =>
      capaciteBien[b] > 0 ? (x - sp.precedent.produit[b]) / capaciteBien[b] : 0,
    ),
  );
  const importe = Array.from(bilan.importe);
  const conso = bilan.consommeMenages.map((x, b) => x + bilan.consommeIntrants[b]);
  sp.importJour.push(importe.map((x, b) => x - sp.precedent.importe[b]));
  sp.consoJour.push(conso.map((x, b) => x - sp.precedent.conso[b]));
  sp.precedent.produit = produit;
  sp.precedent.importe = importe;
  sp.precedent.conso = conso;
  // Cycle de vie.
  const k = etat.compteurs;
  const compteurs = [
    k.faillProdIntrantsRares,
    k.faillProdIntrantsChers,
    k.faillProdProduitBas,
    k.faillProdAutre,
  ];
  const noms = ['intrants rares', 'intrants chers', 'produit bradé', 'autre'];
  const causesDuJour: string[] = [];
  compteurs.forEach((c, i) => {
    for (let n = sp.precedent.compteurs[i]; n < c; n++) causesDuJour.push(noms[i]);
  });
  sp.precedent.compteurs = compteurs;
  let nes = 0;
  let morts = 0;
  let actives = 0;
  for (const x of etat.societes) {
    if (x.genre !== 'simule' || x.secteur === 'transport') continue;
    const sites = parSociete.get(x.id) ?? [];
    if (x.etat === 'active') {
      actives++;
      let connu = sp.suivi.get(x.id);
      if (connu === undefined) {
        nes++;
        connu = { creeTick: x.creeTick, sites: 0, capacite: 0, biens: [], marges: [] };
        sp.suivi.set(x.id, connu);
      }
      connu.sites = sites.length;
      connu.capacite = sites.reduce((t, f) => t + f.capaciteCible * p.biens[f.bien].rendement, 0);
      connu.biens = sites.map((f) => p.biens[f.bien].id);
      const m =
        sites.length > 0
          ? sites.reduce((t, f) => t + margeLocale(etat, p, f.lieu, f.bien), 0) / sites.length
          : 0;
      connu.marges.push(m);
      if (connu.marges.length > 10) connu.marges.shift();
    } else if (!sp.decedes.has(x.id)) {
      sp.decedes.add(x.id);
      morts++;
      const connu = sp.suivi.get(x.id);
      const marges = connu?.marges ?? [];
      sp.registre.push({
        jour,
        ageJours: ((x.finTick ?? 0) - x.creeTick) / TICKS_PAR_JOUR,
        sites: connu?.sites ?? 0,
        capacite: connu?.capacite ?? 0,
        biens: connu?.biens ?? [],
        cause: causesDuJour.shift() ?? 'autre',
        margeMoyenne10j: marges.length > 0 ? marges.reduce((a, b) => a + b, 0) / marges.length : 0,
      });
    }
  }
  sp.naissances.push(nes);
  sp.faillites.push(morts);
  sp.entreprisesJour.push(actives);
}

/** À appeler après chaque changement de jour. */
export function collecterDiagnosticJour(d: Diagnostic, etat: Etat, p: Params, jour: number): void {
  const g = p.biens.length;
  etat.marches.forEach((m, i) => {
    const classe = d.classes[i];
    const relatif = m.prix / p.biens[i % g].prixBase;
    d.saturation.total[classe]++;
    if (relatif >= p.courbe.prixMax * 0.98) {
      d.saturation.haute[classe]++;
      if (CLASSES[classe] === 'ordinaire') d.saturationParBien.haute[i % g]++;
    }
    if (relatif <= p.courbe.prixMin * 1.02) {
      d.saturation.basse[classe]++;
      if (CLASSES[classe] === 'ordinaire') d.saturationParBien.basse[i % g]++;
    }
  });
  for (let b = 0; b < g; b++) {
    d.joursBiens++;
    const r = resumeEcarts(ecartsExploitables(etat, p, b));
    if (r === null) d.joursSansPaire++;
    else {
      d.ecartPondere.push(r.ponderee);
      d.ecartMeilleur.push(r.meilleure);
    }
  }
  // Carburant : flux du jour.
  const c = p.carburant;
  const bilan = etat.bilan;
  const courant = {
    produit: bilan.produit[c],
    menages: bilan.consommeMenages[c],
    vehicules: etat.compteurs.carburantVehicules,
    importe: bilan.importe[c],
  };
  const avant = d.carburantPrecedent;
  let stock = 0;
  let prix = 0;
  let villes = 0;
  etat.marches.forEach((m, i) => {
    if (i % g !== c) return;
    stock += m.stock;
    if (estVille(etat.carte.lieux[Math.floor(i / g)])) {
      prix += m.prix / p.biens[c].prixBase;
      villes++;
    }
  });
  d.carburantJour.push({
    production: courant.produit - avant.produit,
    menages: courant.menages - avant.menages,
    vehicules: courant.vehicules - avant.vehicules,
    importe: courant.importe - avant.importe,
    stock,
  });
  d.prixCarburant.push(villes > 0 ? prix / villes : 1);
  suivreMasses(d.masses, etat, p);
  d.carburantPrecedent = courant;
  for (const f of etat.producteurs) {
    if (f.id < d.prochainIdProducteur) continue;
    const cle = `${f.lieu}:${f.bien}`;
    d.fondationsParCouple.set(cle, (d.fondationsParCouple.get(cle) ?? 0) + 1);
  }
  d.prochainIdProducteur = etat.prochainIdProducteur;
  suivreCycle(d, etat, jour);
  suivreProducteurs(d, etat, p, jour);
}

/** Bilan physique par bien sur toute la période (à appeler à la fin). */
export function bilansPhysiques(etat: Etat, p: Params): BilanBien[] {
  const g = p.biens.length;
  const stock = new Float64Array(g);
  etat.marches.forEach((m, i) => {
    stock[i % g] += m.stock;
  });
  for (const v of etat.vehicules)
    if (v.cargaison !== null) stock[v.cargaison.bien] += v.cargaison.quantite;
  const bilan = etat.bilan;
  return p.biens.map((b, i) => {
    const vehicules = i === p.carburant ? etat.compteurs.carburantVehicules : 0;
    return {
      id: b.id,
      production: bilan.produit[i],
      menages: bilan.consommeMenages[i],
      intrants: bilan.consommeIntrants[i] - vehicules,
      carburantVehicules: vehicules,
      importe: bilan.importe[i],
      exporte: bilan.exporte[i],
      variationStock: stock[i] - bilan.initial[i],
    };
  });
}
