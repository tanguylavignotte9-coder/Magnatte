import type { Etat, EvenementJeu } from './types.js';

/** Nombre maximal d'événements gardés dans l'état (le serveur les lit au fil des ticks). */
const EVENEMENTS_MAX = 400;

/** Enregistre un fait notable (notification) pour un compte, ou pour tous si `compte` est `null`. */
export function notifier(
  s: Etat,
  compte: number | null,
  type: EvenementJeu['type'],
  message: string,
): void {
  // Les entreprises simulées (compte 0) n'ont personne à notifier.
  if (compte === 0) return;
  s.evenements.push({ id: s.prochainIdEvenement++, tick: s.tick, compte, type, message });
  if (s.evenements.length > EVENEMENTS_MAX)
    s.evenements.splice(0, s.evenements.length - EVENEMENTS_MAX);
}
