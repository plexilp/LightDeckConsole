# MCP-Schnittstelle (KI-Assistent)

LightDeck Console bietet eine Schnittstelle nach dem **Model Context Protocol (MCP)**. Damit kann ein KI-Programm (z. B. Claude Code)
das Projekt lesen, beim Vorbereiten beraten und – mit der Rolle „vorbereiten“ – selbst Szenen, Lieder, Effekte, Abläufe, Gottesdienst-Pläne,
Gruppen und Paletten anlegen. Konzept und Entscheidungen: `KONZEPT-MCP.md`. Umgesetzt sind **Stufe M1 (Lesen)** und **M2 (Anlegen)**.

## Endpunkt
- `POST http://<gerät>:9999/mcp` – MCP-Transport „Streamable HTTP“, JSON-RPC 2.0, Antworten immer als `application/json` (kein SSE).
- `GET /mcp` → 405 (kein Ereignis-Strom), `DELETE /mcp` mit `Mcp-Session-Id` beendet die Sitzung (204).
- Protokoll-Versionen: `2025-11-25`, `2025-06-18`, `2025-03-26` (bei `initialize` ausgehandelt; unbekannte Version → neueste).
  Kopfzeile `MCP-Protocol-Version` wird geprüft (unbekannt → 400). `initialize` vergibt eine `Mcp-Session-Id`; unbekannte
  Sitzungen werden toleriert (z. B. nach einem Neustart).
- Methoden: `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`;
  Benachrichtigungen (`notifications/initialized` …) → 202 ohne Inhalt. Stapel (Batches) werden nicht unterstützt.
- Ab Version 2025-06-18 enthält jedes Werkzeug-Ergebnis zusätzlich `structuredContent` (gleiche Daten wie der Text).
- Server-Code: `lightdeck/server/ldcmcp.cpp` (HTTP, JSON-RPC, Schlüssel), `ldcmcp_tools.cpp` (Lese-Werkzeuge, Umrechnung DMX →
  Farbe/%/Grad), `ldcmcp_write.cpp` (Werkzeuge zum Anlegen), `ldcmcp_core.cpp` (gemeinsamer JS-Kern über QJSEngine),
  `ldcmcp_changes.cpp` (Sicherung, Protokoll, Rückgängig, Markierung).
  Die Werkzeuge lesen über die API v2 (`LdcApi::callInternal`, Rechte eines Gastes) bzw. direkt aus dem Projekt; Schreib-Werkzeuge
  rufen die API v2 mit **Techniker-Rechten** (nie Admin).

## Einschalten, Schlüssel, Rolle
- Standard **aus**: dann antwortet `/mcp` mit 404. Einschalten in ☰ › „Zugang & PINs“ › „🤖 KI-Assistent (MCP)“ (nur Admin).
- **Schlüssel:** „Schlüssel erzeugen“ zeigt ihn **einmal** an (`ldc_…`, 256 Bit Zufall). Gespeichert wird nur sein SHA-256,
  der Vergleich läuft in konstanter Zeit. „Widerrufen“ sperrt sofort. Anmeldung: `Authorization: Bearer <schlüssel>`; fehlt er
  oder ist er falsch → HTTP 401 mit JSON-RPC-Fehler `-32001`.
- **Rolle:** „nur lesen“ (`read`) oder „vorbereiten“ (`prepare`): nur mit „vorbereiten“ erscheinen die Schreib-Werkzeuge in
  `tools/list`, sonst lehnt `tools/call` sie ab (`-32602`).
- Einstellungen liegen in `~/.qlcplus/lightdeck-mcp.json` (neben der Anmeldedatei, Rechte 0600, anderer Ort: `LDC_MCP_FILE`) –
  **nie im Projekt**, also auch nicht in Export oder Sicherung des Projekts. `LDC_MCP_DISABLED=1` schaltet MCP fest ab (Demo-Server).
- API v2 (nur Admin): `mcp.settings.get`, `mcp.settings.set { enabled?, role? }`, `mcp.key.create` (Antwort enthält einmal `key`),
  `mcp.key.revoke`, `mcp.changes.get` (Änderungsprotokoll: `entries` neueste zuerst, `sessions` mit Sicherung),
  `mcp.changes.undo { id }`, `mcp.session.revert { session }`; ab Techniker: `mcp.marks.accept { functions?, songs?, all? }`.
  Ereignis `mcp.change` (Thema `project`) an alle Geräte bei jeder KI-Änderung bzw. Rücknahme.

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

## Werkzeuge zum Anlegen (Stufe M2, nur Rolle „vorbereiten“, `readOnlyHint: false`)
| Werkzeug | Inhalt |
|---|---|
| `create_scene` | Name, Ordner, **Werte je Gruppe** (`color` hex, `intensity` %, `white`/`amber`/`uv` %, `palette`, `pan`/`tilt` Grad, `program` = benannter Bereich), Ausnahmen je Lampe, Ein-/Ausblenden. Gruppen werden als Karten der Szene gesetzt. |
| `update_scene` (destruktiv, idempotent) | Gruppen-/Lampenwerte setzen, `clearGroups`/`clearFixtures`, `removeExceptions` (Lampe wieder wie ihre Gruppe), umbenennen, Ordner, Zeiten. Teil-Szenen von Liedern abgelehnt (→ `update_song`); ist die Szene Basis eines Lieds, werden dessen Teile neu berechnet. |
| `create_song` | Titel, Lied-Ordner, Basis (vorhandene Szene oder `baseValues` je Gruppe → „<Titel> (Basis)“), Teile (`kind`, `name`, `energy` in Stufen à 10 %, `groupEnergy`, `colors`, `channels` nach Rolle, `effects`, `fade`), Reihenfolge. |
| `update_song` (destruktiv) | Titel, Ordner, Basis, Teile ändern/anhängen (`parts`, nach Name/ID), `removeParts`, `order`. |
| `create_effect` | `matrix`: RGB-Muster auf eine Gruppe (Muster nach Name, auch Regenbogen/Farbwelle/Komet/Funkeln), Farben, `stepSeconds`, Eigenschaften, Mischmodus; `movement`: EFX für Moving Heads (Form, `size` %, `cycleSeconds`). |
| `create_cuelist` | Ablauf aus vorhandenen Funktionen mit Notiz, Ein-/Ausblenden, Halten (`null` = wartet auf Weiter). |
| `plan_service` | Liedliste (Text) → Gottesdienst-Ablauf wie der Planer (Lieder aus der Bibliothek, Vorschläge, gespeicherter Plan, gemerkte Stimmungen), optional fehlende Lieder anlegen. |
| `create_group` / `create_palette` | nur wenn nötig; gleiche Lampen bzw. gleiche Werte oder gleicher Name → Fehler mit dem vorhandenen Namen. |
| `rename_function` / `move_to_folder` (idempotent) | nur für KI-Angelegtes, sonst nur mit `confirm: true` (nach Zustimmung des Users); Lied-Funktionen → `update_song`. |
| `delete_function` (destruktiv) | nur, was **diese** Sitzung selbst angelegt hat (und noch markiert ist); sonst Fehler „nur der User kann löschen“. |

Nicht erlaubt (kein Werkzeug): Lampen anlegen/löschen/umadressieren, Zugänge, Updates, Netzwerk, System, Projekt öffnen/ersetzen.
Jede Antwort nennt, was angelegt/geändert wurde (IDs, Namen), `warnings` (z. B. „UV – keine Lampe der Gruppe hat UV“), die
Protokoll-Nummer `change` und `seeIt` (wo man es in LightDeck sieht). Grenzen: 64 Gruppen/Lampen je Szene, 30 Teile, 100 Schritte
Reihenfolge, 200 Ablauf-Schritte, Namen 80 Zeichen, Liedliste 20 000 Zeichen.

**Gemeinsamer Kern (keine zweite Umsetzung):** Die Rechnungen liegen als ES-Module ohne DOM in `web/js/core/`:
`colorcore.js` (Farbe ↔ Kanäle, Farbrad, Weiß/Amber/UV, Bereiche), `scenecore.js` (Werte je Gruppe → Szene wie der Szenen-Editor),
`songcore.js` (Teil-Szenen, Lied in QLC+ abbilden – als Generator, der API-Aufrufe liefert), `plancore.js` (Planer). Die Oberfläche
(`songs.js`, `scenes.js`, `service.js`, `caps.js`, `sim/qxf.js`, `sim/functions.js`) importiert sie; der Server lädt sie mit
QJSEngine (`importModule`) aus dem Web-Ordner und treibt den Generator mit der API v2 – im Browser treibt ihn `await api.call`.
Darum: Sprachumfang von Qt 6.4 (kein Objekt-Spread, kein `||=`, kein `flatMap` …, siehe Kopf von `colorcore.js`). Namen bildet der
Server auf Deutsch („Lied: …“, „Lieder/…“), wie die Oberfläche in der Grundsprache.

## Sicherung, Protokoll, Rückgängig, Markierung
- **Sicherung:** vor der ersten Änderung einer MCP-Sitzung `ki-<Zeit>.json` (wie ☰ › Projekte › Sicherungen, mit dem offenen
  Projekt; in der Liste „🤖 vor KI-Änderung“). Schlägt sie fehl, ändert die KI nichts.
- **Protokoll** (`mcp.changes.get`, im Speicher, höchstens 500 Einträge): Zeit, Sitzung, Programm, Werkzeug, deutsche Kurzbeschreibung
  (die Oberfläche übersetzt sie), angelegte/geänderte Funktionen und Lieder, Notiz. Zusätzlich im Admin-Protokoll (`mcp.change`).
- **Rückgängig je Eintrag** (`mcp.changes.undo`, Admin): Szenen auf die alten Werte/Namen/Ordner/Gruppen, Lied-Einträge auf den alten
  Stand (danach neu berechnet), Plan entfernen und gemerkte Stimmungen zurück, Umbenennen/Verschieben zurück; Angelegtes löschen –
  **nur**, wenn es noch die Markierung genau dieses Eintrags (bzw. bei Lied-Funktionen derselben Sitzung) trägt und die Art stimmt.
  Was ein Mensch übernommen oder geändert hat (oder eine inzwischen neu vergebene Nummer), bleibt und steht in der Notiz.
  `delete_function` ist nicht einzeln rücknehmbar (nur über die Sitzung).
- **Ganze Sitzung** (`mcp.session.revert`, Admin, Rückfrage in der Oberfläche): lädt das Projekt aus der Sitzungs-Sicherung.
- **Markierung** `project.extra` „aiCreated“ `{ functions: { "<id>": { session, client, time, entry } }, songs: { … } }`; 🤖 in
  Auswahlfeldern (`fnselect.js`), Szenen- und Liederliste; „✓ übernehmen“ im Szenen-/Lied-Editor und „✓ Alles übernehmen“ im
  Protokoll entfernen sie, ebenso jede Änderung einer Funktion durch einen Menschen über die API v2 (`scene.values.set`,
  `function.rename`, `chaser.steps.set` …). Nicht im Namen der Funktion.
- **Oberfläche:** ☰ › Zugang & PINs › 🤖 KI-Assistent › „Änderungen durch die KI“ (je Sitzung, neueste zuerst, ↺ je Eintrag,
  ⟲ Sitzung zurücknehmen); Hinweis oben auf allen Geräten bei jeder KI-Änderung.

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

Anlegen (Rolle „vorbereiten“):
```
{"name":"create_scene","arguments":{"name":"Predigt warm","folder":"Szenen/Gottesdienst",
  "groups":[{"group":"Front","color":"#ffd8a0","intensity":75},{"group":"Seiten","color":"#3050ff","intensity":30}]}}
{"name":"create_song","arguments":{"title":"Großer Gott","base":"Predigt warm","parts":[
  {"kind":"verse","name":"Strophe"},{"kind":"chorus","name":"Refrain","energy":2,"colors":[{"group":"Seiten","color":"#ff8800"}]}],
  "order":["Strophe","Refrain","Strophe","Refrain"]}}
```

## Tests
- `lightdeck/tests/mcp.test.mjs` (Lesen) und `mcp_write.test.mjs` (Anlegen: Rechte, Werte wie der Szenen-Editor aus dem
  gemeinsamen Kern, Warnungen, Lied wie Einrichten › Lieder – im Test mit demselben Kern über die API v2 gebaut und verglichen –,
  Effekte, Planer, Duplikate, Löschen nur Eigenes, Sicherung, Protokoll, Rückgängig, Markierung, Sitzung zurücknehmen); beide laufen
  in `lightdeck/dev/test-api.sh` und in der CI vor `api_v2.test.mjs`.
- Browser-Schritte „Zugang › KI-Assistent (MCP)“ und „KI-Assistent (MCP Stufe 2)“ (Hinweis, 🤖, „✓ übernehmen“, Protokoll mit ↺)
  in `web_live.test.mjs`.
- Gegenprobe mit dem offiziellen SDK-Client: `node lightdeck/dev/mcp-sdk-check.mjs` (lädt `@modelcontextprotocol/sdk` nach
  `/tmp/ldc-mcp-sdk`, keine Abhängigkeit des Projekts; ohne eigenen Schlüssel auch ein Schreib-Aufruf mit Rücknahme).

## Nächste Stufen
- **M3 (ansehen):** 2D-Bild vom Server, Text-Beschreibung, 3D-Bild über einen offenen Browser, Licht zum Ansehen (nur mit Schalter).
