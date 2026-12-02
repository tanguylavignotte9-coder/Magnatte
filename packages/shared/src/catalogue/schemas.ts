import { MONDE_DATA } from '../data/index.js';
import { TYPES_LIEU, type Entite, type EntiteListe } from './types.js';

/** Description d'un champ : sert à la validation, aux éditeurs de l'admin et aux libellés du wiki. */
export type Champ =
  | {
      cle: string;
      libelle: string;
      type: 'texte';
      optionnel?: boolean;
      motif?: RegExp;
      aide?: string;
    }
  | {
      cle: string;
      libelle: string;
      type: 'nombre';
      min: number;
      max: number;
      entier?: boolean;
      unite?: string;
      aide?: string;
    }
  | { cle: string; libelle: string; type: 'booleen'; aide?: string }
  | {
      cle: string;
      libelle: string;
      type: 'choix';
      options: { valeur: string; libelle: string }[];
      aide?: string;
    }
  | { cle: string; libelle: string; type: 'reference'; entite: EntiteListe; aide?: string }
  | {
      cle: string;
      libelle: string;
      type: 'multi';
      /** Options fixes, ou références vers une entité. */
      options?: { valeur: string; libelle: string }[];
      entite?: EntiteListe;
      aide?: string;
    }
  | { cle: string; libelle: string; type: 'liste'; champs: Champ[]; min?: number; aide?: string }
  | {
      cle: string;
      libelle: string;
      type: 'objet';
      champs: Champ[];
      aide?: string;
    }
  | {
      cle: string;
      libelle: string;
      type: 'dictionnaire';
      min: number;
      max: number;
      aide?: string;
    };

export interface SchemaEntite {
  entite: Entite;
  libelle: string;
  libelleSingulier: string;
  champs: Champ[];
}

export const ID: Champ = {
  cle: 'id',
  libelle: 'Identifiant',
  type: 'texte',
  motif: /^[a-z][a-z0-9_]{0,39}$/,
  aide: 'Identifiant stable : minuscules, chiffres et « _ ». Non modifiable après création.',
};
const NOM: Champ = { cle: 'nom', libelle: 'Nom', type: 'texte' };
const DESCRIPTION: Champ = {
  cle: 'description',
  libelle: 'Description',
  type: 'texte',
  optionnel: true,
  aide: 'Texte affiché dans le wiki.',
};

const LIBELLES_LIEU = MONDE_DATA.libellesTypes;
const optionsLieu = TYPES_LIEU.map((t) => ({ valeur: t, libelle: LIBELLES_LIEU[t] }));
const optionsSite = optionsLieu.filter((o) =>
  ['mine', 'ferme', 'foret', 'puits', 'peche'].includes(o.valeur),
);

const ligne = (cle: string, libelle: string): Champ => ({
  cle,
  libelle,
  type: 'liste',
  champs: [
    { cle: 'ressource', libelle: 'Ressource', type: 'reference', entite: 'ressources' },
    {
      cle: 'quantite',
      libelle: 'Unités',
      type: 'nombre',
      min: 0.001,
      max: 100000,
      unite: 'unités',
    },
  ],
});

export const SCHEMAS: Record<Entite, SchemaEntite> = {
  ressources: {
    entite: 'ressources',
    libelle: 'Ressources',
    libelleSingulier: 'ressource',
    champs: [
      ID,
      NOM,
      {
        cle: 'classe',
        libelle: 'Classe',
        type: 'choix',
        options: [
          { valeur: 'brute', libelle: 'Brute' },
          { valeur: 'intermediaire', libelle: 'Intermédiaire' },
          { valeur: 'finie', libelle: 'Finie' },
        ],
      },
      {
        cle: 'poidsKg',
        libelle: 'Poids',
        type: 'nombre',
        min: 0.001,
        max: 1e6,
        unite: 'kg par unité',
      },
      {
        cle: 'volumeL',
        libelle: 'Volume',
        type: 'nombre',
        min: 0.001,
        max: 1e6,
        unite: 'L par unité',
      },
      {
        cle: 'prixBase',
        libelle: 'Prix de base',
        type: 'nombre',
        min: 0.01,
        max: 1e7,
        unite: '€ par unité',
      },
      { cle: 'echangeable', libelle: 'Échangeable avec l’extérieur', type: 'booleen' },
      {
        cle: 'sitesExtraction',
        libelle: 'Sites d’extraction',
        type: 'multi',
        options: optionsSite,
        aide: 'Types de sites qui fournissent cette ressource (vide : elle n’est pas extraite).',
      },
      DESCRIPTION,
    ],
  },
  batiments: {
    entite: 'batiments',
    libelle: 'Types de bâtiment',
    libelleSingulier: 'type de bâtiment',
    champs: [
      ID,
      NOM,
      { cle: 'lieux', libelle: 'Lieux autorisés', type: 'multi', options: optionsLieu },
      {
        cle: 'productions',
        libelle: 'Productions',
        type: 'liste',
        champs: [
          { ...ID, aide: 'Identifiant de la production dans ce type de bâtiment.' },
          NOM,
          ligne('entrees', 'Entrées (aucune : extraction)'),
          ligne('sorties', 'Sorties'),
          {
            cle: 'dureeTicks',
            libelle: 'Durée d’un cycle',
            type: 'nombre',
            min: 1,
            max: 100000,
            entier: true,
            unite: 'ticks',
          },
          {
            cle: 'coutCycle',
            libelle: 'Coût par cycle',
            type: 'nombre',
            min: 0,
            max: 1e7,
            unite: '€',
          },
        ],
      },
      {
        cle: 'stockage',
        libelle: 'Stockage',
        type: 'objet',
        champs: [
          {
            cle: 'ressources',
            libelle: 'Ressources stockables',
            type: 'multi',
            entite: 'ressources',
          },
          { cle: 'capaciteL', libelle: 'Capacité', type: 'nombre', min: 0, max: 1e9, unite: 'L' },
        ],
      },
      {
        cle: 'salariesMax',
        libelle: 'Salariés maximum',
        type: 'nombre',
        min: 0,
        max: 100000,
        entier: true,
      },
      {
        cle: 'payeJour',
        libelle: 'Paye par salarié',
        type: 'nombre',
        min: 0,
        max: 1e6,
        unite: '€ par jour',
      },
      {
        cle: 'coutConstruction',
        libelle: 'Coût de construction',
        type: 'nombre',
        min: 0,
        max: 1e9,
        unite: '€',
      },
      {
        cle: 'coutJour',
        libelle: 'Coût récurrent',
        type: 'nombre',
        min: 0,
        max: 1e7,
        unite: '€ par jour',
      },
      DESCRIPTION,
    ],
  },
  vehicules: {
    entite: 'vehicules',
    libelle: 'Moyens de transport',
    libelleSingulier: 'moyen de transport',
    champs: [
      ID,
      NOM,
      {
        cle: 'mode',
        libelle: 'Mode',
        type: 'choix',
        options: [
          { valeur: 'terre', libelle: 'Terre' },
          { valeur: 'air', libelle: 'Air' },
          { valeur: 'eau', libelle: 'Eau' },
        ],
      },
      { cle: 'vitesse', libelle: 'Vitesse', type: 'nombre', min: 1, max: 5000, unite: 'km/h' },
      {
        cle: 'capaciteL',
        libelle: 'Capacité en volume',
        type: 'nombre',
        min: 1,
        max: 1e9,
        unite: 'L',
      },
      {
        cle: 'capaciteKg',
        libelle: 'Capacité en poids',
        type: 'nombre',
        min: 1,
        max: 1e9,
        unite: 'kg',
      },
      { cle: 'carburant', libelle: 'Carburant', type: 'reference', entite: 'ressources' },
      { cle: 'autonomieKm', libelle: 'Autonomie', type: 'nombre', min: 1, max: 1e6, unite: 'km' },
      {
        cle: 'consommationParKm',
        libelle: 'Consommation',
        type: 'nombre',
        min: 0,
        max: 1000,
        unite: 'unités de carburant par km',
      },
      { cle: 'prixAchat', libelle: 'Prix d’achat', type: 'nombre', min: 0, max: 1e9, unite: '€' },
      {
        cle: 'coutJour',
        libelle: 'Coût récurrent',
        type: 'nombre',
        min: 0,
        max: 1e7,
        unite: '€ par jour',
      },
      DESCRIPTION,
    ],
  },
  entreprises: {
    entite: 'entreprises',
    libelle: 'Types d’entreprise',
    libelleSingulier: 'type d’entreprise',
    champs: [
      ID,
      NOM,
      { cle: 'joueur', libelle: 'Jouable (sinon PNJ)', type: 'booleen' },
      { cle: 'commerce', libelle: 'Peut acheter pour revendre', type: 'booleen' },
      {
        cle: 'batiments',
        libelle: 'Bâtiments autorisés',
        type: 'liste',
        champs: [
          { cle: 'type', libelle: 'Type de bâtiment', type: 'reference', entite: 'batiments' },
          { cle: 'max', libelle: 'Maximum', type: 'nombre', min: 1, max: 1000, entier: true },
        ],
      },
      {
        cle: 'vehicules',
        libelle: 'Moyens de transport autorisés',
        type: 'liste',
        champs: [
          {
            cle: 'type',
            libelle: 'Type de moyen de transport',
            type: 'reference',
            entite: 'vehicules',
          },
          { cle: 'max', libelle: 'Maximum', type: 'nombre', min: 1, max: 1000, entier: true },
        ],
      },
      DESCRIPTION,
    ],
  },
  population: {
    entite: 'population',
    libelle: 'Population',
    libelleSingulier: 'population',
    champs: [
      {
        cle: 'consommation',
        libelle: 'Consommation par habitant',
        type: 'liste',
        champs: [
          { cle: 'ressource', libelle: 'Ressource', type: 'reference', entite: 'ressources' },
          {
            cle: 'quantite',
            libelle: 'Unités par habitant et par jour',
            type: 'nombre',
            min: 0,
            max: 1000,
          },
        ],
      },
      {
        cle: 'habitantsVilles',
        libelle: 'Habitants par ville (surcharge)',
        type: 'dictionnaire',
        min: 0,
        max: 1e8,
        aide: 'Identifiant du lieu → nombre d’habitants. Vide : valeur issue de la génération du monde.',
      },
    ],
  },
  detaillants: {
    entite: 'detaillants',
    libelle: 'Détaillants',
    libelleSingulier: 'réglage des détaillants',
    champs: [
      {
        cle: 'ressources',
        libelle: 'Ressources achetées et vendues',
        type: 'multi',
        entite: 'ressources',
      },
      {
        cle: 'margeDetail',
        libelle: 'Marge de détail',
        type: 'nombre',
        min: 0,
        max: 10,
        unite: 'fraction du coût',
      },
      {
        cle: 'couvertureJours',
        libelle: 'Couverture de stock voulue',
        type: 'nombre',
        min: 0,
        max: 365,
        unite: 'jours',
      },
      {
        cle: 'partReversee',
        libelle: 'Part de la marge reversée aux ménages',
        type: 'nombre',
        min: 0,
        max: 1,
        unite: 'fraction',
      },
    ],
  },
  pnj: {
    entite: 'pnj',
    libelle: 'PNJ initiaux',
    libelleSingulier: 'PNJ initiaux',
    champs: [
      {
        cle: 'lignes',
        libelle: 'PNJ par type d’entreprise et par ville',
        type: 'liste',
        champs: [
          {
            cle: 'typeEntreprise',
            libelle: 'Type d’entreprise',
            type: 'reference',
            entite: 'entreprises',
          },
          {
            cle: 'ville',
            libelle: 'Ville',
            type: 'texte',
            motif: /^(\*|\d+)$/,
            aide: 'Identifiant du lieu, ou « * » : réparti sur toutes les villes éligibles.',
          },
          { cle: 'nombre', libelle: 'Nombre', type: 'nombre', min: 1, max: 1000, entier: true },
        ],
      },
    ],
  },
};
