import { describe, expect, it } from 'vitest';
import {
  couverturePourPrix,
  devisTransaction,
  prixSelonStock,
  type CourbePrix,
  type EntreeMarche,
} from './marche.js';

const courbe: CourbePrix = {
  sensibilite: 3,
  sensibiliteLoin: 6,
  zone: 1.3,
  prixMin: 0.2,
  prixMax: 5,
};
const prix = (couverture: number): number => prixSelonStock(couverture * 1000, 1000, 10, courbe);

describe('courbe de prix à deux pentes', () => {
  it('vaut le prix de base à la cible', () => {
    expect(prix(1)).toBeCloseTo(10, 9);
  });

  it('est strictement décroissante entre les bornes, continue à la limite de la zone douce', () => {
    let precedent = Infinity;
    for (let c = 0.7; c <= 1.5; c += 0.01) {
      const p = prix(c);
      expect(p).toBeLessThan(precedent);
      precedent = p;
    }
    expect(Math.abs(prix(1.3 + 1e-9) - prix(1.3 - 1e-9))).toBeLessThan(1e-6);
    expect(Math.abs(prix(1 / 1.3 + 1e-9) - prix(1 / 1.3 - 1e-9))).toBeLessThan(1e-5);
  });

  it('a la pente douce dans la zone et la pente raide au-delà', () => {
    const pente = (a: number, b: number): number => Math.log(prix(a) / prix(b)) / Math.log(b / a);
    expect(pente(0.9, 1.1)).toBeCloseTo(3, 1);
    expect(pente(1.35, 1.45)).toBeCloseTo(6, 1);
    expect(pente(0.7, 0.74)).toBeCloseTo(6, 1);
  });

  it('est bornée par le plancher et le plafond, même pour des stocks extrêmes', () => {
    expect(prixSelonStock(0, 1000, 10, courbe)).toBe(50);
    expect(prixSelonStock(1e12, 1000, 10, courbe)).toBe(2);
    expect(prixSelonStock(Number.MIN_VALUE, 1000, 10, courbe)).toBe(50);
  });

  it('est plus douce que la puissance pure de même pente lointaine, près de la cible', () => {
    const pure = (c: number): number => 10 * Math.pow(c, -6);
    expect(Math.abs(prix(0.97) / 10 - 1)).toBeLessThan(Math.abs(pure(0.97) / 10 - 1));
  });

  it('a un inverse exact hors bornes', () => {
    for (const ratio of [0.5, 0.8, 1, 1.5, 3, 4.5]) {
      const c = couverturePourPrix(ratio, courbe);
      expect(prix(c) / 10).toBeCloseTo(ratio, 9);
    }
  });

  it('une zone douce de 1 donne une courbe de puissance simple', () => {
    const simple: CourbePrix = { ...courbe, zone: 1, sensibiliteLoin: 4 };
    expect(prixSelonStock(800, 1000, 10, simple)).toBeCloseTo(10 * Math.pow(0.8, -4), 9);
  });
});

describe('impact d’une transaction', () => {
  const e: EntreeMarche = { stock: 1000, cible: 1000, prixBase: 10, courbe };

  it('un camion plein (0,5 % de la cible) déplace le prix de moins de 3 % près de la cible', () => {
    const d = devisTransaction(e, 5, 'achat');
    expect(d.prixApres / 10 - 1).toBeGreaterThan(0.01);
    expect(d.prixApres / 10 - 1).toBeLessThan(0.03);
  });

  it('achat puis revente de la même quantité au même prix moyen', () => {
    const achat = devisTransaction(e, 300, 'achat');
    const vente = devisTransaction({ ...e, stock: achat.stockApres }, 300, 'vente');
    expect(vente.total).toBe(achat.total);
  });
});
