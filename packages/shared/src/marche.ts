/**
 * Formation du prix local (fonction directe du stock) et impact d'une transaction. Formules partagées entre le moteur et le client
 * (le client les utilise pour prévisualiser une transaction ; le moteur reste seul juge du résultat).
 */

export type SensTransaction = 'achat' | 'vente';

/**
 * Courbe de prix d'un marché. Dans l'espace logarithmique (ln stock/cible → ln prix/base), la pente vaut
 * `sensibilite` tant que le stock reste dans la zone douce (de 1/`zone` à `zone` fois la cible) puis passe à
 * `sensibiliteLoin` au-delà : monotone, continue, bornée par `prixMin` et `prixMax` (multiples du prix de base).
 */
export interface CourbePrix {
  sensibilite: number;
  sensibiliteLoin: number;
  zone: number;
  prixMin: number;
  prixMax: number;
}

export interface EntreeMarche {
  stock: number;
  /** Stock cible du marché (couverture cible × flux de référence). */
  cible: number;
  prixBase: number;
  courbe: CourbePrix;
}

export interface Devis {
  /** Montant total payé (achat) ou encaissé (vente), arrondi au centime. */
  total: number;
  prixMoyen: number;
  /** Prix local juste après la transaction. */
  prixApres: number;
  stockApres: number;
}

/** Logarithme du prix relatif (prix / prix de base) avant bornes, pour un logarithme de couverture donné. */
function logPrixRelatif(x: number, c: CourbePrix): number {
  const w = Math.log(c.zone);
  const ax = Math.abs(x);
  const pente = c.sensibilite * Math.min(ax, w) + c.sensibiliteLoin * Math.max(0, ax - w);
  return x >= 0 ? -pente : pente;
}

/** Prix local : courbe à deux pentes (voir `CourbePrix`), borné par le plancher et le plafond. */
export function prixSelonStock(
  stock: number,
  cible: number,
  prixBase: number,
  courbe: CourbePrix,
): number {
  const couverture = Math.max(stock / cible, 1e-6);
  const brut = prixBase * Math.exp(logPrixRelatif(Math.log(couverture), courbe));
  return Math.min(prixBase * courbe.prixMax, Math.max(prixBase * courbe.prixMin, brut));
}

/** Couverture (stock / cible) pour laquelle le prix vaut `ratio` × le prix de base (inverse de la courbe, hors bornes). */
export function couverturePourPrix(ratio: number, c: CourbePrix): number {
  const y = Math.log(ratio);
  const seuil = c.sensibilite * Math.log(c.zone);
  const ay = Math.abs(y);
  const ax = ay <= seuil ? ay / c.sensibilite : Math.log(c.zone) + (ay - seuil) / c.sensibiliteLoin;
  return Math.exp(y >= 0 ? -ax : ax);
}

export const arrondiCentime = (x: number): number => Math.round(x * 100) / 100;

/**
 * Impact d'une transaction. Le prix local est une fonction directe du stock : la transaction ne change que
 * le stock, le prix suit la même courbe. Elle est payée (ou encaissée) au prix moyen entre le prix avant et
 * le prix après (méthode des trapèzes le long de la courbe). L'achat puis la revente de la même quantité se
 * font donc au même prix moyen : aucun gain possible sur un seul marché.
 */
export function devisTransaction(e: EntreeMarche, quantite: number, sens: SensTransaction): Devis {
  const stockApres = sens === 'achat' ? Math.max(0, e.stock - quantite) : e.stock + quantite;
  const sur = (stock: number): number => prixSelonStock(stock, e.cible, e.prixBase, e.courbe);
  const prixApres = sur(stockApres);
  const prixMoyen = (sur(e.stock) + prixApres) / 2;
  return { total: arrondiCentime(prixMoyen * quantite), prixMoyen, prixApres, stockApres };
}
