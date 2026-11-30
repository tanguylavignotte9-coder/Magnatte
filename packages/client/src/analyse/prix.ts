import {
  ecartEntreVilles,
  indexerSerie,
  tendance,
  variationPourcent,
  volatilite,
} from '@magnatte/shared';
import { messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { TEXTES } from '../jeu/ambiance.js';
import {
  dateHeure,
  ecartPourcent,
  euros,
  heureDeParis,
  jourDeParis,
  pourcentSigne,
} from '../jeu/format.js';
import * as api from './api.js';
import { estimerTrajet } from './estimation.js';
import { couleur, graphique } from './graphique.js';
import {
  indiceBien,
  lieuxParDefaut,
  nomBien,
  selecteurBien,
  selecteurPeriode,
  selecteurVilles,
  selection,
} from './selection.js';
import { boutonCsv, tableauTriable } from './tableau.js';

let indexe = false;

/** Opportunité du moment pour un bien : la ville la moins chère et la plus chère, transport déduit. */
function opportunite(jeu: Jeu): HTMLElement {
  const monde = jeu.etat.monde;
  const bien = indiceBien(selection.bien);
  if (monde === null) return h('div');
  const prix = monde.lieux.map((l) => jeu.marche(l.id, bien)?.prix ?? 0);
  const ecart = ecartEntreVilles(prix);
  if (ecart === null) return h('div');
  const est = estimerTrajet(jeu, ecart.iMin, ecart.iMax, bien);
  const net = est === null ? null : ecart.max - ecart.min - est.cout;
  return h(
    'div',
    { class: 'bloc' },
    h('strong', {}, 'Écart du moment'),
    h(
      'p',
      {},
      `Le moins cher : ${monde.lieux[ecart.iMin]?.nom} (${euros(ecart.min)}). Le plus cher : ${monde.lieux[ecart.iMax]?.nom} (${euros(ecart.max)}) — écart de ${pourcentSigne(ecart.pourcent)}.`,
    ),
    h(
      'p',
      { class: net === null ? 'aide' : net > 0 ? 'gain' : 'perte' },
      est === null
        ? 'Pas de route directe entre ces deux villes : trajet impossible en camion.'
        : `Après transport (${euros(est.cout)} par unité, ${Math.round(est.minutes)} min de route), gain estimé : ${net !== null && net > 0 ? '+' : '−'}${euros(Math.abs(net ?? 0))} par unité.`,
    ),
  );
}

export function ecranPrix(jeu: Jeu): HTMLElement {
  if (selection.lieux.length === 0) selection.lieux = lieuxParDefaut(jeu);
  const zone = h('div', { class: 'analyse-zone' });
  const regles = jeu.etat.regles;
  const monde = jeu.etat.monde;

  const charger = (): void => {
    zone.replaceChildren(h('p', { class: 'chargement' }, TEXTES.chargement.analyse));
    if (selection.lieux.length === 0) {
      zone.replaceChildren(h('p', { class: 'aide vide' }, TEXTES.vide.selection));
      return;
    }
    const bien = selection.bien;
    api
      .series(bien, selection.lieux, selection.periode)
      .then((r) => {
        const base = regles?.prixBase[indiceBien(bien)] ?? 0;
        const pasDeDonnees = r.series.every((s) => s.t.length < 2);
        const ms = (t: number): number => r.origineMs + t * 60_000;
        const long = selection.periode === '24h';
        const cases = r.series.map((s, i) => ({
          s,
          nom: monde?.lieux[s.lieu]?.nom ?? '?',
          couleur: couleur(i),
          y: indexe ? indexerSerie(s.prix, base > 0 ? base : undefined) : s.prix,
        }));
        const bascule = h(
          'label',
          { class: 'case' },
          h('input', { type: 'checkbox', ...(indexe ? { checked: true } : {}) }),
          'Indice : base 100 = prix de base',
        );
        bascule.querySelector('input')?.addEventListener('change', (e) => {
          indexe = (e.target as HTMLInputElement).checked;
          charger();
        });
        const lignes = cases.map((c) => ({
          lieu: c.nom,
          prix: c.s.prix.at(-1) ?? 0,
          variation: variationPourcent(c.s.prix),
          volatilite: volatilite(c.s.prix),
          tendance: tendance(c.s.prix),
          stock: c.s.stock.at(-1) ?? 0,
        }));
        zone.replaceChildren(
          ...(pasDeDonnees ? [h('p', { class: 'aide vide' }, TEXTES.vide.serie)] : []),
          graphique({
            series: cases.map((c) => ({
              nom: c.nom,
              couleur: c.couleur,
              x: c.s.t.map(ms),
              y: c.y,
            })),
            formatX: (x) =>
              long ? heureDeParis(x) : `${jourDeParis(x)} ${heureDeParis(x).slice(-5)}`,
            formatY: (y) => (indexe ? y.toFixed(0) : euros(y)),
            reperes: indexe
              ? [{ y: 100, libelle: 'base' }]
              : base > 0
                ? [{ y: base, libelle: 'prix de base' }]
                : [],
            description: `Prix de ${nomBien(bien)} dans ${cases.map((c) => c.nom).join(', ')}`,
          }),
          bascule,
          tableauTriable(
            [
              { titre: 'Ville', valeur: (l) => l.lieu },
              { titre: 'Prix', valeur: (l) => l.prix, afficher: (l) => euros(l.prix) },
              {
                titre: 'Écart au prix de base',
                valeur: (l) => l.prix / (base || 1),
                afficher: (l) => ecartPourcent(l.prix / (base || 1)),
              },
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
              {
                titre: 'Tendance',
                valeur: (l) => l.tendance.pourcent,
                afficher: (l) =>
                  l.tendance.sens === 'hausse'
                    ? '↗ hausse'
                    : l.tendance.sens === 'baisse'
                      ? '↘ baisse'
                      : '→ stable',
              },
              { titre: 'Stock', valeur: (l) => l.stock },
            ],
            lignes,
          ),
          boutonCsv(
            `prix-${bien}-${selection.periode}.csv`,
            ['Ville', 'Date', 'Prix', 'Stock'],
            () =>
              r.series.flatMap((s) =>
                s.t.map((t, i) => [
                  monde?.lieux[s.lieu]?.nom ?? '',
                  dateHeure(ms(t)),
                  s.prix[i] as number,
                  s.stock[i] as number,
                ]),
              ),
          ),
        );
      })
      .catch((e: unknown) => zone.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))));
  };
  const intro = h('div', {});
  const rafraichirIntro = (): void => intro.replaceChildren(opportunite(jeu));
  rafraichirIntro();
  const bien = selecteurBien(() => {
    rafraichirIntro();
    charger();
  });
  charger();
  return h(
    'div',
    {},
    h('h2', {}, 'Prix'),
    h('div', { class: 'outils' }, bien, selecteurPeriode(charger)),
    selecteurVilles(jeu, charger),
    intro,
    zone,
  );
}
