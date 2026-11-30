import { createHash, randomBytes } from 'node:crypto';
import type { CompteInfo, Role } from '@magnatte/shared';
import { transaction, type Base } from './db.js';
import { ErreurMetier } from './erreurs.js';
import { journaliser } from './journal.js';
import { hacherMotDePasse, hachageFictif, verifierMotDePasse } from './mots-de-passe.js';

const MESSAGE_IDENTIFIANTS = 'Nom d’utilisateur ou mot de passe incorrect.';
const NOM_MOTIF = /^[\p{L}\p{N}_.-]{3,32}$/u;
const MOT_DE_PASSE_MAX = 200;

export interface ReglesComptes {
  /** Longueur minimale d'un mot de passe. */
  motDePasseMin: () => number;
  /** Durée d'une session, en millisecondes. */
  dureeSessionMs: () => number;
}

interface LigneCompte {
  id: number;
  nom: string;
  mot_de_passe: string;
  role: Role;
  actif: number;
  cree_le: number;
}

const enInfo = (l: LigneCompte): CompteInfo => ({
  id: l.id,
  nom: l.nom,
  role: l.role,
  actif: l.actif === 1,
  creeLe: l.cree_le,
});

const empreinteJeton = (jeton: string): string => createHash('sha256').update(jeton).digest('hex');

export function validerNom(nom: unknown): string {
  if (typeof nom !== 'string' || !NOM_MOTIF.test(nom.trim())) {
    throw new ErreurMetier(
      'Le nom d’utilisateur doit contenir de 3 à 32 caractères (lettres, chiffres, point, tiret ou tiret bas).',
    );
  }
  return nom.trim();
}

/** Comptes, mots de passe et sessions. Les décisions de sécurité sont toutes prises ici, côté serveur. */
export class Comptes {
  constructor(
    private readonly db: Base,
    private readonly regles: ReglesComptes,
    private readonly maintenant: () => number,
  ) {}

  validerMotDePasse(motDePasse: unknown): string {
    const min = this.regles.motDePasseMin();
    if (typeof motDePasse !== 'string' || motDePasse.length < min) {
      throw new ErreurMetier(`Le mot de passe doit contenir au moins ${min} caractères.`);
    }
    if (motDePasse.length > MOT_DE_PASSE_MAX) {
      throw new ErreurMetier(
        `Le mot de passe ne peut pas dépasser ${MOT_DE_PASSE_MAX} caractères.`,
      );
    }
    return motDePasse;
  }

  nombre(): number {
    return (this.db.prepare('SELECT count(*) AS n FROM comptes').get() as { n: number }).n;
  }

  lister(): CompteInfo[] {
    const lignes = this.db
      .prepare('SELECT * FROM comptes ORDER BY id')
      .all() as unknown as LigneCompte[];
    return lignes.map(enInfo);
  }

  trouver(id: number): CompteInfo | null {
    const ligne = this.db.prepare('SELECT * FROM comptes WHERE id = ?').get(id) as
      LigneCompte | undefined;
    return ligne === undefined ? null : enInfo(ligne);
  }

  /**
   * Crée un compte. `exigerAucunCompte` : création du premier compte (admin), refusée si un compte existe
   * déjà ; la vérification et l'insertion sont synchrones, donc sans course possible.
   */
  async creer(
    nom: unknown,
    motDePasse: unknown,
    role: Role,
    acteur: string,
    exigerAucunCompte = false,
    avantCreation: () => void = () => undefined,
  ): Promise<CompteInfo> {
    const nomValide = validerNom(nom);
    const mdpValide = this.validerMotDePasse(motDePasse);
    const hash = await hacherMotDePasse(mdpValide);
    avantCreation();
    if (exigerAucunCompte && this.nombre() > 0) {
      throw new ErreurMetier('L’initialisation est déjà faite.', 403);
    }
    try {
      const instant = this.maintenant();
      return transaction(this.db, () => {
        const resultat = this.db
          .prepare(
            'INSERT INTO comptes (nom, mot_de_passe, role, actif, cree_le) VALUES (?, ?, ?, 1, ?)',
          )
          .run(nomValide, hash, role, instant);
        journaliser(this.db, instant, 'compte_cree', acteur, { nom: nomValide, role });
        return {
          id: Number(resultat.lastInsertRowid),
          nom: nomValide,
          role,
          actif: true,
          creeLe: instant,
        };
      });
    } catch (erreur) {
      if (String(erreur).includes('UNIQUE'))
        throw new ErreurMetier('Ce nom d’utilisateur existe déjà.', 409);
      throw erreur;
    }
  }

  /** Vérifie nom et mot de passe. Même message et même durée que le nom existe ou non. */
  async authentifier(nom: unknown, motDePasse: unknown): Promise<CompteInfo> {
    const saisiNom = typeof nom === 'string' ? nom.trim() : '';
    const saisiMdp = typeof motDePasse === 'string' ? motDePasse.slice(0, MOT_DE_PASSE_MAX) : '';
    const ligne = this.db.prepare('SELECT * FROM comptes WHERE nom = ?').get(saisiNom) as
      LigneCompte | undefined;
    const ok = await verifierMotDePasse(saisiMdp, ligne?.mot_de_passe ?? (await hachageFictif()));
    if (ligne === undefined || !ok) throw new ErreurMetier(MESSAGE_IDENTIFIANTS, 401);
    if (ligne.actif !== 1) throw new ErreurMetier('Ce compte est désactivé.', 403);
    return enInfo(ligne);
  }

  /** Ouvre une session : le jeton (aléatoire, 256 bits) n'est stocké que haché. */
  ouvrirSession(compteId: number): { jeton: string; expireLe: number } {
    const jeton = randomBytes(32).toString('base64url');
    const instant = this.maintenant();
    const expireLe = instant + this.regles.dureeSessionMs();
    this.db
      .prepare('INSERT INTO sessions (jeton, compte_id, cree_le, expire_le) VALUES (?, ?, ?, ?)')
      .run(empreinteJeton(jeton), compteId, instant, expireLe);
    return { jeton, expireLe };
  }

  /** Compte lié à un jeton de session valide (non expirée, compte actif), sinon `null`. */
  compteDeSession(jeton: string | undefined): CompteInfo | null {
    if (jeton === undefined || jeton === '') return null;
    const ligne = this.db
      .prepare(
        `SELECT c.* FROM sessions s JOIN comptes c ON c.id = s.compte_id
         WHERE s.jeton = ? AND s.expire_le > ? AND c.actif = 1`,
      )
      .get(empreinteJeton(jeton), this.maintenant()) as LigneCompte | undefined;
    return ligne === undefined ? null : enInfo(ligne);
  }

  fermerSession(jeton: string): void {
    this.db.prepare('DELETE FROM sessions WHERE jeton = ?').run(empreinteJeton(jeton));
  }

  /** Ferme toutes les sessions d'un compte (sauf éventuellement celle dont on donne le jeton). */
  revoquerSessions(compteId: number, sauf?: string): void {
    if (sauf === undefined) {
      this.db.prepare('DELETE FROM sessions WHERE compte_id = ?').run(compteId);
    } else {
      this.db
        .prepare('DELETE FROM sessions WHERE compte_id = ? AND jeton <> ?')
        .run(compteId, empreinteJeton(sauf));
    }
  }

  purgerSessions(): void {
    this.db.prepare('DELETE FROM sessions WHERE expire_le <= ?').run(this.maintenant());
  }

  async changerMotDePasse(
    compteId: number,
    actuel: unknown,
    nouveau: unknown,
    jetonCourant: string,
  ): Promise<void> {
    const ligne = this.db.prepare('SELECT * FROM comptes WHERE id = ?').get(compteId) as
      LigneCompte | undefined;
    if (
      ligne === undefined ||
      typeof actuel !== 'string' ||
      !(await verifierMotDePasse(actuel, ligne.mot_de_passe))
    ) {
      throw new ErreurMetier('Le mot de passe actuel est incorrect.', 403);
    }
    const hash = await hacherMotDePasse(this.validerMotDePasse(nouveau));
    transaction(this.db, () => {
      this.db.prepare('UPDATE comptes SET mot_de_passe = ? WHERE id = ?').run(hash, compteId);
      journaliser(this.db, this.maintenant(), 'mot_de_passe_change', ligne.nom, {});
    });
    this.revoquerSessions(compteId, jetonCourant);
  }

  async reinitialiserMotDePasse(compteId: number, nouveau: unknown, acteur: string): Promise<void> {
    const compte = this.trouver(compteId);
    if (compte === null) throw new ErreurMetier('Compte introuvable.', 404);
    const hash = await hacherMotDePasse(this.validerMotDePasse(nouveau));
    transaction(this.db, () => {
      this.db.prepare('UPDATE comptes SET mot_de_passe = ? WHERE id = ?').run(hash, compteId);
      journaliser(this.db, this.maintenant(), 'mot_de_passe_reinitialise', acteur, {
        nom: compte.nom,
      });
    });
    this.revoquerSessions(compteId);
  }

  /** Active ou désactive un compte. On ne peut pas désactiver son propre compte ni le dernier admin actif. */
  definirActif(compteId: number, actif: boolean, acteur: CompteInfo): void {
    const compte = this.trouver(compteId);
    if (compte === null) throw new ErreurMetier('Compte introuvable.', 404);
    if (!actif) {
      if (compte.id === acteur.id) {
        throw new ErreurMetier('Vous ne pouvez pas désactiver votre propre compte.', 400);
      }
      const autres = this.db
        .prepare("SELECT count(*) AS n FROM comptes WHERE role = 'admin' AND actif = 1 AND id <> ?")
        .get(compteId) as { n: number };
      if (compte.role === 'admin' && autres.n === 0) {
        throw new ErreurMetier('Il doit rester au moins un administrateur actif.', 400);
      }
    }
    transaction(this.db, () => {
      this.db.prepare('UPDATE comptes SET actif = ? WHERE id = ?').run(actif ? 1 : 0, compteId);
      journaliser(
        this.db,
        this.maintenant(),
        actif ? 'compte_active' : 'compte_desactive',
        acteur.nom,
        {
          nom: compte.nom,
        },
      );
    });
    if (!actif) this.revoquerSessions(compteId);
  }
}
