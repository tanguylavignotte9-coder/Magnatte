import { describe, expect, it } from 'vitest';
import { INDEX_BIENS } from '@magnatte/shared';
import { coutRendu, type Envoi } from './modes.js';
import { paramsParDefaut } from './params.js';
import type { Mode } from './types.js';

const p = paramsParDefaut();
const MODES: Mode[] = ['route', 'mer', 'air'];
const prixCarburant = (p.biens[p.carburant] as { prixBase: number }).prixBase;

/** Envoi de `unites` unités d'un bien : volume et valeur tirés des données par défaut. */
function envoi(bien: string, unites: number, km: number): Envoi {
  const b = p.biens[INDEX_BIENS[bien] as number] as { volume: number; prixBase: number };
  return { km, volume: unites * b.volume, valeur: unites * b.prixBase, prixCarburant };
}

const meilleur = (e: Envoi): Mode =>
  MODES.map((m) => coutRendu(p, m, e)).sort((a, b) => a.total - b.total)[0]?.mode as Mode;

describe('coût rendu par mode (valeurs par défaut)', () => {
  it('le camion gagne pour un petit chargement sur une courte distance (souplesse)', () => {
    expect(meilleur(envoi('vetements', 75, 200))).toBe('route');
    expect(meilleur(envoi('pain', 30, 100))).toBe('route');
  });

  it('le cargo gagne pour un gros volume de biens bon marché', () => {
    const e = envoi('ciment', 750, 800);
    expect(meilleur(e)).toBe('mer');
    expect(coutRendu(p, 'mer', e).total).toBeLessThan(coutRendu(p, 'route', e).total / 2);
  });

  it('l’avion gagne pour un bien de forte valeur et de faible volume sur une longue distance', () => {
    expect(meilleur(envoi('electronique', 530, 1200))).toBe('air');
    expect(meilleur(envoi('medicaments', 1600, 1200))).toBe('air');
  });

  it('chaque mode perd là où un autre est fait pour le cas', () => {
    expect(coutRendu(p, 'air', envoi('ciment', 750, 800)).total).toBeGreaterThan(
      coutRendu(p, 'mer', envoi('ciment', 750, 800)).total,
    );
    expect(coutRendu(p, 'mer', envoi('vetements', 75, 200)).total).toBeGreaterThan(
      coutRendu(p, 'route', envoi('vetements', 75, 200)).total,
    );
  });
});
