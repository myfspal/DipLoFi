# Far Station: every line of copy (for the owner to edit)

Edit the text in place and send this file back. You can also just tell me what you changed. I'll copy your edits into the code, so you don't need to touch any code.

**Status, 19 Dec 2026:** your edits of this file are built in, and Far Station is now Space Ambient's opening scene (step 5, version 5.2.0). Where I changed or added anything, a ✎ note says so. Lines marked *draft* are mine, waiting for you. Each section says where its lines live in the app.

How to edit:

- Change any line, delete it, or add new ones in the same style.
- Keep the `{time}` and `{n}` placeholders where they are. The app fills them in, for example `STATION TIME 23:40` or `ARRIVING IN 12 MIN`.
- **Notice board lines: 44 characters at most, in capitals.** The board shows one whole line at a time and never scrolls, so a longer line won't fit on a phone. The `·` (middle dot) works as a separator.
- Notes in *italics* explain when a line appears. They are not copy.

---

## 1. World name and subtitle

*Shown in the scene picker. In the app: `src/state.ts`, the `farStation` entry in `WORLDS`.*

- Name: Far Station
- Subtitle: An embassy in orbit, from the shuttle window

✎ Built without the full stop: the scene picker shows every subtitle without one. Say if you want it back.

## 2. Landing line and first-visit toast

*Not built yet. From the concept.*

- Landing line ("Tonight's view" footnote): Tonight's view: Embassy Far Station, Hardship Post on the Outer Rim
- Toast on first visit: Embassy Far Station. Outer Rim. No POVs.

✎ Both built. The landing line also follows the time of day ("This morning's view", "This evening's view"), as the other scenes do, and has no full stop, as they don't. The toast shows once, on the first arrival ever, together with the FAR STATION stamp.

## 3. Notice board: the welcome line

*Shown first, as the shuttle window comes into view. In the app: `src/visuals/fsBoard.ts`, `FS_BOARD.welcome`.*

- WELCOME ABOARD · NEXT STOP FAR STATION

## 4. Notice board: the standing rotation

*One line every 40 seconds when nothing else is showing, in this order. `FS_BOARD.rotation`.*

1. NOW APPROACHING FAR STATION · BERTH 2
2. DISTANCE FROM HOME · 4.2 LIGHT-YEARS
3. STATION TIME {time}
4. PLEASE KEEP YOUR POUCH WITH YOU
5. COURIER SHUTTLE 7 · ON TIME
6. CONSULAR ARRIVALS · BERTH 2
7. NO DUTY-FREE ON THIS SERVICE
8. CABIN PRESSURE: DIPLOMATIC
9. WE HOPE YOU ENJOYED CRYO

✎ Line 2 was 48 characters, 4 over the limit. I dropped "FAR STATION ·" (line 1 already says it) and kept your words.

## 5. Notice board: the music's arrangement

*Shown when the music moves into a new section, at most once every two minutes per section. `FS_BOARD.section`.*

- Build: APPROACH LANE CLEAR · VAR APPROVED
- Peak: THE RING IS LIT FOR THE NIGHT WATCH
- Breakdown: HOLDING · TRAFFIC AT THE DOCK
- Outro: LIGHTS DIMMING ON DECK 2

## 6. Notice board: the focus timer

*Shown when the timer runs. These lines take priority over the rotation and the arrangement lines. `FS_BOARD.eta` and the lines after it.*

- Countdown, updated in place during a sprint: ARRIVING IN {n} MIN
- Last minute: FINAL APPROACH · PLEASE STOW YOUR POUCH
- Sprint complete: TRANSMISSION RECEIVED FROM POST
- Break starts: SHORT HOLD · STRETCH YOUR LEGS
- Break ends: CLEARED TO CONTINUE
- Timer reset: APPROACH ABORTED · GOING AROUND

## 7. Notice board: Quiet hours

*`FS_BOARD.quietOn` and `FS_BOARD.quietOff`.*

- Quiet hours on: QUIET HOURS · CABIN LIGHTS LOW
- Quiet hours off: CABIN LIGHTS UP · GOOD MORNING

## 8. Space Ambient dispatches

*Built: on Far Station about one dispatch in three comes from this list, on any station, and they show nowhere else. No length limit, but one sentence or two short ones reads best.*

- Far Station reporting: all modules nominal, low bandwidth.
- The pouch is due in eleven days. Nothing in it is urgent. Nothing ever is, out here.
- Night watch. One light on in the chancery. Post Duty Officer.
- Hardship differential: high. Commute: unbeatable.
- Home Leave transport expected 1237 days.
- The orbit is the only meeting today. It runs on time.
- PAPA ONE PAPA ONE, is there anybody out there?
- DISSENT CHANNEL: the coffee out here is bad. 
- Post One reports no visitors today. Post One always reports no visitors.
- It's a SCIF. But why?
- Proposal to rename it from Country Team to Planet Team: approved.
- Duty Officer received a distress call, from where?
- CLO Field Trip: Space Walk. Suits limited. Space Unlimited.
- The transport shuttle was Fly America Act compliant.  

## 9. Encounters and their watch log lines

*Built. Each encounter writes its log line in the window's upper right corner for about 8 seconds, under a header such as `FAR STATION · WATCH LOG · 03:42`, and puts its board line on the notice board. ✎ The board lines are my drafts, as are the rows and lines marked draft.*

| Encounter | What you see | Watch log line | Board (44 max) |
|---|---|---|---|
| The pouch run | A small courier craft docks at the spindle | Pouch run docked. Nothing to sign for. Yet. | POUCH RUN DOCKED · NOTHING TO SIGN FOR |
| Diplomatic courier (new, draft) | A dark, quick craft holds off the chancery; the courier crosses on a tether with the pouch and back | Diplomatic courier aboard. The pouch never leaves their hand. *(draft)* | DIPLOMATIC COURIER ABOARD · STAND CLEAR |
| Cable home | The sprint payoff (also dealt rarely without a sprint) | Cable transmitted. Reply expected in eleven days. | CABLE TRANSMITTED · REPLY IN 11 DAYS |
| Wheels up | A long transport leaves and recedes toward the planet | Relief ship departed. Someone's tour is over. Safe travels. | RELIEF SHIP DEPARTED · SAFE TRAVELS |
| The queue | Small craft hold in a line off the consular dock | Consular dock: queue holding. Number 42, please. | CONSULAR DOCK · NOW SERVING 42 |
| Reception at the Residence | The Residence lights up; a sweep runs round its windows | Reception at the Residence. The canapés are freeze-dried. | RECEPTION AT THE RESIDENCE · DECK 3 |
| CODEL inbound (rare) | Three craft approach; every module lights at once | CODEL inbound. Everyone up. Nobody panic. | CODEL INBOUND · ALL HANDS |
| Aurora | A green-violet curtain at the planet's pole | Aurora on the primary. Logged for the record. | AURORA ON THE PRIMARY |
| Ring glint | The ring catches the sun in a traveling glint | Ring glint, bearing 040. Nothing further. | RING GLINT · BEARING 040 |
| Comet | A small comet crosses the upper sky, slowly | Comet transiting. MOVE TO SAFE AREA. | COMET TRANSITING · MOVE TO SAFE AREA |
| Lights on the primary (new) | Seven lights come on one by one along a belt of the planet, glow steadily, then fade together | Lights on the primary. Steady, then gone. Not weather. *(draft)* | LIGHTS ON THE PRIMARY · NO SIGNAL |
| The old station (very rare) | A dark, half-built ring passes close; one light flickers | Old chancery still in long orbit, closed before your time. Records retired. | OLD CHANCERY PASSING · DO NOT SIGNAL |
| Unidentified vessel (new, the rarest) | Far off, a long slender seed with lights running along it; it drifts, then stretches to a thread and is gone | Unidentified vessel, far off the ring plane. No flag, no manifest. RSO notified. *(✎ your edit: "RSO notified")* | UNIDENTIFIED VESSEL · NOT ON MANIFEST |
| The answering light (new, very rare) | Far across the system another post's beacon blinks back at ours, a beat late. It finds our rhythm, gives three flashes of its own, Post One flashes three back (our beacon swells with it), and it goes dark | Another post answered our beacon. Nobody knows whose. | BEACON ANSWERED · ORIGIN UNKNOWN *(✎ approved)* |
| Postcards from the Pouch (switch on only) | A moving box drifts past | Item adrift, marked "SEND THIS TO THE OPPOSITE SIDE OF THE WORLD". Holding for pickup. | ITEM ADRIFT · HOLDING FOR PICKUP |

How rare: one roll per page load is 1 in 25 for a very rare encounter, as on the other scenes. The old station and the answering light are in that draw; the unidentified vessel is in it only one time in four, so it comes about once in a hundred loads at most. Each comes only if you visit Far Station that time.

## 9b. The shadow (new)

*Built from your note. No copy: it has no log line and no board line, on purpose. Tell me if you want one.*

Once in a while (first at 7 to 10 minutes, then every 16 to 24), something vast passes between the station and the sun. Over four seconds the scene loses about a third of its light and the cabin light dims. A ring-shaped shadow crosses the planet's face. The music goes dark and muffled under a low swell tuned to the key that is playing: a drone, a cluster a semitone and a tritone above it, a deep sub, and a falling call through a long echo, heard twice. After 44 seconds the light and the music come back over about seven seconds. Never in Quiet hours, never during an encounter, never sudden. The notes the music plays don't change, so a cable code still sounds the same.

*The storm giant has lightning on its night side. If you want an encounter or a log line for it, add a row here.*

## 10. Passport

*Built.*

- Entry stamp (blue ink): FAR STATION. Note: "Arrived at Far Station."
- Endorsement for seeing the old station (grey): POST CLOSED / RECORDS RETIRED. Note: "The old chancery passed close." *(draft note)*
- Endorsement for the unidentified vessel (violet, new): a stamp in a made-up script, drawn as glyphs nobody can read. Note: "A vessel on no manifest. Nobody here stamped this." *(draft note)* Screen readers hear "A stamp in a script nobody here can read."
- Endorsement for the answering light (green, new): BEACON ANSWERED / ORIGIN UNKNOWN. Note: "Another post blinked back at ours." *(✎ approved)*


## 11. Optional tasking

*Built with step 5: Space Ambient, Far Station at midnight, 90-minute sprints and 15-minute breaks. Listed under More taskings, in "One long thought"; the welcome screen keeps its four.*

- Name: Far Post Night Watch
- Line: Deep work at the farthest post. Nobody calls.

---

## Notes for me (optional)

*Your notes, and what I did with each:*

- *"An ominous shadow cast with a really haunting dramatic audio. The shadow subsides and the music goes back to normal?"* Built: see 9b.
- *"A series of lights that start to glow steadily on the planet and then subside."* Built: "Lights on the primary".
- *"A diplomatic courier encounter."* Built: "Diplomatic courier". The log line is a draft.
- *"One or two extremely rare encounters. Maybe a brief sighting of a very alien ship in the distance. Endorsement is a made up alien language. The log line is "* Built: "Unidentified vessel", with its stamp in a made-up script. Your log line was cut off, so the one in the table is my draft. ✎ You finished the log line with "RSO notified". The second one, *the answering light*, is built too (see the table in section 9 and the stamp in section 10).
