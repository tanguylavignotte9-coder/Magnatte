type Valeur = string | number | boolean | undefined | ((evenement: Event) => void);
export type Enfant = Node | string | number | null | false | undefined;

/** Crée un élément DOM (jamais d'innerHTML : le texte est toujours inséré comme texte). */
export function h<K extends keyof HTMLElementTagNameMap>(
  balise: K,
  attributs: Record<string, Valeur> = {},
  ...enfants: Enfant[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs)) {
    if (valeur === undefined || valeur === false) continue;
    if (typeof valeur === 'function') element.addEventListener(nom.slice(2), valeur);
    else if (nom === 'class') element.className = String(valeur);
    else if (nom === 'value') (element as unknown as HTMLInputElement).value = String(valeur);
    else if (nom === 'checked') (element as unknown as HTMLInputElement).checked = true;
    else element.setAttribute(nom, valeur === true ? '' : String(valeur));
  }
  ajouter(element, enfants);
  return element;
}

export function ajouter(parent: Node, enfants: Enfant[]): void {
  for (const enfant of enfants) {
    if (enfant === null || enfant === false || enfant === undefined) continue;
    parent.appendChild(
      typeof enfant === 'object' ? enfant : document.createTextNode(String(enfant)),
    );
  }
}

export function vider(element: Element): void {
  element.replaceChildren();
}

const formatNombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 });
const formatDate = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Europe/Paris',
});

export const nombre = (n: number): string => formatNombre.format(n);
export const date = (ms: number): string => formatDate.format(new Date(ms));
export const valeurTexte = (v: number | boolean | null): string =>
  v === null ? '—' : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : nombre(v);

export function octets(n: number): string {
  if (n < 1024) return `${n} o`;
  const un = (x: number): string => nombre(Math.round(x * 10) / 10);
  if (n < 1024 * 1024) return `${un(n / 1024)} Ko`;
  return `${un(n / (1024 * 1024))} Mo`;
}

const NS_SVG = 'http://www.w3.org/2000/svg';

/** Crée un élément SVG (même convention que `h`). */
export function s<K extends keyof SVGElementTagNameMap>(
  balise: K,
  attributs: Record<string, string | number | undefined | ((evenement: Event) => void)> = {},
  ...enfants: Enfant[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS_SVG, balise);
  for (const [nom, valeur] of Object.entries(attributs)) {
    if (valeur === undefined) continue;
    if (typeof valeur === 'function') element.addEventListener(nom.slice(2), valeur);
    else element.setAttribute(nom, String(valeur));
  }
  for (const enfant of enfants) {
    if (enfant === null || enfant === false || enfant === undefined) continue;
    element.appendChild(
      typeof enfant === 'object' ? enfant : document.createTextNode(String(enfant)),
    );
  }
  return element;
}
