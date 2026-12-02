import type { Production, TypeBatiment } from '@magnatte/shared';
import { centimes, compteMenages } from './comptes.js';
import { payer } from './finance.js';
import type { Params } from './params.js';
import { EPS, ajouter, arr, quantiteDe, retirer, volumeStock } from './stock.js';
import { tracer, veutTracer } from './trace.js';
import type { Batiment, EtatCycle, Etat, Lieu } from './types.js';

/** Volume libre (litres) dans le stockage d'un bâtiment. */
export function volumeLibre(b: Batiment, t: TypeBatiment, p: Params): number {
  return t.stockage.capaciteL - volumeStock(b.stock, p);
}

/** Quantité disponible d'une ressource : en stock et non réservée. */
export const disponible = (b: Batiment, ressource: string): number =>
  arr(quantiteDe(b.stock, ressource) - (b.reserve[ressource] ?? 0));

/**
 * Une production est utilisable sur un lieu : une production avec entrées l'est partout où le type est
 * constructible ; une extraction (sans entrée) exige que les ressources du lieu fournissent toutes ses sorties.
 */
export function productionUtilisable(prod: Production, lieu: Lieu): boolean {
  if (prod.entrees.length > 0) return true;
  return prod.sorties.every((s) => lieu.ressources.some((r) => r.ressource === s.ressource));
}

function volumeLignes(lignes: { ressource: string; quantite: number }[], p: Params): number {
  return lignes.reduce((v, l) => v + l.quantite * (p.ressources.get(l.ressource)?.volumeL ?? 0), 0);
}

/** Taux de personnel : salariés / maximum (1 si le type n'emploie personne). */
export const tauxPersonnel = (b: Batiment, t: TypeBatiment): number =>
  t.salariesMax <= 0 ? 1 : b.salaries / t.salariesMax;

function etiquette(c: EtatCycle): string {
  return {
    arret: 'arrêté (aucune production choisie)',
    repos: 'au repos',
    en_cours: 'cycle en cours',
    attente_entrees: 'en attente d’entrées',
    attente_sortie: 'en attente de place pour les sorties',
    attente_personnel: 'en attente de personnel',
  }[c];
}

function changerEtat(s: Etat, b: Batiment, nouveau: EtatCycle, nomType: string): void {
  if (b.cycle === nouveau) return;
  b.cycle = nouveau;
  if (nouveau === 'en_cours' || nouveau === 'repos') return;
  if (veutTracer(1, b.entreprise))
    tracer(s, 'production', 'panne', 1, `${nomType} n° ${b.id} : ${etiquette(nouveau)}`, {
      acteurId: b.entreprise,
      lieuId: b.lieu,
      gravite: nouveau === 'arret' ? 'info' : 'avertissement',
      detail: { batiment: b.id, etat: nouveau },
    });
}

function demarrer(s: Etat, p: Params, b: Batiment, t: TypeBatiment, prod: Production): void {
  const taux = tauxPersonnel(b, t);
  if (t.salariesMax > 0 && (b.salaries <= 0 || taux < p.tauxPersonnelMin)) {
    changerEtat(s, b, 'attente_personnel', t.nom);
    return;
  }
  for (const e of prod.entrees) {
    if (disponible(b, e.ressource) + EPS < e.quantite) {
      changerEtat(s, b, 'attente_entrees', t.nom);
      return;
    }
  }
  const volumeEntrees = volumeLignes(prod.entrees, p);
  const volumeSorties = volumeLignes(prod.sorties, p);
  if (volumeStock(b.stock, p) - volumeEntrees + volumeSorties > t.stockage.capaciteL + EPS) {
    changerEtat(s, b, 'attente_sortie', t.nom);
    return;
  }
  const cout = { achat: 0, transport: 0, production: 0 };
  for (const e of prod.entrees) {
    const c = retirer(b.stock, e.ressource, e.quantite);
    cout.achat += c.achat;
    cout.transport += c.transport;
    cout.production += c.production;
  }
  b.coutEntrees = cout;
  b.enCours = true;
  b.progression = 0;
  changerEtat(s, b, 'en_cours', t.nom);
  if (veutTracer(2, b.entreprise))
    tracer(
      s,
      'production',
      'cycle_debut',
      2,
      `${t.nom} n° ${b.id} : début du cycle « ${prod.nom} »`,
      {
        acteurId: b.entreprise,
        lieuId: b.lieu,
        detail: { batiment: b.id, production: prod.id, entrees: prod.entrees },
      },
    );
}

function terminer(s: Etat, p: Params, b: Batiment, t: TypeBatiment, prod: Production): boolean {
  if (volumeStock(b.stock, p) + volumeLignes(prod.sorties, p) > t.stockage.capaciteL + EPS) {
    changerEtat(s, b, 'attente_sortie', t.nom);
    return false;
  }
  const coutCycle = centimes(prod.coutCycle);
  // Le coût du cycle est payé aux ménages de la ville de rattachement.
  payer(
    s,
    p,
    b.entreprise,
    compteMenages(b.ville),
    coutCycle,
    'production',
    `Coût de cycle : ${t.nom} n° ${b.id}`,
  );
  const total = prod.sorties.reduce(
    (v, l) => v + l.quantite * (p.ressources.get(l.ressource)?.prixBase ?? 1),
    0,
  );
  for (const l of prod.sorties) {
    const part =
      total > 0
        ? (l.quantite * (p.ressources.get(l.ressource)?.prixBase ?? 1)) / total
        : 1 / prod.sorties.length;
    ajouter(b.stock, l.ressource, l.quantite, {
      achat: b.coutEntrees.achat * part,
      transport: b.coutEntrees.transport * part,
      production: (b.coutEntrees.production + coutCycle) * part,
    });
  }
  b.enCours = false;
  b.progression = 0;
  b.coutEntrees = { achat: 0, transport: 0, production: 0 };
  s.compteurs.cyclesTermines += 1;
  changerEtat(s, b, 'repos', t.nom);
  if (veutTracer(2, b.entreprise))
    tracer(s, 'production', 'cycle_fin', 2, `${t.nom} n° ${b.id} : cycle « ${prod.nom} » terminé`, {
      acteurId: b.entreprise,
      lieuId: b.lieu,
      detail: { batiment: b.id, production: prod.id, sorties: prod.sorties },
    });
  return true;
}

/** Fait avancer d'un tick tous les bâtiments : début de cycle, avancement, fin de cycle. */
export function pasProduction(s: Etat, p: Params): void {
  for (const b of s.batiments) {
    const t = p.batiments.get(b.type);
    if (t === undefined) continue;
    const prod =
      b.production === null ? undefined : t.productions.find((x) => x.id === b.production);
    if (prod === undefined) {
      changerEtat(s, b, 'arret', t.nom);
      continue;
    }
    if (!b.enCours) {
      demarrer(s, p, b, t, prod);
      if (!b.enCours) continue;
    }
    const taux = tauxPersonnel(b, t);
    if (b.progression < prod.dureeTicks - EPS) {
      if (t.salariesMax <= 0 || (b.salaries > 0 && taux >= p.tauxPersonnelMin))
        b.progression = arr(b.progression + taux);
    }
    if (b.progression >= prod.dureeTicks - EPS) terminer(s, p, b, t, prod);
    else if (b.cycle !== 'en_cours') changerEtat(s, b, 'en_cours', t.nom);
  }
}
