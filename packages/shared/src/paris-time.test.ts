import { describe, expect, it } from 'vitest';
import { formatParisTime } from './paris-time.js';

describe('heure de Paris', () => {
  it('applique l’heure d’hiver (UTC+1)', () => {
    const t = formatParisTime(Date.UTC(2026, 0, 15, 11, 30, 5));
    expect(t.heure).toBe('12:30:05');
    expect(t.date).toBe('jeudi 15 janvier 2026');
  });

  it('applique l’heure d’été (UTC+2)', () => {
    expect(formatParisTime(Date.UTC(2026, 6, 14, 11, 0, 0)).heure).toBe('13:00:00');
  });

  it('affiche minuit sous la forme 00:00:00', () => {
    expect(formatParisTime(Date.UTC(2026, 0, 15, 23, 0, 0)).heure).toBe('00:00:00');
  });
});
