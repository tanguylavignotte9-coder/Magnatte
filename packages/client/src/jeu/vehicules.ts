import {
  BIENS,
  type ModeLiaison,
  type OrdreIntention,
  type OrdrePublic,
  type SocietePublique,
} from '@magnatte/shared';
import { h } from '../dom.js';
import type { Jeu, VehiculeAvecSociete } from './etat.js';
import { duree, estVille, euros, eurosEntiers, heureDeParis, km, quantite } from './format.js';
import { notifier } from './notifications.js';

const NOMS_MODES: Record<ModeLiaison, string> = {
  route: 'Camion',
  mer: 'Cargo',
  air: 'Avion-cargo',
};

/** Destinations proposées à un véhicule à l'arrêt : lieux de son réseau (routes, ports ou aéroports), du plus proche au plus loin. */
function destinations(jeu: Jeu, v: VehiculeAvecSociete): { id: number; texte: string }[] {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  if (monde === null || regles === null) return [];
  const vitesse = regles.vehicules[v.mode].vitesse;
  if (v.mode === 'route')
    return monde.lieux
      .flatMap((l) => {
        const d = monde.routeKm[v.lieu]?.[l.id] ?? null;
        return l.id === v.lieu || d === null ? [] : [{ l, d }];
      })
      .sort((a, b) => a.d - b.d)
      .map(({ l, d }) => ({
        id: l.id,
        texte: `${l.nom} — ${km(d)}, ${duree((d / vitesse) * 60)}`,
      }));
  return monde.liaisons.flatMap((l) => {
    if (l.mode !== v.mode || (l.a !== v.lieu && l.b !== v.lieu)) return [];
    const id = l.a === v.lieu ? l.b : l.a;
    return [
      {
        id,
        texte: `${monde.lieux[id]?.nom ?? '?'} — ${km(l.km)}, ${duree((l.km / vitesse) * 60)}`,
      },
    ];
  });
}

/** Barre de progression : la largeur se règle par le DOM (la politique de sécurité interdit l'attribut style). */
function barre(fraction: number): HTMLElement {
  const element = h('span');
  element.style.width = `${Math.round(fraction * 100)}%`;
  return element;
}

const nomBien = (b: number): string => BIENS[b]?.nom ?? '?';

/** Description d'un ordre en une ligne. */
function texteOrdre(jeu: Jeu, o: OrdrePublic): string {
  const lieu = (id: number): string => jeu.etat.monde?.lieux[id]?.nom ?? '?';
  switch (o.type) {
    case 'aller':
      return `Aller à ${lieu(o.destination)}`;
    case 'acheter':
      return `Acheter ${o.quantite} × ${nomBien(o.bien)}`;
    case 'vendre':
      return o.quantite === null ? 'Vendre toute la cargaison' : `Vendre ${o.quantite}`;
    case 'charger':
      return `Charger ${o.quantite} × ${nomBien(o.bien)} depuis l’entrepôt n° ${o.entrepot}`;
    case 'decharger':
      return o.quantite === null
        ? `Décharger tout vers l’entrepôt n° ${o.entrepot}`
        : `Décharger ${o.quantite} vers l’entrepôt n° ${o.entrepot}`;
  }
}

const versIntention = (o: OrdrePublic): OrdreIntention =>
  o.type === 'acheter' || o.type === 'charger' ? { ...o, bien: BIENS[o.bien]?.id ?? '' } : o;

/** Éditeur de la liste d'ordres d'un véhicule (boîte de dialogue). */
function editerOrdres(jeu: Jeu, v: VehiculeAvecSociete, societe: SocietePublique): void {
  const regles = jeu.etat.regles;
  const monde = jeu.etat.monde;
  if (regles === null || monde === null) return;
  let ordres: OrdrePublic[] = v.ordres.map((o) => ({ ...o }));
  let boucle = v.boucle;
  const dialogue = h('dialog', {
    class: 'dialogue dialogue-ordres',
    'aria-label': 'Ordres du véhicule',
  });
  const liste = h('ol', { class: 'liste-ordres' });
  const message = h('p', { class: 'erreur', role: 'alert' });
  const lieuxDispo = destinations(jeu, v).map((d) => d.id);
  const lieuxOrdre = v.mode === 'route' ? monde.lieux.map((l) => l.id) : lieuxDispo;

  const dessiner = (): void => {
    liste.replaceChildren(
      ...ordres.map((o, i) =>
        h(
          'li',
          {},
          h('span', {}, texteOrdre(jeu, o)),
          h(
            'span',
            { class: 'actions' },
            h(
              'button',
              {
                type: 'button',
                'aria-label': 'Monter',
                disabled: i === 0,
                onclick: () => {
                  [ordres[i - 1], ordres[i]] = [
                    ordres[i] as OrdrePublic,
                    ordres[i - 1] as OrdrePublic,
                  ];
                  dessiner();
                },
              },
              '↑',
            ),
            h(
              'button',
              {
                type: 'button',
                'aria-label': 'Descendre',
                disabled: i === ordres.length - 1,
                onclick: () => {
                  [ordres[i + 1], ordres[i]] = [
                    ordres[i] as OrdrePublic,
                    ordres[i + 1] as OrdrePublic,
                  ];
                  dessiner();
                },
              },
              '↓',
            ),
            h(
              'button',
              {
                type: 'button',
                'aria-label': 'Supprimer',
                onclick: () => {
                  ordres = ordres.filter((_, k) => k !== i);
                  dessiner();
                },
              },
              '×',
            ),
          ),
        ),
      ),
    );
    if (ordres.length === 0) liste.append(h('li', { class: 'aide' }, 'Aucun ordre.'));
  };

  const type = h(
    'select',
    { 'aria-label': 'Type d’ordre' },
    h('option', { value: 'aller' }, 'Aller à'),
    h('option', { value: 'acheter' }, 'Acheter'),
    h('option', { value: 'vendre' }, 'Vendre'),
    h('option', { value: 'charger' }, 'Charger depuis un entrepôt'),
    h('option', { value: 'decharger' }, 'Décharger vers un entrepôt'),
  );
  const lieu = h(
    'select',
    { 'aria-label': 'Destination' },
    ...lieuxOrdre.map((id) => h('option', { value: id }, monde.lieux[id]?.nom ?? '?')),
  );
  const bien = h(
    'select',
    { 'aria-label': 'Bien' },
    ...BIENS.map((b, i) => h('option', { value: i }, b.nom)),
  );
  const entrepot = h(
    'select',
    { 'aria-label': 'Entrepôt' },
    ...societe.entrepots.map((e) =>
      h('option', { value: e.id }, `n° ${e.id} — ${monde.lieux[e.lieu]?.nom ?? '?'}`),
    ),
  );
  const qte = h('input', {
    type: 'number',
    min: 1,
    step: 1,
    value: 10,
    'aria-label': 'Quantité (vide : tout)',
  });
  const champs = { lieu, bien, entrepot, qte };
  const afficher = (): void => {
    const t = type.value;
    lieu.hidden = t !== 'aller';
    bien.hidden = t !== 'acheter' && t !== 'charger';
    entrepot.hidden = t !== 'charger' && t !== 'decharger';
    qte.hidden = t === 'aller';
    qte.placeholder = t === 'vendre' || t === 'decharger' ? 'tout' : '';
  };
  type.addEventListener('change', afficher);
  afficher();

  const ajouter = (): void => {
    const n = qte.value === '' ? null : Math.max(1, Math.floor(Number(qte.value)));
    switch (type.value) {
      case 'aller':
        ordres.push({ type: 'aller', destination: Number(champs.lieu.value) });
        break;
      case 'acheter':
        ordres.push({ type: 'acheter', bien: Number(champs.bien.value), quantite: n ?? 1 });
        break;
      case 'vendre':
        ordres.push({ type: 'vendre', quantite: n });
        break;
      case 'charger':
        ordres.push({
          type: 'charger',
          entrepot: Number(champs.entrepot.value),
          bien: Number(champs.bien.value),
          quantite: n ?? 1,
        });
        break;
      default:
        ordres.push({ type: 'decharger', entrepot: Number(champs.entrepot.value), quantite: n });
    }
    dessiner();
  };

  const enregistrer = (lancer: boolean): void => {
    message.textContent = '';
    void jeu
      .agir({ action: 'definir_ordres', vehicule: v.id, ordres: ordres.map(versIntention), boucle })
      .then(async (r) => {
        if (!r.ok) {
          message.textContent = r.erreur;
          return;
        }
        if (lancer) {
          const l = await jeu.agir({ action: 'lancer_ordres', vehicule: v.id });
          notifier(l.ok ? l.message : l.erreur, !l.ok);
        } else notifier(r.message);
        dialogue.close();
      });
  };

  const caseBoucle = h('input', { type: 'checkbox', ...(boucle ? { checked: true } : {}) });
  caseBoucle.addEventListener('change', () => {
    boucle = caseBoucle.checked;
  });
  dialogue.append(
    h('h3', {}, `Ordres du ${NOMS_MODES[v.mode].toLowerCase()} n° ${v.id}`),
    h(
      'p',
      { class: 'aide' },
      `Jusqu’à ${regles.ordresMax} ordres, exécutés dans l’ordre. Un ordre impossible (fonds, stock, capacité) arrête la liste avec un message.`,
    ),
    liste,
    h(
      'div',
      { class: 'quantite' },
      type,
      lieu,
      bien,
      entrepot,
      qte,
      h('button', { type: 'button', onclick: ajouter }, 'Ajouter'),
    ),
    h('label', { class: 'case' }, caseBoucle, 'Répéter la liste en boucle'),
    message,
    h(
      'div',
      { class: 'actions' },
      h('button', { type: 'button', onclick: () => dialogue.close() }, 'Annuler'),
      h('button', { type: 'button', onclick: () => enregistrer(false) }, 'Enregistrer'),
      h(
        'button',
        { type: 'button', class: 'principal', onclick: () => enregistrer(true) },
        'Enregistrer et lancer',
      ),
    ),
  );
  dialogue.addEventListener('close', () => dialogue.remove());
  document.body.append(dialogue);
  dessiner();
  dialogue.showModal();
}

function carteVehicule(
  jeu: Jeu,
  v: VehiculeAvecSociete,
  societe: SocietePublique,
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
  const type = NOMS_MODES[v.mode];

  const choixDestination = h(
    'select',
    { 'aria-label': `Destination du véhicule n° ${v.id}` },
    ...destinations(jeu, v).map((d) => h('option', { value: d.id }, d.texte)),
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
    const valeur =
      (regles?.vehicules[v.mode].prixAchat ?? 0) * (regles?.vehicules[v.mode].revente ?? 0);
    const question = loue
      ? `Rendre le véhicule n° ${v.id} ? La location déjà payée n’est pas remboursée.`
      : `Revendre le véhicule n° ${v.id} pour ${euros(valeur)} ?`;
    if (!window.confirm(question)) return;
    void jeu
      .agir({ action: loue ? 'rendre_vehicule' : 'revendre_vehicule', vehicule: v.id })
      .then((r) => notifier(r.ok ? r.message : r.erreur, !r.ok));
  };
  const commande = (action: 'lancer_ordres' | 'arreter_ordres'): void => {
    void jeu
      .agir({ action, vehicule: v.id })
      .then((r) => notifier(r.ok ? r.message : r.erreur, !r.ok));
  };
  const enFile = v.fileAttente !== null;

  return h(
    'article',
    { class: 'vehicule-carte' },
    h(
      'header',
      {},
      h('strong', {}, `${type} n° ${v.id}`),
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
          enFile
            ? ` · en file de chargement (position ${v.fileAttente}) : départ dès qu’il y a de la place`
            : ' · à l’arrêt',
        ),
    cargaison === null
      ? h('p', { class: 'aide' }, `${type} vide.`)
      : h(
          'p',
          {},
          `Cargaison : ${quantite(cargaison.quantite)} × ${nomBien(cargaison.bien)}`,
          h(
            'span',
            { class: 'aide' },
            ` — payée ${euros(cargaison.cout)}, valeur au prix de ${nom(v.lieu)} : ${euros(cargaison.quantite * prixLocal)}`,
          ),
        ),
    v.ordres.length > 0
      ? h(
          'details',
          { class: 'ordres-resume' },
          h(
            'summary',
            {},
            `Ordres (${v.ordres.length})${v.boucle ? ' en boucle' : ''} — ${v.statut === 'ordres' ? 'en cours' : v.statut === 'bloque' ? 'bloqués' : 'à l’arrêt'}`,
          ),
          h(
            'ol',
            {},
            ...v.ordres.map((o, i) =>
              h(
                'li',
                { class: v.statut === 'ordres' && i === v.curseur ? 'courant' : '' },
                texteOrdre(jeu, o),
              ),
            ),
          ),
        )
      : null,
    v.message !== '' && v.statut !== 'ordres'
      ? h('p', { class: v.statut === 'bloque' ? 'erreur' : 'aide' }, v.message)
      : null,
    enRoute || enFile
      ? h(
          'p',
          { class: 'aide' },
          `Un véhicule en route ou en file ne se modifie qu’à son arrivée.${v.statut === 'ordres' ? '' : ''}`,
        )
      : h(
          'div',
          { class: 'vehicule-actions' },
          h('label', { class: 'champ' }, h('span', {}, 'Aller à'), choixDestination),
          h(
            'div',
            { class: 'actions gauche' },
            partir,
            h(
              'button',
              { type: 'button', onclick: () => editerOrdres(jeu, v, societe) },
              'Ordres…',
            ),
            v.ordres.length > 0
              ? h(
                  'button',
                  { type: 'button', onclick: () => commande('lancer_ordres') },
                  'Lancer les ordres',
                )
              : null,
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
    v.statut === 'ordres' && (enRoute || enFile)
      ? h(
          'div',
          { class: 'actions gauche' },
          h(
            'button',
            { type: 'button', onclick: () => commande('arreter_ordres') },
            'Arrêter les ordres à l’arrivée',
          ),
        )
      : null,
  );
}

let achatOuvert = false;

function achat(jeu: Jeu, societe: SocietePublique, aucun: boolean): HTMLElement {
  const monde = jeu.etat.monde;
  const regles = jeu.etat.regles;
  const mode = h(
    'select',
    { 'aria-label': 'Type de véhicule' },
    h('option', { value: 'route' }, 'Camion'),
    h('option', { value: 'mer' }, 'Cargo maritime (ports)'),
    h('option', { value: 'air' }, 'Avion-cargo (aéroports)'),
  );
  const ville = h('select', { 'aria-label': 'Ville où apparaît le véhicule' });
  const remplir = (): void => {
    const m = mode.value;
    ville.replaceChildren(
      ...(monde?.lieux ?? [])
        .filter((l) => estVille(l.type) && (m === 'route' || (m === 'mer' ? l.port : l.aeroport)))
        .map((l) => h('option', { value: l.id }, l.nom)),
    );
  };
  mode.addEventListener('change', remplir);
  remplir();
  const demander = (action: 'louer_vehicule' | 'acheter_vehicule'): void => {
    void jeu
      .agir({
        action,
        societe: societe.id,
        lieu: Number(ville.value),
        mode: mode.value as ModeLiaison,
      })
      .then((r) => notifier(r.ok ? r.message : r.erreur, !r.ok));
  };
  const tarif = (): string => {
    const t = regles?.vehicules[mode.value as ModeLiaison];
    return t === undefined ? '' : `${eurosEntiers(t.locationJour)}/jour`;
  };
  const bloc = h(
    'details',
    { class: 'bloc', ...(aucun || achatOuvert ? { open: true } : {}) },
    h('summary', {}, h('strong', {}, 'Louer ou acheter un véhicule')),
    h('label', { class: 'champ' }, h('span', {}, 'Type'), mode),
    h('label', { class: 'champ' }, h('span', {}, 'Ville de départ'), ville),
    h(
      'div',
      { class: 'actions gauche' },
      h('button', { type: 'button', onclick: () => demander('louer_vehicule') }, 'Louer'),
      h('button', { type: 'button', onclick: () => demander('acheter_vehicule') }, 'Acheter'),
    ),
    h(
      'p',
      { class: 'aide' },
      'Tarifs, capacités et consommation de carburant : voir le manuel (Plus). Le premier jour de location est payé tout de suite ; si la trésorerie ne suffit plus un jour de facturation, le véhicule est repris.',
    ),
    h('p', { class: 'aide' }, `Location d’un camion : ${tarif()}`),
  );
  bloc.addEventListener('toggle', () => {
    achatOuvert = bloc.open;
  });
  return bloc;
}

/** Choix de la société active (si le joueur en a plusieurs). */
export function selecteurSociete(jeu: Jeu): HTMLElement | null {
  const societes = jeu.etat.joueur?.societes ?? [];
  if (societes.length < 2) return null;
  const choix = h(
    'select',
    { 'aria-label': 'Société active' },
    ...societes.map((s) =>
      h('option', { value: s.id, selected: s.id === jeu.societe()?.id }, s.nom),
    ),
  );
  choix.addEventListener('change', () => jeu.choisirSociete(Number(choix.value)));
  return h('label', { class: 'champ selecteur-societe' }, h('span', {}, 'Société active'), choix);
}

export function vueVehicules(jeu: Jeu, versLieu: (lieu: number) => void): HTMLElement {
  const s = jeu.societe();
  return h(
    'section',
    { class: 'vue' },
    h('h2', {}, 'Ma flotte'),
    selecteurSociete(jeu),
    s === undefined
      ? null
      : h(
          'div',
          {},
          s.vehicules.length === 0
            ? h('p', { class: 'aide' }, 'Aucun véhicule : louez-en un pour commencer à commercer.')
            : h(
                'div',
                { class: 'cartes' },
                ...s.vehicules.map((v) => carteVehicule(jeu, { ...v, societe: s.id }, s, versLieu)),
              ),
          achat(jeu, s, s.vehicules.length === 0),
        ),
  );
}
