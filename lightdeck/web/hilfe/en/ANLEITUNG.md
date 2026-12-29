# LightDeck Console – Guide

LightDeck Console is a lighting controller for the browser. It runs on a small computer (e.g. a Raspberry Pi) without a screen.
You operate it from a phone, tablet or PC on the same Wi-Fi. LightDeck Console is a **fork of QLC+** (Q Light Controller Plus).
The lighting engine underneath is QLC+, with a new, simple interface on top.

Tap a section to expand it, or search for a keyword at the top (e.g. “pause”, “microphone”, “address”).

## Opening in the browser

- `http://<IP-des-Pi>:9999/app/` – the LightDeck interface. The IP is shown e.g. by your router, or on the Pi with `hostname -I`.
- The name usually works too: `http://<name-des-Pi>.local:9999/app/` (e.g. `raspberrypi.local`). The package announces LightDeck Console on the network via mDNS (Avahi); some older Android phones don't know `.local` – use the IP or the QR code instead.
- The 🎙 microphone needs HTTPS – see [HTTPS.md](HTTPS.md) (Caddy in front, about 5 minutes). The dictation feature of the phone keyboard works without it.
- After installation LightDeck is **open**: everyone on the Wi-Fi may do everything, without any password.
- To protect it: ⚙ Settings › “Access” › **“Protect access”** and set an admin password. After that, others can only watch without logging in
  (adjustable up to “operate”); admins log in at the top right. PINs for operators and technicians are available as well.

**Opening on a phone:** ☰ › “📱 Open on phone/tablet (QR code)” shows a QR code. Scan it with the phone camera – the phone must be on the same Wi-Fi. For tablets at the desk, ☰ › “Kiosk link for this layout” gives a QR code that shows only the selected layout.

**Assistants** (☰ › “🪄 Assistants”, all optional, with a preview first): a ready-made **layout**, **colour moods** as scenes (warm/cool, church year, complementary colours, gradient left→right, colourful per group), **movement effects** for moving heads (circle, figure eight, wave, fan, ballyhoo) and **cue list templates** (service, devotion, concert, baptism – with suitable moods preset, every step waits for “Next”).

**Back button** (browser or phone): goes back within the app – to the previous section or sub-section in Setup; if a dialogue is open, it closes it.

**New here?** ☰ › “✓ First steps” guides you step by step through the setup (output, fixtures, groups, room, scenes, saving, PIN) and shows what is already done.

**To try it out:** ☰ › **Projects …** › “🎁 Load example project” (as admin) – “Our church”, “Church with moving heads” or “Stage” with ready-made fixtures, scenes and chases. Replaces the current project. Plus three examples each for **stages** (cabaret, theatre, band), **halls** (parish hall, assembly hall, banquet hall), **churches** (modern church, chapel, large church with transept) and **outdoor** (open air, courtyard with facade, garden party).

**Choose only the room (environment):** when starting a new project (☰ › Projects › “New project …”) or later under Room › Furniture & room › “🏛 Load environment …” – with sliders (size, rows, balcony, trusses, transept, tent size …) and a preview in 3D or as a floor plan. Fixtures, scenes, groups and layouts stay; if you like, the fixtures move along in proportion, and fixtures outside the new room are listed. Outdoor places have sky and ground instead of walls and ceiling.

## Operate (operator and above)

Blackout, All off and the master are visible on the right in every section (at the bottom on a phone).

### Header, tools and colours

The header only holds: the **status dot** with “LightDeck”, the areas (Operate, Cue list, Live, Setup, Room), in Operate the large
**✎ Edit**, **🧰 Tools** and **☰**. 🧰 holds 👤 log in/out, 🎤 Speak (key V), ▭ Stage (key S), full screen and reload. When not logged in,
**🔑 Log in** is shown directly at the top. Layout selection, **◐ Groups** and **＋ Save snapshot** sit in Operate above the tiles.
Long button rows show the main actions; rarely used ones are under **⋯ More** (tap opens, tap elsewhere or Escape closes).
In edit mode the whole area gets an **orange frame** and the bar “✎ Edit … ✓ Done” at the top.

Every area has a colour – the same in tabs, navigation, headings and links: **orange** scenes, colours, Operate (and all main
buttons) · **violet** songs · **blue** cue lists, sequences, planner · **teal** effects, movements, Live · **pink** shows, audio & video ·
**green** room, fixtures, groups · **grey** system · **red** danger (delete, blackout, emergency).

### Tiles, master, blackout

Every scene and every chase is a tile: tap to switch it on or off. The **master** controls everything together,
**Blackout** goes dark immediately (tap again: back on).

### Group quick access (◐)

Tap a group, then choose colour and brightness directly. This **takes priority over scenes** until “Release”.
Tapping the colour swatch on the far right opens the **large colour picker** with “Recently used” and custom colours (palettes).
The colour picker has three tabs (the **Sliders** tab shows only the channels the fixture has – including white, amber or UV if present; palettes show all): **Colours** (presets, recently used, palettes), **Colour field** (drag hue and saturation with your finger,
brightness below) and **Sliders** (red, green, blue individually, also as numbers; the hex value at the top). Colour field and sliders take effect
**immediately** – in a scene you see the colour while dragging. This applies wherever there is a colour dot (scenes, groups, RGB patterns, layout).

**White and amber automatically:** fixtures with white and/or amber channels use these LEDs on their own when you pick a colour. The white
part of the colour (the smallest of red/green/blue) goes to the white LED, the warm rest (red with some green) to amber, only the remainder stays
in red/green/blue – so “warm white” lights with white and some amber, “gold” with amber, “cold white” with white and a little blue. The strongest
channel is as high as with plain RGB mixing. **UV** is never mixed in automatically (barely visible, makes white things glow) – UV only by hand.
In the **Sliders** tab white and amber are then shown grey with “automatic”; drag one and your value applies (“by hand”), **↺ automatic** undoes
that. To switch off (for the whole project): **Setup › DMX & inputs › Mix in white and amber automatically** – then only red/green/blue mix as
before. Existing scenes keep their values until you set the colour again; song parts are recalculated when edited. Colour palettes store
white/amber/UV as fixed values – QLC+ applies them itself, without the automatic mixing. The **Colours** tab offers strong stage colours around the colour wheel and four whites (candlelight to cold white); below, only if the fixtures have the channel, presets **with the extra LEDs**: W, WW, KW (pure white LED, warm, cold), A (amber LED) and UV or UV+B (UV full with a dark violet or blue).

### Taking a colour: eyedropper, camera, image

At the bottom of the colour picker (everywhere there is a colour dot) you can take a colour from the real world:

- **📷 Camera:** rear camera with a crosshair in the centre. Point it at something colourful (a jumper, fabric, flowers) – the selected
  fixtures show the colour **right away** (at most 10 times per second). **“✓ Apply”** freezes the colour, **“Cancel”** restores the
  previous colour. In the browser the camera only works over **HTTPS** or directly on the device (`localhost`); otherwise a notice appears
  with a link to the [HTTPS guide](HTTPS.md) and the option to use an image instead.
- **🖼 Image / 📸 Photo:** choose an image or take a photo (works without HTTPS too), then tap into the image or drag the crosshair.
  The loupe shows the spot enlarged, the frame in it the measuring area. The image stays on the device, nothing is uploaded; large photos
  are scaled down.
- **💧 Eyedropper** (Chrome/Edge on a PC only): pick a colour anywhere on the screen, e.g. from a picture or a web page.

LightDeck measures the **average of a small area** (15 × 15 pixels); with the camera it is also smoothed over time. Then the colour is
**boosted** for light: full brightness (the brightness slider sets how bright) and stronger saturation – a red jumper under room light
becomes a clear red instead of greyish red. Almost grey becomes white (a slight tint stays, e.g. warm white), very dark becomes black
(fixtures off). **“Original colour (not boosted)”** takes the colour exactly as measured. White, amber and UV of the fixtures are mixed in
as with any other colour.

### The “Automatic” layout

Without a layout of your own, Operate shows the **Automatic** layout. It is built from the project and keeps itself up to date – a new
scene, group or rule appears right away, without reloading. Pages without content are hidden. The pages:

- **All functions** – all tiles with the filter (scenes, chasers, effects), as before.
- **Moods** – the scenes as tiles with a colour swatch, grouped by folders and songs.
- **Effects** – RGB matrices (with a small preview), sequences, movements and collections: a tile to start/stop, next to it a fader for the
  intensity, at the top a **Tempo** element for everything with a tempo.
- **Groups** – per group a brightness fader (the same control as any group fader) and **Colour** with **on/off**. The colour works like the
  group quick access (priority over scenes); “off” releases the group again.
- **Cue lists & shows** – a cue list element per cue list, a show element per show.
- **Music** – “Light to music” on/off and the scenes its rules start.

“Automatic” cannot be edited. Instead of ✎ the top bar shows **Copy as layout**: this turns it into a normal layout you can change freely
(new scenes no longer appear there by themselves). If a copy already exists, LightDeck asks: overwrite it or keep both.

### Editing your own layouts

✎ **Edit**: add buttons, faders and headings, create pages.
- **Arrange:** drag elements (the page scrolls at the edge; on a phone hold briefly first, then drag), or use **“⤵ Move to …”** in the menu
  to move directly below a heading, to the very top or to the bottom.
- **Menu** (right-click or long press): edit, assign a key, **🎛 Learn key or MIDI** (simply press the button on the controller
  or the key on the keyboard), open the scene in Setup …
- **↶ ↷** in the edit bar (or Ctrl+Z / Ctrl+Y) undo changes to the layout.
- **New scenes here** (under “⋯ Page & layout”): every newly created scene is automatically added to this page as a tile – even if it
  is created on another device, by voice or as a copy. Works in several layouts at once (one page per layout).
- **Per page** (under “⋯ Page & layout”): **only one scene on**, **Fade** (e.g. 2 s) and **free arrangement**: elements sit freely with gaps,
  dragging moves them, the corner changes the size. On a phone they close up in reading order.
- **Resizing** works in half steps (a tile can be e.g. 1½ wide). Small tiles slip into gaps next to large ones.
- **Freely arranged, but on a smaller screen** (e.g. built on the PC, used on the Pi): choose under “Smaller screens” –
  **shrink** (default: everything evenly smaller, arrangement as built), **wrap** (one below the other in reading order) or
  **scroll sideways** (original size). What counts is the width at which positions were last changed.
- The cue list and tempo elements adapt to small tiles: first the extras disappear (next, notes), then the buttons turn into symbols.
- **🪄 Layout assistant:** builds a ready-made layout (service, worship/concert or simple) from what exists in the project.

### Special layout elements (“+ More …”)

- **Solo group:** only one scene on at a time; with a **transition** the new scene fades in while the old one fades out.
- **Cue list:** Next/Back/⏸ Pause/Stop on the desk. Optionally “Show steps”: scroll through the list, tapping jumps to the step,
  ⏭ skips the next step, ✎ reorders steps, changes notes or removes steps. With a fixed hold time a countdown runs.
- **XY pad** (aim moving heads), **RGB pattern** (pattern, colour, brightness live), **Clock** (time of day, stopwatch, countdown),
  **Blackout/All off**, **Master/submaster**, **Light to music**, **Tempo** (tap along to the beat or set the BPM – linked cue lists,
  RGB patterns and movements follow).
- **Fader “Brightness (dimmer) of fixtures/groups”:** controls the dimmer in addition to the scene's colour – so that colours actually light up.
- **Identical faders = one control:** faders with the same target and the same settings (e.g. “Channels” on the same channel group with the
  same from/to) share one value – the knob shows the same position on all layouts and devices, also after reloading. If faders with other
  settings, quick access or a channel test control the same channels, the fader shows **“controlled by: …”** and the actual output dashed.
  The **last moved** wins (LTP): moving it takes the channels back. Releasing at the bottom only releases its own channels – whatever another
  fader still holds stays. Brightness faders mix (the brightest wins).
- **Show:** the chosen show with ▶/⏸, ■, time, progress (tap to jump), “up next” and small marker buttons; notes optional.
  A key on the element toggles play/pause.
- **Room view:** the stage (3D view) as a tile – drag width and height at the corner like any tile. If it is on the page, the large room view at the top disappears. In its settings (✎): **View: 3D or floor plan**.

### Kiosk on the Pi's screen

The small screen on the Pi shows only tiles, master, Blackout and All off in full screen – without stage, editing and menu.
Which layouts: choose a layout, then ☰ › **“🖥 Kiosk …”** › tick **“Also show this layout on the Pi screen”**. If several are shared, you switch between them at the top of the kiosk.
To switch it on, on the Pi: `lightdeck kiosk an` (see [Raspberry Pi guide](RASPBERRY-PI.md)).

### Room view at the top: height and on/off

Below the room view there is a **handle** (small bar): dragging changes the height, remembered per section (Operate, Cue list, Live …) and device;
**double-tap** resets it. 🧰 Tools › “▭ Stage” (or key S) hides it completely. To save space on a tablet: put the room view into the layout as a tile.

### Appearance: master bar on the left, stage left or right

⚙ Settings › 📱 This device › **🪟 Appearance**:

- **Master bar** (Master, Blackout, All off, Emergency): right (as before) or left.
- **Stage** (3D room view): top (as before), left, right or off. Left/right places it next to the content – like “Select in the room”
  in the scene editor. The vertical **handle** next to it sets the width (remembered per area), a **double-tap** resets it.
- Takes effect immediately and only on this device. Left/right apply from tablet landscape or PC; on phones and in portrait the stage stays on
  top and the master bar at the bottom.
- **Save as default for all devices** (admin): devices without their own choice take it over immediately, new ones too. It is stored on the
  console, not in the project. **↺ Reset to default** forgets this device's own choice.

## Cue list (operator and above)

A running order for the service: “Now” and “Next” in large type, notes per step, **Next**.
- Also works with a **presentation remote** (Page ↓ = next).
- **⏸ Pause** next to Next/Stop pauses the cue list – clearly marked (“⏸ Paused”, purple frame). ▶ resumes,
  “Next” goes straight to the next step.
- If a step has a fixed hold time, a **countdown** shows when it moves on.
- **＋ Sequence:** set the light, “＋ Step” saves it as the next step (without creating scenes first); “📷 capture” replaces the light of a step.
- **⋯ More** › 📋 **In the planner** opens the cue list in the service planner. **⋯ More** also holds ＋ New cue list, ＋ Sequence and ⧉ Duplicate.
- **Show view** (switch at the top “List | Song | **Show**”): choose a show, large time (elapsed and remaining), **▶ Play / ⏸ Pause**,
  **■ Stop**, progress bar with marker ticks (tap to jump there), large **marker buttons** in their order
  (“Chorus ▶” – the current one lights up; for a live band: jump instead of fixed times), **Now playing** (track · scene, time left)
  and **Up next** with a countdown to the next item or marker, plus the 📝 notes of the show and of the running scenes.
  All devices show the same state. Keys: Space ▶/⏸, ←/→ previous/next marker (previous: more than 2 s into the section = to its start).
- **Show as a step in a cue list:** simply choose a show as a step (🎬). While it runs, the list shows time, progress (tap to jump)
  and the marker buttons there. In the step editor at the show: **“⏭ continue when the show ends”** – at the end the cue list moves to the
  next step by itself (also after pausing or jumping in the show); without the tick it waits for “Go”.

### 📝 Notes and line-up (for sound and light)

If the team also does the sound, each song and step needs something to read – and who plays along (mics, spots on soloists).
- **Song** (Setup › Songs, section “4. Notes & line-up”): notes on the song and a **line-up** – per person name, instrument/role,
  place (optional) and a short note (“mic 4”). Names and roles are suggested; “⧉ Line-up from …” takes over the line-up of another
  song. **Notes per part** (“Chorus: choir up, more reverb”) are with the part.
- **Step of a cue list** (step editor, planner): title (one line, e.g. “Gospel”) and below it a **note** (📝).
- **Scenes, cue lists, RGB matrices, movements, collections:** “📝 Note” in the respective editor.
- **While running:** Operate › Cue list shows all notes large for the current step (step, song and current part, line-up, note of the
  look), a short preview for the next one; entries with notes show 📝. In the song bar 📝 expands the song notes. The song view shows
  them under the title, the line-up as chips (“Anna · Vocals · front centre”).
- **📝 Notes** at the top of the cue list turns the display on or off **per device** (e.g. on at the sound tablet, off at the light desk).
  In the layout element “Song”: tick “📝 Show notes” in the element settings.
- The print view contains the notes and the line-up; exporting/importing a song keeps them.

## Live (everyone)

- **🩺 Troubleshooting** (at the top of Live, also via ☰ › Troubleshooting): how many fixtures are currently receiving a signal, what is running, what is overridden
  and which faders are not in their default position (brightness faders, playback faders of a scene below 100 %, master, blackout) –
  reset each one individually with ↺ or use **🧯 Reset everything**: everything off, all releases (including the mixer), all faders back, master 100 %,
  blackout off. For fixtures, **“only with signal”** shows only those currently receiving a value; tapping shows what is acting on them.
- Notices (Blackout on? Master down?) and what is currently running (with stop).
- **Overridden:** quick access, mixer, faders … – “Release” individually or **“Release all”**. Values from the mixing desk of the classic
  QLC+ interface are listed as “Mixing desk of the QLC+ interface (Simple Desk)”.
- Every fixture with colour and brightness. **Tap a fixture:** what is currently acting on it, all channels, 💡 make it flash, **“Release only this fixture”**.

## All off and Release

- **Press and hold “All off”** until the bar is full (space bar: immediately): stops all scenes and cue lists and releases everything – group colours,
  mixer (including the one in the QLC+ interface) and brightness faders.
  A short hold is enough (just under half a second). The light **fades out smoothly** – set the time (immediately to 5 s, default 1.5 s) under
  Setup › DMX & inputs next to “Master”; it also applies to “All off” via key/MIDI.
- **“Release all”** (Live › Overridden and in the ◐ quick access) only releases; scenes keep running.
- **🆘 Emergency look** (below “All off”, next to it on a phone): large chooser with up to 4 rescue looks, e.g. “House lights”.
  One tap stops everything else (like “All off”, with the same fade time), lifts a blackout and starts the look – also in kiosk mode.
  Set them up under Setup › DMX & inputs › “🆘 Emergency looks”; put one on a key, numpad or MIDI under “Buttons & faders” (“Key: emergency look 🆘”).
  For operators the button only appears once at least one look is set up.

## Setup (technician and above)

### Orientation: overview, breadcrumbs, jumps, search

- **⌂ Overview:** the first time (and via “⌂ Overview” at the top of the navigation or the selection field) Setup opens a start page with
  coloured tiles, grouped by Rig · Light · Service · Overview. Each tile shows the number and hints, e.g. “Songs 27 · 11 without light ⚠”
  or “Fixtures 13 · 2 not placed in the room”. The search field **“What do you want to set up?”** filters the tiles and also finds scenes,
  songs, cue lists, groups and fixtures – tap to open them.
- **Breadcrumb line** (only in Setup and Room): “Setup › Songs › Holy God › Chorus” – every part can be tapped, **←** goes one step back
  (like the back button of the phone or browser).
- **Jump chips** “Scene “Warm” ↗”: wherever something refers to something else (song → base, part scene, effects, song cue list;
  cue step → scene/song/show; layout element → function; scene → “Used by”; group → scenes with its fixtures). Tap to open the matching
  editor with exactly this item.
- **Return chip:** after a jump, “← back to “Holy God › Chorus”” appears at the top – it takes you exactly back, even across several jumps.
  If you switch to another area yourself, it disappears.
- **Search and jump (Ctrl+K** or 🧰 › 🔍 Search): find scenes, songs, cue lists, shows, groups, fixtures, settings tabs and help topics;
  ↑ ↓ select, Enter jumps there, Esc closes.

### Layout of every page: the essentials, More, ⋯

All pages in Setup (and Room, Live, Cue list) follow the same layout – nothing was removed, rarely used things are just out of the way:

- **The essentials** are at the top: one filled **main button** (e.g. “＋ New scene”, “▶ Play”), next to it at most one or two
  more buttons (e.g. “✨ Generator …”, “🎙 By voice / text”).
- **ⓘ** next to the main button and at fields that are not self-explanatory: tap it for a short explanation, “? Read in the help”
  opens this guide at the matching section.
- **⋯** is always **at the top right** – in the page header and in the editor header: duplicate, rename, export, delete and other
  rare actions. Examples: Scenes › ⋯ “Capture current state”, “Compare …”; Cue lists › ⋯ “Operate in Cue list”, “Open in the
  planner”; Fixtures › ⋯ “Patch list (CSV)”, “Print / PDF”; Fixture types › ⋯ “Upload fixture type”, “Export own types”;
  Planner › ⋯ “As template”, “As text”, “Forget plan”; Room › ⋯ “As start view”; All functions: ⋯ per row (“Where used?”,
  duplicate, delete).
- **More …** (expandable, remembered per device) for advanced options: e.g. fade in/out and note of a scene, repeat/direction of a
  cue list, blend/affects/dimmer of an RGB pattern, grid and snapping of a show, “fill from a cue list” and ChurchTools in the
  planner, presentation rules, audio output in Audio & Video.
- **Empty pages explain themselves:** as long as there is nothing yet, a card shows what it is, one or two buttons to get started
  (“＋ Create first scene”, “✨ Suggest …”, “📄 Load example”) and the way into the help.
- **Preview is called “▶ Play” everywhere** (scene, pattern, movement, cue list, song part).
- **Drawer:** in a cue list step, **✎** next to the selection opens the scene, RGB pattern, movement or collection as a drawer over
  the cue list (tablet/PC on the right, phone from the bottom); “✓ Done” takes you back. In a song part, the effect chips
  (“Chaser ✎”) open the same way. **↗** still jumps to the editor’s page.

### Fixtures, DMX plan

- **＋ Add fixture:** search the library, choose mode, quantity and address. Not in the library? “Create custom fixture type” using the
  DMX table from the user manual (admin only).
- **🎙 By voice / text:** announce or type fixtures – see “Voice and dictation”.
- In the table: 💡 makes a fixture flash (to find it in the room), ⚙ opens the channel properties (fade, priority HTP/LTP, curve).
- **Phone/tablet portrait:** each fixture shows its name, type with mode and “U1 · 33” (universe · address). **▸** expands a row: fixture type, mode, universe, address, channels, groups, place in the room and problems one below the other, all editable. **All details** expands every row (remembered on this device).
- **DMX plan:** all 512 channels of a universe as a grid, each fixture a coloured block. **Dragging** a block onto a channel (or tapping it, then
  tapping the channel) sets the start address – green = free, red = overlap. The selected fixture shows how to set the address on the fixture
  itself (display d001 or **DIP switches**). “Distribute without gaps” places all fixtures one after the other without gaps.

### Replacing a fixture (⇄)

Give a fixture a different fixture type, e.g. “Generic RGBW” → the correct model. The fixture stays the same (name, groups, position in the room,
layouts), **scenes are converted** (red → red, dimmer → dimmer).
- First a **preview** shows what is carried over, what is dropped and whether DMX addresses overlap – with a suggested free address nearby.
- If only the new fixture has a dimmer, it is opened in scenes with light (otherwise it would stay dark).
- **↶** in the row undoes the replacement (until the next restart).
- **Several at once:** under “Also replace other fixtures”, identical fixtures (same type and mode) are already ticked – e.g. all 13
  “Generic” ones to the correct model in one go. If the old fixture was a “Generic” without channel meanings, map **by channel number** (1 → 1).

### Fixture types

Setup › **Fixture types** shows all models in the library with their modes and channels (search, “custom only”, “only in the show”). ✎ in the
fixture list opens the type of a fixture.
- **Standard fixtures** are view only – “⧉ Copy as custom fixture type” makes an editable copy.
- **Custom fixtures:** create, duplicate, rename and delete modes; move channels by the handle ⠿, add, rename, set the head.
- **Channels and ranges:** expand a channel and edit its ranges (values from–to with a name, e.g. “0–9 off, 10–255 strobe slow → fast”):
  ＋ Range, ✕ delete, **Split** into n equal ranges, plus a kind (e.g. shutter open/closed, strobe, colour with colour picker).
  Ranges lie between 0 and 255 and must not overlap (errors are shown right below). A channel applies to **all modes** that use it.
  Channels with a fixed QLC+ function (e.g. “Red”) have no own ranges – **Define ranges yourself** converts them.
  Standard fixtures show their ranges read-only.
- **Technical data:** dimensions (mm), weight, beam angle min/max, pan/tilt max, power and colour temperature. The 3D room uses the
  beam angle (light cone, zoom), pan/tilt max (range of movement) and the dimensions (size of the fixture). If individual modes have their own
  values, changed values are written there too. If you set a fixture differently in the room yourself (e.g. beam angle), that value still applies
  there; otherwise, after saving, the value of the fixture type applies.
- **Saving:** fixtures in the show that use the type get the new version; their scene values move along with the channel. **↶ Undo**
  reverts the last saved change.
- **✎ Rename** (custom fixtures, technician and up): change manufacturer and model, e.g. an imported “Thomann – Bi-Color PAR WW/CW” →
  “Eurolite – LED Theatre COB 200 WW/CW”. Fixtures of the show keep address, mode, scenes, groups and position. With “also rename in the other
  saved projects” (default) the other projects in the projects folder are rewritten too – otherwise they would no longer find the type and their
  fixtures would become “Generic”; the previous state of every project is kept as a version. If the new name already exists, you can switch the
  fixtures to the existing type (modes by name) and remove the old one. To go back, simply rename again. Copy standard fixtures as a custom
  fixture first.
- When **downloading a project**, custom fixtures are included in the file and are installed first when uploading on another device.
- **⬆ Upload fixture type:** custom fixture types from QLC+ (**.qxf**, e.g. built with the QLC+ Fixture Editor) or a ZIP with several –
  drag them into the field in the window or use **📂 Choose file** (opens the file explorer, also on the Pi). You can also drag the file directly onto
  the list. If the type already exists (same manufacturer and model), only **missing modes** are added (modes with the same channels are
  skipped; the same name with different channels gets the suffix “(uploaded)”). For a standard fixture that can't be changed,
  a custom fixture “… (custom modes)” is created.
- **⬇ Export custom** downloads all custom types as a ZIP, **⬇ Export** on a single type a .qxf – for QLC+ or another LightDeck.
- **Avolites (.d4)** files work in the same window: LightDeck converts them (check channels and modes briefly afterwards). If a fixture is missing
  entirely: the [Open Fixture Library](https://open-fixture-library.org) has almost every one – choose “Download” › “QLC+ (.qxf)” there and upload the file here.

### Scenes

- At the top, a **preview bar** with all fixtures (in the arrangement of the groups).
- **“＋ Fixtures / groups …”** opens a list with tick boxes. Each group is a card with colour, brightness and ✕; its fixtures expand inside it.
  Groups you chose yourself are highlighted in the list; sub-groups that are only included are greyed out with “via ‘All RGB’”.
  In the card, the buttons under **“Colour parts differently”** (e.g. Left, Right) colour only those fixtures; fixtures with their own colour
  show **“own colour”** and **↺** (back to the group).
- **Colour gradient** per group: colours (＋ for more), rainbow, direction (left → right, top → bottom … or by DMX address) and brightness
  (same, brighter, darker …); can be saved as a **💾 template**, “🌈 Apply gradient”.
- **👆 Select in the room:** tap lamps in the room view instead of searching (floor plan: drag a frame; overlapping lamps show a small list),
  chips select all, none, invert, same lamp type or a group. The bar at the bottom gives the selected lamps colour, brightness or a palette
  in this scene (missing ones are added). Nothing is moved; two fingers zoom, on phones the floor plan comes first.
  **🎚 Channels …** opens faders for the channels of the selected lamps (dimmer, colours, white/amber/UV, pan/tilt …), **＋ Group** creates a new
  group from the selection. The same works under “Light of step …” in a sequence (values go into the step) and in the ◐ quick access
  (overrides the selected lamps live until “Release”). On a PC or landscape tablet the room view is on the left, the list on the right.
  **🎛 Fader** (with setup rights) adds a brightness fader for exactly the selected lamps to a layout – a small dialog asks for layout and page
  (preselected: the one shown); optionally a group is created first, then the fader follows later changes to the group.
- **👁 Preview in the room view** shows the scene without changing the room. **🙈 Blind:** only note changes, “Apply” them later.
- **⇄ Compare** puts two scenes side by side and tests the transition.
- **Folders:** “📁 ＋ Folder” creates a folder (e.g. “Advent”); sort scenes into it by **dragging** them onto the folder heading
  (phone/tablet: hold briefly, then drag); ✎ on the heading renames it. In all selection lists (cue list steps, layout buttons,
  “+ Buttons”) the scenes then appear under their folder. These are the QLC+ folders – also visible under “All functions”.
- If something else is currently acting on a fixture, it is shown underneath (e.g. “⚠ Priority: ◐ Altar (colour)”).

### Cue lists, sequences, effects, shows

- **Cue lists and sequences:** edit steps, repeat (once, loop, ping-pong, random), test – they are operated in the “Cue list” section.
- **Building a sequence without switching back and forth:** tap a step – it lights up immediately (switch “show selected step live”). Below, “Light of
  step N”: choose a group or fixtures, then colour, brightness, off, shutter, pan/tilt – it goes straight into the step. **🎬 Scene** takes the
  light of one or more scenes (the sequence adds missing fixtures after asking). **🪄 Generate steps:** chase, build,
  unbuild, colour change, rainbow run, alternate flashing – order by group or by position in the room. The tick box at the number
  marks steps so you can set fade-in/hold for all of them. “Δ” shows how many fixtures change compared with the previous step; the total
  duration is shown at the top.
- **RGB patterns**, **Movements** (moving heads), **Collections**. LightDeck's own patterns: **Rainbow** (moving, all at once
  or static), **Colour wave** (between two colours), **Comet** (point of light with a tail), **Sparkle** (with “Stärke in Prozent” = strength: how much colour a spark has – with the blend mode “Subtract”, how much it takes away). Under “More settings” the
  **direction** (left → right, right → left, top/bottom, centre → outside …) – it follows the arrangement of the group; for “by position in the
  room”, arrange the group **as in the room**.
- **🎨 Paint pattern** (in the RGB pattern next to the pattern selection): paint your own pattern frame by frame on the group's grid – brush colours,
  “Off” to erase and the **pattern colour** (which you then set as usual in the RGB pattern). Copy frames, shift by one column/row
  or let it run through once with **“⧉ Run →”**; transition hard or soft, ▶ preview. After saving it appears in the
  selection under **“🎨 Painted”**; **“✏️ Edit frames”** changes or deletes it. It runs in QLC+ like any other pattern.
  **🧩 Builder** in the same window: choose movement (run, back and forth, centre → outside, fill, alternate flashing, sparkle …), width, repeat
  and tail, then “Generate” – the frames are created in the brush colour and can then be touched up by hand.
- **Lists** (scenes, patterns, movements …) have a search at the top and the sorting “Name A–Z”, “Newest first” or “Oldest first”.
- **Shows:** timeline with scenes, cue lists, patterns and music on tracks – QLC+ plays it (also via layout buttons, schedules, keys).
  - **♪ Music:** puts a file from Setup › Audio & Video on its own track, with a **waveform** (computed and remembered in the browser).
    The show length follows the music (red line “End”).
  - **Playhead:** tap the ruler or an empty track. **▶** plays from there, again = **⏸ Pause**, **■** stops and jumps back to the start.
    **A**/**B** set the range, **⟲ Loop** repeats it (rehearsals; without A/B: the selected items or up to the next marker). Tapping while
    playing jumps there – all devices see the same position.
  - **Markers** (name, colour): **＋ Marker** at the playhead, tap to rename/delete, drag to move.
  - **Grid:** BPM, time signature and start (first beat); **👆 Tap** along or **♪ Estimate from music**. **Snap** to beat, bar, markers and
    edges of other items (toggle buttons).
  - **Editing:** dragging a bar moves it (also to another track), the handles at the edges change the length. Select several with
    Ctrl/Shift, a box (mouse) or a long press (touch); move, copy or delete them together. Side/bottom panel: function, start, length,
    **fade in/out** (empty = times of the function), colour, lock. Tracks: name, colour, **M** mute, **S** solo, order. **↶ ↷** undo/redo
    changes to the show. Zoom: −/＋, Ctrl+mouse wheel or two fingers.
  - **Keys:** Space ▶/⏸, arrows nudge (Shift: one bar), Del deletes, Ctrl+C/V/D copy/paste at playhead/duplicate, Ctrl+Z/Y, M sets a
    marker. Editing while playing: the show stops briefly, saves and continues at the same position.
  - **Keys & faders** (also numpad, MIDI, OSC): “Show: play” (choose the show), “pause/resume”, “stop”, “next/previous marker”
    and “jump to marker no. …” – without a chosen show they act on the show started last. Watching playback: Operate › Cue list › Show.
- **Audio & video:** upload music or videos (played on the device). **Light to music:** with a microphone on the device, bass, mids or
  volume start scenes or control their brightness.
  - **🎛 Set up light to music …** (Audio & video, Light to music, 🔊 Sound card): a four-step assistant – choose the audio input and check
    the level, mood (calm, medium, party), groups or **individual fixtures** and a colour palette, then the **proposal**: bass → brightness
    (“bass pulse”), volume → colour change, mids → chase, highs → sparkle, plus an Operate page “Music” with the “Light to music” tile (on/off,
    levels). At the top of the proposal, the number of **bands** (1–16, as set or 4): changing it re-assigns the triggers, Apply sets it for Light to music. Everything can be unticked; names, targets and thresholds can be changed; **＋ Scene …** creates your own scene and opens it in the
    scene editor. **Apply** creates everything at once, **↶ Undo** takes it back.
  - **🎬 Create show from music …** (Audio & video, 🎬 per file, show editor “🎬 From music …”): the file is analysed in the browser – tempo
    (BPM) and beat grid, loudness curve, sections (calm, medium, loud, build-up, drop, break) and peaks. The **preview** shows waveform and
    sections: drag borders, **✂ Split**, **⤒** merge, choose kind, mood (new or existing scene, **＋** for your own scene) and effect per section,
    **▶ Listen** with a playhead. **Apply** creates the show: music track, light (crossfades between sections), effects on the beat, accents on
    strong beats, a marker per section and the grid (BPM). Then edit it in the show editor as usual. **↶ Undo last generator run** (Audio & video)
    removes the last run with everything created for it.
  - **“Light to music” tile** (Operate › ✎ › add element): switches the rules on/off and shows the levels; disabled with a hint when the device
    has no audio input.
- **Scripts:** sequences such as “scene on, wait 10 s, next scene” (starting programs is blocked for security reasons).
- **Palettes:** saved colours, brightness levels, positions – one tap in scenes and in quick access. When **trying them out** on
  a fixture, the “Brightness” slider sets the dimmer for it (otherwise a colour would stay dark).
- **Schedules:** e.g. start “Admission” on Sundays at 09:30 – runs on the device, even without an open browser (the Pi's clock must be correct).
- **All functions** with folders. **☆ Startup function:** tap it (★) – the function starts when the project is loaded (e.g. basic lighting).
  **🔍 Where used?** shows where the function appears: cue lists, collections, shows, scripts, layouts (page/tile), buttons & faders,
  schedules, light to music.
- **RGB pattern › Smooth crossfade:** flowing transition between the steps (switched on automatically for rainbow and colour wave).
- **Tempo element:** factor ¼ · ½ · 1× · ×2 · ×4 applied to the tapped tempo.
- **Scenes:** ⧉ on a fixture copies its values, 📋 pastes them into another fixture or a whole group (same fixture type: channel by
  channel, otherwise by meaning – red to red, pan to pan). **🪄 From programs …** creates one scene per program, colour or gobo of a channel
  (optionally in a folder and with a cue list).
- **RGB pattern › Blend:** normal, add, subtract or mask – for layering several patterns.
- **Channel groups** (Setup › Groups, at the bottom): named channels, e.g. “all pan” – choose fixtures (all or a group) and the channel type.
  In a layout, a **fader “Channels”** on it: range from/to, invert, release at the bottom. It overrides the scenes (like group colours).
  **⚙ per channel:** “follows the fader” (0–100 %) or “fixed” with a value 0–255 – the fixed value applies as soon as the fader is above 0;
  at the bottom everything is released (running scenes apply again). Example Eurolite LED Theatre COB 200 WW/CW: dimmer follows, warm white
  fixed 255, cold white fixed 0 – so the lamp lights up at 1 %. **＋ Dimmer + white full** creates such a channel group from the chosen fixtures.
- **Buttons & faders:** also next/previous page, next layout, tap tempo and light to music on/off via key or MIDI.

### Groups

“Arrangement for RGB patterns” defines how the fixtures hang next to each other: large fields with name, head and address; drag fixtures to swap them;
use ＋/✕ on the column and row numbers to insert or delete empty columns/rows. Fixtures added to the group later without a position appear
at the top under **“Not placed yet”** – drag them onto the grid or use “Place all” (otherwise they get no RGB pattern).

**✨ Suggest groups & palettes** (also under Palettes and in “First steps”): LightDeck suggests groups per fixture type, “All RGB”, “All dimmers”,
“All moving heads” and – if the fixtures are placed in the room – Left/Right/Front/Back, plus palettes for colours (basic colours, white, warm and
cold white depending on the channels), intensity 25/50/75/100 % and rough positions for moving heads (centre, audience, stage, ceiling – adjust
afterwards). Colour wheel colours from the fixture file become small scenes in the folder “Colour wheel”. Only ticked items are created; anything
that already exists (same name or content) is greyed out.

### DMX & inputs, mixer

- **DMX & inputs:** where the light goes; search for **USB DMX adapters** and set their type (e.g. Enttec Pro or Open DMX); Art-Net/sACN via ⚙.
- **Several outputs per universe** (as in QLC+): **＋ Output** adds e.g. USB DMX to the fixtures **and** Art-Net to a visualizer – all outputs
  get the same values. Per output: ⚙ settings, ⏸ pause (holds the last values), ⬛ blackout for this output only, ✕ remove. Pause and blackout last
  until restart (as in QLC+ 5) and show a yellow band at the top. For the input, LightDeck picks the matching **feedback** (LEDs/motor faders), changeable under “Feedback to”.
- **🔊 Audio** (at the bottom of DMX & inputs): audio output with buffer, audio input with sample rate, mono/stereo and level meter. Applies to the device, not the project.
- **For the original QLC+:** Projects › **⬇ For the original QLC+ (ZIP)** bundles project, custom fixture types, instructions and the companion file
  `<project>.lightdeck.json` and warns about what QLC+ does not know (show fades “bake in” or “warn only”, default under ⚙ › Project).
  If a project was saved in the original QLC+, LightDeck restores layouts, songs etc. from the companion file when opening, after asking.
- **Buttons & faders:** learn MIDI controllers or push buttons and assign them to scenes, cue list “Next”, master or blackout – works even without an open browser.
- **⌨ Numpad for LightDeck only** (Linux/Raspberry Pi, at the top of “Buttons & faders”): choose a USB or wireless numpad – it then belongs entirely to
  LightDeck and **no longer types anywhere else** (not even on the Pi's screen). You assign the keys as with a controller
  (＋ Mapping, press the key) or via **Presets**: Enter = cue list next, − = back, 0 = all off, comma = Blackout, 1–9 = scenes on/off.
  You can unplug and plug it back in at any time; “– no numpad –” releases it again.
- **Mixer:** all DMX addresses as faders, shows the output of QLC+ (which fixture responds?), save the values you set with “As scene …”.
- **🆘 Emergency looks** (below “All off fades out in”): up to 4 scenes or cue lists with names – see “All off and Release”.
- **📋 Input log** (at the bottom of “Buttons & faders”, expand it): shows all incoming signals live – MIDI, OSC, DMX input, buttons, numpad – with
  time, source, channel, value and what they triggered (or “not assigned”). Handy to check whether a key arrives at all.
  **⏸ Pause** freezes the list, **🗑 Clear** empties it. The server only sends the signals while the log is open.

### Smart Home: Philips Hue

Hue lamps can be controlled like stage lights – in scenes, songs, cue lists, layouts and the room view. Meant for moods and calm
transitions (living room, parish hall, foyer), not for fast chases or strobe: Hue lamps react with a short delay and their colours
look a little different from DMX fixtures.

**Set up once** (Setup › **Smart Home**, pairing as admin only):
1. In the **Hue app**, create an area under Settings › **Entertainment areas** with the lamps LightDeck should control.
2. In LightDeck, **🔍 Search for bridge in the network** – or enter the IP address (Hue app: Settings › Bridges › ⓘ).
3. Press the **round button on top of the bridge** and tap **Pair** within 30 seconds. LightDeck remembers the bridge certificate and
   from then on only talks to exactly this bridge.
4. Choose the **entertainment area** (happens automatically if there is only one).
5. **Create as lamps** (mode “Colour + white”, “white only” or “brightness only”): one “Smart-Home-Lampe” per Hue lamp, named as in the
   Hue app – in its own universe “Smart Home” whose output is already set correctly.
6. **✨ Flash all briefly** shows whether everything arrives.

**Lamp types (mode “Automatic”):** when creating, LightDeck detects the type from the bridge’s information. A **gradient strip**
(Hue Gradient Lightstrip) becomes **one** fixture with one head per segment – each segment gets its own colour, in scenes, colour picker
and patterns like an LED bar. **E27 bulbs** become “White and Color Ambiance E27” or “White Ambiance E27”, unknown lamps “Smart-Home-Lampe”
as before. The types are listed under Setup › Fixture types › **Smart Home**.

**In the room view** Smart Home lamps only light their surroundings: bulb almost all round (300°) with about 4 m range, strip wide to one
side (120°) with 1.5 m, spot narrow (40°) with 6 m, table lamp 160° with 2.5 m. In **Room** tap the lamp: **shape**, **range**, for strips
**length** and **rotation** (⟳ 90°, key R or drag the blue handle ⟳ in the floor plan). The direction (e.g. towards the wall behind the TV)
is set by the **target point**, as with spotlights.

**When do the lamps belong to LightDeck?** Only while one of these lamps is **on** in LightDeck. Then the Hue stream runs and the Hue
app cannot control the lamps. When everything is off in LightDeck, it releases the lamps after **10 seconds** – the Hue app, switches
and automations work again.

**⏹ Release Hue:** while the stream runs, a red **⏹ Hue** button is shown in the header. Tapping it releases the lamps immediately
(operator and above). LightDeck only takes them over again once everything was off and something is switched on again – or with
**↻ Take over again** on the Smart Home page.

**Closing the page:** the stream keeps running on the server even when the browser is closed. That is why the browser asks before
closing (“Leave site?” – LightDeck cannot change that text). To give the lamps back, tap **⏹ Hue** first.

**Security:** the bridge keys are stored only on the LightDeck device (file `lightdeck-smarthome.json` in the `.qlcplus` folder, readable
by the owner only). They are not in the project, the export or the backup and never reach the browser. LightDeck only talks to bridges
in the local network.

**Messages:** “button not pressed” → press the button, pair again. “different certificate” → is it really your bridge? Otherwise unpair
and pair again. “stream rejected” → is Hue Sync or another entertainment app running?

**Unpair:** only deletes LightDeck’s copy of the key. On the bridge it stays valid – in the Hue app remove the entry
“lightdeck_console” under Settings › **Apps** if LightDeck should no longer use the bridge.

### WLED (LED strips) via Art-Net or sACN

WLED (ESP32/ESP8266 LED controller) understands DMX over the network directly – no smart home output needed:
1. Setup › **DMX & inputs**: choose the output **Art-Net** or **E1.31 (sACN)** for a universe (IP of the WLED device or broadcast).
2. In WLED under **Config › Sync Interfaces › Realtime** enable “Receive UDP realtime”, type **E1.31 (sACN)** or **Art-Net**, enter
   **Universe** and **DMX start address**, **DMX mode** e.g. “Multi RGB” (3 channels per LED group) or “Single RGB” (whole strip one colour).
3. In LightDeck add matching fixtures (e.g. “Generic RGB” per LED group) from that address.

## Room (technician and above)

Room, furniture and fixture positions for the room view.
- **Select several:** Ctrl+click, the “☐ Multiple” switch (phone/tablet) or drag a frame in the floor plan; values in the form then apply to all of them.
- **One axis only:** toggle “free · X · Height · Depth”. **Arrange** (with two or more selected): together, row, same X/height/depth, centred.
- **Furniture** can also be tapped and moved in the **3D view** (tab “Furniture & room”, then “3D”).
- Zoom the floor plan with the mouse wheel or two fingers, pan with one finger on an empty area; “⤢ Fit” shows everything again.
- **⌂ As start viewpoint** (3D): saves the current viewpoint – the 3D view starts with it when opening or
  reloading, on all devices. Under “Viewpoint …”, “⌂ Start viewpoint” jumps back to it at any time.

### Own 3D models (altar, organ, pulpit, truss, stage set …)

Tab “Furniture & room” › **“＋ Own 3D model …”** and choose a **Wavefront file (.obj)** – or drag the file onto the floor plan.
Blender, SketchUp and many model websites export such files.
- The model then stands on the floor (or the platform below it), in the middle of the room, **longest edge 2 m**. Set the right size
  with **Scale** or **Height (m)**; **Rotation (°)** is free, <kbd>R</kbd> rotates by 90°. Colour, name, moving, duplicating and
  deleting work like for other furniture. Light falls on the real shape of the model and is blocked by it.
- **Is the model lying on its side?** Many exports use “Z up”: tick “Z points up” beforehand or press “↻ Tip over” afterwards
  (press again = back).
- Limits: file at most **3 MB**, at most **5000 triangles** – more are simplified automatically (coarser) when importing;
  if that is not possible, reduce it in your 3D program first (Blender: “Decimate”). Only the shape (v/f) is read, no textures
  or material colours.
- A model can be placed several times: button with its name under “Own models”. It is stored compactly in the project
  (rounded to millimetres); if it is no longer used anywhere, it is dropped when saving.

## Voice and dictation

**Voice commands only work in German.** LightDeck understands German commands only, even when the interface is in English – so the
example commands below are given in German (with an English explanation).

Wherever LightDeck understands speech you can also **type** – and on a phone simply use the **keyboard's dictation feature** (🎤 on the
keyboard, set to German): the phone writes what you say into the field and LightDeck interprets it.

**LightDeck's 🎙 microphone** uses the browser's speech recognition:
- **Chrome/Edge** send the speech to Google's or Microsoft's service – this needs **internet**. Without internet: keyboard dictation or typing.
- The microphone only works over **https** (see [HTTPS.md](HTTPS.md)). Keyboard dictation always works.
- Firefox has no speech recognition – type or dictate there.

### Commands when operating (🎙 at the top or the command field)

- “**Gottesdienst an**”, “Lobpreis Blau aus”, “Abendmahl-Licht aus” – scenes and cue lists (“… an” = on, “… aus” = off)
- “**Master 50 Prozent**”, “heller” (brighter), “dunkler” (darker), “**Blackout**”, “Blackout aus”, “**alles aus**” (all off)
- “**Altar blau**”, “Pfeiler warmweiß 50 Prozent”, “**Orgel Scheinwerfer 80 Prozent**”, “Links aus”, “**Links freigeben**” (release), “alle rot” (all red) – groups
- “Fader Altar auf 70” (to 70) – a fader from a layout
- Several at once: “Gottesdienst an und Master 80” (“und” = and)

Names don't have to match exactly: hyphens, words run together (“Orgelscheinwerfer”) and small mishearings are fine.
If several scenes match (“Lobpreis an”), LightDeck asks.

### Creating fixtures (Setup › Fixtures › 🎙 By voice / text)

Each announcement fills cards (“Lampe 1”, “Lampe 2” …); anything missing is marked yellow. Only “fertig” (done) – or the button – creates the fixtures.
- “**Neue Lampe** Typ Stairville Par 36, Name Kanzel, Adresse 40” – new fixture with type, name and address
- “**3 neue Lampen** Typ Eurolite LED Par, Gruppe Altar” – three identical fixtures one after the other, straight into a group
- “**Lampe 2** Adresse 50”, “Lampe 2 Name Taufbecken”, “Universe 2”, “8 Kanäle” (chooses the mode with 8 channels)
- “lösche Lampe 3” (delete fixture 3), “von vorne” (start over), “**fertig**” (done)

Without an address, LightDeck takes the next free one.

**Finding a fixture type:** simply say the manufacturer or model, even without “Typ” – e.g. “Lightmaxx”. If several fixtures match, the card shows
numbered **suggestions**. Being more specific (“Lightmaxx Vega”) narrows them down; if only one remains, it is selected. Otherwise tap it or
say “**Nummer 2**” / “den zweiten” (the second one). Inaccurately heard names (“Eurolight”) still find the right one.

## Service: planner, presentation, blind preparation, maintenance

- **Planner** (Setup › Service › Planner): paste a song list (one line per song or agenda item) or fetch it from **ChurchTools**
  (enter the address and login token once as admin; the token stays on the device). Choose a mood for each song –
  remembered assignments and scenes whose name appears in the title are suggested. **📷** in each row saves the light that is currently on as a new scene for this item. “Create cue list” creates a cue list
  (note = song title, “Next” as usual) and remembers the “Song → mood” assignment.
  - **How lines are recognised:** lines starting with Predigt, Gebet, Lesung, Begrüßung, Abkündigung, Segen, Kollekte, Andacht, Abendmahl,
    Taufe, Anspiel, Pause, Moderation, Vorspiel or Nachspiel are agenda items; everything else is a song. To decide yourself, start the line
    with “Song: …” or “Item: …” (German “Lied:” / “Punkt:” works too). A title as in Setup › Songs (case does not matter) uses that song with its parts.
    “How to write the list” below the text field shows this with an example.
  - The **mood selection** is grouped and alphabetical: first 🎵 Songs (by their folders), then scenes, cue lists, patterns … each by folder.
    Songs get a folder in the song editor (field “Folder”), e.g. for themes like “Advent”.
- **Songs** (Setup › Service › Songs): set up each song once, the planner uses it for every service.
  **Base** = the basic mood of the song (choose a scene, “📷 use current light” or “＋ new scene”). **Parts** (intro, verse, chorus,
  bridge …) build on the base: “like base” or changes – **energy** darker/brighter in steps of 10 %, **colour** for a group or for
  fixtures you tap in the room view (🎯), **effects** (RGB matrix, movement, chaser) and the fade time.
  The tile shows what changes (“−50 % · Stage blue”), ↺ resets the part to the base, ▶ Play plays it as a **preview** – only one runs at a time: a new part ends the previous one. The bar at the top (“Preview running: song › part – ■ End preview”) stays visible while scrolling and the tile is marked; leaving Songs or Setup ends the preview. If a song is running in the service, it is shown separately below (“Running live: …”).
  **Play at the top:** the song header has “▶ Play base” and “▶ Play part “Chorus”” (the selected part) and ■ Stop – the same single preview as ▶ Play in the part. If you change the base while a preview runs (another scene, a copy, values), the light switches cleanly at once: the old scene goes off, the new one on; a part is recalculated with the new base and shown again right away.
  **Scene in the song:** below the base you find its card – colour per group (with white/amber/UV in the colour picker) and brightness, “Exceptions per fixture” collapsible (colour, brightness, channels). Changes go straight into the base scene and the parts follow. If several songs use the same base (“used by 3 songs”), the card is locked and names the other songs: **“⧉ Copy for this song”** creates a copy “Song – Base” in the song’s folder with one tap, makes it the base and unlocks the card (↶ Undo takes the old base again and deletes the copy); “Edit here anyway” changes the shared scene.
  **“⤢ Open in scene editor”** opens the full scene editor as a drawer over the song (tablet/PC on the right, phone from the bottom); “✓ Done” closes it and you are back in the song at the same part. Less frequent things are under “More” (energy per group, channels, effects, part note; notes & line-up of the song) – once opened it stays open on this device. Duplicate, Export, Recalculate and Delete are in the “⋯” next to the title.
  **Energy for group …** or **＋ Energy for selection** makes only these fixtures brighter/darker (“Stage −30 %”). **Channels**: select fixtures in
  the room view and set them in the bar under “🎚 Channels …” (e.g. strobe or white only for these fixtures) – the channel type is stored, so it still
  fits after a new base or on another device.
  **Order**: tap parts to append them (repeats allowed), move by dragging (PC) or tap and ◀ ▶.
  **Remove a part** (e.g. pre-chorus, bridge, ending): “✕” at the top right of the tile or “✕ Remove part” in the part – after confirming, it disappears from the order, its part scene is deleted and the song cue list is rebuilt. Change a part’s name and kind in the part (fields “Name” and “Kind”).
  This creates real scenes “Song › Part” in QLC+ (with effects a collection “Song › Part ✦”) and a cue list “Song: title”
  (one step per part, waits for “Next”). When the base changes, LightDeck recalculates the parts – their own changes stay.
  In the **planner** a song with the same title automatically gets its song cue list. Every song row without a song shows the field **Song name** – prefilled with the title without the leading number (“1.”, “EG 123:”, “No. 4 –”), editable. If a song with this name already exists, it shows “🎵 exists” and is used. “**🎵＋ Create all new songs (n)**” creates all missing songs at once (verse + chorus, base = chosen scene) without leaving the planner and uses them as the mood; “🎵＋ create as song” does this for one row, “✎ edit” opens the song. The row’s title (note in the cue list) stays as it is.
- **Function selections** (Operate › Cue list, Setup › Cue lists, step editor, layout elements, planner, schedules, keys & faders, presentation, songs …) are grouped and alphabetical everywhere: “🎵 Songs (› folder)” separate from real cue lists (“Cue lists › folder”), then scenes, sequences, RGB patterns, movements, collections, shows … each by folder.
- **Sharing songs** (Setup › Service › Songs): “⬇ Export” in a song (or “⬇ Export all” above the list) downloads a file `<title>.ldcsong` –
  with base, part scenes, effects, song cue list, the fixtures and groups it uses and custom fixture types. “⬆ Import song …” on another
  device or in another project first shows what will happen: per fixture “use existing fixture” (same type; the identical fixture is
  preselected) or “＋ add new” (with address; if it is taken, the next free one), install missing fixture types from the file, and for an
  existing title “add as … (2)” or “replace the existing song”. Only “Import” creates everything. Fixtures and functions can be undone in one
  step via ☰ › Undo; the entry in the song list stays (delete the song then).
  If scenes or cue lists from the file already exist exactly like that (e.g. importing again into the same project), they show “exists – will be used”
  and are reused instead of being copied as “… (2)”. Part scenes and the song cue list belong to the song – reused only with “replace the existing song”.
- **Song view** (Cue list › switch “List | Song”, also as layout element “Song” for kiosk/Pi): the running song shown large with its parts
  as tiles in order (current part bright, next one dashed). Tap a part to jump to it, **Next** goes to the next one – at the end of the song it
  stays; “next song ▶” changes deliberately. “Jump” goes to the next part of a type (e.g. chorus). If the service cue list from the planner is running,
  LightDeck jumps to the song inside it; otherwise the song runs on its own. All devices show the same state. Under Buttons & faders
  (also numpad) there are “Song: next/back/next song/previous song/stop” and “Song: jump to part type”.
- **Songs in the cue list** (Cue list › List): steps that are a song show 🎵, title and parts (“Verse › Chorus …”). In the running song the parts can be tapped (current one bright, next one dashed) with ◀ and Next ▶, and a slim bar at the top (“🎵 Title · Chorus · next: Verse”, ◀, Next ▶) stays visible while scrolling – Next there goes to the next part, the big Next button to the next item of the service. The step editor, Setup › Cue lists and All functions also mark songs and song parts with 🎵.
- **Presentation – light follows the slide** (Setup › Service › Presentation): switch on “Light follows the presentation”, choose the program.
  When the song or part (verse, chorus …) changes in the lyrics program, LightDeck switches to the matching part of the song from
  Setup › Songs (like tapping in the song view, with the service cue list and fade time). “Test connection” checks address and port.
  - **OpenLP 3.x**: Settings › Remote, enable network access. Port 4316 (HTTP) and 4317 (WebSocket, reports at once;
    without it LightDeck asks every 0.7 s). Part = verse tag (V1, C1, B1 …). Readings (Bible) and custom slides count as non-song.
  - **ProPresenter 7.9 or later**: Settings › Network › “Enable Network”, enter the port shown there (there is no fixed default
    port). Part = group name of the slide (“Verse 1”, “Chorus”). With a stream (instant), otherwise polling.
  - **SongBeamer 6.04 or later**: Extras › “Midi / OSC Setup”, switch on OSC, port 10023. Part = verse marker (“Vers 1”, “Refrain”),
    song = `.sng` file; other files = non-song. LightDeck renews the subscription (`/xremote`) every 8 s and only accepts answers from the configured computer.
  - **PowerPoint (Windows)**: PowerPoint has no network access – a small helper (`lightdeck-powerpoint.ps1`, PowerShell, plain text,
    no installation) runs on the presentation PC. Download it in LightDeck (program “PowerPoint”) and compare the **SHA-256** checksum shown:
    `Get-FileHash lightdeck-powerpoint.ps1`. Start it in the file’s folder:
    `powershell -ExecutionPolicy Bypass -File lightdeck-powerpoint.ps1 -Url http://<LightDeck>:9999 -Key <key>` (Windows PowerShell 5.1;
    “Bypass” only applies to this call, the PC’s policy stays). Structure: one **section** per song (Home › Section), otherwise the file name
    counts; part = marker in the **notes** in square brackets, e.g. `[Chorus]`, `[Verse 2]`; `[Reading]`/`[Announcement]` = non-song.
    Autostart: put a shortcut with this command into `shell:startup`. Stop: Ctrl+C or close the window. Instead of `-Key` the environment variable `LIGHTDECK_KEY` works too (then the key is not in the process list). “Create new key” (admin only) makes the old one invalid. Only an admin changes program, computer and port.
  - **PowerPoint: one file with all songs** (even without titles, sections or notes – Setup › Service › Presentation › **Match slides**):
    once per file the helper sends the slide count, file name, a checksum of the texts and the short visible text of every slide (at most
    300 characters per slide), after that only the slide number. LightDeck suggests which slides belong to which song: a **title slide** that
    matches a song from Setup › Songs starts that song; an **empty/black slide** separates songs; without either, the **order of the songs in the
    service cue list** applies (selectable above, default: the running or newest cue list with songs), and the borders go where the text no
    longer fits the song (a repeating chorus keeps a song together). Parts: the repeated block = **chorus**, the others in order **verse 1, 2, 3**;
    a short first/last block = intro/ending. Close calls are marked ⚠ **uncertain** – please check them. The list shows every slide with the start
    of its text, coloured per song. **Tap** a slide: “New song from here”, choose the song, “Part from here”, kind (song, no song, reading,
    announcement). **Drag ⇕** or use ▲/▼ to move a song border. “Suggest again” recalculates (e.g. after choosing another cue list), “Accept
    suggestion” saves. Saved **per file**; when the same file comes again, the mapping applies right away. Another file with the same songs (different
    order) is recognised by the song texts of files already mapped. While following, the slide then switches song and part as above (manual
    takes precedence, non-song, unknown → light stays). **Simple mode** (Follow: “simple: new song … = next cue list step”): an empty slide or a
    title slide moves the chosen cue list one step on (once per border, forward only), otherwise the light stays.
  - **Other programs and scripts**: `POST /api/v2/present` with header `X-LightDeck-Key: <key>` and JSON
    `{"song": "…", "part": "Chorus", "index": 3, "type": "song|reading|other|blank"}`. **Deprecated:** `GET /api/v2/present?key=…&song=…&slide=…`
    (the key ends up in histories and logs) – still works, please switch to POST. OSC and MIDI work via DMX & inputs › Buttons & faders.
  - **Following**: “the song parts” (default) or “the cue list: every new slide = cue list next” (previous behaviour).
    **Unknown song**: the light stays, hint “Unknown song – assign?” (Operate › Cue list and Setup); one tap stores the assignment
    in the project (also: choosing a song by hand while an unknown one is shown). Titles are compared ignoring umlauts, punctuation and small typos.
    **Non-song** (reading, announcement, sermon): its own mood, optionally a second one for readings; empty/black slide: the light stays.
    “Assignments” lists learned songs and your own part markers (e.g. “Tag” = ending) to change and delete.
  - **Manual has priority**: whoever taps a part or song by hand pauses following **until the next song** (default; otherwise the next
    slide would overwrite the decision right away) – or, configurable, it keeps following at once. **Operate › Cue list** shows a bar
    “🔗 following OpenLP – song · part” with **⏸ Follow off** (quick off, operator and up) or **▶ follow again**.
  - Song → mood (for songs not in Setup › Songs) and rules like “slide contains ‘Blessing’ → start scene” still apply.
    Runs on the device, even without an open browser. **Security**: LightDeck only connects to the configured computer in the local network, follows no
    redirects, limits time and size; presentation data can only select existing songs and parts. OpenLP, ProPresenter and SongBeamer
    have no login of their own – only run them in your own protected network.
- **Blind** (Setup › Scenes, switch “🙈 Blind”): changes are only noted, everything in the room stays as it is –
  e.g. during the sermon. “Apply” (or “Apply all” for several scenes) sends them to QLC+, “Discard” throws them away.
- **Maintenance**: Setup › Fixtures › “Maintenance – operating hours per fixture” counts how long each fixture has been lit (reset after replacement,
  notice after a number of hours). ⚠ in the header reports when a universe with fixtures has no output or the DMX adapter is missing
  (e.g. unplugged). DMX doesn't report anything back – whether an individual fixture “responds” could only be checked with RDM-capable fixtures and adapters.

## Saving and start project

☰ → **Projects …** → enter a name → **Save as**. After that, ☰ → **💾 Save** is enough. The previous version is kept each time
(up to 20). With **as start project**, the project is loaded automatically at start-up.

**Printing:** ☰ › “🖨 Print / PDF …” opens a dialogue with a preview. At the top choose what to print:
- **Cue list** – one cue list step by step (preselected: the one chosen under Operate › Cue list): number, title, step note, function and
  function note. If a step is a song, it also shows the base scene with its colours per group (“Left: warm white 67 %”), the parts in order with
  their changes (“Chorus – +20 % · Left yellow”) and crossfade time, the song and part notes and the line-up.
- **Song(s)** – one song or all songs of the library, part by part.
- **Project overview** – patch list, groups, cue lists, scenes, palettes (each can be switched off).

Below, what goes on the page: notes, line-up, base scene, song parts, times (fade in/hold), colour swatches or **black-and-white friendly**
(colour names only), **space for your own notes** per step (none/little/medium/a lot, as lines or an empty box; in landscape to the right of the step),
optionally a full page of notes at the end, each song on a new page, portrait or landscape, large font and extra text in the header
(e.g. “Service 24 Dec, 4 pm”). The device remembers the settings. “🖨 Print / Save as PDF” opens the document and the browser's print dialogue –
where it can also be saved as a PDF. Setup › Fixtures › “🖨 Print / PDF” starts with the project overview.

**Take over from another project (technician):** ☰ › Projects › “⊕ Take over from another project …” brings parts of another project file (.qxw, e.g. “⬇ Download as .qxw” from another device) into the current project without replacing it. Drop the file or pick it, then tick fixtures, groups, functions and palettes. Whatever a function needs (sub-functions, fixtures, groups, palettes) is ticked automatically (“needed”). New fixtures get free DMX addresses (the old ones if possible), duplicate names get the suffix “(2)”. With “Reuse identical fixtures”, imported scenes point to existing fixtures with the same name, type and mode instead of creating them twice. Custom fixture types contained in the file are added to the library. Channel groups, layouts and room positions are not taken over. ☰ › Undo reverts everything in one step.

**Backup:** ☰ › Projects › “⬇ Device backup” downloads all projects, the start project, custom fixture definitions and settings into one file. On a new Pi, restore it with “⬆ Restore backup”. Passwords and PINs are not included – set them again afterwards.

**Automatic backup (admin):** ☰ › Projects › “Automatic backup” creates a backup on the device daily (or every 12/6/1 hours) – only if something has changed; the last 10 are kept. There you can also “Back up now” and restore an older backup.

**Autosave:** the default is **“on every change”**: a few seconds after the last change (at the latest after 30 s during continuous changes) a project with a name is saved. The top bar then shows **“✓ saved”**, while saving **“⟳ saving …”** (the status dot pulses blue), with open changes **“● unsaved – save”**. Each automatic state stays under ☰ › Projects › Versions as a version marked **“Autosave”**; saving by hand (💾 Save or “unsaved – save”) creates its own **“manual”** state. Both can be opened – so you can always get back to your last own state. The last 20 autosave and the last 20 manual states are kept. A project without a name is not saved automatically; a hint “Give it a name …” appears once. Change it (admin) under ⚙ Settings › Project: “on every change”, “every N minutes” or “off”. If it is the start project, the Pi starts with the last saved state after a power cut.

## ⚙ Settings

☰ › **⚙ Settings …** bundles everything you rarely change in tabs (full screen on a phone). You can also open it directly via the address, e.g. `…/app/#einstellungen/zugang`.

- **📱 This device** (only this browser): language, 📝 show notes, room view quality (automatic, high, economical – economical saves battery and older tablets), ping next to the status dot, keep screen on (if the browser supports it, usually only via https), font size (normal/large), vibrate on tap (Android), 🔔 warnings as notifications.
- **📁 Project** (technician and above): autosave, startup function, “All off” fade time, mix in white/amber and the emergency looks. The last three are also under Setup › DMX & inputs – they are the same settings.
- **📶 Connection & devices:** QR code and link for tablets, kiosk link, list of connected devices (technician and above; role, who, since when – only the admin sees the IP address), state of this connection and “Reconnect”; under “Pro” the connection check timings.
- **🔐 Access:** who is signed in (change own password, sign out) and the overview **“Who may do what?”** – see below.
- **🛠 System:** update, backups, log, restart, classic QLC+ interface.

## Roles, PINs and guest access

**Access in the settings (admin):** ⚙ Settings › Access shows a table **“Who may do what?”** at the top: guest (watch), operator (operate), technician (also set up), admin (everything) – for each role whether a PIN or an account with password is set up. Below: “**Allowed without sign-in**” as a switch (and what is allowed without sign-in), set/change/delete PINs, accounts with password, **signed-in devices** (role, since when; “Sign out” ends the sign-in of that device immediately), the AI assistant and the admin log.

- **Guest** (not logged in): view only. Can be switched off.
- **Operator**: operate (tiles, cue list, master, blackout).
- **Technician**: additionally set up, save.
- **Admin**: additionally DMX & inputs, open/replace projects, users and PINs.

For everyday use there is a **PIN per role** (e.g. for the tablet at the altar): as admin **⚙ Settings › Access**. Guest access can also be
switched off there. You change your own password under ☰ → **Change own password …** (please do so right after the first login).

**Log and restart (admin):** ⚙ Settings › System › “Log” shows who changed what and when, plus logins and failed attempts. If LightDeck Console runs as a service or in a Docker container, it can also be restarted there; the browsers reconnect automatically afterwards.

**Without a password:** ⚙ Settings › “Access” › “Without logging in, people may …”: view only (default), operate, operate and set up, or everything. With “everything” nobody needs a password – but then anyone on the Wi-Fi can change everything; only use this on a protected network.

**Warnings:** if LightDeck restarts (e.g. after an update) or a universe with fixtures loses its output (USB DMX adapter unplugged), a notice appears at the top and the phone vibrates. ⚙ Settings › This device › “🔔 Warnings as notifications” also shows them as system notifications while the app is open (https only).

## AI assistant (MCP)

An AI program such as **Claude Code** can read your project and advise you while preparing: which groups and palettes exist,
what a scene shows (colours and intensity per group), how a song is built, what is lit right now. It follows the LightDeck rules
(groups instead of single fixtures, reuse what exists, songs = base + changes). With the role **“prepare”** it can also create things on request (see below).

**Setup (Admin):** **⚙ Settings › Access** › section **🤖 AI assistant (MCP)**:
1. Switch on **Allow AI access** (default: off – then the interface does not exist at all).
2. **🔑 Create key**. The key is shown **only once** – copy it right away. Later you can only create a new one.
3. Copy the ready-made **command for Claude Code** and run it in the terminal of the computer running Claude Code:
   `claude mcp add --transport http lightdeck http://<device>:9999/mcp --header "Authorization: Bearer <key>"`.
   If the command contains `127.0.0.1` or `localhost`, use one of the addresses shown below it for another computer.
4. Then ask Claude Code, e.g.: “Look at my lighting project and suggest a calm song mood for ‘Amazing Grace’.”

**Safety:** Only use it in your own network (e.g. at home). Treat the key like a password, do not share it and do not paste it
into projects or chats – it is never saved or exported with the project. **Revoke key** locks out all connected programs at once;
switching off hides the interface. Every access is listed in ⚙ Settings › System › “Log”. Too many wrong keys block the address for one
minute. The role “prepare” lets the AI create things (see below) – never access, network, updates, opening projects or patching fixtures.

**Let it prepare (role “prepare”):** The AI creates scenes (values per group), songs (base + parts, exactly like Setup › Songs),
RGB patterns and movements, cue lists, service plans (like the planner), groups and palettes. Changes apply immediately – secured like this:
- Before the **first change** of an AI session LightDeck backs up the project (☰ › Projects › Backups, “🤖 before AI change”).
- Everything created carries a **🤖** (in lists and selection fields). **“✓ accept”** in the scene or song editor removes it;
  it also disappears when a person changes the scene.
- Every AI change shows a notice at the top. ⚙ Settings › Access › **Changes by the AI** lists every change (newest first) with
  **↺ undo**; **⟲ Undo session** loads the project from the backup (after asking – later changes by people are lost as well).
  Undo never deletes what a person accepted or changed.
- **Existing work stays protected:** the AI only changes, renames, moves or deletes what an AI created (🤖). For your scenes and
  songs it creates a copy “… (KI)” and changes that. The switch **“AI may also change existing (human-made) scenes and songs”**
  (default off) allows it directly – at most 20 things per session. It never deletes existing things. A “confirmation” by the AI
  itself does not count.
- **↺ undo** does not reset anything that was changed afterwards (by you or a later AI change) – the log then says “Changed
  afterwards – not reset”. If the backup of a session has been deleted meanwhile, only single undo is possible.

**Looking at it:** the AI can look at the light without switching anything on: a **picture of the room from above** (drawn by
LightDeck itself, for the current output or a scene or song part), a **description in words** (front/back, left/right, per group) and –
if LightDeck is open in a browser – a **3D picture** like the Room view (the device draws it invisibly, the display does not change; a PC
answers before phones and tablets). With the switch **“AI may switch on lights for viewing”** (default off) it may briefly show a scene on
the **real lights**: all devices show “🤖 AI is showing: …” with **■ Stop** at the top; it switches off by itself after 5 minutes at most,
and never while a service cue list or a song is running.

## Light in 5 minutes: assistant and mood packs

### 🪄 Setup assistant “Light in 5 minutes”

For new projects: **☰ › Projects › 🪄 New project with assistant …**, **☰ › First steps** or the button on an empty project
(Operate, Setup › Fixtures). Six steps, the bar at the top shows where you are; **◀ Back** works at any time.

1. **Room:** choose a room similar to yours (quick pick or **Choose room …** with sliders for the size) – or no room.
2. **Lamps:** search by manufacturer or model (tab **DMX** or **🏠 Smart home**), quantity, mode and **Where do they hang?** (front, back/above
   the stage, on the walls, on the floor). **📷 Photo of the type plate** shows the photo next to the search so you can copy manufacturer and
   model – the photo stays on the device. **🤷 I don’t know** offers RGB PAR, RGBW PAR, dimmer and moving head with a hint which mode to set
   on the lamp.
3. **Connection:** USB DMX adapter (a plugged-in adapter is already selected), Art-Net, sACN, smart home (**Pair Hue …** jumps to the
   smart home page, **🪄 Back to the assistant** at the bottom right returns) or “Set up later”.
4. **Addresses:** consecutive and without overlaps, as a list with the address to set on each lamp (**🖨 print**).
5. **Groups & moods:** groups by lamp type and position, plus a mood pack (see below) with preview. For operating there is the layout
   “Automatic”. **✓ Apply** creates everything – nothing changes before that. If the project is not empty, it is replaced after a
   confirmation (admins only).
6. **Test:** **💡** flashes a lamp – if the right one lights up, **✓**, otherwise **✗** (then check address and mode on the lamp).
   **🔎 Flash all one after another** and **✓ Ready for the event?** check the rest. Afterwards the project is **not saved yet**: **💾 Save**
   it with a name – or **↶ Discard**, then the project is empty again.

### ✨ Mood packs by occasion

**Setup › Scenes › ✨ Mood pack …** (also on empty pages and in the assistant). Choose the occasion – **church service, concert, theatre,
talk, party, wedding** – and a colour palette. One tap creates for the **existing** lamps and groups:

- **Scenes** (e.g. base light, sermon, prayer, worship, blessing) matching each lamp’s position: **front light** (in front of the stage,
  warm white for faces), **back light** (above/on the stage, in colour), **wall** (washers on the side walls). Lamps without colour mixing
  (dimmer, halogen, colour temperature) get white or stay dark for colours, UV only in “Black light”, moving heads point at the centre of
  the stage.
- a **cue list** with notes (e.g. from “Prelude / entrance” to “Postlude / exit”, waits for “Next”), for concert and party a looping
  **colour change**, for theatre a **thunderstorm**.
- **Effects:** sequences (chase, wave, rainbow), an RGB pattern on a group of colour lamps and movements for moving heads.

You see everything with names and colour swatches first and can untick single items. **↶ Undo** (right away or later via “Last created …
↶ Undo”) deletes exactly the created items again.

## Before the event: readiness check, find lamp, terms

### ✓ Ready for the event? (health check)

One button checks everything that can go wrong before a service or concert: **🧰 Tools › ✓ Ready for the event?**, **☰ › Help**, or
at the very top of **Setup › ⌂ Overview** (which also shows when it was last checked).

- **Checked:** connection to the console (response time, drops), whether every universe in use has an output and the output is not
  paused or blacked out, whether there is a real DMX adapter or network output, blackout and master, addresses (overlaps, channels
  beyond 512), lamps without a fixture type, whether the project has a name and is saved, autosave, age of the last backup (admin),
  Smart Home and HTTPS certificate (if set up), audio input (if “light to music” is on), battery and “Keep screen on” of this device,
  and whether the console and device clocks match.
- **Result:** “All set ✓” or a list by **error**, **warning** and **notice** with a short explanation. **Fix ↗** jumps straight to the
  right place (e.g. Setup › DMX & inputs or the lamp in the fixture list) – technicians and admins may do this; everyone else sees the
  result and lets them know. “✓ … checks passed” lists what is fine.
- **💡 Light test:** all lamps flash briefly one after another with the name shown large – so you can see whether they all light up.
- Free disk space on the console is not part of the check (yet).

### 🔎 Find lamp

**Setup › Fixtures › 🔎 Find lamp** or **Room › 🔎 Find lamp …** – two ways:

- **Which lamp is it?** All lamps flash one after another with the name shown large. When the lamp you are looking for flashes on the
  ceiling, tap **✓ This one!** – it is marked in the fixture list (or selected in the room). ◀ ▶ step through, ⏸ pauses.
- **Where does it hang?** One lamp flashes; tap its spot on the **floor plan**. The position is saved and the next one flashes.
  **Skip**, **◀** back and **↶ Undo** work at any time; two fingers pan and zoom the floor plan. The room builds itself along the way.
  With “only lamps without a place in the room” you only get those not placed yet.
- Lamps in the pool are left out. The height stays as it is – you can adjust it in the room afterwards.

### 📖 Terms and explanations

Technical terms such as **universe**, **DMX address**, **mode**, **channel**, **fixture type**, **scene**, **cue list (chaser)**,
**sequence**, **collection**, **RGB pattern**, **movement (EFX)**, **show**, **override**, **blackout**, **priority (HTP/LTP)**,
**fade**, **palette**, **group**, **channel group**, **layout**, **Art-Net**, **sACN** and **feedback** are explained in plain words:

- **Help › 📖 Terms** shows the whole list (searchable); the **Ctrl+K** search finds terms too.
- Small **ⓘ** appear next to the terms in column headers and headings (e.g. Setup › Fixtures: universe, address, channels) and in the
  line at the top next to the setup page (Scenes → “scene” …). Tap for the explanation; “📖 All terms” opens the list.
- **⚙ Settings › This device › Show explanations** switches the ⓘ off and on. It is **on** by default – LightDeck is made for people
  without lighting knowledge; if you know the words, switch it off once. Kiosk mode never shows ⓘ.

## When it counts: operator mode, rehearsal, cheat sheet, speaker remote

### 🙋 Operator mode “only the essentials”

For volunteers who should only operate: **⚙ Settings › Project › 🙋 Operator mode** (technician or higher). Turn on **Operator mode on**
and tick below what should appear – moods (scenes), cue lists and effects.

- Anyone logged in with the **operator PIN** or an operator account (or allowed to “operate” without login) then only sees **big tiles**
  of the released items, for each released cue list **Now / Next** with **◀ Back** and **Next ▶**, at the bottom **Blackout**,
  **■ All off** (hold) and **🆘 Emergency**, at the top the connection and the result of **✓ Ready?**. There is no setup there.
- The console itself then also allows operators only the released items (plus Blackout, All off, emergency looks) – nothing else, not
  even through other programs. The classic QLC+ interface is then locked for operators.
- A device can be fixed to this view: **⚙ › This device › 🙋 Operator mode on this device** (e.g. the tablet at the altar).
  **✕ Leave operator mode** requires technician or admin rights.

### 🎭 Rehearsal and 🗒 cheat sheet

- **Cue list › 🎭 Rehearsal:** step through the cue list blind beforehand. **Start ▶ / Next ▶ / ◀ / ■** only switch on this device, the
  light in the room does **not** change. The room view and the small preview under “Now” show what the step looks like, notes are
  large, at the top it says “Blind – Rehearsal: step …”. **🎭 Rehearsal** again (or another area) ends the rehearsal.
- **Cue list › 🗒 Cheat sheet** (or **☰ › 🖨 Print › 🗒 Cheat sheet**): “what to press when” for printing – per step the number, the cue
  (note, song with parts), what to press (**Start ▶**, **Next ▶** or “runs automatically”) and the times. Portrait or landscape,
  **large font** for poor light at the desk.

### 📣 Speaker remote

A separate link with PIN for speaker, pastor or host: only **Next** and **Back** in **one** cue list. Setup (technician or higher):
**Cue list › ⋯ › 📣 Speaker remote** or **⚙ › Connection & devices**. Choose name, cue list, PIN (empty = random, 4 digits; your own
4–6 digits) and **Valid** (e.g. 12 hours), then **＋ Create**.

- Then **QR code, link and PIN** are shown – **only now**. Scan with the phone (same Wi‑Fi as the console), enter the PIN. The page
  shows **Now** and **Next** with notes in large type, **◀ Back** and **Next ▶** and whether the connection is up. The screen stays on
  (can be switched off), presentation clickers (Page ↑/↓) work too. Works over HTTP and HTTPS.
- The link can do **nothing else** – no other cue lists, no scenes, no setup. Wrong PINs are slowed down (locked after 5 attempts within
  a minute, after 100 wrong PINs completely – then **⟳ Regenerate**), everything is in the admin log.
- **⟳ Regenerate** creates a new link and PIN – the old link and connected phones stop working immediately. **Delete** ends the remote.
  After the validity period the link no longer works.

## Share and trace: templates, history, earlier state

### 📤 Share the project as a template

**📁 Projects › 📤 Export as template** (technician and up): enter a title, a description and – if you like – the congregation or
author. The room view is added as a preview (can be switched off).

- **⬇ Download template** saves a **.ldctemplate** file. It contains scenes, cue lists, effects, palettes, groups, songs, layouts,
  plans, the room and the fixture types used (your own fixture types including their definition).
- **Not** included is everything that belongs only to this console: outputs and connections, Smart Home, speaker remotes, operator
  releases, accounts, PINs and keys, backups, versions, HTTPS – and no scripts and no audio/video.
- **🔗 Share as link (QR code):** another device on the same network scans the code and downloads the template. The link is valid for
  30 minutes, **End link** switches it off immediately.

### 📥 Use a template

**📁 Projects › 📥 Use template**: pick or drop the file. You then see title, description, preview and the fixture types of the
template and choose **Add to the current project** or **Start as a new project** (admin only).

- **Assign fixtures:** for each fixture of the template choose **one of your own**, **＋ create new** (type from the template, next
  free address) or **✕ leave out**. LightDeck suggests the same type (✓) first, otherwise a similar fixture (≈) – below it says what
  happens, e.g. “colour is converted · missing: Pan, Tilt”.
- For a **different type**, scenes are converted by the meaning of the channels (red → red, dimmer → dimmer, pan → pan); if a colour
  system is missing, the colour is converted (RGB, CMY, white, colour wheel). Left-out fixtures are dropped from scenes and groups.
- A **summary** comes before importing. Afterwards **↶ Undo import** takes everything back in one step.

### 🕘 History: who changed what and when

**☰ › 🕘 History** or **📁 Projects › 🕘 History** (technician and up) shows the changes to the open project – from all devices:
e.g. “Scene “Advent” changed”, “3 fixtures duplicated”, “Song “Silent Night” created”, with time, account, role and device (iPad,
Android phone, Windows PC …; changes by the AI as “KI”).

- Filter by **area**, **device** and **period**, plus search. Several equal changes in quick succession (dragging a fader) appear as
  one entry with “×3”.
- Operating (start, faders, next cue) is not in the history. Only area, action and name are stored – never PINs, passwords or keys.
  The console keeps at most 3,000 entries and 180 days.

### ↶ Back to the state of …

At the bottom of the history are the saved states of the project (manual and autosave). **Differences** shows what comes back, is
dropped or is different when resetting (functions, fixtures, songs). **↶ Back to this state** (admin only, with confirmation) first
saves the current state as a version – so the reset itself can be undone too.

## Frequently asked questions

### The fixture doesn't light up although the scene is on

In the **Live** section, tap the fixture: it shows what is acting on it. Common reasons: **Blackout** on, **master** down, a group colour
at 0 % takes priority (◐ › Release), the fixture has a **dimmer channel** that the scene doesn't set (use the “Brightness (dimmer)” fader or
raise the dimmer in the scene), or the **output** is missing (⚠ at the top of the header, Setup › DMX & inputs).

### A fixture does something different from the room view

Usually the **DMX address** or the **mode** doesn't match the setting on the fixture. Setup › Fixtures: 💡 makes the fixture flash,
the DMX plan shows how to set the address on the fixture.

### I created a fixture as “Generic” and now know the model

Setup › Fixtures › **⇄** in the row – the scenes are converted, see “Replacing a fixture”.

### Something was changed by mistake

☰ › **Undo** (for scenes, fixtures, groups …), ↶ in the layout editor. Older states: ☰ › Projects (versions) or the automatic backup.

### Full screen doesn't work on the iPad/iPhone

Apple doesn't allow web pages to go full screen. Instead: share button ⬆︎ › **“Add to Home Screen”** – LightDeck then starts from the new icon
like an app without an address bar (the ⛶ button explains this too). On Android and on a PC, ⛶ works directly.

### The microphone doesn't work

See “Voice and dictation”: it needs https and usually internet. The phone keyboard's dictation feature always works.

### The cue list doesn't advance

Does it say “⏸ Paused” at the top? Then tap ▶ (Resume) or “Next”. Steps with “until Next” wait for “Next”; only steps with
a hold time advance by themselves (countdown).

### A value from the classic QLC+ interface is stuck

Live › Overridden › release “Mixing desk of the QLC+ interface (Simple Desk)”, or “Release all”.

## Connection

The **status dot** at the top left: **green** = all good · **yellow** = slow or bumpy (high response time, a dropout just now, or
the device itself is stalling) · **red** = not connected · **pulsing blue** = loading or saving. **Tap** it for a panel with response
time (ms), app responsiveness, “connected since”, the last dropout and its reason, counters and **⟳ Reconnect**. There you can turn on
**“Show ping next to the dot”** per device (e.g. “42 ms” appears next to it).

Without a connection the dot blinks red while LightDeck reconnects, and next to it you see e.g. “Connection lost – reconnecting … · as of 40 s ago”.

- Without a connection, tiles, faders and buttons are **grey and locked** – you see the last known state; the lights may have changed since.
  Commands are **not** kept and sent later (a late lighting command would be more dangerous than none).
- LightDeck reconnects by itself – immediately when the phone is unlocked, the tab comes back to the front or Wi-Fi returns,
  otherwise at growing intervals (up to 10 s). Afterwards everything is reloaded and “Connected again” is shown briefly.
- If it takes longer, a panel with **“Reconnect”** and **“Reload page”** appears. Behind a login page (e.g. Authelia),
  “Reload page” usually helps after a long break.
- If LightDeck was restarted in the meantime, a notice appears; if your login has expired, the login opens.
- A dead connection (phone without signal) is detected after about 10 seconds.

## If something doesn't work

- On the Pi (via ssh): `lightdeck status`, `lightdeck protokoll`, `lightdeck neustart` – all commands: `lightdeck hilfe`
  (see [Raspberry Pi guide](RASPBERRY-PI.md), section 5)
- Port in use? Is another QLC+ still running (`pgrep -a qlcplus`)?
- Login blocked after several failed attempts: wait a moment (the lock grows up to 15 minutes).

## Setting the output to the fixtures

Setup → **DMX & inputs**: choose an output for each universe, e.g. the USB DMX adapter or Art-Net. Only admins may do this.

## Importing a show from the DMX Simulator

In the DMX Simulator, “Show speichern” (save show) (file `dmx-show.json`). In LightDeck Console as admin: ☰ → **Projects …** → **Import show from DMX Simulator …**.
Fixtures, scenes, chases, room and layouts are imported. Custom fixture types from the simulator are created as fixture definitions.

## The familiar QLC+ interface

It remains available at `http://<IP-des-Pi>:9999/` (☰ → Classic QLC+ interface). In its top bar, the **“LightDeck Console”** button takes you back to the app. The browser asks for a user name and password there.

## Installing on a Raspberry Pi (64-bit) or Linux PC

Step by step, with memory card, touch display and VNC: **[Raspberry Pi guide](RASPBERRY-PI.md)**.
For demonstrations on a server with Docker/Portainer: **[Server guide](SERVER.md)**.

**Updating:** ⚙ Settings › System › Update shows whether a new version is available (red dot on the menu). On the Raspberry Pi and the server
a tap on “Update now” is enough; on Windows you get the new installer there.

In short: install Raspberry Pi OS (64-bit), then on the Pi:

```sh
curl -fsSL https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/lightdeck-installieren.sh | bash
```

This downloads the ready-made packages (nothing is compiled), sets up the service and shows the first password.
Update later with `lightdeck update` (all commands: `lightdeck hilfe`). An existing QLC+ 5 is replaced; QLC+ 4 is left untouched.

## Installing on Windows (64-bit)

1. Download the installer: **[LightDeck-Console-Windows.exe](https://github.com/plexilp/LightDeckConsole/releases/download/entwicklungsstand/LightDeck-Console-Windows.exe)** (always the latest tested version, no login needed).
2. Run the installer. It doesn't need administrator rights and installs to `%LOCALAPPDATA%\Programs\LightDeck Console`.
   Windows SmartScreen may warn you because the installer isn't signed: “More info” → “Run anyway”.
3. Start it from the Start menu:
   - **LightDeck Console**: runs in the background (without a window) and opens the browser.
   - **LightDeck Console mit QLC+-Fenster**: additionally the familiar QLC+ interface.
   - **LightDeck Console beenden**: quits it.
   Optionally the installer also starts it when you log in (tick box “Beim Anmelden automatisch starten”).
4. On first start the Windows Firewall asks: **Allow access** (private network), otherwise phones and tablets can't reach the PC.
5. Initially there is no password; everyone may do everything (to protect it, see “Roles, PINs and guest access”). Projects and settings are stored in `%USERPROFILE%\.qlcplus`
   and are kept when uninstalling.
6. USB DMX adapters (e.g. Enttec, Eurolite USB-DMX512 Pro) usually need the manufacturer's FTDI driver on Windows.
