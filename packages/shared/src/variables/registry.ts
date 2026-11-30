import { assertValidDefinition, checkValue, isVariableValue } from './validation.js';
import {
  RegistryError,
  type Registry,
  type VariableDefinition,
  type VariableValue,
  type VariableValues,
} from './types.js';

export const VALUES_FORMAT_VERSION = 1;

function findDefinition(registry: Registry, id: string): VariableDefinition {
  const def = registry.definitions.find((d) => d.id === id);
  if (def === undefined) throw new RegistryError(`Variable inconnue : « ${id} ».`);
  return def;
}

export function defaultValues(definitions: readonly VariableDefinition[]): VariableValues {
  return Object.fromEntries(definitions.map((d) => [d.id, d.defaultValue]));
}

/** Crée un registre à partir de déclarations ; toutes les valeurs partent à leur défaut. */
export function createRegistry(definitions: readonly VariableDefinition[]): Registry {
  const seen = new Set<string>();
  for (const def of definitions) {
    assertValidDefinition(def);
    if (seen.has(def.id)) throw new RegistryError(`Identifiant en double : « ${def.id} ».`);
    seen.add(def.id);
  }
  return { definitions, values: defaultValues(definitions) };
}

export function getValue(registry: Registry, id: string): VariableValue {
  findDefinition(registry, id);
  return registry.values[id] as VariableValue;
}

/** Lecture typée pour les nombres. */
export function getNumber(registry: Registry, id: string): number {
  const value = getValue(registry, id);
  if (typeof value !== 'number') throw new RegistryError(`« ${id} » n’est pas un nombre.`);
  return value;
}

/** Retourne un nouveau registre avec la valeur modifiée, après validation. */
export function setValue(registry: Registry, id: string, value: unknown): Registry {
  const def = findDefinition(registry, id);
  const error = checkValue(def, value);
  if (error !== null) throw new RegistryError(error);
  return { ...registry, values: { ...registry.values, [id]: value as VariableValue } };
}

export function resetValue(registry: Registry, id: string): Registry {
  const def = findDefinition(registry, id);
  return setValue(registry, id, def.defaultValue);
}

/** Remplace toutes les valeurs ; les variables absentes reviennent à leur défaut. */
export function withValues(registry: Registry, values: Record<string, unknown>): Registry {
  let next: Registry = { ...registry, values: defaultValues(registry.definitions) };
  for (const [id, value] of Object.entries(values)) next = setValue(next, id, value);
  return next;
}

/**
 * Comme `withValues`, mais une variable inconnue (disparue du registre depuis l'écriture du preset) est
 * ignorée au lieu de faire échouer le chargement ; la liste des identifiants ignorés est rendue pour être
 * signalée. Une valeur hors bornes d'une variable connue reste refusée.
 */
export function withValuesTolerant(
  registry: Registry,
  values: Record<string, unknown>,
): { registre: Registry; ignorees: string[] } {
  const connues = new Set(registry.definitions.map((d) => d.id));
  const retenues: Record<string, unknown> = {};
  const ignorees: string[] = [];
  for (const [id, valeur] of Object.entries(values)) {
    if (connues.has(id)) retenues[id] = valeur;
    else ignorees.push(id);
  }
  return { registre: withValues(registry, retenues), ignorees };
}

export function isDefault(registry: Registry, id: string): boolean {
  return getValue(registry, id) === findDefinition(registry, id).defaultValue;
}

/** Identifiants dont la valeur courante diffère du défaut. */
export function modifiedIds(registry: Registry): string[] {
  return registry.definitions.filter((d) => !isDefault(registry, d.id)).map((d) => d.id);
}

export function serializeValues(registry: Registry): string {
  return JSON.stringify({ version: VALUES_FORMAT_VERSION, values: registry.values }, null, 2);
}

/** Lit une valeur objet `{ [id]: valeur }` issue de JSON non fiable. */
export function parseValuesObject(raw: unknown, context: string): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new RegistryError(`${context} : objet de valeurs attendu.`);
  }
  const values: Record<string, unknown> = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!isVariableValue(value)) {
      throw new RegistryError(`${context} : valeur invalide pour « ${id} ».`);
    }
    values[id] = value;
  }
  return values;
}

export function parseJson(json: string, context: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    throw new RegistryError(`${context} : JSON illisible.`);
  }
}

/** Charge des valeurs sérialisées dans un registre. Toute valeur hors bornes est refusée. */
export function loadValues(registry: Registry, json: string): Registry {
  const data = parseJson(json, 'Valeurs');
  if (typeof data !== 'object' || data === null) {
    throw new RegistryError('Valeurs : objet attendu.');
  }
  const { version, values } = data as { version?: unknown; values?: unknown };
  if (version !== VALUES_FORMAT_VERSION) {
    throw new RegistryError(`Valeurs : version ${String(version)} non prise en charge.`);
  }
  return withValues(registry, parseValuesObject(values, 'Valeurs'));
}
