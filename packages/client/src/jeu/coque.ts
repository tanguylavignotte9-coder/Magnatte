import type { CompteInfo, SessionInfo } from '@magnatte/shared';
import { envoyer } from '../api.js';
import type { RappelsAccueil } from '../accueil.js';
import { vueAnalyses } from '../analyse/vue.js';
import { vueDebug } from '../debug/vue.js';
import { connect, webSocketUrl, type ConnectionState } from '../connection.js';
import { h, vider } from '../dom.js';
import { vueWiki } from '../wiki/vue.js';
import { vueAccueil } from './accueil.js';
import { TEXTES } from './ambiance.js';
import { creerBandeau } from './bandeau.js';
import { creerCarte, type Carte } from './carte.js';
import { Jeu } from './etat.js';
import { euros } from './format.js';
import { vueEntreprises } from './entreprises.js';
import { vueClassement } from './classement.js';
import { vueNotifications } from './notifications-vue.js';
import { lancerVisite, marquerVu, visiteSiNouveau } from './visite.js';
import { vueParametres } from './societe.js';
import { vueVehicules } from './vehicules.js';
import { ficheLieu } from './ville.js';

type Vue =
  | 'accueil'
  | 'carte'
  | 'analyses'
  | 'vehicules'
  | 'entreprises'
  | 'plus'
  | 'parametres'
  | 'notifications'
  | 'classement'
  | 'wiki'
  | 'debug';
type Onglet = 'accueil' | 'carte' | 'analyses' | 'vehicules' | 'entreprises' | 'plus' | 'debug';

const ONGLETS: { cle: Onglet; icone: string }[] = [
  { cle: 'accueil', icone: '🏠' },
  { cle: 'carte', icone: '🗺️' },
  { cle: 'analyses', icone: '📊' },
  { cle: 'vehicules', icone: '🚚' },
  { cle: 'entreprises', icone: '🏢' },
  { cle: 'debug', icone: '🐞' },
  { cle: 'plus', icone: '☰' },
];

const VUES: Vue[] = [
  'accueil',
  'carte',
  'analyses',
  'vehicules',
  'entreprises',
  'plus',
  'parametres',
  'notifications',
  'classement',
  'wiki',
  'debug',
];

const route = (): { vue: Vue; sous: string; onglet: Onglet } => {
  const segments = location.hash.replace(/^#\/?/, '').split('/');
  const cle = segments[0] ?? '';
  if (cle === 'marches') return { vue: 'analyses', sous: 'comparateur', onglet: 'analyses' };
  // Anciens liens : sociétés, entrepôts et production vivent désormais dans l'application « Entreprises ».
  if (cle === 'societe') return { vue: 'entreprises', sous: 'societes', onglet: 'entreprises' };
  if (cle === 'actifs') return { vue: 'entreprises', sous: 'entrepots', onglet: 'entreprises' };
  const vue = VUES.find((v) => v === cle) ?? 'accueil';
  const onglet: Onglet =
    vue === 'parametres' || vue === 'notifications' || vue === 'classement' || vue === 'wiki'
      ? 'plus'
      : vue;
  return { vue, sous: segments.slice(1).join('/'), onglet };
};

const LIBELLES_RESEAU: Record<ConnectionState, string> = {
  connexion: TEXTES.reseau.connexion,
  connecte: TEXTES.reseau.connecte,
  deconnecte: TEXTES.reseau.deconnecte,
};

/** Magnatte Terminal : en-tête, bandeau de cotations, vue courante et barre de navigation. */
export function pageJeu(
  racine: HTMLElement,
  compte: CompteInfo,
  rappels: RappelsAccueil,
): () => void {
  vider(racine);
  document.body.classList.add('jeu-actif');
  const jeu = new Jeu();

  const pastille = h('span', { class: 'pastille', 'aria-hidden': true });
  const texteConnexion = h('span', {}, LIBELLES_RESEAU.connexion);
  const horloge = h('span', { class: 'horloge', title: 'Heure de Paris' }, '--:--');
  const cloche = h(
    'a',
    { class: 'cloche', href: '#/notifications', title: 'Messages et alertes' },
    '🔔',
  );
  const tresorerie = h('strong', { class: 'tresorerie', title: 'Trésorerie' }, '—');
  const bandeau = h('div', { class: 'bandeau', role: 'status', 'aria-live': 'polite' });
  const cotations = creerBandeau();
  const contenu = h('main', { class: 'jeu-contenu' });
  const nav = h('nav', { class: 'jeu-nav', 'aria-label': 'Navigation principale' });
  const entete = h(
    'header',
    { class: 'jeu-entete', 'data-etat': 'connexion' },
    h('span', { class: 'jeu-titre' }, TEXTES.application.nom),
    h('span', { class: 'connexion' }, pastille, texteConnexion),
    horloge,
    cloche,
    tresorerie,
  );
  racine.append(h('div', { class: 'jeu' }, entete, cotations.element, bandeau, contenu, nav));

  let carte: Carte | null = null;
  let vueAffichee: Vue | null = null;
  let hashAffiche = '';
  let enAttente = false;
  let panneau: HTMLElement | null = null;
  let zoneCarte: HTMLElement | null = null;
  let debugCourant: ReturnType<typeof vueDebug> | null = null;

  const selectionner = (lieu: number | null): void => {
    jeu.etat.lieu = lieu;
    location.hash = '#/carte';
    dessiner();
  };

  const abandonnerCarte = (): void => {
    carte?.detruire();
    carte = null;
    zoneCarte = null;
    panneau = null;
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
        carte.controles,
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

  const vuePlus = (): HTMLElement =>
    h(
      'section',
      { class: 'vue' },
      h('h2', {}, TEXTES.plus.titre),
      h(
        'div',
        { class: 'cartes' },
        h('a', { class: 'bloc lien-menu', href: '#/wiki' }, h('strong', {}, TEXTES.plus.manuel)),
        h(
          'a',
          { class: 'bloc lien-menu', href: '#/classement' },
          h('strong', {}, TEXTES.plus.classement),
        ),
        h(
          'a',
          { class: 'bloc lien-menu', href: '#/notifications' },
          h('strong', {}, TEXTES.plus.notifications),
        ),
        h(
          'button',
          { type: 'button', class: 'bloc lien-menu', onclick: () => lancerVisite() },
          h('strong', {}, TEXTES.plus.visite),
        ),
        h(
          'a',
          { class: 'bloc lien-menu', href: '#/parametres' },
          h('strong', {}, TEXTES.plus.parametres),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'bloc lien-menu',
            onclick: () => {
              void envoyer<SessionInfo>('/api/deconnexion').then(rappels.surSession);
            },
          },
          h('strong', {}, TEXTES.plus.deconnexion),
        ),
      ),
    );

  const dessiner = (): void => {
    const { vue, sous, onglet } = route();
    nav.replaceChildren(
      ...ONGLETS.filter((o) => o.cle !== 'debug' || compte.role === 'admin').map((o) =>
        h(
          'a',
          { href: `#/${o.cle}`, ...(o.cle === onglet ? { 'aria-current': 'page' } : {}) },
          h('span', { class: 'nav-icone', 'aria-hidden': true }, o.icone),
          h('span', {}, TEXTES.navigation[o.cle]),
        ),
      ),
    );
    entete.dataset['etat'] = jeu.etat.connexion;
    pastille.dataset['etat'] = jeu.etat.connexion;
    texteConnexion.textContent = LIBELLES_RESEAU[jeu.etat.connexion];
    bandeau.className = `bandeau ${jeu.etat.connexion !== 'connecte' && jeu.etat.joueur !== null ? 'perdue' : jeu.etat.retablie ? 'retablie' : ''}`;
    bandeau.textContent =
      jeu.etat.connexion === 'deconnecte'
        ? TEXTES.bandeau.perdu
        : jeu.etat.retablie
          ? TEXTES.bandeau.retabli
          : '';
    const societes = jeu.etat.joueur?.societes ?? [];
    tresorerie.textContent =
      societes.length === 0 ? '—' : euros(societes.reduce((t, s) => t + s.tresorerie, 0));
    cloche.textContent = jeu.etat.nonLues > 0 ? `🔔 ${jeu.etat.nonLues}` : '🔔';
    cloche.classList.toggle('non-lues', jeu.etat.nonLues > 0);
    cotations.maj(jeu);
    if (!jeu.prete()) {
      contenu.replaceChildren(
        h(
          'p',
          { class: 'chargement' },
          jeu.etat.connexion === 'deconnecte'
            ? TEXTES.chargement.hors_ligne
            : TEXTES.chargement.monde,
        ),
      );
      vueAffichee = null;
      abandonnerCarte();
      return;
    }
    // Les analyses se chargent elles-mêmes : un message du serveur ne les redessine pas (le graphique garde son curseur).
    if (vue === 'analyses' && vueAffichee === 'analyses' && hashAffiche === location.hash) return;
    if (vue === 'debug' && vueAffichee === 'debug' && hashAffiche === location.hash) return;
    if (vue !== 'debug') {
      debugCourant?.detruire();
      debugCourant = null;
    }
    if (
      vue === 'entreprises' &&
      sous.startsWith('annuaire') &&
      vueAffichee === 'entreprises' &&
      hashAffiche === location.hash
    )
      return;
    if (vue !== 'carte') abandonnerCarte();
    vueAffichee = vue;
    hashAffiche = location.hash;
    if (vue === 'analyses') marquerVu('observatoire');
    if (vue === 'wiki') marquerVu('manuel');
    switch (vue) {
      case 'accueil':
        contenu.replaceChildren(vueAccueil(jeu, compte));
        break;
      case 'carte':
        dessinerCarte();
        break;
      case 'analyses':
        contenu.replaceChildren(vueAnalyses(jeu, sous, selectionner));
        break;
      case 'vehicules':
        contenu.replaceChildren(vueVehicules(jeu, selectionner));
        break;
      case 'plus':
        contenu.replaceChildren(vuePlus());
        break;
      case 'entreprises':
        contenu.replaceChildren(vueEntreprises(jeu, compte, sous, selectionner));
        break;
      case 'parametres':
        contenu.replaceChildren(vueParametres(compte, rappels));
        break;
      case 'notifications':
        contenu.replaceChildren(vueNotifications(jeu));
        break;
      case 'classement':
        contenu.replaceChildren(vueClassement());
        break;
      case 'wiki':
        contenu.replaceChildren(vueWiki(jeu.etat.monde, sous));
        break;
      case 'debug':
        // Le serveur refuse de toute façon l'abonnement et les routes d'un compte non administrateur.
        if (compte.role !== 'admin') {
          contenu.replaceChildren(h('p', { class: 'chargement' }, 'Réservé aux administrateurs.'));
          break;
        }
        debugCourant?.detruire();
        debugCourant = vueDebug(jeu);
        contenu.replaceChildren(debugCourant.element);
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
    if (route().vue === 'wiki' && vueAffichee === 'wiki') {
      hashAffiche = location.hash;
      contenu.replaceChildren(vueWiki(jeu.etat.monde, route().sous));
      return;
    }
    hashAffiche = '';
    dessiner();
  };
  window.addEventListener('hashchange', surHash);
  if (!location.hash.startsWith('#/')) location.hash = '#/accueil';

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
  const minuteur = window.setInterval(() => carte?.animer(), 1000);
  const minuteurVues = window.setInterval(() => {
    if (vueAffichee === 'vehicules' || vueAffichee === 'entreprises' || vueAffichee === 'accueil')
      demanderDessin();
  }, 30_000);
  dessiner();
  visiteSiNouveau();

  return () => {
    window.clearInterval(minuteur);
    window.clearInterval(minuteurVues);
    window.removeEventListener('hashchange', surHash);
    arretAbonnement();
    debugCourant?.detruire();
    connexion.arreter();
    carte?.detruire();
    document.body.classList.remove('jeu-actif');
  };
}
