import {
  BIENS,
  SUIVI_VIDE,
  type CategorieTrace,
  type EvenementSimule,
  type GraviteTrace,
  type NiveauTrace,
  type SuiviCible,
} from '@magnatte/shared';
import type { Etat } from './types.js';

/**
 * Trace des décisions et des événements du moteur (menu « Debug »).
 *
 * La simulation reste pure : les événements sortent par un collecteur injecté (`configurerTrace`) qui ne modifie
 * jamais l'état, ne consomme jamais le générateur aléatoire et n'est pas dans le snapshot. Toute information qu'on
 * trace est déjà calculée par la règle de jeu : la trace ne déclenche aucun calcul de jeu supplémentaire. La
 * mémoire des transitions (`tableau`) ne sert qu'à ne tracer que les changements d'état (arrêt et reprise d'un site,
 * début et fin d'une importation) ; elle est remise à zéro à chaque configuration.
 *
 * Coût : « désactivé » = un test de référence nulle par point de trace ; voir `docs/decisions/034`.
 */

/** Événement émis vers le collecteur : l'événement de la simulation et l'indicateur du suivi ciblé. */
export type SortieTrace = (evenement: EvenementSimule, suivi: boolean) => void;

export interface ConfigurationTrace {
  sortie: SortieTrace | null;
  niveau: NiveauTrace;
  suivi?: SuiviCible;
}

let sortie: SortieTrace | null = null;
let niveauCourant: NiveauTrace = 0;
let suiviCourant: SuiviCible = SUIVI_VIDE;
let suiviSocietes = new Set<number>();
let suiviVehicules = new Set<number>();
let suiviBiens = new Set<number>();
let suiviActif = false;
let memoires = new Map<string, Float64Array>();

/** Installe (ou retire, avec `sortie: null`) le collecteur et le niveau de trace. */
export function configurerTrace(c: ConfigurationTrace): void {
  const meme = sortie === c.sortie && niveauCourant === c.niveau;
  sortie = c.sortie;
  niveauCourant = c.sortie === null ? 0 : c.niveau;
  suiviCourant = c.suivi ?? SUIVI_VIDE;
  suiviSocietes = new Set(suiviCourant.societes);
  suiviVehicules = new Set(suiviCourant.vehicules);
  suiviBiens = new Set(suiviCourant.biens);
  suiviActif =
    sortie !== null && (suiviSocietes.size > 0 || suiviVehicules.size > 0 || suiviBiens.size > 0);
  if (!meme) memoires = new Map();
}

export function niveauDeTrace(): NiveauTrace {
  return niveauCourant;
}

/** Vrai si une trace est installée avec un niveau ou un suivi (test rapide des points chauds). */
export function traceInstallee(): boolean {
  return sortie !== null && (niveauCourant > 0 || suiviActif);
}

const suivi = (societe: number | null, vehicule: number | null, bien: number | null): boolean =>
  suiviActif &&
  ((societe !== null && suiviSocietes.has(societe)) ||
    (vehicule !== null && suiviVehicules.has(vehicule)) ||
    (bien !== null && suiviBiens.has(bien)));

/**
 * Vrai si un événement de ce niveau doit être produit : le niveau global suffit, ou l'élément est suivi (le suivi
 * passe en détaillé pour l'élément suivi seulement).
 */
export function veutTracer(
  niveau: 1 | 2,
  societe: number | null = null,
  vehicule: number | null = null,
  bien: number | null = null,
): boolean {
  if (sortie === null) return false;
  return niveauCourant >= niveau || suivi(societe, vehicule, bien);
}

export interface ChampsTrace {
  acteurId?: number | null;
  acteur?: string | null;
  bienId?: number | null;
  lieuId?: number | null;
  vehicule?: number | null;
  gravite?: GraviteTrace;
  detail?: Record<string, unknown>;
}

/** Émet un événement (appeler seulement après `veutTracer`). Ne modifie rien de l'état. */
export function tracer(
  s: Etat,
  categorie: CategorieTrace,
  type: string,
  niveau: 1 | 2,
  message: string,
  c: ChampsTrace = {},
): void {
  if (sortie === null) return;
  const acteurId = c.acteurId ?? null;
  const bienId = c.bienId ?? null;
  const lieuId = c.lieuId ?? null;
  const vehicule = c.vehicule ?? null;
  const estSuivi = suivi(acteurId, vehicule, bienId);
  if (niveauCourant < niveau && !estSuivi) return;
  sortie(
    {
      tick: s.tick,
      categorie,
      type,
      gravite: c.gravite ?? 'info',
      niveau,
      acteurId,
      acteur:
        c.acteur ??
        (acteurId === null ? null : (s.societes.find((x) => x.id === acteurId)?.nom ?? null)),
      bienId,
      bien: bienId === null ? null : (BIENS[bienId]?.nom ?? null),
      lieuId,
      lieu: lieuId === null ? null : (s.carte.lieux[lieuId]?.nom ?? null),
      vehicule,
      message,
      detail: c.detail ?? {},
    },
    estSuivi,
  );
}

/** Tableau de mémoire de la trace (transitions d'état), à zéro après chaque configuration. */
export function tableau(nom: string, taille: number): Float64Array {
  let t = memoires.get(nom);
  if (t === undefined || t.length < taille) {
    const grand = new Float64Array(Math.max(taille, (t?.length ?? 0) * 2));
    if (t !== undefined) grand.set(t);
    t = grand;
    memoires.set(nom, t);
  }
  return t;
}
