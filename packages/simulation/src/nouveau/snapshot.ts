import { formatParisTime, type ParisTime } from '@magnatte/shared';
import { VERSION_SCHEMA } from './init.js';
import type { Etat } from './types.js';

export const MS_PAR_TICK = 60_000;

export function serialiser(etat: Etat): string {
  return JSON.stringify(etat);
}

/**
 * Relit un snapshot JSON. Aucune migration (schéma 12, décision 041) : une sauvegarde d'une autre version est
 * refusée avec un message clair, et le serveur démarre alors un monde neuf.
 */
export function deserialiser(json: string): Etat {
  const brut: unknown = JSON.parse(json);
  if (typeof brut !== 'object' || brut === null || Array.isArray(brut))
    throw new Error('Sauvegarde illisible : objet attendu.');
  const version = (brut as Record<string, unknown>)['version'];
  if (typeof version !== 'number')
    throw new Error('Sauvegarde illisible : version de schéma absente.');
  if (version !== VERSION_SCHEMA)
    throw new Error(
      `Sauvegarde d’une ancienne version du jeu (version ${version}) : elle ne peut pas être chargée par ce modèle économique.`,
    );
  const etat = brut as unknown as Etat;
  for (const champ of ['carte', 'comptes', 'entreprises', 'batiments', 'ordres'] as const) {
    if ((etat as unknown as Record<string, unknown>)[champ] === undefined)
      throw new Error(`Sauvegarde incomplète : « ${champ} » manquant.`);
  }
  return etat;
}

/**
 * Reprise après un arrêt : la simulation repart du dernier tick sauvegardé, sans rattraper le temps perdu
 * (l'horloge de jeu est recalée sur l'instant présent).
 */
export function reprendre(etat: Etat, maintenantMs: number): Etat {
  etat.origineMs = maintenantMs - etat.tick * MS_PAR_TICK;
  return etat;
}

/** Instant de jeu (ms depuis l'époque Unix) du tick courant. */
export function instantDeJeu(etat: Etat): number {
  return etat.origineMs + etat.tick * MS_PAR_TICK;
}

/** Date et heure de Paris du tick courant. */
export function horlogeDeJeu(etat: Etat): ParisTime {
  return formatParisTime(instantDeJeu(etat));
}

/** Copie profonde de l'état (JSON pur). */
export function cloner(etat: Etat): Etat {
  return JSON.parse(JSON.stringify(etat)) as Etat;
}
