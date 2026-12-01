import { describe, expect, it } from 'vitest';
import { BIENS, nomEntreprise, personneFictive } from '@magnatte/shared';
import {
  decisionEntreprise,
  emplacementsEligibles,
  faillite,
  fondationsDuJour,
} from './entreprises.js';
import { creerMonde } from './init.js';
import { verifierInvariants } from './invariants.js';
import { paramsParDefaut, type Params } from './params.js';
import { avancer } from './step.js';
import { TICKS_PAR_JOUR } from './types.js';

const p = paramsParDefaut();
const avec = (modif: Partial<Params['entreprises']>): Params => ({
  ...p,
  entreprises: { ...p.entreprises, ...modif },
});

describe('personnes et noms fictifs', () => {
  it('sont déterministes depuis la graine et vérifient les fichiers de données', () => {
    expect(personneFictive(5, 1)).toEqual(personneFictive(5, 1));
    expect(personneFictive(5, 1)).not.toEqual(personneFictive(6, 1));
    expect(nomEntreprise(5, 1, 'mines', 'Valmont', 'Brest')).toBe(
      nomEntreprise(5, 1, 'mines', 'Valmont', 'Brest'),
    );
    const a = creerMonde(3, p, 0);
    const b = creerMonde(3, p, 0);
    expect(a.societes.map((x) => x.nom)).toEqual(b.societes.map((x) => x.nom));
    expect(a.personnes).toEqual(b.personnes);
    expect(new Set(a.societes.map((x) => x.nom)).size).toBe(a.societes.length);
  });
});

describe('entreprises simulées à la création du monde', () => {
  const e = creerMonde(1, p, 0);
  const simulees = e.societes.filter((x) => x.genre === 'simule');

  it('chaque site appartient à une entreprise avec nom, propriétaire fictif, siège et trésorerie', () => {
    expect(simulees.length).toBeGreaterThan(20);
    for (const f of e.producteurs) {
      const x = e.societes.find((s) => s.id === f.societe);
      expect(x).toBeDefined();
      expect(x?.personne).not.toBeNull();
      expect(e.personnes.some((q) => q.id === x?.personne)).toBe(true);
      expect(x?.nom.length).toBeGreaterThan(3);
      expect(x?.tresorerie).toBeGreaterThan(0);
      expect(x?.etat).toBe('active');
      expect(e.carte.lieux[x?.siege ?? -1]).toBeDefined();
    }
    expect(verifierInvariants(e, p)).toEqual([]);
  });

  it('quelques grandes entreprises ont plusieurs sites du même secteur, et une personne peut en posséder plusieurs', () => {
    const sites = (id: number): number => e.producteurs.filter((f) => f.societe === id).length;
    const grandes = simulees.filter((x) => sites(x.id) > 1);
    expect(grandes.length).toBeGreaterThan(0);
    expect(grandes.length).toBeLessThan(simulees.length / 2);
    expect(Math.max(...simulees.map((x) => sites(x.id)))).toBeLessThanOrEqual(
      p.entreprises.sitesMax,
    );
    const unique = avec({ grandesPart: 0 });
    const petit = creerMonde(1, unique, 0);
    expect(petit.producteurs.length).toBe(
      petit.societes.filter((x) => x.genre === 'simule').length,
    );
    const parPersonne = new Map<number, number>();
    for (const x of simulees)
      parPersonne.set(x.personne as number, (parPersonne.get(x.personne as number) ?? 0) + 1);
    expect(Math.max(...parPersonne.values())).toBeGreaterThanOrEqual(1);
  });

  it('le secteur et les sites respectent les emplacements éligibles', () => {
    const eligibles = new Set(emplacementsEligibles(e.carte).map((x) => `${x.lieu}/${x.bien}`));
    for (const f of e.producteurs) expect(eligibles.has(`${f.lieu}/${f.bien}`)).toBe(true);
    expect(BIENS.length).toBe(p.biens.length);
  });
});

describe('trésorerie, investissement, faillite et remplacement', () => {
  it('met à jour la trésorerie avec les recettes et les coûts de la période', () => {
    const e = creerMonde(1, p, 0);
    const site = e.producteurs[0];
    const x = e.societes.find((s) => s.id === site.societe) as (typeof e.societes)[number];
    site.revenuJour = 1000;
    site.coutJour = 400;
    const avant = x.tresorerie;
    const apres = { ...avec({ partPrelevement: 0 }), seuilInvestissement: 10 };
    decisionEntreprise(e, apres, x);
    expect(x.tresorerie).toBeCloseTo(avant + 600, 6);
    expect(site.revenuJour).toBe(0);
  });

  it('investit par sa trésorerie : coût d’extension payé, plafonné par les moyens de l’entreprise', () => {
    const e = creerMonde(1, avec({ partPrelevement: 0, reserveJours: 0 }), 0);
    const q = avec({ partPrelevement: 0, reserveJours: 0 });
    const site = e.producteurs[0];
    const x = e.societes.find((s) => s.id === site.societe) as (typeof e.societes)[number];
    const niveau = q.biens[site.bien].niveau;
    const prix = q.batiment.cout[niveau] / q.batiment.volumeJour[niveau];
    site.marge = 0.9;
    site.revenuJour = 1000;
    site.coutJour = 100;
    x.tresorerie = 0;
    const capacite = site.capacite;
    decisionEntreprise(e, q, x);
    // 900 € de gain : l'extension voulue (taux) coûte plus, elle est limitée aux moyens.
    expect(site.capacite).toBeGreaterThan(capacite);
    expect(x.tresorerie).toBeGreaterThanOrEqual(-1e-6);
    const depense = (site.capacite - capacite) * prix;
    expect(depense).toBeLessThanOrEqual(900 + 1e-6);
    // Sans le sou, aucune extension.
    const pauvre = creerMonde(1, q, 0);
    const s2 = pauvre.producteurs[0];
    const x2 = pauvre.societes.find((s) => s.id === s2.societe) as (typeof e.societes)[number];
    s2.marge = 0.9;
    s2.revenuJour = 100;
    s2.coutJour = 100;
    x2.tresorerie = 0;
    const c2 = s2.capacite;
    decisionEntreprise(pauvre, q, x2);
    expect(s2.capacite).toBe(c2);
  });

  it('le propriétaire prélève une part du surplus au-delà de la réserve, jamais la réserve', () => {
    const e = creerMonde(1, p, 0);
    const site = e.producteurs[0];
    const x = e.societes.find((s) => s.id === site.societe) as (typeof e.societes)[number];
    site.revenuJour = 100;
    site.coutJour = 100;
    x.tresorerie = 1e9;
    decisionEntreprise(e, p, x);
    expect(x.tresorerie).toBeLessThan(1e9);
    expect(x.tresorerie).toBeGreaterThan(1e9 * (1 - p.entreprises.partPrelevement) - 1e6);
  });

  it('fait faillite après le délai de trésorerie négative : sites libérés, état « faillite », oubli ensuite', () => {
    const e = creerMonde(1, p, 0);
    const x = e.societes.find((s) => s.genre === 'simule') as (typeof e.societes)[number];
    const sites = e.producteurs.filter((f) => f.societe === x.id).length;
    expect(sites).toBeGreaterThan(0);
    const total = e.producteurs.length;
    x.tresorerie = -1;
    decisionEntreprise(e, p, x);
    expect(x.etat).toBe('active');
    expect(x.deficitDepuis).not.toBeNull();
    e.tick += p.entreprises.faillite + 1;
    x.tresorerie = -1;
    decisionEntreprise(e, p, x);
    expect(x.etat).toBe('faillite');
    expect(e.producteurs.length).toBe(total - sites);
    expect(e.compteurs.faillitesEntreprises).toBe(1);
    expect(verifierInvariants(e, p)).toEqual([]);
  });

  it('un emplacement libéré est repris par une nouvelle entreprise, dans le respect des plafonds', () => {
    const q = avec({
      creationProbabilite: 1,
      creationMargeMin: -10,
      creationMaxJour: 1,
      creationPlafond: 1,
    });
    const e = creerMonde(1, q, 0);
    const x = e.societes.find((s) => s.genre === 'simule') as (typeof e.societes)[number];
    const site = e.producteurs.find((f) => f.societe === x.id) as (typeof e.producteurs)[number];
    const lieu = site.lieu;
    const bien = site.bien;
    faillite(e, x, q);
    expect(e.producteurs.some((f) => f.lieu === lieu && f.bien === bien)).toBe(false);
    const avant = e.societes.length;
    fondationsDuJour(e, q);
    // Plafond global : une seule fondation par jour.
    expect(e.societes.length).toBe(avant + 1);
    expect(e.compteurs.creationsEntreprises).toBe(1);
    // Aucun emplacement ne dépasse son plafond, tous restent éligibles.
    const eligibles = new Set(emplacementsEligibles(e.carte).map((y) => `${y.lieu}/${y.bien}`));
    const compte = new Map<string, number>();
    for (const f of e.producteurs) {
      expect(eligibles.has(`${f.lieu}/${f.bien}`)).toBe(true);
      compte.set(`${f.lieu}/${f.bien}`, (compte.get(`${f.lieu}/${f.bien}`) ?? 0) + 1);
    }
    expect(Math.max(...compte.values())).toBeLessThanOrEqual(q.entreprises.creationPlafond);
    const neuve = e.societes[e.societes.length - 1];
    expect(neuve.tresorerie).toBeGreaterThan(0);
    expect(neuve.personne).not.toBeNull();
    expect(verifierInvariants(e, q)).toEqual([]);
  });

  it('aucune fondation si la marge est insuffisante ou si la probabilité est nulle', () => {
    const e = creerMonde(1, avec({ creationProbabilite: 0 }), 0);
    const n = e.societes.length;
    fondationsDuJour(e, avec({ creationProbabilite: 0 }));
    expect(e.societes.length).toBe(n);
    fondationsDuJour(e, avec({ creationProbabilite: 1, creationMargeMin: 0.99 }));
    expect(e.societes.length).toBe(n);
  });

  it('quelques jours accélérés : le monde reste cohérent, les entreprises produisent et gardent un nom', () => {
    const e = creerMonde(2, p, 0);
    avancer(e, p, 5 * TICKS_PAR_JOUR);
    expect(verifierInvariants(e, p)).toEqual([]);
    const actives = e.societes.filter((x) => x.genre === 'simule' && x.etat === 'active');
    expect(actives.length).toBeGreaterThan(20);
    expect(e.producteurs.every((f) => actives.some((x) => x.id === f.societe))).toBe(true);
  });
});
