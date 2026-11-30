import type { VariableDefinition } from './types.js';

/**
 * Déclarations des variables du jeu : seule source de vérité.
 * Pour l'instant, quelques variables d'exemple de la catégorie Système.
 */
export const VARIABLE_DEFINITIONS: readonly VariableDefinition[] = [
  {
    id: 'systeme.duree_tick',
    label: 'Durée d’un tick',
    category: 'Système',
    type: 'duree',
    unit: 's',
    min: 1,
    max: 3600,
    defaultValue: 60,
    description: 'Temps réel entre deux ticks de simulation (1 tick par minute par défaut).',
    restartRequired: true,
  },
  {
    id: 'systeme.frequence_sauvegarde',
    label: 'Fréquence des sauvegardes',
    category: 'Système',
    type: 'duree',
    unit: 'min',
    min: 1,
    max: 1440,
    defaultValue: 60,
    description: 'Temps entre deux sauvegardes automatiques de l’état du monde.',
    restartRequired: false,
  },
  {
    id: 'systeme.port',
    label: 'Port du serveur',
    category: 'Système',
    type: 'entier',
    unit: '',
    min: 1024,
    max: 65535,
    defaultValue: 3000,
    description: 'Port d’écoute du serveur de jeu (la variable d’environnement PORT l’emporte).',
    restartRequired: true,
  },
  {
    id: 'systeme.intervalle_heure',
    label: 'Intervalle d’envoi de l’heure',
    category: 'Système',
    type: 'duree',
    unit: 's',
    min: 1,
    max: 60,
    defaultValue: 1,
    description: 'Délai entre deux envois de l’heure de Paris aux clients connectés.',
    restartRequired: false,
  },
];
