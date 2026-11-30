import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VARIABLE_DEFINITIONS, createPreset, createRegistry, setValue } from '@magnatte/shared';
import { duplicatePresetFile, listPresets, loadPreset, savePreset } from './presets-files.js';

let dir: string;
beforeEach(async () => {
  dir = join(await mkdtemp(join(tmpdir(), 'magnatte-presets-')), 'presets');
});
afterEach(async () => {
  await rm(join(dir, '..'), { recursive: true, force: true });
});

describe('presets en fichiers JSON', () => {
  it('enregistre, liste, charge et duplique', async () => {
    expect(await listPresets(dir)).toEqual([]);
    const registry = setValue(createRegistry(VARIABLE_DEFINITIONS), 'systeme.port', 4100);
    await savePreset(dir, createPreset(registry, 'Économie tendue'));
    const copy = await duplicatePresetFile(dir, 'Économie tendue', 'Variante');
    expect(copy.values['systeme.port']).toBe(4100);
    expect(await listPresets(dir)).toEqual(['Économie tendue', 'Variante']);
    expect((await loadPreset(dir, 'Variante')).values).toEqual(registry.values);
  });

  it('refuse un preset introuvable ou un nom dangereux', async () => {
    await expect(loadPreset(dir, 'Absent')).rejects.toThrow(/introuvable/);
    await expect(loadPreset(dir, '../etc')).rejects.toThrow(/invalide/);
  });
});
