import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startGameServer, type GameServer, type GameServerOptions } from './app.js';
import { silencieux } from './journalisation.js';

/** Utilitaires partagés par les tests d'intégration du serveur. */

export const PRESETS_USINE = fileURLToPath(new URL('../../../presets', import.meta.url));

export interface ServeurTest {
  server: GameServer;
  dir: string;
  url: (chemin: string) => string;
  horloge: { t: number };
  fermer: () => Promise<void>;
}

export async function demarrerTest(
  options: Partial<GameServerOptions> & { dir?: string } = {},
): Promise<ServeurTest> {
  const dir = options.dir ?? (await mkdtemp(join(tmpdir(), 'magnatte-srv-')));
  const horloge = { t: Date.UTC(2026, 0, 15, 11, 30, 5) };
  const server = await startGameServer({
    clientDir: join(dir, 'client'),
    dataDir: dir,
    presetsDir: PRESETS_USINE,
    port: 0,
    host: '127.0.0.1',
    now: () => horloge.t,
    log: silencieux,
    boucle: false,
    afficherCode: () => undefined,
    ...options,
  });
  return {
    server,
    dir,
    horloge,
    url: (chemin) => `http://127.0.0.1:${server.port}${chemin}`,
    fermer: async () => {
      await server.close();
      if (options.dir === undefined) await rm(dir, { recursive: true, force: true });
    },
  };
}

/** Client HTTP minimal qui garde le cookie de session. */
export class ClientTest {
  cookie = '';
  constructor(private readonly base: (chemin: string) => string) {}

  async appel(
    methode: 'GET' | 'POST',
    chemin: string,
    corps?: unknown,
  ): Promise<{ statut: number; json: Record<string, unknown> & unknown[]; entetes: Headers }> {
    const reponse = await fetch(this.base(chemin), {
      method: methode,
      headers: {
        ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(this.cookie === '' ? {} : { Cookie: this.cookie }),
      },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const pose = reponse.headers.get('set-cookie');
    if (pose !== null) this.cookie = pose.split(';')[0] ?? '';
    const texte = await reponse.text();
    return {
      statut: reponse.status,
      json: (texte === '' || (!texte.startsWith('{') && !texte.startsWith('['))
        ? {}
        : JSON.parse(texte)) as Record<string, unknown> & unknown[],
      entetes: reponse.headers,
    };
  }
}
