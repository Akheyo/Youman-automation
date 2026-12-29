import { describe, expect, it } from 'vitest';
import { ladeAuftraege, suchParameter, type Auftrag } from './plenty/auftraege';
import type { PlentyClient } from './plenty/client';
import { passwortStimmt } from './passwort';
import { abdeckung, statusNamen, zaehle } from './rohzahlen';

const a = (id: number, statusId = 3, plentyId = 14443, typeId = 1): Auftrag => ({ id, statusId, plentyId, typeId });
const client = (seiten: Auftrag[][], total: number): PlentyClient => ({
  anfragen: () => 0,
  get: async (_p, q) => {
    const i = Number(q!.page) - 1;
    return { page: i + 1, totalsCount: total, isLastPage: i === seiten.length - 1, itemsPerPage: 2, entries: seiten[i] } as any;
  },
});

describe('ladeAuftraege', () => {
  it('liest alle Seiten und zählt Doppelte nur einmal', async () => {
    const r = await ladeAuftraege(client([[a(1), a(2)], [a(2), a(3)]], 3), 1, { von: 3, bis: 6.99 }, 2);
    expect(r.auftraege.map((x) => x.id)).toEqual([1, 2, 3]);
  });
  it('merkt, wenn Plenty den Filter ignoriert', async () => {
    const r = await ladeAuftraege(client([[a(1), a(2, 3, 14443, 7), a(3, 7)]], 3), 1, { von: 3, bis: 6.99 }, 250);
    expect(r.auftraege).toHaveLength(1);
    expect(r.unpassend).toBe(2);
  });
  it('fragt einen einzelnen Status ohne Bereich ab', () => {
    expect(suchParameter(1, { von: 7.1, bis: 7.1 }).statusId).toBe(7.1);
    expect(suchParameter(1, { von: 3, bis: 6.99 }).statusId).toBe('between:3,6.99');
  });
});

describe('zaehle', () => {
  it('zählt je Status und Mandant und weist fremde Mandanten aus', () => {
    const r = zaehle([a(1, 5.5), a(2), a(3, 3, 14616), a(4, 3, 1)], [14443, 14616], new Map([[3, 'Warten']]));
    expect(r.zeilen.map((z) => [z.status, z.gesamt])).toEqual([[3, 2], [5.5, 1]]);
    expect(r.zeilen[0]).toMatchObject({ name: 'Warten', proMandant: { 14443: 1, 14616: 1 } });
    expect(r.andere).toEqual({ 1: 1 });
  });
});

describe('Hilfen', () => {
  it('unterscheidet leeres Feld und nicht geliefertes Feld', () => {
    expect(abdeckung([a(1)], 'properties', 11)).toBeNull();
    expect(abdeckung([{ ...a(1), properties: [{ typeId: 11, value: '0' }] }], 'properties', 11)).toBe(0);
    expect(abdeckung([{ ...a(1), properties: [{ typeId: 11, value: '500' }] }], 'properties', 11)).toBe(1);
  });
  it('liest Statusnamen in beiden Formen', () => {
    const m = statusNamen([{ statusId: 3, names: { de: 'A' } }, { statusId: 5, names: [{ lang: 'de', name: 'B' }] }]);
    expect([m.get(3), m.get(5)]).toEqual(['A', 'B']);
  });
  it('prüft das Passwort', () => {
    const h = (s: string) => `Basic ${Buffer.from(s).toString('base64')}`;
    expect(passwortStimmt(h('egal:Grün:1'), 'Grün:1')).toBe(true);
    expect(passwortStimmt(h('egal:falsch'), 'Grün:1')).toBe(false);
    expect(passwortStimmt(null, 'x')).toBe(false);
    expect(passwortStimmt(h('egal:'), '')).toBe(false);
  });
});
