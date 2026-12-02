import { CATALOGUE_USINE, VARIABLE_DEFINITIONS, defaultValues } from '@magnatte/shared';
import { describe, expect, it } from 'vitest';
import { donAdmin, construire, creerEntreprise, reglerSalaries } from './entreprise.js';
import { creerMonde } from './init.js';
import { compilerParams } from './params.js';
import { quantiteDe } from './stock.js';
import { avancer, invariantArgent } from './step.js';
import type { Etat } from './types.js';

const p = compilerParams(defaultValues(VARIABLE_DEFINITIONS), CATALOGUE_USINE);

/** Monde neuf, une entreprise dotée, un bâtiment d'extraction sur un site compatible. */
function extraction(): { s: Etat; entreprise: number; batiment: number } {
  const s = creerMonde(11, p, 0);
  const siege = s.carte.lieux.find((l) => l.type === 'ville' || l.type === 'grande_ville')
    ?.id as number;
  const e = creerEntreprise(s, p, {
    type: 'entreprise_generale',
    nom: 'Test',
    proprietaire: 1,
    siege,
  });
  donAdmin(s, p, e.id, 100_000_000);
  const site = s.carte.lieux.find(
    (l) => l.ressources.some((r) => r.ressource === 'ble') && l.type === 'ferme',
  );
  if (site === undefined) throw new Error('Aucun site de blé dans ce monde.');
  const b = construire(s, p, e.id, 'ferme', site.id);
  return { s, entreprise: e.id, batiment: b.id };
}

describe('production par cycles', () => {
  it('une extraction produit dans son stock et paie le coût de cycle aux ménages', () => {
    const { s, batiment } = extraction();
    const b = s.batiments.find((x) => x.id === batiment);
    if (b === undefined) throw new Error('bâtiment absent');
    expect(b.salaries).toBeGreaterThan(0);
    avancer(s, p, 130);
    expect(quantiteDe(b.stock, 'ble')).toBeGreaterThan(0);
    expect(s.compteurs.cyclesTermines).toBeGreaterThanOrEqual(1);
    expect(invariantArgent(s)).toEqual([]);
  });

  it('sans personnel, rien ne se produit', () => {
    const { s, entreprise, batiment } = extraction();
    reglerSalaries(s, p, entreprise, batiment, 0);
    avancer(s, p, 200);
    const b = s.batiments.find((x) => x.id === batiment);
    if (b === undefined) throw new Error('bâtiment absent');
    expect(quantiteDe(b.stock, 'ble')).toBe(0);
  });
});
