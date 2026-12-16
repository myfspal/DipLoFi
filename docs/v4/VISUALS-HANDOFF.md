# DipLoFi v4 Visuals: handoff and status

The work log for `docs/v4/VISUALS-SPEC.md` (V4V-01 to V4V-24), one dated entry per phase, newest last.

**Owner decisions:**
- **VD1:** Stutter keeps Inbox Desk, which gets a light / dark choice.
- **VD2:** Visa Line goes on the welcome screen.
- **VD3:** Consulate Veranda inside Tropical Coast for Bossa, off in beach (on-call) mode.
- **VD4:** trim the non-Latin font files only, and leave Fraunces `opsz` alone.
- **VD5:** all five phases.

**Test tools added for this work (docs/v4/test-scripts):**
- `gate.cjs URL`: every world, normal and Low Power, compiles, links and draws; Audio-Only draws nothing and fetches no script. It also checks for no console or page errors and no other-origin or failed requests.
- `zenshots.cjs URL world:tod:weather[:genre][:low] ...`: settled Zen-mode screenshots (the `h` key). With `EVAL='js'` (dev server: `window.__renderer`) it runs a line in the page first, for example to set off a sprint moment.
- `gpubench.cjs URL [worlds]`: the median time per world at 480x270 under the software renderer. Only good for comparing two builds on one machine.
- Timing draws inside the live app was tried and dropped: under the software renderer the governor shrinks the canvas, and draws report about 0.1 ms.

## 16 Dec 2026, Phase 1 (V4V-01 to V4V-06)

**Done:**
- **V4V-01 tonemapper** (`common.ts`):
  - `tonemap()` replaces `col/(col+0.88)`. It keeps the hue: below about 0.8 it is mostly a curve on luminance, so the RGB ratios stay; brighter than that it is per channel, so neon rolls off to white instead of clipping one channel.
  - Skies and postcards come out about 15-20% brighter and more saturated at the same input.
  - Poolside's `plLin()` (on-screen colour to linear) now inverts the new curve.
  - Checked in screenshots of 12 scenes: the HUD and the landing text stay readable.
- **V4V-02 the five bugs:**
  - Embassy Window: it is now sheltered (no overlay rain inside the room); rain is drawn only outside the glass; the mullions and sill are opaque and aspect-stable.
  - 8-Bit Woods: the overlay's rain and starlight are snapped to the scene's 164-row pixel grid (rectangles, and square fireflies that blink on and off).
  - Tropical Coast at midnight: stars, a smaller cool moon with seas and a terminator, silver glitter on the water, and harbour lights with wavering reflections.
  - Neon Grid City: the skyline is anchored (pointer parallax only); stars only after dark; the grid's derivatives are taken outside the branch (no seam); the night grid is cyan to magenta.
  - Residence: the floor reflections fan out in perspective; the dead terms are gone (the clock-tower `*0.0`, `mistK`, the sconce `shade`).
- **V4V-03 pairings:**
  - Space Ambient opens on Orbital Horizon (Dub keeps Deep Field).
  - VD1: a "Desk screen" row (Auto / Light / Dark) shows under Backdrop only while Inbox Desk is the world. It is saved as the optional `deskTheme` field in `diplofi:v2` (default `auto`, so old prefs load unchanged).
  - VD2: `FEATURED_TASKINGS` is now urgent, analysis, visaline and nightshift. Language Study made way so the four still cover four genres.
- **V4V-04 GPU and VRAM:**
  - Cascade Valley and Orbital Horizon:
    - their noise now comes from the lattice texture (`fbmr()`, the texture twin of `fbm()` with the same octaves, so the ridges keep their shape; plain `fbmt()` made them spiky);
    - Orbital caches `landH` and skips the day or night half where it is not needed;
    - both run at 30 FPS.
  - Inbox Desk drops to 1 FPS once the dissolve and sky easing have settled. Any settings change, resize or Audio-Only toggle wakes it.
  - Cloud Sea: the early return in `peak()`, and only one normal tap away from rock.
  - Endless Range: the hut probe uses 2 corners.
  - Resources:
    - the dissolve snapshot is shrunk to 1x1 when the fade ends;
    - `dispose()` frees programs, textures and buffers;
    - the overlay canvas drops to DPR 1 while the governor is throttling;
    - spaceDrift keeps a 3-program LRU and looks up KHR_parallel_shader_compile once;
    - pfEncounter uploads only the rows it changed.
- **V4V-05:**
  - **Minifier:** it squeezes spaces and joins lines (keeping line breaks around `#` lines and `${}` placeholders). The main bundle went from 992,293 to 938,680 bytes (-53.6 KB; gzip 320.4 to 318.3 KB).
  - **Shared code:**
    - `sdBox2` / `sdRBox2` / `sdSeg2` / `aaFill` / `rot2` moved to `common.ts`;
    - the marker hand moved to `glsl/sharedMarks.ts`, used by packout and spaceDrift;
    - `mulberry` / `smooth` / `hashI` moved to `src/visuals/math.ts`.
- **V4V-06 sprint moments** (`u_sprintGlow`: 32 s; in over 2 s, out over the last 10; under reduced motion a still frame at 12 s):
  - Embassy Window: the rain eases, the lamp warms and a tram passes below.
  - Tropical Coast: a lighthouse beam sweeps and birds cross.
  - Cascade Valley: a paper lantern drifts with its reflection.
  - Neon Grid City: a sun flare, and a band of light running down the grid (no tail lights, per the owner).
  - Orbital Horizon: a second flare slides along the limb.

**Not done:**
- Deferring the dissolve snapshot to the end of the frame (V4V-04.6). `beginTransition()` still draws the old world once more when a setting changes. Deferring it would mean holding the old config for one frame across `updateConfig()`. It costs one extra frame per settings change, so it was left alone.

**Measured** (software renderer, 480x270, median ms per draw; the pre-phase commit 421cd73 against this one):
- cascade 58.6 to 58.9;
- orbital 13.9 to 15.8;
- cloud sea 67.8 to 65.3;
- rain corridor 26.2 to 24.5;
- range 56.5 to 57.0;
- desk 4.4 to 5.3;
- poolside 21.3 to 26-28, because `plLin()` now has a `pow`.

Under the software renderer a texture fetch costs about the same as the hashed ALU noise, so the noise change shows no gain there. On a real GPU it replaces 4 hashes per octave with one fetch, but no real GPU was available to measure it.

The changes that do show:
- Inbox Desk drew 150 frames in 5 s before and 5 after;
- Cascade Valley and Orbital Horizon are capped at 30 FPS, half the frames on a 60 Hz screen.

**Verified:**
- `npm run build` (tsc clean);
- gate.cjs on the built preview: 103/103 (19 programs linked, 38 shaders, 0 failures, Audio-Only 0 draws and 0 script requests);
- Zen screenshots of 12 scenes before and after;
- sprint moments set off by hand on the five postcards;
- the desk theme in light and dark.

**Full regression run** (dev 5173, preview 5193):
- poolside 24/24, neon 19/19, screens, prelaunch 102/102, passport-move, inbox, encounters, quiet, audioonly, duck, step2, analytics, extras, flows 454/454 and compat all pass;
- shaders.cjs: 18 programs, 0 errors;
- smoke: 0 errors, 0 other-origin requests.

**Fixed along the way:**
- compat.cjs now also expects the new optional `deskTheme: 'auto'`.
- prelaunch failed once on a dev server left running across the `state.ts` edit (the known stale-module problem). After a restart it passes.

**Not tested:** a real GPU or phone.
