import { normalisiere, type Auftrag } from './auftrag';
import { statusMitRegel, type Konfig, type Stufe } from './konfig';
import { ladeVollstaendig, type Seite } from './plenty/auftraege';
import { PlentyFehler, type PlentyClient } from './plenty/client';
import { FEHLT, LAEDT, pruefe, statusSeit, type Lagerbestand, type Nachgeladen, type Umfeld } from './regeln';
import { statusNamen } from './rohzahlen';

export interface Befund {
  regel: string;
  stufe: Stufe;
  zustaendig: string;
  satz: string;
}

export interface Auffaellig {
  id: number;
  status: number;
  statusName: string;
  kunde: string;
  betrag: number | null;
  waehrung: string;
  mandant: number;
  herkunft: string;
  seit: number | null;
  link: string;
  befunde: Befund[];
}

export interface Stand {
  stand: number;
  gesamt: number;
  inOrdnung: number;
  /** Aufträge, deren Prüfung noch auf nachgeladene Angaben wartet. */
  laedt: number;
  auffaellig: Auffaellig[];
  status: Array<{ status: number; name: string; anzahl: number; ohneRegel: boolean }>;
  unpruefbar: Array<{ regel: string; grund: string; anzahl: number }>;
  hinweise: string[];
}

/** Merkt sich Ergebnisse. `lade` läuft nur, wenn nichts Gültiges da ist. */
export interface Speicher {
  hole<T>(schluessel: string, sekunden: number, lade: () => Promise<T>): Promise<T>;
}

class KontingentLeer extends Error {}

/** Führt höchstens `gleichzeitig` Aufgaben parallel aus. */
async function parallel<T>(liste: T[], gleichzeitig: number, f: (x: T) => Promise<void>) {
  const rest = [...liste];
  await Promise.all(
    Array.from({ length: gleichzeitig }, async () => {
      for (let x = rest.shift(); x !== undefined; x = rest.shift()) await f(x);
    }),
  );
}

let bewaehrterWeg = 0;

export async function ermittleStand(client: PlentyClient, k: Konfig, speicher: Speicher, jetzt = Date.now()): Promise<Stand> {
  const hinweise: string[] = [];
  const { auftraege: roh, fehlend, weg } = await ladeVollstaendig(
    client, k.abruf.auftragstypen, k.abruf.statusBereiche, k.abruf.seitenGroesse, bewaehrterWeg,
  );
  bewaehrterWeg = weg;
  if (fehlend > 0) hinweise.push(`${fehlend} Aufträge haben sich während der Abfrage bewegt und fehlen in diesem Stand.`);
  const auftraege = roh.map(normalisiere).filter((a) => k.abruf.mandanten.includes(a.mandant));

  async function stammdaten(was: string, pfad: string, lies: (l: any[]) => Array<[number, string]>, parameter = {}) {
    try {
      return new Map(
        await speicher.hole(`stamm:${pfad}`, 3600, async () => {
          const s = await client.get<Seite<unknown> | unknown[]>(pfad, parameter);
          return lies(Array.isArray(s) ? s : (s?.entries ?? []));
        }),
      );
    } catch (e) {
      hinweise.push(`${was} nicht lesbar: ${e instanceof PlentyFehler ? e.message : 'unerwarteter Fehler'}`);
      return new Map<number, string>();
    }
  }
  const [namen, herkunft] = await Promise.all([
    stammdaten('Statusnamen', '/rest/orders/statuses', (l) => [...statusNamen(l)], { statusIdFrom: 3, statusIdTo: 7.1, itemsPerPage: 250 }),
    stammdaten('Auftragsherkunft', '/rest/orders/referrers', (l) => l.map((h) => [Number(h.id), String(h.backendName || h.name || '')])),
  ]);
  const herkunftName = (a: Auftrag) =>
    a.herkunft === null ? '' : (herkunft.get(a.herkunft) || herkunft.get(Math.floor(a.herkunft)) || '');

  // Die Regeln melden über das Umfeld, was ihnen fehlt. Das wird nachgeladen, danach wird ausgewertet.
  const seit = new Map<number, Nachgeladen<number>>();
  const bestand = new Map<number, Nachgeladen<Lagerbestand[]>>();
  const brauchtSeit = new Map<number, Auftrag>();
  const brauchtBestand = new Set<number>();
  const umfeld: Umfeld = {
    jetzt,
    seit: (a) => (brauchtSeit.set(a.id, a), seit.get(a.id) ?? LAEDT),
    bestand: (v) => (brauchtBestand.add(v), bestand.get(v) ?? LAEDT),
    istMarktplatz: (a) => {
      const n = herkunftName(a).toLowerCase();
      return n ? k.marktplaetze.some((m) => n.includes(m)) : null;
    },
  };
  const pruefeAlle = (a: Auftrag) => k.regeln.map((r) => ({ r, e: pruefe(r, a, umfeld, k) }));

  /** Merkt vor, was fehlt. Treffer brauchen "seit wann" auch dann, wenn die Regel selbst keine Dauer prüft. */
  const merkeBedarf = () => {
    for (const a of auftraege) if (pruefeAlle(a).some((x) => x.e.art === 'treffer')) umfeld.seit(a);
  };
  merkeBedarf();

  const start = Date.now();
  const gemeldet = new Set<string>();
  function nachlader<T>(kontingent: number) {
    let rest = kontingent;
    return async (ziel: Map<number, Nachgeladen<T>>, nr: number, was: string, schluessel: string, s: number, f: () => Promise<T | null>) => {
      try {
        const w = await speicher.hole(schluessel, s, async () => {
          // Nur echte Anfragen zählen. Das Limit gilt für alle Programme mit demselben Plenty-Benutzer.
          if (rest-- <= 0 || Date.now() - start > 25_000) throw new KontingentLeer();
          return f();
        });
        ziel.set(nr, w ?? FEHLT);
      } catch (e) {
        if (e instanceof KontingentLeer) return;
        const text = e instanceof PlentyFehler ? e.message.replace(/\/\d+(?=\/)/, '/…') : 'unerwarteter Fehler';
        if (e instanceof PlentyFehler && e.status === 403) ziel.set(nr, FEHLT);
        if (!gemeldet.has(text)) hinweise.push(`${was}: ${text}`);
        gemeldet.add(text);
        rest = Math.min(rest, 5); // Bei Fehlern nicht mit Dutzenden weiteren Anfragen nachsetzen.
      }
    };
  }
  const ladeSeit = nachlader<number>(k.abruf.maxHistorieProAbruf);
  const ladeBestand = nachlader<Lagerbestand[]>(k.abruf.maxBestaendeProAbruf);
  await parallel([...brauchtBestand], 4, (v) =>
    ladeBestand(bestand, v, 'Bestände', `bestand:${v}`, k.abruf.bestandGueltigMinuten * 60, async () => {
      const s = await client.get<Seite<any>>('/rest/stockmanagement/stock', { variationId: v, itemsPerPage: 250 });
      return s.entries
        .filter((x) => Number(x.variationId) === v)
        .map((x) => ({ lager: Number(x.warehouseId), physisch: Number(x.stockPhysical ?? x.physicalStock) || 0 }));
    }),
  );
  // Erst mit den Beständen steht fest, welche Aufträge auffallen und deshalb ihre Historie brauchen.
  merkeBedarf();
  await parallel([...brauchtSeit.values()], 5, (a) =>
    ladeSeit(seit, a.id, 'Statushistorie', `seit:${a.id}:${a.status}:${a.geaendert}`, 7 * 86_400, async () => {
      const h = await client.get<any>(`/rest/orders/${a.id}/status-history`);
      return statusSeit(Array.isArray(h) ? h : (h?.entries ?? []), a.status);
    }),
  );

  const auffaellig: Auffaellig[] = [];
  const unpruefbar = new Map<string, { regel: string; grund: string; anzahl: number }>();
  let laedt = 0;
  for (const a of auftraege) {
    const alle = pruefeAlle(a);
    const treffer = alle.flatMap(({ r, e }) =>
      e.art === 'treffer' ? [{ regel: r.id, stufe: r.stufe, zustaendig: r.zustaendig, satz: e.satz }] : [],
    );
    for (const { r, e } of alle) {
      if (e.art !== FEHLT) continue;
      const s = `${r.id}/${e.grund}`;
      const x = unpruefbar.get(s) ?? { regel: r.titel, grund: e.grund, anzahl: 0 };
      x.anzahl++;
      unpruefbar.set(s, x);
    }
    if (treffer.length) {
      const t = seit.get(a.id);
      auffaellig.push({
        id: a.id,
        status: a.status,
        statusName: namen.get(a.status) ?? `[${a.status}]`,
        kunde: a.kunde,
        betrag: a.betrag,
        waehrung: a.waehrung,
        mandant: a.mandant,
        herkunft: herkunftName(a),
        seit: typeof t === 'number' ? t : null,
        link: k.auftragLink.replace('{id}', String(a.id)),
        befunde: treffer,
      });
    } else if (alle.some((x) => x.e.art === LAEDT)) laedt++;
  }
  auffaellig.sort((x, y) => (y.betrag ?? 0) - (x.betrag ?? 0) || x.id - y.id);

  const jeStatus = new Map<number, number>();
  for (const a of auftraege) if (a.typ === 1) jeStatus.set(a.status, (jeStatus.get(a.status) ?? 0) + 1);

  return {
    stand: Date.now(),
    gesamt: auftraege.length,
    inOrdnung: auftraege.length - auffaellig.length - laedt,
    laedt,
    auffaellig,
    status: [...jeStatus]
      .sort(([x], [y]) => x - y)
      .map(([status, anzahl]) => ({ status, anzahl, name: namen.get(status) ?? `[${status}] nicht in Plenty angelegt`, ohneRegel: !statusMitRegel.has(status) })),
    unpruefbar: [...unpruefbar.values()].sort((x, y) => y.anzahl - x.anzahl),
    hinweise,
  };
}
