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

## Versand-Dashboard (in Vorbereitung)

`/versand/pruefung` zeigt nur lesend, welche Datumsfelder, Herkünfte und Versandprofile in Plenty
gefüllt sind, dazu die Rohzahlen je Status. Kundendaten erscheinen dort nicht. Auf dieser Grundlage
werden Berechnung und Bildschirm gebaut. Einstellungen: [config/versand.json](config/versand.json).

## Entwicklung

`npm install`, `.env.example` nach `.env.local` kopieren, `npm run dev` (Port 3002).

Ohne echtes Plenty: `npm run plenty-attrappe` starten und
`PLENTY_BASE_URL=http://localhost:4010` setzen. Die Daten sind erfunden, der erste Abruf
läuft absichtlich ins Limit und das Leserecht für Bestände fehlt absichtlich.

Prüfen: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
