# DipLoFi metrics

What the copy on www.myfspal.com/diplofi counts, and how to read it. The standalone build counts nothing and makes no requests to other sites (`docs/v5/test-scripts/no-network.cjs` proves it). Events are sent by `src/analytics.ts` through the site's Google tag (GA4), and only after the site's consent banner allows it.

## What is never sent

Cable codes (seeds), share links or their `#v=…` part, pouch names, anything typed in, error messages, stack traces and addresses. Every value is a short id from a fixed list or a whole number. `track()` drops anything else as a last guard.

## Common parameters (every event)

| Parameter | Values |
|---|---|
| `app_version` | `5.1.0` (from package.json) |
| `build` | 7-character git sha, or `unknown` |
| `platform` | `ios`, `android`, `mac`, `win`, `linux`, `other` |
| `display` | `standalone` (Home Screen / installed), `browser`, `pip` |

## Events

Usage (unchanged from v4, plus the common block): `diplofi_play`, `diplofi_station`, `diplofi_tasking`, `diplofi_world`, `diplofi_setting`, `diplofi_listen`, `diplofi_sprint_start`, `diplofi_sprint_complete`, `diplofi_share_copy`, `diplofi_favorite_save`, `diplofi_link_open`. See the README for their parameters.

Passport (new in 6.0): `diplofi_stamp` (`stamp`, `world`) when a stamp is earned, and `diplofi_passport_open` (`stamps`, how many are in it). A stamp restored from another browser is not counted. Nothing says whose they are.

Health (new in 5.1.0):

| Event | Parameters | When |
|---|---|---|
| `diplofi_timing` | `kind` (`play`, `resume`, `switch`), `ms` (capped at 15000), `station` | First new chord after Play, after a resume, or after a station change while playing |
| `diplofi_audio_state` | `state` (`suspended`, `interrupted`, `running`, `closed`, `other`), `reason` (`hidden`, `unknown`) | The AudioContext changes state; at most one per 30 s |
| `diplofi_interrupted` | `after_s`, `hidden` (0/1), `recovered` (0/1) | The device stopped the audio (`recovered` 0), then again when Play brings it back (`recovered` 1) |
| `diplofi_late_notes` | `count`, `max_ms`, `hidden` (0/1) | Every 5 minutes, only if any scheduler tick ran late |
| `diplofi_error` | `code`, `where`, `count` | At most 5 per visit. Codes: `E_AUDIO_START`, `E_AUDIO_RESUME`, `E_WEBGL_LOST`, `E_SW_UPDATE`, `E_UNCAUGHT`, `E_PROMISE`, `E_OTHER`. Where: `window`, `audio`, `renderer`, `sw`, `ui`, `other` |
| `diplofi_webgl` | `status` (`init_fail`, `lost`, `restored`), `renderer_class` (`apple`, `intel`, `amd`, `nvidia`, `adreno`, `mali`, `powervr`, `software`, `other`, `none`) | WebGL context events |
| `diplofi_wake_lock` | `result` (`granted`, `refused`, `released`) | Keep screen awake |
| `diplofi_update` | `from`, `to` (versions with `_` for `.`, or `unknown`), `applied` (0/1) | A newer release is waiting (`applied` 0, `to` unknown), or this page is the first of a newer release on this browser (`applied` 1) |

### Where this differs from the runbook schema

- Timing is its own event, `diplofi_timing`, rather than `ttfa_ms` / `switch_ms` on `diplofi_play` / `diplofi_station`. Those events go out as soon as the choice is made; waiting for the first note would hold them back and lose the ones where nothing plays. Read `ttfa_ms` as `diplofi_timing` with `kind = play` and `switch_ms` as `kind = switch`.
- `gap_ms` (measured silence during a switch) is not sent. It needs an audio analyser on the output and belongs to the WO-1.1 switch audit, which measures it offline.
- `diplofi_late_notes` counts scheduler ticks that started after the time they were meant to schedule, not individual notes. `max_ms` is the worst lateness.
- `diplofi_low_power` is not sent: the governor never switches Laptop saver on by itself, and the listener's own choice is already in `diplofi_setting` (`setting = lowPower`).
- `build` is the 7-character short sha that git prints, not 12.

## GA4 setup (owner)

Register these as event-scoped custom dimensions (Admin → Custom definitions), all text unless marked: `app_version`, `build`, `platform`, `display`, `kind`, `ms` (metric), `state`, `reason`, `after_s` (metric), `hidden`, `recovered`, `count` (metric), `max_ms` (metric), `code`, `where`, `status`, `renderer_class`, `result`, `from`, `to`, `applied`, `stamp`, `stamps` (metric). Together with the v4 ones (`station`, `via`, `tasking`, `world`, `setting`, `setting_value`, `minutes`) that is 30 of the 50 allowed. New dimensions take 24 to 48 hours to show in reports; DebugView shows them at once.

Turn on the BigQuery export now: GA4 keeps event data for 2 or 14 months, and medians and percentiles need the raw events.

## Definitions

- **Weekly active listeners:** users with at least one `diplofi_listen` in the last 7 days.
- **Listening minutes per session:** sum of `minutes` from `diplofi_listen` per `ga_session_id`; report the median (BigQuery or Looker Studio).
- **Return D1 / D7 / D30:** cohort exploration on `diplofi_play`.
- **Activation:** `page_view` → `diplofi_play` within 60 s.
- **Station share:** listening minutes by `station`.
- **Sprint completion:** `diplofi_sprint_complete` / `diplofi_sprint_start`.
- **Passport reach:** users with `diplofi_passport_open` ÷ users with `diplofi_play`, over a month.
- **Passport and return:** Return D7 / D30 for users who opened the Passport against those who did not. Regulars are likelier to find it anyway, so read a gap as a hint, not a cause.
- **Stamp reach:** users with `diplofi_stamp`, by `stamp`, ÷ users with `diplofi_play`.
- **Errors per 100 listening hours:** `diplofi_error` count ÷ (listening minutes ÷ 6000), by `app_version` × `platform`.
- **Time to first note:** p50 / p95 of `ms` where `kind = play`; **switch time:** the same where `kind = switch`.
- **iOS interrupted rate:** `diplofi_interrupted` (`recovered` 0) per 100 listening hours where `platform = ios`; **recovery rate:** `recovered` 1 ÷ `recovered` 0.
- **Update uptake:** share of `diplofi_play` by `app_version` over the days after a release; `diplofi_update` with `applied` 1 shows how many browsers moved on.

## Caveats

- Consent comes first in the EU, the rest of the EEA, the UK and Switzerland, so those listeners are undercounted, and the share of listeners who decline is unknown. Compare trends, not absolute numbers.
- Ad blockers and the site's own "Cookie settings" switch remove more.
- Health events come only from consenting listeners on the myfspal.com copy. A problem that only shows in the standalone build will not appear here; that is what Trouble? and the issue form are for.
