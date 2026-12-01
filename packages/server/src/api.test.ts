import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  CONFIRMATION_NOUVELLE_PARTIE,
  NOM_COOKIE_SESSION,
  WS_PATH,
  parseServerMessage,
  type CompteInfo,
  type DifferencePreset,
  type PresetInfo,
  type VariableInfo,
} from '@magnatte/shared';
import { rawDataToString } from './ws-data.js';
import { ClientTest, demarrerTest, type ServeurTest } from './testing.js';

let s: ServeurTest;
let admin: ClientTest;

beforeEach(async () => {
  s = await demarrerTest();
  admin = new ClientTest(s.url);
});
afterEach(async () => {
  await s.fermer();
});

async function initialiser(client: ClientTest = admin): Promise<void> {
  const code = s.server.codeInit.courant as string;
  const r = await client.appel('POST', '/api/initialisation', {
    code,
    nom: 'Admin',
    motDePasse: 'motdepasse-admin',
  });
  expect(r.statut).toBe(200);
}

async function creerJoueur(nom = 'Alice'): Promise<ClientTest> {
  const r = await admin.appel('POST', '/api/admin/comptes/creer', {
    nom,
    motDePasse: 'motdepasse-joueur',
    role: 'joueur',
  });
  expect(r.statut).toBe(200);
  const joueur = new ClientTest(s.url);
  expect(
    (await joueur.appel('POST', '/api/connexion', { nom, motDePasse: 'motdepasse-joueur' })).statut,
  ).toBe(200);
  return joueur;
}

describe('premier lancement et code d’initialisation', () => {
  it('propose l’initialisation tant qu’aucun compte n’existe, puis plus du tout', async () => {
    const avant = await admin.appel('GET', '/api/session');
    expect(avant.json).toMatchObject({ connecte: false, initialisationRequise: true });
    await initialiser();
    const apres = await admin.appel('GET', '/api/session');
    expect(apres.json).toMatchObject({ connecte: true, initialisationRequise: false });
    expect((apres.json['compte'] as CompteInfo).role).toBe('admin');
  });

  it('refuse un mauvais code, bloque les essais répétés et n’a pas créé de compte', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await admin.appel('POST', '/api/initialisation', {
        code: 'AAAA-AAAA-AAAA',
        nom: 'Pirate',
        motDePasse: 'motdepasse-pirate',
      });
      expect(r.statut).toBe(403);
      expect(r.json['erreur']).toBe('Code d’initialisation incorrect.');
    }
    const bloque = await admin.appel('POST', '/api/initialisation', {
      code: s.server.codeInit.courant,
      nom: 'Pirate',
      motDePasse: 'motdepasse-pirate',
    });
    expect(bloque.statut).toBe(429);
    expect(s.server.comptes.nombre()).toBe(0);
  });

  it('le code est à usage unique : invalide dès l’usage', async () => {
    const code = s.server.codeInit.courant as string;
    await initialiser();
    expect(s.server.codeInit.actif).toBe(false);
    const autre = new ClientTest(s.url);
    const r = await autre.appel('POST', '/api/initialisation', {
      code,
      nom: 'Pirate',
      motDePasse: 'motdepasse-pirate',
    });
    expect(r.statut).toBe(403);
    expect(s.server.comptes.nombre()).toBe(1);
  });

  it('deux créations simultanées avec le bon code ne donnent qu’un seul compte', async () => {
    const code = s.server.codeInit.courant as string;
    const a = new ClientTest(s.url);
    const b = new ClientTest(s.url);
    const [ra, rb] = await Promise.all([
      a.appel('POST', '/api/initialisation', { code, nom: 'Premier', motDePasse: 'motdepasse-un' }),
      b.appel('POST', '/api/initialisation', {
        code,
        nom: 'Second',
        motDePasse: 'motdepasse-deux',
      }),
    ]);
    expect([ra.statut, rb.statut].sort()).toEqual([200, 403]);
    expect(s.server.comptes.nombre()).toBe(1);
  });
});

describe('sessions et connexion', () => {
  it('pose un cookie HttpOnly SameSite=Strict (Secure derrière le tunnel HTTPS) avec une durée', async () => {
    const code = s.server.codeInit.courant as string;
    const r = await fetch(s.url('/api/initialisation'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https' },
      body: JSON.stringify({ code, nom: 'Admin', motDePasse: 'motdepasse-admin' }),
    });
    const cookie = r.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`${NOM_COOKIE_SESSION}=`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Secure');
    expect(cookie).toMatch(/Max-Age=604800/);
  });

  it('connecte, déconnecte et change le mot de passe', async () => {
    await initialiser();
    const joueur = await creerJoueur();
    expect((await joueur.appel('GET', '/api/session')).json['connecte']).toBe(true);
    expect(
      (
        await joueur.appel('POST', '/api/mot-de-passe', {
          actuel: 'faux-faux-faux',
          nouveau: 'nouveau-mdp-123',
        })
      ).statut,
    ).toBe(403);
    expect(
      (
        await joueur.appel('POST', '/api/mot-de-passe', {
          actuel: 'motdepasse-joueur',
          nouveau: 'nouveau-mdp-123',
        })
      ).statut,
    ).toBe(200);
    await joueur.appel('POST', '/api/deconnexion', {});
    expect((await joueur.appel('GET', '/api/session')).json['connecte']).toBe(false);
    const neuf = new ClientTest(s.url);
    expect(
      (await neuf.appel('POST', '/api/connexion', { nom: 'Alice', motDePasse: 'nouveau-mdp-123' }))
        .statut,
    ).toBe(200);
  });

  it('limite les échecs de connexion sans révéler si le nom existe', async () => {
    await initialiser();
    const messages = new Set<unknown>();
    for (let i = 0; i < 5; i++) {
      const c = new ClientTest(s.url);
      const r = await c.appel('POST', '/api/connexion', {
        nom: i % 2 === 0 ? 'Admin' : 'Inconnu',
        motDePasse: 'mauvais-mdp-xxx',
      });
      expect(r.statut).toBe(401);
      messages.add(r.json['erreur']);
    }
    expect([...messages]).toEqual(['Nom d’utilisateur ou mot de passe incorrect.']);
    // Même le bon mot de passe est refusé pendant le blocage (par adresse), message en français.
    const c = new ClientTest(s.url);
    const bloque = await c.appel('POST', '/api/connexion', {
      nom: 'Admin',
      motDePasse: 'motdepasse-admin',
    });
    expect(bloque.statut).toBe(429);
    expect(bloque.json['erreur']).toMatch(/Trop de tentatives/);
    // La fenêtre écoulée, la connexion redevient possible.
    s.horloge.t += 16 * 60_000;
    expect(
      (await c.appel('POST', '/api/connexion', { nom: 'Admin', motDePasse: 'motdepasse-admin' }))
        .statut,
    ).toBe(200);
  });

  it('limite la création de comptes', async () => {
    await initialiser();
    s.server.moteur.definirRegistre(
      (await import('@magnatte/shared')).setValue(
        s.server.moteur.registre,
        'systeme.creation_compte_max',
        2,
      ),
    );
    for (const nom of ['Un', 'Deux']) {
      expect(
        (
          await admin.appel('POST', '/api/admin/comptes/creer', {
            nom: `${nom}xx`,
            motDePasse: 'motdepasse-joueur',
          })
        ).statut,
      ).toBe(200);
    }
    const r = await admin.appel('POST', '/api/admin/comptes/creer', {
      nom: 'Troisxx',
      motDePasse: 'motdepasse-joueur',
    });
    expect(r.statut).toBe(429);
  });

  it('refuse une requête venue d’un autre site (Origin)', async () => {
    await initialiser();
    const r = await fetch(s.url('/api/deconnexion'), {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        Cookie: admin.cookie,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    expect(r.status).toBe(403);
    expect((await admin.appel('GET', '/api/session')).json['connecte']).toBe(true);
  });

  it('un compte désactivé perd sa session ; un mot de passe réinitialisé ferme ses sessions', async () => {
    await initialiser();
    const joueur = await creerJoueur();
    const comptes = (await admin.appel('GET', '/api/admin/comptes'))
      .json as unknown as CompteInfo[];
    const id = comptes.find((c) => c.nom === 'Alice')?.id as number;
    await admin.appel('POST', '/api/admin/comptes/desactiver', { id });
    expect((await joueur.appel('GET', '/api/session')).json['connecte']).toBe(false);
    const n = new ClientTest(s.url);
    const r = await n.appel('POST', '/api/connexion', {
      nom: 'Alice',
      motDePasse: 'motdepasse-joueur',
    });
    expect(r.statut).toBe(403);
    await admin.appel('POST', '/api/admin/comptes/activer', { id });
    await admin.appel('POST', '/api/admin/comptes/mot-de-passe', {
      id,
      motDePasse: 'reinitialise-123',
    });
    expect(
      (await n.appel('POST', '/api/connexion', { nom: 'Alice', motDePasse: 'reinitialise-123' }))
        .statut,
    ).toBe(200);
  });
});

describe('autorisations : un joueur n’accède à aucune route admin', () => {
  const routesGet = [
    'variables',
    'historique',
    'presets',
    'presets/comparer?a=@courant&b=@courant',
    'comptes',
    'etat',
    'monde',
    'monde/0',
    'inexistante',
  ];
  const routesPost = [
    'variables/modifier',
    'variables/defaut',
    'presets/enregistrer',
    'presets/charger',
    'presets/dupliquer',
    'presets/supprimer',
    'comptes/creer',
    'comptes/desactiver',
    'comptes/activer',
    'comptes/mot-de-passe',
    'snapshot',
    'sauvegarde',
    'nouvelle-partie',
  ];

  it('anonyme : 401 ; joueur : 403 ; admin : accès', async () => {
    await initialiser();
    const joueur = await creerJoueur();
    const anonyme = new ClientTest(s.url);
    for (const r of routesGet) {
      expect((await anonyme.appel('GET', `/api/admin/${r}`)).statut, r).toBe(401);
      expect((await joueur.appel('GET', `/api/admin/${r}`)).statut, r).toBe(403);
    }
    for (const r of routesPost) {
      expect((await anonyme.appel('POST', `/api/admin/${r}`, {})).statut, r).toBe(401);
      const refus = await joueur.appel('POST', `/api/admin/${r}`, {
        confirmation: CONFIRMATION_NOUVELLE_PARTIE,
        id: 1,
        nom: 'x',
      });
      expect(refus.statut, r).toBe(403);
      expect(refus.json['erreur']).toBe('Accès réservé aux administrateurs.');
    }
    expect((await admin.appel('GET', '/api/admin/etat')).statut).toBe(200);
    // Le joueur n'a rien modifié.
    expect(s.server.comptes.nombre()).toBe(2);
  });

  it('un joueur ne peut pas se promouvoir en créant un compte', async () => {
    await initialiser();
    const joueur = await creerJoueur();
    const r = await joueur.appel('POST', '/api/admin/comptes/creer', {
      nom: 'Pirate',
      motDePasse: 'motdepasse-pirate',
      role: 'admin',
    });
    expect(r.statut).toBe(403);
  });
});

describe('WebSocket authentifié', () => {
  const ouvrir = (
    cookie: string,
  ): Promise<{ statut: number | null; socket: WebSocket | null; messages: unknown[] }> =>
    new Promise((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${s.server.port}${WS_PATH}`, {
        headers: cookie === '' ? {} : { Cookie: cookie },
      });
      const messages: unknown[] = [];
      socket.on('message', (d) => messages.push(parseServerMessage(rawDataToString(d))));
      socket.once('open', () => resolve({ statut: 101, socket, messages }));
      socket.once('unexpected-response', (_req, res) =>
        resolve({ statut: res.statusCode ?? null, socket: null, messages }),
      );
      socket.once('error', () => undefined);
    });

  it('refuse la connexion sans session valide et l’accepte avec', async () => {
    await initialiser();
    expect((await ouvrir('')).statut).toBe(401);
    expect((await ouvrir(`${NOM_COOKIE_SESSION}=jeton-bidon`)).statut).toBe(401);
    const ok = await ouvrir(admin.cookie);
    expect(ok.statut).toBe(101);
    await new Promise((r) => setTimeout(r, 100));
    expect(ok.messages[0]).toMatchObject({ type: 'heure' });
    ok.socket?.send(JSON.stringify({ type: 'ping' }));
    ok.socket?.send('pas du json');
    await new Promise((r) => setTimeout(r, 100));
    expect(ok.messages).toContainEqual({ type: 'pong' });
    expect(s.server.moteur.etatServeur(1).tick).toBeGreaterThanOrEqual(0);
    ok.socket?.close();
  });

  it('compte les joueurs connectés et coupe la connexion d’un compte désactivé', async () => {
    await initialiser();
    const joueur = await creerJoueur();
    const ws = await ouvrir(joueur.cookie);
    expect(ws.statut).toBe(101);
    const etat = await admin.appel('GET', '/api/admin/etat');
    expect(etat.json['joueursConnectes']).toBe(1);
    const fermee = new Promise<void>((resolve) => ws.socket?.once('close', () => resolve()));
    const id = (s.server.comptes.lister().find((c) => c.nom === 'Alice') as CompteInfo).id;
    await admin.appel('POST', '/api/admin/comptes/desactiver', { id });
    await fermee;
  });
});

describe('variables, presets et actions admin', () => {
  it('modifier une variable change la simulation au tick suivant et reste tracé', async () => {
    await initialiser();
    s.server.moteur.tick();
    const avant = s.server.moteur.parametres.courbe.prixMax;
    const r = await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'economie.prix_max',
      valeur: 2.5,
    });
    expect(r.statut).toBe(200);
    expect(r.json).toMatchObject({ valeur: 2.5, modifiee: true });
    expect(s.server.moteur.parametres.courbe.prixMax).toBe(avant);
    s.server.moteur.tick();
    expect(s.server.moteur.parametres.courbe.prixMax).toBe(2.5);
    const histo = await admin.appel('GET', '/api/admin/historique?variable=prix_max');
    expect(histo.json[0]).toMatchObject({ auteur: 'Admin', nouvelle: 2.5 });
    const defaut = await admin.appel('POST', '/api/admin/variables/defaut', {
      id: 'economie.prix_max',
    });
    expect(defaut.json).toMatchObject({ valeur: avant, modifiee: false });
  });

  it('valide côté serveur avec des messages clairs en français', async () => {
    await initialiser();
    const hors = await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'economie.prix_max',
      valeur: -5,
    });
    expect(hors.statut).toBe(400);
    expect(hors.json['erreur']).toMatch(/ne peut pas être inférieur/);
    const type = await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'economie.prix_max',
      valeur: 'x',
    });
    expect(type.json['erreur']).toMatch(/doit être un nombre/);
    const inconnue = await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'nimporte.quoi',
      valeur: 1,
    });
    expect(inconnue.json['erreur']).toMatch(/Variable inconnue/);
  });

  it('signale les variables « redémarrage requis » en attente', async () => {
    await initialiser();
    const r = await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'monde.nb_villes',
      valeur: 6,
    });
    expect(r.json).toMatchObject({ redemarrage: true, enAttente: true });
    const liste = (await admin.appel('GET', '/api/admin/variables'))
      .json as unknown as VariableInfo[];
    expect(liste.length).toBeGreaterThan(250);
    expect(liste.filter((v) => v.enAttente).map((v) => v.id)).toEqual(['monde.nb_villes']);
  });

  it('enregistre, compare, charge, duplique et supprime des presets (usine en lecture seule)', async () => {
    await initialiser();
    const liste = (await admin.appel('GET', '/api/admin/presets')).json as unknown as PresetInfo[];
    expect(liste.filter((p) => p.usine).map((p) => p.nom)).toEqual([
      'Croissance des villes',
      'Économie calme',
      'Économie tendue',
      'Négociants actifs',
    ]);
    await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'economie.prix_max',
      valeur: 3,
    });
    expect(
      (await admin.appel('POST', '/api/admin/presets/enregistrer', { nom: 'Mon essai' })).statut,
    ).toBe(200);
    expect(
      (await admin.appel('POST', '/api/admin/presets/enregistrer', { nom: 'Mon essai' })).statut,
    ).toBe(409);
    expect(
      (await admin.appel('POST', '/api/admin/presets/enregistrer', { nom: 'Économie calme' }))
        .statut,
    ).toBe(409);
    expect(
      (await admin.appel('POST', '/api/admin/presets/enregistrer', { nom: '../x' })).statut,
    ).toBe(400);
    await admin.appel('POST', '/api/admin/variables/defaut', { id: 'economie.prix_max' });
    const diffs = (await admin.appel('GET', '/api/admin/presets/comparer?a=@courant&b=Mon%20essai'))
      .json as unknown as DifferencePreset[];
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatchObject({ id: 'economie.prix_max', b: 3 });
    const usine = (
      await admin.appel(
        'GET',
        '/api/admin/presets/comparer?a=%C3%89conomie%20calme&b=%C3%89conomie%20tendue',
      )
    ).json as unknown as DifferencePreset[];
    expect(usine.length).toBe(2);
    expect(
      (await admin.appel('POST', '/api/admin/presets/charger', { nom: 'Mon essai' })).statut,
    ).toBe(200);
    expect(s.server.moteur.registre.values['economie.prix_max']).toBe(3);
    expect(
      (
        await admin.appel('POST', '/api/admin/presets/dupliquer', {
          nom: 'Économie calme',
          nouveauNom: 'Ma copie',
        })
      ).statut,
    ).toBe(200);
    expect(
      (await admin.appel('POST', '/api/admin/presets/supprimer', { nom: 'Économie calme' })).statut,
    ).toBe(403);
    expect(
      (await admin.appel('POST', '/api/admin/presets/supprimer', { nom: 'Ma copie' })).statut,
    ).toBe(200);
    expect(
      (await admin.appel('POST', '/api/admin/presets/charger', { nom: 'Inexistant' })).statut,
    ).toBe(404);
  });

  it('expose l’état du serveur et un aperçu du monde en lecture seule', async () => {
    await initialiser();
    s.server.moteur.tick();
    const etat = (await admin.appel('GET', '/api/admin/etat')).json;
    expect(etat).toMatchObject({ tick: 1, erreursTick: 0, nbSnapshots: 1 });
    expect(etat['tailleBase']).toBeGreaterThan(0);
    const lieux = (await admin.appel('GET', '/api/admin/monde')).json as unknown as {
      id: number;
      nom: string;
    }[];
    expect(lieux.length).toBeGreaterThan(20);
    const detail = (await admin.appel('GET', `/api/admin/monde/${lieux[0]?.id}`))
      .json as unknown as { marches: { prix: number }[] };
    expect(detail.marches).toHaveLength(30);
    expect(detail.marches[0]?.prix).toBeGreaterThan(0);
    expect((await admin.appel('GET', '/api/admin/monde/99999')).statut).toBe(404);
  });

  it('force un snapshot et une sauvegarde ; la nouvelle partie exige une confirmation explicite', async () => {
    await initialiser();
    s.server.moteur.tick();
    await admin.appel('POST', '/api/admin/snapshot', {});
    expect(s.server.moteur.etatServeur(0).nbSnapshots).toBe(2);
    expect((await admin.appel('POST', '/api/admin/sauvegarde', {})).statut).toBe(200);
    expect(s.server.moteur.nbCopies()).toBe(1);
    const sans = await admin.appel('POST', '/api/admin/nouvelle-partie', { graine: 5 });
    expect(sans.statut).toBe(400);
    expect(sans.json['erreur']).toMatch(/Confirmation manquante/);
    expect(s.server.moteur.etat.tick).toBe(1);
    const ok = await admin.appel('POST', '/api/admin/nouvelle-partie', {
      confirmation: CONFIRMATION_NOUVELLE_PARTIE,
      graine: 5,
    });
    expect(ok.statut).toBe(200);
    expect(s.server.moteur.etat).toMatchObject({ tick: 0, graine: 5 });
  });
});

describe('reprise du serveur', () => {
  it('redémarre avec les comptes, variables, sessions et le monde, sans rattraper le temps perdu', async () => {
    await initialiser();
    await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'economie.prix_max',
      valeur: 2.5,
    });
    for (let i = 0; i < 20; i++) s.server.moteur.tick();
    const tickAvant = s.server.moteur.etat.tick;
    const cookie = admin.cookie;
    const dir = s.dir;
    await s.server.close(); // arrêt propre : dernier snapshot écrit

    const horlogeApres = Date.UTC(2026, 0, 20);
    const redemarre = await demarrerTest({ dir, now: () => horlogeApres });
    try {
      expect(redemarre.server.codeInit.actif).toBe(false); // un compte existe : pas de nouveau code
      expect(redemarre.server.moteur.etat.tick).toBe(tickAvant);
      expect(redemarre.server.moteur.registre.values['economie.prix_max']).toBe(2.5);
      const client = new ClientTest(redemarre.url);
      client.cookie = cookie;
      expect((await client.appel('GET', '/api/admin/etat')).statut).toBe(200);
      expect((await client.appel('GET', '/api/admin/etat')).json['tick']).toBe(tickAvant);
      redemarre.server.moteur.tick();
      expect(redemarre.server.moteur.etat.tick).toBe(tickAvant + 1);
      expect(redemarre.server.moteur.parametres.courbe.prixMax).toBe(2.5);
    } finally {
      s = redemarre;
      s.fermer = async () => {
        await redemarre.server.close();
        const { rm } = await import('node:fs/promises');
        await rm(dir, { recursive: true, force: true });
      };
    }
  });
});
