/**
 * Phases de décision : chaque acteur (véhicule, entreprise, bien…) décide à son propre tick, décalé d'une
 * valeur déterministe calculée depuis son identifiant. Aucune horloge système, aucun aléa consommé : à chaque
 * tick, quelque chose bouge quelque part, sans que tous les acteurs se synchronisent.
 */

/** Décalage (en ticks) d'un acteur dans une période, fonction pure de son identifiant. */
export function decalage(id: number, periode: number): number {
  let h = Math.imul((id | 0) ^ 0x5bd1e995, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % Math.max(1, periode);
}

/** Vrai quand le tick est la phase de décision de l'acteur : (tick + décalage) modulo période = 0. */
export function estSaPhase(tick: number, id: number, periode: number): boolean {
  const p = Math.max(1, Math.round(periode));
  return (tick + decalage(id, p)) % p === 0;
}
