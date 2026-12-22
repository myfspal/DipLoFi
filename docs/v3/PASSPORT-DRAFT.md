# Diplomatic Passport: draft copy and rank thresholds

**Status: draft, waiting for the owner's approval.** Everything on this page is invented. Nothing here is final until the owner says so. Streaks are out entirely: no "days in a row", no "longest tour", nothing that counts consecutive days or nags.

## What it records (local only, in this browser)

The record is kept under its own `localStorage` key, `diplofi:passport`, beside `diplofi:v2` and never inside it: the existing prefs are not touched, renamed or repurposed, and Burn bag can erase the passport without touching saved mixes or settings. A first passport starts from what the old prefs already know (`stationsHeard`, `lifetimeSprints`). After a burn it starts empty.

| Field | Used for |
|---|---|
| `since` (date) | "Issued": the first visit this record knows of |
| `listenedMin` (minutes) | Time in service, and rank |
| `hourMin` (24 numbers) | Duty roster: minutes listened in each hour of the day |
| `stamped` (station → date) | Entry stamps. Stations heard before this record existed get a stamp marked "ON FILE" instead of a date |
| `cities` (city → date) | Round city stamps, one per cable-code city played |
| `endorsed` (id → date) | Endorsements earned |
| `languageMin`, `sprints`, `firstCode`, `seen` | Language Study minutes, sprints filed, the passport's number, last visit (for Home leave) |

Listening time counts only while music is actually playing and not muted, measured in short ticks and capped so a sleeping laptop does not count. The record is never sent anywhere. Since 6.0 the copy on myfspal.com counts stamps earned and Passport opens anonymously (docs/metrics.md).

## Bearer page

| Label | Value |
|---|---|
| Bearer | The Listener |
| Rank | (from the ladder below), with a small line "Next: Counselor at 60 h" |
| Issued | first visit, e.g. 02 Nov 2026 |
| No. | the first cable code on record |
| Time in service | e.g. 41 h 20 min |
| Posts served | stations heard, e.g. 9 of 16 |
| Cities passed through | e.g. 6 of 24 (replaces the mock's "Longest tour") |
| Sprints filed | e.g. 37 |

Machine-readable zone at the foot, decorative: `P<DLF<LISTENER<<THE<<<…` / code, hours, posts, sprints.

Side blurb: "A private record of where you have listened. It is not a travel document, and no border will honour it."

## Rank ladder (by hours listened)

| Rank | From |
|---|---|
| Third Secretary | 0 h |
| Second Secretary | 8 h |
| First Secretary | 25 h |
| Counselor | 60 h |
| Minister-Counselor | 120 h |
| Chargé d’Affaires, a.i. | 200 h |
| Ambassador Extraordinary and Plenipotentiary | 400 h |
| Assistant Secretary | 650 h |
| Under Secretary | 1000 h |
| Deputy Secretary | 1500 h |
| Secretary of State | 2200 h |

Matches the prototype (41 h is First Secretary, "Counselor at 60 h"). At two hours a day Ambassador takes about seven months and Secretary of State about three years. The four ranks above Ambassador were added by the owner (14 Dec 2026); the intervals were chosen to keep the same rough 1.5x steps. A promotion is mentioned once, in a toast: "Promoted to Second Secretary. Senate confirms." (Owner, 14 Dec 2026: keep the toast, with this wording.)

## Stamps

- Entry stamp per station, first heard: "ADMITTED · THE CHANCERY DESK · 13 DEC 2026", station name underneath.
- Round city stamp per cable-code city: "DUBLIN · 13 DEC 26 · CABLE ROUTE".
- Stations not heard yet: faint ruled slots under "Bid list: posts not yet served".

## Endorsements ("earned, not requested")

| Stamp | Earned by | Note |
|---|---|---|
| CANCELLED WITHOUT PREJUDICE | Leaving a station within ten seconds of tuning in | |
| HANDSHAKE ACCEPTED | Opening a mix someone shared (a `#v=` link) | |
| CLEARED BY: EVERYONE | Locking chords, beat and melody at once | |
| R&R TAKEN | Sitting through a whole sprint break | |
| LANGUAGE DESIGNATED 3i | Three hours, in total, on the Language Study tasking | Named by the owner (was "Language-qualified 3/3") |
| OVERTAKEN BY EVENTS | Twenty new variations in one sitting | |
| CURTAILED · NO FAULT OF THE BEARER | Resetting a sprint before it finished | |
| HOME LEAVE | Coming back after a month away | Owner, 14 Dec 2026: keep it (funny), but nothing may encourage going away. It stays silent and is never listed before it is earned |
| NIGHT DIFFERENTIAL | Ten hours, in total, between midnight and five | Named by the owner (was "Hardship differential 25%"). It rewards late-night listening |

## Duty roster

A 24-bar strip of minutes listened per hour of the day, midnight to five in red. Heading: "Duty roster: hours of the day in service".

Endorsements arrive silently: no toast, no badge. They are found the next time the passport is opened.

## Footer

- "Kept only in this browser."
- Button: "Burn bag: erase this passport". It asks first: "Burn this passport? Hours, stamps and endorsements are erased from this browser. Saved mixes and settings stay." Buttons: "Burn it" and "Keep it".

## Entry point

More menu: "Diplomatic Passport · Your private record of posts served".
