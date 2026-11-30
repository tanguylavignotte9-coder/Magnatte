import type { Jeu } from '../jeu/etat.js';

export interface EstimationTrajet {
  km: number;
  minutes: number;
  /** Coût de transport par unité : location d'un camion répartie sur la durée du trajet, plus le carburant, le tout réparti sur sa capacité. */
  cout: number;
}

/** Distance, durée et coût de transport estimés en camion entre deux lieux, ou `null` sans route. */
export function estimerTrajet(
  jeu: Jeu,
  de: number,
  vers: number,
  bien: number,
): EstimationTrajet | null {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  if (monde === null || regles === null) return null;
  const km = monde.routeKm[de]?.[vers] ?? null;
  if (km === null) return null;
  const camion = regles.vehicules.route;
  const minutes = Math.round((km / camion.vitesse) * 60);
  const unites = camion.capacite / (regles.volumes[bien] ?? 1);
  const carburant = camion.consoCarburant * km * (jeu.marche(de, regles.carburant)?.prix ?? 0);
  return { km, minutes, cout: ((camion.locationJour * minutes) / 1440 + carburant) / unites };
}
