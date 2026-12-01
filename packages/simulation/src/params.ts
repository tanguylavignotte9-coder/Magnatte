import {
  BIENS,
  INDEX_BIENS,
  VARIABLE_DEFINITIONS,
  couverturePourPrix,
  createRegistry,
  type VariableValues,
} from '@magnatte/shared';
import type { Mode } from './types.js';
import type { CourbePrix, TypeLieu } from '@magnatte/shared';

export interface ParamsVehicule {
  locationJour: number;
  prixAchat: number;
  entretienJour: number;
  revente: number;
}

export interface ParamsBien {
  id: string;
  niveau: 1 | 2 | 3;
  prixBase: number;
  elasticite: number;
  /** Unités par jour pour 1 000 habitants. */
  panier: number;
  volume: number;
  rendement: number;
  intrants: { bien: number; qte: number }[];
  /** Part du prix de base dépensée en main-d'œuvre. */
  partSalaire: number;
}

/** Variables compilées pour le moteur : lues une fois, accès rapide. Les pourcentages sont des fractions. */
export interface Params {
  joursCouverture: number;
  courbe: CourbePrix;
  seuilImport: number;
  debitImport: number;
  seuilExport: number;
  debitExport: number;
  volatiliteDemande: number;
  stockCibleMin: number;
  poidsOffre: number;
  habitants: { megalopole: number; grande_ville: number; ville: number };
  /** Croissance des villes : coupe-circuit, taux journaliers maximaux (fractions), seuil neutre, sensibilité, lissage (jours), plafonds et planchers en multiples de la population initiale. */
  croissance: {
    active: boolean;
    tauxMax: number;
    declinMax: number;
    seuil: number;
    sensibilite: number;
    lissage: number;
    plafond: { megalopole: number; grande_ville: number; ville: number };
    plancher: { megalopole: number; grande_ville: number; ville: number };
  };
  margeCapacite: number;
  seuilInvestissement: number;
  seuilDesinvestissement: number;
  tauxInvestissement: number;
  tauxDesinvestissement: number;
  capaciteMax: number;
  capaciteMin: number;
  stockMax: number;
  /** Cadence à la marge : marge d'arrêt et marge de pleine production (parts du prix de vente), charges fixes par jour (part du coût de pleine capacité). */
  margeArret: number;
  margePleine: number;
  chargesFixes: number;
  lissageMarge: number;
  /** Période de décision d'un site de production simulé (ticks). */
  periodeDecisionProducteur: number;
  vitesse: Record<Mode, number>;
  capacite: Record<Mode, number>;
  coutKm: Record<Mode, number>;
  flotte: { mer: number; air: number };
  capaciteLiaison: Record<Mode, number>;
  fraisFixes: number;
  delaiTransbordement: number;
  valeurTemps: number;
  margeMin: number;
  partComblee: number;
  reserveOrigine: number;
  lotMin: number;
  /** Véhicules des joueurs par mode : location et entretien par jour de jeu, prix d'achat, revente (fraction du prix). */
  vehicule: Record<Mode, ParamsVehicule>;
  /** Carburant consommé par kilomètre, par mode. */
  consoCarburant: Record<Mode, number>;
  /** Indice du bien carburant. */
  carburant: number;
  /** Part du temps qu'un véhicule passe en route (dimensionnement de la flotte initiale et du carburant attendu). */
  utilisationAttendue: number;
  /** Volume chargeable par jour dans un port (mer) ou un aéroport (air) ; sans objet pour la route. */
  chargementJour: Record<Mode, number>;
  /** Chocs d'offre régionaux : chance par jour, amplitude (fraction), durée (ticks). */
  chocs: { frequence: number; intensite: number; duree: number };
  /** Nombre maximal d'ordres dans la liste d'un véhicule. */
  ordresMax: number;
  capitalDepart: number;
  societe: { creationCout: number; fraisJour: number; faillite: number; capitalFaillite: number };
  entrepot: { loyerJour: number; capacite: number; joursImpayes: number };
  batiment: {
    cout: Record<1 | 2 | 3, number>;
    volumeJour: Record<1 | 2 | 3, number>;
    facteurSalaire: Record<TypeLieu | 'site', number>;
    stockEntreeJours: number;
    stockSortieJours: number;
    revente: number;
  };
  /** Entreprises simulées : capital, prélèvement, faillite et fondation de remplaçantes. */
  entreprises: {
    capitalJours: number;
    reserveJours: number;
    partPrelevement: number;
    faillite: number;
    memoireFaillite: number;
    grandesPart: number;
    sitesMax: number;
    proprietaireExistant: number;
    creationPlafond: number;
    creationMaxJour: number;
    creationTaille: number;
    /** Tension du monde (demande / capacité décidée) qui déclenche une fondation, jours consécutifs requis, jours de montée en charge. */
    entreeTension: number;
    entreePrix: number;
    entreeDuree: number;
    monteeJours: number;
    tailleMoyenne: number;
    tailleGrande: number;
    tailleTresGrande: number;
  };
  /** Négociants-transporteurs (entreprises de transport simulées). */
  negociants: {
    nombre: number;
    asymetrie: number;
    fondsVehicule: number;
    periodeDecision: number;
    creationProbabilite: number;
    creationMaxJour: number;
    creationTaille: number;
    /** Part du retour chargé dans la valeur d'un trajet. */
    poidsRetour: number;
    /** Inactivité lissée de la flotte (part des camions sans affaire) sous laquelle on achète, au-dessus de laquelle on revend (bande morte entre les deux). */
    inactiviteEntree: number;
    inactiviteSortie: number;
    /** Part maximale de la flotte achetée ou revendue par jour. */
    croissanceJour: number;
    /** Âge (ticks) avant les achats et reventes de véhicules ; durée (jours) de lissage du rendement. */
    maturite: number;
    lissage: number;
    partCargaison: number;
    amortissementJour: number;
    rayonReevaluation: number;
    faillite: number;
  };
  historiqueMax: number;
  monde: {
    nbGrandesVilles: number;
    nbVilles: number;
    nbSites: number;
    nbPorts: number;
    nbAeroports: number;
    echelleKm: number;
    liaisonsSupplementaires: number;
  };
  biens: ParamsBien[];
}

/** Compile les valeurs du registre en paramètres du moteur. Lève une erreur si une variable manque. */
export function compilerParams(valeurs: Readonly<VariableValues>): Params {
  const n = (id: string): number => {
    const valeur = valeurs[id];
    if (typeof valeur !== 'number') throw new Error(`Variable numérique absente : ${id}`);
    return valeur;
  };
  const pct = (id: string): number => n(id) / 100;
  const parMode = (prefixe: string): Record<Mode, number> => ({
    route: n(`${prefixe}_route`),
    mer: n(`${prefixe}_mer`),
    air: n(`${prefixe}_air`),
  });
  const vehicule = (cle: string): ParamsVehicule => ({
    locationJour: n(`transport.${cle}_location_jour`),
    prixAchat: n(`transport.${cle}_prix_achat`),
    entretienJour: n(`transport.${cle}_entretien_jour`),
    revente: pct(`transport.${cle}_revente`),
  });
  const niveauSalaire = (niveau: 1 | 2 | 3): number => pct(`production.salaire_niveau${niveau}`);

  const courbe: CourbePrix = {
    sensibilite: n('economie.sensibilite_prix'),
    sensibiliteLoin: n('economie.sensibilite_loin'),
    zone: n('economie.zone_douce'),
    prixMin: n('economie.prix_min'),
    prixMax: n('economie.prix_max'),
  };

  return {
    joursCouverture: n('economie.jours_couverture'),
    courbe,
    seuilImport: couverturePourPrix(n('economie.prix_import'), courbe),
    debitImport: n('economie.debit_import'),
    seuilExport: couverturePourPrix(n('economie.prix_export'), courbe),
    debitExport: n('economie.debit_export'),
    volatiliteDemande: pct('economie.volatilite_demande'),
    stockCibleMin: n('economie.stock_cible_min'),
    poidsOffre: pct('economie.poids_offre'),
    croissance: {
      active: n('population.croissance_active') >= 1,
      tauxMax: pct('population.taux_croissance_max'),
      declinMax: pct('population.taux_declin_max'),
      seuil: pct('population.seuil_satisfaction'),
      sensibilite: n('population.sensibilite_croissance'),
      lissage: n('population.lissage_jours'),
      plafond: {
        megalopole: n('population.plafond_megalopole'),
        grande_ville: n('population.plafond_grande_ville'),
        ville: n('population.plafond_ville'),
      },
      plancher: {
        megalopole: n('population.plancher_megalopole'),
        grande_ville: n('population.plancher_grande_ville'),
        ville: n('population.plancher_ville'),
      },
    },
    habitants: {
      megalopole: n('population.habitants_megalopole'),
      grande_ville: n('population.habitants_grande_ville'),
      ville: n('population.habitants_ville'),
    },
    margeCapacite: n('production.marge_capacite'),
    seuilInvestissement: pct('production.seuil_investissement'),
    seuilDesinvestissement: pct('production.seuil_desinvestissement'),
    tauxInvestissement: pct('production.taux_investissement'),
    tauxDesinvestissement: pct('production.taux_desinvestissement'),
    capaciteMax: n('production.capacite_max'),
    capaciteMin: n('production.capacite_min'),
    stockMax: n('production.stock_max'),
    margeArret: pct('production.marge_arret'),
    margePleine: pct('production.marge_pleine'),
    chargesFixes: pct('production.charges_fixes'),
    lissageMarge: pct('production.lissage_marge'),
    periodeDecisionProducteur: Math.max(1, Math.round(n('production.periode_decision'))),
    vitesse: parMode('transport.vitesse'),
    capacite: parMode('transport.capacite'),
    coutKm: parMode('transport.cout_km'),
    flotte: { mer: n('transport.flotte_mer'), air: n('transport.flotte_air') },
    capaciteLiaison: parMode('transport.capacite_liaison'),
    fraisFixes: n('transport.frais_fixes'),
    delaiTransbordement: n('transport.delai_transbordement'),
    valeurTemps: pct('transport.valeur_temps'),
    margeMin: pct('transport.marge_min'),
    partComblee: pct('transport.part_comblee'),
    reserveOrigine: n('transport.reserve_origine'),
    lotMin: n('transport.lot_min'),
    vehicule: {
      route: vehicule('camion'),
      mer: vehicule('cargo'),
      air: vehicule('avion'),
    },
    consoCarburant: parMode('transport.conso_carburant'),
    carburant: INDEX_BIENS['carburant'],
    utilisationAttendue: pct('transport.utilisation_attendue'),
    chargementJour: {
      route: Infinity,
      mer: n('transport.chargement_jour_mer'),
      air: n('transport.chargement_jour_air'),
    },
    chocs: {
      frequence: pct('economie.choc_frequence'),
      intensite: pct('economie.choc_intensite'),
      duree: Math.round(n('economie.choc_duree') * 1440),
    },
    ordresMax: Math.max(1, Math.round(n('transport.ordres_max'))),
    capitalDepart: n('societes.capital_depart'),
    societe: {
      creationCout: n('societes.creation_cout'),
      fraisJour: n('societes.frais_jour'),
      faillite: n('societes.faillite_jours') * 1440,
      capitalFaillite: n('societes.capital_faillite'),
    },
    entrepot: {
      loyerJour: n('societes.entrepot_loyer_jour'),
      capacite: n('societes.entrepot_capacite'),
      joursImpayes: Math.max(1, Math.round(n('societes.entrepot_jours_impayes'))),
    },
    batiment: {
      cout: {
        1: n('production.batiment_cout_niveau1'),
        2: n('production.batiment_cout_niveau2'),
        3: n('production.batiment_cout_niveau3'),
      },
      volumeJour: {
        1: n('production.batiment_volume_niveau1'),
        2: n('production.batiment_volume_niveau2'),
        3: n('production.batiment_volume_niveau3'),
      },
      facteurSalaire: {
        megalopole: n('production.batiment_salaire_megalopole'),
        grande_ville: n('production.batiment_salaire_grande_ville'),
        ville: n('production.batiment_salaire_ville'),
        site: n('production.batiment_salaire_site'),
        mine: n('production.batiment_salaire_site'),
        puits: n('production.batiment_salaire_site'),
        ferme: n('production.batiment_salaire_site'),
        foret: n('production.batiment_salaire_site'),
        peche: n('production.batiment_salaire_site'),
      },
      stockEntreeJours: n('production.batiment_stock_entree_jours'),
      stockSortieJours: n('production.batiment_stock_sortie_jours'),
      revente: pct('production.batiment_revente'),
    },
    entreprises: {
      capitalJours: n('entreprises.capital_jours'),
      reserveJours: n('entreprises.reserve_jours'),
      partPrelevement: pct('entreprises.part_prelevement'),
      faillite: n('entreprises.faillite_jours') * 1440,
      memoireFaillite: n('entreprises.memoire_faillite_jours') * 1440,
      grandesPart: pct('entreprises.grandes_part'),
      sitesMax: Math.max(2, Math.round(n('entreprises.sites_max'))),
      proprietaireExistant: pct('entreprises.proprietaire_existant'),
      creationPlafond: Math.max(1, Math.round(n('entreprises.creation_plafond'))),
      creationMaxJour: Math.max(0, Math.round(n('entreprises.creation_max_jour'))),
      creationTaille: n('entreprises.creation_taille'),
      entreeTension: pct('entreprises.entree_tension'),
      entreePrix: n('entreprises.entree_prix'),
      entreeDuree: Math.max(1, Math.round(n('entreprises.entree_duree_jours'))),
      monteeJours: Math.max(1, n('entreprises.montee_jours')),
      tailleMoyenne: n('entreprises.taille_moyenne'),
      tailleGrande: n('entreprises.taille_grande'),
      tailleTresGrande: n('entreprises.taille_tres_grande'),
    },
    negociants: {
      nombre: Math.max(0, Math.round(n('transport.negociants_nombre'))),
      asymetrie: n('transport.negociants_asymetrie'),
      fondsVehicule: n('transport.negociants_fonds_vehicule'),
      periodeDecision: Math.max(1, Math.round(n('transport.periode_decision'))),
      creationProbabilite: pct('transport.negociants_creation_probabilite'),
      creationMaxJour: Math.max(0, Math.round(n('transport.negociants_creation_max_jour'))),
      creationTaille: Math.max(1, Math.round(n('transport.negociants_creation_taille'))),
      poidsRetour: pct('transport.negociants_poids_retour'),
      inactiviteEntree: pct('transport.negociants_inactivite_entree'),
      inactiviteSortie: pct('transport.negociants_inactivite_sortie'),
      croissanceJour: pct('transport.negociants_croissance_jour'),
      maturite: n('transport.negociants_maturite_jours') * 1440,
      lissage: Math.max(1, n('transport.negociants_lissage_jours')),
      partCargaison: pct('transport.negociants_part_cargaison'),
      amortissementJour: pct('transport.negociants_amortissement_jour'),
      rayonReevaluation: n('transport.negociants_rayon_reevaluation'),
      faillite: n('transport.negociants_faillite_jours') * 1440,
    },
    historiqueMax: Math.max(1, Math.round(n('societes.historique_max'))),
    monde: {
      nbGrandesVilles: n('monde.nb_grandes_villes'),
      nbVilles: n('monde.nb_villes'),
      nbSites: n('monde.nb_sites'),
      nbPorts: n('monde.nb_ports'),
      nbAeroports: n('monde.nb_aeroports'),
      echelleKm: n('monde.echelle_km'),
      liaisonsSupplementaires: pct('monde.liaisons_supplementaires'),
    },
    biens: BIENS.map((b) => ({
      id: b.id,
      niveau: b.niveau,
      prixBase: n(`economie.prix_base.${b.id}`),
      elasticite: n(`economie.elasticite.${b.id}`),
      panier: n(`population.panier.${b.id}`),
      volume: n(`transport.volume.${b.id}`),
      rendement: n(`production.rendement.${b.id}`),
      intrants: Object.keys(b.recette?.intrants ?? {}).map((intrant) => ({
        bien: INDEX_BIENS[intrant],
        qte: n(`production.intrant.${b.id}.${intrant}`),
      })),
      partSalaire: niveauSalaire(b.niveau),
    })),
  };
}

/** Paramètres par défaut (valeurs par défaut du registre). */
export function paramsParDefaut(): Params {
  return compilerParams(createRegistry(VARIABLE_DEFINITIONS).values);
}

/**
 * Paramètres par défaut sans négociants (`transport.negociants_nombre` à 0) : un monde sans transport simulé, qui avance en
 * une fraction de seconde par jour de jeu. Pour les tests qui ne portent pas sur le transport.
 */
export function paramsSansTransport(): Params {
  const p = paramsParDefaut();
  return { ...p, negociants: { ...p.negociants, nombre: 0 } };
}
