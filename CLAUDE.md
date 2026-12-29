@AGENTS.md

# Private OS

Persönliches Dashboard: Next.js auf Vercel, Daten in Supabase. Ein Nutzer, Login per PIN.

## Wenn der Nutzer das Projekt einrichten will

Führe ihn durch [SETUP.md](SETUP.md). Er ist vermutlich kein Entwickler, also erkläre jeden Klick in einfachen Worten.

1. Prüfe zuerst den Stand mit `npm install` und `npm run setup`. `npm run setup` überschreibt nichts.
2. Sprich danach SETUP.md Schritt für Schritt durch. Konten bei Supabase, Vercel und GitHub legt der Nutzer selbst an. Passwörter gibt er selbst ein.
3. Nach jedem Schritt: `npm run check`. Das Skript nennt für jeden Fehler die Lösung.
4. Lass den Nutzer Keys selbst in `.env.local` eintragen. Bitte ihn nicht, Secrets in den Chat zu kopieren.
5. Optionale Funktionen wie WHOOP oder Notion richtest du nur ein, wenn der Nutzer sie will. Die App läuft auch ohne.

## Regeln

- `.env.local` niemals committen, ausgeben oder in den Chat kopieren.
- Nie `GRANT ... TO anon` oder `authenticated` auf das Schema `private` setzen, auch wenn die Supabase-Doku das für eigene Schemas zeigt. Nur `service_role` hat Zugriff.
- Der Supabase-Client läuft nur auf dem Server. Der Secret Key darf nie in Client-Code oder eine `NEXT_PUBLIC_`-Variable.
- Neue Tabelle: in `supabase/setup.sql` ergänzen, Konstante in `lib/db.ts` anlegen.
- Eine Kennzahl wird an genau einer Stelle gerechnet. App, Agent-API und Connector rufen dieselbe Funktion auf, zum Beispiel `habitTotals` in `lib/habits.ts` oder `buildWeekReview` in `lib/agent/domains/week.ts`.
- „Keine Daten“, „nicht erreichbar“ und „null“ sind drei verschiedene Aussagen. Eine fehlende Quelle nie als `0` oder „nichts da“ zeigen.
- Speichern schickt nur die geänderten Felder. Schlägt es fehl, geht die Anzeige zurück und die Meldung ist sichtbar; getippter Text bleibt stehen.
- Oberflächentexte sind Deutsch. Für das Design gilt [STYLE.md](STYLE.md).

## Testen

`.env.local` zeigt auf die echte Datenbank. Schreibende Tests laufen nur gegen die Testumgebung mit erfundenen Daten (Docker nötig).

| Befehl | Zweck |
|---|---|
| `npm run demo` | App mit Testdaten auf http://localhost:3100, PIN in `test/stack/config.mjs` |
| `npm run demo -- seed` | Testdaten zurücksetzen |
| `npm run demo -- down` | Testdatenbank beenden |
| `npm test` | Unit-Tests der Rechenregeln, ohne Docker |
| `npm run test:api` | API- und Connector-Tests, braucht ein laufendes `npm run demo` |

Einen Ausfall stellt der Stub nach: `POST http://127.0.0.1:55331/control` mit `{"down":["notion"]}` oder `["supabase"]`, danach `{"down":[]}`.

## Aufbau

| Ort | Inhalt |
|---|---|
| `app/` | Seiten und API-Routen |
| `components/` | Oberfläche |
| `lib/` | Logik je Bereich, `lib/db.ts` ist die Datenschicht |
| `proxy.ts` | Schützt alle Seiten mit dem PIN-Login |
| `supabase/setup.sql` | Komplette Datenbank |
| `lib/habits.ts` | Die Gewohnheiten, sie sind im Code definiert, samt Quote und Serien |
| `lib/agent/`, `lib/mcp/` | API und Connector für Assistenten, siehe [AGENT_API.md](AGENT_API.md) und [MCP_SERVER.md](MCP_SERVER.md) |
| `test/` | Tests und Testumgebung |
