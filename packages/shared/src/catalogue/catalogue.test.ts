import { describe, expect, it } from 'vitest';
import {
  CATALOGUE_USINE,
  ErreurCatalogue,
  comparerCatalogues,
  enregistrerEntree,
  enregistrerUnique,
  exporterCatalogue,
  importerCatalogue,
  supprimerEntree,
  usagesDe,
  validerCatalogue,
  type Catalogue,
} from './index.js';

const nouvelleRessource = {
  id: 'sel',
  nom: 'Sel',
  classe: 'brute',
  poidsKg: 1,
  volumeL: 1,
  prixBase: 3,
  echangeable: true,
  sitesExtraction: ['mine'],
  description: 'Du sel.',
};

describe('catalogue : jeu d’usine', () => {
  it('se charge et valide', () => {
    expect(validerCatalogue(CATALOGUE_USINE)).toEqual([]);
    expect(CATALOGUE_USINE.ressources.length).toBe(30);
    expect(CATALOGUE_USINE.vehicules.map((v) => v.mode).sort()).toEqual(['air', 'eau', 'terre']);
  });

  it('couvre toutes les productions de l’ancien jeu de biens et un entrepôt sans production', () => {
    const sorties = new Set(
      CATALOGUE_USINE.batiments.flatMap((b) =>
        b.productions.flatMap((p) => p.sorties.map((s) => s.ressource)),
      ),
    );
    expect(sorties.size).toBe(30);
    expect(CATALOGUE_USINE.batiments.find((b) => b.id === 'entrepot')?.productions).toEqual([]);
  });

  it('contient les types d’entreprise demandés', () => {
    const ids = CATALOGUE_USINE.entreprises.map((e) => e.id);
    for (const id of [
      'exploitant',
      'industriel',
      'assembleur',
      'transporteur',
      'negociant',
      'entreprise_generale',
    ])
      expect(ids).toContain(id);
  });
});

describe('catalogue : édition', () => {
  it('crée, modifie une ressource, un bâtiment, un véhicule, un type d’entreprise', () => {
    let c: Catalogue = enregistrerEntree(CATALOGUE_USINE, 'ressources', nouvelleRessource, true);
    c = enregistrerEntree(c, 'ressources', { ...nouvelleRessource, prixBase: 4 }, false);
    expect(c.ressources.find((r) => r.id === 'sel')?.prixBase).toBe(4);

    const batiment = {
      id: 'saline',
      nom: 'Saline',
      lieux: ['mine'],
      productions: [
        {
          id: 'sel',
          nom: 'Sel',
          entrees: [],
          sorties: [{ ressource: 'sel', quantite: 5 }],
          dureeTicks: 60,
          coutCycle: 10,
        },
      ],
      stockage: { ressources: ['sel'], capaciteL: 1000 },
      salariesMax: 3,
      payeJour: 30,
      coutConstruction: 1000,
      coutJour: 10,
      description: '',
    };
    c = enregistrerEntree(c, 'batiments', batiment, true);
    c = enregistrerEntree(c, 'batiments', { ...batiment, nom: 'Saline marine' }, false);

    const vehicule = {
      id: 'fourgon',
      nom: 'Fourgon',
      mode: 'terre',
      vitesse: 80,
      capaciteL: 500,
      capaciteKg: 800,
      carburant: 'carburant',
      autonomieKm: 600,
      consommationParKm: 0.002,
      prixAchat: 8000,
      coutJour: 20,
      description: '',
    };
    c = enregistrerEntree(c, 'vehicules', vehicule, true);
    c = enregistrerEntree(c, 'vehicules', { ...vehicule, vitesse: 90 }, false);

    const type = {
      id: 'saunier',
      nom: 'Saunier',
      joueur: true,
      commerce: false,
      batiments: [{ type: 'saline', max: 2 }],
      vehicules: [{ type: 'fourgon', max: 1 }],
      description: '',
    };
    c = enregistrerEntree(c, 'entreprises', type, true);
    c = enregistrerEntree(c, 'entreprises', { ...type, nom: 'Saunier artisan' }, false);
    expect(validerCatalogue(c)).toEqual([]);

    // Une entrée utilisée ne peut pas être supprimée.
    expect(usagesDe(c, 'ressources', 'sel').length).toBeGreaterThan(0);
    expect(() => supprimerEntree(c, 'ressources', 'sel')).toThrow(/utilisé/);
    expect(() => supprimerEntree(c, 'batiments', 'saline')).toThrow(ErreurCatalogue);
    expect(() => supprimerEntree(c, 'vehicules', 'fourgon')).toThrow(/utilisé/);
    // Dans l’ordre inverse des dépendances, tout se supprime.
    c = supprimerEntree(c, 'entreprises', 'saunier');
    c = supprimerEntree(c, 'vehicules', 'fourgon');
    c = supprimerEntree(c, 'batiments', 'saline');
    c = supprimerEntree(c, 'ressources', 'sel');
    expect(comparerCatalogues(c, CATALOGUE_USINE)).toEqual([]);
  });

  it('refuse les doublons, les références inexistantes et les valeurs hors bornes', () => {
    expect(() =>
      enregistrerEntree(CATALOGUE_USINE, 'ressources', { ...nouvelleRessource, id: 'ble' }, true),
    ).toThrow(/existe déjà/);
    expect(() =>
      enregistrerEntree(CATALOGUE_USINE, 'ressources', { ...nouvelleRessource, poidsKg: -1 }, true),
    ).toThrow(/hors bornes/);
    expect(() =>
      enregistrerEntree(
        CATALOGUE_USINE,
        'vehicules',
        { ...CATALOGUE_USINE.vehicules[0], carburant: 'inconnu' },
        false,
      ),
    ).toThrow(/inexistante/);
  });

  it('refuse une extraction sur un lieu qui ne fournit pas la ressource', () => {
    const ferme = CATALOGUE_USINE.batiments.find((b) => b.id === 'ferme');
    expect(() =>
      enregistrerEntree(CATALOGUE_USINE, 'batiments', { ...ferme, lieux: ['ville'] }, false),
    ).toThrow(/aucun lieu autorisé/);
  });

  it('exporte puis réimporte à l’identique (complet et par entité)', () => {
    const exporte: unknown = JSON.parse(JSON.stringify(exporterCatalogue(CATALOGUE_USINE)));
    expect(
      comparerCatalogues(importerCatalogue(CATALOGUE_USINE, exporte), CATALOGUE_USINE),
    ).toEqual([]);
    const partiel = exporterCatalogue(CATALOGUE_USINE, 'detaillants');
    expect(importerCatalogue(CATALOGUE_USINE, partiel).detaillants).toEqual(
      CATALOGUE_USINE.detaillants,
    );
    expect(() => importerCatalogue(CATALOGUE_USINE, { ressources: [{ id: 'x' }] })).toThrow(
      ErreurCatalogue,
    );
    expect(() => importerCatalogue(CATALOGUE_USINE, { inconnu: [] })).toThrow(/inconnue/);
  });

  it('modifie les entités uniques', () => {
    const c = enregistrerUnique(CATALOGUE_USINE, 'detaillants', {
      ...CATALOGUE_USINE.detaillants,
      margeDetail: 0.4,
    });
    expect(c.detaillants.margeDetail).toBe(0.4);
    expect(() =>
      enregistrerUnique(CATALOGUE_USINE, 'pnj', {
        lignes: [{ typeEntreprise: 'x', ville: '*', nombre: 1 }],
      }),
    ).toThrow(ErreurCatalogue);
  });
});
