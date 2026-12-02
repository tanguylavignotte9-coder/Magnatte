import type { Catalogue, Champ, EntiteListe } from '@magnatte/shared';
import { h } from '../dom.js';

/** Formulaire généré depuis un schéma de champs : `lire` retourne la valeur ou lève une erreur en français. */
export interface Formulaire {
  element: HTMLElement;
  lire: () => unknown;
}

export interface ContexteFormulaire {
  catalogue: Catalogue;
  /** Identifiant figé (entrée existante). */
  idFige: boolean;
}

const optionsReference = (
  c: Catalogue,
  entite: EntiteListe,
): { valeur: string; libelle: string }[] =>
  (c[entite] as { id: string; nom: string }[]).map((x) => ({
    valeur: x.id,
    libelle: `${x.nom} (${x.id})`,
  }));

function champ(def: Champ, valeur: unknown, ctx: ContexteFormulaire): Formulaire {
  const etiquette = (contenu: HTMLElement): HTMLElement =>
    h(
      'label',
      { class: 'champ-form', title: 'aide' in def ? def.aide : undefined },
      h('span', {}, def.libelle),
      contenu,
    );
  switch (def.type) {
    case 'texte': {
      const e = h('input', {
        type: 'text',
        value: typeof valeur === 'string' ? valeur : '',
        ...(def.cle === 'id' && ctx.idFige ? { disabled: true } : {}),
      });
      return { element: etiquette(e), lire: () => e.value };
    }
    case 'nombre': {
      const e = h('input', {
        type: 'number',
        step: def.entier === true ? 1 : 'any',
        min: def.min,
        max: def.max,
        value: typeof valeur === 'number' ? String(valeur) : '',
        inputmode: 'decimal',
      });
      const unite = def.unite !== undefined ? h('small', {}, ` ${def.unite}`) : null;
      return {
        element: h(
          'label',
          { class: 'champ-form', title: def.aide },
          h('span', {}, def.libelle),
          e,
          unite,
        ),
        lire: () => {
          if (e.value.trim() === '') throw new Error(`${def.libelle} : valeur manquante.`);
          return Number(e.value);
        },
      };
    }
    case 'booleen': {
      const e = h('input', { type: 'checkbox', ...(valeur === true ? { checked: true } : {}) });
      return { element: etiquette(e), lire: () => e.checked };
    }
    case 'choix':
    case 'reference': {
      const options =
        def.type === 'choix' ? def.options : optionsReference(ctx.catalogue, def.entite);
      const e = h(
        'select',
        {},
        ...options.map((o) =>
          h(
            'option',
            { value: o.valeur, ...(o.valeur === valeur ? { selected: true } : {}) },
            o.libelle,
          ),
        ),
      );
      return { element: etiquette(e), lire: () => e.value };
    }
    case 'multi': {
      const options =
        def.options ??
        (def.entite !== undefined ? optionsReference(ctx.catalogue, def.entite) : []);
      const choisis = new Set(Array.isArray(valeur) ? (valeur as string[]) : []);
      const cases = options.map((o) => ({
        o,
        e: h('input', { type: 'checkbox', ...(choisis.has(o.valeur) ? { checked: true } : {}) }),
      }));
      return {
        element: h(
          'fieldset',
          { class: 'multi-form', title: def.aide },
          h('legend', {}, def.libelle),
          h(
            'div',
            { class: 'multi-grille' },
            ...cases.map(({ o, e }) => h('label', { class: 'multi-case' }, e, ` ${o.libelle}`)),
          ),
        ),
        lire: () => cases.filter((x) => x.e.checked).map((x) => x.o.valeur),
      };
    }
    case 'objet': {
      const sous = def.champs.map((d) =>
        champ(d, (valeur as Record<string, unknown> | undefined)?.[d.cle], ctx),
      );
      return {
        element: h('fieldset', {}, h('legend', {}, def.libelle), ...sous.map((s) => s.element)),
        lire: () =>
          Object.fromEntries(def.champs.map((d, i) => [d.cle, (sous[i] as Formulaire).lire()])),
      };
    }
    case 'liste': {
      const lignes: { el: HTMLElement; sous: Formulaire[] }[] = [];
      const conteneur = h('div', { class: 'liste-form' });
      const ajouterLigne = (v: Record<string, unknown> | undefined): void => {
        const sous = def.champs.map((d) => champ(d, v?.[d.cle], { ...ctx, idFige: false }));
        const ligne = { el: h('div', { class: 'ligne-form' }), sous };
        ligne.el.append(
          ...sous.map((s) => s.element),
          h(
            'button',
            {
              type: 'button',
              class: 'bouton petit',
              'aria-label': 'Retirer cette ligne',
              onclick: () => {
                lignes.splice(lignes.indexOf(ligne), 1);
                ligne.el.remove();
              },
            },
            '✕',
          ),
        );
        lignes.push(ligne);
        conteneur.append(ligne.el);
      };
      for (const v of Array.isArray(valeur) ? (valeur as Record<string, unknown>[]) : [])
        ajouterLigne(v);
      return {
        element: h(
          'fieldset',
          { class: 'liste-fieldset' },
          h('legend', {}, def.libelle),
          conteneur,
          h(
            'button',
            {
              type: 'button',
              class: 'bouton petit',
              onclick: () => {
                ajouterLigne(undefined);
              },
            },
            'Ajouter une ligne',
          ),
        ),
        lire: () =>
          lignes.map((l) =>
            Object.fromEntries(def.champs.map((d, i) => [d.cle, (l.sous[i] as Formulaire).lire()])),
          ),
      };
    }
    case 'dictionnaire': {
      const lignes: { el: HTMLElement; cle: HTMLInputElement; val: HTMLInputElement }[] = [];
      const conteneur = h('div', { class: 'liste-form' });
      const ajouterLigne = (k: string, v: number | ''): void => {
        const cle = h('input', {
          type: 'text',
          value: k,
          placeholder: 'Identifiant du lieu',
          inputmode: 'numeric',
        });
        const val = h('input', {
          type: 'number',
          step: 'any',
          min: def.min,
          max: def.max,
          value: String(v),
        });
        const ligne = {
          el: h(
            'div',
            { class: 'ligne-form' },
            cle,
            val,
            h(
              'button',
              {
                type: 'button',
                class: 'bouton petit',
                onclick: () => {
                  lignes.splice(lignes.indexOf(ligne), 1);
                  ligne.el.remove();
                },
              },
              '✕',
            ),
          ),
          cle,
          val,
        };
        lignes.push(ligne);
        conteneur.append(ligne.el);
      };
      for (const [k, v] of Object.entries((valeur ?? {}) as Record<string, number>))
        ajouterLigne(k, v);
      return {
        element: h(
          'fieldset',
          { class: 'liste-fieldset', title: def.aide },
          h('legend', {}, def.libelle),
          conteneur,
          h(
            'button',
            {
              type: 'button',
              class: 'bouton petit',
              onclick: () => {
                ajouterLigne('', '');
              },
            },
            'Ajouter une ligne',
          ),
        ),
        lire: () => {
          const out: Record<string, number> = {};
          for (const l of lignes) {
            if (l.val.value.trim() === '') throw new Error(`${def.libelle} : valeur manquante.`);
            out[l.cle.value.trim()] = Number(l.val.value);
          }
          return out;
        },
      };
    }
  }
}

/** Construit le formulaire d'une entité : champs du schéma, valeurs initiales. */
export function formulaire(
  champs: Champ[],
  valeur: Record<string, unknown> | null,
  ctx: ContexteFormulaire,
): Formulaire {
  const sous = champs.map((d) => champ(d, valeur?.[d.cle], ctx));
  return {
    element: h('div', { class: 'formulaire-catalogue' }, ...sous.map((s) => s.element)),
    lire: () => {
      const out: Record<string, unknown> = {};
      champs.forEach((d, i) => {
        const v = (sous[i] as Formulaire).lire();
        if (!(d.type === 'texte' && d.optionnel === true && v === '')) out[d.cle] = v;
        else out[d.cle] = '';
      });
      return out;
    },
  };
}
