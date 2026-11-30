import { CATEGORIES, type VariableInfo } from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { h, valeurTexte, type Enfant } from '../dom.js';
import type { Onglet } from './admin.js';

interface Famille {
  titre: string;
  /** Sous-groupes par bien (ex. production.intrant.<bien>.<intrant>), ou variables directes. */
  directes: VariableInfo[];
  sousGroupes: Map<string, VariableInfo[]>;
}

const normaliser = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** « Prix de base : Blé » → famille « Prix de base », nom « Blé ». */
function decouper(v: VariableInfo): { famille: string; nom: string } {
  const i = v.libelle.indexOf(' : ');
  return i > 0
    ? { famille: v.libelle.slice(0, i), nom: v.libelle.slice(i + 3) }
    : { famille: 'Général', nom: v.libelle };
}

function ligneVariable(
  v: VariableInfo,
  nom: string,
  remplacer: (v: VariableInfo) => void,
): HTMLElement {
  const erreur = h('div', { class: 'erreur', role: 'alert' });
  const info = h('div', { class: 'aide' });
  const entree =
    v.type === 'booleen'
      ? h('input', {
          type: 'checkbox',
          ...(v.valeur === true ? { checked: true } : {}),
          'aria-label': v.libelle,
        })
      : h('input', {
          type: 'number',
          step: v.type === 'entier' ? 1 : 'any',
          ...(v.min !== null ? { min: v.min } : {}),
          ...(v.max !== null ? { max: v.max } : {}),
          value: String(v.valeur),
          inputmode: 'decimal',
          'aria-label': v.libelle,
        });
  const lue = (): number | boolean | null =>
    v.type === 'booleen'
      ? entree.checked
      : entree.value.trim() === ''
        ? null
        : Number(entree.value);
  const appliquer = (chemin: string, corps: Record<string, unknown>): void => {
    erreur.textContent = '';
    envoyer<VariableInfo>(chemin, corps)
      .then((maj) => {
        remplacer(maj);
      })
      .catch((e: unknown) => {
        erreur.textContent = messageErreur(e);
      });
  };
  const enregistrer = (): void => {
    appliquer('/api/admin/variables/modifier', { id: v.id, valeur: lue() });
  };
  entree.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') enregistrer();
  });
  info.textContent = `Défaut : ${valeurTexte(v.defaut)}${v.min !== null ? ` · Min : ${valeurTexte(v.min)}` : ''}${v.max !== null ? ` · Max : ${valeurTexte(v.max)}` : ''}${v.unite !== '' ? ` · Unité : ${v.unite}` : ''}`;
  return h(
    'div',
    { class: `variable${v.modifiee ? ' modifiee' : ''}`, 'data-id': v.id },
    h(
      'div',
      { class: 'variable-tete' },
      h('strong', {}, nom),
      v.modifiee ? h('span', { class: 'badge modifie' }, 'modifiée') : null,
      v.redemarrage ? h('span', { class: 'badge redemarrage' }, 'redémarrage requis') : null,
      v.enAttente ? h('span', { class: 'badge attente' }, 'prise en compte au redémarrage') : null,
    ),
    h('code', { class: 'identifiant' }, v.id),
    h('p', { class: 'aide' }, v.description),
    h(
      'div',
      { class: 'variable-edition' },
      entree,
      v.unite !== '' ? h('span', {}, v.unite) : null,
      h('button', { type: 'button', class: 'principal', onclick: enregistrer }, 'Enregistrer'),
      h(
        'button',
        {
          type: 'button',
          disabled: !v.modifiee,
          onclick: () => {
            appliquer('/api/admin/variables/defaut', { id: v.id });
          },
        },
        'Valeur par défaut',
      ),
    ),
    info,
    erreur,
  );
}

export const onglet: Onglet = (conteneur) => {
  let variables: VariableInfo[] = [];
  const filtres = { texte: '', categorie: '', modifiees: false, redemarrage: false };
  const liste = h('div', { class: 'groupes' });
  const compteur = h('p', { class: 'aide', role: 'status' });

  const remplacer = (maj: VariableInfo): void => {
    variables = variables.map((v) => (v.id === maj.id ? maj : v));
    dessiner();
  };

  const groupe = (
    titre: string,
    nb: number,
    ouvert: boolean,
    niveau: string,
    ...contenu: Enfant[]
  ): HTMLElement =>
    h(
      'details',
      { class: `groupe ${niveau}`, ...(ouvert ? { open: true } : {}) },
      h('summary', {}, `${titre} (${nb})`),
      ...contenu,
    );

  function dessiner(): void {
    const recherche = normaliser(filtres.texte.trim());
    const retenues = variables.filter(
      (v) =>
        (filtres.categorie === '' || v.categorie === filtres.categorie) &&
        (!filtres.modifiees || v.modifiee || v.enAttente) &&
        (!filtres.redemarrage || v.redemarrage) &&
        (recherche === '' ||
          normaliser(`${v.libelle} ${v.id} ${v.description}`).includes(recherche)),
    );
    compteur.textContent = `${retenues.length} variable${retenues.length > 1 ? 's' : ''} sur ${variables.length}.`;
    const filtre = recherche !== '' || filtres.modifiees || filtres.redemarrage;
    const blocs: HTMLElement[] = [];
    for (const categorie of CATEGORIES) {
      const deLaCategorie = retenues.filter((v) => v.categorie === categorie);
      if (deLaCategorie.length === 0) continue;
      const familles = new Map<string, Famille>();
      for (const v of deLaCategorie) {
        const { famille } = decouper(v);
        const f: Famille = familles.get(famille) ?? {
          titre: famille,
          directes: [],
          sousGroupes: new Map(),
        };
        familles.set(famille, f);
        const parties = v.id.split('.');
        // Sous-groupe par bien pour les variables à quatre segments (ex. intrant.<bien>.<intrant>).
        const bien = parties.length >= 4 ? (parties[2] as string) : null;
        if (bien === null) f.directes.push(v);
        else f.sousGroupes.set(bien, [...(f.sousGroupes.get(bien) ?? []), v]);
      }
      const contenuFamilles = [...familles.values()].map((f) => {
        const total =
          f.directes.length + [...f.sousGroupes.values()].reduce((a, l) => a + l.length, 0);
        return groupe(
          f.titre,
          total,
          filtre || f.directes.some((v) => v.modifiee),
          'famille',
          ...f.directes.map((v) => ligneVariable(v, decouper(v).nom, remplacer)),
          ...[...f.sousGroupes.entries()].map(([bien, l]) =>
            groupe(
              bien,
              l.length,
              filtre,
              'bien',
              ...l.map((v) => ligneVariable(v, v.libelle, remplacer)),
            ),
          ),
        );
      });
      blocs.push(
        groupe(
          categorie,
          deLaCategorie.length,
          filtre || filtres.categorie !== '',
          'categorie',
          ...contenuFamilles,
        ),
      );
    }
    liste.replaceChildren(
      ...(blocs.length > 0 ? blocs : [h('p', { class: 'aide' }, 'Aucune variable ne correspond.')]),
    );
  }

  const recherche = h('input', {
    type: 'search',
    placeholder: 'Rechercher une variable…',
    'aria-label': 'Rechercher une variable',
    oninput: (e) => {
      filtres.texte = (e.target as HTMLInputElement).value;
      dessiner();
    },
  });
  const categorie = h(
    'select',
    {
      'aria-label': 'Catégorie',
      onchange: (e) => {
        filtres.categorie = (e.target as HTMLSelectElement).value;
        dessiner();
      },
    },
    h('option', { value: '' }, 'Toutes les catégories'),
    ...CATEGORIES.map((c) => h('option', { value: c }, c)),
  );
  const case_ = (libelle: string, cle: 'modifiees' | 'redemarrage'): HTMLElement =>
    h(
      'label',
      { class: 'case' },
      h('input', {
        type: 'checkbox',
        onchange: (e) => {
          filtres[cle] = (e.target as HTMLInputElement).checked;
          dessiner();
        },
      }),
      libelle,
    );

  conteneur.append(
    h(
      'div',
      { class: 'outils' },
      recherche,
      categorie,
      case_('Modifiées seulement', 'modifiees'),
      case_('Redémarrage requis', 'redemarrage'),
    ),
    compteur,
    h(
      'p',
      { class: 'aide' },
      'Une modification s’applique au tick suivant, sauf les variables « redémarrage requis » (prises en compte au prochain redémarrage ou à la prochaine nouvelle partie).',
    ),
    liste,
  );
  lire<VariableInfo[]>('/api/admin/variables')
    .then((v) => {
      variables = v;
      dessiner();
    })
    .catch((e: unknown) => {
      liste.textContent = messageErreur(e);
    });
  return undefined;
};
