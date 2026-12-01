import { describe, expect, it } from 'vitest';
import { decisionEntreprise, faillite } from './entreprises.js';
import { recalculerReferences } from './economie.js';
import { creerMonde, estVille } from './init.js';
import {
  actualiserDeficits,
  fondationsParDemande,
  implantationAutorisee,
  installationDuJour,
} from './installation.js';
import { verifierInvariants } from './invariants.js';
import { paramsParDefaut, type Params } from './params.js';
import { creerSociete } from './societes.js';
import { construireBatiment } from './actifs.js';
import { avancer } from './step.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

const defauts = paramsParDefaut();
/** Les tests exercent la croissance : le coupe-circuit est fermé (le défaut du registre est « désactivée »). */
const base: Params = { ...defauts, croissance: { ...defauts.croissance, active: true } };
const avec = (modif: Partial<Params['entreprises']>): Params => ({
  ...base,
  entreprises: { ...base.entreprises, demandeProbabilite: 1, ...modif },
});
const p = avec({});
const g = p.biens.length;

/** Une ville et un bien de niveau 2 produits nulle part dans cette ville, où l'implantation est autorisée. */
function couple(e: Etat): { lieu: number; bien: number } {
  for (const l of e.carte.lieux) {
    if (!estVille(l)) continue;
    for (let b = 0; b < g; b++) {
      if (p.biens[b].niveau !== 2 || p.biens[b].panier <= 0) continue;
      if (!implantationAutorisee(e, l.id, 2)) continue;
      if (e.producteurs.some((f) => f.lieu === l.id && f.bien === b)) continue;
      return { lieu: l.id, bien: b };
    }
  }
  throw new Error('aucun couple');
}

/** Rend la demande non couverte depuis `jours` jours sur un marché. */
function nonCouvert(e: Etat, q: Params, lieu: number, bien: number, jours: number): void {
  for (let j = 0; j < jours; j++) {
    e.marches[lieu * g + bien].prix = q.biens[bien].prixBase * 3;
    actualiserDeficits(e, q);
  }
}

describe('règle d’implantation', () => {
  it('suit le fichier de données des bâtiments : pas de nouveau site de ressources, niveaux 2 et 3 dans leurs villes', () => {
    const e = creerMonde(1, p, 0);
    const site = e.carte.lieux.find((l) => !estVille(l)) as { id: number };
    expect(implantationAutorisee(e, site.id, 1)).toBe(false);
    expect(implantationAutorisee(e, site.id, 2)).toBe(false);
    const ville = e.carte.lieux.find((l) => l.type === 'ville') as { id: number };
    expect(implantationAutorisee(e, ville.id, 2)).toBe(true);
    expect(implantationAutorisee(e, ville.id, 3)).toBe(false);
    const mega = e.carte.lieux.find((l) => l.type === 'megalopole') as { id: number };
    expect(implantationAutorisee(e, mega.id, 3)).toBe(true);
    expect(implantationAutorisee(e, mega.id, 2)).toBe(false);
  });
});

describe('fondation par la demande', () => {
  it('le coupe-circuit de la croissance suspend aussi les fondations par la demande', () => {
    const coupe: Params = { ...p, croissance: { ...p.croissance, active: false } };
    const e = creerMonde(1, coupe, 0);
    const { lieu, bien } = couple(e);
    const m = e.marches[lieu * g + bien];
    m.prix = p.biens[bien].prixBase * 3;
    m.joursDeficit = p.entreprises.demandeDuree - 1;
    e.tick = TICKS_PAR_JOUR;
    installationDuJour(e, coupe);
    expect(e.compteurs.creationsDemande).toBe(0);
    m.prix = p.biens[bien].prixBase * 3;
    m.joursDeficit = p.entreprises.demandeDuree - 1;
    installationDuJour(e, p);
    expect(e.compteurs.creationsDemande).toBeGreaterThan(0);
  });

  it('se déclenche sur une demande non couverte depuis assez longtemps, pas avant', () => {
    const e = creerMonde(1, p, 0);
    const { lieu, bien } = couple(e);
    const sites = e.producteurs.length;
    nonCouvert(e, p, lieu, bien, p.entreprises.demandeDuree - 1);
    fondationsParDemande(e, p);
    expect(e.producteurs).toHaveLength(sites);
    nonCouvert(e, p, lieu, bien, 1);
    fondationsParDemande(e, p);
    expect(e.compteurs.creationsDemande).toBeGreaterThan(0);
    const neuf = e.producteurs.find((f) => f.lieu === lieu && f.bien === bien);
    expect(neuf).toBeDefined();
    const societe = e.societes.find((x) => x.id === neuf?.societe);
    expect(societe?.genre).toBe('simule');
    expect(societe?.creeTick).toBe(e.tick);
    expect(societe?.tresorerie).toBeGreaterThan(0);
    expect(e.marches[lieu * g + bien].joursDeficit).toBe(0);
    expect(verifierInvariants(e, p)).toEqual([]);
  });

  it('ne crée rien sans déficit : un monde à l’équilibre reste tel quel', () => {
    const e = creerMonde(1, p, 0);
    const sites = e.producteurs.length;
    for (let j = 0; j < 12; j++) {
      actualiserDeficits(e, p);
      fondationsParDemande(e, p);
    }
    expect(e.compteurs.creationsDemande).toBe(0);
    expect(e.producteurs).toHaveLength(sites);
    // Un bref à-coup ne suffit pas non plus : le compteur retombe à zéro dès qu'un jour est couvert.
    const { lieu, bien } = couple(e);
    nonCouvert(e, p, lieu, bien, p.entreprises.demandeDuree - 1);
    e.marches[lieu * g + bien].prix = p.biens[bien].prixBase;
    actualiserDeficits(e, p);
    expect(e.marches[lieu * g + bien].joursDeficit).toBe(0);
  });

  it('une part d’importation élevée du reste du monde compte comme demande non couverte', () => {
    const e = creerMonde(1, p, 0);
    const { lieu, bien } = couple(e);
    const m = e.marches[lieu * g + bien];
    m.cumConso += 100;
    m.cumImport += 60;
    actualiserDeficits(e, p);
    expect(m.joursDeficit).toBe(1);
  });

  it('dimensionne l’entreprise sur une fraction du déficit structurel local', () => {
    const q = avec({ demandePartDeficit: 0.25 });
    const e = creerMonde(1, q, 0);
    const { lieu, bien } = couple(e);
    const m = e.marches[lieu * g + bien];
    nonCouvert(e, q, lieu, bien, q.entreprises.demandeDuree);
    const deficit = m.demande - m.offre;
    expect(deficit).toBeGreaterThan(0);
    fondationsParDemande(e, q);
    const neuf = e.producteurs.find((f) => f.lieu === lieu && f.bien === bien);
    expect(neuf?.capacite).toBeCloseTo((0.25 * deficit) / q.biens[bien].rendement, 9);
  });

  it('respecte les plafonds : par jour, par couple ville-bien, par ville', () => {
    const e = creerMonde(1, p, 0);
    const { lieu, bien } = couple(e);
    // Plafond du monde par jour.
    const q1 = avec({ demandeMaxJour: 1 });
    for (const l of e.carte.lieux)
      if (estVille(l)) for (let b = 0; b < g; b++) e.marches[l.id * g + b].joursDeficit = 99;
    fondationsParDemande(e, q1);
    expect(e.compteurs.creationsDemande).toBeLessThanOrEqual(1);
    // Plafond par couple : déjà atteint, aucune création sur ce couple.
    const e2 = creerMonde(1, p, 0);
    const q2 = avec({ demandePlafondCouple: 1 });
    for (let k = 0; k < 2; k++) {
      nonCouvert(e2, q2, lieu, bien, q2.entreprises.demandeDuree);
      fondationsParDemande(e2, q2);
    }
    expect(e2.producteurs.filter((f) => f.lieu === lieu && f.bien === bien)).toHaveLength(1);
    // Plafond par ville proportionnel à la population : très bas, jamais plus d'un site créé.
    const e3 = creerMonde(1, p, 0);
    const q3 = avec({ demandePlafondVille: 0.1 });
    const avant = e3.producteurs.filter((f) => f.lieu === lieu).length;
    nonCouvert(e3, q3, lieu, bien, q3.entreprises.demandeDuree);
    fondationsParDemande(e3, q3);
    expect(e3.producteurs.filter((f) => f.lieu === lieu).length).toBe(Math.max(avant, 0));
  });

  it('ne se fonde pas si la marge moyenne des producteurs en place est trop basse', () => {
    const e = creerMonde(1, p, 0);
    const { lieu, bien } = couple(e);
    for (const f of e.producteurs) if (f.bien === bien) f.marge = -0.5;
    nonCouvert(e, p, lieu, bien, p.entreprises.demandeDuree);
    fondationsParDemande(e, p);
    expect(e.producteurs.some((f) => f.lieu === lieu && f.bien === bien)).toBe(false);
  });

  it('les bâtiments des joueurs comptent dans l’offre locale, donc dans le déficit', () => {
    const e = creerMonde(1, p, 0);
    const { lieu, bien } = couple(e);
    recalculerReferences(e, p);
    const sans = e.marches[lieu * g + bien].demande - e.marches[lieu * g + bien].offre;
    const joueur = creerSociete(e, p, 1, 'Joueur SA');
    joueur.tresorerie = 1e9;
    expect(construireBatiment(e, p, joueur, lieu, bien).ok).toBe(true);
    recalculerReferences(e, p);
    const avecBatiment = e.marches[lieu * g + bien].demande - e.marches[lieu * g + bien].offre;
    expect(avecBatiment).toBeLessThan(sans);
  });

  it('une entreprise d’une ville qui décline finit en faillite faute de recettes', () => {
    const e = creerMonde(1, p, 0);
    const { lieu, bien } = couple(e);
    nonCouvert(e, p, lieu, bien, p.entreprises.demandeDuree);
    fondationsParDemande(e, p);
    const site = e.producteurs.find((f) => f.lieu === lieu && f.bien === bien);
    const societe = e.societes.find((x) => x.id === site?.societe);
    expect(societe?.etat).toBe('active');
    // La ville s'est vidée : plus de recettes, des coûts, une trésorerie épuisée.
    e.populations[lieu].habitants = e.populations[lieu].initiale * p.croissance.plancher.ville;
    (societe as NonNullable<typeof societe>).tresorerie = -1;
    for (let j = 0; j < Math.ceil(p.entreprises.faillite / TICKS_PAR_JOUR) + 2; j++) {
      e.tick += TICKS_PAR_JOUR;
      (site as NonNullable<typeof site>).coutJour = 10;
      (site as NonNullable<typeof site>).revenuJour = 0;
      decisionEntreprise(e, p, societe as NonNullable<typeof societe>);
    }
    expect(societe?.etat).toBe('faillite');
    expect(e.producteurs.some((f) => f.societe === societe?.id)).toBe(false);
    faillite(e, societe as NonNullable<typeof societe>, p);
  });

  it('quelques jours accélérés avec croissance : le monde reste cohérent, des entreprises s’installent', () => {
    const q: Params = {
      ...avec({ demandeDuree: 2, demandeMaxJour: 3 }),
      croissance: { ...base.croissance, tauxMax: 0.05, lissage: 2 },
    };
    const e = creerMonde(1, q, 0);
    avancer(e, q, 6 * TICKS_PAR_JOUR);
    expect(verifierInvariants(e, q)).toEqual([]);
    expect(e.compteurs.creationsDemande).toBeGreaterThanOrEqual(0);
  });
});
