import type { Etat, Params } from '@magnatte/simulation';
import { expeditionsSimulees } from './transporteurs.js';
import { TICKS_PAR_JOUR, estVille } from '@magnatte/simulation';
import { transaction, type Base } from './db.js';
import { journaliser } from './journal.js';

/** Réglages de l'historique, relus à chaque usage (ils sont des variables). */
export interface ReglagesHistorique {
  /** Période d'échantillonnage, en ticks. */
  periode: () => number;
  /** Au-delà de ce nombre de jours, un seul point par jour est gardé. */
  seuilJours: () => number;
  /** Au-delà de ce nombre de jours, les points sont supprimés. */
  retentionJours: () => number;
}

/**
 * Historique des marchés et des flux, alimenté par une lecture seule de l'état du monde : le moteur reste
 * pur. Les compteurs de production, consommation, imports et exports sont cumulés dans l'état : chaque
 * échantillon enregistre le cumul, ce qui rend l'agrégation journalière triviale (on garde le dernier point
 * du jour) et les débits se déduisent par différence à la lecture.
 */
export class Historique {
  private dernierIdExpedition = 0;

  constructor(
    private readonly db: Base,
    private readonly reglages: ReglagesHistorique,
  ) {}

  /** À appeler après chaque tick. */
  apresTick(etat: Etat, p: Params): void {
    this.noterExpeditions(etat);
    const periode = Math.max(1, Math.round(this.reglages.periode()));
    if (etat.tick % periode === 0) this.echantillonner(etat, p);
    if (etat.tick % TICKS_PAR_JOUR === 0) {
      this.echantillonnerPopulations(etat);
      this.compacter(etat.tick);
    }
  }

  /** Population de chaque ville, une fois par jour de jeu. */
  echantillonnerPopulations(etat: Etat): void {
    const jour = Math.floor(etat.tick / TICKS_PAR_JOUR);
    transaction(this.db, () => {
      const requete = this.db.prepare(
        'INSERT OR REPLACE INTO hist_population (jour, lieu, habitants) VALUES (?, ?, ?)',
      );
      etat.carte.lieux.forEach((l, i) => {
        const pop = etat.populations[i];
        if (estVille(l) && pop !== undefined) requete.run(jour, i, pop.habitants);
      });
    });
  }

  echantillonner(etat: Etat, p: Params): void {
    const g = p.biens.length;
    transaction(this.db, () => {
      const requete = this.db.prepare(
        'INSERT OR REPLACE INTO hist_marche (tick, lieu, bien, prix, stock, prod, conso, intr, imp, exp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      etat.marches.forEach((m, i) => {
        requete.run(
          etat.tick,
          Math.floor(i / g),
          i % g,
          m.prix,
          m.stock,
          m.cumProd,
          m.cumConso,
          m.cumIntrants,
          m.cumImport,
          m.cumExport,
        );
      });
    });
  }

  /**
   * Agrégation journalière : au-delà du seuil, on ne garde que le dernier échantillon de chaque jour ;
   * au-delà de la rétention, tout est supprimé.
   */
  compacter(tick: number): void {
    const seuil = tick - Math.round(this.reglages.seuilJours()) * TICKS_PAR_JOUR;
    const limite = tick - Math.round(this.reglages.retentionJours()) * TICKS_PAR_JOUR;
    transaction(this.db, () => {
      this.db
        .prepare(
          `DELETE FROM hist_marche WHERE tick < ?1 AND tick NOT IN
             (SELECT max(tick) FROM hist_marche WHERE tick < ?1 GROUP BY tick / ${TICKS_PAR_JOUR})`,
        )
        .run(seuil);
      this.db.prepare('DELETE FROM hist_marche WHERE tick < ?').run(limite);
      const jourLimite = Math.floor(limite / TICKS_PAR_JOUR);
      for (const table of ['hist_flux', 'hist_flux_liaison', 'hist_flux_joueur', 'hist_population'])
        this.db.prepare(`DELETE FROM ${table} WHERE jour < ?`).run(jourLimite);
    });
  }

  /** Flux des transporteurs simulés : chaque nouvelle expédition est agrégée par jour, couple de villes et liaison. */
  private noterExpeditions(etat: Etat): void {
    const nouvelles = expeditionsSimulees(etat).filter((e) => e.id > this.dernierIdExpedition);
    this.dernierIdExpedition = Math.max(this.dernierIdExpedition, etat.prochainIdExpedition - 1);
    if (nouvelles.length === 0) return;
    transaction(this.db, () => {
      const paire = this.db.prepare(
        `INSERT INTO hist_flux (jour, origine, destination, bien, quantite, nb) VALUES (?, ?, ?, ?, ?, 1)
         ON CONFLICT (jour, origine, destination, bien) DO UPDATE SET quantite = quantite + excluded.quantite, nb = nb + 1`,
      );
      const liaison = this.db.prepare(
        `INSERT INTO hist_flux_liaison (jour, liaison, bien, quantite) VALUES (?, ?, ?, ?)
         ON CONFLICT (jour, liaison, bien) DO UPDATE SET quantite = quantite + excluded.quantite`,
      );
      for (const e of nouvelles) {
        const jour = Math.floor((e.ticks[0] ?? etat.tick) / TICKS_PAR_JOUR);
        paire.run(
          jour,
          e.chemin[0] as number,
          e.chemin[e.chemin.length - 1] as number,
          e.bien,
          e.quantite,
        );
        for (const l of e.liaisons) liaison.run(jour, l, e.bien, e.quantite);
      }
    });
  }

  /** Flux d'un joueur : seul lui les verra. */
  noterFluxJoueur(
    compte: number,
    tick: number,
    origine: number,
    destination: number,
    bien: number,
    quantite: number,
  ): void {
    this.db
      .prepare(
        `INSERT INTO hist_flux_joueur (jour, compte, origine, destination, bien, quantite, nb) VALUES (?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT (jour, compte, origine, destination, bien) DO UPDATE SET quantite = quantite + excluded.quantite, nb = nb + 1`,
      )
      .run(Math.floor(tick / TICKS_PAR_JOUR), compte, origine, destination, bien, quantite);
  }

  /** Reprise après redémarrage : on oublie ce qui date d'après l'état repris (il sera recalculé), sans doublon ni trou. */
  reprendre(etat: Etat): void {
    transaction(this.db, () => {
      this.db.prepare('DELETE FROM hist_marche WHERE tick > ?').run(etat.tick);
      const jour = Math.floor(etat.tick / TICKS_PAR_JOUR);
      for (const table of ['hist_flux', 'hist_flux_liaison', 'hist_flux_joueur', 'hist_population'])
        this.db.prepare(`DELETE FROM ${table} WHERE jour > ?`).run(jour);
    });
    this.dernierIdExpedition = etat.prochainIdExpedition - 1;
  }

  /** Nouvelle partie : tout l'historique est effacé. */
  vider(acteur: string, maintenant: number): void {
    transaction(this.db, () => {
      for (const table of [
        'hist_marche',
        'hist_flux',
        'hist_flux_liaison',
        'hist_flux_joueur',
        'hist_population',
      ])
        this.db.exec(`DELETE FROM ${table}`);
      journaliser(this.db, maintenant, 'historique_vide', acteur, {});
    });
    this.dernierIdExpedition = 0;
  }

  compter(): number {
    return (this.db.prepare('SELECT count(*) AS n FROM hist_marche').get() as { n: number }).n;
  }
}
