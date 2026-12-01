// Laboratoire (prompt 10, étape 1) : prix aux sites de production contre prix en ville (P5), plus grands écarts d'arbitrage (P8).
// Usage : npm run labo:p5 -- --jours 30 --graine 1 [--var id=valeur ...]
import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import { compilerParams, creerMonde, estVille, step, stockCible } from '@magnatte/simulation';
import { ecartsExploitables } from '../packages/simulation/src/bench/diagnostic.js';
import {
  construireFret,
  evaluerOffre,
  offresDuMode,
} from '../packages/simulation/src/negociants.js';
import { indexTrajet } from '@magnatte/simulation';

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
const jours = Number(opt('jours', '30'));
const e = creerMonde(Number(opt('graine', '1')), p, Date.UTC(2026, 0, 1));
for (let t = 0; t < jours * 1440; t++) step(e, p);
const g = p.biens.length;
console.log(
  `## P5 — jour ${jours}, graine ${opt('graine', '1')} : prix relatifs au site de production contre en ville`,
);
for (let b = 0; b < g; b++) {
  const bien = p.biens[b];
  let sp = 0,
    sw = 0,
    cp = 0,
    cw = 0,
    cov = 0;
  for (const f of e.producteurs) {
    if (f.bien !== b) continue;
    const m = e.marches[f.lieu * g + b];
    const w = f.capacite;
    sp += (m.prix / bien.prixBase) * w;
    sw += w;
    cov += (m.stock / stockCible(m, p)) * w;
  }
  e.carte.lieux.forEach((l) => {
    if (!estVille(l)) return;
    const m = e.marches[l.id * g + b];
    const w = Math.max(m.demande, 1e-6);
    cp += (m.prix / bien.prixBase) * w;
    cw += w;
  });
  if (sw === 0) continue;
  const cout =
    bien.partSalaire +
    bien.intrants.reduce((t, i) => t + (i.qte * p.biens[i.bien].prixBase) / bien.prixBase, 0);
  console.log(
    `${bien.id.padEnd(14)} site ${(sp / sw).toFixed(2)}× couverture ${(cov / sw).toFixed(2)} | ville ${(cw > 0 ? cp / cw : 0).toFixed(2)}× | coût de production à prix de base ${cout.toFixed(2)}× | volume/unité ${bien.volume}`,
  );
}
console.log('## P8 — plus grands écarts exploitables (marge nette × volume), état du jour', jours);
const lignes: {
  b: string;
  marge: number;
  vol: number;
  o: string;
  d: string;
  po: number;
  pd: number;
  typeO: string;
  typeD: string;
}[] = [];
for (let b = 0; b < g; b++)
  for (const x of ecartsExploitables(e, p, b)) {
    if (x.origine === undefined || x.destination === undefined || x.marge <= 1) continue;
    lignes.push({
      b: p.biens[b].id,
      marge: x.marge,
      vol: x.volume,
      o: e.carte.lieux[x.origine].nom,
      d: e.carte.lieux[x.destination].nom,
      po: e.marches[x.origine * g + b].prix / p.biens[b].prixBase,
      pd: e.marches[x.destination * g + b].prix / p.biens[b].prixBase,
      typeO: e.carte.lieux[x.origine].type,
      typeD: e.carte.lieux[x.destination].type,
    });
  }
lignes.sort((a, b) => b.marge * b.vol - a.marge * a.vol);
console.log(`${lignes.length} paires à plus de 100 % de marge nette`);
for (const l of lignes.slice(0, 14))
  console.log(
    `${l.b.padEnd(12)} marge ${(l.marge * 100).toFixed(0)} % volume ${l.vol.toFixed(0)} : ${l.o} (${l.typeO}, ${l.po.toFixed(2)}×) → ${l.d} (${l.typeD}, ${l.pd.toFixed(2)}×)`,
  );
const parBien = new Map<string, number>();
for (const l of lignes) parBien.set(l.b, (parBien.get(l.b) ?? 0) + 1);
console.log(
  'par bien :',
  [...parBien.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${v}`)
    .join(', '),
);
const classe = new Map<string, number>();
for (const l of lignes)
  classe.set(`${l.typeO}→${l.typeD}`, (classe.get(`${l.typeO}→${l.typeD}`) ?? 0) + 1);
console.log(
  'par type :',
  [...classe.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `${k} ${v}`)
    .join(', '),
);
console.log(
  "## P8 — pourquoi ces écarts ne sont-ils pas servis ? (évaluation exacte par un camion libre, le plus proche de l'origine)",
);
const fret = construireFret(e, p);
const mode = offresDuMode(e, p, fret, 'route');
const libres = e.vehicules.filter(
  (v) =>
    v.mode === 'route' &&
    v.expedition === null &&
    v.attenteDepuis === null &&
    v.statut !== 'ordres' &&
    v.cargaison === null,
);
console.log(
  `${libres.length} camions libres sur ${e.vehicules.filter((v) => v.mode === 'route').length} ; ${mode.liste.length} offres de fret route`,
);
const NOMS = [
  'aucun chemin',
  'carburant',
  'réserve',
  'déficit',
  'quantité',
  'fonds',
  'plafond',
  'marge',
];
for (const l of lignes.slice(0, 8)) {
  const o = e.carte.lieux.find((x) => x.nom === l.o)?.id ?? 0;
  const d = e.carte.lieux.find((x) => x.nom === l.d)?.id ?? 0;
  const b = p.biens.findIndex((x) => x.id === l.b);
  const dansListe = mode.liste.findIndex((x) => x.o === o && x.d === d && x.b === b);
  const proche = libres
    .filter((v) => v.mode === 'route')
    .sort((a, c) => (a.lieu === o ? -1 : 0) - (c.lieu === o ? -1 : 0))[0];
  if (proche === undefined) continue;
  const soc = e.societes.find((x) => x.id === proche.societe);
  if (soc === undefined) continue;
  const offre = mode.liste[dansListe] ?? {
    o,
    d,
    b,
    km: fret.km[indexTrajet(e.carte.lieux.length, o, d, 'route')],
    duree: 0,
    valeur: 0,
  };
  const r = evaluerOffre(e, p, proche, soc.tresorerie, fret, mode, offre);
  console.log(
    `${l.b} ${l.o}→${l.d} : dans la liste ${dansListe >= 0 ? `rang ${dansListe}` : 'NON'} ; ${typeof r === 'number' ? `refus : ${NOMS[r] ?? '?'}` : `accepté, net ${r.net.toFixed(0)}`} ; trésorerie du négociant ${soc.tresorerie.toFixed(0)} ; stock origine ${e.marches[o * g + b].stock.toFixed(0)} cible ${stockCible(e.marches[o * g + b], p).toFixed(0)} ; stock destination ${e.marches[d * g + b].stock.toFixed(0)} cible ${stockCible(e.marches[d * g + b], p).toFixed(0)} ; km ${offre.km.toFixed(0)}`,
  );
}
