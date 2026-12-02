/**
 * Trace des événements du serveur et des décisions des IA (menu « Debug », réservé à l'admin).
 * Types, filtres et exports communs au moteur, au serveur, au banc d'essai et au client : une seule définition.
 */

export const CATEGORIES_TRACE = [
  'transport',
  'production',
  'entreprise',
  'monde',
  'marche',
  'joueur',
  'systeme',
  'persistance',
  'ordre',
  'emploi',
  'argent',
  'exterieur',
] as const;
export type CategorieTrace = (typeof CATEGORIES_TRACE)[number];

export const LIBELLES_CATEGORIES_TRACE: Record<CategorieTrace, string> = {
  transport: 'Transport',
  production: 'Production',
  entreprise: 'Entreprises',
  monde: 'Reste du monde',
  marche: 'Prix et marchés',
  joueur: 'Joueurs',
  systeme: 'Système',
  persistance: 'Persistance',
  ordre: 'Ordres',
  emploi: 'Emploi',
  argent: 'Argent',
  exterieur: 'Commerce extérieur',
};

export const GRAVITES_TRACE = ['info', 'avertissement', 'erreur'] as const;
export type GraviteTrace = (typeof GRAVITES_TRACE)[number];

export const LIBELLES_GRAVITES_TRACE: Record<GraviteTrace, string> = {
  info: 'Information',
  avertissement: 'Avertissement',
  erreur: 'Erreur',
};

/** Niveaux de trace : 0 désactivé, 1 résumé (résultats), 2 détaillé (en plus : chaque décision avec son entonnoir). */
export type NiveauTrace = 0 | 1 | 2;

export const LIBELLES_NIVEAUX_TRACE: Record<NiveauTrace, string> = {
  0: 'Désactivé',
  1: 'Résumé',
  2: 'Détaillé',
};

/** Événement tel que la simulation le produit (sans identifiant : le collecteur le numérote). */
export interface EvenementSimule {
  tick: number;
  categorie: CategorieTrace;
  /** Identifiant court du type d'événement (`depart`, `faillite`, `import_debut`…). */
  type: string;
  gravite: GraviteTrace;
  /** Niveau minimal auquel l'événement est tracé (1 résumé, 2 détaillé). */
  niveau: 1 | 2;
  acteurId: number | null;
  acteur: string | null;
  bienId: number | null;
  bien: string | null;
  lieuId: number | null;
  lieu: string | null;
  vehicule: number | null;
  message: string;
  detail: Record<string, unknown>;
}

/** Événement collecté : numéroté, avec l'indicateur du suivi ciblé. */
export interface EvenementTrace extends EvenementSimule {
  id: number;
  /** Vrai si l'événement concerne un élément du suivi ciblé. */
  suivi: boolean;
}

/** Suivi ciblé : tout ce qui concerne ces éléments est tracé en détail. */
export interface SuiviCible {
  societes: number[];
  vehicules: number[];
  biens: number[];
}

export const SUIVI_VIDE: SuiviCible = { societes: [], vehicules: [], biens: [] };

/** Filtre combinable (tous les critères renseignés doivent être satisfaits). */
export interface FiltreTrace {
  categories?: readonly CategorieTrace[];
  gravites?: readonly GraviteTrace[];
  /** Sous-chaîne du nom de l'acteur (entreprise) ou de son identifiant. */
  acteur?: string;
  bien?: string;
  lieu?: string;
  vehicule?: number | null;
  texte?: string;
  tickMin?: number | null;
  tickMax?: number | null;
  /** Seulement les événements du suivi ciblé. */
  suiviSeulement?: boolean;
}

const contient = (valeur: string | null, motif: string | undefined): boolean => {
  if (motif === undefined || motif.trim() === '') return true;
  return valeur !== null && valeur.toLowerCase().includes(motif.trim().toLowerCase());
};

/** Vrai si l'événement satisfait le filtre. */
export function correspondTrace(e: EvenementTrace, f: FiltreTrace): boolean {
  if (f.categories !== undefined && f.categories.length > 0 && !f.categories.includes(e.categorie))
    return false;
  if (f.gravites !== undefined && f.gravites.length > 0 && !f.gravites.includes(e.gravite))
    return false;
  if (f.suiviSeulement === true && !e.suivi) return false;
  if (f.tickMin != null && e.tick < f.tickMin) return false;
  if (f.tickMax != null && e.tick > f.tickMax) return false;
  if (f.vehicule != null && e.vehicule !== f.vehicule) return false;
  if (f.acteur !== undefined && f.acteur.trim() !== '') {
    if (!contient(e.acteur, f.acteur) && String(e.acteurId) !== f.acteur.trim()) return false;
  }
  if (!contient(e.bien, f.bien)) return false;
  if (!contient(e.lieu, f.lieu)) return false;
  if (f.texte !== undefined && f.texte.trim() !== '') {
    const t = f.texte.trim().toLowerCase();
    if (
      !e.message.toLowerCase().includes(t) &&
      !e.type.toLowerCase().includes(t) &&
      !JSON.stringify(e.detail).toLowerCase().includes(t)
    )
      return false;
  }
  return true;
}

export function filtrerTrace(
  evenements: readonly EvenementTrace[],
  filtre: FiltreTrace,
): EvenementTrace[] {
  return evenements.filter((e) => correspondTrace(e, filtre));
}

/** Compteurs par catégorie. */
export function compterParCategorie(
  evenements: readonly EvenementTrace[],
): Record<CategorieTrace, number> {
  const c = Object.fromEntries(CATEGORIES_TRACE.map((k) => [k, 0])) as Record<
    CategorieTrace,
    number
  >;
  for (const e of evenements) c[e.categorie]++;
  return c;
}

/** Export JSON lignes : un événement par ligne. */
export function exporterJsonLignes(evenements: readonly EvenementTrace[]): string {
  return evenements.map((e) => JSON.stringify(e)).join('\n') + (evenements.length > 0 ? '\n' : '');
}

const COLONNES_CSV = [
  'id',
  'tick',
  'categorie',
  'type',
  'gravite',
  'acteur',
  'bien',
  'lieu',
  'vehicule',
  'message',
  'detail',
] as const;

const celluleCsv = (valeur: string | number | null): string => {
  const t = valeur === null ? '' : String(valeur);
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Export CSV (séparateur point-virgule, lisible dans un tableur français) ; le détail est du JSON. */
export function exporterCsv(evenements: readonly EvenementTrace[]): string {
  const lignes = [COLONNES_CSV.join(';')];
  for (const e of evenements) {
    lignes.push(
      [
        e.id,
        e.tick,
        e.categorie,
        e.type,
        e.gravite,
        e.acteur,
        e.bien,
        e.lieu,
        e.vehicule,
        e.message,
        JSON.stringify(e.detail),
      ]
        .map(celluleCsv)
        .join(';'),
    );
  }
  return lignes.join('\n') + '\n';
}

/** Messages WebSocket de la trace (admin seulement). */
export interface EtatTrace {
  niveau: NiveauTrace;
  tampon: number;
  nombre: number;
  dernierId: number;
  suivi: SuiviCible;
}
