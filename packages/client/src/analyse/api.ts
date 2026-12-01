import type {
  Periode,
  ReponseBilans,
  ReponseFlux,
  ReponseIndices,
  ReponsePopulations,
  ReponseSeries,
  ReponseVille,
} from '@magnatte/shared';
import { lire } from '../api.js';

/** Appels de lecture des statistiques (réponses mises en cache brièvement : les données changent à la minute). */
const cache = new Map<string, { quand: number; donnees: unknown }>();
const VALIDITE_MS = 30_000;

async function demander<T>(chemin: string): Promise<T> {
  const memo = cache.get(chemin);
  if (memo !== undefined && Date.now() - memo.quand < VALIDITE_MS) return memo.donnees as T;
  const donnees = await lire<T>(chemin);
  cache.set(chemin, { quand: Date.now(), donnees });
  if (cache.size > 60) cache.delete(cache.keys().next().value as string);
  return donnees;
}

export const series = (
  bien: string,
  lieux: number[] | 'tous',
  periode: Periode,
): Promise<ReponseSeries> =>
  demander(
    `/api/stats/series?bien=${bien}&lieux=${lieux === 'tous' ? 'tous' : lieux.join(',')}&periode=${periode}`,
  );
export const indices = (periode: Periode): Promise<ReponseIndices> =>
  demander(`/api/stats/indices?periode=${periode}`);
export const bilans = (bien: string, periode: Periode): Promise<ReponseBilans> =>
  demander(`/api/stats/bilans?bien=${bien}&periode=${periode}`);
export const flux = (bien: string, periode: Periode): Promise<ReponseFlux> =>
  demander(`/api/stats/flux?bien=${bien}&periode=${periode}`);
export const populations = (periode: Periode): Promise<ReponsePopulations> =>
  demander(`/api/stats/populations?periode=${periode}`);
export const ville = (lieu: number, periode: Periode): Promise<ReponseVille> =>
  demander(`/api/stats/ville?lieu=${lieu}&periode=${periode}`);
