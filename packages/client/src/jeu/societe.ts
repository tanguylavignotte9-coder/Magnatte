import type { CompteInfo, SessionInfo } from '@magnatte/shared';
import { envoyer } from '../api.js';
import { formulaireMotDePasse, type RappelsAccueil } from '../accueil.js';
import { h } from '../dom.js';
import type { Jeu } from './etat.js';
import { dateHeure, euros } from './format.js';
import { notifier } from './notifications.js';

let motDePasseOuvert = false;

function formulaireCompte(): HTMLElement {
  const f = formulaireMotDePasse() as HTMLDetailsElement;
  f.open = motDePasseOuvert;
  f.addEventListener('toggle', () => {
    motDePasseOuvert = f.open;
  });
  return f;
}

function donAdmin(jeu: Jeu, societe: number): HTMLElement {
  const montant = h('input', {
    type: 'number',
    min: 1,
    step: 1,
    value: 100000,
    inputmode: 'numeric',
    'aria-label': 'Montant à ajouter',
  });
  return h(
    'div',
    { class: 'bloc' },
    h('strong', {}, 'Administration : se donner de l’argent'),
    h('p', { class: 'aide' }, 'Pour équilibrer le jeu. L’action est inscrite dans le journal.'),
    h(
      'div',
      { class: 'quantite' },
      montant,
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            void jeu
              .agir({ action: 'donner_argent', societe, montant: Number(montant.value) })
              .then((r) => {
                notifier(r.ok ? r.message : r.erreur, !r.ok);
              });
          },
        },
        'Ajouter',
      ),
    ),
  );
}

export function vueSociete(jeu: Jeu, compte: CompteInfo, rappels: RappelsAccueil): HTMLElement {
  const societes = jeu.etat.joueur?.societes ?? [];
  const tickMaintenant = jeu.etat.joueur?.tick ?? 0;
  const instant = jeu.etat.joueur?.instantMs ?? Date.now();
  return h(
    'section',
    { class: 'vue' },
    ...societes.flatMap((s) => [
      h('h2', {}, s.nom),
      h(
        'div',
        { class: 'chiffres' },
        h(
          'div',
          {},
          h('span', { class: 'aide' }, 'Trésorerie'),
          h('strong', { class: 'grand' }, euros(s.tresorerie)),
        ),
        h(
          'div',
          {},
          h('span', { class: 'aide' }, 'Valeur nette'),
          h('strong', { class: 'grand' }, euros(s.valeurNette)),
        ),
        h(
          'div',
          {},
          h('span', { class: 'aide' }, 'Camions'),
          h('strong', { class: 'grand' }, s.vehicules.length),
        ),
      ),
      h(
        'p',
        { class: 'aide' },
        'Valeur nette = trésorerie + camions achetés (à leur valeur de revente) + cargaisons au prix local.',
      ),
      h('h3', {}, 'Dernières transactions'),
      s.historique.length === 0
        ? h('p', { class: 'aide' }, 'Aucune transaction.')
        : h(
            'ul',
            { class: 'transactions' },
            ...[...s.historique]
              .reverse()
              .map((t) =>
                h(
                  'li',
                  {},
                  h(
                    'span',
                    { class: 'aide' },
                    dateHeure(instant - (tickMaintenant - t.tick) * 60_000),
                  ),
                  h('span', {}, t.libelle),
                  h(
                    'strong',
                    { class: t.montant > 0 ? 'gain' : t.montant < 0 ? 'perte' : '' },
                    t.montant === 0
                      ? '—'
                      : `${t.montant > 0 ? '+' : '−'}${euros(Math.abs(t.montant))}`,
                  ),
                ),
              ),
          ),
      compte.role === 'admin' ? donAdmin(jeu, s.id) : null,
    ]),
    h(
      'div',
      { class: 'bloc' },
      h('strong', {}, `Compte : ${compte.nom}`),
      h(
        'div',
        { class: 'actions gauche' },
        compte.role === 'admin'
          ? h('a', { class: 'bouton', href: '#/admin' }, 'Administration')
          : null,
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              void envoyer<SessionInfo>('/api/deconnexion').then(rappels.surSession);
            },
          },
          'Se déconnecter',
        ),
      ),
      formulaireCompte(),
    ),
  );
}
