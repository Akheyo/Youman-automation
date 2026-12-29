import versand from '@/config/versand.json';
import { erstelleClient, PlentyFehler, zugangAusUmgebung } from '@/lib/plenty/client';
import { pruefeFelder, type Befund, type Tabelle } from '@/lib/versand/pruefung';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function Raster({ titel, hinweis, kopf, zeilen }: Tabelle) {
  return (
    <section>
      <h2>{titel}</h2>
      {hinweis && <p>{hinweis}</p>}
      {zeilen.length === 0 ? (
        <p>Keine Einträge.</p>
      ) : (
        <div className="breit">
          <table>
            <thead>
              <tr>{kopf.map((k) => <th scope="col" key={k}>{k}</th>)}</tr>
            </thead>
            <tbody>
              {zeilen.map((z) => (
                <tr key={z.join('|')}>{z.map((w, i) => <td key={i}>{w}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default async function Seite() {
  let b: Befund;
  try {
    b = await pruefeFelder(erstelleClient(zugangAusUmgebung(), { maxVersuche: versand.maxVersucheBei429 }));
  } catch (e) {
    if (!(e instanceof PlentyFehler)) console.error(e);
    return (
      <main>
        <div className="ausfall" role="alert">
          <h1>Keine Zahlen von Plenty</h1>
          <p>{e instanceof PlentyFehler ? e.message : 'Unerwarteter Fehler, Details im Server-Protokoll.'}</p>
        </div>
      </main>
    );
  }
  const stand = new Date().toLocaleString('de-DE', { timeZone: versand.zeitzone });
  return (
    <main>
      <h1>Versand: Felder und Rohzahlen</h1>
      <p>Stand: {stand} · {b.anfragen} Anfragen an Plenty in {Math.round(b.dauerMs / 1000)} s</p>
      {b.warnungen.length > 0 && (
        <section className="ausfall" role="alert">
          <h2 style={{ color: 'inherit', marginTop: 0 }}>Unvollständig</h2>
          <ul>{b.warnungen.map((w) => <li key={w}>{w}</li>)}</ul>
        </section>
      )}
      <Raster
        titel="Aufträge je Status"
        hinweis="Alle Status von 5.5 bis 6.99, nicht nur die aus dem Auftrag."
        kopf={['Status', 'Name in Plenty', 'Zählt als offen', ...versand.mandanten.map(String), 'Gesamt']}
        zeilen={b.status.map((z) => [
          String(z.status),
          z.name || 'unbekannt',
          versand.statusOffen.includes(z.status) ? 'ja' : 'nein',
          ...versand.mandanten.map((m) => String(z.proMandant[m] ?? 0)),
          String(z.gesamt),
        ])}
      />
      {b.tabellen.map((t) => <Raster key={t.titel} {...t} />)}
    </main>
  );
}
