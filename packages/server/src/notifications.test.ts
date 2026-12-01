import { describe, expect, it } from 'vitest';
import { INDEX_BIENS } from '@magnatte/shared';
import { creerMonde, fixerPrix, notifier, paramsSansTransport } from '@magnatte/simulation';
import { ouvrirBase } from './db.js';
import { Notifications } from './notifications.js';

const p = paramsSansTransport();
const BLE = INDEX_BIENS['ble'] as number;

function creer(alertesMax = 2) {
  const etat = creerMonde(1, p, 0);
  const n = new Notifications(
    ouvrirBase(':memory:'),
    () => [1, 2],
    () => 1000,
    {
      alertesMax: () => alertesMax,
      conservees: () => 3,
    },
  );
  return { etat, n };
}

describe('notifications et alertes', () => {
  it('range les événements du moteur par compte, compte les non lues et garde un historique borné', () => {
    const { etat, n } = creer();
    notifier(etat, 1, 'vehicule_arrive', 'Arrivé.');
    notifier(etat, null, 'evenement_regional', 'Grève.');
    expect([...n.integrer(etat, p)].sort()).toEqual([1, 2]);
    expect(n.nonLues(1)).toBe(2);
    expect(n.nonLues(2)).toBe(1);
    n.integrer(etat, p); // pas de doublon au second passage
    expect(n.nonLues(1)).toBe(2);
    n.marquerLues(1);
    expect(n.nonLues(1)).toBe(0);
    for (let i = 0; i < 5; i++) notifier(etat, 1, 'faillite', `n${i}`);
    n.integrer(etat, p);
    expect(n.liste(1)).toHaveLength(3);
  });

  it('déclenche une alerte une seule fois, puis la réarme à la demande ; nombre limité par compte', () => {
    const { etat, n } = creer(2);
    const lieu = 0;
    const g = p.biens.length;
    const prix = (etat.marches[lieu * g + BLE] as { prix: number }).prix;
    n.creerAlerte(1, BLE, lieu, 'haut', prix * 1.5, etat.carte.lieux.length);
    n.creerAlerte(1, BLE, lieu, 'bas', prix * 0.5, etat.carte.lieux.length);
    expect(() => n.creerAlerte(1, BLE, lieu, 'bas', 1, etat.carte.lieux.length)).toThrow(/limite/);
    expect(n.integrer(etat, p).size).toBe(0);
    fixerPrix(etat, p, lieu, BLE, (prix / (p.biens[BLE] as { prixBase: number }).prixBase) * 1.6);
    expect([...n.integrer(etat, p)]).toEqual([1]);
    expect(n.integrer(etat, p).size).toBe(0); // déclenchée une fois
    const alerte = n.alertes(1).find((a) => a.sens === 'haut');
    expect(alerte?.armee).toBe(false);
    n.rearmerAlerte(1, alerte?.id ?? 0);
    expect([...n.integrer(etat, p)]).toEqual([1]);
    n.supprimerAlerte(1, alerte?.id ?? 0);
    expect(n.alertes(1)).toHaveLength(1);
  });
});
