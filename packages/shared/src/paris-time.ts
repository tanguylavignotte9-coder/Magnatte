export interface ParisTime {
  /** Date lisible, par exemple « lundi 30 novembre 2026 ». */
  date: string;
  /** Heure sur 24 h, par exemple « 14:32:05 ». */
  heure: string;
}

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Heure de Paris pour un instant donné (millisecondes depuis l'époque Unix). */
export function formatParisTime(epochMs: number): ParisTime {
  const instant = new Date(epochMs);
  return { date: dateFormat.format(instant), heure: timeFormat.format(instant) };
}
