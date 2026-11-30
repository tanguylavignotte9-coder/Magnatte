import type { CompteInfo } from '@magnatte/shared';
import { h } from '../dom.js';
import { vueEntrepots, vueProduction } from './actifs.js';
import { vueAnnuaire } from './annuaire.js';
import type { Jeu } from './etat.js';
import { vueMesSocietes } from './societe.js';

/** Vues de l'application « Entreprises » : clé d'URL et libellé. */
export const VUES_ENTREPRISES = [
  { cle: 'societes', libelle: 'Mes sociétés' },
  { cle: 'entrepots', libelle: 'Entrepôts' },
  { cle: 'production', libelle: 'Production' },
  { cle: 'annuaire', libelle: 'Annuaire' },
] as const;

export type VueEntreprises = (typeof VUES_ENTREPRISES)[number]['cle'];

/**
 * Application « Entreprises » : quatre vues (Mes sociétés, Entrepôts, Production, Annuaire). Sur PC, une barre
 * latérale à gauche du contenu ; sur mobile, une rangée d'onglets en haut.
 */
export function vueEntreprises(
  jeu: Jeu,
  compte: CompteInfo,
  sous: string,
  versLieu: (lieu: number) => void,
): HTMLElement {
  const [cleBrute, ficheBrute] = sous.split('/');
  const cle = VUES_ENTREPRISES.find((v) => v.cle === cleBrute)?.cle ?? 'societes';
  const ficheId = ficheBrute !== undefined && /^\d+$/.test(ficheBrute) ? Number(ficheBrute) : null;
  const contenu =
    cle === 'societes'
      ? vueMesSocietes(jeu, compte)
      : cle === 'entrepots'
        ? vueEntrepots(jeu)
        : cle === 'production'
          ? vueProduction(jeu)
          : vueAnnuaire(jeu, ficheId, versLieu);
  return h(
    'div',
    { class: 'app-entreprises' },
    h(
      'nav',
      { class: 'app-entreprises-nav', 'aria-label': 'Entreprises' },
      ...VUES_ENTREPRISES.map((v) =>
        h(
          'a',
          { href: `#/entreprises/${v.cle}`, ...(v.cle === cle ? { 'aria-current': 'page' } : {}) },
          v.libelle,
        ),
      ),
    ),
    h('div', { class: 'app-entreprises-contenu' }, contenu),
  );
}
