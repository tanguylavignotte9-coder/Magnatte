import { prixSelonStock } from '@magnatte/shared';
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
  return prixSelonStock(stock, cible, prixBase, p.sensibilitePrix, p.prixMin, p.prixMax);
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
  };
}

/**
 * Stock pour lequel le prix vaut `ratio` × le prix de base (inverse de la formule de prix, hors bornes) :
 * sert aux tests et aux outils qui veulent placer un marché à un prix donné.
 */
export function stockPourPrix(cible: number, ratio: number, p: Params): number {
  return cible * Math.pow(ratio, -1 / p.sensibilitePrix);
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
