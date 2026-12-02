import type {
  Catalogue,
  Ressource,
  TypeBatiment,
  TypeEntreprise,
  TypeVehicule,
  VariableValues,
} from '@magnatte/shared';
import { TICKS_PAR_JOUR } from './types.js';

/**
 * Paramètres du moteur : variables du registre compilées (pourcentages en fractions, durées en ticks) et
 * catalogue de données en lecture seule. Aucun nombre d'équilibrage n'est écrit dans le code.
 */
export interface Params {
  catalogue: Catalogue;
  ressources: ReadonlyMap<string, Ressource>;
  batiments: ReadonlyMap<string, TypeBatiment>;
  vehicules: ReadonlyMap<string, TypeVehicule>;
  entreprises: ReadonlyMap<string, TypeEntreprise>;
  monde: {
    nbGrandesVilles: number;
    nbVilles: number;
    nbSites: number;
    nbPorts: number;
    nbAeroports: number;
    echelleKm: number;
    liaisonsSupplementaires: number;
  };
  /** Habitants par type de ville (en personnes), avant la variation propre à chaque ville. */
  habitants: { megalopole: number; grande_ville: number; ville: number };
  partActive: number;
  tauxPersonnelMin: number;
  capitalDepart: number;
  creationCout: number;
  fraisJour: number;
  /** Délai de faillite en ticks (joueurs, PNJ). */
  faillite: { joueur: number; pnj: number };
  capitalFaillite: number;
  capitalRelance: number;
  revente: number;
  historiqueMax: number;
  margeConseillee: number;
  coutDistance: number;
  dureeOrdre: number;
  dureeTransport: number;
  sequestrePart: number;
  fraisExterieurVente: number;
  fraisExterieurAchat: number;
  /** Seuil (centimes) des transferts tracés au niveau « Résumé ». */
  seuilTransfert: number;
}

/** Compile les variables du registre et le catalogue en paramètres du moteur. */
export function compilerParams(valeurs: Readonly<VariableValues>, catalogue: Catalogue): Params {
  const n = (id: string): number => {
    const valeur = valeurs[id];
    if (typeof valeur !== 'number') throw new Error(`Variable numérique absente : ${id}`);
    return valeur;
  };
  const pct = (id: string): number => n(id) / 100;
  const jours = (id: string): number => Math.max(1, Math.round(n(id) * TICKS_PAR_JOUR));
  const index = <T extends { id: string }>(l: readonly T[]): Map<string, T> =>
    new Map(l.map((x) => [x.id, x]));
  return {
    catalogue,
    ressources: index(catalogue.ressources),
    batiments: index(catalogue.batiments),
    vehicules: index(catalogue.vehicules),
    entreprises: index(catalogue.entreprises),
    monde: {
      nbGrandesVilles: n('monde.nb_grandes_villes'),
      nbVilles: n('monde.nb_villes'),
      nbSites: n('monde.nb_sites'),
      nbPorts: n('monde.nb_ports'),
      nbAeroports: n('monde.nb_aeroports'),
      echelleKm: n('monde.echelle_km'),
      liaisonsSupplementaires: pct('monde.liaisons_supplementaires'),
    },
    habitants: {
      megalopole: n('population.habitants_megalopole') * 1000,
      grande_ville: n('population.habitants_grande_ville') * 1000,
      ville: n('population.habitants_ville') * 1000,
    },
    partActive: pct('population.part_active'),
    tauxPersonnelMin: pct('production.taux_personnel_min'),
    capitalDepart: n('societes.capital_depart'),
    creationCout: n('societes.creation_cout'),
    fraisJour: n('societes.frais_jour'),
    faillite: {
      joueur: jours('societes.faillite_jours'),
      pnj: jours('entreprises.faillite_jours'),
    },
    capitalFaillite: n('societes.capital_faillite'),
    capitalRelance: n('entreprises.capital_relance'),
    revente: pct('entreprises.revente_part'),
    historiqueMax: n('societes.historique_max'),
    margeConseillee: pct('economie.marge_conseillee'),
    coutDistance: n('transport.cout_distance'),
    dureeOrdre: jours('ordres.duree_ordre'),
    dureeTransport: jours('ordres.duree_transport'),
    sequestrePart: pct('ordres.sequestre_part'),
    fraisExterieurVente: pct('exterieur.frais_vente'),
    fraisExterieurAchat: pct('exterieur.frais_achat'),
    seuilTransfert: Math.round(n('debug.seuil_transfert') * 100),
  };
}
