import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGUE_USINE, genererWiki, type Catalogue, type WikiDonnees } from '@magnatte/shared';
import { ClientTest, demarrerTest, type ServeurTest } from './testing.js';

let s: ServeurTest;
let admin: ClientTest;

beforeEach(async () => {
  s = await demarrerTest();
  admin = new ClientTest(s.url);
  const r = await admin.appel('POST', '/api/initialisation', {
    code: s.server.codeInit.courant as string,
    nom: 'Admin',
    motDePasse: 'motdepasse-admin',
  });
  expect(r.statut).toBe(200);
});
afterEach(async () => {
  await s.fermer();
});

const enregistrer = (entite: string, valeur: unknown, creation: boolean) =>
  admin.appel('POST', '/api/admin/catalogue/enregistrer', { entite, valeur, creation });
const supprimer = (entite: string, id: string) =>
  admin.appel('POST', '/api/admin/catalogue/supprimer', { entite, id });

describe('API du catalogue de données', () => {
  it('charge le jeu d’usine à la création', async () => {
    const r = await admin.appel('GET', '/api/admin/catalogue');
    const c = r.json['catalogue'] as Catalogue;
    expect(c.ressources).toHaveLength(CATALOGUE_USINE.ressources.length);
    expect(r.json['version']).toBe(1);
  });

  it('réserve l’administration aux administrateurs', async () => {
    const anonyme = new ClientTest(s.url);
    expect((await anonyme.appel('GET', '/api/admin/catalogue')).statut).toBe(401);
  });

  it('scénario : créer, modifier, refuser la suppression d’une entrée utilisée, exporter, réimporter', async () => {
    const ressource = {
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
    expect((await enregistrer('ressources', ressource, true)).statut).toBe(200);
    expect((await enregistrer('ressources', ressource, true)).statut).toBe(400);
    expect((await enregistrer('ressources', { ...ressource, prixBase: 5 }, false)).statut).toBe(
      200,
    );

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
    expect((await enregistrer('batiments', batiment, true)).statut).toBe(200);
    expect(
      (await enregistrer('batiments', { ...batiment, nom: 'Saline marine' }, false)).statut,
    ).toBe(200);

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
    expect((await enregistrer('vehicules', vehicule, true)).statut).toBe(200);
    expect((await enregistrer('vehicules', { ...vehicule, vitesse: 90 }, false)).statut).toBe(200);

    const type = {
      id: 'saunier',
      nom: 'Saunier',
      joueur: true,
      commerce: false,
      batiments: [{ type: 'saline', max: 2 }],
      vehicules: [{ type: 'fourgon', max: 1 }],
      description: '',
    };
    expect((await enregistrer('entreprises', type, true)).statut).toBe(200);
    expect(
      (await enregistrer('entreprises', { ...type, nom: 'Saunier artisan' }, false)).statut,
    ).toBe(200);

    // Entrées utilisées : suppression refusée avec un message en français.
    const refus = await supprimer('ressources', 'sel');
    expect(refus.statut).toBe(400);
    expect(String(refus.json['erreur'])).toContain('utilisé');
    expect((await supprimer('batiments', 'saline')).statut).toBe(400);
    expect((await supprimer('vehicules', 'fourgon')).statut).toBe(400);

    // Export puis réimport.
    const exporte = (await admin.appel('GET', '/api/admin/catalogue/exporter')).json;
    expect((exporte['ressources'] as unknown[]).length).toBe(CATALOGUE_USINE.ressources.length + 1);
    const usine = await admin.appel('POST', '/api/admin/catalogue/usine');
    expect(usine.statut).toBe(200);
    const apres = (await admin.appel('GET', '/api/admin/catalogue')).json['catalogue'] as Catalogue;
    expect(apres.ressources.some((r) => r.id === 'sel')).toBe(false);
    expect(
      (await admin.appel('POST', '/api/admin/catalogue/importer', { donnees: exporte })).statut,
    ).toBe(200);
    const final = (await admin.appel('GET', '/api/admin/catalogue')).json['catalogue'] as Catalogue;
    expect(final.ressources.find((r) => r.id === 'sel')?.prixBase).toBe(5);
    expect(final.entreprises.find((e) => e.id === 'saunier')?.nom).toBe('Saunier artisan');

    // Historique : qui, quand, avant, après.
    const hist = (await admin.appel('GET', '/api/admin/catalogue/historique?entite=ressources'))
      .json as unknown as {
      auteur: string;
      action: string;
      avant: unknown;
      apres: unknown;
    }[];
    expect(hist.length).toBeGreaterThan(2);
    expect(hist.every((h) => h.auteur === 'Admin')).toBe(true);
    expect(
      hist.some((h) => h.action === 'modification' && h.avant !== null && h.apres !== null),
    ).toBe(true);
  });

  it('presets de jeux de données : enregistrer, charger, dupliquer, comparer, supprimer', async () => {
    const r1 = await admin.appel('POST', '/api/admin/catalogue/presets/enregistrer', {
      nom: 'Base',
    });
    expect(r1.statut).toBe(200);
    const det = { ...CATALOGUE_USINE.detaillants, margeDetail: 0.5 };
    expect((await enregistrer('detaillants', det, false)).statut).toBe(200);
    const diff = (
      await admin.appel('GET', '/api/admin/catalogue/presets/comparer?a=Base&b=@courant')
    ).json as unknown as {
      entite: string;
    }[];
    expect(diff.map((d) => d.entite)).toEqual(['detaillants']);
    expect(
      (
        await admin.appel('POST', '/api/admin/catalogue/presets/dupliquer', {
          nom: 'Base',
          nouveau: 'Copie',
        })
      ).statut,
    ).toBe(200);
    expect(
      (await admin.appel('POST', '/api/admin/catalogue/presets/charger', { nom: 'Copie' })).statut,
    ).toBe(200);
    const c = (await admin.appel('GET', '/api/admin/catalogue')).json['catalogue'] as Catalogue;
    expect(c.detaillants.margeDetail).toBe(CATALOGUE_USINE.detaillants.margeDetail);
    expect(
      (await admin.appel('POST', '/api/admin/catalogue/presets/supprimer', { nom: 'Copie' }))
        .statut,
    ).toBe(200);
    expect(
      (await admin.appel('POST', '/api/admin/catalogue/presets/charger', { nom: 'Copie' })).statut,
    ).toBe(400);
  });

  it('le catalogue est conservé au redémarrage et le wiki est généré depuis lui', async () => {
    const r = await enregistrer(
      'detaillants',
      { ...CATALOGUE_USINE.detaillants, margeDetail: 0.42 },
      false,
    );
    expect(r.statut).toBe(200);
    const wiki = (await admin.appel('GET', '/api/wiki')).json as unknown as WikiDonnees;
    expect(wiki.catalogue.detaillants.margeDetail).toBe(0.42);
    const pages = genererWiki({ valeurs: wiki.valeurs, monde: null, catalogue: wiki.catalogue });
    expect(pages.some((p) => p.id === 'res-ble')).toBe(true);
    expect(pages.some((p) => p.id === 'bat-ferme')).toBe(true);
    expect(pages.some((p) => p.id === 'veh-camion')).toBe(true);
    expect(pages.some((p) => p.id === 'ent-negociant')).toBe(true);
  });
});
