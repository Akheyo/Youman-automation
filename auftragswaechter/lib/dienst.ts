/** Gemeinsamer Abruf für alle Betrachter: höchstens einer je Intervall und Serverinstanz. */
import { unstable_cache } from 'next/cache';
import { konfig } from './konfig';
import { erstelleClient, PlentyFehler, zugangAusUmgebung, type PlentyClient } from './plenty/client';
import { ermittleStand, type Speicher, type Stand } from './stand';

const gemerkt = new Map<string, { wert: unknown; bis: number }>();

/**
 * Im Arbeitsspeicher, dahinter der Datenspeicher von Vercel, damit ein Neustart
 * nicht alle Historien neu abruft. Hier landen nur Zeitpunkte, Bestände und
 * Stammdaten, keine Kundendaten.
 */
const speicher: Speicher = {
  async hole<T>(schluessel: string, sekunden: number, lade: () => Promise<T>): Promise<T> {
    const m = gemerkt.get(schluessel);
    if (m && m.bis > Date.now()) return m.wert as T;
    const wert = await unstable_cache(lade, [schluessel], { revalidate: sekunden })();
    if (gemerkt.size > 5000) gemerkt.clear();
    gemerkt.set(schluessel, { wert, bis: Date.now() + sekunden * 1000 });
    return wert;
  },
};

export type Antwort = { stand: Stand } | { fehler: string; letzterErfolg: number | null };

let client: PlentyClient | null = null;
let letzte: { antwort: Antwort; bis: number } | null = null;
let laufend: Promise<Antwort> | null = null;
let letzterErfolg: number | null = null;

async function frage(): Promise<Antwort> {
  let antwort: Antwort;
  try {
    client ??= erstelleClient(zugangAusUmgebung(), { maxVersuche: konfig.abruf.maxVersucheBei429 });
    const stand = await ermittleStand(client, konfig, speicher);
    letzterErfolg = stand.stand;
    antwort = { stand };
  } catch (e) {
    if (!(e instanceof PlentyFehler)) console.error(e);
    antwort = { fehler: e instanceof PlentyFehler ? e.message : 'Unerwarteter Fehler im Auftragswächter', letzterErfolg };
  }
  const sekunden = 'stand' in antwort ? konfig.abruf.intervallSekunden - 5 : 10;
  letzte = { antwort, bis: Date.now() + sekunden * 1000 };
  return antwort;
}

export function holeStand(): Promise<Antwort> {
  if (letzte && letzte.bis > Date.now()) return Promise.resolve(letzte.antwort);
  laufend ??= frage().finally(() => {
    laufend = null;
  });
  return laufend;
}
