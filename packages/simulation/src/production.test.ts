import { describe, expect, it } from 'vitest';
import { pasEconomie } from './economie.js';
import { decisionEntreprise, coutUnitaireBase } from './entreprises.js';
import { creerMonde } from './init.js';
import { fixerPrix } from './marche.js';
import { paramsSansTransport, type Params } from './params.js';
import type { Etat, Producteur } from './types.js';

const p: Params = paramsSansTransport();
const g = p.biens.length;

/** Un site de matière première (sans intrant) : son coût unitaire est la seule main-d'œuvre. */
function siteBrut(e: Etat): Producteur {
  return e.producteurs.find((f) => p.biens[f.bien].intrants.length === 0) as Producteur;
}

/** Production d'un tick du site quand son produit se vend au multiple `ratio` du prix de base. */
function produitAuPrix(ratio: number): { produit: number; cout: number; f: Producteur } {
  const e = creerMonde(1, p, 0);
  const f = siteBrut(e);
  // Les stocks et les prix sont fixés après le calcul des références ; on fixe aussi le prix avant la production.
  e.tick = 1;
  fixerPrix(e, p, f.lieu, f.bien, ratio);
  const marche = e.marches[f.lieu * g + f.bien];
  const avant = marche.cumProd;
  const coutAvant = f.coutJour;
  // Le prix suit le stock : on le rétablit juste avant la production en gardant le stock fixé.
  pasEconomie(e, p);
  return { produit: marche.cumProd - avant, cout: f.coutJour - coutAvant, f };
}

describe('cadence de production à la marge', () => {
  it('un site produit à plein quand son prix couvre son coût de la marge de pleine production', () => {
    const { produit, f } = produitAuPrix(1);
    expect(produit).toBeGreaterThan(0);
    const plein = (f.capacite * p.biens[f.bien].rendement) / 1440;
    expect(produit / plein).toBeGreaterThan(0.95);
  });

  it('un site s’arrête quand son prix ne couvre plus son coût, mais paie ses charges fixes', () => {
    const { produit, cout, f } = produitAuPrix(0.5);
    expect(produit).toBe(0);
    const fixes =
      (f.capacite * p.biens[f.bien].rendement * p.chargesFixes * coutUnitaireBase(p, f.bien)) /
      1440;
    expect(cout).toBeCloseTo(fixes, 9);
    expect(fixes).toBeGreaterThan(0);
  });

  it('la cadence monte entre la marge d’arrêt et la marge de pleine production', () => {
    // Coût de la main-d'œuvre : partSalaire du prix de base ; une marge intermédiaire donne une cadence partielle.
    const bien = p.biens[siteBrut(creerMonde(1, p, 0)).bien];
    const marge = (p.margeArret + p.margePleine) / 2;
    const prixMilieu = (bien.prixBase * bien.partSalaire) / (1 - marge);
    const { produit, f } = produitAuPrix(prixMilieu / bien.prixBase);
    const plein = (f.capacite * p.biens[f.bien].rendement) / 1440;
    expect(produit / plein).toBeGreaterThan(0.3);
    expect(produit / plein).toBeLessThan(0.75);
  });
});

describe('décision de capacité', () => {
  it('un site à l’arrêt (aucune vente) garde sa capacité : la réduire ferait baisser son prix local', () => {
    const e = creerMonde(1, p, 0);
    const f = siteBrut(e);
    const societe = e.societes.find((x) => x.id === f.societe) as (typeof e.societes)[number];
    const avant = f.capacite;
    for (const x of e.producteurs) if (x.societe === societe.id) x.revenuJour = 0;
    f.coutJour = 100;
    societe.tresorerie = 1e9;
    decisionEntreprise(e, p, societe);
    expect(f.capacite).toBe(avant);
  });

  it('un site qui vend mais dont la marge (charges fixes comprises) est négative réduit sa capacité, jusqu’au plancher', () => {
    const e = creerMonde(1, p, 0);
    const f = siteBrut(e);
    const societe = e.societes.find((x) => x.id === f.societe) as (typeof e.societes)[number];
    const avant = f.capacite;
    f.revenuJour = 100;
    f.coutJour = 130;
    f.marge = -0.3;
    societe.tresorerie = 1e9;
    decisionEntreprise(e, p, societe);
    expect(f.capacite).toBeLessThan(avant);
    expect(f.capacite).toBeGreaterThanOrEqual(f.capaciteInitiale * p.capaciteMin - 1e-9);
    expect(f.capacite / avant).toBeGreaterThanOrEqual(1 - p.tauxDesinvestissement - 1e-9);
  });
});

describe('dimensionnement initial', () => {
  it('la capacité installée dépasse la demande structurelle de la marge fixée par la variable', () => {
    const e = creerMonde(1, p, 0);
    const cap = new Array<number>(g).fill(0);
    for (const f of e.producteurs) cap[f.bien] += f.capacite * p.biens[f.bien].rendement;
    const ble = p.biens.findIndex((b) => b.id === 'ble');
    expect(p.margeCapacite).toBeGreaterThan(1);
    expect(cap[ble]).toBeGreaterThan(0);
  });
});
