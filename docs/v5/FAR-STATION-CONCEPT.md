# Far Station: scene concept (draft for the owner)

> Status: concept, 18 Dec 2026. Nothing here is built except the Phase 0 step it depends on (Space Ambient now opens on Deep Field, with the joke strays off). **All copy is draft and waits for the owner's approval**, as with every scene before it. This turns runbook WO-1.4 into something buildable: a premise, a station, events, encounters, copy, and what it replaces.

## The idea in one paragraph

Space Ambient's post title is already **Orbital Attaché**. Far Station is that attaché's post: **the farthest embassy there is**, a ring station on a slow orbit around a ringed gas giant, months from anywhere. The camera is on a long, unhurried orbit of its own around the station. You never go inside, and nobody makes a joke at you. The Foreign Service connection comes through **routine, not gags**: the night watch, the pouch run, a cable going home, someone's tour ending, a queue at the consular dock. Embassy life goes on in small lights against a very large dark, and that contrast is where the awe comes from. That matches what the runbook asks for (awe, not whimsy) and what the rest of DipLoFi does (the trade's own language, kind, never needing explanation).

## Three directions

| | **A. The Ring** (recommended) | **B. The Attaché's Window** | **C. The Relay Line** |
|---|---|---|---|
| What you see | Outside. A slow orbit past the embassy ring, the gas giant behind it, dust in the light | Inside looking out. The edge of a desk, a nameplate, a cable printer's standby light; the station's ring and the planet through a tall window | Travel. An endless glide down a line of relay buoys toward a station that is always ahead, never reached |
| Kind | Infinite (orbit never repeats exactly: orbit phase, planet rotation and ring shadow have unrelated periods) | Postcard (fixed framing, living light) | Infinite |
| FS connection | Strong, through the station's modules and the events at them | Strongest: it is literally an office | Weak: the buoys are the courier route, but it reads as "space corridor" |
| Awe | Highest: scale contrast between a small lit ring and a vast planet | Medium: framed, cosy, more Residence than Futurescapes | High in motion, low in identity (close to Deep Field) |
| Cost on an integrated GPU | Medium: analytic planet, SDF ring, half-resolution dust | Low: mostly a 2D layered postcard | Medium |
| Risk | Getting the ring silhouette to read without franchise echoes | Feels like a second Inbox Desk; less "space" | Too close to Deep Field to be worth a new world |

**Recommendation: A, with one idea borrowed from B.** About once an hour the orbit swings close past the chancery ring, close enough to see one lit window and the shape of a desk lamp in it. That is the duty officer, and the only time the scene gets intimate. C is not recommended; Deep Field already does "drift forward forever".

## The station (direction A)

No flags, seals, emblems or anything that reads as a real agency, country or franchise. The station's identity comes from its parts and lights, and the one mark on its hull is **the DipLoFi device** (already drawn in GLSL for the mug, `sharedMarks.ts`). It catches the sunlight once per orbit, for a few seconds.

| Part | What it looks like | What it does in the scene |
|---|---|---|
| **The Ring (Chancery)** | A torus seen at a shallow angle, a warm band of windows along its inner face, a few running lights | Window band brightens and dims with "station day"; one window stays lit on the night watch |
| **The Spindle** | The axis the ring turns on: a long dark column, docking collars at each end | Ships dock here (pouch run, relief ship, CODEL) |
| **Comms mast** | A long boom with one dish and a beacon at its tip | The beacon answers the music's horn call (WO-1.3); a finished sprint sends a cable (below) |
| **Consular dock** | A short arm off the ring with a green approach light | Small craft queue here on the Visa Line encounter |
| **The Residence** | A small separate sphere on a tether, amber windows | Lights up for a reception; otherwise one lamp |
| **Post One** | A single steady white light at the main airlock | Never goes out. It is the scene's constant |
| **The old station** | Far off, a dark, half-built ring with no lights at all | Rare encounter and the Unease events' home (below) |

The planet: a ringed gas giant, banded in desaturated teal, amber and blue, with a terminator line and an atmospheric rim glow. Its rings throw a thin shadow across its face. The palette is the runbook's (teal, amber, desaturated blue, film grain, light bloom), and it sits comfortably next to the app's night blue and brass.

**Time of day = station time.** The listener's Time of day picks where the station is in its orbit:

- **Dawn:** the terminator on the right, the station coming out of shadow.
- **Golden:** a fully lit crescent, the ring lit from the side.
- **Twilight:** the planet half lit, the station's window band brightening.
- **Midnight:** the station in the planet's shadow. Only its own lights, the rim glow and the stars.

Living sky turns this into one orbit every 24 minutes, as in the other worlds. Far Station joins `SKYLESS_WORLDS` (no weather).

## Events: the scene answers the music and the work

These are tied to things DipLoFi already knows. None needs new user controls.

| Trigger | What happens | Notes |
|---|---|---|
| **Horn call** (WO-1.3 distant horn, every 90–180 s) | The comms mast beacon swells and fades, about 3 s, a half-beat after the horn is heard | Until WO-1.3 lands, the beacon breathes on its own slow cycle |
| **Unease event** (WO-1.3, default 0.15 ≈ one per 8–12 min) | The scene dims about 15% over 4 s, a vast slow shadow crosses the planet's face (the old station passing between camera and sun), then light returns | Never a sudden change: ≥ 1.5 s attack, as the audio rule |
| **Section changes** (intro → groove → … → outro) | Build and peak: ring window band brightens a little; breakdown: dust in the light thins; outro: ring dims to night watch | Already available from the sequencer's section label |
| **Sprint running down** | The app's existing "sky deepens as the sprint runs down" becomes: the ring's lights slowly dim toward the night watch | Same signal the other worlds use |
| **Sprint finished** (sprint payoff) | **Cable transmitted:** the dish turns a few degrees, a thin pulse of light travels out along its beam and is lost among the stars; the beacon blinks twice (acknowledged) | One-line note in the watch log (below). Under reduced motion: the beacon blinks only |
| **Break** | The relief shuttle's lights idle at the spindle; nothing else happens | A break should look like a break |
| **Handover note** (last 30 s of a sprint) | Post One's light is the only one brightening | Quiet, already the audio meaning of Handover note |
| **Quiet hours** | Ring windows go out one by one over the 20 minutes, Post One stays | Mirrors the audio hush |

## Encounters

Same rules as Deep Field and Orbital Horizon (`spaceDrift.ts`): the first 3–5 minutes in, then one every 10–15 minutes, dealt from a shuffled bag so each is seen before any repeats, never the same twice in a row, each 30–90 s long. Ids are `far:<kind>` in `encounters.ts`, filed by the Passport the first time they are seen. They are drawn inside the world's own shader (positions and lights from the CPU), not as separate programs.

Each encounter has a one-line **watch log** entry that fades in at the lower corner in the app's mono face, like a log line, for about 8 s: `FAR STATION · WATCH LOG · 03:42`, then the line. It is read once by screen readers, as the brook lines are. Times are station time, made up from the scene clock.

| Id | Encounter | What you see | Watch log line (draft) |
|---|---|---|---|
| `far:pouch` | **The pouch run** | A small courier craft with two running lights crosses from the left, slows, docks at the spindle; its lights go out | `Pouch run docked. Nothing to sign for. Yet.` |
| `far:cable` | **Cable home** | (Sprint payoff, above; also dealt rarely without a sprint) | `Cable transmitted. Reply expected in eleven days.` |
| `far:relief` | **Wheels up** | A long transport leaves the far docking collar, engines a soft glow, recedes toward the planet until it is a star | `Relief ship departed. Someone's tour is over. Safe travels.` |
| `far:visa` | **The queue** | Six or seven tiny craft hold in a line off the consular dock, each a dot of light; one moves up | `Consular dock: queue holding. Number 41, please.` |
| `far:reception` | **Reception at the Residence** | The Residence sphere lights up fully; a slow sweep of light runs around its windows | `Reception at the Residence. The canapés are freeze-dried.` |
| `far:codel` | **CODEL inbound** (rare in the bag: one in three rounds) | Three craft in loose formation approach; every module on the station lights at once | `CODEL inbound. All modules lit. Nobody panic.` |
| `far:aurora` | **Aurora** | A slow green-violet curtain at the planet's pole, 60 s | `Aurora on the primary. Logged for the record.` |
| `far:ringglint` | **Ring glint** | The planet's ring catches the sun in a slow traveling glint | `Ring glint, bearing 040. Nothing further.` |
| `far:comet` | **Comet** | A small comet with a faint tail crosses the upper third, very slowly | `Comet transiting. No visa required.` |
| `far:oldstation` | **The old station** (rare: 1 in 25 visits, as the other very rare encounters) | The dark half-built ring passes close; for a moment one light flickers on it, then nothing | `Former post, closed before your time. Records retired. A light was seen. It was not.` |

Reasons for the choices:

- **Every encounter is something an embassy does or a sky does.** None is an object played for laughs. The humour is only in the log lines, dry and kind, as with the brook lines.
- **CODEL, the queue and the reception** echo existing taskings (CODEL Inbound, Visa Line Patience, National Day Reception), so long-time listeners get the reference without needing it.
- **The old station is the one haunting note.** It gives the Unease events somewhere to live and a quiet story (posts close; records are retired). It is rare, slow and never startling.

**Postcards from the Pouch on Far Station:** with the new switch on, a moving box may drift past too, and the watch log reads `Item adrift, marked "SEND THIS TO THE OPPOSITE SIDE OF THE WORLD". Holding for pickup.` Off by default, as on the other Space Ambient scenes.

## Copy (all drafts)

- **World name and subtitle:** **Far Station**, "An embassy in orbit, from the shuttle window" (changed for the Arrival Window, 19 Dec 2026; it was "An embassy in orbit, lights on for the night watch").
- **Landing line** (the "Tonight's view" footnote): "Tonight's view: Far Station, the farthest post there is".
- **Toast on first visit:** "Far Station. The farthest post there is. Post One is staffed."
- **Space Ambient dispatches** to add, shown only while Far Station is the world:
  - "Far Station reporting: all modules nominal, all inboxes far away."
  - "The pouch is due in eleven days. Nothing in it is urgent. Nothing ever is, out here."
  - "Night watch. One light on in the chancery. It is yours."
  - "Hardship differential: high. Commute: none."
  - "Home leave is a long way down."
  - "The orbit is the only meeting today. It runs on time."
  - "Post One reports no visitors. Post One always reports no visitors."
  - "The ring turns. The cable waits. Breathe."
- **Passport:** an entry stamp **FAR STATION** (blue ink), and one endorsement for seeing the old station, **POST CLOSED / RECORDS RETIRED** (grey), in the style of DOWNSTREAM and CONTINGENCY / PLANNING.
- **Possible tasking** (optional): **Far Post Night Watch**, "Deep work at the farthest post. Nobody calls." Space Ambient, Far Station at midnight, 90/15. Listed under More taskings only; the welcome screen stays at four.

## What it replaces and what it changes

| Thing | Today (after Phase 0) | When Far Station ships | Why |
|---|---|---|---|
| **Space Ambient's default world** | Deep Field (changed in WO-0.6, commit `2831fa3`) | **Far Station** | The station's music and its scene finally belong together |
| **Deep Field** | Dub Techno's default; Space Ambient's for now | Dub Techno's default; still pickable on any station | Unchanged scene; Dub keeps its strays and field log |
| **Orbital Horizon** (postcard) | In the picker; old links that name it still show it | **Kept for now**, in the picker; decide after 30 days of `diplofi_world` counts whether to retire it from the picker (old links would still show it) | Retiring it outright breaks nothing in the music, but it is the only home of the meteor shower; let usage decide |
| **Space drift (strays)** | Off on Space Ambient unless Postcards from the Pouch; neutral asteroid, satellite, meteors instead | Far Station has its own encounters; the strays appear there only with the switch on | One rule for the whole station: awe by default, jokes opt-in |
| **Field log** | Deep Field only | Unchanged; Far Station's record is the Passport's encounter list | No second log to maintain |
| **Space Ambient music** (WO-1.3) | Unchanged | Its horn and Unease voices drive the beacon and shadow; nothing in the music depends on the scene | Audio stays deterministic per cable code; the scene only listens |
| **Share links and cable codes** | | A new world id `farStation` (optional, as every new id). Old links decode exactly as before | Hard rule: old `#v=…` links and codes play the same mix |
| **Passport "everything" endorsement** | Needs every encounter on every road | New `far:*` ids raise the bar for anyone who has not earned it yet; anyone who has keeps it | Same as when the brook encounters were added |

**Order of work.** This stays where the runbook puts it (Session B, WO-1.4), with the owner reviewing at each step:

1. **Static still.** Planet, ring and lights at the four times of day, as screenshots for the owner. No encounters. This is where the silhouette gets approved (no franchise-like shapes).
2. **Orbit and light.** Camera orbit, Living sky, the Laptop saver tier, and governor hooks. Gate: ≥ 50 fps at the default resolution on an Iris Xe-class laptop, ≤ 2 ms extra at the Laptop saver tier.
3. **Events.** Sprint payoff (cable), sprint dimming, Quiet hours and section brightness. Horn and Unease hooks are stubbed until WO-1.3.
4. **Encounters and watch log.** The ten above, with Passport ids, the stamp and the endorsement.
5. **Default switch.** Space Ambient opens on Far Station. README, release notes and "What's new".

## Decisions for the owner

1. **Premise:** is "the farthest embassy there is, where the Orbital Attaché is posted" the right Foreign Service hook? Or should it be a consulate, or a station with no stated status?
2. **Direction:** A (The Ring, with the close pass by the duty officer's window), B, or C?
3. **The DipLoFi device on the hull:** yes or no?
4. **Orbital Horizon:** keep it in the picker (recommended), or retire it from the picker once Far Station ships?
5. **The old station** as the one haunting note, and its endorsement: in or out?
6. **Copy:** approve, edit or strike any line above (world subtitle, watch log lines, dispatches, stamp, tasking).
7. **The optional tasking** "Far Post Night Watch": add it, or not?

## The Arrival Window (owner's brief, 19 Dec 2026)

The owner chose to watch the station from a shuttle on approach: "a simple viewport looking at a scene like the original with a slightly more elegant and detailed ring station. The border of the scene is metal showing you're in a ship approach the station. Electronic notice board at the top of the window scrolls different messages. Maybe your pouch bag or carry on luggage rests in the corner. The outside should be the focus." After the round-2 boards: "Modern frame and smoked glass, go ahead and build it. I'll review the copy."

Built: a modern satin frame with soft corners, the finer station (a bracing ring, six spokes with lights, a domed chancery, radiator fins, a seamed outer wall with two rows of windows), the pouch on the sill, and a smoked-glass notice board that shows one whole line at a time with a slow fade. The board's lines are in `src/visuals/fsBoard.ts` (`FS_BOARD`) and are drafts until the owner's copy review; the full script is the "Every line, event, encounter and stamp" board on the design canvas.


## The planet (owner's choice, 19 Dec 2026)

The owner picked the storm giant, made darker and grittier: rust and slate bands with eddies, a great storm in a soot collar with lightning on the night side, sooty rings, a worn and grimy window, sodium lights and film grain (design canvas board 9). Every line of copy for review is in `docs/v5/FAR-STATION-COPY.md`.

## Step 4 built (19 Dec 2026)

Encounters with the watch log and the board, the shadow with its audio, the dispatches, the landing line, the first-arrival toast and the Passport stamps, from the owner's copy review. Added at the owner's request: the diplomatic courier, lights on the primary, and the unidentified vessel (the rarest encounter, with a stamp in a made-up script), and the answering light (another post blinks back at our beacon). Every line and what is still draft: `docs/v5/FAR-STATION-COPY.md`. Build notes: `docs/v5/HANDOFF.md`.

## Step 5 built (19 Dec 2026)

Space Ambient opens on Far Station, version 5.2.0, with the Far Post Night Watch tasking. Build notes: `docs/v5/HANDOFF.md`.
