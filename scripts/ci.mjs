// Enchaîne exactement les commandes de .github/workflows/ci.yml, dans le même ordre.
import { spawnSync } from 'node:child_process';

const etapes = [
  { nom: 'Installation', cmd: 'npm ci' },
  { nom: 'Lint', cmd: 'npm run lint' },
  { nom: 'Formatage', cmd: 'npm run format:check' },
  { nom: 'Typecheck', cmd: 'npm run typecheck' },
  { nom: 'Tests', cmd: 'npm test' },
  { nom: 'Build', cmd: 'npm run build' },
  { nom: 'Lanceurs (Go)', cmd: 'go vet ./... && go test ./...', cwd: 'launchers' },
];

for (const { nom, cmd, cwd } of etapes) {
  console.log(`\n=== ${nom} : ${cmd}`);
  const debut = Date.now();
  const r = spawnSync(cmd, { shell: true, stdio: 'inherit', cwd });
  const duree = ((Date.now() - debut) / 1000).toFixed(1);
  if (r.status !== 0) {
    console.error(`\n✗ Étape « ${nom} » en échec (${duree} s).`);
    process.exit(r.status ?? 1);
  }
  console.log(`✓ ${nom} (${duree} s)`);
}
console.log('\nCI locale : tout est vert.');
