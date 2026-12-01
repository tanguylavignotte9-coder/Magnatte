import type { TypeVille } from '@magnatte/shared';
import { estVille } from './init.js';
import type { Params } from './params.js';
import { estSaPhase } from './phases.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

type Croissance = Params['croissance'];

/**
 * Satisfaction des besoins d'une ville (0 à 1) : couverture de la veille de chaque bien du panier des ménages
 * (obtenu rapporté à la demande de référence au prix de base, donc sensible aux prix élevés autant qu'aux
 * ruptures), pondérée par la valeur du panier (prix de base × panier).
 */
export function satisfactionBesoins(s: Etat, p: Params, lieu: number): number {
  const g = p.biens.length;
  let somme = 0;
  let poids = 0;
  for (let b = 0; b < g; b++) {
    const bien = p.biens[b];
    if (bien.panier <= 0) continue;
    const w = bien.prixBase * bien.panier;
    somme += w * Math.min(1, s.marches[lieu * g + b].couvHier);
    poids += w;
  }
  return poids > 0 ? somme / poids : 1;
}

/**
 * Taux de croissance journalier (fraction) en fonction de la satisfaction lissée : nul au seuil neutre, positif
 * au-dessus (au plus `tauxMax`), négatif en dessous (au plus `declinMax`), réponse en tangente hyperbolique.
 */
export function tauxJournalier(satisfaction: number, c: Croissance): number {
  const ecart = satisfaction - c.seuil;
  if (ecart >= 0)
    return c.tauxMax * Math.tanh((c.sensibilite * ecart) / Math.max(1e-9, 1 - c.seuil));
  return -c.declinMax * Math.tanh((c.sensibilite * -ecart) / Math.max(1e-9, c.seuil));
}

/** Amortissement logistique : 1 loin des limites, 0 au plafond (croissance) ou au plancher (déclin). */
function amortissement(
  taux: number,
  habitants: number,
  initiale: number,
  plafond: number,
  plancher: number,
): number {
  if (taux > 0 && habitants > initiale && plafond > initiale) {
    const x = (habitants - initiale) / (plafond - initiale);
    return Math.max(0, 1 - x * x);
  }
  if (taux < 0 && habitants < initiale && plancher < initiale) {
    const x = (initiale - habitants) / (initiale - plancher);
    return Math.max(0, 1 - x * x);
  }
  return 1;
}

/** Mise à jour quotidienne de la population d'une ville (lissage de la satisfaction, taux, bornes). */
export function mettreAJourVille(s: Etat, p: Params, lieu: number): void {
  const pop = s.populations[lieu];
  const c = p.croissance;
  if (!c.active) {
    pop.taux = 0;
    return;
  }
  const type = s.carte.lieux[lieu].type as TypeVille;
  pop.satisfaction += (satisfactionBesoins(s, p, lieu) - pop.satisfaction) / Math.max(1, c.lissage);
  const plafond = pop.initiale * c.plafond[type];
  const plancher = pop.initiale * c.plancher[type];
  const brut = tauxJournalier(pop.satisfaction, c);
  pop.taux = brut * amortissement(brut, pop.habitants, pop.initiale, plafond, plancher);
  pop.habitants = Math.min(plafond, Math.max(plancher, pop.habitants * (1 + pop.taux)));
}

/** Croissance des villes : chaque ville se met à jour une fois par jour, à sa propre phase. */
export function croissanceVilles(s: Etat, p: Params): void {
  for (const l of s.carte.lieux) {
    if (estVille(l) && estSaPhase(s.tick, l.id, TICKS_PAR_JOUR)) mettreAJourVille(s, p, l.id);
  }
}
