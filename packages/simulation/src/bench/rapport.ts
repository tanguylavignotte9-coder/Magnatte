import type { ResultatBanc } from './lancer.js';
import { MODES } from '../types.js';
import type { MetriquesGraine } from './metriques.js';

/** Critères larges d'un monde stable et jouable (l'équilibrage est grossier, pas optimal). */
export interface Criteres {
  famineDurableMax: number;
  horsBornesMax: number;
  introuvableDurableMax: number;
  /** Écart d'arbitrage exploitable (marge nette du transport, pondérée par le volume échangeable) : 95e centile. */
  arbitrageP95Max: number;
  opportunitesMin: number;
  resteDuMondeMax: number;
  volatiliteMin: number;
  volatiliteMax: number;
  /** Fourchette de l'impact d'un camion plein sur le prix du marché médian. */
  impactCamionMin: number;
  impactCamionMax: number;
  /** Flotte des négociants : variation relative maximale sur le dernier tiers de la période (la flotte se stabilise). */
  variationFlotteMax: number;
  /** Vagues d'entrées-sorties : changements de sens hebdomadaires de la flotte (seconde moitié). */
  inversionsFlotteMax: number;
  /** Faillites de négociants rapportées aux négociants ayant existé. */
  faillitesNegociantsMax: number;
  /** Ordres bloqués rapportés aux voyages décidés. */
  refusNegociantsMax: number;
  /** Prix collés aux bornes : marchés ordinaires (cumul plafond + plancher), puis marchés minces et sites de ressources (borne large). */
  saturationOrdinaireMax: number;
  saturationLargeMax: number;
  /** Carburant : part des jours où son prix moyen est près du plafond. */
  carburantPlafondMax: number;
  /** Carburant : prix relatif médian maximal sur chaque masse terrestre (en multiple du prix de base). */
  carburantMedianMax: number;
  /** Faillites de producteurs rapportées aux producteurs ayant existé. */
  faillitesProducteursMax: number;
  /** Part du temps où les camions des négociants sont à l'arrêt (sans affaire). */
  arretMax: number;
  /** Kilomètres à vide (repositionnements) rapportés aux kilomètres décidés. */
  kmVideMax: number;
  /** Cycle faillites-fondations : fondations de négociants par semaine sur la seconde moitié, rapportées à la flotte de départ. */
  fondationsSemaineMax: number;
  /** 95e centile de l'oscillation horaire des prix (voir `MetriquesGraine.oscillation`). */
  oscillationP95Max: number;
  /** Croissance annuelle équivalente des villes : plus forte hausse et plus forte baisse admises (croissance lente). */
  croissanceAnnuelleMax: number;
  declinAnnuelMax: number;
  /** Entreprises simulées de production à la fin, rapportées au départ : pas d'explosion. */
  entreprisesCroissanceMax: number;
  /** Entreprises de production à la fin, rapportées au départ : les producteurs ne disparaissent pas. */
  entreprisesDecroissanceMin: number;
}

export const CRITERES: Criteres = {
  famineDurableMax: 0,
  horsBornesMax: 0,
  introuvableDurableMax: 0,
  arbitrageP95Max: 0.6,
  opportunitesMin: 0.05,
  resteDuMondeMax: 0.03,
  volatiliteMin: 0.01,
  volatiliteMax: 0.06,
  impactCamionMin: 0.01,
  impactCamionMax: 0.03,
  variationFlotteMax: 0.1,
  inversionsFlotteMax: 2,
  faillitesNegociantsMax: 0.3,
  refusNegociantsMax: 0.1,
  saturationOrdinaireMax: 0.05,
  saturationLargeMax: 0.3,
  carburantPlafondMax: 0.05,
  carburantMedianMax: 1.5,
  faillitesProducteursMax: 0.15,
  arretMax: 0.75,
  kmVideMax: 0.5,
  fondationsSemaineMax: 0.03,
  oscillationP95Max: 0.02,
  croissanceAnnuelleMax: 0.6,
  declinAnnuelMax: 0.25,
  entreprisesCroissanceMax: 1.6,
  entreprisesDecroissanceMin: 0.9,
};

export interface Verdict {
  libelle: string;
  ok: boolean;
  valeur: string;
}

const totalFlotte = (f: Record<string, number>): number =>
  Object.values(f).reduce((a, b) => a + b, 0);
const pct = (x: number): string => `${(x * 100).toFixed(1)} %`;
const nombre = (x: number): string => x.toFixed(3);

const saturation = (m: MetriquesGraine, classe: string): number => {
  const k = m.prix.classes.find((x) => x.classe === classe);
  return k === undefined ? 0 : k.haute + k.basse;
};
const classesTexte = (m: MetriquesGraine, classe: string): string => {
  const k = m.prix.classes.find((x) => x.classe === classe);
  return k === undefined
    ? '-'
    : `${k.marches} marchés, plafond ${pct(k.haute)}, plancher ${pct(k.basse)}`;
};

/** Fondations de négociants par semaine et par véhicule de départ, sur la seconde moitié de la période. */
const fondationsFinales = (m: MetriquesGraine): number => {
  const s = m.negociants.cycle.naissancesSemaine;
  const moitie = s.slice(Math.floor(s.length / 2));
  const depart = Math.max(1, totalFlotte(m.negociants.flotteInitiale));
  return moitie.length > 0 ? moitie.reduce((a, b) => a + b, 0) / moitie.length / depart : 0;
};

export function evaluer(m: MetriquesGraine, c: Criteres = CRITERES): Verdict[] {
  return [
    {
      libelle: 'Aucune famine durable',
      ok: m.famine.durables <= c.famineDurableMax,
      valeur: `${m.famine.durables} marché(s), pire série ${m.famine.pireSerie} j`,
    },
    {
      libelle: 'Prix dans les bornes',
      ok: m.prix.horsBornes <= c.horsBornesMax,
      valeur: `${m.prix.horsBornes} dépassement(s)`,
    },
    {
      libelle: 'Aucun bien durablement introuvable',
      ok: m.introuvables.durables <= c.introuvableDurableMax,
      valeur: `${m.introuvables.durables} marché(s), pire série ${m.introuvables.pireSerie} j`,
    },
    {
      libelle: 'Écart d’arbitrage exploitable borné',
      ok: m.arbitrage.p95 <= c.arbitrageP95Max,
      valeur: `médiane ${pct(m.arbitrage.mediane)}, 95e centile ${pct(m.arbitrage.p95)} (marge nette du transport, au moins une cargaison)`,
    },
    {
      libelle: 'Des occasions d’arbitrage existent',
      ok: m.arbitrage.partOpportunites >= c.opportunitesMin,
      valeur: `${pct(m.arbitrage.partOpportunites)} des jours-biens (${pct(m.arbitrage.partSansPaire)} sans paire exploitable)`,
    },
    {
      libelle: 'Reste du monde marginal',
      ok: m.resteDuMonde.partImports <= c.resteDuMondeMax,
      valeur: `importations = ${pct(m.resteDuMonde.partImports)} de la consommation (carburant ${pct(m.resteDuMonde.parBien.find((b) => b.id === 'carburant')?.partImports ?? 0)})`,
    },
    {
      libelle: 'Prix du carburant éloigné du plafond',
      ok: m.carburant.partJoursAuPlafond <= c.carburantPlafondMax,
      valeur: `prix relatif médian ${m.carburant.prixRelatifMedian.toFixed(2)} ×, 95e centile ${m.carburant.prixRelatifP95.toFixed(2)} ×, ${pct(m.carburant.partJoursAuPlafond)} des jours près du plafond`,
    },
    {
      libelle: 'Importations du reste du monde sous le seuil, chaque bien, chaque masse terrestre',
      ok: m.masses.every((x) => x.importMax.valeur <= c.resteDuMondeMax),
      valeur: m.masses
        .map((x) => `masse ${x.masse} : pire ${x.importMax.id} ${pct(x.importMax.valeur)}`)
        .join(' ; '),
    },
    {
      libelle: 'Carburant sous 1,5 × son prix de base sur chaque masse terrestre',
      ok: m.masses.every((x) => x.carburantMedian <= c.carburantMedianMax),
      valeur: m.masses
        .map(
          (x) =>
            `masse ${x.masse} : médian ${x.carburantMedian.toFixed(2)} ×, 95e centile ${x.carburantP95.toFixed(2)} ×`,
        )
        .join(' ; '),
    },
    {
      libelle: 'Volatilité quotidienne entre 1 et 6 %',
      ok: m.volatilite.moyenne >= c.volatiliteMin && m.volatilite.moyenne <= c.volatiliteMax,
      valeur: `variation moyenne ${pct(m.volatilite.moyenne)} par jour`,
    },
    {
      libelle: 'Pas d’oscillation excessive des prix',
      ok: m.oscillation.p95 <= c.oscillationP95Max,
      valeur: `95e centile ${pct(m.oscillation.p95)} (pire : ${m.oscillation.pire.id}, ${pct(m.oscillation.pire.valeur)})`,
    },
    {
      libelle: 'Un camion plein déplace le prix de 1 à 3 %',
      ok: m.impactCamion >= c.impactCamionMin && m.impactCamion <= c.impactCamionMax,
      valeur: `${pct(m.impactCamion)} sur le marché médian`,
    },
    {
      libelle: 'Faillites de producteurs bornées',
      ok: m.entreprises.partFaillites < c.faillitesProducteursMax,
      valeur: `${m.entreprises.faillites} faillite(s), ${m.entreprises.creations} fondation(s), ${pct(m.entreprises.partFaillites)} des entreprises`,
    },
    ...[
      {
        libelle: 'Flotte des négociants stabilisée',
        // Une flotte qui suit la demande d'une population en croissance n'est pas instable (décision 038).
        ok:
          m.negociants.variationFlotte <=
          Math.max(c.variationFlotteMax, m.population.actif ? m.population.variation30 : 0),
        valeur: `${m.negociants.flotteTrajectoire.join(' → ') || '-'} (variation ${pct(m.negociants.variationFlotte)} sur les 30 derniers jours${m.population.actif ? `, population ${pct(m.population.variation30)}` : ''} ; départ : camions ${m.negociants.flotteInitiale.route}, cargos ${m.negociants.flotteInitiale.mer}, avions ${m.negociants.flotteInitiale.air})`,
      },
      {
        libelle: 'Négociants : pas de vagues d’entrées et de sorties',
        ok: m.negociants.inversionsFlotte <= c.inversionsFlotteMax,
        valeur: `${m.negociants.inversionsFlotte} changement(s) de sens hebdomadaire de la flotte sur la seconde moitié`,
      },
      {
        libelle: 'Rendement médian par véhicule positif',
        ok: m.negociants.rendementVehiculeMedian > 0,
        valeur: `${m.negociants.rendementVehiculeMedian.toFixed(1)} € par véhicule et par jour (négociants mûrs)`,
      },
      {
        libelle: 'Faillites de négociants bornées',
        ok: m.negociants.partFaillites < c.faillitesNegociantsMax,
        valeur: `${m.negociants.faillites} faillite(s), ${m.negociants.creations} fondation(s), ${pct(m.negociants.partFaillites)} des négociants`,
      },
      {
        libelle: 'Négociants : pas de cycle faillites-fondations',
        ok: fondationsFinales(m) <= c.fondationsSemaineMax,
        valeur: `${fondationsFinales(m).toFixed(3)} fondation(s) par semaine et par véhicule de départ sur la seconde moitié ; corrélation fondations-faillites ${m.negociants.cycle.corrFondationsFaillites.toFixed(2)}`,
      },
      {
        libelle: 'Négociants : camions utilisés une bonne part du temps',
        ok: (m.transport.vehicules['route']?.arret ?? 0) <= c.arretMax,
        valeur: `camions à l’arrêt ${pct(m.transport.vehicules['route']?.arret ?? 0)} du temps ; ${pct(m.negociants.diagnostic.decisions > 0 ? m.negociants.diagnostic.sansAffaire / m.negociants.diagnostic.decisions : 0)} des décisions à vide sans affaire (indicatif : un camion libre décide toutes les 30 minutes)`,
      },
      {
        libelle: 'Négociants : peu de kilomètres à vide',
        ok: m.negociants.kmVide <= c.kmVideMax * (m.negociants.kmVide + m.negociants.kmCharge),
        valeur: `${pct(m.negociants.kmVide + m.negociants.kmCharge > 0 ? m.negociants.kmVide / (m.negociants.kmVide + m.negociants.kmCharge) : 0)} des kilomètres décidés`,
      },
      {
        libelle: 'Rentabilité médiane des négociants positive',
        ok: m.negociants.rentabiliteMediane > 0,
        valeur: `${pct(m.negociants.rentabiliteMediane)} en continuité d’exploitation (${pct(m.negociants.rentabiliteLiquidation)} avec les véhicules à leur prix de revente)`,
      },
      {
        libelle: 'Refus d’expédition simulés bas',
        ok:
          m.negociants.voyages > 0 &&
          m.negociants.ordresBloques <= c.refusNegociantsMax * m.negociants.voyages,
        valeur: `${m.negociants.ordresBloques} ordre(s) bloqué(s) pour ${m.negociants.voyages} voyage(s)`,
      },
    ],
    ...(m.population.actif
      ? [
          {
            libelle: 'Aucune ville hors de son plafond et de son plancher',
            ok: m.population.horsBornes === 0,
            valeur: `${m.population.horsBornes} ville(s) hors bornes ; ${m.population.auPlafond} au plafond, ${m.population.auPlancher} au plancher sur ${m.population.villes}`,
          },
          {
            libelle: 'Croissance annuelle équivalente des villes lente',
            ok:
              m.population.croissanceMax.valeur <= c.croissanceAnnuelleMax &&
              m.population.croissanceMin.valeur >= -c.declinAnnuelMax,
            valeur: `moyenne ${pct(m.population.croissanceMoyenne)}, plus forte ${pct(m.population.croissanceMax.valeur)} (${m.population.croissanceMax.id}), plus faible ${pct(m.population.croissanceMin.valeur)} (${m.population.croissanceMin.id})`,
          },
          {
            libelle: 'Les producteurs ne disparaissent pas (au moins 90 % du départ)',
            ok: m.population.rapportEntreprises >= c.entreprisesDecroissanceMin,
            valeur: `${m.entreprises.depart} au départ, ${m.entreprises.fin} à la fin ; par secteur (départ → fin) : ${m.entreprises.parSecteur.map((x) => `${x.secteur} ${x.depart} → ${x.fin}`).join(', ')}`,
          },
          {
            libelle: 'Pas d’explosion du nombre d’entreprises',
            ok: m.population.rapportEntreprises <= c.entreprisesCroissanceMax,
            valeur: `${m.population.rapportEntreprises.toFixed(2)} × le nombre de départ ; ${m.population.fondations} fondation(s) de producteurs`,
          },
        ]
      : []),
    {
      libelle: 'Peu de prix collés aux bornes (marchés ordinaires)',
      ok: saturation(m, 'ordinaire') <= c.saturationOrdinaireMax,
      valeur: classesTexte(m, 'ordinaire'),
    },
    {
      libelle: 'Prix collés aux bornes sous une borne large (marchés minces et sites)',
      ok:
        saturation(m, 'mince') <= c.saturationLargeMax &&
        saturation(m, 'site') <= c.saturationLargeMax,
      valeur: `minces : ${classesTexte(m, 'mince')} ; sites : ${classesTexte(m, 'site')}`,
    },
  ];
}

/** Rapport lisible (Markdown, en français). */
export function rapportMarkdown(r: ResultatBanc, joursDemandes: number, dateTexte: string): string {
  const l: string[] = [];
  l.push('# Rapport du banc d’essai Magnatte', '');
  l.push(`- Date : ${dateTexte}`);
  l.push(`- Durée demandée : ${joursDemandes} jours de jeu par graine`);
  l.push(`- Temps réel total : ${(r.tempsMs / 1000).toFixed(1)} s`);
  for (const a of r.arrets)
    l.push(
      `- **Arrêté au jour ${a.jour} pour le critère « ${a.raison} »** (graine ${a.graine}, ${(a.tempsMs / 1000).toFixed(0)} s de temps réel) : le run était déjà en échec, les graines suivantes du lot n'ont pas été simulées.`,
    );
  if (r.budgetAtteint)
    l.push(
      `- **Budget de temps atteint : rapport partiel.** Graines non simulées : ${r.grainesIgnorees.join(', ') || 'aucune'}`,
    );
  l.push('');
  const tous = r.graines.flatMap((m) => evaluer(m));
  const reussis = tous.filter((v) => v.ok).length;
  l.push(`**Bilan : ${reussis} critères sur ${tous.length} respectés.**`, '');
  for (const m of r.graines) {
    const verdicts = evaluer(m);
    l.push(`## Graine ${m.graine}${m.complete ? '' : ' (partielle)'}`, '');
    l.push(`${m.jours} jours simulés en ${(m.tempsMs / 1000).toFixed(1)} s.`, '');
    l.push('| Critère | Résultat | Mesure |', '| --- | --- | --- |');
    for (const v of verdicts)
      l.push(`| ${v.libelle} | ${v.ok ? 'OK' : '**ÉCHEC**'} | ${v.valeur} |`);
    l.push('');
    l.push(
      `- Satisfaction moyenne des ménages : ${pct(m.famine.satisfactionMoyenne)} (jours sous le seuil de famine : ${pct(m.famine.partJours)})`,
    );
    l.push(
      `- Prix relatif moyen (géométrique) : ${nombre(m.prix.relatifGeometrique)} × le prix de base`,
    );
    l.push(
      `- Arbitrage exploitable : marge pondérée médiane ${pct(m.arbitrage.mediane)}, 95e centile ${pct(m.arbitrage.p95)} ; meilleure marge médiane ${pct(m.arbitrage.meilleureMediane)}, 95e centile ${pct(m.arbitrage.meilleureP95)}`,
    );
    l.push(
      `- Reste du monde : importations ${pct(m.resteDuMonde.partImports)} de la consommation, exportations ${pct(m.resteDuMonde.partExports)} de la production`,
    );
    l.push(
      `- Transport : ${m.transport.expeditions} expéditions, ${m.transport.enVolMoyen.toFixed(0)} en route en moyenne ; refus faute de capacité de liaison : ${m.transport.refusLiaison}`,
    );
    l.push(
      `- Véhicules réels (chargé en route / vide en route / à l'arrêt) : ${MODES.map((k) => `${k} ${pct(m.transport.vehicules[k]?.charge ?? 0)} / ${pct(m.transport.vehicules[k]?.vide ?? 0)} / ${pct(m.transport.vehicules[k]?.arret ?? 0)}`).join(' ; ')}`,
    );
    {
      const f = m.flotteDetail.temps['route'];
      l.push(
        `- Temps des camions : chargé en route ${pct(f?.charge ?? 0)}, à vide en route ${pct(f?.vide ?? 0)}, attente utile (chargement, déchargement, ordres) ${pct(f?.attente ?? 0)}, inactif sans affaire ${pct(f?.inactif ?? 0)} ; taille de la flotte sur les 30 derniers jours : ${m.flotteDetail.min30} à ${m.flotteDetail.max30} (variation ${pct(m.flotteDetail.variation30)})`,
      );
    }
    {
      const pr = m.producteurs;
      l.push(
        `- Cycle de vie des producteurs : ${pr.registre.length} faillite(s), âge médian ${pr.ageMedianFaillite.toFixed(1)} j, marge théorique médiane dans les 10 jours précédents ${pct(pr.margeMedianeFaillite10j)} ; naissances/semaine ${pr.naissancesSemaine.join(' ')} ; faillites/semaine ${pr.faillitesSemaine.join(' ')} ; marge médiane des biens sur les 30 derniers jours ${pct(pr.margeMedianeFin)} ; entreprises de production ${pr.entreprisesTrajectoire.join(' → ')}`,
      );
      l.push(
        `- Par bien (marge théorique / utilisation de la capacité / importations, sur 30 derniers jours puis total) : ${pr.parBien
          .map(
            (x) =>
              `${x.id} ${pct(x.margeFin)}/${pct(x.utilisationFin)}/${pct(x.importFin)} (${pct(x.marge)}/${pct(x.utilisation)}/${pct(x.importTotal)})`,
          )
          .join(' ; ')}`,
      );
      if (pr.registre.length > 0)
        l.push(
          `- Registre des faillites de producteurs : ${pr.registre
            .map(
              (x) =>
                `j${x.jour} ${x.biens.join('+') || '?'} (âge ${x.ageJours.toFixed(0)} j, capacité ${x.capacite.toFixed(0)}, ${x.cause}, marge ${pct(x.margeMoyenne10j)})`,
            )
            .join(' ; ')}`,
        );
    }
    l.push(
      `- Carburant par jour : production ${m.carburant.productionJour.toFixed(0)}, ménages ${m.carburant.menagesJour.toFixed(0)}, véhicules ${m.carburant.vehiculesJour.toFixed(0)}, importations ${m.carburant.importeJour.toFixed(0)} ; prix relatif médian ${m.carburant.prixRelatifMedian.toFixed(2)} ×`,
    );
    l.push(
      `- Prix collés aux bornes par classe : ${m.prix.classes.map((k) => `${k.classe} (${k.marches} marchés) plafond ${pct(k.haute)} plancher ${pct(k.basse)}`).join(' ; ')}`,
    );
    l.push(
      `- Entreprises simulées de production : ${m.entreprises.depart} au départ, ${m.entreprises.fin} à la fin, ${m.entreprises.faillites} faillite(s), ${m.entreprises.creations} fondation(s) ; par secteur (départ → fin) : ${m.entreprises.parSecteur.map((x) => `${x.secteur} ${x.depart} → ${x.fin}`).join(', ')}`,
    );
    l.push(
      `- Négociants : ${m.negociants.depart} au départ, ${m.negociants.fin} à la fin, ${m.negociants.faillites} faillite(s), ${m.negociants.creations} fondation(s) ; flotte ${m.negociants.flotte.route} camions, ${m.negociants.flotte.mer} cargos, ${m.negociants.flotte.air} avions ; rentabilité médiane ${pct(m.negociants.rentabiliteMediane)} du capital ; ${m.negociants.voyages} voyages décidés`,
    );
    {
      const d = m.negociants.diagnostic;
      const euro = (x: number): string => `${Math.round(x / 1000).toLocaleString('fr-FR')} k€`;
      l.push(
        `- Causes de faillite des négociants (flux cumulés) : ventes ${d.ventes} dont ${d.ventesAPerte} à perte (${pct(d.ventes > 0 ? d.ventesAPerte / d.ventes : 0)}), pertes sur ventes ${euro(d.pertesVentes)} contre gains ${euro(d.gainsVentes)} ; carburant ${euro(d.carburant)}, entretien ${euro(d.entretien)} ; cargaisons perdues en faillite ${euro(d.cargaisonsPerdues)} ; véhicules à vide sans affaire ${pct(d.decisions > 0 ? d.sansAffaire / d.decisions : 0)} des décisions (immobilisation) ; réévaluations à l’arrivée ${d.reevaluations}`,
      );
    }
    {
      const n = m.negociants;
      const total = Object.values(n.entonnoir).reduce((a, b) => a + b, 0);
      l.push(
        `- Entonnoir des décisions à vide sans affaire (${total}) : ${Object.entries(n.entonnoir)
          .map(([k, v]) => `${k} ${pct(total > 0 ? v / total : 0)}`)
          .join(', ')}`,
      );
      l.push(
        `- Kilomètres décidés : ${Math.round(n.kmVide)} à vide, ${Math.round(n.kmCharge)} chargés ; marge brute attendue ${Math.round(n.margeAttendue / 1000)} k€ contre réalisée ${Math.round(n.margeRealisee / 1000)} k€`,
      );
      l.push(
        `- Cycle de vie des négociants : fondations par semaine ${n.cycle.naissancesSemaine.join(' ')} ; faillites par semaine ${n.cycle.faillitesSemaine.join(' ')} ; âge médian à la faillite ${n.cycle.ageMedianFaillite.toFixed(1)} j, taille médiane ${n.cycle.tailleMedianeFaillite} véhicule(s) ; causes ${
          Object.entries(n.cycle.causes)
            .map(([k, v]) => `${k} ${v}`)
            .join(', ') || 'aucune'
        }`,
      );
    }
    l.push(
      `- Faillites de producteurs (causes apparentes) : ${Object.entries(
        m.production.causesFaillite,
      )
        .map(([k, v]) => `${k} ${v}`)
        .join(
          ', ',
        )} ; plus grand nombre de fondations sur un même couple lieu-bien : ${m.production.fondationsParCoupleMax}`,
    );
    l.push(
      `- Population des villes (${m.population.actif ? 'croissance active' : 'monde figé'}) : croissance annuelle équivalente moyenne ${pct(m.population.croissanceMoyenne)} ; trajectoire moyenne (× initiale) ${m.population.trajectoire.map((x) => x.toFixed(3)).join(' → ') || '-'} ; ${m.population.fondations} entreprise(s) fondée(s)`,
    );
    l.push(
      `- Oscillation horaire des prix : moyenne ${pct(m.oscillation.moyenne)}, 95e centile ${pct(m.oscillation.p95)} ; impact d'un camion plein : ${pct(m.impactCamion)}`,
    );
    l.push(
      `- Producteurs : capacité moyenne ${nombre(m.production.capaciteRelativeMoyenne)} × l’initiale ; ${m.production.auPlafond}/${m.production.producteurs} au plafond, ${m.production.auPlancher}/${m.production.producteurs} au plancher`,
    );
    l.push(
      `- Biens les plus volatils : ${m.volatilite.parBien
        .slice(0, 5)
        .map((b) => `${b.id} (${pct(b.valeur)}/j)`)
        .join(', ')}`,
    );
    l.push(
      `- Marchés importateurs (lieu, type, masse terrestre, bien, volume, prix relatif, producteurs du bien sur la même masse) : ${
        m.importateurs
          .map(
            (x) =>
              `${x.lieu} (${x.type}, masse ${x.masse}) ${x.bien} ${Math.round(x.volume)} u à ${x.prixRelatif.toFixed(2)} ×, ${x.producteursSurMasse} producteur(s) sur la masse`,
          )
          .join(' ; ') || 'aucun'
      }`,
    );
    l.push(
      `- Biens les plus importés : ${
        m.resteDuMonde.parBien
          .slice(0, 5)
          .filter((b) => b.partImports > 0)
          .map((b) => `${b.id} (${pct(b.partImports)})`)
          .join(', ') || 'aucun'
      }`,
    );
    l.push('');
  }
  return l.join('\n');
}
