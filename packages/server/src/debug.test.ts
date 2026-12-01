import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  WS_PATH,
  parseServerMessage,
  type EvenementTrace,
  type ServerMessage,
} from '@magnatte/shared';
import { ClientTest, demarrerTest, type ServeurTest } from './testing.js';
import { Trace } from './trace.js';
import { rawDataToString } from './ws-data.js';

describe('tampon de trace', () => {
  const evenement = (i: number): Parameters<Trace['serveur']> => [
    'systeme',
    'test',
    `événement ${i}`,
  ];

  it('est circulaire : les plus anciens sont écrasés, les identifiants restent croissants', () => {
    const t = new Trace({ niveau: () => 1, taille: () => 3 });
    for (let i = 1; i <= 5; i++) t.serveur(...evenement(i));
    const gardes = t.recents(10);
    expect(gardes.map((e) => e.message)).toEqual(['événement 3', 'événement 4', 'événement 5']);
    expect(gardes.map((e) => e.id)).toEqual([3, 4, 5]);
    expect(t.depuis(3).map((e) => e.id)).toEqual([4, 5]);
    expect(t.totaux.systeme).toBe(5);
    expect(t.etat()).toMatchObject({ tampon: 3, nombre: 3, dernierId: 5 });
  });

  it('ne produit rien quand la trace est désactivée, et le détaillé n’est tracé qu’au niveau détaillé', () => {
    let niveau: 0 | 1 | 2 = 0;
    const t = new Trace({ niveau: () => niveau, taille: () => 10 });
    t.serveur(...evenement(1));
    expect(t.recents(10)).toHaveLength(0);
    niveau = 1;
    t.serveur(...evenement(2));
    t.serveur('systeme', 'detail', 'détail', {}, 2);
    expect(t.recents(10)).toHaveLength(1);
    niveau = 2;
    t.serveur('systeme', 'detail', 'détail', {}, 2);
    expect(t.recents(10)).toHaveLength(2);
  });

  it('garde les événements récents quand la taille du tampon change', () => {
    let taille = 10;
    const t = new Trace({ niveau: () => 1, taille: () => taille });
    t.installer(0);
    for (let i = 1; i <= 8; i++) t.serveur(...evenement(i));
    taille = 4;
    t.installer(1);
    expect(t.recents(10).map((e) => e.id)).toEqual([5, 6, 7, 8]);
    t.retirer();
  });
});

let s: ServeurTest;
let admin: ClientTest;
let joueur: ClientTest;
const sockets: WebSocket[] = [];

beforeEach(async () => {
  s = await demarrerTest();
  admin = new ClientTest(s.url);
  await admin.appel('POST', '/api/initialisation', {
    code: s.server.codeInit.courant as string,
    nom: 'Admin',
    motDePasse: 'motdepasse-admin',
  });
  await admin.appel('POST', '/api/admin/comptes/creer', {
    nom: 'Alice',
    motDePasse: 'motdepasse-joueur',
    role: 'joueur',
  });
  joueur = new ClientTest(s.url);
  await joueur.appel('POST', '/api/connexion', { nom: 'Alice', motDePasse: 'motdepasse-joueur' });
});
afterEach(async () => {
  for (const w of sockets.splice(0)) w.close();
  await s.fermer();
});

async function ouvrir(http: ClientTest): Promise<{ socket: WebSocket; recus: ServerMessage[] }> {
  const socket = new WebSocket(`ws://127.0.0.1:${s.server.port}${WS_PATH}`, {
    headers: { Cookie: http.cookie },
  });
  sockets.push(socket);
  const recus: ServerMessage[] = [];
  socket.on('message', (d) => {
    const m = parseServerMessage(rawDataToString(d));
    if (m !== null) recus.push(m);
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
  return { socket, recus };
}

const attendre = async (condition: () => boolean): Promise<void> => {
  for (let i = 0; i < 400 && !condition(); i++) await new Promise((r) => setTimeout(r, 25));
  expect(condition()).toBe(true);
};

describe('API de debug : contrôle d’accès admin', () => {
  it('refuse l’accès sans session (401) et à un joueur (403), accepte l’admin', async () => {
    const anonyme = new ClientTest(s.url);
    for (const chemin of [
      '/api/admin/debug',
      '/api/admin/debug/evenements',
      '/api/admin/debug/cibles',
    ]) {
      expect((await anonyme.appel('GET', chemin)).statut).toBe(401);
      expect((await joueur.appel('GET', chemin)).statut).toBe(403);
      expect((await admin.appel('GET', chemin)).statut).toBe(200);
    }
    expect((await joueur.appel('POST', '/api/admin/debug/suivi', { societes: [1] })).statut).toBe(
      403,
    );
    expect((await admin.appel('POST', '/api/admin/debug/suivi', { societes: [1] })).statut).toBe(
      200,
    );
  });

  it('trace les événements du serveur, filtrables, et le suivi ciblé', async () => {
    s.server.moteur.tick();
    const r = await admin.appel('GET', '/api/admin/debug?recents=500');
    const evenements = r.json['evenements'] as EvenementTrace[];
    expect(evenements.some((e) => e.type === 'compte_cree')).toBe(true);
    const filtres = await admin.appel(
      'GET',
      '/api/admin/debug/evenements?categories=joueur&texte=Alice',
    );
    expect(
      (filtres.json['evenements'] as EvenementTrace[]).every((e) => e.categorie === 'joueur'),
    ).toBe(true);
    expect((filtres.json['total'] as number) > 0).toBe(true);
    const cibles = await admin.appel('GET', '/api/admin/debug/cibles?q=ble');
    expect((cibles.json['biens'] as { nom: string }[]).length).toBeGreaterThan(0);
  });
});

describe('flux de trace par WebSocket', () => {
  it('sert l’administrateur abonné et ignore un joueur ordinaire', async () => {
    const a = await ouvrir(admin);
    const j = await ouvrir(joueur);
    a.socket.send(JSON.stringify({ type: 'debug', abonne: true }));
    j.socket.send(JSON.stringify({ type: 'debug', abonne: true }));
    await attendre(() => a.recus.some((m) => m.type === 'debug'));
    s.server.moteur.tick();
    await attendre(() => a.recus.filter((m) => m.type === 'debug').length >= 1);
    await new Promise((r) => setTimeout(r, 150));
    expect(j.recus.some((m) => m.type === 'debug')).toBe(false);
    // Le refus est lui-même tracé.
    const r = await admin.appel('GET', '/api/admin/debug/evenements?texte=debug_refuse');
    expect((r.json['total'] as number) >= 1).toBe(true);
  });
});
