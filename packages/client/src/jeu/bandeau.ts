import { h } from '../dom.js';
import { TEXTES } from './ambiance.js';
import { cotationsSuivies } from './cotations.js';
import type { Jeu } from './etat.js';
import { euros, pourcentSigne } from './format.js';

/** Bandeau de cotations défilant (immobile si l'utilisateur préfère moins d'animations). */
export function creerBandeau(): { element: HTMLElement; maj: (jeu: Jeu) => void } {
  const piste = h('div', { class: 'cotations-piste' });
  const element = h(
    'div',
    { class: 'cotations', role: 'region', 'aria-label': TEXTES.cotations.titre },
    h('span', { class: 'cotations-titre' }, TEXTES.cotations.titre),
    h('div', { class: 'cotations-fenetre' }, piste),
  );
  let signature = '';
  return {
    element,
    maj: (jeu) => {
      const liste = cotationsSuivies(jeu);
      const sig = JSON.stringify(
        liste.map((c) => [c.id, Math.round(c.prix * 100), Math.round(c.variation * 10)]),
      );
      if (sig === signature) return;
      signature = sig;
      if (liste.length === 0) {
        piste.replaceChildren(h('span', { class: 'cotation' }, TEXTES.cotations.vide));
        return;
      }
      const item = (c: (typeof liste)[number]): HTMLElement =>
        h(
          'span',
          { class: 'cotation' },
          h('strong', {}, c.nom),
          ` ${euros(c.prix)} `,
          h(
            'span',
            { class: c.variation > 0.05 ? 'hausse' : c.variation < -0.05 ? 'baisse' : 'stable' },
            `${c.variation > 0.05 ? '▲' : c.variation < -0.05 ? '▼' : '■'} ${pourcentSigne(c.variation)}`,
          ),
        );
      // La liste est doublée pour un défilement sans coupure.
      piste.replaceChildren(
        ...liste.map(item),
        ...liste.map((c) => {
          const e = item(c);
          e.setAttribute('aria-hidden', 'true');
          return e;
        }),
      );
    },
  };
}
