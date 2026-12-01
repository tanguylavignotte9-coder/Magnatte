import { BIENS, arrondiCentime, devisTransaction } from '@magnatte/shared';
import { stockCible } from './marche.js';
import type { Params } from './params.js';
import { enregistrer } from './societes.js';
import { tracer, veutTracer } from './trace.js';
import type { Etat, Societe, Vehicule } from './types.js';

export type Resultat =
  | { ok: true; message: string; montant: number; vehicule?: number; arrivee?: number }
  | { ok: false; erreur: string };

export const refus = (erreur: string): Resultat => ({ ok: false, erreur });
export const euros = (x: number): string =>
  `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x)} €`;
export const nomBien = (bien: number): string => BIENS[bien]?.nom ?? '?';
export const nomLieu = (s: Etat, id: number): string => s.carte.lieux[id]?.nom ?? '?';

/** Où se trouve un stock de marchandises d'une société. Un bâtiment est la sortie en source, l'entrée en destination. */
export interface Emplacement {
  type: 'vehicule' | 'entrepot' | 'batiment';
  id: number;
}

/** Un endroit où des marchandises peuvent être posées : véhicule, entrepôt, entrée ou sortie d'un bâtiment. */
export interface Contenant {
  nom: string;
  lieu: number;
  societe: number;
  mobile: Vehicule | null;
  quantite: (bien: number) => number;
  /** Quantité qu'on peut encore y ajouter, ou le motif du refus. */
  libre: (bien: number) => { max: number; raison: string };
  ajouter: (bien: number, quantite: number, cout: number) => void;
  /** Retire et rend le coût d'achat correspondant. */
  retirer: (bien: number, quantite: number) => number;
}

const EPS = 1e-9;

const volumeUtilise = (q: number[], p: Params): number =>
  q.reduce((t, x, i) => t + x * (p.biens[i] as { volume: number }).volume, 0);

/** Contenant d'un emplacement, côté `role` : « source » (on y prend) ou « destination » (on y pose). */
export function contenant(
  s: Etat,
  p: Params,
  e: Emplacement,
  role: 'source' | 'destination',
): Contenant | string {
  if (e.type === 'vehicule') {
    const v = s.vehicules.find((x) => x.id === e.id);
    if (v === undefined) return 'Véhicule introuvable.';
    return {
      nom: `véhicule n° ${v.id}`,
      lieu: v.lieu,
      societe: v.societe,
      mobile: v,
      quantite: (b) => (v.cargaison?.bien === b ? v.cargaison.quantite : 0),
      libre: (b) => {
        if (v.cargaison !== null && v.cargaison.bien !== b)
          return {
            max: 0,
            raison: `Le véhicule est déjà chargé de « ${nomBien(v.cargaison.bien)} » : vendez-le avant de charger autre chose.`,
          };
        const vol = (p.biens[b] as { volume: number }).volume;
        const deja = v.cargaison?.quantite ?? 0;
        const libre = Math.floor(((p.capacite[v.mode] - deja * vol) / vol) * 1e6) / 1e6;
        return {
          max: Math.max(0, libre),
          raison: `Capacité du véhicule dépassée : ${Math.max(0, Math.floor(libre))} unités au plus.`,
        };
      },
      ajouter: (b, q, cout) => {
        v.cargaison = {
          bien: b,
          quantite: (v.cargaison?.quantite ?? 0) + q,
          cout: arrondiCentime((v.cargaison?.cout ?? 0) + cout),
        };
      },
      retirer: (b, q) => {
        const c = v.cargaison;
        if (c?.bien !== b) return 0;
        const part = arrondiCentime((c.cout * q) / c.quantite);
        const reste = c.quantite - q;
        v.cargaison =
          reste > EPS ? { bien: b, quantite: reste, cout: arrondiCentime(c.cout - part) } : null;
        return part;
      },
    };
  }
  if (e.type === 'entrepot') {
    const x = s.entrepots.find((y) => y.id === e.id);
    if (x === undefined) return 'Entrepôt introuvable.';
    return {
      nom: `entrepôt de ${nomLieu(s, x.lieu)}`,
      lieu: x.lieu,
      societe: x.societe,
      mobile: null,
      quantite: (b) => x.quantite[b],
      libre: (b) => {
        const vol = (p.biens[b] as { volume: number }).volume;
        const libre = (p.entrepot.capacite - volumeUtilise(x.quantite, p)) / vol;
        return {
          max: Math.max(0, libre),
          raison: `Entrepôt plein : ${Math.max(0, Math.floor(libre))} unités de place restantes.`,
        };
      },
      ajouter: (b, q, cout) => {
        x.quantite[b] = x.quantite[b] + q;
        x.cout[b] = arrondiCentime(x.cout[b] + cout);
      },
      retirer: (b, q) => {
        const avant = x.quantite[b];
        const part = avant > 0 ? arrondiCentime((x.cout[b] * q) / avant) : 0;
        x.quantite[b] = Math.max(0, avant - q);
        x.cout[b] = x.quantite[b] === 0 ? 0 : arrondiCentime(x.cout[b] - part);
        return part;
      },
    };
  }
  const b = s.batiments.find((y) => y.id === e.id);
  if (b === undefined) return 'Bâtiment introuvable.';
  const produit = p.biens[b.bien];
  const nom = `bâtiment n° ${b.id}`;
  if (role === 'source')
    return {
      nom: `${nom} (sortie)`,
      lieu: b.lieu,
      societe: b.societe,
      mobile: null,
      quantite: (bien) => (bien === b.bien ? b.sortie : 0),
      libre: () => ({ max: 0, raison: 'On ne peut rien déposer dans la sortie d’un bâtiment.' }),
      ajouter: () => undefined,
      retirer: (bien, q) => {
        if (bien === b.bien) b.sortie = Math.max(0, b.sortie - q);
        return 0;
      },
    };
  return {
    nom: `${nom} (intrants)`,
    lieu: b.lieu,
    societe: b.societe,
    mobile: null,
    quantite: (bien) => b.entree[bien],
    libre: (bien) => {
      const intrant = produit.intrants.find((i) => i.bien === bien);
      if (intrant === undefined)
        return { max: 0, raison: `${nomBien(bien)} n’est pas un intrant de ce bâtiment.` };
      const plafond =
        p.batiment.stockEntreeJours * p.batiment.volumeJour[produit.niveau] * intrant.qte;
      return {
        max: Math.max(0, plafond - b.entree[bien]),
        raison: `Stock d’intrants plein : ${Math.floor(Math.max(0, plafond - b.entree[bien]))} unités acceptées.`,
      };
    },
    ajouter: (bien, q) => {
      b.entree[bien] = b.entree[bien] + q;
    },
    retirer: () => 0,
  };
}

/** Déplace des marchandises entre deux contenants de la même société, dans la même ville, à l'arrêt. */
export function transferer(
  s: Etat,
  p: Params,
  societe: Societe,
  de: Contenant,
  vers: Contenant,
  bien: number,
  quantite: number | null,
): Resultat {
  if (!Number.isInteger(bien) || bien < 0 || bien >= p.biens.length) return refus('Bien inconnu.');
  if (de.societe !== societe.id || vers.societe !== societe.id)
    return refus('Les deux stocks doivent appartenir à la même société.');
  if (de.lieu !== vers.lieu)
    return refus(
      `Les stocks ne sont pas dans la même ville (${nomLieu(s, de.lieu)} et ${nomLieu(s, vers.lieu)}).`,
    );
  if (de.mobile?.expedition != null || vers.mobile?.expedition != null)
    return refus('Un véhicule en route ne peut ni charger ni décharger.');
  const disponible = de.quantite(bien);
  if (disponible <= EPS)
    return refus(`Rien à déplacer : ${de.nom} ne contient pas de ${nomBien(bien).toLowerCase()}.`);
  const place = vers.libre(bien);
  if (quantite !== null && (!(quantite > 0) || !Number.isFinite(quantite)))
    return refus('Quantité invalide.');
  const voulu = quantite ?? Math.min(disponible, place.max);
  if (voulu > disponible + EPS)
    return refus(`${de.nom} ne contient que ${Math.floor(disponible * 100) / 100} unités.`);
  if (voulu > place.max + EPS) return refus(place.raison);
  if (!(voulu > EPS)) return refus(place.raison);
  const cout = de.retirer(bien, voulu);
  vers.ajouter(bien, voulu, cout);
  return {
    ok: true,
    message: `${Math.round(voulu * 100) / 100} × ${nomBien(bien)} : ${de.nom} → ${vers.nom}.`,
    montant: 0,
  };
}

function entreeMarche(s: Etat, p: Params, lieu: number, bien: number) {
  const g = p.biens.length;
  const m = s.marches[lieu * g + bien];
  return {
    m,
    entree: {
      stock: m.stock,
      cible: stockCible(m, p),
      prixBase: (p.biens[bien] as { prixBase: number }).prixBase,
      courbe: p.courbe,
    },
  };
}

/** Achat au marché de la ville du contenant, avec impact immédiat sur le prix. */
export function acheterVers(
  s: Etat,
  p: Params,
  societe: Societe,
  c: Contenant,
  bien: number,
  quantite: number,
): Resultat {
  if (!Number.isInteger(bien) || bien < 0 || bien >= p.biens.length) return refus('Bien inconnu.');
  if (!(quantite > 0) || !Number.isFinite(quantite)) return refus('Quantité invalide.');
  if (c.societe !== societe.id) return refus('Ce stock ne vous appartient pas.');
  if (c.mobile?.expedition != null)
    return refus('Le véhicule est en route : il ne peut acheter qu’à l’arrêt dans une ville.');
  const place = c.libre(bien);
  if (quantite > place.max + 1e-9) return refus(place.raison);
  const { m, entree } = entreeMarche(s, p, c.lieu, bien);
  if (quantite > m.stock)
    return refus(`Stock local insuffisant : ${Math.floor(m.stock)} unités disponibles.`);
  const devis = devisTransaction(entree, quantite, 'achat');
  if (devis.total > societe.tresorerie)
    return refus(`Trésorerie insuffisante : il faut ${euros(devis.total)}.`);
  m.stock = devis.stockApres;
  m.prix = devis.prixApres;
  c.ajouter(bien, quantite, devis.total);
  enregistrer(
    s,
    p,
    societe,
    `Achat de ${quantite} × ${nomBien(bien)} à ${nomLieu(s, c.lieu)}`,
    -devis.total,
  );
  if (veutTracer(1, societe.id, c.mobile?.id ?? null, bien))
    tracer(
      s,
      societe.genre === 'simule' ? 'transport' : 'joueur',
      'achat',
      1,
      `Achat de ${quantite} × ${nomBien(bien)} à ${nomLieu(s, c.lieu)} pour ${euros(devis.total)}`,
      {
        acteurId: societe.id,
        vehicule: c.mobile?.id ?? null,
        bienId: bien,
        lieuId: c.lieu,
        detail: {
          quantite,
          total: devis.total,
          prixMoyen: devis.prixMoyen,
          prixApres: devis.prixApres,
          stockApres: Math.round(devis.stockApres),
          tresorerie: Math.round(societe.tresorerie),
        },
      },
    );
  return {
    ok: true,
    message: `Achat de ${quantite} × ${nomBien(bien)} : ${euros(devis.total)} (prix moyen ${euros(devis.prixMoyen)}).`,
    montant: -devis.total,
  };
}

/** Vente au marché de la ville du contenant, avec impact immédiat sur le prix. */
export function vendreDepuis(
  s: Etat,
  p: Params,
  societe: Societe,
  c: Contenant,
  bien: number,
  quantite: number | null,
): Resultat {
  if (!Number.isInteger(bien) || bien < 0 || bien >= p.biens.length) return refus('Bien inconnu.');
  if (c.societe !== societe.id) return refus('Ce stock ne vous appartient pas.');
  if (c.mobile?.expedition != null)
    return refus('Le véhicule est en route : il ne peut vendre qu’à l’arrêt dans une ville.');
  if (c.mobile !== null && c.mobile.cargaison === null) return refus('Le véhicule est vide.');
  const disponible = c.quantite(bien);
  if (disponible <= EPS)
    return refus(`Rien à vendre : ${c.nom} ne contient pas de ${nomBien(bien).toLowerCase()}.`);
  if (quantite !== null && (!(quantite > 0) || !Number.isFinite(quantite)))
    return refus('Quantité invalide.');
  if (quantite !== null && quantite > disponible + 1e-9)
    return refus(`${c.nom} ne contient que ${Math.floor(disponible * 100) / 100} unités.`);
  const q = quantite === null ? disponible : Math.min(quantite, disponible);
  const { m, entree } = entreeMarche(s, p, c.lieu, bien);
  const devis = devisTransaction(entree, q, 'vente');
  m.stock = devis.stockApres;
  m.prix = devis.prixApres;
  const partCout = c.retirer(bien, q);
  const profit = arrondiCentime(devis.total - partCout);
  if (societe.genre === 'simule') {
    s.compteurs.negoVentes++;
    if (profit < 0) {
      s.compteurs.negoVentesAPerte++;
      s.compteurs.negoPertesVentes -= profit;
    } else s.compteurs.negoGainsVentes += profit;
  }
  enregistrer(
    s,
    p,
    societe,
    `Vente de ${q} × ${nomBien(bien)} à ${nomLieu(s, c.lieu)}`,
    devis.total,
  );
  if (veutTracer(1, societe.id, c.mobile?.id ?? null, bien))
    tracer(
      s,
      societe.genre === 'simule' ? 'transport' : 'joueur',
      'vente',
      1,
      `Vente de ${q} × ${nomBien(bien)} à ${nomLieu(s, c.lieu)} : ${profit >= 0 ? 'profit' : 'perte'} ${euros(Math.abs(profit))}`,
      {
        acteurId: societe.id,
        vehicule: c.mobile?.id ?? null,
        bienId: bien,
        lieuId: c.lieu,
        gravite: profit < 0 ? 'avertissement' : 'info',
        detail: {
          quantite: q,
          total: devis.total,
          profit,
          prixMoyen: devis.prixMoyen,
          prixApres: devis.prixApres,
          stockApres: Math.round(devis.stockApres),
        },
      },
    );
  return {
    ok: true,
    message: `Vente de ${q} × ${nomBien(bien)} : ${euros(devis.total)} (${profit >= 0 ? 'profit' : 'perte'} ${euros(Math.abs(profit))}).`,
    montant: devis.total,
  };
}

/** Carburant d'un trajet : acheté au marché de la ville de départ, au prix local, avec impact sur le prix. */
export function acheterCarburant(
  s: Etat,
  p: Params,
  societe: Societe,
  lieu: number,
  quantite: number,
): Resultat {
  const q = Math.max(0.01, Math.ceil(quantite * 100) / 100);
  const { m, entree } = entreeMarche(s, p, lieu, p.carburant);
  if (q > m.stock)
    return refus(
      `Carburant insuffisant à ${nomLieu(s, lieu)} : il en faut ${q}, le stock local est de ${Math.floor(m.stock)}.`,
    );
  const devis = devisTransaction(entree, q, 'achat');
  if (devis.total > societe.tresorerie)
    return refus(`Trésorerie insuffisante pour le carburant : il faut ${euros(devis.total)}.`);
  m.stock = devis.stockApres;
  m.prix = devis.prixApres;
  s.bilan.consommeIntrants[p.carburant] = s.bilan.consommeIntrants[p.carburant] + q;
  s.compteurs.carburantVehicules += q;
  if (societe.genre === 'simule') s.compteurs.negoCarburant += devis.total;
  enregistrer(s, p, societe, `Carburant (${q} unités) à ${nomLieu(s, lieu)}`, -devis.total);
  if (veutTracer(2, societe.id, null, p.carburant))
    tracer(s, 'transport', 'carburant', 2, `Carburant : ${q} unités à ${nomLieu(s, lieu)}`, {
      acteurId: societe.id,
      bienId: p.carburant,
      lieuId: lieu,
      detail: { quantite: q, total: devis.total, prixApres: devis.prixApres },
    });
  return { ok: true, message: `Carburant : ${euros(devis.total)}.`, montant: -devis.total };
}
