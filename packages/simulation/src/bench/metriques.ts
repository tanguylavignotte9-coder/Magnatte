import { estVille } from '../init.js';
import { impactCamionMedian, stockCible } from '../marche.js';
import type { Params } from '../params.js';
import { MODES, type Etat, type Mode } from '../types.js';
import {
  CLASSES,
  bilansPhysiques,
  collecterDiagnosticJour,
  creerDiagnostic,
  echantillonnerFlotte,
  type BilanBien,
  type Diagnostic,
  type FailliteNegociant,
  type FailliteProducteur,
} from './diagnostic.js';

/** Seuils de lecture des métriques (outil de mesure, pas des règles de jeu). */
export interface SeuilsMesure {
  /** Satisfaction journalière sous laquelle un jour compte comme famine. */
  satisfactionFamine: number;
  /** Nombre de jours de famine consécutifs qui rend la famine durable. */
  joursFamineDurable: number;
  /** Couverture (stock / cible) sous laquelle un bien est « introuvable ». */
  couvertureIntrouvable: number;
  /** Nombre de jours consécutifs d'introuvabilité jugé anormal. */
  joursIntrouvable: number;
  /**
   * Épaisseur d'un marché : il est « mince » quand son flux de référence ne dépasse pas ce multiple du flux plancher
   * (`economie.stock_cible_min`), c'est-à-dire quand il n'a presque pas d'activité propre.
   */
  epaisseurMarche: number;
  /**
   * Facteur d'accélération des taux de croissance et de déclin des villes pendant la mesure (1 = aucun) : sert à
   * ramener la croissance observée à une croissance annuelle équivalente. Approximation de la seule dynamique de
   * croissance, pas des autres systèmes.
   */
  accelerationCroissance: number;
}

export const SEUILS_MESURE: SeuilsMesure = {
  satisfactionFamine: 0.5,
  joursFamineDurable: 7,
  couvertureIntrouvable: 0.01,
  joursIntrouvable: 3,
  epaisseurMarche: 1,
  accelerationCroissance: 1,
};

export interface Collecteur {
  /** Impact d'un camion plein sur le marché médian, mesuré à la création du monde (marchés à l'équilibre). */
  impactCamionDepart: number;
  /** Entreprises simulées de production et négociants au départ. */
  entreprisesDepart: number;
  /** Entreprises simulées de production au départ, par secteur. */
  departParSecteur: Record<string, number>;
  negociantsDepart: number;
  /** Flotte des négociants à la création du monde, par mode. */
  flotteInitiale: Record<Mode, number>;
  seuils: SeuilsMesure;
  jours: number;
  serieFamine: Int32Array;
  pireFamine: Int32Array;
  serieIntrouvable: Int32Array;
  pireIntrouvable: Int32Array;
  consommateur: Uint8Array;
  joursFamine: number;
  joursConsommateur: number;
  sommeSatisfaction: number;
  prixPrecedent: Float64Array;
  sommeVolatilite: number;
  volatiliteParBien: Float64Array;
  echantillonsVolatilite: number;
  horsBornes: number;
  saturationHaute: number;
  saturationBasse: number;
  echantillonsPrix: number;
  sommeLogPrixRelatif: number;
  /** Instruments de diagnostic (voir `diagnostic.ts`). */
  diag: Diagnostic;
  /** Population moyenne des villes rapportée à l'initiale, une valeur par jour. */
  trajectoirePopulation: number[];
  expeditionsEnVol: number;
  /** Oscillation des prix, échantillonnée à l'heure : dernier prix, dernier sens, inversions, mouvements, amplitude cumulée. */
  prixHoraire: Float64Array;
  sensHoraire: Int8Array;
  inversions: Int32Array;
  mouvements: Int32Array;
  amplitudeCumulee: Float64Array;
  echantillonsHoraires: number;
}

/** Variation horaire (en log) en dessous de laquelle un mouvement de prix est ignoré dans la mesure d'oscillation. */
export const MOUVEMENT_MIN_OSCILLATION = 0.001;

/** À appeler une fois par heure de jeu : oscillation des prix (inversions de sens, amplitude par marché) et état des véhicules. */
export function echantillonnerOscillation(c: Collecteur, etat: Etat): void {
  echantillonnerFlotte(c.diag, etat);
  c.echantillonsHoraires++;
  for (let i = 0; i < etat.marches.length; i++) {
    const prix = etat.marches[i].prix;
    const delta = Math.log(prix / c.prixHoraire[i]);
    c.prixHoraire[i] = prix;
    c.amplitudeCumulee[i] += Math.abs(delta);
    if (Math.abs(delta) < MOUVEMENT_MIN_OSCILLATION) continue;
    const sens = delta > 0 ? 1 : -1;
    if (c.sensHoraire[i] !== 0 && c.sensHoraire[i] !== sens) c.inversions[i]++;
    c.sensHoraire[i] = sens;
    c.mouvements[i]++;
  }
}

/** Entreprises simulées de production actives, par secteur. */
function parSecteur(etat: Etat): Record<string, number> {
  const r: Record<string, number> = {};
  for (const x of etat.societes)
    if (x.genre === 'simule' && x.etat === 'active' && x.secteur !== 'transport')
      r[x.secteur] = (r[x.secteur] ?? 0) + 1;
  return r;
}

export function creerCollecteur(
  etat: Etat,
  p: Params,
  seuils: SeuilsMesure = SEUILS_MESURE,
): Collecteur {
  const g = p.biens.length;
  const n = etat.marches.length;
  const consommateur = new Uint8Array(n);
  etat.marches.forEach((_, i) => {
    consommateur[i] =
      (p.biens[i % g] as { panier: number }).panier > 0 &&
      etat.carte.lieux[Math.floor(i / g)].type.match(/ville|megalopole/)
        ? 1
        : 0;
  });
  const simulees = (secteur: boolean): number =>
    etat.societes.filter((x) => x.genre === 'simule' && (x.secteur === 'transport') === secteur)
      .length;
  return {
    impactCamionDepart: impactCamionMedian(etat, p),
    entreprisesDepart: simulees(false),
    departParSecteur: parSecteur(etat),
    negociantsDepart: simulees(true),
    flotteInitiale: ((): Record<Mode, number> => {
      const f: Record<Mode, number> = { route: 0, mer: 0, air: 0 };
      for (const v of etat.vehicules) f[v.mode]++;
      return f;
    })(),
    seuils,
    jours: 0,
    serieFamine: new Int32Array(n),
    pireFamine: new Int32Array(n),
    serieIntrouvable: new Int32Array(n),
    pireIntrouvable: new Int32Array(n),
    consommateur,
    joursFamine: 0,
    joursConsommateur: 0,
    sommeSatisfaction: 0,
    prixPrecedent: Float64Array.from(etat.marches, (m) => m.prix),
    sommeVolatilite: 0,
    volatiliteParBien: new Float64Array(g),
    echantillonsVolatilite: 0,
    horsBornes: 0,
    saturationHaute: 0,
    saturationBasse: 0,
    echantillonsPrix: 0,
    sommeLogPrixRelatif: 0,
    diag: creerDiagnostic(etat, p, seuils.epaisseurMarche),
    trajectoirePopulation: [],
    expeditionsEnVol: 0,
    prixHoraire: Float64Array.from(etat.marches, (m) => m.prix),
    sensHoraire: new Int8Array(n),
    inversions: new Int32Array(n),
    mouvements: new Int32Array(n),
    amplitudeCumulee: new Float64Array(n),
    echantillonsHoraires: 0,
  };
}

/** À appeler juste après un changement de jour (tick multiple de 1440). */
export function collecterJour(c: Collecteur, etat: Etat, p: Params): void {
  const g = p.biens.length;
  c.jours++;
  const eps = 1e-9;
  etat.marches.forEach((m, i) => {
    const bien = p.biens[i % g];
    if (c.consommateur[i] === 1) {
      c.joursConsommateur++;
      c.sommeSatisfaction += m.satHier;
      if (m.satHier < c.seuils.satisfactionFamine) {
        c.joursFamine++;
        c.serieFamine[i]++;
        c.pireFamine[i] = Math.max(c.pireFamine[i], c.serieFamine[i]);
      } else c.serieFamine[i] = 0;
    }
    if (m.demande > 0.01) {
      if (m.stock / stockCible(m, p) < c.seuils.couvertureIntrouvable) {
        c.serieIntrouvable[i]++;
        c.pireIntrouvable[i] = Math.max(c.pireIntrouvable[i], c.serieIntrouvable[i]);
      } else c.serieIntrouvable[i] = 0;
    }
    const relatif = m.prix / bien.prixBase;
    c.echantillonsPrix++;
    c.sommeLogPrixRelatif += Math.log(relatif);
    if (relatif < p.courbe.prixMin * (1 - eps) || relatif > p.courbe.prixMax * (1 + eps))
      c.horsBornes++;
    if (relatif >= p.courbe.prixMax * 0.98) c.saturationHaute++;
    if (relatif <= p.courbe.prixMin * 1.02) c.saturationBasse++;
    const variation = Math.abs(Math.log(m.prix / c.prixPrecedent[i]));
    c.sommeVolatilite += variation;
    c.volatiliteParBien[i % g] = c.volatiliteParBien[i % g] + variation;
    c.echantillonsVolatilite++;
    c.prixPrecedent[i] = m.prix;
  });
  collecterDiagnosticJour(c.diag, etat, p, c.jours);
  c.expeditionsEnVol += etat.expeditions.length;
  const villes = etat.carte.lieux.filter(estVille);
  c.trajectoirePopulation.push(
    villes.length > 0
      ? villes.reduce(
          (t, l) => t + etat.populations[l.id].habitants / etat.populations[l.id].initiale,
          0,
        ) / villes.length
      : 1,
  );
}

export interface MetriquesGraine {
  graine: number;
  jours: number;
  complete: boolean;
  tempsMs: number;
  famine: {
    couples: number;
    durables: number;
    pireSerie: number;
    partJours: number;
    satisfactionMoyenne: number;
  };
  introuvables: { couples: number; durables: number; pireSerie: number };
  prix: {
    horsBornes: number;
    saturationHaute: number;
    saturationBasse: number;
    relatifGeometrique: number;
    /** Saturation par classe de marché (voir `ClasseMarche`) : parts des jours-marchés au plafond et au plancher. */
    classes: { classe: string; marches: number; haute: number; basse: number }[];
    /** Biens dont les marchés ordinaires collent le plus aux bornes (jours-marchés au plafond ou au plancher). */
    biensCollants: { id: string; haute: number; basse: number }[];
  };
  /**
   * Écart d'arbitrage exploitable : marge nette du coût de transport entre deux marchés reliés, pondérée par le
   * volume échangeable (au moins une cargaison), par bien et par jour ; distribution de la marge pondérée et de la
   * meilleure marge exploitable.
   */
  arbitrage: {
    mediane: number;
    p95: number;
    meilleureMediane: number;
    meilleureP95: number;
    /** Part des jours-biens où au moins une paire est exploitable et positive. */
    partOpportunites: number;
    /** Part des jours-biens sans aucune paire exploitable (rien à échanger). */
    partSansPaire: number;
  };
  volatilite: { moyenne: number; parBien: { id: string; valeur: number }[] };
  /**
   * Oscillation horaire des prix, par marché : taux d'inversions de sens × amplitude moyenne d'une variation
   * horaire (en log). Une marche aléatoire donne environ la moitié de l'amplitude ; un prix qui oscille
   * en dents de scie donne un taux proche de 1.
   */
  oscillation: { moyenne: number; p95: number; pire: { id: string; valeur: number } };
  resteDuMonde: {
    partImports: number;
    partExports: number;
    parBien: { id: string; partImports: number }[];
  };
  transport: {
    expeditions: number;
    refusLiaison: number;
    enVolMoyen: number;
    /** Véhicules réels, échantillon horaire : part chargés en route, à vide en route, à l'arrêt, par mode. */
    vehicules: Record<string, { charge: number; vide: number; arret: number }>;
  };
  /** Bilan physique par bien sur la période, et série du carburant. */
  bilans: BilanBien[];
  carburant: {
    productionJour: number;
    menagesJour: number;
    vehiculesJour: number;
    importeJour: number;
    prixRelatifMedian: number;
    prixRelatifP95: number;
    /** Part des jours où le prix moyen des villes dépasse 4 fois le prix de base. */
    partJoursAuPlafond: number;
  };
  /** Entreprises simulées de production et négociants-transporteurs. */
  entreprises: {
    depart: number;
    fin: number;
    faillites: number;
    creations: number;
    /** Faillites rapportées au nombre d'entreprises ayant existé (départ + créations). */
    partFaillites: number;
    /** Entreprises de production par secteur : au départ et à la fin (la croissance ne doit pas faire disparaître les producteurs). */
    parSecteur: { secteur: string; depart: number; fin: number }[];
  };
  negociants: {
    depart: number;
    fin: number;
    faillites: number;
    creations: number;
    flotte: Record<Mode, number>;
    flotteInitiale: Record<Mode, number>;
    /** Flotte totale des négociants, une dizaine de points, et variation relative sur le dernier tiers de la période. */
    flotteTrajectoire: number[];
    /** Variation relative de la flotte sur les 30 derniers jours (écart entre le plus haut et le plus bas, rapporté à la moyenne). */
    variationFlotte: number;
    /** Changements de sens des variations hebdomadaires de la flotte sur la seconde moitié de la période (vagues d'entrées et de sorties). */
    inversionsFlotte: number;
    /** Rendement journalier médian d'un véhicule (variation du patrimoine par véhicule, lissée), négociants mûrs. */
    rendementVehiculeMedian: number;
    voyages: number;
    ordresBloques: number;
    /** Règle de flotte : véhicules achetés et revendus, fermetures propres. */
    vehiculesAchetes: number;
    vehiculesRevendus: number;
    sorties: number;
    /** Rentabilité médiane en continuité d'exploitation : (trésorerie + prélèvements + véhicules au prix d'achat − capital) / capital. */
    rentabiliteMediane: number;
    /** Même mesure avec les véhicules valorisés à leur prix de revente (liquidation). */
    rentabiliteLiquidation: number;
    /** Faillites rapportées aux négociants ayant existé (départ + fondations). */
    partFaillites: number;
    /** Cycle de vie : naissances et faillites par semaine, âge et taille à la faillite, causes. */
    cycle: {
      naissancesSemaine: number[];
      faillitesSemaine: number[];
      ageMedianFaillite: number;
      tailleMedianeFaillite: number;
      corrFondationsFaillites: number;
      causes: Record<string, number>;
      registre: FailliteNegociant[];
    };
    /** Entonnoir des décisions de véhicules à vide sans affaire : raison la plus avancée. */
    entonnoir: Record<string, number>;
    /** Kilomètres décidés : à vide (repositionnement) et chargés. */
    kmVide: number;
    kmCharge: number;
    /** Marge brute attendue à la décision contre marge brute réalisée aux ventes. */
    margeAttendue: number;
    margeRealisee: number;
    /** Causes de faillite : flux cumulés de l'ensemble des négociants (voir `Compteurs`). */
    diagnostic: {
      ventes: number;
      ventesAPerte: number;
      pertesVentes: number;
      gainsVentes: number;
      carburant: number;
      entretien: number;
      cargaisonsPerdues: number;
      decisions: number;
      sansAffaire: number;
      reevaluations: number;
    };
  };
  impactCamion: number;
  /** Population des villes : croissance annuelle équivalente (voir `SeuilsMesure.accelerationCroissance`), bornes atteintes. */
  population: {
    actif: boolean;
    villes: number;
    /** Croissance annuelle équivalente : moyenne, plus forte hausse et plus forte baisse. */
    croissanceMoyenne: number;
    croissanceMax: { id: string; valeur: number };
    croissanceMin: { id: string; valeur: number };
    auPlafond: number;
    auPlancher: number;
    horsBornes: number;
    /** Population moyenne rapportée à l'initiale, une dizaine de points. */
    trajectoire: number[];
    /** Entreprises fondées parce que la demande n'était pas couverte. */
    fondations: number;
    /** Entreprises simulées de production à la fin, rapportées au départ. */
    rapportEntreprises: number;
    /** Variation de la population moyenne des villes sur les 30 derniers jours (écart entre le plus haut et le plus bas, rapporté à la moyenne). */
    variation30: number;
  };
  /** Producteurs : cycle de vie, marge et utilisation par bien, fenêtres des 30 derniers jours (prompt 10). */
  producteurs: {
    registre: FailliteProducteur[];
    naissancesSemaine: number[];
    faillitesSemaine: number[];
    ageMedianFaillite: number;
    margeMedianeFaillite10j: number;
    /** Par bien : marge théorique moyenne et utilisation moyenne sur toute la période, puis sur les 30 derniers jours ; importations (part de la consommation) sur les 30 derniers jours. */
    parBien: {
      id: string;
      marge: number;
      margeFin: number;
      utilisation: number;
      utilisationFin: number;
      importFin: number;
      importTotal: number;
      /** Part importée de la consommation, par semaine (renseignée pour les biens importés à plus de 2 % au total). */
      importSemaines: number[];
    }[];
    /** Médiane, sur les biens, de la marge moyenne des 30 derniers jours. */
    margeMedianeFin: number;
    /** Plus forte part d'importations (30 derniers jours) parmi les biens consommés. */
    importMaxFin: { id: string; valeur: number };
    /** Entreprises de production actives, une dizaine de points. */
    entreprisesTrajectoire: number[];
  };
  /** Flotte : temps des véhicules par mode (chargé, à vide, attente utile, inactif), taille sur les 30 derniers jours. */
  flotteDetail: {
    temps: Record<string, { charge: number; vide: number; attente: number; inactif: number }>;
    variation30: number;
    min30: number;
    max30: number;
  };
  /** Par masse terrestre : prix du carburant (médian, 95e centile) et importations du reste du monde sur les 30 derniers jours. */
  masses: {
    masse: number;
    carburantMedian: number;
    carburantP95: number;
    importMax: { id: string; valeur: number };
    importParBien: { id: string; valeur: number }[];
  }[];
  /** Marchés qui ont le plus importé du reste du monde sur la période (suivi des importations). */
  importateurs: {
    lieu: string;
    type: string;
    masse: number;
    bien: string;
    volume: number;
    prixRelatif: number;
    producteursSurMasse: number;
  }[];
  production: {
    capaciteRelativeMoyenne: number;
    auPlafond: number;
    auPlancher: number;
    producteurs: number;
    /** Causes apparentes des faillites de producteurs (intrants rares, intrants chers, produit bradé, autre). */
    causesFaillite: Record<string, number>;
    /** Fondations de producteurs par couple (lieu, bien) : plus grand nombre de fondations sur un même couple. */
    fondationsParCoupleMax: number;
  };
}

function centile(valeurs: number[], q: number): number {
  if (valeurs.length === 0) return 0;
  const tri = [...valeurs].sort((a, b) => a - b);
  return tri[Math.min(tri.length - 1, Math.floor(q * tri.length))];
}

function mediane(valeurs: number[]): number {
  if (valeurs.length === 0) return 0;
  const tri = [...valeurs].sort((a, b) => a - b);
  return tri[Math.floor(tri.length / 2)];
}

/** Entreprises de production et négociants : effectifs, faillites, créations, flottes, rentabilité médiane. */
function statsEntreprises(
  c: Collecteur,
  etat: Etat,
  p: Params,
): Pick<MetriquesGraine, 'entreprises' | 'negociants'> {
  const actives = (transport: boolean): Etat['societes'] =>
    etat.societes.filter(
      (x) =>
        x.genre === 'simule' && x.etat === 'active' && (x.secteur === 'transport') === transport,
    );
  const negociants = actives(true);
  const flotte: Record<Mode, number> = { route: 0, mer: 0, air: 0 };
  for (const v of etat.vehicules) {
    if (negociants.some((x) => x.id === v.societe)) flotte[v.mode]++;
  }
  // Deux valorisations des véhicules : en continuité d'exploitation (au prix d'achat, comme la règle de flotte des
  // négociants) et en liquidation (au prix de revente). La seconde pénalise mécaniquement une flotte qui grandit :
  // chaque véhicule acheté perd aussitôt la décote de revente (décision 036).
  const rentabilite = (liquidation: boolean): number[] =>
    negociants
      .filter((x) => x.capital > 0)
      .map((x) => {
        const valeur = etat.vehicules
          .filter((v) => v.societe === x.id)
          .reduce(
            (t, v) =>
              t + p.vehicule[v.mode].prixAchat * (liquidation ? p.vehicule[v.mode].revente : 1),
            0,
          );
        return (x.tresorerie + x.prelevements + valeur - x.capital) / x.capital;
      });
  const rentabilites = rentabilite(false);
  const rentabilitesLiquidation = rentabilite(true);
  const k = etat.compteurs;
  const existees = c.entreprisesDepart + k.creationsEntreprises;
  return {
    entreprises: {
      depart: c.entreprisesDepart,
      fin: actives(false).length,
      faillites: k.faillitesEntreprises,
      creations: k.creationsEntreprises,
      partFaillites: existees > 0 ? k.faillitesEntreprises / existees : 0,
      parSecteur: Object.keys({ ...c.departParSecteur, ...parSecteur(etat) })
        .sort()
        .map((secteur) => ({
          secteur,
          depart: c.departParSecteur[secteur] ?? 0,
          fin: parSecteur(etat)[secteur] ?? 0,
        })),
    },
    negociants: {
      depart: c.negociantsDepart,
      fin: negociants.length,
      faillites: k.faillitesNegociants,
      creations: k.creationsNegociants,
      flotte,
      flotteInitiale: c.flotteInitiale,
      flotteTrajectoire: c.diag.flotte.filter(
        (_, i, a) =>
          i % Math.max(1, Math.floor(a.length / 10)) === Math.max(1, Math.floor(a.length / 10)) - 1,
      ),
      variationFlotte: variationFenetre(c.diag.flotte).variation,
      inversionsFlotte: inversionsFlotte(c.diag.flotte),
      rendementVehiculeMedian: mediane(
        negociants
          .filter((x) => etat.tick - x.creeTick >= p.negociants.maturite)
          .map((x) => x.rendement),
      ),
      voyages: k.voyagesNegociants,
      vehiculesAchetes: k.vehiculesAchetesNegociants,
      vehiculesRevendus: k.vehiculesRevendusNegociants,
      sorties: k.sortiesNegociants,
      ordresBloques: k.ordresBloquesNegociants,
      rentabiliteMediane: mediane(rentabilites),
      rentabiliteLiquidation: mediane(rentabilitesLiquidation),
      partFaillites:
        c.negociantsDepart + k.creationsNegociants > 0
          ? k.faillitesNegociants / (c.negociantsDepart + k.creationsNegociants)
          : 0,
      cycle: cycleNegociants(c.diag),
      entonnoir: {
        'aucun chemin': k.negoRaisonChemin,
        'carburant indisponible': k.negoRaisonCarburant,
        'stock d’origine sous la réserve': k.negoRaisonReserve,
        'aucun déficit à servir': k.negoRaisonDeficit,
        'quantité trop faible': k.negoRaisonQuantite,
        'fonds insuffisants': k.negoRaisonFonds,
        'plafond d’engagement': k.negoRaisonPlafond,
        'aucun écart net positif': k.negoRaisonMarge,
      },
      kmVide: k.negoKmVide,
      kmCharge: k.negoKmCharge,
      margeAttendue: k.negoMargeAttendue,
      margeRealisee: k.negoGainsVentes - k.negoPertesVentes,
      diagnostic: {
        ventes: k.negoVentes,
        ventesAPerte: k.negoVentesAPerte,
        pertesVentes: k.negoPertesVentes,
        gainsVentes: k.negoGainsVentes,
        carburant: k.negoCarburant,
        entretien: k.negoEntretien,
        cargaisonsPerdues: k.negoCargaisonsPerdues,
        decisions: k.negoDecisions,
        sansAffaire: k.negoSansAffaire,
        reevaluations: k.negoReevaluations,
      },
    },
  };
}

/** Changements de sens (hausse puis baisse, ou l'inverse) des variations hebdomadaires de la flotte, seconde moitié de la période. */
function inversionsFlotte(flotte: number[]): number {
  const semaines = flotte.filter((_, i) => i % 7 === 6);
  const moitie = semaines.slice(Math.floor(semaines.length / 2));
  let inversions = 0;
  let precedent = 0;
  for (let i = 1; i < moitie.length; i++) {
    const delta = moitie[i] - moitie[i - 1];
    const sens = Math.abs(delta) < 0.005 * moitie[i - 1] ? 0 : Math.sign(delta);
    if (sens === 0) continue;
    if (precedent !== 0 && sens !== precedent) inversions++;
    precedent = sens;
  }
  return inversions;
}

/** Cycle de vie des négociants : séries hebdomadaires, âge et taille médians à la faillite, corrélation fondations-faillites. */
function cycleNegociants(d: Diagnostic): MetriquesGraine['negociants']['cycle'] {
  const parSemaine = (serie: number[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < serie.length; i += 7)
      out.push(serie.slice(i, i + 7).reduce((a, b) => a + b, 0));
    return out;
  };
  const nes = parSemaine(d.cycle.naissances);
  const morts = parSemaine(d.cycle.faillites);
  const causes: Record<string, number> = {};
  for (const r of d.cycle.registre) causes[r.cause] = (causes[r.cause] ?? 0) + 1;
  return {
    naissancesSemaine: nes,
    faillitesSemaine: morts,
    ageMedianFaillite: mediane(d.cycle.registre.map((r) => r.ageJours)),
    tailleMedianeFaillite: mediane(d.cycle.registre.map((r) => r.vehicules)),
    corrFondationsFaillites: correlation(nes, morts),
    causes,
    registre: d.cycle.registre,
  };
}

function correlation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  const ma = a.slice(0, n).reduce((x, y) => x + y, 0) / n;
  const mb = b.slice(0, n).reduce((x, y) => x + y, 0) / n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}

/** Flux moyens du carburant par jour (production, ménages, véhicules, importations) et prix relatif. */
function statsCarburant(d: Diagnostic, jours: number, p: Params): MetriquesGraine['carburant'] {
  const moyenne = (cle: 'production' | 'menages' | 'vehicules' | 'importe'): number =>
    d.carburantJour.reduce((t, x) => t + x[cle], 0) / Math.max(1, jours);
  return {
    productionJour: moyenne('production'),
    menagesJour: moyenne('menages'),
    vehiculesJour: moyenne('vehicules'),
    importeJour: moyenne('importe'),
    prixRelatifMedian: mediane(d.prixCarburant),
    prixRelatifP95: centile(d.prixCarburant, 0.95),
    partJoursAuPlafond:
      d.prixCarburant.length > 0
        ? d.prixCarburant.filter((x) => x >= 0.8 * p.courbe.prixMax).length / d.prixCarburant.length
        : 0,
  };
}

/** Mesures par masse terrestre : carburant et importations sur les 30 derniers jours (chaque bien, chaque masse). */
export function statsMasses(d: Diagnostic, p: Params): MetriquesGraine['masses'] {
  return [0, 1].map((masse) => {
    const imp = d.masses.importJour.slice(-FENETRE);
    const con = d.masses.consoJour.slice(-FENETRE);
    const importParBien = p.biens.map((bien, b) => {
      const i = imp.reduce((t, j) => t + j[masse][b], 0);
      const c = con.reduce((t, j) => t + j[masse][b], 0);
      return { id: bien.id, valeur: c > 0 ? i / c : 0 };
    });
    const prix = d.masses.prixCarburant[masse];
    return {
      masse,
      carburantMedian: mediane(prix),
      carburantP95: centile(prix, 0.95),
      importMax: importParBien.reduce((m, x) => (x.valeur > m.valeur ? x : m), {
        id: '-',
        valeur: 0,
      }),
      importParBien,
    };
  });
}

function statsPopulation(c: Collecteur, etat: Etat, p: Params): MetriquesGraine['population'] {
  const villes = etat.carte.lieux.filter(estVille);
  const jours = Math.max(1, c.jours);
  const exposant = 365 / (jours * Math.max(1, c.seuils.accelerationCroissance));
  const croissances = villes.map((l) => {
    const pop = etat.populations[l.id];
    return {
      id: l.nom,
      valeur: Math.pow(pop.habitants / pop.initiale, exposant) - 1,
      lieu: l,
      pop,
    };
  });
  const parValeur = [...croissances].sort((a, b) => a.valeur - b.valeur);
  const eps = 1e-9;
  const bornes = (x: (typeof croissances)[number]): { plafond: number; plancher: number } => {
    const type = x.lieu.type as 'ville' | 'grande_ville' | 'megalopole';
    return {
      plafond: x.pop.initiale * p.croissance.plafond[type],
      plancher: x.pop.initiale * p.croissance.plancher[type],
    };
  };
  const pas = Math.max(1, Math.floor(c.trajectoirePopulation.length / 10));
  const sansId = (x: { id: string; valeur: number } | undefined): { id: string; valeur: number } =>
    x === undefined ? { id: '-', valeur: 0 } : { id: x.id, valeur: x.valeur };
  return {
    actif: p.croissance.active,
    villes: villes.length,
    croissanceMoyenne:
      croissances.length > 0
        ? croissances.reduce((t, x) => t + x.valeur, 0) / croissances.length
        : 0,
    croissanceMax: sansId(parValeur[parValeur.length - 1]),
    croissanceMin: sansId(parValeur[0]),
    auPlafond: croissances.filter((x) => x.pop.habitants >= bornes(x).plafond * 0.99).length,
    auPlancher: croissances.filter((x) => x.pop.habitants <= bornes(x).plancher * 1.01).length,
    horsBornes: croissances.filter(
      (x) =>
        x.pop.habitants > bornes(x).plafond * (1 + eps) ||
        x.pop.habitants < bornes(x).plancher * (1 - eps),
    ).length,
    trajectoire: c.trajectoirePopulation.filter((_, i) => i % pas === pas - 1),
    fondations: etat.compteurs.creationsEntreprises,
    variation30: variationFenetre(c.trajectoirePopulation).variation,
    rapportEntreprises:
      c.entreprisesDepart > 0
        ? etat.societes.filter(
            (x) => x.genre === 'simule' && x.etat === 'active' && x.secteur !== 'transport',
          ).length / c.entreprisesDepart
        : 1,
  };
}

function oscillation(c: Collecteur, etat: Etat, p: Params): MetriquesGraine['oscillation'] {
  const g = p.biens.length;
  const scores = etat.marches.map((_, i) => {
    const taux = c.mouvements[i] > 1 ? c.inversions[i] / (c.mouvements[i] - 1) : 0;
    return taux * (c.amplitudeCumulee[i] / Math.max(1, c.echantillonsHoraires));
  });
  const pire = scores.reduce((m, x, i) => (x > scores[m] ? i : m), 0);
  return {
    moyenne: scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0,
    p95: centile(scores, 0.95),
    pire: {
      id: `${etat.carte.lieux[Math.floor(pire / g)]?.nom ?? '?'} / ${p.biens[pire % g]?.id ?? '?'}`,
      valeur: scores[pire] ?? 0,
    },
  };
}

const FENETRE = 30;
const moyenneTab = (t: number[]): number =>
  t.length > 0 ? t.reduce((a, b) => a + b, 0) / t.length : 0;

/** Variation relative (max − min) / moyenne de la flotte sur les 30 derniers jours. */
export function variationFenetre(serie: number[]): { variation: number; min: number; max: number } {
  const w = serie.slice(-FENETRE);
  if (w.length === 0) return { variation: 0, min: 0, max: 0 };
  const min = Math.min(...w);
  const max = Math.max(...w);
  const m = moyenneTab(w);
  return { variation: m > 0 ? (max - min) / m : 0, min, max };
}

function statsProducteurs(d: Diagnostic, p: Params): MetriquesGraine['producteurs'] {
  const sp = d.producteurs;
  const colonne = (lignes: number[][], b: number, fin: boolean): number[] =>
    (fin ? lignes.slice(-FENETRE) : lignes).map((l) => l[b]);
  const parBien = p.biens.map((bien, b) => {
    const impF = sp.importJour.slice(-FENETRE).reduce((t, l) => t + l[b], 0);
    const consoF = sp.consoJour.slice(-FENETRE).reduce((t, l) => t + l[b], 0);
    const impT = sp.importJour.reduce((t, l) => t + l[b], 0);
    const consoT = sp.consoJour.reduce((t, l) => t + l[b], 0);
    return {
      id: bien.id,
      marge: moyenneTab(colonne(sp.margeJour, b, false)),
      margeFin: moyenneTab(colonne(sp.margeJour, b, true)),
      utilisation: moyenneTab(colonne(sp.utilisationJour, b, false)),
      utilisationFin: moyenneTab(colonne(sp.utilisationJour, b, true)),
      importFin: consoF > 0 ? impF / consoF : 0,
      importTotal: consoT > 0 ? impT / consoT : 0,
      importSemaines:
        consoT > 0 && impT / consoT > 0.02
          ? Array.from({ length: Math.ceil(sp.importJour.length / 7) }, (_, w) => {
              const i = sp.importJour.slice(w * 7, w * 7 + 7).reduce((t, l) => t + l[b], 0);
              const c = sp.consoJour.slice(w * 7, w * 7 + 7).reduce((t, l) => t + l[b], 0);
              return c > 0 ? i / c : 0;
            })
          : [],
    };
  });
  const parSemaine = (serie: number[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < serie.length; i += 7)
      out.push(serie.slice(i, i + 7).reduce((a, b) => a + b, 0));
    return out;
  };
  const pire = parBien.reduce(
    (m, x) => (x.importFin > m.importFin ? x : m),
    parBien[0] ?? { id: '-', importFin: 0 },
  );
  const pas = Math.max(1, Math.floor(sp.entreprisesJour.length / 10));
  return {
    registre: sp.registre,
    naissancesSemaine: parSemaine(sp.naissances),
    faillitesSemaine: parSemaine(sp.faillites),
    ageMedianFaillite: mediane(sp.registre.map((r) => r.ageJours)),
    margeMedianeFaillite10j: mediane(sp.registre.map((r) => r.margeMoyenne10j)),
    parBien,
    margeMedianeFin: mediane(parBien.filter((x) => x.utilisation > 0).map((x) => x.margeFin)),
    importMaxFin: { id: pire.id, valeur: pire.importFin },
    entreprisesTrajectoire: sp.entreprisesJour.filter((_, i) => i % pas === pas - 1),
  };
}

export function calculerMetriques(
  c: Collecteur,
  etat: Etat,
  p: Params,
  graine: number,
  tempsMs: number,
  complete: boolean,
): MetriquesGraine {
  const consommateurs = [...c.consommateur].reduce<number>((s, x) => s + x, 0);
  const jours = Math.max(1, c.jours);
  const bilan = etat.bilan;
  const somme = (t: number[]): number => t.reduce((a, b) => a + b, 0);
  const consomme = somme(bilan.consommeMenages) + somme(bilan.consommeIntrants);
  const dg = c.diag;
  const prodRel = etat.producteurs.map((f) => f.capacite / f.capaciteInitiale);
  return {
    graine,
    jours: c.jours,
    complete,
    tempsMs,
    famine: {
      couples: consommateurs,
      durables: [...c.pireFamine].filter((x) => x >= c.seuils.joursFamineDurable).length,
      pireSerie: Math.max(0, ...c.pireFamine),
      partJours: c.joursConsommateur > 0 ? c.joursFamine / c.joursConsommateur : 0,
      satisfactionMoyenne: c.joursConsommateur > 0 ? c.sommeSatisfaction / c.joursConsommateur : 1,
    },
    introuvables: {
      couples: etat.marches.length,
      durables: [...c.pireIntrouvable].filter((x) => x >= c.seuils.joursIntrouvable).length,
      pireSerie: Math.max(0, ...c.pireIntrouvable),
    },
    prix: {
      horsBornes: c.horsBornes,
      saturationHaute: c.echantillonsPrix > 0 ? c.saturationHaute / c.echantillonsPrix : 0,
      saturationBasse: c.echantillonsPrix > 0 ? c.saturationBasse / c.echantillonsPrix : 0,
      relatifGeometrique:
        c.echantillonsPrix > 0 ? Math.exp(c.sommeLogPrixRelatif / c.echantillonsPrix) : 1,
      biensCollants: p.biens
        .map((b, i) => ({
          id: b.id,
          haute: dg.saturationParBien.haute[i],
          basse: dg.saturationParBien.basse[i],
        }))
        .sort((a, b) => b.haute + b.basse - (a.haute + a.basse))
        .slice(0, 6),
      classes: CLASSES.map((classe, k) => ({
        classe,
        marches: [...dg.classes].filter((x) => x === k).length,
        haute: dg.saturation.total[k] > 0 ? dg.saturation.haute[k] / dg.saturation.total[k] : 0,
        basse: dg.saturation.total[k] > 0 ? dg.saturation.basse[k] / dg.saturation.total[k] : 0,
      })),
    },
    arbitrage: {
      mediane: centile(dg.ecartPondere, 0.5),
      p95: centile(dg.ecartPondere, 0.95),
      meilleureMediane: centile(dg.ecartMeilleur, 0.5),
      meilleureP95: centile(dg.ecartMeilleur, 0.95),
      partOpportunites:
        dg.joursBiens > 0 ? dg.ecartPondere.filter((x) => x > 0).length / dg.joursBiens : 0,
      partSansPaire: dg.joursBiens > 0 ? dg.joursSansPaire / dg.joursBiens : 0,
    },
    volatilite: {
      moyenne: c.echantillonsVolatilite > 0 ? c.sommeVolatilite / c.echantillonsVolatilite : 0,
      parBien: p.biens
        .map((b, i) => ({
          id: b.id,
          valeur: c.volatiliteParBien[i] / (jours * etat.carte.lieux.length),
        }))
        .sort((a, b) => b.valeur - a.valeur),
    },
    oscillation: oscillation(c, etat, p),
    resteDuMonde: {
      partImports: consomme > 0 ? somme(bilan.importe) / consomme : 0,
      partExports: somme(bilan.produit) > 0 ? somme(bilan.exporte) / somme(bilan.produit) : 0,
      parBien: p.biens
        .map((b, i) => ({
          id: b.id,
          partImports:
            bilan.consommeMenages[i] + bilan.consommeIntrants[i] > 0
              ? bilan.importe[i] / (bilan.consommeMenages[i] + bilan.consommeIntrants[i])
              : 0,
        }))
        .sort((a, b) => b.partImports - a.partImports),
    },
    transport: {
      expeditions: etat.compteurs.expeditionsCreees,
      refusLiaison: etat.compteurs.refusLiaison,
      enVolMoyen: c.expeditionsEnVol / jours,
      vehicules: Object.fromEntries(
        MODES.map((m) => {
          const total = Math.max(1, dg.echantillonsUtilisation[m]);
          return [
            m,
            {
              charge: dg.utilisation[m].charge / total,
              vide: dg.utilisation[m].vide / total,
              arret: dg.utilisation[m].arret / total,
            },
          ];
        }),
      ),
    },
    bilans: bilansPhysiques(etat, p),
    carburant: statsCarburant(dg, jours, p),
    masses: statsMasses(dg, p),
    ...statsEntreprises(c, etat, p),
    producteurs: statsProducteurs(dg, p),
    flotteDetail: {
      temps: Object.fromEntries(
        MODES.map((m) => {
          const total = Math.max(1, dg.echantillonsUtilisation[m]);
          const u = dg.utilisation[m];
          return [
            m,
            {
              charge: u.charge / total,
              vide: u.vide / total,
              attente: u.attente / total,
              inactif: u.inactif / total,
            },
          ];
        }),
      ),
      ...(() => {
        const v = variationFenetre(dg.flotte);
        return { variation30: v.variation, min30: v.min, max30: v.max };
      })(),
    },
    importateurs: etat.marches
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => m.cumImport > 0)
      .sort((a, b) => b.m.cumImport - a.m.cumImport)
      .slice(0, 6)
      .map(({ m, i }) => {
        const lieu = etat.carte.lieux[Math.floor(i / p.biens.length)];
        const bien = i % p.biens.length;
        return {
          lieu: lieu.nom,
          type: lieu.type,
          masse: lieu.masse,
          bien: p.biens[bien].id,
          volume: m.cumImport,
          prixRelatif: m.prix / p.biens[bien].prixBase,
          producteursSurMasse: etat.producteurs.filter(
            (f) => f.bien === bien && etat.carte.lieux[f.lieu].masse === lieu.masse,
          ).length,
        };
      }),
    impactCamion: c.impactCamionDepart,
    population: statsPopulation(c, etat, p),
    production: {
      capaciteRelativeMoyenne: prodRel.length > 0 ? somme(prodRel) / prodRel.length : 1,
      auPlafond: prodRel.filter((x) => x >= p.capaciteMax * 0.99).length,
      auPlancher: prodRel.filter((x) => x <= p.capaciteMin * 1.01).length,
      producteurs: prodRel.length,
      causesFaillite: {
        'intrants rares': etat.compteurs.faillProdIntrantsRares,
        'intrants chers': etat.compteurs.faillProdIntrantsChers,
        'produit bradé': etat.compteurs.faillProdProduitBas,
        autre: etat.compteurs.faillProdAutre,
      },
      fondationsParCoupleMax: Math.max(0, ...dg.fondationsParCouple.values()),
    },
  };
}
