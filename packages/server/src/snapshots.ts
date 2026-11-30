import { createHash } from 'node:crypto';
import { deserialiser, serialiser, type Etat } from '@magnatte/simulation';
import { transaction, type Base } from './db.js';

export interface InfoSnapshot {
  id: number;
  tick: number;
  graine: number;
  creeLe: number;
  taille: number;
}

const empreinte = (donnees: string): string => createHash('sha256').update(donnees).digest('hex');

/**
 * Écrit un snapshot du monde et supprime les plus anciens au-delà de `conserves`, dans la même
 * transaction : un arrêt brutal laisse l'ancien état complet ou le nouveau, jamais un mélange.
 */
export function ecrireSnapshot(
  db: Base,
  etat: Etat,
  maintenantMs: number,
  conserves: number,
): InfoSnapshot {
  const donnees = serialiser(etat);
  return transaction(db, () => {
    const resultat = db
      .prepare(
        'INSERT INTO snapshots (tick, graine, cree_le, empreinte, donnees) VALUES (?, ?, ?, ?, ?)',
      )
      .run(etat.tick, etat.graine, maintenantMs, empreinte(donnees), donnees);
    db.prepare(
      'DELETE FROM snapshots WHERE id NOT IN (SELECT id FROM snapshots ORDER BY id DESC LIMIT ?)',
    ).run(Math.max(1, conserves));
    return {
      id: Number(resultat.lastInsertRowid),
      tick: etat.tick,
      graine: etat.graine,
      creeLe: maintenantMs,
      taille: donnees.length,
    };
  });
}

/** Charge le dernier snapshot lisible (empreinte et schéma valides) ; ignore et signale les autres. */
export function chargerDernierSnapshot(
  db: Base,
  signaler: (message: string) => void = () => undefined,
): { etat: Etat; info: InfoSnapshot } | null {
  const ids = db.prepare('SELECT id FROM snapshots ORDER BY id DESC').all() as { id: number }[];
  for (const { id } of ids) {
    const ligne = db
      .prepare('SELECT id, tick, graine, cree_le, empreinte, donnees FROM snapshots WHERE id = ?')
      .get(id) as
      | {
          id: number;
          tick: number;
          graine: number;
          cree_le: number;
          empreinte: string;
          donnees: string;
        }
      | undefined;
    if (ligne === undefined) continue;
    try {
      if (empreinte(ligne.donnees) !== ligne.empreinte) throw new Error('empreinte incorrecte');
      const etat = deserialiser(ligne.donnees);
      return {
        etat,
        info: {
          id,
          tick: ligne.tick,
          graine: ligne.graine,
          creeLe: ligne.cree_le,
          taille: ligne.donnees.length,
        },
      };
    } catch (erreur) {
      signaler(`Snapshot ${id} inutilisable (${String(erreur)}) : essai du précédent.`);
    }
  }
  return null;
}

export function dernierSnapshot(db: Base): InfoSnapshot | null {
  const ligne = db
    .prepare(
      'SELECT id, tick, graine, cree_le, length(donnees) AS taille FROM snapshots ORDER BY id DESC LIMIT 1',
    )
    .get() as
    { id: number; tick: number; graine: number; cree_le: number; taille: number } | undefined;
  return ligne === undefined
    ? null
    : {
        id: ligne.id,
        tick: ligne.tick,
        graine: ligne.graine,
        creeLe: ligne.cree_le,
        taille: ligne.taille,
      };
}

export function compterSnapshots(db: Base): number {
  const ligne = db.prepare('SELECT count(*) AS n FROM snapshots').get() as { n: number };
  return ligne.n;
}

export function supprimerSnapshots(db: Base): void {
  db.exec('DELETE FROM snapshots');
}
