import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EntrepriseFiche, EntrepriseResume, ReponseAnnuaire } from '@magnatte/shared';
import { ClientTest, demarrerTest, type ServeurTest } from './testing.js';

let s: ServeurTest;
let admin: ClientTest;

beforeEach(async () => {
  s = await demarrerTest();
  admin = new ClientTest(s.url);
  const code = s.server.codeInit.courant as string;
  const r = await admin.appel('POST', '/api/initialisation', {
    code,
    nom: 'Admin',
    motDePasse: 'motdepasse-admin',
  });
  expect(r.statut).toBe(200);
});
afterEach(async () => {
  await s.fermer();
});

async function joueur(nom: string): Promise<ClientTest> {
  await admin.appel('POST', '/api/admin/comptes/creer', {
    nom,
    motDePasse: 'motdepasse-joueur',
    role: 'joueur',
  });
  const c = new ClientTest(s.url);
  await c.appel('POST', '/api/connexion', { nom, motDePasse: 'motdepasse-joueur' });
  return c;
}

/** Champs qui ne doivent jamais apparaître dans la charge utile de l'annuaire. */
const INTERDITS = [
  'tresorerie',
  'capital',
  'prelevements',
  'cargaison',
  'ordres',
  'prixAchat',
  'motDePasse',
  'deficitDepuis',
  'historique',
  'proprietaireCompte',
];

describe('annuaire des entreprises', () => {
  it('est réservé aux sessions valides', async () => {
    const anonyme = new ClientTest(s.url);
    expect((await anonyme.appel('GET', '/api/annuaire')).statut).toBe(401);
    expect((await anonyme.appel('GET', '/api/annuaire/entreprise?id=1')).statut).toBe(401);
  });

  it('liste les entreprises simulées et celles des joueurs sans révéler leur trésorerie (charge utile réelle)', async () => {
    const alice = await joueur('Alice');
    await alice.appel('GET', '/api/etat');
    const brut = await fetch(s.url('/api/annuaire?parPage=50'), {
      headers: { cookie: alice.cookie },
    });
    const texte = await brut.text();
    expect(brut.status).toBe(200);
    const r = JSON.parse(texte) as ReponseAnnuaire;
    expect(r.total).toBeGreaterThan(20);
    expect(r.entreprises.length).toBeLessThanOrEqual(50);
    for (const interdit of INTERDITS) expect(texte, interdit).not.toContain(`"${interdit}"`);
    const simulee = r.entreprises.find((e) => e.genre === 'simule' && e.nbSites > 0);
    expect(simulee?.proprietaire).toMatch(/\S+ \S+/);
    expect(simulee?.secteurLibelle).toBeTruthy();
    expect(['petite', 'moyenne', 'grande', 'tres_grande']).toContain(simulee?.taille);
    expect(r.secteurs.length).toBeGreaterThan(3);

    const fiche = await fetch(s.url(`/api/annuaire/entreprise?id=${simulee?.id}`), {
      headers: { cookie: alice.cookie },
    });
    const ficheTexte = await fiche.text();
    for (const interdit of INTERDITS) expect(ficheTexte, interdit).not.toContain(`"${interdit}"`);
    const f = JSON.parse(ficheTexte) as EntrepriseFiche;
    expect(f.id).toBe(simulee?.id);
    expect(f.sites.length).toBeGreaterThan(0);
    expect(f.vehicules).toEqual({ route: 0, mer: 0, air: 0 });
  });

  it('liste aussi les sociétés des joueurs, en marquant les siennes, et respecte la confidentialité', async () => {
    const alice = await joueur('Alice');
    const bob = await joueur('Bob');
    await alice.appel('GET', '/api/etat');
    await bob.appel('GET', '/api/etat');
    await bob.appel('POST', '/api/reglages', { confidentialite: 'anonyme' });
    const vue = (await alice.appel('GET', '/api/annuaire?genre=joueur&parPage=50'))
      .json as unknown as ReponseAnnuaire;
    expect(vue.entreprises.length).toBeGreaterThanOrEqual(2);
    expect(vue.entreprises.some((e) => e.moi)).toBe(true);
    expect(vue.entreprises.filter((e) => e.moi)).toHaveLength(1);
    expect(vue.entreprises.map((e) => e.proprietaire)).toContain('Alice');
    expect(vue.entreprises.map((e) => e.proprietaire)).toContain('Anonyme');
    expect(vue.entreprises.map((e) => e.proprietaire)).not.toContain('Bob');
  });

  it('filtre par secteur, ville, état et texte, et pagine', async () => {
    const alice = await joueur('Alice');
    const tout = (await alice.appel('GET', '/api/annuaire?parPage=50'))
      .json as unknown as ReponseAnnuaire;
    const secteur = tout.secteurs[0]?.cle as string;
    const parSecteur = (await alice.appel('GET', `/api/annuaire?secteur=${secteur}&parPage=50`))
      .json as unknown as ReponseAnnuaire;
    expect(parSecteur.total).toBeGreaterThan(0);
    expect(parSecteur.entreprises.every((e) => e.secteur === secteur)).toBe(true);
    const cible = tout.entreprises[0] as EntrepriseResume;
    const parTexte = (
      await alice.appel(
        'GET',
        `/api/annuaire?q=${encodeURIComponent(cible.nom.slice(0, 5).toUpperCase())}`,
      )
    ).json as unknown as ReponseAnnuaire;
    expect(parTexte.entreprises.some((e) => e.id === cible.id)).toBe(true);
    const siege = cible.siegeId as number;
    const parVille = (await alice.appel('GET', `/api/annuaire?ville=${siege}&parPage=50`))
      .json as unknown as ReponseAnnuaire;
    expect(parVille.entreprises.some((e) => e.id === cible.id)).toBe(true);
    const faillites = (await alice.appel('GET', '/api/annuaire?etat=faillite'))
      .json as unknown as ReponseAnnuaire;
    expect(faillites.total).toBe(0);
    const p1 = (await alice.appel('GET', '/api/annuaire?parPage=5&page=1'))
      .json as unknown as ReponseAnnuaire;
    const p2 = (await alice.appel('GET', '/api/annuaire?parPage=5&page=2'))
      .json as unknown as ReponseAnnuaire;
    expect(p1.entreprises).toHaveLength(5);
    expect(p2.entreprises[0]?.id).not.toBe(p1.entreprises[0]?.id);
  });

  it('valide les paramètres : bornes de taille, valeurs inconnues et texte trop long', async () => {
    const alice = await joueur('Alice');
    for (const mauvais of [
      'parPage=51',
      'parPage=0',
      'parPage=abc',
      'page=0',
      'ville=9999',
      'secteur=inconnu',
      'genre=robot',
      'etat=morte',
      `q=${'x'.repeat(41)}`,
    ]) {
      expect((await alice.appel('GET', `/api/annuaire?${mauvais}`)).statut, mauvais).toBe(400);
    }
    expect((await alice.appel('GET', '/api/annuaire/entreprise?id=abc')).statut).toBe(400);
    expect((await alice.appel('GET', '/api/annuaire/entreprise?id=99999999')).statut).toBe(404);
    expect((await alice.appel('GET', '/api/annuaire/entreprise')).statut).toBe(400);
  });
});
