import { describe, expect, it } from 'vitest';
import { INDEX_BIENS } from '@magnatte/shared';
import { appliquerCommande, type Action, type ResultatCommande } from './commandes.js';
import { creerMonde, estVille, VERSION_SCHEMA } from './init.js';
import { verifierInvariants } from './invariants.js';
import { fixerPrix } from './marche.js';
import { paramsSansTransport } from './params.js';
import { indexTrajet, trajetsDe } from './routes.js';
import { creerSociete, valeurNette } from './societes.js';
import { avancer } from './step.js';
import { TICKS_PAR_JOUR, type Etat, type Societe } from './types.js';

const p = paramsSansTransport();
const g = p.biens.length;
const COMPTE = 1;
const BLE = INDEX_BIENS['ble'];
const FER = INDEX_BIENS['minerai_fer'];
const CHARBON = INDEX_BIENS['charbon'];
const ACIER = INDEX_BIENS['acier'];
const CARBURANT = INDEX_BIENS['carburant'];

const agir = (s: Etat, action: Action, compte = COMPTE): ResultatCommande =>
  appliquerCommande(s, p, { tick: s.tick, compte, admin: true, action });
const ok = (r: ResultatCommande): Extract<ResultatCommande, { ok: true }> => {
  if (!r.ok) throw new Error(`Refus inattendu : ${r.erreur}`);
  return r;
};
const erreur = (r: ResultatCommande): string => (r.ok ? 'aucune erreur' : r.erreur);

interface Decor {
  s: Etat;
  societe: Societe;
  a: number;
  b: number;
  port: number;
  autrePort: number;
}

function decor(graine = 1): Decor {
  const s = creerMonde(graine, p, Date.UTC(2026, 0, 1));
  const table = trajetsDe(s.carte).trajets;
  const n = s.carte.lieux.length;
  const villes = s.carte.lieux.filter(estVille);
  const a = villes[0];
  const b = villes.find((v) => v.id !== a.id && table[indexTrajet(n, a.id, v.id, 'route')] != null);
  const ports = s.carte.liaisons.filter((l) => l.mode === 'mer');
  if (b === undefined || ports.length === 0) throw new Error('Carte de test inadaptée.');
  const societe = creerSociete(s, p, COMPTE, 'Test');
  ok(agir(s, { type: 'donner_argent', societe: societe.id, montant: 10_000_000 }));
  return { s, societe, a: a.id, b: b.id, port: ports[0].a, autrePort: ports[0].b };
}

const camion = (d: Decor, lieu = d.a): number =>
  ok(agir(d.s, { type: 'louer_vehicule', societe: d.societe.id, lieu, mode: 'route' }))
    .vehicule as number;

describe('sociétés supplémentaires', () => {
  it('la première est offerte, les suivantes coûtent et ont des frais récurrents', () => {
    const d = decor();
    expect(d.societe.offerte).toBe(true);
    const avant = d.societe.tresorerie;
    const r = ok(agir(d.s, { type: 'creer_societe', nom: 'Seconde', payeur: d.societe.id }));
    expect(d.societe.tresorerie).toBe(avant - p.societe.creationCout);
    const seconde = d.s.societes.find((x) => x.id === r.vehicule) as Societe;
    expect(seconde.offerte).toBe(false);
    expect(seconde.tresorerie).toBe(0);
    ok(agir(d.s, { type: 'virer_argent', de: d.societe.id, vers: seconde.id, montant: 1000 }));
    expect(seconde.tresorerie).toBe(1000);
    avancer(d.s, p, TICKS_PAR_JOUR);
    expect(seconde.tresorerie).toBe(1000 - p.societe.fraisJour);
    expect(d.societe.tresorerie).toBe(avant - p.societe.creationCout - 1000);
  });

  it('refuse un nom invalide, un doublon, un payeur sans argent ou étranger', () => {
    const d = decor();
    expect(erreur(agir(d.s, { type: 'creer_societe', nom: 'x', payeur: d.societe.id }))).toMatch(
      /nom/,
    );
    expect(erreur(agir(d.s, { type: 'creer_societe', nom: 'test', payeur: d.societe.id }))).toMatch(
      /déjà/,
    );
    expect(
      erreur(agir(d.s, { type: 'creer_societe', nom: 'Autre', payeur: d.societe.id }, 2)),
    ).toMatch(/appartient/);
    d.societe.tresorerie = 1;
    expect(
      erreur(agir(d.s, { type: 'creer_societe', nom: 'Autre', payeur: d.societe.id })),
    ).toMatch(/insuffisante/);
  });

  it('chaque société garde sa trésorerie, ses véhicules et ses entrepôts', () => {
    const d = decor();
    const seconde = ok(agir(d.s, { type: 'creer_societe', nom: 'Seconde', payeur: d.societe.id }))
      .vehicule as number;
    ok(agir(d.s, { type: 'virer_argent', de: d.societe.id, vers: seconde, montant: 5000 }));
    ok(agir(d.s, { type: 'louer_vehicule', societe: seconde, lieu: d.a, mode: 'route' }));
    expect(d.s.vehicules.filter((v) => v.societe === d.societe.id)).toHaveLength(0);
    expect(
      erreur(agir(d.s, { type: 'virer_argent', de: seconde, vers: seconde, montant: 1 })),
    ).toMatch(/différentes/);
  });

  it('faillite : trésorerie négative au-delà du délai = actifs vendus, petit capital, jamais exclu', () => {
    const d = decor();
    ok(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: d.a }));
    ok(agir(d.s, { type: 'acheter_vehicule', societe: d.societe.id, lieu: d.a, mode: 'route' }));
    d.societe.tresorerie = -1;
    avancer(d.s, p, 1);
    expect(d.societe.deficitDepuis).not.toBeNull();
    avancer(d.s, p, p.societe.faillite + 1);
    expect(d.s.vehicules).toHaveLength(0);
    expect(d.s.entrepots).toHaveLength(0);
    expect(d.societe.tresorerie).toBe(p.societe.capitalFaillite);
    expect(d.s.evenements.some((e) => e.type === 'faillite')).toBe(true);
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });
});

describe('entrepôts et stockage', () => {
  it('se loue dans une ville, un seul par société et par ville, loyer chaque jour', () => {
    const d = decor();
    const avant = d.societe.tresorerie;
    ok(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: d.a }));
    expect(d.societe.tresorerie).toBe(avant - p.entrepot.loyerJour);
    expect(erreur(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: d.a }))).toMatch(
      /déjà/,
    );
    const site = d.s.carte.lieux.find((l) => !estVille(l)) as { id: number };
    expect(
      erreur(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: site.id })),
    ).toMatch(/ville/);
    avancer(d.s, p, TICKS_PAR_JOUR);
    expect(d.societe.tresorerie).toBe(avant - 2 * p.entrepot.loyerJour);
  });

  it('achète vers l’entrepôt, vend depuis l’entrepôt, charge et décharge un véhicule présent', () => {
    const d = decor();
    ok(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: d.a }));
    const e = d.s.entrepots[0];
    const v = camion(d);
    ok(
      agir(d.s, {
        type: 'acheter',
        cible: { type: 'entrepot', id: e.id },
        bien: BLE,
        quantite: 100,
      }),
    );
    expect(e.quantite[BLE]).toBe(100);
    ok(
      agir(d.s, {
        type: 'transferer',
        de: { type: 'entrepot', id: e.id },
        vers: { type: 'vehicule', id: v },
        bien: BLE,
        quantite: 15,
      }),
    );
    expect(d.s.vehicules[0].cargaison?.quantite).toBe(15);
    expect(e.quantite[BLE]).toBe(85);
    ok(
      agir(d.s, {
        type: 'transferer',
        de: { type: 'vehicule', id: v },
        vers: { type: 'entrepot', id: e.id },
        bien: BLE,
        quantite: null,
      }),
    );
    expect(d.s.vehicules[0].cargaison).toBeNull();
    expect(e.quantite[BLE]).toBe(100);
    const tresorerie = d.societe.tresorerie;
    ok(
      agir(d.s, {
        type: 'vendre',
        source: { type: 'entrepot', id: e.id },
        bien: BLE,
        quantite: null,
      }),
    );
    expect(e.quantite[BLE]).toBe(0);
    expect(d.societe.tresorerie).toBeGreaterThan(tresorerie);
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('refuse : entrepôt plein, véhicule absent de la ville, entrepôt non vide rendu', () => {
    const d = decor();
    ok(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: d.a }));
    const e = d.s.entrepots[0];
    const volume = (p.biens[BLE] as { volume: number }).volume;
    const trop = Math.ceil(p.entrepot.capacite / volume) + 1;
    d.s.marches[d.a * g + BLE].stock = trop * 2;
    expect(
      erreur(
        agir(d.s, {
          type: 'acheter',
          cible: { type: 'entrepot', id: e.id },
          bien: BLE,
          quantite: trop,
        }),
      ),
    ).toMatch(/plein/);
    ok(
      agir(d.s, { type: 'acheter', cible: { type: 'entrepot', id: e.id }, bien: BLE, quantite: 5 }),
    );
    const loin = camion(d, d.b);
    expect(
      erreur(
        agir(d.s, {
          type: 'transferer',
          de: { type: 'entrepot', id: e.id },
          vers: { type: 'vehicule', id: loin },
          bien: BLE,
          quantite: 1,
        }),
      ),
    ).toMatch(/même ville/);
    expect(erreur(agir(d.s, { type: 'rendre_entrepot', entrepot: e.id }))).toMatch(/vide/);
  });

  it('un entrepôt vide dont le loyer reste impayé est repris', () => {
    const d = decor();
    ok(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: d.a }));
    d.societe.tresorerie = 0;
    d.societe.deficitDepuis = null;
    // Les jours passent sans argent : la société finira en faillite, mais l'entrepôt vide part avant.
    const copie = { ...p, societe: { ...p.societe, faillite: 1e9 } };
    avancer(d.s, copie, TICKS_PAR_JOUR * (p.entrepot.joursImpayes + 1));
    expect(d.s.entrepots).toHaveLength(0);
  });
});

describe('ordres des véhicules', () => {
  it('exécute acheter, aller, vendre dans l’ordre puis s’arrête avec un message', () => {
    const d = decor();
    const v = camion(d);
    ok(
      agir(d.s, {
        type: 'definir_ordres',
        vehicule: v,
        ordres: [
          { type: 'acheter', bien: BLE, quantite: 20 },
          { type: 'aller', destination: d.b },
          { type: 'vendre', quantite: null },
        ],
        boucle: false,
      }),
    );
    const lancement = ok(agir(d.s, { type: 'lancer_ordres', vehicule: v }));
    expect(lancement.message).toMatch(/en route/);
    const veh = d.s.vehicules[0];
    expect(veh.cargaison?.quantite).toBe(20);
    expect(
      erreur(agir(d.s, { type: 'definir_ordres', vehicule: v, ordres: [], boucle: false })),
    ).toMatch(/arrêt/);
    avancer(d.s, p, 24 * 60);
    expect(veh.statut).toBe('arret');
    expect(veh.cargaison).toBeNull();
    expect(veh.lieu).toBe(d.b);
    expect(veh.message).toMatch(/terminés/);
    expect(d.s.evenements.map((e) => e.type)).toContain('ordres_termines');
  });

  it('répète la liste en boucle et s’arrête clairement quand un ordre est impossible', () => {
    const d = decor();
    const v = camion(d);
    ok(
      agir(d.s, {
        type: 'definir_ordres',
        vehicule: v,
        ordres: [
          { type: 'acheter', bien: BLE, quantite: 5 },
          { type: 'aller', destination: d.b },
          { type: 'vendre', quantite: null },
          { type: 'aller', destination: d.a },
        ],
        boucle: true,
      }),
    );
    ok(agir(d.s, { type: 'lancer_ordres', vehicule: v }));
    avancer(d.s, p, 3 * 24 * 60);
    const veh = d.s.vehicules[0];
    expect(veh.statut).toBe('ordres');
    expect(d.s.evenements.filter((e) => e.type === 'vehicule_arrive').length).toBeGreaterThan(2);
    // Plus d'argent : l'achat de la prochaine boucle est impossible.
    d.societe.tresorerie = 0;
    avancer(d.s, p, 6 * 24 * 60);
    expect(veh.statut).toBe('bloque');
    expect(veh.message).toMatch(/insuffisante/);
    expect(d.s.evenements.map((e) => e.type)).toContain('ordres_bloques');
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('refuse une liste invalide', () => {
    const d = decor();
    const v = camion(d);
    expect(
      erreur(
        agir(d.s, {
          type: 'definir_ordres',
          vehicule: v,
          ordres: [{ type: 'aller', destination: 999 }],
          boucle: false,
        }),
      ),
    ).toMatch(/destination/);
    expect(
      erreur(
        agir(d.s, {
          type: 'definir_ordres',
          vehicule: v,
          ordres: Array.from({ length: p.ordresMax + 1 }, () => ({
            type: 'vendre' as const,
            quantite: null,
          })),
          boucle: false,
        }),
      ),
    ).toMatch(/au plus/);
    expect(erreur(agir(d.s, { type: 'lancer_ordres', vehicule: v }))).toMatch(/Aucun ordre/);
  });
});

describe('carburant', () => {
  it('chaque trajet achète du carburant au marché de départ, avec impact sur le prix et le stock', () => {
    const d = decor();
    const v = camion(d);
    const marche = d.s.marches[d.a * g + CARBURANT];
    const stock = marche.stock;
    const prix = marche.prix;
    const tresorerie = d.societe.tresorerie;
    ok(agir(d.s, { type: 'deplacer', vehicule: v, destination: d.b }));
    expect(marche.stock).toBeLessThan(stock);
    expect(marche.prix).toBeGreaterThanOrEqual(prix);
    expect(d.societe.tresorerie).toBeLessThan(tresorerie);
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('refuse clairement si le stock local de carburant est insuffisant', () => {
    const d = decor();
    const v = camion(d);
    d.s.marches[d.a * g + CARBURANT].stock = 0;
    expect(erreur(agir(d.s, { type: 'deplacer', vehicule: v, destination: d.b }))).toMatch(
      /Carburant insuffisant/,
    );
    expect(d.s.vehicules[0].expedition).toBeNull();
  });
});

describe('cargos et avions-cargos', () => {
  it('un cargo n’existe que dans un port, un avion que dans un aéroport', () => {
    const d = decor();
    const sansPort = d.s.carte.lieux.find((l) => estVille(l) && !l.port) as { id: number };
    expect(
      erreur(
        agir(d.s, {
          type: 'louer_vehicule',
          societe: d.societe.id,
          lieu: sansPort.id,
          mode: 'mer',
        }),
      ),
    ).toMatch(/port/);
    const sansAeroport = d.s.carte.lieux.find((l) => estVille(l) && !l.aeroport) as { id: number };
    expect(
      erreur(
        agir(d.s, {
          type: 'louer_vehicule',
          societe: d.societe.id,
          lieu: sansAeroport.id,
          mode: 'air',
        }),
      ),
    ).toMatch(/aéroport/);
  });

  it('un cargo navigue entre ports sur les liaisons maritimes ; transbordement par l’entrepôt du port', () => {
    const d = decor();
    const cargo = ok(
      agir(d.s, { type: 'louer_vehicule', societe: d.societe.id, lieu: d.port, mode: 'mer' }),
    ).vehicule as number;
    ok(
      agir(d.s, {
        type: 'acheter',
        cible: { type: 'vehicule', id: cargo },
        bien: BLE,
        quantite: 200,
      }),
    );
    expect(
      erreur(
        agir(d.s, { type: 'deplacer', vehicule: cargo, destination: d.a === d.port ? d.b : d.a }),
      ),
    ).toMatch(/liaison maritime/);
    ok(agir(d.s, { type: 'deplacer', vehicule: cargo, destination: d.autrePort }));
    avancer(d.s, p, 3 * 24 * 60);
    expect(d.s.vehicules[0].lieu).toBe(d.autrePort);
    ok(agir(d.s, { type: 'louer_entrepot', societe: d.societe.id, lieu: d.autrePort }));
    ok(
      agir(d.s, {
        type: 'transferer',
        de: { type: 'vehicule', id: cargo },
        vers: { type: 'entrepot', id: d.s.entrepots[0].id },
        bien: BLE,
        quantite: null,
      }),
    );
    expect(d.s.entrepots[0].quantite[BLE]).toBe(200);
  });

  it('file de chargement : un port charge un volume limité par jour, les autres attendent le lendemain', () => {
    const d = decor();
    const limite = { ...p, chargementJour: { ...p.chargementJour, mer: 300 } };
    const agirL = (action: Action): ResultatCommande =>
      appliquerCommande(d.s, limite, { tick: d.s.tick, compte: COMPTE, admin: true, action });
    const ids = [1, 2].map(
      (): number =>
        ok(agirL({ type: 'louer_vehicule', societe: d.societe.id, lieu: d.port, mode: 'mer' }))
          .vehicule as number,
    );
    for (const id of ids)
      ok(agirL({ type: 'acheter', cible: { type: 'vehicule', id }, bien: BLE, quantite: 250 }));
    const premier = ok(agirL({ type: 'deplacer', vehicule: ids[0], destination: d.autrePort }));
    expect(premier.message).toMatch(/en route/);
    const second = ok(agirL({ type: 'deplacer', vehicule: ids[1], destination: d.autrePort }));
    expect(second.message).toMatch(/file de chargement/);
    const attendant = d.s.vehicules.find((v) => v.id === ids[1]) as (typeof d.s.vehicules)[number];
    expect(attendant.attenteDepuis).not.toBeNull();
    avancer(d.s, limite, TICKS_PAR_JOUR + 1);
    expect(attendant.attenteDepuis).toBeNull();
    expect(attendant.expedition ?? attendant.lieu).not.toBeNull();
    expect(verifierInvariants(d.s, limite)).toEqual([]);
  });

  it('un avion-cargo ne vole qu’entre aéroports', () => {
    const d = decor();
    const air = d.s.carte.liaisons.find((l) => l.mode === 'air');
    if (air === undefined) return;
    const avion = ok(
      agir(d.s, { type: 'louer_vehicule', societe: d.societe.id, lieu: air.a, mode: 'air' }),
    ).vehicule as number;
    ok(agir(d.s, { type: 'deplacer', vehicule: avion, destination: air.b }));
    avancer(d.s, p, 24 * 60);
    expect(d.s.vehicules[0].lieu).toBe(air.b);
  });
});

describe('bâtiments de production', () => {
  function sitePour(d: Decor, bien: number): { id: number } {
    return d.s.carte.lieux.find((l) => l.ressources.some((r) => r.bien === bien)) as { id: number };
  }

  it('se construit selon le niveau : extraction sur un site qui fournit la ressource, usines en ville', () => {
    const d = decor();
    const site = sitePour(d, FER);
    expect(
      erreur(
        agir(d.s, { type: 'construire_batiment', societe: d.societe.id, lieu: d.a, bien: FER }),
      ),
    ).toMatch(/site/);
    expect(
      erreur(
        agir(d.s, { type: 'construire_batiment', societe: d.societe.id, lieu: site.id, bien: BLE }),
      ),
    ).toMatch(/ne fournit pas/);
    const avant = d.societe.tresorerie;
    ok(agir(d.s, { type: 'construire_batiment', societe: d.societe.id, lieu: site.id, bien: FER }));
    expect(d.societe.tresorerie).toBe(avant - p.batiment.cout[1]);
    const mega = d.s.carte.lieux.find((l) => l.type === 'megalopole') as { id: number };
    expect(
      erreur(
        agir(d.s, {
          type: 'construire_batiment',
          societe: d.societe.id,
          lieu: mega.id,
          bien: ACIER,
        }),
      ),
    ).toMatch(/ville/);
    expect(
      erreur(
        agir(d.s, {
          type: 'construire_batiment',
          societe: d.societe.id,
          lieu: (d.s.carte.lieux.find((l) => l.type === 'ville') as { id: number }).id,
          bien: INDEX_BIENS['automobiles'],
        }),
      ),
    ).toMatch(/grande ville|mégalopole/);
  });

  it('produit un volume par jour, s’arrête sans intrants, borne sa sortie et paie des salaires', () => {
    const d = decor();
    const site = sitePour(d, FER);
    ok(agir(d.s, { type: 'construire_batiment', societe: d.societe.id, lieu: site.id, bien: FER }));
    const b = d.s.batiments[0];
    avancer(d.s, p, TICKS_PAR_JOUR);
    expect(b.sortie).toBeCloseTo(p.batiment.volumeJour[1], 3);
    avancer(d.s, p, 5 * TICKS_PAR_JOUR);
    expect(b.sortie).toBeCloseTo(p.batiment.stockSortieJours * p.batiment.volumeJour[1], 3);
    expect(b.arret).toBe('sortie_pleine');
    expect(d.societe.historique.some((t) => t.libelle.startsWith('Salaires'))).toBe(true);
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('une usine sans intrants est arrêtée, puis tourne quand on livre ses intrants', () => {
    const d = decor();
    const ville = d.s.carte.lieux.find((l) => l.type === 'ville' || l.type === 'grande_ville') as {
      id: number;
    };
    ok(
      agir(d.s, {
        type: 'construire_batiment',
        societe: d.societe.id,
        lieu: ville.id,
        bien: ACIER,
      }),
    );
    const b = d.s.batiments[0];
    avancer(d.s, p, 60);
    expect(b.arret).toBe('intrants');
    expect(b.sortie).toBe(0);
    expect(d.s.evenements.some((e) => e.type === 'production_arretee')).toBe(true);
    const v = camion(d, ville.id);
    for (const [bien, q] of [
      [FER, 10],
      [CHARBON, 6],
    ] as const) {
      d.s.marches[ville.id * g + bien].stock += q;
      d.s.bilan.initial[bien] = d.s.bilan.initial[bien] + q;
      ok(agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: v }, bien, quantite: q }));
      ok(
        agir(d.s, {
          type: 'transferer',
          de: { type: 'vehicule', id: v },
          vers: { type: 'batiment', id: b.id },
          bien,
          quantite: null,
        }),
      );
    }
    ok(agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: v }, bien: BLE, quantite: 1 }));
    expect(
      erreur(
        agir(d.s, {
          type: 'transferer',
          de: { type: 'vehicule', id: v },
          vers: { type: 'batiment', id: b.id },
          bien: BLE,
          quantite: 1,
        }),
      ),
    ).toMatch(/intrant/);
    avancer(d.s, p, 60);
    expect(b.sortie).toBeGreaterThan(0);
    expect(b.arret).toBeNull();
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('se démolit quand ses stocks sont vides et compte dans la valeur nette', () => {
    const d = decor();
    const site = sitePour(d, FER);
    ok(agir(d.s, { type: 'construire_batiment', societe: d.societe.id, lieu: site.id, bien: FER }));
    const net = valeurNette(d.s, p, d.societe);
    expect(net).toBeGreaterThan(d.societe.tresorerie);
    avancer(d.s, p, 60);
    expect(erreur(agir(d.s, { type: 'demolir_batiment', batiment: d.s.batiments[0].id }))).toMatch(
      /Videz/,
    );
  });
});

describe('chaîne complète : extraire, transporter, transformer, vendre', () => {
  it('une société extrait du minerai et du charbon, les transporte vers une usine d’acier et vend l’acier', () => {
    const d = decor();
    const table = trajetsDe(d.s.carte).trajets;
    const n = d.s.carte.lieux.length;
    const relie = (x: number, y: number): boolean => table[indexTrajet(n, x, y, 'route')] != null;
    const lieux = d.s.carte.lieux;
    const trouver = (bien: number, usine: number): { id: number } | undefined =>
      lieux.find((l) => l.ressources.some((r) => r.bien === bien) && relie(l.id, usine));
    const usine = lieux.find(
      (l) =>
        (l.type === 'ville' || l.type === 'grande_ville') &&
        trouver(FER, l.id) !== undefined &&
        trouver(CHARBON, l.id) !== undefined,
    ) as { id: number };
    const mine = trouver(FER, usine.id) as { id: number };
    const charbonnage = trouver(CHARBON, usine.id) as { id: number };
    const id = d.societe.id;
    const debut = d.societe.tresorerie;
    ok(agir(d.s, { type: 'construire_batiment', societe: id, lieu: mine.id, bien: FER }));
    ok(
      agir(d.s, { type: 'construire_batiment', societe: id, lieu: charbonnage.id, bien: CHARBON }),
    );
    ok(agir(d.s, { type: 'construire_batiment', societe: id, lieu: usine.id, bien: ACIER }));
    const [bFer, bCharbon, bUsine] = d.s.batiments;
    const capex = p.batiment.cout[1] * 2 + p.batiment.cout[2];
    const flotte = [
      { id: camion(d, usine.id), site: mine.id, bien: FER, source: bFer.id },
      { id: camion(d, usine.id), site: charbonnage.id, bien: CHARBON, source: bCharbon.id },
    ];
    const prixAvant = d.s.marches[usine.id * g + ACIER].prix;
    let ventes = 0;
    for (let tick = 0; tick < 14 * TICKS_PAR_JOUR; tick += 30) {
      avancer(d.s, p, 30);
      // Monde d'essai sans négociants : personne n'approvisionne les villes en carburant, on le leur apporte.
      for (const lieu of [usine.id, mine.id, charbonnage.id]) fixerPrix(d.s, p, lieu, CARBURANT, 1);
      for (const c of flotte) {
        const v = d.s.vehicules.find((y) => y.id === c.id) as (typeof d.s.vehicules)[number];
        if (v.expedition !== null) continue;
        const bat = { type: 'batiment' as const, id: bUsine.id };
        const veh = { type: 'vehicule' as const, id: c.id };
        if (v.lieu === usine.id && v.cargaison !== null)
          agir(d.s, { type: 'transferer', de: veh, vers: bat, bien: c.bien, quantite: null });
        if (v.lieu === usine.id && v.cargaison === null)
          agir(d.s, { type: 'deplacer', vehicule: c.id, destination: c.site });
        if (v.lieu === c.site) {
          const r = agir(d.s, {
            type: 'transferer',
            de: { type: 'batiment', id: c.source },
            vers: veh,
            bien: c.bien,
            quantite: null,
          });
          if (r.ok) ok(agir(d.s, { type: 'deplacer', vehicule: c.id, destination: usine.id }));
        }
      }
      if (bUsine.sortie > 20) {
        const r = agir(d.s, {
          type: 'vendre',
          source: { type: 'batiment', id: bUsine.id },
          bien: ACIER,
          quantite: null,
        });
        if (r.ok) ventes += r.montant;
      }
    }
    expect(ventes).toBeGreaterThan(0);
    expect(d.s.marches[usine.id * g + ACIER].prix).not.toBe(prixAvant);
    expect(verifierInvariants(d.s, p)).toEqual([]);
    // Résultat d'exploitation (hors construction) : ventes moins salaires, carburant, location des camions.
    const exploitation = d.societe.tresorerie - debut + capex;
    expect(
      exploitation,
      `ventes ${Math.round(ventes)} €, exploitation ${Math.round(exploitation)} €`,
    ).toBeGreaterThan(0);
  });
});

describe('snapshot', () => {
  it('migre un snapshot du schéma 3 : sociétés, véhicules et champs nouveaux', async () => {
    const { deserialiser, serialiser } = await import('./snapshot.js');
    const d = decor();
    camion(d);
    const sans = (o: Record<string, unknown>, cles: string[]): Record<string, unknown> =>
      Object.fromEntries(Object.entries(o).filter(([k]) => !cles.includes(k)));
    const complet = JSON.parse(serialiser(d.s)) as Record<string, unknown>;
    const brut = sans(complet, [
      'entrepots',
      'batiments',
      'chargements',
      'evenements',
      'prochainIdEntrepot',
      'prochainIdBatiment',
      'prochainIdEvenement',
    ]);
    brut['societes'] = (complet['societes'] as Record<string, unknown>[]).map((x) =>
      sans(x, ['offerte', 'prochaineFacture', 'deficitDepuis']),
    );
    brut['vehicules'] = (complet['vehicules'] as Record<string, unknown>[]).map((v) =>
      sans(v, ['mode', 'boucle', 'curseur', 'statut', 'message', 'attenteDepuis']),
    );
    brut['version'] = 3;
    const etat = deserialiser(JSON.stringify(brut));
    expect(etat.version).toBe(VERSION_SCHEMA);
    expect(etat.vehicules[0].mode).toBe('route');
    expect(etat.societes.find((x) => x.genre === 'joueur')?.offerte).toBe(true);
    expect(etat.entrepots).toEqual([]);
    expect(verifierInvariants(etat, p)).toEqual([]);
  });
});
