// Banc d'essai : simule le monde de façon accélérée et écrit un rapport Markdown dans rapports/.
// Usage : npm run bench -- --graines 1,2,3 --jours 90 --budget 15 [--arret-si famine,faillites-producteurs=0.15,import-bien] [--etat-tous 3]
// L'état intermédiaire est écrit dans <sortie>/etat-intermediaire.json ; le run s'arrête de lui-même quand une condition est franchie.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import {
  SEUILS_MESURE,
  type Etat,
  compilerParams,
  deserialiser,
  lancerBanc,
  lireConditions,
  rapportMarkdown,
} from '@magnatte/simulation';
import { installerTraceFichier } from './trace-fichier.js';

function option(nom: string, defaut: string): string {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? (process.argv[i + 1] ?? defaut) : defaut;
}

const graines = option('graines', '1,2,3').split(',').map(Number);
const jours = Number(option('jours', '90'));
const budgetMinutes = Number(option('budget', '15'));
const dossier = option('sortie', 'rapports');
if (graines.some((g) => !Number.isInteger(g)) || !(jours > 0) || !(budgetMinutes > 0)) {
  console.error(
    'Paramètres invalides. Exemple : npm run bench -- --graines 1,2,3 --jours 90 --budget 15',
  );
  process.exit(1);
}

console.log(
  `Banc d'essai : graines ${graines.join(', ')}, ${jours} jours, budget ${budgetMinutes} min`,
);
// Variables modifiées pour cette exécution : --var identifiant=valeur (répétable), sans toucher au registre du jeu.
let registre = createRegistry(VARIABLE_DEFINITIONS);
process.argv.forEach((a, i) => {
  if (a !== '--var') return;
  const [id, valeur] = (process.argv[i + 1] ?? '').split('=');
  registre = setValue(registre, id ?? '', Number(valeur));
  console.log(`  variable ${id} = ${valeur}`);
});
// Accélération de la croissance des villes : multiplie les taux de croissance et de déclin (approximation de la seule dynamique de croissance).
const acceleration = Number(option('acceleration-croissance', '1'));
if (!(acceleration >= 1)) {
  console.error('--acceleration-croissance doit valoir au moins 1.');
  process.exit(1);
}
if (acceleration > 1) {
  for (const id of ['population.taux_croissance_max', 'population.taux_declin_max']) {
    const definition = VARIABLE_DEFINITIONS.find((d) => d.id === id);
    registre = setValue(
      registre,
      id,
      Math.min(definition?.max ?? Infinity, Number(registre.values[id]) * acceleration),
    );
    console.log(
      `  variable ${id} = ${String(registre.values[id])} (accélération ×${acceleration})`,
    );
  }
}
// Point de départ chaud (--depuis rapports/chaud) : l'état du jour 60 de chaque graine, produit par `npm run chaud`.
const depuis = option('depuis', '');
const etatsInitiaux = new Map<number, Etat>();
if (depuis !== '') {
  for (const g of graines) {
    const fichier = join(depuis, `graine-${g}.json`);
    if (!existsSync(fichier)) {
      console.error(`Point chaud absent : ${fichier} (lancer npm run chaud -- --graine ${g}).`);
      process.exit(1);
    }
    etatsInitiaux.set(g, deserialiser(readFileSync(fichier, 'utf8')));
  }
  console.log(`  départ chaud depuis ${depuis}`);
}
const conditions = lireConditions(option('arret-si', ''));
const etatTous = Number(option('etat-tous', '3'));
mkdirSync(dossier, { recursive: true });
const finTrace = installerTraceFichier();
const resultat = lancerBanc(compilerParams(registre.values), {
  seuils: { ...SEUILS_MESURE, accelerationCroissance: acceleration },
  graines,
  etatsInitiaux,
  jours,
  budgetMs: budgetMinutes * 60_000,
  maintenant: () => performance.now(),
  origineMs: Date.UTC(2026, 0, 1),
  arretSi: conditions,
  etatTousJours: etatTous,
  surEtat: (inst, arret) => {
    writeFileSync(
      join(dossier, 'etat-intermediaire.json'),
      JSON.stringify({ ...inst, arret }, null, 1),
      'utf8',
    );
    if (arret !== null)
      console.log(`  ARRÊT au jour ${inst.jour} (graine ${inst.graine}) : ${arret}`);
  },
  surProgres: (m) => console.log(`  ${m}`),
});
finTrace();
const maintenant = new Date();
for (const a of resultat.arrets)
  console.log(
    `Arrêté au jour ${a.jour} (graine ${a.graine}, ${(a.tempsMs / 1000).toFixed(0)} s réelles) pour le critère ${a.raison}`,
  );
const rapport = rapportMarkdown(resultat, jours, maintenant.toISOString());
mkdirSync(dossier, { recursive: true });
const fichier = join(dossier, `banc-${maintenant.toISOString().replace(/[:.]/g, '-')}.md`);
writeFileSync(fichier, rapport, 'utf8');
writeFileSync(join(dossier, 'dernier.md'), rapport, 'utf8');
console.log(
  `Terminé en ${(resultat.tempsMs / 1000).toFixed(1)} s${resultat.budgetAtteint ? ' (budget atteint : rapport partiel)' : ''}.`,
);
console.log(`Rapport : ${fichier}`);
