# DipLoFi — Skeptic Review #1

Run against [`SKEPTIC_RUNBOOK.md`](./SKEPTIC_RUNBOOK.md) on v1 (commit `1556816`). Every `file:line` below is a **v1** location unless it says v2. The **Status** line says what the v2 change that ships with this review did about it:

- **Fixed · measured** — fixed, and the fix is backed by an offline render or a headless-browser test.
- **Fixed · read** — fixed in code, checked by reading and type-checking only.
- **Open** — not addressed.

Evidence base: v1 and v2 rendered through `OfflineAudioContext` in headless Chromium (`scripts/audio-audit.cjs`); Playwright runs against the dev server and the production preview; screenshots from software WebGL. Nobody listened to it and nothing ran on a real GPU — see section E.

---

## Status update — v2.6 (2026-12-10)

Sections A–E below are the review as written for v2 (12 stations, 4 infinite worlds, one-seed numbers) and are kept as history. This is where each open item stands now. Same caveat as before: everything is measured in headless Chromium; nobody has listened to it and nothing has run on a real GPU.

**Since v2:** 13 stations (8-Bit Quest added), 6 infinite worlds (Rain Corridor, 8-Bit Woods added), Lock & Mutate, four focus atmospheres, the daily mix, Handover note, Quiet hours, PNG install icons.

| Item | Status | What was done |
|---|---|---|
| B20 Beatless stations and the Drums slider | Fixed · measured | Space Ambient steps up to a half-time pulse above 45 % Drums. At 100 % its drums play 27 % of the time at −18.1 dBFS (target −18). |
| B21 Flat arrangements | Fixed · measured | The bass now sits out of intros and breakdowns at the default Journey, bass and chord levels follow section intensity more, and Lo-Fi and Bossa gain a pad at the peaks. Section range at default sliders, 200 s: synthwave 3.3, ambient 3.3, zen 4.5, indie 4.7, bossa 4.8, chiptune 4.8, tropical 5.2, dub 5.3, lofi 5.9, stutter 5.9, garage 5.9, liquid 6.2, piano 6.5 dB. Felt Piano's peak layers were turned down (its peaks were 6 dB over the grooves, now about 4) and Liquid's intro was lifted by 1–2 dB. |
| B22 Postcards and shader artifacts | Fixed · measured in software GL | Tropical Coast: new palm, glint-column sun reflection, portrait layout. Endless Range: dune-crest beading gone (a faint fringe remains on the far skyline). Cascade Valley and Orbital Horizon rebuilt with depth layers, haze and lighting; they now do several times more noise lookups per pixel, cost not measured on a GPU. |
| B23 One-seed calibration | Fixed · measured | `--calibrate` averages three cable codes and prints the spread; all 13 stations recalibrated from it. Melody is the layer that still varies most between cable codes (up to ±2.6 dB on stutter and zen). |
| B24 Install icons | Fixed · read | 192 and 512 px PNGs and an `apple-touch-icon`. No install prompt was exercised on a device. |
| Roadmap 3: CI audit | Fixed · run locally | `--check` exits 1 when a layer soloed at 100 % is more than 3 dB off target, a default mix leaves −19.5…−13 dBFS RMS, or a sample reaches the ceiling. The deploy workflow runs it as `audio-check` on every push to `main`, beside the deploy. |
| Handover note | Fixed · read | The thinned layers now ease back over 20 s when the break starts (or the sprint is stopped in its last half-minute) instead of returning at once. Setter logic tested; the ramp itself was not listened to. |
| Quiet vocals | Fixed · measured | Voices default to 50 % on lofi, bossa, synthwave and zen: the layer measures about −24 to −25 dBFS there at defaults (was −29 to −36). |
| 8-Bit Quest leads | Fixed · measured | The station keeps its own flute, harp and bell leads at a high Chiptune blend; the four leads are trimmed to within 1.4 dB of each other. |
| Stations 11–13 keys | Fixed · measured | `Shift`+`1`…`3`. |
| Backdrops | Fixed · measured | A station always brings its own backdrop unless "Backdrop follows station" is switched off by hand. |

**Measured at v2.6 (200 s, default sliders, 13 stations):** full mix −14.6 to −17.7 dBFS RMS, peaks −2.0 to −2.6 dBFS; every slider, energy and rain at 100 %: −9.6 to −11.1 dBFS RMS, 0 samples on the ceiling.

**Soak, 15 minutes** (production build, software GL, three stations): JS heap after forced collection went 16 → 37 MB, rising as each station loaded its samples and level for the last four minutes; DOM node count constant. Too short to rule out a slow leak.

**Still not verified:** how it sounds; real GPUs, heat and battery; Safari and Firefox; phones; screen readers; hardware media keys; a multi-hour run.

**Not built:** Post Clock, Diplomatic Bag and Window Seat (section C, ideas 2, 6, 8) were dropped by the owner.

---

## A. Executive Verdict

v1 was a demo, not a daily driver. It was one pad-and-kick loop wearing six station names: soloed at slider 100 %, the vocal layer sat 18 dB under the pad, the lead 22 dB under and the snare 22 dB under, so most of the mixer moved nothing a listener could hear and the stations were indistinguishable — exactly what the owner reported. The "nothing leaves your browser, works offline" pitch was false twice (Google Fonts on every load, no service worker), the sprint timer ran slow in a background tab, and nothing was remembered between visits. v2 rebuilds the music engine around measured levels and a real arrangement, adds four infinite worlds, and closes every P0 below; what is still unproven is the part a headless container cannot judge — how it sounds to a person over four hours, and how hot it runs on an Intel-graphics ThinkPad.

---

## B. Findings Matrix

### `[P0 — Blocker / Broken]`

**B1. Most of the mixer is inaudible: voices, lead, plucks and snare are buried 18–22 dB under the pad**
- **Location:** `src/audio/instruments.ts:402` (`playFormantVocalChop`), `:503` (`playLeadNote`, peak `0.14 × velocity` at `:535`), `:289` (`playTropicalPluck`), `:630` (`playSnare`); trigger logic `src/audio/engine.ts:467-495`.
- **Why it matters:** "I put vocals in but don't hear them." Measured solo, v1: vocal chop at slider 100 % **−34.9 dBFS RMS**; lead **−38.8**; tropical pluck **−35.9**; snare **−38.4**; kick −26.7 — against Rhodes chord **−17.7**, pad **−16.4**, bass **−15.4**. On Lo-Fi at its default slider the vocal layer is at −50.7. Every station is therefore pad + root bass + kick, whatever the sliders say.
- **Recommended fix:** stop setting gains by ear. Give each layer its own bus, equalise instruments against each other, calibrate each station's layers to a loudness target with an offline render, and keep the render as a regression test.
- **Status:** Fixed · measured. v2 has per-layer buses, per-instrument trims (`TONE_TRIM`, `src/audio/sequencer.ts`), a per-station table (`STATION_MIX_DB`, `src/audio/engine.ts`) generated by `scripts/audio-audit.cjs --calibrate`, and sliders that also raise density. At slider 100 % every layer on every station now solos within about 1.5 dB of its target (drums −18, bass −16.5, chords −17, lead −15, voices −15.5 dBFS). Table in the appendix.

**B2. Six stations, one song: a fixed loop with no arrangement**
- **Location:** `src/audio/engine.ts:264` — `currentStep = (currentStep + 1) % (16 × barsPerChord × chords.length)`; `:268-281` — `resolveDrumPattern` gives tropical, indie and synthwave the same four-on-the-floor grid; `:284-` `scheduleStep` has no notion of section, build or variation.
- **Why it matters:** the whole piece is one chord cycle repeated until the tab closes. No intro, build, drop or breakdown, no motif development, and half the stations share a drum pattern. Combined with B1 this is why the genres cannot be told apart and why it reads as sleep music.
- **Recommended fix:** a macro-arrangement layer (sections with per-layer intensity curves, chapters that change progression and motif), and stations defined as data — grid, kit, bass style, chord instruments, lead palette, vocal behaviour, effect routing — instead of `switch` statements.
- **Status:** Fixed · measured (not yet judged by ear). v2: `src/audio/arrangement.ts`, `src/audio/styles.ts` (12 stations), `src/audio/sequencer.ts`. Two macros expose it: **Journey** (0 = steady loop, 1 = full rises and falls) and **Energy**. Measured per-section loudness now moves 1.6–5.0 dB at default Journey, and the stations separate on tempo (60–170 BPM), onset rate (1.2–4.4 /s) and spectral centroid (297–1061 Hz). See B21 for where that is still too flat.

**B3. "Zero network" and "works offline" are both false**
- **Location:** `index.html:17-22` loads Fraunces, Inter and JetBrains Mono from `fonts.googleapis.com` / `fonts.gstatic.com` with a render-blocking stylesheet; `src/ui/components.ts:128` prints "Works offline & in background tabs"; there is no service worker anywhere in v1.
- **Why it matters:** every page load tells Google the user's IP and that they opened DipLoFi — on a product sold on making no outside calls. On a firewall that silently drops packets the stylesheet request hangs until it times out and holds up first paint. And a reload with no connection gets the browser's offline page.
- **Recommended fix:** self-host the fonts, precache the build with a service worker, and ship a Content-Security-Policy that makes any future third-party request fail loudly.
- **Status:** Fixed · measured. Fonts are bundled (`@fontsource-variable/*`), `vite.config.ts` emits a precaching `sw.js` and a `default-src 'self'` CSP. Verified on the production build: zero cross-origin requests, zero CSP violations, and after going offline a reload comes up and plays. That test caught two bugs in the first attempt, both fixed: Vite's `Vary: Origin` header made the cached script miss (blank page offline), and two small fonts were inlined as `data:` URIs the CSP blocked.

**B4. The sprint timer runs slow in a background tab, and its chime is silent when music is paused**
- **Location:** `src/ui/components.ts:45` (`setInterval(…, 1000)`) and `:664-667` (`remainingSeconds - 1` per tick); `src/audio/engine.ts:227-238` (`playFocusChime` plays through the music bus) with `src/audio/effects.ts:146, 187` (master gain at 0.0001 while paused).
- **Why it matters:** the timer counts ticks, not time. Close the laptop lid for ten minutes mid-sprint and v1 still owes you those ten minutes when it wakes. Browsers also throttle timers in hidden tabs (Chrome to once a minute after five minutes hidden when the page is silent, i.e. exactly when the music is paused), and the normal way to use a focus timer is to switch to the document you are writing. And if the music is paused when the sprint ends, the bell never sounds at all.
- **Recommended fix:** store an end timestamp and derive the remaining time from `Date.now()`; give the chime its own output that bypasses the music's master gain (still respecting mute).
- **Status:** Fixed · measured for the countdown (tab title shows it; headless run), Fixed · read for throttling and the chime path (`chimeOut` in v2 `engine.ts`). Not tested across a real sleep/wake.

### `[P1 — High-Impact Quality Gap]`

**B5. Finished notes are never unplugged**
- **Location:** `src/audio/instruments.ts`, `src/audio/engine.ts` — zero calls to `disconnect()` in either file.
- **Why it matters:** each note leaves its gain/filter chain attached to the bus until garbage collection gets to it; connected nodes keep being processed. Measured on the v2 engine before it was fixed: the busiest station rendered at only **1.4–3.4× realtime** on one slow core — a virus scan away from audible dropouts.
- **Recommended fix:** every voice owns a sink node and disconnects it when its last source ends; render recurring timbres once into buffers.
- **Status:** Fixed · measured. v2 `Voice` class plus a byte-budgeted `SampleBank` (plucks, piano, electric piano, mallets, ensemble loops). Now **7.7×** (liquid), **8.9×** (stutter), **10.3×** (garage), **11.7×** (lofi) realtime on the same core. A 60-minute live heap/node-count soak has not been run.

**B6. The scheduler has no failure path**
- **Location:** `src/audio/engine.ts:93-116` — inline `Blob` worker with `onmessage` only: no `onerror`, no fallback.
- **Why it matters:** if policy blocks `blob:` workers, or the worker dies, nothing schedules notes; the UI keeps showing "playing" over silence.
- **Recommended fix:** `onerror` plus a no-tick watchdog that falls back to a main-thread interval, and widen the lookahead when ticks arrive late.
- **Status:** Fixed · read. Also added: resume attempts and a user-visible notice when the OS interrupts audio (device change). Not exercised against a real Bluetooth drop.

**B7. Nothing is remembered**
- **Location:** no `localStorage` use anywhere in v1 (`src/state.ts`, `src/main.ts`).
- **Why it matters:** volume, station, mix and Low-Power reset every morning. By day four that is the reason the tab gets closed.
- **Recommended fix:** persist preferences and the last mix; validate on load as strictly as a share link.
- **Status:** Fixed · measured (a second tab opens on "Resume Last Session" with the same station and volume). v2 also adds up to 12 named presets ("Diplomatic pouch").

**B8. No OS media integration**
- **Location:** no `navigator.mediaSession` anywhere in v1.
- **Why it matters:** the keyboard's play/pause key and headphone taps do nothing; a call comes in and the user has to find the tab.
- **Recommended fix:** Media Session metadata and handlers, anchored to a silent looping `<audio>` element so the browser treats the page as a media source.
- **Status:** Fixed · read. **Unverified on real hardware** (media keys, AirPods, lock screen, iOS silent switch).

**B9. Phones cannot change station from the dock**
- **Location:** `src/styles/index.css:1054-1056` — `.dock-center { display: none; }` under the mobile breakpoint.
- **Why it matters:** the only station control disappears on the device where opening a drawer costs the most.
- **Recommended fix:** a compact previous / name / next tuner that survives the breakpoint.
- **Status:** Fixed · measured (mobile screenshots).

**B10. The share-link decoder accepts prototype keys**
- **Location:** `src/state.ts:348, 360, 364` — `o.g in GENRES`, `o.p in DRUM_PATTERNS`, `o.sc in WORLDS`.
- **Why it matters:** `in` is true for inherited keys. A link with `sc: "toString"` or `p: "constructor"` passes validation and puts a function where a world or pattern record is expected; everything downstream reads `undefined` fields. Not an injection — seed text reaches the DOM through `textContent` and `value` — but a crafted link can leave the app in a state no control can produce.
- **Recommended fix:** own-key checks against explicit allow-lists, numeric clamps on every field, a length cap on the payload.
- **Status:** Fixed · measured. A link carrying `g: "constructor"`, `sc: "toString"`, `p: "__proto__"`, `b: 99999` and an `<img onerror>` seed now loads the default station with the tempo clamped and the seed reduced to plain text, with no errors. The stored-preferences loader uses the same validators.

**B11. Opening a shared link silently turns Low-Power off**
- **Location:** `src/main.ts:86-91` — the `hashchange` handler replaces the whole config with the decoded one, which carries no `lowPower`.
- **Why it matters:** the battery setting a user chose is undone by pasting a colleague's link.
- **Recommended fix:** treat device preferences as local; merge them back over any decoded config.
- **Status:** Fixed · read.

**B12. The renderer has one quality level and no recovery**
- **Location:** `src/visuals/renderer.ts:214` (fixed `min(devicePixelRatio, 1.5)`), `:243-244` (a 16 ms gate that throws away any frame arriving a hair early, which shows as judder on 60 Hz panels), `:85-` (no `webglcontextlost` handler), `:284` (the Canvas2D fallback asks for a 2D context on a canvas that was already asked for WebGL2, gets `null`, and draws nothing).
- **Why it matters:** an integrated GPU gets the same pixel load as a workstation; a driver reset leaves a black page; a machine without WebGL2 gets a blank one.
- **Recommended fix:** a frame-time governor that scales resolution, proper frame pacing, context-loss restore, and a fallback on its own canvas.
- **Status:** Fixed · measured in software GL (governor 0.35×–1.5×, 30 fps target on the heavy worlds, 20 fps Low-Power, hidden-tab pause, reduced-motion still frame). **Frame rate, heat and shader compile time on a real GPU are unmeasured** — the largest open risk.

**B13. The backdrops are flat and do not show what the platform can do**
- **Location:** `src/visuals/shaders.ts:455` (all five scenes in one fragment shader), `:209, 332, 341` (geometry stretches with aspect ratio), `:110, 114` (star flicker), `:371` with `renderer.ts:252, 270` (time precision degrades over hours); no `prefers-reduced-motion` handling.
- **Why it matters:** five 2D matte paintings with a little shimmer. Nothing travels, nothing has depth, and ultrawide and portrait screens distort them.
- **Recommended fix:** real 3D — raymarched terrain and volumes with a moving camera, generated from a seed so the scene never ends — with the old scenes kept as an option.
- **Status:** Fixed · measured in software GL. Four infinite worlds: **Endless Range** (terrain flyover, five biomes by seed), **Above the Weather** (cloud sea), **Night Train** (parallax countryside), **Deep Field** (nebula drift); a slow day-night drift; the sky deepens as a sprint runs down. The five originals remain as "Postcards". Open items in B22.

**B14. Six jokes, picked once per page load**
- **Location:** `src/state.ts:231-238` (`DIPLOMATIC_DISPATCHES`), `:398`.
- **Why it matters:** the line you see at 9 a.m. is the line you see at 5 p.m. A running gag needs a deck.
- **Recommended fix:** a large deck drawn without repeats, with lines that react to station, time of day, the sprint and the music's arc.
- **Status:** Fixed · read. `src/dispatches.ts`: about 165 lines in shuffle bags, rotating every ~95 s and on section changes ("a frank and candid exchange between kick and snare"). The copy has not had a second reader — Axis 6 of the runbook asks the next reviewer to cut the weak ones.

**B15. You can only choose by genre name**
- **Location:** landing and Sound tab, `src/ui/components.ts`.
- **Why it matters:** "Future Garage" means nothing to most of the audience. "Urgent Cable" does.
- **Recommended fix:** task presets that set station, energy, journey and backdrop together.
- **Status:** Fixed · measured. Eight taskings on the landing screen and in the drawer.

**B16. (Found in v2 during this review) The rebuilt mix ran into its own safety clipper**
- **Location:** v2 `src/audio/effects.ts` master chain.
- **Why it matters:** first v2 audit: bass 10–20 dB over the lead on most stations, full mix −7 to −11 dBFS RMS with only 6–10 dB of crest, and drum transients flat against the wave-shaper ceiling. Loud, flat and distorted is fatiguing — the opposite of the brief.
- **Recommended fix:** calibrate to targets (B1), then catch transients with a look-ahead limiter instead of a wave-shaper.
- **Status:** Fixed · measured. Default mixes now sit at **−14 to −19 dBFS RMS with 12–16.5 dB of crest**; with every slider, energy and rain at 100 % the mix is −10 to −11 dBFS, peaks stop at **−2.2 dBFS**, and **zero** samples reach the ceiling on any station.

### `[P2 — Craft & Polish]`

**B17. Vinyl slider rebuilds the tape curve on every tick** — `src/audio/effects.ts:175-176` allocates a new `WaveShaper` curve per `input` event, which can click while dragging. **Fix:** skip when the quantised value is unchanged. **Status:** Fixed · read.

**B18. Weather overlay does per-particle gradient work and full clears** — `src/visuals/renderer.ts:325, 368, 382`. Needless main-thread cost every frame. **Fix:** pre-rendered sprites, capped particle counts. **Status:** Fixed · read.

**B19. Keyboard and screen-reader gaps** — hidden drawer and modal stayed focusable, sliders had no `aria-valuetext`, focus was not handed back on close. **Fix:** `inert` on hidden regions, value text, focus return for keyboard users and focus release for mouse users (so Space after closing the drawer pauses the music instead of reopening it). **Status:** Fixed · measured for the Space/Escape flow; no screen-reader pass was done.

**B20. (Open, v2) A beatless station barely answers its Drums slider** — Felt Piano now gets brushed boom-bap when Drums is raised (it was silent), but Space Ambient's own grid plays a hit only every 15 s or so even at 100 %. **Fix:** when Drums is well above the station default, step up to the next denser grid tier.

**B21. (Open, v2) Some stations still rise and fall too little** — per-section loudness range at default Journey: tropical 1.6 dB, liquid 1.6, zen 1.7, piano 1.9 (stutter 5.0, dub 4.3, lofi 4.2). Density and filter moves are not captured by RMS, but these four are the likeliest to feel static. **Fix:** deepen their breakdowns (drop bass and drums fully for 4–8 bars) and raise peak-section layer intensity; verify with the audit's arrangement table.

**B22. (Open, v2) Postcard art and a few shader artifacts** — palm crown and sun-reflection streaks on Tropical Coast, beading on dune crests in Endless Range, palm overlap in portrait, and `orbitalHorizon` / `cascadeValley` look flat next to the infinite worlds. **Fix:** rebuild those two on the 3D sky code or retire them.

**B23. (Open, v2) Levels are calibrated on one seed** — instrument palettes vary by seed; instruments are equalised to each other, so the error should be a few dB, but it is not measured. **Fix:** let `--calibrate` average three seeds per station.

**B24. (Open, v2) Install prompt is unlikely to appear** — `public/manifest.webmanifest` lists only an SVG icon. **Fix:** add 192 px and 512 px PNGs and an `apple-touch-icon`.

---

## C. Top Net-New Ideas

| # | Concept | User delight / utility | Zero-cost feasibility | Effort |
|---|---|---|---|---|
| 1 | **Handover Note** — when a sprint ends, the music lands on a cadence and the next sprint opens with the same motif | The session feels composed around your work, not beside it | Pass the sprint's end time to the sequencer, have it plan an `outro` section that finishes on it, and carry the motif seed into the next chapter | S |
| 2 | **Post Clock** — pick a posting; the sky follows that city's real local time and sunrise | "It's dawn in Nairobi" at a glance for people working across time zones | Bundle a ~200-row table of posts with lat/long and IANA zone; `Intl.DateTimeFormat` plus a solar-elevation formula drive the existing time-of-day uniform | M |
| 3 | **Morning Cable** — one seed per calendar day, the same for everyone | "Today's cable is good" becomes a thing colleagues say; zero infrastructure | Seed = hash of the UTC date; one button on the landing screen | S |
| 4 | **Focus Bed** — optional brown/pink noise or a slow binaural-style detune under any station | Masks open-plan chatter; some people cannot work without it | Noise buffers already exist; add a filtered loop and two detuned sines on the ambience bus | S |
| 5 | **Lock & Mutate** — freeze what you like (chords, groove, lead) and reroll the rest | Turns "new variation" from a slot machine into steering | Split the seed into per-layer sub-seeds; lock = keep that sub-seed on reroll; encode in the share link | M |
| 6 | **Diplomatic Bag** — export the whole app as one offline HTML file | Works on an air-gapped machine or a 14-hour flight with no browser cache | Vite single-file build with fonts inlined; a second CI artifact | M |
| 7 | **Quiet Hours** — after a set time the station slides toward its sparse form over 20 minutes | Lets people fall asleep to it on purpose, the other half of the brief | Ramp Energy and Journey to 0 and drums/voices down on a timer; all parameters already exist | S |
| 8 | **Window Seat** — tap the sky to drop a waypoint the camera drifts toward; hold to look around | Makes the infinite worlds feel explorable without becoming a game | Pointer events feed a damped yaw/pitch offset into the existing camera uniforms; reduced-motion disables it | M |

---

## D. Prioritized Next-Sprint Roadmap

Ordered by user impact ÷ effort, for the work **after** v2:

1. **Listen and measure on real hardware (S).** One person, headphones, 30 minutes per station with the runbook's Axis 1 questions; one Intel-graphics laptop with a frame-time overlay and a power meter for each world. Every remaining risk in this review is in that gap. Fix what it finds before adding anything.
2. **Deepen the four flat arrangements (S).** B21 — tropical, liquid, zen, piano. Data changes in `arrangement.ts` / `styles.ts`, verified by the audit.
3. **Multi-seed calibration and a CI audit (S).** B23, plus run `audio-audit.cjs` in the deploy workflow and fail on any sample at the ceiling or any layer more than 3 dB off target, so levels cannot drift again.
4. **Handover Note + Quiet Hours (S+S).** Ideas 1 and 7 reuse parameters that already exist and directly serve "listen for hours — or fall asleep on purpose".
5. **Install icons and the denser drum fallback (S).** B24 and B20.

---

## E. Coverage Statement

- **Measured:** per-layer and full-mix loudness, peak and crest for all 12 stations (200 s offline renders, one seed); worst-case headroom; per-section loudness; station fingerprints; render speed as a CPU proxy; cross-origin requests, CSP violations, console errors and offline reload on the production build; keyboard flow, timer countdown, persistence and mobile layout in headless Chromium.
- **Read from code only:** background-tab timer behaviour, worker fallback, audio-interruption recovery, share-link and stored-preference validation, Media Session wiring, context-loss restore.
- **Not verifiable here:** how any of it sounds; GPU frame rate, heat and battery; shader compile time on ANGLE/D3D; hardware media keys and iOS audio behaviour; screen readers; multi-hour soak (heap, node count, visual precision); Safari and Firefox.

---

## Appendix — Audio measurements

**v1, soloed voices** (dBFS RMS): vocal chop at 100 % −34.9 · lead −38.8 · tropical pluck −35.9 · snare −38.4 · kick −26.7 · Rhodes chord −17.7 · pad −16.4 · bass −15.4.

**v2, default sliders, 200 s** — each layer soloed (active RMS dBFS), then the full mix:

| Station | Drums | Bass | Chords | Lead | Voices | Full RMS | Peak | Crest | Section range |
|---|---|---|---|---|---|---|---|---|---|
| lofi | −21.2 | −20.6 | −18.4 | −19.8 | −29.3 | −16.0 | −2.3 | 13.7 | 4.2 dB |
| piano | off | −28.4 | −20.5 | −18.2 | off | −17.3 | −2.6 | 14.7 | 1.9 dB |
| bossa | −23.6 | −21.7 | −20.3 | −18.8 | −36.8 | −16.3 | −2.2 | 14.1 | 2.2 dB |
| tropical | −20.8 | −21.1 | −22.2 | −19.6 | −27.7 | −16.0 | −2.1 | 13.9 | 1.6 dB |
| indie | −20.4 | −20.5 | −20.9 | −20.6 | −22.2 | −14.9 | −2.4 | 12.5 | 3.6 dB |
| stutter | −20.2 | −20.7 | −20.9 | −19.9 | −17.8 | −14.2 | −2.3 | 11.9 | 5.0 dB |
| synthwave | −19.9 | −20.4 | −21.7 | −18.1 | −32.5 | −14.8 | −2.2 | 12.6 | 3.0 dB |
| liquid | −20.3 | −20.7 | −21.2 | −18.7 | −24.8 | −15.0 | −2.3 | 12.7 | 1.6 dB |
| garage | −20.4 | −21.0 | −21.9 | −19.9 | −18.3 | −15.0 | −2.5 | 12.5 | 3.9 dB |
| dub | −21.2 | −20.3 | −20.3 | −24.2 | −25.1 | −16.1 | −2.7 | 13.4 | 4.3 dB |
| ambient | sparse | −25.6 | −19.9 | −19.7 | −24.2 | −17.0 | −2.6 | 14.4 | 2.5 dB |
| zen | −25.2 | −27.0 | −21.5 | −20.5 | −31.2 | −18.6 | −2.1 | 16.5 | 1.7 dB |

Voices read low where a station's default Voices slider is low (lofi 35 %, bossa 25 %, synthwave 30 %); at 100 % they solo at about −15 dBFS on every station.

**v2, every slider + energy + rain at 100 %:** full mix −9.8 to −11.2 dBFS RMS, peak −2.2 to −2.3 dBFS, 0 samples on the ceiling, all 12 stations.

**v2 station fingerprints:**

| Station | BPM | Onsets/s | Centroid |
|---|---|---|---|
| lofi | 78 | 2.20 | 605 Hz |
| piano | 66 | 1.67 | 464 Hz |
| bossa | 80 | 2.28 | 1061 Hz |
| tropical | 106 | 4.37 | 602 Hz |
| indie | 120 | 1.73 | 396 Hz |
| stutter | 100 | 1.89 | 581 Hz |
| synthwave | 108 | 1.62 | 1037 Hz |
| liquid | 170 | 2.33 | 490 Hz |
| garage | 130 | 1.73 | 408 Hz |
| dub | 118 | 1.76 | 297 Hz |
| ambient | 62 | 1.48 | 464 Hz |
| zen | 60 | 1.17 | 798 Hz |

Closest pair on these numbers: **indie and garage** (centroid 396 vs 408 Hz, 1.73 onsets/s each). They differ in tempo, drum pattern and vocal treatment, but they are the two to listen to first.

Reproduce with `npm run dev` and `node scripts/audio-audit.cjs 200`.
