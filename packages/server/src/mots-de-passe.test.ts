import { describe, expect, it } from 'vitest';
import { hacherMotDePasse, verifierMotDePasse } from './mots-de-passe.js';

describe('mots de passe', () => {
  it('hache avec un sel aléatoire et vérifie le bon mot de passe', async () => {
    const a = await hacherMotDePasse('correct cheval agrafe');
    const b = await hacherMotDePasse('correct cheval agrafe');
    expect(a).not.toBe(b);
    expect(a).not.toContain('correct');
    expect(a.startsWith('scrypt$')).toBe(true);
    expect(await verifierMotDePasse('correct cheval agrafe', a)).toBe(true);
  });

  it('refuse un mauvais mot de passe et un format inconnu', async () => {
    const hash = await hacherMotDePasse('secret-123');
    expect(await verifierMotDePasse('secret-124', hash)).toBe(false);
    expect(await verifierMotDePasse('secret-123', 'texte en clair')).toBe(false);
    expect(await verifierMotDePasse('secret-123', 'scrypt$1$1$1$AA==$AA==')).toBe(false);
    expect(await verifierMotDePasse('secret-123', 'scrypt$2147483648$8$1$AA==$AA==')).toBe(false);
  });
});
