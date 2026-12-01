import { BIENS, NIVEAUX_BATIMENTS, secteurDeBien } from '@magnatte/shared';
import { ajouterSite, coutJourSite, creerEntrepriseSimulee, creerPersonne } from './entreprises.js';
import { estVille, habitants } from './init.js';
import type { Params } from './params.js';
import { next } from './rng.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

/** Un bien de niveau 2 ou 3 peut-il être produit dans cette ville (règle des bâtiments des joueurs, fichier de données) ? */
export function implantationAutorisee(s: Etat, lieu: number, niveau: 1 | 2 | 3): boolean {
  if (niveau === 1) return false; // les sites de ressources ne se multiplient pas
  const type = s.carte.lieux[lieu].type;
  return (NIVEAUX_BATIMENTS[String(niveau) as '2' | '3'].lieux as readonly string[]).includes(type);
}

/**
 * Mise à jour quotidienne de la couverture de la demande : pour chaque marché de ville, compte les jours de suite où
 * la demande n'est pas couverte, c'est-à-dire où au moins une condition tient : prix au-dessus d'un multiple du prix
 * de base, part d'importation du reste du monde élevée, ou déficit structurel (pour le monde entier : demande de référence supérieure à l'offre installée, et
 * déficit local). Un jour couvert remet le compteur à zéro.
 */
export function actualiserDeficits(s: Etat, p: Params): void {
  const g = p.biens.length;
  const e = p.entreprises;
  const monde = p.biens.map((_, b) => {
    let demande = 0;
    let offre = 0;
    for (const l of s.carte.lieux) {
      demande += s.marches[l.id * g + b].demande;
      offre += s.marches[l.id * g + b].offre;
    }
    return demande > offre * (1 + 1e-6);
  });
  for (const l of s.carte.lieux) {
    for (let b = 0; b < g; b++) {
      const m = s.marches[l.id * g + b];
      const usage = m.cumConso + m.cumIntrants;
      const usageJour = usage - m.usageRef;
      const partImport = usageJour > 1e-9 ? (m.cumImport - m.impRef) / usageJour : 0;
      m.impRef = m.cumImport;
      m.usageRef = usage;
      if (!estVille(l)) continue;
      const nonCouvert =
        m.prix > e.demandePrixMultiple * p.biens[b].prixBase ||
        partImport > e.demandePartImport ||
        (monde[b] && m.demande > m.offre);
      m.joursDeficit = nonCouvert ? m.joursDeficit + 1 : 0;
    }
  }
}

/** Marge moyenne des producteurs d'un bien en place (`null` s'il n'y en a aucun). */
function margeMoyenne(s: Etat, bien: number): number | null {
  const sites = s.producteurs.filter((f) => f.bien === bien);
  return sites.length === 0 ? null : sites.reduce((t, f) => t + f.marge, 0) / sites.length;
}

/**
 * Fondations par la demande : sur un marché de ville dont la demande n'est pas couverte depuis assez longtemps, une
 * entreprise simulée peut se fonder (probabilité, plafond par jour pour le monde, plafonds par couple ville-bien et par
 * ville proportionnel à la population, marge moyenne minimale des producteurs en place), dimensionnée sur une
 * fraction du déficit structurel local. Les bâtiments des joueurs comptent dans l'offre, donc dans le déficit.
 */
export function fondationsParDemande(s: Etat, p: Params): void {
  const e = p.entreprises;
  if (e.demandeMaxJour <= 0 || e.demandeProbabilite <= 0) return;
  const g = p.biens.length;
  const candidats: { lieu: number; bien: number; deficit: number }[] = [];
  for (const l of s.carte.lieux) {
    if (!estVille(l)) continue;
    for (let b = 0; b < g; b++) {
      const m = s.marches[l.id * g + b];
      const deficit = m.demande - m.offre;
      if (m.joursDeficit < e.demandeDuree || deficit <= 0) continue;
      if (!implantationAutorisee(s, l.id, p.biens[b].niveau)) continue;
      candidats.push({ lieu: l.id, bien: b, deficit });
    }
  }
  candidats.sort((a, b) => b.deficit - a.deficit || a.lieu - b.lieu || a.bien - b.bien);
  let crees = 0;
  for (const c of candidats) {
    if (crees >= e.demandeMaxJour) break;
    const sites = s.producteurs.filter((f) => f.lieu === c.lieu);
    const plafondVille = Math.max(
      1,
      Math.round((habitants(s, c.lieu) / 1000) * e.demandePlafondVille),
    );
    if (sites.length >= plafondVille) continue;
    if (sites.filter((f) => f.bien === c.bien).length >= e.demandePlafondCouple) continue;
    const marge = margeMoyenne(s, c.bien);
    if (marge !== null && marge < e.demandeMargeProducteurs) continue;
    if (next(s) >= e.demandeProbabilite) continue;
    const capacite = Math.max((e.demandePartDeficit * c.deficit) / p.biens[c.bien].rendement, 1e-6);
    const societe = creerEntrepriseSimulee(
      s,
      secteurDeBien(BIENS[c.bien]),
      c.lieu,
      creerPersonne(s),
      e.capitalJours * coutJourSite(p, c.bien, capacite),
    );
    ajouterSite(s, societe, c.lieu, c.bien, capacite);
    s.marches[c.lieu * g + c.bien].joursDeficit = 0;
    s.compteurs.creationsDemande++;
    s.compteurs.creationsEntreprises++;
    crees++;
  }
}

/** À appeler à chaque changement de jour ; le coupe-circuit de la croissance suspend aussi les fondations par la demande. */
export function installationDuJour(s: Etat, p: Params): void {
  if (!p.croissance.active || s.tick % TICKS_PAR_JOUR !== 0) return;
  actualiserDeficits(s, p);
  fondationsParDemande(s, p);
}
