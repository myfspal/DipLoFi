# Handoff spec: verified priorities

A check of the "Engineering & Product Handoff Spec" against the code at fc3eac4. Two verification passes ran the app in headless Chromium (software renderer) and read the source: one for audio, one for rendering, lifecycle and bundle size. Nothing under `src/` was changed.

**Overall:** the spec's facts are mostly right and its file references are accurate. Its severities run high, one bug does not exist, four proposed fixes would cause new problems, and it missed three things. Its phase order (bugs, then performance, then polish, then features) is sound; the contents of PR 1 need trimming.

Legend: **Agree** = real and the priority is right. **Partly** = real but overstated, or the fix needs changing. **Disagree** = not real, or not worth doing.

## High: do first

| Item | Spec said | Verdict | What we found | What to do |
|---|---|---|---|---|
| BUG-01 Packout drops guitar notes | High | **Agree, and it is worse** | The pickup note is silenced in 32 to 42% of bars in build and peak sections, 8% of intro bars, 15% of outro bars. No clicks (spec said clicks). | Apply fix steps 1 and 2 only. Hoist the random draws in their current order first, or every existing cable code plays differently. Skip step 3: it can leave a note about 14 dB too loud. |
| BUG-08a Café Jazz stalls on first play | Medium | **Agree, raise it** | 126 to 431 ms main-thread freeze once per fresh session. The spec's cause (pedal keys) is wrong; the real cause is that the station renders all its own buffers synchronously with no idle path (`jazz.ts:152-164`). | Give Café Jazz the same idle-time rendering Packout has. Needs a new hook: the sequencer cannot know the combo's first-bar keys. |
| UX-01 landing, UX-02 drawer tabs | P3 | **Agree, raise it** | The design critique independently rated these the top three problems: 32 options on the landing, primary button half cut off at 1366x768, station picker 1,198px down a tab called "Sound". | Do these as part of whichever v3 vision is chosen, not as a separate pass. UX-01's "6 taskings plus 16 stations" is still 25 options; go to 4 plus disclosure. |
| UX-05 Audio only mode | P3 | **Agree, raise it** | There is no path that skips WebGL. Laptop saver only lowers frame rate and resolution. The fallback canvas repaints a near-static picture at up to 60 fps. | Build it. It is the setting the locked-down-laptop listener needs most. The spec's claim about software rendering on enterprise laptops was not checked. |
| FEAT-01 Mini player, FEAT-05 Passport | P4 | **Agree, raise it** (owner's pick) | No conflicts in the code. `D` is unbound. Passport data (`stationsHeard`, `lifetimeSprints`, field log) already exists locally. | See the v3 visions; each one mocks both. |

## Medium: worth doing, cheap or contained

| Item | Spec said | Verdict | What we found | What to do |
|---|---|---|---|---|
| BUG-06 Space skips the quest intro and pauses music | Medium | **Agree** | Reproduced. Only happens when focus is not on a button; once a day, one station. Two of three sub-claims are trivial or moot. | Swallow Space during the intro with a capture-phase listener (the spec's `stopImmediatePropagation` depends on registration order). Fix Q on a focused slider. |
| BUG-03 waiters' trays clipped | High | **Partly: real, lower** | Permanent at Golden time of day, not a transient "setup phase". The station default is twilight, so most listeners never see it. | One-line fix; widen the right bound only. Keep the left bound at 0.05 (the spec narrows it for no reason). |
| BUG-07 stuck pointer cursor | Medium | **Partly: real, lower** | Clears on the next mouse move. | Reset in `rest()`. `detach()` is never reached. |
| PERF-02 60 fps on three calm worlds | P1 | **Partly** | True. The governor only shrinks resolution, never frame rate. | Add a per-world frame cap. Do not add these worlds to `HEAVY_WORLDS`: that also halves resolution and blurs the Visa Window ticket text. 30 fps on walking figures is the owner's call. Skip the `rcVehicle` and `getExtension` parts (negligible). |
| PERF-01 code splitting | P1 | **Partly** | Sizes confirmed: 920 kB raw, 299 kB gzip; first visit 462 kB gzip, about 506 kB once the service worker installs. | The "under 300 kB first visit" target conflicts with offline: the service worker precaches every chunk. Decide which wins first. Cheaper first step: strip comments and indentation from shader text at build time (estimated 299 to 267 kB gzip, untested). Shader loading is synchronous on first frame, context restore and Laptop saver toggle, so async chunks need a new path there. |
| BUG-04 encounters reset after a background tab | High | **Partly: design choice** | The reset is deliberate and commented ("a fresh visit to the woods"). It shortens the wait after the first encounter. "Unreachable" is overstated. | Owner decides: pause semantics or fresh-visit semantics. If changed, `switchWorld` needs an explicit reset. |
| BUG-08d `working` flag outside try/finally | Medium | **Agree, small** | Theoretical. | Two-line fix; also clear `c.current`. |
| AUDIO-05 headphones / laptop speakers | P2 | **Not verified** | Plausible; nobody listened. | Needs a real listen on laptop speakers before building. |
| FEAT-03 Hallway Knock (duck key) | P4 | **Agree** | `D` is free. Pause already fades (see AUDIO-01), so this is mostly a new key and a level. | Cheap; pairs with the mini player. |

## Low: defer, or skip

| Item | Spec said | Verdict | What we found | What to do |
|---|---|---|---|---|
| BUG-05 Cloud Sea after context restore | Medium-High | **Disagree: not a bug** | Could not be reproduced; the code path self-heals. | Do nothing. The spec's extra change to `handleContextLost` would strand the renderer on the old world. |
| BUG-02 overlay opacity conflict | High | **Partly: real, invisible** | All three failure modes exist mechanically. None produces a visible glitch. "Blank screen" is a darkened wallpaper behind a fully readable desk. | Tidy when next in that file: one renderer-owned alpha that keeps writing until settled. |
| BUG-09 applause bleed | Medium | **Partly: mostly guarded** | Bleed is 0.2 to 0.4 s, not 3.5 s. | Defer. |
| BUG-08c Packout "unbounded RAM leak" | Medium | **Disagree** | A fixed cache of at most 47 buffers, 15 to 20 MiB. Not a leak. | Nothing. |
| BUG-08b, 08e | Medium | **Agree they exist, by design / harmless** | Grand piano prewarm is opt-in and intended. | Nothing. |
| BUG-10.1 to 10.6 | Low-Medium | **Mostly agree, hygiene** | 10.2 is unreachable (`dispose()` is never called). 10.3's fix is incomplete (nothing to draw while rebuilding). 10.5 and most of 10.6 are true and trivial. | Take 10.5 and the dead code. **Skip 10.4's analytics fix: it can add up to 75 s of phantom listening per tab return.** |
| PERF-03 k-rate filters | P1 | **Disagree** | `kBiquad` is not imported in `packout.ts` as claimed, and the saving is about nil. | Skip. |
| PERF-04 `WorldController` refactor | P1 | **Not verified** | A pure refactor. | Only alongside PERF-01, if at all. |
| AUDIO-01 pause and resume fades | P2, in PR 1 | **Partly** | Pause already fades (`engine.ts` ramps master volume, then suspends after 600 ms). It is short, not abrupt. | Taste; lengthen if it sounds clipped on a real listen. |
| AUDIO-02 shorter first intros | P2 | **Partly, risky** | Groove stations already enter in 9 to 16 s. The long ones are Downtempo (42.7 s) and Café Jazz (up to 77 s). | A blanket 2 to 4 bar cap cuts phrases and changes what existing cable codes play. If anything, target those two stations only. |
| AUDIO-03 drum variations | P2 | **Partly** | Four density tiers, fills, velocity jitter and hat rolls already exist. | Defer. |
| AUDIO-04 Packout thumb alternation | P2 | **Disagree with the premise** | The change touches about 2% of bars. | Skip step 1. "Empty House" mode is a separate feature idea. |
| UX-03 world groups, UX-04 lineup popover | P3 | **Reasonable** | Not contested. | Fold into the chosen vision. |
| FEAT-02 Watch Floor Sync, FEAT-04 Workday Arc | P4 | **Later** | Nothing to verify. | After the two chosen features. |

## Missed by the spec

- **Café Jazz holds about 20 MiB of buffers with no cap and renders them on the main thread.** The spec flags this pattern only for Packout, where it is already handled.
- **Reduced motion slows every in-world clock to 0.4x.** Frames arrive every 250 ms but the per-frame time step is capped at 100 ms. The 24-minute day takes 60 minutes and encounter waits stretch to 7.5 to 12.5 minutes. Found by reading the code, not run live.
- **Shader source ships verbatim:** about 380 kB of the 920 kB bundle, including roughly 60 kB of comments.
- **The design critique's own list** (`CRITIQUE.md`): no undo on any reroll, phone HUD cannot show the station name, 27 of 32 landing targets under 44px on phone, muted text failing contrast over bright scenes, silent failure when audio cannot start.

## Suggested PR 1

BUG-01 (steps 1 and 2, draws hoisted), BUG-08a (Café Jazz idle rendering), BUG-06, BUG-03, BUG-07, BUG-08d, BUG-10.5 and dead code, the per-world frame cap from PERF-02. Leave out BUG-05, PERF-03, BUG-10.4 and AUDIO-01.

## Not checked

Nobody listened to audio; audio verdicts come from code and scheduled-event traces. The spec's "638 kB before" figure, AUDIO-05, PERF-04 and the software-rendering claim in UX-05 were not checked. Real-GPU behaviour may differ from the software renderer used here.
