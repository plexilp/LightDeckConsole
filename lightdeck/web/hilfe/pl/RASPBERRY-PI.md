# LightDeck Console na Raspberry Pi

Tak Raspberry Pi 4 lub 5 staje się pulpitem świetlnym. Na Pi nic się nie kompiluje: pobiera gotowe, przetestowane pakiety z GitHuba.
Aktualizacje wykonuje się jednym poleceniem.

Co działa na końcu:
- LightDeck Console jako usługa. Startuje razem z Pi, także bez ekranu.
- Obsługa w przeglądarce z każdego telefonu, tabletu lub komputera w tej samej sieci Wi-Fi: `http://lichtpult.local:9999/app/`.
- Na życzenie ekran dotykowy przy Pi pokazuje LightDeck na pełnym ekranie jako pulpit świetlny.
- Na życzenie VNC: widzisz i obsługujesz ekran Pi z komputera.

## 1. Przygotowanie karty pamięci (na komputerze, ok. 10 minut)

1. Zainstaluj **Raspberry Pi Imager**: https://www.raspberrypi.com/software/
2. Wybierz urządzenie (Raspberry Pi 4 lub 5), system **„Raspberry Pi OS (64-bit)”**. Z ekranem wybierz wersję **z pulpitem**,
   bez ekranu wystarczy „Lite”. Wybierz kartę pamięci.
3. W „Dostosuj ustawienia” (koło zębate lub „Edytuj”):
   - **Nazwa hosta:** `lichtpult`. Wtedy Pi nazywa się w sieci `lichtpult.local`.
   - Ustaw **nazwę użytkownika i hasło**, np. `licht`.
   - Wpisz **Wi-Fi** (SSID i hasło), kraj `PL`.
   - Karta „Usługi”: **włącz SSH** (z hasłem).
4. Zapisz, włóż kartę do Pi, włącz. Pierwsze uruchomienie trwa 2–3 minuty.

## 2. Instalacja LightDeck Console (jedno polecenie, ok. 5 minut)

Na komputerze otwórz terminal. W Windows np. „Windows PowerShell”, potem:

```sh
ssh licht@lichtpult.local
```

Za pierwszym razem odpowiedz na pytanie `yes` i wpisz hasło. Potem na Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Skrypt zadaje kilka krótkich pytań (po niemiecku):
- **Pełny ekran na wyświetlaczu:** Ekran przy Pi pokazuje po starcie LightDeck (ekran dotykowy jako pulpit świetlny).
- **Wyłącz ekran** po 10 minutach bez obsługi. Dotknięcie go budzi.
- Włączyć **VNC**.
- **Automatyczne aktualizacje** co noc o 3:30. Zalecenie: wyłączone, lepiej aktualizować samemu, aby przed nabożeństwem nic się nie zmieniło.

Na końcu pokazuje adres. **Hasła na początku nie ma:** każdy w sieci Wi-Fi może wszystko. Zabezpieczysz to w każdej chwili w
LightDeck w ☰ › „Dostęp i PIN-y” › „Zabezpiecz dostęp”, z hasłem administratora, PIN-ami i rolami.
Z ekranem potem raz uruchom ponownie: `sudo reboot`.

Kto chce najpierw zobaczyć, co się stanie: dopisz do polecenia `-s -- --probelauf` (`… | bash -s -- --probelauf`). Wtedy nic nie jest zmieniane (próba na sucho).

## 3. Obsługa

- W przeglądarce: **`http://lichtpult.local:9999/app/`**. Jeśli `.local` nie działa na telefonie: użyj adresu IP, który pokazał skrypt.
- W LightDeck w ☰ › „Otwórz na telefonie/tablecie” jest kod QR do zeskanowania.
- Na ekranie dotykowym: działa na pełnym ekranie. Wyjście przez `Alt+F4` (klawiatura lub przez VNC).
- **Do wypróbowania:** ☰ › „🎁 Wczytaj projekt przykładowy” (jako admin) wczytuje gotowy kościół z oprawami, scenami i chase’em.

Polecenie `lightdeck` używa niemieckich podpoleceń: `an` = włącz, `aus` = wyłącz.

## 4. Ekran Pi przez VNC

VNC pokazuje na komputerze ekran Pi i pozwala go obsługiwać myszą i klawiaturą. Do samego sterowania światłem nie jest
potrzebne, to działa w przeglądarce. VNC przydaje się, aby coś ustawić na Pi (Wi-Fi, ekran, zakończenie pełnego ekranu).

**Włączenie na Pi** (jeśli nie odpowiedziano już „tak” przy instalacji):

```sh
lightdeck vnc an
sudo reboot
```

Alternatywnie ręcznie: `sudo raspi-config` → *Interface Options* → *VNC* → *Yes*.

**Połączenie z komputera:**

1. Zainstaluj **RealVNC Viewer**: https://www.realvnc.com/pl/connect/download/viewer/ (bezpłatny, można używać bez konta).
   Pomiń przez „Use RealVNC Viewer without signing in”.
2. W polu adresu u góry wpisz **`lichtpult.local`** lub IP Pi (np. `192.168.178.78`). Enter.
3. Wpisz nazwę użytkownika i hasło **Pi**, czyli te z Raspberry Pi Imager, nie hasło LightDeck.
4. Pojawia się ekran Pi, przy działającym pełnym ekranie z LightDeck. **Wyjście z pełnego ekranu:** `Alt+F4`.

**Gdy nie działa:**
- „Połączenie odrzucone”: VNC nie działa. Na Pi wykonaj `lightdeck vnc an`, potem `sudo reboot`.
- Sprawdź, czy VNC działa: `ss -ltn | grep 5900`. Wiersz z `:5900` oznacza: VNC czeka na połączenia.
- Czarny lub malutki obraz przy Pi **bez** podłączonego ekranu: `sudo raspi-config` → *Display Options* →
  *VNC Resolution* → np. 1920x1080, potem uruchom ponownie.
- Pi musi działać z pulpitem („Raspberry Pi OS with desktop”) i logować się automatycznie. W Imagerze to ustawienie domyślne.
  W wersji „Lite” nie ma ekranu, który VNC mogłoby pokazać.
- Zamiast RealVNC działa też **TigerVNC Viewer**. Adres wtedy `lichtpult.local:5900`.

### 4b. Ekran Pi w przeglądarce (bez programu Viewer, także bez monitora przy Pi)

Dla Pi **bez podłączonego ekranu**: Pulpit Pi pojawia się w przeglądarce, na komputerze i na tablecie.
Warunkiem jest „Raspberry Pi OS (64-bit)” **z pulpitem**.

1. Włącz na Pi (przy pierwszej instalacji padnie takie pytanie):
   ```sh
   lightdeck vnc-browser an
   sudo reboot
   ```
2. Otwórz w przeglądarce: **`https://lichtpult.local:6080`**. Uwaga: **https**, nie http.
3. Przeglądarka ostrzeże za pierwszym razem („Połączenie nie jest prywatne”), bo Pi sam wystawił swój certyfikat.
   Wybierz *Zaawansowane* → *Przejdź do lichtpult.local*. To potrzebne tylko raz.
4. Wpisz nazwę użytkownika i hasło **Pi**. Wtedy pojawia się pulpit.

Dlaczego https: Szyfrowanie VNC w Raspberry Pi OS wymaga funkcji przeglądarki, które istnieją tylko przez https.
Wyłączenie: `lightdeck vnc-browser aus`.

> **Znany problem:** Przy domyślnym ustawieniu Raspberry Pi OS (wayvnc) przeglądarka może odrzucić logowanie
> („Failed to connect to server”, w konsoli „Unsupported security types (types: 262)”). Dopóki to nie zostanie rozwiązane, użyj
> **RealVNC Viewer** (sekcja 4), który działa z tym samym ustawieniem.

## 5. Polecenie `lightdeck` – wszystko na Pi

Przez `ssh` na Pi (np. `ssh licht@lichtpult.local`), potem – **bez sudo**, polecenie samo zapyta, gdy trzeba:

```sh
lightdeck hilfe               # pokaż wszystkie polecenia
lightdeck status              # czy LightDeck działa? wersja, adresy, ustawienia
lightdeck adresse             # adresy dla telefonu, tabletu i komputera
lightdeck version

lightdeck start | stopp | neustart
lightdeck autostart an|aus    # start razem z Pi
lightdeck protokoll           # dziennik na żywo (Ctrl+C kończy)

lightdeck update              # pobierz najnowszą wersję – projekty i ustawienia zostają
lightdeck fassung stabil      # odtąd tylko wydane wersje (… entwicklung: najnowszy przetestowany stan)

lightdeck kiosk an|aus        # ekran przy Pi pokazuje Kiosk na pełnym ekranie (tylko kafelki, bez sceny i edycji)
lightdeck kiosk neu           # otwórz Kiosk na ekranie od nowa (np. po Alt+F4)
lightdeck bildschirm-aus an|aus   # wyłącz ekran po 10 minutach bez obsługi
lightdeck vnc an|aus          # VNC (sekcja 4)
lightdeck vnc-browser an|aus  # ekran Pi w przeglądarce (sekcja 4b)
lightdeck auto-update an|aus  # aktualizuj co noc o 3:30
lightdeck einstellungen       # zapisane ustawienia

lightdeck deinstallieren          # usuń LightDeck, projekty zostają
lightdeck deinstallieren --alles  # dodatkowo usuń projekty i ustawienia (najpierw zrób kopię!)
```

Po `kiosk` lub `vnc` uruchom raz ponownie: `sudo reboot`.

**Kiosk na nowszych Pi (pulpit Wayland):** LightDeck pojawia się jako zmaksymalizowane okno bez paska adresu, pasek zadań pozostaje
widoczny. Prawdziwy pełny ekran w Chromium pozostaje tam na niektórych wyświetlaczach pusty. Kto mimo to chce spróbować:
`echo LDC_KIOSK_VOLLBILD=1 > ~/.config/lightdeck/kiosk.env`, potem `lightdeck kiosk neu`.

**Co pokazuje Kiosk:** tylko kafelki – bez sceny, edycji i menu. Które layouty, ustawiasz w aplikacji: wybierz layout,
potem ☰ › „🖥 Udostępnij dla Kiosku” (jeszcze raz: „Usuń z Kiosku”). Gdy udostępniono kilka, przełączasz się między nimi u góry Kiosku.
Bez udostępnienia Kiosk pokazuje pierwszy własny layout.

**Ikony na pulpicie Pi** (przy Pi z pulpitem, tworzone raz): *LightDeck Console* (aplikacja w oknie), *LightDeck Kiosk*
(pełny ekran), *LightDeck Befehle* (status i przegląd poleceń w terminalu), *LightDeck Update*, *LightDeck neu starten*.
Usunięte nie wracają przy aktualizacji; utworzysz je ponownie przez `lightdeck desktop-symbole`.

Aktualizować można też w aplikacji: ☰ › Aktualizacja. Starsze polecenie `lightdeck-update` (z opcjami jak `--kiosk`) nadal działa.

## 6. Podłączanie opraw

1. Włóż **adapter USB-DMX** (np. Enttec DMX USB Pro, Enttec Open DMX, Eurolite USB-DMX512 Pro, DMXKing) do Pi,
   kabel DMX do pierwszej oprawy.
2. W LightDeck w **Konfiguracja › DMX i wejścia** przy „Adapter USB-DMX” dotknij **↻ Szukaj ponownie**. Adapter pojawia się
   z nazwą i numerem seryjnym.
3. U góry w tabeli przy **Universe 1** w „Wyjście” wybierz adapter.
4. W **Konfiguracja › Mikser** podnieś adres 1: Czy oprawa reaguje?
   - **Nie?** Przy „Adapter USB-DMX” zmień **Rodzaj** i spróbuj ponownie. Zasada kciuka:
     Enttec **DMX USB Pro** i DMXKing ultraDMX → „Pro RX/TX” · Enttec **Open DMX** i tanie adaptery bez wyświetlacza → „Open TX” ·
     Eurolite USB-DMX512 PRO → „Eurolite” · Enttec Pro Mk2 → „Pro Mk2”.
   - Migotanie przy „Open TX”? Ustaw **częstotliwość wysyłania** na 30 Hz lub mniej.
   - Adapter w ogóle się nie pojawia: spróbuj innego portu USB, uruchom Pi ponownie (Menu › Restart).
5. **Art-Net/sACN** (węzeł sieciowy zamiast USB): także w Konfiguracja › DMX i wejścia, przez ⚙ ustaw docelowy IP i Universe.

## 7. Wi-Fi w pełnej sali

Dużo ludzi w sali to dużo telefonów w paśmie 2,4 GHz – połączenie z tabletem i telefonem staje się wolne albo się zrywa.
LightDeck pokazuje to w lewym górnym rogu („Brak połączenia … stan sprzed …”) i sam łączy się ponownie. Lepiej jednak do tego nie dopuścić:

- **Wyłącz oszczędzanie energii Wi-Fi na Pi.** Raspberry Pi OS włącza je domyślnie; Pi odpowiada wtedy z opóźnieniem,
  a połączenia się zrywają. Jednorazowo na Pi (przez ssh):
  **Instalator LightDeck robi to automatycznie** (przy nowej instalacji lub ponownym uruchomieniu instalatora). Ręcznie, jeśli trzeba:
  ```
  printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/lightdeck-wifi-powersave.conf
  sudo iw dev wlan0 set power_save off
  ```
  Sprawdzenie: `iw dev wlan0 get power_save` pokazuje `Power save: off`.
- **Osobny router/punkt dostępowy Wi-Fi zamiast hotspotu Pi.** Wbudowane radio Pi jest słabe. Lepiej: mały router
  tylko dla techniki, a Pi podłączone **kablem sieciowym**.
- Używaj **5 GHz** (osobna nazwa sieci 5 GHz, tam podłącz tablet i telefon). W paśmie 2,4 GHz wybierz stały kanał
  (1, 6 lub 11).
- **Ustawienie:** router lub Pi wysoko i w linii wzroku do stołu, nie w metalowej obudowie, nie za rackiem ani pod stołem.
- W interfejsie **ukrycie widoku sali**, gdy nie jest potrzebny, oszczędza dane – LightDeck nie wysyła wtedy temu urządzeniu bieżących wartości światła.

## Gdy coś nie działa

- Czy LightDeck działa? `lightdeck status`
- Zobacz dziennik: `lightdeck protokoll`
- Uruchom ponownie: `lightdeck neustart` lub w LightDeck w ☰ › „Dziennik i restart”.
- Kiosk zniknął z ekranu (widać tylko tapetę): `lightdeck kiosk neu`
- `lichtpult.local` nieosiągalny: sprawdź adres IP Pi w routerze lub na Pi `lightdeck adresse`.
