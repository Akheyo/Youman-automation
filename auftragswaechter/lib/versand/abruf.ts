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
  namen: { herkunft: Map<string, string>; profil: Map<string, string> };
}

// Bleibt nur im Speicher dieser Server-Instanz. Fehlt es, wird neu geladen.
let client: PlentyClient | null = null;
let vorrat: Vorrat | null = null;
let laufend: Promise<VersandDaten> | null = null;
let letzte: { um: number; daten: VersandDaten } | null = null;

/** Was sich tagsüber nicht ändert: frühere Tage und Namen. Höchstens einmal pro Stunde. */
async function holeVorrat(c: PlentyClient, heute: string): Promise<Vorrat> {
  if (vorrat && vorrat.heute === heute && Date.now() < vorrat.bis) return vorrat;
  const ab = plusTage(heute, -7 * (k.tempo.vergleichstage + 3));
  const alt = await ladeVerkauf(c, { outgoingItemsBookedAtFrom: tagesbeginn(ab, k.zeitzone) }, konfig.seitenGroesse);
  const herkunft = await c.get<any[]>('/rest/orders/referrers');
  const profil = await c.get<any[]>('/rest/orders/shipping/presets');
  vorrat = {
    heute,
    bis: Date.now() + STUNDE,
    frueher: ausgaenge(alt.auftraege, k).filter((a) => a.tag < heute),
    namen: {
      herkunft: new Map(herkunft.map((r) => [String(Number(r.id)), String(r.backendName || r.name)])),
      profil: new Map(profil.map((p) => [String(p.id), String(p.backendName)])),
    },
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
  return berechne(offen.auftraege, [...v.frueher, ...heutige], v.namen, new Date(), k);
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
