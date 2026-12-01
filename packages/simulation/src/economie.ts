import { facteurChoc, tirerChocs } from './chocs.js';
import { nextGauss } from './rng.js';
import { carburantAttendu } from './flotte.js';
import { habitants, estVille } from './init.js';
import { prixCible, stockCible } from './marche.js';
import type { Params } from './params.js';
import { coutUnitaireBase } from './entreprises.js';
import { tableau, tracer, traceInstallee, veutTracer } from './trace.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';
import { BIENS } from '@magnatte/shared';

/** Consommation des ménages : chaque ville consomme son panier, la demande baisse quand le prix monte. */
function consommation(s: Etat, p: Params, dt: number): void {
  const g = p.biens.length;
  for (const l of s.carte.lieux) {
    if (!estVille(l)) continue;
    const pop = habitants(s, l.id);
    for (let b = 0; b < g; b++) {
      const bien = p.biens[b];
      if (bien.panier <= 0) continue;
      const m = s.marches[l.id * g + b];
      const reference = pop * bien.panier * m.choc * dt;
      const voulu = reference * Math.pow(m.prix / bien.prixBase, -bien.elasticite);
      const obtenu = Math.min(m.stock, voulu);
      m.stock -= obtenu;
      m.demJour += voulu;
      m.refJour += reference;
      m.satJour += obtenu;
      m.cumConso += obtenu;
      m.cumVoulu += voulu;
      s.bilan.consommeMenages[b] = s.bilan.consommeMenages[b] + obtenu;
    }
  }
}

const LIBELLES_ETAT_SITE: Record<number, string> = {
  1: 'arret',
  2: 'marche',
  3: 'intrants_manquants',
};

/** Trace (seulement) les changements d'état d'un site : arrêt et reprise à la marge, intrants manquants. */
function transitionSite(
  s: Etat,
  p: Params,
  f: Etat['producteurs'][number],
  etat: number,
  marge: number,
  cadence: number,
  utilisation: number,
  ratio: number,
): void {
  const memoire = tableau('site', f.id + 1);
  const avant = memoire[f.id];
  if (avant === etat) return;
  memoire[f.id] = etat;
  if (avant === 0) return;
  const niveau = etat === 3 || avant === 3 ? 2 : 1;
  if (!veutTracer(niveau, f.societe, null, f.bien)) return;
  const type =
    etat === 1
      ? 'arret'
      : avant === 1
        ? 'reprise'
        : etat === 3
          ? 'intrants_manquants'
          : 'intrants_retrouves';
  tracer(
    s,
    'production',
    type,
    niveau,
    `${BIENS[f.bien].nom} à ${s.carte.lieux[f.lieu].nom} : ${LIBELLES_ETAT_SITE[avant] ?? '?'} → ${LIBELLES_ETAT_SITE[etat]}`,
    {
      acteurId: f.societe,
      bienId: f.bien,
      lieuId: f.lieu,
      detail: {
        site: f.id,
        margeUnitaire: Math.round(marge * 1000) / 1000,
        cadence: Math.round(cadence * 1000) / 1000,
        utilisation: Math.round(utilisation * 1000) / 1000,
        ratioIntrants: Math.round(ratio * 1000) / 1000,
        prixVente: Math.round(s.marches[f.lieu * p.biens.length + f.bien].prix * 100) / 100,
        capacite: Math.round(f.capacite),
      },
    },
  );
}

/** Production : les producteurs achètent leurs intrants localement et vendent leur production. */
function production(s: Etat, p: Params, dt: number): void {
  const g = p.biens.length;
  const tr = traceInstallee();
  for (const f of s.producteurs) {
    const bien = p.biens[f.bien];
    const sortie = s.marches[f.lieu * g + f.bien];
    const couverture = sortie.stock / stockCible(sortie, p);
    const utilisation = Math.min(1, Math.max(0, (p.stockMax - couverture) / (p.stockMax - 1)));
    const lieu = s.carte.lieux[f.lieu];
    // Cadence à la marge : le site produit à plein si son prix de vente dépasse son coût de la marge de pleine
    // production, pas du tout s'il ne dépasse plus son coût de la marge d'arrêt, linéairement entre les deux.
    let coutUnitaire = bien.prixBase * bien.partSalaire;
    for (const i of bien.intrants) coutUnitaire += i.qte * s.marches[f.lieu * g + i.bien].prix;
    const marge = sortie.prix > 0 ? (sortie.prix - coutUnitaire) / sortie.prix : -1;
    const cadence = Math.min(
      1,
      Math.max(0, (marge - p.margeArret) / Math.max(1e-9, p.margePleine - p.margeArret)),
    );
    // Charges fixes : la capacité coûte, qu'elle tourne ou non.
    f.coutJour += f.capacite * bien.rendement * dt * p.chargesFixes * coutUnitaireBase(p, f.bien);
    const voulu =
      f.capacite *
      bien.rendement *
      dt *
      Math.min(utilisation, cadence) *
      facteurChoc(s, lieu.masse, f.bien);
    if (tr && voulu <= 0) transitionSite(s, p, f, 1, marge, cadence, utilisation, 1);
    if (voulu <= 0) continue;
    let ratio = 1;
    for (const i of bien.intrants) {
      const m = s.marches[f.lieu * g + i.bien];
      const besoin = voulu * i.qte;
      ratio = Math.min(ratio, m.stock / besoin);
    }
    if (tr) transitionSite(s, p, f, ratio < 0.999 ? 3 : 2, marge, cadence, utilisation, ratio);
    const produit = voulu * ratio;
    let cout = produit * bien.prixBase * bien.partSalaire;
    for (const i of bien.intrants) {
      const m = s.marches[f.lieu * g + i.bien];
      const pris = produit * i.qte;
      m.stock -= pris;
      m.cumIntrants += pris;
      cout += pris * m.prix;
      s.bilan.consommeIntrants[i.bien] = s.bilan.consommeIntrants[i.bien] + pris;
    }
    sortie.stock += produit;
    sortie.cumProd += produit;
    s.bilan.produit[f.bien] = s.bilan.produit[f.bien] + produit;
    f.revenuJour += produit * sortie.prix;
    f.coutJour += cout;
  }
}

/**
 * Flux de référence structurels de chaque marché : habitants × panier, plus la demande d'intrants des sites
 * de production présents (capacité installée × recette) ; côté offre, la capacité installée des sites présents.
 * Aucun lissage : la référence réagit tout de suite à l'installation, au changement de capacité ou à la
 * disparition d'un site.
 */
export function recalculerReferences(s: Etat, p: Params): void {
  const g = p.biens.length;
  for (const l of s.carte.lieux) {
    const pop = habitants(s, l.id);
    for (let b = 0; b < g; b++) {
      const m = s.marches[l.id * g + b];
      m.demande = pop * p.biens[b].panier;
      m.offre = 0;
    }
  }
  const ajouterSite = (lieu: number, bien: number, volumeJour: number): void => {
    s.marches[lieu * g + bien].offre += volumeJour;
    for (const i of p.biens[bien].intrants)
      s.marches[lieu * g + i.bien].demande += volumeJour * i.qte;
  };
  // Carburant brûlé par les véhicules : réparti entre les villes au prorata de leurs habitants.
  const flotte = { route: 0, mer: 0, air: 0 };
  for (const v of s.vehicules) flotte[v.mode]++;
  const vehicules = carburantAttendu(p, flotte);
  if (vehicules > 0) {
    const villes = s.carte.lieux.filter(estVille);
    const total = villes.reduce((t, l) => t + habitants(s, l.id), 0);
    for (const l of villes)
      s.marches[l.id * g + p.carburant].demande += (vehicules * habitants(s, l.id)) / total;
  }
  for (const f of s.producteurs)
    ajouterSite(f.lieu, f.bien, f.capacite * p.biens[f.bien].rendement);
  for (const b of s.batiments)
    ajouterSite(b.lieu, b.bien, p.batiment.volumeJour[p.biens[b.bien].niveau]);
}

/** Reste du monde et prix pour chaque marché : le prix est une fonction directe du stock local. */
function marches(s: Etat, p: Params, dt: number): void {
  const g = p.biens.length;
  const pasExport = Math.min(1, p.debitExport * dt);
  const tr = traceInstallee();
  const memoire = tr ? tableau('marche', s.marches.length) : null;
  const cumul = tr ? tableau('marche_cumul', s.marches.length) : null;
  for (let i = 0; i < s.marches.length; i++) {
    const m = s.marches[i];
    const b = i % g;
    const bien = p.biens[b];
    const cible = stockCible(m, p);
    // Reste du monde : importe en pénurie extrême, rachète l'excédent.
    const couverture = m.stock / cible;
    if (couverture < p.seuilImport) {
      const importe = p.debitImport * cible * dt * (1 - couverture / p.seuilImport);
      m.stock += importe;
      m.cumImport += importe;
      s.bilan.importe[b] = s.bilan.importe[b] + importe;
    } else if (couverture > p.seuilExport) {
      const exporte = (m.stock - p.seuilExport * cible) * pasExport;
      m.stock -= exporte;
      m.cumExport += exporte;
      s.bilan.exporte[b] = s.bilan.exporte[b] + exporte;
    }
    m.prix = prixCible(m.stock, cible, bien.prixBase, p);
    if (memoire !== null && cumul !== null) traceMarche(s, p, i, couverture, cible, memoire, cumul);
  }
}

/** Trace le franchissement des bornes de prix (plancher, plafond) d'un marché. */
function traceBorne(s: Etat, p: Params, i: number): void {
  const g = p.biens.length;
  const m = s.marches[i];
  const b = i % g;
  const base = p.biens[b].prixBase;
  const etat =
    m.prix >= base * p.courbe.prixMax * 0.999
      ? 2
      : m.prix <= base * p.courbe.prixMin * 1.001
        ? 3
        : 1;
  const memoire = tableau('borne', s.marches.length);
  const avant = memoire[i];
  if (avant === etat) return;
  memoire[i] = etat;
  if (avant === 0 || !veutTracer(1, null, null, b)) return;
  const lieu = (i - b) / g;
  const nom = `${BIENS[b].nom} à ${s.carte.lieux[lieu].nom}`;
  tracer(
    s,
    'marche',
    etat === 2 ? 'borne_haute' : etat === 3 ? 'borne_basse' : 'borne_quittee',
    1,
    etat === 1
      ? `Prix revenu dans les bornes : ${nom}`
      : `Prix collé à la borne ${etat === 2 ? 'haute' : 'basse'} : ${nom}`,
    {
      bienId: b,
      lieuId: lieu,
      gravite: etat === 1 ? 'info' : 'avertissement',
      detail: { prix: Math.round(m.prix * 100) / 100, prixBase: base, stock: Math.round(m.stock) },
    },
  );
}

/** Trace les franchissements de seuils d'un marché : importation, exportation, rupture de stock. */
function traceMarche(
  s: Etat,
  p: Params,
  i: number,
  couverture: number,
  cible: number,
  memoire: Float64Array,
  cumul: Float64Array,
): void {
  const g = p.biens.length;
  const m = s.marches[i];
  const b = i % g;
  const lieu = (i - b) / g;
  // Codes d'état : 1 normal, 2 importation, 3 exportation, 4 rupture (stock sous 2 % de la cible).
  const etat =
    couverture < p.seuilImport ? 2 : couverture > p.seuilExport ? 3 : couverture < 0.02 ? 4 : 1;
  traceBorne(s, p, i);
  const avant = memoire[i];
  const importe = m.cumImport;
  const exporte = m.cumExport;
  if (avant === etat) return;
  memoire[i] = etat;
  const debut = cumul[i];
  cumul[i] = s.tick;
  if (avant === 0) return;
  const details = {
    couverture: Math.round(couverture * 1000) / 1000,
    prix: Math.round(m.prix * 100) / 100,
    prixBase: p.biens[b].prixBase,
    stock: Math.round(m.stock),
    cible: Math.round(cible),
    cumulImport: Math.round(importe),
    cumulExport: Math.round(exporte),
    dureeEtatPrecedent: debut > 0 ? s.tick - debut : null,
  };
  const emettre = (
    type: string,
    message: string,
    niveau: 1 | 2 = 1,
    gravite: 'info' | 'avertissement' = 'info',
  ) => {
    if (!veutTracer(niveau, null, null, b)) return;
    tracer(
      s,
      type.startsWith('import') || type.startsWith('export') ? 'monde' : 'marche',
      type,
      niveau,
      message,
      {
        bienId: b,
        lieuId: lieu,
        gravite,
        detail: { ...details, seuilImport: p.seuilImport, seuilExport: p.seuilExport },
      },
    );
  };
  const nom = `${BIENS[b].nom} à ${s.carte.lieux[lieu].nom}`;
  if (etat === 2)
    emettre(
      'import_debut',
      `Importation du reste du monde : ${nom} (couverture ${details.couverture})`,
      1,
      'avertissement',
    );
  else if (avant === 2) emettre('import_fin', `Fin de l'importation : ${nom}`);
  if (etat === 3) emettre('export_debut', `Exportation vers le reste du monde : ${nom}`, 2);
  else if (avant === 3) emettre('export_fin', `Fin de l'exportation : ${nom}`, 2);
  if (etat === 4) emettre('rupture', `Rupture de stock : ${nom}`, 1, 'avertissement');
  else if (avant === 4) emettre('rupture_fin', `Fin de la rupture : ${nom}`);
}

/** Bilan de fin de journée : satisfaction, chocs de demande, décisions d'investissement des producteurs. */
function changementDeJour(s: Etat, p: Params): void {
  tirerChocs(s, p);
  const tr = traceInstallee();
  const g = p.biens.length;
  const famine = tr ? tableau('famine', s.marches.length) : null;
  for (let i = 0; i < s.marches.length; i++) {
    const m = s.marches[i];
    m.satHier = m.demJour > 0 ? m.satJour / m.demJour : 1;
    if (famine !== null && m.demJour > 0) {
      const etat = m.satHier < 0.5 ? 2 : 1;
      if (famine[i] !== etat) {
        const avant = famine[i];
        famine[i] = etat;
        const b = i % g;
        if (avant !== 0 && veutTracer(1, null, null, b))
          tracer(
            s,
            'marche',
            etat === 2 ? 'famine' : 'famine_fin',
            1,
            `${etat === 2 ? 'Famine' : 'Fin de la famine'} : ${BIENS[b].nom} à ${s.carte.lieux[(i - b) / g].nom}`,
            {
              bienId: b,
              lieuId: (i - b) / g,
              gravite: etat === 2 ? 'erreur' : 'info',
              detail: {
                satisfaction: Math.round(m.satHier * 1000) / 1000,
                prix: Math.round(m.prix * 100) / 100,
              },
            },
          );
      }
    }
    m.couvHier = m.refJour > 0 ? m.satJour / m.refJour : 1;
    m.prixHier = m.prix;
    m.demJour = 0;
    m.satJour = 0;
    m.refJour = 0;
    m.choc = Math.max(0.2, 1 + p.volatiliteDemande * nextGauss(s));
  }
}

/** Un pas d'économie : un tick (une minute de jeu), consommation, production, marchés et prix. */
export function pasEconomie(s: Etat, p: Params): void {
  const dt = 1 / TICKS_PAR_JOUR;
  const jour = Math.floor(s.tick / TICKS_PAR_JOUR);
  if (jour !== s.jour) {
    changementDeJour(s, p);
    s.jour = jour;
  }
  recalculerReferences(s, p);
  consommation(s, p, dt);
  production(s, p, dt);
  marches(s, p, dt);
}
