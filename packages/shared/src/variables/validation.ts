import {
  CATEGORIES,
  VARIABLE_TYPES,
  type VariableDefinition,
  type VariableValue,
  RegistryError,
} from './types.js';

const ID_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

/** Retourne un message d'erreur en français, ou `null` si la valeur est valide. */
export function checkValue(def: VariableDefinition, value: unknown): string | null {
  if (def.type === 'booleen') {
    return typeof value === 'boolean' ? null : `« ${def.label} » doit être vrai ou faux.`;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return `« ${def.label} » doit être un nombre.`;
  }
  if (def.type === 'entier' && !Number.isInteger(value)) {
    return `« ${def.label} » doit être un nombre entier.`;
  }
  if (def.min !== null && value < def.min) {
    return `« ${def.label} » ne peut pas être inférieur à ${def.min}.`;
  }
  if (def.max !== null && value > def.max) {
    return `« ${def.label} » ne peut pas être supérieur à ${def.max}.`;
  }
  return null;
}

/** Valide une déclaration de variable. Lève RegistryError si elle est incohérente. */
export function assertValidDefinition(def: VariableDefinition): void {
  const fail = (message: string): never => {
    throw new RegistryError(`Variable « ${def.id} » invalide : ${message}`);
  };
  if (!ID_PATTERN.test(def.id)) fail('identifiant attendu de la forme « categorie.nom ».');
  if (def.label.trim() === '') fail('libellé vide.');
  if (def.description.trim() === '') fail('description vide.');
  if (!CATEGORIES.includes(def.category)) fail('catégorie inconnue.');
  if (!VARIABLE_TYPES.includes(def.type)) fail('type inconnu.');
  if (def.type === 'booleen') {
    if (def.min !== null || def.max !== null) fail('un booléen n’a pas de bornes.');
  } else {
    if (def.min === null || def.max === null) fail('bornes obligatoires pour un nombre.');
    if (def.min !== null && def.max !== null && def.min > def.max) fail('minimum > maximum.');
    if (def.type === 'pourcentage' && (def.min !== 0 || def.max !== 100)) {
      fail('un pourcentage est borné entre 0 et 100.');
    }
  }
  const error = checkValue(def, def.defaultValue);
  if (error !== null) fail(`valeur par défaut incorrecte (${error})`);
}

export function isVariableValue(value: unknown): value is VariableValue {
  return typeof value === 'boolean' || typeof value === 'number';
}
