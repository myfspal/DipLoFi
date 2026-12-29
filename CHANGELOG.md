# Changelog

What changed in DipLoFi, newest first, in plain words. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); version numbers follow the app's own "v5" numbering (major: a new station family or a change to the link format; minor: features; patch: fixes).

The first three lines of the newest version are what the "What's new" card shows after an update, so put the most noticeable change first. A patch release (5.2.1) keeps its feature release's news in front: the card shows the x.y.0 "Added" lines first, then the patch's lines. A section may start with "### Highlights": then the card shows exactly those lines (up to four), and the guide shows them first. `npm run changelog` (also run by `npm run build`) turns this file into `src/changelog.json`.

## [6.0.0] - 2026-12-28

### Highlights

- New **Desert Acoustic** station (*The Border*) with physically modeled **Desert voices**, watercolor mountain-pass scene, dusk events, snow closures, and sandstorm shelter audio.
- Rebuilt **Space Ambient** with a 6-layer **Sound Lab** (adding Horizon Strings, 3 presets, live activity dots), a far-off voice, and a fuller **Far Station** orbital view.
- Major sound upgrades: **Zen Garden** *Spa Calm* (with *Temple Garden* as a second mood), stereo **Café Jazz** grand piano, softer **Bossa Nova** percussion, **PCS Packout** melodies with cello, warmer **Lo-Fi Study** guitar & alto flute, distant rain thunder, a **Choir voice** selector on stations with a choir, and matched station levels.
- Faster switching with the **Quick Switcher** (`/` or `Cmd`/`Ctrl+K`), landing **Resume**, clickable Passport **Bid List**, and live events & stamps across 6 scenes.

### Added

- A new station, Desert Acoustic (The Border): a double-course oud or a desert guitar, a canyon echo, a soft frame drum, a continuous drone, a breathy ney/duduk counter-voice, and physically modeled **Desert voices** (`Journey`, oud songs with now and then a chant song, `Oud & Solo Cry`, and `Chants & Drone`, where a low group chant answered by a cry takes turns with the oud) in a clean canyon hall in the Mix tab, with its own scene.
- Desert Acoustic's chants are five now, each written out by hand and sung in its own slow time: a procession, a man whom the others answer, a held note with whispers over it, warriors, and one that rises voice by voice. In a couple of verses a song, two groups of people clap with the oud, one in the gaps of the other.
- Space Ambient has a voice: one long breath from very far away, a few times a chapter, on the **Voices** slider. Like every voice here it is made on your device, with nothing downloaded.
- A **Choir voice** selector (`Classic`, `Wide SATB`, `Baritone`) in **Fine-tune → Layers** on choir-enabled stations, kept across stations and share links.
- A new scene, The Border, where Desert Acoustic opens: a remote crossing under low-poly snow peaks, with a lit booth, a barrier arm, two made-up flags and a floodlight full of moths. Trucks come down the switchbacks for their papers, both flags are lowered together at dusk, and now and then a stranded traveller waits for the consulate's duty officer, or two gentlemen arrive on mules with a treaty. Rain falls as snow up here and closes the road; mist sits in the pass. During a dust storm the wind swells and the music tucks indoors until the air clears.
- The Border has a life of its own. Beside the trucks (now in four liveries with three kinds of load), the flags and the dust storm, there is a shift change, the bus from the pass, a flock that sees no need for papers, tea at a table exactly half in each country, a snowplow that clears the road as far as the line, the diplomatic courier on a camel, and, on a clear night with the floodlight off, the Milky Way. Everything comes by once before anything repeats. A few things there are very rare.
- Five new Passport stamps from The Border, and dispatches from the crossing, with a few kept for when the road is snowed in. Desert Acoustic has more lines of its own too.
- A **Quick Switcher** (`/` or `Cmd`/`Ctrl+K`) to jump straight to any station, backdrop, tasking, or saved mix.
- A landing **Resume [Last Station]** pill to pick up where you left off in one click, a redesigned **Backdrop** picker split into Infinite Journeys, Posts & Windows, and Space & Sky, and clickable posts on the Passport **Bid List**.
- Embassy Window, Night Train and The Residence have things happen in them now, one every six to ten minutes: a cat with no appointment, a village letting its lanterns go, a gift taller than the registry allows. The courier turns up in two of them, very rarely. Each scene has its own dispatches, and a Passport stamp for seeing everything there.
- Things happen in Rain Corridor too, one every six to ten minutes: the courier in the next lane, a whale made of light that swims through the buildings, a noodle stall at anchor, deliveries in formation, umbrellas lost to the wind, and somebody's national day down the whole avenue. There is a Passport stamp for seeing them all, another for turning a corner, and dispatches from the avenue.
- Visa Window has visitors beside the line: a cellist whose cello has its own ticket, newlyweds with confetti, a football team, a child with a drawing for the officer, and a pigeon that waits at the yellow line. After hours there is a floor polisher and a guard with a flashlight. There is a Passport stamp for seeing them all, and the scene has dispatches of its own.
- Visa Window has been redrawn in more detail. Everyone in line has a face, a coat and a walk of their own, and there is a city in the window, daylight with dust in it, a polished terrazzo floor, travel posters, an information screen, and case files, passports and a stamp on the officer's desk.
- Packout Day looks like a real room now. Sun comes through the leaves of a branch outside and lies across varnished boards that reflect the window, the lamp and the boxes. There is a proper hillside town in the window, a plant that is staying behind, a step-down transformer, everyone's heights in pencil on the door frame, and stickers on the hand-carry. After dark the lamp throws long shadows. The box marked THIS SIDE UP is, of course, upside down.
- Things happen on Packout Day too: the cat packs itself, the movers wheel boxes out of the front door, a neighbor's kite clears the rooftops, a moth finds the last lamp, and a card comes under the door. Each has its caption, there is a Passport stamp for seeing them all, and the courier has been known to ask about box 42.
- When it rains, there is thunder now and then, far away: a soft glow in the clouds, and a few seconds later a low roll you can hear through the music, on laptop speakers too. It comes every three to six minutes, never as a crack or a flash, and follows the Rain slider. With reduced motion on, you hear it but the sky stays still.
- After dark there are boats out fishing by lamplight on Endless Range’s water, and a lit camp here and there where it is dry.
- The far-off launch and the fireworks over Endless Range each have a short caption.
- Two stamps for staying to the end: one for flying through every chapter of Above the Weather, one for making it through the whole day at the Inbox Desk.
- With reduced motion on, what happens at The Border and in these scenes appears as still pictures, and still counts in the Passport.
- Space Ambient has been composed again from the ground up, with bowed strings among its layers. Every Space Ambient cable code from before plays new music now.
- Space Ambient has a **Sound Lab** in the Mix tab: switch its six layers (Nebula, Pulse, Austere Fifths, Motif, Beacon, and Horizon Strings) on and off while it plays, jump between three presets (Deep Void, Orbital Watch, Full Cosmos), and watch live activity dots respond as each layer sounds. A link keeps your choice.
- Rain Corridor turns corners now. About two minutes in, and every four to six minutes after that, the flight banks into a crossroads and flies on down a new avenue, forever. A maglev line runs low along each side, and now and then a train glides past.
- Embassy Window has more city to look at: newer towers with slow red aircraft lights, the chancery's floodlit dome and flag, rooms that light up and go dark through the evening, curtains, a television's glow, someone crossing a room, shopfronts and cafés under awnings, and a tram on its wires every few minutes. In the rain, the lights blur on the glass.
- Neon Grid City glows in wireframe after dark. Rooftop billboards, neon trim on the towers, slow hover traffic between them, the odd meteor, and motes of light rising off the floor.
- Space Ambient's sky is fuller. A small moon circles the giant every seventeen minutes and casts its shadow as it crosses, a far moon hangs as a crescent, bright stars glint, and dust lanes break up the galaxy. The day side catches a soft glow along its edge at dawn and dusk. On the station you can see the hull plating now, its shadowed side takes the planet's cool light, and there are solar wings, a lift running the spindle, a work pod on the hull, the odd weld, a tug that docks every few minutes, and a convoy crossing far off.

### Changed

- **Zen Garden** opens on a new sound, **Spa Calm**: warm chords, bowed strings, a low, soft flute, singing bowls and no drum, slower and quieter than before. The original is still there as **Temple Garden** in the Mix tab, a little quieter, with its flute no longer louder than its koto. Links and saved mixes from before open on Spa Calm too, so they play new music; Temple Garden is one tap away.
- **Café Jazz** has a new piano, rebuilt overtone by overtone from measurements of a real grand and in stereo. It is still made on your device: the measurements are about 4 KB, and no recording is downloaded. (Measured from the Salamander Grand Piano by Alexander Holm, CC BY 3.0.)
- Felt Piano's post is now called Line Advance Haze. It was The Residence Salon.
- The Orbital Horizon scene has retired. Far Station has the view from orbit now, so links and saved mixes that used Orbital Horizon open there, with the same music. Its satellite and meteor shower went with it: a passport that has seen either shows an Orbital Horizon stamp with an "Expired" sticker, and the stamp for seeing every encounter no longer asks for them.
- What drifts past in Deep Field has a short caption now. On Space Ambient, where only an asteroid passes, it comes by every ten to fifteen minutes instead of once.
- PCS Packout has tunes you can hum. Each chapter's melody is written whole, eight bars at a time: an idea and its reply, the same again ending on a question, a climb to the top, and home. The cello has a line of its own under the guitar, chords open slowly from the bass up at the start of a phrase, and the guitar's thumb walks into some chord changes. A PCS Packout cable code from before keeps its chords and plays a new tune over them.
- The page loads faster on a slow connection: Café Jazz, PCS Packout and Desert Acoustic load the first time you tune in (and are kept for offline use), instead of with the page.
- The flute in Lo-Fi Study and Bossa Nova is a low alto flute now. It plays an octave lower, stays there through the peaks, and has breath in its tone, where the old one could sound thin and whistly.
- Bossa Nova's percussion is softer and closer to a real player's. The brush strokes the snare in time, where the old one was a wash of hiss that faded in and out, and the shaker, the cross-stick and the hi-hat foot no longer repeat one identical hit.
- The nylon guitar that plays the chords in some Lo-Fi Study chapters is warm and round now, plucked with the thumb and level with the other keys, where the old one was thin and bright, like a harpsichord.
- Levels are matched across the stations, so changing station doesn't jump in loudness. Space Ambient sits a little quieter than the rest, on purpose.
- Lo-Fi Study keeps soft drums and bass going through its intros, breakdowns and endings, so its quiet stretches sit closer to its loud ones. One of its chord progressions turns home more smoothly, so a Lo-Fi cable code from before may play some different chords now.

### Fixed

- Moving a slider no longer makes the scene race ahead until you let go.
- At Far Station, the planet's rings fade into its shadow instead of stopping at a straight edge, the station's spokes are open between their braces, and far pods pass behind its spindle.
- In Embassy Window, 8-Bit Woods, Packout Day and The Residence, what happens low in the picture is no longer lost in the dark behind the caption. Embassy Window sits a little farther back, so its avenue and its ledge show above the controls.
- Small things drawn wrong: a streaky glow over the far peaks of Above the Weather, chipped cloud tops and an airliner's trail that ended too sharply, a square glow around Cascade Valley's lantern and a row of even patches in its night sky, red strips over Neon Grid City's towers and a blunt tail on its airship, and a flash in the Inbox Desk's list when day turns to night.
- Space Ambient shows only the sliders that change its sound. Drums, Drum pattern and Chiptune are hidden there, because it has no beat.
- The keyboard can reach every link, box and button in the guide, not just its close button.
- A station that can't load, because you went offline before it was saved for offline use, now says so. Pause and press play once you are back online, and it loads.
- Skipping quickly through backdrops no longer leaves half-built ones behind. The picture gets its sharpness back sooner once a slow spell has passed.
- With reduced motion on, the courier can turn up at Visa Window too, as a still picture.
- Restoring a passport from another browser also gives you the stamps that your combined hours have earned.
- Final pre-publish audio fixes: balanced Zen Garden *Spa Calm* dynamics, singing bowls, and soft water drops (no stray brush-snare turnarounds); tightened Desert Acoustic chant scheduling, mode switching, Phrygian/Hijaz caching, and steady-loop chants; cleaner far-off voice hushing on Space Ambient; capped Café Jazz upper-octave piano peaks; and prevented pre-roll thunder leaks when cut.
- Final UI and state polish: Quick Switcher shows paused status accurately, Reset clears locked parts and layer seeds, Help collapses older changelog items and adds Salamander Grand Piano V3 CC BY 3.0 attribution, diagnostics include active v6 modes, Desert Voices slider tracks fill and screen-reader text cleanly, Space Ambient labels its Voices row *far-off voice*, world changes clear stale event captions, docked mini-player close flushes Passport chips, pending settings save on page hide, and scene events wait until you enter.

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
