import type { LieuPublic, VehiculePublic } from '@magnatte/shared';
import { s } from '../dom.js';
import { estVille, LIBELLES_TYPES } from './format.js';
import type { Jeu } from './etat.js';

const MARGE = 110;
/** Zoom minimal et maximal, en fraction de la taille de la carte entière. */
const ZOOM_MIN = 0.12;
const ZOOM_MAX = 1.3;

interface Vue {
  x: number;
  y: number;
  w: number;
  h: number;
}

const COULEURS_TYPES: Record<string, string> = {
  mine: '#8d6e63',
  puits: '#37474f',
  ferme: '#9e9d24',
  foret: '#2e7d32',
  peche: '#0277bd',
};

export interface Carte {
  element: SVGSVGElement;
  /** Redessine ce qui change (sélection, véhicules). */
  maj: () => void;
  /** Place un véhicule en mouvement à l'écran : appelée toutes les secondes. */
  animer: () => void;
  recentrer: () => void;
  zoomer: (facteur: number) => void;
  detruire: () => void;
}

/** Position d'un véhicule en route : interpolation le long de son trajet selon le tick estimé. */
export function positionSurTrajet(
  lieux: LieuPublic[],
  trajet: NonNullable<VehiculePublic['trajet']>,
  tick: number,
): { x: number; y: number } {
  const { chemin, ticks } = trajet;
  const dernier = chemin[chemin.length - 1] as number;
  if (tick >= (ticks[ticks.length - 1] as number)) return pos(lieux, dernier);
  for (let i = 0; i + 1 < chemin.length; i++) {
    const t0 = ticks[i] as number;
    const t1 = ticks[i + 1] as number;
    if (tick < t1) {
      const f = t1 > t0 ? Math.min(1, Math.max(0, (tick - t0) / (t1 - t0))) : 1;
      const a = pos(lieux, chemin[i] as number);
      const b = pos(lieux, chemin[i + 1] as number);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
  }
  return pos(lieux, dernier);
}

const pos = (lieux: LieuPublic[], id: number): { x: number; y: number } => {
  const l = lieux[id] as LieuPublic;
  return { x: l.x, y: l.y };
};

/** Carte 2D en SVG : lieux, liaisons (route, mer, air), véhicules du joueur ; zoom et déplacement tactiles. */
export function creerCarte(jeu: Jeu, surSelection: (lieu: number) => void): Carte {
  const monde = jeu.etat.monde;
  if (monde === null) throw new Error('Monde absent');
  const xs = monde.lieux.map((l) => l.x);
  const ys = monde.lieux.map((l) => l.y);
  const total: Vue = {
    x: Math.min(...xs) - MARGE,
    y: Math.min(...ys) - MARGE,
    w: Math.max(...xs) - Math.min(...xs) + 2 * MARGE,
    h: Math.max(...ys) - Math.min(...ys) + 2 * MARGE,
  };
  let vue: Vue = { ...total };

  const svg = s('svg', {
    class: 'carte-svg',
    role: 'img',
    'aria-label': 'Carte du monde',
    preserveAspectRatio: 'xMidYMid meet',
  });
  const calqueLiaisons = s('g');
  const calqueTrajets = s('g');
  const calqueLieux = s('g');
  const calqueVehicules = s('g');
  svg.append(calqueLiaisons, calqueTrajets, calqueLieux, calqueVehicules);

  /** Échelle d'affichage : les symboles gardent la même taille à l'écran quel que soit le zoom. */
  const echelle = (): number => vue.w / total.w;
  const appliquerVue = (): void => {
    svg.setAttribute('viewBox', `${vue.x} ${vue.y} ${vue.w} ${vue.h}`);
    const k = Math.max(0.0001, echelleEcran());
    for (const g of calqueLieux.querySelectorAll<SVGGElement>('g.lieu')) {
      g.setAttribute('transform', `translate(${g.dataset['x']} ${g.dataset['y']}) scale(${k})`);
      g.classList.toggle('etiquette-masquee', g.dataset['site'] === '1' && echelle() > 0.55);
    }
    animer();
  };
  /** Unités de carte par pixel d'écran (le symbole mesure une taille fixe en pixels). */
  const echelleEcran = (): number => {
    const r = svg.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return total.w / 900;
    return Math.max(vue.w / r.width, vue.h / r.height);
  };

  // ---------- Couche fixe : liaisons et lieux ----------
  for (const l of monde.liaisons) {
    const a = monde.lieux[l.a] as LieuPublic;
    const b = monde.lieux[l.b] as LieuPublic;
    calqueLiaisons.append(
      s('line', {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        class: `liaison liaison-${l.mode}`,
      }),
    );
  }

  const symbole = (l: LieuPublic): SVGElement => {
    switch (l.type) {
      case 'megalopole':
        return s(
          'g',
          {},
          s('rect', {
            x: -11,
            y: -11,
            width: 22,
            height: 22,
            class: 'lieu-fond ville-grande',
            rx: 3,
          }),
          s('text', { class: 'lieu-icone', y: 5 }, '★'),
        );
      case 'grande_ville':
        return s('circle', { r: 9, class: 'lieu-fond ville-grande' });
      case 'ville':
        return s('circle', { r: 6, class: 'lieu-fond ville-petite' });
      default: {
        const c = COULEURS_TYPES[l.type] ?? '#666';
        return l.type === 'mine' || l.type === 'foret'
          ? s('polygon', { points: '0,-6 6,5 -6,5', fill: c, class: 'lieu-site' })
          : s('rect', {
              x: -4.5,
              y: -4.5,
              width: 9,
              height: 9,
              fill: c,
              class: 'lieu-site',
              transform: l.type === 'puits' ? 'rotate(45)' : undefined,
            });
      }
    }
  };

  const noeuds = new Map<number, SVGGElement>();
  for (const l of monde.lieux) {
    const equipements = `${l.port ? ' ⚓' : ''}${l.aeroport ? ' ✈' : ''}`;
    const groupe = s(
      'g',
      {
        class: 'lieu',
        tabindex: 0,
        role: 'button',
        'aria-label': `${l.nom}, ${LIBELLES_TYPES[l.type] ?? l.type}`,
        'data-x': l.x,
        'data-y': l.y,
        'data-site': estVille(l.type) ? '0' : '1',
        onclick: () => surSelection(l.id),
        onkeydown: (e) => {
          if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
            e.preventDefault();
            surSelection(l.id);
          }
        },
      },
      s('circle', { r: 16, class: 'lieu-zone' }),
      s('circle', { r: 15, class: 'lieu-selection' }),
      symbole(l),
      s(
        'text',
        { class: 'lieu-nom', y: l.type === 'megalopole' ? 24 : 19 },
        `${l.nom}${equipements}`,
      ),
    );
    noeuds.set(l.id, groupe);
    calqueLieux.append(groupe);
  }

  // ---------- Véhicules ----------
  const marqueurs = new Map<number, SVGGElement>();
  const maj = (): void => {
    for (const [id, g] of noeuds) g.classList.toggle('selectionne', jeu.etat.lieu === id);
    // Trajets en cours (pointillés) et véhicules à l'arrêt : regroupés par lieu.
    calqueTrajets.replaceChildren();
    calqueVehicules.replaceChildren();
    marqueurs.clear();
    const arretes = new Map<number, number>();
    for (const v of jeu.vehicules()) {
      if (v.trajet === null) {
        arretes.set(v.lieu, (arretes.get(v.lieu) ?? 0) + 1);
        continue;
      }
      const points = v.trajet.chemin
        .map((id) => `${(monde.lieux[id] as LieuPublic).x},${(monde.lieux[id] as LieuPublic).y}`)
        .join(' ');
      calqueTrajets.append(s('polyline', { points, class: 'trajet' }));
      const g = s(
        'g',
        { class: 'vehicule' },
        s('circle', { r: 11, class: 'vehicule-fond' }),
        s('text', { class: 'vehicule-icone', y: 5 }, '🚚'),
      );
      marqueurs.set(v.id, g);
      calqueVehicules.append(g);
    }
    for (const [lieu, nombre] of arretes) {
      const l = monde.lieux[lieu] as LieuPublic;
      const g = s(
        'g',
        { class: 'vehicule arret', 'data-x': l.x, 'data-y': l.y, 'data-decalage': 1 },
        s('circle', { r: 9, class: 'vehicule-fond' }),
        s('text', { class: 'vehicule-icone', y: 4 }, nombre > 1 ? `🚚${nombre}` : '🚚'),
      );
      calqueVehicules.append(g);
    }
    appliquerVue();
  };

  const animer = (): void => {
    const k = echelleEcran();
    const tick = jeu.tickEstime();
    for (const v of jeu.vehicules()) {
      const g = marqueurs.get(v.id);
      if (g === undefined || v.trajet === null) continue;
      const p = positionSurTrajet(monde.lieux, v.trajet, tick);
      g.setAttribute('transform', `translate(${p.x} ${p.y}) scale(${k})`);
    }
    for (const g of calqueVehicules.querySelectorAll<SVGGElement>('g.arret')) {
      g.setAttribute(
        'transform',
        `translate(${g.dataset['x']} ${g.dataset['y']}) scale(${k}) translate(14 -14)`,
      );
    }
  };

  // ---------- Déplacement et zoom ----------
  const limiter = (v: Vue): Vue => {
    const w = Math.min(total.w * ZOOM_MAX, Math.max(total.w * ZOOM_MIN, v.w));
    const h = (w / v.w) * v.h;
    return { x: v.x, y: v.y, w, h };
  };
  const zoomerEn = (facteur: number, cx: number, cy: number): void => {
    const neuf = limiter({ ...vue, w: vue.w * facteur, h: vue.h * facteur });
    const f = neuf.w / vue.w;
    vue = { x: cx - (cx - vue.x) * f, y: cy - (cy - vue.y) * f, w: neuf.w, h: neuf.h };
    appliquerVue();
  };
  const versCarte = (px: number, py: number): { x: number; y: number } => {
    const r = svg.getBoundingClientRect();
    const k = echelleEcran();
    // Avec « meet », la carte est centrée dans la zone : on retire la marge éventuelle.
    const ox = (r.width - vue.w / k) / 2;
    const oy = (r.height - vue.h / k) / 2;
    return { x: vue.x + (px - r.left - ox) * k, y: vue.y + (py - r.top - oy) * k };
  };

  const pointeurs = new Map<number, { x: number; y: number }>();
  let deplace = false;
  let distancePincement = 0;

  svg.addEventListener('pointerdown', (e) => {
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    deplace = false;
    distancePincement = pointeurs.size === 2 ? distance() : 0;
  });
  const distance = (): number => {
    const [a, b] = [...pointeurs.values()];
    return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
  };
  const surMouvement = (e: PointerEvent): void => {
    const avant = pointeurs.get(e.pointerId);
    if (avant === undefined) return;
    const apres = { x: e.clientX, y: e.clientY };
    if (pointeurs.size === 1) {
      const dx = apres.x - avant.x;
      const dy = apres.y - avant.y;
      if (!deplace && Math.hypot(dx, dy) < 6) return;
      deplace = true;
      const k = echelleEcran();
      vue = { ...vue, x: vue.x - dx * k, y: vue.y - dy * k };
      pointeurs.set(e.pointerId, apres);
      appliquerVue();
    } else if (pointeurs.size === 2) {
      pointeurs.set(e.pointerId, apres);
      const d = distance();
      if (distancePincement > 0 && d > 0) {
        const [a, b] = [...pointeurs.values()] as [
          { x: number; y: number },
          { x: number; y: number },
        ];
        const c = versCarte((a.x + b.x) / 2, (a.y + b.y) / 2);
        zoomerEn(distancePincement / d, c.x, c.y);
      }
      distancePincement = d;
      deplace = true;
    }
  };
  const surFin = (e: PointerEvent): void => {
    pointeurs.delete(e.pointerId);
    distancePincement = 0;
  };
  window.addEventListener('pointermove', surMouvement);
  window.addEventListener('pointerup', surFin);
  window.addEventListener('pointercancel', surFin);
  // Un glissement ne doit pas sélectionner le lieu sous le doigt.
  svg.addEventListener(
    'click',
    (e) => {
      if (deplace) {
        e.stopPropagation();
        deplace = false;
      }
    },
    true,
  );
  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const c = versCarte(e.clientX, e.clientY);
      zoomerEn(e.deltaY > 0 ? 1.15 : 1 / 1.15, c.x, c.y);
    },
    { passive: false },
  );
  const redimension = new ResizeObserver(appliquerVue);
  redimension.observe(svg);

  maj();
  return {
    element: svg,
    maj,
    animer,
    recentrer: () => {
      vue = { ...total };
      appliquerVue();
    },
    zoomer: (facteur) => zoomerEn(facteur, vue.x + vue.w / 2, vue.y + vue.h / 2),
    detruire: () => {
      redimension.disconnect();
      window.removeEventListener('pointermove', surMouvement);
      window.removeEventListener('pointerup', surFin);
      window.removeEventListener('pointercancel', surFin);
    },
  };
}
