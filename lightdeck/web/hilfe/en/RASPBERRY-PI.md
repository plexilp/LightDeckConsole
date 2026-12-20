# LightDeck Console on the Raspberry Pi

This turns a Raspberry Pi 4 or 5 into a lighting desk. Nothing is built on the Pi: it downloads ready-made, tested packages from GitHub.
Updates take one command.

What runs at the end:
- LightDeck Console as a service. It starts with the Pi, even without a screen.
- Operation in the browser from any phone, tablet or PC on the same Wi-Fi: `http://lichtpult.local:9999/app/`.
- Optionally, the touch display on the Pi shows LightDeck full screen as a lighting desk.
- Optionally VNC: view and operate the Pi's screen from your PC.

## 1. Preparing the memory card (on the PC, about 10 minutes)

1. Install **Raspberry Pi Imager**: https://www.raspberrypi.com/software/
2. Choose the device (Raspberry Pi 4 or 5) and the operating system **“Raspberry Pi OS (64-bit)”**. With a display, take the version **with desktop**;
   without a display, “Lite” is enough. Choose the memory card.
3. Under “Customise settings” (cog or “Edit”):
   - **Hostname:** `lichtpult`. The Pi is then called `lichtpult.local` on the network.
   - Set a **user name and password**, e.g. `licht`.
   - Enter the **Wi-Fi** (SSID and password) and your country.
   - “Services” tab: **enable SSH** (with password).
4. Write, put the card into the Pi, switch on. The first start takes 2–3 minutes.

## 2. Installing LightDeck Console (one command, about 5 minutes)

Open a terminal on the PC. On Windows e.g. “Windows PowerShell”, then:

```sh
ssh licht@lichtpult.local
```

The first time, answer the question with `yes` and enter the password. Then on the Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

The script asks a few questions (in German):
- **Full screen on the display:** after start-up the Pi's screen shows LightDeck (touch display as lighting desk).
- **Switch off the screen** after 10 minutes without use. A tap wakes it up.
- Switch on **VNC**.
- **Automatic updates** every night at 3:30. Recommendation: off – better update yourself, so that nothing changes before a service.

At the end it shows the address. **Initially there is no password:** everyone on the Wi-Fi may do everything. You can protect it at any time in
LightDeck under ☰ › “Access & PINs” › “Protect access”, with an admin password, PINs and roles.
With a display, restart once afterwards: `sudo reboot`.

If you want to see what would happen first: append `-s -- --probelauf` to the command (`… | bash -s -- --probelauf`). Then nothing is changed (dry run).

## 3. Operating

- In the browser: **`http://lichtpult.local:9999/app/`**. If `.local` doesn't work on the phone: use the IP address the script showed.
- In LightDeck, ☰ › “Open on phone/tablet” gives you a QR code to scan.
- On the touch display: runs full screen. Exit with `Alt+F4` (keyboard or via VNC).
- **To try it out:** ☰ › “🎁 Load example project” (as admin) loads a ready-made church with fixtures, scenes and a chase.

The `lightdeck` command uses German sub-commands: `an` = on, `aus` = off.

## 4. Accessing the Pi's screen via VNC

VNC shows the Pi's screen on your PC and lets you operate it with mouse and keyboard. You don't need it for the lighting control itself –
that works in the browser. VNC is useful for changing settings on the Pi (Wi-Fi, screen, leaving full screen).

**Switching it on, on the Pi** (if you didn't already answer “yes” during installation):

```sh
lightdeck vnc an
sudo reboot
```

Alternatively by hand: `sudo raspi-config` → *Interface Options* → *VNC* → *Yes*.

**Connecting from the PC:**

1. Install **RealVNC Viewer**: https://www.realvnc.com/de/connect/download/viewer/ (free, usable without an account).
   Skip with “Use RealVNC Viewer without signing in”.
2. Type **`lichtpult.local`** into the address field at the top, or the Pi's IP (e.g. `192.168.178.78`). Press Enter.
3. Enter the user name and password **of the Pi**, i.e. the ones from Raspberry Pi Imager, not the LightDeck password.
4. The Pi's screen appears, with LightDeck if full screen is running. **Leave full screen:** `Alt+F4`.

**If it doesn't work:**
- “Connection refused”: VNC isn't running. Run `lightdeck vnc an` on the Pi, then `sudo reboot`.
- Check whether VNC is running: `ss -ltn | grep 5900`. A line with `:5900` means VNC is waiting for connections.
- Black or tiny picture on a Pi **without** a connected screen: `sudo raspi-config` → *Display Options* →
  *VNC Resolution* → e.g. 1920x1080, then restart.
- The Pi must run with a desktop (“Raspberry Pi OS with desktop”) and log in automatically. That is the Imager's default.
  With “Lite” there is no screen for VNC to show.
- Instead of RealVNC, **TigerVNC Viewer** also works. The address is then `lichtpult.local:5900`.

### 4b. The Pi's screen in the browser (no viewer program, even without a monitor on the Pi)

For a Pi **without a connected screen**: the Pi's desktop appears in the browser, on a PC as well as on a tablet.
This requires “Raspberry Pi OS (64-bit)” **with desktop**.

1. Switch it on, on the Pi (the first installation asks about this):
   ```sh
   lightdeck vnc-browser an
   sudo reboot
   ```
2. Open in the browser: **`https://lichtpult.local:6080`**. Note: **https**, not http.
3. The first time, the browser warns you (“Your connection is not private”) because the Pi issued its own certificate.
   Choose *Advanced* → *Proceed to lichtpult.local*. This is only needed once.
4. Enter the user name and password **of the Pi**. The desktop then appears.

Why https: the VNC encryption of Raspberry Pi OS needs browser features that are only available over https.
To switch it off: `lightdeck vnc-browser aus`.

> **Known issue:** with the default setting of Raspberry Pi OS (wayvnc) the browser may reject the login
> (“Failed to connect to server”, in the console “Unsupported security types (types: 262)”). Until this is fixed, use the
> **RealVNC Viewer** (section 4), which works with the same setting.

## 5. The `lightdeck` command – everything on the Pi

Connect to the Pi via `ssh` (e.g. `ssh licht@lichtpult.local`), then – **without sudo**, the command asks by itself when needed:

```sh
lightdeck hilfe               # show all commands
lightdeck status              # is LightDeck running? version, addresses, settings
lightdeck adresse             # addresses for phone, tablet and PC
lightdeck version

lightdeck start | stopp | neustart   # start | stop | restart
lightdeck autostart an|aus    # start with the Pi
lightdeck protokoll           # live log (Ctrl+C quits)

lightdeck update              # fetch the latest version – projects and settings are kept
lightdeck fassung stabil      # from now on only released versions (… entwicklung: latest tested state)

lightdeck kiosk an|aus        # the Pi's screen shows the kiosk full screen (tiles only, without stage and editing)
lightdeck kiosk neu           # reopen the kiosk on the screen (e.g. after Alt+F4)
lightdeck bildschirm-aus an|aus   # switch off the screen after 10 minutes without use
lightdeck vnc an|aus          # VNC (section 4)
lightdeck vnc-browser an|aus  # the Pi's screen in the browser (section 4b)
lightdeck auto-update an|aus  # update every night at 3:30
lightdeck einstellungen       # saved settings

lightdeck deinstallieren          # remove LightDeck, projects are kept
lightdeck deinstallieren --alles  # additionally delete projects and settings (back up first!)
```

After `kiosk` or `vnc`, restart once: `sudo reboot`.

**Kiosk on newer Pis (Wayland desktop):** LightDeck appears as a maximised window without an address bar; the taskbar remains
visible. Real full screen stays blank there with Chromium on some displays. If you want to try it anyway:
`echo LDC_KIOSK_VOLLBILD=1 > ~/.config/lightdeck/kiosk.env`, then `lightdeck kiosk neu`.

**What the kiosk shows:** only the tiles – without stage, editing and menu. You choose which layouts in the app: choose a layout,
then ☰ › “🖥 Show on the kiosk” (again: “Remove from the Kiosk”). If several are shared, you switch between them at the top of the kiosk.
Without any shared layout, the kiosk shows the first custom layout.

**Icons on the Pi's desktop** (on a Pi with desktop, created once): *LightDeck Console* (app in a window), *LightDeck Kiosk*
(full screen), *LightDeck Befehle* (status and command overview in the terminal), *LightDeck Update*, *LightDeck neu starten* (restart).
Deleted icons don't come back with an update; recreate them with `lightdeck desktop-symbole`.

You can also update in the app: ☰ › Update. The older command `lightdeck-update` (with options such as `--kiosk`) still works.

## 6. Connecting fixtures

1. Plug a **USB DMX adapter** (e.g. Enttec DMX USB Pro, Enttec Open DMX, Eurolite USB-DMX512 Pro, DMXKing) into the Pi,
   and run the DMX cable to the first fixture.
2. In LightDeck under **Setup › DMX & inputs**, tap **↻ Rescan** at “USB DMX adapter”. The adapter appears
   with its name and serial number.
3. At the top of the table, choose the adapter for **Universe 1** under “Output”.
4. Under **Setup › Mixer**, raise address 1: does the fixture respond?
   - **No?** Change the **Type** at “USB DMX adapter” and try again. Rule of thumb:
     Enttec **DMX USB Pro** and DMXKing ultraDMX → “Pro RX/TX” · Enttec **Open DMX** and cheap adapters without a display → “Open TX” ·
     Eurolite USB-DMX512 PRO → “Eurolite” · Enttec Pro Mk2 → “Pro Mk2”.
   - Flickering with “Open TX”? Set the **Send rate** to 30 Hz or less.
   - If the adapter doesn't appear at all: try another USB port, restart the Pi (menu › Restart).
5. **Art-Net/sACN** (network nodes instead of USB): also under Setup › DMX & inputs; set the target IP and universe via ⚙.

## 7. Wi-Fi in crowded rooms

Many people in the room means many phones on 2.4 GHz – the connection to tablet and phone then becomes slow or drops.
LightDeck shows this at the top left (“Connection lost … as of …”) and reconnects by itself. Better not to let it get that far:

- **Turn off Wi-Fi power saving on the Pi.** Raspberry Pi OS enables it by default; the Pi then answers late and
  connections drop. Once on the Pi (via ssh):
  **The LightDeck installer does this automatically** (on a new install or when you run the installer again). By hand, if needed:
  ```
  printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/lightdeck-wifi-powersave.conf
  sudo iw dev wlan0 set power_save off
  ```
  Check: `iw dev wlan0 get power_save` shows `Power save: off`.
- **A dedicated Wi-Fi router/access point instead of the Pi's hotspot.** The Pi's built-in radio is weak. Better: a small router
  just for the tech, with the Pi connected by **network cable**.
- Use **5 GHz** (separate name for the 5 GHz network, connect tablet and phone there). On 2.4 GHz pick a fixed channel
  (1, 6 or 11).
- **Placement:** router or Pi raised and with line of sight to the desk, not in a metal case, not behind the rack or under the table.
- In the interface, **hiding the room view** when you don't need it saves data – LightDeck then doesn't send live light values to that device.

## If something doesn't work

- Is LightDeck running? `lightdeck status`
- View the log: `lightdeck protokoll`
- Restart: `lightdeck neustart`, or in LightDeck under ☰ › “Log & restart”.
- Kiosk gone from the screen (only the wallpaper visible): `lightdeck kiosk neu`
- `lichtpult.local` not reachable: look up the Pi's IP address in the router, or run `lightdeck adresse` on the Pi.
