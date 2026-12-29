# LightDeck Console via HTTPS

LightDeck Console spreekt HTTP op poort 9999 en – als het is ingeschakeld – ook **HTTPS** (standaardpoort 9443). In je eigen wifi is HTTP meestal genoeg.
HTTPS is de moeite waard in deze gevallen:

- **Spraakopdrachten via de microfoon** (🎤) en **“Link kopiëren”**. Browsers staan beide alleen toe via HTTPS
  (of direct op het apparaat via `localhost`). Zonder HTTPS werken opdrachten nog steeds als tekst.
- **Kleur met de camera** (kleurkiezer › 📷 Camera). Zonder HTTPS werkt daar „🖼 Afbeelding” of „📸 Foto”.
- Het wifi is **niet betrouwbaar**, bijv. een open gastennetwerk. Wachtwoorden en PIN’s gaan anders onversleuteld over het netwerk.

## Ingebouwd: HTTPS direct in LightDeck (aanbevolen)

Zonder internet en zonder extra programma’s. LightDeck maakt daarvoor een eigen **certificeringsinstantie (CA)** op het apparaat.

1. In de app als beheerder: zet **⚙ Instellingen › Systeem › 🔒 HTTPS** aan. Poort: 9443 (aan te passen, 1024–65535).
2. **Certificaat eenmalig per apparaat installeren:** „📲 Certificaat installeren” opent de pagina met een QR-code. Scan die met de telefoon
   (of open `http://<pi>.local:9999/zertifikat`), tik op „Certificaat downloaden” en volg de uitleg voor Android, iPhone/iPad of Windows.
   „Testen” controleert of het apparaat het certificaat vertrouwt (✓).
3. Open de app daarna via `https://<pi>.local:9443/app/` of `https://<IP>:9443/app/`. Camera en microfoon werken nu.

Goed om te weten:

- De sleutels blijven alleen op het apparaat (`~/.qlcplus/lightdeck-tls`, alleen leesbaar voor de gebruiker). Ze komen nooit in projecten, exports of back-ups.
- Het servercertificaat is 397 dagen geldig en vernieuwt zichzelf, ook na een nieuw IP-adres of een nieuwe naam. „Certificaat vernieuwen” doet het met de hand.
  De CA blijft gelijk, dus apparaten waarop hij geïnstalleerd is, blijven vertrouwen.
- **Vingerafdruk vergelijken:** de certificaatpagina en de instellingen tonen de SHA-256-vingerafdruk van de CA. Die moeten overeenkomen.
- **HTTP naar HTTPS omleiden** (schakelaar, standaard uit): pagina’s in de browser gaan dan naar HTTPS. De certificaatpagina, de download
  en de API (bijv. voor Companion) blijven via HTTP bereikbaar.
- **Poort 443** (adres zonder `:9443`): voer op de Pi eenmaal `lightdeck-update --https-443` uit (of `lightdeck https-443 an`) en kies dan poort 443 in de app.
- Geef je het apparaat door, verwijder dan de CA „LightDeck Console lokale CA (…)” weer van de telefoons.

## Alternatief: Caddy als tussenpersoon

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
  LightDeck Console alle verzoeken (browser, Companion, scripts) (bescherming tegen DNS-rebinding): vul in `/etc/default/lightdeck-console`
  `LDC_ALLOWED_HOSTS=licht.mijnkerk.nl` in (meerdere gescheiden door een komma). IP-adressen, `localhost`, namen zonder punt
  en lokale uitgangen zoals `.local`, `.lan` of `.fritz.box` werken altijd.
  Een vermelding met een punt vooraan geldt voor alle namen daaronder: `.firma.de` staat `pc.firma.de` toe (Windows-domein, Tailscale `.ts.net`, MyFRITZ).
  Geweigerde namen komen één keer in het logboek.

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
