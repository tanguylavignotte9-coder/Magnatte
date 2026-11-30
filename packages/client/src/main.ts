import './style.css';
import type { SessionInfo } from '@magnatte/shared';
import { pageConnexion, type RappelsAccueil } from './accueil.js';
import { pageAdmin } from './admin/admin.js';
import { lire } from './api.js';
import { pageJeu } from './jeu/coque.js';

const racine = document.getElementById('app');
if (racine === null) throw new Error('Élément manquant : app');

let session: SessionInfo | null = null;
let nettoyage: (() => void) | null = null;
let mode: 'connexion' | 'admin' | 'jeu' | null = null;

const rappels: RappelsAccueil = {
  surSession: (nouvelle) => {
    // Une nouvelle session (connexion, déconnexion) redessine toujours tout.
    if (session?.compte?.id !== nouvelle.compte?.id) mode = null;
    session = nouvelle;
    afficher();
  },
  verifierSession: () => {
    void lire<SessionInfo>('/api/session')
      .then((s) => {
        if (!s.connecte) rappels.surSession(s);
      })
      .catch(() => undefined);
  },
};

function afficher(): void {
  if (session === null) return;
  const compte = session.compte;
  const mondeAdmin =
    compte !== null && location.hash.startsWith('#/admin') && compte.role === 'admin';
  const suivant = compte === null ? 'connexion' : mondeAdmin ? 'admin' : 'jeu';
  // Dans le jeu, la navigation par onglets (hash) est gérée par le jeu lui-même : pas de reconstruction.
  if (suivant === 'jeu' && mode === 'jeu') return;
  nettoyage?.();
  nettoyage = null;
  mode = suivant;
  if (compte === null) {
    pageConnexion(racine as HTMLElement, session, rappels);
  } else if (mondeAdmin) {
    nettoyage = pageAdmin(racine as HTMLElement, compte);
  } else {
    nettoyage = pageJeu(racine as HTMLElement, compte, rappels);
  }
}

window.addEventListener('hashchange', afficher);

lire<SessionInfo>('/api/session')
  .then(rappels.surSession)
  .catch(() => {
    racine.textContent = 'Le serveur ne répond pas. Rechargez la page dans un instant.';
  });
