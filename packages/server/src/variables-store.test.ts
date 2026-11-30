import { describe, expect, it } from 'vitest';
import { VARIABLE_DEFINITIONS, createRegistry } from '@magnatte/shared';
import { ouvrirBase } from './db.js';
import {
  appliquerValeursPreset,
  chargerRegistre,
  differences,
  enregistrerPresetBase,
  lireHistorique,
  lirePresetBase,
  listerPresetsBase,
  modifierVariable,
  reinitialiserVariable,
  supprimerPresetBase,
} from './variables-store.js';

const defs = VARIABLE_DEFINITIONS;

describe('variables enregistrées', () => {
  it('persiste les modifications, ne stocke pas les valeurs par défaut et recharge au démarrage', () => {
    const db = ouvrirBase(':memory:');
    let r = createRegistry(defs);
    r = modifierVariable(db, r, 'economie.prix_max', 7, 'admin', 1000);
    r = modifierVariable(db, r, 'economie.sensibilite_prix', 5, 'admin', 1001);
    reinitialiserVariable(db, r, 'economie.sensibilite_prix', 'admin', 1002);
    expect(db.prepare('SELECT count(*) AS n FROM variables').get()).toEqual({ n: 1 });
    const rechargee = chargerRegistre(db, defs);
    expect(rechargee.values['economie.prix_max']).toBe(7);
  });

  it('refuse une valeur hors bornes ou d’un mauvais type sans rien écrire', () => {
    const db = ouvrirBase(':memory:');
    const r = createRegistry(defs);
    expect(() => modifierVariable(db, r, 'economie.prix_max', -1, 'admin', 1)).toThrow(/inférieur/);
    expect(() => modifierVariable(db, r, 'economie.prix_max', 'beaucoup', 'admin', 1)).toThrow(
      /nombre/,
    );
    expect(() => modifierVariable(db, r, 'inconnue.variable', 1, 'admin', 1)).toThrow(/inconnue/);
    expect(() => modifierVariable(db, r, 'monde.nb_villes', 2.5, 'admin', 1)).toThrow(/entier/);
    expect(db.prepare('SELECT count(*) AS n FROM historique_variables').get()).toEqual({ n: 0 });
  });

  it('trace l’historique (qui, quand, ancienne et nouvelle valeur) et le filtre', () => {
    const db = ouvrirBase(':memory:');
    let r = createRegistry(defs);
    const ancienne = r.values['economie.prix_max'];
    r = modifierVariable(db, r, 'economie.prix_max', 7, 'alice', 1000);
    r = modifierVariable(db, r, 'economie.prix_min', 0.5, 'bob', 2000);
    modifierVariable(db, r, 'economie.prix_max', 7, 'bob', 3000); // sans changement : pas de trace
    const tout = lireHistorique(db, defs, {});
    expect(tout).toHaveLength(2);
    expect(tout[1]).toMatchObject({
      auteur: 'alice',
      quand: 1000,
      ancienne,
      nouvelle: 7,
      variable: 'economie.prix_max',
    });
    expect(lireHistorique(db, defs, { auteur: 'bob' })).toHaveLength(1);
    expect(lireHistorique(db, defs, { variable: 'prix_max' })).toHaveLength(1);
    expect(lireHistorique(db, defs, { variable: '%' })).toHaveLength(0);
    expect(lireHistorique(db, defs, { limite: 1 })).toHaveLength(1);
  });

  it('applique un preset de façon atomique : tout ou rien', () => {
    const db = ouvrirBase(':memory:');
    const r = createRegistry(defs);
    expect(() =>
      appliquerValeursPreset(
        db,
        r,
        'mauvais',
        { 'economie.prix_max': 9, 'economie.prix_min': 999 },
        'admin',
        1,
      ),
    ).toThrow();
    expect(db.prepare('SELECT count(*) AS n FROM variables').get()).toEqual({ n: 0 });
    const ok = appliquerValeursPreset(db, r, 'bon', { 'economie.prix_max': 9 }, 'admin', 2);
    expect(ok.registre.values['economie.prix_max']).toBe(9);
    expect(ok.ignorees).toEqual([]);
    expect(lireHistorique(db, defs, {})[0]?.origine).toBe('preset « bon »');
    const avecDisparue = appliquerValeursPreset(
      db,
      ok.registre,
      'ancien',
      { 'economie.vitesse_prix': 5, 'economie.prix_max': 4 },
      'admin',
      3,
    );
    expect(avecDisparue.ignorees).toEqual(['economie.vitesse_prix']);
    expect(avecDisparue.registre.values['economie.prix_max']).toBe(4);
  });

  it('ignore au chargement une valeur devenue invalide sans bloquer le démarrage', () => {
    const db = ouvrirBase(':memory:');
    db.prepare('INSERT INTO variables (id, valeur) VALUES (?, ?)').run('economie.prix_max', '1e9');
    db.prepare('INSERT INTO variables (id, valeur) VALUES (?, ?)').run('variable.disparue', '1');
    const messages: string[] = [];
    const r = chargerRegistre(db, defs, (m) => messages.push(m));
    expect(messages).toHaveLength(2);
    expect(r.values['economie.prix_max']).toBe(createRegistry(defs).values['economie.prix_max']);
  });

  it('gère les presets enregistrés et leur comparaison', () => {
    const db = ouvrirBase(':memory:');
    const r = createRegistry(defs);
    enregistrerPresetBase(db, 'Tendu', { 'economie.prix_max': 9 }, 'admin', 1);
    expect(listerPresetsBase(db)).toEqual(['Tendu']);
    expect(() => enregistrerPresetBase(db, '../évasion', {}, 'admin', 1)).toThrow(/invalide/);
    const diffs = differences(defs, lirePresetBase(db, 'Tendu') ?? {}, r.values);
    expect(diffs.map((d) => d.id)).toEqual(['economie.prix_max']);
    expect(diffs[0]).toMatchObject({ a: 9 });
    expect(supprimerPresetBase(db, 'Tendu')).toBe(true);
    expect(supprimerPresetBase(db, 'Tendu')).toBe(false);
  });
});
