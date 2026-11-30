import { describe, expect, it } from 'vitest';
import type { LieuPublic } from '@magnatte/shared';
import { positionSurTrajet } from './carte.js';
import { duree, ecartPourcent, estVille, euros, heureDeParis } from './format.js';

const lieu = (id: number, x: number, y: number): LieuPublic => ({
  id,
  nom: `L${id}`,
  type: 'ville',
  x,
  y,
  masse: 0,
  port: false,
  aeroport: false,
  habitants: 1,
});
const lieux = [lieu(0, 0, 0), lieu(1, 100, 0), lieu(2, 100, 200)];
const trajet = { chemin: [0, 1, 2], ticks: [10, 20, 40] };

describe('position d’un camion sur son trajet', () => {
  it('reste au départ avant le premier tick et à l’arrivée après le dernier', () => {
    expect(positionSurTrajet(lieux, trajet, 0)).toEqual({ x: 0, y: 0 });
    expect(positionSurTrajet(lieux, trajet, 99)).toEqual({ x: 100, y: 200 });
  });
  it('interpole entre deux lieux selon le tick, tronçon par tronçon', () => {
    expect(positionSurTrajet(lieux, trajet, 15)).toEqual({ x: 50, y: 0 });
    expect(positionSurTrajet(lieux, trajet, 30)).toEqual({ x: 100, y: 100 });
  });
});

describe('formats français', () => {
  it('affiche les euros avec la virgule et l’espace des milliers', () => {
    expect(euros(1234.5).replace(/\s/g, ' ')).toBe('1 234,50 €');
  });
  it('affiche les durées en heures et minutes, et les écarts avec leur signe', () => {
    expect(duree(45)).toBe('45 min');
    expect(duree(125)).toBe('2 h 05');
    expect(duree(1500)).toBe('1 j 1 h');
    expect(ecartPourcent(1.12).replace(/\s/g, ' ')).toBe('+12 %');
    expect(ecartPourcent(0.9).replace(/\s/g, ' ')).toMatch(/^[−-]10 %$/);
  });
  it('donne l’heure de Paris, avec le jour s’il diffère de la référence', () => {
    const t = Date.UTC(2026, 0, 15, 11, 30);
    expect(heureDeParis(t)).toBe('12:30');
    expect(heureDeParis(t + 86_400_000, t)).toMatch(/12:30$/);
    expect(heureDeParis(t + 86_400_000, t).length).toBeGreaterThan(5);
  });
  it('distingue villes et sites de ressources', () => {
    expect(estVille('megalopole')).toBe(true);
    expect(estVille('mine')).toBe(false);
  });
});
