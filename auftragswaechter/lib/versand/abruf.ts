import konfig from '@/config/versand.json';
import { erstelleClient, zugangAusUmgebung, type PlentyClient } from '../plenty/client';
import { ausgaenge, berechne, type Ausgang, type VersandDaten, type VersandKonfig } from './berechnung';
import { tag, tagesbeginn } from './felder';
import { plusTage } from './kalender';
import { ladeVerkauf } from './laden';

const k: VersandKonfig = konfig;
const STUNDE = 3_600_000;

interface Vorrat {
  heute: string;
  bis: number;
  frueher: Ausgang[];
}

// Bleibt nur im Speicher dieser Server-Instanz. Fehlt es, wird neu geladen.
let client: PlentyClient | null = null;
let vorrat: Vorrat | null = null;
let laufend: Promise<VersandDaten> | null = null;
let letzte: { um: number; daten: VersandDaten } | null = null;

/** Frühere Tage ändern sich kaum. Höchstens einmal pro Stunde. */
async function holeVorrat(c: PlentyClient, heute: string): Promise<Vorrat> {
  if (vorrat && vorrat.heute === heute && Date.now() < vorrat.bis) return vorrat;
  const ab = plusTage(heute, -7 * (k.tempo.vergleichstage + 3));
  const alt = await ladeVerkauf(c, { outgoingItemsBookedAtFrom: tagesbeginn(ab, k.zeitzone) }, konfig.seitenGroesse);
  vorrat = {
    heute,
    bis: Date.now() + STUNDE,
    frueher: ausgaenge(alt.auftraege, k).filter((a) => a.tag < heute),
  };
  return vorrat;
}

async function lade(): Promise<VersandDaten> {
  client ??= erstelleClient(zugangAusUmgebung(), { maxVersuche: konfig.maxVersucheBei429 });
  const heute = tag(new Date(), k.zeitzone);
  const v = await holeVorrat(client, heute);
  const status = Object.values(k.kacheln).flat();
  const [von, bis] = [Math.min(...status), Math.max(...status)];
  const [offen, raus] = await Promise.all([
    ladeVerkauf(client, { statusFrom: von, statusTo: bis }, konfig.seitenGroesse, (a) => a.statusId >= von && a.statusId <= bis),
    ladeVerkauf(client, { outgoingItemsBookedAtFrom: tagesbeginn(heute, k.zeitzone) }, konfig.seitenGroesse),
  ]);
  const heutige = ausgaenge(raus.auftraege, k).filter((a) => a.tag === heute);
  return berechne(offen.auftraege, [...v.frueher, ...heutige], new Date(), k);
}

/** Mehrere Bildschirme teilen sich einen Abruf. Fehler werden nie zwischengespeichert. */
export function versandDaten(): Promise<VersandDaten> {
  if (letzte && Date.now() - letzte.um < (konfig.aktualisierungSekunden * 1000) / 2) return Promise.resolve(letzte.daten);
  laufend ??= lade()
    .then((daten) => {
      letzte = { um: Date.now(), daten };
      return daten;
    })
    .finally(() => {
      laufend = null;
    });
  return laufend;
}
