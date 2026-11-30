/**
 * Fonctions pures d'analyse des séries de prix : indices, volatilité, écarts entre villes, tendance.
 * Partagées entre le serveur (indices, classements) et le client (tableau de bord, analyses).
 */

export type Periode = '24h' | '7j' | '30j' | 'tout';
export const PERIODES: readonly Periode[] = ['24h', '7j', '30j', 'tout'];

/** Nombre de ticks (minutes de jeu) d'une période ; `null` pour tout l'historique. */
export function periodeEnTicks(periode: Periode): number | null {
  switch (periode) {
    case '24h':
      return 1440;
    case '7j':
      return 7 * 1440;
    case '30j':
      return 30 * 1440;
    case 'tout':
      return null;
  }
}

/** Écart relatif (en fraction) en dessous duquel une série est dite stable. */
export const SEUIL_STABLE = 0.01;

/** Série ramenée à une base de 100 : la base est `base` si elle est donnée, sinon la première valeur. */
export function indexerSerie(valeurs: readonly number[], base?: number): number[] {
  const reference = base ?? valeurs[0];
  if (reference === undefined || !(reference > 0)) return valeurs.map(() => 100);
  return valeurs.map((v) => (v / reference) * 100);
}

/**
 * Indice de panier à un instant : somme pondérée des prix sur somme pondérée des prix de base, base 100.
 * `poids` : quantités du panier des ménages ; `inclure` restreint le calcul à certains biens.
 */
export function indicePanier(
  prix: ArrayLike<number>,
  prixBase: ArrayLike<number>,
  poids: ArrayLike<number>,
  inclure: (bien: number) => boolean = () => true,
): number {
  let haut = 0;
  let bas = 0;
  for (let b = 0; b < prixBase.length; b++) {
    if (!inclure(b)) continue;
    const w = poids[b] ?? 0;
    haut += w * (prix[b] ?? 0);
    bas += w * (prixBase[b] ?? 0);
  }
  return bas > 0 ? (haut / bas) * 100 : 100;
}

/**
 * Poids d'un groupe de biens : le panier des ménages ; si aucun bien du groupe n'est consommé par les
 * ménages (matières premières, intermédiaires), poids égaux.
 */
export function poidsDuGroupe(
  paniers: readonly number[],
  inclure: (bien: number) => boolean,
): number[] {
  const brut = paniers.map((w, b) => (inclure(b) ? w : 0));
  if (brut.some((w) => w > 0)) return brut;
  return paniers.map((_, b) => (inclure(b) ? 1 : 0));
}

/** Variation en pourcentage entre la première et la dernière valeur (0 si la série est trop courte). */
export function variationPourcent(valeurs: readonly number[]): number {
  const premier = valeurs[0];
  const dernier = valeurs[valeurs.length - 1];
  if (premier === undefined || dernier === undefined || !(premier > 0) || valeurs.length < 2)
    return 0;
  return (dernier / premier - 1) * 100;
}

/** Volatilité : écart-type des variations relatives entre points successifs, en pourcentage. */
export function volatilite(valeurs: readonly number[]): number {
  const r: number[] = [];
  for (let i = 1; i < valeurs.length; i++) {
    const a = valeurs[i - 1] as number;
    const b = valeurs[i] as number;
    if (a > 0 && b > 0) r.push(Math.log(b / a));
  }
  if (r.length < 2) return 0;
  const moyenne = r.reduce((t, x) => t + x, 0) / r.length;
  const variance = r.reduce((t, x) => t + (x - moyenne) ** 2, 0) / (r.length - 1);
  return Math.sqrt(variance) * 100;
}

export interface EcartVilles {
  min: number;
  max: number;
  /** Indices (dans le tableau fourni) de la ville la moins chère et de la plus chère. */
  iMin: number;
  iMax: number;
  /** Écart de la plus chère sur la moins chère, en pourcentage. */
  pourcent: number;
}

/** Écart entre la ville la moins chère et la plus chère pour un bien. `null` sans prix valide. */
export function ecartEntreVilles(prixParVille: readonly number[]): EcartVilles | null {
  let iMin = -1;
  let iMax = -1;
  prixParVille.forEach((p, i) => {
    if (!(p > 0)) return;
    if (iMin < 0 || p < (prixParVille[iMin] as number)) iMin = i;
    if (iMax < 0 || p > (prixParVille[iMax] as number)) iMax = i;
  });
  if (iMin < 0) return null;
  const min = prixParVille[iMin] as number;
  const max = prixParVille[iMax] as number;
  return { min, max, iMin, iMax, pourcent: (max / min - 1) * 100 };
}

export type SensTendance = 'hausse' | 'baisse' | 'stable';

/** Tendance d'une série : pente de la droite de régression, en pourcentage de la moyenne sur la période. */
export function tendance(valeurs: readonly number[]): { sens: SensTendance; pourcent: number } {
  const n = valeurs.length;
  if (n < 2) return { sens: 'stable', pourcent: 0 };
  const moyenne = valeurs.reduce((t, x) => t + x, 0) / n;
  if (!(moyenne > 0)) return { sens: 'stable', pourcent: 0 };
  const xm = (n - 1) / 2;
  let num = 0;
  let den = 0;
  valeurs.forEach((v, i) => {
    num += (i - xm) * (v - moyenne);
    den += (i - xm) ** 2;
  });
  const pourcent = ((num / den) * (n - 1) * 100) / moyenne;
  return {
    sens: Math.abs(pourcent) < SEUIL_STABLE * 100 ? 'stable' : pourcent > 0 ? 'hausse' : 'baisse',
    pourcent,
  };
}

/** Réduit une liste à `max` éléments par pas régulier, en gardant toujours le premier et le dernier. */
export function decimer<T>(liste: readonly T[], max: number): T[] {
  if (liste.length <= max || max < 2) return [...liste];
  const out: T[] = [];
  for (let i = 0; i < max; i++)
    out.push(liste[Math.round((i * (liste.length - 1)) / (max - 1))] as T);
  return out;
}
