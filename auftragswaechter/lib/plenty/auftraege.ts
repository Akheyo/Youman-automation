import type { StatusBereich } from '@/lib/konfig';
import { PlentyFehler, type Parameter, type PlentyClient } from './client';

export interface Auftrag {
  id: number;
  typeId: number;
  statusId: number;
  plentyId: number;
  statusName?: string;
  [feld: string]: unknown;
}

export interface Seite<T> {
  page: number;
  totalsCount: number;
  isLastPage: boolean;
  itemsPerPage?: number;
  entries: T[];
}

export interface Ladeergebnis {
  auftraege: Auftrag[];
  /** Von Plenty gemeldete Gesamtzahl. */
  gemeldet: number;
  /** Tatsächlich gelieferte Seitengröße, wenn Plenty weniger liefert als angefragt. */
  seitenGroesse: number;
  /** Aufträge, die nicht zum Filter passen. Größer 0 heißt: Plenty hat den Filter ignoriert. */
  unpassend: number;
}

/** Schutz vor Endlosschleifen und davor, versehentlich den ganzen Bestand zu laden. */
export const MAX_SEITEN = 60;

export function suchParameter(typ: number, b: StatusBereich): Parameter {
  return {
    orderTypeId: typ,
    statusId: b.von === b.bis ? b.von : `between:${b.von},${b.bis}`,
    sortBy: 'orderId',
    sortOrder: 'asc',
  };
}

/** Weg zu den Aufträgen: Adresse und Filter in der jeweils nötigen Schreibweise. */
export interface Abrufweg {
  pfad: string;
  parameter(typ: number, b: StatusBereich): Parameter;
}

const NUR_KOPF: Abrufweg = { pfad: '/rest/orders/search', parameter: suchParameter };

export const VOLL_WEGE: Abrufweg[] = [
  {
    pfad: '/rest/orders/search',
    parameter: (typ, b) => ({
      ...suchParameter(typ, b),
      with: ['addresses', 'amounts', 'properties', 'dates', 'orderItems', 'orderItems.variation'],
    }),
  },
  // Der ältere Weg liefert Beträge, Eigenschaften, Daten und Positionen von sich aus mit.
  {
    pfad: '/rest/orders',
    parameter: (typ, b) => ({
      orderType: typ,
      statusFrom: b.von,
      statusTo: b.bis,
      sortBy: 'id',
      sortOrder: 'asc',
      with: ['addresses', 'orderItems.variation'],
    }),
  },
];

/** Ohne Beträge und Eigenschaften lassen sich die meisten Regeln nicht prüfen. */
const istVoll = (a: Auftrag) => Array.isArray(a.amounts) && Array.isArray(a.properties) && Array.isArray(a.orderItems);

export async function ladeAuftraege(
  client: PlentyClient,
  typ: number,
  bereich: StatusBereich,
  seitenGroesse: number,
  weg: Abrufweg = NUR_KOPF,
): Promise<Ladeergebnis> {
  const nachId = new Map<number, Auftrag>();
  let gemeldet = 0;
  let geliefert = seitenGroesse;
  let unpassend = 0;
  for (let page = 1; ; page++) {
    const s = await client.get<Seite<Auftrag>>(weg.pfad, {
      ...weg.parameter(typ, bereich),
      page,
      itemsPerPage: seitenGroesse,
    });
    if (!Array.isArray(s?.entries)) throw new PlentyFehler(`${weg.pfad}: Antwort ohne Auftragsliste`);
    gemeldet = Number(s.totalsCount);
    if (page === 1) geliefert = Number(s.itemsPerPage ?? seitenGroesse);
    for (const roh of s.entries) {
      const a = { ...roh, typeId: Number(roh.typeId), statusId: Number(roh.statusId), plentyId: Number(roh.plentyId) };
      if (a.typeId === typ && a.statusId >= bereich.von && a.statusId <= bereich.bis) nachId.set(a.id, a);
      else unpassend++;
    }
    if (s.isLastPage || s.entries.length === 0) break;
    if (page >= MAX_SEITEN) {
      throw new PlentyFehler(
        `Zu viele Aufträge (Typ ${typ}, Status ${bereich.von} bis ${bereich.bis}): ${gemeldet} gemeldet, Abbruch nach ${MAX_SEITEN} Seiten`,
      );
    }
  }
  return { auftraege: [...nachId.values()], gemeldet, seitenGroesse: geliefert, unpassend };
}

/** Lädt alle Typen und Bereiche mit Details und nimmt den ersten Weg, der sie wirklich liefert. */
export async function ladeVollstaendig(
  client: PlentyClient,
  typen: number[],
  bereiche: StatusBereich[],
  seitenGroesse: number,
  bevorzugt = 0,
): Promise<{ auftraege: Auftrag[]; fehlend: number; weg: number }> {
  const reihenfolge = [bevorzugt, ...VOLL_WEGE.keys()].filter((x, i, l) => l.indexOf(x) === i);
  let notloesung: { auftraege: Auftrag[]; fehlend: number; weg: number } | null = null;
  let fehler: unknown = null;
  for (const weg of reihenfolge) {
    try {
      const teile = await Promise.all(
        typen.flatMap((t) => bereiche.map((b) => ladeAuftraege(client, t, b, seitenGroesse, VOLL_WEGE[weg]))),
      );
      const auftraege = teile.flatMap((t) => t.auftraege);
      const fehlend = teile.reduce((s, t) => s + Math.max(0, t.gemeldet - t.auftraege.length - t.unpassend), 0);
      const r = { auftraege, fehlend, weg };
      if (auftraege.length === 0 || auftraege.some(istVoll)) return r;
      notloesung ??= r;
    } catch (e) {
      // Anmeldung, Rechte, Limit und Ausfall betreffen beide Wege gleich.
      if (!(e instanceof PlentyFehler) || e.status === null || [401, 403, 429].includes(e.status)) throw e;
      fehler ??= e;
    }
  }
  if (notloesung) return notloesung;
  throw fehler;
}
