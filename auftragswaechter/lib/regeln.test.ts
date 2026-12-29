import { describe, expect, it } from 'vitest';
import type { Auftrag } from './auftrag';
import { konfig } from './konfig';
import { FEHLT, LAEDT, pruefe, statusSeit, type Umfeld } from './regeln';

// Dienstag, 16. Juni 2026, 12 Uhr. Keine Feiertage in den zwei Wochen davor außer Fronleichnam (4. Juni).
const JETZT = Date.parse('2026-06-16T12:00:00+02:00');
const vor = (stunden: number) => JETZT - stunden * 3_600_000;
const TAG = 24;

const auftrag = (x: Partial<Auftrag> = {}): Auftrag => ({
  id: 1, typ: 1, status: 3, mandant: 14443, geaendert: '', angelegt: vor(90 * TAG), kunde: 'Test', herkunft: 1,
  betrag: 100, bezahltBetrag: 0, waehrung: 'EUR', zahlung: 'offen', versandprofil: true, gewicht: true,
  versandfrist: null, positionen: [{ variante: 7, name: 'Regal', menge: 2, lager: 1 }], ...x,
});
const voll = { zahlung: 'voll', bezahltBetrag: 100 } as const;
type U = { seit?: number | typeof LAEDT | typeof FEHLT; da?: number; markt?: boolean | null };
const umfeld = ({ seit = JETZT, da = 5, markt = false }: U): Umfeld => ({
  jetzt: JETZT, seit: () => seit, bestand: () => [{ lager: 1, physisch: da }, { lager: 2, physisch: 99 }], istMarktplatz: () => markt,
});
const lauf = (id: string, a: Partial<Auftrag>, u: U = {}) =>
  pruefe(konfig.regeln.find((r) => r.id === id)!, auftrag(a), umfeld(u), konfig);

type Fall = [Partial<Auftrag>, U];
/** Je Regel: schlägt an, schlägt nicht an. */
const FAELLE: Record<string, [Fall, Fall]> = {
  'zahlung-3-offen': [[{}, { seit: vor(15 * TAG) }], [{}, { seit: vor(13 * TAG) }]],
  'zahlung-3.2-haengt': [[{ status: 3.2 }, { seit: vor(8 * TAG) }], [{ status: 3.2 }, { seit: vor(6 * TAG) }]],
  'zahlung-3.3-haengt': [[{ status: 3.3 }, { seit: vor(8 * TAG) }], [{ status: 3.3 }, { seit: vor(6 * TAG) }]],
  'zahlung-3.4-ueberbezahlt': [[{ status: 3.4, zahlung: 'ueber', bezahltBetrag: 120 }, {}], [{ status: 3 }, {}]],
  'zahlung-3-bezahlt': [[voll, {}], [{ zahlung: 'teil', bezahltBetrag: 50 }, {}]],
  'angebot-ab-3': [[{ typ: 7, status: 5 }, {}], [{ typ: 7, status: 2 }, {}]],
  'system-4-5-haengt': [[{ status: 5 }, { seit: vor(1.1) }], [{ status: 5 }, { seit: vor(0.9) }]],
  'versand-5.5-haengt': [[{ status: 5.5 }, { seit: vor(25) }], [{ status: 5.5 }, { seit: vor(23) }]],
  'versand-5.6-haengt': [[{ status: 5.6 }, { seit: vor(95) }], [{ status: 5.6 }, { seit: vor(20) }]],
  'versand-5.7-kommissionierung': [[{ status: 5.7 }, { seit: vor(4.1) }], [{ status: 5.7 }, { seit: vor(3.9) }]],
  'versand-5.8-fehler': [[{ status: 5.8 }, {}], [{ status: 5.7 }, {}]],
  'versand-5.9-angezahlt': [[{ status: 5.9 }, { seit: vor(15 * TAG) }], [{ status: 5.9 }, { seit: vor(13 * TAG) }]],
  'versand-6-ohne-warenausgang': [[{ status: 6 }, { seit: vor(25) }], [{ status: 6 }, { seit: vor(23) }]],
  // Vier Kalendertage übers Wochenende sind nur zwei Werktage.
  'spedition-6.2-nicht-angemeldet': [[{ status: 6.2 }, { seit: vor(5 * TAG) }], [{ status: 6.2 }, { seit: vor(4 * TAG) }]],
  'spedition-6.3-nicht-abgeholt': [[{ status: 6.3 }, { seit: vor(8 * TAG) }], [{ status: 6.3 }, { seit: vor(6 * TAG) }]],
  'versand-6.5-haengt': [[{ status: 6.5 }, { seit: vor(5 * TAG) }], [{ status: 6.5 }, { seit: vor(4 * TAG) }]],
  'versand-7.1-unbezahlt': [[{ status: 7.1 }, {}], [{ status: 7 }, {}]],
  'daten-kein-bestand': [[{ ...voll, status: 5.5 }, { da: 1 }], [{ ...voll, status: 5.5 }, { da: 2 }]],
  'daten-kein-versandprofil': [[{ ...voll, gewicht: false }, {}], [{ gewicht: false }, {}]],
  'daten-versandfrist': [[{ versandfrist: vor(-23) }, { markt: true }], [{ versandfrist: vor(-25) }, { markt: true }]],
};

describe('Regeln', () => {
  it('haben alle ein Testpaar', () => {
    expect(Object.keys(FAELLE).sort()).toEqual(konfig.regeln.map((r) => r.id).sort());
  });
  for (const [id, [ja, nein]] of Object.entries(FAELLE)) {
    it(`${id} schlägt an`, () => {
      const e = lauf(id, ...ja);
      expect(e.art).toBe('treffer');
      expect(e).not.toMatchObject({ satz: expect.stringMatching(/unbekannt|\{/) });
    });
    it(`${id} schlägt nicht an`, () => expect(lauf(id, ...nein)).toEqual({ art: 'ok' }));
  }
});

describe('Fehlende Angaben gelten nie als in Ordnung', () => {
  it('Historie lädt noch oder fehlt', () => {
    expect(lauf('zahlung-3-offen', {}, { seit: LAEDT }).art).toBe(LAEDT);
    expect(lauf('zahlung-3-offen', {}, { seit: FEHLT }).art).toBe(FEHLT);
  });
  it('Zahlungsstatus, Gewicht, Frist und Herkunft unbekannt', () => {
    expect(lauf('zahlung-3-bezahlt', { zahlung: null }).art).toBe(FEHLT);
    expect(lauf('daten-kein-versandprofil', { ...voll, gewicht: null }).art).toBe(FEHLT);
    expect(lauf('daten-versandfrist', {}, { markt: true }).art).toBe(FEHLT);
    expect(lauf('daten-versandfrist', {}, { markt: null }).art).toBe(FEHLT);
  });
  it('fragt die Historie nicht, wenn der Auftrag jünger ist als die Schwelle', () => {
    expect(lauf('zahlung-3-offen', { angelegt: vor(TAG) }, { seit: LAEDT }).art).toBe('ok');
  });
});

it('zählt den Bedarf derselben Variante zusammen und nur im Lager des Auftrags', () => {
  const p = { variante: 7, name: 'Regal', menge: 2, lager: 1 };
  expect(lauf('daten-kein-bestand', { ...voll, status: 5.5, positionen: [p, p] }, { da: 3 }).art).toBe('treffer');
});

it('statusSeit nimmt den Beginn des aktuellen Abschnitts', () => {
  const e = (statusId: number, tag: number) => ({ statusId, createdAt: `2026-06-0${tag}T10:00:00+02:00` });
  expect(statusSeit([e(3, 1), e(5, 2), e(3, 3), e(3, 4)], 3)).toBe(Date.parse('2026-06-03T10:00:00+02:00'));
  expect(statusSeit([e(3, 1), e(5, 2)], 3)).toBeNull();
  expect(statusSeit([], 3)).toBeNull();
});
