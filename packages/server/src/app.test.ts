import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  VARIABLE_DEFINITIONS,
  WS_PATH,
  createRegistry,
  parseServerMessage,
  setValue,
  type ServerMessage,
} from '@magnatte/shared';
import { startGameServer, type GameServer } from './app.js';
import { rawDataToString } from './ws-data.js';

let dir: string;
let server: GameServer;
const FIXED_NOW = Date.UTC(2026, 0, 15, 11, 30, 5);

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'magnatte-'));
  await mkdir(join(dir, 'client'));
  await writeFile(join(dir, 'client', 'index.html'), '<h1>Magnatte</h1>');
  await writeFile(join(dir, 'secret.txt'), 'secret');
  const registry = setValue(createRegistry(VARIABLE_DEFINITIONS), 'systeme.intervalle_heure', 1);
  server = await startGameServer({
    registry,
    clientDir: join(dir, 'client'),
    port: 0,
    host: '127.0.0.1',
    now: () => FIXED_NOW,
  });
});

afterAll(async () => {
  await server.close();
  await rm(dir, { recursive: true, force: true });
});

const url = (path: string) => `http://127.0.0.1:${server.port}${path}`;

function open(): Promise<{ socket: WebSocket; messages: ServerMessage[] }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}${WS_PATH}`);
    const messages: ServerMessage[] = [];
    socket.on('message', (data) => {
      const message = parseServerMessage(rawDataToString(data));
      if (message !== null) messages.push(message);
    });
    socket.once('open', () => resolve({ socket, messages }));
    socket.once('error', reject);
  });
}

const waitFor = async (predicate: () => boolean): Promise<void> => {
  for (let i = 0; i < 100 && !predicate(); i++) await new Promise((r) => setTimeout(r, 20));
  expect(predicate()).toBe(true);
};

describe('WebSocket', () => {
  it('envoie l’heure de Paris à la connexion et répond au ping par un pong', async () => {
    const { socket, messages } = await open();
    await waitFor(() => messages.length >= 1);
    expect(messages[0]).toMatchObject({ type: 'heure', heure: '12:30:05' });
    socket.send(JSON.stringify({ type: 'ping' }));
    await waitFor(() => messages.some((m) => m.type === 'pong'));
    socket.close();
  });

  it('ignore les messages invalides sans fermer la connexion', async () => {
    const { socket, messages } = await open();
    socket.send('pas du json');
    socket.send(JSON.stringify({ type: 'ping' }));
    await waitFor(() => messages.some((m) => m.type === 'pong'));
    expect(socket.readyState).toBe(WebSocket.OPEN);
    socket.close();
  });

  it('ferme la connexion si le message dépasse la taille autorisée', async () => {
    const { socket } = await open();
    const closed = new Promise<number>((resolve) => socket.once('close', resolve));
    socket.send('x'.repeat(5000));
    expect(await closed).toBe(1009);
  });

  it('diffuse l’heure périodiquement', async () => {
    const { socket, messages } = await open();
    await waitFor(() => messages.filter((m) => m.type === 'heure').length >= 2);
    socket.close();
  });
});

describe('HTTP', () => {
  it('expose la santé', async () => {
    const res = await fetch(url('/sante'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ statut: 'ok', horodatage: FIXED_NOW });
  });

  it('sert le client', async () => {
    const res = await fetch(url('/'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('Magnatte');
  });

  it('refuse la traversée de dossier et répond 404 en français', async () => {
    const res = await fetch(url('/..%2Fsecret.txt'));
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('Page introuvable.');
  });

  it('refuse les méthodes autres que GET', async () => {
    expect((await fetch(url('/'), { method: 'POST' })).status).toBe(405);
  });
});

describe('client absent', () => {
  it('répond 503 avec un message clair', async () => {
    const empty = await startGameServer({
      registry: createRegistry(VARIABLE_DEFINITIONS),
      clientDir: join(dir, 'inexistant'),
      port: 0,
      host: '127.0.0.1',
    });
    const res = await fetch(`http://127.0.0.1:${empty.port}/`);
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('npm run build');
    await empty.close();
  });
});
