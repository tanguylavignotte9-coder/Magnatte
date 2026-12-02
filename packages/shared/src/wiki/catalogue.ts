import { MONDE_DATA } from '../data/index.js';
import type { Catalogue, TypeBatiment } from '../catalogue/types.js';
import type { Bloc, PageWiki, Segment } from './generer.js';

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 });
const t = (v: string): Segment => ({ t: 'texte', v });
const lien = (page: string, libelle: string): Segment => ({ t: 'lien', page, libelle });
/** Valeur issue d'une donnée du catalogue (jamais écrite en dur dans un texte). */
const donnee = (libelle: string, valeur: number | string, unite = ''): Segment => ({
  t: 'donnee',
  libelle,
  texte: `${typeof valeur === 'number' ? nombre.format(valeur) : valeur}${unite === '' ? '' : ` ${unite}`}`,
});

const CLASSES = { brute: 'Brute', intermediaire: 'Intermédiaire', finie: 'Finie' } as const;
const MODES = { terre: 'Terre', air: 'Air', eau: 'Eau' } as const;

const libelleLieu = (id: string): string =>
  (MONDE_DATA.libellesTypes as Record<string, string>)[id] ?? id;

const lignes = (c: Catalogue, l: { ressource: string; quantite: number }[]): Segment[] =>
  l.flatMap((x, i) => [
    ...(i > 0 ? [t(' ; ')] : []),
    donnee('Quantité', x.quantite),
    t(' '),
    lien(`res-${x.ressource}`, c.ressources.find((r) => r.id === x.ressource)?.nom ?? x.ressource),
  ]);

function pagesRessources(c: Catalogue): PageWiki[] {
  const pages: PageWiki[] = [
    {
      id: 'ressources',
      theme: 'catalogue',
      titre: 'Les ressources',
      resume: 'Toutes les ressources du jeu, avec poids, volume et prix de base.',
      blocs: [
        {
          type: 'paragraphe',
          segments: [
            t(
              'Les ressources sont des données du jeu, réglées depuis l’administration. Les ressources brutes sont extraites sur des sites, les autres sont produites par des bâtiments.',
            ),
          ],
        },
        {
          type: 'tableau',
          entetes: ['Ressource', 'Classe', 'Poids', 'Volume', 'Prix de base', 'Échangeable'],
          lignes: c.ressources.map((r) => [
            [lien(`res-${r.id}`, r.nom)],
            [t(CLASSES[r.classe])],
            [donnee('Poids', r.poidsKg, 'kg')],
            [donnee('Volume', r.volumeL, 'L')],
            [donnee('Prix de base', r.prixBase, '€')],
            [t(r.echangeable ? 'Oui' : 'Non')],
          ]),
        },
      ],
    },
  ];
  for (const r of c.ressources) {
    const produitPar = c.batiments.filter((b) =>
      b.productions.some((p) => p.sorties.some((s) => s.ressource === r.id)),
    );
    const utiliseePar = c.batiments.filter((b) =>
      b.productions.some((p) => p.entrees.some((e) => e.ressource === r.id)),
    );
    const blocs: Bloc[] = [
      { type: 'paragraphe', segments: [t(r.description)] },
      {
        type: 'liste',
        items: [
          [t(`Classe : ${CLASSES[r.classe]}`)],
          [t('Poids d’une unité : '), donnee('Poids', r.poidsKg, 'kg')],
          [t('Volume d’une unité : '), donnee('Volume', r.volumeL, 'L')],
          [t('Prix de base : '), donnee('Prix de base', r.prixBase, '€')],
          [t(`Échangeable avec l’extérieur : ${r.echangeable ? 'oui' : 'non'}`)],
          ...(r.sitesExtraction.length > 0
            ? [[t(`Extraite sur : ${r.sitesExtraction.map(libelleLieu).join(', ')}`)]]
            : []),
        ],
      },
    ];
    if (produitPar.length > 0) {
      blocs.push({ type: 'titre', texte: 'Produite par' });
      blocs.push({ type: 'liste', items: produitPar.map((b) => [lien(`bat-${b.id}`, b.nom)]) });
    }
    if (utiliseePar.length > 0) {
      blocs.push({ type: 'titre', texte: 'Utilisée comme entrée par' });
      blocs.push({ type: 'liste', items: utiliseePar.map((b) => [lien(`bat-${b.id}`, b.nom)]) });
    }
    const conso = c.population.consommation.find((l) => l.ressource === r.id);
    if (conso !== undefined)
      blocs.push({
        type: 'paragraphe',
        segments: [
          t('Consommée par les habitants : '),
          donnee('Quantité', conso.quantite, 'unité par habitant et par jour'),
          t('.'),
        ],
      });
    pages.push({
      id: `res-${r.id}`,
      theme: 'catalogue',
      titre: r.nom,
      resume: r.description,
      blocs,
    });
  }
  return pages;
}

function pagesBatiments(c: Catalogue): PageWiki[] {
  const pages: PageWiki[] = [
    {
      id: 'batiments',
      theme: 'catalogue',
      titre: 'Les bâtiments',
      resume: 'Types de bâtiment : lieux, productions, stockage, salariés et coûts.',
      blocs: [
        {
          type: 'paragraphe',
          segments: [
            t(
              'Un bâtiment exécute une seule production à la fois, choisie par son propriétaire. Un entrepôt est un bâtiment sans production.',
            ),
          ],
        },
        {
          type: 'tableau',
          entetes: ['Bâtiment', 'Lieux', 'Productions', 'Salariés max.', 'Construction'],
          lignes: c.batiments.map((b) => [
            [lien(`bat-${b.id}`, b.nom)],
            [t(b.lieux.map(libelleLieu).join(', '))],
            [donnee('Productions', b.productions.length)],
            [donnee('Salariés maximum', b.salariesMax)],
            [donnee('Coût de construction', b.coutConstruction, '€')],
          ]),
        },
      ],
    },
  ];
  for (const b of c.batiments) pages.push(pageBatiment(c, b));
  return pages;
}

function pageBatiment(c: Catalogue, b: TypeBatiment): PageWiki {
  const blocs: Bloc[] = [
    { type: 'paragraphe', segments: [t(b.description)] },
    {
      type: 'liste',
      items: [
        [t(`Lieux autorisés : ${b.lieux.map(libelleLieu).join(', ')}`)],
        [t('Capacité de stockage : '), donnee('Capacité', b.stockage.capaciteL, 'L')],
        [t('Salariés maximum : '), donnee('Salariés maximum', b.salariesMax)],
        [t('Paye : '), donnee('Paye', b.payeJour, '€ par jour et par salarié')],
        [t('Construction : '), donnee('Construction', b.coutConstruction, '€')],
        [t('Coût récurrent : '), donnee('Coût récurrent', b.coutJour, '€ par jour')],
      ],
    },
  ];
  if (b.productions.length > 0) {
    blocs.push({ type: 'titre', texte: 'Productions' });
    blocs.push({
      type: 'tableau',
      entetes: ['Production', 'Entrées', 'Sorties', 'Durée du cycle', 'Coût par cycle'],
      lignes: b.productions.map((p) => [
        [t(p.nom)],
        p.entrees.length === 0 ? [t('Extraction')] : lignes(c, p.entrees),
        lignes(c, p.sorties),
        [donnee('Durée', p.dureeTicks, 'ticks')],
        [donnee('Coût par cycle', p.coutCycle, '€')],
      ]),
    });
  }
  const types = c.entreprises.filter((e) => e.batiments.some((a) => a.type === b.id));
  if (types.length > 0) {
    blocs.push({ type: 'titre', texte: 'Autorisé aux types d’entreprise' });
    blocs.push({ type: 'liste', items: types.map((e) => [lien(`ent-${e.id}`, e.nom)]) });
  }
  return { id: `bat-${b.id}`, theme: 'catalogue', titre: b.nom, resume: b.description, blocs };
}

function pagesVehicules(c: Catalogue): PageWiki[] {
  const pages: PageWiki[] = [
    {
      id: 'moyens-transport',
      theme: 'catalogue',
      titre: 'Les moyens de transport',
      resume: 'Vitesse, capacités, carburant et coûts des véhicules.',
      blocs: [
        {
          type: 'tableau',
          entetes: ['Véhicule', 'Mode', 'Vitesse', 'Volume', 'Poids', 'Prix d’achat'],
          lignes: c.vehicules.map((v) => [
            [lien(`veh-${v.id}`, v.nom)],
            [t(MODES[v.mode])],
            [donnee('Vitesse', v.vitesse, 'km/h')],
            [donnee('Capacité en volume', v.capaciteL, 'L')],
            [donnee('Capacité en poids', v.capaciteKg, 'kg')],
            [donnee('Prix d’achat', v.prixAchat, '€')],
          ]),
        },
      ],
    },
  ];
  for (const v of c.vehicules) {
    const carburant = c.ressources.find((r) => r.id === v.carburant);
    pages.push({
      id: `veh-${v.id}`,
      theme: 'catalogue',
      titre: v.nom,
      resume: v.description,
      blocs: [
        { type: 'paragraphe', segments: [t(v.description)] },
        {
          type: 'liste',
          items: [
            [t(`Mode : ${MODES[v.mode]}`)],
            [t('Vitesse : '), donnee('Vitesse', v.vitesse, 'km/h')],
            [
              t('Capacité : '),
              donnee('Volume', v.capaciteL, 'L'),
              t(' et '),
              donnee('Poids', v.capaciteKg, 'kg'),
            ],
            [
              t('Carburant : '),
              lien(`res-${v.carburant}`, carburant?.nom ?? v.carburant),
              t(', autonomie '),
              donnee('Autonomie', v.autonomieKm, 'km'),
              t(', consommation '),
              donnee('Consommation', v.consommationParKm, 'unité par km'),
            ],
            [t('Prix d’achat : '), donnee('Prix d’achat', v.prixAchat, '€')],
            [t('Coût récurrent : '), donnee('Coût récurrent', v.coutJour, '€ par jour')],
          ],
        },
        ...(c.entreprises.some((e) => e.vehicules.some((a) => a.type === v.id))
          ? [
              { type: 'titre', texte: 'Autorisé aux types d’entreprise' } as Bloc,
              {
                type: 'liste',
                items: c.entreprises
                  .filter((e) => e.vehicules.some((a) => a.type === v.id))
                  .map((e) => [lien(`ent-${e.id}`, e.nom)]),
              } as Bloc,
            ]
          : []),
      ],
    });
  }
  return pages;
}

function pagesEntreprises(c: Catalogue): PageWiki[] {
  const pages: PageWiki[] = [
    {
      id: 'types-entreprise',
      theme: 'catalogue',
      titre: 'Les types d’entreprise',
      resume: 'Ce que chaque type d’entreprise a le droit de posséder.',
      blocs: [
        {
          type: 'paragraphe',
          segments: [
            t(
              'Le type d’une entreprise limite les bâtiments et les véhicules qu’elle peut posséder. Les types jouables sont ouverts aux joueurs ; les autres sont réservés aux PNJ.',
            ),
          ],
        },
        {
          type: 'tableau',
          entetes: ['Type', 'Jouable', 'Types de bâtiment', 'Types de véhicule'],
          lignes: c.entreprises.map((e) => [
            [lien(`ent-${e.id}`, e.nom)],
            [t(e.joueur ? 'Oui' : 'PNJ')],
            [donnee('Types de bâtiment', e.batiments.length)],
            [donnee('Types de véhicule', e.vehicules.length)],
          ]),
        },
      ],
    },
  ];
  for (const e of c.entreprises) {
    pages.push({
      id: `ent-${e.id}`,
      theme: 'catalogue',
      titre: e.nom,
      resume: e.description,
      blocs: [
        { type: 'paragraphe', segments: [t(e.description)] },
        {
          type: 'liste',
          items: [
            [t(e.joueur ? 'Type jouable' : 'Type réservé aux PNJ')],
            [t(e.commerce ? 'Peut acheter pour revendre' : 'N’achète pas pour revendre')],
          ],
        },
        { type: 'titre', texte: 'Bâtiments autorisés' },
        {
          type: 'liste',
          items: e.batiments.map((a) => [
            lien(`bat-${a.type}`, c.batiments.find((b) => b.id === a.type)?.nom ?? a.type),
            t(', au plus '),
            donnee('Maximum', a.max),
          ]),
        },
        { type: 'titre', texte: 'Moyens de transport autorisés' },
        {
          type: 'liste',
          items: e.vehicules.map((a) => [
            lien(`veh-${a.type}`, c.vehicules.find((v) => v.id === a.type)?.nom ?? a.type),
            t(', au plus '),
            donnee('Maximum', a.max),
          ]),
        },
      ],
    });
  }
  return pages;
}

/** Pages du wiki générées depuis le catalogue de données : aucune valeur numérique écrite en dur. */
export function pagesCatalogue(c: Catalogue): PageWiki[] {
  return [
    ...pagesRessources(c),
    ...pagesBatiments(c),
    ...pagesVehicules(c),
    ...pagesEntreprises(c),
  ];
}
