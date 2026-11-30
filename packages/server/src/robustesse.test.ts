import { afterEach, describe, expect, it } from 'vitest';
import type { IncomingMessage } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INDEX_BIENS } from '@magnatte/shared';
import { ouvrirBase } from './db.js';
import { adresseClient } from './http-utils.js';
import { silencieux } from './journalisation.js';
import { Moteur } from './moteur.js';
import { creerCopie } from './sauvegardes.js';
import { ClientTest, demarrerTest, type ServeurTest } from './testing.js';
import { VARIABLE_DEFINITIONS, createRegistry } from '@magnatte/shared';

const fausseRequete = (distante: string, cf?: string): IncomingMessage =>
  ({
    socket: { remoteAddress: distante },
    headers: cf === undefined ? {} : { 'cf-connecting-ip': cf },
  }) as unknown as IncomingMessage;

describe('adresse du client derrière le tunnel', () => {
  it('lit CF-Connecting-IP seulement si la connexion vient du proxy local', () => {
    expect(adresseClient(fausseRequete('127.0.0.1', '203.0.113.9'))).toBe('203.0.113.9');
    expect(adresseClient(fausseRequete('::ffff:127.0.0.1', '203.0.113.9'))).toBe('203.0.113.9');
    expect(adresseClient(fausseRequete('198.51.100.7', '203.0.113.9'))).toBe('198.51.100.7');
    expect(adresseClient(fausseRequete('127.0.0.1'))).toBe('127.0.0.1');
  });
});

describe('limite globale par adresse', () => {
  let t: ServeurTest;
  afterEach(async () => {
    await t.fermer();
  });
  it('refuse en 429 au-delà du plafond, adresse par adresse', async () => {
    t = await demarrerTest();
    t.server.moteur.definirRegistre(
      (await import('@magnatte/shared')).setValue(
        t.server.moteur.registre,
        'systeme.requetes_adresse_max',
        10,
      ),
    );
    const requete = (ip: string): Promise<Response> =>
      fetch(t.url('/sante'), { headers: { 'cf-connecting-ip': ip } });
    let refuses = 0;
    for (let i = 0; i < 14; i++) if ((await requete('203.0.113.1')).status === 429) refuses++;
    expect(refuses).toBeGreaterThan(0);
    expect((await requete('203.0.113.2')).status).toBe(200);
  });
});

describe('sauvegarde et restauration', () => {
  it('une sauvegarde restaurée redonne le même monde, les mêmes comptes et variables', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'magnatte-sauv-'));
    try {
      const t0 = Date.UTC(2026, 0, 15, 10);
      const fichier = join(dir, 'magnatte.db');
      const db = ouvrirBase(fichier);
      db.prepare(
        "INSERT INTO comptes (nom, mot_de_passe, role, cree_le) VALUES ('alice', 'x', 'joueur', 0)",
      ).run();
      const moteur = new Moteur({
        db,
        fichierBase: fichier,
        dossierCopies: join(dir, 's'),
        registre: createRegistry(VARIABLE_DEFINITIONS),
        maintenant: () => t0,
        log: silencieux,
      });
      moteur.appliquer({
        tick: 0,
        compte: 1,
        admin: false,
        action: { type: 'offrir_societe', nom: 'Alice SA' },
      });
      for (let i = 0; i < 12; i++) moteur.tick();
      moteur.ecrireSnapshotMonde();
      const nom = creerCopie(db, join(dir, 's'), t0, 3);
      const restaure = ouvrirBase(join(dir, 's', nom));
      expect((restaure.prepare('SELECT nom FROM comptes').get() as { nom: string }).nom).toBe(
        'alice',
      );
      const second = new Moteur({
        db: restaure,
        fichierBase: null,
        dossierCopies: join(dir, 's2'),
        registre: createRegistry(VARIABLE_DEFINITIONS),
        maintenant: () => t0,
        log: silencieux,
      });
      expect(second.etat.tick).toBe(12);
      expect(second.etat.societes.find((x) => x.genre === 'joueur')?.nom).toBe('Alice SA');
      expect(second.invariants()).toEqual([]);
      expect(INDEX_BIENS['ble']).toBeDefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('l’administrateur télécharge une sauvegarde ; un anonyme non', async () => {
    const t = await demarrerTest();
    try {
      expect((await fetch(t.url('/api/admin/sauvegarde'))).status).toBe(401);
      const admin = new ClientTest(t.url);
      const r = await admin.appel('POST', '/api/initialisation', {
        code: t.server.codeInit.courant as string,
        nom: 'Admin',
        motDePasse: 'motdepasse-admin',
      });
      expect(r.statut).toBe(200);
      const reponse = await fetch(t.url('/api/admin/sauvegarde'), {
        headers: { Cookie: admin.cookie },
      });
      expect(reponse.status).toBe(200);
      expect(reponse.headers.get('content-disposition')).toMatch(/magnatte-\d{8}-\d{6}\.db/);
      const octets = new Uint8Array(await reponse.arrayBuffer());
      expect(new TextDecoder().decode(octets.slice(0, 15))).toBe('SQLite format 3');
    } finally {
      await t.fermer();
    }
  });
});
