import { compteMenages } from './comptes.js';
import { centimes } from './comptes.js';
import { payer } from './finance.js';
import type { Params } from './params.js';
import { tracer, veutTracer } from './trace.js';
import type { Etat } from './types.js';

/** Population active d'une ville : habitants × part active (arrondie à l'entier inférieur). */
export function populationActive(s: Etat, p: Params, ville: number): number {
  return Math.floor((s.villes[ville]?.habitants ?? 0) * p.partActive);
}

/** Chômeurs d'une ville : population active moins les salariés employés. */
export function chomeurs(s: Etat, p: Params, ville: number): number {
  return Math.max(0, populationActive(s, p, ville) - (s.villes[ville]?.employes ?? 0));
}

/**
 * Embauche automatique, déterministe : chaque bâtiment (identifiant croissant) embauche jusqu'à ses salariés
 * voulus (bornés par son maximum) tant que la population active de sa ville de rattachement n'est pas épuisée.
 */
export function recalculerEmploi(s: Etat, p: Params): void {
  const libre = new Map<number, number>();
  for (const v of s.villes) {
    v.employes = 0;
    libre.set(v.lieu, populationActive(s, p, v.lieu));
  }
  for (const b of [...s.batiments].sort((x, y) => x.id - y.id)) {
    const t = p.batiments.get(b.type);
    const voulu = Math.min(b.salariesVoulus, t?.salariesMax ?? 0);
    const dispo = libre.get(b.ville) ?? 0;
    const embauches = Math.max(0, Math.min(voulu, dispo));
    if (embauches !== b.salaries && veutTracer(2, b.entreprise))
      tracer(
        s,
        'emploi',
        embauches > b.salaries ? 'embauche' : 'licenciement',
        2,
        `${t?.nom ?? 'Bâtiment'} n° ${b.id} : ${b.salaries} → ${embauches} salarié(s) (voulus : ${voulu})`,
        {
          acteurId: b.entreprise,
          lieuId: b.ville,
          detail: { batiment: b.id, avant: b.salaries, apres: embauches, voulu },
        },
      );
    b.salaries = embauches;
    libre.set(b.ville, dispo - embauches);
    const ville = s.villes[b.ville];
    if (ville !== undefined) ville.employes += embauches;
  }
}

/** Paye quotidienne : chaque bâtiment verse la paye de ses salariés aux ménages de sa ville de rattachement. */
export function payerSalaires(s: Etat, p: Params): void {
  for (const b of s.batiments) {
    const t = p.batiments.get(b.type);
    if (t === undefined || b.salaries <= 0) continue;
    payer(
      s,
      p,
      b.entreprise,
      compteMenages(b.ville),
      b.salaries * centimes(t.payeJour),
      'salaires',
      `Salaires : ${t.nom} n° ${b.id} (${b.salaries} salarié(s))`,
    );
  }
}
