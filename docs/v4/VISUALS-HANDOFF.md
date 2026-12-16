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

## 16 Dec 2026, Phase 2 (V4V-07 to V4V-11): Rain Corridor

**Done:**
- **Blade signs (V4V-07).** Vertical signs stand out from the front-row walls on both sides of the avenue, mid-height or low. Each has a dark housing, a glowing tube, two struts and a column of invented glyphs (3-4 strokes, sometimes a ring or a box). None on avenue crossings, bridge blocks, low blocks, empty lots or the embassy. Each side is found with one analytic block range per pixel, not a march.
- **Six-hue neon (V4V-08).** Cyan, amber, magenta, mint, crimson and ultraviolet. Warm hues sit on one side of the avenue and cool on the other, swapped per seed. Tubes have a white-hot core (`tubeGlow`). Glow swells gently with the bass (up to +22%). About one sign in ten flickers slowly with the highs. Blade roots spill coloured light onto the wall behind them.
- **Wet city (V4V-09).** Facades get rain streaks, a faint shimmer with the highs and rippled reflections of the opposite side's neon. The street sits higher, with ripples and faint mirrored head and tail light dashes. Steam rises warm (amber and magenta) near the ground and swells with the bass; cool indigo haze sits higher up.
- **Skyline and sky (V4V-10).** Far off, one or two stepped arcologies with spires, lit bands and slow red lamps. Storm cloud lit from below. Off in Low Power.
- **Traffic, lens and rain (V4V-11).** Cars draw short ribbon trails. The rain lens has a slight colour split at the edge of each drop and a catchlight. In Rain Corridor the canvas rain strokes run from cyan through lavender and magenta to amber across the screen, instead of plain white.
- **Shader diet.** `sky3d.ts` takes `#define SKY_LITE` to drop the aurora and cirrus, which Rain Corridor never shows. Low Power is now a compile-time `const bool`, so its branches fold away. The facade's height multiplier comes from the march instead of being worked out twice.

**Measured** (software renderer, 480x270, median ms per draw): Rain Corridor 24.5 after Phase 1, 33 now. The first draft was 41 ms (blades about 12.5, wet walls and spill about 3, the rest about 5). Rewriting the blades as one analytic pass per side brought it to 33. It is the price of the new signs. Low Power drops the skyline, cloud and wet-wall extras.
- Bundle `index-*.js`: 938.7 kB after Phase 1, 947.5 kB now (gzip 321.5 kB).

**Verified:**
- `npm run build` (tsc clean);
- gate.cjs on the built preview: 103/103 (19 programs, 38 shaders, 0 failures);
- shaders.cjs on dev: 18 programs, 0 errors (normal and Low Power);
- Zen screenshots, day and night, normal and Low Power;
- screens 48/48, encounters 27/27, audioonly, prelaunch 102/102 (after a dev server restart; the first try hit the known stale-module error), smoke 0 errors and 0 other-origin requests.

**Not confirmed by eye:** the lens colour split and the rain tint are subtle and did not show clearly in a still screenshot. Both run without errors.

**Not tested:** a real GPU or phone.

## 16 Dec 2026, Phase 3 (V4V-12 to V4V-16): interiors and postcards

**Done:**
- **Packout Day (V4V-12).**
  - The open MISC box fills with crumpled paper as a focus sprint runs (`u_poA.z`, which was uploaded but unused before). A newsprint-wrapped vase and a map tube peek over the rim. They fade as the flaps fold.
  - Cat eyes look out from the carrier grille now and then (green-gold, with a slow blink).
  - An acoustic guitar leans on the right wall in the sunbeam: sunburst spruce top, rosette, frets and pegs, with a wall shadow and a floor contact shadow.
  - The outer box stacks have narrow side faces toward the vanishing point. Box 2's long label is wider and more widely spaced, so it reads.
  - Dust motes warm slightly with the music's energy.
- **Visa Window (V4V-13).**
  - Applicants are drawn figures: round shoulders, a neck, a head, legs or a skirt, and one of five hair styles (short, long, bun, hat, none), with a scarf or a shirt collar. All of it is seeded per person. They sway a little while waiting, and the one at the window nods while being served.
  - A form and a plain navy passport (round emblem, no real seal) slide into the pass-through tray when someone steps up, and slide back out when they leave. Under reduced motion they jump instead of sliding.
  - Clicking the big mug lets off a puff of steam and shows a coffee toast. It is throttled to one every 0.9 s. The puff is skipped under reduced motion, but the toast still shows.
- **Residence (V4V-14).**
  - The four paintings are now different: a harbour, a portrait, a night arch with a moon, and hills.
  - Guests vary in height and hair, and pairs turn slightly toward each other.
  - The quartet moves with the music: the horn player leans on louder passages, the drummer's brush arm follows the highs, and the bassist plucks with the energy.
  - Six warm bokeh motes drift near the chandelier.
- **Tropical Coast and the Consulate Veranda (V4V-15, VD3).**
  - Tropical Coast:
    - a shallow turquoise-gold shoal and rolling surf lace;
    - two far sailboats with masthead lights;
    - a few birds every 83 s;
    - a warm rim light on the palm fronds on the sun side.
  - Consulate Veranda: with Bossa Nova playing, a terracotta stone balustrade fades in along the bottom, with two strings of café bulbs above and bay lights across the water. It fades out when the On Call beach mode is on, and comes back when it ends (eased over about 2 s, through `u_veranda`).
- **Embassy Window and Cascade Valley (V4V-16).**
  - Embassy Window:
    - a green-shade banker's lamp, a steaming mug and a potted plant on the sill;
    - the lamp's faint reflection in the beaded glass, with beads glinting near it;
    - street reflections anchored under the street lamps instead of a broad band.
  - Cascade Valley:
    - the aurora only after dark (`smoothstep(0.35, 0.9, night)`), and fainter;
    - a lakeside pavilion on stilts with a lantern, and the lantern's wavering column in the mirror lake;
    - slow drop rings on the lake;
    - a crane pair every 97 s;
    - a thin tea-house eave along the top-left with rafter tails and a hanging paper lantern.

**New copy (draft, for owner approval):** the six coffee toasts in `VISA_CUP_LINES` (`src/visuals/visaWindowDesk.ts`):
1. "A toast to the coffee: cleared for every post, no waiver required."
2. "To the pot in the consular section, which has never once asked for a supporting document."
3. "Cheers. The coffee is the only thing in this building approved on the first submission."
4. "Raise the mug: it has outlasted three section chiefs and a reorganization."
5. "To fresh coffee and short lines. One of them is in your hands."
6. "Toast noted for the record. The coffee remains unclassified and freely shared."

**Measured** (software renderer, 480x270, median ms per draw; the pre-v4 commit 421cd73 against now, both on dev servers, same run):
- Embassy Window 7.3 to 8.3;
- Tropical Coast 6.7 to 10.3 (the shoal, surf, boats and palm rim; the veranda only draws with Bossa);
- Cascade Valley 42.3 to 47.7 (this machine is faster today than in the Phase 1 run, so these do not compare with the 58.9 above);
- Visa Window 7.7 to 7.8;
- Residence 5.4 to 6.7;
- Packout Day 12.5 to 10.1.
- Bundle `index-*.js`: 947.5 kB after Phase 2, 970.1 kB now (gzip 329.3 kB). Phase 5's lazy world chunks are meant to take this back out of the first load.

**Verified:**
- `npm run build` (tsc clean);
- gate.cjs on the built preview: 103/103 (19 programs, 38 shaders, 0 failures);
- shaders.cjs on dev: 18 programs, 0 errors;
- Zen screenshots of each changed scene, including Tropical Coast with Bossa (veranda), with Tropical House and with On Call on;
- the full regression run on dev and the built previews:
  - poolside 24/24, neon 19/19, screens 48/48, prelaunch 102/102, passport-move 29/29;
  - inbox 28/28, encounters 27/27, quiet 21/21, audioonly 22/22, duck 20/20, step2 30/30;
  - analytics 27/27, extras and flows 454/454 with no errors or other-origin requests;
  - compat all passed, shaders 18 programs with 0 errors, smoke 0 errors and 0 other-origin requests.

**Not confirmed by eye:** the lake drop rings, the crane pair and the tropical birds are timed or slow. The mug's steam puff is quick. All run without errors, but none was caught in a still screenshot.

**Not tested:** a real GPU or phone.
