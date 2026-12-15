# DipLoFi v4 — Audio Review & Bug-Fix Runbook

- **Reviewed Commits:** `45bb9f8` → `90ced44` (v4 Audio Phases 0–6 + gate fixes)
- **Base Commit:** `9a44000` (`main`)
- **Purpose:** Fix **9 concrete bugs** (`A1`–`A9`) and **6 medium polish/calibration items** (`M1`–`M6`) found during the hard-code audit of the v4 music rebuild before public launch.
- **Note on parallel work:** A separate agent may be implementing `docs/v4/VISUALS-SPEC.md` (`src/visuals/`, `scripts/glsl-minify.mjs`, `vite.config.ts`). Keep all changes in this runbook strictly inside `src/audio/` and `scripts/audio-audit.cjs` so the two tracks never conflict.

> **Hard Constraints for the Coding Agent**
> 1. **Audio-only scope:** Touch only `src/audio/**` and `scripts/audio-audit.cjs`. Do **not** edit `src/visuals/`, `src/ui/`, `src/styles/`, or `src/state.ts` (avoid merge conflicts with the visuals agent and preserve `#v=...` / `diplofi:v2` config compatibility).
> 2. **100% Procedural & Offline:** Zero shipped audio samples, zero runtime dependencies, zero external network requests, zero WASM/AudioWorklets.
> 3. **Respect `V4-28`:** Do not touch guarded stations (`chiptune.ts`, `garage.ts`, `stutter.ts`, `synthwave.ts`, `dub.ts`, `zen.ts`, `downtempo.ts`, `indie.ts`).
> 4. **Keep mobile buffer caches `<= 15 MB` per cache** with zero thrashing inside an active chapter.
> 5. **Verify every gate:** Run `npm run build` and `npm run audit:check` after changes (and `compat.cjs` / `prelaunch.cjs` if Playwright is available).

---

## Part 1 — Must-Fix Bugs (`A1`–`A9`)

### `A1`: Bossa Nova fingerpicking pattern modulo trap
- **Where:** `src/audio/stations/bossa.ts:158-161`
- **Bug:**
  ```ts
  const bank = quiet ? FINGERS_SPARSE : FINGERS;
  const busy = I > 0.82 && !quiet;
  const pick = (Math.floor(s.barInSection / 4) * 3 + s.chapterIndex + (s.chordVariant ?? s.variant)) % (busy ? bank.length : bank.length - (quiet ? 0 : 1));
  ```
  `FINGERS` now has 10 entries (`9` when `!busy`) and `FINGERS_SPARSE` has `3`. Because `gcd(3, 9) = 3`, non-busy regular sections only cycle through **3 of the 9** patterns within a chapter (`r, r+3, r+6 mod 9`), and because `3 % 3 === 0`, **`FINGERS_SPARSE` is completely frozen on 1 pattern** for the entire chapter.
- **Fix:** Replace `* 3` with a step coprime to `3`, `9`, and `10` (e.g., `* 1` or a small coprime helper / `step = len % 2 === 0 ? 1 : 2`), so every pattern in both `FINGERS` and `FINGERS_SPARSE` cycles cleanly across sections and chapters.
- **Verify:** Over a 16-bar `quiet` section and a 36-bar `groove` section, all 3 sparse patterns and all 9 non-busy regular patterns are reachable.

---

### `A2`: Packout `playString` hammer-on overwrites `src.stop(ht + 0.03)` + unguarded damping `stop()`
- **Where:** `src/audio/stations/packout.ts:738, 766, 785-786, 801`
- **Bug:**
  1. On a crossfaded hammer-on/pull-off, `L785` sets `src.stop(ht + 0.03)` to release the old strike right after the 10 ms crossfade, and `L786` pushes `s2` onto `srcs = [src, s2]`. Then `L801` executes `for (const x of srcs) x.stop(end);`, **overwriting `src.stop(ht + 0.03)` back to `end`** so the silent pre-hammer source keeps running for 2–3 s on every hammer-on/pull-off.
  2. When re-plucking a ringing string (`L738`), `for (const x of prev.srcs) x.stop(t + d * 2.2)` runs with no `try/catch` and without clamping to each source's scheduled stop time, which can extend an already-short stop time or throw if a source has ended.
- **Fix:**
  1. Track each source with its scheduled stop time (or keep `src` separate from `activeSrc` so `L801` only stops the active source `s2` at `end`, while `src` keeps `ht + 0.03`).
  2. In `L738`, clamp the damping stop to `Math.min(prev.end, t + d * 2.2)` (and `<= ht + 0.03` for a pre-hammer source) and wrap `x.stop(...)` in `try { ... } catch {}` (matching `grandPiano.ts:607-610`).
- **Verify:** Hammer-ons/pull-offs release `src` at `ht + 0.03` and re-plucking a hammer-on never throws or extends stopped sources.

---

### `A3`: Packout muting the Chords slider silences the Melody layer too
- **Where:** `src/audio/stations/packout.ts:1638` (interacting with `src/audio/sequencer.ts:636`)
- **Bug:**
  ```ts
  if (gtrTune > 0 && kept.length && I.chords > 0.02) {
  ```
  Because `sequencer.ts:636` sets `if (cfg.chords < 0.02) I.chords = 0`, pulling the **Chords** slider to `0%` while leaving **Melody** at `100%` completely silences the woven guitar melody (which routes to `gMelOut` → `mix.melody`) in solo chapters, breakdowns, grooves, and `guest === 'guitar'` chapters.
- **Fix:** Remove `&& I.chords > 0.02` from `packout.ts:1638` so the woven guitar melody follows `I.melody` independently of the Chords slider (accompaniment plucks already gate cleanly on `I.chords`).
- **Verify:** With Packout `chords = 0` and `melody = 1`, the fingerpicked top-string melody still plays cleanly through `mix.melody`.

---

### `A4`: Felt Piano `"Piano: Grand"` mode kills ringing silence on 2-bar breaths
- **Where:** `src/audio/sequencer.ts:567, 720, 729` and `src/audio/stations/piano.ts:798-804`
- **Bug:** With `barsPerChord: 2`, a 2-bar breath (`V4-26`) marks an even bar (`b.isChordStart === true`). In `beginBar`, `sequencer.ts:567` calls `pianoBar(this.ctx, time, six, this.barState)` **before** `scheduleStep` checks `if (style.breathe && b.breath) return;` (`L729`). When `"Piano: Grand"` is selected, `pianoBar` (`L802`) calls `grandPedalChange(ctx, g, time)`, lifting the sustain pedal and damping all ringing tails into dead silence instead of letting them ring. Additionally, `sequencer.ts:720` emits a phantom `onChord` UI update on silent breath bars in both Felt and Grand modes.
- **Fix:**
  1. Guard `pianoBar` pedal lifts on `!b.breath` (pass `breath` in `PianoBar` or skip `grandPedalChange` when `b.breath` is true; keep voice-switch handover safe).
  2. In `sequencer.ts:720`, skip `this.events.onChord?.(...)` when `style.breathe && b.breath`.
- **Verify:** In `"Piano: Grand"` mode on Felt Piano, 2-bar breath bars sustain the prior chord's tails cleanly without a premature pedal lift or phantom chord change.

---

### `A5`: Bossa Nova `ChordStep.half` half-wired in `sequencer.ts`
- **Where:** `src/audio/sequencer.ts:720, 743, 1171-1174, 1212-1217`
- **Bug:**
  1. **`vocals()` choir harmonic clash (`L1212-1217`):** `playPad` splits at `step === 8` when `b.chord.half` exists, but `playChoir` in `vocals()` does not. If a listener raises Bossa's Vocals slider (default `0`), `playChoir` holds the bar-start chord across the entire bar, clashing directly against the second half-bar chord (e.g., holding `Dm9` over `Db9` tritone sub or `Em7` over `Ebdim7`).
  2. **`peak2` harmony (`L1172`):** Always checks `b.chord.pcs` instead of the active half-bar chord (`step >= 8 && b.chord.half ? b.chord.half.pcs : b.chord.pcs`).
  3. **UI chord readout (`L720` vs `L743`):** `onChord(b.chord.half.label)` is only called inside `comboStep` (`L743`), so non-combo Bossa never updates the chord readout at `step === 8`.
- **Fix:**
  1. In `vocals()`, when `b.chord.half` is present, cap the `step === 0` choir duration to half a bar (`8 * six * 0.92`) and trigger the second half's chord at `step === 8` (matching `playPad`'s split logic).
  2. In `melody()` `peak2` harmony (`L1172`), resolve `const activeChord = step >= 8 && b.chord.half ? b.chord.half : b.chord;` and use `activeChord.pcs`.
  3. In `scheduleStep` (`L720`), also fire `if (step === 8 && b.chord.half) this.events.onChord?.(b.chord.half.label, time);` (avoiding duplicate emission in `comboStep`).
- **Verify:** Raising Bossa Vocals to `70%` produces clean half-bar chord transitions with zero tritone clash; chord label updates on step 8.

---

### `A6`: Shared winds (`playAcousticWind`) breath-noise floor hard-cuts at stop
- **Where:** `src/audio/acoustic.ts:920-921, 970-973`
- **Bug:**
  ```ts
  air[i] = Math.max(0.0001, peak * (1.9 * breathiness * Math.max(e, 0.05) + 2.1 * puff * Math.min(1, t / 0.004)));
  ```
  `Math.max(e, 0.05)` prevents breath noise from ever decaying below `5%` of peak during the release tail (`t > dur`), holding a constant breath floor until `stop = time + len + 0.02` abruptly hard-cuts it to `0`—producing an audible click/step cutoff on breathy winds (`flute`, `panflute`, `tenor`). `amp[N - 1]` also ends slightly non-zero (~1–2%).
- **Fix:** Apply the `0.05` subtle breath floor **only** while the note is sounding (`t <= dur`), letting `air[i]` decay smoothly with `e` during release (`t > dur`), and force a clean zero endpoint on the last few samples (`amp[N - 1] = 0; air[N - 1] = 0;`).
- **Verify:** Sustained and staccato `flute`, `panflute`, and `tenor` notes taper into complete silence with zero cutoff click.

---

### `A7`: Tropical House `bus.gap()` hard-steps `preMaster.gain` from `0.03` to `1`
- **Where:** `src/audio/effects.ts:389-397`
- **Bug:**
  ```ts
  g.setTargetAtTime(0.03, time, 0.014);
  g.setValueAtTime(1, back);
  ```
  Jumping `preMaster.gain` instantaneously in 1 sample from `~0.03` to `1.0` at `back` creates a hard click whenever any sustained pad, bass tail, or riser (`mix.fx` routes through `preMaster`) is still decaying at the drop downbeat.
- **Fix:** Anchor and ramp smoothly over `3–4 ms` ending cleanly at `back` (so the downbeat still hits at full `1.0` with zero lag and zero step click):
  ```ts
  const ramp = 0.004;
  const from = Math.max(time + 0.01, back - ramp);
  const atFrom = 0.03 + (1 - 0.03) * Math.exp(-(from - time) / 0.014);
  g.setValueAtTime(atFrom, from);
  g.linearRampToValueAtTime(1, back);
  ```
- **Verify:** Drop downbeats after `dropGap` hit cleanly with zero click even with sustained pads/risers active.

---

### `A8`: Café Jazz 12-bar blues heads skip `shapeHead()`
- **Where:** `src/audio/stations/jazz.ts:1537-1547, 1569`
- **Bug:** `if (isBlues(prog)) { ... return out; }` returns early without passing `out` through `shapeHead(out)`, so 12-bar blues chapters miss `V4-14`'s `>= 25%` rest enforcement, phrase peak swells, ending taper, and ghosted off-beat passing notes.
- **Fix:** Change `L1546` from `return out;` to `return shapeHead(out);`.
- **Verify:** Both AABA and 12-bar blues heads exhibit breathing rests and phrase velocity contours.

---

### `A9`: Mobile `15 MB` LRU cache thrashing in Packout & Felt Piano
- **Where:** `src/audio/stations/packout.ts:338-364` and `src/audio/stations/piano.ts:75-77, 195-209`
- **Bug:**
  1. **Packout (`packout.ts:338-364`):** `warmChapter` queues `first` + `bass` + `later` (both `high=false` and `high=true` voicings, `m-1`/`m-2` slide starts, and the entire `tuneLo-2..tuneHi` scale × 3 variants = `~90–120` buffers ≈ **`20–26 MB`** on mobile). Under the `15 MB` mobile cap (`budget.ts`), rendering `later` **evicts `first` (the chapter's main chord shapes)** before playback even uses them—causing repeated miss → re-render → evict thrashing. Also `want(ctx, keys)` never clears stale keys queued by the previous chapter.
  2. **Felt Piano (`piano.ts:75-77, 195`):** Unlike `grandPiano.ts` and `packout.ts`, `renderFeltSteps` did not shorten tails on mobile (`3.2–7.0 s` at `32 kHz` = up to `896 KB`/key). At `15 MB`, only `~18–25` felt keys fit in cache while a single chapter spans `25–30` semitones, causing mid-chapter eviction/thrash.
- **Fix:**
  1. **Packout:** Clear/replace the pending queue on chapter change; on mobile (`isMobile()`), either limit `warmChapter` to `first` + `bass` + only the *actual* melody pitches composed for the chapter (not every chromatic scale step × 3 variants), or cap mobile variants to `2` (instead of `3`) and stop enqueuing once projected chapter bytes approach `85%` of `cacheCapBytes`.
  2. **Felt Piano:** On mobile (`isMobile()`), cap `renderFeltSteps` buffer length gently (e.g., `2.4–4.2 s` or `24 kHz` via `renderRate`), so `36+` semitones fit comfortably inside the `15 MB` mobile cap with zero mid-chapter eviction.
- **Verify:** Simulate `isMobile() === true` (or inspect buffer byte totals for a full chapter) and confirm `cache.bytes <= 15 MB` with zero eviction of active chapter notes.

---

## Part 2 — Medium Polish & Calibration Items (`M1`–`M6`)

### `M1`: Re-check Bossa Nova surdo vs. percussion balance
- **Where:** `src/audio/styles.ts:603`, `src/audio/engine.ts:61`, `src/audio/stations/bossa.ts:220-265`
- **Concern:** `kickGain: 0.5` cut the surdo kick by `-6 dB` inside the drums bus, **but** `STATION_MIX_DB.bossa.drums` was simultaneously bumped **`+5.3 dB`** (`-4.1 → +1.2 dB`) to keep the solo drums layer at `-18 dBFS`. Net effect in the full mix: surdo is only `-0.7 dB` quieter than pre-v4, while cross-stick, brushes, shaker, and hi-hat foot jumped **`+5.3 dB`** louder.
- **Action:** Keep `bossa` percussion gentle and subordinate to the nylon guitar (per `V4-21` — drums clearly tucked under guitar at Tier 1, surdo genuinely soft, cross-stick never snappy/overpowering). Measure both Tier 1 drum-to-guitar ratio and `audit:check` solo target; if the solo target forces percussion too hot when kick is lowered, adjust per-hit levels in `bossa.ts` + `STATION_MIX_DB.bossa.drums` cleanly so the mix sounds warm and balanced while staying within the `±3 dB` audit band.

### `M2`: Remove `0.4 ms` L/R direct-impulse delay in `bodyIR` (mono comb-filter fix)
- **Where:** `src/audio/roomIR.ts:139`
- **Concern:** `out[ch === 0 ? 0 : Math.round(sr * 0.0004)] += 1;` delays the right channel's direct dry impulse by ~18 samples (`0.4 ms`). Summed to mono (phone speakers / mono output), this creates deep comb-filter notches at **`1.25 kHz` and `3.75 kHz`**.
- **Action:** Place the direct impulse at sample `0` on **both** channels (`out[0] += 1;`), keeping stereo width purely in the differing L/R wooden body mode balances, phases, and short wood-grain noise tail (`L123-137`). Re-verify Packout & Bossa levels with `npm run audit:check`.

### `M3`: Restore Packout's ~35% solo-guitar chapter feel after `90ced44`
- **Where:** `src/audio/stations/packout.ts:1244`
- **Concern:** Commit `90ced44` rightly kept Chapter 0 full-band (both for first impression and for `120 s` `audit:check`), but leaving `r.chance(0.32)` unchanged for `chapterIndex > 0` drops the actual solo share in a 10-minute (3-chapter) session to `~21%`.
- **Action:** Keep `chapterIndex === 0` full-band, and bump `chapterIndex > 0` solo probability to `~0.42` (or use a deterministic bag starting with full-band) so multi-chapter sessions hit the intended `~33–35%` solo-guitar ratio.

### `M4`: Clean up `grandPiano.ts` late `damperNoise` & `piano.ts` stale `m += 2` prewarm
- **Where:** `src/audio/grandPiano.ts:568-614`, `src/audio/stations/piano.ts:738, 748, 752`, `src/audio/stations/jazz.ts:2596-2605`
- **Action:**
  1. In `grandPiano.ts`, if `damp(at)` is called with `at < keyUp`, cancel/stop the originally scheduled `damperNoise` source `d` (or reschedule its tiny brush at `at`) so a damper thump doesn't fire late over silence.
  2. In `stations/piano.ts` (`grandReady` `L738` and `wantAll` `L748, L752`), step `m += 1` inside `C2–C6` (matching `grandPiano.ts`'s new 1-semitone grid) so odd keys are actually prewarmed in `"Piano: Grand"` mode.
  3. In `jazz.ts:2596-2605`, clear `b.pedalNotes` when transitioning out of a ballad chapter so stale `GrandNote` closures aren't retained.

### `M5`: Café Jazz ballad `brushSwish` sweep turn & Packout soft `tick()` ramp
- **Where:** `src/audio/stations/jazz.ts:691-692`, `src/audio/stations/packout.ts:712-713`
- **Action:**
  1. In `jazz.ts:691-692`, when `swirlBeats >= 4` (ballads), build a single 4-beat sweep turn (`[[at(0) - t0, at(2) - t0, at(4) - t0]]`) instead of hardcoding two 2-beat turns, so ballad pan & brightness circle once per bar as the comment describes.
  2. In `packout.ts:712-713`, replace `exponentialRampToValueAtTime(0.0001, t + sec)` in `tick()` with `setTargetAtTime(0, t, sec / 5)` so very soft damping thumps (`vel < 0.029`, where `level < 0.0001`) decay cleanly instead of ramping upward and cutting off.

### `M6`: `scripts/audio-audit.cjs --trace` CLI arg & onset accuracy (optional quick cleanup)
- **Where:** `scripts/audio-audit.cjs:37-39, 224-232, 292-301`
- **Action:** Don't consume a numeric duration argument (`300`) as the `--trace` station name (`node scripts/audio-audit.cjs --trace 300`), and deduplicate simultaneous multi-source starts within `1 ms` per layer/pitch so `playTropicalPluck` (5 sources/note) and `grandPiano` (thud + damperNoise) don't skew onset/swing stats.

---

## Verification Gate (Required Before Push)

Run and report exact output for all checks:
```bash
npm run build
npm run audit:check
node scripts/audio-audit.cjs --trace hero
```
If Playwright is available in the environment, also run:
```bash
node docs/v3/handoff/test-scripts/night-desk/compat.cjs
node docs/v3/handoff/test-scripts/release/prelaunch.cjs
```
Confirm:
- [ ] All 16 stations pass `npm run audit:check` with zero clipping and clean section `dynamicRange` (Tropical House lift `2.8–5.0 dB`).
- [ ] `git diff --name-only` touches **only** `src/audio/**` and `scripts/audio-audit.cjs`.
- [ ] Quick targeted verification confirms `A1`–`A9` fixes (Bossa sparse/regular pattern coverage, Packout Chords=0 Melody audio, Felt Grand 2-bar breath sustain, wind release silence, mobile cache `<= 15 MB` without evicting `first`).
