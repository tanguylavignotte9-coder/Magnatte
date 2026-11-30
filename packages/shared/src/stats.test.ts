import { describe, expect, it } from 'vitest';
import {
  decimer,
  ecartEntreVilles,
  indexerSerie,
  indicePanier,
  periodeEnTicks,
  poidsDuGroupe,
  tendance,
  variationPourcent,
  volatilite,
} from './stats.js';

describe('indices et statistiques', () => {
  it('ramène une série à la base 100 (première valeur ou base donnée)', () => {
    expect(indexerSerie([50, 75, 100])).toEqual([100, 150, 200]);
    expect(indexerSerie([50, 75], 100)).toEqual([50, 75]);
    expect(indexerSerie([])).toEqual([]);
    expect(indexerSerie([0, 5])).toEqual([100, 100]);
  });

  it('calcule l’indice du panier pondéré par les quantités des ménages', () => {
    const base = [10, 100];
    expect(indicePanier([10, 100], base, [1, 1])).toBeCloseTo(100);
    // Le bien cher pèse davantage à quantités égales : +10 % sur lui vaut plus que +10 % sur l'autre.
    expect(indicePanier([10, 110], base, [1, 1])).toBeCloseTo((120 / 110) * 100);
    expect(indicePanier([20, 200], base, [3, 0])).toBeCloseTo(200);
    expect(indicePanier([20, 200], base, [0, 0])).toBe(100);
    expect(indicePanier([20, 200], base, [1, 1], (b) => b === 0)).toBeCloseTo(200);
  });

  it('prend des poids égaux pour un groupe que les ménages ne consomment pas', () => {
    const paniers = [0, 0, 4, 2];
    expect(poidsDuGroupe(paniers, (b) => b < 2)).toEqual([1, 1, 0, 0]);
    expect(poidsDuGroupe(paniers, (b) => b >= 2)).toEqual([0, 0, 4, 2]);
  });

  it('mesure variation, volatilité et tendance', () => {
    expect(variationPourcent([100, 110, 120])).toBeCloseTo(20);
    expect(variationPourcent([100])).toBe(0);
    expect(volatilite([100, 100, 100, 100])).toBe(0);
    expect(volatilite([100, 120, 90, 130])).toBeGreaterThan(volatilite([100, 101, 100, 101]));
    expect(tendance([100, 105, 110, 115]).sens).toBe('hausse');
    expect(tendance([115, 110, 105, 100]).sens).toBe('baisse');
    expect(tendance([100, 100.1, 100, 100.1]).sens).toBe('stable');
    expect(tendance([]).sens).toBe('stable');
  });

  it('trouve l’écart entre la ville la moins chère et la plus chère', () => {
    const e = ecartEntreVilles([12, 8, 10, 0]);
    expect(e).toMatchObject({ iMin: 1, iMax: 0, min: 8, max: 12 });
    expect(e?.pourcent).toBeCloseTo(50);
    expect(ecartEntreVilles([])).toBeNull();
    expect(ecartEntreVilles([0, -1])).toBeNull();
  });

  it('décime une liste en gardant ses extrémités ; convertit les périodes', () => {
    const d = decimer(
      Array.from({ length: 1000 }, (_, i) => i),
      10,
    );
    expect(d).toHaveLength(10);
    expect(d[0]).toBe(0);
    expect(d[9]).toBe(999);
    expect(decimer([1, 2, 3], 10)).toEqual([1, 2, 3]);
    expect(periodeEnTicks('24h')).toBe(1440);
    expect(periodeEnTicks('tout')).toBeNull();
  });
});
