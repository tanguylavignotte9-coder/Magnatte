import type { CompteInfo } from '@magnatte/shared';
import { connect, webSocketUrl, type ConnectionState } from '../connection.js';
import type { RappelsAccueil } from '../accueil.js';
import { h, vider } from '../dom.js';
import { vueWiki } from '../wiki/vue.js';
import { creerCarte, type Carte } from './carte.js';
import { Jeu } from './etat.js';
import { euros } from './format.js';
import { vueMarches } from './marches.js';
import { vueSociete } from './societe.js';
import { vueVehicules } from './vehicules.js';
import { ficheLieu } from './ville.js';

const ONGLETS = [
  { cle: 'carte', libelle: 'Carte', icone: '🗺️' },
  { cle: 'marches', libelle: 'Marchés', icone: '📊' },
  { cle: 'vehicules', libelle: 'Camions', icone: '🚚' },
  { cle: 'societe', libelle: 'Société', icone: '🏢' },
  { cle: 'wiki', libelle: 'Wiki', icone: '📖' },
] as const;
type Onglet = (typeof ONGLETS)[number]['cle'];

const TEXTES: Record<ConnectionState, string> = {
  connexion: 'Connexion en cours…',
  connecte: 'Connecté',
  deconnecte: 'Connexion perdue : nouvelle tentative…',
};

const ongletCourant = (): Onglet => {
  const cle = location.hash.replace(/^#\/?/, '').split('/')[0];
  return ONGLETS.find((o) => o.cle === cle)?.cle ?? 'carte';
};

/** Le jeu : en-tête, vue courante (carte, marchés, camions, société, wiki) et barre de navigation. */
export function pageJeu(
  racine: HTMLElement,
  compte: CompteInfo,
  rappels: RappelsAccueil,
): () => void {
  vider(racine);
  document.body.classList.add('jeu-actif');
  const jeu = new Jeu();

  const pastille = h('span', { class: 'pastille', 'aria-hidden': true });
  const texteConnexion = h('span', {}, TEXTES.connexion);
  const horloge = h('span', { class: 'horloge', title: 'Heure de Paris' }, '--:--');
  const tresorerie = h('strong', { class: 'tresorerie', title: 'Trésorerie' }, '—');
  const bandeau = h('div', { class: 'bandeau', role: 'status', 'aria-live': 'polite' });
  const contenu = h('main', { class: 'jeu-contenu' });
  const nav = h('nav', { class: 'jeu-nav', 'aria-label': 'Navigation principale' });
  const entete = h(
    'header',
    { class: 'jeu-entete', 'data-etat': 'connexion' },
    h('span', { class: 'jeu-titre' }, 'Magnatte'),
    h('span', { class: 'connexion' }, pastille, texteConnexion),
    horloge,
    tresorerie,
  );
  racine.append(h('div', { class: 'jeu' }, entete, bandeau, contenu, nav));

  let carte: Carte | null = null;
  let ongletAffiche: Onglet | null = null;
  let enAttente = false;
  let zoneCarte: HTMLElement | null = null;
  let panneau: HTMLElement | null = null;

  const selectionner = (lieu: number | null): void => {
    jeu.etat.lieu = lieu;
    location.hash = '#/carte';
    dessiner();
  };

  const dessinerNav = (courant: Onglet): void => {
    nav.replaceChildren(
      ...ONGLETS.map((o) =>
        h(
          'a',
          { href: `#/${o.cle}`, ...(o.cle === courant ? { 'aria-current': 'page' } : {}) },
          h('span', { class: 'nav-icone', 'aria-hidden': true }, o.icone),
          h('span', {}, o.libelle),
        ),
      ),
    );
  };

  const dessinerCarte = (): void => {
    if (carte === null || zoneCarte === null || panneau === null) {
      carte?.detruire();
      carte = creerCarte(jeu, (lieu) => {
        jeu.etat.lieu = lieu;
        dessiner();
      });
      zoneCarte = h(
        'div',
        { class: 'carte-zone' },
        carte.element,
        h(
          'div',
          { class: 'carte-outils' },
          h(
            'button',
            { type: 'button', 'aria-label': 'Zoom avant', onclick: () => carte?.zoomer(1 / 1.4) },
            '+',
          ),
          h(
            'button',
            { type: 'button', 'aria-label': 'Zoom arrière', onclick: () => carte?.zoomer(1.4) },
            '−',
          ),
          h(
            'button',
            {
              type: 'button',
              'aria-label': 'Recentrer la carte',
              onclick: () => carte?.recentrer(),
            },
            '⌂',
          ),
        ),
      );
      panneau = h('aside', { class: 'carte-panneau' });
      contenu.replaceChildren(h('div', { class: 'vue-carte' }, zoneCarte, panneau));
    }
    carte.maj();
    const lieu = jeu.etat.lieu;
    panneau.classList.toggle('ouvert', lieu !== null);
    panneau.replaceChildren(
      ...(lieu === null ? [] : [ficheLieu(jeu, lieu, () => selectionner(null))]),
    );
  };

  const dessiner = (): void => {
    const onglet = ongletCourant();
    dessinerNav(onglet);
    entete.dataset['etat'] = jeu.etat.connexion;
    pastille.dataset['etat'] = jeu.etat.connexion;
    texteConnexion.textContent = TEXTES[jeu.etat.connexion];
    bandeau.className = `bandeau ${jeu.etat.connexion !== 'connecte' && jeu.etat.joueur !== null ? 'perdue' : jeu.etat.retablie ? 'retablie' : ''}`;
    bandeau.textContent =
      jeu.etat.connexion === 'deconnecte'
        ? 'Connexion perdue : les données affichées peuvent être dépassées. Reconnexion en cours…'
        : jeu.etat.retablie
          ? 'Connexion rétablie : votre état a été rechargé.'
          : '';
    const societes = jeu.etat.joueur?.societes ?? [];
    tresorerie.textContent =
      societes.length === 0 ? '—' : euros(societes.reduce((t, s) => t + s.tresorerie, 0));
    if (!jeu.prete()) {
      contenu.replaceChildren(
        h(
          'p',
          { class: 'chargement' },
          jeu.etat.connexion === 'deconnecte'
            ? 'Le serveur ne répond pas : nouvelle tentative…'
            : 'Chargement du monde…',
        ),
      );
      ongletAffiche = null;
      carte?.detruire();
      carte = null;
      zoneCarte = null;
      panneau = null;
      return;
    }
    if (onglet !== 'carte' && carte !== null) {
      carte.detruire();
      carte = null;
      zoneCarte = null;
      panneau = null;
    }
    ongletAffiche = onglet;
    switch (onglet) {
      case 'carte':
        dessinerCarte();
        break;
      case 'marches':
        contenu.replaceChildren(vueMarches(jeu, selectionner));
        break;
      case 'vehicules':
        contenu.replaceChildren(vueVehicules(jeu, selectionner));
        break;
      case 'societe':
        contenu.replaceChildren(vueSociete(jeu, compte, rappels));
        break;
      case 'wiki':
        contenu.replaceChildren(
          vueWiki(jeu.etat.monde, location.hash.replace(/^#\/?/, '').split('/').slice(1).join('/')),
        );
        break;
    }
  };

  /** Pas de redessin pendant une saisie : on attend la fin pour ne pas effacer ce que le joueur écrit. */
  const saisieEnCours = (): boolean => {
    const actif = document.activeElement;
    return actif !== null && contenu.contains(actif) && actif.matches('input, select, textarea');
  };
  const demanderDessin = (): void => {
    if (saisieEnCours()) {
      enAttente = true;
      return;
    }
    enAttente = false;
    dessiner();
  };
  contenu.addEventListener('focusout', () => {
    window.setTimeout(() => {
      if (enAttente && !saisieEnCours()) demanderDessin();
    }, 0);
  });
  const arretAbonnement = jeu.abonner(demanderDessin);
  const surHash = (): void => {
    if (ongletAffiche === 'wiki' && ongletCourant() === 'wiki') {
      contenu.replaceChildren(
        vueWiki(jeu.etat.monde, location.hash.replace(/^#\/?/, '').split('/').slice(1).join('/')),
      );
      return;
    }
    dessiner();
  };
  window.addEventListener('hashchange', surHash);
  if (!location.hash.startsWith('#/')) location.hash = '#/carte';

  const connexion = connect(webSocketUrl(window.location), {
    onState: (etat) => {
      jeu.surEtatConnexion(etat);
      if (etat === 'deconnecte') rappels.verifierSession();
    },
    onMessage: (message) => {
      if (message.type === 'heure') {
        horloge.textContent = message.heure.slice(0, 5);
        return;
      }
      jeu.surMessage(message);
    },
  });
  jeu.envoyerMessage = connexion.envoyer;

  // Les véhicules avancent à l'écran entre deux ticks ; les durées affichées se mettent à jour.
  const minuteur = window.setInterval(() => {
    carte?.animer();
  }, 1000);
  const minuteurVues = window.setInterval(() => {
    if (ongletAffiche === 'vehicules' || ongletAffiche === 'societe') demanderDessin();
  }, 30_000);
  dessiner();

  return () => {
    window.clearInterval(minuteur);
    window.clearInterval(minuteurVues);
    window.removeEventListener('hashchange', surHash);
    arretAbonnement();
    connexion.arreter();
    carte?.detruire();
    document.body.classList.remove('jeu-actif');
  };
}
