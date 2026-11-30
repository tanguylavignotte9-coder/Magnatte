import { BIENS } from '@magnatte/shared';
import { h } from '../dom.js';
import type { Jeu } from './etat.js';
import {
  ecartPourcent,
  entier,
  estVille,
  euros,
  eurosEntiers,
  LIBELLES_TYPES,
  quantite,
} from './format.js';
import { notifier } from './notifications.js';
import { ouvrirTransaction, vehiculesConcernes } from './transaction.js';

let recherche = '';

/** Flèche de tendance : prix actuel contre prix de la veille (± 1 % = stable). */
function tendance(prix: number, veille: number): HTMLElement {
  const ratio = veille > 0 ? prix / veille : 1;
  if (ratio > 1.01)
    return h('span', { class: 'fleche hausse', title: 'En hausse depuis hier' }, '↗');
  if (ratio < 0.99)
    return h('span', { class: 'fleche baisse', title: 'En baisse depuis hier' }, '↘');
  return h('span', { class: 'fleche stable', title: 'Stable depuis hier' }, '→');
}

function achatsDeCamions(jeu: Jeu, lieu: number): HTMLElement | null {
  const lieuPublic = jeu.etat.monde?.lieux[lieu];
  const regles = jeu.etat.regles;
  const societe = jeu.etat.joueur?.societes[0];
  if (
    lieuPublic === undefined ||
    regles === null ||
    societe === undefined ||
    !estVille(lieuPublic.type)
  )
    return null;
  const demander = (action: 'louer_camion' | 'acheter_camion'): void => {
    void jeu.agir({ action, societe: societe.id, lieu }).then((r) => {
      notifier(r.ok ? r.message : r.erreur, !r.ok);
    });
  };
  return h(
    'div',
    { class: 'bloc' },
    h('strong', {}, 'Camions'),
    h(
      'div',
      { class: 'actions gauche' },
      h(
        'button',
        { type: 'button', onclick: () => demander('louer_camion') },
        `Louer ici (${eurosEntiers(regles.locationJour)}/jour)`,
      ),
      h(
        'button',
        { type: 'button', onclick: () => demander('acheter_camion') },
        `Acheter ici (${eurosEntiers(regles.prixAchat)})`,
      ),
    ),
  );
}

/** Fiche d'une ville ou d'un site : population, équipements, marché local, achat et vente. */
export function ficheLieu(jeu: Jeu, lieu: number, fermer: () => void): HTMLElement {
  const monde = jeu.etat.monde;
  const l = monde?.lieux[lieu];
  if (monde === null || l === undefined) return h('div');
  const regles = jeu.etat.regles;
  const equipements = [l.port ? '⚓ Port' : null, l.aeroport ? '✈ Aéroport' : null].filter(
    (x) => x !== null,
  );
  const produits = monde.producteurs
    .filter((p) => p.lieu === lieu)
    .map((p) => BIENS[p.bien]?.nom ?? '');
  const ici = jeu.vehicules().filter((v) => v.trajet === null && v.lieu === lieu);

  const filtre = h('input', {
    type: 'search',
    placeholder: 'Chercher un bien…',
    'aria-label': 'Chercher un bien',
    value: recherche,
  });
  const liste = h('div', { class: 'marche-liste' });
  const dessiner = (): void => {
    const terme = recherche.trim().toLowerCase();
    liste.replaceChildren();
    BIENS.forEach((b, i) => {
      if (terme !== '' && !b.nom.toLowerCase().includes(terme)) return;
      const m = jeu.marche(lieu, i);
      if (m === null) return;
      const base = regles?.prixBase[i] ?? 0;
      const peutAcheter = vehiculesConcernes(jeu, 'achat', lieu, i).length > 0;
      const peutVendre = vehiculesConcernes(jeu, 'vente', lieu, i).length > 0;
      liste.append(
        h(
          'div',
          { class: 'marche-ligne' },
          h(
            'div',
            { class: 'marche-nom' },
            h('strong', {}, b.nom),
            h('span', { class: 'aide' }, `Stock : ${quantite(m.stock)}`),
          ),
          h(
            'div',
            { class: 'marche-prix' },
            h('strong', {}, euros(m.prix)),
            h(
              'span',
              { class: 'aide' },
              ' ',
              ecartPourcent(base > 0 ? m.prix / base : 1),
              ' ',
              tendance(m.prix, m.prixHier),
            ),
          ),
          h(
            'div',
            { class: 'marche-actions' },
            h(
              'button',
              {
                type: 'button',
                disabled: !peutAcheter,
                'aria-label': `Acheter ${b.nom}`,
                onclick: () => ouvrirTransaction(jeu, 'achat', lieu, i),
              },
              'Acheter',
            ),
            peutVendre
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'principal',
                    'aria-label': `Vendre ${b.nom}`,
                    onclick: () => ouvrirTransaction(jeu, 'vente', lieu, i),
                  },
                  'Vendre',
                )
              : null,
          ),
        ),
      );
    });
    if (liste.childElementCount === 0)
      liste.append(h('p', { class: 'aide' }, 'Aucun bien ne correspond.'));
  };
  filtre.addEventListener('input', () => {
    recherche = filtre.value;
    dessiner();
  });
  dessiner();

  return h(
    'section',
    { class: 'fiche', 'aria-label': `Fiche de ${l.nom}` },
    h(
      'header',
      { class: 'fiche-entete' },
      h(
        'div',
        {},
        h('h2', {}, l.nom),
        h(
          'p',
          { class: 'aide' },
          LIBELLES_TYPES[l.type] ?? l.type,
          l.habitants > 0 ? ` · ${entier(l.habitants)} habitants` : '',
          equipements.length > 0 ? ` · ${equipements.join(' · ')}` : '',
        ),
      ),
      h(
        'button',
        { type: 'button', class: 'fermer', 'aria-label': 'Fermer la fiche', onclick: fermer },
        '×',
      ),
    ),
    produits.length > 0
      ? h('p', { class: 'aide' }, `Production locale : ${produits.join(', ')}.`)
      : null,
    ici.length > 0
      ? h('p', { class: 'aide' }, `Vos camions ici : ${ici.map((v) => `n° ${v.id}`).join(', ')}.`)
      : null,
    achatsDeCamions(jeu, lieu),
    h('div', { class: 'outils' }, filtre),
    h(
      'p',
      { class: 'aide' },
      ici.length === 0
        ? 'Pour acheter ou vendre, amenez un camion dans ce lieu.'
        : 'Prix en euros par unité ; écart au prix de base ; flèche : tendance depuis hier.',
    ),
    liste,
  );
}
