import { arrondiCentime } from '@magnatte/shared';
import { annulerExpedition } from './transport.js';
import type { Params } from './params.js';
import { TICKS_PAR_JOUR, type Etat, type Societe, type Vehicule } from './types.js';

/** Sociétés d'un compte joueur. */
export const societesDe = (s: Etat, compte: number): Societe[] =>
  s.societes.filter((x) => x.proprietaire === compte);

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
  societe.historique.push({ tick: s.tick, libelle, montant: m });
  if (societe.historique.length > p.historiqueMax)
    societe.historique.splice(0, societe.historique.length - p.historiqueMax);
}

/** Crée une société avec son capital de départ (offerte à la création du compte). */
export function creerSociete(s: Etat, p: Params, proprietaire: number, nom: string): Societe {
  const societe: Societe = {
    id: s.prochainIdSociete++,
    proprietaire,
    nom,
    tresorerie: 0,
    historique: [],
  };
  s.societes.push(societe);
  enregistrer(s, p, societe, 'Capital de départ', p.capitalDepart);
  return societe;
}

/** Valeur de revente d'un véhicule : un camion loué ne vaut rien, un camion acheté se revend en partie. */
export const valeurVehicule = (v: Vehicule, p: Params): number =>
  v.acquisition === 'achat' ? arrondiCentime(p.camion.prixAchat * p.camion.revente) : 0;

/** Valeur nette : trésorerie, véhicules à leur valeur de revente et cargaisons au prix local. */
export function valeurNette(s: Etat, p: Params, societe: Societe): number {
  const g = p.biens.length;
  let total = societe.tresorerie;
  for (const v of s.vehicules) {
    if (v.societe !== societe.id) continue;
    total += valeurVehicule(v, p);
    if (v.cargaison !== null)
      total += v.cargaison.quantite * s.marches[v.lieu * g + v.cargaison.bien].prix;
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
 * Facture chaque jour de jeu la location (camion loué) ou l'entretien (camion acheté). Règle en cas de
 * trésorerie insuffisante : le véhicule est repris (trajet annulé, cargaison perdue), sans autre sanction.
 */
export function facturerVehicules(s: Etat, p: Params): void {
  for (const v of [...s.vehicules]) {
    if (s.tick < v.prochaineFacture) continue;
    const societe = s.societes.find((x) => x.id === v.societe);
    if (societe === undefined) continue;
    const loue = v.acquisition === 'location';
    const montant = loue ? p.camion.locationJour : p.camion.entretienJour;
    const nom = `camion n° ${v.id}`;
    if (societe.tresorerie >= montant) {
      enregistrer(s, p, societe, `${loue ? 'Location' : 'Entretien'} du ${nom}`, -montant);
      v.prochaineFacture += TICKS_PAR_JOUR;
    } else {
      retirerVehicule(s, v);
      societe.historique.push({
        tick: s.tick,
        libelle: `Trésorerie insuffisante : ${nom} repris`,
        montant: 0,
      });
      if (societe.historique.length > p.historiqueMax) societe.historique.shift();
    }
  }
}
