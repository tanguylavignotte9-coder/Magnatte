import type { VariableDefinition } from '../types.js';
import { variable as v } from './aide.js';

export const VARIABLES_POPULATION: readonly VariableDefinition[] = [
  v(
    'Population',
    'population.habitants_megalopole',
    'Population de la mégalopole',
    'nombre',
    'milliers',
    100,
    50000,
    4000,
    'Nombre d’habitants (en milliers) d’une mégalopole, avant variation propre à chaque ville.',
  ),
  v(
    'Population',
    'population.habitants_grande_ville',
    'Population d’une grande ville',
    'nombre',
    'milliers',
    50,
    20000,
    900,
    'Nombre d’habitants (en milliers) d’une grande ville, avant variation propre à chaque ville.',
  ),
  v(
    'Population',
    'population.habitants_ville',
    'Population d’une ville',
    'nombre',
    'milliers',
    10,
    5000,
    250,
    'Nombre d’habitants (en milliers) d’une ville, avant variation propre à chaque ville.',
  ),
];
