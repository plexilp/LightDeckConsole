# LightDeck Console over HTTPS

LightDeck Console speaks HTTP on port 9999 and – when switched on – also **HTTPS** (default port 9443). On your own Wi-Fi HTTP is usually enough.
HTTPS is worthwhile in these cases:

- **Voice commands via microphone** (🎤) and **“Copy link”**. Browsers only allow both over HTTPS
  (or directly on the device via `localhost`). Without HTTPS, commands still work as text.
- **Colour from the camera** (colour picker › 📷 Camera). Without HTTPS, “🖼 Image” or “📸 Photo” works there instead.
- The Wi-Fi is **not trustworthy**, e.g. an open guest Wi-Fi. Otherwise passwords and PINs travel across the network unencrypted.

## Built in: HTTPS directly in LightDeck (recommended)

No internet and no extra programs. LightDeck creates its own **certificate authority (CA)** on the device for this.

1. In the app as admin: switch on **⚙ Settings › System › 🔒 HTTPS**. Port: 9443 (changeable, 1024–65535).
2. **Install the certificate once per device:** “📲 Install certificate” opens the page with a QR code. Scan the QR code with the phone
   (or open `http://<pi>.local:9999/zertifikat`), tap “Download the certificate” and follow the guide for Android, iPhone/iPad or Windows.
   “Test” checks whether the device trusts the certificate (✓).
3. Then open the app via `https://<pi>.local:9443/app/` or `https://<IP>:9443/app/`. Camera and microphone now work.

Good to know:

- The keys stay on the device only (`~/.qlcplus/lightdeck-tls`, readable only by the user). They never go into projects, exports or backups.
- The server certificate is valid for 397 days and renews itself, also after a new IP address or name. “Renew certificate” does it by hand.
  The CA stays the same, so devices that installed it keep trusting it.
- **Compare the fingerprint:** the certificate page and the settings show the CA’s SHA-256 fingerprint. They must match.
- **Redirect HTTP to HTTPS** (switch, off by default): page loads in the browser then go to HTTPS. The certificate page, the download
  and the API (e.g. for Companion) stay reachable over HTTP.
- **Port 443** (address without `:9443`): on the Pi run `lightdeck-update --https-443` once (or `lightdeck https-443 an`), then choose port 443 in the app.
- If you pass the device on, remove the CA “LightDeck Console lokale CA (…)” from the phones again.

## Alternative: Caddy as an intermediary

The easiest way is to put **Caddy** in front as an intermediary (reverse proxy). Caddy creates the certificates itself.

## 1. Installing Caddy (Raspberry Pi OS / Debian 12)

```sh
sudo apt install caddy
```

## 2. `/etc/caddy/Caddyfile`

Replace `raspberrypi` with the Pi's name (`hostname`) and the IP with its fixed address on the Wi-Fi:

```
raspberrypi.local, 192.168.1.50 {
    tls internal
    reverse_proxy 127.0.0.1:9999
}
```

Then: `sudo systemctl reload caddy`. The interface is then available at `https://raspberrypi.local/app/`.

Notes on the configuration:

- `tls internal` means Caddy acts as its own certificate authority. For devices only on the local network there is no other way,
  because public certificates (Let's Encrypt) are only issued for a domain reachable from the internet.
- Caddy passes on the `Host` header and WebSockets correctly by itself. LightDeck Console's origin check (Origin) is then satisfied.
- **WebSocket behind Caddy:** Caddy passes the connection through without a time limit, and LightDeck sends a keep-alive (ping) every 5 s – this also suits proxies with a 60 s idle limit. A Caddy `reload`, however, closes all open connections (devices reconnect after 1–2 s). To avoid that, add the line `stream_close_delay 5m` inside the `reverse_proxy … { }` block (Caddy 2.7 or later).
- Reachable under **your own domain name** (e.g. `licht.meinekirche.de`)? Then allow this name, otherwise
  LightDeck Console rejects all requests (browser, Companion, scripts) (protection against DNS rebinding): in `/etc/default/lightdeck-console`
  add `LDC_ALLOWED_HOSTS=licht.meinekirche.de` (several separated by commas). IP addresses, `localhost`, names without a dot
  and local endings such as `.local`, `.lan` or `.fritz.box` always work.
  An entry starting with a dot covers all names below it: `.firma.de` allows `pc.firma.de` (Windows domain, Tailscale `.ts.net`, MyFRITZ).
  Rejected names are written to the log once.

## 3. Confirming the certificate once on phones and tablets

With `tls internal`, devices don't know Caddy's certificate authority at first and show a warning. Two ways:

- **Simple:** confirm the warning in the browser once (“Proceed anyway”). The microphone then usually works in
  Chrome/Android. Safari on the iPhone, however, requires the proper way.
- **Proper:** install the root certificate on the devices. On the Pi it is located at
  `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`.
  - **Android:** Settings › Security › Encryption › Install a certificate (CA).
  - **iPhone/iPad:** open the file, install the profile, then switch it on under Settings › General › About › Certificate Trust Settings.

## 4. Optional: blocking HTTP from outside

If you only want HTTPS, make LightDeck Console on port 9999 reachable only locally. For example, use the firewall
(`sudo ufw allow 443/tcp`, `sudo ufw deny 9999/tcp`) to block the port from outside. Caddy still reaches it via `127.0.0.1`.
For the QR code in the menu, then open the HTTPS address: it always shows the address the page is currently opened with.

## Docker

In Docker operation (see `lightdeck/docker/`) the port is already bound only to `127.0.0.1:9060`. A Caddy (or another
reverse proxy) on the host forwards to it, e.g. `reverse_proxy 127.0.0.1:9060`. With a real domain you also get
a public certificate there.
