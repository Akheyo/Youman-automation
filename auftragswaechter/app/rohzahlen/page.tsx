import { abruf, statusMitRegel } from '@/lib/konfig';
import { erstelleClient, PlentyFehler, zugangAusUmgebung } from '@/lib/plenty/client';
import { ermittleRohzahlen, type Rohzahlen, type Zeile } from '@/lib/rohzahlen';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const uhrzeit = () =>
  new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const zahl = (n: number) => n.toLocaleString('de-DE');

function Tabelle({ titel, zeilen, regeln }: { titel: string; zeilen: Zeile[]; regeln: boolean }) {
  const summe = (m: number) => zeilen.reduce((s, z) => s + (z.proMandant[m] ?? 0), 0);
  return (
    <section>
      <h2>{titel}</h2>
      {zeilen.length === 0 ? (
        <p>Keine gefunden.</p>
      ) : (
        <div className="breit">
          <table>
            <thead>
              <tr>
                <th scope="col">Status</th>
                <th scope="col">Name in Plenty</th>
                {abruf.mandanten.map((m) => (
                  <th scope="col" className="z" key={m}>{m}</th>
                ))}
                <th scope="col" className="z">Gesamt</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map((z) => (
                <tr key={z.status}>
                  <th scope="row">{z.status}</th>
                  <td>
                    {z.name || 'unbekannt'}
                    {regeln && !statusMitRegel.has(z.status) && <span className="marke">ohne Regel</span>}
                  </td>
                  {abruf.mandanten.map((m) => (
                    <td className="z" key={m}>{zahl(z.proMandant[m] ?? 0)}</td>
                  ))}
                  <td className="z"><strong>{zahl(z.gesamt)}</strong></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>Summe</th>
                {abruf.mandanten.map((m) => (
                  <td className="z" key={m}>{zahl(summe(m))}</td>
                ))}
                <td className="z">{zahl(zeilen.reduce((s, z) => s + z.gesamt, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

const STAND = { ok: 'OK', achtung: 'Prüfen', fehler: 'Fehler' } as const;

export default async function Seite() {
  let r: Rohzahlen;
  try {
    r = await ermittleRohzahlen(erstelleClient(zugangAusUmgebung(), { maxVersuche: abruf.maxVersucheBei429 }), abruf);
  } catch (e) {
    if (!(e instanceof PlentyFehler)) console.error(e);
    return (
      <main>
        <div className="ausfall" role="alert">
          <h1>Keine Zahlen von Plenty</h1>
          <p>{e instanceof PlentyFehler ? e.message : 'Unerwarteter Fehler, Details im Server-Protokoll.'}</p>
          <p>Stand: {uhrzeit()}</p>
        </div>
      </main>
    );
  }
  const andere = Object.entries(r.andereMandanten);
  return (
    <main>
      <header>
        <h1>Rohzahlen</h1>
        <p>
          Stand: {uhrzeit()} · {r.anfragen} Anfragen an Plenty in {(r.dauerMs / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} s ·{' '}
          <a href="/rohzahlen">Neu abfragen</a> · <a href="/">Zum Dashboard</a>
        </p>
      </header>
      <Tabelle titel="Aufträge" zeilen={r.auftraege} regeln />
      <Tabelle titel="Angebote ab Status 3" zeilen={r.angebote} regeln={false} />
      {andere.length > 0 && (
        <p>Nicht mitgezählt, andere Mandanten: {andere.map(([m, n]) => `${m} (${zahl(n)})`).join(', ')}</p>
      )}
      <section>
        <h2>Prüfungen</h2>
        <ul className="pruefungen">
          {r.pruefungen.map((p) => (
            <li key={p.frage}>
              <span className={`stand ${p.stand}`}>{STAND[p.stand]}</span>
              <span><strong>{p.frage}</strong> {p.ergebnis}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
