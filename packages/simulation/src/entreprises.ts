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
import { tracer, veutTracer } from './trace.js';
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
export function coutUnitaireBase(p: Params, bien: number): number {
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
    patrimoineVeille: 0,
    rendement: 0,
  };
  s.societes.push(societe);
  if (veutTracer(1, id))
    tracer(s, 'entreprise', 'fondation', 1, `Fondation de ${societe.nom} (${secteur})`, {
      acteurId: id,
      lieuId: siege,
      detail: { secteur, capital: Math.round(tresorerie) },
    });
  return societe;
}

/** Ajoute un site de production à une entreprise : pleine capacité, ou en montée en charge (`depart` < `capacite`). */
export function ajouterSite(
  s: Etat,
  societe: Societe,
  lieu: number,
  bien: number,
  capacite: number,
  depart = capacite,
): Producteur {
  const site: Producteur = {
    id: s.prochainIdProducteur++,
    societe: societe.id,
    lieu,
    bien,
    capacite: depart,
    capaciteCible: capacite,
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
function classerFailliteProducteur(s: Etat, p: Params, societe: Societe): string {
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
  return rares ? 'intrants rares' : chers ? 'intrants chers' : bas ? 'produit bradé' : 'autre';
}

/** Faillite d'une entreprise simulée : elle disparaît, ses sites se libèrent, ses véhicules sont retirés. */
export function faillite(s: Etat, societe: Societe, p: Params, type = 'faillite'): void {
  const cause =
    societe.secteur !== 'transport' ? classerFailliteProducteur(s, p, societe) : 'déficit prolongé';
  if (veutTracer(1, societe.id))
    tracer(
      s,
      'entreprise',
      type,
      1,
      `${type === 'faillite' ? 'Faillite' : 'Fermeture'} de ${societe.nom} : ${cause}`,
      {
        acteurId: societe.id,
        gravite: type === 'faillite' ? 'avertissement' : 'info',
        detail: {
          cause,
          secteur: societe.secteur,
          ageJours: Math.round((s.tick - societe.creeTick) / TICKS_PAR_JOUR),
          tresorerie: Math.round(societe.tresorerie),
          sites: s.producteurs
            .filter((f) => f.societe === societe.id)
            .map((f) => ({
              lieu: s.carte.lieux[f.lieu].nom,
              bien: BIENS[f.bien].nom,
              capacite: Math.round(f.capacite),
              marge: Math.round(f.marge * 100) / 100,
            })),
        },
      },
    );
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
  // Réserve de trésorerie : jours de coûts de la pleine capacité (et non des coûts réalisés : un site à l'arrêt
  // ne doit pas voir sa réserve fondre, le propriétaire en prélèverait le reste).
  const coutPleineCapacite = sites.reduce((t, f) => t + coutJourSite(p, f.bien, f.capacite), 0);
  for (const f of sites) {
    const bien = p.biens[f.bien];
    societe.tresorerie += f.revenuJour - f.coutJour;
    // Montée en charge d'un site fondé : pas de décision d'investissement tant qu'il n'a pas atteint sa cible.
    if (f.capacite < f.capaciteCible) {
      f.capacite = Math.min(
        f.capaciteCible,
        f.capacite + (f.capaciteCible * jours) / p.entreprises.monteeJours,
      );
      if (veutTracer(2, societe.id, null, f.bien))
        tracer(
          s,
          'entreprise',
          'montee_en_charge',
          2,
          `${societe.nom} : montée en charge de ${BIENS[f.bien].nom}`,
          {
            acteurId: societe.id,
            bienId: f.bien,
            lieuId: f.lieu,
            detail: { capacite: f.capacite, cible: f.capaciteCible },
          },
        );
      f.revenuJour = 0;
      f.coutJour = 0;
      continue;
    }
    const prixExtension = p.batiment.cout[bien.niveau] / p.batiment.volumeJour[bien.niveau];
    // Un site à l'arrêt (aucune vente : son prix est sous son coût) ne change pas de capacité : le prix local dépend de
    // la capacité par la cible du stock, réduire un site à l'arrêt ferait baisser son prix et l'enfoncerait.
    if (f.revenuJour > 0) {
      const marge = (f.revenuJour - f.coutJour) / f.revenuJour;
      f.marge += p.lissageMarge * (marge - f.marge);
      if (f.marge > p.seuilInvestissement) {
        const voulu =
          Math.min(f.capaciteInitiale * p.capaciteMax, f.capacite * (1 + p.tauxInvestissement)) -
          f.capacite;
        const reserve = e.reserveJours * coutPleineCapacite;
        const moyens = Math.max(0, societe.tresorerie - reserve);
        const ajout = Math.min(voulu, moyens / prixExtension);
        if (ajout > 0) {
          f.capacite += ajout;
          f.capaciteCible += ajout;
          societe.tresorerie -= ajout * prixExtension;
          if (veutTracer(2, societe.id, null, f.bien))
            tracer(
              s,
              'entreprise',
              'investissement',
              2,
              `${societe.nom} : investissement de ${Math.round(ajout)} sur ${BIENS[f.bien].nom}`,
              {
                acteurId: societe.id,
                bienId: f.bien,
                lieuId: f.lieu,
                detail: { ajout, capacite: f.capacite, marge: f.marge },
              },
            );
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
        f.capaciteCible -= retrait;
        societe.tresorerie += retrait * prixExtension * p.batiment.revente;
        if (retrait > 0 && veutTracer(2, societe.id, null, f.bien))
          tracer(
            s,
            'entreprise',
            'desinvestissement',
            2,
            `${societe.nom} : désinvestissement de ${Math.round(retrait)} sur ${BIENS[f.bien].nom}`,
            {
              acteurId: societe.id,
              bienId: f.bien,
              lieuId: f.lieu,
              detail: { retrait, capacite: f.capacite, marge: f.marge },
            },
          );
      }
    }
    if (veutTracer(2, societe.id, null, f.bien))
      tracer(s, 'production', 'site_bilan', 2, `${societe.nom} : bilan de ${BIENS[f.bien].nom}`, {
        acteurId: societe.id,
        bienId: f.bien,
        lieuId: f.lieu,
        detail: {
          capacite: f.capacite,
          revenu: Math.round(f.revenuJour),
          cout: Math.round(f.coutJour),
          margeLissee: f.marge,
          tresorerie: Math.round(societe.tresorerie),
        },
      });
    f.revenuJour = 0;
    f.coutJour = 0;
  }
  const reserve = e.reserveJours * coutPleineCapacite;
  if (societe.tresorerie > reserve) {
    const part = (societe.tresorerie - reserve) * e.partPrelevement;
    prelever(societe, part);
    if (veutTracer(2, societe.id))
      tracer(
        s,
        'production',
        'reserve_proprietaire',
        2,
        `${societe.nom} : prélèvement du propriétaire`,
        {
          acteurId: societe.id,
          detail: { prelevement: Math.round(part), reserve: Math.round(reserve) },
        },
      );
  }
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
 * Fondations du jour : une seule règle d'entrée pour les producteurs. Pour chaque bien, la tension du monde est la
 * demande structurelle (ménages, intrants, carburant des véhicules) rapportée à la capacité décidée (sites en place, en
 * montée en charge compris, bâtiments des joueurs). Quand elle dépasse `entreprises.entree_tension` et que le prix moyen du bien dépasse
 * `entreprises.entree_prix` fois son prix de base pendant `entreprises.entree_duree_jours` jours de suite, une entreprise se fonde à l'emplacement éligible le plus rentable (marge locale
 * des prix du moment, plafond par emplacement), dimensionnée sur le déficit restant (jusqu'à `creation_taille` sites moyens)
 * et montée en charge progressivement ; la capacité décidée compte aussitôt, donc le même déficit n'est pas signalé deux fois.
 */
export function fondationsDuJour(s: Etat, p: Params): void {
  const e = p.entreprises;
  const g = p.biens.length;
  const demande = new Float64Array(g);
  const capacite = new Float64Array(g);
  const prixPondere = new Float64Array(g);
  s.marches.forEach((m, i) => {
    demande[i % g] += m.demande;
    prixPondere[i % g] += (m.demande * m.prix) / p.biens[i % g].prixBase;
  });
  for (const f of s.producteurs) capacite[f.bien] += f.capaciteCible * p.biens[f.bien].rendement;
  for (const b of s.batiments) capacite[b.bien] += p.batiment.volumeJour[p.biens[b.bien].niveau];
  const eligibles = emplacementsEligibles(s.carte);
  let besoin: number[] | null = null;
  let crees = 0;
  for (let bien = 0; bien < g; bien++) {
    const tendu =
      capacite[bien] > 0 &&
      demande[bien] > e.entreeTension * capacite[bien] &&
      prixPondere[bien] > e.entreePrix * demande[bien];
    s.tensions[bien] = tendu ? s.tensions[bien] + 1 : 0;
    if (!tendu || s.tensions[bien] < e.entreeDuree || crees >= e.creationMaxJour) continue;
    const candidats = eligibles.filter(
      (x) =>
        x.bien === bien &&
        s.producteurs.filter((f) => f.lieu === x.lieu && f.bien === bien).length <
          e.creationPlafond,
    );
    if (candidats.length === 0) continue;
    const emp = candidats.reduce((meilleur, x) =>
      margeLocale(s, p, x.lieu, bien) > margeLocale(s, p, meilleur.lieu, bien) ? x : meilleur,
    );
    besoin ??= productionStructurelle(s.carte, p, s.populations);
    const nbEligibles = eligibles.filter((x) => x.bien === bien).length;
    const siteMoyen = (besoin[bien] * p.margeCapacite) / nbEligibles;
    const deficit = demande[bien] * p.margeCapacite - capacite[bien];
    const cible = Math.max(Math.min(deficit, siteMoyen * e.creationTaille), 1e-6);
    const rendement = p.biens[bien].rendement;
    const societe = creerEntrepriseSimulee(
      s,
      secteurDeBien(BIENS[bien]),
      emp.lieu,
      choisirPersonne(s, p, s),
      e.capitalJours * coutJourSite(p, bien, cible / rendement),
    );
    ajouterSite(s, societe, emp.lieu, bien, cible / rendement, cible / rendement / e.monteeJours);
    s.tensions[bien] = 0;
    s.compteurs.creationsEntreprises++;
    crees++;
  }
}
