import { describe, expect, it } from 'vitest';
import { konfig } from './konfig';
import { dauerText, feiertageNRW, werktageZwischen } from './zeit';

const wt = (a: string, b: string, frei: string[] = []) =>
  werktageZwischen(Date.parse(a), Date.parse(b), { ...konfig.arbeitszeit, zusaetzlichFrei: frei });

describe('Werktage', () => {
  it('überspringt das Wochenende', () => {
    expect(wt('2026-06-12T16:00:00+02:00', '2026-06-15T16:00:00+02:00')).toBeCloseTo(1);
    expect(wt('2026-06-13T10:00:00+02:00', '2026-06-14T10:00:00+02:00')).toBe(0);
  });
  it('überspringt Feiertage in NRW, auch über den Jahreswechsel', () => {
    expect(wt('2026-12-24T12:00:00+01:00', '2026-12-28T12:00:00+01:00')).toBeCloseTo(1);
    expect(wt('2026-12-31T00:00:00+01:00', '2027-01-04T00:00:00+01:00')).toBeCloseTo(1);
  });
  it('überspringt eigene freie Tage', () => {
    expect(wt('2026-06-15T00:00:00+02:00', '2026-06-17T00:00:00+02:00', ['2026-06-16'])).toBeCloseTo(1);
  });
  it('rechnet Tagesgrenzen in deutscher Zeit', () => {
    // 22:30 UTC am Sonntag ist im Sommer schon Montag 0:30
    expect(wt('2026-06-14T22:30:00Z', '2026-06-15T00:30:00Z') * 24).toBeCloseTo(2);
  });
  it('kennt die beweglichen Feiertage', () => {
    const f = feiertageNRW(2026);
    for (const t of ['2026-04-03', '2026-04-06', '2026-05-14', '2026-05-25', '2026-06-04', '2026-11-01']) expect(f).toContain(t);
    expect(f.size).toBe(11);
  });
});

it('schreibt Dauern lesbar', () => {
  expect(dauerText(1.9, 'werktage')).toBe('1 Werktag');
  expect(dauerText(75, 'minuten')).toBe('75 Minuten');
  expect(dauerText(60 * 72, 'minuten')).toBe('3 Tagen');
});
