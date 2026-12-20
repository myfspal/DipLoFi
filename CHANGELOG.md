# Changelog

What changed in DipLoFi, newest first, in plain words. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); version numbers follow the app's own "v5" numbering (major: a new station family or a change to the link format; minor: features; patch: fixes).

The first three lines of the newest version are what the "What's new" card shows after an update, so put the most noticeable change first. A patch release (5.2.1) keeps its feature release's news in front: the card shows the x.y.0 "Added" lines first, then the patch's lines. `npm run changelog` (also run by `npm run build`) turns this file into `src/changelog.json`.

## [Unreleased]

## [5.2.1] - 2026-12-20

### Fixed

- A paused DipLoFi no longer starts again on its own when earbuds or a car connect. After two minutes paused in the background, it gives the lock-screen controls back to your other apps.

## [5.2.0] - 2026-12-19

### Added

- Space Ambient opens on Far Station: an embassy in orbit above a storm giant, with its own Passport stamp, endorsements, dispatches and a tasking.
- Things happen at Far Station now and again. A few are very rare. Surprises await in outer space.

### Changed

- Deep Field is still in the picker and still Dub Techno's opening scene. Links and saved mixes keep their own scene, and every cable code plays the same notes as before.
- "Postcards from the Pouch" also shows on Far Station, on any station: with it on, a moving box drifts past.
- "Nothing further to report" now also needs Far Station's encounters. If you already have it, you keep it.

## [5.1.0] - 2026-12-18

### Added

- The Diplomatic Passport is on the player bar, and a small note at the bottom right says when you earn a stamp.
- Space Ambient opens on Deep Field, with only stars and stone drifting past. "Postcards from the Pouch" in Backdrop brings back the strays from moving day.
- "Keep screen awake" in Backdrop keeps the scene on screen while music plays, where your browser allows it.
- The guide (`?`) has a "Trouble?" section with the usual fixes, a "Copy diagnostics" button and a way to report a problem.
- The guide shows which version you are on, and after an update a short "What's new" card says what changed, once.

### Changed

- Updates never interrupt the music: a new version waits until the next time you open DipLoFi, or applies straight away with "Restart now" while paused.

### Fixed

- Following a share link while DipLoFi was already open no longer says the link could not be read.

## [5.0.0] - 2026-12-17

### Added

- Sixteen stations, fifteen worlds, taskings, Lock & Mutate, the Drafting Sprint, the Diplomatic Passport, the Mini player and Audio only, as released on www.myfspal.com/diplofi. See `docs/v3/RELEASE-NOTES.md` for the full list.

### Changed

- Bossa Nova: a drier nylon guitar, brushes and a shaker that build with the piece, melodies phrased like a singer's, and two chords in some bars.
- Tropical House: sunnier chords, a plucked hook that repeats through each section, and a breakdown before every drop.
