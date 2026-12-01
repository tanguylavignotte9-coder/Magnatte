// Laboratoire (étape A, prompt 11) : suit le flux d'un bien sur une masse terrestre à producteur unique.
// Usage : npm run labo:bloque -- --graine 3 --bien ble [--depuis rapports/chaud] [--ticks 2880] [--var id=valeur ...]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import {
  compilerParams,
  creerMonde,
  deserialiser,
  step,
  stockCible,
  construireFret,
  offresDuMode,
  evaluerOffre,
  videDepuis,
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
const graine = Number(opt('graine', '3'));
const depuis = opt('depuis', 'rapports/chaud');
const e = (() => {
  try {
    return deserialiser(readFileSync(join(depuis, `graine-${graine}.json`), 'utf8'));
  } catch {
    return creerMonde(graine, p, Date.UTC(2026, 0, 1));
  }
})();
const g = p.biens.length;
const b = p.biens.findIndex((x) => x.id === opt('bien', 'ble'));
if (b < 0) throw new Error('bien inconnu');
const MODE = opt('mode', 'route') as 'route' | 'mer' | 'air';
const ticks = Number(opt('ticks', '2880'));
const f2 = (x: number): string => x.toFixed(2);

const etat = (titre: string): void => {
  console.log(`\n--- ${titre} (tick ${e.tick}, jour ${e.jour})`);
  for (const masse of [0, 1] as const) {
    const sites = e.producteurs.filter(
      (q) => q.bien === b && e.carte.lieux[q.lieu].masse === masse,
    );
    console.log(
      `masse ${masse} : producteurs ${sites.map((q) => `${e.carte.lieux[q.lieu].nom}(cap ${q.capacite.toFixed(0)})`).join(', ') || 'aucun'}`,
    );
    for (const l of e.carte.lieux.filter((x) => x.masse === masse)) {
      const m = e.marches[l.id * g + b];
      const cible = stockCible(m, p);
      if (cible <= 0 && m.stock <= 0) continue;
      console.log(
        `  ${l.nom.padEnd(18)} ${l.type.padEnd(8)} stock ${m.stock.toFixed(0).padStart(7)} cible ${cible.toFixed(0).padStart(7)} prix ${f2(m.prix / p.biens[b].prixBase)}×`,
      );
    }
  }
  const camions = e.vehicules.filter((v) => v.mode === MODE);
  const libres = camions.filter(
    (v) => v.expedition === null && v.attenteDepuis === null && v.statut !== 'ordres',
  );
  const avecBien = camions.filter(
    (v) => v.cargaison?.bien === b || v.ordres.some((o) => o.type === 'acheter' && o.bien === b),
  );
  console.log(
    `camions ${camions.length}, libres ${libres.length}, portant/visant ${p.biens[b].id} : ${avecBien.length}`,
  );
  for (const v of avecBien.slice(0, 6))
    console.log(
      `   véhicule ${v.id} lieu ${e.carte.lieux[v.lieu].nom} statut ${v.statut} curseur ${v.curseur}/${v.ordres.length} charge ${v.cargaison?.quantite.toFixed(0) ?? '-'} ${v.message}`,
    );
};
etat('départ');

// Évaluation exacte, au départ, de chaque offre de ce bien par un camion libre de chaque masse.
const fret = construireFret(e, p);
const mode = offresDuMode(e, p, fret, MODE);
const offres = mode.liste.filter((o) => o.b === b);
console.log(`\noffres route pour ${p.biens[b].id} : ${offres.length} (sur ${mode.liste.length})`);
for (const o of offres.slice(0, 12)) {
  const camionsLibres = e.vehicules.filter(
    (v) =>
      v.mode === MODE &&
      v.expedition === null &&
      v.attenteDepuis === null &&
      v.statut !== 'ordres' &&
      e.carte.lieux[v.lieu].masse === e.carte.lieux[o.o].masse,
  );
  const v = camionsLibres[0];
  const r =
    v === undefined
      ? 'aucun camion libre sur la masse'
      : evaluerOffre(
          e,
          p,
          v,
          e.societes.find((s) => s.id === v.societe)?.tresorerie ?? 0,
          fret,
          mode,
          o,
        );
  console.log(
    `  ${e.carte.lieux[o.o].nom} → ${e.carte.lieux[o.d].nom} ${o.km.toFixed(0)} km valeur ${o.valeur.toFixed(0)} : ${typeof r === 'number' ? `refus niveau ${r}` : typeof r === 'string' ? r : `accepté q=${r.quantite} net ${r.net.toFixed(0)}`}`,
  );
}

// Tous les camions libres de la masse de la première offre : verdict de l'évaluation exacte de cette offre.
if (offres.length > 0) {
  const o = offres[0];
  const masse = e.carte.lieux[o.o].masse;
  const bilan = new Map<string, number>();
  const parSociete = new Map<number, number>();
  for (const v of e.vehicules) {
    if (
      v.mode !== MODE ||
      v.expedition !== null ||
      v.attenteDepuis !== null ||
      v.statut === 'ordres'
    )
      continue;
    if (e.carte.lieux[v.lieu].masse !== masse) continue;
    const soc = e.societes.find((x) => x.id === v.societe);
    const r = evaluerOffre(e, p, v, soc?.tresorerie ?? 0, fret, mode, o);
    const k = typeof r === 'number' ? `refus ${r}` : 'accepté';
    bilan.set(k, (bilan.get(k) ?? 0) + 1);
    parSociete.set(v.societe, (parSociete.get(v.societe) ?? 0) + 1);
  }
  console.log(
    `\ncamions libres de la masse ${masse} face à ${e.carte.lieux[o.o].nom} → ${e.carte.lieux[o.d].nom} :`,
    JSON.stringify([...bilan]),
    'sociétés',
    parSociete.size,
  );
  const tous = e.vehicules.filter((v) => v.mode === MODE);
  const parMasse = [0, 1].map((m) => tous.filter((v) => e.carte.lieux[v.lieu].masse === m).length);
  console.log(
    'camions par masse',
    parMasse,
    'ordres en cours par masse',
    [0, 1].map(
      (m) => tous.filter((v) => e.carte.lieux[v.lieu].masse === m && v.statut === 'ordres').length,
    ),
  );
}

// Classement approché des offres pour quelques camions libres de la masse, et sort des premières offres à l'évaluation exacte.
if (offres.length > 0) {
  const masse = e.carte.lieux[offres[0].o].masse;
  const libres = e.vehicules.filter(
    (v) =>
      v.mode === MODE &&
      v.expedition === null &&
      v.attenteDepuis === null &&
      v.statut !== 'ordres' &&
      e.carte.lieux[v.lieu].masse === masse,
  );
  for (const v of [libres[0], libres[Math.floor(libres.length / 2)], libres[libres.length - 1]]) {
    const tv = videDepuis(e, p, fret, MODE, v.lieu);
    const classees = mode.liste
      .filter((o) => !Number.isNaN(tv.km[o.o]))
      .map((o) => ({
        o,
        score:
          (o.valeur + p.negociants.poidsRetour * mode.valeurDepuis[o.d] - tv.cout[o.o]) /
          ((tv.duree[o.o] ?? 0) + o.duree + 60),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b2) => b2.score - a.score);
    const rang = classees.findIndex((x) => x.o.b === b && e.carte.lieux[x.o.o].nom === 'Dunaire');
    const soc = e.societes.find((x) => x.id === v.societe);
    const verdicts = new Map<string, number>();
    let premier = -1;
    classees.forEach((x, i) => {
      if (
        premier < 0 &&
        typeof evaluerOffre(e, p, v, soc?.tresorerie ?? 0, fret, mode, x.o) !== 'number'
      )
        premier = i;
    });
    console.log('   premier rang accepté :', premier);
    classees.slice(0, 1000).forEach((x) => {
      const r = evaluerOffre(e, p, v, soc?.tresorerie ?? 0, fret, mode, x.o);
      const k = typeof r === 'number' ? `refus ${r}` : 'accepté';
      verdicts.set(k, (verdicts.get(k) ?? 0) + 1);
    });
    console.log(
      `camion ${v.id} à ${e.carte.lieux[v.lieu].nom} (trésorerie ${soc?.tresorerie.toFixed(0)}) : ${classees.length} offres positives, rang de Dunaire/${p.biens[b].id} = ${rang}, 60 premières : ${JSON.stringify([...verdicts])}`,
    );
    const top = classees
      .slice(0, 3)
      .map(
        (x) =>
          `${p.biens[x.o.b].id} ${e.carte.lieux[x.o.o].nom}→${e.carte.lieux[x.o.d].nom} ${x.o.km.toFixed(0)}km v=${x.o.valeur.toFixed(0)} s=${x.score.toFixed(2)}`,
      );
    console.log('   meilleures :', top.join(' | '));
    if (rang >= 0) {
      const x = classees[rang];
      console.log(
        `   Dunaire : v=${x.o.valeur.toFixed(0)} score ${x.score.toFixed(2)} durée ${x.o.duree} vide ${tv.duree[x.o.o].toFixed(0)}`,
      );
    }
  }
}

// Suivi tick par tick : cargaisons de ce bien (apparition, ordres, arrivée), importations.
const vus = new Map<number, string>();
const importe0 = e.bilan.importe[b];
for (let t = 0; t < ticks; t++) {
  step(e, p);
  for (const v of e.vehicules) {
    const vise =
      v.cargaison?.bien === b || v.ordres.some((o) => o.type === 'acheter' && o.bien === b);
    if (!vise) {
      vus.delete(v.id);
      continue;
    }
    const cle = `${v.statut}|${v.curseur}|${v.cargaison?.quantite ?? 0}|${v.expedition ?? '-'}|${v.attenteDepuis ?? '-'}|${v.lieu}`;
    if (vus.get(v.id) === cle) continue;
    vus.set(v.id, cle);
    if (vus.size < 30)
      console.log(
        `  t+${t} véh ${v.id} (${e.carte.lieux[v.lieu].nom}) ${v.statut} ordre ${v.curseur}/${v.ordres.length} [${v.ordres.map((o) => (o.type === 'aller' ? `aller ${e.carte.lieux[o.destination].nom}` : o.type === 'acheter' ? `acheter ${o.quantite}` : o.type)).join(' > ')}] charge ${v.cargaison?.quantite.toFixed(0) ?? '-'} exp ${v.expedition ?? '-'} ${v.message}`,
      );
  }
}
console.log(
  `\nimportations de ${p.biens[b].id} sur ${ticks} ticks : ${(e.bilan.importe[b] - importe0).toFixed(0)}`,
);
console.log(
  'compteurs négociants',
  JSON.stringify(
    Object.fromEntries(Object.entries(e.compteurs).filter(([k]) => k.startsWith('nego'))),
  ),
);
etat('fin');
