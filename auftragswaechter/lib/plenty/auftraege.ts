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

export async function ladeAuftraege(
  client: PlentyClient,
  typ: number,
  bereich: StatusBereich,
  seitenGroesse: number,
): Promise<Ladeergebnis> {
  const nachId = new Map<number, Auftrag>();
  let gemeldet = 0;
  let geliefert = seitenGroesse;
  let unpassend = 0;
  for (let page = 1; ; page++) {
    const s = await client.get<Seite<Auftrag>>('/rest/orders/search', {
      ...suchParameter(typ, bereich),
      page,
      itemsPerPage: seitenGroesse,
    });
    if (!Array.isArray(s?.entries)) throw new PlentyFehler('/rest/orders/search: Antwort ohne Auftragsliste');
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
