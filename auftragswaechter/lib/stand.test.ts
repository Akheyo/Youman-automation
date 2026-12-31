import { describe, expect, it } from 'vitest';
import { normalisiere } from './auftrag';
import { konfig } from './konfig';
import { PlentyFehler, type PlentyClient } from './plenty/client';
import { ermittleStand, type Speicher } from './stand';

const direkt: Speicher = { hole: (_k, _s, f) => f() };
const seite = (entries: unknown[]) => ({ page: 1, totalsCount: entries.length, isLastPage: true, entries });
const roh = (id: number, statusId: number, x = {}) => ({
  id, typeId: 1, statusId, plentyId: 14443, createdAt: '2020-01-01T00:00:00Z', updatedAt: 'x', referrerId: 1,
  amounts: [{ isSystemCurrency: true, currency: 'EUR', invoiceTotal: 100, paidAmount: 0 }],
  properties: [{ typeId: 2, value: '6' }, { typeId: 11, value: '500' }], dates: [], orderItems: [], addresses: [{ name1: 'Firma' }], ...x,
});

function plenty(auftraege: any[], anders: (pfad: string) => unknown = () => undefined) {
  const aufrufe: string[] = [];
  const client: PlentyClient = {
    anfragen: () => aufrufe.length,
    async get(pfad: string, q: any = {}) {
      aufrufe.push(pfad);
      const a = anders(pfad);
      if (a instanceof Error) throw a;
      if (a !== undefined) return a as any;
      if (pfad.endsWith('/status-history')) {
        const o = auftraege.find((x) => x.id === Number(pfad.split('/')[3]));
        return [{ statusId: o.statusId, createdAt: '2020-01-02T00:00:00Z' }] as any;
      }
      if (pfad === '/rest/orders/search') return seite(auftraege.filter((x) => x.typeId === q.orderTypeId && (q.statusId === 7.1) === (x.statusId === 7.1))) as any;
      if (pfad === '/rest/orders') return seite(auftraege.filter((x) => x.typeId === q.orderType && (q.statusFrom === 7.1) === (x.statusId === 7.1))) as any;
      return seite([]) as any;
    },
  };
  return { client, aufrufe };
}

describe('ermittleStand', () => {
  it('zeigt nur Auffällige und zählt den Rest', async () => {
    const { client } = plenty([roh(1, 5.8), roh(2, 6.4), roh(3, 3), roh(4, 5.8, { plentyId: 1 })]);
    const s = await ermittleStand(client, konfig, direkt);
    expect(s.auffaellig.map((a) => a.id)).toEqual([1, 3]);
    expect(s).toMatchObject({ gesamt: 3, inOrdnung: 1, laedt: 0 });
    expect(s.auffaellig[0]).toMatchObject({ kunde: 'Firma', betrag: 100, seit: Date.parse('2020-01-02T00:00:00Z') });
    expect(s.auffaellig[0].link).toContain('orderId=1');
  });

  it('lässt Aufträge über dem Kontingent als "lädt" stehen statt als in Ordnung', async () => {
    const { client } = plenty([roh(1, 3), roh(2, 3), roh(3, 3)]);
    const s = await ermittleStand(client, { ...konfig, abruf: { ...konfig.abruf, maxHistorieProAbruf: 1 } }, direkt);
    expect(s).toMatchObject({ laedt: 2, inOrdnung: 0 });
    expect(s.auffaellig).toHaveLength(1);
  });

  it('nimmt den alten Weg, wenn die neue Suche keine Details liefert', async () => {
    const auftraege = [roh(1, 5.8)];
    const { client, aufrufe } = plenty(auftraege, (p) => (p === '/rest/orders/search' ? seite([{ id: 1, typeId: 1, statusId: 5.8, plentyId: 14443 }]) : undefined));
    const s = await ermittleStand(client, konfig, direkt);
    expect(aufrufe).toContain('/rest/orders');
    expect(s.auffaellig[0].kunde).toBe('Firma');
  });

  it('bricht bei Ausfall ab, statt leer und grün zu sein', async () => {
    const { client } = plenty([], () => new PlentyFehler('weg'));
    await expect(ermittleStand(client, konfig, direkt)).rejects.toThrow('weg');
  });

  it('meldet fehlendes Leserecht auf die Historie', async () => {
    const { client } = plenty([roh(1, 3)], (p) => (p.endsWith('/status-history') ? new PlentyFehler('kein Recht', 403) : undefined));
    const s = await ermittleStand(client, konfig, direkt);
    expect(s.unpruefbar.map((x) => x.regel)).toContain('Zahlung überfällig');
    expect(s.hinweise.join()).toContain('kein Recht');
  });
});

describe('normalisiere', () => {
  const n = (x = {}) => normalisiere(roh(1, 3, x) as any);
  it('leitet die Zahlung aus den Beträgen ab', () => {
    const b = (paidAmount: number) => n({ amounts: [{ invoiceTotal: 100, paidAmount }] }).zahlung;
    expect([b(0), b(50), b(100), b(100.004), b(101)]).toEqual(['offen', 'teil', 'voll', 'voll', 'ueber']);
    expect(n({ amounts: undefined, properties: [{ typeId: 4, value: 'fullyPaid' }] }).zahlung).toBe('voll');
  });
  it('kennt unbekannt, nein und ja beim Gewicht', () => {
    const p = (weightG?: number) => ({ properties: [], orderItems: [{ typeId: 1, itemVariationId: 5, quantity: 1, variation: { weightG } }] });
    expect([n(p()).gewicht, n(p(0)).gewicht, n(p(9)).gewicht]).toEqual([null, false, true]);
  });
  it('lässt Versandkosten und Artikel ohne Bestandsführung weg', () => {
    const o = [{ typeId: 6, itemVariationId: 0 }, { typeId: 1, itemVariationId: 5, quantity: 1, variation: { stockLimitation: 2 } }];
    expect(n({ orderItems: o }).positionen).toEqual([]);
  });
});
