import { describe, expect, it } from 'vitest';
import type { EvenementSimule } from '@magnatte/shared';
import { creerMonde } from './init.js';
import { paramsParDefaut } from './params.js';
import { avancer } from './step.js';
import { configurerTrace, niveauDeTrace, traceInstallee, veutTracer } from './trace.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

const p = paramsParDefaut();
/** Empreinte FNV-1a de l'état sérialisé (la simulation n'a pas accès à node:crypto). */
function empreinte(e: Etat): string {
  const json = JSON.stringify(e);
  let h = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) h = Math.imul(h ^ json.charCodeAt(i), 0x01000193);
  return `${json.length}:${(h >>> 0).toString(16)}`;
}
/** Un monde court : un demi-jour suffit pour que négociants, producteurs et marchés produisent des événements. */
const TICKS = TICKS_PAR_JOUR / 2;

function courir(niveau: 0 | 1 | 2, suivi = false): { hash: string; evenements: EvenementSimule[] } {
  const evenements: EvenementSimule[] = [];
  const etat = creerMonde(2, p, 0);
  configurerTrace({
    sortie: (e) => {
      evenements.push(e);
    },
    niveau,
    suivi: {
      societes: suivi ? etat.societes.slice(0, 3).map((x) => x.id) : [],
      vehicules: [],
      biens: [],
    },
  });
  try {
    avancer(etat, p, TICKS);
  } finally {
    configurerTrace({ sortie: null, niveau: 0 });
  }
  return { hash: empreinte(etat), evenements };
}

describe('trace des événements', () => {
  it('ne modifie pas la simulation : même graine, même état final avec trace désactivée, résumé ou détaillée', () => {
    const sans = courir(0);
    const resume = courir(1);
    const detaille = courir(2);
    expect(resume.hash).toBe(sans.hash);
    expect(detaille.hash).toBe(sans.hash);
    expect(sans.evenements).toHaveLength(0);
    expect(detaille.evenements.length).toBeGreaterThan(resume.evenements.length);
    expect(resume.evenements.length).toBeGreaterThan(0);
  });

  it('le niveau résumé ne produit aucun événement détaillé ; le détaillé produit l’entonnoir des décisions', () => {
    expect(courir(1).evenements.every((e) => e.niveau === 1)).toBe(true);
    const types = new Set(courir(2).evenements.map((e) => e.type));
    expect(types.has('sans_affaire') || types.has('depart')).toBe(true);
  });

  it('le suivi ciblé passe en détaillé pour l’élément suivi seulement, sans changer l’état', () => {
    const base = courir(0);
    const suivi = courir(0, true);
    expect(suivi.hash).toBe(base.hash);
    expect(suivi.evenements.every((e) => e.acteurId !== null)).toBe(true);
    const ids = new Set(suivi.evenements.map((e) => e.acteurId));
    expect(ids.size).toBeLessThanOrEqual(3);
  });

  it('sans collecteur la trace est inactive', () => {
    configurerTrace({ sortie: null, niveau: 2 });
    expect(traceInstallee()).toBe(false);
    expect(niveauDeTrace()).toBe(0);
    expect(veutTracer(1)).toBe(false);
  });
});
