import { couverturePourPrix, prixSelonStock } from '@magnatte/shared';
import type { Params } from './params.js';
import type { Etat, Marche } from './types.js';

/**
 * Stock cible d'un marché : couverture cible × flux de référence. Le flux de référence est structurel
 * (habitants × panier, plus les intrants des sites présents, ou une part de la capacité installée des sites
 * présents) : il est recalculé à chaque tick par `recalculerReferences`.
 */
export function stockCible(m: Marche, p: Params): number {
  const reference = Math.max(m.demande, p.poidsOffre * m.offre, p.stockCibleMin);
  return p.joursCouverture * reference;
}

/** Prix : prix de base × (stock / cible)^(−sensibilité), borné par le plancher et le plafond. */
export function prixCible(stock: number, cible: number, prixBase: number, p: Params): number {
  return prixSelonStock(stock, cible, prixBase, p.courbe);
}

export function nouveauMarche(
  prixBase: number,
  stock: number,
  demande: number,
  offre: number,
): Marche {
  return {
    stock,
    prix: prixBase,
    demande,
    offre,
    choc: 1,
    demJour: 0,
    satJour: 0,
    refJour: 0,
    cumProd: 0,
    cumConso: 0,
    cumVoulu: 0,
    cumIntrants: 0,
    cumImport: 0,
    cumExport: 0,
    satHier: 1,
    couvHier: 1,
    prixHier: prixBase,
    joursDeficit: 0,
    impRef: 0,
    usageRef: 0,
  };
}

/**
 * Stock pour lequel le prix vaut `ratio` × le prix de base (inverse de la formule de prix, hors bornes) :
 * sert aux tests et aux outils qui veulent placer un marché à un prix donné.
 */
export function stockPourPrix(cible: number, ratio: number, p: Params): number {
  return cible * couverturePourPrix(ratio, p.courbe);
}

/**
 * Place un marché à un prix donné (en multiple du prix de base) en réglant son stock ; le prix suit aussitôt.
 * La différence de stock est portée au bilan initial : la conservation des quantités reste vérifiable.
 */
export function fixerPrix(s: Etat, p: Params, lieu: number, bien: number, ratio: number): void {
  const m = s.marches[lieu * p.biens.length + bien];
  const avant = m.stock;
  const cible = stockCible(m, p);
  m.stock = stockPourPrix(cible, ratio, p);
  m.prix = prixCible(m.stock, cible, p.biens[bien].prixBase, p);
  s.bilan.initial[bien] = s.bilan.initial[bien] + (m.stock - avant);
}

/**
 * Impact d'un camion plein sur le prix d'un marché moyen : variation relative du prix quand un camion de ce
 * bien est acheté en entier, médiane parmi les marchés actifs (flux de référence au-dessus du plancher ;
 * médiane de l'impact lui-même, plus stable d'une graine à l'autre qu'un classement par stock cible). Critère de l'échelle des stocks : de 1 à 3 %.
 */
export function impactCamionMedian(s: Etat, p: Params): number {
  const g = p.biens.length;
  const impacts = s.marches
    .map((m, i) => ({ m, b: p.biens[i % g] }))
    .filter(({ m }) => Math.max(m.demande, p.poidsOffre * m.offre) > p.stockCibleMin)
    .map(({ m, b }) => {
      const cible = stockCible(m, p);
      const apres = prixCible(m.stock - p.capacite.route / b.volume, cible, b.prixBase, p);
      return apres / prixCible(m.stock, cible, b.prixBase, p) - 1;
    })
    .sort((a, b) => a - b);
  return impacts.length === 0 ? 0 : impacts[Math.floor(impacts.length / 2)];
}
