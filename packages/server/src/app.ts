import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { join } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  HEALTH_PATH,
  MAX_CLIENT_MESSAGE_BYTES,
  VARIABLE_DEFINITIONS,
  WS_PATH,
  formatParisTime,
  getNumber,
  parseClientMessage,
  type HealthResponse,
  type Registry,
  type ServerMessage,
  type VariableDefinition,
} from '@magnatte/shared';
import { creerApi } from './api.js';
import { Comptes } from './comptes.js';
import { ouvrirBase, type Base } from './db.js';
import {
  ENTETES_SECURITE,
  envoyerJson,
  envoyerTexte,
  jetonDeSession,
  origineAutorisee,
} from './http-utils.js';
import { CodeInitialisation } from './initialisation.js';
import { consoleServeur, type SortieLog } from './journalisation.js';
import { Limiteur } from './limiteur.js';
import { Moteur } from './moteur.js';
import { readStaticFile } from './static.js';
import { chargerRegistre } from './variables-store.js';
import { rawDataToString } from './ws-data.js';

export interface GameServerOptions {
  /** Dossier du client buildé (packages/client/dist). */
  clientDir: string;
  /** Dossier des données (base SQLite, copies). `:memory:` pour une base en mémoire (tests). */
  dataDir: string;
  /** Dossier des presets d'usine (fichiers JSON, lecture seule). */
  presetsDir: string;
  /** Port ; peut valoir 0 (libre) et peut être déterminé par une variable : voir `choisirPort`. */
  port: number | ((registre: Registry) => number);
  host: string;
  /** Horloge injectée (millisecondes depuis l'époque Unix). */
  now?: () => number;
  definitions?: readonly VariableDefinition[];
  log?: SortieLog;
  /** Faux dans les tests : les ticks sont alors déclenchés à la main (`server.moteur.tick()`). */
  boucle?: boolean;
  /** Affichage du code d'initialisation (console par défaut). */
  afficherCode?: (code: string) => void;
}

export interface GameServer {
  port: number;
  moteur: Moteur;
  comptes: Comptes;
  codeInit: CodeInitialisation;
  db: Base;
  close: () => Promise<void>;
}

function afficherCodeConsole(code: string): void {
  const lignes = [
    'PREMIER LANCEMENT : aucun compte n’existe.',
    'Code d’initialisation (usage unique) pour créer le compte administrateur :',
    '',
    `      ${code}`,
    '',
    'Ouvrez la page d’accueil du jeu et saisissez ce code. Ne le partagez avec personne.',
  ];
  const largeur = Math.max(...lignes.map((l) => l.length)) + 4;
  console.log(`\n${'='.repeat(largeur)}`);
  for (const l of lignes) console.log(`  ${l}`);
  console.log(`${'='.repeat(largeur)}\n`);
}

export async function startGameServer(options: GameServerOptions): Promise<GameServer> {
  const { clientDir, host } = options;
  const now = options.now ?? Date.now;
  const log = options.log ?? consoleServeur;
  const definitions = options.definitions ?? VARIABLE_DEFINITIONS;

  const enMemoire = options.dataDir === ':memory:';
  const fichierBase = enMemoire ? ':memory:' : join(options.dataDir, 'magnatte.db');
  const db = ouvrirBase(fichierBase);
  const registre = chargerRegistre(db, definitions, (m) => log.erreur(m));
  const moteur = new Moteur({
    db,
    fichierBase: enMemoire ? null : fichierBase,
    dossierCopies: join(options.dataDir, 'sauvegardes'),
    registre,
    maintenant: now,
    log,
  });
  const lire = (id: string): number => getNumber(moteur.registre, id);

  const comptes = new Comptes(
    db,
    {
      motDePasseMin: () => lire('systeme.mot_de_passe_min'),
      dureeSessionMs: () => lire('systeme.duree_session') * 3_600_000,
    },
    now,
  );
  const codeInit = new CodeInitialisation();
  if (comptes.nombre() === 0) (options.afficherCode ?? afficherCodeConsole)(codeInit.generer());

  const echecsMax = (): number => lire('systeme.connexion_essais_max');
  const fenetre = (): number => lire('systeme.connexion_fenetre') * 60_000;
  const limiteConnexion = new Limiteur(echecsMax, fenetre, now);
  const limiteInitialisation = new Limiteur(echecsMax, fenetre, now);
  const limiteCreation = new Limiteur(
    () => lire('systeme.creation_compte_max'),
    () => 3_600_000,
    now,
  );

  const sockets = new Map<WebSocket, number>();
  const joueursConnectes = (): number => new Set(sockets.values()).size;
  const fermerConnexions = (compteId: number): void => {
    for (const [socket, id] of sockets) if (id === compteId) socket.terminate();
  };

  const api = creerApi({
    db,
    comptes,
    codeInit,
    moteur,
    dossierPresets: options.presetsDir,
    maintenant: now,
    log,
    limiteConnexion,
    limiteInitialisation,
    limiteCreation,
    joueursConnectes,
    fermerConnexions,
  });

  const handleHttp = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    if (await api(req, res, path, url.searchParams)) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      envoyerTexte(res, 405, 'Méthode non autorisée.');
      return;
    }
    if (path === HEALTH_PATH) {
      const body: HealthResponse = { statut: 'ok', horodatage: now() };
      envoyerJson(res, 200, body);
      return;
    }
    const file = await readStaticFile(clientDir, path);
    if (file === null) {
      const exists = path === '/' ? await readStaticFile(clientDir, '/index.html') : null;
      envoyerTexte(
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
      ...ENTETES_SECURITE,
    });
    res.end(req.method === 'HEAD' ? undefined : file.body);
  };

  const httpServer: Server = createServer((req, res) => {
    handleHttp(req, res).catch((erreur: unknown) => {
      log.erreur(`Erreur HTTP : ${String(erreur)}`);
      envoyerTexte(res, 500, 'Erreur interne du serveur.');
    });
  });

  // Le WebSocket exige une session valide : la poignée de main est refusée sinon.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_CLIENT_MESSAGE_BYTES });
  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const refuser = (statut: string): void => {
      socket.write(`HTTP/1.1 ${statut}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    if (new URL(req.url ?? '/', 'http://localhost').pathname !== WS_PATH) {
      refuser('404 Not Found');
      return;
    }
    if (!origineAutorisee(req)) {
      refuser('403 Forbidden');
      return;
    }
    const compte = comptes.compteDeSession(jetonDeSession(req));
    if (compte === null) {
      refuser('401 Unauthorized');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.set(ws, compte.id);
      ws.on('close', () => sockets.delete(ws));
      ws.on('error', () => ws.terminate());
      ws.on('message', (data, isBinary) => {
        if (isBinary) return;
        const message = parseClientMessage(rawDataToString(data));
        if (message?.type === 'ping') send(ws, { type: 'pong' });
      });
      send(ws, timeMessage());
    });
  });

  const send = (socket: WebSocket, message: ServerMessage): void => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };
  const timeMessage = (): ServerMessage => {
    const instant = now();
    return { type: 'heure', horodatage: instant, ...formatParisTime(instant) };
  };

  // L'intervalle est relu à chaque tour : une modification s'applique au tick suivant.
  let timer: NodeJS.Timeout | undefined;
  const scheduleBroadcast = (): void => {
    timer = setTimeout(
      () => {
        const message = timeMessage();
        for (const client of sockets.keys()) send(client, message);
        comptes.purgerSessions();
        limiteConnexion.purger();
        scheduleBroadcast();
      },
      lire('systeme.intervalle_heure') * 1000,
    );
  };
  scheduleBroadcast();

  const port = typeof options.port === 'function' ? options.port(moteur.registre) : options.port;
  try {
    await new Promise<void>((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => resolve());
    });
  } catch (erreur) {
    clearTimeout(timer);
    db.close();
    throw erreur;
  }
  if (options.boucle !== false) moteur.demarrer();

  return {
    port: (httpServer.address() as AddressInfo).port,
    moteur,
    comptes,
    codeInit,
    db,
    close: async () => {
      clearTimeout(timer);
      moteur.arreter();
      for (const client of sockets.keys()) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      db.close();
    },
  };
}
