# Eigene Gerätedateien

Gerätedateien (.qxf) für Lampen, die nicht in der Bibliothek sind. Import in LightDeck: Einrichten › Gerätetypen › Importieren.

- `Eurolite-LED-Theatre-COB-200-WW-CW.qxf` – Eurolite LED Theatre COB 200 WW/CW (Warmweiß/Kaltweiß), 7-Kanal-Modus
- `LightDeck-Smart-Home-Lampe.qxf` – Smart-Home-Lampe (Philips Hue) für den Ausgang „Smart Home“: Modi „Farbe + Weiß“
  (Helligkeit, Rot, Grün, Blau, Farbtemperatur), „nur Weiß“ (Helligkeit, Farbtemperatur), „nur Helligkeit“.
  Muss nicht von Hand importiert werden: Einrichten › Smart Home › „Als Lampen anlegen“ legt ihn selbst an.

Smart-Home-Gerätetypen (Ausgang „Smart Home“, alle mit `<Technical DmxConnector="Smart Home">`) – liegen dem Programm bei
(eingebaut, Einrichten › Gerätetypen › Smart Home) und werden von „Als Lampen anlegen“ (Modus „Automatisch“) selbst gewählt:
- `Philips-Hue-Gradient-Lightstrip.qxf` – Hue Gradient Lightstrip (LCX…): ein Gerät, ein Kopf je Abschnitt (Modi 3–16 Abschnitte,
  Helligkeit + Rot/Grün/Blau je Abschnitt), 2 m, Abstrahlwinkel 120°.
- `Philips-Hue-White-and-Color-Ambiance-E27.qxf` – Hue E27-Birne mit Farbe (LCA…/LCT…), 300°.
- `Philips-Hue-White-Ambiance-E27.qxf` – Hue E27-Birne nur Weiß (LTA…/LTW…), 300°.
- `LightDeck-Smart-Home-Birne.qxf`, `LightDeck-Smart-Home-Leiste.qxf` – allgemeine Birne (300°) und Leiste (2 m, 120°).

Das Aussehen im Raumbild kommt aus `<Physical>` (Lens = Abstrahlwinkel, Dimensions Width = Länge einer Leiste) und der Bauform
(lightdeck/web/sim/smartlamp.js); Bauform, Reichweite, Länge und Drehung je Lampe stehen im Projekt (LightDeck-Abschnitt „simulator“).
QLC+ selbst liest die Dateien ohne Weiteres (nur bekannte Elemente).
