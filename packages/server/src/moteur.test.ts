import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { instantDeJeu } from '@magnatte/simulation';
import { VARIABLE_DEFINITIONS, createRegistry, setValue } from '@magnatte/shared';
import { ouvrirBase } from './db.js';
import { silencieux } from './journalisation.js';
import { Moteur } from './moteur.js';
import { compterSnapshots } from './snapshots.js';
import { lireJournal } from './journal.js';

let dir: string;
let t: number;
const registre = () => createRegistry(VARIABLE_DEFINITIONS);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'magnatte-moteur-'));
  t = Date.UTC(2026, 0, 15, 10, 0, 0);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function creer(fichier = join(dir, 'magnatte.db'), r = registre()): Moteur {
  return new Moteur({
    db: ouvrirBase(fichier),
    fichierBase: fichier,
    dossierCopies: join(dir, 'sauvegardes'),
    registre: r,
    maintenant: () => t,
    log: silencieux,
  });
}

describe('moteur serveur', () => {
  it('crée le monde depuis la graine (variable) et l’enregistre', () => {
    const r = setValue(registre(), 'monde.graine', 42);
    const moteur = creer(join(dir, 'magnatte.db'), r);
    expect(moteur.etat.graine).toBe(42);
    expect(compterSnapshots(moteur['db'])).toBe(1);
    expect(moteur.invariants()).toEqual([]);
  });

  it('avance d’un tick par appel et mesure sa durée', () => {
    const moteur = creer();
    for (let i = 0; i < 5; i++) moteur.tick();
    expect(moteur.etat.tick).toBe(5);
    expect(moteur.dureeMoyenneTickMs()).toBeGreaterThanOrEqual(0);
    expect(moteur.etatServeur(0).tick).toBe(5);
  });

  it('applique une modification de variable au tick suivant', () => {
    const moteur = creer();
    moteur.tick();
    const avant = moteur.parametres.courbe.prixMax;
    moteur.definirRegistre(setValue(moteur.registre, 'economie.prix_max', avant / 2));
    expect(moteur.parametres.courbe.prixMax).toBe(avant); // pas encore : le tick en cours n'est pas touché
    moteur.tick();
    expect(moteur.parametres.courbe.prixMax).toBe(avant / 2);
  });

  it('garde figée une variable « redémarrage requis » jusqu’à la prochaine partie', () => {
    const moteur = creer();
    const graineActive = moteur.etat.graine;
    moteur.definirRegistre(setValue(moteur.registre, 'monde.nb_villes', 5));
    expect(moteur.enAttente('monde.nb_villes')).toBe(true);
    moteur.tick();
    expect(moteur.parametres.monde.nbVilles).toBe(8);
    moteur.nouvellePartie(7, 'admin');
    expect(moteur.parametres.monde.nbVilles).toBe(5);
    expect(moteur.enAttente('monde.nb_villes')).toBe(false);
    expect(moteur.etat.graine).not.toBe(graineActive);
    expect(moteur.etat.carte.lieux.filter((l) => l.type === 'ville')).toHaveLength(5);
  });

  it('journalise une erreur de tick, saute le tick et continue', () => {
    const moteur = creer();
    moteur.tick();
    const reel = moteur.parametres;
    Object.defineProperty(moteur, 'params', {
      value: { ...reel, biens: null },
      configurable: true,
      writable: true,
    });
    moteur['parametresPour'] = moteur.registre;
    // Un tick qui utilise `biens` échoue : le calcul économique a lieu à chaque tick.
    const avant = moteur.etat.tick;
    moteur.tick();
    expect(moteur.erreursTick).toBe(1);
    expect(moteur.etat.tick).toBe(avant + 1);
    expect(lireJournal(moteur['db']).some((e) => e.type === 'erreur_tick')).toBe(true);
    // Le serveur continue avec les bons paramètres au tick suivant.
    moteur['params'] = reel;
    moteur.tick();
    expect(moteur.etat.tick).toBe(avant + 2);
    expect(moteur.invariants()).toEqual([]);
  });

  it('écrit des snapshots selon la période et fait tourner la rotation', () => {
    const r = setValue(
      setValue(registre(), 'systeme.frequence_sauvegarde', 1),
      'systeme.snapshots_conserves',
      3,
    );
    const moteur = creer(join(dir, 'magnatte.db'), r);
    for (let i = 0; i < 6; i++) {
      t += 60_000;
      moteur.tick();
      moteur.maintenance();
    }
    expect(compterSnapshots(moteur['db'])).toBe(3);
  });

  it('crée des copies datées de la base à la période voulue et garde les N dernières', () => {
    const r = setValue(
      setValue(registre(), 'systeme.frequence_copie_base', 1),
      'systeme.copies_conservees',
      2,
    );
    const moteur = creer(join(dir, 'magnatte.db'), r);
    for (let i = 0; i < 4; i++) {
      t += 3_600_000;
      moteur.tick();
      moteur.maintenance();
    }
    expect(moteur.nbCopies()).toBe(2);
  });

  it('reprend après un arrêt brutal au dernier tick vu, sans rattraper le temps perdu', () => {
    const fichier = join(dir, 'magnatte.db');
    const premier = creer(fichier);
    for (let i = 0; i < 10; i++) premier.tick();
    premier.ecrireSnapshotMonde();
    for (let i = 0; i < 5; i++) premier.tick(); // après le snapshot : rejoués depuis le journal de ticks
    premier['db'].close(); // pas de snapshot final : arrêt brutal

    t += 3 * 24 * 3_600_000; // le serveur reste éteint trois jours
    const second = creer(fichier);
    expect(second.etat.tick).toBe(15); // dernier tick vu avant l'arrêt, aucun tick de l'arrêt rattrapé
    expect(instantDeJeu(second.etat)).toBe(t); // horloge recalée sur l'instant présent
    second.tick();
    expect(second.etat.tick).toBe(16);
    expect(second.invariants()).toEqual([]);
  });

  it('recale l’horloge après une veille (ticks manqués sautés)', () => {
    const moteur = creer();
    moteur.tick();
    t += 6 * 3_600_000;
    moteur.tick();
    expect(moteur.etat.tick).toBe(2);
    expect(instantDeJeu(moteur.etat)).toBe(t);
  });

  it('une nouvelle partie efface les anciens snapshots et fait une copie de sécurité', () => {
    const moteur = creer();
    moteur.tick();
    moteur.ecrireSnapshotMonde();
    const graine = moteur.nouvellePartie(99, 'admin');
    expect(graine).toBe(99);
    expect(moteur.etat.tick).toBe(0);
    expect(compterSnapshots(moteur['db'])).toBe(1);
    expect(moteur.nbCopies()).toBe(1);
  });
});

describe('journal des actions et reprise après crash', () => {
  it('rejoue les actions depuis le dernier snapshot : un arrêt brutal ne perd rien et redonne le même état', () => {
    const fichier = join(dir, 'crash.db');
    const moteur = creer(fichier);
    const compte = 7;
    const agir = (tick: number, action: Parameters<Moteur['appliquer']>[0]['action']) =>
      moteur.appliquer({ tick, compte, admin: true, action });
    expect(agir(moteur.etat.tick, { type: 'offrir_societe', nom: 'Société X' }).ok).toBe(true);
    const societe = moteur.etat.societes.find((x) => x.genre === 'joueur')?.id as number;
    const ville = moteur.etat.carte.lieux.find((l) =>
      ['ville', 'grande_ville', 'megalopole'].includes(l.type),
    );
    for (let i = 0; i < 10; i++) moteur.tick();
    moteur.ecrireSnapshotMonde();
    // Après le snapshot : des actions et des ticks, puis un arrêt brutal (aucun snapshot final).
    for (let i = 0; i < 20; i++) moteur.tick();
    const loue = agir(moteur.etat.tick, {
      type: 'louer_vehicule',
      societe,
      lieu: ville?.id ?? 0,
      mode: 'route',
    });
    expect(loue.ok).toBe(true);
    for (let i = 0; i < 15; i++) moteur.tick();
    expect(agir(moteur.etat.tick, { type: 'donner_argent', societe, montant: 1234 }).ok).toBe(true);
    const attendu = JSON.stringify({ ...moteur.etat, origineMs: 0 });

    t += 3_600_000; // une heure d'arrêt : ce temps n'est pas rattrapé
    const repris = creer(fichier);
    expect(JSON.stringify({ ...repris.etat, origineMs: 0 })).toBe(attendu);
    expect(
      repris.etat.vehicules.filter(
        (v) => repris.etat.societes.find((x) => x.id === v.societe)?.genre === 'joueur',
      ),
    ).toHaveLength(1);
    expect(repris.invariants()).toEqual([]);
    // Le journal est nettoyé au snapshot suivant.
    repris.ecrireSnapshotMonde();
    expect(
      (repris['db'].prepare('SELECT count(*) AS n FROM actions').get() as { n: number }).n,
    ).toBe(0);
  });
});
