import { fileURLToPath } from 'node:url';
import { createRegistry, getNumber, VARIABLE_DEFINITIONS } from '@magnatte/shared';
import { startGameServer } from './app.js';

const registry = createRegistry(VARIABLE_DEFINITIONS);

const envPort = process.env['PORT'];
const port = envPort !== undefined ? Number(envPort) : getNumber(registry, 'systeme.port');
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`Port invalide : « ${envPort ?? ''} ».`);
  process.exit(1);
}
// Boucle locale par défaut : le tunnel Cloudflare se connecte en local, rien n'est exposé au réseau.
const host = process.env['HOST'] ?? '127.0.0.1';
const clientDir = fileURLToPath(new URL('../../client/dist', import.meta.url));

try {
  const server = await startGameServer({ registry, clientDir, port, host });
  console.log(`Magnatte : serveur démarré sur http://${host}:${server.port}`);
  const stop = (): void => {
    console.log('Arrêt du serveur…');
    void server.close().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;
  console.error(
    code === 'EADDRINUSE'
      ? `Le port ${port} est déjà utilisé : le jeu tourne peut-être déjà.`
      : `Impossible de démarrer le serveur : ${String(error)}`,
  );
  process.exit(1);
}
