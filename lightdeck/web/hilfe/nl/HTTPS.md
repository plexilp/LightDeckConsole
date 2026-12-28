# LightDeck Console via HTTPS

LightDeck Console spreekt zelf alleen HTTP (poort 9999). In je eigen wifi is dat meestal genoeg.
HTTPS is de moeite waard in deze gevallen:

- **Spraakopdrachten via de microfoon** (🎤) en **“Link kopiëren”**. Browsers staan beide alleen toe via HTTPS
  (of direct op het apparaat via `localhost`). Zonder HTTPS werken opdrachten nog steeds als tekst.
- **Kleur met de camera** (kleurkiezer › 📷 Camera). Zonder HTTPS werkt daar „🖼 Afbeelding” of „📸 Foto”.
- Het wifi is **niet betrouwbaar**, bijv. een open gastennetwerk. Wachtwoorden en PIN’s gaan anders onversleuteld over het netwerk.

Het eenvoudigst zet je **Caddy** ervoor als tussenschakel (reverse proxy). Caddy maakt de certificaten zelf aan.

## 1. Caddy installeren (Raspberry Pi OS / Debian 12)

```sh
sudo apt install caddy
```

## 2. `/etc/caddy/Caddyfile`

Vul in plaats van `raspberrypi` de naam van de Pi in (`hostname`) en in plaats van het IP-adres zijn vaste adres in het wifi:

```
raspberrypi.local, 192.168.1.50 {
    tls internal
    reverse_proxy 127.0.0.1:9999
}
```

Daarna: `sudo systemctl reload caddy`. De interface is dan bereikbaar via `https://raspberrypi.local/app/`.

Opmerkingen bij de configuratie:

- `tls internal` betekent: Caddy is zijn eigen certificeringsinstantie. Voor apparaten die alleen in het lokale netwerk staan kan het niet anders,
  want openbare certificaten (Let's Encrypt) krijgt alleen een domein dat vanaf internet bereikbaar is.
- De `Host`-header en WebSockets geeft Caddy zelf goed door. De herkomstcontrole van LightDeck Console (Origin) klopt daarmee.
- **WebSocket achter Caddy:** Caddy geeft de verbinding zonder tijdslimiet door en LightDeck stuurt elke 5 s een levensteken (ping) – dat past ook bij proxy's met een inactiviteitsgrens van 60 s. Een `reload` van Caddy verbreekt echter alle open verbindingen (apparaten verbinden na 1–2 s opnieuw). Wil je dat vermijden, voeg dan in het blok `reverse_proxy … { }` de regel `stream_close_delay 5m` toe (Caddy vanaf 2.7).
- Bereikbaar onder een **eigen domeinnaam** (bijv. `licht.mijnkerk.nl`)? Geef die naam dan vrij, anders weigert
  LightDeck Console browserverbindingen (bescherming tegen DNS-rebinding): vul in `/etc/default/lightdeck-console`
  `LDC_ALLOWED_HOSTS=licht.mijnkerk.nl` in (meerdere gescheiden door een komma). IP-adressen, `localhost`, namen zonder punt
  en lokale uitgangen zoals `.local`, `.lan` of `.fritz.box` werken altijd.

## 3. Certificaat op telefoons en tablets eenmalig bevestigen

Bij `tls internal` kennen de apparaten de certificeringsinstantie van Caddy in eerste instantie niet en waarschuwen ze. Twee manieren:

- **Eenvoudig:** Bevestig de waarschuwing in de browser eenmalig (“Toch doorgaan”). De microfoon werkt daarna meestal in
  Chrome/Android. Safari op de iPhone vereist daarentegen de nette manier.
- **Netjes:** Installeer het basiscertificaat op de apparaten. Het staat op de Pi onder
  `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`.
  - **Android:** Instellingen › Beveiliging › Versleuteling › Certificaat installeren (CA).
  - **iPhone/iPad:** Open het bestand, installeer het profiel en schakel dan onder Instellingen › Algemeen › Info › Vertrouwensinstellingen voor certificaten het vertrouwen in.

## 4. Optioneel: HTTP van buitenaf blokkeren

Wie alleen nog HTTPS wil, laat LightDeck Console op poort 9999 alleen lokaal bereikbaar zijn. Blokkeer daarvoor bijvoorbeeld met de firewall
(`sudo ufw allow 443/tcp`, `sudo ufw deny 9999/tcp`) de poort van buitenaf. Caddy bereikt hem nog steeds via `127.0.0.1`.
Open voor de QR-code in het menu dan het HTTPS-adres: die toont altijd het adres waarmee de pagina nu is geopend.

## Docker

In Docker-bedrijf (zie `lightdeck/docker/`) is de poort al alleen aan `127.0.0.1:9060` gebonden. Een Caddy (of een andere
reverse proxy) op de host stuurt door, bijv. `reverse_proxy 127.0.0.1:9060`. Met een echt domein krijg je daar
ook een openbaar certificaat.
