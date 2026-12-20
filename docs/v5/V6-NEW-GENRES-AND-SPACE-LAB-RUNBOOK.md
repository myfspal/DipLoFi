# DipLoFi v6.0 Runbook — Space Ambient Live Mix Lab & Four New Stations

**Base commit:** `main` @ `41e5388`  
**Coordinates with:** [`docs/v5/V5-3-POLISH-RUNBOOK.md`](./V5-3-POLISH-RUNBOOK.md) (recommended: land v5.3's `ShadowSwell` P0 leak fix and Far Station Option B visuals first, or build directly alongside them).  
**Owner approval (19 Dec 2026):** Every DSP recipe below was validated and approved in the live browser Web Audio Audition Deck prototype (`diplofi_genre_audition_deck.html`).

---

## Hard Invariants (Do Not Break)
- **\$0 forever, 0 KB/s audio streaming**, **0 external runtime URLs** in `dist/`.
- `__DIPLOFI_ANALYTICS__` must strip to zero in standalone builds.
- Preserve backwards compatibility for `#v=...` URL hashes, existing 5-digit & legacy cable codes, and `diplofi:v2` `localStorage` (plus keep `diplofi:passport` separate).
- **Deterministic cable codes:** use the chapter's seeded PRNG (`SeededRng` / deterministic hash) for every musical choice — never `Math.random()` in sequencing or patch selection.
- Keep all **17 worlds** code-split and **Audio-Only (`0% GPU`)** truly zero-chunk / zero-canvas.
- `npm run audit:check` and `npm run test:no-network` must pass before pushing.

---

## Part 1 — Space Ambient v2: Live 5-Layer Mix Controls

Expose the five approved *Mass Effect × Futurescapes* layers directly in the **Sound** tab when **Space Ambient** (`ambient`) is active, so listeners can sculpt their own orbital soundscape in real time without restarting playback.

### 1.1 State, Defaults & URL Hash (`src/state.ts`)
- Add types right next to `PianoVoiceId` / `StationStyleId` (`src/state.ts:66-71`):
  ```ts
  export type SpaceLayerId = 'nebula' | 'pulse' | 'motif' | 'swells' | 'beacon';
  export type SpaceLayers = Record<SpaceLayerId, boolean>;
  export const SPACE_LAYER_ORDER: readonly SpaceLayerId[] = ['nebula', 'pulse', 'motif', 'swells', 'beacon'];
  export const DEFAULT_SPACE_LAYERS: SpaceLayers = {
    nebula: true, pulse: true, motif: true, swells: true, beacon: true,
  };
  ```
- Add `spaceLayers: SpaceLayers;` to `DipLoFiConfig` (`src/state.ts:405-425`) and default to `{ ...DEFAULT_SPACE_LAYERS }` inside `createDefaultConfig` (`src/state.ts:430-462`).
- **URL hash serialization (`encodeConfigToHash` / `decodeConfigFromHash`, around `src/state.ts:573-656`):**
  - Encode as a compact 5-bit integer bitmask `sl` (`nebula = 1`, `pulse = 2`, `motif = 4`, `swells = 8`, `beacon = 16`).
  - **Omit `sl`** when all 5 layers are enabled (`mask === 31`) so existing/default URLs stay unchanged and backwards compatible.
  - When decoding, default to `{ ...DEFAULT_SPACE_LAYERS }` if `f.sl` is absent or not an integer in `0..31`.
- **Persistence across station switches:** Preserve `cur.spaceLayers` inside `loadMix` / station switches the same way `cur.pianoVoice` is preserved (`src/state.ts:1066,1095,1126,1155`). On explicit "Reset Mix", reset `spaceLayers` back to `{ ...DEFAULT_SPACE_LAYERS }`.
- **Optional analytics note:** Add `'spaceLayers'` only if the owner wants it tracked; otherwise leave `src/analytics.ts` untouched.

### 1.2 UI Controls (`src/ui/markup.ts`, `src/ui/components.ts`, `src/styles/panels.css`)
- Follow the exact contextual pattern of `STATION_MODES` (`src/ui/components.ts:426-433,1309`): show a **"Space Ambient layers"** control block inside the **Sound** tab **only when `config.genre === 'ambient'`**.
- Render 5 crisp toggle pills (`aria-pressed="true|false"`), responsive (`grid-cols-1` / `grid-cols-2` on narrow phones, wrapping cleanly on desktop), each with title + 3-word subtitle:
  1. **Deep C2 Nebula** — `C1/C2 sub + saw sweep`
  2. **Analog Pulse** — `Whispered dark arp`
  3. **CS-80 Motif** — `C4–D5 fragile rests`
  4. **Austere Fifths** — `Open 5ths & Phrygian`
  5. **Beacon Call** — `Semitone ping-pong`
- Clicking a pill updates `store.updateConfig({ spaceLayers: { ...cfg.spaceLayers, [id]: !cfg.spaceLayers[id] } })` and smoothly fades that layer in/out without clicking or resetting the chapter.
- **Keep one invariant clear:** Do not allow accidental confusion when a user mutes all 5 layers — either keep all 5 freely toggleable (fine for a sound lab) and let the status toast/hint remind them if all 5 are off, or gently show `"All Space Ambient layers muted"` as a subtle hint below the pills.

### 1.3 Audio Engine (`src/audio/stations/ambient.ts`, `src/audio/styles.ts`, `src/audio/theory.ts`, `src/audio/sequencer.ts`)
- Create **5 persistent per-context `GainNode` sub-buses** (`nebula`, `pulse`, `motif`, `swells`, `beacon`) routed into the station's deep-space Householder FDN hall (`RT60 ≈ 7–7.5 s`, low-pass darkening loop) and dry layer bus.
- Expose a live updater called from `Sequencer.updateConfig` (when `next.genre === 'ambient'` and `next.spaceLayers !== prev.spaceLayers`) that ramps each sub-bus via:
  ```ts
  node.gain.setTargetAtTime(on ? targetGain : 0.0001, ctx.currentTime, 0.18);
  ```
- **Target mix levels & exact DSP recipes (validated in the Audition Deck):**

  | Layer | Sub-bus target | Exact DSP Recipe |
  |---|---:|---|
  | **1. `nebula` — Deep C2 Nebula** | `0.42` | True `C2` anchor (`midi 36`, fix the old `38 + ((b.key + 10) % 12)` C3 jump so `C` lands on `36`, matching `src/audio/shadow.ts:62`) + sub sine (`root - 12`, gain `0.42`) + `root` sine (`0.36`) + detuned saws (`-7 / +8 cents`, `0.18` each) + fifth (`+7`, `+3 cents`, `0.11`) through resonant LP (`Q 2.6`, slow 18 s sweep `140–520 Hz`). Clamp halved intro/outro tails to actual section length instead of firing a 116 s tail. |
  | **2. `pulse` — Analog Pulse** | `0.24` | Move a darker, quieter analog pulse **out** from behind `drumsMin: 0.25` (`src/audio/styles.ts:554`) so it breathes softly even at `drumsLevel: 0` (raising Drums still layers in the louder pulse & halftime thump). Voice: saw (`-5 cents`) + triangle (`+6 cents`), LP sweep `280 → min(920, f * 3.1) → 260 Hz` (`Q 1.6`), gentle stereo pan sway, dotted-eighth dark echo (`LP 1050 Hz`, `fb 0.42`). |
  | **3. `motif` — CS-80 Motif** | `0.36` | Deterministic 3–5 note fragile cell per chapter in the lonely mid-register **`C4–D5` (`MIDI 60–74`)**. **Drop `peakOctave: true`** (`src/audio/styles.ts:559-562`) and ensure `sequencer.ts:1168` does not lift it during `peak2`. Voice: sine + `0.28` filtered saw, pitch-in drift (`-12 / -14 cents → 0` over `0.55–0.65 s`), slow attack (up to `0.95 s`), delayed `4.4 Hz` vibrato (`7 cents`), LP `0.9× → 3.4× (cap 1850 Hz) → 1.1×`. Follow each 2-bar statement with **2–4 bars of real silence** so the 7 s hall breathes. |
  | **4. `swells` — Austere Fifths** | `0.34` | Slow-blooming detuned saws (`-6 / +6 cents`), LP `175 → 980 → 220 Hz` (`Q 1.5`), slow attack & release into the 7 s hall. Update `src/audio/theory.ts:210-223` so Bank B includes austere, bittersweet palettes: `Cm(add9)`/open 5th, `AbMaj7(no3)`, `DbMaj7#11` (Phrygian), and `Gsus4 → open 5th`. |
  | **5. `beacon` — Beacon Call** | `0.30` | Every 4–6 bars (~18–24 s), fire a whisper-quiet falling-semitone sine + `2.002×` triangle (`G5→F#5` or `Eb5→D5`, `3.4 s` exponential glide) through a **dotted-eighth stereo ping-pong delay** (`LP 1750 / 1550 Hz`, `fb 0.56`, pan `-0.68 / +0.68`) into the deep-space hall. Also route `style.extra === 'shimmer'` (`src/audio/sequencer.ts:1299`) through `this.layerOut('melody')` instead of `mix.wet.melody` so sparkles live in the same 7 s acoustic space. |

- **Teardown / zero-leak requirement:** Track every persistent `DelayNode`, `BiquadFilterNode`, `GainNode`, and `OscillatorNode` created per station mount (especially the ping-pong delay loops and `pulseEcho`). On station switch or `retireHall`, ramp down and explicitly `.disconnect()` all nodes after fade-out (matching the P0 `ShadowSwell` leak fix in `V5-3-POLISH-RUNBOOK.md`).
- **Tagline alignment:** With `pulse` always softly breathing at `drumsLevel: 0`, Space Ambient's tagline (*"Haunting slow-motion analog arps, cosmic brass swells and uncharted starlight."*) now accurately describes the default sound.

---

## Part 2 — Four New Stations (`chamber`, `desert`, `amapiano`, `binaural`)

Expand DipLoFi from **16 → 20 stations** (5 neat rows of 4, or keep the 4 semantic `STATION_GROUPS` balanced at 5 each — recommended grouping below).

### Summary Table

| `GenreId` | Name | Short | `postTitle` | BPM (min–max) | Default World / ToD / Weather | Group |
|---|---|---|---|---|---|---|
| `chamber` | Neo-Classical | `Chamber` | The Reading Room | `68` (`56–82`) | `studyWindow` / `twilight` / `rain` | Unhurried |
| `desert` | Desert Acoustic | `Desert` | Courtyard at Dusk | `86` (`72–100`) | `endlessRange` / `golden` / `clear` | Steady |
| `amapiano` | Amapiano Chill | `Amapiano` | Compound Veranda | `112` (`104–118`) | `poolside` / `twilight` / `clear` | Moving |
| `binaural` | Deep Focus | `Focus` | Deep Reading Protocol | `60` (`48–72`, beatless) | `deepField` / `midnight` / `starlight` | Unhurried |

*(Alternative `chamber` default world: `cloudSea` / `dawn` / `mist` if you want `studyWindow` kept exclusive to Lo-Fi Study; alternative `desert` default world: `tropicalCoast` / `golden` / `clear`.)*

---

### 2.1 `chamber` — Neo-Classical / Chamber Strings (`src/audio/stations/chamber.ts`)
- **Tagline:** `Bowed cello, viola swells and soft felt-piano arpeggios for long reading.`
- **Default mix:** `{ vocals: 0.0, melody: 0.62, chords: 0.78, bass: 0.56, drumsLevel: 0.0, chiptune: 0, rain: 0.14, ambienceMode: 'rain', vinyl: 0.08, warmth: 0.56, energy: 0.44, journey: 0.65, drumPattern: 'auto' }`
- **Form & Harmony (`src/audio/theory.ts`, `src/audio/arrangement.ts`):**
  - Use `intimate` (or calm `scene`) form, `keys: [2, 9, 0, 5, 7, 4]`, `barsPerChord: 2`.
  - Bank A: `[[0,'min'], [8,'maj'], [5,'min'], [7,'sus4']]` (`Dm → Bb → Gm → A7sus4`) plus minimalist variations (`i → bVI → bIII → bVII`, `i → iv → i → Vsus4`).
  - Bank B: `[[3,'maj7'], [8,'maj9'], [5,'min7'], [7,'sus4']]` (relative major lift for peaks/bridges).
- **Exact DSP recipe:**
  - **Bowed Cello & Viola Swells:** Dual oscillators (`sawtooth` `-5 cents` + `triangle` `+5 cents`), `1.6 s` attack (clamped to `dur * 0.42`), delayed `5.2 Hz` vibrato (`0 → 9 cents` over `min(1.6 s, dur * 0.45)`), LP sweep `420 → 1050 → 480 Hz` (`Q 0.8`), **body resonance peaking filter** at `210 Hz` (cello/bass) or `480 Hz` (viola/violin), `Q 1.4`, `+3.5 dB`. Stereo spread: bass `-0.35`, cello `-0.10`, viola `+0.35`, occasional high soaring viola grace note `+0.28`.
  - **Felt Piano 8th-Note Arpeggios:** `triangle` fundamental + `0.14` 2nd harmonic (`sine`), subtle felt hammer thump (brown noise LP `340 Hz`, `45 ms` exp decay), LP sweep `min(1600, f * 4.2) → max(240, f * 1.3)` over `1.4 s`, gentle 8th-note micro-timing (`+12 ms` on off-8ths) and panning `((pos % 4) - 1.5) * 0.22`.
  - Route through a **~2.8 s warm concert hall** send (`wet ≈ 0.52`).
- **Optional `STATION_MODES` toggle (`src/state.ts`):**
  - `heading: 'Ensemble'`, `key: 'stationStyle'`
  - `classic`: `Chamber Quartet` (`Cello, viola & felt piano`)
  - `alt`: `Solo Cello & Piano` (`Intimate duo, quieter highs`)
- **Suggested `dispatches.ts` lines:**
  - `"The reading room observes strict silence, except for the cello."`
  - `"Forty pages of footnotes. Two bows. One steady thought."`
  - `"No drums required. The margin notes keep their own tempo."`
  - `"Drafting by lamp light while the strings hold the line."`
  - `"Treaty text approved in principle. Strings reconvene at dusk."`
- **Passport stamp:** Title `THE READING ROOM`, subtitle/label `Neo-Classical`.

---

### 2.2 `desert` — Desert / Oud / Mediterranean (`src/audio/stations/desert.ts`)
- **Tagline:** `Double-course oud, canyon slapback and a soft frame drum at golden hour.`
- **Default mix:** `{ vocals: 0.0, melody: 0.68, chords: 0.72, bass: 0.6, drumsLevel: 0.52, chiptune: 0, rain: 0.08, ambienceMode: 'brown', vinyl: 0.06, warmth: 0.66, energy: 0.48, journey: 0.58, drumPattern: 'auto' }`
- **Form & Harmony (`src/audio/theory.ts`):**
  - Scale: **D Phrygian** (`[0, 1, 3, 5, 7, 8, 10]`, add Hijaz/Phrygian-dominant option in Bank B for select chapters).
  - Keys: `[2, 4, 7, 9, 0]`, `barsPerChord: 2`.
  - Bank A: `[[0,'min'], [1,'maj'], [0,'min'], [10,'maj']]` (`Dm → Eb → Dm → C`) and static pedal variations.
  - Bank B: `[[1,'maj7'], [3,'maj'], [1,'maj'], [0,'sus4']]`.
- **Exact DSP recipe:**
  - **Karplus-Strong Plucked String (cached by `sampleRate:midi:decay:bright`):** Buffer length `3.2 s`, `decayFactor: 0.9968`, plectrum LP excitation (`brightness: 0.58`). Pre-render/cache per MIDI note on demand inside the station module (evict/keep small LRU ≤ 36 buffers).
  - **Double-Course Oud Shimmer:** Play two buffer sources per pluck — primary centered/panned, second detuned **`+7 cents`** with **`+6 ms` micro-offset** at gain `0.55`.
  - **Oud Body & Space:** Body peaking filter `340 Hz` (`Q 1.6`, `+4.2 dB`), LP `3100 Hz`, warm hall send (`0.42`), plus a **short slapback canyon echo** (`0.24 s`, LP `2200 Hz`, `fb 0.36`, wet `0.34`).
  - **Bendir Frame Drum (scales with `drumsLevel`):**
    - `dum`: sine pitch drop `145 → 66 Hz` over `140 ms`, `340 ms` decay.
    - `tek`: pink noise BP `2100 Hz` (`Q 3.2`), `65 ms` crisp decay.
  - **Subtle Desert Breeze:** Quiet band-passed pink noise (`360 Hz`, `Q 0.7`, gain `0.04`).
- **Optional `STATION_MODES` toggle (`src/state.ts`):**
  - `heading: 'Lead voice'`, `key: 'stationStyle'`
  - `classic`: `Double-Course Oud` (`Warm acoustic pluck`)
  - `alt`: `Desert Guitar` (`Clean spring-echo twang`)
- **Suggested `dispatches.ts` lines:**
  - `"Courtyard gates closed. Mint tea poured. Inbox ignored."`
  - `"One frame drum, one oud, zero emergency taskers."`
  - `"Sunlight off terracotta. Cables filed before maghrib."`
  - `"Distant canyon echo confirms your memo arrived intact."`
  - `"The generator is off. Tonight belongs to the wind."`
- **Passport stamp:** Title `COURTYARD AT DUSK`, subtitle/label `Desert Acoustic`.

---

### 2.3 `amapiano` — Afrobeat / Amapiano Chill (`src/audio/stations/amapiano.ts`)
- **Tagline:** `Pitched log drums, tremolo Rhodes 9ths and a swung shaker for easy momentum.`
- **Default mix:** `{ vocals: 0.25, melody: 0.56, chords: 0.76, bass: 0.78, drumsLevel: 0.72, chiptune: 0, rain: 0.08, ambienceMode: 'surf', vinyl: 0.05, warmth: 0.72, energy: 0.62, journey: 0.55, drumPattern: 'auto' }`
- **Form & Harmony (`src/audio/theory.ts`):**
  - Scale: minor/Dorian, keys: `[5, 0, 3, 7, 10]`, `barsPerChord: 1–2`.
  - Bank A: `[[0,'min9'], [8,'maj9'], [5,'min9'], [7,'dom7b9']]` (`Fm9 → DbMaj9 → Bbm9 → C7alt`).
  - Bank B: `[[8,'maj9'], [10,'min9'], [5,'min9'], [7,'sus4']]`.
- **Exact DSP recipe:**
  - **Syncopated Log Drum (signature voice):** `sine` + `0.25` `triangle`, fast pitch envelope **`2.65× → 1.0×` over `68 ms`**, routed through a soft-clip `WaveShaperNode` (`tanh(x * 2.5) / tanh(2.5)`) and LP `420 Hz`. Play syncopated root/5th/octave hits on 16th slots `[0, 3, 6, 10, 13, 14]` (roots `F1/Db1/Bb1/C2` transposed by chapter key). Vary velocity/pattern per phrase using seeded PRNG.
  - **Warm Tremolo Rhodes 9ths:** 2:1 FM sine pair (modulator index decays `f * 1.15 → f * 0.08` over `350 ms`), gentle `18 ms` upward chord roll, routed through a stereo pan tremolo LFO (`3.6 Hz`, depth `±0.28`).
  - **Swung 16th Shaker:** White noise BP `6400 Hz` (`Q 1.8`), `45 ms` decay, **`+22 ms` swing** on odd 16ths, accented on off-beats (`pos % 4 === 2`).
  - **Feathered 4-on-the-Floor Kick:** Sine `118 → 48 Hz` over `90 ms`, `240 ms` decay (soft enough to sit under the log drum without mud).
- **Suggested `dispatches.ts` lines:**
  - `"Compound veranda, 112 BPM, steady breeze off the patio."`
  - `"That log drum has better diplomatic timing than the committee."`
  - `"No shouting required. Let the Rhodes settle the room."`
  - `"Status check: hydrated, unbothered, on beat three."`
  - `"Shaker at 16ths. Spreadsheets clearing at pace."`
- **Passport stamp:** Title `COMPOUND VERANDA`, subtitle/label `Amapiano Chill`.

---

### 2.4 `binaural` — Pure Functional / Binaural Focus (`src/audio/stations/binaural.ts`)
- **Tagline:** `Zero melody for dense reading. Soft modulated noise and gentle binaural tone — best with headphones.`
- **Default mix:** `{ vocals: 0.0, melody: 0.0, chords: 0.65, bass: 0.45, drumsLevel: 0.0, chiptune: 0, rain: 0.0, ambienceMode: 'brown', vinyl: 0.0, warmth: 0.6, energy: 0.5, journey: 0.15, drumPattern: 'none' }`
- **Strict design rule:** **Zero melody, zero rhythmic hooks, zero sudden section impacts.** Every transition uses smooth ramps (`>= 2 s`).
- **Exact DSP recipe:**
  - **Amplitude-Modulated Noise Bed:** Seamless stereo `brownNoise` (`LP 520 Hz`, gain `0.38`) + `pinkNoise` (`LP 1450 Hz`, gain `0.12`) feeding a `noiseBus` whose gain is modulated by a gentle sine LFO at **`14 Hz` (Beta mode)** or **`7 Hz` (Alpha mode)** at **`~15%` depth** (`0.13` gain into `noiseBus.gain`).
  - **Binaural Stereo Drone (`ChannelMergerNode(2)`):**
    - Beta (`classic`): Left `140 Hz` sine, Right `154 Hz` sine (`14 Hz` binaural beat) or keep the approved Audition Deck pair `140 / 147 Hz` (`7 Hz`) as the calm default — expose both via `STATION_MODES`!
    - Alpha (`alt` or default): Left `140 Hz` sine, Right `147 Hz` sine (`7 Hz` alpha/theta beat).
    - Add a very quiet `210 Hz` triangle 5th (`0.045`) through a warm LP at `620 Hz`.
  - **Slider responsiveness:**
    - `Chords` slider → controls binaural drone pad level.
    - `Bass` slider → controls brown noise rumble cutoff/level.
    - `Warmth` slider → sweeps noise LP cutoff gently darker/brighter.
    - `Energy` slider → scales AM modulation depth smoothly (`5%` at 0 → `22%` at 100%).
  - **Important UI note:** Clearly show *"Best with headphones for the binaural beat."* inside the Sound tab when `binaural` is selected.
- **Optional `STATION_MODES` toggle (`src/state.ts`):**
  - `heading: 'Focus band'`, `key: 'stationStyle'`
  - `classic`: `Alpha 7 Hz` (`Calm reading & policy review — 140 / 147 Hz`)
  - `alt`: `Beta 14 Hz` (`Deep work & alert focus — 140 / 154 Hz`)
- **Suggested `dispatches.ts` lines:**
  - `"No hooks. No melodies. Just the paragraph in front of you."`
  - `"Deep reading protocol active. Notifications remain theoretical."`
  - `"Headphones recommended. Interruptions declined."`
  - `"Fourteen hertz of quiet resolve."`
  - `"Nothing to hum along to. Everything to finish."`
- **Passport stamp:** Title `DEEP READING PROTOCOL`, subtitle/label `Functional Focus`.

---

## Part 3 — Architecture, Touchpoints & Bundle Diet

### 3.1 Exact `GenreId` Touchpoints (Verified via `rg`)
Every one of these 12 files references `GenreId` and must be updated for `chamber`, `desert`, `amapiano`, and `binaural`:
1. `src/state.ts` — `GenreId`, `GENRES`, `GENRE_ORDER`, `STATION_GROUPS`, `STATION_MODES`, `SpaceLayers` / `spaceLayers`.
2. `src/audio/styles.ts` — `STYLES` entries for all 4 stations (plus `ambient` pulse/motif tweaks).
3. `src/audio/theory.ts` — `PROGRESSION_POOLS` for `chamber`, `desert`, `amapiano`, `binaural` (and austere Bank B for `ambient`).
4. `src/audio/arrangement.ts` — verify `form` mappings work cleanly for all 4 (`intimate`/`scene` for `chamber`, custom or `song`/`tropical` for `desert`/`amapiano`, flat `drift` with low contrast for `binaural`).
5. `src/audio/engine.ts` — `STATION_MIX_DB` calibration entries (calibrated via `node scripts/audio-audit.cjs --calibrate`).
6. `src/audio/sequencer.ts` — hook up `spaceLayers` live updates + `shimmer` routing to `this.layerOut('melody')` + wire the 4 new stations' `combo` / `station` / `stepHook` callbacks.
7. `src/dispatches.ts` — `BY_GENRE` lines for all 4 stations (plus any `spaceLayers` or `binaural` contextual checks if desired).
8. `src/passport.ts` — station stamp metadata/counts (verify any `"visit all stations"` or total-count logic stays consistent and doesn't strip earned stamps from existing users).
9. `src/ui/passportView.ts` — render new station stamps cleanly.
10. `src/ui/passportChip.ts` — confirm stamp chip displays new station names properly.
11. `src/ui/markup.ts` — Sound tab markup for the contextual **Space Ambient layers** pill grid (and headphone hint for `binaural`).
12. `src/ui/components.ts` — wire click handlers, active state sync (`aria-pressed`), and `config.genre === 'ambient'` visibility.

### 3.2 Optional Taskings Pairing
Add 2–4 optional taskings in `src/state.ts` (`TASKINGS` / `TASKING_GROUPS`) if desired — e.g.:
- `treaty` — **Treaty Markup** (`chamber`, `50/10`, *"Long text, quiet strings, sharp margins."*)
- `dense` — **Dense Memo Read** (`binaural`, `50/10`, *"Zero melody. Pure comprehension."*)
- *(Keep `FEATURED_TASKINGS` at 4 so the welcome screen stays crisp.)*

### 3.3 Bundle Diet Recommendation (Strongly Recommended)
Right now `dist/assets/index-*.js` is **~677 kB raw / ~224 kB gzip**, partly because large bespoke station engines (`jazz.ts` 131 KB, `packout.ts` 85 KB) ship eagerly inside `index.js`.
- **Recommendation:** Do **not** bloat `index.js` further with `chamber.ts`, `desert.ts`, `amapiano.ts`, and `binaural.ts`. Put them behind a small lazy loader (`import('./stations/chamber')`, etc., mirroring how worlds lazy-load in `renderer.ts`). If clean, also lazy-load `jazz.ts` and `packout.ts` to drop initial JS dramatically for low-bandwidth posts.

### 3.4 Loudness Calibration (`scripts/audio-audit.cjs`)
- Run `node scripts/audio-audit.cjs --calibrate` (or `npm run audit:audio`) to generate accurate `STATION_MIX_DB` numbers for `ambient`, `chamber`, `desert`, `amapiano`, and `binaural`.
- Switching between any of the 20 stations should stay perceptually level (no sudden jump or drop).

---

## Part 4 — Verification Checklist Before Pushing
1. **`npm run build`** succeeds with 0 TypeScript or Vite errors; `dist/` has **0 external runtime URLs** and **0 analytics strings**.
2. **`npm run audit:check`** passes for all **20 stations** (no clipping, no silent stations, calibrated loudness).
3. **`npm run test:no-network`** passes.
4. **Space Ambient 5-layer lab checks:**
   - Each of the 5 pills toggles smoothly mid-playback with zero clicks or chapter restarts.
   - URL hash omits `sl` when all 5 layers are ON, encodes `sl` bitmask correctly when any subset is toggled, and decodes legacy links (no `sl`) with all 5 ON.
   - Resetting Mix restores all 5 layers to ON.
   - Switching away from Space Ambient and back (repeatedly) disconnects delay feedback loops and leaves Web Audio node count flat.
5. **Four new stations checks:**
   - Each plays deterministically from a 5-digit cable code (same code → same notes) and responds cleanly to sliders, `Warmth`, `Energy`, `Tempo`, Mute, Pause, and Audio-Only (`0% GPU`).
   - `binaural` contains **zero melody** and **zero clicks**, and switches cleanly between Alpha (`7 Hz`) and Beta (`14 Hz`).
   - `desert` caches Karplus-Strong buffers cleanly without unbounded memory growth.
6. **UI & Responsive checks:**
   - Stations panel (20 stations across 4 groups) and Sound tab (`Space Ambient layers` pills + `STATION_MODES` + `binaural` headphone hint) render cleanly at desktop (`1280×720`) and phone (`390×844`) with 0 console/page errors.
   - Diplomatic Passport displays existing user stamps intact plus the 4 new station stamps.
