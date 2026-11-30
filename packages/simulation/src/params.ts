import {
  BIENS,
  INDEX_BIENS,
  VARIABLE_DEFINITIONS,
  createRegistry,
  type VariableValues,
} from '@magnatte/shared';
import type { Mode } from './types.js';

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
  periodeCalcul: number;
  joursCouverture: number;
  sensibilitePrix: number;
  vitessePrix: number;
  prixMin: number;
  prixMax: number;
  seuilImport: number;
  debitImport: number;
  seuilExport: number;
  debitExport: number;
  lissageDemande: number;
  volatiliteDemande: number;
  stockCibleMin: number;
  poidsOffre: number;
  habitants: { megalopole: number; grande_ville: number; ville: number };
  margeCapacite: number;
  seuilInvestissement: number;
  seuilDesinvestissement: number;
  tauxInvestissement: number;
  tauxDesinvestissement: number;
  capaciteMax: number;
  capaciteMin: number;
  stockMax: number;
  lissageMarge: number;
  vitesse: Record<Mode, number>;
  capacite: Record<Mode, number>;
  coutKm: Record<Mode, number>;
  flotte: Record<Mode, number>;
  capaciteLiaison: Record<Mode, number>;
  fraisFixes: number;
  delaiTransbordement: number;
  valeurTemps: number;
  periodeDispatch: number;
  margeMin: number;
  partComblee: number;
  reserveOrigine: number;
  lotMin: number;
  /** Camions des joueurs : location et entretien par jour de jeu, prix d'achat, revente (fraction du prix). */
  camion: { locationJour: number; prixAchat: number; entretienJour: number; revente: number };
  capitalDepart: number;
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
  const niveauSalaire = (niveau: 1 | 2 | 3): number => pct(`production.salaire_niveau${niveau}`);

  return {
    periodeCalcul: Math.max(1, Math.round(n('economie.periode_calcul'))),
    joursCouverture: n('economie.jours_couverture'),
    sensibilitePrix: n('economie.sensibilite_prix'),
    vitessePrix: n('economie.vitesse_prix'),
    prixMin: n('economie.prix_min'),
    prixMax: n('economie.prix_max'),
    seuilImport: n('economie.seuil_import'),
    debitImport: n('economie.debit_import'),
    seuilExport: n('economie.seuil_export'),
    debitExport: n('economie.debit_export'),
    lissageDemande: n('economie.lissage_demande'),
    volatiliteDemande: pct('economie.volatilite_demande'),
    stockCibleMin: n('economie.stock_cible_min'),
    poidsOffre: pct('economie.poids_offre'),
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
    lissageMarge: pct('production.lissage_marge'),
    vitesse: parMode('transport.vitesse'),
    capacite: parMode('transport.capacite'),
    coutKm: parMode('transport.cout_km'),
    flotte: parMode('transport.flotte'),
    capaciteLiaison: parMode('transport.capacite_liaison'),
    fraisFixes: n('transport.frais_fixes'),
    delaiTransbordement: n('transport.delai_transbordement'),
    valeurTemps: pct('transport.valeur_temps'),
    periodeDispatch: Math.max(1, Math.round(n('transport.periode_dispatch'))),
    margeMin: pct('transport.marge_min'),
    partComblee: pct('transport.part_comblee'),
    reserveOrigine: n('transport.reserve_origine'),
    lotMin: n('transport.lot_min'),
    camion: {
      locationJour: n('transport.camion_location_jour'),
      prixAchat: n('transport.camion_prix_achat'),
      entretienJour: n('transport.camion_entretien_jour'),
      revente: pct('transport.camion_revente'),
    },
    capitalDepart: n('societes.capital_depart'),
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
