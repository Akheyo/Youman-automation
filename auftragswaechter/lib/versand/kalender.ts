/** Rechnet mit Kalendertagen als JJJJ-MM-TT, unabhängig von Uhrzeit und Zeitumstellung. */

export function plusTage(tag: string, n: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(bis) - Date.parse(von)) / 86_400_000);

/** 0 = Sonntag */
export const wochentag = (tag: string) => new Date(`${tag}T12:00:00Z`).getUTCDay();

function ostersonntag(jahr: number): string {
  const a = jahr % 19;
  const b = Math.floor(jahr / 100);
  const c = jahr % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${jahr}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

/** Gesetzliche Feiertage in Nordrhein-Westfalen. */
export function feiertageNRW(jahr: number): string[] {
  const o = ostersonntag(jahr);
  return [
    `${jahr}-01-01`,
    plusTage(o, -2), // Karfreitag
    plusTage(o, 1), // Ostermontag
    `${jahr}-05-01`,
    plusTage(o, 39), // Christi Himmelfahrt
    plusTage(o, 50), // Pfingstmontag
    plusTage(o, 60), // Fronleichnam
    `${jahr}-10-03`,
    `${jahr}-11-01`,
    `${jahr}-12-25`,
    `${jahr}-12-26`,
  ];
}

export function istWerktag(tag: string, zusaetzlichFrei: string[] = []): boolean {
  const w = wochentag(tag);
  return w !== 0 && w !== 6 && !zusaetzlichFrei.includes(tag) && !feiertageNRW(Number(tag.slice(0, 4))).includes(tag);
}

export function plusWerktage(tag: string, n: number, zusaetzlichFrei: string[] = []): string {
  let t = tag;
  for (let rest = n; rest > 0; ) {
    t = plusTage(t, 1);
    if (istWerktag(t, zusaetzlichFrei)) rest--;
  }
  return t;
}
