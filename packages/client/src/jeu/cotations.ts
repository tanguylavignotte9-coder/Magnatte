import { BIENS } from '@magnatte/shared';
import type { Jeu } from './etat.js';
import { favoris } from './favoris.js';
import { estVille } from './format.js';

export interface Cotation {
  id: string;
  nom: string;
  /** Prix moyen des villes. */
  prix: number;
  /** Variation du prix moyen depuis la veille (prix de la veille de chaque marché), en %. */
  variation: number;
}

/** Cotation de chaque bien : prix moyen des villes et variation du jour. */
export function toutesLesCotations(jeu: Jeu): Cotation[] {
  const monde = jeu.etat.monde;
  if (monde === null || !jeu.prete()) return [];
  const villes = monde.lieux.filter((l) => estVille(l.type));
  return BIENS.map((b, i) => {
    let prix = 0;
    let veille = 0;
    for (const v of villes) {
      const m = jeu.marche(v.id, i);
      prix += m?.prix ?? 0;
      veille += m?.prixHier ?? 0;
    }
    return {
      id: b.id,
      nom: b.nom,
      prix: prix / villes.length,
      variation: veille > 0 ? (prix / veille - 1) * 100 : 0,
    };
  });
}

/** Biens suivis dans le bandeau : les favoris, sinon les plus fortes variations du jour. */
export function cotationsSuivies(jeu: Jeu, max = 10): Cotation[] {
  const toutes = toutesLesCotations(jeu);
  const favs = favoris().biens;
  const choisies = toutes.filter((c) => favs.includes(c.id));
  if (choisies.length > 0) return choisies.slice(0, max);
  return [...toutes].sort((a, b) => Math.abs(b.variation) - Math.abs(a.variation)).slice(0, max);
}
