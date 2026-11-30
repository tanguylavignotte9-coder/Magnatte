import { stockCible } from '../marche.js';
import type { Params } from '../params.js';
import { coutsTrajets, indexTrajet } from '../routes.js';
import { MODES, type Etat } from '../types.js';

/** Seuils de lecture des métriques (outil de mesure, pas des règles de jeu). */
export interface SeuilsMesure {
  /** Satisfaction journalière sous laquelle un jour compte comme famine. */
  satisfactionFamine: number;
  /** Nombre de jours de famine consécutifs qui rend la famine durable. */
  joursFamineDurable: number;
  /** Couverture (stock / cible) sous laquelle un bien est « introuvable ». */
  couvertureIntrouvable: number;
  /** Nombre de jours consécutifs d'introuvabilité jugé anormal. */
  joursIntrouvable: number;
}

export const SEUILS_MESURE: SeuilsMesure = {
  satisfactionFamine: 0.5,
  joursFamineDurable: 7,
  couvertureIntrouvable: 0.01,
  joursIntrouvable: 3,
};

export interface Collecteur {
  seuils: SeuilsMesure;
  jours: number;
  serieFamine: Int32Array;
  pireFamine: Int32Array;
  serieIntrouvable: Int32Array;
  pireIntrouvable: Int32Array;
  consommateur: Uint8Array;
  joursFamine: number;
  joursConsommateur: number;
  sommeSatisfaction: number;
  prixPrecedent: Float64Array;
  sommeVolatilite: number;
  volatiliteParBien: Float64Array;
  echantillonsVolatilite: number;
  horsBornes: number;
  saturationHaute: number;
  saturationBasse: number;
  echantillonsPrix: number;
  sommeLogPrixRelatif: number;
  arbitrageParBienJour: number[];
  utilisationFlotte: Record<string, number>;
  expeditionsEnVol: number;
}

export function creerCollecteur(
  etat: Etat,
  p: Params,
  seuils: SeuilsMesure = SEUILS_MESURE,
): Collecteur {
  const g = p.biens.length;
  const n = etat.marches.length;
  const consommateur = new Uint8Array(n);
  etat.marches.forEach((_, i) => {
    consommateur[i] =
      (p.biens[i % g] as { panier: number }).panier > 0 &&
      etat.carte.lieux[Math.floor(i / g)].type.match(/ville|megalopole/)
        ? 1
        : 0;
  });
  return {
    seuils,
    jours: 0,
    serieFamine: new Int32Array(n),
    pireFamine: new Int32Array(n),
    serieIntrouvable: new Int32Array(n),
    pireIntrouvable: new Int32Array(n),
    consommateur,
    joursFamine: 0,
    joursConsommateur: 0,
    sommeSatisfaction: 0,
    prixPrecedent: Float64Array.from(etat.marches, (m) => m.prix),
    sommeVolatilite: 0,
    volatiliteParBien: new Float64Array(g),
    echantillonsVolatilite: 0,
    horsBornes: 0,
    saturationHaute: 0,
    saturationBasse: 0,
    echantillonsPrix: 0,
    sommeLogPrixRelatif: 0,
    arbitrageParBienJour: [],
    utilisationFlotte: { route: 0, mer: 0, air: 0 },
    expeditionsEnVol: 0,
  };
}

/** Meilleure marge d'arbitrage nette (en part du prix d'achat) pour un bien, transport compris. */
function meilleureMargeArbitrage(etat: Etat, p: Params, bien: number): number {
  const g = p.biens.length;
  const n = etat.carte.lieux.length;
  const couts = coutsTrajets(etat.carte, p);
  const volume = p.biens[bien].volume;
  let meilleure = -Infinity;
  for (let o = 0; o < n; o++) {
    const prixO = etat.marches[o * g + bien].prix;
    for (let d = 0; d < n; d++) {
      if (o === d) continue;
      let rendu = Infinity;
      for (const m of MODES) {
        const idx = indexTrajet(n, o, d, m);
        const temps = couts.temps[idx];
        if (Number.isNaN(temps)) continue;
        rendu = Math.min(
          rendu,
          prixO + volume * couts.cout[idx] + p.valeurTemps * prixO * (temps / 1440),
        );
      }
      meilleure = Math.max(meilleure, (etat.marches[d * g + bien].prix - rendu) / prixO);
    }
  }
  return meilleure;
}

/** À appeler juste après un changement de jour (tick multiple de 1440). */
export function collecterJour(c: Collecteur, etat: Etat, p: Params): void {
  const g = p.biens.length;
  c.jours++;
  const eps = 1e-9;
  etat.marches.forEach((m, i) => {
    const bien = p.biens[i % g];
    if (c.consommateur[i] === 1) {
      c.joursConsommateur++;
      c.sommeSatisfaction += m.satHier;
      if (m.satHier < c.seuils.satisfactionFamine) {
        c.joursFamine++;
        c.serieFamine[i]++;
        c.pireFamine[i] = Math.max(c.pireFamine[i], c.serieFamine[i]);
      } else c.serieFamine[i] = 0;
    }
    if (m.demande > 0.01) {
      if (m.stock / stockCible(m, p) < c.seuils.couvertureIntrouvable) {
        c.serieIntrouvable[i]++;
        c.pireIntrouvable[i] = Math.max(c.pireIntrouvable[i], c.serieIntrouvable[i]);
      } else c.serieIntrouvable[i] = 0;
    }
    const relatif = m.prix / bien.prixBase;
    c.echantillonsPrix++;
    c.sommeLogPrixRelatif += Math.log(relatif);
    if (relatif < p.prixMin * (1 - eps) || relatif > p.prixMax * (1 + eps)) c.horsBornes++;
    if (relatif >= p.prixMax * 0.98) c.saturationHaute++;
    if (relatif <= p.prixMin * 1.02) c.saturationBasse++;
    const variation = Math.abs(Math.log(m.prix / c.prixPrecedent[i]));
    c.sommeVolatilite += variation;
    c.volatiliteParBien[i % g] = c.volatiliteParBien[i % g] + variation;
    c.echantillonsVolatilite++;
    c.prixPrecedent[i] = m.prix;
  });
  for (let b = 0; b < g; b++) c.arbitrageParBienJour.push(meilleureMargeArbitrage(etat, p, b));
  for (const mode of MODES) {
    c.utilisationFlotte[mode] =
      c.utilisationFlotte[mode] +
      (p.flotte[mode] > 0 ? etat.flotteEnRoute[mode] / p.flotte[mode] : 0);
  }
  c.expeditionsEnVol += etat.expeditions.length;
}

export interface MetriquesGraine {
  graine: number;
  jours: number;
  complete: boolean;
  tempsMs: number;
  famine: {
    couples: number;
    durables: number;
    pireSerie: number;
    partJours: number;
    satisfactionMoyenne: number;
  };
  introuvables: { couples: number; durables: number; pireSerie: number };
  prix: {
    horsBornes: number;
    saturationHaute: number;
    saturationBasse: number;
    relatifGeometrique: number;
  };
  arbitrage: {
    mediane: number;
    p95: number;
    max: number;
    partOpportunites: number;
    partExplosives: number;
  };
  volatilite: { moyenne: number; parBien: { id: string; valeur: number }[] };
  resteDuMonde: {
    partImports: number;
    partExports: number;
    parBien: { id: string; partImports: number }[];
  };
  transport: {
    expeditions: number;
    refusFlotte: number;
    refusLiaison: number;
    utilisationFlotte: Record<string, number>;
    enVolMoyen: number;
  };
  production: {
    capaciteRelativeMoyenne: number;
    auPlafond: number;
    auPlancher: number;
    producteurs: number;
  };
}

function centile(valeurs: number[], q: number): number {
  if (valeurs.length === 0) return 0;
  const tri = [...valeurs].sort((a, b) => a - b);
  return tri[Math.min(tri.length - 1, Math.floor(q * tri.length))];
}

export function calculerMetriques(
  c: Collecteur,
  etat: Etat,
  p: Params,
  graine: number,
  tempsMs: number,
  complete: boolean,
): MetriquesGraine {
  const consommateurs = [...c.consommateur].reduce<number>((s, x) => s + x, 0);
  const jours = Math.max(1, c.jours);
  const bilan = etat.bilan;
  const somme = (t: number[]): number => t.reduce((a, b) => a + b, 0);
  const consomme = somme(bilan.consommeMenages) + somme(bilan.consommeIntrants);
  const arbitrage = c.arbitrageParBienJour;
  const prodRel = etat.producteurs.map((f) => f.capacite / f.capaciteInitiale);
  return {
    graine,
    jours: c.jours,
    complete,
    tempsMs,
    famine: {
      couples: consommateurs,
      durables: [...c.pireFamine].filter((x) => x >= c.seuils.joursFamineDurable).length,
      pireSerie: Math.max(0, ...c.pireFamine),
      partJours: c.joursConsommateur > 0 ? c.joursFamine / c.joursConsommateur : 0,
      satisfactionMoyenne: c.joursConsommateur > 0 ? c.sommeSatisfaction / c.joursConsommateur : 1,
    },
    introuvables: {
      couples: etat.marches.length,
      durables: [...c.pireIntrouvable].filter((x) => x >= c.seuils.joursIntrouvable).length,
      pireSerie: Math.max(0, ...c.pireIntrouvable),
    },
    prix: {
      horsBornes: c.horsBornes,
      saturationHaute: c.echantillonsPrix > 0 ? c.saturationHaute / c.echantillonsPrix : 0,
      saturationBasse: c.echantillonsPrix > 0 ? c.saturationBasse / c.echantillonsPrix : 0,
      relatifGeometrique:
        c.echantillonsPrix > 0 ? Math.exp(c.sommeLogPrixRelatif / c.echantillonsPrix) : 1,
    },
    arbitrage: {
      mediane: centile(arbitrage, 0.5),
      p95: centile(arbitrage, 0.95),
      max: arbitrage.length > 0 ? Math.max(...arbitrage) : 0,
      partOpportunites:
        arbitrage.length > 0 ? arbitrage.filter((x) => x > 0).length / arbitrage.length : 0,
      partExplosives:
        arbitrage.length > 0 ? arbitrage.filter((x) => x > 1).length / arbitrage.length : 0,
    },
    volatilite: {
      moyenne: c.echantillonsVolatilite > 0 ? c.sommeVolatilite / c.echantillonsVolatilite : 0,
      parBien: p.biens
        .map((b, i) => ({
          id: b.id,
          valeur: c.volatiliteParBien[i] / (jours * etat.carte.lieux.length),
        }))
        .sort((a, b) => b.valeur - a.valeur),
    },
    resteDuMonde: {
      partImports: consomme > 0 ? somme(bilan.importe) / consomme : 0,
      partExports: somme(bilan.produit) > 0 ? somme(bilan.exporte) / somme(bilan.produit) : 0,
      parBien: p.biens
        .map((b, i) => ({
          id: b.id,
          partImports:
            bilan.consommeMenages[i] + bilan.consommeIntrants[i] > 0
              ? bilan.importe[i] / (bilan.consommeMenages[i] + bilan.consommeIntrants[i])
              : 0,
        }))
        .sort((a, b) => b.partImports - a.partImports),
    },
    transport: {
      expeditions: etat.compteurs.expeditionsCreees,
      refusFlotte: etat.compteurs.refusFlotte,
      refusLiaison: etat.compteurs.refusLiaison,
      utilisationFlotte: Object.fromEntries(MODES.map((m) => [m, c.utilisationFlotte[m] / jours])),
      enVolMoyen: c.expeditionsEnVol / jours,
    },
    production: {
      capaciteRelativeMoyenne: prodRel.length > 0 ? somme(prodRel) / prodRel.length : 1,
      auPlafond: prodRel.filter((x) => x >= p.capaciteMax * 0.99).length,
      auPlancher: prodRel.filter((x) => x <= p.capaciteMin * 1.01).length,
      producteurs: prodRel.length,
    },
  };
}
