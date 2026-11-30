import biensJson from './biens.json' with { type: 'json' };
import batimentsJson from './batiments.json' with { type: 'json' };
import mondeJson from './monde.json' with { type: 'json' };
import nomsJson from './noms.json' with { type: 'json' };

/** Types de lieux habités (villes). */
export type TypeVille = 'megalopole' | 'grande_ville' | 'ville';
/** Types de sites de ressources. */
export type TypeSite = 'mine' | 'puits' | 'ferme' | 'foret' | 'peche';
export type TypeLieu = TypeVille | TypeSite;

export interface RecetteData {
  /** Production par unité de capacité et par jour (multiplicateur de rendement). */
  rendement: number;
  /** Quantité d'intrant nécessaire pour 1 unité produite, par identifiant de bien. */
  intrants: Record<string, number>;
}

/** Un bien : fichier de données, les valeurs d'équilibrage deviennent des variables du registre. */
export interface BienData {
  id: string;
  nom: string;
  description: string;
  /** 1 = matière première, 2 = intermédiaire, 3 = fini. */
  niveau: 1 | 2 | 3;
  /** Volume (ou poids) d'une unité, en unités de charge. */
  volume: number;
  prixBase: number;
  elasticite: number;
  /** Consommation des ménages, en unités par jour pour 1 000 habitants. */
  panier: number;
  /** Types de sites capables de produire ce bien (matières premières). */
  sites?: TypeSite[];
  recette?: RecetteData;
  /** Types de villes où le bien peut être produit (biens intermédiaires et finis). */
  lieuxProduction?: TypeVille[];
  /** Nombre minimal et maximal de lieux producteurs. */
  nbProducteurs?: [number, number];
}

export interface MondeData {
  repartitionSites: Record<TypeSite, number>;
  libellesTypes: Record<TypeLieu, string>;
  noms: string[];
}

export const BIENS: readonly BienData[] = biensJson as unknown as BienData[];
export const MONDE_DATA: MondeData = mondeJson;

export const INDEX_BIENS: Readonly<Record<string, number>> = Object.fromEntries(
  BIENS.map((b, i) => [b.id, i]),
);

/** Vérifie la cohérence des fichiers de contenu. Retourne la liste des problèmes (vide si OK). */
export function validerContenu(biens: readonly BienData[], monde: MondeData): string[] {
  const problemes: string[] = [];
  const ids = new Set<string>();
  for (const b of biens) {
    if (ids.has(b.id)) problemes.push(`Bien en double : ${b.id}`);
    ids.add(b.id);
  }
  const niveau = new Map(biens.map((b) => [b.id, b.niveau]));
  for (const b of biens) {
    if (b.niveau === 1) {
      if (b.recette !== undefined)
        problemes.push(`${b.id} : une matière première n’a pas de recette.`);
      if (b.sites === undefined || b.sites.length === 0)
        problemes.push(`${b.id} : aucun type de site.`);
      continue;
    }
    if (b.recette === undefined) {
      problemes.push(`${b.id} : recette manquante.`);
      continue;
    }
    if (
      b.lieuxProduction === undefined ||
      b.lieuxProduction.length === 0 ||
      b.nbProducteurs === undefined
    ) {
      problemes.push(`${b.id} : lieux de production manquants.`);
    }
    for (const [intrant, qte] of Object.entries(b.recette.intrants)) {
      const n = niveau.get(intrant);
      if (n === undefined) problemes.push(`${b.id} : intrant inconnu « ${intrant} ».`);
      else if (n >= b.niveau)
        problemes.push(`${b.id} : l’intrant « ${intrant} » doit être de niveau inférieur.`);
      if (qte <= 0)
        problemes.push(`${b.id} : quantité d’intrant non positive pour « ${intrant} ».`);
    }
  }
  const typesSites = new Set(biens.flatMap((b) => b.sites ?? []));
  for (const t of Object.keys(monde.repartitionSites)) {
    if (!typesSites.has(t as TypeSite))
      problemes.push(`Type de site « ${t} » sans bien à produire.`);
  }
  return problemes;
}

const problemes = validerContenu(BIENS, MONDE_DATA);
if (problemes.length > 0) throw new Error(`Contenu invalide : ${problemes.join(' ; ')}`);

/** Règle d'implantation d'un niveau de bâtiment : lieux où il peut être construit (« site » = site de ressources). */
export interface NiveauBatiment {
  libelle: string;
  lieux: ('site' | TypeVille)[];
  description: string;
}

export const NIVEAUX_BATIMENTS = batimentsJson.niveaux as unknown as Record<
  '1' | '2' | '3',
  NiveauBatiment
>;
export const MAGASIN_REPORTE: string = batimentsJson.magasin;

/** Secteurs d'activité des entreprises : un par type de site de ressources, un par niveau de transformation, plus le transport. */
export const SECTEURS_NOMS = nomsJson.secteurs as Record<string, string>;
export const GABARITS_NOMS = nomsJson.gabarits as Record<string, string[]>;
export const PRENOMS: readonly string[] = nomsJson.prenoms;
export const NOMS_FAMILLE: readonly string[] = nomsJson.noms;

const SECTEUR_PAR_SITE: Record<TypeSite, string> = {
  ferme: 'agriculture',
  mine: 'mines',
  puits: 'energie',
  foret: 'sylviculture',
  peche: 'peche',
};

/** Secteur de l'entreprise qui produit un bien : le type de site pour une matière première, sinon le niveau de transformation. */
export function secteurDeBien(b: BienData): string {
  if (b.niveau === 1) return SECTEUR_PAR_SITE[(b.sites ?? ['ferme'])[0] as TypeSite];
  return b.niveau === 2 ? 'industrie' : 'assemblage';
}

/** Mélange déterministe de trois entiers (fonction de hachage, sans état ni aléa). */
export function melanger(a: number, b: number, c = 0): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Personne fictive tirée de la graine du monde : prénom et nom pris dans les fichiers de données. */
export function personneFictive(graine: number, id: number): { prenom: string; nom: string } {
  return {
    prenom: PRENOMS[melanger(graine, id, 1) % PRENOMS.length] as string,
    nom: NOMS_FAMILLE[melanger(graine, id, 2) % NOMS_FAMILLE.length] as string,
  };
}

/** Nom d'entreprise tiré d'un gabarit du secteur, avec le nom de famille du propriétaire et la ville du siège. */
export function nomEntreprise(
  graine: number,
  id: number,
  secteur: string,
  nomFamille: string,
  ville: string,
): string {
  const gabarits = GABARITS_NOMS[secteur] ?? GABARITS_NOMS['industrie'] ?? ['Société {nom}'];
  const g = gabarits[melanger(graine, id, 3) % gabarits.length] as string;
  return g.replace('{nom}', nomFamille).replace('{ville}', ville);
}
