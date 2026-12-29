import versand from '@/config/versand.json';
import type { Auftrag, Seite } from '../plenty/auftraege';
import type { PlentyClient } from '../plenty/client';
import { statusNamen, zaehle, type Zeile } from '../rohzahlen';
import { DATUMSTYPEN, datum, datumstypen, eigenschaft, EIGENSCHAFT, tag, tagesbeginn } from './felder';
import { ladeVerkauf } from './laden';

export interface Tabelle {
  titel: string;
  hinweis?: string;
  kopf: string[];
  zeilen: string[][];
}

export interface Befund {
  status: Zeile[];
  tabellen: Tabelle[];
  /** Fehlgeschlagene oder unvollständige Teilabfragen. */
  warnungen: string[];
  anfragen: number;
  dauerMs: number;
}

const TAG_MS = 86_400_000;
const text = (e: unknown) => (e instanceof Error ? e.message : 'Unbekannter Fehler');

function zaehleNach<T>(liste: T[], schluessel: (x: T) => string): Array<[string, T[]]> {
  const m = new Map<string, T[]>();
  for (const x of liste) {
    const s = schluessel(x);
    const l = m.get(s);
    if (l) l.push(x);
    else m.set(s, [x]);
  }
  return [...m].sort((a, b) => b[1].length - a[1].length);
}

/** Zeigt, welche Felder echt gefüllt sind. Entscheidet nichts und rechnet keine Deadline. */
export async function pruefeFelder(client: PlentyClient, jetzt = new Date()): Promise<Befund> {
  const start = Date.now();
  const { mandanten, statusOffen, zeitzone, seitenGroesse } = versand;
  const warnungen: string[] = [];
  const tabellen: Tabelle[] = [];
  const eigener = (a: Auftrag) => mandanten.includes(a.plentyId);
  const zeit = (d: string | null) =>
    d ? new Date(d).toLocaleString('de-DE', { timeZone: zeitzone, dateStyle: 'short', timeStyle: 'short' }) : 'leer';
  /** Eine fehlgeschlagene Nebenabfrage bleibt sichtbar, verhindert aber den Rest nicht. */
  async function neben<T>(name: string, f: () => Promise<T>, sonst: T): Promise<T> {
    try {
      return await f();
    } catch (e) {
      warnungen.push(`${name}: ${text(e)}`);
      return sonst;
    }
  }
  const vollstaendig = (name: string, r: { auftraege: unknown[]; gemeldet: number; unpassend: number }) => {
    if (r.auftraege.length !== r.gemeldet || r.unpassend)
      warnungen.push(`${name}: ${r.auftraege.length} übernommen, ${r.gemeldet} gemeldet, ${r.unpassend} passten nicht zum Filter`);
  };

  // 5.5 bis 6.99, damit auch Status neben eurer Liste sichtbar werden.
  const bereich = await ladeVerkauf(
    client,
    { statusFrom: 5.5, statusTo: 6.99 },
    seitenGroesse,
    (a) => a.statusId >= 5.5 && a.statusId <= 6.99,
  );
  vollstaendig('Offene Aufträge', bereich);
  const alle = bereich.auftraege.filter(eigener);
  const offen = alle.filter((a) => statusOffen.includes(a.statusId));

  const namen = await neben(
    'Statusnamen',
    async () => {
      const s = await client.get<Seite<unknown> | unknown[]>('/rest/orders/statuses', { statusIdFrom: 3, statusIdTo: 7.99, itemsPerPage: 250 });
      return statusNamen(Array.isArray(s) ? s : (s?.entries ?? []));
    },
    new Map<number, string>(),
  );
  const herkuenfte = await neben(
    'Herkünfte',
    async () => new Map((await client.get<any[]>('/rest/orders/referrers')).map((r) => [String(Number(r.id)), String(r.backendName || r.name)])),
    new Map<string, string>(),
  );
  const profile = await neben(
    'Versandprofile',
    async () => new Map((await client.get<any[]>('/rest/orders/shipping/presets')).map((p) => [String(p.id), String(p.backendName)])),
    new Map<string, string>(),
  );
  const herkunft = (a: Auftrag) => {
    const id = String(Number(a.referrerId));
    return `${herkuenfte.get(id) ?? 'ohne Namen'} (${id})`;
  };
  const profil = (a: Auftrag) => {
    const id = eigenschaft(a, EIGENSCHAFT.versandprofil);
    return id ? `${profile.get(id) ?? 'ohne Namen'} (${id})` : 'kein Versandprofil';
  };

  const feldTabelle = (titel: string, liste: Auftrag[], hinweis?: string) => {
    const typen = [...new Set(liste.flatMap(datumstypen))].sort((a, b) => a - b);
    tabellen.push({
      titel,
      hinweis,
      kopf: ['Typ', 'Bedeutung laut Plenty', 'Gefüllt', 'Beispiel'],
      zeilen: typen.map((t) => {
        const mit = liste.filter((a) => datum(a, t));
        const letzter = mit[mit.length - 1];
        return [String(t), DATUMSTYPEN[t] ?? 'nicht dokumentiert', `${mit.length} von ${liste.length}`, `${letzter.id}: ${zeit(datum(letzter, t))}`];
      }),
    });
  };
  feldTabelle('Datumsfelder der offenen Aufträge', offen);

  tabellen.push({
    titel: 'Zahlung der offenen Aufträge',
    hinweis: 'Ohne "Bezahlt am" lässt sich keine Deadline aus dem Zahlungseingang rechnen.',
    kopf: ['Status', 'Zahlungsstatus (Eigenschaft 4)', 'Aufträge', 'davon mit "Bezahlt am" (Typ 3)'],
    zeilen: zaehleNach(offen, (a) => `${a.statusId}|${eigenschaft(a, EIGENSCHAFT.zahlungsstatus) ?? 'leer'}`)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([s, l]) => [...s.split('|'), String(l.length), String(l.filter((a) => datum(a, 3)).length)]),
  });

  tabellen.push({
    titel: 'Herkünfte der offenen Aufträge',
    hinweis: 'Bei eBay, Amazon und Kaufland muss Typ 8 gefüllt sein, sonst fehlt das Versanddatum des Marktplatzes.',
    kopf: ['Herkunft', 'Aufträge', 'mit Typ 8 (Versand)', 'mit Typ 11 (Lieferung)', 'Beispiel: Auftrag, erstellt, bezahlt, Typ 8'],
    zeilen: zaehleNach(offen, herkunft).map(([h, l]) => {
      const b = l.find((a) => datum(a, 8)) ?? l[0];
      return [
        h,
        String(l.length),
        String(l.filter((a) => datum(a, 8)).length),
        String(l.filter((a) => datum(a, 11)).length),
        `${b.id}: ${[2, 3, 8].map((t) => zeit(datum(b, t))).join(' | ')}`,
      ];
    }),
  });

  tabellen.push({
    titel: 'Versandprofile der offenen Aufträge',
    hinweis: 'Hier wird entschieden, was Paket und was Spedition ist.',
    kopf: ['Versandprofil', 'Aufträge', 'je Status'],
    zeilen: zaehleNach(offen, profil).map(([p, l]) => [
      p,
      String(l.length),
      zaehleNach(l, (a) => String(a.statusId)).map(([s, x]) => `${s}: ${x.length}`).join(', '),
    ]),
  });

  // Warenausgang: letzter Werktag und heute, damit die Prüfung auch früh morgens etwas zeigt.
  const heute = tag(jetzt, zeitzone);
  const vor7 = tag(jetzt.getTime() - 7 * TAG_MS, zeitzone);
  const vor28 = tag(jetzt.getTime() - 28 * TAG_MS, zeitzone);
  await neben(
    'Warenausgang',
    async () => {
      const wa = await ladeVerkauf(client, { outgoingItemsBookedAtFrom: tagesbeginn(vor7, zeitzone) }, seitenGroesse);
      vollstaendig('Warenausgang', wa);
      const gepackt = wa.auftraege.filter(eigener);
      feldTabelle(
        'Datumsfelder der Aufträge mit Warenausgang seit 7 Tagen',
        gepackt,
        'Filter "outgoingItemsBookedAtFrom". Gesucht ist das Feld, das den Zeitpunkt des Warenausgangs trägt.',
      );
      const jeTag = (typ: number) => new Map(zaehleNach(gepackt.filter((a) => datum(a, typ)), (a) => tag(datum(a, typ)!, zeitzone)));
      const typen = [...new Set(gepackt.flatMap(datumstypen))].filter((t) => ![2, 3, 4].includes(t)).sort((a, b) => a - b);
      const zaehlung: string[][] = [];
      for (let i = 7; i >= 0; i--) {
        const t = tag(jetzt.getTime() - i * TAG_MS, zeitzone);
        const bis = tagesbeginn(tag(jetzt.getTime() - (i - 1) * TAG_MS, zeitzone), zeitzone);
        const ende = new Date(Date.parse(bis) - 1000).toISOString().replace(/\.\d+Z$/, '+00:00');
        const s = await client.get<Seite<Auftrag>>('/rest/orders', {
          orderType: 1,
          outgoingItemsBookedAtFrom: tagesbeginn(t, zeitzone),
          outgoingItemsBookedAtTo: ende,
          itemsPerPage: 1,
        });
        zaehlung.push([t, String(s.totalsCount), ...typen.map((x) => String(jeTag(x).get(t)?.length ?? 0))]);
      }
      tabellen.push({
        titel: 'Warenausgang je Tag: Filter gegen Datumsfelder',
        hinweis: 'Das richtige Feld hat dieselben Zahlen wie der Filter. Der Filter zählt alle Mandanten, die Felder nur eure vier.',
        kopf: ['Tag', 'laut Filter', ...typen.map((t) => `Typ ${t}`)],
        zeilen: zaehlung,
      });
      tabellen.push({
        titel: 'Status der Aufträge mit Warenausgang seit 7 Tagen',
        kopf: ['Status', 'Name', 'Aufträge', 'davon heute (Typ 5)'],
        zeilen: zaehleNach(gepackt, (a) => String(a.statusId)).map(([s, l]) => [
          s,
          namen.get(Number(s)) ?? '',
          String(l.length),
          String(l.filter((a) => datum(a, 5) && tag(datum(a, 5)!, zeitzone) === heute).length),
        ]),
      });
      const letzte = [...gepackt].sort((a, b) => Date.parse(datum(b, 5) ?? '1970-01-01') - Date.parse(datum(a, 5) ?? '1970-01-01')).slice(0, 8);
      tabellen.push({
        titel: 'Beispiele: Auftrag in Plenty öffnen und Warenausgang vergleichen',
        kopf: ['Auftrag', 'Status', 'Typ 5 am Auftrag', 'letzte Änderung', 'Herkunft', 'Versandprofil'],
        zeilen: letzte.map((a) => [String(a.id), String(a.statusId), zeit(datum(a, 5)), zeit(datum(a, 4)), herkunft(a), profil(a)]),
      });
      const monat = await client.get<Seite<Auftrag>>('/rest/orders', {
        orderType: 1,
        outgoingItemsBookedAtFrom: tagesbeginn(vor28, zeitzone),
        itemsPerPage: 1,
      });
      tabellen.push({
        titel: 'Menge für die Tempokurve',
        kopf: ['Zeitraum', 'Aufträge mit Warenausgang'],
        zeilen: [['letzte 28 Tage, alle Mandanten', String(monat.totalsCount)]],
      });
    },
    undefined,
  );

  return {
    status: zaehle(alle, mandanten, namen).zeilen,
    tabellen,
    warnungen,
    anfragen: client.anfragen(),
    dauerMs: Date.now() - start,
  };
}
