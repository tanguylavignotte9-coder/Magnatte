import { BIENS, MONDE_DATA } from '../data/index.js';
import type { Catalogue } from '../catalogue/types.js';
import { pagesCatalogue } from './catalogue.js';
import type { MondePublic } from '../protocol.js';
import { VARIABLE_DEFINITIONS } from '../variables/definitions.js';
import type { VariableValue } from '../variables/types.js';
import contenu from './contenu.json' with { type: 'json' };

/** Morceau de texte d'une page : texte brut, valeur liée à une variable (affichée en direct) ou lien. */
export type Segment =
  | { t: 'texte'; v: string }
  | { t: 'valeur'; id: string; libelle: string; valeur: VariableValue; unite: string; type: string }
  | { t: 'lien'; page: string; libelle: string }
  /** Donnée du catalogue (déjà formatée avec son unité), affichée comme un champ lié. */
  | { t: 'donnee'; libelle: string; texte: string };

export type Bloc =
  | { type: 'paragraphe'; segments: Segment[] }
  | { type: 'titre'; texte: string }
  | { type: 'liste'; items: Segment[][] }
  | { type: 'tableau'; entetes: string[]; lignes: Segment[][][] };

export interface PageWiki {
  id: string;
  theme: string;
  titre: string;
  resume: string;
  blocs: Bloc[];
}

export interface ThemeWiki {
  id: string;
  titre: string;
}

export interface ContexteWiki {
  /** Valeurs courantes des variables (par identifiant). */
  valeurs: Readonly<Record<string, VariableValue>>;
  /** Monde figé (lieux et producteurs) ; sans lui, les pages de villes sont omises. */
  monde: MondePublic | null;
  /** Catalogue de données courant ; sans lui, les pages du catalogue sont omises. */
  catalogue?: Catalogue | null;
}

interface BlocContenu {
  type: 'paragraphe' | 'liste';
  texte?: string;
  items?: string[];
}
interface PageContenu {
  id: string;
  theme: string;
  titre: string;
  resume: string;
  blocs: BlocContenu[];
}

export const THEMES_WIKI: readonly ThemeWiki[] = contenu.themes;
export const PAGES_CONTENU = contenu.pages as PageContenu[];

const DEFINITIONS = new Map(VARIABLE_DEFINITIONS.map((d) => [d.id, d]));
const MOTIF = /\{\{([a-z0-9_.]+)\}\}|\[\[([a-z0-9_-]+)\|([^\]]+)\]\]/g;

/** Identifiants de variables et de pages cités dans un texte de contenu (pour les tests de cohérence). */
export function references(texte: string): { variables: string[]; pages: string[] } {
  const variables: string[] = [];
  const pages: string[] = [];
  for (const m of texte.matchAll(MOTIF)) {
    if (m[1] !== undefined) variables.push(m[1]);
    else if (m[2] !== undefined) pages.push(m[2]);
  }
  return { variables, pages };
}

const valeurDe = (ctx: ContexteWiki, id: string): Segment => {
  const def = DEFINITIONS.get(id);
  if (def === undefined) throw new Error(`Wiki : variable inconnue « ${id} ».`);
  return {
    t: 'valeur',
    id,
    libelle: def.label,
    valeur: ctx.valeurs[id] ?? def.defaultValue,
    unite: def.unit,
    type: def.type,
  };
};

/** Découpe un texte de gabarit : `{{variable}}` devient un champ lié, `[[page|libellé]]` un lien. */
export function analyserTexte(texte: string, ctx: ContexteWiki): Segment[] {
  const segments: Segment[] = [];
  let dernier = 0;
  for (const m of texte.matchAll(MOTIF)) {
    if (m.index > dernier) segments.push({ t: 'texte', v: texte.slice(dernier, m.index) });
    if (m[1] !== undefined) segments.push(valeurDe(ctx, m[1]));
    else segments.push({ t: 'lien', page: m[2] as string, libelle: m[3] as string });
    dernier = m.index + m[0].length;
  }
  if (dernier < texte.length) segments.push({ t: 'texte', v: texte.slice(dernier) });
  return segments;
}

const t = (v: string): Segment => ({ t: 'texte', v });
const lien = (page: string, libelle: string): Segment => ({ t: 'lien', page, libelle });

const NIVEAUX: Record<number, string> = {
  1: 'Matière première',
  2: 'Bien intermédiaire',
  3: 'Bien fini',
};

const MODES = [
  { mode: 'route', nom: 'Camion' },
  { mode: 'mer', nom: 'Cargo maritime' },
  { mode: 'air', nom: 'Avion-cargo' },
] as const;

function pagesBiens(ctx: ContexteWiki): PageWiki[] {
  const monde = ctx.monde;
  const pages: PageWiki[] = [];
  const nomLieu = (id: number): string => monde?.lieux[id]?.nom ?? '';
  pages.push({
    id: 'biens',
    theme: 'biens',
    titre: 'Les biens',
    resume: 'Tous les biens du jeu, par niveau de transformation.',
    blocs: [
      {
        type: 'paragraphe',
        segments: analyserTexte(
          'Les matières premières sortent des sites de ressources ; les intermédiaires et les biens finis sont fabriqués selon des [[recettes|recettes]]. Le volume détermine ce qu’un [[camions|camion]] peut porter.',
          ctx,
        ),
      },
      {
        type: 'tableau',
        entetes: ['Bien', 'Niveau', 'Prix de base', 'Volume'],
        lignes: BIENS.map((b) => [
          [lien(`bien-${b.id}`, b.nom)],
          [t(NIVEAUX[b.niveau] ?? '')],
          [valeurDe(ctx, `economie.prix_base.${b.id}`)],
          [valeurDe(ctx, `transport.volume.${b.id}`)],
        ]),
      },
    ],
  });
  pages.push({
    id: 'recettes',
    theme: 'biens',
    titre: 'Les recettes',
    resume: 'Ce qu’il faut pour fabriquer chaque bien.',
    blocs: [
      {
        type: 'paragraphe',
        segments: analyserTexte(
          'Une recette donne la quantité de chaque intrant nécessaire pour une unité produite, et le rendement de la production. Retrouvez chaque bien sur la page des [[biens|biens]].',
          ctx,
        ),
      },
      {
        type: 'tableau',
        entetes: ['Produit', 'Intrants (par unité produite)', 'Rendement'],
        lignes: BIENS.filter((b) => b.recette !== undefined).map((b) => [
          [lien(`bien-${b.id}`, b.nom)],
          Object.keys(b.recette?.intrants ?? {}).flatMap((i, n) => [
            ...(n > 0 ? [t(' ; ')] : []),
            valeurDe(ctx, `production.intrant.${b.id}.${i}`),
            t(' de '),
            lien(`bien-${i}`, BIENS.find((x) => x.id === i)?.nom ?? i),
          ]),
          [valeurDe(ctx, `production.rendement.${b.id}`)],
        ]),
      },
    ],
  });
  for (const b of BIENS) {
    const indice = BIENS.indexOf(b);
    const lieuxProduction = [
      ...new Set((monde?.producteurs ?? []).filter((p) => p.bien === indice).map((p) => p.lieu)),
    ];
    const utilisePar = BIENS.filter((x) => b.id in (x.recette?.intrants ?? {}));
    const blocs: Bloc[] = [
      { type: 'paragraphe', segments: [t(b.description)] },
      {
        type: 'liste',
        items: [
          [t(`Niveau : ${NIVEAUX[b.niveau] ?? ''}`)],
          [t('Prix de base : '), valeurDe(ctx, `economie.prix_base.${b.id}`)],
          [t('Volume d’une unité : '), valeurDe(ctx, `transport.volume.${b.id}`)],
          [t('Élasticité de la demande : '), valeurDe(ctx, `economie.elasticite.${b.id}`)],
          [t('Consommation des ménages : '), valeurDe(ctx, `population.panier.${b.id}`)],
        ],
      },
    ];
    if (b.recette !== undefined) {
      blocs.push({ type: 'titre', texte: 'Recette' });
      blocs.push({
        type: 'liste',
        items: [
          [t('Rendement : '), valeurDe(ctx, `production.rendement.${b.id}`)],
          ...Object.keys(b.recette.intrants).map((i) => [
            valeurDe(ctx, `production.intrant.${b.id}.${i}`),
            t(' de '),
            lien(`bien-${i}`, BIENS.find((x) => x.id === i)?.nom ?? i),
            t(' par unité produite'),
          ]),
        ],
      });
    }
    if (utilisePar.length > 0) {
      blocs.push({ type: 'titre', texte: 'Entre dans la recette de' });
      blocs.push({
        type: 'liste',
        items: utilisePar.map((x) => [lien(`bien-${x.id}`, x.nom)]),
      });
    }
    if (lieuxProduction.length > 0) {
      blocs.push({ type: 'titre', texte: 'Produit à' });
      blocs.push({
        type: 'liste',
        items: lieuxProduction.map((l) => [lien(`ville-${l}`, nomLieu(l))]),
      });
    }
    pages.push({
      id: `bien-${b.id}`,
      theme: 'biens',
      titre: b.nom,
      resume: b.description,
      blocs,
    });
  }
  return pages;
}

function pagesVilles(ctx: ContexteWiki): PageWiki[] {
  const monde = ctx.monde;
  if (monde === null) return [];
  const pages: PageWiki[] = [
    {
      id: 'villes',
      theme: 'villes',
      titre: 'Les villes et les sites',
      resume: 'Toutes les villes et tous les sites de ressources de la carte.',
      blocs: [
        {
          type: 'paragraphe',
          segments: analyserTexte(
            'La carte est fixe : elle ne change pas au cours de la partie. Les prix de marché ne sont pas affichés ici : consultez la fiche de la ville sur la carte du jeu.',
            ctx,
          ),
        },
        {
          type: 'tableau',
          entetes: ['Lieu', 'Type', 'Équipements'],
          lignes: monde.lieux.map((l) => [
            [lien(`ville-${l.id}`, l.nom)],
            [t(MONDE_DATA.libellesTypes[l.type])],
            [
              t(
                [l.port ? 'Port' : '', l.aeroport ? 'Aéroport' : ''].filter(Boolean).join(', ') ||
                  '—',
              ),
            ],
          ]),
        },
      ],
    },
  ];
  for (const l of monde.lieux) {
    const produits = monde.producteurs.filter((p) => p.lieu === l.id).map((p) => p.bien);
    const blocs: Bloc[] = [
      {
        type: 'liste',
        items: [
          [t(`Type : ${MONDE_DATA.libellesTypes[l.type]}`)],
          ...(l.habitants > 0
            ? [[t(`Habitants : ${new Intl.NumberFormat('fr-FR').format(l.habitants)}`)]]
            : []),
          ...(l.port ? [[t('Port : accès au transport maritime')]] : []),
          ...(l.aeroport ? [[t('Aéroport : accès au transport aérien')]] : []),
        ],
      },
    ];
    if (produits.length > 0) {
      blocs.push({ type: 'titre', texte: 'Production locale' });
      blocs.push({
        type: 'liste',
        items: produits.map((b) => [lien(`bien-${BIENS[b]?.id ?? ''}`, BIENS[b]?.nom ?? '')]),
      });
    }
    pages.push({
      id: `ville-${l.id}`,
      theme: 'villes',
      titre: l.nom,
      resume: MONDE_DATA.libellesTypes[l.type],
      blocs,
    });
  }
  return pages;
}

function pageModes(ctx: ContexteWiki): PageWiki {
  return {
    id: 'modes',
    theme: 'vehicules',
    titre: 'Modes de transport',
    resume: 'Camion, cargo maritime et avion-cargo : vitesse, capacité et coût.',
    blocs: [
      {
        type: 'paragraphe',
        segments: analyserTexte(
          'Trois modes existent dans le monde. Seul le [[camions|camion]] est à la disposition des joueurs pour l’instant ; les transporteurs simulés utilisent les trois. Voir le [[transport|transport]].',
          ctx,
        ),
      },
      {
        type: 'tableau',
        entetes: ['Mode', 'Vitesse', 'Capacité', 'Coût par unité et par km', 'Charge par liaison'],
        lignes: MODES.map((m) => [
          [t(m.nom)],
          [valeurDe(ctx, `transport.vitesse_${m.mode}`)],
          [valeurDe(ctx, `transport.capacite_${m.mode}`)],
          [valeurDe(ctx, `transport.cout_km_${m.mode}`)],
          [valeurDe(ctx, `transport.capacite_liaison_${m.mode}`)],
        ]),
      },
    ],
  };
}

/**
 * Génère toutes les pages du wiki : pages de systèmes (gabarits des fichiers de contenu) et pages de
 * données (biens, recettes, modes, villes). Aucune valeur numérique n'est écrite en dur : chaque chiffre
 * est un champ lié à une variable du registre ou une donnée de la carte.
 */
export function genererWiki(ctx: ContexteWiki): PageWiki[] {
  const systemes: PageWiki[] = PAGES_CONTENU.map((p) => ({
    id: p.id,
    theme: p.theme,
    titre: p.titre,
    resume: p.resume,
    blocs: p.blocs.map((b): Bloc => {
      if (b.type === 'liste')
        return { type: 'liste', items: (b.items ?? []).map((i) => analyserTexte(i, ctx)) };
      return { type: 'paragraphe', segments: analyserTexte(b.texte ?? '', ctx) };
    }),
  }));
  return [
    ...systemes,
    pageModes(ctx),
    ...pagesBiens(ctx),
    ...(ctx.catalogue != null ? pagesCatalogue(ctx.catalogue) : []),
    ...pagesVilles(ctx),
  ];
}

const formatNombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 });

/** Valeur d'un champ lié, avec son unité (la devise pour les montants). */
export function formaterValeur(s: Extract<Segment, { t: 'valeur' }>): string {
  if (typeof s.valeur === 'boolean') return s.valeur ? 'Oui' : 'Non';
  const nombre = formatNombre.format(s.valeur);
  let unite = s.unite;
  if (s.type === 'montant' && !unite.startsWith('€')) unite = `€${unite}`;
  return unite === '' ? nombre : `${nombre} ${unite}`;
}

/** Texte brut d'une page (pour la recherche). */
export function texteDePage(page: PageWiki): string {
  const brut = (segments: Segment[]): string =>
    segments.map((s) => (s.t === 'texte' ? s.v : s.t === 'donnee' ? s.texte : s.libelle)).join('');
  const parties: string[] = [page.titre, page.resume];
  for (const b of page.blocs) {
    if (b.type === 'paragraphe') parties.push(brut(b.segments));
    else if (b.type === 'titre') parties.push(b.texte);
    else if (b.type === 'liste') parties.push(...b.items.map(brut));
    else parties.push(...b.entetes, ...b.lignes.flatMap((l) => l.map(brut)));
  }
  return parties.join(' ').toLowerCase();
}
