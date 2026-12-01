import {
  genererGeographie,
  type Geographie,
  type LiaisonPublique,
  type LieuPublic,
  type VehiculePublic,
} from '@magnatte/shared';
import { h, s } from '../dom.js';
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
  /** Légende, interrupteurs des couches et infobulle : à placer au-dessus de la carte. */
  controles: HTMLElement;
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

/** Position le long d'un tronçon entre deux lieux selon le tick estimé. */
export function positionSurTroncon(
  lieux: LieuPublic[],
  a: number,
  b: number,
  t0: number,
  t1: number,
  tick: number,
): { x: number; y: number; cap: number } {
  const f = t1 > t0 ? Math.min(1, Math.max(0, (tick - t0) / (t1 - t0))) : 1;
  const pa = pos(lieux, a);
  const pb = pos(lieux, b);
  return {
    x: pa.x + (pb.x - pa.x) * f,
    y: pa.y + (pb.y - pa.y) * f,
    cap: (Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI,
  };
}

/** Couleur stable d'une société (teinte tirée de son identifiant). */
export const couleurSociete = (id: number): string => `hsl(${(id * 47) % 360} 65% 45%)`;

const REGLAGES_CLE = 'magnatte.carte';
interface Couches {
  miens: boolean;
  autres: boolean;
  negociants: boolean;
}
function lireCouches(): Couches {
  try {
    return {
      miens: true,
      autres: true,
      negociants: true,
      ...(JSON.parse(localStorage.getItem(REGLAGES_CLE) ?? '{}') as Partial<Couches>),
    };
  } catch {
    return { miens: true, autres: true, negociants: true };
  }
}
const geographies = new Map<number, Geographie>();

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
  const calqueGeo = s('g', { class: 'geo' });
  const calqueLiaisons = s('g');
  const calqueSurimpression = s('g');
  const calqueNegociants = s('g', { class: 'couche-negociants' });
  const calqueTrajets = s('g');
  const calqueLieux = s('g');
  const calqueAutres = s('g', { class: 'couche-autres' });
  const calqueVehicules = s('g', { class: 'couche-miens' });
  svg.append(
    calqueGeo,
    calqueLiaisons,
    calqueSurimpression,
    calqueNegociants,
    calqueTrajets,
    calqueLieux,
    calqueAutres,
    calqueVehicules,
  );

  // ---------- Géographie : océan, plateau, deux masses terrestres, estuaires, forêts et collines ----------
  let geo = geographies.get(monde.graine);
  if (geo === undefined) {
    geo = genererGeographie(monde);
    geographies.set(monde.graine, geo);
  }
  calqueGeo.append(
    s('path', { d: geo.couches.plateau, class: 'plateau', 'fill-rule': 'evenodd' }),
    s('path', { d: geo.couches.terre, class: 'cote', 'fill-rule': 'evenodd' }),
    s('path', { d: geo.couches.terre, class: 'terre', 'fill-rule': 'evenodd' }),
    s('path', { d: geo.couches.haut, class: 'relief', 'fill-rule': 'evenodd' }),
    s('path', { d: geo.couches.forets, class: 'foret', 'fill-rule': 'evenodd' }),
    ...geo.collines.map((c) =>
      s('path', {
        d: `M${c.x - 6} ${c.y + 3} L${c.x} ${c.y - 5} L${c.x + 6} ${c.y + 3}`,
        class: 'colline',
      }),
    ),
  );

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
  const trace = (l: LiaisonPublique): SVGElement => {
    const a = monde.lieux[l.a] as LieuPublic;
    const b = monde.lieux[l.b] as LieuPublic;
    if (l.mode !== 'air')
      return s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `liaison liaison-${l.mode}` });
    // Liaison aérienne : arc fin (point de contrôle décalé perpendiculairement).
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return s('path', {
      d: `M${a.x} ${a.y} Q${mx - dy * 0.18} ${my + dx * 0.18} ${b.x} ${b.y}`,
      class: 'liaison liaison-air',
    });
  };
  for (const l of monde.liaisons) calqueLiaisons.append(trace(l));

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

  // ---------- Couches et légende ----------
  const couches = lireCouches();
  const infobulle = h('p', { class: 'carte-info', role: 'status', hidden: true });
  const appliquerCouches = (): void => {
    calqueVehicules.setAttribute('display', couches.miens ? 'inline' : 'none');
    calqueAutres.setAttribute('display', couches.autres ? 'inline' : 'none');
    calqueNegociants.setAttribute('display', couches.negociants ? 'inline' : 'none');
    try {
      localStorage.setItem(REGLAGES_CLE, JSON.stringify(couches));
    } catch {
      /* réglage non conservé */
    }
  };
  const interrupteur = (cle: keyof Couches, texte: string): HTMLElement => {
    const c = h('input', { type: 'checkbox', ...(couches[cle] ? { checked: true } : {}) });
    c.addEventListener('change', () => {
      couches[cle] = c.checked;
      appliquerCouches();
    });
    return h('label', { class: 'case' }, c, texte);
  };
  const legendeLigne = (classe: string, texte: string): HTMLElement =>
    h(
      'li',
      {},
      (() => {
        const e = s(
          'svg',
          { class: 'legende-trait', viewBox: '0 0 32 8', 'aria-hidden': 'true' },
          s('line', { x1: 0, y1: 4, x2: 32, y2: 4, class: `liaison ${classe}` }),
        );
        return e;
      })(),
      texte,
    );
  const legende = h(
    'details',
    { class: 'carte-legende' },
    h('summary', {}, 'Légende et couches'),
    h(
      'div',
      { class: 'cases' },
      interrupteur('miens', 'Mes camions'),
      interrupteur('autres', 'Camions des autres joueurs'),
      interrupteur('negociants', 'Flux des transporteurs'),
    ),
    h(
      'ul',
      { class: 'legende' },
      legendeLigne('liaison-route', 'Route'),
      legendeLigne('liaison-mer', 'Liaison maritime'),
      legendeLigne('liaison-air', 'Liaison aérienne'),
      h('li', {}, '★ mégalopole · ● ville · ▲ ◆ ■ sites de ressources · ⚓ port · ✈ aéroport'),
      h(
        'li',
        {},
        '🚚 vos camions (flèche : sens, nom : destination) · points colorés : camions des autres joueurs',
      ),
    ),
  );
  const bandeauSurimpression = h('p', { class: 'carte-surimpression', hidden: true });
  const controles = h(
    'div',
    { class: 'carte-controles' },
    legende,
    bandeauSurimpression,
    infobulle,
  );
  appliquerCouches();

  // ---------- Véhicules ----------
  const marqueurs = new Map<number, SVGGElement>();
  const autres = new Map<
    number,
    { g: SVGGElement; v: (typeof jeu.etat.vehiculesVisibles)[number] }
  >();
  const negociants: {
    g: SVGElement;
    a: LieuPublic;
    b: LieuPublic;
    i: number;
    n: number;
    liaison: number;
  }[] = [];
  const PERIODE_NEGOCIANTS_S = 45;
  const maj = (): void => {
    for (const [id, g] of noeuds) g.classList.toggle('selectionne', jeu.etat.lieu === id);
    calqueTrajets.replaceChildren();
    calqueVehicules.replaceChildren();
    calqueAutres.replaceChildren();
    calqueNegociants.replaceChildren();
    calqueSurimpression.replaceChildren();
    marqueurs.clear();
    autres.clear();
    negociants.length = 0;

    // Courants surlignés depuis les analyses.
    const sur = jeu.etat.surimpression;
    bandeauSurimpression.hidden = sur === null;
    if (sur !== null) {
      const max = Math.max(...sur.liaisons.map((x) => x.quantite), 1);
      bandeauSurimpression.replaceChildren(
        `${sur.libelle} `,
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              jeu.etat.surimpression = null;
              maj();
            },
          },
          'Effacer',
        ),
      );
      for (const x of sur.liaisons) {
        const l = monde.liaisons[x.liaison];
        if (l === undefined) continue;
        const el = trace(l);
        el.setAttribute('class', 'liaison courant');
        el.setAttribute('stroke-width', String(2 + (x.quantite / max) * 9));
        calqueSurimpression.append(el);
      }
    }

    // Flux des transporteurs simulés : quelques points discrets par liaison, sans interaction.
    for (const [liaison, ab, ba] of jeu.etat.fluxNegociants) {
      const l = monde.liaisons[liaison];
      if (l === undefined) continue;
      const a = monde.lieux[l.a] as LieuPublic;
      const b = monde.lieux[l.b] as LieuPublic;
      for (const [sens, n] of [
        [0, ab],
        [1, ba],
      ] as const) {
        const nb = Math.min(3, n);
        for (let i = 0; i < nb; i++) {
          const g = s('circle', { r: 2.2, class: `point-negociants point-negociants-${l.mode}` });
          negociants.push({ g, a: sens === 0 ? a : b, b: sens === 0 ? b : a, i, n: nb, liaison });
          calqueNegociants.append(g);
        }
      }
    }

    // Camions des autres joueurs : points colorés, moins marqués que les vôtres ; véhicules des négociants
    // simulés : petits points discrets (échantillon), rattachés à la couche des flux.
    const miens = new Set(jeu.vehicules().map((v) => v.id));
    for (const v of jeu.etat.vehiculesVisibles) {
      if (miens.has(v.id)) continue;
      const g = s(
        'g',
        {
          class: v.simule ? 'autre autre-negociant' : 'autre',
          role: 'button',
          'aria-label': `${v.simule ? 'Véhicule' : 'Camion'} de ${v.nomSociete}`,
          onclick: (e) => {
            e.stopPropagation();
            infobulle.hidden = false;
            infobulle.textContent = `${v.nomSociete} — ${v.proprietaire}`;
          },
        },
        s('circle', { r: v.simule ? 6 : 9, class: 'autre-zone' }),
        s('circle', {
          r: v.simule ? 2.4 : 4.5,
          fill: couleurSociete(v.societe),
          class: 'autre-point',
        }),
        s('path', { d: 'M5 0 L9 0', class: 'autre-cap', stroke: couleurSociete(v.societe) }),
      );
      autres.set(v.id, { g, v });
      (v.simule ? calqueNegociants : calqueAutres).append(g);
    }

    // Vos camions : bien visibles, avec le sens du déplacement et la destination.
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
      const destination =
        monde.lieux[v.destination ?? v.trajet.chemin[v.trajet.chemin.length - 1] ?? 0]?.nom ?? '';
      const g = s(
        'g',
        { class: 'vehicule' },
        s('path', { d: 'M13 0 L21 -5 L21 5 Z', class: 'vehicule-fleche' }),
        s('circle', { r: 11, class: 'vehicule-fond' }),
        s('text', { class: 'vehicule-icone', y: 5 }, '🚚'),
        s('text', { class: 'vehicule-dest', y: -15 }, `→ ${destination}`),
      );
      marqueurs.set(v.id, g);
      calqueVehicules.append(g);
    }
    for (const [lieu, nombre] of arretes) {
      const l = monde.lieux[lieu] as LieuPublic;
      const g = s(
        'g',
        { class: 'vehicule arret', 'data-x': l.x, 'data-y': l.y },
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
      const { chemin, ticks } = v.trajet;
      let i = 0;
      while (i + 2 < chemin.length && tick >= (ticks[i + 1] as number)) i++;
      const p = positionSurTroncon(
        monde.lieux,
        chemin[i] as number,
        chemin[i + 1] as number,
        ticks[i] as number,
        ticks[i + 1] as number,
        tick,
      );
      g.setAttribute('transform', `translate(${p.x} ${p.y}) scale(${k})`);
      g.firstElementChild?.setAttribute('transform', `rotate(${p.cap})`);
    }
    for (const { g, v } of autres.values()) {
      const p = positionSurTroncon(monde.lieux, v.a, v.b, v.t0, v.t1, tick);
      g.setAttribute('transform', `translate(${p.x} ${p.y}) scale(${k})`);
      g.lastElementChild?.setAttribute('transform', `rotate(${p.cap})`);
    }
    const t = Date.now() / 1000;
    for (const d of negociants) {
      const u = (t / PERIODE_NEGOCIANTS_S + d.i / d.n + d.liaison * 0.137) % 1;
      d.g.setAttribute('cx', String(d.a.x + (d.b.x - d.a.x) * u));
      d.g.setAttribute('cy', String(d.a.y + (d.b.y - d.a.y) * u));
      d.g.setAttribute('r', String(2.2 * k));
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
  svg.addEventListener('click', () => {
    infobulle.hidden = true;
  });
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
    controles,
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
