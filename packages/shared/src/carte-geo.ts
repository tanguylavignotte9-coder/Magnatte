import { GEO } from './carte-constantes.js';
import type { LiaisonPublique, LieuPublic } from './protocol.js';

/** Géographie de la carte : calculée depuis la graine et les positions des lieux, identique à chaque appel. */
export interface Disque {
  x: number;
  y: number;
  r: number;
}

export interface Geographie {
  /** Terre : union de disques (deux masses séparées par un détroit). */
  terre: Disque[];
  /** Estuaires : disques d'eau creusés dans la terre, un chenal par port jusqu'à la mer ouverte. */
  eaux: Disque[];
  forets: Disque[];
  collines: { x: number; y: number }[];
}

export interface EntreeGeo {
  graine: number;
  lieux: readonly LieuPublic[];
  liaisons: readonly LiaisonPublique[];
}

/** Générateur pseudo-aléatoire à graine (mulberry32) : déterministe, sans dépendance. */
function generateur(graine: number): () => number {
  let a = (graine ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dans = (d: Disque, x: number, y: number): boolean =>
  (x - d.x) ** 2 + (y - d.y) ** 2 < d.r ** 2;

/** Vrai si le point est sur la terre : dans un disque de terre et hors de tout estuaire. */
export function estSurTerre(geo: Geographie, x: number, y: number): boolean {
  return geo.terre.some((d) => dans(d, x, y)) && !geo.eaux.some((d) => dans(d, x, y));
}

/** Distance au point d'eau le plus proche parmi les estuaires, ou `Infinity` (mesure de côte pour un port). */
export function distanceEau(geo: Geographie, x: number, y: number): number {
  let m = Infinity;
  for (const d of geo.eaux) m = Math.min(m, Math.max(0, Math.hypot(x - d.x, y - d.y) - d.r));
  return m;
}

export function genererGeographie(entree: EntreeGeo): Geographie {
  const alea = generateur(entree.graine);
  const entre = (min: number, variation: number): number => min + alea() * variation;
  const masses: LieuPublic[][] = [[], []];
  for (const l of entree.lieux) (masses[l.masse] as LieuPublic[]).push(l);

  // Frontière entre les deux masses : au milieu du détroit, avec une marge de chaque côté.
  const maxX0 = Math.max(...(masses[0] as LieuPublic[]).map((l) => l.x));
  const minX1 = Math.min(...(masses[1] as LieuPublic[]).map((l) => l.x));
  const frontiere = (maxX0 + minX1) / 2;
  const marge = Math.max(GEO.margeDetroit, (minX1 - maxX0) / 4);
  const limite = (m: number, x: number): number =>
    m === 0 ? frontiere - marge - x : x - (frontiere + marge);
  const disque = (m: number, x: number, y: number, r: number): Disque => ({
    x,
    y,
    r: Math.max(GEO.rayonMin, Math.min(r, limite(m, x))),
  });

  const terre: Disque[] = [];
  for (const l of entree.lieux)
    terre.push(disque(l.masse, l.x, l.y, entre(GEO.rayonLieu.min, GEO.rayonLieu.variation)));
  for (const liaison of entree.liaisons) {
    if (liaison.mode !== 'route') continue;
    const a = entree.lieux[liaison.a] as LieuPublic;
    const b = entree.lieux[liaison.b] as LieuPublic;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / GEO.pasRoute));
    for (let i = 1; i < n; i++) {
      const f = i / n;
      terre.push(
        disque(
          a.masse,
          a.x + (b.x - a.x) * f,
          a.y + (b.y - a.y) * f,
          entre(GEO.rayonRoute.min, GEO.rayonRoute.variation),
        ),
      );
    }
  }
  masses.forEach((lieux, m) => {
    if (lieux.length === 0) return;
    const cx = lieux.reduce((t, l) => t + l.x, 0) / lieux.length;
    const cy = lieux.reduce((t, l) => t + l.y, 0) / lieux.length;
    const etendue = Math.max(...lieux.map((l) => Math.hypot(l.x - cx, l.y - cy)));
    for (let i = 0; i < GEO.remplissage.nombre; i++) {
      const angle = alea() * Math.PI * 2;
      const dist = Math.sqrt(alea()) * etendue * (1 + GEO.remplissage.dispersion);
      terre.push(
        disque(
          m,
          cx + Math.cos(angle) * dist,
          cy + Math.sin(angle) * dist,
          entre(GEO.remplissage.rayon.min, GEO.remplissage.rayon.variation),
        ),
      );
    }
  });

  // Estuaires : chaque port est au fond d'un chenal étroit qui rejoint la mer ouverte.
  const eaux: Disque[] = [];
  const surTerreBrute = (x: number, y: number): boolean => terre.some((d) => dans(d, x, y));
  const { rayon, degagement, pas, essais, extra } = GEO.chenal;
  for (const port of entree.lieux.filter((l) => l.port)) {
    let meilleur: Disque[] | null = null;
    const depart = alea() * Math.PI * 2;
    for (let k = 0; k < essais; k++) {
      const angle = depart + (k * Math.PI * 2) / essais;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      // Longueur jusqu'à la mer ouverte, en marchant le long du rayon.
      let longueur = rayon + 3;
      while (surTerreBrute(port.x + ux * longueur, port.y + uy * longueur) && longueur < 600)
        longueur += 4;
      if (longueur >= 600) continue;
      longueur += extra;
      const chenal: Disque[] = [];
      for (let d = rayon + 3; d <= longueur; d += pas)
        chenal.push({ x: port.x + ux * d, y: port.y + uy * d, r: rayon });
      const libre = chenal.every((c) =>
        entree.lieux.every(
          (l) => l.id === port.id || Math.hypot(l.x - c.x, l.y - c.y) >= rayon + degagement,
        ),
      );
      if (libre && (meilleur === null || chenal.length < meilleur.length)) meilleur = chenal;
    }
    if (meilleur !== null) eaux.push(...meilleur);
  }

  // Relief : forêts et collines placées sur la terre.
  const forets: Disque[] = [];
  const collines: { x: number; y: number }[] = [];
  const geo: Geographie = { terre, eaux, forets, collines };
  masses.forEach((lieux) => {
    if (lieux.length === 0) return;
    const xs = lieux.map((l) => l.x);
    const ys = lieux.map((l) => l.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const tirer = (): { x: number; y: number } => ({
      x: x0 + alea() * (x1 - x0),
      y: y0 + alea() * (y1 - y0),
    });
    for (let i = 0, essai = 0; i < GEO.forets.nombre && essai < 60; essai++) {
      const c = tirer();
      const r = entre(GEO.forets.rayon.min, GEO.forets.rayon.variation);
      if (
        [0, 1, 2, 3].every((q) =>
          estSurTerre(geo, c.x + Math.cos(q * 1.57) * r, c.y + Math.sin(q * 1.57) * r),
        )
      ) {
        forets.push({ ...c, r });
        i++;
      }
    }
    for (let i = 0, essai = 0; i < GEO.collines.nombre && essai < 200; essai++) {
      const c = tirer();
      if (estSurTerre(geo, c.x, c.y)) {
        collines.push(c);
        i++;
      }
    }
  });
  return geo;
}
