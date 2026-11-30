import { BIENS } from '@magnatte/shared';
import { h } from '../dom.js';
import type { Jeu } from './etat.js';
import { decimal, ecartPourcent, euros, duree, km } from './format.js';

let bienChoisi = 0;
let origineChoisie: number | null = null;

/** Comparateur : pour un bien, prix par ville et coût de transport estimé depuis une ville d'origine. */
export function vueMarches(jeu: Jeu, versLieu: (lieu: number) => void): HTMLElement {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  if (monde === null || regles === null) return h('div');
  const origineParDefaut =
    jeu.etat.lieu ??
    jeu.vehicules().find((v) => v.trajet === null)?.lieu ??
    monde.lieux.find((l) => l.type === 'megalopole')?.id ??
    0;
  const origine = origineChoisie ?? origineParDefaut;

  const choixBien = h(
    'select',
    { 'aria-label': 'Bien' },
    ...BIENS.map((b, i) => h('option', { value: i, selected: i === bienChoisi }, b.nom)),
  );
  const choixOrigine = h(
    'select',
    { 'aria-label': 'Ville de départ' },
    ...monde.lieux.map((l) => h('option', { value: l.id, selected: l.id === origine }, l.nom)),
  );
  const corps = h('div', { class: 'comparateur' });

  const dessiner = (): void => {
    const bien = Number(choixBien.value);
    const depart = Number(choixOrigine.value);
    bienChoisi = bien;
    origineChoisie = depart;
    corps.replaceChildren();
    const marcheDepart = jeu.marche(depart, bien);
    const volume = regles.volumes[bien] ?? 1;
    const unitesParCamion = regles.vehicules.route.capacite / volume;
    const lignes = monde.lieux.flatMap((l) => {
      const m = jeu.marche(l.id, bien);
      if (m === null) return [];
      const distance = monde.routeKm[depart]?.[l.id] ?? null;
      const minutes =
        distance === null ? null : Math.round((distance / regles.vehicules.route.vitesse) * 60);
      // Coût du camion pendant le trajet, réparti sur ce qu'il peut porter (location au jour).
      const carburant =
        (distance ?? 0) *
        regles.vehicules.route.consoCarburant *
        (jeu.marche(depart, regles.carburant)?.prix ?? 0);
      const cout =
        minutes === null
          ? null
          : ((regles.vehicules.route.locationJour * minutes) / 1440 + carburant) / unitesParCamion;
      const gain =
        marcheDepart !== null && cout !== null && l.id !== depart
          ? m.prix - marcheDepart.prix - cout
          : null;
      return [{ l, m, distance, minutes, cout, gain }];
    });
    lignes.sort((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity));
    corps.append(
      h(
        'p',
        { class: 'aide' },
        `Un camion porte ${decimal(unitesParCamion)} unités de ce bien. Le coût de transport estimé répartit la location d’un camion sur la durée du trajet ; le gain estimé est l’écart de prix moins ce coût (avant l’effet de vos propres ventes sur le prix).`,
      ),
    );
    for (const r of lignes) {
      const base = regles.prixBase[bien] ?? 0;
      corps.append(
        h(
          'button',
          {
            type: 'button',
            class: `comparateur-ligne${r.l.id === depart ? ' depart' : ''}`,
            onclick: () => versLieu(r.l.id),
          },
          h(
            'span',
            { class: 'cl-nom' },
            h('strong', {}, r.l.nom),
            h(
              'span',
              { class: 'aide' },
              r.l.id === depart
                ? 'Ville de départ'
                : r.distance === null
                  ? 'Aucune route depuis le départ'
                  : `${km(r.distance)} · ${duree(r.minutes ?? 0)}`,
            ),
          ),
          h(
            'span',
            { class: 'cl-prix' },
            h('strong', {}, euros(r.m.prix)),
            h(
              'span',
              { class: 'aide' },
              ecartPourcent(base > 0 ? r.m.prix / base : 1),
              ` · stock ${decimal(r.m.stock)}`,
            ),
          ),
          h(
            'span',
            { class: `cl-gain ${r.gain === null ? '' : r.gain > 0 ? 'gain' : 'perte'}` },
            r.gain === null ? '—' : `${r.gain > 0 ? '+' : '−'}${euros(Math.abs(r.gain))}`,
            h(
              'span',
              { class: 'aide' },
              r.cout === null || r.l.id === depart ? '' : `transport ${euros(r.cout)}`,
            ),
          ),
        ),
      );
    }
  };
  choixBien.addEventListener('change', dessiner);
  choixOrigine.addEventListener('change', dessiner);
  dessiner();

  return h(
    'section',
    { class: 'vue' },
    h('h2', {}, 'Comparateur de prix'),
    h(
      'div',
      { class: 'outils' },
      h('label', { class: 'champ' }, h('span', {}, 'Bien'), choixBien),
      h('label', { class: 'champ' }, h('span', {}, 'Départ'), choixOrigine),
    ),
    h(
      'p',
      { class: 'aide' },
      'Gain estimé par unité transportée, par ville d’arrivée ; les meilleures occasions sont en haut.',
    ),
    corps,
  );
}
