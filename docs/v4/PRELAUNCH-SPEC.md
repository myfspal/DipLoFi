# DipLoFi v4 Pre-Launch — Music Quality Handoff Spec

- **Base Commit:** `6b40db7` (`main`)
- **Goal:** Make DipLoFi's music genuinely **genre-aligned, natural-sounding, and pleasing to study/work to** before public launch—maximizing audible improvement on the 4 priority stations (**Tropical House**, **Café Jazz**, **PCS Packout**, **Bossa Nova**) and their shared instruments, without multi-month R&D bloat.
- **Scope:** **28 focused items** across 6 phases (trimmed from ~140 items in the raw research runbook; all verified against `6b40db7` with already-implemented features removed).

> **Hard Constraints for the Coding Agent**
> 1. **100% Procedural & Offline:** Zero shipped audio samples, zero runtime npm dependencies, zero external network requests (`default-src 'self'`), zero WASM or AudioWorklets in this pre-launch pass, and zero offline Python/dataset extraction pipelines.
> 2. **Clean-Slate Music, Preserved Config Schema:** Because DipLoFi is not public yet, existing cable codes and saved favorites **do not** need to keep playing the exact same notes (no engine versioning or legacy audio paths). **HOWEVER**, within a single build a cable code must remain deterministic, AND `#v=...` URL hashes, legacy cable-code formats (`DUBLIN-3592` / `26-DUBLIN-3592`), and `localStorage` `diplofi:v2` must still decode cleanly to `DipLoFiConfig` (`compat.cjs` and `prelaunch.cjs` must stay green).
> 3. **Focus-First Ceiling:** This is music for deep work and studying. Cap section loudness contrast (~3–4.5 dB max, never club-jarring), cap ride cymbal level, keep sidechain gentle (~3–5 dB), and avoid harsh 3–5 kHz resonances.
> 4. **Mobile & Low-Bandwidth Budget:** Keep per-station buffer caches `<= 15 MB` on mobile, render lazily in slices so startup never stalls, and do not ship large static JSON data tables.
> 5. **One Phase / Logical Group Per Commit:** After every change, run `npm run build` and `npm run audit:check`.

---

## Phase 0 — Fast Audit & Telemetry Guardrail

### `V4-01`: Surface section contrast & lightweight event summary in `audio-audit.cjs`
- **Files:** `scripts/audio-audit.cjs`, `src/audio/sequencer.ts`
- **Task:**
  1. In `scripts/audio-audit.cjs --check`, print (and optionally warn on) per-section RMS and `dynamicRange` (already computed in default `audit:audio` mode) so Tropical House's breakdown-to-drop lift and focus ceilings are visible on every run.
  2. Add an opt-in `--trace <station>` flag (fast symbolic scheduling with no audio rendering) that logs chord-quality distribution, lead-tone share, progression repeat interval, and swing/timing offsets for the 4 hero stations.
- **Done when:** `npm run audit:check` passes on all 16 stations and prints section `dynamicRange`; `--trace` finishes in seconds.

---

## Phase 1 — Shared Realistic Instruments (Lifts All 4 Priority Stations)

### `V4-02`: Procedural Acoustic Body & Small-Club Room IR Generator
- **Files:** New `src/audio/roomIR.ts` (or in `src/audio/effects.ts`)
- **Task:** Create a lightweight procedural `AudioBuffer` impulse-response builder (cached per `BaseAudioContext`) with two presets:
  1. **Acoustic Guitar Body IR (`140–180 ms`, stereo):** 25–35 exponentially decaying wooden modes (with warm Helmholtz air bloom near `95–110 Hz`, top plate resonance near `190–220 Hz`, and upper wood body modes `400–2400 Hz`) blended with a short, softly low-passed noise tail. Used by **PCS Packout** and **Bossa Nova** on the guitar bus.
  2. **Small Jazz Club Room IR (`240–320 ms`, stereo):** Smooth early reflections + diffuse low-passed decaying pink-noise tail (`LP ~3.8 kHz`, `HP ~160 Hz`). Replaces the 5 fixed delay taps in `src/audio/stations/jazz.ts:389-421`.
- **Done when:** Both IRs generate in `< 15 ms` with zero clicks/DC offset and sound natural in a `ConvolverNode`.

### `V4-03`: Piano Humanization, Round-Robin Variation & Playing Touch
- **Files:** `src/audio/grandPiano.ts`, `src/audio/stations/piano.ts`, `src/audio/stations/jazz.ts`
- **Task:**
  1. **Stop identical repeated strikes (`grandPiano.ts`):** Add per-strike subtle variation (cycle 2–3 seeded attack-noise/micro-detune/brightness variants or ±0.8 dB gain + ±1.5 cent pitch + randomized hammer-thud filter jitter) so repeated comping chords never sound like the same static sample twice.
  2. **Finer key grid:** Use a **1-semitone** lazy buffer grid on the core playable range (`C2–C6` in `grandPiano.ts`, and tighten Felt Piano in `stations/piano.ts:186` from a 3-semitone grid to a **1-semitone** lazy grid capped at `<= 15 MB` on mobile via LRU eviction).
  3. **Register-aware damping (`grandPiano.ts`):** Slower damper fade in the bass, no damping above `G6`, and soft velocity-scaled damper release noise.
  4. **Playing touch (`jazz.ts`, `stations/piano.ts`):** Voice the top note of chords `10–15%` louder than inner notes, roll chords slightly (`5–18 ms`), and lift/re-press the sustain pedal cleanly on chord changes so harmonies don't smear or chop abruptly.
- **Done when:** Repeated piano chords in Café Jazz, Bossa, Tropical, and Felt Piano sound organic with zero machine-gunning and stay under memory budget.

### `V4-04`: Dynamic Envelope-Driven Shared Winds
- **Files:** `src/audio/acoustic.ts:731-853`
- **Task:** Today, `playAcousticWind` (`tenor`, `alto`, `trumpet`, `clarinet`, `flute`, `panflute`) only sweeps its low-pass filter on the initial attack (`L818-L820`) and stays flat across the sustain, making sustained notes sound electronic.
  1. Replace the static sustain LP with a **continuous loudness-to-brightness control curve** (modeled on `jazz.ts`'s `playWindGroup` `cut[i]` curve): notes enter slightly darker, swell brighter toward the phrase/note peak, and darken smoothly on taper/release.
  2. Tie breath-noise gain dynamically to the note's amplitude contour (not just an initial puff) and add subtle irregular pitch micro-jitter (`±2–4 cents`) alongside the delayed vibrato.
  3. Add optional **legato glide** (`prevMidi` / short `35–65 ms` pitch slide) when consecutive melody notes are within 3–5 semitones.
- **Done when:** Flute, pan flute, tenor/alto sax, and muted trumpet sound breathy and expressive across Tropical House, Bossa Nova, Lo-Fi, and Downtempo.

---

## Phase 2 — Tropical House (Genre Alignment + Signature Pluck & Drop)

### `V4-05`: Triad-First Sunny Harmony & 8-Bar Forms
- **Files:** `src/audio/theory.ts:126-137`
- **Task:** Replace the 5 `maj9`/`min7`-heavy loops with **12–16 major/relative-minor progressions** built primarily on **plain triads** (`maj`, `min`, `add9`, `sus4`, with 7ths/9ths on `<= 25%` of chords), including 8-bar forms. Keep the bright major-pentatonic melody feel.
- **Done when:** Chord histogram is `>= 60%` triads/add9/sus and progressions feel unmistakably sunny/tropical rather than lo-fi jazz.

### `V4-06`: Tempo, Gentle Sidechain & Clean Low End
- **Files:** `src/state.ts:213-219`, `src/audio/styles.ts:390-391`, `src/audio/effects.ts`
- **Task:**
  1. Update Tropical tempo range to **`100–118 BPM`** (default **`110 BPM`**).
  2. Soften sidechain pumping from `duck: 0.72` (which currently ducks chords ~7.7 dB) to a gentle, non-fatiguing **`~3–4.5 dB`** breath on chords/pads and **`<= 1.5 dB`** on lead.
  3. High-pass non-bass layers near `100 Hz` and gently band-limit the dotted-eighth delay return (`~300 Hz – 4.5 kHz`) so echoes sit smoothly behind the lead.
- **Done when:** Low end is punchy and clean; pumping feels musical without fatiguing over 30 minutes.

### `V4-07`: Signature Tropical Synth Pluck Lead & Lead Roster Rebalance
- **Files:** `src/audio/instruments.ts`, `src/audio/styles.ts:400`
- **Task:**
  1. Add a new **`tropicalPluck`** lead voice in `instruments.ts`: 2-operator FM pluck (or warm detuned square/saw + fast-closing velocity-scaled low-pass filter, decaying modulation index, crisp mallet-like transient, zero harshness at 3–5 kHz — Kygo *"Firestone"* aesthetic).
  2. Make `tropicalPluck` the **default drop lead**, alongside improved modal **marimba** and **steelpan** (`acoustic.ts` velocity-scaled brightness).
  3. Demote `panflute` and `islandSax` (now improved by `V4-04`) to breakdowns and `<= 25%` of chapters so synthetic winds never dominate the station.
- **Done when:** Drops open with an unmistakable, warm tropical pluck + dotted-eighth echoes.

### `V4-08`: Hummable 1–2 Bar Riff Hook
- **Files:** `src/audio/arrangement.ts:340-415`, `src/audio/stations/tropical.ts`
- **Task:** Tighten `buildMotif` for Tropical House so each chapter locks onto **one 1- or 2-bar hook** (5–9 notes) that repeats literally across groove and drop bars, varying only the bar-4 turnaround—and lifting **+1 octave** when the drop hits.
- **Done when:** A listener can hum the chapter's hook within 30–60 seconds; hooks change between chapters.

### `V4-09`: Subtractive Breakdown → Build → Drop + Sub-Backed Bass
- **Files:** `src/audio/arrangement.ts`, `src/audio/styles.ts`, `src/audio/instruments.ts`
- **Task:**
  1. Strip kick and bass completely in Tropical breakdowns (chords/pads + soft snaps + sparse pluck/flute).
  2. In builds, sweep filter up and insert **1 beat of silence** right before the drop.
  3. On beat 1 of the drop, bring back kick, a clean **sine sub** layered gently under the pluck bass, and the full octave-up pluck hook. Target **`~3.0–4.5 dB`** breakdown-to-drop RMS contrast (up from today's flat `1.6 dB`).
- **Done when:** `audit:check` shows `dynamicRange` between `2.8` and `5.0 dB` on Tropical House and the drop feels earned yet study-friendly.

### `V4-10`: Groove Finger Snaps & Subtle Shaker Swing
- **Files:** `src/audio/stations/tropical.ts:27-34`, `src/audio/styles.ts`
- **Task:** Keep quiet finger snaps on beats 2 & 4 during grooves (not just `intro`/`breakdown`/`outro`) and add a touch of human swing (`~53–55%`) to the shaker layer.
- **Done when:** Groove feels relaxed and sun-warmed rather than rigid.

---

## Phase 3 — Café Jazz (Real Trio Feel, Brushes/Ride & Club Room)

### `V4-11`: Lead Line-Up Weighting (Trio-First)
- **Files:** `src/audio/stations/jazz.ts:1300` (`lineupFor`)
- **Task:** Weight chapter line-ups so **piano, vibraphone, and archtop guitar** lead **`~75%`** of chapters; horns lead **`<= 25%`** (favoring muted trumpet and warm breathy tenor on ballads).
- **Done when:** Struck/plucked acoustic instruments carry the station's core identity, with horns as a welcome change of color.

### `V4-12`: Tempo-Curved Swing & Per-Musician Pocket
- **Files:** `src/audio/stations/jazz.ts:101-103` (`swingFraction` & step timing)
- **Task:**
  1. Widen `swingFraction` from `0.625–0.667` to a tempo-dependent curve: wider (`~0.68–0.71`) at slow ballad tempos (`65–85 BPM`), tightening toward `~0.58–0.62` at brisk tempos (`130+ BPM`), holding the swung short note near `~95–110 ms`.
  2. Give the soloist a slightly straighter swing ratio than the drummer.
  3. Replace pure random micro-jitter with **fixed per-chorus player pocket offsets**: ride/hi-hat a few ms ahead, upright bass grounded/slightly late on beats 1 & 3, soloist relaxed behind the beat on slow downbeats, piano comping slightly loose.
- **Done when:** Trio locks into a genuine laid-back swing pocket rather than sounding quantized.

### `V4-13`: Ballad Brushes & Capped Ride Cymbal on Medium Solos
- **Files:** `src/audio/stations/jazz.ts:605, 660, 1821-1825` (`rideBuffer`, `brushSwish`, `brushesWanted`, `jazzChapterTempo`)
- **Task:**
  1. Keep ballad chapters at **`60–80 BPM`** and allow **brushes to play gently throughout** (head-in, solos, and head-out — not just `build`), with the hi-hat foot quieter than the brush taps.
  2. Shape `brushSwish` so the sweep direction turn lands on the **swung skip note** (timekeeping, not flat static hiss).
  3. Bring the existing `rideBuffer` into medium-tempo solo choruses (`spang-a-lang` pattern leaning gently on beats 2 & 4), **strictly volume-capped** (`-10` to `-14 dB` under the soloist, soft LP above ~7 kHz) so it swings without becoming sizzly or distracting.
- **Done when:** Ballads breathe with warm brush circles; medium swing choruses have real ride-cymbal timekeeping that stays comfortable for 30+ minutes.

### `V4-14`: Memorable Heads, Phrase Dynamics & Conversational Comping
- **Files:** `src/audio/stations/jazz.ts:1487` (`composeHead`, `improviseBar`, comping)
- **Task:**
  1. **Head identity (`composeHead`):** Build each head from a recognizable 2-bar motif over guide-tones, repeat A1 nearly verbatim in A2 with a new cadence, contrast the bridge, and enforce **`>= 25%` rests** so phrases breathe.
  2. **Phrase dynamics:** Swell velocity toward phrase peaks, ghost off-beat passing notes, and taper at phrase endings.
  3. **Conversational comping:** Thin piano/guitar comping when the soloist is dense, place comping answers in soloist rests, and keep comping voicings below the soloist's active register.
- **Done when:** Heads feel recognizable when they return at the end of a chapter and the band sounds like players listening to each other.

### `V4-15`: Small-Club Room IR & Expanded Chart Bank
- **Files:** `src/audio/stations/jazz.ts:389-421` (`room`), `src/audio/stations/jazzChart.ts:90-114`
- **Task:**
  1. Replace the 5 fixed delay taps in `room()` with the `V4-02` small-club room `ConvolverNode` IR.
  2. Expand `jazzChart.ts` from 5 A-sections / 4 bridges to **12+ A-sections and 8+ bridges** (plus minor blues / jazz waltz feel variants if clean to wire) with no-repeat bag selection so Café Jazz stays fresh across a multi-hour study session.
- **Done when:** Room sounds warm and cohesive instead of comb-filtered, and heads don't repeat back-to-back.

---

## Phase 4 — PCS Packout (Real Acoustic Guitar & Fingerstyle Flow)

### `V4-16`: 1-Semitone Lazy Grid & 3 Seeded Strike Variants
- **Files:** `src/audio/stations/packout.ts:133-309, 572` (`renderGuitar`, `stringBuffer`, `playString`)
- **Task:**
  1. Change `gBase` from a 2-semitone grid to a **1-semitone lazy grid** (rendering only pitches the active chapter reaches; cap cache at `<= 15 MB` on mobile).
  2. Render **3 seeded variants** per pitch (varying excitation noise seed, pluck position, decay ±8%, subtle detune) and never trigger the same variant twice in a row—eliminating the mechanical repeated-thumb sound.
- **Done when:** Repeated alternating bass notes never sound bit-identical and playback rate stays within ±3% of 1.0.

### `V4-17`: Dry Strings + Bus Wooden Body Convolver IR
- **Files:** `src/audio/stations/packout.ts:193-198` (`renderGuitar` & Packout bus setup)
- **Task:**
  1. Remove the fixed body EQ baked into each note buffer (`L193-L198`, which shifts the guitar's body resonance with pitch).
  2. Render strings dry (retaining string warmth, wound-string darker decay, and velocity-scaled pluck brightness — soft plucks noticeably darker than firm plucks).
  3. Route the guitar bus through the `V4-02` stereo **Acoustic Guitar Body IR** (`140–180 ms`), narrow excessive string panning to a natural close-miked stereo image, and add gentle bus compression.
- **Done when:** Acoustic guitar has a consistent warm ~100 Hz / ~200 Hz wooden body across every fret, sounding like one real instrument in an empty room.

### `V4-18`: Natural String Damping, Crossfaded Hammer-Ons & Picking Feel
- **Files:** `src/audio/stations/packout.ts:572-615, 1118` (`playString`, `packoutStep`)
- **Task:**
  1. Replace the abrupt **12 ms** re-pluck cut (`L580-L585`) with a **`45–110 ms` damped decay + closing low-pass filter** and a tiny soft finger-damp thump.
  2. Replace the `playbackRate`-jump hammer-on (`L602-L608`) with a smooth short crossfade into the destination pitch's buffer + soft fret tap; add occasional gentle pull-offs/slides.
  3. Humanize timing as **one player**: thumb steadier than fingers and slightly ahead on pinches, melody notes `4–5 dB` clearer than inner accompaniment strings, subtle phrase swells and gentle end-of-chapter ritardando.
- **Done when:** Guitar articulation sounds fingered rather than chopped or pitch-bent synthetically.

### `V4-19`: Melody Inside the Fingerpicking + More Patterns & Open Tunings
- **Files:** `src/audio/stations/packout.ts:342, 1050-1253`, `src/audio/theory.ts:343-361`
- **Task:**
  1. Weave the chapter's simple 8-bar melody into the **top 2–3 strings of the fingerpicking hand** (rather than running an unrelated `melodyOut` guitar voice on top), letting open strings ring gently across changes.
  2. Expand from 3 Travis patterns to **8–10 fingerpicking patterns** (including 6/8 lullaby and sparse arpeggio feel).
  3. Add **Drop D (`DADGBE`)** and **DADGAD** (+ Capo 0–4) alongside standard `EADGBE`, and expand Packout's chord bank with held bass pedal tones and 8-bar forms.
- **Done when:** Packout feels like real Nick Drake / Elizabeth Cotten / acoustic fingerstyle pieces rather than a 3-pattern loop player.

### `V4-20`: Acoustic Restraint (Solo Chapters & Fewer Synthetic Guests)
- **Files:** `src/audio/stations/packout.ts:720-820, 1118`
- **Task:**
  1. Make **`~35%`** of Packout chapters **solo guitar** (or guitar + very late, sparse bass/brushes).
  2. Keep cello strictly for warm, quiet sustained long notes; make the synthetic reed and glockenspiel rare/subtle (`<= 10%` of time).
  3. Keep the box-count breakdown & packing-tape sound rare and gentle (`<= 1` per chapter) so focus is never broken.
- **Done when:** Solo guitar holds up cleanly on its own and guest voices never cheapen the acoustic warmth.

---

## Phase 5 — Bossa Nova (Warm Nylon Guitar & Sung-Style Song Feel)

### `V4-21`: Realistic Nylon Guitar (Thumb vs. Fingers + Body IR) & Intimate Drum Mix
- **Files:** `src/audio/stations/bossa.ts:94-129, 221-248`, `src/audio/styles.ts:542-564`
- **Task:**
  1. Differentiate nylon guitar tone between the **thumb bass** (darker, warmer, round flesh attack) and the **finger-pinch chords** (slightly brighter, crisper nail/flesh pluck with gentle damping).
  2. Route Bossa's nylon guitar through the `V4-02` **Acoustic Guitar Body IR** (tuned slightly warmer for classical nylon resonance).
  3. Rebalance Tier 1 percussion: **guitar + soft cross-stick** at Tier 1 (bring shaker in gently from Tier 2 and keep surdo kick **`~6 dB` gentler** so it cushions rather than thumps).
- **Done when:** Solo Bossa guitar + cross-stick immediately evokes classic João Gilberto / Getz-Gilberto warmth.

### `V4-22`: Lead Weighting & Sung-Style Melodies
- **Files:** `src/audio/styles.ts:542-564`, `src/audio/arrangement.ts`
- **Task:**
  1. Prioritize **nylon guitar, vibraphone, and warm piano** as Bossa leads (~70%), with **flute and breathy tenor sax** (~30%, powered by `V4-04`'s dynamic winds).
  2. Shape Bossa lead phrasing toward **sung-style melodies**: longer sustained notes, `30–50%` eighth-note anticipations into chord changes, gentle chromatic neighbor notes, and unhurried rests.
- **Done when:** Melodies feel lyrical and conversational rather than arpeggiated synth lines.

### `V4-23`: Richer Bossa Harmony & Expanded Finger Patterns
- **Files:** `src/audio/theory.ts:219-236`, `src/audio/stations/bossa.ts:53-60`
- **Task:**
  1. Expand Bossa's 8 four-chord loops to **12–14 richer progressions** allowing 2-bar holds, 2-chords-per-bar descending `ii–V` chains, and an AABA / contrasting-bridge feel (modulating gently on the bridge before returning home).
  2. Expand `bossa.ts`'s existing 6 fingerpicking patterns (`4` regular + `2` sparse) to **10–12 tasteful two-bar variations** over the steady alternating thumb.
- **Done when:** Bossa Nova feels like real Brazilian songs evolving over time rather than a 4-bar elevator loop.

---

## Phase 6 — High-ROI Quick-Win Sweep on Remaining Stations (Verified Gaps Only)

Only apply these 4 verified, low-effort, high-impact fixes:

- **`V4-24` (Space Ambient):** Slow chord changes to **8–12 bars** (`>= 30 s` between moves) in `src/audio/theory.ts:185-201` and turn `pulseArp` & default `drumsLevel` **OFF by default** in `src/audio/styles.ts:492-517` / `src/state.ts:262-268` (user slider can still bring pulse in).
- **`V4-25` (Lo-Fi Study):** Add **per-lane swing** (hats `~57%`, kick `~53%`, snare `12–22 ms` late) in `src/audio/styles.ts:360-382` / `src/audio/sequencer.ts` and add 2-chord vamps / 2-bar holds in `src/audio/theory.ts:110-125`.
- **`V4-26` (Felt Piano):** Add **1–2 bars of ringing silence** (tails only) per 16 bars in `src/audio/arrangement.ts` and slower 2–4 bar chord holds with smooth voice-leading in `src/audio/theory.ts:202-218`.
- **`V4-27` (Liquid DnB & Melodic House):** Align Liquid DnB's `peak2` to a 16-bar boundary + add 5+ new progressions (`theory.ts`, `arrangement.ts`); in Melodic House (`src/audio/stations/indie.ts:265-273`), trigger `houseRoll()` in **1 build out of 3** instead of every build.

### `V4-28`: Do-Not-Duplicate Guardrail (Already Implemented in `6b40db7`)
Do **NOT** rebuild or overwrite these already-working features:
- **8-Bit Quest (`chiptune.ts`):** Already has 4-bit 16-step volume envelopes and band-limited Fourier `PeriodicWave` oscillators.
- **Future Garage (`garage.ts` / `state.ts`):** Already defaults `rain: 0.38` and `vinyl: 0.4` ON.
- **Stutter Electronic (`stutter.ts`):** Already has `playSupersaw()` with stereo detune, pitch scoop, and capped ducking.
- **Synthwave (`synthwave.ts` / `acoustic.ts`):** Already has stereo BBD chorus on `playNeonPad` and FM `playCrystalEp`.
- **Dub Techno (`dub.ts`):** Already has a continuous band-limited pink-noise hiss bed + dotted-eighth ping-pong echo.
- **Downtempo (`theory.ts`):** Already has noir minor line clichés and Phrygian `bII` progressions.
- **Zen Garden (`zen.ts` / `theory.ts`):** Already has hirajoshi voicings, bent attacks, koto pluck click, 17-string bass koto, and beating temple bells.

---

## Explicitly Deferred to Post-Launch (v4.1 / v5)
Keep these **out** of v4 pre-launch so DipLoFi ships on time and stays fast:
- Offline Python/librosa dataset pipelines (University of Iowa piano/winds, Groove MIDI, GuitarSet, Jazz Trio DB, Weimar Jazz DB, iReal corpus).
- Faust-to-WASM compilation or AudioWorklet physical waveguides.
- 60–150 jazz bebop lick grammar, 9 jazz form families, Packout full fretboard solver & 120 Giuliani studies, and Zen Garden off-grid breath scheduler.

---

## Verification & Launch Acceptance Gate

Before merging v4 to `main`, run all four automated checks:
```bash
npm run build
npm run audit:check
node docs/v3/handoff/test-scripts/night-desk/compat.cjs
node docs/v3/handoff/test-scripts/release/prelaunch.cjs
```
And verify **zero external network requests** in `dist/` and **owner listening sign-off** (5–10 min each at study volume):
- [ ] **Tropical House:** Hummable pluck hook with warm dotted-eighth echoes, clear breakdown → drop lift, sunny triad feel, no harsh 3–5 kHz sting.
- [ ] **Café Jazz:** Swings naturally, ballad brushes breathe, ride cymbal on medium solos is warm and never distracting, room sounds like a real club, piano/vibes/guitar lead cleanly.
- [ ] **PCS Packout:** Sounds like a real wooden acoustic guitar in an empty room (no identical machine-gun bass thumps, no abrupt 12 ms cuts, melody woven into the picking).
- [ ] **Bossa Nova:** Warm classical nylon guitar (distinct thumb vs. fingers) + gentle cross-stick + lyrical sung-style melodies.
- [ ] **30-minute study test:** Comfortable, varied, and non-fatiguing while actually working.
