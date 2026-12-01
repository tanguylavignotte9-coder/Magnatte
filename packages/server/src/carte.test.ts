import { describe, expect, it } from 'vitest';
import { distanceEau, estSurTerre, genererGeographie, type LieuPublic } from '@magnatte/shared';
import { creerMonde, paramsSansTransport } from '@magnatte/simulation';

const p = paramsSansTransport();

describe('géographie sur les vrais mondes générés', () => {
  it('contient tous les lieux sur la terre et tous les ports sur la côte, déterministe', () => {
    for (const graine of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const carte = creerMonde(graine, p, 0).carte;
      const lieux = carte.lieux as unknown as LieuPublic[];
      const entree = { graine, lieux, liaisons: carte.liaisons };
      const geo = genererGeographie(entree);
      expect(genererGeographie(entree)).toEqual(geo);
      for (const l of lieux) {
        expect(estSurTerre(geo, l.x, l.y), `graine ${graine} : ${l.nom} sur la terre`).toBe(true);
        if (l.port)
          expect(distanceEau(geo, l.x, l.y), `graine ${graine} : port ${l.nom}`).toBeLessThan(10);
      }
    }
  });
});
