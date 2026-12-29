# LightDeck Console auf einem Server (Docker/Portainer)

Zum Ausprobieren und Vorführen ohne eigenes Gerät, z. B. auf einem gemieteten Server. Lampen hängen dort nicht dran.
Für echtes Licht gehört LightDeck auf einen Raspberry Pi oder PC mit DMX-Adapter (siehe [Raspberry Pi](RASPBERRY-PI.md)).

GitHub baut nach jedem erfolgreichen Test ein fertiges Image: `ghcr.io/plexilp/lightdeckconsole:entwicklungsstand`
(neueste getestete Fassung) bzw. `:stabil` (freigegebene Fassung). Der Server muss also nichts selbst kompilieren.

## 1. Image

Das Image ist öffentlich, Portainer braucht keine Anmeldung bei GitHub. (Sollte das Herunterladen trotzdem mit
„unauthorized“ scheitern: auf GitHub unter Packages › lightdeckconsole › Package settings die Sichtbarkeit prüfen.)

## 2. Port

Der Stack belegt fest den Port **9062** (nur lokal, `127.0.0.1`). Für Caddy in der zentralen Datei `/opt/ports-caddy.env`:

```
PORT_LIGHTDECK=9062
```

Danach `sudo systemctl restart caddy` – ein `reload` liest neue Zeilen dieser Datei nicht ein.

## 3. Stack in Portainer anlegen

**Stacks › Add stack › Repository:**

- Repository URL: `https://github.com/plexilp/LightDeckConsole`
- Reference: `refs/heads/develop` (Entwicklungsstand) – später `refs/heads/master` für „Stabil“
- Compose path: `lightdeck/docker/server/docker-compose.yml`
- **Deploy the stack**

Für „Stabil“ zusätzlich in `/opt/ports-caddy.env`: `LIGHTDECK_IMAGE_TAG=stabil`.

## 4. Caddy (mit Authelia)

In `/etc/caddy/Caddyfile`, wie bei den anderen geschützten Seiten:

```
dmx.plexdev.de {
    import authelia
    import proxy {$PORT_LIGHTDECK}
}
```

`sudo systemctl reload caddy` – danach ist LightDeck unter `https://dmx.plexdev.de/app/` erreichbar.
Mit `redir / /app/` im Block führt auch `https://dmx.plexdev.de/` direkt dorthin.

- Hinter Authelia braucht LightDeck kein eigenes Passwort: Wer bei Authelia angemeldet ist, darf alles.
  **Ohne Authelia** sofort unter ☰ › Zugang ein Admin-Passwort setzen, sonst darf jeder aus dem Internet alles.
- Der Name `dmx.plexdev.de` ist in der Stack-Datei freigegeben (`LDC_ALLOWED_HOSTS`). Ein anderer Name muss dort
  eingetragen werden, sonst lehnt LightDeck alle Anfragen ab (Browser, Companion, Skripte) (Schutz vor DNS-Rebinding).
- Zum Ausprobieren: ☰ › Beispielprojekt laden.
- **WebSocket hinter Caddy:** Caddy reicht die Verbindung ohne Zeitlimit durch, LightDeck sendet alle 5 s ein Lebenszeichen (Ping) – das passt auch zu Proxys mit 60 s Leerlauf-Grenze. Ein `reload` von Caddy trennt aber alle offenen Verbindungen (die Geräte verbinden sich nach 1–2 s neu). Wer das vermeiden will, ergänzt im Block `reverse_proxy … { }` die Zeile `stream_close_delay 5m` (Caddy ab 2.7).
  Mit `import proxy …` geht das nicht; dann stattdessen `reverse_proxy 127.0.0.1:{$PORT_LIGHTDECK} { stream_close_delay 5m }`.

## 5. Aktualisieren

**Mit Knopf in LightDeck (empfohlen):**

1. In Portainer beim Stack unter **GitOps updates** einschalten, Mechanismus **Webhook**, **Re-pull image** an.
   Die angezeigte Webhook-Adresse kopieren.
2. In `/opt/ports-caddy.env` eintragen:
   `LIGHTDECK_UPDATE_WEBHOOK=<Webhook-Adresse>`
   (die Adresse muss aus dem Container erreichbar sein, z. B. über eure Portainer-Domain).
3. Stack einmal neu bereitstellen (**Pull and redeploy**).

Danach zeigt LightDeck unter **☰ › Update** (roter Punkt am Menü), wenn es eine neue Fassung gibt.
„Jetzt aktualisieren“ lässt Portainer das neue Image holen und den Container neu starten (1–2 Minuten).
Projekte und Einstellungen liegen im Volume `lightdeck-data` und bleiben erhalten.

**Automatisch (Portainer fragt das Git-Repo ab, „Polling“):**

Portainer rollt neu aus, sobald im beobachteten Branch ein neuer Commit liegt. Auf `develop` kommt der Commit aber
sofort, das passende Docker-Image erst ~25 Minuten später (nach den Tests) – Portainer holte dann das noch alte Image
und danach nie wieder. Deshalb setzt die CI eigene Branches erst, **wenn das Image veröffentlicht ist**:

| Kanal | Branch für Portainer | Image-Tag |
|---|---|---|
| Entwicklungsstand | `server-entwicklungsstand` | `entwicklungsstand` |
| Stabil | `server-stabil` | `stabil` |

In Portainer beim Stack: **GitOps updates** an, Mechanismus **Polling**, **Repository reference**
`refs/heads/server-entwicklungsstand` (bzw. `refs/heads/server-stabil`), **Re-pull image** an.
Danach ist jede neue Fassung spätestens ein Abfrage-Intervall nach der grünen CI auf dem Server.

**Von Hand:** in Portainer beim Stack **Pull and redeploy** (mit „Re-pull image“).

Bietet eure Portainer-Version keinen Webhook an, zeigt LightDeck trotzdem an, dass es ein Update gibt – nur der Knopf
fehlt dann.
