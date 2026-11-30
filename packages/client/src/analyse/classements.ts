import { BIENS, ecartEntreVilles, indicePanier, type ReponseIndices } from '@magnatte/shared';
import { messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { TEXTES } from '../jeu/ambiance.js';
import { estVille, euros, pourcentSigne } from '../jeu/format.js';
import * as api from './api.js';
import { estimerTrajet } from './estimation.js';
import { selecteurPeriode, selection } from './selection.js';
import { boutonCsv, tableauTriable } from './tableau.js';

/** Ouvre l'écran des prix sur un bien et une ou deux villes. */
function voirPrix(bien: string, lieux: number[]): void {
  selection.bien = bien;
  selection.lieux = lieux;
  location.hash = '#/analyses/prix';
}

export function ecranClassements(jeu: Jeu): HTMLElement {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  if (monde === null || regles === null) return h('div');
  const villes = monde.lieux.filter((l) => estVille(l.type));

  // Villes les plus chères : indice du panier actuel (base 100 = prix de base).
  const lignesVilles = villes.map((l) => {
    const prix = BIENS.map((_, b) => jeu.marche(l.id, b)?.prix ?? 0);
    return { lieu: l.nom, id: l.id, indice: indicePanier(prix, regles.prixBase, regles.paniers) };
  });

  // Écarts entre villes par bien, avec le gain net estimé après transport.
  const lignesEcarts = BIENS.flatMap((b, i) => {
    const prix = monde.lieux.map((l) => jeu.marche(l.id, i)?.prix ?? 0);
    const e = ecartEntreVilles(prix);
    if (e === null || e.iMin === e.iMax) return [];
    const est = estimerTrajet(jeu, e.iMin, e.iMax, i);
    return [
      {
        bien: b.nom,
        id: b.id,
        de: monde.lieux[e.iMin]?.nom ?? '',
        iDe: e.iMin,
        vers: monde.lieux[e.iMax]?.nom ?? '',
        iVers: e.iMax,
        ecart: e.pourcent,
        net: est === null ? Number.NEGATIVE_INFINITY : e.max - e.min - est.cout,
        route: est !== null,
      },
    ];
  });

  const zoneVolatilite = h('div', {}, h('p', { class: 'chargement' }, TEXTES.chargement.analyse));
  const chargerVolatilite = (): void => {
    zoneVolatilite.replaceChildren(h('p', { class: 'chargement' }, TEXTES.chargement.analyse));
    api
      .indices(selection.periode)
      .then((r: ReponseIndices) =>
        zoneVolatilite.replaceChildren(
          tableauTriable(
            [
              { titre: 'Bien', valeur: (l) => l.nom },
              {
                titre: 'Volatilité',
                valeur: (l) => l.volatilite,
                afficher: (l) => `${l.volatilite.toFixed(1).replace('.', ',')} %`,
              },
              {
                titre: 'Variation',
                valeur: (l) => l.variation,
                afficher: (l) => pourcentSigne(l.variation),
              },
              {
                titre: 'Détail',
                valeur: () => '',
                afficher: (l) =>
                  h(
                    'button',
                    { type: 'button', onclick: () => voirPrix(l.id, selection.lieux) },
                    'Prix',
                  ),
              },
            ],
            r.biens.map((b) => ({
              nom: BIENS.find((x) => x.id === b.bien)?.nom ?? b.bien,
              id: b.bien,
              volatilite: b.volatilite,
              variation: b.variation,
            })),
            { colonne: 1, decroissant: true },
          ),
        ),
      )
      .catch((e: unknown) =>
        zoneVolatilite.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))),
      );
  };
  chargerVolatilite();

  return h(
    'div',
    {},
    h('h2', {}, 'Classements'),
    h('h3', {}, 'Plus gros écarts entre villes'),
    h(
      'p',
      { class: 'aide' },
      'Pour chaque bien : la ville la moins chère, la plus chère, et le gain net estimé par unité une fois le transport en camion déduit (location répartie sur le trajet). Touchez « Prix » pour voir l’historique des deux villes.',
    ),
    tableauTriable(
      [
        { titre: 'Bien', valeur: (l) => l.bien },
        { titre: 'Acheter à', valeur: (l) => l.de },
        { titre: 'Vendre à', valeur: (l) => l.vers },
        { titre: 'Écart', valeur: (l) => l.ecart, afficher: (l) => pourcentSigne(l.ecart) },
        {
          titre: 'Gain net par unité',
          valeur: (l) => l.net,
          afficher: (l) =>
            l.route ? `${l.net >= 0 ? '+' : '−'}${euros(Math.abs(l.net))}` : 'pas de route',
        },
        {
          titre: 'Détail',
          valeur: () => '',
          afficher: (l) =>
            h(
              'button',
              { type: 'button', onclick: () => voirPrix(l.id, [l.iDe, l.iVers]) },
              'Prix',
            ),
        },
      ],
      lignesEcarts,
      { colonne: 4, decroissant: true },
    ),
    boutonCsv(
      'ecarts-entre-villes.csv',
      ['Bien', 'Acheter à', 'Vendre à', 'Écart %', 'Gain net par unité'],
      () =>
        lignesEcarts.map((l) => [
          l.bien,
          l.de,
          l.vers,
          Math.round(l.ecart * 10) / 10,
          Number.isFinite(l.net) ? Math.round(l.net * 100) / 100 : '',
        ]),
    ),
    h('h3', {}, 'Villes les plus chères et les moins chères'),
    h('p', { class: 'aide' }, 'Indice du panier des ménages, base 100 = prix de base.'),
    tableauTriable(
      [
        { titre: 'Ville', valeur: (l) => l.lieu },
        {
          titre: 'Indice du panier',
          valeur: (l) => l.indice,
          afficher: (l) => l.indice.toFixed(1).replace('.', ','),
        },
      ],
      lignesVilles,
      { colonne: 1, decroissant: true },
    ),
    h('h3', {}, 'Biens les plus volatils'),
    h('div', { class: 'outils' }, selecteurPeriode(chargerVolatilite)),
    zoneVolatilite,
  );
}
