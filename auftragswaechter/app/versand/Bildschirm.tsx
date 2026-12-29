'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { tempoSatz, type VersandDaten } from '@/lib/versand/berechnung';
import { Tempokurve } from './Tempokurve';
import s from './versand.module.css';

/** Länger als ein Server-Abruf dauern darf. */
const ZEITLIMIT_MS = 55_000;

const zahl = (n: number) => n.toLocaleString('de-DE');
const tage = (n: number) => `${zahl(n)} ${n === 1 ? 'Tag' : 'Tage'}`;
const kurz = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;

function Kachel({ titel, wert, art, children }: { titel: string; wert: number; art?: string; children?: ReactNode }) {
  return (
    <section className={`${s.kachel} ${art ?? ''}`}>
      <h2>{titel}</h2>
      <strong>{zahl(wert)}</strong>
      <p>{children}</p>
    </section>
  );
}

export function Bildschirm({ intervallMs, zeitzone }: { intervallMs: number; zeitzone: string }) {
  const [daten, setDaten] = useState<VersandDaten | null>(null);
  const [ausfall, setAusfall] = useState<{ seit: Date; grund: string } | null>(null);

  useEffect(() => {
    let aktiv = true;
    let uhr: ReturnType<typeof setTimeout>;
    let zuletztGut: Date | null = null;
    async function hole() {
      const start = Date.now();
      try {
        const res = await fetch('/api/versand', { cache: 'no-store', signal: AbortSignal.timeout(ZEITLIMIT_MS) });
        const d = await res.json().catch(() => null);
        if (!res.ok || !d?.stand) throw new Error(d?.fehler ?? `Server antwortet mit HTTP ${res.status}`);
        if (!aktiv) return;
        zuletztGut = new Date(d.stand);
        setDaten(d);
        setAusfall(null);
      } catch (e) {
        if (!aktiv) return;
        const grund = e instanceof TypeError ? 'Kein Netz am Bildschirm' : e instanceof DOMException ? 'Keine Antwort' : (e as Error).message.replace(/^\/rest\S*: /, '');
        setAusfall((alt) => ({ seit: alt?.seit ?? zuletztGut ?? new Date(), grund }));
      }
      uhr = setTimeout(hole, Math.max(1000, intervallMs - (Date.now() - start)));
    }
    hole();
    return () => {
      aktiv = false;
      clearTimeout(uhr);
    };
  }, [intervallMs]);

  const zeit = (d: Date | string, sekunden: boolean) =>
    new Date(d).toLocaleTimeString('de-DE', { timeZone: zeitzone, hour: '2-digit', minute: '2-digit', ...(sekunden && { second: '2-digit' }) });

  if (ausfall) {
    return (
      <div className={`${s.voll} ${s.rot}`} role="alert">
        <h1>Keine Verbindung zu Plenty seit {zeit(ausfall.seit, false)}</h1>
        <p>{ausfall.grund}. Neuer Versuch läuft automatisch.</p>
      </div>
    );
  }
  if (!daten) return <div className={s.voll} role="status"><h1>Versand wird geladen</h1></div>;

  const { offen, tempo, ueberfaellig: u, deadlineHeute: d, woche } = daten;
  const gut = (tempo.unterschied ?? 0) >= 0;
  return (
    <div className={s.schirm}>
      <header className={s.kopf}>
        <h1>Versand</h1>
        <span>Offen gesamt: <b>{zahl(offen.gesamt)}</b></span>
        <span className={s.stand}>Stand: {zeit(daten.stand, true)}</span>
      </header>

      <div className={s.reihe}>
        <Kachel titel="Pakete offen" wert={offen.pakete}>noch nicht verschickt</Kachel>
        <Kachel titel="Speditionen offen" wert={offen.speditionen}>mit Selbstabholung</Kachel>
        <Kachel titel="Nicht gefunden" wert={offen.nichtGefunden}>Kommissionierung Fehler</Kachel>
        <Kachel titel="Gerade im Versand" wert={offen.imVersand}>wird gepackt</Kachel>
        <Kachel titel="Heute verschickt" wert={daten.verschicktHeute} art={s.gruen}>
          {tempo.ueblichJetzt === null ? 'kein Vergleich' : `üblich um diese Zeit: ${zahl(Math.round(tempo.ueblichJetzt))}`}
        </Kachel>
      </div>

      <section className={s.diagramm}>
        <h2 className={tempo.unterschied === null ? undefined : gut ? s.textGruen : s.textRot}>
          {tempo.unterschied ? (gut ? '▲ ' : '▼ ') : ''}
          {tempoSatz(tempo.unterschied)}
        </h2>
        <Tempokurve tempo={tempo} gut={gut} />
        <p>
          Diese Woche verschickt: <b>{zahl(woche.diese)}</b> · Vorwoche zur gleichen Zeit: <b>{zahl(woche.vorige)}</b>
        </p>
      </section>

      <div className={s.rechts}>
        <div className={s.paar}>
          <Kachel titel="Überfällig" wert={u.anzahl} art={u.anzahl ? s.rot : undefined}>
            {u.anzahl ? `ältester seit ${tage(u.aeltesterTage)}` : 'nichts liegt'}
          </Kachel>
          <Kachel titel="Muss heute raus" wert={d.gesamt} art={d.gesamt > d.verschickt ? s.gelb : undefined}>
            davon {zahl(d.verschickt)} verschickt
          </Kachel>
        </div>
        <section className={s.liste}>
          <h2>Als Nächstes packen</h2>
          {daten.packliste.length === 0 ? (
            <p>Alles gepackt.</p>
          ) : (
            <table>
              <tbody>
                {daten.packliste.map((z) => (
                  <tr key={z.id}>
                    <th scope="row">{z.id}</th>
                    <td>{z.herkunft}</td>
                    <td>{z.art}</td>
                    <td>
                      <span className={z.lage === 'ueberfaellig' ? s.rot : z.lage === 'heute' ? s.gelb : undefined}>
                        {z.lage === 'heute' ? 'heute' : kurz(z.deadline)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
