import biensJson from './biens.json' with { type: 'json' };
import batimentsJson from './batiments.json' with { type: 'json' };
import mondeJson from './monde.json' with { type: 'json' };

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
