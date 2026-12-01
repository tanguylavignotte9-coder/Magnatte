import type { Params } from './params.js';
import type { Carte, Mode } from './types.js';
import { MODES } from './types.js';

/** Un trajet possible entre deux lieux dans un mode principal (avec les routes d'accès éventuelles). */
export interface Trajet {
  mode: Mode;
  chemin: number[];
  liaisons: number[];
  /** Mode et longueur de chaque tronçon, dans l'ordre. */
  troncons: { mode: Mode; km: number }[];
  /** Nombre de transbordements (chargement/déchargement en port ou aéroport). */
  transbordements: number;
}

export interface TableTrajets {
  n: number;
  /** Indice : (origine × n + destination) × 3 + mode. */
  trajets: (Trajet | null)[];
}

const indexMode: Record<Mode, number> = { route: 0, mer: 1, air: 2 };

export function indexTrajet(n: number, o: number, d: number, mode: Mode): number {
  return (o * n + d) * 3 + indexMode[mode];
}

/** Construit tous les trajets (route, mer, air) de la carte : dépend seulement de la carte. */
export function construireTrajets(carte: Carte): TableTrajets {
  const n = carte.lieux.length;
  const dist = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)),
  );
  const suivant = Array.from({ length: n }, () => Array.from({ length: n }, () => -1));
  const liaisonDe = new Map<string, number>();
  for (const l of carte.liaisons) {
    const cle = `${Math.min(l.a, l.b)}:${Math.max(l.a, l.b)}:${l.mode}`;
    liaisonDe.set(cle, l.id);
    if (l.mode !== 'route') continue;
    for (const [u, v] of [
      [l.a, l.b],
      [l.b, l.a],
    ] as const) {
      if (l.km < dist[u][v]) {
        dist[u][v] = l.km;
        suivant[u][v] = v;
      }
    }
  }
  for (let i = 0; i < n; i++) suivant[i][i] = i;
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const via = dist[i][k] + dist[k][j];
        if (via < dist[i][j]) {
          dist[i][j] = via;
          suivant[i][j] = suivant[i][k];
        }
      }
    }
  }
  const cheminRoutier = (a: number, b: number): number[] => {
    const chemin = [a];
    let cur = a;
    while (cur !== b) {
      cur = suivant[cur][b];
      chemin.push(cur);
    }
    return chemin;
  };
  const lienEntre = (u: number, v: number, mode: Mode): number =>
    liaisonDe.get(`${Math.min(u, v)}:${Math.max(u, v)}:${mode}`) as number;
  const kmLien = (id: number): number => (carte.liaisons[id] as { km: number }).km;

  /** Assemble accès routier + liaison principale + sortie routière. */
  const assembler = (o: number, d: number, mode: Mode, x: number, y: number): Trajet => {
    const premier = cheminRoutier(o, x);
    const dernier = cheminRoutier(y, d);
    const chemin = [...premier, ...(x === y ? [] : [y]).slice(0, 1), ...dernier.slice(1)];
    const liaisons: number[] = [];
    const troncons: { mode: Mode; km: number }[] = [];
    const pousser = (u: number, v: number, m: Mode): void => {
      const id = lienEntre(u, v, m);
      liaisons.push(id);
      troncons.push({ mode: m, km: kmLien(id) });
    };
    for (let i = 0; i + 1 < premier.length; i++) pousser(premier[i], premier[i + 1], 'route');
    if (x !== y) pousser(x, y, mode);
    for (let i = 0; i + 1 < dernier.length; i++) pousser(dernier[i], dernier[i + 1], 'route');
    return {
      mode,
      chemin: x === y ? [...premier, ...dernier.slice(1)] : chemin,
      liaisons,
      troncons,
      transbordements: x === y ? 0 : 2,
    };
  };

  const trajets: (Trajet | null)[] = new Array<Trajet | null>(n * n * 3).fill(null);
  const ports = carte.lieux.filter((l) => l.port).map((l) => l.id);
  const aeroports = carte.lieux.filter((l) => l.aeroport).map((l) => l.id);
  for (let o = 0; o < n; o++) {
    for (let d = 0; d < n; d++) {
      if (o === d) continue;
      if (Number.isFinite(dist[o][d])) {
        const chemin = cheminRoutier(o, d);
        const liaisons: number[] = [];
        const troncons: { mode: Mode; km: number }[] = [];
        for (let i = 0; i + 1 < chemin.length; i++) {
          const id = lienEntre(chemin[i], chemin[i + 1], 'route');
          liaisons.push(id);
          troncons.push({ mode: 'route', km: kmLien(id) });
        }
        trajets[indexTrajet(n, o, d, 'route')] = {
          mode: 'route',
          chemin,
          liaisons,
          troncons,
          transbordements: 0,
        };
      }
      for (const [mode, noeuds] of [
        ['mer', ports],
        ['air', aeroports],
      ] as const) {
        let meilleur: { x: number; y: number; km: number } | null = null;
        for (const x of noeuds) {
          for (const y of noeuds) {
            if (x === y || !liaisonDe.has(`${Math.min(x, y)}:${Math.max(x, y)}:${mode}`)) continue;
            const km = dist[o][x] + kmLien(lienEntre(x, y, mode)) + dist[y][d];
            if (Number.isFinite(km) && (meilleur === null || km < meilleur.km))
              meilleur = { x, y, km };
          }
        }
        if (meilleur !== null)
          trajets[indexTrajet(n, o, d, mode)] = assembler(o, d, mode, meilleur.x, meilleur.y);
      }
    }
  }
  return { n, trajets };
}

const cacheTrajets = new WeakMap<Carte, TableTrajets>();
const cacheCouts = new WeakMap<
  Carte,
  { signature: string; temps: Float64Array; cout: Float64Array }
>();

/** Table des trajets d'une carte, mémorisée (donnée dérivée, jamais sérialisée). */
export function trajetsDe(carte: Carte): TableTrajets {
  let table = cacheTrajets.get(carte);
  if (table === undefined) {
    table = construireTrajets(carte);
    cacheTrajets.set(carte, table);
  }
  return table;
}

/** Durée en ticks de chaque tronçon d'un trajet, transbordements compris. */
export function dureesTroncons(trajet: Trajet, p: Params): number[] {
  const durees = trajet.troncons.map((t) =>
    Math.max(1, Math.round((t.km / p.vitesse[t.mode]) * 60)),
  );
  if (trajet.transbordements > 0) {
    const i = trajet.troncons.findIndex((t) => t.mode !== 'route');
    durees[i] = durees[i] + Math.round(p.delaiTransbordement * trajet.transbordements);
  }
  return durees;
}

export interface CoutsTrajets {
  /** Durée totale en ticks, indice comme `TableTrajets.trajets` (NaN si trajet impossible). */
  temps: Float64Array;
  /** Coût de transport par unité de charge. */
  cout: Float64Array;
}

/** Durées et coûts de tous les trajets pour les paramètres de transport courants (mémorisés). */
export function coutsTrajets(carte: Carte, p: Params): CoutsTrajets {
  const signature = [
    p.vitesse.route,
    p.vitesse.mer,
    p.vitesse.air,
    p.coutKm.route,
    p.coutKm.mer,
    p.coutKm.air,
    p.delaiTransbordement,
  ].join('|');
  const cache = cacheCouts.get(carte);
  if (cache?.signature === signature) return cache;
  const table = trajetsDe(carte);
  const temps = new Float64Array(table.trajets.length).fill(Number.NaN);
  const cout = new Float64Array(table.trajets.length).fill(Number.NaN);
  table.trajets.forEach((t, i) => {
    if (t === null) return;
    temps[i] = dureesTroncons(t, p).reduce((s, x) => s + x, 0);
    cout[i] = t.troncons.reduce((s, x) => s + x.km * p.coutKm[x.mode], 0);
  });
  const neuf = { signature, temps, cout };
  cacheCouts.set(carte, neuf);
  return neuf;
}

/**
 * Distance (km) de chaque trajet direct d'un seul mode (un camion par la route, un cargo par la mer, un avion par l'air),
 * mémorisée par carte ; NaN si le trajet est impossible ou multimodal. Même indice que `TableTrajets`.
 */
const cacheKm = new WeakMap<Carte, Float64Array>();
export function kmDirects(carte: Carte): Float64Array {
  const cache = cacheKm.get(carte);
  if (cache !== undefined) return cache;
  const mode = (i: number): Mode => MODES[i % 3];
  const km = Float64Array.from(trajetsDe(carte).trajets, (t, i) =>
    t === null || !t.troncons.every((x) => x.mode === mode(i))
      ? Number.NaN
      : t.troncons.reduce((s, x) => s + x.km, 0),
  );
  cacheKm.set(carte, km);
  return km;
}

export { MODES };
