import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Base = DatabaseSync;

/**
 * Migrations de schéma : l'indice + 1 est la version (stockée dans `PRAGMA user_version`).
 * Ne jamais modifier une migration publiée : en ajouter une.
 */
export const MIGRATIONS_BASE: readonly string[] = [
  `
  CREATE TABLE meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
  CREATE TABLE snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tick INTEGER NOT NULL,
    graine INTEGER NOT NULL,
    cree_le INTEGER NOT NULL,
    empreinte TEXT NOT NULL,
    donnees TEXT NOT NULL
  );
  CREATE TABLE variables (id TEXT PRIMARY KEY, valeur TEXT NOT NULL);
  CREATE TABLE historique_variables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quand INTEGER NOT NULL,
    auteur TEXT NOT NULL,
    variable TEXT NOT NULL,
    ancienne TEXT,
    nouvelle TEXT,
    origine TEXT NOT NULL
  );
  CREATE INDEX historique_variable ON historique_variables (variable, id);
  CREATE TABLE journal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quand INTEGER NOT NULL,
    type TEXT NOT NULL,
    acteur TEXT NOT NULL,
    details TEXT NOT NULL
  );
  CREATE TABLE comptes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL COLLATE NOCASE UNIQUE,
    mot_de_passe TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('joueur', 'admin')),
    actif INTEGER NOT NULL DEFAULT 1,
    cree_le INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    jeton TEXT PRIMARY KEY,
    compte_id INTEGER NOT NULL REFERENCES comptes (id) ON DELETE CASCADE,
    cree_le INTEGER NOT NULL,
    expire_le INTEGER NOT NULL
  );
  CREATE TABLE presets (
    nom TEXT PRIMARY KEY,
    valeurs TEXT NOT NULL,
    auteur TEXT NOT NULL,
    cree_le INTEGER NOT NULL
  );
  `,
  `
  CREATE TABLE hist_marche (
    tick INTEGER NOT NULL,
    lieu INTEGER NOT NULL,
    bien INTEGER NOT NULL,
    prix REAL NOT NULL,
    stock REAL NOT NULL,
    prod REAL NOT NULL,
    conso REAL NOT NULL,
    intr REAL NOT NULL,
    imp REAL NOT NULL,
    exp REAL NOT NULL,
    PRIMARY KEY (tick, lieu, bien)
  ) WITHOUT ROWID;
  CREATE INDEX hist_marche_bien ON hist_marche (bien, lieu, tick);
  CREATE TABLE hist_flux (
    jour INTEGER NOT NULL,
    origine INTEGER NOT NULL,
    destination INTEGER NOT NULL,
    bien INTEGER NOT NULL,
    quantite REAL NOT NULL,
    nb INTEGER NOT NULL,
    PRIMARY KEY (jour, origine, destination, bien)
  ) WITHOUT ROWID;
  CREATE TABLE hist_flux_liaison (
    jour INTEGER NOT NULL,
    liaison INTEGER NOT NULL,
    bien INTEGER NOT NULL,
    quantite REAL NOT NULL,
    PRIMARY KEY (jour, liaison, bien)
  ) WITHOUT ROWID;
  CREATE TABLE hist_flux_joueur (
    jour INTEGER NOT NULL,
    compte INTEGER NOT NULL,
    origine INTEGER NOT NULL,
    destination INTEGER NOT NULL,
    bien INTEGER NOT NULL,
    quantite REAL NOT NULL,
    nb INTEGER NOT NULL,
    PRIMARY KEY (jour, compte, origine, destination, bien)
  ) WITHOUT ROWID;
  `,
  `
  CREATE TABLE actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tick INTEGER NOT NULL,
    compte INTEGER NOT NULL,
    admin INTEGER NOT NULL,
    action TEXT NOT NULL
  );
  CREATE INDEX actions_tick ON actions (tick);
  `,
  `
  CREATE TABLE notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    compte INTEGER NOT NULL,
    quand INTEGER NOT NULL,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    lu INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX notifications_compte ON notifications (compte, id);
  CREATE TABLE alertes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    compte INTEGER NOT NULL,
    bien INTEGER NOT NULL,
    lieu INTEGER NOT NULL,
    sens TEXT NOT NULL CHECK (sens IN ('haut', 'bas')),
    seuil REAL NOT NULL,
    armee INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX alertes_compte ON alertes (compte);
  `,
  `
  CREATE TABLE reglages_compte (
    compte INTEGER PRIMARY KEY,
    confidentialite TEXT NOT NULL DEFAULT 'joueur' CHECK (confidentialite IN ('joueur', 'societe', 'anonyme')),
    visite_faite INTEGER NOT NULL DEFAULT 0
  );
  `,
  `
  CREATE TABLE hist_population (
    jour INTEGER NOT NULL,
    lieu INTEGER NOT NULL,
    habitants REAL NOT NULL,
    PRIMARY KEY (jour, lieu)
  ) WITHOUT ROWID;
  `,
  `
  CREATE TABLE catalogue_donnees (
    entite TEXT NOT NULL,
    id TEXT NOT NULL,
    rang INTEGER NOT NULL,
    donnees TEXT NOT NULL,
    PRIMARY KEY (entite, id)
  ) WITHOUT ROWID;
  CREATE TABLE catalogue_historique (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quand INTEGER NOT NULL,
    auteur TEXT NOT NULL,
    entite TEXT NOT NULL,
    identifiant TEXT NOT NULL,
    action TEXT NOT NULL,
    avant TEXT,
    apres TEXT,
    origine TEXT NOT NULL
  );
  CREATE INDEX catalogue_historique_entite ON catalogue_historique (entite, id);
  CREATE TABLE catalogue_presets (
    nom TEXT PRIMARY KEY,
    donnees TEXT NOT NULL,
    auteur TEXT NOT NULL,
    cree_le INTEGER NOT NULL
  );
  `,
];

/** Exécute `fn` dans une transaction : tout est écrit, ou rien. Réentrant. */
export function transaction<T>(db: Base, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const resultat = fn();
    db.exec('COMMIT');
    return resultat;
  } catch (erreur) {
    db.exec('ROLLBACK');
    throw erreur;
  }
}

/** Applique les migrations manquantes, chacune dans sa propre transaction. */
export function migrerBase(db: Base, migrations: readonly string[] = MIGRATIONS_BASE): void {
  const ligne = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;
  const actuelle = ligne?.user_version ?? 0;
  if (actuelle > migrations.length) {
    throw new Error(
      `La base est de version ${actuelle}, plus récente que ce programme (${migrations.length}).`,
    );
  }
  for (let version = actuelle; version < migrations.length; version++) {
    transaction(db, () => {
      db.exec(migrations[version] as string);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

/** Ouvre (et crée au besoin) la base. `:memory:` pour les tests. */
export function ouvrirBase(chemin: string): Base {
  if (chemin !== ':memory:') mkdirSync(dirname(chemin), { recursive: true });
  const db = new DatabaseSync(chemin);
  // WAL + synchronous FULL : un arrêt brutal laisse la dernière transaction validée, jamais un état partiel.
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = FULL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  migrerBase(db);
  return db;
}

export function lireMeta(db: Base, cle: string): string | null {
  const ligne = db.prepare('SELECT valeur FROM meta WHERE cle = ?').get(cle) as
    { valeur: string } | undefined;
  return ligne?.valeur ?? null;
}

export function ecrireMeta(db: Base, cle: string, valeur: string): void {
  db.prepare(
    'INSERT INTO meta (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur',
  ).run(cle, valeur);
}
