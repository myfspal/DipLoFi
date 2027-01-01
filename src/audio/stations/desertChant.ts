import { levelled, sing, type Onset, type Phrase, type Singer, type Take, type Vowel } from '../singer';
import { pick, placeIn } from './v6kit';

/**
 * Desert Acoustic: warm baritone ensemble chants.
 *
 * Five singable, non-lexical modal archetypes (procession, vesper, stone, horizon, rising), each rendered with
 * six distinct singers (zero double() chorus flange, zero whisper noise, zero harsh d/k/g plosives) anchored
 * around Warm Baritone (D3). Four deterministic voicing profiles and per-syllable vowel shading mutate each
 * cable code so chants stay fresh across long sessions while remaining identical for the same seed.
 */

const LOW_SR = 24000;
/** The first syllable sits this far into a take: its breath comes before the beat. */
export const CHANT_LEAD = 0.14;
/** Bars a chant takes: a short one fits 5 bars (intro/outro/paired), a long one fills 8 bars (breakdown valley). */
export const SHORT_BARS = 5;
export const LONG_BARS = 8;
/** The bar, in seconds, that the chants were written against (86 BPM). */
const HOME_BAR = 2.79;

/** Scale markers: R and T stand for the active mode's second and third. */
const R = 1.3;
const T = 4;
type Step = number | ReadonlyArray<readonly [part: number, semis: number]>;
/** [beat, beats held, onset, vowel from, vowel to, effort, step, closes on a hum] */
type Sung = readonly [number, number, Onset, Vowel, Vowel, number, Step, boolean?];
type Line = readonly Sung[];
type Role = 'anchor' | 'core' | 'fifth' | 'halo';

interface SingerSpec {
  role: Role;
  up: number;
  growl: number;
  press: number;
  ring: number;
  gain: number;
  pan: number;
  size?: number;
  line: Line;
}

interface Score {
  beat: number;
  beats: number;
  p1Beats: number;
  p2Beats: number;
  vibrato: number;
  singers: SingerSpec[];
  drum: ReadonlyArray<readonly [number, number]>;
}

export interface VoicingProfile {
  name: string;
  anchor: number;
  core: number;
  fifth: number;
  halo: number;
  split: boolean;
}

export const VOICING_PROFILES: readonly VoicingProfile[] = [
  { name: 'Warm Baritone Core', anchor: 1.0, core: 1.0, fifth: 1.0, halo: 1.0, split: false },
  { name: 'Open Fifths & Halo', anchor: 0.78, core: 0.86, fifth: 1.22, halo: 1.24, split: false },
  { name: 'Responsive Split', anchor: 0.90, core: 0.98, fifth: 1.12, halo: 1.10, split: true },
  { name: 'Hollow Drone + Oct', anchor: 1.38, core: 0.72, fifth: 0.88, halo: 1.28, split: false },
];

const after = (line: Line, beats: number, k = 1): Sung[] =>
  line.map(([b, h, o, v, w, e, s, hum]) => [b + beats, h, o, v, w, e * k, s, hum] as const);

/** Seven slow beats: a walking modal circle (3 phrases when long, 2 when short). */
function procession(long: boolean, turn: number): Score {
  const p1: Line = [
    [0, 1.0, 'h', 'o', 'a', 0.90, 0],
    [1.05, 0.95, 'm', 'a', 'E', 0.80, R],
    [2.05, 0.9, 'w', 'a', 'a', 0.78, 0],
    [3.0, 1.4, 'h', 'a', 'a', 0.92, 0],
    [4.5, 2.2, 'n', 'E', 'o', 0.86, 0, true],
  ];
  const p2: Line = [
    [0, 1.9, 'h', 'a', 'a', 0.96, [[0, 0], [0.4, 5]]],
    [2.0, 0.95, 'm', 'E', 'a', 0.86, T],
    [3.0, 1.4, 'w', 'a', 'o', 0.92, R],
    [4.5, 2.2, 'h', 'o', 'a', 0.90, [[0, R], [0.45, 0]], true],
  ];
  const p2Alt: Line = [
    [0, 1.0, 'h', 'o', 'a', 0.92, 0],
    [1.05, 0.95, 'm', 'a', 'E', 0.84, R],
    [2.05, 0.9, 'w', 'a', 'a', 0.80, 0],
    [3.0, 1.4, 'n', 'a', 'u', 0.94, -2],
    [4.5, 2.2, 'm', 'o', 'o', 0.88, [[0, -2], [0.42, 0]], true],
  ];
  const p3: Line = [
    [0, 1.0, 'n', 'a', 'a', 0.92, R],
    [1.05, 0.95, 'm', 'u', 'a', 0.84, 0],
    [2.05, 0.9, 'w', 'o', 'o', 0.80, -2],
    [3.0, 3.6, 'h', 'a', 'u', 0.90, [[0, -5], [0.32, -5], [0.58, 0]], true],
  ];

  const m = turn ? p2Alt : p2;
  const full: Line = long ? [...p1, ...after(m, 7), ...after(p3, 14)] : [...(turn ? p2 : p1), ...after(p3, 7)];
  const liftAndHome: Line = long ? [...after(m, 7), ...after(p3, 14)] : after(p3, 7);
  const homeOnly: Line = after(p3, long ? 14 : 7);

  return {
    beat: 0.98,
    beats: long ? 21 : 14,
    p1Beats: 7,
    p2Beats: long ? 14 : 7,
    vibrato: 9,
    drum: long
      ? [[0, 0.85], [3, 0.56], [4.5, 0.66], [7, 0.94], [10, 0.62], [11.5, 0.72], [14, 0.90], [17, 0.66]]
      : [[0, 0.85], [3, 0.56], [4.5, 0.66], [7, 0.92], [10, 0.64]],
    singers: [
      { role: 'anchor', up: -12, growl: 0.42, press: 0.02, ring: 0.22, gain: 0.66, pan: -0.34, line: full },
      { role: 'core', up: 0, growl: 0.14, press: -0.18, ring: 0.18, gain: 1.0, pan: -0.46, line: full },
      { role: 'core', up: 0, growl: 0.10, press: -0.22, ring: 0.16, gain: 0.94, pan: 0.42, line: full },
      { role: 'core', up: 0, growl: 0.08, press: -0.24, ring: 0.15, gain: 0.84, pan: -0.06, line: liftAndHome },
      { role: 'fifth', up: 7, growl: 0.04, press: -0.24, ring: 0.16, gain: 0.62, pan: -0.62, line: liftAndHome },
      { role: 'halo', up: 12, growl: 0.02, press: -0.26, ring: 0.14, gain: 0.46, size: 1.11, pan: 0.56, line: homeOnly },
    ],
  };
}

/** Antiphonal call-and-response: two warm baritones ask, the full ensemble answers inside the canyon. */
function vesper(long: boolean, turn: number): Score {
  const c1: Line = [[0, 1.4, 'h', 'a', 'a', 0.88, 5], [1.5, 0.9, 'm', 'E', 'E', 0.82, T], [2.4, 1.2, 'w', 'a', 'o', 0.84, [[0, R], [0.55, 0]]]];
  const c2: Line = [[0, 1.4, 'h', 'a', 'a', 0.94, 7], [1.5, 0.9, 'm', 'E', 'a', 0.86, 5], [2.4, 1.2, 'w', 'a', 'o', 0.88, T]];
  const c3: Line = [[0, 1.4, 'n', 'a', 'a', 0.92, 5], [1.5, 0.9, 'm', 'E', 'E', 0.84, T], [2.4, 1.2, 'w', 'a', 'u', 0.84, [[0, R], [0.5, 0]]]];
  const a1: Line = [[3.8, 1.4, 'h', 'a', 'u', 0.90, 0], [5.3, 2.5, 'm', 'o', 'a', 0.88, [[0, R], [0.5, 0]], true]];
  const a2: Line = [[3.8, 1.4, 'h', 'a', 'u', 0.95, R], [5.3, 2.5, 'm', 'o', 'a', 0.92, [[0, -2], [0.45, 0]], true]];
  const a3: Line = [[3.8, 1.4, 'h', 'a', 'u', 0.96, 0], [5.3, 2.5, 'm', 'o', 'a', 0.92, [[0, R], [0.55, 0]], true]];

  const call: Line = long
    ? [...c1, ...after(turn ? c3 : c2, 8), ...after(turn ? c2 : c3, 16)]
    : [...(turn ? c2 : c1), ...after(c3, 8)];
  const answer: Line = long
    ? [...a1, ...after(turn ? a3 : a2, 8), ...after(a3, 16)]
    : [...(turn ? a2 : a1), ...after(a3, 8)];
  const coreFull: Line = [...call, ...answer].sort((x, y) => x[0] - y[0]);

  return {
    beat: 0.88,
    beats: long ? 24 : 15,
    p1Beats: 8,
    p2Beats: long ? 16 : 8,
    vibrato: 9,
    drum: long
      ? [[0, 0.42], [3.8, 0.88], [8, 0.45], [11.8, 0.94], [16, 0.48], [19.8, 0.96]]
      : [[0, 0.42], [3.8, 0.9], [8, 0.46], [11.8, 0.94]],
    singers: [
      { role: 'anchor', up: -12, growl: 0.42, press: 0.02, ring: 0.22, gain: 0.66, pan: -0.34, line: answer },
      { role: 'core', up: 0, growl: 0.14, press: -0.18, ring: 0.18, gain: 1.0, pan: -0.46, line: coreFull },
      { role: 'core', up: 0, growl: 0.10, press: -0.22, ring: 0.16, gain: 0.94, pan: 0.42, line: coreFull },
      { role: 'core', up: 0, growl: 0.08, press: -0.24, ring: 0.15, gain: 0.84, pan: -0.06, line: long ? after(a2, 8).concat(after(a3, 16)) : answer },
      { role: 'fifth', up: 7, growl: 0.04, press: -0.24, ring: 0.16, gain: 0.62, pan: -0.62, line: answer },
      { role: 'halo', up: 12, growl: 0.02, press: -0.26, ring: 0.14, gain: 0.46, size: 1.11, pan: 0.56, line: long ? after(a3, 16) : after(a3, 8) },
    ],
  };
}

/** Sustained overlapping stone vowels: staggered breathing so the chord never stops. */
function stone(long: boolean, turn: number): Score {
  const waveA: Line = long
    ? [
      [0, 6.8, '', turn ? 'o' : 'a', turn ? 'a' : 'o', 0.88, 0, true],
      [7, 6.8, 'm', 'o', 'E', 0.90, [[0, 0], [0.35, R], [0.7, 0]], true],
      [14, 6.8, 'w', 'u', 'a', 0.86, 0, true],
    ]
    : [
      [0, 6.4, '', turn ? 'u' : 'a', 'o', 0.88, 0, true],
      [6.6, 6.6, 'm', 'o', 'u', 0.86, [[0, 0], [0.35, R], [0.72, 0]], true],
    ];
  const waveB: Line = long
    ? [
      [3.6, 6.8, '', 'o', 'a', 0.84, 0, true],
      [10.6, 6.8, 'n', 'a', 'E', 0.88, [[0, R], [0.42, T], [0.78, 0]], true],
      [17.6, 3.6, 'm', 'o', 'u', 0.78, 0, true],
    ]
    : [
      [3.2, 6.4, 'n', 'o', 'a', 0.84, 0, true],
      [9.8, 3.6, 'm', 'a', 'u', 0.80, 0, true],
    ];
  const fifth: Line = long
    ? [
      [0.4, 6.4, 'h', 'a', 'o', 0.82, 0, true],
      [7.4, 6.6, 'm', 'o', 'a', 0.88, 0, true],
      [14.2, 6.8, 'n', 'u', 'o', 0.80, 0, true],
    ]
    : [[0.4, 6.0, 'h', 'a', 'o', 0.82, 0, true], [6.8, 6.4, 'n', 'u', 'o', 0.82, 0, true]];
  const halo: Line = long
    ? [[7.2, 6.8, 'h', 'u', 'o', 0.74, [[0, 0], [0.38, R], [0.76, 0]], true], [14.4, 6.4, 'm', 'o', 'a', 0.66, 0, true]]
    : [[6.8, 6.2, 'h', 'u', 'o', 0.72, [[0, 0], [0.38, R], [0.76, 0]], true]];

  return {
    beat: 1.0,
    beats: long ? 21.5 : 13.5,
    p1Beats: 7,
    p2Beats: long ? 14 : 7,
    vibrato: 6,
    drum: long ? [[0, 0.88], [7, 0.94], [14, 0.88]] : [[0, 0.88], [6.6, 0.9]],
    singers: [
      { role: 'anchor', up: -12, growl: 0.42, press: 0.02, ring: 0.22, gain: 0.66, pan: -0.34, line: waveA },
      { role: 'core', up: 0, growl: 0.14, press: -0.18, ring: 0.18, gain: 1.0, pan: -0.46, line: waveA },
      { role: 'core', up: 0, growl: 0.10, press: -0.22, ring: 0.16, gain: 0.94, pan: 0.42, line: waveB },
      { role: 'core', up: 0, growl: 0.08, press: -0.24, ring: 0.15, gain: 0.84, pan: -0.06, line: long ? waveA.slice(1) : waveB },
      { role: 'fifth', up: 7, growl: 0.04, press: -0.24, ring: 0.16, gain: 0.62, pan: -0.62, line: fifth },
      { role: 'halo', up: 12, growl: 0.02, press: -0.26, ring: 0.14, gain: 0.46, size: 1.11, pan: 0.56, line: halo },
    ],
  };
}

/** Dune Horizon: slow descending modal lament over a steady hummed anchor. */
function horizon(long: boolean, turn: number): Score {
  const p1: Line = [
    [0, 2.0, 'h', 'a', 'o', 0.92, 7],
    [2.1, 1.4, 'm', 'o', 'a', 0.88, 5],
    [3.6, 1.3, 'w', 'a', 'E', 0.84, T],
    [5.0, 2.2, 'n', 'a', 'o', 0.86, [[0, R], [0.55, 0]], true],
  ];
  const p2: Line = [
    [0, 2.0, 'h', 'o', 'a', 0.94, 5],
    [2.1, 1.4, 'm', 'a', 'E', 0.88, T],
    [3.6, 1.3, 'w', 'a', 'o', 0.84, R],
    [5.0, 2.2, 'n', 'o', 'u', 0.86, 0, true],
  ];
  const p3: Line = [
    [0, 1.9, 'm', 'a', 'o', 0.88, R],
    [2.0, 1.5, 'w', 'o', 'a', 0.84, 0],
    [3.6, 3.6, 'h', 'a', 'u', 0.86, [[0, -2], [0.45, 0]], true],
  ];
  const full: Line = long ? [...p1, ...after(p2, 7.5), ...after(p3, 15)] : [...(turn ? p2 : p1), ...after(p3, 7.2)];
  const lowLine: Line = long
    ? [[0, 7.0, 'm', 'a', 'o', 0.80, 0, true], [7.5, 7.0, 'n', 'o', 'u', 0.84, 0, true], [15, 7.0, 'm', 'u', 'a', 0.78, 0, true]]
    : [[0, 6.8, 'm', 'a', 'o', 0.80, 0, true], [7.2, 6.6, 'm', 'u', 'a', 0.78, 0, true]];

  return {
    beat: 0.95,
    beats: long ? 22.5 : 14,
    p1Beats: 7.5,
    p2Beats: long ? 15 : 7.2,
    vibrato: 9,
    drum: long ? [[0, 0.78], [7.5, 0.88], [15.0, 0.92], [19.0, 0.58]] : [[0, 0.8], [7.2, 0.9], [11.0, 0.55]],
    singers: [
      { role: 'anchor', up: -12, growl: 0.42, press: 0.02, ring: 0.22, gain: 0.66, pan: -0.34, line: lowLine },
      { role: 'core', up: 0, growl: 0.14, press: -0.18, ring: 0.18, gain: 1.0, pan: -0.46, line: full },
      { role: 'core', up: 0, growl: 0.10, press: -0.22, ring: 0.16, gain: 0.94, pan: 0.42, line: full },
      { role: 'core', up: 0, growl: 0.08, press: -0.24, ring: 0.15, gain: 0.84, pan: -0.06, line: long ? [...p1, ...after(p3, 15)] : after(p3, 7.2) },
      { role: 'fifth', up: 7, growl: 0.04, press: -0.24, ring: 0.16, gain: 0.62, pan: -0.62, line: long ? [...p1, ...after(p3, 15)] : full },
      { role: 'halo', up: 12, growl: 0.02, press: -0.26, ring: 0.14, gain: 0.46, size: 1.11, pan: 0.56, line: long ? [...after(p2, 7.5), ...after(p3, 15)] : after(p3, 7.2) },
    ],
  };
}

/** Voice by voice: low core opens, fifth and halo bloom across the final phrase. */
function rising(long: boolean, turn: number): Score {
  const p1: Line = [
    [0, 1.9, 'n', 'a', 'a', 0.84, 0],
    [2, 0.95, 'w', 'E', 'a', 0.78, R],
    [3, 0.95, 'm', 'a', 'a', 0.82, 0],
    [4, 3.6, 'w', 'a', 'o', 0.88, [[0, -2], [0.35, 0]], true],
  ];
  const p2: Line = [
    [0, 2.8, 'h', 'a', 'a', 0.94, 0],
    [3, 0.95, 'm', 'a', 'E', 0.86, R],
    [4, 3.6, 'n', 'o', 'a', 0.94, [[0, T], [0.32, R], [0.62, 0]], true],
  ];
  const p3: Line = [
    [0, 2.7, 'h', 'a', 'a', 0.98, [[0, 0], [0.35, 5]]],
    [3, 0.95, 'm', 'a', 'E', 0.90, 7],
    [4, 3.7, 'n', 'o', 'a', 0.96, [[0, 5], [0.3, T], [0.58, R], [0.8, 0]], true],
  ];
  const p3Top: Line = [
    [0, 2.7, 'h', 'a', 'a', 0.96, 5],
    [3, 0.95, 'm', 'a', 'E', 0.88, 7],
    [4, 3.7, 'n', 'o', 'a', 0.94, [[0, 5], [0.3, T], [0.55, R], [0.78, 0]], true],
  ];

  const full: Line = long ? [...p1, ...after(turn ? p3 : p2, 8), ...after(p3, 16)] : [...(turn ? p2 : p1), ...after(p3, 8)];
  const p23: Line = long ? [...after(p2, 8), ...after(p3, 16)] : after(p3, 8);
  const top: Line = after(p3Top, long ? 16 : 8);

  return {
    beat: 0.92,
    beats: long ? 24 : 16,
    p1Beats: 8,
    p2Beats: long ? 16 : 8,
    vibrato: 11,
    drum: long ? [[0, 0.58], [4, 0.40], [8, 0.80], [12, 0.58], [16, 0.96], [20, 0.70]] : [[0, 0.6], [4, 0.42], [8, 0.9], [12, 0.64]],
    singers: [
      { role: 'anchor', up: -12, growl: 0.42, press: 0.02, ring: 0.22, gain: 0.66, pan: -0.34, line: full },
      { role: 'core', up: 0, growl: 0.14, press: -0.18, ring: 0.18, gain: 1.0, pan: -0.46, line: full },
      { role: 'core', up: 0, growl: 0.10, press: -0.22, ring: 0.16, gain: 0.94, pan: 0.42, line: full },
      { role: 'core', up: 0, growl: 0.08, press: -0.24, ring: 0.15, gain: 0.84, pan: -0.06, line: p23 },
      { role: 'fifth', up: 7, growl: 0.04, press: -0.24, ring: 0.16, gain: 0.62, pan: -0.62, line: p23 },
      { role: 'halo', up: 12, growl: 0.02, press: -0.26, ring: 0.14, gain: 0.46, size: 1.11, pan: 0.56, line: top },
    ],
  };
}

export const CHANTS = [
  { id: 'procession', score: procession },
  { id: 'vesper', score: vesper },
  { id: 'stone', score: stone },
  { id: 'horizon', score: horizon },
  { id: 'rising', score: rising },
] as const;

/**
 * Which chant is number `nth` of a cable code: all five are heard before one comes back, and never the same twice
 * running. `turn` picks between two ways of singing it.
 */
export function chantChoice(seed: string, nth: number): { which: number; turn: number } {
  const n = CHANTS.length;
  const round = Math.floor(nth / n);
  const bag = (k: number): number[] => CHANTS.map((_, i) => i).sort((a, b) => pick(seed, k, a, 215) - pick(seed, k, b, 215));
  let now = bag(0);
  for (let k = 1; k <= round; k++) {
    const last = now[n - 1];
    now = bag(k);
    if (now[0] === last) now.push(now.shift()!);
  }
  return { which: now[nth % n], turn: pick(seed, nth, 213) < 0.5 ? 0 : 1 };
}

function seedHash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h & 0xffff;
}

interface Hit { at: number; level: number }
export interface ChantTake extends Take {
  bars: number;
  drum: readonly Hit[];
  /** Seconds of singing in the take. */
  seconds: number;
}

/**
 * Chant number `nth` of a cable code, in the song's key.
 * Warm Baritone register (Bb2..A3 around D3), 6 distinct singers, 4 deterministic voicing profiles, vowel shading.
 */
export function chantTake(
  seed: string,
  nth: number,
  long: boolean,
  keyPc: number,
  scale: readonly number[],
  barSec: number,
): ChantTake {
  const { which, turn } = chantChoice(seed, nth);
  const score = CHANTS[which].score(long, turn);
  const bars = long ? LONG_BARS : SHORT_BARS;
  const root = placeIn(keyPc, 46); // Warm Baritone (Bb2..A3, centered around D3)
  const second = scale.includes(1) ? 1.3 : 2;
  const third = scale.includes(4) ? 4 : 3;

  // Scale gently with song tempo, and clamp so the entire take ALWAYS fits inside its allotted bars.
  const maxSeconds = bars * barSec - 0.02;
  const desiredBeat = score.beat * Math.min(1.12, barSec / HOME_BAR);
  const maxBeat = (maxSeconds - CHANT_LEAD - 0.35) / Math.max(1, score.beats);
  const beat = Math.min(desiredBeat, maxBeat);
  const seconds = CHANT_LEAD + score.beats * beat + 0.35;

  const vIdx = Math.floor(pick(seed, nth, 217) * VOICING_PROFILES.length);
  const vp = VOICING_PROFILES[vIdx];
  const sTag = seedHash(seed);

  const shadeVowel = (v: Vowel, sIdx: number): Vowel => {
    const r = pick(seed, nth, sIdx, 219);
    if (r < 0.62) return v;
    if (v === 'a') return 'A';
    if (v === 'A') return 'a';
    if (v === 'o') return 'u';
    if (v === 'u') return 'o';
    return v;
  };

  const semis = (s: number): number => (s === R ? second : s === T ? third : s);
  const hits = (list: ReadonlyArray<readonly [number, number]>): Hit[] =>
    list.map(([b, level]) => ({ at: CHANT_LEAD + b * beat, level }));

  return {
    key: `chant:${CHANTS[which].id}:${turn}:${long ? 'l' : 's'}:${root}:${second}:${third}:v${vIdx}:s${sTag}:${beat.toFixed(3)}`,
    bars,
    seconds,
    drum: hits(score.drum),
    *render(ctx) {
      const N = Math.floor(seconds * LOW_SR);
      const left = new Float32Array(N);
      const right = new Float32Array(N);

      for (let idx = 0; idx < score.singers.length; idx++) {
        const sp = score.singers[idx];
        let activeLine = sp.line;
        if (vp.split) {
          if (sp.role === 'core') activeLine = sp.line.filter(([b]) => b < score.p1Beats || b >= score.p2Beats);
          if (sp.role === 'fifth' || sp.role === 'halo') activeLine = sp.line.filter(([b]) => b >= score.p1Beats);
          if (!activeLine.length) activeLine = sp.line;
        }
        const roleGain = sp.gain * vp[sp.role];
        const base = root + sp.up;
        const p: Phrase = {
          seconds,
          syllables: [],
          pitch: [],
          effort: [[0, 0.24]],
          vibrato: [[0, score.vibrato]],
        };
        activeLine.forEach(([b, held, on, from, to, e, step, hum], sIdx) => {
          const at = CHANT_LEAD + b * beat;
          const d = held * beat;
          p.syllables.push({
            at,
            dur: d,
            on,
            from: shadeVowel(from, sIdx),
            to: shadeVowel(to, sIdx + 1),
            end: hum ? 'n' : undefined,
          });
          const steps = typeof step === 'number' ? ([[0, step]] as const) : step;
          for (const [f, s] of steps) {
            p.pitch.push([at - 0.03 + f * d, base + semis(s), f ? 220 : 80]);
          }
          p.effort.push(
            [at - 0.02, e],
            [at + Math.min(0.32, d * 0.5), e * 0.95],
            [at + d - Math.min(0.14, d * 0.4), e * 0.78],
            [at + d - 0.04, e * 0.42],
          );
        });
        p.pitch.unshift([0, p.pitch[0][1], 10]);

        const r = (n: number): number => pick(`chantv:${which}`, sTag, idx, n);
        const singer: Singer = {
          seed: 310 + idx * 47 + which * 41 + (sTag % 197) + vIdx * 131,
          size: (sp.size ?? 1) * (0.92 + 0.18 * r(1)),
          vibratoHz: 4.5 + 1.1 * r(2),
          jitter: 0.0026 + 0.0022 * r(3),
          growl: sp.growl,
          press: sp.press,
          ring: sp.ring,
          late: 0.052 * r(4),
          cents: 24 * (r(5) - 0.5),
        };
        const mono = yield* levelled(yield* sing(p, singer, LOW_SR), LOW_SR, 0.045, 1.35);
        yield;

        // Constant-power pan with subtle interaural time offset (0.65 ms max) and chunked yielding.
        const a = ((sp.pan + 1) * Math.PI) / 4;
        const gl = Math.cos(a) * roleGain;
        const gr = Math.sin(a) * roleGain;
        const lag = Math.round(Math.abs(sp.pan) * 0.00065 * LOW_SR);
        const [near, far, gn, gf] = sp.pan > 0 ? [right, left, gr, gl] : [left, right, gl, gr];
        for (let j = 0; j < N; j++) {
          near[j] += mono[j] * gn;
          if (j >= lag) far[j] += mono[j - lag] * gf;
          if ((j & 16383) === 0 && j) yield;
        }
        yield;
      }

      yield* finish(left, right);
      const b = ctx.createBuffer(2, N, LOW_SR);
      b.copyToChannel(left, 0);
      b.copyToChannel(right, 1);
      return b;
    },
  };
}

/** Warm Finish Filter: 105 Hz high-pass, gentle 2.35 kHz (-32%) shelf, RMS normalization, soft limiter, 60 ms end fade. */
function* finish(left: Float32Array, right: Float32Array): Generator<void, void, void> {
  const hpA = 1 - Math.exp((-2 * Math.PI * 105) / LOW_SR);
  const shA = 1 - Math.exp((-2 * Math.PI * 2350) / LOW_SR);
  const blockSize = Math.floor(0.1 * LOW_SR);
  const loud: number[] = [];

  for (const x of [left, right]) {
    let hpLp = 0;
    let shLp = 0;
    let block = 0;
    for (let i = 0; i < x.length; i++) {
      const v0 = x[i];
      hpLp += hpA * (v0 - hpLp);
      const hp = v0 - hpLp;
      shLp += shA * (hp - shLp);
      const y = hp - 0.32 * (hp - shLp);
      x[i] = y;
      block += y * y;
      if ((i + 1) % blockSize === 0) {
        loud.push(block / blockSize);
        block = 0;
      }
      if ((i & 16383) === 0 && i) yield;
    }
  }

  const top = Math.max(...loud, 1e-12);
  let sum = 0;
  let n = 0;
  for (const e of loud) {
    if (e > top * 0.02) {
      sum += e;
      n++;
    }
  }
  const g = LOUDNESS / Math.sqrt(sum / Math.max(1, n));
  const fade = Math.floor(0.06 * LOW_SR);
  for (const x of [left, right]) {
    for (let i = 0; i < x.length; i++) {
      const v = x[i] * g;
      const abs = Math.abs(v);
      const lim = abs > 0.55 ? Math.sign(v) * (0.55 + 0.32 * Math.tanh((abs - 0.55) / 0.32)) : v;
      x[i] = lim * Math.min(1, i / 480) * Math.min(1, (x.length - 1 - i) / fade);
      if ((i & 16383) === 0 && i) yield;
    }
  }
}

const LOUDNESS = 0.098;
