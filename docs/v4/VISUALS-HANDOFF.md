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

**New copy (draft, for owner approval; superseded by the revised seven in the owner review entry below):** the six coffee toasts in `VISA_CUP_LINES` (`src/visuals/visaWindowDesk.ts`):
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

## 16 Dec 2026, Phase 4 (V4V-17 to V4V-21): journeys

**Done:**
- **Endless Range (V4V-17).**
  - Cloud shadows drift over the ground. They come from one texture tap of the cloud pattern, cast down along the sun.
  - Sunlit ridges are a touch warmer, and the shade in the valleys a touch cooler (indigo).
  - The glow round the sun breathes gently with the music's intensity and bass.
  - The dunes have fine wind ripples, with whole waves per cell so they never seam.
  - Lit huts send up a thin wisp of chimney smoke that leans with the wind.
- **Night Train (V4V-18).**
  - The wires are about a third thinner, and the poles are further apart (layer frequency 2.4 to 1.8).
  - At night, the sleeper car's windows throw soft warm pools over the embankment and the brush. They are broken up by the leaves going by, light the passing poles, and breathe slightly with the bass.
  - The far villages' lamps are mirrored in the lake as wavering streaks.
  - The cabin's reading lamp shows faintly in the top corner of the glass.
  - The three remaining `noise()` calls now use `noiset()`.
- **8-Bit Woods (V4V-19).**
  - Hue-shifted 16-bit colour ramps: violet and teal in the shadows, gold and chartreuse on the sunlit crowns.
  - Three kinds of pixel cloud (heap, bank, tower).
  - Lantern pools on the path, and sky and lantern reflections in the brook.
  - The fireflies twinkle a little more with the highs.
  - Dark corner boughs in the foreground, snapped to the pixel grid.
  - The courier's hit test is worked out once and reused by the encounter layer.
- **Above the Weather (V4V-20).**
  - Each ray keeps its closest clearance over the cloud tops, and a soft, sun-tinted vapor feathers the deck's edge instead of a hard silhouette.
  - With a low sun, light entering the deck on the sun side scatters back out warm (one extra coarse tap, Beer-Powder; skipped in Low Power).
  - The four story chapters now come inside one long session: sea break at about 6-8 min, weather front at 17-19, mountain range at 27-29, far dawn at 37-39. They were at 17 min and 1.5, 2.5 and 3 h. Later cycles are unchanged.
  - The far-dawn chapter's fog tint is folded into the plain build (it is off while `u_csC.x` is 0), so it no longer needs its own two builds.
- **Deep Field and Orbital Horizon (V4V-21).**
  - Deep Field:
    - thin warm shock rims where the dust lanes meet the lit gas;
    - star colours on a three-stop blackbody ramp (sapphire, white, amber);
    - about one star in a hundred is a hypergiant with six diffraction spikes, faded before its cell edge;
    - a slow bass glow deep in the brightest gas.
  - Orbital Horizon:
    - an emerald and violet auroral oval round a pole just inside the upper-left limb, on the night side, with slow curtains;
    - clouds cast shadows away from the sun, longest near the terminator.

**Measured** (software renderer, 480x270, median ms per draw; the pre-v4 commit 421cd73 against now, same run):
- Orbital Horizon 10.4 to 11.8;
- Endless Range 39.8 to 43.7;
- Above the Weather 50.7 to 48.8;
- Night Train 7.7 to 8.6 (repeat runs vary by more than a millisecond);
- Deep Field 23.3 to 25.8;
- 8-Bit Woods 10.6 to 9.1.
- Bundle `index-*.js`: 970.1 kB after Phase 3, 975.5 kB now (gzip 331.3 kB).

**Verified:**
- `npm run build` (tsc clean);
- gate.cjs on the built preview: 103/103 (19 programs, 38 shaders, 0 failures);
- shaders.cjs on dev: 18 programs, 0 errors;
- all six Above the Weather chapter builds (sea, front and range, normal and Low Power) and the plain build compile and link;
- Zen screenshots: Endless Range at golden hour and midnight, Night Train at midnight, 8-Bit Woods at twilight and midnight, Above the Weather at dawn, Deep Field at midnight, Orbital Horizon at midnight and golden hour;
- the full regression run:
  - poolside 24/24, neon 19/19, screens 48/48, prelaunch 102/102, passport-move 29/29;
  - inbox 28/28, encounters 27/27, quiet 21/21, audioonly 22/22, duck 20/20, step2 30/30;
  - analytics 27/27, extras 178/178, flows 454/454;
  - compat all passed, shaders 18 programs with 0 errors, smoke 0 errors and 0 other-origin requests.

**Fixed while checking:** the first Night Train light pools had hard edges and a hard top. They are now Gaussian and fade out above the brush. The first aurora sat off screen; its pole moved inside the visible night side.

**Not confirmed by eye:** the chimney smoke, the dune ripples and the Above the Weather chapters (they start minutes in) did not show in the stills. The cloud shadows drift with `u_time`; the clock's 4-hour wrap already happens behind a dissolve, so they do not jump.

**Not tested:** a real GPU or phone.

## 16 Dec 2026, Phase 5 (V4V-22 to V4V-24): bundle, caching and fonts

**Done:**
- **Lazy scenes (V4V-22).**
  - Each world's shader text is its own chunk, loaded with `import()` the first time the world is wanted. The five postcards share one chunk.
  - `glsl/index.ts` now has `loadWorldShader(world)` and `worldShaderReady(world)`. `buildFragmentShader(world)` still builds the source, once the world's chunk is in.
  - The renderer asks for a chunk only when it is about to build a program (`needSource`). It never asks in Audio-Only.
  - The world picked keeps the old one on screen until its chunk and program are both in, through the existing `pendingWorld` / `startBuild` path. On first load the canvas simply waits a frame or two for the default scene.
  - A chunk that cannot be fetched (offline, never cached) falls back to the Canvas2D scene. Picking that world again tries the fetch again.
  - The heavy scene scripts load with their world:
    - the 8-Bit Woods walker and its encounters (`pfTraveller` and `pfEncounter`, 36 kB);
    - the Above the Weather chapters (`cloudSeaStory`, 4 kB);
    - space drift for Orbital Horizon and Deep Field (`spaceDrift` and its shader, 23 kB).
  - Calls made before a script is in are kept and applied when it arrives: the timer break, the encounter ticker, the Passport sightings and the armed pigeon.
  - The static imports that tied the shader files to the main bundle are moved into small modules:
    - `TRAIN_LAYERS` and `FOREST_LAYERS` to `glsl/layers.ts`;
    - Rain Corridor's Low Power switch to `glsl/rcFlags.ts`;
    - the Visa Window button and cup layout to `glsl/visaLayout.ts`.
  - `poGlyphMask` and `VW_MARK` were already shared through `glsl/sharedMarks.ts`.
  - The Visa Window desk script (9 kB) and the Rain Corridor state (10 kB) stay in the main bundle. Tests and `main.ts` reach into them at start-up, so moving them was not worth the risk.
- **Service worker (V4V-23).**
  - Install now precaches only the app shell: the page, its script and styles, the three Latin fonts, the icons and the default scene (the postcards chunk, plus two small shared chunks).
  - Every other scene's chunk is cached the first time it is used. `LATER` in `sw.js` lists them.
  - After a minute on the page, when the browser is idle, the page asks the worker to fetch the rest quietly, one at a time. It does not ask in Audio-Only, with Save-Data on, or on a 2G connection. Every scene then works offline from the next visit on.
- **Fonts (V4V-24, VD4).**
  - The three `@fontsource-variable` barrel imports are replaced by `src/styles/fonts.css`. It holds the package's own Latin `@font-face` rule for each font, with the same family names, weights and unicode ranges.
  - Fraunces keeps its `opsz` build.
  - No text in the app uses characters outside the Latin range (the only ones are two Greek letters in an audio code comment).
  - A landing-page screenshot with the scene hidden matches the old one pixel for pixel, except the featured-tasking card that VD2 changed.

**Sizes** (bytes; pre-v4 is commit 421cd73):

| | pre-v4 | after Phase 4 | now |
|---|---|---|---|
| `dist/assets/index-*.js` | 992,293 (gzip 320,425) | 975,530 (gzip 331,260) | **625,704 (gzip 204,846)** |
| fonts | 16 files, 451,148 | 16 files, 451,148 | **3 files, 155,964** |
| `index-*.css` | 52,198 | about 52,200 | 48,300 |
| installed by the worker on a first visit | 1,290,180 | | **921,149** |
| `dist/` (no maps) | 1,714,637 | | 1,404,903 |

- The main script is 37% smaller than before v4 and 36% smaller than after Phase 4. That meets the gate's 30% bar.
- The spec's 580 kB target is not met. About 352 kB of what is left is `src/audio/`, which this round could not touch (it was finished in the v4 audio work). Splitting the stations into their own chunks would be the next step, and it would need changes inside `src/audio/`.

**Verified:**
- `npm run build` (tsc clean);
- gate.cjs on the built preview: 103/103, with 19 programs and 38 shaders, normal and Low Power, 0 failures, and Audio-Only drawing nothing and fetching no world code;
- new `docs/v4/test-scripts/lazy.cjs` on the built preview, 32/32:
  - a fresh load fetches only the active scene's chunk;
  - each scene fetches its own chunk once and draws;
  - Audio-Only from the start fetches no scene code and draws nothing;
  - only the Latin fonts are requested;
  - the worker precaches the shell, and on request caches the other 15 chunks;
  - offline, both the last scene and a prefetched scene draw;
- shaders.cjs on dev, 18 programs and 0 errors, and all six cloud-chapter builds. shaders.cjs and gpubench.cjs now load the shader chunks first;
- Zen screenshots from the built preview:
  - Rain Corridor at midnight in the rain;
  - Neon Grid City at twilight;
  - Tropical Coast at golden hour with Tropical House;
  - the Consulate Veranda at twilight with Bossa;
  - Packout Day and Visa Window at golden hour;
  - Embassy Window at twilight in the rain;
  - 8-Bit Woods at twilight;
- `npm run audit:check` (src/audio is unchanged): passed. Every station is within tolerance and nothing is on the ceiling. The same section-range warnings as before (lofi, stutter, chiptune, packout above the 5 dB focus ceiling) don't fail the audit;
- the regression run on the Phase 5 build, all green:
  - poolside 24, neon 19, screens 48, prelaunch 102, passport-move 29;
  - inbox 28, encounters 27, quiet 21, audioonly 22, duck 20, step2 30, analytics 27;
  - extras 178, flows 454/454;
  - `compat.cjs` all passed;
  - shaders 18/0;
  - smoke: 0 console errors, 0 page errors, 0 other-origin or failed requests.

**Not tested:** a real GPU or phone, and a real slow network. The idle prefetch's one-minute timer was not waited out in a test; the test sends the worker the same message directly.

## 16 Dec 2026, owner review: coffee toasts, the burn-bag courier, main

**Coffee toasts approved as revised** (`VISA_CUP_LINES`, now seven lines):
1. "A toast to the coffee: cleared for every post, no waiver required."
2. "To the coffee pot in the consular section, which has never once asked for a supporting document."
3. "Cheers. The coffee is the only thing in this building approved on the first submission."
4. "Raise the mug: it outlasted three section chiefs and an ordered departure."
5. "To fresh coffee and short lines. We can only guarantee the coffee."
6. "Diplomatic Security loves the coffee mug: no leaks."
7. "Bring the coffee during the evacuation drill." (new)

The "Toast noted for the record" line is removed.

**Inbox Desk courier "burn bag" encounter: decided, not built.**
- The Diplomatic Courier peeks in from a screen corner with a speech bubble: "It looks like you're trying to get to inbox zero. Would you like help putting your computer in a burn bag?" It should look like no real desktop assistant.
- Not interactive: no buttons and no focus. It says the line, then slides away on its own.
- Other choices accepted:
  - a rare roll, at most once a session, only after a while on the Inbox Desk;
  - Esc dismisses it, and it never covers the timer;
  - a fade only under reduced motion;
  - a new encounter id and a Passport stamp;
  - never in Audio-Only or Quiet Hours.
- Next: screenshots of a sketch for the owner before it ships.

**Main:** `origin/main` had moved on with the v4 audio review (`c3044f8`, `4f469ef`, all under `src/audio/`, `scripts/audio-audit.cjs` and docs). It merged into this branch with no conflicts, was re-tested (below), and main was fast-forwarded to the result.

Checks on the merged tree (`ed18638`):
- build, with the main script at 627,752 bytes (the audio fixes added about 2 kB);
- `npm run audit:check` passed: all levels within tolerance, nothing on the ceiling. It warned that lofi, stutter, garage, chiptune and packout vary more than 5 dB between sections; these warnings don't fail the audit;
- gate 103/103;
- lazy 32/32;
- shaders 18/0;
- regression run all green: poolside 24, neon 19, screens 48, prelaunch 102, passport-move 29, inbox 28, encounters 27, quiet 21, audioonly 22, duck 20, step2 30, analytics 27, extras 178, flows 454, compat, smoke 0 errors.
- The first pass lost its preview servers partway. The suites that hit them (analytics, extras, flows, compat, shaders, smoke, gate, lazy) were re-run once the servers were back, and all passed.

Main moved again during those checks (`c39bd2c`, Felt Piano treble decay, four files under `src/audio/`). It merged with no conflicts. Re-checked on the result:
- build, with the main script at 628,245 bytes;
- prelaunch 102/102;
- compat all passed;
- shaders 18/0;
- smoke 0 errors;
- gate 103/103;
- lazy 32/32;
- `audio-audit.cjs --check` on Felt Piano: within tolerance, nothing on the ceiling, range 3 dB.

### 16 Dec 2026, burn-bag courier: sketch shown to the owner

- The sketch is a throwaway overlay on the running app; nothing in `src/` changed. The screenshots are in the session, not the repo.
- It reuses the quest intro's courier sprite, pixel font and dialogue box, plus a new striped burn bag. The bubble types the line out.
- The courier rises from the bottom edge. In Zen mode he stands left of the "Show controls" pill; when the bar is up, he stands on its top edge above More, clear of the Sprint timer.
- He holds up the bag, then waves and sinks away as the bubble fades.
- Frames shown: light desk, dark desk, controls showing, and a 390x844 phone.
- Waiting on the owner's go-ahead before building.

### 16 Dec 2026, burn-bag courier built (rare:inboxBurnBag)

Built as sketched, on the owner's go-ahead.

**How it plays:**
- It is the fourth very rare encounter: the roll at load (1 in 25) can arm it, and it plays at most once a visit. It comes 4 to 6 listening minutes into the Inbox Desk.
- The courier, with his quest-intro sprite and pixel font, peeks up from the bottom edge, rises, and types out "It looks like you're trying to get to inbox zero. Would you like help putting your computer in a burn bag?"
- He then holds up a striped burn bag for 6 seconds, waves and sinks away. About 14 seconds in all.
- Nothing to press. He takes no focus and lets the pointer through, and Esc sends him off. That Esc does nothing else (it does not also leave Zen). Once he is already going, Esc goes on down the ladder as before.
- Where he stands:
  - in Zen, left of the "Show controls" button;
  - with the controls up, on the top edge of the control bar at its right end, clear of the Sprint timer;
  - on a phone, the same, scaled down.
- He waits out Quiet hours, and leaves if they start. He never comes in Audio-Only, since the desk is off. Under reduced motion and Low Power the whole scene fades in still, waits about 9 seconds and fades out.
- If the reminder card or notice strip is due, it waits until he has gone.
- When the controls are up he sits in the desk layer, so the bottom shade over the scene dims him like the rest of the desk. That differs from the sketch, where he was drawn on top of everything.

**Passport:** a new rare stamp, "OFFER DECLINED / (BY SILENCE)" (red), note "The courier offered to put your computer in a burn bag." The book now has 18 stamp spaces. The copy is a draft the owner can change.

**Code:**
- `src/visuals/deskCourier.ts` is new. It is part of the lazy Inbox Desk chunk, one small canvas that exists only while he is on screen and redraws only when something changes.
- The courier's sprite and pixel font moved, unchanged, from `src/ui/questIntro.ts` into `src/ui/pixelCourier.ts`, which both use.
- Wiring: `encounters.ts` (`inboxBurnBag`), `passport.ts` (`burnbag`), `deskInbox.ts`, `deskInboxHost.ts`, `renderer.ts` and `main.ts` (Quiet hours, and Esc right after the small prompts).

**Tests:**
- New `docs/v4/test-scripts/burnbag.cjs`, 33/33 on dev. It checks:
  - not armed without the roll; armed and due at 4 to 6 minutes;
  - placement in Zen, with the bar up and on a phone; clear of the button and the timer;
  - no focus, clicks pass through, recorded with its stamp, gone by itself;
  - Esc, then a second Esc leaving Zen;
  - Quiet hours; Audio-Only; reduced motion and Low Power;
  - 0 errors and 0 other-origin requests.
- `encounters.cjs` (27/27) and `passport-move.cjs` (29/29) are updated for the fourth rare and the 18th stamp.

### 16 Dec 2026, owner test notes: station skipping, Lock switches, 8-Bit Woods, Synthwave CRT, blade signs

The owner's handwritten notes from testing, with their answers. Item 1 (the piano's high octave) and item 6 (pointer and camera movement on backdrops) are to be left as they are.

**Skipping stations quickly froze the page and distorted the picture:**
- Cause: every scene skipped past was compiled. Where the browser cannot compile shaders in the background (Firefox, Safari and headless swiftshader have no `KHR_parallel_shader_compile`), each compile stops the page. The frame-time governor also read those stalls as a slow GPU and dropped the resolution.
- Fix in `renderer.ts`:
  - A picked scene's chunk is fetched at once, but its program is compiled only once the pick has rested for 0.25 s (0.5 s while skipping fast). The old scene keeps moving until the new one is ready.
  - The governor takes no evidence while a scene is loading and for 1.5 s after a switch.
- Measured on the preview (swiftshader, 8 next-station clicks 150 ms apart):
  - before: long tasks of 592, 399, 577, 1177 and 1766 ms, with the resolution dropping;
  - after: one long task (the destination's own compile), with the resolution as it was before skipping.
  - Stepping slowly (1.5 s per station) still builds each scene, as it should.

**Lock parts switches ran into their border (desktop):**
- The buttons are 104 px wide in the drawer, and the 38 px switch was only scaled down visually, so it still took its full width.
- It is now a 30 × 18 px switch at its real size. It is 8 px inside the border at 1024, 1280, 1440 and 1920 px wide, on and off (`panels.css`).

**8-Bit Woods:**
- The dark overhanging boughs in the top corners are removed.
- The path, the brook and the courier are brighter and more saturated, and the courier's outline is firmer.
- The world sits higher, with the path about a third of the way up instead of in the bottom quarter. That is 0.07 of the screen more lift, less on short screens that were already lifted a lot, so the treetops stay in view. A darker near bank now fills the foot of the screen below the brook.

**Synthwave has CRT scanlines on by default:**
- `createDefaultConfig` turns CRT on for Synthwave.
- Picking the station while the backdrop follows the station turns it on; leaving for another station turns it off, as for the station's world.
- A link or a saved mix keeps its own setting.
- Surprise me picks it 85% of the time on Synthwave (it was 40%).

**Rain Corridor blade signs popped in close, letters and all:**
- Only the next ten blocks are searched for blades, so each new one appeared at once about nine blocks ahead, still about 70% through the fog.
- Each blade and its halo now fade in over its last few blocks of range (`rainCorridor.ts`).

**Tests (build 629,646 bytes main index, from 629,244):**
- All 17 suites pass:
  - poolside 24, neon 19, prelaunch 102, passport-move 29, inbox 28, encounters 27, quiet, audioonly, duck, step2 30, analytics 27;
  - extras 178, flows 454/454, compat all passed, shaders 18/0, smoke 0 errors.
- screens: 48/48. Its lift ceiling was raised from 0.24 to 0.27 to match the new cap; the courier's feet still clear the caption on every screen size.
- gate 103/103, lazy 32/32.
- burnbag: 33/33 on three runs. One earlier run had 1 failure, which was not captured and did not come back.
- The audio audit was not re-run (src/audio is unchanged).


### 16 Dec 2026, 8-Bit Woods: encounters on the brook, and the message in a bottle

The owner asked for water encounters now that more of the brook shows, and approved the seven ideas. For the rare one, the owner specified its own Passport stamp, a message in the same game text as the loading screen ("The scroll outlines the entire 3 FAM. You don't have time for this."), and the bottle going on down the brook afterwards.

**Six new encounters on the brook** (`pfEncounter.ts`, ids `woods:<kind>`, in the ordinary shuffled bag):
- `pouchOverboard`: a pouch floats down. The courier hooks it out with a pole, lifts it onto the bank, takes it and checks the seal.
- `mailBoat`: a small steam packet with a plain pennant steams past downstream and toots; the courier waves (new `waveA` and `waveB` frames).
- `duckConvoy` (not at night): a duck and four ducklings swim past in a line; the last duckling carries an envelope.
- `heron`: a heron wading in the brook strikes, comes up with an old cable, holds it, then lets it go to drift away.
- `paperLanterns` (night only): five lit paper lanterns float past, their light broken in the water.
- `steppingStones` (rain only): the brook spills over the road and the courier crosses by five stones (new `hop` frame).

**The rare one, `bottle`** (`rare:bottle`, 1 in 25 loads with the other rares):
- A bottle floats down and the courier fishes it out and reads the scroll.
- The message comes up in the 8-Bit Quest box: new `src/visuals/pfNote.ts`, with the opening's frame, colors, font, typing pace and brass marker.
  - It is centred across the screen in the sky, below the top bar.
  - It takes no pointer or focus, and is read out once to screen readers.
  - Esc closes it; the next Esc goes on down the ladder.
  - Leaving the woods or turning on Audio-Only takes it down. Under reduced motion it is shown whole, then fades.
- He puts the scroll back and sets the bottle on its way down the brook.
- Passport stamp `bottle`, "FORWARDED / DOWNSTREAM" (draft).
- The pixel font gains the digits 0 to 9 (it needed a 3).

**Draft copy for the owner** (the caption line each encounter sends once):
- Pouch overboard: "A pouch came down the brook. Fished out, seal intact. Contents: damp, but still classified."
- Mail packet: "The mail packet steamed past downstream. It does not stop for couriers; it barely stops for mail."
- Duck convoy: "A duck convoy passed in formation. The last duckling was carrying the diplomatic bag."
- Heron: "A heron fished out an old cable, read it, judged it unclassified, and let it go."
- Paper lanterns: "Paper lanterns floated past, each one a wish sent down from a post upstream."
- Stepping stones: "The brook was over the road. Crossed by stepping stone, boots nearly dry."
- Bottle stamp: "FORWARDED / DOWNSTREAM", note "A message in a bottle came down the brook."

**Also:**
- The encounters' own copy of the courier's colors and the brook's water now match the brighter shader colors from the earlier change today.
- Release notes: rare visits are "one of five"; there is a new line on the brook.
- Wiring: `encounters.ts` (six woods ids and the rare), `passport.ts`, `renderer.ts` (the box lives in the woods chunk; `pfEncId`), `main.ts` (Esc).

**Tests (16 Dec 2026):**
- New `docs/v4/test-scripts/brook.cjs`, 58/58 on dev. It checks:
  - each brook encounter plays, holds the courier, is recorded as `woods:<kind>` and finishes;
  - the lanterns are not offered by day, nor the stepping stones without rain; no bottle without the roll;
  - the bottle: no box until he reads; then the box, with the line in a live region, centred below the bar, taking no pointer or focus; recorded as `rare:bottle` with its stamp; the box goes by itself and the bottle floats on;
  - Esc closes the box and stays in Zen, and the next Esc leaves Zen; leaving the woods removes the box;
  - reduced motion (a still tableau, box and record still come); a 390×844 phone; 0 errors, 0 other-origin requests.
- Full regression on dev and a fresh preview, all green:
  - poolside 24, neon 19, screens 48, prelaunch 102, passport-move 29, inbox 28, encounters 27;
  - quiet, audioonly, duck, step2 30, analytics 27, extras 178, flows 454, compat all passed;
  - shaders 18 with 0 errors, smoke 0 errors and 0 other-origin requests;
  - gate 103/103, lazy 32/32, burnbag 33/33.
- The audio audit was not re-run: nothing under `src/audio` changed.
### 16 Dec 2026, pre-publish hotfix pass on main

A list of last fixes from the owner, made on `main` (from `411aec8`) in one commit.

**Blockers:**
1. **Poolside stars.** The night sky called `starCell` with a density of 0.3 to 0.55 cells a screen (it wants 26 to 86) and a fixed cell size, so the stars were almost nothing. Now 34 cells a screen height (58 under Starlight), sized from the canvas height; they show at night.
2. **Audio-Only and the Inbox Desk.** The desk host fetched and mounted the desk whenever the Inbox Desk was the scene, Audio-Only or not. It now knows Audio-Only (constructor and `setAudioOnly`), loads nothing while it is on, and loads the desk when Audio-Only goes off with the desk as the scene.
3. **Audio-Only turned on during a scene change.** If a picked scene was still loading when Audio-Only went on, turning it off dropped the pending scene and the canvas stayed on the old one for good. `setAudioOnly(false)` now picks the scene in the config back up: at once if there is nothing built to dissolve from, else after its build as usual.
4. **Felt Piano octave lift.** The second drop still lifted every other phrase of the melody an octave (into C5–G6) for every station. The piano's lead now has `noPeak2Lift`, and the lift (and the grand's key preparation for it) skips it.
5. **Piano tails into a breath.** The pedal came up 1.5 beats after the chord that ran into a breath bar (or two), so the last chord was damped and the breath was dead silence. Each bar now knows how many breath bars follow its chord (`breathAfter`), and the upright's and the grand's pedal stays down across them.

**Polish:**
6. The focus chime is silent at 0 % volume (it had a floor of 0.08).
7. The hammer-knock filters in both pianos' samples were tuned at 32 kHz; their coefficients now follow the render rate, so phones (24 kHz) sound the same, not darker.
8. PCS Packout's default rain is 0 (its default sky is clear). Share links carry the rain level, so old links are unchanged.
9. README: "`?` the guide and help" (it listed `?` twice), and the tasking list says *CODEL Inbound*.
10. The manifest's name says "Near-Zero-Bandwidth" and its theme colour is `#090d14`, as in `index.html`.
11. The desk courier reads the control bar's position at most every quarter second (and afresh on a resize), not every frame. The desk has no destroy, as it lives for the page, so instead a second focus sprint ending inside the first one's quiet clears the first one's timers: one ending, not two.

**Optional:**
- 14, done: starting a sprint (a click or `T`) unlocks the audio context and puts it back to sleep at once, so the chime at the end can sound even if the music never played.
- 12 (a Poolside sprint payoff) and 13 (iOS "interrupted" auto-resume) were not done. 13 changes play state behind the player's back and cannot be tested here; both are left for a later pass.

**Note:** the owner's test notes earlier today said to ignore the piano's high octave. This list asked for it again, so it is fixed (item 4).

**Tests (16 Dec 2026), on this commit:**
- `npm run build`: 0 errors. `dist/` has no other-origin URL (only the SVG namespace) and no analytics strings.
- Audio audit (`npm run audit:check`, the CI seeds): all levels within tolerance, nothing on the ceiling.
- `lazy.cjs` 39/39, with five new checks:
  - Inbox Desk picked in Audio-Only fetches nothing, mounts nothing and draws nothing;
  - Audio-Only off: the desk is fetched and mounted;
  - Audio-Only on while a picked scene is loading, then off: the picked scene is the one drawn.
  - Against a build without the renderer fix, the desk and mid-load checks fail as they should.
- `gate.cjs` 103/103 (every scene draws with 0 errors), burnbag 33/33.
- Full regression, all green: poolside 24, neon 19, screens 48, prelaunch 102, passport-move 29, inbox 28, encounters 27, quiet, audioonly, duck, step2 30, analytics 27, extras 178, flows 454, compat all passed, shaders 18 with 0 errors, smoke 0 errors and 0 other-origin requests.
- Poolside at midnight, clear and Starlight: stars now show (screenshots compared before and after).
- Not tested here: the octave and pedal changes by ear (the audit checks levels, not notes), and the sprint unlock on a real phone.

### 16 Dec 2026, owner decisions: brook copy, stamps, beacons on the kick; main moved

`main` was moved up to the branch (`c0333c7`, a fast-forward) on the owner's word, with the 8-Bit Woods test-note fixes and the brook encounters. Build and deploy passed.

**Owner decisions:**
- Duck convoy line: "The duck convoy really messed up brook traffic, during rush hour too!"
- Heron line: "A heron fished out the cable, yet another daily activity report, and released it back into the wild." (the owner's words, with "A" and "and" added).
- The other four brook lines stand as drafted.
- Bottle stamp: "DOWNSTREAM" (one line, red), note unchanged.
- Burn-bag stamp: "CONTINGENCY / PLANNING" (red), note unchanged.
- The airship's caption and LED notices are fine as they are.
- Poolside sprint payoff: into the backlog (see Backlog near the top of `docs/v3/HANDOFF.md`).
- Neon Grid City's rooftop beacons pulse with the kick: yes, built.

**Beacons on the kick:**
- The analyser's low end is smoothed and mostly bass line, so it hardly shows the kick. Instead the sequencer notes each kick it schedules (time and velocity, at most 64 waiting), including the stations that play their own kit through the sidechain hook (UK Garage, the Noir station). The engine's metrics gain an optional `kick`: an envelope from the latest kick as it is heard (output latency allowed for), falling by e^-7t.
- In Neon Grid City (`u_neonS.w`, unused before) the beacons flash on each kick, from a floor of 0.18 to full, each spire a little differently. With no kick for 2.5 s (paused, an intro or breakdown without drums) or under reduced motion they keep their own slow blink.
- A soft rise and fall on small red lights, a few times a second at most: no hard strobe.

**Markdown:** release notes (the brook lines, the beacons, and the hotfixes in plain words), the Backlog section and the iOS auto-resume open question in this handoff.

**Tests (16–17 Dec 2026):**
- `neon.cjs` now 22 checks, three new:
  - on Synthwave past its drumless intro, the beacon envelope is live, rises and falls, with 3 to 16 kicks in 4 seconds (6 seen at 104 bpm);
  - reduced motion keeps the slow blink;
  - paused, back to the slow blink.
- Full regression on dev and a fresh preview, all green:
  - poolside 24, neon 22, screens 48, prelaunch 102, passport-move 29, inbox 28, encounters 27;
  - quiet, audioonly, duck, step2 30, analytics 27, extras 178, flows 454, compat all passed;
  - shaders 18 with 0 errors, smoke 0 errors and 0 other-origin requests;
  - gate 103/103, lazy 39/39, burnbag 33/33, brook 58/58.
- The audio audit was not re-run: the sequencer only records kick times, nothing it plays changed. CI runs the audit on push.
- Not checked: the beacons watched live on a real screen (headless frames are a few a second).

### 17 Dec 2026, Rain Corridor: blade signs there from the far end of the street

The owner reported that neon signs still appear suddenly and close to the camera, when they should have been there from the start.

**Cause:**
- The blade signs, which jut out from the front-row walls, were only searched for over the next ten blocks, and faded in over blocks 5 to 8.
- Down this canyon that is mid-screen, while the towers behind are drawn out to about 44 blocks.
- The glow a blade throws onto its own wall is drawn at any distance. So far off there was sign light on a wall with no sign, and the sign itself came in only a few blocks away.
- The fade added in the test-note fix only softened that pop; it did not move it.

**Fix (`src/visuals/glsl/rainCorridor.ts`, `rcBladeSide`):**
- Blades are searched over the next 40 blocks, about as far as the towers are drawn, and fade in over blocks 31 to 38.5, where the fog already hides most of them.
- Only blocks whose slab this ray crosses are visited, as before.
- Low Power has no blades, unchanged.

**Cost:** the Rain Corridor shader's draw (`gpubench.cjs`, 480×270, software renderer, four alternating runs each) went from a median of about 22 ms to about 25 ms, roughly 12%. The resolution governor absorbs it on slower machines.

**Tests (17 Dec 2026):**
- shaders 18 with 0 errors; smoke on a production build 0 errors and 0 other-origin requests; gate 103/103; screens 48/48.
- Looked at: before and after stills at midnight in rain and at dusk; eight frames 2.5 s apart along one flight, where each blade is visible far down the street and grows as the flight approaches.
- Not checked: a real GPU.

### 17 Dec 2026, Neon Grid City: beacons on phones

The owner did not see the beacons pulse on a phone.

**Cause:** a phone held upright has none at all.
- The skyline is the same on every load. A beacon sits on a spire, and a spire went only on a tower that passed a random roll (1 in 5) and was still tall after the centre dip.
- Upright, a phone sees only towers 9 to 16, the middle of the skyline, all lowered by the dip. None of the three that are tall before the dip (12, 13 and 16) passed the roll.
- Desktop has spires on towers 5 and 7, as before.

**Fix (`src/visuals/glsl/postcards.ts`, `ngBuildings`):**
- On a narrow screen (`aw < 0.6`: a phone or tablet held upright), every tower that is tall before the dip gets a spire. That is two in view on a 390×844 phone (the third is at the edge) and three on an 820×1180 tablet.
- Wider screens keep the old rule, so the desktop and landscape skylines are unchanged.
- The beacons flash with the kick as before.

**Tests (17 Dec 2026):**
- neon 22/22, screens 48/48, shaders 18 with 0 errors, build OK.
- Looked at: phone before (no spires) and after, a portrait tablet, and desktop (unchanged).
- Not checked: a real phone.

**Note:** the service worker keeps the last build until a page load finds the new one, so a phone may need the app closed and opened again, sometimes twice, to show a new version.

**Branches:** the owner asked to delete the old branches. `claude/dreamy-franklin-6cx3v2`, `claude/eloquent-ride-xaq9hv` and `v4-prelaunch-music` are all fully contained in `main` (0 commits ahead). Deleting them was refused through this session's GitHub access, as was closing myfspal-site issue #199; both are waiting on the owner's go-ahead in the app.

**Later the same day:** the owner approved it, and myfspal-site issue #199 is closed, with a comment. Deleting the three branches is still refused, now by GitHub itself (HTTP 403 on the push), so the owner deletes them on GitHub (the repository's Branches page).

- **17 Dec 2026, owner approvals (copy).** The owner approved the Inbox Desk copy, the 8-Bit road lines, the brook lines, the pigeon post lines and the coffee toasts as they stand. One change: the pigeon line "HOME OFFICE: PLEASE ADVISE ETA" is now "POST: DEFER ROUTINE TRAVEL" (`src/visuals/pfEncounter.ts`). tsc passes; no test refers to the old line.

- **17 Dec 2026, welcome screen: Inbox Zero and 8-Bit Quest.** The owner asked for the welcome screen to also feature Inbox Zero and the 8-Bit Quest. It now shows six taskings: Urgent Cable, Deep Analysis, Inbox Zero Push, a new **Side-Quest Sprint** (8-Bit Quest in 8-Bit Woods, 25/5), Visa Line Patience and Ops Center Night Shift. Side-Quest Sprint is a new tasking (id `quest`, also listed under "Against the clock"). Its label and blurb ("Small tasks, one at a time. Each one is a quest.") are drafts for the owner. Nothing existing was renamed; old `lastTasking` values still work. On a phone the six cards scroll by about 60 px. flows.cjs now expects six cards. Full regression green (17 suites, flows 454, compat, shaders 0 errors, smoke clean).
- **17 Dec 2026, phone beacons still missing on www.** The owner still saw no beacons on www.myfspal.com/diplofi on a phone. A phone-size shot of the live page shows none, but the same shot of the current build shows them: www still serves the copy from DipLoFi `d334064` (myfspal-site `apps/diplofi/source.json`). The daily sync opened myfspal-site issues #202 and #203 with the refresh branch `diplofi-sync-0100576`; nothing reaches www until that is merged there.
- **17 Dec 2026, www refresh opened.** At the owner's word main moved to `c23c9fb` and myfspal-site PR #204 (`claude/diplofi-refresh-2026-12-17`, made with `scripts/update-diplofi.mjs`, analytics check `static: ok`) refreshes /diplofi to it; the owner checks the preview and merges. The two blocked requests to www.google-analytics.com seen on the live page are the loader's diagnostic requests, blocked on purpose (myfspal-site `src/_headers`); page views go through /mfpgt/.
- **17 Dec 2026, www refreshed.** At the owner's word myfspal-site PR #204 is merged (`e974bad`); www.myfspal.com/diplofi serves the build from DipLoFi `c23c9fb`. Issues #202 and #203 are closed as replaced.
- **17 Dec 2026, welcome screen back to four.** The owner missed seeing the scene behind the welcome screen on a phone with six cards, and asked to take out Visa Line Patience and Deep Analysis. The four featured taskings are now Urgent Cable, Inbox Zero Push, Side-Quest Sprint and Ops Center Night Shift; both removed taskings stay under More taskings. On a 412×800 phone the welcome screen fits without scrolling again. flows.cjs expects four again: 454/454.
- **17 Dec 2026, www refreshed again.** At the owner's word main moved to `1880377` and myfspal-site PR #205 is merged (`94756cb`); www serves the four-card welcome screen. The owner asked to change the "No accounts, ads or trackers" footnote: the site copy already shows "No accounts or ads · Cookie settings · Privacy" (`applySiteFootnote` in src/analytics.ts), checked on the preview and on www, so nothing was changed; the standalone build, which has no analytics, keeps its line. The r/foreignservice announcement draft was given to the owner in chat.
- **17 Dec 2026, five-digit cable codes.** Owner: the number at the end of a cable code is five digits, not four. New codes are now YY-POST-NNNNN (`generateDiplomaticSeed`, 10000–99999), and the examples in the guide, the code-entry errors, README and PRODUCT.md read 26-DUBLIN-35921. Any text is still a valid code, so 26-DUBLIN-3592 and DUBLIN-3592 play the same mix as before (the tests keep using them as the compatibility cases). The longest post gives 19 characters, under the 24-character limit.
- **17 Dec 2026, five-digit codes live.** Full regression green (17 suites: flows 454, compat, extras 178, prelaunch 102, shaders 0 errors, smoke clean). At the owner's word ("Merge when ready and successful") main moved to `d4e29df` and myfspal-site PR #206 is merged (`337e044`); www serves it.
- **18 Dec 2026, owner: bigger beacons, draft copy approved, Poolside sprint payoff.**
  - Neon Grid City beacons (`ngBuildings`, postcards.ts): taller spire, a larger lamp with a hot centre, and a wider halo, all scaled up further on narrow screens (`bk` 1.7 on a phone, 1.25 at 16:9) and never smaller than a few pixels. On the beat the lamp now rests at 0.42 instead of 0.18, so it is never nearly dark. The halo fades out before the edge of its tower's column, so it never shows as a box. Commit `Neon Grid City: beacons bigger…` (neon 22/22, shaders 0 errors).
  - The owner approved the Side-Quest Sprint label and blurb as drafted.
  - Poolside sprint payoff (`u_poolS.w` = seconds since the sprint completed, 0 when none, 32 s long; held at 12 under reduced motion): the pool lights swell softly, the light threads on the pool floor brighten, and two ripple rings spread from the middle of the pool over about 11 s. Under reduced motion there is no ring, only the steady glow (checked: `poolSprintSec()` gives 12 under reduce, the running seconds otherwise, 0 after 32 s). Wired in main.ts on the same sprint count as the postcards. Screenshots at the blue hour and in the afternoon looked right on desktop.
  - Release notes: Side-Quest Sprint, five-digit cable codes, the Poolside payoff and the bigger beacons. The Backlog is empty.
  - Full regression green: 17 suites (flows 454, extras 178, prelaunch 102, compat, shaders 0 errors, smoke clean), gate 103/103, lazy 39/39.
- **18 Dec 2026, live.** At the owner's word main moved to `c7757a9` and myfspal-site PR #207 is merged (`8aea845`); www serves the bigger beacons and the Poolside sprint payoff.
