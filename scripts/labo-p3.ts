// Laboratoire : marge théorique de chaque recette aux prix de base (hypothèse P3) et capacité initiale contre demande structurelle (P1).
import { paramsParDefaut, creerMonde, productionStructurelle } from '@magnatte/simulation';
const p = paramsParDefaut();
console.log('## P3 — marge théorique aux prix de base');
for (const b of p.biens) {
  const cout =
    b.prixBase * b.partSalaire +
    b.intrants.reduce((t, i) => t + i.qte * p.biens[i.bien].prixBase, 0);
  console.log(
    `${b.id.padEnd(14)} niv${b.niveau} prix ${b.prixBase.toFixed(2).padStart(8)} coût ${cout.toFixed(2).padStart(8)} marge ${(((b.prixBase - cout) / b.prixBase) * 100).toFixed(0).padStart(4)} % rendement ${b.rendement}`,
  );
}
for (const g of [1, 2, 3]) {
  const e = creerMonde(g, p, 0);
  const besoin = productionStructurelle(e.carte, p);
  console.log(
    `## P1 — graine ${g} : capacité installée / demande structurelle (ménages + intrants, hors carburant des véhicules)`,
  );
  const cap = new Array<number>(p.biens.length).fill(0);
  for (const f of e.producteurs)
    cap[f.bien] = (cap[f.bien] ?? 0) + f.capacite * p.biens[f.bien].rendement;
  console.log(
    p.biens.map((b, i) => `${b.id} ${(cap[i] / Math.max(1e-9, besoin[i])).toFixed(2)}`).join(' ; '),
  );
}
// P5/P6 : portée économique d'un bien (valeur par volume / coût de transport par volume et par km) contre distance au producteur le plus proche.
import { estVille, indexTrajet, trajetsDe, coutsTrajets } from '@magnatte/simulation';
for (const graine of [1, 3]) {
  const e = creerMonde(graine, p, 0);
  const n = e.carte.lieux.length;
  const g = p.biens.length;
  const table = trajetsDe(e.carte);
  const couts = coutsTrajets(e.carte, p);
  console.log(
    `## Portée — graine ${graine} : part de la demande des villes dont le coût de transport (modèle de coût) depuis le producteur le plus proche dépasse 50 % / 100 % du prix du bien`,
  );
  const lignes: string[] = [];
  for (let b = 0; b < g; b++) {
    const bien = p.biens[b];
    let tot = 0,
      d50 = 0,
      d100 = 0,
      aucun = 0;
    const sites = e.producteurs.filter((f) => f.bien === b);
    const nsite = new Set(sites.map((f) => f.lieu)).size;
    for (const l of e.carte.lieux) {
      if (!estVille(l)) continue;
      const dem = e.populations[l.id].habitants * bien.panier;
      if (dem <= 0) continue;
      tot += dem;
      let best = Infinity;
      for (const f of sites) {
        if (f.lieu === l.id) {
          best = 0;
          break;
        }
        for (const mode of ['route', 'mer', 'air'] as const) {
          const idx = indexTrajet(n, f.lieu, l.id, mode);
          const t = table.trajets[idx];
          if (t === null || t === undefined) continue;
          best = Math.min(best, bien.volume * couts.cout[idx]);
        }
      }
      if (!Number.isFinite(best)) {
        aucun += dem;
        continue;
      }
      if (best > 0.5 * bien.prixBase) d50 += dem;
      if (best > bien.prixBase) d100 += dem;
    }
    if (tot > 0)
      lignes.push(
        `${bien.id} (${nsite} site(s), prix/volume ${(bien.prixBase / bien.volume).toFixed(1)}) : >50 % ${((d50 / tot) * 100).toFixed(0)} %, >100 % ${((d100 / tot) * 100).toFixed(0)} %, sans trajet direct ${((aucun / tot) * 100).toFixed(0)} %`,
      );
  }
  console.log(lignes.join('\n'));
}
