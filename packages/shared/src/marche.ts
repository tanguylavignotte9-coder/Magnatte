/**
 * Formation du prix local (fonction directe du stock) et impact d'une transaction. Formules partagées entre le moteur et le client
 * (le client les utilise pour prévisualiser une transaction ; le moteur reste seul juge du résultat).
 */

export type SensTransaction = 'achat' | 'vente';

export interface EntreeMarche {
  stock: number;
  /** Stock cible du marché (couverture cible × flux de référence). */
  cible: number;
  prixBase: number;
  sensibilite: number;
  /** Plancher et plafond du prix, en multiples du prix de base. */
  prixMin: number;
  prixMax: number;
}

export interface Devis {
  /** Montant total payé (achat) ou encaissé (vente), arrondi au centime. */
  total: number;
  prixMoyen: number;
  /** Prix local juste après la transaction. */
  prixApres: number;
  stockApres: number;
}

/** Prix cible : prix de base × (stock / cible)^(−sensibilité), borné par le plancher et le plafond. */
export function prixSelonStock(
  stock: number,
  cible: number,
  prixBase: number,
  sensibilite: number,
  prixMin: number,
  prixMax: number,
): number {
  const couverture = Math.max(stock / cible, 1e-6);
  const brut = prixBase * Math.pow(couverture, -sensibilite);
  return Math.min(prixBase * prixMax, Math.max(prixBase * prixMin, brut));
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
  const sur = (stock: number): number =>
    prixSelonStock(stock, e.cible, e.prixBase, e.sensibilite, e.prixMin, e.prixMax);
  const prixApres = sur(stockApres);
  const prixMoyen = (sur(e.stock) + prixApres) / 2;
  return { total: arrondiCentime(prixMoyen * quantite), prixMoyen, prixApres, stockApres };
}
