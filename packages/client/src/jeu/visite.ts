import type { ReglagesCompte } from '@magnatte/shared';
import { envoyer, lire } from '../api.js';
import visite from '../contenu/visite.json' with { type: 'json' };
import { h } from '../dom.js';
import type { Jeu } from './etat.js';

/** Mémorise (dans le navigateur) qu'un écran a été ouvert : alimente la checklist de départ. */
export function marquerVu(cle: 'observatoire' | 'manuel'): void {
  try {
    localStorage.setItem(`magnatte.vu.${cle}`, '1');
  } catch {
    /* stockage indisponible */
  }
}

const vu = (cle: string): boolean => {
  try {
    return localStorage.getItem(`magnatte.vu.${cle}`) === '1';
  } catch {
    return false;
  }
};

/** Objectifs de départ atteints, déduits de l'historique de la société et des écrans ouverts. */
export function objectifs(jeu: Jeu): { texte: string; fait: boolean }[] {
  const historique = (jeu.etat.joueur?.societes ?? []).flatMap((s) =>
    s.historique.map((t) => t.libelle),
  );
  const a = (debut: string): boolean => historique.some((l) => l.startsWith(debut));
  const faits: Record<string, boolean> = {
    louer: a('Location du') || a('Achat du'),
    acheter: a('Achat de '),
    voyager: a('Carburant'),
    vendre: a('Vente de '),
    observatoire: vu('observatoire'),
    manuel: vu('manuel'),
  };
  return visite.objectifs.liste.map((o) => ({ texte: o.texte, fait: faits[o.cle] === true }));
}

/** Carte « objectifs de départ » du tableau de bord, avec le bouton pour relancer la visite. */
export function carteObjectifs(jeu: Jeu): HTMLElement {
  const liste = objectifs(jeu);
  const tous = liste.every((o) => o.fait);
  return h(
    'section',
    { class: 'bloc tuile' },
    h('strong', {}, visite.objectifs.titre),
    tous
      ? h('p', { class: 'aide' }, visite.objectifs.tous_faits)
      : h(
          'ul',
          { class: 'liste-simple' },
          ...liste.map((o) => h('li', {}, o.fait ? '✅ ' : '⬜ ', o.texte)),
        ),
    h('button', { type: 'button', onclick: () => lancerVisite() }, visite.objectifs.relancer),
  );
}

/** Courte visite guidée, dans le ton du terminal. */
export function lancerVisite(): void {
  let i = 0;
  const dialogue = h('dialog', { class: 'dialogue', 'aria-label': visite.titre });
  const corps = h('div', {});
  const suivant = h('button', { type: 'button', class: 'principal' });
  const fermer = (): void => {
    dialogue.close();
    void envoyer('/api/reglages', { visiteFaite: true }).catch(() => undefined);
  };
  const dessiner = (): void => {
    const e = visite.etapes[i] as (typeof visite.etapes)[number];
    corps.replaceChildren(
      h('h3', {}, e.titre),
      h('p', {}, e.texte),
      h('p', { class: 'aide' }, `${i + 1} / ${visite.etapes.length}`),
    );
    suivant.textContent =
      i === visite.etapes.length - 1 ? visite.bouton_fin : visite.bouton_suivant;
  };
  suivant.addEventListener('click', () => {
    if (i === visite.etapes.length - 1) fermer();
    else {
      i++;
      dessiner();
    }
  });
  dialogue.append(
    corps,
    h(
      'div',
      { class: 'actions' },
      h('button', { type: 'button', onclick: fermer }, visite.bouton_passer),
      suivant,
    ),
  );
  dialogue.addEventListener('close', () => dialogue.remove());
  document.body.append(dialogue);
  dessiner();
  dialogue.showModal();
}

/** À la première connexion, lance la visite (le serveur retient qu'elle a été vue). */
export function visiteSiNouveau(): void {
  void lire<ReglagesCompte>('/api/reglages')
    .then((r) => {
      if (!r.visiteFaite) lancerVisite();
    })
    .catch(() => undefined);
}
