import { CONFIRMATION_NOUVELLE_PARTIE, type EtatServeur } from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { date, h, nombre, octets } from '../dom.js';
import type { Onglet } from './admin.js';

export const onglet: Onglet = (conteneur) => {
  const etat = h('dl', { class: 'etat' });
  const message = h('p', { class: 'aide', role: 'status' });

  const afficher = (e: EtatServeur): void => {
    const lignes: [string, string][] = [
      ['Tick courant', nombre(e.tick)],
      ['Jour de jeu', nombre(e.jour)],
      ['Heure de jeu (Paris)', `${e.dateJeu} ${e.heureJeu}`],
      ['Graine du monde', String(e.graine)],
      [
        'Dernier snapshot',
        e.dernierSnapshot === null
          ? 'aucun'
          : `${date(e.dernierSnapshot.creeLe)} (tick ${nombre(e.dernierSnapshot.tick)}, ${octets(e.dernierSnapshot.taille)})`,
      ],
      ['Snapshots conservés', String(e.nbSnapshots)],
      ['Dernière copie de la base', e.derniereCopie === null ? 'aucune' : date(e.derniereCopie)],
      ['Taille de la base', octets(e.tailleBase)],
      ['Durée moyenne d’un tick', `${nombre(e.dureeMoyenneTickMs)} ms`],
      ['Ticks en erreur (sautés)', String(e.erreursTick)],
      ['Joueurs connectés', String(e.joueursConnectes)],
      ['Serveur démarré le', date(e.demarreLe)],
    ];
    etat.replaceChildren(...lignes.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  };

  const recharger = (): void => {
    lire<EtatServeur>('/api/admin/etat')
      .then(afficher)
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };

  const action = (
    chemin: string,
    corps: Record<string, unknown>,
    ok: (r: never) => string,
  ): void => {
    message.textContent = '';
    envoyer<never>(chemin, corps)
      .then((r) => {
        message.textContent = ok(r);
        recharger();
      })
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };

  const confirmation = h('input', {
    placeholder: CONFIRMATION_NOUVELLE_PARTIE,
    'aria-label': 'Confirmation',
    autocomplete: 'off',
  });
  const graine = h('input', {
    type: 'number',
    min: 1,
    placeholder: 'Graine (facultatif)',
    'aria-label': 'Graine de la nouvelle partie',
  });

  conteneur.append(
    h('h2', {}, 'État du serveur'),
    etat,
    message,
    h('h2', {}, 'Actions'),
    h(
      'div',
      { class: 'outils' },
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            action('/api/admin/snapshot', {}, () => 'Snapshot écrit.');
          },
        },
        'Forcer un snapshot',
      ),
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            action(
              '/api/admin/sauvegarde',
              {},
              (r: { nom: string }) => `Copie « ${r.nom} » créée dans data/sauvegardes.`,
            );
          },
        },
        'Créer une sauvegarde',
      ),
      h(
        'a',
        { class: 'bouton', href: '/api/admin/sauvegarde', download: '' },
        'Télécharger une sauvegarde',
      ),
    ),
    h(
      'details',
      { class: 'repliable danger' },
      h('summary', {}, 'Nouvelle partie'),
      h(
        'p',
        { class: 'aide' },
        'Détruit le monde actuel (une copie de la base est faite avant) et en crée un nouveau, avec les valeurs actuelles de toutes les variables, « redémarrage requis » comprises. Pour confirmer, saisissez ',
        h('strong', {}, CONFIRMATION_NOUVELLE_PARTIE),
        '.',
      ),
      h(
        'div',
        { class: 'outils' },
        confirmation,
        graine,
        h(
          'button',
          {
            type: 'button',
            class: 'danger',
            onclick: () => {
              action(
                '/api/admin/nouvelle-partie',
                {
                  confirmation: confirmation.value,
                  graine: graine.value === '' ? undefined : Number(graine.value),
                },
                () => 'Nouvelle partie démarrée.',
              );
              confirmation.value = '';
            },
          },
          'Démarrer une nouvelle partie',
        ),
      ),
    ),
  );
  recharger();
  const minuteur = window.setInterval(recharger, 10_000);
  return () => {
    window.clearInterval(minuteur);
  };
};
