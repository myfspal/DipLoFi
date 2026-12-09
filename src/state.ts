import { generateDiplomaticSeed } from './audio/prng';
import { pickDispatch } from './dispatches';

export type GenreId =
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
  | 'zen';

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

export type WorldId =
  | 'endlessRange'
  | 'cloudSea'
  | 'nightTrain'
  | 'deepField'
  | 'studyWindow'
  | 'tropicalCoast'
  | 'cascadeValley'
  | 'neonCity'
  | 'orbitalHorizon';

/** 'infinite' worlds are seed-generated and travel forever; 'postcard' worlds are the fixed v1 scenes. */
export type WorldKind = 'infinite' | 'postcard';

export type TimeOfDayId = 'dawn' | 'golden' | 'twilight' | 'midnight';

export type WeatherId = 'clear' | 'rain' | 'mist' | 'starlight';

export type DrawerTab = 'sound' | 'backdrop' | 'timer';

export const TIMES_OF_DAY: TimeOfDayId[] = ['dawn', 'golden', 'twilight', 'midnight'];
export const WEATHERS: WeatherId[] = ['clear', 'rain', 'mist', 'starlight'];

export interface MixDefaults {
  vocals: number;
  melody: number;
  chords: number;
  bass: number;
  drumsLevel: number;
  chiptune: number;
  rain: number;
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
}

export const GENRES: Record<GenreId, GenreMeta> = {
  lofi: {
    id: 'lofi', name: 'Lo-Fi Study', shortName: 'Lo-Fi', postTitle: 'The Chancellery Desk',
    tagline: 'Swung boom-bap, dusty keys, upright bass and tape hiss for cable drafting.',
    defaultBpm: 78, bpmMin: 66, bpmMax: 92,
    defaultWorld: 'studyWindow', defaultTimeOfDay: 'midnight', defaultWeather: 'rain',
    defaultMix: { vocals: 0.35, melody: 0.62, chords: 0.7, bass: 0.68, drumsLevel: 0.7, chiptune: 0, rain: 0.42, vinyl: 0.5, warmth: 0.42, energy: 0.5, journey: 0.55, drumPattern: 'auto' },
  },
  piano: {
    id: 'piano', name: 'Felt Piano', shortName: 'Piano', postTitle: 'The Residence Salon',
    tagline: 'Unhurried solo felt piano. No drums, no words — just room to think.',
    defaultBpm: 66, bpmMin: 54, bpmMax: 84,
    defaultWorld: 'cloudSea', defaultTimeOfDay: 'dawn', defaultWeather: 'mist',
    defaultMix: { vocals: 0.0, melody: 0.72, chords: 0.75, bass: 0.4, drumsLevel: 0.0, chiptune: 0, rain: 0.15, vinyl: 0.12, warmth: 0.5, energy: 0.4, journey: 0.55, drumPattern: 'auto' },
  },
  bossa: {
    id: 'bossa', name: 'Bossa Nova', shortName: 'Bossa', postTitle: 'Consulate Veranda',
    tagline: 'Nylon guitar, brushed percussion and a flute that never raises its voice.',
    defaultBpm: 80, bpmMin: 68, bpmMax: 94,
    defaultWorld: 'tropicalCoast', defaultTimeOfDay: 'golden', defaultWeather: 'clear',
    defaultMix: { vocals: 0.25, melody: 0.68, chords: 0.72, bass: 0.66, drumsLevel: 0.6, chiptune: 0, rain: 0.0, vinyl: 0.1, warmth: 0.62, energy: 0.5, journey: 0.5, drumPattern: 'auto' },
  },
  tropical: {
    id: 'tropical', name: 'Tropical House', shortName: 'Tropical', postTitle: 'Island Post',
    tagline: 'Marimba stabs, pan flute and a four-on-the-floor sea breeze.',
    defaultBpm: 106, bpmMin: 96, bpmMax: 118,
    defaultWorld: 'tropicalCoast', defaultTimeOfDay: 'golden', defaultWeather: 'clear',
    defaultMix: { vocals: 0.5, melody: 0.72, chords: 0.66, bass: 0.7, drumsLevel: 0.74, chiptune: 0, rain: 0.0, vinyl: 0.05, warmth: 0.74, energy: 0.65, journey: 0.6, drumPattern: 'auto' },
  },
  indie: {
    id: 'indie', name: 'Melodic House', shortName: 'Indie', postTitle: 'Sunset Terrace',
    tagline: 'Rolling analog bass, long breathing pads, slow builds toward the horizon.',
    defaultBpm: 120, bpmMin: 108, bpmMax: 128,
    defaultWorld: 'endlessRange', defaultTimeOfDay: 'twilight', defaultWeather: 'clear',
    defaultMix: { vocals: 0.55, melody: 0.62, chords: 0.72, bass: 0.74, drumsLevel: 0.76, chiptune: 0, rain: 0.0, vinyl: 0.08, warmth: 0.62, energy: 0.7, journey: 0.65, drumPattern: 'auto' },
  },
  stutter: {
    id: 'stutter', name: 'Stutter Electronic', shortName: 'Stutter', postTitle: 'Summit Cascade',
    tagline: 'Chopped vocal hooks, gated chords, tumbling toms and big-sky drops.',
    defaultBpm: 100, bpmMin: 86, bpmMax: 114,
    defaultWorld: 'cascadeValley', defaultTimeOfDay: 'golden', defaultWeather: 'starlight',
    defaultMix: { vocals: 0.8, melody: 0.66, chords: 0.7, bass: 0.72, drumsLevel: 0.78, chiptune: 0.0, rain: 0.0, vinyl: 0.1, warmth: 0.7, energy: 0.75, journey: 0.75, drumPattern: 'auto' },
  },
  synthwave: {
    id: 'synthwave', name: 'Synthwave', shortName: 'Synthwave', postTitle: 'Night Cable ’84',
    tagline: 'Gated snares, octave bass and a lead line driving toward a striped sun.',
    defaultBpm: 108, bpmMin: 94, bpmMax: 124,
    defaultWorld: 'neonCity', defaultTimeOfDay: 'midnight', defaultWeather: 'clear',
    defaultMix: { vocals: 0.3, melody: 0.76, chords: 0.7, bass: 0.74, drumsLevel: 0.78, chiptune: 0.15, rain: 0.0, vinyl: 0.15, warmth: 0.72, energy: 0.72, journey: 0.6, drumPattern: 'auto' },
  },
  liquid: {
    id: 'liquid', name: 'Liquid Drum & Bass', shortName: 'Liquid', postTitle: 'Diplomatic Courier',
    tagline: '170 BPM breakbeats under soft keys — fast hands, calm head.',
    defaultBpm: 170, bpmMin: 158, bpmMax: 178,
    defaultWorld: 'nightTrain', defaultTimeOfDay: 'twilight', defaultWeather: 'clear',
    defaultMix: { vocals: 0.5, melody: 0.66, chords: 0.72, bass: 0.72, drumsLevel: 0.74, chiptune: 0, rain: 0.0, vinyl: 0.08, warmth: 0.66, energy: 0.8, journey: 0.6, drumPattern: 'auto' },
  },
  garage: {
    id: 'garage', name: 'Future Garage', shortName: 'Garage', postTitle: 'Night Duty Officer',
    tagline: 'Shuffled two-step, deep sub and ghostly voices on a wet night street.',
    defaultBpm: 130, bpmMin: 120, bpmMax: 138,
    defaultWorld: 'studyWindow', defaultTimeOfDay: 'midnight', defaultWeather: 'rain',
    defaultMix: { vocals: 0.72, melody: 0.55, chords: 0.68, bass: 0.72, drumsLevel: 0.7, chiptune: 0, rain: 0.35, vinyl: 0.4, warmth: 0.5, energy: 0.6, journey: 0.6, drumPattern: 'auto' },
  },
  dub: {
    id: 'dub', name: 'Dub Techno', shortName: 'Dub', postTitle: 'The Back Channel',
    tagline: 'One chord, endless echoes. Hypnotic pulse for deep analysis.',
    defaultBpm: 118, bpmMin: 108, bpmMax: 126,
    defaultWorld: 'deepField', defaultTimeOfDay: 'midnight', defaultWeather: 'starlight',
    defaultMix: { vocals: 0.3, melody: 0.4, chords: 0.74, bass: 0.72, drumsLevel: 0.7, chiptune: 0, rain: 0.0, vinyl: 0.25, warmth: 0.5, energy: 0.55, journey: 0.4, drumPattern: 'auto' },
  },
  ambient: {
    id: 'ambient', name: 'Space Ambient', shortName: 'Ambient', postTitle: 'Orbital Attaché',
    tagline: 'Beatless harmonic clouds, glass bells and a very distant choir.',
    defaultBpm: 62, bpmMin: 50, bpmMax: 80,
    defaultWorld: 'orbitalHorizon', defaultTimeOfDay: 'midnight', defaultWeather: 'starlight',
    defaultMix: { vocals: 0.5, melody: 0.6, chords: 0.78, bass: 0.5, drumsLevel: 0.25, chiptune: 0, rain: 0.1, vinyl: 0.08, warmth: 0.58, energy: 0.4, journey: 0.6, drumPattern: 'auto' },
  },
  zen: {
    id: 'zen', name: 'Zen Garden', shortName: 'Zen', postTitle: 'The Tea Protocol',
    tagline: 'Koto, bamboo flute, a far-off drum. Composure, rendered in pentatonic.',
    defaultBpm: 60, bpmMin: 48, bpmMax: 76,
    defaultWorld: 'cascadeValley', defaultTimeOfDay: 'dawn', defaultWeather: 'mist',
    defaultMix: { vocals: 0.3, melody: 0.7, chords: 0.7, bass: 0.45, drumsLevel: 0.5, chiptune: 0, rain: 0.2, vinyl: 0.05, warmth: 0.56, energy: 0.4, journey: 0.55, drumPattern: 'auto' },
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
];

export const WORLDS: Record<WorldId, { name: string; subtitle: string; kind: WorldKind }> = {
  endlessRange: { name: 'Endless Range', subtitle: 'Infinite terrain flyover', kind: 'infinite' },
  cloudSea: { name: 'Above the Weather', subtitle: 'Cruising an endless cloud sea', kind: 'infinite' },
  nightTrain: { name: 'Night Train', subtitle: 'Countryside rolling past forever', kind: 'infinite' },
  deepField: { name: 'Deep Field', subtitle: 'Slow drift through nebulae', kind: 'infinite' },
  studyWindow: { name: 'Embassy Window', subtitle: 'Rainy capital skyline', kind: 'postcard' },
  tropicalCoast: { name: 'Tropical Coast', subtitle: 'Shimmering dusk ocean', kind: 'postcard' },
  cascadeValley: { name: 'Cascade Valley', subtitle: 'Misty alpine twilight', kind: 'postcard' },
  neonCity: { name: 'Neon Grid City', subtitle: 'Retro-future horizon', kind: 'postcard' },
  orbitalHorizon: { name: 'Orbital Horizon', subtitle: 'Planetary starlight', kind: 'postcard' },
};

export const WORLD_ORDER: WorldId[] = [
  'endlessRange',
  'cloudSea',
  'nightTrain',
  'deepField',
  'studyWindow',
  'tropicalCoast',
  'cascadeValley',
  'neonCity',
  'orbitalHorizon',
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
  genre: GenreId;
  bpm: number;
  vocals: number;      // 0..1 formant vocal chops & choir
  melody: number;      // 0..1 lead motif
  chords: number;      // 0..1 keys, pads, guitar
  bass: number;        // 0..1
  drumsLevel: number;  // 0..1
  drumPattern: DrumPatternId;
  chiptune: number;    // 0..1 retro pulse-wave blend
  rain: number;        // 0..1 procedural rain bed
  vinyl: number;       // 0..1 crackle, tape saturation & pitch drift
  warmth: number;      // 0..1 tone (0 = muffled, 1 = open)
  energy: number;      // 0..1 how dense and driving the arrangement gets
  journey: number;     // 0..1 how much it changes over time (0 = steady loop)
  world: WorldId;
  timeOfDay: TimeOfDayId;
  weather: WeatherId;
  crt: boolean;
  lowPower: boolean;
  skyDrift: boolean;   // "Living Sky": time of day drifts slowly through the full cycle
}

export const BPM_MIN = 48;
export const BPM_MAX = 180;

export function createDefaultConfig(genre: GenreId = 'lofi', seed = generateDiplomaticSeed()): DipLoFiConfig {
  const meta = GENRES[genre];
  const m = meta.defaultMix;
  return {
    seed,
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
    vinyl: m.vinyl,
    warmth: m.warmth,
    energy: m.energy,
    journey: m.journey,
    world: meta.defaultWorld,
    timeOfDay: meta.defaultTimeOfDay,
    weather: meta.defaultWeather,
    crt: genre === 'synthwave',
    lowPower: false,
    skyDrift: false,
  };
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
}

export const TASKINGS: Tasking[] = [
  { id: 'urgent', label: 'Urgent Cable', blurb: 'Due in an hour. Fast, steady, no surprises.', genre: 'liquid', patch: { energy: 0.85, journey: 0.35, vocals: 0.2 } },
  { id: 'analysis', label: 'Deep Analysis', blurb: 'One long thought, held.', genre: 'dub', patch: { energy: 0.5, journey: 0.3 } },
  { id: 'language', label: 'Language Study', blurb: 'No voices to compete with the vocabulary.', genre: 'piano', patch: { vocals: 0, energy: 0.35 } },
  { id: 'nightshift', label: 'Jet-Lagged Night Shift', blurb: 'Awake at 3 a.m. local, somewhere.', genre: 'lofi', patch: { rain: 0.5, energy: 0.45, world: 'studyWindow', timeOfDay: 'midnight', weather: 'rain' } },
  { id: 'talkers', label: 'Talking Points Sprint', blurb: 'Momentum, with a drop for every bullet.', genre: 'indie', patch: { energy: 0.8, journey: 0.8 } },
  { id: 'weekend', label: 'Sunny Weekend Reading', blurb: 'Feet up. Phone face-down.', genre: 'bossa', patch: { world: 'tropicalCoast', timeOfDay: 'golden', weather: 'clear' } },
  { id: 'longhaul', label: 'Long-Haul Flight', blurb: 'Fourteen hours, one window seat.', genre: 'ambient', patch: { world: 'cloudSea', timeOfDay: 'twilight', weather: 'clear', skyDrift: true, journey: 0.7 } },
  { id: 'decompress', label: 'Post-Briefing Decompression', blurb: 'The meeting is over. Breathe out.', genre: 'zen', patch: { energy: 0.3, world: 'cascadeValley', timeOfDay: 'dawn', weather: 'mist' } },
];

/* ---------------------------------------------------------------------------
 * Shareable URL hash:  #v=<base64url json>
 * Everything that comes out of the hash is untrusted and is validated field by
 * field against own-property allow-lists and numeric ranges.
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
  const compact = {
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

    return {
      ...base,
      bpm:
        typeof f.b === 'number' && Number.isFinite(f.b)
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
      vinyl: pct(f.n, base.vinyl),
      warmth: pct(f.w, base.warmth),
      energy: pct(f.e, base.energy),
      journey: pct(f.j, base.journey),
      world: own(WORLDS, f.sc) ? f.sc : base.world,
      timeOfDay: TIMES_OF_DAY.includes(f.t as TimeOfDayId) ? (f.t as TimeOfDayId) : base.timeOfDay,
      weather: WEATHERS.includes(f.wt as WeatherId) ? (f.wt as WeatherId) : base.weather,
      crt: f.crt === 1 || f.crt === true,
      skyDrift: f.sd === 1 || f.sd === true,
    };
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------------------
 * Preferences that should survive a browser restart (all optional: storage is
 * unavailable in some sandboxed iframes and private windows).
 * ------------------------------------------------------------------------- */

export interface Pouch {
  name: string;
  hash: string;
}

export interface Prefs {
  volume: number;
  lowPower: boolean;
  followStation: boolean;
  lastHash: string;
  focusMinutes: number;
  breakMinutes: number;
  sprintDate: string;
  sprintCount: number;
  pouches: Pouch[];
}

const PREFS_KEY = 'diplofi:v2';

const todayKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

export function loadPrefs(): Prefs {
  const defaults: Prefs = {
    volume: 0.8, lowPower: false, followStation: true, lastHash: '',
    focusMinutes: 25, breakMinutes: 5, sprintDate: todayKey(), sprintCount: 0, pouches: [],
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
      followStation: p.followStation !== false,
      lastHash: typeof p.lastHash === 'string' ? p.lastHash.slice(0, 2048) : '',
      focusMinutes: num(p.focusMinutes, 1, 180, 25),
      breakMinutes: num(p.breakMinutes, 1, 60, 5),
      sprintDate: todayKey(),
      sprintCount: sameDay ? num(p.sprintCount, 0, 999, 0) : 0,
      pouches: Array.isArray(p.pouches)
        ? p.pouches
            .filter((x): x is Pouch => !!x && typeof x.name === 'string' && typeof x.hash === 'string')
            .slice(0, 12)
            .map((x) => ({ name: x.name.slice(0, 32), hash: x.hash.slice(0, 2048) }))
        : [],
    };
  } catch {
    return defaults;
  }
}

function savePrefs(prefs: Prefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage blocked: preferences simply last for this tab */
  }
}

export interface TimerState {
  mode: 'focus' | 'break';
  focusMinutes: number;
  breakMinutes: number;
  remainingSeconds: number;
  running: boolean;
  /** Wall-clock time (ms) at which the running phase ends. Survives background-tab timer throttling and sleep. */
  endsAt: number | null;
  completedSprints: number;
}

export interface AppState {
  config: DipLoFiConfig;
  isPlaying: boolean;
  hasEntered: boolean;
  muted: boolean;
  volume: number;
  drawerOpen: boolean;
  drawerTab: DrawerTab;
  zenMode: boolean;
  shortcutsOpen: boolean;
  /** When true, switching station also switches to that station's backdrop. */
  followStation: boolean;
  timer: TimerState;
  currentChordLabel: string;
  sectionLabel: string;
  dispatchLine: string;
  pouches: Pouch[];
}

type Listener = (state: AppState, changedKeys: Set<string>) => void;

export class Store {
  private state: AppState;
  private listeners = new Set<Listener>();
  private prefs: Prefs;
  private saveTimer: number | null = null;

  constructor(initialConfig: DipLoFiConfig, prefs: Prefs) {
    this.prefs = prefs;
    this.state = {
      config: { ...initialConfig, lowPower: prefs.lowPower },
      isPlaying: false,
      hasEntered: false,
      muted: false,
      volume: prefs.volume,
      drawerOpen: false,
      drawerTab: 'sound',
      zenMode: false,
      shortcutsOpen: false,
      followStation: prefs.followStation,
      timer: {
        mode: 'focus',
        focusMinutes: prefs.focusMinutes,
        breakMinutes: prefs.breakMinutes,
        remainingSeconds: prefs.focusMinutes * 60,
        running: false,
        endsAt: null,
        completedSprints: prefs.sprintCount,
      },
      currentChordLabel: '—',
      sectionLabel: '',
      dispatchLine: pickDispatch({ genre: initialConfig.genre }),
      pouches: prefs.pouches,
    };
  }

  get(): AppState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(keys: string[]): void {
    const keySet = new Set(keys);
    for (const listener of this.listeners) listener(this.state, keySet);
  }

  /** Writes preferences a moment later so dragging a slider is not 60 storage writes a second. */
  private persist(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      const s = this.state;
      this.prefs = {
        volume: s.volume,
        lowPower: s.config.lowPower,
        followStation: s.followStation,
        lastHash: encodeConfigToHash(s.config),
        focusMinutes: s.timer.focusMinutes,
        breakMinutes: s.timer.breakMinutes,
        sprintDate: todayKey(),
        sprintCount: s.timer.completedSprints,
        pouches: s.pouches,
      };
      savePrefs(this.prefs);
    }, 400);
  }

  updateConfig(patch: Partial<DipLoFiConfig>, syncUrl = true): void {
    this.state = { ...this.state, config: { ...this.state.config, ...patch } };
    if (syncUrl) {
      const hash = encodeConfigToHash(this.state.config);
      if (hash && window.location.hash !== hash) {
        try {
          history.replaceState(null, '', hash);
        } catch {
          // Sandboxed iframes or file:// origins may restrict replaceState
        }
      }
    }
    this.persist();
    this.emit(['config', ...Object.keys(patch).map((k) => `config.${k}`)]);
  }

  /** Switch station. The backdrop follows only while the listener has not pinned one. */
  selectGenre(genre: GenreId, preserveSeed = false): void {
    const cur = this.state.config;
    const next = createDefaultConfig(genre, preserveSeed ? cur.seed : generateDiplomaticSeed());
    next.lowPower = cur.lowPower;
    next.skyDrift = cur.skyDrift;
    if (!this.state.followStation) {
      next.world = cur.world;
      next.timeOfDay = cur.timeOfDay;
      next.weather = cur.weather;
      next.crt = cur.crt;
    }
    this.state = { ...this.state, dispatchLine: pickDispatch({ genre }) };
    this.updateConfig(next, true);
    this.emit(['dispatchLine']);
  }

  applyTasking(tasking: Tasking): void {
    const cur = this.state.config;
    const next = { ...createDefaultConfig(tasking.genre), ...tasking.patch };
    next.lowPower = cur.lowPower;
    this.state = { ...this.state, dispatchLine: pickDispatch({ genre: tasking.genre }) };
    this.updateConfig(next, true);
    this.emit(['dispatchLine']);
  }

  randomizeAll(): void {
    const genre = GENRE_ORDER[Math.floor(Math.random() * GENRE_ORDER.length)];
    const meta = GENRES[genre];
    const m = meta.defaultMix;
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const near = (v: number, spread: number) => clamp(v + (Math.random() - 0.5) * spread);
    const cur = this.state.config;
    const follow = this.state.followStation;

    const weather = follow ? (Math.random() < 0.6 ? meta.defaultWeather : pick(WEATHERS)) : cur.weather;
    this.state = { ...this.state, dispatchLine: pickDispatch({ genre }) };
    this.updateConfig(
      {
        seed: generateDiplomaticSeed(),
        genre,
        bpm: Math.round(meta.bpmMin + Math.random() * (meta.bpmMax - meta.bpmMin)),
        vocals: m.vocals < 0.05 ? m.vocals : near(m.vocals, 0.35),
        melody: near(m.melody, 0.25),
        chords: near(m.chords, 0.15),
        bass: near(m.bass, 0.15),
        chiptune: Math.random() < 0.15 ? 0.45 + Math.random() * 0.45 : m.chiptune,
        drumsLevel: m.drumsLevel < 0.05 ? m.drumsLevel : near(m.drumsLevel, 0.2),
        drumPattern: 'auto',
        rain: weather === 'rain' ? 0.3 + Math.random() * 0.35 : near(m.rain, 0.15),
        vinyl: near(m.vinyl, 0.25),
        warmth: near(m.warmth, 0.25),
        energy: near(m.energy, 0.35),
        journey: near(m.journey, 0.35),
        world: follow ? (Math.random() < 0.5 ? meta.defaultWorld : pick(WORLD_ORDER)) : cur.world,
        timeOfDay: follow ? (Math.random() < 0.5 ? meta.defaultTimeOfDay : pick(TIMES_OF_DAY)) : cur.timeOfDay,
        weather,
        crt: follow ? (genre === 'synthwave' ? Math.random() < 0.75 : Math.random() < 0.1) : cur.crt,
      },
      true
    );
    this.emit(['dispatchLine']);
  }

  updateUI(patch: Partial<Omit<AppState, 'config' | 'timer'>>): void {
    this.state = { ...this.state, ...patch };
    if ('volume' in patch || 'followStation' in patch || 'pouches' in patch) this.persist();
    this.emit(Object.keys(patch));
  }

  updateTimer(patch: Partial<TimerState>): void {
    this.state = { ...this.state, timer: { ...this.state.timer, ...patch } };
    if ('completedSprints' in patch || 'focusMinutes' in patch || 'breakMinutes' in patch) this.persist();
    this.emit(['timer']);
  }

  savePouch(name: string): boolean {
    const clean = name.replace(/[<>]/g, '').trim().slice(0, 32);
    if (!clean) return false;
    const hash = encodeConfigToHash(this.state.config);
    const rest = this.state.pouches.filter((p) => p.name !== clean);
    this.updateUI({ pouches: [{ name: clean, hash }, ...rest].slice(0, 12) });
    return true;
  }

  deletePouch(name: string): void {
    this.updateUI({ pouches: this.state.pouches.filter((p) => p.name !== name) });
  }
}
