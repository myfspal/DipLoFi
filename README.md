# DipLoFi

> **Near-zero-bandwidth procedural focus radio for diplomats, students, and deep work.**
> No streaming. No ads. No subscriptions. Everything you see and hear is synthesized live in your browser. The standalone app makes no third-party requests and sends nothing anywhere; the copy on myfspal.com counts anonymous usage (see [Privacy and analytics](#privacy-and-analytics)).

Listen at **[www.myfspal.com/diplofi](https://www.myfspal.com/diplofi)** (a copy also runs on GitHub Pages; it points search engines to that address).

## Highlights

- **0 KB/s audio.** Every note is composed and synthesized on the spot with the Web Audio API. After the first visit the app works fully offline (service worker).
- **17 stations that sound different from each other.** Each has its own drum grid, kit, bass style, chord instruments, lead palette, vocal behavior and effect routing:

  | | | |
  |---|---|---|
  | **Lo-Fi Study** — *The Chancery Desk* | **Felt Piano** — *Line Advance Haze* | **Bossa Nova** — *Consulate Veranda* |
  | **Tropical House** — *R&R Daydreams* | **Melodic House** — *BCL Drafting* | **Stutter Electronic** — *Control Officer Cascade* |
  | **Synthwave** — *Night Cable ’84* | **Liquid Drum & Bass** — *Country Team Prep* | **Future Garage** — *Night Duty Officer* |
  | **Dub Techno** — *The Back Channel* | **Space Ambient** — *Orbital Attaché* | **Zen Garden** — *The Tea Protocol* |
  | **8-Bit Quest** — *Side-Quest Desk* | **Café Jazz** — *National Day Reception* | **Downtempo** — *CODEL Inbound* |
  | **PCS Packout** — *Last Night at Post* | **Desert Acoustic** — *The Border* | | <!-- packout, v6 -->

- **Music with a shape.** Tracks move through intro → groove → build → peak → breakdown → second peak → outro, then start a new chapter with a new progression and motif. **Journey** sets how much it rises and falls (0 = steady loop); **Energy** sets how hard it drives. **Space Ambient** (*Orbital Attaché*) features haunting cosmic Dorian harmonies, slow-blooming analog brass, and a slow, breathing pulse arpeggio built for multi-hour listening. **8-Bit Quest** (*Side-Quest Desk*) synthesizes classic 8-bit RPG pulse leads, triangle bass, and shimmering forest arps.
- **A once-a-day opening on 8-Bit Quest.** The first time each day you tune to *8-Bit Quest*, a ten-second retro loading screen types out the courier's story in a home-drawn pixel font, then dissolves to the scene. The music and every control carry on underneath; any key, click or tap skips it, and **Q** replays it. <!-- questIntro -->
- **Lock & Mutate.** Freeze any combination of **Chords**, **Beat**, or **Melody**, then press `N` or click **Mutate** to reroll only the unlocked layers. Locking and unlocking never interrupt what is playing, and the share link carries the result.
- **A mixer that does what it says.** Voices, Lead melody, Chords & keys, Bass, Drums, Chiptune blend, contextual per-station sound modes (*Felt / Grand*, *Nylon Guitar / Warm Electric Piano*, *Neon Synth / Midnight Sax*, *Dusty Keys / Jazz Guitar*, *Double-Course Oud / Desert Guitar*, *Spa Calm / Temple Garden*), a **Space Ambient lab** that switches its six layers (nebula, pulse, austere fifths, motif, beacon, horizon strings) live with three presets and live activity dots, **Focus Atmosphere** (*Rain*, *Brown noise*, *Jet cabin*, *Warm hearth*, *Café murmur*, or *Coastal surf*; on Café Jazz the murmur also brings polite applause now and then), Vinyl, Tone and Tempo. Every layer is level-calibrated per station with an offline audit (`scripts/audio-audit.cjs`), so a slider at 100 % is clearly audible on every station and nothing clips when they are all at 100 %.
- **Pick by task, not by genre.** *Urgent Cable*, *Deep Analysis*, *Language Study*, *Ops Center Night Shift*, *Talking Points Sprint*, *Staffer on Duty*, *Long-Haul Flight*, *Inbox Zero Push*, *Visa Line Patience*, *Post-Briefing Decompression*, *National Day Reception*, *CODEL Inbound*, *PCS Packout*, *Side-Quest Sprint*, *Far Post Night Watch*.
- **Infinite worlds.** Seven endless WebGL2 scenes — *Far Station* (an embassy in orbit above a storm giant, seen from a shuttle window on approach, with a notice board, a watch log and its own rare sightings; Space Ambient opens here), *Rain Corridor* (a rain-lit megacity canyon with vertical neon signage, sweeping searchlights, and multi-directional flying traffic), *8-Bit Woods* (procedurally generated pixel-art RPG forest with ancient shrines, sunbeams, and fireflies), *Endless Range* (terrain flyover with five biomes), *Above the Weather* (cloud sea), *Night Train* (parallax countryside) and *Deep Field* (nebula drift) — plus ten *Postcards*, fixed scenes that live and change with the time of day: *Embassy Window*, *Tropical Coast*, *Poolside*, *Cascade Valley*, *Neon Grid City*, *Visa Window*, *The Residence*, *Inbox Desk*, *Packout Day* and *The Border* (a mountain crossing where Desert Acoustic opens: trucks down from the pass, flags lowered at dusk, snow that closes the road). Time of day, weather, a slowly turning **Living sky**, CRT scanlines, and a sky that deepens as your sprint runs down. A resolution governor, a Low-Power mode, hidden-tab pausing and `prefers-reduced-motion` keep laptops cool.
- **Inbox Desk.** A scene for the Stutter station and the Inbox Zero Push tasking: an invented desktop where a very busy embassy morning plays out over about two hours, a burst of e-mail and pings every minute or two, then calm. Crisp DOM text over a still wallpaper; nothing moves between bursts. <!-- deskInbox -->
- **Drafting Sprint, Handover Note & Quiet Hours.** Wall-clock Pomodoro (`25/5`, `50/10`, `15/3`, `90/15`) that stays accurate in a background tab, thins drums and layers in the final half-minute (**Handover note**), and chimes gently even when paused. **Quiet hours** fades Energy, Drums & Voices into a midnight hush over 20 minutes; cancel it and the mix comes back.
- **Selected by today’s Duty Officer & the Diplomatic pouch.** One click tunes every post to the same deterministic daily mix, or copy any cable code (written like a real cable number, `26-DUBLIN-35921`: the year it was made, the post and a number) or link to reproduce a mix exactly; older codes such as `26-DUBLIN-3592` and `DUBLIN-3592` still play the same mix; seal up to 12 favorites locally. Volume, last mix and preferences are remembered between visits.
- **A deck of ~510 diplomatic dispatches** that react to the station, the time of day, the sprint and where the music is in its arc — and never repeat until the deck runs out.
- **Audio only and Laptop saver.** *Audio only* turns the backdrop off altogether, so nothing is drawn and the graphics card can rest; *Laptop saver* keeps the scene at a lower resolution and 20 fps.
- **Mini player.** A small always-on-top window with play, next, duck and mute (or, where the browser has no such window, a player docked in the corner of the page), for when the work needs the whole screen.
- **Diplomatic Passport.** A private record of where you have listened, kept only in your browser: time in service and a rank, a stamp for each station and cable-code city, endorsements to earn, and a duty roster of the hours you listen. Copy it to another browser with a short code; *Burn bag* erases it. It sits on the player bar (in *More* on a phone); when a stamp is earned, a small note at the bottom right says which, and a dot stays on the button until you next open it.
- **Keyboard:** `Space` play/pause · `M` mute · `D` duck for a knock at the door · `[` `]` previous/next station · `1`–`0` stations 1–10, `Shift`+`1`–`7` stations 11–17 · `/` or `Cmd`/`Ctrl`+`K` quick switcher · `N` new variation of the unlocked parts · `R` surprise me · `Z` undo the last change of mix · `↑` `↓` volume · `T` sprint · `C` customize · `H` hide controls · `Q` replay the 8-Bit Quest opening · `?` the guide and help. Hardware media keys are wired through the Media Session API.

## Local Development

```bash
npm install
```

```bash
npm run dev
```

Build the static production bundle (adds the Content-Security-Policy and the offline service worker):

```bash
npm run build
```

```bash
npm run preview
```

### Hosting under a path

The default build uses relative paths, so it runs from any folder served with a trailing slash. Five optional environment variables cover other hosts:

| Variable | Example | Meaning |
|---|---|---|
| `DIPLOFI_BASE` | `/radio/` | Absolute folder the built files are served from |
| `DIPLOFI_PAGE` | `/radio` | Address of the page itself when the host serves it without a trailing slash. The host must then send `Service-Worker-Allowed: /radio` on `sw.js` for offline use |
| `DIPLOFI_NOINDEX` | `1` | Adds a `noindex, nofollow, noarchive` robots tag |
| `DIPLOFI_TEST` | `1` | Private review copies only: adds a Test panel that plays any encounter on demand |
| `DIPLOFI_URL` | `https://example.org/radio` | The page's public address: adds a canonical link and share-card tags with an absolute link to `og-card.png` |
| `DIPLOFI_ANALYTICS` | `site` | Only for the copy on www.myfspal.com: sends the anonymous events below to that page's Google tag and puts "Cookie settings" and "Privacy" in the landing footnote. Leave it unset everywhere else |

## Privacy and analytics

**The standalone app sends nothing.** The normal build (`npm run build`, GitHub Pages, local development) contains no analytics code at all, makes no requests to any other site, and its page says *No accounts, ads or trackers*. The music is made in your browser; nothing you hear is sent anywhere.

**The copy on [www.myfspal.com/diplofi](https://www.myfspal.com/diplofi)** is built with `DIPLOFI_ANALYTICS=site` and uses that site's Google Analytics (the same property as the rest of the site, through its own first-party address) with the site's cookie banner and consent rules: visitors in the EU, the rest of the EEA, the UK and Switzerland are asked first and nothing is sent until they accept; anyone can switch it off with *Cookie settings* in the landing footnote. The site adds the Google tag and the banner to the page when it copies the build in; this app only calls `window.gtag` if the page provides it (`src/analytics.ts`). It counts one page view per visit (the page address without the `#v=…` mix) and these anonymous events:

| Event | Parameters | When |
|---|---|---|
| `diplofi_play` | `station` | first play of a visit |
| `diplofi_station` | `station`, `via` (`button`, `keyboard`, `next`, `previous`, `tasking`, `daily`, `random`, `link`, `favorite`, `other`) | a station is picked |
| `diplofi_tasking` | `tasking`, `station` | a tasking is picked |
| `diplofi_world` | `world`, `station` | a backdrop world is chosen (sent once the choice settles for 4 s) |
| `diplofi_setting` | `setting` (`pianoVoice`, `stationStyle`, `lowPower`, `ambienceMode`), `setting_value`, `station` | a sound choice, Low Power or the background sound changes (settled, as above) |
| `diplofi_listen` | `minutes`, `station` | every 5 minutes of playback (muted counts, paused does not), plus the remainder of at least a minute on pause or when the page is hidden |
| `diplofi_sprint_start`, `diplofi_sprint_complete` | `minutes`, `station` | a focus sprint starts / finishes |
| `diplofi_share_copy`, `diplofi_favorite_save`, `diplofi_link_open` | `station` | a share link is copied, a favorite is sealed in the pouch, a shared link is opened |
| `diplofi_stamp` | `stamp`, `world` | a Passport stamp is earned (which one, and the scene showing) |
| `diplofi_passport_open` | `stamps` | the Passport is opened, with the number of stamps in it |
| `diplofi_timing` | `kind` (`play`, `resume`, `switch`), `ms`, `station` | time from Play, a resume or a station change to the first new chord |
| `diplofi_audio_state`, `diplofi_interrupted`, `diplofi_late_notes` | the audio's state, how long it had played, whether the page was hidden, how many scheduling ticks ran late | the device pauses or stops the sound; late ticks are summed every 5 minutes |
| `diplofi_error` | `code`, `where`, `count` (codes from a fixed list, never a message) | something failed; at most 5 a visit |
| `diplofi_webgl`, `diplofi_wake_lock`, `diplofi_update` | a status, the kind of graphics chip (`apple`, `intel`…), the version numbers | the picture's context is lost or fails, Keep screen awake is granted or refused, a new release arrives |

Every event also carries the app version, the build's short git id, the kind of device (`ios`, `android`, `mac`, `win`, `linux`, `other`) and whether DipLoFi runs in a tab, from the Home Screen or in picture-in-picture. Definitions and the GA4 setup are in [docs/metrics.md](docs/metrics.md).

Never sent: the Passport's own record (hours, cities, dates, encounters, its number), cable codes, share links or their `#v=…` part, pouch names, anything else typed in, error messages or addresses. *Copy diagnostics* in the guide's Trouble? section only copies text to your clipboard; nothing is sent unless you paste it into a report yourself.

## Measuring the audio

With the dev server running:

```bash
npm run audit:audio -- 200
```

renders every station offline in headless Chromium and reports per-layer loudness, headroom with every slider at 100 %, how much each arrangement rises and falls, and a spectral/rhythmic fingerprint per station.

```bash
npm run audit:audio -- --calibrate 100
```

prints the per-station level table to paste into `STATION_MIX_DB` in `src/audio/engine.ts`, averaged over three cable codes (instruments are picked per code). Re-run it after changing an instrument or a station palette.

```bash
npm run audit:check
```

is the pass/fail version: it fails if any layer soloed at 100 % is more than 3 dB from its target, if the default mix leaves its loudness window, or if anything reaches the safety ceiling with every slider at 100 %. The deploy workflow runs it on every push to `main` (job `audio-check`); it reports beside the deploy and does not hold it back.

```bash
npm run audit:audio -- --leads 110
```

solos the melody once for each lead instrument a station can pick. A new chapter may bring a different lead, so the instruments of one station have to match each other; the corrections live in `lead.trim` in `src/audio/styles.ts`. Run the plain audit or `--leads` on a second cable code with `AUDIT_SEED=LISBON-1207` in front before trusting a number. See [`docs/SKEPTIC_RUNBOOK.md`](docs/SKEPTIC_RUNBOOK.md) for the full review protocol and [`docs/SKEPTIC_REVIEW_V1.md`](docs/SKEPTIC_REVIEW_V1.md) for the first review.

## Sound credits

Every sound is synthesized on the device. Café Jazz's piano (`src/audio/clubPiano.ts`) is synthesized from measurements of the [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): the level, tuning and decay of each overtone of 17 keys, about 4 KB. No recording ships with the app.

## Free Hosting on GitHub Pages

This repository includes `.github/workflows/deploy.yml` configured for automatic GitHub Pages deployment:

1. Push this repository to GitHub (`main` branch).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Your site will automatically deploy to `https://myfspal.github.io/DipLoFi/` (or any custom `myFSpal` domain you attach in Pages settings).

### The copy on www.myfspal.com/diplofi

A push to `main` deploys **only the GitHub Pages copy**. The copy at [www.myfspal.com/diplofi](https://www.myfspal.com/diplofi) is a separate build kept in the myfspal.com site's repository (`myfspal/myfspal-site`, `apps/diplofi/`). Since 14 Dec 2026 a daily job there ("Sync DipLoFi to /diplofi", 04:47 UTC) notices when this repository's `main` has moved on, rebuilds the copy with the site's settings and opens a pull request in that repository. www changes when that pull request is merged. To refresh straight after a release, run that job by hand (GitHub → myfspal-site → Actions → "Sync DipLoFi to /diplofi" → Run workflow). The steps, and how to do it by hand, are in that repository's `apps/diplofi/README.md`.
