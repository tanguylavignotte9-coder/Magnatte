import { describe, expect, it } from 'vitest';
import { creerMonde, estVille, populationInitiale } from './init.js';
import { verifierInvariants } from './invariants.js';
import { paramsParDefaut, type Params } from './params.js';
import { mettreAJourVille, satisfactionBesoins, tauxJournalier } from './population.js';
import { avancer, step } from './step.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

const defauts = paramsParDefaut();
/** Les tests exercent la croissance : le coupe-circuit est fermé (le défaut du registre est « désactivée »). */
const base: Params = { ...defauts, croissance: { ...defauts.croissance, active: true } };
/** Défauts, avec croissance accélérée pour que les tests tiennent en quelques jours de jeu. */
const vite: Params = {
  ...base,
  croissance: { ...base.croissance, tauxMax: 0.05, declinMax: 0.02, lissage: 2 },
};
const villes = (e: Etat): number[] => e.carte.lieux.filter(estVille).map((l) => l.id);
const jours = (e: Etat, p: Params, n: number): void => {
  avancer(e, p, n * TICKS_PAR_JOUR);
};

describe('taux de croissance', () => {
  const c = base.croissance;
  it('est nul au seuil, positif au-dessus, négatif en dessous, borné par les taux maximaux', () => {
    expect(tauxJournalier(c.seuil, c)).toBeCloseTo(0, 12);
    expect(tauxJournalier(1, c)).toBeGreaterThan(0);
    expect(tauxJournalier(1, c)).toBeLessThanOrEqual(c.tauxMax);
    expect(tauxJournalier(0.5, c)).toBeLessThan(0);
    expect(tauxJournalier(0, c)).toBeGreaterThanOrEqual(-c.declinMax);
  });

  it('est monotone avec la satisfaction et le déclin est plus lent que la croissance', () => {
    let precedent = -Infinity;
    for (let sat = 0; sat <= 1.0001; sat += 0.01) {
      const t = tauxJournalier(sat, c);
      expect(t).toBeGreaterThanOrEqual(precedent - 1e-15);
      precedent = t;
    }
    expect(c.declinMax).toBeLessThan(c.tauxMax);
    expect(-tauxJournalier(0, c)).toBeLessThan(tauxJournalier(1, c));
  });

  it('les défauts sont lents : au mieux environ +30 à 50 % sur un an, déclin nettement plus faible', () => {
    const an = Math.pow(1 + c.tauxMax, 365) - 1;
    expect(an).toBeGreaterThan(0.3);
    expect(an).toBeLessThan(0.5);
    expect(Math.pow(1 - c.declinMax, 365) - 1).toBeGreaterThan(-0.15);
  });
});

describe('population des villes dans l’état', () => {
  it('est initialisée comme avant (type de ville × facteur propre) et nulle hors des villes', () => {
    const e = creerMonde(1, base, 0);
    expect(e.populations).toHaveLength(e.carte.lieux.length);
    for (const l of e.carte.lieux) {
      expect(e.populations[l.id].habitants).toBeCloseTo(populationInitiale(l, base), 9);
      expect(e.populations[l.id].initiale).toBe(e.populations[l.id].habitants);
      if (!estVille(l)) expect(e.populations[l.id].habitants).toBe(0);
    }
  });

  it('la demande de référence des ménages suit la population de l’état', () => {
    const e = creerMonde(1, base, 0);
    const ville = villes(e)[0];
    const g = base.biens.length;
    const bien = base.biens.findIndex((b) => b.panier > 0);
    e.populations[ville].habitants *= 2;
    step(e, base);
    expect(e.marches[ville * g + bien].demande).toBeGreaterThanOrEqual(
      e.populations[ville].habitants * base.biens[bien].panier - 1e-9,
    );
  });

  it('croît quand les besoins sont satisfaits, décline quand ils ne le sont pas', () => {
    const e = creerMonde(1, vite, 0);
    const [haut, bas] = villes(e);
    const g = vite.biens.length;
    // Ville « bas » : tous les biens du panier en rupture et chers (satisfaction nulle).
    for (let b = 0; b < g; b++) if (vite.biens[b].panier > 0) e.marches[bas * g + b].couvHier = 0;
    for (let i = 0; i < 6; i++) {
      mettreAJourVille(e, vite, haut);
      mettreAJourVille(e, vite, bas);
    }
    expect(e.populations[haut].habitants).toBeGreaterThan(e.populations[haut].initiale);
    expect(e.populations[haut].taux).toBeGreaterThan(0);
    expect(e.populations[bas].habitants).toBeLessThan(e.populations[bas].initiale);
    expect(e.populations[bas].taux).toBeLessThan(0);
    expect(satisfactionBesoins(e, vite, bas)).toBe(0);
  });

  it('ne dépasse jamais le plafond ni ne passe sous le plancher, même avec des taux extrêmes', () => {
    const extreme: Params = {
      ...vite,
      croissance: { ...vite.croissance, tauxMax: 0.5, declinMax: 0.5, lissage: 1 },
    };
    const e = creerMonde(1, extreme, 0);
    const [haut, bas] = villes(e);
    const g = extreme.biens.length;
    for (let b = 0; b < g; b++)
      if (extreme.biens[b].panier > 0) e.marches[bas * g + b].couvHier = 0;
    for (let i = 0; i < 400; i++) {
      mettreAJourVille(e, extreme, haut);
      mettreAJourVille(e, extreme, bas);
    }
    for (const id of [haut, bas]) {
      const pop = e.populations[id];
      const type = e.carte.lieux[id].type as 'ville' | 'grande_ville' | 'megalopole';
      expect(pop.habitants).toBeLessThanOrEqual(
        pop.initiale * extreme.croissance.plafond[type] + 1e-9,
      );
      expect(pop.habitants).toBeGreaterThanOrEqual(
        pop.initiale * extreme.croissance.plancher[type] - 1e-9,
      );
    }
    // L'amortissement logistique approche le plafond sans le heurter brutalement.
    const t = e.carte.lieux[haut].type as 'ville' | 'grande_ville' | 'megalopole';
    expect(e.populations[haut].habitants).toBeGreaterThan(
      e.populations[haut].initiale * (1 + (extreme.croissance.plafond[t] - 1) * 0.9),
    );
  });

  it('l’amortissement ralentit la croissance près du plafond', () => {
    const e = creerMonde(1, vite, 0);
    const id = villes(e)[0];
    const pop = e.populations[id];
    const t = e.carte.lieux[id].type as 'ville' | 'grande_ville' | 'megalopole';
    const plafond = pop.initiale * vite.croissance.plafond[t];
    pop.satisfaction = 1;
    mettreAJourVille(e, vite, id);
    const tauxLibre = pop.taux;
    pop.habitants = plafond * 0.98;
    pop.satisfaction = 1;
    mettreAJourVille(e, vite, id);
    expect(pop.taux).toBeLessThan(tauxLibre * 0.2);
  });
});

describe('coupe-circuit et déterminisme', () => {
  it('coupe-circuit à 0 : populations figées, monde identique à celui d’un taux maximal nul', () => {
    const coupe: Params = { ...vite, croissance: { ...vite.croissance, active: false } };
    const nul: Params = {
      ...vite,
      croissance: { ...vite.croissance, tauxMax: 0, declinMax: 0 },
      // Sans fondation par la demande non plus : c'est ce que suspend aussi le coupe-circuit.
      entreprises: { ...vite.entreprises, demandeMaxJour: 0 },
    };
    const a = creerMonde(2, coupe, 0);
    const b = creerMonde(2, nul, 0);
    const initiales = a.populations.map((x) => x.habitants);
    jours(a, coupe, 3);
    jours(b, nul, 3);
    expect(a.populations.map((x) => x.habitants)).toEqual(initiales);
    expect(b.populations.map((x) => x.habitants)).toEqual(initiales);
    // Seuls les compteurs de suivi de la demande non couverte diffèrent (ils ne sont tenus que croissance active).
    const sansSuivi = (e: Etat): unknown[] =>
      e.marches.map((m) => ({ ...m, joursDeficit: 0, impRef: 0, usageRef: 0 }));
    expect(sansSuivi(a)).toEqual(sansSuivi(b));
    expect(verifierInvariants(a, coupe)).toEqual([]);
  });

  it('est déterministe : deux mondes de même graine ont les mêmes populations', () => {
    const a = creerMonde(3, vite, 0);
    const b = creerMonde(3, vite, 0);
    jours(a, vite, 4);
    jours(b, vite, 4);
    expect(a.populations).toEqual(b.populations);
    expect(a.populations.some((x) => x.habitants !== x.initiale)).toBe(true);
  });
});

describe('frein naturel', () => {
  it('sans capacité supplémentaire, la demande croît, les prix montent, la satisfaction baisse et la croissance s’arrête d’elle-même', () => {
    const rigide: Params = {
      ...vite,
      capaciteMax: 1,
      // Sans fondation par la demande : on isole le frein des capacités existantes.
      entreprises: { ...vite.entreprises, demandeMaxJour: 0 },
      croissance: {
        ...vite.croissance,
        tauxMax: 0.05,
        plafond: { megalopole: 10, grande_ville: 10, ville: 10 },
      },
    };
    const e = creerMonde(1, rigide, 0);
    const ids = villes(e);
    const moyenne = (f: (id: number) => number): number =>
      ids.reduce((t, id) => t + f(id), 0) / ids.length;
    const rel = (id: number): number => e.populations[id].habitants / e.populations[id].initiale;
    jours(e, rigide, 10);
    const pop10 = moyenne(rel);
    const taux10 = moyenne((id) => e.populations[id].taux);
    jours(e, rigide, 8);
    const pop18 = moyenne(rel);
    // La croissance a eu lieu mais ralentit (satisfaction sous le seuil), loin du plafond de 10 ×.
    expect(pop10).toBeGreaterThan(1.1);
    expect(moyenne((id) => e.populations[id].taux)).toBeLessThan(taux10);
    expect(pop18 - pop10).toBeLessThan(pop10 - 1);
    expect(pop18).toBeLessThan(2);
    expect(moyenne((id) => e.populations[id].satisfaction)).toBeLessThan(0.99);
    expect(verifierInvariants(e, rigide)).toEqual([]);
  });
});

describe('migration du schéma 8 vers 9', () => {
  it('ajoute les populations initiales des villes et le compteur de fondations par la demande', async () => {
    const { migrer, MIGRATIONS, serialiser } = await import('./snapshot.js');
    const e = creerMonde(1, base, 0);
    const brut = JSON.parse(serialiser(e)) as {
      version: number;
      populations?: unknown;
      compteurs: Record<string, number>;
    };
    brut.version = 8;
    delete brut.populations;
    delete brut.compteurs['creationsDemande'];
    const m = migrer(brut, MIGRATIONS, 9) as unknown as Etat;
    expect(m.version).toBe(9);
    expect(m.populations).toHaveLength(e.carte.lieux.length);
    expect(m.populations[villes(e)[0]].habitants).toBeCloseTo(
      e.populations[villes(e)[0]].habitants,
      9,
    );
    expect(m.compteurs.creationsDemande).toBe(0);
  });
});
