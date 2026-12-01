import { beforeEach, describe, expect, it } from 'vitest';
import { INDEX_BIENS } from '@magnatte/shared';
import {
  TICKS_PAR_JOUR,
  cloner,
  creerMonde,
  paramsParDefaut,
  paramsSansTransport,
  step,
  type Etat,
} from '@magnatte/simulation';
import { ouvrirBase, type Base } from './db.js';
import { ErreurMetier } from './erreurs.js';
import { Historique } from './historique.js';
import {
  bilans,
  flux,
  indices,
  lireBien,
  lireLieux,
  lirePeriode,
  populations,
  series,
  ville,
} from './statistiques.js';

const p = paramsSansTransport();
let db: Base;
let reglages: { periode: number; seuil: number; retention: number };
let h: Historique;

const historique = (): Historique =>
  new Historique(db, {
    periode: () => reglages.periode,
    seuilJours: () => reglages.seuil,
    retentionJours: () => reglages.retention,
  });

beforeEach(() => {
  db = ouvrirBase(':memory:');
  reglages = { periode: 60, seuil: 7, retention: 400 };
  h = historique();
});

const avancer = (etat: Etat, ticks: number, hist = h): void => {
  for (let i = 0; i < ticks; i++) {
    step(etat, p);
    hist.apresTick(etat, p);
  }
};
const lignes = (): number => h.compter();
const marches = (etat: Etat): number => etat.marches.length;

describe('historique : échantillonnage', () => {
  it('enregistre un point par marché à chaque période, avec les cumuls du moteur', () => {
    const etat = creerMonde(1, p, 0);
    avancer(etat, 3 * 60);
    expect(lignes()).toBe(3 * marches(etat));
    const ble = INDEX_BIENS['ble'] as number;
    const ligne = db
      .prepare('SELECT * FROM hist_marche WHERE tick = 180 AND lieu = 0 AND bien = ?')
      .get(ble) as {
      prix: number;
      prod: number;
    };
    expect(ligne.prix).toBeGreaterThan(0);
    expect(ligne.prod).toBeGreaterThanOrEqual(0);
  });

  it('suit la période réglée par la variable', () => {
    reglages.periode = 120;
    const etat = creerMonde(1, p, 0);
    avancer(etat, 4 * 60);
    expect(lignes()).toBe(2 * marches(etat));
  });
});

describe('historique : agrégation et rétention', () => {
  it('ne garde qu’un point par jour au-delà du seuil, et tous les points en deçà', () => {
    reglages.seuil = 1;
    const etat = creerMonde(1, p, 0);
    avancer(etat, 4 * TICKS_PAR_JOUR);
    const ticks = (
      db.prepare('SELECT DISTINCT tick FROM hist_marche ORDER BY tick').all() as { tick: number }[]
    ).map((r) => r.tick);
    const anciens = ticks.filter((t) => t < etat.tick - TICKS_PAR_JOUR);
    // Un seul point par jour pour ce qui dépasse le seuil : le dernier échantillon de chaque jour.
    const jours = anciens.map((t) => Math.floor(t / TICKS_PAR_JOUR));
    expect(new Set(jours).size).toBe(anciens.length);
    expect(ticks.filter((t) => t >= etat.tick - TICKS_PAR_JOUR).length).toBeGreaterThan(20);
  });

  it('supprime ce qui dépasse la rétention', () => {
    reglages.retention = 2;
    const etat = creerMonde(1, p, 0);
    avancer(etat, 5 * TICKS_PAR_JOUR);
    const min = (db.prepare('SELECT min(tick) AS t FROM hist_marche').get() as { t: number }).t;
    expect(min).toBeGreaterThanOrEqual(etat.tick - 2 * TICKS_PAR_JOUR);
  });

  it('reste modeste : environ 800 marchés, quelques dizaines de milliers de points par semaine', () => {
    const etat = creerMonde(1, p, 0);
    avancer(etat, 3 * TICKS_PAR_JOUR);
    expect(lignes()).toBe(3 * 24 * marches(etat));
  });
});

describe('historique : reprise et nouvelle partie', () => {
  it('reprend sans trou ni doublon après un redémarrage depuis un état plus ancien', () => {
    const etat = creerMonde(1, p, 0);
    avancer(etat, 300);
    const snapshot = cloner(etat);
    avancer(etat, 400);
    const apres = lignes();
    // Redémarrage : l'état repris est celui du snapshot, l'historique garde des points « du futur ».
    const relance = historique();
    relance.reprendre(snapshot);
    const maxTick = (db.prepare('SELECT max(tick) AS t FROM hist_marche').get() as { t: number }).t;
    expect(maxTick).toBe(300);
    avancer(snapshot, 400, relance);
    expect(lignes()).toBe(apres);
    const trous = (
      db.prepare('SELECT DISTINCT tick FROM hist_marche ORDER BY tick').all() as { tick: number }[]
    ).map((r) => r.tick);
    trous.forEach((t, i) => expect(t).toBe((i + 1) * 60));
  });

  it('vide tout à la nouvelle partie', () => {
    const etat = creerMonde(1, p, 0);
    avancer(etat, 120);
    h.vider('admin', 0);
    expect(lignes()).toBe(0);
    expect(db.prepare('SELECT count(*) AS n FROM hist_flux').get()).toEqual({ n: 0 });
  });
});

describe('historique : flux et statistiques', () => {
  it('agrège les flux des transporteurs simulés, sans jamais y mêler les véhicules des joueurs', () => {
    const etat = creerMonde(1, paramsParDefaut(), 0);
    avancer(etat, 2 * TICKS_PAR_JOUR);
    const total = db.prepare('SELECT sum(quantite) AS q, sum(nb) AS n FROM hist_flux').get() as {
      q: number;
      n: number;
    };
    expect(total.n).toBeGreaterThan(0);
    expect(total.n).toBe(
      (db.prepare('SELECT count(*) AS n FROM hist_flux_liaison').get() as { n: number }).n > 0
        ? total.n
        : -1,
    );
    h.noterFluxJoueur(7, etat.tick, 0, 1, 0, 5);
    const bien = (db.prepare('SELECT bien FROM hist_flux LIMIT 1').get() as { bien: number }).bien;
    const pourAutre = flux(db, etat, p, bien, '7j', 8);
    expect(pourAutre.miens).toEqual([]);
    expect(flux(db, etat, p, 0, '7j', 7).miens).toEqual([
      { origine: 0, destination: 1, quantite: 5, expeditions: 1 },
    ]);
    expect(pourAutre.paires.length).toBeGreaterThan(0);
  });

  it('donne une série non vide dont le dernier point est le prix courant', () => {
    const etat = creerMonde(1, p, 0);
    avancer(etat, 3 * TICKS_PAR_JOUR + 17);
    const bien = INDEX_BIENS['pain'] as number;
    const r = series(db, etat, p, bien, [0, 1], '7j');
    expect(r.series).toHaveLength(2);
    for (const s of r.series) {
      expect(s.t.length).toBeGreaterThan(50);
      expect(s.t.at(-1)).toBe(etat.tick);
      const m = etat.marches[s.lieu * p.biens.length + bien];
      expect(s.prix.at(-1)).toBeCloseTo(m?.prix ?? 0, 2);
      expect(s.t).toEqual([...s.t].sort((a, b) => a - b));
    }
    expect(series(db, etat, p, bien, [0], '24h').series[0]?.t.length).toBeLessThan(
      r.series[0]?.t.length as number,
    );
  });

  it('calcule indices et bilans cohérents avec l’état du monde', () => {
    const etat = creerMonde(1, p, 0);
    avancer(etat, 2 * TICKS_PAR_JOUR);
    const i = indices(db, etat, p, '7j');
    expect(i.t.at(-1)).toBe(etat.tick);
    expect(i.panier).toHaveLength(i.t.length);
    expect(i.categories.map((c) => c.niveau)).toEqual([1, 2, 3]);
    expect(i.villes.length).toBeGreaterThan(5);
    expect(i.panier.at(-1)).toBeGreaterThan(40);
    expect(i.panier.at(-1)).toBeLessThan(250);
    expect(i.biens).toHaveLength(p.biens.length);
    const b = bilans(db, etat, p, INDEX_BIENS['ble'] as number, 'tout');
    expect(b.jours).toBeGreaterThan(1.9);
    const prod = b.lieux.reduce((t, l) => t + l.production, 0);
    expect(prod).toBeCloseTo(etat.bilan.produit[INDEX_BIENS['ble'] as number] as number, 0);
  });
});

describe('paramètres des requêtes', () => {
  it('refuse les valeurs hors bornes avec un message clair', () => {
    expect(lirePeriode(null)).toBe('7j');
    expect(lirePeriode('30j')).toBe('30j');
    expect(() => lirePeriode('an')).toThrow(ErreurMetier);
    expect(lireBien('ble')).toBe(0);
    expect(() => lireBien('inconnu')).toThrow(/Bien inconnu/);
    expect(() => lireBien(null)).toThrow(ErreurMetier);
    expect(lireLieux('1,2,2', 27)).toEqual([1, 2]);
    expect(() => lireLieux('', 27)).toThrow(/au moins un lieu/);
    expect(() => lireLieux('1,2,3,4,5,6,7,8,9', 27)).toThrow(/Au plus/);
    expect(() => lireLieux('99', 27)).toThrow(/Lieu inconnu/);
    expect(() => lireLieux('a', 27)).toThrow(/Lieu inconnu/);
    expect(() => lireLieux('-1', 27)).toThrow(/Lieu inconnu/);
  });
});

describe('historique : populations des villes', () => {
  it('enregistre la population de chaque ville une fois par jour et la sert en série, classement compris', () => {
    const etat = creerMonde(1, p, 0);
    // Une ville croît franchement pendant que le monde avance de deux jours.
    const id = etat.carte.lieux.findIndex((l) => l.type === 'ville');
    avancer(etat, 2 * TICKS_PAR_JOUR);
    (etat.populations[id] as { habitants: number }).habitants *= 1.5;
    const nbVilles = etat.carte.lieux.filter(
      (l) => l.type !== 'mine' && (etat.populations[l.id]?.initiale ?? 0) > 0,
    ).length;
    const jours = db.prepare('SELECT count(*) AS n FROM hist_population').get() as { n: number };
    expect(jours.n).toBe(2 * nbVilles);
    const r = populations(db, etat, 'tout');
    expect(r.villes).toHaveLength(nbVilles);
    const evolue = r.villes.find((v) => v.lieu === id);
    expect(evolue?.evolution).toBeGreaterThan(0.4);
    expect(evolue?.habitants).toBe(Math.round((etat.populations[id]?.habitants ?? 0) * 1000));
    expect(r.villes.every((v) => v.serie.length <= 60)).toBe(true);
    const fiche = ville(db, etat, p, id, 'tout');
    expect(fiche.population.length).toBeGreaterThan(1);
    expect(fiche.populationVille?.tendance).toBeDefined();
    const site = etat.carte.lieux.findIndex((l) => l.type === 'mine');
    expect(ville(db, etat, p, site, 'tout').population).toEqual([]);
    expect(ville(db, etat, p, site, 'tout').populationVille).toBeNull();
  });
});
