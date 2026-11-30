import { h, type Enfant } from '../dom.js';

export interface Colonne<T> {
  titre: string;
  /** Valeur de tri et d'export (nombre ou texte). */
  valeur: (ligne: T) => number | string;
  /** Rendu dans le tableau ; par défaut la valeur. */
  afficher?: (ligne: T) => Enfant;
}

/** Tableau triable : clic sur un en-tête (PC) ou liste « Trier par » (mobile, où les lignes deviennent des fiches). */
export function tableauTriable<T>(
  colonnes: Colonne<T>[],
  lignes: T[],
  triInitial: { colonne: number; decroissant: boolean } = { colonne: 0, decroissant: false },
): HTMLElement {
  let tri = { ...triInitial };
  const corps = h('tbody');
  const entetes = colonnes.map((c, i) =>
    h(
      'th',
      { scope: 'col', 'aria-sort': 'none' },
      h('button', { type: 'button', class: 'tri', onclick: () => trier(i) }, c.titre),
    ),
  );
  const choix = h(
    'select',
    { 'aria-label': 'Trier par' },
    ...colonnes.map((c, i) => h('option', { value: i }, c.titre)),
  );
  const sens = h(
    'button',
    { type: 'button', 'aria-label': 'Inverser le tri', onclick: () => trier(tri.colonne, true) },
    '↕',
  );
  choix.addEventListener('change', () => trier(Number(choix.value), false, true));

  const dessiner = (): void => {
    const col = colonnes[tri.colonne] as Colonne<T>;
    const comparer = (a: T, b: T): number => {
      const x = col.valeur(a);
      const y = col.valeur(b);
      const r =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'fr');
      return tri.decroissant ? -r : r;
    };
    corps.replaceChildren(
      ...[...lignes]
        .sort(comparer)
        .map((l) =>
          h(
            'tr',
            {},
            ...colonnes.map((c) =>
              h('td', { 'data-label': c.titre }, c.afficher ? c.afficher(l) : c.valeur(l)),
            ),
          ),
        ),
    );
    entetes.forEach((e, i) =>
      e.setAttribute(
        'aria-sort',
        i === tri.colonne ? (tri.decroissant ? 'descending' : 'ascending') : 'none',
      ),
    );
    choix.value = String(tri.colonne);
  };
  function trier(colonne: number, inverser = false, nouvelle = false): void {
    tri =
      colonne === tri.colonne || inverser
        ? { colonne: tri.colonne, decroissant: !tri.decroissant }
        : {
            colonne,
            decroissant: nouvelle
              ? tri.decroissant
              : typeof (colonnes[colonne] as Colonne<T>).valeur(lignes[0] as T) === 'number',
          };
    dessiner();
  }
  dessiner();
  return h(
    'div',
    { class: 'tableau-trie' },
    h(
      'div',
      { class: 'outils tri-mobile' },
      h('label', { class: 'champ' }, h('span', {}, 'Trier par'), choix),
      sens,
    ),
    h(
      'div',
      { class: 'tableau-defilant' },
      h('table', { class: 'tableau' }, h('thead', {}, h('tr', {}, ...entetes)), corps),
    ),
  );
}

const BOM = String.fromCharCode(0xfeff);

/** Contenu CSV pour un tableur français : séparateur « ; », virgule décimale, BOM UTF-8. */
export function versCsv(entetes: string[], lignes: (string | number)[][]): string {
  const cellule = (v: string | number): string => {
    const t = typeof v === 'number' ? String(v).replace('.', ',') : v;
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return `${BOM}${[entetes, ...lignes].map((l) => l.map(cellule).join(';')).join('\n')}\n`;
}

/** Bouton d'export CSV des données affichées. */
export function boutonCsv(
  fichier: string,
  entetes: string[],
  lignes: () => (string | number)[][],
): HTMLElement {
  return h(
    'button',
    {
      type: 'button',
      onclick: () => {
        const url = URL.createObjectURL(
          new Blob([versCsv(entetes, lignes())], { type: 'text/csv;charset=utf-8' }),
        );
        const a = h('a', { href: url, download: fichier });
        document.body.append(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    },
    'Exporter en CSV',
  );
}
