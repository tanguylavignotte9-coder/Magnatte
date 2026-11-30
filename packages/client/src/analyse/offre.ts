import { messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { TEXTES } from '../jeu/ambiance.js';
import { dateHeure, heureDeParis, jourDeParis, nombreCourt } from '../jeu/format.js';
import * as api from './api.js';
import { couleur, graphique } from './graphique.js';
import { nomBien, selecteurBien, selecteurPeriode, selection } from './selection.js';
import { boutonCsv, tableauTriable } from './tableau.js';

export function ecranOffre(jeu: Jeu): HTMLElement {
  const zone = h('div', {});
  const monde = jeu.etat.monde;
  const charger = (): void => {
    zone.replaceChildren(h('p', { class: 'chargement' }, TEXTES.chargement.analyse));
    Promise.all([
      api.series(selection.bien, 'tous', selection.periode),
      api.bilans(selection.bien, selection.periode),
    ])
      .then(([s, b]) => {
        const total = s.series[0];
        const ms = (t: number): number => s.origineMs + t * 60_000;
        const long = selection.periode === '24h';
        const jours = Math.max(b.jours, 1e-9);
        const lignes = b.lieux.map((l) => ({
          lieu: monde?.lieux[l.lieu]?.nom ?? '?',
          production: l.production / jours,
          consommation: l.consommation / jours,
          imports: l.imports / jours,
          exports: l.exports / jours,
          stock: l.stock,
        }));
        const somme = (f: (l: (typeof lignes)[number]) => number): number =>
          lignes.reduce((t, l) => t + f(l), 0);
        const prod = somme((l) => l.production);
        const imp = somme((l) => l.imports);
        const formatX = (x: number): string =>
          long ? heureDeParis(x) : `${jourDeParis(x)} ${heureDeParis(x).slice(-5)}`;
        const courbes = (champs: [string, keyof NonNullable<typeof total>, string][]) =>
          champs.map(([nom, cle, c]) => ({
            nom,
            couleur: c,
            x: (total?.t ?? []).map(ms),
            y: (total?.[cle] as number[] | undefined) ?? [],
          }));
        zone.replaceChildren(
          ...(!total || total.t.length < 2
            ? [h('p', { class: 'aide vide' }, TEXTES.vide.serie)]
            : []),
          h(
            'div',
            { class: 'chiffres' },
            h(
              'div',
              {},
              h('span', { class: 'aide' }, 'Production du monde'),
              h('strong', { class: 'grand' }, `${nombreCourt(prod)} /jour`),
            ),
            h(
              'div',
              {},
              h('span', { class: 'aide' }, 'Consommation'),
              h('strong', { class: 'grand' }, `${nombreCourt(somme((l) => l.consommation))} /jour`),
            ),
            h(
              'div',
              {},
              h('span', { class: 'aide' }, 'Imports du reste du monde'),
              h('strong', { class: 'grand' }, `${nombreCourt(imp)} /jour`),
            ),
            h(
              'div',
              {},
              h('span', { class: 'aide' }, 'Exports vers le reste du monde'),
              h('strong', { class: 'grand' }, `${nombreCourt(somme((l) => l.exports))} /jour`),
            ),
          ),
          h('h3', {}, 'Offre et demande, tout le monde (unités par jour)'),
          graphique({
            series: courbes([
              ['Production', 'production', couleur(2)],
              ['Consommation', 'consommation', couleur(1)],
              ['Imports', 'imports', couleur(0)],
              ['Exports', 'exports', couleur(4)],
            ]),
            formatX,
            formatY: nombreCourt,
            description: `Production, consommation, imports et exports de ${nomBien(selection.bien)}`,
          }),
          h('h3', {}, 'Stock total'),
          graphique({
            series: courbes([['Stock', 'stock', couleur(3)]]),
            formatX,
            formatY: nombreCourt,
            description: `Stock total de ${nomBien(selection.bien)}`,
          }),
          h('h3', {}, 'Par ville (unités par jour)'),
          tableauTriable(
            [
              { titre: 'Ville', valeur: (l) => l.lieu },
              {
                titre: 'Production',
                valeur: (l) => l.production,
                afficher: (l) => nombreCourt(l.production),
              },
              {
                titre: 'Consommation',
                valeur: (l) => l.consommation,
                afficher: (l) => nombreCourt(l.consommation),
              },
              {
                titre: 'Imports',
                valeur: (l) => l.imports,
                afficher: (l) => nombreCourt(l.imports),
              },
              {
                titre: 'Exports',
                valeur: (l) => l.exports,
                afficher: (l) => nombreCourt(l.exports),
              },
              {
                titre: 'Solde',
                valeur: (l) => l.production + l.imports - l.consommation - l.exports,
                afficher: (l) => nombreCourt(l.production + l.imports - l.consommation - l.exports),
              },
              { titre: 'Stock', valeur: (l) => l.stock, afficher: (l) => nombreCourt(l.stock) },
            ],
            lignes,
            { colonne: 1, decroissant: true },
          ),
          h(
            'p',
            { class: 'aide' },
            'Imports et exports : échanges avec le reste du monde, qui comble les pénuries extrêmes et rachète les excédents. Solde : production et imports moins consommation et exports (le reste passe dans les stocks et les transports).',
          ),
          boutonCsv(
            `offre-demande-${selection.bien}-${selection.periode}.csv`,
            ['Date', 'Production', 'Consommation', 'Imports', 'Exports', 'Stock'],
            () =>
              (total?.t ?? []).map((t, i) => [
                dateHeure(ms(t)),
                total?.production[i] as number,
                total?.consommation[i] as number,
                total?.imports[i] as number,
                total?.exports[i] as number,
                total?.stock[i] as number,
              ]),
          ),
        );
      })
      .catch((e: unknown) => zone.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))));
  };
  charger();
  return h(
    'div',
    {},
    h('h2', {}, 'Offre et demande'),
    h('div', { class: 'outils' }, selecteurBien(charger), selecteurPeriode(charger)),
    zone,
  );
}
