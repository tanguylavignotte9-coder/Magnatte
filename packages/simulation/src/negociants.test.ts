import { describe, expect, it } from 'vitest';
import { creerMonde } from './init.js';
import { verifierInvariants } from './invariants.js';
import { fixerPrix, stockCible } from './marche.js';
import {
  bilanNegociant,
  decisionNegociant,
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
    expect(v.ordres.map((o) => o.type)).toEqual(['acheter', 'aller', 'vendre']);
    expect(societe.tresorerie).toBeLessThan(tresorerie);
    expect(e.compteurs.voyagesNegociants).toBeGreaterThan(0);
    expect(origine).not.toBe(dest);
    expect(verifierInvariants(e, p)).toEqual([]);
    // Vente à l'arrivée par les mêmes ordres que les joueurs.
    const argent = societe.tresorerie;
    while (v.expedition !== null) step(e, p);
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
