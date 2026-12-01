import {
  BIENS,
  formatParisTime,
  nomEntreprise,
  personneFictive,
  secteurDeBien,
  type ParisTime,
} from '@magnatte/shared';
import { VERSION_SCHEMA, populationInitiale } from './init.js';
import { paramsParDefaut } from './params.js';
import { COMPTEURS_DIAGNOSTIC_NEGOCIANTS, type Etat, type Lieu } from './types.js';

const MS_PAR_TICK = 60_000;

/**
 * Facteur d'échelle des stocks appliqué par la migration 4 → 5 (stocks multipliés, flux inchangés) : c'est
 * la nouvelle couverture par défaut (40 jours) rapportée à l'ancienne (6 jours). Valeur historique de migration,
 * pas une variable de jeu.
 */
export const ECHELLE_STOCKS_MIGRATION = 40 / 6;

/** Une migration transforme un snapshot de la version N en version N+1. */
export type Migration = (brut: Record<string, unknown>) => Record<string, unknown>;

/** Migrations de schéma, indexées par la version de départ. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  /** 1 → 2 : état des joueurs (sociétés, véhicules) ; les expéditions existantes sont celles des négociants. */
  1: (brut) => ({
    ...brut,
    version: 2,
    societes: [],
    vehicules: [],
    prochainIdSociete: 1,
    prochainIdVehicule: 1,
    expeditions: ((brut['expeditions'] as Record<string, unknown>[] | undefined) ?? []).map(
      (e) => ({
        ...e,
        vehicule: null,
      }),
    ),
  }),
  /** 2 → 3 : compteurs cumulés par marché (production, consommation, imports, exports). */
  2: (brut) => ({
    ...brut,
    version: 3,
    marches: ((brut['marches'] as Record<string, unknown>[] | undefined) ?? []).map((m) => ({
      ...m,
      cumProd: 0,
      cumConso: 0,
      cumVoulu: 0,
      cumIntrants: 0,
      cumImport: 0,
      cumExport: 0,
    })),
  }),
  /** 3 → 4 : sociétés supplémentaires, entrepôts, bâtiments, modes et ordres des véhicules, files de chargement, événements. */
  3: (brut) => ({
    ...brut,
    version: 4,
    societes: ((brut['societes'] as Record<string, unknown>[] | undefined) ?? []).map((x, i) => ({
      ...x,
      offerte: !(brut['societes'] as { proprietaire: unknown }[])
        .slice(0, i)
        .some((y) => y.proprietaire === x['proprietaire']),
      prochaineFacture: 0,
      deficitDepuis: null,
    })),
    vehicules: ((brut['vehicules'] as Record<string, unknown>[] | undefined) ?? []).map((v) => ({
      ...v,
      mode: 'route',
      boucle: false,
      curseur: 0,
      statut: v['expedition'] === null ? 'arret' : 'ordres',
      message: '',
      attenteDepuis: null,
    })),
    entrepots: [],
    batiments: [],
    chargements: [],
    evenements: [],
    chocs: [],
    prochainIdChoc: 1,
    prochainIdEntrepot: 1,
    prochainIdBatiment: 1,
    prochainIdEvenement: 1,
  }),
  /**
   * 4 → 5 : rythme d'une minute et prix directs. Les marchés existants sont conservés, leur stock est mis à
   * l'échelle (la quantité totale ajoutée est portée au bilan initial pour conserver l'invariant) ; les
   * accumulateurs de moyennes lissées disparaissent (la référence est désormais structurelle).
   */
  4: (brut) => {
    const k = ECHELLE_STOCKS_MIGRATION;
    const marches = (brut['marches'] as Record<string, number>[] | undefined) ?? [];
    const bilan = (brut['bilan'] ?? {}) as Record<string, number[]>;
    const initial = [...(bilan['initial'] ?? [])];
    const g = Math.max(1, initial.length);
    const nouveaux = marches.map((m, i) => {
      const reste = { ...m } as Record<string, number>;
      delete reste['demAcc'];
      delete reste['offAcc'];
      initial[i % g] = (initial[i % g] ?? 0) + (reste['stock'] ?? 0) * (k - 1);
      return { ...reste, stock: (reste['stock'] ?? 0) * k };
    });
    return {
      ...brut,
      version: 5,
      marches: nouveaux,
      ...(brut['bilan'] === undefined ? {} : { bilan: { ...bilan, initial } }),
    };
  },
  /**
   * 5 → 6 : modèle d'entreprise unifié. Chaque site de production devient une entreprise simulée possédée par
   * une personne fictive tirée de la graine (nom d'après les fichiers de données), avec une trésorerie
   * approximative (40 jours de coûts estimés aux prix de base) ; les sociétés des joueurs gagnent leurs
   * nouveaux champs. Les noms de lieux sont lus dans la carte du snapshot.
   */
  5: (brut) => {
    const graine = Number(brut['graine'] ?? 0);
    const lieux = ((brut['carte'] as { lieux?: { nom: string }[] } | undefined)?.lieux ?? []) as {
      nom: string;
    }[];
    const joueurs = ((brut['societes'] as Record<string, unknown>[] | undefined) ?? []).map(
      (x) => ({
        ...x,
        genre: 'joueur',
        personne: null,
        siege: null,
        secteur: 'commerce',
        creeTick: 0,
        etat: 'active',
        finTick: null,
      }),
    );
    let idSociete = Number(brut['prochainIdSociete'] ?? joueurs.length + 1);
    const personnes: { id: number; prenom: string; nom: string }[] = [];
    const simulees: Record<string, unknown>[] = [];
    const producteurs = ((brut['producteurs'] as Record<string, unknown>[] | undefined) ?? []).map(
      (f, i) => {
        const bien = BIENS[f['bien'] as number];
        const personne = { id: i + 1, ...personneFictive(graine, i + 1) };
        personnes.push(personne);
        const secteur = secteurDeBien(bien);
        const id = idSociete++;
        simulees.push({
          id,
          genre: 'simule',
          proprietaire: 0,
          personne: personne.id,
          siege: f['lieu'],
          secteur,
          creeTick: 0,
          etat: 'active',
          finTick: null,
          nom: nomEntreprise(
            graine,
            id,
            secteur,
            personne.nom,
            lieux[f['lieu'] as number]?.nom ?? '',
          ),
          tresorerie: 40 * (f['capacite'] as number) * bien.prixBase * 0.5,
          offerte: false,
          prochaineFacture: 0,
          deficitDepuis: null,
          historique: [],
        });
        return { ...f, id: i + 1, societe: id };
      },
    );
    const compteurs = (brut['compteurs'] ?? {}) as Record<string, number>;
    return {
      ...brut,
      version: 6,
      societes: [...simulees, ...joueurs],
      personnes,
      prochainIdPersonne: personnes.length + 1,
      prochainIdProducteur: producteurs.length + 1,
      prochainIdSociete: idSociete,
      producteurs,
      compteurs: { faillitesEntreprises: 0, creationsEntreprises: 0, ...compteurs },
    };
  },
  /**
   * 6 → 7 : négociants-transporteurs. Les entreprises gardent leur capital (la trésorerie du moment pour les
   * simulées) et le total prélevé par leur propriétaire ; nouveaux compteurs de l'activité des négociants.
   */
  6: (brut) => ({
    ...brut,
    version: 7,
    societes: ((brut['societes'] as Record<string, unknown>[] | undefined) ?? []).map((x) => ({
      ...x,
      capital: x['genre'] === 'simule' ? x['tresorerie'] : 0,
      prelevements: 0,
    })),
    compteurs: {
      creationsNegociants: 0,
      faillitesNegociants: 0,
      voyagesNegociants: 0,
      ordresBloquesNegociants: 0,
      ...((brut['compteurs'] ?? {}) as Record<string, number>),
    },
  }),
  /** 7 → 8 : compteurs de diagnostic des négociants (causes de faillite). */
  7: (brut) => ({
    ...brut,
    version: 8,
    compteurs: {
      ...COMPTEURS_DIAGNOSTIC_NEGOCIANTS,
      ...((brut['compteurs'] ?? {}) as Record<string, number>),
    },
  }),
  /** 8 → 9 : population des villes devenue un état (valeurs initiales par défaut du registre au moment de la migration). */
  8: (brut) => {
    const params = paramsParDefaut();
    const lieux = (brut['carte'] as { lieux?: Lieu[] } | undefined)?.lieux ?? [];
    return {
      ...brut,
      version: 9,
      marches: ((brut['marches'] ?? []) as Record<string, number>[]).map((m) => ({
        joursDeficit: 0,
        impRef: m['cumImport'] ?? 0,
        usageRef: (m['cumConso'] ?? 0) + (m['cumIntrants'] ?? 0),
        ...m,
      })),
      populations: lieux.map((l) => {
        const initiale = populationInitiale(l, params);
        return { habitants: initiale, initiale, satisfaction: 1, taux: 0 };
      }),
      compteurs: { creationsDemande: 0, ...((brut['compteurs'] ?? {}) as Record<string, number>) },
    };
  },
  /** 9 → 10 : compteurs de diagnostic V2 (carburant des véhicules, entonnoir des décisions, causes de faillite) et rendement des négociants. */
  9: (brut) => ({
    ...brut,
    version: 10,
    flotteEnRoute: undefined,
    marches: ((brut['marches'] ?? []) as Record<string, unknown>[]).map((m) =>
      Object.fromEntries(
        Object.entries(m).filter(([cle]) => !['joursDeficit', 'impRef', 'usageRef'].includes(cle)),
      ),
    ),
    producteurs: ((brut['producteurs'] ?? []) as Record<string, unknown>[]).map((f) => ({
      capaciteCible: f['capacite'],
      ...f,
    })),
    tensions: new Array<number>(
      Math.round(
        ((brut['marches'] as unknown[] | undefined)?.length ?? 0) /
          Math.max(1, (brut['carte'] as { lieux?: unknown[] } | undefined)?.lieux?.length ?? 1),
      ),
    ).fill(0),
    societes: ((brut['societes'] ?? []) as Record<string, unknown>[]).map((x) => ({
      patrimoineVeille: 0,
      rendement: 0,
      ...x,
    })),
    compteurs: {
      ...COMPTEURS_DIAGNOSTIC_NEGOCIANTS,
      ...Object.fromEntries(
        Object.entries((brut['compteurs'] ?? {}) as Record<string, number>).filter(
          ([cle]) => cle !== 'creationsDemande',
        ),
      ),
    },
  }),
  /** 10 → 11 : signal d'inactivité de la flotte des négociants (valeur neutre : la moitié des camions). */
  10: (brut) => ({ ...brut, version: 11, inactiviteFlotte: 0.5 }),
};

export function serialiser(etat: Etat): string {
  return JSON.stringify(etat);
}

/** Applique les migrations nécessaires pour amener un snapshot brut à `versionCible`. */
export function migrer(
  brut: Record<string, unknown>,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  versionCible: number = VERSION_SCHEMA,
): Record<string, unknown> {
  let courant = brut;
  const declaree = courant['version'];
  if (typeof declaree !== 'number' || !Number.isInteger(declaree))
    throw new Error('Snapshot : version de schéma absente.');
  let version: number = declaree;
  if (version > versionCible)
    throw new Error(`Snapshot : version ${version} plus récente que le moteur (${versionCible}).`);
  while (version < versionCible) {
    const migration = migrations[version];
    if (migration === undefined)
      throw new Error(`Snapshot : aucune migration depuis la version ${version}.`);
    courant = migration(courant);
    if (courant['version'] !== version + 1)
      throw new Error(`Migration ${version} : la version doit passer à ${version + 1}.`);
    version = version + 1;
  }
  return courant;
}

/** Relit un snapshot JSON (avec migration de schéma). */
export function deserialiser(
  json: string,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
): Etat {
  const brut: unknown = JSON.parse(json);
  if (typeof brut !== 'object' || brut === null || Array.isArray(brut))
    throw new Error('Snapshot illisible : objet attendu.');
  const etat = migrer(brut as Record<string, unknown>, migrations) as unknown as Etat;
  for (const champ of ['carte', 'marches', 'producteurs', 'expeditions', 'bilan'] as const) {
    if (etat[champ] === undefined) throw new Error(`Snapshot incomplet : « ${champ} » manquant.`);
  }
  return etat;
}

/**
 * Reprise après un arrêt : la simulation repart du dernier tick sauvegardé, sans rattraper le temps
 * perdu. Les ticks manqués sont sautés : l'horloge de jeu est recalée sur l'instant présent, et les
 * expéditions en cours gardent leur progression (elle est comptée en ticks de simulation).
 */
export function reprendre(etat: Etat, maintenantMs: number): Etat {
  etat.origineMs = maintenantMs - etat.tick * MS_PAR_TICK;
  return etat;
}

/** Instant de jeu (ms depuis l'époque Unix) du tick courant. */
export function instantDeJeu(etat: Etat): number {
  return etat.origineMs + etat.tick * MS_PAR_TICK;
}

/** Date et heure de Paris du tick courant. */
export function horlogeDeJeu(etat: Etat): ParisTime {
  return formatParisTime(instantDeJeu(etat));
}
