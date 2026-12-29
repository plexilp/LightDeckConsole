# LightDeck Console na serwerze (Docker/Portainer)

Do wypróbowania i pokazów bez własnego urządzenia, np. na wynajętym serwerze. Nie ma tam podłączonych opraw.
Do prawdziwego światła LightDeck należy do Raspberry Pi lub komputera z adapterem DMX (zobacz [Raspberry Pi](RASPBERRY-PI.md)).

GitHub buduje po każdym udanym teście gotowy obraz: `ghcr.io/plexilp/lightdeckconsole:entwicklungsstand`
(najnowsza przetestowana wersja) lub `:stabil` (wersja wydana). Serwer nie musi więc niczego kompilować.

## 1. Obraz

Obraz jest publiczny, Portainer nie potrzebuje logowania do GitHuba. (Jeśli pobieranie mimo to kończy się
błędem „unauthorized”: sprawdź widoczność na GitHubie w Packages › lightdeckconsole › Package settings.)

## 2. Port

Stack zajmuje na stałe port **9062** (tylko lokalnie, `127.0.0.1`). Dla Caddy w centralnym pliku `/opt/ports-caddy.env`:

```
PORT_LIGHTDECK=9062
```

Potem `sudo systemctl restart caddy` – `reload` nie wczytuje nowych wierszy tego pliku.

## 3. Utworzenie stacku w Portainerze

**Stacks › Add stack › Repository:**

- Repository URL: `https://github.com/plexilp/LightDeckConsole`
- Reference: `refs/heads/develop` (wersja rozwojowa) – później `refs/heads/master` dla „Stabil”
- Compose path: `lightdeck/docker/server/docker-compose.yml`
- **Deploy the stack**

Dla „Stabil” dodatkowo w `/opt/ports-caddy.env`: `LIGHTDECK_IMAGE_TAG=stabil`.

## 4. Caddy (z Authelią)

W `/etc/caddy/Caddyfile`, tak jak przy innych chronionych stronach:

```
dmx.plexdev.de {
    import authelia
    import proxy {$PORT_LIGHTDECK}
}
```

`sudo systemctl reload caddy` – potem LightDeck jest dostępny pod `https://dmx.plexdev.de/app/`.
Z `redir / /app/` w bloku także `https://dmx.plexdev.de/` prowadzi prosto tam.

- Za Authelią LightDeck nie potrzebuje własnego hasła: kto jest zalogowany w Authelii, może wszystko.
  **Bez Authelii** od razu ustaw hasło administratora w ☰ › Dostęp, inaczej każdy z internetu może wszystko.
- Nazwa `dmx.plexdev.de` jest zezwolona w pliku stacku (`LDC_ALLOWED_HOSTS`). Każdą inną nazwę trzeba tam
  wpisać, inaczej LightDeck odrzuca wszystkie zapytania (przeglądarka, Companion, skrypty) (ochrona przed DNS rebinding).
- Do wypróbowania: ☰ › Wczytaj projekt przykładowy.
- **WebSocket za Caddy:** Caddy przekazuje połączenie bez limitu czasu, a LightDeck co 5 s wysyła sygnał życia (ping) – pasuje to też do proxy z limitem bezczynności 60 s. `reload` Caddy zamyka jednak wszystkie otwarte połączenia (urządzenia łączą się ponownie po 1–2 s). Aby tego uniknąć, dodaj wiersz `stream_close_delay 5m` w bloku `reverse_proxy … { }` (Caddy od 2.7).
  Z `import proxy …` to nie zadziała; zamiast tego użyj `reverse_proxy 127.0.0.1:{$PORT_LIGHTDECK} { stream_close_delay 5m }`.

## 5. Aktualizacja

**Przyciskiem w LightDeck (zalecane):**

1. W Portainerze przy stacku włącz **GitOps updates**, mechanizm **Webhook**, **Re-pull image** włączone.
   Skopiuj wyświetlony adres webhooka.
2. Wpisz go w `/opt/ports-caddy.env`:
   `LIGHTDECK_UPDATE_WEBHOOK=<adres webhooka>`
   (adres musi być osiągalny z kontenera, np. przez waszą domenę Portainera).
3. Wdróż stack jeszcze raz (**Pull and redeploy**).

Potem LightDeck pokazuje w **☰ › Aktualizacja** (czerwona kropka przy menu), gdy jest nowa wersja.
„Aktualizuj teraz” każe Portainerowi pobrać nowy obraz i uruchomić kontener ponownie (1–2 minuty).
Projekty i ustawienia leżą w wolumenie `lightdeck-data` i zostają zachowane.

**Automatycznie (Portainer odpytuje repozytorium Git, „Polling”):**

Portainer wdraża na nowo, gdy tylko w obserwowanej gałęzi pojawi się nowy commit. Na `develop` commit pojawia się jednak
od razu, a pasujący obraz Dockera dopiero po ok. 25 minutach (po testach) – Portainer pobierał wtedy jeszcze stary obraz
i później już nigdy więcej. Dlatego CI ustawia własne gałęzie dopiero, **gdy obraz jest opublikowany**:

| Kanał | Gałąź dla Portainera | Tag obrazu |
|---|---|---|
| Wersja rozwojowa | `server-entwicklungsstand` | `entwicklungsstand` |
| Stabilna | `server-stabil` | `stabil` |

W Portainerze przy stacku: **GitOps updates** włączone, mechanizm **Polling**, **Repository reference**
`refs/heads/server-entwicklungsstand` (lub `refs/heads/server-stabil`), **Re-pull image** włączone.
Potem każda nowa wersja jest na serwerze najpóźniej o jeden interwał odpytywania po zielonym CI.

**Ręcznie:** w Portainerze przy stacku **Pull and redeploy** (z „Re-pull image”).

Jeśli wasza wersja Portainera nie oferuje webhooka, LightDeck mimo to pokazuje, że jest aktualizacja – brakuje wtedy
tylko przycisku.
