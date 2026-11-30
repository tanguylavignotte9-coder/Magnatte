import { describe, expect, it } from 'vitest';
import type { LiaisonPublique, LieuPublic } from './protocol.js';
import { distanceEau, estSurTerre, genererGeographie, type EntreeGeo } from './carte-geo.js';

/** Petit monde de test : deux masses de part et d'autre de x = 500, ports dans les terres. */
function monde(graine: number): EntreeGeo {
  const lieu = (id: number, x: number, y: number, masse: 0 | 1, port = false): LieuPublic => ({
    id,
    nom: `L${id}`,
    type: 'ville',
    x,
    y,
    masse,
    port,
    aeroport: false,
    habitants: 1,
  });
  const lieux = [
    lieu(0, 100, 100, 0),
    lieu(1, 220, 160, 0, true),
    lieu(2, 150, 320, 0),
    lieu(3, 380, 250, 0),
    lieu(4, 140, 480, 0, true),
    lieu(5, 620, 120, 1),
    lieu(6, 760, 300, 1, true),
    lieu(7, 900, 200, 1),
    lieu(8, 680, 480, 1),
    lieu(9, 880, 520, 1, true),
  ];
  const liaisons: LiaisonPublique[] = [
    { a: 0, b: 1, mode: 'route', km: 1 },
    { a: 1, b: 2, mode: 'route', km: 1 },
    { a: 1, b: 3, mode: 'route', km: 1 },
    { a: 2, b: 4, mode: 'route', km: 1 },
    { a: 5, b: 6, mode: 'route', km: 1 },
    { a: 6, b: 7, mode: 'route', km: 1 },
    { a: 6, b: 8, mode: 'route', km: 1 },
    { a: 8, b: 9, mode: 'route', km: 1 },
    { a: 1, b: 6, mode: 'mer', km: 1 },
  ];
  return { graine, lieux, liaisons };
}

describe('géographie de la carte', () => {
  it('est identique pour une même graine et change avec la graine', () => {
    expect(genererGeographie(monde(7))).toEqual(genererGeographie(monde(7)));
    expect(genererGeographie(monde(7))).not.toEqual(genererGeographie(monde(8)));
  });

  it('place tous les lieux sur la terre', () => {
    for (const graine of [1, 2, 3, 42, 999]) {
      const m = monde(graine);
      const geo = genererGeographie(m);
      for (const l of m.lieux)
        expect(estSurTerre(geo, l.x, l.y), `graine ${graine}, lieu ${l.id}`).toBe(true);
    }
  });

  it('place les ports sur la côte : une eau est à quelques pas', () => {
    for (const graine of [1, 2, 3, 42, 999]) {
      const m = monde(graine);
      const geo = genererGeographie(m);
      for (const l of m.lieux.filter((x) => x.port))
        expect(distanceEau(geo, l.x, l.y), `graine ${graine}, port ${l.id}`).toBeLessThan(10);
    }
  });

  it('sépare les deux masses par un détroit et garde l’océan autour', () => {
    const geo = genererGeographie(monde(5));
    for (let y = 0; y <= 700; y += 10) expect(estSurTerre(geo, 500, y), `y=${y}`).toBe(false);
    expect(estSurTerre(geo, -200, -200)).toBe(false);
    expect(geo.collines.every((c) => estSurTerre(geo, c.x, c.y))).toBe(true);
  });

  it('dessine des côtes lisses et organiques, sans cercle', () => {
    const geo = genererGeographie(monde(5));
    expect(geo.couches.terre.startsWith('M')).toBe(true);
    expect(geo.couches.terre).not.toContain('circle');
    // Au moins deux masses (deux contours fermés) et un contour fin : plusieurs centaines de points.
    expect(geo.couches.terre.split('M').length - 1).toBeGreaterThanOrEqual(2);
    expect(geo.couches.terre.split('L').length).toBeGreaterThan(300);
    expect(geo.couches.plateau.length).toBeGreaterThan(0);
  });
});
