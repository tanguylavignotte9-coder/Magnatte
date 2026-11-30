import { describe, expect, it } from 'vitest';
import { createRng, next, nextInt, shuffle } from './rng.js';

describe('générateur seedé', () => {
  it('est déterministe et reste dans [0, 1)', () => {
    const a = createRng(42);
    const b = createRng(42);
    const suite = Array.from({ length: 1000 }, () => next(a));
    expect(suite).toEqual(Array.from({ length: 1000 }, () => next(b)));
    expect(suite.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(next(createRng(43))).not.toBe(suite[0]);
  });

  it('tire des entiers bornés et mélange sans perdre d’éléments', () => {
    const r = createRng(1);
    const tirages = Array.from({ length: 500 }, () => nextInt(r, 3, 6));
    expect(Math.min(...tirages)).toBe(3);
    expect(Math.max(...tirages)).toBe(6);
    const melange = shuffle(r, [1, 2, 3, 4, 5, 6]);
    expect([...melange].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('a un état sérialisable (un entier)', () => {
    const r = createRng(9);
    next(r);
    const copie = JSON.parse(JSON.stringify(r)) as { rng: number };
    expect(next(copie)).toBe(next(r));
  });
});
