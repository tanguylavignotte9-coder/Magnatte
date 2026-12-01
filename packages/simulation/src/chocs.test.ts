import { describe, expect, it } from 'vitest';
import { facteurChoc, tirerChocs } from './chocs.js';
import { creerMonde } from './init.js';
import { paramsSansTransport } from './params.js';
import { avancer } from './step.js';
import { TICKS_PAR_JOUR } from './types.js';

const p = paramsSansTransport();

describe('chocs d’offre régionaux', () => {
  it('sont seedés : même graine, mêmes chocs ; annoncés à tous les joueurs', () => {
    const forts = { ...p, chocs: { ...p.chocs, frequence: 1 } };
    const a = creerMonde(3, forts, 0);
    const b = creerMonde(3, forts, 0);
    for (let i = 0; i < 5; i++) {
      tirerChocs(a, forts);
      tirerChocs(b, forts);
    }
    expect(a.chocs.length).toBeGreaterThan(0);
    expect(a.chocs).toEqual(b.chocs);
    expect(a.evenements.every((e) => e.type === 'evenement_regional' && e.compte === null)).toBe(
      true,
    );
  });

  it('une fréquence de zéro les désactive ; par défaut ils sont modestes et expirent', () => {
    const s = creerMonde(1, { ...p, chocs: { ...p.chocs, frequence: 0 } }, 0);
    avancer(s, { ...p, chocs: { ...p.chocs, frequence: 0 } }, 20 * TICKS_PAR_JOUR);
    expect(s.chocs).toEqual([]);
    expect(p.chocs.intensite).toBeLessThanOrEqual(0.5);
    const t = creerMonde(1, { ...p, chocs: { ...p.chocs, frequence: 1 } }, 0);
    tirerChocs(t, { ...p, chocs: { ...p.chocs, frequence: 1 } });
    const choc = t.chocs[0];
    t.tick = choc.fin + 1;
    tirerChocs(t, { ...p, chocs: { ...p.chocs, frequence: 0 } });
    expect(t.chocs).toEqual([]);
    expect(facteurChoc(t, 0, 0)).toBe(1);
  });

  it('un choc modifie la production de la région touchée', () => {
    const s = creerMonde(1, p, 0);
    s.chocs.push({ id: 1, debut: 0, fin: 10 * TICKS_PAR_JOUR, masse: 0, bien: null, facteur: 0.5 });
    expect(facteurChoc(s, 0, 4)).toBe(0.5);
    expect(facteurChoc(s, 1, 4)).toBe(1);
  });
});
