# Changelog

What changed in DipLoFi, newest first, in plain words. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); version numbers follow the app's own "v5" numbering (major: a new station family or a change to the link format; minor: features; patch: fixes).

The first three lines of the newest version are what the "What's new" card shows after an update, so put the most noticeable change first. A patch release (5.2.1) keeps its feature release's news in front: the card shows the x.y.0 "Added" lines first, then the patch's lines. A section may start with "### Highlights": then the card shows exactly those lines (up to four), and the guide shows them first. `npm run changelog` (also run by `npm run build`) turns this file into `src/changelog.json`.

## [6.0.0] - 2026-12-28

### Highlights

- **A new station**: Desert Acoustic, with an oud, a soft frame drum and a canyon echo. It opens at The Border, a mountain crossing with one lit window. Please have your papers ready.
- Space Ambient has been composed again from the ground up, with bowed strings and a Sound Lab: six layers you can switch on and off while it plays.
- Embassy Window, Rain Corridor, Visa Window, Packout Day, Neon Grid City and Far Station are drawn in much more detail, and more happens in the scenes. A few things are very rare.
- Zen Garden opens on a new sound, Spa Calm: warm strings, singing bowls and no drum. Café Jazz has a new piano.

### Added

- Desert Acoustic plays on a double-course oud, or on a desert guitar if you prefer: choose under Lead voice in the Mix tab.
- Desert Acoustic has singers: calls and long cries over the oud, and now and then a low chant. Choose how much you hear under Desert voices in the Mix tab.
- Space Ambient has a voice too: one long breath from very far away, a few times a chapter. It follows the Voices slider.
- Space Ambient has bowed-glass notes at some of its chord changes. In every other chapter the music falls away almost to a single held note, before the strings bring it back.
- Things happen now in Embassy Window, Night Train, The Residence, Rain Corridor, Visa Window and Packout Day, one every six to ten minutes. We won't say what.
- Rain Corridor turns corners. About two minutes in, and every four to six minutes after that, the flight banks into a new avenue and carries on.
- After dark on Endless Range, there are boats out fishing by lamplight, and a lit camp here and there.
- When it rains, there is distant thunder now and then: a soft glow in the clouds, then a low roll. It follows the Rain slider.
- Space Ambient's Sound Lab has three ready-made settings: Deep Void, Orbital Watch and Full Cosmos. A link keeps your choice of layers.
- Stations with a choir have a choice of Choir voice under Fine-tune in the Mix tab: Classic, Wide SATB or Baritone.
- A quick switcher: press `/` or Ctrl+K (Cmd+K on a Mac), type a few letters, and go to any station, backdrop, tasking or saved mix.
- Seventeen new Passport stamps, and new dispatches from the scenes above.
- The posts on your Passport's bid list are buttons now. Press one and you are posted there.
- If you open someone else's link, the welcome screen offers to resume your own last mix instead.

### Changed

- Older cable codes on Space Ambient: every code plays new music.
- Older cable codes on Lo-Fi Study: about one code in three plays some different chords. The quiet stretches keep soft drums and bass.
- Older cable codes on PCS Packout: the chords are the same, with a new tune over them that you can hum, and a line of its own for the cello.
- Older cable codes on Bossa Nova: the notes are the same, but the flute plays an octave lower and the percussion is softer, closer to a real player's.
- Older cable codes on Zen Garden, and links and saved mixes from before, play new music on Spa Calm. For the music you knew, choose Temple Garden under Mood in the Mix tab.
- Older cable codes on every other station play the same notes as before.
- Café Jazz's new piano is rebuilt from measurements of a real grand, in stereo. It is still made on your device, with no recording to download. (Measured from the Salamander Grand Piano by Alexander Holm, CC BY 3.0.)
- Orbital Horizon has retired. Links and saved mixes that used it open at Far Station with their own station and settings. If your Passport has a sighting from there, it shows an Orbital Horizon stamp marked "Expired".
- The flute in Lo-Fi Study and Bossa Nova is a low, breathy alto flute, and Lo-Fi's nylon guitar is warmer and rounder.
- Felt Piano's post is now Line Advance Haze. It was The Residence Salon.
- What drifts past in Deep Field has a short caption, and so do the sights over Endless Range.
- Backdrops are sorted into Infinite Journeys, Posts & Windows and Space & Sky, each with a strip of its colors.
- Controls that only one station has, such as the Sound Lab, come first in the Mix tab. Space Ambient hides the sliders that do nothing there.

### Fixed

- The music no longer drops out while a new scene is being drawn, or when a phone is busy for a moment.
- What happens low in the picture is no longer lost in the dark behind the caption.
- Moving a slider no longer makes the scene race ahead until you let go.
- The keyboard can reach every link, box and button in the guide.
- Only one panel opens at a time, so the menu, the stations and the settings no longer cover each other.
- A station that can't load because you are offline now says so. Pause and press Play once you are back online.
- Restoring a Passport from another browser also gives you the stamps your combined hours have earned.

## [5.3.0] - 2026-12-20

### Highlights

- Space Ambient opens on Far Station: an embassy in orbit above a storm giant, with its own Passport stamp, endorsements, dispatches and a tasking.
- Things happen at Far Station now and again. A few are very rare. Surprises await in outer space.
- A paused DipLoFi no longer starts again on its own when earbuds or a car connect. After two minutes paused in the background, it gives the lock-screen controls back to your other apps.
- Far Station made a bit more ominous.

### Changed

- Far Station has a colder look: a blue-grey storm giant with an icy rim of light, pale silver rings with a clean gap, and small, sharp navigation lights. The chancery windows and the pouch stay warm.
- Each part of a Space Ambient chapter has its own life on the same chords: a quiet pulse in the grooves even with Drums down, a distant beacon in the intro and the breakdown, a colder, open breakdown where the lead rests, and a short signal that answers the lead in the second groove. Every cable code keeps its chords.
- Downtempo's post is now "CODEL Inbound".
- Cascade Valley's mist drifts in wisps. Endless Range's far ridges are smoother, with a soft glow round a low sun. Tropical Coast's palm is feathery and its sun warmer. Night Train's mountains stand out more, with a few far village lights after dark.

### Fixed

- The Shadow's echo no longer keeps running unheard after it passes, which slowed long sessions.
- Far Station runs at 30 frames a second, like the other calm scenes, to save battery.
- Far Station's watch log follows the window when a phone turns or the window changes size.
- On a narrow phone, Far Station's notice board sits inside the window's rounded top.
- On a phone, the dispatch line steps aside while the drawer is open, instead of squeezing to one word a line.
- The top ping on Inbox Desk reads clearly.

## [5.2.2] - 2026-12-20

### Highlights

- Space Ambient opens on Far Station: an embassy in orbit above a storm giant, with its own Passport stamp, endorsements, dispatches and a tasking.
- Things happen at Far Station now and again. A few are very rare. Surprises await in outer space.
- A paused DipLoFi no longer starts again on its own when earbuds or a car connect. After two minutes paused in the background, it gives the lock-screen controls back to your other apps.
- Far Station made a bit more ominous.

### Changed

- Space Ambient's lead is mostly a gliding voice or soft brass now, sliding from note to note. Piano, glass and bell come in as colour, and in some breakdowns.
- Slow arcs of sound cross Space Ambient now and then, and once in a while the hull creaks or a distant signal answers. The sparkles are fewer and lower.
- The station drifts a little nearer now and then, slowly, instead of rushing closer at the start.
- Space Ambient's drone sits low in every key and ends with its chapter, so it no longer overlaps a new key. Its glass and bell sparkles ring in the same deep space as the lead.

### Fixed

- Far Station's lights pulse slowly now. Quick flashes are kept for when something happens.
- The pouch run is easy to see: a small shuttle flies in, brakes, and docks under the airlock while its guide lights walk it in.
- Everything on Far Station's ring turns the same way, and the dock and the Residence hang off the station's still centre.
- The shadow only passes while the sun reaches the station, never at night.
- The "What's new" card's close button works again.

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
