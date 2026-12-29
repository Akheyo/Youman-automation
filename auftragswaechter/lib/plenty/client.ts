/**
 * Nur lesender Zugang zu PlentyONE.
 *
 * Nach außen gibt es ausschließlich `get`. Der einzige POST ist der Login,
 * ohne den Plenty kein Token ausgibt.
 */

export class PlentyFehler extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'PlentyFehler';
  }
}

export interface PlentyZugang {
  baseUrl: string;
  user: string;
  password: string;
}

export type Parameter = Record<string, string | number | boolean | string[]>;

export interface PlentyClient {
  get<T>(pfad: string, parameter?: Parameter): Promise<T>;
  /** Anzahl der bisher abgesetzten HTTP-Anfragen, Login und Wiederholungen eingeschlossen. */
  anfragen(): number;
}

interface Optionen {
  maxVersuche: number;
  fetch?: typeof fetch;
  warte?: (ms: number) => Promise<void>;
  jetzt?: () => number;
}

const ZEITLIMIT_MS = 25_000;
/** Länger als das wartet niemand vor dem Bildschirm; dann lieber ein klarer Fehler. */
const MAX_WARTEN_S = 30;

export function zugangAusUmgebung(env: Record<string, string | undefined> = process.env): PlentyZugang {
  const fehlend = ['PLENTY_BASE_URL', 'PLENTY_USER', 'PLENTY_PASSWORD'].filter((n) => !env[n]?.trim());
  if (fehlend.length) throw new PlentyFehler(`Umgebungsvariablen fehlen: ${fehlend.join(', ')}`);
  return {
    baseUrl: env
      .PLENTY_BASE_URL!.trim()
      .replace(/\/+$/, '')
      .replace(/\/rest$/i, ''),
    user: env.PLENTY_USER!.trim(),
    password: env.PLENTY_PASSWORD!,
  };
}

function sekunden(wert: string | null): number | null {
  if (wert == null || wert.trim() === '') return null;
  const n = Number(wert);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function erstelleClient(zugang: PlentyZugang, opt: Optionen): PlentyClient {
  const hole = opt.fetch ?? fetch;
  const warte = opt.warte ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const jetzt = opt.jetzt ?? Date.now;
  let zaehler = 0;
  let token: { wert: string; bis: number } | null = null;
  let anmeldung: Promise<string> | null = null;

  /** Eine Anfrage; bei 429 warten und erneut versuchen. */
  async function sende(url: string, init: RequestInit, name: string): Promise<Response> {
    for (let versuch = 1; ; versuch++) {
      zaehler++;
      let res: Response;
      try {
        res = await hole(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(ZEITLIMIT_MS) });
      } catch (e) {
        const zeit = (e as Error).name === 'TimeoutError';
        throw new PlentyFehler(
          zeit ? `${name}: keine Antwort nach ${ZEITLIMIT_MS / 1000} Sekunden` : `${name}: Plenty ist nicht erreichbar`,
        );
      }
      if (res.status !== 429) return res;
      const pause = sekunden(res.headers.get('retry-after')) ?? 2 ** versuch;
      if (versuch >= opt.maxVersuche || pause > MAX_WARTEN_S) {
        throw new PlentyFehler(`${name}: Abruflimit von Plenty erreicht (nächster Versuch in ${pause} s möglich)`, 429);
      }
      await warte(pause * 1000);
    }
  }

  async function melde(): Promise<string> {
    const res = await sende(
      `${zugang.baseUrl}/rest/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username: zugang.user, password: zugang.password }),
      },
      'Anmeldung',
    );
    // Die Antwort selbst nie in Fehlermeldungen übernehmen: Sie kann das Token enthalten.
    if (!res.ok) throw new PlentyFehler(`Anmeldung bei Plenty fehlgeschlagen (HTTP ${res.status})`, res.status);
    const d = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const wert = d?.access_token ?? d?.accessToken;
    if (typeof wert !== 'string') {
      throw new PlentyFehler('Anmeldung: Antwort ohne Token. Stimmt PLENTY_BASE_URL?');
    }
    token = { wert, bis: jetzt() + (Number(d?.expires_in ?? 3600) - 60) * 1000 };
    return wert;
  }

  function holeToken(): Promise<string> {
    if (token && jetzt() < token.bis) return Promise.resolve(token.wert);
    // Parallele Abrufe teilen sich eine Anmeldung: Plenty begrenzt gleichzeitige Sitzungen.
    anmeldung ??= melde().finally(() => {
      anmeldung = null;
    });
    return anmeldung;
  }

  return {
    anfragen: () => zaehler,
    async get<T>(pfad: string, parameter: Parameter = {}): Promise<T> {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(parameter)) {
        if (Array.isArray(v)) v.forEach((x) => q.append(`${k}[]`, x));
        else q.append(k, String(v));
      }
      const url = `${zugang.baseUrl}${pfad}${q.size ? `?${q}` : ''}`;
      const versuche = async (): Promise<[Response, string]> => {
        const t = await holeToken();
        return [
          await sende(url, { method: 'GET', headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } }, pfad),
          t,
        ];
      };
      let [res, benutzt] = await versuche();
      if (res.status === 401) {
        if (token?.wert === benutzt) token = null;
        [res] = await versuche();
      }
      if (res.status === 403) throw new PlentyFehler(`${pfad}: Dem API-Benutzer fehlt das Leserecht (HTTP 403)`, 403);
      if (!res.ok) throw new PlentyFehler(`${pfad}: Plenty antwortet mit HTTP ${res.status}`, res.status);
      try {
        return (await res.json()) as T;
      } catch {
        throw new PlentyFehler(`${pfad}: Antwort ist kein gültiges JSON`);
      }
    },
  };
}
