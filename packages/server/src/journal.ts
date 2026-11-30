import type { Base } from './db.js';

/** Nombre d'entrées de journal conservées. */
const JOURNAL_MAX = 20_000;

export interface EntreeJournal {
  id: number;
  quand: number;
  type: string;
  acteur: string;
  details: unknown;
}

/** Journal des événements utiles à la reprise et à l'audit (variables, comptes, actions admin, erreurs). */
export function journaliser(
  db: Base,
  quand: number,
  type: string,
  acteur: string,
  details: unknown = {},
): void {
  db.prepare('INSERT INTO journal (quand, type, acteur, details) VALUES (?, ?, ?, ?)').run(
    quand,
    type,
    acteur,
    JSON.stringify(details),
  );
}

export function lireJournal(db: Base, limite = 100): EntreeJournal[] {
  const lignes = db
    .prepare('SELECT id, quand, type, acteur, details FROM journal ORDER BY id DESC LIMIT ?')
    .all(limite) as { id: number; quand: number; type: string; acteur: string; details: string }[];
  return lignes.map((l) => ({ ...l, details: JSON.parse(l.details) as unknown }));
}

/** Supprime les entrées les plus anciennes. */
export function purgerJournal(db: Base): void {
  db.prepare('DELETE FROM journal WHERE id <= (SELECT MAX(id) FROM journal) - ?').run(JOURNAL_MAX);
}
