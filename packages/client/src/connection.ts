import {
  WS_PATH,
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from '@magnatte/shared';

export type ConnectionState = 'connexion' | 'connecte' | 'deconnecte';

/** URL WebSocket du serveur qui a servi la page (ws en HTTP, wss en HTTPS, donc via le tunnel). */
export function webSocketUrl(location: { protocol: string; host: string }): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}${WS_PATH}`;
}

/** Délai de reconnexion : 1 s, 2 s, 4 s… plafonné à 15 s. */
export function reconnectDelayMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 15_000);
}

const PING_INTERVAL_MS = 15_000;
/** Sans message du serveur pendant ce délai, la connexion est considérée comme morte. */
const SILENCE_LIMIT_MS = 10_000;

export interface ConnectionHandlers {
  onState: (state: ConnectionState) => void;
  onMessage: (message: ServerMessage) => void;
}

export interface Connexion {
  arreter: () => void;
  /** Envoie un message ; `false` si la connexion n'est pas ouverte. */
  envoyer: (message: ClientMessage) => boolean;
}

/** Connexion WebSocket avec reconnexion automatique et détection de coupure silencieuse. */
export function connect(url: string, handlers: ConnectionHandlers): Connexion {
  let attempt = 0;
  let arrete = false;
  let courant: WebSocket | undefined;

  const open = (): void => {
    handlers.onState('connexion');
    const socket = new WebSocket(url);
    courant = socket;
    let lastSeen = Date.now();
    let watchdog: number | undefined;

    socket.addEventListener('open', () => {
      attempt = 0;
      lastSeen = Date.now();
      handlers.onState('connecte');
      watchdog = window.setInterval(() => {
        if (Date.now() - lastSeen > SILENCE_LIMIT_MS) socket.close();
        else if (Date.now() - lastSeen > PING_INTERVAL_MS / 3) {
          socket.send(JSON.stringify({ type: 'ping' }));
        }
      }, 3000);
    });
    socket.addEventListener('message', (event: MessageEvent<unknown>) => {
      lastSeen = Date.now();
      if (typeof event.data !== 'string') return;
      const message = parseServerMessage(event.data);
      if (message !== null) handlers.onMessage(message);
    });
    socket.addEventListener('close', () => {
      window.clearInterval(watchdog);
      if (arrete) return;
      handlers.onState('deconnecte');
      window.setTimeout(() => {
        if (!arrete) open();
      }, reconnectDelayMs(attempt++));
    });
  };

  open();
  return {
    arreter: () => {
      arrete = true;
      courant?.close();
    },
    envoyer: (message) => {
      if (courant?.readyState !== WebSocket.OPEN) return false;
      courant.send(JSON.stringify(message));
      return true;
    },
  };
}
