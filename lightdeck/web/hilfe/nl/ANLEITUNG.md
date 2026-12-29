# LightDeck Console – Handleiding

LightDeck Console is een lichtbesturing voor de browser. Hij draait op een kleine computer (bijv. Raspberry Pi) zonder scherm.
Bediening gaat vanaf telefoon, tablet of pc in hetzelfde wifi. LightDeck Console is een **fork van QLC+** (Q Light Controller Plus).
De lichttechniek erachter is QLC+, met een nieuwe, eenvoudige interface eroverheen.

Tik op een onderdeel om het uit te klappen, of zoek bovenin op een trefwoord (bijv. “Pauze”, “Microfoon”, “Adres”).

## Openen in de browser

- `http://<IP-van-de-Pi>:9999/app/` – de LightDeck-interface. Het IP toont bijv. de router, of op de Pi `hostname -I`.
- Meestal werkt ook de naam: `http://<naam-van-de-Pi>.local:9999/app/` (bijv. `raspberrypi.local`). Het pakket meldt LightDeck Console daarvoor via mDNS (Avahi) aan in het netwerk; sommige oudere Android-telefoons kennen `.local` niet – gebruik dan het IP of de QR-code.
- De 🎙-microfoon heeft HTTPS nodig – zie [HTTPS.md](HTTPS.md) (Caddy ervoor, ca. 5 minuten). De dicteerfunctie van het toetsenbord van je telefoon werkt ook zonder.
- Na de installatie is LightDeck **open**: Iedereen in het wifi mag alles, zonder wachtwoord.
- Beveiligen: ⚙ Instellingen › “Toegang” › **“Toegang beveiligen”**, stel een beheerderswachtwoord in. Daarna mogen anderen zonder aanmelden alleen kijken
  (instelbaar tot “bedienen”), admins melden zich rechtsboven aan. Daarnaast zijn er PIN’s voor operators en technici.

**Openen op de telefoon:** ☰ › “📱 Openen op telefoon/tablet (QR-code)” toont een QR-code. Scan hem met de telefooncamera – de telefoon moet in hetzelfde wifi zitten. Voor tablets bij het bedieningspaneel is er onder ☰ › “Kiosk-link voor deze layout” een QR-code die alleen de gekozen layout toont.

**Assistenten** (☰ › “🪄 Assistenten”, alles optioneel, eerst voorbeeld): kant-en-klare **layout**, **kleursferen** als scènes (warm/koud, kerkelijk jaar, complementaire kleuren, verloop links→rechts, kleurrijk per groep), **bewegingseffecten** voor moving heads (cirkel, achtvorm, golf, waaier, Ballyhoo) en **cuelijst-sjablonen** (dienst, meditatie, concert, doop – sferen passend voorgevuld, elke stap wacht op “Verder”).

**Terugknop** (browser of telefoon): gaat binnen de app terug – naar het vorige gedeelte of onderdeel in Instellen; is er een dialoog open, dan sluit de knop die.

**Nieuw hier?** ☰ › “✓ Eerste stappen” leidt je stap voor stap door het instellen (uitgang, armaturen, groepen, ruimte, scènes, opslaan, PIN) en toont wat al klaar is.

**Om uit te proberen:** ☰ › “🎁 Voorbeeldproject laden” (als admin) – “Onze kerk”, “Kerk met moving heads” of “Podium” met kant-en-klare armaturen, scènes en looplichten. Vervangt het lopende project. Daarnaast telkens drie voorbeelden voor **podia** (kleinkunst, theater, band), **zalen** (parochiezaal, aula, feestzaal), **kerken** (moderne kerk, kapel, grote kerk met transept) en **buiten** (open air, binnenplaats met gevel, tuinfeest).

**Alleen de ruimte (omgeving) kiezen:** bij een nieuw project (☰ › Projecten › „Nieuw project …”) of later onder Ruimte › Meubilair & ruimte › „🏛 Omgeving laden …” – met schuifregelaars (grootte, rijen, balkon, trussen, transept, tentgrootte …) en een voorbeeld in 3D of als plattegrond. Armaturen, scènes, groepen en lay-outs blijven; desgewenst schuiven de armaturen naar verhouding mee, armaturen buiten de nieuwe ruimte worden genoemd. Plekken buiten hebben lucht en grond in plaats van wanden en plafond.

## Bedienen (vanaf operator)

Blackout, Alles uit en de master zie je in alle gedeelten rechts (op de telefoon onderaan).

### Kopregel, gereedschap en kleuren

Bovenaan staan alleen: de **statusstip** met “LightDeck”, de onderdelen (Bedienen, Cuelijst, Live, Instellen, Ruimte), bij Bedienen de grote
**✎ Bewerken**, **🧰 Gereedschap** en **☰**. Onder 🧰 staan 👤 aan-/afmelden, 🎤 Spreken (toets V), ▭ Podium (toets S), volledig scherm en
opnieuw laden. Niet aangemeld staat **🔑 Aanmelden** direct bovenaan. Layoutkeuze, **◐ Groepen** en **＋ Sfeer opslaan** staan bij Bedienen
boven de tegels. Lange knoppenrijen tonen de hoofdacties, zelden gebruikte staan onder **⋯ Meer** (tikken opent, ernaast tikken of Escape sluit).
In de bewerkmodus krijgt het hele vlak een **oranje rand** en bovenaan de balk “✎ Bewerken … ✓ Klaar”.

Elk onderdeel heeft een kleur – gelijk in tabs, navigatie, koppen en verwijzingen: **oranje** scènes, kleuren, Bedienen (en alle
hoofdknoppen) · **violet** liederen · **blauw** cuelijsten, sequenties, planner · **turquoise** effecten, bewegingen, Live · **roze** shows,
audio & video · **groen** ruimte, armaturen, groepen · **grijs** systeem · **rood** gevaar (verwijderen, blackout, noodgeval).

### Tegels, master, blackout

Elke scène en elk looplicht is een tegel: aantikken schakelt in resp. uit. De **master** regelt alles samen,
**Blackout** maakt direct donker (nogmaals tikken: weer aan).

### Snelle toegang tot groepen (◐)

Tik een groep aan en kies direct kleur en helderheid. Dit heeft **voorrang op scènes**, tot “Vrijgeven”.
Een tik op het kleurvlak helemaal rechts opent de **grote kleurkeuze** met “Laatst gebruikt” en eigen kleuren (paletten).
De kleurkeuze heeft drie tabbladen: **Kleuren** (sjablonen, laatst gebruikt, paletten), **Kleurvlak** (sleep tint en verzadiging met de vinger,
daaronder de helderheid) en **Regelaars** (rood, groen, blauw afzonderlijk, ook als getal; bovenaan de hex-waarde). Kleurvlak en regelaars werken
**direct** – in een scène zie je de kleur al tijdens het slepen. Dat geldt overal waar een kleurpunt staat (scènes, groepen, RGB-patronen, layout).

**Wit en amber automatisch:** lampen met een wit- en/of amberkanaal gebruiken deze leds vanzelf als je een kleur kiest. Het witaandeel van
de kleur (de kleinste van rood/groen/blauw) gaat naar de witte led, de warme rest (rood met wat groen) naar amber, alleen de rest blijft in
rood/groen/blauw – zo brandt „warmwit” met wit en wat amber, „goud” met amber, „koudwit” met wit en een beetje blauw. Het sterkste kanaal staat
even hoog als bij gewone RGB-menging. **UV** mengt de automatiek nooit mee (nauwelijks zichtbaar, laat witte dingen oplichten) – UV alleen met de
hand. In het tabblad **Regelaars** staan wit en amber dan grijs met „automatisch”; sleep je er een, dan geldt jouw waarde („met de hand”),
**↺ automatisch** zet dat terug. Uitschakelen (voor het hele project): **Instellen › DMX & ingangen › Wit en amber automatisch meemengen** – dan
mengen alleen rood/groen/blauw zoals vroeger. Bestaande scènes houden hun waarden tot je de kleur opnieuw instelt; songdelen worden bij het
bewerken opnieuw berekend. Kleurpaletten slaan wit/amber/UV vast op – QLC+ past ze zelf toe, zonder automatiek. Het tabblad **Kleuren** biedt krachtige podiumkleuren rond de kleurencirkel en vier wittinten (kaarslicht tot koudwit); daaronder, alleen als de lampen het kanaal hebben, sjablonen **met de extra leds**: W, WW, KW (pure witte led, warm, koud), A (amber-led) en UV of UV+B (UV vol met een donker violet of blauw).

### Kleur overnemen: pipet, camera, afbeelding

Onderaan de kleurkiezer (overal waar een kleurpunt is) haal je een kleur uit de werkelijkheid:

- **📷 Camera:** achtercamera met een dradenkruis in het midden. Richt hem op iets kleurigs (trui, stof, bloemen) – de gekozen lampen
  tonen de kleur **meteen** (hoogstens 10 keer per seconde). **„✓ Overnemen”** zet de kleur vast, **„Annuleren”** zet de vorige kleur
  terug. De camera werkt in de browser alleen via **HTTPS** of direct op het apparaat (`localhost`); anders verschijnt een melding met een
  link naar de [HTTPS-handleiding](HTTPS.md) en de mogelijkheid een afbeelding te gebruiken.
- **🖼 Afbeelding / 📸 Foto:** kies een afbeelding of maak een foto (werkt ook zonder HTTPS), tik dan in de afbeelding of sleep het
  dradenkruis. Het vergrootglas toont de plek vergroot, het kader daarin het meetgebied. De afbeelding blijft op het apparaat, er wordt
  niets geüpload; grote foto's worden verkleind.
- **💧 Pipet** (alleen Chrome/Edge op de pc): een kleur ergens op het scherm nemen, bijv. uit een afbeelding of een webpagina.

Gemeten wordt het **gemiddelde van een klein gebied** (15 × 15 pixels), bij de camera ook over de tijd afgevlakt. Daarna wordt de kleur
voor licht **versterkt**: volle helderheid (hoe fel, regelt de helderheidsregelaar) en krachtigere verzadiging – een rode trui in
kamerlicht wordt helder rood in plaats van grijsrood. Bijna grijs wordt wit (een lichte zweem blijft, bijv. warmwit), heel donker wordt
zwart (lampen uit). **„Originele kleur (niet versterkt)”** neemt de kleur precies zoals gemeten. Wit, amber en UV van de lampen mengt
LightDeck mee zoals bij elke andere kleur.

### Lay-out „Automatisch”

Zonder eigen lay-out toont Bedienen de lay-out **Automatisch**. Die ontstaat uit het project en blijft vanzelf actueel – een nieuwe scène,
groep of regel verschijnt meteen, zonder herladen. Pagina's zonder inhoud ontbreken. De pagina's:

- **Alle functies** – alle tegels met filter (scènes, chasers, effecten), zoals voorheen.
- **Sferen** – de scènes als tegels met kleurvlak, gegroepeerd per map en per lied.
- **Effecten** – RGB-patronen (met kleine voorvertoning), sequenties, bewegingen en collecties: tegel om te starten/stoppen, ernaast een
  fader voor de intensiteit, bovenaan een **Tempo**-element voor alles met tempo.
- **Groepen** – per groep een helderheidsfader (dezelfde regelaar als elke groepsfader) en **Kleur** met **aan/uit**. De kleur werkt zoals
  de snelle toegang tot groepen (voorrang boven scènes), „uit” geeft de groep weer vrij.
- **Cuelijsten & shows** – per cuelijst een cuelijst-element, per show een show-element.
- **Muziek** – „Licht op muziek” aan/uit en de scènes die de regels starten.

„Automatisch” kan niet worden bewerkt. In plaats van ✎ staat bovenaan **Als lay-out kopiëren**: zo wordt het een gewone lay-out die je vrij
aanpast (nieuwe scènes komen daar niet meer vanzelf bij). Bestaat er al een kopie, dan vraagt LightDeck: overschrijven of beide behouden.

### Eigen layouts bewerken

✎ **Bewerken**: knoppen, faders en koppen toevoegen, pagina’s aanmaken.
- **Ordenen:** sleep elementen (aan de rand scrolt de pagina mee; op de telefoon eerst even vasthouden, dan slepen), of kies in het menu **“⤵ Verplaatsen naar …”**
  direct onder een kop, helemaal bovenaan of onderaan.
- **Menu** (rechtsklik of lang indrukken): bewerken, toets toewijzen, **🎛 Toets of MIDI aanleren** (druk gewoon op de toets op de controller
  of het toetsenbord), scène openen in Instellen …
- **↶ ↷** in de bewerkbalk (of Ctrl+Z / Ctrl+Y) maken wijzigingen aan de layout ongedaan.
- **Nieuwe scènes hierheen** (onder “⋯ Pagina & layout”): elke nieuw aangemaakte scène komt automatisch als tegel op deze pagina – ook als hij
  op een ander apparaat, via spraak of als kopie ontstaat. Werkt in meerdere layouts tegelijk (per layout één pagina).
- **Per pagina** (onder “⋯ Pagina & layout”): **slechts één scène aan**, **crossfade** (bijv. 2 s) en **vrij ordenen**: elementen staan vrij met ruimte ertussen,
  slepen verplaatst ze, de hoek wijzigt het formaat. Op een telefoon schuiven ze samen in leesrichting.
- **Formaat slepen** gaat in halve stappen (een tegel kan bijv. 1½ breed zijn). Kleine tegels schuiven in gaten naast grote.
- **Vrij geordend, maar op een kleiner scherm** (bijv. op de pc gebouwd, op de Pi gebruikt): kies onder “Kleinere schermen” –
  **verkleinen** (standaard: alles gelijkmatig kleiner, indeling zoals gebouwd), **omslaan** (in leesrichting onder elkaar) of
  **zijdelings schuiven** (originele grootte). Bepalend is de breedte waarbij de posities het laatst zijn gewijzigd.
- Cuelijst- en tempo-element passen zich aan kleine tegels aan: eerst verdwijnen bijzaken (hierna, notities), daarna worden de knoppen pictogrammen.
- **🪄 Layout-assistent:** bouwt een kant-en-klare layout (dienst, lofprijs/concert of eenvoudig) uit wat er in het project is.

### Bijzondere layout-elementen (“+ Meer …”)

- **Solo-groep:** altijd maar één scène aan; met **overgang** fadet de nieuwe scène in terwijl de oude uitfadet.
- **Cuelijst:** Verder/Terug/⏸ Pauze/Stop op het bedieningspaneel. Optioneel “Stappen tonen”: scroll door de lijst, aantikken springt naar de stap,
  ⏭ slaat de volgende stap over, ✎ herordent stappen, wijzigt notities of verwijdert stappen. Bij een vaste aanhoudtijd loopt een countdown.
- **XY-veld** (moving heads richten), **RGB-patroon** (patroon, kleur, helderheid live), **Klok** (tijd, stopwatch, countdown),
  **Blackout/Alles uit**, **Master/Submaster**, **Licht op muziek**, **Tempo** (in de maat tikken of BPM instellen – gekoppelde cuelijsten,
  RGB-patronen en bewegingen lopen mee).
- **Fader “Helderheid (dimmer) van armaturen/groepen”:** regelt de dimmer naast de kleur van de scène – zodat kleuren oplichten.
- **Gelijke faders = één regelaar:** faders met hetzelfde doel en dezelfde instellingen (bijv. “Kanalen” op dezelfde kanaalgroep met gelijke
  van/tot) delen één waarde – op alle layouts en apparaten staat de knop gelijk, ook na herladen. Sturen faders met andere instellingen, de
  snelle toegang of een kanaaltest dezelfde kanalen, dan toont de fader **“gestuurd door: …”** en gestreept de werkelijke uitvoer. De
  **laatst bewogen** telt (LTP): schuiven neemt de kanalen weer over. Helemaal onder vrijgeven geeft alleen de eigen kanalen vrij – wat een
  andere fader nog vasthoudt, blijft. Helderheidsfaders mengen (de helderste telt).
- **Show:** gekozen show met ▶/⏸, ■, tijd, voortgang (aantikken springt), „hierna” en kleine markerknoppen; notities optioneel.
  Een toets op het element schakelt afspelen/pauze.
- **Ruimtebeeld:** het podium (3D-weergave) als tegel – sleep breedte en hoogte aan de hoek zoals bij elke tegel. Staat het op de pagina, dan verdwijnt het grote ruimtebeeld bovenaan. In de instellingen (✎) **Weergave: 3D of plattegrond**.

### Kiosk op het scherm van de Pi

Het kleine scherm op de Pi toont op volledig scherm alleen tegels, master, blackout en Alles uit – zonder podium, bewerken en menu.
Welke layouts: kies een layout, dan ☰ › **“🖥 Vrijgeven voor de kiosk”**. Zijn er meerdere vrijgegeven, dan schakel je op de kiosk bovenaan om.
Inschakelen op de Pi: `lightdeck kiosk an` (zie [handleiding Raspberry Pi](RASPBERRY-PI.md)).

### Ruimtebeeld bovenaan: hoogte en aan/uit

Onder het ruimtebeeld zit een **greep** (kleine balk): slepen wijzigt de hoogte, per gedeelte (Bedienen, Cuelijst, Live …) en apparaat onthouden;
**dubbeltik** zet hem terug. 🧰 Gereedschap › “▭ Podium” (of toets S) verbergt het helemaal. Ruimte besparen op de tablet: zet het ruimtebeeld als tegel in de layout.

### Weergave: masterbalk links, podium links of rechts

⚙ Instellingen › 📱 Dit apparaat › **🪟 Weergave**:

- **Masterbalk** (Master, Blackout, Alles uit, Noodgeval): rechts (zoals tot nu toe) of links.
- **Podium** (3D-ruimtebeeld): boven (zoals tot nu toe), links, rechts of uit. Links/rechts staat het naast de inhoud – zoals bij „In de ruimte
  kiezen” in de scène-editor. De verticale **greep** ernaast verandert de breedte (per gedeelte onthouden), **dubbeltikken** herstelt hem.
- Werkt meteen en alleen op dit apparaat. Links/rechts geldt vanaf tablet liggend of pc; op de telefoon en staand blijft het podium boven en de
  masterbalk onder.
- **Als standaard voor alle apparaten opslaan** (admin): apparaten zonder eigen keuze nemen die meteen over, ook nieuwe. Hij staat op de
  console, niet in het project. **↺ Terug naar standaard** vergeet de eigen keuze van dit apparaat.

## Cuelijst (vanaf operator)

Een cuelijst voor de dienst: “Nu” en “Hierna” groot, notities per stap, **Verder**.
- Werkt ook met een **presentatie-afstandsbediening** (Page Down = verder).
- **⏸ Pauze** naast Verder/Stop houdt de cuelijst aan – duidelijk gemarkeerd (“⏸ Gepauzeerd”, paars kader). ▶ gaat verder,
  “Verder” gaat meteen naar de volgende stap.
- Heeft een stap een vaste aanhoudtijd, dan toont een **countdown** wanneer het verdergaat.
- **＋ Sequentie:** stel het licht in, “＋ Stap” slaat het op als volgende stap (zonder eerst scènes aan te maken); “📷 overnemen” vervangt het licht van een stap.
- **⋯ Meer** › 📋 **In de planner** opent de cuelijst in de dienstplanner. Onder **⋯ Meer** staan ook ＋ Nieuwe cuelijst, ＋ Sequentie en ⧉ Dupliceren.
- **Show-weergave** (schakelaar bovenaan „Lijst | Lied | **Show**”): show kiezen, grote tijd (verstreken en resterend), **▶ Afspelen / ⏸ Pauze**,
  **■ Stop**, voortgangsbalk met markerstreepjes (aantikken springt daarheen), grote **markerknoppen** in hun volgorde
  („Refrein ▶” – de huidige licht op; voor de liveband: springen in plaats van vaste tijden), **Nu bezig** (spoor · scène, hoe lang nog)
  en **Hierna** met aftelling tot het volgende item of de volgende marker, plus de 📝 notities van de show en van de lopende scènes.
  Alle apparaten tonen dezelfde stand. Toetsen: spatie ▶/⏸, ←/→ vorige/volgende marker (vorige: meer dan 2 s in het deel = naar het begin ervan).
- **Show als stap in een verloop:** kies gewoon een show als stap (🎬). Loopt hij, dan toont de lijst daar tijd, voortgang (aantikken
  springt) en de markerknoppen. In de stappeneditor bij de show: **„⏭ verder na einde van de show”** – aan het einde gaat het verloop vanzelf
  naar de volgende stap (ook na pauze of springen in de show); zonder vinkje wacht het op „Verder”.

### 📝 Notities en bezetting (voor geluid en licht)

Wie ook het geluid doet, heeft per lied en per stap iets nodig om na te lezen – en wie er meespeelt (microfoons, spots op solisten).
- **Lied** (Inrichten › Liederen, sectie „4. Notities & bezetting”): notities bij het lied en een **bezetting** – per persoon naam,
  instrument/rol, plaats (optioneel) en een korte notitie („microfoon 4”). Namen en rollen worden voorgesteld; „⧉ Bezetting van …”
  neemt de bezetting van een ander lied over. **Notities per deel** („Refrein: koor harder, meer galm”) staan bij het deel.
- **Stap van een verloop** (stappeneditor, planner): titel (één regel, bijv. „Evangelie”) en daaronder een **notitie** (📝).
- **Scènes, verlopen, RGB-patronen, bewegingen, collecties:** „📝 Notitie” in de betreffende editor.
- **Tijdens gebruik:** Bedienen › Verloop toont bij de huidige stap alle notities groot (stap, lied en huidig deel, bezetting, notitie van
  de stemming), bij de volgende een korte preview; items met notities hebben 📝. In de liedbalk klapt 📝 de liednotities uit. De
  liedweergave toont ze onder de titel, de bezetting als kaartjes („Anna · Zang · voor midden”).
- **📝 Notities** bovenaan het verloop zet de weergave **per apparaat** aan of uit (bijv. aan op de geluidstablet, uit op de lichttafel).
  In het layout-element „Lied”: vinkje „📝 Notities tonen” in de instellingen van het element.
- De afdrukweergave bevat de notities en de bezetting; bij export/import van een lied gaan ze mee.

## Live (iedereen)

- **🩺 Probleemoplossing** (bovenin Live, ook via ☰ › Probleemoplossing): hoeveel armaturen nu signaal krijgen, wat er draait, wat is overschreven
  en welke faders niet in de grondstand staan (helderheidsfaders, afspeelfader van een scène onder 100 %, master, blackout) –
  elk afzonderlijk met ↺ terug of **🧯 Alles resetten**: alles uit, alle vrijgaven (ook mengpaneel), alle faders terug, master 100 %,
  blackout uit. Bij de armaturen toont **“alleen met signaal”** alleen die die nu een waarde krijgen; aantikken toont wat erop werkt.
- Tips (blackout aan? master laag?) en wat er nu draait (met Stop).
- **Overschreven:** snelle toegang, mengpaneel, faders … – afzonderlijk “Vrijgeven” of **“Alles vrijgeven”**. Waarden uit het mengpaneel van de klassieke
  QLC+-interface staan erbij als “Mengpaneel van de QLC+-interface (Simple Desk)”.
- Elk armatuur met kleur en helderheid. **Armatuur aantikken:** wat er nu op werkt, alle kanalen, 💡 laten knipperen, **“Alleen dit armatuur vrijgeven”**.

## Alles uit en vrijgeven

- **“Alles uit” ingedrukt houden** tot de balk vol is (spatiebalk: direct): stopt alle scènes en cuelijsten en geeft alles vrij – groepskleuren,
  mengpaneel (ook dat van de QLC+-interface) en helderheidsfaders.
  Kort vasthouden volstaat (net een halve seconde). Het licht **fadet zacht uit** – de tijd (direct tot 5 s, standaard 1,5 s) stel je in onder
  Instellen › DMX & ingangen bij “Master”; hij geldt ook voor “Alles uit” via toets/MIDI.
- **“Alles vrijgeven”** (Live › Overschreven en in de ◐-snelle toegang) geeft alleen vrij, scènes blijven draaien.
- **🆘 Noodlook** (onder ‘Alles uit’, op de telefoon ernaast): groot keuzevenster met tot 4 noodstemmingen, bijv. ‘Zaallicht’.
  Eén tik stopt al het andere (zoals ‘Alles uit’, met dezelfde uitfadetijd), heft een blackout op en start de look – ook in kioskmodus.
  Instellen onder Instellen › DMX & ingangen › ‘🆘 Noodlooks’; op een toets, numpad of MIDI leggen onder ‘Toetsen & regelaars’ (‘Toets: noodlook 🆘’).
  Voor bedieners verschijnt de knop pas als er minstens één look is ingesteld.

## Instellen (vanaf technicus)

### Oriëntatie: overzicht, kruimelpad, sprongen, zoeken

- **⌂ Overzicht:** de eerste keer (en via „⌂ Overzicht” bovenaan de navigatie of het keuzeveld) opent Instellen een startpagina met
  gekleurde tegels, gegroepeerd per opbouw · licht · dienst · overzicht. Elke tegel toont het aantal en hints, bijv. „Liederen 27 · 11 zonder
  licht ⚠” of „Apparaten 13 · 2 zonder plek in de ruimte”. Het zoekveld **„Wat wil je instellen?”** filtert de tegels en vindt ook scènes,
  liederen, draaiboeken, groepen en apparaten – tikken opent ze.
- **Kruimelpad** (alleen in Instellen en Ruimte): „Instellen › Liederen › Grote God › Refrein” – elk deel is aan te tikken, **←** gaat
  een stap terug (zoals de terugknop van telefoon of browser).
- **Spring-chips** „Scène „Warm” ↗”: overal waar iets naar iets anders verwijst (lied → basis, deelscène, effecten, lied-draaiboek;
  stap → scène/lied/show; lay-outelement → functie; scène → „Gebruikt door”; groep → scènes met haar lampen). Tikken opent de passende
  editor met precies dit item.
- **Terug-chip:** na een sprong staat bovenaan „← terug naar „Grote God › Refrein”” – hij brengt je precies terug, ook over meerdere
  sprongen. Ga je zelf naar een ander gedeelte, dan verdwijnt hij.
- **Zoeken en springen (Ctrl+K** of 🧰 › 🔍 Zoeken): scènes, liederen, draaiboeken, shows, groepen, apparaten, instellingstabbladen en
  helponderwerpen vinden; ↑ ↓ kiezen, Enter springt erheen, Esc sluit.

### Opbouw van elke pagina: het belangrijkste, Meer, ⋯

Alle pagina’s in Instellen (en Ruimte, Live, Cuelijst) zijn hetzelfde opgebouwd – er is niets weggevallen, zelden gebruikte dingen
staan alleen niet meer in de weg:

- **Het belangrijkste** staat bovenaan: één gevulde **hoofdknop** (bijv. „＋ Nieuwe scène”, „▶ Afspelen”), daarnaast hooguit één of
  twee andere knoppen (bijv. „✨ Generator …”, „🎙 Via spraak / tekst”).
- **ⓘ** naast de hoofdknop en bij velden die niet vanzelf spreken: aantikken toont een korte uitleg, „? In de hulp lezen” opent deze
  handleiding bij het juiste deel.
- **⋯** staat altijd **rechtsboven** – in de kop van de pagina en in de kop van de editor: dupliceren, hernoemen, exporteren,
  verwijderen en andere zeldzame acties. Voorbeelden: Scènes › ⋯ „Huidige stand overnemen”, „Vergelijken …”; Cuelijsten › ⋯
  „Bedienen in de cuelijst”, „In de planner openen”; Apparaten › ⋯ „Patchlijst (CSV)”, „Afdrukken / PDF”; Apparaattypen › ⋯
  „Lamptype uploaden”, „Eigen typen exporteren”; Planner › ⋯ „Als sjabloon”, „Als tekst”, „Plan vergeten”; Ruimte › ⋯
  „Als startcamerahoek”; Alle functies: ⋯ per rij („Waar gebruikt?”, dupliceren, verwijderen).
- **Meer …** (uitklapbaar, per apparaat onthouden) voor gevorderden: bijv. in-/uitfaden en notitie van een scène, herhalen/richting
  van een cuelijst, mengen/werkt op/dimmer van een RGB-patroon, raster en vastklikken van een show, „uit een cuelijst vullen” en
  ChurchTools in de planner, regels van de presentatie, geluidsuitgang bij Audio & video.
- **Lege pagina’s leggen zichzelf uit:** zolang er nog niets is, staat er een kaart – wat het is, één of twee knoppen om te beginnen
  („＋ Eerste scène aanmaken”, „✨ Voorstellen …”, „📄 Voorbeeld laden”) en de weg naar de hulp.
- **Voorvertoning heet overal „▶ Afspelen”** (scène, patroon, beweging, cuelijst, liedonderdeel).
- **Lade:** in een stap van een cuelijst opent **✎** naast de keuze de scène, het RGB-patroon, de beweging of collectie als lade boven
  de cuelijst (tablet/pc rechts, telefoon van onderen); „✓ Klaar” brengt je terug. In een liedonderdeel openen de effectchips
  („Looplicht ✎”) op dezelfde manier. **↗** springt zoals vroeger naar de pagina van de editor.

### Apparaten, DMX-plan

- **＋ Apparaat toevoegen:** zoek in de bibliotheek, kies modus, aantal en adres. Niet in de bibliotheek? “Eigen apparaat aanmaken” met de
  DMX-tabel uit de handleiding van het armatuur (alleen admin).
- **🎙 Via spraak / tekst:** armaturen aanzeggen of typen – zie “Spraak en dicteren”.
- In de tabel: 💡 laat een armatuur knipperen (in de ruimte vinden), ⚙ opent de kanaaleigenschappen (crossfade, prioriteit HTP/LTP, curve).
- **Telefoon/tablet staand:** elk armatuur toont naam, type met modus en „U1 · 33” (Universe · adres). **▸** klapt een rij open: apparaat, modus, Universe, adres, kanalen, groepen, plek in de ruimte en problemen onder elkaar, alles bewerkbaar. **Alle details** klapt alle rijen open (onthoudt dit apparaat).
- **DMX-plan:** alle 512 kanalen van een Universe als raster, elk armatuur een gekleurd blok. **Sleep** een blok naar een kanaal (of tik het aan, dan het
  kanaal) om het startadres vast te leggen – groen = vrij, rood = overlap. Het gekozen armatuur toont hoe je het adres op het armatuur
  instelt (weergave d001 resp. **DIP-schakelaars**). “Zonder tussenruimte verdelen” zet alle armaturen zonder gaten achter elkaar.

### Apparaat vervangen (⇄)

Een armatuur een ander armatuurtype geven, bijv. “Generic RGBW” → het juiste model. Het armatuur blijft hetzelfde (naam, groepen, plek in de ruimte,
layouts), **scènes worden omgerekend** (rood → rood, dimmer → dimmer).
- Vooraf toont een **voorbeeld** wat wordt overgenomen, wat vervalt en of DMX-adressen overlappen – met een suggestie voor een vrij adres in de buurt.
- Heeft alleen het nieuwe armatuur een dimmer, dan wordt die in scènes met licht geopend (anders bleef het donker).
- **↶** in de rij maakt het vervangen ongedaan (tot de volgende herstart).
- **Meerdere tegelijk:** onder “Andere armaturen ook vervangen” zijn gelijke armaturen (zelfde type en modus) al aangevinkt – bijv. alle 13
  “Generic” in één keer naar het juiste model. Kwam het oude armatuur als “Generic” zonder kanaalbetekenis, wijs dan **op kanaalnummer** toe (1 → 1).

### Armatuurtypen

Instellen › **Armatuurtypen** toont alle modellen van de bibliotheek met hun modi en kanalen (zoeken, “alleen eigen”, “alleen in de show”). ✎ in de
apparatenlijst opent het type van een armatuur.
- **Standaardapparaten** alleen bekijken – “⧉ Kopiëren als eigen apparaat” maakt een wijzigbare kopie.
- **Eigen apparaten:** modi aanmaken, dupliceren, hernoemen, verwijderen; kanalen aan de greep ⠿ verplaatsen, toevoegen, hernoemen, kop vastleggen.
- **Kanalen en bereiken:** klap per kanaal uit en bewerk de bereiken (waarden van–tot met naam, bijv. “0–9 Uit, 10–255 Strobe langzaam → snel”):
  ＋ Bereik, ✕ verwijderen, **Verdelen** in n even grote bereiken, plus een soort (bijv. shutter open/dicht, strobe, kleur met kleurkeuze).
  Bereiken liggen tussen 0 en 255 en mogen elkaar niet overlappen (fouten staan direct eronder). Een kanaal geldt voor **alle modi**
  die het gebruiken. Kanalen met een vaste QLC+-functie (bijv. “Rood”) hebben geen eigen bereiken – **Bereiken zelf vastleggen** zet ze om.
  Standaardapparaten tonen hun bereiken alleen.
- **Technische gegevens:** afmetingen (mm), gewicht, min/max stralingshoek, Pan/Tilt max, vermogen en kleurtemperatuur. De 3D-ruimte gebruikt de
  stralingshoek (lichtkegel, zoom), Pan/Tilt max (bewegingsbereik) en de afmetingen (grootte van het armatuur). Hebben afzonderlijke modi eigen gegevens,
  dan worden gewijzigde waarden daar ook ingevuld. Heb je een armatuur in de ruimte zelf anders ingesteld (bijv. stralingshoek), dan blijft daar
  die waarde gelden; anders geldt na het opslaan de waarde van het armatuurtype.
- **Opslaan:** armaturen van de show die het type gebruiken krijgen de nieuwe versie, hun scènewaarden verhuizen mee met het kanaal. **↶ Ongedaan maken**
  maakt de laatst opgeslagen wijziging ongedaan.
- **✎ Hernoemen** (eigen apparaten, vanaf technicus): fabrikant en model wijzigen, bijv. een geïmporteerde “Thomann – Bi-Color PAR WW/CW” →
  “Eurolite – LED Theatre COB 200 WW/CW”. Armaturen van de show behouden adres, modus, scènes, groepen en plaats. Met “ook in de andere
  opgeslagen projecten hernoemen” (standaard) worden de andere projecten in de projectmap mee aangepast – anders zouden ze het type niet meer
  vinden en zouden hun armaturen “Generic” worden; de vorige stand van elk project blijft als versie bewaard. Bestaat de nieuwe naam al, dan kun
  je de armaturen naar het bestaande type omzetten (modi op naam) en het oude verwijderen. Terug gaat door opnieuw te hernoemen. Standaardapparaten
  eerst als eigen apparaat kopiëren.
- Bij het **downloaden van een project** gaan eigen apparaten mee in het bestand en worden ze bij het uploaden op een ander apparaat eerst geïnstalleerd.
- **⬆ Armatuurtype uploaden:** eigen armatuurtypen uit QLC+ (**.qxf**, bijv. gebouwd met de Fixture Editor van QLC+) of een ZIP met meerdere –
  sleep ze in het venster op het veld of kies **📂 Bestand kiezen** (opent de bestandsverkenner, ook op de Pi). Je kunt het bestand ook direct op de lijst
  slepen. Bestaat het type al (zelfde fabrikant en model), dan komen alleen **ontbrekende modi** erbij (modi met dezelfde kanalen worden
  overgeslagen; dezelfde naam met andere kanalen krijgt de toevoeging “(geüpload)”). Bij een standaardapparaat dat je niet kunt wijzigen,
  ontstaat een eigen apparaat “… (eigen modi)”.
- **⬇ Eigen exporteren** downloadt alle eigen typen als ZIP, **⬇ Exporteren** bij een afzonderlijk type een .qxf – voor QLC+ of een ander LightDeck.
- **Avolites (.d4)**-bestanden gaan in hetzelfde venster: LightDeck zet ze om (controleer daarna even kanalen en modi). Ontbreekt een armatuur
  helemaal: de [Open Fixture Library](https://open-fixture-library.org) heeft er bijna elke – kies daar ‘Download’ › ‘QLC+ (.qxf)’ en upload het bestand hier.

### Scènes

- Bovenaan een **voorbeeldbalk** met alle armaturen (in de volgorde van de groepen).
- **“＋ Armaturen / groepen …”** opent een lijst met vinkjes. Elke groep is een kaart met kleur, helderheid en ✕, haar armaturen klappen erin uit.
- **Kleurverloop** per groep: kleuren (＋ voor meer), regenboog, richting (links → rechts, boven → onder … of op DMX-adres) en helderheid
  (gelijk, helderder, donkerder …); op te slaan als **💾 Sjabloon**, “🌈 Verloop toepassen”.
- **👆 In de ruimte kiezen:** lampen in het ruimtebeeld aantikken in plaats van zoeken (plattegrond: kader trekken; overlappende lampen → kleine lijst),
  chips kiezen alle, geen, omkeren, zelfde lamptype of een groep. De balk onderaan geeft de gekozen lampen kleur, helderheid of een palet
  in deze scène (ontbrekende komen erbij). Er wordt niets verschoven; twee vingers zoomen, op de telefoon start de plattegrond.
  **🎚 Kanalen …** opent schuiven voor de kanalen van de gekozen lampen (dimmer, kleuren, wit/amber/UV, pan/tilt …), **＋ Groep** maakt van de
  selectie een nieuwe groep. Hetzelfde werkt onder „Licht van stap …” in een sequentie (waarden gaan in de stap) en in de ◐-snelkeuze
  (overschrijft de gekozen lampen live tot „Vrijgeven”). Op de pc en een liggende tablet staat het ruimtebeeld links, de lijst rechts.
  **🎛 Fader** (met inrichtrechten) zet in een lay-out een helderheidsfader voor precies de gekozen lampen – een klein venster vraagt lay-out en pagina
  (voorgekozen: de getoonde); desgewenst wordt eerst een groep aangemaakt, dan volgt de fader latere wijzigingen van de groep.
- **👁 Voorbeeld in het ruimtebeeld** toont de scène zonder de ruimte te wijzigen. **🙈 Blind:** wijzigingen alleen voormerken, later “Toepassen”.
- **⇄ Vergelijken** zet twee scènes naast elkaar en test de overgang.
- **Mappen:** “📁 ＋ Map” maakt een map aan (bijv. “Advent”), sorteer scènes door ze te **slepen** naar de mapkop
  (telefoon/tablet: even vasthouden, dan slepen), ✎ bij de kop hernoemt. In alle keuzevelden (cuelijststappen, layoutknoppen,
  “+ Knoppen”) staan de scènes dan onder hun map. Het zijn de mappen van QLC+ – ook te zien onder “Alle functies”.
- Werkt er nu iets anders op een armatuur, dan staat dat eronder (bijv. “⚠ Prioriteit: ◐ Altaar (kleur)”).

### Cuelijsten, sequenties, effecten, shows

- **Cuelijsten en sequenties:** stappen bewerken, herhalen (eenmalig, lus, heen en terug, willekeurig), testen – bediend wordt in het gedeelte “Cuelijst”.
- **Sequentie bouwen zonder heen en weer:** tik een stap aan – hij brandt direct (schakelaar “gekozen stap live tonen”). Daaronder “Licht van
  stap N”: kies groep of armaturen, dan kleur, helderheid, uit, shutter, Pan/Tilt – komt direct in de stap terecht. **🎬 Scène** neemt het
  licht van een of meer scènes over (ontbrekende armaturen neemt de sequentie na bevestiging op). **🪄 Stappen genereren:** looplicht, opbouwen,
  afbouwen, kleurwissel, regenboogloop, wisselflits – volgorde naar de groep of naar de positie in de ruimte. Het vinkje bij het nummer
  markeert stappen om infaden/aanhouden voor alle in te stellen. “Δ” toont hoeveel armaturen veranderen ten opzichte van de vorige stap; bovenaan staat
  de totale duur.
- **RGB-patronen**, **bewegingen** (moving heads), **collecties**. Eigen patronen van LightDeck: **regenboog** (lopend, alle tegelijk
  of stilstaand), **kleurgolf** (tussen twee kleuren), **komeet** (lichtpunt met staart), **fonkeling** (met „Stärke in Prozent” = sterkte: hoeveel kleur een vonk heeft – met de mengmodus „aftrekken” dus hoeveel hij wegneemt). Onder “Meer instellingen” de
  **richting** (links → rechts, rechts → links, boven/onder, midden → buiten …) – die volgt de volgorde van de groep; voor “op positie in de
  ruimte” zet je de groep op **zoals in de ruimte**.
- **🎨 Patroon schilderen** (in het RGB-patroon naast de patroonkeuze): schilder een eigen patroon frame voor frame op het raster van de groep – penseelkleuren,
  “Uit” om te gummen en de **patroonkleur** (die stel je daarna gewoon in het RGB-patroon in). Frames kopiëren, een kolom/rij
  verschuiven of met **“⧉ Loop →”** één keer laten doorlopen; overgang hard of zacht, ▶ voorbeeld. Na het opslaan staat het in de
  keuzelijst onder **“🎨 Geschilderd”**; **“✏️ Frames bewerken”** wijzigt of verwijdert het. Het draait in QLC+ als elk ander patroon.
  **🧩 Bouwpakket** in hetzelfde venster: kies beweging (loop, heen en weer, midden → buiten, vullen, wisselflits, fonkeling …), breedte, herhalen
  en staart, “Genereren” – de frames ontstaan in de penseelkleur en zijn daarna met de hand bij te schilderen.
- **Lijsten** (scènes, patronen, bewegingen …) hebben bovenaan een zoekveld en de sortering “Naam A–Z”, “Nieuwste eerst” of “Oudste eerst”.
- **Shows:** tijdlijn met scènes, cuelijsten, patronen en muziek op sporen – QLC+ speelt ze af (ook via layoutknoppen, planningen, toetsen).
  - **♪ Muziek:** zet een bestand uit Instellen › Audio & video op een eigen spoor, met **golfvorm** (in de browser berekend en onthouden).
    De lengte van de show volgt de muziek (rode lijn “Einde”).
  - **Afspeelkop:** tik op de liniaal of een leeg spoor. **▶** speelt vanaf daar, nogmaals = **⏸ Pauze**, **■** stopt en springt terug naar
    de start. **A**/**B** zetten het bereik, **⟲ Lus** herhaalt het (repetities; zonder A/B: gekozen items of tot de volgende marker).
    Tikken tijdens het afspelen springt daarheen – alle apparaten zien dezelfde positie.
  - **Markers** (naam, kleur): **＋ Marker** bij de afspeelkop, aantikken om te hernoemen/verwijderen, slepen om te verplaatsen.
  - **Raster:** BPM, maatsoort en start (eerste tel); **👆 Tikken** in de maat of **♪ Schatten uit muziek**. **Uitlijnen** op tel, maat,
    markers en randen van andere items (knoppen aan/uit).
  - **Bewerken:** balk slepen verplaatst (ook naar een ander spoor), de grepen aan de rand veranderen de lengte. Meerdere kiezen met
    Ctrl/Shift, een kader (muis) of lang drukken (touch); samen verplaatsen, kopiëren, verwijderen. Paneel: functie, start, duur,
    **in-/uitfaden** (leeg = tijden van de functie), kleur, vergrendeling. Sporen: naam, kleur, **M** dempen, **S** solo, volgorde.
    **↶ ↷** maakt wijzigingen aan de show ongedaan. Zoom: −/＋, Ctrl+muiswiel of twee vingers.
  - **Toetsen:** spatie ▶/⏸, pijlen verschuiven (Shift: maat), Del verwijdert, Ctrl+C/V/D kopiëren/plakken bij afspeelkop/dupliceren,
    Ctrl+Z/Y, M zet een marker. Wijzigen tijdens het afspelen: de show stopt even, slaat op en speelt verder op dezelfde plek.
  - **Toetsen & regelaars** (ook numpad, MIDI, OSC): „Show: afspelen” (show kiezen), „pauze/hervatten”, „stop”, „volgende/vorige marker”
    en „naar marker nr. … springen” – zonder gekozen show werken ze op de laatst gestarte show. Afspelen volgen: Bedienen › Verloop › Show.
- **Audio & video:** upload muziek of video’s (afgespeeld op het apparaat). **Licht op muziek:** met een microfoon op het apparaat starten bas, middentonen of
  volume scènes of regelen hun helderheid.
  - **🎛 Licht op muziek instellen …** (Audio & video, Licht op muziek, kaart 🔊 Geluid): assistent in vier stappen – geluidsingang kiezen en
    niveau controleren, sfeer (rustig, gemiddeld, party), groepen of **afzonderlijke lampen** en kleurenpalet, dan het **voorstel**: bas →
    helderheid („bas-puls“), volume → kleurwissel, middentonen → looplicht, hoge tonen → fonkelen, plus een Bedienen-pagina „Muziek“ met de tegel
    „Licht op muziek“ (aan/uit, niveau). Bovenaan het voorstel het aantal **banden** (1–16, zoals ingesteld of 4): wijzigen wijst de triggers opnieuw toe, Overnemen stelt het in voor Licht op muziek. Alles uit te vinken; namen, doelen en drempels aan te passen; **＋ Scène …** maakt een eigen scène en opent
    die in de scène-editor. **Overnemen** maakt alles in één keer aan, **↶ Ongedaan maken** draait het terug.
  - **🎬 Show maken uit muziek …** (Audio & video, 🎬 per bestand, show-editor „🎬 Uit muziek …“): het bestand wordt in de browser
    geanalyseerd – tempo (BPM) en beatraster, volumeverloop, delen (rustig, gemiddeld, luid, opbouw, drop, break) en pieken. Het **voorbeeld** toont
    golfvorm en delen: grenzen slepen, **✂ Splitsen**, **⤒** samenvoegen, soort, sfeer (nieuw of bestaande scène, **＋** voor een eigen scène) en
    effect per deel kiezen, **▶ Beluisteren** met afspeelkop. **Overnemen** maakt de show: spoor muziek, licht (overvloeien tussen de delen),
    effecten op de maat, accenten op sterke tellen, een marker per deel en het raster (BPM). Daarna zoals gewoonlijk in de show-editor bewerken.
    **↶ Laatste generatorrun terugdraaien** (Audio & video) verwijdert de laatste run met alles wat ervoor is aangemaakt.
  - **Tegel „Licht op muziek“** (Bedienen › ✎ › element toevoegen): zet de regels aan/uit en toont de niveaus; zonder geluidsingang op het
    apparaat vergrendeld met een hint.
- **Scripts:** reeksen zoals “scène aan, 10 s wachten, volgende scène” (programma’s starten is om veiligheidsredenen geblokkeerd).
- **Paletten:** opgeslagen kleuren, helderheden, posities – met één tik in scènes en snelle toegang. Bij **uitproberen** op
  een armatuur stelt de regelaar “Helderheid” daarvoor de dimmer in (anders bleef een kleur donker).
- **Planningen:** bijv. zondags 09:30 “Einlass” starten – draait op het apparaat, ook zonder geopende browser (de klok van de Pi moet kloppen).
- **Alle functies** met mappen. **☆ Startfunctie:** aantikken (★) – de functie start bij het laden van het project (bijv. basisverlichting).
  **🔍 Waar gebruikt?** toont waar de functie voorkomt: cuelijsten, collecties, shows, scripts, layouts (pagina/tegel), toetsen & regelaars,
  planningen, licht op muziek.
- **RGB-patroon › Zacht crossfaden:** vloeiende overgang tussen de stappen (bij regenboog en kleurgolf automatisch aan).
- **Tempo-element:** factor ¼ · ½ · 1× · ×2 · ×4 op het getikte tempo.
- **Scènes:** ⧉ bij een armatuur kopieert zijn waarden, 📋 plakt ze bij een ander armatuur of een hele groep (zelfde armatuursoort:
  kanaal voor kanaal, anders naar betekenis – rood op rood, Pan op Pan). **🪄 Uit programma’s …** maakt per programma, kleur of gobo van een kanaal
  een scène aan (desgewenst in een map en met een cuelijst).
- **RGB-patroon › Mengen:** normaal, optellen, aftrekken of masker – om meerdere patronen over elkaar te leggen.
- **Kanaalgroepen** (Instellen › Groepen, onderaan): benoemde kanalen, bijv. “alle Pan” – kies armaturen (alle of een groep) en kanaalsoort.
  Zet in de layout een **fader “Kanalen”** erop: bereik van/tot, omkeren, helemaal onderaan vrijgeven. Hij overschrijft de scènes (zoals groepskleuren).
  **⚙ per kanaal:** „volgt de fader“ (0–100 %) of „vast“ met waarde 0–255 – de vaste waarde geldt zodra de fader boven 0 staat; helemaal
  onderaan is alles vrijgegeven (lopende scènes gelden weer). Voorbeeld Eurolite LED Theatre COB 200 WW/CW: dimmer volgt, warmwit vast 255,
  koudwit vast 0 – zo brandt de lamp al bij 1 %. **＋ Dimmer + wit vol** maakt zo’n kanaalgroep van de gekozen armaturen.
- **Toetsen & regelaars:** daarnaast volgende/vorige pagina, volgende layout, tempo tikken en licht op muziek aan/uit via toets of MIDI.

### Groepen

“Indeling voor RGB-patronen” legt vast hoe de armaturen naast elkaar hangen: grote velden met naam, kop en adres, armaturen slepen om te wisselen,
met ＋/✕ bij de kolom- en rijnummers lege kolommen/rijen invoegen of verwijderen. Later aan de groep toegevoegde armaturen zonder plek staan
bovenaan onder **“Nog niet ingedeeld”** – sleep ze op het raster of kies “Alles indelen” (anders krijgen ze geen RGB-patroon).

**✨ Groepen & paletten voorstellen** (ook onder Paletten en in ‘Eerste stappen’): LightDeck stelt groepen per armatuurtype voor, ‘Alle RGB’,
‘Alle dimmers’, ‘Alle moving heads’ en – als de armaturen in de ruimte geplaatst zijn – Links/Rechts/Voor/Achter, plus paletten voor kleuren
(basiskleuren, wit, warm- en koudwit afhankelijk van de kanalen), helderheid 25/50/75/100 % en grove posities voor moving heads (midden, publiek,
podium, plafond – daarna aanpassen). Kleurenwielkleuren uit het armatuurbestand worden kleine scènes in de map ‘Kleurenwiel’. Alleen aangevinkte
worden aangemaakt; wat al bestaat (zelfde naam of inhoud) is grijs.

### DMX & ingangen, mengpaneel

- **DMX & ingangen:** waarheen het licht gaat; **USB-DMX-adapter** zoeken en type instellen (bijv. Enttec Pro of Open DMX); Art-Net/sACN via ⚙.
- **Meerdere uitgangen per universe** (zoals in QLC+): **＋ Uitgang** voegt bijv. USB-DMX naar de lampen **en** Art-Net naar een visualizer toe –
  alle uitgangen krijgen dezelfde waarden. Per uitgang ⚙ instellingen, ⏸ pauze, ⬛ blackout alleen voor deze uitgang en ✕ verwijderen (tot herstart, zoals in QLC+ 5).
- **🔊 Geluid** (onderaan DMX & ingangen): geluidsuitgang met buffer, geluidsingang met samplefrequentie, mono/stereo en niveaumeter.
- **Voor origineel QLC+:** Projecten › **⬇ Voor origineel QLC+ (ZIP)** met eigen apparaattypes, handleiding en begeleidend bestand `<project>.lightdeck.json`.
- **Toetsen & regelaars:** MIDI-controller of drukknop aanleren en koppelen aan scènes, cuelijst “Verder”, master of blackout – werkt ook zonder geopende browser.
- **⌨ Numpad alleen voor LightDeck** (Linux/Raspberry Pi, bovenaan in “Toetsen & regelaars”): kies een usb- of draadloos numpad – dan is het helemaal van
  LightDeck en typt **nergens meer in** (ook niet op het scherm van de Pi). De toetsen wijs je toe zoals bij een controller
  (＋ Toewijzing, toets indrukken) of via **voorinstellingen**: Enter = cuelijst verder, − = terug, 0 = alles uit, komma = blackout, 1–9 = scènes aan/uit.
  Eruit halen en weer insteken kan altijd; “– geen numpad –” geeft het weer vrij.
- **Mengpaneel:** alle DMX-adressen als regelaars, toont de uitvoer van QLC+ (welk armatuur reageert?), ingestelde waarden opslaan met “Als scène …”.
- **🆘 Noodlooks** (onder ‘Alles uit faadt uit in’): tot 4 scènes of cuelijsten met naam – zie ‘Alles uit en vrijgeven’.
- **📋 Ingangslogboek** (onderaan ‘Toetsen & regelaars’, openklappen): toont live alle binnenkomende signalen – MIDI, OSC, DMX-ingang, toetsen,
  numpad – met tijd, bron, kanaal, waarde en wat ze hebben geactiveerd (of ‘niet toegewezen’). Handig om te zien of een toets überhaupt aankomt.
  **⏸ Pauzeren** bevriest de lijst, **🗑 Leegmaken** maakt haar leeg. De server stuurt de signalen alleen zolang het logboek open is.

### Smart Home: Philips Hue

Hue-lampen laten zich als schijnwerpers aansturen – in scènes, liederen, cuelijsten, layouts en het ruimtebeeld. Bedoeld voor sferen en
rustige overgangen (woonkamer, parochiezaal, foyer), niet voor snelle looplichten of strobe: Hue-lampen reageren met een kleine
vertraging en hun kleuren zien er iets anders uit dan bij DMX-schijnwerpers.

**Eenmalig instellen** (Instellen › **Smart Home**, koppelen alleen als admin):
1. Maak in de **Hue-app** onder Instellingen › **Entertainmentruimtes** een ruimte aan met de lampen die LightDeck moet aansturen.
2. In LightDeck **🔍 Bridge in het netwerk zoeken** – of het IP-adres invullen (Hue-app: Instellingen › Bridges › ⓘ).
3. Druk op de **ronde knop boven op de bridge** en tik binnen 30 seconden op **Koppelen**. LightDeck onthoudt het certificaat van de
   bridge en praat daarna alleen nog met precies deze bridge.
4. Kies de **entertainmentruimte** (gaat vanzelf als er maar één is).
5. **Als lampen aanmaken** (modus „Kleur + wit”, „alleen wit” of „alleen helderheid”): per Hue-lamp een „Smart-Home-Lampe” met de naam
   uit de Hue-app – in een eigen universe „Smart Home” waarvan de uitgang al goed staat.
6. **✨ Alle kort laten knipperen** laat zien of alles aankomt.

**Lamptypen (modus „Automatisch”):** bij het aanmaken herkent LightDeck het type uit de gegevens van de bridge. Een **gradient-strip**
(Hue Gradient Lightstrip) wordt **één** apparaat met een kop per segment – elk segment krijgt een eigen kleur, in scènes, kleurkiezer en
patronen zoals een LED-bar. **E27-lampen** worden „White and Color Ambiance E27” of „White Ambiance E27”, onbekende lampen zoals voorheen
„Smart-Home-Lampe”. De typen staan onder Instellen › Apparaattypen › **Smart Home**.

**In de ruimteweergave** verlichten Smart Home-lampen alleen hun omgeving: lamp bijna rondom (300°) met ongeveer 4 m bereik, strip breed
naar één kant (120°) met 1,5 m, spot smal (40°) met 6 m, tafellamp 160° met 2,5 m. In **Ruimte** op de lamp tikken: **vorm**, **bereik**,
bij strips **lengte** en **draaiing** (⟳ 90°, toets R of in de plattegrond aan de blauwe greep ⟳ slepen). De richting (bijv. naar de muur
achter de tv) bepaalt zoals bij schijnwerpers het **doelpunt**.

**Wanneer horen de lampen bij LightDeck?** Alleen zolang een van deze lampen in LightDeck **aan** is. Dan loopt de Hue-stream en kan de
Hue-app de lampen niet aansturen. Is in LightDeck alles uit, dan geeft LightDeck de lampen na **10 seconden** vrij – Hue-app, schakelaars
en automatiseringen werken dan weer.

**⏹ Hue vrijgeven:** zolang de stream loopt, staat bovenaan een rode knop **⏹ Hue**. Tikken geeft de lampen direct vrij (vanaf
bediener). LightDeck neemt ze pas weer over als daarna alles uit was en er weer iets aangaat – of met **↻ Weer overnemen** op de pagina
Smart Home.

**Pagina sluiten:** de stream loopt op de server door, ook als de browser dicht is. Daarom vraagt de browser bij het sluiten om
bevestiging („Site verlaten?” – die tekst kan LightDeck niet wijzigen). Wie de lampen wil teruggeven, tikt eerst op **⏹ Hue**.

**Veiligheid:** de sleutels van de bridge staan alleen op het LightDeck-apparaat (bestand `lightdeck-smarthome.json` in de map `.qlcplus`,
alleen leesbaar voor de eigenaar). Ze staan niet in het project, niet in de export, niet in de back-up en komen nooit in de browser.
LightDeck praat alleen met bridges in het lokale netwerk.

**Ontkoppelen:** verwijdert alleen de kopie van de sleutel in LightDeck. Op de bridge blijft hij geldig – verwijder in de Hue-app
onder Instellingen › **Apps** de vermelding „lightdeck_console” als LightDeck de bridge niet meer mag gebruiken.

### WLED (ledstrips) via Art-Net of sACN

WLED (ESP32/ESP8266-ledsturing) begrijpt DMX via het netwerk direct – daarvoor is geen Smart Home-uitgang nodig:
1. Instellen › **DMX & ingangen**: kies voor een universe de uitgang **Art-Net** of **E1.31 (sACN)** (IP van het WLED-apparaat of broadcast).
2. Zet in WLED onder **Config › Sync Interfaces › Realtime** „Receive UDP realtime” aan, type **E1.31 (sACN)** of **Art-Net**, vul
   **Universe** en **DMX start address** in, **DMX mode** bijv. „Multi RGB” (3 kanalen per ledgroep) of „Single RGB” (hele strip één kleur).
3. Maak in LightDeck passende apparaten aan (bijv. „Generic RGB” per ledgroep) vanaf dat adres.

## Ruimte (vanaf technicus)

Ruimte, meubels en armatuurposities voor het ruimtebeeld.
- **Meerdere kiezen:** Ctrl+klik, schakelaar “☐ Meerdere” (telefoon/tablet) of trek in de plattegrond een kader op; waarden in het formulier gelden dan voor alle.
- **Eén as:** schakelaar “vrij · X · Hoogte · Diepte”. **Ordenen** (vanaf twee gekozen): samen, rij, gelijke X/hoogte/diepte, gecentreerd.
- **Meubels** kun je ook in de **3D-weergave** aantikken en verschuiven (tabblad “Meubilair & ruimte”, dan “3D”).
- Plattegrond zoomen met muiswiel of twee vingers, verschuiven met één vinger op een leeg vlak; “⤢ Passend maken” toont weer alles.
- **⌂ Als startkijkhoek** (3D): sla de nu ingestelde kijkhoek op – daarmee begint de 3D-weergave bij het openen of
  herladen, op alle apparaten. Onder “Kijkhoek …” springt “⌂ Startkijkhoek” altijd daarheen terug.

### Eigen 3D-modellen (altaar, orgel, preekstoel, truss, decor …)

Tabblad “Meubilair & ruimte” › **“＋ Eigen 3D-model …”** en kies een **Wavefront-bestand (.obj)** – of sleep het bestand naar de plattegrond.
Zulke bestanden exporteren bijv. Blender, SketchUp en veel modelwebsites.
- Het model staat daarna op de vloer (of het podium eronder), midden in de ruimte, **langste zijde 2 m**. Stel de juiste grootte in
  via **Schaal** of **Hoogte (m)**; **Rotatie (°)** is vrij, <kbd>R</kbd> draait 90°. Kleur, naam, verschuiven, dupliceren en
  verwijderen werken zoals bij het andere meubilair. Licht valt op de echte vorm van het model en wordt erdoor tegengehouden.
- **Ligt het model op zijn kant?** Veel exports hebben “Z omhoog”: vink vooraf “Z wijst omhoog” aan of druk daarna op
  “↻ Kantelen” (nog een keer = terug).
- Grenzen: bestand hoogstens **3 MB**, hoogstens **5000 driehoeken** – meer wordt bij het inlezen automatisch vereenvoudigd (grover);
  lukt dat niet, verklein het dan eerst in je 3D-programma (Blender: “Decimate”). Alleen de vorm (v/f) wordt gelezen, geen texturen
  of materiaalkleuren.
- Een model kun je meerdere keren plaatsen: knop met zijn naam onder “Eigen modellen”. Het wordt compact in het project opgeslagen
  (afgerond op millimeters); wordt het nergens meer gebruikt, dan valt het bij het opslaan weg.

## Spraak en dicteren

Overal waar LightDeck spraak begrijpt, kun je ook **typen** – en op de telefoon gewoon de **dicteerfunctie van het toetsenbord** (🎤 op het
toetsenbord) gebruiken: dan schrijft de telefoon het gezegde in het veld en verwerkt LightDeck het.

**De 🎙-microfoon van LightDeck** gebruikt de spraakherkenning van de browser:
- **Chrome/Edge** sturen de spraak daarvoor naar de dienst van Google resp. Microsoft – daarvoor is **internet** nodig. Zonder internet: dicteerfunctie van het toetsenbord of typen.
- De microfoon werkt alleen via **https** (zie [HTTPS.md](HTTPS.md)). De dicteerfunctie van het toetsenbord werkt altijd.
- Firefox heeft geen spraakherkenning – daar typen of dicteren.

> **Let op:** De spraakopdrachten blijven **Duits**. Je spreekt of typt ze dus in het Duits, zoals in de voorbeelden hieronder; alleen de uitleg is vertaald.

### Opdrachten tijdens het bedienen (🎙 bovenaan resp. opdrachtveld)

- “**Gottesdienst an**”, “Lobpreis Blau aus”, “Abendmahl-Licht aus” – scènes en cuelijsten
- “**Master 50 Prozent**”, “heller”, “dunkler”, “**Blackout**”, “Blackout aus”, “**alles aus**”
- “**Altar blau**”, “Pfeiler warmweiß 50 Prozent”, “**Orgel Scheinwerfer 80 Prozent**”, “Links aus”, “**Links freigeben**”, “alle rot” – groepen
- “Fader Altar auf 70” – fader uit een layout
- Meerdere tegelijk: “Gottesdienst an und Master 80”

Namen hoeven niet precies te kloppen: koppeltekens, aaneengesproken woorden (“Orgelscheinwerfer”) en kleine verhoorfouten gaan goed.
Passen meerdere scènes (“Lobpreis an”), dan vraagt LightDeck door.

### Armaturen aanmaken (Instellen › Apparaten › 🎙 Via spraak / tekst)

Elke aanzegging vult kaarten (“Lampe 1”, “Lampe 2” …); wat ontbreekt is geel gemarkeerd. Pas “fertig” (of de knop) maakt de armaturen aan.
- “**Neue Lampe** Typ Stairville Par 36, Name Kanzel, Adresse 40”
- “**3 neue Lampen** Typ Eurolite LED Par, Gruppe Altar” – drie gelijke armaturen achter elkaar, meteen in een groep
- “**Lampe 2** Adresse 50”, “Lampe 2 Name Taufbecken”, “Universe 2”, “8 Kanäle” (kiest de modus met 8 kanalen)
- “lösche Lampe 3”, “von vorne”, “**fertig**”

Zonder adres neemt LightDeck het volgende vrije.

**Apparaat zoeken:** zeg gewoon fabrikant of model, ook zonder “Typ” – bijv. “Lightmaxx”. Passen meerdere apparaten, dan toont de kaart
genummerde **suggesties**. Preciezer zeggen (“Lightmaxx Vega”) beperkt ze; past er nog maar één, dan is die gekozen. Anders aantikken of
“**Nummer 2**” / “den zweiten” zeggen. Onnauwkeurig verstaan (“Eurolight”) vindt toch het juiste.

## Dienst: planner, presentatie, blind voorbereiden, onderhoud

- **Planner** (Instellen › Dienst › Planner): plak een liedlijst (één regel per lied of programmapunt) of haal hem uit **ChurchTools**
  (vul adres en login-token eenmalig in als admin; de token blijft op het apparaat). Kies per lied een sfeer –
  onthouden koppelingen en scènes waarvan de naam in de titel staat, worden voorgesteld. **📷** per regel slaat het licht dat nu aan is op als nieuwe scène voor dit punt. “Cuelijst maken” maakt een cuelijst aan
  (notitie = liedtitel, “Verder” zoals gebruikelijk) en onthoudt de koppeling “Lied → sfeer”.
  - **Zo wordt herkend:** regels die beginnen met Predigt, Gebet, Lesung, Begrüßung, Abkündigung, Segen, Kollekte, Andacht, Abendmahl,
    Taufe, Anspiel, Pause, Moderation, Vorspiel of Nachspiel zijn programmapunten; al het andere is een lied. Zelf bepalen: „Song: …” of
    „Item: …” (of Duits „Lied:” / „Punkt:”) vooraan de regel. Een titel zoals in Instellen › Liederen (hoofdletters maken niet uit) neemt dat lied met delen.
    „Zo schrijf je de lijst” onder het tekstveld laat het zien met een voorbeeld.
  - De **sfeerkeuze** is gegroepeerd en alfabetisch: eerst 🎵 Liederen (per map), dan scènes, cuelijsten, patronen … telkens per map.
    Liederen krijgen een map in de liededitor (veld „Map”), bijv. voor thema’s zoals „Advent”.
- **Liederen** (Instellen › Dienst › Liederen): elk lied één keer instellen, de planner gebruikt het voor elke dienst.
  **Basis** = de basisstemming van het lied (scène kiezen, „📷 huidig licht overnemen” of „＋ nieuwe scène”). **Delen** (intro, couplet,
  refrein, bridge …) bouwen op de basis voort: „zoals basis” of wijzigingen – **energie** donkerder/helderder in stappen van 10 %,
  **kleur** voor een groep of voor lampen die je in het ruimtebeeld aantikt (🎯), **effecten** (RGB-matrix, beweging, looplicht) en de overvloeitijd.
  De tegel toont wat er verandert („−50 % · Podium blauw”), ↺ zet het deel terug op de basis, ▶ Afspelen speelt het af als **voorbeeld** – er loopt er altijd maar één: een nieuw deel beëindigt het vorige. De balk bovenaan („Voorbeeld loopt: lied › deel – ■ Voorbeeld stoppen”) blijft zichtbaar bij het scrollen en de tegel is gemarkeerd; wie Liederen of Instellen verlaat, beëindigt het voorbeeld. Loopt er een lied in de dienst, dan staat dat apart eronder („Loopt live: …”).
  **Afspelen bovenaan:** in de kop van het lied „▶ Basis afspelen” en „▶ Deel „Refrein” afspelen” (het gekozen deel) en ■ Stop – hetzelfde ene voorbeeld als ▶ Afspelen in het deel. Verander je tijdens het voorbeeld de basis (andere scène, kopie, waarden), dan wisselt het licht meteen netjes: de oude scène gaat uit, de nieuwe aan; een deel wordt met de nieuwe basis opnieuw berekend en meteen weer getoond.
  **Scène in het lied:** onder de basis staat haar kaart – per groep kleur (met wit/amber/UV in de kleurkiezer) en helderheid, „Uitzonderingen per lamp” uitklapbaar (kleur, helderheid, kanalen). Wijzigingen gaan direct in de basisscène, de delen volgen. Gebruiken meerdere liederen dezelfde basis („gebruikt door 3 liederen”), dan is de kaart vergrendeld en noemt ze de andere liederen: **„⧉ Kopie voor dit lied”** maakt met één tik een kopie „Lied – Basis” in de map van het lied, neemt haar als basis en geeft de kaart vrij (↶ Ongedaan maken neemt weer de oude basis en verwijdert de kopie); „Toch hier wijzigen” verandert de gedeelde scène.
  **„⤢ In scène-editor openen”** opent de grote scène-editor als lade boven het lied (tablet/pc rechts, telefoon van onderen); „✓ Klaar” sluit haar en je bent terug in het lied bij hetzelfde deel. Minder gebruikte dingen staan onder „Meer” (energie per groep, kanalen, effecten, notitie van het deel; notities & bezetting van het lied) – opengeklapt blijft het op dit apparaat open. Dupliceren, Exporteren, Opnieuw berekenen en Verwijderen staan in de „⋯” naast de titel.
  **Energie voor groep …** of **＋ Energie voor selectie** maakt alleen deze lampen helderder/donkerder („Podium −30 %”). **Kanalen**: lampen in de
  ruimteweergave kiezen en in de balk onder „🎚 Kanalen …” instellen (bijv. strobe of wit alleen voor deze lampen) – het kanaaltype wordt bewaard,
  zo past het ook na een nieuwe basis of op een ander apparaat.
  **Volgorde**: delen aantikken om ze toe te voegen (herhalingen toegestaan), verplaatsen door slepen (pc) of aantikken en ◀ ▶.
  **Onderdeel verwijderen** (bijv. pre-chorus, bridge, slot): „✕” rechtsboven op de tegel of „✕ Onderdeel verwijderen” in het onderdeel – na bevestiging verdwijnt het uit de volgorde, de onderdeelscène wordt verwijderd en het liedverloop opnieuw opgebouwd. Naam en soort van een onderdeel wijzig je in het onderdeel (velden „Naam” en „Soort”).
  Zo ontstaan in QLC+ echte scènes „Lied › Deel” (met effecten een collectie „Lied › Deel ✦”) en een verloop „Lied: titel”
  (één stap per deel, wacht op „Verder”). Verander je de basis, dan rekent LightDeck de delen opnieuw uit – hun eigen wijzigingen blijven.
  In de **planner** krijgt een lied met dezelfde titel automatisch zijn liedverloop. Elke liedregel zonder lied toont het veld **Liednaam** – vooraf ingevuld met de titel zonder nummer vooraan („1.”, „EG 123:”, „Nr. 4 –”), aanpasbaar. Bestaat er al een lied met die naam, dan staat er „🎵 bestaat al” en wordt het gebruikt. „**🎵＋ Alle nieuwe liederen aanmaken (n)**” maakt alle ontbrekende liederen in één keer aan (couplet + refrein, basis = gekozen scène) zonder de planner te verlaten en gebruikt ze als sfeer; „🎵＋ als lied aanmaken” doet dat voor één regel, „✎ bewerken” opent het lied. De titel van de regel (notitie in het verloop) blijft zoals hij is.
- **Keuzelijsten met functies** (Bedienen › Verloop, Instellen › Verlopen, stappeneditor, layoutelementen, planner, schema’s, toetsen & regelaars, presentatie, liederen …) zijn overal gegroepeerd en alfabetisch: „🎵 Liederen (› map)” apart van echte verlopen („Verlopen › map”), daarna scènes, sequenties, RGB-patronen, bewegingen, collecties, shows … telkens per map.
- **Liederen doorgeven** (Instellen › Dienst › Liederen): „⬇ Exporteren” in een lied (of „⬇ Alles exporteren” boven de lijst) downloadt een bestand
  `<titel>.ldcsong` – met basis, deelscènes, effecten, liedverloop, de gebruikte armaturen en groepen en eigen armatuurtypen. „⬆ Lied
  importeren …” op een ander apparaat of in een ander project toont eerst wat er gebeurt: per armatuur „bestaande armatuur gebruiken”
  (zelfde type; de identieke armatuur is voorgeselecteerd) of „＋ nieuw aanmaken” (met adres; is het bezet, dan het volgende vrije),
  ontbrekende armatuurtypen uit het bestand opnemen, en bij dezelfde titel „toevoegen als … (2)” of „bestaand lied vervangen”. Pas
  „Importeren” maakt alles aan. Armaturen en functies zijn in één stap ongedaan te maken via ☰ › Ongedaan maken; de vermelding in de
  liederenlijst blijft (verwijder dan het lied).
  Bestaan scènes of verlopen uit het bestand al precies zo (bijv. opnieuw importeren in hetzelfde project), dan staat er „bestaat al – wordt gebruikt”:
  ze worden hergebruikt in plaats van als „… (2)” gekopieerd. Deelscènes en liedverloop horen bij het lied – alleen hergebruikt bij „bestaand lied vervangen”.
- **Liedweergave** (Cuelijst › schakelaar „Lijst | Lied”, ook als layout-element „Lied” voor kiosk/Pi): het lopende lied groot met zijn delen
  als tegels in de volgorde (huidig deel licht, volgend gestippeld). Aantikken springt naar het deel, **Verder** gaat naar het volgende – aan het
  einde van het lied blijft het staan; „volgend lied ▶” wisselt bewust. „Springen” gaat naar het volgende deel van een soort (bijv. refrein).
  Loopt de dienst-cuelijst uit de planner, dan springt LightDeck daarin naar het lied; anders loopt het lied los. Alle apparaten tonen dezelfde stand.
  Onder Toetsen & regelaars (ook numpad) zijn er „Lied: verder/terug/volgend lied/vorig lied/stop” en „Lied: naar soort deel springen”.
- **Liederen in de cuelijst** (Cuelijst › Lijst): stappen die een lied zijn tonen 🎵, titel en delen („Couplet › Refrein …”). In het lopende lied zijn de delen aan te tikken (huidig helder, volgend gestreept) met ◀ en Verder ▶, en een smalle balk bovenaan („🎵 Titel · Refrein · volgende: Couplet”, ◀, Verder ▶) blijft zichtbaar bij het scrollen – Verder daar gaat naar het volgende deel, de grote Verder-knop naar het volgende punt van de dienst. Ook de stappeneditor, Instellen › Cuelijsten en Alle functies markeren liederen en liedfragmenten met 🎵.
- **Presentatie – licht volgt de dia** (Instellen › Dienst › Presentatie): schakel “Licht volgt de presentatie” in en kies het programma.
  Wisselt in het liedtekstprogramma het lied of het deel (couplet, refrein …), dan schakelt LightDeck het passende deel van het lied uit
  Instellen › Liederen (zoals tikken in de liedweergave, met dienstverloop en overgangstijd). “Verbinding testen” controleert adres en poort.
  - **OpenLP 3.x**: Instellingen › Afstandsbediening, netwerktoegang inschakelen. Poort 4316 (HTTP) en 4317 (WebSocket, meldt meteen;
    zonder vraagt LightDeck elke 0,7 s). Deel = verslabel (V1, C1, B1 …). Lezingen (bijbel) en eigen dia’s gelden als niet-lied.
  - **ProPresenter 7.9 of nieuwer**: Instellingen › Netwerk › “Netwerk inschakelen”, de daar getoonde poort invullen (er is geen vaste
    standaardpoort). Deel = groepsnaam van de dia (“Verse 1”, “Chorus”). Met stream (meteen), anders opvragen.
  - **SongBeamer 6.04 of nieuwer**: Extra’s › “Midi / OSC Setup”, OSC inschakelen, poort 10023. Deel = versmarkering (“Vers 1”, “Refrain”),
    lied = `.sng`-bestand; andere bestanden = niet-lied. LightDeck vernieuwt het abonnement (`/xremote`) elke 8 s en accepteert alleen antwoorden van de ingestelde computer.
  - **PowerPoint (Windows)**: PowerPoint heeft geen netwerktoegang – een klein hulpje (`lightdeck-powerpoint.ps1`, PowerShell, platte tekst,
    geen installatie) draait op de presentatie-pc. Download het in LightDeck (programma “PowerPoint”) en vergelijk de getoonde **SHA-256**-controlesom:
    `Get-FileHash lightdeck-powerpoint.ps1`. Starten in de map van het bestand:
    `powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url http://<LightDeck>:9999 -Key <sleutel>` (Windows PowerShell 5.1;
    “Bypass” geldt alleen voor deze aanroep, het beleid van de pc blijft). Opbouw: één **sectie** per lied (Start › Sectie), anders telt de
    bestandsnaam; deel = markering in de **notities** tussen vierkante haken, bijv. `[Refrein]`, `[Couplet 2]`; `[Lezing]`/`[Mededeling]` = niet-lied.
    Automatisch starten: snelkoppeling met deze opdracht in `shell:startup` zetten. Stoppen: Ctrl+C of het venster sluiten. In plaats van `-Key` werkt ook de omgevingsvariabele `LIGHTDECK_KEY` (dan staat de sleutel niet in de proceslijst). ‘Nieuwe sleutel maken’ (alleen beheerder) maakt de oude ongeldig. Programma, computer en poort wijzigt alleen een beheerder.
  - **PowerPoint: één bestand met alle liederen** (ook zonder titels, secties en notities – Instellen › Dienst › Presentatie ›
    **Dia’s toewijzen**): per bestand stuurt de helper één keer het aantal dia’s, de bestandsnaam, een controlesom van de teksten en de korte
    zichtbare tekst van elke dia (maximaal 300 tekens), daarna alleen nog het dianummer. LightDeck stelt voor welke dia’s bij welk lied horen:
    een **titeldia** die past bij een lied uit Instellen › Liederen begint dat lied; een **lege/zwarte dia** scheidt liederen; zonder beide geldt
    de **volgorde van de liederen in het dienstverloop** (bovenaan te kiezen; standaard de lopende of nieuwste volgorde met liederen), en de grenzen
    vallen waar de tekst niet meer bij het lied past (een terugkerend refrein houdt een lied bij elkaar). Delen: het herhaalde blok = **refrein**,
    de andere op volgorde **couplet 1, 2, 3**; een kort eerste/laatste blok = intro/slot. Twijfelgevallen zijn gemarkeerd met ⚠ **onzeker** –
    controleer ze. De lijst toont elke dia met het begin van de tekst, gekleurd per lied. **Tik** op een dia: „Nieuw lied vanaf hier”, lied kiezen,
    „Deel vanaf hier”, soort (lied, geen lied, lezing, mededeling). **Sleep ⇕** of gebruik ▲/▼ om een liedgrens te verschuiven. „Opnieuw voorstellen”
    rekent opnieuw (bijv. na het kiezen van een andere volgorde), „Voorstel overnemen” slaat op. Opgeslagen **per bestand**; komt hetzelfde bestand
    terug, dan geldt de toewijzing meteen. Een ander bestand met dezelfde liederen (andere volgorde) herkent LightDeck aan de liedteksten van al
    toegewezen bestanden. Bij het volgen schakelt de dia dan lied en deel zoals hierboven (hand gaat voor; geen lied, onbekend → licht blijft).
    **Eenvoudige modus** (Volgen: „eenvoudig: nieuw lied … = volgende stap van de volgorde”): een lege dia of titeldia zet de gekozen volgorde
    één stap verder (één keer per grens, alleen vooruit), anders blijft het licht.
  - **Andere programma’s en scripts**: `POST /api/v2/present` met header `X-LightDeck-Key: <sleutel>` en JSON
    `{"song": "…", "part": "Refrein", "index": 3, "type": "song|reading|other|blank"}`. **Verouderd:** `GET /api/v2/present?key=…&song=…&slide=…`
    (de sleutel komt in geschiedenis en logboeken) – werkt nog, stap a.u.b. over op POST. OSC en MIDI gaan via DMX & ingangen › Toetsen & regelaars.
  - **Volgen**: “de liedonderdelen” (standaard) of “het verloop: elke nieuwe dia = verloop verder” (eerder gedrag).
    **Onbekend lied**: het licht blijft, melding “Onbekend lied – toewijzen?” (Bedienen › Verloop en Instellen); één tik bewaart de toewijzing
    in het project (ook: met de hand een lied kiezen terwijl een onbekend lied wordt getoond). Titels worden vergeleken zonder verschil in umlauts, leestekens en kleine tikfouten.
    **Niet-lied** (lezing, mededeling, preek): een eigen sfeer, voor lezingen desgewenst een tweede; lege/zwarte dia: licht blijft.
    Onder “Toewijzingen” staan geleerde liederen en eigen deelmarkeringen (bijv. “Tag” = slot) om te wijzigen en te verwijderen.
  - **Hand heeft voorrang**: wie zelf een deel of lied aantikt, pauzeert het volgen **tot het volgende lied** (standaard; anders zou de volgende
    dia de beslissing meteen overschrijven) – of, instelbaar, het volgt meteen verder. In **Bedienen › Verloop** toont een balk
    “🔗 volgt OpenLP – lied · deel” met **⏸ Volgen uit** (snel uit, vanaf bediener) of **▶ verder volgen**.
  - Lied → sfeer (voor liederen die niet in Instellen › Liederen staan) en regels zoals “dia bevat ‘Segen’ → scène starten” blijven gelden.
    Draait in het apparaat, ook zonder geopende browser. **Veiligheid**: LightDeck verbindt alleen met de ingestelde computer in het lokale netwerk, volgt geen
    doorverwijzingen, beperkt tijd en grootte; gegevens van de presentatie kiezen alleen bestaande liederen en delen. OpenLP, ProPresenter en SongBeamer
    hebben zelf geen aanmelding – alleen in het eigen, beveiligde netwerk gebruiken.
- **Blind** (Instellen › Scènes, schakelaar “🙈 Blind”): wijzigingen worden alleen voorgemerkt, in de ruimte blijft alles zoals het is –
  bijv. tijdens de preek. “Toepassen” (of “Alles overnemen” voor meerdere scènes) stuurt ze naar QLC+, “Verwerpen” gooit ze weg.
- **Onderhoud**: Instellen › Apparaten › “Onderhoud – branduren” telt per armatuur hoe lang het heeft gebrand (resetten na vervanging,
  melding vanaf een aantal uren). ⚠ in de kopregel meldt wanneer een Universe met armaturen geen uitgang heeft of de DMX-adapter ontbreekt
  (bijv. losgekoppeld). DMX meldt niets terug – of een afzonderlijk armatuur “antwoordt”, is alleen te controleren met RDM-geschikte armaturen en adapters.

## Opslaan en startproject

☰ → **Projecten …** → naam invoeren → **Opslaan als**. Daarna volstaat ☰ → **Project opslaan**. De vorige versie blijft telkens als
versie bewaard (tot 20). Met **als startproject** wordt het project bij het opstarten automatisch geladen.

**Afdrukken:** ☰ › “🖨 Afdrukken / pdf …” opent een venster met voorbeeld. Kies bovenaan wat je afdrukt:
- **Cuelijst** – één cuelijst stap voor stap (vooraf gekozen: die onder Bedienen › Cuelijst): nummer, titel, stapnotitie, functie en
  functienotitie. Is een stap een lied, dan volgen de basisscène met kleuren per groep (“Links: warm wit 67 %”), de delen in volgorde met
  hun wijzigingen (“Refrein – +20 % · Links geel”) en overvloeitijd, de lied- en deelnotities en de bezetting.
- **Lied(eren)** – één lied of alle liederen uit de bibliotheek, deel voor deel.
- **Projectoverzicht** – patchlijst, groepen, cuelijsten, scènes, paletten (elk uit te zetten).

Daaronder wat erop komt: notities, bezetting, basisscène, liedonderdelen, tijden (infaden/vasthouden), kleurvlakken of **zwart-wit-vriendelijk**
(alleen kleurnamen), **ruimte voor eigen notities** per stap (geen/weinig/gemiddeld/veel, als lijnen of lege kader; liggend rechts naast de stap),
eventueel een hele pagina notities aan het eind, elk lied op een nieuwe pagina, staand of liggend, grote letters en extra tekst in de kopregel
(bijv. “Kerkdienst 24-12, 16 uur”). Het apparaat onthoudt de instellingen. “🖨 Afdrukken / Als PDF opslaan” opent het document en het afdrukvenster
van de browser – daar kun je ook “Opslaan als pdf” kiezen. Instellen › Apparaten › “🖨 Afdrukken / pdf” begint met het projectoverzicht.

**Back-up:** ☰ › Projecten › “⬇ Back-up van het apparaat” downloadt alle projecten, het startproject, eigen apparaatdefinities en instellingen in één bestand. Op een nieuwe Pi terugzetten met “⬆ Back-up terugzetten”. Wachtwoorden en PIN’s zitten er niet in – stel die daarna opnieuw in.

**Automatische back-up (admin):** ☰ › Projecten › “Automatische back-up” maakt dagelijks (of elke 12/6/1 uur) een back-up in het apparaat – alleen als er iets is gewijzigd; de laatste 10 blijven. Daar ook “Nu back-uppen” en een oudere back-up terughalen.

**Automatisch opslaan:** standaard **„bij elke wijziging”**: enkele seconden na de laatste wijziging (bij voortdurende wijzigingen uiterlijk na 30 s) wordt een project met naam opgeslagen. Bovenaan staat dan **„✓ opgeslagen”**, tijdens het opslaan **„⟳ opslaan …”** (de statusstip pulseert blauw), bij open wijzigingen **„● niet opgeslagen – opslaan”**. Elke automatische stand blijft onder ☰ › Projecten › Versies als versie met het kenmerk **„Autosave”**; handmatig opslaan (💾 Opslaan of „niet opgeslagen – opslaan”) maakt een eigen stand **„handmatig”**. Beide kun je openen – zo kom je altijd terug naar je laatste eigen stand. De laatste 20 autosave- en de laatste 20 handmatige standen blijven bewaard. Een project zonder naam wordt niet automatisch opgeslagen; dan verschijnt één keer de melding „Naam geven …”. Wijzigen (admin) onder ⚙ Instellingen › Project: „bij elke wijziging”, „elke N minuten” of „uit”. Is het het startproject, dan start de Pi na een stroomstoring met de laatst opgeslagen stand.

## ⚙ Instellingen

☰ › **⚙ Instellingen …** bundelt alles wat je zelden wijzigt in tabbladen (op de telefoon schermvullend). Direct openen kan ook via het adres, bijv. `…/app/#einstellungen/zugang`.

- **📱 Dit apparaat** (alleen deze browser): taal, 📝 notities tonen, kwaliteit ruimtebeeld (automatisch, hoog, zuinig – zuinig spaart de accu en oudere tablets), ping naast de statusstip, scherm aan houden (als de browser dat kan, meestal alleen via https), lettergrootte (normaal/groot), trillen bij tikken (Android), 🔔 waarschuwingen als melding.
- **📁 Project** (vanaf technicus): automatisch opslaan, startfunctie, uitfadetijd „Alles uit”, wit/amber meemengen en de noodlooks. De laatste drie staan ook onder Instellen › DMX & ingangen – het zijn dezelfde instellingen.
- **📶 Verbinding & apparaten:** QR-code en link voor tablets, kiosklink, lijst van verbonden apparaten (vanaf technicus; rol, wie, sinds wanneer – het IP-adres ziet alleen de admin), toestand van deze verbinding en „Opnieuw verbinden”; onder „Pro” de tijden van de verbindingscontrole.
- **🔐 Toegang:** wie aangemeld is (eigen wachtwoord wijzigen, afmelden) en het overzicht **„Wie mag wat?”** – zie hieronder.
- **🛠 Systeem:** update, back-ups, logboek, opnieuw starten, klassieke QLC+-interface.

## Rollen, PIN’s en gasttoegang

**Toegang in de instellingen (admin):** ⚙ Instellingen › Toegang toont bovenaan een tabel **„Wie mag wat?”**: gast (kijken), operator (bedienen), technicus (ook instellen), admin (alles) – per rol of er een pincode of een account met wachtwoord is. Daaronder: „**Zonder aanmelding toegestaan**” als schakelaar (en wat zonder aanmelding mag), pincodes instellen/wijzigen/verwijderen, accounts met wachtwoord, **aangemelde apparaten** (rol, sinds wanneer; „Afmelden” beëindigt de aanmelding van dat apparaat meteen), de AI-assistent en het admin-logboek.

- **Gast** (zonder aanmelden): alleen kijken. Kan worden uitgeschakeld.
- **Operator**: bedienen (tegels, cuelijst, master, blackout).
- **Technicus**: daarnaast instellen, opslaan.
- **Admin**: daarnaast DMX & ingangen, projecten openen/vervangen, gebruikers en PIN’s.

Voor elke dag is er een **PIN per rol** (bijv. voor de tablet bij het altaar): als admin **⚙ Instellingen › Toegang**. Daar kun je ook
de gasttoegang uitschakelen. Je eigen wachtwoord wijzig je onder ☰ → **Eigen wachtwoord wijzigen …** (doe dat meteen na de eerste aanmelding).

**Logboek en herstart (admin):** ⚙ Instellingen › Systeem › “Logboek” toont wie wanneer wat heeft gewijzigd, plus aanmeldingen en mislukte pogingen. Draait LightDeck Console als service of in een Docker-container, dan kun je het daar ook herstarten; de browsers verbinden daarna vanzelf weer.

**Zonder wachtwoord:** ⚙ Instellingen › “Toegang” › “Zonder aanmelden mag je …”: alleen kijken (standaard), bedienen, bedienen en instellen, of alles. Bij “alles” heeft niemand een wachtwoord nodig – dan kan echter iedereen in het wifi alles wijzigen; gebruik dit alleen in een beveiligd netwerk.

**Waarschuwingen:** Herstart LightDeck (bijv. na een update) of verliest een Universe met armaturen zijn uitgang (USB-DMX-adapter losgetrokken), dan verschijnt bovenaan een melding en trilt de telefoon. ⚙ Instellingen › Dit apparaat › “🔔 Waarschuwingen als melding” toont ze ook als systeemmelding zolang de app open is (alleen via https).

## AI-assistent (MCP)

Een AI-programma zoals **Claude Code** kan je project lezen en je adviseren bij het voorbereiden: welke groepen en paletten er
zijn, wat een scène toont (kleuren en helderheid per groep), hoe een lied is opgebouwd, wat er nu brandt. Het volgt de regels van
LightDeck (groepen in plaats van losse lampen, bestaande dingen hergebruiken, liederen = basis + wijzigingen). Met de rol
**“voorbereiden”** maakt hij op verzoek ook zelf dingen aan (zie hieronder).

**Instellen (Admin):** **⚙ Instellingen › Toegang** › onderdeel **🤖 AI-assistent (MCP)**:
1. Zet **AI-toegang toestaan** aan (standaard uit – dan bestaat de interface helemaal niet).
2. **🔑 Sleutel maken**. De sleutel wordt **maar één keer** getoond – meteen kopiëren. Later kun je alleen een nieuwe maken.
3. Kopieer de kant-en-klare **opdracht voor Claude Code** en voer die uit in de terminal van de computer waarop Claude Code draait:
   `claude mcp add --transport http lightdeck http://<apparaat>:9999/mcp --header "Authorization: Bearer <sleutel>"`.
   Staat er `127.0.0.1` of `localhost` in de opdracht, gebruik dan voor een andere computer een van de adressen die eronder staan.
4. Vraag Claude Code bijv.: „Bekijk mijn lichtproject en stel een rustige sfeer voor bij het lied ‚Grote God, wij loven U‘ voor.”

**Veiligheid:** alleen in je eigen netwerk gebruiken (bijv. thuis). Behandel de sleutel als een wachtwoord, deel hem niet en plak
hem niet in projecten of chats – hij wordt nooit met het project opgeslagen of geëxporteerd. **Sleutel intrekken** sluit alle
verbonden programma’s meteen uit; uitzetten verbergt de interface. Elke toegang staat in ⚙ Instellingen › Systeem › „Logboek”. Te veel
verkeerde sleutels blokkeren het adres een minuut. De rol „voorbereiden” laat de AI dingen aanmaken (zie hieronder) – nooit toegang, netwerk, updates, projecten openen of lampen patchen.

**Laten voorbereiden (rol “voorbereiden”):** De AI maakt scènes (waarden per groep), liederen (basis + delen, precies zoals
Inrichten › Liederen), RGB-patronen en bewegingen, draaiboeken, dienstplannen (zoals de planner), groepen en paletten aan. Dat geldt
meteen – zo beveiligd:
- Vóór de **eerste wijziging** van een AI-sessie maakt LightDeck een back-up van het project (“🤖 vóór AI-wijziging”).
- Alles wat is aangemaakt draagt een **🤖** (in lijsten en keuzevelden). **“✓ overnemen”** in de scène- of liededitor verwijdert het;
  het verdwijnt ook als een mens de scène wijzigt.
- Bij elke AI-wijziging verschijnt bovenaan een melding. ⚙ Instellingen › Toegang › **Wijzigingen door de AI** toont elke wijziging
  (nieuwste eerst) met **↺ terugdraaien**; **⟲ Sessie terugdraaien** laadt het project uit de back-up (na bevestiging – ook latere
  wijzigingen van mensen gaan verloren). Terugdraaien verwijdert nooit wat een mens heeft overgenomen of gewijzigd.
- **Bestaand werk blijft beschermd:** de AI wijzigt, hernoemt, verplaatst of verwijdert alleen wat een AI heeft aangemaakt (🤖).
  Bij jouw scènes en liederen maakt hij een kopie “… (KI)” en wijzigt die. De schakelaar **“AI mag ook bestaande (door mensen
  gemaakte) scènes en liederen wijzigen”** (standaard uit) staat het direct toe – maximaal 20 dingen per sessie. Bestaande dingen
  verwijdert hij nooit. Een “bevestiging” door de AI zelf telt niet.
- **↺ ongedaan maken** zet niets terug wat daarna (door jou of een latere AI-wijziging) is gewijzigd – in het logboek staat dan
  “Daarna gewijzigd – niet teruggezet”. Is de back-up van een sessie intussen verwijderd, dan kan alleen nog per wijziging worden teruggedraaid.

**Bekijken:** de AI kan het licht bekijken zonder iets aan te zetten: een **afbeelding van de ruimte van bovenaf** (tekent LightDeck
zelf, voor de huidige uitvoer of een scène of liedonderdeel), een **beschrijving in woorden** (voor/achter, links/rechts, per groep) en –
als LightDeck in een browser open is – een **3D-afbeelding** zoals in de weergave Ruimte (het apparaat tekent die onzichtbaar, de weergave
verandert niet; een pc antwoordt vóór telefoon en tablet). Met de schakelaar **“AI mag licht aanzetten om te bekijken”** (standaard uit)
mag hij een scène kort op de **echte lampen** tonen: bovenaan verschijnt op alle apparaten “🤖 AI toont nu: …” met **■ Stop**; na hooguit
5 minuten gaat het vanzelf uit, en nooit terwijl een dienstverloop of lied loopt.

## In 5 minuten licht: assistent en sfeerpakketten

### 🪄 Inrichtingsassistent „In 5 minuten licht”

Voor nieuwe projecten: **☰ › Projecten › 🪄 Nieuw project met assistent …**, **☰ › Eerste stappen** of de knop bij een leeg project
(Bedienen, Inrichten › Apparaten). Zes stappen, bovenaan zie je waar je bent; **◀ Terug** kan altijd.

1. **Ruimte:** kies een ruimte die op de jouwe lijkt (snelkeuze of **Ruimte kiezen …** met schuifregelaars voor de maten) – of zonder ruimte.
2. **Lampen:** zoek op fabrikant of model (tabblad **DMX** of **🏠 Smart Home**), aantal, modus en **Waar hangen ze?** (voor, achter/boven
   het podium, aan de wanden, op de vloer). **📷 Foto van het typeplaatje** toont de foto naast de zoekfunctie om fabrikant en model over te
   nemen – de foto blijft op het apparaat. **🤷 Weet ik niet** biedt RGB-PAR, RGBW-PAR, dimmer en moving head met een tip welke modus je op
   de lamp instelt.
3. **Aansluiting:** USB-DMX-adapter (een ingestoken adapter is al gekozen), Art-Net, sACN, Smart Home (**Hue koppelen …** springt naar de
   Smart Home-pagina, **🪄 Terug naar de assistent** rechtsonder brengt je terug) of „Later instellen”.
4. **Adressen:** doorlopend en zonder overlap, als lijst met het adres dat je op elke lamp instelt (**🖨 afdrukken**).
5. **Groepen & sferen:** groepen naar lamptype en plaats, plus een sfeerpakket (zie hieronder) met voorbeeld. Voor de bediening is er de
   lay-out „Automatisch”. **✓ Overnemen** maakt alles aan – daarvoor verandert er niets. Is het project niet leeg, dan wordt het na
   bevestiging vervangen (alleen beheerders).
6. **Test:** **💡** laat een lamp knipperen – brandt de juiste, **✓**, anders **✗** (controleer dan adres en modus op de lamp).
   **🔎 Alle na elkaar laten knipperen** en **✓ Klaar voor het evenement?** controleren de rest. Daarna is het project **nog niet
   opgeslagen**: met een naam **💾 Opslaan** – of **↶ Weggooien**, dan is het project weer leeg.

### ✨ Sfeerpakketten per gelegenheid

**Inrichten › Scènes › ✨ Sfeerpakket …** (ook op lege pagina’s en in de assistent). Kies de gelegenheid – **kerkdienst, concert, theater,
lezing, feest, bruiloft** – en een kleurenpalet. Eén tik maakt voor de **bestaande** lampen en groepen:

- **Scènes** (bijv. basislicht, preek, gebed, lofprijzing, zegen) passend bij de plaats van de lamp: **frontlicht** (voor het podium,
  warmwit voor gezichten), **tegenlicht** (boven/op het podium, in kleur), **wand** (wallwashers aan de zijwanden). Lampen zonder
  kleurmenging (dimmer, halogeen, kleurtemperatuur) krijgen wit of blijven bij kleur donker, UV alleen bij „Blacklight”, moving heads
  richten op het midden van het podium.
- een **afloop** met notities (bijv. van „Voorspel / intocht” tot „Naspel / uittocht”, wacht op „Verder”), bij concert en feest een
  **kleurwissel** in een lus, bij theater een **onweer**.
- **Effecten:** sequenties (looplicht, golf, regenboog), een RGB-patroon op een groep met kleurlampen en bewegingen voor moving heads.

Vooraf zie je alles met naam en kleurvlak en kun je onderdelen uitvinken. **↶ Ongedaan maken** (direct of later via „Laatst aangemaakt …
↶ Terugdraaien”) verwijdert precies de aangemaakte onderdelen.

## Vóór het evenement: gereedheidscheck, lamp zoeken, begrippen

### ✓ Klaar voor het evenement? (gezondheidscheck)

Eén knop controleert alles wat vóór een dienst of concert mis kan gaan: **🧰 Gereedschap › ✓ Klaar voor het evenement?**,
**☰ › Help** of helemaal bovenaan **Instellen › ⌂ Overzicht** (daar staat ook wanneer het laatst is gecontroleerd).

- **Gecontroleerd:** verbinding met de console (reactietijd, onderbrekingen), of elke gebruikte universe een uitgang heeft en die niet
  gepauzeerd of verduisterd is, of er een echte DMX-adapter of netwerkuitgang is, blackout en master, adressen (overlappingen, kanalen
  boven 512), lampen zonder apparaattype, of het project een naam heeft en opgeslagen is, automatisch opslaan, leeftijd van de laatste
  back-up (beheerder), Smart Home en HTTPS-certificaat (indien ingericht), audio-ingang (als „licht op muziek” aan staat), accu en
  „Scherm aan houden” van dit apparaat, en of de klokken van console en apparaat overeenkomen.
- **Resultaat:** „Alles klaar ✓” of een lijst per **fout**, **waarschuwing** en **melding** met korte uitleg. **Oplossen ↗** springt
  direct naar de juiste plek (bijv. Instellen › DMX & ingangen of de lamp in de apparatenlijst) – dat mogen technici en beheerders;
  anderen zien het resultaat en geven het door. Onder „✓ … controles in orde” staat wat klopt.
- **💡 Lichttest:** alle lampen knipperen kort na elkaar, de naam staat groot onderaan – zo zie je of ze allemaal branden.
- Vrije schijfruimte op de console zit (nog) niet in de check.

### 🔎 Lamp zoeken

**Instellen › Apparaten › 🔎 Lamp zoeken** of **Ruimte › 🔎 Lamp zoeken …** – twee manieren:

- **Welke lamp is het?** Alle lampen knipperen na elkaar, de naam staat groot onderaan. Knippert de gezochte lamp aan het plafond, tik
  dan op **✓ Deze!** – ze wordt gemarkeerd in de apparatenlijst (of gekozen in de ruimte). ◀ ▶ bladeren, ⏸ pauzeert.
- **Waar hangt ze?** Eén lamp knippert; tik op de **plattegrond** de plek aan waar ze hangt. De plek wordt opgeslagen en de volgende
  knippert. **Overslaan**, **◀** terug en **↶ Ongedaan maken** kan altijd; met twee vingers verschuif en zoom je de plattegrond. Zo
  ontstaat de ruimte vanzelf. Met „alleen lampen zonder plek in de ruimte” komen alleen de nog niet geplaatste aan bod.
- Lampen in de voorraad knipperen niet mee. De hoogte blijft zoals ze is – die stel je daarna in de ruimte in.

### 📖 Begrippen en uitleg

Vaktermen zoals **universe**, **DMX-adres**, **modus**, **kanaal**, **apparaattype**, **scène**, **cuelijst (chaser)**, **sequentie**,
**collectie**, **RGB-patroon**, **beweging (EFX)**, **show**, **overschrijving**, **blackout**, **prioriteit (HTP/LTP)**, **crossfade**,
**palet**, **groep**, **kanaalgroep**, **layout**, **Art-Net**, **sACN** en **terugkoppeling** worden in eenvoudige woorden uitgelegd:

- **Help › 📖 Begrippen** toont de hele lijst (met zoeken); ook de zoekfunctie **Ctrl+K** vindt begrippen.
- Kleine **ⓘ** staan naast de begrippen in kolomkoppen en titels (bijv. Instellen › Apparaten: universe, adres, kanalen) en in de regel
  bovenaan naast de instelpagina (Scènes → „scène” …). Tikken toont de uitleg, „📖 Alle begrippen” opent de lijst.
- **⚙ Instellingen › Dit apparaat › Uitleg tonen** zet de ⓘ uit en aan. Standaard staat het **aan** – LightDeck is gemaakt voor mensen
  zonder lichtkennis; wie de woorden kent, zet het één keer uit. In kioskmodus zijn er geen ⓘ.

## Als het erop aankomt: bedienermodus, repetitie, spiekbriefje, sprekersafstandsbediening

### 🙋 Bedienermodus „alleen het nodige”

Voor vrijwilligers die alleen moeten bedienen: **⚙ Instellingen › Project › 🙋 Bedienermodus** (vanaf technicus). Zet **Bedienermodus
aan** en vink hieronder aan wat moet verschijnen – sferen (scènes), cuelijsten en effecten.

- Wie met de **bediener-pincode** of een bedieneraccount is aangemeld (of zonder aanmelding mag „bedienen”), ziet dan alleen nog **grote
  tegels** van de vrijgaven, per vrijgegeven cuelijst **Nu / Hierna** met **◀ Terug** en **Verder ▶**, onderaan **Blackout**,
  **■ Alles uit** (ingedrukt houden) en **🆘 Noodgeval**, bovenaan de verbinding en het resultaat van **✓ Klaar?**. Instellen kan daar niet.
- Ook de console zelf staat bedieners dan alleen de vrijgaven toe (plus Blackout, Alles uit, noodsferen) – verder niets, ook niet via
  andere programma’s. De klassieke QLC+-interface is dan voor bedieners geblokkeerd.
- Een apparaat kan vast op deze weergave worden gezet: **⚙ › Dit apparaat › 🙋 Bedienermodus op dit apparaat** (bijv. de tablet bij
  het altaar). **✕ Bedienermodus verlaten** kan alleen met technicus- of beheerdersrechten.

### 🎭 Repetitie en 🗒 spiekbriefje

- **Cuelijst › 🎭 Repetitie:** de cuelijst vooraf blind doorlopen. **Start ▶ / Verder ▶ / ◀ / ■** schakelen alleen op dit apparaat, het
  licht in de zaal verandert **niet**. De zaalweergave en het kleine voorbeeld onder „Nu” tonen hoe de stap eruitziet, notities staan
  groot, bovenaan staat „Blind – Repetitie: stap …”. Nogmaals **🎭 Repetitie** (of een ander onderdeel) beëindigt de repetitie.
- **Cuelijst › 🗒 Spiekbriefje** (of **☰ › 🖨 Afdrukken › 🗒 Spiekbriefje**): „wanneer wat indrukken” om af te drukken – per stap
  nummer, aanwijzing (notitie, lied met onderdelen), wat in te drukken (**Start ▶**, **Verder ▶** of „loopt vanzelf”) en de tijden.
  Staand of liggend, **grote letters** voor weinig licht bij de console.

### 📣 Sprekersafstandsbediening

Een eigen link met pincode voor spreker, voorganger of presentator: alleen **Verder** en **Terug** in **één** cuelijst. Instellen (vanaf
technicus): **Cuelijst › ⋯ › 📣 Sprekersafstandsbediening** of **⚙ › Verbinding & apparaten**. Kies naam, cuelijst, pincode (leeg =
willekeurig, 4 cijfers; eigen 4–6 cijfers) en **Geldig** (bijv. 12 uur), dan **＋ Aanmaken**.

- Daarna staan **QR-code, link en pincode** er – **alleen nu**. Scan met de telefoon (zelfde wifi als de console), voer de pincode in.
  De pagina toont groot **Nu** en **Hierna** met notities, **◀ Terug** en **Verder ▶** en of de verbinding er is. Het scherm blijft aan
  (uitschakelbaar), presentatieklikkers (Page ↑/↓) werken ook. Werkt via HTTP en HTTPS.
- De link kan **niets anders** – geen andere cuelijsten, geen scènes, niets instellen. Foute pincodes worden afgeremd (na 5 pogingen
  binnen een minuut geblokkeerd, na 100 foute pincodes helemaal – dan **⟳ Opnieuw maken**), alles staat in het beheerderslogboek.
- **⟳ Opnieuw maken** geeft een nieuwe link en pincode – de oude link en verbonden telefoons werken meteen niet meer.
  **Verwijderen** beëindigt de afstandsbediening. Na de geldigheidsduur werkt de link niet meer.

## Doorgeven en terugzien: sjablonen, geschiedenis, eerdere stand

### 📤 Project als sjabloon doorgeven

**📁 Projecten › 📤 Exporteren als sjabloon** (vanaf technicus): titel, beschrijving en – als je wilt – gemeente of auteur invullen.
Het ruimtebeeld gaat mee als voorbeeld (uit te zetten).

- **⬇ Sjabloon downloaden** slaat een bestand **.ldctemplate** op. Het bevat scènes, cuelijsten, effecten, paletten, groepen,
  liederen, lay-outs, plannen, de ruimte en de gebruikte apparaattypes (eigen types inclusief definitie).
- **Niet** inbegrepen is alles wat alleen bij deze lichttafel hoort: uitgangen en aansluitingen, Smart Home, sprekersafstandsbedieningen,
  vrijgaven voor bedieners, toegang, pincodes en sleutels, back-ups, versies, HTTPS – en geen scripts en geen audio/video.
- **🔗 Delen als link (QR-code):** een ander apparaat in hetzelfde netwerk scant de code en downloadt het sjabloon. De link is
  30 minuten geldig, **Link beëindigen** zet hem meteen uit.

### 📥 Sjabloon gebruiken

**📁 Projecten › 📥 Sjabloon gebruiken**: bestand kiezen of erin slepen. Je ziet titel, beschrijving, voorbeeld en de apparaattypes en
kiest **Overnemen in het huidige project** of **Als nieuw project beginnen** (alleen beheerder).

- **Lampen toewijzen:** kies per lamp van het sjabloon een **eigen lamp**, **＋ nieuw aanmaken** (type uit het sjabloon, volgend vrij
  adres) of **✕ weglaten**. LightDeck stelt eerst hetzelfde type voor (✓), anders een vergelijkbare lamp (≈) – eronder staat wat er
  gebeurt, bijv. „kleur wordt omgerekend · ontbreekt: Pan, Tilt”.
- Bij een **ander type** worden scènes naar de betekenis van de kanalen omgerekend (rood → rood, dimmer → dimmer, pan → pan); ontbreekt
  een kleursysteem, dan wordt de kleur omgerekend (RGB, CMY, wit, kleurenwiel). Weggelaten lampen vallen uit scènes en groepen.
- Vóór het overnemen komt een **samenvatting**. Daarna draait **↶ Overname terugdraaien** alles in één stap terug.

### 🕘 Geschiedenis: wie heeft wat wanneer gewijzigd

**☰ › 🕘 Geschiedenis** of **📁 Projecten › 🕘 Geschiedenis** (vanaf technicus) toont de wijzigingen aan het geopende project – van alle
apparaten: bijv. „Scène „Advent” gewijzigd”, „3 lampen gedupliceerd”, „Lied „Stille nacht” aangemaakt”, met tijd, account, rol en
apparaat (iPad, Android-telefoon, Windows-pc …; wijzigingen van de AI als „KI”).

- Filteren op **onderdeel**, **apparaat** en **periode**, plus zoeken. Meerdere gelijke wijzigingen kort na elkaar (fader slepen) staan
  als één item met „×3”.
- Bedienen (starten, faders, cue verder) staat niet in de geschiedenis. Alleen onderdeel, actie en naam worden bewaard – nooit
  pincodes, wachtwoorden of sleutels. De lichttafel bewaart maximaal 3.000 items en 180 dagen.

### ↶ Terug naar de stand van …

Onderaan staan de opgeslagen standen van het project (handmatig en automatisch). **Verschillen** toont wat bij het terugzetten
terugkomt, vervalt of anders is (functies, lampen, liederen). **↶ Terug naar deze stand** (alleen beheerder, met vraag) slaat eerst de
huidige stand als versie op – zo kan ook het terugzetten weer ongedaan worden gemaakt.

## Veelgestelde vragen

### Het armatuur brandt niet, hoewel de scène aan is

Tik in het gedeelte **Live** het armatuur aan: daar staat wat erop werkt. Veelvoorkomende redenen: **blackout** aan, **master** laag, een groepskleur
met 0 % heeft voorrang (◐ › Vrijgeven), het armatuur heeft een **dimmerkanaal** dat de scène niet instelt (gebruik de fader “Helderheid (dimmer)” of
trek de dimmer in de scène open), of de **uitgang** ontbreekt (⚠ bovenaan in de kopregel, Instellen › DMX & ingangen).

### Een armatuur doet iets anders dan in het ruimtebeeld

Meestal klopt het **DMX-adres** of de **modus** niet met de instelling op het armatuur. Instellen › Apparaten: 💡 laat het armatuur knipperen,
het DMX-plan toont hoe het adres op het armatuur wordt ingesteld.

### Ik heb een armatuur als “Generic” aangemaakt en ken nu het model

Instellen › Apparaten › **⇄** in de rij – de scènes worden omgerekend, zie “Apparaat vervangen”.

### Er is per ongeluk iets gewijzigd

☰ › **Ongedaan maken** (voor scènes, apparaten, groepen …), in de layout-editor ↶. Oudere standen: ☰ › Projecten (versies) of de automatische back-up.

### Volledig scherm werkt niet op iPad/iPhone

Apple staat webpagina’s geen volledig scherm toe. In plaats daarvan: deelknop ⬆︎ › **“Zet op beginscherm”** – dan start LightDeck via het nieuwe pictogram
als een app zonder adresbalk (de ⛶-knop legt dat ook uit). Op Android en op de pc werkt ⛶ direct.

### De microfoon werkt niet

Zie “Spraak en dicteren”: vereist https en meestal internet. De dicteerfunctie van het toetsenbord van de telefoon werkt altijd.

### De cuelijst gaat niet verder

Staat bovenaan “⏸ Gepauzeerd”? Tik dan ▶ (hervatten) of “Verder”. Stappen met “tot Verder” wachten op “Verder”, alleen stappen met
aanhoudtijd gaan vanzelf verder (countdown).

### Een waarde uit de klassieke QLC+-interface blijft hangen

Live › Overschreven › “Mengpaneel van de QLC+-interface (Simple Desk)” vrijgeven, of “Alles vrijgeven”.

## Verbinding

De **statusstip** linksboven: **groen** = alles goed · **geel** = traag of haperend (hoge reactietijd, zojuist een onderbreking, of
het apparaat zelf hapert) · **rood** = geen verbinding · **pulserend blauw** = laden of opslaan. **Tikken** opent een vak met reactietijd
(ms), app-reactie, “verbonden sinds”, de laatste onderbreking met reden, tellers en **⟳ Opnieuw verbinden**. Daar zet je per apparaat
**“Ping naast de stip tonen”** aan (dan staat er bv. “42 ms” naast).

Zonder verbinding knippert de stip rood zolang LightDeck opnieuw verbindt, en ernaast staat bijv. „Verbinding weg – opnieuw verbinden … · stand van 40 s geleden”.

- Zonder verbinding zijn tegels, faders en knoppen **grijs en vergrendeld** – je ziet de laatst bekende stand, het licht kan inmiddels anders zijn.
  Opdrachten worden **niet** bewaard en later verstuurd (een te late lichtopdracht zou gevaarlijker zijn dan geen).
- LightDeck verbindt vanzelf opnieuw – meteen als de telefoon ontgrendeld wordt, het tabblad weer vooraan staat of de wifi terugkomt,
  anders met groeiende tussenpozen (tot 10 s). Daarna wordt alles opnieuw geladen en kort „Weer verbonden” getoond.
- Duurt het langer, dan verschijnt een paneel met **„Opnieuw verbinden”** en **„Pagina herladen”**. Achter een aanmeldpagina (bijv. Authelia)
  helpt na een lange pauze meestal „Pagina herladen”.
- Is LightDeck intussen opnieuw gestart, dan verschijnt een melding; is de aanmelding verlopen, dan opent het aanmeldvenster.
- Een dode verbinding (telefoon zonder bereik) wordt na ongeveer 10 seconden herkend.

## Als er iets niet werkt

- Op de Pi (via ssh): `lightdeck status`, `lightdeck protokoll`, `lightdeck neustart` – alle opdrachten: `lightdeck hilfe`
  (zie [handleiding Raspberry Pi](RASPBERRY-PI.md), onderdeel 5)
- Poort bezet? Draait er nog een andere QLC+ (`pgrep -a qlcplus`)?
- Aanmelden geblokkeerd na meerdere mislukte pogingen: even wachten (de blokkade groeit tot 15 minuten).

## De uitgang naar de armaturen instellen

Instellen → **DMX & ingangen**: kies per Universe een uitgang, bijv. de USB-DMX-adapter of Art-Net. Dat mogen alleen admins.

## Een show overnemen uit de DMX Simulator

Kies in de DMX Simulator “Show opslaan” (bestand `dmx-show.json`). In LightDeck Console als admin: ☰ → **Show importeren uit de DMX Simulator …**.
Armaturen, scènes, looplichten, ruimte en layouts worden overgenomen. Eigen armatuurtypen uit de simulator worden als apparaatdefinities aangemaakt.

## De bekende QLC+-interface

Hij blijft bereikbaar via `http://<IP-van-de-Pi>:9999/` (☰ → Klassieke QLC+-interface). Bovenin hun balk leidt de knop **“LightDeck Console”** terug naar de app. De browser vraagt daar om gebruiker en wachtwoord.

## Installeren op de Raspberry Pi (64 bit) of Linux-pc

Stap voor stap, met geheugenkaart, touchscreen en VNC: **[handleiding Raspberry Pi](RASPBERRY-PI.md)**.
Voor demonstraties op een server met Docker/Portainer: **[handleiding Server](SERVER.md)**.

**Bijwerken:** ⚙ Instellingen › Systeem › Update toont of er een nieuwe versie is (rode stip bij het menu). Op de Raspberry Pi en de server
volstaat een tik op “Nu bijwerken”, onder Windows is daar het nieuwe installatieprogramma.

Kort samengevat: installeer Raspberry Pi OS (64-bit), dan op de Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

Dat haalt de kant-en-klare pakketten op (er wordt niets gecompileerd), richt de service in en toont het eerste wachtwoord.
Later bijwerken met `lightdeck update` (alle opdrachten: `lightdeck hilfe`). Een bestaande QLC+ 5 wordt vervangen, QLC+ 4 blijft onaangeroerd.

## Installeren onder Windows (64 bit)

1. Download het installatieprogramma: **[LightDeck-Console-Windows.exe](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe)** (altijd de nieuwste geteste versie, zonder aanmelding).
2. Start het installatieprogramma. Het heeft geen beheerdersrechten nodig en installeert naar `%LOCALAPPDATA%\Programs\LightDeck Console`.
   Windows SmartScreen waarschuwt mogelijk, omdat het installatieprogramma niet is ondertekend: “Meer informatie” → “Toch uitvoeren”.
3. Starten via het startmenu:
   - **LightDeck Console**: draait op de achtergrond (zonder venster) en opent de browser.
   - **LightDeck Console met QLC+-venster**: daarnaast de bekende QLC+-interface.
   - **LightDeck Console afsluiten**.
   Desgewenst start het installatieprogramma het ook bij het aanmelden (vinkje “Automatisch starten bij het aanmelden”).
4. Bij de eerste start vraagt de Windows-firewall: **Toegang toestaan** (privénetwerk), anders bereiken telefoons en tablets de pc niet.
5. Een wachtwoord is er in eerste instantie niet, iedereen mag alles (beveiligen: zie “Rollen, PIN’s en gasttoegang”). Projecten en instellingen staan in `%USERPROFILE%\.qlcplus`
   en blijven bij het verwijderen behouden.
6. USB-DMX-adapters (bijv. Enttec, Eurolite USB-DMX512 Pro) hebben onder Windows meestal het FTDI-stuurprogramma van de fabrikant nodig.
