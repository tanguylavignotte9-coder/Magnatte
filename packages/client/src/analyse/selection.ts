import { BIENS, PERIODES, type Periode } from '@magnatte/shared';
import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';
import { basculerBien, favoris } from '../jeu/favoris.js';
import { LIBELLES_TYPES } from '../jeu/format.js';

/** Sélection partagée entre les écrans d'analyse : un bien, des villes, une période. */
export interface Selection {
  bien: string;
  lieux: number[];
  periode: Periode;
}

export const selection: Selection = { bien: BIENS[0]?.id ?? 'ble', lieux: [], periode: '7j' };
const LIBELLES_PERIODES: Record<Periode, string> = {
  '24h': '24 h',
  '7j': '7 jours',
  '30j': '30 jours',
  tout: 'Tout',
};
export const MAX_VILLES = 8;

/** Villes par défaut : les favorites, sinon la mégalopole et deux autres grandes villes. */
export function lieuxParDefaut(jeu: Jeu): number[] {
  const monde = jeu.etat.monde;
  if (monde === null) return [];
  const favs = favoris().lieux.filter((l) => l < monde.lieux.length);
  if (favs.length > 0) return favs.slice(0, MAX_VILLES);
  const ordre = ['megalopole', 'grande_ville', 'ville'];
  return [...monde.lieux]
    .sort((a, b) => ordre.indexOf(a.type) - ordre.indexOf(b.type) || b.habitants - a.habitants)
    .slice(0, 3)
    .map((l) => l.id);
}

export const nomBien = (id: string): string => BIENS.find((b) => b.id === id)?.nom ?? id;
export const indiceBien = (id: string): number => BIENS.findIndex((b) => b.id === id);

/** Sélecteur de bien (avec étoile de favori). */
export function selecteurBien(rappel: () => void): HTMLElement {
  const choix = h(
    'select',
    { 'aria-label': 'Bien' },
    ...BIENS.map((b) => h('option', { value: b.id, selected: b.id === selection.bien }, b.nom)),
  );
  const etoile = h(
    'button',
    { type: 'button', class: 'etoile', 'aria-label': 'Épingler ce bien' },
    '☆',
  );
  const majEtoile = (): void => {
    const f = favoris().biens.includes(selection.bien);
    etoile.textContent = f ? '★' : '☆';
    etoile.setAttribute('aria-pressed', String(f));
  };
  choix.addEventListener('change', () => {
    selection.bien = choix.value;
    majEtoile();
    rappel();
  });
  etoile.addEventListener('click', () => {
    basculerBien(selection.bien);
    majEtoile();
  });
  majEtoile();
  return h(
    'div',
    { class: 'champ' },
    h('span', {}, 'Bien'),
    h('div', { class: 'quantite' }, choix, etoile),
  );
}

/** Boutons de période : 24 h, 7 jours, 30 jours, tout. */
export function selecteurPeriode(rappel: () => void): HTMLElement {
  const boutons = PERIODES.map((p) =>
    h(
      'button',
      {
        type: 'button',
        class: p === selection.periode ? 'principal' : '',
        'aria-pressed': String(p === selection.periode),
        onclick: () => {
          selection.periode = p;
          for (const [i, b] of boutons.entries()) {
            const actif = PERIODES[i] === p;
            b.classList.toggle('principal', actif);
            b.setAttribute('aria-pressed', String(actif));
          }
          rappel();
        },
      },
      LIBELLES_PERIODES[p],
    ),
  );
  return h(
    'div',
    { class: 'champ' },
    h('span', {}, 'Période'),
    h('div', { class: 'groupe-boutons', role: 'group', 'aria-label': 'Période' }, ...boutons),
  );
}

/** Choix de villes (au plus `MAX_VILLES`) dans un menu repliable. */
export function selecteurVilles(jeu: Jeu, rappel: () => void): HTMLElement {
  const monde = jeu.etat.monde;
  const resume = h('summary', {});
  const liste = h('div', { class: 'cases' });
  const majResume = (): void => {
    resume.textContent = `Villes : ${selection.lieux.map((l) => monde?.lieux[l]?.nom ?? '').join(', ') || 'aucune'}`;
  };
  for (const l of monde?.lieux ?? []) {
    const c = h('input', {
      type: 'checkbox',
      ...(selection.lieux.includes(l.id) ? { checked: true } : {}),
    });
    c.addEventListener('change', () => {
      const deja = selection.lieux.includes(l.id);
      if (c.checked && !deja) {
        if (selection.lieux.length >= MAX_VILLES) {
          c.checked = false;
          return;
        }
        selection.lieux = [...selection.lieux, l.id];
      } else if (!c.checked) selection.lieux = selection.lieux.filter((x) => x !== l.id);
      majResume();
      rappel();
    });
    liste.append(
      h(
        'label',
        { class: 'case' },
        c,
        `${l.nom} `,
        h('span', { class: 'aide' }, LIBELLES_TYPES[l.type] ?? ''),
      ),
    );
  }
  majResume();
  return h(
    'details',
    { class: 'bloc' },
    resume,
    h('p', { class: 'aide' }, `Jusqu’à ${MAX_VILLES} villes superposées.`),
    liste,
  );
}
