import { BIENS, type TypeVille } from '@magnatte/shared';
import { recalculerReferences } from './economie.js';
import { fonderEntreprisesInitiales } from './entreprises.js';
import { fonderNegociantsInitiaux } from './negociants.js';
import { nouveauMarche, stockCible } from './marche.js';
import type { Params } from './params.js';
import { createRng, nextInt, nextRange, seedToState, shuffle } from './rng.js';
import { genererCarte } from './worldgen.js';
import {
  AUCUNE_ARRIVEE,
  COMPTEURS_DIAGNOSTIC_NEGOCIANTS,
  type Carte,
  type Etat,
  type Lieu,
  type Population,
} from './types.js';

export const VERSION_SCHEMA = 10;

export const estVille = (l: Lieu): boolean =>
  l.type === 'megalopole' || l.type === 'grande_ville' || l.type === 'ville';

/** Population initiale d'une ville, en milliers d'habitants (type de ville × facteur propre à la ville). */
export function populationInitiale(l: Lieu, p: Params): number {
  return estVille(l) ? p.habitants[l.type as TypeVille] * l.facteurTaille : 0;
}

/** Population actuelle d'une ville, en milliers d'habitants (lue dans l'état : elle évolue). */
export function habitants(s: Etat, lieu: number): number {
  return s.populations[lieu].habitants;
}

/** Production quotidienne nécessaire pour chaque bien (demande des ménages + intrants des recettes). */
export function productionStructurelle(
  carte: Carte,
  p: Params,
  populations?: readonly Population[],
): number[] {
  const g = p.biens.length;
  const besoin = new Array<number>(g).fill(0);
  for (const l of carte.lieux) {
    for (let b = 0; b < g; b++)
      besoin[b] =
        besoin[b] +
        (populations?.[l.id].habitants ?? populationInitiale(l, p)) *
          (p.biens[b] as { panier: number }).panier;
  }
  for (const niveau of [3, 2] as const) {
    for (let b = 0; b < g; b++) {
      const bien = p.biens[b];
      if (bien.niveau !== niveau) continue;
      for (const i of bien.intrants) besoin[i.bien] = besoin[i.bien] + besoin[b] * i.qte;
    }
  }
  return besoin;
}

/** Crée le monde : carte, producteurs dimensionnés sur la demande, marchés à l'équilibre. */
export function creerMonde(graine: number, p: Params, origineMs: number): Etat {
  const carte = genererCarte(graine, p);
  const rng = createRng(graine + 7919);
  const g = p.biens.length;
  const besoin = productionStructurelle(carte, p);

  // Sites de production : sites de ressources pour le niveau 1, villes éligibles pour les autres.
  const sites: { lieu: number; bien: number; capacite: number }[] = [];
  const ajouter = (lieu: number, bien: number, part: number): void => {
    const prevue = besoin[bien] * part;
    sites.push({ lieu, bien, capacite: (prevue * p.margeCapacite) / p.biens[bien].rendement });
  };
  BIENS.forEach((data, bien) => {
    if (data.niveau === 1) {
      const sites = carte.lieux.filter((l) => l.ressources.some((r) => r.bien === bien));
      const poids = sites.map(
        (s) => (s.ressources.find((r) => r.bien === bien) as { poids: number }).poids,
      );
      const somme = poids.reduce((a, b) => a + b, 0);
      sites.forEach((s, i) => ajouter(s.id, bien, poids[i] / somme));
      return;
    }
    const eligibles = carte.lieux.filter((l) =>
      data.lieuxProduction?.includes(l.type as TypeVille),
    );
    const [min, max] = data.nbProducteurs ?? [1, 1];
    const nb = Math.min(eligibles.length, nextInt(rng, min, max));
    const choisis = shuffle(rng, eligibles).slice(0, nb);
    const poids = choisis.map(() => nextRange(rng, 0.6, 1.4));
    const somme = poids.reduce((a, b) => a + b, 0);
    choisis.forEach((l, i) => ajouter(l.id, bien, poids[i] / somme));
  });

  // Marchés : stock initial = stock cible (référence structurelle), prix de base.
  const marches = [];
  for (let i = 0; i < carte.lieux.length; i++) {
    for (let b = 0; b < g; b++) marches.push(nouveauMarche(p.biens[b].prixBase, 0, 0, 0));
  }
  const zeros = (): number[] => new Array<number>(g).fill(0);
  const etat: Etat = {
    version: VERSION_SCHEMA,
    graine,
    tick: 0,
    origineMs,
    rng: seedToState(graine + 104729),
    jour: 0,
    carte,
    marches,
    populations: carte.lieux.map((l): Population => {
      const initiale = populationInitiale(l, p);
      return { habitants: initiale, initiale, satisfaction: 1, taux: 0 };
    }),
    producteurs: [],
    personnes: [],
    prochainIdPersonne: 1,
    prochainIdProducteur: 1,
    expeditions: [],
    prochainIdExpedition: 1,
    prochaineArrivee: AUCUNE_ARRIVEE,
    societes: [],
    vehicules: [],
    entrepots: [],
    batiments: [],
    chargements: [],
    evenements: [],
    chocs: [],
    prochainIdChoc: 1,
    prochainIdEntrepot: 1,
    prochainIdBatiment: 1,
    prochainIdEvenement: 1,
    prochainIdSociete: 1,
    prochainIdVehicule: 1,
    flotteEnRoute: { route: 0, mer: 0, air: 0 },
    chargeLiaisons: new Array<number>(carte.liaisons.length).fill(0),
    bilan: {
      initial: zeros(),
      produit: zeros(),
      importe: zeros(),
      exporte: zeros(),
      consommeMenages: zeros(),
      consommeIntrants: zeros(),
    },
    compteurs: {
      faillitesEntreprises: 0,
      creationsEntreprises: 0,
      creationsDemande: 0,
      creationsNegociants: 0,
      faillitesNegociants: 0,
      voyagesNegociants: 0,
      ordresBloquesNegociants: 0,
      ...COMPTEURS_DIAGNOSTIC_NEGOCIANTS,
      expeditionsCreees: 0,
      refusFlotte: 0,
      refusLiaison: 0,
    },
  };
  fonderEntreprisesInitiales(etat, p, rng, sites);
  if (p.negociants.actifs) fonderNegociantsInitiaux(etat, p, rng);
  recalculerReferences(etat, p);
  for (let i = 0; i < etat.marches.length; i++) {
    const m = etat.marches[i];
    m.stock = stockCible(m, p);
    etat.bilan.initial[i % g] = etat.bilan.initial[i % g] + m.stock;
  }
  return etat;
}
