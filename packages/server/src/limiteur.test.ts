import { describe, expect, it } from 'vitest';
import { Limiteur, messageAttente } from './limiteur.js';

describe('limitation de débit', () => {
  it('bloque après le maximum d’échecs, puis libère à la fin de la fenêtre', () => {
    let t = 0;
    const limiteur = new Limiteur(
      () => 3,
      () => 60_000,
      () => t,
    );
    for (let i = 0; i < 3; i++) {
      expect(limiteur.attente('a')).toBe(0);
      limiteur.enregistrer('a');
      t += 1000;
    }
    expect(limiteur.attente('a')).toBeGreaterThan(0);
    expect(limiteur.attente('b')).toBe(0);
    t += 60_000;
    expect(limiteur.attente('a')).toBe(0);
  });

  it('relit les limites à chaque appel et sait effacer une clé', () => {
    let max = 1;
    const limiteur = new Limiteur(
      () => max,
      () => 1000,
      () => 0,
    );
    limiteur.enregistrer('a');
    expect(limiteur.attente('a')).toBeGreaterThan(0);
    max = 2;
    expect(limiteur.attente('a')).toBe(0);
    max = 1;
    limiteur.effacer('a');
    expect(limiteur.attente('a')).toBe(0);
  });

  it('formule l’attente en français', () => {
    expect(messageAttente(30_000)).toBe('Trop de tentatives. Réessayez dans 1 minute.');
    expect(messageAttente(5 * 60_000)).toBe('Trop de tentatives. Réessayez dans 5 minutes.');
  });
});
