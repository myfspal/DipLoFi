# DipLoFi v6.0 — Border Post Watercolor Overhaul, Sandstorm, Desert Polish & UX Runbook

> **Branch:** `v6` (base commit `acc833c`, tracking `origin/v6`)  
> **Scope status:** Locked by owner on 2026-12-21  
> **Goal:** Upgrade *The Border Post* to a dreamlike watercolor & ink wash scene with a new **Dust / Sand Storm (`BP_SANDSTORM = 5`)** encounter, fix the Desert Acoustic DSP & cold-load bugs, sharpen the Space Ambient Sound Lab UX, and ship the full v6 UI/UX bug-fix & polish pass before tagging v6.0.

---

## Scope Boundary & Non-Negotiable Invariants

### In Scope for v6
1. **The Border Post** — Watercolor & ink wash shader overhaul, mobile portrait framing fix, and **`BP_SANDSTORM = 5`** encounter (with optional gentle desert wind/shelter audio tie-in).
2. **Desert Acoustic** — Cold-load `Desert Guitar` fix, tremolo negative-gain fix, Karplus-Strong 0.5-sample pitch compensation + pitch-normalized decay, musicality/percussion upgrades, Hijaz option in Bank B, tagline/defaultTimeOfDay alignment, and `STATION_MIX_DB.desert` recalibration.
3. **Space Ambient Sound Lab** — Forward bus rebalance, live activity dots on layer pills, and 3 one-click presets (`Deep Void`, `Orbital Watch`, `Full Cosmos`).
4. **UI & UX Pass** — 5 concrete bug fixes and 4 high-impact upgrades (Command Palette, clickable Passport Bid List, Backdrop visual swatches & grouping, "Resume Last Post" landing continuity).
5. **Verification** — Real-device Shiny Pass check, zero-network & audit checks, extended `v6-audio.cjs` / `v6-ui.cjs`, and Border Post visual screenshot matrix.

### Explicitly Deferred to v7 (Do NOT Build in v6)
- Backlog stations in [`docs/v6/BACKLOG-STATIONS.md`](BACKLOG-STATIONS.md) (`chamber`, `amapiano`, `binaural`).
- Any new infinite worlds or postcard scenes beyond `borderPost`.

### Hard Invariants
- **\$0 forever, 0 KB/s audio streaming, zero external runtime URLs or textures** in `dist/` (no image/paper-grain PNGs — synthesize all watercolor tooth and ink edges procedurally in GLSL).
- `__DIPLOFI_ANALYTICS__` remains stripped in production.
- Preserve `#v=` URL hash decoding and `diplofi:v2` / `diplofi:passport` storage compatibility.
- **Deterministic cable codes:** Use seeded PRNG (`pick` from `src/audio/stations/v6kit.ts`) for all musical choices — never `Math.random()` inside audio scheduling.
- Audio-Only mode stays `0% GPU`; `CALM_WORLDS` & `SHELTERED_WORLDS` keep `16` (`farStation`) and `17` (`borderPost`).
- `npm run build`, `npm run audit:check`, and `npm run test:no-network` must pass before merging.

---

## Part 1 — The Border Post: Watercolor & Ink Wash Overhaul + Sandstorm

### Visual Direction (Approved)
Move *The Border Post* (`src/visuals/glsl/borderPost.ts`) from flat crisp vector shapes to a **dreamlike watercolor & ink wash** aesthetic inspired by *Gris*, *Alto's Odyssey*, and a diplomat's travel-journal watercolor — **keeping existing landmarks and the angular mountain silhouette** (do NOT attempt photorealism).

Pure procedural WebGL2 GLSL renders this cleanly at 30 FPS (`CALM_WORLDS` already includes `17` at `src/visuals/renderer.ts:64`) with zero texture downloads.

### 1.1 Five Procedural Watercolor Techniques (`src/visuals/glsl/borderPost.ts`)
1. **Cold-press paper tooth (screen-space, static):** Subtle 2-octave paper grain (`0.94..1.05`) + delicate horizontal/diagonal cotton fibers mixed lightly over the frame so flat fills read as painted rag paper.
2. **Hand-drawn wobbly edges + wet-edge pigment pooling:** Perturb SDF distances with high-frequency noise (`d += (noise(P * 85.0) - 0.5) * 0.0025`). Add a faint darker pooled pigment ring along edges (`exp(-abs(d) / edgeW)`) and a delicate dry-ink contour on architectural silhouettes and mountain ridges.
3. **Wet-on-wet pigment blotches & hue drift:** Modulate interior fills with `0.84 + 0.30 * fbm(P * 14.0)` and gentle temperature shifts (terracotta ↔ dusty rose ↔ violet shadow). Under `lowPower`, drop 1 fBM octave while keeping paper tooth and edge pooling intact.
4. **Valley mist & grounded foreground:** Paint a luminous cream/rose valley mist band along the feet of the ridges to break the flat horizon line (`hor = 0.33`). Give the foreground road apron an uneven washed edge, scattered boulders/desert scrub, and soft directional contact shadows beneath the booth, sandbags, flagpoles, barrier, and visiting vehicles.
5. **Architecture & pinpoint lighting:**
   - Weathered stucco wash on the crossing booth with a corrugated tin awning overhang and warm under-eave light spill.
   - Mullioned glowing booth window, thin roof antenna with a tiny red aviation beacon.
   - Subtle warm floodlight bounce across the booth's right wall.
   - `fsPin`-style white-hot pinpoint lamps on the barrier tip, distant outpost, and vehicle headlights.
   - Crisp `1 px` golden drifting dust/light motes instead of fuzzy moth blobs.

### 1.2 Palette Across Times of Day
- **Dawn:** Soft peach horizon, pale rose wash, cool indigo mountain shadows.
- **Golden:** Sun-baked ochre sky, warm terracotta ridges, sunlit dust.
- **Twilight (default):** Coral & apricot alpenglow melting into lavender-plum peaks.
- **Midnight:** Prussian-blue ink wash sky, slate-violet mountains, warm amber booth window anchor.
- **Snow handling:** Keep snow caps strictly on the highest distant peaks in dry weather; reserve heavy falling snow for Weather = `Rain` (`SHELTERED_WORLDS` comment at `src/visuals/renderer.ts:53` notes Border Post renders its own snow).

### 1.3 Mobile Portrait Framing Fix (`390×844`)
On narrow portrait viewports (`asp < 0.8`), the current flagpole spread clips the left flag in half and crops the right flag + floodlight mast off-screen.
- Tighten flagpole horizontal spread when `asp < 0.8` (e.g., `±0.48` instead of `±0.67`).
- Adjust camera pan/scale so the **booth, barrier arm, both flagpoles, and floodlight mast** all sit comfortably inside the frame and above the bottom player dock at `390×844`.

### 1.4 New Encounter: Dust / Sand Storm (`BP_SANDSTORM = 5`)
Update [`src/visuals/borderPost.ts`](../../src/visuals/borderPost.ts):
- Add `export const BP_SANDSTORM = 5;` alongside `BP_NONE = 0`, `BP_PAPERS = 1`, `BP_FLAGS = 2`, `BP_CONSULAR = 3`, `BP_TRAVELLERS = 4` (`borderPost.ts:16-20`).
- Append to `DURATION` (`~85 s`), `SEEN_AT` (`~25 s`), `IDS` (`'border:sandstorm'`), and `LINES`:
  ```ts
  'Dust storm rolling through the pass. Barrier stays down until the air clears.'
  ```
- **Guard rails:** Never fire under `reducedMotion`, active snow weather (`rain`), or while another encounter is active. Ensure `BorderScene.force(BP_SANDSTORM)` works cleanly for testing and screenshot verification.
- **Visual beats (`85 s` total):**
  - `0–20 s` (roll-in): Distant ochre watercolor wash climbs across the pass; wind-swept golden brushstroke ribbons cross the road; visibility softens.
  - `20–65 s` (peak storm): Barrier arm stays lowered with a small red **`ROAD CLOSED`** sign hanging from it; flags whip hard sideways; booth window and barrier pinpoint lamp glow warmly through thick swirling ochre-amber wash.
  - `65–85 s` (clearing): Wash thins back to the horizon, ribbons fade, road sign lifts/clears with the arm back to standby.
- **Optional gentle audio shelter tie-in:** Mirror Far Station's `ShadowSwell` architecture — completely outside the musical composition, cleanly disconnected on teardown/scene exit. During peak storm, fade in a warm band-passed desert wind (`280–650 Hz`) and gently tuck a mild high-cut (`~1.2–1.5 kHz`) across the wind/ambience feeling so the booth feels sheltered. Keep it subtle and non-fatiguing.

---

## Part 2 — Desert Acoustic (`desert.ts`): Bug Fixes & Musicality Upgrades

All line references verified on `v6` (`acc833c`).

### 2.1 Bug Fixes (Required)
1. **Cold-load `Desert Guitar` (`stationStyle: 'alt'`) desync**  
   - **Files:** `src/audio/sequencer.ts:353-357`, `src/audio/stations/desert.ts:270-320`
   - **Cause:** `restart()` invokes `this.style.station?.layers?.(this.ctx, this.cfg)` synchronously at `sequencer.ts:357` **before** the async `loadStation(this.cfg.genre)` import at `sequencer.ts:354` resolves. On a cold `#v=...&sv=alt` link, `guitar.get(ctx)` stays falsy, so chords play Desert Guitar (via `s.cfg.stationStyle === 'alt'` at `desert.ts:275`) while the lead voice plays Oud (`desert.ts:255`).
   - **Fix:**
     - Re-invoke `this.style.station?.layers?.(this.ctx, this.cfg)` immediately after `loadStation(...)` resolves in `sequencer.ts`.
     - As a belt-and-suspenders guard, sync `guitar.set(ctx, s.cfg.stationStyle === 'alt')` inside `desert.ts` `step()`.

2. **Desert Guitar tremolo LFO drives `amp.gain` negative**  
   - **File:** `src/audio/stations/desert.ts:145-173`
   - **Cause:** `amp.gain` ramps down to `0.0001` (`desert.ts:149`), while the 5.6 Hz LFO adds `±0.08 * vel` directly onto `amp.gain` (`desert.ts:169-170`), pulling gain negative during the tail (inverted phase / audible ripple artifact).
   - **Fix:** Insert a dedicated multiplicative `tremGain` node between `amp` and `dest`:
     - Set `tremGain.gain.value = 0.90` and modulate `tremGain.gain` by `±0.10` from the LFO (so gain stays strictly within `[0.80, 1.00]`). Keep `amp.gain` purely for the note envelope.

3. **Karplus-Strong pitch offset & uneven high-note decay**  
   - **File:** `src/audio/stations/desert.ts:53-86` & `desert.ts:151`
   - **Cause:**
     - `ksBuffer` already has a one-pole all-pass fractional delay (`desert.ts:73-81`), **but** the two-point averaging filter `0.5 * (cur + next)` (`desert.ts:78`) introduces an extra `0.5`-sample phase delay that is not subtracted from `period`, leaving high notes flat against the exact-pitch `drone()`.
     - `decay` (`0.9984` guitar / `0.9955` bass / `0.9968` oud at `desert.ts:151`) is applied **per sample** (once per period, i.e., `freq` times per second), causing high lead notes (`MIDI 74–81`) to decay ~12× faster than bass notes.
   - **Fix:**
     - Subtract `0.5` sample when computing the delay line length (keeping the all-pass fractional delay):
       ```ts
       const period = Math.max(2.1, sr / midiToFreq(midi) - 0.5);
       ```
     - Pitch-normalize `decay` per second (`Math.pow(perSec, 1 / midiToFreq(midi))`, clamped safely `< 1`, paired with mild HF damping so upper partials soften naturally without choking the fundamental). Remember to include any changed effective decay key in `ksCache` (`desert.ts:43`).

### 2.2 Musicality & Copy Upgrades
4. **Lead density & stepwise Phrygian contour:**
   - In `src/audio/styles.ts:858`, lower Desert lead density from `count: [3, 6], space: 0.35` to `count: [2, 4], space: 0.45` so phrases breathe across the canyon slapback.
   - Favor stepwise Phrygian movement (`b2 → 1`, `b6 → 5`) and add occasional `risha` double-pick / grace-note ornaments (`45–65 ms` ahead of strong beats, chosen deterministically via `pick`).
   - Add rhythmic variation across bars in `FIGURES` (`src/audio/stations/desert.ts:265`) and bendir phrasing (`barInSection % 2` alternating accents/ghosts).
5. **Enrich bendir `dum` (`src/audio/stations/desert.ts:222-234`):**
   - Layer a short `~25 ms` band-passed goatskin slap (`~600 Hz`) on the attack and a whisper of snare-wire buzz so the frame drum sounds acoustic rather than pure sine pitch-drop.
6. **True Hijaz (Phrygian-dominant) option in Bank B (`src/audio/theory.ts:427-444`):**
   - Currently Bank B keeps `scale: 'phrygian'` while only hinting at Phrygian-dominant via `[1, 'maj7']`. Add a true `hijaz` / `phrygianDominant` option (`austereB` or Bank B scale override — see existing `austereB` pattern at `src/audio/theory.ts:465-467`) with a raised 3rd so Bank B chapters blossom with genuine Hijaz color.
7. **Align tagline and default time of day (`src/state.ts:348-350`):**
   - `tagline` says `"...at golden hour."` (`state.ts:348`) while `defaultTimeOfDay` is `'twilight'` (`state.ts:350`). Update the tagline to `"...at dusk."` (matches the approved watercolor twilight default) — or change default to `'golden'` if preferred, keeping both consistent.
8. **Recalibrate level:** Run `node scripts/audio-audit.cjs --calibrate 120 desert` and update `STATION_MIX_DB.desert` if the KS decay / bendir changes shift LUFS.

---

## Part 3 — Space Ambient Sound Lab Polish

- **Forward sub-bus rebalance (`src/audio/stations/ambient.ts`):** Currently `Nebula` sits ~10 dB beneath the pads and `Motif` / `Beacon` are sparse enough that toggling pills can feel subtle. Lift the 5 sub-buses so **every toggle creates an unmistakable audible shift** without breaking overall loudness (verify with `node scripts/audio-audit.cjs`).
- **Live activity dots (`src/ui/markup.ts:383-392`, `src/ui/components.ts`):** Add a subtle pulsing dot on each of the 5 layer pills (especially `Motif` and `Beacon`) that lights when that layer actively sounds.
- **3 one-click presets above the layer pills:**
  - **Deep Void:** `nebula + swells`
  - **Orbital Watch:** `nebula + pulse + motif + beacon`
  - **Full Cosmos:** all 5 active

---

## Part 4 — UI & UX Fixes and Enhancements

### 4.1 Bug Fixes (Exact Anchors Verified on `v6`)
1. **Undo toast collides with Far Station notice board**  
   - **File:** `src/styles/index.css:578-661`
   - **Fix:** Anchor `.toast` above the bottom player bar (`top: auto; bottom: calc(var(--bar-h) + 14px);`) when `body.world-far` is active (or universally), keeping it clear of both Far Station's top/mid notice board and the bottom-right stamp chip. Respect existing `body.sheet-is-open` (`index.css:641`) and `body.drawer-is-open` (`index.css:657`) overrides.
2. **Mutually exclusive overlays**  
   - **File:** `src/ui/components.ts`
   - **Fix:** Opening `#btn-station-list` (Stations sheet), `openDrawer` (Mix/Backdrop/Sprint drawer), or `#btn-more` (More menu) must close the other two so stacked panels cannot trap focus or obscure controls.
3. **Stations Sheet (`17 stations`) clipping & shortcut clutter**  
   - **Files:** `src/ui/markup.ts`, `src/styles/panels.css`
   - **Fix:** Tighten row vertical density so more stations fit comfortably above the fold, add a subtle bottom scroll-fade shadow indicating scrollability, and show clean `1–9` shortcut badges on rows 1–9 only — remove noisy `Shift + 7`-style badges on rows 10–17 (handled by the Command Palette below).
4. **Hoist station-specific controls to the top of the Mix tab**  
   - **File:** `src/ui/markup.ts:371-412`
   - **Fix:** Move `#space-layers-section` (currently line `383`) and `#station-mode-section` (currently tucked inside `#fine-tune` at line `401`) **above** `Shape` (`line 372`) and `Atmosphere` (`line 377`), so listeners immediately see the controls unique to the station they are on.
5. **Remove duplicate Passport entry on desktop**  
   - **Files:** `src/ui/markup.ts:193, 221`, `src/styles/player.css`
   - **Fix:** Keep `#btn-bar-passport` on the desktop player bar and hide `#btn-passport` inside `#more-menu` at `@media (min-width: 761px)` (matching the existing `760px` / `761px` breakpoint in `player.css:254, 890`). Keep `#btn-passport` visible on mobile where the bar hides `#btn-bar-passport`. Add a clear tooltip/label for `Mini player` while updating menu labels.

### 4.2 UX Upgrades
6. **Command Palette / Quick Switcher (`/` or `Cmd/Ctrl+K`)**  
   - Lightweight zero-dependency keyboard-first modal filtering all **17 stations**, **18 worlds**, **14 taskings**, and saved mixes.
   - Accessible semantics: `role="combobox"`, `aria-activedescendant`, Arrow Up/Down navigation, `Enter` to jump, `Escape` to close. Close competing overlays when opened.
7. **Clickable Diplomatic Passport Bid List**  
   - **Files:** `src/ui/passportView.ts:485-487`, `src/styles/passport.css`
   - **Fix:** Convert `.bid-slot` `<li>` entries into `<button type="button" class="bid-slot" data-bid-genre="${g}">`. Clicking closes Passport, tunes straight into that station, and shows a toast: `"New posting: <postTitle>"`.
8. **Backdrop Picker Mood Swatches & Grouping**  
   - **Files:** `src/ui/markup.ts:476-486`, `src/styles/panels.css`
   - **Fix:** Add a compact 3-color CSS gradient accent strip (mood swatch) to each of the 18 backdrop cards, and organize cards into three scannable groups: **Infinite Journeys**, **Posts & Windows**, and **Space & Sky**.
9. **Landing Screen "Resume Last Post" Continuity**  
   - **Files:** `src/ui/markup.ts`, `src/ui/components.ts`
   - **Fix:** For returning listeners with a saved mix in `diplofi:v2`, offer a dynamic primary CTA (`Resume <Station> · <Post>`) or clean secondary pill. Keep first-time visitors on the existing uncluttered landing screen.

---

## Part 5 — Verification Checklist

### Build, Static & Offline Audits
- [ ] `npm run build` — 0 TypeScript / Vite errors; verify `dist/` has 0 external runtime URLs and 0 `__DIPLOFI_ANALYTICS__` leaks.
- [ ] `npm run audit:check` — green.
- [ ] `npm run test:no-network` — green.

### Audio & Encounter Regression Tests
- [ ] `node scripts/audio-audit.cjs --calibrate 120 desert` — confirm level and update `STATION_MIX_DB.desert` if needed; spot-check Space Ambient loudness balance across all 3 Sound Lab presets.
- [ ] `node docs/v6/test-scripts/v6-audio.cjs` — extend with:
  - Cold-load `#v=...&g=desert&sv=alt` test verifying both chord and lead voices resolve to `desertGuitar` (no Oud leak).
  - Desert Guitar tail check verifying `tremGain` never pulls gain negative.
  - Pitch accuracy check across `MIDI 50, 62, 74, 81` against `drone()` reference.
- [ ] `node docs/v6/test-scripts/v6-ui.cjs` — extend with:
  - `BorderScene.force(BP_SANDSTORM)` compiles cleanly, logs `'border:sandstorm'`, and tears down wind/shelter audio cleanly on world exit.
  - Toast vs Far Station non-overlap check.
  - Mutually exclusive overlay check (Stations sheet / Drawer / More menu).
  - Clickable Passport `.bid-slot` tunes into the clicked station and shows `"New posting: <postTitle>"`.
  - Command Palette opens on `/` and `Cmd/Ctrl+K`, filters stations/worlds/taskings, and navigates with arrows + Enter + Escape.

### Real-Device & Visual Checks
- [ ] Real-device Shiny Pass check per [`docs/v6/SHINY-PASS.md`](SHINY-PASS.md) (Embassy Window, Neon Grid City, Rain Corridor turns, Far Station).
- [ ] Border Post runs smoothly at 30 FPS (`CALM_WORLDS`) and respects `lowPower` (reduced fBM octave, grain + edge pooling retained) and `Audio only` (`0% GPU`).
- [ ] Capture and inspect Border Post screenshots at:
  - `dawn`, `golden`, `twilight` (default), `midnight`, `snow` (`Rain` weather)
  - `BP_SANDSTORM` (`roll-in` ~12 s and `peak` ~35 s with `ROAD CLOSED` sign)
  - Mobile portrait **`390×844`** confirming booth, barrier, **both flagpoles**, and floodlight mast are cleanly framed above the dock.
