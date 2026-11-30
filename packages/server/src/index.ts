import { fileURLToPath } from 'node:url';
import { getNumber } from '@magnatte/shared';

// node:sqlite est stable pour notre usage mais Node l'annonce « expérimental » : on masque ce seul avertissement.
process.removeAllListeners('warning');
process.on('warning', (avertissement) => {
  if (!avertissement.message.includes('SQLite'))
    console.error(`${avertissement.name}: ${avertissement.message}`);
});
const { startGameServer } = await import('./app.js');

const clientDir = fileURLToPath(new URL('../../client/dist', import.meta.url));
const dataDir =
  process.env['MAGNATTE_DATA'] ?? fileURLToPath(new URL('../../../data', import.meta.url));
const presetsDir = fileURLToPath(new URL('../../../presets', import.meta.url));
// Boucle locale par défaut : le tunnel Cloudflare se connecte en local, rien n'est exposé au réseau.
const host = process.env['HOST'] ?? '127.0.0.1';

const envPort = process.env['PORT'];
if (
  envPort !== undefined &&
  (!Number.isInteger(Number(envPort)) || Number(envPort) < 0 || Number(envPort) > 65535)
) {
  console.error(`Port invalide : « ${envPort} ».`);
  process.exit(1);
}

try {
  const server = await startGameServer({
    clientDir,
    dataDir,
    presetsDir,
    host,
    port: (registre) =>
      envPort !== undefined ? Number(envPort) : getNumber(registre, 'systeme.port'),
  });
  console.log(
    `Magnatte : serveur démarré sur http://${host}:${server.port} (données : ${dataDir}).`,
  );
  let arret = false;
  const stop = (): void => {
    if (arret) return;
    arret = true;
    console.log('Arrêt du serveur…');
    void server.close().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;
  console.error(
    code === 'EADDRINUSE'
      ? 'Le port est déjà utilisé : le jeu tourne peut-être déjà.'
      : `Impossible de démarrer le serveur : ${String(error)}`,
  );
  process.exit(1);
}
