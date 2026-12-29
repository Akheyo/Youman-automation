import type { Auftrag } from '../plenty/auftraege';

/** Datumstypen am Auftrag laut Plenty. "abgeschlossen" trägt am echten System den Zeitpunkt des Warenausgangs. */
export const DATUM = { bezahlt: 3, warenausgang: 5, versandBis: 8 } as const;

export const EIGENSCHAFT = { versandprofil: 2 } as const;

export function datum(a: Auftrag, typ: number): string | null {
  const e = Array.isArray(a.dates) ? (a.dates as any[]).find((d) => Number(d.typeId) === typ) : null;
  return typeof e?.date === 'string' && !Number.isNaN(Date.parse(e.date)) ? e.date : null;
}

export function eigenschaft(a: Auftrag, typ: number): string | null {
  const e = Array.isArray(a.properties) ? (a.properties as any[]).find((p) => Number(p.typeId) === typ) : null;
  return e?.value == null || e.value === '' ? null : String(e.value);
}

/** Kalendertag JJJJ-MM-TT in der angegebenen Zeitzone. */
export function tag(zeit: string | number | Date, zeitzone: string): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zeitzone, dateStyle: 'short' }).format(new Date(zeit));
}

/** Tagesbeginn in der Zeitzone als W3C-Zeit, wie Plenty sie in Filtern erwartet. */
export function tagesbeginn(tagText: string, zeitzone: string): string {
  // Mitternacht liegt immer vor der Zeitumstellung um 2 Uhr, 0 Uhr UTC dagegen nur knapp davor: am Vorabend messen.
  const teil = new Intl.DateTimeFormat('en-US', { timeZone: zeitzone, timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${tagText}T00:00:00Z`).getTime() - 2 * 3_600_000)
    .find((p) => p.type === 'timeZoneName')!.value;
  return `${tagText}T00:00:00${teil === 'GMT' ? '+00:00' : teil.slice(3)}`;
}

/** Minuten seit Mitternacht in der Zeitzone. */
export function minuten(zeit: string | number | Date, zeitzone: string): number {
  const [h, m] = new Intl.DateTimeFormat('de-DE', { timeZone: zeitzone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(zeit))
    .split(':')
    .map(Number);
  return h * 60 + m;
}
