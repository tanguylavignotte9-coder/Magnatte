import type { DifferenceCatalogue } from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { date, h } from '../dom.js';
import type { Onglet } from './admin.js';

interface PresetInfo {
  nom: string;
  auteur: string;
  creeLe: number;
}
interface EntreeHistorique {
  id: number;
  quand: number;
  auteur: string;
  entite: string;
  identifiant: string;
  action: string;
  origine: string;
  avant: unknown;
  apres: unknown;
}

const ETATS: Record<string, string> = {
  ajoutee: 'ajoutée',
  supprimee: 'supprimée',
  modifiee: 'modifiée',
};

/** Presets de jeux de données et historique des modifications du catalogue. */
export const onglet: Onglet = (conteneur) => {
  const message = h('p', { class: 'aide', role: 'status' });
  const presets = h('div', { class: 'cartes' });
  const diff = h('div', {});
  const historique = h('div', { class: 'tableau-defilant' });
  const nom = h('input', {
    type: 'text',
    placeholder: 'Nom du preset de données',
    'aria-label': 'Nom du preset',
  });
  const echec = (e: unknown): void => {
    message.textContent = messageErreur(e);
  };
  const afficherDiff = (d: DifferenceCatalogue[]): void => {
    diff.replaceChildren(
      d.length === 0
        ? h('p', { class: 'aide' }, 'Aucune différence.')
        : h(
            'ul',
            {},
            ...d.map((x) => h('li', {}, `${x.entite} : ${x.id} ${ETATS[x.etat] ?? x.etat}`)),
          ),
    );
  };
  let choisis: string[] = [];

  function dessinerPresets(liste: PresetInfo[]): void {
    presets.replaceChildren(
      ...liste.map((p) =>
        h(
          'div',
          { class: 'carte-ligne' },
          h('strong', {}, p.nom),
          h('span', { class: 'aide' }, `${p.auteur}, ${date(p.creeLe)}`),
          h(
            'button',
            {
              type: 'button',
              class: 'bouton petit',
              onclick: () => {
                if (!confirm(`Charger « ${p.nom} » (remplace le catalogue) ?`)) return;
                envoyer<{ differences: DifferenceCatalogue[] }>(
                  '/api/admin/catalogue/presets/charger',
                  { nom: p.nom },
                )
                  .then((r) => {
                    message.textContent = 'Preset chargé.';
                    afficherDiff(r.differences);
                    return recharger();
                  })
                  .catch(echec);
              },
            },
            'Charger',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'bouton petit',
              onclick: () => {
                const nouveau = prompt('Nom de la copie :');
                if (nouveau === null) return;
                envoyer<unknown>('/api/admin/catalogue/presets/dupliquer', { nom: p.nom, nouveau })
                  .then(recharger)
                  .catch(echec);
              },
            },
            'Dupliquer',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'bouton petit',
              onclick: () => {
                choisis = [...choisis, p.nom].slice(-2);
                message.textContent = `Comparaison : ${choisis.join(' ↔ ')}${choisis.length === 1 ? ' (choisir un second preset, ou comparer au courant)' : ''}`;
                if (choisis.length === 2) comparer(choisis[0] as string, choisis[1] as string);
              },
            },
            'Comparer',
          ),
          h(
            'button',
            { type: 'button', class: 'bouton petit', onclick: () => comparer(p.nom, '@courant') },
            'Comparer au courant',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'bouton petit',
              onclick: () => {
                if (!confirm(`Supprimer « ${p.nom} » ?`)) return;
                envoyer<unknown>('/api/admin/catalogue/presets/supprimer', { nom: p.nom })
                  .then(recharger)
                  .catch(echec);
              },
            },
            'Supprimer',
          ),
        ),
      ),
    );
  }
  function comparer(a: string, b: string): void {
    lire<DifferenceCatalogue[]>(
      `/api/admin/catalogue/presets/comparer?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`,
    )
      .then(afficherDiff)
      .catch(echec);
  }
  function recharger(): Promise<void> {
    return Promise.all([
      lire<PresetInfo[]>('/api/admin/catalogue/presets'),
      lire<EntreeHistorique[]>('/api/admin/catalogue/historique?limite=100'),
    ])
      .then(([p, hist]) => {
        dessinerPresets(p);
        historique.replaceChildren(
          h(
            'table',
            { class: 'tableau-fiche compact' },
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                ...['Quand', 'Qui', 'Entité', 'Entrée', 'Action', 'Origine', 'Avant', 'Après'].map(
                  (t) => h('th', {}, t),
                ),
              ),
            ),
            h(
              'tbody',
              {},
              ...hist.map((e) =>
                h(
                  'tr',
                  {},
                  h('td', {}, date(e.quand)),
                  h('td', {}, e.auteur),
                  h('td', {}, e.entite),
                  h('td', {}, e.identifiant),
                  h('td', {}, e.action),
                  h('td', {}, e.origine),
                  h(
                    'td',
                    { class: 'trace-json' },
                    e.avant === null ? '—' : JSON.stringify(e.avant).slice(0, 120),
                  ),
                  h(
                    'td',
                    { class: 'trace-json' },
                    e.apres === null ? '—' : JSON.stringify(e.apres).slice(0, 120),
                  ),
                ),
              ),
            ),
          ),
        );
      })
      .catch(echec);
  }

  conteneur.append(
    h('h2', {}, 'Jeux de données'),
    h(
      'p',
      { class: 'aide' },
      'Un preset de données enregistre tout le catalogue. Comparez deux presets (ou un preset et le catalogue courant) avant de charger.',
    ),
    h(
      'div',
      { class: 'rangee-boutons' },
      nom,
      h(
        'button',
        {
          type: 'button',
          class: 'bouton principal',
          onclick: () => {
            envoyer<unknown>('/api/admin/catalogue/presets/enregistrer', { nom: nom.value })
              .then(() => {
                message.textContent = 'Preset enregistré.';
                return recharger();
              })
              .catch(echec);
          },
        },
        'Enregistrer le catalogue courant',
      ),
    ),
    message,
    presets,
    diff,
    h('h2', {}, 'Historique des modifications du catalogue'),
    historique,
  );
  void recharger();
  return undefined;
};
