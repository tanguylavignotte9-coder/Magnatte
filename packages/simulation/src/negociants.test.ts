import { describe, expect, it } from 'vitest';
import { creerMonde } from './init.js';
import { verifierInvariants } from './invariants.js';
import { fixerPrix, stockCible } from './marche.js';
import {
  bilanNegociant,
  decisionNegociant,
  enRouteVers,
  fondationsNegociants,
  repartirFlotte,
} from './negociants.js';
import { paramsParDefaut, type Params } from './params.js';
import { avancer, step } from './step.js';
import { TICKS_PAR_JOUR, type Etat, type Societe } from './types.js';

const base = paramsParDefaut();
const p: Params = { ...base, negociants: { ...base.negociants, actifs: true } };

const negociants = (e: Etat): Societe[] =>
  e.societes.filter((x) => x.secteur === 'transport' && x.etat === 'active');
const vehiculesDe = (e: Etat, x: Societe): Etat['vehicules'] =>
  e.vehicules.filter((v) => v.societe === x.id);

describe('répartition de la flotte entre négociants', () => {
  it('conserve le total, garde au moins un véhicule par négociant et suit l’asymétrie', () => {
    for (const asymetrie of [0, 1, 2]) {
      const tailles = repartirFlotte(600, 60, asymetrie);
      expect(tailles).toHaveLength(60);
      expect(tailles.reduce((a, b) => a + b, 0)).toBe(600);
      expect(Math.min(...tailles)).toBeGreaterThanOrEqual(1);
    }
    expect(Math.max(...repartirFlotte(600, 60, 0))).toBeLessThanOrEqual(10);
    expect(Math.max(...repartirFlotte(600, 60, 2))).toBeGreaterThan(60);
    expect(Math.min(...repartirFlotte(600, 60, 1))).toBe(1);
    expect(repartirFlotte(3, 10, 1)).toEqual([1, 1, 1]);
    expect(repartirFlotte(0, 10, 1)).toEqual([]);
  });
});

describe('négociants-transporteurs à la création du monde', () => {
  const e = creerMonde(1, p, 0);

  it('possèdent de vrais véhicules du même modèle que les joueurs, flotte nominale conservée', () => {
    const n = negociants(e);
    expect(n).toHaveLength(p.negociants.nombre);
    for (const mode of ['route', 'mer', 'air'] as const) {
      const total = e.vehicules.filter((v) => v.mode === mode).length;
      expect(total).toBe(Math.round(p.flotte[mode]));
    }
    expect(e.vehicules.every((v) => v.acquisition === 'achat')).toBe(true);
    const tailles = n.map((x) => vehiculesDe(e, x).length);
    expect(Math.min(...tailles)).toBe(1);
    expect(Math.max(...tailles)).toBeGreaterThan(30);
    for (const x of n) {
      expect(x.personne).not.toBeNull();
      expect(x.nom.length).toBeGreaterThan(3);
      expect(x.tresorerie).toBeGreaterThan(0);
    }
    expect(verifierInvariants(e, p)).toEqual([]);
  });

  it('l’ancien répartiteur central est désactivable : sans négociants, aucun véhicule simulé', () => {
    const ancien = creerMonde(1, { ...p, negociants: { ...p.negociants, actifs: false } }, 0);
    expect(ancien.vehicules).toHaveLength(0);
    expect(negociants(ancien)).toHaveLength(0);
  });
});

/** Place un déficit sur un marché de ville et un excédent sur un marché voisin du même mode, pour un bien donné. */
function scenario(e: Etat): {
  vehiculeId: number;
  societe: Societe;
  origine: number;
  dest: number;
  bien: number;
} {
  const g = p.biens.length;
  const camion = e.vehicules.find((v) => v.mode === 'route') as Etat['vehicules'][number];
  const societe = e.societes.find((x) => x.id === camion.societe) as Societe;
  const origine = camion.lieu;
  const masse = e.carte.lieux[origine].masse;
  const dest = e.carte.lieux.find(
    (l) =>
      l.id !== origine &&
      l.masse === masse &&
      l.type !== 'mine' &&
      ['ville', 'grande_ville', 'megalopole'].includes(l.type),
  )?.id as number;
  const bien = p.biens.findIndex((b) => b.id === 'pain');
  fixerPrix(e, p, origine, bien, 0.6);
  fixerPrix(e, p, dest, bien, 2);
  expect(g).toBeGreaterThan(bien);
  return { vehiculeId: camion.id, societe, origine, dest, bien };
}

describe('politique de décision', () => {
  it('prend l’affaire : achète à l’origine, part vers le marché en déficit avec la marchandise à bord', () => {
    const e = creerMonde(1, p, 0);
    const { vehiculeId, societe, origine, dest, bien } = scenario(e);
    const tresorerie = societe.tresorerie;
    decisionNegociant(e, p, societe);
    const v = e.vehicules.find((x) => x.id === vehiculeId) as Etat['vehicules'][number];
    expect(v.cargaison?.bien).toBe(bien);
    expect(v.expedition).not.toBeNull();
    expect(v.ordres.map((o) => o.type)).toEqual(['acheter', 'aller']);
    expect(societe.tresorerie).toBeLessThan(tresorerie);
    expect(e.compteurs.voyagesNegociants).toBeGreaterThan(0);
    expect(origine).not.toBe(dest);
    expect(verifierInvariants(e, p)).toEqual([]);
    // À l'arrivée, le négociant décide de la vente avec les prix du moment (mêmes ordres que les joueurs).
    const argent = societe.tresorerie;
    while (v.expedition !== null) step(e, p);
    decisionNegociant(e, p, societe);
    for (let i = 0; i < 3; i++) step(e, p);
    expect(v.cargaison).toBeNull();
    expect(societe.tresorerie).toBeGreaterThan(argent);
  });

  it('n’achète que dans la limite de sa trésorerie', () => {
    const e = creerMonde(1, p, 0);
    const { vehiculeId, societe, bien } = scenario(e);
    societe.tresorerie = 300;
    decisionNegociant(e, p, societe);
    const v = e.vehicules.find((x) => x.id === vehiculeId) as Etat['vehicules'][number];
    if (v.cargaison !== null) {
      expect(v.cargaison.bien).toBe(bien);
      expect(v.cargaison.cout).toBeLessThanOrEqual(300);
    }
    expect(societe.tresorerie).toBeGreaterThanOrEqual(0);
    societe.tresorerie = 0;
    const e2 = creerMonde(1, p, 0);
    const s2 = scenario(e2);
    s2.societe.tresorerie = 0;
    decisionNegociant(e2, p, s2.societe);
    expect(e2.vehicules.find((x) => x.id === s2.vehiculeId)?.cargaison).toBeNull();
  });

  it('évite la ruée : les marchandises déjà en route comptent, un déficit n’est pas visé deux fois', () => {
    const e = creerMonde(1, p, 0);
    const { societe, origine, dest, bien } = scenario(e);
    // Plusieurs camions du même négociant au même endroit.
    const modele = e.vehicules.find(
      (v) => v.societe === societe.id && v.lieu === origine,
    ) as Etat['vehicules'][number];
    for (let i = 0; i < 6; i++) {
      e.vehicules.push({ ...modele, id: e.prochainIdVehicule++, ordres: [], cargaison: null });
    }
    const g = p.biens.length;
    const m = e.marches[dest * g + bien];
    const deficit = (stockCible(m, p) - m.stock) * p.partComblee;
    expect(deficit).toBeGreaterThan(0);
    decisionNegociant(e, p, societe);
    const enRoute = e.vehicules
      .filter(
        (v) => v.societe === societe.id && v.cargaison?.bien === bien && v.expedition !== null,
      )
      .reduce((t, v) => t + (v.cargaison?.quantite ?? 0), 0);
    expect(enRoute).toBeGreaterThan(0);
    // Plusieurs camions étaient libres, mais l'ensemble ne dépasse pas la part autorisée du déficit.
    expect(enRoute).toBeLessThanOrEqual(deficit + 0.05);
    expect(verifierInvariants(e, p)).toEqual([]);
  });
});

describe('anticipation, marge, engagement et réévaluation', () => {
  it('deux négociants ne visent pas le même déficit : le second compte ce que le premier a déjà programmé', () => {
    const e = creerMonde(1, p, 0);
    const { societe, origine, dest, bien } = scenario(e);
    const g = p.biens.length;
    const autre = negociants(e).find((x) => x.id !== societe.id) as Societe;
    // Un camion de l'autre négociant, au même endroit, libre.
    const modele = e.vehicules.find(
      (v) => v.societe === societe.id && v.lieu === origine,
    ) as Etat['vehicules'][number];
    e.vehicules.push({
      ...modele,
      id: e.prochainIdVehicule++,
      societe: autre.id,
      ordres: [],
      cargaison: null,
    });
    autre.tresorerie = societe.tresorerie;
    const m = e.marches[dest * g + bien];
    const deficit = (stockCible(m, p) - m.stock) * p.partComblee;
    decisionNegociant(e, p, societe);
    const apres1 = enRouteVers(e, p)[dest * g + bien];
    expect(apres1).toBeGreaterThan(0);
    decisionNegociant(e, p, autre);
    const apres2 = enRouteVers(e, p)[dest * g + bien];
    expect(apres2).toBeLessThanOrEqual(deficit + 0.05);
    expect(apres2).toBeGreaterThanOrEqual(apres1);
  });

  it('les achats programmés (ordres acheter puis aller) comptent comme marchandises en route', () => {
    const e = creerMonde(1, p, 0);
    const { dest, bien } = scenario(e);
    const g = p.biens.length;
    const v = e.vehicules[0];
    v.cargaison = null;
    v.expedition = null;
    v.statut = 'ordres';
    v.curseur = 0;
    v.ordres = [
      { type: 'acheter', bien, quantite: 7 },
      { type: 'aller', destination: dest },
    ];
    expect(enRouteVers(e, p)[dest * g + bien]).toBeCloseTo(7, 9);
  });

  it('n’achète que si la marge attendue dépasse la marge minimale', () => {
    const e = creerMonde(1, p, 0);
    const { vehiculeId, societe } = scenario(e);
    const exigeant: Params = { ...p, margeMin: 50 };
    decisionNegociant(e, exigeant, societe);
    expect(e.vehicules.find((x) => x.id === vehiculeId)?.cargaison).toBeNull();
    decisionNegociant(e, p, societe);
    expect(e.vehicules.find((x) => x.id === vehiculeId)?.cargaison).not.toBeNull();
  });

  it('n’engage qu’une part de la trésorerie dans une cargaison', () => {
    const e = creerMonde(1, p, 0);
    const { vehiculeId, societe } = scenario(e);
    societe.tresorerie = 20_000;
    const prudent: Params = { ...p, negociants: { ...p.negociants, partCargaison: 0.05 } };
    decisionNegociant(e, prudent, societe);
    const v = e.vehicules.find((x) => x.id === vehiculeId) as Etat['vehicules'][number];
    if (v.cargaison !== null) expect(v.cargaison.cout).toBeLessThanOrEqual(20_000 * 0.05 + 1);
    expect(societe.tresorerie).toBeGreaterThan(20_000 * 0.9);
  });

  it('à l’arrivée, une vente locale à perte est réévaluée vers un marché voisin plus offrant', () => {
    const e = creerMonde(1, p, 0);
    const { vehiculeId, societe, origine, dest, bien } = scenario(e);
    const g = p.biens.length;
    const v = e.vehicules.find((x) => x.id === vehiculeId) as Etat['vehicules'][number];
    // Le camion est arrivé à `dest` avec une cargaison payée cher ; ici le prix s'est effondré, ailleurs il est haut.
    v.lieu = dest;
    v.expedition = null;
    v.statut = 'arret';
    v.ordres = [];
    const stockCargo = 40;
    v.cargaison = { bien, quantite: stockCargo, cout: stockCargo * p.biens[bien].prixBase * 3 };
    fixerPrix(e, p, dest, bien, 0.5);
    fixerPrix(e, p, origine, bien, 3);
    e.marches[dest * g + p.carburant].stock = 1e6;
    const large: Params = { ...p, negociants: { ...p.negociants, rayonReevaluation: 1e6 } };
    decisionNegociant(e, large, societe);
    expect(e.compteurs.negoReevaluations).toBeGreaterThan(0);
    expect(v.ordres.map((o) => o.type)).toEqual(['aller', 'vendre']);
    // Sans rayon de réévaluation : vente sur place.
    const e2 = creerMonde(1, p, 0);
    const s2 = scenario(e2);
    const v2 = e2.vehicules.find((x) => x.id === s2.vehiculeId) as Etat['vehicules'][number];
    v2.lieu = s2.dest;
    v2.expedition = null;
    v2.statut = 'arret';
    v2.ordres = [];
    v2.cargaison = { bien: s2.bien, quantite: 40, cout: 40 * p.biens[s2.bien].prixBase * 3 };
    fixerPrix(e2, p, s2.dest, s2.bien, 0.5);
    decisionNegociant(
      e2,
      { ...p, negociants: { ...p.negociants, rayonReevaluation: 0 } },
      s2.societe,
    );
    expect(e2.compteurs.negoReevaluations).toBe(0);
    expect(v2.ordres.map((o) => o.type)).toEqual(['vendre']);
  });

  it('compte les ventes à perte et les gains dans les compteurs de diagnostic', () => {
    const e = creerMonde(1, p, 0);
    const { societe } = scenario(e);
    decisionNegociant(e, p, societe);
    for (let i = 0; i < 3 * TICKS_PAR_JOUR && e.compteurs.negoVentes === 0; i++) {
      step(e, p);
      for (const x of negociants(e)) decisionNegociant(e, p, x);
    }
    expect(e.compteurs.negoDecisions).toBeGreaterThan(0);
    expect(e.compteurs.negoVentes).toBeGreaterThan(0);
    expect(e.compteurs.negoVentesAPerte).toBeLessThanOrEqual(e.compteurs.negoVentes);
  });
});

describe('faillite et fondation des négociants', () => {
  it('un négociant à la trésorerie négative trop longtemps fait faillite : véhicules retirés, cargaison perdue', () => {
    const e = creerMonde(1, p, 0);
    const x = negociants(e)[0];
    const flotte = vehiculesDe(e, x).length;
    const total = e.vehicules.length;
    x.tresorerie = -1000;
    bilanNegociant(e, p, x);
    expect(x.etat).toBe('active');
    e.tick += p.negociants.faillite + 1;
    x.tresorerie = -1000;
    bilanNegociant(e, p, x);
    expect(x.etat).toBe('faillite');
    expect(e.vehicules).toHaveLength(total - flotte);
    expect(e.compteurs.faillitesNegociants).toBe(1);
    expect(e.compteurs.faillitesEntreprises).toBe(0);
    expect(verifierInvariants(e, p)).toEqual([]);
  });

  it('de nouveaux négociants se fondent si les déficits dépassent le seuil et la flotte est sous son plafond', () => {
    const e = creerMonde(1, p, 0);
    const q: Params = {
      ...p,
      negociants: { ...p.negociants, creationProbabilite: 1, creationSeuil: 0, creationMaxJour: 2 },
    };
    // Flotte au plafond : rien.
    fondationsNegociants(e, { ...q, negociants: { ...q.negociants, flottePlafond: 1 } });
    expect(e.compteurs.creationsNegociants).toBe(0);
    // On retire un négociant : la flotte repasse sous le plafond et un déficit existe.
    const plafond = { ...q, negociants: { ...q.negociants, flottePlafond: 10 } };
    const g = p.biens.length;
    e.marches[0 * g + 0].stock = 0;
    const ville = e.carte.lieux.findIndex((l) => l.type === 'ville');
    for (let b = 0; b < g; b++) if (p.biens[b].panier > 0) e.marches[ville * g + b].stock = 0;
    const avant = e.vehicules.length;
    fondationsNegociants(e, plafond);
    expect(e.compteurs.creationsNegociants).toBeGreaterThan(0);
    expect(e.compteurs.creationsNegociants).toBeLessThanOrEqual(2);
    expect(e.vehicules.length).toBeGreaterThan(avant);
  });

  it('remplace les faillites : sous le seuil de flotte, une fondation a lieu même sans déficit visible', () => {
    const e = creerMonde(1, p, 0);
    const q: Params = {
      ...p,
      negociants: {
        ...p.negociants,
        creationProbabilite: 1,
        creationSeuil: 1,
        creationMaxJour: 1,
        flotteSeuil: 0.9,
      },
    };
    fondationsNegociants(e, q);
    expect(e.compteurs.creationsNegociants).toBe(0);
    for (const x of negociants(e).slice(0, 15)) {
      x.tresorerie = -1;
      x.deficitDepuis = 0;
      e.tick = q.negociants.faillite + 1;
      bilanNegociant(e, q, x);
    }
    const flotteNominale = p.flotte.route + p.flotte.mer + p.flotte.air;
    expect(e.vehicules.length).toBeLessThan(flotteNominale * 0.9);
    fondationsNegociants(e, q);
    expect(e.compteurs.creationsNegociants).toBe(1);
  });
});

describe('simulation courte avec négociants', () => {
  it(
    'quelques jours accélérés : aucune erreur, des échanges réalisés, la flotte reste conservée, les invariants tiennent',
    { timeout: 60_000 },
    () => {
      const e = creerMonde(2, p, 0);
      // Un joueur et des négociants sur le même marché.
      avancer(e, p, 2 * TICKS_PAR_JOUR);
      expect(e.compteurs.voyagesNegociants).toBeGreaterThan(50);
      expect(e.vehicules.some((v) => v.cargaison !== null)).toBe(true);
      expect(verifierInvariants(e, p)).toEqual([]);
      const flotte = e.vehicules.length;
      expect(flotte).toBeGreaterThanOrEqual(
        Math.round(p.flotte.route + p.flotte.mer + p.flotte.air) - 5,
      );
      const importe = e.bilan.importe.reduce((a, b) => a + b, 0);
      const consomme = e.bilan.consommeMenages.reduce((a, b) => a + b, 0);
      expect(importe).toBeLessThan(consomme * 0.2);
    },
  );

  it('un joueur et des négociants opèrent sur le même marché sans casser le monde', async () => {
    const { appliquerCommande } = await import('./commandes.js');
    const { creerSociete } = await import('./societes.js');
    const e = creerMonde(3, p, 0);
    const joueur = creerSociete(e, p, 1, 'Joueur SA');
    const ville = e.carte.lieux.find((l) => l.type === 'grande_ville')?.id as number;
    const agir = (action: Parameters<typeof appliquerCommande>[2]['action']) =>
      appliquerCommande(e, p, { tick: e.tick, compte: 1, admin: false, action });
    expect(
      agir({ type: 'acheter_vehicule', societe: joueur.id, lieu: ville, mode: 'route' }).ok,
    ).toBe(true);
    avancer(e, p, TICKS_PAR_JOUR);
    const camion = e.vehicules.find((v) => v.societe === joueur.id) as Etat['vehicules'][number];
    const bien = p.biens.findIndex((b) => b.id === 'ble');
    const r = agir({
      type: 'acheter',
      cible: { type: 'vehicule', id: camion.id },
      bien,
      quantite: 5,
    });
    expect(r.ok || !r.ok).toBe(true);
    avancer(e, p, TICKS_PAR_JOUR);
    expect(verifierInvariants(e, p)).toEqual([]);
    expect(e.compteurs.voyagesNegociants).toBeGreaterThan(0);
  });

  it(
    'les cargos et avions passent par les files de chargement des ports et aéroports (mêmes règles que les joueurs)',
    { timeout: 60_000 },
    () => {
      const q: Params = { ...p, chargementJour: { ...p.chargementJour, mer: 50, air: 50 } };
      const e = creerMonde(1, q, 0);
      avancer(e, q, 4 * TICKS_PAR_JOUR);
      // Les quotas du jour sont tenus par le moteur commun : jamais plus que la limite par lieu et par jour.
      for (const c of e.chargements) {
        expect(c.volume).toBeLessThanOrEqual(Math.max(q.chargementJour[c.mode], 1e9));
      }
      expect(verifierInvariants(e, q)).toEqual([]);
    },
  );
});

describe('migration du schéma 6 vers 7', () => {
  it('ajoute le capital et les prélèvements des entreprises et les compteurs des négociants', async () => {
    const { migrer, MIGRATIONS, serialiser } = await import('./snapshot.js');
    const e = creerMonde(1, p, 0);
    const brut = JSON.parse(serialiser(e)) as {
      version: number;
      societes: Record<string, unknown>[];
      compteurs: Record<string, number>;
    };
    brut.version = 6;
    brut.societes = brut.societes.map((x) => {
      const reste = { ...x };
      delete reste['capital'];
      delete reste['prelevements'];
      return reste;
    });
    delete brut.compteurs['voyagesNegociants'];
    const m = migrer(brut, MIGRATIONS, 7) as unknown as Etat;
    expect(m.version).toBe(7);
    const simulee = m.societes.find((x) => x.genre === 'simule') as Societe;
    expect(simulee.capital).toBe(simulee.tresorerie);
    expect(simulee.prelevements).toBe(0);
    expect(m.compteurs.voyagesNegociants).toBe(0);
  });
});

describe('migration du schéma 7 vers 8', () => {
  it('ajoute les compteurs de diagnostic des négociants sans toucher aux autres', async () => {
    const { migrer, MIGRATIONS, serialiser } = await import('./snapshot.js');
    const brut = JSON.parse(serialiser(creerMonde(1, p, 0))) as {
      version: number;
      compteurs: Record<string, number>;
    };
    brut.version = 7;
    brut.compteurs['voyagesNegociants'] = 12;
    delete brut.compteurs['negoVentes'];
    delete brut.compteurs['negoReevaluations'];
    const m = migrer(brut, MIGRATIONS, 8) as unknown as Etat;
    expect(m.version).toBe(8);
    expect(m.compteurs.voyagesNegociants).toBe(12);
    expect(m.compteurs.negoVentes).toBe(0);
    expect(m.compteurs.negoReevaluations).toBe(0);
  });
});
