import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const N = 32_768;
const R = 8;
const P = 1;
const LONGUEUR = 64;
const MEMOIRE_MAX = 128 * 1024 * 1024;

function deriver(motDePasse: string, sel: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(motDePasse.normalize('NFKC'), sel, LONGUEUR, options, (erreur, cle) => {
      if (erreur !== null) reject(erreur);
      else resolve(cle);
    });
  });
}

/** Hache un mot de passe avec scrypt (module natif de Node, aucune dépendance). Format : `scrypt$N$r$p$sel$hash`. */
export async function hacherMotDePasse(motDePasse: string): Promise<string> {
  const sel = randomBytes(16);
  const cle = await deriver(motDePasse, sel, { N, r: R, p: P, maxmem: MEMOIRE_MAX });
  return `scrypt$${N}$${R}$${P}$${sel.toString('base64')}$${cle.toString('base64')}`;
}

/** Vérifie un mot de passe contre son hachage, en temps constant. Retourne faux si le format est inconnu. */
export async function verifierMotDePasse(motDePasse: string, stocke: string): Promise<boolean> {
  const parties = stocke.split('$');
  if (parties.length !== 6 || parties[0] !== 'scrypt') return false;
  const [, n, r, p, sel, hash] = parties as [string, string, string, string, string, string];
  const options = { N: Number(n), r: Number(r), p: Number(p), maxmem: MEMOIRE_MAX };
  if (![options.N, options.r, options.p].every((x) => Number.isInteger(x) && x > 0)) return false;
  if (options.N > 1 << 20) return false;
  const attendu = Buffer.from(hash, 'base64');
  try {
    const obtenu = await deriver(motDePasse, Buffer.from(sel, 'base64'), options);
    return obtenu.length === attendu.length && timingSafeEqual(obtenu, attendu);
  } catch {
    return false;
  }
}

/** Hachage fictif : permet de dépenser le même temps quand le nom d'utilisateur n'existe pas. */
let fictif: Promise<string> | undefined;
export function hachageFictif(): Promise<string> {
  fictif ??= hacherMotDePasse(randomBytes(16).toString('hex'));
  return fictif;
}
