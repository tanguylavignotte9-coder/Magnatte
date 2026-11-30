import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { ecranClassements } from './classements.js';
import { ecranFlux } from './flux.js';
import { ecranIndices } from './indices.js';
import { ecranOffre } from './offre.js';
import { ecranPrix } from './prix.js';
import {
  lieuxParDefaut,
  selecteurBien,
  selecteurPeriode,
  selecteurVilles,
  selection,
} from './selection.js';

/** Largeur à partir de laquelle l'observatoire affiche son tableau de bord dense (1024 px). */
export const REQUETE_LARGE = '(min-width: 64rem)';

interface Panneau {
  cle: string;
  titre: string;
  /** Classe de grille : place du panneau dans le tableau de bord. */
  place: string;
  creer: (jeu: Jeu) => HTMLElement;
}

const PANNEAUX: Panneau[] = [
  { cle: 'prix', titre: 'Prix', place: 'tb-prix', creer: ecranPrix },
  { cle: 'indices', titre: 'Indice du panier', place: 'tb-indices', creer: ecranIndices },
  { cle: 'offre', titre: 'Offre et demande', place: 'tb-offre', creer: ecranOffre },
  { cle: 'flux', titre: 'Flux', place: 'tb-flux', creer: ecranFlux },
  { cle: 'classements', titre: 'Classements', place: 'tb-classements', creer: ecranClassements },
];

/** Panneaux repliés par le joueur, gardés le temps de la session. */
const replies = new Set<string>();

/**
 * Tableau de bord de l'observatoire pour grand écran : une barre de sélection commune (bien, villes, période)
 * et les panneaux d'analyse côte à côte, repliables, avec un défilement interne court.
 */
export function tableauDeBord(jeu: Jeu): HTMLElement {
  if (selection.lieux.length === 0) selection.lieux = lieuxParDefaut(jeu);
  const grille = h('div', { class: 'tb-grille' });
  const rendre = (): void => {
    grille.replaceChildren(
      ...PANNEAUX.map((p) => {
        const corps = h('div', { class: 'tb-corps' }, p.creer(jeu));
        const bouton = h(
          'button',
          {
            type: 'button',
            class: 'tb-titre',
            'aria-expanded': String(!replies.has(p.cle)),
          },
          h('span', {}, p.titre),
          h('span', { class: 'tb-fleche', 'aria-hidden': true }, '▾'),
        );
        const panneau = h(
          'section',
          { class: `tb-panneau ${p.place}${replies.has(p.cle) ? ' replie' : ''}` },
          bouton,
          corps,
        );
        bouton.addEventListener('click', () => {
          const ferme = panneau.classList.toggle('replie');
          bouton.setAttribute('aria-expanded', String(!ferme));
          if (ferme) replies.add(p.cle);
          else replies.delete(p.cle);
        });
        return panneau;
      }),
    );
  };
  rendre();
  return h(
    'div',
    { class: 'tb' },
    h(
      'div',
      { class: 'tb-barre outils' },
      selecteurBien(rendre),
      selecteurPeriode(rendre),
      selecteurVilles(jeu, rendre),
    ),
    grille,
  );
}
