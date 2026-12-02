import type { Carte, Mode } from './types.js';

/**
 * Distances et trajets, un seul mode par trajet : terre = routes de la même masse terrestre, eau = liaison
 * maritime directe entre deux ports, air = liaison aérienne directe entre deux aéroports. Pas de chaîne
 * multimodale. Fonction de la carte seulement (mise en cache par carte).
 */
export interface TableRoutes {
  n: number;
  /** Distance routière (km) entre deux lieux, `Infinity` si aucune route. */
  terre: Float64Array;
  /** Lieu suivant sur le plus court chemin routier (-1 si aucun). */
  suivant: Int32Array;
  /** Distance (km) des liaisons directes par mode (index : o × n + d), 0 si aucune. */
  eau: Float64Array;
  air: Float64Array;
}

const cache = new Map<string, TableRoutes>();

const cleCarte = (c: Carte): string =>
  `${c.graine}:${c.lieux.length}:${c.liaisons.length}:${c.liaisons.reduce((s, l) => s + l.km, 0)}`;

export function tableRoutes(carte: Carte): TableRoutes {
  const cle = cleCarte(carte);
  const connue = cache.get(cle);
  if (connue !== undefined) return connue;
  const n = carte.lieux.length;
  const terre = new Float64Array(n * n).fill(Infinity);
  const suivant = new Int32Array(n * n).fill(-1);
  const eau = new Float64Array(n * n);
  const air = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    terre[i * n + i] = 0;
    suivant[i * n + i] = i;
  }
  for (const l of carte.liaisons) {
    if (l.mode === 'terre') {
      for (const [u, v] of [
        [l.a, l.b],
        [l.b, l.a],
      ] as const) {
        if (l.km < terre[u * n + v]) {
          terre[u * n + v] = l.km;
          suivant[u * n + v] = v;
        }
      }
    } else {
      const t = l.mode === 'eau' ? eau : air;
      t[l.a * n + l.b] = l.km;
      t[l.b * n + l.a] = l.km;
    }
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++) {
      const ik = terre[i * n + k];
      if (ik === Infinity) continue;
      for (let j = 0; j < n; j++) {
        const via = ik + terre[k * n + j];
        if (via < terre[i * n + j]) {
          terre[i * n + j] = via;
          suivant[i * n + j] = suivant[i * n + k];
        }
      }
    }
  const table = { n, terre, suivant, eau, air };
  if (cache.size > 8) cache.clear();
  cache.set(cle, table);
  return table;
}

/** Distance (km) d'un trajet à un seul mode, ou `null` si ce mode ne relie pas les deux lieux. */
export function distanceMode(t: TableRoutes, o: number, d: number, mode: Mode): number | null {
  if (o === d) return 0;
  const v = (mode === 'terre' ? t.terre : mode === 'eau' ? t.eau : t.air)[o * t.n + d];
  return v > 0 && Number.isFinite(v) ? v : null;
}

/** Modes qui relient deux lieux (au moins un trajet à un seul mode). */
export function modesPossibles(t: TableRoutes, o: number, d: number): Mode[] {
  return (['terre', 'eau', 'air'] as const).filter((m) => distanceMode(t, o, d, m) !== null);
}
