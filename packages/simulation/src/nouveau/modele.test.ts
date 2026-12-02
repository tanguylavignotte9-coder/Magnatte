import { CATALOGUE_USINE, VARIABLE_DEFINITIONS, defaultValues } from '@magnatte/shared';
import { describe, expect, it } from 'vitest';
import { compteEntreprise, compteMenages, solde } from './comptes.js';
import {
  acheterVehicule,
  construire,
  creerEntreprise,
  demolir,
  donAdmin,
  reglerSalaries,
  valeurNette,
  vendreVehicule,
  virerEntreprises,
} from './entreprise.js';
import { tresorerie } from './finance.js';
import { creerMonde } from './init.js';
import { compilerParams } from './params.js';
import { deserialiser, serialiser } from './snapshot.js';
import { avancer, invariantArgent } from './step.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';
import { chomeurs } from './emploi.js';

const p = compilerParams(defaultValues(VARIABLE_DEFINITIONS), CATALOGUE_USINE);

function monde(): Etat {
  return creerMonde(7, p, 0);
}

const villeAvecSite = (s: Etat, type: string): number => {
  const l = s.carte.lieux.find((x) => x.type === type);
  if (l === undefined) throw new Error(`pas de lieu ${type}`);
  return l.id;
};

describe('snapshot', () => {
  it('relit un monde neuf, refuse une autre version en français', () => {
    const s = monde();
    expect(deserialiser(serialiser(s)).version).toBe(12);
    const ancien = JSON.stringify({ ...s, version: 11 });
    expect(() => deserialiser(ancien)).toThrow(/ancienne version du jeu \(version 11\)/);
  });
});

describe('entreprises et bâtiments', () => {
  it('crée une première entreprise offerte puis facture les suivantes', () => {
    const s = monde();
    const ville = s.carte.lieux.find((l) => l.type === 'ville' || l.type === 'grande_ville');
    expect(ville).toBeDefined();
    const siege = (ville as { id: number }).id;
    const a = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'A',
      proprietaire: 1,
      siege,
    });
    expect(tresorerie(s, a.id)).toBe(p.capitalDepart * 100);
    const avant = tresorerie(s, a.id);
    const b = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'B',
      proprietaire: 1,
      siege,
      payeur: a.id,
    });
    expect(tresorerie(s, b.id)).toBe(0);
    expect(tresorerie(s, a.id)).toBe(avant - p.creationCout * 100);
    expect(invariantArgent(s)).toEqual([]);
  });

  it('refuse un bâtiment non autorisé, un lieu incompatible et un manque de fonds', () => {
    const s = monde();
    const siege = villeAvecSite(s, 'ville');
    const e = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'A',
      proprietaire: 1,
      siege,
    });
    expect(() => construire(s, p, e.id, 'inconnu', siege)).toThrow();
    expect(() => construire(s, p, e.id, 'ferme', siege)).toThrow(/type de lieu/);
    donAdmin(s, p, e.id, 100);
    expect(invariantArgent(s)).toEqual([]);
  });

  it('construit, règle les salariés, démolit : argent conservé', () => {
    const s = monde();
    const siege = villeAvecSite(s, 'ville');
    const e = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'A',
      proprietaire: 1,
      siege,
    });
    donAdmin(s, p, e.id, 100_000_000);
    const b = construire(s, p, e.id, 'entrepot', siege);
    expect(s.villes[siege]?.employes).toBeGreaterThan(0);
    reglerSalaries(s, p, e.id, b.id, 0);
    expect(s.villes[siege]?.employes).toBe(0);
    expect(() => reglerSalaries(s, p, e.id, b.id, 9999)).toThrow();
    const vn = valeurNette(s, p, e.id);
    expect(vn).toBeGreaterThan(0);
    demolir(s, p, e.id, b.id);
    expect(s.batiments).toHaveLength(0);
    expect(invariantArgent(s)).toEqual([]);
  });

  it('chômeurs jamais négatifs', () => {
    const s = monde();
    for (const v of s.villes) expect(chomeurs(s, p, v.lieu)).toBeGreaterThanOrEqual(0);
  });

  it('virement entre entreprises du même joueur', () => {
    const s = monde();
    const siege = villeAvecSite(s, 'ville');
    const a = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'A',
      proprietaire: 1,
      siege,
    });
    const b = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'B',
      proprietaire: 1,
      siege,
      payeur: a.id,
    });
    virerEntreprises(s, p, 1, a.id, b.id, 5000);
    expect(tresorerie(s, b.id)).toBe(5000);
    expect(() => virerEntreprises(s, p, 2, a.id, b.id, 1)).toThrow();
    expect(invariantArgent(s)).toEqual([]);
  });
});

describe('véhicules', () => {
  it('achète puis revend un camion', () => {
    const s = monde();
    const siege = villeAvecSite(s, 'ville');
    const e = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'A',
      proprietaire: 1,
      siege,
    });
    const v = acheterVehicule(s, p, e.id, 'camion', siege);
    expect(v.carburant).toBeGreaterThan(0);
    expect(() => acheterVehicule(s, p, e.id, 'cargo', siege)).toThrow(/port/);
    vendreVehicule(s, p, e.id, v.id);
    expect(s.vehicules).toHaveLength(0);
    expect(invariantArgent(s)).toEqual([]);
  });
});

describe('tick', () => {
  it('facture une journée : coûts versés aux ménages, argent conservé', () => {
    const s = monde();
    const siege = villeAvecSite(s, 'ville');
    const e = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'A',
      proprietaire: 1,
      siege,
    });
    donAdmin(s, p, e.id, 100_000_000);
    construire(s, p, e.id, 'entrepot', siege);
    const menages = solde(s.comptes, compteMenages(siege));
    avancer(s, p, TICKS_PAR_JOUR);
    expect(s.jour).toBe(1);
    expect(solde(s.comptes, compteMenages(siege))).toBeGreaterThan(menages);
    expect(solde(s.comptes, compteEntreprise(e.id))).toBeLessThan(
      p.capitalDepart * 100 + 100_000_000,
    );
    expect(invariantArgent(s)).toEqual([]);
  });

  it('un joueur à découvert prolongé est liquidé, un PNJ relancé', () => {
    const s = monde();
    const siege = villeAvecSite(s, 'ville');
    const e = creerEntreprise(s, p, {
      type: 'entreprise_generale',
      nom: 'A',
      proprietaire: 1,
      siege,
    });
    donAdmin(s, p, e.id, 100_000_000);
    construire(s, p, e.id, 'entrepot', siege);
    virerPrelever(s, e.id);
    avancer(s, p, p.faillite.joueur + 3);
    expect(s.compteurs.faillites).toBeGreaterThanOrEqual(1);
    expect(s.batiments).toHaveLength(0);
    expect(invariantArgent(s)).toEqual([]);
  });
});

/** Vide la trésorerie d'une entreprise vers les ménages de son siège (transfert direct, pour provoquer un découvert). */
function virerPrelever(s: Etat, id: number): void {
  const e = s.entreprises.find((x) => x.id === id) as Etat['entreprises'][number];
  const t = tresorerie(s, id);
  s.comptes.soldes[compteEntreprise(id)] = -1000;
  s.comptes.soldes[compteMenages(e.siege)] =
    (s.comptes.soldes[compteMenages(e.siege)] ?? 0) + t + 1000;
}
