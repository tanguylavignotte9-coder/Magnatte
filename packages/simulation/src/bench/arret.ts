import type { Params } from '../params.js';
import type { Etat } from '../types.js';
import type { Collecteur } from './metriques.js';

/**
 * Arrêt anticipé du banc d'essai : une simulation dont l'échec est déjà avéré ne doit pas continuer. Chaque condition
 * porte sur un critère éliminatoire (famine installée, prix hors bornes, faillites déjà au-dessus du seuil de la
 * barrière, flotte ou nombre d'entreprises hors bornes, importations durables, carburant durablement cher).
 * Une condition est déclarée avec `nom` ou `nom=seuil` ; sans seuil, la valeur par défaut ci-dessous s'applique.
 */
export interface ConditionArret {
  critere: string;
  seuil: number;
}

/** Seuils par défaut, alignés sur les critères de la barrière 2 (voir `docs/equilibrage-notes.md`). */
export const SEUILS_ARRET: Record<string, { seuil: number; aide: string }> = {
  famine: { seuil: 1, aide: 'marchés en famine durable (au moins)' },
  'hors-bornes': { seuil: 1, aide: 'dépassements des bornes de prix (au moins)' },
  'faillites-producteurs': { seuil: 0.15, aide: 'part des producteurs en faillite' },
  'faillites-negociants': { seuil: 0.3, aide: 'part des négociants en faillite' },
  'flotte-max': { seuil: 2500, aide: 'véhicules des négociants (plafond)' },
  'flotte-min': { seuil: 200, aide: 'véhicules des négociants (plancher, après 10 jours)' },
  'entreprises-max': {
    seuil: 1.6,
    aide: 'entreprises de production rapportées au départ (plafond)',
  },
  'entreprises-min': {
    seuil: 0.9,
    aide: 'entreprises de production rapportées au départ (plancher, après 20 jours)',
  },
  'import-bien': {
    seuil: 0.2,
    aide: 'part importée d’un bien sur les 30 derniers jours (3 contrôles de suite, après 40 jours)',
  },
  carburant: {
    seuil: 1.5,
    aide: 'prix relatif du carburant durablement au-dessus (7 jours de suite, après 20 jours)',
  },
};

export function lireConditions(texte: string): ConditionArret[] {
  return texte
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length > 0)
    .map((x) => {
      const [critere, valeur] = x.split('=');
      const defaut = SEUILS_ARRET[critere ?? ''];
      if (defaut === undefined) throw new Error(`Condition d'arrêt inconnue : ${critere ?? ''}`);
      return {
        critere: critere ?? '',
        seuil: valeur === undefined ? defaut.seuil : Number(valeur),
      };
    });
}

/** Mesures légères de l'état courant du banc (aucun calcul coûteux : lues chaque jour). */
export interface Instantane {
  graine: number;
  jour: number;
  famineDurable: number;
  horsBornes: number;
  faillitesProducteurs: number;
  partFaillitesProducteurs: number;
  partFaillitesNegociants: number;
  flotte: number;
  entreprisesProd: number;
  rapportEntreprises: number;
  importMax30: { id: string; valeur: number };
  prixCarburant: number;
}

export function instantane(c: Collecteur, etat: Etat, p: Params, graine: number): Instantane {
  const k = etat.compteurs;
  const sp = c.diag.producteurs;
  const fenetre = (lignes: number[][], b: number): number =>
    lignes.slice(-30).reduce((t, l) => t + l[b], 0);
  let pire = { id: '-', valeur: 0 };
  if (sp.importJour.length >= 30) {
    p.biens.forEach((bien, b) => {
      const conso = fenetre(sp.consoJour, b);
      const v = conso > 0 ? fenetre(sp.importJour, b) / conso : 0;
      if (v > pire.valeur) pire = { id: bien.id, valeur: v };
    });
  }
  const prods = etat.societes.filter(
    (x) => x.genre === 'simule' && x.etat === 'active' && x.secteur !== 'transport',
  ).length;
  const existesP = c.entreprisesDepart + k.creationsEntreprises;
  const existesN = c.negociantsDepart + k.creationsNegociants;
  const jour = c.jours;
  return {
    graine,
    jour,
    famineDurable: [...c.pireFamine].filter((x) => x >= c.seuils.joursFamineDurable).length,
    horsBornes: c.horsBornes,
    faillitesProducteurs: k.faillitesEntreprises,
    partFaillitesProducteurs: existesP > 0 ? k.faillitesEntreprises / existesP : 0,
    partFaillitesNegociants: existesN > 0 ? k.faillitesNegociants / existesN : 0,
    flotte: c.diag.flotte.at(-1) ?? 0,
    entreprisesProd: prods,
    rapportEntreprises: c.entreprisesDepart > 0 ? prods / c.entreprisesDepart : 1,
    importMax30: pire,
    prixCarburant: c.diag.prixCarburant.at(-1) ?? 1,
  };
}

/** Mémoire des conditions « durables » (séries de jours ou de contrôles consécutifs). */
export interface MemoireArret {
  importsDeSuite: number;
  carburantDeSuite: number;
}

export const memoireArretVide = (): MemoireArret => ({ importsDeSuite: 0, carburantDeSuite: 0 });

/** Retourne la raison de l'arrêt si une condition est franchie de façon nette, sinon `null`. */
export function evaluerArret(
  conditions: readonly ConditionArret[],
  i: Instantane,
  memoire: MemoireArret,
): string | null {
  memoire.importsDeSuite = i.importMax30.valeur > 0 ? memoire.importsDeSuite : 0;
  let raison: string | null = null;
  for (const { critere, seuil } of conditions) {
    let franchi = false;
    let detail = '';
    switch (critere) {
      case 'famine':
        franchi = i.famineDurable >= seuil;
        detail = `${i.famineDurable} marché(s) en famine durable`;
        break;
      case 'hors-bornes':
        franchi = i.horsBornes >= seuil;
        detail = `${i.horsBornes} dépassement(s) des bornes de prix`;
        break;
      case 'faillites-producteurs':
        franchi = i.jour >= 5 && i.partFaillitesProducteurs > seuil;
        detail = `${i.faillitesProducteurs} faillite(s) de producteurs (${(i.partFaillitesProducteurs * 100).toFixed(1)} %, seuil ${(seuil * 100).toFixed(0)} %)`;
        break;
      case 'faillites-negociants':
        franchi = i.jour >= 5 && i.partFaillitesNegociants > seuil;
        detail = `${(i.partFaillitesNegociants * 100).toFixed(1)} % de négociants en faillite`;
        break;
      case 'flotte-max':
        franchi = i.flotte > seuil;
        detail = `flotte de ${i.flotte} véhicules (plafond ${seuil})`;
        break;
      case 'flotte-min':
        franchi = i.jour >= 10 && i.flotte < seuil;
        detail = `flotte de ${i.flotte} véhicules (plancher ${seuil})`;
        break;
      case 'entreprises-max':
        franchi = i.rapportEntreprises > seuil;
        detail = `${i.entreprisesProd} entreprises de production (×${i.rapportEntreprises.toFixed(2)})`;
        break;
      case 'entreprises-min':
        franchi = i.jour >= 20 && i.rapportEntreprises < seuil;
        detail = `${i.entreprisesProd} entreprises de production (×${i.rapportEntreprises.toFixed(2)})`;
        break;
      case 'import-bien':
        if (i.jour >= 40) {
          memoire.importsDeSuite = i.importMax30.valeur > seuil ? memoire.importsDeSuite + 1 : 0;
          franchi = memoire.importsDeSuite >= 3;
        }
        detail = `${i.importMax30.id} importé à ${(i.importMax30.valeur * 100).toFixed(1)} % sur 30 jours`;
        break;
      case 'carburant':
        memoire.carburantDeSuite = i.prixCarburant > seuil ? memoire.carburantDeSuite + 1 : 0;
        franchi = i.jour >= 20 && memoire.carburantDeSuite >= 7;
        detail = `carburant à ${i.prixCarburant.toFixed(2)} × son prix de base depuis 7 jours`;
        break;
    }
    if (franchi) {
      raison = `${critere} : ${detail}`;
      break;
    }
  }
  return raison;
}
