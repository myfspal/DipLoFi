# v3 handoff: start here

You are picking up the DipLoFi v3 work mid-flight. This note tells you what was decided, what is done, what is half-done, and how to check it. Read it fully before changing code.

## Where things stand

- **Branch:** `claude/eloquent-ride-xaq9hv`. Develop and push only here. Do not open a pull request unless the owner asks.
- **Owner's decisions (13 Dec 2026):** build design **Vision A, "Night Desk"**, and apply **all the verified bug fixes**. After that, build the two features the owner likes: the **Floating Mini Player** and the **Diplomatic Passport**.
- **Base:** every change is on top of commit `fc3eac4` (the app as it was) plus the docs commits up to `c544109`.

| Workstream | State | Merged into the branch as |
|---|---|---|
| Audio bug fixes | Running to completion when this note was written; see the Status log at the bottom for its final state | Commits named "PCS Packout: …", "Café Jazz: …", "Grand piano: …" |
| Rendering and lifecycle bug fixes | All 9 items committed; final checks may not have run (see Status log) | Commits named "The Residence: …", "8-Bit Quest opening: …", "Weather overlay: …", etc. |
| Night Desk redesign | **Paused, unfinished.** Committed as work in progress; may not build | One commit starting "Night Desk redesign: work in progress" |
| Mini Player, Passport | Not started | — |

## Read these, in this order

1. `PRODUCT.md`: who the product is for and its principles. Drafted from the README and **not yet confirmed by the owner**.
2. `docs/v3/CRITIQUE.md`: the design critique, findings F1 to F57. The redesign's checklist.
3. `docs/v3/visions/BRIEF.md` and the prototype `docs/v3/visions/a-night-desk/` (`index.html`, `style.css`, `app.js`; screenshots `docs/v3/screens/a-*.jpg`, contact sheet `docs/v3/vision-a-sheet.jpg`). This static prototype is the visual and structural spec. Its `?s=` query switches states: `arrive`, `playing`, `playing&rest=1`, `tune`, `tune&view=tasking`, `passport`, `mini`.
4. `docs/v3/SPEC-REVIEW.md`: which items of the external handoff spec are real, overstated or wrong, and what to skip.
5. `docs/v3/handoff/`: the original spec (`original-handoff-spec.md`) and the two verification reports it was checked against. **Where the spec and a report disagree, the report wins.** Paths under `/tmp/...` in the reports point to a scratch folder that no longer exists.

## Bug fixes: what was in scope

Audio (`src/audio/` only):
1. BUG-01 Packout silenced guitar notes: fix steps 1 and 2 only, random draws hoisted in their original order so every cable code plays the same notes. **Never apply step 3** (`cancelScheduledValues`): it can leave a note about 14 dB too loud.
2. BUG-08a Café Jazz main-thread stall on first play: spread its buffer rendering out.
3. BUG-08d: `working` flag in try/finally, also clear `current`.
4. BUG-09 applause bleed: only if small and safe.
5. BUG-10.1 Café Jazz / surf memory retention: only if safe.
6. BUG-10.6 dead code.

Rendering and lifecycle (`src/visuals/` and `src/ui/questIntro.ts` only):
1. BUG-03 Residence trays clipped (keep waiter 1's left bound at 0.05).
2. BUG-06 Space skipping the quest intro also paused music (capture-phase listener); Q replay on a focused slider.
3. BUG-07 stale pointer cursor on Visa Window.
4. BUG-04 8-Bit Woods: background-tab time now **pauses** the encounter wait instead of resetting it; switching into the world from another still starts fresh. This was a product decision taken on the owner's behalf; mention it to them.
5. BUG-02 overlay opacity: one renderer-owned alpha.
6. BUG-10.3 Rain Corridor recompile race.
7. BUG-10.5 dead shader line.
8. PERF-02: 30 fps cap for Visa Window, The Residence and Packout Day via `targetMs()`. **Not** via `HEAVY_WORLDS` (that also blurs Visa Window text).
9. Reduced motion: slow clocks ran at 0.4x; fixed to keep true time.

**Deliberately skipped, do not do:** BUG-05 (not a bug; the spec's `handleContextLost` change would break world switching), BUG-10.2 (unreachable), BUG-10.4 (adds phantom listening time to analytics), PERF-03, AUDIO-01 to AUDIO-05, BUG-08b/c/e.

## Night Desk redesign: the brief

Port the prototype to the real app. Files: `src/ui/components.ts`, `src/styles/index.css`, `src/main.ts`, `src/state.ts`, `index.html`, new files under `src/ui/` or `src/styles/`. Same palette (night `#090d14`/`#0b1018`, ink `#f4efe4`, brass `#d8b46a`/`#ecd08e`), same three bundled fonts, solid surfaces, no `backdrop-filter`. In priority order:

1. **Landing = the scene plus one question** (F1–F5, F10, F27, F53). One primary button, first in tab order, above the fold down to 320x568 and 844x390, labelled with what it plays ("Play Lo-Fi Study", "Resume Dub Techno"). Four featured taskings with blurbs visible, the rest behind "More taskings"; stations behind "or pick a station". Anything picked plays at once.
2. **Playing bar** (F11, F16, F17, F25, F26, F41, F50): station and post in full at 390px and 320px; tasking carried as a label; after about 6 s idle it dims to a slim resting line, wakes on any input; never rests with a panel open or focus inside; sprint countdown stays in the resting line.
3. **Stations surface opened from the station name** (F12, F13, F28, F31); "Sound" becomes the mixer (Energy, Journey, Atmosphere showing, the rest behind "Fine-tune"); "Save & share" section; Laptop saver easy to find (F45).
4. **Undo** for station change, random, reset and pouch delete; confirm before overwriting a saved mix (F14, F15, F35, F36).
5. **Legibility and touch:** 12px floor, muted text 4.5:1 over every scene, 44px targets under `pointer: coarse`, whole switch row toggles, focus ring distinct from selection (F18–F20, F29, F30, F52, F54–F57).
6. **Say what went wrong:** audio start failure, invalid cable code, unreadable share link (F32–F34).
7. Smaller items as time allows: F6–F8, F21–F24, F37, F38, F40, F42–F44, F49, F51.

Leave two exported, hidden-until-registered hook points: a mini-player "pop out" button in the playing bar and a "Passport" entry.

## The two features after that

- **Mini Player ("on TDY"):** Document Picture-in-Picture where supported (Chrome/Edge desktop), compact in-page fallback elsewhere. Shows station and post, play/pause, previous/next, mute, sprint countdown, "Return to post". Must work under the existing CSP (styles can be copied into the PiP window; no inline scripts). Mock: prototype `?s=mini`.
- **Diplomatic Passport:** local only, from existing prefs (`stationsHeard`, `lifetimeSprints`, milestones), the field log (`src/fieldLog.ts`) and cable-code cities (`DIPLOMATIC_POSTS` in `src/audio/prng.ts`). Bearer page with rank ladder (Third Secretary up to Ambassador Extraordinary and Plenipotentiary), entry stamps per station, date stamps per city, unheard stations as a "Bid list", endorsement stamps as inside jokes, "Burn bag: erase this passport". Mock: prototype `?s=passport`. **Drop the "Longest tour" streak stat**: the owner's spec says "zero streaks, zero nag". All stamp copy and rank thresholds are invented and **need the owner's approval**.

## Hard rules

- **Zero external runtime requests.** Production CSP is `default-src 'self'` (`vite.config.ts`). No CDNs, remote fonts or inline scripts.
- **Backwards compatibility:** old `#v=...` share hashes, both cable-code forms (`DUBLIN-3592`, `26-DUBLIN-3592`) and `localStorage` prefs under `diplofi:v2` must decode to the same mix. Add optional pref fields only; never rename or repurpose (the saved tasking is the optional `lastTasking` field). The other stored records are kept the same way: the Diplomatic Passport under its own key `diplofi:passport` (new fields optional; Burn bag erases only it) and the Deep Field field log under `diplofi:fieldlog:v1`. `night-desk/compat.cjs` checks the prefs, links and codes against the old app.
- **Analytics:** `__DIPLOFI_ANALYTICS__` must tree-shake away in the standalone build; never log cable codes, share hashes, pouch names or free text.
- Every keyboard shortcut, media keys, tab-title timer, Quiet hours, zen, field log, quest intro and the Esc ladder keep working. Keep element ids that `src/visuals/`, `src/audio/` or `questIntro.ts` look up.
- No new dependencies. No real flags, seals, agency or airline branding.
- Commit messages: plain description, no model names, ending with the attribution lines the session gives you.

## Checks before every push

```bash
npm ci
```

```bash
npm run build
```

```bash
npm run audit:check
```

- `npm run build` must pass (runs `tsc --noEmit`). `npm run audit:check` must pass after any audio change.
- All 15 world shaders compile and link in a real WebGL2 context, normal and Laptop saver variants (`visual/shaders.cjs`).
- Headless smoke run visiting every world: 0 `console.error`, 0 page errors, 0 requests to other origins (`visual/smoke.cjs <url> build`).
- These gates, the flows (`night-desk/flows.cjs`), compatibility (`night-desk/compat.cjs`) and the release checks (`release/*.cjs`) are scripts under `docs/v3/handoff/test-scripts/`, run with `node` against a dev server or a `vite preview`; they are not npm scripts.
- In this cloud container Playwright and Chromium are preinstalled (`require('playwright')`, no install). Launch args that give WebGL2 on the software renderer: `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --autoplay-policy=no-user-gesture-required`.
- Nobody has listened to any audio change. Audio evidence so far is traces and measurements only; ask the owner to listen to Packout and Café Jazz.

## Open questions for the owner

- Confirm `PRODUCT.md`.
- iOS "interrupted" auto-resume (hotfix list item 13): not done; it would restart playback by itself and needs a real iPhone to test.
- Settled and kept here for the record: BUG-04 pause semantics (keep the pause, 14 Dec); the glossary line "BCL: Briefing checklist" stays, the Inbox Desk's mail client stays, Passport ranks set (all 14 Dec).

## Backlog

Agreed with the owner, not scheduled: nothing at the moment. Done on 18 Dec 2026: the Poolside sprint payoff and bigger Neon Grid City beacons (see the Status log).

## Status log

Updated by the session that wrote this note as workers reported. If an entry says "unverified", rerun the checks above before building on it.

### 13 Dec 2026, about 22:00 UTC

**Merged into the branch** (merge commits `1723100`, `e076a67`, `69f7ad6`, no conflicts). `npm run build` passes on the merged code.

**Rendering fixes: all 9 items done** (`7b48f3d` … `254c3e6`). Verified by the worker on the dev server, software renderer:
- 17 programs (15 worlds, the Rain Corridor Laptop saver variant, the blit) compile, link and draw with empty info logs.
- Smoke run of all 15 worlds, normal and Laptop saver: 0 `console.error`, 0 page errors, 0 other-origin requests.
- Trays whole at Golden. Space/Enter skip the intro without pausing; Q works on a focused slider. Cursor reset. Encounter wait survives a hidden tab plus a 300 s clock jump and resets on a world switch. Overlay fallback visible after context loss on Inbox Desk, Visa Window and Study Window. Rain Corridor toggle ends on the right variant in 5 patterns. 30 fps cap measured on worlds 11/13/14. Reduced-motion clocks went from 0.400x to 1.000x.
- **Not verified:** a smoke run against the production build (`vite preview`); real-GPU behaviour; Firefox and Safari for the key swallow; the last one-line change in `freshVisit()` (`uni[3] = 0`) was covered only by build and smoke.
- Side effect to know: leaving Inbox Desk, weather now fades back in over about 2.5 s instead of 0.9 s.
- Scripts: `docs/v3/handoff/test-scripts/visual/` (a dev server on port 5182, or `BASE=`; `lib.cjs` `hook()` grabs the live renderer and only works on the dev server). `smoke.cjs <url> build` runs the production smoke.

**Night Desk redesign: paused, all 7 areas written, almost nothing tested** (`bc9e98e`). Build passes. One smoke run (landing, Tune in, stations sheet, taskings tab, Mix) at 1440x900, 1366x768, 390x844, 320x568 and 844x390: 0 errors, 0 other-origin requests.
- **Treat every F-number as written but untested.** Screenshots looked right for landing, stations and Mix at 1440x900 and 390x844 only.
- Small items: F6 and F37 written; F7, F8, F21–F24, F38, F40, F42–F44, F49, F51 not audited, assume not done.
- **Next steps, in order:** fix `PANEL_COVERS_BAR` in `src/ui/components.ts` (says `max-width: 640px`; must be `(max-width: 760px), (max-height: 520px)` to match the CSS). Then run every flow in the redesign brief by mouse and keyboard; the old-app `#v=` hash and `diplofi:v2` prefs compatibility check against `c544109`; contrast and 44px target measurements; production build under CSP (`vite preview`), no inline scripts, analytics tree-shaken; final screenshots.
- Text under 12px remains in `src/styles/fieldLog.css` (0.74, 0.68, 0.66 rem).
- `src/ui/icons.ts` gained `chevUp`, `chevDown`, `more`, `calendar`, `popOut`, `passport`.
- New files: `src/ui/markup.ts`, `src/ui/roving.ts`, `src/ui/rest.ts`, `src/styles/landing.css`, `src/styles/player.css`, `src/styles/panels.css`. `components.ts` and `index.css` fully rewritten.
- `.hud-top` no longer exists; `questIntro.ts` falls back to 0 for it (untested).
- New optional pref `lastTasking`; nothing renamed.
- **Hook points for the features:** `DipLoFiUI.registerPopOut(handler | null, label = 'Mini player')` shows `#btn-popout` in the playing bar; `DipLoFiUI.registerPassport(handler | null, label, sub)` shows `#btn-passport` in the More menu (`#more-menu`). Both in `src/ui/components.ts`, markup in `src/ui/markup.ts`.
- Departures from the prototype: four featured tasking cards instead of three pills; resting line not interactive; toast top centre; focus ring ivory not brass; stations sheet has three tabs including saved mixes; the drawer keeps tabs (Mix, Backdrop, Sprint); resting only while playing.
- **Owner decided (13 Dec):** of the F6 tasking renames, keep only "CODEL Inbound" (was "Surprise CODEL"). "National Day Reception" and "PCS Packout" keep their original names; already restored in `src/state.ts`. Do not rename them again; the F6 name clash stays as is. Still to confirm with the owner: the glossary line "BCL: Briefing checklist".
- Scripts: `docs/v3/handoff/test-scripts/night-desk/` (`lib.cjs` Playwright helpers, `first.cjs` smoke).

**Audio fixes: still running when this entry was written.** Merged so far: BUG-01 (`4b10426`), BUG-10.6 (`3fc2d1a`), BUG-08d (`c26421f`), BUG-08a (`eb0e537`). Not yet done or not yet reported: BUG-09, BUG-10.1, and the worker's final checks (build, audit, 30 s playback of Packout and Café Jazz). Until a later entry says otherwise, treat the audio commits as unverified.

### 13 Dec 2026, later

`npm run audit:check` passes on the merged branch at `69f7ad6` (it includes the first four audio commits): "All levels within tolerance; nothing on the ceiling." That checks levels only. The audio items are otherwise still unverified until a later entry says so.

### 13 Dec 2026, audio finished (later session)

**Audio fixes: all six items now on the branch.** Added BUG-10.1 (`f34180e`, `instruments.ts`: the bed left behind is dropped when its loops stop, if the other bed is in use) and BUG-09 in its small form (`ed6a884`, `jazz.ts`: glasses are queued and handed to the room a sixteenth ahead like the claps, same random draws in the same order; the room level follows the slider from `currentTime` on a live context). The bus interface and the persistent room graph are untouched; up to about 0.4 s of claps can still sound past a station switch, as before.

Verified on the dev server at the commit with both changes:
- `npm run build` passes.
- `npm run audit:check`: "All levels within tolerance; nothing on the ceiling." (29 min run.)
- 30 s headless playback (`test-scripts/audio/playback.cjs packout jazz`): PCS Packout and Café Jazz both play, output above -60 dBFS RMS in every one of the 30 seconds, 0 `console.error`, 0 page errors, 0 other-origin requests.
- `test-scripts/audio/crowd.cjs`: Café Jazz with Café murmur 45 s, café/surf flipped three times, back to café, next station: 0 errors, sound throughout.

**Not verified:** that a glass or applause actually fell during the crowd run (rare by design); the memory saving of BUG-10.1 (no way to measure buffer retention from the page; checked by reading); nobody has listened. Long main-thread tasks of up to 1.6 s were seen during playback on SwiftShader while the audit ran beside it; not attributed to audio or to the scene. **Ask the owner to listen to Packout and Café Jazz.**

### 13 Dec 2026, audio reconciled

Two audio workers ended up covering the same ground. The branch keeps the later session's BUG-09 (`ed6a884`) and BUG-10.1 (`f34180e`). The first worker's versions of those two (`214f630`, `d15fe63`) were **not** merged, to avoid applying each fix twice. Added from the first worker: two refinements to the Café Jazz first-play fix (`a538f83` orders the background rendering by what the tune needs first; `1cd1912` runs the first four bars, not only the first, before a piece starts).

Measured by that worker, longest main-thread task after context creation, 6 cable codes: 14.9 to 22.1 ms at 1x CPU (before 26.6 to 86.2) and 45 to 56 ms at 4x throttle (before 108 to 314). Trade-off: the first bar starts 70 to 177 ms later at 1x. Sound is unchanged offline (identical hash in the Node mock). Packout notes: 310 silenced notes before, 0 after, across 8 cable codes and 3 chapters.

Checked on the combination: `npm run build` passes; `playback.cjs packout jazz` on a dev server: both play for 30 s, 0 console errors, 0 page errors, 0 other-origin requests, 0 silent seconds. **Not re-run on the combination:** `npm run audit:check` (it passed on each side separately; takes about 29 min). Nobody has listened.

### 13 Dec 2026, Night Desk flows checked (later session)

`28e0684`: `PANEL_COVERS_BAR` fixed (bar under a panel is now inert from 641 to 760px, measured at 641 and 700). Found and fixed while testing: the resting bar woke by itself at every section change (seen 4 times in 80 s idle; now 0); at 844x390 the volume control overlapped the next-station button; in short landscape the stations panel stayed 18px low after entry (a specificity clash) and a toast covered its tabs; on desktops about 700px tall the panel reached the top and a toast covered its tabs; a few touch targets were 41–43px wide.

Verified on the dev server, headless Chromium, SwiftShader: `test-scripts/night-desk/flows.cjs`, **454/454 checks** at 1440x900, 1366x768, 390x844, 320x568 and 844x390 (touch emulated below 900px wide). It covers, by mouse and by keyboard: primary button above the fold, first in tab order and saying what it plays; four featured taskings with blurbs; More taskings / pick a station / Today's mix / Surprise me all play at once; tasking label in the bar; station and post unclipped for six long names; no overlapping bar controls; resting after 6 s, waking on pointer and key, never with focus in the bar or a panel open, sprint countdown in the resting line and tab title; zen keeps the countdown; stations panel from the station name (focus on the playing station, arrows, Enter, Esc returns focus); Mix shows Energy/Journey/Atmosphere with the rest behind Fine-tune, Save & share; Laptop saver first in Backdrop and in More; whole switch row toggles; More menu and guide by keyboard; Undo for station change, Surprise, reset and pouch delete, Z undo/redo; confirm before overwriting a saved mix; invalid cable code, unreadable link and failed audio start all say so; both cable-code forms; shortcuts Space, digits, Shift+digit, M, arrows, N; 44px targets on touch; 12px type floor; focus ring distinct from selection; 0 console errors and 0 other-origin requests.

`test-scripts/night-desk/compat.cjs` against the old app at `c544109` on a second dev server: 48 old hashes (every station, three codes each, sliders, locks, worlds) decode to identical configs; both cable-code forms sanitise identically; three old links open as the right station and code; an old `diplofi:v2` (volume, pouch, milestones, stations heard, lifetime sprints) loads to identical values, resumes, keeps volume and lists the saved mix. All pass.

Behaviour to know: after entry, picking a station leaves the stations panel open (to audition the next one); on the welcome screen a pick closes it.

**Not yet verified at this point:** contrast over every scene, production build under the CSP, real touch devices, screen readers, Firefox and Safari.

### 14 Dec 2026, contrast, production build and smoke run (later session)

Pushing this session's work was rejected once, because the other session had pushed the audio reconciliation above (`6f0264f`, `82ff820`, `3c604d1`). Merged in `b599fdb`, no force-push. **`npm run audit:check` re-run on the merged code: "All levels within tolerance; nothing on the ceiling."**

Contrast (`test-scripts/night-desk/contrast.cjs`): every text element on the welcome screen, the playing bar and the resting line, measured over every world at every time of day (15 worlds × 4 times = 60 scenes, 1860 samples per viewport), WCAG ratio of the composited text colour against the 95th-percentile-brightest background pixel under it with all text hidden. Found: the welcome tagline fell to 3.8:1 over the Inbox Desk at golden hour at 1440x900, and to 2.0:1 on a phone (the words start at the top there, above the scrim). Fixed in `1844bd6` (the scrim holds darker behind the line; on narrow screens it reaches the top). **After the fix: 1860/1860 at 1440x900 and 1860/1860 at 390x844**; tagline minimum 6.65:1 and 10.59:1. Not measured: the other three viewports, panel text (solid surfaces, checked by token), focus rings.

Production build (`npm run build`, then `vite preview`, CSP meta in place):
- `test-scripts/visual/smoke.js` (run as a `.cjs` copy, since the package is ESM): all 15 worlds become active in normal and in Laptop saver, 30/30; **0 console errors (so 0 CSP refusals), 0 page errors, 0 other-origin requests, 0 failed requests**. Only warnings: SwiftShader's "GPU stall due to ReadPixels".
- `flows.cjs` against the preview: **454/454** at all five viewports, 0 console errors, 0 other-origin requests.
- Static: the standalone bundle has no analytics markers and no http(s) URLs; a `DIPLOFI_ANALYTICS=site` build does have them, so the check is real. 0 inline scripts in `dist/index.html`.

Touch targets: covered by `flows.cjs` (44px under a coarse pointer, emulated). Final screenshots: `docs/v3/screens/built/night-desk-<viewport>.jpg` (welcome, playing, stations, Mix at each of the five viewports, from the production build).

**Still not verified:** real touch devices, Firefox, Safari, screen readers, a real GPU. Nobody has listened to the audio.

### 14 Dec 2026, Mini player and Passport built (later session)

`d4a4f96` and the commit after it: the Mini player on `registerPopOut` and the Diplomatic Passport on `registerPassport`, wired in `src/ui/extras.ts` (two lines in `main.ts`). The Passport keeps its record under its **own key, `diplofi:passport`**, never inside `diplofi:v2`, so old prefs are untouched and Burn bag erases only the passport. No streaks anywhere. **All Passport copy and the rank thresholds are drafts: see `docs/v3/PASSPORT-DRAFT.md`, waiting for the owner.** Decisions taken and open to change: endorsements arrive silently (no toast); a promotion is mentioned once in a toast (the draft's open question); the Mini player button is not offered in the bar at 760px and narrower (no room, and phones have no floating window).

Found and fixed while testing: Tab could leave the Passport dialog; at widths where Burn bag sits at the foot, its question focused a hidden copy of Keep it; Close and Burn bag were 40px under touch; on closing the docked Mini player at a width where its button is hidden, focus was lost (now Play); R&R was judged from the last countdown tick, so a tab in the background (ticking once a minute) would never earn it (now judged by the break's end time).

Verified, headless Chromium (SwiftShader), on the dev server **and on the production build under the CSP** (`vite preview`):
- `test-scripts/extras/extras.cjs`: Passport **115/115** at the five viewports (More menu entry by mouse and keyboard, modal with app inert, focus on Close, Tab held inside, M and H paused behind it, Esc ladder: question first then dialog, focus back on More, Space works again after; Burn bag asks, Keep it keeps, Burn it erases the record and leaves `diplofi:v2` alone; no streak wording; ON FILE stamps; no sideways scroll; 12px type floor; 44px targets on touch). Record **15/15** on dev (seeded from old prefs; city and code stamped; time counted while playing and not while muted; CANCELLED, CLEARED, OVERTAKEN, CURTAILED, HANDSHAKE for a shared link, HOME LEAVE after 40 days away; nothing added to `diplofi:v2`). Mini player **48/48**: Document PiP window opens with the page's styles, play/pause and Space from the window, fits 340x150 and folds into the 56px strip, Return to post closes it; without PiP it docks at 1440x900, 844x390 and 390x844, bar put away, next/pause/mute/sprint countdown from the dock, Return to post restores the bar and focus. 0 console errors (so 0 CSP refusals) and 0 other-origin requests throughout.
- `test-scripts/extras/slow.cjs` (dev server; a jumping fake clock and the record class itself): R&R after a whole break and not after one switched by hand; minutes filed in the local hour; HARDSHIP at exactly 10 h after midnight; LANGUAGE-QUALIFIED at 3 h; every rank threshold; the promotion toast once at 8 h; no endorsement toasts. **11/11.**
- `flows.cjs` with both features in: **454/454** on the production build at all five viewports.
- Screenshots: `docs/v3/screens/built/passport-*.jpg`, `mini-*.jpg`.

**Not verified:** a real Document PiP window (headless draws it at page size; the 340x150 and strip layouts were checked by resizing it), the window's own focus behaviour on a real desktop, Language Study earned end to end through the tasking (checked on the record and by reading the wiring), Firefox and Safari (no PiP there: the dock is what they get), screen readers, real touch devices.

### 14 Dec 2026, Night Differential (later session)

Owner's decision: the Hardship endorsement is now **NIGHT DIFFERENTIAL** (stamp in two lines, "NIGHT / DIFFERENTIAL"; note unchanged: "Ten hours between midnight and five."). Its id in the record is `night` (was `hardship`; nothing had shipped, so no stored record needs it). The dispatch lines that joke about a hardship differential are unrelated and unchanged. Verified: `npm run build`; `slow.cjs` 11/11 on the dev server (earned at exactly 10 h after midnight); the stamp renders in the Passport (checked by screenshot). The rest of the Passport copy and the thresholds still wait for the owner.

### 14 Dec 2026, owner's Passport wording (later session)

Owner's decisions: keep the promotion toast, worded "Promoted to <rank>. Senate confirms."; keep HOME LEAVE (it is funny), but nothing may encourage going away, so it stays silent and is never listed before it is earned (as built); LANGUAGE-QUALIFIED 3/3 becomes **LANGUAGE DESIGNATED 3i**. Verified: `npm run build`; `slow.cjs` 11/11 on the dev server, including the new toast text; both stamps render (screenshot). Still waiting for the owner: the rank thresholds and the rest of the Passport copy.

### 14 Dec 2026, top ranks; open questions settled (later session)

Owner's decisions: four ranks above Ambassador, **Assistant Secretary 650 h, Under Secretary 1000 h, Deputy Secretary 1500 h, Secretary of State 2200 h** (the owner named the ranks; the hours keep the ladder's rough 1.5x steps, about three years at two hours a day to the top). The Inbox Desk's mail client is clearly fake and stays. The glossary line "BCL: Briefing checklist" stays. Burn bag must confirm first: it already does ("Burn this passport? … Burn it / Keep it", focus on Keep it, Esc backs out), screenshot `docs/v3/screens/built/passport-burn-confirm.jpg`.

Verified: `npm run build`; `slow.cjs` 11/11 with every threshold, including 649/650, 2199/2200 and 9000 h; the rank field shows the long names unclipped at 1440x900 and 390x844 ("Next: Assistant Secretary at 650 h", and "The top of the ladder" at Secretary of State), `docs/v3/screens/built/passport-top-ranks.jpg`.

Still open: confirm `PRODUCT.md`; BUG-04 pause semantics; nobody has listened to the audio fixes.

### 14 Dec 2026, master plan and runbook reviewed (later session)

The owner uploaded a newer, larger version of the external spec ("Master Review, Decision Sheet & AI Coding-Agent Runbook", new ids BUG-UI / BUG-AUD / BUG-VIS / MUS / FEAT). Checked against `fc3eac4` and this branch: **`docs/v3/RUNBOOK-REVIEW.md`** lists what is already done, what not to do, the real open defects that need no decision, and decision points DP-1 to DP-15 with recommendations. Biggest finding: many music items would change what existing cable codes play (DP-1). Part V's roster conflicts with the owner's 13 Dec tasking decisions. Part VI's "zero overlap" claim is false. Nothing under `src/` was changed. Verified by reading both commits, computing the numbers, and live checks in headless Chromium (Zen hit-test, landing keys, scene renders); nobody listened. Waiting for the owner's answers before any of it is built.


### 14 Dec 2026, owner's answers to DP-1 to DP-15 (later session)

All fifteen decision points answered; recorded under "Owner's decisions" in `docs/v3/RUNBOOK-REVIEW.md`. The ones that differ from the recommendations: the music may change before release, with a release-notes line (DP-1), so the Café Jazz form goes in now (DP-7); Inbox Desk stays non-interactive but draws all the overwhelming elements (DP-9); worlds without a visible sky lose the Weather option (DP-11f); no zen volume toasts (DP-11g); Handover thins Jazz and Packout (DP-11h); Packout labels and the Visa rope are fixed too (DP-12). New: encounter stamps, rare encounters, a "Stamps n of N" page with blank slots, and a Passport transfer code. Nothing under `src/` changed in this step; nothing built or tested.

### 14 Dec 2026, Step 1 fixes, new logo, shader stripping (later session)

**Done and pushed:** Quiet Hours pause and cancel rules (DP-4, `fab2828`); audio near-misses that need no decision: chiptune blend by station trim, no peak crash or fills on Beatless, tempo-scaled delay, Café Jazz voices behind solos, Packout humming in the peak (`92e561a`); scene fixes: Residence pianist and guests' second arms, varied Packout labels, Visa rope depth, 8-Bit Woods ferry and toll, Drafts count (`cfc1ad6`); source-available LICENSE draft (`f1c6e98`, **wording still to be shown to the owner**); the owner's globe-and-wave DipLoFi mark on the Passport cover and the Visa Line mug (`9353f16`); shader comments stripped at build time, DP-13 (main bundle 976.6 kB to 884.6 kB).
- **Verified:** `npm run build`; `quiet.cjs` 21/21 on dev; `flows.cjs` 454/454 against a frozen production build of the Step 1 code; `compat.cjs` all passed (old links, cable codes, old prefs, old saved mix against `c544109`); chiptune arpeggio level at 40% measured on 13 stations (-39 to -49 dB, with the lead stubbed); all 15 worlds compile and render from the stripped build with no console errors; screenshots looked at for the pianist, rope, Packout labels, mug and Passport cover.
- **Not verified:** `npm run audit:check` was still running at push time (4 of 13 stations checked, no failures yet); the 8-Bit Woods ferry and toll changes were not rendered; nobody listened to the audio.
- **In the working tree, not committed:** Step 2 (on-call link flag `oc:1`, tasking cadences, Rain-only wetness, ↓ no longer unmutes, daily mix respects a pinned backdrop, drums auto-raise, Weather hidden on Orbital Horizon and Deep Field).

### 14 Dec 2026, Step 2 decisions and first music changes (later session)

**Step 2 done** (`b6f6bf5`, `cb47621`): Staffer on Duty in links (`oc:1`) with a switch on Tropical Coast; tasking cadences (set when idle, kept while a sprint runs); Rain-only wetness; ↓ keeps mute; Today's mix keeps a pinned backdrop; drums raise to 55% with a picked pattern; Weather hidden on Orbital Horizon and Deep Field; Chiptune slider hidden on Café Jazz and Packout, arpeggio from 0%; Journey below 5% a steady loop on every station; Handover thins Café Jazz and Packout.
- **Verified:** `npm run build`; `release/step2.cjs` 30/30 and `quiet.cjs` 21/21 on dev; `flows.cjs` 454/454 against a frozen production build; `compat.cjs` all passed (it now accepts fields added since the old app at their defaults: `onCall: false`); steady loop measured on all 15 stations over two chapters (only groove A/B, no fills, zero layer spread); Handover measured (Café Jazz walking bars 17 to 0, Packout scheduled notes 166 to 118); wet glass only with the Rain atmosphere (screenshots).
- **Music changes under DP-1, committed with targeted checks only:** Café Jazz combo form (`9d57f38`; whole tunes scheduled and the band's log read: roles in order, one ending, fours only in the fours; about 5 min for a 32-bar tune at default, 6.5 at Journey 60%+, 4 for a blues, 5 for a ballad); default-mix near-misses (`4ec99fa`: 8-Bit Quest tier 4, Zen tier 3, Lo-Fi and Bossa strings at the peaks); Zen and Ambient two-phrase grooves and peaks, and a first intro of about 16 s on the five slow stations (`22eb519`).
- **Not verified:** the audio audit (running against a frozen copy of `cb47621`; 4 of 16 stations done, no failures yet); flows and compat after the music commits; nobody listened. `docs/v3/RELEASE-NOTES.md` is a draft for the owner.

### 14 Dec 2026, rest of the music, audio only, the hallway knock (later session)

**Committed:** MUS-04 (`b90ffd0`: Dub motif fills every 4-bar group, more Dub and Garage progressions, Packout moves to related keys); MUS-05.2 (`16b93d4`: ghost-snare turnarounds inside long peaks, second peak plays the grid the other way round; none on Dub or Ambient); BUG-AUD-05 (`ebd777b`: the beat lock no longer moves the chords); a chiptune case in `scripts/audio-audit.cjs --check` (`c432d14`); FEAT-03 Audio only (`f726f89`); FEAT-04 the hallway knock, `D` plus a Mini Player duck button (`d8b0205`).
- **Verified:** the Step 2 audio audit on a frozen `cb47621` passed (all 16 stations within ±3 dB, nothing on the ceiling); on a frozen build of `c432d14` `flows.cjs` 454/454 and `compat.cjs` all passed, and on a frozen dev copy of it `step2.cjs` 30/30 and `quiet.cjs` 21/21; `release/audioonly.cjs` 22/22 (no frames, no WebGL context when on at load, kept across a reload, the scene back when off; screenshot looked at); `release/duck.cjs` 20/20 (the master level read back at the duck level and back up; volume keys and slider end it; the Mini Player button); `npm run build` at `d8b0205`. MUS-04, MUS-05.2 and BUG-AUD-05 by targeted scripts only (motif coverage, keys across 12 chapters × 4 seeds, turn bars per chapter, chord palettes the same in 288/288 chapters).
- **Audio audit on the music commits (frozen `c432d14`), finished later:** passed. All 16 stations within ±3 dB of every target (largest +1.6, Café Jazz vocals), default mixes −18.1 to −14.1 dBFS, nothing on the ceiling; the chiptune effect at 50 % moves a default mix by −0.6 to +0.8 dB, and nothing clips with it and every slider at 100 %.
- **Not verified:** flows and compat after FEAT-03 and FEAT-04; Audio only and the duck in a real Document Picture-in-Picture window (headless has none, so the tests use the in-page dock); nobody listened.
- **Note for test runs:** the dev-module tests (`step2`, `quiet`, `duck`) need a dev server that has not hot-reloaded `state.ts`, or the test's import gets a different copy of the store. Start a fresh one.
- **Copy for the owner (drafts):** the Audio only card and menu text, the duck toasts, and an assessment of the whisper lines (given in chat: lines that are false on some stations, jokes that do not land, repeats, and four intro lines that never show).

### 14 Dec 2026, whisper lines (later session)

**Committed** (`7632a64`): the owner's line edits, and lines that were only sometimes true now show only when they hold (kit, drop, bass first, sprint running, rain sound, felt voice); plainly false lines rewritten or removed.
- **Verified:** `tsc`; several thousand draws from the real module per station and mix: no kit lines on Felt Piano, Zen or a drumless mix, no drop lines on the seven stations without one, sprint lines only while a sprint runs, the softball line only with the rain sound, the felt-hammer lines only on the felt voice; none of the removed lines drawn in 4,000 tries.
- **Not verified:** flows and compat after this change (no test reads the line's text). The rewritten wordings (theremin → bassline, soloist, drummer, "The changes keep moving", "The tempo has not", the noise-complaints notice, "until the end of this sprint") are drafts for the owner.

### 14 Dec 2026, encounters, rare visits, Passport, analytics pass (later session)

**Committed:** owner's encounter answers, a contributions clause in the LICENSE draft, the first Above the Weather chapter at about 20 min (`89f1d70`); 8-Bit Woods tea cart, fallen log, seal re-press, the horse-and-carriage procession (the courier waits) and the inn delivery, plus the rare roll on load: 1 in 25 loads arms one very rare visit not yet seen (`68551a7`); Endless Range launch by day or night and fireworks at night, in the regular rotation, first at 4 to 7 min then every 9 to 14, none in rain or with reduced motion (`7c5443d`); the courier in the Visa Window queue (`3d526ab`) and the Rain Corridor neon motorcade (`2eb5e7e`), both very rare; the carrier pigeon's pixel text box (in `68551a7`). Passport (`c460f02`): eight new endorsements, unearned ones as identical blank spaces with "n of 17" in the heading, and Copy passport / Restore passport (a one-line code; restoring merges, the higher hours and every stamp with its earlier date; the code leaves out the passport number because it is a cable code). Mini Player fix (`c8d2854`): since the duck button, Return to post ran past the edge of the 340px window and the dock; it now sits in the top corner.
- **Verified:** `npm run build` at each commit; `release/encounters.cjs` 27/27 (roll odds, seen-list, damaged records, each rare visit reported once, the `?rare=` override gone from `dist`); `release/passport-move.cjs` 29/29 (blank spaces, copy, a cut-short code refused, merge, Esc order, encounter endorsements); `extras/extras.cjs` 178/178 after the Mini Player fix (177/178 before: the fit check caught it); `flows.cjs` 454/454 against a production build of `2eb5e7e`; `compat.cjs` all passed (it now accepts `audioOnly: false`); screenshots looked at for the carriage, seal, pigeon box, launch, fireworks, courier walking and standing, the motorcade above and below, the Passport and the Mini Player.
- **Google Analytics final pass:** code reviewed, no bugs found; the standalone build has no analytics code; `release/analytics.cjs` 27/27 against a site build with a stub tag (no event before play, settings counted only once settled, link opens counted as such, five-minute listening pings and the remainder on pause, no codes, hashes, pouch names or free text in any parameter, no other-origin requests). Live site checked with every `/mfpgt/` request blocked: CSP and its script hash match the inline snippet, consent defaults to denied with `ga-disable` until granted, `page_location` carries no hash. GA4 leaves out the fragment anyway. The live site runs an older build. Not counted, for the owner to decide: Audio only and the duck.
- **Not verified:** flows after `c460f02` (compat on dev at `c460f02`: all passed); the rare visits in a real 1-in-25 load (forced in tests); the Rain Corridor motorcade and fireworks on a phone GPU; nobody listened.
- **Drafts for the owner:** Woods ticker lines, pigeon messages, the eight endorsement names and notes, the Copy/Restore passport copy, the release-notes "New" section.

### 14 Dec 2026, Inbox Desk overwhelm, new desk lines, space strays (later session)

**Committed:** DP-9 (`fe2f568`): around the Inbox Desk story, on listening time, an Agenda reminder over the Pings every 3 to 5 min that snoozes itself ("Snoozed. Courage."; the cybersecurity refresher keeps coming back), a notice strip over the mail list every 4 to 6 min (VPN, update, avocados, badge), a battery that drains 1% a listening minute to 12%, then charges from the step-down transformer, a search box per chapter, and steam from the mug; drawn as the invented desktop, no clicks, still under reduced motion, no reminder card on phones. A new cable code now moves the day to its own chapter, and a jump to a chapter lands in it (fixed an off-by-rounding that left the sticky note a chapter behind). DP-15 lines: the SF-702 ping, the DPO package mail, and dispatches for the transformer (two), SF-702, Fly America (two), the DPO box and the SCIF phone locker. Space strays (`444b169`): the mug and the transformer in Orbital Horizon and Deep Field.
- **Verified:** `npm run build`; `release/inbox.cjs` 28/28 (no clicks, chapter search, reseed by code and through the host, reminder in/snooze/out, notice strip and VPN count, battery start, fill, plug-in at 12% with its notice, charge rate, low state, paused clock holds, steam, reduced motion, phone layout, no other-origin requests); every chapter lands on a seek; the new mail and ping are on the timeline; `release/encounters.cjs` 27/27 (it renders the Visa Window, whose device mark is now shared); screenshots looked at for the desk by night and by day, the phone, and both strays near and far in both scenes beside the suitcase.
- **Also verified at `c2af200`:** `flows.cjs` 454/454 against a production build; `compat.cjs` all passed.
- **Not verified:** the strays on a real GPU at full resolution (headless renders them soft); nobody listened.
- **Left out on purpose:** the receiving-line reminder (already a ping), "click to refill" on the mug and every clickable Snooze (DP-9 is visual only), the E2 voucher mail and the commissary container line (near-duplicates or branding), the GSO chair stray (not in DP-15's list).
- **Drafts for the owner:** the reminder titles and lines, the four notices and the transformer notice, the eight chapter searches, "Snoozed. Courage.", the reworded smart-card line ("Badge removed. Reinsert to continue looking busy."), and the new dispatches.
- **Main bundle:** 926 kB (884.6 kB after DP-13; the features since added about 40 kB). No code splitting before release (DP-13 A, the owner's choice); splitting is DP-13 B, after release.

### 14 Dec 2026, Step 4 closed out; the Travel Desk voucher (later session)

Everything in Step 4 (DP-13 A, FEAT-03, FEAT-04, the Passport additions, DP-9, DP-15) and every item in RUNBOOK-REVIEW's "Real, still open" list is in; checked against the commits. Left: the docs item from that list, now done here (the compatibility rule above names `lastTasking`, `diplofi:passport` and `diplofi:fieldlog:v1`, and the gates are named as the scripts they are). The `visual/` gate scripts are renamed `.cjs` so they run as committed (the package is ESM; they were run as copies before), and `lib.cjs` takes `BASE=`. Correction: the earlier entry's "code splitting still in Step 4" was wrong; DP-13 A means none before release. On the owner's word, the voucher mail is back as the **Travel Desk** ("Voucher returned for correction", Wheels Up chapter; the reply note "Three justifications attached. One is the ticket." is a draft).
- **Verified:** `npm run build`; `visual/smoke.cjs` on a production build: 15 worlds, normal and Laptop saver, 0 console errors, 0 page errors, 0 other-origin or failed requests; `visual/shaders.cjs`: 17 programs, 0 failures; `release/inbox.cjs` 28/28; the voucher on the timeline and every chapter still landing on a seek.
- **Still for the owner only:** confirm `PRODUCT.md`; listen (Packout, Café Jazz and the music changes); approve the drafts; review the LICENSE before the repository goes public.

### 14 Dec 2026, the hotel's unpaid bills; merged to main (later session)

On the owner's word: after wheels up, Hotel Sales writes that nobody settled their bill and Room 14 alone ordered $1,200 of room-service shrimp (Wheels Up chapter, a burst after the thank-yous; the reply note "Forwarded to Financial Management, shrimp and all." is a draft). Verified: `npm run build`, `release/inbox.cjs` 28/28, the mail on the timeline, every chapter landing on a seek. Then, at the owner's request, this branch was fast-forwarded onto `main` (main had nothing the branch lacked). A push to `main` runs `.github/workflows/deploy.yml`: it builds and deploys the GitHub Pages copy (pointing search engines at www.myfspal.com/diplofi) and runs the audio level check beside it. The www.myfspal.com copy is deployed separately and is not changed by this.

### 14 Dec 2026, why www did not change after the merge, and the fix (later session)

The owner saw none of the updates on www.myfspal.com/diplofi after the merge to `main`. Cause: that page is a copy of a build kept in `myfspal/myfspal-site` (`apps/diplofi/`), refreshed by hand and last refreshed on 12 Dec (the analytics round), while a push here deploys only the GitHub Pages copy. Done in myfspal-site, at the owner's word:
- PR #197 refreshes the copy to caaf8d5. Checked on `wrangler dev`: `visual/smoke.cjs` ran all 15 worlds, normal and saver, with 0 errors; the new bundle and Inbox Desk text are served; the cookie banner and links are present; it loads offline.
- PR #198 (stacked on #197) adds `scripts/update-diplofi.mjs` (every step of that repository's `apps/diplofi/README.md` in one command) and `.github/workflows/diplofi-sync.yml`. Every day at 04:47 UTC, and by hand, the job compares DipLoFi `main` with `apps/diplofi/source.json`. When the copy is behind, it opens a pull request there, or an issue with the link if workflows may not open pull requests. Nothing reaches www until it is merged. Its steps were run locally against a throwaway copy with `git push` and `gh` stubbed; it has not yet run on GitHub.
- The www page can still be up to a day behind `main`, or longer if the pull request waits; run the job by hand after a release.

Here: `vite.config.ts` now sorts the offline precache list. The bundle's key order varied between builds, so builds of the same commit got different `sw.js` cache names, and returning listeners re-downloaded the whole app for no change. Builds of one commit are now byte-identical; checked three site builds and two standard builds, and offline reload on a preview. The README ("The copy on www.myfspal.com/diplofi") and a comment in `deploy.yml` now say where the www copy comes from.

### 14 Dec 2026, pre-launch review fixes (later session)

At the owner's word ("fix everything before release"), every finding in the pre-launch review is fixed:
- **B1:** the Passport no longer breaks the app when storage is blocked. It reads `localStorage` inside a try.
- **B2:** the Passport no longer redraws on every listening tick. Counts update in place, so scroll, focus, the move note and a copied code survive.
- **B3:** Audio only keeps world and setting changes made while hidden, and survives a lost GL context. It rebuilds on return.
- **B4:** with the shortcut guide open, keys no longer reach the app. Esc, ? and Shift+/ close the guide, and the docked mini player goes inert behind it.
- **B5:** the bar before a new section now leads into that section's first chord, as `planBar` plays it.
- **M1:** D and the arrow keys wait until you have entered. On the landing page the arrows scroll.
- **M2:** Esc undocks the mini player before it leaves zen.
- **M3:** Passport dates are bounded, and a merge keeps the earliest real date. "On file" (0) never replaces a date, and a merge that completes the set earns Everything.
- **M4:** a Range launch cut short by rain or reduced motion counts as seen once, not again.
- **M5:** leaving the Inbox Desk clears its reminder and notice timers.
- **M6:** Today's mix and Surprise me end Quiet Hours, as a new mix does.
- **M7:** the shader minifier touches only `glsl/` and `rainCorridorLens.ts`.
- **M8:** scene stamps need the page to have been seen. The README now matches the app: nine Postcards, Audio only, Laptop saver, the Mini player, the Passport, the key list and five environment variables.
- **Q:** the quest intro stays away under Audio only and over the Passport.
- **Also:** the mute icon shows muted at volume 0. The zen restore button clears the docked mini player.

**New test:** `release/prelaunch.cjs` runs on the dev server, about 92 checks, one group per finding; `ONLY=B5,B3` runs just those groups. Against the code before these fixes it fails in every group: B1 4, B2 5, keys 8, B5 1, B3 5, M3–M6 8, M8 1. `release/encounters.cjs` now sets clear weather before forcing the Range launch. The old test passed only because of M4.
- **Verified:** `npm run build` (index 928.8 kB); the dist scan finds no external URL but w3.org. Results:
  - `prelaunch` 92/92;
  - `passport-move` 29/29;
  - `inbox` 28/28;
  - `encounters` 27/27;
  - `quiet` 21/21;
  - `audioonly` 22/22;
  - `duck` 20/20;
  - `step2` 30/30;
  - `analytics` 27/27 against a site build;
  - `extras` 178/178;
  - `flows` 454/454 against a production build;
  - `compat` all passed;
  - `shaders`: 17 programs, 0 failures;
  - `smoke` on a production build: 0 errors and 0 other-origin requests;
  - `npm run audit:check`: all 16 stations within ±3 dB, nothing on the ceiling (run in three parts, 6 + 6 + 4 stations).
- **Not verified:** a real GPU or phone, and the mini player docked on a phone. Nobody listened to the chord change (B5) or tried Audio only on a laptop for a long session.
- **Drafts for the owner:** the README feature lines and the six new release-notes lines.

### 15 Dec 2026, the owner's phone review: visual fixes (later session)

**Committed** (`45c41d3`), from the owner's screenshots of the live site on a phone:
- **R&R Daydreams:** Tropical House's post title, in the README too. The stations list now escapes the `&`.
- **Window rain:** the Lo-Fi window rain read as tadpoles (a round head on a wavy tail). It is now still beads that form and dry, plus a few drops that slide down in stops and starts and leave broken beads behind them.
- **Woods courier:** the 8-Bit Woods courier walked behind the dock and caption on phones, and behind a two-line caption on laptops. The world's lift (`u_pfLift`) is now worked out in `pfTraveller.ts` from the screen's CSS height and what the dock plus the longest caption cover: three lines on portrait, two on landscape. The shader and the courier's feet read the same value.
- **Bar labels:** since the Mini player button joined the bar, the labels ran into each other between 1040 and 1500 px. Below 1500 px the mini player shows its icon only (its name is read out and is its tooltip). Below 1366 px the bar gives the buttons the room they need and the station picker takes the rest, as below 1040.

**New test:** `release/screens.cjs` (48 checks): the courier clears the longest caption at 11 screen sizes, the bar labels fit at 12 widths, and the new title appears everywhere it is written. Against the code before these fixes it fails 31 checks.
- **Verified:** results:
  - `screens` 48/48;
  - `prelaunch` 102/102 (rerun on a fresh dev server; a dev server that hot-reloaded `state.ts` leaves the test's store hook on a stale module);
  - `encounters` 27/27 (26/27 on the first run, when the fixed 19 s wait for the launch ran out under slow software rendering);
  - `extras` 178/178;
  - `passport-move` 29/29;
  - `shaders`: 17 programs, 0 failures;
  - screenshots looked at for the rain on phone and desktop, the rain drop functions rendered alone at full resolution, the Woods on phone and desktop, and the bar at 1280.
- **Not verified:** a real phone or GPU, and the new rain at full resolution in the scene (headless renders the scene below full resolution).
- **Open, for the owner:**
  - Tropical House's own scene (shown so far on Tropical Coast, like Bossa Nova). Proposed: poolside, hammock or catamaran.
  - Whether Synthwave and Space Ambient go back to Neon Grid City and Orbital Horizon (moved off them in v2.5; no decision recorded).
  - What the phone's quiet playing screen should show to say that other stations exist.

### 15 Dec 2026, Poolside: Tropical House's own scene (later session)

The owner chose Poolside for Tropical House, in colours unlike Bossa Nova's sunset, with three encounters: the courier sunbathing, a PCS box floating by, and fireworks in the distance. Bossa Nova keeps Tropical Coast.
- **The scene** (`src/visuals/glsl/poolside.ts`, world 15): an infinity pool running into the sea. Light ripples on the pool floor and swells with the kick; the pool's own lights come on after dark; there are sky reflections, glitter, and rain rings. In the foreground, the edge of a coral and white parasol overhead (top left, seen from underneath; the sun shows through by day), a palm with feathery fronds leaning in (top right), and string lights. Its own palette for each time of day: a bright turquoise morning and afternoon, a lilac-blue hour, a navy night. No orange or pink sunset at any hour. Phones raise the horizon so the pool clears the dock.
- **The encounters** (`src/visuals/poolside.ts`, ids `pool:sunbather`, `pool:box`, `pool:fireworks`):
  - **The courier on a paddle board:** the 8-Bit Woods sprite as he stands there, paddling across and getting pinker as he goes. The owner turned down a lounger version: lying down he was unrecognisable.
  - **A taped PCS box:** it drifts by half under water.
  - **Fireworks:** after dark, a shell climbs, then bursts into streaking sparks that sag and crackle out, with a smear on the water.
  - **The schedule**, as at Endless Range:
    - the first encounter 4 to 7 minutes in, then one every 9 to 14 minutes;
    - by day the courier and the box take turns, after dark the box and the fireworks;
    - none in rain or under reduced motion;
    - one is wound down at once by rain, reduced motion, the courier at dark or the fireworks at daybreak (cut short before it was seen, it is not recorded).
  - Each encounter goes in the Passport when seen and shows its caption while playing.
  - The "everything" endorsement now needs these three too. An endorsement already earned is kept.
- **Captions (approved by the owner, 15 Dec 2026):**
  - "The courier is out on a paddle board, working on his tan. The pouch stays dry."
  - "A PCS box drifts by. HHE goes by sea, apparently."
  - "Fireworks over the water. Somebody else's National Day."
- **Size:** the main bundle grows by 22 KB (7 KB gzipped). No external URLs in the build.
- **New test:** `release/poolside.cjs` (24 checks):
  - the world's data and the encounter ids;
  - the schedule rules, run on a fixed clock;
  - Tropical brings Poolside on the GPU and Bossa keeps the coast;
  - the sunbather is recorded and captioned;
  - nothing plays under reduced motion.
  
  With the rain and reduced-motion rules removed, it fails 4 checks. `encounters.cjs` now counts 31 ids; `smoke.cjs` lists 16 worlds.
- **Verified** (a clean run on a fresh dev server, a production build and a site build):
  - `poolside` 24/24;
  - `screens` 48/48;
  - `prelaunch` 102/102;
  - `passport-move` 29/29;
  - `inbox` 28/28;
  - `encounters` 27/27;
  - `quiet` 21/21;
  - `audioonly` 22/22;
  - `duck` 20/20;
  - `step2` 30/30;
  - `analytics` 27/27 (site build, with the standalone bundle free of analytics code);
  - `extras` 178/178;
  - `flows` 454/454 (production build);
  - `compat` all passed;
  - `shaders`: 18 programs, 0 failures;
  - `smoke` on a production build: 0 errors and 0 other-origin requests.
  
  Screenshots looked at: desktop and phone at all four times of day, rain and mist, and each encounter frame by frame.

  (A first run failed in `prelaunch`, `inbox` and `encounters` because the shader was being edited during it and the dev server reloaded the pages under the tests. `shaders` imports from `/src` and needs the dev server, not a preview.)
- **Not verified:** a real phone or GPU, and the scene's motion watched live (headless renders a few frames a second).
- **Open, for the owner:**
  - whether Synthwave goes back to Neon Grid City (it shares Rain Corridor with UK Garage);
  - the Neon Grid City ideas given in chat: a tail-light convoy, a motorbike courier, an airship with an LED sign, live office windows, rain on the grid.
- **Neon Grid City ideas, shown as prototypes (later the same day):** the owner asked to see the ideas. Each was built as a throwaway prototype in the real shader and screenshotted on Synthwave at dusk:
  - a tail-light convoy with light trails;
  - a living city (a far skyline, windows that come and go, blinking rooftop beacons);
  - an airship with a scrolling LED sign ("QUIET HOURS 22:00 . TUNE IN");
  - rain mirroring the city in the wet grid.
  
  Nothing of it is committed; the prototype was kept outside the repository as a patch. Seen along the way: at midnight this world comes out grey rather than neon, even on Synthwave's colours, and it looks best at twilight.

### 15 Dec 2026, Neon Grid City built out; Synthwave moves back (later session)

The owner saw the prototypes and chose these. The tail-light convoy "looks really bad" and is not built.
- **Synthwave** brings Neon Grid City again (midnight, rain), as before v2.5. UK Garage keeps Rain Corridor.
- **Living city** (always on):
  - a second, farther skyline that drifts at its own pace;
  - office windows that come and go through the night shift (each changes every 5 to 23 seconds);
  - a few rooftop spires with a blinking red light.
- **Neon night:** the time-of-day palette is shared by every postcard world, so this world's midnight was the same navy and brass as the rest and looked grey. From the blue hour on, it is now remapped in this world's shader to a violet sky, a magenta horizon and a cyan grid. Dawn, afternoon and dusk are unchanged.
- **Rain:** the wet grid mirrors the city, broken up by ripples, with a streak of the sun on the road. It eases in and out with the weather (`u_neonS.x`). Before this, the world ignored the weather setting except for the app's rain overlay.
- **The airship** (`src/visuals/neonSky.ts`, encounter id `neon:airship`):
  - it drifts across nose first, with a searchlight and an LED band whose two notices take turns: "QUIET HOURS 22:00 . TUNE IN" and "WELCOME CODEL . WHEELS DOWN 0900";
  - the schedule is the first pass 4 to 7 minutes in, then one every 9 to 14 minutes;
  - rain does not stop it; none come under reduced motion, which also sends one away at once (unrecorded if not yet seen);
  - it goes in the Passport and has a caption.
  
  Both notices and the caption are drafts for the owner: "An airship drifts over the city. Even the sky has a notice board."
- **Size:** the main bundle is now 959 KB (310 KB gzipped), 7 KB more than with Poolside alone. No external URLs.
- **New test:** `release/neon.cjs` (19 checks): the schedule on a fixed clock; Synthwave brings the world on the GPU, in rain, with the grid wet; clear weather dries it; the airship is captioned and stamped. With the reduced-motion rules removed it fails 2 checks. `encounters.cjs` now counts 32 ids.
- **Verified** (full suite, dev server 5173 and the dist preview 5193):
  - neon 19/19, poolside 24/24, screens 48/48, prelaunch 102/102, passport-move 29/29, inbox 28/28, encounters 27/27;
  - quiet, audioonly, duck, step2, analytics (site build and standard), extras, flows and compat all pass;
  - shaders: 18 programs compile and link, 0 errors;
  - smoke: 0 console errors, 0 page errors, 0 other-origin requests.
  - Two failures in the first run were test timing, not the app:
    - prelaunch: the dev server had been left running across the renderer edits, so the test's renderer hook found a stale module. After a restart it passes 102/102.
    - encounters: "the launch is recorded" slept a fixed 20.5 s for an event that counts at 18 s of scene time, and under the software renderer the scene clock runs about 10% slow. The launch was recorded at about 20.6 s. The check now polls for the record for up to 35 s.
- **Not tested:** a real GPU or phone; the beat pulse by ear (the grid and road glow follow the bass and the windows follow the highs, as before).

### 16 Dec 2026, v4 visuals Phase 1 (V4V-01 to V4V-06)

v4 visual work is logged in `docs/v4/VISUALS-HANDOFF.md`. In this phase:
- a new hue-keeping tonemapper;
- the five visual bugs fixed;
- Space Ambient opens on Orbital Horizon;
- Inbox Desk gets a light / dark choice (VD1);
- Visa Line is featured (VD2);
- GPU and VRAM savings (Inbox Desk idles at 1 FPS);
- a minifier that saves 53.6 KB;
- shared shader helpers;
- sprint moments on the five classic postcards.

The full regression run is green.


### 16 Dec 2026, v4 visuals Phase 2 (V4V-07 to V4V-11)

Rain Corridor gets blade signs with glyph columns, six-hue neon with white-hot tubes, wet facades and street, warm steam, a far skyline and ribbon trails. The lens and rain are tinted. Draw cost under the software renderer goes from 24.5 to 33 ms. See `docs/v4/VISUALS-HANDOFF.md`.

### 16 Dec 2026, v4 visuals Phase 3 (V4V-12 to V4V-16)

The interiors and postcards are reworked:
- Packout: the box fills during a sprint, and there are cat eyes and a guitar.
- Visa Window: drawn applicants, a tray passport, and a coffee toast when you click the mug.
- Residence: four distinct paintings, varied guests, and a quartet that moves with the music.
- Tropical Coast: polished, plus the Consulate Veranda with Bossa Nova (VD3), which is off in On Call beach mode.
- Embassy Window: a banker's lamp, a mug and a plant.
- Cascade Valley: a pavilion, lake rings, cranes and an eave.

The six coffee toasts are drafts for the owner. See `docs/v4/VISUALS-HANDOFF.md`.

### 16 Dec 2026, v4 visuals Phase 4 (V4V-17 to V4V-21)

The journeys are polished:
- Endless Range: cloud shadows, warm ridges and cool shade, dune ripples and chimney smoke.
- Night Train: thinner wires, warm window pools, lake lamp streaks and the cabin lamp in the glass.
- 8-Bit Woods: 16-bit colour ramps, three cloud kinds, lantern pools and brook reflections.
- Above the Weather:
  - soft vapor edges and a warm low-sun glow;
  - the four story chapters all inside 45 minutes (about 6, 17, 27 and 37 min);
  - the far-dawn chapter no longer needs its own builds.
- Deep Field: shock rims, blackbody stars, rare six-spike hypergiants.
- Orbital Horizon: an auroral oval and cloud shadows.

Checks:
- build;
- gate 103/103;
- shaders 18/0, plus all six cloud-chapter builds;
- regression run all green: poolside 24, neon 19, screens 48, prelaunch 102, passport-move 29, inbox 28, encounters 27, quiet 21, audioonly 22, duck 20, step2 30, analytics 27, extras 178, flows 454, compat, smoke 0 errors.

See `docs/v4/VISUALS-HANDOFF.md`.

### 16 Dec 2026, v4 visuals Phase 5 (V4V-22 to V4V-24): bundle, caching and fonts

- Each scene's shader code and its story controllers load on first use as their own chunks. Audio-Only never fetches them.
- The service worker precaches the shell plus the postcards chunk. It caches the other scenes on an idle prefetch a minute after load, skipped on Save-Data, 2g and Audio-Only.
- Fonts are Latin-only (3 files instead of 16). Fraunces keeps its `opsz` axis.
- Sizes against pre-v4 (`421cd73`):
  - main script 992,293 → 625,704 bytes (gzip 320,425 → 204,846);
  - fonts 451,148 → 155,964 bytes;
  - install precache 1,290,180 → 921,149 bytes.
- The 580 kB target is missed: about 352 kB of the main script is `src/audio/`, which was not touched.

Checks:
- build;
- `npm run audit:check` passed;
- gate 103/103;
- lazy.cjs 32/32;
- shaders 18/0;
- regression run all green: poolside 24, neon 19, screens 48, prelaunch 102, passport-move 29, inbox 28, encounters 27, quiet 21, audioonly 22, duck 20, step2 30, analytics 27, extras 178, flows 454, compat, smoke 0 errors.

See `docs/v4/VISUALS-HANDOFF.md`.

### 16 Dec 2026, owner review: coffee toasts, burn-bag courier, main

- Visa Window coffee toasts: approved as the owner revised them, seven lines.
- The Inbox Desk courier "burn bag" encounter is decided and not built. It is not interactive. The other choices are accepted.
- Main's v4 audio review (`c3044f8`, `4f469ef`) was merged in with no conflicts, and main was fast-forwarded to the result.
- See `docs/v4/VISUALS-HANDOFF.md`.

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
