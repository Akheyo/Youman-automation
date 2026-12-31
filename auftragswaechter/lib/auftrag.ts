/** Übersetzt einen Plenty-Auftrag in das, was die Regeln brauchen. `null` heißt immer: nicht bekannt. */
import type { Auftrag as Roh } from './plenty/auftraege';

export type Zahlung = 'offen' | 'teil' | 'voll' | 'ueber';

export interface Position {
  variante: number;
  name: string;
  menge: number;
  lager: number | null;
}

export interface Auftrag {
  id: number;
  typ: number;
  status: number;
  mandant: number;
  geaendert: string;
  angelegt: number | null;
  kunde: string;
  herkunft: number | null;
  betrag: number | null;
  bezahltBetrag: number | null;
  waehrung: string;
  zahlung: Zahlung | null;
  versandprofil: boolean | null;
  gewicht: boolean | null;
  versandfrist: number | null;
  positionen: Position[] | null;
}

type Obj = Record<string, any>;
const liste = (x: unknown): Obj[] | null => (Array.isArray(x) ? x : null);
const zahl = (x: unknown): number | null => {
  if (x == null || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};
const zeit = (x: unknown): number | null => {
  const n = typeof x === 'string' ? Date.parse(x) : NaN;
  return Number.isNaN(n) ? null : n;
};
const eigenschaft = (props: Obj[] | null, typ: number) => props?.find((p) => Number(p.typeId) === typ)?.value;

const ZAHLSTATUS: Record<string, Zahlung> = { unpaid: 'offen', partlyPaid: 'teil', fullyPaid: 'voll', overpaid: 'ueber' };

function kundenname(a: Obj): string {
  const adressen = liste(a.addresses) ?? [];
  const beziehung = liste(a.addressRelations) ?? [];
  const typ = (x: Obj) =>
    Number(x.pivot?.typeId ?? beziehung.find((b) => Number(b.addressId) === Number(x.id))?.typeId);
  const x = adressen.find((e) => typ(e) === 1) ?? adressen[0];
  if (!x) return '';
  const person = [x.firstName ?? x.name2, x.lastName ?? x.name3].filter(Boolean).join(' ');
  return String(x.companyName || x.name1 || person || '').trim();
}

export function normalisiere(roh: Roh): Auftrag {
  const a = roh as Obj;
  const props = liste(a.properties);
  const betraege = liste(a.amounts);
  const b = betraege?.find((x) => x.isSystemCurrency) ?? betraege?.[0];
  const betrag = zahl(b?.invoiceTotal ?? b?.grossTotal);
  const bezahltBetrag = zahl(b?.paidAmount);

  let zahlung: Zahlung | null = ZAHLSTATUS[String(eigenschaft(props, 4))] ?? null;
  if (betrag !== null && bezahltBetrag !== null) {
    const cent = Math.round((bezahltBetrag - betrag) * 100);
    zahlung = cent > 0 ? 'ueber' : cent === 0 ? 'voll' : bezahltBetrag > 0 ? 'teil' : 'offen';
  }

  const pos = liste(a.orderItems);
  // 1 = Artikel, 3 = Bestandteil eines Pakets, 14 = Bestandteil eines Sets. Der Rest hat keinen eigenen Bestand.
  const ware = pos?.filter((p) => [1, 3, 14].includes(Number(p.typeId)) && Number(p.itemVariationId) > 0) ?? null;

  // Gewicht am Auftrag, sonst an jeder Position oder ihrer Variante. Ohne jede Quelle bleibt es unbekannt.
  const amAuftrag = zahl(eigenschaft(props, 11));
  const jePosition = ware?.map((p) => zahl(eigenschaft(liste(p.properties), 11)) ?? zahl(p.variation?.weightG));
  const gewicht =
    amAuftrag !== null && amAuftrag > 0
      ? true
      : jePosition?.length && jePosition.every((g) => g !== null)
        ? jePosition.every((g) => g! > 0)
        : amAuftrag === 0
          ? false
          : null;

  return {
    id: Number(a.id),
    typ: Number(a.typeId),
    status: Number(a.statusId),
    mandant: Number(a.plentyId),
    geaendert: String(a.updatedAt ?? ''),
    angelegt: zeit(a.createdAt),
    kunde: kundenname(a),
    herkunft: zahl(a.referrerId),
    betrag,
    bezahltBetrag,
    waehrung: String(b?.currency ?? 'EUR'),
    zahlung,
    versandprofil: props ? (zahl(eigenschaft(props, 2)) ?? 0) > 0 : null,
    gewicht,
    versandfrist: zeit(liste(a.dates)?.find((d) => Number(d.typeId) === 8)?.date),
    positionen:
      ware
        // Varianten, für die Plenty keinen Bestand führt, können auch keinen haben.
        ?.filter((p) => Number(p.variation?.stockLimitation) !== 2)
        .map((p) => ({
          variante: Number(p.itemVariationId),
          name: String(p.orderItemName ?? p.itemVariationId),
          menge: Number(p.quantity) || 0,
          lager: zahl(p.warehouseId) || zahl(eigenschaft(liste(p.properties), 1)) || null,
        })) ?? null,
  };
}
