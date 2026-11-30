import './style.css';
import { connect, webSocketUrl, type ConnectionState } from './connection.js';

const TEXTES: Record<ConnectionState, string> = {
  connexion: 'Connexion en cours…',
  connecte: 'Connecté',
  deconnecte: 'Déconnecté : nouvelle tentative…',
};

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`Élément manquant : ${id}`);
  return found;
}

const connexion = element('connexion');
const connexionTexte = element('connexion-texte');
const heure = element('heure');
const date = element('date');

connect(webSocketUrl(window.location), {
  onState: (state) => {
    connexion.dataset['etat'] = state;
    connexionTexte.textContent = TEXTES[state];
  },
  onMessage: (message) => {
    if (message.type === 'heure') {
      heure.textContent = message.heure;
      date.textContent = message.date;
    }
  },
});
