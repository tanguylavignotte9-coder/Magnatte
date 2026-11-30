import { BIENS } from '@magnatte/shared';
import { describe, expect, it } from 'vitest';
import { paramsParDefaut } from './params.js';
import { coutsTrajets, trajetsDe } from './routes.js';
import { genererCarte, repartir, verifierCarte } from './worldgen.js';

const p = paramsParDefaut();
const GRAINES = [1, 2, 3, 42, 2024];

describe('génération de la carte', () => {
  it.each(GRAINES)('graine %i : composition conforme au design', (graine) => {
    const carte = genererCarte(graine, p);
    const compte = (type: string): number => carte.lieux.filter((l) => l.type === type).length;
    expect(compte('megalopole')).toBe(1);
    expect(compte('grande_ville')).toBe(3);
    expect(compte('ville')).toBe(8);
    const sites = carte.lieux.filter(
      (l) => !['megalopole', 'grande_ville', 'ville'].includes(l.type),
    );
    expect(sites).toHaveLength(15);
    expect(carte.lieux.filter((l) => l.port)).toHaveLength(4);
    expect(carte.lieux.filter((l) => l.aeroport)).toHaveLength(3);
    expect(new Set(carte.lieux.map((l) => l.nom)).size).toBe(carte.lieux.length);
    expect(verifierCarte(carte)).toEqual([]);
  });

  it.each(GRAINES)('graine %i : deux masses reliées seulement par mer ou par air', (graine) => {
    const carte = genererCarte(graine, p);
    expect(carte.lieux.some((l) => l.masse === 0)).toBe(true);
    expect(carte.lieux.some((l) => l.masse === 1)).toBe(true);
    for (const l of carte.liaisons.filter((x) => x.mode === 'route')) {
      expect(carte.lieux[l.a].masse).toBe(carte.lieux[l.b].masse);
    }
    for (const l of carte.liaisons.filter((x) => x.mode === 'mer')) {
      expect(carte.lieux[l.a].port && carte.lieux[l.b].port).toBe(true);
    }
    for (const l of carte.liaisons.filter((x) => x.mode === 'air')) {
      expect(carte.lieux[l.a].aeroport && carte.lieux[l.b].aeroport).toBe(true);
    }
  });

  it.each(GRAINES)(
    'graine %i : tout lieu est atteignable, le cargo est indispensable entre masses',
    (graine) => {
      const carte = genererCarte(graine, p);
      const n = carte.lieux.length;
      const table = trajetsDe(carte);
      for (let o = 0; o < n; o++) {
        for (let d = 0; d < n; d++) {
          if (o === d) continue;
          const modes = ['route', 'mer', 'air'] as const;
          const dispo = modes.filter(
            (m) => table.trajets[(o * n + d) * 3 + modes.indexOf(m)] !== null,
          );
          expect(dispo.length).toBeGreaterThan(0);
          if (carte.lieux[o].masse !== carte.lieux[d].masse) expect(dispo).not.toContain('route');
          else expect(dispo).toContain('route');
        }
      }
    },
  );

  it.each(GRAINES)(
    'graine %i : durées de trajet de gameplay (heures, jamais des semaines)',
    (graine) => {
      const carte = genererCarte(graine, p);
      const routes = carte.liaisons.filter((l) => l.mode === 'route');
      const heures = routes.map((l) => l.km / p.vitesse.route).sort((a, b) => a - b);
      expect(heures[0]).toBeGreaterThanOrEqual(0.05);
      expect(heures[heures.length - 1]).toBeLessThan(6);
      const couts = coutsTrajets(carte, p);
      const n = carte.lieux.length;
      for (let i = 0; i < n * n; i++) {
        const temps = [0, 1, 2].map((m) => couts.temps[i * 3 + m]).filter((t) => !Number.isNaN(t));
        if (temps.length > 0) expect(Math.min(...temps)).toBeLessThan(48 * 60);
      }
    },
  );

  it.each(GRAINES)(
    'graine %i : ressources inégalement réparties, aucune masse ne produit tout',
    (graine) => {
      const carte = genererCarte(graine, p);
      const matieres = BIENS.map((b, i) => ({ b, i })).filter(({ b }) => b.niveau === 1);
      let manquants = 0;
      for (const masse of [0, 1]) {
        const produits = new Set(
          carte.lieux
            .filter((l) => l.masse === masse)
            .flatMap((l) => l.ressources.map((r) => r.bien)),
        );
        manquants += matieres.filter(({ i }) => !produits.has(i)).length;
        expect(produits.size).toBeLessThan(matieres.length + 1);
      }
      expect(manquants).toBeGreaterThan(0);
    },
  );

  it('même graine, même carte ; graine différente, carte différente', () => {
    expect(genererCarte(7, p)).toEqual(genererCarte(7, p));
    expect(genererCarte(7, p)).not.toEqual(genererCarte(8, p));
  });

  it('la carte est un état sérialisable', () => {
    const carte = genererCarte(5, p);
    expect(JSON.parse(JSON.stringify(carte))).toEqual(carte);
  });

  it('répartit les sites par type avec au moins un de chaque', () => {
    const parts = repartir(15, { a: 4, b: 4, c: 2, d: 2, e: 3 });
    expect(Object.values(parts).reduce((x, y) => x + y, 0)).toBe(15);
    expect(Math.min(...Object.values(parts))).toBeGreaterThanOrEqual(1);
    expect(Object.values(repartir(5, { a: 4, b: 4, c: 2, d: 2, e: 3 }))).toEqual([1, 1, 1, 1, 1]);
  });
});
