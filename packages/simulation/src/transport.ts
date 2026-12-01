import { notifier } from './evenements.js';
import type { Params } from './params.js';
import { coutsTrajets, dureesTroncons, indexTrajet, trajetsDe } from './routes.js';
import { tracer, veutTracer } from './trace.js';
import { AUCUNE_ARRIVEE, type Etat, type Expedition, type Mode } from './types.js';

export interface DemandeExpedition {
  proprietaire: string;
  origine: number;
  destination: number;
  bien: number;
  quantite: number;
  mode: Mode;
  /** Nombre de véhicules mobilisés (fractionnaire : les véhicules des transporteurs sont mutualisés). */
  vehicules: number;
  /**
   * Véhicule d'un joueur qui porte la cargaison : elle est déjà à bord, le marché d'origine n'est pas
   * touché et la livraison met à jour le véhicule au lieu du marché de destination. `bien` vaut −1 et
   * `quantite` 0 pour un véhicule à vide.
   */
  vehicule?: number;
}

/**
 * Lance une expédition : retire la cargaison du marché d'origine et la fait voyager sur le graphe.
 * Utilisée par les négociants, et réutilisable par les véhicules des joueurs.
 * Retourne `null` si le trajet n'existe pas ou si une liaison est saturée.
 */
export function creerExpedition(s: Etat, p: Params, d: DemandeExpedition): Expedition | null {
  const g = p.biens.length;
  const n = s.carte.lieux.length;
  const marcheOrigine = s.marches[d.origine * g + Math.max(0, d.bien)];
  const joueur = d.vehicule !== undefined;
  const quantite = joueur ? d.quantite : Math.min(d.quantite, marcheOrigine.stock);
  const trajet = trajetsDe(s.carte).trajets[indexTrajet(n, d.origine, d.destination, d.mode)];
  if (trajet === null || trajet === undefined || (!joueur && quantite <= 0)) return null;
  const charge = d.bien < 0 ? 0 : quantite * p.biens[d.bien].volume;
  for (const id of trajet.liaisons) {
    const liaison = s.carte.liaisons[id];
    if (s.chargeLiaisons[id] + charge > p.capaciteLiaison[liaison.mode] * liaison.facteurCapacite) {
      s.compteurs.refusLiaison++;
      return null;
    }
  }
  const durees = dureesTroncons(trajet, p);
  const ticks = [s.tick];
  for (const duree of durees) ticks.push(ticks[ticks.length - 1] + duree);
  const arrivee = ticks[ticks.length - 1];
  const cout =
    p.fraisFixes +
    charge * coutsTrajets(s.carte, p).cout[indexTrajet(n, d.origine, d.destination, d.mode)];
  const expedition: Expedition = {
    id: s.prochainIdExpedition++,
    proprietaire: d.proprietaire,
    bien: d.bien,
    quantite,
    mode: d.mode,
    vehicules: d.vehicules,
    chemin: trajet.chemin,
    liaisons: trajet.liaisons,
    ticks,
    arrivee,
    charge,
    cout,
    vehicule: d.vehicule ?? null,
  };
  if (!joueur) marcheOrigine.stock -= quantite;
  for (const id of trajet.liaisons) s.chargeLiaisons[id] = s.chargeLiaisons[id] + charge;
  s.expeditions.push(expedition);
  s.prochaineArrivee = Math.min(s.prochaineArrivee, arrivee);
  s.compteurs.expeditionsCreees++;
  return expedition;
}

/** Un véhicule de joueur arrive : il est à destination et son ordre est accompli. */
function arriveeVehicule(s: Etat, id: number, destination: number): void {
  const vehicule = s.vehicules.find((v) => v.id === id);
  if (vehicule === undefined) return;
  vehicule.lieu = destination;
  vehicule.expedition = null;
  const societe = s.societes.find((x) => x.id === vehicule.societe);
  if (vehicule.statut === 'ordres') vehicule.curseur++;
  if (veutTracer(1, vehicule.societe, vehicule.id, vehicule.cargaison?.bien ?? null))
    tracer(
      s,
      societe?.genre === 'simule' ? 'transport' : 'joueur',
      'arrivee',
      1,
      `Véhicule n° ${vehicule.id} arrivé à ${s.carte.lieux[destination]?.nom ?? '?'}`,
      {
        acteurId: vehicule.societe,
        vehicule: vehicule.id,
        lieuId: destination,
        bienId: vehicule.cargaison?.bien ?? null,
        detail: {
          mode: vehicule.mode,
          cargaison: vehicule.cargaison === null ? null : Math.round(vehicule.cargaison.quantite),
        },
      },
    );
  if (societe !== undefined)
    notifier(
      s,
      societe.proprietaire,
      'vehicule_arrive',
      `${societe.nom} : le véhicule n° ${vehicule.id} est arrivé à ${s.carte.lieux[destination]?.nom ?? '?'}.`,
    );
}

/** Annule une expédition en cours (véhicule rendu ou repris) : la charge des liaisons est libérée. */
export function annulerExpedition(s: Etat, id: number): void {
  const index = s.expeditions.findIndex((e) => e.id === id);
  if (index < 0) return;
  const e = s.expeditions[index];
  for (const l of e.liaisons) s.chargeLiaisons[l] = Math.max(0, s.chargeLiaisons[l] - e.charge);
  s.expeditions.splice(index, 1);
}

/** Livre les expéditions arrivées : la cargaison rejoint le stock du marché de destination. */
export function livrerExpeditions(s: Etat, p: Params): void {
  if (s.tick < s.prochaineArrivee) return;
  const g = p.biens.length;
  let prochaine = AUCUNE_ARRIVEE;
  let ecrit = 0;
  for (const e of s.expeditions) {
    if (e.arrivee > s.tick) {
      s.expeditions[ecrit++] = e;
      prochaine = Math.min(prochaine, e.arrivee);
      continue;
    }
    const destination = e.chemin[e.chemin.length - 1];
    if (e.vehicule === null) s.marches[destination * g + e.bien].stock += e.quantite;
    else arriveeVehicule(s, e.vehicule, destination);
    for (const id of e.liaisons)
      s.chargeLiaisons[id] = Math.max(0, s.chargeLiaisons[id] - e.charge);
  }
  s.expeditions.length = ecrit;
  s.prochaineArrivee = prochaine;
}
