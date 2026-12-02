import type { Params } from './params.js';
import type { Lot, Stock } from './types.js';

/** Tolérance sur les quantités (les quantités du catalogue sont décimales). */
export const EPS = 1e-9;

/** Arrondit une quantité à 1e-6 pour éviter la dérive des flottants. */
export const arr = (x: number): number => Math.round(x * 1e6) / 1e6;

export const lotVide = (): Lot => ({ q: 0, achat: 0, transport: 0, production: 0 });

export const quantiteDe = (s: Stock, ressource: string): number => s[ressource]?.q ?? 0;

/** Coût total (centimes) d'un lot. */
export const coutLot = (l: Lot): number => l.achat + l.transport + l.production;

/** Ajoute `q` unités avec leurs coûts (totaux en centimes). */
export function ajouter(
  s: Stock,
  ressource: string,
  q: number,
  cout: { achat: number; transport: number; production: number },
): void {
  if (q <= 0) return;
  const l = (s[ressource] ??= lotVide());
  l.q = arr(l.q + q);
  l.achat += cout.achat;
  l.transport += cout.transport;
  l.production += cout.production;
}

/**
 * Retire `q` unités et retourne leur coût au prorata (centimes, non entiers possibles : information de
 * traçabilité, jamais un solde). Lève une erreur si la quantité manque.
 */
export function retirer(
  s: Stock,
  ressource: string,
  q: number,
): { achat: number; transport: number; production: number } {
  const l = s[ressource];
  if (l === undefined || l.q + EPS < q) throw new Error(`Stock insuffisant : ${ressource}.`);
  const part = l.q <= 0 ? 0 : Math.min(1, q / l.q);
  const cout = {
    achat: l.achat * part,
    transport: l.transport * part,
    production: l.production * part,
  };
  l.q = arr(l.q - q);
  l.achat -= cout.achat;
  l.transport -= cout.transport;
  l.production -= cout.production;
  if (l.q <= EPS) Reflect.deleteProperty(s, ressource);
  return cout;
}

/** Volume occupé (litres) par un stock. */
export function volumeStock(s: Stock, p: Params): number {
  let v = 0;
  for (const [r, l] of Object.entries(s)) v += l.q * (p.ressources.get(r)?.volumeL ?? 0);
  return v;
}

/** Poids (kg) d'un stock. */
export function poidsStock(s: Stock, p: Params): number {
  let v = 0;
  for (const [r, l] of Object.entries(s)) v += l.q * (p.ressources.get(r)?.poidsKg ?? 0);
  return v;
}

/** Prix de vente conseillé (centimes par unité) d'un lot : coût unitaire × (1 + marge conseillée). */
export function prixConseille(l: Lot, p: Params): number {
  if (l.q <= 0) return 0;
  return Math.round((coutLot(l) / l.q) * (1 + p.margeConseillee));
}
