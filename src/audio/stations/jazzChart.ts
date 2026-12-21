import { SeededRng } from '../prng';
import type { ChordStep, Progression } from '../theory';

/**
 * Café Jazz: the tune book.
 *
 * Every chapter is one tune, and the whole tune is one phrase of the arrangement, so a section is
 * always a whole number of choruses. Chapters alternate between a 32-bar AABA song form and a
 * 12-bar blues. The changes are jazz-standard language rather than loops: ii-V-I chains, I-vi-ii-V
 * and iii-VI-ii-V turnarounds, passing diminished chords, the backdoor iv-bVII7, tritone
 * substitutes, and two chords to the bar wherever the harmony moves that fast. A bar's second chord
 * is carried on ChordStep.half (beats 3 and 4).
 *
 * The B bank of a chapter (breakdown, second groove, second build) is the same tune in another key,
 * so the band really does change key between choruses; the last peak and the head out come home.
 */

export type JazzQuality =
  | 'M7' | 'M9' | '6' | '69'
  | 'm7' | 'm9' | 'm11' | 'm6'
  | '7' | '9' | '13' | '7b9' | '7alt' | '7#11'
  | 'm7b5' | 'dim7';

interface QualitySpec {
  /** Chord tones from the root (root, third, fifth, seventh/sixth). */
  tones: number[];
  /** Tensions a soloist may land on. */
  tensions: number[];
  /** Rootless voicings: A form built up from the third, B form built up from the seventh. */
  a: number[];
  b: number[];
  /** Chord scale for passing tones, from the root. */
  scale: number[];
  label: string;
}

const MAJOR = [0, 2, 4, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MIXO = [0, 2, 4, 5, 7, 9, 10];

export const QUALITIES: Record<JazzQuality, QualitySpec> = {
  M7: { tones: [0, 4, 7, 11], tensions: [14], a: [4, 7, 11, 14], b: [11, 14, 16, 19], scale: MAJOR, label: 'maj7' },
  M9: { tones: [0, 4, 7, 11], tensions: [14], a: [4, 7, 11, 14], b: [11, 14, 16, 19], scale: MAJOR, label: 'maj9' },
  '6': { tones: [0, 4, 7, 9], tensions: [14], a: [4, 7, 9, 14], b: [9, 14, 16, 19], scale: MAJOR, label: '6' },
  '69': { tones: [0, 4, 7, 9], tensions: [14], a: [4, 7, 9, 14], b: [9, 14, 16, 19], scale: MAJOR, label: '6/9' },
  m7: { tones: [0, 3, 7, 10], tensions: [14], a: [3, 7, 10, 14], b: [10, 14, 15, 19], scale: DORIAN, label: 'm7' },
  m9: { tones: [0, 3, 7, 10], tensions: [14], a: [3, 7, 10, 14], b: [10, 14, 15, 19], scale: DORIAN, label: 'm9' },
  m11: { tones: [0, 3, 7, 10], tensions: [14, 17], a: [3, 7, 10, 14], b: [10, 14, 15, 17], scale: DORIAN, label: 'm11' },
  m6: { tones: [0, 3, 7, 9], tensions: [14], a: [3, 7, 9, 14], b: [9, 14, 15, 19], scale: [0, 2, 3, 5, 7, 9, 11], label: 'm6' },
  '7': { tones: [0, 4, 7, 10], tensions: [14], a: [4, 7, 10, 14], b: [10, 14, 16, 19], scale: MIXO, label: '7' },
  '9': { tones: [0, 4, 7, 10], tensions: [14], a: [4, 7, 10, 14], b: [10, 14, 16, 19], scale: MIXO, label: '9' },
  '13': { tones: [0, 4, 7, 10], tensions: [14, 21], a: [4, 9, 10, 14], b: [10, 14, 16, 21], scale: MIXO, label: '13' },
  '7b9': { tones: [0, 4, 7, 10], tensions: [13], a: [4, 7, 10, 13], b: [10, 13, 16, 19], scale: [0, 1, 3, 4, 6, 7, 9, 10], label: '7♭9' },
  '7alt': { tones: [0, 4, 10], tensions: [15, 20], a: [4, 8, 10, 15], b: [10, 15, 16, 20], scale: [0, 1, 3, 4, 6, 8, 10], label: '7alt' },
  '7#11': { tones: [0, 4, 7, 10], tensions: [14, 18], a: [4, 6, 10, 14], b: [10, 14, 16, 18], scale: [0, 2, 4, 6, 7, 9, 10], label: '7♯11' },
  m7b5: { tones: [0, 3, 6, 10], tensions: [14], a: [3, 6, 10, 14], b: [10, 14, 15, 18], scale: [0, 2, 3, 5, 6, 8, 10], label: 'm7♭5' },
  dim7: { tones: [0, 3, 6, 9], tensions: [14], a: [3, 6, 9, 14], b: [9, 14, 15, 18], scale: [0, 2, 3, 5, 6, 8, 9, 11], label: '°7' },
};

/** What the band needs to know about a chord beyond its pitch classes. */
export interface JazzChordInfo {
  quality: JazzQuality;
  /** Pitch classes of the chord tones (root, 3rd, 5th, 7th). */
  tones: number[];
  /** Pitch classes a soloist may land on: chord tones plus tensions. */
  targets: number[];
  /** Pitch classes of the chord scale. */
  scale: number[];
}

const INFO = new WeakMap<ChordStep, JazzChordInfo>();

/** The jazz reading of a chord built by this module (undefined for any other chord). */
export function jazzInfo(chord: ChordStep): JazzChordInfo | undefined {
  return INFO.get(chord);
}

/** Flats, the way a horn player reads a chart. */
const NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

type Sym = [semi: number, quality: JazzQuality];
type Bar = Sym[];

/* ---------------------------------------------------------------------------
 * The book: 8-bar A sections and bridges, and 12-bar blues. Roman numerals as semitones from the key.
 * ------------------------------------------------------------------------- */

const I = 0, bII = 1, II = 2, bIII = 3, III = 4, IV = 5, sIV = 6, V = 7, bVI = 8, VI = 9, bVII = 10, VII = 11;

const A_SECTIONS: Bar[][] = [
  // I-vi-ii-V, then iii-VI-ii-V.
  [[[I, 'M7']], [[VI, 'm7']], [[II, 'm7']], [[V, '7']], [[III, 'm7']], [[VI, '7b9']], [[II, 'm7']], [[V, '13']]],
  // Two chords to the bar: the turnaround family, with IV and a passing diminished in the middle.
  [[[I, 'M7'], [VI, 'm7']], [[II, 'm7'], [V, '7']], [[III, 'm7'], [VI, '7b9']], [[II, 'm7'], [V, '7']],
    [[I, 'M7'], [I, '7']], [[IV, 'M7'], [sIV, 'dim7']], [[I, '69'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // Tonic, a ii-V up to IV, the minor iv with its backdoor bVII7, and a turnaround home.
  [[[I, 'M9']], [[I, 'M9']], [[V, 'm7']], [[I, '7']], [[IV, 'M7']], [[IV, 'm7'], [bVII, '9']], [[III, 'm7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // Starts on the ii, resolves, then a ii to its tritone-substitute dominant.
  [[[II, 'm9']], [[V, '13']], [[I, 'M9']], [[I, '69']], [[II, 'm7']], [[bII, '7#11']], [[I, 'M7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // Chromatic climb through passing diminished chords.
  [[[I, '69']], [[bII, 'dim7']], [[II, 'm7']], [[bIII, 'dim7']], [[III, 'm7']], [[VI, '7b9']], [[II, 'm9']], [[V, '7alt']]],
  // The minor iv and a backdoor home, then a ii-V a step down.
  [[[I, 'M7']], [[I, 'M7']], [[IV, 'm7']], [[bVII, '9']], [[I, 'M7']], [[bVII, 'm7'], [bIII, '7']], [[bVI, 'M7']], [[II, 'm7'], [V, '7']]],
  // Opens on the relative minor and finds the tonic, then a minor ii-V back to vi.
  [[[VI, 'm7']], [[II, 'm7'], [V, '7']], [[I, 'M7']], [[I, 'M7']], [[VII, 'm7b5'], [III, '7b9']], [[VI, 'm7']], [[II, 'm7']], [[V, '7']]],
  // Down a whole step: ii-V-I, then the same a tone lower.
  [[[II, 'm7']], [[V, '7']], [[I, 'M7']], [[I, 'M7']], [[bVII, 'm7']], [[bIII, '7']], [[bVI, 'M7']], [[II, 'm7'], [V, '7alt']]],
  // A bluesy tonic with its IV7, the turnaround through VI.
  [[[I, '69']], [[IV, '9']], [[I, '69']], [[VI, '7b9']], [[II, 'm7']], [[V, '13']], [[III, 'm7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // ii-V pairs climbing a step, then to IV and home.
  [[[II, 'm7'], [V, '7']], [[II, 'm7'], [V, '7']], [[III, 'm7'], [VI, '7']], [[III, 'm7'], [VI, '7']], [[V, 'm7'], [I, '7']], [[IV, 'M7'], [sIV, 'dim7']], [[I, '69'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // The tonic, then the lydian II7 hanging for two bars before the ii-V.
  [[[I, '69']], [[I, '69']], [[II, '7#11']], [[II, '7#11']], [[II, 'm7']], [[V, '7']], [[I, 'M7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // A minor ii-V to the relative minor, then the minor tonic and its IV7.
  [[[I, 'M7']], [[VII, 'm7b5'], [III, '7b9']], [[VI, 'm7']], [[I, 'm7'], [IV, '7']], [[IV, 'M7']], [[IV, 'm7'], [bVII, '9']], [[III, 'm7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
];

/** Bridges, each with the bar that leads into it (it replaces the last bar of the second A). */
const BRIDGES: Array<{ lead: Bar; bars: Bar[] }> = [
  // To IV, then the backdoor home.
  { lead: [[I, 'M7'], [I, '7']], bars: [[[IV, 'M7']], [[IV, 'M7']], [[IV, 'm7']], [[bVII, '9']], [[III, 'm7']], [[VI, '7b9']], [[II, 'm7']], [[V, '7']]] },
  // A ring of dominants, two bars each.
  { lead: [[I, 'M7'], [VII, 'm7b5']], bars: [[[III, '7']], [[III, '7']], [[VI, '7']], [[VI, '7']], [[II, '9']], [[II, '9']], [[II, 'm7']], [[V, '7alt']]] },
  // A ii-V to IV, then II7 and the ii-V home.
  { lead: [[I, '69']], bars: [[[V, 'm7']], [[I, '7']], [[IV, 'M7']], [[IV, 'M7']], [[VI, 'm7']], [[II, '7']], [[II, 'm7']], [[V, '7']]] },
  // Off to the flat third, then ii-Vs sliding down by half steps.
  { lead: [[I, 'M7'], [I, '7']], bars: [[[IV, 'm7']], [[bVII, '9']], [[bIII, 'M7']], [[bIII, 'M7']], [[bVI, 'm7']], [[bII, '9']], [[II, 'm7']], [[V, '7alt']]] },
  // To IV, its passing diminished, the iii-VI and the tritone home.
  { lead: [[I, 'M7'], [I, '7']], bars: [[[IV, 'M7']], [[sIV, 'dim7']], [[III, 'm7']], [[VI, '7b9']], [[II, 'm7']], [[bII, '7#11']], [[I, 'M7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]] },
  // In the relative minor.
  { lead: [[I, 'M7'], [III, '7b9']], bars: [[[VI, 'm7']], [[VI, 'm6']], [[VII, 'm7b5']], [[III, '7b9']], [[VI, 'm7']], [[II, '7']], [[II, 'm7']], [[V, '7alt']]] },
  // Up through IV to the flat sixth, then back by way of the flat-six minor.
  { lead: [[I, 'M7'], [VI, 'm7']], bars: [[[V, 'm7'], [I, '7']], [[IV, 'M7']], [[bVII, 'm7'], [bIII, '7']], [[bVI, 'M7']], [[bVI, 'm7'], [bII, '9']], [[III, 'm7'], [VI, '7b9']], [[II, 'm7']], [[V, '7alt']]] },
  // A gentle vamp on IV, then the long way home.
  { lead: [[I, '69']], bars: [[[IV, 'M7']], [[IV, 'M7']], [[III, 'm7']], [[VI, '7b9']], [[II, 'm9']], [[V, '13']], [[III, 'm7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]] },
];

/** Last two bars of the last A. */
const FINAL_ENDINGS: Bar[][] = [
  [[[II, 'm9'], [V, '7alt']], [[I, '69']]],
  [[[IV, 'm7'], [bVII, '9']], [[I, 'M9']]],
  [[[bVI, '7'], [bII, '7#11']], [[I, '69']]],
  [[[II, 'm9'], [bII, '7#11']], [[I, 'M9']]],
  [[[III, 'm7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
];

const BLUES: Bar[][] = [
  // The jazz blues.
  [[[I, '7']], [[IV, '7']], [[I, '7']], [[V, 'm7'], [I, '7']], [[IV, '7']], [[sIV, 'dim7']], [[I, '7']], [[III, 'm7'], [VI, '7b9']],
    [[II, 'm7']], [[V, '7']], [[I, '7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // The bebop blues: a quick IV, descending ii-Vs into the ii.
  [[[I, '7']], [[IV, '7'], [sIV, 'dim7']], [[I, '7']], [[V, 'm7'], [I, '7']], [[IV, '9']], [[IV, 'm7'], [bVII, '9']], [[III, 'm7']], [[bIII, 'm7'], [bVI, '7']],
    [[II, 'm7']], [[V, '7']], [[I, '7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  // Plain changes, with a tritone turnaround at the end.
  [[[I, '9']], [[IV, '9']], [[I, '9']], [[I, '7']], [[IV, '9']], [[IV, '9']], [[I, '9']], [[VI, '7b9']],
    [[II, 'm9']], [[V, '13']], [[I, '9'], [bIII, '7']], [[bVI, '7'], [bII, '7#11']]],
  // Minor blues.
  [[[I, 'm7']], [[IV, 'm7']], [[I, 'm7']], [[I, 'm6']], [[IV, 'm7']], [[IV, 'm9']], [[I, 'm7']], [[I, 'm6']],
    [[bVI, '7']], [[V, '7alt']], [[I, 'm6'], [bVI, '7']], [[II, 'm7b5'], [V, '7alt']]],
];

const BLUES_TURNAROUNDS: Bar[][] = [
  [[[I, '7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  [[[III, 'm7'], [VI, '7b9']], [[II, 'm7'], [V, '7']]],
  [[[I, '7'], [bIII, '7']], [[bVI, '7'], [bII, '7#11']]],
  [[[I, '7'], [VI, '7']], [[II, 'm7'], [bII, '7#11']]],
];

/** Major keys a jazz group calls most: F, B-flat, E-flat, C, G, A-flat, D. */
export const JAZZ_KEYS = [5, 10, 3, 0, 7, 8, 2];

/**
 * A shuffle bag over `n` items, deterministic from `seed`: item `i` of an endless sequence in which
 * every item comes once before any comes again, and no item comes twice in a row across a refill.
 */
function bagPick(seed: string, n: number, i: number): number {
  const perm = (epoch: number): number[] => {
    const r = new SeededRng(`${seed}:bag:${epoch}`);
    const p = Array.from({ length: n }, (_, k) => k);
    for (let k = n - 1; k > 0; k--) {
      const j = r.int(0, k);
      [p[k], p[j]] = [p[j], p[k]];
    }
    return p;
  };
  const epoch = Math.floor(i / n);
  const p = perm(epoch);
  if (epoch > 0 && n > 1 && p[0] === perm(epoch - 1)[n - 1]) [p[0], p[1]] = [p[1], p[0]];
  return p[i % n];
}

/**
 * The tune for one chapter: which form, which changes, and where the B bank modulates to. The A
 * sections, bridges, endings and blues come out of shuffle bags counted by tune (V4-15), so a long
 * session hears the whole book before a tune's changes come back, and never the same twice running.
 */
function composeChart(rng: SeededRng, blues: boolean, seed: string, ordinal: number): Bar[] {
  if (blues) {
    const pick = bagPick(`${seed}:jazz:blues`, BLUES.length, ordinal);
    const chart = BLUES[pick].map((bar) => bar.map((s) => [...s] as Sym));
    // The minor blues keeps its own ending; the others pick a turnaround.
    if (pick !== 3) chart.splice(10, 2, ...rng.pick(BLUES_TURNAROUNDS).map((bar) => bar.map((s) => [...s] as Sym)));
    return chart;
  }
  const copy = (bars: Bar[]): Bar[] => bars.map((bar) => bar.map((s) => [...s] as Sym));
  const a = copy(A_SECTIONS[bagPick(`${seed}:jazz:a`, A_SECTIONS.length, ordinal)]);
  const bridge = BRIDGES[bagPick(`${seed}:jazz:bridge`, BRIDGES.length, ordinal)];
  const a2 = copy(a);
  a2[7] = bridge.lead.map((s) => [...s] as Sym);
  a2[6] = [[II, 'm7'], [V, '7']];
  const a3 = copy(a);
  const end = FINAL_ENDINGS[bagPick(`${seed}:jazz:end`, FINAL_ENDINGS.length, ordinal)];
  a3[6] = end[0].map((s) => [...s] as Sym);
  a3[7] = end[1].map((s) => [...s] as Sym);
  // A tritone substitute here and there on a half-bar dominant that resolves down a fifth.
  for (const section of [a, a2, a3]) {
    for (const bar of section) {
      if (bar.length === 2 && bar[1][1] === '7' && rng.chance(0.18)) bar[1] = [(bar[1][0] + 6) % 12, '7#11'];
    }
  }
  return [...a, ...a2, ...copy(bridge.bars), ...a3];
}

function voicingFor(rootPc: number, q: JazzQuality, center: number): number[] {
  const spec = QUALITIES[q];
  const place = (shape: number[]): number[] => {
    let bottom = 48 + ((rootPc + shape[0]) % 12);
    while (bottom < 50) bottom += 12;
    while (bottom > 61) bottom -= 12;
    return shape.map((iv) => bottom + iv - shape[0]);
  };
  const mean = (v: number[]): number => v.reduce((s, n) => s + n, 0) / v.length;
  const a = place(spec.a);
  const b = place(spec.b);
  return Math.abs(mean(a) - center) <= Math.abs(mean(b) - center) ? a : b;
}

function chordStep(key: number, [semi, q]: Sym, center: number): ChordStep {
  const rootPc = (key + semi) % 12;
  const spec = QUALITIES[q];
  let rootMidi = 36 + rootPc;
  if (rootMidi > 45) rootMidi -= 12;
  const tones = spec.tones.map((iv) => (rootPc + iv) % 12);
  const targets = Array.from(new Set([...tones, ...spec.tensions.map((iv) => (rootPc + iv) % 12)]));
  const step: ChordStep = {
    rootMidi,
    rootPc,
    voicing: voicingFor(rootPc, q, center),
    pcs: targets,
    minor: spec.tones[1] === 3,
    label: `${NAMES[rootPc]}${spec.label}`,
    quality: q,
  };
  INFO.set(step, { quality: q, tones, targets, scale: spec.scale.map((iv) => (rootPc + iv) % 12) });
  return step;
}

/**
 * Builds a chapter's progression for Café Jazz: one ChordStep per bar (with `half` for a bar's
 * second chord). `tune` names the chapter, so both banks get the same tune; bank B is transposed.
 */
export function jazzProgression(rootKey: number, bank: 'A' | 'B', tune: { seed: string; index: number }): Progression {
  const rng = new SeededRng(`${tune.seed}:jazz:tune:${tune.index}`);
  // The first tune's form follows the cable code; after that the book alternates blues and song form.
  const first = new SeededRng(`${tune.seed}:jazz:form`).int(0, 1);
  const blues = (first + tune.index) % 2 === 1;
  // Tunes alternate between song form and blues: this is the how-manyth of its kind.
  const ordinal = Math.floor((tune.index + (blues ? 1 - first : first)) / 2);
  const chart = composeChart(rng, blues, tune.seed, ordinal);
  const shift = rng.pick([5, 2, 10, 1, 5, 7]);
  const key = bank === 'A' ? rootKey : (rootKey + shift) % 12;
  let center = 60;
  const chords = chart.map((bar) => {
    const first = chordStep(key, bar[0], center);
    center = first.voicing.reduce((s, n) => s + n, 0) / first.voicing.length;
    if (bar.length > 1) {
      first.half = chordStep(key, bar[1], center);
      center = first.half.voicing.reduce((s, n) => s + n, 0) / first.half.voicing.length;
    }
    center = Math.max(56, Math.min(64, center));
    return first;
  });
  return { rootKey: key, scale: [0, 2, 4, 5, 7, 9, 11], chords, barsPerChord: 1 };
}

/** True when a chapter's chart is a blues (12 bars); otherwise it is a 32-bar AABA tune. */
export const isBlues = (prog: Progression): boolean => prog.chords.length === 12;

/** Ballads: chapter 0 never, then about one chapter in three, never two in a row. */
export function balladChapter(seed: string, chapter: number): boolean {
  let prev = false;
  for (let c = 1; c <= chapter; c++) {
    const now: boolean = !prev && new SeededRng(`${seed}:jazz:ballad:${c}`).chance(0.32);
    if (c === chapter) return now;
    prev = now;
  }
  return false;
}

/**
 * Tempo factor for a chapter (StyleSpec.chapterTempo): a ballad plays at 60-78 BPM whatever the
 * slider says (V4-13), and always at most 85 % of the slider's tempo.
 */
export function jazzChapterTempo(seeds: { chords: string }, chapter: number, bpm = 100): number {
  if (!balladChapter(seeds.chords, chapter)) return 1;
  const target = new SeededRng(`${seeds.chords}:jazz:ballad:tempo:${chapter}`).range(60, 78);
  return Math.min(0.85, target / Math.max(40, bpm));
}
