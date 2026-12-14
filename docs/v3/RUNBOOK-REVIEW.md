# Master plan and runbook: what holds, what is done, what needs a decision

A check of "DipLoFi — Master Review, Decision Sheet & AI Coding-Agent Runbook" (uploaded 14 Dec 2026) against the code it audited (`fc3eac4`) and against this branch as it stands (`claude/eloquent-ride-xaq9hv`, after the Night Desk redesign, the bug fixes, the Mini Player and the Passport).

It is a newer, larger version of the spec already checked in `SPEC-REVIEW.md`, with new ids. About 30 of its claims had never been checked. Four independent passes read both commits; several claims were also checked live in headless Chromium or by computing the numbers. Nothing under `src/` was changed. Nobody listened to any audio.

## The short version

- **Its facts are mostly right.** Line references at `fc3eac4` are accurate to within a few lines. Most numeric claims check out when computed: the Café Jazz chapter length, the peak-tier misses, the chiptune level jumps and the Journey curve.
- **It is out of date.** It describes `fc3eac4`. About a third of Part II is already fixed on this branch. D3, D4, FEAT-01 and FEAT-08 are built or superseded.
- **Some of it conflicts with decisions you have already made.** Part V would retire "National Day Reception", "PCS Packout" and "CODEL Inbound" (all three kept or renamed by you on 13 Dec) and "Ops Center Night Shift" (featured on the new landing).
- **Some of it was already rejected, for reasons that still hold.** PERF-03, the Cloud Sea context-loss change, the analytics tick and Packout `cancelScheduledValues` (it can leave a note about 14 dB too loud).
- **Its biggest hidden cost is in Part IV and parts of II-B.** Many music changes would make **existing cable codes and share links play different music**. The plan never says so. That one question governs about a dozen items: decision **DP-1** below.
- **Some claims are wrong or overstated:**
  - "Pause hard-cuts" is false: it already fades.
  - The Packout cache is a fixed 15 to 20 MiB, not unbounded.
  - Neon City has no daylight for stars to show in.
  - The Night Train passenger's neck gap is invisible.
  - Part VI's "zero overlap" is false: about a dozen items already exist or nearly do.

## Already done on this branch (close these)

| Runbook id | What | Commit |
|---|---|---|
| BUG-UI-01 | Zen restore button clickable (checked live at 1280x720 and 1440x900); the drawer clears zen | redesign `bc9e98e` |
| BUG-UI-03 | One renderer-owned overlay opacity | `64ee775` |
| BUG-UI-05.1, .4 | Space and Enter swallowed by the quest intro; Q from a slider. (Esc is let through on purpose: it belongs to the Esc ladder. Do not add it.) | `9278f7c` |
| BUG-UI-07 | Visa Window cursor | `7242831` |
| BUG-UI-08.5 | Pouch and link clear Staffer on Duty | `bc9e98e` |
| BUG-AUD-01 steps 1, 2, 4 | Packout silenced notes and cleanups (draw order kept, so codes are unchanged) | `4b10426`, `3fc2d1a` |
| BUG-AUD-06 (Jazz part, try/finally) | Café Jazz first-play stall; worker flag | `eb0e537`, `6f0264f`, `82ff820`, `c26421f` |
| BUG-AUD-07 (lag, clinks) | Applause and clink bleed, ambience slider lag | `ed6a884` |
| BUG-AUD-08.2 | Café and surf beds not both kept in memory | `f34180e` |
| BUG-VIS-01.4 | Residence waiters' trays | `7b48f3d` |
| BUG-VIS-03.1 | 8-Bit Woods: a background tab pauses the encounter wait (still to be confirmed by you) | `560cbf1` |
| BUG-VIS-06.3, .4 | Rain Corridor recompile race; dead shader line | `d39efc8`, `0692b48` |
| PERF-02 | 30 fps for Visa Window, Residence, Packout Day (per-world cap, not `HEAVY_WORLDS`) | `c3ae62b` |
| D3, D4 | Landing and drawer: superseded by Night Desk (one Play button, four featured taskings, stations opened from the station name, Mix / Backdrop / Sprint with Fine-tune) | redesign |
| FEAT-01, FEAT-08, D11 | Mini Player and Diplomatic Passport built | `d4a4f96` and after |
| Part V `activeTaskingId` | Already exists as `taskingId` (set, cleared and saved as `lastTasking`). Reuse it; do not add a second field | `bc9e98e` |

## Do not do (wrong, or rejected before for reasons that still hold)

| Runbook id | Why |
|---|---|
| BUG-AUD-01 step 3 | `cancelScheduledValues` can leave a note about 14 dB too loud |
| PERF-03 | `kBiquad` is not imported in `packout.ts` as claimed; the saving is about nil |
| BUG-VIS-05.1 | Not a bug; the `handleContextLost` change strands the renderer on the old world |
| BUG-VIS-06.1 | `dispose()` is never called |
| BUG-VIS-06.5 | Adds up to 75 s of phantom listening per tab return to analytics |
| BUG-AUD-06 (Packout cache, LRU) | Fixed cache of at most 47 buffers, about 20 MiB; a large refactor for no real gain |
| MUS-05.1 | Pause already fades (master ramp, suspend after 600 ms) |
| MUS-04.4 `shapeFor` | Touches about 2% of bars |
| PERF-02 `rcVehicle`, `getExtension` | Negligible |
| BUG-UI-05.2, .3 | `play()` already re-reads reduced motion; the replay case cannot happen |
| BUG-VIS-05.2 neck, 05.3 stars | Not visible / no daylight in Neon City |
| MUS-03 global `pow(j, 0.85)` | Lowers the default peak contrast on every station (0.77 to 0.60 at Journey 55%), the opposite of MUS-02 |

## Real, still open, no product decision needed

These are defects with a safe, local fix. Items marked ♪ change sound and need one listen before release.

**UI and state**

| Runbook id | What is wrong today | Fix |
|---|---|---|
| BUG-UI-04.1 | Cancelling Quiet Hours leaves the sky at midnight | Store the starting time of day; restore it on cancel only if the sky is still midnight |
| BUG-UI-04.4 | Drums end at about 1%, not 0 | Snap to the target when the fade completes |
| BUG-UI-04.5 | The faded levels are saved as the last mix, so a reload starts quiet | Save the pre-fade levels |
| BUG-UI-08.3 | Surprise on Felt Piano writes a meaningless `sv:'alt'` into the link | Randomise the piano voice instead |
| BUG-UI-08.4 | "Reset the whole mix" does not reset the piano voice | Reset it to Felt (links unaffected) |

**Audio**

| Runbook id | What is wrong today | Fix |
|---|---|---|
| BUG-AUD-02.1 ♪ | The chiptune arpeggio is about 23 dB louder on Dub than on Lo-Fi at the same slider setting, and is also loud on Zen, Indie, Stutter and Downtempo (it rides the melody trim) | Compensate the trim. Level only, no music changes. Shares with chiptune above 18% get quieter. The audit renders with chiptune at 0, so add a chiptune case to it |
| BUG-AUD-02.2 ♪ | Midnight Sax is replaced above 50% chiptune | Protect it |
| BUG-AUD-03 ♪ | Café Jazz "Voices" is silent in 7 of 9 sections, against the drawer's promise "you will hear it straight away"; Packout leaves out its peak | Let raised Voices sound; both default to 0, so default playback is unchanged |
| BUG-AUD-04.1 ♪ | "Beatless" still plays crashes, rolls, fills and toms | Gate the percussion hooks only. **Not** "force tier 0", which also silences Café Jazz walking bass and comping |
| BUG-AUD-07.3 ♪ | The echo delay is not re-timed on tempo-scaled chapters (ballads) | Call the existing `setDelayTimeForBpm` in `loadChapter` |

**Visuals**

| Runbook id | What is wrong today | Fix |
|---|---|---|
| BUG-VIS-04.3 | Packout Day shows two boxes numbered #23 after about 52 minutes | Renumber the foreground box |
| BUG-VIS-06.2 | The Inbox Desk sidebar Drafts count is blank (the footer says 17) | One-liner |
| BUG-VIS-01.3 | Residence guest 0 holds the phone and the glass in two right hands, and casts no shadow | One-liner each |
| BUG-VIS-03.2, .3 | 8-Bit Woods: the toll bridge has open water through its deck; the courier walks through the ferryman | Small |

**Docs:** add `diplofi:passport` and `lastTasking` to the runbook's compatibility invariant. Note that the shader-compile and smoke gates are scripts in `docs/v3/handoff/test-scripts/` (17 programs), not npm scripts.

## Decision points

Each has a recommendation. Pick, change, or say "skip".

### DP-1. May existing cable codes and share links change what they play before release? (governs about a dozen items)

The items affected:
- BUG-AUD-05 (Beat lock splitting);
- MUS-01 (Jazz form; Zen and Ambient pacing);
- MUS-02 / D8 (peak reachability);
- MUS-04 (Dub motif, more Dub and Garage progressions, Packout keys);
- MUS-05.2, .3 (peak fills, shorter first intros);
- D7.

Each of them, as written, re-rolls random choices for existing codes: the same `DUBLIN-3592` plays a different piece. The share-link format still decodes; the music behind it does not stay the same. The plan never says this.

- **A (recommended):** freeze the music for release. Ship the defect fixes above, then take the music changes as a deliberate "v4 sound" later, with a full audit and a listening pass.
- **B:** accept the changes now, and say so in the release notes ("cable codes from before today play differently").
- **C:** case by case below.

### DP-2. Repository visibility and license (runbook D1)

The premise is accurate:
- The repository is public, with 0 forks.
- It has no LICENSE file and no `license` in `package.json`.
- `deploy.yml` publishes to GitHub Pages on every push to `main`, with `www.myfspal.com/diplofi` as the canonical address.
- `audio-check` takes about 29 min (the runbook says about 20) and does not block the deploy.

- **A (recommended if it stays a free flagship):** stay public and add a short source-available license.
- **B:** go private. That loses free Pages and unlimited Actions minutes, and `audio-check` would need to move to manual.

### DP-3. Taskings (runbook D2 and Part V)

The runbook's clone count is understated and inconsistent. Diffing each tasking against its station shows nine near-clones. The roster then retires two taskings it never called clones and keeps two it did.

On HEAD there are 13 taskings in 4 groups, with four featured on the landing.

- **Retire any?** Recommended: **retire none.** Retiring Night Shift, Reception, Packout or CODEL Inbound conflicts with your 13 Dec decisions and the Night Desk featured set.
- **Sprint cadence per tasking** (applied only when no sprint is running, e.g. Urgent Cable 15/3, Deep Analysis 50/10, Long-Haul 90/15):
  - Recommended: yes. It is what makes a tasking more than a station preset.
  - It is the runbook's best idea in Part V.
- **Staffer on Duty in share links** (`oc:1`, optional field, safe for old links), plus a switch under Backdrop on Tropical Coast. Recommended: yes. Today a shared Staffer-on-Duty link loses the laptop and phone.
- **Renames:** "FSI Study" (for Language Study), "Consular Line" (for Visa Line Patience), "Post-Briefing Wind-Down" (for …Decompression).
  - Recommended: keep the current names.
  - If Language Study is renamed, its Passport note ("Three hours on Language Study") changes with it.
- **"Wind-down" tasking arming Quiet Hours:** your call.

### DP-4. Quiet Hours behaviour

These choices sit alongside the fixes listed above.

- **While the music is paused:** should the fade pause too, or keep running on the wall clock? Recommended: pause with the music.
- **On Reset, opening a saved mix, choosing a tasking, or opening a link:** should Quiet Hours cancel, or carry on fading from the new levels? Recommended: cancel, with the existing "Mix restored" toast. Undo of a mix change should cancel too.

### DP-5. Chiptune on Café Jazz and PCS Packout (runbook D5)

The slider does nothing on those two stations, and nothing below 18% anywhere.

- **A (recommended):** hide the slider on those two stations (or show it disabled, with a one-line note), and start the effect gently from 0% instead of jumping in at 18%.
- **B:** build an 8-bit layer for them.

### DP-6. Journey at 0% (runbook D6)

At 0% there are still breakdowns, snare rolls and drop-outs (the contrast floor is 0.14).

- **A (recommended):** Journey below 5% becomes a true steady loop with no structural surprises. Default codes are unaffected (default Journey is 55%).
- **B:** leave Café Jazz and Packout their phrasing.

Reject the global curve change in either case (see "Do not do").

### DP-7. Café Jazz chapter length (runbook D7; needs DP-1)

The claim is true for AABA tunes, about half the book. Every chapter runs 9 choruses: 11m31s at 100 BPM and up to 16 min as a ballad, whatever Journey is set to. The head-out return is unreachable. Blues chapters are already about 4m20s.

- **A:** a dedicated jazz form, about 5 to 6 min (head, two solos, trading fours, head out).
- **B:** half-chorus intro and outro, plus a reachable head-out.

Both change existing jazz codes. Recommended: A, after release, per DP-1.

### DP-8. Peak arrangement at default sliders (runbook D8; needs DP-1)

The numbers hold, and the behaviour is real:
- Only 5 of the 15 drummed stations reach their fullest drums at default settings.
- Lo-Fi strings and choir, Bossa strings, Dub's pad and Tropical choir need Energy a little above default.
- 8-Bit Quest misses by 0.006.

- **A:** raise the curve for everyone.
- **B:** fix only the near-misses.

Recommended: B, starting with 8-Bit Quest. It is taste, not a defect: these layers open at Energy of about 54 to 60%.

### DP-9. Inbox Desk interactivity (runbook D9)

- **A:** calendar pop-ups, IT banners, steam and a few clicks.
- **B:** A plus email triage.
- **C:** visual only.

You have said the fake client is fine. Pop-ups that imitate "Smart Card Removed" or "Mandatory Cybersecurity Refresher" make a convincing government screen more convincing. Recommended: **C**, with any pop-ups clearly jokey and never system-styled.

### DP-10. PCS Packout "Empty House" mode (runbook D10)

A second mode: solo guitar and room only, no foley. It can be added with the current mode left identical, so codes are unaffected. Your call; it is a feature, not a fix.

### DP-11. Other small behaviour choices

| # | Question | Recommendation |
|---|---|---|
| a | Café, surf, brown noise, hearth and cabin also make scenes "damp" (window droplets, Woods rain, train haze), because the one level slider drives them. Should only Rain look wet? It changes how some existing links look | Yes, only Rain looks wet |
| b | On the welcome screen, `[` `]` and the digits change the station named on the Play button, M mutes, and `?` opens the guide. Guard them? | Keep them; they read as a preview. Only stop ↓ from silently unmuting |
| c | Should Today's mix respect a pinned backdrop? | Yes |
| d | Should Surprise force the Rain ambience when weather is pinned to rain? | No |
| e | Picking a drum pattern on Felt Piano with drums at 0 does nothing audible. Auto-raise drums to 55%? | Yes, matching what picking Rain already does |
| f | Show a one-line note under Weather on worlds where the sky cannot be seen (Deep Field, Residence, Packout, …)? Each needs its own sentence | Yes; I will draft the lines for approval |
| g | Show a toast with the volume when pressing ↑/↓ in zen; toast "Unmute to preview the chime" when muted | Yes, both cheap |
| h | Handover Note also thins rhythm on Café Jazz and Packout ♪ | Your call after a listen |

### DP-12. Scene polish (runbook BUG-VIS; screenshots in `docs/v3/screens/review/`)

| Scene | Finding | Recommendation |
|---|---|---|
| The Residence pianist (`residence-band.jpg`) | Confirmed: no legs, a floating bench, arm beside the keys. The most visible flaw found | Fix: seated legs, bench legs, hands on the keys. Medium shader work |
| Residence guests (`residence-guests.jpg`) | One-armed figures | Add the second arm (small), with the guest-0 fix above |
| Residence drummer, sax, bass | Hidden by the kit or a matter of taste | Skip |
| Visa Window queue (`visa-queue.jpg`) | "Decapitated" is overstated: the figures read as a deliberate pawn style with a small head gap. The rope is drawn behind figures who stand behind the posts | Keep the style. Fix the rope depth only if you notice it |
| Packout Day (`packout-duplicate-23.jpg`) | Duplicate #23 (fix above); labels repeat (KIDS ROOM ×3) | Vary labels: your call. Missing J/Q/V/Z glyphs: no label uses them today, so add them only when new labels need them |
| Neon City | Stars at "daylight" | Leave it: there is no daylight there |
| Deep Field strays (pouch, flag) in the Field Log | A new feature | Your call |

### DP-13. First-visit size vs offline (runbook PERF-01)

The bundle has grown:
- Main script: 969 kB raw, 316 kB gzip (920 and 300 at `fc3eac4`).
- First visit: about 483 kB gzip including fonts.

The "under 300 kB first visit" target conflicts with offline use: the service worker precaches every chunk, so splitting moves bytes later but does not remove them. Shader loading is synchronous, so splitting is a large, risky change.

- **A (recommended):** keep offline-complete. Strip comments and whitespace from shader text at build time (estimated −30 kB gzip, untested). No code splitting before release.
- **B:** split worlds and stations (large; after release). PERF-04, the `WorldController` refactor, goes with B only.

### DP-14. Next features (runbook D11, Part VII)

Mini Player and Passport are built. Not built:

| Feature | Notes |
|---|---|
| FEAT-03 Audio only (0% GPU) | `SPEC-REVIEW` rated it high, for locked-down laptops |
| FEAT-04 Hallway knock (`D` to duck) | The key is free. It pairs with a duck button in the Mini Player |
| FEAT-06 Lineup / composer card | — |
| FEAT-02 Watch Floor Sync | — |
| FEAT-05 Workday Arc | — |
| FEAT-07 Laptop-speaker bass | Needs a real listen on laptop speakers first |

Recommended order: **FEAT-03, then FEAT-04** (with a duck button in the Mini Player).

Other open choices:
- The Mini Player could also show the dispatch line, as the runbook suggests (it does not today).
- The runbook suggests Passport stamps the build does not have: Consular Stamp at Visa Window, Moving Day at Packout, Courier Sighting in 8-Bit Woods, Deep Field discoveries from the field log, and "Night Watch" past midnight (close to Night Differential). Adding them is new copy for you to approve.

### DP-15. Creative menu (runbook Part VI)

The "zero overlap" claim is false.

**Already there:**
- "The chair is on a journey." is already in the Inbox Desk story.
- So is the receiving-line reminder.

**Near-duplicates of existing lines or encounters:**
- Encounters: Rival Courier ≈ the relay courier; Badger ≈ the sheep; Customs Hound ≈ the border; Lost Traveler ≈ the crossroads.
- Lines: Car 3, the fender flag, "Acting …", the representational voucher, the welcome kit, Country Team, the soft handshake, the commissary.
- Packout already has a pet carrier and a lamp.

**New and clean:**
- The step-down transformer; the SF-702 safe check; Fly America; the DPO 108-inch box; the SCIF phone locker; VPN reconnecting.
- The mug and transformer space strays.
- The tea cart, motorcade, fallen log and seal re-press encounters.
- Above the Weather's first story chapter (today at 44 to 57 min) moving to about 20 min, so a 25-min sprint sees one.

**Branding:**
- "E2 Solutions" (the real travel system) and "SMART" (the real cable system) are named as senders or systems. Recommended: genericize them ("the travel system", "the cable system"). Your call.
- "Fly America Act" is a law, which is fine.
- No seals, logos or real people.

Tick the ones you want; I will de-duplicate them against the existing copy.

## Still open from before

- Confirm `PRODUCT.md`.
- Confirm the 8-Bit Woods background-tab pause (BUG-04 / BUG-VIS-03.1).
- Listen to PCS Packout and Café Jazz.

## Suggested release order

1. **Release fixes** (no decision needed): the "Real, still open" list above.
2. **Small decisions:** DP-3 (cadences, `oc:1`), DP-4 (Quiet Hours), DP-5 (chiptune), DP-6 (Journey 0), DP-11 and the DP-12 pianist.
   Gates: build, flows, compat, audit (with a chiptune case added), smoke run on the production build, and a listen.
3. **After release:** the music changes under DP-1, DP-13 B, and the next features and creative items (DP-14, DP-15).

## Not verified

- Nobody listened. Audio verdicts come from code, computed numbers and one tier-calculation script.
- Not rendered: 8-Bit Woods encounters, Night Train, Deep Field and Tropical Coast (read only).
- The GitHub Pages custom domain (the API call was refused).
- Real GPUs, browsers other than Chromium, and real devices.

## Owner's decisions (14 Dec 2026)

Answered in the session's question prompts. These replace the recommendations above where they differ.

| DP | Decision |
|---|---|
| DP-1 | **Change the music now, and say so.** The music items may go in before release; the release notes must say that cable codes and links from before the release play differently. Each change still gets the audit and a listen. (Recommendation was to freeze.) |
| DP-2 | Stay public; add a short source-available license. |
| DP-3 | Retire no taskings; keep the current names. **Yes** to sprint cadences per tasking (only when no sprint is running) and to Staffer on Duty in links (`oc:1`) with a switch under Backdrop on Tropical Coast. **No** to the wind-down tasking arming Quiet Hours. |
| DP-4 | Quiet Hours pauses with the music. Reset, a saved mix, a tasking, a link or undoing a mix change cancels it ("Mix restored" toast). |
| DP-5 | Hide the Chiptune slider on Café Jazz and PCS Packout; the effect starts gently from 0% instead of at 18%. |
| DP-6 | Journey below 5% is a true steady loop on every station. |
| DP-7 | **Café Jazz gets a proper jazz form** (head, two solos, trading fours, head out; about 5 to 6 min), before release under DP-1. |
| DP-8 | Fix only the near-misses, starting with 8-Bit Quest. |
| DP-9 | **Visual only, no interaction, but include all the "overwhelming" elements as concept**: calendar pop-ups, IT banners, steam and the rest, drawn into the scene. Wording stays fictional and jokey, and nothing is styled as a real system dialog. |
| DP-10 | Packout "Empty House": after release. |
| DP-11 | a yes (only Rain looks wet); b yes (keep landing previews, stop ↓ unmuting); c yes (Today's mix respects a pinned backdrop); d no (Surprise does not force Rain); e yes (drums auto-raise to 55%); **f changed: on worlds where the sky cannot be seen, remove the Weather option entirely** instead of a note; g not chosen (no zen volume toasts); h yes (Handover Note thins Café Jazz and Packout too, after a listen). |
| DP-12 | Fix the Residence pianist and the guests' second arms (with the guest-0 fixes); vary the Packout box labels (add J/Q/V/Z glyphs if new labels need them); fix the Visa queue rope depth. Pawn style stays. |
| DP-13 | Keep offline-complete; strip shader comments and whitespace at build time. No code splitting. |
| DP-14 | Next: FEAT-03 Audio only, then FEAT-04 Hallway knock (`D`, with a duck button in the Mini Player); more Passport stamps (Consular Stamp, Moving Day, Courier Sighting, Deep Field discoveries; copy to the owner first). Not chosen: the dispatch line in the Mini Player. |
| DP-15 | Add the clean new lines and strays, the new encounters (tea cart, motorcade, fallen log, seal re-press), genericize "E2 Solutions" and "SMART", and move the first Above the Weather story chapter to about 20 min. Duplicates are dropped. |

**New Passport requirements (from the DP-15 and follow-up answers):**
- A stamp for seeing every encounter.
- Very rare random encounters, each with its own stamp.
- The Passport shows the total number of stamps ("Stamps 9 of N") with blank, unlabelled slots for the missing ones. How a stamp is earned is never shown before it is earned. Rare encounters count in the total and look like any other blank. An earned stamp shows its name and note. Home Leave stays a blank like any other, so going away is never advertised.
- **Moving browsers:** a transfer code. "Copy passport" gives a short text code; "Restore passport" in the other browser takes it and merges (higher hours, every stamp kept). No server and no network request. The code holds only the Passport record, never cable codes, links or pouch names.

**Order of work:** the no-decision fixes first, then DP-3, DP-4, DP-5, DP-6, DP-11 and DP-12, then the music under DP-1 (DP-7, DP-8 and the rest, each with the audit and a listen), then DP-13, DP-14 and DP-15. New Passport copy goes to the owner before it is final.

## Owner's answers on encounters and open points (14 Dec 2026, later)

- **Very rare encounters:** one roll per page load, 1 in 25. On a hit, one rare encounter not yet seen is armed and appears a few minutes after its world is opened; each has its own Passport stamp. The very rare ones: the 8-Bit Woods courier in the Visa Window line; a neon motorcade passing above or below the viewer in Rain Corridor; a carrier pigeon in 8-Bit Woods bringing a message ("Frequent Walker Club: 1,000,000 steps!", "Per Diem Update: $0 Lodging", "Extra Mile Award: Pouch Quest") shown in a pixel text box in the scene.
- **Regular rotation (not rare):** on Endless Range a very distant rocket launch (any time) or fireworks (night only); in 8-Bit Woods a horse-and-carriage motorcade the courier waits for (DP-15's motorcade), an inn where the courier hands over the pouch and picks up a new bag, and DP-15's tea cart, fallen log and seal re-press.
- **BUG-04:** keep the pause (background-tab time pauses the 8-Bit Woods wait).
- **License:** left to us. The source-available text stays; the contributions clause now grants the owner full rights to a contribution (so a later relicence stays possible). A lawyer's look before the repository goes public is advised.
- **E2 Solutions / SMART:** neither appears in the app; new lines stay generic.
- **Above the Weather:** the first story chapter now comes 17-22 min in.
- **Release notes:** keep the draft current; not releasing yet.

