import type { DifferencePreset, PresetInfo } from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { h, valeurTexte } from '../dom.js';
import type { Onglet } from './admin.js';

export const onglet: Onglet = (conteneur) => {
  const message = h('p', { class: 'aide', role: 'status' });
  const liste = h('div', { class: 'cartes' });
  const resultat = h('div');
  const selA = h('select', { 'aria-label': 'Premier jeu de valeurs' });
  const selB = h('select', { 'aria-label': 'Second jeu de valeurs' });
  const nouveauNom = h('input', {
    placeholder: 'Nom du nouveau preset',
    'aria-label': 'Nom du nouveau preset',
    maxlength: 60,
  });

  const agir = (chemin: string, corps: Record<string, unknown>, ok: string): void => {
    message.textContent = '';
    envoyer<{ ignorees?: string[] } | null>(chemin, corps)
      .then((reponse) => {
        const ignorees = reponse?.ignorees ?? [];
        message.textContent =
          ignorees.length === 0
            ? ok
            : `${ok} Attention : ${ignorees.length} variable(s) du preset n’existent plus et ont été ignorées : ${ignorees.join(', ')}.`;
        recharger();
      })
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  };

  function dessiner(presets: PresetInfo[]): void {
    liste.replaceChildren(
      ...presets.map((p) =>
        h(
          'div',
          { class: 'carte-ligne' },
          h('strong', {}, p.nom),
          p.usine ? h('span', { class: 'badge' }, 'usine') : null,
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                if (
                  confirm(
                    `Charger « ${p.nom} » ? Les variables absentes du preset reviennent à leur défaut.`,
                  )
                ) {
                  agir(
                    '/api/admin/presets/charger',
                    { nom: p.nom },
                    `Preset « ${p.nom} » chargé : appliqué au tick suivant.`,
                  );
                }
              },
            },
            'Charger',
          ),
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                const nom = prompt('Nom de la copie :', `${p.nom} (copie)`);
                if (nom !== null)
                  agir(
                    '/api/admin/presets/dupliquer',
                    { nom: p.nom, nouveauNom: nom },
                    'Preset dupliqué.',
                  );
              },
            },
            'Dupliquer',
          ),
          p.usine
            ? null
            : h(
                'button',
                {
                  type: 'button',
                  onclick: () => {
                    if (confirm(`Supprimer « ${p.nom} » ?`))
                      agir('/api/admin/presets/supprimer', { nom: p.nom }, 'Preset supprimé.');
                  },
                },
                'Supprimer',
              ),
        ),
      ),
    );
    const options = (): HTMLElement[] => [
      h('option', { value: '@courant' }, 'État courant'),
      ...presets.map((p) => h('option', { value: p.nom }, p.nom)),
    ];
    const a = selA.value;
    const b = selB.value;
    selA.replaceChildren(...options());
    selB.replaceChildren(...options());
    selA.value = a !== '' ? a : '@courant';
    selB.value = b !== '' ? b : (presets[0]?.nom ?? '@courant');
  }

  function recharger(): void {
    lire<PresetInfo[]>('/api/admin/presets')
      .then(dessiner)
      .catch((e: unknown) => {
        message.textContent = messageErreur(e);
      });
  }

  const comparer = (): void => {
    const q = new URLSearchParams({ a: selA.value, b: selB.value });
    lire<DifferencePreset[]>(`/api/admin/presets/comparer?${q.toString()}`)
      .then((diffs) => {
        resultat.replaceChildren(
          diffs.length === 0
            ? h('p', { class: 'aide' }, 'Aucune différence.')
            : h(
                'table',
                { class: 'tableau' },
                h(
                  'thead',
                  {},
                  h(
                    'tr',
                    {},
                    h('th', {}, 'Variable'),
                    h('th', {}, selA.selectedOptions[0]?.text ?? 'A'),
                    h('th', {}, selB.selectedOptions[0]?.text ?? 'B'),
                  ),
                ),
                h(
                  'tbody',
                  {},
                  ...diffs.map((d) =>
                    h(
                      'tr',
                      {},
                      h(
                        'td',
                        { 'data-label': 'Variable' },
                        d.libelle,
                        h('br'),
                        h('code', {}, d.id),
                      ),
                      h('td', { 'data-label': 'A' }, valeurTexte(d.a)),
                      h('td', { 'data-label': 'B' }, valeurTexte(d.b)),
                    ),
                  ),
                ),
              ),
        );
      })
      .catch((e: unknown) => {
        resultat.replaceChildren(h('p', { class: 'erreur' }, messageErreur(e)));
      });
  };

  conteneur.append(
    h('h2', {}, 'Presets'),
    h(
      'p',
      { class: 'aide' },
      'Un preset est un jeu complet de valeurs. Les presets d’usine sont des fichiers du dépôt (lecture seule) ; les autres sont enregistrés en base.',
    ),
    message,
    liste,
    h('h2', {}, 'Enregistrer l’état courant'),
    h(
      'div',
      { class: 'outils' },
      nouveauNom,
      h(
        'button',
        {
          type: 'button',
          class: 'principal',
          onclick: () => {
            agir('/api/admin/presets/enregistrer', { nom: nouveauNom.value }, 'Preset enregistré.');
            nouveauNom.value = '';
          },
        },
        'Enregistrer',
      ),
    ),
    h('h2', {}, 'Comparer'),
    h(
      'div',
      { class: 'outils' },
      selA,
      selB,
      h('button', { type: 'button', class: 'principal', onclick: comparer }, 'Comparer'),
    ),
    resultat,
  );
  recharger();
  return undefined;
};
