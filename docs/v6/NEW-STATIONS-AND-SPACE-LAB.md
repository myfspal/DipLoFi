# v6: Desert Acoustic, the Space Ambient lab and lazy station engines

What was built from [`docs/v5/V6-NEW-GENRES-AND-SPACE-LAB-RUNBOOK.md`](../v5/V6-NEW-GENRES-AND-SPACE-LAB-RUNBOOK.md),
on top of the shiny pass ([`SHINY-PASS.md`](./SHINY-PASS.md), PR 6). The v5.3 polish runbook had already landed
in 5.3.0 (ShadowSwell leak fix, Far Station Cool Cosmic, the C2 pedal, the beacon and the signal), so this
work builds on it rather than redoing it.

## Hard invariants, and how they are kept

| Invariant | How |
|---|---|
| 0 KB/s, 0 external runtime URLs | Every new sound is synthesised (Karplus-Strong strings, FM keys, oscillators, the stock noise buffers). The new chunks load from the page's own origin and are precached by `sw.js`. `npm run test:no-network` passes. |
| No analytics strings | `src/analytics.ts` is untouched; `spaceLayers` is not tracked. |
| Deterministic cable codes | The new stations place every note from `v6kit.pick` (a hash of the cable code and the bar/step), never `Math.random` and never the composition's random streams, so no older station's notes moved. `v6-audio.cjs` renders each new station twice with two different `Math.random` streams and checks the notes agree. |
| `#v=` and `diplofi:v2` | `sl` is written only when a layer is off; a link without it opens with every layer on. Older stations' default links are byte-for-byte the same. Prefs keep only the last link, so nothing new is stored. |
| 18 worlds code-split, Audio only zero-chunk | One new world, The Border Post, is its own shader chunk like the others, fetched only when shown. |

## Space Ambient lab (Part 1)

- `config.spaceLayers` (`src/state.ts`), kept across station changes like the piano voice, reset by Reset Mix, carried in links as `sl` (nebula 1, pulse 2, motif 4, swells 8, beacon 16).
- Five pills in the Mix tab, only on Space Ambient, with a hint when all five are off (`src/ui/markup.ts`, `components.ts`).
- `src/audio/stations/ambient.ts`: each of the station's own voices goes through one of five sub-buses in front of the long hall. The pulse arpeggio (played by the sequencer) asks for its bus through the new `StationHooks.bus`. A switch arrives through `StationHooks.layers` and glides the bus (`setTargetAtTime`, 0.18 s) without restarting anything.
- Layer map: **nebula** = drone, sub, solar wind; **pulse** = the arpeggio; **motif** = the signal (the v5.3 "CS-80" motif) and telemetry; **swells** = open-fifth swells, the orbit, arcs, the Phrygian sigh, the hull; **beacon** = the beacon call.
- `StationHooks.teardown`: on a station or cable-code change the halls' feedback loops fade and every hall and bus is unplugged. `v6-audio.cjs` checks that switching away and back five times leaves nothing more wired up than switching twice.

Deliberate differences from the runbook:
- Sub-bus level when on is unity, not the runbook's 0.42 / 0.24 / 0.36 / 0.34 / 0.30: the 5.3 voices already carry the approved balance, and those factors would have pulled the station 8-10 dB down.
- The runbook's austere Bank B chords for Space Ambient were first left out, because adding entries to a bank changes which progression `rng.pick` lands on. The owner then chose to add them for everyone (Dec 20), knowing existing Space Ambient cable codes change chords. They are `HARMONY.ambient.austereB` in `theory.ts`: i(add9) to bVI maj7(no3), bII maj7#11 to i5, vsus4 to i5, bVI to bII, each in Phrygian (so the lead follows the flat second), drawn from together with the four warm bank-B progressions.
- The shimmer already rang in the long hall (5.3, `hallWet`), and the pulse already breathed at Drums 0 (5.3's "whisper"); both are unchanged.

What a listener hears: in 5.3's balance the five layers are the ornaments around the station's pads, lead and choir.
Measured at the buses over the first two minutes, the Nebula sits about 10 dB under the pads on the Chords layer, and
the Motif (groove B and outro) and Beacon (intro bar 3 and the breakdown) only speak in some sections, so switching
them changes the colour of the station more than its level. A switched-off layer is fully gone (more than 50 dB down
at its bus). Bringing the layers forward would change how Space Ambient sounds today, so that is left to the owner.

## One new station (Part 2)

The runbook proposed four stations. The owner chose to ship one in 6.0, Desert Acoustic, and to give it a scene
of its own; Neo-Classical, Amapiano Chill and Deep Focus are in the backlog ([`BACKLOG-STATIONS.md`](./BACKLOG-STATIONS.md)).
Desert is appended to `GENRE_ORDER`, so every older number key keeps its station (it is Shift+7). Group: Steady.

| Station | Engine | Notes |
|---|---|---|
| `desert` Desert Acoustic | `stations/desert.ts` | Karplus-Strong strings rendered once per note into 3.2 s buffers, LRU cache of at most 36. Double-course oud (+7 cents, +6 ms, 0.55) or Desert Guitar. Canyon slapback (0.24 s, LP 2.2 kHz, fb 0.36) on chords and lead, let go on teardown. Bendir dum / tek with Drums, a soft drone and a breeze. |

New grid `station` (`styles.ts`): the station plays its own percussion, and Auto never swaps a stock grid in.
Its scene is The Border Post (world `borderPost`, index 17), chosen by the owner from eight foreign-service
sketches. Shader: src/visuals/glsl/borderPost.ts; time of day, flags and encounters: src/visuals/borderPost.ts.

- Low-poly ranges: ridgelines of straight segments through hashed peaks, each peak split into lit (west) and
  shadow (east) faces, snow above a jagged line.
- The pass (owner, 21 Dec 2026: "that road leads to nowhere"): a saddle carved in the near range with the
  other side's post on its crest, a notch in the far range with the next country's pale peaks seen through
  it, and one continuous road (BP_ROAD) from the far notch, over the crest, down hairpins cut into the near
  face, behind and over the foothills, and out across the apron to the barrier. Vehicle lights follow it and
  hide where a ridge is in front of them. Kerbs, reflector posts, a stop line and telephone poles with a
  sagging wire tie the apron to the hill road.
- Four palettes (dawn, golden, twilight alpenglow, moonlit midnight). Rain falls as snow and closes the road
  (red board on the arm, a fire barrel, no traffic); mist sits in the pass; starlight adds stars.
- Encounters, Passport ids `border:papers|flags|consular|travellers`: a truck every 2.5-4 minutes, the flags
  lowered at dusk (they stay down through the night), and after a few trucks now and then the consular case
  or the two travellers. None in snow or under reduced motion. Only the first truck of a visit gets a caption.
- Both flags are made-up designs. Phones widen the view so the whole post stays in frame.

## Lazy station engines (Part 3.3)

`src/audio/stations/lazy.ts` loads Café Jazz, PCS Packout and Desert Acoustic on first use. What decides
the notes stays in always-loaded files (forms, chords, and Café Jazz's chapter tempo, moved to `jazzChart.ts`),
so a code composes the same whether or not the chunk is in. `Sequencer.holding()` waits for the chunk (up to
20 s) before the first bar; the engine asks for the opening station's chunk as soon as it is created.
Main script: 695 kB / 230 kB gzip before; see the PR for the size after.

## Loudness (Part 3.4)

`STATION_MIX_DB` was recalibrated for all seventeen stations with `node scripts/audio-audit.cjs --calibrate`
(three cable codes, 120 s), and a second pass for the new station (its first, untrimmed pass leaned on the
master compressor, so one step undershot). The audit now loads the lazy stations before rendering.

## Checks (Part 4)

- `npm run build`, `npm run audit:check`, `npm run test:no-network`
- `node docs/v6/test-scripts/v6-audio.cjs` (dev server): links, lab smoothness and per-bus level, leaks (connections still plugged into the effects bus), determinism (same pitches and samples; timing within the stock humanize), the Desert cache, sliders and tempo
- Restart the dev server after editing a source file before running these: Vite's hot reload gives the test page's direct imports a second copy of an edited module, and the checks then read the wrong one.
- `node docs/v6/test-scripts/v6-ui.cjs` (dev server or preview): seventeen stations, the lab pills, Reset Mix, Desert's controls, the Passport, at 1280x720 and 390x844, no console errors
