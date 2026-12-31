'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Antwort } from '@/lib/dienst';
import type { Regel } from '@/lib/konfig';
import type { Auffaellig, Stand } from '@/lib/stand';
import s from './dashboard.module.css';

interface Props {
  regeln: Array<Pick<Regel, 'id' | 'titel' | 'stufe' | 'zustaendig'>>;
  personen: string[];
  intervall: number;
  ausfallNach: number;
}

const ZUERST = 3;
const uhr = (ms: number, sekunden = false) =>
  new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', ...(sekunden && { second: '2-digit' }) });
const datum = (ms: number) =>
  new Date(ms).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' });
const geld = (a: Auffaellig) =>
  a.betrag === null ? '' : a.betrag.toLocaleString('de-DE', { style: 'currency', currency: a.waehrung });
const auftraege = (n: number) => `${n} ${n === 1 ? 'Auftrag' : 'Aufträge'}`;

function Gruppe({ regel, liste }: { regel: Props['regeln'][number]; liste: Auffaellig[] }) {
  const [alle, setAlle] = useState(false);
  const sichtbar = alle ? liste : liste.slice(0, ZUERST);
  return (
    <section className={`${s.gruppe} ${s[regel.stufe]}`}>
      <header className={s.gruppenkopf}>
        <span className={s.anzahl}>{liste.length}</span>
        <h2>{regel.titel}</h2>
        <span className={s.person}>{regel.zustaendig}</span>
      </header>
      <ul>
        {sichtbar.map((a) => (
          <li key={a.id}>
            <a href={a.link} target="_blank" rel="noreferrer" className={s.nummer}>{a.id}</a>
            <div className={s.mitte}>
              <strong>{a.kunde || 'Kunde unbekannt'}</strong>
              <span>{a.befunde.find((b) => b.regel === regel.id)!.satz}</span>
            </div>
            <div className={s.rechts}>
              <strong>{geld(a)}</strong>
              <span>{a.statusName}{a.seit !== null && ` · seit ${datum(a.seit)}`}</span>
            </div>
          </li>
        ))}
      </ul>
      {liste.length > ZUERST && (
        <button type="button" className={s.mehr} onClick={() => setAlle(!alle)} aria-expanded={alle}>
          {alle ? 'Weniger anzeigen' : `Alle ${liste.length} anzeigen`}
        </button>
      )}
    </section>
  );
}

export default function Dashboard({ regeln, personen, intervall, ausfallNach }: Props) {
  const [stand, setStand] = useState<Stand | null>(null);
  const [fehler, setFehler] = useState<{ text: string; seit: number } | null>(null);
  const [person, setPerson] = useState('');
  const [jetzt, setJetzt] = useState(0);
  const erfolg = useRef<number | null>(null);
  const laeuft = useRef(false);

  const lade = useCallback(async (): Promise<boolean> => {
    if (laeuft.current) return true;
    laeuft.current = true;
    let text = 'Der Server des Auftragswächters antwortet nicht.';
    try {
      const res = await fetch('/api/stand', { cache: 'no-store', signal: AbortSignal.timeout(70_000) });
      const a = (await res.json().catch(() => null)) as Antwort | null;
      if (a && 'stand' in a) {
        erfolg.current = a.stand.stand;
        setStand(a.stand);
        setFehler(null);
        return true;
      }
      if (a && 'fehler' in a) {
        text = a.fehler;
        erfolg.current ??= a.letzterErfolg;
      }
    } catch {
      // Text oben gilt.
    } finally {
      laeuft.current = false;
    }
    setFehler((f) => ({ text, seit: f?.seit ?? erfolg.current ?? Date.now() }));
    return false;
  }, []);

  useEffect(() => {
    setPerson(new URLSearchParams(location.search).get('wer') ?? '');
    let timer: ReturnType<typeof setTimeout>;
    let ende = false;
    const runde = async () => {
      clearTimeout(timer);
      const ok = await lade();
      if (!ende) {
        clearTimeout(timer);
        timer = setTimeout(runde, (ok ? intervall : 15) * 1000);
      }
    };
    // Nach Ruhezustand oder Tabwechsel sofort nachfragen, Browser bremsen Zeitgeber im Hintergrund.
    const sichtbar = () => document.visibilityState === 'visible' && Date.now() - (erfolg.current ?? 0) > intervall * 1000 && runde();
    document.addEventListener('visibilitychange', sichtbar);
    const takt = setInterval(() => setJetzt(Date.now()), 1000);
    runde();
    return () => {
      ende = true;
      clearTimeout(timer);
      clearInterval(takt);
      document.removeEventListener('visibilitychange', sichtbar);
    };
  }, [lade, intervall]);

  const waehle = (p: string) => {
    setPerson(p);
    history.replaceState(null, '', p ? `?wer=${encodeURIComponent(p)}` : location.pathname);
  };

  const kritisch = (a: Auffaellig) => a.befunde.some((b) => b.stufe === 'kritisch');
  const rot = stand?.auffaellig.filter(kritisch).length ?? 0;
  useEffect(() => {
    document.title = fehler ? 'Keine Verbindung' : stand ? `${rot ? `(${rot}) ` : ''}Auftragswächter` : 'Auftragswächter';
  }, [fehler, stand, rot]);

  const veraltet = stand !== null && jetzt - stand.stand > ausfallNach * 1000;
  if (fehler || veraltet) {
    return (
      <main className={`${s.voll} ${s.ausfall}`} role="alert">
        <h1>Keine Verbindung zu Plenty seit {uhr(fehler?.seit ?? stand!.stand)}</h1>
        <p>{fehler?.text ?? 'Es kommen keine neuen Daten an.'}</p>
        <p>Es wird automatisch weiter versucht.</p>
      </main>
    );
  }
  if (!stand) {
    return (
      <main className={s.voll} role="status">
        <h1>Aufträge werden geladen</h1>
        <p>Das dauert beim ersten Mal bis zu einer Minute.</p>
      </main>
    );
  }

  const fuer = (a: Auffaellig, p: string) => !p || a.befunde.some((b) => b.zustaendig === p);
  const rang = { kritisch: 0, pruefen: 1 };
  const gruppen = regeln
    .filter((r) => !person || r.zustaendig === person)
    .map((regel) => ({ regel, liste: stand.auffaellig.filter((a) => a.befunde.some((b) => b.regel === regel.id)) }))
    .filter((g) => g.liste.length > 0)
    .sort((a, b) => rang[a.regel.stufe] - rang[b.regel.stufe]);

  return (
    <main className={s.seite}>
      <header className={s.kopf}>
        <h1>Auftragswächter</h1>
        <p className={s.live}><span className={s.punkt} aria-hidden /> Live · Stand: {uhr(stand.stand, true)}</p>
      </header>

      <dl className={s.kacheln}>
        <div className={`${s.kachel} ${s.kritisch}`}><dt>Kritisch</dt><dd>{rot}</dd></div>
        <div className={`${s.kachel} ${s.pruefen}`}><dt>Prüfen</dt><dd>{stand.auffaellig.length - rot}</dd></div>
        <div className={`${s.kachel} ${s.gut}`}><dt>In Ordnung</dt><dd>{stand.inOrdnung}</dd></div>
      </dl>
      {stand.laedt > 0 && <p className={s.hinweis}>{auftraege(stand.laedt)} werden noch geprüft, das Ergebnis kommt in den nächsten Minuten.</p>}

      <nav className={s.filter} aria-label="Nach Zuständigem filtern">
        {['', ...personen].map((p) => (
          <button key={p} type="button" aria-pressed={person === p} onClick={() => waehle(p)}>
            {p || 'Alle'} <span>{stand.auffaellig.filter((a) => fuer(a, p)).length}</span>
          </button>
        ))}
      </nav>

      {gruppen.length > 0 ? (
        <div className={s.gruppen}>{gruppen.map((g) => <Gruppe key={g.regel.id} {...g} />)}</div>
      ) : stand.laedt > 0 ? null : (
        <div className={s.leer}>
          <h2>Alles in Ordnung</h2>
          <p>{person ? `Für ${person} ist nichts offen.` : `Alle ${auftraege(stand.gesamt)} laufen wie geplant.`}</p>
        </div>
      )}

      <details className={s.unten}>
        <summary>Alle Aufträge je Status</summary>
        <ul>
          {stand.status.map((x) => (
            <li key={x.status}><span>{x.name}{x.ohneRegel && <em>ohne Regel</em>}</span><strong>{x.anzahl}</strong></li>
          ))}
        </ul>
      </details>
      {(stand.unpruefbar.length > 0 || stand.hinweise.length > 0) && (
        <details className={s.unten}>
          <summary>Was gerade nicht geprüft werden kann</summary>
          <ul>
            {stand.unpruefbar.map((x) => (
              <li key={x.regel + x.grund}><span>{x.regel}: {x.grund}</span><strong>{x.anzahl}</strong></li>
            ))}
            {stand.hinweise.map((h) => <li key={h}><span>{h}</span></li>)}
          </ul>
          <a href="/rohzahlen">Rohzahlen und Prüfungen öffnen</a>
        </details>
      )}
    </main>
  );
}
