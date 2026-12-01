// Chocs de l'étape E (prompt 12) : depuis un point chaud, un choc de 10 jours de jeu puis le retour à la normale, mesuré par jour.
//   --choc production : arrêt total de la production d'un bien clé (les deux masses terrestres) pendant 10 jours.
//   --choc argent     : le compte admin reçoit 50 M€, loue un entrepôt dans chaque ville et y achète massivement un bien.
// Un jour est « normal » quand : aucun marché de ville en famine (satisfaction de la veille sous 50 %), moins de 5 % des
// marchés collés aux bornes de prix, importations du reste du monde sous 3 % de la consommation du jour.
// Usage : npm run chocs -- --graine 1 --choc production|argent [--bien carburant] [--jours 20] [--depuis rapports/chaud]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BIENS, VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import {
  appliquerCommande,
  compilerParams,
  creerSociete,
  deserialiser,
  estVille,
  step,
  type Action,
} from '@magnatte/simulation';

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
const choc = opt('choc', 'production');
const jours = Number(opt('jours', '20'));
const dureeChoc = Number(opt('duree-choc', '10'));
const bienId = opt('bien', choc === 'production' ? 'carburant' : 'pain');
const bien = BIENS.findIndex((b) => b.id === bienId);
if (bien < 0) throw new Error(`Bien inconnu : ${bienId}`);
const e = deserialiser(
  readFileSync(join(opt('depuis', 'rapports/chaud'), `graine-${graine}.json`), 'utf8'),
);
const g = p.biens.length;
const debut = e.tick;

const lignes: string[] = [];
if (choc === 'production') {
  for (const masse of [0, 1] as const)
    e.chocs.push({
      id: e.prochainIdChoc++,
      debut: e.tick,
      fin: e.tick + dureeChoc * 1440,
      masse,
      bien,
      facteur: 0,
    });
  lignes.push(
    `Choc : production de ${bienId} arrêtée pendant ${dureeChoc} jours sur les deux masses.`,
  );
} else {
  const admin = creerSociete(e, p, 1, 'Société Admin (chocs)');
  const cmd = (action: Action): ReturnType<typeof appliquerCommande> =>
    appliquerCommande(e, p, { tick: e.tick, compte: 1, admin: true, action });
  cmd({ type: 'donner_argent', societe: admin.id, montant: 50_000_000 });
  let achete = 0;
  for (const l of e.carte.lieux.filter(estVille)) {
    if (!cmd({ type: 'louer_entrepot', societe: admin.id, lieu: l.id }).ok) continue;
    const entrepot = e.entrepots[e.entrepots.length - 1];
    if (entrepot === undefined) continue;
    // Achat massif : par tranches, jusqu'à ce que l'entrepôt soit plein, que le stock local soit vide ou que l'argent manque.
    for (let k = 0; k < 400; k++) {
      const r = cmd({
        type: 'acheter',
        cible: { type: 'entrepot', id: entrepot.id },
        bien,
        quantite: 500,
      });
      if (!r.ok) break;
      achete += 500;
    }
  }
  lignes.push(
    `Choc : 50 M€ au compte admin, achats massifs de ${bienId} dans les entrepôts des villes : ${achete} unités achetées, trésorerie restante ${Math.round(admin.tresorerie)} €.`,
  );
}

type Jour = {
  jour: number;
  famines: number;
  collesBornes: number;
  import: number;
  normal: boolean;
};
const serie: Jour[] = [];
let impAvant = e.bilan.importe.map((x) => x);
const consommation = (): number[] =>
  e.bilan.consommeMenages.map((x, b) => x + (e.bilan.consommeIntrants[b] ?? 0));
let conAvant = consommation();
for (let j = 1; j <= jours; j++) {
  for (let t = 0; t < 1440; t++) step(e, p);
  let famines = 0;
  let colles = 0;
  e.marches.forEach((m, i) => {
    const b = i % g;
    const lieu = e.carte.lieux[Math.floor(i / g)];
    if (estVille(lieu) && p.biens[b].panier > 0 && m.satHier < 0.5) famines++;
    const relatif = m.prix / p.biens[b].prixBase;
    if (relatif >= p.courbe.prixMax * 0.98 || relatif <= p.courbe.prixMin * 1.02) colles++;
  });
  const imp = e.bilan.importe.map((x, b) => x - (impAvant[b] ?? 0));
  const con = consommation().map((x, b) => x - (conAvant[b] ?? 0));
  impAvant = e.bilan.importe.map((x) => x);
  conAvant = consommation();
  const partImport =
    imp.reduce((t, x) => t + x, 0) /
    Math.max(
      1,
      con.reduce((t, x) => t + x, 0),
    );
  const partColles = colles / e.marches.length;
  serie.push({
    jour: j,
    famines,
    collesBornes: partColles,
    import: partImport,
    normal: famines === 0 && partColles < 0.05 && partImport < 0.03,
  });
}
let retour = 0;
for (let i = serie.length - 1; i >= 0; i--) {
  if (!(serie[i] as Jour).normal) {
    retour = (serie[i] as Jour).jour;
    break;
  }
}
console.log(`## Choc « ${choc} » — graine ${graine}, point chaud au tick ${debut}, ${jours} jours`);
for (const l of lignes) console.log(l);
console.log('jour | marchés en famine | marchés collés aux bornes | importations | normal');
for (const s of serie)
  console.log(
    `${String(s.jour).padStart(4)} | ${String(s.famines).padStart(4)} | ${(s.collesBornes * 100).toFixed(1).padStart(5)} % | ${(s.import * 100).toFixed(2).padStart(6)} % | ${s.normal ? 'oui' : 'NON'}`,
  );
console.log(
  retour === jours
    ? `Pas de retour à la normale en ${jours} jours.`
    : `Retour à la normale après ${retour} jour(s) (le choc dure ${choc === 'production' ? dureeChoc : 0} jour(s)).`,
);
