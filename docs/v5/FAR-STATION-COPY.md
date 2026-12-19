# Far Station: every line of copy (for the owner to edit)

Edit the text in place and send this file back. You can also just tell me what you changed. I'll copy your edits into the code, so you don't need to touch any code.

All of this is draft until you approve it. Each section says where its lines live in the app, so you can see what an edit affects.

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

## 2. Landing line and first-visit toast

*Not built yet. From the concept.*

- Landing line ("Tonight's view" footnote): Tonight's view: Far Station, the farthest post there is
- Toast on first visit: Far Station. The farthest post there is. Post One is staffed.

## 3. Notice board: the welcome line

*Shown first, as the shuttle window comes into view. In the app: `src/visuals/fsBoard.ts`, `FS_BOARD.welcome`.*

- WELCOME ABOARD · NEXT STOP FAR STATION

## 4. Notice board: the standing rotation

*One line every 40 seconds when nothing else is showing, in this order. `FS_BOARD.rotation`.*

1. NOW APPROACHING FAR STATION · BERTH 2
2. FAR STATION · THE FARTHEST POST THERE IS
3. STATION TIME {time}
4. PLEASE KEEP YOUR POUCH WITH YOU
5. COURIER SHUTTLE 7 · ON TIME
6. CONSULAR ARRIVALS · BERTH 2
7. NO DUTY-FREE ON THIS SERVICE
8. CABIN PRESSURE: DIPLOMATIC

## 5. Notice board: the music's arrangement

*Shown when the music moves into a new section, at most once every two minutes per section. `FS_BOARD.section`.*

- Build: APPROACH LANE CLEAR
- Peak: THE RING IS LIT FOR THE NIGHT WATCH
- Breakdown: HOLDING · TRAFFIC AT THE DOCK
- Outro: LIGHTS DIMMING ON DECK 2

## 6. Notice board: the focus timer

*Shown when the timer runs. These lines take priority over the rotation and the arrangement lines. `FS_BOARD.eta` and the lines after it.*

- Countdown, updated in place during a sprint: ARRIVING IN {n} MIN
- Last minute: FINAL APPROACH · PLEASE STOW YOUR POUCH
- Sprint complete: CABLE RECEIVED FROM THE POST
- Break starts: SHORT HOLD · STRETCH YOUR LEGS
- Break ends: CLEARED TO CONTINUE
- Timer reset: APPROACH ABORTED · GOING AROUND

## 7. Notice board: Quiet hours

*`FS_BOARD.quietOn` and `FS_BOARD.quietOff`.*

- Quiet hours on: QUIET HOURS · CABIN LIGHTS LOW
- Quiet hours off: CABIN LIGHTS UP · GOOD MORNING

## 8. Space Ambient dispatches

*Not built yet. These would be added to the dispatch rotation, shown only while Far Station is the scene. No length limit, but one sentence or two short ones reads best.*

- Far Station reporting: all modules nominal, all inboxes far away.
- The pouch is due in eleven days. Nothing in it is urgent. Nothing ever is, out here.
- Night watch. One light on in the chancery. It is yours.
- Hardship differential: high. Commute: none.
- Home leave is a long way down.
- The orbit is the only meeting today. It runs on time.
- Post One reports no visitors. Post One always reports no visitors.
- The ring turns. The cable waits. Breathe.

## 9. Encounters and their watch log lines

*Not built yet. Each encounter shows its log line for about 8 seconds, under a header such as `FAR STATION · WATCH LOG · 03:42`. The board may also show a short version in capitals, up to 44 characters. I'll draft those once you've settled the log lines, or you can write them in the "Board" field.*

| Encounter | What you see | Watch log line | Board (optional, 44 max) |
|---|---|---|---|
| The pouch run | A small courier craft docks at the spindle | Pouch run docked. Nothing to sign for. Yet. | |
| Cable home | The sprint payoff (also dealt rarely without a sprint) | Cable transmitted. Reply expected in eleven days. | |
| Wheels up | A long transport leaves and recedes toward the planet | Relief ship departed. Someone's tour is over. Safe travels. | |
| The queue | Small craft hold in a line off the consular dock | Consular dock: queue holding. Number 41, please. | |
| Reception at the Residence | The Residence lights up; a sweep runs round its windows | Reception at the Residence. The canapés are freeze-dried. | |
| CODEL inbound (rare) | Three craft approach; every module lights at once | CODEL inbound. All modules lit. Nobody panic. | |
| Aurora | A green-violet curtain at the planet's pole | Aurora on the primary. Logged for the record. | |
| Ring glint | The ring catches the sun in a travelling glint | Ring glint, bearing 040. Nothing further. | |
| Comet | A small comet crosses the upper sky, slowly | Comet transiting. No visa required. | |
| The old station (very rare) | A dark, half-built ring passes; one light flickers | Former post, closed before your time. Records retired. A light was seen. It was not. | |
| Postcards from the Pouch (switch on only) | A moving box drifts past | Item adrift, marked "SEND THIS TO THE OPPOSITE SIDE OF THE WORLD". Holding for pickup. | |

*The storm giant now has lightning on its night side. If you want an encounter or a log line for it, add a row here.*

## 10. Passport

*Not built yet.*

- Entry stamp (blue ink): FAR STATION
- Endorsement for seeing the old station (grey): POST CLOSED / RECORDS RETIRED

## 11. Optional tasking

*Listed under More taskings only. Space Ambient, Far Station at midnight, 90/15.*

- Name: Far Post Night Watch
- Line: Deep work at the farthest post. Nobody calls.

---

## Notes for me (optional)

*Write anything else here: tone, lines to cut, new ideas.*

