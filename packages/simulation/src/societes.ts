import { arrondiCentime } from '@magnatte/shared';
import { notifier } from './evenements.js';
import { annulerExpedition } from './transport.js';
import type { Params } from './params.js';
import { tracer, veutTracer } from './trace.js';
import { TICKS_PAR_JOUR, type Etat, type Societe, type Vehicule } from './types.js';

/** Sociétés d'un compte joueur. */
export const societesDe = (s: Etat, compte: number): Societe[] =>
  s.societes.filter((x) => x.genre === 'joueur' && x.proprietaire === compte);

/** Ajoute une ligne à l'historique d'une société (taille limitée par la variable) et met à jour sa trésorerie. */
export function enregistrer(
  s: Etat,
  p: Params,
  societe: Societe,
  libelle: string,
  montant: number,
): void {
  const m = arrondiCentime(montant);
  societe.tresorerie = arrondiCentime(societe.tresorerie + m);
  noter(s, p, societe, libelle, m);
}

/** Ajoute une ligne à l'historique sans toucher à la trésorerie. */
export function noter(
  s: Etat,
  p: Params,
  societe: Societe,
  libelle: string,
  montant: number,
): void {
  societe.historique.push({ tick: s.tick, libelle, montant });
  if (societe.historique.length > p.historiqueMax)
    societe.historique.splice(0, societe.historique.length - p.historiqueMax);
}

/** Crée une société. La première d'un compte est offerte, avec le capital de départ ; les autres partent à zéro. */
export function creerSociete(s: Etat, p: Params, proprietaire: number, nom: string): Societe {
  const offerte = !s.societes.some((x) => x.proprietaire === proprietaire);
  const societe: Societe = {
    id: s.prochainIdSociete++,
    genre: 'joueur',
    proprietaire,
    personne: null,
    siege: null,
    secteur: 'commerce',
    creeTick: s.tick,
    etat: 'active',
    finTick: null,
    capital: 0,
    prelevements: 0,
    nom,
    tresorerie: 0,
    offerte,
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
    deficitDepuis: null,
    historique: [],
    patrimoineVeille: 0,
    rendement: 0,
  };
  s.societes.push(societe);
  if (offerte) enregistrer(s, p, societe, 'Capital de départ', p.capitalDepart);
  return societe;
}

/** Valeur de revente d'un véhicule : un véhicule loué ne vaut rien, un véhicule acheté se revend en partie. */
export const valeurVehicule = (v: Vehicule, p: Params): number =>
  v.acquisition === 'achat'
    ? arrondiCentime(p.vehicule[v.mode].prixAchat * p.vehicule[v.mode].revente)
    : 0;

/** Valeur comptable d'un bâtiment : une fraction de son prix de construction. */
export const valeurBatiment = (niveau: 1 | 2 | 3, p: Params): number =>
  arrondiCentime(p.batiment.cout[niveau] * p.batiment.revente);

/**
 * Valeur nette : trésorerie, véhicules à leur valeur de revente, bâtiments à leur valeur comptable, et toutes
 * les marchandises (cargaisons, entrepôts, stocks de bâtiments) au prix local de leur ville.
 */
export function valeurNette(s: Etat, p: Params, societe: Societe): number {
  const g = p.biens.length;
  const prix = (lieu: number, bien: number): number => s.marches[lieu * g + bien].prix;
  let total = societe.tresorerie;
  for (const v of s.vehicules) {
    if (v.societe !== societe.id) continue;
    total += valeurVehicule(v, p);
    if (v.cargaison !== null) total += v.cargaison.quantite * prix(v.lieu, v.cargaison.bien);
  }
  for (const e of s.entrepots) {
    if (e.societe !== societe.id) continue;
    e.quantite.forEach((q, bien) => {
      total += q * prix(e.lieu, bien);
    });
  }
  for (const b of s.batiments) {
    if (b.societe !== societe.id) continue;
    total += valeurBatiment((p.biens[b.bien] as { niveau: 1 | 2 | 3 }).niveau, p);
    total += b.sortie * prix(b.lieu, b.bien);
    b.entree.forEach((q, bien) => {
      total += q * prix(b.lieu, bien);
    });
  }
  return arrondiCentime(total);
}

/** Retire un véhicule de l'état : son trajet est annulé et sa cargaison est rachetée par le reste du monde. */
export function retirerVehicule(s: Etat, v: Vehicule): void {
  if (v.expedition !== null) annulerExpedition(s, v.expedition);
  if (v.cargaison !== null)
    s.bilan.exporte[v.cargaison.bien] = s.bilan.exporte[v.cargaison.bien] + v.cargaison.quantite;
  s.vehicules.splice(s.vehicules.indexOf(v), 1);
}

/**
 * Facture chaque jour de jeu la location (véhicule loué) ou l'entretien (véhicule acheté). Règle en cas de
 * trésorerie insuffisante : le véhicule est repris (trajet annulé, cargaison perdue), sans autre sanction.
 */
export function facturerVehicules(s: Etat, p: Params): void {
  for (const v of [...s.vehicules]) {
    if (s.tick < v.prochaineFacture) continue;
    const societe = s.societes.find((x) => x.id === v.societe);
    if (societe === undefined) continue;
    const loue = v.acquisition === 'location';
    const montant = loue ? p.vehicule[v.mode].locationJour : p.vehicule[v.mode].entretienJour;
    const nom = `véhicule n° ${v.id}`;
    // Un négociant paie toujours : c'est la faillite, pas la reprise du véhicule, qui sanctionne un déficit prolongé.
    if (societe.genre === 'simule' || societe.tresorerie >= montant) {
      if (societe.genre === 'simule') s.compteurs.negoEntretien += montant;
      enregistrer(s, p, societe, `${loue ? 'Location' : 'Entretien'} du ${nom}`, -montant);
      v.prochaineFacture += TICKS_PAR_JOUR;
    } else {
      retirerVehicule(s, v);
      if (veutTracer(1, societe.id, v.id))
        tracer(
          s,
          'joueur',
          'vehicule_repris',
          1,
          `${societe.nom} : ${nom} repris faute de trésorerie`,
          {
            acteurId: societe.id,
            vehicule: v.id,
            gravite: 'avertissement',
            detail: { montant, tresorerie: Math.round(societe.tresorerie) },
          },
        );
      noter(s, p, societe, `Trésorerie insuffisante : ${nom} repris`, 0);
      notifier(
        s,
        societe.proprietaire,
        'vehicule_repris',
        `${societe.nom} : le ${nom} a été repris faute de trésorerie.`,
      );
    }
  }
}

/** Frais récurrents des sociétés supplémentaires : prélevés chaque jour, la trésorerie peut devenir négative. */
export function facturerSocietes(s: Etat, p: Params): void {
  for (const x of s.societes) {
    if (x.genre !== 'joueur' || x.offerte || s.tick < x.prochaineFacture) continue;
    enregistrer(s, p, x, 'Frais de société', -p.societe.fraisJour);
    x.prochaineFacture += TICKS_PAR_JOUR;
  }
}

/** Vend de force tous les actifs d'une société et la remet en route avec un petit capital. */
export function liquider(s: Etat, p: Params, societe: Societe): void {
  const exporter = (bien: number, quantite: number): void => {
    s.bilan.exporte[bien] = s.bilan.exporte[bien] + quantite;
  };
  for (const v of s.vehicules.filter((x) => x.societe === societe.id)) retirerVehicule(s, v);
  for (const e of s.entrepots.filter((x) => x.societe === societe.id)) {
    e.quantite.forEach((q, bien) => exporter(bien, q));
  }
  s.entrepots = s.entrepots.filter((x) => x.societe !== societe.id);
  for (const b of s.batiments.filter((x) => x.societe === societe.id)) {
    exporter(b.bien, b.sortie);
    b.entree.forEach((q, bien) => exporter(bien, q));
  }
  s.batiments = s.batiments.filter((x) => x.societe !== societe.id);
  societe.tresorerie = arrondiCentime(p.societe.capitalFaillite);
  societe.deficitDepuis = null;
  noter(
    s,
    p,
    societe,
    `Faillite : actifs vendus de force, nouveau départ avec ${societe.tresorerie} €`,
    0,
  );
  notifier(
    s,
    societe.proprietaire,
    'faillite',
    `${societe.nom} : faillite, actifs vendus de force. Vous repartez avec ${societe.tresorerie} €.`,
  );
}

/** Faillite : une trésorerie négative au-delà de la durée fixée par la variable entraîne la liquidation. */
export function verifierFaillites(s: Etat, p: Params): void {
  for (const x of s.societes) {
    if (x.genre !== 'joueur') continue;
    if (x.tresorerie >= 0) {
      x.deficitDepuis = null;
      continue;
    }
    if (x.deficitDepuis === null) {
      x.deficitDepuis = s.tick;
      notifier(
        s,
        x.proprietaire,
        'tresorerie_basse',
        `${x.nom} : trésorerie négative. Renflouez-la avant la faillite.`,
      );
    } else if (s.tick - x.deficitDepuis >= p.societe.faillite) liquider(s, p, x);
  }
}
