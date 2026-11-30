import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  RegistryError,
  assertValidPresetName,
  duplicatePreset,
  parsePreset,
  serializePreset,
  type Preset,
} from '@magnatte/shared';

/** Stockage des presets : un fichier JSON par preset, nommé d'après le preset. */
const fileFor = (dir: string, name: string): string => {
  assertValidPresetName(name);
  return join(dir, `${name}.json`);
};

export async function savePreset(dir: string, preset: Preset): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(fileFor(dir, preset.name), serializePreset(preset), 'utf8');
}

export async function loadPreset(dir: string, name: string): Promise<Preset> {
  const file = fileFor(dir, name);
  let json: string;
  try {
    json = await readFile(file, 'utf8');
  } catch {
    throw new RegistryError(`Preset introuvable : « ${name} ».`);
  }
  return parsePreset(json);
}

export async function duplicatePresetFile(
  dir: string,
  name: string,
  newName: string,
): Promise<Preset> {
  const copy = duplicatePreset(await loadPreset(dir, name), newName);
  await savePreset(dir, copy);
  return copy;
}

export async function listPresets(dir: string): Promise<string[]> {
  try {
    const files = await readdir(dir);
    return files
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -'.json'.length))
      .sort((a, b) => a.localeCompare(b, 'fr'));
  } catch {
    return [];
  }
}
