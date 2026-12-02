import type { TypeEntreprise } from '@magnatte/shared';
import { personneFictive } from '@magnatte/shared';
import {
  centimes,
  compteEntreprise,
  compteMenages,
  compteSysteme,
  ouvrirCompte,
  solde,
  transferer,
} from './comptes.js';
import { recalculerEmploi, payerSalaires } from './emploi.js';
import { ErreurJeu, exiger } from './erreurs.js';
import { notifier } from './evenements.js';
import { encaisser, entrepriseDe, noter, payer, tresorerie, virement } from './finance.js';
import { estVille } from './lieux.js';
import type { Params } from './params.js';
import { productionUtilisable } from './production.js';
import { coutLot } from './stock.js';
import { tracer, veutTracer } from './trace.js';
import {
  TICKS_PAR_JOUR,
  type Batiment,
  type Entreprise,
  type Etat,
  type Vehicule,
} from './types.js';

export const typeDe = (p: Params, e: Entreprise): TypeEntreprise => {
  const t = p.entreprises.get(e.type);
  if (t === undefined) throw new ErreurJeu(`Type d’entreprise inconnu : ${e.type}.`);
  return t;
};

/** Entreprises d'un compte joueur. */
export const entreprisesDe = (s: Etat, compte: number): Entreprise[] =>
  s.entreprises.filter((e) => e.proprietaire === compte && compte > 0);

export interface DemandeEntreprise {
  type: string;
  nom: string;
  /** Compte joueur propriétaire ; 0 pour un PNJ. */
  proprietaire: number;
  /** Ville du siège. */
  siege: number;
  /** Joueur : entreprise du joueur qui paie les frais d'une entreprise supplémentaire. */
  payeur?: number;
  /** PNJ : trésorerie de départ (centimes), issue du compte système de création. */
  capital?: number;
}

/**
 * Crée une entreprise d'un type du catalogue. Joueur : la première est offerte, avec le capital de départ ; les
 * suivantes coûtent `societes.creation_cout`, payé par une autre entreprise du joueur (aux ménages de la ville du
 * siège). PNJ : une seule entreprise par propriétaire fictif, dotée par le compte système de création.
 */
export function creerEntreprise(s: Etat, p: Params, d: DemandeEntreprise): Entreprise {
  const t = p.entreprises.get(d.type);
  exiger(t !== undefined, 'Type d’entreprise inconnu.');
  const siege = s.carte.lieux[d.siege];
  exiger(siege !== undefined && estVille(siege), 'Le siège d’une entreprise doit être une ville.');
  exiger(
    d.nom.trim().length > 0 && d.nom.length <= 60,
    'Nom d’entreprise invalide (1 à 60 caractères).',
  );
  const joueur = d.proprietaire > 0;
  exiger(
    joueur ? t.joueur : !t.joueur,
    joueur
      ? 'Ce type d’entreprise est réservé aux PNJ.'
      : 'Ce type d’entreprise est réservé aux joueurs.',
  );
  const existantes = entreprisesDe(s, d.proprietaire);
  const offerte = joueur && existantes.length === 0;
  let frais = 0;
  if (joueur && !offerte) {
    const payeur = existantes.find((e) => e.id === d.payeur);
    exiger(
      payeur !== undefined,
      'Choisissez une de vos entreprises pour payer les frais de création.',
    );
    frais = centimes(p.creationCout);
    exiger(tresorerie(s, payeur.id) >= frais, 'Trésorerie insuffisante pour créer une entreprise.');
  }
  let personne: number | null = null;
  if (!joueur) {
    personne = s.prochainIdPersonne++;
    const f = personneFictive(s.graine, personne);
    s.personnes.push({ id: personne, prenom: f.prenom, nom: f.nom });
  }
  const e: Entreprise = {
    id: s.prochainIdEntreprise++,
    nom: d.nom.trim(),
    type: d.type,
    proprietaire: d.proprietaire,
    personne,
    siege: d.siege,
    creeTick: s.tick,
    offerte,
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
    deficitDepuis: null,
    nbFaillites: 0,
    historique: [],
  };
  s.entreprises.push(e);
  ouvrirCompte(s.comptes, compteEntreprise(e.id));
  if (offerte)
    encaisser(
      s,
      p,
      e.id,
      compteSysteme('creation'),
      centimes(p.capitalDepart),
      'capital',
      'Capital de départ',
    );
  else if (!joueur && (d.capital ?? 0) > 0)
    encaisser(
      s,
      p,
      e.id,
      compteSysteme('creation'),
      d.capital as number,
      'capital',
      'Capital de départ',
    );
  if (frais > 0 && d.payeur !== undefined)
    payer(
      s,
      p,
      d.payeur,
      compteMenages(d.siege),
      frais,
      'autre',
      `Création de l’entreprise « ${e.nom} »`,
    );
  if (veutTracer(1, e.id))
    tracer(s, 'entreprise', 'creation', 1, `Entreprise « ${e.nom} » créée (${t.nom})`, {
      acteurId: e.id,
      lieuId: d.siege,
    });
  return e;
}

/** Nombre de bâtiments d'un type possédés par une entreprise. */
const nbBatiments = (s: Etat, e: number, type: string): number =>
  s.batiments.filter((b) => b.entreprise === e && b.type === type).length;
const nbVehicules = (s: Etat, e: number, type: string): number =>
  s.vehicules.filter((v) => v.entreprise === e && v.type === type).length;

/** Construit un bâtiment : type autorisé et sous son maximum, lieu autorisé, extraction fournie par le lieu. */
export function construire(
  s: Etat,
  p: Params,
  entreprise: number,
  type: string,
  lieu: number,
): Batiment {
  const e = entrepriseDe(s, entreprise);
  const tb = p.batiments.get(type);
  exiger(tb !== undefined, 'Type de bâtiment inconnu.');
  const aut = typeDe(p, e).batiments.find((a) => a.type === type);
  exiger(
    aut !== undefined,
    `Une entreprise de type « ${typeDe(p, e).nom} » ne peut pas posséder ce bâtiment.`,
  );
  exiger(
    nbBatiments(s, entreprise, type) < aut.max,
    `Maximum atteint : ${aut.max} bâtiment(s) « ${tb.nom} » pour ce type d’entreprise.`,
  );
  const l = s.carte.lieux[lieu];
  exiger(l !== undefined, 'Lieu inconnu.');
  exiger(
    tb.lieux.includes(l.type),
    `Un bâtiment « ${tb.nom} » ne peut pas être construit sur ce type de lieu.`,
  );
  const utilisables = tb.productions.filter((x) => productionUtilisable(x, l));
  exiger(
    tb.productions.length === 0 || utilisables.length > 0,
    'Aucune ressource de ce lieu ne permet l’extraction de ce bâtiment.',
  );
  const cout = centimes(tb.coutConstruction);
  exiger(tresorerie(s, entreprise) >= cout, 'Trésorerie insuffisante pour construire.');
  const ville = s.rattachement[lieu];
  payer(s, p, entreprise, compteMenages(ville), cout, 'batiments', `Construction : ${tb.nom}`);
  const b: Batiment = {
    id: s.prochainIdBatiment++,
    entreprise,
    type,
    lieu,
    ville,
    production: utilisables[0]?.id ?? null,
    progression: 0,
    enCours: false,
    coutEntrees: { achat: 0, transport: 0, production: 0 },
    cycle: utilisables[0] === undefined ? 'arret' : 'repos',
    stock: {},
    reserve: {},
    salariesVoulus: tb.salariesMax,
    salaries: 0,
  };
  s.batiments.push(b);
  recalculerEmploi(s, p);
  if (veutTracer(1, entreprise))
    tracer(s, 'entreprise', 'construction', 1, `${e.nom} construit « ${tb.nom} » n° ${b.id}`, {
      acteurId: entreprise,
      lieuId: lieu,
      detail: { batiment: b.id, type, cout },
    });
  return b;
}

export function batimentDe(s: Etat, entreprise: number, id: number): Batiment {
  const b = s.batiments.find((x) => x.id === id);
  exiger(b !== undefined && b.entreprise === entreprise, 'Bâtiment introuvable.');
  return b;
}

/** Vrai si un ordre non terminé référence ce bâtiment. */
const reference = (s: Etat, id: number): boolean =>
  s.ordres.some(
    (o) =>
      (o.etat === 'ouvert' || o.etat === 'repondu' || o.etat === 'en_transport') &&
      (o.vendeur?.batiment === id || o.acheteur?.batiment === id),
  );

/** Démolit un bâtiment : refusé si un ordre en cours le référence ; le stock restant est perdu ; revente partielle. */
export function demolir(s: Etat, p: Params, entreprise: number, batiment: number): void {
  const b = batimentDe(s, entreprise, batiment);
  exiger(!reference(s, b.id), 'Un ordre en cours référence ce bâtiment : annulez-le d’abord.');
  const tb = p.batiments.get(b.type);
  const valeur = Math.round(centimes(tb?.coutConstruction ?? 0) * p.revente);
  s.batiments = s.batiments.filter((x) => x.id !== b.id);
  encaisser(
    s,
    p,
    entreprise,
    compteSysteme('services'),
    valeur,
    'batiments',
    `Revente : ${tb?.nom ?? 'bâtiment'}`,
  );
  recalculerEmploi(s, p);
}

/** Choisit la production active : refusé pendant un cycle ; l'extraction doit être fournie par le lieu. */
export function choisirProduction(
  s: Etat,
  p: Params,
  entreprise: number,
  batiment: number,
  production: string,
): void {
  const b = batimentDe(s, entreprise, batiment);
  const tb = p.batiments.get(b.type);
  const prod = tb?.productions.find((x) => x.id === production);
  exiger(prod !== undefined, 'Production inconnue pour ce type de bâtiment.');
  exiger(
    productionUtilisable(prod, s.carte.lieux[b.lieu]),
    'Ce lieu ne fournit pas les ressources de cette extraction.',
  );
  exiger(!b.enCours, 'Un cycle est en cours : attendez sa fin pour changer de production.');
  b.production = production;
  b.cycle = 'repos';
}

/** Règle le nombre de salariés voulus (de 0 au maximum du type). */
export function reglerSalaries(
  s: Etat,
  p: Params,
  entreprise: number,
  batiment: number,
  voulu: number,
): void {
  const b = batimentDe(s, entreprise, batiment);
  const tb = p.batiments.get(b.type);
  exiger(
    Number.isInteger(voulu) && voulu >= 0 && voulu <= (tb?.salariesMax ?? 0),
    `Salariés voulus : de 0 à ${tb?.salariesMax ?? 0}.`,
  );
  b.salariesVoulus = voulu;
  recalculerEmploi(s, p);
}

/** Achète un véhicule : type autorisé et sous son maximum, lieu compatible avec le mode ; plein de départ. */
export function acheterVehicule(
  s: Etat,
  p: Params,
  entreprise: number,
  type: string,
  lieu: number,
): Vehicule {
  const e = entrepriseDe(s, entreprise);
  const tv = p.vehicules.get(type);
  exiger(tv !== undefined, 'Type de véhicule inconnu.');
  const aut = typeDe(p, e).vehicules.find((a) => a.type === type);
  exiger(
    aut !== undefined,
    `Une entreprise de type « ${typeDe(p, e).nom} » ne peut pas posséder ce véhicule.`,
  );
  exiger(
    nbVehicules(s, entreprise, type) < aut.max,
    `Maximum atteint : ${aut.max} véhicule(s) « ${tv.nom} » pour ce type d’entreprise.`,
  );
  const l = s.carte.lieux[lieu];
  exiger(l !== undefined, 'Lieu inconnu.');
  exiger(tv.mode !== 'eau' || l.port, 'Un véhicule maritime s’achète dans un port.');
  exiger(tv.mode !== 'air' || l.aeroport, 'Un véhicule aérien s’achète dans un aéroport.');
  const prix = centimes(tv.prixAchat);
  exiger(tresorerie(s, entreprise) >= prix, 'Trésorerie insuffisante pour acheter ce véhicule.');
  payer(s, p, entreprise, compteSysteme('services'), prix, 'vehicules', `Achat : ${tv.nom}`);
  const v: Vehicule = {
    id: s.prochainIdVehicule++,
    entreprise,
    type,
    lieu,
    carburant: tv.autonomieKm * tv.consommationParKm,
    cargaison: {},
    transport: null,
    phase: 'libre',
    deplacement: null,
    prochaineFacture: s.tick + TICKS_PAR_JOUR,
    achatTick: s.tick,
    libreDepuis: s.tick,
  };
  s.vehicules.push(v);
  return v;
}

/** Vend un véhicule libre et vide : revente partielle au compte des services. */
export function vendreVehicule(s: Etat, p: Params, entreprise: number, vehicule: number): void {
  const v = s.vehicules.find((x) => x.id === vehicule && x.entreprise === entreprise);
  exiger(v !== undefined, 'Véhicule introuvable.');
  exiger(
    v.transport === null && v.deplacement === null,
    'Ce véhicule est occupé par un transport.',
  );
  exiger(Object.keys(v.cargaison).length === 0, 'Déchargez le véhicule avant de le vendre.');
  const tv = p.vehicules.get(v.type);
  s.vehicules = s.vehicules.filter((x) => x.id !== v.id);
  encaisser(
    s,
    p,
    entreprise,
    compteSysteme('services'),
    Math.round(centimes(tv?.prixAchat ?? 0) * p.revente),
    'vehicules',
    `Revente : ${tv?.nom ?? 'véhicule'}`,
  );
}

/** Don de l'administrateur : création monétaire tracée (compte système `creation`). */
export function donAdmin(s: Etat, p: Params, entreprise: number, montant: number): void {
  exiger(Number.isSafeInteger(montant) && montant > 0, 'Montant invalide.');
  entrepriseDe(s, entreprise);
  encaisser(
    s,
    p,
    entreprise,
    compteSysteme('creation'),
    montant,
    'capital',
    'Don de l’administrateur',
  );
}

/** Virement entre deux entreprises d'un même joueur. */
export function virerEntreprises(
  s: Etat,
  p: Params,
  compte: number,
  de: number,
  vers: number,
  montant: number,
): void {
  const a = entrepriseDe(s, de);
  const b = entrepriseDe(s, vers);
  exiger(
    a.proprietaire === compte && b.proprietaire === compte && compte > 0,
    'Les deux entreprises doivent appartenir au même joueur.',
  );
  exiger(de !== vers, 'Choisissez deux entreprises différentes.');
  exiger(Number.isSafeInteger(montant) && montant > 0, 'Montant invalide.');
  exiger(tresorerie(s, de) >= montant, 'Trésorerie insuffisante pour ce virement.');
  virement(s, p, de, vers, montant, 'autre', `Virement ${a.nom} → ${b.nom}`);
}

/** Valeur de revente d'un véhicule ou d'un bâtiment (centimes). */
const reventeBatiment = (p: Params, type: string): number =>
  Math.round(centimes(p.batiments.get(type)?.coutConstruction ?? 0) * p.revente);
const reventeVehicule = (p: Params, type: string): number =>
  Math.round(centimes(p.vehicules.get(type)?.prixAchat ?? 0) * p.revente);

/**
 * Valeur nette (centimes) : trésorerie + bâtiments et véhicules à leur valeur de revente + ressources au prix de
 * référence (prix de base du catalogue tant qu'il n'existe pas d'échanges, voir `prixReference`).
 */
export function valeurNette(s: Etat, p: Params, entreprise: number): number {
  let total = tresorerie(s, entreprise);
  const prix = (r: string): number => centimes(p.ressources.get(r)?.prixBase ?? 0);
  for (const b of s.batiments) {
    if (b.entreprise !== entreprise) continue;
    total += reventeBatiment(p, b.type);
    for (const [r, l] of Object.entries(b.stock)) total += Math.round(l.q * prix(r));
  }
  for (const v of s.vehicules) {
    if (v.entreprise !== entreprise) continue;
    total += reventeVehicule(p, v.type);
    for (const [r, l] of Object.entries(v.cargaison)) total += Math.round(l.q * prix(r));
  }
  return total;
}

/** Coût total (centimes) de revient des ressources d'un stock (traçabilité). */
export const coutStock = (stock: Batiment['stock']): number =>
  Object.values(stock).reduce((t, l) => t + coutLot(l), 0);

/** Facturation quotidienne : paye, coûts récurrents des bâtiments et des véhicules, frais de société. */
export function facturerJour(s: Etat, p: Params): void {
  payerSalaires(s, p);
  for (const b of s.batiments) {
    const t = p.batiments.get(b.type);
    if (t === undefined) continue;
    payer(
      s,
      p,
      b.entreprise,
      compteMenages(b.ville),
      centimes(t.coutJour),
      'batiments',
      `Coût récurrent : ${t.nom} n° ${b.id}`,
    );
  }
  for (const v of s.vehicules) {
    const t = p.vehicules.get(v.type);
    if (t === undefined) continue;
    payer(
      s,
      p,
      v.entreprise,
      compteSysteme('services'),
      centimes(t.coutJour),
      'vehicules',
      `Coût récurrent : ${t.nom} n° ${v.id}`,
    );
  }
  for (const e of s.entreprises) {
    if (e.proprietaire === 0 || e.offerte || s.tick < e.prochaineFacture) continue;
    payer(s, p, e.id, compteMenages(e.siege), centimes(p.fraisJour), 'autre', 'Frais d’entreprise');
    e.prochaineFacture += TICKS_PAR_JOUR;
  }
}

/** Vend de force les actifs d'un joueur en faillite et le remet en route avec un petit capital. */
function liquider(s: Etat, p: Params, e: Entreprise): void {
  for (const b of s.batiments.filter((x) => x.entreprise === e.id))
    encaisser(
      s,
      p,
      e.id,
      compteSysteme('services'),
      reventeBatiment(p, b.type),
      'batiments',
      'Faillite : revente de bâtiment',
    );
  for (const v of s.vehicules.filter((x) => x.entreprise === e.id))
    encaisser(
      s,
      p,
      e.id,
      compteSysteme('services'),
      reventeVehicule(p, v.type),
      'vehicules',
      'Faillite : revente de véhicule',
    );
  s.batiments = s.batiments.filter((x) => x.entreprise !== e.id);
  s.vehicules = s.vehicules.filter((x) => x.entreprise !== e.id);
  const compte = compteEntreprise(e.id);
  if (solde(s.comptes, compte) < 0)
    transferer(s.comptes, compteSysteme('faillites'), compte, -solde(s.comptes, compte));
  const cible = centimes(p.capitalFaillite);
  const manque = cible - solde(s.comptes, compte);
  if (manque > 0)
    encaisser(s, p, e.id, compteSysteme('creation'), manque, 'capital', 'Capital après faillite');
  e.deficitDepuis = null;
  e.nbFaillites += 1;
  s.compteurs.faillites += 1;
  recalculerEmploi(s, p);
  noter(s, p, e.id, 'autre', 'Faillite : actifs vendus', 0);
  notifier(
    s,
    e.proprietaire,
    'faillite',
    `${e.nom} : faillite, actifs vendus de force. Vous repartez avec ${cible / 100} €.`,
  );
}

/** Relance d'un PNJ en faillite : dettes transférées au compte « faillites », trésorerie remise à un capital, actifs conservés. */
function relancer(s: Etat, p: Params, e: Entreprise): void {
  const compte = compteEntreprise(e.id);
  const manque = centimes(p.capitalRelance) - solde(s.comptes, compte);
  if (manque > 0) transferer(s.comptes, compteSysteme('faillites'), compte, manque);
  e.deficitDepuis = null;
  e.nbFaillites += 1;
  s.compteurs.relances += 1;
  if (veutTracer(1, e.id))
    tracer(
      s,
      'entreprise',
      'relance',
      1,
      `${e.nom} : faillite, relancée avec ${p.capitalRelance} €`,
      {
        acteurId: e.id,
        gravite: 'avertissement',
        detail: { manque },
      },
    );
}

/** Faillite : trésorerie négative au-delà du délai (joueur : liquidation ; PNJ : relance). */
export function verifierFaillites(s: Etat, p: Params): void {
  for (const e of [...s.entreprises]) {
    if (tresorerie(s, e.id) >= 0) {
      e.deficitDepuis = null;
      continue;
    }
    if (e.deficitDepuis === null) {
      e.deficitDepuis = s.tick;
      notifier(
        s,
        e.proprietaire,
        'tresorerie_basse',
        `${e.nom} : trésorerie négative. Renflouez-la avant la faillite.`,
      );
      continue;
    }
    const delai = e.proprietaire > 0 ? p.faillite.joueur : p.faillite.pnj;
    if (s.tick - e.deficitDepuis < delai) continue;
    if (e.proprietaire > 0) liquider(s, p, e);
    else relancer(s, p, e);
  }
}
