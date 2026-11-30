import type { IncomingMessage, ServerResponse } from 'node:http';
import { NOM_COOKIE_SESSION } from '@magnatte/shared';
import { ErreurMetier } from './erreurs.js';

export const ENTETES_SECURITE = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

/** Taille maximale d'un corps de requête JSON. */
const CORPS_MAX = 64 * 1024;

export function envoyerJson(res: ServerResponse, statut: number, corps: unknown): void {
  res.writeHead(statut, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...ENTETES_SECURITE,
  });
  res.end(JSON.stringify(corps));
}

export function envoyerTexte(res: ServerResponse, statut: number, texte: string): void {
  res.writeHead(statut, { 'Content-Type': 'text/plain; charset=utf-8', ...ENTETES_SECURITE });
  res.end(texte);
}

/** Lit un corps JSON (objet) de taille bornée ; vide = objet vide. */
export async function lireCorps(req: IncomingMessage): Promise<Record<string, unknown>> {
  const type = req.headers['content-type'] ?? '';
  const morceaux: Buffer[] = [];
  let taille = 0;
  for await (const morceau of req as AsyncIterable<Buffer>) {
    taille += morceau.length;
    if (taille > CORPS_MAX) throw new ErreurMetier('Requête trop volumineuse.', 413);
    morceaux.push(morceau);
  }
  if (taille === 0) return {};
  if (!type.toLowerCase().startsWith('application/json')) {
    throw new ErreurMetier('Format de requête non pris en charge.', 415);
  }
  let donnees: unknown;
  try {
    donnees = JSON.parse(Buffer.concat(morceaux).toString('utf8'));
  } catch {
    throw new ErreurMetier('Requête illisible.', 400);
  }
  if (typeof donnees !== 'object' || donnees === null || Array.isArray(donnees)) {
    throw new ErreurMetier('Requête illisible : objet attendu.', 400);
  }
  return donnees as Record<string, unknown>;
}

export function cookies(req: IncomingMessage): Record<string, string> {
  const resultat: Record<string, string> = {};
  for (const partie of (req.headers.cookie ?? '').split(';')) {
    const i = partie.indexOf('=');
    if (i < 0) continue;
    const nom = partie.slice(0, i).trim();
    if (nom !== '' && !(nom in resultat)) {
      try {
        resultat[nom] = decodeURIComponent(partie.slice(i + 1).trim());
      } catch {
        /* cookie illisible : ignoré */
      }
    }
  }
  return resultat;
}

export function jetonDeSession(req: IncomingMessage): string | undefined {
  return cookies(req)[NOM_COOKIE_SESSION];
}

/** Vrai si la requête est arrivée en HTTPS (le tunnel Cloudflare le signale par X-Forwarded-Proto). */
export function estHttps(req: IncomingMessage): boolean {
  const proto = req.headers['x-forwarded-proto'];
  return (Array.isArray(proto) ? proto[0] : proto)?.split(',')[0]?.trim() === 'https';
}

export function cookieSession(req: IncomingMessage, jeton: string, dureeS: number): string {
  const attributs = [
    `${NOM_COOKIE_SESSION}=${jeton}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${dureeS}`,
  ];
  if (estHttps(req)) attributs.push('Secure');
  return attributs.join('; ');
}

export function cookieEffacement(req: IncomingMessage): string {
  return cookieSession(req, '', 0);
}

/** Vrai pour une connexion locale : le tunnel Cloudflare (cloudflared) se connecte depuis la boucle locale. */
const estLocale = (adresse: string | undefined): boolean =>
  adresse === '127.0.0.1' || adresse === '::1' || adresse === '::ffff:127.0.0.1';

/**
 * Adresse du client. L'en-tête `CF-Connecting-IP` posé par le tunnel n'est lu que si la connexion vient du
 * proxy local : une connexion qui n'est pas locale ne peut donc pas usurper une adresse (le serveur n'écoute
 * de toute façon qu'en local par défaut).
 */
export function adresseClient(req: IncomingMessage): string {
  const reelle = req.socket.remoteAddress;
  const cf = req.headers['cf-connecting-ip'];
  const valeur = Array.isArray(cf) ? cf[0] : cf;
  return ((estLocale(reelle) ? valeur : undefined) ?? reelle ?? 'inconnue').slice(0, 64);
}

/** Refuse les requêtes venues d'un autre site (défense en plus de SameSite=Strict). */
export function origineAutorisee(req: IncomingMessage): boolean {
  const origine = req.headers.origin;
  if (origine === undefined) return true;
  try {
    return new URL(origine).host === req.headers.host;
  } catch {
    return false;
  }
}

/** Champ texte obligatoire d'un corps JSON. */
export function champTexte(corps: Record<string, unknown>, nom: string, max = 200): string {
  const valeur = corps[nom];
  if (typeof valeur !== 'string' || valeur.trim() === '') {
    throw new ErreurMetier(`Le champ « ${nom} » est obligatoire.`);
  }
  if (valeur.length > max) throw new ErreurMetier(`Le champ « ${nom} » est trop long.`);
  return valeur;
}
