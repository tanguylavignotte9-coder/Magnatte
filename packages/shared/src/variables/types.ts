/** Catégories de variables, dans l'ordre d'affichage de la page admin. */
export const CATEGORIES = [
  'Économie',
  'Population',
  'Production',
  'Transport',
  'Ordres',
  'Sociétés',
  'Entreprises',
  'Système',
  'Debug',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Types de valeur. `entier`, `pourcentage`, `duree` et `montant` sont des nombres contraints. */
export const VARIABLE_TYPES = [
  'nombre',
  'entier',
  'pourcentage',
  'duree',
  'montant',
  'booleen',
] as const;
export type VariableType = (typeof VARIABLE_TYPES)[number];

export type VariableValue = number | boolean;

/** Déclaration d'une variable : écrite une seule fois, sérialisable en JSON. */
export interface VariableDefinition {
  id: string;
  label: string;
  category: Category;
  type: VariableType;
  /** Unité affichée (« s », « min », « € »…). Chaîne vide si sans unité. */
  unit: string;
  /** Bornes incluses. `null` pour un booléen. */
  min: number | null;
  max: number | null;
  defaultValue: VariableValue;
  description: string;
  /** Si vrai, un changement à chaud casserait la simulation : effet au redémarrage seulement. */
  restartRequired: boolean;
}

/** Valeurs courantes, par identifiant. Données pures, sérialisables. */
export type VariableValues = Record<string, VariableValue>;

/** Le registre : définitions (fixes) et valeurs courantes (modifiables, distinctes des défauts). */
export interface Registry {
  readonly definitions: readonly VariableDefinition[];
  readonly values: Readonly<VariableValues>;
}

export class RegistryError extends Error {
  override name = 'RegistryError';
}
