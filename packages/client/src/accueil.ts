import type { SessionInfo } from '@magnatte/shared';
import { envoyer, messageErreur } from './api.js';
import { ajouter, h, vider } from './dom.js';

export interface RappelsAccueil {
  /** Appelé quand la session change (connexion, déconnexion) : l'application redessine la page. */
  surSession: (session: SessionInfo) => void;
  /** Appelé quand la connexion temps réel tombe : vérifier que la session est toujours valide. */
  verifierSession: () => void;
}

function champ(
  libelle: string,
  attributs: Record<string, string>,
): { ligne: HTMLElement; entree: HTMLInputElement } {
  const entree = h('input', { required: true, ...attributs });
  return { ligne: h('label', { class: 'champ' }, h('span', {}, libelle), entree), entree };
}

function formulaire(
  titre: string,
  champs: HTMLElement[],
  bouton: string,
  action: () => Promise<void>,
  aide?: string,
): HTMLFormElement {
  const erreur = h('p', { class: 'erreur', role: 'alert' });
  const envoi = h('button', { type: 'submit', class: 'principal' }, bouton);
  const form = h(
    'form',
    { class: 'formulaire', novalidate: true },
    h('h2', {}, titre),
    aide ? h('p', { class: 'aide' }, aide) : null,
    ...champs,
    erreur,
    envoi,
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    erreur.textContent = '';
    envoi.disabled = true;
    action()
      .catch((err: unknown) => {
        erreur.textContent = messageErreur(err);
      })
      .finally(() => {
        envoi.disabled = false;
      });
  });
  return form;
}

/** Page de connexion ou, au premier lancement, de création du compte administrateur. */
export function pageConnexion(
  racine: HTMLElement,
  session: SessionInfo,
  rappels: RappelsAccueil,
): void {
  vider(racine);
  const nom = champ('Nom d’utilisateur', {
    name: 'nom',
    autocomplete: 'username',
    autocapitalize: 'none',
  });
  const mdp = champ('Mot de passe', {
    name: 'mdp',
    type: 'password',
    autocomplete: 'current-password',
  });
  let form: HTMLFormElement;
  if (session.initialisationRequise) {
    const code = champ('Code d’initialisation', {
      name: 'code',
      autocomplete: 'off',
      autocapitalize: 'characters',
    });
    mdp.entree.autocomplete = 'new-password';
    form = formulaire(
      'Première configuration',
      [code.ligne, nom.ligne, mdp.ligne],
      'Créer le compte administrateur',
      async () => {
        rappels.surSession(
          await envoyer<SessionInfo>('/api/initialisation', {
            code: code.entree.value,
            nom: nom.entree.value,
            motDePasse: mdp.entree.value,
          }),
        );
      },
      'Le code est affiché dans la console du serveur (ou dans la fenêtre du lanceur du jeu).',
    );
  } else {
    form = formulaire('Connexion', [nom.ligne, mdp.ligne], 'Se connecter', async () => {
      rappels.surSession(
        await envoyer<SessionInfo>('/api/connexion', {
          nom: nom.entree.value,
          motDePasse: mdp.entree.value,
        }),
      );
    });
  }
  ajouter(racine, [h('main', { class: 'carte' }, h('h1', {}, 'Magnatte'), form)]);
}

export function formulaireMotDePasse(): HTMLElement {
  const actuel = champ('Mot de passe actuel', {
    type: 'password',
    autocomplete: 'current-password',
  });
  const nouveau = champ('Nouveau mot de passe', { type: 'password', autocomplete: 'new-password' });
  const message = h('p', { class: 'succes', role: 'status' });
  const form = formulaire(
    'Changer le mot de passe',
    [actuel.ligne, nouveau.ligne],
    'Changer',
    async () => {
      await envoyer('/api/mot-de-passe', {
        actuel: actuel.entree.value,
        nouveau: nouveau.entree.value,
      });
      actuel.entree.value = '';
      nouveau.entree.value = '';
      message.textContent = 'Mot de passe modifié.';
    },
  );
  return h(
    'details',
    { class: 'repliable' },
    h('summary', {}, 'Changer le mot de passe'),
    form,
    message,
  );
}
