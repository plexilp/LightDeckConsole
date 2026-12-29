# LightDeck Console przez HTTPS

LightDeck Console mówi po HTTP na porcie 9999, a po włączeniu także po **HTTPS** (domyślny port 9443). We własnej sieci Wi-Fi zwykle wystarcza HTTP.
HTTPS warto włączyć w tych przypadkach:

- **Polecenia głosowe przez mikrofon** (🎤) i **„Kopiuj link”**. Przeglądarki pozwalają na jedno i drugie tylko przez HTTPS
  (lub bezpośrednio na urządzeniu przez `localhost`). Bez HTTPS polecenia nadal działają jako tekst.
- **Kolor z kamery** (wybór koloru › 📷 Kamera). Bez HTTPS działa tam „🖼 Obraz” lub „📸 Zdjęcie”.
- Sieć Wi-Fi **nie jest zaufana**, np. otwarta sieć dla gości. Hasła i PIN-y idą wtedy przez sieć bez szyfrowania.

## Wbudowane: HTTPS bezpośrednio w LightDeck (zalecane)

Bez internetu i bez dodatkowych programów. LightDeck tworzy w tym celu własny **urząd certyfikacji (CA)** na urządzeniu.

1. W aplikacji jako administrator: włącz **⚙ Ustawienia › System › 🔒 HTTPS**. Port: 9443 (można zmienić, 1024–65535).
2. **Zainstaluj certyfikat raz na każdym urządzeniu:** „📲 Zainstaluj certyfikat” otwiera stronę z kodem QR. Zeskanuj go telefonem
   (albo otwórz `http://<pi>.local:9999/zertifikat`), dotknij „Pobierz certyfikat” i postępuj według instrukcji dla Androida, iPhone/iPad lub Windows.
   „Sprawdź” testuje, czy urządzenie ufa certyfikatowi (✓).
3. Następnie otwórz aplikację przez `https://<pi>.local:9443/app/` lub `https://<IP>:9443/app/`. Kamera i mikrofon już działają.

Warto wiedzieć:

- Klucze zostają tylko na urządzeniu (`~/.qlcplus/lightdeck-tls`, czytelne tylko dla użytkownika). Nigdy nie trafiają do projektów, eksportów ani kopii zapasowych.
- Certyfikat serwera jest ważny 397 dni i odnawia się sam, także po zmianie adresu IP lub nazwy. „Odnów certyfikat” robi to ręcznie.
  CA pozostaje ten sam, więc urządzenia, które go zainstalowały, nadal ufają.
- **Porównaj odcisk:** strona certyfikatu i ustawienia pokazują odcisk SHA-256 urzędu CA. Muszą się zgadzać.
- **Przekieruj HTTP na HTTPS** (przełącznik, domyślnie wyłączony): strony w przeglądarce przechodzą wtedy na HTTPS. Strona certyfikatu, pobieranie
  i API (np. dla Companion) pozostają dostępne przez HTTP.
- **Port 443** (adres bez `:9443`): na Pi uruchom raz `lightdeck-update --https-443` (albo `lightdeck https-443 an`), potem wybierz port 443 w aplikacji.
- Jeśli przekazujesz urządzenie dalej, usuń z telefonów CA „LightDeck Console lokale CA (…)”.

## Alternatywa: Caddy jako pośrednik

Najprościej postawić przed nim **Caddy** jako pośrednika (reverse proxy). Caddy samo tworzy certyfikaty.

## 1. Instalacja Caddy (Raspberry Pi OS / Debian 12)

```sh
sudo apt install caddy
```

## 2. `/etc/caddy/Caddyfile`

Zamiast `raspberrypi` wpisz nazwę swojego Pi (`hostname`), zamiast IP – jego stały adres w sieci Wi-Fi:

```
raspberrypi.local, 192.168.1.50 {
    tls internal
    reverse_proxy 127.0.0.1:9999
}
```

Potem: `sudo systemctl reload caddy`. Interfejs jest wtedy dostępny pod `https://raspberrypi.local/app/`.

Uwagi do konfiguracji:

- `tls internal` oznacza: Caddy jest własnym urzędem certyfikacji. Dla urządzeń w sieci lokalnej nie ma innej drogi,
  bo publiczne certyfikaty (Let's Encrypt) dostaje tylko domena osiągalna z internetu.
- Nagłówek `Host` i WebSockets Caddy przekazuje dalej samo, poprawnie. Sprawdzanie pochodzenia w LightDeck Console (Origin) się zgadza.
- **WebSocket za Caddy:** Caddy przekazuje połączenie bez limitu czasu, a LightDeck co 5 s wysyła sygnał życia (ping) – pasuje to też do proxy z limitem bezczynności 60 s. `reload` Caddy zamyka jednak wszystkie otwarte połączenia (urządzenia łączą się ponownie po 1–2 s). Aby tego uniknąć, dodaj wiersz `stream_close_delay 5m` w bloku `reverse_proxy … { }` (Caddy od 2.7).
- Dostęp pod **własną nazwą domeny** (np. `licht.mojkosciol.pl`)? Wtedy trzeba tę nazwę zezwolić, inaczej
  LightDeck Console odrzuca wszystkie zapytania (przeglądarka, Companion, skrypty) (ochrona przed DNS rebinding): w `/etc/default/lightdeck-console`
  wpisz `LDC_ALLOWED_HOSTS=licht.mojkosciol.pl` (kilka po przecinku). Adresy IP, `localhost`, nazwy bez kropki
  i lokalne końcówki jak `.local`, `.lan` czy `.fritz.box` działają zawsze.
  Wpis zaczynający się od kropki obejmuje wszystkie nazwy pod nim: `.firma.de` zezwala na `pc.firma.de` (domena Windows, Tailscale `.ts.net`, MyFRITZ).
  Odrzucone nazwy trafiają raz do dziennika.

## 3. Jednorazowo potwierdź certyfikat na telefonach i tabletach

Przy `tls internal` urządzenia nie znają urzędu certyfikacji Caddy i najpierw ostrzegają. Dwie drogi:

- **Prosta:** Potwierdź ostrzeżenie w przeglądarce jeden raz („Mimo to kontynuuj”). Mikrofon działa potem
  zwykle w Chrome/Androidzie. Safari na iPhonie wymaga natomiast drogi właściwej.
- **Właściwa:** Zainstaluj certyfikat główny na urządzeniach. Na Pi leży w
  `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`.
  - **Android:** Ustawienia › Zabezpieczenia › Szyfrowanie › Zainstaluj certyfikat (CA).
  - **iPhone/iPad:** Otwórz plik, zainstaluj profil, potem włącz w Ustawienia › Ogólne › Informacje › Ustawienia zaufania certyfikatów.

## 4. Opcjonalnie: zablokuj HTTP z zewnątrz

Kto chce już tylko HTTPS, niech LightDeck Console na porcie 9999 będzie dostępny tylko lokalnie. Można np. firewallem
(`sudo ufw allow 443/tcp`, `sudo ufw deny 9999/tcp`) zablokować port z zewnątrz. Caddy nadal dociera do niego przez `127.0.0.1`.
Dla kodu QR w menu otwórz wtedy adres HTTPS: pokazuje on zawsze adres, pod którym strona jest właśnie otwarta.

## Docker

W trybie Docker (zobacz `lightdeck/docker/`) port jest już związany tylko z `127.0.0.1:9060`. Caddy (lub inny
reverse proxy) na hoście przekazuje dalej, np. `reverse_proxy 127.0.0.1:9060`. Z prawdziwą domeną dostaje się tam
także publiczny certyfikat.
