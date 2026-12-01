import { pasEconomie } from './economie.js';
import { croissanceVilles } from './population.js';
import { installationDuJour } from './installation.js';
import { decisionsEntreprises } from './entreprises.js';
import { decisionsNegociants } from './negociants.js';
import { estSaPhase } from './phases.js';
import type { Params } from './params.js';
import { facturerBatiments, facturerEntrepots, produireBatiments } from './actifs.js';
import { executerOrdres } from './ordres.js';
import { facturerSocietes, facturerVehicules, verifierFaillites } from './societes.js';
import { affecterTransporteurs, livrerExpeditions } from './transport.js';
import type { Etat } from './types.js';

/**
 * Avance le monde d'un tick (1 minute de jeu) : consommation, production, marchés et prix sont recalculés à chaque tick ; les décisions discrètes sont étalées (voir `phases.ts`). Fonction déterministe de (état, paramètres) :
 * l'aléatoire vient de `etat.rng`, le temps de `etat.tick`. Pour des raisons de performance,
 * l'état est modifié en place (1 an de jeu = 525 600 appels) ; copier d'abord avec `cloner` pour conserver l'ancien.
 */
export function step(etat: Etat, params: Params): Etat {
  etat.tick += 1;
  livrerExpeditions(etat, params);
  executerOrdres(etat, params);
  produireBatiments(etat, params);
  facturerVehicules(etat, params);
  facturerSocietes(etat, params);
  facturerEntrepots(etat, params);
  facturerBatiments(etat, params);
  verifierFaillites(etat, params);
  pasEconomie(etat, params);
  croissanceVilles(etat, params);
  installationDuJour(etat, params);
  decisionsEntreprises(etat, params);
  if (params.negociants.actifs) decisionsNegociants(etat, params);
  else {
    for (let bien = 0; bien < params.biens.length; bien++) {
      if (estSaPhase(etat.tick, bien, params.periodeDispatch))
        affecterTransporteurs(etat, params, bien);
    }
  }
  return etat;
}

/** Avance de plusieurs ticks. */
export function avancer(etat: Etat, params: Params, ticks: number): Etat {
  for (let i = 0; i < ticks; i++) step(etat, params);
  return etat;
}

/** Copie profonde de l'état (l'état est du JSON pur). */
export function cloner(etat: Etat): Etat {
  return JSON.parse(JSON.stringify(etat)) as Etat;
}
