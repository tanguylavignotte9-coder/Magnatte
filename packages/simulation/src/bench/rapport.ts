import type { ResultatBanc } from './lancer.js';
import type { MetriquesGraine } from './metriques.js';

/** Critères larges d'un monde stable et jouable (l'équilibrage est grossier, pas optimal). */
export interface Criteres {
  famineDurableMax: number;
  horsBornesMax: number;
  introuvableDurableMax: number;
  arbitrageP95Max: number;
  opportunitesMin: number;
  resteDuMondeMax: number;
  volatiliteMax: number;
  saturationMax: number;
  /** 95e centile de l'oscillation horaire des prix (voir `MetriquesGraine.oscillation`). */
  oscillationP95Max: number;
}

export const CRITERES: Criteres = {
  famineDurableMax: 0,
  horsBornesMax: 0,
  introuvableDurableMax: 0,
  // Plus grand écart net entre deux lieux : les bornes de prix (0,2× à 5×) autorisent jusqu'à +2 400 %, 300 % reste loin d'un emballement.
  arbitrageP95Max: 3,
  opportunitesMin: 0.05,
  resteDuMondeMax: 0.1,
  volatiliteMax: 0.15,
  saturationMax: 0.05,
  oscillationP95Max: 0.02,
};

export interface Verdict {
  libelle: string;
  ok: boolean;
  valeur: string;
}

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
      libelle: 'Écarts d’arbitrage bornés',
      ok: m.arbitrage.p95 <= c.arbitrageP95Max,
      valeur: `95e centile ${pct(m.arbitrage.p95)}`,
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
      libelle: 'Volatilité raisonnable',
      ok: m.volatilite.moyenne <= c.volatiliteMax,
      valeur: `variation moyenne ${pct(m.volatilite.moyenne)} par jour`,
    },
    {
      libelle: 'Pas d’oscillation excessive des prix',
      ok: m.oscillation.p95 <= c.oscillationP95Max,
      valeur: `95e centile ${pct(m.oscillation.p95)} (pire : ${m.oscillation.pire.id}, ${pct(m.oscillation.pire.valeur)})`,
    },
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
