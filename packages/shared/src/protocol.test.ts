import { describe, expect, it } from 'vitest';
import { parseClientMessage, parseServerMessage } from './protocol.js';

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
});
