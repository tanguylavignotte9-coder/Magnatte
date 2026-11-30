import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  INDEX_BIENS,
  WS_PATH,
  getNumber,
  parseServerMessage,
  type EtatJoueur,
  type Intention,
  type MondePublic,
  type ServerMessage,
  type WikiDonnees,
} from '@magnatte/shared';
import { estVille, indexTrajet, trajetsDe, type Marche } from '@magnatte/simulation';
import { lireJournal } from './journal.js';
import { ClientTest, demarrerTest, type ServeurTest } from './testing.js';
import { rawDataToString } from './ws-data.js';

type Accuse = Extract<ServerMessage, { type: 'accuse' }>;

/** Joueur de test : un client HTTP (cookie) et une connexion WebSocket qui garde ce qu'elle reçoit. */
class Joueur {
  socket!: WebSocket;
  readonly messages: ServerMessage[] = [];
  private prochainId = 1;
  private readonly attentes = new Map<number, (a: Accuse) => void>();

  constructor(
    readonly http: ClientTest,
    private readonly port: () => number,
  ) {}

  async connecter(): Promise<this> {
    this.socket = new WebSocket(`ws://127.0.0.1:${this.port()}${WS_PATH}`, {
      headers: { Cookie: this.http.cookie },
    });
    this.socket.on('message', (d) => {
      const m = parseServerMessage(rawDataToString(d));
      if (m === null) return;
      if (m.type === 'accuse') this.attentes.get(m.id)?.(m);
      this.messages.push(m);
    });
    await new Promise<void>((resolve, reject) => {
      this.socket.once('open', () => resolve());
      this.socket.once('error', reject);
    });
    await this.attendre(() => this.dernier('joueur') !== undefined);
    return this;
  }

  async attendre(condition: () => boolean): Promise<void> {
    for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(condition()).toBe(true);
  }

  dernier<T extends ServerMessage['type']>(
    type: T,
  ): Extract<ServerMessage, { type: T }> | undefined {
    const trouves = this.messages.filter((m) => m.type === type);
    return trouves.at(-1) as Extract<ServerMessage, { type: T }> | undefined;
  }

  get etat(): EtatJoueur {
    return (this.dernier('joueur') as { joueur: EtatJoueur }).joueur;
  }

  /** Envoie une intention et attend l'accusé ; l'état à jour est ensuite dans `etat`. */
  async agir(intention: Intention): Promise<Accuse> {
    const id = this.prochainId++;
    const accuse = new Promise<Accuse>((resolve) => this.attentes.set(id, resolve));
    this.socket.send(JSON.stringify({ type: 'intention', id, intention }));
    const a = await accuse;
    await new Promise((r) => setTimeout(r, 20));
    return a;
  }
}

let s: ServeurTest;
let dossierARetirer: string | null = null;
let admin: ClientTest;
const ouverts: Joueur[] = [];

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
  for (const j of ouverts.splice(0)) j.socket.close();
  await s.fermer();
  if (dossierARetirer !== null) await rm(dossierARetirer, { recursive: true, force: true });
  dossierARetirer = null;
});

async function nouveauJoueur(nom: string): Promise<Joueur> {
  await admin.appel('POST', '/api/admin/comptes/creer', {
    nom,
    motDePasse: 'motdepasse-joueur',
    role: 'joueur',
  });
  const http = new ClientTest(s.url);
  await http.appel('POST', '/api/connexion', { nom, motDePasse: 'motdepasse-joueur' });
  const j = await new Joueur(http, () => s.server.port).connecter();
  ouverts.push(j);
  return j;
}

/** Deux villes reliées par la route et un bien disponible dans la première. */
function trajetDeTest(): { a: number; b: number } {
  const etat = s.server.moteur.etat;
  const n = etat.carte.lieux.length;
  const table = trajetsDe(etat.carte).trajets;
  const a = etat.carte.lieux.filter(estVille)[0]?.id as number;
  const b = etat.carte.lieux.find(
    (l) => estVille(l) && l.id !== a && table[indexTrajet(n, a, l.id, 'route')] != null,
  )?.id as number;
  return { a, b };
}

const BIEN = 'vetements';
const g = (): number => s.server.moteur.parametres.biens.length;
const marche = (lieu: number): Marche =>
  s.server.moteur.etat.marches[lieu * g() + (INDEX_BIENS[BIEN] as number)] as Marche;

describe('compte et première société', () => {
  it('offre une société avec le capital de départ dès la création du compte, et la retrouve à la reconnexion', async () => {
    const alice = await nouveauJoueur('Alice');
    const capital = s.server.moteur.parametres.capitalDepart;
    expect(alice.etat.societes).toHaveLength(1);
    expect(alice.etat.societes[0]).toMatchObject({ tresorerie: capital, valeurNette: capital });
    expect(s.server.moteur.etat.societes.filter((x) => x.nom === 'Société Alice')).toHaveLength(1);
    // Reconnexion : l'état complet revient (monde, règles, marchés, société).
    const encore = await new Joueur(alice.http, () => s.server.port).connecter();
    ouverts.push(encore);
    expect(encore.etat.societes[0]?.id).toBe(alice.etat.societes[0]?.id);
    const monde = (encore.dernier('monde') as { monde: MondePublic }).monde;
    expect(monde.lieux.length).toBe(s.server.moteur.etat.carte.lieux.length);
    expect(monde.routeKm[0]?.[0]).toBe(0);
    expect(encore.dernier('regles')?.regles.capaciteCamion).toBeGreaterThan(0);
    expect(encore.dernier('marches')?.valeurs.length).toBe(monde.lieux.length * g() * 4);
    // L'admin a aussi sa société.
    expect(s.server.moteur.etat.societes.some((x) => x.nom === 'Société Admin')).toBe(true);
  });
});

describe('parcours complet : louer, acheter, se déplacer, vendre', () => {
  it('réalise un profit et déplace le prix local ; un redémarrage en route garde la progression', async () => {
    const { a, b } = trajetDeTest();
    const p = s.server.moteur.parametres;
    const alice = await nouveauJoueur('Alice');
    const societe = alice.etat.societes[0]?.id as number;

    // Écart de prix voulu (on teste la mécanique, pas l'équilibrage).
    const prixBase = p.biens[INDEX_BIENS[BIEN] as number]?.prixBase as number;
    marche(a).prix = prixBase * 0.8;
    marche(b).prix = prixBase * 1.4;
    const prixA = marche(a).prix;
    const prixB = marche(b).prix;

    expect((await alice.agir({ action: 'louer_camion', societe, lieu: a })).ok).toBe(true);
    const camion = alice.etat.societes[0]?.vehicules[0];
    expect(camion).toMatchObject({ lieu: a, acquisition: 'location' });

    const achat = await alice.agir({
      action: 'acheter',
      vehicule: camion?.id as number,
      bien: BIEN,
      quantite: 40,
    });
    expect(achat.ok).toBe(true);
    expect(marche(a).prix).toBeGreaterThan(prixA);
    // Les autres joueurs voient le prix bouger tout de suite (message de marché du lieu).
    expect(alice.dernier('marche')?.lieu).toBe(a);

    const depart = await alice.agir({
      action: 'deplacer',
      vehicule: camion?.id as number,
      destination: b,
    });
    expect(depart.ok).toBe(true);
    const enRoute = alice.etat.societes[0]?.vehicules[0];
    expect(enRoute?.trajet?.chemin.at(-1)).toBe(b);
    expect(enRoute?.arriveeMs).toBeGreaterThan(alice.etat.instantMs);
    const arrivee = enRoute?.trajet?.ticks.at(-1) as number;
    expect(
      (await alice.agir({ action: 'vendre', vehicule: camion?.id as number, quantite: 1 })).ok,
    ).toBe(false);

    // Redémarrage du serveur au milieu du trajet : le camion reprend sa progression.
    for (let i = 0; i < 3; i++) s.server.moteur.tick();
    const tickAvant = s.server.moteur.etat.tick;
    expect(tickAvant).toBeLessThan(arrivee);
    const cookie = alice.http.cookie;
    alice.socket.close();
    ouverts.splice(0);
    await s.server.close();
    const relance = await demarrerTest({ dir: s.dir });
    dossierARetirer = s.dir;
    s = relance;
    expect(s.server.moteur.etat.tick).toBe(tickAvant);
    const http = new ClientTest(s.url);
    http.cookie = cookie;
    const apres = await new Joueur(http, () => s.server.port).connecter();
    ouverts.push(apres);
    expect(apres.etat.societes[0]?.vehicules[0]?.trajet?.ticks.at(-1)).toBe(arrivee);
    expect(apres.etat.societes[0]?.vehicules[0]?.cargaison?.quantite).toBe(40);

    while (s.server.moteur.etat.tick < arrivee) s.server.moteur.tick();
    await apres.attendre(() => apres.etat.societes[0]?.vehicules[0]?.trajet === null);
    expect(apres.etat.societes[0]?.vehicules[0]?.lieu).toBe(b);

    const tresorerieAvantVente = apres.etat.societes[0]?.tresorerie as number;
    const vente = await apres.agir({
      action: 'vendre',
      vehicule: camion?.id as number,
      quantite: 40,
    });
    expect(vente.ok).toBe(true);
    expect(marche(b).prix).toBeLessThan(prixB);
    const final = apres.etat.societes[0];
    expect(final?.tresorerie).toBeGreaterThan(tresorerieAvantVente);
    // Profit réel : on termine plus riche qu'au départ, location comprise.
    expect(final?.tresorerie).toBeGreaterThan(p.capitalDepart);
    expect(final?.historique.map((t) => t.libelle).join('|')).toMatch(/Vente de 40/);
    expect(s.server.moteur.invariants()).toEqual([]);
  });
});

describe('autorisation, administration et débit', () => {
  it('un joueur ne peut agir que sur ses propres sociétés et véhicules', async () => {
    const alice = await nouveauJoueur('Alice');
    const bob = await nouveauJoueur('Bob');
    const { a } = trajetDeTest();
    const societeAlice = alice.etat.societes[0]?.id as number;
    expect((await bob.agir({ action: 'louer_camion', societe: societeAlice, lieu: a })).ok).toBe(
      false,
    );
    await alice.agir({ action: 'louer_camion', societe: societeAlice, lieu: a });
    const camion = alice.etat.societes[0]?.vehicules[0]?.id as number;
    for (const intention of [
      { action: 'acheter', vehicule: camion, bien: BIEN, quantite: 1 },
      { action: 'deplacer', vehicule: camion, destination: a + 1 },
      { action: 'rendre_camion', vehicule: camion },
    ] as const) {
      const r = await bob.agir(intention);
      expect(r).toMatchObject({ ok: false, erreur: 'Ce véhicule ne vous appartient pas.' });
    }
    expect(bob.etat.societes[0]?.vehicules).toEqual([]);
    expect(s.server.moteur.etat.vehicules).toHaveLength(1);
  });

  it('seul l’admin se donne de l’argent, et l’action est journalisée', async () => {
    const alice = await nouveauJoueur('Alice');
    const societeAlice = alice.etat.societes[0]?.id as number;
    expect(
      await alice.agir({ action: 'donner_argent', societe: societeAlice, montant: 1000 }),
    ).toMatchObject({
      ok: false,
      erreur: 'Action réservée aux administrateurs.',
    });
    const jAdmin = await new Joueur(admin, () => s.server.port).connecter();
    ouverts.push(jAdmin);
    const societeAdmin = jAdmin.etat.societes[0]?.id as number;
    const avant = jAdmin.etat.societes[0]?.tresorerie as number;
    expect(
      (await jAdmin.agir({ action: 'donner_argent', societe: societeAdmin, montant: 5_000_000 }))
        .ok,
    ).toBe(true);
    expect(jAdmin.etat.societes[0]?.tresorerie).toBe(avant + 5_000_000);
    expect(
      lireJournal(s.server.db).some((e) => e.type === 'don_admin' && e.acteur === 'Admin'),
    ).toBe(true);
    // Même admin : pas de don vers la société d'un autre.
    expect(
      (await jAdmin.agir({ action: 'donner_argent', societe: societeAlice, montant: 1 })).ok,
    ).toBe(false);
  });

  it('limite le débit des intentions par joueur', async () => {
    const alice = await nouveauJoueur('Alice');
    const max = getNumber(s.server.moteur.registre, 'systeme.intentions_max');
    const reponses: Accuse[] = [];
    for (let i = 0; i < max + 3; i++)
      reponses.push(await alice.agir({ action: 'rendre_camion', vehicule: 999 }));
    for (const r of reponses.slice(0, max)) expect(r).toMatchObject({ ok: false });
    expect(reponses.slice(0, max).some((r) => !r.ok && r.erreur.startsWith('Trop'))).toBe(false);
    const derniere = reponses.at(-1);
    expect(derniere?.ok === false && derniere.erreur).toMatch(/Trop d’actions/);
  });

  it('refuse les messages mal formés sans planter', async () => {
    const alice = await nouveauJoueur('Alice');
    alice.socket.send(
      JSON.stringify({
        type: 'intention',
        id: 1,
        intention: { action: 'acheter', vehicule: 1, bien: 'x', quantite: -3 },
      }),
    );
    alice.socket.send('{"type":"intention"');
    alice.socket.send(JSON.stringify({ type: 'ping' }));
    await alice.attendre(() => alice.messages.some((m) => m.type === 'pong'));
  });
});

describe('API : wiki et sociétés', () => {
  it('le wiki donne les valeurs courantes des variables, sans la catégorie Système, aux joueurs connectés', async () => {
    const alice = await nouveauJoueur('Alice');
    expect((await new ClientTest(s.url).appel('GET', '/api/wiki')).statut).toBe(401);
    const avant = (await alice.http.appel('GET', '/api/wiki')).json as unknown as WikiDonnees;
    expect(avant.valeurs['transport.camion_location_jour']).toBe(250);
    expect('systeme.port' in avant.valeurs).toBe(false);
    await admin.appel('POST', '/api/admin/variables/modifier', {
      id: 'transport.camion_location_jour',
      valeur: 320,
    });
    const apres = (await alice.http.appel('GET', '/api/wiki')).json as unknown as WikiDonnees;
    expect(apres.valeurs['transport.camion_location_jour']).toBe(320);
  });

  it('la liste des sociétés est réservée à l’admin et montre les trésoreries', async () => {
    const alice = await nouveauJoueur('Alice');
    expect((await alice.http.appel('GET', '/api/admin/societes')).statut).toBe(403);
    const liste = (await admin.appel('GET', '/api/admin/societes')).json as unknown as {
      nom: string;
      tresorerie: number;
      proprietaire: string;
    }[];
    expect(liste.map((x) => x.proprietaire).sort()).toEqual(['Admin', 'Alice']);
    expect(liste.every((x) => x.tresorerie === s.server.moteur.parametres.capitalDepart)).toBe(
      true,
    );
  });
});

describe('sauvegarde', () => {
  it('garde sociétés et véhicules dans le snapshot', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'magnatte-jeu-'));
    const t = await demarrerTest({ dir });
    t.server.moteur.etat.societes.push({
      id: 1,
      proprietaire: 1,
      nom: 'X',
      tresorerie: 5,
      historique: [],
    });
    await t.server.close();
    const t2 = await demarrerTest({ dir });
    expect(t2.server.moteur.etat.societes[0]?.nom).toBe('X');
    await t2.server.close();
    await rm(dir, { recursive: true, force: true });
  });
});
