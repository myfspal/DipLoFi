# Backlog: three stations built for v6 and held back

The owner decided 6.0 ships one new station (Desert Acoustic) with its own scene. These three were built,
calibrated and checked in the v6 work and then taken out of 6.0. Their code is in commit `e31db3a`
(branch `claude/v6-backlog-stations`), files `src/audio/stations/{chamber,amapiano,binaural}.ts` plus their
`GENRES`, `STATION_MODES`, `HARMONY`, `STYLES`, dispatches, taskings and `STATION_MIX_DB` rows.
Each one needs its own scene before it ships, as Desert does now.

| Station | Post title | Engine (as built) |
|---|---|---|
| `chamber` Neo-Classical | `stations/chamber.ts` | Bowed cello and viola swells per chord (saw + triangle, delayed vibrato, LP sweep, 210 / 480 Hz body), bowed bass, felt-piano arpeggios with a hammer thump. The lead is the stock motif on the viola (`StationHooks.tone`); Solo Cello & Piano plays it on the cello an octave down and drops the viola swells. |
| `amapiano` Amapiano Chill | `stations/amapiano.ts` | Log drum as the bass (2.65x pitch drop in 68 ms, tanh soft clip, LP 420 Hz) on 16ths 0/3/6/10/13/14, a feathered four-on-the-floor kick, a 22 ms-swung shaker, tremolo FM electric-piano ninths. Lead and voices are stock. |
| `binaural` Deep Focus | `stations/binaural.ts` | One bed per piece: brown + pink noise, AM at 7 / 14 Hz (Energy sets 5-22 % depth, Warmth the cut-off, Tempo a slow 8 % breath every sixteen beats) on Bass; 140 Hz left / 147 or 154 Hz right through a ChannelMerger, plus a quiet 210 Hz fifth, on Chords. No melody or voice whatever the sliders say (`StyleDef.noLine`), no rhythm, no section impacts; every change is a ramp of 2 s or more. Default Chords 0.80 / Bass 0.60 (the runbook's 0.65 / 0.45 left the default mix at -21 dBFS, under the audit's -19.5 floor). |

Taskings that went with them: Treaty Markup (`chamber`, 50/10) and Dense Memo Read (`binaural`, 50/10).

To bring one back: restore its station file and entries from `e31db3a`, add it to the end of `GENRE_ORDER`
(never in the middle: number keys and links depend on the order), add its loader in `lazy.ts`, calibrate
it (`node scripts/audio-audit.cjs --calibrate 120 <id>`, then a second pass), and extend the v6 checks.
Deep Focus also needs `StyleDef.noLine` back (no melody or voice whatever the sliders say).
