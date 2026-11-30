import type { Category, VariableDefinition, VariableType } from '../types.js';

/** Raccourci de déclaration : une variable = une ligne lisible. */
export function variable(
  categorie: Category,
  id: string,
  libelle: string,
  type: VariableType,
  unite: string,
  min: number,
  max: number,
  defaut: number,
  description: string,
  redemarrage = false,
): VariableDefinition {
  return {
    id,
    label: libelle,
    category: categorie,
    type,
    unit: unite,
    min,
    max,
    defaultValue: defaut,
    description,
    restartRequired: redemarrage,
  };
}
