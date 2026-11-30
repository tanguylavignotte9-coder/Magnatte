import { BIENS, type AlertePrix, type NotificationPublique } from '@magnatte/shared';
import { stockCible, type Etat, type Params } from '@magnatte/simulation';
import { ErreurMetier } from './erreurs.js';
import { ecrireMeta, lireMeta, transaction, type Base } from './db.js';

/** Notifications d'application et alertes de prix, persistées par compte. */
export class Notifications {
  constructor(
    private readonly db: Base,
    private readonly comptesActifs: () => number[],
    private readonly maintenant: () => number,
    private readonly reglages: { alertesMax: () => number; conservees: () => number },
  ) {}

  private inserer(compte: number, type: string, message: string): void {
    this.db
      .prepare('INSERT INTO notifications (compte, quand, type, message) VALUES (?, ?, ?, ?)')
      .run(compte, this.maintenant(), type, message);
    this.db
      .prepare(
        'DELETE FROM notifications WHERE compte = ?1 AND id <= (SELECT id FROM notifications WHERE compte = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)',
      )
      .run(compte, this.reglages.conservees());
  }

  /**
   * Lit les événements du moteur apparus depuis le dernier passage et vérifie les alertes de prix.
   * Retourne les comptes qui ont reçu quelque chose.
   */
  integrer(etat: Etat, p: Params): Set<number> {
    const touches = new Set<number>();
    transaction(this.db, () => {
      const dernier = Number(lireMeta(this.db, 'dernier_evenement') ?? 0);
      for (const e of etat.evenements) {
        if (e.id <= dernier) continue;
        const cibles = e.compte === null ? this.comptesActifs() : [e.compte];
        for (const c of cibles) {
          this.inserer(c, e.type, e.message);
          touches.add(c);
        }
      }
      // Après une nouvelle partie les identifiants repartent de un : on ne garde que le dernier vu.
      ecrireMeta(this.db, 'dernier_evenement', String(etat.prochainIdEvenement - 1));
      const g = p.biens.length;
      const alertes = this.db
        .prepare('SELECT id, compte, bien, lieu, sens, seuil FROM alertes WHERE armee = 1')
        .all() as unknown as (AlertePrix & { compte: number })[];
      for (const a of alertes) {
        const m = etat.marches[a.lieu * g + a.bien];
        if (m === undefined) continue;
        const franchi = a.sens === 'haut' ? m.prix >= a.seuil : m.prix <= a.seuil;
        if (!franchi) continue;
        this.db.prepare('UPDATE alertes SET armee = 0 WHERE id = ?').run(a.id);
        this.inserer(
          a.compte,
          'alerte_prix',
          `Alerte : ${BIENS[a.bien]?.nom ?? ''} à ${etat.carte.lieux[a.lieu]?.nom ?? ''} ${a.sens === 'haut' ? 'dépasse' : 'passe sous'} ${a.seuil} € (prix actuel ${Math.round(m.prix * 100) / 100} €, cible de stock ${Math.round(stockCible(m, p))}).`,
        );
        touches.add(a.compte);
      }
    });
    return touches;
  }

  nonLues(compte: number): number {
    return (
      this.db
        .prepare('SELECT count(*) AS n FROM notifications WHERE compte = ? AND lu = 0')
        .get(compte) as {
        n: number;
      }
    ).n;
  }

  liste(compte: number, limite = 100): NotificationPublique[] {
    return (
      this.db
        .prepare(
          'SELECT id, quand, type, message, lu FROM notifications WHERE compte = ? ORDER BY id DESC LIMIT ?',
        )
        .all(compte, limite) as unknown as {
        id: number;
        quand: number;
        type: string;
        message: string;
        lu: number;
      }[]
    ).map((n) => ({ ...n, lu: n.lu === 1 }));
  }

  marquerLues(compte: number): void {
    this.db.prepare('UPDATE notifications SET lu = 1 WHERE compte = ?').run(compte);
  }

  // ---------- Alertes de prix ----------

  alertes(compte: number): AlertePrix[] {
    return (
      this.db
        .prepare(
          'SELECT id, bien, lieu, sens, seuil, armee FROM alertes WHERE compte = ? ORDER BY id',
        )
        .all(compte) as unknown as (Omit<AlertePrix, 'armee'> & { armee: number })[]
    ).map((a) => ({ ...a, armee: a.armee === 1 }));
  }

  creerAlerte(
    compte: number,
    bien: number,
    lieu: number,
    sens: string,
    seuil: number,
    nbLieux: number,
  ): void {
    if (!Number.isInteger(bien) || bien < 0 || bien >= BIENS.length)
      throw new ErreurMetier('Bien inconnu.');
    if (!Number.isInteger(lieu) || lieu < 0 || lieu >= nbLieux)
      throw new ErreurMetier('Lieu inconnu.');
    if (sens !== 'haut' && sens !== 'bas')
      throw new ErreurMetier('Sens d’alerte inconnu : « haut » ou « bas ».');
    if (!(seuil > 0) || seuil > 1e9) throw new ErreurMetier('Seuil invalide.');
    if (this.alertes(compte).length >= this.reglages.alertesMax())
      throw new ErreurMetier(
        `Vous avez atteint la limite de ${this.reglages.alertesMax()} alertes.`,
      );
    this.db
      .prepare('INSERT INTO alertes (compte, bien, lieu, sens, seuil) VALUES (?, ?, ?, ?, ?)')
      .run(compte, bien, lieu, sens, seuil);
  }

  supprimerAlerte(compte: number, id: number): void {
    this.db.prepare('DELETE FROM alertes WHERE id = ? AND compte = ?').run(id, compte);
  }

  rearmerAlerte(compte: number, id: number): void {
    this.db.prepare('UPDATE alertes SET armee = 1 WHERE id = ? AND compte = ?').run(id, compte);
  }
}
