import { describe, expect, it } from 'vitest';
import { parseClientMessage, parseIntention, parseServerMessage } from './protocol.js';

describe('protocole', () => {
  it('accepte un ping et refuse le reste', () => {
    expect(parseClientMessage('{"type":"ping"}')).toEqual({ type: 'ping' });
    for (const raw of ['', 'x', 'null', '[]', '{"type":"autre"}', '{"type":1}']) {
      expect(parseClientMessage(raw)).toBeNull();
    }
  });

  it('lit un pong et une heure, refuse les messages mal formés', () => {
    expect(parseServerMessage('{"type":"pong"}')).toEqual({ type: 'pong' });
    const heure = { type: 'heure', horodatage: 1, date: 'lundi', heure: '10:00:00' };
    expect(parseServerMessage(JSON.stringify(heure))).toEqual(heure);
    expect(parseServerMessage('{"type":"heure","horodatage":"1"}')).toBeNull();
    expect(parseServerMessage('pas json')).toBeNull();
    expect(parseServerMessage('3')).toBeNull();
  });

  it('lit les intentions valides et refuse les autres', () => {
    const message = {
      type: 'intention',
      id: 7,
      intention: {
        action: 'acheter',
        cible: { type: 'vehicule', id: 2 },
        bien: 'ble',
        quantite: 5,
      },
    };
    expect(parseClientMessage(JSON.stringify(message))).toEqual(message);
    expect(parseIntention({ action: 'deplacer', vehicule: 1, destination: 3 })).toEqual({
      action: 'deplacer',
      vehicule: 1,
      destination: 3,
    });
    const invalides: unknown[] = [
      null,
      'x',
      { action: 'inconnue' },
      { action: 'acheter', cible: { type: 'vehicule', id: 1 }, bien: 'inexistant', quantite: 1 },
      { action: 'acheter', cible: { type: 'vehicule', id: 1 }, bien: 'ble', quantite: 0 },
      { action: 'acheter', cible: { type: 'vehicule', id: 1 }, bien: 'ble', quantite: 1.5 },
      { action: 'acheter', cible: { type: 'vehicule', id: -1 }, bien: 'ble', quantite: 1 },
      { action: 'vendre', source: { type: 'vehicule', id: 1 }, bien: 'vetements', quantite: '3' },
      { action: 'deplacer', vehicule: 1 },
      { action: 'louer_vehicule', societe: 1, lieu: Number.NaN, mode: 'route' },
      { action: 'donner_argent', societe: 1, montant: -5 },
      { action: 'donner_argent', societe: 1, montant: 1e15 },
    ];
    for (const i of invalides) expect(parseIntention(i)).toBeNull();
    expect(parseClientMessage('{"type":"intention","id":"x","intention":{}}')).toBeNull();
  });

  it('lit un accusé de réception et refuse les formes inconnues', () => {
    const ok = { type: 'accuse', id: 1, ok: true, message: 'Fait.' };
    expect(parseServerMessage(JSON.stringify(ok))).toEqual(ok);
    const ko = { type: 'accuse', id: 1, ok: false, erreur: 'Non.' };
    expect(parseServerMessage(JSON.stringify(ko))).toEqual(ko);
    expect(parseServerMessage('{"type":"accuse","id":1}')).toBeNull();
    expect(parseServerMessage('{"type":"inconnu"}')).toBeNull();
    expect(parseServerMessage('{"type":"marches","tick":1}')).toBeNull();
  });
});
