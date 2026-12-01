import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import { describe, expect, it } from 'vitest';
import { compilerParams, paramsParDefaut } from './params.js';
import { VERSION_SCHEMA, creerMonde } from './init.js';
import {
  MIGRATIONS,
  deserialiser,
  horlogeDeJeu,
  migrer,
  reprendre,
  serialiser,
} from './snapshot.js';
import { avancer, cloner, step } from './step.js';
import { verifierInvariants } from './invariants.js';
import { creerExpedition } from './transport.js';
import type { Lieu } from './types.js';
import { prixCible, stockCible } from './marche.js';

const p = paramsParDefaut();
const ORIGINE = Date.UTC(2026, 0, 1);
const JOURS = 30;

describe('invariants sur 30 jours (une graine)', () => {
  it('état sérialisable, quantités conservées, ni stock négatif ni prix hors bornes', () => {
    const etat = creerMonde(1, p, ORIGINE);
    expect(verifierInvariants(etat, p)).toEqual([]);
    for (let jour = 1; jour <= JOURS; jour++) {
      avancer(etat, p, 1440);
      if (jour % 5 === 0) expect(verifierInvariants(etat, p)).toEqual([]);
    }
    expect(JSON.parse(serialiser(etat))).toEqual(etat);
    expect(etat.compteurs.expeditionsCreees).toBeGreaterThan(0);
    expect(etat.expeditions.length).toBeGreaterThan(0);
  });

  it('est déterministe : même graine, même évolution', () => {
    const a = avancer(creerMonde(3, p, ORIGINE), p, 10 * 1440);
    const b = avancer(creerMonde(3, p, ORIGINE), p, 10 * 1440);
    expect(serialiser(a)).toBe(serialiser(b));
    expect(serialiser(avancer(creerMonde(4, p, ORIGINE), p, 10 * 1440))).not.toBe(serialiser(a));
  });

  it('la même carte sort de la même graine', () => {
    expect(creerMonde(9, p, ORIGINE).carte).toEqual(creerMonde(9, p, ORIGINE + 12345).carte);
  });
});

describe('snapshot, reprise et migration', () => {
  it('un arrêt puis une reprise donnent exactement la même évolution', () => {
    const continu = avancer(creerMonde(2, p, ORIGINE), p, 6 * 1440);
    const avant = avancer(creerMonde(2, p, ORIGINE), p, 3 * 1440);
    const relu = deserialiser(serialiser(avant));
    expect(relu).toEqual(avant);
    reprendre(relu, ORIGINE + 40 * 24 * 3_600_000);
    avancer(relu, p, 3 * 1440);
    expect({ ...relu, origineMs: 0 }).toEqual({ ...continu, origineMs: 0 });
  });

  it('saute les ticks manqués : l’horloge est recalée, les expéditions gardent leur progression', () => {
    const etat = avancer(creerMonde(2, p, ORIGINE), p, 6 * 1440);
    expect(etat.expeditions.length).toBeGreaterThan(0);
    const restants = etat.expeditions.map((e) => e.arrivee - etat.tick);
    const tick = etat.tick;
    const maintenant = ORIGINE + 90 * 24 * 3_600_000;
    reprendre(etat, maintenant);
    expect(etat.tick).toBe(tick);
    expect(etat.expeditions.map((e) => e.arrivee - etat.tick)).toEqual(restants);
    expect(horlogeDeJeu(etat)).toEqual(
      horlogeDeJeu({ ...etat, origineMs: maintenant - tick * 60_000 }),
    );
    expect(etat.origineMs + etat.tick * 60_000).toBe(maintenant);
    expect(verifierInvariants(etat, p)).toEqual([]);
  });

  it('applique les migrations de schéma dans l’ordre et refuse les versions inconnues', () => {
    const migrations = {
      1: (b: Record<string, unknown>) => ({ ...b, version: 2, ajoute: 'a' }),
      2: (b: Record<string, unknown>) => ({ ...b, version: 3, ajoute: `${String(b['ajoute'])}b` }),
    };
    expect(migrer({ version: 1 }, migrations, 3)).toEqual({ version: 3, ajoute: 'ab' });
    expect(() => migrer({ version: 1 }, {}, 3)).toThrow(/aucune migration/);
    expect(() => migrer({ version: 9 }, migrations, 3)).toThrow(/plus récente/);
    expect(() => migrer({}, migrations, 3)).toThrow(/version/);
    expect(Object.keys(MIGRATIONS)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });

  it('migre un snapshot du schéma 1 vers l’état des joueurs', () => {
    const neuf = JSON.parse(serialiser(creerMonde(1, p, ORIGINE))) as Record<string, unknown>;
    const { societes, vehicules, prochainIdSociete, prochainIdVehicule, ...reste } = neuf;
    expect([societes, vehicules, prochainIdSociete, prochainIdVehicule]).toHaveLength(4);
    const ancien = { ...reste, version: 1 };
    const etat = deserialiser(JSON.stringify(ancien));
    expect(etat.version).toBe(VERSION_SCHEMA);
    expect(etat.societes.filter((x) => x.genre === 'joueur')).toEqual([]);
    expect(etat.prochainIdVehicule).toBe(1);
    expect(verifierInvariants(etat, p)).toEqual([]);
  });

  it('refuse un snapshot illisible ou incomplet', () => {
    expect(() => deserialiser('[]')).toThrow();
    expect(() => deserialiser(JSON.stringify({ version: 1 }))).toThrow(/incomplet/);
  });

  it('cloner donne une copie indépendante', () => {
    const a = creerMonde(1, p, ORIGINE);
    const b = cloner(a);
    step(b, p);
    avancer(b, p, 500);
    expect(a.tick).toBe(0);
  });
});

describe('règles de prix et d’expédition', () => {
  const bien = p.biens[0];

  it('le prix monte en pénurie, baisse en excédent, et reste dans les bornes', () => {
    const cible = 100;
    const base = prixCible(cible, cible, bien.prixBase, p);
    expect(base).toBeCloseTo(bien.prixBase);
    expect(prixCible(cible / 4, cible, bien.prixBase, p)).toBeGreaterThan(base);
    expect(prixCible(cible * 4, cible, bien.prixBase, p)).toBeLessThan(base);
    expect(prixCible(0, cible, bien.prixBase, p)).toBeCloseTo(bien.prixBase * p.courbe.prixMax);
    expect(prixCible(1e9, cible, bien.prixBase, p)).toBeCloseTo(bien.prixBase * p.courbe.prixMin);
  });

  it('une expédition retire le stock d’origine, voyage, puis le livre à destination', () => {
    const e = creerMonde(1, p, ORIGINE);
    const g = p.biens.length;
    const stockOrigine = e.marches[0 * g].stock;
    const stockDestination = e.marches[1 * g].stock;
    const exp = creerExpedition(e, p, {
      proprietaire: 'joueur-1',
      origine: 0,
      destination: 1,
      bien: 0,
      quantite: 10,
      mode: 'route',
      vehicules: 1,
    });
    expect(exp).not.toBeNull();
    if (exp === null) return;
    expect(e.marches[0].stock).toBeCloseTo(stockOrigine - 10);
    expect(exp.arrivee).toBeGreaterThan(e.tick);
    expect(exp.chemin[0]).toBe(0);
    expect(exp.chemin[exp.chemin.length - 1]).toBe(1);
    expect(exp.ticks).toHaveLength(exp.chemin.length);
    const attente = exp.arrivee - e.tick;
    for (let i = 0; i < attente; i++) step(e, p);
    expect(e.expeditions.find((x) => x.id === exp.id)).toBeUndefined();
    expect(e.marches[1 * g].stock).toBeGreaterThan(stockDestination);
    expect(e.chargeLiaisons.every((c) => c >= -1e-9)).toBe(true);
  });

  it('refuse un trajet impossible (route entre deux masses)', () => {
    const e = creerMonde(1, p, ORIGINE);
    const a = e.carte.lieux.find((l) => l.masse === 0) as Lieu;
    const b = e.carte.lieux.find((l) => l.masse === 1) as Lieu;
    expect(
      creerExpedition(e, p, {
        proprietaire: 'x',
        origine: a.id,
        destination: b.id,
        bien: 0,
        quantite: 1,
        mode: 'route',
        vehicules: 1,
      }),
    ).toBeNull();
  });

  it('une variable modifiée s’applique au tick suivant', () => {
    const registre = setValue(createRegistry(VARIABLE_DEFINITIONS), 'economie.prix_max', 2);
    const p2 = compilerParams(registre.values);
    const e = creerMonde(1, p, ORIGINE);
    e.marches[0].stock = 0;
    avancer(e, p2, 1440);
    for (const [i, m] of e.marches.entries()) {
      expect(m.prix).toBeLessThanOrEqual(p2.biens[i % p2.biens.length].prixBase * 2 * (1 + 1e-9));
    }
    expect(stockCible(e.marches[0], p2)).toBeGreaterThan(0);
  });
});

describe('compteurs cumulés par marché', () => {
  it('somment exactement les bilans du monde', () => {
    const etat = avancer(creerMonde(2, p, ORIGINE), p, 3 * 1440);
    const g = p.biens.length;
    for (let b = 0; b < g; b++) {
      const marches = etat.marches.filter((_, i) => i % g === b);
      const somme = (champ: 'cumProd' | 'cumImport' | 'cumExport' | 'cumConso' | 'cumIntrants') =>
        marches.reduce((t, m) => t + m[champ], 0);
      expect(somme('cumProd')).toBeCloseTo(etat.bilan.produit[b], 6);
      expect(somme('cumImport')).toBeCloseTo(etat.bilan.importe[b], 6);
      expect(somme('cumExport')).toBeCloseTo(etat.bilan.exporte[b], 6);
      expect(somme('cumConso')).toBeCloseTo(etat.bilan.consommeMenages[b], 6);
      expect(somme('cumIntrants')).toBeCloseTo(etat.bilan.consommeIntrants[b], 6);
    }
  });
});
