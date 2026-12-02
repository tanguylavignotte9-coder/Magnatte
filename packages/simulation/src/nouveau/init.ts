import type { TypeVille } from '@magnatte/shared';
import { compteMenages, creerComptes, ouvrirCompte } from './comptes.js';
import { calculerRattachement, estVille } from './lieux.js';
import type { Params } from './params.js';
import { seedToState } from '../rng.js';
import { genererCarte } from './worldgen.js';
import type { Etat, Lieu, Ville } from './types.js';

/** Version du schéma d'état : le modèle d'ordres et d'entreprises (décision 041). Aucune migration. */
export const VERSION_SCHEMA = 12;

/** Habitants initiaux d'une ville : type de ville × variation propre à la ville (surcharge du catalogue prioritaire). */
export function habitantsInitiaux(l: Lieu, p: Params): number {
  if (!estVille(l)) return 0;
  const surcharge = p.catalogue.population.habitantsVilles[String(l.id)];
  if (surcharge !== undefined) return surcharge;
  return Math.round(p.habitants[l.type as TypeVille] * l.facteurTaille);
}

/** Crée un monde neuf : carte générée depuis la graine, villes habitées, comptes des ménages. Aucune entreprise. */
export function creerMonde(graine: number, p: Params, origineMs: number): Etat {
  const carte = genererCarte(graine, p);
  const comptes = creerComptes();
  const villes: Ville[] = carte.lieux.map((l) => {
    const h = habitantsInitiaux(l, p);
    if (estVille(l)) ouvrirCompte(comptes, compteMenages(l.id));
    return { lieu: l.id, habitants: h, employes: 0 };
  });
  return {
    version: VERSION_SCHEMA,
    graine,
    tick: 0,
    origineMs,
    rng: seedToState(graine + 104729),
    jour: 0,
    carte,
    rattachement: calculerRattachement(carte),
    villes,
    comptes,
    personnes: [],
    entreprises: [],
    batiments: [],
    vehicules: [],
    ordres: [],
    ordresTransport: [],
    evenements: [],
    compteurs: {
      cyclesTermines: 0,
      ordresCrees: 0,
      ordresExecutes: 0,
      ordresExpires: 0,
      ordresAnnules: 0,
      transportsLivres: 0,
      faillites: 0,
      relances: 0,
      importations: 0,
      exportations: 0,
      pleinsCarburant: 0,
    },
    prochainIdPersonne: 1,
    prochainIdEntreprise: 1,
    prochainIdBatiment: 1,
    prochainIdVehicule: 1,
    prochainIdOrdre: 1,
    prochainIdTransport: 1,
    prochainIdEvenement: 1,
  };
}

/** Applique les surcharges d'habitants du catalogue (modifiables à chaud : effet au tick suivant). */
export function appliquerHabitants(etat: Etat, p: Params): void {
  for (const [cle, h] of Object.entries(p.catalogue.population.habitantsVilles)) {
    const v = etat.villes[Number(cle)];
    if (v !== undefined && estVille(etat.carte.lieux[v.lieu])) v.habitants = h;
  }
}
