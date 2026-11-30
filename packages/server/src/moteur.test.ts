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
    const avant = moteur.parametres.prixMax;
    moteur.definirRegistre(setValue(moteur.registre, 'economie.prix_max', avant / 2));
    expect(moteur.parametres.prixMax).toBe(avant); // pas encore : le tick en cours n'est pas touché
    moteur.tick();
    expect(moteur.parametres.prixMax).toBe(avant / 2);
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
    // Un tick qui utilise `biens` échoue : on force l'échéance de calcul économique.
    moteur.etat.tick = reel.periodeCalcul - 1;
    moteur.tick();
    expect(moteur.erreursTick).toBe(1);
    expect(moteur.etat.tick).toBe(reel.periodeCalcul);
    expect(lireJournal(moteur['db']).some((e) => e.type === 'erreur_tick')).toBe(true);
    // Le serveur continue avec les bons paramètres au tick suivant.
    moteur['params'] = reel;
    moteur.tick();
    expect(moteur.etat.tick).toBe(reel.periodeCalcul + 1);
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

  it('reprend après un arrêt brutal sans rattraper le temps perdu', () => {
    const fichier = join(dir, 'magnatte.db');
    const premier = creer(fichier);
    for (let i = 0; i < 10; i++) premier.tick();
    premier.ecrireSnapshotMonde();
    for (let i = 0; i < 5; i++) premier.tick(); // jamais sauvegardés : perdus par le « crash »
    premier['db'].close(); // pas de snapshot final : arrêt brutal

    t += 3 * 24 * 3_600_000; // le serveur reste éteint trois jours
    const second = creer(fichier);
    expect(second.etat.tick).toBe(10); // dernier snapshot, aucun tick rattrapé
    expect(instantDeJeu(second.etat)).toBe(t); // horloge recalée sur l'instant présent
    second.tick();
    expect(second.etat.tick).toBe(11);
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
