import { describe, expect, it } from 'vitest';
import {
  compterParCategorie,
  correspondTrace,
  exporterCsv,
  exporterJsonLignes,
  filtrerTrace,
  type EvenementTrace,
} from './trace.js';

const evenement = (i: number, p: Partial<EvenementTrace> = {}): EvenementTrace => ({
  id: i,
  tick: i * 10,
  categorie: 'transport',
  type: 'depart',
  gravite: 'info',
  niveau: 1,
  acteurId: 7,
  acteur: 'Transports Dupont',
  bienId: 0,
  bien: 'Blé',
  lieuId: 3,
  lieu: 'Vauclair',
  vehicule: 12,
  message: 'Départ de 20 × Blé ; "citation"',
  detail: { quantite: 20 },
  suivi: false,
  ...p,
});

describe('filtres de trace', () => {
  const tous = [
    evenement(1),
    evenement(2, {
      categorie: 'production',
      acteur: 'Fermes du Nord',
      bien: 'Lait',
      vehicule: null,
    }),
    evenement(3, { gravite: 'erreur', lieu: 'Roquefeuille', suivi: true }),
  ];

  it('combine les critères (tous doivent être satisfaits)', () => {
    expect(filtrerTrace(tous, { categories: ['transport'] }).map((e) => e.id)).toEqual([1, 3]);
    expect(filtrerTrace(tous, { categories: ['transport'], gravites: ['erreur'] })).toHaveLength(1);
    expect(filtrerTrace(tous, { acteur: 'dupont' })).toHaveLength(2);
    expect(filtrerTrace(tous, { acteur: '7' })).toHaveLength(3);
    expect(filtrerTrace(tous, { bien: 'lait' }).map((e) => e.id)).toEqual([2]);
    expect(filtrerTrace(tous, { lieu: 'roque' }).map((e) => e.id)).toEqual([3]);
    expect(filtrerTrace(tous, { vehicule: 12 }).map((e) => e.id)).toEqual([1, 3]);
    expect(filtrerTrace(tous, { tickMin: 15, tickMax: 25 }).map((e) => e.id)).toEqual([2]);
    expect(filtrerTrace(tous, { suiviSeulement: true }).map((e) => e.id)).toEqual([3]);
    expect(filtrerTrace(tous, { texte: 'quantite' })).toHaveLength(3);
    expect(correspondTrace(tous[0] as EvenementTrace, { texte: 'introuvable' })).toBe(false);
  });

  it('compte par catégorie et exporte en JSON lignes et en CSV', () => {
    expect(compterParCategorie(tous)).toMatchObject({ transport: 2, production: 1, monde: 0 });
    const lignes = exporterJsonLignes(tous).trimEnd().split('\n');
    expect(lignes).toHaveLength(3);
    expect(JSON.parse(lignes[0] as string)).toMatchObject({ id: 1, bien: 'Blé' });
    const csv = exporterCsv(tous).trimEnd().split('\n');
    expect(csv[0]).toBe('id;tick;categorie;type;gravite;acteur;bien;lieu;vehicule;message;detail');
    expect(csv[1]).toContain('"Départ de 20 × Blé ; ""citation"""');
    expect(exporterJsonLignes([])).toBe('');
  });
});
