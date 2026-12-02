import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  filtrerTrace,
  type SuiviCible,
  BIENS,
  CONFIRMATION_NOUVELLE_PARTIE,
  RegistryError,
  getNumber,
  assertValidPresetName,
  createPreset,
  type CompteInfo,
  type Confidentialite,
  type ReglagesCompte,
  type LieuDetail,
  type LieuResume,
  type PresetInfo,
  type Registry,
  type SessionInfo,
  type VariableInfo,
  type WikiDonnees,
  ErreurCatalogue,
  estEntite,
  estEntiteListe,
  exporterCatalogue,
  SCHEMAS,
  type VariableValues,
} from '@magnatte/shared';
import { habitants } from '@magnatte/simulation';
import type { Historique } from './historique.js';
import type { Jeu } from './jeu.js';
import * as stats from './statistiques.js';
import type { Comptes } from './comptes.js';
import type { Base } from './db.js';
import { ErreurMetier } from './erreurs.js';
import type { Notifications } from './notifications.js';
import {
  adresseClient,
  champTexte,
  cookieEffacement,
  cookieSession,
  envoyerJson,
  jetonDeSession,
  lireCorps,
  origineAutorisee,
} from './http-utils.js';
import type { CodeInitialisation } from './initialisation.js';
import type { SortieLog } from './journalisation.js';
import {
  ficheEntreprise,
  lireFiltre,
  listerEntreprises,
  type ContexteAnnuaire,
} from './annuaire.js';
import { Limiteur, messageAttente } from './limiteur.js';
import type { Moteur } from './moteur.js';
import type { CatalogueStore } from './catalogue-store.js';
import { filtreDepuisRequete, type Trace } from './trace.js';
import { listPresets, loadPreset } from './presets-files.js';
import {
  appliquerValeursPreset,
  differences,
  enregistrerPresetBase,
  lireHistorique,
  lirePresetBase,
  listerPresetsBase,
  modifierVariable,
  reinitialiserVariable,
  supprimerPresetBase,
} from './variables-store.js';

export interface DependancesApi {
  db: Base;
  comptes: Comptes;
  codeInit: CodeInitialisation;
  moteur: Moteur;
  catalogue: CatalogueStore;
  jeu: Jeu;
  historique: Historique;
  notifications: Notifications;
  limiteStats: Limiteur;
  dossierPresets: string;
  maintenant: () => number;
  log: SortieLog;
  limiteConnexion: Limiteur;
  limiteInitialisation: Limiteur;
  limiteCreation: Limiteur;
  joueursConnectes: () => number;
  /** Trace du menu Debug (admin). */
  trace: Trace;
  /** Ferme les connexions WebSocket d'un compte (session révoquée ou compte désactivé). */
  fermerConnexions: (compteId: number) => void;
}

interface Contexte {
  req: IncomingMessage;
  res: ServerResponse;
  compte: CompteInfo | null;
  jeton: string | undefined;
  ip: string;
  parametres: URLSearchParams;
  corps: () => Promise<Record<string, unknown>>;
}

type Gestionnaire = (c: Contexte, correspondance: RegExpMatchArray) => Promise<unknown>;

interface Route {
  methode: 'GET' | 'POST';
  motif: RegExp;
  gestionnaire: Gestionnaire;
}

const entierPositif = (valeur: unknown, nom: string): number => {
  if (typeof valeur !== 'number' || !Number.isInteger(valeur) || valeur < 1) {
    throw new ErreurMetier(`« ${nom} » doit être un entier positif.`);
  }
  return valeur;
};

/** Construit le routeur de l'API. Retourne `true` si la requête était pour l'API. */
export function creerApi(
  d: DependancesApi,
): (
  req: IncomingMessage,
  res: ServerResponse,
  chemin: string,
  requete: URLSearchParams,
) => Promise<boolean> {
  const registre = (): Registry => d.moteur.registre;
  const nomActeur = (c: Contexte): string => c.compte?.nom ?? 'inconnu';

  const infoSession = (compte: CompteInfo | null): SessionInfo => ({
    connecte: compte !== null,
    initialisationRequise: d.comptes.nombre() === 0 && d.codeInit.actif,
    compte,
  });

  const ouvrirSession = (c: Contexte, compte: CompteInfo): CompteInfo => {
    const { jeton, expireLe } = d.comptes.ouvrirSession(compte.id);
    c.res.setHeader(
      'Set-Cookie',
      cookieSession(c.req, jeton, Math.floor((expireLe - d.maintenant()) / 1000)),
    );
    return compte;
  };

  const verifierLimite = (limiteur: Limiteur, cles: string[]): void => {
    const attente = Math.max(...cles.map((cle) => limiteur.attente(cle)));
    if (attente > 0) throw new ErreurMetier(messageAttente(attente), 429);
  };

  // ---------- Comptes et session ----------

  const routes: Route[] = [
    {
      methode: 'GET',
      motif: /^\/api\/session$/,
      gestionnaire: async (c) => Promise.resolve(infoSession(c.compte)),
    },
    {
      methode: 'POST',
      motif: /^\/api\/initialisation$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const cle = `init:${c.ip}`;
        if (!d.codeInit.actif || d.comptes.nombre() > 0) {
          throw new ErreurMetier('L’initialisation n’est pas disponible.', 403);
        }
        verifierLimite(d.limiteInitialisation, [cle]);
        const code = champTexte(corps, 'code', 50);
        if (!d.codeInit.verifier(code)) {
          d.limiteInitialisation.enregistrer(cle);
          throw new ErreurMetier('Code d’initialisation incorrect.', 403);
        }
        const compte = await d.comptes.creer(
          corps['nom'],
          corps['motDePasse'],
          'admin',
          'initialisation',
          true,
          // Dernière vérification, synchrone avec l'insertion : un seul compte peut naître du code.
          () => {
            if (!d.codeInit.verifier(code)) {
              throw new ErreurMetier('Code d’initialisation incorrect.', 403);
            }
          },
        );
        d.jeu.assurerSociete(compte);
        d.codeInit.consommer();
        d.log.info(
          `Compte administrateur « ${compte.nom} » créé : le code d’initialisation est désormais invalide.`,
        );
        ouvrirSession(c, compte);
        return infoSession(compte);
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/connexion$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const nom =
          typeof corps['nom'] === 'string' ? corps['nom'].trim().toLowerCase().slice(0, 64) : '';
        const cles = [`ip:${c.ip}`, `nom:${nom}`];
        verifierLimite(d.limiteConnexion, cles);
        let compte: CompteInfo;
        try {
          compte = await d.comptes.authentifier(corps['nom'], corps['motDePasse']);
        } catch (erreur) {
          if (erreur instanceof ErreurMetier && erreur.statut === 401) {
            for (const cle of cles) d.limiteConnexion.enregistrer(cle);
          }
          throw erreur;
        }
        d.limiteConnexion.effacer(`nom:${nom}`);
        ouvrirSession(c, compte);
        return infoSession(compte);
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/deconnexion$/,
      gestionnaire: async (c) => {
        if (c.jeton !== undefined) d.comptes.fermerSession(c.jeton);
        c.res.setHeader('Set-Cookie', cookieEffacement(c.req));
        return Promise.resolve(infoSession(null));
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/mot-de-passe$/,
      gestionnaire: async (c) => {
        const compte = exiger(c);
        const corps = await c.corps();
        await d.comptes.changerMotDePasse(
          compte.id,
          corps['actuel'],
          corps['nouveau'],
          c.jeton as string,
        );
        return { ok: true };
      },
    },
    // ---------- Catalogue de données ----------
    {
      methode: 'GET',
      motif: /^\/api\/catalogue$/,
      gestionnaire: async (c) => {
        exiger(c);
        return Promise.resolve({ catalogue: d.catalogue.courant(), version: d.catalogue.version });
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/catalogue$/,
      gestionnaire: async () =>
        Promise.resolve({ catalogue: d.catalogue.courant(), version: d.catalogue.version }),
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/catalogue\/enregistrer$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const entite = champTexte(corps, 'entite');
        if (!estEntite(entite)) throw new ErreurMetier('Entité inconnue.', 400);
        d.catalogue.enregistrer(entite, corps['valeur'], corps['creation'] === true, nomActeur(c));
        d.trace.serveur('joueur', 'catalogue_modifie', `${nomActeur(c)} : ${entite} modifié`, {
          detail: { entite, creation: corps['creation'] === true },
        });
        return { catalogue: d.catalogue.courant(), version: d.catalogue.version };
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/catalogue\/supprimer$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const entite = champTexte(corps, 'entite');
        if (!estEntiteListe(entite)) throw new ErreurMetier('Entité inconnue.', 400);
        d.catalogue.supprimer(entite, champTexte(corps, 'id'), nomActeur(c));
        return { catalogue: d.catalogue.courant(), version: d.catalogue.version };
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/catalogue\/exporter$/,
      gestionnaire: async (c) => {
        const entite = c.parametres.get('entite');
        if (entite !== null && !estEntite(entite)) throw new ErreurMetier('Entité inconnue.', 400);
        return Promise.resolve(exporterCatalogue(d.catalogue.courant(), entite ?? undefined));
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/catalogue\/importer$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const differences = d.catalogue.importer(corps['donnees'], nomActeur(c));
        return { differences, version: d.catalogue.version };
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/catalogue\/usine$/,
      gestionnaire: async (c) => {
        const differences = d.catalogue.reinitialiserUsine(nomActeur(c));
        return Promise.resolve({ differences, version: d.catalogue.version });
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/catalogue\/historique$/,
      gestionnaire: async (c) => {
        const limite = Math.min(
          500,
          Math.max(1, Number(c.parametres.get('limite') ?? '100') || 100),
        );
        return Promise.resolve(d.catalogue.historique(c.parametres.get('entite'), limite));
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/catalogue\/schemas$/,
      gestionnaire: async () => Promise.resolve(SCHEMAS),
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/catalogue\/presets$/,
      gestionnaire: async () => Promise.resolve(d.catalogue.listerPresets()),
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/catalogue\/presets\/(enregistrer|charger|dupliquer|supprimer)$/,
      gestionnaire: async (c, m) => {
        const corps = await c.corps();
        const nom = champTexte(corps, 'nom');
        switch (m[1]) {
          case 'enregistrer':
            d.catalogue.enregistrerPreset(nom, nomActeur(c));
            break;
          case 'charger':
            return { differences: d.catalogue.chargerPreset(nom, nomActeur(c)) };
          case 'dupliquer':
            d.catalogue.dupliquerPreset(nom, champTexte(corps, 'nouveau'), nomActeur(c));
            break;
          default:
            d.catalogue.supprimerPreset(nom);
        }
        return Promise.resolve({ presets: d.catalogue.listerPresets() });
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/catalogue\/presets\/comparer$/,
      gestionnaire: async (c) =>
        Promise.resolve(
          d.catalogue.comparerPresets(
            c.parametres.get('a') ?? '@courant',
            c.parametres.get('b') ?? '@usine',
          ),
        ),
    },
    // ---------- Wiki et sociétés ----------
    {
      methode: 'GET',
      motif: /^\/api\/wiki$/,
      gestionnaire: async (c) => {
        exiger(c);
        const donnees: WikiDonnees = {
          valeurs: d.jeu.valeursWiki(),
          catalogue: d.catalogue.courant(),
        };
        return Promise.resolve(donnees);
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/societes$/,
      gestionnaire: async () => Promise.resolve(d.jeu.societesAdmin()),
    },
    // ---------- Notifications et alertes de prix ----------
    {
      methode: 'GET',
      motif: /^\/api\/notifications$/,
      gestionnaire: async (c) => {
        const compte = exiger(c);
        return Promise.resolve({
          nonLues: d.notifications.nonLues(compte.id),
          notifications: d.notifications.liste(compte.id),
          alertes: d.notifications.alertes(compte.id),
          alertesMax: getNumber(registre(), 'systeme.alertes_max'),
        });
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/notifications\/lues$/,
      gestionnaire: async (c) => {
        d.notifications.marquerLues(exiger(c).id);
        return Promise.resolve({ ok: true });
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/alertes$/,
      gestionnaire: async (c) => {
        const compte = exiger(c);
        const corps = await c.corps();
        d.notifications.creerAlerte(
          compte.id,
          Number(corps['bien']),
          Number(corps['lieu']),
          String(corps['sens']),
          Number(corps['seuil']),
          d.moteur.etat.carte.lieux.length,
        );
        return { ok: true };
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/alertes\/(supprimer|rearmer)$/,
      gestionnaire: async (c) => {
        const compte = exiger(c);
        const id = entierPositif((await c.corps())['id'], 'id');
        if (c.req.url?.includes('/supprimer')) d.notifications.supprimerAlerte(compte.id, id);
        else d.notifications.rearmerAlerte(compte.id, id);
        return { ok: true };
      },
    },
    // ---------- Classement et réglages de compte ----------
    {
      methode: 'GET',
      motif: /^\/api\/classement$/,
      gestionnaire: async (c) => Promise.resolve(d.jeu.classement(exiger(c).id)),
    },
    {
      methode: 'GET',
      motif: /^\/api\/reglages$/,
      gestionnaire: async (c) => Promise.resolve(lireReglages(exiger(c).id)),
    },
    {
      methode: 'POST',
      motif: /^\/api\/reglages$/,
      gestionnaire: async (c) => {
        const compte = exiger(c);
        const corps = await c.corps();
        const actuel = lireReglages(compte.id);
        const conf = corps['confidentialite'] ?? actuel.confidentialite;
        if (conf !== 'joueur' && conf !== 'societe' && conf !== 'anonyme')
          throw new ErreurMetier('Réglage de confidentialité inconnu.');
        const visite =
          typeof corps['visiteFaite'] === 'boolean' ? corps['visiteFaite'] : actuel.visiteFaite;
        d.db
          .prepare(
            `INSERT INTO reglages_compte (compte, confidentialite, visite_faite) VALUES (?, ?, ?)
             ON CONFLICT (compte) DO UPDATE SET confidentialite = excluded.confidentialite, visite_faite = excluded.visite_faite`,
          )
          .run(compte.id, conf, visite ? 1 : 0);
        return { ok: true };
      },
    },
    // ---------- Annuaire des entreprises (lecture seule, sans trésorerie ni compte) ----------
    {
      methode: 'GET',
      motif: /^\/api\/annuaire$/,
      gestionnaire: async (c) => {
        const compte = limiterStats(c, 'annuaire');
        const filtre = lireFiltre(c.parametres, d.moteur.etat.carte.lieux.length);
        return Promise.resolve(listerEntreprises(contexteAnnuaire(compte), filtre));
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/annuaire\/entreprise$/,
      gestionnaire: async (c) => {
        const compte = limiterStats(c, 'annuaire');
        const brut = c.parametres.get('id') ?? '';
        if (!/^\d{1,9}$/.test(brut)) throw new ErreurMetier('« id » doit être un entier positif.');
        return Promise.resolve(ficheEntreprise(contexteAnnuaire(compte), Number(brut)));
      },
    },
    // ---------- Statistiques (lecture seule) ----------
    {
      methode: 'GET',
      motif: /^\/api\/stats\/series$/,
      gestionnaire: async (c) => {
        limiterStats(c);
        const lieux = stats.lireLieux(c.parametres.get('lieux'), d.moteur.etat.carte.lieux.length);
        return Promise.resolve(
          stats.series(
            d.db,
            d.moteur.etat,
            d.moteur.parametres,
            stats.lireBien(c.parametres.get('bien')),
            lieux,
            stats.lirePeriode(c.parametres.get('periode')),
          ),
        );
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/stats\/ville$/,
      gestionnaire: async (c) => {
        limiterStats(c);
        const lieu = stats.lireLieux(c.parametres.get('lieu'), d.moteur.etat.carte.lieux.length);
        if (lieu === 'tous' || lieu.length !== 1) throw new ErreurMetier('Indiquez un seul lieu.');
        return Promise.resolve(
          stats.ville(
            d.db,
            d.moteur.etat,
            d.moteur.parametres,
            lieu[0] as number,
            stats.lirePeriode(c.parametres.get('periode')),
          ),
        );
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/stats\/populations$/,
      gestionnaire: async (c) => {
        limiterStats(c);
        return Promise.resolve(
          stats.populations(d.db, d.moteur.etat, stats.lirePeriode(c.parametres.get('periode'))),
        );
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/stats\/indices$/,
      gestionnaire: async (c) => {
        limiterStats(c);
        return Promise.resolve(
          stats.indices(
            d.db,
            d.moteur.etat,
            d.moteur.parametres,
            stats.lirePeriode(c.parametres.get('periode')),
          ),
        );
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/stats\/bilans$/,
      gestionnaire: async (c) => {
        limiterStats(c);
        return Promise.resolve(
          stats.bilans(
            d.db,
            d.moteur.etat,
            d.moteur.parametres,
            stats.lireBien(c.parametres.get('bien')),
            stats.lirePeriode(c.parametres.get('periode')),
          ),
        );
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/stats\/flux$/,
      gestionnaire: async (c) => {
        const compte = limiterStats(c);
        return Promise.resolve(
          stats.flux(
            d.db,
            d.moteur.etat,
            d.moteur.parametres,
            stats.lireBien(c.parametres.get('bien')),
            stats.lirePeriode(c.parametres.get('periode')),
            compte.id,
          ),
        );
      },
    },
    // ---------- Admin : menu Debug ----------
    {
      methode: 'GET',
      motif: /^\/api\/admin\/debug$/,
      gestionnaire: async (c) => {
        const n = Number(c.parametres.get('recents') ?? 0);
        return Promise.resolve({
          etat: d.trace.etat(),
          totaux: d.trace.totaux,
          evenements: d.trace.recents(Number.isFinite(n) ? Math.min(Math.max(0, n), 50_000) : 0),
        });
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/debug\/evenements$/,
      gestionnaire: async (c) => {
        const limite = Math.min(
          Math.max(1, Number(c.parametres.get('limite') ?? 5000) || 5000),
          50_000,
        );
        const filtres = filtrerTrace(
          d.trace.recents(Number.MAX_SAFE_INTEGER),
          filtreDepuisRequete(c.parametres),
        );
        return Promise.resolve({ evenements: filtres.slice(-limite), total: filtres.length });
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/debug\/cibles$/,
      gestionnaire: async (c) => {
        const q = (c.parametres.get('q') ?? '').trim().toLowerCase();
        const e = d.moteur.etat;
        const societes = e.societes
          .filter((x) => q === '' || x.nom.toLowerCase().includes(q) || String(x.id) === q)
          .slice(0, 40)
          .map((x) => ({ id: x.id, nom: x.nom, secteur: x.secteur, genre: x.genre, etat: x.etat }));
        const biens = BIENS.map((b, id) => ({ id, nom: b.nom })).filter(
          (b) => q === '' || b.nom.toLowerCase().includes(q),
        );
        const vehicules = /^\d+$/.test(q)
          ? e.vehicules
              .filter((v) => String(v.id) === q)
              .map((v) => ({ id: v.id, societe: v.societe, mode: v.mode }))
          : [];
        return Promise.resolve({ societes, biens, vehicules });
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/debug\/suivi$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const ids = (nom: string): number[] => {
          const v = corps[nom];
          if (!Array.isArray(v)) return [];
          return v
            .filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0)
            .slice(0, 50);
        };
        const suivi: SuiviCible = {
          societes: ids('societes'),
          vehicules: ids('vehicules'),
          biens: ids('biens'),
        };
        d.trace.definirSuivi(suivi);
        d.trace.serveur('systeme', 'suivi_modifie', `Suivi ciblé modifié par ${nomActeur(c)}`, {
          detail: { suivi },
        });
        return Promise.resolve({ suivi });
      },
    },
    // ---------- Admin : variables ----------
    {
      methode: 'GET',
      motif: /^\/api\/admin\/variables$/,
      gestionnaire: async () => Promise.resolve(listeVariables()),
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/variables\/modifier$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const id = champTexte(corps, 'id');
        const ancienne = registre().values[id];
        d.moteur.definirRegistre(
          modifierVariable(d.db, registre(), id, corps['valeur'], nomActeur(c), d.maintenant()),
        );
        d.trace.serveur(
          'joueur',
          'variable_modifiee',
          `${nomActeur(c)} : ${id} ${String(ancienne)} → ${String(corps['valeur'])}`,
          {
            detail: { variable: id, ancienne, nouvelle: corps['valeur'], par: nomActeur(c) },
          },
        );
        return listeVariables().find((v) => v.id === id);
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/variables\/defaut$/,
      gestionnaire: async (c) => {
        const id = champTexte(await c.corps(), 'id');
        const ancienne = registre().values[id];
        d.moteur.definirRegistre(
          reinitialiserVariable(d.db, registre(), id, nomActeur(c), d.maintenant()),
        );
        d.trace.serveur(
          'joueur',
          'variable_reinitialisee',
          `${nomActeur(c)} : ${id} remise par défaut`,
          {
            detail: { variable: id, ancienne, nouvelle: registre().values[id], par: nomActeur(c) },
          },
        );
        return listeVariables().find((v) => v.id === id);
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/historique$/,
      gestionnaire: async (c) => {
        const limite = Number(c.parametres.get('limite') ?? 100);
        const avant = c.parametres.get('avant');
        return Promise.resolve(
          lireHistorique(d.db, registre().definitions, {
            variable: c.parametres.get('variable') ?? '',
            auteur: c.parametres.get('auteur') ?? '',
            limite: Number.isFinite(limite) ? limite : 100,
            ...(avant !== null && Number.isFinite(Number(avant)) ? { avant: Number(avant) } : {}),
          }),
        );
      },
    },
    // ---------- Admin : presets ----------
    {
      methode: 'GET',
      motif: /^\/api\/admin\/presets$/,
      gestionnaire: async () => Promise.resolve(await listerPresets()),
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/presets\/enregistrer$/,
      gestionnaire: async (c) => {
        const nom = champTexte(await c.corps(), 'nom', 80).trim();
        await verifierNomLibre(nom);
        enregistrerPresetBase(
          d.db,
          nom,
          createPreset(registre(), nom).values,
          nomActeur(c),
          d.maintenant(),
        );
        return listerPresets();
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/presets\/charger$/,
      gestionnaire: async (c) => {
        const nom = champTexte(await c.corps(), 'nom', 80);
        const valeurs = await valeursPreset(nom);
        const { registre: suivant, ignorees } = appliquerValeursPreset(
          d.db,
          registre(),
          nom,
          valeurs,
          nomActeur(c),
          d.maintenant(),
        );
        d.moteur.definirRegistre(suivant);
        d.trace.serveur('joueur', 'preset_charge', `${nomActeur(c)} : preset « ${nom} » chargé`, {
          detail: { preset: nom, par: nomActeur(c), ignorees },
        });
        return { variables: listeVariables(), ignorees };
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/presets\/dupliquer$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const nom = champTexte(corps, 'nom', 80);
        const nouveau = champTexte(corps, 'nouveauNom', 80).trim();
        await verifierNomLibre(nouveau);
        enregistrerPresetBase(
          d.db,
          nouveau,
          await valeursPreset(nom),
          nomActeur(c),
          d.maintenant(),
        );
        return listerPresets();
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/presets\/supprimer$/,
      gestionnaire: async (c) => {
        const nom = champTexte(await c.corps(), 'nom', 80);
        if ((await listPresets(d.dossierPresets)).includes(nom)) {
          throw new ErreurMetier('Les presets d’usine ne peuvent pas être supprimés.', 403);
        }
        if (!supprimerPresetBase(d.db, nom)) throw new ErreurMetier('Preset introuvable.', 404);
        return listerPresets();
      },
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/presets\/comparer$/,
      gestionnaire: async (c) => {
        const a = c.parametres.get('a') ?? '';
        const b = c.parametres.get('b') ?? '';
        if (a === '' || b === '')
          throw new ErreurMetier('Choisissez deux jeux de valeurs à comparer.');
        return differences(registre().definitions, await valeursPreset(a), await valeursPreset(b));
      },
    },
    // ---------- Admin : comptes ----------
    {
      methode: 'GET',
      motif: /^\/api\/admin\/comptes$/,
      gestionnaire: async () => Promise.resolve(d.comptes.lister()),
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/comptes\/creer$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        verifierLimite(d.limiteCreation, ['creation']);
        d.limiteCreation.enregistrer('creation');
        const role = corps['role'] === 'admin' ? 'admin' : 'joueur';
        const cree = await d.comptes.creer(corps['nom'], corps['motDePasse'], role, nomActeur(c));
        d.jeu.assurerSociete(cree);
        d.trace.serveur(
          'joueur',
          'compte_cree',
          `Compte « ${cree.nom} » créé par ${nomActeur(c)}`,
          {
            detail: { compte: cree.id, role },
          },
        );
        return d.comptes.lister();
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/comptes\/(activer|desactiver)$/,
      gestionnaire: async (c, m) => {
        const id = entierPositif((await c.corps())['id'], 'id');
        d.comptes.definirActif(id, m[1] === 'activer', exiger(c));
        if (m[1] === 'desactiver') d.fermerConnexions(id);
        d.trace.serveur(
          'joueur',
          m[1] === 'activer' ? 'compte_active' : 'compte_desactive',
          `Compte n° ${id} ${m[1] === 'activer' ? 'activé' : 'désactivé'} par ${nomActeur(c)}`,
          {
            detail: { compte: id },
          },
        );
        return d.comptes.lister();
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/comptes\/mot-de-passe$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        const id = entierPositif(corps['id'], 'id');
        await d.comptes.reinitialiserMotDePasse(id, corps['motDePasse'], nomActeur(c));
        d.fermerConnexions(id);
        return { ok: true };
      },
    },
    // ---------- Admin : serveur et monde ----------
    {
      methode: 'GET',
      motif: /^\/api\/admin\/etat$/,
      gestionnaire: async () => Promise.resolve(d.moteur.etatServeur(d.joueursConnectes())),
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/monde$/,
      gestionnaire: async () => Promise.resolve(listeLieux()),
    },
    {
      methode: 'GET',
      motif: /^\/api\/admin\/monde\/(\d+)$/,
      gestionnaire: async (_c, m) => Promise.resolve(detailLieu(Number(m[1]))),
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/snapshot$/,
      gestionnaire: async (c) => {
        const info = d.moteur.ecrireSnapshotMonde();
        d.log.info(`Snapshot forcé par ${nomActeur(c)} (tick ${info.tick}).`);
        return Promise.resolve(d.moteur.etatServeur(d.joueursConnectes()));
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/sauvegarde$/,
      gestionnaire: async (c) => {
        const nom = d.moteur.copierBase();
        d.log.info(`Copie de la base « ${nom} » créée par ${nomActeur(c)}.`);
        return Promise.resolve({ nom });
      },
    },
    {
      methode: 'POST',
      motif: /^\/api\/admin\/nouvelle-partie$/,
      gestionnaire: async (c) => {
        const corps = await c.corps();
        if (corps['confirmation'] !== CONFIRMATION_NOUVELLE_PARTIE) {
          throw new ErreurMetier(
            `Confirmation manquante : saisissez « ${CONFIRMATION_NOUVELLE_PARTIE} ».`,
          );
        }
        const graine =
          corps['graine'] === undefined || corps['graine'] === ''
            ? undefined
            : entierPositif(corps['graine'], 'graine');
        if (graine !== undefined && graine > 2_147_483_647) {
          throw new ErreurMetier('La graine ne peut pas dépasser 2 147 483 647.');
        }
        const nouvelle = d.moteur.nouvellePartie(graine, nomActeur(c));
        d.historique.vider(nomActeur(c), d.maintenant());
        d.historique.echantillonner(d.moteur.etat, d.moteur.parametres);
        d.jeu.assurerSocietes();
        d.log.info(`Nouvelle partie démarrée par ${nomActeur(c)} (graine ${nouvelle}).`);
        return Promise.resolve(d.moteur.etatServeur(d.joueursConnectes()));
      },
    },
  ];

  /** Session valide et débit des requêtes de statistiques limité par joueur. */
  function contexteAnnuaire(compte: CompteInfo): ContexteAnnuaire {
    return {
      etat: d.moteur.etat,
      params: d.moteur.parametres,
      compte: compte.id,
      nomCompte: (id) => d.comptes.trouver(id)?.nom ?? null,
      confidentialite: (id) => lireReglages(id).confidentialite,
    };
  }

  function limiterStats(c: Contexte, famille = 'stats'): CompteInfo {
    const compte = exiger(c);
    const cle = `${famille}:${compte.id}`;
    const attente = d.limiteStats.attente(cle);
    if (attente > 0)
      throw new ErreurMetier(`Trop de requêtes : patientez ${Math.ceil(attente / 1000)} s.`, 429);
    d.limiteStats.enregistrer(cle);
    return compte;
  }

  function lireReglages(compte: number): ReglagesCompte {
    const l = d.db
      .prepare('SELECT confidentialite, visite_faite FROM reglages_compte WHERE compte = ?')
      .get(compte) as { confidentialite: Confidentialite; visite_faite: number } | undefined;
    return { confidentialite: l?.confidentialite ?? 'joueur', visiteFaite: l?.visite_faite === 1 };
  }

  function exiger(c: Contexte): CompteInfo {
    if (c.compte === null) throw new ErreurMetier('Connexion requise.', 401);
    return c.compte;
  }

  function listeVariables(): VariableInfo[] {
    const r = registre();
    return r.definitions.map((def) => ({
      id: def.id,
      libelle: def.label,
      categorie: def.category,
      type: def.type,
      unite: def.unit,
      min: def.min,
      max: def.max,
      defaut: def.defaultValue,
      description: def.description,
      redemarrage: def.restartRequired,
      valeur: r.values[def.id] ?? def.defaultValue,
      modifiee: r.values[def.id] !== def.defaultValue,
      enAttente: d.moteur.enAttente(def.id),
    }));
  }

  async function listerPresets(): Promise<PresetInfo[]> {
    const usine = await listPresets(d.dossierPresets);
    return [
      ...usine.map((nom) => ({ nom, usine: true })),
      ...listerPresetsBase(d.db).map((nom) => ({ nom, usine: false })),
    ];
  }

  async function verifierNomLibre(nom: string): Promise<void> {
    try {
      assertValidPresetName(nom);
    } catch (erreur) {
      throw new ErreurMetier((erreur as Error).message);
    }
    if ((await listerPresets()).some((p) => p.nom === nom)) {
      throw new ErreurMetier('Un preset porte déjà ce nom.', 409);
    }
  }

  /** Valeurs d'un preset : `@courant`, preset enregistré, ou preset d'usine (fichier). */
  async function valeursPreset(nom: string): Promise<VariableValues> {
    if (nom === '@courant') return { ...registre().values };
    const enregistre = lirePresetBase(d.db, nom);
    if (enregistre !== null) return enregistre;
    try {
      return (await loadPreset(d.dossierPresets, nom)).values;
    } catch (erreur) {
      if (erreur instanceof RegistryError) throw new ErreurMetier(erreur.message, 404);
      throw erreur;
    }
  }

  function listeLieux(): LieuResume[] {
    return d.moteur.etat.carte.lieux.map((l) => ({
      id: l.id,
      nom: l.nom,
      type: l.type,
      habitants: Math.round(habitants(d.moteur.etat, l.id) * 1000),
    }));
  }

  function detailLieu(id: number): LieuDetail {
    const lieu = d.moteur.etat.carte.lieux[id];
    if (lieu === undefined) throw new ErreurMetier('Lieu introuvable.', 404);
    const g = BIENS.length;
    return {
      id: lieu.id,
      nom: lieu.nom,
      type: lieu.type,
      habitants: Math.round(habitants(d.moteur.etat, lieu.id) * 1000),
      population: stats.populationVille(d.moteur.etat, d.moteur.parametres, lieu.id),
      marches: BIENS.map((bien, i) => {
        const marche = d.moteur.etat.marches[id * g + i];
        return {
          bien: bien.id,
          nom: bien.nom,
          stock: marche?.stock ?? 0,
          prix: marche?.prix ?? 0,
          prixBase: d.moteur.parametres.biens[i]?.prixBase ?? 0,
        };
      }),
    };
  }

  return async (req, res, chemin, requete) => {
    if (!chemin.startsWith('/api/')) return false;
    try {
      const methode = req.method ?? 'GET';
      if (methode !== 'GET' && methode !== 'POST') {
        throw new ErreurMetier('Méthode non autorisée.', 405);
      }
      if (methode === 'POST' && !origineAutorisee(req)) {
        throw new ErreurMetier('Origine de la requête refusée.', 403);
      }
      const jeton = jetonDeSession(req);
      const contexte: Contexte = {
        req,
        res,
        compte: d.comptes.compteDeSession(jeton),
        jeton,
        ip: adresseClient(req),
        parametres: requete,
        corps: () => lireCorps(req),
      };
      // Toute route d'administration exige un admin, avant même de chercher la route.
      if (chemin.startsWith('/api/admin/')) {
        if (contexte.compte === null) throw new ErreurMetier('Connexion requise.', 401);
        if (contexte.compte.role !== 'admin') {
          throw new ErreurMetier('Accès réservé aux administrateurs.', 403);
        }
      }
      for (const route of routes) {
        const correspondance = route.motif.exec(chemin);
        if (route.methode !== methode || correspondance === null) continue;
        envoyerJson(res, 200, await route.gestionnaire(contexte, correspondance));
        return true;
      }
      throw new ErreurMetier('Ressource introuvable.', 404);
    } catch (erreur) {
      if (erreur instanceof ErreurMetier) {
        envoyerJson(res, erreur.statut, { erreur: erreur.message });
      } else if (erreur instanceof RegistryError || erreur instanceof ErreurCatalogue) {
        envoyerJson(res, 400, { erreur: erreur.message });
      } else {
        d.log.erreur(`Erreur d’API : ${String(erreur)}`);
        envoyerJson(res, 500, { erreur: 'Erreur interne du serveur.' });
      }
      return true;
    }
  };
}
