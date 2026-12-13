# DipLoFi — Engineering & Product Handoff Spec (AI Coding-Agent Brief)

- **Repository:** `myfspal/DipLoFi`
- **Base Commit Audited:** `fc3eac4` (`main`)
- **Stack:** TypeScript 5 + Vite 6 + Web Audio API (100% procedural) + WebGL2 / Canvas2D + Offline Service Worker (`vite.config.ts`)
- **Hard Invariants (NEVER violate):**
  1. **$0 forever / 0 KB/s audio streaming / zero external runtime requests** on the standalone build (`default-src 'self'` CSP in `vite.config.ts`).
  2. **`__DIPLOFI_ANALYTICS__` must tree-shake to zero** in standalone builds (`npm run build`); never log cable codes, share hashes, pouch names, or free-text user input.
  3. **Backwards compatibility** for `#v=...` share hashes, legacy cable codes (`DUBLIN-3592` and `26-DUBLIN-3592`), and `localStorage` prefs (`diplofi:v2`).
  4. **Verification gates before pushing:**
     - `npm run build` (`tsc --noEmit && vite build`) passes with 0 errors.
     - All WebGL2 shaders (`WORLD_COUNT` = 15) compile cleanly with 0 warnings/errors.
     - `npm run audit:check` passes after any audio/level change (all soloed layers within ±3 dB of target, default mix in `-19.5` to `-13` dBFS RMS, **0 clipped samples** at all-max).
     - Live smoke test in headless Chromium produces **0 `console.error`, 0 `pageerror`, 0 external network requests**.

---

## Phase 1 (P0): Confirmed Bugs & Regressions — Fix Immediately

### `BUG-01` — PCS Packout silences beat-4-and guitar notes via out-of-order per-string stealing
- **Severity:** High (audible musical dropout during solo/outro and build/peak)
- **Files:** `src/audio/stations/packout.ts:578-583`, `src/audio/stations/packout.ts:668-669`, `src/audio/stations/packout.ts:1197-1198`, `src/audio/stations/packout.ts:1224-1228`
- **Root Cause:**
  - `playString()` enforces monophony per guitar string by calling `prev.amp.gain.setTargetAtTime(0, t, 0.012); prev.src.stop(t + 0.09)` whenever `prev.end > t`, which assumes notes on the same string are scheduled chronologically.
  - In `alone || (outro && phrase === 0)` (`L1197-1198`), `finger(7, r.chance(0.5) ? 0 : 2, 0.42)` is scheduled *before* `finger(5, 2, 0.34)`. Whenever both hit slot `2` (or `shape.fingers.length === 1`), `finger(5)` calls `prev.src.stop(at(5) + 0.09)` on the `at(7)` source *before `at(7)` even starts*.
  - In `build || peak` (`L1224-1228`), optional 16th pickups `finger(6.5, 1, 0.34)` and `finger(2.5, 2, 0.3)` run *after* the `pat` loop (`L1212-1223`), which already scheduled `e = 7` on slot `1` (`pats[0]`, `pats[1]`) or slot `2` (`pats[2]`, or collapsed string 4 when `shape.fingers.length === 2`). Every triggered pickup kills the `e = 7` note before it plays.
  - Neither `playString` (`L580-581`) nor `playBass` (`L668-669`) calls `prev.amp.gain.cancelScheduledValues(t)` or clamps `stop` to `Math.min(prev.end, t + 0.09)`, risking clicks when a previous release overlaps the mute.
- **Fix Spec:**
  1. In `alone`/`outro` (`L1197-1198`), schedule `finger(5, ...)` *before* `finger(7, ...)`.
  2. In Travis picking (`L1212-1228`), collect the base `pat` hits and optional `2.5` / `6.5` pickups into a single array, sort ascending by `e`, then schedule in chronological order.
  3. In `playString` and `playBass`, call `prev.amp.gain.cancelScheduledValues(t)` before `setTargetAtTime(0, t, 0.012)` and guard `stop` with `Math.min(prev.end, t + 0.09)` (only muting if `prev.start <= t`).
- **Verification:** Add a deterministic unit/offline test (or inspect scheduled start/stop times on `packout` build/peak bars) confirming no guitar `AudioBufferSourceNode` ever gets `stop(tStop)` called with `tStop <= tStart`.

### `BUG-02` — `#overlay-canvas` opacity & CSS transition conflict between Visa Window (11), Inbox Desk (12), and Canvas2D fallback
- **Severity:** High (visual glitch + blank screen on WebGL context loss)
- **Files:** `src/visuals/deskInbox.ts:172-176`, `src/visuals/renderer.ts:1055-1060`, `src/visuals/renderer.ts:1147-1152`, `src/visuals/renderer.ts:1289-1304`
- **Root Cause:**
  - `DeskInbox.setActive(on)` directly writes `overlay.style.transition = 'opacity 0.9s ease'` and `overlay.style.opacity = on ? '0' : ''` and never removes `style.transition`.
  - `WorldRenderer.vwOverlay()` updates `this.overlayCanvas.style.opacity` per frame for world 11 (`visaWindow`).
  - Failure modes: (1) visiting Inbox Desk once permanently leaves a 0.9 s CSS transition fighting `vwOverlay`'s per-frame JS easing; (2) switching `visaWindow (11) → deskInbox (12)` causes `vwOverlay` to ramp `vwIndoors` `1 → 0` and overwrite `overlayCanvas.style.opacity` back toward `1`; (3) if WebGL context is lost on world 12 (or during world 11 ramp-down), `renderCanvas2DFallback` draws onto `#overlay-canvas` while its opacity is `0`, resulting in a blank screen.
- **Fix Spec:**
  1. Remove all `#overlay-canvas` DOM mutation from `src/visuals/deskInbox.ts:172-176`.
  2. Manage `this.overlayCanvas.style.opacity` solely inside `WorldRenderer` via a unified eased scalar (`overlayAlpha`), targeting `0` for `deskInbox (12)` and `visaWindow (11)` indoor state, `1` for normal scenes, and snapping immediately to `1` whenever `sceneOnOverlay` / Canvas2D fallback is active.
- **Verification:** Switch `visaWindow → deskInbox → visaWindow → studyWindow`, plus simulate `WEBGL_lose_context` while on `deskInbox`; verify `#overlay-canvas` has no stuck `style.transition` and Canvas2D fallback renders visibly at opacity `1`.

### `BUG-03` — Setup waiters’ trays clipped on the right in The Residence
- **Severity:** High (visible visual artifact)
- **File:** `src/visuals/glsl/residence.ts:902-903` (compare `rsWaiter` at `L211, L220-229`)
- **Root Cause:** `rsWaiter` places the tray across `q.x ∈ [0.06, 0.54]` (flutes up to `0.46`). Setup waiter 1 (`x = -0.31, z = 0.79`) is gated by `abs(p.x + 0.31) < 0.05` (max `q.x = 0.395`) and waiter 2 (`x = -0.07, z = 0.90`) by `abs(p.x + 0.07) < 0.045` (max `q.x = 0.405`), slicing off the right side of each tray and rightmost champagne flute(s).
- **Fix Spec:** Widen the right-side horizontal bounds to `p.x - (-0.31) > -0.045 && p.x - (-0.31) < 0.072` (waiter 1) and `p.x - (-0.07) > -0.045 && p.x - (-0.07) < 0.064` (waiter 2).
- **Verification:** Visual screenshot check of `residence` during setup phase (`setup > 0.5`) confirming full trays and flutes render unclipped.

### `BUG-04` — 8-Bit Woods encounters reset when returning from a background tab after >60 s
- **Severity:** High (core feature silently unreachable for background-tab listeners)
- **File:** `src/visuals/pfEncounter.ts:900-905` (compare `src/visuals/renderer.ts:822`, `src/visuals/spaceDrift.ts:161`)
- **Root Cause:** `WorldRenderer.loop` pauses when `document.hidden` is true. When the user switches back after >60 s, `now - this.lastNow > 60000` trips and resets `this.cur = null` and `this.walkSec = 0`. Background listeners never accumulate the 3–5 minutes required to trigger an encounter.
- **Fix Spec:** Match `spaceDrift.ts:161`: clamp large frame gaps (`if (dt > 0 && dt < 2)`) so tab switches cleanly pause encounter progression rather than resetting `walkSec` and discarding active encounters. Keep resets strictly for explicit world/seed changes.
- **Verification:** Advance `walkSec` to 120 s, simulate `document.hidden = true` for >65 s, return to visible, verify `walkSec` remains 120 s and encounters trigger on schedule.

### `BUG-05` — `SHELTERED_WORLDS` breaks on Cloud Sea (world 6) after WebGL context restore during a chapter
- **Severity:** Medium-High
- **File:** `src/visuals/renderer.ts:638`, `src/visuals/renderer.ts:654`, `src/visuals/renderer.ts:1289-1304`
- **Root Cause:** When `csStory.need` is true, `programFor(6)` returns `csStory.program(...)` without inserting into `this.programs.get(6)`. After `handleContextLost` clears `this.programs`, both `sceneOnOverlay` (`L1289`) and `SHELTERED_WORLDS` (`L1304`) check `this.programs.get(this.activeWorld)`, see `undefined`, and let rain/mist fall above the clouds while skipping `#overlay-canvas` clear.
- **Fix Spec:** Check `Boolean(this.programFor(this.activeWorld))` (or track `hasActiveProgram` from the render pass) instead of `this.programs.get(this.activeWorld)` for `sceneOnOverlay` and `SHELTERED_WORLDS`. Also clear `this.pendingWorld` and `this.holdSnapshot` inside `handleContextLost` (`L651-660`).

### `BUG-06` — `Space` to skip the 8-Bit Quest opening also pauses playback
- **Severity:** Medium (jarring UX friction)
- **Files:** `src/ui/questIntro.ts:604-606`, `src/main.ts:200-203`
- **Root Cause:** Keypresses while the 8-Bit Quest intro is armed dismiss the overlay *and* propagate to `main.ts`'s global keydown handler, so pressing `Space` to skip pauses the music (and `Escape` closes an open drawer/zen mode).
- **Fix Spec:** When `intro.armed` is true and `e.code === 'Space' || e.key === 'Escape' || e.key === 'Enter'`, call `e.preventDefault(); e.stopImmediatePropagation()` while dismissing the intro. Also:
  - Subscribe `questIntro.ts:292` to `prefers-reduced-motion` `change` events (not just initial read).
  - Defer re-setting `this.live.textContent` by one `requestAnimationFrame` on `Q` replay (`L278, L303, L334`) so screen readers announce it.
  - Allow `Q` when focus is on `<input type="range">` (`L610`), matching `main.ts:184`.

### `BUG-07` — Stuck `cursor: pointer` when leaving Visa Window via keyboard
- **Severity:** Medium
- **File:** `src/visuals/visaWindowDesk.ts:103-119`, `src/visuals/visaWindowDesk.ts:386-391`
- **Root Cause:** Neither `rest()` nor `detach()` resets `this.hovering` or `document.documentElement.style.cursor = ''`. Switching stations with `[`/`]`/`1–0` while hovering the `214b` stamp leaves `cursor: pointer` stuck globally.
- **Fix Spec:** Reset `this.hovering = false; document.documentElement.style.cursor = '';` inside both `rest()` and `detach()`.

### `BUG-08` — Two grand-piano paths + Packout still stall main thread / bypass `slices.ts`
- **Severity:** Medium (300–600 ms UI freeze on fresh context; ~21 MiB unbounded RAM leak on Packout)
- **Files:**
  - `src/audio/stations/jazz.ts:1118-1120`, `src/audio/sequencer.ts:318-321`
  - `src/audio/stations/piano.ts:705-708`, `src/audio/sequencer.ts:280-285`
  - `src/audio/stations/packout.ts:116`, `src/audio/stations/packout.ts:247-299`, `src/audio/engine.ts:275, 290, 356, 395`
  - `src/audio/grandPiano.ts:302-322`
- **Root Cause:**
  1. **Café Jazz:** Because `jazz` is a `combo` station (`chords: []`), `Sequencer.grandStation` is `false`, so `holding()` never waits; bar 0 immediately hits synchronous `renderNow()` on empty cache, and `prewarmGrandIdle` omits `pedal: true` keys used by ballads (`L1899, L1954`).
  2. **Felt Piano: Grand:** `piano.ts:705-708` still runs synchronous `prewarmGrand` in a loop for `firstChord` instead of `grandWant(..., { rush })` + `holding()`.
  3. **PCS Packout:** Uses a separate `requestIdleCallback` loop (`runQueue`) instead of `slices.ts`—overshoots its 8 ms frame budget (`renderGuitar` is synchronous), cannot be pumped in hidden tabs, is never cancelled when leaving Packout, ignores chapter flips of `lineup.upright` in `schedulerTick`, and `CACHE` has no LRU eviction (retaining up to ~21 MiB permanently).
  4. **`grandPiano.ts:302-322`:** `c.working = false` is not wrapped in `try / finally`, so a thrown render error leaves the queue wedged forever.
- **Fix Spec:**
  1. Unify `packout.ts` guitar/bass rendering onto `slices.ts` + `filterInPlaceSliced`, add `packoutForget(ctx)` called from `Sequencer.restart()`, add an LRU byte/second cap (e.g., ~40 s), and rush bar 0 open-chord strings via `holding()`.
  2. Route `piano.ts:705-708` and `jazz.ts` bar-0 piano keys (including `pedal: true` for ballad chapters) through `grandWant(..., { rush })` + `Sequencer.holding()`.
  3. Wrap `grandPiano.ts:302-322` worker reset in `try { ... } finally { c.working = false; }`.
  4. In `sequencer.ts:407-411`, also prewarm `(note.midi + 12) - d` when `peak2` octave-lift applies (`L976-982`).

### `BUG-09` — Café Jazz applause/clinks bleed across station switches & lag the ambience slider
- **Severity:** Medium
- **Files:** `src/audio/stations/jazz.ts:1679-1714`, `src/audio/sequencer.ts:615`
- **Root Cause:** `crowdNodes` wires directly into the persistent `bus.ambienceIn` singleton instead of an epoch-scoped gain node. Switching away from Café Jazz while Café Murmur remains active allows up to ~3.5 s of already-scheduled applause/clinks to play over the next station and keeps the 5-tap `room()` delay graph permanently attached. Also `nodes.out.gain.setTargetAtTime(level, s.time, 0.05)` (`L1709`) schedules at future lookahead `s.time` instead of `ctx.currentTime`, lagging behind `AmbienceBed.setLevels`.
- **Fix Spec:** Give `bus.newEpoch()` a lightweight epoch-faded `ambienceFx` child gain feeding `bus.ambienceIn` (so leaving Café Jazz fades out scheduled claps/clinks cleanly with the epoch and disconnects the room graph), and ramp `nodes.out.gain` at `ctx.currentTime` on live contexts when ambience turns off.

### `BUG-10` — Lifecycle, memory & small edge-case leaks
- **Severity:** Low-Medium
- **Items:**
  1. **`AmbienceBed` direct Café ↔ Surf RAM retention** (`src/audio/instruments.ts:880-908, 946-954`): Switching directly between Café and Surf leaves both ~11 MB beds (~23 MB total) resident because `stopBed(other)` runs 1.2 s after `wantBed` checks `!other.sources.length`. Free `bed.buffers = null` inside `stopBed()` when another lazy bed is active.
  2. **`DeskInbox` + `WorldRenderer.dispose()` leaks** (`src/visuals/deskInbox.ts:240-254`, `src/visuals/renderer.ts:483-492`): Add `DeskInbox.dispose()` (clearing `sprintDone` timers `2.6s`/`24s`, `clockTimer`, `statusTimer`, removing `.dkx-root`) and clean up `resize`/`visibilitychange`/`motionQuery` listeners + GL resources in `WorldRenderer.dispose()`.
  3. **`rcRecompile` race & sync hitch** (`src/visuals/renderer.ts:434-439`): Toggling Low Power deletes `programs.get(9)` without cancelling an in-flight `building.get(9)` (wrong `RC_LOW` define) and triggers a synchronous recompile of the 66 KB Rain Corridor shader if world 9 is active. Cancel `building.get(9)` and recompile asynchronously via `startBuild()`.
  4. **`analytics.ts` minor attribution/tab-return edge cases** (`src/analytics.ts:172-174, 215-218`): Switching stations with `< 60 s` accrued carries those seconds onto the next station (reset `listened = 0` or flush fractional remainder on station switch if desired); on `visibilitychange` returning to `visible`, call `tick()` before updating `lastTick` so up to 15 s of background listening isn't dropped.
  5. **Dead duplicate line** at `src/visuals/glsl/index.ts:28` (remove redundant `if (world === 9)`).
  6. **Minor `packout.ts` cleanup:** Guard `playSqueak(..., Math.max(0, t0 - 0.07), ...)` (`L1181`), compute `tuneBar(s, bankB)` once per bar instead of twice (`L1363` & `L1427`), remove or wire unused `b.lastMel` (`L966, L987, L1374`), fix stale `packoutWarm` comment (`L32`).

---

## Phase 2 (P1): Performance, GPU & Bundle Size — Reclaim "Near-Zero Bandwidth"

### `PERF-01` — Code-split worlds, shaders, `questIntro`, and heavy station audio engines
- **Why:** `dist/assets/index-*.js` grew from **638 kB → 920 kB raw (`300 kB` gzip)** because only `deskInbox` uses dynamic `import()`. Combined with CSS + Latin WOFF2 fonts (~155 kB), first-visit transfer is already **~465–480 kB**, exceeding the "~400 KB first visit" claim and growing linearly with every new world.
- **Breakdown of statically bundled weight:**
  - `src/visuals/glsl/*`: **396.7 KB raw** (all 15 shaders loaded upfront even if only 1 world is shown).
  - World-specific CPU helpers: **90.2 KB raw** (`pfEncounter.ts` 49.4 KB, `spaceDrift.ts` 19.0 KB, `visaWindowDesk.ts` 16.7 KB, `packoutState.ts` 5.5 KB).
  - `src/ui/questIntro.ts`: **23.4 KB raw** (only runs once/day on `chiptune`).
  - `src/audio/stations/*`: **389.2 KB raw** (`jazz.ts` 106 KB + `packout.ts` 61 KB alone = 167 KB).
- **Fix Spec:**
  1. Make `buildFragmentShader(world)` async in `src/visuals/glsl/index.ts`, dynamically importing each world shader + its CPU helper together (`packout`, `residence`, `visaWindow`, `rainCorridor`, `pixelForest` + `pfEncounter`, `deepField`/`orbitalHorizon` + `spaceDrift`). `WorldRenderer` already has async `pendingWorld` / `holdSnapshot` transitions (`renderer.ts:319-330`).
  2. Replace static `questIntro` import with a tiny ~15-line trigger in `main.ts` that runs `import('./ui/questIntro')` only when `genre === 'chiptune'` and (`claimQuestIntro()` or `Q` pressed).
  3. Dynamically import heavy station engines (`jazz.ts`, `packout.ts`, etc.) on station selection behind `audio.brace()`.
  4. Verify Vite's offline service worker (`vite.config.ts`) continues to precache all emitted chunks cleanly (or caches lazy chunks on first fetch so offline mode still works seamlessly).
- **Target:** Bring initial `index-*.js` back under **~400 KB raw (~130 KB gzipped)** and total first-visit transfer under **~300 KB**.

### `PERF-02` — Cap calm indoor shaders (`visaWindow`, `residence`, `packout`) to 30 FPS & trim Low Power GPU cost
- **Files:** `src/visuals/renderer.ts:44`, `src/visuals/glsl/rainCorridor.ts:346-374, 457-470`, `src/visuals/spaceDrift.ts:252`
- **Root Cause:** Worlds `11` (`visaWindow`, 47 KB GLSL), `13` (`residence`, 52 KB GLSL), and `14` (`packout`, 51 KB GLSL) are missing from `HEAVY_WORLDS` and run at **60 FPS** up to `1.25× DPR` despite being calm scenes. Additionally, `rainCorridor.ts` compiles and executes the 80-line `rcVehicle` box-raycast even when `RC_LOW` is defined, and `spaceDrift.ts:252` calls `gl.getExtension('KHR_parallel_shader_compile')` every frame during compilation.
- **Fix Spec:**
  1. Add worlds `11, 13, 14` to a 30 FPS cap (`HEAVY_WORLDS` or per-world `fpsCap`).
  2. Guard `rcVehicle` hull hits in `evalFlyers` with `#ifndef RC_LOW` (keeping light trails/glows in Low Power).
  3. Cache `KHR_parallel_shader_compile` once per GL context in `spaceDrift.ts`.

### `PERF-03` — Use `kBiquad` (`k-rate`) in `packout.ts` and new `jazz.ts` voices
- **Files:** `src/audio/stations/packout.ts:89-96`, `src/audio/stations/jazz.ts:587, 603`
- **Fix Spec:** Replace `packout.ts`'s local a-rate `filt()` helper with `kBiquad` (already imported from `../acoustic` on line 1), and set `automationRate = 'k-rate'` on `jazz.ts`'s `rideTap`, `cymbalSwell`, `brushSwish`, and `sweepOnce` biquads.

### `PERF-04` — Consolidate per-world lifecycle hooks into a `WorldController` interface
- **Files:** `src/visuals/renderer.ts` (~1,370 lines), `src/main.ts:117-171` (11 separate `*Sprints` counters)
- **Fix Spec:** Extract a lightweight `WorldController` contract (`id`, `fpsCap`, `sheltered`, `overlayMode`, `load()`, `update()`, `upload()`, `drawPost()`, `onSprintDone()`, `onContextLost()`, `dispose()`) so future worlds cannot drift across 15+ scattered `if (world === N)` blocks.

---

## Phase 3 (P2): Audio Polish & Musicality

### `AUDIO-01` — Smooth 250 ms pause fade-out / 400 ms resume fade-in
- **Why:** Pausing via `Space` or button currently cuts audio/reverb tails abruptly. Adding a gentle linear/exponential ramp on `masterGain` makes pausing for a hallway knock or Teams call feel studio-grade.

### `AUDIO-02` — Faster first-chapter entry when channel-surfing
- **Why:** Flipping stations with `[`/`]` starts every station at bar 0 of a full `intro` (36 s on Downtempo, 32 s on Space Ambient), making browsing feel sluggish.
- **Fix Spec:** On chapter 0 only (or when `journey > 0.2`), cap `intro` to 2–4 bars on groove-driven stations so listeners hear the station's core identity within ~8–12 seconds, while preserving full atmospheric intros on chapter 1+.

### `AUDIO-03` — 4-bar drum phrase micro-variations for 2+ hour sessions
- **Files:** `src/audio/styles.ts`, `src/audio/sequencer.ts`
- **Why:** Most stations alternate only 2 drum bars (`A/B`). Adding subtle bar-4 ghost turnarounds / bar-8 open-hat or rim accents and differentiating `grooveA` vs `grooveB` hat textures dramatically reduces long-session fatigue.

### `AUDIO-04` — Packout 5th-string Travis thumb alternation + `Character` mode (*Full Packout* / *Empty House*)
- **Files:** `src/audio/stations/packout.ts:447`, `src/state.ts` (`STATION_MODES`)
- **Fix Spec:**
  1. In `shapeFor` (`packout.ts:447`), for 5th-string root chords (`bassStr === 1`, e.g., C, Am), set `bass2 = notes[2] !== null && alt !== 2 ? 2 : bassStr` so the D string joins Travis thumb alternation.
  2. Add a `STATION_MODES.packout` toggle: **Full Packout** (rotating cello/reed/glock + moving-day foley) vs **Empty House** (solo fingerpicked acoustic guitar + room echo only, zero tape rips/knocks for deep-writing listeners).

### `AUDIO-05` — "Headphones / Laptop Speakers" bass audibility toggle
- **Why:** 45–65 Hz sub-bass on Dub Techno, Future Garage, and Liquid DnB disappears on built-in laptop speakers.
- **Fix Spec:** Add a small output-profile toggle in `Mix` (`Headphones` / `Laptop speakers`) that enables gentle 2nd-harmonic warmth + ~80 Hz high-pass on the bass bus in Laptop mode so basslines translate clearly on small speakers.

---

## Phase 4 (P3): UI & UX Redesign (High-Leverage Friction Removal)

### `UX-01` — Streamline Landing Screen to "3-Second Time-to-Audio"
- **Files:** `src/ui/components.ts:259-295`, `src/styles/index.css`
- **Problem:** 32 buttons (13 taskings + 16 stations + 3 CTAs) push **"Tune In"** below the fold on 13" laptops and mobile.
- **Fix Spec:**
  1. Promote **"Tune In / Resume Last Session"** + **"Selected by today’s Duty Officer"** directly beneath the wire ticker (above the fold on all viewports).
  2. Show 6 curated Taskings initially with a subtle *"More taskings (7)"* toggle; keep the 16-station 4×4 grid compact below.

### `UX-02` — Split the 9-Section Sound Drawer into 4 Tabs (`Stations` | `Mix` | `World` | `Sprint`)
- **Files:** `src/ui/components.ts:340-499`
- **Problem:** `#panel-sound` stacks 9 sections (~55 controls, 12 sliders), and clicking the dock station name scroll-jumps halfway down it.
- **Fix Spec:**
  1. Give **Stations & Taskings** its own top-level drawer tab (grouped into *Acoustic & Calm*, *Groove & Study*, *Electronic & Drive*), opened directly by clicking the center dock station tuner.
  2. Keep **Mix** focused purely on sound sculpting (Character, Shape, Layers, Lock & Mutate, Focus Atmosphere) with Cable Code & Diplomatic Pouch neatly tucked into a collapsible *"Save & Share"* footer.

### `UX-03` — Reclassify Worlds into 3 Clear Groups + Contextual Weather Hints
- **Files:** `src/state.ts:319-353`, `src/ui/components.ts:441-474`
- **Problem:** Living interactive rooms (*Packout Day*, *The Residence*, *Visa Window*, *Inbox Desk*) are buried under static **"Postcards"**, and Weather buttons appear active on sheltered worlds where they have no visible effect.
- **Fix Spec:**
  1. Group worlds into **Living Rooms** (`packout`, `residence`, `visaWindow`, `deskInbox`), **Endless Journeys** (`rainCorridor`, `pixelForest`, `nightTrain`, `cloudSea`, `endlessRange`, `deepField`), and **Postcards** (`studyWindow`, `tropicalCoast`, `cascadeValley`, `neonCity`, `orbitalHorizon`).
  2. Display a 1-line contextual note under Weather when on a sheltered/indoor world (e.g., *"Deep space — always clear"*, *"Weather shows in the menu bar"*, *"Rain & mist appear through the window"*), and subtly hint interactive elements (e.g., tooltip/badge for Visa Window's clickable `214b` stamp).

### `UX-04` — Live Lineup / Composer Inspector Popover on Top HUD Badge
- **Files:** `src/ui/components.ts:300-317`, `src/audio/sequencer.ts`
- **Spec:** Clicking the top-left `Cmaj9 · Peak · 84 BPM` badge opens a compact glass popover showing Key & Scale, Chapter & Section progress bar, and active instruments/soloist (e.g., *"Tenor Sax solo · Walking Upright · Brushes resting"* on Jazz; *"Fingerpicked Acoustic in G · Cello guest"* on Packout).

### `UX-05` — True "Audio Only (0% GPU)" Display Mode
- **Files:** `src/visuals/renderer.ts`, `src/ui/components.ts:476-498`, `src/state.ts`
- **Why:** Even 20 FPS `Laptop saver` initializes WebGL2, which falls back to 100% CPU SwiftShader on locked-down enterprise/Citrix/VDI laptops.
- **Spec:** Add an **Audio only (0% GPU)** option in Display that pauses/skips WebGL rendering completely and renders a calm, time-of-day CSS gradient + subtle chord glow—maximizing battery on flights and locked-down gov laptops.

---

## Phase 5 (P4): Differentiated Next-Step Feature Backlog (Zero-Backend)

1. **`FEAT-01` — Floating Mini-Player (Document Picture-in-Picture API):** One-click pop-out floating corner widget (gracefully hidden where `documentPictureInPicture` is unsupported) showing sprint countdown, play/pause, mute/duck, station switcher, and dispatch whisper so DipLoFi stays reachable over Word/Outlook/Docs.
2. **`FEAT-02` — Zero-Server "Watch Floor Sync" (UTC Clock Sync):** Optional `sync=1` share-link mode that computes chapter/bar offset deterministically from `Date.now()` + cable code, letting colleagues at different posts hear the exact same bar, chord, and sprint timer in lockstep with **0 servers and 0 KB/s**.
3. **`FEAT-03` — Instant "Hallway Knock / Call Duck" (`D` key):** Single key/button that smoothly ducks music to 10% (or fades gently to pause in 300 ms) and fades smoothly back on release—built for sudden Teams calls or desk interruptions.
4. **`FEAT-04` — "Workday Arc" (Multi-Hour Auto-Station Schedule):** Optional 2h/4h/8h briefing arc (e.g., *Felt Piano → Lo-Fi Study → Melodic House → Bossa Wind-Down*) that crossfades stations smoothly during sprint breaks.
5. **`FEAT-05` — "Diplomatic Passport" (Quiet Local Keepsake):** Unify existing local `stationsHeard`, `lifetimeSprints`, and `fieldLog` into an understated vintage passport modal that unlocks subtle post stamps for finishing sprints across different Living Rooms / Worlds (zero streaks, zero nag, 100% `localStorage`).

---

## Recommended Execution Order for the Coding Agent
1. **PR 1 — Correctness & Stability (`BUG-01` through `BUG-10`) + GPU/Audio Quick Wins (`PERF-02`, `PERF-03`, `AUDIO-01`)**: Zero UX churn, eliminates every real audio/visual bug and leak.
2. **PR 2 — Code Splitting & Architecture (`PERF-01`, `PERF-04`)**: Lazy-load shaders, world helpers, `questIntro`, and heavy station engines to pull `index.js` back under ~400 KB raw.
3. **PR 3 — UI/UX Polish (`UX-01` through `UX-05`) + `AUDIO-02`–`AUDIO-05`**: Streamlined landing, 4-tab drawer, Living Rooms category, Audio-Only 0% GPU mode, Packout Empty House mode.
4. **PR 4 — Signature Feature (`FEAT-01` Document PiP Mini-Player or `FEAT-02` Watch Floor UTC Sync)**.
