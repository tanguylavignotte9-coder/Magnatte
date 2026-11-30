/**
 * Limitation de débit à fenêtre glissante, en mémoire. Les limites sont des fonctions : elles relisent
 * les variables à chaque appel (modification appliquée au tick suivant).
 */
export class Limiteur {
  private readonly evenements = new Map<string, number[]>();

  constructor(
    private readonly max: () => number,
    private readonly fenetreMs: () => number,
    private readonly maintenant: () => number,
  ) {}

  private recents(cle: string): number[] {
    const limite = this.maintenant() - this.fenetreMs();
    const liste = (this.evenements.get(cle) ?? []).filter((t) => t > limite);
    if (liste.length === 0) this.evenements.delete(cle);
    else this.evenements.set(cle, liste);
    return liste;
  }

  /** Millisecondes à attendre avant de pouvoir réessayer ; 0 si la clé n'est pas bloquée. */
  attente(cle: string): number {
    const liste = this.recents(cle);
    if (liste.length < this.max()) return 0;
    return Math.max(1, (liste[0] as number) + this.fenetreMs() - this.maintenant());
  }

  enregistrer(cle: string): void {
    const liste = this.recents(cle);
    liste.push(this.maintenant());
    this.evenements.set(cle, liste);
    if (this.evenements.size > 10_000) this.purger();
  }

  effacer(cle: string): void {
    this.evenements.delete(cle);
  }

  purger(): void {
    for (const cle of [...this.evenements.keys()]) this.recents(cle);
  }
}

/** Message d'attente en français. */
export function messageAttente(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  return `Trop de tentatives. Réessayez dans ${minutes} minute${minutes > 1 ? 's' : ''}.`;
}
