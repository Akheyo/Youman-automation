import type { Auftrag } from '../plenty/auftraege';

/** Datumstypen am Auftrag laut OpenAPI-Beschreibung von Plenty. */
export const DATUMSTYPEN: Record<number, string> = {
  1: 'Gelöscht am',
  2: 'Erstellt am',
  3: 'Bezahlt am',
  4: 'Letzte Änderung',
  5: 'Abgeschlossen am',
  6: 'Retourendatum',
  7: 'Zahlungsziel',
  8: 'Voraussichtliches Versanddatum',
  9: 'Startdatum',
  10: 'Enddatum',
  11: 'Voraussichtliches Lieferdatum',
  12: 'Übertragung an den Marktplatz',
  16: 'Kaufdatum',
  17: 'Fertigstellung',
};

export const EIGENSCHAFT = { versandprofil: 2, zahlungsstatus: 4 } as const;

export function datum(a: Auftrag, typ: number): string | null {
  const e = Array.isArray(a.dates) ? (a.dates as any[]).find((d) => Number(d.typeId) === typ) : null;
  return typeof e?.date === 'string' && !Number.isNaN(Date.parse(e.date)) ? e.date : null;
}

export function datumstypen(a: Auftrag): number[] {
  const typen = Array.isArray(a.dates) ? (a.dates as any[]).map((d) => Number(d.typeId)) : [];
  return [...new Set(typen)].filter((t) => datum(a, t));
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
