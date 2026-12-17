# MCP-Schnittstelle (KI-Assistent)

LightDeck Console bietet eine Schnittstelle nach dem **Model Context Protocol (MCP)**. Damit kann ein KI-Programm (z. B. Claude Code)
das Projekt lesen und beim Vorbereiten beraten. Konzept und Entscheidungen: `KONZEPT-MCP.md`. Umgesetzt ist **Stufe M1 (Lesen)**.

## Endpunkt
- `POST http://<gerät>:9999/mcp` – MCP-Transport „Streamable HTTP“, JSON-RPC 2.0, Antworten immer als `application/json` (kein SSE).
- `GET /mcp` → 405 (kein Ereignis-Strom), `DELETE /mcp` mit `Mcp-Session-Id` beendet die Sitzung (204).
- Protokoll-Versionen: `2025-11-25`, `2025-06-18`, `2025-03-26` (bei `initialize` ausgehandelt; unbekannte Version → neueste).
  Kopfzeile `MCP-Protocol-Version` wird geprüft (unbekannt → 400). `initialize` vergibt eine `Mcp-Session-Id`; unbekannte
  Sitzungen werden toleriert (z. B. nach einem Neustart).
- Methoden: `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`;
  Benachrichtigungen (`notifications/initialized` …) → 202 ohne Inhalt. Stapel (Batches) werden nicht unterstützt.
- Ab Version 2025-06-18 enthält jedes Werkzeug-Ergebnis zusätzlich `structuredContent` (gleiche Daten wie der Text).
- Server-Code: `lightdeck/server/ldcmcp.cpp` (HTTP, JSON-RPC, Schlüssel), `ldcmcp_tools.cpp` (Werkzeuge, Umrechnung DMX → Farbe/%/Grad).
  Die Werkzeuge lesen über die API v2 (`LdcApi::callInternal`, Rechte eines Gastes) bzw. direkt aus dem Projekt.

## Einschalten, Schlüssel, Rolle
- Standard **aus**: dann antwortet `/mcp` mit 404. Einschalten in ☰ › „Zugang & PINs“ › „🤖 KI-Assistent (MCP)“ (nur Admin).
- **Schlüssel:** „Schlüssel erzeugen“ zeigt ihn **einmal** an (`ldc_…`, 256 Bit Zufall). Gespeichert wird nur sein SHA-256,
  der Vergleich läuft in konstanter Zeit. „Widerrufen“ sperrt sofort. Anmeldung: `Authorization: Bearer <schlüssel>`; fehlt er
  oder ist er falsch → HTTP 401 mit JSON-RPC-Fehler `-32001`.
- **Rolle:** „nur lesen“ (`read`) oder „vorbereiten“ (`prepare`, für Stufe M2 gespeichert).
- Einstellungen liegen in `~/.qlcplus/lightdeck-mcp.json` (neben der Anmeldedatei, Rechte 0600, anderer Ort: `LDC_MCP_FILE`) –
  **nie im Projekt**, also auch nicht in Export oder Sicherung des Projekts. `LDC_MCP_DISABLED=1` schaltet MCP fest ab (Demo-Server).
- API v2 (nur Admin): `mcp.settings.get`, `mcp.settings.set { enabled?, role? }`, `mcp.key.create` (Antwort enthält einmal `key`),
  `mcp.key.revoke`, `mcp.changes.get` (Änderungsprotokoll, ab M2).

## Schutz
- **Herkunft:** Browser-Anfragen (mit `Origin`) nur von derselben, lokalen Adresse (wie die Oberfläche, Schutz vor DNS-Rebinding);
  Programme ohne `Origin` sind erlaubt.
- **Größe:** Anfragen bis 1 MB (die HTTP-Schicht bricht größere ab).
- **Begrenzung je Adresse:** 600 Anfragen/Minute; nach 10 falschen Schlüsseln in einer Minute werden weitere falsche Versuche bis zum
  Ende der Minute mit 429 (`Retry-After`) abgewiesen – der richtige Schlüssel geht weiter (sonst könnte jemand hinter demselben
  Proxy/NAT den Assistenten aussperren). Der Schlüssel (256 Bit) ist ohnehin nicht zu erraten.
- **Unverschlüsselt:** im Heimnetz läuft `/mcp` über http – der Schlüssel geht im Klartext durchs Netz. Nur im eigenen Netz
  verwenden; über das Internet nur hinter HTTPS (siehe `HTTPS.md`).
- **Programmname** aus `initialize` wird von Steuerzeichen befreit (landet im Protokoll).
- **Protokoll:** jeder Werkzeug-Aufruf steht in ☰ › „Protokoll & Neustart“ (`mcp.<werkzeug>`, Programm, Dauer, Fehler) – ohne Schlüssel.

## Werkzeuge (Stufe M1, alle `readOnlyHint: true`)
| Werkzeug | Inhalt |
|---|---|
| `get_overview` | Projekt in Kürze: Zählungen, Lampen nach Typ/Modell, Gruppen mit Untergruppen, Paletten, Ordner, Lieder, Raum, was läuft, **Best-Practice-Leitfaden** |
| `list_fixtures` (`type`, `group`, `text`) | Lampen mit Modell/Modus/Adresse, Fähigkeiten (Farben, Dimmer, Pan/Tilt in Grad, Farbrad, Gobos, Programme), Platz im Raum |
| `get_fixture` (`id`/`name`) | alle Kanäle mit Rolle, Kopf und benannten Wertebereichen, Gruppen, Platz |
| `list_groups` | Gruppen mit Lampen, Untergruppen, übergeordneten Gruppen, gemeinsamen Fähigkeiten |
| `list_palettes` (`type`) | Paletten (Farbe hex, Dimmer, Pan/Tilt in Grad …) |
| `list_functions` (`type`, `folder`, `text`, `includeSongParts`, `limit`) | Lieder, Abläufe, übrige Funktionen (wie die Auswahl in der Oberfläche), Lied-Teile gekennzeichnet |
| `get_scene` (`id`/`name`, `detail`) | Werte **je Gruppe** (wo alle Lampen gleich sind: Farbe hex + Helligkeit %, Weiß/Amber/UV %, Pan/Tilt Grad, Farbrad, Gobo, Programme), Abweichungen je Lampe |
| `get_cuelist` (`id`/`name`) | Schritte mit Funktion, Notiz, Ein-/Ausblenden und Halten in s (`null` = wartet auf Weiter), Lied-Ablauf, Planer |
| `get_effect` (`id`/`name`) | RGB-Matrix (Muster, Farben, Eigenschaften, Gruppe, Tempo), EFX (Form, Größe, Lampen), Sammlung |
| `list_songs` (`folder`, `text`) / `get_song` (`id`/`title`) | Lieder: Basis, Teile mit Änderungen (Energie %, Farben je Gruppe, Kanäle, Effekte, Überblendzeit), Reihenfolge |
| `list_service_plans` | Gottesdienst-Pläne mit Punkten und Lichtstimmung |
| `list_layouts` | Layouts mit Seiten, Knöpfen, Reglern, Elementen |
| `get_live_output` | was gerade läuft, Lied, Blackout/Master, Farben je Gruppe/Lampe aus der DMX-Ausgabe |
| `find` (`query`, `kinds`, `limit`) | Suche über Lampen, Gruppen, Funktionen, Lieder (auch Teile), Paletten, Layouts, Pläne |

Ressourcen: `lightdeck://guide` (Leitfaden, Markdown), `lightdeck://overview` (Übersicht, JSON).
Vorlagen (Prompts): `plan_song` („Lied einrichten“: `title`, `mood`, `structure`), `review_project` („Projekt prüfen“).

Die Umrechnung entspricht der Oberfläche (`web/sim/qxf.js` channelRole, `web/js/scenes.js` colorOf): Farbe ohne Helligkeit
(auf den stärksten Kanal normiert), Helligkeit über den Dimmer bzw. den stärksten Farbkanal. `dimmerNotSet: true` heißt: die Lampe
hat einen Dimmer, die Szene setzt ihn aber nicht. Raum: `x` Meter von der Mitte (+ = rechts vom Publikum aus gesehen),
`z` Meter von der Stirnwand (Bühne/Altar) Richtung Publikum, `y` Höhe.

## Beispiele
Claude Code verbinden (Befehl steht fertig in der Oberfläche):
```
claude mcp add --transport http lightdeck http://192.168.1.20:9999/mcp --header "Authorization: Bearer ldc_…"
```
Von Hand:
```
curl -s http://192.168.1.20:9999/mcp -H "Authorization: Bearer ldc_…" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_scene","arguments":{"name":"Blau warm"}}}'
```
Antwort (gekürzt): `{"groups":[{"group":"Alle RGB","fixtures":4,"values":{"color":"#0040ff","intensity":100,"white":0}}],"fixtures":[] …}`

## Tests
- `lightdeck/tests/mcp.test.mjs` (läuft in `lightdeck/dev/test-api.sh` und in der CI vor `api_v2.test.mjs`).
- Browser-Schritt „Zugang › KI-Assistent (MCP)“ in `web_live.test.mjs`.
- Gegenprobe mit dem offiziellen SDK-Client: `node lightdeck/dev/mcp-sdk-check.mjs` (lädt `@modelcontextprotocol/sdk` nach
  `/tmp/ldc-mcp-sdk`, keine Abhängigkeit des Projekts).

## Nächste Stufen
- **M2 (anlegen):** Werkzeuge mit `role: prepare` (`create_scene`, `update_scene`, `create_song` …), automatische Sicherung vor der
  ersten Änderung einer Sitzung, Änderungsprotokoll (`LdcMcp::ChangeEntry`, `mcp.changes.get`), Rückgängig, Markierung „🤖 von KI“.
- **M3 (ansehen):** 2D-Bild vom Server, Text-Beschreibung, 3D-Bild über einen offenen Browser, Licht zum Ansehen (nur mit Schalter).
