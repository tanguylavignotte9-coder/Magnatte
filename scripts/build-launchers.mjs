// Compile les deux lanceurs Windows (Go) depuis n'importe quel système, à la racine du projet.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const lanceurs = [
  { paquet: './cmd/jeu', sortie: 'Magnatte-Jeu.exe' },
  { paquet: './cmd/tunnel', sortie: 'Magnatte-Tunnel.exe' },
];

const environnement = { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0' };

for (const { paquet, sortie } of lanceurs) {
  console.log(`Compilation de ${sortie}…`);
  const resultat = spawnSync(
    'go',
    ['build', '-trimpath', '-ldflags', '-s -w', '-o', join(racine, sortie), paquet],
    { cwd: join(racine, 'launchers'), env: environnement, stdio: 'inherit' },
  );
  if (resultat.error?.code === 'ENOENT') {
    console.error(
      'Go est introuvable : installez Go (https://go.dev/dl/) pour compiler les lanceurs.',
    );
    process.exit(1);
  }
  if (resultat.status !== 0) process.exit(resultat.status ?? 1);
}
console.log('Lanceurs générés à la racine du projet.');
