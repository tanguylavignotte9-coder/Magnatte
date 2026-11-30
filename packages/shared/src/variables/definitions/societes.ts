import type { VariableDefinition } from '../types.js';
import { variable as v } from './aide.js';

export const VARIABLES_SOCIETES: readonly VariableDefinition[] = [
  v(
    'Sociétés',
    'societes.capital_depart',
    'Capital de départ',
    'montant',
    '€',
    0,
    1000000000,
    20000,
    'Trésorerie de la première société, offerte à chaque nouveau joueur.',
  ),
  v(
    'Sociétés',
    'societes.historique_max',
    'Transactions conservées',
    'entier',
    'lignes',
    5,
    500,
    30,
    'Nombre de dernières transactions gardées dans l’historique de chaque société.',
  ),
];
