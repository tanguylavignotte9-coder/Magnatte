import { describe, expect, it } from 'vitest';
import { CATALOGUE_USINE } from '../catalogue/usine.js';
import { VARIABLE_DEFINITIONS } from '../variables/definitions.js';
import { defaultValues } from '../variables/registry.js';
import { genererWiki, texteDePage, type PageWiki, type Segment } from './generer.js';

const pages: PageWiki[] = genererWiki({
  valeurs: defaultValues(VARIABLE_DEFINITIONS),
  monde: null,
  catalogue: CATALOGUE_USINE,
}).filter((p) => p.theme === 'catalogue');

describe('wiki généré depuis le catalogue', () => {
  it('a une page par ressource, bâtiment, véhicule et type d’entreprise, plus les index', () => {
    const attendu =
      CATALOGUE_USINE.ressources.length +
      CATALOGUE_USINE.batiments.length +
      CATALOGUE_USINE.vehicules.length +
      CATALOGUE_USINE.entreprises.length +
      4;
    expect(pages).toHaveLength(attendu);
  });

  it('n’a aucun lien mort vers une page du catalogue', () => {
    const toutes = new Set(
      genererWiki({
        valeurs: defaultValues(VARIABLE_DEFINITIONS),
        monde: null,
        catalogue: CATALOGUE_USINE,
      }).map((p) => p.id),
    );
    const liens: string[] = [];
    const parcourir = (segments: Segment[]): void => {
      for (const s of segments) if (s.t === 'lien') liens.push(s.page);
    };
    for (const p of pages)
      for (const b of p.blocs) {
        if (b.type === 'paragraphe') parcourir(b.segments);
        else if (b.type === 'liste') b.items.forEach(parcourir);
        else if (b.type === 'tableau') b.lignes.forEach((l) => l.forEach(parcourir));
      }
    expect(liens.length).toBeGreaterThan(50);
    expect(liens.filter((l) => !toutes.has(l))).toEqual([]);
  });

  it('affiche les chiffres du catalogue (liés aux données) et se laisse chercher', () => {
    const ble = pages.find((p) => p.id === 'res-ble');
    expect(ble).toBeDefined();
    const prix = CATALOGUE_USINE.ressources.find((r) => r.id === 'ble')?.prixBase ?? 0;
    const texte = JSON.stringify(ble);
    expect(texte).toContain('"t":"donnee"');
    expect(texte).toContain(String(prix).replace('.', ','));
    expect(texteDePage(pages.find((p) => p.id === 'bat-ferme') as PageWiki)).toContain('ferme');
  });
});
