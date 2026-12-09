# DipLoFi

> **Zero-bandwidth procedural focus radio for diplomats, students, and deep work.**
> No streaming. No ads. No subscriptions. No third-party requests. Everything you see and hear is synthesized live in your browser.

## Highlights

- **0 KB/s audio.** Every note is composed and synthesized on the spot with the Web Audio API. After the first visit the app works fully offline (service worker).
- **12 stations that sound different from each other.** Each has its own drum grid, kit, bass style, chord instruments, lead palette, vocal behavior and effect routing:

  | | | |
  |---|---|---|
  | **Lo-Fi Study** — *The Chancellery Desk* | **Felt Piano** — *The Residence Salon* | **Bossa Nova** — *Consulate Veranda* |
  | **Tropical House** — *Island Post* | **Melodic House** — *Sunset Terrace* | **Stutter Electronic** — *Summit Cascade* |
  | **Synthwave** — *Night Cable ’84* | **Liquid Drum & Bass** — *Diplomatic Courier* | **Future Garage** — *Night Duty Officer* |
  | **Dub Techno** — *The Back Channel* | **Space Ambient** — *Orbital Attaché* | **Zen Garden** — *The Tea Protocol* |

- **Music with a shape.** Tracks move through intro → groove → build → peak → breakdown → second peak → outro, then start a new chapter with a new progression and motif. **Journey** sets how much it rises and falls (0 = steady loop); **Energy** sets how hard it drives.
- **A mixer that does what it says.** Voices, Lead melody, Chords & keys, Bass, Drums, Chiptune blend, Rain, Vinyl, Tone and Tempo. Every layer is level-calibrated per station with an offline audit (`scripts/audio-audit.cjs`), so a slider at 100 % is clearly audible on every station and nothing clips when they are all at 100 %.
- **Pick by task, not by genre.** *Urgent Cable*, *Deep Analysis*, *Language Study*, *Jet-Lagged Night Shift*, *Talking Points Sprint*, *Sunny Weekend Reading*, *Long-Haul Flight*, *Post-Briefing Decompression*.
- **Infinite worlds.** Four endless WebGL2 scenes — *Endless Range* (terrain flyover with five biomes), *Above the Weather* (cloud sea), *Night Train* (parallax countryside) and *Deep Field* (nebula drift) — plus the five original *Postcards*. Time of day, weather, a slowly turning **Living sky**, CRT scanlines, and a sky that deepens as your sprint runs down. A resolution governor, a Low-Power mode, hidden-tab pausing and `prefers-reduced-motion` keep laptops cool.
- **Drafting Sprint timer.** Wall-clock Pomodoro (`25/5`, `50/10`, `15/3`, `90/15`) that stays accurate in a background tab, shows the countdown in the tab title, and chimes even when the music is paused.
- **Cable codes and the Diplomatic pouch.** Every mix has a seed and a share link that reproduces it exactly; save up to 12 favorites locally. Volume, last mix and preferences are remembered between visits.
- **A deck of ~165 diplomatic dispatches** that react to the station, the time of day, the sprint and where the music is in its arc — and never repeat until the deck runs out.
- **Keyboard:** `Space` play/pause · `M` mute · `[` `]` previous/next station · `1`–`0` stations · `N` new variation · `R` random dispatch · `↑` `↓` volume · `T` sprint · `C` customize · `H` zen mode · `?` help. Hardware media keys are wired through the Media Session API.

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

The default build uses relative paths, so it runs from any folder served with a trailing slash. Three optional environment variables cover other hosts:

| Variable | Example | Meaning |
|---|---|---|
| `DIPLOFI_BASE` | `/radio/` | Absolute folder the built files are served from |
| `DIPLOFI_PAGE` | `/radio` | Address of the page itself when the host serves it without a trailing slash. The host must then send `Service-Worker-Allowed: /radio` on `sw.js` for offline use |
| `DIPLOFI_NOINDEX` | `1` | Adds a `noindex, nofollow, noarchive` robots tag |

## Measuring the audio

With the dev server running:

```bash
npm run audit:audio -- 200
```

renders every station offline in headless Chromium and reports per-layer loudness, headroom with every slider at 100 %, how much each arrangement rises and falls, and a spectral/rhythmic fingerprint per station.

```bash
npm run audit:audio -- --calibrate 100
```

prints the per-station level table to paste into `STATION_MIX_DB` in `src/audio/engine.ts`. Re-run it after changing an instrument or a station palette. See [`docs/SKEPTIC_RUNBOOK.md`](docs/SKEPTIC_RUNBOOK.md) for the full review protocol and [`docs/SKEPTIC_REVIEW_V1.md`](docs/SKEPTIC_REVIEW_V1.md) for the first review.

## Free Hosting on GitHub Pages

This repository includes `.github/workflows/deploy.yml` configured for automatic GitHub Pages deployment:

1. Push this repository to GitHub (`main` branch).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Your site will automatically deploy to `https://myfspal.github.io/DipLoFi/` (or any custom `myFSpal` domain you attach in Pages settings).
