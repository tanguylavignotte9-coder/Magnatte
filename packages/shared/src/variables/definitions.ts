import type { VariableDefinition } from './types.js';
import { VARIABLES_BIENS } from './definitions/biens.js';
import { VARIABLES_DEBUG } from './definitions/debug.js';
import { VARIABLES_ECONOMIE } from './definitions/economie.js';
import {
  VARIABLES_BATIMENTS,
  VARIABLES_CHOCS,
  VARIABLES_ENTREPRISE,
  VARIABLES_VEHICULES,
} from './definitions/joueurs.js';
import { VARIABLES_ENTREPRISES } from './definitions/entreprises.js';
import { VARIABLES_MONDE } from './definitions/monde.js';
import { VARIABLES_POPULATION } from './definitions/population.js';
import { VARIABLES_MODELE } from './definitions/modele.js';
import { VARIABLES_PRODUCTION } from './definitions/production.js';
import { VARIABLES_SOCIETES } from './definitions/societes.js';
import { VARIABLES_SYSTEME } from './definitions/systeme.js';
import { VARIABLES_TRANSPORT } from './definitions/transport.js';

/** Toutes les variables du jeu : seule source de vérité (déclarées une seule fois). */
export const VARIABLE_DEFINITIONS: readonly VariableDefinition[] = [
  ...VARIABLES_SYSTEME,
  ...VARIABLES_MONDE,
  ...VARIABLES_ECONOMIE,
  ...VARIABLES_POPULATION,
  ...VARIABLES_PRODUCTION,
  ...VARIABLES_TRANSPORT,
  ...VARIABLES_SOCIETES,
  ...VARIABLES_ENTREPRISES,
  ...VARIABLES_VEHICULES,
  ...VARIABLES_ENTREPRISE,
  ...VARIABLES_BATIMENTS,
  ...VARIABLES_CHOCS,
  ...VARIABLES_BIENS,
  ...VARIABLES_DEBUG,
  ...VARIABLES_MODELE,
];
