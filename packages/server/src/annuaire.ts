import {
  BIENS,
  SECTEURS_NOMS,
  secteurDeBien,
  type Confidentialite,
  type EntrepriseFiche,
  type EntrepriseResume,
  type ReponseAnnuaire,
  type TailleEntreprise,
} from '@magnatte/shared';
import type { Etat, Params, Societe } from '@magnatte/simulation';
import { ErreurMetier } from './erreurs.js';

/** Tailles maximales des paramètres de recherche (validation des entrées). */
export const PAR_PAGE_MAX = 50;
export const PAR_PAGE_DEFAUT = 25;
const TEXTE_MAX = 40;

const LIBELLES_TAILLE: Record<TailleEntreprise, string> = {
  petite: 'Petite',
  moyenne: 'Moyenne',
  grande: 'Grande',
  tres_grande: 'Très grande',
};

export interface ContexteAnnuaire {
  etat: Etat;
  params: Params;
  /** Compte qui interroge (pour marquer ses propres entreprises). */
  compte: number;
  nomCompte: (id: number) => string | null;
  confidentialite: (compte: number) => Confidentialite;
}

/** Taille approximative en tranches : seuils en variables, nombre de sites et de véhicules cumulés. */
export function tailleDe(params: Params, points: number): TailleEntreprise {
  const e = params.entreprises;
  if (points >= e.tailleTresGrande) return 'tres_grande';
  if (points >= e.tailleGrande) return 'grande';
  if (points >= e.tailleMoyenne) return 'moyenne';
  return 'petite';
}

interface Comptes {
  sitesParSociete: Map<number, FicheSite[]>;
  vehiculesParSociete: Map<number, { route: number; mer: number; air: number }>;
}
type FicheSite = EntrepriseFiche['sites'][number] & { bienIndex: number | null };

/** Sites et véhicules de toutes les entreprises, comptés une fois par requête. */
function recenser(c: ContexteAnnuaire): Comptes {
  const lieu = (id: number): string => c.etat.carte.lieux[id]?.nom ?? '?';
  const sites = new Map<number, FicheSite[]>();
  const ajouter = (societe: number, site: FicheSite): void => {
    sites.set(societe, [...(sites.get(societe) ?? []), site]);
  };
  for (const f of c.etat.producteurs)
    ajouter(f.societe, {
      lieuId: f.lieu,
      lieu: lieu(f.lieu),
      type: 'production',
      bien: BIENS[f.bien]?.nom ?? null,
      bienIndex: f.bien,
    });
  for (const b of c.etat.batiments)
    ajouter(b.societe, {
      lieuId: b.lieu,
      lieu: lieu(b.lieu),
      type: 'production',
      bien: BIENS[b.bien]?.nom ?? null,
      bienIndex: b.bien,
    });
  for (const e of c.etat.entrepots)
    ajouter(e.societe, {
      lieuId: e.lieu,
      lieu: lieu(e.lieu),
      type: 'entrepot',
      bien: null,
      bienIndex: null,
    });
  const vehicules = new Map<number, { route: number; mer: number; air: number }>();
  for (const v of c.etat.vehicules) {
    const n = vehicules.get(v.societe) ?? { route: 0, mer: 0, air: 0 };
    n[v.mode]++;
    vehicules.set(v.societe, n);
  }
  return { sitesParSociete: sites, vehiculesParSociete: vehicules };
}

/** Secteur affiché : celui de l'entreprise simulée ; pour un joueur, celui de son activité principale. */
function secteurAffiche(x: Societe, sites: FicheSite[], flotte: number): string {
  if (x.genre === 'simule') return x.secteur;
  const production = sites.find((s) => s.bienIndex !== null);
  const bien = production?.bienIndex == null ? undefined : BIENS[production.bienIndex];
  if (bien !== undefined) return secteurDeBien(bien);
  return flotte > 0 ? 'transport' : 'commerce';
}

function proprietaireAffiche(c: ContexteAnnuaire, x: Societe): string {
  if (x.genre === 'simule') {
    const p = c.etat.personnes.find((q) => q.id === x.personne);
    return p === undefined ? 'Inconnu' : `${p.prenom} ${p.nom}`;
  }
  const mode = c.confidentialite(x.proprietaire);
  if (mode === 'anonyme') return 'Anonyme';
  if (mode === 'societe') return x.nom;
  return c.nomCompte(x.proprietaire) ?? 'Compte supprimé';
}

function resume(c: ContexteAnnuaire, x: Societe, k: Comptes): EntrepriseResume {
  const sites = k.sitesParSociete.get(x.id) ?? [];
  const flotte = k.vehiculesParSociete.get(x.id) ?? { route: 0, mer: 0, air: 0 };
  const nbVehicules = flotte.route + flotte.mer + flotte.air;
  const secteur = secteurAffiche(x, sites, nbVehicules);
  const taille = tailleDe(c.params, sites.length + nbVehicules);
  const siegeId = x.siege ?? sites[0]?.lieuId ?? null;
  return {
    id: x.id,
    nom: x.nom,
    genre: x.genre,
    proprietaire: proprietaireAffiche(c, x),
    secteur,
    secteurLibelle: SECTEURS_NOMS[secteur] ?? secteur,
    siegeId,
    siege: siegeId === null ? '—' : (c.etat.carte.lieux[siegeId]?.nom ?? '?'),
    etat: x.etat,
    taille,
    tailleLibelle: LIBELLES_TAILLE[taille],
    nbSites: sites.length,
    nbVehicules,
    moi: x.genre === 'joueur' && x.proprietaire === c.compte,
  };
}

export interface FiltreAnnuaire {
  secteur: string | null;
  /** Lieu où l'entreprise a son siège ou un site. */
  ville: number | null;
  genre: 'joueur' | 'simule' | null;
  etat: 'active' | 'faillite' | null;
  texte: string;
  page: number;
  parPage: number;
}

/** Lit et valide les paramètres de requête : toute valeur hors normes est refusée avec un message clair. */
export function lireFiltre(q: URLSearchParams, nbLieux: number): FiltreAnnuaire {
  const entier = (nom: string, defaut: number, min: number, max: number): number => {
    const brut = q.get(nom);
    if (brut === null || brut === '') return defaut;
    if (!/^\d{1,6}$/.test(brut)) throw new ErreurMetier(`« ${nom} » doit être un entier.`);
    const n = Number(brut);
    if (n < min || n > max) throw new ErreurMetier(`« ${nom} » doit être entre ${min} et ${max}.`);
    return n;
  };
  const choix = <T extends string>(nom: string, valides: readonly T[]): T | null => {
    const brut = q.get(nom);
    if (brut === null || brut === '') return null;
    if (!(valides as readonly string[]).includes(brut))
      throw new ErreurMetier(`« ${nom} » : valeur inconnue.`);
    return brut as T;
  };
  const secteur = q.get('secteur');
  if (secteur !== null && secteur !== '' && SECTEURS_NOMS[secteur] === undefined)
    throw new ErreurMetier('« secteur » : valeur inconnue.');
  const texte = (q.get('q') ?? '').trim();
  if (texte.length > TEXTE_MAX)
    throw new ErreurMetier(`La recherche ne dépasse pas ${TEXTE_MAX} caractères.`);
  return {
    secteur: secteur === null || secteur === '' ? null : secteur,
    ville:
      q.get('ville') === null || q.get('ville') === '' ? null : entier('ville', 0, 0, nbLieux - 1),
    genre: choix('genre', ['joueur', 'simule'] as const),
    etat: choix('etat', ['active', 'faillite'] as const),
    texte,
    page: entier('page', 1, 1, 10000),
    parPage: entier('parPage', PAR_PAGE_DEFAUT, 1, PAR_PAGE_MAX),
  };
}

const sansAccents = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Liste filtrée, recherchable et paginée des entreprises (joueurs et simulées). */
export function listerEntreprises(c: ContexteAnnuaire, f: FiltreAnnuaire): ReponseAnnuaire {
  const k = recenser(c);
  const aiguille = sansAccents(f.texte);
  const toutes = c.etat.societes
    .filter((x) => f.genre === null || x.genre === f.genre)
    .filter((x) => x.etat === (f.etat ?? 'active'))
    .map((x) => ({ x, r: resume(c, x, k) }))
    .filter(({ r }) => f.secteur === null || r.secteur === f.secteur)
    .filter(
      ({ x, r }) =>
        f.ville === null ||
        r.siegeId === f.ville ||
        (k.sitesParSociete.get(x.id) ?? []).some((s) => s.lieuId === f.ville),
    )
    .filter(
      ({ r }) =>
        aiguille === '' ||
        sansAccents(r.nom).includes(aiguille) ||
        sansAccents(r.proprietaire).includes(aiguille),
    )
    .map(({ r }) => r)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const debut = (f.page - 1) * f.parPage;
  const secteurs = [...new Set(c.etat.societes.map((x) => resume(c, x, k).secteur))]
    .map((cle) => ({ cle, libelle: SECTEURS_NOMS[cle] ?? cle }))
    .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'));
  return {
    total: toutes.length,
    page: f.page,
    parPage: f.parPage,
    entreprises: toutes.slice(debut, debut + f.parPage),
    secteurs,
  };
}

/** Fiche d'une entreprise : sites, véhicules par mode, taille. Jamais de trésorerie, de compte, de cargaison ni d'ordre. */
export function ficheEntreprise(c: ContexteAnnuaire, id: number): EntrepriseFiche {
  const x = c.etat.societes.find((s) => s.id === id);
  if (x === undefined) throw new ErreurMetier('Entreprise introuvable.', 404);
  const k = recenser(c);
  const r = resume(c, x, k);
  return {
    ...r,
    creeTick: x.creeTick,
    finTick: x.finTick,
    sites: (k.sitesParSociete.get(x.id) ?? []).map(({ lieuId, lieu, type, bien }) => ({
      lieuId,
      lieu,
      type,
      bien,
    })),
    vehicules: k.vehiculesParSociete.get(x.id) ?? { route: 0, mer: 0, air: 0 },
  };
}
