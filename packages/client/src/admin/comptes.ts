import type { CompteInfo } from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { date, h } from '../dom.js';
import type { Onglet } from './admin.js';

export const onglet: Onglet = (conteneur) => {
  const message = h('p', { class: 'aide', role: 'status' });
  const liste = h('div', { class: 'cartes' });

  const agir = (chemin: string, corps: Record<string, unknown>, ok?: string): void => {
    message.textContent = '';
    envoyer<unknown>(chemin, corps)
      .then((r) => {
        if (Array.isArray(r)) dessiner(r as CompteInfo[]);
        if (ok !== undefined) message.textContent = ok;
      })
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };

  function dessiner(comptes: CompteInfo[]): void {
    liste.replaceChildren(
      ...comptes.map((c) =>
        h(
          'div',
          { class: 'carte-ligne' },
          h('strong', {}, c.nom),
          h('span', { class: 'badge' }, c.role === 'admin' ? 'admin' : 'joueur'),
          c.actif ? null : h('span', { class: 'badge attente' }, 'désactivé'),
          h('span', { class: 'aide' }, `créé le ${date(c.creeLe)}`),
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                agir(`/api/admin/comptes/${c.actif ? 'desactiver' : 'activer'}`, { id: c.id });
              },
            },
            c.actif ? 'Désactiver' : 'Réactiver',
          ),
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                const mdp = prompt(
                  `Nouveau mot de passe pour « ${c.nom} » (ses sessions seront fermées) :`,
                );
                if (mdp !== null)
                  agir(
                    '/api/admin/comptes/mot-de-passe',
                    { id: c.id, motDePasse: mdp },
                    'Mot de passe réinitialisé.',
                  );
              },
            },
            'Réinitialiser le mot de passe',
          ),
        ),
      ),
    );
  }

  const nom = h('input', {
    placeholder: 'Nom d’utilisateur',
    'aria-label': 'Nom d’utilisateur',
    autocomplete: 'off',
    autocapitalize: 'none',
  });
  const mdp = h('input', {
    placeholder: 'Mot de passe',
    'aria-label': 'Mot de passe',
    type: 'text',
    autocomplete: 'off',
  });
  const role = h(
    'select',
    { 'aria-label': 'Rôle' },
    h('option', { value: 'joueur' }, 'Joueur'),
    h('option', { value: 'admin' }, 'Administrateur'),
  );

  conteneur.append(
    h('h2', {}, 'Comptes'),
    message,
    liste,
    h('h2', {}, 'Créer un compte'),
    h(
      'div',
      { class: 'outils' },
      nom,
      mdp,
      role,
      h(
        'button',
        {
          type: 'button',
          class: 'principal',
          onclick: () => {
            agir(
              '/api/admin/comptes/creer',
              { nom: nom.value, motDePasse: mdp.value, role: role.value },
              'Compte créé.',
            );
            nom.value = '';
            mdp.value = '';
          },
        },
        'Créer',
      ),
    ),
    h(
      'p',
      { class: 'aide' },
      'Pas d’inscription libre : transmettez le nom et le mot de passe au joueur, il pourra le changer depuis l’accueil.',
    ),
  );
  lire<CompteInfo[]>('/api/admin/comptes')
    .then(dessiner)
    .catch((e: unknown) => {
      message.textContent = messageErreur(e);
    });
  return undefined;
};
