import roh from '@/config/regeln.json';

export type Stufe = 'kritisch' | 'pruefen';
export type Einheit = 'minuten' | 'stunden' | 'tage' | 'werktage';
export type Bedingung =
  | 'voll-bezahlt'
  | 'nicht-voll-bezahlt'
  | 'bezahlt-ohne-bestand'
  | 'bezahlt-ohne-versandprofil-oder-gewicht'
  | 'marktplatz-versandfrist';

export interface StatusBereich {
  von: number;
  bis: number;
}

export interface Regel {
  id: string;
  titel: string;
  aktiv: boolean;
  gruppe: string;
  zustaendig: string;
  stufe: Stufe;
  status: number[] | { ab: number; unter?: number };
  auftragstyp?: number;
  laengerAls?: { wert: number; einheit: Einheit };
  bedingung?: Bedingung;
  wenigerAlsStundenBisFrist?: number;
  satz: string;
}

export interface Konfig {
  abruf: {
    intervallSekunden: number;
    alsAusfallNachSekunden: number;
    seitenGroesse: number;
    maxVersucheBei429: number;
    maxHistorieProAbruf: number;
    maxBestaendeProAbruf: number;
    bestandGueltigMinuten: number;
    mandanten: number[];
    statusBereiche: StatusBereich[];
    auftragstypen: number[];
  };
  arbeitszeit: { zeitzone: string; werktage: string[]; feiertage: string; zusaetzlichFrei: string[] };
  zustaendige: Array<{ name: string; bereich: string }>;
  auftragLink: string;
  marktplaetze: string[];
  regeln: Regel[];
}

export type AbrufKonfig = Konfig['abruf'];

export const konfig = roh as unknown as Konfig;
export const abruf = konfig.abruf;

/** Status, für die eine aktive Regel existiert, die genau diesen Status nennt. */
export const statusMitRegel: ReadonlySet<number> = new Set(
  konfig.regeln.flatMap((r) => (r.aktiv && Array.isArray(r.status) ? r.status : [])),
);
