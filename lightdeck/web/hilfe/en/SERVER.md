# LightDeck Console on a server (Docker/Portainer)

For trying out and demonstrating without your own device, e.g. on a rented server. No fixtures are connected there.
For real light, LightDeck belongs on a Raspberry Pi or PC with a DMX adapter (see [Raspberry Pi](RASPBERRY-PI.md)).

GitHub builds a ready-made image after every successful test run: `ghcr.io/plexilp/lightdeckconsole:entwicklungsstand`
(latest tested version) or `:stabil` (released version). So the server doesn't need to compile anything itself.

## 1. Image

The image is public; Portainer doesn't need a GitHub login. (If pulling still fails with
“unauthorized”: check the visibility on GitHub under Packages › lightdeckconsole › Package settings.)

## 2. Port

The stack uses the fixed port **9062** (local only, `127.0.0.1`). For Caddy, in the central file `/opt/ports-caddy.env`:

```
PORT_LIGHTDECK=9062
```

Then `sudo systemctl restart caddy` – a `reload` doesn't read new lines from this file.

## 3. Creating the stack in Portainer

**Stacks › Add stack › Repository:**

- Repository URL: `https://github.com/plexilp/LightDeckConsole`
- Reference: `refs/heads/develop` (development version) – later `refs/heads/master` for “stable”
- Compose path: `lightdeck/docker/server/docker-compose.yml`
- **Deploy the stack**

For “stable”, additionally in `/opt/ports-caddy.env`: `LIGHTDECK_IMAGE_TAG=stabil`.

## 4. Caddy (with Authelia)

In `/etc/caddy/Caddyfile`, as for the other protected sites:

```
dmx.plexdev.de {
    import authelia
    import proxy {$PORT_LIGHTDECK}
}
```

`sudo systemctl reload caddy` – LightDeck is then available at `https://dmx.plexdev.de/app/`.
With `redir / /app/` in the block, `https://dmx.plexdev.de/` also leads straight there.

- Behind Authelia, LightDeck doesn't need its own password: whoever is logged in to Authelia may do everything.
  **Without Authelia**, set an admin password immediately under ☰ › Access & PINs, otherwise anyone on the internet may do everything.
- The name `dmx.plexdev.de` is allowed in the stack file (`LDC_ALLOWED_HOSTS`). Any other name must be entered
  there, otherwise LightDeck rejects all requests (browser, Companion, scripts) (protection against DNS rebinding).
- To try it out: ☰ › Load example project.
- **WebSocket behind Caddy:** Caddy passes the connection through without a time limit, and LightDeck sends a keep-alive (ping) every 5 s – this also suits proxies with a 60 s idle limit. A Caddy `reload`, however, closes all open connections (devices reconnect after 1–2 s). To avoid that, add the line `stream_close_delay 5m` inside the `reverse_proxy … { }` block (Caddy 2.7 or later).
  This doesn't work with `import proxy …`; use `reverse_proxy 127.0.0.1:{$PORT_LIGHTDECK} { stream_close_delay 5m }` instead.

## 5. Updating

**With a button in LightDeck (recommended):**

1. In Portainer, on the stack, switch on **GitOps updates**, mechanism **Webhook**, **Re-pull image** on.
   Copy the webhook address shown.
2. Enter in `/opt/ports-caddy.env`:
   `LIGHTDECK_UPDATE_WEBHOOK=<Webhook-Adresse>`
   (the address must be reachable from the container, e.g. via your Portainer domain).
3. Redeploy the stack once (**Pull and redeploy**).

After that, LightDeck shows under **☰ › Update** (red dot on the menu) when a new version is available.
“Update now” makes Portainer pull the new image and restart the container (1–2 minutes).
Projects and settings are stored in the volume `lightdeck-data` and are kept.

**Automatically (Portainer polls the Git repo, “Polling”):**

Portainer redeploys as soon as there is a new commit on the watched branch. On `develop`, however, the commit arrives
immediately, but the matching Docker image only ~25 minutes later (after the tests) – Portainer would then pull the still-old image
and never again afterwards. That is why the CI updates separate branches only **once the image has been published**:

| Channel | Branch for Portainer | Image tag |
|---|---|---|
| Development version | `server-entwicklungsstand` | `entwicklungsstand` |
| Stable | `server-stabil` | `stabil` |

In Portainer, on the stack: **GitOps updates** on, mechanism **Polling**, **Repository reference**
`refs/heads/server-entwicklungsstand` (or `refs/heads/server-stabil`), **Re-pull image** on.
After that, every new version is on the server at most one polling interval after the green CI run.

**By hand:** in Portainer, on the stack, **Pull and redeploy** (with “Re-pull image”).

If your Portainer version doesn't offer a webhook, LightDeck still shows that an update is available – only the button
is missing.
