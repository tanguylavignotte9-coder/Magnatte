import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  HEALTH_PATH,
  MAX_CLIENT_MESSAGE_BYTES,
  WS_PATH,
  formatParisTime,
  getNumber,
  parseClientMessage,
  type HealthResponse,
  type Registry,
  type ServerMessage,
} from '@magnatte/shared';
import { readStaticFile } from './static.js';
import { rawDataToString } from './ws-data.js';

export interface GameServerOptions {
  registry: Registry;
  /** Dossier du client buildé (packages/client/dist). */
  clientDir: string;
  port: number;
  host: string;
  /** Horloge injectée (millisecondes depuis l'époque Unix). */
  now?: () => number;
}

export interface GameServer {
  port: number;
  close: () => Promise<void>;
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS });
  res.end(JSON.stringify(body));
}

function sendText(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
  res.end(text);
}

export async function startGameServer(options: GameServerOptions): Promise<GameServer> {
  const { registry, clientDir, port, host } = options;
  const now = options.now ?? Date.now;
  const clients = new Set<WebSocket>();

  const handleHttp = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Méthode non autorisée.');
      return;
    }
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path === HEALTH_PATH) {
      const body: HealthResponse = { statut: 'ok', horodatage: now() };
      sendJson(res, 200, body);
      return;
    }
    const file = await readStaticFile(clientDir, path);
    if (file === null) {
      const exists = path === '/' ? await readStaticFile(clientDir, '/index.html') : null;
      sendText(
        res,
        path === '/' && exists === null ? 503 : 404,
        path === '/' && exists === null
          ? 'Le client n’est pas construit : lancez « npm run build ».'
          : 'Page introuvable.',
      );
      return;
    }
    res.writeHead(200, {
      'Content-Type': file.contentType,
      'Cache-Control': path === '/' || path.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
      ...SECURITY_HEADERS,
    });
    res.end(req.method === 'HEAD' ? undefined : file.body);
  };

  const httpServer: Server = createServer((req, res) => {
    handleHttp(req, res).catch(() => sendText(res, 500, 'Erreur interne du serveur.'));
  });

  const wss = new WebSocketServer({
    server: httpServer,
    path: WS_PATH,
    maxPayload: MAX_CLIENT_MESSAGE_BYTES,
  });

  const send = (socket: WebSocket, message: ServerMessage): void => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };
  const timeMessage = (): ServerMessage => {
    const instant = now();
    return { type: 'heure', horodatage: instant, ...formatParisTime(instant) };
  };

  wss.on('connection', (socket) => {
    clients.add(socket);
    socket.on('close', () => clients.delete(socket));
    socket.on('error', () => socket.terminate());
    socket.on('message', (data, isBinary) => {
      if (isBinary) return;
      const message = parseClientMessage(rawDataToString(data));
      if (message?.type === 'ping') send(socket, { type: 'pong' });
    });
    send(socket, timeMessage());
  });

  // L'intervalle est relu à chaque tour : une modification s'applique au tick suivant.
  let timer: NodeJS.Timeout | undefined;
  const scheduleBroadcast = (): void => {
    const seconds = getNumber(registry, 'systeme.intervalle_heure');
    timer = setTimeout(() => {
      const message = timeMessage();
      for (const client of clients) send(client, message);
      scheduleBroadcast();
    }, seconds * 1000);
  };
  scheduleBroadcast();

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => resolve());
  });

  return {
    port: (httpServer.address() as AddressInfo).port,
    close: async () => {
      if (timer !== undefined) clearTimeout(timer);
      for (const client of clients) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}
