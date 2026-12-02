import {
  THEMES_WIKI,
  formaterValeur,
  genererWiki,
  texteDePage,
  type Bloc,
  type MondePublic,
  type PageWiki,
  type Segment,
  type WikiDonnees,
} from '@magnatte/shared';
import { lire, messageErreur } from '../api.js';
import { h, type Enfant } from '../dom.js';
import { TEXTES } from '../jeu/ambiance.js';

let donneesEnCache: WikiDonnees | null = null;
let recherche = '';

function segments(liste: Segment[]): Enfant[] {
  return liste.map((s) => {
    if (s.t === 'texte') return s.v;
    if (s.t === 'lien') return h('a', { href: `#/wiki/${s.page}` }, s.libelle);
    if (s.t === 'donnee') return h('span', { class: 'champ-valeur', title: s.libelle }, s.texte);
    return h('span', { class: 'champ-valeur', title: `${s.libelle} (${s.id})` }, formaterValeur(s));
  });
}

function bloc(b: Bloc): HTMLElement {
  switch (b.type) {
    case 'paragraphe':
      return h('p', {}, ...segments(b.segments));
    case 'titre':
      return h('h3', {}, b.texte);
    case 'liste':
      return h('ul', {}, ...b.items.map((i) => h('li', {}, ...segments(i))));
    case 'tableau':
      return h(
        'div',
        { class: 'tableau-defilant' },
        h(
          'table',
          { class: 'tableau' },
          h('thead', {}, h('tr', {}, ...b.entetes.map((e) => h('th', {}, e)))),
          h(
            'tbody',
            {},
            ...b.lignes.map((l) =>
              h(
                'tr',
                {},
                ...l.map((c, i) => h('td', { 'data-label': b.entetes[i] ?? '' }, ...segments(c))),
              ),
            ),
          ),
        ),
      );
  }
}

function index(pages: PageWiki[]): HTMLElement {
  const resultats = h('div', { class: 'wiki-resultats' });
  const champ = h('input', {
    type: 'search',
    placeholder: 'Rechercher dans le manuel…',
    'aria-label': 'Rechercher dans le manuel',
    value: recherche,
  });
  const textes = new Map(pages.map((p) => [p.id, texteDePage(p)]));
  const lienPage = (p: PageWiki): HTMLElement =>
    h(
      'li',
      {},
      h('a', { href: `#/wiki/${p.id}` }, p.titre),
      p.resume === '' ? null : h('span', { class: 'aide' }, ` — ${p.resume}`),
    );
  const dessiner = (): void => {
    recherche = champ.value;
    const terme = recherche.trim().toLowerCase();
    resultats.replaceChildren();
    if (terme !== '') {
      const trouvees = pages.filter((p) => (textes.get(p.id) ?? '').includes(terme));
      resultats.append(
        trouvees.length === 0
          ? h('p', { class: 'aide' }, 'Aucune page ne correspond.')
          : h('ul', { class: 'wiki-liste' }, ...trouvees.map(lienPage)),
      );
      return;
    }
    for (const theme of THEMES_WIKI) {
      const duTheme = pages.filter((p) => p.theme === theme.id);
      if (duTheme.length === 0) continue;
      // Les pages de détail (un bien, une ville) restent derrière la page d'index de leur thème.
      const principales = duTheme.filter((p) => !/^(bien|ville)-/.test(p.id));
      resultats.append(
        h(
          'section',
          { class: 'wiki-theme' },
          h('h3', {}, theme.titre),
          h('ul', { class: 'wiki-liste' }, ...principales.map(lienPage)),
        ),
      );
    }
  };
  champ.addEventListener('input', dessiner);
  dessiner();
  return h(
    'div',
    {},
    h('h2', {}, 'Wiki'),
    h(
      'p',
      { class: 'aide' },
      'Les règles du jeu, avec les valeurs en vigueur. Les chiffres sont lus en direct dans les réglages.',
    ),
    h('div', { class: 'outils' }, champ),
    resultats,
  );
}

function page(p: PageWiki, pages: PageWiki[]): HTMLElement {
  const theme = THEMES_WIKI.find((t) => t.id === p.theme);
  const voisines = pages.filter(
    (x) => x.theme === p.theme && x.id !== p.id && !/^(bien|ville)-/.test(x.id),
  );
  return h(
    'article',
    { class: 'wiki-page' },
    h(
      'nav',
      { class: 'aide', 'aria-label': 'Fil d’Ariane' },
      h('a', { href: '#/wiki' }, TEXTES.manuel.titre),
      theme === undefined ? null : ` › ${theme.titre}`,
    ),
    h('h2', {}, p.titre),
    ...p.blocs.map(bloc),
    voisines.length > 0
      ? h(
          'footer',
          { class: 'wiki-voisines' },
          h('strong', {}, 'Dans le même thème'),
          h(
            'ul',
            {},
            ...voisines.map((v) => h('li', {}, h('a', { href: `#/wiki/${v.id}` }, v.titre))),
          ),
        )
      : null,
  );
}

/** Wiki en jeu : pages générées depuis le registre de variables (valeurs relues à chaque ouverture) et les données. */
export function vueWiki(monde: MondePublic | null, chemin: string): HTMLElement {
  const conteneur = h('section', { class: 'vue' });
  const dessiner = (donnees: WikiDonnees): void => {
    const pages = genererWiki({ valeurs: donnees.valeurs, monde, catalogue: donnees.catalogue });
    const demandee = pages.find((p) => p.id === chemin);
    conteneur.replaceChildren(
      chemin === ''
        ? index(pages)
        : demandee === undefined
          ? h(
              'div',
              {},
              h('p', { class: 'erreur' }, 'Cette page du manuel n’existe pas.'),
              h('a', { href: '#/wiki' }, 'Retour au manuel'),
            )
          : page(demandee, pages),
    );
  };
  if (donneesEnCache !== null) dessiner(donneesEnCache);
  else conteneur.append(h('p', { class: 'chargement' }, TEXTES.chargement.manuel));
  lire<WikiDonnees>('/api/wiki')
    .then((donnees) => {
      donneesEnCache = donnees;
      dessiner(donnees);
    })
    .catch((e: unknown) => {
      if (donneesEnCache === null)
        conteneur.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e)));
    });
  return conteneur;
}
