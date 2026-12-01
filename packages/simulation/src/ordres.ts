import { notifier } from './evenements.js';
import type { Params } from './params.js';
import { indexTrajet, trajetsDe, type Trajet } from './routes.js';
import {
  acheterCarburant,
  acheterVers,
  contenant,
  nomLieu,
  transferer,
  vendreDepuis,
} from './stocks.js';
import { annulerExpedition, creerExpedition } from './transport.js';
import {
  TICKS_PAR_JOUR,
  type Etat,
  type Mode,
  type Ordre,
  type Societe,
  type Vehicule,
} from './types.js';

const LIBELLES_MODES = { route: 'routière', mer: 'maritime', air: 'aérienne' } as const;

/** Trajet direct d'un mode : route pour un camion, liaison maritime ou aérienne directe pour un cargo ou un avion. */
export function trajetMode(s: Etat, mode: Mode, de: number, vers: number): Trajet | null {
  const n = s.carte.lieux.length;
  const trajet = trajetsDe(s.carte).trajets[indexTrajet(n, de, vers, mode)];
  if (trajet === null || trajet === undefined) return null;
  return trajet.troncons.every((t) => t.mode === mode) ? trajet : null;
}

/** Trajet direct d'un véhicule (voir `trajetMode`). */
export const trajetDirect = (s: Etat, v: Vehicule, de: number, vers: number): Trajet | null =>
  trajetMode(s, v.mode, de, vers);

export const kmTrajet = (t: Trajet): number => t.troncons.reduce((x, y) => x + y.km, 0);

/** Quota de chargement du jour pour un port ou un aéroport (mis à zéro à chaque nouveau jour). */
function quota(s: Etat, v: Vehicule): { volume: number } {
  const jour = Math.floor(s.tick / TICKS_PAR_JOUR);
  let q = s.chargements.find((x) => x.lieu === v.lieu && x.mode === v.mode);
  if (q === undefined) {
    q = { lieu: v.lieu, mode: v.mode, jour, volume: 0 };
    s.chargements.push(q);
  }
  if (q.jour !== jour) {
    q.jour = jour;
    q.volume = 0;
  }
  return q;
}

/** Position dans la file de chargement du lieu du véhicule (1 = prochain), `null` s'il n'attend pas. */
export function positionFile(s: Etat, v: Vehicule): number | null {
  if (v.attenteDepuis === null) return null;
  return (
    1 +
    s.vehicules.filter(
      (x) =>
        x.id !== v.id &&
        x.attenteDepuis !== null &&
        x.lieu === v.lieu &&
        x.mode === v.mode &&
        (x.attenteDepuis < (v.attenteDepuis as number) ||
          (x.attenteDepuis === v.attenteDepuis && x.id < v.id)),
    ).length
  );
}

type Issue = { etat: 'fait' | 'parti' | 'attente' } | { etat: 'bloque'; raison: string };

/** Départ d'un véhicule vers une destination : file de chargement, carburant, puis expédition. */
function partir(s: Etat, p: Params, v: Vehicule, societe: Societe, destination: number): Issue {
  if (destination === v.lieu) return { etat: 'fait' };
  const trajet = trajetDirect(s, v, v.lieu, destination);
  if (trajet === null)
    return {
      etat: 'bloque',
      raison:
        v.mode === 'route'
          ? `Aucune route ne relie ${nomLieu(s, v.lieu)} à ${nomLieu(s, destination)} : elles sont sur des masses terrestres différentes.`
          : `Aucune liaison ${LIBELLES_MODES[v.mode]} directe entre ${nomLieu(s, v.lieu)} et ${nomLieu(s, destination)} : ce véhicule ne circule qu’entre ${v.mode === 'mer' ? 'ports' : 'aéroports'}.`,
    };
  const charge =
    v.cargaison === null
      ? 0
      : v.cargaison.quantite * (p.biens[v.cargaison.bien] as { volume: number }).volume;
  const q = v.mode === 'route' || charge === 0 ? null : quota(s, v);
  if (q !== null && q.volume > 0 && q.volume + charge > p.chargementJour[v.mode]) {
    v.attenteDepuis ??= s.tick;
    return { etat: 'attente' };
  }
  const expedition = creerExpedition(s, p, {
    proprietaire: `societe:${v.societe}`,
    origine: v.lieu,
    destination,
    bien: v.cargaison?.bien ?? -1,
    quantite: v.cargaison?.quantite ?? 0,
    mode: v.mode,
    vehicules: 0,
    vehicule: v.id,
  });
  if (expedition === null)
    return { etat: 'bloque', raison: 'Les liaisons sont saturées : réessayez plus tard.' };
  const carburant = acheterCarburant(
    s,
    p,
    societe,
    v.lieu,
    p.consoCarburant[v.mode] * kmTrajet(trajet),
  );
  if (!carburant.ok) {
    annulerExpedition(s, expedition.id);
    return { etat: 'bloque', raison: carburant.erreur };
  }
  if (q !== null) q.volume += charge;
  v.attenteDepuis = null;
  v.expedition = expedition.id;
  return { etat: 'parti' };
}

function executer(s: Etat, p: Params, v: Vehicule, societe: Societe, o: Ordre): Issue {
  const echec = (erreur: string): Issue => ({ etat: 'bloque', raison: erreur });
  const lieu = v.lieu;
  switch (o.type) {
    case 'aller':
      return partir(s, p, v, societe, o.destination);
    case 'acheter': {
      const c = contenant(s, p, { type: 'vehicule', id: v.id }, 'destination');
      if (typeof c === 'string') return echec(c);
      const r = acheterVers(s, p, societe, c, o.bien, o.quantite);
      return r.ok ? { etat: 'fait' } : echec(r.erreur);
    }
    case 'vendre': {
      if (v.cargaison === null) return echec('Le véhicule est vide : rien à vendre.');
      const c = contenant(s, p, { type: 'vehicule', id: v.id }, 'source');
      if (typeof c === 'string') return echec(c);
      const r = vendreDepuis(s, p, societe, c, v.cargaison.bien, o.quantite);
      return r.ok ? { etat: 'fait' } : echec(r.erreur);
    }
    case 'charger':
    case 'decharger': {
      const entrepot = contenant(
        s,
        p,
        { type: 'entrepot', id: o.entrepot },
        o.type === 'charger' ? 'source' : 'destination',
      );
      const vehicule = contenant(
        s,
        p,
        { type: 'vehicule', id: v.id },
        o.type === 'charger' ? 'destination' : 'source',
      );
      if (typeof entrepot === 'string') return echec(entrepot);
      if (typeof vehicule === 'string') return echec(vehicule);
      if (entrepot.lieu !== lieu) return echec(`L’entrepôt n’est pas à ${nomLieu(s, lieu)}.`);
      const bien = o.type === 'charger' ? o.bien : v.cargaison?.bien;
      if (bien === undefined) return echec('Le véhicule est vide : rien à décharger.');
      const r =
        o.type === 'charger'
          ? transferer(s, p, societe, entrepot, vehicule, bien, o.quantite)
          : transferer(s, p, societe, vehicule, entrepot, bien, o.quantite);
      return r.ok ? { etat: 'fait' } : echec(r.erreur);
    }
  }
}

/** Arrête la liste : fin normale ou blocage avec message. */
function terminer(
  s: Etat,
  v: Vehicule,
  societe: Societe,
  message: string,
  bloque: boolean,
  detail = message,
): void {
  v.statut = bloque ? 'bloque' : 'arret';
  v.message = detail;
  v.attenteDepuis = null;
  notifier(
    s,
    societe.proprietaire,
    bloque ? 'ordres_bloques' : 'ordres_termines',
    `${societe.nom}, véhicule n° ${v.id} : ${message}`,
  );
}

/** Fait avancer la liste d'ordres d'un véhicule à l'arrêt, jusqu'au prochain départ, attente ou blocage. */
export function avancerOrdres(s: Etat, p: Params, v: Vehicule): void {
  const societe = s.societes.find((x) => x.id === v.societe);
  if (societe === undefined) return;
  let sansDepart = 0;
  for (;;) {
    if (v.curseur >= v.ordres.length) {
      if (v.boucle && v.ordres.length > 0 && sansDepart <= v.ordres.length) v.curseur = 0;
      else {
        terminer(
          s,
          v,
          societe,
          v.boucle && v.ordres.length > 0
            ? 'la boucle ne contient aucun déplacement.'
            : 'ordres terminés.',
          false,
        );
        return;
      }
    }
    const ordre = v.ordres[v.curseur];
    const issue = executer(s, p, v, societe, ordre);
    if (issue.etat === 'parti' || issue.etat === 'attente') return;
    if (issue.etat === 'bloque') {
      terminer(
        s,
        v,
        societe,
        `ordre ${v.curseur + 1} impossible : ${issue.raison}`,
        true,
        issue.raison,
      );
      return;
    }
    v.curseur++;
    sansDepart++;
  }
}

/** À chaque tick : les véhicules dont la liste s'exécute et qui sont à l'arrêt (en file d'abord, dans l'ordre d'arrivée). */
export function executerOrdres(s: Etat, p: Params): void {
  const actifs = s.vehicules.filter((v) => v.statut === 'ordres' && v.expedition === null);
  if (actifs.length === 0) return;
  actifs.sort(
    (a, b) => (a.attenteDepuis ?? Infinity) - (b.attenteDepuis ?? Infinity) || a.id - b.id,
  );
  for (const v of actifs) avancerOrdres(s, p, v);
}
