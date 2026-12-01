import { entreprisesDeLaVille } from './annuaire.js';
import { BIENS, indicePanier } from '@magnatte/shared';
import { estimerTrajet } from '../analyse/estimation.js';
import * as api from '../analyse/api.js';
import { h, s } from '../dom.js';
import type { Jeu } from './etat.js';
import {
  ecartPourcent,
  entier,
  estVille,
  euros,
  eurosEntiers,
  LIBELLES_TYPES,
  nombreCourt,
  pourcentSigne,
  quantite,
} from './format.js';
import { notifier } from './notifications.js';
import { ouvrirTransaction, vehiculesConcernes } from './transaction.js';

let recherche = '';
type Tri = 'nom' | 'prix' | 'ecart' | 'stock';
let tri: { cle: Tri; decroissant: boolean } = { cle: 'nom', decroissant: false };
/** Niveau affiché dans le tableau : 0 = tous, 1 = matières premières, 2 = intermédiaires, 3 = finis. */
let niveauFiltre: 0 | 1 | 2 | 3 = 0;
const NIVEAUX: { niveau: 0 | 1 | 2 | 3; libelle: string }[] = [
  { niveau: 0, libelle: 'Tous' },
  { niveau: 1, libelle: 'Matières' },
  { niveau: 2, libelle: 'Interm.' },
  { niveau: 3, libelle: 'Finis' },
];
const LARGE = '(min-width: 64rem)';

/** Mini-courbe de prix : une ligne sans axe, colorée selon le sens de la période. */
function miniCourbe(prix: number[]): SVGElement {
  const L = 64;
  const H = 18;
  if (prix.length < 2) return s('svg', { class: 'mini-courbe', viewBox: `0 0 ${L} ${H}` });
  const min = Math.min(...prix);
  const max = Math.max(...prix);
  const etendue = max - min || 1;
  const pts = prix
    .map(
      (p, i) =>
        `${((i / (prix.length - 1)) * (L - 2) + 1).toFixed(1)},${(H - 2 - ((p - min) / etendue) * (H - 4)).toFixed(1)}`,
    )
    .join(' ');
  const sens = (prix[prix.length - 1] as number) >= (prix[0] as number) ? 'haut' : 'bas';
  return s(
    'svg',
    { class: `mini-courbe ${sens}`, viewBox: `0 0 ${L} ${H}`, 'aria-hidden': 'true' },
    s('polyline', { points: pts }),
  );
}

/** Section de la fiche : repliable sur mobile (jamais plus d'un écran), toujours ouverte sur PC. */
function section(titre: string, ouverte: boolean, ...contenu: (HTMLElement | null)[]): HTMLElement {
  const d = h(
    'details',
    {
      class: 'fiche-section',
      ...(ouverte || window.matchMedia(LARGE).matches ? { open: true } : {}),
    },
    h('summary', {}, titre),
    h('div', { class: 'fiche-corps' }, ...contenu),
  );
  return d;
}

/** Flèche de tendance : prix actuel contre prix de la veille (± 1 % = stable). */
function tendance(prix: number, veille: number): HTMLElement {
  const ratio = veille > 0 ? prix / veille : 1;
  if (ratio > 1.01)
    return h('span', { class: 'fleche hausse', title: 'En hausse depuis hier' }, '↗');
  if (ratio < 0.99)
    return h('span', { class: 'fleche baisse', title: 'En baisse depuis hier' }, '↘');
  return h('span', { class: 'fleche stable', title: 'Stable depuis hier' }, '→');
}

function achatsDeVehicules(jeu: Jeu, lieu: number): HTMLElement | null {
  const lieuPublic = jeu.etat.monde?.lieux[lieu];
  const regles = jeu.etat.regles;
  const societe = jeu.societe();
  if (
    lieuPublic === undefined ||
    regles === null ||
    societe === undefined ||
    !estVille(lieuPublic.type)
  )
    return null;
  const demander = (
    action: 'louer_vehicule' | 'acheter_vehicule',
    mode: 'route' | 'mer' | 'air',
  ): void => {
    void jeu.agir({ action, societe: societe.id, lieu, mode }).then((r) => {
      notifier(r.ok ? r.message : r.erreur, !r.ok);
    });
  };
  const modes = [
    { mode: 'route', nom: 'Camion', dispo: true },
    { mode: 'mer', nom: 'Cargo', dispo: lieuPublic.port },
    { mode: 'air', nom: 'Avion-cargo', dispo: lieuPublic.aeroport },
  ] as const;
  return h(
    'div',
    { class: 'bloc' },
    h('strong', {}, `Véhicules de ${societe.nom}`),
    ...modes
      .filter((m) => m.dispo)
      .map((m) =>
        h(
          'div',
          { class: 'actions gauche' },
          h(
            'button',
            { type: 'button', onclick: () => demander('louer_vehicule', m.mode) },
            `${m.nom} : louer (${eurosEntiers(regles.vehicules[m.mode].locationJour)}/jour)`,
          ),
          h(
            'button',
            { type: 'button', onclick: () => demander('acheter_vehicule', m.mode) },
            `acheter (${eurosEntiers(regles.vehicules[m.mode].prixAchat)})`,
          ),
        ),
      ),
  );
}

/** Écarts rentables au départ de ce lieu : meilleur gain net par bien (comparateur : transport en camion déduit). */
function ecartsDepuis(
  jeu: Jeu,
  lieu: number,
): { bien: number; vers: number; net: number; pourcent: number }[] {
  const monde = jeu.etat.monde;
  if (monde === null) return [];
  const resultats: { bien: number; vers: number; net: number; pourcent: number }[] = [];
  BIENS.forEach((_, bien) => {
    const ici = jeu.marche(lieu, bien);
    if (ici === null || ici.stock <= 0 || ici.prix <= 0) return;
    let meilleur: { bien: number; vers: number; net: number; pourcent: number } | null = null;
    for (const l of monde.lieux) {
      if (l.id === lieu || !estVille(l.type)) continue;
      const m = jeu.marche(l.id, bien);
      const est = estimerTrajet(jeu, lieu, l.id, bien);
      if (m === null || est === null) continue;
      const net = m.prix - ici.prix - est.cout;
      if (net > 0 && (meilleur === null || net > meilleur.net))
        meilleur = { bien, vers: l.id, net, pourcent: (net / ici.prix) * 100 };
    }
    if (meilleur !== null) resultats.push(meilleur);
  });
  return resultats.sort((a, b) => b.pourcent - a.pourcent).slice(0, 5);
}

const LIBELLES_TENDANCE = {
  croissance: '↗ en croissance',
  stable: '→ stable',
  declin: '↘ en déclin',
} as const;

/** Population d'une ville : habitants, tendance (croissance, stable, déclin) et petite courbe d'évolution. */
function blocPopulation(lieu: number): HTMLElement {
  const bloc = h('p', {}, h('strong', {}, 'Population : '), 'chargement…');
  void api
    .ville(lieu, '30j')
    .then((r) => {
      const pop = r.populationVille;
      if (pop === null) {
        bloc.replaceChildren();
        return;
      }
      bloc.replaceChildren(
        h('strong', {}, 'Population : '),
        `${entier(pop.habitants)} habitants (${LIBELLES_TENDANCE[pop.tendance]}, ${pourcentSigne(pop.tauxAnnuel * 100)} par an à ce rythme ; départ ${entier(pop.initiale)}) `,
        miniCourbe(r.population),
      );
    })
    .catch(() => bloc.replaceChildren());
  return bloc;
}

/** Analyse de base d'un lieu : indice de prix, extrêmes, échanges avec le reste du monde, écarts, production. */
function analyse(jeu: Jeu, lieu: number): HTMLElement {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  const zone = h('div', { class: 'analyse-ville' });
  if (monde === null || regles === null) return zone;
  const prix = BIENS.map((_, b) => jeu.marche(lieu, b)?.prix ?? 0);
  const indice = indicePanier(prix, regles.prixBase, regles.paniers);
  const rapports = BIENS.map((b, i) => ({
    nom: b.nom,
    ratio: (prix[i] as number) / ((regles.prixBase[i] as number) || 1),
  })).filter((x) => x.ratio > 0);
  rapports.sort((a, b) => b.ratio - a.ratio);
  const extremes = (liste: typeof rapports): string =>
    liste.map((x) => `${x.nom} (${ecartPourcent(x.ratio)})`).join(', ') || '—';
  const ecarts = ecartsDepuis(jeu, lieu);
  const produits = monde.producteurs.filter((p) => p.lieu === lieu);
  const echanges = h('p', { class: 'aide' }, 'Échanges avec le reste du monde : chargement…');
  const populationBloc = blocPopulation(lieu);
  const production = h('span', {}, produits.map((p) => BIENS[p.bien]?.nom ?? '').join(', ') || '—');
  void api
    .ville(lieu, '7j')
    .then((r) => {
      const imp = r.biens.filter((b) => b.imports > 0).sort((a, b) => b.imports - a.imports);
      const exp = r.biens.filter((b) => b.exports > 0).sort((a, b) => b.exports - a.exports);
      const nom = (id: string): string => BIENS.find((b) => b.id === id)?.nom ?? id;
      const liste = (x: typeof imp, cle: 'imports' | 'exports'): string =>
        x.length === 0
          ? 'aucun'
          : `${nombreCourt(x.reduce((t, b) => t + b[cle], 0))} unités (${x
              .slice(0, 3)
              .map((b) => nom(b.bien))
              .join(', ')})`;
      echanges.textContent = `Sur ${Math.max(1, Math.round(r.jours))} j — imports du reste du monde : ${liste(imp, 'imports')} ; exports : ${liste(exp, 'exports')}.`;
      const prod = r.biens.filter((b) => b.production > 0);
      if (prod.length > 0 && r.jours > 0)
        production.textContent = prod
          .sort((a, b) => b.production - a.production)
          .map((b) => `${nom(b.bien)} (${nombreCourt(b.production / r.jours)}/j)`)
          .join(', ');
    })
    .catch(() => {
      echanges.textContent = 'Échanges avec le reste du monde : indisponibles.';
    });
  zone.append(
    populationBloc,
    h(
      'p',
      {},
      h('strong', {}, 'Indice de prix : '),
      `${indice.toFixed(1).replace('.', ',')} (base 100)`,
    ),
    h('p', {}, h('strong', {}, 'Les plus chers : '), extremes(rapports.slice(0, 3))),
    h('p', {}, h('strong', {}, 'Les moins chers : '), extremes(rapports.slice(-3).reverse())),
    echanges,
    h('p', {}, h('strong', {}, 'Production locale : '), production),
    entreprisesDeLaVille(jeu, lieu),
    h('strong', {}, 'Écarts rentables au départ'),
    ecarts.length === 0
      ? h('p', { class: 'aide' }, 'Aucun écart rentable depuis ce lieu pour le moment.')
      : h(
          'ul',
          { class: 'liste-simple' },
          ...ecarts.map((e) =>
            h(
              'li',
              {},
              `${BIENS[e.bien]?.nom ?? ''} → ${monde.lieux[e.vers]?.nom ?? ''} : `,
              h('span', { class: 'gain' }, `+${euros(e.net)} (${pourcentSigne(e.pourcent)})`),
            ),
          ),
        ),
  );
  return zone;
}

/** Fiche d'une ville ou d'un site : tableau dense de tous les biens, analyse de base, camions. */
export function ficheLieu(jeu: Jeu, lieu: number, fermer: () => void): HTMLElement {
  const monde = jeu.etat.monde;
  const l = monde?.lieux[lieu];
  if (monde === null || l === undefined) return h('div');
  const regles = jeu.etat.regles;
  const equipements = [l.port ? '⚓ Port' : null, l.aeroport ? '✈ Aéroport' : null].filter(
    (x) => x !== null,
  );
  const ici = jeu.vehicules().filter((v) => v.trajet === null && v.lieu === lieu);
  const courbes = new Map<string, number[]>();

  const filtre = h('input', {
    type: 'search',
    placeholder: 'Chercher un bien…',
    'aria-label': 'Chercher un bien',
    value: recherche,
  });
  const corps = h('tbody');
  const entetes = new Map<Tri, HTMLElement>();
  const colonnes: { cle: Tri; titre: string }[] = [
    { cle: 'nom', titre: 'Bien' },
    { cle: 'prix', titre: 'Prix' },
    { cle: 'ecart', titre: 'Écart' },
    { cle: 'stock', titre: 'Stock' },
  ];
  const dessiner = (): void => {
    const terme = recherche.trim().toLowerCase();
    const lignes = BIENS.flatMap((b, i) => {
      const m = jeu.marche(lieu, i);
      if (m === null || (terme !== '' && !b.nom.toLowerCase().includes(terme))) return [];
      if (niveauFiltre !== 0 && b.niveau !== niveauFiltre) return [];
      const base = regles?.prixBase[i] ?? 0;
      return [{ b, i, m, ecart: base > 0 ? m.prix / base : 1 }];
    });
    const valeur = (x: (typeof lignes)[number]): number | string =>
      tri.cle === 'nom'
        ? x.b.nom
        : tri.cle === 'prix'
          ? x.m.prix
          : tri.cle === 'ecart'
            ? x.ecart
            : x.m.stock;
    lignes.sort((a, b) => {
      const x = valeur(a);
      const y = valeur(b);
      const r =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'fr');
      return tri.decroissant ? -r : r;
    });
    for (const [cle, th] of entetes)
      th.setAttribute(
        'aria-sort',
        tri.cle === cle ? (tri.decroissant ? 'descending' : 'ascending') : 'none',
      );
    corps.replaceChildren(
      ...lignes.map(({ b, i, m, ecart }) => {
        const peutAcheter = vehiculesConcernes(jeu, 'achat', lieu, i).length > 0;
        const peutVendre = vehiculesConcernes(jeu, 'vente', lieu, i).length > 0;
        return h(
          'tr',
          {},
          h('th', { scope: 'row', title: b.nom }, b.nom),
          h('td', { class: 'num' }, euros(m.prix)),
          h('td', { class: 'num' }, ecartPourcent(ecart), ' ', tendance(m.prix, m.prixHier)),
          h('td', { class: 'num' }, quantite(m.stock)),
          h('td', { class: 'col-courbe' }, miniCourbe(courbes.get(b.id) ?? [])),
          h(
            'td',
            { class: 'col-actions' },
            h(
              'button',
              {
                type: 'button',
                disabled: !peutAcheter,
                'aria-label': `Acheter ${b.nom}`,
                onclick: () => ouvrirTransaction(jeu, 'achat', lieu, i),
              },
              'A',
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
                  'V',
                )
              : null,
          ),
        );
      }),
    );
    if (lignes.length === 0)
      corps.append(
        h('tr', {}, h('td', { colspan: 6, class: 'aide' }, 'Aucun bien ne correspond.')),
      );
  };
  const entete = h(
    'tr',
    {},
    ...colonnes.map((c) => {
      const th = h(
        'th',
        { scope: 'col', 'aria-sort': 'none' },
        h(
          'button',
          {
            type: 'button',
            class: 'tri',
            onclick: () => {
              tri = { cle: c.cle, decroissant: tri.cle === c.cle ? !tri.decroissant : false };
              dessiner();
            },
          },
          c.titre,
        ),
      );
      entetes.set(c.cle, th);
      return th;
    }),
    h('th', { class: 'col-courbe' }, '7 j'),
    h('th', { class: 'col-actions' }, ''),
  );
  filtre.addEventListener('input', () => {
    recherche = filtre.value;
    dessiner();
  });
  const boutonsNiveaux = NIVEAUX.map((n) =>
    h(
      'button',
      {
        type: 'button',
        class: n.niveau === niveauFiltre ? 'principal' : '',
        'aria-pressed': String(n.niveau === niveauFiltre),
        onclick: () => {
          niveauFiltre = n.niveau;
          boutonsNiveaux.forEach((b, k) => {
            const actif = NIVEAUX[k]?.niveau === niveauFiltre;
            b.classList.toggle('principal', actif);
            b.setAttribute('aria-pressed', String(actif));
          });
          dessiner();
        },
      },
      n.libelle,
    ),
  );
  dessiner();
  // Mini-courbes : un seul appel pour tous les biens ; le tableau se redessine à l'arrivée.
  void api
    .ville(lieu, '7j')
    .then((r) => {
      for (const b of r.biens) courbes.set(b.bien, b.prix);
      dessiner();
    })
    .catch(() => undefined);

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
    h(
      'div',
      { class: 'fiche-grille' },
      section(
        'Marché local',
        true,
        h(
          'div',
          { class: 'outils fiche-outils' },
          filtre,
          h('div', { class: 'groupe-boutons' }, ...boutonsNiveaux),
        ),
        h(
          'p',
          { class: 'aide' },
          ici.length === 0
            ? 'Pour acheter (A) ou vendre (V), amenez un camion dans ce lieu.'
            : 'Prix par unité, écart au prix de base, flèche : tendance depuis hier.',
        ),
        h(
          'div',
          { class: 'table-fiche' },
          h('table', { class: 'tableau-fiche' }, h('thead', {}, entete), corps),
        ),
      ),
      h(
        'div',
        { class: 'fiche-colonne' },
        section('Analyse', false, analyse(jeu, lieu)),
        section(
          'Camions',
          false,
          achatsDeVehicules(jeu, lieu),
          ici.length > 0
            ? h(
                'p',
                { class: 'aide' },
                `Vos véhicules ici : ${ici.map((v) => `n° ${v.id}`).join(', ')}.`,
              )
            : null,
        ),
      ),
    ),
  );
}
