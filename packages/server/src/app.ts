import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { readFile } from 'node:fs/promises';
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
  type CompteInfo,
  type NiveauTrace,
  type HealthResponse,
  type Registry,
  type ServerMessage,
  type VariableDefinition,
} from '@magnatte/shared';
import { creerApi } from './api.js';
import { CatalogueStore } from './catalogue-store.js';
import { Comptes } from './comptes.js';
import { ouvrirBase, type Base } from './db.js';
import {
  ENTETES_SECURITE,
  adresseClient,
  envoyerJson,
  envoyerTexte,
  jetonDeSession,
  origineAutorisee,
} from './http-utils.js';
import { CodeInitialisation } from './initialisation.js';
import { Notifications } from './notifications.js';
import { Historique } from './historique.js';
import { Jeu } from './jeu.js';
import { consoleServeur, type SortieLog } from './journalisation.js';
import { Limiteur } from './limiteur.js';
import { Moteur } from './moteur.js';
import { Trace } from './trace.js';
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
  jeu: Jeu;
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
  const pret: { moteur?: Moteur } = {};
  const registreCourant = (): Registry => pret.moteur?.registre ?? registre;
  const trace = new Trace({
    niveau: () =>
      Math.min(2, Math.max(0, getNumber(registreCourant(), 'debug.niveau_trace'))) as NiveauTrace,
    taille: () => getNumber(registreCourant(), 'debug.tampon_taille'),
  });
  const moteur = new Moteur({
    trace,
    db,
    fichierBase: enMemoire ? null : fichierBase,
    dossierCopies: join(options.dataDir, 'sauvegardes'),
    registre,
    maintenant: now,
    log,
  });
  pret.moteur = moteur;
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

  const limiteIntentions = new Limiteur(
    () => lire('systeme.intentions_max'),
    () => lire('systeme.intentions_fenetre') * 1000,
    now,
  );
  const limiteStats = new Limiteur(
    () => lire('systeme.stats_max'),
    () => lire('systeme.stats_fenetre') * 1000,
    now,
  );
  const limiteAdresse = new Limiteur(
    () => lire('systeme.requetes_adresse_max'),
    () => lire('systeme.requetes_adresse_fenetre') * 1000,
    now,
  );
  const historique = new Historique(db, {
    periode: () => lire('systeme.historique_periode'),
    seuilJours: () => lire('systeme.historique_seuil_jours'),
    retentionJours: () => lire('systeme.historique_retention_jours'),
  });
  historique.reprendre(moteur.etat);
  if (historique.compter() === 0) historique.echantillonner(moteur.etat, moteur.parametres);
  const jeu = new Jeu({
    moteur,
    db,
    maintenant: now,
    comptes: () => comptes.lister(),
    nomCompte: (id) => comptes.trouver(id)?.nom ?? null,
    limiteIntentions,
    historique,
  });
  jeu.assurerSocietes();
  const notifications = new Notifications(
    db,
    () =>
      comptes
        .lister()
        .filter((c) => c.actif)
        .map((c) => c.id),
    now,
    {
      alertesMax: () => lire('systeme.alertes_max'),
      conservees: () => lire('systeme.notifications_conservees'),
    },
  );

  const sockets = new Map<WebSocket, number>();
  /** Administrateurs abonnés au flux de trace, avec le dernier événement qui leur a été envoyé. */
  const abonnesDebug = new Map<WebSocket, number>();
  /** Jeton de session de chaque connexion : la session est revérifiée à chaque intention. */
  const jetons = new Map<WebSocket, string>();
  const joueursConnectes = (): number => new Set(sockets.values()).size;
  const fermerConnexions = (compteId: number): void => {
    for (const [socket, id] of sockets) if (id === compteId) socket.terminate();
  };

  const catalogue = new CatalogueStore(db, now);
  const api = creerApi({
    db,
    catalogue,
    comptes,
    codeInit,
    moteur,
    jeu,
    historique,
    notifications,
    limiteStats,
    dossierPresets: options.presetsDir,
    maintenant: now,
    log,
    limiteConnexion,
    limiteInitialisation,
    limiteCreation,
    joueursConnectes,
    fermerConnexions,
    trace,
  });

  /** Sauvegarde téléchargeable (admin) : copie cohérente et datée de la base, envoyée telle quelle. */
  const telechargerSauvegarde = async (
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> => {
    const compte = comptes.compteDeSession(jetonDeSession(req));
    if (compte?.role !== 'admin') {
      envoyerJson(res, compte === null ? 401 : 403, { erreur: 'Réservé aux administrateurs.' });
      return;
    }
    const nom = moteur.copierBase();
    const contenu = await readFile(join(options.dataDir, 'sauvegardes', nom));
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${nom}"`,
      'Content-Length': contenu.length,
      ...ENTETES_SECURITE,
    });
    res.end(contenu);
  };

  const handleHttp = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const adresse = `adresse:${adresseClient(req)}`;
    const attente = limiteAdresse.attente(adresse);
    if (attente > 0) {
      res.setHeader('Retry-After', String(Math.ceil(attente / 1000)));
      envoyerTexte(
        res,
        429,
        `Trop de requêtes depuis cette adresse : patientez ${Math.ceil(attente / 1000)} s.`,
      );
      return;
    }
    limiteAdresse.enregistrer(adresse);
    if (path === '/api/admin/sauvegarde' && req.method === 'GET') {
      await telechargerSauvegarde(req, res);
      return;
    }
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
    const adresse = `adresse:${adresseClient(req)}`;
    if (limiteAdresse.attente(adresse) > 0) {
      refuser('429 Too Many Requests');
      return;
    }
    limiteAdresse.enregistrer(adresse);
    const compte = comptes.compteDeSession(jetonDeSession(req));
    if (compte === null) {
      refuser('401 Unauthorized');
      return;
    }
    const jeton = jetonDeSession(req) as string;
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.set(ws, compte.id);
      jetons.set(ws, jeton);
      trace.serveur('joueur', 'ws_connexion', `Connexion WebSocket : ${compte.nom}`, {
        detail: { compte: compte.id, role: compte.role, connectes: joueursConnectes() },
      });
      ws.on('close', () => {
        sockets.delete(ws);
        jetons.delete(ws);
        abonnesDebug.delete(ws);
        trace.serveur('joueur', 'ws_deconnexion', `Déconnexion WebSocket : ${compte.nom}`, {
          detail: { compte: compte.id, connectes: joueursConnectes() },
        });
      });
      ws.on('error', () => ws.terminate());
      ws.on('message', (data, isBinary) => {
        if (isBinary) return;
        const message = parseClientMessage(rawDataToString(data));
        if (message?.type === 'ping') send(ws, { type: 'pong' });
        else if (message?.type === 'intention') intention(ws, message.id, message.intention);
        else if (message?.type === 'debug') abonnerDebug(ws, message.abonne);
      });
      envoyerEtatInitial(ws, compte);
    });
  });

  const send = (socket: WebSocket, message: ServerMessage): void => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };
  /** Tout ce qu'il faut au client pour (re)trouver son état complet : monde, règles, marchés, société. */
  const envoyerEtatInitial = (ws: WebSocket, compte: CompteInfo): void => {
    try {
      jeu.assurerSociete(compte);
      send(ws, timeMessage());
      send(ws, { type: 'monde', monde: jeu.monde() });
      send(ws, { type: 'regles', regles: jeu.regles() });
      send(ws, { type: 'marches', tick: moteur.etat.tick, valeurs: jeu.valeursMarches() });
      send(ws, { type: 'joueur', joueur: jeu.etatJoueur(compte.id) });
      send(ws, { type: 'vehicules', tick: moteur.etat.tick, vehicules: jeu.vehiculesVisibles() });
      send(ws, { type: 'flux', tick: moteur.etat.tick, liaisons: jeu.fluxNegociants() });
      send(ws, {
        type: 'notifications',
        nonLues: notifications.nonLues(compte.id),
        derniere: null,
      });
    } catch (erreur) {
      log.erreur(`Envoi de l’état initial impossible : ${String(erreur)}`);
    }
  };

  const envoyerNotifications = (compteId: number): void => {
    const nonLues = notifications.nonLues(compteId);
    const derniere = notifications.liste(compteId, 1)[0]?.message ?? null;
    const message: ServerMessage = { type: 'notifications', nonLues, derniere };
    for (const [client, id] of sockets) if (id === compteId) send(client, message);
  };

  const envoyerJoueur = (compteId: number): void => {
    const message: ServerMessage = { type: 'joueur', joueur: jeu.etatJoueur(compteId) };
    for (const [client, id] of sockets) if (id === compteId) send(client, message);
  };

  /** Abonnement au flux de trace : la session est revérifiée côté serveur, seul un administrateur est servi. */
  const abonnerDebug = (ws: WebSocket, abonne: boolean): void => {
    const compte = comptes.compteDeSession(jetons.get(ws));
    if (compte === null) {
      ws.terminate();
      return;
    }
    if (compte.role !== 'admin') {
      trace.serveur(
        'joueur',
        'debug_refuse',
        `Abonnement Debug refusé : ${compte.nom} n’est pas administrateur`,
        {
          gravite: 'avertissement',
          detail: { compte: compte.id },
        },
      );
      return;
    }
    if (!abonne) {
      abonnesDebug.delete(ws);
      return;
    }
    abonnesDebug.set(ws, trace.dernier);
    send(ws, {
      type: 'debug',
      evenements: trace.recents(lire('debug.page_historique')),
      etat: trace.etat(),
    });
  };

  const diffuserDebug = (): void => {
    for (const [ws, dernier] of abonnesDebug) {
      if (ws.readyState !== ws.OPEN) {
        abonnesDebug.delete(ws);
        continue;
      }
      const evenements = trace.depuis(dernier, lire('debug.lot_diffusion'));
      const etat = trace.etat();
      if (evenements.length === 0 && dernier === etat.dernierId) continue;
      abonnesDebug.set(
        ws,
        evenements.length > 0
          ? (evenements[evenements.length - 1] as { id: number }).id
          : etat.dernierId,
      );
      send(ws, { type: 'debug', evenements, etat });
    }
  };

  const intention = (ws: WebSocket, id: number, demande: Parameters<Jeu['traiter']>[1]): void => {
    // La session doit rester valide : une session fermée ou un compte désactivé n'agit plus.
    const compte = comptes.compteDeSession(jetons.get(ws));
    if (compte === null) {
      ws.terminate();
      return;
    }
    const reponse = jeu.traiter(compte, demande);
    trace.serveur(
      'joueur',
      reponse.ok ? 'intention_acceptee' : 'intention_refusee',
      `${compte.nom} : « ${demande.action} » ${reponse.ok ? 'acceptée' : `refusée (${reponse.erreur})`}`,
      {
        gravite: reponse.ok ? 'info' : 'avertissement',
        detail: {
          compte: compte.id,
          intention: demande,
          ...(reponse.ok ? { message: reponse.message } : { erreur: reponse.erreur }),
        },
      },
    );
    if (!reponse.ok) {
      send(ws, { type: 'accuse', id, ok: false, erreur: reponse.erreur });
      return;
    }
    send(ws, { type: 'accuse', id, ok: true, message: reponse.message });
    envoyerJoueur(compte.id);
    if (reponse.lieu !== null) {
      const message: ServerMessage = {
        type: 'marche',
        lieu: reponse.lieu,
        valeurs: jeu.valeursMarcheLieu(reponse.lieu),
      };
      for (const client of sockets.keys()) send(client, message);
    }
  };

  // À chaque tick, chaque joueur reçoit son état ; à chaque calcul économique, tout le monde reçoit les marchés.
  let dernierVehicules = '';
  let dernierFlux = '';
  let dernieresRegles = '';
  moteur.surTick = (): void => {
    try {
      diffuserDebug();
    } catch (erreur) {
      log.erreur(`Debug : diffusion impossible : ${String(erreur)}`);
    }
    try {
      historique.apresTick(moteur.etat, moteur.parametres);
    } catch (erreur) {
      log.erreur(`Historique : échantillon impossible : ${String(erreur)}`);
    }
    let touches = new Set<number>();
    try {
      touches = notifications.integrer(moteur.etat, moteur.parametres);
    } catch (erreur) {
      log.erreur(`Notifications : intégration impossible : ${String(erreur)}`);
    }
    if (sockets.size === 0) return;
    for (const id of touches) envoyerNotifications(id);
    // Véhicules et flux : envoyés à tous seulement quand ils changent (le client interpole entre-temps).
    const vehicules = jeu.vehiculesVisibles();
    const jsonVehicules = JSON.stringify(vehicules);
    if (jsonVehicules !== dernierVehicules) {
      dernierVehicules = jsonVehicules;
      const message: ServerMessage = { type: 'vehicules', tick: moteur.etat.tick, vehicules };
      for (const client of sockets.keys()) send(client, message);
    }
    const flux = jeu.fluxNegociants();
    const jsonFlux = JSON.stringify(flux);
    if (jsonFlux !== dernierFlux) {
      dernierFlux = jsonFlux;
      const message: ServerMessage = { type: 'flux', tick: moteur.etat.tick, liaisons: flux };
      for (const client of sockets.keys()) send(client, message);
    }
    const aJour = new Set<number>();
    for (const id of sockets.values()) {
      if (aJour.has(id)) continue;
      aJour.add(id);
      envoyerJoueur(id);
    }
    if (moteur.etat.tick % Math.max(1, Math.round(lire('systeme.diffusion_marches'))) === 0) {
      const message: ServerMessage = {
        type: 'marches',
        tick: moteur.etat.tick,
        valeurs: jeu.valeursMarches(),
      };
      for (const client of sockets.keys()) send(client, message);
    }
    // Les règles ne sont renvoyées que si une variable les a modifiées (elles pèsent plus de la moitié du trafic sinon).
    const regles: ServerMessage = { type: 'regles', regles: jeu.regles() };
    const jsonRegles = JSON.stringify(regles);
    if (jsonRegles !== dernieresRegles) {
      dernieresRegles = jsonRegles;
      for (const client of sockets.keys()) send(client, regles);
    }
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
    jeu,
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
