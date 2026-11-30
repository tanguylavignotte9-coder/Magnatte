import { h, s } from '../dom.js';

/** Couleurs des courbes : distinguables aussi sans voir les couleurs grâce aux noms de la légende. */
const COULEURS = [
  '#2a74b8',
  '#d1495b',
  '#2a9d4b',
  '#8e5bc4',
  '#e0881f',
  '#169fae',
  '#8a5a44',
  '#c75b9b',
];
export const couleur = (i: number): string => COULEURS[i % COULEURS.length] as string;

export interface SerieGraphique {
  nom: string;
  couleur: string;
  x: number[];
  y: number[];
}

export interface OptionsGraphique {
  series: SerieGraphique[];
  formatX: (x: number) => string;
  formatY: (y: number) => string;
  /** Lignes horizontales de repère (par exemple le prix de base). */
  reperes?: { y: number; libelle: string }[];
  /** Texte alternatif décrivant le graphique. */
  description: string;
}

const L = 600;
const H = 250;
const MARGE = { g: 56, d: 10, h: 10, b: 24 };

const ticks = (min: number, max: number, n: number): number[] =>
  Array.from({ length: n }, (_, i) => min + ((max - min) * i) / (n - 1));

/** Indice du point le plus proche de `x` dans une liste triée. */
function plusProche(xs: number[], x: number): number {
  let bas = 0;
  let haut = xs.length - 1;
  while (bas < haut) {
    const m = (bas + haut) >> 1;
    if ((xs[m] as number) < x) bas = m + 1;
    else haut = m;
  }
  return bas > 0 && x - (xs[bas - 1] as number) < (xs[bas] as number) - x ? bas - 1 : bas;
}

/** Graphique en courbes en SVG : axes, repères, légende et curseur tactile qui affiche les valeurs. */
export function graphique(o: OptionsGraphique): HTMLElement {
  const series = o.series.filter((x) => x.x.length > 0);
  const conteneur = h('figure', { class: 'graphique' });
  if (series.length === 0) return conteneur;
  const xs = series.flatMap((x) => x.x);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const ys = [...series.flatMap((x) => x.y), ...(o.reperes ?? []).map((r) => r.y)];
  let yMin = Math.min(...ys);
  let yMax = Math.max(...ys);
  if (yMax - yMin < 1e-9) {
    yMin -= 1;
    yMax += 1;
  }
  const pad = (yMax - yMin) * 0.06;
  yMin -= pad;
  yMax += pad;
  const px = (x: number): number =>
    MARGE.g + (xMax === xMin ? 0.5 : (x - xMin) / (xMax - xMin)) * (L - MARGE.g - MARGE.d);
  const py = (y: number): number =>
    H - MARGE.b - ((y - yMin) / (yMax - yMin)) * (H - MARGE.b - MARGE.h);

  const svg = s('svg', {
    class: 'graphique-svg',
    viewBox: `0 0 ${L} ${H}`,
    role: 'img',
    'aria-label': o.description,
  });
  for (const y of ticks(yMin + pad, yMax - pad, 5)) {
    svg.append(
      s('line', { x1: MARGE.g, x2: L - MARGE.d, y1: py(y), y2: py(y), class: 'graphique-grille' }),
      s(
        'text',
        { x: MARGE.g - 6, y: py(y) + 4, class: 'graphique-axe', 'text-anchor': 'end' },
        o.formatY(y),
      ),
    );
  }
  for (const x of ticks(xMin, xMax, 4)) {
    svg.append(
      s(
        'text',
        {
          x: px(x),
          y: H - 6,
          class: 'graphique-axe',
          'text-anchor': x === xMin ? 'start' : x === xMax ? 'end' : 'middle',
        },
        o.formatX(x),
      ),
    );
  }
  for (const r of o.reperes ?? []) {
    svg.append(
      s('line', {
        x1: MARGE.g,
        x2: L - MARGE.d,
        y1: py(r.y),
        y2: py(r.y),
        class: 'graphique-repere',
      }),
      s(
        'text',
        { x: L - MARGE.d - 2, y: py(r.y) - 4, class: 'graphique-axe', 'text-anchor': 'end' },
        r.libelle,
      ),
    );
  }
  for (const serie of series) {
    const points = serie.x
      .map((x, i) => `${px(x).toFixed(1)},${py(serie.y[i] as number).toFixed(1)}`)
      .join(' ');
    svg.append(s('polyline', { points, class: 'graphique-courbe', stroke: serie.couleur }));
  }
  const reperage = s('line', {
    y1: MARGE.h,
    y2: H - MARGE.b,
    class: 'graphique-curseur',
    display: 'none',
  });
  const pastilles = series.map((x) =>
    s('circle', { r: 4, fill: x.couleur, class: 'graphique-point', display: 'none' }),
  );
  svg.append(reperage, ...pastilles);

  const lecture = h(
    'figcaption',
    { class: 'graphique-lecture', 'aria-live': 'polite' },
    'Touchez le graphique pour lire les valeurs.',
  );
  const legende = h(
    'ul',
    { class: 'graphique-legende' },
    ...series.map((x) =>
      h('li', {}, h('span', { class: 'puce', 'data-couleur': x.couleur }), x.nom),
    ),
  );
  // Les puces prennent leur couleur par le DOM (la politique de sécurité interdit l'attribut style).
  for (const puce of legende.querySelectorAll<HTMLElement>('.puce'))
    puce.style.background = puce.dataset['couleur'] ?? '';

  const survol = (e: PointerEvent): void => {
    const r = svg.getBoundingClientRect();
    const x =
      xMin +
      ((((e.clientX - r.left) / r.width) * L - MARGE.g) / (L - MARGE.g - MARGE.d)) * (xMax - xMin);
    const base = series[0] as SerieGraphique;
    const i0 = plusProche(base.x, x);
    const xc = base.x[i0] as number;
    reperage.setAttribute('x1', String(px(xc)));
    reperage.setAttribute('x2', String(px(xc)));
    reperage.removeAttribute('display');
    const textes: string[] = [];
    series.forEach((serie, k) => {
      const i = plusProche(serie.x, xc);
      const p = pastilles[k] as SVGElement;
      p.setAttribute('cx', String(px(serie.x[i] as number)));
      p.setAttribute('cy', String(py(serie.y[i] as number)));
      p.removeAttribute('display');
      textes.push(`${serie.nom} : ${o.formatY(serie.y[i] as number)}`);
    });
    lecture.textContent = `${o.formatX(xc)} — ${textes.join(' · ')}`;
  };
  svg.addEventListener('pointermove', survol);
  svg.addEventListener('pointerdown', survol);
  conteneur.append(svg, lecture, legende);
  return conteneur;
}
