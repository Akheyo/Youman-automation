import { describe, expect, it } from 'vitest';
import konfig from '@/config/versand.json';
import type { Auftrag } from '../plenty/auftraege';
import { ausgaenge, berechne, deadline, tempo, tempoSatz, vergleichstage, istAlt, type Ausgang } from './berechnung';
import { feiertageNRW, istWerktag, plusWerktage } from './kalender';

const auftrag = (o: Partial<Auftrag> & { bezahlt?: string; versandBis?: string; raus?: string } = {}): Auftrag => ({
  id: 1, typeId: 1, statusId: 5.5, plentyId: 14616, referrerId: 1, properties: [],
  dates: [[3, o.bezahlt], [8, o.versandBis], [5, o.raus]].filter((d) => d[1]).map(([typeId, date]) => ({ typeId, date })),
  ...o,
});

describe('Werktage in NRW', () => {
  it('kennt feste und bewegliche Feiertage', () => {
    expect(feiertageNRW(2026)).toEqual([
      '2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-05-14', '2026-05-25', '2026-06-04',
      '2026-10-03', '2026-11-01', '2026-12-25', '2026-12-26',
    ]);
    expect(feiertageNRW(2027)).toContain('2027-03-26');
  });
  it('überspringt Wochenende, Feiertage, Jahreswechsel und eigene freie Tage', () => {
    expect(plusWerktage('2026-12-24', 1)).toBe('2026-12-28');
    expect(plusWerktage('2026-12-31', 1)).toBe('2027-01-04');
    expect(plusWerktage('2026-12-28', 1, ['2026-12-29'])).toBe('2026-12-30');
    expect(istWerktag('2026-12-24')).toBe(true);
  });
});

describe('Deadline', () => {
  it('ist Zahlungseingang plus 1 Werktag', () => {
    expect(deadline(auftrag({ bezahlt: '2026-12-29T12:00:00+01:00' }), konfig)).toBe('2026-12-30');
    expect(deadline(auftrag({ bezahlt: '2026-12-18T12:00:00+01:00' }), konfig)).toBe('2026-12-21');
    expect(deadline(auftrag({ bezahlt: '2026-12-19T12:00:00+01:00' }), konfig)).toBe('2026-12-21');
  });
  it('nimmt den deutschen Kalendertag der Zahlung', () => {
    expect(deadline(auftrag({ bezahlt: '2026-12-28T23:30:00Z' }), konfig)).toBe('2026-12-30');
  });
  it('folgt der Konfiguration', () => {
    const k = { ...konfig, deadline: { ...konfig.deadline, werktageNachZahlung: 3 } };
    expect(deadline(auftrag({ bezahlt: '2026-12-29T12:00:00+01:00' }), k)).toBe('2027-01-04');
  });
  it('nimmt beim Marktplatz dessen Versanddatum, sonst nicht', () => {
    const d = { bezahlt: '2026-12-29T12:00:00+01:00', versandBis: '2027-01-05T00:00:00+01:00' };
    expect(deadline(auftrag({ ...d, referrerId: 2.06 }), konfig)).toBe('2027-01-05');
    expect(deadline(auftrag({ ...d, referrerId: 1 }), konfig)).toBe('2026-12-30');
    expect(deadline(auftrag({ bezahlt: d.bezahlt, referrerId: 4.01 }), konfig)).toBe('2026-12-30');
  });
  it('gibt es für Speditionen und Abholungen (5.6) nicht, auch nicht mit Versanddatum', () => {
    const d = { statusId: 5.6, bezahlt: '2026-12-01T12:00:00+01:00' };
    expect(deadline(auftrag(d), konfig)).toBeNull();
    expect(deadline(auftrag({ ...d, versandBis: '2026-12-10T12:00:00+01:00', referrerId: 2.06 }), konfig)).toBeNull();
  });
  it('gibt es ohne Zahlung nicht', () => expect(deadline(auftrag(), konfig)).toBeNull());
});

describe('Tempokurve', () => {
  const a = (tag: string, ...min: number[]): Ausgang[] => min.map((minute) => ({ tag, minute, deadline: null }));
  const dienstage = ['2026-12-22', '2026-12-15', '2026-12-08', '2026-12-01'];
  it('vergleicht mit den letzten 4 gleichen Wochentagen und lässt Feiertage aus', () => {
    expect(vergleichstage('2026-12-29', 4, [])).toEqual(dienstage);
    expect(vergleichstage('2027-01-08', 4, [])).toEqual(['2026-12-18', '2026-12-11', '2026-12-04', '2026-11-27']);
  });
  it('summiert auf, zeichnet heute nur bis jetzt und mittelt die Vergleichstage', () => {
    const alle = [...a('2026-12-29', 460, 500, 505, 700), ...dienstage.flatMap((t) => a(t, 480, 900))];
    const t = tempo(alle, '2026-12-29', 600, konfig);
    expect(t.heute[0]).toEqual({ minute: 450, wert: 0 });
    expect(t.heute.at(-1)).toEqual({ minute: 600, wert: 3 });
    expect(t.ueblich.at(-1)).toEqual({ minute: 960, wert: 2 });
    expect(t.ueblichJetzt).toBe(1);
    expect(t.unterschied).toBe(2);
  });
  it('zählt Vergleichstage ohne Versand als null, unbekannte Tage gar nicht', () => {
    expect(tempo(a('2026-12-01', 460, 461, 462, 463), '2026-12-29', 600, konfig).ueblichJetzt).toBe(1);
    expect(tempo(a('2026-12-22', 460, 461), '2026-12-29', 600, konfig).ueblichJetzt).toBe(2);
    expect(tempo([], '2026-12-29', 600, konfig).unterschied).toBeNull();
  });
  it('rundet so, dass Satz und Kachel zusammenpassen', () => {
    const alle = [...a('2026-12-29', 460, 470, 480), ...a('2026-12-15', 460, 461, 462, 463, 464), ...a('2026-12-22', 460, 461, 462, 463)];
    const t = tempo(alle, '2026-12-29', 600, konfig);
    expect(t.ueblichJetzt).toBe(4.5);
    expect(t.unterschied).toBe(3 - Math.round(4.5));
  });
  it('schreibt den Satz richtig', () => {
    expect(tempoSatz(2)).toBe('2 Pakete schneller als üblich');
    expect(tempoSatz(-3)).toBe('3 Pakete langsamer als üblich');
    expect(tempoSatz(-1)).toBe('1 Paket langsamer als üblich');
    expect(tempoSatz(0)).toBe('So schnell wie üblich');
  });
});

it('verschickt heißt ab Status 7 mit Warenausgang, nur eigene Mandanten', () => {
  const raus = '2026-12-29T10:15:00+01:00';
  const l = [auftrag({ statusId: 7, raus }), auftrag({ statusId: 6, raus }), auftrag({ statusId: 7 }), auftrag({ statusId: 7, raus, plentyId: 1 })];
  expect(ausgaenge(l, konfig)).toEqual([{ tag: '2026-12-29', minute: 615, deadline: null }]);
});

it('lässt alte Aufträge weg, nach Zahlung und sonst nach Anlage', () => {
  const alt = (a: Auftrag) => istAlt(a, '2026-11-29', konfig.zeitzone);
  expect(alt(auftrag({ bezahlt: '2026-11-28T12:00:00+01:00' }))).toBe(true);
  expect(alt(auftrag({ bezahlt: '2026-11-29T00:00:00+01:00' }))).toBe(false);
  expect(alt(auftrag({ dates: [{ typeId: 2, date: '2026-06-01T08:00:00+02:00' }] }))).toBe(true);
  expect(alt(auftrag({ dates: [{ typeId: 2, date: '2026-06-01T08:00:00+02:00' }, { typeId: 3, date: '2026-12-20T08:00:00+01:00' }] }))).toBe(false);
  expect(alt(auftrag())).toBe(false);
});

it('berechnet den ganzen Bildschirm', () => {
  const b = (id: number, statusId: number, tag: string) => auftrag({ id, statusId, bezahlt: `${tag}T12:00:00+01:00` });
  const offen = [b(1, 5.5, '2026-12-28'), b(2, 5.6, '2026-12-21'), b(3, 5.8, '2026-12-01'), b(4, 6, '2026-12-29'), auftrag({ id: 5, statusId: 5.6 }), b(6, 5.9, '2026-12-01'), b(7, 5.5, '2026-07-30')];
  const raus: Ausgang[] = [
    { tag: '2026-12-29', minute: 500, deadline: '2026-12-29' }, { tag: '2026-12-29', minute: 510, deadline: '2026-12-30' },
    { tag: '2026-12-28', minute: 900, deadline: null }, { tag: '2026-12-22', minute: 500, deadline: null }, { tag: '2026-12-22', minute: 900, deadline: null },
  ];
  const r = berechne(offen, raus, new Date('2026-12-29T12:00:00+01:00'), konfig);
  expect(r.offen).toEqual({ gesamt: 5, pakete: 1, speditionen: 2, nichtGefunden: 1, imVersand: 1 });
  expect(r.verschicktHeute).toBe(2);
  expect(r.deadlineHeute).toEqual({ gesamt: 2, verschickt: 1 });
  expect(r.ueberfaellig).toEqual({ anzahl: 1, aeltesterTage: 27 }); // nur Auftrag 3, die Spedition (2) hat keine Frist
  expect(r.woche).toEqual({ diese: 3, vorige: 1 });
});
