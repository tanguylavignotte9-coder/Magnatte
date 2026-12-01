import { describe, expect, it } from 'vitest';
import { paramsSansTransport } from '../params.js';
import { lancerBanc } from './lancer.js';
import { evaluer, rapportMarkdown } from './rapport.js';

const p = paramsSansTransport();

describe('banc d’essai', () => {
  it('simule, produit des métriques et un rapport Markdown en français', () => {
    let t = 0;
    const r = lancerBanc(p, {
      graines: [1],
      jours: 5,
      budgetMs: 1e9,
      maintenant: () => (t += 1),
      origineMs: 0,
    });
    expect(r.budgetAtteint).toBe(false);
    expect(r.graines[0].jours).toBe(5);
    expect(evaluer(r.graines[0]).length).toBeGreaterThanOrEqual(11);
    const md = rapportMarkdown(r, 5, 'aujourd’hui');
    expect(md).toContain('# Rapport du banc d’essai Magnatte');
    expect(md).toContain('Graine 1');
  });

  it('s’arrête de lui-même quand le budget est atteint et rend un rapport partiel', () => {
    let t = 0;
    const r = lancerBanc(p, {
      graines: [1, 2, 3],
      jours: 50,
      budgetMs: 10,
      maintenant: () => (t += 1),
      origineMs: 0,
    });
    expect(r.budgetAtteint).toBe(true);
    expect(r.graines[0].complete).toBe(false);
    expect(r.graines[0].jours).toBeLessThan(50);
    expect(r.grainesIgnorees.length).toBeGreaterThan(0);
    expect(rapportMarkdown(r, 50, 'x')).toContain('rapport partiel');
  });
});
