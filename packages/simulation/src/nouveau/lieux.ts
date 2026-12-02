import type { Carte, Lieu } from './types.js';

export const estVille = (l: Lieu): boolean =>
  l.type === 'megalopole' || l.type === 'grande_ville' || l.type === 'ville';

/**
 * Ville de rattachement de chaque lieu : une ville se rattache à elle-même ; un site se rattache à la ville
 * la plus proche (distance sur la carte) de la même masse terrestre. Égalités : identifiant le plus petit.
 */
export function calculerRattachement(carte: Carte): number[] {
  const villes = carte.lieux.filter(estVille);
  return carte.lieux.map((l) => {
    if (estVille(l)) return l.id;
    let meilleur = -1;
    let dMin = Infinity;
    for (const v of villes) {
      if (v.masse !== l.masse) continue;
      const d = Math.hypot(v.x - l.x, v.y - l.y);
      if (d < dMin) {
        dMin = d;
        meilleur = v.id;
      }
    }
    return meilleur;
  });
}
