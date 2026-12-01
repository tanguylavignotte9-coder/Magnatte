import type { EntrepriseFiche, EntrepriseResume, ReponseAnnuaire } from '@magnatte/shared';
import { lire, messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from './etat.js';
import { dateHeure, estVille } from './format.js';

/** Filtres de l'annuaire, gardés entre deux affichages. */
interface Filtres {
  q: string;
  secteur: string;
  genre: string;
  etat: string;
  ville: string;
  page: number;
}
const filtres: Filtres = { q: '', secteur: '', genre: '', etat: '', ville: '', page: 1 };
const PAR_PAGE = 15;

const requete = (f: Filtres): string => {
  const q = new URLSearchParams({ parPage: String(PAR_PAGE), page: String(f.page) });
  for (const [cle, valeur] of [
    ['q', f.q],
    ['secteur', f.secteur],
    ['genre', f.genre],
    ['etat', f.etat],
    ['ville', f.ville],
  ] as const)
    if (valeur !== '') q.set(cle, valeur);
  return q.toString();
};

const LIBELLE_GENRE: Record<string, string> = { joueur: 'Joueur', simule: 'Simulée' };

function ligne(e: EntrepriseResume, ouvrir: (id: number) => void): HTMLElement {
  return h(
    'tr',
    { class: e.moi ? 'ligne-moi' : '' },
    h(
      'td',
      {},
      h(
        'a',
        {
          href: `#/entreprises/annuaire/${e.id}`,
          onclick: (ev) => {
            ev.preventDefault();
            ouvrir(e.id);
          },
        },
        e.nom,
      ),
      e.moi ? h('span', { class: 'badge' }, 'à vous') : null,
      e.etat === 'faillite' ? h('span', { class: 'badge perte' }, 'faillite') : null,
    ),
    h('td', {}, e.proprietaire),
    h('td', {}, e.secteurLibelle),
    h('td', {}, e.siege),
    h('td', {}, e.tailleLibelle),
    h('td', { class: 'num' }, e.nbSites),
    h('td', { class: 'num' }, e.nbVehicules),
  );
}

/** Fiche d'une entreprise : sites (avec lien vers la carte), flotte par mode, taille, état. */
function fiche(
  f: EntrepriseFiche,
  jeu: Jeu,
  versLieu: (lieu: number) => void,
  fermer: () => void,
): HTMLElement {
  const instant = jeu.etat.joueur?.instantMs ?? Date.now();
  const tick = jeu.etat.joueur?.tick ?? 0;
  const quand = (t: number): string => dateHeure(instant - (tick - t) * 60_000);
  return h(
    'aside',
    { class: 'bloc fiche-entreprise' },
    h(
      'button',
      { type: 'button', class: 'fermer', 'aria-label': 'Fermer la fiche', onclick: fermer },
      '×',
    ),
    h('h3', {}, f.nom),
    h(
      'dl',
      { class: 'definitions' },
      h('dt', {}, 'Propriétaire'),
      h('dd', {}, f.proprietaire),
      h('dt', {}, 'Type'),
      h('dd', {}, LIBELLE_GENRE[f.genre] ?? f.genre),
      h('dt', {}, 'Secteur'),
      h('dd', {}, f.secteurLibelle),
      h('dt', {}, 'Siège'),
      h(
        'dd',
        {},
        f.siegeId === null
          ? f.siege
          : h(
              'a',
              {
                href: '#/carte',
                onclick: (ev) => {
                  ev.preventDefault();
                  versLieu(f.siegeId as number);
                },
              },
              f.siege,
            ),
      ),
      h('dt', {}, 'Fondée'),
      h('dd', {}, quand(f.creeTick)),
      h('dt', {}, 'État'),
      h(
        'dd',
        {},
        f.etat === 'active' ? 'Active' : `En faillite depuis le ${quand(f.finTick ?? 0)}`,
      ),
      h('dt', {}, 'Taille'),
      h('dd', {}, `${f.tailleLibelle} (${f.nbSites} site(s), ${f.nbVehicules} véhicule(s))`),
      h('dt', {}, 'Flotte'),
      h(
        'dd',
        {},
        `${f.vehicules.route} camion(s), ${f.vehicules.mer} cargo(s), ${f.vehicules.air} avion(s)`,
      ),
    ),
    h('h4', {}, 'Sites'),
    f.sites.length === 0
      ? h('p', { class: 'aide' }, 'Aucun site.')
      : h(
          'ul',
          { class: 'liste-sites' },
          ...f.sites.map((s) =>
            h(
              'li',
              {},
              h(
                'a',
                {
                  href: '#/carte',
                  title: 'Voir ce lieu sur la carte',
                  onclick: (ev) => {
                    ev.preventDefault();
                    versLieu(s.lieuId);
                  },
                },
                s.lieu,
              ),
              ` — ${s.type === 'entrepot' ? 'Entrepôt' : `Production : ${s.bien ?? '?'}`}`,
            ),
          ),
        ),
    f.moi
      ? h(
          'p',
          { class: 'aide' },
          'C’est votre entreprise : les détails complets sont dans « Mes sociétés ».',
        )
      : null,
  );
}

/** Annuaire des entreprises : recherche, filtres, liste paginée et fiche (sans trésorerie ni compte). */
export function vueAnnuaire(
  jeu: Jeu,
  ficheId: number | null,
  versLieu: (lieu: number) => void,
): HTMLElement {
  const message = h('p', { class: 'aide', role: 'status' }, 'Chargement de l’annuaire…');
  const corps = h('tbody');
  const pied = h('div', { class: 'pagination' });
  const zoneFiche = h('div', { class: 'zone-fiche' });
  const secteur = h(
    'select',
    { 'aria-label': 'Secteur' },
    h('option', { value: '' }, 'Tous les secteurs'),
  );
  const genre = h(
    'select',
    { 'aria-label': 'Type d’entreprise' },
    h('option', { value: '' }, 'Joueurs et simulées'),
    h('option', { value: 'joueur' }, 'Joueurs'),
    h('option', { value: 'simule' }, 'Simulées'),
  );
  const etat = h(
    'select',
    { 'aria-label': 'État' },
    h('option', { value: '' }, 'En activité'),
    h('option', { value: 'faillite' }, 'En faillite'),
  );
  const villes = (jeu.etat.monde?.lieux ?? []).filter((l) => estVille(l.type));
  const ville = h(
    'select',
    { 'aria-label': 'Ville' },
    h('option', { value: '' }, 'Toutes les villes'),
    ...villes.map((l) => h('option', { value: l.id }, l.nom)),
  );
  const recherche = h('input', {
    type: 'search',
    maxlength: 40,
    placeholder: 'Rechercher un nom ou un propriétaire',
    'aria-label': 'Rechercher',
    value: filtres.q,
  });
  genre.value = filtres.genre;
  etat.value = filtres.etat;
  ville.value = filtres.ville;

  const ouvrir = (id: number): void => {
    location.hash = `#/entreprises/annuaire/${id}`;
  };

  const chargerFiche = (id: number | null): void => {
    zoneFiche.replaceChildren();
    if (id === null) return;
    lire<EntrepriseFiche>(`/api/annuaire/entreprise?id=${id}`)
      .then((f) => {
        zoneFiche.replaceChildren(
          fiche(f, jeu, versLieu, () => {
            location.hash = '#/entreprises/annuaire';
          }),
        );
      })
      .catch((e: unknown) => {
        zoneFiche.replaceChildren(h('p', { class: 'aide' }, messageErreur(e)));
      });
  };

  const charger = (): void => {
    lire<ReponseAnnuaire>(`/api/annuaire?${requete(filtres)}`)
      .then((r) => {
        if (secteur.options.length === 1) {
          secteur.append(...r.secteurs.map((x) => h('option', { value: x.cle }, x.libelle)));
          secteur.value = filtres.secteur;
        }
        message.textContent =
          r.total === 0 ? 'Aucune entreprise ne correspond.' : `${r.total} entreprise(s).`;
        corps.replaceChildren(...r.entreprises.map((e) => ligne(e, ouvrir)));
        const pages = Math.max(1, Math.ceil(r.total / r.parPage));
        pied.replaceChildren(
          h(
            'button',
            {
              type: 'button',
              disabled: r.page <= 1,
              onclick: () => {
                filtres.page = r.page - 1;
                charger();
              },
            },
            '‹ Précédente',
          ),
          h('span', { class: 'aide' }, `Page ${r.page} sur ${pages}`),
          h(
            'button',
            {
              type: 'button',
              disabled: r.page >= pages,
              onclick: () => {
                filtres.page = r.page + 1;
                charger();
              },
            },
            'Suivante ›',
          ),
        );
      })
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };

  const changer = (): void => {
    filtres.q = recherche.value.trim();
    filtres.secteur = secteur.value;
    filtres.genre = genre.value;
    filtres.etat = etat.value;
    filtres.ville = ville.value;
    filtres.page = 1;
    charger();
  };
  for (const c of [secteur, genre, etat, ville]) c.addEventListener('change', changer);
  let delai = 0;
  recherche.addEventListener('input', () => {
    window.clearTimeout(delai);
    delai = window.setTimeout(changer, 300);
  });

  charger();
  chargerFiche(ficheId);
  return h(
    'section',
    { class: 'vue annuaire' },
    h('h2', {}, 'Annuaire des entreprises'),
    h(
      'p',
      { class: 'aide' },
      'Toutes les entreprises du monde, celles des joueurs comme les simulées. La trésorerie et les comptes ne sont jamais affichés.',
    ),
    h('div', { class: 'filtres' }, recherche, secteur, genre, etat, ville),
    message,
    h(
      'div',
      { class: 'annuaire-corps' },
      h(
        'div',
        { class: 'annuaire-liste' },
        h(
          'table',
          { class: 'tableau-fiche compact' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              ...['Entreprise', 'Propriétaire', 'Secteur', 'Siège', 'Taille', 'Sites', 'Véh.'].map(
                (t) => h('th', {}, t),
              ),
            ),
          ),
          corps,
        ),
        pied,
      ),
      zoneFiche,
    ),
  );
}

/** Entreprises présentes dans une ville (siège ou site), pour la fiche de ville : liens vers l'annuaire. */
export function entreprisesDeLaVille(jeu: Jeu, lieu: number): HTMLElement {
  const instant = jeu.etat.joueur?.instantMs ?? Date.now();
  const tick = jeu.etat.joueur?.tick ?? 0;
  const liste = h('ul', { class: 'liste-sites' }, h('li', { class: 'aide' }, 'Chargement…'));
  lire<ReponseAnnuaire>(`/api/annuaire?ville=${lieu}&parPage=50`)
    .then((r) => {
      liste.replaceChildren(
        ...(r.entreprises.length === 0
          ? [h('li', { class: 'aide' }, 'Aucune entreprise.')]
          : r.entreprises.map((e) =>
              h(
                'li',
                {},
                h('a', { href: `#/entreprises/annuaire/${e.id}` }, e.nom),
                ` — ${e.secteurLibelle}, ${e.tailleLibelle.toLowerCase()}, créée le ${dateHeure(instant - (tick - e.creeTick) * 60_000)}`,
              ),
            )),
      );
    })
    .catch((e: unknown) => {
      liste.replaceChildren(h('li', { class: 'aide' }, messageErreur(e)));
    });
  return h('div', { class: 'entreprises-ville' }, h('h4', {}, 'Entreprises présentes'), liste);
}
