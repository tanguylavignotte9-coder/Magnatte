import type { ParisTime } from './paris-time.js';

/** Chemin WebSocket du serveur. */
export const WS_PATH = '/ws';
/** Chemin du point de santé HTTP. */
export const HEALTH_PATH = '/sante';
/** Taille maximale d'un message client, en octets. */
export const MAX_CLIENT_MESSAGE_BYTES = 1024;

export type ClientMessage = { type: 'ping' };

export type ServerMessage = { type: 'pong' } | ({ type: 'heure'; horodatage: number } & ParisTime);

export interface HealthResponse {
  statut: 'ok';
  horodatage: number;
}

/** Valide un message client non fiable. Retourne `null` s'il est invalide. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data === 'object' && data !== null && (data as { type?: unknown }).type === 'ping') {
    return { type: 'ping' };
  }
  return null;
}

/** Valide un message serveur côté client. Retourne `null` s'il est invalide. */
export function parseServerMessage(raw: string): ServerMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const msg = data as Record<string, unknown>;
  if (msg['type'] === 'pong') return { type: 'pong' };
  if (
    msg['type'] === 'heure' &&
    typeof msg['horodatage'] === 'number' &&
    typeof msg['date'] === 'string' &&
    typeof msg['heure'] === 'string'
  ) {
    return {
      type: 'heure',
      horodatage: msg['horodatage'],
      date: msg['date'],
      heure: msg['heure'],
    };
  }
  return null;
}
