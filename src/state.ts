import { generateDiplomaticSeed } from './audio/prng';

export type GenreId =
  | 'lofi'
  | 'tropical'
  | 'indie'
  | 'stutter'
  | 'synthwave'
  | 'ambient';

export type DrumPatternId =
  | 'auto'
  | 'boombap'
  | 'fourOnFloor'
  | 'stutterBreak'
  | 'halftime'
  | 'none';

export type WorldId =
  | 'studyWindow'
  | 'tropicalCoast'
  | 'cascadeValley'
  | 'neonCity'
  | 'orbitalHorizon';

export type TimeOfDayId = 'dawn' | 'golden' | 'twilight' | 'midnight';

export type WeatherId = 'clear' | 'rain' | 'mist' | 'starlight';

export type DrawerTab = 'sound' | 'backdrop' | 'timer';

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
  defaultMix: {
    vocals: number;
    melody: number;
    chiptune: number;
    drumsLevel: number;
    rain: number;
    vinyl: number;
    warmth: number;
    drumPattern: DrumPatternId;
  };
}

export const GENRES: Record<GenreId, GenreMeta> = {
  lofi: {
    id: 'lofi',
    name: 'Lo-Fi Study',
    shortName: 'Lo-Fi',
    postTitle: 'The Chancellery Desk',
    tagline: 'Dusty Rhodes, swung boom-bap, warm tape hiss for cable drafting.',
    defaultBpm: 78,
    bpmMin: 66,
    bpmMax: 92,
    defaultWorld: 'studyWindow',
    defaultTimeOfDay: 'midnight',
    defaultWeather: 'rain',
    defaultMix: {
      vocals: 0.15,
      melody: 0.58,
      chiptune: 0.0,
      drumsLevel: 0.72,
      rain: 0.42,
      vinyl: 0.55,
      warmth: 0.38,
      drumPattern: 'auto',
    },
  },
  tropical: {
    id: 'tropical',
    name: 'Tropical House',
    shortName: 'Tropical',
    postTitle: 'Island Post',
    tagline: 'Sunlit marimba plucks, airy flutes, buoyant coastal pulse.',
    defaultBpm: 106,
    bpmMin: 96,
    bpmMax: 118,
    defaultWorld: 'tropicalCoast',
    defaultTimeOfDay: 'golden',
    defaultWeather: 'clear',
    defaultMix: {
      vocals: 0.35,
      melody: 0.75,
      chiptune: 0.0,
      drumsLevel: 0.78,
      rain: 0.0,
      vinyl: 0.08,
      warmth: 0.74,
      drumPattern: 'auto',
    },
  },
  indie: {
    id: 'indie',
    name: 'Chill Indie Electronic',
    shortName: 'Indie',
    postTitle: 'Sunset Terrace',
    tagline: 'RÜFÜS-inspired rolling analog bass, breathing pads, velvet twilight.',
    defaultBpm: 118,
    bpmMin: 106,
    bpmMax: 126,
    defaultWorld: 'cascadeValley',
    defaultTimeOfDay: 'twilight',
    defaultWeather: 'mist',
    defaultMix: {
      vocals: 0.48,
      melody: 0.65,
      chiptune: 0.0,
      drumsLevel: 0.82,
      rain: 0.08,
      vinyl: 0.12,
      warmth: 0.62,
      drumPattern: 'auto',
    },
  },
  stutter: {
    id: 'stutter',
    name: 'Stutter Electronic',
    shortName: 'Stutter',
    postTitle: 'Summit Cascade',
    tagline: 'ODESZA-style hypnotic vocal chops, gated swells, organic grooves.',
    defaultBpm: 98,
    bpmMin: 86,
    bpmMax: 114,
    defaultWorld: 'cascadeValley',
    defaultTimeOfDay: 'golden',
    defaultWeather: 'starlight',
    defaultMix: {
      vocals: 0.82,
      melody: 0.72,
      chiptune: 0.05,
      drumsLevel: 0.84,
      rain: 0.0,
      vinyl: 0.15,
      warmth: 0.68,
      drumPattern: 'auto',
    },
  },
  synthwave: {
    id: 'synthwave',
    name: 'Synthwave',
    shortName: 'Synthwave',
    postTitle: 'Night Cable ’84',
    tagline: 'Neon horizon grids, rolling octave bass, nostalgic retro-future arps.',
    defaultBpm: 110,
    bpmMin: 94,
    bpmMax: 124,
    defaultWorld: 'neonCity',
    defaultTimeOfDay: 'midnight',
    defaultWeather: 'clear',
    defaultMix: {
      vocals: 0.18,
      melody: 0.78,
      chiptune: 0.25,
      drumsLevel: 0.85,
      rain: 0.0,
      vinyl: 0.2,
      warmth: 0.72,
      drumPattern: 'auto',
    },
  },
  ambient: {
    id: 'ambient',
    name: 'Space Ambient',
    shortName: 'Ambient',
    postTitle: 'Orbital Attaché',
    tagline: 'Weightless harmonic clouds, crystalline bells, deep orbital calm.',
    defaultBpm: 68,
    bpmMin: 56,
    bpmMax: 84,
    defaultWorld: 'orbitalHorizon',
    defaultTimeOfDay: 'midnight',
    defaultWeather: 'starlight',
    defaultMix: {
      vocals: 0.45,
      melody: 0.55,
      chiptune: 0.0,
      drumsLevel: 0.18,
      rain: 0.12,
      vinyl: 0.1,
      warmth: 0.58,
      drumPattern: 'auto',
    },
  },
};

export const GENRE_ORDER: GenreId[] = [
  'lofi',
  'tropical',
  'indie',
  'stutter',
  'synthwave',
  'ambient',
];

export const WORLDS: Record<WorldId, { name: string; subtitle: string }> = {
  studyWindow: { name: 'Embassy Window', subtitle: 'Rainy capital skyline' },
  tropicalCoast: { name: 'Tropical Coast', subtitle: 'Shimmering dusk ocean' },
  cascadeValley: { name: 'Cascade Valley', subtitle: 'Misty alpine twilight' },
  neonCity: { name: 'Neon Grid City', subtitle: 'Retro-future horizon' },
  orbitalHorizon: { name: 'Orbital Horizon', subtitle: 'Planetary starlight' },
};

export const WORLD_ORDER: WorldId[] = [
  'studyWindow',
  'tropicalCoast',
  'cascadeValley',
  'neonCity',
  'orbitalHorizon',
];

export const DRUM_PATTERNS: Record<DrumPatternId, string> = {
  auto: 'Auto (Genre Default)',
  boombap: 'Lo-Fi Boom-Bap',
  fourOnFloor: 'Deep Four-on-the-Floor',
  stutterBreak: 'Syncopated Stutter Break',
  halftime: 'Half-Time Velvet Groove',
  none: 'Beatless / Pure Drift',
};

export const DIPLOMATIC_DISPATCHES = [
  'Full diplomatic immunity from YouTube ads & buffering.',
  'Cleared for unclassified focus and late-night cable drafting.',
  '0 KB/s streamed — embassy IT approves this message.',
  'Bilateral agreement between rhythm and deep concentration.',
  'No subscriptions. No cookies. Only vibes and well-voiced 9th chords.',
  'Transmitting locally from browser memory — zero satellite hop required.',
];

export interface DipLoFiConfig {
  seed: string;
  genre: GenreId;
  bpm: number;
  vocals: number;      // 0..1 hypnotic formant vocal chops & choir
  melody: number;      // 0..1 melodic motif presence
  chiptune: number;    // 0..1 retro video game / 8-bit-16-bit oscillator blend
  drumsLevel: number;  // 0..1 drum bus volume
  drumPattern: DrumPatternId;
  rain: number;        // 0..1 procedural rain & atmosphere
  vinyl: number;       // 0..1 vinyl crackle, tape warmth & subtle pitch drift
  warmth: number;      // 0..1 filter brightness (0 = muffled cozy, 1 = open bright)
  world: WorldId;
  timeOfDay: TimeOfDayId;
  weather: WeatherId;
  crt: boolean;
  lowPower: boolean;
}

export interface TimerState {
  mode: 'focus' | 'break';
  focusMinutes: number;
  breakMinutes: number;
  remainingSeconds: number;
  running: boolean;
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
  timer: TimerState;
  currentChordLabel: string;
  dispatchLine: string;
}

type Listener = (state: AppState, changedKeys: Set<string>) => void;

export function createDefaultConfig(genre: GenreId = 'lofi', seed = generateDiplomaticSeed()): DipLoFiConfig {
  const meta = GENRES[genre];
  return {
    seed,
    genre,
    bpm: meta.defaultBpm,
    vocals: meta.defaultMix.vocals,
    melody: meta.defaultMix.melody,
    chiptune: meta.defaultMix.chiptune,
    drumsLevel: meta.defaultMix.drumsLevel,
    drumPattern: meta.defaultMix.drumPattern,
    rain: meta.defaultMix.rain,
    vinyl: meta.defaultMix.vinyl,
    warmth: meta.defaultMix.warmth,
    world: meta.defaultWorld,
    timeOfDay: meta.defaultTimeOfDay,
    weather: meta.defaultWeather,
    crt: genre === 'synthwave',
    lowPower: false,
  };
}

/**
 * Compact URL-safe hash encoding so colleagues can share exact vibe setups.
 * Format: #v=<base64url json>
 */
export function encodeConfigToHash(cfg: DipLoFiConfig): string {
  const compact = {
    s: cfg.seed,
    g: cfg.genre,
    b: Math.round(cfg.bpm),
    v: Math.round(cfg.vocals * 100),
    m: Math.round(cfg.melody * 100),
    c: Math.round(cfg.chiptune * 100),
    d: Math.round(cfg.drumsLevel * 100),
    p: cfg.drumPattern,
    r: Math.round(cfg.rain * 100),
    n: Math.round(cfg.vinyl * 100),
    w: Math.round(cfg.warmth * 100),
    sc: cfg.world,
    t: cfg.timeOfDay,
    wt: cfg.weather,
    crt: cfg.crt ? 1 : 0,
  };
  try {
    const json = JSON.stringify(compact);
    const encoded = btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return `#v=${encoded}`;
  } catch {
    return '';
  }
}

export function decodeConfigFromHash(hash: string): DipLoFiConfig | null {
  if (!hash.startsWith('#v=')) return null;
  try {
    const raw = hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    const padded = raw + '='.repeat((4 - (raw.length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(padded)));
    const o = JSON.parse(json);
    const genre: GenreId = o.g in GENRES ? o.g : 'lofi';
    const base = createDefaultConfig(genre, typeof o.s === 'string' && o.s.trim() ? o.s.trim().toUpperCase().slice(0, 24) : generateDiplomaticSeed());
    const clamp01 = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : fallback;

    return {
      ...base,
      bpm: typeof o.b === 'number' ? Math.max(54, Math.min(138, Math.round(o.b))) : base.bpm,
      vocals: clamp01(o.v, base.vocals),
      melody: clamp01(o.m, base.melody),
      chiptune: clamp01(o.c, base.chiptune),
      drumsLevel: clamp01(o.d, base.drumsLevel),
      drumPattern: o.p in DRUM_PATTERNS ? o.p : base.drumPattern,
      rain: clamp01(o.r, base.rain),
      vinyl: clamp01(o.n, base.vinyl),
      warmth: clamp01(o.w, base.warmth),
      world: o.sc in WORLDS ? o.sc : base.world,
      timeOfDay: ['dawn', 'golden', 'twilight', 'midnight'].includes(o.t) ? o.t : base.timeOfDay,
      weather: ['clear', 'rain', 'mist', 'starlight'].includes(o.wt) ? o.wt : base.weather,
      crt: Boolean(o.crt),
    };
  } catch {
    return null;
  }
}

export class Store {
  private state: AppState;
  private listeners = new Set<Listener>();

  constructor(initialConfig: DipLoFiConfig) {
    this.state = {
      config: initialConfig,
      isPlaying: false,
      hasEntered: false,
      muted: false,
      volume: 0.82,
      drawerOpen: false,
      drawerTab: 'sound',
      zenMode: false,
      shortcutsOpen: false,
      timer: {
        mode: 'focus',
        focusMinutes: 25,
        breakMinutes: 5,
        remainingSeconds: 25 * 60,
        running: false,
        completedSprints: 0,
      },
      currentChordLabel: '—',
      dispatchLine: DIPLOMATIC_DISPATCHES[Math.floor(Math.random() * DIPLOMATIC_DISPATCHES.length)],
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
    for (const listener of this.listeners) {
      listener(this.state, keySet);
    }
  }

  updateConfig(patch: Partial<DipLoFiConfig>, syncUrl = true): void {
    this.state = {
      ...this.state,
      config: { ...this.state.config, ...patch },
    };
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
    this.emit(['config', ...Object.keys(patch).map((k) => `config.${k}`)]);
  }

  selectGenre(genre: GenreId, preserveSeed = false): void {
    const next = createDefaultConfig(genre, preserveSeed ? this.state.config.seed : generateDiplomaticSeed());
    next.lowPower = this.state.config.lowPower;
    this.updateConfig(next, true);
  }

  randomizeAll(): void {
    const genre = GENRE_ORDER[Math.floor(Math.random() * GENRE_ORDER.length)];
    const meta = GENRES[genre];
    const seed = generateDiplomaticSeed();
    const worlds = WORLD_ORDER;
    const times: TimeOfDayId[] = ['dawn', 'golden', 'twilight', 'midnight'];
    const weathers: WeatherId[] = ['clear', 'rain', 'mist', 'starlight'];

    // 70% keep genre's natural world, 30% surprise cross-genre visual pairing
    const world = Math.random() < 0.7 ? meta.defaultWorld : worlds[Math.floor(Math.random() * worlds.length)];
    const timeOfDay = Math.random() < 0.65 ? meta.defaultTimeOfDay : times[Math.floor(Math.random() * times.length)];
    const weather = Math.random() < 0.65 ? meta.defaultWeather : weathers[Math.floor(Math.random() * weathers.length)];
    const rainLevel = weather === 'rain' ? 0.35 + Math.random() * 0.4 : Math.max(0, meta.defaultMix.rain + (Math.random() - 0.5) * 0.25);

    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    this.state.dispatchLine = DIPLOMATIC_DISPATCHES[Math.floor(Math.random() * DIPLOMATIC_DISPATCHES.length)];

    this.updateConfig(
      {
        seed,
        genre,
        bpm: Math.round(meta.bpmMin + Math.random() * (meta.bpmMax - meta.bpmMin)),
        vocals: clamp(meta.defaultMix.vocals + (Math.random() - 0.45) * 0.35),
        melody: clamp(meta.defaultMix.melody + (Math.random() - 0.5) * 0.3),
        chiptune: Math.random() < 0.22 ? 0.45 + Math.random() * 0.5 : clamp(meta.defaultMix.chiptune + (Math.random() - 0.5) * 0.15),
        drumsLevel: clamp(meta.defaultMix.drumsLevel + (Math.random() - 0.5) * 0.2),
        drumPattern: 'auto',
        rain: clamp(rainLevel),
        vinyl: clamp(meta.defaultMix.vinyl + (Math.random() - 0.5) * 0.3),
        warmth: clamp(meta.defaultMix.warmth + (Math.random() - 0.5) * 0.25),
        world,
        timeOfDay,
        weather,
        crt: genre === 'synthwave' ? Math.random() < 0.75 : Math.random() < 0.18,
      },
      true
    );
  }

  updateUI(patch: Partial<Omit<AppState, 'config' | 'timer'>>): void {
    this.state = { ...this.state, ...patch };
    this.emit(Object.keys(patch));
  }

  updateTimer(patch: Partial<TimerState>): void {
    this.state = {
      ...this.state,
      timer: { ...this.state.timer, ...patch },
    };
    this.emit(['timer']);
  }
}
