import { facteurChoc, tirerChocs } from './chocs.js';
import { estSaPhase } from './phases.js';
import { nextGauss } from './rng.js';
import { habitants, estVille } from './init.js';
import { prixCible, stockCible } from './marche.js';
import type { Params } from './params.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

/** Consommation des ménages : chaque ville consomme son panier, la demande baisse quand le prix monte. */
function consommation(s: Etat, p: Params, dt: number): void {
  const g = p.biens.length;
  for (const l of s.carte.lieux) {
    if (!estVille(l)) continue;
    const pop = habitants(l, p);
    for (let b = 0; b < g; b++) {
      const bien = p.biens[b];
      if (bien.panier <= 0) continue;
      const m = s.marches[l.id * g + b];
      const reference = pop * bien.panier * m.choc * dt;
      const voulu = reference * Math.pow(m.prix / bien.prixBase, -bien.elasticite);
      const obtenu = Math.min(m.stock, voulu);
      m.stock -= obtenu;
      m.demJour += voulu;
      m.refJour += reference;
      m.satJour += obtenu;
      m.cumConso += obtenu;
      m.cumVoulu += voulu;
      s.bilan.consommeMenages[b] = s.bilan.consommeMenages[b] + obtenu;
    }
  }
}

/** Production : les producteurs achètent leurs intrants localement et vendent leur production. */
function production(s: Etat, p: Params, dt: number): void {
  const g = p.biens.length;
  for (const f of s.producteurs) {
    const bien = p.biens[f.bien];
    const sortie = s.marches[f.lieu * g + f.bien];
    const couverture = sortie.stock / stockCible(sortie, p);
    const utilisation = Math.min(1, Math.max(0, (p.stockMax - couverture) / (p.stockMax - 1)));
    const lieu = s.carte.lieux[f.lieu];
    const voulu =
      f.capacite * bien.rendement * dt * utilisation * facteurChoc(s, lieu.masse, f.bien);
    if (voulu <= 0) continue;
    let ratio = 1;
    for (const i of bien.intrants) {
      const m = s.marches[f.lieu * g + i.bien];
      const besoin = voulu * i.qte;
      ratio = Math.min(ratio, m.stock / besoin);
    }
    const produit = voulu * ratio;
    let cout = produit * bien.prixBase * bien.partSalaire;
    for (const i of bien.intrants) {
      const m = s.marches[f.lieu * g + i.bien];
      const pris = produit * i.qte;
      m.stock -= pris;
      m.cumIntrants += pris;
      cout += pris * m.prix;
      s.bilan.consommeIntrants[i.bien] = s.bilan.consommeIntrants[i.bien] + pris;
    }
    sortie.stock += produit;
    sortie.cumProd += produit;
    s.bilan.produit[f.bien] = s.bilan.produit[f.bien] + produit;
    f.revenuJour += produit * sortie.prix;
    f.coutJour += cout;
  }
}

/**
 * Flux de référence structurels de chaque marché : habitants × panier, plus la demande d'intrants des sites
 * de production présents (capacité installée × recette) ; côté offre, la capacité installée des sites présents.
 * Aucun lissage : la référence réagit tout de suite à l'installation, au changement de capacité ou à la
 * disparition d'un site.
 */
export function recalculerReferences(s: Etat, p: Params): void {
  const g = p.biens.length;
  for (const l of s.carte.lieux) {
    const pop = habitants(l, p);
    for (let b = 0; b < g; b++) {
      const m = s.marches[l.id * g + b];
      m.demande = pop * p.biens[b].panier;
      m.offre = 0;
    }
  }
  const ajouterSite = (lieu: number, bien: number, volumeJour: number): void => {
    s.marches[lieu * g + bien].offre += volumeJour;
    for (const i of p.biens[bien].intrants)
      s.marches[lieu * g + i.bien].demande += volumeJour * i.qte;
  };
  for (const f of s.producteurs)
    ajouterSite(f.lieu, f.bien, f.capacite * p.biens[f.bien].rendement);
  for (const b of s.batiments)
    ajouterSite(b.lieu, b.bien, p.batiment.volumeJour[p.biens[b.bien].niveau]);
}

/** Reste du monde et prix pour chaque marché : le prix est une fonction directe du stock local. */
function marches(s: Etat, p: Params, dt: number): void {
  const g = p.biens.length;
  const pasExport = Math.min(1, p.debitExport * dt);
  for (let i = 0; i < s.marches.length; i++) {
    const m = s.marches[i];
    const b = i % g;
    const bien = p.biens[b];
    const cible = stockCible(m, p);
    // Reste du monde : importe en pénurie extrême, rachète l'excédent.
    const couverture = m.stock / cible;
    if (couverture < p.seuilImport) {
      const importe = p.debitImport * cible * dt * (1 - couverture / p.seuilImport);
      m.stock += importe;
      m.cumImport += importe;
      s.bilan.importe[b] = s.bilan.importe[b] + importe;
    } else if (couverture > p.seuilExport) {
      const exporte = (m.stock - p.seuilExport * cible) * pasExport;
      m.stock -= exporte;
      m.cumExport += exporte;
      s.bilan.exporte[b] = s.bilan.exporte[b] + exporte;
    }
    m.prix = prixCible(m.stock, cible, bien.prixBase, p);
  }
}

/** Bilan de fin de journée : satisfaction, chocs de demande, décisions d'investissement des producteurs. */
function changementDeJour(s: Etat, p: Params): void {
  tirerChocs(s, p);
  for (const m of s.marches) {
    m.satHier = m.demJour > 0 ? m.satJour / m.demJour : 1;
    m.couvHier = m.refJour > 0 ? m.satJour / m.refJour : 1;
    m.prixHier = m.prix;
    m.demJour = 0;
    m.satJour = 0;
    m.refJour = 0;
    m.choc = Math.max(0.2, 1 + p.volatiliteDemande * nextGauss(s));
  }
}

/** Un pas d'économie : un tick (une minute de jeu), consommation, production, marchés et prix. */
export function pasEconomie(s: Etat, p: Params): void {
  const dt = 1 / TICKS_PAR_JOUR;
  const jour = Math.floor(s.tick / TICKS_PAR_JOUR);
  if (jour !== s.jour) {
    changementDeJour(s, p);
    s.jour = jour;
  }
  recalculerReferences(s, p);
  consommation(s, p, dt);
  production(s, p, dt);
  marches(s, p, dt);
}

/** Décision d'investissement d'un site : à sa phase, selon la marge lissée de la période écoulée. */
export function decisionsProducteurs(s: Etat, p: Params): void {
  s.producteurs.forEach((f, index) => {
    if (!estSaPhase(s.tick, index, p.periodeDecisionProducteur)) return;
    if (f.revenuJour > 0) {
      const marge = (f.revenuJour - f.coutJour) / f.revenuJour;
      f.marge += p.lissageMarge * (marge - f.marge);
      if (f.marge > p.seuilInvestissement) {
        f.capacite = Math.min(
          f.capaciteInitiale * p.capaciteMax,
          f.capacite * (1 + p.tauxInvestissement),
        );
      } else if (f.marge < p.seuilDesinvestissement) {
        f.capacite = Math.max(
          f.capaciteInitiale * p.capaciteMin,
          f.capacite * (1 - p.tauxDesinvestissement),
        );
      }
    }
    f.revenuJour = 0;
    f.coutJour = 0;
  });
}
