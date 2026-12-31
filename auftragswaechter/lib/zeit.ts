import type { Einheit, Konfig } from './konfig';

const TAG = 86_400_000;
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/** Ostersonntag als UTC-Mitternacht (Gaußsche Osterformel nach Meeus/Jones/Butcher). */
export function ostersonntag(jahr: number): number {
  const a = jahr % 19;
  const b = Math.floor(jahr / 100);
  const c = jahr % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(jahr, Math.floor(n / 31) - 1, (n % 31) + 1);
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Gesetzliche Feiertage in Nordrhein-Westfalen als "JJJJ-MM-TT". */
export function feiertageNRW(jahr: number): Set<string> {
  const o = ostersonntag(jahr);
  return new Set([
    ...['01-01', '05-01', '10-03', '11-01', '12-25', '12-26'].map((t) => `${jahr}-${t}`),
    // Karfreitag, Ostermontag, Christi Himmelfahrt, Pfingstmontag, Fronleichnam
    ...[-2, 1, 39, 50, 60].map((t) => iso(o + t * TAG)),
  ]);
}

/** Uhrzeit an der Wand in der angegebenen Zeitzone, als UTC-Zahl zum Rechnen in ganzen Tagen. */
function wanduhr(ms: number, zone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(ms).map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** Vergangene Werktage als Kommazahl. Freitag 16 Uhr bis Montag 16 Uhr ist genau 1. */
export function werktageZwischen(von: number, bis: number, az: Konfig['arbeitszeit']): number {
  const a = wanduhr(von, az.zeitzone);
  const b = wanduhr(bis, az.zeitzone);
  let summe = 0;
  for (let tag = Math.floor(a / TAG) * TAG; tag < b; tag += TAG) {
    const d = new Date(tag);
    if (!az.werktage.includes(WOCHENTAGE[d.getUTCDay()])) continue;
    if (feiertageNRW(d.getUTCFullYear()).has(iso(tag)) || az.zusaetzlichFrei.includes(iso(tag))) continue;
    summe += Math.min(b, tag + TAG) - Math.max(a, tag);
  }
  return summe / TAG;
}

export function vergangen(von: number, bis: number, einheit: Einheit, az: Konfig['arbeitszeit']): number {
  switch (einheit) {
    case 'minuten': return (bis - von) / 60_000;
    case 'stunden': return (bis - von) / 3_600_000;
    case 'tage': return (bis - von) / TAG;
    case 'werktage': return werktageZwischen(von, bis, az);
  }
}

const NAMEN: Record<Einheit, [string, string]> = {
  minuten: ['Minute', 'Minuten'],
  stunden: ['Stunde', 'Stunden'],
  tage: ['Tag', 'Tagen'],
  werktage: ['Werktag', 'Werktagen'],
};

/** Dauer für "seit ...", große Werte in der nächstgrößeren Einheit. */
export function dauerText(wert: number, einheit: Einheit): string {
  if (einheit === 'minuten' && wert >= 120) return dauerText(wert / 60, 'stunden');
  if (einheit === 'stunden' && wert >= 48) return dauerText(wert / 24, 'tage');
  const n = Math.max(0, Math.floor(wert));
  return `${n} ${NAMEN[einheit][n === 1 ? 0 : 1]}`;
}
