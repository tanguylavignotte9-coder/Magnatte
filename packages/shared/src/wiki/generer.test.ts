import { describe, expect, it } from 'vitest';
import { BIENS } from '../data/index.js';
import type { MondePublic } from '../protocol.js';
import { VARIABLE_DEFINITIONS } from '../variables/definitions.js';
import { defaultValues } from '../variables/registry.js';
import {
  PAGES_CONTENU,
  formaterValeur,
  genererWiki,
  references,
  texteDePage,
  type ContexteWiki,
  type Segment,
} from './generer.js';

const monde: MondePublic = {
  graine: 1,
  lieux: [
    {
      id: 0,
      nom: 'Aville',
      type: 'megalopole',
      x: 0,
      y: 0,
      masse: 0,
      port: true,
      aeroport: true,
      habitants: 1000,
    },
    {
      id: 1,
      nom: 'Bsite',
      type: 'mine',
      x: 1,
      y: 1,
      masse: 0,
      port: false,
      aeroport: false,
      habitants: 0,
    },
  ],
  liaisons: [],
  producteurs: [
    { lieu: 1, bien: 0 },
    { lieu: 0, bien: 10 },
  ],
  routeKm: [
    [0, 5],
    [5, 0],
  ],
};
const valeurs = defaultValues(VARIABLE_DEFINITIONS);
const ctx = (v = valeurs, m: MondePublic | null = monde): ContexteWiki => ({
  valeurs: v,
  monde: m,
});

describe('contenu du wiki', () => {
  it('ne contient aucun nombre écrit en dur dans les textes (les chiffres sont des champs liés)', () => {
    for (const page of PAGES_CONTENU) {
      for (const bloc of page.blocs) {
        const textes = bloc.type === 'liste' ? (bloc.items ?? []) : [bloc.texte ?? ''];
        for (const texte of textes) {
          const sansChamps = texte.replace(/\{\{[^}]+\}\}/g, '').replace(/\[\[[^\]]+\]\]/g, '');
          expect(sansChamps, `${page.id} : « ${texte} »`).not.toMatch(/\d/);
        }
      }
      expect(page.titre + page.resume).not.toMatch(/\d/);
    }
  });

  it('cite uniquement des variables existantes et des pages qui existent', () => {
    const pages = genererWiki(ctx());
    const ids = new Set(pages.map((p) => p.id));
    expect(ids.size).toBe(pages.length);
    const connues = new Set(VARIABLE_DEFINITIONS.map((d) => d.id));
    for (const page of PAGES_CONTENU) {
      for (const bloc of page.blocs) {
        for (const texte of bloc.type === 'liste' ? (bloc.items ?? []) : [bloc.texte ?? '']) {
          const r = references(texte);
          for (const v of r.variables)
            expect(connues.has(v), `${page.id} : variable ${v}`).toBe(true);
          for (const p of r.pages) expect(ids.has(p), `${page.id} : page ${p}`).toBe(true);
        }
      }
    }
    const liens = pages.flatMap((p) =>
      p.blocs.flatMap((b): Segment[] => {
        if (b.type === 'paragraphe') return b.segments;
        if (b.type === 'liste') return b.items.flat();
        if (b.type === 'tableau') return b.lignes.flat(2);
        return [];
      }),
    );
    for (const s of liens) if (s.t === 'lien') expect(ids.has(s.page), `lien ${s.page}`).toBe(true);
  });

  it('génère une page par bien, avec recette, utilisations et lieux de production reliés', () => {
    const pages = genererWiki(ctx());
    for (const b of BIENS) expect(pages.some((p) => p.id === `bien-${b.id}`)).toBe(true);
    const texte = texteDePage(pages.find((p) => p.id === `bien-${BIENS[0]?.id}`) as never);
    expect(texte).toContain('bsite');
    const farine = pages.find((p) => p.id === 'bien-farine');
    expect(farine?.blocs.some((b) => b.type === 'titre' && b.texte === 'Recette')).toBe(true);
    const ble = pages.find((p) => p.id === 'bien-ble');
    expect(
      ble?.blocs.some((b) => b.type === 'titre' && b.texte === 'Entre dans la recette de'),
    ).toBe(true);
  });

  it('omet les pages de villes sans carte et inclut recettes et modes de transport', () => {
    const sans = genererWiki(ctx(valeurs, null));
    expect(sans.some((p) => p.id.startsWith('ville'))).toBe(false);
    expect(sans.some((p) => p.id === 'recettes')).toBe(true);
    expect(sans.some((p) => p.id === 'modes')).toBe(true);
    expect(genererWiki(ctx()).some((p) => p.id === 'ville-0')).toBe(true);
  });

  it('affiche en direct la valeur d’une variable modifiée, avec son unité', () => {
    const lire = (v: typeof valeurs): string => {
      const page = genererWiki(ctx(v)).find((p) => p.id === 'camions');
      const champ = page?.blocs
        .flatMap((b) =>
          b.type === 'liste' ? b.items.flat() : b.type === 'paragraphe' ? b.segments : [],
        )
        .find((s) => s.t === 'valeur' && s.id === 'transport.camion_location_jour');
      return champ?.t === 'valeur' ? formaterValeur(champ) : '';
    };
    expect(lire(valeurs)).toMatch(/250/);
    expect(lire(valeurs)).toContain('€/jour');
    expect(lire({ ...valeurs, 'transport.camion_location_jour': 410 })).toMatch(/410/);
  });
});
