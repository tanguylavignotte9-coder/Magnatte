import { describe, expect, it } from 'vitest';
import { paramsSansTransport } from '../params.js';
import { lireConditions } from './arret.js';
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

  it('s’arrête de lui-même sur un run volontairement dégradé (famine forcée) et le dit dans le rapport', () => {
    // Famine forcée : plus aucune production ni importation, les stocks des ménages se vident.
    const degrade = {
      ...p,
      debitImport: 0,
      biens: p.biens.map((b) => ({ ...b, rendement: 0 })),
    };
    let t = 0;
    const etats: { jour: number; arret: string | null }[] = [];
    const r = lancerBanc(degrade, {
      graines: [1, 2],
      jours: 40,
      budgetMs: 1e12,
      maintenant: () => (t += 1),
      origineMs: 0,
      arretSi: lireConditions('famine,hors-bornes'),
      etatTousJours: 2,
      surEtat: (i, arret) => etats.push({ jour: i.jour, arret }),
    });
    expect(r.arrets).toHaveLength(1);
    expect(r.arrets[0].graine).toBe(1);
    expect(r.arrets[0].jour).toBeLessThan(40);
    expect(r.arrets[0].raison).toContain('famine');
    // Le lot s'arrête au premier échec : la graine 2 n'est pas simulée.
    expect(r.grainesIgnorees).toEqual([2]);
    expect(etats.length).toBeGreaterThan(0);
    expect(etats.at(-1)?.arret).toContain('famine');
    expect(rapportMarkdown(r, 40, 'x')).toContain('Arrêté au jour');
  });

  it('refuse une condition d’arrêt inconnue et lit les seuils', () => {
    expect(() => lireConditions('nimportequoi')).toThrow();
    expect(lireConditions('flotte-max=900')[0]).toEqual({ critere: 'flotte-max', seuil: 900 });
  });

  it('mesure le cycle de vie des producteurs, les marges, l’utilisation et le temps des véhicules', () => {
    let t = 0;
    const r = lancerBanc(p, {
      graines: [1],
      jours: 4,
      budgetMs: 1e9,
      maintenant: () => (t += 1),
      origineMs: 0,
    });
    const m = r.graines[0];
    expect(m.producteurs.parBien.length).toBe(p.biens.length);
    expect(m.producteurs.parBien.some((x) => x.utilisation > 0)).toBe(true);
    expect(m.flotteDetail.temps['route']).toBeDefined();
  });
});
