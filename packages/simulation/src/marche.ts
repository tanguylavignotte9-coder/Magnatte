import { prixSelonStock } from '@magnatte/shared';
import type { Params } from './params.js';
import type { Marche } from './types.js';

/** Stock cible d'un marché : couverture cible × flux de référence (demande ou part de l'offre locale). */
export function stockCible(m: Marche, p: Params): number {
  const reference = Math.max(m.demande, p.poidsOffre * m.offre, p.stockCibleMin);
  return p.joursCouverture * reference;
}

/** Prix cible : prix de base × (couverture)^(−sensibilité), borné par le plancher et le plafond. */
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
    demAcc: 0,
    offAcc: 0,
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
