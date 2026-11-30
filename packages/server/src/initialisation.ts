import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const normaliser = (code: string): string => code.toUpperCase().replace(/[^0-9A-Z]/g, '');
const empreinte = (code: string): Buffer => createHash('sha256').update(normaliser(code)).digest();

/**
 * Code d'initialisation à usage unique : il autorise la création du premier compte (admin) tant
 * qu'aucun compte n'existe. Il n'existe qu'en mémoire et dans la console du serveur.
 */
export class CodeInitialisation {
  private code: string | null = null;
  private hash: Buffer | null = null;

  /** Génère un nouveau code (12 caractères, 60 bits, format XXXX-XXXX-XXXX) et invalide l'ancien. */
  generer(): string {
    const octets = randomBytes(12);
    const caracteres = Array.from(octets, (o) => ALPHABET[o % 32] as string).join('');
    this.code = `${caracteres.slice(0, 4)}-${caracteres.slice(4, 8)}-${caracteres.slice(8)}`;
    this.hash = empreinte(this.code);
    return this.code;
  }

  get actif(): boolean {
    return this.hash !== null;
  }

  /** Code courant (pour l'affichage console et les tests uniquement). */
  get courant(): string | null {
    return this.code;
  }

  verifier(saisi: string): boolean {
    if (this.hash === null) return false;
    return timingSafeEqual(this.hash, empreinte(saisi));
  }

  /** Rend le code définitivement invalide. */
  consommer(): void {
    this.code = null;
    this.hash = null;
  }
}
