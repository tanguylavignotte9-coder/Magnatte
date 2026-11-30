import { describe, expect, it } from 'vitest';
import { reconnectDelayMs, webSocketUrl } from './connection.js';

describe('connexion', () => {
  it('choisit ws ou wss selon le protocole de la page', () => {
    expect(webSocketUrl({ protocol: 'http:', host: 'localhost:3000' })).toBe(
      'ws://localhost:3000/ws',
    );
    expect(webSocketUrl({ protocol: 'https:', host: 'abc.trycloudflare.com' })).toBe(
      'wss://abc.trycloudflare.com/ws',
    );
  });

  it('allonge le délai de reconnexion jusqu’à un plafond', () => {
    expect([0, 1, 2, 3].map(reconnectDelayMs)).toEqual([1000, 2000, 4000, 8000]);
    expect(reconnectDelayMs(10)).toBe(15_000);
  });
});
