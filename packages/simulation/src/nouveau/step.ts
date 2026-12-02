import { appliquerHabitants } from './init.js';
import { facturerJour, verifierFaillites } from './entreprise.js';
import { recalculerEmploi } from './emploi.js';
import type { Params } from './params.js';
import { pasProduction } from './production.js';
import { verifierComptes } from './comptes.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

/**
 * Un tick (une minute de jeu) : habitants du catalogue, production par cycles, puis, au changement de jour,
 * paye et coûts récurrents, enfin faillites. Déterministe : aucun tirage dans cette étape.
 */
export function step(s: Etat, p: Params): void {
  s.tick += 1;
  appliquerHabitants(s, p);
  recalculerEmploi(s, p);
  pasProduction(s, p);
  if (s.tick % TICKS_PAR_JOUR === 0) {
    s.jour += 1;
    facturerJour(s, p);
  }
  verifierFaillites(s, p);
}

/** Avance de `n` ticks. */
export function avancer(s: Etat, p: Params, n: number): void {
  for (let i = 0; i < n; i += 1) step(s, p);
}

/** Invariant de CI : les soldes des comptes sont des entiers et la somme reste égale à zéro (système compris). */
export const invariantArgent = (s: Etat): string[] => verifierComptes(s.comptes);
