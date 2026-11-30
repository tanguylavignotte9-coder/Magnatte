import { BIENS, type TypeVille } from '@magnatte/shared';
import { nouveauMarche, stockCible } from './marche.js';
import type { Params } from './params.js';
import { createRng, nextInt, nextRange, seedToState, shuffle } from './rng.js';
import { genererCarte } from './worldgen.js';
import { AUCUNE_ARRIVEE, type Carte, type Etat, type Lieu, type Producteur } from './types.js';

export const VERSION_SCHEMA = 4;

export const estVille = (l: Lieu): boolean =>
  l.type === 'megalopole' || l.type === 'grande_ville' || l.type === 'ville';

/** Population d'une ville, en milliers d'habitants. */
export function habitants(l: Lieu, p: Params): number {
  return estVille(l) ? p.habitants[l.type as TypeVille] * l.facteurTaille : 0;
}

/** Production quotidienne nécessaire pour chaque bien (demande des ménages + intrants des recettes). */
export function productionStructurelle(carte: Carte, p: Params): number[] {
  const g = p.biens.length;
  const besoin = new Array<number>(g).fill(0);
  for (const l of carte.lieux) {
    for (let b = 0; b < g; b++)
      besoin[b] = besoin[b] + habitants(l, p) * (p.biens[b] as { panier: number }).panier;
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

  // Producteurs : sites de ressources pour le niveau 1, villes éligibles pour les autres.
  const producteurs: Producteur[] = [];
  const productionPrevue = new Array<number>(carte.lieux.length * g).fill(0);
  const ajouter = (lieu: number, bien: number, part: number): void => {
    const prevue = besoin[bien] * part;
    const capacite =
      (prevue * p.margeCapacite) / (p.biens[bien] as { rendement: number }).rendement;
    productionPrevue[lieu * g + bien] = prevue;
    producteurs.push({
      lieu,
      bien,
      capacite,
      capaciteInitiale: capacite,
      marge: 0.1,
      revenuJour: 0,
      coutJour: 0,
    });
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

  // Marchés : stock initial = stock cible, prix de base.
  const marches = [];
  const bilanInitial = new Array<number>(g).fill(0);
  for (const l of carte.lieux) {
    for (let b = 0; b < g; b++) {
      const bien = p.biens[b];
      let demande = habitants(l, p) * bien.panier;
      for (const prod of producteurs) {
        if (prod.lieu !== l.id) continue;
        const recette = p.biens[prod.bien].intrants.find((i) => i.bien === b);
        if (recette !== undefined) demande += productionPrevue[l.id * g + prod.bien] * recette.qte;
      }
      const offre = productionPrevue[l.id * g + b];
      const m = nouveauMarche(bien.prixBase, 0, demande, offre);
      m.stock = stockCible(m, p);
      bilanInitial[b] = bilanInitial[b] + m.stock;
      marches.push(m);
    }
  }
  const zeros = (): number[] => new Array<number>(g).fill(0);
  return {
    version: VERSION_SCHEMA,
    graine,
    tick: 0,
    origineMs,
    rng: seedToState(graine + 104729),
    jour: 0,
    carte,
    marches,
    producteurs,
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
      initial: bilanInitial,
      produit: zeros(),
      importe: zeros(),
      exporte: zeros(),
      consommeMenages: zeros(),
      consommeIntrants: zeros(),
    },
    compteurs: { expeditionsCreees: 0, refusFlotte: 0, refusLiaison: 0 },
  };
}
