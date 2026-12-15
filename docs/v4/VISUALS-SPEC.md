# DipLoFi v4 — Visuals, Art Polish & Bundle Efficiency Spec

- **Base Commit:** `90ced44` (`main`, post-v4 audio phases 0–6)
- **Companion To:** `docs/v4/PRELAUNCH-SPEC.md` (Audio v4 spec — safe to execute after audio finishes, or in a separate branch with zero file overlap outside `src/state.ts`)
- **Goal:** Elevate all 15 scenes to match the craft level of *Packout Day*, *The Residence*, and *Visa Window*; make **Rain Corridor** genuinely cinematic, wet, futuristic, and neon; align every scene with its music genre; fix confirmed rendering/visual bugs; and cut initial JS bundle & GPU cost by **~40%**.
- **Scope:** **24 ordered items** (`V4V-01` – `V4V-24`) across 5 phases, verified against live rendered screenshots and exact line numbers at `90ced44`.

> **Hard Constraints for the Coding Agent**
> 1. **100% Procedural & Offline:** Zero external image/video/font/API requests (`default-src 'self'`), zero shipped textures/sprites/audio samples, zero runtime npm dependencies.
> 2. **Study-First Restraint:** Visuals are a calm backdrop for deep work, never a music-visualizer screensaver. Keep audio reactivity smooth, low-frequency, and tasteful (no strobing, flashing, or aggressive camera shake). Respect `prefers-reduced-motion`, **Low Power** mode (`RC_LOW` / 20 FPS / lower scale), and **Audio-Only** (`0% GPU`) mode.
> 3. **HUD Legibility:** Preserve dark-glass player dock & landing text contrast when lifting tonemapping/colors—never blow out the lower-left or bottom center into bright white behind HUD controls.
> 4. **Config & Compat Invariant:** `#v=...` URL hashes, cable-code formats, `diplofi:v2` `localStorage`, and `compat.cjs` / `prelaunch.cjs` must remain 100% green. Keep all 15 `WorldId`s intact so saved mixes never break.
> 5. **Verify Visually & Automatically:** After every phase, run `npm run build`, verify all 15 minified WebGL2 shaders compile with 0 console/page/network errors, and inspect live screenshots in Zen mode.

---

## Owner Decisions (Resolve Before Handing Off)

| ID | Decision | Options | Recommendation |
| :--- | :--- | :--- | :--- |
| **VD1** | **Stutter Electronic (`150 BPM`) default scene** | `[ ]` Move `stutter` default to upgraded **Neon Grid City** (keep **Inbox Desk** for `Inbox Zero Push` tasking + promote `inbox` on landing/menu) · `[ ]` Keep `stutter` on **Inbox Desk**, defaulted to dark-mode **Twilight/Midnight** + subtle toolbar audio meter | **Move `stutter` to upgraded Neon Grid City** (rescues an orphan scene, fixes big-sky Future Bass vibe, and makes Inbox Desk an opt-in comedy delight) |
| **VD2** | **Surface Visa Window (`48 KB` hero scene)** | `[ ]` Promote `visaline` into `FEATURED_TASKINGS` on landing screen (swapping one slot) · `[ ]` Make `visaWindow` the default for `downtempo` (instead of sharing `nightTrain` with `liquid`) · `[ ]` Keep as Tasking/Backdrop only | **Promote `visaline` OR pair with `downtempo`** so new users actually discover the clickable `214b` button |
| **VD3** | **Bossa Nova vs. Tropical House scene split** | `[ ]` Add a **Consulate Veranda** foreground variant inside `tropicalCoast` (triggered for `bossa` or `stationStyle`) · `[ ]` Upgrade shared `tropicalCoast` only | **Add Consulate Veranda variant for `bossa`** (stone balustrade + warm overhead string bulbs + bay lights) so the two stations feel distinct |
| **VD4** | **Font diet on Fraunces** | `[ ]` Trim 13 unused non-Latin `.woff2` files only (`−295 KB` emitted assets) · `[ ]` Also switch Fraunces from `opsz` (67 KB) to `wght` (37 KB) (`−31 KB` first-load font) | **Trim unused non-Latin files** (zero visual change); optionally switch `opsz` → `wght` if prioritizing lowest overseas first-load |
| **VD5** | **Scope to execute now** | `[ ]` **All 5 Phases** (Full v4 Visual Overhaul + Bundle Diet) · `[ ]` **Phases 1 + 2 + 5** (Tonemapper/Bugs + Rain Corridor Cyberpunk + Bundle/GPU Diet) · `[ ]` **Phase 1 + 2 only** (Quickest pre-launch visual leap) | **Phases 1 + 2 + 3** before launch, or **All 5** if doing one clean final pre-public push |

---

## Phase 1 — Global Color Grade, Confirmed Bugs & GPU/Minifier Quick Wins

### `V4V-01`: Chroma-Preserving Filmic Tonemapper (`common.ts`)
- **Files:** `src/visuals/glsl/common.ts:194-203`, `src/visuals/sky.ts:34-83`
- **Why:** `col / (col + 0.88)` crushes `0..1` sRGB sky/postcard colors down to `~0.53` muddy taupe/grey (causing Tropical Coast to look sepia-brown, Neon Grid City to look beige, and Rain Corridor's neon to look matte).
- **Task:**
  1. Replace the raw Reinhard crush at `common.ts:199-200` with a calibrated filmic/ACES-fitted curve (or gentle pre-exposure lift + ACES approximation `col * (2.51*col + 0.03) / (col * (2.43*col + 0.59) + 0.14)`) tuned so `0..1` skies retain rich hue and contrast while `> 1.5` emissives roll off cleanly without washing to pastel.
  2. Re-verify exposure balance on already-bright HDR worlds (`deepField`, `residence`, `packout`, `visaWindow`, `cloudSea`) so none clip or wash out HUD legibility.
- **Done when:** Sunsets glow amber/coral, night skies read deep indigo instead of dusty grey, neon pops cleanly, and the bottom player HUD stays effortlessly readable on all 15 scenes.

### `V4V-02`: Fix 5 Confirmed Visual & Rendering Bugs
- **Files:** `src/visuals/renderer.ts:44`, `src/visuals/glsl/postcards.ts:192-201`, `src/visuals/glsl/residence.ts:886`
- **Task:**
  1. **Embassy Window indoor rain leak & transparent wood:** Add world `0` (`studyWindow`) to `SHELTERED_WORLDS` (`renderer.ts:44`) so Canvas2D rain no longer falls *inside the room* over the mullions/sill; in `postcards.ts:192-201`, make mullions/sill opaque (`1.0` instead of `0.58`/`0.78`) and use aspect-stable coordinates instead of raw `uv.x`.
  2. **8-Bit Woods blurry high-res motes:** Add world `10` (`pixelForest`) to `SHELTERED_WORLDS` (or pixel-snap overlay particles to the 164p virtual grid for world `10`) so soft anti-aliased bokeh orbs stop floating over crisp pixel art.
  3. **Tropical Coast broken Midnight:** Wire `u_sky.x` (`night`) and `u_sky.w` (`moon`) into `tropicalCoast` (`postcards.ts:316-399`) so Midnight renders stars, a shaded moon, cool silver-blue ocean shimmer, and tiny distant island harbor lights.
  4. **Neon Grid City accordion skyline, daytime stars & horizon seam:** In `postcards.ts:543-636`, stop scrolling the skyline sideways through `centerDip` (keep skyline anchored with subtle pointer parallax), gate `starField` by `u_sky.x`, compute `fwidth(gx)`/`fwidth(gz)` outside the `if (uv.y <= hor)` branch, and replace brass Midnight `u_accent` usage with true synthwave cyan/magenta/violet HDR palette.
  5. **The Residence floor reflection & dead code:** Fix the zeroed perspective term at `residence.ts:886` (`wx * (FL / p.y) * 0.0`) so window light reflections fan cleanly across the floorboards; remove dead `mistK` (`L98`), `shade` (`L371`), and `* 0.0` (`L196`).
- **Done when:** All 5 visual glitches are verified fixed in clean Zen-mode screenshots.

### `V4V-03`: Station-to-Scene Pairing Rescue
- **Files:** `src/state.ts:227-268`, `src/state.ts:490-508`
- **Task:**
  1. Set `ambient` ("Space Ambient — **Orbital Attaché**") `defaultWorld: 'orbitalHorizon'` (`state.ts:266`), giving `dub` exclusive ownership of `deepField` and immediately rescuing Orbital Horizon + its exclusive satellite/meteor encounters.
  2. Apply **VD1** for `stutter` (`neonCity` upgraded vs. dark-mode `deskInbox`) and **VD2** for surfacing `visaWindow`.
- **Done when:** Zero high-effort scenes are stranded unused; `compat.cjs` and `prelaunch.cjs` stay green.

### `V4V-04`: High-ROI WebGL2 GPU & VRAM Fixes
- **Files:** `src/visuals/glsl/postcards.ts:450-503, 714-733`, `src/visuals/glsl/cloudSea.ts:67, 391`, `src/visuals/glsl/range.ts:167-184`, `src/visuals/renderer.ts:53, 831, 1253-1286`, `src/visuals/spaceDrift.ts:233-268`, `src/visuals/pfEncounter.ts:1453-1481`
- **Task:**
  1. **`cascadeValley` (44 ALU `fbm`/px → 5–8× faster):** Replace ALU `fbm()`/`noise()` with `fbmt()`/`noiset()`, simplify gully shading, and add world `2` to `CALM_WORLDS` (30 FPS).
  2. **`orbitalHorizon` (duplicate `fbm`):** Cache `landH` (remove duplicate at `L732`), branch `nightCol` under `if (lit < 0.999)` and `dayCol` under `if (lit > 0.001)`, switch to `fbmt()`, and add world `4` to `CALM_WORLDS`.
  3. **`deskInbox` static wallpaper:** Drop `targetMs()` (`renderer.ts:831`) to `1000` (1 FPS) when `fadeAlpha === 0` and sky easing has settled (keeping 30 FPS only during active transitions).
  4. **`cloudSea` march & normal guard:** In `peak()` (`L67`), early-return `-1.0` for `abs(x.x - u_frac.x) <= 2.5` *before* sampling `noiset`; gate `rockAt` normal fetches (`L391-L395`) behind `if (rock)` (saves 10 fetches/px on ~95% of pixels).
  5. **`endlessRange` `rHut` probe:** Cut 4-corner flatness probe (`L167-L184`) to 2 diagonals.
  6. **Crossfade & resource hygiene:** Capture outgoing snapshot at end of current `renderFrame` (avoiding synchronous double-render in `beginTransition`) and shrink/release `snapshotTex` (`6–14 MB` VRAM) once `fadeAlpha === 0`; release WebGL resources in `dispose()`; scale Canvas2D overlay DPR with governor (`<= 1.0` when throttled); cache `KHR_parallel_shader_compile` once + keep 3-program LRU in `spaceDrift.ts`; use dirty-rect texture uploads in `pfEncounter.ts`.
- **Done when:** All worlds compile cleanly and frame time on `cascadeValley`, `orbitalHorizon`, `cloudSea`, and `deskInbox` drops measurably.

### `V4V-05`: GLSL Minifier Upgrade & Helper Deduplication
- **Files:** `scripts/glsl-minify.mjs:14-37`, `src/visuals/glsl/common.ts`, new `src/visuals/math.ts`
- **Task:**
  1. Enhance `scripts/glsl-minify.mjs` to strip spaces around GLSL operators/punctuation (`=`, `+`, `-`, `*`, `/`, `,`, `;`, `(`, `)`, `{`, `}`, `?`, `:`, `<`, `>`, `&`, `|`) on non-`#` lines and join consecutive non-`#` lines (`−55.8 KB` raw immediately; keep `\n` strictly around `#` preprocessor directives).
  2. Hoist tiny duplicated primitives (`sdBox2`, `sdSeg2`, `aaFill`, `rot2`) into `common.ts` (replacing 7 copies of box SDF, 4 copies of segment SDF, 4 copies of `rot2`), extract the duplicated 16-segment marker-hand snippet (`packout.ts` + `spaceDrift.ts`) into a shared composable GLSL helper, and consolidate duplicated `mulberry`/`smooth`/`hashI` TS helpers into `src/visuals/math.ts`.
- **Done when:** `npm run build` saves `>= 55 KB` on minified GLSL and all 15 shaders compile identically on ANGLE/WebGL2.

### `V4V-06`: Sprint-Completion Payoffs for Classic Postcards
- **Files:** `src/main.ts:185-201`, `src/visuals/glsl/postcards.ts`
- **Task:** Give the 5 classic postcards calm, memorable ~20–40s sprint-completion celebrations using a shared `u_sprintGlow` / existing progress hook:
  - `studyWindow`: rain eases briefly + warm desk lamp brightens softly + passing tram lights below.
  - `tropicalCoast`: slow distant lighthouse beam sweeps across the bay / flock of silhouettes crosses the horizon.
  - `cascadeValley`: a single warm floating paper lantern drifts across the mirror lake.
  - `neonCity`: horizon sun-flare pulse + brief burst of streaming highway tail-lights.
  - `orbitalHorizon`: warm orbital sunrise flare sweeps a few degrees along the planetary limb.
- **Done when:** Completing a sprint triggers a visible, non-jarring moment on every world.

---

## Phase 2 — Rain Corridor Cyberpunk Overhaul (Real, Futuristic & Neon)

**Files:** `src/visuals/glsl/rainCorridor.ts`, `src/visuals/rainCorridorLens.ts`, `src/visuals/renderer.ts:1514`
**Target aesthetic:** *Blade Runner 2049 / Akira / rain-slicked Kowloon-meets-Neo-Tokyo* — vivid neon depth, wet reflections, and dense verticality while staying serene for 30+ minutes of focus.

### `V4V-07`: Cantilevered Perpendicular Neon Blade Signs & Stylized Glyphs
- **Task:**
  1. Replace the flat `+ - |` Excel-grid glyphs in `holoGlyphs()` (`rainCorridor.ts:107-117`) with crisp multi-stroke **katakana/CJK-inspired & cyber-emblem glyphs** (diagonal slashes, top hooks, enclosures, double bars, circular seals, scrolling data bars).
  2. Add an analytic Z-plane pass (same technique as skybridges `L1105-L1154`, skipped in `#ifdef RC_LOW`) intersecting thin **camera-facing perpendicular vertical blade signs** jutting `0.45–0.85` units off front-row canyon walls (`|x| ∈ [1.15, 2.0]`) across the nearest 8–10 blocks ahead—complete with dark metal housings, mounting struts, bright neon border tubes, and glowing atmospheric spill around each blade.
- **Done when:** Looking down the canyon reveals protruding vertical neon signs overlapping in parallax rather than flat decals glued to concrete.

### `V4V-08`: Dual-Lobe Neon Halation, 6-Color Palette & Stratified Steam Mist
- **Task:**
  1. Expand `neonPalette()` (`L83-L87`) to **6 curated cyberpunk hues**: electric cyan, hot magenta (`#ff2a85`), UV violet, sodium amber, crimson, and cyber mint—enforcing warm-vs-cool contrast across opposite sides of the street.
  2. Render all neon edge strips, signs, and skybridge keels with a **hot white-tinted core + wide exponential saturated halo** (`core * (sCol + 0.65) + sCol * 0.45 * exp(-d * 3.5)`) so wet air carries genuine gas-tube bloom.
  3. Stratify canyon haze: warm amber/magenta **steam glow rising from the lower abyss** (`y < 2.0`, 1 animated `noiset` plume tap) contrasting against cool indigo/cyan upper rain fog.
- **Done when:** Neon elements visibly illuminate the surrounding rainy air instead of terminating at sharp 1px edges.

### `V4V-09`: Wet Brutalist Facades, Rippled Canyon Floor & Neon-Lit Rain
- **Task:**
  1. **Wet facades (`#ifndef RC_LOW`):** Add 1 vertically stretched `noiset(vec2(faceU * 14.0, faceV * 1.8))` tap per hit wall for vertical rain streaking + specular roughness breakup, catching **rippled vertical reflections of opposite-side neon hues** instead of flat `fres^3 * 0.18` (`L1085-L1086`).
  2. **Richer wet abyss:** Raise the reflective street plane slightly (`y = -11` to `-13` instead of `-16`) and add rain-rippled anisotropic neon columns + faint mirrored traffic headlight/taillight streaks.
  3. **Neon-tinted rain & chromatic lens drops:** When `activeWorld === 9`, subtly tint Canvas2D rain streaks (`renderer.ts:1514`) by horizontal cyan/magenta/amber ambient bands so falling rain catches the city light; in `rainCorridorLens.ts:89-95`, add subtle R/B chromatic refraction (`±0.8 px`) and a crisp top specular catchlight on each lens droplet.
- **Done when:** Surfaces read unmistakably wet and reflective, and falling rain belongs to the neon canyon.

### `V4V-10`: Akira Traffic Light Ribbons & Distant Megastructures
- **Task:**
  1. In `evalFlyers` (`L330-L344`), reuse the already-computed lane distance `d2` to render a fading **longitudinal light-ribbon trail** behind fleeing red tail-lights and oncoming cyan spinners.
  2. In `!hit` sky pixels (`L1093-L1098`, ~15–25% of screen), silhouette **1–2 colossal sloped arcology/pyramid megastructures** emerging through `BR_TMAX` haze with red aviation warning grids and 2-tap `noiset` backlit storm clouds lit from below by city neon + sweeping searchlights.
- **Done when:** The far canyon horizon looks deep and monumental, and sky traffic streaks smoothly down the lanes.

### `V4V-11`: Subtle Synthwave/Garage Music Sync & Shader Compile Diet
- **Task:**
  1. Add smooth, non-strobing reactivity: `u_bass` swells street-abyss steam glow & neon bloom (+20–25%) and spinner underglow; `u_energy` gently animates holographic data/EQ bars on signs & searchlight beam density; `u_highs` shimmers wet facade streaks and drives slow subtle tube flicker on ~10% of signs.
  2. **Shader diet (keeps FPS high after adding `V4V-07`–`V4V-10`):** Stop compiling unused `SKY3D` aurora/cirrus into `rainCorridor.ts` (`L1, L72`); replace runtime `bool lowP` (`L268, L642`) with `#ifdef RC_LOW` for true dead-code stripping; hoist `dayLight`, `neonK`, and `skyY` (currently recomputed 3–5×); pass `hitHm` out of the DDA loop to drop duplicate `rcHeightMul` (`L876`).
- **Done when:** Rain Corridor holds `>= 30 FPS` comfortably in full mode, compiles faster, and feels alive with Synthwave & Future Garage without distracting from work.

---

## Phase 3 — Signature Interiors & Postcard Vibe Alignment

### `V4V-12`: Packout Day (`packout.ts`) — Live Sprint Packing, Cat & Guitar
- **Files:** `src/visuals/glsl/packout.ts:135, 601-699, 807-928`
- **Task:**
  1. Read `u_poA.z` (`sprintProgress`, currently uploaded unused!) to **gradually fill the open center `MISC` box** with rising crumpled packing paper & peeking wrapped shapes as a sprint progresses `0 → 1` before the flaps fold and tape shut.
  2. Add a pair of **occasionally blinking cat eyes** peering from inside the pet carrier grille (matching the PCS dispatches!) and **lean a warm spruce/mahogany acoustic guitar** against the right wall catching the diagonal sunbeam.
  3. Add narrow perspective side-faces on outer box stacks toward `PO_VX`, tighten box #2's 4-line label so every letter reads crisply, and add whisper-subtle `u_energy` warmth to floating dust motes.
- **Done when:** Watching a sprint visually packs the box, and the room reflects its own acoustic guitar & cat lore.

### `V4V-13`: Visa Window (`visaWindow.ts`) — Expressive Applicants & Tray Passport
- **Files:** `src/visuals/glsl/visaWindow.ts:146-152, 849-865`, `src/visuals/visaWindowDesk.ts`
- **Task:**
  1. Upgrade `vwPerson` (`L146-L152`) from flat bowling-pin pills to illustrated silhouettes with **varied shoulders, hair/hats, collars/scarves** (seeded from `fg.w`) plus subtle idle sway and gentle head-nodding during `serving`.
  2. Animate a **passport booklet + form sliding into the pass-through tray** when an applicant steps up, and sliding back out when they depart.
  3. Add a second harmless desk toy: clicking the giant **DipLoFi coffee mug** releases a fresh puff of steam + a dry Foreign Service coffee toast.
- **Done when:** Applicants at the glass feel human and charming, matching the foreground craft.

### `V4V-14`: The Residence (`residence.ts`) — Live Quartet & Natural Guests
- **Files:** `src/visuals/glsl/residence.ts:137-164, 683-700`
- **Task:**
  1. Give the 4 framed wall paintings distinct simple compositions (harbor, hills, portrait silhouette, nocturnal arch) instead of 4 identical green-hill waves.
  2. Break mirrored paper-doll symmetry on guests: vary heights/hair silhouettes and angle conversational pairs slightly toward each other in 3/4 poses.
  3. Tie quartet animation gently to playback energy: drummer brush/ride hand & bassist plucking motion scale softly with `u_energy`/`u_highs`, horn player leans slightly on higher-energy passages, and warm candlelight bokeh motes drift near the chandelier.
- **Done when:** The reception feels like a living jazz room rather than static symmetrical cutouts.

### `V4V-15`: Tropical Coast Polish + Bossa Nova "Consulate Veranda" Variant (`VD3`)
- **Files:** `src/visuals/glsl/postcards.ts:208-399`
- **Task:**
  1. **Tropical Coast (for `tropical`):** Add shallow turquoise-gold shore glow + gentle breaking surf foam along the bottom edge (even when `onCall` is off), warm golden rim-lighting on the palm fronds, and 1–2 tiny distant drifting sailboat silhouettes + occasional horizon birds.
  2. **Consulate Veranda variant (for `bossa`, if `VD3` approved):** Frame the foreground with a dark stone/terracotta veranda balustrade along the bottom + warm swaying overhead café string bulbs glowing against twilight/golden water and distant bay lights across the cove (turning off automatically when `onCall` beach towel mode is active).
- **Done when:** Bossa Nova feels like an intimate warm veranda at dusk and Tropical House feels like a sun-warmed island lagoon.

### `V4V-16`: Embassy Window (`studyWindow`) & Zen Garden (`cascadeValley`) Upgrades
- **Files:** `src/visuals/glsl/postcards.ts:13-205, 402-540`
- **Task:**
  1. **Embassy Window:** Add a crisp dark **green-shade banker's lamp** silhouette at lower-left, a steaming embassy mug + small potted plant on the mahogany sill, a faint warm reflection of the lamp on the rain-beaded glass, and anchor wet-street reflections directly beneath the streetlamps/lit windows.
  2. **Cascade Valley (Zen Garden):** Gate aurora strictly to `smoothstep(0.35, 0.9, night)`; frame one side with a dark timber tea-house eave / drooping branch + a tiny distant mountain pavilion casting a single warm lantern reflection in the mirror lake; add slow **concentric water-drop ripples** on the lake and a distant gliding crane pair.
- **Done when:** Both postcards look bespoke to Lo-Fi *Chancery Desk* and Zen *Tea Protocol* rather than v1 placeholders.

---

## Phase 4 — Infinite Journey Atmosphere & Retention Polish

### `V4V-17`: Endless Range (`range.ts`) — Cloud Shadows & Melodic House Breath
- **Files:** `src/visuals/glsl/range.ts:99-110, 595-620`
- **Task:** Project **drifting volumetric cloud shadows** onto `p.xz` along `u_sun` (1 `noiset` tap modulating shadow `sh`); deepen cool-indigo valley shadows vs. warm-amber sunlit ridges; let horizon atmospheric scatter breathe warmly with `u_intensity` and `u_bass`; add subtle diagonal wind-ripples on dunes and tiny rising chimney smoke wisps on hillside `rHut` outposts.
- **Done when:** Terrain reads with real photographic scale and breathes with Melodic House builds.

### `V4V-18`: Night Train (`nightTrain.ts`) — Sleeper-Car Light Spill & Lighter Wires
- **Files:** `src/visuals/glsl/nightTrain.ts`
- **Task:**
  1. Thin the foreground telegraph cables ~35% and widen pole spacing so the distant peaks and cozy villages breathe cleanly.
  2. Project **3–4 warm sleeper-car window light pools** across the dark bottom embankment, brush, passing poles, and snow-dusted line-side trees (flickering naturally behind passing trunks, pulsing faintly with `u_bass`).
  3. Add warm streetlamp reflections in the valley lake, a whisper-faint interior cabin-lamp reflection in the upper glass corner at night, and swap the 3 legacy `noise()` calls (`L141, L184, L211`) to single-fetch `noiset()`.
- **Done when:** You immediately feel seated inside a warm night sleeper watching the countryside roll past.

### `V4V-19`: 8-Bit Woods (`pixelForest.ts`) — 16-Bit Color Ramps & Brook Reflections
- **Files:** `src/visuals/glsl/pixelForest.ts`
- **Task:** Add hue-shifted SNES color ramping (cool violet/teal tree shadows → warm gold/chartreuse sunlit crowns), 2–3 varied pixel cloud shapes instead of identical flat domes, dark fast-parallax overhanging corner boughs for foreground depth, pixel sky/lantern reflections in the brook, warm lantern pools cast onto the path/grass, `u_highs` firefly twinkle, and deduplicate the back-layer courier hit-test (`L648-L664`).
- **Done when:** 8-Bit Woods looks like a handcrafted 16-bit RPG masterpiece with zero high-res overlay clash.

### `V4V-20`: Above the Weather (`cloudSea.ts` + `cloudSeaStory.ts`) — Soft Vapor Rims & Earlier Chapters
- **Files:** `src/visuals/glsl/cloudSea.ts:329-467`, `src/visuals/cloudSeaStory.ts:164`
- **Task:** Track minimum grazing clearance `minD` in the cloud march to feather hard "plaster" cloud silhouettes into backlit silver-gold vapor; add a 1-tap Beer-Powder warm dawn subsurface scatter toward `u_sun.xz`; bring the 4 long-haul story chapters much earlier (`~6–45 min` instead of `17–181 min`) so normal study sessions actually see coastline breaks and sunlit fronts; fold the 4-line `CS_STORY == 4` fog tint into the base shader (saving 2 redundant program compiles).
- **Done when:** Cloud edges glow softly at dawn and listeners discover evolving sky chapters inside a single 45-minute session.

### `V4V-21`: Deep Field (`deepField.ts`) & Orbital Horizon (`postcards.ts`) — JWST Rims & Polar Aurora
- **Files:** `src/visuals/glsl/deepField.ts:190-275`, `src/visuals/glsl/postcards.ts:697-745`
- **Task:**
  1. **Deep Field:** Add 0-fetch JWST ionized shock-front rims along dark dust boundaries (`lane * (1.0 - lane) * 4.0 * neb`), 3-stop blackbody star colors (sapphire/white/amber) + subtle hexagonal diffraction spikes on rare 1% hypergiants, and a calm hypnotic `u_bass` glow swell deep inside nebula cores for Dub Techno.
  2. **Orbital Horizon:** Add a delicate emerald/violet **polar aurora oval** hugging the dark upper-left planetary limb + subtle cloud drop-shadows offset toward the sunrise terminator.
- **Done when:** Both space worlds feel distinct, photographic, and deeply hypnotic.

---

## Phase 5 — Architectural Bundle & Font Diet (−40% Initial Payload)

### `V4V-22`: Lazy Code-Splitting for All 14 Remaining Worlds
- **Files:** `src/visuals/glsl/index.ts`, `src/visuals/journey.ts:1-2`, `src/visuals/glsl/spaceDrift.ts:24-25`, `src/visuals/renderer.ts`
- **Task:**
  1. Break the 4 static cross-imports blocking chunk splitting: extract `TRAIN_LAYERS`/`FOREST_LAYERS` out of GLSL files for `journey.ts`; extract `poGlyphMask`/`VW_MARK` into a tiny `glsl/sharedMarks.ts`; convert `glsl/index.ts` into async `loadWorldShader(world)` dynamic `import()`s; and lazy-load heavy world controllers (`pfEncounter.ts` 69 KB, `visaWindowDesk.ts` 18 KB, `spaceDrift.ts` 47 KB, `rainCorridorState`/`Lens` 20 KB, `cloudSeaStory.ts` 11 KB) on first world entry via a lightweight `WorldModule` interface (following `deskInboxHost.ts`'s existing pattern).
  2. Piggyback async module loading cleanly onto `renderer.ts`'s existing `pendingWorld` / `startBuild` pipeline so switching worlds stays smooth with zero UI stall.
- **Done when:** `dist/assets/index-*.js` drops from **~926 KB** to **`<= 580 KB`** (`~−35–40%`), with each world split into its own cacheable chunk.

### `V4V-23`: Smart Service Worker Chunk Caching (`vite.config.ts`)
- **Files:** `vite.config.ts:92-196`
- **Task:** Update `sw.js` `PRECACHE` to precache the app shell + default world (`studyWindow`) immediately on install, while caching lazy world chunks on first visit (and optionally prefetching remaining chunks quietly on `requestIdleCallback` when not on `navigator.connection.saveData`).
- **Done when:** First-visit network transfer drops dramatically on slow connections while visited scenes still work 100% offline.

### `V4V-24`: Latin-Only Font Asset Cleanup (`VD4`)
- **Files:** `src/main.ts:1-3`, `src/styles/`
- **Task:** Replace the 3 `@fontsource-variable/*` barrel CSS imports (which emit 16 `.woff2` files / 451 KB including 13 unused Cyrillic/Greek/Vietnamese/Latin-Ext subsets totaling `295 KB`) with explicit Latin-only `@font-face` rules. If approved in `VD4`, also switch Fraunces `opsz` → `wght` (`−30.7 KB`).
- **Done when:** `dist/assets/` ships only the 3 Latin `.woff2` files and typography renders identically.

---

## Automated & Visual Verification Gate

Before merging to `main`, run:
```bash
npm run build
npm run audit:check
node docs/v3/handoff/test-scripts/night-desk/compat.cjs
node docs/v3/handoff/test-scripts/release/prelaunch.cjs
```
Plus verify via headless Chrome on `vite preview`:
- [ ] **0 console errors, 0 page errors, 0 external network requests**, and all **15 minified WebGL2 worlds** compile cleanly in both normal and **Low Power** mode.
- [ ] **Audio-Only (`0% GPU`)** triggers zero lazy shader fetches or WebGL draws.
- [ ] **Bundle target:** `dist/assets/index-*.js` reduced by `>= 30%` after Phase 5; `dist/` contains 0 external URLs.
- [ ] **Clean settled Zen-mode screenshots** inspected across all 15 worlds (especially **Rain Corridor** at `midnight/rain`, **Neon Grid City**, **Tropical Coast** / **Consulate Veranda**, **Packout Day**, **Visa Window**, **Embassy Window**, and **8-Bit Woods**).

---

## Ready-to-Paste Coding Agent Prompt (Once Decisions VD1–VD5 Are Set)

```text
Implement the DipLoFi v4 Visuals, Art Polish & Bundle Efficiency Spec (`V4V-01` through `V4V-24`).

Decisions locked in:
- VD1 (Stutter Electronic default): [FILL IN: Neon Grid City OR dark-mode Inbox Desk]
- VD2 (Visa Window visibility): [FILL IN: Feature visaline on landing OR pair with Downtempo OR keep as Tasking]
- VD3 (Bossa vs Tropical Coast): [FILL IN: Add Consulate Veranda variant for Bossa OR shared upgrade only]
- VD4 (Fonts): [FILL IN: Latin-only trim OR Latin-only + Fraunces wght]
- VD5 (Scope): [FILL IN: All 5 Phases OR Phases 1+2+3 OR Phases 1+2]

Hard rules:
1. 100% procedural WebGL2/Canvas/DOM — zero external assets/URLs, zero shipped image/audio samples, zero runtime npm dependencies.
2. Keep visuals calm and focus-friendly (no strobing, smooth subtle music reactivity, respect reducedMotion / Low Power / Audio-Only 0% GPU).
3. Keep dark-glass HUD legibility strong after upgrading common.ts tonemapping.
4. Preserve all 15 WorldIds, #v=... URL hash decoding, diplofi:v2 prefs, and keep compat.cjs + prelaunch.cjs green.

Workflow:
- Execute phase-by-phase (Phase 1 -> Phase 2 -> Phase 3 -> Phase 4 -> Phase 5), committing each phase cleanly.
- After every phase, run `npm run build` and verify all 15 minified WebGL2 worlds compile in headless Chrome with 0 console/page/network errors.
- Before finishing, run `npm run build`, `npm run audit:check`, `node docs/v3/handoff/test-scripts/night-desk/compat.cjs`, and `node docs/v3/handoff/test-scripts/release/prelaunch.cjs`, and report the before/after dist bundle sizes plus screenshots of Rain Corridor and the updated worlds.
```
