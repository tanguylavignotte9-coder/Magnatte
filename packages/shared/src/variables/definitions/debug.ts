import type { VariableDefinition } from '../types.js';
import { variable as v } from './aide.js';

/** Variables de la catégorie Debug : trace des événements du serveur (menu « Debug », réservé à l'admin). */
export const VARIABLES_DEBUG: readonly VariableDefinition[] = [
  v(
    'Debug',
    'debug.niveau_trace',
    'Niveau de trace',
    'entier',
    '',
    0,
    2,
    1,
    '0 : désactivé (coût quasi nul) ; 1 : résumé (achats, départs, arrivées, ventes, fondations, faillites, importations, franchissements de seuils) ; 2 : détaillé (en plus, chaque décision avec son entonnoir). Le suivi ciblé passe en détaillé pour l’élément suivi seulement.',
  ),
  v(
    'Debug',
    'debug.tampon_taille',
    'Taille du tampon de trace',
    'entier',
    'événements',
    1000,
    1_000_000,
    50_000,
    'Nombre d’événements gardés en mémoire sur le serveur (tampon circulaire : les plus anciens sont écrasés). Rien n’est écrit sur disque.',
  ),
  v(
    'Debug',
    'debug.lot_diffusion',
    'Événements par envoi',
    'entier',
    'événements',
    10,
    5000,
    500,
    'Nombre maximal d’événements envoyés en une fois aux administrateurs abonnés (le reste est repris au tick suivant).',
  ),
  v(
    'Debug',
    'debug.page_historique',
    'Événements chargés à l’ouverture',
    'entier',
    'événements',
    10,
    20_000,
    2000,
    'Nombre d’événements récents envoyés à l’ouverture du menu Debug.',
  ),
];
