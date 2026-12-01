import { estVille } from './init.js';
import type { Params } from './params.js';
import { indexTrajet, trajetsDe } from './routes.js';
import type { Carte, Mode } from './types.js';
import { MODES } from './types.js';

/** Un site de production à la création du monde : lieu, bien, capacité en unités par jour d'intrant. */
export interface SiteDimensionne {
  lieu: number;
  bien: number;
  capacite: number;
}

/** Heures par jour de jeu. */
const HEURES = 24;

/**
 * Travail de transport routier du monde, en chargements-kilomètres par jour (aller simple, véhicule chargé) : chaque
 * marché qui consomme (ménages, intrants des sites présents) et ne produit pas assez sur place est approvisionné par le
 * site producteur le plus proche de la même masse terrestre (par la route). Le trafic maritime et aérien n'entre pas
 * dans ce calcul : il porte les flux entre masses terrestres et reste petit.
 */
export function travailRoutier(
  carte: Carte,
  p: Params,
  sites: readonly SiteDimensionne[],
  habitants: (lieu: number) => number,
): number {
  const g = p.biens.length;
  const n = carte.lieux.length;
  const table = trajetsDe(carte);
  const demande = new Float64Array(n * g);
  const offre = new Float64Array(n * g);
  for (const l of carte.lieux) {
    if (!estVille(l)) continue;
    for (let b = 0; b < g; b++) demande[l.id * g + b] += habitants(l.id) * p.biens[b].panier;
  }
  for (const s of sites) {
    const bien = p.biens[s.bien];
    offre[s.lieu * g + s.bien] += s.capacite * bien.rendement;
    for (const i of bien.intrants)
      demande[s.lieu * g + i.bien] += s.capacite * bien.rendement * i.qte;
  }
  let travail = 0;
  for (let b = 0; b < g; b++) {
    const producteurs = sites.filter((s) => s.bien === b);
    for (let lieu = 0; lieu < n; lieu++) {
      const besoin = demande[lieu * g + b] - offre[lieu * g + b];
      if (besoin <= 0) continue;
      let proche = Infinity;
      for (const s of producteurs) {
        if (s.lieu === lieu || carte.lieux[s.lieu].masse !== carte.lieux[lieu].masse) continue;
        const t = table.trajets[indexTrajet(n, s.lieu, lieu, 'route')];
        if (t === null || t === undefined) continue;
        proche = Math.min(
          proche,
          t.troncons.reduce((x, y) => x + y.km, 0),
        );
      }
      if (Number.isFinite(proche))
        travail += (besoin * p.biens[b].volume * proche) / p.capacite.route;
    }
  }
  return travail;
}

/**
 * Flotte initiale de camions : le travail de transport (aller chargé, retour à vide) divisé par ce qu'un camion parcourt
 * par jour à son taux d'utilisation attendu (`transport.utilisation_attendue`).
 */
export function flotteDeCamions(
  carte: Carte,
  p: Params,
  sites: readonly SiteDimensionne[],
  habitants: (lieu: number) => number,
): number {
  const parCamion = p.vitesse.route * HEURES * p.utilisationAttendue;
  return Math.max(1, Math.round((2 * travailRoutier(carte, p, sites, habitants)) / parCamion));
}

/** Flotte initiale par mode : camions dimensionnés sur la demande, cargos et avions donnés par les variables. */
export function flotteInitiale(
  carte: Carte,
  p: Params,
  sites: readonly SiteDimensionne[],
  habitants: (lieu: number) => number,
): Record<Mode, number> {
  return {
    route: flotteDeCamions(carte, p, sites, habitants),
    mer: Math.round(p.flotte.mer),
    air: Math.round(p.flotte.air),
  };
}

/**
 * Carburant brûlé par jour par une flotte qui roule à son taux d'utilisation attendu : consommation par kilomètre ×
 * vitesse × 24 h × utilisation, par mode.
 */
export function carburantAttendu(p: Params, flotte: Record<Mode, number>): number {
  return MODES.reduce(
    (t, m) => t + flotte[m] * p.consoCarburant[m] * p.vitesse[m] * HEURES * p.utilisationAttendue,
    0,
  );
}
