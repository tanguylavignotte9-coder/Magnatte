import { VALUES_FORMAT_VERSION, parseJson, parseValuesObject, withValues } from './registry.js';
import { RegistryError, type Registry, type VariableValues } from './types.js';

/** Un preset est un jeu de valeurs nommé, stocké en JSON. */
export interface Preset {
  version: number;
  name: string;
  values: VariableValues;
}

const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _'’-]{0,59}$/u;

export function assertValidPresetName(name: string): void {
  if (!NAME_PATTERN.test(name)) {
    throw new RegistryError(
      'Nom de preset invalide : 1 à 60 caractères (lettres, chiffres, espaces, tirets).',
    );
  }
}

/** Enregistre l'état courant sous un nom. */
export function createPreset(registry: Registry, name: string): Preset {
  assertValidPresetName(name);
  return { version: VALUES_FORMAT_VERSION, name, values: { ...registry.values } };
}

/** Applique un preset ; il est validé contre les déclarations (variable inconnue ou hors bornes refusée). */
export function applyPreset(registry: Registry, preset: Preset): Registry {
  return withValues(registry, preset.values);
}

export function duplicatePreset(preset: Preset, newName: string): Preset {
  assertValidPresetName(newName);
  return { ...preset, name: newName, values: { ...preset.values } };
}

export function serializePreset(preset: Preset): string {
  return JSON.stringify(preset, null, 2);
}

export function parsePreset(json: string): Preset {
  const data = parseJson(json, 'Preset');
  if (typeof data !== 'object' || data === null) {
    throw new RegistryError('Preset : objet attendu.');
  }
  const { version, name, values } = data as Record<string, unknown>;
  if (version !== VALUES_FORMAT_VERSION) {
    throw new RegistryError(`Preset : version ${String(version)} non prise en charge.`);
  }
  if (typeof name !== 'string') throw new RegistryError('Preset : nom manquant.');
  assertValidPresetName(name);
  return {
    version: VALUES_FORMAT_VERSION,
    name,
    values: parseValuesObject(values, 'Preset') as VariableValues,
  };
}
