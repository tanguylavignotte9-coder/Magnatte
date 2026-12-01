import {
  BIENS,
  PERIODES,
  decimer,
  indicePanier,
  periodeEnTicks,
  poidsDuGroupe,
  variationPourcent,
  volatilite,
  type BilanLieu,
  type EvolutionVille,
  type FluxPaire,
  type PopulationVille,
  type Periode,
  type ReponseBilans,
  type ReponseFlux,
  type ReponseIndices,
  type ReponsePopulations,
  type ReponseSeries,
  type ReponseVille,
  type SerieMarche,
} from '@magnatte/shared';
import { TICKS_PAR_JOUR, estVille, type Etat, type Params } from '@magnatte/simulation';
import type { Base } from './db.js';
import { ErreurMetier } from './erreurs.js';

/** Bornes des réponses : la taille d'une réponse ne dépend pas de la durée du jeu. */
export const MAX_LIEUX_SERIE = 8;
export const MAX_POINTS_SERIE = 300;
export const MAX_POINTS_INDICE = 90;
export const MAX_PAIRES_FLUX = 40;
export const MAX_POINTS_VILLE = 24;
export const MAX_POINTS_POPULATION = 60;

const arrondi = (x: number, d = 2): number => {
  const f = 10 ** d;
  return Math.round(x * f) / f;
};

export function lirePeriode(valeur: string | null): Periode {
  if (valeur === null || valeur === '') return '7j';
  if (!(PERIODES as readonly string[]).includes(valeur))
    throw new ErreurMetier('Période inconnue : choisissez 24h, 7j, 30j ou tout.');
  return valeur as Periode;
}

export function lireBien(valeur: string | null): number {
  const i = BIENS.findIndex((b) => b.id === valeur);
  if (i < 0) throw new ErreurMetier('Bien inconnu.');
  return i;
}

/** Liste de lieux « 1,4,7 » : au plus `MAX_LIEUX_SERIE`, sans doublon, tous existants. */
export function lireLieux(valeur: string | null, nbLieux: number): number[] | 'tous' {
  if (valeur === null || valeur === '') throw new ErreurMetier('Indiquez au moins un lieu.');
  if (valeur === 'tous') return 'tous';
  const ids = valeur.split(',').map((x) => (/^\d{1,4}$/.test(x) ? Number(x) : -1));
  if (ids.length > MAX_LIEUX_SERIE)
    throw new ErreurMetier(`Au plus ${MAX_LIEUX_SERIE} lieux à la fois.`);
  if (ids.some((i) => i < 0 || i >= nbLieux)) throw new ErreurMetier('Lieu inconnu.');
  return [...new Set(ids)];
}

/** Premier tick de la fenêtre : tout l'historique si la période est « tout ». */
const debutFenetre = (etat: Etat, periode: Periode): number => {
  const ticks = periodeEnTicks(periode);
  return ticks === null ? 0 : Math.max(0, etat.tick - ticks);
};

/**
 * Le dernier point est l'instant présent : l'économie n'est recalculée que toutes les quelques minutes, donc
 * son débit sur un intervalle très court serait nul. On lui donne le débit du point précédent.
 */
function reporterDernier(debits: number[]): number[] {
  if (debits.length >= 3) debits[debits.length - 1] = debits[debits.length - 2] as number;
  return debits;
}

interface LigneSerie {
  tick: number;
  prix: number;
  stock: number;
  prod: number;
  conso: number;
  intr: number;
  imp: number;
  exp: number;
}

/** Séries d'un bien dans plusieurs lieux : les points enregistrés plus un point à l'instant présent. */
export function series(
  db: Base,
  etat: Etat,
  p: Params,
  bien: number,
  lieux: number[] | 'tous',
  periode: Periode,
): ReponseSeries {
  if (lieux === 'tous') return seriesTotales(db, etat, p, bien, periode);
  const g = p.biens.length;
  const debut = debutFenetre(etat, periode);
  const requete = db.prepare(
    'SELECT tick, prix, stock, prod, conso, intr, imp, exp FROM hist_marche WHERE bien = ? AND lieu = ? AND tick >= ? ORDER BY tick',
  );
  const resultat: SerieMarche[] = lieux.map((lieu) => {
    const lignes = requete.all(bien, lieu, debut) as unknown as LigneSerie[];
    const m = etat.marches[lieu * g + bien];
    if (
      m !== undefined &&
      (lignes.length === 0 || (lignes[lignes.length - 1] as LigneSerie).tick < etat.tick)
    ) {
      lignes.push({
        tick: etat.tick,
        prix: m.prix,
        stock: m.stock,
        prod: m.cumProd,
        conso: m.cumConso,
        intr: m.cumIntrants,
        imp: m.cumImport,
        exp: m.cumExport,
      });
    }
    // Débits par jour de jeu : différence des cumuls entre deux points successifs.
    const debit = (champ: 'prod' | 'imp' | 'exp' | 'consoTotale'): number[] =>
      lignes.map((_, i) => {
        const a = lignes[i === 0 ? 0 : i - 1];
        const b = lignes[i === 0 ? 1 : i];
        if (a === undefined || b === undefined || b.tick <= a.tick) return 0;
        const val = (x: LigneSerie): number =>
          champ === 'consoTotale' ? x.conso + x.intr : x[champ];
        return arrondi(((val(b) - val(a)) * TICKS_PAR_JOUR) / (b.tick - a.tick));
      });
    const complet = {
      t: lignes.map((l) => l.tick),
      prix: lignes.map((l) => arrondi(l.prix)),
      stock: lignes.map((l) => arrondi(l.stock)),
      production: reporterDernier(debit('prod')),
      consommation: reporterDernier(debit('consoTotale')),
      imports: reporterDernier(debit('imp')),
      exports: reporterDernier(debit('exp')),
    };
    const idx = decimer(
      complet.t.map((_, i) => i),
      MAX_POINTS_SERIE,
    );
    const pick = (a: number[]): number[] => idx.map((i) => a[i] as number);
    return {
      lieu,
      t: pick(complet.t),
      prix: pick(complet.prix),
      stock: pick(complet.stock),
      production: pick(complet.production),
      consommation: pick(complet.consommation),
      imports: pick(complet.imports),
      exports: pick(complet.exports),
    };
  });
  return {
    bien: BIENS[bien]?.id ?? '',
    periode,
    tickCourant: etat.tick,
    origineMs: etat.origineMs,
    series: resultat,
  };
}

/** Indices (panier, catégories, villes) et variations par bien sur une grille de points de la période. */
export function indices(db: Base, etat: Etat, p: Params, periode: Periode): ReponseIndices {
  const g = p.biens.length;
  const debut = debutFenetre(etat, periode);
  const ticksBruts = (
    db
      .prepare('SELECT DISTINCT tick FROM hist_marche WHERE tick >= ? ORDER BY tick')
      .all(debut) as unknown as { tick: number }[]
  ).map((r) => r.tick);
  const grille = decimer(ticksBruts, MAX_POINTS_INDICE);
  const vivant = grille[grille.length - 1] !== etat.tick;
  const nbLieux = etat.carte.lieux.length;

  /** Prix de chaque couple (lieu, bien) à chaque tick de la grille. */
  const prixAuTick = new Map<number, Float64Array>();
  const requete = db.prepare('SELECT lieu, bien, prix FROM hist_marche WHERE tick = ?');
  for (const tick of grille) {
    const tableau = new Float64Array(nbLieux * g);
    for (const r of requete.all(tick) as unknown as { lieu: number; bien: number; prix: number }[])
      tableau[r.lieu * g + r.bien] = r.prix;
    prixAuTick.set(tick, tableau);
  }
  if (vivant)
    prixAuTick.set(
      etat.tick,
      Float64Array.from(etat.marches, (m) => m.prix),
    );
  const ticks = vivant ? [...grille, etat.tick] : grille;

  const prixBase = p.biens.map((b) => b.prixBase);
  const paniers = p.biens.map((b) => b.panier);
  const villes = etat.carte.lieux.filter(estVille).map((l) => l.id);
  const niveaux = [1, 2, 3] as const;
  const poidsNiveau = niveaux.map((n) => poidsDuGroupe(paniers, (b) => p.biens[b]?.niveau === n));

  const prixDe = (tick: number, lieu: number): Float64Array =>
    (prixAuTick.get(tick) as Float64Array).subarray(lieu * g, (lieu + 1) * g);
  const panierNational = ticks.map((t) => {
    // Prix moyen national de chaque bien, puis indice pondéré par le panier des ménages.
    const moyen = new Float64Array(g);
    for (const v of villes)
      prixDe(t, v).forEach((x, b) => (moyen[b] = (moyen[b] as number) + x / villes.length));
    return arrondi(indicePanier(moyen, prixBase, paniers));
  });
  const categories = niveaux.map((niveau, k) => ({
    niveau,
    serie: ticks.map((t) => {
      const moyen = new Float64Array(g);
      for (let l = 0; l < nbLieux; l++)
        prixDe(t, l).forEach((x, b) => (moyen[b] = (moyen[b] as number) + x / nbLieux));
      return arrondi(indicePanier(moyen, prixBase, poidsNiveau[k] as number[]));
    }),
  }));
  const parVille = villes.map((lieu) => ({
    lieu,
    serie: ticks.map((t) => arrondi(indicePanier(prixDe(t, lieu), prixBase, paniers))),
  }));
  const parBien = p.biens.map((b, i) => {
    const moyenne = ticks.map((t) => {
      let s = 0;
      for (let l = 0; l < nbLieux; l++)
        s += (prixAuTick.get(t) as Float64Array)[l * g + i] as number;
      return s / nbLieux;
    });
    return {
      bien: BIENS[i]?.id ?? b.id,
      variation: arrondi(variationPourcent(moyenne)),
      volatilite: arrondi(volatilite(moyenne)),
    };
  });
  return {
    periode,
    tickCourant: etat.tick,
    origineMs: etat.origineMs,
    t: ticks,
    panier: panierNational,
    categories,
    villes: parVille,
    biens: parBien,
  };
}

/** Totaux sur la période : production, consommation, imports, exports par lieu (cumuls actuels moins cumuls au début). */
function totaux(db: Base, etat: Etat, p: Params, bien: number, debut: number) {
  const g = p.biens.length;
  const premier = db
    .prepare('SELECT min(tick) AS tick FROM hist_marche WHERE tick >= ?')
    .get(debut) as {
    tick: number | null;
  };
  // Toute la partie : les cumuls partent de zéro au tick 0.
  const tickDebut = debut === 0 ? 0 : (premier.tick ?? etat.tick);
  const anciens = new Map<number, LigneSerie>();
  for (const r of db
    .prepare(
      'SELECT lieu, tick, prix, stock, prod, conso, intr, imp, exp FROM hist_marche WHERE tick = ? AND bien = ?',
    )
    .all(tickDebut, bien) as unknown as (LigneSerie & { lieu: number })[])
    anciens.set(r.lieu, r);
  const lieux: BilanLieu[] = etat.carte.lieux.map((l) => {
    const m = etat.marches[l.id * g + bien];
    const a = anciens.get(l.id);
    return {
      lieu: l.id,
      production: arrondi((m?.cumProd ?? 0) - (a?.prod ?? 0)),
      consommation: arrondi(
        (m?.cumConso ?? 0) + (m?.cumIntrants ?? 0) - (a?.conso ?? 0) - (a?.intr ?? 0),
      ),
      imports: arrondi((m?.cumImport ?? 0) - (a?.imp ?? 0)),
      exports: arrondi((m?.cumExport ?? 0) - (a?.exp ?? 0)),
      stock: arrondi(m?.stock ?? 0),
    };
  });
  return { lieux, jours: arrondi(Math.max(0, etat.tick - tickDebut) / TICKS_PAR_JOUR, 2) };
}

export function bilans(
  db: Base,
  etat: Etat,
  p: Params,
  bien: number,
  periode: Periode,
): ReponseBilans {
  const { lieux, jours } = totaux(db, etat, p, bien, debutFenetre(etat, periode));
  return { bien: BIENS[bien]?.id ?? '', periode, jours, lieux };
}

/** Flux des transporteurs simulés, plus les flux du joueur lui-même (jamais ceux des autres joueurs). */
export function flux(
  db: Base,
  etat: Etat,
  p: Params,
  bien: number,
  periode: Periode,
  compte: number,
): ReponseFlux {
  const debut = debutFenetre(etat, periode);
  const jour = Math.floor(debut / TICKS_PAR_JOUR);
  const paires = db
    .prepare(
      `SELECT origine, destination, sum(quantite) AS quantite, sum(nb) AS expeditions FROM hist_flux
       WHERE bien = ? AND jour >= ? GROUP BY origine, destination ORDER BY quantite DESC LIMIT ?`,
    )
    .all(bien, jour, MAX_PAIRES_FLUX) as unknown as FluxPaire[];
  const liaisons = db
    .prepare(
      'SELECT liaison, sum(quantite) AS quantite FROM hist_flux_liaison WHERE bien = ? AND jour >= ? GROUP BY liaison ORDER BY quantite DESC',
    )
    .all(bien, jour) as unknown as { liaison: number; quantite: number }[];
  const miens = db
    .prepare(
      `SELECT origine, destination, sum(quantite) AS quantite, sum(nb) AS expeditions FROM hist_flux_joueur
       WHERE compte = ? AND bien = ? AND jour >= ? GROUP BY origine, destination ORDER BY quantite DESC LIMIT ?`,
    )
    .all(compte, bien, jour, MAX_PAIRES_FLUX) as unknown as FluxPaire[];
  const t = totaux(db, etat, p, bien, debut);
  const prod = t.lieux.reduce((s, l) => s + l.production, 0);
  const imp = t.lieux.reduce((s, l) => s + l.imports, 0);
  return {
    bien: BIENS[bien]?.id ?? '',
    periode,
    jours: t.jours,
    paires: paires.map((x) => ({ ...x, quantite: arrondi(x.quantite) })),
    liaisons: liaisons.map((x) => ({ liaison: x.liaison, quantite: arrondi(x.quantite) })),
    miens: miens.map((x) => ({ ...x, quantite: arrondi(x.quantite) })),
    partImports: prod + imp > 0 ? arrondi((imp / (prod + imp)) * 100, 1) : 0,
  };
}

/** Série agrégée sur tous les lieux (lieu −1) : prix moyen, stocks et débits additionnés. */
function seriesTotales(
  db: Base,
  etat: Etat,
  p: Params,
  bien: number,
  periode: Periode,
): ReponseSeries {
  const g = p.biens.length;
  const lignes = db
    .prepare(
      `SELECT tick, avg(prix) AS prix, sum(stock) AS stock, sum(prod) AS prod, sum(conso) AS conso,
              sum(intr) AS intr, sum(imp) AS imp, sum(exp) AS exp
       FROM hist_marche WHERE bien = ? AND tick >= ? GROUP BY tick ORDER BY tick`,
    )
    .all(bien, debutFenetre(etat, periode)) as unknown as LigneSerie[];
  if (lignes.length === 0 || (lignes[lignes.length - 1] as LigneSerie).tick < etat.tick) {
    const ms = etat.marches.filter((_, i) => i % g === bien);
    const somme = (f: (m: (typeof ms)[number]) => number): number =>
      ms.reduce((t, m) => t + f(m), 0);
    lignes.push({
      tick: etat.tick,
      prix: somme((m) => m.prix) / ms.length,
      stock: somme((m) => m.stock),
      prod: somme((m) => m.cumProd),
      conso: somme((m) => m.cumConso),
      intr: somme((m) => m.cumIntrants),
      imp: somme((m) => m.cumImport),
      exp: somme((m) => m.cumExport),
    });
  }
  const debit = (val: (x: LigneSerie) => number): number[] =>
    lignes.map((_, i) => {
      const a = lignes[i === 0 ? 0 : i - 1];
      const b = lignes[i === 0 ? 1 : i];
      if (a === undefined || b === undefined || b.tick <= a.tick) return 0;
      return arrondi(((val(b) - val(a)) * TICKS_PAR_JOUR) / (b.tick - a.tick));
    });
  const complet = {
    t: lignes.map((l) => l.tick),
    prix: lignes.map((l) => arrondi(l.prix)),
    stock: lignes.map((l) => arrondi(l.stock)),
    production: reporterDernier(debit((x) => x.prod)),
    consommation: reporterDernier(debit((x) => x.conso + x.intr)),
    imports: reporterDernier(debit((x) => x.imp)),
    exports: reporterDernier(debit((x) => x.exp)),
  };
  const idx = decimer(
    complet.t.map((_, i) => i),
    MAX_POINTS_SERIE,
  );
  const pick = (a: number[]): number[] => idx.map((i) => a[i] as number);
  return {
    bien: BIENS[bien]?.id ?? '',
    periode,
    tickCourant: etat.tick,
    origineMs: etat.origineMs,
    series: [
      {
        lieu: -1,
        t: pick(complet.t),
        prix: pick(complet.prix),
        stock: pick(complet.stock),
        production: pick(complet.production),
        consommation: pick(complet.consommation),
        imports: pick(complet.imports),
        exports: pick(complet.exports),
      },
    ],
  };
}

/** Population d'une ville : habitants, tendance du moment (`null` hors des villes). */
export function populationVille(etat: Etat, p: Params, id: number): PopulationVille | null {
  const lieu = etat.carte.lieux[id];
  const pop = etat.populations[id];
  if (lieu === undefined || pop === undefined || !estVille(lieu)) return null;
  const c = p.croissance;
  return {
    habitants: Math.round(pop.habitants * 1000),
    initiale: Math.round(pop.initiale * 1000),
    tauxAnnuel: Math.pow(1 + pop.taux, 365) - 1,
    tendance:
      pop.taux > 0.1 * c.tauxMax
        ? 'croissance'
        : pop.taux < -0.1 * c.declinMax
          ? 'declin'
          : 'stable',
  };
}

/** Série de population d'une ville sur la période (échantillons journaliers, dernier point = maintenant). */
function seriePopulation(db: Base, etat: Etat, lieu: number, debut: number, max: number): number[] {
  const lignes = db
    .prepare('SELECT habitants FROM hist_population WHERE lieu = ? AND jour >= ? ORDER BY jour')
    .all(lieu, Math.floor(debut / TICKS_PAR_JOUR)) as unknown as { habitants: number }[];
  const valeurs = [...lignes.map((l) => l.habitants), etat.populations[lieu]?.habitants ?? 0];
  return decimer(
    valeurs.map((_, i) => i),
    max,
  ).map((i) => valeurs[i] as number);
}

/** Évolution des populations de toutes les villes sur la période (classement et courbes). */
export function populations(db: Base, etat: Etat, periode: Periode): ReponsePopulations {
  const debut = debutFenetre(etat, periode);
  const villes: EvolutionVille[] = etat.carte.lieux.filter(estVille).map((l) => {
    const pop = etat.populations[l.id] ?? { habitants: 0, initiale: 0 };
    const serie = seriePopulation(db, etat, l.id, debut, MAX_POINTS_POPULATION);
    const premier = serie[0] as number;
    return {
      lieu: l.id,
      nom: l.nom,
      type: l.type,
      habitants: Math.round(pop.habitants * 1000),
      initiale: Math.round(pop.initiale * 1000),
      evolution: premier > 0 ? (serie[serie.length - 1] as number) / premier - 1 : 0,
      serie: serie.map((x) => Math.round(x * 1000)),
    };
  });
  return { periode, jours: arrondi(Math.max(0, etat.tick - debut) / TICKS_PAR_JOUR), villes };
}

/** Fiche d'un lieu : pour chaque bien, une mini-courbe de prix et les bilans de la période. */
export function ville(
  db: Base,
  etat: Etat,
  p: Params,
  lieu: number,
  periode: Periode,
): ReponseVille {
  const g = p.biens.length;
  const debut = debutFenetre(etat, periode);
  const lignes = db
    .prepare(
      'SELECT bien, tick, prix, prod, conso, intr, imp, exp FROM hist_marche WHERE lieu = ? AND tick >= ? ORDER BY tick',
    )
    .all(lieu, debut) as unknown as (LigneSerie & { bien: number })[];
  const parBien = new Map<number, (LigneSerie & { bien: number })[]>();
  for (const l of lignes) parBien.set(l.bien, [...(parBien.get(l.bien) ?? []), l]);
  const premierTick = lignes[0]?.tick ?? etat.tick;
  const jours = arrondi(Math.max(0, etat.tick - (debut === 0 ? 0 : premierTick)) / TICKS_PAR_JOUR);
  return {
    lieu,
    periode,
    jours,
    populationVille: populationVille(etat, p, lieu),
    population: estVille(etat.carte.lieux[lieu] as Etat['carte']['lieux'][number])
      ? seriePopulation(db, etat, lieu, debut, MAX_POINTS_VILLE).map((x) => Math.round(x * 1000))
      : [],
    biens: BIENS.map((b, bien) => {
      const l = parBien.get(bien) ?? [];
      const m = etat.marches[lieu * g + bien];
      const ancien = l[0];
      const prix = l.map((x) => arrondi(x.prix));
      if (m !== undefined) prix.push(arrondi(m.prix));
      const idx = decimer(
        prix.map((_, i) => i),
        MAX_POINTS_VILLE,
      );
      return {
        bien: b.id,
        prix: idx.map((i) => prix[i] as number),
        production: arrondi((m?.cumProd ?? 0) - (ancien?.prod ?? 0)),
        consommation: arrondi(
          (m?.cumConso ?? 0) + (m?.cumIntrants ?? 0) - (ancien?.conso ?? 0) - (ancien?.intr ?? 0),
        ),
        imports: arrondi((m?.cumImport ?? 0) - (ancien?.imp ?? 0)),
        exports: arrondi((m?.cumExport ?? 0) - (ancien?.exp ?? 0)),
      };
    }),
  };
}
