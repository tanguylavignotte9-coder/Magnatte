import { BIENS, type ReponseIndices } from '@magnatte/shared';
import { messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { TEXTES } from '../jeu/ambiance.js';
import { heureDeParis, jourDeParis, pourcentSigne } from '../jeu/format.js';
import * as api from './api.js';
import { couleur, graphique } from './graphique.js';
import { selecteurPeriode, selection } from './selection.js';
import { boutonCsv, tableauTriable } from './tableau.js';

const NOMS_CATEGORIES: Record<number, string> = {
  1: 'Matières premières',
  2: 'Biens intermédiaires',
  3: 'Biens finis',
};

function nom(id: string): string {
  return BIENS.find((b) => b.id === id)?.nom ?? id;
}

function resume(r: ReponseIndices, jeu: Jeu): HTMLElement {
  const ms = (t: number): number => r.origineMs + t * 60_000;
  const long = selection.periode === '24h';
  const formatX = (x: number): string =>
    long ? heureDeParis(x) : `${jourDeParis(x)} ${heureDeParis(x).slice(-5)}`;
  const variation = (s: number[]): number => ((s.at(-1) ?? 100) / (s[0] || 100) - 1) * 100;
  const villes = r.villes
    .map((v) => ({
      v,
      lieu: jeu.etat.monde?.lieux[v.lieu]?.nom ?? '?',
      actuel: v.serie.at(-1) ?? 100,
      variation: variation(v.serie),
    }))
    .sort((a, b) => b.actuel - a.actuel);
  const tri = [...r.biens].sort((a, b) => b.variation - a.variation);
  const lignesBiens = tri.map((b) => ({
    nom: nom(b.bien),
    variation: b.variation,
    volatilite: b.volatilite,
  }));
  const court = (titre: string, liste: typeof lignesBiens): HTMLElement =>
    h(
      'div',
      { class: 'bloc' },
      h('strong', {}, titre),
      h(
        'ol',
        { class: 'classement' },
        ...liste.map((l) =>
          h(
            'li',
            {},
            `${l.nom} `,
            h('strong', { class: l.variation >= 0 ? 'gain' : 'perte' }, pourcentSigne(l.variation)),
          ),
        ),
      ),
    );
  return h(
    'div',
    {},
    h('h3', {}, 'Panier des ménages et catégories'),
    h(
      'p',
      { class: 'aide' },
      'Indice base 100 = prix de base : 100 signifie que les prix sont à leur niveau normal. Le panier est pondéré par la consommation des ménages.',
    ),
    graphique({
      series: [
        { nom: 'Panier des ménages', couleur: couleur(0), x: r.t.map(ms), y: r.panier },
        ...r.categories.map((c, i) => ({
          nom: NOMS_CATEGORIES[c.niveau] ?? '',
          couleur: couleur(i + 1),
          x: r.t.map(ms),
          y: c.serie,
        })),
      ],
      formatX,
      formatY: (y) => y.toFixed(0),
      reperes: [{ y: 100, libelle: 'base' }],
      description: 'Indices de prix du panier et des catégories de biens',
    }),
    h('h3', {}, 'Indice du panier par ville'),
    tableauTriable(
      [
        { titre: 'Ville', valeur: (l) => l.lieu },
        {
          titre: 'Indice',
          valeur: (l) => l.actuel,
          afficher: (l) => l.actuel.toFixed(1).replace('.', ','),
        },
        {
          titre: 'Variation',
          valeur: (l) => l.variation,
          afficher: (l) => pourcentSigne(l.variation),
        },
      ],
      villes,
      { colonne: 1, decroissant: true },
    ),
    h('h3', {}, 'Hausses et baisses des biens'),
    h(
      'div',
      { class: 'deux-colonnes' },
      court(
        'Plus fortes hausses',
        tri
          .slice(0, 5)
          .map((b) => ({ nom: nom(b.bien), variation: b.variation, volatilite: b.volatilite })),
      ),
      court(
        'Plus fortes baisses',
        tri
          .slice(-5)
          .reverse()
          .map((b) => ({ nom: nom(b.bien), variation: b.variation, volatilite: b.volatilite })),
      ),
    ),
    tableauTriable(
      [
        { titre: 'Bien', valeur: (l) => l.nom },
        {
          titre: 'Variation',
          valeur: (l) => l.variation,
          afficher: (l) => pourcentSigne(l.variation),
        },
        {
          titre: 'Volatilité',
          valeur: (l) => l.volatilite,
          afficher: (l) => `${l.volatilite.toFixed(1).replace('.', ',')} %`,
        },
      ],
      lignesBiens,
      { colonne: 1, decroissant: true },
    ),
    boutonCsv(
      `indices-${selection.periode}.csv`,
      ['Date', 'Panier', ...r.categories.map((c) => NOMS_CATEGORIES[c.niveau] ?? '')],
      () =>
        r.t.map((t, i) => [
          new Date(ms(t)).toISOString(),
          r.panier[i] as number,
          ...r.categories.map((c) => c.serie[i] as number),
        ]),
    ),
  );
}

export function ecranIndices(jeu: Jeu): HTMLElement {
  const zone = h('div', {});
  const charger = (): void => {
    zone.replaceChildren(h('p', { class: 'chargement' }, TEXTES.chargement.analyse));
    api
      .indices(selection.periode)
      .then((r) =>
        zone.replaceChildren(
          r.t.length < 2 ? h('p', { class: 'aide vide' }, TEXTES.vide.serie) : resume(r, jeu),
        ),
      )
      .catch((e: unknown) => zone.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))));
  };
  charger();
  return h(
    'div',
    {},
    h('h2', {}, 'Indices'),
    h('div', { class: 'outils' }, selecteurPeriode(charger)),
    zone,
  );
}
