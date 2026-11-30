import './style.css';
import type { SessionInfo } from '@magnatte/shared';
import { pageAccueil, pageConnexion, type RappelsAccueil } from './accueil.js';
import { pageAdmin } from './admin/admin.js';
import { lire } from './api.js';

const racine = document.getElementById('app');
if (racine === null) throw new Error('Élément manquant : app');

let session: SessionInfo | null = null;
let nettoyage: (() => void) | null = null;

const rappels: RappelsAccueil = {
  surSession: (nouvelle) => {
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
  nettoyage?.();
  nettoyage = null;
  if (session === null) return;
  const compte = session.compte;
  if (compte === null) {
    pageConnexion(racine as HTMLElement, session, rappels);
  } else if (location.hash.startsWith('#/admin') && compte.role === 'admin') {
    nettoyage = pageAdmin(racine as HTMLElement, compte);
  } else {
    nettoyage = pageAccueil(racine as HTMLElement, compte, rappels);
  }
}

window.addEventListener('hashchange', afficher);

lire<SessionInfo>('/api/session')
  .then(rappels.surSession)
  .catch(() => {
    racine.textContent = 'Le serveur ne répond pas. Rechargez la page dans un instant.';
  });
