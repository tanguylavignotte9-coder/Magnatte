import { describe, expect, it } from 'vitest';
import { creerMonde, estVille, productionStructurelle } from './init.js';
import { paramsParDefaut } from './params.js';

const p = paramsParDefaut();

describe.each([1, 2, 3])('dimensionnement par masse terrestre (graine %i)', (graine) => {
  const e = creerMonde(graine, p, 0);
  const capacite = (masse: number, bien: number): number =>
    e.producteurs
      .filter((f) => f.bien === bien && e.carte.lieux[f.lieu].masse === masse)
      .reduce((t, f) => t + f.capacite * p.biens[bien].rendement, 0);

  it('chaque masse habitée a au moins un producteur de chaque bien demandé', () => {
    for (const masse of [0, 1] as const) {
      const besoin = productionStructurelle(e.carte, p, undefined, 0, masse);
      for (let b = 0; b < p.biens.length; b++)
        if (besoin[b] > 0)
          expect(capacite(masse, b), `masse ${masse} bien ${p.biens[b].id}`).toBeGreaterThan(0);
    }
  });

  it('la capacité de chaque masse couvre sa demande structurelle (marge de capacité), sans dépendre de la mer', () => {
    for (const masse of [0, 1] as const) {
      const besoin = productionStructurelle(e.carte, p, undefined, 0, masse);
      for (let b = 0; b < p.biens.length; b++) {
        if (besoin[b] <= 0) continue;
        expect(capacite(masse, b)).toBeGreaterThanOrEqual(besoin[b] * p.margeCapacite * 0.999);
      }
    }
  });

  it('les producteurs sont dans des lieux habités ou des sites de ressources de leur masse', () => {
    for (const f of e.producteurs) {
      const lieu = e.carte.lieux[f.lieu];
      expect(estVille(lieu) || lieu.ressources.some((r) => r.bien === f.bien)).toBe(true);
    }
  });
});
