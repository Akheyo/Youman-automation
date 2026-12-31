# Auftragswächter

Live-Dashboard für PlentyONE, nur lesend. Zeigt ausschließlich Aufträge, bei denen etwas
nicht stimmt. Ist alles in Ordnung, ist die Seite leer und grün.

- `/` Dashboard, aktualisiert sich jede Minute. `/?wer=Ludger` zeigt nur dessen Fälle
- `/versand` Bildschirm fürs Lager, siehe unten
- `/rohzahlen` Anzahl je Status und Mandant, dazu technische Prüfungen der Schnittstelle

Fällt Plenty aus, ersetzt eine rote Meldung die ganze Seite. Kann eine Regel nicht geprüft
werden, weil Plenty eine Angabe nicht liefert, steht das unten auf der Seite.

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

## Regeln

Alle Schwellen, Zuständigen und Texte stehen in [config/regeln.json](config/regeln.json).
Mit `"aktiv": false` lässt sich eine Regel abschalten.

| Meldung | Status | Bedingung | Schwelle | Farbe | Zuständig |
|---|---|---|---|---|---|
| Zahlung überfällig | 3 | nicht voll bezahlt | länger als 14 tage | gelb | Stephanie |
| Hängt in Status 3.2 | 3.2 |  | länger als 7 tage | gelb | Stephanie |
| Drohung rechtliche Schritte, nichts passiert | 3.3 |  | länger als 7 tage | gelb | Stephanie |
| Überbezahlt | 3.4 |  | sofort | gelb | Stephanie |
| Bezahlt, aber nicht weitergeschaltet | 3 | voll bezahlt | sofort | rot | Stephanie |
| Angebot im Auftragsablauf | Angebote, ab 3 |  | sofort | rot | Max |
| Automatik hängt | 4, 5 |  | länger als 60 minuten | rot | Max |
| Paket liegt zu lange | 5.5 |  | länger als 1 werktage | gelb | Ludger |
| Spedition oder Abholung liegt zu lange | 5.6 |  | länger als 1 werktage | gelb | Etienne |
| Hängt in der Kommissionierung | 5.7 |  | länger als 4 stunden | gelb | Ludger |
| Fehler in der Kommissionierung | 5.8 |  | sofort | rot | Ludger |
| Nur angezahlt | 5.9 |  | länger als 14 tage | gelb | Stephanie |
| Im Versand ohne Warenausgang | 6 |  | länger als 1 werktage | rot | Ludger |
| Spedition nicht angemeldet | 6.2 |  | länger als 2 werktage | gelb | Etienne |
| Spedition hat nicht abgeholt | 6.3 |  | länger als 5 werktage | gelb | Etienne |
| Paketdienst hängt | 6.5 |  | länger als 2 werktage | gelb | Ludger |
| Verschickt, aber nicht bezahlt | 7.1 |  | sofort | rot | Stephanie |
| Bezahlt, aber kein Bestand | ab 3 bis unter 7 | bezahlt, physischer Bestand im Lager der Position kleiner als bestellt | sofort | rot | Max |
| Versandprofil oder Gewicht fehlt | ab 3 bis unter 7 | bezahlt, Versandprofil oder Gewicht fehlt | sofort | gelb | Max |
| Versandfrist läuft ab | ab 3 bis unter 7 | Herkunft ist ein Marktplatz aus `marktplaetze` | weniger als 24 Stunden bis zur Frist | rot | Ludger |

Werktage sind Montag bis Freitag ohne Feiertage in NRW. Betriebsferien kommen als
`"JJJJ-MM-TT"` in `zusaetzlichFrei`. Ein Werktag zählt 24 Stunden: Freitag 16 Uhr bis Montag
16 Uhr ist genau einer. Minuten, Stunden und Tage laufen auch nachts und am Wochenende.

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
`PLENTY_BASE_URL=http://localhost:4010` setzen. Die Daten sind erfunden.

Prüfen: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
