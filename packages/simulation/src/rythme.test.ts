import { describe, expect, it } from 'vitest';
import { devisTransaction, prixSelonStock } from '@magnatte/shared';
import { recalculerReferences } from './economie.js';
import { creerMonde } from './init.js';
import { verifierInvariants } from './invariants.js';
import { fixerPrix, stockCible, prixCible } from './marche.js';
import { paramsParDefaut } from './params.js';
import { decalage, estSaPhase } from './phases.js';
import { step } from './step.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

const p = paramsParDefaut();

describe('phases de décision étalées', () => {
  it('le décalage est déterministe, borné par la période et ne consomme aucun aléa', () => {
    for (const id of [0, 1, 2, 17, 4096]) {
      expect(decalage(id, 120)).toBe(decalage(id, 120));
      expect(decalage(id, 120)).toBeGreaterThanOrEqual(0);
      expect(decalage(id, 120)).toBeLessThan(120);
    }
    const e = creerMonde(1, p, 0);
    const rng = e.rng;
    estSaPhase(10, 3, 60);
    expect(e.rng).toBe(rng);
  });

  it('chaque acteur décide exactement une fois par période, à des ticks différents', () => {
    const periode = 60;
    const acteurs = Array.from({ length: 200 }, (_, i) => i);
    const parTick = new Array<number>(periode).fill(0);
    for (const id of acteurs) {
      let decisions = 0;
      for (let t = 1; t <= periode; t++) {
        if (estSaPhase(t, id, periode)) {
          decisions++;
          parTick[t % periode] = parTick[t % periode] + 1;
        }
      }
      expect(decisions).toBe(1);
    }
    // Étalement : aucun tick ne concentre tous les acteurs, et la plupart des ticks en voient au moins un.
    expect(Math.max(...parTick)).toBeLessThan(acteurs.length / 4);
    expect(parTick.filter((x) => x > 0).length).toBeGreaterThan(periode * 0.8);
  });
});

describe('prix directs', () => {
  it('le prix de chaque marché est une fonction directe du stock à chaque tick', () => {
    const e = creerMonde(1, p, 0);
    for (let i = 0; i < 30; i++) step(e, p);
    e.marches.forEach((m, i) => {
      const b = p.biens[i % p.biens.length];
      expect(m.prix).toBeCloseTo(prixCible(m.stock, stockCible(m, p), b.prixBase, p), 9);
    });
  });

  it('une transaction ne modifie que le stock : le prix suit la courbe et le prix moyen est symétrique', () => {
    const entree = {
      stock: 1000,
      cible: 1000,
      prixBase: 10,
      sensibilite: p.sensibilitePrix,
      prixMin: p.prixMin,
      prixMax: p.prixMax,
    };
    const achat = devisTransaction(entree, 20, 'achat');
    expect(achat.stockApres).toBe(980);
    expect(achat.prixApres).toBeCloseTo(
      prixSelonStock(980, 1000, 10, p.sensibilitePrix, p.prixMin, p.prixMax),
    );
    const vente = devisTransaction({ ...entree, stock: 980 }, 20, 'vente');
    expect(vente.total).toBe(achat.total);
    expect(vente.prixApres).toBeCloseTo(10, 9);
  });

  it('un prix placé par le stock reste dans les bornes et la conservation tient', () => {
    const e = creerMonde(1, p, 0);
    fixerPrix(e, p, 0, 0, 1.4);
    expect(e.marches[0].prix).toBeCloseTo(p.biens[0].prixBase * 1.4, 6);
    expect(verifierInvariants(e, p)).toEqual([]);
  });
});

describe('référence de demande structurelle', () => {
  it('la référence réagit immédiatement à un changement de capacité installée', () => {
    const e = creerMonde(1, p, 0);
    const site = e.producteurs.find((f) => p.biens[f.bien].intrants.length > 0);
    expect(site).toBeDefined();
    if (site === undefined) return;
    const g = p.biens.length;
    const intrant = p.biens[site.bien].intrants[0];
    const m = e.marches[site.lieu * g + intrant.bien];
    const avant = m.demande;
    const offreAvant = e.marches[site.lieu * g + site.bien].offre;
    site.capacite *= 2;
    recalculerReferences(e, p);
    expect(m.demande).toBeGreaterThan(avant);
    expect(e.marches[site.lieu * g + site.bien].offre).toBeGreaterThan(offreAvant);
    const cibleAvant = stockCible({ ...m, demande: avant }, p);
    expect(stockCible(m, p)).toBeGreaterThanOrEqual(cibleAvant);
    // Le site disparaît : la référence retombe aussitôt.
    e.producteurs.splice(e.producteurs.indexOf(site), 1);
    recalculerReferences(e, p);
    expect(e.marches[site.lieu * g + site.bien].offre).toBeLessThan(offreAvant);
  });

  it('un tick du monde ne contient plus de période globale : l’économie avance à chaque minute', () => {
    const e = creerMonde(1, p, 0);
    const avant = e.marches.map((m) => m.stock);
    step(e, p);
    expect(e.marches.some((m, i) => m.stock !== avant[i])).toBe(true);
    expect(e.tick).toBe(1);
    for (let i = 0; i < TICKS_PAR_JOUR; i++) step(e, p);
    expect(verifierInvariants(e, p)).toEqual([]);
  });
});

describe('échelle des stocks : un camion plein déplace le prix d’un marché moyen de 1 à 3 %', () => {
  it('calculé depuis les valeurs par défaut du registre (marché médian selon le stock cible parmi les marchés actifs)', () => {
    const e = creerMonde(1, p, 0);
    const g = p.biens.length;
    const impacts = e.marches
      .map((m, i) => ({ m, b: p.biens[i % g] }))
      .filter(({ m }) => Math.max(m.demande, p.poidsOffre * m.offre) > p.stockCibleMin)
      .map(({ m, b }) => {
        const cible = stockCible(m, p);
        const camion = p.capacite.route / b.volume;
        const d = devisTransaction(
          {
            stock: m.stock,
            cible,
            prixBase: b.prixBase,
            sensibilite: p.sensibilitePrix,
            prixMin: p.prixMin,
            prixMax: p.prixMax,
          },
          camion,
          'achat',
        );
        return { cible, impact: d.prixApres / m.prix - 1 };
      })
      .sort((a, b) => a.cible - b.cible);
    expect(impacts.length).toBeGreaterThan(50);
    const median = impacts[Math.floor(impacts.length / 2)];
    expect(median.impact).toBeGreaterThanOrEqual(0.01);
    expect(median.impact).toBeLessThanOrEqual(0.03);
  });
});

describe('migration du schéma 4 vers 5', () => {
  it('conserve les marchés, met les stocks à l’échelle et garde les invariants', async () => {
    const { migrer, serialiser, ECHELLE_STOCKS_MIGRATION, MIGRATIONS } =
      await import('./snapshot.js');
    const neuf = JSON.parse(serialiser(creerMonde(1, p, 0))) as {
      marches: Record<string, number>[];
      bilan: { initial: number[] };
      version: number;
    };
    const g = p.biens.length;
    // Reconstitue un snapshot de schéma 4 : stocks à l'ancienne échelle, accumulateurs présents.
    const k = ECHELLE_STOCKS_MIGRATION;
    neuf.marches = neuf.marches.map((m) => ({
      ...m,
      stock: m['stock'] / k,
      demAcc: 0,
      offAcc: 0,
    }));
    neuf.bilan.initial = neuf.bilan.initial.map((_, b) =>
      neuf.marches.reduce((t, m, i) => (i % g === b ? t + m['stock'] : t), 0),
    );
    neuf.version = 4;
    const etat = migrer(
      JSON.parse(JSON.stringify(neuf)) as Record<string, unknown>,
      MIGRATIONS,
      5,
    ) as unknown as Etat;
    expect(etat.version).toBe(5);
    expect(etat.marches[0]).not.toHaveProperty('demAcc');
    expect(etat.marches[0].stock).toBeCloseTo(neuf.marches[0]['stock'] * k, 6);
    expect(verifierInvariants(etat, p)).toEqual([]);
  });
});
