import { describe, expect, it } from 'vitest';
import { CodeInitialisation } from './initialisation.js';

describe('code d’initialisation', () => {
  it('est inactif tant qu’il n’est pas généré', () => {
    const c = new CodeInitialisation();
    expect(c.actif).toBe(false);
    expect(c.verifier('AAAA-AAAA-AAAA')).toBe(false);
  });

  it('accepte le bon code (casse et séparateurs libres) et refuse les autres', () => {
    const c = new CodeInitialisation();
    const code = c.generer();
    expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(c.verifier(code)).toBe(true);
    expect(c.verifier(code.toLowerCase().replace(/-/g, ' '))).toBe(true);
    expect(c.verifier('0000-0000-0000')).toBe(false);
    expect(c.verifier('')).toBe(false);
  });

  it('devient invalide dès l’usage', () => {
    const c = new CodeInitialisation();
    const code = c.generer();
    c.consommer();
    expect(c.actif).toBe(false);
    expect(c.verifier(code)).toBe(false);
  });

  it('génère des codes différents', () => {
    const c = new CodeInitialisation();
    expect(c.generer()).not.toBe(c.generer());
  });
});
