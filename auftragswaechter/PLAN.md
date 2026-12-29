# Auftragswächter: Plan

Stand: Schritt 2 von 3. Die Abfrage ist gebaut, aber noch nicht gegen das echte System gelaufen.
Alle Schwellen stehen in [`config/regeln.json`](config/regeln.json).

## Abweichungen vom Auftrag

Geprüft gegen die offizielle OpenAPI-Beschreibung von Plenty, nicht gegen euer System.

| Im Auftrag | Problem | Plan |
|---|---|---|
| `GET /rest/orders` | Von Plenty als veraltet markiert, Nachfolger ist `GET /rest/orders/search` | Nachfolger benutzen (`orderTypeId`, `statusId`, `plentyId`, `updatedAt`). In Schritt 2 beide Wege vergleichen |
| Status 3 bis 7.1 | Enthält Status 7, im Plenty-Standard "Warenausgang gebucht". Dort liegen vermutlich alle je versendeten Aufträge | Nur 3 bis 6.99 und zusätzlich 7.1 laden |
| Nur `orderType=1` | Die Regel "Angebot ab Status 3" könnte nie anschlagen | Angebote (Typ 7) getrennt abfragen, nur für diese Regel |
| Datum des letzten Statuswechsels | Steht nicht im Auftrag. `updatedAt` ändert sich bei jeder Bearbeitung | Aus `GET /rest/orders/status-history` lesen |
| Nur Geändertes nachladen | Aufträge, die den Statusbereich verlassen oder gelöscht werden, blieben stehen | Änderungen ohne Statusfilter abfragen, dazu stündlich ein Vollabgleich |

## Aufbau

- Eigene Next.js-App in `auftragswaechter/`, eigenes Vercel-Projekt. Getrennt von
  `projektplanung/`, weil deren Plenty-Benutzer schreiben darf und dieser nur lesen soll.
- Browser → eigene Server-Route → Plenty. Zugangsdaten bleiben auf dem Server.
- Der Plenty-Client kennt nur GET. Einzige Ausnahme ist `POST /rest/login` für das Token.
- Alle Betrachter teilen sich einen Abruf pro Minute, damit mehrere Bildschirme das
  Limit nicht aufbrauchen. Laut Plenty sind es im Tarif Expand 200 Leseabrufe pro Minute
  und 166.000 pro Tag.
- Vercel-Funktionen behalten nichts im Speicher. Ob ein Zwischenspeicher nötig ist oder
  ein kompletter Abruf pro Minute reicht, hängt von der Auftragszahl aus Schritt 2 ab.
- Bei Limit-Überschreitung wartet der Client die Zeit aus `Retry-After` ab.
- Fällt der Abruf aus, ersetzt "Keine Verbindung zu Plenty seit HH:MM" die Liste.
  Das gilt auch, wenn der Browser den eigenen Server nicht erreicht.
- Zeitregeln werden bei jedem Abruf neu gerechnet, auch wenn sich am Auftrag nichts ändert.
- Status ohne eigene Regel sind in der Übersicht unten als "ohne Regel" markiert,
  damit Lücken nicht als "in Ordnung" durchgehen.

## In Schritt 2 am echten System zu prüfen

1. Statusnamen aus `/rest/orders/statuses` gegen die Bedeutungen in den Regeln.
2. Ob die Versandfrist der Marktplätze im Datumstyp 8 ("Estimated shipping date") steht.
3. Ob das Gewicht am Auftrag (Eigenschaft 11) gepflegt ist oder an der Variante.
4. Ob 250 Aufträge pro Seite erlaubt sind. Die Doku nennt nur den Standard 50.
5. Das Format des Links in den Plenty-Auftrag.

## Ablauf

1. **Plan und Schwellen:** freigegeben.
2. **Abfrage und Rohzahlen:** eine Seite mit der Anzahl je Status, Mandant und
   Auftragstyp zum Abgleich mit Plenty (dieser Stand).
3. **Regeln und Oberfläche:** je Regel ein Test "schlägt an" und einer
   "schlägt nicht an", danach Dashboard, Passwortschutz und README.

## Für Schritt 2 nötig

Ein neuer Plenty-API-Benutzer nur mit Leserechten auf Aufträge, Auftragsstatus,
Statushistorie, Bestände, Artikel und Versandprofile. Die Zugangsdaten kommen als
Umgebungsvariablen ins Vercel-Projekt, nicht in den Chat und nicht ins Repository:
`PLENTY_BASE_URL`, `PLENTY_USER`, `PLENTY_PASSWORD`, `DASHBOARD_PASSWORT`.
