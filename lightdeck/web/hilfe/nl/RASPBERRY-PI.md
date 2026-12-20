# LightDeck Console op de Raspberry Pi

Zo wordt een Raspberry Pi 4 of 5 een lichtbord. Er wordt niets op de Pi gebouwd: hij haalt kant-en-klare, geteste pakketten van GitHub.
Updates komen met één opdracht.

Wat er uiteindelijk draait:
- LightDeck Console als service. Hij start met de Pi, ook zonder scherm.
- Bediening in de browser vanaf elke telefoon, tablet of pc in hetzelfde wifi: `http://lichtpult.local:9999/app/`.
- Desgewenst toont het touchscreen op de Pi LightDeck op volledig scherm als lichtbord.
- Desgewenst VNC: het scherm van de Pi vanaf de pc zien en bedienen.

## 1. Geheugenkaart voorbereiden (op de pc, ca. 10 minuten)

1. Installeer **Raspberry Pi Imager**: https://www.raspberrypi.com/software/
2. Kies het apparaat (Raspberry Pi 4 of 5), besturingssysteem **“Raspberry Pi OS (64-bit)”**. Neem met scherm de versie **met desktop**,
   zonder scherm volstaat “Lite”. Kies de geheugenkaart.
3. Bij “Instellingen aanpassen” (tandwiel resp. “Bewerken”):
   - **Hostnaam:** `lichtpult`. Dan heet de Pi in het netwerk `lichtpult.local`.
   - Stel **gebruikersnaam en wachtwoord** in, bijv. `licht`.
   - Vul het **wifi** in (SSID en wachtwoord), land `NL`.
   - Tabblad “Diensten”: **SSH inschakelen** (met wachtwoord).
4. Schrijven, kaart in de Pi, inschakelen. De eerste start duurt 2–3 minuten.

## 2. LightDeck Console installeren (één opdracht, ca. 5 minuten)

Open op de pc een terminal. Onder Windows bijv. “Windows PowerShell”, dan:

```sh
ssh licht@lichtpult.local
```

Beantwoord de vraag de eerste keer met `yes` en voer het wachtwoord in. Dan op de Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Het script stelt kort een paar vragen:
- **Volledig scherm op het display:** Het scherm van de Pi toont na het starten LightDeck (touchscreen als lichtbord).
- **Scherm uitschakelen** na 10 minuten zonder bediening. Aantikken wekt het weer.
- **VNC** inschakelen.
- **Automatische updates** elke nacht om 3:30. Advies: uit, werk liever zelf bij, zodat er vóór een dienst niets verandert.

Aan het eind toont het het adres. **Een wachtwoord is er in eerste instantie niet:** Iedereen in het wifi mag alles. Beveiligen kan op elk moment in
LightDeck onder ☰ › “Toegang & PIN’s” › “Toegang beveiligen”, met beheerderswachtwoord, PIN’s en rollen.
Met display daarna eenmaal herstarten: `sudo reboot`.

Wie eerst wil zien wat er gebeurt: voeg `-s -- --probelauf` toe aan de opdracht (`… | bash -s -- --probelauf`). Dan wordt er niets gewijzigd.

## 3. Bedienen

- In de browser: **`http://lichtpult.local:9999/app/`**. Werkt `.local` niet op de telefoon: gebruik het IP-adres dat het script heeft getoond.
- In LightDeck staat onder ☰ › “Openen op telefoon/tablet” een QR-code om te scannen.
- Op het touchscreen: draait op volledig scherm. Verlaten met `Alt+F4` (toetsenbord of via VNC).
- **Om uit te proberen:** ☰ › “🎁 Voorbeeldproject laden” (als admin) laadt een kant-en-klare kerk met armaturen, scènes en looplicht.

## 4. Via VNC naar het scherm van de Pi

VNC toont op de pc het scherm van de Pi en laat je het met muis en toetsenbord bedienen. Voor de lichtbesturing zelf is het niet
nodig, dat gaat in de browser. VNC is handig om op de Pi iets in te stellen (wifi, scherm, volledig scherm afsluiten).

**Op de Pi inschakelen** (als dat bij de installatie nog niet met “ja” is beantwoord):

```sh
lightdeck vnc an
sudo reboot
```

Of met de hand: `sudo raspi-config` → *Interface Options* → *VNC* → *Yes*.

**Op de pc verbinden:**

1. Installeer **RealVNC Viewer**: https://www.realvnc.com/en/connect/download/viewer/ (gratis, zonder account te gebruiken).
   Sla aanmelden over met “Use RealVNC Viewer without signing in”.
2. Typ bovenin het adresveld **`lichtpult.local`** of het IP van de Pi (bijv. `192.168.178.78`). Enter.
3. Voer gebruikersnaam en wachtwoord **van de Pi** in, dus die uit de Raspberry Pi Imager, niet het LightDeck-wachtwoord.
4. Het scherm van de Pi verschijnt, bij draaiend volledig scherm met LightDeck. **Volledig scherm verlaten:** `Alt+F4`.

**Als het niet lukt:**
- “Verbinding geweigerd”: VNC draait niet. Voer op de Pi `lightdeck vnc an` uit en daarna `sudo reboot`.
- Controleren of VNC draait: `ss -ltn | grep 5900`. Een regel met `:5900` betekent: VNC wacht op verbindingen.
- Zwart of piepklein beeld bij een Pi **zonder** aangesloten scherm: `sudo raspi-config` → *Display Options* →
  *VNC Resolution* → bijv. 1920x1080, daarna herstarten.
- De Pi moet met desktop draaien (“Raspberry Pi OS with desktop”) en automatisch aanmelden. Dat is bij de Imager standaard.
  Bij “Lite” is er geen scherm dat VNC kan tonen.
- In plaats van RealVNC kan ook **TigerVNC Viewer**. Het adres is dan `lichtpult.local:5900`.

### 4b. Scherm van de Pi in de browser (zonder viewerprogramma, ook zonder monitor op de Pi)

Voor een Pi **zonder aangesloten scherm**: Het bureaublad van de Pi verschijnt in de browser, op de pc en op de tablet.
Vereist is “Raspberry Pi OS (64-bit)” **met desktop**.

1. Schakel het op de Pi in (bij de eerste installatie wordt ernaar gevraagd):
   ```sh
   lightdeck vnc-browser an
   sudo reboot
   ```
2. Open in de browser: **`https://lichtpult.local:6080`**. Let op: **https**, niet http.
3. De browser waarschuwt de eerste keer (“Verbinding is niet privé”), omdat de Pi zijn certificaat zelf heeft uitgegeven.
   Kies *Geavanceerd* → *Doorgaan naar lichtpult.local*. Dat is maar één keer nodig.
4. Voer gebruikersnaam en wachtwoord **van de Pi** in. Dan verschijnt het bureaublad.

Waarom https: De VNC-versleuteling van Raspberry Pi OS heeft in de browser functies nodig die er alleen via https zijn.
Uitschakelen: `lightdeck vnc-browser aus`.

> **Bekend probleem:** Met de standaardinstelling van Raspberry Pi OS (wayvnc) kan het zijn dat de browser de aanmelding weigert
> (“Failed to connect to server”, in de console “Unsupported security types (types: 262)”). Gebruik tot dit is opgelost de
> **RealVNC Viewer** (onderdeel 4), die werkt met dezelfde instelling.

## 5. De opdracht `lightdeck` – alles op de Pi

Via `ssh` naar de Pi (bijv. `ssh licht@lichtpult.local`), daarna – **zonder sudo**, de opdracht vraagt zelf indien nodig:

```sh
lightdeck hilfe               # alle opdrachten tonen
lightdeck status              # draait LightDeck? Versie, adressen, instellingen
lightdeck adresse             # adressen voor telefoon, tablet en pc
lightdeck version

lightdeck start | stopp | neustart
lightdeck autostart an|aus    # met de Pi starten
lightdeck protokoll           # logboek live (Ctrl+C stopt)

lightdeck update              # nieuwste versie ophalen – projecten en instellingen blijven
lightdeck fassung stabil      # voortaan alleen vrijgegeven versies (… entwicklung: nieuwste geteste stand)

lightdeck kiosk an|aus        # scherm op de Pi toont de kiosk op volledig scherm (alleen tegels, zonder podium en bewerken)
lightdeck kiosk neu           # kiosk op het scherm opnieuw openen (bijv. na Alt+F4)
lightdeck bildschirm-aus an|aus   # scherm na 10 minuten zonder bediening uitschakelen
lightdeck vnc an|aus          # VNC (onderdeel 4)
lightdeck vnc-browser an|aus  # scherm van de Pi in de browser (onderdeel 4b)
lightdeck auto-update an|aus  # elke nacht om 3:30 bijwerken
lightdeck einstellungen       # opgeslagen instellingen

lightdeck deinstallieren          # LightDeck verwijderen, projecten blijven behouden
lightdeck deinstallieren --alles  # daarnaast projecten en instellingen wissen (maak eerst een back-up!)
```

De opdrachten zelf (`lightdeck hilfe`, `status`, `neustart` enzovoort) blijven Duits; alleen de uitleg is vertaald.

Herstart na `kiosk` of `vnc` eenmaal: `sudo reboot`.

**Kiosk op nieuwere Pi’s (Wayland-desktop):** LightDeck verschijnt als gemaximaliseerd venster zonder adresbalk, de taakbalk blijft
zichtbaar. Echt volledig scherm blijft daar met Chromium op sommige displays leeg. Wie het toch wil proberen:
`echo LDC_KIOSK_VOLLBILD=1 > ~/.config/lightdeck/kiosk.env`, daarna `lightdeck kiosk neu`.

**Wat de kiosk toont:** alleen de tegels – zonder podium, bewerken en menu. Welke layouts, bepaal je in de app: kies een layout,
dan ☰ › “🖥 Vrijgeven voor de kiosk” (nogmaals: “Van de kiosk verwijderen”). Zijn er meerdere vrijgegeven, dan schakel je op de kiosk bovenaan tussen ze om.
Zonder vrijgave toont de kiosk de eerste eigen layout.

**Pictogrammen op het bureaublad van de Pi** (bij Pi met desktop, eenmalig aangemaakt): *LightDeck Console* (app in een venster), *LightDeck Kiosk*
(volledig scherm), *LightDeck Befehle* (status en opdrachtenoverzicht in de terminal), *LightDeck Update*, *LightDeck neu starten*.
Verwijderde komen bij de update niet terug; opnieuw aanmaken met `lightdeck desktop-symbole`.

Bijwerken kan ook in de app: ☰ › Update. De oudere opdracht `lightdeck-update` (met opties zoals `--kiosk`) werkt nog steeds.

## 6. Armaturen aansluiten

1. Steek een **USB-DMX-adapter** (bijv. Enttec DMX USB Pro, Enttec Open DMX, Eurolite USB-DMX512 Pro, DMXKing) in de Pi
   en sluit de DMX-kabel aan op het eerste armatuur.
2. Tik in LightDeck onder **Instellen › DMX & ingangen** bij “USB-DMX-adapter” op **↻ Opnieuw zoeken**. De adapter verschijnt
   met naam en serienummer.
3. Kies bovenaan in de tabel bij **Universe 1** onder “Uitgang” de adapter.
4. Trek onder **Instellen › Mengpaneel** adres 1 omhoog: reageert het armatuur?
   - **Nee?** Wijzig bij “USB-DMX-adapter” het **type** en probeer opnieuw. Vuistregel:
     Enttec **DMX USB Pro** en DMXKing ultraDMX → “Pro RX/TX” · Enttec **Open DMX** en goedkope adapters zonder display → “Open TX” ·
     Eurolite USB-DMX512 PRO → “Eurolite” · Enttec Pro Mk2 → “Pro Mk2”.
   - Flikkering bij “Open TX”? Zet de **verzendsnelheid** op 30 Hz of lager.
   - Verschijnt de adapter helemaal niet: probeer een andere USB-poort, herstart de Pi (menu › Herstart).
5. **Art-Net/sACN** (netwerkknooppunt in plaats van USB): ook onder Instellen › DMX & ingangen, stel via ⚙ doel-IP en Universe in.

## 7. Wifi in volle ruimtes

Veel mensen in de ruimte betekent veel telefoons op 2,4 GHz – de verbinding met tablet en telefoon wordt dan traag of valt weg.
LightDeck toont dat linksboven („Verbinding weg … stand van …”) en verbindt zelf opnieuw. Beter is het niet zo ver te laten komen:

- **Energiebesparing van de wifi op de Pi uitzetten.** Raspberry Pi OS zet die standaard aan; de Pi antwoordt dan vertraagd en
  verbindingen vallen weg. Eenmalig op de Pi (via ssh):
  **De LightDeck-installer doet dit automatisch** (bij een nieuwe installatie of als je de installer opnieuw uitvoert). Met de hand, indien nodig:
  ```
  printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/lightdeck-wifi-powersave.conf
  sudo iw dev wlan0 set power_save off
  ```
  Controleren: `iw dev wlan0 get power_save` toont `Power save: off`.
- **Een eigen wifi-router/access point in plaats van de hotspot van de Pi.** De ingebouwde radio van de Pi is zwak. Beter: een kleine router
  alleen voor de techniek, de Pi met een **netwerkkabel** eraan.
- Gebruik **5 GHz** (eigen naam voor het 5-GHz-netwerk, tablet en telefoon daar aanmelden). Kies op 2,4 GHz een vast kanaal
  (1, 6 of 11).
- **Plaatsing:** router of Pi hoog en met zichtlijn naar de tafel, niet in een metalen behuizing, niet achter het rack of onder de tafel.
- In de interface bespaart het **verbergen van het ruimtebeeld** data als je het niet nodig hebt – LightDeck stuurt dat apparaat dan geen lopende lichtwaarden.

## Als er iets niet werkt

- Draait LightDeck? `lightdeck status`
- Logboek bekijken: `lightdeck protokoll`
- Herstarten: `lightdeck neustart`, of in LightDeck onder ☰ › “Logboek & herstart”.
- Kiosk op het scherm weg (alleen achtergrondbeeld te zien): `lightdeck kiosk neu`
- `lichtpult.local` niet bereikbaar: zoek het IP-adres van de Pi op in de router, of voer op de Pi `lightdeck adresse` uit.
