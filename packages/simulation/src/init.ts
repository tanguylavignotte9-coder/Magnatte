import { BIENS, type TypeVille } from '@magnatte/shared';
import { recalculerReferences } from './economie.js';
import { fonderEntreprisesInitiales } from './entreprises.js';
import { carburantAttendu, flotteInitiale } from './flotte.js';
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

export const VERSION_SCHEMA = 11;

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

/**
 * Production quotidienne nécessaire pour chaque bien : demande des ménages, carburant brûlé par les véhicules
 * (`carburantVehicules`, par jour) et intrants des recettes remontés jusqu'aux matières premières. Avec `masse`, le
 * besoin d'une seule masse terrestre (ses villes seulement).
 */
export function productionStructurelle(
  carte: Carte,
  p: Params,
  populations?: readonly Population[],
  carburantVehicules = 0,
  masse?: 0 | 1,
): number[] {
  const g = p.biens.length;
  const besoin = new Array<number>(g).fill(0);
  besoin[p.carburant] = carburantVehicules;
  for (const l of carte.lieux) {
    if (masse !== undefined && l.masse !== masse) continue;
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
  // Sites de production, masse terrestre par masse terrestre (décision 035) : chaque masse habitée a ses propres
  // sources de chaque matière première et au moins un producteur de chaque bien transformé, dimensionnés sur SA
  // demande. Le transport maritime n'est plus indispensable à l'approvisionnement des biens essentiels.
  const masses = [0, 1] as const;
  const popMasse = masses.map((m) =>
    carte.lieux.reduce((t, l) => (l.masse === m ? t + populationInitiale(l, p) : t), 0),
  );
  const besoinMasse = masses.map((m) => productionStructurelle(carte, p, undefined, 0, m));
  const sites: { lieu: number; bien: number; capacite: number }[] = [];
  const ajouter = (lieu: number, bien: number, masse: 0 | 1, part: number): void => {
    const prevue = besoinMasse[masse][bien] * part;
    sites.push({ lieu, bien, capacite: (prevue * p.margeCapacite) / p.biens[bien].rendement });
  };
  BIENS.forEach((data, bien) => {
    for (const masse of masses) {
      if (!(besoinMasse[masse][bien] > 0)) continue;
      if (data.niveau === 1) {
        const sources = carte.lieux.filter(
          (l) => l.masse === masse && l.ressources.some((r) => r.bien === bien),
        );
        const poids = sources.map(
          (s) => (s.ressources.find((r) => r.bien === bien) as { poids: number }).poids,
        );
        const somme = poids.reduce((a, b) => a + b, 0);
        sources.forEach((s, i) => ajouter(s.id, bien, masse, poids[i] / somme));
        continue;
      }
      const habites = carte.lieux.filter((l) => l.masse === masse && estVille(l));
      const eligibles = habites.filter((l) => data.lieuxProduction?.includes(l.type as TypeVille));
      // Une masse sans ville du type prévu produit quand même le bien dans sa plus grande ville.
      const possibles =
        eligibles.length > 0
          ? eligibles
          : [
              habites.reduce((a, b) =>
                populationInitiale(b, p) > populationInitiale(a, p) ? b : a,
              ),
            ];
      const [min, max] = data.nbProducteurs ?? [1, 1];
      // Le nombre de producteurs du monde reste celui des données ; la masse la plus peuplée garde le surplus.
      const part = popMasse[masse] / (popMasse[0] + popMasse[1]);
      const nb = Math.min(possibles.length, Math.max(1, Math.round(nextInt(rng, min, max) * part)));
      const choisis = shuffle(rng, possibles).slice(0, nb);
      const poids = choisis.map(() => nextRange(rng, 0.6, 1.4));
      const somme = poids.reduce((a, b) => a + b, 0);
      choisis.forEach((l, i) => ajouter(l.id, bien, masse, poids[i] / somme));
    }
  });

  // La flotte initiale est dimensionnée sur la demande de transport ; le carburant qu'elle brûle s'ajoute à la
  // demande structurelle de chaque masse (au prorata de ses habitants), donc à la capacité des sites concernés.
  const flotte = flotteInitiale(carte, p, sites, (lieu) =>
    populationInitiale(carte.lieux[lieu], p),
  );
  const carburantFlotte = carburantAttendu(p, flotte);
  const avecFlotte = masses.map((m) =>
    productionStructurelle(
      carte,
      p,
      undefined,
      (carburantFlotte * popMasse[m]) / (popMasse[0] + popMasse[1]),
      m,
    ),
  );
  for (const site of sites) {
    const m = carte.lieux[site.lieu].masse;
    if (besoinMasse[m][site.bien] > 0)
      site.capacite *= avecFlotte[m][site.bien] / besoinMasse[m][site.bien];
  }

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
    tensions: zeros(),
    inactiviteFlotte: 1 - p.utilisationAttendue,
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
      creationsNegociants: 0,
      faillitesNegociants: 0,
      voyagesNegociants: 0,
      ordresBloquesNegociants: 0,
      ...COMPTEURS_DIAGNOSTIC_NEGOCIANTS,
      expeditionsCreees: 0,
      refusLiaison: 0,
    },
  };
  fonderEntreprisesInitiales(etat, p, rng, sites);
  fonderNegociantsInitiaux(etat, p, rng, flotte);
  recalculerReferences(etat, p);
  for (let i = 0; i < etat.marches.length; i++) {
    const m = etat.marches[i];
    m.stock = stockCible(m, p);
    etat.bilan.initial[i % g] = etat.bilan.initial[i % g] + m.stock;
  }
  return etat;
}
