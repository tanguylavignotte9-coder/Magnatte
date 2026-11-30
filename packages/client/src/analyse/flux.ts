import type { FluxPaire } from '@magnatte/shared';
import { messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { TEXTES } from '../jeu/ambiance.js';
import { nombreCourt } from '../jeu/format.js';
import * as api from './api.js';
import { nomBien, selecteurBien, selecteurPeriode, selection } from './selection.js';
import { boutonCsv, tableauTriable } from './tableau.js';

export function ecranFlux(jeu: Jeu): HTMLElement {
  const zone = h('div', {});
  const monde = jeu.etat.monde;
  const nom = (id: number): string => monde?.lieux[id]?.nom ?? '?';
  const charger = (): void => {
    zone.replaceChildren(h('p', { class: 'chargement' }, TEXTES.chargement.analyse));
    api
      .flux(selection.bien, selection.periode)
      .then((r) => {
        const jours = Math.max(r.jours, 1e-9);
        const table = (liste: FluxPaire[]): HTMLElement =>
          tableauTriable(
            [
              { titre: 'Départ', valeur: (l) => nom(l.origine) },
              { titre: 'Arrivée', valeur: (l) => nom(l.destination) },
              {
                titre: 'Quantité',
                valeur: (l) => l.quantite,
                afficher: (l) => nombreCourt(l.quantite),
              },
              {
                titre: 'Par jour',
                valeur: (l) => l.quantite / jours,
                afficher: (l) => nombreCourt(l.quantite / jours),
              },
              { titre: 'Expéditions', valeur: (l) => l.expeditions },
            ],
            liste,
            { colonne: 2, decroissant: true },
          );
        const surCarte = h(
          'button',
          {
            type: 'button',
            class: 'principal',
            onclick: () => {
              jeu.etat.surimpression = {
                libelle: `Courants de ${nomBien(selection.bien)}`,
                liaisons: r.liaisons,
              };
              location.hash = '#/carte';
            },
          },
          'Voir sur la carte',
        );
        zone.replaceChildren(
          h(
            'div',
            { class: 'chiffres' },
            h(
              'div',
              {},
              h('span', { class: 'aide' }, 'Part des imports du reste du monde'),
              h('strong', { class: 'grand' }, `${nombreCourt(r.partImports)} %`),
            ),
            h(
              'div',
              {},
              h('span', { class: 'aide' }, 'Courants enregistrés'),
              h('strong', { class: 'grand' }, r.paires.length),
            ),
          ),
          h(
            'p',
            { class: 'aide' },
            'La part des imports est celle du reste du monde dans l’approvisionnement (production locale plus imports).',
          ),
          h('h3', {}, 'Principaux courants entre villes'),
          h(
            'p',
            { class: 'aide' },
            'Marchandises acheminées par les transporteurs du réseau. Les mouvements des autres joueurs n’apparaissent pas : seuls leurs effets sur les prix se voient.',
          ),
          r.paires.length === 0
            ? h('p', { class: 'aide vide' }, TEXTES.vide.flux)
            : h('div', {}, table(r.paires), r.liaisons.length > 0 ? surCarte : null),
          h('h3', {}, 'Vos propres courants'),
          r.miens.length === 0
            ? h(
                'p',
                { class: 'aide' },
                'Vos camions n’ont encore transporté aucune cargaison de ce bien sur la période.',
              )
            : table(r.miens),
          boutonCsv(
            `flux-${selection.bien}-${selection.periode}.csv`,
            ['Départ', 'Arrivée', 'Quantité', 'Expéditions'],
            () =>
              r.paires.map((l) => [nom(l.origine), nom(l.destination), l.quantite, l.expeditions]),
          ),
        );
      })
      .catch((e: unknown) => zone.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e))));
  };
  charger();
  return h(
    'div',
    {},
    h('h2', {}, 'Flux de marchandises'),
    h('div', { class: 'outils' }, selecteurBien(charger), selecteurPeriode(charger)),
    zone,
  );
}
