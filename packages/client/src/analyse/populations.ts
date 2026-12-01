import type { EvolutionVille } from '@magnatte/shared';
import { messageErreur } from '../api.js';
import { h } from '../dom.js';
import { TEXTES } from '../jeu/ambiance.js';
import { entier, LIBELLES_TYPES, pourcentSigne } from '../jeu/format.js';
import * as api from './api.js';
import { couleur, graphique } from './graphique.js';
import { selecteurPeriode, selection } from './selection.js';
import { boutonCsv, tableauTriable } from './tableau.js';

/** Nombre de villes tracées sur le graphique : les plus fortes hausses et les plus fortes baisses. */
const COURBES = 4;

/** Panneau « Populations » : classement des villes par évolution de leur population et courbes des extrêmes. */
export function ecranPopulations(): HTMLElement {
  const zone = h('div', {});
  const charger = (): void => {
    zone.replaceChildren(h('p', { class: 'chargement' }, TEXTES.chargement.analyse));
    api
      .populations(selection.periode)
      .then((r) => {
        const villes = [...r.villes].sort((a, b) => b.evolution - a.evolution);
        const tracees: EvolutionVille[] = [
          ...villes.slice(0, COURBES),
          ...villes.slice(-COURBES).reverse(),
        ].filter((v, i, tout) => tout.findIndex((x) => x.lieu === v.lieu) === i);
        const jours = Math.max(r.jours, 1e-9);
        zone.replaceChildren(
          h(
            'p',
            { class: 'aide' },
            'La population évolue lentement avec la satisfaction des besoins : elle croît quand les ménages sont bien approvisionnés, décline sinon. Un échantillon par jour de jeu.',
          ),
          graphique({
            series: tracees.map((v, i) => ({
              nom: v.nom,
              couleur: couleur(i),
              x: v.serie.map((_, k) => (k / Math.max(1, v.serie.length - 1)) * jours),
              y: v.serie,
            })),
            formatX: (x) => `il y a ${Math.round(jours - x)} j`,
            formatY: (y) => entier(Math.round(y)),
            description: 'Population des villes qui ont le plus augmenté et le plus baissé.',
          }),
          h('h3', {}, 'Classement des villes par évolution'),
          tableauTriable(
            [
              { titre: 'Ville', valeur: (v: EvolutionVille) => v.nom },
              {
                titre: 'Type',
                valeur: (v) => LIBELLES_TYPES[v.type] ?? v.type,
              },
              {
                titre: 'Habitants',
                valeur: (v) => v.habitants,
                afficher: (v) => entier(v.habitants),
              },
              {
                titre: 'Initiale',
                valeur: (v) => v.initiale,
                afficher: (v) => entier(v.initiale),
              },
              {
                titre: 'Évolution',
                valeur: (v) => v.evolution,
                afficher: (v) => pourcentSigne(v.evolution * 100),
              },
            ],
            villes,
            { colonne: 4, decroissant: true },
          ),
          boutonCsv('populations.csv', ['Ville', 'Habitants', 'Initiale', 'Évolution'], () =>
            villes.map((v) => [v.nom, v.habitants, v.initiale, v.evolution]),
          ),
        );
      })
      .catch((e: unknown) => zone.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))));
  };
  charger();
  return h('div', {}, h('div', { class: 'outils' }, selecteurPeriode(charger)), zone);
}
