# DipLoFi: UI and UX critique

Method: dual-agent. Assessment A reviewed the design without seeing detector output; Assessment B ran the detector and measured the rendered app. Target: the whole app at fc3eac4 (landing, playing HUD, drawer Sound / Backdrop / Sprint, shortcuts sheet), at 1440x900 and 390x844, with spot checks at 320x568, 844x390, 1280x720 and 1366x768. Headless Chromium on a software renderer; nobody listened to audio.

**Design health: 23 / 40 (Acceptable).** No P0. 4 P1, 22 P2, 31 P3.

## Overall impression

The writing has built a specific world and the engineering underneath is careful. The structure and the chrome still belong to a generic dark-glass music widget: a card of 32 pills, then a settings drawer of 62 controls. Most of the lost points come from those two surfaces, plus a phone layout that cannot say what is playing.

## Priority issues

1. **The landing asks 32 questions and hides the scene (F1, F2, F3, F53).** 13 taskings, 16 stations and 3 buttons in a card covering about 60% by 91% of the screen. The primary button is below the fold on phone and half cut off at 1366x768. Fix: the landing is the scene plus one question with four answers, everything else behind disclosure, primary button first. Command: `/impeccable distill` on the landing.
2. **The station picker is buried (F12, F13, F28).** After the landing, stations sit 1,198px down a tab called "Sound", taskings 1,715px, saved mixes 2,492px of 2,608. 26 Tab presses to the first station. Fix: stations, taskings and saved mixes move to their own surface opened from the station name; "Sound" becomes the mixer only, with three sliders showing and the rest behind "Fine-tune". Command: `/impeccable shape` on the drawer.
3. **The phone HUD cannot show what is playing (F11, F20).** "Lo-Fi St…", "Liquid D…"; 27 of 32 landing targets and 9 of 10 HUD targets are under 44px; slider tracks are 5px tall. Command: `/impeccable adapt`.
4. **Every reroll is one keypress with no way back (F14, F15, F35).** Station change, random, reset and saved-mix delete all discard work silently. Fix: undo in the toast, one level of history, remember the last mix per station. Command: `/impeccable harden`.
5. **Small muted text fails contrast over bright scenes (F18, F19, F30).** The active choice sub-label fails in 24 of 24 sampled scenes (3.92 to 4.28:1); the zen exit runs at 1.77 to 2.63:1; 52 of 87 text nodes on the landing and 92 of 161 in Sound are under 12px. Fix: raise muted ink to about 0.64 alpha, 12px floor, solid layer under glass. Command: `/impeccable audit` then `/impeccable polish`.

## What is working

- Voice that carries information: toasts stay in character and still say exactly what happened.
- The scene as status display: the sky tells sprint time, worlds react to a finished sprint.
- Control and state engineering: Esc ladder, focus return, `inert` on hidden layers, a real tablist, `aria-valuetext` in words, reduced-motion rules. Measured: 0 unnamed controls, 0 focusable elements under `aria-hidden`, a visible focus ring on every Tab stop, no page-level horizontal overflow at any width tested.

---

# Assessment A: design review

## 1. Design-specificity verdict

DipLoFi is two products stacked. The content layer is unmistakably authored: cable-number seeds (`26-EDINBURGH-7199`), a 360-line dispatch deck, toasts that stay in character while still carrying information ("All 3 parts are locked. The delegation refuses to budge — unlock one to mutate."), a fake embassy inbox as a scene, a home-drawn pixel font for a once-a-day courier intro, and skies that darken as a sprint runs down. The chrome layer is the default 2024 dark-glass kit: blurred navy panels, one brass accent, pill buttons, tracked uppercase mono eyebrows, Inter body, a display serif used for one word. Swap the nouns and that chrome ships unchanged on a meditation app, a crypto dashboard or an AI landing page. Nothing in composition, type or interaction comes from the cable world the copy lives in (no header block, no precedence line, no teletype, no dial). The structure is generic too: a card of 32 pills, then a settings drawer. The specificity is real, but it is written, not designed.

---

## 2. Nielsen heuristics

| # | Heuristic | Score | Key issue | Findings that earn the next point |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | Rich feedback (section, chord, BPM, toasts, tab-title timer), but a chosen tasking vanishes, the phone HUD cannot show the station name, and toasts cover the drawer on phone | F5, F11, F21, F41, F42 -> 4 |
| 2 | Match with real world | 3 | Fluent for Foreign Service readers; functional controls wear costume with no plain partner ("Selected by today's Duty Officer", "Seal", "Random Dispatch") | F7, F8, F43 -> 4 |
| 3 | User control and freedom | 2 | Esc ladder and Quiet-hours restore are excellent, but every reroll (station, random, mutate, reset, pouch delete) is one keypress with no undo and no Back | F14, F15, F19, F36 -> 3 |
| 4 | Consistency and standards | 2 | Visual system is coherent; vocabulary and behaviour are not: one action has three names, one component has three behaviours, three names appear twice on the landing, and the landing copy contradicts its own behaviour | F2, F6, F38, F39, F40 -> 3 |
| 5 | Error prevention | 2 | Strong defaults and constraints; destructive single-key shortcuts, shuffle beside play, sub-44px targets, silent favourite overwrite | F14, F15, F20, F35 -> 3 |
| 6 | Recognition rather than recall | 2 | Station picker sits 1,198px deep in a tab called "Sound"; tasking blurbs are hover-only; phone shows "Liquid D…" | F4, F5, F11, F12 -> 3 |
| 7 | Flexibility and efficiency | 3 | Outstanding keyboard map, media keys, full-state share links, daily mix; nothing equivalent on touch, favourites 2,492px deep, no per-station memory | F14, F26, F28, F45 -> 4 |
| 8 | Aesthetic and minimalist design | 2 | Playing HUD is restrained, but the landing shows 32 choices over the scene, the Sound panel holds 62 controls, and chrome never recedes on an Experience surface | F1, F13, F16, F17 -> 3 |
| 9 | Error recognition and recovery | 2 | The few messages that exist are good (clipboard fallback, device-paused audio); audio-start failure, invalid code and broken share link are silent | F32, F33, F34 -> 3 |
| 10 | Help and documentation | 2 | A good shortcuts sheet and inline section notes; concepts and jargon are never explained, and contextual help is `title` tooltips | F4, F8, F44 -> 3 |
| | **Total** | **23/40** | All ten applicable | |

---

## 3. Cognitive load

**Checklist: 5 of 8 fail, which is high load.** All five failures come from two surfaces, the landing and the Sound panel. The playing HUD itself is low-load.

| Item | Result | Why |
|---|---|---|
| Single focus | Fail (landing) | 32 choices plus a moving ticker compete; passes while playing |
| Chunking (4 or fewer per group) | Fail | Groups of 13, 16, 16, 13, 15, 9 |
| Grouping | Pass | Headings, grids and proximity are clear |
| Visual hierarchy | Pass on desktop | Brass CTA and play button lead; fails on phone, where the CTA is below the fold (F3) |
| One thing at a time | Fail | Landing asks tasking, station, Tune In, daily and random at once; Sound mixes navigation, mixing, sharing and saving |
| Minimal choices | Fail | See counts below |
| Working memory | Pass, marginal | State is mostly visible; exceptions are the forgotten tasking (F5) and the phone station name (F11) |
| Progressive disclosure | Fail | The drawer is one level of disclosure, then everything is flat: no basic/advanced split anywhere |

**Decision points with more than four visible options** (counted in the DOM):

- Landing as a whole: **32** (13 tasking chips, 16 station tiles, 3 action buttons)
- Landing taskings: **13**; landing stations: **16**
- Persistent HUD while playing: **12** on desktop (4 top, 8 dock), 10 on phone
- Sound panel: **62** controls in 9 sections
  - Texture 2, Shape 4, Layers 7 (drum-pattern select has 9 options)
  - Lock & Mutate 4, Focus Atmosphere 9 (6 modes, 2 sliders, reset)
  - Station 16, Tasking 13, Cable code 5, Pouch 2 plus up to 24 row buttons
- Backdrop panel: **27** (worlds 15 as 6 + 9, time of day 4 + 1, weather 4, display 3)
- Sprint panel: **10** (cadence is a clean 4)
- Shortcuts sheet: **13** rows

---

## 4. Emotional journey

- **First 10 seconds: a valley at the door.** A handsome rain skyline is immediately covered by a tall dark form (about 60% of width and 91% of height at 1440x900). The first feeling is "configure", not "exhale". The wire ticker is the only hint of the wit inside, and it is 11.8px muted mono in motion.
- **Pressing play: generous, and the first real peak.** Any chip, tile or Space works. The card scales away in 0.55s and the scene is revealed, then a whisper lands ("NODIS — No Distractions."). The peak is diluted because the full HUD arrives at the same instant, and a tasking pick gets no acknowledgement at all (F5).
- **First tweak: valley two.** Customize opens onto sliders that are audible at once (good, and the note says so), but the panel scrolls for 3.9 screens and the thing most people want next, another station, is not where they look.
- **Two-hour session: flat, with real designed peaks.** The Handover note thinning the music in the last 30 seconds, the chime, the world reacting to a finished sprint and the sky deepening are sophisticated ambient status. Against that, the chrome never leaves, the chord readout flickers all session, and a whisper animates in every 95 seconds.
- **The ending.** Quiet hours ("The building is asleep.") is a designed ending and it is good. An ordinary end of day has none: you close a tab.
- **Next day.** The full 32-option chooser returns; a relabelled button ("Resume Last Session", bare URL only) is the sole acknowledgement. The once-a-day quest intro, milestones and the Duty Officer's daily mix are real reasons to return, but the daily mix is an unexplained secondary button.

---

## 5. Strengths

1. **Voice that carries information.** Mute says "Muted. The delegation has stepped out." Reset says "restored to station defaults. Status quo ante." The clipboard failure says "Copy the address bar — the link there is this exact mix". Each line is in character and tells you exactly what happened or what to do. The station dual label (plain genre, then post title: "Lo-Fi Study / The Chancery Desk") is the best pattern in the product and should be the rule everywhere.
2. **The scene as status display.** The sprint darkens the sky, each world reacts to a completed sprint, Quiet hours dims to midnight, and the Inbox Desk and quest intro are whole authored fictions. This is right for an Experience surface: the work tells you where you are and the chrome does not have to.
3. **Unusually careful control and state engineering.**
   - Esc ladder: modal, then input, then drawer, then zen.
   - Focus returns to the opener (verified: Esc from the drawer returned focus to `#btn-station-list`).
   - `inert` on hidden layers, a real tablist with arrow keys, and `aria-valuetext` in words ("50% between calm and driving").
   - `prefers-reduced-motion` and forced-colors rules; a wall-clock timer in the tab title.
   - Cancelling Quiet hours restores the mix, and touching a faded slider hands control back with a toast.
   - Slider end labels ("steady loop" to "rises & falls") make abstract parameters legible.

---

## 6. Findings

F52 to F57 come from the measurement pass (Assessment B). Severity: P0 blocks the task, P1 major difficulty or confusion, P2 annoyance with a workaround, P3 polish. No P0s. File references are relative to `src/`.

| ID | Sev | H# | Where | What is wrong | Concrete fix |
|---|---|---|---|---|---|
| F1 | P1 | 8 | `.landing-card`, `ui/components.ts:259-295` | First screen is one decision point with 32 options in a card that hides the scene the product is selling | Make the landing the scene plus one question: 4 featured taskings, "more taskings" and "or pick a station" behind disclosure, one primary button |
| F2 | P2 | 4 | Landing subtitle (`components.ts:263-266`), `.genre-tile.is-active`, `#btn-tune-in` | Copy says "Pick … and press play", and the preselected tile plus trailing Tune In look like select-then-confirm. Any chip or tile actually enters and plays at once (verified by tap; `components.ts:634-653`). Number keys on the landing do select without playing | Commit to instant play: "Pick one and it starts." Rename Tune In to say what it plays ("Play Lo-Fi Study") and drop the form-like selected state |
| F3 | P2 | 6 | Landing on small or short viewports | `#btn-tune-in` sits at y=1044 in an 844px viewport (card scrollHeight 1323, clientHeight 810); y=747 at 844x390; y=1338 at 320x568. On phone the first screen is nothing but 13 chips | Put Tune In/Resume first or sticky at the card foot; one horizontally scrolling tasking row; compact layout under 500px height |
| F4 | P2 | 6 | `.tasking-chip[title]`, `.genre-tile[title]`, `components.ts:194-205` | Tasking blurbs and station taglines, the best copy in the product, exist only as `title` on the landing (13/13 chips, 16/16 tiles). Invisible on touch and to keyboard users; nothing says which station a tasking gives | Show blurb and resulting station inline, or in a fixed caption line that updates on hover and focus |
| F5 | P2 | 1 | `components.ts:643-653` | A chosen tasking leaves no trace. From the landing there is no toast (verified empty), no `[data-tasking]` gets an active state, and the HUD shows only the station (picked Long-Haul Flight, saw "Space Ambient · Orbital Attaché") | Carry the tasking as the HUD's first label, `aria-pressed` on the drawer tasking, clear it when the user diverges |
| F6 | P2 | 4 | `state.ts:278,285,292` vs `482-484` | Three names appear twice on the landing with different results: "National Day Reception" and "Surprise CODEL" are both a tasking and a station's post title; "PCS Packout" is both a tasking and a station. The tasking applies a patch, the tile applies defaults | Never reuse a tasking name as a post title; where a station is its own tasking, show one entry |
| F7 | P2 | 2 | `#btn-landing-daily`, `#btn-landing-random`, `#btn-save-pouch`, cable-code row, cadence sub-labels | Functional controls are labelled in costume only. "Selected by today's Duty Officer" is a byline, not an action. "Dispatch" means three things: whisper lines, a random mix, and a 25/5 cadence ("Classic dispatch") | Verb first, flavour second: "Today's mix · selected by the Duty Officer", "Surprise me", "Save mix". Reserve "dispatch" for the whisper lines |
| F8 | P3 | 2 | Landing and drawer labels | CODEL, PCS, BCL, "tasking", "post" and (in whispers) NODIS, TQSA are never glossed, though the README names students and deep work as audiences | Apply the station dual-label pattern to taskings: jargon title, plain second line |
| F9 | P3 | 8 | `.landing-wire` | The one authored element on the landing is 11.8px muted mono (4.78:1 measured) scrolling beside 32 choices: too small to read, enough to distract | Promote it to the hero (one dispatch at a time, readable size) or remove it |
| F10 | P3 | 4 | `main.ts:53-56,87` | "Resume Last Session" shows only on a bare URL. Reloading the tab (URL carries `#v=`) restores the same mix but says "Tune In" (both verified). Returning visitors face the full chooser again | Treat a hash equal to `prefs.lastHash` as a resume; for returners collapse to one "Resume Dub Techno" button plus "change" |
| F11 | P1 | 1 | Phone HUD, `styles/index.css:1152-1160,1186-1192` | At 780px and below nothing shows what is playing. `.station-post` and `.tuner-post` are hidden and `#tuner-name` gets 71px (scrollWidth 128 for "Liquid Drum & Bass", rendering "Liquid D…"; "Lo-Fi St…" at 390; "Lo-…" at 320). The badge spends its space on wordmark, chord and BPM | On phone the badge shows station and post, not the wordmark; a two-line tuner; move shuffle out of the dock |
| F12 | P1 | 6 | `#btn-station-list`, `components.ts:407-415,659-664` | After the landing, the station picker (a radio's primary navigation) sits 1,198px down a tab called "Sound"; taskings at 1,715px; favourites at 2,492px of 2,608. The only shortcut is the tuner readout, which looks like a label (no caret; `title` only) | A "Stations" tab or a popover anchored to the tuner holding stations, taskings and saved mixes; add a caret to the tuner; "Sound" becomes the mixer only |
| F13 | P1 | 8 | `#panel-sound` | 62 controls in one flat scroll: 2,608px inside a 663px body on desktop (3.9 screens), 2,668/679 on phone, and a 153px window at 844x390 (17 screens). Nine sections with four unrelated purposes | Split into Mix, Atmosphere, Stations, Share & saved. Show Energy, Journey and Atmosphere by default; put Layers, drum pattern and Lock & Mutate behind "Fine-tune" |
| F14 | P2 | 3 | `state.ts:922-937`; keys `[ ]`, `1`-`0`, media next/prev | Changing station rebuilds the config from defaults with a new code. Slider tweaks and locks go, and with "Backdrop follows station" on (the default) so do world, time and weather. No undo, one unmodified keypress | Remember the last mix per station; add "Undo" to the change toast and one level of history |
| F15 | P2 | 5 | `#btn-dock-random` beside `#btn-play-pause`; `R`; `components.ts:977-984` | Random replaces station, code and world (verified: 26-OSLO-5276 / Space Ambient became 26-HELSINKI-6138 / Café Jazz). The toast does not name what was lost; `history.length` stays 2, so Back leaves the app. The most destructive control sits beside the primary one | Undo in the toast; push history on station and code changes; move shuffle into the station popover |
| F16 | P2 | 8 | `.workspace-hud` (no idle logic in `src/ui` or `main.ts`) | Chrome never recedes by itself. Twelve controls, a chord label that changes every chord, BPM and a slogan stay up for the whole session; zen is manual and all-or-nothing | Auto-recede after about 8s of no input (dock fades to play plus station, top bar fades out), return on pointer move or key |
| F17 | P3 | 8 | `.station-meta-row .meta-optional`, `components.ts:313-314` | "0 KB/s streamed" is a marketing claim occupying permanent status space | Remove from the HUD; keep it on the landing footnote |
| F18 | P2 | a11y | `--ink-muted` (alpha 0.5) at 10.6-11.8px on translucent glass | Passes on night scenes (4.5-4.8:1) but fails on bright ones (table below) | Raise muted alpha to about 0.64 or more; set a 12px floor; darken glass as scene luminance rises, or put a solid layer under `.glass` |
| F19 | P2 | 3 | `.zen-restore-btn`, `index.css:534-552` | The only visible way out of zen runs at 45% opacity: 1.77-2.09:1 over the cloud sea, 2.63:1 over the night skyline on phone. Hover restores it, touch has no hover; it is 36px tall | Full opacity with quiet styling, or reveal on any tap or pointer move; tap anywhere to restore; 44px |
| F20 | P2 | 5 | Phone tap targets | Almost nothing reaches 44px (table below). A slider's touchable track is 5px tall | `min-height: 44px` under `pointer: coarse`; sliders get a 44px hit area and a 24px thumb |
| F21 | P2 | 1 | `.toast`, `index.css:1108-1128`, phone with drawer open | Toast is fixed at top 72px above everything, so it lands on the open drawer (toast 72-124px, drawer header ends at 80px) and covers the first controls. Screenshot: it hides "Mutate unlocked parts" | When the drawer is open, show toasts above the dock or in the drawer header |
| F22 | P3 | 8 | `.dispatch-whisper` vs `.drawer` at 781-1280px | The whisper slides under the drawer and is cut mid-sentence (820px: whisper spans x 193-627, drawer starts at 418). The rule that hides it applies only at 780px and below | Hide the whisper whenever the drawer overlaps, or keep the dock wrapper left of the drawer |
| F23 | P2 | 7 | 844x390 (landscape phone) | Desktop layout applies because width exceeds 780. The drawer is 222px tall with a 153px body; the landing shows the header and two chip rows | Add a `max-height` query: full-height drawer sheet, compact landing |
| F24 | P3 | a11y | `.hud-top-actions` at 320px | Sprint pill and shortcuts button end at x=328 in a 320px viewport, clipped | Let the badge shrink; drop the shortcuts button on touch (F25) |
| F25 | P3 | 8 | `#btn-shortcuts` on touch | A keyboard-shortcuts button shows on phones and forces a second HUD row | Hide under `(hover: none) and (pointer: coarse)` |
| F26 | P3 | 7 | `.hud-pill-mono { display: none }`, `index.css:1199-1201` | Sharing leaves the phone HUD entirely; the only path is Customize, Sound, scroll 2,285px, "Copy mix link" | A share button in the freed slot using the Web Share API |
| F27 | P2 | a11y | Landing tab order | 29 tab stops (13 chips, 16 tiles) come before `#btn-tune-in` (sequence captured); initial focus is on `body` | Tune In first in the DOM or autofocused; roving tabindex with arrow keys inside each group |
| F28 | P2 | a11y | Drawer tab order; `components.ts:659-664,1239-1242` | From `#tab-sound`: 26 Tabs to the first station, 42 to the first tasking, 55 to the code field, 61 stops in all. `#btn-station-list` scrolls the active station into view but focuses the tab, so the first Tab jumps the scroll back to the top | Focus the active station when opened from the tuner; roving tabindex in grids; the split in F13 |
| F29 | P3 | a11y | `button:focus-visible`, `index.css:122-127` | Focus ring and selected state are the same brass; a focused tile beside the active tile reads as two selections (`desk-landing-focus.png`) | Focus ring in `--ink-primary`, 2px with offset |
| F30 | P3 | a11y | Operate-layer type | Text meant to be read is 9.9-11.8px: `.choice-key` 9.9px at 60% opacity, `.slider-ends` 10.6px, `.landing-heading` 10.9px, `.section-heading` and `.choice-sub` 11.2px, meta row 11.4px | 12px floor, 13px for descriptions |
| F31 | P3 | a11y | `#btn-station-list` | Accessible name is "Lo-Fi Study The Chancery Desk": state, not action. "All stations" exists only as `title` | `aria-label="Change station, now playing Lo-Fi Study"` plus `aria-expanded` |
| F32 | P2 | 9 | `audio/engine.ts:336-350`, `components.ts:919-924` (source only) | If there is no AudioContext or `resume()` rejects, `start()` returns silently and the button flips back to Play with no message | Persistent toast naming the likely cause and the next step (site sound permission, output device) |
| F33 | P3 | 9 | `#input-seed`, `components.ts:720-726` | Entering "!!!" and pressing Go does nothing: no toast, the field keeps "!!!", the HUD code is unchanged (verified live) | Inline "Letters, numbers, spaces and dashes only", then restore the field |
| F34 | P3 | 9 | `main.ts:53-56` (source only) | An undecodable `#v=` link falls back silently to the last session or the default; the recipient hears a different mix with no notice | Toast: "That link couldn't be read. Playing your last mix instead." |
| F35 | P2 | 5 | Pouch: `.pouch-delete`, `state.ts:1027-1034` | Delete is instant with no confirm, undo or toast (verified). Saving under an existing name overwrites silently; a 13th save silently drops the oldest | Undo toast on delete; inline "Replace 'X'?"; show "12 of 12" before the cap bites |
| F36 | P3 | 5 | `#btn-reset-mix`, `components.ts:800-805` | "Reset to station defaults" sits at the end of Focus Atmosphere and reads as scoped to it, but resets every slider, tempo and style, with no undo | Move to the panel footer, label "Reset whole mix", add undo |
| F37 | P3 | 1 | `components.ts:723` | Applying a cable code clears all three locks; the toast says only "Tuned to cable code TEST-1" (verified) | Keep the locks or say so in the toast |
| F38 | P3 | 4 | `#btn-new-seed`, `#btn-mutate`, shortcuts row, toasts | One function (`newVariation`, `components.ts:731-732`) has three names: "New", "Mutate unlocked parts", "New variation of this station" | One verb everywhere |
| F39 | P3 | 4 | `.choice-btn` | One component, three behaviours: exclusive select (stations, worlds, cadence, atmosphere), independent toggle (locks), stateless one-shot (taskings) | Locks become lock-icon toggles or switches; taskings get a state (F5) or an action style |
| F40 | P3 | 4 | Naming | "Zen mode" (hide controls) vs the "Zen Garden" station; "Laptop saver" in the UI vs "Low-Power mode" in the README; atmosphere button "Brown" vs slider "Brown noise" | "Hide controls"; one name for low power; matching labels |
| F41 | P3 | 1 | Zen with a running sprint | Zen hides the countdown with the rest of the HUD (`.hud-top` opacity 0, verified); only the tab title keeps it | Keep a faint timer or an edge hairline in zen |
| F42 | P3 | 1 | `components.ts:1126-1130` | The pill says "Quiet" only when the sprint is idle; with both running, Quiet hours has no HUD presence | Second indicator, or "24:10 · Quiet" |
| F43 | P3 | 2 | `#btn-timer-switch` "Switch mode" | Does not say which mode or what happens to the running timer (it stops it) | "Skip to break" / "Back to sprint" |
| F44 | P3 | 10 | Help | The only help surface is the shortcuts sheet. Cable code, Lock & Mutate, Journey and the daily mix are explained, if at all, in 11.8px section notes | Make `?` a "How DipLoFi works" sheet: five lines, glossary, then shortcuts |
| F45 | P2 | 7 | `#toggle-lowpower`, `components.ts:491-497` | The setting that matters most on old laptops is the last control of the second tab, below the fold (Backdrop scrollHeight 1,156 in a 663-679px body). No "sound only" option and no prompt when the frame governor is struggling | Offer it when the governor drops resolution; add a still-frame "Sound only" mode; put both on the landing footnote |
| F46 | P2 | 8 | `.glass`, tokens at `index.css:1-30`, the three-family type stack | The chrome's visual language is not this product's (section 1). Fraunces is used for the wordmark and one modal title | Let the cable form drive the chrome: HUD as a cable header block, mono as the working face, brass only for state |
| F47 | P3 | 8 | Inbox Desk with HUD (`desk-stutter-inbox.png`) | The HUD badge sits on top of the scene's own menu bar and window title; glass over a light desktop looks like a rendering fault | In DOM-scene worlds, render the HUD as items in the scene's menu bar or inset the scene below it |
| F48 | P3 | 8 | `.dispatch-whisper.is-fresh`, `main.ts:175-178` | A new line animates in every 95s and at section changes, with no setting short of zen | "Dispatches: on / hourly / off"; opacity only, no translate |
| F49 | P3 | 7 | `body { user-select: none }`, `index.css:49` | Dispatch lines, toasts and codes cannot be selected or copied | Allow selection on whisper, toast and code text |
| F50 | P3 | 8 | Phone `.station-meta-row` | "78 BPM" wraps onto two lines inside the badge (`phone-hud.png`) | `white-space: nowrap`; drop the section label on narrow widths |
| F51 | P3 | a11y | Landmarks after entry | `<main>` is the landing and becomes inert; the playing HUD has no `main` and no `h1` | Make the HUD the `main` after entry, with a visually hidden `h1` naming the station |
| F52 | P2 | 5 | `.switch-btn` rows (Backdrop, Sprint) | Clicking a switch's label text does not toggle it (verified: `aria-checked` stays "false"). The hit area is a 40x22 button inside a 342x56 row | Make the whole row the control (label wraps the switch, or the row is the button) |
| F53 | P2 | 6 | Landing at laptop sizes | `#btn-tune-in` is about half cut off at 1366x768 and clipped by about 3px at 1280x720 (card scrolls inside itself). The primary button is fully visible only from about 900px of height | Same fix as F3: primary action first or sticky at the card foot |
| F54 | P3 | 3 | Shortcuts modal at 844x390 | The card is 518px tall with no max-height or scroll (y=-64 to 454): the title and the close button are off-screen. Esc and a backdrop tap still close it | `max-height: 100dvh` with internal scroll |
| F55 | P3 | a11y | `#input-pouch::placeholder` | "Name this mix" is the browser-default #757575 on #181c22: 3.7:1 | Set the placeholder colour from the muted-ink token once F18 raises it |
| F56 | P3 | a11y | Shortcuts modal, mouse path | Opened by click and closed with Esc, focus lands on `body`, not `#btn-shortcuts` (the keyboard path returns focus correctly) | Record the opener on every open path |
| F57 | P3 | 5 | Phone, drawer open | Sprint, zen and shortcuts buttons sit under the drawer header and are not inert | `inert` on `.hud-top` while the drawer covers it |

**F18 detail: measured contrast of muted text**

| Element | Night scene | Bright scene (Above the Weather, dawn) | Endless Range, dawn |
|---|---|---|---|
| `.station-meta-row` | 4.72 | 4.05-4.24 | 3.94 |
| `#tuner-post` | 4.27 (golden coast) | 3.70 | 4.48 |
| Drawer `.choice-sub` | not measured | 4.09-4.13 | not measured |
| Drawer `.toggle-desc` | not measured | 4.13 | not measured |
| Drawer section headings and notes | not measured | 4.52-4.57 | not measured |

Whisper (6.7-8.5) and toast (10.3) are fine.

**F20 detail: measured phone targets at 390x844 (px)**

| Element | Size |
|---|---|
| Tasking chips | 31 high |
| Station tiles | 39 high |
| HUD icon buttons | 38x38 |
| Tuner prev/next | 32x32 |
| `#btn-station-list` | 95x24 |
| Drawer tabs | 65x27 |
| Range inputs | 328x5 track, 15px thumb |
| Switches | 40x22 |
| Lock and atmosphere buttons | 35 high |
| Small action buttons | 33 high |
| Pouch delete | 34 wide |

Incidental, not a UI finding: the README says "five original Postcards"; the Backdrop panel lists nine.

---

## 7. Persona red flags

**Jordan, confused first-timer (desktop)**
- Lands on 32 pills (F1), half of them in a dialect nobody defines (F8), with the explanations hidden in hover tooltips (F4).
- Reads "pick … and press play", clicks "Deep Analysis" to select it, and the app is suddenly playing "Dub Techno · The Back Channel" with no mention of Deep Analysis (F2, F5).
- Wants a different station: sees chevrons, never guesses the station name is a button (F12), opens Customize, meets 62 controls (F13), finds stations four scrolls down.
- Presses `R` or a digit by accident and loses the mix with no way back (F14, F15).
- No "what is this" anywhere (F44). "Selected by today's Duty Officer" reads as a credit, so the daily mix is never tried (F7).

**Casey, distracted mobile user (390x844)**
- First screen is 13 chips at 31px tall; Tune In is 200px below the fold inside a scrolling card (F3, F20).
- Once playing, the dock reads "Lo-Fi St…" and the badge reads "DipLoFi / Dm9 · Intro · 78 BPM": the station cannot be identified (F11).
- Primary controls are in the thumb zone (good), but prev/next are 32px, the station button 24px tall, shuffle sits beside play (F15, F20).
- The mixer's sliders have a 5px track; the toast lands on top of the drawer just used (F21).
- Zen exit is a 2.6:1 ghost in the corner (F19). No share in the HUD (F26), and a keyboard-shortcuts button that is useless on touch (F25).
- State does survive an interruption: last mix and volume persist, and lock-screen controls work.

**Sam, keyboard and screen-reader user**
- Good news first: focus rings on everything, labelled icon buttons, a polite live region for toasts, a real tablist, a working Esc ladder, focus returned to the opener.
- 29 tab stops before the primary button on the landing (F27); 26 inside the drawer before the first station, and the "all stations" shortcut puts focus back at the top (F28).
- Focus and selection are the same colour (F29).
- Small secondary text at 3.7-4.2:1 on bright scenes (F18); pervasive 10-11px type (F30).
- The station button's name does not say it opens anything (F31); no `main` or `h1` once playing (F51).
- Tasking blurbs are `title`-only (F4).

**Project persona: "Morgan", political officer at post** (derived from the README: locked-down, low-bandwidth government laptop, long drafting day, music in a background tab)
- The core promise holds: one click on "Urgent Cable" and it plays, nothing streamed. The tab-title timer, hidden-tab pausing, `M` as a boss key, media keys and the clipboard fallback are aimed at exactly this person.
- If policy or hardware blocks audio, Play silently reverts with no explanation (F32). This is the worst moment in the product for this user.
- An old or software-rendered GPU meets a full-viewport WebGL scene. Laptop saver is the last control of the second tab (F45), nothing offers it, and there is no sound-only mode for someone who will never look at the tab.
- The boss key mutes sound but leaves the screen as is. On the Stutter station that screen is a convincing mail client showing "Pol Section" and "Ambassador's Scheduler" mail, and the whisper can read "NODIS — …". The joke may land differently on a government workstation.
- Glancing back mid-draft, `[`, a digit or `R` typed into the wrong window discards a tuned mix (F14, F15).
- An eight-hour day has no shape beyond individual sprints: no day summary, no designed sign-off.
- First load pulls three font families (about 156KB of Latin woff2 by file size: 48 + 67 + 40), one of them essentially for the wordmark. Small, but a "near-zero-bandwidth" product should know its own first-visit weight.

---

## 8. Provocative questions

1. What if the chrome were a cable? A header block (FM / TO / SUBJECT / TAGS, a precedence line for Energy, the cable number where the share pill is) would make the HUD something no other product could ship.
2. What if the landing asked exactly one thing, "What is the tasking?", with four answers, and the station were a consequence the listener discovers instead of a choice they must make before hearing a note?
3. The sky already tells sprint time. What if, ten seconds after the last input, every control left and the scene carried the status alone?
4. Do listeners need 62 controls, or three (Energy, Journey, Atmosphere) with the rest behind a door marked for the person who built the synth?
5. What does Morgan see at 17:00 after six sprints? Is there a closing cable (sprints run, posts visited, signed by the Duty Officer) that makes tomorrow's return a continuation and not a restart?
6. Is a simulated overflowing inbox the right thing to put in front of someone trying to clear one, on a government screen?

---

## 9. Biggest opportunity

The writing has already built a specific world; the structure and the chrome still belong to a generic dark-glass music widget. Rebuild the two overloaded surfaces around that world: a landing that is the scene plus the single question "What is the tasking?", and a HUD that reads as a cable header, shows the tasking and station at every width, and recedes when the listener stops touching it. That one move removes most of the P1s (F1, F11, F12, F13) and turns the product's best asset, its voice, from decoration into the interface.

---

# Assessment B: detector and measurements

- **Detector, source scan:** 0 findings across 76 files. This is an undercount, not a clean bill: on `.ts` and `.css` the detector is regex-only, and all markup here is generated in TypeScript.
- **Detector, rendered landing:** 5 findings at each viewport: uppercase kicker above the h1 (a design call, not a pill), two 10.88px headings (real), a tinted drop shadow on the primary button (low signal), and the wire ticker as a marquee (real on the landing; hidden from assistive tech, pauses on hover, removed under reduced motion).
- **Detector, in-app states:** real findings are the 4.3:1 active sub-label, the 3.7:1 placeholder, and 11.84px section notes. The kicker and marquee findings repeat in every in-app state and are false positives there (the landing is inert and the animation paused). "Nested cards" in Backdrop and Sprint is likely a false positive (the outer card is the drawer itself).
- **Overlay counts (anti-patterns found), desktop / phone:** landing 5 / 5, HUD 2 / 1, Sound 8 / 7, Backdrop 5 / 4, Sprint 6 / 5, shortcuts 2 / 1.
- **Touch targets under 44px at 390x844:** landing 27 of 32, HUD 9 of 10, Sound 44 of 76, Backdrop 25 of 41, Sprint 19 of 24.
- **Contrast over 24 sampled scenes (6 worlds by 4 times of day), need 4.5:** active `.choice-sub` fails 24 / 24; inactive `.choice-sub` 16 / 24; `.toggle-desc` 10 / 24; `#hud-section` 10 / 24 (down to 3.72); `#tuner-post` 5 / 24 (down to 3.67). Section headings and notes pass with a 0.16 to 0.17 margin.
- **Landing primary button at rest:** below the fold at 390x844, 320x568 and 844x390; about half cut at 1366x768; about 3px cut at 1280x720; visible at 1440x900.
- **Reduced motion:** CSS animation and transitions go to zero. The canvas still redraws slowly while playing.
- **Not measured:** Postcards and weather variants, station list popup, zen, toast, field log, quest intro, running timer; target spacing exceptions; real-GPU pixels.
