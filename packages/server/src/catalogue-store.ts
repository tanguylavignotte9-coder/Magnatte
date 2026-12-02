import {
  CATALOGUE_USINE,
  ENTITES,
  ENTITES_LISTE,
  ErreurCatalogue,
  assertValidPresetName,
  comparerCatalogues,
  enregistrerEntree,
  enregistrerUnique,
  estEntiteListe,
  importerCatalogue,
  supprimerEntree,
  validerCatalogue,
  type Catalogue,
  type DifferenceCatalogue,
  type Entite,
  type EntiteListe,
} from '@magnatte/shared';
import { ecrireMeta, lireMeta, transaction, type Base } from './db.js';

export interface EntreeHistoriqueCatalogue {
  id: number;
  quand: number;
  auteur: string;
  entite: string;
  identifiant: string;
  action: 'creation' | 'modification' | 'suppression';
  avant: unknown;
  apres: unknown;
  origine: string;
}

export interface PresetCatalogueInfo {
  nom: string;
  auteur: string;
  creeLe: number;
}

const copie = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const json = (v: unknown): string | null => (v === undefined ? null : JSON.stringify(v));
/** Références spéciales pour la comparaison de presets. */
export const REF_COURANT = '@courant';
export const REF_USINE = '@usine';

/**
 * Catalogue de données en base : jeu d'usine chargé à la création, validation à chaque modification,
 * historique (qui, quand, avant, après), presets de jeux de données. La simulation reçoit
 * `courant()` en lecture seule ; `version` change à chaque modification (prise en compte au tick suivant).
 */
export class CatalogueStore {
  private catalogue: Catalogue;
  private versionCourante: number;
  private ecouteurs: ((c: Catalogue) => void)[] = [];

  constructor(
    private readonly db: Base,
    private readonly maintenant: () => number,
  ) {
    const charge = this.lire();
    if (charge === null) {
      this.catalogue = copie(CATALOGUE_USINE);
      transaction(db, () => {
        this.ecrire(this.catalogue);
        ecrireMeta(db, 'catalogue_version', '1');
      });
      this.versionCourante = 1;
    } else {
      this.catalogue = charge;
      this.versionCourante = Number(lireMeta(db, 'catalogue_version') ?? '1');
    }
  }

  courant(): Catalogue {
    return this.catalogue;
  }
  get version(): number {
    return this.versionCourante;
  }
  surChangement(cb: (c: Catalogue) => void): void {
    this.ecouteurs.push(cb);
  }

  private lire(): Catalogue | null {
    const lignes = this.db
      .prepare('SELECT entite, donnees FROM catalogue_donnees ORDER BY entite, rang')
      .all() as { entite: string; donnees: string }[];
    if (lignes.length === 0) return null;
    const c: Record<string, unknown> = {};
    for (const e of ENTITES) c[e] = estEntiteListe(e) ? [] : null;
    for (const { entite, donnees } of lignes) {
      const v = JSON.parse(donnees) as unknown;
      if (estEntiteListe(entite)) (c[entite] as unknown[]).push(v);
      else c[entite] = v;
    }
    const resultat = c as unknown as Catalogue;
    const problemes = validerCatalogue(resultat);
    if (problemes.length > 0)
      throw new Error(`Catalogue enregistré invalide : ${problemes.slice(0, 3).join(' ; ')}`);
    return resultat;
  }

  private ecrire(c: Catalogue): void {
    this.db.exec('DELETE FROM catalogue_donnees');
    const ins = this.db.prepare(
      'INSERT INTO catalogue_donnees (entite, id, rang, donnees) VALUES (?, ?, ?, ?)',
    );
    for (const e of ENTITES_LISTE)
      (c[e] as { id: string }[]).forEach((x, i) => ins.run(e, x.id, i, JSON.stringify(x)));
    for (const e of ['population', 'detaillants', 'pnj'] as const)
      ins.run(e, e, 0, JSON.stringify(c[e]));
  }

  /** Remplace le catalogue (déjà validé), écrit l'historique des différences et prévient les écouteurs. */
  private appliquer(suivant: Catalogue, auteur: string, origine: string): DifferenceCatalogue[] {
    const diffs = comparerCatalogues(this.catalogue, suivant);
    if (diffs.length === 0) return diffs;
    const avant = this.catalogue;
    transaction(this.db, () => {
      this.ecrire(suivant);
      const hist = this.db.prepare(
        `INSERT INTO catalogue_historique (quand, auteur, entite, identifiant, action, avant, apres, origine)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const trouver = (c: Catalogue, d: DifferenceCatalogue): unknown =>
        estEntiteListe(d.entite)
          ? (c[d.entite] as { id: string }[]).find((x) => x.id === d.id)
          : c[d.entite];
      for (const d of diffs) {
        const action =
          d.etat === 'ajoutee'
            ? 'creation'
            : d.etat === 'supprimee'
              ? 'suppression'
              : 'modification';
        hist.run(
          this.maintenant(),
          auteur,
          d.entite,
          d.id,
          action,
          json(d.etat === 'ajoutee' ? undefined : trouver(avant, d)),
          json(d.etat === 'supprimee' ? undefined : trouver(suivant, d)),
          origine,
        );
      }
      this.versionCourante += 1;
      ecrireMeta(this.db, 'catalogue_version', String(this.versionCourante));
    });
    this.catalogue = suivant;
    for (const cb of this.ecouteurs) cb(suivant);
    return diffs;
  }

  enregistrer(entite: Entite, valeur: unknown, creation: boolean, auteur: string): void {
    const suivant = estEntiteListe(entite)
      ? enregistrerEntree(this.catalogue, entite, valeur, creation)
      : enregistrerUnique(this.catalogue, entite, valeur);
    this.appliquer(suivant, auteur, 'edition');
  }

  supprimer(entite: EntiteListe, id: string, auteur: string): void {
    this.appliquer(supprimerEntree(this.catalogue, entite, id), auteur, 'edition');
  }

  importer(donnees: unknown, auteur: string): DifferenceCatalogue[] {
    return this.appliquer(importerCatalogue(this.catalogue, donnees), auteur, 'import');
  }

  /** Recharge le jeu d'usine (un seul historique des différences). */
  reinitialiserUsine(auteur: string): DifferenceCatalogue[] {
    return this.appliquer(copie(CATALOGUE_USINE), auteur, 'usine');
  }

  historique(entite: string | null, limite: number): EntreeHistoriqueCatalogue[] {
    const lignes = (
      entite === null
        ? this.db.prepare('SELECT * FROM catalogue_historique ORDER BY id DESC LIMIT ?').all(limite)
        : this.db
            .prepare('SELECT * FROM catalogue_historique WHERE entite = ? ORDER BY id DESC LIMIT ?')
            .all(entite, limite)
    ) as Record<string, string | number | null>[];
    const lire = (s: string | number | null): unknown =>
      s === null ? null : JSON.parse(String(s));
    return lignes.map((l) => ({
      id: Number(l['id']),
      quand: Number(l['quand']),
      auteur: String(l['auteur']),
      entite: String(l['entite']),
      identifiant: String(l['identifiant']),
      action: l['action'] as EntreeHistoriqueCatalogue['action'],
      avant: lire(l['avant'] ?? null),
      apres: lire(l['apres'] ?? null),
      origine: String(l['origine']),
    }));
  }

  // ---------- Presets de jeux de données ----------

  listerPresets(): PresetCatalogueInfo[] {
    const l = this.db
      .prepare('SELECT nom, auteur, cree_le FROM catalogue_presets ORDER BY nom')
      .all() as { nom: string; auteur: string; cree_le: number }[];
    return l.map((x) => ({ nom: x.nom, auteur: x.auteur, creeLe: x.cree_le }));
  }

  private lirePreset(nom: string): Catalogue {
    if (nom === REF_COURANT) return this.catalogue;
    if (nom === REF_USINE) return CATALOGUE_USINE;
    const l = this.db.prepare('SELECT donnees FROM catalogue_presets WHERE nom = ?').get(nom) as
      { donnees: string } | undefined;
    if (l === undefined) throw new ErreurCatalogue(`Preset de données introuvable : « ${nom} ».`);
    return JSON.parse(l.donnees) as Catalogue;
  }

  enregistrerPreset(nom: string, auteur: string): void {
    assertValidPresetName(nom);
    this.db
      .prepare(
        `INSERT INTO catalogue_presets (nom, donnees, auteur, cree_le) VALUES (?, ?, ?, ?)
         ON CONFLICT (nom) DO UPDATE SET donnees = excluded.donnees, auteur = excluded.auteur, cree_le = excluded.cree_le`,
      )
      .run(nom, JSON.stringify(this.catalogue), auteur, this.maintenant());
  }

  chargerPreset(nom: string, auteur: string): DifferenceCatalogue[] {
    const c = copie(this.lirePreset(nom));
    const problemes = validerCatalogue(c);
    if (problemes.length > 0)
      throw new ErreurCatalogue(`Preset invalide : ${problemes[0] ?? ''}`, problemes);
    return this.appliquer(c, auteur, `preset : ${nom}`);
  }

  dupliquerPreset(nom: string, nouveau: string, auteur: string): void {
    assertValidPresetName(nouveau);
    const c = this.lirePreset(nom);
    this.db
      .prepare('INSERT INTO catalogue_presets (nom, donnees, auteur, cree_le) VALUES (?, ?, ?, ?)')
      .run(nouveau, JSON.stringify(c), auteur, this.maintenant());
  }

  supprimerPreset(nom: string): void {
    this.lirePreset(nom);
    this.db.prepare('DELETE FROM catalogue_presets WHERE nom = ?').run(nom);
  }

  comparerPresets(a: string, b: string): DifferenceCatalogue[] {
    return comparerCatalogues(this.lirePreset(a), this.lirePreset(b));
  }
}
