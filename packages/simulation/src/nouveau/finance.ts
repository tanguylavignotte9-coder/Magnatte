import { transferer, compteEntreprise, solde, euros } from './comptes.js';
import type { Params } from './params.js';
import { tracer, veutTracer } from './trace.js';
import type { CategoriePaiement, Entreprise, Etat } from './types.js';
import { ErreurJeu } from './erreurs.js';

export const entreprisePar = (s: Etat, id: number): Entreprise | undefined =>
  s.entreprises.find((e) => e.id === id);

export function entrepriseDe(s: Etat, id: number): Entreprise {
  const e = entreprisePar(s, id);
  if (e === undefined) throw new ErreurJeu('Entreprise introuvable.');
  return e;
}

/** Trésorerie (centimes) d'une entreprise : le solde de son compte. */
export const tresorerie = (s: Etat, id: number): number => solde(s.comptes, compteEntreprise(id));

/** Ajoute une ligne à l'historique des paiements d'une entreprise (taille limitée par la variable). */
export function noter(
  s: Etat,
  p: Params,
  id: number,
  categorie: CategoriePaiement,
  libelle: string,
  montant: number,
): void {
  const e = entreprisePar(s, id);
  if (e === undefined) return;
  e.historique.push({ tick: s.tick, categorie, libelle, montant });
  if (e.historique.length > p.historiqueMax)
    e.historique.splice(0, e.historique.length - p.historiqueMax);
}

function tracerTransfert(
  s: Etat,
  p: Params,
  de: string,
  vers: string,
  montant: number,
  libelle: string,
  acteur: number | null,
): void {
  const grand = montant >= p.seuilTransfert;
  if (!veutTracer(grand ? 1 : 2, acteur)) return;
  tracer(
    s,
    'argent',
    'transfert',
    grand ? 1 : 2,
    `${libelle} : ${euros(montant)} € (${de} → ${vers})`,
    {
      acteurId: acteur,
      detail: { de, vers, montant },
    },
  );
}

/** Une entreprise paie un compte (ménages, système, autre entreprise) : transfert et historique. */
export function payer(
  s: Etat,
  p: Params,
  entreprise: number,
  vers: string,
  montant: number,
  categorie: CategoriePaiement,
  libelle: string,
): void {
  if (montant === 0) return;
  transferer(s.comptes, compteEntreprise(entreprise), vers, montant);
  noter(s, p, entreprise, categorie, libelle, -montant);
  tracerTransfert(s, p, compteEntreprise(entreprise), vers, montant, libelle, entreprise);
}

/** Un compte paie une entreprise. */
export function encaisser(
  s: Etat,
  p: Params,
  entreprise: number,
  de: string,
  montant: number,
  categorie: CategoriePaiement,
  libelle: string,
): void {
  if (montant === 0) return;
  transferer(s.comptes, de, compteEntreprise(entreprise), montant);
  noter(s, p, entreprise, categorie, libelle, montant);
  tracerTransfert(s, p, de, compteEntreprise(entreprise), montant, libelle, entreprise);
}

/** Paiement entre deux entreprises (ou virement d'un joueur entre ses entreprises). */
export function virement(
  s: Etat,
  p: Params,
  de: number,
  vers: number,
  montant: number,
  categorie: CategoriePaiement,
  libelle: string,
): void {
  if (montant === 0) return;
  transferer(s.comptes, compteEntreprise(de), compteEntreprise(vers), montant);
  noter(s, p, de, categorie, libelle, -montant);
  noter(s, p, vers, categorie, libelle, montant);
  tracerTransfert(s, p, compteEntreprise(de), compteEntreprise(vers), montant, libelle, de);
}
