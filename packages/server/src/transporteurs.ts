import type { Etat } from '@magnatte/simulation';

/** Expéditions chargées des véhicules des transporteurs simulés (négociants) : jamais celles des véhicules des joueurs. */
export function expeditionsSimulees(etat: Etat): Etat['expeditions'] {
  const simulees = new Set(etat.societes.filter((x) => x.genre === 'simule').map((x) => x.id));
  const vehicules = new Set(etat.vehicules.filter((v) => simulees.has(v.societe)).map((v) => v.id));
  return etat.expeditions.filter(
    (e) => e.vehicule !== null && e.bien >= 0 && vehicules.has(e.vehicule),
  );
}
