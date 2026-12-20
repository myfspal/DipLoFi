# DipLoFi v5.3 Polish Runbook — Far Station (Cool Cosmic), Space Ambient Composer & Scene Polish

**Base commit:** `main` @ `bc79c59` (`DipLoFi 5.1 and 5.2: Far Station (#1)`)  
**Owner decisions locked (19 Dec 2026):**
- **Far Station visual direction:** **Option B — Cool Cosmic** (*Mass Effect × Futurescapes*: slate-blue/icy silver-teal/charcoal-indigo storm giant, electric-cyan atmospheric limb, pale ice-blue/silver rings, velvety black void, razor-sharp pinpoint beacons, panel-seamed rim-lit hull, with the **tiny amber chancery windows and leather diplomatic pouch** as the sole warm human anchors).
- **Space Ambient audio:** Bundle the P0 `ShadowSwell` leak fix + the lean *Mass Effect × Futurescapes* `ambientComposer` + copy tweaks into this runbook.
- **Out of scope (do NOT touch):** **`orbitalHorizon` (world 4)** — leave as-is per owner direction.

---

## Hard Invariants (Do Not Break)
- $0 forever, 0 KB/s audio streaming, **0 external runtime URLs** in `dist/`.
- `__DIPLOFI_ANALYTICS__` must strip to zero in standalone builds.
- Preserve `#v=...` URL hashes, existing 5-digit & legacy cable codes, and `diplofi:v2` `localStorage` backwards compatibility.
- Keep all **17 worlds** code-split and **Audio-Only (`0% GPU`)** truly zero-chunk / zero-canvas.
- Do not change Far Station's `FE` kind numbering (`src/visuals/fsEncounters.ts:26-29`) or Passport IDs.

---

## P0 — Fix First (Audio / Memory Leak)

### 1. `ShadowSwell` permanently leaks a live delay feedback loop
- **File:** `src/audio/shadow.ts:129-156`
- **Bug:** Each time the Shadow plays (~every 20 min on Far Station), `ShadowSwell.start()` creates a live feedback loop (`echo -> echoLp -> fb -> echo`) plus `droneLp`, `drone`, `sub`, `cl`, `wavAmt`, and per-call `g` gains — none of which are ever disconnected after `stopAt`. Oscillators stop, but the feedback subgraph stays live on `this.out` forever.
- **Fix:** Track every created `AudioNode` (not just oscillators/gains) for the active shadow run. Disconnect them in a cleanup timer right after fade-out (`t1 + 2.5 s`) and inside `cut()` (after its `fade` completes). Verify repeated `forceShadow()` calls leave node count flat.

---

## P1 — Far Station: Cool Cosmic (Option B), Crispness, Mobile Framing & 30 FPS

### 2. Regrade Far Station to Option B — Cool Cosmic
- **File:** `src/visuals/glsl/farStation.ts`
- **Gas giant palette:** Shift warm amber/brown bands toward **deep slate-blue, icy silver-teal, and charcoal-indigo** storm bands across all times of day (keep subtle day/night variation so `dawn`/`golden`/`twilight`/`midnight` still read distinctly without turning muddy brown-orange).
- **Atmospheric limb:** Crisp, luminous **electric-cyan / cool ice-blue** Rayleigh scatter edge along the lit limb, fading smoothly into velvety black space.
- **Planetary rings:** Shift muted brown-grey rings to **crisp pale ice-blue and silver**, boost ring highlight contrast, sharpen the **Cassini gap**, and carve a crisp dark planet shadow slice across the far side of the rings.
- **Warm human anchor (preserve!):** Keep the **lit chancery windows warm amber** and the **leather diplomatic pouch** warm brown on the shuttle sill so they stand out as the lone human warmth against the vast cold cosmos.

### 3. Sharpen beacons, cut grain, clear planet scratches, detail hull
- **File:** `src/visuals/glsl/farStation.ts`
- **Navigation beacons & hub glows:** Shrink halo radii by **~50–65%** on the red mast beacon, green consular dock beacon, white lower core glow, and inner-hub orange dots. Give each a **tight `1–2 px` white-hot pinpoint core** with a crisp, restrained halo (no soft fuzzy balls).
- **Glass grain & streaks:** Cut static window glass grain roughly **50%** so deep space reads as clean, velvety midnight black with **crisp pinpoint stars** (and faint distant blue-violet nebula dust). Move/soften diagonal bright glass streaks toward the outer bezel corners so they never cross the dark planet face at midnight.
- **Station hull detail:** Add subtle dark **hull panel seams** and a **sharp cool blue-silver sunlit rim highlight** along the lit edge of the rotating wheel and spokes so the station reads as monumental, engineered hardware instead of flat matte grey.

### 4. Mobile portrait framing (`390×844`)
- **File:** `src/visuals/glsl/farStation.ts` (and `src/visuals/fsBoard.ts` if needed)
- **Bug:** On `390×844`, the right consular dock arm and green beacon clip off the right edge of the viewport.
- **Fix:** Slightly reduce station scale and/or nudge X left in portrait aspect so the entire station silhouette (including both outer beacons) sits comfortably inside the shuttle window bezel. Ensure the top `WELCOME ABOARD` notice board padding/font-size sits cleanly inside the top bezel curve at `< 480 px`.

### 5. Cap Far Station at 30 FPS
- **File:** `src/visuals/renderer.ts:62`
- **Fix:** Add `16` (`farStation`) to `CALM_WORLDS` alongside `cascadeValley`, `orbitalHorizon`, `visaWindow`, `residence`, and `packout` so its 968-line procedural shader stops running uncapped at 60 FPS on laptops and phones.

---

## P2 — Far Station Behavior & Mobile Dispatch Guard

### 6. `sprintCable()` skips the dish flare during an active encounter
- **File:** `src/visuals/fsEncounters.ts:122-125`
- **Bug:** When a sprint finishes while another encounter is active, `this.tell('cable')` logs the line and stamp, **but never calls `this.onCable?.()`**.
- **Fix:** Call `this.onCable?.()` before returning in that branch so the dish always fires its transmission visual.

### 7. `FsLog` does not reposition on resize / phone rotation
- **File:** `src/visuals/fsEncounters.ts:260-266`
- **Bug:** `top` / `right` are calculated once in `show()`, unlike `FsBoard.place()` (`src/visuals/fsBoard.ts:246-259`).
- **Fix:** Recalculate `FsLog` position on `resize` while visible (or expose a small `place()` helper called on resize and in `show()`).

### 8. Guard `.dispatch-whisper` width when drawer is open on narrow screens
- **File:** `src/styles/player.css:236`
- **Bug:** `body.drawer-is-open .dispatch-whisper { max-width: min(46ch, calc(100vw - var(--drawer-w) - 64px)); }` collapses the dispatch line to **1 word per line** on `390×844` if the drawer is open.
- **Fix:** Hide `.dispatch-whisper` (or keep `min-width` / `max-width: calc(100vw - 40px)` under the drawer) at `@media (max-width: 760px)`.

---

## P2 — Space Ambient: Lean *Mass Effect × Futurescapes* `ambientComposer`

Space Ambient currently has strong DSP (7 s Householder FDN hall, nebula drone, solar wind, `shadow.ts`) but still relies on stock `sequencer.ts` chord/melody picking. Keep changes lean (~150–200 lines in `src/audio/stations/ambient.ts`, small targeted edits in `styles.ts`, `theory.ts`, `sequencer.ts`).

### 9. Foundation bugs to fix first
- **C-key nebula pedal jump** (`src/audio/stations/ambient.ts:353`): `38 + ((b.key + 10) % 12)` puts C at `C3 (48)` while `shadow.ts:62` uses `C2 (36)` — normalize C to `36` (`C2`) so the low end stays anchored and matches the Shadow.
- **Drop `peakOctave: true`** (`src/audio/styles.ts:559-562`): prevents `spaceBrass` / `grand` leads from jumping into brittle `G5–A6` (`MIDI 79–93`). Keep melodies inside the lonely mid-register (`C4–D5`, `MIDI 60–74`).
- **Route `shimmer` into the 7 s deep-space hall** (`src/audio/sequencer.ts:1299`): send to `this.layerOut('melody')` instead of `mix.wet.melody` (2.4 s stock hall).
- **Clamp `playNebula` duration on halved intro/outro sections** (`src/audio/stations/ambient.ts:148`, `src/audio/arrangement.ts:678`): pass `sectionBars` (or actual section duration) so a 37.5 s halved intro/outro doesn't fire a 116 s drone tail.
- **Minor cleanup:** Simplify `(pc - 96 % 12 + 12) % 12` at `ambient.ts:368` to `pc % 12`.

### 10. Lean `ambientComposer` (inside `src/audio/stations/ambient.ts`)
Build around five signature elements — **do not** copy external compositions; capture the *isolated, lonesome, vast sci-fi* grammar:
1. **Always-on whisper-quiet analog pulse arp:** Move a darker, quieter, low-pass-filtered analog arp **out** from behind `drumsMin: 0.25` (`src/audio/styles.ts:554`) so it breathes gently even at `drumsLevel: 0` during `grooveA`/`peak` and fades out in `breakdown`/`outro`. Raising **Drums** still brings in the louder pulse and halftime beat.
2. **Deterministic 3–5 note "signal" motif (mid-register `C4–D5`):** Per chapter (seeded from cable code), state a fragile 2–4 bar motif (e.g., `1–5–b6–5` or `1–9–4–1`), then leave **2–6 bars of real silence** so only the 7 s FDN hall tail and nebula drone breathe. Voice with a slow-attack, subtly pitch-drifting sine/triangle + soft filtered saw (`CS-80` warmth).
3. **Austere, bittersweet harmony (`src/audio/theory.ts:210-223`):** Keep Dorian/Lydian for occasional warm chapters, and add colder Bank B palettes using **hollow open fifths, `sus2`, `min(add9)`, `i → bVI → bVII`, and subtle Phrygian (`bII`) inner-voice drift**.
4. **Sub-octave horizon anchor:** Blend a very soft sub-octave sine under the `playNebula` pedal (`C2–B2`) so it feels vast and chest-deep without muddying laptops.
5. **Distant echoing beacon / bowed-glass sigh:** Every 1–2 phrases, fire one whisper-quiet **falling-semitone or open-fifth call** (the gentler cousin of `shadow.ts`'s call) through a **dotted-eighth stereo ping-pong delay → 7 s FDN hall**.

*(Note: verify `ambient` cable-code determinism stays intact — use the chapter's seeded PRNG, never `Math.random()`.)*

---

## P2/P3 — Targeted Visual Polish (Other Scenes)

- **Cascade Valley (`cascadeValley`, world 2):** Replace/break up the evenly repeating pale horizontal sky haze blobs above the mountain ridge with irregular multi-octave fBM mist drifting organically behind the peaks.
- **Endless Range (`endlessRange`, world 5):** Slightly soften aerial-perspective fog on the far right ridge to smooth faint stairstepped silhouette aliasing; add a subtle horizon sun-bloom halo.
- **Tropical Coast (`tropicalCoast`, world 1):** Feather/soften the palm frond silhouette to match **Poolside's** wispy palm; warm and slightly brighten the golden sun disc core.
- **Inbox Desk (`deskInbox`, world 12):** Trim/soften the top fade mask on the **Pings** card so the top ping (`Home: dinner thursday?`) reads cleanly.
- **Night Train (`nightTrain`, world 7):** Subtle contrast lift on the mountain silhouettes and optional faint warm distant village light clusters in the valley for depth.

---

## P3 — Copy Polish
- **`src/state.ts:292`:** Update `downtempo` `postTitle` from `Surprise CODEL` → `CODEL Inbound` (matches tasking at `src/state.ts:505`).
- **`src/state.ts:271`:** Verify Space Ambient's tagline (*"Haunting slow-motion analog arps, cosmic brass swells and uncharted starlight."*) now matches the default audio once the whisper-quiet pulse arp is always on.

---

## Verification Checklist Before Pushing
1. `npm run build` passes with 0 TS/Vite errors; `dist/` has **0 external URLs** and **0 analytics strings**.
2. Run `docs/v5/test-scripts/far-station.cjs` (wide `1600×900` + phone `390×844` across `dawn`, `golden`, `twilight`, `midnight`) — confirm **0 GL/console errors** and that the full station silhouette (both beacons) fits cleanly on `390×844`.
3. Visual spot-check of **Far Station Option B** renders at `midnight`, `twilight`, `golden`, `dawn`, and `390×844` — verify cyan limb, icy silver rings + Cassini gap + planet shadow, pinpoint beacons, reduced grain, and warm amber chancery windows + pouch contrast.
4. Run audio/shadow leak check: trigger `forceShadow()` multiple times and confirm Web Audio node count does not grow after fade-out / `cut()`.
5. Confirm `orbitalHorizon` (world 4) was **not** modified.
6. Confirm Audio-Only (`0% GPU`) and lazy-loading still pass (`docs/v4/test-scripts/gate.cjs` / `lazy.cjs`).
