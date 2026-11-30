import { BIENS, type SocietePublique } from '@magnatte/shared';
import { h } from '../dom.js';
import type { Jeu, VehiculeAvecSociete } from './etat.js';
import { duree, estVille, euros, eurosEntiers, heureDeParis, km, quantite } from './format.js';
import { notifier } from './notifications.js';

/** Destinations proposées à un camion à l'arrêt : lieux reliés par la route, du plus proche au plus loin. */
function destinations(jeu: Jeu, depart: number): { id: number; texte: string }[] {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  if (monde === null || regles === null) return [];
  return monde.lieux
    .flatMap((l) => {
      const d = monde.routeKm[depart]?.[l.id] ?? null;
      return l.id === depart || d === null ? [] : [{ l, d }];
    })
    .sort((a, b) => a.d - b.d)
    .map(({ l, d }) => ({
      id: l.id,
      texte: `${l.nom} — ${km(d)}, ${duree((d / regles.vitesseCamion) * 60)}`,
    }));
}

/** Barre de progression : la largeur se règle par le DOM (la politique de sécurité interdit l'attribut style). */
function barre(fraction: number): HTMLElement {
  const element = h('span');
  element.style.width = `${Math.round(fraction * 100)}%`;
  return element;
}

function carteVehicule(
  jeu: Jeu,
  v: VehiculeAvecSociete,
  versLieu: (lieu: number) => void,
): HTMLElement {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  const nom = (id: number): string => monde?.lieux[id]?.nom ?? '?';
  const enRoute = v.trajet !== null;
  const tick = jeu.tickEstime();
  let progression = 0;
  if (v.trajet !== null) {
    const debut = v.trajet.ticks[0] ?? 0;
    const fin = v.trajet.ticks[v.trajet.ticks.length - 1] ?? debut + 1;
    progression = Math.min(1, Math.max(0, (tick - debut) / Math.max(1, fin - debut)));
  }
  const cargaison = v.cargaison;
  const prixLocal = cargaison === null ? 0 : (jeu.marche(v.lieu, cargaison.bien)?.prix ?? 0);

  const choixDestination = h(
    'select',
    { 'aria-label': `Destination du camion n° ${v.id}` },
    ...destinations(jeu, v.lieu).map((d) => h('option', { value: d.id }, d.texte)),
  );
  const partir = h('button', { type: 'button', class: 'principal' }, 'Partir');
  partir.addEventListener('click', () => {
    partir.disabled = true;
    void jeu
      .agir({ action: 'deplacer', vehicule: v.id, destination: Number(choixDestination.value) })
      .then((r) => {
        notifier(r.ok ? r.message : r.erreur, !r.ok);
        partir.disabled = false;
      });
  });
  const retirer = (): void => {
    const loue = v.acquisition === 'location';
    const valeur = (regles?.prixAchat ?? 0) * (regles?.revente ?? 0);
    const question = loue
      ? `Rendre le camion n° ${v.id} ? La location déjà payée n’est pas remboursée.`
      : `Revendre le camion n° ${v.id} pour ${euros(valeur)} ?`;
    if (!window.confirm(question)) return;
    void jeu
      .agir({ action: loue ? 'rendre_camion' : 'revendre_camion', vehicule: v.id })
      .then((r) => {
        notifier(r.ok ? r.message : r.erreur, !r.ok);
      });
  };

  return h(
    'article',
    { class: 'vehicule-carte' },
    h(
      'header',
      {},
      h('strong', {}, `Camion n° ${v.id}`),
      h('span', { class: 'badge' }, v.acquisition === 'location' ? 'Loué' : 'Acheté'),
      h('span', { class: 'aide' }, `${eurosEntiers(v.coutJour)}/jour`),
    ),
    enRoute
      ? h(
          'div',
          {},
          h('p', {}, `En route vers ${nom(v.destination ?? v.lieu)} (depuis ${nom(v.lieu)})`),
          h(
            'div',
            {
              class: 'progression',
              role: 'progressbar',
              'aria-valuenow': Math.round(progression * 100),
              'aria-valuemin': 0,
              'aria-valuemax': 100,
            },
            barre(progression),
          ),
          h(
            'p',
            { class: 'aide' },
            `Arrivée estimée à ${v.arriveeMs === null ? '?' : heureDeParis(v.arriveeMs, jeu.instantEstime())} (heure de Paris)`,
          ),
        )
      : h(
          'p',
          {},
          h('a', { href: '#/carte', onclick: () => versLieu(v.lieu) }, `À ${nom(v.lieu)}`),
          ' · à l’arrêt',
        ),
    cargaison === null
      ? h('p', { class: 'aide' }, 'Camion vide.')
      : h(
          'p',
          {},
          `Cargaison : ${quantite(cargaison.quantite)} × ${BIENS[cargaison.bien]?.nom ?? ''}`,
          h(
            'span',
            { class: 'aide' },
            ` — payée ${euros(cargaison.cout)}, valeur au prix de ${nom(v.lieu)} : ${euros(cargaison.quantite * prixLocal)}`,
          ),
        ),
    enRoute
      ? h('p', { class: 'aide' }, 'Un camion en route ne peut être redirigé qu’à son arrivée.')
      : h(
          'div',
          { class: 'vehicule-actions' },
          h('label', { class: 'champ' }, h('span', {}, 'Aller à'), choixDestination),
          h(
            'div',
            { class: 'actions gauche' },
            partir,
            h('button', { type: 'button', onclick: () => versLieu(v.lieu) }, 'Voir la ville'),
            cargaison === null
              ? h(
                  'button',
                  { type: 'button', class: 'danger', onclick: retirer },
                  v.acquisition === 'location' ? 'Rendre' : 'Revendre',
                )
              : null,
          ),
        ),
  );
}

let achatOuvert = false;

function achat(jeu: Jeu, societe: SocietePublique, aucunCamion: boolean): HTMLElement {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  const villes = (monde?.lieux ?? []).filter((l) => estVille(l.type));
  const choix = h(
    'select',
    { 'aria-label': 'Ville où apparaît le camion' },
    ...villes.map((l) => h('option', { value: l.id }, l.nom)),
  );
  const demander = (action: 'louer_camion' | 'acheter_camion'): void => {
    void jeu.agir({ action, societe: societe.id, lieu: Number(choix.value) }).then((r) => {
      notifier(r.ok ? r.message : r.erreur, !r.ok);
    });
  };
  const bloc = h(
    'details',
    { class: 'bloc', ...(aucunCamion || achatOuvert ? { open: true } : {}) },
    h('summary', {}, h('strong', {}, 'Louer ou acheter un camion')),
    h('label', { class: 'champ' }, h('span', {}, 'Ville de départ'), choix),
    h(
      'div',
      { class: 'actions gauche' },
      h(
        'button',
        { type: 'button', onclick: () => demander('louer_camion') },
        `Louer (${eurosEntiers(regles?.locationJour ?? 0)}/jour)`,
      ),
      h(
        'button',
        { type: 'button', onclick: () => demander('acheter_camion') },
        `Acheter (${eurosEntiers(regles?.prixAchat ?? 0)})`,
      ),
    ),
    h(
      'p',
      { class: 'aide' },
      'Le premier jour de location est payé tout de suite. Si la trésorerie ne suffit plus un jour de facturation, le camion est repris.',
    ),
  );
  bloc.addEventListener('toggle', () => {
    achatOuvert = bloc.open;
  });
  return bloc;
}

export function vueVehicules(jeu: Jeu, versLieu: (lieu: number) => void): HTMLElement {
  const societes = jeu.etat.joueur?.societes ?? [];
  return h(
    'section',
    { class: 'vue' },
    h('h2', {}, 'Mes camions'),
    ...societes.flatMap((s) => [
      societes.length > 1 ? h('h3', {}, s.nom) : null,
      s.vehicules.length === 0
        ? h('p', { class: 'aide' }, 'Aucun camion : louez-en un pour commencer à commercer.')
        : h(
            'div',
            { class: 'cartes' },
            ...s.vehicules.map((v) => carteVehicule(jeu, { ...v, societe: s.id }, versLieu)),
          ),
      achat(jeu, s, s.vehicules.length === 0),
    ]),
  );
}
