/**
 * Comptabilité en partie double : tout mouvement d'argent est un transfert entre deux comptes, en centimes
 * entiers. Le compte système `creation` porte la monnaie créée (il devient négatif d'autant) : la somme de tous
 * les soldes est donc exactement nulle à tout instant. Aucune création ni destruction silencieuse.
 */

export const COMPTES_SYSTEME = [
  'creation',
  'sequestre',
  'exterieur',
  'detaillants',
  'faillites',
  'services',
] as const;
export type CompteSysteme = (typeof COMPTES_SYSTEME)[number];

/** Soldes par identifiant de compte (JSON pur). */
export interface Comptes {
  soldes: Record<string, number>;
}

export const compteEntreprise = (id: number): string => `entreprise:${id}`;
export const compteMenages = (lieu: number): string => `menages:${lieu}`;
export const compteSysteme = (nom: CompteSysteme): string => `systeme:${nom}`;
export const compteDetaillants = (lieu: number): string => `detaillants:${lieu}`;

export class ErreurComptes extends Error {
  override name = 'ErreurComptes';
}

export function creerComptes(): Comptes {
  const soldes: Record<string, number> = {};
  for (const n of COMPTES_SYSTEME) soldes[compteSysteme(n)] = 0;
  return { soldes };
}

/** Ouvre un compte à zéro (sans effet s'il existe déjà). */
export function ouvrirCompte(c: Comptes, id: string): void {
  c.soldes[id] ??= 0;
}

export function solde(c: Comptes, id: string): number {
  const s = c.soldes[id];
  if (s === undefined) throw new ErreurComptes(`Compte inconnu : ${id}.`);
  return s;
}

/** Montant en centimes d'une somme en euros (arrondi au centime). */
export const centimes = (euros: number): number => Math.round(euros * 100);
export const euros = (cts: number): number => cts / 100;

/**
 * Transfère `montant` centimes de `de` vers `vers`. Le montant doit être un entier positif ou nul ; les comptes
 * doivent exister ; le solde d'un compte peut devenir négatif (les règles de fonds suffisants sont celles du jeu).
 */
export function transferer(c: Comptes, de: string, vers: string, montant: number): void {
  if (!Number.isSafeInteger(montant))
    throw new ErreurComptes('Montant invalide : entier en centimes attendu.');
  if (montant < 0) throw new ErreurComptes('Montant négatif refusé.');
  if (de === vers) throw new ErreurComptes('Transfert d’un compte vers lui-même refusé.');
  const a = solde(c, de);
  const b = solde(c, vers);
  const na = a - montant;
  const nb = b + montant;
  if (!Number.isSafeInteger(na) || !Number.isSafeInteger(nb))
    throw new ErreurComptes('Débordement : montant trop grand.');
  c.soldes[de] = na;
  c.soldes[vers] = nb;
}

/** Somme de tous les soldes (doit valoir 0). */
export function sommeDesSoldes(c: Comptes): number {
  let t = 0;
  for (const s of Object.values(c.soldes)) t += s;
  return t;
}

/** Vérifie l'invariant : tous les soldes sont entiers et leur somme est nulle. Retourne les problèmes. */
export function verifierComptes(c: Comptes): string[] {
  const p: string[] = [];
  for (const [id, s] of Object.entries(c.soldes))
    if (!Number.isSafeInteger(s)) p.push(`Solde non entier : ${id} = ${s}.`);
  const t = sommeDesSoldes(c);
  if (t !== 0) p.push(`Argent non conservé : somme des soldes = ${t} centimes.`);
  return p;
}
