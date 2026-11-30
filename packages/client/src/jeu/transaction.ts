import {
  BIENS,
  devisTransaction,
  prixSelonStock,
  type EntreeMarche,
  type SensTransaction,
} from '@magnatte/shared';
import { h } from '../dom.js';
import type { Jeu, VehiculeAvecSociete } from './etat.js';
import { ecartPourcent, euros, quantite } from './format.js';
import { notifier } from './notifications.js';

/** Prix local du moment : fonction directe du stock. */
const prixActuel = (e: EntreeMarche): number =>
  prixSelonStock(e.stock, e.cible, e.prixBase, e.sensibilite, e.prixMin, e.prixMax);

/** Entrée de la formule d'impact pour un marché local (même formule que le serveur). */
export function entreeMarche(jeu: Jeu, lieu: number, bien: number): EntreeMarche | null {
  const m = jeu.marche(lieu, bien);
  const regles = jeu.etat.regles;
  if (m === null || regles === null) return null;
  return {
    stock: m.stock,
    cible: m.cible,
    prixBase: regles.prixBase[bien] ?? 0,
    sensibilite: regles.sensibilitePrix,
    prixMin: regles.prixMin,
    prixMax: regles.prixMax,
  };
}

/** Camions à l'arrêt dans ce lieu qui peuvent acheter ou vendre ce bien. */
export function vehiculesConcernes(
  jeu: Jeu,
  sens: SensTransaction,
  lieu: number,
  bien: number,
): VehiculeAvecSociete[] {
  return jeu.vehicules().filter((v) => {
    if (v.trajet !== null || v.lieu !== lieu) return false;
    return sens === 'achat'
      ? v.cargaison === null || v.cargaison.bien === bien
      : v.cargaison?.bien === bien;
  });
}

/** Plus grande quantité entière achetable : stock, place dans le camion et trésorerie. */
export function quantiteMax(
  jeu: Jeu,
  sens: SensTransaction,
  vehicule: VehiculeAvecSociete,
  lieu: number,
  bien: number,
): number {
  const regles = jeu.etat.regles;
  if (regles === null) return 0;
  if (sens === 'vente') return Math.floor(vehicule.cargaison?.quantite ?? 0);
  const entree = entreeMarche(jeu, lieu, bien);
  const societe = jeu.etat.joueur?.societes.find((x) => x.id === vehicule.societe);
  if (entree === null || societe === undefined) return 0;
  const volume = regles.volumes[bien] ?? 1;
  const libre =
    regles.vehicules[vehicule.mode].capacite / volume - (vehicule.cargaison?.quantite ?? 0);
  let haut = Math.max(0, Math.floor(Math.min(entree.stock, libre + 1e-9)));
  let bas = 0;
  while (bas < haut) {
    const milieu = Math.ceil((bas + haut) / 2);
    if (devisTransaction(entree, milieu, 'achat').total <= societe.tresorerie) bas = milieu;
    else haut = milieu - 1;
  }
  return bas;
}

/** Boîte de dialogue d'achat ou de vente : quantité, estimation exacte du prix, confirmation. */
export function ouvrirTransaction(
  jeu: Jeu,
  sens: SensTransaction,
  lieu: number,
  bien: number,
): void {
  const candidats = vehiculesConcernes(jeu, sens, lieu, bien);
  if (candidats.length === 0) {
    notifier(
      sens === 'achat'
        ? 'Aucun de vos véhicules ne peut charger ce bien ici.'
        : 'Aucun de vos véhicules ici ne porte ce bien.',
      true,
    );
    return;
  }
  const donnees = BIENS[bien];
  const nomLieu = jeu.etat.monde?.lieux[lieu]?.nom ?? '';
  const dialogue = h('dialog', { class: 'dialogue', 'aria-labelledby': 'titre-transaction' });
  const choixVehicule = h(
    'select',
    { 'aria-label': 'Véhicule' },
    ...candidats.map((v) =>
      h(
        'option',
        { value: v.id },
        `Véhicule n° ${v.id}${v.cargaison === null ? ' (vide)' : ` (${quantite(v.cargaison.quantite)} × ${BIENS[v.cargaison.bien]?.nom ?? ''})`}`,
      ),
    ),
  );
  const champ = h('input', {
    type: 'number',
    inputmode: 'numeric',
    min: 1,
    step: 1,
    value: 1,
    'aria-label': 'Quantité',
  });
  const infos = h('p', { class: 'aide' });
  const apercu = h('div', { class: 'apercu', 'aria-live': 'polite' });
  const message = h('p', { class: 'erreur', role: 'alert' });
  const confirmer = h(
    'button',
    { type: 'button', class: 'principal' },
    sens === 'achat' ? 'Acheter' : 'Vendre',
  );
  const courant = (): VehiculeAvecSociete =>
    candidats.find((v) => String(v.id) === choixVehicule.value) ??
    (candidats[0] as VehiculeAvecSociete);
  const quantiteSaisie = (): number => Math.max(0, Math.floor(Number(champ.value) || 0));

  const rafraichir = (): void => {
    const v = courant();
    const max = quantiteMax(jeu, sens, v, lieu, bien);
    const entree = entreeMarche(jeu, lieu, bien);
    const q = quantiteSaisie();
    infos.textContent =
      sens === 'achat'
        ? `Maximum : ${quantite(max)} unités (stock local, place dans le camion et trésorerie).`
        : `Cargaison : ${quantite(v.cargaison?.quantite ?? 0)} unités.`;
    apercu.replaceChildren();
    confirmer.disabled = q < 1 || q > max || entree === null;
    if (entree === null || q < 1) return;
    const devis = devisTransaction(entree, Math.min(q, Math.max(max, 1)), sens);
    const lignes: [string, string][] = [
      [sens === 'achat' ? 'Coût estimé' : 'Recette estimée', euros(devis.total)],
      ['Prix moyen', `${euros(devis.prixMoyen)} l’unité`],
      [
        'Prix local ensuite',
        `${euros(devis.prixApres)} (${ecartPourcent(devis.prixApres / prixActuel(entree))})`,
      ],
    ];
    if (sens === 'vente' && v.cargaison !== null && v.cargaison.quantite > 0) {
      const coutPart = (v.cargaison.cout * q) / v.cargaison.quantite;
      const profit = devis.total - coutPart;
      lignes.push(['Profit estimé', `${profit >= 0 ? '+' : '−'}${euros(Math.abs(profit))}`]);
    }
    if (q > max) lignes.push(['Attention', 'Quantité trop élevée pour cette transaction.']);
    for (const [k, valeur] of lignes)
      apercu.append(h('div', { class: 'apercu-ligne' }, h('span', {}, k), h('strong', {}, valeur)));
  };

  const fermer = (): void => {
    dialogue.close();
    dialogue.remove();
  };
  confirmer.addEventListener('click', () => {
    const v = courant();
    confirmer.disabled = true;
    message.textContent = '';
    const intention =
      sens === 'achat'
        ? ({
            action: 'acheter',
            cible: { type: 'vehicule', id: v.id },
            bien: donnees?.id ?? '',
            quantite: quantiteSaisie(),
          } as const)
        : ({
            action: 'vendre',
            source: { type: 'vehicule', id: v.id },
            bien: BIENS[bien]?.id ?? '',
            quantite: quantiteSaisie(),
          } as const);
    void jeu.agir(intention).then((r) => {
      if (r.ok) {
        notifier(r.message);
        fermer();
      } else {
        message.textContent = r.erreur;
        rafraichir();
      }
    });
  });
  choixVehicule.addEventListener('change', rafraichir);
  champ.addEventListener('input', rafraichir);
  dialogue.addEventListener('close', () => dialogue.remove());

  dialogue.append(
    h(
      'form',
      {
        method: 'dialog',
        onsubmit: (e) => {
          e.preventDefault();
          if (!confirmer.disabled) confirmer.click();
        },
      },
      h(
        'h2',
        { id: 'titre-transaction' },
        `${sens === 'achat' ? 'Acheter' : 'Vendre'} : ${donnees?.nom ?? ''}`,
      ),
      h('p', { class: 'aide' }, `À ${nomLieu}`),
      candidats.length > 1
        ? h('label', { class: 'champ' }, h('span', {}, 'Véhicule'), choixVehicule)
        : null,
      h(
        'label',
        { class: 'champ' },
        h('span', {}, 'Quantité (unités)'),
        h(
          'div',
          { class: 'quantite' },
          champ,
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                champ.value = String(Math.max(1, quantiteMax(jeu, sens, courant(), lieu, bien)));
                rafraichir();
              },
            },
            'Max',
          ),
        ),
      ),
      infos,
      apercu,
      message,
      h(
        'div',
        { class: 'actions' },
        h('button', { type: 'button', onclick: fermer }, 'Annuler'),
        confirmer,
      ),
    ),
  );
  document.body.append(dialogue);
  dialogue.showModal();
  rafraichir();
  champ.focus();
  champ.select();
}
