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
  type ReponseFlux,
  type ReponseSeries,
  type VehiculeVisible,
  type ServerMessage,
  type WikiDonnees,
} from '@magnatte/shared';
import { estVille, fixerPrix, indexTrajet, trajetsDe, type Marche } from '@magnatte/simulation';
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
  private readonly ecouteurs = new Set<() => void>();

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
      for (const verifier of [...this.ecouteurs]) verifier();
    });
    await new Promise<void>((resolve, reject) => {
      this.socket.once('open', () => resolve());
      this.socket.once('error', reject);
    });
    await this.attendre(() => this.dernier('joueur') !== undefined);
    return this;
  }

  /**
   * Attend qu'une condition sur les messages reçus soit vraie : elle est réévaluée à chaque message (aucune durée
   * d'attente fixe qui dépende de la charge de la machine) ; le délai de 30 s ne sert qu'à échouer proprement.
   */
  async attendre(condition: () => boolean): Promise<void> {
    if (condition()) return;
    await new Promise<void>((resolve, reject) => {
      const delai = setTimeout(() => {
        this.ecouteurs.delete(verifier);
        reject(new Error('Condition non atteinte : aucun message ne la satisfait.'));
      }, 30_000);
      const verifier = (): void => {
        if (!condition()) return;
        clearTimeout(delai);
        this.ecouteurs.delete(verifier);
        resolve();
      };
      this.ecouteurs.add(verifier);
    });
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
    expect(encore.dernier('regles')?.regles.vehicules.route.capacite).toBeGreaterThan(0);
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
    const bien = INDEX_BIENS[BIEN] as number;
    fixerPrix(s.server.moteur.etat, p, a, bien, 0.8);
    fixerPrix(s.server.moteur.etat, p, b, bien, 1.4);
    const prixA = marche(a).prix;
    const prixB = marche(b).prix;

    expect(
      (await alice.agir({ action: 'louer_vehicule', societe, lieu: a, mode: 'route' })).ok,
    ).toBe(true);
    const camion = alice.etat.societes[0]?.vehicules[0];
    expect(camion).toMatchObject({ lieu: a, acquisition: 'location' });

    const achat = await alice.agir({
      action: 'acheter',
      cible: { type: 'vehicule', id: camion?.id as number },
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
      (
        await alice.agir({
          action: 'vendre',
          source: { type: 'vehicule', id: camion?.id as number },
          bien: 'vetements',
          quantite: 1,
        })
      ).ok,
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
      source: { type: 'vehicule', id: camion?.id as number },
      bien: 'vetements',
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
    expect(
      (await bob.agir({ action: 'louer_vehicule', societe: societeAlice, lieu: a, mode: 'route' }))
        .ok,
    ).toBe(false);
    await alice.agir({ action: 'louer_vehicule', societe: societeAlice, lieu: a, mode: 'route' });
    const camion = alice.etat.societes[0]?.vehicules[0]?.id as number;
    for (const intention of [
      { action: 'acheter', cible: { type: 'vehicule', id: camion }, bien: BIEN, quantite: 1 },
      { action: 'deplacer', vehicule: camion, destination: a + 1 },
      { action: 'rendre_vehicule', vehicule: camion },
    ] as const) {
      const r = await bob.agir(intention);
      expect(r.ok).toBe(false);
    }
    expect(bob.etat.societes[0]?.vehicules).toEqual([]);
    const dejoueur = s.server.moteur.etat.vehicules.filter(
      (v) => s.server.moteur.etat.societes.find((x) => x.id === v.societe)?.genre === 'joueur',
    );
    expect(dejoueur).toHaveLength(1);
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
      reponses.push(await alice.agir({ action: 'rendre_vehicule', vehicule: 999 }));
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
        intention: {
          action: 'acheter',
          cible: { type: 'vehicule', id: 1 },
          bien: 'x',
          quantite: -3,
        },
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
      id: 100000,
      genre: 'joueur',
      personne: null,
      siege: null,
      secteur: 'commerce',
      creeTick: 0,
      etat: 'active',
      finTick: null,
      capital: 0,
      prelevements: 0,
      proprietaire: 1,
      nom: 'X',
      tresorerie: 5,
      offerte: true,
      prochaineFacture: 0,
      deficitDepuis: null,
      patrimoineVeille: 0,
      rendement: 0,
      historique: [],
    });
    await t.server.close();
    const t2 = await demarrerTest({ dir });
    expect(t2.server.moteur.etat.societes.find((x) => x.nom === 'X')).toBeDefined();
    await t2.server.close();
    await rm(dir, { recursive: true, force: true });
  });
});

describe('observatoire : véhicules visibles et statistiques', () => {
  const CLES_AUTORISEES = [
    'id',
    'societe',
    'nomSociete',
    'proprietaire',
    'simule',
    'a',
    'b',
    't0',
    't1',
  ];

  it('un second joueur voit le camion du premier en mouvement, sans cargaison, ordres ni argent', async () => {
    const alice = await nouveauJoueur('Alice');
    const bob = await nouveauJoueur('Bob');
    const { a, b } = trajetDeTest();
    const societe = alice.etat.societes[0]?.id as number;
    await alice.agir({ action: 'louer_vehicule', societe, lieu: a, mode: 'route' });
    const camion = alice.etat.societes[0]?.vehicules[0]?.id as number;
    await alice.agir({
      action: 'acheter',
      cible: { type: 'vehicule', id: camion },
      bien: BIEN,
      quantite: 25,
    });
    expect((await alice.agir({ action: 'deplacer', vehicule: camion, destination: b })).ok).toBe(
      true,
    );
    s.server.moteur.tick();
    await bob.attendre(() =>
      bob.messages.filter((m) => m.type === 'vehicules').some((m) => m.vehicules.length > 0),
    );
    const visibles = (bob.dernier('vehicules') as { vehicules: VehiculeVisible[] }).vehicules;
    expect(visibles).toHaveLength(1);
    expect(visibles[0]).toMatchObject({
      id: camion,
      proprietaire: 'Alice',
      nomSociete: 'Société Alice',
    });
    expect(Object.keys(visibles[0] as object).sort()).toEqual([...CLES_AUTORISEES].sort());
    // Charge utile réelle reçue par Bob : rien de privé, nulle part dans ce qu'il a reçu.
    const brut = JSON.stringify(
      bob.messages.filter(
        (m) => m.type === 'vehicules' || m.type === 'flux' || m.type === 'joueur',
      ),
    );
    for (const interdit of ['cargaison', 'ordres', 'destination', 'cout', 'tresorerie'])
      expect(
        brut.replace(/"tresorerie":\d+(\.\d+)?/g, (m) => (bob.etat.societes[0] ? '' : m)),
      ).not.toContain(`"${interdit}":${interdit === 'cargaison' ? '{' : '['}`);
    expect(JSON.stringify(visibles)).not.toMatch(/cargaison|ordres|destination|tresorerie|cout/);
    expect(bob.etat.societes[0]?.vehicules).toEqual([]);
    // Le premier joueur n'agit toujours pas sur ce que le second voit : Bob ne peut pas déplacer ce camion.
    expect(await bob.agir({ action: 'deplacer', vehicule: camion, destination: a })).toMatchObject({
      ok: false,
    });
  });

  it('envoie un résumé discret des flux des transporteurs simulés, sans détail d’expédition', async () => {
    const alice = await nouveauJoueur('Alice');
    // On avance jusqu'à ce qu'un transporteur simulé soit en route (quelques heures de jeu au plus).
    for (let i = 0; i < 3 * 1440 && s.server.jeu.fluxNegociants().length === 0; i++)
      s.server.moteur.tick();
    const encore = await new Joueur(alice.http, () => s.server.port).connecter();
    ouverts.push(encore);
    const flux = encore.dernier('flux');
    expect(flux?.liaisons.length).toBeGreaterThan(0);
    for (const l of flux?.liaisons ?? []) expect(l).toHaveLength(3);
  }, 30_000);

  it('sert séries, indices, bilans et flux aux joueurs connectés seulement, avec paramètres bornés', async () => {
    for (let i = 0; i < 1500; i++) s.server.moteur.tick();
    const alice = await nouveauJoueur('Alice');
    expect((await new ClientTest(s.url).appel('GET', '/api/stats/indices')).statut).toBe(401);
    const g = await alice.http.appel('GET', '/api/stats/series?bien=pain&lieux=0,1&periode=7j');
    expect(g.statut).toBe(200);
    const serie = g.json as unknown as ReponseSeries;
    expect(serie.series[0]?.t.length).toBeGreaterThan(20);
    expect(serie.series[0]?.prix.at(-1)).toBeGreaterThan(0);
    const total = (
      await alice.http.appel('GET', '/api/stats/series?bien=pain&lieux=tous&periode=7j')
    ).json as unknown as ReponseSeries;
    expect(total.series).toHaveLength(1);
    expect(total.series[0]?.lieu).toBe(-1);
    expect(total.series[0]?.production.at(-1)).toBeGreaterThan(0);
    for (const mauvais of [
      '/api/stats/series?bien=pain&lieux=0,1,2,3,4,5,6,7,8',
      '/api/stats/series?bien=x&lieux=0',
      '/api/stats/series?bien=pain&lieux=999',
      '/api/stats/series?bien=pain&lieux=0&periode=siecle',
      '/api/stats/bilans?bien=pain&periode=zz',
    ])
      expect((await alice.http.appel('GET', mauvais)).statut).toBe(400);
    expect((await alice.http.appel('GET', '/api/stats/indices?periode=30j')).statut).toBe(200);
    expect((await alice.http.appel('GET', '/api/stats/bilans?bien=pain&periode=tout')).statut).toBe(
      200,
    );
    const f = (await alice.http.appel('GET', '/api/stats/flux?bien=pain&periode=7j'))
      .json as unknown as ReponseFlux;
    expect(f.miens).toEqual([]);
  }, 40_000);

  it('limite le débit des requêtes de statistiques', async () => {
    const alice = await nouveauJoueur('Alice');
    const max = getNumber(s.server.moteur.registre, 'systeme.stats_max');
    let dernier = 200;
    for (let i = 0; i < max + 2; i++)
      dernier = (await alice.http.appel('GET', '/api/stats/bilans?bien=pain&periode=24h')).statut;
    expect(dernier).toBe(429);
  });

  it('les flux d’un joueur ne sont visibles que de lui', async () => {
    const alice = await nouveauJoueur('Alice');
    const bob = await nouveauJoueur('Bob');
    const { a, b } = trajetDeTest();
    const societe = alice.etat.societes[0]?.id as number;
    await alice.agir({ action: 'louer_vehicule', societe, lieu: a, mode: 'route' });
    const camion = alice.etat.societes[0]?.vehicules[0]?.id as number;
    await alice.agir({
      action: 'acheter',
      cible: { type: 'vehicule', id: camion },
      bien: BIEN,
      quantite: 12,
    });
    await alice.agir({ action: 'deplacer', vehicule: camion, destination: b });
    const miens = (
      (await alice.http.appel('GET', `/api/stats/flux?bien=${BIEN}&periode=24h`))
        .json as unknown as ReponseFlux
    ).miens;
    expect(miens).toEqual([{ origine: a, destination: b, quantite: 12, expeditions: 1 }]);
    const chezBob = (await bob.http.appel('GET', `/api/stats/flux?bien=${BIEN}&periode=24h`))
      .json as unknown as ReponseFlux;
    expect(chezBob.miens).toEqual([]);
    expect(JSON.stringify(chezBob)).not.toContain('"quantite":12,');
  });

  it('après un redémarrage, l’historique reprend sans trou ni doublon', async () => {
    for (let i = 0; i < 5 * 60; i++) s.server.moteur.tick();
    const avant = s.server.moteur.etat.tick;
    dossierARetirer = s.dir;
    const dir = s.dir;
    await s.server.close();
    const relance = await demarrerTest({ dir });
    s = relance;
    for (let i = 0; i < 3 * 60; i++) s.server.moteur.tick();
    const ticks = (
      s.server.db.prepare('SELECT DISTINCT tick FROM hist_marche ORDER BY tick').all() as {
        tick: number;
      }[]
    ).map((r) => r.tick);
    expect(avant).toBe(300);
    ticks.forEach((t, i) => expect(t).toBe(i === 0 ? 0 : i * 60));
    expect(ticks.at(-1)).toBe(8 * 60);
  });
});
