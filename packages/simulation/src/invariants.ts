import type { Params } from './params.js';
import type { Etat } from './types.js';

/** Contrôle les invariants de l'état. Retourne les violations (liste vide si tout va bien). */
export function verifierInvariants(etat: Etat, p: Params): string[] {
  const erreurs: string[] = [];
  const g = p.biens.length;
  const enTransit = new Array<number>(g).fill(0);
  for (const e of etat.expeditions) {
    if (e.vehicule === null) enTransit[e.bien] = enTransit[e.bien] + e.quantite;
  }
  // Les marchandises achetées par les joueurs voyagent dans leurs véhicules.
  for (const v of etat.vehicules) {
    if (v.cargaison !== null)
      enTransit[v.cargaison.bien] = enTransit[v.cargaison.bien] + v.cargaison.quantite;
  }

  // Les entrepôts et les bâtiments de production gardent aussi des marchandises.
  for (const e of etat.entrepots)
    e.quantite.forEach((q, b) => (enTransit[b] = (enTransit[b] as number) + q));
  for (const x of etat.batiments) {
    enTransit[x.bien] = (enTransit[x.bien] as number) + x.sortie;
    x.entree.forEach((q, b) => (enTransit[b] = (enTransit[b] as number) + q));
  }

  const stocks = new Array<number>(g).fill(0);
  etat.marches.forEach((m, i) => {
    const b = i % g;
    const bien = p.biens[b];
    const nom = `${etat.carte.lieux[Math.floor(i / g)].nom} / ${bien.id}`;
    for (const [champ, valeur] of Object.entries(m)) {
      if (!Number.isFinite(valeur)) erreurs.push(`${nom} : ${champ} non fini.`);
    }
    if (m.stock < 0) erreurs.push(`${nom} : stock négatif (${m.stock}).`);
    const eps = 1e-9;
    if (
      m.prix < bien.prixBase * p.prixMin * (1 - eps) ||
      m.prix > bien.prixBase * p.prixMax * (1 + eps)
    ) {
      erreurs.push(`${nom} : prix hors bornes (${m.prix}).`);
    }
    stocks[b] = stocks[b] + m.stock;
  });

  const bilan = etat.bilan;
  for (let b = 0; b < g; b++) {
    const attendu =
      bilan.initial[b] +
      bilan.produit[b] +
      bilan.importe[b] -
      bilan.consommeMenages[b] -
      bilan.consommeIntrants[b] -
      bilan.exporte[b];
    const reel = stocks[b] + enTransit[b];
    if (Math.abs(attendu - reel) > 1e-6 * Math.max(1, Math.abs(attendu))) {
      erreurs.push(
        `${p.biens[b].id} : quantités non conservées (attendu ${attendu}, réel ${reel}).`,
      );
    }
  }
  for (const v of etat.vehicules) {
    if (!etat.societes.some((x) => x.id === v.societe))
      erreurs.push(`Véhicule ${v.id} : société ${v.societe} inconnue.`);
    if (v.expedition !== null && v.statut !== 'ordres' && v.statut !== 'arret')
      erreurs.push(`Véhicule ${v.id} : trajet sans ordre.`);
    if (v.cargaison !== null && !(v.cargaison.quantite > 0))
      erreurs.push(`Véhicule ${v.id} : cargaison vide non effacée.`);
  }
  for (const x of etat.entrepots) {
    if (!etat.societes.some((y) => y.id === x.societe))
      erreurs.push(`Entrepôt ${x.id} : société inconnue.`);
    if (x.quantite.some((q) => q < -1e-9)) erreurs.push(`Entrepôt ${x.id} : stock négatif.`);
  }
  for (const x of etat.batiments) {
    if (!etat.societes.some((y) => y.id === x.societe))
      erreurs.push(`Bâtiment ${x.id} : société inconnue.`);
    if (x.sortie < -1e-9 || x.entree.some((q) => q < -1e-9))
      erreurs.push(`Bâtiment ${x.id} : stock négatif.`);
  }
  for (const x of etat.societes) {
    if (!Number.isFinite(x.tresorerie)) erreurs.push(`Société ${x.id} : trésorerie non finie.`);
  }
  for (const f of etat.producteurs) {
    if (!(f.capacite >= 0) || !Number.isFinite(f.capacite))
      erreurs.push(`Producteur ${f.lieu}/${f.bien} : capacité invalide.`);
  }
  for (const [i, c] of etat.chargeLiaisons.entries()) {
    if (c < -1e-6 || !Number.isFinite(c)) erreurs.push(`Liaison ${i} : charge invalide (${c}).`);
  }
  for (const mode of ['route', 'mer', 'air'] as const) {
    if (etat.flotteEnRoute[mode] < 0) erreurs.push(`Flotte ${mode} négative.`);
  }
  return erreurs;
}
