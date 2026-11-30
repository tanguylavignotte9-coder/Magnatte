import type { Params } from './params.js';
import { TICKS_PAR_JOUR, type Mode } from './types.js';

/** Un envoi à comparer entre les modes : distance, volume total, valeur de la marchandise, prix du carburant. */
export interface Envoi {
  km: number;
  /** Volume total à transporter (en unités de charge). */
  volume: number;
  /** Valeur de la marchandise (€), qui immobilise du capital pendant le trajet. */
  valeur: number;
  prixCarburant: number;
}

export interface CoutRendu {
  mode: Mode;
  vehicules: number;
  jours: number;
  carburant: number;
  location: number;
  /** Valeur du temps : la marchandise immobilisée perd `transport.valeur_temps` par jour. */
  temps: number;
  total: number;
}

/**
 * Coût rendu d'un envoi par un mode, pour un joueur qui loue les véhicules nécessaires le temps du trajet :
 * carburant au prix du marché, location au prorata de la durée, valeur du temps. Sert à vérifier que
 * chaque mode gagne dans un cas (le camion en souplesse, le cargo en volume, l'avion en valeur et en vitesse).
 */
export function coutRendu(p: Params, mode: Mode, e: Envoi): CoutRendu {
  const vehicules = Math.max(1, Math.ceil(e.volume / p.capacite[mode]));
  const jours = e.km / p.vitesse[mode] / (TICKS_PAR_JOUR / 60);
  const carburant = vehicules * p.consoCarburant[mode] * e.km * e.prixCarburant;
  const location = vehicules * p.vehicule[mode].locationJour * jours;
  const temps = p.valeurTemps * e.valeur * jours;
  return {
    mode,
    vehicules,
    jours,
    carburant,
    location,
    temps,
    total: carburant + location + temps,
  };
}
