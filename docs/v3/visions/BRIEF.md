# DipLoFi v3 — shared brief for the three vision prototypes

Three design directions are being prototyped side by side so the owner can choose one. Each is a **static, self-contained HTML prototype** (no build step, no framework) laid over real frames of DipLoFi's WebGL scenes, then screenshotted. Nothing here touches the shipping app in `src/`.

## Product truth (do not contradict)

Read `/home/user/DipLoFi/PRODUCT.md` first. In short: DipLoFi is a focus radio for Foreign Service people at post (and students). Music and scenery are composed live in the browser; nothing is streamed. 16 stations, 13 taskings, 15 worlds, a mixer, a sprint timer, cable codes that reproduce a mix. The listener starts it, tunes it once, and leaves it running for hours beside their real work. Voice: dry, affectionate Foreign Service humour; labels must still be understood by someone who has never seen a cable.

Real copy to use (never lorem ipsum, never invented stations):
- Stations, post titles, taglines, taskings and blurbs, worlds: `/home/user/DipLoFi/src/state.ts` (`GENRES`, `GENRE_ORDER`, `TASKINGS`, `WORLDS`, `AMBIENCE_META`).
- Dispatch lines (the one-line whispers): `/home/user/DipLoFi/src/dispatches.ts`.
- Cable codes look like `26-DUBLIN-3592` (year, post, number). The 24 post cities are in `/home/user/DipLoFi/src/audio/prng.ts` (`DIPLOMATIC_POSTS`).
- Mixer controls: Energy (calm ↔ driving), Journey (steady loop ↔ rises & falls), Tone (cozy ↔ crisp), Tempo (BPM); layers Voices, Lead melody, Chords & keys, Bass, Drums; Focus Atmosphere (Rain, Brown noise, Jet cabin, Warm hearth, Café murmur, Coastal surf); Lock & Mutate (Chords / Beat / Melody); Drafting Sprint (25/5, 50/10, 15/3, 90/15), Handover note, Quiet hours.
- Current UI for reference only: `/home/user/DipLoFi/docs/v3/current/*.jpg` and `/home/user/DipLoFi/src/ui/components.ts`.

Hard limits: no real country's flag, emblem, seal or coat of arms; no real agency names or logos; no real airline, airport, instrument-maker or product branding; no film or game franchise names; no invented testimonials, listener counts or awards. Do not recreate the look of any one specific real product; take the *form*, in DipLoFi's own colours and type.

## What is wrong today (what every vision must fix)

1. **Arrival buries the product and asks 32 questions.** The landing card covers the scene and shows 13 tasking chips, 16 station tiles and 3 buttons before any sound. First sound must be one obvious press; at most four options visible at any decision point, the rest one step away.
2. **The chrome is the generic "glass lo-fi player".** The words are specific to this world; the visuals could belong to any focus-music site. Frosted glass on every surface, a tracked-caps eyebrow over the title, mono caps as decoration.
3. **Things are said twice, and some are never explained.** Station name appears top-left and in the dock; "0 KB/s streamed" sits on screen forever; the chord readout and the section label have no context; two icon-only buttons (eye, keyboard) have no labels.
4. **The mixer is one very long scroll** and the station and tasking pickers live at the bottom of the "Sound" tab. Changing station is the most common act after play and has no proper home.
5. **Phone is an afterthought.** Station name truncates to "Lo-Fi St…", volume disappears, top badge wraps, targets under 44 px.
6. **Nothing remembers you.** Hours of listening leave no trace beyond one-time toasts.

## Screens to deliver (same five states in every vision)

One `index.html` that renders a state chosen by the query string `?s=`:

| `?s=` | State | What it must show |
|---|---|---|
| `arrive` | First visit, before sound | Brand, the scene visible, one obvious way to start, a way to pick by tasking or station without a wall of choices |
| `playing` | Settled listening, a few minutes in | Chrome at rest: what is playing, play/pause, volume, sprint status, a dispatch line. The scene leads |
| `tune` | Changing station and adjusting the mix | All 16 stations reachable and scannable (current one marked), and the mixer's Shape + Layers controls. Desktop may show both; phone may show one |
| `passport` | The Diplomatic Passport open (new feature) | See below |
| `mini` | The floating mini player (new feature) | See below |

Screenshots, written with Playwright at **deviceScaleFactor 2, JPEG quality 85**, into `/home/user/DipLoFi/docs/v3/screens/`:

- Desktop 1440×900: `<x>-01-arrive.jpg`, `<x>-02-playing.jpg`, `<x>-03-tune.jpg`, `<x>-04-passport.jpg`, `<x>-05-mini.jpg`
- Phone 390×844: `<x>-11-arrive-phone.jpg`, `<x>-12-playing-phone.jpg`, `<x>-13-tune-phone.jpg`, `<x>-14-passport-phone.jpg`

where `<x>` is your vision's letter (`a`, `b` or `c`). Use a different scene in different states so the range shows (frames are in `../scenes/`, desktop `d-*.jpg` at 1440×900 and phone `p-*.jpg` at 780×1688): `studyWindow` (rainy skyline through a window), `rainCorridor` (neon megacity), `nightTrain`, `cloudSea`, `deepField`, `pixelForest`, `tropicalCoast`, `visaWindow`, `packout`, `endlessRange`, `residence`, `cascadeValley`, `neonCity`. Reference them by relative path (`../scenes/d-nightTrain.jpg`) as a full-bleed background; they stand in for the live canvas.

## New feature 1: the floating mini player ("on TDY")

A small always-on-top window (browser Document Picture-in-Picture; a compact fallback elsewhere) that keeps the essentials in reach while the listener works in another app. TDY (temporary duty, an assignment away from your home post) is the inside joke: the player goes on TDY to a corner of the screen.

- Contents: station name and post title, play/pause, previous/next station, mute, the sprint countdown when one is running, one way back ("Return to post").
- Two sizes: standard about 340×150 px, and a compact strip about 260×56 px.
- For `?s=mini`, mock a neutral desktop: a plain work window (a cable being drafted; grey text lines are fine, a few real-looking lines in DipLoFi's voice are better) with the mini player floating over its corner at true size, the compact strip shown too. Somewhere on the page, at readable size, show the control in the main player that launches it, labelled so a first-timer understands ("Mini player"), with the TDY joke as secondary text.

## New feature 2: the Diplomatic Passport

A local, private record of where the listener has been. Stored only in the browser. Opened from the main player. It turns hours of listening into something to look at, and gives the inside jokes a home. It is **unofficial and obviously so**: an invented issuing authority ("DipLoFi"), no real state's passport design, no real emblem.

Show, in `?s=passport` (a two-page spread on desktop, one page on phone):

- **Bearer page.** Bearer: "The Listener" (there are no accounts or names). Issued (first visit). Time in service (hours listened, e.g. 41 h 20 min). Posts served (stations heard, e.g. 9 of 16). Sprints filed (e.g. 37). Longest tour (days in a row, e.g. 6). Rank, earned by hours: Third Secretary → Second Secretary → First Secretary → Counselor → Minister-Counselor → Chargé d’Affaires, a.i. → Ambassador Extraordinary and Plenipotentiary. A two-line machine-readable zone at the foot that encodes the numbers decoratively, e.g. `P<DLF<LISTENER<<THE<<<<<<<<<<<<<<<<<<<<<<<<` / `26DUBLIN3592<<0412H<<09P16<<037S<<006T<<<<<<`.
- **Stamps.** An entry stamp for each station first heard ("ADMITTED · THE CHANCERY DESK · 13 DEC 2026"), and a round date stamp for each cable-code city passed through ("DUBLIN", "KYOTO", "NAIROBI"…). Drawn in SVG, a few ink colours, slightly rotated, imperfectly inked, overlapping a little like a real page. Stations not yet heard are empty, faintly ruled slots headed "Bid list" (the list of posts an officer asks for next).
- **Endorsements** (inside jokes earned by behaviour; show five or six as small stamps or annotations): `CANCELLED WITHOUT PREJUDICE` (skipped a station within ten seconds) · `HARDSHIP DIFFERENTIAL 25%` (ten hours between midnight and five) · `HANDSHAKE ACCEPTED` (opened a mix someone shared) · `CLEARED BY: EVERYONE` (locked chords, beat and melody at once) · `R&R TAKEN` (sat through a whole break) · `HOME LEAVE` (came back after a month away) · `LANGUAGE-QUALIFIED 3/3` (three hours of Language Study) · `OVERTAKEN BY EVENTS` (mutated twenty times in a session) · `CURTAILED · NO FAULT OF THE BEARER` (abandoned a sprint).
- **One stylised visualisation** of your choice, in your vision's own material: a *duty roster* (which hours of the day the bearer listens, as a 24-hour dial or strip), or a *tour map* (arcs between the cable-code cities on a bare graticule: dots and names only, no borders, no flags).
- A quiet footer: "Kept only in this browser." and a reset control labelled "Burn bag: erase this passport".

## Craft rules (from the impeccable skill; read `/home/user/pbakaus/impeccable/plugin/skills/impeccable/reference/craft-floor.md` in full before writing CSS)

- Text contrast ≥ 4.5:1 for body, ≥ 3:1 for large text, measured against what is really behind it. Text over the scene needs a real surface or scrim under it, not hope.
- No eyebrow/kicker labels above headings. No gradient text. No glass or blur as decoration. No one-sided coloured bar on a rounded box. No emoji or unicode glyphs standing in for icons: draw icons as inline SVG in one consistent stroke. No monospace as costume (only for codes, numerals, measurements). No nested cards. No section numbers.
- At most four options visible at any decision point; group or disclose the rest.
- Phone: every target ≥ 44×44 px, primary actions in the thumb zone, nothing truncated that matters, no horizontal overflow.
- Visible keyboard focus styles in the vision's own palette. Honour `prefers-reduced-motion`.
- One authored motion moment per screen at most; nothing loops idly. (Screenshots must show the settled end state: make any entrance animation finish instantly when `?still=1` is present, and take screenshots with it.)
- Fonts are self-hosted files beside the prototype (no network fonts). Get them from npm `@fontsource/*` packages (`npm pack` into your own scratch folder and copy the `.woff2` files you need into your vision's `fonts/` folder) or with `/home/user/pbakaus/impeccable/plugin/skills/impeccable/scripts/impeccable font-fetch <Family>`.
- Commit fully to the direction. A timid version of a strong idea is the failure mode: if it could be mistaken for the current app with a new coat of paint (unless you are Vision A, whose job is exactly the current look done properly), it has not gone far enough.

## How to work

1. Read this brief, PRODUCT.md, the craft floor, and skim `state.ts` for the real names.
2. Build `index.html` (+ `style.css`, `app.js` if you like, `fonts/`) in your vision's folder under `/home/user/DipLoFi/docs/v3/visions/`. Plain HTML/CSS/JS, relative paths only, works when opened from disk (`file://`).
3. Write a Playwright script **in your own scratch folder** (`/tmp/claude-0/s/804871997185/scratchpad/<your-letter>/`, create it; not inside the repo) that opens each state with `?still=1` and writes the nine screenshots. Playwright is pre-installed (`require('playwright')` from any directory; `chromium.launch()`; never run `playwright install`).
4. **Look at every screenshot with the Read tool** (downscale a copy to ~1440 px wide in your scratch folder first if needed) and fix what you see: overflow, clipped or overlapping text, low contrast, crowding, anything that looks like a template. Do at least two look-and-fix rounds. Check the phone shots as carefully as the desktop ones.
5. Do not edit anything outside your vision's folder and the screenshots named for your letter. Do not touch `src/`, do not commit, do not start or stop servers (a dev server on port 5173 belongs to someone else).

## What to send back

A short report: the files you wrote, the fonts and palette you chose (names and hex values) and why, the one signature interaction, how your design answers each of the six problems above, anything you could not get right, and which decisions you would want the owner's view on.
