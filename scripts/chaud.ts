// Point de départ chaud : simule une graine jusqu'au jour N (60 par défaut, après le transitoire du stock initial)
// et écrit l'état sérialisé dans rapports/chaud/graine-<g>.json. Les bancs d'essai repartent de ce fichier (--depuis).
// Usage : npm run chaud -- --graine 1 [--jours 60] [--sortie rapports/chaud]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import { compilerParams, creerMonde, serialiser, step } from '@magnatte/simulation';

const opt = (n: string, d: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? (process.argv[i + 1] ?? d) : d;
};
let reg = createRegistry(VARIABLE_DEFINITIONS);
process.argv.forEach((a, i) => {
  if (a !== '--var') return;
  const [id, v] = (process.argv[i + 1] ?? '').split('=');
  reg = setValue(reg, id ?? '', Number(v));
});
const p = compilerParams(reg.values);
const graine = Number(opt('graine', '1'));
const jours = Number(opt('jours', '60'));
const dossier = opt('sortie', 'rapports/chaud');
const debut = performance.now();
const e = creerMonde(graine, p, Date.UTC(2026, 0, 1));
for (let t = 0; t < jours * 1440; t++) step(e, p);
mkdirSync(dossier, { recursive: true });
writeFileSync(join(dossier, `graine-${graine}.json`), serialiser(e), 'utf8');
console.log(
  `graine ${graine} : état du jour ${jours} écrit en ${((performance.now() - debut) / 1000).toFixed(0)} s`,
);
