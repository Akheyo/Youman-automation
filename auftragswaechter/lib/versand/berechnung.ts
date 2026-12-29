import type { Auftrag } from '../plenty/auftraege';
import { DATUM, datum, EIGENSCHAFT, eigenschaft, minuten, tag } from './felder';
import { istWerktag, plusTage, plusWerktage, tageZwischen, wochentag } from './kalender';

export interface VersandKonfig {
  mandanten: number[];
  kacheln: { pakete: number[]; speditionen: number[]; nichtGefunden: number[]; imVersand: number[] };
  statusPackliste: number[];
  statusVerschicktAb: number;
  deadline: { werktageNachZahlung: number; marktplaetze: number[]; zusaetzlichFrei: string[] };
  tempo: { von: string; bis: string; vergleichstage: number };
  versandart: { abholung: string[]; paket: string[] };
  herkunft: Record<string, string>;
  zeilenPackliste: number;
  zeitzone: string;
}

/** Zeitpunkt eines Warenausgangs, zerlegt in Ortstag und Minute des Tages. */
export interface Ausgang {
  tag: string;
  minute: number;
  deadline: string | null;
}

export interface Punkt {
  minute: number;
  wert: number;
}

export interface Tempo {
  heute: Punkt[];
  ueblich: Punkt[];
  /** Verschickt bis jetzt minus gerundeter üblicher Stand, passend zur Kachel. null = keine Vergleichstage. */
  unterschied: number | null;
  ueblichJetzt: number | null;
}

export type Versandart = 'Paket' | 'Spedition' | 'Abholung';

export interface VersandDaten {
  stand: string;
  offen: { gesamt: number; pakete: number; speditionen: number; nichtGefunden: number; imVersand: number };
  verschicktHeute: number;
  deadlineHeute: { gesamt: number; verschickt: number };
  ueberfaellig: { anzahl: number; aeltesterTage: number };
  tempo: Tempo;
  woche: { diese: number; vorige: number };
  packliste: Array<{ id: number; herkunft: string; art: Versandart; deadline: string; lage: 'ueberfaellig' | 'heute' | 'spaeter' }>;
}

const hauptherkunft = (a: Auftrag) => Math.floor(Number(a.referrerId));

/** Letzter Tag, an dem der Auftrag raus muss. null = noch nicht bezahlt, also keine Frist. */
export function deadline(a: Auftrag, k: Pick<VersandKonfig, 'deadline' | 'zeitzone'>): string | null {
  const markt = datum(a, DATUM.versandBis);
  if (markt && k.deadline.marktplaetze.includes(hauptherkunft(a))) return tag(markt, k.zeitzone);
  const bezahlt = datum(a, DATUM.bezahlt);
  return bezahlt ? plusWerktage(tag(bezahlt, k.zeitzone), k.deadline.werktageNachZahlung, k.deadline.zusaetzlichFrei) : null;
}

export function versandart(profil: string, statusId: number, k: Pick<VersandKonfig, 'versandart' | 'kacheln'>): Versandart {
  const name = profil.toLowerCase();
  if (k.versandart.abholung.some((w) => name.includes(w))) return 'Abholung';
  if (k.kacheln.pakete.includes(statusId) || k.versandart.paket.some((w) => new RegExp(`\\b${w}`).test(name))) return 'Paket';
  return 'Spedition';
}

/** Warenausgänge der eigenen Mandanten. Verschickt = Status 7 oder höher mit Warenausgangsdatum. */
export function ausgaenge(auftraege: Auftrag[], k: VersandKonfig): Ausgang[] {
  return auftraege.flatMap((a) => {
    const d = datum(a, DATUM.warenausgang);
    if (!d || a.statusId < k.statusVerschicktAb || !k.mandanten.includes(a.plentyId)) return [];
    return [{ tag: tag(d, k.zeitzone), minute: minuten(d, k.zeitzone), deadline: deadline(a, k) }];
  });
}

const alsMinute = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Die letzten n gleichen Wochentage. An Werktagen zählen Feiertage nicht als Vergleich. */
export function vergleichstage(heute: string, n: number, frei: string[]): string[] {
  const nurWerktage = istWerktag(heute, frei);
  const tage: string[] = [];
  for (let w = 1; tage.length < n && w <= n + 3; w++) {
    const t = plusTage(heute, -7 * w);
    if (!nurWerktage || istWerktag(t, frei)) tage.push(t);
  }
  return tage;
}

export function tempo(alle: Ausgang[], heute: string, jetzt: number, k: Pick<VersandKonfig, 'tempo' | 'deadline'>): Tempo {
  const erster = alle.reduce((m, a) => (a.tag < m ? a.tag : m), heute);
  // Tage vor dem ersten geladenen Warenausgang sind unbekannt, nicht "null Pakete".
  const tage = vergleichstage(heute, k.tempo.vergleichstage, k.deadline.zusaetzlichFrei).filter((t) => t >= erster);
  const bis = (t: string, minute: number) => alle.filter((a) => a.tag === t && a.minute <= minute).length;
  const schnitt = (minute: number) => tage.reduce((s, t) => s + bis(t, minute), 0) / tage.length;
  const von = alsMinute(k.tempo.von);
  const ende = alsMinute(k.tempo.bis);
  const raster: number[] = [];
  for (let m = von; m <= ende; m += 10) raster.push(m);
  if (raster[raster.length - 1] !== ende) raster.push(ende);
  const heuteRaster = raster.filter((m) => m <= jetzt);
  if (jetzt > von && jetzt < ende && !heuteRaster.includes(jetzt)) heuteRaster.push(jetzt);
  const ueblichJetzt = tage.length ? schnitt(jetzt) : null;
  return {
    heute: heuteRaster.map((minute) => ({ minute, wert: bis(heute, minute) })),
    ueblich: tage.length ? raster.map((minute) => ({ minute, wert: schnitt(minute) })) : [],
    ueblichJetzt,
    unterschied: ueblichJetzt === null ? null : bis(heute, jetzt) - Math.round(ueblichJetzt),
  };
}

export function tempoSatz(unterschied: number | null): string {
  if (unterschied === null) return 'Noch keine Vergleichstage';
  if (unterschied === 0) return 'So schnell wie üblich';
  const n = Math.abs(unterschied);
  return `${n} ${n === 1 ? 'Paket' : 'Pakete'} ${unterschied > 0 ? 'schneller' : 'langsamer'} als üblich`;
}

export function berechne(
  offeneRoh: Auftrag[],
  alleAusgaenge: Ausgang[],
  namen: { herkunft: Map<string, string>; profil: Map<string, string> },
  jetztZeit: Date,
  k: VersandKonfig,
): VersandDaten {
  const heute = tag(jetztZeit, k.zeitzone);
  const jetzt = minuten(jetztZeit, k.zeitzone);
  const { kacheln } = k;
  const statusOffen = Object.values(kacheln).flat();
  const offen = offeneRoh.filter((a) => k.mandanten.includes(a.plentyId) && statusOffen.includes(a.statusId));
  const zahl = (status: number[]) => offen.filter((a) => status.includes(a.statusId)).length;

  const mitFrist = offen
    .flatMap((a) => {
      const d = deadline(a, k);
      return d ? [{ a, d }] : [];
    })
    .sort((x, y) => x.d.localeCompare(y.d) || x.a.id - y.a.id);
  const ueber = mitFrist.filter((x) => x.d < heute);
  const heuteOffen = mitFrist.filter((x) => x.d === heute).length;
  const ausHeute = alleAusgaenge.filter((a) => a.tag === heute);
  const heuteRaus = ausHeute.filter((a) => a.deadline === heute).length;

  const montag = plusTage(heute, -((wochentag(heute) + 6) % 7));
  const vorigeBis = plusTage(heute, -7);
  const vorigerMontag = plusTage(montag, -7);

  return {
    stand: jetztZeit.toISOString(),
    offen: {
      gesamt: offen.length,
      pakete: zahl(kacheln.pakete),
      speditionen: zahl(kacheln.speditionen),
      nichtGefunden: zahl(kacheln.nichtGefunden),
      imVersand: zahl(kacheln.imVersand),
    },
    verschicktHeute: ausHeute.length,
    deadlineHeute: { gesamt: heuteOffen + heuteRaus, verschickt: heuteRaus },
    ueberfaellig: { anzahl: ueber.length, aeltesterTage: ueber.length ? tageZwischen(ueber[0].d, heute) : 0 },
    tempo: tempo(alleAusgaenge, heute, jetzt, k),
    woche: {
      diese: alleAusgaenge.filter((a) => a.tag >= montag && a.tag <= heute).length,
      vorige: alleAusgaenge.filter(
        (a) => a.tag >= vorigerMontag && (a.tag < vorigeBis || (a.tag === vorigeBis && a.minute <= jetzt)),
      ).length,
    },
    packliste: mitFrist
      .filter((x) => k.statusPackliste.includes(x.a.statusId))
      .slice(0, k.zeilenPackliste)
      .map(({ a, d }) => ({
        id: a.id,
        herkunft: k.herkunft[String(hauptherkunft(a))] ?? namen.herkunft.get(String(Number(a.referrerId))) ?? 'Unbekannt',
        art: versandart(namen.profil.get(eigenschaft(a, EIGENSCHAFT.versandprofil) ?? '') ?? '', a.statusId, k),
        deadline: d,
        lage: d < heute ? ('ueberfaellig' as const) : d === heute ? ('heute' as const) : ('spaeter' as const),
      })),
  };
}
