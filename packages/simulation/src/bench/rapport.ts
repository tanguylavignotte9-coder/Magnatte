import type { ResultatBanc } from './lancer.js';
import type { MetriquesGraine } from './metriques.js';

/** Critères larges d'un monde stable et jouable (l'équilibrage est grossier, pas optimal). */
export interface Criteres {
  famineDurableMax: number;
  horsBornesMax: number;
  introuvableDurableMax: number;
  /** Marchés épais : plus grand écart net entre deux lieux. */
  arbitrageP95Max: number;
  /** Paires dont au moins un marché est mince : borne large, propre à ces marchés. */
  arbitrageMincesP95Max: number;
  opportunitesMin: number;
  resteDuMondeMax: number;
  volatiliteMin: number;
  volatiliteMax: number;
  faillitesMax: number;
  /** Fourchette de l'impact d'un camion plein sur le prix du marché médian. */
  impactCamionMin: number;
  impactCamionMax: number;
  /** Flotte totale des négociants : part minimale de la flotte nominale. */
  flotteMin: number;
  /** Faillites de négociants rapportées aux négociants ayant existé. */
  faillitesNegociantsMax: number;
  /** Ordres bloqués rapportés aux voyages décidés. */
  refusNegociantsMax: number;
  saturationMax: number;
  /** 95e centile de l'oscillation horaire des prix (voir `MetriquesGraine.oscillation`). */
  oscillationP95Max: number;
  /** Croissance annuelle équivalente des villes : plus forte hausse et plus forte baisse admises (croissance lente). */
  croissanceAnnuelleMax: number;
  declinAnnuelMax: number;
  /** Entreprises simulées de production à la fin, rapportées au départ : pas d'explosion. */
  entreprisesCroissanceMax: number;
}

export const CRITERES: Criteres = {
  famineDurableMax: 0,
  horsBornesMax: 0,
  introuvableDurableMax: 0,
  // Marchés épais : plus grand écart net entre deux lieux ; 300 % reste loin des bornes de prix (jusqu'à +2 400 %).
  arbitrageP95Max: 3,
  // Marchés minces (flux plancher) : ils restent plus nerveux ; borne large, qui exclut seulement l'écart maximal permanent.
  arbitrageMincesP95Max: 10,
  opportunitesMin: 0.05,
  resteDuMondeMax: 0.05,
  volatiliteMin: 0.01,
  volatiliteMax: 0.06,
  faillitesMax: 0.2,
  impactCamionMin: 0.01,
  impactCamionMax: 0.03,
  flotteMin: 0.8,
  faillitesNegociantsMax: 0.3,
  refusNegociantsMax: 0.1,
  saturationMax: 0.05,
  oscillationP95Max: 0.02,
  croissanceAnnuelleMax: 0.6,
  declinAnnuelMax: 0.25,
  entreprisesCroissanceMax: 1.6,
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
      libelle: 'Écarts d’arbitrage bornés (marchés épais)',
      ok: m.arbitrage.p95 <= c.arbitrageP95Max,
      valeur: `95e centile ${pct(m.arbitrage.p95)}`,
    },
    {
      libelle: 'Écarts d’arbitrage bornés (marchés minces)',
      ok: m.arbitrage.p95Minces <= c.arbitrageMincesP95Max,
      valeur: `95e centile ${pct(m.arbitrage.p95Minces)} (${pct(m.arbitrage.partMinces)} des marchés sont minces)`,
    },
    {
      libelle: 'Des occasions d’arbitrage existent',
      ok: m.arbitrage.partOpportunites >= c.opportunitesMin,
      valeur: `${pct(m.arbitrage.partOpportunites)} des jours-biens`,
    },
    {
      libelle: 'Reste du monde marginal',
      ok: m.resteDuMonde.partImports <= c.resteDuMondeMax,
      valeur: `importations = ${pct(m.resteDuMonde.partImports)} de la consommation`,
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
      libelle: 'Pas de vague de faillites d’entreprises simulées',
      ok: m.entreprises.partFaillites < c.faillitesMax,
      valeur: `${m.entreprises.faillites} faillite(s), ${m.entreprises.creations} fondation(s), ${pct(m.entreprises.partFaillites)} des entreprises`,
    },
    ...(m.negociants.actifs
      ? [
          {
            libelle: 'Flotte des négociants au moins à 80 % de la cible',
            ok:
              totalFlotte(m.negociants.flotte) >=
              c.flotteMin * totalFlotte(m.negociants.flotteNominale),
            valeur: `camions ${m.negociants.flotte.route}/${m.negociants.flotteNominale.route}, cargos ${m.negociants.flotte.mer}/${m.negociants.flotteNominale.mer}, avions ${m.negociants.flotte.air}/${m.negociants.flotteNominale.air}`,
          },
          {
            libelle: 'Faillites de négociants bornées',
            ok: m.negociants.partFaillites < c.faillitesNegociantsMax,
            valeur: `${m.negociants.faillites} faillite(s), ${m.negociants.creations} fondation(s), ${pct(m.negociants.partFaillites)} des négociants`,
          },
          {
            libelle: 'Rentabilité médiane des négociants positive',
            ok: m.negociants.rentabiliteMediane > 0,
            valeur: pct(m.negociants.rentabiliteMediane),
          },
          {
            libelle: 'Refus d’expédition simulés bas',
            ok:
              m.negociants.voyages > 0 &&
              m.negociants.ordresBloques <= c.refusNegociantsMax * m.negociants.voyages,
            valeur: `${m.negociants.ordresBloques} ordre(s) bloqué(s) pour ${m.negociants.voyages} voyage(s)`,
          },
        ]
      : []),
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
            libelle: 'Pas d’explosion du nombre d’entreprises',
            ok: m.population.rapportEntreprises <= c.entreprisesCroissanceMax,
            valeur: `${m.population.rapportEntreprises.toFixed(2)} × le nombre de départ ; ${m.population.fondationsDemande} fondation(s) par la demande`,
          },
        ]
      : []),
    {
      libelle: 'Peu de prix collés aux bornes',
      ok: m.prix.saturationHaute + m.prix.saturationBasse <= c.saturationMax,
      valeur: `plafond ${pct(m.prix.saturationHaute)}, plancher ${pct(m.prix.saturationBasse)}`,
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
      `- Arbitrage : médiane ${pct(m.arbitrage.mediane)}, 95e centile ${pct(m.arbitrage.p95)}, maximum ${pct(m.arbitrage.max)} ; jours-biens au-delà de +100 % : ${pct(m.arbitrage.partExplosives)}`,
    );
    l.push(
      `- Reste du monde : importations ${pct(m.resteDuMonde.partImports)} de la consommation, exportations ${pct(m.resteDuMonde.partExports)} de la production`,
    );
    l.push(
      `- Transport : ${m.transport.expeditions} expéditions, ${m.transport.enVolMoyen.toFixed(0)} en route en moyenne ; utilisation de la flotte : camions ${pct(m.transport.utilisationFlotte['route'] ?? 0)}, cargos ${pct(m.transport.utilisationFlotte['mer'] ?? 0)}, avions ${pct(m.transport.utilisationFlotte['air'] ?? 0)} ; refus faute de véhicule : ${m.transport.refusFlotte}, faute de capacité de liaison : ${m.transport.refusLiaison}`,
    );
    l.push(
      `- Entreprises simulées de production : ${m.entreprises.depart} au départ, ${m.entreprises.fin} à la fin, ${m.entreprises.faillites} faillite(s), ${m.entreprises.creations} fondation(s)`,
    );
    l.push(
      `- Négociants (${m.negociants.actifs ? 'actifs' : 'ancien répartiteur central actif'}) : ${m.negociants.depart} au départ, ${m.negociants.fin} à la fin, ${m.negociants.faillites} faillite(s), ${m.negociants.creations} fondation(s) ; flotte ${m.negociants.flotte.route} camions, ${m.negociants.flotte.mer} cargos, ${m.negociants.flotte.air} avions ; rentabilité médiane ${pct(m.negociants.rentabiliteMediane)} du capital ; ${m.negociants.voyages} voyages décidés`,
    );
    if (m.negociants.actifs) {
      const d = m.negociants.diagnostic;
      const euro = (x: number): string => `${Math.round(x / 1000).toLocaleString('fr-FR')} k€`;
      l.push(
        `- Causes de faillite des négociants (flux cumulés) : ventes ${d.ventes} dont ${d.ventesAPerte} à perte (${pct(d.ventes > 0 ? d.ventesAPerte / d.ventes : 0)}), pertes sur ventes ${euro(d.pertesVentes)} contre gains ${euro(d.gainsVentes)} ; carburant ${euro(d.carburant)}, entretien ${euro(d.entretien)} ; cargaisons perdues en faillite ${euro(d.cargaisonsPerdues)} ; véhicules à vide sans affaire ${pct(d.decisions > 0 ? d.sansAffaire / d.decisions : 0)} des décisions (immobilisation) ; réévaluations à l’arrivée ${d.reevaluations}`,
      );
    }
    l.push(
      `- Population des villes (${m.population.actif ? 'croissance active' : 'monde figé'}) : croissance annuelle équivalente moyenne ${pct(m.population.croissanceMoyenne)} ; trajectoire moyenne (× initiale) ${m.population.trajectoire.map((x) => x.toFixed(3)).join(' → ') || '-'} ; ${m.population.fondationsDemande} entreprise(s) fondée(s) par la demande`,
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
