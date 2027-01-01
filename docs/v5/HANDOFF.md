# DipLoFi v5 handoff log

Work done against "DipLoFi v5 Follow-Up: Responses to 13 Points and Adjusted Runbook". The hard rules in `docs/v3/HANDOFF.md` still apply: no other-origin requests, old links, cable codes and `diplofi:v2` keep working, analytics only in the site build, no new dependencies. Composition stays seeded and deterministic; nothing here moves toward probabilistic generation.

## Phase 0 (v5.1.0)

### WO-0.6 Space Ambient: Deep Field by default, joke strays off

- `GENRES.ambient.defaultWorld` is now `deepField`, with `driftJokes: false`. Other stations are unchanged.
- `src/visuals/spaceDrift.ts`: while jokes are off, the drift deals only neutral kinds: on Orbital Horizon the satellite, meteors and a bare asteroid (`SD_ROCK`, the flag shader built without its pole and flag); on Deep Field the bare asteroid only. No box, mug, transformer, suitcase or pouch.
- The Backdrop switch "Postcards from the Pouch" (pref `pouchStrays`, default off) brings the strays back. It shows only on skyless worlds for a station whose jokes are off.
- Test: `docs/v5/test-scripts/drift.cjs` (dev server). It simulates 8 hours of drift per scene with jokes on and off and checks the switch's visibility.

### WO-0.1 Versioning, What's new, updates that wait

- `package.json` is at 5.1.0. `CHANGELOG.md` (Keep a Changelog) feeds `src/changelog.json` through `scripts/build-changelog.cjs`, which `npm run build` runs and which fails if the newest section isn't the package version.
- `src/version.ts`: version, short sha (`DIPLOFI_SHA`, `GITHUB_SHA` or git) and build date, defined at build time by `vite.config.ts`.
- The guide shows "DipLoFi v5.1.0 · sha · date" and the newest changes.
- What's new card: shown once per version, only to a browser that had used DipLoFi before, never during play. Key `diplofi:version-seen` (a separate key; `diplofi:v2` is untouched).
- Service worker: install no longer calls `skipWaiting`.
  - A waiting release takes over only at the next open, or when the page posts `diplofi:skip-waiting`.
  - The page posts that by itself only before the listener has entered and while nothing plays. Otherwise the toast says "Update ready. It applies the next time you open DipLoFi." and offers "Restart now" only while paused (also in the guide).
- `.github/workflows/release.yml`: a `v*.*.*` tag checks the tag against `package.json` and the changelog, then creates the GitHub release with that version's notes.
- Test: `docs/v5/test-scripts/update.cjs` (builds twice, its own static server). 19/19: the card shows once, a first-time browser doesn't see it, and a release found mid-play waits without reload or silence; Restart applies it.

### WO-0.2 Trouble?, diagnostics, report paths

- The guide's "Trouble?" section has five fixes.
- Copy diagnostics (`src/support/diagnostics.ts`):
  - Under 1,500 characters: version, build, browser, platform, display mode, audio state, sample rate and latency, graphics class (full GPU string only if ticked), station, tasking id, world, the main settings and sprint state, and the cable code (ticked by default, can be unticked).
  - Never pouch names or typed text.
  - Copy uses the clipboard with an `execCommand` fallback for older iOS.
- Report links:
  - "Report on GitHub" opens `issues/new?template=bug.yml` with the diagnostics prefilled (`.github/ISSUE_TEMPLATE/bug.yml`, `config.yml`).
  - "Report by email" goes to hello@myfspal.com (`REPORT_EMAIL` in `diagnostics.ts`), with the version in the subject and the diagnostics in the body.
- Fixed in passing: following a valid share link while the app was open said "That link could not be read" (`main.ts` treated `loadMix`'s "Quiet hours ended" result as failure).

### WO-0.3 myFSpal cross-links (this repository's part)

- The landing footnote says "A free side project from myFSpal", and the guide has an About block with the credit and links.
- Not done: the myfspal-site part (nav item, `/diplofi/about` with JSON-LD, sitemap). That repository isn't attached to this session.

### WO-0.4 Telemetry v2 and the zero-request proof

- `src/analytics.ts`: a common block on every event (`app_version`, `build`, `platform`, `display`) and health events (timing, audio state, interruptions, late ticks, errors by code, WebGL, wake lock, updates). Definitions, deviations from the runbook schema and the GA4 dimensions to register: `docs/metrics.md`.
- `src/audio/engine.ts`: `onAudioState`, a count of scheduler ticks that ran late (`takeLateStats`), and `audioInfo()` for diagnostics. Nothing that schedules or sounds was changed.
- Test: `docs/v5/test-scripts/no-network.cjs` (`npm run test:no-network` after `npm run build`). It plays 60 s, changes station, and fails on any other-origin request or any Google tag or event code in the bundle. It fails as it should on a site build. It runs in `deploy.yml` as the `no-network` job, which the deploy now needs.
- `release/analytics.cjs` was updated for the common block: 28/28.

### WO-0.5 Keep screen awake

- `src/wakeLock.ts`, switch in Backdrop → Display (pref `keepAwake`, default off). It is hidden where the browser has no Screen Wake Lock.
- The lock is held only while playing, with the scene showing and the page visible. It is re-requested when the page comes back.
- While held, the scene shifts by a pixel every 3 minutes.
- A refusal is said once: "Your device declined to keep the screen on (Low Power Mode or a battery saver?)."
- Not done: the optional auto-on during a Drafting Sprint.
- Not verified on iOS hardware.

## Owner requests after Phase 0

### The Passport on the bar, and the stamp chip

- The bar has a Passport button (`btn-bar-passport`) between Mix and More. It shows as an icon below 1500 px, like the mini player button. On phones there's no room in the bar's second row, so the passport stays in More, which carries the dot.
- `src/ui/passportChip.ts`:
  - When a new entry stamp, city stamp or endorsement is earned, a chip at the bottom right says what it was for 7 s, for example "Admitted · The Chancery Desk", with "and one more · Diplomatic Passport" when several land together.
  - Then it goes. A dot stays on the button (on More and the menu entry on phones) until the passport is next opened.
  - On phones the chip shows at the top right, because the dispatch line fills the space above the bar.
- It stays quiet in these cases:
  - No sound, nothing about days in a row.
  - No chip with controls hidden, a panel or the guide open, or the mini player docked. The dot still shows.
  - A promotion keeps its own toast and only adds to the dot.
  - Stamps "ON FILE" from before dates were kept never count.
  - A browser with an existing record starts with everything seen.
- What's been seen is kept under `diplofi:passport-seen`. The passport record and `diplofi:v2` are untouched.
- Copy is a draft: "Admitted · {post}", "{City} · city stamp", "Endorsed · {stamp words}", "and one more".
- Test: `docs/v5/test-scripts/passport-chip.cjs` (dev server), 33/33. It also checks that no bar controls overlap at six viewports.

### Blog announcement

`docs/v5/BLOG-ANNOUNCEMENT-DRAFT.md`, for the owner to edit and post on the myFSpal blog.

## Far Station (WO-1.4: concept, then build steps 1 to 3)

`docs/v5/FAR-STATION-CONCEPT.md`, plus the "Far Station scene concepts" design canvas (an artifact, private to the owner).

The premise: the farthest embassy, an orbital post with a night watch. The doc gives three directions, the station parts, the events tied to the music, ten encounters, copy drafts, what it replaces and a build order. Owner decisions are listed at its end.

## Owner answers (18 Dec 2026)

1. Problem reports by email go to hello@myfspal.com. Done.
2. The GitHub repository is public with Issues on.
3. The owner registers the GA4 dimensions and turns on BigQuery.
4. `myfspal/myfspal-site` may be attached for the rest of WO-0.3.
5. The copy is approved.
6. Far Station: Direction A, The Ring.

## Far Station build, steps 1 to 3 (18 Dec 2026)

World 16, `farStation`. In the scene picker after Deep Field; no station opens on it yet (Space Ambient stays on Deep Field until the owner approves the look). Not in the What's new card or CHANGELOG yet, for the same reason.

- `src/visuals/glsl/farStation.ts`: the whole scene, analytic, no raymarching. The gas giant (bands, terminator, rim, the rings' shadow on it), the rings (the planet's soft shadow on them; they pass in front of and behind it), stars, dust, the old station far off, and the embassy: chancery ring with the window band, spokes, spindle and collars, comms mast and dish, consular dock with its green light, the Residence on a tether, Post One.
- `src/visuals/farStation.ts`: the CPU side, fixed clocks only (no random draws). The sun angle follows the time of day and Living sky. Sections light or dim the windows, a running sprint dims them, its last tenth brightens Post One, a finished sprint sends a cable from the dish, a break brings a shuttle in to the dock, Quiet hours put the windows out one by one over a minute (one stays on: the night watch). The mast beacon swells every 47 s, the hull glints once in six minutes, and a close pass comes every 17 minutes (never under reduced motion).
- Wiring: `renderer.fsSprintDone`, `fsSetQuiet`, `fsSetSection`, `fsSetBreak`, called from `main.ts` beside the other worlds' hooks. World 16 is sheltered (no weather overlay) and skyless.
- Not done yet: the horn call and unease (wait for WO-1.3; `u_fsD.x` is held at 0), encounters and the watch log (step 4), the Passport stamp copy, the default switch (step 5), and a frame-time check on a real Iris Xe (the container renders with SwiftShader, so its numbers mean nothing).
- Test: `node docs/v5/test-scripts/far-station.cjs [URL] [shotDir]` renders all four times of day at 1600x900 and 390x844 and checks the program builds with no console errors. smoke, gate and lazy now include world 16.

## Far Station: the Arrival Window (19 Dec 2026)

The owner's brief: the station seen from a shuttle on approach, through a modern window frame, with a smoked-glass notice board at the top and the pouch resting on the sill. The design rounds are on the "Far Station" design canvas (boards 5 to 7; board 6, "Frame and board", supersedes the classic frame on board 5). The copy is the owner's to review: board 7 lists every line.

- `src/visuals/glsl/farStation.ts`: the finer station (a bracing ring, six spokes with lights, a domed chancery with a lit band, radiator fins, a seamed outer wall with two rows of windows). `fsWindow` gives the window's metrics; `renderFarStation` draws the cabin (a satin graphite frame, its lit inner edge, one trim line, the cabin light along the sill, the glass's inner shadow) and the pouch, and `fsOutside` the old scene, now held still in the cabin's frame (the sway runs only with motion on). New uniform `u_fsE.x`: the share of the screen's height under the control bar, eased, so the sill and the pouch sit just above the bar (0 in Zen). The scene outside does not move when the bar comes and goes.
- `src/visuals/farStation.ts`: `setInset` and the eased `e` uniform. The renderer measures the bar four times a second on Far Station only (`fsMeasure`).
- `src/visuals/fsBoard.ts`: the notice board, a DOM element over the scene (as `pfNote.ts`). One whole line at a time, no scroll; priority encounter, then timer, then arrangement, then the 40 s rotation; any line holds at least 12 s, an event 20 s, up to three wait. A running sprint shows "ARRIVING IN N MIN" and its last tenth "FINAL APPROACH"; a finished sprint, the break, its end, a reset and Quiet hours have lines. Screen readers hear the timer, Quiet hours and encounter lines once. Reduced motion swaps lines without the fade; Quiet hours dim it to half. "WELCOME ABOARD" shows on every arrival at Far Station, not only the first (first-visit-only would need storage). `say(text)` is ready for the encounters (step 4).
- `src/styles/player.css`: the board's styles, and on Far Station the dark scrim behind the dispatch line now stops a third of the way across (the whole width less its right side on a phone) so the sill and the pouch stay visible. `components.ts` sets `body.world-far`.
- `main.ts` passes every timer change to `renderer.fsTimer`. The world subtitle is now "An embassy in orbit, from the shuttle window" (draft).
- Never on the board: a cable code, a share link, a pouch name or anything typed. The test checks every line for length, capitals only and no cable code.
- Test: `far-station.cjs` now also checks the board's lines and order on fixed steps (welcome, rotation, countdown, final approach, cable then hold, peak once, break end, reset, Quiet hours, same inputs give the same lines), its place at the top of the window on wide and phone screens, the half dim in Quiet hours, and that it leaves and returns with the world. With a shot directory it saves `far-wide-board.png` and `far-phone-board.png`.
- Still to do after the copy review: the encounters and their board lines, the Passport stamp and endorsement (step 4), the default switch with What's new and CHANGELOG (step 5), and the frame-time check on a real Iris Xe.


## Far Station: the grittier storm giant (19 Dec 2026)

The owner chose a darker, grittier planet ("a tad more dystopian and darker... a grittier scene") from the planet rounds on the design canvas (board 8 has the three detailed planets; board 9, "The storm giant, grittier", is the one built). All in `src/visuals/glsl/farStation.ts`:

- The planet: `fsBands` now draws drained rust, slate and bruised-grey bands that flow and curl into eddies where they meet, fine filaments along the shear, hazy poles, a great storm (a dark rust core inside a soot collar, a pale wake) with `fsOval`, and a string of small dirty-white ovals, under a harder, darker grade. The rim haze and the halo are a dull smog, not blue.
- Lightning in the storm on the night side: now and then a flash in one cloud cell, striking and fading; each cell keeps its own time so they never strobe together. It holds still under reduced motion (`u_fsC.z`).
- The rings: `fsRingDensity` adds fine ringlets (faded out below a pixel, with `fwidth`), a brighter middle ring, a faint inner ring, a thin outer gap and dusty clumps; the ring colour is sooty.
- The cabin: sodium-amber station and cabin lights, a dirtier galaxy and fewer stars; on the glass, smears that catch the light, grime at the edges and six long fixed scratches (skipped in low power); the frame worn and scuffed, dirtier at the foot; a fine film grain over everything (still under reduced motion).
- No new randomness: every new pattern comes from `hashI2` and noise on fixed inputs.
- The copy for the owner to edit is all in one file, `docs/v5/FAR-STATION-COPY.md`.

## Far Station: step 4, encounters, the watch log, the shadow and the stamps (19 Dec 2026)

The owner reviewed the copy (`docs/v5/FAR-STATION-COPY.md`, now marked with what was built and what is still draft) and asked for four more things: a shadow with haunting audio, lights on the planet, a diplomatic courier, and an extremely rare alien ship with an endorsement in a made-up language.

- Copy: the owner's board lines are in `FS_BOARD` (line 2 shortened to fit 44 characters; the test now allows `.` for "4.2"). The subtitle is unchanged (the owner's full stop left off, to match the others). `WORLDS[].view` (optional) replaces the welcome screen's "Tonight's view" phrase: Far Station's is "Embassy Far Station, Hardship Post on the Outer Rim".
- Dispatches: `FAR_STATION` in `src/dispatches.ts`, 14 lines from the owner; on Far Station about one in three of the lines not tied to the music or the hour comes from them, on any station. `DispatchContext.config` takes an optional `world`.
- `src/visuals/fsEncounters.ts` (new): `FsEncounters`, the clock (first at 3 to 5 minutes, then every 10 to 15, a shuffled bag, the pouch run first, CODEL and an unprompted cable once in three rounds, the moving box only with Postcards from the Pouch on), one seeded stream of its own ("FARS"). Kinds and copy in `FS_ENCOUNTERS` (watch log line, board line, the moment it is told, the reduced-motion pose). `FsLog`: the watch log, a DOM line in the glass's upper right corner under the board, eight seconds, read once by screen readers. A finished sprint on Far Station files and logs the cable home.
- The shader draws every encounter from `u_fsF` (kind, phase, seconds, fade): the pouch run, the courier on its tether, wheels up, the queue, the reception (`fsStation`), CODEL (every module lit), the aurora and the lights on the primary (`fsPlanet`), the ring glint (the ring), the comet, the old chancery passing close, the unidentified vessel and the moving box (`fsEncFar`), the craft (`fsEncNear`, in the station's frame).
- The shadow: `FsEncounters` starts it (first at 7 to 10 minutes, then every 16 to 24; never in Quiet hours or during an encounter; 44 s). `u_fsD.x` is now the light it takes (the scene loses up to 30%, the cabin light 45%) and `u_fsE.y` where it is; `fsShadowPass` draws its ring-shaped shadow across the planet. `renderer.fsOnShadow` hands it to `audio.fsShadow(sec)`.
- `src/audio/shadow.ts` (new): the shade (a crossfade of the whole mix into a low-passed copy of itself, between the analyser and the speakers; at rest exactly a gain of 1, so nothing changes) and the swell (a drone on the key note, a cluster a semitone and a tritone above, a sub, and a falling call through an echo, twice), through the master gain so volume, mute and pause apply. Pitches from `Sequencer.keyPc` (a read-only getter). No random draws; the composition is untouched, so a cable code still plays the same notes. The audit builds the bus and sequencer itself, so `audit:check` does not hear it. Level: the swell's body is about -24.5 dBFS at a master gain of 1, about 7.5 dB under Space Ambient's normal mix.
- Passport and encounters: `FAR_KINDS` (11 ids, `far:<kind>`) in `encounters.ts`; two very rare ones, `rare:oldStation` and `rare:alien` (Far Station's); on a rare hit the vessel is in the running one time in four (`ALIEN_ODDS`). Endorsements `farstation` (blue, the entry stamp, earned on the first arrival, with the toast "Embassy Far Station. Outer Rim. No POVs."), `postclosed` (grey, a new ink) and `alien` (violet, drawn by `passportView.alienLine` as glyphs; the chip says "in a script nobody here can read"). Note: adding eleven ids means "NOTHING FURTHER TO REPORT" (every encounter seen) now needs Far Station's too; anyone who has it keeps it.
- Test hooks: `renderer.fsForce(kind, at)`, `fsForceShadow()`, `fsEncounter`, `fsLogLine`. `far-station.cjs` checks the board lines, the ids, the clock's order over three hours, the shadow's arc and Quiet hours, the reduced-motion pose, the stamps, the watch log and board in the app, the log leaving with the world, and that the dispatches show on Far Station only.
- Not done: the optional tasking (it waits for step 5), the default switch, What's new and CHANGELOG (step 5), the frame-time check on a real Iris Xe (encounters add a few branches only when one is on), and a listen to the shadow on real speakers (levels were measured offline, not heard).

## Far Station: the answering light, and the alien log line (19 Dec 2026)

- The owner finished the unidentified vessel's log line: "Unidentified vessel, far off the ring plane. No flag, no manifest. RSO notified."
- The answering light (`answer`, kind 15, `rare:answer`), a third very rare encounter for Far Station, in the same draw as the old chancery (the vessel keeps its one-in-four). 48 s. Far across the system a pale point blinks back at our mast beacon, 1.2 s late, on the beacon's own rhythm (`u_time`, so the two stay in step); it gives three flashes of its own, then Post One flashes three back and the beacon swells with it (the beacon sits under the board's corner on wide screens, so Post One carries the reply), and it goes dark. Under reduced motion it glows steadily and fades. Drawn in `fsEncFar` (under the board on wide screens, upper left on a phone) and in `fsStation` (Post One and the beacon).
- Log line (approved): "Another post answered our beacon. Nobody knows whose." Board line (draft): "BEACON ANSWERED · ORIGIN UNKNOWN". Endorsement `answered` (green, draft): BEACON ANSWERED / ORIGIN UNKNOWN, "Another post blinked back at ours."
- `FAR_RARE` in `fsEncounters.ts` lists Far Station's very rare kinds; `feId` and `renderer.armRare` read it.

## Far Station: step 5, the default switch (19 Dec 2026)

The owner approved the answering light's board line and stamp, and asked for step 5.

- Space Ambient opens on Far Station (`GENRES.ambient.defaultWorld`, was `deepField`). Links always carry their scene (`sc`), so old links and saved mixes keep theirs; the music never depended on the scene, so every cable code plays the same notes. Dub Techno still opens on Deep Field; Deep Field and Orbital Horizon stay in the picker (decide on Orbital Horizon after 30 days of `diplofi_world` counts, as the concept says).
- "Postcards from the Pouch" now shows on Far Station on any station (the moving box drifts past there only with it on), as well as on Space Ambient's other space scenes.
- Tasking `farpost`, "Far Post Night Watch", "Deep work at the farthest post. Nobody calls." Space Ambient, Far Station at midnight, 90/15, under More taskings in "One long thought". The welcome screen keeps its four.
- Version 5.2.0: `package.json` and a new CHANGELOG section, whose first three lines are the "What's new" card (`src/changelog.json`, rebuilt by `npm run changelog`). README: seven endless scenes, Far Station first; the new tasking listed.
- Tests: `drift.cjs` now expects Space Ambient on Far Station and the switch shown on Far Station.
- Still open: the frame-time check on a real Iris Xe-class laptop (gate: at least 50 fps at the default resolution), and a listen to the shadow on real speakers.

## Far Station and Space Ambient: the owner's fixes (19 Dec 2026)

The owner listened and watched, and asked for these. Nothing here changes a cable code's notes; the drone in C sits an octave lower than before (see below).

- The shadow needs the sun. `FsEncounters.setSunlit` (the renderer passes `1 - u_fsD.w` each frame): one only starts while at least 85% of the sun reaches the station (otherwise it looks again in two minutes), and if night comes while one passes (a picked time of day) the light comes back over the last seven seconds at once and the music is told with `onShadow(-7)` (`engine.fsShadow(-n)` ends the shade over n seconds). `shadeSkip` carries the jump (moving `shadeT0` could make it negative, which means "none").
- Lights: the six rim lights breathe slowly (about nine seconds each, never in step), the mast beacon pulses about every six and a half seconds, the green consular light about every seven. Quick flashes are kept for events (the courier, CODEL, the pouch run's strobe and guide lights, the answering light, the cable home).
- The ring turns one way. Before, the hull's panels and windows moved one way and the spokes, their lights and the running lights the other. Now all sit at `angle - spin`. The near spokes are drawn after the spindle and hub (in front of them). The Residence's tether runs from the upper collar, and the consular dock sits on a boom slung under the ring from the spindle (`FS_DOCK_Y`, -0.30 in the station's frame): the ring turns over it, and nothing fixed hangs off the ring. The break shuttle, the queue and the relief ship moved down with the dock.
- The close pass was the station "rushing closer and fading back": its clock started at zero, so every visit opened with the station growing 35% in twelve seconds. Now it is first at 12 minutes, then every 25, over four minutes (90 s in, 60 held, 90 out), and 12% nearer.
- The pouch run (kind 1), the first encounter of a visit, was two coloured dots. Now a shuttle about three times the size, with a lit hull, a brass stripe and a lit cockpit, its engine on the way in, braking jets, steady navigation lights and a tail strobe, and three amber guide lights a side under Post One running toward the airlock, green on contact; then its lights go out and it stays docked dark.
- Space Ambient's drone: the pedal is C2 to B2 (`36 + key`), so the station's keys D to A sit where they did and C is at C2, not C3 (where the drone and its halo went thin and bright). `StationBarInfo.chapterBarsLeft` (new): a drone (and its solar wind) ends with its chapter plus an eight-second crossfade, its whole shape drawn in proportion. Before, the drone that starts the outro (always half a phrase) held at full level about 30 s into the next chapter, which may be in a new key.
- The stock shimmer (glass and bell) now also rings in the 7 s hall: `StationHooks.wet` (new) gives a wet-only input, the stock wet send as before plus the long hall's send, no dry.
- Tests: `far-station.cjs` adds no shadow at night, night mid-pass, and the close pass's timing.
- CHANGELOG: drafts under `[Unreleased]`, not a release (the version stays 5.2.0) until the owner approves the copy.
- Not done: the larger Space Ambient sound rebalance (sustained and gliding leads, arcs, no peak octave lift); it waits for these to be heard.

## Space Ambient: the sound rebalance (19 Dec 2026)

The owner: "not enough ethereal arcs or deep space sci-fi sounds; plenty of twangy high-pitched keyboards, which is good for some parts but cannot take the lead all the time." Nothing here draws from the composition's random streams, so a cable code plays the same notes; what changes is which instrument plays them, the peaks' register, and the station's own layers.

- Lead (`styles.ts`, `ambient.lead`): `weights: [3, 1, 1, 4, 1]` over spaceBrass, grand, glass, sine, bell (one draw picks the lead whatever the weights, so the melody's stream is unchanged); `dropTones: ['spaceBrass', 'sine']` (the peaks always have a sustained voice); `breakdownTones: ['sine', 'glass', 'grand', 'spaceBrass']` (its own seeded stream, per chapter: the struck keys get half the breakdowns); `peakOctave` gone and `noPeak2Lift: true` (the line stays under A5 in the peaks).
- The gliding voice (`stations/ambient.ts`, `playGlide`, through `StationHooks.tone` for the 'sine' tone on this station only): a sine with a detuned twin, a soft triangle and a quiet octave, low-passed; it slides from the previous note when that ended under three seconds ago (slower for wider leaps), or scoops up a whole tone into a fresh phrase; late, slow vibrato; long soft tail. A note that starts with another (the peak's harmony) does not slide. Trim `sine: -2.4` dB, matched with `--leads`: spaceBrass -18.8, grand -22.4, glass -18.8, sine -18.2, bell -19.0 dBFS (spread 4.2 dB; it was 4.4).
- Arcs (`playArc`): at bars 3 and 13 of a phrase, six times in ten (five in the breakdown), outside the intro and outro and not in a chapter's last four bars: a slow tone from one chord tone (C4 to B4) to another a fourth, fifth or octave away, rising (falling in the breakdown, and three times in ten elsewhere), over four bars, panned across, in the chords' long hall. About one every 80 seconds.
- The hull (`playHull`): pink noise through three narrow inharmonic resonances on the key (an octave over the drone's pedal), drifting a little, three bars; bar 7 of a phrase, one phrase in five, never in the intro. About once a chapter.
- Telemetry (`playTelemetry`): three to five soft tones a fourth apart (E5 to D#6), 0.34 s apart, in the lead's long hall, panned wide; bar 11 of a phrase in the grooves and the breakdown, one phrase in six. About once in two chapters.
- Placement: a hash of the bar plus a small number from the melody's seed (`seedOffset`), so each cable code places its arcs, hull and telemetry its own way, and always the same way.
- Fewer, lower sparkles: the stardust glints are C6 to B6 (were C7 to B7) and about half as many; the stock shimmer's register is D5 to E6 on this station (`StyleSpec.shimmerRange`, default C6 to D7 as before) and its tap is 3 dB down.
- Levels alone, before the mix (`AMBIENT_VOICES`, exported for scripts): the drone -24.3 dBFS RMS, an arc -32.4, the hull -36.8, telemetry -44.3 (peaks -35.8), a glide note -23.8. Whole mix over four minutes: the same as before within half a dB.
- Listening clips were rendered for the owner (four and five minutes, two cable codes, before and after) from the same offline path the audit uses.

## Lock-screen controls given back when paused (20 Dec 2026, version 5.2.1)

A listener reported that their phone kept starting DipLoFi on its own with no browser in view, and that only playing and pausing another app stopped it. The cause: after a pause, the page kept its silent `<audio>` anchor loaded and its media session handlers set, so it stayed the phone's "Now Playing" app. Connecting earbuds or a car, or pressing a headset button, sent it "play", and the `play` handler started the station.

`src/nowPlaying.ts` now holds the anchor and the media session (moved out of `main.ts`):

- Play takes the controls: it sets the anchor's source, the four action handlers and the metadata.
- Paused in view, the controls stay, so media keys on a laptop still work.
- Paused and hidden for `RELEASE_AFTER_MS` (two minutes), the page gives them back. It unloads the anchor (removes `src`, calls `load()`), sets the handlers to null, clears the metadata and sets `playbackState` to `'none'`. Lock-screen resume works within those two minutes.
- `pagehide` gives them back at once, and a tab closed mid-play counts as stopped.
- The next Play on the page takes them back.

Test: `node docs/v5/test-scripts/now-playing.cjs http://localhost:5173/` (9 checks, using Playwright's clock). The dev-only hook `window.__nowPlaying` is tree-shaken out of the build.

Only a real iPhone can confirm the fix. Play, pause, lock the phone, wait three minutes, then connect AirPods or a car: DipLoFi should not start, and Control Center should no longer show it.

## Version 5.2.2 (20 Dec 2026)

The owner's Far Station fixes (1a3bae3) and the Space Ambient sound rebalance (854574a) ship as 5.2.2. The `[Unreleased]` drafts became the 5.2.2 section, with Changed before Fixed as in earlier sections. A patch release keeps its feature release's news in front, so the What's new card shows 5.2.0's two Far Station lines, then the gliding-voice line. 5.3.0 is kept for the v5.3 polish runbook (`docs/v5/V5-3-POLISH-RUNBOOK.md`).

## What's new: Highlights, and the close button (20 Dec 2026, still 5.2.2)

- **Close button:** `#app` has `pointer-events: none` so the bare scene stays clickable, and the card never opted back in. Its X therefore did nothing, on desktop and on phones; on the welcome screen the click went to the landing overlay. The card now sets `pointer-events: auto`. update.cjs clicks the X for real (Playwright's click fails if anything lies over the button).
- **Highlights:** a CHANGELOG section may start with `### Highlights`. The card then shows exactly those lines (up to four), and the guide shows them first and then the rest without repeats (`cardNews()`, `guideNews()` in `src/version.ts`). The owner's choice for 5.2.2: the two 5.2.0 Far Station lines, the 5.2.1 lock-screen fix, and "Far Station made a bit more ominous."

## Version 5.3.0: the v5.3 polish runbook (20 Dec 2026)

Built from `docs/v5/V5-3-POLISH-RUNBOOK.md`, with three changes the owner agreed after listening to rendered clips:

- **Harmony:** no new chord palettes. Adding palettes to `theory.ts` changes `rng.pick` results, so existing cable codes would change chords. The colder sound comes from voicing instead: `openVoicing()` (root, fifth, ninth, the third an octave up) on Space Ambient's pads in the breakdown and groove B.
- **"By section":** each part of a chapter has its own life, on the same chords. The arp plays as a whisper (×0.3 gain, ×0.45 brightness) below the Drums threshold in grooveA, build, peak and peak2. The lead rests through the breakdown, and in the grooves speaks in 2–4 bar statements with 2–6 bar rests (`signalRest()`, an FNV hash of the code and the section's start, with no RNG draws). In `stations/ambient.ts`: a sub sine an octave under the pedal at each phrase; the beacon (two tones through a dotted-eighth ping-pong delay) at intro bar 3 and breakdown bars 1 and 6; the signal motif answering into groove B's rests; a Phrygian sigh (the fifth leaning to the flat sixth) at breakdown bar 2; telemetry only in the outro. The port schedules exactly the same oscillator events as the "by section" experiment, and Downtempo's events are unchanged.
- **Downtempo:** the post title is now "CODEL Inbound", the same as the tasking label, at the owner's request.

Also in 5.3.0:

- **Shadow leak (P0):** every node a Shadow makes is kept in a list and unplugged after it ends, or after a cut. Test: `node docs/v5/test-scripts/shadow-leak.cjs http://localhost:5173/` counts live connections through 3 full, 3 cut and 1 restarted Shadow (the old code left 124–164 behind).
- **Far Station, Cool Cosmic:** slate-blue, silver-teal and charcoal-indigo bands; a sapphire storm; an electric-cyan limb; pale silver rings with a sharper main gap and a crisp planet shadow; navigation lights drawn by `fsPin()` (a white-hot core of a pixel or two in a halo about half the old radius); panel seams and a cool sunlit rim on the deck, wall and spokes; half the glass haze and film grain; scratches moved to the corners of the glass. The windows, the pouch and the cabin light stay warm. At 30 fps (`CALM_WORLDS`).
- **Far Station behaviour:** the watch log re-places itself on resize. Under 480 px the notice board stays clear of the glass's rounded corners (`FS_FRAME.radius`), and lines break at " · " first (inline-block parts; `textContent` is unchanged). Item 6 (the dish flare during an encounter) was already right: `fsSprintDone` fires the dish before the encounter code runs.
- **Dispatch line:** hidden under 760 px while the drawer is open.
- **Scenes:** Cascade Valley's valley mist is a warped 2D field with a wandering top; Endless Range blends sky pixels that only just clear a far ridge toward it, and has a low-sun bloom; Tropical Coast's palm is a raked comb of tapering leaflets and its sun disc has a warmer core; Inbox Desk's Pings fade is 18 px; Night Train's ranges have less haze, and far village lights come on at dusk. orbitalHorizon (world 4) is untouched.
- **What's new:** the 5.3.0 card keeps 5.2.2's four Highlights.
- **Tests added to far-station.cjs:** the watch log moves on a resize, and Far Station's frame target is 33.3 ms.

## The shiny pass (20 Dec 2026, unreleased, PR 6)

A detail pass on Embassy Window, Neon Grid City, Rain Corridor and Far Station, merged on top of 5.3.0.

- **Far Station** keeps 5.3's cool grade, seams, sunlit rims and `fsPin()` lights. Additions: deck plating (`fsDeck`, shown at real screen sizes), cool planetshine on the hull's shadow side, an inner moon (`fsMoonPos`, about 17 minutes an orbit on `u_fsA.z`) that transits the giant and casts its shadow, a far crescent moon, coloured stars with a few glinting bright ones, violet dust lanes, a pale glow along the terminator, solar wings, a spindle lift, a work pod, the odd weld, a docking tug (every 150 s, never with the shuttle in) and a far convoy (every 200 s). Every new light uses `fsPin()`. Every period divides the 600 s clock wrap.
- **Rain Corridor** turns corners (`src/visuals/rcTurns.ts`; `u_rcTurn`, `u_rcFA`) and has a maglev line. **Embassy Window** reads Low Power from `u_pA.x`. **Neon Grid City** has no palms (the owner's call) and no tail-light streams.
