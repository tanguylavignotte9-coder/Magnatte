import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { HEALTH_PATH, WS_PATH } from '@magnatte/shared';
import { ClientTest, demarrerTest, type ServeurTest } from './testing.js';

let s: ServeurTest;

beforeAll(async () => {
  s = await demarrerTest();
  await mkdir(join(s.dir, 'client'));
  await writeFile(join(s.dir, 'client', 'index.html'), '<h1>Magnatte</h1>');
  await writeFile(join(s.dir, 'secret.txt'), 'secret');
});

afterAll(async () => {
  await s.fermer();
  await rm(s.dir, { recursive: true, force: true });
});

describe('HTTP', () => {
  it('sert la page d’accueil avec des en-têtes de sécurité', async () => {
    const r = await fetch(s.url('/'));
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('Magnatte');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('expose un point de santé', async () => {
    const r = await fetch(s.url(HEALTH_PATH));
    expect(await r.json()).toEqual({ statut: 'ok', horodatage: s.horloge.t });
  });

  it('refuse la traversée de dossier et les méthodes non prévues', async () => {
    const r = await fetch(s.url('/..%2Fsecret.txt'));
    expect(r.status).toBe(404);
    expect((await fetch(s.url('/'), { method: 'DELETE' })).status).toBe(405);
    expect((await fetch(s.url('/page-inconnue'))).status).toBe(404);
  });

  it('refuse un corps de requête trop gros ou mal formé', async () => {
    const client = new ClientTest(s.url);
    const r = await fetch(s.url('/api/connexion'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'x'.repeat(70_000),
    });
    expect(r.status).toBe(413);
    const m = await fetch(s.url('/api/connexion'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{pas du json',
    });
    expect(m.status).toBe(400);
    const t = await fetch(s.url('/api/connexion'), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'nom=a',
    });
    expect(t.status).toBe(415);
    expect((await client.appel('GET', '/api/inconnue')).statut).toBe(404);
  });
});

describe('WebSocket', () => {
  it('refuse une connexion sans session', async () => {
    const statut = await new Promise<number>((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${s.server.port}${WS_PATH}`);
      socket.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
      socket.once('error', () => undefined);
    });
    expect(statut).toBe(401);
  });

  it('refuse un autre chemin et une origine étrangère', async () => {
    const tentative = (chemin: string, entetes: Record<string, string>): Promise<number> =>
      new Promise((resolve) => {
        const socket = new WebSocket(`ws://127.0.0.1:${s.server.port}${chemin}`, {
          headers: entetes,
        });
        socket.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
        socket.once('error', () => undefined);
      });
    expect(await tentative('/autre', {})).toBe(404);
    expect(await tentative(WS_PATH, { Origin: 'https://evil.example' })).toBe(403);
  });
});
