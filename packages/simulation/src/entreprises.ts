import {
  BIENS,
  nomEntreprise,
  personneFictive,
  secteurDeBien,
  type TypeVille,
} from '@magnatte/shared';
import { productionStructurelle } from './init.js';
import { stockCible } from './marche.js';
import { next, nextInt, shuffle, type RngState } from './rng.js';
import { retirerVehicule } from './societes.js';
import type { Params } from './params.js';
import { estSaPhase } from './phases.js';
import { TICKS_PAR_JOUR, type Carte, type Etat, type Producteur, type Societe } from './types.js';

/** Un emplacement où une entreprise simulée peut produire : un lieu et un bien (mêmes règles qu'à la génération du monde). */
export interface Emplacement {
  lieu: number;
  bien: number;
}

/**
 * Emplacements éligibles : les sites qui fournissent la matière première, et les villes dont le type figure dans
 * les lieux de production du bien (fichier de données). Ce sont aussi ceux où l'on peut fonder en cours de partie.
 */
export function emplacementsEligibles(carte: Carte): Emplacement[] {
  const out: Emplacement[] = [];
  BIENS.forEach((data, bien) => {
    for (const l of carte.lieux) {
      const ok =
        data.niveau === 1
          ? l.ressources.some((r) => r.bien === bien)
          : (data.lieuxProduction ?? []).includes(l.type as TypeVille);
      if (ok) out.push({ lieu: l.id, bien });
    }
  });
  return out;
}

/** Coût de production d'une unité aux prix de base : intrants et salaire abstrait. */
function coutUnitaireBase(p: Params, bien: number): number {
  const b = p.biens[bien];
  return (
    b.prixBase * b.partSalaire +
    b.intrants.reduce((t, i) => t + i.qte * p.biens[i.bien].prixBase, 0)
  );
}

/** Coûts d'exploitation par jour d'un site à pleine capacité, aux prix de base (sert à dimensionner le capital). */
export const coutJourSite = (p: Params, bien: number, capacite: number): number =>
  capacite * p.biens[bien].rendement * coutUnitaireBase(p, bien);

/** Marge locale d'un emplacement : (prix local − coût unitaire aux prix locaux) / prix local. */
export function margeLocale(s: Etat, p: Params, lieu: number, bien: number): number {
  const g = p.biens.length;
  const prix = s.marches[lieu * g + bien].prix;
  const b = p.biens[bien];
  const cout =
    b.prixBase * b.partSalaire +
    b.intrants.reduce((t, i) => t + i.qte * s.marches[lieu * g + i.bien].prix, 0);
  return prix > 0 ? (prix - cout) / prix : 0;
}

/** Ajoute une personne fictive (nom tiré de la graine du monde et de son identifiant). */
export function creerPersonne(s: Etat): number {
  const id = s.prochainIdPersonne++;
  const { prenom, nom } = personneFictive(s.graine, id);
  s.personnes.push({ id, prenom, nom });
  return id;
}

/** Nom unique : un nom déjà pris reçoit un numéro d'ordre (« II », « III »…). */
function nomUnique(s: Etat, nom: string): string {
  const pris = new Set(s.societes.map((x) => x.nom));
  if (!pris.has(nom)) return nom;
  const romains = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  for (const r of romains) if (!pris.has(`${nom} ${r}`)) return `${nom} ${r}`;
  return `${nom} ${s.prochainIdSociete}`;
}

/** Crée une entreprise simulée (sans site) pour une personne fictive. */
export function creerEntrepriseSimulee(
  s: Etat,
  secteur: string,
  siege: number,
  personne: number,
  tresorerie: number,
): Societe {
  const proprio = s.personnes.find((x) => x.id === personne) as { nom: string };
  const id = s.prochainIdSociete++;
  const societe: Societe = {
    id,
    genre: 'simule',
    proprietaire: 0,
    personne,
    siege,
    secteur,
    creeTick: s.tick,
    etat: 'active',
    finTick: null,
    capital: tresorerie,
    prelevements: 0,
    nom: nomUnique(s, nomEntreprise(s.graine, id, secteur, proprio.nom, s.carte.lieux[siege].nom)),
    tresorerie,
    offerte: false,
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
    deficitDepuis: null,
    historique: [],
  };
  s.societes.push(societe);
  return societe;
}

/** Ajoute un site de production à une entreprise. */
export function ajouterSite(
  s: Etat,
  societe: Societe,
  lieu: number,
  bien: number,
  capacite: number,
): Producteur {
  const site: Producteur = {
    id: s.prochainIdProducteur++,
    societe: societe.id,
    lieu,
    bien,
    capacite,
    capaciteInitiale: capacite,
    marge: 0.1,
    revenuJour: 0,
    coutJour: 0,
  };
  s.producteurs.push(site);
  return site;
}

/**
 * Entreprises initiales : chaque site (lieu, bien, capacité) est confié à une entreprise ; une part
 * (`entreprises.grandes_part`) des entreprises en possède plusieurs du même secteur. Chacune reçoit un
 * propriétaire fictif (une même personne peut en posséder plusieurs) et son capital de départ.
 */
export function fonderEntreprisesInitiales(
  s: Etat,
  p: Params,
  rng: RngState,
  sites: { lieu: number; bien: number; capacite: number }[],
): void {
  const parSecteur = new Map<string, typeof sites>();
  for (const site of sites) {
    const secteur = secteurDeBien(BIENS[site.bien]);
    parSecteur.set(secteur, [...(parSecteur.get(secteur) ?? []), site]);
  }
  for (const [secteur, liste] of parSecteur) {
    const restants = shuffle(rng, liste);
    while (restants.length > 0) {
      const lot = [restants.shift() as (typeof sites)[number]];
      if (next(rng) < p.entreprises.grandesPart) {
        const extra = Math.min(restants.length, nextInt(rng, 1, p.entreprises.sitesMax - 1));
        for (let i = 0; i < extra; i++) lot.push(restants.shift() as (typeof sites)[number]);
      }
      const personne = choisirPersonne(s, p, rng);
      const capital =
        p.entreprises.capitalJours *
        lot.reduce((t, x) => t + coutJourSite(p, x.bien, x.capacite), 0);
      const societe = creerEntrepriseSimulee(s, secteur, lot[0].lieu, personne, capital);
      for (const x of lot) ajouterSite(s, societe, x.lieu, x.bien, x.capacite);
    }
  }
}

/** Propriétaire d'une nouvelle entreprise : une personne qui en possède déjà une, ou une nouvelle. */
function choisirPersonne(s: Etat, p: Params, rng: RngState): number {
  if (s.personnes.length > 0 && next(rng) < p.entreprises.proprietaireExistant)
    return s.personnes[nextInt(rng, 0, s.personnes.length - 1)].id;
  return creerPersonne(s);
}

/** Le propriétaire prélève une part de la trésorerie. */
export function prelever(societe: Societe, montant: number): void {
  societe.tresorerie -= montant;
  societe.prelevements += montant;
}

/**
 * Diagnostic : cause apparente de la faillite d'un producteur, d'après l'état de ses marchés locaux au moment de la
 * chute (intrants rares, intrants chers, produit bradé, autre). Compteurs seulement, aucune incidence sur le jeu.
 */
function classerFailliteProducteur(s: Etat, p: Params, societe: Societe): void {
  const g = p.biens.length;
  const sites = s.producteurs.filter((f) => f.societe === societe.id);
  let rares = false;
  let chers = false;
  let bas = false;
  for (const f of sites) {
    for (const i of p.biens[f.bien].intrants) {
      const m = s.marches[f.lieu * g + i.bien];
      if (m.stock < 0.5 * stockCible(m, p)) rares = true;
      if (m.prix > 1.5 * p.biens[i.bien].prixBase) chers = true;
    }
    if (s.marches[f.lieu * g + f.bien].prix < 0.7 * p.biens[f.bien].prixBase) bas = true;
  }
  if (rares) s.compteurs.faillProdIntrantsRares++;
  else if (chers) s.compteurs.faillProdIntrantsChers++;
  else if (bas) s.compteurs.faillProdProduitBas++;
  else s.compteurs.faillProdAutre++;
}

/** Faillite d'une entreprise simulée : elle disparaît, ses sites se libèrent, ses véhicules sont retirés. */
export function faillite(s: Etat, societe: Societe, p: Params): void {
  if (societe.secteur !== 'transport') classerFailliteProducteur(s, p, societe);
  s.producteurs = s.producteurs.filter((f) => f.societe !== societe.id);
  for (const v of s.vehicules.filter((x) => x.societe === societe.id)) retirerVehicule(s, v);
  societe.etat = 'faillite';
  societe.finTick = s.tick;
  societe.tresorerie = 0;
  societe.deficitDepuis = null;
  s.compteurs.faillitesEntreprises++;
}

/**
 * Décision quotidienne d'une entreprise simulée (à sa phase) : encaisse recettes et coûts de la période,
 * investit ou désinvestit chaque site selon sa marge lissée (par la trésorerie : coût d'extension payé,
 * plafond selon ses moyens), le propriétaire prélève une part du surplus au-delà de la réserve, et la
 * faillite tombe si la trésorerie est négative depuis trop longtemps.
 */
export function decisionEntreprise(s: Etat, p: Params, societe: Societe): void {
  const e = p.entreprises;
  const sites = s.producteurs.filter((f) => f.societe === societe.id);
  const jours = Math.max(1, p.periodeDecisionProducteur / TICKS_PAR_JOUR);
  let coutPeriode = 0;
  for (const f of sites) {
    const bien = p.biens[f.bien];
    societe.tresorerie += f.revenuJour - f.coutJour;
    coutPeriode += f.coutJour;
    const prixExtension = p.batiment.cout[bien.niveau] / p.batiment.volumeJour[bien.niveau];
    if (f.revenuJour > 0) {
      const marge = (f.revenuJour - f.coutJour) / f.revenuJour;
      f.marge += p.lissageMarge * (marge - f.marge);
      if (f.marge > p.seuilInvestissement) {
        const voulu =
          Math.min(f.capaciteInitiale * p.capaciteMax, f.capacite * (1 + p.tauxInvestissement)) -
          f.capacite;
        const reserve = e.reserveJours * (coutPeriode / jours);
        const moyens = Math.max(0, societe.tresorerie - reserve);
        const ajout = Math.min(voulu, moyens / prixExtension);
        if (ajout > 0) {
          f.capacite += ajout;
          societe.tresorerie -= ajout * prixExtension;
        }
      } else if (f.marge < p.seuilDesinvestissement) {
        const retrait = Math.max(
          0,
          f.capacite -
            Math.max(
              f.capaciteInitiale * p.capaciteMin,
              f.capacite * (1 - p.tauxDesinvestissement),
            ),
        );
        f.capacite -= retrait;
        societe.tresorerie += retrait * prixExtension * p.batiment.revente;
      }
    }
    f.revenuJour = 0;
    f.coutJour = 0;
  }
  const reserve = e.reserveJours * (coutPeriode / jours);
  if (societe.tresorerie > reserve)
    prelever(societe, (societe.tresorerie - reserve) * e.partPrelevement);
  if (societe.tresorerie >= 0) societe.deficitDepuis = null;
  else if (societe.deficitDepuis === null) societe.deficitDepuis = s.tick;
  else if (s.tick - societe.deficitDepuis >= e.faillite) faillite(s, societe, p);
}

/** Décisions des entreprises de production, chacune à sa phase ; oubli des faillites anciennes. */
export function decisionsEntreprises(s: Etat, p: Params): void {
  for (const x of s.societes) {
    if (x.genre !== 'simule' || x.etat !== 'active') continue;
    if (!estSaPhase(s.tick, x.id, p.periodeDecisionProducteur)) continue;
    if (x.secteur !== 'transport') decisionEntreprise(s, p, x);
  }
  if (s.tick % TICKS_PAR_JOUR === 0) {
    s.societes = s.societes.filter(
      (x) => x.etat === 'active' || (x.finTick ?? 0) + p.entreprises.memoireFaillite > s.tick,
    );
    fondationsDuJour(s, p);
  }
}

/**
 * Fondations du jour : pour chaque emplacement éligible où la marge locale dépasse le seuil et où le nombre
 * d'entreprises est sous le plafond, une nouvelle entreprise peut se fonder (probabilité, plafond global par
 * jour), avec un nouveau propriétaire (ou un existant) et un capital de départ. Jamais hors des emplacements
 * éligibles : l'extension à de nouvelles villes n'existe pas encore.
 */
export function fondationsDuJour(s: Etat, p: Params): void {
  const e = p.entreprises;
  if (e.creationMaxJour <= 0 || e.creationProbabilite <= 0) return;
  const eligibles = emplacementsEligibles(s.carte);
  const nbParBien = new Array<number>(p.biens.length).fill(0);
  for (const x of eligibles) nbParBien[x.bien] = nbParBien[x.bien] + 1;
  let besoin: number[] | null = null;
  let crees = 0;
  for (const emp of eligibles) {
    if (crees >= e.creationMaxJour) break;
    const actifs = s.producteurs.filter((f) => f.lieu === emp.lieu && f.bien === emp.bien).length;
    if (actifs >= e.creationPlafond) continue;
    if (margeLocale(s, p, emp.lieu, emp.bien) <= e.creationMargeMin) continue;
    if (next(s) >= e.creationProbabilite) continue;
    besoin ??= productionStructurelle(s.carte, p);
    const partMoyenne = (besoin[emp.bien] * p.margeCapacite) / nbParBien[emp.bien];
    const capacite = Math.max(partMoyenne * e.creationTaille, 1e-6) / p.biens[emp.bien].rendement;
    const personne = choisirPersonne(s, p, s);
    const societe = creerEntrepriseSimulee(
      s,
      secteurDeBien(BIENS[emp.bien]),
      emp.lieu,
      personne,
      e.capitalJours * coutJourSite(p, emp.bien, capacite),
    );
    ajouterSite(s, societe, emp.lieu, emp.bien, capacite);
    s.compteurs.creationsEntreprises++;
    crees++;
  }
}
