import { describe, expect, it } from 'vitest';
import { datum, eigenschaft, tag, tagesbeginn } from './felder';
import { ladeVerkauf } from './laden';

const B = 'Europe/Berlin';
const a = { id: 1, typeId: 1, statusId: 6, plentyId: 14443, dates: [{ typeId: 3, date: '2026-12-28T23:30:00+00:00' }, { typeId: 8, date: '' }], properties: [{ typeId: 2, value: 6 }] };

describe('Felder', () => {
  it('liest gefüllte Felder und meldet leere als null', () => {
    expect(datum(a, 3)).toBe('2026-12-28T23:30:00+00:00');
    expect(datum(a, 8)).toBeNull();
    expect(datum({ ...a, dates: undefined }, 3)).toBeNull();
    expect(eigenschaft(a, 2)).toBe('6');
  });
  it('rechnet Tage in deutscher Zeit', () => {
    expect(tag('2026-12-28T23:30:00Z', B)).toBe('2026-12-29');
    expect(tagesbeginn('2026-12-29', B)).toBe('2026-12-29T00:00:00+01:00');
  });
  it('trifft den Tagesbeginn auch an den Tagen der Zeitumstellung', () => {
    expect(tagesbeginn('2026-03-29', B)).toBe('2026-03-29T00:00:00+01:00');
    expect(tagesbeginn('2026-03-30', B)).toBe('2026-03-30T00:00:00+02:00');
    expect(tagesbeginn('2026-10-25', B)).toBe('2026-10-25T00:00:00+02:00');
    expect(tagesbeginn('2026-10-26', B)).toBe('2026-10-26T00:00:00+01:00');
  });
});

it('ladeVerkauf holt alle Seiten und verwirft fremde Auftragstypen', async () => {
  const seiten = [[a, { ...a, id: 2 }], [{ ...a, id: 3 }, { ...a, id: 4, typeId: 7 }]];
  const r = await ladeVerkauf(
    { anfragen: () => 0, get: async (_p, q) => ({ totalsCount: 4, isLastPage: q!.page === 2, entries: seiten[Number(q!.page) - 1] }) as any },
    {}, 2,
  );
  expect(r.auftraege.map((x) => x.id)).toEqual([1, 2, 3]);
  expect(r.unpassend).toBe(1);
});

it('ladeVerkauf bricht ab, wenn Plenty den Filter ignoriert und alles liefert', async () => {
  const client = { anfragen: () => 0, get: async () => ({ totalsCount: 90_000, isLastPage: false, entries: [a] }) as any };
  await expect(ladeVerkauf(client, {}, 250)).rejects.toThrow('Zu viele Aufträge');
});
