import { BIENS, type ReponseNotifications } from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from './etat.js';
import { dateHeure } from './format.js';
import { notifier } from './notifications.js';

/** Historique des notifications du compte et alertes de prix. */
export function vueNotifications(jeu: Jeu): HTMLElement {
  const zone = h('div', {}, h('p', { class: 'chargement' }, 'Lecture des messages du réseau…'));
  const monde = jeu.etat.monde;
  const charger = (): void => {
    lire<ReponseNotifications>('/api/notifications')
      .then((r) => {
        const bien = h(
          'select',
          { 'aria-label': 'Bien' },
          ...BIENS.map((b, i) => h('option', { value: i }, b.nom)),
        );
        const lieu = h(
          'select',
          { 'aria-label': 'Ville' },
          ...(monde?.lieux ?? []).map((l) => h('option', { value: l.id }, l.nom)),
        );
        const sens = h(
          'select',
          { 'aria-label': 'Sens' },
          h('option', { value: 'haut' }, 'dépasse'),
          h('option', { value: 'bas' }, 'passe sous'),
        );
        const seuil = h('input', {
          type: 'number',
          min: 0,
          step: 'any',
          placeholder: 'Seuil en €',
          'aria-label': 'Seuil en euros',
        });
        const appel = (chemin: string, corps: Record<string, unknown>): void => {
          void envoyer(chemin, corps)
            .then(charger)
            .catch((e: unknown) => notifier(messageErreur(e), true));
        };
        zone.replaceChildren(
          h(
            'div',
            { class: 'actions gauche' },
            h(
              'button',
              {
                type: 'button',
                onclick: () =>
                  void envoyer('/api/notifications/lues').then(() => {
                    jeu.etat.nonLues = 0;
                    jeu.notifier();
                    charger();
                  }),
              },
              'Tout marquer comme lu',
            ),
          ),
          r.notifications.length === 0
            ? h('p', { class: 'aide' }, 'Aucun message pour le moment : le réseau est calme.')
            : h(
                'ul',
                { class: 'transactions' },
                ...r.notifications.map((n) =>
                  h(
                    'li',
                    { class: n.lu ? '' : 'non-lu' },
                    h('span', { class: 'aide' }, dateHeure(n.quand)),
                    h('span', {}, n.message),
                  ),
                ),
              ),
          h('h3', {}, 'Alertes de prix'),
          h(
            'p',
            { class: 'aide' },
            `Une alerte se déclenche une fois, puis se réarme à la demande (${r.alertes.length} sur ${r.alertesMax} au plus).`,
          ),
          ...r.alertes.map((a) =>
            h(
              'div',
              { class: 'actions gauche' },
              h(
                'span',
                {},
                `${BIENS[a.bien]?.nom ?? ''} à ${monde?.lieux[a.lieu]?.nom ?? ''} ${a.sens === 'haut' ? 'dépasse' : 'passe sous'} ${a.seuil} € — ${a.armee ? 'active' : 'déclenchée'}`,
              ),
              a.armee
                ? null
                : h(
                    'button',
                    { type: 'button', onclick: () => appel('/api/alertes/rearmer', { id: a.id }) },
                    'Réarmer',
                  ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'danger',
                  onclick: () => appel('/api/alertes/supprimer', { id: a.id }),
                },
                'Supprimer',
              ),
            ),
          ),
          h(
            'div',
            { class: 'quantite' },
            bien,
            lieu,
            sens,
            seuil,
            h(
              'button',
              {
                type: 'button',
                onclick: () =>
                  appel('/api/alertes', {
                    bien: Number(bien.value),
                    lieu: Number(lieu.value),
                    sens: sens.value,
                    seuil: Number(seuil.value),
                  }),
              },
              'Créer l’alerte',
            ),
          ),
        );
      })
      .catch((e: unknown) => zone.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))));
  };
  charger();
  return h('section', { class: 'vue' }, h('h2', {}, 'Messages et alertes'), zone);
}
