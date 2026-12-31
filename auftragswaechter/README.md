# Auftragswächter

Zeigt auffällige PlentyONE-Aufträge, nur lesend. Aktueller Stand: **Schritt 2 von 3**.
Es gibt die Seite mit den Rohzahlen je Status, noch keine Regeln und keine Live-Anzeige.
Hintergrund und nächste Schritte stehen in [PLAN.md](PLAN.md), alle Schwellen in
[config/regeln.json](config/regeln.json).

## Einrichtung auf Vercel

1. In Plenty einen eigenen API-Benutzer anlegen, nur mit Leserechten auf Aufträge,
   Auftragsstatus, Statushistorie, Bestände, Artikel und Versandprofile.
2. In Vercel ein neues Projekt aus diesem Repository anlegen, **Root Directory**:
   `auftragswaechter`.
3. Umgebungsvariablen eintragen, für Production und Preview:

| Variable | Inhalt |
|---|---|
| `PLENTY_BASE_URL` | Adresse des Plenty-Systems, ohne `/rest` |
| `PLENTY_USER` | der neue API-Benutzer |
| `PLENTY_PASSWORD` | dessen Passwort |
| `DASHBOARD_PASSWORT` | frei wählbar, schützt die Seite. Fehlt es, bleibt sie gesperrt |

4. Deployen und die Seite öffnen. Der Benutzername in der Passwortabfrage ist egal.

## Rohzahlen gegen Plenty prüfen

In Plenty die Auftragssuche nach Auftragstyp "Auftrag", Status und Mandant filtern und mit
der Tabelle vergleichen. Kleine Abweichungen entstehen, wenn sich Aufträge zwischen beiden
Abfragen bewegen; dann "Neu abfragen". Unter "Prüfungen" steht, ob alles vollständig geladen
wurde und welche Felder für die Regeln vorhanden sind.

## Versand-Bildschirm

`/versand` läuft auf dem Fernseher im Lager: eine Seite ohne Scrollen, aktualisiert sich alle 20 Sekunden.
Alles Einstellbare steht in [config/versand.json](config/versand.json).

| Anzeige | Woher |
|---|---|
| Pakete, Speditionen, Nicht gefunden, Gerade im Versand | Anzahl je Auftragsstatus (`kacheln`) |
| Heute verschickt, Tempokurve | Status ab 7 mit Warenausgang (Datumstyp 5) an diesem Tag |
| Üblich | Durchschnitt der letzten 4 gleichen Wochentage, ohne Feiertage |
| Deadline | Zahlungseingang (Datumstyp 3) plus `werktageNachZahlung`, Feiertage NRW ausgenommen |
| Ohne Frist | Status in `ohneFristStatus` (5.6 Spedition/Selbstabholung) zählt weder als überfällig noch bei „Muss heute raus“ |
| Marktplatz-Frist | Datumstyp 8, falls gefüllt. Stand 29.12.2026 war er bei eBay, Amazon und Kaufland leer, dann gilt die Regel darüber |
| Alte Aufträge | Zahlung (sonst Anlage) älter als `ignoriereAelterAlsTage`: zählen nirgends mit |

Aufträge ohne Zahlungseingang zählen in den Kacheln mit, haben aber keine Deadline.
Bei Ausfall steht groß "Keine Verbindung zu Plenty seit HH:MM", alte Zahlen verschwinden.
Nach einer Veröffentlichung lädt sich der Bildschirm selbst neu.

## Entwicklung

`npm install`, `.env.example` nach `.env.local` kopieren, `npm run dev` (Port 3002).

Ohne echtes Plenty: `npm run plenty-attrappe` starten und
`PLENTY_BASE_URL=http://localhost:4010` setzen. Die Daten sind erfunden, der erste Abruf
läuft absichtlich ins Limit und das Leserecht für Bestände fehlt absichtlich.

Prüfen: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
