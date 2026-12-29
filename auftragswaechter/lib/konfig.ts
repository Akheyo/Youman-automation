import roh from '@/config/regeln.json';

export interface StatusBereich {
  von: number;
  bis: number;
}

export interface AbrufKonfig {
  intervallSekunden: number;
  vollabgleichMinuten: number;
  seitenGroesse: number;
  maxVersucheBei429: number;
  alsAusfallNachSekunden: number;
  mandanten: number[];
  statusBereiche: StatusBereich[];
  auftragstypen: number[];
}

export const abruf: AbrufKonfig = roh.abruf;

/** Status, für die eine aktive Regel existiert, die genau diesen Status nennt. */
export const statusMitRegel: ReadonlySet<number> = new Set(
  roh.regeln.flatMap((r) => (r.aktiv && Array.isArray(r.status) ? r.status : [])),
);
