import {
  ENTITES,
  ENTITES_LISTE,
  SCHEMAS,
  estEntiteListe,
  type Catalogue,
  type Entite,
  type EntiteListe,
} from '@magnatte/shared';
import { envoyer, lire, messageErreur } from '../api.js';
import { h } from '../dom.js';
import type { Onglet } from './admin.js';
import { formulaire } from './formulaire.js';

const normaliser = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface Colonne {
  titre: string;
  valeur: (x: Record<string, unknown>) => string;
}

const COLONNES: Record<EntiteListe, Colonne[]> = {
  ressources: [
    { titre: 'Classe', valeur: (x) => String(x['classe']) },
    { titre: 'Prix de base', valeur: (x) => String(x['prixBase']) },
    { titre: 'Poids (kg)', valeur: (x) => String(x['poidsKg']) },
    { titre: 'Volume (L)', valeur: (x) => String(x['volumeL']) },
    { titre: 'Échangeable', valeur: (x) => (x['echangeable'] === true ? 'oui' : 'non') },
  ],
  batiments: [
    { titre: 'Lieux', valeur: (x) => (x['lieux'] as string[]).join(', ') },
    { titre: 'Productions', valeur: (x) => String((x['productions'] as unknown[]).length) },
    { titre: 'Salariés max.', valeur: (x) => String(x['salariesMax']) },
    { titre: 'Construction', valeur: (x) => String(x['coutConstruction']) },
  ],
  vehicules: [
    { titre: 'Mode', valeur: (x) => String(x['mode']) },
    { titre: 'Vitesse', valeur: (x) => String(x['vitesse']) },
    { titre: 'Volume (L)', valeur: (x) => String(x['capaciteL']) },
    { titre: 'Poids (kg)', valeur: (x) => String(x['capaciteKg']) },
    { titre: 'Prix', valeur: (x) => String(x['prixAchat']) },
  ],
  entreprises: [
    { titre: 'Jouable', valeur: (x) => (x['joueur'] === true ? 'oui' : 'PNJ') },
    { titre: 'Bâtiments', valeur: (x) => String((x['batiments'] as unknown[]).length) },
    { titre: 'Véhicules', valeur: (x) => String((x['vehicules'] as unknown[]).length) },
  ],
};

function telecharger(nom: string, donnees: unknown): void {
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(
    new Blob([JSON.stringify(donnees, null, 2)], { type: 'application/json' }),
  );
  lien.download = nom;
  lien.click();
  URL.revokeObjectURL(lien.href);
}

/** Éditeurs du catalogue de données : tableau dense par entité, formulaire généré depuis le schéma. */
export const onglet: Onglet = (conteneur) => {
  let catalogue: Catalogue | null = null;
  let entite: Entite = 'ressources';
  let recherche = '';
  let filtre = '';
  const message = h('p', { class: 'aide', role: 'status' });
  const barre = h('div', { class: 'filtres' });
  const corps = h('div', { class: 'catalogue-corps' });
  const editeur = h('div', { class: 'catalogue-editeur' });

  const dire = (m: string): void => {
    message.textContent = m;
  };
  const echec = (e: unknown): void => {
    dire(messageErreur(e));
  };

  function ouvrir(id: string | null): void {
    if (catalogue === null) return;
    const schema = SCHEMAS[entite];
    const existant: Record<string, unknown> | null = estEntiteListe(entite)
      ? ((catalogue[entite] as unknown as Record<string, unknown>[]).find((x) => x['id'] === id) ??
        null)
      : (catalogue[entite] as unknown as Record<string, unknown>);
    const f = formulaire(schema.champs, existant, { catalogue, idFige: existant !== null });
    const enregistrer = (): void => {
      let valeur: unknown;
      try {
        valeur = f.lire();
      } catch (e) {
        echec(e);
        return;
      }
      envoyer<{ catalogue: Catalogue }>('/api/admin/catalogue/enregistrer', {
        entite,
        valeur,
        creation: estEntiteListe(entite) && existant === null,
      })
        .then((r) => {
          catalogue = r.catalogue;
          editeur.replaceChildren();
          dire('Enregistré : la modification s’applique au tick suivant.');
          dessiner();
        })
        .catch(echec);
    };
    editeur.replaceChildren(
      h(
        'h3',
        {},
        existant === null
          ? `Nouveau : ${schema.libelleSingulier}`
          : `Modifier : ${schema.libelleSingulier}`,
      ),
      f.element,
      h(
        'div',
        { class: 'rangee-boutons' },
        h(
          'button',
          { type: 'button', class: 'bouton principal', onclick: enregistrer },
          'Enregistrer',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'bouton',
            onclick: () => {
              editeur.replaceChildren();
            },
          },
          'Annuler',
        ),
      ),
    );
    if (window.innerWidth <= 800) editeur.scrollIntoView({ block: 'nearest' });
  }

  function dessiner(): void {
    if (catalogue === null) return;
    const c = catalogue;
    barre.replaceChildren(
      ...ENTITES.map((e) =>
        h(
          'button',
          {
            type: 'button',
            class: e === entite ? 'bouton principal' : 'bouton',
            onclick: () => {
              entite = e;
              recherche = '';
              filtre = '';
              editeur.replaceChildren();
              dessiner();
            },
          },
          SCHEMAS[e].libelle,
        ),
      ),
    );
    if (!estEntiteListe(entite)) {
      corps.replaceChildren(
        h('p', { class: 'aide' }, 'Réglage unique : un seul enregistrement.'),
        h(
          'button',
          {
            type: 'button',
            class: 'bouton principal',
            onclick: () => {
              ouvrir(null);
            },
          },
          `Modifier : ${SCHEMAS[entite].libelle}`,
        ),
      );
      return;
    }
    const liste = (c[entite] as unknown as Record<string, unknown>[]).filter(
      (x) =>
        (recherche === '' ||
          normaliser(`${String(x['id'])} ${String(x['nom'])}`).includes(normaliser(recherche))) &&
        (filtre === '' || Object.values(x).some((v) => String(v) === filtre)),
    );
    const colonnes = COLONNES[entite];
    const valeursFiltre =
      entite === 'ressources'
        ? ['brute', 'intermediaire', 'finie']
        : entite === 'vehicules'
          ? ['terre', 'air', 'eau']
          : [];
    corps.replaceChildren(
      h(
        'div',
        { class: 'filtres' },
        h('input', {
          type: 'search',
          placeholder: 'Rechercher (nom ou identifiant)',
          value: recherche,
          'aria-label': 'Rechercher',
          oninput: (ev: Event) => {
            recherche = (ev.target as HTMLInputElement).value;
            dessiner();
            corps.querySelector<HTMLInputElement>('input[type=search]')?.focus();
          },
        }),
        valeursFiltre.length === 0
          ? null
          : h(
              'select',
              {
                'aria-label': 'Filtrer',
                onchange: (ev: Event) => {
                  filtre = (ev.target as HTMLSelectElement).value;
                  dessiner();
                },
              },
              h('option', { value: '' }, 'Tout'),
              ...valeursFiltre.map((v) =>
                h('option', { value: v, ...(v === filtre ? { selected: true } : {}) }, v),
              ),
            ),
        h(
          'button',
          {
            type: 'button',
            class: 'bouton principal',
            onclick: () => {
              ouvrir(null);
            },
          },
          `Nouveau : ${SCHEMAS[entite].libelleSingulier}`,
        ),
      ),
      h(
        'div',
        { class: 'tableau-defilant' },
        h(
          'table',
          { class: 'tableau-fiche compact' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              h('th', {}, 'Nom'),
              h('th', {}, 'Identifiant'),
              ...colonnes.map((k) => h('th', {}, k.titre)),
              h('th', {}, 'Actions'),
            ),
          ),
          h(
            'tbody',
            {},
            ...liste.map((x) =>
              h(
                'tr',
                {},
                h('th', { scope: 'row' }, String(x['nom'])),
                h('td', {}, String(x['id'])),
                ...colonnes.map((k) => h('td', {}, k.valeur(x))),
                h(
                  'td',
                  {},
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'bouton petit',
                      onclick: () => {
                        ouvrir(String(x['id']));
                      },
                    },
                    'Modifier',
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'bouton petit',
                      onclick: () => {
                        if (!confirm(`Supprimer « ${String(x['nom'])} » ?`)) return;
                        envoyer<{ catalogue: Catalogue }>('/api/admin/catalogue/supprimer', {
                          entite,
                          id: x['id'],
                        })
                          .then((r) => {
                            catalogue = r.catalogue;
                            dire('Supprimé.');
                            dessiner();
                          })
                          .catch(echec);
                      },
                    },
                    'Supprimer',
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
      h('p', { class: 'aide' }, `${liste.length} sur ${(c[entite] as unknown[]).length}`),
    );
  }

  const fichier = h('input', { type: 'file', accept: 'application/json', class: 'cache' });
  fichier.addEventListener('change', () => {
    const f = fichier.files?.[0];
    if (f === undefined) return;
    f.text()
      .then((texte) => {
        let donnees: unknown;
        try {
          donnees = JSON.parse(texte);
        } catch {
          dire('Fichier JSON illisible.');
          return;
        }
        return envoyer<{ differences: unknown[] }>('/api/admin/catalogue/importer', {
          donnees,
        }).then((r) => {
          dire(`Import réussi : ${r.differences.length} entrée(s) modifiée(s).`);
          return charger();
        });
      })
      .catch(echec)
      .finally(() => {
        fichier.value = '';
      });
  });

  const outils = h(
    'div',
    { class: 'rangee-boutons' },
    h(
      'button',
      {
        type: 'button',
        class: 'bouton',
        onclick: () => {
          lire<unknown>(`/api/admin/catalogue/exporter`)
            .then((d) => {
              telecharger('catalogue.json', d);
            })
            .catch(echec);
        },
      },
      'Exporter tout (JSON)',
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'bouton',
        onclick: () => {
          lire<unknown>(`/api/admin/catalogue/exporter?entite=${entite}`)
            .then((d) => {
              telecharger(`catalogue-${entite}.json`, d);
            })
            .catch(echec);
        },
      },
      'Exporter cette entité',
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'bouton',
        onclick: () => {
          fichier.click();
        },
      },
      'Importer (JSON)',
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'bouton',
        onclick: () => {
          if (!confirm('Remplacer tout le catalogue par le jeu d’usine ?')) return;
          envoyer<unknown>('/api/admin/catalogue/usine')
            .then(() => {
              dire('Jeu d’usine rechargé.');
              return charger();
            })
            .catch(echec);
        },
      },
      'Revenir au jeu d’usine',
    ),
    fichier,
  );

  function charger(): Promise<void> {
    return lire<{ catalogue: Catalogue }>('/api/admin/catalogue')
      .then((r) => {
        catalogue = r.catalogue;
        dessiner();
      })
      .catch(echec);
  }

  conteneur.append(
    h('h2', {}, 'Catalogue de données'),
    h(
      'p',
      { class: 'aide' },
      'Ressources, bâtiments, moyens de transport, types d’entreprise, population, détaillants et PNJ initiaux. Une entrée utilisée ne peut pas être supprimée ; une modification s’applique au tick suivant.',
    ),
    outils,
    message,
    barre,
    h('div', { class: 'catalogue-grille' }, corps, editeur),
  );
  void charger();
  return undefined;
};

export { ENTITES_LISTE };
