import { h } from '../dom.js';
import { TEXTES } from './ambiance.js';

/** Nombre maximal de messages affichés en même temps (les plus anciens disparaissent). */
const MAX_AFFICHEES = 3;
let zone: HTMLElement | null = null;

/** Message bref en bas de l'écran (confirmation ou erreur d'une action). */
export function notifier(message: string, erreur = false): void {
  if (zone === null || !document.body.contains(zone)) {
    zone = h('div', { class: 'notifications', role: 'status', 'aria-live': 'polite' });
    document.body.append(zone);
  }
  const element = h(
    'div',
    { class: erreur ? 'notification erreur-notif' : 'notification', role: 'status' },
    h('span', { class: 'notification-titre' }, TEXTES.notification.titre),
    h('p', {}, message),
  );
  zone.append(element);
  while (zone.childElementCount > MAX_AFFICHEES) zone.firstElementChild?.remove();
  window.setTimeout(() => element.remove(), erreur ? 7000 : 5000);
}
