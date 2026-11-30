import type { CompteInfo, SessionInfo } from '@magnatte/shared';
import { envoyer } from '../api.js';
import { formulaireMotDePasse, type RappelsAccueil } from '../accueil.js';
import { h } from '../dom.js';
import type { Jeu } from './etat.js';
import { dateHeure, euros } from './format.js';
import { notifier } from './notifications.js';
import { selecteurSociete } from './vehicules.js';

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

function gestionSocietes(jeu: Jeu, active: number): HTMLElement {
  const regles = jeu.etat.regles;
  const societes = jeu.etat.joueur?.societes ?? [];
  const nom = h('input', {
    type: 'text',
    maxlength: 40,
    placeholder: 'Nom de la nouvelle société',
    'aria-label': 'Nom de la nouvelle société',
  });
  const autres = societes.filter((x) => x.id !== active);
  const vers = h(
    'select',
    { 'aria-label': 'Société destinataire' },
    ...autres.map((x) => h('option', { value: x.id }, x.nom)),
  );
  const montant = h('input', {
    type: 'number',
    min: 1,
    step: 1,
    placeholder: 'Montant',
    inputmode: 'numeric',
    'aria-label': 'Montant à virer',
  });
  const alerter = (r: { ok: boolean; message?: string; erreur?: string }): void =>
    notifier(r.ok ? (r.message ?? '') : (r.erreur ?? ''), !r.ok);
  return h(
    'div',
    { class: 'bloc' },
    h('strong', {}, 'Sociétés'),
    h(
      'p',
      { class: 'aide' },
      `Créer une société coûte ${euros(regles?.creationSociete ?? 0)} (payés par la société active), puis ${euros(regles?.fraisSociete ?? 0)} de frais par jour. La première société est offerte. Chaque société a sa trésorerie, ses véhicules, ses entrepôts et ses bâtiments.`,
    ),
    h(
      'div',
      { class: 'quantite' },
      nom,
      h(
        'button',
        {
          type: 'button',
          onclick: () =>
            void jeu
              .agir({ action: 'creer_societe', nom: nom.value, payeur: active })
              .then(alerter),
        },
        'Créer',
      ),
    ),
    autres.length > 0
      ? h(
          'div',
          { class: 'quantite' },
          h('span', {}, 'Virer vers'),
          vers,
          montant,
          h(
            'button',
            {
              type: 'button',
              onclick: () =>
                void jeu
                  .agir({
                    action: 'virer_argent',
                    de: active,
                    vers: Number(vers.value),
                    montant: Number(montant.value),
                  })
                  .then(alerter),
            },
            'Virer',
          ),
        )
      : null,
  );
}

/** Mes sociétés : finances de la société active, historique, création et virements (deux colonnes sur PC). */
export function vueMesSocietes(jeu: Jeu, compte: CompteInfo): HTMLElement {
  const s = jeu.societe();
  const tickMaintenant = jeu.etat.joueur?.tick ?? 0;
  const instant = jeu.etat.joueur?.instantMs ?? Date.now();
  if (s === undefined)
    return h('section', { class: 'vue' }, h('p', { class: 'aide' }, 'Aucune société.'));
  const chiffre = (libelle: string, valeur: string | number): HTMLElement =>
    h('div', {}, h('span', { class: 'aide' }, libelle), h('strong', { class: 'grand' }, valeur));
  const transactions =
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
        );
  return h(
    'section',
    { class: 'vue' },
    selecteurSociete(jeu),
    h('h2', {}, s.nom),
    h(
      'div',
      { class: 'deux-colonnes' },
      h(
        'div',
        {},
        h(
          'div',
          { class: 'chiffres' },
          chiffre('Trésorerie', euros(s.tresorerie)),
          chiffre('Valeur nette', euros(s.valeurNette)),
          chiffre('Véhicules', s.vehicules.length),
        ),
        h(
          'p',
          { class: 'aide' },
          'Valeur nette = trésorerie + véhicules achetés (à leur valeur de revente) + bâtiments (valeur comptable) + marchandises (cargaisons, entrepôts, stocks) au prix local.',
        ),
        h('h3', {}, 'Dernières transactions'),
        transactions,
      ),
      h(
        'div',
        {},
        gestionSocietes(jeu, s.id),
        compte.role === 'admin' ? donAdmin(jeu, s.id) : null,
      ),
    ),
  );
}

/** Paramètres : compte, administration, mot de passe et déconnexion. */
export function vueParametres(compte: CompteInfo, rappels: RappelsAccueil): HTMLElement {
  return h(
    'section',
    { class: 'vue' },
    h('h2', {}, 'Paramètres et compte'),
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
