import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Base } from './db.js';

const MOTIF = /^magnatte-\d{8}-\d{6}(-\d+)?\.db$/;

const horodatage = (ms: number): string =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, '')
    .replace('T', '-');

/** Copies datées de la base, de la plus récente à la plus ancienne. */
export function listerCopies(dossier: string): string[] {
  if (!existsSync(dossier)) return [];
  return readdirSync(dossier)
    .filter((f) => MOTIF.test(f))
    .sort()
    .reverse();
}

/**
 * Crée une copie datée de la base (`VACUUM INTO` : copie cohérente, même base ouverte), écrite sous
 * un nom temporaire puis renommée : une copie visible est toujours complète. Conserve les `conservees`
 * plus récentes.
 */
export function creerCopie(
  db: Base,
  dossier: string,
  maintenantMs: number,
  conservees: number,
): string {
  mkdirSync(dossier, { recursive: true });
  const base = `magnatte-${horodatage(maintenantMs)}`;
  let nom = `${base}.db`;
  for (let i = 2; existsSync(join(dossier, nom)); i++) nom = `${base}-${i}.db`;
  const temporaire = join(dossier, `${nom}.tmp`);
  rmSync(temporaire, { force: true });
  db.prepare('VACUUM INTO ?').run(temporaire);
  renameSync(temporaire, join(dossier, nom));
  for (const ancienne of listerCopies(dossier).slice(Math.max(1, conservees))) {
    rmSync(join(dossier, ancienne), { force: true });
  }
  for (const f of readdirSync(dossier)) {
    if (f.endsWith('.tmp')) rmSync(join(dossier, f), { force: true });
  }
  return nom;
}
