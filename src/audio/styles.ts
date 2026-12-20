import type { GenreId } from '../state';
import type { FormId, MelodyProfile } from './arrangement';
import type { BusRouting } from './effects';
import type { BassStyle, HatType, KickKit, PadType, PercType, SnareKit, Vowel } from './instruments';
import { bossaStep, bossaTone, type StationStep } from './stations/bossa'; // bossa
import { tropicalOut, tropicalStep } from './stations/tropical'; // tropical
import { playFutureChop, stutterStep } from './stations/stutter'; // stutter
import { NEON_GRID } from './stations/synthwave'; // synthwave
import { LIQUID_GRID } from './stations/liquid'; // liquid
import { GARAGE_VOICES } from './stations/garage'; // garage
import type { Intensities, SectionType } from './arrangement'; // ambient
import type { Mix } from './effects'; // ambient
import type { NoiseBuffers, SampleBank } from './instruments'; // ambient
import type { ChordStep } from './theory'; // ambient
import { AMBIENT_HOOKS } from './stations/ambient'; // ambient
import { CHIP_GRID, CHIP_VOICES } from './stations/chiptune'; // chiptune
import type { ComboStep } from './stations/jazz'; // jazz
import { jazzChapterTempo } from './stations/jazzChart'; // jazz
import { lazyHooks, lazyStep, stationModule } from './stations/lazy'; // v6: station engines that load on first use
import { DOWNTEMPO_HOOKS, DOWNTEMPO_VOICES, NOIR_GRID, playNoirVoice } from './stations/downtempo'; // downtempo

/**
 * Station definitions. Each station is data: its own drum grid and kit, bass
 * figure, chord layers, lead palette, vocal behaviour, swing, routing and song
 * form. Keeping this declarative is what makes the stations *different* —
 * v1 pushed all six through the same pad + root-note bass + 4-bar loop, so
 * the only audible differences were tempo and kick pattern.
 */

export type Tone =
  | 'rhodes' | 'piano' | 'grand' | 'nylon' | 'steelGuitar' | 'archtop' | 'koto' | 'harp'
  | 'marimba' | 'vibes' | 'kalimba' | 'bell' | 'steelpan' | 'glass' | 'crystalEp'
  | 'pluck' | 'soft' | 'saw' | 'sine' | 'whistle' | 'flute' | 'shaku' | 'spaceBrass' | 'rpgPulse'
  | 'tenorSax' | 'mutedTrumpet'
  | 'felt' // piano
  | 'panflute' | 'islandSax' | 'tropicalPluck' // tropical
  | 'neonSaw' | 'neonBrass' // synthwave
  | 'zenShaku' | 'zenKoto' // zen
  | 'chipPulse12' | 'chipPulse25' | 'chipPulse50' // chiptune
  | 'noirTwang' // downtempo
  | 'viola' | 'cello' // v6 chamber
  | 'oud' | 'desertGuitar'; // v6 desert

/** A 16-step lane, or two alternating bars. X=accent x=normal o=soft -=ghost r=roll .=rest */
export type Lane = string | [string, string];
export type LaneKey = 'k' | 's' | 'c' | 'h' | 'o' | 'p' | 'q';
export type Tier = Partial<Record<LaneKey, Lane>>;
/** Four density tiers: 1 = barely there … 4 = everything. */
export type DrumGrid = [Tier, Tier, Tier, Tier];

export type GridId =
  | 'boombap' | 'fourOnFloor' | 'tropical' | 'stutterBreak' | 'halftime' | 'synth'
  | 'twoStep' | 'breakbeat' | 'bossa' | 'dub' | 'zen' | 'pulse' | 'rpg' | 'none'
  | 'lofiBap' // lofi
  | 'bossaNova' // bossa
  | 'melodicHouse' // indie
  | 'futureHalf' // stutter
  | 'neon' // synthwave
  | 'liquid' // liquid
  | 'chipQuest' // chiptune
  | 'noirBreak' // downtempo
  | 'station'; // v6: the station plays its own percussion (stepHook); Auto never swaps in a stock grid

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
    // Soft four-on-the-floor house: the off-beat open hat ("tss") from the first groove on, a shaker
    // leaning on the off-beats, hand percussion tucked underneath rather than on top.
    { p: 'o-o-o-o-o-o-o-o-', o: '..-...-...-...-.' },
    { k: 'X...X...X...X...', c: '....x.......x...', o: '..x...x...x...x.', p: 'o-x-o-x-o-x-o-x-' },
    { k: 'X...X...X...X...', c: '....X.......X...', o: '..X...X...X...X.', p: 'o-xoo-xoo-xoo-xo', q: ['...-..-......-.o', '...-..-...-..-..'] },
    { k: 'X...X...X...X...', c: '....X.......X...', o: '..X...X...X...X.', p: 'o-xoo-xoo-xoo-xo', q: ['.-.o..-..-...-.o', '...-.-o...-..-.o'], h: '.-.-.-.-.-.-.-.-' },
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
    { k: 'X...X...X...X...', s: '....X.......X...', h: 'xo.oxo.oxo.oxo.o', o: '..............o.' },
    { k: 'X...X...X..xX...', s: '....X.......X...', c: '....x.......x...', h: 'xo.oxo.oxo.oxo.o', o: '......o.......o.', q: ['................', '..........x.x.x.'] },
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
    { k: ['X.....x...X.....', 'X.........X..x..'], s: ['....X..-.-..X..-', '....X.-..-..X.-.'], h: 'xo.oxo.oxo.oxo.o', o: 'x...x...x...x...', p: '-.-.-.-.-.-.-.-.' },
  ],
  bossa: [
    { h: 'o-x-o-x-o-x-o-x-' },
    { h: 'o-x-o-x-o-x-o-x-', p: ['x..x..x...x..x..', '..x..x..x..x..x.'] },
    { k: 'x.....o.x.....o.', h: 'o-x-o-x-o-x-o-x-', p: ['x..x..x...x..x..', '..x..x..x..x..x.'] },
    { k: 'x.....o.x.....o.', h: 'o-x-o-x-o-x-o-x-', p: ['x..x..x...x..x..', '..x..x..x..x..x.'], s: '....o.......o...' },
  ],
  dub: [
    { h: '..o...o...o...o.' },
    { k: 'X...X...X...X...', h: '..x...x...x...x.', p: '--.---.---.---.-' },
    { k: 'X...X...X...X...', h: '..x...x...x...x.', p: '--.---.---.---.-', c: '....o.......o...', q: ['.......-.....o..', '...........o....'] },
    { k: 'X...X...X...X...', h: '..x...x...x...x.', o: '..o...o...o...o.', p: '-o.--o.--o.--o.-', c: '....o.......o...', q: ['.......-.....o..', '...o.......o....'] },
  ],
  zen: [
    {},
    { p: ['X...............', '................'], q: ['................', '......o.........'] },
    { p: ['X.........o.....', '................'], q: ['......o.........', '..o.......o.....'] },
    { p: ['X.........o.....', 'x...............'], q: ['o.......o.......', 'o.......o...-...'] },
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
  // lofi: lazy boom-bap with ghost 16ths on the off-steps, so the swing is actually heard on the hats.
  lofiBap: [
    { h: 'o..-o...o..-o...', p: '....o.......o...' },
    { k: ['X.........x.....', 'X......x..x.....'], s: '....X.......X...', h: 'x.o.x.o-x.o.x.o-', p: '...............-' },
    { k: ['X......x..x.....', 'X.....x...x..x..'], s: ['....X.......X...', '....X..-....X...'], h: 'x-o.x-o-x-o.x-o-', p: '.......-.......-' },
    { k: ['X......x..x.....', 'X..x...x..x..x..'], s: ['....X..-....X..-', '....X.......X.-.'], h: 'x-o-x-o-x-o-x-o-', o: '..............o.', p: '...-.......-....' },
  ], // lofi
  // bossa: steps are eighths of a cut-time feel; only the feathered "surdo" kick lives here, the
  // cross-stick, shaker, brushes and hat foot are played by the station hook (stations/bossa.ts).
  bossaNova: [
    {},
    { k: 'o.......o.......' },
    { k: 'x...o...x...o...' },
    { k: 'x..-o..-x..-o..-' },
  ],
  melodicHouse: [ // indie
    { k: 'o...o...o...o...', h: '..x...x...x...x.', p: '..-...-...-...-.' },
    { k: 'X...X...X...X...', h: '..X...X...X...X.', p: 'o.-oo.-oo.-oo.-o' },
    { k: 'X...X...X...X...', c: '....X.......X...', o: '..X...X...X...X.', h: 'xo.oxo.oxo.oxo.o', p: 'oxoxoxoxoxoxoxox', q: ['...........o....', '......o.......o.'] },
    { k: 'X...X...X...X...', c: '....X.......X...', o: '..X...X...X...X.', h: 'Xo.xXo.xXo.xXo.x', p: 'oXoxoXoxoXoxoXox', q: ['...x......x..o..', '...o..x...x....x'] },
  ],
  // stutter: half-time future bass at 136-164 BPM. One big snare+clap on beat three, the kick
  // syncopated around it, eighth hats with 32nd rolls; odd bars leave the last beat to a triplet hat roll.
  futureHalf: [
    { h: 'x...x...x...x...', p: '........o.......' },
    { k: 'X.........o.....', c: '........X.......', h: 'x.x.x.x.x.x.x.x.' },
    { k: ['X.........o.....', 'X......x..o.....'], c: '........X.......', h: ['x.x.x.x.x.x.xrx.', 'x.x.x.x.x.x.x.x.'], p: '...............o', o: '......o.........' },
    { k: ['X.........o..x..', 'X......x..o.....'], c: '........X.......', s: '.......-......-.', h: ['x.x.x.xrx.x.x.xr', 'x.x.x.x.x.xrx...'], p: ['...o...........o', '...o............'], o: '......o.........' },
  ], // stutter
  neon: NEON_GRID, // synthwave
  liquid: LIQUID_GRID, // liquid
  chipQuest: CHIP_GRID, // chiptune
  noirBreak: NOIR_GRID, // downtempo
  station: [{}, {}, {}, {}], // v6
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
  /** Plays only with the Drums slider at or above this (Space Ambient's pulse, V4-24). */
  drumsMin?: number;
  mode: 'roll' | 'pad' | 'gated' | 'stabs' | 'arp' | 'comp' | 'broken' | 'dubstab' | 'pulseArp' | 'rpgArp'
    | 'lofiKeys' // lofi
    | 'felt' // piano
    | 'houseArp' | 'housePad' // indie
    | 'future' // stutter
    | 'neonPad' // synthwave
    | 'dubEcho' // dub
    | 'chip' // chiptune
    | 'noir'; // downtempo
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
  /** mode 'noir': the string section, its stabs, or the celesta figure (pattern digits count chord tones from the top). */ // downtempo
  noir?: 'strings' | 'stabs' | 'celesta'; // downtempo
}

/**
 * Swing for one drum lane, as an MPC sets it: where the off-beat note falls, in per cent of the pair
 * (50 straight, 66 a triplet), on the 16th or the 8th grid; and a fixed lateness in seconds.
 */
export interface LaneSwing { mpc: number; grid?: 8 | 16; late?: number }

export interface StyleSpec {
  grid: GridId;
  kit: DrumKitSpec;
  swing: number;
  /** A bar or two of ringing silence in each sixteen: nothing new starts, the tails ring (Felt Piano, V4-26). */
  breathe?: boolean;
  /** The shared grid's kick, scaled (Bossa Nova's surdo cushions at half level, V4-21). */
  kickGain?: number;
  /** Per-lane swing over the station's `swing` (V4-10, V4-25). */
  laneSwing?: Partial<Record<LaneKey, LaneSwing>>;
  /** The last beat before a drop is silent: no new notes, and the dry mix dips while the echoes ring (V4-09). */
  dropGap?: boolean;
  /** Centre (Hz) and Q of the band-pass on the echoes (default 1500 Hz, 0.45). */
  delayBand?: [number, number];
  humanize: number;
  lateSnare: number;
  form: FormId;
  fill: 'snare' | 'toms' | 'none'
    | 'drop' // lofi: the kick drops out for the last two beats before a lift, the snare for the last one
    | 'neonToms'; // synthwave
  riser: boolean;
  duck: number;
  delayFeel: 'dotted' | 'quarter' | 'triplet';
  routing: BusRouting;
  bass: {
    tones: BassStyle[]; lo: Lane; hi: Lane; legato: number; glide?: boolean; sustain?: boolean;
    /** In the drops a clean sine sub sits under the bass's roots (Tropical House). */
    subInDrops?: boolean;
  };
  chords: ChordLayer[];
  lead: {
    tones: Tone[];
    profile: MelodyProfile;
    gain?: number;
    peakOctave?: boolean;
    /** No octave lift in the second drop either (Felt Piano keeps its melody in the middle of the keyboard). */
    noPeak2Lift?: boolean;
    /**
     * Per-instrument level correction in dB. A chapter may pick any of `tones`, and the melody
     * must not jump in level when it does. Measured with `scripts/audio-audit.cjs --leads`
     * (two seeds): blown and bowed leads land on the same level, struck and plucked ones about
     * 2.5 dB under that, because a decaying note sounds louder than its average level says.
     */
    trim?: Partial<Record<Tone, number>>;
    /** Pick weights for `tones` (default: equal), so a station can keep a voice to a share of its chapters. */
    weights?: number[];
    /** The drops (peak, peak2) play one of these: the chapter's lead if it is one, else the first. */
    dropTones?: Tone[];
    /** The breakdown plays one of these, picked per chapter (default: the chapter's lead). */
    breakdownTones?: Tone[];
    /** The whole of each drop is an octave up (not only every other phrase, as `peakOctave`). */
    dropOctave?: boolean;
    /** Velocity scale for the lead in the breakdown (a softer, sparser voice there). */
    breakdownGain?: number;
  };
  vocal: {
    profile: MelodyProfile;
    stutter: number;
    /** Chord-intensity above which a sustained choir joins (2 = never). */
    oohs: number;
    vowels: Array<[Vowel, Vowel]>;
    chopGain?: number;
    choirGain?: number;
    /** Station-owned chop voice replacing the shared one (same arguments as playVocalChop). */
    voice?: typeof playFutureChop; // stutter
    /** Chance of a reversed vocal swell into a chord change (needs voices.reverseChop). */ // garage
    reverse?: number; // garage
  };
  extra?: 'shimmer' | 'chimes';
  /** The shimmer's register (MIDI, default C6..D7): Space Ambient keeps its sparkles lower. */
  shimmerRange?: [number, number];
  drone?: boolean;
  /**
   * The 'grand' tone (chords and leads through the sequencer) plays the piano's dry keys on this
   * station instead of its pedal-down ones (dampers lifted, a halo of sympathetic strings). One
   * setting per station: each key is then rendered once (src/audio/grandPiano.ts), not once per
   * pedal state. Default: pedal down.
   */
  grandDry?: boolean;
  /** Phrase-level rubato depth (0 = metronomic). */ // piano
  rubato?: number; // piano
  /** Station-owned voices scheduled every step, opt-in (only Bossa Nova uses it). */ // bossa
  stepHook?: (s: StationStep) => void; // bossa
  /** Four-bar snare roll at the end of builds (see stations/indie.ts). */
  buildRoll?: boolean; // indie
  /** Outside the peaks the lead plays only its strongest notes (intensity is reduced by this much). */
  leadFocus?: number; // indie
  /** v6 Deep Focus: no melody and no voice at all, whatever the Melody and Vocals sliders say. */
  noLine?: boolean;
  /** Extra 16th-note top hat over the melodicHouse grid (see stations/indie.ts). */
  topHat?: boolean; // indie
  /** Station-owned per-16th extras; returning true silences the grid drums for that step. */
  hook?: typeof stutterStep; // stutter
  /** Station-owned synth voices that replace a shared one when present. */ // garage
  voices?: StationVoices; // garage
  /** Station-built voices that stand in for the shared ones (src/audio/stations/). Opt-in. */ // chiptune
  chip?: ChipVoices; // chiptune
  /** Opt-in station code (src/audio/stations/*): extra voices, layer wrappers. Absent = stock behaviour. */
  station?: StationHooks; // ambient
  /** Zen Garden's own voices and garden events (src/audio/stations/zen.ts). */ // zen
  garden?: boolean; // zen
  /** Station plays the whole band itself, every layer, at swung positions (src/audio/stations/jazz.ts). */ // jazz
  combo?: (s: ComboStep) => void; // jazz
  /**
   * A combo station's first bars, handed over before a piece starts: the station makes their
   * sounds ready in the background and returns a function that says whether the first bar's are
   * (null: nothing to wait for). The sequencer holds the first bar for it, briefly (`Sequencer.holding`).
   */ // jazz
  comboOpening?: (bars: ComboStep[]) => (() => boolean) | null; // jazz
  /** Tempo factor per chapter (1 = the slider's tempo); Café Jazz plays some chapters as ballads. */ // jazz
  chapterTempo?: (seeds: { chords: string; drums: string; melody: string }, chapter: number, bpm: number) => number; // jazz
}

/** What a station hook sees at the start of every bar. */
export interface StationBarInfo { // ambient
  ctx: BaseAudioContext; mix: Mix; buffers: NoiseBuffers; bank: SampleBank; cfg: import('../state').DipLoFiConfig;
  time: number; barSec: number; key: number; chord: ChordStep;
  barInPhrase: number; phraseBars: number; barInSection: number; section: SectionType;
  absBar: number; I: Intensities; contrast: number;
  /** Bars left in this chapter, this one included: a long tail can end with the chapter (the next may change key). */
  chapterBarsLeft: number;
}

export interface StationHooks { // ambient
  /** Wraps a layer's input node (e.g. through a station-only reverb); must return a stable node per `out`. */
  out?: (ctx: BaseAudioContext, layer: 'chords' | 'melody' | 'vocals', out: AudioNode) => AudioNode;
  /**
   * A wet-only input for a layer (no dry signal): what reaches `wet` as before, plus the station's own processing,
   * e.g. its long hall's send. Must return a stable node per `wet`. Stock extras such as the shimmer use it.
   */
  wet?: (ctx: BaseAudioContext, layer: 'melody', out: AudioNode, wet: AudioNode) => AudioNode;
  /** Called once at the start of every bar, after the stock bar logic. */
  bar?: (info: StationBarInfo) => void;
  /** The station draws its own section-boundary effects (no stock impact / crash / downlifter). */
  ownSectionFx?: boolean;
  /** Plays a tone itself (true) instead of the stock voice, e.g. Bossa Nova's nylon lead through its guitar body. */
  tone?: (ctx: BaseAudioContext, tone: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, damp: boolean) => boolean;
  /** v6: a named sub-bus in front of `out` for a stock voice the station can fade (Space Ambient's pulse). */
  bus?: (ctx: BaseAudioContext, id: string, out: AudioNode) => AudioNode;
  /** v6: the listener changed something that is not a new composition (Space Ambient's layers, a station's style). */
  layers?: (ctx: BaseAudioContext, cfg: import('../state').DipLoFiConfig) => void;
  /** v6: the station's piece ends (another station, another cable code): let go of its long-lived nodes. */
  teardown?: (ctx: BaseAudioContext) => void;
}

/** One 16th of a station-owned drum lane set (used only with the Auto drum pattern). */ // garage
export interface StationDrumStep { // garage
  ctx: BaseAudioContext; out: AudioNode; wet: AudioNode; buffers: NoiseBuffers; // garage
  time: number; six: number; step: number; tier: 1 | 2 | 3 | 4; bar: number; // garage
  dyn: number; jitter: number; fillBar: boolean; kit: DrumKitSpec; swing: number; // garage
  sidechain: (time: number, amount: number, dur: number) => void; // garage
} // garage

/** Opt-in station voices (see src/audio/stations/). */ // garage
export interface StationVoices { // garage
  drums?: (d: StationDrumStep) => void; // garage
  bass?: (ctx: BaseAudioContext, out: AudioNode, midi: number, time: number, dur: number, vel: number, glideFrom: number | undefined, step: number, six: number) => void; // garage
  reverseChop?: ( // garage
    ctx: BaseAudioContext, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, midi: number, time: number, dur: number, // garage
    vel: number, vowels: [Vowel, Vowel], pan: number // garage
  ) => void; // garage
} // garage

/** Hooks a station can supply to replace shared voices; anything left out falls back to the shared one. */ // chiptune
export interface ChipVoices { // chiptune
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
    // Lo-fi hip-hop study beats: lazy MPC-style 16th swing (~60 %), snares that land behind the beat,
    // rootless 7th/9th/11th voicings on worn keys (or hollow-body archtop guitar), physical upright
    // bass, and sparse mellow leads (vibes, muted trumpet, flute, archtop, piano).
    grid: 'lofiBap',
    kit: { kick: 'lofiDusty', snare: 'lofiDusty', hat: 'dusty', open: 'open', p: 'rim', q: 'wood', clapTail: 0.1 },
    swing: 0.2, humanize: 0.012, lateSnare: 0.014, form: 'song', fill: 'drop', riser: false, duck: 0.35, delayFeel: 'dotted',
    // Per lane (V4-25): hats at 57 %, the kick nearly straight at 53 %, the snare 14-19 ms late.
    laneSwing: { h: { mpc: 57 }, o: { mpc: 57 }, k: { mpc: 53 }, s: { mpc: 57 } },
    routing: route([0.05, 0, 0], [0, 0, 0.5], [0.22, 0.04, 0.5], [0.3, 0.22, 0.15], [0.5, 0.3, 0.2]),
    bass: { tones: ['upright', 'upright', 'sub'], lo: 'R.........r.....', hi: ['R......r..f.....', 'R.........r...a.'], legato: 0.9 },
    chords: [
      { mode: 'lofiKeys', min: 0, tones: ['rhodes', 'rhodes', 'piano', 'nylon'], pattern: ['X.........o.....', 'x......o......p.'] },
      { mode: 'pad', min: 0.74, pad: 'strings', attack: 1.4, bright: 0.32, gain: 0.28 },
    ],
    lead: {
      tones: ['vibes', 'mutedTrumpet', 'flute', 'piano', 'archtop'],
      trim: { vibes: 0.4, mutedTrumpet: 0, flute: -0.2, piano: 1.8, archtop: 0.2 },
      profile: { lo: 65, hi: 83, slots: [0, 2, 3, 6, 7, 8, 10, 11, 14], weights: [3, 1, 2, 3, 1, 2, 3, 1, 2], count: [2, 4], durs: [2, 3, 4, 6], leap: 0.15, space: 0.35 },
    },
    vocal: {
      profile: { lo: 58, hi: 72, slots: [0, 6, 8, 12], count: [1, 2], durs: [4, 6], chordOnly: true },
      stutter: 0.1, oohs: 0.65, vowels: [['oo', 'oh'], ['oh', 'oo'], ['oo', 'oo']], chopGain: 0.8,
    },
  },

  tropical: {
    // Sunny, chilled tropical house (V4 pre-launch): felt kick, off-beat bronze hats and a ganzá
    // shaker swung a touch (about 54 %), quiet finger snaps on 2 and 4, wooden marimba and steelpan
    // stabs, steel-string strums, warm grand piano chords. The lead is one hummable hook per chapter,
    // carried in the drops by a warm FM pluck (or marimba or steelpan) an octave up through dotted-
    // eighth echoes; pan flute and alto sax lead a few chapters and sing the breakdowns. Breakdowns
    // drop kick and bass; a silent beat, then the drop brings back the kick, a sine sub and the hook.
    // Gentle pumping (about 4 dB on the chords, under 1 dB on the lead); everything but bass and
    // drums high-passed near 100 Hz.
    grid: 'tropical',
    kit: { kick: 'soft', snare: 'tight', hat: 'closed', open: 'open', p: 'shaker', q: 'conga', clapTail: 0.28 },
    swing: 0.06, humanize: 0.005, lateSnare: 0, form: 'tropical', fill: 'toms', riser: true, duck: 0.45, delayFeel: 'dotted',
    laneSwing: { p: { mpc: 54 } },
    dropGap: true,
    delayBand: [1160, 0.33],
    routing: route([0.08, 0, 0], [0, 0, 0.72], [0.3, 0.12, 0.8], [0.32, 0.3, 0.2], [0.45, 0.35, 0.25]),
    bass: { tones: ['pluck', 'moog'], lo: 'R.....r...r.....', hi: ['R..r..o...r..r..', 'R..r..o...r..a..'], legato: 0.7, subInDrops: true },
    chords: [
      { mode: 'roll', min: 0, max: 0.65, tones: ['grand', 'steelGuitar'], pattern: ['X.......o.......', 'X.....o...o.....'], gain: 0.78 },
      { mode: 'pad', min: 0.2, pad: 'glass', attack: 0.35, gain: 0.32 },
      { mode: 'stabs', min: 0.48, tones: ['marimba', 'steelpan', 'steelGuitar'], pattern: ['x..x..x...x..x..', 'x..x..x..x..x.x.'], dur: 2, gain: 1.04 },
      { mode: 'roll', min: 0.72, tones: ['grand'], pattern: ['X..o..x...o..x..', 'X..o..x..o..x...'], gain: 0.56 },
    ],
    lead: {
      tones: ['tropicalPluck', 'marimba', 'steelpan', 'panflute', 'islandSax'],
      // Winds lead about 15 % of chapters (V4-07).
      weights: [9, 4, 4, 1.5, 1.5],
      dropTones: ['tropicalPluck', 'marimba', 'steelpan'],
      breakdownTones: ['panflute', 'islandSax', 'panflute', 'marimba'],
      dropOctave: true,
      breakdownGain: 0.8,
      trim: { panflute: -0.4, steelpan: -1.5, islandSax: 0.8, marimba: -1.8, tropicalPluck: 2 },
      profile: { lo: 64, hi: 79, slots: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], count: [4, 6], durs: [1, 2, 2, 3, 4], leap: 0.2, hook: [5, 9] },
    },
    vocal: {
      profile: { lo: 62, hi: 76, slots: [2, 6, 10, 14, 4, 12], count: [2, 3], durs: [2, 3], chordOnly: true },
      stutter: 0.22, oohs: 0.85, vowels: [['ah', 'oh'], ['eh', 'ah'], ['oh', 'ah']],
    },
    station: { out: tropicalOut },
    stepHook: tropicalStep,
  },

  indie: {
    // Melodic house: deep round four-on-the-floor, rolling bass between the kicks, warm reverb-washed
    // concert grand piano chords in intro/breakdown, hypnotic arp following the form, breathing pads,
    // and long builds with a snare roll.
    grid: 'melodicHouse',
    kit: { kick: 'house', snare: 'crisp', hat: 'closed', open: 'open', p: 'shaker', q: 'rim', clapTail: 0.45 },
    swing: 0.02, humanize: 0.003, lateSnare: 0, form: 'house', fill: 'snare', riser: true, duck: 0.8, delayFeel: 'dotted',
    routing: route([0.07, 0, 0], [0, 0, 0.85], [0.36, 0.2, 0.85], [0.4, 0.36, 0.3], [0.58, 0.42, 0.4]),
    bass: { tones: ['rolling'], lo: '..R...R...R...R.', hi: ['.rRr.rRr.rRr.rRr', '.rRr.rRr.rRr.oRa'], legato: 0.8 },
    chords: [
      { mode: 'housePad', min: 0, attack: 1.6, gain: 0.48 },
      { mode: 'roll', min: 0, max: 0.65, tones: ['grand'], pattern: ['X.......o.......', 'X.....o.......o.'], gain: 0.72 },
      { mode: 'houseArp', min: 0.52, pattern: ['XxoxXxoxXxoxXxox', 'Xxox.xoxXxoxXxo.'], dur: 1.7, gain: 1.55 },
    ],
    lead: {
      // Plucked, struck, or grand-piano melodic hook that opens up in the peaks; the arp carries the grooves.
      tones: ['pluck', 'grand', 'bell'],
      trim: { pluck: 1, grand: 0.4, bell: -2.6 },
      profile: { lo: 69, hi: 84, slots: [0, 3, 6, 8, 11, 14], count: [2, 3], durs: [2, 3, 4], space: 0.65 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 6, 10, 3, 12], count: [1, 3], durs: [3, 4, 8], chordOnly: true },
      stutter: 0.12, oohs: 0.45, vowels: [['oo', 'ah'], ['oh', 'oo'], ['ah', 'oh']],
    },
    buildRoll: true,
    leadFocus: 0.25,
    topHat: true,
  },

  stutter: {
    // Future bass / chillstep: half-time, punchy glide sub bass, acoustic grand piano intros/breakdowns
    // contrasting huge supersaw drop stacks that scoop, pump and wobble, and pitched vocal chops.
    grid: 'futureHalf',
    kit: { kick: 'punch', snare: 'big', hat: 'closed', open: 'open', p: 'rim', q: 'tomMid', clapTail: 0.75 },
    swing: 0, humanize: 0.003, lateSnare: 0, form: 'song', fill: 'none', riser: true, duck: 0.8, delayFeel: 'dotted',
    routing: route([0.12, 0, 0], [0, 0, 0.75], [0.3, 0.08, 0.85], [0.32, 0.3, 0.3], [0.42, 0.38, 0.35]),
    bass: { tones: ['glideSub'], lo: 'R...............', hi: ['R.........r.....', 'R......r..r.....'], legato: 1, glide: true, sustain: true },
    chords: [
      // Below 0.62 the 'future' layer plays expressive grand piano chords over a softly tucked pad.
      { mode: 'future', min: 0, max: 0.62, gain: 0.68 },
      { mode: 'future', min: 0.62, gain: 1 },
    ],
    lead: {
      tones: ['pluck', 'bell', 'saw', 'steelGuitar'], peakOctave: true,
      trim: { saw: -0.8, bell: -4.6, pluck: 5.5, steelGuitar: 1.2 },
      profile: { lo: 72, hi: 88, slots: [0, 3, 6, 8, 10, 11, 12, 14], weights: [3, 2, 3, 2, 2, 1, 2, 1], count: [3, 5], durs: [2, 2, 3, 4], space: 0.35, leap: 0.25 },
    },
    vocal: {
      profile: { lo: 64, hi: 81, slots: [0, 2, 3, 6, 8, 10, 11, 12, 14], count: [3, 6], durs: [1, 2, 2, 3, 4], leap: 0.3, space: 0.3 },
      stutter: 0.5, oohs: 0.85, vowels: [['ah', 'oo'], ['eh', 'ah'], ['oh', 'ee'], ['ee', 'ah'], ['ah', 'ah']],
      voice: playFutureChop,
    },
    hook: stutterStep,
  },

  synthwave: {
    // 80s night drive: rock backbeat -> 4/4 peaks, gated-reverb snare, driving 8th/16th octave bass,
    // chorus pads, FM crystal electric piano in intros/breakdowns, arps into dotted-8th echoes, and Neon Synth
    // (or Midnight Sax) leads.
    grid: 'neon',
    kit: { kick: 'punch', snare: 'neonGate', hat: 'closed', open: 'open', p: 'shaker', q: 'tomMid', clapTail: 0.15 },
    swing: 0, humanize: 0.002, lateSnare: 0, form: 'song', fill: 'neonToms', riser: true, duck: 0.6, delayFeel: 'dotted',
    routing: route([0.06, 0, 0], [0, 0, 0.62], [0.36, 0.2, 0.68], [0.38, 0.4, 0.2], [0.5, 0.3, 0.3]),
    bass: { tones: ['octave'], lo: ['R.r.r.r.R.r.r.o.', 'R.r.r.r.R.r.o.r.'], hi: ['Rorororororororo', 'RorororoRororora'], legato: 0.64 },
    chords: [
      { mode: 'neonPad', min: 0, attack: 0.35, bright: 0.55 },
      { mode: 'roll', min: 0, max: 0.6, tones: ['crystalEp'], pattern: ['X.......o.......', 'X.....o.......o.'], gain: 0.68 },
      { mode: 'arp', min: 0.4, max: 0.85, tones: ['pluck'], pattern: 'x.o.x.o.x.o.x.o.', order: 'up', octave: 12, dur: 1.6, gain: 0.55 },
      { mode: 'arp', min: 0.85, tones: ['pluck'], pattern: 'XxoxXxoxXxoxXxox', order: 'updown', octave: 12, dur: 1, gain: 0.5 },
    ],
    lead: {
      tones: ['neonSaw', 'neonBrass'], peakOctave: true,
      trim: { tenorSax: 1.5 },
      profile: { lo: 67, hi: 84, slots: [0, 4, 6, 8, 10, 12, 14], count: [2, 4], durs: [4, 6, 8], leap: 0.25 },
    },
    vocal: {
      profile: { lo: 60, hi: 72, slots: [0, 8], count: [1, 1], durs: [8], chordOnly: true },
      stutter: 0, oohs: 0.45, vowels: [['ah', 'ah'], ['oh', 'ah']], chopGain: 0.7,
    },
  },

  ambient: {
    // Weightless space ambient: nebula pedal drone and long brass/glass pads in a ~7 s deep-space
    // hall, smooth analog pulse arpeggio, distant reverb-drenched grand piano, choir and shimmer.
    grid: 'pulse',
    kit: { kick: 'deep', snare: 'brush', hat: 'tick', open: 'ride', p: 'wood', q: 'taiko', clapTail: 0.65 },
    swing: 0, humanize: 0.015, lateSnare: 0, form: 'drift', fill: 'none', riser: true, duck: 0.12, delayFeel: 'dotted',
    routing: route([0.38, 0.15, 0], [0.04, 0, 0], [0.5, 0.3, 0.06], [0.6, 0.5, 0.05], [0.62, 0.36, 0.05]),
    bass: { tones: ['sub'], lo: 'R...............', hi: 'R...............', legato: 1, glide: true, sustain: true },
    chords: [
      { mode: 'pad', min: 0, pad: 'spaceBrass', attack: 3.4, bright: 0.44, gain: 0.74 },
      // The pulse comes in with the Drums slider (V4-24): off by default.
      { mode: 'pulseArp', min: 0.34, drumsMin: 0.25, pattern: ['x.o.x.o.x.o.x.o.', 'x.o.x.o.x.o.x...'], order: 'updown', octave: 0, dur: 2.6, gain: 0.68 },
      { mode: 'pad', min: 0.6, pad: 'dark', attack: 4, octave: -12, bright: 0.32, gain: 0.48 },
      { mode: 'pad', min: 0.8, pad: 'glass', attack: 3, octave: 12, bright: 0.55, gain: 0.32 },
    ],
    lead: {
      // Sustained voices carry most chapters and every peak (the owner, 19 Dec 2026: the struck keys are
      // good for some parts but cannot lead all the time). 'sine' is the station's gliding voice
      // (stations/ambient.ts): it slides from note to note. The grand, glass and bell lead three chapters
      // in ten, and take half the breakdowns. No octave lift in the peaks: the line stays under A5.
      // One draw picks the lead whatever the weights, so the notes are unchanged; only the instrument moves.
      tones: ['spaceBrass', 'grand', 'glass', 'sine', 'bell'], weights: [3, 1, 1, 4, 1],
      dropTones: ['spaceBrass', 'sine'], breakdownTones: ['sine', 'glass', 'grand', 'spaceBrass'], noPeak2Lift: true,
      // Retrimmed for the sparser lines over ten-bar chords (V4-24).
      trim: { spaceBrass: -8.5, grand: 4.6, sine: -2.4, glass: 5.3, bell: 5 },   // sine: the gliding voice, matched 19 Dec 2026
      profile: { lo: 67, hi: 86, slots: [0, 4, 8, 12, 6, 10], weights: [4, 2, 3, 2, 1, 1], count: [1, 2], durs: [8, 10, 12], space: 0.7, leap: 0.3 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 8], count: [1, 1], durs: [12], chordOnly: true, space: 0.6 },
      stutter: 0, oohs: 0.35, vowels: [['oo', 'oh'], ['oh', 'oo'], ['ah', 'oo']], chopGain: 0.65, choirGain: 0.9,
    },
    extra: 'shimmer', shimmerRange: [74, 88],
    station: AMBIENT_HOOKS,
  },

  piano: {
    // A felt-muted upright (or concert grand), close-miked, sustain pedal down, open left-hand ostinato,
    // bowed acoustic chamber strings swelling gently at peaks, real wire brushes if Drums is raised.
    grid: 'none',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.2 },
    swing: 0, humanize: 0.014, lateSnare: 0, form: 'intimate', fill: 'none', riser: false, duck: 0, delayFeel: 'quarter',
    routing: route([0.1, 0, 0], [0.12, 0, 0], [0.3, 0, 0], [0.32, 0.03, 0], [0.6, 0.2, 0]),
    bass: { tones: ['feltBass'], lo: 'R...............', hi: 'R...............', legato: 1, sustain: true },
    chords: [
      { mode: 'felt', min: 0, gain: 0.8 },
      { mode: 'pad', min: 0.68, pad: 'strings', attack: 3.0, octave: -12, bright: 0.28, gain: 0.28 },
    ],
    lead: {
      tones: ['felt'], noPeak2Lift: true,
      profile: { lo: 60, hi: 79, slots: [0, 4, 6, 8, 12, 10, 14, 2], weights: [5, 3, 2, 4, 3, 1, 1, 1], count: [2, 4], durs: [3, 4, 6, 8], leap: 0.3 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 8], count: [1, 1], durs: [8], chordOnly: true },
      stutter: 0, oohs: 0.35, vowels: [['oo', 'oo'], ['oo', 'oh']], chopGain: 0.5, choirGain: 0.8,
    },
    rubato: 1,
    breathe: true,
  },

  bossa: {
    // Classic Rio acoustic bossa: wood-body nylon guitar (or warm electric piano), physical upright bass,
    // feathered felt surdo, granular ganzá shaker, brushes, subtone tenor sax / concert flute / vibes,
    // and an authentic acoustic bossa song form (never cuts drums to zero!).
    grid: 'bossaNova',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.1 },
    swing: 0, humanize: 0.008, lateSnare: 0, form: 'bossa', fill: 'none', riser: false, duck: 0, delayFeel: 'quarter',
    kickGain: 0.56, // the surdo cushions rather than thumps: 5 dB under the shared grid's soft kick (V4-21, M1)
    routing: route([0.12, 0, 0], [0.02, 0, 0], [0.2, 0.02, 0], [0.32, 0.1, 0], [0.42, 0.16, 0]),
    bass: { tones: ['upright'], lo: 'R...v..rR...v...', hi: ['R..vv..rR..vv..a', 'R..vv..rR..rv..a'], legato: 0.92 },
    chords: [
      { mode: 'pad', min: 0.73, pad: 'strings', attack: 1.5, bright: 0.28, gain: 0.26 },
    ],
    lead: {
      // Nylon, vibes and the warm piano lead ~70% of chapters, the flute and breathy tenor the rest (V4-22).
      tones: ['flute', 'tenorSax', 'vibes', 'nylon', 'grand'],
      weights: [1.6, 1.4, 2.5, 3, 1.8],
      trim: { flute: -0.4, tenorSax: 0, vibes: 0.5, nylon: 1.8, grand: 1.5 },
      // Sung: few, long notes with rests between, an eighth's anticipation into many chord changes, a chromatic neighbour now and then.
      profile: { lo: 67, hi: 84, slots: [0, 2, 3, 6, 8, 10, 11, 14, 5, 13], weights: [4, 1, 1.4, 1.6, 3.2, 1, 1.4, 1.2, 0.6, 0.6], count: [2, 4], durs: [4, 6, 8, 10], leap: 0.16, sung: { anticipate: 0.75, chromatic: 0.28 } },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 6, 10], count: [1, 2], durs: [4, 6, 8], chordOnly: true },
      stutter: 0, oohs: 0.62, vowels: [['oo', 'ah'], ['ah', 'oo'], ['oh', 'oo']], chopGain: 0.8,
    },
    stepHook: bossaStep,
    station: { tone: bossaTone },
  },

  dub: {
    grid: 'dub',
    kit: { kick: 'deep', snare: 'tight', hat: 'closed', open: 'open', p: 'shaker', q: 'rim', clapTail: 0.9 },
    swing: 0.04, humanize: 0.002, lateSnare: 0, form: 'dub', fill: 'none', riser: false, duck: 0.6, delayFeel: 'dotted',
    routing: route([0.1, 0.08, 0], [0, 0, 0.7], [0.45, 0.08, 0.55], [0.45, 0.7, 0.2], [0.75, 0.7, 0.3]),
    bass: { tones: ['sub'], lo: '..r...r...r...r.', hi: ['R.r...r.R.r...r.', 'R.r...r.R.r..r..'], legato: 0.8 },
    chords: [
      { mode: 'dubEcho', min: 0 },
      { mode: 'pad', min: 0.92, pad: 'dark', attack: 3, gain: 0.18 },
    ],
    lead: {
      tones: ['pluck'], gain: 1.3,
      profile: { lo: 62, hi: 74, slots: [3, 11, 14, 6], count: [1, 1], durs: [2], space: 0.9, chordOnly: true },
    },
    vocal: {
      profile: { lo: 56, hi: 68, slots: [14, 6], count: [1, 1], durs: [2], space: 0.9, chordOnly: true },
      stutter: 0, oohs: 2, vowels: [['oh', 'oo'], ['ah', 'oh']], chopGain: 0.8,
    },
  },

  liquid: {
    // 174 BPM rolling two-step breaks, modal bronze ride cymbal in drops, warm sub, lush grand piano
    // & electric piano chords, bowed acoustic strings, and authentic DnB drop/breakdown architecture.
    grid: 'liquid',
    kit: { kick: 'punch', snare: 'liquid', hat: 'closed', open: 'ride', p: 'shaker', q: 'tick', clapTail: 0.3 },
    swing: 0.05, humanize: 0.003, lateSnare: 0.002, form: 'dnb', fill: 'snare', riser: true, duck: 0.4, delayFeel: 'dotted',
    // The piano's notes are short at this tempo (all of the lead, most of the chords): dry keys, the hall does the rest.
    grandDry: true,
    routing: route([0.12, 0, 0], [0, 0, 0.4], [0.5, 0.18, 0.45], [0.44, 0.34, 0.2], [0.6, 0.42, 0.25]),
    bass: { tones: ['liquid'], lo: 'R.........r.....', hi: ['R.........r..f..', 'R.....o...r..a..'], legato: 0.96, glide: true },
    chords: [
      { mode: 'roll', min: 0, tones: ['grand', 'rhodes', 'grand'], pattern: ['X.........o.....', '......o...o.....'] },
      { mode: 'pad', min: 0.3, pad: 'liquidAir', attack: 0.9, bright: 0.55, gain: 0.58 },
      { mode: 'pad', min: 0.84, pad: 'strings', attack: 0.6, octave: 12, bright: 0.58, gain: 0.34 },
    ],
    lead: {
      tones: ['grand', 'vibes', 'bell', 'sine'], peakOctave: true,
      trim: { grand: 1.2, vibes: -0.5, bell: 0.8 },
      profile: { lo: 69, hi: 86, slots: [0, 3, 6, 8, 10, 11, 14, 4, 12], count: [2, 4], durs: [2, 3, 4, 6], space: 0.5 },
    },
    vocal: {
      profile: { lo: 62, hi: 77, slots: [0, 3, 6, 8, 11, 12], count: [2, 3], durs: [2, 4, 6], chordOnly: true },
      stutter: 0.25, oohs: 0.5, vowels: [['ah', 'oo'], ['oo', 'ah'], ['eh', 'oh']],
    },
  },

  garage: {
    // 2-step at 132 BPM with organic foley micro-percussion, deep sub + filtered reese,
    // reverb-drenched felt/grand piano & electric piano fragments, and reversed vocal swells.
    grid: 'twoStep',
    kit: { kick: 'deep', snare: 'tight', hat: 'closed', open: 'open', p: 'rim', q: 'shaker', clapTail: 0.75 },
    swing: 0.14, humanize: 0.006, lateSnare: 0, form: 'song', fill: 'none', riser: false, duck: 0.5, delayFeel: 'dotted',
    voices: GARAGE_VOICES,
    routing: route([0.16, 0.04, 0], [0, 0, 0.5], [0.5, 0.14, 0.5], [0.5, 0.4, 0.2], [0.75, 0.5, 0.25]),
    bass: { tones: ['sub'], lo: 'R...............', hi: ['R.........r.....', 'R......r..r...a.'], legato: 0.92, glide: true, sustain: true },
    chords: [
      { mode: 'pad', min: 0, pad: 'dark', attack: 0.6, bright: 0.42 },
      { mode: 'stabs', min: 0.48, tones: ['rhodes', 'piano', 'glass'], pattern: ['...x.....x......', '......x......x..'], dur: 2.2, gain: 0.68 },
    ],
    lead: {
      tones: ['piano', 'glass', 'sine', 'soft'],
      trim: { piano: 0.6 },
      profile: { lo: 72, hi: 86, slots: [3, 6, 7, 10, 11, 14], count: [1, 3], durs: [2, 3], space: 0.65 },
    },
    vocal: {
      profile: { lo: 62, hi: 81, slots: [0, 3, 6, 7, 10, 11, 14], count: [2, 4], durs: [2, 3, 5], leap: 0.35 },
      stutter: 0.35, oohs: 0.7, vowels: [['oo', 'ee'], ['ah', 'oo'], ['eh', 'oo'], ['oh', 'ah']], reverse: 0.55,
    },
  },

  zen: {
    // Pure acoustic meditative garden: paulownia-bodied koto, tube-resonant shakuhachi bamboo flute,
    // taiko drum, wooden mokugyo, temple bell, singing bowl, and water (zero synthetic glass pad!).
    grid: 'zen',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'taiko', q: 'wood', clapTail: 0.3 },
    swing: 0, humanize: 0.03, lateSnare: 0, form: 'garden', fill: 'none', riser: false, duck: 0, delayFeel: 'quarter',
    routing: route([0.4, 0.05, 0], [0.08, 0, 0], [0.45, 0.12, 0], [0.55, 0.22, 0], [0.7, 0.3, 0]),
    bass: { tones: ['sub'], lo: 'R...............', hi: 'R...............', legato: 1, sustain: true },
    chords: [
      { mode: 'roll', min: 0, tones: ['koto'], pattern: ['X...............', 'X.......o.......'] },
      { mode: 'broken', min: 0.45, tones: ['koto'], pattern: ['......2.....3...', '..........1...2.'] },
    ],
    lead: {
      tones: ['zenShaku', 'zenKoto'],
      trim: { zenShaku: -4.2, zenKoto: 3.2 },
      profile: { lo: 64, hi: 84, slots: [0, 4, 6, 8, 10, 12], weights: [4, 2, 1, 3, 1, 1], count: [1, 3], durs: [6, 8, 12], space: 0.65, leap: 0.3 },
    },
    vocal: {
      profile: { lo: 57, hi: 69, slots: [0], count: [1, 1], durs: [10], chordOnly: true },
      stutter: 0, oohs: 0.5, vowels: [['oo', 'oo'], ['oh', 'oo']], chopGain: 0.5,
    },
    garden: true, // zen
  },

  chiptune: {
    // Console-chip RPG overworld: two pulse channels, stepped triangle, LFSR noise, and heroic 8-bar A-A'-B-C themes.
    grid: 'chipQuest',
    kit: { kick: 'chip', snare: 'chip', hat: 'chip', open: 'open', p: 'wood', q: 'tomMid', clapTail: 0.2 },
    swing: 0, humanize: 0, lateSnare: 0, form: 'song', fill: 'toms', riser: false, duck: 0, delayFeel: 'dotted',
    routing: route([0.04, 0.02, 0], [0, 0, 0.04], [0.1, 0.2, 0.08], [0.1, 0.3, 0.04], [0.12, 0.26, 0.06]),
    bass: {
      tones: ['chip'],
      lo: ['R...f...R...f...', 'R...f...R.o.a...'],
      hi: ['R.R.f.R.o.f.R.a.', 'R.R.f.o.R.f.t.a.'],
      legato: 0.72,
    },
    chords: [
      { mode: 'chip', chip: 'arp', min: 0, max: 0.58, pattern: 'x...x.o.x...x.o.', order: 'updown', dur: 2.2, gain: 0.6 },
      { mode: 'chip', chip: 'arp', min: 0.58, pattern: ['x.o.x.o.x.o.x.o.', 'x.o.x.o.x.o.xox.'], order: 'updown', dur: 1.6, gain: 0.9 },
      { mode: 'chip', chip: 'frame', min: 0.66, pattern: ['x.....x.....x...', 'x.....x...x.....'], dur: 3, gain: 0.55 },
    ],
    lead: {
      tones: ['chipPulse25', 'chipPulse50', 'chipPulse12'],
      trim: { chipPulse50: -4.7, chipPulse12: 2 },
      profile: {
        lo: 67, hi: 84, slots: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], weights: [4, 2, 1, 3, 3, 4, 3, 1, 3, 2],
        count: [5, 8], durs: [3, 4, 4, 6, 8], space: 0.15, leap: 0.25, heroic: true,
      },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [0, 8, 4, 12], weights: [4, 3, 1, 1], count: [1, 2], durs: [6, 8], chordOnly: true },
      stutter: 0, oohs: 2, vowels: [['oo', 'ah']], chopGain: 1,
    },
    chip: CHIP_VOICES,
  },

  jazz: {
    grid: 'none',
    kit: { kick: 'soft', snare: 'brush', hat: 'closed', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.1 },
    swing: 0.24, humanize: 0.008, lateSnare: 0, form: 'jazz', fill: 'none', riser: false, duck: 0, delayFeel: 'triplet',
    routing: route([0.1, 0, 0], [0.03, 0, 0], [0.14, 0, 0], [0.17, 0, 0], [0.3, 0.04, 0]),
    bass: { tones: ['upright'], lo: 'R...............', hi: 'R...R...R...R...', legato: 0.9 },
    chords: [],
    lead: { tones: ['vibes'], profile: { lo: 62, hi: 84, slots: [0, 8], count: [0, 0], durs: [4] } },
    vocal: { profile: { lo: 55, hi: 72, slots: [0, 8], count: [0, 0], durs: [4], chordOnly: true }, stutter: 0, oohs: 2, vowels: [['oo', 'oh']] },
    station: { ownSectionFx: true },
    // v6: the combo's engine is its own chunk (stations/lazy.ts); the sequencer waits for it before a piece starts.
    combo: (s) => stationModule('jazz')?.jazzStep(s),
    comboOpening: (bars) => {
      const now = stationModule('jazz');
      if (now) return now.jazzOpening(bars);
      let inner: (() => boolean) | null | undefined;
      return () => {
        const m = stationModule('jazz');
        if (!m) return false;
        if (inner === undefined) inner = m.jazzOpening(bars);
        return inner ? inner() : true;
      };
    },
    chapterTempo: jazzChapterTempo,
  },

  downtempo: {
    // Slow trip-hop under suspense: heavy slow break, sliding mono sub, dark strings, celesta,
    // and smoky noir leads rotating across chapters (spring twang guitar, muted trumpet, warm electric piano).
    grid: 'noirBreak',
    kit: { kick: 'deep', snare: 'big', hat: 'closed', open: 'open', p: 'rim', q: 'shaker', clapTail: 0.2 },
    swing: 0.06, humanize: 0.006, lateSnare: 0.008, form: 'scene', fill: 'snare', riser: false, duck: 0.3, delayFeel: 'quarter',
    voices: DOWNTEMPO_VOICES,
    routing: route([0.1, 0, 0], [0, 0, 0.3], [0.42, 0.06, 0.22], [0.26, 0.2, 0.1], [0.7, 0.26, 0.12]),
    bass: { tones: ['sub'], lo: 'R...............', hi: ['R...............', 'R.......f.......'], legato: 1, glide: true, sustain: true },
    chords: [
      { mode: 'noir', noir: 'strings', min: 0, attack: 1.8, bright: 0.42, gain: 0.85 },
      { mode: 'noir', noir: 'celesta', min: 0.5, pattern: ['3.....2.....1...', '......2...3.....'], gain: 0.7 },
      { mode: 'noir', noir: 'stabs', min: 0.72, pattern: ['X.........x.....', 'X.....x.........'], gain: 0.7 },
    ],
    lead: {
      tones: ['noirTwang', 'noirTwang', 'mutedTrumpet', 'rhodes'],
      trim: { noirTwang: 1.5, mutedTrumpet: -1.8, rhodes: -4.2 },
      profile: { lo: 60, hi: 77, slots: [0, 3, 6, 8, 10, 11, 14], weights: [4, 2, 2, 3, 2, 1, 1], count: [2, 3], durs: [3, 4, 6, 8], space: 0.6, leap: 0.3 },
    },
    vocal: {
      profile: { lo: 55, hi: 67, slots: [0, 8], weights: [4, 1], count: [1, 1], durs: [12, 16], chordOnly: true, space: 0.75 },
      stutter: 0, oohs: 2, vowels: [['oo', 'ah'], ['ah', 'oo'], ['oh', 'oo']], chopGain: 1,
      voice: playNoirVoice,
    },
    station: DOWNTEMPO_HOOKS,
  },

  packout: { // packout
    // Fingerstyle steel-string guitar in a half-packed house; the station plays every part itself (stations/packout.ts). // packout
    grid: 'none', // packout
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'open', p: 'rim', q: 'shaker', clapTail: 0.1 }, // packout
    swing: 0.04, humanize: 0.006, lateSnare: 0, form: 'packout', fill: 'none', riser: false, duck: 0, delayFeel: 'dotted', // packout
    routing: route([0.12, 0, 0], [0.02, 0, 0], [0.2, 0.03, 0], [0.24, 0.07, 0], [0.42, 0.12, 0]), // packout
    bass: { tones: ['upright'], lo: 'R...............', hi: 'R.......R.......', legato: 0.9 }, // packout
    chords: [], // packout
    lead: { tones: ['steelGuitar'], profile: { lo: 64, hi: 79, slots: [0, 8], count: [0, 0], durs: [4] } }, // packout
    vocal: { profile: { lo: 55, hi: 67, slots: [0, 8], count: [0, 0], durs: [4], chordOnly: true }, stutter: 0, oohs: 2, vowels: [['oo', 'oo']] }, // packout
    station: { ownSectionFx: true }, // packout
    combo: (s) => stationModule('packout')?.packoutStep(s), // packout (v6: its own chunk, stations/lazy.ts)
  }, // packout

  chamber: { // v6
    // Neo-classical chamber music for long reading (stations/chamber.ts): bowed cello and viola swells on each
    // chord, felt-piano eighth-note arpeggios, a bowed bass on the roots, the viola (or, in the duo, the
    // cello) carrying the line. No drums; raise them and soft brushes come in, as on Felt Piano.
    grid: 'none',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.2 },
    swing: 0, humanize: 0.012, lateSnare: 0, form: 'intimate', fill: 'none', riser: false, duck: 0, delayFeel: 'quarter',
    routing: route([0.1, 0, 0], [0.3, 0, 0], [0.5, 0.02, 0], [0.52, 0.04, 0], [0.6, 0.12, 0]),
    bass: { tones: ['sub'], lo: '................', hi: '................', legato: 1 },
    chords: [],
    lead: {
      tones: ['viola'], noPeak2Lift: true,
      profile: { lo: 62, hi: 79, slots: [0, 4, 8, 12, 6, 10, 2, 14], weights: [5, 3, 4, 3, 1, 1, 1, 1], count: [1, 3], durs: [4, 6, 8, 12], leap: 0.22, space: 0.45 },
    },
    vocal: {
      profile: { lo: 57, hi: 72, slots: [0, 8], count: [0, 0], durs: [8], chordOnly: true },
      stutter: 0, oohs: 2, vowels: [['oo', 'oo']], chopGain: 0.5,
    },
    station: lazyHooks('chamber'),
    stepHook: lazyStep('chamber'),
  },

  desert: { // v6
    // Desert acoustic (stations/desert.ts): a double-course oud (or a clean desert guitar) plucked from
    // Karplus-Strong strings, a soft drone, a short canyon slapback, the bendir's dum and tek with Drums,
    // and a quiet breeze. Phrygian, with a Phrygian-dominant turn in some chapters.
    grid: 'station',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.1 },
    swing: 0.04, humanize: 0.006, lateSnare: 0, form: 'song', fill: 'none', riser: false, duck: 0, delayFeel: 'dotted',
    routing: route([0.14, 0, 0], [0.06, 0, 0], [0.36, 0.04, 0], [0.42, 0.08, 0], [0.5, 0.14, 0]),
    bass: { tones: ['upright'], lo: '................', hi: '................', legato: 1 },
    chords: [],
    lead: {
      tones: ['oud'],
      profile: { lo: 62, hi: 81, slots: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], weights: [4, 2, 2, 2, 3, 4, 2, 2, 3, 2], count: [3, 6], durs: [1, 2, 2, 3, 4, 6], leap: 0.18, space: 0.35 },
    },
    vocal: {
      profile: { lo: 57, hi: 69, slots: [0, 8], count: [0, 0], durs: [8], chordOnly: true },
      stutter: 0, oohs: 2, vowels: [['oo', 'oo']], chopGain: 0.5,
    },
    station: lazyHooks('desert'),
    stepHook: lazyStep('desert'),
  },

  amapiano: { // v6
    // Amapiano chill (stations/amapiano.ts): the pitched log drum is the bass, a feathered four-on-the-floor
    // kick and a swung shaker carry the drums, tremolo electric-piano ninths roll into each chord, and a
    // flute, vibes or electric piano line floats on top. The voices are the stock choir and chops.
    grid: 'station',
    kit: { kick: 'soft', snare: 'tight', hat: 'shaker', open: 'open', p: 'shaker', q: 'rim', clapTail: 0.2 },
    swing: 0.08, humanize: 0.004, lateSnare: 0, form: 'house', fill: 'none', riser: false, duck: 0.2, delayFeel: 'dotted',
    routing: route([0.08, 0, 0], [0.04, 0, 0.2], [0.3, 0.1, 0.25], [0.36, 0.26, 0.1], [0.5, 0.3, 0.15]),
    bass: { tones: ['sub'], lo: '................', hi: '................', legato: 1 },
    chords: [],
    lead: {
      tones: ['flute', 'vibes', 'rhodes'], weights: [3, 3, 2],
      trim: { flute: -0.5, vibes: 0.5, rhodes: 0 },
      profile: { lo: 67, hi: 84, slots: [0, 3, 6, 8, 10, 11, 14], weights: [3, 2, 3, 3, 2, 1, 2], count: [2, 4], durs: [2, 3, 4, 6], leap: 0.2, space: 0.55 },
    },
    vocal: {
      profile: { lo: 60, hi: 74, slots: [2, 6, 10, 14], count: [1, 2], durs: [2, 3, 4], chordOnly: true, space: 0.5 },
      stutter: 0.15, oohs: 0.8, vowels: [['oo', 'ah'], ['ah', 'oh'], ['oh', 'oo']], chopGain: 0.7,
    },
    station: lazyHooks('amapiano'),
    stepHook: lazyStep('amapiano'),
  },

  binaural: { // v6
    // Deep Focus (stations/binaural.ts): no melody, no rhythm, no section impacts. An amplitude-modulated
    // noise bed (on the Bass slider) and a binaural pair (on Chords): 140 Hz left, 147 Hz (alpha) or 154 Hz
    // (beta) right. Every change is a ramp of two seconds or more.
    grid: 'station',
    kit: { kick: 'soft', snare: 'brush', hat: 'shaker', open: 'ride', p: 'rim', q: 'wood', clapTail: 0.1 },
    swing: 0, humanize: 0, lateSnare: 0, form: 'drift', fill: 'none', riser: false, duck: 0, delayFeel: 'quarter',
    routing: route([0, 0, 0], [0, 0, 0], [0.04, 0, 0], [0, 0, 0], [0, 0, 0]),
    bass: { tones: ['sub'], lo: '................', hi: '................', legato: 1 },
    chords: [],
    lead: { tones: ['sine'], profile: { lo: 60, hi: 72, slots: [0, 8], count: [0, 0], durs: [4] } },
    vocal: { profile: { lo: 55, hi: 67, slots: [0, 8], count: [0, 0], durs: [4], chordOnly: true }, stutter: 0, oohs: 2, vowels: [['oo', 'oo']] },
    noLine: true,
    station: lazyHooks('binaural'),
    stepHook: lazyStep('binaural'),
  },
};
