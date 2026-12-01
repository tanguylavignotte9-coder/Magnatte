import { creerMonde } from '../init.js';
import type { Params } from '../params.js';
import { cloner, step } from '../step.js';
import type { Etat } from '../types.js';
import {
  evaluerArret,
  instantane,
  memoireArretVide,
  type ConditionArret,
  type Instantane,
} from './arret.js';
import {
  calculerMetriques,
  collecterJour,
  creerCollecteur,
  echantillonnerOscillation,
  type MetriquesGraine,
  type SeuilsMesure,
} from './metriques.js';

export interface OptionsBanc {
  graines: number[];
  /** Durée simulée par graine, en jours de jeu. */
  jours: number;
  /** Budget de temps réel total, en millisecondes. */
  budgetMs: number;
  /** Horloge injectée (ms) : le moteur n'accède jamais à l'horloge système. */
  maintenant: () => number;
  /** Instant de jeu initial (ms depuis l'époque Unix). */
  origineMs: number;
  /** Point de départ chaud : état déjà avancé de chaque graine (copié, jamais modifié). Les graines absentes repartent du jour 0. */
  etatsInitiaux?: ReadonlyMap<number, Etat>;
  seuils?: SeuilsMesure;
  /** Conditions d'arrêt anticipé (voir `arret.ts`) : le run s'interrompt dès qu'une est franchie. */
  arretSi?: ConditionArret[];
  /** Fréquence (en jours de jeu) de l'état intermédiaire transmis à `surEtat` (3 par défaut). */
  etatTousJours?: number;
  surEtat?: (etat: Instantane, arret: string | null) => void;
  surProgres?: (message: string) => void;
}

export interface ResultatBanc {
  graines: MetriquesGraine[];
  budgetAtteint: boolean;
  tempsMs: number;
  grainesIgnorees: number[];
  /** Runs interrompus par l'arrêt anticipé : « arrêté au jour X pour le critère Y ». */
  arrets: { graine: number; jour: number; raison: string; tempsMs: number }[];
}

/** Simule chaque graine jour par jour et s'arrête d'elle-même quand le budget de temps est atteint. */
export function lancerBanc(p: Params, o: OptionsBanc): ResultatBanc {
  const debut = o.maintenant();
  const resultats: MetriquesGraine[] = [];
  const ignorees: number[] = [];
  const arrets: ResultatBanc['arrets'] = [];
  let budgetAtteint = false;
  const conditions = o.arretSi ?? [];
  const tousJours = Math.max(1, o.etatTousJours ?? 3);
  for (const graine of o.graines) {
    // Le lot s'arrête au premier échec éliminatoire : inutile de simuler les graines suivantes.
    if (arrets.length > 0) {
      ignorees.push(graine);
      continue;
    }
    if (budgetAtteint || o.maintenant() - debut >= o.budgetMs) {
      budgetAtteint = true;
      ignorees.push(graine);
      continue;
    }
    const debutGraine = o.maintenant();
    const chaud = o.etatsInitiaux?.get(graine);
    const etat = chaud !== undefined ? cloner(chaud) : creerMonde(graine, p, o.origineMs);
    const collecteur = creerCollecteur(etat, p, o.seuils);
    let complete = true;
    const memoire = memoireArretVide();
    for (let jour = 1; jour <= o.jours; jour++) {
      // Le bilan de la journée est calculé par le moteur au changement de jour (tick multiple de 1440).
      for (let t = 0; t < 1440; t++) {
        step(etat, p);
        if (t % 60 === 59) echantillonnerOscillation(collecteur, etat);
      }
      collecterJour(collecteur, etat, p);
      if (conditions.length > 0 || o.surEtat !== undefined) {
        const inst = instantane(collecteur, etat, p, graine);
        const raison = conditions.length > 0 ? evaluerArret(conditions, inst, memoire) : null;
        if (o.surEtat !== undefined && (raison !== null || jour % tousJours === 0))
          o.surEtat(inst, raison);
        if (raison !== null) {
          arrets.push({ graine, jour, raison, tempsMs: o.maintenant() - debutGraine });
          complete = false;
          break;
        }
      }
      if (o.maintenant() - debut >= o.budgetMs) {
        budgetAtteint = true;
        complete = jour >= o.jours;
        break;
      }
    }
    resultats.push(
      calculerMetriques(collecteur, etat, p, graine, o.maintenant() - debutGraine, complete),
    );
    o.surProgres?.(
      `Graine ${graine} : ${collecteur.jours} jours simulés en ${((o.maintenant() - debutGraine) / 1000).toFixed(1)} s`,
    );
  }
  return {
    graines: resultats,
    budgetAtteint,
    tempsMs: o.maintenant() - debut,
    grainesIgnorees: ignorees,
    arrets,
  };
}
