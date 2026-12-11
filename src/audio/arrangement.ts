import type { GenreId } from '../state';
import { SeededRng } from './prng';
import {
  buildProgression,
  ChordStep,
  foldInto,
  harmonyFor,
  nearestChordIndex,
  Progression,
  relatedKey,
  scaleLadder,
  SCALES,
} from './theory';

/**
 * Macro-arrangement. v1 looped one 4-bar texture forever; here every station
 * plays an endless sequence of "chapters". A chapter is a full song form
 * (intro → groove → build → peak → breakdown → second groove → build → final
 * peak → outro) with its own progressions, motifs, instrument palette and —
 * often — a new, related key. Nothing repeats verbatim across chapters, but a
 * cable code still always yields the same journey.
 */

export type SectionType =
  | 'intro' | 'grooveA' | 'build' | 'peak' | 'breakdown' | 'grooveB' | 'build2' | 'peak2' | 'outro';

export type LayerName = 'drums' | 'bass' | 'chords' | 'melody' | 'vocals';
export type Intensities = Record<LayerName, number>;

export interface Section {
  type: SectionType;
  startBar: number;
  bars: number;
  bank: 'A' | 'B';
  motif: 'A' | 'B';
}

export type FormId = 'song' | 'house' | 'drift'
  | 'scene'; // downtempo

/** Section lengths in seconds at Journey = 0.5; they are rounded to whole phrases. */
const FORMS: Record<FormId, Array<[SectionType, number]>> = {
  song: [
    ['intro', 13], ['grooveA', 28], ['build', 13], ['peak', 30], ['breakdown', 18],
    ['grooveB', 28], ['build2', 10], ['peak2', 36], ['outro', 12],
  ],
  house: [
    ['intro', 20], ['grooveA', 40], ['build', 20], ['peak', 52], ['breakdown', 28],
    ['grooveB', 32], ['build2', 16], ['peak2', 56], ['outro', 18],
  ],
  drift: [
    ['intro', 32], ['grooveA', 44], ['peak', 52], ['breakdown', 36], ['grooveB', 44], ['peak2', 52], ['outro', 28],
  ],
  // downtempo: a slow-burning scene. A long strings-and-sub intro, short tense builds, long peaks.
  scene: [
    ['intro', 36], ['grooveA', 40], ['build', 14], ['peak', 40], ['breakdown', 24],
    ['grooveB', 32], ['build2', 12], ['peak2', 44], ['outro', 20],
  ],
};

/** What each section asks of each layer (0 = silent, 1 = everything the station has). */
const TARGETS: Record<SectionType, Intensities> = {
  intro: { drums: 0.12, bass: 0.0, chords: 0.52, melody: 0.28, vocals: 0.22 },
  grooveA: { drums: 0.62, bass: 0.72, chords: 0.7, melody: 0.52, vocals: 0.42 },
  build: { drums: 0.78, bass: 0.68, chords: 0.82, melody: 0.64, vocals: 0.58 },
  peak: { drums: 1.0, bass: 1.0, chords: 1.0, melody: 1.0, vocals: 1.0 },
  breakdown: { drums: 0.0, bass: 0.06, chords: 0.62, melody: 0.36, vocals: 0.82 },
  grooveB: { drums: 0.72, bass: 0.82, chords: 0.72, melody: 0.72, vocals: 0.56 },
  build2: { drums: 0.82, bass: 0.58, chords: 0.86, melody: 0.72, vocals: 0.68 },
  peak2: { drums: 1.0, bass: 1.0, chords: 1.0, melody: 1.0, vocals: 1.0 },
  outro: { drums: 0.18, bass: 0.28, chords: 0.52, melody: 0.25, vocals: 0.22 },
};

/** The "no journey" mix: where every layer sits when the listener wants a steady loop. */
const STEADY: Intensities = { drums: 0.62, bass: 0.72, chords: 0.72, melody: 0.58, vocals: 0.55 };

/** Overall section energy, used for visuals and transition decisions. */
export const SECTION_ENERGY: Record<SectionType, number> = {
  intro: 0.2, grooveA: 0.56, build: 0.74, peak: 1.0, breakdown: 0.22, grooveB: 0.68, build2: 0.8, peak2: 1.0, outro: 0.24,
};

/**
 * Layer intensities for a bar.
 * @param journey 0 = hold a steady groove, 1 = full dynamic range between sections
 * @param energy  0 = sparse and calm, 1 = dense and driving
 * @param progress 0..1 position inside the section (builds ramp up across it)
 */
/** How strongly sections differ from the steady mix, from the Journey slider. */
export function journeyContrast(journey: number): number {
  return Math.min(1, 0.14 + journey * 1.15);
}

export function layerIntensities(type: SectionType, journey: number, energy: number, progress: number): Intensities {
  const contrast = journeyContrast(journey);
  const energyScale = 0.5 + energy * 0.62;
  const ramp = type === 'build' || type === 'build2' ? 0.84 + progress * 0.32 : type === 'outro' ? 1.08 - progress * 0.5 : 1;
  const out = {} as Intensities;
  for (const k of Object.keys(STEADY) as LayerName[]) {
    const v = STEADY[k] + (TARGETS[type][k] * ramp - STEADY[k]) * contrast;
    out[k] = Math.max(0, Math.min(1, v * energyScale));
  }
  return out;
}

export function sectionEnergy(type: SectionType, journey: number, energy: number): number {
  const contrast = journeyContrast(journey);
  return Math.max(0, Math.min(1, (0.6 + (SECTION_ENERGY[type] - 0.6) * contrast) * (0.5 + energy * 0.62)));
}

/* -------------------------------------------------------------------------
 * Motifs
 * ----------------------------------------------------------------------- */

export interface MotifNote {
  step: number;   // 0..15 inside the bar
  midi: number;
  dur: number;    // in 16ths
  vel: number;    // 0..1
  rank: number;   // 0..1 — played only when the layer intensity is at least this
}

/** One list of notes per bar of the phrase. */
export type Motif = MotifNote[][];

export interface MelodyProfile {
  lo: number;
  hi: number;
  /** Candidate 16th slots and how likely each is to carry a note. */
  slots: number[];
  weights?: number[];
  /** Notes per one-bar cell [min, max]. */
  count: [number, number];
  durs: number[];
  /** Probability of a leap (a third or more) instead of a step. */
  leap?: number;
  /** Restrict every pitch to chord tones (vocal chops, bells). */
  chordOnly?: boolean;
  /** For 8-bar phrases: 0..1 chance that the "answer" bars stay empty. */
  space?: number;
}

interface Cell {
  steps: number[];
  deltas: number[];
  durs: number[];
  vels: number[];
  ranks: number[];
}

function makeCell(rng: SeededRng, p: MelodyProfile, sparse = false): Cell {
  const weights = p.weights ?? p.slots.map(() => 1);
  const pool = p.slots.map((s, i) => ({ s, w: weights[i] }));
  const want = sparse ? Math.max(1, Math.floor(p.count[0] / 2)) : rng.int(p.count[0], p.count[1]);
  const steps: number[] = [];
  while (steps.length < want && pool.length > 0) {
    const pick = rng.weighted(pool, pool.map((x) => x.w));
    steps.push(pick.s);
    pool.splice(pool.indexOf(pick), 1);
  }
  steps.sort((a, b) => a - b);
  const leap = p.leap ?? 0.15;
  const deltas = steps.map(() => (rng.chance(leap) ? rng.pick([-4, -3, 3, 4, 5]) : rng.pick([-2, -1, -1, 0, 1, 1, 2])));
  const durs = steps.map((s, i) => {
    const gap = (i < steps.length - 1 ? steps[i + 1] : 16) - s;
    return Math.max(1, Math.min(rng.pick(p.durs), gap));
  });
  const vels = steps.map((s) => (s % 4 === 0 ? rng.range(0.8, 1) : rng.range(0.55, 0.85)));
  const ranks = steps.map((s, i) => (i === 0 || s % 8 === 0 ? 0.18 : rng.range(0.3, 0.92)));
  return { steps, deltas, durs, vels, ranks };
}

function realise(cell: Cell, chord: ChordStep, ladder: number[], anchor: number, p: MelodyProfile): MotifNote[] {
  let idx = nearestChordIndex(ladder, chord.pcs, anchor);
  return cell.steps.map((step, i) => {
    if (i > 0) idx = Math.max(0, Math.min(ladder.length - 1, idx + cell.deltas[i]));
    const strong = step % 4 === 0 || i === cell.steps.length - 1 || p.chordOnly;
    if (strong) idx = nearestChordIndex(ladder, chord.pcs, ladder[idx]);
    return { step, midi: ladder[idx], dur: cell.durs[i], vel: cell.vels[i], rank: cell.ranks[i] };
  });
}

/**
 * Builds a phrase-long motif from two one-bar cells. The shape (rhythm +
 * contour) is reused across bars and re-fitted to each chord, so the listener
 * hears a recognisable idea developing — statement, repeat, contrast, return —
 * rather than random notes.
 */
export function buildMotif(
  rng: SeededRng, prog: Progression, profile: MelodyProfile, melodyScale: readonly number[]
): Motif {
  const phraseBars = prog.chords.length * prog.barsPerChord;
  const ladder = scaleLadder(prog.rootKey, melodyScale, profile.lo, profile.hi);
  const mid = (profile.lo + profile.hi) / 2;
  const a = makeCell(rng, profile);
  const b = makeCell(rng, profile);
  const tail = makeCell(rng, profile, true);
  const anchorA = mid + rng.int(-3, 3);
  const anchorB = mid + rng.int(1, 6);
  const space = profile.space ?? 0.5;

  const layout: Array<[Cell | null, number]> = [];
  if (prog.barsPerChord === 1) {
    for (let bar = 0; bar < phraseBars; bar++) {
      const pos = bar % 4;
      layout.push(pos === 2 ? [b, anchorB] : [a, anchorA]);
    }
  } else {
    for (let bar = 0; bar < phraseBars; bar++) {
      const inChord = bar % prog.barsPerChord;
      const chordNo = Math.floor(bar / prog.barsPerChord) % 4;
      if (inChord === 0) layout.push(chordNo === 2 ? [b, anchorB] : [a, anchorA]);
      else if (inChord === 1) layout.push(rng.chance(space) ? [null, 0] : [tail, anchorA]);
      else layout.push(inChord === 2 && !rng.chance(space) ? [a, anchorA] : [null, 0]);
    }
  }

  return layout.map(([cell, anchor], bar) => {
    if (!cell) return [];
    const chord = prog.chords[Math.floor(bar / prog.barsPerChord) % prog.chords.length];
    const notes = realise(cell, chord, ladder, anchor, profile);
    if (bar === phraseBars - 1 && notes.length > 1) {
      const last = notes[notes.length - 1];
      last.dur = Math.max(last.dur, Math.min(6, 16 - last.step));
      last.rank = 0.2;
    }
    return notes;
  });
}

/* -------------------------------------------------------------------------
 * Chapters
 * ----------------------------------------------------------------------- */

export interface ChapterSpec {
  form: FormId;
  lead: MelodyProfile;
  vocal: MelodyProfile;
}

export interface ChapterSeeds {
  chords: string;
  drums: string;
  melody: string;
}

export interface Chapter {
  index: number;
  key: number;
  progA: Progression;
  progB: Progression;
  phraseBars: number;
  sections: Section[];
  totalBars: number;
  motifA: Motif;
  motifB: Motif;
  vocalA: Motif;
  vocalB: Motif;
  /** Per-chapter random streams split by musical role so Lock & Mutate stays faithful. */
  rng: SeededRng;
  drumsRng: SeededRng;
  melodyRng: SeededRng;
}

function chapterKey(seed: string, genre: GenreId, index: number, journey: number): number {
  const h = harmonyFor(genre);
  let key = new SeededRng(`${seed}:${genre}:key`).pick(h.keys);
  for (let i = 1; i <= index; i++) {
    const r = new SeededRng(`${seed}:${genre}:key:${i}`);
    if (r.chance(0.12 + journey * 0.6)) key = relatedKey(key, r);
  }
  return key;
}

export function buildChapter(
  seeds: ChapterSeeds, genre: GenreId, index: number, spec: ChapterSpec, bpm: number, journey: number
): Chapter {
  const chordRng = new SeededRng(`${seeds.chords}:${genre}:chapter:${index}`);
  const melodyRng = new SeededRng(`${seeds.melody}:${genre}:melody:${index}`);
  const drumsRng = new SeededRng(`${seeds.drums}:${genre}:drums:${index}`);
  const h = harmonyFor(genre);
  const key = chapterKey(seeds.chords, genre, index, journey);
  const tune = { seed: seeds.chords, index }; // jazz: both banks are one tune
  const progA = buildProgression(genre, key, 'A', chordRng, tune);
  const progB = buildProgression(genre, key, 'B', chordRng, tune);
  const phraseBars = progA.chords.length * progA.barsPerChord;
  const barSec = (60 / bpm) * 4;
  const phraseSec = phraseBars * barSec;
  const lengthScale = 1.55 - journey * 1.0;

  const sections: Section[] = [];
  let bar = 0;
  for (const [type, seconds] of FORMS[spec.form]) {
    const phrases = Math.max(1, Math.round((seconds * lengthScale) / phraseSec));
    const bars = phrases * phraseBars;
    const useB = type === 'breakdown' || type === 'grooveB' || type === 'build2';
    sections.push({ type, startBar: bar, bars, bank: useB ? 'B' : 'A', motif: useB ? 'B' : 'A' });
    bar += bars;
  }

  const melodyScale = SCALES[h.melodyScale ?? h.scale];
  return {
    index,
    key,
    progA,
    progB,
    phraseBars,
    sections,
    totalBars: bar,
    motifA: buildMotif(melodyRng, progA, spec.lead, melodyScale),
    motifB: buildMotif(melodyRng, progB, spec.lead, melodyScale),
    vocalA: buildMotif(melodyRng, progA, spec.vocal, melodyScale),
    vocalB: buildMotif(melodyRng, progB, spec.vocal, melodyScale),
    rng: chordRng,
    drumsRng,
    melodyRng,
  };
}

export function sectionAt(chapter: Chapter, bar: number): Section {
  for (const s of chapter.sections) {
    if (bar < s.startBar + s.bars) return s;
  }
  return chapter.sections[chapter.sections.length - 1];
}

/** Bass helper: a chromatic or diatonic approach tone leading into the next root. */
export function approachNote(nextRoot: number, currentRoot: number): number {
  const target = foldInto(nextRoot, currentRoot - 6, currentRoot + 6);
  return target > currentRoot ? target - 1 : target + 1;
}
