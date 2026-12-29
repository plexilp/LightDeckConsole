# LightDeck Console op een server (Docker/Portainer)

Om uit te proberen en te demonstreren zonder eigen apparaat, bijv. op een gehuurde server. Er hangen daar geen armaturen aan.
Voor echt licht hoort LightDeck op een Raspberry Pi of pc met DMX-adapter (zie [Raspberry Pi](RASPBERRY-PI.md)).

GitHub bouwt na elke geslaagde test een kant-en-klaar image: `ghcr.io/plexilp/lightdeckconsole:entwicklungsstand`
(nieuwste geteste versie) resp. `:stabil` (vrijgegeven versie). De server hoeft dus zelf niets te compileren.

## 1. Image

Het image is openbaar, Portainer heeft geen aanmelding bij GitHub nodig. (Mislukt het downloaden toch met
“unauthorized”: controleer op GitHub onder Packages › lightdeckconsole › Package settings de zichtbaarheid.)

## 2. Poort

De stack gebruikt vast poort **9062** (alleen lokaal, `127.0.0.1`). Voor Caddy in het centrale bestand `/opt/ports-caddy.env`:

```
PORT_LIGHTDECK=9062
```

Daarna `sudo systemctl restart caddy` – een `reload` leest nieuwe regels in dit bestand niet in.

## 3. Stack aanmaken in Portainer

**Stacks › Add stack › Repository:**

- Repository URL: `https://github.com/plexilp/LightDeckConsole`
- Reference: `refs/heads/develop` (ontwikkelstand) – later `refs/heads/master` voor “Stabiel”
- Compose path: `lightdeck/docker/server/docker-compose.yml`
- **Deploy the stack**

Voor “Stabiel” bovendien in `/opt/ports-caddy.env`: `LIGHTDECK_IMAGE_TAG=stabil`.

## 4. Caddy (met Authelia)

In `/etc/caddy/Caddyfile`, net als bij de andere beveiligde sites:

```
dmx.plexdev.de {
    import authelia
    import proxy {$PORT_LIGHTDECK}
}
```

`sudo systemctl reload caddy` – daarna is LightDeck bereikbaar via `https://dmx.plexdev.de/app/`.
Met `redir / /app/` in het blok leidt ook `https://dmx.plexdev.de/` direct daarheen.

- Achter Authelia heeft LightDeck geen eigen wachtwoord nodig: wie bij Authelia is aangemeld, mag alles.
  **Zonder Authelia** stel je meteen onder ☰ › Toegang & PIN’s een beheerderswachtwoord in, anders mag iedereen vanaf internet alles.
- De naam `dmx.plexdev.de` is vrijgegeven in het stackbestand (`LDC_ALLOWED_HOSTS`). Een andere naam moet daar
  worden ingevuld, anders weigert LightDeck alle verzoeken (browser, Companion, scripts) (bescherming tegen DNS-rebinding).
- Om uit te proberen: ☰ › Voorbeeldproject laden.
- **WebSocket achter Caddy:** Caddy geeft de verbinding zonder tijdslimiet door en LightDeck stuurt elke 5 s een levensteken (ping) – dat past ook bij proxy's met een inactiviteitsgrens van 60 s. Een `reload` van Caddy verbreekt echter alle open verbindingen (apparaten verbinden na 1–2 s opnieuw). Wil je dat vermijden, voeg dan in het blok `reverse_proxy … { }` de regel `stream_close_delay 5m` toe (Caddy vanaf 2.7).
  Met `import proxy …` gaat dat niet; gebruik dan `reverse_proxy 127.0.0.1:{$PORT_LIGHTDECK} { stream_close_delay 5m }`.

## 5. Bijwerken

**Met de knop in LightDeck (aanbevolen):**

1. Zet in Portainer bij de stack onder **GitOps updates** het mechanisme **Webhook** aan, **Re-pull image** aan.
   Kopieer het getoonde webhook-adres.
2. Vul in `/opt/ports-caddy.env` in:
   `LIGHTDECK_UPDATE_WEBHOOK=<webhook-adres>`
   (het adres moet vanuit de container bereikbaar zijn, bijv. via jullie Portainer-domein).
3. Implementeer de stack eenmaal opnieuw (**Pull and redeploy**).

Daarna toont LightDeck onder **☰ › Update** (rode stip bij het menu) wanneer er een nieuwe versie is.
“Nu bijwerken” laat Portainer het nieuwe image ophalen en de container herstarten (1–2 minuten).
Projecten en instellingen staan in het volume `lightdeck-data` en blijven behouden.

**Automatisch (Portainer vraagt de Git-repo op, “polling”):**

Portainer rolt opnieuw uit zodra er in de gevolgde branch een nieuwe commit staat. Op `develop` komt de commit echter
direct, het bijbehorende Docker-image pas ~25 minuten later (na de tests) – Portainer haalde dan het nog oude image op
en daarna nooit meer. Daarom zet de CI eigen branches pas, **wanneer het image is gepubliceerd**:

| Kanaal | Branch voor Portainer | Image-tag |
|---|---|---|
| Ontwikkelstand | `server-entwicklungsstand` | `entwicklungsstand` |
| Stabiel | `server-stabil` | `stabil` |

Zet in Portainer bij de stack **GitOps updates** aan, mechanisme **Polling**, **Repository reference**
`refs/heads/server-entwicklungsstand` (resp. `refs/heads/server-stabil`), **Re-pull image** aan.
Daarna staat elke nieuwe versie uiterlijk één opvraaginterval na de groene CI op de server.

**Met de hand:** in Portainer bij de stack **Pull and redeploy** (met “Re-pull image”).

Biedt jullie Portainer-versie geen webhook aan, dan toont LightDeck toch dat er een update is – alleen de knop
ontbreekt dan.
