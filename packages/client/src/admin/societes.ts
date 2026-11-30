import type { SocieteAdmin } from '@magnatte/shared';
import { lire, messageErreur } from '../api.js';
import { euros } from '../jeu/format.js';
import { h } from '../dom.js';
import type { Onglet } from './admin.js';

/** Liste de contrôle des sociétés : trésorerie et valeur nette (pour vérifier l'effet des réglages). */
export const onglet: Onglet = (conteneur) => {
  const message = h('p', { class: 'aide', role: 'status' });
  const corps = h('tbody');
  const charger = (): void => {
    lire<SocieteAdmin[]>('/api/admin/societes')
      .then((liste) => {
        corps.replaceChildren(
          ...liste.map((x) =>
            h(
              'tr',
              {},
              h('td', { 'data-label': 'Société' }, x.nom),
              h('td', { 'data-label': 'Propriétaire' }, x.proprietaire),
              h('td', { 'data-label': 'Trésorerie' }, euros(x.tresorerie)),
              h('td', { 'data-label': 'Valeur nette' }, euros(x.valeurNette)),
              h('td', { 'data-label': 'Camions' }, x.nbVehicules),
            ),
          ),
        );
        message.textContent = liste.length === 0 ? 'Aucune société pour l’instant.' : '';
      })
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };
  conteneur.append(
    h(
      'p',
      { class: 'aide' },
      'Une société est créée avec chaque compte. Pour vous donner de l’argent, utilisez l’onglet « Société » du jeu avec un compte administrateur.',
    ),
    h('div', { class: 'outils' }, h('button', { type: 'button', onclick: charger }, 'Actualiser')),
    message,
    h(
      'table',
      { class: 'tableau' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          ...['Société', 'Propriétaire', 'Trésorerie', 'Valeur nette', 'Camions'].map((t) =>
            h('th', {}, t),
          ),
        ),
      ),
      corps,
    ),
  );
  charger();
  return undefined;
};
