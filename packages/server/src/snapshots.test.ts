import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { creerMonde, paramsSansTransport, step } from '@magnatte/simulation';
import { MIGRATIONS_BASE, ouvrirBase, migrerBase, transaction, type Base } from './db.js';
import { creerCopie, listerCopies } from './sauvegardes.js';
import { chargerDernierSnapshot, compterSnapshots, ecrireSnapshot } from './snapshots.js';

const params = paramsSansTransport();
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'magnatte-snap-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('snapshots', () => {
  it('écrit, relit et conserve seulement les N derniers', () => {
    const db = ouvrirBase(':memory:');
    const etat = creerMonde(1, params, 0);
    for (let i = 0; i < 5; i++) {
      step(etat, params);
      ecrireSnapshot(db, etat, i, 3);
    }
    expect(compterSnapshots(db)).toBe(3);
    const charge = chargerDernierSnapshot(db);
    expect(charge?.etat.tick).toBe(5);
    expect(charge?.etat.graine).toBe(1);
  });

  it('ignore un snapshot corrompu et reprend le précédent valide', () => {
    const db = ouvrirBase(':memory:');
    const etat = creerMonde(1, params, 0);
    ecrireSnapshot(db, etat, 1, 10);
    step(etat, params);
    ecrireSnapshot(db, etat, 2, 10);
    db.exec(
      "UPDATE snapshots SET donnees = '{illisible' WHERE id = (SELECT MAX(id) FROM snapshots)",
    );
    const messages: string[] = [];
    const charge = chargerDernierSnapshot(db, (m) => messages.push(m));
    expect(charge?.etat.tick).toBe(0);
    expect(messages).toHaveLength(1);
  });

  it('retourne null sans snapshot', () => {
    expect(chargerDernierSnapshot(ouvrirBase(':memory:'))).toBeNull();
  });

  it('arrêt brutal en pleine écriture : la transaction non validée disparaît, l’ancien état reste', () => {
    const fichier = join(dir, 'magnatte.db');
    const db = ouvrirBase(fichier);
    const etat = creerMonde(1, params, 0);
    ecrireSnapshot(db, etat, 1, 10);
    step(etat, params);
    // Écriture interrompue : transaction ouverte, jamais validée, puis connexion perdue.
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      'INSERT INTO snapshots (tick, graine, cree_le, empreinte, donnees) VALUES (?, ?, ?, ?, ?)',
    ).run(etat.tick, 1, 2, 'x', '{"moitie":');
    db.close();
    const apres = ouvrirBase(fichier);
    expect(compterSnapshots(apres)).toBe(1);
    expect(chargerDernierSnapshot(apres)?.etat.tick).toBe(0);
    apres.close();
  });

  it('une transaction en erreur n’écrit rien', () => {
    const db = ouvrirBase(':memory:');
    expect(() =>
      transaction(db, () => {
        db.exec("INSERT INTO meta (cle, valeur) VALUES ('a', 'b')");
        throw new Error('boum');
      }),
    ).toThrow('boum');
    expect(db.prepare('SELECT count(*) AS n FROM meta').get()).toEqual({ n: 0 });
  });
});

describe('migrations de la base', () => {
  it('applique les migrations dans l’ordre et refuse une base plus récente', () => {
    const db: Base = ouvrirBase(':memory:');
    const version = (): number =>
      (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
    expect(version()).toBe(MIGRATIONS_BASE.length);
    migrerBase(db, [...MIGRATIONS_BASE, 'CREATE TABLE ajout (x INTEGER)']);
    expect(version()).toBe(MIGRATIONS_BASE.length + 1);
    expect(() => migrerBase(db, MIGRATIONS_BASE)).toThrow(/plus récente/);
  });
});

describe('copies de la base', () => {
  it('crée des copies datées, lisibles, et garde les N dernières', () => {
    const db = ouvrirBase(join(dir, 'magnatte.db'));
    ecrireSnapshot(db, creerMonde(1, params, 0), 1, 5);
    const dossier = join(dir, 'sauvegardes');
    for (let i = 0; i < 4; i++) creerCopie(db, dossier, Date.UTC(2026, 0, 1, i), 3);
    creerCopie(db, dossier, Date.UTC(2026, 0, 1, 3), 3); // même seconde : nom distinct
    const copies = listerCopies(dossier);
    expect(copies).toHaveLength(3);
    const copie = ouvrirBase(join(dossier, copies[0] as string));
    expect(chargerDernierSnapshot(copie)?.etat.graine).toBe(1);
  });
});
