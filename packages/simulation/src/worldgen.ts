import { BIENS, MONDE_DATA, type TypeLieu, type TypeSite, type TypeVille } from '@magnatte/shared';
import type { Params } from './params.js';
import { createRng, next, nextInt, nextRange, shuffle, type RngState } from './rng.js';
import type { Carte, Liaison, Lieu, Mode } from './types.js';

/**
 * Constantes de géométrie du générateur : elles façonnent la forme de la carte (deux masses
 * séparées par un détroit) et ne sont pas des valeurs d'équilibrage du jeu.
 */
const GEO = {
  regions: [
    { x0: 40, x1: 430 },
    { x0: 570, x1: 960 },
  ],
  y0: 40,
  y1: 560,
  centreDetroit: 500,
  distMinVilles: 110,
  distMinSites: 60,
  detourMax: 0.25,
  voisinsExtra: 3,
  porteeExtra: 220,
  partMasse0: 0.58,
  tentatives: 60,
} as const;

interface Point {
  x: number;
  y: number;
}

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Place `n` points dans une région en respectant une distance minimale (relâchée si besoin). */
function placer(
  rng: RngState,
  n: number,
  region: { x0: number; x1: number },
  existants: Point[],
  distMin: number,
): Point[] {
  const places: Point[] = [];
  let dMin = distMin;
  let essais = 0;
  while (places.length < n) {
    const p = { x: nextRange(rng, region.x0, region.x1), y: nextRange(rng, GEO.y0, GEO.y1) };
    if ([...existants, ...places].every((q) => distance(p, q) >= dMin)) places.push(p);
    if (++essais % 150 === 0) dMin *= 0.9;
  }
  return places;
}

/** Répartit `total` éléments selon des poids (plus fort reste), au moins 1 par type. */
export function repartir(total: number, poids: Record<string, number>): Record<string, number> {
  const types = Object.keys(poids);
  const somme = types.reduce((s, t) => s + poids[t], 0);
  const parts: Record<string, number> = {};
  const restes: { type: string; reste: number }[] = [];
  let attribue = 0;
  for (const t of types) {
    const exact = (total * poids[t]) / somme;
    parts[t] = Math.max(1, Math.floor(exact));
    attribue += parts[t];
    restes.push({ type: t, reste: exact - Math.floor(exact) });
  }
  restes.sort((a, b) => b.reste - a.reste);
  let i = 0;
  while (attribue < total) {
    parts[restes[i % restes.length].type] += 1;
    attribue++;
    i++;
  }
  while (attribue > total) {
    const plusGrand = types.reduce<string>((m, t) => (parts[t] > parts[m] ? t : m), types[0]);
    if (parts[plusGrand] <= 1) break;
    parts[plusGrand] -= 1;
    attribue--;
  }
  return parts;
}

function genererUneFois(graine: number, p: Params, rng: RngState): Carte {
  const { nbGrandesVilles: nbG, nbVilles: nbV, nbSites, nbPorts, nbAeroports, echelleKm } = p.monde;
  const typesVilles: TypeVille[] = [
    'megalopole',
    ...Array<TypeVille>(nbG).fill('grande_ville'),
    ...Array<TypeVille>(nbV).fill('ville'),
  ];
  const nbVillesTotal = typesVilles.length;

  // Masses terrestres : la mégalopole à l'ouest, les grandes villes en alternance.
  const masseVille: (0 | 1)[] = [0];
  for (let i = 0; i < nbG; i++) masseVille.push(i % 2 === 0 ? 1 : 0);
  const cibleMasse0 = Math.round(nbVillesTotal * GEO.partMasse0);
  let enMasse0 = masseVille.filter((m) => m === 0).length;
  for (let i = 0; i < nbV; i++) {
    if (enMasse0 < cibleMasse0) {
      masseVille.push(0);
      enMasse0++;
    } else masseVille.push(1);
  }

  const noms = shuffle(rng, MONDE_DATA.noms);
  const lieux: Lieu[] = [];
  const ajouter = (type: TypeLieu, masse: 0 | 1, pt: Point, facteurTaille: number): Lieu => {
    const lieu: Lieu = {
      id: lieux.length,
      nom: noms[lieux.length],
      type,
      x: Math.round(pt.x),
      y: Math.round(pt.y),
      masse,
      port: false,
      aeroport: false,
      facteurTaille,
      ressources: [],
    };
    lieux.push(lieu);
    return lieu;
  };

  // Positions : villes d'abord, puis sites, masse par masse.
  const typeSites: TypeSite[] = [];
  const parts = repartir(nbSites, MONDE_DATA.repartitionSites);
  for (const t of Object.keys(parts))
    for (let i = 0; i < parts[t]; i++) typeSites.push(t as TypeSite);
  const typeSitesMelanges = shuffle(rng, typeSites);

  for (const masse of [0, 1] as const) {
    const indices = typesVilles.map((_, i) => i).filter((i) => masseVille[i] === masse);
    const points = placer(rng, indices.length, GEO.regions[masse], [], GEO.distMinVilles);
    indices.forEach((i, k) => {
      ajouter(typesVilles[i], masse, points[k], nextRange(rng, 0.85, 1.15));
    });
  }
  const villes = [...lieux];
  for (const masse of [0, 1] as const) {
    const indices = typeSitesMelanges.map((_, i) => i).filter((i) => i % 2 === masse);
    const points = placer(
      rng,
      indices.length,
      GEO.regions[masse],
      villes.filter((v) => v.masse === masse),
      GEO.distMinSites,
    );
    indices.forEach((i, k) => ajouter(typeSitesMelanges[i], masse, points[k], 1));
  }

  // Routes : arbre couvrant minimal par masse, puis liaisons supplémentaires entre voisins.
  const liaisons: Liaison[] = [];
  const cles = new Set<string>();
  const lier = (a: Lieu, b: Lieu, mode: Mode, facteurDetour: number): void => {
    const cle = `${mode}:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`;
    if (cles.has(cle)) return;
    cles.add(cle);
    liaisons.push({
      id: liaisons.length,
      a: a.id,
      b: b.id,
      mode,
      km: Math.max(5, Math.round(distance(a, b) * echelleKm * facteurDetour)),
      facteurCapacite: Math.round(nextRange(rng, 0.7, 1.3) * 100) / 100,
    });
  };
  for (const masse of [0, 1] as const) {
    const noeuds = lieux.filter((l) => l.masse === masse);
    const relies = [noeuds[0]];
    const restants = noeuds.slice(1);
    while (restants.length > 0) {
      let meilleur = { i: 0, j: 0, d: Infinity };
      restants.forEach((r, i) =>
        relies.forEach((s, j) => {
          const d = distance(r, s);
          if (d < meilleur.d) meilleur = { i, j, d };
        }),
      );
      const [nouveau] = restants.splice(meilleur.i, 1);
      lier(nouveau, relies[meilleur.j], 'route', 1 + nextRange(rng, 0, GEO.detourMax));
      relies.push(nouveau);
    }
    for (const a of noeuds) {
      const voisins = noeuds
        .filter((b) => b.id !== a.id)
        .sort((u, v) => distance(a, u) - distance(a, v))
        .slice(0, GEO.voisinsExtra);
      for (const b of voisins) {
        if (distance(a, b) <= GEO.porteeExtra && next(rng) < p.monde.liaisonsSupplementaires) {
          lier(a, b, 'route', 1 + nextRange(rng, 0, GEO.detourMax));
        }
      }
    }
  }

  // Ports : la mégalopole d'abord, puis les villes les plus proches du détroit, réparties entre masses.
  const parCote = (masse: 0 | 1): Lieu[] =>
    villes
      .filter((v) => v.masse === masse)
      .sort((u, v) => Math.abs(u.x - GEO.centreDetroit) - Math.abs(v.x - GEO.centreDetroit));
  const candidatsPorts = [parCote(0), parCote(1)];
  const mega = lieux.find((l) => l.type === 'megalopole') as Lieu;
  candidatsPorts[0] = [mega, ...candidatsPorts[0].filter((l) => l.id !== mega.id)];
  const ports: Lieu[] = [];
  for (let i = 0; ports.length < nbPorts; i++) {
    const liste = candidatsPorts[i % 2];
    const rang = Math.floor(i / 2);
    if (rang >= liste.length && rang >= candidatsPorts[(i + 1) % 2].length) break;
    const choix = liste[rang];
    if (choix !== undefined) ports.push(choix);
  }
  ports.forEach((l) => (l.port = true));

  // Aéroports : la mégalopole, une ville de l'autre masse, puis les plus grandes villes.
  const rangType = (l: Lieu): number =>
    l.type === 'megalopole' ? 0 : l.type === 'grande_ville' ? 1 : 2;
  const parTaille = shuffle(rng, villes).sort((u, v) => rangType(u) - rangType(v));
  const aeroports: Lieu[] = [mega];
  const autreMasse = parTaille.find((l) => l.masse === 1);
  if (autreMasse !== undefined) aeroports.push(autreMasse);
  for (const l of parTaille)
    if (aeroports.length < nbAeroports && !aeroports.includes(l)) aeroports.push(l);
  aeroports.slice(0, nbAeroports).forEach((l) => (l.aeroport = true));

  // Liaisons maritimes et aériennes entre toutes les paires de ports / d'aéroports.
  for (const [i, a] of ports.entries()) for (const b of ports.slice(i + 1)) lier(a, b, 'mer', 1.1);
  const equipes = lieux.filter((l) => l.aeroport);
  for (const [i, a] of equipes.entries())
    for (const b of equipes.slice(i + 1)) lier(a, b, 'air', 1);

  // Ressources : chaque matière première sur 1 à 3 sites ; certaines limitées à une seule masse.
  const sites = lieux.filter(
    (l) => l.type !== 'megalopole' && l.type !== 'grande_ville' && l.type !== 'ville',
  );
  for (const [indice, bien] of BIENS.entries()) {
    if (bien.niveau !== 1) continue;
    let candidats = sites.filter((s) => bien.sites?.includes(s.type as TypeSite));
    if (next(rng) < 0.4) {
      const masse = nextInt(rng, 0, 1) as 0 | 1;
      const restreints = candidats.filter((s) => s.masse === masse);
      if (restreints.length > 0) candidats = restreints;
    }
    const nb = Math.min(candidats.length, nextInt(rng, 1, 3));
    for (const site of shuffle(rng, candidats).slice(0, nb)) {
      site.ressources.push({
        bien: indice,
        poids: Math.round(nextRange(rng, 0.6, 1.4) * 100) / 100,
      });
    }
  }
  for (const site of sites) {
    if (site.ressources.length > 0) continue;
    const possibles = BIENS.map((b, i) => ({ b, i })).filter(
      ({ b }) => b.niveau === 1 && b.sites?.includes(site.type as TypeSite),
    );
    const choix = possibles[nextInt(rng, 0, possibles.length - 1)];
    if (choix !== undefined) site.ressources.push({ bien: choix.i, poids: 1 });
  }
  // Garantie (décision 035) : chaque masse terrestre a au moins un site de chaque matière première. Sans cela, une
  // masse entière dépendrait du transport maritime pour un bien essentiel, et c'est le reste du monde qui comble
  // l'écart quand les cargos ne sont pas rentables. Le site choisi est de préférence du type prévu pour la matière.
  for (const masse of [0, 1] as const) {
    for (const [indice, bien] of BIENS.entries()) {
      if (bien.niveau !== 1) continue;
      const surMasse = sites.filter((s) => s.masse === masse);
      if (surMasse.some((s) => s.ressources.some((r) => r.bien === indice))) continue;
      const compatibles = surMasse.filter((s) => bien.sites?.includes(s.type as TypeSite));
      const pool = compatibles.length > 0 ? compatibles : surMasse;
      if (pool.length === 0) continue;
      const choisi = pool.reduce((a, b) => (b.ressources.length < a.ressources.length ? b : a));
      choisi.ressources.push({
        bien: indice,
        poids: Math.round(nextRange(rng, 0.6, 1.4) * 100) / 100,
      });
    }
  }

  return { graine, lieux, liaisons };
}

/** Vérifie les garanties de la carte : retourne la liste des problèmes (vide si valide). */
export function verifierCarte(carte: Carte): string[] {
  const problemes: string[] = [];
  const n = carte.lieux.length;
  const voisins: number[][] = carte.lieux.map(() => []);
  for (const l of carte.liaisons) {
    voisins[l.a].push(l.b);
    voisins[l.b].push(l.a);
  }
  const vus = new Set<number>([0]);
  const pile = [0];
  while (pile.length > 0) {
    for (const v of voisins[pile.pop() as number])
      if (!vus.has(v)) {
        vus.add(v);
        pile.push(v);
      }
  }
  if (vus.size !== n) problemes.push('Des lieux sont inaccessibles.');
  for (const masse of [0, 1]) {
    if (!carte.lieux.some((l) => l.masse === masse && l.port))
      problemes.push(`Aucun port sur la masse ${masse}.`);
    const routes = carte.liaisons.filter((l) => l.mode === 'route');
    const noeuds = carte.lieux.filter((l) => l.masse === masse);
    const atteints = new Set<number>([noeuds[0].id]);
    let change = true;
    while (change) {
      change = false;
      for (const r of routes) {
        if (atteints.has(r.a) !== atteints.has(r.b)) {
          atteints.add(r.a);
          atteints.add(r.b);
          change = true;
        }
      }
    }
    if (atteints.size !== noeuds.length)
      problemes.push(`Le réseau routier de la masse ${masse} n’est pas connexe.`);
  }
  if (
    !carte.liaisons.some(
      (l) => l.mode === 'mer' && carte.lieux[l.a].masse !== carte.lieux[l.b].masse,
    )
  ) {
    problemes.push('Aucune liaison maritime entre les deux masses.');
  }
  for (const [i, b] of BIENS.entries()) {
    if (b.niveau !== 1) continue;
    for (const masse of [0, 1]) {
      if (!carte.lieux.some((l) => l.masse === masse && l.ressources.some((r) => r.bien === i)))
        problemes.push(`Aucun site de la masse ${masse} ne produit « ${b.nom} ».`);
    }
  }
  return problemes;
}

/** Génère la carte depuis une graine : même graine et mêmes paramètres, même carte. */
export function genererCarte(graine: number, p: Params): Carte {
  const rng = createRng(graine);
  for (let essai = 0; essai < GEO.tentatives; essai++) {
    const carte = genererUneFois(graine, p, rng);
    if (verifierCarte(carte).length === 0) return carte;
  }
  throw new Error(`Impossible de générer une carte valide pour la graine ${graine}.`);
}
