import { arrondiCentime } from '@magnatte/shared';
import { construireBatiment, demolirBatiment, louerEntrepot, rendreEntrepot } from './actifs.js';
import { estVille } from './init.js';
import { avancerOrdres, positionFile } from './ordres.js';
import type { Params } from './params.js';
import { creerSociete, enregistrer, noter, retirerVehicule, valeurVehicule } from './societes.js';
import {
  acheterVers,
  contenant,
  euros,
  nomLieu,
  refus,
  transferer,
  vendreDepuis,
  type Emplacement,
  type Resultat,
} from './stocks.js';
import {
  TICKS_PAR_JOUR,
  type Etat,
  type Mode,
  type Ordre,
  type Societe,
  type Vehicule,
} from './types.js';

/** Plafond technique d'un don admin (évite de sortir de la plage des nombres exacts). */
export const MONTANT_ADMIN_MAX = 1_000_000_000_000;
/** Longueur maximale du nom d'une société. */
export const NOM_SOCIETE_MAX = 40;

export type { Emplacement, Resultat as ResultatCommande };

export type Action =
  | { type: 'louer_vehicule'; societe: number; lieu: number; mode: Mode }
  | { type: 'acheter_vehicule'; societe: number; lieu: number; mode: Mode }
  | { type: 'rendre_vehicule'; vehicule: number }
  | { type: 'revendre_vehicule'; vehicule: number }
  /** Achat au marché de la ville du stock : véhicule, entrepôt ou entrée d'un bâtiment. `bien` : indice du bien. */
  | { type: 'acheter'; cible: Emplacement; bien: number; quantite: number }
  /** Vente au marché : cargaison d'un véhicule, stock d'un entrepôt ou sortie d'un bâtiment (`null` : tout). */
  | { type: 'vendre'; source: Emplacement; bien: number; quantite: number | null }
  | {
      type: 'transferer';
      de: Emplacement;
      vers: Emplacement;
      bien: number;
      quantite: number | null;
    }
  | { type: 'deplacer'; vehicule: number; destination: number }
  | { type: 'definir_ordres'; vehicule: number; ordres: Ordre[]; boucle: boolean }
  | { type: 'lancer_ordres'; vehicule: number }
  | { type: 'arreter_ordres'; vehicule: number }
  | { type: 'louer_entrepot'; societe: number; lieu: number }
  | { type: 'rendre_entrepot'; entrepot: number }
  | { type: 'construire_batiment'; societe: number; lieu: number; bien: number }
  | { type: 'demolir_batiment'; batiment: number }
  /** Première société d'un compte (ouverte par le serveur à la création du compte, jamais par un client). */
  | { type: 'offrir_societe'; nom: string }
  | { type: 'creer_societe'; nom: string; payeur: number }
  | { type: 'virer_argent'; de: number; vers: number; montant: number }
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

const NOMS_VEHICULES: Record<Mode, string> = { route: 'camion', mer: 'cargo', air: 'avion-cargo' };
const nomVehicule = (v: Vehicule): string => `${NOMS_VEHICULES[v.mode]} n° ${v.id}`;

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

/** Société propriétaire d'un emplacement de stock, si elle appartient bien au compte. */
function societeDeEmplacement(s: Etat, c: Commande, e: Emplacement): Societe | string {
  const id =
    e.type === 'vehicule'
      ? s.vehicules.find((x) => x.id === e.id)?.societe
      : e.type === 'entrepot'
        ? s.entrepots.find((x) => x.id === e.id)?.societe
        : s.batiments.find((x) => x.id === e.id)?.societe;
  if (id === undefined) return 'Stock introuvable.';
  return societeDuCompte(s, c, id);
}

const emplacementValide = (e: unknown): e is Emplacement =>
  typeof e === 'object' &&
  e !== null &&
  ['vehicule', 'entrepot', 'batiment'].includes((e as Emplacement).type) &&
  Number.isInteger((e as Emplacement).id);

function ajouterVehicule(
  s: Etat,
  p: Params,
  societe: Societe,
  lieu: number,
  mode: Mode,
  acquisition: 'location' | 'achat',
): Resultat {
  const l = s.carte.lieux[lieu] as (typeof s.carte.lieux)[number] | undefined;
  if (l === undefined || !estVille(l))
    return refus('Un véhicule ne peut apparaître que dans une ville.');
  if (mode === 'mer' && !l.port)
    return refus(`${l.nom} n’a pas de port : un cargo y est impossible.`);
  if (mode === 'air' && !l.aeroport)
    return refus(`${l.nom} n’a pas d’aéroport : un avion-cargo y est impossible.`);
  const tarif = p.vehicule[mode];
  const montant = acquisition === 'location' ? tarif.locationJour : tarif.prixAchat;
  if (societe.tresorerie < montant)
    return refus(`Trésorerie insuffisante : il faut ${euros(montant)}.`);
  const vehicule: Vehicule = {
    id: s.prochainIdVehicule++,
    societe: societe.id,
    mode,
    acquisition,
    lieu,
    cargaison: null,
    ordres: [],
    boucle: false,
    curseur: 0,
    statut: 'arret',
    message: '',
    attenteDepuis: null,
    expedition: null,
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
  };
  s.vehicules.push(vehicule);
  const verbe = acquisition === 'location' ? 'Location' : 'Achat';
  enregistrer(s, p, societe, `${verbe} du ${nomVehicule(vehicule)} à ${l.nom}`, -montant);
  return {
    ok: true,
    message: `${verbe} du ${nomVehicule(vehicule)} à ${l.nom} : ${euros(montant)}.`,
    montant: -montant,
    vehicule: vehicule.id,
  };
}

function retirerUnVehicule(
  s: Etat,
  p: Params,
  societe: Societe,
  v: Vehicule,
  acquisition: 'location' | 'achat',
): Resultat {
  if (v.acquisition !== acquisition)
    return refus(
      acquisition === 'location'
        ? 'Ce véhicule vous appartient : revendez-le au lieu de le rendre.'
        : 'Ce véhicule est loué : rendez-le au lieu de le revendre.',
    );
  if (v.expedition !== null)
    return refus('Le véhicule est en route : attendez son arrivée pour le rendre ou le revendre.');
  if (v.cargaison !== null) return refus('Le véhicule est chargé : vendez d’abord sa cargaison.');
  const montant = acquisition === 'achat' ? valeurVehicule(v, p) : 0;
  const nom = nomVehicule(v);
  retirerVehicule(s, v);
  if (acquisition === 'achat') {
    enregistrer(s, p, societe, `Revente du ${nom} à ${nomLieu(s, v.lieu)}`, montant);
    return { ok: true, message: `Véhicule revendu : ${euros(montant)}.`, montant };
  }
  noter(s, p, societe, `Restitution du ${nom}`, 0);
  return { ok: true, message: 'Véhicule rendu.', montant: 0 };
}

/** Valide une liste d'ordres : types, indices et longueur. Renvoie le motif du refus, sinon `null`. */
function verifierOrdres(s: Etat, p: Params, ordres: Ordre[]): string | null {
  if (!Array.isArray(ordres) || ordres.length > p.ordresMax)
    return `Une liste compte au plus ${p.ordresMax} ordres.`;
  const lieux = s.carte.lieux.length;
  for (const [i, o] of ordres.entries()) {
    const n = `Ordre ${i + 1}`;
    switch (o.type) {
      case 'aller':
        if (!Number.isInteger(o.destination) || o.destination < 0 || o.destination >= lieux)
          return `${n} : destination inconnue.`;
        break;
      case 'acheter':
        if (!Number.isInteger(o.bien) || o.bien < 0 || o.bien >= p.biens.length)
          return `${n} : bien inconnu.`;
        if (!(o.quantite > 0) || !Number.isFinite(o.quantite)) return `${n} : quantité invalide.`;
        break;
      case 'vendre':
        if (o.quantite !== null && !(o.quantite > 0)) return `${n} : quantité invalide.`;
        break;
      case 'charger':
        if (
          !Number.isInteger(o.entrepot) ||
          !Number.isInteger(o.bien) ||
          o.bien < 0 ||
          o.bien >= p.biens.length
        )
          return `${n} : entrepôt ou bien inconnu.`;
        if (!(o.quantite > 0)) return `${n} : quantité invalide.`;
        break;
      case 'decharger':
        if (!Number.isInteger(o.entrepot)) return `${n} : entrepôt inconnu.`;
        if (o.quantite !== null && !(o.quantite > 0)) return `${n} : quantité invalide.`;
        break;
      default:
        return `${n} : type d’ordre inconnu.`;
    }
  }
  return null;
}

/** Message de situation d'un véhicule juste après le départ de sa liste. */
function situation(s: Etat, v: Vehicule): Resultat {
  const nom = nomVehicule(v);
  if (v.statut === 'bloque') return refus(v.message);
  if (v.expedition !== null) {
    const e = s.expeditions.find((x) => x.id === v.expedition);
    return e === undefined
      ? { ok: true, message: `${nom} en route.`, montant: 0 }
      : { ok: true, message: `${nom} en route.`, montant: 0, arrivee: e.arrivee };
  }
  if (v.attenteDepuis !== null)
    return {
      ok: true,
      message: `${nom} en file de chargement à ${nomLieu(s, v.lieu)} (position ${positionFile(s, v) ?? 1}) : départ dès qu’il y a de la place.`,
      montant: 0,
    };
  return { ok: true, message: `${nom} : ${v.message}`, montant: 0 };
}

function lancer(s: Etat, p: Params, v: Vehicule): Resultat {
  if (v.expedition !== null || v.attenteDepuis !== null)
    return refus('Le véhicule est déjà en route ou en file de chargement.');
  if (v.ordres.length === 0) return refus('Aucun ordre à exécuter.');
  v.statut = 'ordres';
  v.curseur = 0;
  v.message = '';
  avancerOrdres(s, p, v);
  return situation(s, v);
}

function deplacer(s: Etat, p: Params, v: Vehicule, destination: number): Resultat {
  if (v.expedition !== null || v.attenteDepuis !== null)
    return refus('Le véhicule est déjà en route : il ne peut être redirigé qu’à son arrivée.');
  const n = s.carte.lieux.length;
  if (!Number.isInteger(destination) || destination < 0 || destination >= n)
    return refus('Destination inconnue.');
  if (destination === v.lieu) return refus('Le véhicule est déjà dans ce lieu.');
  v.ordres = [{ type: 'aller', destination }];
  v.boucle = false;
  const r = lancer(s, p, v);
  if (!r.ok) {
    v.ordres = [];
    v.statut = 'arret';
    v.message = '';
  }
  return r;
}

/** Applique une commande à l'état (modifié en place si elle réussit) et dit pourquoi elle est refusée sinon. */
export function appliquerCommande(s: Etat, p: Params, c: Commande): Resultat {
  if (c.tick !== s.tick) return refus('Commande périmée : le monde a avancé, réessayez.');
  const a = c.action;
  switch (a.type) {
    case 'louer_vehicule':
    case 'acheter_vehicule': {
      const societe = societeDuCompte(s, c, a.societe);
      if (typeof societe === 'string') return refus(societe);
      if (!['route', 'mer', 'air'].includes(a.mode)) return refus('Mode de transport inconnu.');
      return ajouterVehicule(
        s,
        p,
        societe,
        a.lieu,
        a.mode,
        a.type === 'louer_vehicule' ? 'location' : 'achat',
      );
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
    case 'louer_entrepot':
    case 'construire_batiment': {
      const societe = societeDuCompte(s, c, a.societe);
      if (typeof societe === 'string') return refus(societe);
      return a.type === 'louer_entrepot'
        ? louerEntrepot(s, p, societe, a.lieu)
        : construireBatiment(s, p, societe, a.lieu, a.bien);
    }
    case 'rendre_entrepot':
    case 'demolir_batiment': {
      const id = a.type === 'rendre_entrepot' ? a.entrepot : a.batiment;
      const societe = societeDeEmplacement(s, c, {
        type: a.type === 'rendre_entrepot' ? 'entrepot' : 'batiment',
        id,
      });
      if (typeof societe === 'string') return refus(societe);
      return a.type === 'rendre_entrepot'
        ? rendreEntrepot(s, p, societe, id)
        : demolirBatiment(s, p, societe, id);
    }
    case 'offrir_societe': {
      if (s.societes.some((x) => x.proprietaire === c.compte))
        return refus('Ce compte a déjà une société.');
      const offerte = creerSociete(s, p, c.compte, a.nom);
      return { ok: true, message: `Société « ${offerte.nom} » offerte.`, montant: p.capitalDepart };
    }
    case 'creer_societe': {
      const payeur = societeDuCompte(s, c, a.payeur);
      if (typeof payeur === 'string') return refus(payeur);
      const nom = typeof a.nom === 'string' ? a.nom.trim() : '';
      if (nom.length < 2 || nom.length > NOM_SOCIETE_MAX)
        return refus(`Le nom d’une société compte de 2 à ${NOM_SOCIETE_MAX} caractères.`);
      if (
        s.societes.some(
          (x) => x.proprietaire === c.compte && x.nom.toLowerCase() === nom.toLowerCase(),
        )
      )
        return refus('Vous avez déjà une société de ce nom.');
      const cout = p.societe.creationCout;
      if (payeur.tresorerie < cout)
        return refus(
          `Trésorerie insuffisante : la création coûte ${euros(cout)}, à payer par ${payeur.nom}.`,
        );
      enregistrer(s, p, payeur, `Création de la société « ${nom} »`, -cout);
      const nouvelle = creerSociete(s, p, c.compte, nom);
      return {
        ok: true,
        message: `Société « ${nom} » créée : ${euros(cout)}.`,
        montant: -cout,
        vehicule: nouvelle.id,
      };
    }
    case 'virer_argent': {
      const de = societeDuCompte(s, c, a.de);
      const vers = societeDuCompte(s, c, a.vers);
      if (typeof de === 'string') return refus(de);
      if (typeof vers === 'string') return refus(vers);
      if (de.id === vers.id) return refus('Choisissez deux sociétés différentes.');
      const montant = arrondiCentime(a.montant);
      if (!(montant > 0) || !Number.isFinite(montant)) return refus('Montant invalide.');
      if (de.tresorerie < montant) return refus(`Trésorerie insuffisante dans ${de.nom}.`);
      enregistrer(s, p, de, `Virement vers « ${vers.nom} »`, -montant);
      enregistrer(s, p, vers, `Virement de « ${de.nom} »`, montant);
      return {
        ok: true,
        message: `${euros(montant)} virés de ${de.nom} vers ${vers.nom}.`,
        montant: 0,
      };
    }
    case 'acheter':
    case 'vendre':
    case 'transferer': {
      const emplacements =
        a.type === 'acheter' ? [a.cible] : a.type === 'vendre' ? [a.source] : [a.de, a.vers];
      if (!emplacements.every(emplacementValide)) return refus('Emplacement de stock invalide.');
      const societes = emplacements.map((e) => societeDeEmplacement(s, c, e));
      for (const x of societes) if (typeof x === 'string') return refus(x);
      const societe = societes[0] as Societe;
      if (a.type === 'acheter') {
        const cible = contenant(s, p, a.cible, 'destination');
        return typeof cible === 'string'
          ? refus(cible)
          : acheterVers(s, p, societe, cible, a.bien, a.quantite);
      }
      if (a.type === 'vendre') {
        const source = contenant(s, p, a.source, 'source');
        return typeof source === 'string'
          ? refus(source)
          : vendreDepuis(s, p, societe, source, a.bien, a.quantite);
      }
      const de = contenant(s, p, a.de, 'source');
      const vers = contenant(s, p, a.vers, 'destination');
      if (typeof de === 'string') return refus(de);
      if (typeof vers === 'string') return refus(vers);
      return transferer(s, p, societe, de, vers, a.bien, a.quantite);
    }
    default: {
      const cible = vehiculeDuCompte(s, c, a.vehicule);
      if (typeof cible === 'string') return refus(cible);
      const { vehicule, societe } = cible;
      switch (a.type) {
        case 'rendre_vehicule':
          return retirerUnVehicule(s, p, societe, vehicule, 'location');
        case 'revendre_vehicule':
          return retirerUnVehicule(s, p, societe, vehicule, 'achat');
        case 'deplacer':
          return deplacer(s, p, vehicule, a.destination);
        case 'definir_ordres': {
          if (vehicule.expedition !== null || vehicule.attenteDepuis !== null)
            return refus(
              'Les ordres ne se modifient qu’à l’arrêt ou à la fin de l’ordre en cours : attendez l’arrivée.',
            );
          const motif = verifierOrdres(s, p, a.ordres);
          if (motif !== null) return refus(motif);
          vehicule.ordres = a.ordres;
          vehicule.boucle = a.boucle;
          vehicule.curseur = 0;
          vehicule.statut = 'arret';
          vehicule.message = '';
          return { ok: true, message: `${a.ordres.length} ordre(s) enregistré(s).`, montant: 0 };
        }
        case 'lancer_ordres':
          return lancer(s, p, vehicule);
        case 'arreter_ordres':
          vehicule.statut = 'arret';
          vehicule.attenteDepuis = null;
          vehicule.message = 'ordres arrêtés.';
          return {
            ok: true,
            message:
              vehicule.expedition === null
                ? 'Ordres arrêtés.'
                : 'Ordres arrêtés : le véhicule finit son trajet.',
            montant: 0,
          };
      }
    }
  }
}
