import { describe, expect, it } from 'vitest';
import {
  ErreurComptes,
  centimes,
  compteEntreprise,
  compteMenages,
  compteSysteme,
  creerComptes,
  ouvrirCompte,
  solde,
  sommeDesSoldes,
  transferer,
  verifierComptes,
} from './comptes.js';

function monde(): ReturnType<typeof creerComptes> {
  const c = creerComptes();
  ouvrirCompte(c, compteEntreprise(1));
  ouvrirCompte(c, compteEntreprise(2));
  ouvrirCompte(c, compteMenages(0));
  return c;
}

describe('comptes en partie double', () => {
  it('commence à zéro, avec les comptes système', () => {
    const c = creerComptes();
    expect(sommeDesSoldes(c)).toBe(0);
    expect(solde(c, compteSysteme('sequestre'))).toBe(0);
  });

  it('un transfert débite et crédite du même montant', () => {
    const c = monde();
    transferer(c, compteSysteme('creation'), compteEntreprise(1), 100_000);
    transferer(c, compteEntreprise(1), compteMenages(0), 2_550);
    expect(solde(c, compteEntreprise(1))).toBe(97_450);
    expect(solde(c, compteMenages(0))).toBe(2_550);
    expect(solde(c, compteSysteme('creation'))).toBe(-100_000);
    expect(verifierComptes(c)).toEqual([]);
  });

  it('refuse les montants négatifs, fractionnaires ou non finis', () => {
    const c = monde();
    expect(() => transferer(c, compteEntreprise(1), compteEntreprise(2), -1)).toThrow(
      ErreurComptes,
    );
    expect(() => transferer(c, compteEntreprise(1), compteEntreprise(2), 1.5)).toThrow(/entier/);
    expect(() => transferer(c, compteEntreprise(1), compteEntreprise(2), NaN)).toThrow(/entier/);
    expect(() => transferer(c, compteEntreprise(1), compteEntreprise(2), Infinity)).toThrow(
      /entier/,
    );
    expect(sommeDesSoldes(c)).toBe(0);
  });

  it('refuse un compte inconnu sans rien modifier', () => {
    const c = monde();
    transferer(c, compteSysteme('creation'), compteEntreprise(1), 500);
    expect(() => transferer(c, compteEntreprise(1), 'entreprise:99', 100)).toThrow(/inconnu/);
    expect(() => transferer(c, 'entreprise:99', compteEntreprise(1), 100)).toThrow(/inconnu/);
    expect(solde(c, compteEntreprise(1))).toBe(500);
    expect(verifierComptes(c)).toEqual([]);
  });

  it('refuse un transfert d’un compte vers lui-même', () => {
    const c = monde();
    expect(() => transferer(c, compteEntreprise(1), compteEntreprise(1), 10)).toThrow(/lui-même/);
  });

  it('refuse un débordement et laisse les soldes intacts', () => {
    const c = monde();
    transferer(c, compteSysteme('creation'), compteEntreprise(1), Number.MAX_SAFE_INTEGER - 10);
    expect(() => transferer(c, compteSysteme('creation'), compteEntreprise(1), 100)).toThrow(
      /Débordement/,
    );
    expect(() => transferer(c, compteSysteme('creation'), compteEntreprise(1), 2 ** 60)).toThrow(
      ErreurComptes,
    );
    expect(solde(c, compteEntreprise(1))).toBe(Number.MAX_SAFE_INTEGER - 10);
  });

  it('un solde peut devenir négatif et l’invariant tient sur une longue suite de transferts', () => {
    const c = monde();
    transferer(c, compteSysteme('creation'), compteEntreprise(1), 10_000);
    let x = 12345;
    const ids = [
      compteEntreprise(1),
      compteEntreprise(2),
      compteMenages(0),
      compteSysteme('sequestre'),
      compteSysteme('exterieur'),
    ];
    for (let i = 0; i < 2000; i++) {
      x = (x * 1103515245 + 12345) % 2147483648;
      const de = ids[x % ids.length];
      const vers = ids[(x >> 4) % ids.length];
      if (de !== vers) transferer(c, de, vers, x % 5000);
    }
    expect(sommeDesSoldes(c)).toBe(0);
    expect(verifierComptes(c)).toEqual([]);
  });

  it('détecte un solde non entier ou une somme non nulle (corruption)', () => {
    const c = monde();
    c.soldes[compteEntreprise(1)] = 12.5;
    expect(verifierComptes(c).length).toBeGreaterThan(0);
    c.soldes[compteEntreprise(1)] = 5;
    expect(verifierComptes(c).join()).toMatch(/non conservé/);
  });

  it('convertit les euros en centimes entiers', () => {
    expect(centimes(19.99)).toBe(1999);
    expect(centimes(0.1 + 0.2)).toBe(30);
  });
});
