import {
  SUIVI_VIDE,
  type CategorieTrace,
  type EvenementSimule,
  type GraviteTrace,
  type NiveauTrace,
  type SuiviCible,
} from '@magnatte/shared';
import type { Etat } from './types.js';

/**
 * Trace des décisions et des événements du moteur (menu « Debug »). La simulation reste pure : les événements
 * sortent par un collecteur injecté qui ne modifie jamais l'état, ne consomme jamais le générateur aléatoire et
 * n'est pas dans le snapshot. Toute information tracée est déjà calculée par la règle de jeu.
 */

export type SortieTrace = (evenement: EvenementSimule, suivi: boolean) => void;

export interface ConfigurationTrace {
  sortie: SortieTrace | null;
  niveau: NiveauTrace;
  suivi?: SuiviCible;
}

let sortie: SortieTrace | null = null;
let niveauCourant: NiveauTrace = 0;
let suiviEntreprises = new Set<number>();
let suiviVehicules = new Set<number>();
let suiviActif = false;
let memoires = new Map<string, Float64Array>();

/** Installe (ou retire, avec `sortie: null`) le collecteur et le niveau de trace. */
export function configurerTrace(c: ConfigurationTrace): void {
  const meme = sortie === c.sortie && niveauCourant === c.niveau;
  sortie = c.sortie;
  niveauCourant = c.sortie === null ? 0 : c.niveau;
  const suivi = c.suivi ?? SUIVI_VIDE;
  suiviEntreprises = new Set(suivi.societes);
  suiviVehicules = new Set(suivi.vehicules);
  suiviActif = sortie !== null && (suiviEntreprises.size > 0 || suiviVehicules.size > 0);
  if (!meme) memoires = new Map();
}

export function niveauDeTrace(): NiveauTrace {
  return niveauCourant;
}

export function traceInstallee(): boolean {
  return sortie !== null && (niveauCourant > 0 || suiviActif);
}

const suivi = (entreprise: number | null, vehicule: number | null): boolean =>
  suiviActif &&
  ((entreprise !== null && suiviEntreprises.has(entreprise)) ||
    (vehicule !== null && suiviVehicules.has(vehicule)));

/** Vrai si un événement de ce niveau doit être produit (niveau global, ou élément suivi). */
export function veutTracer(
  niveau: 1 | 2,
  entreprise: number | null = null,
  vehicule: number | null = null,
): boolean {
  if (sortie === null) return false;
  return niveauCourant >= niveau || suivi(entreprise, vehicule);
}

export interface ChampsTrace {
  acteurId?: number | null;
  acteur?: string | null;
  /** Nom de la ressource concernée. */
  ressource?: string | null;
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
  const lieuId = c.lieuId ?? null;
  const vehicule = c.vehicule ?? null;
  const estSuivi = suivi(acteurId, vehicule);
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
        (acteurId === null ? null : (s.entreprises.find((x) => x.id === acteurId)?.nom ?? null)),
      bienId: null,
      bien: c.ressource ?? null,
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
