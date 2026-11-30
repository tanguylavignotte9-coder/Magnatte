import { notifier } from './evenements.js';
import { stockCible } from './marche.js';
import type { Params } from './params.js';
import { coutsTrajets, dureesTroncons, indexTrajet, trajetsDe } from './routes.js';
import { AUCUNE_ARRIVEE, MODES, type Etat, type Expedition, type Mode } from './types.js';

export const PROPRIETAIRE_PNJ = 'pnj';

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
 * Utilisée par les transporteurs PNJ, et réutilisable par les véhicules des joueurs.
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
  if (d.proprietaire === PROPRIETAIRE_PNJ) s.flotteEnRoute[d.mode] += d.vehicules;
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
    if (e.proprietaire === PROPRIETAIRE_PNJ) s.flotteEnRoute[e.mode] -= e.vehicules;
    for (const id of e.liaisons)
      s.chargeLiaisons[id] = Math.max(0, s.chargeLiaisons[id] - e.charge);
  }
  s.expeditions.length = ecrit;
  s.prochaineArrivee = prochaine;
}

/**
 * Transporteurs PNJ : pour chaque bien, les marchés en déficit sont approvisionnés depuis le marché
 * d'origine le moins cher (transport compris), si l'écart de prix dépasse la marge minimale.
 * Une expédition ne comble qu'une part du déficit, avec délai de trajet : il reste des écarts à exploiter.
 */
export function affecterTransporteurs(s: Etat, p: Params): void {
  const g = p.biens.length;
  const lieux = s.carte.lieux.length;
  const couts = coutsTrajets(s.carte, p);
  const enRoute = new Float64Array(lieux * g);
  for (const e of s.expeditions) {
    if (e.vehicule === null) enRoute[e.chemin[e.chemin.length - 1] * g + e.bien] += e.quantite;
  }
  const surplus = new Float64Array(lieux);
  const deficit = new Float64Array(lieux);
  const couverture = new Float64Array(lieux);

  for (let b = 0; b < g; b++) {
    const bien = p.biens[b];
    const destinations: number[] = [];
    for (let l = 0; l < lieux; l++) {
      const m = s.marches[l * g + b];
      const cible = stockCible(m, p);
      surplus[l] = m.stock - p.reserveOrigine * cible;
      deficit[l] = cible - m.stock - enRoute[l * g + b];
      couverture[l] = (m.stock + enRoute[l * g + b]) / cible;
      if (deficit[l] > 0.05 * cible) destinations.push(l);
    }
    destinations.sort((a, c) => couverture[a] - couverture[c]);

    for (const d of destinations) {
      const prixD = s.marches[d * g + b].prix;
      let origine = -1;
      let mode: Mode = 'route';
      let meilleur = Infinity;
      for (let o = 0; o < lieux; o++) {
        if (o === d || surplus[o] <= 0) continue;
        const prixO = s.marches[o * g + b].prix;
        for (const m of MODES) {
          const idx = indexTrajet(lieux, o, d, m);
          const temps = couts.temps[idx];
          if (Number.isNaN(temps)) continue;
          const rendu =
            prixO + bien.volume * couts.cout[idx] + p.valeurTemps * prixO * (temps / 1440);
          if (rendu < meilleur) {
            meilleur = rendu;
            origine = o;
            mode = m;
          }
        }
      }
      if (origine < 0 || prixD < meilleur * (1 + p.margeMin)) continue;

      let quantite = Math.min(deficit[d] * p.partComblee, surplus[origine]);
      const capaciteVehicule = p.capacite[mode];
      // Véhicules mutualisés : une expédition occupe la fraction de véhicule correspondant à sa charge.
      let vehicules = (quantite * bien.volume) / capaciteVehicule;
      const disponibles = p.flotte[mode] - s.flotteEnRoute[mode];
      if (disponibles <= 1e-9) {
        s.compteurs.refusFlotte++;
        continue;
      }
      if (vehicules > disponibles) {
        vehicules = disponibles;
        quantite = Math.min(quantite, (vehicules * capaciteVehicule) / bien.volume);
      }
      if (quantite * bien.volume < p.lotMin) continue;
      const expedition = creerExpedition(s, p, {
        proprietaire: PROPRIETAIRE_PNJ,
        origine,
        destination: d,
        bien: b,
        quantite,
        mode,
        vehicules,
      });
      if (expedition !== null) surplus[origine] = surplus[origine] - expedition.quantite;
    }
  }
}
