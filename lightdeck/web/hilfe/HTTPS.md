# LightDeck Console über HTTPS

LightDeck Console selbst spricht nur HTTP (Port 9999). Im eigenen WLAN reicht das meist.
HTTPS lohnt sich in diesen Fällen:

- **Sprachbefehle per Mikrofon** (🎤) und **„Link kopieren“**. Browser erlauben beides nur über HTTPS
  (oder direkt am Gerät über `localhost`). Ohne HTTPS gehen Befehle trotzdem als Text.
- **Farbe mit der Kamera** (Farbauswahl › 📷 Kamera). Ohne HTTPS geht dort „🖼 Bild“ bzw. „📸 Foto“.
- Das WLAN ist **nicht vertrauenswürdig**, z. B. ein offenes Gäste-WLAN. Passwörter und PINs gehen sonst unverschlüsselt durchs Netz.

Am einfachsten setzt man **Caddy** als Vermittler (Reverse Proxy) davor. Caddy erzeugt die Zertifikate selbst.

## 1. Caddy installieren (Raspberry Pi OS / Debian 12)

```sh
sudo apt install caddy
```

## 2. `/etc/caddy/Caddyfile`

Statt `raspberrypi` den Namen des Pi eintragen (`hostname`), statt der IP seine feste Adresse im WLAN:

```
raspberrypi.local, 192.168.1.50 {
    tls internal
    reverse_proxy 127.0.0.1:9999
}
```

Danach: `sudo systemctl reload caddy`. Die Oberfläche ist dann unter `https://raspberrypi.local/app/` erreichbar.

Hinweise zur Konfiguration:

- `tls internal` bedeutet: Caddy ist seine eigene Zertifizierungsstelle. Für Geräte nur im lokalen Netz geht es nicht anders,
  denn öffentliche Zertifikate (Let's Encrypt) bekommt nur eine aus dem Internet erreichbare Domain.
- Den `Host`-Kopf und WebSockets reicht Caddy von selbst richtig weiter. Die Herkunftsprüfung von LightDeck Console (Origin) passt damit.
- **WebSocket hinter Caddy:** Caddy reicht die Verbindung ohne Zeitlimit durch, LightDeck sendet alle 5 s ein Lebenszeichen (Ping) – das passt auch zu Proxys mit 60 s Leerlauf-Grenze. Ein `reload` von Caddy trennt aber alle offenen Verbindungen (die Geräte verbinden sich nach 1–2 s neu). Wer das vermeiden will, ergänzt im Block `reverse_proxy … { }` die Zeile `stream_close_delay 5m` (Caddy ab 2.7).
- Erreichbar unter einem **eigenen Domainnamen** (z. B. `licht.meinekirche.de`)? Dann diesen Namen freigeben, sonst lehnt
  LightDeck Console Browser-Verbindungen ab (Schutz vor DNS-Rebinding): in `/etc/default/lightdeck-console`
  `LDC_ALLOWED_HOSTS=licht.meinekirche.de` eintragen (mehrere mit Komma). IP-Adressen, `localhost`, Namen ohne Punkt
  und lokale Endungen wie `.local`, `.lan` oder `.fritz.box` gehen immer.

## 3. Zertifikat auf Handys und Tablets einmal bestätigen

Bei `tls internal` kennen die Geräte Caddys Zertifizierungsstelle zunächst nicht und warnen. Zwei Wege:

- **Einfach:** Die Warnung im Browser einmal bestätigen („Trotzdem fortfahren“). Das Mikrofon funktioniert danach in
  Chrome/Android meist. Safari auf dem iPhone verlangt dagegen den sauberen Weg.
- **Sauber:** Das Stammzertifikat auf den Geräten installieren. Es liegt auf dem Pi unter
  `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`.
  - **Android:** Einstellungen › Sicherheit › Verschlüsselung › Zertifikat installieren (CA).
  - **iPhone/iPad:** Datei öffnen, Profil installieren, dann unter Einstellungen › Allgemein › Info › Zertifikatsvertrauenseinstellungen einschalten.

## 4. Optional: HTTP von außen sperren

Wer nur noch HTTPS möchte, lässt LightDeck Console auf Port 9999 nur lokal erreichbar. Dafür zum Beispiel mit der Firewall
(`sudo ufw allow 443/tcp`, `sudo ufw deny 9999/tcp`) den Port von außen sperren. Caddy erreicht ihn weiter über `127.0.0.1`.
Für den QR-Code im Menü dann die HTTPS-Adresse öffnen: Er zeigt immer die Adresse, mit der die Seite gerade geöffnet ist.

## Docker

Im Docker-Betrieb (siehe `lightdeck/docker/`) ist der Port schon nur an `127.0.0.1:9060` gebunden. Ein Caddy (oder ein anderer
Reverse Proxy) auf dem Host leitet weiter, z. B. `reverse_proxy 127.0.0.1:9060`. Mit einer echten Domain bekommt man dort
auch ein öffentliches Zertifikat.
