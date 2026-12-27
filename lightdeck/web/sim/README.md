# Module aus dem DMX Simulator

Diese Dateien stammen unverändert aus dem **DMX Simulator** (`plexilp/DMXSimulator`, Ordner `public/js`, Stand 0.22.0, Commit `f0130a6`).
Sie berechnen Licht (Farbe, Kegel, Pan/Tilt), zeichnen die Bühne und lesen QLC+-Dateien (`.qxw`, `.qxf`) im Browser.

- **Lizenz:** MIT (siehe `LICENSE` in diesem Ordner). LightDeck Console selbst steht unter Apache-2.0.
- **Ändern:** Möglichst nicht hier, sondern im DMX Simulator, und dann neu übernehmen. Eigene Anpassungen für LightDeck Console liegen
  außerhalb dieses Ordners (`lightdeck/web/js/`).
- **Ergänzungen von LightDeck Console in diesem Ordner** (Apache-2.0, im Kopf der Datei vermerkt): `examples.js`, `exeffects.js` und `rooms.js`
  (Beispielprojekte, Umgebungen); `groups.js` kennt zusätzlich ein Raster je Gruppe (`grid`) für RGB-Muster.
