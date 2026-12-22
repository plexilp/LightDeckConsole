# Konzept: Smart-Home-Lampen als Ausgang (Philips Hue, später Zigbee/WLED)

Stand 2026-12-22 – **nur Konzept, noch nichts freigegeben.** Gebaut wird erst, was der User ausdrücklich freigibt.
Testen kann der User mit **Philips Hue** (Bridge + Lampen); Zigbee2MQTT/Home Assistant und WLED hat er nicht.

## 1. Ziel
Smart-Home-Lampen sollen sich in LightDeck Console wie normale Scheinwerfer verhalten: in Szenen, Liedern, Abläufen,
Layouts, Raumbild und Vorschau – ohne Sonderwege. Gedacht für Stimmungen, Farben und ruhige Übergänge (Wohnzimmer,
Gemeindesaal, Foyer, Deko neben der Bühne), nicht für schnelle Lauflichter oder Strobe.

## 2. Grundsatz: Licht immer über QLC+
Wie beim DMX Simulator: Das Pult steuert nur QLC+. Die Smart-Home-Lampen liegen in einem **eigenen Universe**; ein
**Ausgang „Smart Home“** liest die Werte dieses Universe (wie USB-DMX oder Art-Net) und übersetzt sie in Befehle an die
Lampen. Damit ändert sich an Szenen, Engine und Weboberfläche nichts.

```
Szenen/Abläufe/Fader ──► QLC+ (Universe 3 „Smart Home“) ──► Ausgang „Smart Home“ ──► Hue-Bridge ──► Lampen
```

## 3. Was heute schon geht (ohne Umbau)
- **WLED** (ESP32-LED-Streifen) versteht Art-Net und sACN (E1.31) direkt: Ausgang des Universe auf Art-Net/sACN stellen,
  in WLED „Sync → DMX“ einschalten, Startadresse eintragen. → nur eine Anleitung in `ANLEITUNG.md` (Stufe H1).
- Fremde Brücken (z. B. Art-Net → Hue) laufen außerhalb von LightDeck – nicht empfohlen, aber möglich.

## 4. Technik je System
| System | Weg | Tempo (Richtwert, vor dem Bau prüfen) | Bemerkung |
|---|---|---|---|
| **Philips Hue** | **Entertainment-API** (CLIP v2): Stream per DTLS 1.2 (PSK, UDP 2100) an die Bridge | ca. 25 Bilder/s, begrenzte Lampenzahl je Entertainment-Bereich | der richtige Weg; Kopplung per Link-Knopf liefert Benutzer-Schlüssel + Client-Key; Lampen müssen in einem Entertainment-Bereich (Hue-App) sein |
| Hue (Fallback) | normale REST-API (`/clip/v2/resource/light`) | nur wenige Befehle/s für alle Lampen | für Bridges/Lampen ohne Entertainment; nur Änderungen senden, mit Übergangszeit |
| Zigbee allgemein (IKEA, Tuya, Aqara …) | **Zigbee2MQTT** über MQTT oder **Home Assistant** (WebSocket-API) | wenige Änderungen/s je Lampe, Zigbee-Netz begrenzt | Übergangszeit an die Lampe geben statt viele Zwischenschritte |
| WLED | Art-Net/sACN (schon da) | schnell | siehe 3. |
| LIFX/Nanoleaf/Govee/Shelly | jeweils eigenes LAN-Protokoll | unterschiedlich | nur bei Bedarf (H3) |

## 5. Bausteine
1. **Gerätetyp „Smart-Home-Lampe“** (`lightdeck/geraete/`): Modi „Farbe + Weiß“ (Dimmer, Rot, Grün, Blau, Farbtemperatur)
   und „nur Weiß“ (Dimmer, Farbtemperatur) und „nur Helligkeit“. So zeigen Raumbild, Farbwähler und Vorschau die Lampe richtig.
2. **Ausgang „Smart Home“** als **eigenes QLC+-Ausgangs-Plugin** in `plugins/smarthome/` (neuer Ordner, nach dem Muster von
   `plugins/artnet` / `E1.31`): erscheint in Einrichten › DMX & Eingänge in der Ausgangs-Auswahl wie USB-DMX oder Art-Net.
   - nimmt die 512 Werte des Universe, rechnet je zugeordneter Lampe RGB/CT/Helligkeit → Hue-Farbe (xy + Helligkeit) um,
   - sendet nur bei Änderungen, mit fester Höchstrate je System, im Hue-Entertainment-Stream gleichmäßig,
   - Qt-Netzwerk: DTLS mit PSK über `QDtls` (Qt 6, OpenSSL) – **erste Aufgabe: auf Pi (bookworm/trixie), Docker und Windows
     prüfen, ob das geht**; sonst Plan B: kleiner Brücken-Dienst im LightDeck-Server.
   - Alternative ohne Plugin: Modul im LightDeck-Server, das die Ausgabe des Universe abgreift. Nachteil: taucht nicht in der
     normalen Ausgangs-Auswahl auf. → Empfehlung: **Plugin**.
3. **Einrichten › Smart Home** (Weboberfläche, API v2 `smarthome.*`):
   - Hue-Bridge im Netz finden (mDNS `_hue._tcp`, ersatzweise IP eingeben – keine Cloud-Suche nötig),
   - „Knopf auf der Bridge drücken“ → koppeln, Schlüssel nur im Projekt-/Server-Speicher, nie im Browser/Export,
   - Entertainment-Bereich wählen, Lampen auflisten, **„Als Lampen anlegen“**: legt je Hue-Lampe eine Smart-Home-Lampe mit
     fortlaufender Adresse im Smart-Home-Universe an (Name aus Hue übernommen),
   - Status: verbunden / Stream läuft / Bridge nicht erreichbar; Test-Knopf „alle kurz blinken“.
4. **Sicherheit:** Schlüssel wie Passwörter behandeln (nur Server, Datei-Rechte 600, nicht im `.qxw`-Export, nicht in MCP-Antworten);
   nur Geräte im lokalen Netz; Sicherheitsprüfung vor dem Merge wie üblich.
5. **Tests:** Hue-Bridge-Attrappe (kleiner Test-Server für REST + DTLS-Empfang) in den API-Tests; Umrechnung RGB/CT → xy als
   reine Funktion mit Unit-Tests; Browser-Test der Einrichten-Seite (Handy/Tablet/PC).

## 6. Grenzen (dem User so erklären)
- Smart-Home-Lampen reagieren mit Verzögerung (je nach System 50–300 ms) und können keine schnellen Effekte.
- Hue-Entertainment belegt die Lampen, solange der Stream läuft; die Hue-App/Automationen übernehmen erst danach wieder.
- Farben sehen je Lampe anders aus als bei DMX-Scheinwerfern (Farbraum der Lampe).

## 7. Stufen (zur Freigabe)
- **H1 – Philips Hue:** Gerätetyp, Plugin mit Hue-Entertainment, Einrichten › Smart Home (Suchen, Koppeln, Lampen anlegen,
  Status, Test), WLED-Anleitung. Vorher Machbarkeit `QDtls`+PSK auf allen Zielen prüfen.
- **H2 – Zigbee2MQTT / Home Assistant:** zweiter Weg im selben Plugin (MQTT bzw. HA-WebSocket), Übergangszeit statt Zwischenschritte.
  Kann der User nicht selbst testen → nur mit Attrappe/Testserver.
- **H3 – weitere WLAN-Lampen** (LIFX, Nanoleaf, Govee, Shelly) nur auf Nachfrage.

## 8. Offene Fragen an den User
1. H1 so bauen? (Hue Entertainment als Hauptweg, REST nur als Notlösung)
2. Soll der Hue-Stream nur laufen, solange im Smart-Home-Universe etwas an ist (Lampen danach wieder für die Hue-App frei),
   oder immer, solange LightDeck läuft?
3. H2 trotz fehlender Testmöglichkeit mit einplanen oder erst, wenn jemand danach fragt?
