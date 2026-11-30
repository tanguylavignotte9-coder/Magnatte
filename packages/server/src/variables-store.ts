import {
  RegistryError,
  assertValidPresetName,
  comparerValeurs,
  createRegistry,
  defaultValues,
  setValue,
  withValuesTolerant,
  type DifferenceValeur,
  type HistoriqueEntree,
  type Registry,
  type VariableDefinition,
  type VariableValue,
  type VariableValues,
} from '@magnatte/shared';
import { transaction, type Base } from './db.js';
import { journaliser } from './journal.js';

const enJson = (v: VariableValue | null): string | null => (v === null ? null : JSON.stringify(v));
const deJson = (s: string | null): VariableValue | null =>
  s === null ? null : (JSON.parse(s) as VariableValue);

/**
 * Charge le registre : définitions du code, valeurs enregistrées en base. Une valeur devenue invalide
 * (variable supprimée, bornes changées) est ignorée et signalée : le serveur démarre quand même.
 */
export function chargerRegistre(
  db: Base,
  definitions: readonly VariableDefinition[],
  signaler: (message: string) => void = () => undefined,
): Registry {
  let registre = createRegistry(definitions);
  const lignes = db.prepare('SELECT id, valeur FROM variables').all() as {
    id: string;
    valeur: string;
  }[];
  for (const { id, valeur } of lignes) {
    try {
      registre = setValue(registre, id, JSON.parse(valeur));
    } catch (erreur) {
      signaler(`Valeur enregistrée ignorée pour « ${id} » : ${String(erreur)}`);
    }
  }
  return registre;
}

function ecrireValeur(db: Base, registre: Registry, id: string, valeur: VariableValue): void {
  const defaut = registre.definitions.find((d) => d.id === id)?.defaultValue;
  if (valeur === defaut) db.prepare('DELETE FROM variables WHERE id = ?').run(id);
  else
    db.prepare(
      'INSERT INTO variables (id, valeur) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET valeur = excluded.valeur',
    ).run(id, JSON.stringify(valeur));
}

/**
 * Applique un jeu complet de valeurs (preset) ou une valeur unique : valide tout d'abord (rien n'est
 * écrit si une valeur est refusée), puis écrit valeurs, historique et journal dans une transaction.
 */
function appliquer(
  db: Base,
  registre: Registry,
  suivant: Registry,
  auteur: string,
  origine: string,
  maintenantMs: number,
): Registry {
  const changees = registre.definitions.filter(
    (d) => registre.values[d.id] !== suivant.values[d.id],
  );
  if (changees.length === 0) return registre;
  transaction(db, () => {
    const historique = db.prepare(
      'INSERT INTO historique_variables (quand, auteur, variable, ancienne, nouvelle, origine) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const d of changees) {
      const ancienne = registre.values[d.id] as VariableValue;
      const nouvelle = suivant.values[d.id] as VariableValue;
      ecrireValeur(db, registre, d.id, nouvelle);
      historique.run(maintenantMs, auteur, d.id, enJson(ancienne), enJson(nouvelle), origine);
    }
    journaliser(db, maintenantMs, 'variables', auteur, {
      origine,
      variables: changees.map((d) => d.id),
    });
  });
  return suivant;
}

export function modifierVariable(
  db: Base,
  registre: Registry,
  id: string,
  valeur: unknown,
  auteur: string,
  maintenantMs: number,
): Registry {
  return appliquer(
    db,
    registre,
    setValue(registre, id, valeur),
    auteur,
    'modification',
    maintenantMs,
  );
}

export function reinitialiserVariable(
  db: Base,
  registre: Registry,
  id: string,
  auteur: string,
  maintenantMs: number,
): Registry {
  const def = registre.definitions.find((d) => d.id === id);
  if (def === undefined) throw new RegistryError(`Variable inconnue : « ${id} ».`);
  return appliquer(
    db,
    registre,
    setValue(registre, id, def.defaultValue),
    auteur,
    'défaut',
    maintenantMs,
  );
}

/** Remplace toutes les valeurs par celles d'un preset (les variables absentes reviennent à leur défaut). */
export function appliquerValeursPreset(
  db: Base,
  registre: Registry,
  nomPreset: string,
  valeurs: Record<string, unknown>,
  auteur: string,
  maintenantMs: number,
): { registre: Registry; ignorees: string[] } {
  const { registre: suivant, ignorees } = withValuesTolerant(registre, valeurs);
  return {
    registre: appliquer(db, registre, suivant, auteur, `preset « ${nomPreset} »`, maintenantMs),
    ignorees,
  };
}

export interface FiltreHistorique {
  variable?: string;
  auteur?: string;
  limite?: number;
  avant?: number;
}

export function lireHistorique(
  db: Base,
  definitions: readonly VariableDefinition[],
  filtre: FiltreHistorique,
): HistoriqueEntree[] {
  const conditions: string[] = [];
  const params: (string | number)[] = [];
  if (filtre.variable !== undefined && filtre.variable !== '') {
    conditions.push("variable LIKE ? ESCAPE '\\'");
    params.push(`%${filtre.variable.replace(/[%_\\]/g, '\\$&')}%`);
  }
  if (filtre.auteur !== undefined && filtre.auteur !== '') {
    conditions.push('auteur = ?');
    params.push(filtre.auteur);
  }
  if (filtre.avant !== undefined) {
    conditions.push('id < ?');
    params.push(filtre.avant);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const lignes = db
    .prepare(
      `SELECT id, quand, auteur, variable, ancienne, nouvelle, origine FROM historique_variables ${where} ORDER BY id DESC LIMIT ?`,
    )
    .all(...params, Math.min(Math.max(filtre.limite ?? 100, 1), 500)) as {
    id: number;
    quand: number;
    auteur: string;
    variable: string;
    ancienne: string | null;
    nouvelle: string | null;
    origine: string;
  }[];
  const libelles = new Map(definitions.map((d) => [d.id, d.label]));
  return lignes.map((l) => ({
    id: l.id,
    quand: l.quand,
    auteur: l.auteur,
    variable: l.variable,
    libelle: libelles.get(l.variable) ?? l.variable,
    ancienne: deJson(l.ancienne),
    nouvelle: deJson(l.nouvelle),
    origine: l.origine,
  }));
}

/** Presets enregistrés par les admins (les presets d'usine sont des fichiers, en lecture seule). */
export function listerPresetsBase(db: Base): string[] {
  const lignes = db.prepare('SELECT nom FROM presets').all() as { nom: string }[];
  return lignes.map((l) => l.nom).sort((a, b) => a.localeCompare(b, 'fr'));
}

export function lirePresetBase(db: Base, nom: string): VariableValues | null {
  const ligne = db.prepare('SELECT valeurs FROM presets WHERE nom = ?').get(nom) as
    { valeurs: string } | undefined;
  return ligne === undefined ? null : (JSON.parse(ligne.valeurs) as VariableValues);
}

export function enregistrerPresetBase(
  db: Base,
  nom: string,
  valeurs: VariableValues,
  auteur: string,
  maintenantMs: number,
): void {
  assertValidPresetName(nom);
  db.prepare(
    'INSERT INTO presets (nom, valeurs, auteur, cree_le) VALUES (?, ?, ?, ?) ON CONFLICT (nom) DO UPDATE SET valeurs = excluded.valeurs, auteur = excluded.auteur, cree_le = excluded.cree_le',
  ).run(nom, JSON.stringify(valeurs), auteur, maintenantMs);
}

export function supprimerPresetBase(db: Base, nom: string): boolean {
  return Number(db.prepare('DELETE FROM presets WHERE nom = ?').run(nom).changes) > 0;
}

/** Différences entre deux jeux de valeurs complétés par les défauts. */
export function differences(
  definitions: readonly VariableDefinition[],
  a: VariableValues,
  b: VariableValues,
): DifferenceValeur[] {
  const base = defaultValues(definitions);
  return comparerValeurs(definitions, { ...base, ...a }, { ...base, ...b });
}
