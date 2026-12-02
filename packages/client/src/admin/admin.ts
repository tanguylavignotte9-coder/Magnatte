import type { CompteInfo } from '@magnatte/shared';
import { h, vider } from '../dom.js';
import { onglet as catalogue } from './catalogue.js';
import { onglet as comptes } from './comptes.js';
import { onglet as donnees } from './donnees.js';
import { onglet as historique } from './historique.js';
import { onglet as monde } from './monde.js';
import { onglet as presets } from './presets.js';
import { onglet as serveur } from './serveur.js';
import { onglet as societes } from './societes.js';
import { onglet as variables } from './variables.js';

/** Un onglet se dessine dans son conteneur et retourne éventuellement une fonction de nettoyage. */
export type Onglet = (conteneur: HTMLElement) => (() => void) | undefined;

interface Section {
  cle: string;
  titre: string;
  rendu: Onglet;
}

const SECTION_VARIABLES: Section = { cle: 'variables', titre: 'Variables', rendu: variables };

const ONGLETS: Section[] = [
  SECTION_VARIABLES,
  { cle: 'catalogue', titre: 'Catalogue', rendu: catalogue },
  { cle: 'donnees', titre: 'Jeux de données', rendu: donnees },
  { cle: 'historique', titre: 'Historique', rendu: historique },
  { cle: 'presets', titre: 'Presets', rendu: presets },
  { cle: 'comptes', titre: 'Comptes', rendu: comptes },
  { cle: 'societes', titre: 'Sociétés', rendu: societes },
  { cle: 'serveur', titre: 'Serveur', rendu: serveur },
  { cle: 'monde', titre: 'Monde', rendu: monde },
];

/** Page d'administration (réservée aux admins : le serveur refuse de toute façon les autres). */
export function pageAdmin(racine: HTMLElement, compte: CompteInfo): () => void {
  vider(racine);
  const cle = location.hash.split('/')[2] ?? 'variables';
  const courant = ONGLETS.find((o) => o.cle === cle) ?? SECTION_VARIABLES;
  const contenu = h('div', { class: 'admin-contenu' });
  racine.append(
    h(
      'div',
      { class: 'admin' },
      h(
        'header',
        { class: 'admin-entete' },
        h('h1', {}, 'Administration'),
        h('span', { class: 'aide' }, compte.nom),
        h('a', { class: 'bouton', href: '#/' }, 'Retour au jeu'),
      ),
      h(
        'nav',
        { class: 'onglets', 'aria-label': 'Sections d’administration' },
        ...ONGLETS.map((o) =>
          h(
            'a',
            { href: `#/admin/${o.cle}`, ...(o === courant ? { 'aria-current': 'page' } : {}) },
            o.titre,
          ),
        ),
      ),
      contenu,
    ),
  );
  return courant.rendu(contenu) ?? (() => undefined);
}
