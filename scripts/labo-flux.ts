// Laboratoire : flux physiques par bien sur une fenêtre (production, consommation, exportations, importations, variation de stock).
// Usage : npm run labo:flux -- --jours 40 --fenetre 10 --graine 3 [--var id=valeur ...]
import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import { compilerParams, creerMonde, step } from '@magnatte/simulation';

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
const jours = Number(opt('jours', '40'));
const fenetre = Number(opt('fenetre', '10'));
const e = creerMonde(Number(opt('graine', '3')), p, Date.UTC(2026, 0, 1));
const g = p.biens.length;
const instantane = (): {
  prod: number[];
  menages: number[];
  intrants: number[];
  imp: number[];
  exp: number[];
  stock: number[];
  capacite: number[];
} => {
  const stock = new Array<number>(g).fill(0);
  e.marches.forEach((m, i) => {
    stock[i % g] = (stock[i % g] ?? 0) + m.stock;
  });
  const capacite = new Array<number>(g).fill(0);
  for (const f of e.producteurs)
    capacite[f.bien] = (capacite[f.bien] ?? 0) + f.capacite * p.biens[f.bien].rendement;
  return {
    prod: [...e.bilan.produit],
    menages: [...e.bilan.consommeMenages],
    intrants: [...e.bilan.consommeIntrants],
    imp: [...e.bilan.importe],
    exp: [...e.bilan.exporte],
    stock,
    capacite,
  };
};
for (let t = 0; t < (jours - fenetre) * 1440; t++) step(e, p);
const a = instantane();
for (let t = 0; t < fenetre * 1440; t++) step(e, p);
const b = instantane();
console.log(
  `## flux par jour sur les ${fenetre} derniers jours (jour ${jours}), unités ; capacité = capacité installée par jour`,
);
for (let i = 0; i < g; i++) {
  const d = (x: number[], y: number[]): number => ((y[i] ?? 0) - (x[i] ?? 0)) / fenetre;
  const prod = d(a.prod, b.prod);
  const conso = d(a.menages, b.menages) + d(a.intrants, b.intrants);
  console.log(
    `${p.biens[i].id.padEnd(14)} production ${prod.toFixed(0).padStart(6)} consommation ${conso.toFixed(0).padStart(6)} import ${d(a.imp, b.imp).toFixed(0).padStart(5)} export ${d(a.exp, b.exp).toFixed(0).padStart(5)} Δstock ${d(a.stock, b.stock).toFixed(0).padStart(6)} capacité ${(b.capacite[i] ?? 0).toFixed(0).padStart(6)} utilisation ${((prod / Math.max(1e-9, b.capacite[i] ?? 0)) * 100).toFixed(0)} %`,
  );
}
