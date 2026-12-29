import { type Auftrag, type Seite } from '../plenty/auftraege';
import { PlentyFehler, type Parameter, type PlentyClient } from '../plenty/client';

/** Mehr heißt: Plenty hat den Filter ignoriert. Dann gleich abbrechen statt den Bestand zu laden. */
export const MAX_AUFTRAEGE = 5000;

export interface Geladen {
  auftraege: Auftrag[];
  gemeldet: number;
  /** Aufträge, die Plenty trotz Filter mitgeschickt hat und die verworfen wurden. */
  unpassend: number;
}

/**
 * Verkaufsaufträge über GET /rest/orders, alle Seiten.
 * `outgoingItemsBookedAtFrom` gibt es nur auf diesem Weg, nicht auf /rest/orders/search.
 */
export async function ladeVerkauf(
  client: PlentyClient,
  filter: Parameter,
  seitenGroesse: number,
  passt: (a: Auftrag) => boolean = () => true,
): Promise<Geladen> {
  const nachId = new Map<number, Auftrag>();
  let gemeldet = 0;
  let unpassend = 0;
  for (let page = 1; ; page++) {
    const s = await client.get<Seite<Auftrag>>('/rest/orders', {
      ...filter,
      orderType: 1,
      addOrderItems: 0,
      page,
      itemsPerPage: seitenGroesse,
    });
    if (!Array.isArray(s?.entries)) throw new PlentyFehler('/rest/orders: Antwort ohne Auftragsliste');
    gemeldet = Number(s.totalsCount);
    if (gemeldet > MAX_AUFTRAEGE || page > MAX_AUFTRAEGE / 25) throw new PlentyFehler(`Zu viele Aufträge: ${gemeldet} gemeldet, höchstens ${MAX_AUFTRAEGE} erwartet`);
    for (const roh of s.entries) {
      const a = { ...roh, typeId: Number(roh.typeId), statusId: Number(roh.statusId), plentyId: Number(roh.plentyId) };
      if (a.typeId === 1 && passt(a)) nachId.set(a.id, a);
      else unpassend++;
    }
    if (s.isLastPage || s.entries.length === 0) break;
  }
  // Verschiebt sich beim Blättern etwas, fehlen Aufträge. Lieber ein Fehler als eine zu kleine Zahl.
  if (nachId.size + unpassend < gemeldet) {
    throw new PlentyFehler(`/rest/orders: nur ${nachId.size + unpassend} von ${gemeldet} Aufträgen erhalten`);
  }
  return { auftraege: [...nachId.values()], gemeldet, unpassend };
}
