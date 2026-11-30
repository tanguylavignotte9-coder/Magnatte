import type { Confidentialite, LigneClassement, ReglagesCompte } from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { h } from '../dom.js';
import { euros } from './format.js';

const CHOIX: { valeur: Confidentialite; libelle: string }[] = [
  { valeur: 'joueur', libelle: 'Afficher mon nom de joueur' },
  { valeur: 'societe', libelle: 'Afficher le nom de ma société' },
  { valeur: 'anonyme', libelle: 'Rester anonyme' },
];

/** Classement par valeur nette, visible de tous, avec le réglage de confidentialité du compte. */
export function vueClassement(): HTMLElement {
  const zone = h('div', {}, h('p', { class: 'chargement' }, 'Calcul du classement…'));
  const charger = (): void => {
    void Promise.all([
      lire<LigneClassement[]>('/api/classement'),
      lire<ReglagesCompte>('/api/reglages'),
    ])
      .then(([lignes, reglages]) => {
        const choix = h(
          'select',
          { 'aria-label': 'Confidentialité' },
          ...CHOIX.map((c) =>
            h(
              'option',
              { value: c.valeur, selected: c.valeur === reglages.confidentialite },
              c.libelle,
            ),
          ),
        );
        choix.addEventListener('change', () => {
          void envoyer('/api/reglages', { confidentialite: choix.value }).then(charger);
        });
        zone.replaceChildren(
          h(
            'table',
            { class: 'tableau-fiche' },
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                h('th', {}, 'Rang'),
                h('th', {}, 'Nom'),
                h('th', { class: 'num' }, 'Valeur nette'),
              ),
            ),
            h(
              'tbody',
              {},
              ...lignes.map((l) =>
                h(
                  'tr',
                  { class: l.moi ? 'non-lu' : '' },
                  h('td', {}, l.rang),
                  h('td', {}, l.nom),
                  h('td', { class: 'num' }, euros(l.valeurNette)),
                ),
              ),
            ),
          ),
          h(
            'p',
            { class: 'aide' },
            'Valeur nette = trésorerie + véhicules (valeur de revente) + bâtiments (valeur comptable) + marchandises au prix local de leur ville.',
          ),
          h('label', { class: 'champ' }, h('span', {}, 'Mon nom dans le classement'), choix),
        );
      })
      .catch((e: unknown) => zone.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))));
  };
  charger();
  return h('section', { class: 'vue' }, h('h2', {}, 'Classement'), zone);
}
