import { NIVEAUX_BATIMENTS, arrondiCentime } from '@magnatte/shared';
import { notifier } from './evenements.js';
import type { Params } from './params.js';
import { enregistrer, noter, valeurBatiment } from './societes.js';
import { euros, nomBien, nomLieu, refus, type Resultat } from './stocks.js';
import { TICKS_PAR_JOUR, type Batiment, type Entrepot, type Etat, type Societe } from './types.js';

const estVille = (type: string): boolean =>
  type === 'megalopole' || type === 'grande_ville' || type === 'ville';

// ---------- Entrepôts ----------

/** Loue un entrepôt (un par société et par ville) : le premier loyer est payé d'avance. */
export function louerEntrepot(s: Etat, p: Params, societe: Societe, lieu: number): Resultat {
  const l = s.carte.lieux[lieu];
  if (l === undefined || !estVille(l.type))
    return refus('Un entrepôt ne peut être loué que dans une ville.');
  if (s.entrepots.some((e) => e.societe === societe.id && e.lieu === lieu))
    return refus(`Vous avez déjà un entrepôt à ${l.nom}.`);
  const loyer = p.entrepot.loyerJour;
  if (societe.tresorerie < loyer)
    return refus(`Trésorerie insuffisante : il faut ${euros(loyer)}.`);
  const g = p.biens.length;
  const entrepot: Entrepot = {
    id: s.prochainIdEntrepot++,
    societe: societe.id,
    lieu,
    quantite: new Array<number>(g).fill(0),
    cout: new Array<number>(g).fill(0),
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
    impayes: 0,
  };
  s.entrepots.push(entrepot);
  enregistrer(s, p, societe, `Location d’un entrepôt à ${l.nom}`, -loyer);
  return { ok: true, message: `Entrepôt loué à ${l.nom} : ${euros(loyer)}.`, montant: -loyer };
}

/** Rend un entrepôt : il doit être vide. */
export function rendreEntrepot(s: Etat, p: Params, societe: Societe, id: number): Resultat {
  const e = s.entrepots.find((x) => x.id === id);
  if (e === undefined || e.societe !== societe.id) return refus('Entrepôt introuvable.');
  if (e.quantite.some((q) => q > 1e-9))
    return refus('L’entrepôt n’est pas vide : videz-le avant de le rendre.');
  s.entrepots.splice(s.entrepots.indexOf(e), 1);
  noter(s, p, societe, `Entrepôt de ${nomLieu(s, e.lieu)} rendu`, 0);
  return { ok: true, message: 'Entrepôt rendu.', montant: 0 };
}

/**
 * Loyers quotidiens : toujours prélevés (la trésorerie peut devenir négative). Un entrepôt vide dont le
 * loyer n'a pas pu être payé (trésorerie négative) plusieurs jours de suite est repris.
 */
export function facturerEntrepots(s: Etat, p: Params): void {
  for (const e of [...s.entrepots]) {
    if (s.tick < e.prochaineFacture) continue;
    const societe = s.societes.find((x) => x.id === e.societe);
    if (societe === undefined) continue;
    const payable = societe.tresorerie >= p.entrepot.loyerJour;
    enregistrer(
      s,
      p,
      societe,
      `Loyer de l’entrepôt de ${nomLieu(s, e.lieu)}`,
      -p.entrepot.loyerJour,
    );
    e.prochaineFacture += TICKS_PAR_JOUR;
    e.impayes = payable ? 0 : e.impayes + 1;
    if (e.impayes >= p.entrepot.joursImpayes && e.quantite.every((q) => q <= 1e-9)) {
      s.entrepots.splice(s.entrepots.indexOf(e), 1);
      noter(s, p, societe, `Entrepôt de ${nomLieu(s, e.lieu)} repris (loyers impayés)`, 0);
    }
  }
}

// ---------- Bâtiments de production ----------

type Niveau = 1 | 2 | 3;

/** Peut-on construire ce bien à cet endroit ? Renvoie le motif du refus, sinon `null`. */
function emplacementValide(s: Etat, p: Params, lieu: number, bien: number): string | null {
  const l = s.carte.lieux[lieu];
  const b = p.biens[bien];
  if (l === undefined) return 'Lieu inconnu.';
  if (b === undefined) return 'Bien inconnu.';
  const regle = NIVEAUX_BATIMENTS[b.niveau];
  const site = !estVille(l.type);
  if (b.niveau === 1) {
    if (!site) return `${nomBien(bien)} s’extrait sur un site de ressources, pas en ville.`;
    if (!l.ressources.some((r) => r.bien === bien))
      return `${l.nom} ne fournit pas de ${nomBien(bien).toLowerCase()}.`;
    return null;
  }
  if (site || !(regle.lieux as readonly string[]).includes(l.type))
    return `${regle.libelle} : à construire dans ${regle.lieux
      .map((t) =>
        t === 'site'
          ? 'un site de ressources'
          : t === 'ville'
            ? 'une ville'
            : t === 'grande_ville'
              ? 'une grande ville'
              : 'la mégalopole',
      )
      .join(' ou ')}.`;
  return null;
}

export function construireBatiment(
  s: Etat,
  p: Params,
  societe: Societe,
  lieu: number,
  bien: number,
): Resultat {
  const motif = emplacementValide(s, p, lieu, bien);
  if (motif !== null) return refus(motif);
  const niveau = (p.biens[bien] as { niveau: Niveau }).niveau;
  const cout = p.batiment.cout[niveau];
  if (societe.tresorerie < cout) return refus(`Trésorerie insuffisante : il faut ${euros(cout)}.`);
  const g = p.biens.length;
  const batiment: Batiment = {
    id: s.prochainIdBatiment++,
    societe: societe.id,
    lieu,
    bien,
    entree: new Array<number>(g).fill(0),
    sortie: 0,
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
    arret: null,
  };
  s.batiments.push(batiment);
  enregistrer(
    s,
    p,
    societe,
    `Construction d’un bâtiment (${nomBien(bien)}) à ${nomLieu(s, lieu)}`,
    -cout,
  );
  return {
    ok: true,
    message: `Bâtiment n° ${batiment.id} construit à ${nomLieu(s, lieu)} : ${euros(cout)}.`,
    montant: -cout,
  };
}

export function demolirBatiment(s: Etat, p: Params, societe: Societe, id: number): Resultat {
  const b = s.batiments.find((x) => x.id === id);
  if (b === undefined || b.societe !== societe.id) return refus('Bâtiment introuvable.');
  if (b.sortie > 1e-9 || b.entree.some((q) => q > 1e-9))
    return refus('Videz d’abord les stocks du bâtiment (intrants et produits).');
  const valeur = valeurBatiment((p.biens[b.bien] as { niveau: Niveau }).niveau, p);
  s.batiments.splice(s.batiments.indexOf(b), 1);
  enregistrer(s, p, societe, `Démolition du bâtiment n° ${b.id} (${nomLieu(s, b.lieu)})`, valeur);
  return { ok: true, message: `Bâtiment démoli : ${euros(valeur)} récupérés.`, montant: valeur };
}

/** Salaire abstrait quotidien d'un bâtiment : part de main-d'œuvre × prix de base × volume par jour × facteur de la ville. */
export function salaireJour(s: Etat, p: Params, b: Batiment): number {
  const bien = p.biens[b.bien] as Params['biens'][number];
  const lieu = s.carte.lieux[b.lieu] as Etat['carte']['lieux'][number];
  return arrondiCentime(
    bien.partSalaire *
      bien.prixBase *
      p.batiment.volumeJour[bien.niveau] *
      p.batiment.facteurSalaire[lieu.type],
  );
}

/** Production d'un tick : limitée par le volume du jour, les intrants livrés et la place en sortie. */
export function produireBatiments(s: Etat, p: Params): void {
  for (const b of s.batiments) {
    const bien = p.biens[b.bien] as Params['biens'][number];
    const volumeJour = p.batiment.volumeJour[bien.niveau];
    const place = Math.max(0, p.batiment.stockSortieJours * volumeJour - b.sortie);
    let produit = Math.min(volumeJour / TICKS_PAR_JOUR, place);
    for (const i of bien.intrants)
      produit = Math.min(produit, (b.entree[i.bien] as number) / i.qte);
    if (produit <= 1e-9) {
      const arret = place <= 1e-9 ? 'sortie_pleine' : 'intrants';
      if (b.arret === null && arret === 'intrants') {
        const societe = s.societes.find((x) => x.id === b.societe);
        if (societe !== undefined)
          notifier(
            s,
            societe.proprietaire,
            'production_arretee',
            `${societe.nom} : la production de ${nomBien(b.bien)} à ${nomLieu(s, b.lieu)} est arrêtée (intrants manquants).`,
          );
      }
      b.arret = arret;
      continue;
    }
    for (const i of bien.intrants) {
      const pris = produit * i.qte;
      b.entree[i.bien] = (b.entree[i.bien] as number) - pris;
      s.bilan.consommeIntrants[i.bien] = (s.bilan.consommeIntrants[i.bien] as number) + pris;
    }
    b.sortie += produit;
    s.bilan.produit[b.bien] = (s.bilan.produit[b.bien] as number) + produit;
    b.arret = null;
  }
}

/** Salaires quotidiens des bâtiments : toujours prélevés, la trésorerie peut devenir négative. */
export function facturerBatiments(s: Etat, p: Params): void {
  for (const b of s.batiments) {
    if (s.tick < b.prochaineFacture) continue;
    const societe = s.societes.find((x) => x.id === b.societe);
    if (societe === undefined) continue;
    enregistrer(
      s,
      p,
      societe,
      `Salaires du bâtiment n° ${b.id} (${nomLieu(s, b.lieu)})`,
      -salaireJour(s, p, b),
    );
    b.prochaineFacture += TICKS_PAR_JOUR;
  }
}
