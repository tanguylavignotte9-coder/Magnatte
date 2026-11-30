import { BIENS, ecartEntreVilles } from '@magnatte/shared';
import type { CompteInfo } from '@magnatte/shared';
import { estimerTrajet } from '../analyse/estimation.js';
import { selection } from '../analyse/selection.js';
import { h } from '../dom.js';
import { TEXTES } from './ambiance.js';
import { toutesLesCotations } from './cotations.js';
import type { Jeu } from './etat.js';
import { favoris } from './favoris.js';
import { carteObjectifs } from './visite.js';
import { estVille, euros, heureDeParis, pourcentSigne } from './format.js';

/** Les écrans d'analyse s'ouvrent sur le bien touché. */
const ouvrirBien = (id: string): void => {
  selection.bien = id;
};

const carte = (titre: string, ...enfants: (Node | string | null)[]): HTMLElement =>
  h('section', { class: 'bloc tuile' }, h('strong', {}, titre), ...enfants);

/** Tableau de bord d'accueil : finances, flotte, favoris, plus fortes variations et écarts à surveiller. */
export function vueAccueil(jeu: Jeu, compte: CompteInfo): HTMLElement {
  const monde = jeu.etat.monde;
  const societes = jeu.etat.joueur?.societes ?? [];
  const vehicules = jeu.vehicules();
  const enRoute = vehicules.filter((v) => v.trajet !== null);
  const prochaine = enRoute.map((v) => v.arriveeMs ?? Infinity).sort((a, b) => a - b)[0];
  const cotes = toutesLesCotations(jeu);
  const tri = [...cotes].sort((a, b) => b.variation - a.variation);
  const favs = favoris();
  const ligneCote = (c: (typeof cotes)[number]): HTMLElement =>
    h(
      'li',
      {},
      h('a', { href: '#/analyses/prix', onclick: () => ouvrirBien(c.id) }, c.nom),
      ' ',
      euros(c.prix),
      ' ',
      h('strong', { class: c.variation >= 0 ? 'gain' : 'perte' }, pourcentSigne(c.variation)),
    );

  // Écarts à surveiller : meilleurs gains nets estimés (camion) entre deux villes.
  const ecarts =
    monde === null
      ? []
      : BIENS.flatMap((b, i) => {
          const prix = monde.lieux.map((l) => jeu.marche(l.id, i)?.prix ?? 0);
          const e = ecartEntreVilles(prix);
          const est =
            e === null || e.iMin === e.iMax ? null : estimerTrajet(jeu, e.iMin, e.iMax, i);
          return e === null || est === null
            ? []
            : [
                {
                  nom: b.nom,
                  de: monde.lieux[e.iMin]?.nom ?? '',
                  vers: monde.lieux[e.iMax]?.nom ?? '',
                  net: e.max - e.min - est.cout,
                },
              ];
        })
          .sort((a, b) => b.net - a.net)
          .slice(0, 3);

  const villesFavorites = (monde?.lieux ?? []).filter(
    (l) => favs.lieux.includes(l.id) && estVille(l.type),
  );
  const biensFavoris = cotes.filter((c) => favs.biens.includes(c.id));

  return h(
    'section',
    { class: 'vue vue-large' },
    h('h2', {}, TEXTES.accueil.titre),
    h(
      'p',
      { class: 'aide' },
      `${TEXTES.application.signature}. ${TEXTES.accueil.bonjour} ${compte.nom}.`,
    ),
    h(
      'div',
      { class: 'tuiles' },
      carteObjectifs(jeu),
      carte(
        TEXTES.accueil.finances,
        ...societes.map((s) =>
          h(
            'p',
            {},
            `${s.nom} : `,
            h('strong', {}, euros(s.tresorerie)),
            h('span', { class: 'aide' }, ` · valeur nette ${euros(s.valeurNette)}`),
          ),
        ),
      ),
      carte(
        TEXTES.accueil.flotte,
        vehicules.length === 0
          ? h('p', { class: 'aide' }, TEXTES.accueil.aucun_camion)
          : h(
              'p',
              {},
              `${vehicules.length} véhicule${vehicules.length > 1 ? 's' : ''} · ${enRoute.length} en route`,
              prochaine !== undefined && Number.isFinite(prochaine)
                ? h(
                    'span',
                    { class: 'aide' },
                    ` · prochaine arrivée à ${heureDeParis(prochaine, jeu.instantEstime())}`,
                  )
                : null,
            ),
        h('a', { class: 'bouton', href: '#/vehicules' }, 'Ouvrir la flotte'),
      ),
      carte(
        TEXTES.accueil.favoris,
        biensFavoris.length + villesFavorites.length === 0
          ? h('p', { class: 'aide' }, TEXTES.accueil.aide_favoris)
          : h(
              'ul',
              { class: 'liste-simple' },
              ...biensFavoris.map(ligneCote),
              ...villesFavorites.map((l) =>
                h(
                  'li',
                  {},
                  h(
                    'a',
                    {
                      href: '#/carte',
                      onclick: () => {
                        jeu.etat.lieu = l.id;
                      },
                    },
                    l.nom,
                  ),
                ),
              ),
            ),
      ),
      carte(
        TEXTES.accueil.variations,
        h('p', { class: 'aide' }, TEXTES.accueil.hausses),
        h('ul', { class: 'liste-simple' }, ...tri.slice(0, 3).map(ligneCote)),
        h('p', { class: 'aide' }, TEXTES.accueil.baisses),
        h('ul', { class: 'liste-simple' }, ...tri.slice(-3).reverse().map(ligneCote)),
      ),
      carte(
        TEXTES.accueil.opportunites,
        h(
          'ul',
          { class: 'liste-simple' },
          ...ecarts.map((e) =>
            h(
              'li',
              {},
              `${e.nom} : ${e.de} → ${e.vers} `,
              h(
                'strong',
                { class: e.net >= 0 ? 'gain' : 'perte' },
                `${e.net >= 0 ? '+' : '−'}${euros(Math.abs(e.net))}`,
              ),
              h('span', { class: 'aide' }, ' par unité, transport déduit'),
            ),
          ),
        ),
        h('a', { class: 'bouton', href: '#/analyses/classements' }, 'Tous les classements'),
      ),
    ),
  );
}
