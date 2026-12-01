import { describe, expect, it } from 'vitest';
import { INDEX_BIENS } from '@magnatte/shared';
import {
  appliquerCommande,
  MONTANT_ADMIN_MAX,
  type Action,
  type ResultatCommande,
} from './commandes.js';
import { creerMonde, estVille } from './init.js';
import { fixerPrix } from './marche.js';
import { verifierInvariants } from './invariants.js';
import { paramsSansTransport } from './params.js';
import { indexTrajet, trajetsDe } from './routes.js';
import { societesDe, creerSociete, valeurNette } from './societes.js';
import { step } from './step.js';
import { TICKS_PAR_JOUR, type Etat } from './types.js';

const p = paramsSansTransport();
const ORIGINE = Date.UTC(2026, 0, 1);
const BIEN = INDEX_BIENS['vetements'];
const COMPTE = 1;

interface Decor {
  s: Etat;
  /** Ville de départ, ville d'arrivée reliée par la route, ville d'une autre masse. */
  a: number;
  b: number;
  autreMasse: number;
  societe: number;
}

function decor(): Decor {
  const s = creerMonde(1, p, ORIGINE);
  const n = s.carte.lieux.length;
  const villes = s.carte.lieux.filter(estVille);
  const table = trajetsDe(s.carte).trajets;
  const a = villes[0];
  const b = villes.find((v) => v.id !== a.id && table[indexTrajet(n, a.id, v.id, 'route')] != null);
  const autre = villes.find((v) => v.masse !== a.masse);
  if (b === undefined || autre === undefined) throw new Error('Carte de test inadaptée.');
  const societe = creerSociete(s, p, COMPTE, 'Test');
  return { s, a: a.id, b: b.id, autreMasse: autre.id, societe: societe.id };
}

const g = p.biens.length;
const agir = (s: Etat, action: Action, compte = COMPTE, admin = false): ResultatCommande =>
  appliquerCommande(s, p, { tick: s.tick, compte, admin, action });
const reussi = (r: ResultatCommande): Extract<ResultatCommande, { ok: true }> => {
  if (!r.ok) throw new Error(`Refus inattendu : ${r.erreur}`);
  return r;
};
const erreur = (r: ResultatCommande): string => (r.ok ? 'aucune erreur' : r.erreur);
const marche = (s: Etat, lieu: number) => s.marches[lieu * g + BIEN];
const tresorerie = (d: Decor): number =>
  (societesDe(d.s, COMPTE)[0] as { tresorerie: number }).tresorerie;

function camionLoue(d: Decor, lieu = d.a): number {
  return reussi(agir(d.s, { type: 'louer_vehicule', societe: d.societe, lieu, mode: 'route' }))
    .vehicule as number;
}

describe('société et capital', () => {
  it('offre une société avec le capital de départ et une première ligne d’historique', () => {
    const d = decor();
    const x = societesDe(d.s, COMPTE)[0];
    expect(x.tresorerie).toBe(p.capitalDepart);
    expect(x.historique).toHaveLength(1);
    expect(x.historique[0].montant).toBe(p.capitalDepart);
  });

  it('limite l’historique au nombre de lignes fixé par la variable', () => {
    const d = decor();
    for (let i = 0; i < p.historiqueMax + 10; i++)
      reussi(agir(d.s, { type: 'donner_argent', societe: d.societe, montant: 1 }, COMPTE, true));
    expect(societesDe(d.s, COMPTE)[0].historique).toHaveLength(p.historiqueMax);
  });
});

describe('location, achat et restitution de camions', () => {
  it('loue un camion dans une ville : le premier jour est payé tout de suite', () => {
    const d = decor();
    const id = camionLoue(d);
    expect(tresorerie(d)).toBe(p.capitalDepart - p.vehicule.route.locationJour);
    const v = d.s.vehicules.find((x) => x.id === id);
    expect(v?.lieu).toBe(d.a);
    expect(v?.acquisition).toBe('location');
  });

  it('refuse un lieu qui n’est pas une ville, une trésorerie insuffisante et la société d’autrui', () => {
    const d = decor();
    const site = d.s.carte.lieux.find((l) => !estVille(l));
    expect(
      erreur(
        agir(d.s, {
          type: 'louer_vehicule',
          societe: d.societe,
          lieu: site?.id ?? 0,
          mode: 'route',
        }),
      ),
    ).toMatch(/ville/);
    expect(
      erreur(
        agir(d.s, { type: 'louer_vehicule', societe: d.societe, lieu: d.a, mode: 'route' }, 2),
      ),
    ).toMatch(/ne vous appartient pas/);
    societesDe(d.s, COMPTE)[0].tresorerie = p.vehicule.route.prixAchat - 1;
    expect(
      erreur(agir(d.s, { type: 'acheter_vehicule', societe: d.societe, lieu: d.a, mode: 'route' })),
    ).toMatch(/Trésorerie insuffisante/);
  });

  it('achète un camion puis le revend à la valeur de revente ; rend un camion loué', () => {
    const d = decor();
    const achete = reussi(
      agir(d.s, { type: 'acheter_vehicule', societe: d.societe, lieu: d.a, mode: 'route' }),
    );
    const apresAchat = tresorerie(d);
    expect(apresAchat).toBe(p.capitalDepart - p.vehicule.route.prixAchat);
    expect(
      erreur(agir(d.s, { type: 'rendre_vehicule', vehicule: achete.vehicule as number })),
    ).toMatch(/revendez-le/);
    reussi(agir(d.s, { type: 'revendre_vehicule', vehicule: achete.vehicule as number }));
    expect(tresorerie(d)).toBeCloseTo(
      apresAchat + p.vehicule.route.prixAchat * p.vehicule.route.revente,
      2,
    );
    expect(d.s.vehicules).toHaveLength(0);
    const loue = camionLoue(d);
    expect(erreur(agir(d.s, { type: 'revendre_vehicule', vehicule: loue }))).toMatch(/rendez-le/);
    reussi(agir(d.s, { type: 'rendre_vehicule', vehicule: loue }));
    expect(d.s.vehicules).toHaveLength(0);
  });

  it('ne rend pas un camion chargé ou en route', () => {
    const d = decor();
    const id = camionLoue(d);
    reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 5 }),
    );
    expect(erreur(agir(d.s, { type: 'rendre_vehicule', vehicule: id }))).toMatch(/chargé/);
    reussi(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.b }));
    expect(erreur(agir(d.s, { type: 'rendre_vehicule', vehicule: id }))).toMatch(/en route/);
  });
});

describe('achat et vente avec impact immédiat sur le prix', () => {
  it('achète : le stock baisse, le prix monte tout de suite, la marchandise entre dans le camion', () => {
    const d = decor();
    const id = camionLoue(d);
    const { stock, prix } = { ...marche(d.s, d.a) };
    const tresoAvant = tresorerie(d);
    const r = reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 10 }),
    );
    expect(marche(d.s, d.a).stock).toBeCloseTo(stock - 10, 6);
    expect(marche(d.s, d.a).prix).toBeGreaterThan(prix);
    expect(d.s.vehicules[0].cargaison?.quantite).toBe(10);
    expect(tresorerie(d)).toBeCloseTo(tresoAvant + r.montant, 2);
    expect(-r.montant).toBeGreaterThan(prix * 10);
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('le prix monte à chaque achat : pas de quantité illimitée au même prix', () => {
    const d = decor();
    const a = camionLoue(d);
    const b = camionLoue(d);
    const premier = -reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: a }, bien: BIEN, quantite: 20 }),
    ).montant;
    const second = -reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: b }, bien: BIEN, quantite: 20 }),
    ).montant;
    expect(second).toBeGreaterThan(premier);
  });

  it('vend : le stock monte, le prix baisse, la trésorerie augmente ; achat puis vente au même endroit = aucun gain', () => {
    const d = decor();
    const id = camionLoue(d);
    const prixInitial = marche(d.s, d.a).prix;
    const stockInitial = marche(d.s, d.a).stock;
    const depense = -reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 15 }),
    ).montant;
    const recette = reussi(
      agir(d.s, { type: 'vendre', source: { type: 'vehicule', id: id }, bien: BIEN, quantite: 15 }),
    ).montant;
    expect(recette).toBeCloseTo(depense, 1);
    expect(marche(d.s, d.a).prix).toBeCloseTo(prixInitial, 6);
    expect(marche(d.s, d.a).stock).toBeCloseTo(stockInitial, 6);
    expect(d.s.vehicules[0].cargaison).toBeNull();
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('vend une partie de la cargaison', () => {
    const d = decor();
    const id = camionLoue(d);
    reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 10 }),
    );
    reussi(
      agir(d.s, { type: 'vendre', source: { type: 'vehicule', id: id }, bien: BIEN, quantite: 4 }),
    );
    expect(d.s.vehicules[0].cargaison?.quantite).toBe(6);
    expect(
      erreur(
        agir(d.s, {
          type: 'vendre',
          source: { type: 'vehicule', id: id },
          bien: BIEN,
          quantite: 7,
        }),
      ),
    ).toMatch(/ne contient que/);
  });

  it('refuse : stock local dépassé, capacité du camion, trésorerie, autre bien, quantité invalide', () => {
    const d = decor();
    const id = camionLoue(d);
    const acheter = (quantite: number, bien = BIEN) =>
      erreur(agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien, quantite }));
    marche(d.s, d.a).stock = 3;
    expect(acheter(4)).toMatch(/Stock local insuffisant/);
    marche(d.s, d.a).stock = 1e6;
    expect(acheter(p.capacite.route / p.biens[BIEN].volume + 1)).toMatch(/Capacité du véhicule/);
    societesDe(d.s, COMPTE)[0].tresorerie = 1;
    expect(acheter(10)).toMatch(/Trésorerie insuffisante/);
    societesDe(d.s, COMPTE)[0].tresorerie = 1e6;
    expect(acheter(0)).toMatch(/Quantité invalide/);
    expect(acheter(1, 9999)).toMatch(/Bien inconnu/);
    reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 2 }),
    );
    expect(acheter(1, INDEX_BIENS['ble'])).toMatch(/déjà chargé/);
  });

  it('refuse d’acheter ou de vendre pour un véhicule d’autrui', () => {
    const d = decor();
    const id = camionLoue(d);
    expect(
      erreur(
        agir(
          d.s,
          { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 1 },
          2,
        ),
      ),
    ).toMatch(/ne vous appartient pas/);
    expect(
      erreur(
        agir(d.s, {
          type: 'vendre',
          source: { type: 'vehicule', id: id },
          bien: BIEN,
          quantite: 1,
        }),
      ),
    ).toMatch(/vide/);
  });

  it('refuse une commande qui n’est pas datée du tick courant', () => {
    const d = decor();
    const r = appliquerCommande(d.s, p, {
      tick: d.s.tick - 1,
      compte: COMPTE,
      admin: false,
      action: { type: 'louer_vehicule', societe: d.societe, lieu: d.a, mode: 'route' },
    });
    expect(erreur(r)).toMatch(/périmée/);
  });
});

describe('déplacement', () => {
  it('fait avancer le camion tick par tick jusqu’à l’arrivée, sans le rediriger en route', () => {
    const d = decor();
    const id = camionLoue(d);
    const r = reussi(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.b }));
    const v = d.s.vehicules[0];
    expect(v.expedition).not.toBeNull();
    expect(v.ordres).toEqual([{ type: 'aller', destination: d.b }]);
    expect(erreur(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.a }))).toMatch(
      /redirigé/,
    );
    const duree = (r.arrivee as number) - d.s.tick;
    expect(duree).toBeGreaterThan(0);
    for (let i = 0; i < duree - 1; i++) step(d.s, p);
    expect(d.s.vehicules[0].lieu).toBe(d.a);
    step(d.s, p);
    expect(d.s.vehicules[0].lieu).toBe(d.b);
    expect(d.s.vehicules[0].expedition).toBeNull();
    expect(d.s.vehicules[0].statut).toBe('arret');
    expect(d.s.chargeLiaisons.every((c) => c < 1e-9)).toBe(true);
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });

  it('compte dans la capacité des liaisons pendant le trajet et refuse si une route est saturée', () => {
    const d = decor();
    const id = camionLoue(d);
    reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 10 }),
    );
    reussi(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.b }));
    expect(d.s.chargeLiaisons.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);

    const e = decor();
    const idE = camionLoue(e);
    reussi(
      agir(e.s, {
        type: 'acheter',
        cible: { type: 'vehicule', id: idE },
        bien: BIEN,
        quantite: 10,
      }),
    );
    e.s.chargeLiaisons.fill(1e12);
    expect(erreur(agir(e.s, { type: 'deplacer', vehicule: idE, destination: e.b }))).toMatch(
      /saturées/,
    );
    expect(e.s.vehicules[0].expedition).toBeNull();
  });

  it('refuse sans route, vers le lieu courant ou vers un lieu inconnu', () => {
    const d = decor();
    const id = camionLoue(d);
    expect(
      erreur(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.autreMasse })),
    ).toMatch(/Aucune route/);
    expect(erreur(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.a }))).toMatch(/déjà/);
    expect(erreur(agir(d.s, { type: 'deplacer', vehicule: id, destination: 999 }))).toMatch(
      /inconnue/,
    );
  });

  it('cycle complet : acheter en A, transporter, vendre en B, trésorerie et prix mis à jour', () => {
    const d = decor();
    const id = camionLoue(d);
    // Écart de prix artificiel entre A (bas) et B (haut), pour tester la mécanique et non l'équilibrage.
    fixerPrix(d.s, p, d.a, BIEN, 0.8);
    fixerPrix(d.s, p, d.b, BIEN, 1.4);
    const prixB = marche(d.s, d.b).prix;
    reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 40 }),
    );
    const r = reussi(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.b }));
    while (d.s.tick < (r.arrivee as number)) step(d.s, p);
    const vente = reussi(
      agir(d.s, { type: 'vendre', source: { type: 'vehicule', id: id }, bien: BIEN, quantite: 40 }),
    );
    expect(marche(d.s, d.b).prix).toBeLessThan(prixB);
    expect(vente.montant).toBeGreaterThan(0);
    expect(tresorerie(d)).toBeGreaterThan(p.capitalDepart - p.vehicule.route.locationJour);
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });
});

describe('coûts récurrents', () => {
  it('débite la location chaque jour et l’entretien d’un camion acheté', () => {
    const d = decor();
    camionLoue(d);
    reussi(agir(d.s, { type: 'acheter_vehicule', societe: d.societe, lieu: d.a, mode: 'route' }));
    const avant = tresorerie(d);
    for (let i = 0; i < TICKS_PAR_JOUR; i++) step(d.s, p);
    expect(tresorerie(d)).toBeCloseTo(
      avant - p.vehicule.route.locationJour - p.vehicule.route.entretienJour,
      2,
    );
    expect(d.s.vehicules).toHaveLength(2);
  });

  it('reprend le véhicule si la trésorerie ne suffit pas : trajet annulé, cargaison perdue, monde cohérent', () => {
    const d = decor();
    const id = camionLoue(d);
    while (d.s.tick < TICKS_PAR_JOUR - 2) step(d.s, p);
    reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 10 }),
    );
    reussi(agir(d.s, { type: 'deplacer', vehicule: id, destination: d.b }));
    expect(d.s.vehicules[0].expedition).not.toBeNull();
    societesDe(d.s, COMPTE)[0].tresorerie = p.vehicule.route.locationJour - 1;
    for (let i = 0; i < 3; i++) step(d.s, p);
    expect(d.s.vehicules).toHaveLength(0);
    expect(d.s.expeditions.filter((e) => e.vehicule !== null)).toHaveLength(0);
    expect(societesDe(d.s, COMPTE)[0].historique.at(-1)?.libelle).toMatch(/repris/);
    const attendue = d.s.chargeLiaisons.map(() => 0);
    for (const e of d.s.expeditions) for (const l of e.liaisons) attendue[l] += e.charge;
    d.s.chargeLiaisons.forEach((c, i) => expect(c).toBeCloseTo(attendue[i], 6));
    expect(verifierInvariants(d.s, p)).toEqual([]);
  });
});

describe('valeur nette et administration', () => {
  it('compte trésorerie, camions achetés à leur revente et cargaison au prix local', () => {
    const d = decor();
    const x = societesDe(d.s, COMPTE)[0];
    expect(valeurNette(d.s, p, x)).toBe(p.capitalDepart);
    const id = reussi(
      agir(d.s, { type: 'acheter_vehicule', societe: d.societe, lieu: d.a, mode: 'route' }),
    ).vehicule as number;
    reussi(
      agir(d.s, { type: 'acheter', cible: { type: 'vehicule', id: id }, bien: BIEN, quantite: 10 }),
    );
    const attendu =
      x.tresorerie +
      p.vehicule.route.prixAchat * p.vehicule.route.revente +
      10 * marche(d.s, d.a).prix;
    expect(valeurNette(d.s, p, x)).toBeCloseTo(attendu, 2);
  });

  it('l’admin se donne de l’argent ; un joueur ne le peut pas ; montant borné', () => {
    const d = decor();
    const don = (montant: number, admin: boolean) =>
      agir(d.s, { type: 'donner_argent', societe: d.societe, montant }, COMPTE, admin);
    expect(erreur(don(1000, false))).toMatch(/administrateurs/);
    reussi(don(1_000_000, true));
    expect(tresorerie(d)).toBe(p.capitalDepart + 1_000_000);
    expect(erreur(don(-5, true))).toMatch(/invalide/);
    expect(erreur(don(MONTANT_ADMIN_MAX + 1, true))).toMatch(/invalide/);
  });
});

describe('simulation avec des véhicules de joueurs', () => {
  it('garde les invariants sur plusieurs jours avec des camions en circulation', () => {
    const d = decor();
    const ids = [camionLoue(d), camionLoue(d)];
    for (const id of ids)
      reussi(
        agir(d.s, {
          type: 'acheter',
          cible: { type: 'vehicule', id: id },
          bien: BIEN,
          quantite: 20,
        }),
      );
    reussi(agir(d.s, { type: 'deplacer', vehicule: ids[0], destination: d.b }));
    societesDe(d.s, COMPTE)[0].tresorerie = 1e6;
    for (let i = 0; i < 3 * TICKS_PAR_JOUR; i++) step(d.s, p);
    expect(verifierInvariants(d.s, p)).toEqual([]);
    expect(JSON.parse(JSON.stringify(d.s))).toEqual(d.s);
  });
});
