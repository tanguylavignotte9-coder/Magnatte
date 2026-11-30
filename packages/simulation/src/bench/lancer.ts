import { creerMonde } from '../init.js';
import type { Params } from '../params.js';
import { step } from '../step.js';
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
  seuils?: SeuilsMesure;
  surProgres?: (message: string) => void;
}

export interface ResultatBanc {
  graines: MetriquesGraine[];
  budgetAtteint: boolean;
  tempsMs: number;
  grainesIgnorees: number[];
}

/** Simule chaque graine jour par jour et s'arrête d'elle-même quand le budget de temps est atteint. */
export function lancerBanc(p: Params, o: OptionsBanc): ResultatBanc {
  const debut = o.maintenant();
  const resultats: MetriquesGraine[] = [];
  const ignorees: number[] = [];
  let budgetAtteint = false;
  for (const graine of o.graines) {
    if (budgetAtteint || o.maintenant() - debut >= o.budgetMs) {
      budgetAtteint = true;
      ignorees.push(graine);
      continue;
    }
    const debutGraine = o.maintenant();
    const etat = creerMonde(graine, p, o.origineMs);
    const collecteur = creerCollecteur(etat, p, o.seuils);
    let complete = true;
    for (let jour = 1; jour <= o.jours; jour++) {
      // Le bilan de la journée est calculé par le moteur au changement de jour (tick multiple de 1440).
      for (let t = 0; t < 1440; t++) {
        step(etat, p);
        if (t % 60 === 59) echantillonnerOscillation(collecteur, etat);
      }
      collecterJour(collecteur, etat, p);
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
  };
}
