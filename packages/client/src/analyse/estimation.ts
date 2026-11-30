import type { Jeu } from '../jeu/etat.js';

export interface EstimationTrajet {
  km: number;
  minutes: number;
  /** Coût de transport par unité : location d'un camion répartie sur la durée du trajet et sur sa capacité. */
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
  const minutes = Math.round((km / regles.vitesseCamion) * 60);
  const unites = regles.capaciteCamion / (regles.volumes[bien] ?? 1);
  return { km, minutes, cout: (regles.locationJour * minutes) / 1440 / unites };
}
