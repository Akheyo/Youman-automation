/** Die Regeln als reine Funktionen: Auftrag und Umfeld hinein, Ergebnis heraus. Kein Netz, keine Uhr. */
import type { Auftrag } from './auftrag';
import type { Konfig, Regel } from './konfig';
import { dauerText, vergangen } from './zeit';

/** Noch nicht geladen. Der nächste Abruf holt es nach. */
export const LAEDT = 'laedt';
/** Plenty liefert die Angabe nicht. */
export const FEHLT = 'fehlt';
export type Nachgeladen<T> = T | typeof LAEDT | typeof FEHLT;

export interface Lagerbestand {
  lager: number;
  physisch: number;
}

export interface Umfeld {
  jetzt: number;
  /** Seit wann steht der Auftrag in seinem Status? */
  seit(a: Auftrag): Nachgeladen<number>;
  bestand(variante: number): Nachgeladen<Lagerbestand[]>;
  /** null, wenn der Name der Herkunft unbekannt ist. */
  istMarktplatz(a: Auftrag): boolean | null;
}

export type Ergebnis = { art: 'ok' } | { art: 'treffer'; satz: string } | { art: typeof LAEDT } | { art: typeof FEHLT; grund: string };

const OK: Ergebnis = { art: 'ok' };
const fehlt = (grund: string): Ergebnis => ({ art: FEHLT, grund });

export const geld = (n: number, w = 'EUR') => n.toLocaleString('de-DE', { style: 'currency', currency: w });

export function betrifft(r: Regel, a: Auftrag): boolean {
  if (!r.aktiv || a.typ !== (r.auftragstyp ?? 1)) return false;
  if (Array.isArray(r.status)) return r.status.includes(a.status);
  return a.status >= r.status.ab && (r.status.unter === undefined || a.status < r.status.unter);
}

export function pruefe(r: Regel, a: Auftrag, u: Umfeld, k: Pick<Konfig, 'arbeitszeit'>): Ergebnis {
  if (!betrifft(r, a)) return OK;
  const werte: Record<string, string> = { status: a.status.toLocaleString('en-US') };
  const bezahlt = a.zahlung === 'voll' || a.zahlung === 'ueber';

  if (r.bedingung && r.bedingung !== 'marktplatz-versandfrist') {
    if (a.zahlung === null) return fehlt('Zahlungsstatus fehlt');
    if (r.bedingung === 'nicht-voll-bezahlt' ? bezahlt : !bezahlt) return OK;
  }

  if (r.bedingung === 'bezahlt-ohne-bestand') {
    if (!a.positionen) return fehlt('Positionen fehlen');
    // Dieselbe Variante kann in mehreren Positionen stehen, der Bedarf zählt zusammen.
    const bedarf = new Map<string, { variante: number; lager: number | null; name: string; menge: number }>();
    for (const p of a.positionen) {
      const s = `${p.variante}/${p.lager}`;
      const b = bedarf.get(s);
      if (b) b.menge += p.menge;
      else bedarf.set(s, { ...p });
    }
    const ohne: string[] = [];
    let laedt = false;
    let unbekannt = false;
    for (const b of bedarf.values()) {
      const bestand = u.bestand(b.variante);
      if (bestand === LAEDT) laedt = true;
      else if (bestand === FEHLT) unbekannt = true;
      else {
        const da = bestand.filter((x) => b.lager === null || x.lager === b.lager).reduce((s, x) => s + x.physisch, 0);
        if (da < b.menge) ohne.push(b.name);
      }
    }
    if (!ohne.length) return laedt ? { art: LAEDT } : unbekannt ? fehlt('Bestand nicht lesbar') : OK;
    werte.positionen = ohne.length > 2 ? `${ohne.slice(0, 2).join(', ')} und ${ohne.length - 2} weitere` : ohne.join(', ');
  }

  if (r.bedingung === 'bezahlt-ohne-versandprofil-oder-gewicht') {
    const f = [a.versandprofil === false && 'Versandprofil', a.gewicht === false && 'Gewicht'].filter(Boolean);
    if (!f.length) {
      const u2 = [a.versandprofil === null && 'Versandprofil', a.gewicht === null && 'Gewicht'].filter(Boolean);
      return u2.length ? fehlt(`${u2.join(' und ')} wird nicht geliefert`) : OK;
    }
    werte.fehlend = f.join(' und ');
  }

  if (r.bedingung === 'marktplatz-versandfrist') {
    const m = u.istMarktplatz(a);
    if (m === null) return fehlt('Herkunft unbekannt');
    if (!m) return OK;
    if (a.versandfrist === null) return fehlt('Versandfrist wird nicht geliefert');
    const rest = (a.versandfrist - u.jetzt) / 3_600_000;
    if (rest >= (r.wenigerAlsStundenBisFrist ?? 24)) return OK;
    werte.frist = rest <= 0 ? `seit ${dauerText(-rest, 'stunden')} abgelaufen` : `läuft in ${dauerText(rest, 'stunden')} ab`;
  }

  if (r.laengerAls) {
    const { wert, einheit } = r.laengerAls;
    // Wer jünger ist als die Schwelle, kann nicht länger im Status stehen: spart den Blick in die Historie.
    if (a.angelegt !== null && vergangen(a.angelegt, u.jetzt, einheit, k.arbeitszeit) <= wert) return OK;
    const seit = u.seit(a);
    if (seit === LAEDT) return { art: LAEDT };
    if (seit === FEHLT) return fehlt('Statuswechsel nicht in der Historie');
    const d = vergangen(seit, u.jetzt, einheit, k.arbeitszeit);
    if (d <= wert) return OK;
    werte.dauer = dauerText(d, einheit);
  }

  if (a.betrag !== null && a.bezahltBetrag !== null) {
    werte.offen = geld(Math.max(0, a.betrag - a.bezahltBetrag), a.waehrung);
    werte.differenz = geld(Math.max(0, a.bezahltBetrag - a.betrag), a.waehrung);
  }
  return { art: 'treffer', satz: r.satz.replace(/\{(\w+)\}/g, (_, n) => werte[n] ?? 'unbekannt') };
}

/**
 * Beginn des aktuellen Status aus der Historie. Mehrere Einträge desselben
 * Status hintereinander zählen als einer, sonst setzt jedes erneute Speichern die Uhr zurück.
 */
export function statusSeit(historie: Array<{ statusId: unknown; createdAt: unknown; id?: unknown }>, status: number): number | null {
  const h = historie
    .map((e) => ({ s: Number(e.statusId), t: Date.parse(String(e.createdAt)), id: Number(e.id ?? 0) }))
    .filter((e) => !Number.isNaN(e.t))
    .sort((x, y) => y.t - x.t || y.id - x.id);
  if (h[0]?.s !== status) return null;
  let seit = h[0].t;
  for (const e of h) {
    if (e.s !== status) break;
    seit = e.t;
  }
  return seit;
}
