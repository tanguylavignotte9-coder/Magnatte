import { BIENS, arrondiCentime, devisTransaction } from '@magnatte/shared';
import { stockCible } from './marche.js';
import type { Params } from './params.js';
import { indexTrajet, trajetsDe } from './routes.js';
import { enregistrer, retirerVehicule, valeurVehicule } from './societes.js';
import { creerExpedition } from './transport.js';
import { TICKS_PAR_JOUR, type Etat, type Societe, type Vehicule } from './types.js';
import { estVille } from './init.js';

/** Plafond technique d'un don admin (évite de sortir de la plage des nombres exacts). */
export const MONTANT_ADMIN_MAX = 1_000_000_000_000;

export type Action =
  | { type: 'louer_camion'; societe: number; lieu: number }
  | { type: 'acheter_camion'; societe: number; lieu: number }
  | { type: 'rendre_camion'; vehicule: number }
  | { type: 'revendre_camion'; vehicule: number }
  /** `bien` : indice du bien dans les données. */
  | { type: 'acheter'; vehicule: number; bien: number; quantite: number }
  | { type: 'vendre'; vehicule: number; quantite: number }
  | { type: 'deplacer'; vehicule: number; destination: number }
  | { type: 'donner_argent'; societe: number; montant: number };

/**
 * Une commande est une intention validée par le serveur, datée du tick où elle est appliquée (entre deux
 * ticks, donc avant le tick suivant : aucun temps de jeu ne s'écoule). Le moteur la revalide entièrement.
 */
export interface Commande {
  tick: number;
  /** Compte joueur qui agit. */
  compte: number;
  admin: boolean;
  action: Action;
}

export type ResultatCommande =
  | { ok: true; message: string; montant: number; vehicule?: number; arrivee?: number }
  | { ok: false; erreur: string };

const refus = (erreur: string): ResultatCommande => ({ ok: false, erreur });
const nomCamion = (v: Vehicule): string => `camion n° ${v.id}`;
const euros = (x: number): string =>
  `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x)} €`;

function societeDuCompte(s: Etat, c: Commande, id: number): Societe | string {
  const societe = s.societes.find((x) => x.id === id);
  if (societe === undefined) return 'Société introuvable.';
  if (societe.proprietaire !== c.compte) return 'Cette société ne vous appartient pas.';
  return societe;
}

function vehiculeDuCompte(
  s: Etat,
  c: Commande,
  id: number,
): { vehicule: Vehicule; societe: Societe } | string {
  const vehicule = s.vehicules.find((x) => x.id === id);
  if (vehicule === undefined) return 'Véhicule introuvable.';
  const societe = s.societes.find((x) => x.id === vehicule.societe);
  if (societe?.proprietaire !== c.compte) return 'Ce véhicule ne vous appartient pas.';
  return { vehicule, societe };
}

const nomBien = (bien: number): string => BIENS[bien].nom;
const nomLieu = (s: Etat, id: number): string => s.carte.lieux[id].nom;

function ajouterCamion(
  s: Etat,
  p: Params,
  societe: Societe,
  lieu: number,
  acquisition: 'location' | 'achat',
): ResultatCommande {
  const l = s.carte.lieux[lieu] as (typeof s.carte.lieux)[number] | undefined;
  if (l === undefined || !estVille(l))
    return refus('Un camion ne peut apparaître que dans une ville.');
  const montant = acquisition === 'location' ? p.camion.locationJour : p.camion.prixAchat;
  if (societe.tresorerie < montant)
    return refus(`Trésorerie insuffisante : il faut ${euros(montant)}.`);
  const vehicule: Vehicule = {
    id: s.prochainIdVehicule++,
    societe: societe.id,
    acquisition,
    lieu,
    cargaison: null,
    ordres: [],
    expedition: null,
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
  };
  s.vehicules.push(vehicule);
  const verbe = acquisition === 'location' ? 'Location' : 'Achat';
  enregistrer(s, p, societe, `${verbe} du ${nomCamion(vehicule)} à ${l.nom}`, -montant);
  return {
    ok: true,
    message: `${verbe} du ${nomCamion(vehicule)} à ${l.nom} : ${euros(montant)}.`,
    montant: -montant,
    vehicule: vehicule.id,
  };
}

function retirerCamion(
  s: Etat,
  p: Params,
  societe: Societe,
  v: Vehicule,
  acquisition: 'location' | 'achat',
): ResultatCommande {
  if (v.acquisition !== acquisition)
    return refus(
      acquisition === 'location'
        ? 'Ce camion vous appartient : revendez-le au lieu de le rendre.'
        : 'Ce camion est loué : rendez-le au lieu de le revendre.',
    );
  if (v.expedition !== null)
    return refus('Le camion est en route : attendez son arrivée pour le rendre ou le revendre.');
  if (v.cargaison !== null) return refus('Le camion est chargé : vendez d’abord sa cargaison.');
  const montant = acquisition === 'achat' ? valeurVehicule(v, p) : 0;
  retirerVehicule(s, v);
  const lieu = nomLieu(s, v.lieu);
  if (acquisition === 'achat') {
    enregistrer(s, p, societe, `Revente du ${nomCamion(v)} à ${lieu}`, montant);
    return { ok: true, message: `Camion revendu : ${euros(montant)}.`, montant };
  }
  societe.historique.push({ tick: s.tick, libelle: `Restitution du ${nomCamion(v)}`, montant: 0 });
  if (societe.historique.length > p.historiqueMax) societe.historique.shift();
  return { ok: true, message: 'Camion rendu.', montant: 0 };
}

function entreeMarche(s: Etat, p: Params, lieu: number, bien: number) {
  const g = p.biens.length;
  const m = s.marches[lieu * g + bien];
  return {
    m,
    entree: {
      stock: m.stock,
      prix: m.prix,
      cible: stockCible(m, p),
      prixBase: p.biens[bien].prixBase,
      sensibilite: p.sensibilitePrix,
      prixMin: p.prixMin,
      prixMax: p.prixMax,
    },
  };
}

function acheter(
  s: Etat,
  p: Params,
  societe: Societe,
  v: Vehicule,
  bien: number,
  quantite: number,
): ResultatCommande {
  if (!Number.isInteger(bien) || bien < 0 || bien >= p.biens.length) return refus('Bien inconnu.');
  if (!(quantite > 0) || !Number.isFinite(quantite)) return refus('Quantité invalide.');
  if (v.expedition !== null)
    return refus('Le camion est en route : il ne peut acheter qu’à l’arrêt dans une ville.');
  if (v.cargaison !== null && v.cargaison.bien !== bien)
    return refus(
      `Le camion est déjà chargé de « ${nomBien(v.cargaison.bien)} » : vendez-le avant de charger autre chose.`,
    );
  const params = p.biens[bien];
  const deja = v.cargaison?.quantite ?? 0;
  const libre = Math.floor(((p.capacite.route - deja * params.volume) / params.volume) * 1e6) / 1e6;
  if (quantite > libre + 1e-9)
    return refus(`Capacité du camion dépassée : ${Math.max(0, Math.floor(libre))} unités au plus.`);
  const { m, entree } = entreeMarche(s, p, v.lieu, bien);
  if (quantite > m.stock)
    return refus(`Stock local insuffisant : ${Math.floor(m.stock)} unités disponibles.`);
  const devis = devisTransaction(entree, quantite, 'achat');
  if (devis.total > societe.tresorerie)
    return refus(`Trésorerie insuffisante : il faut ${euros(devis.total)}.`);
  m.stock = devis.stockApres;
  m.prix = devis.prixApres;
  v.cargaison = {
    bien,
    quantite: deja + quantite,
    cout: arrondiCentime((v.cargaison?.cout ?? 0) + devis.total),
  };
  enregistrer(
    s,
    p,
    societe,
    `Achat de ${quantite} × ${nomBien(bien)} à ${nomLieu(s, v.lieu)}`,
    -devis.total,
  );
  return {
    ok: true,
    message: `Achat de ${quantite} × ${nomBien(bien)} : ${euros(devis.total)} (prix moyen ${euros(devis.prixMoyen)}).`,
    montant: -devis.total,
  };
}

function vendre(
  s: Etat,
  p: Params,
  societe: Societe,
  v: Vehicule,
  quantite: number,
): ResultatCommande {
  const cargaison = v.cargaison;
  if (cargaison === null) return refus('Le camion est vide.');
  if (v.expedition !== null)
    return refus('Le camion est en route : il ne peut vendre qu’à l’arrêt dans une ville.');
  if (!(quantite > 0) || !Number.isFinite(quantite)) return refus('Quantité invalide.');
  if (quantite > cargaison.quantite + 1e-9)
    return refus(`Le camion ne porte que ${cargaison.quantite} unités.`);
  const q = Math.min(quantite, cargaison.quantite);
  const { m, entree } = entreeMarche(s, p, v.lieu, cargaison.bien);
  const devis = devisTransaction(entree, q, 'vente');
  m.stock = devis.stockApres;
  m.prix = devis.prixApres;
  const partCout = arrondiCentime((cargaison.cout * q) / cargaison.quantite);
  const reste = cargaison.quantite - q;
  v.cargaison =
    reste > 1e-9
      ? { bien: cargaison.bien, quantite: reste, cout: arrondiCentime(cargaison.cout - partCout) }
      : null;
  const profit = arrondiCentime(devis.total - partCout);
  enregistrer(
    s,
    p,
    societe,
    `Vente de ${q} × ${nomBien(cargaison.bien)} à ${nomLieu(s, v.lieu)}`,
    devis.total,
  );
  return {
    ok: true,
    message: `Vente de ${q} × ${nomBien(cargaison.bien)} : ${euros(devis.total)} (${profit >= 0 ? 'profit' : 'perte'} ${euros(Math.abs(profit))}).`,
    montant: devis.total,
  };
}

function deplacer(s: Etat, p: Params, v: Vehicule, destination: number): ResultatCommande {
  if (v.expedition !== null)
    return refus('Le camion est déjà en route : il ne peut être redirigé qu’à son arrivée.');
  const n = s.carte.lieux.length;
  if (!Number.isInteger(destination) || destination < 0 || destination >= n)
    return refus('Destination inconnue.');
  if (destination === v.lieu) return refus('Le camion est déjà dans ce lieu.');
  if (trajetsDe(s.carte).trajets[indexTrajet(n, v.lieu, destination, 'route')] == null)
    return refus(
      `Aucune route ne relie ${nomLieu(s, v.lieu)} à ${nomLieu(s, destination)} : elles sont sur des masses terrestres différentes.`,
    );
  const expedition = creerExpedition(s, p, {
    proprietaire: `societe:${v.societe}`,
    origine: v.lieu,
    destination,
    bien: v.cargaison?.bien ?? -1,
    quantite: v.cargaison?.quantite ?? 0,
    mode: 'route',
    vehicules: 0,
    vehicule: v.id,
  });
  if (expedition === null) return refus('Les routes sont saturées : réessayez plus tard.');
  v.expedition = expedition.id;
  v.ordres = [{ type: 'aller', destination }];
  return {
    ok: true,
    message: `Camion n° ${v.id} en route vers ${nomLieu(s, destination)}.`,
    montant: 0,
    arrivee: expedition.arrivee,
  };
}

/** Applique une commande à l'état (modifié en place si elle réussit) et dit pourquoi elle est refusée sinon. */
export function appliquerCommande(s: Etat, p: Params, c: Commande): ResultatCommande {
  if (c.tick !== s.tick) return refus('Commande périmée : le monde a avancé, réessayez.');
  const a = c.action;
  switch (a.type) {
    case 'louer_camion':
    case 'acheter_camion': {
      const societe = societeDuCompte(s, c, a.societe);
      if (typeof societe === 'string') return refus(societe);
      return ajouterCamion(s, p, societe, a.lieu, a.type === 'louer_camion' ? 'location' : 'achat');
    }
    case 'donner_argent': {
      if (!c.admin) return refus('Action réservée aux administrateurs.');
      const societe = societeDuCompte(s, c, a.societe);
      if (typeof societe === 'string') return refus(societe);
      if (!(a.montant > 0) || a.montant > MONTANT_ADMIN_MAX) return refus('Montant invalide.');
      enregistrer(s, p, societe, 'Don de l’administrateur', a.montant);
      return {
        ok: true,
        message: `${euros(a.montant)} ajoutés à la trésorerie.`,
        montant: a.montant,
      };
    }
    default: {
      const cible = vehiculeDuCompte(s, c, a.vehicule);
      if (typeof cible === 'string') return refus(cible);
      const { vehicule, societe } = cible;
      switch (a.type) {
        case 'rendre_camion':
          return retirerCamion(s, p, societe, vehicule, 'location');
        case 'revendre_camion':
          return retirerCamion(s, p, societe, vehicule, 'achat');
        case 'acheter':
          return acheter(s, p, societe, vehicule, a.bien, a.quantite);
        case 'vendre':
          return vendre(s, p, societe, vehicule, a.quantite);
        case 'deplacer':
          return deplacer(s, p, vehicule, a.destination);
      }
    }
  }
}
