import type { GenreId } from '../state';
import type { FormId, MelodyProfile } from './arrangement';
import type { BusRouting } from './effects';
import type { BassStyle, HatType, KickKit, PadType, PercType, SnareKit, Vowel } from './instruments';
import { CHIP_GRID, CHIP_VOICES } from './stations/chiptune'; // chiptune

/**
 * Station definitions. Each station is data: its own drum grid and kit, bass
 * figure, chord layers, lead palette, vocal behaviour, swing, routing and song
 * form. Keeping this declarative is what makes the stations *different* —
 * v1 pushed all six through the same pad + root-note bass + 4-bar loop, so
 * the only audible differences were tempo and kick pattern.
 */

export type Tone =
  | 'rhodes' | 'piano' | 'nylon' | 'koto' | 'harp'
  | 'marimba' | 'vibes' | 'kalimba' | 'bell' | 'steelpan' | 'glass'
  | 'pluck' | 'soft' | 'saw' | 'sine' | 'whistle' | 'flute' | 'shaku' | 'spaceBrass' | 'rpgPulse'
  | 'chipPulse12' | 'chipPulse25' | 'chipPulse50'; // chiptune

/** A 16-step lane, or two alternating bars. X=accent x=normal o=soft -=ghost r=roll .=rest */
export type Lane = string | [string, string];
export type LaneKey = 'k' | 's' | 'c' | 'h' | 'o' | 'p' | 'q';
export type Tier = Partial<Record<LaneKey, Lane>>;
/** Four density tiers: 1 = barely there … 4 = everything. */
export type DrumGrid = [Tier, Tier, Tier, Tier];

export type GridId =
  | 'boombap' | 'fourOnFloor' | 'tropical' | 'stutterBreak' | 'halftime' | 'synth'
  | 'twoStep' | 'breakbeat' | 'bossa' | 'dub' | 'zen' | 'pulse' | 'rpg' | 'none'
  | 'chipQuest'; // chiptune

export const DRUM_GRIDS: Record<GridId, DrumGrid> = {
  boombap: [
    { h: 'o...o...o...o...', p: '....o.......o...' },
    { k: 'X......x..x.....', s: '....X.......X...', h: 'x.o.x.o.x.o.x.o.' },
    { k: ['X......x..x.....', 'X.....x...x..x..'], s: '....X.......X...', h: 'x.o-x.o.x-o.x.o-' },
    { k: ['X......x..x.....', 'X..x...x..x..x..'], s: ['....X..-....X...', '....X.......X.-.'], h: 'x-o-x.o-x-o.x-o-', o: '..............o.' },
  ],
  fourOnFloor: [
    { h: '..x...x...x...x.' },
    { k: 'X...X...X...X...', h: '..x...x...x...x.' },
    { k: 'X...X...X...X...', c: '....X.......X...', o: '..x...x...x...x.', h: 'o-.-o-.-o-.-o-.-' },
    { k: 'X...X...X...X...', c: '....X.......X...', o: '..x...x...x...x.', h: 'o-.-o-.-o-.-o-.-', p: '-o-o-o-o-o-o-o-o', q: ['...........x....', '......x......x..'] },
  ],
  tropical: [
    { p: 'o-o-o-o-o-o-o-o-' },
    { k: 'X...X...X...X...', c: '....x.......x...', p: 'o-o-o-o-o-o-o-o-' },
    { k: 'X...X...X...X...', c: '....X.......X...', p: 'x-o-x-o-x-o-x-o-', q: ['...x..x......x.x', '...x..x...x..x..'], o: '..o...o...o...o.' },
    { k: 'X...X..xX...X...', c: '....X.......X...', p: 'x-o-x-o-x-o-x-o-', q: ['.x.x..x..x...x.x', '...x.xx...x..x.x'], o: '..o...o...o...o.', h: '......-.......-.' },
  ],
  stutterBreak: [
    { h: 'x...x...x...x...', p: '....o.......o...' },
    { k: 'X.....x...x.....', c: '....X.......X...', h: 'x.x.x.x.x.x.x.x.' },
    { k: ['X.....x...x..x..', 'X..x..x...x.....'], c: '....X.......X...', h: 'x.xrx.x.x.xrx.xr', p: '..x......x......', q: ['................', '.............xx.'] },
    { k: ['X.....x...x..x..', 'X..x..x...x...x.'], c: '....X.......X...', s: '....x.......x..-', h: 'xrxrx.xrxrx.xrrr', p: '..x..x...x...x..', q: ['..........x.....', '............xxx.'], o: '......o.......o.' },
  ],
  halftime: [
    { h: 'o...o...o...o...' },
    { k: 'X.........x.....', s: '........X.......', h: 'x.o.x.o.x.o.x.o.' },
    { k: ['X.........x.....', 'X......x..x.....'], s: '........X.......', h: 'x.o-x.o.x-o.x.o.', o: '..............o.' },
    { k: ['X..x......x.....', 'X......x..x..x..'], s: '........X.....-.', h: 'x-o-x-orx-o-x-o-', o: '......o.......o.', p: '....o.......o...' },
  ],
  synth: [
    { h: 'x.x.x.x.x.x.x.x.' },
    { k: 'X...X...X...X...', s: '....X.......X...', h: 'x.o.x.o.x.o.x.o.' },
    { k: 'X...X...X...X...', s: '....X.......X...', h: 'xoxoxoxoxoxoxoxo', o: '..............o.' },
    { k: 'X...X...X..xX...', s: '....X.......X...', c: '....x.......x...', h: 'xoxoxoxoxoxoxoxo', o: '......o.......o.', q: ['................', '..........x.x.x.'] },
  ],
  twoStep: [
    { h: '..x...x...x...x.', p: '...o.....o......' },
    { k: 'X.........x.....', c: '....X.......X...', h: '..x...x...x...x.' },
    { k: ['X.........x.....', 'X......x..x.....'], c: '....X.......X...', h: '-.x--.x.-.x--.x.', p: ['...x.....x......', '...x.........x..'] },
    { k: ['X.....x...x.....', 'X......x..x..x..'], c: '....X.......X...', s: '.......-.......-', h: 'x-x--.x-x-x--.x-', p: ['...x.....x...x..', '.x.x.........x..'], o: '..............o.' },
  ],
  breakbeat: [
    { h: 'x.x.x.x.x.x.x.x.' },
    { k: 'X.........X.....', s: '....X.......X...', h: 'x.x.x.x.x.x.x.x.' },
    { k: ['X.........X.....', 'X.........X..x..'], s: ['....X..-....X...', '....X..-.-..X...'], h: 'x.x.x.x.x.x.x.x.', o: 'x...x...x...x...' },
    { k: ['X.....x...X.....', 'X.........X..x..'], s: ['....X..-.-..X..-', '....X.-..-..X.-.'], h: 'xoxoxoxoxoxoxoxo', o: 'x...x...x...x...', p: '-.-.-.-.-.-.-.-.' },
  ],
  bossa: [
    { h: 'o-x-o-x-o-x-o-x-' },
    { h: 'o-x-o-x-o-x-o-x-', p: ['x..x..x...x..x..', '..x..x..x..x..x.'] },
    { k: 'x.....o.x.....o.', h: 'o-x-o-x-o-x-o-x-', p: ['x..x..x...x..x..', '..x..x..x..x..x.'] },
    { k: 'x.....o.x.....o.', h: 'o-x-o-x-o-x-o-x-', p: ['x..x..x...x..x..', '..x..x..x..x..x.'], s: '....o.......o...' },
  ],
  dub: [
    { h: '..x...x...x...x.' },
    { k: 'X...X...X...X...', h: '..x...x...x...x.' },
    { k: 'X...X...X...X...', h: '-.x--.x.-.x--.x.', p: ['......x.........', '.............x..'], c: '....o.......o...' },
    { k: 'X...X...X...X...', h: '-.x--.x--.x--.x-', p: ['......x......x..', '...x.........x..'], c: '....o.......o...', o: '..o...o...o...o.' },
  ],
  zen: [
    {},
    { p: ['X...............', '................'], q: ['................', '......o.........'] },
    { p: ['X.........o.....', '................'], q: ['......o.........', '..o.......o.....'] },
    { p: ['X.........o.....', 'x...............'], q: ['......o.....o...', '..o.......o.....'], h: '....-.......-...' },
  ],
  pulse: [
    {},
    {},
    { k: ['o...............', '................'] },
    { k: 'o.........-.....', h: '....-.......-...' },
  ],
  rpg: [
    { h: 'o...o...o...o...' },
    { k: 'X.......x.......', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
    { k: ['X.....x.x.......', 'X.......x..x....'], s: '....X.......X...', h: 'x.o.x.o.x.o.x.o.', p: '..............o.' },
    { k: ['X.....x.x...x...', 'X..x....x..x....'], s: ['....X.......X..-', '....X..-....X...'], h: 'x-o.x-o.x-o.x-o.', p: '..o.......o...o.', q: ['................', '............x.x.'] },
  ],
  none: [{}, {}, {}, {}],
  chipQuest: CHIP_GRID, // chiptune
};

export interface DrumKitSpec {
  kick: KickKit;
  snare: SnareKit;
  hat: HatType;
  open: HatType;
  p: PercType | HatType;
  q: PercType | HatType;
  clapTail: number;
}

export interface ChordLayer {
  mode: 'roll' | 'pad' | 'gated' | 'stabs' | 'arp' | 'comp' | 'broken' | 'dubstab' | 'pulseArp' | 'rpgArp'
    | 'chip'; // chiptune
  /** Chord-intensity window in which this layer plays. */
  min: number;
  max?: number;
  tones?: Tone[];
  pad?: PadType;
  attack?: number;
  bright?: number;
  pattern?: Lane;
  gain?: number;
  octave?: number;
  dur?: number;
  order?: 'up' | 'updown';
  /** mode 'chip': a broken-chord arpeggio, or the whole chord cycled every frame on one channel. */ // chiptune
  chip?: 'arp' | 'frame'; // chiptune
}

export interface StyleSpec {
  grid: GridId;
  kit: DrumKitSpec;
  swing: number;
  humanize: number;
  lateSnare: number;
  form: FormId;
  fill: 'snare' | 'toms' | 'none';
  riser: boolean;
  duck: number;
  delayFeel: 'dotted' | 'quarter' | 'triplet';
  routing: BusRouting;
  bass: { tones: BassStyle[]; lo: Lane; hi: Lane; legato: number; glide?: boolean; sustain?: boolean };
  chords: ChordLayer[];
  lead: {
    tones: Tone[];
    profile: MelodyProfile;
    gain?: number;
    peakOctave?: boolean;
    /**
     * Per-instrument level correction in dB. A chapter may pick any of `tones`, and the melody
     * must not jump in level when it does. Measured with `scripts/audio-audit.cjs --leads`
     * (two seeds): blown and bowed leads land on the same level, struck and plucked ones about
     * 2.5 dB under that, because a decaying note sounds louder than its average level says.
     */
    trim?: Partial<Record<Tone, number>>;
  };
  vocal: {
    profile: MelodyProfile;
    stutter: number;
    /** Chord-intensity above which a sustained choir joins (2 = never). */
    oohs: number;
    vowels: Array<[Vowel, Vowel]>;
    chopGain?: number;
    choirGain?: number;
  };
  extra?: 'shimmer' | 'chimes';
  drone?: boolean;
  /** Station-built voices that stand in for the shared ones (src/audio/stations/). Opt-in. */ // chiptune
  voices?: StationVoices; // chiptune
}

/** Hooks a station can supply to replace shared voices; anything left out falls back to the shared one. */ // chiptune
export interface StationVoices { // chiptune
  /** kind: a drum lane key, 'fill' (tom fill, with its step) or 'crash'. */
  drum?: (ctx: BaseAudioContext, out: AudioNode, kind: string, time: number, level: number, pan?: number, step?: number) => void;
  bass?: (ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, chip: number) => void;
  /** Chord layers with mode 'chip'. `pos` is the running arpeggio position. */
  chord?: (
    ctx: BaseAudioContext, out: AudioNode, layer: ChordLayer, voicing: number[], time: number, six: number,
    vel: number, pos: number, bright: number, chip: number
  ) => void;
  /** Replaces vocal chops (the choir is switched off with vocal.oohs = 2). */
  vocal?: (ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, chip: number) => void;
  /** Replaces the 'extra' layer; called every 16th with the melody intensity and a seeded coin. */
  sparkle?: (
    ctx: BaseAudioContext, out: AudioNode, voicing: number[], time: number, I: number, chance: (p: number) => boolean, chip: number
  ) => void;
} // chiptune

const route = (
  drums: [number, number, number], bass: [number, number, number], chords: [number, number, number],
  melody: [number, number, number], vocals: [number, number, number]
): BusRouting => {
  const r = ([reverb, delay, duck]: [number, number, number]) => ({ reverb, delay, duck });
  return { drums: r(drums), bass: r(bass), chords: r(chords), melody: r(melody), vocals: r(vocals), fx: r([0.35, 0.15, 0]) };
};

export const STYLES: Record<GenreId, StyleSpec> = {
  lofi: {
    grid: 'boombap',
    kit: { kick: 'dusty', snare: 'dusty', hat: 'dusty', open: 'open', p: 'rim', q: 'wood', clapTail: 0.1 },
    swing: 0.11, humanize: 0.012, lateSnare: 0.016, form: 'song', fill: 'none', riser: false, duck: 0.35, delayFeel: 'dotted',
    routing: route([0.05, 0, 0], [0, 0, 0.5], [0.22, 0.04, 0.5], [0.3, 0.22, 0.15], [0.5, 0.3, 0.2]),
    bass: { tones: ['upright', 'sub'], lo: 'R.........r.....', hi: ['R......r..f.....', 'R.........r...a.'], legato: 0.9 },
    chords: [
      { mode: 'roll', min: 0, tones: ['rhodes', 'piano', 'nylon'], pattern: ['X.........o.....', 'X......o........'] },
      { mode: 'pad', min: 0.72, pad: 'glass', attack: 0.8, gain: 0.3 },
    ],
    lead: {
      tones: ['vibes', 'whistle', 'piano', 'soft'],
      profile: { lo: 67, hi: 84, slots: [0, 2, 3, 6, 7, 8, 10, 11, 14], weights: [3, 1, 2, 3, 1, 2, 3, 1, 2], count: [3, 5], durs: [2, 3, 4], leap: 0.15 },
    },
    vocal: {
      profile: { lo: 58, hi: 72, slots: [0, 6, 8, 12], count: [1, 2], durs: [4, 6], chordOnly: true },
      stutter: 0.1, oohs: 0.6, vowels: [['oo', 'oh'], ['oh', 'oo'], ['oo', 'oo']], chopGain: 0.8,
    },
  },

  tropical: {
    grid: 'tropical',
    kit: { kick: 'soft', snare: 'tight', hat: 'closed', open: 'open', p: 'shaker', q: 'conga', clapTail: 0.25 },
    swing: 0.03, humanize: 0.005, lateSnare: 0, form: 'song', fill: 'toms', riser: true, duck: 0.55, delayFeel: 'dotted',
    routing: route([0.08, 0, 0], [0, 0, 0.6], [0.3, 0.12, 0.6], [0.32, 0.3, 0.2], [0.45, 0.35, 0.25]),
    bass: { tones: ['pluck', 'moog'], lo: 'R.....r...r.....', hi: ['R..r..r...r..r..', 'R..r..r...r..o..'], legato: 0.7 },
    chords: [
      { mode: 'pad', min: 0.15, pad: 'glass', attack: 0.25, gain: 0.45 },
      { mode: 'stabs', min: 0.52, tones: ['marimba', 'steelpan', 'kalimba'], pattern: ['x..x..x...x..x..', 'x..x..x..x..x.x.'], dur: 2, gain: 1.08 },
      { mode: 'pad', min: 0.86, pad: 'juno', attack: 0.2, bright: 0.65, gain: 0.42 },
    ],
    lead: {
      tones: ['flute', 'steelpan', 'pluck'],
      trim: { flute: -1.8, steelpan: -1.5, pluck: 3.2 },
      profile: { lo: 72, hi: 88, slots: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], count: [4, 6], durs: [1, 2, 2, 3], leap: 0.2 },
    },
    vocal: {
      profile: { lo: 62, hi: 76, slots: [2, 6, 10, 14, 4, 12], count: [2, 3], durs: [2, 3], chordOnly: true },
      stutter: 0.25, oohs: 0.85, vowels: [['ah', 'oh'], ['eh', 'ah'], ['oh', 'ah']],
    },
  },

  indie: {
    grid: 'fourOnFloor',
    kit: { kick: 'punch', snare: 'crisp', hat: 'closed', open: 'open', p: 'shaker', q: 'rim', clapTail: 0.4 },
    swing: 0, humanize: 0.003, lateSnare: 0, form: 'house', fill: 'snare', riser: true, duck: 0.8, delayFeel: 'dotted',
    routing: route([0.07, 0, 0], [0, 0, 0.85], [0.36, 0.08, 0.9], [0.36, 0.34, 0.3], [0.55, 0.4, 0.4]),
    bass: { tones: ['moog'], lo: '..r...r...r...r.', hi: 'R.rrR.rrR.rrR.ro', legato: 0.55 },
    chords: [
      { mode: 'pad', min: 0, pad: 'juno', attack: 0.5, bright: 0.5 },
      { mode: 'arp', min: 0.5, tones: ['pluck'], pattern: 'XxoxXxoxXxoxXxox', order: 'updown', octave: 12, dur: 1.1, gain: 0.55 },
    ],
    lead: {
      tones: ['sine', 'soft', 'saw'],
      profile: { lo: 69, hi: 84, slots: [0, 3, 6, 8, 11, 14], count: [2, 4], durs: [3, 4, 6], space: 0.6 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 6, 10, 3, 12], count: [1, 3], durs: [3, 4, 8], chordOnly: true },
      stutter: 0.3, oohs: 0.45, vowels: [['oo', 'ah'], ['oh', 'oo'], ['ah', 'oh']],
    },
  },

  stutter: {
    grid: 'stutterBreak',
    kit: { kick: 'punch', snare: 'big', hat: 'closed', open: 'open', p: 'rim', q: 'tomMid', clapTail: 0.7 },
    swing: 0.04, humanize: 0.004, lateSnare: 0, form: 'song', fill: 'toms', riser: true, duck: 0.75, delayFeel: 'dotted',
    routing: route([0.1, 0, 0], [0, 0, 0.7], [0.32, 0.1, 0.8], [0.35, 0.3, 0.25], [0.45, 0.4, 0.3]),
    bass: { tones: ['sub'], lo: 'R...............', hi: ['R.....r...r.....', 'R.....r...r..f..'], legato: 1, sustain: true },
    chords: [
      { mode: 'pad', min: 0, max: 0.5, pad: 'juno', attack: 0.3 },
      { mode: 'gated', min: 0.5, pad: 'super', pattern: ['x.xx..x.x.xx.x..', 'x..x.xx.x.x.xx.x'], bright: 0.7 },
      { mode: 'pad', min: 0.9, pad: 'brass', attack: 0.14, gain: 0.45 },
    ],
    lead: {
      tones: ['kalimba', 'bell', 'pluck'],
      trim: { kalimba: -0.5, bell: -1.8, pluck: 2.5 },
      profile: { lo: 72, hi: 86, slots: [0, 3, 4, 6, 8, 10, 11, 14], count: [3, 5], durs: [1, 2, 3] },
    },
    vocal: {
      profile: { lo: 60, hi: 76, slots: [0, 2, 3, 6, 8, 10, 11, 12, 14], count: [3, 6], durs: [1, 2, 2, 3], leap: 0.3 },
      stutter: 0.55, oohs: 0.8, vowels: [['ah', 'oo'], ['eh', 'ah'], ['oh', 'ee'], ['ee', 'ah'], ['ah', 'ah']],
    },
  },

  synthwave: {
    grid: 'synth',
    kit: { kick: 'punch', snare: 'gated', hat: 'closed', open: 'open', p: 'shaker', q: 'tomMid', clapTail: 0.6 },
    swing: 0, humanize: 0.002, lateSnare: 0, form: 'song', fill: 'toms', riser: true, duck: 0.55, delayFeel: 'dotted',
    routing: route([0.08, 0, 0], [0, 0, 0.6], [0.34, 0.1, 0.65], [0.34, 0.42, 0.2], [0.5, 0.3, 0.3]),
    bass: { tones: ['octave'], lo: 'R.r.r.r.r.r.r.r.', hi: 'R.rorrorR.rorror', legato: 0.6 },
    chords: [
      { mode: 'pad', min: 0, pad: 'strings', attack: 0.25, bright: 0.6 },
      { mode: 'arp', min: 0.4, max: 0.85, tones: ['pluck'], pattern: 'x.x.x.x.x.x.x.x.', order: 'up', octave: 12, dur: 1.6, gain: 0.55 },
      { mode: 'arp', min: 0.85, tones: ['pluck'], pattern: 'XxxxXxxxXxxxXxxx', order: 'updown', octave: 12, dur: 1, gain: 0.5 },
    ],
    lead: {
      tones: ['saw'], peakOctave: true,
      profile: { lo: 67, hi: 84, slots: [0, 4, 6, 8, 10, 12, 14], count: [2, 4], durs: [4, 6, 8], leap: 0.25 },
    },
    vocal: {
      profile: { lo: 60, hi: 72, slots: [0, 8], count: [1, 1], durs: [8], chordOnly: true },
      stutter: 0, oohs: 0.4, vowels: [['ah', 'ah'], ['oh', 'ah']], chopGain: 0.7,
    },
  },

  ambient: {
    // Haunting, futuristic space ambient:
    // slow filter-swept analog pulse arpeggio,
    // slow-blooming analog cosmic brass swells, deep sub drone, distant choir & glass shimmer.
    grid: 'pulse',
    kit: { kick: 'deep', snare: 'brush', hat: 'tick', open: 'ride', p: 'wood', q: 'taiko', clapTail: 0.65 },
    swing: 0, humanize: 0.015, lateSnare: 0, form: 'drift', fill: 'none', riser: true, duck: 0.18, delayFeel: 'dotted',
    routing: route([0.38, 0.15, 0], [0.08, 0, 0], [0.64, 0.36, 0.12], [0.68, 0.52, 0.08], [0.74, 0.42, 0.1]),
    bass: { tones: ['sub', 'reese'], lo: 'R...............', hi: ['R...............', 'R.......f.......'], legato: 1, glide: true, sustain: true },
    chords: [
      { mode: 'pad', min: 0, pad: 'spaceBrass', attack: 2.8, bright: 0.48, gain: 0.78 },
      { mode: 'pulseArp', min: 0.34, pattern: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x...'], order: 'updown', octave: 0, dur: 2.2, gain: 0.72 },
      { mode: 'pad', min: 0.62, pad: 'dark', attack: 3.2, octave: -12, bright: 0.35, gain: 0.52 },
      { mode: 'pad', min: 0.85, pad: 'glass', attack: 2.4, octave: 12, bright: 0.55, gain: 0.32 },
    ],
    lead: {
      tones: ['spaceBrass', 'glass', 'sine', 'bell'], peakOctave: true,
      trim: { spaceBrass: -6, sine: 1, glass: 2.5, bell: 2.8 },
      profile: { lo: 67, hi: 86, slots: [0, 4, 8, 12, 6, 10], weights: [4, 2, 3, 2, 1, 1], count: [1, 3], durs: [6, 8, 10], space: 0.65, leap: 0.25 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 8], count: [1, 1], durs: [10], chordOnly: true, space: 0.55 },
      stutter: 0, oohs: 0.35, vowels: [['oo', 'oh'], ['oh', 'oo'], ['ah', 'oo']], chopGain: 0.65, choirGain: 0.9,
    },
    extra: 'shimmer', drone: true,
  },

  piano: {
    grid: 'none',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.2 },
    swing: 0, humanize: 0.02, lateSnare: 0, form: 'drift', fill: 'none', riser: false, duck: 0, delayFeel: 'quarter',
    routing: route([0.1, 0, 0], [0.05, 0, 0], [0.34, 0.03, 0], [0.38, 0.06, 0], [0.6, 0.2, 0]),
    bass: { tones: ['sub'], lo: '................', hi: 'R...............', legato: 1, sustain: true },
    chords: [
      { mode: 'broken', min: 0, tones: ['piano'], pattern: ['0.2.1.2.0.2.1.2.', '0.1.2.1.3.1.2.1.'], octave: -12, gain: 0.68 },
      { mode: 'pad', min: 0.68, pad: 'strings', attack: 1.8, bright: 0.34, gain: 0.3 },
      { mode: 'roll', min: 0.84, tones: ['piano'], pattern: ['X...............', 'X.......o.......'], gain: 0.4 },
    ],
    lead: {
      tones: ['piano'], peakOctave: true,
      profile: { lo: 67, hi: 86, slots: [0, 2, 4, 6, 8, 10, 12, 14, 3, 11], weights: [4, 2, 3, 2, 4, 2, 3, 2, 1, 1], count: [3, 6], durs: [2, 3, 4, 6], leap: 0.2 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 8], count: [1, 1], durs: [8], chordOnly: true },
      stutter: 0, oohs: 0.35, vowels: [['oo', 'oo'], ['oo', 'oh']], chopGain: 0.5, choirGain: 0.8,
    },
  },

  bossa: {
    grid: 'bossa',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.1 },
    swing: 0, humanize: 0.009, lateSnare: 0, form: 'song', fill: 'none', riser: false, duck: 0.1, delayFeel: 'quarter',
    routing: route([0.1, 0, 0], [0.02, 0, 0], [0.24, 0.02, 0], [0.32, 0.12, 0], [0.45, 0.2, 0]),
    bass: { tones: ['upright'], lo: 'R.......r.......', hi: 'R.....f.r.....f.', legato: 0.7 },
    chords: [
      { mode: 'comp', min: 0, tones: ['nylon'], pattern: ['x..x..x...x.x...', 'x.x...x..x..x...'], dur: 2.5 },
      { mode: 'pad', min: 0.72, pad: 'strings', attack: 1, bright: 0.3, gain: 0.25 },
    ],
    lead: {
      tones: ['flute', 'piano', 'vibes', 'whistle'],
      profile: { lo: 69, hi: 86, slots: [0, 2, 3, 6, 8, 10, 11, 14, 5, 13], count: [3, 6], durs: [2, 3, 4, 5], leap: 0.2 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 3, 6, 10, 12], count: [2, 3], durs: [2, 3], chordOnly: true },
      stutter: 0, oohs: 0.62, vowels: [['ah', 'ah'], ['oo', 'ah'], ['ah', 'oo']], chopGain: 0.8,
    },
  },

  dub: {
    grid: 'dub',
    kit: { kick: 'deep', snare: 'tight', hat: 'tick', open: 'open', p: 'rim', q: 'wood', clapTail: 0.9 },
    swing: 0.05, humanize: 0.002, lateSnare: 0, form: 'house', fill: 'none', riser: true, duck: 0.6, delayFeel: 'dotted',
    routing: route([0.1, 0.04, 0], [0, 0, 0.7], [0.5, 0.6, 0.5], [0.5, 0.55, 0.2], [0.6, 0.6, 0.3]),
    bass: { tones: ['sub'], lo: '..r...r...r...r.', hi: ['R.r...r.R.r...r.', 'R.r...r.R.r..r..'], legato: 0.8 },
    chords: [
      { mode: 'dubstab', min: 0, pattern: ['..x.....x..x....', '...x....x.....x.'] },
      { mode: 'pad', min: 0.55, pad: 'dark', attack: 2, gain: 0.4 },
    ],
    lead: {
      tones: ['sine', 'glass'],
      profile: { lo: 72, hi: 84, slots: [3, 6, 11, 14], count: [1, 2], durs: [2], space: 0.8, chordOnly: true },
    },
    vocal: {
      profile: { lo: 58, hi: 72, slots: [4, 12, 7], count: [1, 1], durs: [3], chordOnly: true },
      stutter: 0.2, oohs: 2, vowels: [['oh', 'oo'], ['ah', 'oh']],
    },
  },

  liquid: {
    grid: 'breakbeat',
    kit: { kick: 'punch', snare: 'tight', hat: 'closed', open: 'ride', p: 'shaker', q: 'rim', clapTail: 0.3 },
    swing: 0, humanize: 0.003, lateSnare: 0, form: 'song', fill: 'snare', riser: true, duck: 0.45, delayFeel: 'dotted',
    routing: route([0.08, 0, 0], [0, 0, 0.4], [0.34, 0.1, 0.5], [0.36, 0.3, 0.2], [0.55, 0.4, 0.25]),
    bass: { tones: ['reese'], lo: 'R...............', hi: ['R.....r...R.....', 'R.....r...R..f..'], legato: 0.95, sustain: true },
    chords: [
      { mode: 'roll', min: 0, tones: ['rhodes', 'piano'], pattern: ['X.........o.....', '......o.........'] },
      { mode: 'pad', min: 0.5, pad: 'juno', attack: 0.6, gain: 0.55 },
      { mode: 'pad', min: 0.86, pad: 'strings', attack: 0.4, octave: 12, bright: 0.6, gain: 0.35 },
    ],
    lead: {
      tones: ['piano', 'sine', 'vibes'], peakOctave: true,
      profile: { lo: 69, hi: 86, slots: [0, 3, 6, 8, 11, 14, 4, 12], count: [2, 4], durs: [3, 4, 6], space: 0.5 },
    },
    vocal: {
      profile: { lo: 62, hi: 77, slots: [0, 3, 6, 8, 11, 12], count: [2, 3], durs: [2, 4, 6], chordOnly: true },
      stutter: 0.3, oohs: 0.5, vowels: [['ah', 'oo'], ['oo', 'ah'], ['eh', 'oh']],
    },
  },

  garage: {
    grid: 'twoStep',
    kit: { kick: 'deep', snare: 'tight', hat: 'closed', open: 'open', p: 'rim', q: 'wood', clapTail: 0.5 },
    swing: 0.15, humanize: 0.005, lateSnare: 0, form: 'song', fill: 'none', riser: false, duck: 0.5, delayFeel: 'dotted',
    routing: route([0.12, 0.03, 0], [0, 0, 0.5], [0.45, 0.12, 0.5], [0.5, 0.4, 0.2], [0.7, 0.5, 0.25]),
    bass: { tones: ['sub'], lo: 'R...............', hi: ['R.........r.....', 'R......r......a.'], legato: 0.9, glide: true, sustain: true },
    chords: [
      { mode: 'pad', min: 0, pad: 'dark', attack: 0.4, bright: 0.45 },
      { mode: 'stabs', min: 0.55, tones: ['rhodes', 'glass'], pattern: ['...x.....x......', '......x......x..'], dur: 2, gain: 0.6 },
    ],
    lead: {
      tones: ['glass', 'sine', 'kalimba'],
      profile: { lo: 72, hi: 86, slots: [3, 6, 7, 10, 11, 14], count: [1, 3], durs: [2, 3], space: 0.65 },
    },
    vocal: {
      profile: { lo: 60, hi: 79, slots: [0, 3, 6, 7, 10, 11, 14], count: [2, 4], durs: [2, 3, 5], leap: 0.35 },
      stutter: 0.35, oohs: 0.7, vowels: [['oo', 'ee'], ['ah', 'oo'], ['eh', 'oo'], ['oh', 'ah']],
    },
  },

  zen: {
    grid: 'zen',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'taiko', q: 'wood', clapTail: 0.3 },
    swing: 0, humanize: 0.025, lateSnare: 0, form: 'drift', fill: 'none', riser: false, duck: 0, delayFeel: 'quarter',
    routing: route([0.35, 0, 0], [0.05, 0, 0], [0.45, 0.1, 0], [0.5, 0.2, 0], [0.7, 0.3, 0]),
    bass: { tones: ['sub'], lo: '................', hi: 'R...............', legato: 1, sustain: true },
    chords: [
      { mode: 'roll', min: 0, tones: ['koto', 'harp'], pattern: ['X...............', 'X.......o.......'] },
      { mode: 'pad', min: 0.64, pad: 'glass', attack: 3, bright: 0.38, gain: 0.48 },
      { mode: 'pad', min: 0.86, pad: 'spaceBrass', attack: 3.2, octave: -12, bright: 0.3, gain: 0.32 },
    ],
    lead: {
      tones: ['shaku', 'koto'],
      trim: { shaku: -3, koto: 3.5 },
      profile: { lo: 67, hi: 86, slots: [0, 4, 6, 10, 12, 14], count: [1, 3], durs: [4, 6, 8], space: 0.6, leap: 0.25 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0], count: [1, 1], durs: [10], chordOnly: true },
      stutter: 0, oohs: 0.4, vowels: [['oo', 'oo'], ['oh', 'oo']], chopGain: 0.5,
    },
    extra: 'chimes', drone: true,
  },

  chiptune: {
    // Console-chip RPG overworld: two pulse channels, a stepped triangle and LFSR noise (src/audio/stations/chiptune.ts).
    grid: 'chipQuest',
    kit: { kick: 'chip', snare: 'chip', hat: 'chip', open: 'open', p: 'wood', q: 'tomMid', clapTail: 0.2 },
    // A sound driver ticks on the video frame: dead straight, no swing, no humanising.
    swing: 0, humanize: 0, lateSnare: 0, form: 'song', fill: 'toms', riser: false, duck: 0, delayFeel: 'dotted',
    // Chip music never pumps, and its "echo channel" stands in for a room: little reverb, the delay does the work.
    routing: route([0.04, 0.02, 0], [0, 0, 0.04], [0.1, 0.2, 0.08], [0.1, 0.3, 0.04], [0.12, 0.26, 0.06]),
    bass: {
      tones: ['chip'],
      lo: ['R...f...R...f...', 'R...f...R.o.a...'],
      hi: ['R.R.f.R.o.f.R.a.', 'R.R.f.o.R.f.t.a.'],
      legato: 0.72,
    },
    chords: [
      // Pulse 2 breaking the chord into an even 8th-note arpeggio, the accompaniment of every overworld.
      // Intro, breakdown and outro hear it thinned to a lilting quarter-and-eighth figure.
      { mode: 'chip', chip: 'arp', min: 0, max: 0.58, pattern: 'x...x.o.x...x.o.', order: 'updown', dur: 2.2, gain: 0.6 },
      { mode: 'chip', chip: 'arp', min: 0.58, pattern: ['x.o.x.o.x.o.x.o.', 'x.o.x.o.x.o.xox.'], order: 'updown', dur: 1.6, gain: 0.9 },
      // The one-channel chord: tones cycled every frame, struck on a gentle push rhythm once the groove is in.
      { mode: 'chip', chip: 'frame', min: 0.66, pattern: ['x.....x.....x...', 'x.....x...x.....'], dur: 3, gain: 0.55 },
    ],
    lead: {
      tones: ['chipPulse25', 'chipPulse50', 'chipPulse12'],
      trim: { chipPulse50: -4.7, chipPulse12: 2 },
      profile: {
        // A flowing, singable line: more notes per bar, each held until the next one (durations are capped
        // by the gap), so 8ths join up legato and longer notes get the delayed vibrato.
        lo: 67, hi: 84, slots: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], weights: [4, 2, 1, 3, 3, 4, 3, 1, 3, 2],
        count: [5, 8], durs: [3, 4, 4, 6, 8], space: 0.15, leap: 0.25,
      },
    },
    vocal: {
      // No singer on a sound chip: the vocal layer is a soft 50 % pulse harmony line under the lead.
      profile: { lo: 60, hi: 74, slots: [0, 8, 4, 12], weights: [4, 3, 1, 1], count: [1, 2], durs: [6, 8], chordOnly: true },
      stutter: 0, oohs: 2, vowels: [['oo', 'ah']], chopGain: 1,
    },
    voices: CHIP_VOICES,
  },
};
