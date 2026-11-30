import { describe, expect, it } from 'vitest';
import {
  RegistryError,
  VARIABLE_DEFINITIONS,
  applyPreset,
  comparerValeurs,
  createPreset,
  createRegistry,
  duplicatePreset,
  getValue,
  parsePreset,
  serializePreset,
  setValue,
} from '../index.js';

const fresh = () => createRegistry(VARIABLE_DEFINITIONS);

describe('presets', () => {
  it('enregistre l’état courant puis le recharge', () => {
    const tuned = setValue(fresh(), 'systeme.frequence_sauvegarde', 15);
    const preset = createPreset(tuned, 'Économie calme');
    const restored = applyPreset(fresh(), parsePreset(serializePreset(preset)));
    expect(getValue(restored, 'systeme.frequence_sauvegarde')).toBe(15);
    expect(restored.values).toEqual(tuned.values);
  });

  it('le preset est une copie : modifier le registre ensuite ne le change pas', () => {
    const registry = fresh();
    const preset = createPreset(registry, 'Copie');
    setValue(registry, 'systeme.port', 5000);
    expect(preset.values['systeme.port']).toBe(3000);
  });

  it('duplique sous un nouveau nom sans lier les valeurs', () => {
    const preset = createPreset(fresh(), 'Original');
    const copy = duplicatePreset(preset, 'Copie');
    expect(copy.name).toBe('Copie');
    expect(copy.values).toEqual(preset.values);
    expect(copy.values).not.toBe(preset.values);
  });

  it.each(['', ' début', 'a/b', '../x', 'x'.repeat(61), 'a\nb'])('refuse le nom %j', (name) => {
    expect(() => createPreset(fresh(), name)).toThrow(RegistryError);
    expect(() => duplicatePreset(createPreset(fresh(), 'Ok'), name)).toThrow(RegistryError);
  });

  it('refuse d’appliquer un preset hors bornes ou avec variable inconnue', () => {
    const preset = createPreset(fresh(), 'Test');
    expect(() => applyPreset(fresh(), { ...preset, values: { 'systeme.port': 1 } })).toThrow(
      RegistryError,
    );
    expect(() => applyPreset(fresh(), { ...preset, values: { 'systeme.nope': 1 } })).toThrow(
      /inconnue/,
    );
  });

  it.each([
    ['JSON illisible', '{'],
    ['pas un objet', 'null'],
    ['version inconnue', JSON.stringify({ version: 9, name: 'X', values: {} })],
    ['nom manquant', JSON.stringify({ version: 1, values: {} })],
    ['nom invalide', JSON.stringify({ version: 1, name: '../x', values: {} })],
    ['valeurs non objet', JSON.stringify({ version: 1, name: 'X', values: [1] })],
    ['valeur non primitive', JSON.stringify({ version: 1, name: 'X', values: { a: 'b' } })],
  ])('refuse de lire : %s', (_nom, json) => {
    expect(() => parsePreset(json)).toThrow(RegistryError);
  });
});

describe('comparerValeurs', () => {
  it('liste les différences en tenant compte des défauts', () => {
    const registry = createRegistry(VARIABLE_DEFINITIONS);
    const a = { 'economie.prix_max': 9 };
    const b = { ...registry.values };
    const diffs = comparerValeurs(VARIABLE_DEFINITIONS, a, b);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ id: 'economie.prix_max', a: 9 });
    expect(comparerValeurs(VARIABLE_DEFINITIONS, {}, b)).toEqual([]);
  });
});
