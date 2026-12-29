# LightDeck Console – Instrukcja

LightDeck Console to sterowanie światłem w przeglądarce. Działa na małym komputerze (np. Raspberry Pi) bez ekranu.
Obsługujesz je z telefonu, tabletu lub komputera w tej samej sieci Wi-Fi. LightDeck Console jest **forkiem QLC+** (Q Light Controller Plus).
Technika świetlna pod spodem to QLC+, a na niej nowy, prosty interfejs.

Dotknij sekcji, aby ją rozwinąć, lub wyszukaj u góry hasło (np. „Pauza”, „Mikrofon”, „Adres”).

## Otwieranie w przeglądarce

- `http://<IP-Pi>:9999/app/` – interfejs LightDeck. IP pokazuje np. router lub na Pi `hostname -I`.
- Zwykle działa też nazwa: `http://<nazwa-Pi>.local:9999/app/` (np. `raspberrypi.local`). Pakiet rejestruje w tym celu LightDeck Console w sieci przez mDNS (Avahi); niektóre starsze telefony z Androidem nie znają `.local` – użyj wtedy IP lub kodu QR.
- Mikrofon 🎙 wymaga HTTPS – zobacz [HTTPS.md](HTTPS.md) (Caddy przed spodem, ok. 5 minut). Dyktowanie na klawiaturze telefonu działa także bez tego.
- Po instalacji LightDeck jest **otwarty**: każdy w sieci Wi-Fi może wszystko, bez hasła.
- Zabezpieczenie: ⚙ Ustawienia › „Dostęp” › **„Zabezpiecz dostęp”**, ustaw hasło administratora. Potem inni bez logowania mogą tylko oglądać
  (do ustawienia aż po „obsługa”), administratorzy logują się u góry po prawej. Dodatkowo są PIN-y dla operatora i technika.

**Otwarcie na telefonie:** ☰ › „📱 Otwórz na telefonie/tablecie (kod QR)” pokazuje kod QR. Zeskanuj go aparatem telefonu – telefon musi być w tej samej sieci Wi-Fi. Dla tabletów przy pulpicie jest w ☰ › „Link Kiosk dla tego layoutu …” kod QR, który pokazuje tylko wybrany layout.

**Kreatory** (☰ › „🪄 Kreatory”, wszystko opcjonalne, najpierw podgląd): gotowy **layout**, **nastroje kolorystyczne** jako sceny (ciepłe/zimne, rok liturgiczny, kolory dopełniające, gradient lewo→prawo, kolorowo wg grup), **efekty ruchu** dla Moving Heads (koło, ósemka, fala, wachlarz, Ballyhoo) i **szablony list cue** (nabożeństwo, nabożeństwo słowa, koncert, chrzest – nastroje odpowiednio wstępnie ustawione, każdy krok czeka na „Dalej”).

**Przycisk Wstecz** (przeglądarka lub telefon): cofa wewnątrz aplikacji – do poprzedniej sekcji lub podsekcji w Konfiguracji; gdy otwarte jest okno dialogowe, zamyka je.

**Jesteś tu nowy?** ☰ › „✓ Pierwsze kroki” prowadzi krok po kroku przez konfigurację (wyjście, oprawy, grupy, sala, sceny, zapis, PIN) i pokazuje, co jest już zrobione.

**Do wypróbowania:** ☰ › **Projekty …** › „🎁 Wczytaj projekt przykładowy” (jako admin) – „Nasz kościół”, „Kościół z Moving Heads” lub „Scena” z gotowymi oprawami, scenami i chase’ami. Zastępuje bieżący projekt. Do tego po trzy przykłady dla kategorii **sceny** (kabaret, teatr, zespół), **sale** (sala parafialna, aula, sala bankietowa), **kościoły** (nowoczesny kościół, kaplica, duży kościół z transeptem) i **na zewnątrz** (plener, dziedziniec z fasadą, festyn w ogrodzie).

**Wybierz tylko pomieszczenie (otoczenie):** przy nowym projekcie (☰ › Projekty › „Nowy projekt …”) albo później w Sala › Meble i sala › „🏛 Wczytaj otoczenie …” – z suwakami (rozmiar, rzędy, balkon, kratownice, transept, rozmiar namiotu …) i podglądem w 3D lub na rzucie. Oprawy, sceny, grupy i układy pozostają; na życzenie oprawy przesuwają się proporcjonalnie, a te poza nowym pomieszczeniem są wymienione. Miejsca na zewnątrz mają niebo i ziemię zamiast ścian i sufitu.

## Obsługa (od operatora)

Blackout, Wyłącz wszystko i Master widać we wszystkich sekcjach po prawej (na telefonie na dole).

### Nagłówek, narzędzia i kolory

Na górze zostają tylko: **kropka stanu** z „LightDeck”, obszary (Obsługa, Lista cue, Live, Konfiguracja, Sala), w Obsłudze duży
**✎ Edytuj**, **🧰 Narzędzia** i **☰**. W 🧰 są 👤 zaloguj/wyloguj, 🎤 Mów (klawisz V), ▭ Scena (klawisz S), pełny ekran i ponowne
załadowanie. Bez logowania **🔑 Zaloguj** jest od razu na górze. Wybór layoutu, **◐ Grupy** i **＋ Zapisz nastrój** są w Obsłudze nad
kafelkami. Długie rzędy przycisków pokazują główne akcje, rzadziej używane są pod **⋯ Więcej** (dotknięcie otwiera, dotknięcie obok lub
Escape zamyka). W trybie edycji cała powierzchnia ma **pomarańczową ramkę**, a u góry pasek „✎ Edytuj … ✓ Gotowe”.

Każdy obszar ma kolor – taki sam w zakładkach, nawigacji, nagłówkach i odnośnikach: **pomarańczowy** sceny, kolory, Obsługa (i wszystkie
główne przyciski) · **fioletowy** pieśni · **niebieski** listy cue, sekwencje, Planner · **turkusowy** efekty, ruchy, Live · **różowy** show,
audio i wideo · **zielony** sala, oprawy, grupy · **szary** system · **czerwony** zagrożenie (usuwanie, blackout, awaria).

### Kafelki, Master, Blackout

Każda scena i każdy chase to kafelek: dotknięcie włącza lub wyłącza. **Master** reguluje wszystko razem,
**Blackout** od razu gasi światło (dotknij jeszcze raz: znów włączone).

### Szybki dostęp do grup (◐)

Dotknij grupy, potem wybierz od razu kolor i jasność. To ma **pierwszeństwo przed scenami**, aż do „Zwolnij”.
Dotknięcie pola koloru po prawej otwiera **dużą paletę wyboru koloru** z „Ostatnio używane” i własnymi kolorami (paletami).
Wybór koloru ma trzy karty: **Kolory** (szablony, ostatnio używane, palety), **Pole kolorów** (odcień i nasycenie przeciągasz palcem,
pod spodem jasność) i **Regulatory** (czerwony, zielony, niebieski osobno, także jako liczba; u góry wartość hex). Pole kolorów i regulatory działają
**od razu** – w scenie widzisz kolor już podczas przeciągania. Dotyczy to każdego miejsca z punktem koloru (sceny, grupy, wzory RGB, layout).

**Biel i bursztyn automatycznie:** lampy z kanałem białym i/lub bursztynowym same używają tych diod, gdy wybierasz kolor. Biała część
koloru (najmniejsza z wartości czerwony/zielony/niebieski) trafia na białą diodę, ciepła reszta (czerwony z odrobiną zielonego) na bursztyn,
a w czerwonym/zielonym/niebieskim zostaje tylko reszta – dzięki temu „ciepła biel” świeci bielą z odrobiną bursztynu, „złoty” bursztynem,
„zimna biel” bielą z odrobiną niebieskiego. Najmocniejszy kanał stoi tak wysoko jak przy zwykłym mieszaniu RGB. **UV** automatyka nigdy nie
domiesza (prawie niewidoczne, sprawia, że białe rzeczy świecą) – UV tylko ręcznie. W karcie **Regulatory** biel i bursztyn są wtedy szare
z napisem „automatycznie”; przesuń jeden, a obowiązuje twoja wartość („ręcznie”), **↺ automatycznie** to cofa. Wyłączenie (dla całego projektu):
**Konfiguracja › DMX i wejścia › Automatycznie domieszaj biel i bursztyn** – wtedy mieszają tylko czerwony/zielony/niebieski jak dawniej.
Istniejące sceny zachowują swoje wartości, dopóki ponownie nie ustawisz koloru; części pieśni są przeliczane przy edycji. Palety kolorów zapisują
biel/bursztyn/UV na stałe – QLC+ stosuje je sam, bez automatyki. Karta **Kolory** zawiera wyraziste kolory sceniczne w kolejności koła barw i cztery odcienie bieli (od światła świecy do zimnej bieli); pod nimi, tylko gdy lampy mają dany kanał, szablony **z dodatkowymi diodami**: W, WW, KW (czysta biała dioda, ciepła, zimna), A (dioda bursztynowa) oraz UV lub UV+B (pełne UV z ciemnym fioletem lub niebieskim).

### Pobieranie koloru: pipeta, kamera, obraz

Na dole wyboru koloru (wszędzie, gdzie jest punkt koloru) pobierzesz kolor z rzeczywistości:

- **📷 Kamera:** tylna kamera z celownikiem pośrodku. Skieruj ją na coś kolorowego (sweter, materiał, kwiaty) – wybrane lampy pokazują
  kolor **od razu** (najwyżej 10 razy na sekundę). **„✓ Zastosuj”** zatrzymuje kolor, **„Anuluj”** przywraca poprzedni kolor. Kamera
  działa w przeglądarce tylko przez **HTTPS** lub bezpośrednio na urządzeniu (`localhost`); w przeciwnym razie pojawia się wskazówka z
  linkiem do [instrukcji HTTPS](HTTPS.md) i możliwość użycia obrazu.
- **🖼 Obraz / 📸 Zdjęcie:** wybierz obraz lub zrób zdjęcie (działa też bez HTTPS), potem dotknij obrazu lub przeciągnij celownik. Lupa
  pokazuje miejsce w powiększeniu, ramka w niej obszar pomiaru. Obraz zostaje na urządzeniu, nic nie jest wysyłane; duże zdjęcia są
  zmniejszane.
- **💧 Pipeta** (tylko Chrome/Edge na PC): pobierz kolor z dowolnego miejsca ekranu, np. z obrazu lub strony internetowej.

Mierzona jest **średnia małego obszaru** (15 × 15 pikseli), przy kamerze dodatkowo wygładzana w czasie. Potem kolor jest **wzmacniany**
dla światła: pełna jasność (jak jasno – ustawia suwak jasności) i mocniejsze nasycenie – czerwony sweter w świetle pokoju staje się
wyraźnie czerwony zamiast szaroczerwonego. Prawie szary staje się biały (lekki odcień zostaje, np. ciepła biel), bardzo ciemny staje się
czarny (lampy wyłączone). **„Kolor oryginalny (bez wzmocnienia)”** bierze kolor dokładnie tak, jak zmierzono. Biel, amber i UV lamp
LightDeck domiesza jak przy każdym innym kolorze.

### Layout „Automatyczny”

Bez własnego layoutu Obsługa pokazuje layout **Automatyczny**. Powstaje on z projektu i sam pozostaje aktualny – nowa scena, grupa lub
reguła pojawia się od razu, bez przeładowania. Puste strony są ukryte. Strony:

- **Wszystkie funkcje** – wszystkie kafelki z filtrem (sceny, chasery, efekty), jak dotąd.
- **Nastroje** – sceny jako kafelki z polem koloru, pogrupowane według folderów i piosenek.
- **Efekty** – wzory RGB (z małym podglądem), sekwencje, ruchy i kolekcje: kafelek do startu/stopu, obok suwak intensywności, u góry
  element **Tempo** dla wszystkiego, co ma tempo.
- **Grupy** – dla każdej grupy suwak jasności (ten sam regulator co każdy suwak grupy) oraz **Kolor** z **wł./wył.** Kolor działa jak szybki
  dostęp do grup (pierwszeństwo przed scenami), „wył.” zwalnia grupę.
- **Listy cue i pokazy** – element listy cue dla każdej listy, element pokazu dla każdego pokazu.
- **Muzyka** – „Światło do muzyki” wł./wył. oraz sceny uruchamiane przez reguły.

„Automatycznego” nie można edytować. Zamiast ✎ u góry jest **Kopiuj jako układ**: powstaje zwykły layout, który zmieniasz dowolnie (nowe
sceny nie pojawiają się tam już same). Jeśli kopia już istnieje, LightDeck pyta: nadpisać ją czy zachować obie.

### Edycja własnych layoutów

✎ **Edytuj**: dodawaj przyciski, fadery i nagłówki, twórz strony.
- **Rozmieszczanie:** przeciągaj elementy (przy krawędzi strona przewija się razem; na telefonie najpierw przytrzymaj chwilę, potem przeciągnij) lub użyj w menu **„⤵ Przenieś do …”**,
  aby wstawić je bezpośrednio pod nagłówkiem, na samą górę lub dół.
- **Menu** (prawy przycisk lub długie naciśnięcie): edytuj, przypisz klawisz, **🎛 Naucz klawisz lub MIDI** (po prostu naciśnij klawisz na kontrolerze
  lub na klawiaturze), otwórz scenę w Konfiguracji …
- **↶ ↷** na pasku edycji (lub Ctrl+Z / Ctrl+Y) cofają zmiany w layoucie.
- **Nowe sceny tutaj** (w „⋯ Strona i layout”): każda nowo utworzona scena trafia automatycznie jako kafelek na tę stronę – także gdy powstaje
  na innym urządzeniu, głosem lub jako kopia. Działa w kilku layoutach jednocześnie (po jednej stronie na layout).
- **Na stronę** (w „⋯ Strona i layout”): **tylko jedna scena włączona**, **Przenikanie** (np. 2 s) i **rozmieść swobodnie**: elementy stoją swobodnie z odstępami,
  przeciągnięcie je przestawia, róg zmienia rozmiar. Na telefonie układają się po kolei w kierunku czytania.
- **Rozmiar** zmieniasz w półkrokach (kafelek może mieć np. szerokość 1½). Małe kafelki wsuwają się w luki obok dużych.
- **Swobodnie rozmieszczone, ale na mniejszym ekranie** (np. zbudowane na PC, używane na Pi): wybierz w „Mniejsze ekrany” –
  **pomniejsz** (domyślnie: wszystko równomiernie mniejsze, układ jak zbudowano), **zawiń** (jeden pod drugim zgodnie z kierunkiem czytania) lub
  **przewijaj poziomo** (oryginalny rozmiar). Miarodajna jest szerokość, przy której ostatnio zmieniano pozycje.
- Elementy listy cue i tempa dopasowują się do małych kafelków: najpierw znikają dodatki (następny, notatki), potem przyciski zamieniają się w symbole.
- **🪄 Kreator layoutu:** buduje gotowy layout (nabożeństwo, uwielbienie/koncert lub prosty) z tego, co jest w projekcie.

### Specjalne elementy layoutu („+ Więcej …”)

- **Grupa solo:** zawsze tylko jedna scena włączona; z **Przejściem** nowa scena narasta, gdy stara wygasa.
- **Lista cue:** Dalej/Wstecz/⏸ Pauza/Stop na pulpicie. Opcjonalnie „Pokaż kroki”: przewijaj listę, dotknięcie przeskakuje do kroku,
  ⏭ pomija następny krok, ✎ zmienia kolejność kroków, edytuje notatki lub usuwa kroki. Przy stałym czasie trzymania działa odliczanie.
- **Pole XY** (ustawianie Moving Heads), **Wzory RGB** (wzór, kolor, jasność na żywo), **Zegar** (godzina, stoper, odliczanie),
  **Blackout/Wyłącz wszystko**, **Master/Submaster**, **Światło do muzyki**, **Tempo** (wystukaj rytm lub ustaw BPM – powiązane listy cue,
  wzory RGB i ruchy idą w tym tempie).
- **Fader „Jasność (dimmer) opraw/grup”:** reguluje dimmer dodatkowo do koloru sceny – aby kolory świeciły.
- **Takie same suwaki = jeden regulator:** suwaki z tym samym celem i tymi samymi ustawieniami (np. „Kanały” na tej samej grupie kanałów z tym
  samym od/do) dzielą jedną wartość – na wszystkich układach i urządzeniach gałka stoi tak samo, także po przeładowaniu. Jeśli suwaki z innymi
  ustawieniami, szybki dostęp lub test kanałów sterują tymi samymi kanałami, suwak pokazuje **„sterowane przez: …”** i przerywaną linią
  rzeczywiste wyjście. Wygrywa **ostatnio poruszony** (LTP): przesunięcie przejmuje kanały z powrotem. Zwolnienie na samym dole zwalnia tylko
  własne kanały – to, co trzyma inny suwak, zostaje. Suwaki jasności się mieszają (wygrywa najjaśniejszy).
- **Pokaz:** wybrany pokaz z ▶/⏸, ■, czasem, postępem (dotknięcie skacze), „następnie” i małymi przyciskami znaczników; notatki opcjonalnie.
  Klawisz na elemencie przełącza odtwarzanie/pauzę.
- **Obraz sali:** scena (widok 3D) jako kafelek – szerokość i wysokość jak każdy kafelek, przeciągnij za róg. Gdy stoi na stronie, duży obraz sali u góry znika. W jego ustawieniach (✎) **Widok: 3D lub rzut**.

### Kiosk na ekranie Pi

Mały ekran przy Pi pokazuje na pełnym ekranie tylko kafelki, Master, Blackout i Wyłącz wszystko – bez sceny, edycji i menu.
Które layouty: wybierz layout, potem ☰ › **„🖥 Kiosk …”** › zaznacz **„Pokaż ten layout także na ekranie Pi (pełny ekran Kiosk)”**. Gdy udostępniono kilka, przełączasz się między nimi u góry Kiosku.
Włączenie na Pi: `lightdeck kiosk an` (zobacz [Instrukcja Raspberry Pi](RASPBERRY-PI.md)).

### Obraz sali u góry: wysokość i wł./wył.

Pod obrazem sali jest **uchwyt** (mały pasek): przeciągnięcie zmienia wysokość, zapamiętywaną osobno dla sekcji (Obsługa, Lista cue, Na żywo …) i urządzenia;
**dwukrotne dotknięcie** resetuje. 🧰 Narzędzia › „▭ Scena” (lub klawisz S) całkowicie go ukrywa. Aby oszczędzić miejsce na tablecie: umieść obraz sali jako kafelek w layoucie.

### Wygląd: pasek master po lewej, scena po lewej lub prawej

⚙ Ustawienia › 📱 To urządzenie › **🪟 Wygląd**:

- **Pasek master** (Master, Blackout, Wszystko wył., Awaria): po prawej (jak dotąd) lub po lewej.
- **Scena** (widok 3D sali): u góry (jak dotąd), po lewej, po prawej lub wyłączona. Po lewej/prawej stoi obok treści – jak przy „Wybierz
  w sali” w edytorze scen. Pionowy **uchwyt** obok zmienia szerokość (zapamiętywana dla każdego obszaru), **podwójne stuknięcie** ją resetuje.
- Działa od razu i tylko na tym urządzeniu. Lewo/prawo od tabletu poziomo lub PC; na telefonie i w pionie scena zostaje u góry, a pasek master
  na dole.
- **Zapisz jako domyślne dla wszystkich urządzeń** (admin): urządzenia bez własnego wyboru przejmują je od razu, także nowe. Zapisane na
  konsoli, nie w projekcie. **↺ Przywróć domyślne** zapomina własny wybór tego urządzenia.

## Lista cue (od operatora)

Lista cue na nabożeństwo: „Teraz” i „Następny” duże, notatki do każdego kroku, **Dalej**.
- Działa też z **pilotem do prezentacji** (Page ↓ = dalej).
- **⏸ Pauza** obok Dalej/Stop wstrzymuje listę cue – wyraźnie oznaczone („⏸ Wstrzymano”, fioletowa ramka). ▶ wznawia,
  „Dalej” przechodzi od razu do następnego kroku.
- Jeśli krok ma stały czas trzymania, **odliczanie** pokazuje, kiedy pójdzie dalej.
- **＋ Sekwencja:** ustaw światło, „＋ Krok” zapisuje je jako następny krok (bez wcześniejszego tworzenia scen); „📷 przejmij” zastępuje światło kroku.
- **⋯ Więcej** › 📋 **W Plannerze** otwiera listę cue w Plannerze nabożeństwa. W **⋯ Więcej** są też ＋ Nowa lista cue, ＋ Sekwencja i ⧉ Duplikuj.
- **Widok pokazu** (przełącznik u góry „Lista | Pieśń | **Show**”): wybierz pokaz, duży czas (upłynęło i zostało), **▶ Odtwórz / ⏸ Pauza**,
  **■ Stop**, pasek postępu z kreskami znaczników (dotknięcie skacze tam), duże **przyciski znaczników** w ich kolejności
  („Refren ▶” – bieżący świeci; dla zespołu na żywo: skakanie zamiast stałych czasów), **Teraz gra** (ścieżka · scena, ile jeszcze)
  i **Następnie** z odliczaniem do następnego wpisu lub znacznika, do tego 📝 notatki pokazu i grających scen.
  Wszystkie urządzenia pokazują ten sam stan. Klawisze: spacja ▶/⏸, ←/→ poprzedni/następny znacznik (poprzedni: ponad 2 s w części = na jej początek).
- **Pokaz jako krok przebiegu:** po prostu wybierz pokaz jako krok (🎬). Gdy gra, lista pokazuje tam czas, postęp (dotknięcie skacze)
  i przyciski znaczników. W edytorze kroków przy pokazie: **„⏭ dalej po końcu pokazu”** – na końcu przebieg sam przechodzi do następnego
  kroku (także po pauzie lub skoku w pokazie); bez zaznaczenia czeka na „Dalej”.

### 📝 Notatki i skład (dla dźwięku i światła)

Kto robi też dźwięk, potrzebuje przy każdej pieśni i każdym kroku czegoś do przeczytania – i kto gra (mikrofony, spoty na solistów).
- **Pieśń** (Ustawienia › Pieśni, sekcja „4. Notatki i skład”): notatki do pieśni i **skład** – dla każdej osoby imię, instrument/rola,
  miejsce (opcjonalnie) i krótka notatka („mikrofon 4”). Imiona i role są podpowiadane; „⧉ Skład z …” przejmuje skład innej pieśni.
  **Notatki do części** („Refren: chór głośniej, więcej pogłosu”) są przy części.
- **Krok przebiegu** (edytor kroków, planer): tytuł (jedna linia, np. „Ewangelia”) i pod nim **notatka** (📝).
- **Sceny, przebiegi, wzory RGB, ruchy, kolekcje:** „📝 Notatka” w odpowiednim edytorze.
- **Podczas pracy:** Obsługa › Przebieg pokazuje duże wszystkie notatki bieżącego kroku (krok, pieśń i bieżąca część, skład, notatka
  nastroju), dla następnego krótki podgląd; pozycje z notatkami mają 📝. Na pasku pieśni 📝 rozwija notatki pieśni. Widok pieśni pokazuje
  je pod tytułem, skład jako kafelki („Anna · Śpiew · z przodu na środku”).
- **📝 Notatki** u góry przebiegu włącza lub wyłącza wyświetlanie **na danym urządzeniu** (np. włączone na tablecie dźwięku, wyłączone
  przy pulpicie światła). W elemencie układu „Pieśń”: zaznacz „📝 Pokaż notatki” w ustawieniach elementu.
- Widok wydruku zawiera notatki i skład; przy eksporcie/imporcie pieśni są przenoszone.

## Na żywo (wszyscy)

- **🩺 Diagnostyka** (u góry w Na żywo, także przez ☰ › Diagnostyka): ile opraw dostaje teraz sygnał, co działa, co jest nadpisane
  i które fadery nie stoją w pozycji wyjściowej (fadery jasności, fader odtwarzania sceny poniżej 100 %, Master, Blackout) –
  każdy osobno z ↺ z powrotem lub **🧯 Zresetuj wszystko**: wszystko wyłączone, wszystkie zwolnienia (także mikser), wszystkie fadery z powrotem, Master 100 %,
  Blackout wył. Przy oprawach **„tylko z sygnałem”** pokazuje tylko te, które właśnie dostają wartość; dotknięcie pokazuje, co na nie działa.
- Wskazówki (Blackout włączony? Master na dole?) i to, co właśnie działa (ze Stop).
- **Nadpisane:** szybki dostęp, mikser, fadery … – osobno „Zwolnij” lub **„Zwolnij wszystko”**. Wartości z miksera klasycznego
  interfejsu QLC+ są tam jako „Mikser interfejsu QLC+ (Simple Desk)”.
- Każda oprawa z kolorem i jasnością. **Dotknij oprawy:** co na nią działa, wszystkie kanały, 💡 zamiganie, **„Zwolnij tylko tę oprawę”**.

## Wyłącz wszystko i Zwolnij

- **Przytrzymaj „Wyłącz wszystko”**, aż pasek się wypełni (spacja: natychmiast): zatrzymuje wszystkie sceny i listy cue i zwalnia wszystko – kolory grup,
  mikser (także ten z interfejsu QLC+) i fadery jasności.
  Wystarczy krótkie przytrzymanie (niecała pół sekundy). Światło **wygasza się miękko** – czas (od natychmiast do 5 s, domyślnie 1,5 s) w
  Konfiguracja › DMX i wejścia przy „Master”; obowiązuje też dla „Wyłącz wszystko” przez klawisz/MIDI.
- **„Zwolnij wszystko”** (Na żywo › Nadpisane i w szybkim dostępie ◐) tylko zwalnia, sceny działają dalej.
- **🆘 Look awaryjny** (pod „Wyłącz wszystko”, na telefonie obok): duże okno wyboru z maks. 4 nastrojami ratunkowymi, np. „Światło sali”.
  Jedno dotknięcie zatrzymuje wszystko inne (jak „Wyłącz wszystko”, z tym samym czasem wygaszania), wyłącza blackout i uruchamia look – także w kiosku.
  Ustawia się je w Konfiguracja › DMX i wejścia › „🆘 Looki awaryjne”; na klawisz, numpad lub MIDI w „Klawisze & regulatory” („Klawisz: look awaryjny 🆘”).
  Operatorzy widzą przycisk dopiero, gdy ustawiono co najmniej jeden look.

## Konfiguracja (od technika)

### Orientacja: przegląd, okruszki, skoki, wyszukiwanie

- **⌂ Przegląd:** za pierwszym razem (oraz przez „⌂ Przegląd” na górze nawigacji lub pola wyboru) Konfiguracja otwiera stronę startową
  z kolorowymi kafelkami, pogrupowanymi: budowa · światło · nabożeństwo · przegląd. Każdy kafelek pokazuje liczbę i ostrzeżenia, np.
  „Pieśni 27 · 11 bez światła ⚠” lub „Urządzenia 13 · 2 bez miejsca w pomieszczeniu”. Pole **„Co chcesz ustawić?”** filtruje kafelki
  i znajduje też sceny, pieśni, przebiegi, grupy i urządzenia – dotknięcie je otwiera.
- **Okruszki** (tylko w Konfiguracji i Sali): „Konfiguracja › Pieśni › Wielki Boże › Refren” – każdy element można dotknąć, **←** cofa
  o krok (jak przycisk wstecz telefonu lub przeglądarki).
- **Chipy skoku** „Scena „Ciepła” ↗”: wszędzie, gdzie coś wskazuje na coś innego (pieśń → baza, scena części, efekty, przebieg pieśni;
  krok → scena/pieśń/show; element układu → funkcja; scena → „Używane przez”; grupa → sceny z jej lampami). Dotknięcie otwiera właściwy
  edytor z dokładnie tym elementem.
- **Chip powrotu:** po skoku na górze pojawia się „← wróć do „Wielki Boże › Refren”” – prowadzi dokładnie z powrotem, także przez kilka
  skoków. Gdy sam przejdziesz do innej sekcji, znika.
- **Szukaj i przejdź (Ctrl+K** lub 🧰 › 🔍 Szukaj): znajdź sceny, pieśni, przebiegi, show, grupy, urządzenia, zakładki ustawień i tematy
  pomocy; ↑ ↓ wybierz, Enter przechodzi, Esc zamyka.

### Układ każdej strony: najważniejsze, Więcej, ⋯

Wszystkie strony w Konfiguracji (oraz Sala, Live, Lista cue) mają ten sam układ – nic nie zniknęło, rzadko używane rzeczy po prostu
już nie przeszkadzają:

- **Najważniejsze** jest na górze: jeden wypełniony **przycisk główny** (np. „＋ Nowa scena”, „▶ Odtwórz”), obok najwyżej jeden lub
  dwa inne przyciski (np. „✨ Generator …”, „🎙 Głosem / tekstem”).
- **ⓘ** obok przycisku głównego i przy polach, które nie są oczywiste: dotknięcie pokazuje krótkie wyjaśnienie, „? Przeczytaj
  w pomocy” otwiera tę instrukcję w odpowiednim miejscu.
- **⋯** jest zawsze **w prawym górnym rogu** – w nagłówku strony i w nagłówku edytora: duplikuj, zmień nazwę, eksportuj, usuń
  i inne rzadkie działania. Przykłady: Sceny › ⋯ „Przejmij bieżący stan”, „Porównaj …”; Listy cue › ⋯ „Obsługuj w liście cue”,
  „Otwórz w plannerze”; Urządzenia › ⋯ „Lista patch (CSV)”, „Drukuj / PDF”; Typy urządzeń › ⋯ „Prześlij typ lampy”,
  „Eksportuj własne”; Planner › ⋯ „Jako szablon”, „Jako tekst”, „Zapomnij plan”; Sala › ⋯ „Jako widok startowy”;
  Wszystkie funkcje: ⋯ w każdym wierszu („Gdzie użyto?”, duplikuj, usuń).
- **Więcej …** (rozwijane, zapamiętywane na urządzeniu) dla zaawansowanych: np. rozjaśnianie/wygaszanie i notatka sceny,
  powtarzanie/kierunek listy cue, mieszanie/działa na/ściemniacz wzoru RGB, siatka i przyciąganie pokazu, „wypełnij z listy cue”
  i ChurchTools w plannerze, reguły prezentacji, wyjście audio w Audio i wideo.
- **Puste strony same się tłumaczą:** dopóki nic nie ma, karta pokazuje, co to jest, jeden lub dwa przyciski na start
  („＋ Utwórz pierwszą scenę”, „✨ Zaproponuj …”, „📄 Wczytaj przykład”) i drogę do pomocy.
- **Podgląd wszędzie nazywa się „▶ Odtwórz”** (scena, wzór, ruch, lista cue, część pieśni).
- **Szuflada:** w kroku listy cue **✎** obok wyboru otwiera scenę, wzór RGB, ruch lub kolekcję jako szufladę nad listą (tablet/PC po
  prawej, telefon od dołu); „✓ Gotowe” prowadzi z powrotem. W części pieśni chipy efektów („Światło biegnące ✎”) otwierają się tak
  samo. **↗** jak dotąd przeskakuje na stronę edytora.

### Urządzenia, plan DMX

- **＋ Dodaj urządzenie:** wyszukaj w bibliotece, wybierz tryb, liczbę i adres. Nie ma w bibliotece? „Utwórz własne urządzenie” z
  tabelą DMX z instrukcji oprawy (tylko admin).
- **🎙 Głosem / tekstem:** powiedz lub wpisz oprawy – zobacz „Mowa i dyktowanie”.
- W tabeli: 💡 zamiga oprawą (aby znaleźć ją w sali), ⚙ otwiera właściwości kanału (przenikanie, priorytet HTP/LTP, krzywa).
- **Telefon/tablet pionowo:** każda oprawa pokazuje nazwę, typ z trybem i „U1 · 33” (Universe · adres). **▸** rozwija wiersz: urządzenie, tryb, Universe, adres, kanały, grupy, miejsce w sali i problemy jeden pod drugim, wszystko do edycji. **Wszystkie szczegóły** rozwija wszystkie wiersze (zapamiętywane na tym urządzeniu).
- **Plan DMX:** wszystkie 512 kanałów Universe jako siatka, każda oprawa to kolorowy blok. **Przeciągnięcie** bloku na kanał (lub dotknięcie, potem
  dotknięcie kanału) ustawia adres początkowy – zielony = wolne, czerwony = nakładanie. Wybrana oprawa pokazuje, jak ustawić adres na oprawie
  (wyświetlacz d001 lub **przełączniki DIP**). „Rozłóż bez przerw” układa wszystkie oprawy jedna za drugą bez luk.

### Zamiana urządzenia (⇄)

Nadaj oprawie inny typ oprawy, np. „Generic RGBW” → właściwy model. Oprawa pozostaje ta sama (nazwa, grupy, miejsce w sali,
layouty), **sceny są przeliczane** (czerwony → czerwony, dimmer → dimmer).
- Wcześniej **podgląd** pokazuje, co zostanie przejęte, co odpadnie i czy nakładają się adresy DMX – z propozycją wolnego adresu w pobliżu.
- Jeśli dimmer ma tylko nowa oprawa, jest otwierany w scenach ze światłem (inaczej zostałaby ciemna).
- **↶** w wierszu cofa zamianę (do następnego restartu).
- **Kilka naraz:** w „Zamień także pozostałe oprawy” takie same oprawy (ten sam typ i tryb) są już zaznaczone – np. wszystkie 13
  „Generic” naraz na właściwy model. Jeśli stara oprawa była „Generic” bez znaczenia kanałów, przypisz **wg numeru kanału** (1 → 1).

### Typy opraw

Konfiguracja › **Typy opraw** pokazuje wszystkie modele z biblioteki z ich trybami i kanałami (wyszukiwanie, „tylko własne”, „tylko w show”). ✎ na
liście urządzeń otwiera typ oprawy.
- **Urządzenia standardowe** tylko do podglądu – „⧉ Kopiuj jako własne urządzenie” tworzy kopię, którą można zmieniać.
- **Własne urządzenia:** twórz, duplikuj, zmieniaj nazwę i usuwaj tryby; kanały przesuwaj za uchwyt ⠿, dodawaj, zmieniaj nazwę, ustawiaj głowicę.
- **Kanały i zakresy:** rozwiń każdy kanał i edytuj zakresy (wartości od–do z nazwą, np. „0–9 Wył., 10–255 Strobo wolno → szybko”):
  ＋ Zakres, ✕ usuń, **Podziel** na n równych zakresów, do tego rodzaj (np. shutter otwarty/zamknięty, strobo, kolor z wyborem koloru).
  Zakresy mieszczą się między 0 a 255 i nie mogą się nakładać (błędy są od razu pod spodem). Kanał obowiązuje we **wszystkich trybach**,
  które go używają. Kanały ze stałą funkcją QLC+ (np. „Czerwony”) nie mają własnych zakresów – **Ustaw zakresy samodzielnie** je zamienia.
  Urządzenia standardowe pokazują swoje zakresy tylko do podglądu.
- **Dane techniczne:** wymiary (mm), waga, kąt rozsyłu min/maks., Pan/Tilt maks., moc i temperatura barwowa. Pokój 3D używa
  kąta rozsyłu (stożek światła, zoom), Pan/Tilt maks. (zakres ruchu) i wymiarów (rozmiar oprawy). Jeśli poszczególne tryby mają własne dane,
  zmienione wartości są tam także wpisywane. Jeśli oprawę w sali ustawiono samodzielnie inaczej (np. kąt rozsyłu), obowiązuje tam dalej
  ta wartość; w przeciwnym razie po zapisie wartość typu oprawy.
- **Zapis:** oprawy w show używające tego typu dostają nową wersję, ich wartości w scenach wędrują razem z kanałem. **↶ Cofnij**
  cofa ostatnią zapisaną zmianę.
- **✎ Zmień nazwę** (własne urządzenia, od technika): zmiana producenta i modelu, np. zaimportowany „Thomann – Bi-Color PAR WW/CW” →
  „Eurolite – LED Theatre COB 200 WW/CW”. Oprawy z show zachowują adres, tryb, sceny, grupy i miejsce. Z opcją „zmień nazwę także w innych
  zapisanych projektach” (domyślnie) pozostałe projekty w folderze projektów też zostaną przepisane – inaczej nie znalazłyby typu, a ich oprawy
  stałyby się „Generic”; poprzedni stan każdego projektu zostaje zachowany jako wersja. Jeśli nowa nazwa już istnieje, można przestawić oprawy
  na istniejący typ (tryby według nazwy) i usunąć stary. Powrót: ponowna zmiana nazwy. Urządzenia standardowe najpierw skopiuj jako własne.
- Przy **pobieraniu projektu** własne urządzenia trafiają do pliku i przy wczytaniu na innym urządzeniu są najpierw instalowane.
- **⬆ Wyślij typ oprawy:** własne typy opraw z QLC+ (**.qxf**, np. zbudowane w Fixture Editor QLC+) lub ZIP z kilkoma –
  przeciągnij w oknie na pole lub **📂 Wybierz plik …** (otwiera eksplorator plików, także na Pi). Plik można też przeciągnąć bezpośrednio na listę.
  Jeśli typ już istnieje (ten sam producent i model), dochodzą tylko **brakujące tryby** (tryby z tymi samymi kanałami są
  pomijane; ta sama nazwa z innymi kanałami dostaje dopisek „(hochgeladen)”). Przy urządzeniu standardowym, którego nie można zmienić,
  powstaje własne urządzenie „… (eigene Modi)”.
- **⬇ Eksportuj własne** pobiera wszystkie własne typy jako ZIP, **⬇ Eksportuj** przy pojedynczym typie plik .qxf – dla QLC+ lub innego LightDeck.
- Pliki **Avolites (.d4)** działają w tym samym oknie: LightDeck je konwertuje (potem krótko sprawdź kanały i tryby). Gdy oprawy w ogóle brak:
  w [Open Fixture Library](https://open-fixture-library.org) jest prawie każda – wybierz tam „Download” › „QLC+ (.qxf)” i prześlij plik tutaj.

### Sceny

- U góry **pasek podglądu** ze wszystkimi oprawami (w układzie grup).
- **„＋ Oprawy / grupy …”** otwiera listę z polami wyboru. Każda grupa to karta z kolorem, jasnością i ✕, jej oprawy rozwijają się w środku.
- **Gradient** dla grupy: kolory (＋ dla kolejnych), tęcza, kierunek (lewo → prawo, góra → dół … lub wg adresu DMX) i jasność
  (jednakowa, jaśniejsza, ciemniejsza …); można zapisać jako **💾 Szablon**, „🌈 Zastosuj gradient”.
- **👆 Wybierz w sali:** stuknij lampy na obrazie sali zamiast ich szukać (plan: przeciągnij ramkę; nakładające się lampy → mała lista),
  przyciski wybierają wszystkie, żadne, odwróć, ten sam typ lampy lub grupę. Pasek na dole nadaje wybranym lampom kolor, jasność lub paletę
  w tej scenie (brakujące zostaną dodane). Nic nie jest przesuwane; dwa palce przybliżają, na telefonie najpierw jest plan.
  **🎚 Kanały …** otwiera suwaki kanałów wybranych lamp (dimmer, kolory, biały/bursztynowy/UV, pan/tilt …), **＋ Grupa** tworzy nową grupę
  z zaznaczenia. To samo działa w „Światło kroku …” sekwencji (wartości trafiają do kroku) i w szybkim dostępie ◐ (nadpisuje wybrane lampy
  na żywo aż do „Zwolnij”). Na komputerze i tablecie poziomo obraz sali jest po lewej, lista po prawej.
  **🎛 Fader** (z uprawnieniami do konfiguracji) dodaje do layoutu suwak jasności dokładnie dla wybranych lamp – małe okno pyta o layout i stronę
  (wstępnie: wyświetlane); opcjonalnie najpierw powstaje grupa, wtedy suwak uwzględnia późniejsze zmiany grupy.
- **👁 Podgląd na obrazie sali** pokazuje scenę bez zmiany sali. **🙈 Blind:** zmiany tylko się zapamiętują, później „Zastosuj”.
- **⇄ Porównaj** zestawia dwie sceny obok siebie i testuje przejście.
- **Foldery:** „📁 ＋ Folder” tworzy folder (np. „Adwent”), sceny przeciągasz na nagłówek folderu, aby je posortować
  (telefon/tablet: przytrzymaj chwilę, potem przeciągnij), ✎ przy nagłówku zmienia nazwę. We wszystkich polach wyboru (kroki list cue, przyciski layoutu,
  „+ Przyciski”) sceny są wtedy pod swoim folderem. To foldery QLC+ – widoczne także w „Wszystkie funkcje”.
- Jeśli na oprawę działa coś innego, jest to podane pod spodem (np. „⚠ Priorytet: ◐ Ołtarz (kolor)”).

### Listy cue, sekwencje, efekty, show

- **Listy cue i sekwencje:** edytuj kroki, powtarzaj (raz, pętla, tam i z powrotem, losowo), testuj – obsługa odbywa się w sekcji „Lista cue”.
- **Budowanie sekwencji bez tam i z powrotem:** dotknij kroku – świeci od razu (przełącznik „pokaż wybrany krok na żywo”). Poniżej „Światło z
  kroku N”: wybierz grupę lub oprawy, potem kolor, jasność, wył., shutter, Pan/Tilt – trafia bezpośrednio do kroku. **🎬 Scena** przejmuje
  światło jednej lub kilku scen (brakujące oprawy sekwencja dodaje po potwierdzeniu). **🪄 Generuj kroki:** chase, budowanie,
  rozbieranie, zmiana kolorów, przebieg tęczy, miganie naprzemienne – kolejność wg grupy lub wg pozycji w sali. Pole wyboru przy numerze
  zaznacza kroki, aby ustawić narastanie/trzymanie dla wszystkich. „Δ” pokazuje, ile opraw zmienia się względem poprzedniego kroku; u góry jest
  łączny czas.
- **Wzory RGB**, **ruchy** (Moving Heads), **kolekcje**. Własne wzory LightDeck: **Tęcza** (wędrująca, wszystkie naraz
  lub stojąca), **Fala kolorów** (między dwoma kolorami), **Kometa** (punkt światła z ogonem), **Iskrzenie** (z „Stärke in Prozent” = siła: ile koloru ma iskra – z trybem mieszania „Odejmij”, ile odejmuje). W „Więcej ustawień”
  **kierunek** (lewo → prawo, prawo → lewo, góra/dół, środek → na zewnątrz …) – wynika z układu grupy; dla „wg pozycji w
  sali” ułóż grupę **jak w sali**.
- **🎨 Maluj wzór** (we wzorze RGB obok wyboru wzoru): maluj własny wzór klatka po klatce na siatce grupy – kolory pędzla,
  „Wył.” jako gumka i **kolor wzoru** (ustawiasz go potem normalnie we wzorze RGB). Kopiuj klatki, przesuwaj o kolumnę/rząd
  lub przepuść raz przez **„⧉ Bieg →”**; przejście twarde lub miękkie, ▶ podgląd. Po zapisie jest na liście
  wyboru w **„🎨 Malowany”**; **„✏️ Edytuj klatki”** zmienia go lub usuwa. W QLC+ działa jak każdy inny wzór.
  **🧩 Zestaw** w tym samym oknie: wybierz ruch (bieg, tam i z powrotem, środek → na zewnątrz, wypełnianie, miganie naprzemienne, iskrzenie …), szerokość, powtarzanie
  i ogon, „Utwórz” – klatki powstają w kolorze pędzla i można je potem poprawić ręcznie.
- **Listy** (sceny, wzory, ruchy …) mają u góry wyszukiwanie i sortowanie „Nazwa A–Z”, „Najnowsze najpierw” lub „Najstarsze najpierw”.
- **Show:** oś czasu ze scenami, listami cue, wzorami i muzyką na ścieżkach – QLC+ je odtwarza (także przyciskami layoutu, harmonogramami, klawiszami).
  - **♪ Muzyka:** umieszcza plik z Ustawienia › Audio i wideo na własnej ścieżce, z **przebiegiem fali** (liczonym i zapamiętanym w
    przeglądarce). Długość pokazu podąża za muzyką (czerwona linia „Koniec”).
  - **Głowica:** dotknij linijki lub pustej ścieżki. **▶** odtwarza od tego miejsca, ponownie = **⏸ Pauza**, **■** zatrzymuje i wraca na
    start. **A**/**B** ustawiają zakres, **⟲ Pętla** go powtarza (próby; bez A/B: zaznaczone elementy lub do następnego znacznika).
    Dotknięcie podczas odtwarzania przeskakuje tam – wszystkie urządzenia widzą tę samą pozycję.
  - **Znaczniki** (nazwa, kolor): **＋ Znacznik** przy głowicy, dotknij, by zmienić nazwę/usunąć, przeciągnij, by przesunąć.
  - **Siatka:** BPM, metrum i start (pierwsze uderzenie); **👆 Wystukaj** rytm lub **♪ Oszacuj z muzyki**. **Przyciąganie** do uderzeń,
    taktów, znaczników i krawędzi innych elementów (przyciski).
  - **Edycja:** przeciąganie paska przesuwa go (także na inną ścieżkę), uchwyty na krawędziach zmieniają długość. Kilka naraz: Ctrl/Shift,
    ramka (mysz) lub długie przytrzymanie (dotyk); przesuwaj, kopiuj, usuwaj razem. Panel: funkcja, start, długość, **rozjaśnianie/
    wygaszanie** (puste = czasy funkcji), kolor, blokada. Ścieżki: nazwa, kolor, **M** wycisz, **S** solo, kolejność. **↶ ↷** cofa/ponawia
    zmiany pokazu. Powiększenie: −/＋, Ctrl+kółko myszy lub dwa palce.
  - **Klawisze:** spacja ▶/⏸, strzałki przesuwają (Shift: takt), Del usuwa, Ctrl+C/V/D kopiuj/wklej przy głowicy/duplikuj, Ctrl+Z/Y,
    M ustawia znacznik. Zmiany podczas odtwarzania: pokaz na chwilę się zatrzymuje, zapisuje i gra dalej w tym samym miejscu.
  - **Klawisze i suwaki** (także klawiatura numeryczna, MIDI, OSC): „Pokaz: odtwórz” (wybierz pokaz), „pauza/wznów”, „stop”,
    „następny/poprzedni znacznik” i „skocz do znacznika nr …” – bez wybranego pokazu działają na ostatnio uruchomiony pokaz. Podgląd: Obsługa › Przebieg › Show.
- **Audio i wideo:** wysyłaj muzykę lub wideo (odtwarzane na urządzeniu). **Światło do muzyki:** przy mikrofonie w urządzeniu bas, środki lub
  głośność uruchamiają sceny lub regulują ich jasność.
  - **🎛 Skonfiguruj światło do muzyki …** (Audio i wideo, Światło do muzyki, karta 🔊 Dźwięk): asystent w czterech krokach – wybór wejścia audio
    i sprawdzenie poziomu, nastrój (spokojny, średni, impreza), grupy lub **pojedyncze lampy** i paleta kolorów, potem **propozycja**: bas →
    jasność („puls basu”), głośność → zmiana koloru, środek → biegające światło, wysokie → iskrzenie, oraz strona Obsługa „Muzyka” z kafelkiem
    „Światło do muzyki” (wł./wył., poziomy). Na górze propozycji liczba **pasm** (1–16, jak ustawiono lub 4): zmiana przypisuje wyzwalacze na nowo, Zastosuj ustawia ją dla Światła do muzyki. Wszystko można odznaczyć; nazwy, cele i progi można zmienić; **＋ Scena …** tworzy własną scenę i
    otwiera ją w edytorze scen. **Zastosuj** tworzy wszystko naraz, **↶ Cofnij** to wycofuje.
  - **🎬 Utwórz pokaz z muzyki …** (Audio i wideo, 🎬 przy pliku, edytor pokazów „🎬 Z muzyki …”): plik jest analizowany w przeglądarce – tempo
    (BPM) i siatka uderzeń, przebieg głośności, fragmenty (spokojny, średni, głośny, narastanie, drop, break) i szczyty. **Podgląd** pokazuje
    przebieg fali i fragmenty: przeciąganie granic, **✂ Podziel**, **⤒** połącz, wybór rodzaju, nastroju (nowa lub istniejąca scena, **＋** dla
    własnej sceny) i efektu dla fragmentu, **▶ Odsłuchaj** z głowicą. **Zastosuj** tworzy pokaz: ścieżka muzyki, światło (przenikanie między
    fragmentami), efekty w rytm, akcenty na mocnych uderzeniach, znacznik dla każdego fragmentu i siatka (BPM). Potem edycja jak zwykle w edytorze
    pokazów. **↶ Cofnij ostatnie uruchomienie generatora** (Audio i wideo) usuwa ostatnie uruchomienie ze wszystkim, co dla niego utworzono.
  - **Kafelek „Światło do muzyki”** (Obsługa › ✎ › dodaj element): włącza/wyłącza reguły i pokazuje poziomy; zablokowany z podpowiedzią, gdy
    urządzenie nie ma wejścia audio.
- **Skrypty:** przebiegi jak „włącz scenę, czekaj 10 s, następna scena” (uruchamianie programów jest zablokowane ze względów bezpieczeństwa).
- **Palety:** zapisane kolory, jasności, pozycje – w scenach i szybkim dostępie jednym dotknięciem. Przy **wypróbowaniu** na
  oprawie regulator „Jasność” ustawia do tego dimmer (inaczej kolor pozostałby ciemny).
- **Harmonogramy:** np. w niedziele o 09:30 uruchom „Einlass” – działa na urządzeniu, także bez otwartej przeglądarki (zegar Pi musi się zgadzać).
- **Wszystkie funkcje** z folderami. **☆ Funkcja startowa:** dotknij (★) – funkcja uruchamia się przy wczytaniu projektu (np. oświetlenie podstawowe).
  **🔍 Gdzie używane?** pokazuje, gdzie funkcja występuje: listy cue, kolekcje, show, skrypty, layouty (strona/kafelek), klawisze i regulatory,
  harmonogramy, światło do muzyki.
- **Wzory RGB › Miękkie przenikanie:** płynne przejście między krokami (przy tęczy i fali kolorów włączone automatycznie).
- **Element Tempo:** współczynnik ¼ · ½ · 1× · ×2 · ×4 względem wystukanego tempa.
- **Sceny:** ⧉ przy oprawie kopiuje jej wartości, 📋 wkleja je do innej oprawy lub całej grupy (ten sam rodzaj oprawy:
  kanał po kanale, inaczej wg znaczenia – czerwony na czerwony, Pan na Pan). **🪄 Z programów …** tworzy dla każdego programu, koloru lub gobo kanału
  scenę (na życzenie w folderze i z listą cue).
- **Wzory RGB › Mieszanie:** normalnie, dodaj, odejmij lub maska – do nakładania kilku wzorów na siebie.
- **Grupy kanałów** (Konfiguracja › Grupy, na dole): nazwane kanały, np. „wszystkie Pan” – wybierz oprawy (wszystkie lub grupę) i rodzaj kanału.
  W layoucie **fader „Kanały”** na ich podstawie: zakres od/do, odwróć, na samym dole zwolnij. Nadpisuje sceny (jak kolory grup).
  **⚙ dla każdego kanału:** „podąża za suwakiem” (0–100 %) lub „stała” z wartością 0–255 – stała wartość działa, gdy tylko suwak jest powyżej 0;
  na samym dole wszystko jest zwalniane (działające sceny znów obowiązują). Przykład Eurolite LED Theatre COB 200 WW/CW: ściemniacz podąża,
  ciepła biel stała 255, zimna biel stała 0 – lampa świeci już przy 1 %. **＋ Ściemniacz + pełna biel** tworzy taką grupę z wybranych opraw.
- **Klawisze i regulatory:** dodatkowo następna/poprzednia strona, następny layout, wystukanie tempa i Światło do muzyki wł./wył. klawiszem lub MIDI.

### Grupy

„Układ dla wzorów RGB” określa, jak oprawy wiszą obok siebie: duże pola z nazwą, głowicą i adresem, przeciąganie opraw w celu zamiany,
przyciskami ＋/✕ przy numerach kolumn i rzędów wstawiasz lub usuwasz puste kolumny/rzędy. Oprawy dodane później do grupy bez miejsca są
u góry w **„Jeszcze nieuporządkowane”** – przeciągnij na siatkę lub „Uporządkuj wszystkie” (inaczej nie dostaną wzoru RGB).

**✨ Zaproponuj grupy i palety** (także w Paletach i w „Pierwszych krokach”): LightDeck proponuje grupy wg typu oprawy, „Wszystkie RGB”,
„Wszystkie ściemniacze”, „Wszystkie głowy ruchome” oraz – gdy oprawy są rozmieszczone w sali – Lewo/Prawo/Przód/Tył, do tego palety kolorów
(podstawowe, biały, ciepły i zimny biały zależnie od kanałów), jasności 25/50/75/100 % i przybliżone pozycje dla głów ruchomych (środek, publiczność,
scena, sufit – potem dopasuj). Kolory koła z pliku oprawy stają się małymi scenami w folderze „Koło kolorów”. Tworzone jest tylko zaznaczone;
to, co już istnieje (ta sama nazwa lub zawartość), jest wyszarzone.

### DMX i wejścia, mikser

- **DMX i wejścia:** dokąd idzie światło; szukanie **adapterów USB-DMX** i ustawienie rodzaju (np. Enttec Pro lub Open DMX); Art-Net/sACN przez ⚙.
- **Kilka wyjść na universe** (jak w QLC+): **＋ Wyjście** dodaje np. USB-DMX do lamp **i** Art-Net do wizualizera – wszystkie wyjścia dostają te same
  wartości. Dla wyjścia: ⚙ ustawienia, ⏸ pauza, ⬛ blackout tylko tego wyjścia i ✕ usuń (do ponownego uruchomienia, jak w QLC+ 5).
- **🔊 Dźwięk** (na dole DMX i wejścia): wyjście audio z buforem, wejście z częstotliwością próbkowania, mono/stereo i wskaźnikiem poziomu.
- **Dla oryginalnego QLC+:** Projekty › **⬇ Dla oryginalnego QLC+ (ZIP)** z typami urządzeń, instrukcją i plikiem towarzyszącym `<projekt>.lightdeck.json`.
- **Klawisze i regulatory:** naucz kontroler MIDI lub przycisk i przypisz do scen, listy cue „Dalej”, Mastera lub Blackoutu – działa też bez otwartej przeglądarki.
- **⌨ Numpad tylko dla LightDeck** (Linux/Raspberry Pi, u góry w „Klawisze i regulatory”): wybierz numpad USB lub bezprzewodowy – wtedy należy w całości do
  LightDeck i **nigdzie już nie wpisuje** (także na ekranie Pi). Klawisze przypisujesz jak w kontrolerze
  (＋ Przypisanie, naciśnij klawisz) lub przez **ustawienie wstępne**: Enter = lista cue dalej, − = wstecz, 0 = wyłącz wszystko, przecinek = Blackout, 1–9 = sceny wł./wył.
  Odłączanie i ponowne podłączanie jest możliwe w każdej chwili; „– brak Numpada –” zwalnia go z powrotem.
- **Mikser:** wszystkie adresy DMX jako regulatory, pokazuje wyjście QLC+ (która oprawa reaguje?), ustawione wartości można zapisać „Jako scena …”.
- **🆘 Looki awaryjne** (pod „Wyłącz wszystko wygasza w”): do 4 scen lub list cue z nazwą – zob. „Wyłącz wszystko i Zwolnij”.
- **📋 Dziennik wejść** (na dole „Klawisze & regulatory”, rozwiń): pokazuje na żywo wszystkie przychodzące sygnały – MIDI, OSC, wejście DMX,
  przyciski, numpad – z czasem, źródłem, kanałem, wartością i tym, co wyzwoliły (lub „nieprzypisany”). Przydatne, by sprawdzić, czy klawisz w ogóle dociera.
  **⏸ Wstrzymaj** zamraża listę, **🗑 Wyczyść** ją czyści. Serwer wysyła sygnały tylko wtedy, gdy dziennik jest otwarty.

### Smart Home: Philips Hue

Lampami Hue można sterować jak reflektorami – w scenach, pieśniach, sekwencjach, układach i w widoku sali. Przeznaczone do nastrojów i
spokojnych przejść (salon, sala parafialna, foyer), nie do szybkich efektów ani stroboskopu: lampy Hue reagują z niewielkim opóźnieniem,
a ich kolory wyglądają nieco inaczej niż w reflektorach DMX.

**Jednorazowa konfiguracja** (Konfiguracja › **Smart Home**, parowanie tylko jako administrator):
1. W **aplikacji Hue** w Ustawienia › **Obszary rozrywki** utwórz obszar z lampami, którymi ma sterować LightDeck.
2. W LightDeck **🔍 Szukaj mostka w sieci** – albo wpisz adres IP (aplikacja Hue: Ustawienia › Mostki › ⓘ).
3. Wciśnij **okrągły przycisk na górze mostka** i w ciągu 30 sekund dotknij **Paruj**. LightDeck zapamiętuje certyfikat mostka i potem
   rozmawia tylko z tym konkretnym mostkiem.
4. Wybierz **obszar rozrywki** (jeśli jest tylko jeden, wybiera się sam).
5. **Dodaj jako lampy** (tryb „Kolor + biel”, „tylko biel” lub „tylko jasność”): dla każdej lampy Hue powstaje „Smart-Home-Lampe” z nazwą
   z aplikacji Hue – we własnym uniwersum „Smart Home” z już ustawionym wyjściem.
6. **✨ Mignij wszystkimi** pokazuje, czy wszystko dociera.

**Typy lamp (tryb „Automatycznie”):** przy tworzeniu LightDeck rozpoznaje typ na podstawie danych z bridge’a. **Taśma gradient** (Hue
Gradient Lightstrip) staje się **jednym** urządzeniem z jedną głowicą na segment – każdy segment ma własny kolor, w scenach, wyborze koloru
i wzorach jak listwa LED. **Żarówki E27** stają się „White and Color Ambiance E27” lub „White Ambiance E27”, nieznane lampy jak dotąd
„Smart-Home-Lampe”. Typy są w Konfiguracja › Typy urządzeń › **Smart Home**.

**W widoku pomieszczenia** lampy Smart Home oświetlają tylko otoczenie: żarówka prawie dookoła (300°) z zasięgiem ok. 4 m, taśma szeroko
w jedną stronę (120°) z 1,5 m, spot wąsko (40°) z 6 m, lampka stołowa 160° z 2,5 m. W **Pomieszczeniu** dotknij lampy: **kształt**,
**zasięg**, przy taśmach **długość** i **obrót** (⟳ 90°, klawisz R lub przeciągnij niebieski uchwyt ⟳ na rzucie). Kierunek (np. na ścianę
za telewizorem) wyznacza, jak przy reflektorach, **punkt docelowy**.

**Kiedy lampy należą do LightDeck?** Tylko gdy w LightDeck świeci jedna z tych lamp. Wtedy działa strumień Hue i aplikacja Hue nie może
sterować lampami. Gdy w LightDeck wszystko jest wyłączone, LightDeck zwalnia lampy po **10 sekundach** – aplikacja Hue, włączniki i
automatyzacje znów działają.

**⏹ Zwolnij Hue:** gdy strumień działa, u góry widać czerwony przycisk **⏹ Hue**. Dotknięcie od razu zwalnia lampy (od operatora).
LightDeck przejmie je dopiero, gdy potem wszystko zostanie wyłączone i znów coś się włączy – albo przez **↻ Przejmij ponownie** na stronie
Smart Home.

**Zamknięcie strony:** strumień działa dalej na serwerze, nawet gdy przeglądarka jest zamknięta. Dlatego przeglądarka pyta przy zamykaniu
(„Opuścić stronę?” – LightDeck nie może zmienić tego tekstu). Aby oddać lampy, najpierw dotknij **⏹ Hue**.

**Bezpieczeństwo:** klucze mostka są zapisane tylko na urządzeniu LightDeck (plik `lightdeck-smarthome.json` w folderze `.qlcplus`, do
odczytu tylko dla właściciela). Nie ma ich w projekcie, eksporcie ani kopii zapasowej i nigdy nie trafiają do przeglądarki. LightDeck
rozmawia tylko z mostkami w sieci lokalnej.

**Rozparuj:** usuwa tylko kopię klucza w LightDeck. Na mostku pozostaje on ważny – w aplikacji Hue w Ustawienia › **Aplikacje**
usuń wpis „lightdeck_console”, jeśli LightDeck nie ma już używać mostka.

### WLED (taśmy LED) przez Art-Net lub sACN

WLED (sterownik LED ESP32/ESP8266) rozumie DMX przez sieć bezpośrednio – wyjście Smart Home nie jest potrzebne:
1. Konfiguracja › **DMX i wejścia**: wybierz dla uniwersum wyjście **Art-Net** lub **E1.31 (sACN)** (IP urządzenia WLED albo broadcast).
2. W WLED w **Config › Sync Interfaces › Realtime** włącz „Receive UDP realtime”, typ **E1.31 (sACN)** lub **Art-Net**, wpisz **Universe**
   i **DMX start address**, **DMX mode** np. „Multi RGB” (3 kanały na grupę LED) lub „Single RGB” (cała taśma jednym kolorem).
3. W LightDeck dodaj pasujące urządzenia (np. „Generic RGB” na grupę LED) od tego adresu.

## Sala (od technika)

Sala, meble i pozycje opraw dla obrazu sali.
- **Wybór kilku:** Ctrl+klik, przełącznik „☐ Kilka” (telefon/tablet) lub przeciągnięcie ramki na rzucie; wartości w formularzu dotyczą wtedy wszystkich.
- **Tylko jedna oś:** przełącznik „swobodny · X · Wysokość · Głębokość”. **Rozmieść** (od dwóch zaznaczonych): razem, rząd, te same X/wysokość/głębokość, na środku.
- **Meble** można też dotknąć i przesunąć w **widoku 3D** (karta „Meble i sala”, potem „3D”).
- Zoom rzutu kółkiem myszy lub dwoma palcami, przesuwanie jednym palcem na wolnej powierzchni; „⤢ Dopasuj” znów pokazuje wszystko.
- **⌂ Jako kąt startowy** (3D): zapisz aktualnie ustawiony kąt widzenia – od niego zaczyna się widok 3D po otwarciu lub
  odświeżeniu, na wszystkich urządzeniach. W „Kąt widzenia …” przycisk „⌂ Kąt startowy” w każdej chwili tam wraca.

### Własne modele 3D (ołtarz, organy, ambona, kratownica, scenografia …)

Karta „Meble i sala” › **„＋ Własny model 3D …”** i wybierz **plik Wavefront (.obj)** – lub przeciągnij plik na rzut.
Takie pliki eksportują np. Blender, SketchUp lub wiele stron z modelami w internecie.
- Model stoi potem na podłodze (lub na podeście pod nim), pośrodku sali, **najdłuższa krawędź 2 m**. Właściwy rozmiar ustawisz przez
  **Skalę** lub **Wysokość (m)**; **Obrót (°)** dowolny, <kbd>R</kbd> obraca o 90°. Kolor, nazwa, przesuwanie, duplikowanie,
  usuwanie jak przy innych meblach. Światło pada na prawdziwy kształt modelu i jest przez niego zatrzymywane.
- **Model leży na boku?** Wiele eksportów ma „Z do góry”: zaznacz wcześniej „Z jest do góry” lub potem
  naciśnij „↻ Obróć” (jeszcze raz = z powrotem).
- Ograniczenia: plik maks. **3 MB**, maks. **5000 trójkątów** – więcej jest przy wczytywaniu automatycznie upraszczane (grubiej);
  jeśli się nie da, zmniejsz wcześniej w programie 3D (Blender: „Decimate”). Wczytywany jest tylko kształt (v/f), bez tekstur
  i kolorów materiałów.
- Model można ustawić wielokrotnie: przycisk z jego nazwą w „Własne modele”. Zapisywany jest kompaktowo w
  projekcie (zaokrąglony do milimetrów); jeśli nigdzie nie jest już używany, przy zapisie odpada.

## Mowa i dyktowanie

**Polecenia głosowe działają tylko po niemiecku.** LightDeck rozumie wyłącznie polecenia niemieckie, także gdy interfejs jest po polsku – dlatego
poniższe przykłady poleceń podano po niemiecku (z polskim wyjaśnieniem).

Wszędzie, gdzie LightDeck rozumie mowę, można też **pisać** – a na telefonie po prostu użyć **funkcji dyktowania klawiatury** (🎤 na
klawiaturze, ustawionej na niemiecki): telefon wpisuje to, co powiedziano, w pole, a LightDeck to interpretuje.

**Mikrofon 🎙 LightDeck** używa rozpoznawania mowy przeglądarki:
- **Chrome/Edge** wysyłają w tym celu mowę do usługi Google lub Microsoft – to wymaga **internetu**. Bez internetu: dyktowanie na klawiaturze lub wpisywanie.
- Mikrofon działa tylko przez **https** (zobacz [HTTPS.md](HTTPS.md)). Dyktowanie na klawiaturze działa zawsze.
- Firefox nie ma rozpoznawania mowy – tam wpisuj lub dyktuj.

### Polecenia przy obsłudze (🎙 u góry lub pole poleceń)

- „**Gottesdienst an**”, „Lobpreis Blau aus”, „Abendmahl-Licht aus” – sceny i listy cue („… an” = włącz, „… aus” = wyłącz)
- „**Master 50 Prozent**”, „heller” (jaśniej), „dunkler” (ciemniej), „**Blackout**”, „Blackout aus”, „**alles aus**” (wyłącz wszystko)
- „**Altar blau**”, „Pfeiler warmweiß 50 Prozent”, „**Orgel Scheinwerfer 80 Prozent**”, „Links aus”, „**Links freigeben**” (zwolnij), „alle rot” (wszystkie na czerwono) – grupy
- „Fader Altar auf 70” (na 70) – fader z layoutu
- Kilka naraz: „Gottesdienst an und Master 80” („und” = i)

Nazwy nie muszą być dokładne: łączniki, słowa wypowiedziane razem („Orgelscheinwerfer”) i drobne przesłyszenia są w porządku.
Gdy pasuje kilka scen („Lobpreis an”), LightDeck dopytuje.

### Tworzenie opraw (Konfiguracja › Urządzenia › 🎙 Głosem / tekstem)

Każda wypowiedź wypełnia karty („Lampe 1”, „Lampe 2” …); to, czego brakuje, jest zaznaczone na żółto. Dopiero „fertig” (gotowe) – lub przycisk – tworzy oprawy.
- „**Neue Lampe** Typ Stairville Par 36, Name Kanzel, Adresse 40” – nowa oprawa z typem, nazwą i adresem
- „**3 neue Lampen** Typ Eurolite LED Par, Gruppe Altar” – trzy takie same oprawy jedna za drugą, od razu w grupie
- „**Lampe 2** Adresse 50”, „Lampe 2 Name Taufbecken”, „Universe 2”, „8 Kanäle” (wybiera tryb z 8 kanałami)
- „lösche Lampe 3” (usuń oprawę 3), „von vorne” (od początku), „**fertig**” (gotowe)

Bez adresu LightDeck bierze następny wolny.

**Wyszukiwanie typu oprawy:** po prostu powiedz producenta lub model, także bez „Typ” – np. „Lightmaxx”. Jeśli pasuje kilka urządzeń, karta pokazuje
ponumerowane **propozycje**. Dokładniejsze określenie („Lightmaxx Vega”) zawęża je; gdy zostanie tylko jedno, jest wybrane. Inaczej dotknij lub
powiedz „**Nummer 2**” / „den zweiten” (drugie). Niedokładnie usłyszone nazwy („Eurolight”) i tak znajdują właściwe.

## Nabożeństwo: Planner, prezentacja, przygotowanie w trybie blind, konserwacja

- **Planner** (Konfiguracja › Nabożeństwo › Planner): wklej listę pieśni (jeden wiersz na pieśń lub punkt programu) lub pobierz ją z **ChurchTools**
  (adres i token logowania wpisz raz jako admin; token zostaje na urządzeniu). Dla każdej pieśni wybierz nastrój –
  zapamiętane przypisania i sceny, których nazwa występuje w tytule, są proponowane. **📷** w każdym wierszu zapisuje światło, które jest teraz włączone, jako nową scenę dla tego punktu. „Utwórz listę cue” tworzy listę cue
  (notatka = tytuł pieśni, „Dalej” jak zwykle) i zapamiętuje przypisanie „Pieśń → nastrój”.
  - **Rozpoznawanie:** linie zaczynające się od Predigt, Gebet, Lesung, Begrüßung, Abkündigung, Segen, Kollekte, Andacht, Abendmahl,
    Taufe, Anspiel, Pause, Moderation, Vorspiel lub Nachspiel to punkty programu; wszystko inne to pieśń. Aby samemu ustalić: „Song: …” lub
    „Item: …” (albo po niemiecku „Lied:” / „Punkt:”) na początku linii. Tytuł taki jak w Konfiguracja › Pieśni (wielkość liter bez znaczenia)
    używa tej pieśni z częściami. „Jak pisać listę” pod polem tekstowym pokazuje to na przykładzie.
  - **Wybór nastroju** jest pogrupowany i alfabetyczny: najpierw 🎵 Pieśni (według folderów), potem sceny, listy cue, wzory … każde według folderów.
    Pieśni dostają folder w edytorze pieśni (pole „Folder”), np. dla tematów jak „Adwent”.
- **Pieśni** (Konfiguracja › Nabożeństwo › Pieśni): każdą pieśń przygotowuje się raz, Planner używa jej w każdym nabożeństwie.
  **Baza** = podstawowy nastrój pieśni (wybierz scenę, „📷 przejmij bieżące światło” lub „＋ nowa scena”). **Części** (intro, zwrotka,
  refren, bridge …) bazują na niej: „jak baza” albo zmiany – **energia** ciemniej/jaśniej w krokach po 10 %, **kolor** dla grupy lub dla
  lamp dotkniętych w widoku sali (🎯), **efekty** (matryca RGB, ruch, światło biegnące) i czas przenikania.
  Kafelek pokazuje, co się zmienia („−50 % · Scena niebieski”), ↺ przywraca bazę, ▶ Odtwórz odtwarza część jako **podgląd** – zawsze tylko jeden: nowa część kończy poprzednią. Pasek u góry („Trwa podgląd: pieśń › część – ■ Zakończ podgląd”) pozostaje widoczny przy przewijaniu, a kafelek jest oznaczony; wyjście z Pieśni lub Konfiguracji kończy podgląd. Jeśli pieśń trwa w nabożeństwie, jest pokazana osobno poniżej („Na żywo: …”).
  **Odtwarzanie u góry:** w nagłówku pieśni „▶ Odtwórz bazę” i „▶ Odtwórz część „Refren”” (wybrana część) oraz ■ Stop – ten sam jeden podgląd co ▶ Odtwórz w części. Jeśli podczas podglądu zmienisz bazę (inna scena, kopia, wartości), światło od razu czysto się przełącza: stara scena gaśnie, nowa się zapala; część jest przeliczana z nową bazą i od razu znów pokazywana.
  **Scena w pieśni:** pod bazą jest jej karta – kolor dla grupy (z bielą/bursztynem/UV w wyborze koloru) i jasność, „Wyjątki dla lamp” do rozwinięcia (kolor, jasność, kanały). Zmiany trafiają prosto do sceny bazowej, części idą za nią. Jeśli kilka pieśni używa tej samej bazy („używana przez 3 pieśni”), karta jest zablokowana i podaje pozostałe pieśni: **„⧉ Kopia dla tej pieśni”** jednym dotknięciem tworzy kopię „Pieśń – Baza” w folderze pieśni, ustawia ją jako bazę i odblokowuje kartę (↶ Cofnij wraca do starej bazy i usuwa kopię); „Mimo to zmień tutaj” zmienia wspólną scenę.
  **„⤢ Otwórz w edytorze scen”** otwiera duży edytor scen jako szufladę nad pieśnią (tablet/PC z prawej, telefon od dołu); „✓ Gotowe” ją zamyka i wracasz do pieśni przy tej samej części. Rzadziej używane rzeczy są pod „Więcej” (energia na grupę, kanały, efekty, notatka części; notatki i obsada pieśni) – raz rozwinięte zostaje otwarte na tym urządzeniu. Duplikuj, Eksportuj, Przelicz i Usuń są w „⋯” obok tytułu.
  **Energia dla grupy …** lub **＋ Energia dla zaznaczenia** rozjaśnia/przyciemnia tylko te lampy („Scena −30 %”). **Kanały**: wybierz lampy w widoku
  sali i ustaw je na pasku w „🎚 Kanały …” (np. stroboskop lub biel tylko dla nich) – zapisywany jest typ kanału, więc pasuje to także po zmianie bazy
  lub na innym urządzeniu.
  **Kolejność**: dotknij części, aby je dodać (powtórzenia dozwolone), przesuwaj przeciągając (PC) lub dotykając i ◀ ▶.
  **Usuń część** (np. pre-chorus, bridge, zakończenie): „✕” w prawym górnym rogu kafelka albo „✕ Usuń część” w części – po potwierdzeniu znika z kolejności, jej scena części jest usuwana, a przebieg pieśni budowany na nowo. Nazwę i rodzaj części zmienia się w części (pola „Nazwa” i „Rodzaj”).
  W QLC+ powstają prawdziwe sceny „Pieśń › Część” (z efektami kolekcja „Pieśń › Część ✦”) oraz przebieg „Pieśń: tytuł”
  (jeden krok na część, czeka na „Dalej”). Gdy baza się zmieni, LightDeck przelicza części – ich własne zmiany zostają.
  W **Plannerze** pieśń o tym samym tytule automatycznie dostaje swój przebieg. Każdy wiersz pieśni bez pieśni pokazuje pole **Nazwa pieśni** – wypełnione tytułem bez numeru na początku („1.”, „EG 123:”, „Nr 4 –”), do zmiany. Jeśli pieśń o tej nazwie już istnieje, widać „🎵 istnieje” i zostaje użyta. „**🎵＋ Utwórz wszystkie nowe pieśni (n)**” tworzy naraz wszystkie brakujące pieśni (zwrotka + refren, baza = wybrana scena) bez opuszczania Plannera i używa ich jako nastroju; „🎵＋ utwórz jako pieśń” robi to dla jednego wiersza, „✎ edytuj” otwiera pieśń. Tytuł wiersza (notatka w przebiegu) zostaje bez zmian.
- **Listy wyboru funkcji** (Obsługa › Przebieg, Konfiguracja › Przebiegi, edytor kroków, elementy układu, Planner, harmonogramy, klawisze i suwaki, prezentacja, pieśni …) są wszędzie pogrupowane i alfabetyczne: „🎵 Pieśni (› folder)” osobno od prawdziwych przebiegów („Przebiegi › folder”), potem sceny, sekwencje, wzory RGB, ruchy, kolekcje, pokazy … każde według folderów.
- **Przekazywanie pieśni** (Konfiguracja › Nabożeństwo › Pieśni): „⬇ Eksportuj” w pieśni (lub „⬇ Eksportuj wszystkie” nad listą) pobiera plik
  `<tytuł>.ldcsong` – z bazą, scenami części, efektami, listą cue pieśni, używanymi oprawami i grupami oraz własnymi typami opraw.
  „⬆ Importuj pieśń …” na innym urządzeniu lub w innym projekcie najpierw pokazuje, co się stanie: dla każdej oprawy „użyj istniejącej
  oprawy” (ten sam typ; identyczna oprawa jest wstępnie wybrana) lub „＋ dodaj nową” (z adresem; jeśli zajęty – następny wolny),
  instalacja brakujących typów opraw z pliku, a przy istniejącym tytule „dodaj jako … (2)” lub „zastąp istniejącą pieśń”. Dopiero
  „Importuj” wszystko tworzy. Oprawy i funkcje można cofnąć jednym krokiem przez ☰ › Cofnij; wpis na liście pieśni zostaje (wtedy usuń pieśń).
  Jeśli sceny lub listy cue z pliku już istnieją identycznie (np. ponowny import do tego samego projektu), widać „istnieje – zostanie użyta”: są używane
  ponownie zamiast kopii „… (2)”. Sceny części i lista cue pieśni należą do pieśni – używane ponownie tylko przy „zastąp istniejącą pieśń”.
- **Widok pieśni** (Lista cue › przełącznik „Lista | Pieśń”, także jako element układu „Pieśń” dla kiosku/Pi): bieżąca pieśń w dużym widoku
  z częściami jako kafelkami w kolejności (bieżąca jasna, następna przerywana). Dotknięcie przechodzi do części, **Dalej** do następnej – na końcu
  pieśni zostaje; „następna pieśń ▶” zmienia świadomie. „Przejdź” idzie do następnej części danego rodzaju (np. refren). Gdy działa lista cue
  nabożeństwa z Plannera, LightDeck przechodzi w niej do pieśni; inaczej pieśń działa osobno. Wszystkie urządzenia pokazują ten sam stan.
  W Klawisze i regulatory (także numpad) są „Pieśń: dalej/wstecz/następna/poprzednia pieśń/stop” i „Pieśń: przejdź do rodzaju części”.
- **Pieśni na liście cue** (Lista cue › Lista): kroki, które są pieśnią, pokazują 🎵, tytuł i części („Zwrotka › Refren …”). W bieżącej pieśni części można stuknąć (bieżąca jasna, następna przerywana) z ◀ i Dalej ▶, a wąski pasek u góry („🎵 Tytuł · Refren · następnie: Zwrotka”, ◀, Dalej ▶) pozostaje widoczny przy przewijaniu – Dalej tam przechodzi do następnej części, duży przycisk Dalej do następnego punktu nabożeństwa. Edytor kroków, Konfiguracja › Listy cue i Wszystkie funkcje też oznaczają pieśni i ich części 🎵.
- **Prezentacja – światło podąża za slajdem** (Konfiguracja › Nabożeństwo › Prezentacja): włącz „Światło podąża za prezentacją”, wybierz program.
  Gdy w programie z tekstami zmienia się pieśń lub część (zwrotka, refren …), LightDeck przełącza odpowiednią część pieśni z
  Konfiguracja › Pieśni (jak dotknięcie w widoku pieśni, z przebiegiem nabożeństwa i czasem przejścia). „Testuj połączenie” sprawdza adres i port.
  - **OpenLP 3.x**: Ustawienia › Zdalne sterowanie, włącz dostęp sieciowy. Port 4316 (HTTP) i 4317 (WebSocket, zgłasza od razu;
    bez niego LightDeck pyta co 0,7 s). Część = znacznik zwrotki (V1, C1, B1 …). Czytania (Biblia) i własne slajdy liczą się jako nie-pieśń.
  - **ProPresenter 7.9 lub nowszy**: Ustawienia › Sieć › „Włącz sieć”, wpisz pokazany tam port (nie ma stałego portu
    domyślnego). Część = nazwa grupy slajdu („Verse 1”, „Chorus”). Ze strumieniem (od razu), inaczej odpytywanie.
  - **SongBeamer 6.04 lub nowszy**: Extras › „Midi / OSC Setup”, włącz OSC, port 10023. Część = znacznik zwrotki („Vers 1”, „Refrain”),
    pieśń = plik `.sng`; inne pliki = nie-pieśń. LightDeck odnawia subskrypcję (`/xremote`) co 8 s i przyjmuje odpowiedzi tylko od ustawionego komputera.
  - **PowerPoint (Windows)**: PowerPoint nie ma dostępu do sieci – mały pomocnik (`lightdeck-powerpoint.ps1`, PowerShell, czysty tekst,
    bez instalacji) działa na komputerze prezentacji. Pobierz go w LightDeck (program „PowerPoint”) i porównaj pokazaną sumę **SHA-256**:
    `Get-FileHash lightdeck-powerpoint.ps1`. Uruchom w folderze pliku:
    `powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url http://<LightDeck>:9999 -Key <klucz>` (Windows PowerShell 5.1;
    „Bypass” dotyczy tylko tego wywołania, zasady komputera zostają). Budowa: jedna **sekcja** na pieśń (Narzędzia główne › Sekcja), inaczej liczy się
    nazwa pliku; część = znacznik w **notatkach** w nawiasach kwadratowych, np. `[Refren]`, `[Zwrotka 2]`; `[Czytanie]`/`[Ogłoszenie]` = nie-pieśń.
    Autostart: umieść skrót z tym poleceniem w `shell:startup`. Zakończ: Ctrl+C lub zamknij okno. Zamiast `-Key` działa też zmienna środowiskowa `LIGHTDECK_KEY` (wtedy klucza nie widać na liście procesów). „Utwórz nowy klucz” (tylko administrator) unieważnia stary. Program, komputer i port zmienia tylko administrator.
  - **PowerPoint: jeden plik ze wszystkimi pieśniami** (także bez tytułów, sekcji i notatek – Konfiguracja › Nabożeństwo › Prezentacja ›
    **Przypisz slajdy**): raz dla każdego pliku pomocnik wysyła liczbę slajdów, nazwę pliku, sumę kontrolną tekstów i krótki widoczny tekst
    każdego slajdu (maksymalnie 300 znaków), potem już tylko numer slajdu. LightDeck proponuje, które slajdy należą do której pieśni: **slajd
    tytułowy** pasujący do pieśni z Konfiguracja › Pieśni rozpoczyna tę pieśń; **pusty/czarny slajd** oddziela pieśni; bez nich obowiązuje
    **kolejność pieśni w przebiegu nabożeństwa** (do wyboru u góry; domyślnie bieżący lub najnowszy przebieg z pieśniami), a granice wypadają tam,
    gdzie tekst przestaje pasować do pieśni (powtarzający się refren trzyma pieśń razem). Części: powtarzany blok = **refren**, pozostałe po kolei
    **zwrotka 1, 2, 3**; krótki pierwszy/ostatni blok = intro/zakończenie. Niepewne miejsca są oznaczone ⚠ **niepewne** – sprawdź je. Lista pokazuje
    każdy slajd z początkiem tekstu, w kolorze pieśni. **Dotknij** slajdu: „Nowa pieśń od tego miejsca”, wybór pieśni, „Część od tego miejsca”,
    rodzaj (pieśń, bez pieśni, czytanie, ogłoszenie). **Przeciągnij ⇕** lub użyj ▲/▼, aby przesunąć granicę pieśni. „Zaproponuj ponownie” liczy
    od nowa (np. po wyborze innego przebiegu), „Przyjmij propozycję” zapisuje. Zapisywane **dla każdego pliku**; gdy ten sam plik wróci, przypisanie
    od razu obowiązuje. Inny plik z tymi samymi pieśniami (w innej kolejności) LightDeck rozpoznaje po tekstach już przypisanych plików. Podczas
    podążania slajd przełącza wtedy pieśń i część jak wyżej (ręka ma pierwszeństwo; nie-pieśń, nieznane → światło bez zmian). **Tryb prosty**
    (Podążanie: „prosto: nowa pieśń … = następny krok przebiegu”): pusty slajd lub slajd tytułowy przesuwa wybrany przebieg o jeden krok (raz na
    granicę, tylko do przodu), w przeciwnym razie światło bez zmian.
  - **Inne programy i skrypty**: `POST /api/v2/present` z nagłówkiem `X-LightDeck-Key: <klucz>` i JSON
    `{"song": "…", "part": "Refren", "index": 3, "type": "song|reading|other|blank"}`. **Przestarzałe:** `GET /api/v2/present?key=…&song=…&slide=…`
    (klucz trafia do historii i dzienników) – nadal działa, prosimy przejść na POST. OSC i MIDI idą przez DMX i wejścia › Klawisze i regulatory.
  - **Podążanie**: „częściom pieśni” (domyślnie) lub „przebiegowi: każdy nowy slajd = przebieg dalej” (dotychczasowe zachowanie).
    **Nieznana pieśń**: światło zostaje, wskazówka „Nieznana pieśń – przypisać?” (Obsługa › Przebieg i Konfiguracja); jedno dotknięcie zapisuje
    przypisanie w projekcie (także: ręczny wybór pieśni, gdy pokazywana jest nieznana). Tytuły są porównywane bez różnic w znakach diakrytycznych,
    interpunkcji i drobnych literówkach. **Nie-pieśń** (czytanie, ogłoszenie, kazanie): własny nastrój, dla czytań opcjonalnie drugi; pusty/czarny slajd:
    światło zostaje. „Przypisania” zawierają nauczone pieśni i własne znaczniki części (np. „Tag” = zakończenie) do zmiany i usunięcia.
  - **Ręka ma pierwszeństwo**: kto ręcznie dotknie części lub pieśni, wstrzymuje podążanie **do następnej pieśni** (domyślnie; inaczej następny
    slajd od razu nadpisałby decyzję) – albo, do ustawienia, podąża dalej od razu. W **Obsługa › Przebieg** pasek
    „🔗 podąża za OpenLP – pieśń · część” ma **⏸ Podążaj wyłącz** (szybkie wyłączenie, od operatora) lub **▶ podążaj dalej**.
  - Pieśń → nastrój (dla pieśni spoza Konfiguracja › Pieśni) i reguły jak „slajd zawiera ‚Segen’ → uruchom scenę” nadal działają.
    Działa w urządzeniu, także bez otwartej przeglądarki. **Bezpieczeństwo**: LightDeck łączy się tylko z ustawionym komputerem w sieci lokalnej, nie wykonuje
    przekierowań, ogranicza czas i rozmiar; dane prezentacji wybierają tylko istniejące pieśni i części. OpenLP, ProPresenter i SongBeamer
    nie mają własnego logowania – używaj ich tylko we własnej, chronionej sieci.
- **Blind** (Konfiguracja › Sceny, przełącznik „🙈 Blind”): zmiany są tylko zapamiętywane, w sali wszystko zostaje, jak jest –
  np. podczas kazania. „Zastosuj” (lub „Przejmij wszystkie” dla kilku scen) wysyła je do QLC+, „Odrzuć” je wyrzuca.
- **Konserwacja**: Konfiguracja › Urządzenia › „Konserwacja – godziny pracy” liczy dla każdej oprawy, jak długo świeciła (reset po wymianie,
  powiadomienie po przekroczeniu liczby godzin). ⚠ w nagłówku zgłasza, gdy Universe z oprawami nie ma wyjścia lub brakuje adaptera DMX
  (np. odłączony). DMX niczego nie odsyła – czy pojedyncza oprawa „odpowiada”, można sprawdzić tylko z oprawami i adapterami obsługującymi RDM.

## Zapis i projekt startowy

☰ → **Projekty …** → wpisz nazwę → **Zapisz jako**. Potem wystarczy ☰ → **💾 Zapisz**. Poprzednia wersja zostaje za każdym razem jako
wersja (do 20). Z **jako projekt startowy** projekt jest automatycznie wczytywany przy starcie.

**Drukowanie:** ☰ › „🖨 Drukuj / PDF …” otwiera okno z podglądem. Na górze wybierz, co drukować:
- **Lista cue** – jedna lista krok po kroku (wstępnie wybrana ta z Obsługa › Lista cue): numer, tytuł, notatka kroku, funkcja i notatka funkcji.
  Jeśli krok jest pieśnią, widać też scenę bazową z kolorami według grup („Lewo: ciepła biel 67 %”), części po kolei z ich zmianami
  („Refren – +20 % · Lewo żółty”) i czasem przenikania, notatki pieśni i części oraz skład.
- **Pieśń(i)** – jedna pieśń lub wszystkie z biblioteki, część po części.
- **Przegląd projektu** – lista patchy, grupy, listy cue, sceny, palety (każde można wyłączyć).

Poniżej, co ma się znaleźć na stronie: notatki, skład, scena bazowa, części pieśni, czasy (wejście/trzymanie), próbki kolorów lub
**przyjazne dla druku czarno-białego** (tylko nazwy kolorów), **miejsce na własne notatki** przy każdym kroku (brak/mało/średnio/dużo, jako linie lub
pusta ramka; w poziomie po prawej stronie kroku), opcjonalnie cała strona notatek na końcu, każda pieśń na nowej stronie, pionowo lub poziomo,
duża czcionka i dodatkowy tekst w nagłówku (np. „Nabożeństwo 24.12., godz. 16”). Urządzenie zapamiętuje ustawienia. „🖨 Drukuj / Zapisz jako PDF”
otwiera dokument i okno drukowania przeglądarki – tam można też „Zapisać jako PDF”. Konfiguracja › Urządzenia › „🖨 Drukuj / PDF” zaczyna od przeglądu projektu.

**Przejęcie z innego projektu (technik):** ☰ › Projekty › „⊕ Przejmij z innego projektu …” pobiera części innego pliku projektu (.qxw, np. „⬇ Pobierz jako .qxw” z innego urządzenia) do bieżącego projektu bez jego zastępowania. Przeciągnij plik lub wybierz, potem zaznacz oprawy, grupy, funkcje i palety. To, czego potrzebuje funkcja (podfunkcje, oprawy, grupy, palety), jest automatycznie zaznaczane („jest potrzebne”). Nowe oprawy dostają wolne adresy DMX (jeśli możliwe, dawne), zdublowane nazwy dopisek „(2)”. Z „Używaj dalej takich samych opraw” przejęte sceny wskazują na istniejące oprawy o tej samej nazwie, typie i trybie zamiast tworzyć je podwójnie. Własne typy opraw z pliku trafiają do biblioteki. Nie są przejmowane grupy kanałów, layouty i pozycje w sali. ☰ › Cofnij cofa wszystko jednym krokiem.

**Kopia zapasowa:** ☰ › Projekty › „⬇ Kopia zapasowa urządzenia” pobiera wszystkie projekty, projekt startowy, własne definicje urządzeń i ustawienia do jednego pliku. Na nowym Pi przywrócisz ją przez „⬆ Wczytaj kopię zapasową …”. Hasła i PIN-y nie są w niej zawarte – ustaw je potem od nowa.

**Automatyczna kopia zapasowa (admin):** ☰ › Projekty › „Automatyczna kopia zapasowa” tworzy codziennie (lub co 12/6/1 godzinę) kopię w urządzeniu – tylko gdy coś się zmieniło; ostatnie 10 zostaje. Tam też „Zapisz teraz” i przywrócenie starszej kopii.

**Zapisuj automatycznie:** domyślnie **„przy każdej zmianie”**: kilka sekund po ostatniej zmianie (przy ciągłych zmianach najpóźniej po 30 s) projekt z nazwą jest zapisywany. U góry widać wtedy **„✓ zapisano”**, podczas zapisu **„⟳ zapisywanie …”** (kropka stanu pulsuje na niebiesko), przy niezapisanych zmianach **„● niezapisane – zapisz”**. Każdy automatyczny stan zostaje w ☰ › Projekty › Wersje jako wersja oznaczona **„Autozapis”**; zapis ręczny (💾 Zapisz lub „niezapisane – zapisz”) tworzy własny stan **„ręcznie”**. Oba można otworzyć – zawsze wrócisz do swojego ostatniego stanu. Zostaje 20 ostatnich autozapisów i 20 ostatnich stanów ręcznych. Projekt bez nazwy nie jest zapisywany automatycznie; raz pojawia się wskazówka „Nadaj nazwę …”. Zmiana (admin) w ⚙ Ustawienia › Projekt: „przy każdej zmianie”, „co N minut” lub „wył.”. Jeśli to projekt startowy, Pi po awarii zasilania startuje z ostatnio zapisanym stanem.

## ⚙ Ustawienia

☰ › **⚙ Ustawienia …** zbiera w zakładkach wszystko, co zmienia się rzadko (na telefonie na całym ekranie). Można je też otworzyć bezpośrednio adresem, np. `…/app/#einstellungen/zugang`.

- **📱 To urządzenie** (tylko ta przeglądarka): język, 📝 pokaż notatki, jakość widoku sali (automatyczna, wysoka, oszczędna – oszczędna chroni baterię i starsze tablety), ping obok kropki stanu, nie wygaszaj ekranu (jeśli przeglądarka to potrafi, zwykle tylko przez https), rozmiar czcionki (normalny/duży), wibracja przy dotknięciu (Android), 🔔 ostrzeżenia jako powiadomienia.
- **📁 Projekt** (od technika): zapis automatyczny, funkcja startowa, czas wygaszania „Wyłącz wszystko”, domieszka bieli/bursztynu i looki awaryjne. Trzy ostatnie są też w Konfiguracja › DMX i wejścia – to te same ustawienia.
- **📶 Połączenie i urządzenia:** kod QR i link dla tabletów, link kiosku, lista połączonych urządzeń (od technika; rola, kto, od kiedy – adres IP widzi tylko admin), stan tego połączenia i „Połącz ponownie”; w „Pro” czasy sprawdzania połączenia.
- **🔐 Dostęp:** kto jest zalogowany (zmiana własnego hasła, wylogowanie) i przegląd **„Kto może co?”** – zobacz niżej.
- **🛠 System:** aktualizacja, kopie zapasowe, dziennik, ponowne uruchomienie, klasyczny interfejs QLC+.

## Role, PIN-y i dostęp dla gości

**Dostęp w ustawieniach (admin):** ⚙ Ustawienia › Dostęp pokazuje u góry tabelę **„Kto może co?”**: gość (oglądanie), operator (obsługa), technik (dodatkowo konfiguracja), admin (wszystko) – dla każdej roli, czy jest PIN lub konto z hasłem. Poniżej: „**Dozwolone bez logowania**” jako przełącznik (i co wolno bez logowania), ustawianie/zmiana/usuwanie PIN-ów, konta z hasłem, **zalogowane urządzenia** (rola, od kiedy; „Wyloguj” natychmiast kończy logowanie tego urządzenia), asystent AI i dziennik admina.

- **Gość** (bez logowania): tylko podgląd. Można wyłączyć.
- **Operator**: obsługa (kafelki, lista cue, Master, Blackout).
- **Technik**: dodatkowo konfiguracja, zapis.
- **Admin**: dodatkowo DMX i wejścia, otwieranie/zastępowanie projektów, użytkownicy i PIN-y.

Na co dzień jest **jeden PIN na rolę** (np. dla tabletu przy ołtarzu): jako admin **⚙ Ustawienia › Dostęp**. Tam można też
wyłączyć dostęp dla gości. Własne hasło zmienisz w ☰ → **Zmień własne hasło …** (zrób to od razu po pierwszym logowaniu).

**Dziennik i restart (admin):** ⚙ Ustawienia › System › „Dziennik” pokazuje, kto kiedy co zmienił, a także logowania i nieudane próby. Jeśli LightDeck Console działa jako usługa lub w kontenerze Docker, można go tam też uruchomić ponownie; przeglądarki łączą się potem same.

**Bez hasła:** ⚙ Ustawienia › „Dostęp” › „Bez logowania można …”: tylko oglądać (domyślnie), obsługiwać, obsługiwać i konfigurować, lub wszystko. Przy „wszystko” nikt nie potrzebuje hasła – wtedy jednak każdy w sieci Wi-Fi może wszystko zmienić; używaj tylko w chronionej sieci.

**Ostrzeżenia:** Gdy LightDeck uruchamia się ponownie (np. po aktualizacji) lub Universe z oprawami traci wyjście (odłączono adapter USB-DMX), u góry pojawia się komunikat, a telefon wibruje. ⚙ Ustawienia › To urządzenie › „🔔 Ostrzeżenia jako powiadomienia” pokazuje je także jako powiadomienie systemowe, dopóki aplikacja jest otwarta (tylko przez https).

## Asystent AI (MCP)

Program AI, taki jak **Claude Code**, może czytać Twój projekt i doradzać przy przygotowaniach: jakie są grupy i palety, co
pokazuje scena (kolory i jasność na grupę), jak zbudowana jest pieśń, co teraz świeci. Stosuje zasady LightDeck (grupy zamiast
pojedynczych lamp, ponowne użycie tego, co istnieje, pieśni = baza + zmiany). Z rolą **„przygotowywać”** na życzenie także sama tworzy (zob. niżej).

**Konfiguracja (Admin):** **⚙ Ustawienia › Dostęp** › sekcja **🤖 Asystent AI (MCP)**:
1. Włącz **Zezwól na dostęp AI** (domyślnie wyłączone – wtedy interfejs w ogóle nie istnieje).
2. **🔑 Utwórz klucz**. Klucz jest pokazywany **tylko raz** – od razu go skopiuj. Później można tylko utworzyć nowy.
3. Skopiuj gotowe **polecenie dla Claude Code** i uruchom je w terminalu komputera, na którym działa Claude Code:
   `claude mcp add --transport http lightdeck http://<urządzenie>:9999/mcp --header "Authorization: Bearer <klucz>"`.
   Jeśli w poleceniu jest `127.0.0.1` lub `localhost`, dla innego komputera użyj jednego z adresów pokazanych poniżej.
4. Zapytaj Claude Code np.: „Przejrzyj mój projekt oświetlenia i zaproponuj spokojny nastrój do pieśni ‚Ciebie, Boga, wysławiamy’.”

**Bezpieczeństwo:** używaj tylko we własnej sieci (np. w domu). Traktuj klucz jak hasło, nie udostępniaj go i nie wklejaj do
projektów ani czatów – nigdy nie jest zapisywany ani eksportowany z projektem. **Unieważnij klucz** natychmiast blokuje wszystkie
połączone programy; wyłączenie ukrywa interfejs. Każdy dostęp widać w ⚙ Ustawienia › System › „Dziennik”. Zbyt wiele błędnych kluczy blokuje
adres na minutę. Rola „przygotowywać” pozwala AI tworzyć (zob. niżej) – nigdy dostępów, sieci, aktualizacji, otwierania projektów ani patchowania lamp.

**Przygotowanie przez AI (rola „przygotowywać”):** AI tworzy sceny (wartości dla grup), pieśni (baza + części, dokładnie jak
Konfiguracja › Pieśni), wzory RGB i ruchy, przebiegi, plany nabożeństw (jak planer), grupy i palety. Zmiany obowiązują od razu –
zabezpieczone tak:
- Przed **pierwszą zmianą** sesji AI LightDeck zapisuje kopię zapasową projektu („🤖 przed zmianą AI”).
- Wszystko, co utworzono, ma znak **🤖** (na listach i w polach wyboru). **„✓ przyjmij”** w edytorze sceny lub pieśni go usuwa;
  znika też, gdy człowiek zmieni scenę.
- Przy każdej zmianie AI u góry pojawia się komunikat. ⚙ Ustawienia › Dostęp › **Zmiany wprowadzone przez AI** pokazuje każdą zmianę
  (najnowsze najpierw) z **↺ cofnij**; **⟲ Cofnij sesję** wczytuje projekt z kopii (po potwierdzeniu – późniejsze zmiany ludzi też
  przepadną). Cofanie nigdy nie usuwa tego, co człowiek przyjął lub zmienił.
- **Istniejące rzeczy są chronione:** AI zmienia, przemianowuje, przenosi lub usuwa tylko to, co utworzyła AI (🤖). Przy twoich
  scenach i pieśniach tworzy kopię „… (KI)” i zmienia ją. Przełącznik **„AI może też zmieniać istniejące (utworzone przez ludzi)
  sceny i pieśni”** (domyślnie wyłączony) pozwala na to bezpośrednio – najwyżej 20 rzeczy na sesję. Istniejących rzeczy nigdy nie
  usuwa. „Potwierdzenie” samej AI się nie liczy.
- **↺ cofnij** nie przywraca niczego, co zmieniono później (ty lub późniejsza zmiana AI) – w dzienniku jest wtedy „Zmienione później
  – nie przywrócono”. Jeśli kopia zapasowa sesji została w międzyczasie usunięta, można cofać już tylko pojedynczo.

**Podgląd:** AI może obejrzeć światło bez włączania czegokolwiek: **obraz sali z góry** (rysuje go sam LightDeck, dla bieżącego
wyjścia albo sceny lub części pieśni), **opis słowami** (przód/tył, lewo/prawo, według grup) oraz – jeśli LightDeck jest otwarty w
przeglądarce – **obraz 3D** jak w widoku Sala (urządzenie rysuje go niewidocznie, ekran się nie zmienia; komputer odpowiada przed
telefonem i tabletem). Z przełącznikiem **„AI może włączać światło do podglądu”** (domyślnie wyłączony) może krótko pokazać scenę na
**prawdziwych lampach**: u góry na wszystkich urządzeniach pojawia się „🤖 AI pokazuje teraz: …” z **■ Stop**; wyłącza się samo
najpóźniej po 5 minutach i nigdy podczas przebiegu nabożeństwa ani pieśni.

## Światło w 5 minut: asystent i pakiety nastrojów

### 🪄 Asystent konfiguracji „Światło w 5 minut”

Dla nowych projektów: **☰ › Projekty › 🪄 Nowy projekt z asystentem …**, **☰ › Pierwsze kroki** albo przycisk przy pustym projekcie
(Obsługa, Konfiguracja › Urządzenia). Sześć kroków, na górze widać, gdzie jesteś; **◀ Wstecz** działa zawsze.

1. **Sala:** wybierz salę podobną do twojej (szybki wybór lub **Wybierz salę …** z suwakami wymiarów) – albo bez sali.
2. **Lampy:** szukaj po producencie lub modelu (karta **DMX** lub **🏠 Smart Home**), liczba, tryb i **Gdzie wiszą?** (z przodu, z tyłu/nad
   sceną, na ścianach, na podłodze). **📷 Zdjęcie tabliczki znamionowej** pokazuje zdjęcie obok wyszukiwania, by przepisać producenta i
   model – zdjęcie zostaje na urządzeniu. **🤷 Nie wiem** proponuje PAR RGB, PAR RGBW, ściemniacz i głowę ruchomą ze wskazówką, jaki tryb
   ustawić na lampie.
3. **Podłączenie:** adapter USB-DMX (podłączony adapter jest już wybrany), Art-Net, sACN, Smart Home (**Sparuj Hue …** przechodzi do strony
   Smart Home, **🪄 Wróć do asystenta** w prawym dolnym rogu wraca) lub „Skonfiguruj później”.
4. **Adresy:** kolejne i bez nakładania, jako lista z adresem do ustawienia na każdej lampie (**🖨 drukuj**).
5. **Grupy i nastroje:** grupy według typu lampy i miejsca, do tego pakiet nastrojów (patrz niżej) z podglądem. Do obsługi służy układ
   „Automatyczny”. **✓ Zastosuj** tworzy wszystko – wcześniej nic się nie zmienia. Jeśli projekt nie jest pusty, po potwierdzeniu zostaje
   zastąpiony (tylko administratorzy).
6. **Test:** **💡** mruga lampą – jeśli świeci właściwa, **✓**, jeśli nie, **✗** (sprawdź wtedy adres i tryb na lampie).
   **🔎 Mrugaj wszystkimi po kolei** i **✓ Gotowe na wydarzenie?** sprawdzają resztę. Potem projekt **nie jest jeszcze zapisany**:
   **💾 Zapisz** pod nazwą – albo **↶ Odrzuć**, wtedy projekt jest znów pusty.

### ✨ Pakiety nastrojów na okazję

**Konfiguracja › Sceny › ✨ Pakiet nastrojów …** (także na pustych stronach i w asystencie). Wybierz okazję – **nabożeństwo, koncert,
teatr, wykład, impreza, wesele** – i paletę. Jedno dotknięcie tworzy dla **istniejących** lamp i grup:

- **sceny** (np. światło bazowe, kazanie, modlitwa, uwielbienie, błogosławieństwo) zależnie od miejsca lampy: **przód** (przed sceną,
  ciepła biel dla twarzy), **kontra** (nad/na scenie, w kolorze), **ściana** (naświetlacze na ścianach bocznych). Lampy bez mieszania
  kolorów (ściemniacz, halogen, temperatura barwowa) dostają biel albo przy kolorach zostają ciemne, UV tylko w „Światło UV”, głowy
  ruchome celują w środek sceny.
- **przebieg** z notatkami (np. od „Preludium / wejście” do „Postludium / wyjście”, czeka na „Dalej”), przy koncercie i imprezie
  **zmianę kolorów** w pętli, w teatrze **burzę**.
- **efekty:** sekwencje (biegnące światło, fala, tęcza), wzór RGB na grupie lamp kolorowych i ruchy dla głów ruchomych.

Najpierw widzisz wszystko z nazwami i próbkami kolorów i możesz odznaczyć elementy. **↶ Cofnij** (od razu albo później przez „Ostatnio
utworzone … ↶ Cofnij”) usuwa dokładnie utworzone elementy.

## Przed wydarzeniem: kontrola gotowości, szukanie lampy, pojęcia

### ✓ Gotowe na wydarzenie? (kontrola stanu)

Jeden przycisk sprawdza wszystko, co może pójść źle przed nabożeństwem lub koncertem: **🧰 Narzędzia › ✓ Gotowe na wydarzenie?**,
**☰ › Pomoc** albo na samej górze **Konfiguracja › ⌂ Przegląd** (tam widać też, kiedy ostatnio sprawdzano).

- **Sprawdzane jest:** połączenie z konsolą (czas odpowiedzi, zerwania), czy każde używane uniwersum ma wyjście i czy nie jest ono
  wstrzymane ani wygaszone, czy jest prawdziwy adapter DMX lub wyjście sieciowe, blackout i master, adresy (nakładanie się, kanały
  powyżej 512), lampy bez typu urządzenia, czy projekt ma nazwę i jest zapisany, automatyczne zapisywanie, wiek ostatniej kopii
  zapasowej (admin), Smart Home i certyfikat HTTPS (jeśli skonfigurowane), wejście audio (gdy „światło do muzyki” jest włączone),
  bateria i „Nie wygaszaj ekranu” tego urządzenia oraz czy zegary konsoli i urządzenia się zgadzają.
- **Wynik:** „Wszystko gotowe ✓” albo lista według **błędów**, **ostrzeżeń** i **informacji** z krótkim wyjaśnieniem. **Napraw ↗**
  przenosi prosto we właściwe miejsce (np. Konfiguracja › DMX i wejścia lub lampa na liście urządzeń) – mogą to technicy i
  administratorzy; pozostali widzą wynik i dają znać. W „✓ … sprawdzenia w porządku” widać, co jest dobrze.
- **💡 Test świateł:** wszystkie lampy krótko migają po kolei, nazwa jest duża na dole – widać, czy wszystkie świecą.
- Wolne miejsce na dysku konsoli nie jest (jeszcze) sprawdzane.

### 🔎 Znajdź lampę

**Konfiguracja › Urządzenia › 🔎 Znajdź lampę** lub **Sala › 🔎 Znajdź lampę …** – dwa sposoby:

- **Która to lampa?** Wszystkie lampy migają po kolei, nazwa jest duża na dole. Gdy szukana lampa miga pod sufitem, stuknij **✓ Ta!** –
  zostanie zaznaczona na liście urządzeń (lub wybrana w sali). ◀ ▶ przełączają, ⏸ wstrzymuje.
- **Gdzie wisi?** Jedna lampa miga; stuknij na **rzucie** miejsce, gdzie wisi. Pozycja zostaje zapisana i miga następna. **Pomiń**,
  **◀** wstecz i **↶ Cofnij** działają zawsze; dwoma palcami przesuwasz i powiększasz rzut. Tak pomieszczenie powstaje przy okazji.
  Z opcją „tylko lampy bez miejsca w pomieszczeniu” pojawiają się tylko jeszcze nieumieszczone.
- Lampy w zapasie nie migają. Wysokość pozostaje bez zmian – można ją potem ustawić w sali.

### 📖 Pojęcia i wyjaśnienia

Pojęcia techniczne, takie jak **uniwersum**, **adres DMX**, **tryb**, **kanał**, **typ urządzenia**, **scena**, **lista cue
(chaser)**, **sekwencja**, **kolekcja**, **wzór RGB**, **ruch (EFX)**, **show**, **nadpisanie**, **blackout**, **priorytet
(HTP/LTP)**, **przenikanie**, **paleta**, **grupa**, **grupa kanałów**, **layout**, **Art-Net**, **sACN** i **sprzężenie zwrotne**, są
wyjaśnione prostymi słowami:

- **Pomoc › 📖 Pojęcia** pokazuje całą listę (z wyszukiwaniem); wyszukiwanie **Ctrl+K** też znajduje pojęcia.
- Małe **ⓘ** stoją przy pojęciach w nagłówkach kolumn i tytułach (np. Konfiguracja › Urządzenia: uniwersum, adres, kanały) oraz w
  wierszu u góry obok strony konfiguracji (Sceny → „scena” …). Stuknięcie pokazuje wyjaśnienie, „📖 Wszystkie pojęcia” otwiera listę.
- **⚙ Ustawienia › To urządzenie › Pokazuj wyjaśnienia** włącza i wyłącza ⓘ. Domyślnie jest **włączone** – LightDeck jest dla osób bez
  wiedzy o oświetleniu; kto zna te słowa, wyłącza je raz. W trybie kiosku nie ma ⓘ.

## Gdy liczy się chwila: tryb operatora, próba, ściągawka, pilot mówcy

### 🙋 Tryb operatora „tylko to, co potrzebne”

Dla wolontariuszy, którzy mają tylko obsługiwać: **⚙ Ustawienia › Projekt › 🙋 Tryb operatora** (od roli technika). Włącz **Tryb
operatora włączony** i zaznacz poniżej, co ma się pojawić – nastroje (sceny), przebiegi i efekty.

- Kto jest zalogowany **PIN-em operatora** lub kontem operatora (albo może „obsługiwać” bez logowania), widzi wtedy tylko **duże
  kafelki** udostępnionych elementów, dla każdego udostępnionego przebiegu **Teraz / Następnie** z **◀ Wstecz** i **Dalej ▶**, na dole
  **Blackout**, **■ Wszystko wył.** (przytrzymaj) i **🆘 Awaria**, u góry połączenie i wynik **✓ Gotowe?**. Konfiguracji tam nie ma.
- Sama konsola także pozwala wtedy operatorom tylko na udostępnione elementy (oraz Blackout, Wszystko wył., nastroje awaryjne) – nic
  więcej, także przez inne programy. Klasyczny interfejs QLC+ jest wtedy dla operatorów zablokowany.
- Urządzenie można na stałe ustawić w tym widoku: **⚙ › To urządzenie › 🙋 Tryb operatora na tym urządzeniu** (np. tablet przy
  ołtarzu). **✕ Opuść tryb operatora** wymaga uprawnień technika lub administratora.

### 🎭 Próba i 🗒 ściągawka

- **Przebieg › 🎭 Próba:** przejdź przebieg wcześniej na ślepo. **Start ▶ / Dalej ▶ / ◀ / ■** działają tylko na tym urządzeniu,
  światło na sali **nie** zmienia się. Widok sali i mały podgląd pod „Teraz” pokazują krok, notatki są duże, u góry widnieje „Na ślepo –
  Próba: krok …”. Ponowne **🎭 Próba** (lub inna sekcja) kończy próbę.
- **Przebieg › 🗒 Ściągawka** (lub **☰ › 🖨 Drukuj › 🗒 Ściągawka**): „co i kiedy nacisnąć” do wydruku – dla każdego kroku numer,
  wskazówka (notatka, pieśń z częściami), co nacisnąć (**Start ▶**, **Dalej ▶** lub „przechodzi sam”) i czasy. Pionowo lub poziomo,
  **duża czcionka** na słabe światło przy konsoli.

### 📣 Pilot mówcy

Osobny link z PIN-em dla mówcy, pastora lub prowadzącego: tylko **Dalej** i **Wstecz** w **jednym** przebiegu. Konfiguracja (od roli
technika): **Przebieg › ⋯ › 📣 Pilot mówcy** lub **⚙ › Połączenie i urządzenia**. Wybierz nazwę, przebieg, PIN (puste = losowy,
4 cyfry; własny 4–6 cyfr) i **Ważny** (np. 12 godzin), potem **＋ Utwórz**.

- Następnie widać **kod QR, link i PIN** – **tylko teraz**. Zeskanuj telefonem (ta sama sieć Wi‑Fi co konsola), wpisz PIN. Strona
  pokazuje dużo **Teraz** i **Następnie** z notatkami, **◀ Wstecz** i **Dalej ▶** oraz stan połączenia. Ekran pozostaje włączony
  (można wyłączyć), działają też piloty prezentacyjne (Page ↑/↓). Działa przez HTTP i HTTPS.
- Link **nie może nic innego** – żadnych innych przebiegów, scen ani konfiguracji. Błędne PIN-y są spowalniane (blokada po 5 próbach
  w ciągu minuty, po 100 błędnych PIN-ach całkowita – wtedy **⟳ Wygeneruj ponownie**), wszystko trafia do dziennika administratora.
- **⟳ Wygeneruj ponownie** tworzy nowy link i PIN – stary link i połączone telefony od razu przestają działać. **Usuń** kończy pilota.
  Po upływie ważności link przestaje działać.

## Przekazywanie i śledzenie: szablony, historia, wcześniejszy stan

### 📤 Przekaż projekt jako szablon

**📁 Projekty › 📤 Eksportuj jako szablon** (od technika): wpisz tytuł, opis i – jeśli chcesz – parafię lub autora. Widok sali zostanie
dołączony jako podgląd (można wyłączyć).

- **⬇ Pobierz szablon** zapisuje plik **.ldctemplate**. Zawiera sceny, przebiegi, efekty, palety, grupy, pieśni, układy, plany, salę
  i używane typy urządzeń (własne typy razem z definicją).
- **Nie** zawiera niczego, co należy tylko do tej konsoli: wyjść i połączeń, Smart Home, pilotów mówcy, uprawnień operatora, dostępów,
  PIN-ów i kluczy, kopii zapasowych, wersji, HTTPS – ani skryptów, ani audio/wideo.
- **🔗 Udostępnij jako link (kod QR):** inne urządzenie w tej samej sieci skanuje kod i pobiera szablon. Link jest ważny 30 minut,
  **Zakończ link** wyłącza go natychmiast.

### 📥 Użyj szablonu

**📁 Projekty › 📥 Użyj szablonu**: wybierz lub przeciągnij plik. Zobaczysz tytuł, opis, podgląd i typy urządzeń, a potem wybierzesz
**Przejmij do bieżącego projektu** albo **Zacznij jako nowy projekt** (tylko admin).

- **Przypisz lampy:** dla każdej lampy szablonu wybierz **własną lampę**, **＋ utwórz nową** (typ z szablonu, następny wolny adres) albo
  **✕ pomiń**. LightDeck proponuje najpierw ten sam typ (✓), inaczej podobną lampę (≈) – pod spodem widać, co się stanie, np. „kolor
  zostanie przeliczony · brak: Pan, Tilt”.
- Przy **innym typie** sceny są przeliczane według znaczenia kanałów (czerwony → czerwony, ściemniacz → ściemniacz, pan → pan); gdy
  brakuje systemu kolorów, kolor jest przeliczany (RGB, CMY, biały, koło kolorów). Pominięte lampy znikają ze scen i grup.
- Przed przejęciem pojawia się **podsumowanie**. Potem **↶ Cofnij przejęcie** cofa wszystko jednym krokiem.

### 🕘 Historia: kto, co i kiedy zmienił

**☰ › 🕘 Historia** albo **📁 Projekty › 🕘 Historia** (od technika) pokazuje zmiany w otwartym projekcie – ze wszystkich urządzeń: np.
„Scena „Advent” zmieniono”, „3 lamp zduplikowano”, „Pieśń „Cicha noc” utworzono”, z czasem, kontem, rolą i urządzeniem (iPad, telefon
z Androidem, PC z Windows …; zmiany SI jako „KI”).

- Filtruj według **obszaru**, **urządzenia** i **okresu**, do tego wyszukiwanie. Kilka takich samych zmian tuż po sobie (przesuwanie
  suwaka) to jeden wpis „×3”.
- Obsługa (start, suwaki, następny krok) nie trafia do historii. Zapisywane są tylko obszar, akcja i nazwa – nigdy PIN-y, hasła ani
  klucze. Konsola przechowuje najwyżej 3000 wpisów i 180 dni.

### ↶ Powrót do stanu z …

Na dole historii są zapisane stany projektu (ręczne i autozapis). **Różnice** pokazują, co wróci, co zniknie, a co będzie inne po
przywróceniu (funkcje, lampy, pieśni). **↶ Wróć do tego stanu** (tylko admin, z potwierdzeniem) najpierw zapisuje bieżący stan jako
wersję – więc i przywrócenie można cofnąć.

## Częste pytania

### Oprawa nie świeci, choć scena jest włączona

W sekcji **Na żywo** dotknij oprawy: widać tam, co na nią działa. Częste powody: **Blackout** włączony, **Master** na dole, kolor grupy
na 0 % ma pierwszeństwo (◐ › Zwolnij), oprawa ma **kanał dimmera**, którego scena nie ustawia (użyj fadera „Jasność (dimmer)” lub
podnieś dimmer w scenie), albo brakuje **wyjścia** (⚠ u góry w nagłówku, Konfiguracja › DMX i wejścia).

### Oprawa robi co innego niż na obrazie sali

Zwykle **adres DMX** lub **tryb** nie zgadza się z ustawieniem na oprawie. Konfiguracja › Urządzenia: 💡 zamiga oprawą,
plan DMX pokazuje, jak ustawić adres na oprawie.

### Utworzyłem oprawę jako „Generic”, a teraz znam model

Konfiguracja › Urządzenia › **⇄** w wierszu – sceny zostaną przeliczone, zobacz „Zamiana urządzenia”.

### Coś zostało przypadkiem zmienione

☰ › **Cofnij** (dla scen, urządzeń, grup …), w edytorze layoutu ↶. Starsze stany: ☰ › Projekty (wersje) lub automatyczna kopia zapasowa.

### Pełny ekran nie działa na iPadzie/iPhonie

Apple nie pozwala stronom internetowym na pełny ekran. Zamiast tego: przycisk udostępniania ⬆︎ › **„Do ekranu początkowego”** – wtedy LightDeck startuje z nowej ikony
jak aplikacja bez paska adresu (wyjaśnia to też przycisk ⛶). Na Androidzie i komputerze ⛶ działa bezpośrednio.

### Mikrofon nie działa

Zobacz „Mowa i dyktowanie”: wymaga https i zwykle internetu. Dyktowanie na klawiaturze telefonu działa zawsze.

### Lista cue nie idzie dalej

Czy u góry jest „⏸ Wstrzymano”? Wtedy dotknij ▶ (Wznów) lub „Dalej”. Kroki z „do Dalej” czekają na „Dalej”, tylko kroki z
czasem trzymania idą dalej same (odliczanie).

### Wartość z klasycznego interfejsu QLC+ się zawiesiła

Na żywo › Nadpisane › zwolnij „Mikser interfejsu QLC+ (Simple Desk)” lub „Zwolnij wszystko”.

## Połączenie

**Kropka stanu** w lewym górnym rogu: **zielona** = wszystko dobrze · **żółta** = wolno lub niestabilnie (długi czas odpowiedzi,
przed chwilą przerwa albo samo urządzenie się zacina) · **czerwona** = brak połączenia · **pulsująca niebieska** = wczytywanie lub
zapisywanie. **Dotknięcie** otwiera panel: czas odpowiedzi (ms), reakcja aplikacji, „połączono od”, ostatnia przerwa z przyczyną, liczniki
i **⟳ Połącz ponownie**. Tam dla każdego urządzenia włącza się **„Pokaż ping obok kropki”** (np. obok pojawia się „42 ms”).

Bez połączenia kropka miga na czerwono, dopóki LightDeck łączy się ponownie, a obok widać np. „Brak połączenia – łączę ponownie … · stan sprzed 40 s”.

- Bez połączenia kafelki, suwaki i przyciski są **szare i zablokowane** – widać ostatni znany stan, światło mogło się już zmienić.
  Polecenia **nie** są przechowywane i wysyłane później (spóźnione polecenie światła byłoby groźniejsze niż żadne).
- LightDeck łączy się ponownie sam – od razu po odblokowaniu telefonu, powrocie karty na wierzch lub powrocie Wi-Fi,
  w innym razie w rosnących odstępach (do 10 s). Potem wszystko jest wczytywane od nowa i na chwilę pojawia się „Połączono ponownie”.
- Jeśli trwa to dłużej, pojawia się panel z **„Połącz ponownie”** i **„Odśwież stronę”**. Za stroną logowania (np. Authelia)
  po dłuższej przerwie zwykle pomaga „Odśwież stronę”.
- Jeśli LightDeck został w międzyczasie uruchomiony ponownie, pojawia się komunikat; jeśli logowanie wygasło, otwiera się okno logowania.
- Martwe połączenie (telefon bez zasięgu) jest wykrywane po około 10 sekundach.

## Gdy coś nie działa

- Na Pi (przez ssh): `lightdeck status`, `lightdeck protokoll`, `lightdeck neustart` – wszystkie polecenia: `lightdeck hilfe`
  (zobacz [Instrukcja Raspberry Pi](RASPBERRY-PI.md), sekcja 5; podpolecenia `lightdeck …` pozostają po niemiecku)
- Port zajęty? Czy działa jeszcze inny QLC+ (`pgrep -a qlcplus`)?
- Logowanie zablokowane po kilku nieudanych próbach: chwilę poczekaj (blokada rośnie do 15 minut).

## Ustawianie wyjścia do opraw

Konfiguracja → **DMX i wejścia**: wybierz dla każdego Universe wyjście, np. adapter USB-DMX lub Art-Net. Mogą to robić tylko administratorzy.

## Przejęcie show z DMX Simulatora

W DMX Simulatorze „Zapisz show” (plik `dmx-show.json`). W LightDeck Console jako admin: ☰ → **Projekty …** → **Importuj show z DMX Simulatora …**.
Oprawy, sceny, chase’y, sala i layouty zostaną przejęte. Własne typy opraw z symulatora są tworzone jako definicje urządzeń.

## Znany interfejs QLC+

Pozostaje dostępny pod `http://<IP-Pi>:9999/` (☰ → Klasyczny interfejs QLC+). U góry jego paska przycisk **„LightDeck Console”** wraca do aplikacji. Przeglądarka pyta tam o użytkownika i hasło.

## Instalacja na Raspberry Pi (64 bit) lub komputerze z Linuksem

Krok po kroku, z kartą pamięci, ekranem dotykowym i VNC: **[Instrukcja Raspberry Pi](RASPBERRY-PI.md)**.
Do pokazów na serwerze z Docker/Portainer: **[Instrukcja Server](SERVER.md)**.

**Aktualizacja:** ⚙ Ustawienia › System › Aktualizacja pokazuje, czy jest nowa wersja (czerwona kropka przy menu). Na Raspberry Pi i serwerze
wystarczy dotknąć „Aktualizuj teraz”, w Windows jest tam nowy instalator.

W skrócie: zainstaluj Raspberry Pi OS (64-bit), potem na Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

To pobiera gotowe pakiety (nic nie jest kompilowane), konfiguruje usługę i pokazuje pierwsze hasło.
Późniejsza aktualizacja przez `lightdeck update` (wszystkie polecenia: `lightdeck hilfe`). Istniejący QLC+ 5 zostanie zastąpiony, QLC+ 4 pozostaje nietknięty.

## Instalacja w Windows (64 bit)

1. Pobierz instalator: **[LightDeck-Console-Windows.exe](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe)** (zawsze najnowsza przetestowana wersja, bez logowania).
2. Uruchom instalator. Nie wymaga uprawnień administratora i instaluje do `%LOCALAPPDATA%\Programs\LightDeck Console`.
   Windows SmartScreen może ostrzec, bo instalator nie jest podpisany: „Więcej informacji” → „Uruchom mimo to”.
3. Uruchamianie z menu Start:
   - **LightDeck Console**: działa w tle (bez okna) i otwiera przeglądarkę.
   - **LightDeck Console z oknem QLC+**: dodatkowo znany interfejs QLC+.
   - **Zakończ LightDeck Console**.
   Opcjonalnie instalator uruchamia je też przy logowaniu (pole „Uruchamiaj automatycznie przy logowaniu”).
4. Przy pierwszym uruchomieniu zapyta zapora Windows: **Zezwól na dostęp** (sieć prywatna), inaczej telefony i tablety nie dotrą do komputera.
5. Hasła na początku nie ma, każdy może wszystko (zabezpieczenie: zobacz „Role, PIN-y i dostęp dla gości”). Projekty i ustawienia leżą w `%USERPROFILE%\.qlcplus`
   i zostają po odinstalowaniu.
6. Adaptery USB-DMX (np. Enttec, Eurolite USB-DMX512 Pro) wymagają w Windows zwykle sterownika FTDI od producenta.
