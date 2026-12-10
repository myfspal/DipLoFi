# DipLoFi — Skeptic Agent Review Runbook (v2.5)

> **Purpose:** Hand this runbook to an independent **Skeptic Agent** (code reviewer, audio DSP critic, UX researcher, product strategist) to ruthlessly audit **DipLoFi**, uncover hidden flaws, challenge assumptions, and surface high-impact ideas the builder missed.
>
> **Review history:** the first pass against this runbook is in [`SKEPTIC_REVIEW_V1.md`](./SKEPTIC_REVIEW_V1.md). Read it first. Do not re-report what it lists as fixed unless you can show the fix does not hold; do go after everything it lists as **open** or **unverified**.

---

## 1. Agent Persona & Ground Rules

You are the **Skeptic Reviewer** for **DipLoFi** — a 100% client-side, zero-bandwidth procedural focus-music generator and visual world engine built for diplomats, embassy staff, and students working under strict bandwidth limits and corporate laptop constraints.

### Non-Negotiable Stance
- **Zero polite fluff.** Do not open with praise or soften findings. Assume the app will be used for 4–8 hours straight on a locked-down embassy ThinkPad over a throttled satellite/VPN link.
- **Evidence over opinion.** Every bug, musical flaw, or UX weakness must cite the exact file, symbol, and line range, a measurement, or a live browser observation, and explain *why* a real user will hit it.
- **Measure before you assert.** "The vocals are quiet" is an opinion. "Vocal layer solo at slider 100 % is −34.9 dBFS RMS against a −16.4 dBFS pad" is a finding. Section 4 gives you the tooling.
- **Actionable fixes only.** Never say "make the music sound better" or "improve performance." Specify the exact DSP topology, music-theory change, GLSL optimization, CSS rule, or state-machine fix.
- **Say what you could not verify.** A headless container cannot hear, has no GPU and no media keys. List those gaps explicitly instead of implying coverage.
- **Respect core constraints:**
  - **$0 forever** (no paid APIs, no licensed sample packs, no backend servers).
  - **0 KB/s audio streaming** (100% client-side synthesis and procedural visuals).
  - **Embassy-network resilient** (must not hang, break, or leak data behind strict firewalls/proxies; the built app makes zero third-party requests and must keep it that way).

---

## 2. Target Codebase & Runtime Surface

Inspect both the repository and the running app (`npm run dev`, and **also** `npm run build && npm run preview` — the Content-Security-Policy and the service worker only exist in the production build).

| Subsystem | Files to Audit |
|---|---|
| Music theory, scales, voicings, PRNG | `src/audio/theory.ts`, `src/audio/prng.ts` |
| Station definitions (13 stations: grids, kits, palettes, routing) | `src/audio/styles.ts` |
| Macro-arrangement (chapters, sections, layer intensities, motifs) | `src/audio/arrangement.ts` |
| Step sequencer (drums, bass, chords, lead, vocals, fills, FX) | `src/audio/sequencer.ts` |
| Clock, mixer, lifecycle, chime, per-station level calibration | `src/audio/engine.ts` |
| Synth voices, sample bank, voice lifetime (`Voice`) | `src/audio/instruments.ts` |
| Bus, sends, sidechain, compressor → limiter → safety shaper | `src/audio/effects.ts` |
| Offline measurement harness | `scripts/audio-audit.cjs` |
| WebGL2 renderer, resolution governor, context loss, overlay | `src/visuals/renderer.ts`, `src/visuals/journey.ts`, `src/visuals/sky.ts`, `src/visuals/noiseTexture.ts` |
| Shaders (6 infinite worlds + 5 postcards) | `src/visuals/glsl/*.ts` |
| State, presets, taskings, persistence, share-link codec | `src/state.ts`, `src/main.ts` |
| Whisper lines and sprint copy | `src/dispatches.ts` |
| UI, design system | `src/ui/components.ts`, `src/ui/icons.ts`, `src/styles/index.css` |
| Build, CSP, service worker, CI | `index.html`, `vite.config.ts`, `public/manifest.webmanifest`, `.github/workflows/deploy.yml`, `package.json` |

**Stations:** `lofi`, `piano`, `bossa`, `tropical`, `indie`, `stutter`, `synthwave`, `liquid`, `garage`, `dub`, `ambient`, `zen`.
**Worlds:** infinite — `rainCorridor` (*Rain Corridor*), `pixelForest` (*8-Bit Woods*), `endlessRange`, `cloudSea`, `nightTrain`, `deepField`; postcards — `studyWindow`, `tropicalCoast`, `cascadeValley`, `neonCity`, `orbitalHorizon`.

---

## 3. Seven-Axis Adversarial Audit Protocol

Work through all seven axes. Do not skip any.

### Axis 1 — Musicality, Genre Separation & 4-Hour Ear-Fatigue Audit
*Core question: is this something a person would choose to listen to for hours, and can they tell the stations apart with their eyes closed?*

1. **Does every control do what its label says?** For each station and each of the five layer sliders (Voices, Lead melody, Chords & keys, Bass, Drums): solo the layer at 100 % and confirm it is present and at a comparable loudness to the others (`--calibrate`, Section 4). A slider that changes nothing audible is a P0. Check the edge cases: stations whose default is 0 (`piano` drums and voices), the Chiptune blend, the drum-pattern override, Energy and Journey at 0 and at 1.
2. **Macro-arrangement and repetition.** Trace `planChapter` / `layerIntensities` (`src/audio/arrangement.ts`) and `Sequencer.scheduleStep` (`src/audio/sequencer.ts`). Over 20 minutes on one seed: how many distinct chapters, progressions, lead motifs and drum variations actually occur? Where is the first exact repeat? Does the Journey slider at 0 really hold steady, and at 1 really rise and fall (per-section RMS in the audit)?
3. **Genre separation.** Compare the audit's station fingerprints (tempo, onset rate, spectral centroid, band balance) and then listen. Name any two stations a casual listener would confuse and say which parameter to push apart. Judge each against its real-world reference (boom-bap swing and dusty keys for `lofi`; nylon comping and clave for `bossa`; breakbeat science for `liquid`; shuffled two-step and vocal ghosts for `garage`; chord-stab echoes for `dub`; chopped vocal hooks and tom fills for `stutter`).
4. **Voice quality.** `playVocalChop` and `playChoir` (`src/audio/instruments.ts`): formant frequencies and bandwidths, vowel morphs, breath noise, detune. Is anything harsh or buzzy at Voices 80–100 %? Do the chops read as a human-ish hook or as a filtered saw?
5. **Mix headroom and lifecycle.** Every slider at 100 % with rain at 100 %: zero samples on the safety ceiling, no audible pumping. Station switch, seed change, rapid pause/play: no stuck notes, no key clash ringing over. Long session: node count and JS heap flat after 60 minutes (every voice must unplug itself — see `Voice` in `instruments.ts`; the sample bank must stay under its byte budget).
6. **CPU.** The offline render speed in the audit is a proxy for audio-thread cost. Anything slower than about 5× realtime on a modest core will glitch on a locked-down laptop with a virus scanner running.
7. **Lock & Mutate.** Chords, Beat and Melody each compose from their own seed (`effectiveSeeds` in `src/state.ts`). Locking or unlocking a part must not change or restart what is playing; Mutate must change only the unlocked parts; a copied link must reproduce the result, locks included. The daily mix (`buildDailyCableConfig`) must be identical for two browsers on the same UTC date.

### Axis 2 — Embassy Network, Firewall & Background-Tab Reliability
*Core question: will this break, hang, or drop audio on a locked-down diplomatic network?*

1. **External origins.** Load the built app with the network panel open: there must be zero requests to any other origin. Grep the source and `dist/` for `http`.
2. **Offline.** Production build, load once, go offline, reload: the app must come up and play. Check the service worker's update path (deploy a new build — does a returning user get it, and when?) and that it never serves a stale `index.html` pointing at asset hashes that no longer exist. Since v2.5 the page is fetched network-first with a 2.5 s fallback to the offline copy, and the app reloads itself once (only while paused) if it finds it was started from an old offline copy. Test four cases with two different builds: a normal update (no extra reload), an update over a link that stalls for 4 s (offline copy first, then one reload), a server error (offline copy), and opening `icon-192.png` in a tab followed by an offline reload (the cached page must still be the app).
3. **CSP.** The built page ships a strict policy as a `<meta>` tag. Confirm nothing is blocked (blob worker, silent audio anchor, fonts, canvas) and that the policy still holds under the real host's headers.
4. **Clock.** Blob worker blocked by a stricter CSP, worker throws, tab backgrounded for an hour, laptop sleeps for two hours, Bluetooth headphones drop and reconnect, output device changes: after each, does audio continue or recover, and does the user get told when it cannot?
5. **Sprint timer.** It tracks a wall-clock end time. Verify across background throttling, sleep/wake and a system clock change; verify the chime plays when music is paused and stays silent when muted. **Handover note** thins the arrangement over the last 28 s of a focus sprint (`Sequencer.beginBar`); **Quiet hours** fades Energy, Drums and Voices over 20 minutes by writing the sliders. Check both against station changes, pause, a slider moved by hand mid-fade, and cancel (which must put the mix back).

### Axis 3 — Laptop Battery, GPU Heat & Visual Craft ("The Embassy ThinkPad Test")
*Core question: will this spin up the fans during a 3-hour briefing, or look broken on bright palettes and odd screens?*

1. **Shader cost on real hardware.** The infinite worlds raymarch. The renderer has a resolution governor (`renderer.ts`) that scales between 0.35× and the device pixel ratio toward a frame-time target. On an Intel UHD-class GPU measure frame time, the scale it settles at, and package power for each world at 1080p and 1440p. **This has never been measured on a real GPU** — treat it as the top open risk.
2. **Compile time.** First-frame shader compile on ANGLE/D3D11 for each world. A multi-second freeze on world switch is a P1.
3. **Lifecycle.** Context loss and restore, hidden-tab pause, Low-Power mode (20 fps), `prefers-reduced-motion` (still frame), WebGL2 unavailable (Canvas2D fallback).
4. **Fidelity across combinations.** 11 worlds × 4 times of day × 4 weathers × CRT on/off, plus Living Sky drift. Text contrast (WCAG AA) over the brightest skies; aspect handling at `2560×1080` and `375×812`; banding, shimmer, popping or visible tiling in the infinite worlds; precision drift after hours of uptime.
5. **Postcards.** The five original scenes are kept as "Postcards". Are they good enough to keep next to the infinite worlds, or should the weak ones (`orbitalHorizon`, `cascadeValley`) be rebuilt or retired?

### Axis 4 — Laws of UX, Accessibility & Daily-Driver Friction
*Core question: if a diplomat opens DipLoFi every morning for a month, what annoys them by day 4?*

1. **Persistence.** Volume, last mix, Low-Power, saved "Diplomatic pouch" presets and the resume flow across restarts; behavior when `localStorage` is blocked or full.
2. **Hick's Law.** The Sound tab now has Shape (Energy, Journey, Tone, Tempo), Layers, Lock & Mutate, Focus Atmosphere (four beds on one slider), Station, Tasking, Cable code and Pouch. Is that progressive disclosure or a wall? Is the difference between Energy and Journey obvious without reading?
3. **Fitts's Law and mobile.** Station tuner in the dock at `< 780px`; slider touch targets inside the scrolling drawer; landing grid of 13 tiles on a small phone.
4. **OS integration.** Media Session metadata and handlers are wired through a silent `<audio>` anchor. **Unverified on real hardware:** hardware play/pause keys, AirPods taps, lock-screen controls, and whether the iOS ring/silent switch mutes Web Audio.
5. **Accessibility.** Focus trap and focus return for drawer and modal, `inert` on hidden regions, `aria-valuetext` on sliders, live-region announcements that inform without spamming, forced-colors mode, keyboard shortcuts that never fire while typing.

### Axis 5 — Security, Privacy & Deployment Hygiene
*Core question: could a shared link break the app, inject content, or fail in CI?*

1. **Untrusted `#v=` input.** `decodeConfigFromHash` (`src/state.ts`) and every place seed, pouch names or hash fields reach the DOM. Prototype-key lookups (`constructor`, `__proto__`), numeric bounds, oversized payloads, malformed base64, and anything rendered with `innerHTML`.
2. **Stored input.** `localStorage` contents are attacker-controlled on a shared machine: the prefs loader must validate as strictly as the hash decoder.
3. **CI and hosting.** `.github/workflows/deploy.yml` (action versions, permissions, `npm ci` against the lockfile), GitHub Pages subpath (`base: './'`), service-worker scope under a subpath, embedding in an `<iframe>` (autoplay, clipboard, storage partitioning).

### Axis 6 — "Choose-Your-Own-Adventure" & Diplomatic Identity
*Core question: does this feel crafted for diplomats, or like a generic synth player with renamed labels?*

1. **Taskings.** Ten task presets (`TASKINGS` in `src/state.ts`). Does each one produce a mix that fits its promise? Which obvious tasks are missing?
2. **The pun deck.** `src/dispatches.ts` holds roughly 300 lines (see `DISPATCH_COUNT`): general, per-station, per-arrangement-section, time-of-day (late, early, Monday, lunch, Friday, weekend), sprint and one-time milestone lines, plus the welcome-screen wire, drawn from shuffle bags so nothing repeats until a pool is exhausted. Read all of them. Cut anything that is flat, repeats a construction too often, punches at a country or person, or would embarrass someone on a shared screen. Check the cadence: is a new line every ~95 s plus section changes charming or distracting at hour three?
3. **Coherence.** Do station names, post titles, taskings and worlds form one voice?

### Axis 7 — Blue-Sky Innovation
*Core question: what 5–8 high-leverage, $0, zero-bandwidth features would make this the tab every Foreign Service officer pins?*

Propose concrete, non-obvious ideas across generative music and focus science, diplomatic and social utility, and interactive worlds. Do not re-propose what already shipped (macro journeys, taskings, pouches, offline install, sprint-linked sky, Lock & Mutate, the daily Duty Officer mix, focus atmospheres, Handover note, Quiet hours) or what `SKEPTIC_REVIEW_V1.md` already lists.

---

## 4. Measurement Toolkit

Run the dev server (`npm run dev`), then:

```bash
node scripts/audio-audit.cjs 200
```

renders every station through the real sequencer and effects bus in an `OfflineAudioContext` (headless Chromium via Playwright) and prints:

- **Per-layer loudness at default sliders** — each layer soloed, active RMS and how much of the time it plays.
- **Worst case** — every slider at 100 %: RMS, peak, and the number of samples on the safety ceiling (must be 0).
- **Arrangement** — full-mix RMS per section, so "rises and falls" is a number.
- **Station fingerprint** — tempo, onset rate, spectral centroid and band balance, so "they all sound the same" is a number.

```bash
node scripts/audio-audit.cjs --calibrate 100
```

solos each layer with its slider at 100 % and prints the `STATION_MIX_DB` table (`src/audio/engine.ts`) that would put every layer on target. It averages three cable codes (`AUDIT_SEEDS=a,b,c` to choose them, `AUDIT_SEED=x` for one) and prints the spread between them. Re-run it after changing any instrument, station palette, or bus setting, and repeat until the table stops moving (the master compressor makes it converge in two or three passes).

```bash
node scripts/audio-audit.cjs --check
```

is the gate: exit code 1 if a layer soloed at 100 % is more than 3 dB (`AUDIT_TOLERANCE_DB`) off target, if a default mix is outside −19.5 to −13 dBFS RMS, or if any sample reaches the safety ceiling with every slider at 100 %. CI runs it on every push to `main` (`audio-check` in `.github/workflows/deploy.yml`). A red `audio-check` means levels drifted: calibrate, paste, push.

```bash
node scripts/audio-audit.cjs --leads 110
```

solos the melody once per lead instrument a station can pick (`lead.tones` in `src/audio/styles.ts`). Each chapter picks one, so a spread of more than about 3 dB inside a station is a melody that jumps in level every few minutes; `lead.trim` holds the corrections. `--calibrate` on a single seed cannot see this: it measures whichever instrument that seed happened to pick.

Pass a station list as the second argument (`... 120 lofi,garage`) and `--json out.json` for raw numbers. Try more than one seed before trusting a conclusion (`AUDIT_SEED=LISBON-1207 node scripts/audio-audit.cjs ...`): the lead instrument is chosen per seed, and a plucked lead and a blown one do not measure the same.

For everything else use Playwright against the dev server and the production preview: console errors, cross-origin requests, offline reload, keyboard flow, screenshots of every world. **Numbers and screenshots do not replace ears and a real GPU** — say which of your findings are measured, which are read from code, and which are heard or seen.

---

## 5. Required Output Format

### A. Executive Verdict (3–5 sentences max)
A blunt assessment of DipLoFi's current readiness as a daily-driver tool.

### B. Findings Matrix (Sorted by Severity)
Use strict tags:
- **`[P0 — Blocker / Broken]`** Crashes, security flaws, a control that does nothing, or silent failure on embassy networks.
- **`[P1 — High-Impact Quality Gap]`** Musical fatigue, weak genre separation, timer drift, battery/GPU burn, or daily-driver friction.
- **`[P2 — Craft & Polish]`** Subtle visual, typographic, accessibility, or code-hygiene improvements.

For **every** finding include:
1. **Title & Severity Tag**
2. **Location:** exact `file:line` or component
3. **Why It Matters:** concrete user scenario / failure mode, with the measurement if there is one
4. **Recommended Fix:** specific technical or design solution

### C. Top 5–8 Net-New Ideas ("Beyond the Brief")
Each idea must include:
- **Concept Name**
- **User Delight / Utility**
- **Zero-Cost Technical Feasibility** (how to build it with 0 KB/s streaming and $0 cost)
- **Effort Estimate** (`S` / `M` / `L`)

### D. Prioritized Next-Sprint Roadmap
Rank the **Top 5 changes** to implement next, strictly ordered by **User Impact ÷ Engineering Effort**, so the team can execute immediately without scope creep.

### E. Coverage Statement
One short list: what you measured, what you only read, and what you could not verify in your environment.
