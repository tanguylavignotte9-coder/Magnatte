/** Formats français : devise (€), nombres, durées et heures de Paris. */

const formatEuro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const formatEuroEntier = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
const formatEntier = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const formatUnE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const formatPourcent = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 0,
  signDisplay: 'exceptZero',
});

export const euros = (x: number): string => formatEuro.format(x);
export const eurosEntiers = (x: number): string => formatEuroEntier.format(x);
export const entier = (x: number): string => formatEntier.format(x);
export const decimal = (x: number): string => formatUnE.format(x);
/** Quantité de marchandise : « 1 234 » ou « 12,5 » pour les petits nombres. */
export const quantite = (x: number): string => (Math.abs(x) >= 100 ? entier(x) : decimal(x));
export const ecartPourcent = (ratio: number): string =>
  `${formatPourcent.format((ratio - 1) * 100)} %`;
export const km = (x: number): string => `${entier(x)} km`;

/** Durée en minutes : « 45 min », « 3 h 05 », « 1 j 4 h ». */
export function duree(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
  return `${Math.floor(m / 1440)} j ${Math.floor((m % 1440) / 60)} h`;
}

const jourParis = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' });
const heureParis = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});
const jourSemaine = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  weekday: 'short',
});

/** Heure de Paris d'un instant ; le jour est ajouté s'il diffère de celui de référence. */
export function heureDeParis(ms: number, referenceMs: number = ms): string {
  const heure = heureParis.format(new Date(ms));
  return jourParis.format(new Date(ms)) === jourParis.format(new Date(referenceMs))
    ? heure
    : `${jourSemaine.format(new Date(ms))} ${heure}`;
}

export const LIBELLES_TYPES: Record<string, string> = {
  megalopole: 'Mégalopole',
  grande_ville: 'Grande ville',
  ville: 'Ville',
  mine: 'Mine',
  puits: 'Puits de pétrole',
  ferme: 'Ferme',
  foret: 'Forêt',
  peche: 'Port de pêche',
};
export const estVille = (type: string): boolean =>
  type === 'megalopole' || type === 'grande_ville' || type === 'ville';

const dateHeureParis = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
/** « 30/11 14:05 », heure de Paris. */
export const dateHeure = (ms: number): string =>
  dateHeureParis.format(new Date(ms)).replace(',', '');

/** Pourcentage signé avec une décimale : « +2,5 % ». */
const formatPct1 = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
export const pourcentSigne = (x: number): string => `${formatPct1.format(x)} %`;
export const nombreCourt = (x: number): string =>
  new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : 2,
  }).format(x);

const jourCourt = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
});
/** Date courte de Paris : « 30/11 ». */
export const jourDeParis = (ms: number): string => jourCourt.format(new Date(ms));
