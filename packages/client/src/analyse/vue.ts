import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { vueMarches } from '../jeu/marches.js';
import { ecranClassements } from './classements.js';
import { ecranFlux } from './flux.js';
import { ecranIndices } from './indices.js';
import { ecranOffre } from './offre.js';
import { ecranPopulations } from './populations.js';
import { ecranPrix } from './prix.js';
import { REQUETE_LARGE, tableauDeBord } from './tableau-de-bord.js';

const ECRANS = [
  { cle: 'tableau', titre: 'Tableau de bord' },
  { cle: 'prix', titre: 'Prix' },
  { cle: 'indices', titre: 'Indices' },
  { cle: 'offre', titre: 'Offre et demande' },
  { cle: 'flux', titre: 'Flux' },
  { cle: 'populations', titre: 'Populations' },
  { cle: 'classements', titre: 'Classements' },
  { cle: 'comparateur', titre: 'Comparateur' },
] as const;

/** L'observatoire : les outils d'analyse du terminal, avec le comparateur existant en dernier écran. */
export function vueAnalyses(jeu: Jeu, sous: string, versLieu: (lieu: number) => void): HTMLElement {
  const large = window.matchMedia(REQUETE_LARGE).matches;
  const ecrans = ECRANS.filter((e) => large || e.cle !== 'tableau');
  const courant = ecrans.find((e) => e.cle === sous) ?? (large ? ECRANS[0] : ECRANS[1]);
  const ecran = ((): HTMLElement => {
    switch (courant.cle) {
      case 'tableau':
        return tableauDeBord(jeu);
      case 'prix':
        return ecranPrix(jeu);
      case 'indices':
        return ecranIndices(jeu);
      case 'offre':
        return ecranOffre(jeu);
      case 'flux':
        return ecranFlux(jeu);
      case 'populations':
        return ecranPopulations();
      case 'classements':
        return ecranClassements(jeu);
      case 'comparateur':
        return (
          vueMarches(jeu, versLieu).firstElementChild?.parentElement ?? vueMarches(jeu, versLieu)
        );
    }
  })();
  return h(
    'section',
    { class: `vue vue-large${courant.cle === 'tableau' ? ' vue-dense' : ''}` },
    h(
      'nav',
      { class: 'sous-nav', 'aria-label': 'Écrans d’analyse' },
      ...ecrans.map((e) =>
        h(
          'a',
          {
            href: `#/analyses/${e.cle}`,
            ...(e.cle === courant.cle ? { 'aria-current': 'page' } : {}),
          },
          e.titre,
        ),
      ),
    ),
    ecran,
  );
}
