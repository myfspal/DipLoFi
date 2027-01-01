import { generateDiplomaticSeed, SeededRng } from './audio/prng';
import { pickDispatch } from './dispatches';

export type GenreId =
  | 'packout' // packout
  | 'lofi'
  | 'piano'
  | 'bossa'
  | 'tropical'
  | 'indie'
  | 'stutter'
  | 'synthwave'
  | 'liquid'
  | 'garage'
  | 'dub'
  | 'ambient'
  | 'zen'
  | 'chiptune'
  | 'jazz'
  | 'downtempo'
  | 'desert'; // v6

export type DrumPatternId =
  | 'auto'
  | 'boombap'
  | 'fourOnFloor'
  | 'stutterBreak'
  | 'halftime'
  | 'twoStep'
  | 'breakbeat'
  | 'bossa'
  | 'none';

export type AmbienceModeId = 'rain' | 'brown' | 'cabin' | 'hearth' | 'cafe' | 'surf';

export type WorldId =
  | 'farStation' // farStation
  | 'packout' // packout
  | 'poolside' // poolside
  | 'borderPost' // v6: Desert Acoustic
  | 'rainCorridor'
  | 'pixelForest'
  | 'endlessRange'
  | 'cloudSea'
  | 'nightTrain'
  | 'deepField'
  | 'studyWindow'
  | 'residence' // residence
  | 'tropicalCoast'
  | 'cascadeValley'
  | 'neonCity'
  | 'visaWindow' // visaWindow
  | 'deskInbox'; // deskInbox

/** 'infinite' worlds are seed-generated and travel forever; 'postcard' worlds are the fixed v1 scenes. */
export type WorldKind = 'infinite' | 'postcard';

export type TimeOfDayId = 'dawn' | 'golden' | 'twilight' | 'midnight';

export type WeatherId = 'clear' | 'rain' | 'mist' | 'starlight';

export type DrawerTab = 'sound' | 'backdrop' | 'timer';

/** The three lists in the stations panel. */
export type StationsView = 'station' | 'tasking' | 'pouch';

/** Felt Piano station's instrument: the felt-muted upright (default) or the concert grand. */
export type PianoVoiceId = 'felt' | 'grand';

/** Contextual per-station timbre/ensemble character toggle (e.g. Brushes vs Ride in Jazz, Nylon vs electric piano in Bossa). */
export type StationStyleId = 'classic' | 'alt';

/** Global choir voice character for choir-enabled stations (Fine-tune -> Layers). */
export type ChoirVoiceId = 'classic' | 'satb' | 'baritone';
export const CHOIR_VOICES: ReadonlyArray<{ id: ChoirVoiceId; label: string; sub: string; toast: string }> = [
  { id: 'classic', label: 'Classic', sub: 'Warm alto choir', toast: 'Choir voice: Classic. Warm alto blend.' },
  { id: 'satb', label: 'Wide SATB', sub: 'Stereo cathedral', toast: 'Choir voice: Wide SATB. Eight-voice stereo cathedral.' },
  { id: 'baritone', label: 'Baritone', sub: 'Deep modal 5ths', toast: 'Choir voice: Baritone. Low chest open fifths.' },
];

/** Desert Acoustic's vocal paths (Mix tab): alternating Journey, rare canyon solo cry, or chants & deep drone. */
export type DesertVoiceId = 'journey' | 'cry' | 'full';
export const DESERT_VOICES: ReadonlyArray<{ id: DesertVoiceId; label: string; sub: string; toast: string }> = [
  { id: 'journey', label: 'Journey', sub: 'Oud songs, now and then a chant', toast: 'Desert voices: Journey. The oud with calls and cries, and now and then a chant song.' },
  { id: 'cry', label: 'Oud & Solo Cry', sub: 'Oud with calls and long cries', toast: 'Desert voices: Oud & Solo Cry. The oud, with calls and long cries in a canyon hall.' },
  { id: 'full', label: 'Chants & Drone', sub: 'Chant and oud take turns', toast: 'Desert voices: Chants & Drone. A low chant answered by a cry, then the oud.' },
];

/** v6: Space Ambient's six layers, each switched on or off by the listener while it plays (the Sound tab's lab). */
export type SpaceLayerId = 'nebula' | 'pulse' | 'motif' | 'swells' | 'beacon' | 'strings';
export type SpaceLayers = Record<SpaceLayerId, boolean>;
export const SPACE_LAYER_ORDER: readonly SpaceLayerId[] = ['nebula', 'pulse', 'motif', 'swells', 'beacon', 'strings'];
export const DEFAULT_SPACE_LAYERS: SpaceLayers = { nebula: true, pulse: true, motif: true, swells: true, beacon: true, strings: true };
export const SPACE_LAYER_META: Record<SpaceLayerId, { label: string; sub: string }> = {
  nebula: { label: 'Deep C2 Nebula', sub: 'Low drone & sub' },
  pulse: { label: 'Analog Pulse', sub: 'Dark echo arp' },
  motif: { label: 'CS-80 Motif', sub: 'Mid signal & chimes' },
  swells: { label: 'Austere Fifths', sub: 'Open 5ths & holo' },
  beacon: { label: 'Beacon Call', sub: 'Glide & sonar' },
  strings: { label: 'Horizon Strings', sub: 'Bowed arc & build' },
};

/** `sl` in a link: one bit a layer (nebula 1, pulse 2, motif 4, swells 8, beacon 16, strings 32), plus bit 6 (64) marking a 6-layer link. All on (63) is left out. */
export function spaceLayersMask(l: SpaceLayers): number {
  return SPACE_LAYER_ORDER.reduce((m, id, i) => (l[id] ? m | (1 << i) : m), 0);
}
export function spaceLayersFromMask(mask: unknown): SpaceLayers {
  if (typeof mask !== 'number' || !Number.isInteger(mask) || mask < 0) return { ...DEFAULT_SPACE_LAYERS };
  const hasV61 = (mask & 64) !== 0;
  const bits = mask & 63;
  if ((!hasV61 && mask > 63) || (hasV61 && mask > 127)) return { ...DEFAULT_SPACE_LAYERS };
  const out = {} as SpaceLayers;
  SPACE_LAYER_ORDER.forEach((id, i) => {
    // Legacy 5-bit links (0..31, no bit 6) had no strings layer: default strings on.
    if (id === 'strings' && !hasV61 && mask <= 31) out[id] = true;
    else out[id] = (bits & (1 << i)) !== 0;
  });
  return out;
}

export interface StationModeSpec {
  heading: string;
  key: 'pianoVoice' | 'stationStyle';
  options: [StationModeOption, StationModeOption];
}

export interface StationModeOption {
  value: string;
  label: string;
  sub: string;
  toast: string;
  /** This style's own tempo: switching moves the slider here, unless the listener has set a tempo of their own. */
  bpm?: number;
}

export const STATION_MODES: Partial<Record<GenreId, StationModeSpec>> = {
  piano: {
    heading: 'Piano',
    key: 'pianoVoice',
    options: [
      { value: 'felt', label: 'Felt', sub: 'Muted upright, close and soft', toast: 'Piano: Felt. Back to the muted upright.' },
      { value: 'grand', label: 'Grand', sub: 'Concert piano, sustain pedal', toast: 'Piano: Grand. The concert piano takes over in a bar or two.' },
    ],
  },
  bossa: {
    heading: 'Comping',
    key: 'stationStyle',
    options: [
      { value: 'classic', label: 'Nylon Guitar', sub: 'Classic Rio acoustic rhythm', toast: 'Bossa: Nylon Guitar. Classic Rio acoustic comping.' },
      { value: 'alt', label: 'Warm Electric Piano', sub: 'Late-night electric keys', toast: 'Bossa: Warm Electric Piano. Late-night lounge keys.' },
    ],
  },
  synthwave: {
    heading: 'Lead character',
    key: 'stationStyle',
    options: [
      { value: 'classic', label: 'Neon Synth', sub: 'Analog saw & polysynth brass', toast: 'Synthwave: Neon Synth. Analog saw & brass.' },
      { value: 'alt', label: 'Midnight Sax', sub: 'Lush 80s hall tenor sax', toast: 'Synthwave: Midnight Sax. Lush 80s hall tenor sax.' },
    ],
  },
  desert: { // v6
    heading: 'Lead voice',
    key: 'stationStyle',
    options: [
      { value: 'classic', label: 'Double-Course Oud', sub: 'Warm acoustic pluck', toast: 'Desert: Double-Course Oud. Warm paired strings.' },
      { value: 'alt', label: 'Desert Guitar', sub: 'Clean spring-echo twang', toast: 'Desert: Desert Guitar. Clean twang and a spring echo.' },
    ],
  },
  zen: {
    // Spa Calm is what the station opens on, though its value is 'alt'. Temple Garden plays only for a listener
    // who picked it, and is the one written into links (`sv: 'temple'`): a link or a last visit that names no
    // style opens on Spa Calm (owner, Dec 29 2026).
    heading: 'Mood',
    key: 'stationStyle',
    options: [
      { value: 'alt', label: 'Spa Calm', sub: 'Warm strings & singing bowls', toast: 'Zen Garden: Spa Calm. Warm strings and singing bowls.', bpm: 52 },
      { value: 'classic', label: 'Temple Garden', sub: 'Koto, drum & long silences', toast: 'Zen Garden: Temple Garden. Koto, a far-off drum, and room between them.', bpm: 60 },
    ],
  },
  lofi: {
    heading: 'Texture',
    key: 'stationStyle',
    options: [
      { value: 'classic', label: 'Dusty Keys', sub: 'Worn electric piano & upright', toast: 'Lo-Fi: Dusty Keys. Worn electric piano & upright.' },
      { value: 'alt', label: 'Jazz Guitar', sub: 'Warm hollow-body archtop', toast: 'Lo-Fi: Jazz Guitar. Warm hollow-body archtop.' },
    ],
  },
};

export type LockKey = 'chords' | 'drums' | 'melody';

export interface LayerLocks {
  chords: boolean;
  drums: boolean;
  melody: boolean;
}

export interface LayerSeeds {
  chords?: string;
  drums?: string;
  melody?: string;
}

/** The seed each part is really composed from: its own when it has been frozen, otherwise the cable code. */
export function effectiveSeeds(cfg: { seed: string; layerSeeds?: LayerSeeds }): Required<LayerSeeds> {
  const ls = cfg.layerSeeds ?? {};
  return { chords: ls.chords ?? cfg.seed, drums: ls.drums ?? cfg.seed, melody: ls.melody ?? cfg.seed };
}

/** The style a station opens on: the first one offered. */
export function defaultStationStyle(genre: GenreId): StationStyleId {
  const spec = STATION_MODES[genre];
  return spec?.key === 'stationStyle' ? (spec.options[0].value as StationStyleId) : 'classic';
}

/** Zen Garden's Spa Calm: its own chords, band and levels, not just another instrument. */
export function isSpa(c: { genre: GenreId; stationStyle?: StationStyleId }): boolean {
  return c.genre === 'zen' && c.stationStyle === 'alt';
}

/** True when two configs compose different music (as opposed to the same music mixed differently). */
export function compositionChanged(
  a: { seed: string; genre: GenreId; layerSeeds?: LayerSeeds; stationStyle?: StationStyleId },
  b: { seed: string; genre: GenreId; layerSeeds?: LayerSeeds; stationStyle?: StationStyleId }
): boolean {
  const x = effectiveSeeds(a);
  const y = effectiveSeeds(b);
  return a.genre !== b.genre || isSpa(a) !== isSpa(b) || x.chords !== y.chords || x.drums !== y.drums || x.melody !== y.melody;
}

/** Worlds out in space: no sky to have weather in, so the Weather choice is not offered there. */
export const SKYLESS_WORLDS: readonly WorldId[] = ['deepField', 'farStation'];

export const TIMES_OF_DAY: TimeOfDayId[] = ['dawn', 'golden', 'twilight', 'midnight'];
export const WEATHERS: WeatherId[] = ['clear', 'rain', 'mist', 'starlight'];
export const AMBIENCE_MODES: AmbienceModeId[] = ['rain', 'brown', 'cabin', 'hearth', 'cafe', 'surf'];

export const AMBIENCE_META: Record<AmbienceModeId, { label: string; sliderLabel: string; sub: string }> = {
  rain: { label: 'Rain', sliderLabel: 'Rain', sub: 'soft window gusts' },
  brown: { label: 'Brown', sliderLabel: 'Brown noise', sub: 'deep chatter mask' },
  cabin: { label: 'Cabin', sliderLabel: 'Jet cabin', sub: '35,000 ft hum' },
  hearth: { label: 'Hearth', sliderLabel: 'Warm hearth', sub: 'ember crackle' },
  cafe: { label: 'Café', sliderLabel: 'Café murmur', sub: 'quiet room & porcelain' },
  surf: { label: 'Surf', sliderLabel: 'Coastal surf', sub: 'rolling ocean tide' },
};

export interface MixDefaults {
  vocals: number;
  melody: number;
  chords: number;
  bass: number;
  drumsLevel: number;
  chiptune: number;
  rain: number;
  ambienceMode: AmbienceModeId;
  vinyl: number;
  warmth: number;
  energy: number;
  journey: number;
  drumPattern: DrumPatternId;
}

export interface GenreMeta {
  id: GenreId;
  name: string;
  shortName: string;
  postTitle: string;
  tagline: string;
  defaultBpm: number;
  bpmMin: number;
  bpmMax: number;
  defaultWorld: WorldId;
  defaultTimeOfDay: TimeOfDayId;
  defaultWeather: WeatherId;
  defaultMix: MixDefaults;
  /** false: the joke strays (moving boxes, the mug, the transformer, the pouch, the flag) stay out of this station's space scenes
   * unless the listener turns on "Postcards from the Pouch". Only neutral things drift past. Absent means on. */
  driftJokes?: boolean;
}

export const GENRES: Record<GenreId, GenreMeta> = {
  lofi: {
    id: 'lofi', name: 'Lo-Fi Study', shortName: 'Lo-Fi', postTitle: 'The Chancery Desk',
    tagline: 'Swung boom-bap, dusty keys, upright bass and tape hiss for cable drafting.',
    defaultBpm: 78, bpmMin: 66, bpmMax: 92,
    defaultWorld: 'studyWindow', defaultTimeOfDay: 'midnight', defaultWeather: 'rain',
    defaultMix: { vocals: 0.22, melody: 0.62, chords: 0.72, bass: 0.68, drumsLevel: 0.7, chiptune: 0, rain: 0.42, ambienceMode: 'rain', vinyl: 0.5, warmth: 0.42, energy: 0.5, journey: 0.55, drumPattern: 'auto' },
  },
  piano: {
    id: 'piano', name: 'Felt Piano', shortName: 'Piano', postTitle: 'Line Advance Haze',
    tagline: 'Unhurried solo felt piano. No drums, no words — just room to think.',
    defaultBpm: 66, bpmMin: 54, bpmMax: 84,
    defaultWorld: 'cloudSea', defaultTimeOfDay: 'dawn', defaultWeather: 'mist',
    defaultMix: { vocals: 0.0, melody: 0.66, chords: 0.78, bass: 0.42, drumsLevel: 0.0, chiptune: 0, rain: 0.15, ambienceMode: 'rain', vinyl: 0.12, warmth: 0.5, energy: 0.4, journey: 0.6, drumPattern: 'auto' },
  },
  bossa: {
    id: 'bossa', name: 'Bossa Nova', shortName: 'Bossa', postTitle: 'Consulate Veranda',
    tagline: 'Nylon guitar, brushed percussion and a flute or tenor sax that never raises its voice.',
    defaultBpm: 68, bpmMin: 60, bpmMax: 82,
    defaultWorld: 'tropicalCoast', defaultTimeOfDay: 'golden', defaultWeather: 'clear',
    defaultMix: { vocals: 0.0, melody: 0.68, chords: 0.72, bass: 0.66, drumsLevel: 0.6, chiptune: 0, rain: 0.14, ambienceMode: 'surf', vinyl: 0.08, warmth: 0.62, energy: 0.5, journey: 0.5, drumPattern: 'auto' },
  },
  tropical: {
    id: 'tropical', name: 'Tropical House', shortName: 'Tropical', postTitle: 'R&R Daydreams',
    tagline: 'Wooden marimba, acoustic guitar, pan flute and a four-on-the-floor sea breeze.',
    defaultBpm: 110, bpmMin: 100, bpmMax: 118,
    defaultWorld: 'poolside', defaultTimeOfDay: 'golden', defaultWeather: 'clear',
    defaultMix: { vocals: 0.44, melody: 0.72, chords: 0.68, bass: 0.7, drumsLevel: 0.74, chiptune: 0, rain: 0.12, ambienceMode: 'surf', vinyl: 0.05, warmth: 0.74, energy: 0.65, journey: 0.65, drumPattern: 'auto' },
  },
  indie: {
    id: 'indie', name: 'Melodic House', shortName: 'House', postTitle: 'BCL Drafting',
    tagline: 'Rolling analog bass, long breathing pads, warm piano chords and slow builds toward the horizon.',
    defaultBpm: 122, bpmMin: 116, bpmMax: 126,
    defaultWorld: 'endlessRange', defaultTimeOfDay: 'twilight', defaultWeather: 'clear',
    defaultMix: { vocals: 0.48, melody: 0.56, chords: 0.72, bass: 0.74, drumsLevel: 0.76, chiptune: 0, rain: 0.0, ambienceMode: 'rain', vinyl: 0.08, warmth: 0.88, energy: 0.7, journey: 0.65, drumPattern: 'auto' },
  },
  stutter: {
    id: 'stutter', name: 'Stutter Electronic', shortName: 'Stutter', postTitle: 'Control Officer Cascade',
    tagline: 'Half-time snares, pitched vocal chops and supersaw chords that pump into big-sky drops.',
    defaultBpm: 150, bpmMin: 136, bpmMax: 164,
    defaultWorld: 'deskInbox', defaultTimeOfDay: 'golden', defaultWeather: 'starlight', // deskInbox
    defaultMix: { vocals: 0.8, melody: 0.66, chords: 0.7, bass: 0.72, drumsLevel: 0.78, chiptune: 0.0, rain: 0.0, ambienceMode: 'rain', vinyl: 0.1, warmth: 0.7, energy: 0.75, journey: 0.75, drumPattern: 'auto' },
  },
  synthwave: {
    id: 'synthwave', name: 'Synthwave', shortName: 'Synthwave', postTitle: 'Night Cable ’84',
    tagline: 'Gated snares, octave bass and neon rain corridors stretching forever.',
    defaultBpm: 104, bpmMin: 88, bpmMax: 118,
    defaultWorld: 'neonCity', defaultTimeOfDay: 'midnight', defaultWeather: 'rain',
    defaultMix: { vocals: 0.18, melody: 0.76, chords: 0.7, bass: 0.74, drumsLevel: 0.78, chiptune: 0, rain: 0.28, ambienceMode: 'rain', vinyl: 0.15, warmth: 0.8, energy: 0.72, journey: 0.6, drumPattern: 'auto' },
  },
  liquid: {
    id: 'liquid', name: 'Liquid Drum & Bass', shortName: 'Liquid', postTitle: 'Country Team Prep',
    tagline: '174 BPM rolling breaks, warm sub and soulful keys — fast hands, calm head.',
    defaultBpm: 174, bpmMin: 164, bpmMax: 178,
    defaultWorld: 'nightTrain', defaultTimeOfDay: 'twilight', defaultWeather: 'clear',
    defaultMix: { vocals: 0.46, melody: 0.66, chords: 0.72, bass: 0.72, drumsLevel: 0.74, chiptune: 0, rain: 0.0, ambienceMode: 'rain', vinyl: 0.08, warmth: 0.66, energy: 0.8, journey: 0.65, drumPattern: 'auto' },
  },
  garage: {
    id: 'garage', name: 'Future Garage', shortName: 'Garage', postTitle: 'Night Duty Officer',
    tagline: 'Shuffled two-step, deep sub and ghostly voices through neon rain.',
    defaultBpm: 132, bpmMin: 124, bpmMax: 140,
    defaultWorld: 'rainCorridor', defaultTimeOfDay: 'midnight', defaultWeather: 'rain',
    defaultMix: { vocals: 0.72, melody: 0.55, chords: 0.68, bass: 0.72, drumsLevel: 0.7, chiptune: 0, rain: 0.38, ambienceMode: 'rain', vinyl: 0.4, warmth: 0.5, energy: 0.6, journey: 0.6, drumPattern: 'auto' },
  },
  dub: {
    id: 'dub', name: 'Dub Techno', shortName: 'Dub', postTitle: 'The Back Channel',
    tagline: 'One chord, endless echoes. Hypnotic pulse for deep analysis.',
    defaultBpm: 120, bpmMin: 115, bpmMax: 125,
    defaultWorld: 'deepField', defaultTimeOfDay: 'midnight', defaultWeather: 'starlight',
    defaultMix: { vocals: 0.2, melody: 0.3, chords: 0.74, bass: 0.72, drumsLevel: 0.7, chiptune: 0, rain: 0.0, ambienceMode: 'rain', vinyl: 0.25, warmth: 0.5, energy: 0.55, journey: 0.45, drumPattern: 'auto' },
  },
  ambient: {
    id: 'ambient', name: 'Space Ambient', shortName: 'Ambient', postTitle: 'Orbital Attaché',
    tagline: 'Deep-space nebula, dark analog pulse, CS-80 motifs, bowed horizon arcs and distant telemetry.',
    defaultBpm: 60, bpmMin: 48, bpmMax: 80,
    defaultWorld: 'farStation', defaultTimeOfDay: 'midnight', defaultWeather: 'starlight', // v5 WO-1.4 step 5: Far Station (was deepField); links keep their own world
    driftJokes: false, // v5 WO-0.6: awe, not whimsy; "Postcards from the Pouch" brings the strays back
    defaultMix: { vocals: 0.6, melody: 0.80, chords: 0.72, bass: 0.74, drumsLevel: 0, chiptune: 0, rain: 0, ambienceMode: 'cabin', vinyl: 0, warmth: 0.86, energy: 0.54, journey: 0.72, drumPattern: 'auto' },
  },
  zen: {
    id: 'zen', name: 'Zen Garden', shortName: 'Zen', postTitle: 'The Tea Protocol',
    tagline: 'Koto, bamboo flute, singing bowls. Composure, rendered in pentatonic.',
    defaultBpm: 52, bpmMin: 48, bpmMax: 76,
    defaultWorld: 'cascadeValley', defaultTimeOfDay: 'dawn', defaultWeather: 'mist',
    defaultMix: { vocals: 0.0, melody: 0.7, chords: 0.7, bass: 0.45, drumsLevel: 0.6, chiptune: 0, rain: 0.2, ambienceMode: 'rain', vinyl: 0.05, warmth: 0.56, energy: 0.4, journey: 0.62, drumPattern: 'auto' },
  },
  chiptune: {
    id: 'chiptune', name: '8-Bit Quest', shortName: '8-Bit', postTitle: 'Side-Quest Desk',
    tagline: 'Pulse-wave leads, triangle bass, noise-channel drums and frame-fast arpeggios.',
    defaultBpm: 102, bpmMin: 84, bpmMax: 124,
    defaultWorld: 'pixelForest', defaultTimeOfDay: 'golden', defaultWeather: 'starlight',
    defaultMix: { vocals: 0.45, melody: 0.74, chords: 0.72, bass: 0.72, drumsLevel: 0.72, chiptune: 0.85, rain: 0.0, ambienceMode: 'hearth', vinyl: 0.04, warmth: 0.68, energy: 0.6, journey: 0.68, drumPattern: 'auto' },
  },
  jazz: {
    id: 'jazz', name: 'Café Jazz', shortName: 'Jazz', postTitle: 'National Day Reception',
    tagline: 'Brushes on the snare, a walking bass, and a different soloist working the room each set.',
    defaultBpm: 100, bpmMin: 84, bpmMax: 116,
    defaultWorld: 'residence', defaultTimeOfDay: 'twilight', defaultWeather: 'clear', // residence
    defaultMix: { vocals: 0.0, melody: 0.7, chords: 0.66, bass: 0.72, drumsLevel: 0.36, chiptune: 0, rain: 0.2, ambienceMode: 'cafe', vinyl: 0.06, warmth: 0.58, energy: 0.5, journey: 0.55, drumPattern: 'auto' },
  },
  downtempo: {
    id: 'downtempo', name: 'Downtempo', shortName: 'Downtempo', postTitle: 'CODEL Inbound',
    tagline: 'Heavy slow breaks, a gliding sub and strings with something to hide.',
    defaultBpm: 90, bpmMin: 84, bpmMax: 98,
    defaultWorld: 'nightTrain', defaultTimeOfDay: 'midnight', defaultWeather: 'mist',
    defaultMix: { vocals: 0.42, melody: 0.64, chords: 0.72, bass: 0.74, drumsLevel: 0.74, chiptune: 0, rain: 0.12, ambienceMode: 'brown', vinyl: 0.08, warmth: 0.55, energy: 0.5, journey: 0.6, drumPattern: 'auto' },
  },
  packout: { // packout
    id: 'packout', name: 'PCS Packout', shortName: 'Packout', postTitle: 'Last Night at Post', // packout
    tagline: 'Fingerpicked steel strings, a cajón on bare floorboards and a half-packed house that rings a little.', // packout
    defaultBpm: 88, bpmMin: 76, bpmMax: 104, // packout
    defaultWorld: 'packout', defaultTimeOfDay: 'golden', defaultWeather: 'clear', // packout
    defaultMix: { vocals: 0.0, melody: 0.66, chords: 0.74, bass: 0.62, drumsLevel: 0.56, chiptune: 0, rain: 0, ambienceMode: 'rain', vinyl: 0.05, warmth: 0.6, energy: 0.5, journey: 0.6, drumPattern: 'auto' }, // packout
  }, // packout
  desert: { // v6
    id: 'desert', name: 'Desert Acoustic', shortName: 'Desert', postTitle: 'The Border',
    tagline: 'Double-course oud, canyon slapback and a soft frame drum at dusk.',
    defaultBpm: 86, bpmMin: 72, bpmMax: 100,
    defaultWorld: 'borderPost', defaultTimeOfDay: 'twilight', defaultWeather: 'clear',
    defaultMix: { vocals: 0.6, melody: 0.68, chords: 0.72, bass: 0.6, drumsLevel: 0.52, chiptune: 0, rain: 0.08, ambienceMode: 'brown', vinyl: 0.06, warmth: 0.66, energy: 0.48, journey: 0.58, drumPattern: 'auto' },
  },
};

export const GENRE_ORDER: GenreId[] = [
  'lofi',
  'piano',
  'bossa',
  'tropical',
  'indie',
  'stutter',
  'synthwave',
  'liquid',
  'garage',
  'dub',
  'ambient',
  'zen',
  'chiptune',
  'jazz',
  'downtempo',
  'packout', // packout
  'desert', // v6: new stations go last, so number keys and older orders stay put
];

/** The stations panel lists the seventeen in four groups, named from the music itself. */
export const STATION_GROUPS: Array<{ name: string; note: string; ids: GenreId[] }> = [
  { name: 'Unhurried', note: 'little or no drums', ids: ['piano', 'zen', 'ambient', 'packout'] },
  { name: 'Steady', note: 'an easy backbeat', ids: ['lofi', 'bossa', 'jazz', 'downtempo', 'desert'] },
  { name: 'Moving', note: 'a pulse you can lean on', ids: ['tropical', 'indie', 'dub', 'garage'] },
  { name: 'Driving', note: 'fast and bright', ids: ['synthwave', 'stutter', 'liquid', 'chiptune'] },
];

/** `view`, when set, is the welcome screen's "Tonight's view" phrase in place of the name and subtitle. */
export const WORLDS: Record<WorldId, { name: string; subtitle: string; kind: WorldKind; view?: string }> = {
  rainCorridor: { name: 'Rain Corridor', subtitle: 'Endless megacity & sky traffic', kind: 'infinite' },
  pixelForest: { name: '8-Bit Woods', subtitle: 'Procedural pixel RPG forest', kind: 'infinite' },
  endlessRange: { name: 'Endless Range', subtitle: 'Infinite terrain flyover', kind: 'infinite' },
  cloudSea: { name: 'Above the Weather', subtitle: 'Cruising an endless cloud sea', kind: 'infinite' },
  nightTrain: { name: 'Night Train', subtitle: 'Countryside rolling past forever', kind: 'infinite' },
  deepField: { name: 'Deep Field', subtitle: 'Slow drift through nebulae', kind: 'infinite' },
  farStation: { name: 'Far Station', subtitle: 'An embassy in orbit, from the shuttle window', kind: 'infinite', view: 'Embassy Far Station, Hardship Post on the Outer Rim' }, // farStation (v5 WO-1.4)
  studyWindow: { name: 'Embassy Window', subtitle: 'Rainy capital skyline', kind: 'postcard' },
  tropicalCoast: { name: 'Tropical Coast', subtitle: 'Shimmering dusk ocean', kind: 'postcard' },
  cascadeValley: { name: 'Cascade Valley', subtitle: 'Misty alpine twilight', kind: 'postcard' },
  neonCity: { name: 'Neon Grid City', subtitle: 'Retro-future horizon', kind: 'postcard' },
  visaWindow: { name: 'Visa Window', subtitle: 'Interview window, slow queue', kind: 'postcard' }, // visaWindow
  residence: { name: 'The Residence', subtitle: 'Reception room, quartet in the corner', kind: 'postcard' }, // residence
  deskInbox: { name: 'Inbox Desk', subtitle: 'A very busy morning, forever', kind: 'postcard' }, // deskInbox
  packout: { name: 'Packout Day', subtitle: 'Boxes, tape, one last look', kind: 'postcard' }, // packout
  poolside: { name: 'Poolside', subtitle: 'Infinity pool, out of office', kind: 'postcard' }, // poolside
  borderPost: { name: 'The Border', subtitle: 'A mountain crossing, one lit window', kind: 'postcard', view: 'The Border, where the desert meets the pass' }, // v6: Desert Acoustic
};

export const WORLD_ORDER: WorldId[] = [
  'rainCorridor',
  'pixelForest',
  'endlessRange',
  'cloudSea',
  'nightTrain',
  'deepField',
  'farStation', // farStation
  'studyWindow',
  'tropicalCoast',
  'poolside', // poolside
  'cascadeValley',
  'neonCity',
  'visaWindow', // visaWindow
  'residence', // residence
  'deskInbox', // deskInbox
  'packout', // packout
  'borderPost', // v6: Desert Acoustic
];

export const DRUM_PATTERNS: Record<DrumPatternId, string> = {
  auto: 'Auto (station default)',
  boombap: 'Lo-Fi Boom-Bap',
  fourOnFloor: 'Four-on-the-Floor',
  stutterBreak: 'Syncopated Stutter Break',
  halftime: 'Half-Time',
  twoStep: 'Shuffled Two-Step',
  breakbeat: 'Rolling Breakbeat',
  bossa: 'Bossa Clave & Shaker',
  none: 'Beatless',
};

export interface DipLoFiConfig {
  seed: string;
  layerSeeds: LayerSeeds;
  locks: LayerLocks;
  genre: GenreId;
  bpm: number;
  vocals: number;
  melody: number;
  chords: number;
  bass: number;
  drumsLevel: number;
  drumPattern: DrumPatternId;
  chiptune: number;
  rain: number;
  ambienceMode: AmbienceModeId;
  vinyl: number;
  warmth: number;
  energy: number;
  journey: number;
  world: WorldId;
  timeOfDay: TimeOfDayId;
  weather: WeatherId;
  crt: boolean;
  lowPower: boolean;
  skyDrift: boolean;
  /** Felt Piano station only: which piano plays. A listener preference, kept across stations. */
  pianoVoice: PianoVoiceId;
  /** Per-station alternate character (e.g. Brushes vs Ride in Jazz, Nylon vs electric piano in Bossa). */
  stationStyle: StationStyleId;
  /** Staffer on Duty: the work laptop and phone are out (on the beach, and lit up elsewhere). Visual only. */
  onCall: boolean;
  /** v6: Space Ambient's six layers (the Sound tab's lab). A listener preference, kept across stations. */
  spaceLayers: SpaceLayers;
  /** Global choir voice character for choir-enabled stations. Kept across stations. */
  choirVoice: ChoirVoiceId;
  /** Desert Acoustic's physically modeled LF-glottal vocal mode. Kept across stations. */
  desertVoice: DesertVoiceId;
}

export const BPM_MIN = 48;
export const BPM_MAX = 180;

export function createDefaultConfig(genre: GenreId = 'lofi', seed = generateDiplomaticSeed()): DipLoFiConfig {
  const meta = GENRES[genre];
  const m = meta.defaultMix;
  return {
    seed,
    layerSeeds: {},
    locks: { chords: false, drums: false, melody: false },
    genre,
    bpm: meta.defaultBpm,
    vocals: m.vocals,
    melody: m.melody,
    chords: m.chords,
    bass: m.bass,
    drumsLevel: m.drumsLevel,
    drumPattern: m.drumPattern,
    chiptune: m.chiptune,
    rain: m.rain,
    ambienceMode: m.ambienceMode,
    vinyl: m.vinyl,
    warmth: m.warmth,
    energy: m.energy,
    journey: m.journey,
    world: meta.defaultWorld,
    timeOfDay: meta.defaultTimeOfDay,
    weather: meta.defaultWeather,
    crt: genre === 'synthwave', // Synthwave comes with its scanlines on (owner, Dec 2026); a link or a saved mix keeps its own
    lowPower: false,
    skyDrift: false,
    pianoVoice: 'felt',
    stationStyle: defaultStationStyle(genre),
    onCall: false,
    spaceLayers: { ...DEFAULT_SPACE_LAYERS },
    choirVoice: 'classic',
    desertVoice: 'journey',
  };
}

/**
 * Selected by today's Duty Officer: one deterministic global composition per UTC
 * calendar day, identical for every diplomat across all posts — zero backend required.
 */
export function buildDailyCableConfig(date = new Date()): { config: DipLoFiConfig; label: string } {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const dayStr = `${y}-${m}-${d}`;
  const rng = new SeededRng(`DIPLOFI-DAILY:${dayStr}`);
  const dailyGenres: GenreId[] = [...GENRE_ORDER];
  const genre = rng.pick(dailyGenres);
  // YY-DUTY-MMDD, in the cable-number style of every other code (e.g. 26-DUTY-1212). The old code drew a number here;
  // it is still drawn, unused, so the day's station and tempo stay the same.
  rng.int(100, 999);
  const seed = `${String(y % 100).padStart(2, '0')}-DUTY-${m}${d}`;
  const cfg = createDefaultConfig(genre, seed);
  const meta = GENRES[genre];
  cfg.bpm = Math.round(meta.defaultBpm + rng.int(-3, 3));
  return { config: cfg, label: `${dayStr} · ${meta.name}` };
}

/* ---------------------------------------------------------------------------
 * Taskings: pick by what you are doing, not by sub-genre name.
 * ------------------------------------------------------------------------- */

export interface Tasking {
  id: string;
  label: string;
  blurb: string;
  genre: GenreId;
  patch: Partial<DipLoFiConfig>;
  /** Sprint length and break (minutes), set when the tasking is picked and no sprint is under way. */
  cadence: [number, number];
}

/** The tasking whose beach scene shows the work laptop and phone. */
export const ON_CALL_TASKING = 'weekend';

export const TASKINGS: Tasking[] = [
  { id: 'urgent', label: 'Urgent Cable', blurb: 'Due in an hour. Fast, steady, no surprises.', genre: 'liquid', patch: { energy: 0.85, journey: 0.35, vocals: 0.2 }, cadence: [15, 3] },
  { id: 'analysis', label: 'Deep Analysis', blurb: 'One long thought, held.', genre: 'dub', patch: { energy: 0.5, journey: 0.3, ambienceMode: 'brown', rain: 0.18 }, cadence: [50, 10] },
  { id: 'language', label: 'Language Study', blurb: 'No voices to compete with the vocabulary.', genre: 'piano', patch: { vocals: 0, energy: 0.35 }, cadence: [25, 5] },
  { id: 'nightshift', label: 'Ops Center Night Shift', blurb: 'Awake at 3 a.m. in a rain-lit megacity.', genre: 'garage', patch: { rain: 0.48, ambienceMode: 'rain', energy: 0.52, world: 'rainCorridor', timeOfDay: 'midnight', weather: 'rain' }, cadence: [50, 10] },
  { id: 'talkers', label: 'Talking Points Sprint', blurb: 'Momentum, with a drop for every bullet.', genre: 'indie', patch: { energy: 0.8, journey: 0.8 }, cadence: [25, 5] },
  { id: 'weekend', label: 'Staffer on Duty', blurb: 'On call from the beach. Do Not Disturb off. Vibes on.', genre: 'bossa', patch: { world: 'tropicalCoast', timeOfDay: 'golden', weather: 'clear', ambienceMode: 'surf', rain: 0.2, onCall: true }, cadence: [25, 5] },
  { id: 'farpost', label: 'Far Post Night Watch', blurb: 'Deep work at the farthest post. Nobody calls.', genre: 'ambient', patch: { world: 'farStation', timeOfDay: 'midnight', weather: 'starlight' }, cadence: [90, 15] }, // farStation (owner's copy, 19 Dec 2026)
  { id: 'longhaul', label: 'Long-Haul Flight', blurb: 'Fourteen hours, window seat, orbital calm.', genre: 'ambient', patch: { world: 'cloudSea', timeOfDay: 'twilight', weather: 'clear', skyDrift: true, journey: 0.72, ambienceMode: 'cabin', rain: 0.28 }, cadence: [90, 15] },
  { id: 'inbox', label: 'Inbox Zero Push', blurb: 'Triage at speed. Delete without remorse.', genre: 'stutter', patch: { energy: 0.75, journey: 0.5, world: 'deskInbox' }, cadence: [15, 3] }, // deskInbox
  { id: 'visaline', label: 'Visa Line Patience', blurb: 'The queue is long. You are calm.', genre: 'lofi', patch: { energy: 0.42, journey: 0.3, ambienceMode: 'rain', rain: 0.3, world: 'visaWindow' }, cadence: [50, 10] },
  { id: 'decompress', label: 'Post-Briefing Decompression', blurb: 'The meeting is over. Breathe out.', genre: 'zen', patch: { energy: 0.3, world: 'cascadeValley', timeOfDay: 'dawn', weather: 'mist', ambienceMode: 'hearth', rain: 0.25 }, cadence: [25, 5] },
  { id: 'reception', label: 'National Day Reception', blurb: 'Canapés, small talk, a quartet in the corner.', genre: 'jazz', patch: { energy: 0.45, world: 'residence', timeOfDay: 'twilight', weather: 'clear', ambienceMode: 'cafe', rain: 0.24 }, cadence: [45, 15] }, // residence
  { id: 'codel', label: 'CODEL Inbound', blurb: 'Wheels down in ninety minutes. Nobody panic.', genre: 'downtempo', patch: { energy: 0.58, journey: 0.5, world: 'studyWindow', timeOfDay: 'twilight', weather: 'rain', ambienceMode: 'rain', rain: 0.22 }, cadence: [15, 3] },
  { id: 'packout', label: 'PCS Packout', blurb: 'The movers arrive at eight. The coffee maker is already in a crate.', genre: 'packout', patch: { energy: 0.5, journey: 0.6, world: 'packout', timeOfDay: 'dawn', weather: 'clear', ambienceMode: 'rain', rain: 0.08 }, cadence: [50, 10] }, // packout
  { id: 'quest', label: 'Side-Quest Sprint', blurb: 'Small tasks, one at a time. Each one is a quest.', genre: 'chiptune', patch: { energy: 0.6 }, cadence: [25, 5] }, // v4: the 8-Bit Quest tasking (draft copy, 17 Dec 2026)
];

/** The four taskings offered on the welcome screen; the rest are one step away. */
export const FEATURED_TASKINGS = ['urgent', 'inbox', 'quest', 'nightshift']; // owner, 17 Dec 2026: Inbox Zero and 8-Bit Quest in for Deep Analysis and Visa Line, so a phone still sees the scene

/** The stations panel lists taskings by the kind of day it is. */
export const TASKING_GROUPS: Array<{ name: string; ids: string[] }> = [
  { name: 'Against the clock', ids: ['urgent', 'talkers', 'inbox', 'codel', 'quest'] },
  { name: 'One long thought', ids: ['analysis', 'language', 'nightshift', 'longhaul', 'farpost'] },
  { name: 'Holding the line', ids: ['visaline', 'weekend', 'packout'] },
  { name: 'Standing down', ids: ['decompress', 'reception'] },
];

export const POUCH_LIMIT = 12;

/* ---------------------------------------------------------------------------
 * Shareable URL hash:  #v=<base64url json>
 * ------------------------------------------------------------------------- */

const own = <T extends object>(obj: T, key: unknown): key is keyof T =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);

export function sanitizeSeed(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').trim().slice(0, 24);
  return cleaned || null;
}

export function encodeConfigToHash(cfg: DipLoFiConfig): string {
  const pct = (v: number) => Math.round(v * 100);
  const compact: Record<string, unknown> = {
    s: cfg.seed,
    g: cfg.genre,
    b: Math.round(cfg.bpm),
    v: pct(cfg.vocals),
    m: pct(cfg.melody),
    ch: pct(cfg.chords),
    ba: pct(cfg.bass),
    c: pct(cfg.chiptune),
    d: pct(cfg.drumsLevel),
    p: cfg.drumPattern,
    r: pct(cfg.rain),
    am: cfg.ambienceMode,
    n: pct(cfg.vinyl),
    w: pct(cfg.warmth),
    e: pct(cfg.energy),
    j: pct(cfg.journey),
    sc: cfg.world,
    t: cfg.timeOfDay,
    wt: cfg.weather,
    crt: cfg.crt ? 1 : 0,
    sd: cfg.skyDrift ? 1 : 0,
  };
  // Only written when it differs from the default, so older links stay compact.
  if (cfg.pianoVoice === 'grand') compact.pv = 'grand';
  if (cfg.stationStyle === 'alt') compact.sv = 'alt';
  else if (cfg.genre === 'zen') compact.sv = 'temple';
  if (cfg.choirVoice && cfg.choirVoice !== 'classic') compact.cv = cfg.choirVoice;
  if (cfg.desertVoice && cfg.desertVoice !== 'journey') compact.dv = cfg.desertVoice;
  if (cfg.onCall) compact.oc = 1;
  // v6: only when a Space Ambient layer is off, so every older (and every default) link stays as it was.
  const sl = spaceLayersMask(cfg.spaceLayers ?? DEFAULT_SPACE_LAYERS);
  if (sl !== 63) compact.sl = sl | 64;
  if (cfg.layerSeeds.chords || cfg.layerSeeds.drums || cfg.layerSeeds.melody) {
    compact.ls = cfg.layerSeeds;
  }
  if (cfg.locks.chords || cfg.locks.drums || cfg.locks.melody) {
    compact.lk = (cfg.locks.chords ? 'c' : '') + (cfg.locks.drums ? 'd' : '') + (cfg.locks.melody ? 'm' : '');
  }
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(compact));
    let bin = '';
    for (const byte of bytes) bin += String.fromCharCode(byte);
    return `#v=${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  } catch {
    return '';
  }
}

export function decodeConfigFromHash(hash: string): DipLoFiConfig | null {
  if (!hash.startsWith('#v=') || hash.length > 2048) return null;
  try {
    const raw = hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    const padded = raw + '='.repeat((4 - (raw.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const o: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof o !== 'object' || o === null || Array.isArray(o)) return null;
    const f = o as Record<string, unknown>;

    const genre: GenreId = own(GENRES, f.g) ? f.g : 'lofi';
    const base = createDefaultConfig(genre, sanitizeSeed(f.s) ?? generateDiplomaticSeed());
    const meta = GENRES[genre];
    const pct = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : fallback;

    // A Zen Garden link with no style is from before it had two. It opens on Spa Calm, and at Spa Calm's tempo
    // unless the listener had moved it off the 60 BPM the station used to open at.
    const zenOld = genre === 'zen' && f.sv !== 'alt' && f.sv !== 'temple';
    const layerSeeds: LayerSeeds = {};
    if (typeof f.ls === 'object' && f.ls !== null && !Array.isArray(f.ls)) {
      const ls = f.ls as Record<string, unknown>;
      const sc = sanitizeSeed(ls.chords);
      const sd = sanitizeSeed(ls.drums);
      const sm = sanitizeSeed(ls.melody);
      if (sc) layerSeeds.chords = sc;
      if (sd) layerSeeds.drums = sd;
      if (sm) layerSeeds.melody = sm;
    }
    const lkStr = typeof f.lk === 'string' ? f.lk : '';
    const locks: LayerLocks = {
      chords: lkStr.includes('c'),
      drums: lkStr.includes('d'),
      melody: lkStr.includes('m'),
    };

    return {
      ...base,
      layerSeeds,
      locks,
      bpm:
        typeof f.b === 'number' && Number.isFinite(f.b) && !(zenOld && Math.round(f.b) === 60)
          ? Math.max(meta.bpmMin, Math.min(meta.bpmMax, Math.round(f.b)))
          : base.bpm,
      vocals: pct(f.v, base.vocals),
      melody: pct(f.m, base.melody),
      chords: pct(f.ch, base.chords),
      bass: pct(f.ba, base.bass),
      chiptune: pct(f.c, base.chiptune),
      drumsLevel: pct(f.d, base.drumsLevel),
      drumPattern: own(DRUM_PATTERNS, f.p) ? f.p : base.drumPattern,
      rain: pct(f.r, base.rain),
      ambienceMode: AMBIENCE_MODES.includes(f.am as AmbienceModeId) ? (f.am as AmbienceModeId) : base.ambienceMode,
      vinyl: pct(f.n, base.vinyl),
      warmth: pct(f.w, base.warmth),
      energy: pct(f.e, base.energy),
      journey: pct(f.j, base.journey),
      world: own(WORLDS, f.sc) ? f.sc : (typeof f.sc === 'string' && FORMER_WORLDS.get(f.sc)) || base.world,
      timeOfDay: TIMES_OF_DAY.includes(f.t as TimeOfDayId) ? (f.t as TimeOfDayId) : base.timeOfDay,
      weather: WEATHERS.includes(f.wt as WeatherId) ? (f.wt as WeatherId) : base.weather,
      crt: f.crt === 1 || f.crt === true,
      skyDrift: f.sd === 1 || f.sd === true,
      // Links from before the option existed carry no `pv`/`sv`: they open on the classic voice.
      pianoVoice: f.pv === 'grand' ? 'grand' : 'felt',
      // A station without a second sound (Café Jazz had one once) opens on its only one.
      stationStyle: zenOld ? defaultStationStyle(genre) : f.sv === 'alt' && STATION_MODES[genre]?.key === 'stationStyle' ? 'alt' : 'classic',
      // Links from before Staffer on Duty could be shared carry no `oc`: off.
      onCall: f.oc === 1 || f.oc === true,
      // Links from before v6 carry no `sl`: every layer on.
      spaceLayers: spaceLayersFromMask(f.sl ?? 63),
      choirVoice: f.cv === 'satb' || f.cv === 'baritone' ? f.cv : 'classic',
      desertVoice: f.dv === 'full' || f.dv === 'kargyraa' || f.dv === 'monastery' || f.dv === 'sygyt' ? 'full' : f.dv === 'cry' ? 'cry' : 'journey',
    };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------------------
 * Preferences that survive a browser restart
 * ------------------------------------------------------------------------- */

export interface Pouch {
  name: string;
  hash: string;
}

export interface Prefs {
  volume: number;
  lowPower: boolean;
  /** True only when the listener switched "Backdrop follows station" off themselves. */
  keepBackdrop: boolean;
  lastHash: string;
  focusMinutes: number;
  breakMinutes: number;
  sprintDate: string;
  sprintCount: number;
  pouches: Pouch[];
  /** Every focus sprint ever finished in this browser (sprintCount resets daily). */
  lifetimeSprints: number;
  /** One-time notes already shown (see MILESTONE_LINES). */
  milestones: string[];
  /** Stations listened to at least once, for the every-post note. */
  stationsHeard: GenreId[];
  questIntroDate: string; // questIntro: the local day the 8-Bit Quest opening was last shown
  /** The tasking the last mix was picked by, if it still stood when the page closed. Absent in older saved data. */
  lastTasking: string;
  /** Audio only: no backdrop is drawn at all. Absent in older saved data. */
  audioOnly: boolean;
  /** Inbox Desk's screen: follows the time of day, or always light / dark. Absent in older saved data. */
  deskTheme: DeskTheme;
  /** "Postcards from the Pouch": the joke strays drift through Space Ambient's scenes too. Absent in older saved data (off). */
  pouchStrays: boolean;
  /** v5 WO-0.5 "Keep screen awake": hold a screen wake lock while playing in front. Absent in older saved data (off). */
  keepAwake: boolean;
}

export type DeskTheme = 'auto' | 'light' | 'dark';
export const DESK_THEMES: DeskTheme[] = ['auto', 'light', 'dark'];

const PREFS_KEY = 'diplofi:v2';

const todayKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Links and pouches keep the scene id they were saved with. Where each id no longer in use opens now. */
const FORMER_WORLDS: ReadonlyMap<string, WorldId> = new Map<string, WorldId>([
  ['blade' + 'Runner', 'rainCorridor'], // renamed
  ['orbitalHorizon', 'farStation'], // retired (owner, 23 Dec 2026): Far Station has the view from orbit
]);

export function loadPrefs(): Prefs {
  const defaults: Prefs = {
    volume: 0.8, lowPower: false, keepBackdrop: false, lastHash: '',
    focusMinutes: 25, breakMinutes: 5, sprintDate: todayKey(), sprintCount: 0, pouches: [],
    lifetimeSprints: 0, milestones: [], stationsHeard: [],
    questIntroDate: '', // questIntro
    lastTasking: '',
    audioOnly: false,
    deskTheme: 'auto',
    pouchStrays: false,
    keepAwake: false,
  };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw) as Partial<Prefs>;
    const num = (v: unknown, lo: number, hi: number, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
    const sameDay = p.sprintDate === todayKey();
    return {
      volume: num(p.volume, 0, 1, defaults.volume),
      lowPower: p.lowPower === true,
      // Older versions stored `followStation: false` after any backdrop pick; that is ignored on purpose,
      // so every station comes up with its own backdrop unless the switch was turned off by hand.
      keepBackdrop: p.keepBackdrop === true,
      lastHash: typeof p.lastHash === 'string' ? p.lastHash.slice(0, 2048) : '',
      focusMinutes: num(p.focusMinutes, 1, 180, 25),
      breakMinutes: num(p.breakMinutes, 1, 60, 5),
      sprintDate: todayKey(),
      sprintCount: sameDay ? num(p.sprintCount, 0, 999, 0) : 0,
      pouches: Array.isArray(p.pouches)
        ? p.pouches
            .filter((x): x is Pouch => !!x && typeof x.name === 'string' && typeof x.hash === 'string')
            .slice(0, POUCH_LIMIT)
            .map((x) => ({ name: x.name.slice(0, 32), hash: x.hash.slice(0, 2048) }))
        : [],
      // Saved data from before these fields existed: start from what is known, so a
      // returning listener is not congratulated on a "first" they did long ago.
      lifetimeSprints: num(p.lifetimeSprints, 0, 1e6, sameDay ? num(p.sprintCount, 0, 999, 0) : 0),
      milestones: Array.isArray(p.milestones)
        ? p.milestones.filter((x): x is string => typeof x === 'string').slice(0, 32)
        : [
            ...(Array.isArray(p.pouches) && p.pouches.length > 0 ? ['firstPouch'] : []),
            ...((sameDay && num(p.sprintCount, 0, 999, 0) > 0) ? ['firstSprint'] : []),
            // An older version was in use, so links have likely been shared before.
            ...(typeof p.lastHash === 'string' ? ['firstLink'] : []),
          ],
      stationsHeard: Array.isArray(p.stationsHeard)
        ? p.stationsHeard.filter((x): x is GenreId => own(GENRES, x))
        : [],
      questIntroDate: typeof p.questIntroDate === 'string' ? p.questIntroDate.slice(0, 10) : '', // questIntro
      lastTasking: TASKINGS.some((t) => t.id === p.lastTasking) ? (p.lastTasking as string) : '',
      audioOnly: p.audioOnly === true,
      deskTheme: DESK_THEMES.includes(p.deskTheme as DeskTheme) ? (p.deskTheme as DeskTheme) : 'auto',
      pouchStrays: p.pouchStrays === true,
      keepAwake: p.keepAwake === true,
    };
  } catch {
    return defaults;
  }
}

function savePrefs(prefs: Prefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage blocked */
  }
}

export interface TimerState {
  mode: 'focus' | 'break';
  focusMinutes: number;
  breakMinutes: number;
  remainingSeconds: number;
  running: boolean;
  endsAt: number | null;
  completedSprints: number;
  /** Handover Note: resolve the music into a gentle outro right at 00:00. */
  handoverNote: boolean;
}

export interface QuietHoursState {
  active: boolean;
  durationMinutes: number;
  startedAt: number | null;
  endsAt: number | null;
  startEnergy: number;
  startDrums: number;
  startVocals: number;
  /** The sky before the fade turned it to midnight; put back if Quiet Hours is cancelled. */
  startTimeOfDay: TimeOfDayId | null;
  /**
   * The fade finished and the hush is still in place: the last mix is saved with the levels from
   * before the fade, so a reload the next day does not start at a whisper. Cleared by any change
   * the listener makes to the mix.
   */
  hushed: boolean;
}

export interface AppState {
  config: DipLoFiConfig;
  isPlaying: boolean;
  hasEntered: boolean;
  muted: boolean;
  volume: number;
  drawerOpen: boolean;
  drawerTab: DrawerTab;
  /** The stations panel (stations, taskings, saved mixes), opened from the station name. */
  stationsOpen: boolean;
  stationsView: StationsView;
  /** The "More" menu in the playing bar. */
  menuOpen: boolean;
  zenMode: boolean;
  shortcutsOpen: boolean;
  followStation: boolean;
  timer: TimerState;
  quietHours: QuietHoursState;
  currentChordLabel: string;
  sectionLabel: string;
  dispatchLine: string;
  pouches: Pouch[];
  /** The "Staffer on Duty" tasking is active: the beach scene shows the work laptop and phone. */
  onCall: boolean;
  /** The tasking the current mix was picked by. Cleared as soon as the listener leaves its station. */
  taskingId: string | null;
  /** Audio only: the backdrop is not drawn, and the graphics card is left alone. A listener preference, never in a link. */
  audioOnly: boolean;
  /** Inbox Desk's screen theme (a preference, never in links). */
  deskTheme: DeskTheme;
  /** "Postcards from the Pouch" (a preference, never in links). */
  pouchStrays: boolean;
  /** "Keep screen awake" (a preference, never in links). */
  keepAwake: boolean;
  /** The hallway knock (D): the music is turned well down until D again, or the volume is touched. Never saved. */
  ducked: boolean;
}

/** Everything one "Undo" puts back: the whole mix and what it was picked by. */
export interface MixSnapshot {
  config: DipLoFiConfig;
  taskingId: string | null;
  dispatchLine: string;
}

type Listener = (state: AppState, changedKeys: Set<string>) => void;

export class Store {
  private state: AppState;
  private listeners = new Set<Listener>();
  private prefs: Prefs;
  private saveTimer: number | null = null;
  private hashTimer: number | null = null;

  /** `resumeTasking`: the opening mix is the last visit's, so the tasking it was picked by still stands. */
  constructor(initialConfig: DipLoFiConfig, prefs: Prefs, resumeTasking = false) {
    this.prefs = prefs;
    window.addEventListener('pagehide', () => {
      this.flushHash();
      this.flushPersist();
    });
    const tasking = resumeTasking ? TASKINGS.find((t) => t.id === prefs.lastTasking && t.genre === initialConfig.genre) : undefined;
    // A resumed Staffer on Duty from before the link carried it keeps its laptop on the beach.
    const onCall = initialConfig.onCall || tasking?.id === ON_CALL_TASKING;
    this.state = {
      config: { ...initialConfig, lowPower: prefs.lowPower, onCall },
      isPlaying: false,
      hasEntered: false,
      muted: false,
      volume: prefs.volume,
      drawerOpen: false,
      drawerTab: 'sound',
      stationsOpen: false,
      stationsView: 'station',
      menuOpen: false,
      zenMode: false,
      shortcutsOpen: false,
      followStation: !prefs.keepBackdrop,
      timer: {
        mode: 'focus',
        focusMinutes: prefs.focusMinutes,
        breakMinutes: prefs.breakMinutes,
        remainingSeconds: prefs.focusMinutes * 60,
        running: false,
        endsAt: null,
        completedSprints: prefs.sprintCount,
        handoverNote: true,
      },
      quietHours: {
        active: false,
        durationMinutes: 20,
        startedAt: null,
        endsAt: null,
        startEnergy: initialConfig.energy,
        startDrums: initialConfig.drumsLevel,
        startVocals: initialConfig.vocals,
        startTimeOfDay: null,
        hushed: false,
      },
      currentChordLabel: '—',
      sectionLabel: '',
      dispatchLine: pickDispatch({ genre: initialConfig.genre, config: initialConfig }),
      pouches: prefs.pouches,
      onCall,
      taskingId: tasking?.id ?? null,
      audioOnly: prefs.audioOnly,
      deskTheme: prefs.deskTheme,
      pouchStrays: prefs.pouchStrays,
      keepAwake: prefs.keepAwake,
      ducked: false,
    };
  }

  get(): AppState {
    return this.state;
  }

  /** A focus sprint is running (some whisper lines only make sense then). */
  sprinting(): boolean {
    return this.state.timer.running && this.state.timer.mode === 'focus';
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(keys: string[]): void {
    const keySet = new Set(keys);
    for (const listener of this.listeners) listener(this.state, keySet);
  }

  private persist(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => this.flushPersist(), 400);
  }

  private flushPersist(): void {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    } else {
      return;
    }
    const s = this.state;
    const q = s.quietHours;
    // While Quiet Hours fades (or its hush stands), the last mix is the one from before the fade.
    const lastConfig = q.active || q.hushed ? { ...s.config, energy: q.startEnergy, drumsLevel: q.startDrums, vocals: q.startVocals } : s.config;
    this.prefs = {
      volume: s.volume,
      lowPower: s.config.lowPower,
      keepBackdrop: !s.followStation,
      lastHash: encodeConfigToHash(lastConfig),
      focusMinutes: s.timer.focusMinutes,
      breakMinutes: s.timer.breakMinutes,
      sprintDate: todayKey(),
      sprintCount: s.timer.completedSprints,
      pouches: s.pouches,
      lifetimeSprints: this.prefs.lifetimeSprints,
      milestones: this.prefs.milestones,
      stationsHeard: this.prefs.stationsHeard,
      questIntroDate: this.prefs.questIntroDate, // questIntro
      lastTasking: s.taskingId ?? '',
      audioOnly: s.audioOnly,
      deskTheme: s.deskTheme,
      pouchStrays: s.pouchStrays,
      keepAwake: s.keepAwake,
    };
    savePrefs(this.prefs);
  }

  /** Marks a one-time note as shown. True only the first time, so the caller shows it once. */
  claimMilestone(id: string): boolean {
    if (this.prefs.milestones.includes(id)) return false;
    this.prefs = { ...this.prefs, milestones: [...this.prefs.milestones, id] };
    this.persist();
    return true;
  }

  /** Counts a finished focus sprint toward the all-time total and returns that total. */
  countLifetimeSprint(): number {
    this.prefs = { ...this.prefs, lifetimeSprints: this.prefs.lifetimeSprints + 1 };
    this.persist();
    return this.prefs.lifetimeSprints;
  }

  /** Records that a station was heard. True when this completes the full set. */
  noteStationHeard(genre: GenreId): boolean {
    if (this.prefs.stationsHeard.includes(genre)) return false;
    const heard = [...this.prefs.stationsHeard, genre];
    this.prefs = { ...this.prefs, stationsHeard: heard };
    this.persist();
    return GENRE_ORDER.every((g) => heard.includes(g));
  }

  /** True the first time it is asked each local calendar day: the 8-Bit Quest opening shows once a day. */ // questIntro
  claimQuestIntro(): boolean { // questIntro
    const today = todayKey(); // questIntro
    if (this.prefs.questIntroDate === today) return false; // questIntro
    this.prefs = { ...this.prefs, questIntroDate: today }; // questIntro
    this.persist(); // questIntro
    return true; // questIntro
  } // questIntro

  private flushHash(): void {
    if (this.hashTimer !== null) {
      window.clearTimeout(this.hashTimer);
      this.hashTimer = null;
    }
    const hash = encodeConfigToHash(this.state.config);
    if (hash && window.location.hash !== hash) {
      try {
        history.replaceState(null, '', hash);
      } catch {
        // Sandboxed iframes or file:// origins may restrict replaceState
      }
    }
  }

  private scheduleHash(immediate: boolean): void {
    if (immediate) {
      this.flushHash();
      return;
    }
    if (this.hashTimer !== null) window.clearTimeout(this.hashTimer);
    this.hashTimer = window.setTimeout(() => this.flushHash(), 150);
  }

  updateConfig(patch: Partial<DipLoFiConfig>, syncUrl = true): void {
    this.state = { ...this.state, config: { ...this.state.config, ...patch } };
    // The fade itself never syncs the URL; any other change to the levels or station is the listener's.
    if (syncUrl && this.state.quietHours.hushed && ('energy' in patch || 'drumsLevel' in patch || 'vocals' in patch || 'genre' in patch)) {
      this.state = { ...this.state, quietHours: { ...this.state.quietHours, hushed: false } };
    }
    if (syncUrl) {
      this.scheduleHash('genre' in patch || 'seed' in patch);
    }
    const onCallChanged = this.state.config.onCall !== this.state.onCall;
    if (onCallChanged) this.state = { ...this.state, onCall: this.state.config.onCall };
    this.persist();
    this.emit(['config', ...Object.keys(patch).map((k) => `config.${k}`), ...(onCallChanged ? ['onCall'] : [])]);
  }

  /**
   * Lock & Mutate: reroll the cable code while preserving the sub-seed of any
   * locked layer (chords, drums, melody), so listeners can steer instead of gambling.
   */
  mutateVariation(): string {
    const cur = this.state.config;
    const { locks, layerSeeds } = cur;
    // Everything frozen: there is nothing to reroll, so the cable code (and the music) stays put.
    if (locks.chords && locks.drums && locks.melody) return cur.seed;
    const nextSeed = generateDiplomaticSeed();
    const nextLayerSeeds: LayerSeeds = {};
    if (locks.chords) nextLayerSeeds.chords = layerSeeds.chords ?? cur.seed;
    if (locks.drums) nextLayerSeeds.drums = layerSeeds.drums ?? cur.seed;
    if (locks.melody) nextLayerSeeds.melody = layerSeeds.melody ?? cur.seed;
    this.updateConfig({ seed: nextSeed, layerSeeds: nextLayerSeeds }, true);
    return nextSeed;
  }

  toggleLock(key: LockKey): boolean {
    const cur = this.state.config;
    const nextLocked = !cur.locks[key];
    const locks: LayerLocks = { ...cur.locks, [key]: nextLocked };
    // Freezing or releasing a part must not change what is playing. A part that was carried over
    // from an earlier cable code keeps that seed when it is released; it is rerolled by the next Mutate.
    const layerSeeds: LayerSeeds = { ...cur.layerSeeds };
    if (nextLocked) layerSeeds[key] = layerSeeds[key] ?? cur.seed;
    else if (layerSeeds[key] === cur.seed) delete layerSeeds[key]; // same as the cable code: nothing to carry
    this.updateConfig({ locks, layerSeeds }, true);
    return nextLocked;
  }

  selectGenre(genre: GenreId, preserveSeed = false): void {
    const cur = this.state.config;
    const next = createDefaultConfig(genre, preserveSeed ? cur.seed : generateDiplomaticSeed());
    next.lowPower = cur.lowPower;
    next.skyDrift = cur.skyDrift;
    next.pianoVoice = cur.pianoVoice;
    next.spaceLayers = cur.spaceLayers;
    next.choirVoice = cur.choirVoice;
    next.desertVoice = cur.desertVoice;
    if (!this.state.followStation) {
      next.world = cur.world;
      next.timeOfDay = cur.timeOfDay;
      next.weather = cur.weather;
      next.crt = cur.crt;
    }
    this.state = { ...this.state, taskingId: null, dispatchLine: pickDispatch({ genre, config: next, sprint: this.sprinting() }) };
    this.updateConfig(next, true);
    this.emit(['dispatchLine', 'onCall', 'taskingId']);
  }

  /**
   * A whole new mix (a tasking, a saved mix, a link, Reset, Undo, Today's mix, Surprise me) brings its own levels, so a running
   * Quiet Hours fade ends there instead of pulling the new mix down. True if one was running.
   */
  private endQuietHoursForNewMix(): boolean {
    const q = this.state.quietHours;
    if (!q.active && !q.hushed) return false;
    this.state = { ...this.state, quietHours: { ...q, active: false, startedAt: null, endsAt: null, hushed: false } };
    this.emit(['quietHours']);
    return q.active;
  }

  /** Picks a tasking. `cadence` says whether its sprint length was set ('set') or a sprint under way was left alone ('kept'). */
  applyTasking(tasking: Tasking): { quietEnded: boolean; cadence: 'set' | 'kept' | 'same' } {
    const cur = this.state.config;
    const next = { ...createDefaultConfig(tasking.genre), ...tasking.patch };
    next.lowPower = cur.lowPower;
    next.pianoVoice = cur.pianoVoice;
    next.spaceLayers = cur.spaceLayers;
    next.choirVoice = cur.choirVoice;
    next.desertVoice = cur.desertVoice;
    if (!this.state.followStation) {
      next.world = cur.world;
      next.timeOfDay = cur.timeOfDay;
      next.weather = cur.weather;
      next.crt = cur.crt;
    }
    const quietEnded = this.endQuietHoursForNewMix();
    next.onCall = tasking.id === ON_CALL_TASKING || !!tasking.patch.onCall;
    this.state = { ...this.state, taskingId: tasking.id, dispatchLine: pickDispatch({ genre: tasking.genre, config: next, sprint: this.sprinting() }) };
    this.updateConfig(next, true);
    this.emit(['dispatchLine', 'onCall', 'taskingId']);
    // The tasking's sprint cadence, only while no sprint is under way (never one running, paused or on its break).
    const t = this.state.timer;
    const [focus, rest] = tasking.cadence;
    let cadence: 'set' | 'kept' | 'same' = 'same';
    if (t.focusMinutes !== focus || t.breakMinutes !== rest) {
      const idle = !t.running && t.mode === 'focus' && t.remainingSeconds === t.focusMinutes * 60;
      if (idle) {
        this.updateTimer({ focusMinutes: focus, breakMinutes: rest, remainingSeconds: focus * 60 });
        cadence = 'set';
      } else cadence = 'kept';
    }
    return { quietEnded, cadence };
  }

  applyDailyCable(): string {
    this.endQuietHoursForNewMix();
    const cur = this.state.config;
    const { config, label } = buildDailyCableConfig();
    config.lowPower = cur.lowPower;
    config.pianoVoice = cur.pianoVoice;
    config.spaceLayers = cur.spaceLayers;
    config.choirVoice = cur.choirVoice;
    config.desertVoice = cur.desertVoice;
    config.skyDrift = cur.skyDrift;
    // A pinned backdrop stays, as it does for a station change.
    if (!this.state.followStation) {
      config.world = cur.world;
      config.timeOfDay = cur.timeOfDay;
      config.weather = cur.weather;
      config.crt = cur.crt;
    }
    this.state = { ...this.state, taskingId: null, dispatchLine: `Selected by today’s Duty Officer (${label}) — same broadcast across all posts today.` };
    this.updateConfig(config, true);
    this.emit(['dispatchLine', 'onCall', 'taskingId']);
    return label;
  }

  randomizeAll(): void {
    this.endQuietHoursForNewMix();
    const genre = GENRE_ORDER[Math.floor(Math.random() * GENRE_ORDER.length)];
    const meta = GENRES[genre];
    const m = meta.defaultMix;
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const near = (v: number, spread: number) => clamp(v + (Math.random() - 0.5) * spread);
    const cur = this.state.config;
    const follow = this.state.followStation;
    const chipEligible = genre === 'chiptune' || genre === 'synthwave' || genre === 'stutter';

    const weather = follow ? (Math.random() < 0.6 ? meta.defaultWeather : pick(WEATHERS)) : cur.weather;
    // The line is picked against the station's own mix; the dice below only nudge it.
    this.state = { ...this.state, taskingId: null, dispatchLine: pickDispatch({ genre, config: { ...m, pianoVoice: cur.pianoVoice }, sprint: this.sprinting() }) };
    this.updateConfig(
      {
        onCall: false,
        seed: generateDiplomaticSeed(),
        layerSeeds: {},
        locks: { chords: false, drums: false, melody: false },
        genre,
        bpm: Math.round(meta.bpmMin + Math.random() * (meta.bpmMax - meta.bpmMin)),
        vocals: m.vocals < 0.05 ? m.vocals : near(m.vocals, 0.35),
        melody: near(m.melody, 0.25),
        chords: near(m.chords, 0.15),
        bass: near(m.bass, 0.15),
        chiptune: chipEligible && Math.random() < 0.2 ? 0.45 + Math.random() * 0.45 : m.chiptune,
        drumsLevel: m.drumsLevel < 0.05 ? m.drumsLevel : near(m.drumsLevel, 0.2),
        drumPattern: 'auto',
        rain: weather === 'rain' ? 0.3 + Math.random() * 0.35 : near(m.rain, 0.15),
        ambienceMode: weather === 'rain' ? 'rain' : m.ambienceMode,
        vinyl: near(m.vinyl, 0.25),
        warmth: near(m.warmth, 0.25),
        energy: near(m.energy, 0.35),
        journey: near(m.journey, 0.35),
        world: follow ? (Math.random() < 0.55 ? meta.defaultWorld : pick(WORLD_ORDER)) : cur.world,
        timeOfDay: follow ? (Math.random() < 0.55 ? meta.defaultTimeOfDay : pick(TIMES_OF_DAY)) : cur.timeOfDay,
        weather,
        crt: follow ? (genre === 'synthwave' ? Math.random() < 0.85 : Math.random() < 0.08) : cur.crt,
        // A station's second mode: Felt Piano's is its voice (Felt or Grand); the others' is the style.
        // Zen Garden stays on Spa Calm: Temple Garden is only ever the listener's own pick.
        stationStyle: genre !== 'zen' && STATION_MODES[genre]?.key === 'stationStyle' && Math.random() < 0.35 ? (STATION_MODES[genre]!.options[1].value as StationStyleId) : defaultStationStyle(genre),
        ...(STATION_MODES[genre]?.key === 'pianoVoice' ? { pianoVoice: Math.random() < 0.35 ? ('grand' as const) : ('felt' as const) } : {}),
      },
      true
    );
    this.emit(['dispatchLine', 'onCall', 'taskingId']);
  }

  /**
   * Replaces the whole mix with one from somewhere else (a saved mix, a pasted link, a station reset).
   * Whatever tasking was set no longer describes it.
   */
  loadMix(config: Partial<DipLoFiConfig>, syncUrl = true): boolean {
    const quietEnded = this.endQuietHoursForNewMix();
    this.state = { ...this.state, taskingId: null };
    // A mix from somewhere else brings its own Staffer on Duty (links from before it existed: off).
    this.updateConfig({ onCall: false, ...config }, syncUrl);
    this.emit(['onCall', 'taskingId']);
    return quietEnded;
  }

  snapshotMix(): MixSnapshot {
    const s = this.state;
    return { config: s.config, taskingId: s.taskingId, dispatchLine: s.dispatchLine };
  }

  /** Puts a snapshot back exactly: station, sliders, locks, cable code and backdrop. */
  restoreMix(snap: MixSnapshot): boolean {
    const quietEnded = this.endQuietHoursForNewMix();
    this.state = { ...this.state, taskingId: snap.taskingId, dispatchLine: snap.dispatchLine };
    this.updateConfig(snap.config, true);
    this.emit(['dispatchLine', 'onCall', 'taskingId']);
    return quietEnded;
  }

  updateUI(patch: Partial<Omit<AppState, 'config' | 'timer' | 'quietHours'>>): void {
    this.state = { ...this.state, ...patch };
    if ('volume' in patch || 'followStation' in patch || 'pouches' in patch || 'taskingId' in patch || 'audioOnly' in patch || 'deskTheme' in patch || 'pouchStrays' in patch || 'keepAwake' in patch) this.persist();
    this.emit(Object.keys(patch));
  }

  updateTimer(patch: Partial<TimerState>): void {
    this.state = { ...this.state, timer: { ...this.state.timer, ...patch } };
    if ('completedSprints' in patch || 'focusMinutes' in patch || 'breakMinutes' in patch) this.persist();
    this.emit(['timer']);
  }

  updateQuietHours(patch: Partial<QuietHoursState>): void {
    this.state = { ...this.state, quietHours: { ...this.state.quietHours, ...patch } };
    if ('hushed' in patch || 'active' in patch) this.persist(); // the saved last mix depends on it
    this.emit(['quietHours']);
  }

  savePouch(name: string): boolean {
    const clean = Store.pouchName(name);
    if (!clean) return false;
    const hash = encodeConfigToHash(this.state.config);
    const rest = this.state.pouches.filter((p) => p.name !== clean);
    this.updateUI({ pouches: [{ name: clean, hash }, ...rest].slice(0, POUCH_LIMIT) });
    return true;
  }

  /** The name a mix would be saved under, as savePouch cleans it. */
  static pouchName(name: string): string {
    return name.replace(/[<>]/g, '').trim().slice(0, 32);
  }

  deletePouch(name: string): void {
    this.updateUI({ pouches: this.state.pouches.filter((p) => p.name !== name) });
  }
}
