import {
  BIENS,
  NIVEAUX_BATIMENTS,
  type EmplacementIntention,
  type SocietePublique,
} from '@magnatte/shared';
import { h } from '../dom.js';
import type { Jeu } from './etat.js';
import { estVille, eurosEntiers, quantite } from './format.js';
import { notifier } from './notifications.js';
import { selecteurSociete } from './vehicules.js';

const nomLieu = (jeu: Jeu, id: number): string => jeu.etat.monde?.lieux[id]?.nom ?? '?';
const alerte = (r: { ok: boolean; message?: string; erreur?: string }): void =>
  notifier(r.ok ? (r.message ?? '') : (r.erreur ?? ''), !r.ok);

type Action = 'acheter' | 'vendre' | 'charger' | 'decharger' | 'livrer' | 'retirer';

/**
 * Formulaire d'une ligne d'action sur un stock (entrepôt ou bâtiment) : acheter, vendre, charger ou décharger un
 * véhicule présent dans la ville, livrer des intrants à un bâtiment, retirer sa production.
 */
function formulaireStock(
  jeu: Jeu,
  societe: SocietePublique,
  lieu: number,
  stock: EmplacementIntention,
  actions: { cle: Action; libelle: string }[],
  biensPossibles: number[],
): HTMLElement {
  const action = h(
    'select',
    { 'aria-label': 'Action' },
    ...actions.map((a) => h('option', { value: a.cle }, a.libelle)),
  );
  const bien = h(
    'select',
    { 'aria-label': 'Bien' },
    ...biensPossibles.map((b) => h('option', { value: b }, BIENS[b]?.nom ?? '')),
  );
  const presents = societe.vehicules.filter((v) => v.lieu === lieu && v.trajet === null);
  const vehicule = h(
    'select',
    { 'aria-label': 'Véhicule présent' },
    ...presents.map((v) => h('option', { value: v.id }, `Véhicule n° ${v.id}`)),
  );
  const qte = h('input', {
    type: 'number',
    min: 1,
    step: 1,
    placeholder: 'tout',
    'aria-label': 'Quantité (vide : tout)',
  });
  const maj = (): void => {
    vehicule.hidden = !['charger', 'decharger', 'livrer', 'retirer'].includes(action.value);
  };
  action.addEventListener('change', maj);
  maj();
  const envoyer = (): void => {
    const n = qte.value === '' ? null : Math.max(1, Math.floor(Number(qte.value)));
    const id = BIENS[Number(bien.value)]?.id ?? '';
    const v: EmplacementIntention = { type: 'vehicule', id: Number(vehicule.value) };
    const q = n ?? 1;
    void (async (): Promise<void> => {
      switch (action.value as Action) {
        case 'acheter': {
          alerte(await jeu.agir({ action: 'acheter', cible: stock, bien: id, quantite: q }));
          return;
        }
        case 'vendre': {
          alerte(await jeu.agir({ action: 'vendre', source: stock, bien: id, quantite: n }));
          return;
        }
        case 'charger':
        case 'retirer': {
          alerte(
            await jeu.agir({ action: 'transferer', de: stock, vers: v, bien: id, quantite: n }),
          );
          return;
        }
        default: {
          alerte(
            await jeu.agir({ action: 'transferer', de: v, vers: stock, bien: id, quantite: n }),
          );
          return;
        }
      }
    })();
  };
  return h(
    'div',
    { class: 'quantite formulaire-stock' },
    action,
    bien,
    vehicule,
    qte,
    h('button', { type: 'button', onclick: envoyer }, 'OK'),
  );
}

function lignesStock(quantites: number[]): HTMLElement {
  const liste = quantites.flatMap((q, i) =>
    q > 1e-9 ? [`${quantite(q)} × ${BIENS[i]?.nom ?? ''}`] : [],
  );
  return h('p', { class: 'aide' }, liste.length === 0 ? 'Vide.' : liste.join(' · '));
}

function entrepots(jeu: Jeu, s: SocietePublique): HTMLElement {
  const regles = jeu.etat.regles;
  const villes = (jeu.etat.monde?.lieux ?? []).filter(
    (l) => estVille(l.type) && !s.entrepots.some((e) => e.lieu === l.id),
  );
  const choix = h(
    'select',
    { 'aria-label': 'Ville de l’entrepôt' },
    ...villes.map((l) => h('option', { value: l.id }, l.nom)),
  );
  return h(
    'div',
    { class: 'bloc' },
    h('h3', {}, 'Entrepôts'),
    ...s.entrepots.map((e) =>
      h(
        'div',
        { class: 'bloc' },
        h('strong', {}, `Entrepôt n° ${e.id} — ${nomLieu(jeu, e.lieu)}`),
        h(
          'span',
          { class: 'aide' },
          ` ${quantite(e.volumeUtilise)} / ${quantite(e.capacite)} de volume · loyer ${eurosEntiers(e.loyerJour)}/jour`,
        ),
        lignesStock(e.quantite),
        formulaireStock(
          jeu,
          s,
          e.lieu,
          { type: 'entrepot', id: e.id },
          [
            { cle: 'acheter', libelle: 'Acheter ici' },
            { cle: 'vendre', libelle: 'Vendre' },
            { cle: 'charger', libelle: 'Charger un véhicule' },
            { cle: 'decharger', libelle: 'Décharger un véhicule' },
          ],
          BIENS.map((_, i) => i),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'danger',
            onclick: () =>
              void jeu.agir({ action: 'rendre_entrepot', entrepot: e.id }).then(alerte),
          },
          'Rendre l’entrepôt (vide)',
        ),
      ),
    ),
    s.entrepots.length === 0
      ? h(
          'p',
          { class: 'aide' },
          'Aucun entrepôt : un entrepôt stocke vos marchandises dans une ville, y compris entre deux modes de transport (port, aéroport).',
        )
      : null,
    h(
      'div',
      { class: 'quantite' },
      choix,
      h(
        'button',
        {
          type: 'button',
          onclick: () =>
            void jeu
              .agir({ action: 'louer_entrepot', societe: s.id, lieu: Number(choix.value) })
              .then(alerte),
        },
        `Louer (${eurosEntiers(regles?.entrepotLoyerJour ?? 0)}/jour)`,
      ),
    ),
  );
}

/** Biens constructibles dans un lieu : extraction sur site fournisseur, usines selon le type de ville. */
function constructibles(jeu: Jeu, lieu: number): number[] {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  const l = monde?.lieux[lieu];
  if (monde === null || regles === null || l === undefined) return [];
  return BIENS.flatMap((b, i) => {
    const niveau = regles.niveaux[i] as 1 | 2 | 3;
    if (niveau === 1)
      return !estVille(l.type) &&
        jeu.etat.monde?.producteurs.some((p) => p.lieu === lieu && p.bien === i)
        ? [i]
        : [];
    return estVille(l.type) &&
      (NIVEAUX_BATIMENTS[niveau].lieux as readonly string[]).includes(l.type)
      ? [i]
      : [];
  });
}

function batiments(jeu: Jeu, s: SocietePublique): HTMLElement {
  const regles = jeu.etat.regles;
  const monde = jeu.etat.monde;
  const lieu = h(
    'select',
    { 'aria-label': 'Lieu du bâtiment' },
    ...(monde?.lieux ?? []).map((l) => h('option', { value: l.id }, l.nom)),
  );
  const bien = h('select', { 'aria-label': 'Bien produit' });
  const maj = (): void => {
    bien.replaceChildren(
      ...constructibles(jeu, Number(lieu.value)).map((i) =>
        h(
          'option',
          { value: i },
          `${BIENS[i]?.nom ?? ''} — ${eurosEntiers(regles?.batiments[(regles.niveaux[i] ?? 1) - 1]?.cout ?? 0)}`,
        ),
      ),
    );
  };
  lieu.addEventListener('change', maj);
  maj();
  return h(
    'div',
    { class: 'bloc' },
    h('h3', {}, 'Bâtiments de production'),
    ...s.batiments.map((b) => {
      const intrants = regles?.intrants[b.bien] ?? [];
      return h(
        'div',
        { class: 'bloc' },
        h(
          'strong',
          {},
          `Bâtiment n° ${b.id} — ${BIENS[b.bien]?.nom ?? ''} à ${nomLieu(jeu, b.lieu)}`,
        ),
        h(
          'span',
          { class: b.arret === null ? 'gain' : 'perte' },
          b.arret === null
            ? ' · en production'
            : b.arret === 'intrants'
              ? ' · arrêté : intrants manquants'
              : ' · arrêté : stock de sortie plein',
        ),
        h(
          'p',
          { class: 'aide' },
          `${quantite(b.volumeJour)} par jour · salaires ${eurosEntiers(b.salaireJour)}/jour`,
        ),
        intrants.length > 0
          ? h(
              'p',
              { class: 'aide' },
              `Intrants (par unité) : ${intrants.map((i) => `${i.qte} × ${BIENS[i.bien]?.nom ?? ''}`).join(', ')} · en stock : ${intrants.map((i) => quantite(b.entree[i.bien] ?? 0)).join(' / ')}`,
            )
          : null,
        h('p', {}, `Produits en stock : ${quantite(b.sortie)} / ${quantite(b.sortieMax)}`),
        intrants.length > 0
          ? formulaireStock(
              jeu,
              s,
              b.lieu,
              { type: 'batiment', id: b.id },
              [
                { cle: 'livrer', libelle: 'Livrer des intrants (depuis un véhicule)' },
                { cle: 'acheter', libelle: 'Acheter des intrants ici' },
              ],
              intrants.map((i) => i.bien),
            )
          : null,
        formulaireStock(
          jeu,
          s,
          b.lieu,
          { type: 'batiment', id: b.id },
          [
            { cle: 'retirer', libelle: 'Charger la production dans un véhicule' },
            { cle: 'vendre', libelle: 'Vendre la production' },
          ],
          [b.bien],
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'danger',
            onclick: () =>
              void jeu.agir({ action: 'demolir_batiment', batiment: b.id }).then(alerte),
          },
          'Démolir (stocks vides)',
        ),
      );
    }),
    s.batiments.length === 0
      ? h(
          'p',
          { class: 'aide' },
          'Aucun bâtiment : extrayez sur un site de ressources, transformez en ville, assemblez dans une grande ville.',
        )
      : null,
    h(
      'div',
      { class: 'quantite' },
      lieu,
      bien,
      h(
        'button',
        {
          type: 'button',
          onclick: () =>
            void jeu
              .agir({
                action: 'construire_batiment',
                societe: s.id,
                lieu: Number(lieu.value),
                bien: BIENS[Number(bien.value)]?.id ?? '',
              })
              .then(alerte),
        },
        'Construire',
      ),
    ),
    h(
      'p',
      { class: 'aide' },
      `Valeur comptable : ${Math.round((regles?.batiments[0]?.revente ?? 0) * 100)} % du prix de construction. Magasin : reporté.`,
    ),
  );
}

/** Entrepôts et production de la société active. */
/** Entrepôts de la société active (loyer, stocks, chargement). */
export function vueEntrepots(jeu: Jeu): HTMLElement {
  const s = jeu.societe();
  return h(
    'section',
    { class: 'vue' },
    h('h2', {}, 'Entrepôts'),
    selecteurSociete(jeu),
    s === undefined ? null : h('div', { class: 'cartes' }, entrepots(jeu, s)),
  );
}

/** Bâtiments de production de la société active. */
export function vueProduction(jeu: Jeu): HTMLElement {
  const s = jeu.societe();
  return h(
    'section',
    { class: 'vue' },
    h('h2', {}, 'Production'),
    selecteurSociete(jeu),
    s === undefined ? null : h('div', { class: 'cartes' }, batiments(jeu, s)),
  );
}
