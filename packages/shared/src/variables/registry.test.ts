import { describe, expect, it } from 'vitest';
import {
  RegistryError,
  VARIABLE_DEFINITIONS,
  assertValidDefinition,
  checkValue,
  createRegistry,
  getNumber,
  getValue,
  isDefault,
  loadValues,
  modifiedIds,
  resetValue,
  serializeValues,
  setValue,
  type VariableDefinition,
} from '../index.js';

const base: VariableDefinition = {
  id: 'systeme.exemple',
  label: 'Exemple',
  category: 'Système',
  type: 'nombre',
  unit: 'u',
  min: 0,
  max: 10,
  defaultValue: 5,
  description: 'Variable de test.',
  restartRequired: false,
};
const def = (patch: Partial<VariableDefinition>): VariableDefinition => ({ ...base, ...patch });

describe('déclarations', () => {
  it('les variables déclarées sont toutes valides, uniques et du bon type', () => {
    const registry = createRegistry(VARIABLE_DEFINITIONS);
    expect(registry.definitions.length).toBeGreaterThanOrEqual(3);
    expect(new Set(registry.definitions.map((d) => d.category)).size).toBeGreaterThanOrEqual(5);
  });

  it.each([
    ['identifiant sans catégorie', def({ id: 'exemple' })],
    ['identifiant en majuscules', def({ id: 'Systeme.Exemple' })],
    ['libellé vide', def({ label: ' ' })],
    ['description vide', def({ description: '' })],
    ['minimum supérieur au maximum', def({ min: 5, max: 1 })],
    ['bornes absentes', def({ min: null })],
    ['défaut hors bornes', def({ defaultValue: 11 })],
    ['défaut entier non entier', def({ type: 'entier', defaultValue: 2.5 })],
    ['pourcentage hors 0-100', def({ type: 'pourcentage', min: 0, max: 200, defaultValue: 5 })],
    ['booléen avec bornes', def({ type: 'booleen', defaultValue: true })],
    ['booléen avec défaut numérique', def({ type: 'booleen', min: null, max: null })],
  ])('refuse : %s', (_nom, d) => {
    expect(() => assertValidDefinition(d)).toThrow(RegistryError);
  });

  it('accepte un booléen et un pourcentage bien formés', () => {
    expect(() =>
      assertValidDefinition(def({ type: 'booleen', min: null, max: null, defaultValue: false })),
    ).not.toThrow();
    expect(() =>
      assertValidDefinition(def({ type: 'pourcentage', min: 0, max: 100, defaultValue: 50 })),
    ).not.toThrow();
  });

  it('refuse les identifiants en double', () => {
    expect(() => createRegistry([base, base])).toThrow(/double/);
  });
});

describe('validation des valeurs', () => {
  it('vérifie type, entier et bornes (inclusives)', () => {
    expect(checkValue(base, 0)).toBeNull();
    expect(checkValue(base, 10)).toBeNull();
    expect(checkValue(base, -0.1)).toMatch(/inférieur/);
    expect(checkValue(base, 10.1)).toMatch(/supérieur/);
    expect(checkValue(base, '5')).toMatch(/nombre/);
    expect(checkValue(base, Number.NaN)).toMatch(/nombre/);
    expect(checkValue(base, Number.POSITIVE_INFINITY)).toMatch(/nombre/);
    expect(checkValue(def({ type: 'entier' }), 2.5)).toMatch(/entier/);
    expect(checkValue(def({ type: 'booleen', min: null, max: null }), 1)).toMatch(/vrai ou faux/);
  });
});

describe('valeurs courantes', () => {
  it('distingue valeur courante et valeur par défaut, sans muter le registre', () => {
    const initial = createRegistry([base]);
    const modified = setValue(initial, base.id, 8);
    expect(getValue(modified, base.id)).toBe(8);
    expect(getValue(initial, base.id)).toBe(5);
    expect(isDefault(modified, base.id)).toBe(false);
    expect(modifiedIds(modified)).toEqual([base.id]);
    expect(getNumber(resetValue(modified, base.id), base.id)).toBe(5);
    expect(modifiedIds(resetValue(modified, base.id))).toEqual([]);
  });

  it('refuse une modification invalide ou une variable inconnue', () => {
    const registry = createRegistry([base]);
    expect(() => setValue(registry, base.id, 99)).toThrow(RegistryError);
    expect(() => setValue(registry, 'systeme.absente', 1)).toThrow(/inconnue/);
    expect(() => getValue(registry, 'systeme.absente')).toThrow(/inconnue/);
  });

  it('getNumber refuse un booléen', () => {
    const registry = createRegistry([
      def({ type: 'booleen', min: null, max: null, defaultValue: true }),
    ]);
    expect(() => getNumber(registry, base.id)).toThrow(/pas un nombre/);
  });
});

describe('sérialisation JSON', () => {
  it('fait un aller-retour fidèle', () => {
    const modified = setValue(createRegistry(VARIABLE_DEFINITIONS), 'systeme.port', 4000);
    const json = serializeValues(modified);
    const loaded = loadValues(createRegistry(VARIABLE_DEFINITIONS), json);
    expect(loaded.values).toEqual(modified.values);
  });

  it('remet à leur défaut les variables absentes du JSON', () => {
    const registry = setValue(createRegistry(VARIABLE_DEFINITIONS), 'systeme.port', 4000);
    const loaded = loadValues(registry, JSON.stringify({ version: 1, values: {} }));
    expect(getValue(loaded, 'systeme.port')).toBe(3000);
  });

  it.each([
    ['JSON illisible', '{pas du json'],
    ['pas un objet', '42'],
    ['mauvaise version', JSON.stringify({ version: 2, values: {} })],
    ['valeurs absentes', JSON.stringify({ version: 1 })],
    ['variable inconnue', JSON.stringify({ version: 1, values: { 'systeme.nope': 1 } })],
    ['valeur hors bornes', JSON.stringify({ version: 1, values: { 'systeme.port': 80 } })],
    ['type de valeur incorrect', JSON.stringify({ version: 1, values: { 'systeme.port': 'x' } })],
  ])('refuse : %s', (_nom, json) => {
    expect(() => loadValues(createRegistry(VARIABLE_DEFINITIONS), json)).toThrow(RegistryError);
  });
});
