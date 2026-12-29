import type { AbrufKonfig } from './konfig';
import { ladeAuftraege, suchParameter, type Auftrag, type Seite } from './plenty/auftraege';
import type { PlentyClient } from './plenty/client';

export interface Zeile {
  status: number;
  name: string;
  proMandant: Record<number, number>;
  gesamt: number;
}

export interface Pruefung {
  frage: string;
  ergebnis: string;
  stand: 'ok' | 'achtung' | 'fehler';
}

export interface Rohzahlen {
  auftraege: Zeile[];
  angebote: Zeile[];
  andereMandanten: Record<number, number>;
  pruefungen: Pruefung[];
  anfragen: number;
  dauerMs: number;
}

/** Zählt je Status und Mandant. Fremde Mandanten bleiben draußen, werden aber ausgewiesen. */
export function zaehle(
  auftraege: Auftrag[],
  mandanten: number[],
  namen: Map<number, string>,
): { zeilen: Zeile[]; andere: Record<number, number> } {
  const zeilen = new Map<number, Zeile>();
  const andere: Record<number, number> = {};
  for (const a of auftraege) {
    if (!mandanten.includes(a.plentyId)) {
      andere[a.plentyId] = (andere[a.plentyId] ?? 0) + 1;
      continue;
    }
    let z = zeilen.get(a.statusId);
    if (!z) {
      z = { status: a.statusId, name: namen.get(a.statusId) ?? a.statusName ?? '', proMandant: {}, gesamt: 0 };
      zeilen.set(a.statusId, z);
    }
    z.proMandant[a.plentyId] = (z.proMandant[a.plentyId] ?? 0) + 1;
    z.gesamt++;
  }
  return { zeilen: [...zeilen.values()].sort((x, y) => x.status - y.status), andere };
}

interface TypWert {
  typeId: number;
  value?: unknown;
  date?: unknown;
}

/** Wie viele Aufträge haben in `feld` einen gefüllten Eintrag dieses Typs? null = Feld kam gar nicht mit. */
export function abdeckung(auftraege: Auftrag[], feld: string, typ: number): number | null {
  const mit = auftraege.filter((a) => Array.isArray(a[feld]));
  if (mit.length === 0) return null;
  return mit.filter((a) =>
    (a[feld] as TypWert[]).some((e) => {
      const w = e.value ?? e.date;
      return Number(e.typeId) === typ && w != null && w !== '' && w !== '0' && w !== 0;
    }),
  ).length;
}

export function statusNamen(entries: unknown[]): Map<number, string> {
  const m = new Map<number, string>();
  for (const e of entries as Array<Record<string, any>>) {
    const n = e?.names;
    const de = Array.isArray(n) ? n.find((x) => x?.lang === 'de')?.name : typeof n === 'string' ? n : n?.de;
    const name = de ?? e?.name;
    if (typeof name === 'string') m.set(Number(e.statusId), name);
  }
  return m;
}

const text = (e: unknown) => (e instanceof Error ? e.message : 'Unbekannter Fehler');

export async function ermittleRohzahlen(client: PlentyClient, k: AbrufKonfig): Promise<Rohzahlen> {
  const start = Date.now();
  const pruefungen: Pruefung[] = [];
  /** Eine fehlgeschlagene Nebenprüfung darf die Zahlen nicht verhindern, muss aber sichtbar sein. */
  async function pruefe(frage: string, f: () => Promise<Omit<Pruefung, 'frage'>>) {
    try {
      pruefungen.push({ frage, ...(await f()) });
    } catch (e) {
      pruefungen.push({ frage, stand: 'fehler', ergebnis: text(e) });
    }
  }

  // Hauptabfrage: Fehler hier brechen alles ab. Unvollständige Zahlen wären schlimmer als keine.
  const alle: Auftrag[] = [];
  for (const typ of k.auftragstypen) {
    for (const b of k.statusBereiche) {
      const wo = `Typ ${typ}, Status ${b.von === b.bis ? b.von : `${b.von} bis ${b.bis}`}`;
      const r = await ladeAuftraege(client, typ, b, k.seitenGroesse);
      alle.push(...r.auftraege);
      const passt = r.auftraege.length === r.gemeldet && r.unpassend === 0;
      pruefungen.push({
        frage: `Vollständig geladen (${wo})?`,
        stand: passt ? 'ok' : 'achtung',
        ergebnis:
          `${r.auftraege.length} geladen, ${r.gemeldet} von Plenty gemeldet` +
          (r.unpassend ? `. ${r.unpassend} passten nicht zum Filter, Plenty hat ihn offenbar ignoriert` : ''),
      });
      if (r.seitenGroesse !== k.seitenGroesse) {
        pruefungen.push({
          frage: `Seitengröße (${wo})`,
          stand: 'achtung',
          ergebnis: `${k.seitenGroesse} angefragt, Plenty liefert ${r.seitenGroesse}`,
        });
      }
      await pruefe(`Alter Abfrageweg /rest/orders gleich viele (${wo})?`, async () => {
        const alt = await client.get<Seite<Auftrag>>('/rest/orders', {
          orderType: typ,
          statusFrom: b.von,
          statusTo: b.bis,
          itemsPerPage: 1,
        });
        const gleich = Number(alt.totalsCount) === r.gemeldet;
        return { stand: gleich ? 'ok' : 'achtung', ergebnis: `alt ${alt.totalsCount}, neu ${r.gemeldet}` };
      });
    }
  }

  let namen = new Map<number, string>();
  await pruefe('Statusnamen lesbar?', async () => {
    const s = await client.get<Seite<unknown>>('/rest/orders/statuses', {
      statusIdFrom: 3,
      statusIdTo: 7.1,
      itemsPerPage: 250,
    });
    const liste = Array.isArray(s) ? s : (s?.entries ?? []);
    namen = statusNamen(liste);
    return { stand: namen.size ? 'ok' : 'achtung', ergebnis: `${namen.size} Namen gelesen` };
  });

  await pruefe('Wie viele Aufträge liegen in Status 7 (werden nicht geladen)?', async () => {
    const s = await client.get<Seite<Auftrag>>('/rest/orders/search', {
      ...suchParameter(1, { von: 7, bis: 7 }),
      itemsPerPage: 1,
    });
    return { stand: 'ok', ergebnis: `${s.totalsCount}` };
  });

  const verkauf = alle.filter((a) => a.typeId === 1 && k.mandanten.includes(a.plentyId));

  if (verkauf.length > 0) {
    // Bezahlte Aufträge ab Status 5: Dort müssen Versandprofil, Gewicht und Frist gebraucht werden.
    let probe: Auftrag[] = [];
    await pruefe('Welche Zusatzfelder liefert Plenty mit?', async () => {
      const s = await client.get<Seite<Auftrag>>('/rest/orders/search', {
        ...suchParameter(1, { von: 5, bis: 6.99 }),
        sortOrder: 'desc',
        itemsPerPage: 50,
        lazyLoaded: false,
      });
      probe = s.entries;
      const felder = [...new Set(probe.flatMap((a) => Object.keys(a).filter((f) => Array.isArray(a[f]))))].sort();
      return {
        stand: felder.length ? 'ok' : 'achtung',
        ergebnis: felder.length ? felder.join(', ') : `keine (Stichprobe ${probe.length} Aufträge)`,
      };
    });
    const felder: Array<[string, string, number]> = [
      ['Versandprofil am Auftrag', 'properties', 2],
      ['Gewicht am Auftrag', 'properties', 11],
      ['Zahlungsstatus am Auftrag', 'properties', 4],
      ['Versandfrist (Datumstyp 8)', 'dates', 8],
      ['Beträge am Auftrag', 'amounts', 0],
    ];
    if (probe.length) {
      for (const [frage, feld, typ] of felder) {
        const n =
          feld === 'amounts' ? probe.filter((a) => Array.isArray(a.amounts) && a.amounts.length > 0).length : abdeckung(probe, feld, typ);
        pruefungen.push({
          frage: `${frage} gefüllt?`,
          stand: n === probe.length ? 'ok' : 'achtung',
          ergebnis: n === null ? `Feld "${feld}" wird nicht mitgeliefert` : `${n} von ${probe.length} in der Stichprobe`,
        });
      }
    }
    await pruefe('Statushistorie passt zum aktuellen Status?', async () => {
      const a = verkauf[verkauf.length - 1];
      const h = await client.get<Array<{ statusId: number; createdAt: string }> | Seite<any>>(
        `/rest/orders/${a.id}/status-history`,
      );
      const liste = Array.isArray(h) ? h : (h?.entries ?? []);
      const letzter = [...liste].sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt))[0];
      if (!letzter) return { stand: 'achtung', ergebnis: `Auftrag ${a.id}: keine Einträge` };
      return {
        stand: Number(letzter.statusId) === a.statusId ? 'ok' : 'achtung',
        ergebnis: `Auftrag ${a.id}: aktuell ${a.statusId}, letzter Eintrag ${letzter.statusId}`,
      };
    });
  }

  await pruefe('Bestände lesbar?', async () => {
    await client.get('/rest/stockmanagement/stock', { itemsPerPage: 1 });
    return { stand: 'ok', ergebnis: 'ja' };
  });

  const a = zaehle(alle.filter((x) => x.typeId === 1), k.mandanten, namen);
  const g = zaehle(alle.filter((x) => x.typeId === 7), k.mandanten, namen);
  const andereMandanten = { ...a.andere };
  for (const [m, n] of Object.entries(g.andere)) andereMandanten[Number(m)] = (andereMandanten[Number(m)] ?? 0) + n;

  return {
    auftraege: a.zeilen,
    angebote: g.zeilen,
    andereMandanten,
    pruefungen,
    anfragen: client.anfragen(),
    dauerMs: Date.now() - start,
  };
}
