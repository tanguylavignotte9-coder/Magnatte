// Laboratoire de diagnostic (hors CI) : un micro-scénario court et isolé, une hypothèse à la fois.
// Usage : npm run labo -- --nom H1-base --jours 30 --graine 1 [--var id=valeur ...]
// Le scénario s'arrête de lui-même au bout de `--budget` secondes (60 par défaut) et affiche un résumé compact.
import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import { compilerParams, lancerBanc } from '@magnatte/simulation';
import { installerTraceFichier } from './trace-fichier.js';

function option(nom: string, defaut: string): string {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? (process.argv[i + 1] ?? defaut) : defaut;
}

const nom = option('nom', 'scenario');
const jours = Number(option('jours', '30'));
const graines = option('graine', '1').split(',').map(Number);
const budgetS = Number(option('budget', '60'));
let registre = createRegistry(VARIABLE_DEFINITIONS);
const reglages: string[] = [];
process.argv.forEach((a, i) => {
  if (a !== '--var') return;
  const [id, valeur] = (process.argv[i + 1] ?? '').split('=');
  registre = setValue(registre, id ?? '', Number(valeur));
  reglages.push(`${id}=${valeur}`);
});

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
const finTrace = installerTraceFichier();
const resultat = lancerBanc(compilerParams(registre.values), {
  graines,
  jours,
  budgetMs: budgetS * 1000,
  maintenant: () => performance.now(),
  origineMs: Date.UTC(2026, 0, 1),
});
finTrace();
console.log(
  `## ${nom} — ${jours} j, graines ${graines.join(',')}${reglages.length > 0 ? ', ' + reglages.join(' ') : ''}`,
);
for (const m of resultat.graines) {
  const n = m.negociants;
  const c = m.carburant;
  const total = Object.values(n.entonnoir).reduce((a, b) => a + b, 0);
  const entonnoir = Object.entries(n.entonnoir)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${k} ${pct(total > 0 ? v / total : 0)}`)
    .join(', ');
  console.log(
    `graine ${m.graine}${m.complete ? '' : ' (partielle)'} : ${m.jours} j en ${(m.tempsMs / 1000).toFixed(1)} s`,
  );
  console.log(
    `  carburant/j : production ${c.productionJour.toFixed(0)}, ménages ${c.menagesJour.toFixed(0)}, véhicules ${c.vehiculesJour.toFixed(0)}, importé ${c.importeJour.toFixed(0)} ; prix médian ${c.prixRelatifMedian.toFixed(2)}×, p95 ${c.prixRelatifP95.toFixed(2)}×`,
  );
  console.log(
    `  import monde ${pct(m.resteDuMonde.partImports)} ; saturation ${m.prix.classes.map((k) => `${k.classe} ${pct(k.haute + k.basse)}`).join(' ')} ; arbitrage exploitable médiane ${pct(m.arbitrage.mediane)} p95 ${pct(m.arbitrage.p95)} ; volatilité ${pct(m.volatilite.moyenne)}`,
  );
  console.log(
    `  négociants : ${n.depart}→${n.fin}, faillites ${n.faillites}, fondations ${n.creations}, véhicules +${n.vehiculesAchetes}/-${n.vehiculesRevendus}, sorties ${n.sorties}, flotte camions ${n.flotte.route}, rentabilité médiane ${pct(n.rentabiliteMediane)}, voyages ${n.voyages}, décisions à vide ${n.diagnostic.decisions} dont sans affaire ${pct(n.diagnostic.decisions > 0 ? n.diagnostic.sansAffaire / n.diagnostic.decisions : 0)}`,
  );
  console.log(
    `  km à vide ${pct(n.kmVide + n.kmCharge > 0 ? n.kmVide / (n.kmVide + n.kmCharge) : 0)} ; camions chargé/vide/arrêt ${pct(m.transport.vehicules['route']?.charge ?? 0)}/${pct(m.transport.vehicules['route']?.vide ?? 0)}/${pct(m.transport.vehicules['route']?.arret ?? 0)} ; marge brute attendue ${(n.margeAttendue / 1000).toFixed(0)} k€ réalisée ${(n.margeRealisee / 1000).toFixed(0)} k€ ; carburant payé ${(n.diagnostic.carburant / 1000).toFixed(0)} k€ entretien ${(n.diagnostic.entretien / 1000).toFixed(0)} k€`,
  );
  console.log(`  entonnoir : ${entonnoir || '-'}`);
  console.log(
    `  cycle : fondations/sem ${n.cycle.naissancesSemaine.join(' ')} ; faillites/sem ${n.cycle.faillitesSemaine.join(' ')} ; âge médian ${n.cycle.ageMedianFaillite.toFixed(1)} j ; taille médiane ${n.cycle.tailleMedianeFaillite} ; causes ${JSON.stringify(n.cycle.causes)}`,
  );
  console.log(
    `  producteurs : ${m.entreprises.depart}→${m.entreprises.fin}, faillites ${m.entreprises.faillites} (${pct(m.entreprises.partFaillites)}), fondations ${m.entreprises.creations}, max/couple ${m.production.fondationsParCoupleMax}, causes ${JSON.stringify(m.production.causesFaillite)}`,
  );
  console.log(
    `  production : capacité moyenne ${m.production.capaciteRelativeMoyenne.toFixed(2)}× l'initiale sur ${m.production.producteurs} sites ; satisfaction ${pct(m.famine.satisfactionMoyenne)} ; prix relatif moyen ${m.prix.relatifGeometrique.toFixed(2)}×`,
  );
  console.log(
    `  biens collés aux bornes (marchés ordinaires, jours-marchés plafond/plancher) : ${m.prix.biensCollants.map((b) => `${b.id} ${b.haute}/${b.basse}`).join(', ')}`,
  );
  console.log(
    `  producteurs : faillites ${m.producteurs.registre.length}, âge médian ${m.producteurs.ageMedianFaillite.toFixed(0)} j, marge théorique médiane (10 j avant) ${pct(m.producteurs.margeMedianeFaillite10j)} ; marge médiane des biens sur 30 j ${pct(m.producteurs.margeMedianeFin)} ; camions : chargé ${pct(m.flotteDetail.temps['route']?.charge ?? 0)}, vide ${pct(m.flotteDetail.temps['route']?.vide ?? 0)}, attente ${pct(m.flotteDetail.temps['route']?.attente ?? 0)}, inactif ${pct(m.flotteDetail.temps['route']?.inactif ?? 0)} ; flotte 30 j ${m.flotteDetail.min30}-${m.flotteDetail.max30}`,
  );
  console.log(
    `  par bien (marge/utilisation/import, 30 derniers jours) : ${m.producteurs.parBien.map((x) => `${x.id} ${pct(x.margeFin)}/${pct(x.utilisationFin)}/${pct(x.importFin)}`).join(' ; ')}`,
  );
  for (const x of m.producteurs.parBien.filter((y) => y.importSemaines.length > 0))
    console.log(
      `  chronologie ${x.id} : import par semaine ${x.importSemaines.map((v) => (v * 100).toFixed(0)).join(' ')} % ; faillites de producteurs aux jours ${
        m.producteurs.registre
          .filter((r) => r.biens.includes(x.id))
          .map((r) => r.jour)
          .join(', ') || '-'
      }`,
    );
  console.log(
    `  plus importés : ${m.resteDuMonde.parBien
      .slice(0, 4)
      .map((b) => `${b.id} ${pct(b.partImports)}`)
      .join(', ')} ; population ×${(m.population.trajectoire.at(-1) ?? 1).toFixed(3)}`,
  );
}
