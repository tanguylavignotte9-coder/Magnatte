import { GEO } from './carte-constantes.js';
import type { LiaisonPublique, LieuPublic } from './protocol.js';

/** Géographie de la carte : calculée depuis la graine et les positions des lieux, identique à chaque appel. */
export interface Disque {
  x: number;
  y: number;
  r: number;
}

/** Champ de terre échantillonné sur une grille régulière (valeur > 0 : terre). */
export interface Grille {
  x0: number;
  y0: number;
  pas: number;
  nx: number;
  ny: number;
  valeurs: number[];
}

export interface Geographie {
  grille: Grille;
  /** Estuaires : centre du chenal de chaque port (sert à mesurer la côte d'un port). */
  eaux: Disque[];
  /** Contours lissés, au format de tracé SVG (remplissage « evenodd » : les lacs sont des trous). */
  couches: { plateau: string; terre: string; haut: string; forets: string };
  collines: { x: number; y: number }[];
}

export interface EntreeGeo {
  graine: number;
  lieux: readonly LieuPublic[];
  liaisons: readonly LiaisonPublique[];
}

interface Point {
  x: number;
  y: number;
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

/** Valeur pseudo-aléatoire d'un nœud entier du réseau de bruit, dans [-1, 1]. */
function noeud(graine: number, i: number, j: number): number {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(graine, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}

const lisse = (t: number): number => t * t * (3 - 2 * t);

/** Bruit de valeur à une octave, lissé par interpolation bicubique de Hermite. */
function bruitOctave(graine: number, x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = lisse(x - i);
  const v = lisse(y - j);
  const a = noeud(graine, i, j);
  const b = noeud(graine, i + 1, j);
  const c = noeud(graine, i, j + 1);
  const d = noeud(graine, i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Bruit fractal : somme d'octaves, normalisée dans [-1, 1]. */
function bruitFractal(graine: number, x: number, y: number, onde: number): number {
  let somme = 0;
  let amplitude = 1;
  let total = 0;
  let frequence = 1 / onde;
  for (let o = 0; o < GEO.bruit.octaves; o++) {
    somme += amplitude * bruitOctave(graine + o * 101, x * frequence, y * frequence);
    total += amplitude;
    amplitude *= GEO.bruit.persistance;
    frequence *= 2;
  }
  return somme / total;
}

/** Valeur interpolée du champ en un point (nombre négatif hors de la grille). */
function echantillon(g: Grille, x: number, y: number): number {
  const fx = (x - g.x0) / g.pas;
  const fy = (y - g.y0) / g.pas;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.ny - 1) return -1;
  const u = fx - i;
  const v = fy - j;
  const at = (a: number, b: number): number => g.valeurs[b * g.nx + a] as number;
  return (
    at(i, j) * (1 - u) * (1 - v) +
    at(i + 1, j) * u * (1 - v) +
    at(i, j + 1) * (1 - u) * v +
    at(i + 1, j + 1) * u * v
  );
}

/** Vrai si le point est sur la terre. */
export function estSurTerre(geo: Geographie, x: number, y: number): boolean {
  return echantillon(geo.grille, x, y) > 0;
}

/** Distance au centre de chenal le plus proche parmi les estuaires, ou `Infinity` (mesure de côte pour un port). */
export function distanceEau(geo: Geographie, x: number, y: number): number {
  let m = Infinity;
  for (const d of geo.eaux) m = Math.min(m, Math.max(0, Math.hypot(x - d.x, y - d.y) - d.r));
  return m;
}

/** Ajoute une gaussienne au champ, sur son seul voisinage (trois écarts types). */
function bosse(g: Grille, cx: number, cy: number, sigma: number, poids: number): void {
  const portee = 3 * sigma;
  const i0 = Math.max(0, Math.floor((cx - portee - g.x0) / g.pas));
  const i1 = Math.min(g.nx - 1, Math.ceil((cx + portee - g.x0) / g.pas));
  const j0 = Math.max(0, Math.floor((cy - portee - g.y0) / g.pas));
  const j1 = Math.min(g.ny - 1, Math.ceil((cy + portee - g.y0) / g.pas));
  const k = 1 / (2 * sigma * sigma);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const dx = g.x0 + i * g.pas - cx;
      const dy = g.y0 + j * g.pas - cy;
      const idx = j * g.nx + i;
      g.valeurs[idx] = (g.valeurs[idx] as number) + poids * Math.exp(-(dx * dx + dy * dy) * k);
    }
}

/** Distance d'un point à un segment. */
function distanceSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Contours d'un niveau du champ (marching squares), chaînés en anneaux fermés. */
function contours(g: Grille, valeurs: readonly number[], niveau: number): Point[][] {
  const at = (i: number, j: number): number => (valeurs[j * g.nx + i] as number) - niveau;
  const points = new Map<string, Point>();
  const voisins = new Map<string, string[]>();
  const arete = (i: number, j: number, horizontale: boolean): string => {
    const cle = `${horizontale ? 'h' : 'v'}${i},${j}`;
    if (!points.has(cle)) {
      const a = at(i, j);
      const b = horizontale ? at(i + 1, j) : at(i, j + 1);
      const t = a / (a - b);
      points.set(cle, {
        x: g.x0 + (i + (horizontale ? t : 0)) * g.pas,
        y: g.y0 + (j + (horizontale ? 0 : t)) * g.pas,
      });
    }
    return cle;
  };
  const relier = (a: string, b: string): void => {
    voisins.set(a, [...(voisins.get(a) ?? []), b]);
    voisins.set(b, [...(voisins.get(b) ?? []), a]);
  };
  for (let j = 0; j < g.ny - 1; j++)
    for (let i = 0; i < g.nx - 1; i++) {
      const hg = at(i, j) > 0;
      const hd = at(i + 1, j) > 0;
      const bg = at(i, j + 1) > 0;
      const bd = at(i + 1, j + 1) > 0;
      const code = (hg ? 1 : 0) | (hd ? 2 : 0) | (bd ? 4 : 0) | (bg ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const haut = (): string => arete(i, j, true);
      const bas = (): string => arete(i, j + 1, true);
      const gauche = (): string => arete(i, j, false);
      const droite = (): string => arete(i + 1, j, false);
      const centre = (at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1)) / 4 > 0;
      switch (code) {
        case 1:
        case 14:
          relier(haut(), gauche());
          break;
        case 2:
        case 13:
          relier(haut(), droite());
          break;
        case 3:
        case 12:
          relier(gauche(), droite());
          break;
        case 4:
        case 11:
          relier(droite(), bas());
          break;
        case 6:
        case 9:
          relier(haut(), bas());
          break;
        case 7:
        case 8:
          relier(gauche(), bas());
          break;
        case 5:
          if (centre) {
            relier(haut(), gauche());
            relier(droite(), bas());
          } else {
            relier(haut(), droite());
            relier(gauche(), bas());
          }
          break;
        default: // 10
          if (centre) {
            relier(haut(), droite());
            relier(gauche(), bas());
          } else {
            relier(haut(), gauche());
            relier(droite(), bas());
          }
      }
    }
  const vus = new Set<string>();
  const anneaux: Point[][] = [];
  for (const depart of voisins.keys()) {
    if (vus.has(depart)) continue;
    const anneau: Point[] = [];
    let precedent = '';
    let courant = depart;
    while (!vus.has(courant)) {
      vus.add(courant);
      anneau.push(points.get(courant) as Point);
      const suite = (voisins.get(courant) as string[]).find((v) => v !== precedent && !vus.has(v));
      if (suite === undefined) break;
      precedent = courant;
      courant = suite;
    }
    if (anneau.length >= 6) anneaux.push(anneau);
  }
  return anneaux;
}

/** Lissage de Chaikin d'un anneau fermé (coins coupés à un quart et trois quarts de chaque côté). */
function chaikin(anneau: Point[], tours: number): Point[] {
  let p = anneau;
  for (let t = 0; t < tours; t++) {
    const q: Point[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i] as Point;
      const b = p[(i + 1) % p.length] as Point;
      q.push(
        { x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y },
        { x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y },
      );
    }
    p = q;
  }
  return p;
}

const arrondi = (n: number): string => String(Math.round(n * 10) / 10);

function tracer(anneaux: Point[][]): string {
  return anneaux
    .map((a) => {
      const l = chaikin(a, GEO.lissage);
      return `M${l.map((p) => `${arrondi(p.x)} ${arrondi(p.y)}`).join('L')}Z`;
    })
    .join('');
}

export function genererGeographie(entree: EntreeGeo): Geographie {
  const alea = generateur(entree.graine);
  const entre = (min: number, variation: number): number => min + alea() * variation;
  const masses: LieuPublic[][] = [[], []];
  for (const l of entree.lieux) (masses[l.masse] as LieuPublic[]).push(l);

  // Étendue de la grille.
  const xs = entree.lieux.map((l) => l.x);
  const ys = entree.lieux.map((l) => l.y);
  const x0 = Math.floor((Math.min(...xs) - GEO.marge) / GEO.pas) * GEO.pas;
  const y0 = Math.floor((Math.min(...ys) - GEO.marge) / GEO.pas) * GEO.pas;
  const nx = Math.ceil((Math.max(...xs) + GEO.marge - x0) / GEO.pas) + 1;
  const ny = Math.ceil((Math.max(...ys) + GEO.marge - y0) / GEO.pas) + 1;
  const grille: Grille = {
    x0,
    y0,
    pas: GEO.pas,
    nx,
    ny,
    valeurs: new Array<number>(nx * ny).fill(0),
  };

  // Frontière entre les deux masses : au milieu du détroit, avec une marge de chaque côté.
  const maxX0 = Math.max(...(masses[0] as LieuPublic[]).map((l) => l.x));
  const minX1 = Math.min(...(masses[1] as LieuPublic[]).map((l) => l.x));
  const frontiere = (maxX0 + minX1) / 2;
  const marge = Math.max(GEO.margeDetroit, (minX1 - maxX0) / 4);
  const ondulation = marge * GEO.ondulationDetroit;
  const rampe = Math.max(4, Math.min(marge, (minX1 - maxX0) / 2 - marge - ondulation - 2));
  // Une bosse n'a le droit de déborder que de son côté du détroit : on l'étouffe ensuite par la rampe.
  const barriere = (x: number, y: number): number => {
    const decalage = bruitFractal(entree.graine + 3, 0, y, GEO.bruit.onde) * ondulation;
    const t = (Math.abs(x - frontiere - decalage) - marge) / rampe;
    return t <= 0 ? 0 : t >= 1 ? 1 : lisse(t);
  };

  // 1. Terre brute : bosses autour des lieux, le long des routes et en remplissage des masses.
  for (const l of entree.lieux)
    bosse(grille, l.x, l.y, entre(GEO.rayonLieu.min, GEO.rayonLieu.variation), 1);
  for (const liaison of entree.liaisons) {
    if (liaison.mode !== 'route') continue;
    const a = entree.lieux[liaison.a] as LieuPublic;
    const b = entree.lieux[liaison.b] as LieuPublic;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / GEO.pasRoute));
    for (let i = 1; i < n; i++) {
      const f = i / n;
      bosse(grille, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, GEO.rayonRoute, GEO.poidsRoute);
    }
  }
  masses.forEach((lieux) => {
    if (lieux.length === 0) return;
    const cx = lieux.reduce((t, l) => t + l.x, 0) / lieux.length;
    const cy = lieux.reduce((t, l) => t + l.y, 0) / lieux.length;
    const etendue = Math.max(...lieux.map((l) => Math.hypot(l.x - cx, l.y - cy)));
    for (let i = 0; i < GEO.remplissage.nombre; i++) {
      const angle = alea() * Math.PI * 2;
      const dist = Math.sqrt(alea()) * etendue * (1 + GEO.remplissage.dispersion);
      bosse(
        grille,
        cx + Math.cos(angle) * dist,
        cy + Math.sin(angle) * dist,
        entre(GEO.remplissage.rayon.min, GEO.remplissage.rayon.variation),
        GEO.remplissage.poids,
      );
    }
  });

  // 2. Détroit, puis bruit fractal (côtes), puis seuil : la terre est là où le champ dépasse zéro.
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * GEO.pas;
      const y = y0 + j * GEO.pas;
      const idx = j * nx + i;
      const bruit = bruitFractal(entree.graine, x, y, GEO.bruit.onde) * GEO.bruit.amplitude;
      // Sur le bord de la grille, tout est océan : les contours se referment.
      const bord = Math.min(i, j, nx - 1 - i, ny - 1 - j);
      const abaisse = bord < 3 ? (3 - bord) * 0.6 : 0;
      grille.valeurs[idx] =
        (grille.valeurs[idx] as number) * barriere(x, y) + bruit - GEO.seuil - abaisse;
    }
  // Renfort sous les lieux : un lieu est toujours sur la terre.
  for (const l of entree.lieux) bosse(grille, l.x, l.y, GEO.renfort.rayon, GEO.renfort.poids);

  const terreBrute = (x: number, y: number): boolean => echantillon(grille, x, y) > 0;

  // 3. Lacs : creux à l'écart des lieux et des routes.
  const routes = entree.liaisons.filter((l) => l.mode === 'route');
  for (const lieux of masses) {
    for (let n = 0; n < GEO.lacs.nombre && lieux.length > 0; n++) {
      for (let essai = 0; essai < GEO.lacs.essais; essai++) {
        const ref = lieux[Math.floor(alea() * lieux.length)] as LieuPublic;
        const c = {
          x: ref.x + (alea() - 0.5) * 240,
          y: ref.y + (alea() - 0.5) * 240,
        };
        const r = entre(GEO.lacs.rayon.min, GEO.lacs.rayon.variation);
        const libre =
          terreBrute(c.x, c.y) &&
          entree.lieux.every((l) => Math.hypot(l.x - c.x, l.y - c.y) > r + GEO.lacs.degagement) &&
          routes.every(
            (liaison) =>
              distanceSegment(
                c,
                entree.lieux[liaison.a] as LieuPublic,
                entree.lieux[liaison.b] as LieuPublic,
              ) >
              r + GEO.lacs.degagement / 2,
          );
        if (libre) {
          // Trois creux voisins : un lac irrégulier plutôt qu'un rond.
          for (let k = 0; k < 3; k++)
            bosse(grille, c.x + (alea() - 0.5) * r, c.y + (alea() - 0.5) * r, r * 0.5, -3);
          break;
        }
      }
    }
  }

  // 4. Estuaires : chaque port est au fond d'un chenal qui rejoint la mer ouverte.
  const eaux: Disque[] = [];
  const { largeur, force, essais, extra, depart, rayonMesure, pas } = GEO.chenal;
  for (const port of entree.lieux.filter((l) => l.port)) {
    let meilleur: { ux: number; uy: number; longueur: number } | null = null;
    const debut = alea() * Math.PI * 2;
    for (let k = 0; k < essais; k++) {
      const angle = debut + (k * Math.PI * 2) / essais;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      let longueur: number = depart;
      while (terreBrute(port.x + ux * longueur, port.y + uy * longueur) && longueur < 600)
        longueur += 4;
      if (longueur >= 600) continue;
      longueur += extra;
      const libre = entree.lieux.every(
        (l) =>
          l.id === port.id ||
          distanceSegment(
            l,
            { x: port.x + ux * depart, y: port.y + uy * depart },
            { x: port.x + ux * longueur, y: port.y + uy * longueur },
          ) >
            largeur * 2.5,
      );
      if (libre && (meilleur === null || longueur < meilleur.longueur))
        meilleur = { ux, uy, longueur };
    }
    if (meilleur === null) continue;
    // Creuse le chenal, puis vérifie que le port est resté sur la terre ; sinon on le rebouche.
    const copie = grille.valeurs.slice();
    const centres: Disque[] = [];
    for (let d = depart; d <= meilleur.longueur; d += pas) {
      const x = port.x + meilleur.ux * d;
      const y = port.y + meilleur.uy * d;
      bosse(grille, x, y, largeur, -force);
      centres.push({ x, y, r: rayonMesure });
    }
    if (terreBrute(port.x, port.y)) eaux.push(...centres);
    else grille.valeurs = copie;
  }

  // 5. Forêts : un second bruit, limité aux terres assez loin de la côte.
  const foret = grille.valeurs.map((v, idx) => {
    const x = x0 + (idx % nx) * GEO.pas;
    const y = y0 + Math.floor(idx / nx) * GEO.pas;
    return Math.min(
      bruitFractal(entree.graine + 7, x, y, GEO.forets.onde) - GEO.forets.seuil,
      v - GEO.forets.abri,
    );
  });

  // Collines : points du relief (champ haut) tirés au hasard sur la terre.
  const collines: { x: number; y: number }[] = [];
  for (let essai = 0; collines.length < GEO.collines.nombre * 2 && essai < 800; essai++) {
    const x = x0 + alea() * (nx - 1) * GEO.pas;
    const y = y0 + alea() * (ny - 1) * GEO.pas;
    if (echantillon(grille, x, y) > GEO.niveaux.haut * 0.6) collines.push({ x, y });
  }

  return {
    grille,
    eaux,
    couches: {
      plateau: tracer(contours(grille, grille.valeurs, -GEO.niveaux.plateau)),
      terre: tracer(contours(grille, grille.valeurs, 0)),
      haut: tracer(contours(grille, grille.valeurs, GEO.niveaux.haut)),
      forets: tracer(contours(grille, foret, 0)),
    },
    collines,
  };
}
