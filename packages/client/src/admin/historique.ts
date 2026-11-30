import type { HistoriqueEntree } from '@magnatte/shared';
import { lire, messageErreur } from '../api.js';
import { date, h, valeurTexte } from '../dom.js';
import type { Onglet } from './admin.js';

export const onglet: Onglet = (conteneur) => {
  const corps = h('tbody');
  const message = h('p', { class: 'aide', role: 'status' });
  const plus = h('button', { type: 'button' }, 'Charger plus');
  let dernierId: number | undefined;
  const variable = h('input', {
    type: 'search',
    placeholder: 'Variable (ex. prix_base)',
    'aria-label': 'Filtrer par variable',
  });
  const auteur = h('input', {
    type: 'search',
    placeholder: 'Auteur',
    'aria-label': 'Filtrer par auteur',
  });

  const charger = (suite: boolean): void => {
    const q = new URLSearchParams({
      limite: '50',
      variable: variable.value.trim(),
      auteur: auteur.value.trim(),
    });
    if (suite && dernierId !== undefined) q.set('avant', String(dernierId));
    lire<HistoriqueEntree[]>(`/api/admin/historique?${q.toString()}`)
      .then((entrees) => {
        if (!suite) corps.replaceChildren();
        for (const e of entrees) {
          corps.append(
            h(
              'tr',
              {},
              h('td', { 'data-label': 'Quand' }, date(e.quand)),
              h('td', { 'data-label': 'Auteur' }, e.auteur),
              h('td', { 'data-label': 'Variable' }, e.libelle, h('br'), h('code', {}, e.variable)),
              h('td', { 'data-label': 'Ancienne' }, valeurTexte(e.ancienne)),
              h('td', { 'data-label': 'Nouvelle' }, valeurTexte(e.nouvelle)),
              h('td', { 'data-label': 'Origine' }, e.origine),
            ),
          );
          dernierId = e.id;
        }
        message.textContent =
          corps.childElementCount === 0 ? 'Aucune modification enregistrée.' : '';
        plus.hidden = entrees.length < 50;
      })
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };
  variable.addEventListener('input', () => charger(false));
  auteur.addEventListener('input', () => charger(false));
  plus.addEventListener('click', () => charger(true));
  conteneur.append(
    h('div', { class: 'outils' }, variable, auteur),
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
          ...['Quand', 'Auteur', 'Variable', 'Ancienne', 'Nouvelle', 'Origine'].map((t) =>
            h('th', {}, t),
          ),
        ),
      ),
      corps,
    ),
    plus,
  );
  charger(false);
  return undefined;
};
