/** Générateur pseudo-aléatoire seedé (mulberry32). L'état est un simple entier sérialisable. */
export interface RngState {
  rng: number;
}

/** Mélange une graine entière pour obtenir un état initial bien réparti. */
export function seedToState(seed: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function createRng(seed: number): RngState {
  return { rng: seedToState(seed) };
}

/** Prochain nombre dans [0, 1). Modifie l'état. */
export function next(state: RngState): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Entier dans [min, max] inclus. */
export function nextInt(state: RngState, min: number, max: number): number {
  return min + Math.floor(next(state) * (max - min + 1));
}

/** Réel dans [min, max). */
export function nextRange(state: RngState, min: number, max: number): number {
  return min + next(state) * (max - min);
}

/** Approximation d'une loi normale centrée réduite (somme de trois uniformes). */
export function nextGauss(state: RngState): number {
  return (next(state) + next(state) + next(state) - 1.5) * 2;
}

/** Mélange de Fisher-Yates, sans modifier le tableau d'origine. */
export function shuffle<T>(state: RngState, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = nextInt(state, 0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
