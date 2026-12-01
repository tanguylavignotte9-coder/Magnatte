import type { LieuDetail, LieuResume } from '@magnatte/shared';
import { lire, messageErreur } from '../api.js';
import { h, nombre } from '../dom.js';
import type { Onglet } from './admin.js';

const TYPES: Record<string, string> = {
  megalopole: 'mégalopole',
  grande_ville: 'grande ville',
  ville: 'ville',
};

export const onglet: Onglet = (conteneur) => {
  const message = h('p', { class: 'aide', role: 'status' });
  const choix = h('select', { 'aria-label': 'Lieu' });
  const corps = h('tbody');
  const titre = h('h2', {}, 'Lieu');
  let courant: number | null = null;

  const charger = (): void => {
    if (courant === null) return;
    lire<LieuDetail>(`/api/admin/monde/${courant}`)
      .then((lieu) => {
        titre.textContent = `${lieu.nom} (${TYPES[lieu.type] ?? lieu.type.replace(/_/g, ' ')})${lieu.population !== null ? `, ${nombre(lieu.habitants)} habitants (départ ${nombre(lieu.population.initiale)}, ${lieu.population.tendance === 'croissance' ? 'en croissance' : lieu.population.tendance === 'declin' ? 'en déclin' : 'stable'})` : ''}`;
        corps.replaceChildren(
          ...lieu.marches.map((m) => {
            const ecart = m.prixBase > 0 ? (m.prix / m.prixBase - 1) * 100 : 0;
            return h(
              'tr',
              {},
              h('td', { 'data-label': 'Bien' }, m.nom),
              h('td', { 'data-label': 'Stock' }, nombre(Math.round(m.stock * 100) / 100)),
              h('td', { 'data-label': 'Prix' }, nombre(Math.round(m.prix * 100) / 100)),
              h('td', { 'data-label': 'Prix de base' }, nombre(m.prixBase)),
              h(
                'td',
                { 'data-label': 'Écart' },
                `${ecart > 0 ? '+' : ''}${nombre(Math.round(ecart))} %`,
              ),
            );
          }),
        );
        message.textContent = '';
      })
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };

  choix.addEventListener('change', () => {
    courant = Number(choix.value);
    charger();
  });

  conteneur.append(
    h(
      'p',
      { class: 'aide' },
      'Aperçu en lecture seule : stocks et prix par bien pour vérifier l’effet des variables.',
    ),
    h(
      'div',
      { class: 'outils' },
      choix,
      h('button', { type: 'button', onclick: charger }, 'Actualiser'),
    ),
    message,
    titre,
    h(
      'table',
      { class: 'tableau' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          ...['Bien', 'Stock', 'Prix', 'Prix de base', 'Écart'].map((t) => h('th', {}, t)),
        ),
      ),
      corps,
    ),
  );
  lire<LieuResume[]>('/api/admin/monde')
    .then((lieux) => {
      choix.replaceChildren(
        ...lieux.map((l) =>
          h('option', { value: l.id }, `${l.nom} (${TYPES[l.type] ?? l.type.replace(/_/g, ' ')})`),
        ),
      );
      courant = lieux[0]?.id ?? null;
      charger();
    })
    .catch((e: unknown) => {
      message.textContent = messageErreur(e);
    });
  return undefined;
};
