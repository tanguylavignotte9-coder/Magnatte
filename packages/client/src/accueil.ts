import type { CompteInfo, SessionInfo } from '@magnatte/shared';
import { envoyer, messageErreur } from './api.js';
import { connect, webSocketUrl, type ConnectionState } from './connection.js';
import { ajouter, h, vider } from './dom.js';

const TEXTES: Record<ConnectionState, string> = {
  connexion: 'Connexion en cours…',
  connecte: 'Connecté',
  deconnecte: 'Déconnecté : nouvelle tentative…',
};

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

function formulaireMotDePasse(): HTMLElement {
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

/** Page d'accueil du joueur connecté : heure de Paris en direct (connexion WebSocket authentifiée). */
export function pageAccueil(
  racine: HTMLElement,
  compte: CompteInfo,
  rappels: RappelsAccueil,
): () => void {
  vider(racine);
  const pastille = h(
    'p',
    { class: 'connexion', 'data-etat': 'connexion', role: 'status' },
    h('span', { class: 'pastille', 'aria-hidden': true }),
    h('span', {}, TEXTES.connexion),
  );
  const heure = h('p', { class: 'heure' }, '--:--:--');
  const date = h('p', { class: 'date' }, 'En attente du serveur…');
  const deconnexion = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        void envoyer<SessionInfo>('/api/deconnexion').then(rappels.surSession);
      },
    },
    'Se déconnecter',
  );
  ajouter(racine, [
    h(
      'main',
      { class: 'carte' },
      h('h1', {}, 'Magnatte'),
      h('p', { class: 'aide' }, `Connecté en tant que ${compte.nom}`),
      pastille,
      h(
        'section',
        { 'aria-labelledby': 'titre-heure' },
        h('h2', { id: 'titre-heure' }, 'Heure de Paris'),
        heure,
        date,
      ),
      h(
        'nav',
        { class: 'actions' },
        compte.role === 'admin'
          ? h('a', { class: 'bouton', href: '#/admin' }, 'Administration')
          : null,
        deconnexion,
      ),
      formulaireMotDePasse(),
    ),
  ]);
  const arreter = connect(webSocketUrl(window.location), {
    onState: (etat) => {
      pastille.dataset['etat'] = etat;
      const texte = pastille.lastElementChild;
      if (texte !== null) texte.textContent = TEXTES[etat];
      if (etat === 'deconnecte') rappels.verifierSession();
    },
    onMessage: (message) => {
      if (message.type === 'heure') {
        heure.textContent = message.heure;
        date.textContent = message.date;
      }
    },
  });
  return arreter;
}
