import { beforeEach, describe, expect, it } from 'vitest';
import { Comptes } from './comptes.js';
import { ouvrirBase, type Base } from './db.js';
import { ErreurMetier } from './erreurs.js';

let db: Base;
let t: number;
let comptes: Comptes;

beforeEach(() => {
  db = ouvrirBase(':memory:');
  t = 1_000_000;
  comptes = new Comptes(db, { motDePasseMin: () => 8, dureeSessionMs: () => 3_600_000 }, () => t);
});

const echec = async (promesse: Promise<unknown>): Promise<ErreurMetier> => {
  try {
    await promesse;
  } catch (e) {
    return e as ErreurMetier;
  }
  throw new Error('Une erreur était attendue.');
};

describe('comptes', () => {
  it('crée un compte, refuse les doublons (sans tenir compte de la casse) et les entrées invalides', async () => {
    const compte = await comptes.creer('Alice', 'motdepasse1', 'joueur', 'test');
    expect(compte).toMatchObject({ nom: 'Alice', role: 'joueur', actif: true });
    expect((await echec(comptes.creer('alice', 'motdepasse1', 'joueur', 'test'))).statut).toBe(409);
    expect((await echec(comptes.creer('a', 'motdepasse1', 'joueur', 'test'))).message).toMatch(
      /3 à 32/,
    );
    expect((await echec(comptes.creer('Bob', 'court', 'joueur', 'test'))).message).toMatch(
      /au moins 8/,
    );
    expect((await echec(comptes.creer('Bob<>', 'motdepasse1', 'joueur', 'test'))).statut).toBe(400);
    expect(comptes.nombre()).toBe(1);
  });

  it('ne stocke jamais le mot de passe en clair', async () => {
    await comptes.creer('Alice', 'motdepasse1', 'joueur', 'test');
    const ligne = db.prepare('SELECT mot_de_passe FROM comptes').get() as { mot_de_passe: string };
    expect(ligne.mot_de_passe).not.toContain('motdepasse1');
  });

  it('authentifie avec le même message que le nom existe ou non', async () => {
    await comptes.creer('Alice', 'motdepasse1', 'joueur', 'test');
    expect((await comptes.authentifier('alice', 'motdepasse1')).nom).toBe('Alice');
    const mauvais = await echec(comptes.authentifier('Alice', 'mauvaismdp'));
    const inconnu = await echec(comptes.authentifier('Personne', 'mauvaismdp'));
    expect(mauvais.statut).toBe(401);
    expect(inconnu.message).toBe(mauvais.message);
    expect(mauvais.message).toBe('Nom d’utilisateur ou mot de passe incorrect.');
  });

  it('gère les sessions : validité, expiration, déconnexion', async () => {
    const compte = await comptes.creer('Alice', 'motdepasse1', 'joueur', 'test');
    const { jeton } = comptes.ouvrirSession(compte.id);
    expect(comptes.compteDeSession(jeton)?.nom).toBe('Alice');
    expect(comptes.compteDeSession('jeton-bidon')).toBeNull();
    expect(comptes.compteDeSession(undefined)).toBeNull();
    const row = db.prepare('SELECT jeton FROM sessions').get() as { jeton: string };
    expect(row.jeton).not.toBe(jeton); // seul le haché est stocké
    t += 3_600_001;
    expect(comptes.compteDeSession(jeton)).toBeNull();
    t = 1_000_000;
    comptes.fermerSession(jeton);
    expect(comptes.compteDeSession(jeton)).toBeNull();
  });

  it('désactiver un compte ferme ses sessions et l’empêche de se connecter', async () => {
    const admin = await comptes.creer('Admin', 'motdepasse1', 'admin', 'test');
    const joueur = await comptes.creer('Alice', 'motdepasse1', 'joueur', 'test');
    const { jeton } = comptes.ouvrirSession(joueur.id);
    comptes.definirActif(joueur.id, false, admin);
    expect(comptes.compteDeSession(jeton)).toBeNull();
    expect((await echec(comptes.authentifier('Alice', 'motdepasse1'))).statut).toBe(403);
    comptes.definirActif(joueur.id, true, admin);
    expect((await comptes.authentifier('Alice', 'motdepasse1')).id).toBe(joueur.id);
  });

  it('protège le dernier admin actif et le compte de l’acteur', async () => {
    const admin = await comptes.creer('Admin', 'motdepasse1', 'admin', 'test');
    expect(() => comptes.definirActif(admin.id, false, admin)).toThrow(/propre compte/);
    const autre = await comptes.creer('Autre', 'motdepasse1', 'admin', 'test');
    expect(() => comptes.definirActif(admin.id, false, autre)).not.toThrow();
    expect(() => comptes.definirActif(autre.id, false, admin)).toThrow(
      /au moins un administrateur/,
    );
  });

  it('change le mot de passe (ancien requis) en gardant seulement la session courante', async () => {
    const compte = await comptes.creer('Alice', 'motdepasse1', 'joueur', 'test');
    const courante = comptes.ouvrirSession(compte.id).jeton;
    const autre = comptes.ouvrirSession(compte.id).jeton;
    expect(
      (await echec(comptes.changerMotDePasse(compte.id, 'faux', 'nouveaumdp1', courante))).statut,
    ).toBe(403);
    await comptes.changerMotDePasse(compte.id, 'motdepasse1', 'nouveaumdp1', courante);
    expect(comptes.compteDeSession(courante)).not.toBeNull();
    expect(comptes.compteDeSession(autre)).toBeNull();
    await comptes.authentifier('Alice', 'nouveaumdp1');
    await echec(comptes.authentifier('Alice', 'motdepasse1'));
  });

  it('réinitialise un mot de passe et ferme toutes les sessions', async () => {
    const compte = await comptes.creer('Alice', 'motdepasse1', 'joueur', 'test');
    const { jeton } = comptes.ouvrirSession(compte.id);
    await comptes.reinitialiserMotDePasse(compte.id, 'reinitialise1', 'Admin');
    expect(comptes.compteDeSession(jeton)).toBeNull();
    await comptes.authentifier('Alice', 'reinitialise1');
  });

  it('la création du premier compte échoue si un compte existe déjà', async () => {
    await comptes.creer('Admin', 'motdepasse1', 'admin', 'test');
    expect(
      (await echec(comptes.creer('Pirate', 'motdepasse1', 'admin', 'init', true))).statut,
    ).toBe(403);
  });
});
