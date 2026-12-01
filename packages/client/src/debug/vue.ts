import {
  CATEGORIES_TRACE,
  GRAVITES_TRACE,
  LIBELLES_CATEGORIES_TRACE,
  LIBELLES_GRAVITES_TRACE,
  LIBELLES_NIVEAUX_TRACE,
  compterParCategorie,
  correspondTrace,
  exporterCsv,
  exporterJsonLignes,
  type CategorieTrace,
  type EtatTrace,
  type EvenementTrace,
  type FiltreTrace,
  type GraviteTrace,
  type SuiviCible,
} from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Jeu } from '../jeu/etat.js';

/** Événements gardés côté client (tampon borné : les plus anciens sont écartés). */
const TAMPON_CLIENT = 5000;
/** Lignes dessinées au plus dans la liste (les plus récentes qui passent les filtres). */
const LIGNES_AFFICHEES = 400;
/** Délai entre deux redessins de la liste, en ms. */
const DELAI_REDESSIN = 400;

const TICKS_PAR_JOUR = 1440;

const heureJeu = (tick: number): string => {
  const jour = Math.floor(tick / TICKS_PAR_JOUR);
  const reste = tick % TICKS_PAR_JOUR;
  const hh = String(Math.floor(reste / 60)).padStart(2, '0');
  const mm = String(reste % 60).padStart(2, '0');
  return `j${jour} ${hh}:${mm}`;
};

interface Cibles {
  societes: { id: number; nom: string; secteur: string; genre: string; etat: string }[];
  biens: { id: number; nom: string }[];
  vehicules: { id: number; societe: number; mode: string }[];
}

interface ReponseDebug {
  etat: EtatTrace;
  totaux: Record<CategorieTrace, number>;
  evenements: EvenementTrace[];
}

const telecharger = (nom: string, contenu: string, type: string): void => {
  const lien = h('a', {
    href: URL.createObjectURL(new Blob([contenu], { type })),
    download: nom,
  });
  document.body.append(lien);
  lien.click();
  lien.remove();
};

/** Menu « Debug » : flux en direct des événements du serveur et des décisions des IA (administrateurs seulement). */
export function vueDebug(jeu: Jeu): { element: HTMLElement; detruire: () => void } {
  let tampon: EvenementTrace[] = [];
  let figes: EvenementTrace[] | null = null;
  let etat: EtatTrace | null = null;
  let selection: EvenementTrace | null = null;
  let suivi: SuiviCible = { societes: [], vehicules: [], biens: [] };
  let noms = new Map<string, string>();
  let sale = true;
  let erreur = '';
  const filtre: FiltreTrace & { categories: CategorieTrace[]; gravites: GraviteTrace[] } = {
    categories: [],
    gravites: [],
    acteur: '',
    bien: '',
    lieu: '',
    vehicule: null,
    texte: '',
    tickMin: null,
    tickMax: null,
    suiviSeulement: false,
  };

  const etatTexte = h('span', { class: 'aide' });
  const message = h('p', { class: 'aide', role: 'status' });
  const liste = h('div', { class: 'debug-liste tableau-defilant' });
  const detail = h('div', { class: 'debug-detail' });
  const compteurs = h('div', { class: 'debug-compteurs' });
  const zoneSuivi = h('div', { class: 'debug-suivi' });
  const resultatsCibles = h('div', { class: 'debug-cibles' });

  const source = (): EvenementTrace[] => figes ?? tampon;
  const filtres = (): EvenementTrace[] => source().filter((e) => correspondTrace(e, filtre));

  // ---------- Rendu ----------
  const ligne = (e: EvenementTrace): HTMLElement =>
    h(
      'button',
      {
        type: 'button',
        class: `debug-ligne grav-${e.gravite}${e.suivi ? ' suivi' : ''}${selection?.id === e.id ? ' choisie' : ''}`,
        onclick: () => {
          selection = e;
          dessinerListe();
          dessinerDetail();
        },
      },
      h('span', { class: 'dbg-tick' }, heureJeu(e.tick)),
      h('span', { class: 'dbg-cat' }, LIBELLES_CATEGORIES_TRACE[e.categorie]),
      h('span', { class: 'dbg-type' }, e.type),
      h('span', { class: 'dbg-msg' }, e.message),
    );

  function dessinerListe(): void {
    const tous = filtres();
    const affiches = tous.slice(-LIGNES_AFFICHEES).reverse();
    liste.replaceChildren(
      ...(affiches.length === 0
        ? [h('p', { class: 'aide' }, 'Aucun événement ne correspond aux filtres.')]
        : affiches.map(ligne)),
    );
    etatTexte.textContent =
      etat === null
        ? 'Connexion à la trace…'
        : `Niveau : ${LIBELLES_NIVEAUX_TRACE[etat.niveau]} · tampon serveur ${etat.nombre} / ${etat.tampon} · ${tous.length} événement(s) filtré(s) sur ${source().length}${figes === null ? '' : ' · affichage figé'}`;
    const c = compterParCategorie(source());
    compteurs.replaceChildren(
      ...CATEGORIES_TRACE.map((k) =>
        h(
          'span',
          { class: 'debug-compteur' },
          `${LIBELLES_CATEGORIES_TRACE[k]} : `,
          h('strong', {}, String(c[k])),
        ),
      ),
    );
  }

  function dessinerDetail(): void {
    if (selection === null) {
      detail.replaceChildren(
        h('p', { class: 'aide' }, 'Cliquez sur un événement pour voir son détail.'),
      );
      return;
    }
    const e = selection;
    detail.replaceChildren(
      h('h3', {}, e.message),
      h(
        'p',
        { class: 'aide' },
        `n° ${e.id} · ${heureJeu(e.tick)} (tick ${e.tick}) · ${LIBELLES_CATEGORIES_TRACE[e.categorie]} · ${LIBELLES_GRAVITES_TRACE[e.gravite]} · ${e.type}`,
      ),
      h('pre', { class: 'debug-json' }, JSON.stringify(e, null, 2)),
    );
  }

  function dessinerSuivi(): void {
    const etiquettes: HTMLElement[] = [];
    const retirer = (cle: keyof SuiviCible, id: number): HTMLElement =>
      h(
        'button',
        {
          type: 'button',
          class: 'debug-puce',
          title: 'Ne plus suivre',
          onclick: () => {
            suivi = { ...suivi, [cle]: suivi[cle].filter((x) => x !== id) };
            void appliquerSuivi();
          },
        },
        `${noms.get(`${cle}:${id}`) ?? `n° ${id}`} ✕`,
      );
    for (const id of suivi.societes) etiquettes.push(retirer('societes', id));
    for (const id of suivi.vehicules) etiquettes.push(retirer('vehicules', id));
    for (const id of suivi.biens) etiquettes.push(retirer('biens', id));
    zoneSuivi.replaceChildren(
      ...(etiquettes.length === 0
        ? [h('p', { class: 'aide' }, 'Aucun élément suivi.')]
        : etiquettes),
    );
  }

  const planifier = (): void => {
    sale = true;
  };
  const minuteur = window.setInterval(() => {
    if (!sale) return;
    sale = false;
    dessinerListe();
  }, DELAI_REDESSIN);

  // ---------- Données ----------
  const ajouter = (evenements: EvenementTrace[]): void => {
    if (evenements.length === 0) return;
    const dernier = tampon[tampon.length - 1]?.id ?? 0;
    const nouveaux = evenements.filter((e) => e.id > dernier);
    tampon = tampon.concat(nouveaux);
    if (tampon.length > TAMPON_CLIENT) tampon = tampon.slice(tampon.length - TAMPON_CLIENT);
    planifier();
  };

  const desabonner = jeu.abonnerDebug((m) => {
    etat = m.etat;
    suivi = m.etat.suivi;
    // Une réponse à l'abonnement (page d'historique) remplace le tampon quand il est vide ou en retard.
    ajouter(m.evenements);
    planifier();
  });

  async function appliquerSuivi(): Promise<void> {
    try {
      const r = await envoyer<{ suivi: SuiviCible }>('/api/admin/debug/suivi', { ...suivi });
      suivi = r.suivi;
      erreur = '';
    } catch (e) {
      erreur = messageErreur(e);
    }
    message.textContent = erreur;
    dessinerSuivi();
  }

  async function chercherCibles(q: string): Promise<void> {
    try {
      const r = await lire<Cibles>(`/api/admin/debug/cibles?q=${encodeURIComponent(q)}`);
      const boutons: HTMLElement[] = [];
      const ajouterCible = (cle: keyof SuiviCible, id: number, libelle: string): void => {
        noms.set(`${cle}:${id}`, libelle);
        boutons.push(
          h(
            'button',
            {
              type: 'button',
              class: 'bouton',
              onclick: () => {
                if (!suivi[cle].includes(id)) suivi = { ...suivi, [cle]: [...suivi[cle], id] };
                void appliquerSuivi();
              },
            },
            `Suivre ${libelle}`,
          ),
        );
      };
      for (const x of r.societes.slice(0, 12))
        ajouterCible('societes', x.id, `${x.nom} (${x.secteur})`);
      for (const x of r.biens.slice(0, 8)) ajouterCible('biens', x.id, `bien ${x.nom}`);
      for (const x of r.vehicules) ajouterCible('vehicules', x.id, `véhicule n° ${x.id}`);
      resultatsCibles.replaceChildren(
        ...(boutons.length === 0 ? [h('p', { class: 'aide' }, 'Aucun résultat.')] : boutons),
      );
    } catch (e) {
      message.textContent = messageErreur(e);
    }
  }

  async function exporter(format: 'jsonl' | 'csv'): Promise<void> {
    // L'export porte sur le tampon du serveur (plus large que l'affichage), avec les mêmes filtres.
    const q = new URLSearchParams();
    if (filtre.categories.length > 0) q.set('categories', filtre.categories.join(','));
    if (filtre.gravites.length > 0) q.set('gravites', filtre.gravites.join(','));
    for (const cle of ['acteur', 'bien', 'lieu', 'texte'] as const) {
      const v = filtre[cle];
      if (v !== undefined && v !== '') q.set(cle, v);
    }
    if (filtre.vehicule != null) q.set('vehicule', String(filtre.vehicule));
    if (filtre.tickMin != null) q.set('tickMin', String(filtre.tickMin));
    if (filtre.tickMax != null) q.set('tickMax', String(filtre.tickMax));
    if (filtre.suiviSeulement === true) q.set('suiviSeulement', '1');
    q.set('limite', '50000');
    try {
      const r = await lire<{ evenements: EvenementTrace[]; total: number }>(
        `/api/admin/debug/evenements?${q.toString()}`,
      );
      telecharger(
        `trace-magnatte.${format === 'csv' ? 'csv' : 'jsonl'}`,
        format === 'csv' ? exporterCsv(r.evenements) : exporterJsonLignes(r.evenements),
        format === 'csv' ? 'text/csv;charset=utf-8' : 'application/x-ndjson',
      );
      message.textContent = `${r.evenements.length} événement(s) exporté(s) sur ${r.total}.`;
    } catch (e) {
      message.textContent = messageErreur(e);
    }
  }

  // ---------- Contrôles ----------
  const champ = (
    libelle: string,
    cle: 'acteur' | 'bien' | 'lieu' | 'texte',
    placeholder = '',
  ): HTMLElement =>
    h(
      'label',
      { class: 'debug-champ' },
      libelle,
      h('input', {
        type: 'search',
        placeholder,
        value: filtre[cle] ?? '',
        oninput: (ev: Event) => {
          filtre[cle] = (ev.target as HTMLInputElement).value;
          planifier();
        },
      }),
    );
  const champNombre = (
    libelle: string,
    cle: 'vehicule' | 'tickMin' | 'tickMax',
    placeholder: string,
  ): HTMLElement =>
    h(
      'label',
      { class: 'debug-champ' },
      libelle,
      h('input', {
        type: 'number',
        min: 0,
        placeholder,
        oninput: (ev: Event) => {
          const v = (ev.target as HTMLInputElement).value;
          filtre[cle] = v === '' ? null : Number(v);
          planifier();
        },
      }),
    );
  const cases = <T extends string>(
    liste: readonly T[],
    libelles: Record<T, string>,
    choisis: T[],
  ): HTMLElement =>
    h(
      'div',
      { class: 'debug-cases' },
      ...liste.map((k) =>
        h(
          'label',
          { class: 'debug-case' },
          h('input', {
            type: 'checkbox',
            onchange: (ev: Event) => {
              const coche = (ev.target as HTMLInputElement).checked;
              const i = choisis.indexOf(k);
              if (coche && i < 0) choisis.push(k);
              if (!coche && i >= 0) choisis.splice(i, 1);
              planifier();
            },
          }),
          libelles[k],
        ),
      ),
    );

  const boutonPause = h(
    'button',
    {
      type: 'button',
      class: 'bouton',
      onclick: () => {
        figes = figes === null ? [...tampon] : null;
        boutonPause.textContent = figes === null ? 'Pause' : 'Reprendre';
        dessinerListe();
      },
    },
    'Pause',
  );

  const recherche = h('input', {
    type: 'search',
    placeholder: 'Entreprise (nom ou n°), bien, n° de véhicule',
    onkeydown: (ev: Event) => {
      if ((ev as KeyboardEvent).key === 'Enter') void chercherCibles(recherche.value);
    },
  });

  const filtresPanneau = h(
    'aside',
    { class: 'debug-filtres' },
    h('strong', {}, 'Catégories'),
    cases(CATEGORIES_TRACE, LIBELLES_CATEGORIES_TRACE, filtre.categories),
    h('strong', {}, 'Gravité'),
    cases(GRAVITES_TRACE, LIBELLES_GRAVITES_TRACE, filtre.gravites),
    champ('Entreprise ou acteur', 'acteur', 'nom ou n°'),
    champ('Bien', 'bien'),
    champ('Lieu', 'lieu'),
    champNombre('Véhicule n°', 'vehicule', 'n°'),
    champ('Texte libre', 'texte', 'message ou détail'),
    h(
      'div',
      { class: 'debug-periode' },
      champNombre('Du tick', 'tickMin', 'début'),
      champNombre('au tick', 'tickMax', 'fin'),
    ),
    h(
      'label',
      { class: 'debug-case' },
      h('input', {
        type: 'checkbox',
        onchange: (ev: Event) => {
          filtre.suiviSeulement = (ev.target as HTMLInputElement).checked;
          planifier();
        },
      }),
      'Seulement le suivi ciblé',
    ),
    h('h3', {}, 'Suivi ciblé'),
    h(
      'p',
      { class: 'aide' },
      'L’élément suivi est tracé en détaillé (même si le niveau général est plus bas) et mis en évidence.',
    ),
    h(
      'div',
      { class: 'debug-recherche' },
      recherche,
      h(
        'button',
        { type: 'button', class: 'bouton', onclick: () => void chercherCibles(recherche.value) },
        'Chercher',
      ),
    ),
    resultatsCibles,
    zoneSuivi,
  );

  const element = h(
    'section',
    { class: 'vue vue-large vue-debug' },
    h('h2', {}, 'Debug'),
    h(
      'div',
      { class: 'debug-barre' },
      boutonPause,
      h(
        'button',
        {
          type: 'button',
          class: 'bouton',
          onclick: () => {
            tampon = [];
            figes = null;
            selection = null;
            boutonPause.textContent = 'Pause';
            dessinerListe();
            dessinerDetail();
          },
        },
        'Vider l’affichage',
      ),
      h(
        'button',
        { type: 'button', class: 'bouton', onclick: () => void exporter('jsonl') },
        'Exporter en JSON lignes',
      ),
      h(
        'button',
        { type: 'button', class: 'bouton', onclick: () => void exporter('csv') },
        'Exporter en CSV',
      ),
      etatTexte,
    ),
    message,
    compteurs,
    h(
      'div',
      { class: 'debug-corps' },
      h(
        'details',
        { class: 'debug-filtres-details', open: window.matchMedia('(min-width: 900px)').matches },
        h('summary', {}, 'Filtres et suivi'),
        filtresPanneau,
      ),
      liste,
      detail,
    ),
  );

  dessinerListe();
  dessinerDetail();
  dessinerSuivi();
  void lire<ReponseDebug>('/api/admin/debug?recents=0')
    .then((r) => {
      etat = r.etat;
      suivi = r.etat.suivi;
      dessinerSuivi();
      dessinerListe();
    })
    .catch((e: unknown) => {
      message.textContent = messageErreur(e);
    });
  noms = new Map();

  return {
    element,
    detruire: () => {
      window.clearInterval(minuteur);
      desabonner();
    },
  };
}
