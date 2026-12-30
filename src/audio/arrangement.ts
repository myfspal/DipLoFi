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
  relatedKeyIn,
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

export type FormId = 'song' | 'lofi' | 'house' | 'drift'
  | 'tropical' // tropical
  | 'packout' // packout
  | 'scene' // downtempo
  | 'bossa'
  | 'dnb'
  | 'dub'
  | 'intimate'
  | 'garden' // zen
  | 'caravan' // desert
  | 'jazz'; // jazz

/** Section lengths in seconds at Journey = 0.5; they are rounded to whole phrases. */
const FORMS: Record<FormId, Array<[SectionType, number]>> = {
  song: [
    ['intro', 13], ['grooveA', 28], ['build', 13], ['peak', 30], ['breakdown', 18],
    ['grooveB', 28], ['build2', 10], ['peak2', 36], ['outro', 12],
  ],
  lofi: [
    ['intro', 13], ['grooveA', 28], ['build', 13], ['peak', 30], ['breakdown', 18],
    ['grooveB', 28], ['build2', 10], ['peak2', 36], ['outro', 12],
  ],
  // tropical: the song form; its breakdown, intro and outro are its own (FORM_OVERRIDES).
  tropical: [
    ['intro', 13], ['grooveA', 28], ['build', 13], ['peak', 30], ['breakdown', 18],
    ['grooveB', 28], ['build2', 10], ['peak2', 36], ['outro', 12],
  ],
  house: [
    ['intro', 20], ['grooveA', 40], ['build', 20], ['peak', 52], ['breakdown', 28],
    ['grooveB', 32], ['build2', 16], ['peak2', 56], ['outro', 18],
  ],
  // Space Ambient: the grooves and peaks hold two of its 30-second phrases, the intro, breakdown and outro one (MUS-01).
  drift: [
    ['intro', 20], ['grooveA', 36], ['peak', 36], ['breakdown', 20], ['grooveB', 36], ['peak2', 40], ['outro', 20],
  ],
  // downtempo: a slow-burning scene. A long strings-and-sub intro, short tense builds, long peaks.
  scene: [
    ['intro', 36], ['grooveA', 40], ['build', 14], ['peak', 40], ['breakdown', 24],
    ['grooveB', 32], ['build2', 12], ['peak2', 44], ['outro', 20],
  ],
  // bossa: classic acoustic song form (guitar+shaker intro -> head -> chorus -> warm acoustic bridge -> head out).
  bossa: [
    ['intro', 14], ['grooveA', 30], ['peak', 34], ['breakdown', 20],
    ['grooveB', 30], ['peak2', 36], ['outro', 14],
  ],
  // dnb (Liquid DnB): atmospheric intro, tight tense build, long 32-bar rolling drops, lush piano/vocal breakdown.
  dnb: [
    ['intro', 18], ['build', 12], ['peak', 46], ['breakdown', 22],
    ['grooveB', 24], ['build2', 11], ['peak2', 52], ['outro', 14],
  ],
  // dub (Dub Techno): hypnotic continuous pulse with short subtractive kick-drop dub breaks.
  dub: [
    ['intro', 18], ['grooveA', 44], ['peak', 48], ['breakdown', 14],
    ['grooveB', 40], ['peak2', 52], ['outro', 16],
  ],
  // intimate (Felt Piano, Zen Garden): gentle organic density and space (ma) waves without EDM cutouts.
  intimate: [
    ['intro', 24], ['grooveA', 38], ['peak', 42], ['breakdown', 26],
    ['grooveB', 38], ['peak2', 44], ['outro', 24],
  ],
  // Zen Garden: the intimate form with room to settle; two of its 32-second phrases for each groove and peak (MUS-01).
  garden: [ // zen
    ['intro', 24], ['grooveA', 62], ['peak', 66], ['breakdown', 26], // zen
    ['grooveB', 62], ['peak2', 68], ['outro', 24], // zen
  ], // zen
  // Desert Acoustic: long hypnotic stretches (45-67 s) with a wide 16-bar breakdown valley, no choppy builds.
  caravan: [ // desert
    ['intro', 24], ['grooveA', 60], ['peak', 56], ['breakdown', 40], // desert
    ['grooveB', 60], ['peak2', 64], ['outro', 26], // desert
  ], // desert
  // packout: one guitar alone for two phrases, the band joins, a short lift, a peak, the "box count" breakdown, // packout
  // the band again, a second lift and peak, and the guitar alone to close. // packout
  packout: [ // packout
    ['intro', 22], ['grooveA', 32], ['build', 11], ['peak', 32], ['breakdown', 22], // packout
    ['grooveB', 28], ['build2', 11], ['peak2', 34], ['outro', 22], // packout
  ], // packout
  jazz: [], // jazz: counted in choruses, not seconds (jazzSections)
};

/**
 * Café Jazz (DP-7): a tune as a combo plays it, counted in choruses of the tune (`h` bars).
 *  - 32-bar tunes: the head in (the piano opens the first half, the lead takes the tune at the
 *    bridge), the lead's solo, the second soloist, half a chorus of fours and the head out from the
 *    bridge: 4 choruses, about 5 minutes at 100 BPM. At Journey 60% and up the fours and the head
 *    out are a whole chorus each: 5 choruses, about 6 and a half minutes.
 *  - Blues (12 bars): the head twice, two choruses for the lead (three at 60% and up), one for the
 *    second soloist, a chorus of fours, the head out twice. 8 or 9 choruses: about 4 minutes.
 *  - Ballads: the head, one chorus for the lead, the second soloist for half a chorus at 60% and
 *    up (the head then comes back at the bridge), the head out. About 3 choruses.
 * Section roles (stations/jazz.ts): intro and grooveA the head, build and peak the lead's solo,
 * grooveB the second soloist, peak2 the fours, outro the head out. A section may start mid-chorus:
 * the phrase position is counted from the top of the chapter.
 */
function jazzSections(h: number, slow: boolean, journey: number): Array<[SectionType, number]> {
  const half = h >= 16 && h % 2 === 0 ? h / 2 : h;
  const more = journey >= 0.6;
  if (h === 12) {
    if (slow) return [['intro', h], ['grooveA', h], ['build', h], ['grooveB', h], ['outro', h]];
    return [['intro', h], ['grooveA', h], ['build', 2 * h], ...(more ? [['peak', h] as [SectionType, number]] : []),
      ['grooveB', h], ['peak2', h], ['outro', 2 * h]];
  }
  if (slow) {
    return more
      ? [['intro', half], ['grooveA', h - half], ['build', h], ['grooveB', half], ['outro', h - half]]
      : [['intro', half], ['grooveA', h - half], ['build', h], ['outro', h]];
  }
  return more
    ? [['intro', half], ['grooveA', h - half], ['build', h], ['grooveB', h], ['peak2', h], ['outro', h]]
    : [['intro', half], ['grooveA', h - half], ['build', h], ['grooveB', h], ['peak2', half], ['outro', h - half]];
}

/** Default section intensity targets (0 = silent, 1 = everything the station has). */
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

/** Per-form target overrides so acoustic/dub/dnb genres never get forced into EDM cutouts. */
const FORM_OVERRIDES: Partial<Record<FormId, Partial<Record<SectionType, Partial<Intensities>>>>> = {
  // Lo-Fi Study (v6.0): keep bass and soft drums present in intro/breakdown/outro so the gap stays <= 5 dB for focus.
  lofi: {
    intro: { drums: 0.28, bass: 0.34, chords: 0.68, melody: 0.36, vocals: 0.22 },
    breakdown: { drums: 0.32, bass: 0.38, chords: 0.72, melody: 0.44, vocals: 0.45 },
    outro: { drums: 0.28, bass: 0.36, chords: 0.60, melody: 0.30, vocals: 0.22 },
  },
  // Tropical House (V4-09): the breakdown strips kick and bass and thins the pads, so the drop
  // (kick, a sine sub and the hook an octave up) lands about 3-4.5 dB above it, no more.
  tropical: {
    intro: { drums: 0.12, bass: 0.0, chords: 0.6, melody: 0.34, vocals: 0.24 },
    breakdown: { drums: 0.07, bass: 0.0, chords: 0.42, melody: 0.34, vocals: 0.24 },
    outro: { drums: 0.2, bass: 0.3, chords: 0.6, melody: 0.3, vocals: 0.24 },
  },
  packout: { // packout: the breakdown keeps a knock on a box (drums), the intro and outro a tune // packout
    intro: { drums: 0.1, bass: 0.0, chords: 0.6, melody: 0.42, vocals: 0.2 }, // packout
    breakdown: { drums: 0.44, bass: 0.1, chords: 0.6, melody: 0.5, vocals: 0.85 }, // packout
    outro: { drums: 0.3, bass: 0.36, chords: 0.6, melody: 0.38, vocals: 0.4 }, // packout
  }, // packout
  bossa: {
    intro: { drums: 0.28, bass: 0.24, chords: 0.68, melody: 0.32, vocals: 0.15 },
    breakdown: { drums: 0.36, bass: 0.58, chords: 0.74, melody: 0.55, vocals: 0.45 },
    outro: { drums: 0.28, bass: 0.36, chords: 0.6, melody: 0.34, vocals: 0.15 },
  },
  dnb: {
    intro: { drums: 0.24, bass: 0.15, chords: 0.62, melody: 0.34, vocals: 0.38 },
    build: { drums: 0.82, bass: 0.45, chords: 0.86, melody: 0.58, vocals: 0.68 },
    breakdown: { drums: 0.14, bass: 0.12, chords: 0.78, melody: 0.52, vocals: 0.86 },
  },
  dub: {
    intro: { drums: 0.38, bass: 0.35, chords: 0.62, melody: 0.2, vocals: 0.2 },
    breakdown: { drums: 0.32, bass: 0.48, chords: 0.88, melody: 0.5, vocals: 0.58 },
    outro: { drums: 0.32, bass: 0.42, chords: 0.58, melody: 0.2, vocals: 0.2 },
  },
  intimate: {
    intro: { drums: 0.18, bass: 0.26, chords: 0.56, melody: 0.36, vocals: 0.2 },
    breakdown: { drums: 0.16, bass: 0.32, chords: 0.58, melody: 0.44, vocals: 0.35 },
    peak: { drums: 0.78, bass: 0.86, chords: 0.92, melody: 0.94, vocals: 0.72 },
    peak2: { drums: 0.86, bass: 0.92, chords: 0.96, melody: 1.0, vocals: 0.78 },
  },
  garden: { // zen: the same levels as intimate
    intro: { drums: 0.18, bass: 0.26, chords: 0.56, melody: 0.36, vocals: 0.2 },
    breakdown: { drums: 0.16, bass: 0.32, chords: 0.58, melody: 0.44, vocals: 0.35 },
    peak: { drums: 0.78, bass: 0.86, chords: 0.92, melody: 0.94, vocals: 0.72 },
    peak2: { drums: 0.86, bass: 0.92, chords: 0.96, melody: 1.0, vocals: 0.78 },
  },
  caravan: { // desert: long hypnotic stretches with a warm chant-ready breakdown valley
    intro: { drums: 0.28, bass: 0.30, chords: 0.62, melody: 0.35, vocals: 0.55 },
    breakdown: { drums: 0.24, bass: 0.26, chords: 0.68, melody: 0.42, vocals: 0.92 },
    outro: { drums: 0.24, bass: 0.32, chords: 0.58, melody: 0.32, vocals: 0.45 },
  },
};

/** The "no journey" mix: where every layer sits when the listener wants a steady loop. */
const STEADY: Intensities = { drums: 0.62, bass: 0.72, chords: 0.72, melody: 0.58, vocals: 0.55 };

/** Overall section energy, used for visuals and transition decisions. */
export const SECTION_ENERGY: Record<SectionType, number> = {
  intro: 0.2, grooveA: 0.56, build: 0.74, peak: 1.0, breakdown: 0.22, grooveB: 0.68, build2: 0.8, peak2: 1.0, outro: 0.24,
};

/** How strongly sections differ from the steady mix, from the Journey slider. */
/** Journey below this is a true steady loop (DP-6): no section changes the layers, no fills, no breaks. */
export const STEADY_JOURNEY = 0.05;

export function journeyContrast(journey: number): number {
  if (journey < STEADY_JOURNEY) return 0;
  return Math.min(1, 0.14 + journey * 1.15);
}

/**
 * The section as the band is told it at Journey below 5%: every part of the form is a plain groove in
 * its own bank, so no station plays a build, a breakdown, a peak, an intro or an ending. The bar
 * count, the bank and the chords stay as they are.
 */
export function steadySection(section: Section, journey: number, form: FormId = 'song'): Section {
  if (journey >= STEADY_JOURNEY) return section;
  // A Café Jazz tune keeps its soloists, but no head-in wait, no fours and no ending.
  const type: SectionType = form === 'jazz' // jazz
    ? (section.type === 'intro' || section.type === 'outro' ? 'grooveA' : section.type === 'peak' || section.type === 'peak2' ? 'build' : section.type) // jazz
    : section.bank === 'A' ? 'grooveA' : 'grooveB';
  return type === section.type ? section : { ...section, type };
}

export function layerIntensities(
  type: SectionType, journey: number, energy: number, progress: number, form: FormId = 'song'
): Intensities {
  const contrast = journeyContrast(journey);
  const energyScale = 0.5 + energy * 0.62;
  const ramp = type === 'build' || type === 'build2' ? 0.84 + progress * 0.32 : type === 'outro' ? 1.08 - progress * 0.5 : 1;
  const override = FORM_OVERRIDES[form]?.[type];
  const out = {} as Intensities;
  for (const k of Object.keys(STEADY) as LayerName[]) {
    const baseTarget = override?.[k] ?? TARGETS[type][k];
    const v = STEADY[k] + (baseTarget * ramp - STEADY[k]) * contrast;
    out[k] = Math.max(0, Math.min(1, v * energyScale));
  }
  return out;
}

export function sectionEnergy(type: SectionType, journey: number, energy: number): number {
  const contrast = journeyContrast(journey);
  return Math.max(0, Math.min(1, (0.6 + (SECTION_ENERGY[type] - 0.6) * contrast) * (0.5 + energy * 0.62)));
}

/* -------------------------------------------------------------------------
 * Motifs — Antecedent (question) & Consequent (answer) Phrasing
 * ----------------------------------------------------------------------- */

export interface MotifNote {
  step: number;   // 0..15 inside the bar
  midi: number;
  dur: number;    // in 16ths
  vel: number;    // 0..1
  rank: number;   // 0..1 — played only when the layer intensity is at least this
}

/** One list of notes per bar of the phrase (or of two phrases: a heroic eight-bar theme over four-bar chords). */
export type Motif = MotifNote[][];

/** The motif's bar for a bar of a section: phrase by phrase, or across phrases when the motif is longer than one. */
export function motifBar(motif: Motif, phraseBars: number, barInSection: number): MotifNote[] {
  return (motif.length > phraseBars ? motif[barInSection % motif.length] : motif[barInSection % phraseBars]) ?? [];
}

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
  /** Heroic 8-bar A-A'-B-C contour (used for 8-Bit Quest RPG themes). */
  heroic?: boolean;
  /**
   * One short hook per chapter (Tropical House, V4-08): a 1- or 2-bar riff of `hook` [min, max]
   * notes repeated literally bar after bar, only every fourth bar turning it round (a question at
   * bar 4, an answer at bar 8). Both banks play the same hook.
   */
  hook?: [number, number];
  /**
   * Sung phrasing (Bossa Nova, V4-22): `anticipate` is the chance that a note on a chord change is
   * sung an eighth early (on the last step before it), `chromatic` the chance per bar of a lower
   * chromatic neighbour leaning into a note.
   */
  sung?: { anticipate: number; chromatic: number };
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
  const want = p.count[1] <= 0 ? 0 : sparse ? Math.max(1, Math.floor(p.count[0] / 2)) : rng.int(p.count[0], p.count[1]);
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

/** Creates a subtle melodic variation (A') of an existing cell so phrases develop instead of looping flatly. */
function varyCell(rng: SeededRng, base: Cell): Cell {
  const deltas = base.deltas.map((d, i) => (i === base.deltas.length - 1 ? d + rng.pick([-1, 1, 2]) : rng.chance(0.28) ? -d : d));
  const vels = base.vels.map((v) => Math.max(0.45, Math.min(1, v + rng.range(-0.08, 0.08))));
  return { steps: [...base.steps], deltas, durs: [...base.durs], vels, ranks: [...base.ranks] };
}

function realise(
  cell: Cell, chord: ChordStep, ladder: number[], anchor: number, p: MelodyProfile,
  cadence: 'none' | 'question' | 'answer' = 'none', rootKey = 0
): MotifNote[] {
  let idx = nearestChordIndex(ladder, chord.pcs, anchor);
  return cell.steps.map((step, i) => {
    // A bar with two chords: the second from the middle on.
    const ch = chord.half && step >= 8 ? chord.half : chord;
    if (i > 0) idx = Math.max(0, Math.min(ladder.length - 1, idx + cell.deltas[i]));
    const isLast = i === cell.steps.length - 1;
    const strong = step % 4 === 0 || isLast || p.chordOnly;
    if (strong) idx = nearestChordIndex(ladder, ch.pcs, ladder[idx]);
    // Phrase cadence shaping: antecedent ends on melodic tension (non-tonic chord tone or 2nd/5th),
    // consequent settles warmly home on the tonic or chord 3rd/root.
    if (isLast && cadence === 'question' && !p.chordOnly) {
      const pc = ((ladder[idx] % 12) + 12) % 12;
      if (pc === rootKey && idx + 1 < ladder.length) idx += 1;
    } else if (isLast && cadence === 'answer') {
      const homePcs = [ch.rootPc, ch.pcs[1] ?? ch.rootPc];
      idx = nearestChordIndex(ladder, homePcs, ladder[idx]);
    }
    return { step, midi: ladder[idx], dur: cell.durs[i], vel: cell.vels[i], rank: cell.ranks[i] };
  });
}

/**
 * Builds a phrase-long motif with genuine antecedent (question) -> consequent (answer)
 * phrasing. Rather than stamping the exact same bar four times, the first half opens a
 * musical question (lifting slightly and ending off the tonic), and the second half answers
 * with a developed variation (A' or B/C) that resolves warmly home.
 */
export function buildMotif(
  rng: SeededRng, prog: Progression, profile: MelodyProfile, melodyScale: readonly number[]
): Motif {
  const progBars = prog.chords.length * prog.barsPerChord;
  // A heroic theme is eight bars long. Over a four-bar progression (all of 8-Bit Quest's) it spans
  // two passes of the chords, so the motif is twice as long as the phrase (see `motifBar`).
  const phraseBars = profile.heroic && prog.barsPerChord === 1 && progBars === 4 ? 8 : progBars;
  const ladder = scaleLadder(prog.rootKey, melodyScale, profile.lo, profile.hi);
  const mid = (profile.lo + profile.hi) / 2;
  const a = makeCell(rng, profile);
  const aPrime = varyCell(rng, a);
  const b = makeCell(rng, profile);
  const c = profile.heroic ? makeCell(rng, profile) : varyCell(rng, b);
  const tail = makeCell(rng, profile, true);
  const anchorA = mid + rng.int(-3, 2);
  const anchorLift = Math.min(profile.hi - 2, anchorA + rng.int(2, 5));
  const anchorPeak = Math.min(profile.hi - 1, anchorLift + rng.int(2, 4));
  const anchorHome = Math.max(profile.lo + 2, anchorA - rng.int(0, 2));
  const space = profile.space ?? 0.5;
  const half = Math.max(1, Math.floor(phraseBars / 2));

  const layout: Array<[Cell | null, number, 'none' | 'question' | 'answer']> = [];
  if (prog.barsPerChord === 1) {
    for (let bar = 0; bar < phraseBars; bar++) {
      const pos = bar % 4;
      const isSecondHalf = bar >= half;
      if (profile.heroic && phraseBars >= 8) {
        // Heroic 8-bar RPG overworld theme: A - A' - B (lift) - question | A - A' - C (climax) - answer
        if (bar === 0 || bar === 4) layout.push([a, anchorA, 'none']);
        else if (bar === 1 || bar === 5) layout.push([aPrime, anchorLift, 'none']);
        else if (bar === 2) layout.push([b, anchorLift, 'none']);
        else if (bar === 3) layout.push([aPrime, anchorLift, 'question']);
        else if (bar === 6) layout.push([c, anchorPeak, 'none']);
        else layout.push([b, anchorHome, 'answer']);
      } else {
        if (pos === 0) layout.push([a, anchorA, 'none']);
        else if (pos === 1) layout.push([aPrime, isSecondHalf ? anchorLift : anchorA + 1, bar === half - 1 ? 'question' : 'none']);
        else if (pos === 2) layout.push([b, isSecondHalf ? anchorPeak : anchorLift, 'none']);
        else layout.push([isSecondHalf ? c : aPrime, isSecondHalf ? anchorHome : anchorLift, isSecondHalf ? 'answer' : 'question']);
      }
    }
  } else {
    // Chords longer than four bars (Dub Techno's eight) are sung in four-bar groups, so the second half of a
    // chord is not left empty every time (MUS-04).
    const group = Math.min(4, prog.barsPerChord);
    for (let bar = 0; bar < phraseBars; bar++) {
      const inChord = bar % group;
      const chordNo = Math.floor(bar / group) % 4;
      const isHalfEnd = bar === half - 1;
      const isPhraseEnd = bar === phraseBars - 1;
      const cad = isPhraseEnd ? 'answer' : isHalfEnd ? 'question' : 'none';
      if (inChord === 0) {
        const cell = chordNo === 0 ? a : chordNo === 1 ? aPrime : chordNo === 2 ? b : c;
        const anc = chordNo === 2 ? anchorPeak : chordNo === 1 ? anchorLift : chordNo === 3 ? anchorHome : anchorA;
        layout.push([cell, anc, cad]);
      } else if (inChord === 1) {
        layout.push(rng.chance(space) && !isPhraseEnd ? [null, 0, 'none'] : [tail, chordNo >= 2 ? anchorHome : anchorLift, cad]);
      } else {
        layout.push(inChord === 2 && !rng.chance(space) ? [aPrime, anchorA, cad] : [null, 0, 'none']);
      }
    }
  }

  const bars = layout.map(([cell, anchor, cad], bar) => {
    if (!cell) return [];
    const chord = prog.chords[Math.floor(bar / prog.barsPerChord) % prog.chords.length];
    const notes = realise(cell, chord, ladder, anchor, profile, cad, prog.rootKey);
    // Hold the concluding note of each question/answer half slightly longer so the melody breathes.
    if ((cad === 'question' || cad === 'answer') && notes.length > 0) {
      const last = notes[notes.length - 1];
      last.dur = Math.max(last.dur, Math.min(cad === 'answer' ? 8 : 5, 16 - last.step));
      last.rank = Math.min(last.rank, 0.22);
    }
    return notes;
  });
  if (profile.sung && prog.barsPerChord === 1) sing(rng, bars, prog, profile.sung);
  return bars;
}

/**
 * Sung phrasing over one-bar chords (V4-22): a note that lands on a chord change is often sung an
 * eighth early, tied over the change (the singer's anticipation), and now and then a note is
 * approached from a semitone below.
 */
function sing(rng: SeededRng, bars: MotifNote[][], prog: Progression, o: { anticipate: number; chromatic: number }): void {
  const n = bars.length;
  const chordOf = (bar: number): ChordStep => prog.chords[bar % prog.chords.length];
  // Mid-bar changes (a ii-V in one bar): the note on step 8 moves to step 7.
  for (let bar = 0; bar < n; bar++) {
    const notes = bars[bar];
    if (!chordOf(bar).half) continue;
    const on = notes.find((x) => x.step === 8);
    if (!on || notes.some((x) => x.step === 7) || !rng.chance(o.anticipate)) continue;
    for (const x of notes) if (x.step < 7 && x.step + x.dur > 7) x.dur = 7 - x.step;
    on.step = 7;
    on.dur += 1;
  }
  // Bar-line changes: the downbeat note moves to the last eighth of the bar before.
  for (let bar = 1; bar < n; bar++) {
    const here = bars[bar];
    const prev = bars[bar - 1];
    const prevChord = chordOf(bar - 1).half ?? chordOf(bar - 1);
    if (prevChord.label === chordOf(bar).label) continue;
    const on = here.find((x) => x.step === 0);
    if (!on || prev.some((x) => x.step >= 14) || !rng.chance(o.anticipate)) continue;
    here.splice(here.indexOf(on), 1);
    for (const x of prev) if (x.step + x.dur > 15) x.dur = Math.max(1, 15 - x.step);
    prev.push({ ...on, step: 15, dur: on.dur + 1, vel: Math.min(1, on.vel * 1.04) });
  }
  // A lower chromatic neighbour a step before a note, where there is room.
  for (const notes of bars) {
    notes.sort((a, b) => a.step - b.step);
    if (!rng.chance(o.chromatic)) continue;
    const room = notes.filter((x, i) => i > 0 && x.step >= 2 && x.step < 15 && notes[i - 1].step + Math.min(notes[i - 1].dur, 1) <= x.step - 1 && !notes.some((y) => y.step === x.step - 1));
    if (!room.length) continue;
    const t = rng.pick(room);
    const before = notes[notes.indexOf(t) - 1];
    if (before.step + before.dur > t.step - 1) before.dur = Math.max(1, t.step - 1 - before.step);
    notes.push({ step: t.step - 1, midi: t.midi - 1, dur: 1, vel: t.vel * 0.78, rank: t.rank });
    notes.sort((a, b) => a.step - b.step);
  }
}

/* -------------------------------------------------------------------------
 * Hooks (Tropical House): one riff per chapter, repeated literally
 * ----------------------------------------------------------------------- */

/** One-bar rhythm templates (16th slots) in the island-pop feel: tresillo pushes and off-beat answers. */
const HOOK_RHYTHMS: number[][] = [
  [0, 3, 6, 8, 10, 12, 14],
  [0, 2, 3, 6, 8, 11, 14],
  [0, 3, 6, 10, 12, 14],
  [2, 4, 6, 8, 11, 14],
  [0, 3, 6, 9, 12],
  [0, 2, 4, 7, 10, 12],
  [0, 3, 4, 6, 8, 10, 11, 14],
  [0, 6, 8, 11, 12, 14],
];

/** The chapter's hook: pitches and rhythm for each of its bars (1 or 2), fixed once. */
export interface Hook { bars: MotifNote[][] }

export function buildHook(rng: SeededRng, prog: Progression, profile: MelodyProfile, melodyScale: readonly number[]): Hook {
  const [nMin, nMax] = profile.hook ?? [5, 9];
  const length = rng.chance(0.6) ? 2 : 1;
  const ladder = scaleLadder(prog.rootKey, melodyScale, profile.lo, profile.hi);
  const want = rng.int(nMin, nMax);
  // Rhythm: one template, or a template and a sparser answer for a two-bar hook.
  const first = rng.pick(HOOK_RHYTHMS);
  const slots: number[] = [...first];
  if (length === 2) {
    const second = rng.pick(HOOK_RHYTHMS).filter((x) => x < 12);
    for (const x of second) slots.push(16 + x);
  }
  // Keep `want` notes, always the downbeat and the last one, dropping from the busiest places.
  while (slots.length > want) {
    const drop = rng.int(1, slots.length - 2);
    slots.splice(drop, 1);
  }
  while (slots.length < want && slots.length < length * 8) {
    const gaps = slots.map((x, i) => (slots[i + 1] ?? length * 16) - x);
    const at = gaps.indexOf(Math.max(...gaps));
    if (gaps[at] < 3) break;
    slots.splice(at + 1, 0, slots[at] + Math.floor(gaps[at] / 2));
  }
  // Pitch: start on a chord tone near the middle, move by scale steps with one leap, arch up and settle.
  const mid = (profile.lo + profile.hi) / 2;
  let idx = nearestChordIndex(ladder, prog.chords[0].pcs, mid + rng.int(-2, 2));
  const leapAt = rng.int(1, Math.max(1, slots.length - 2));
  const pitches: number[] = [];
  slots.forEach((sl, i) => {
    if (i > 0) {
      const up = i < slots.length * 0.55;
      const stepBy = i === leapAt ? (up ? rng.pick([2, 3]) : -rng.pick([2, 3])) : up ? rng.pick([1, 1, 0, -1, 2]) : rng.pick([-1, -1, 0, 1, -2]);
      idx = Math.max(0, Math.min(ladder.length - 1, idx + stepBy));
    }
    // Downbeats and the last note sit on a tone of the chord under them.
    const chord = prog.chords[Math.floor(sl / 16) % prog.chords.length];
    if (sl % 8 === 0 || i === slots.length - 1) idx = nearestChordIndex(ladder, chord.pcs, ladder[idx]);
    pitches.push(ladder[idx]);
  });
  const bars: MotifNote[][] = Array.from({ length }, () => []);
  slots.forEach((sl, i) => {
    const next = slots[i + 1] ?? length * 16;
    const gap = next - sl;
    const bar = Math.floor(sl / 16);
    bars[bar].push({
      step: sl % 16,
      midi: pitches[i],
      dur: Math.max(1, Math.min(gap, i === slots.length - 1 ? 4 : rng.pick([1, 2, 2, 3]))),
      vel: sl % 8 === 0 ? 0.95 : sl % 4 === 0 ? 0.84 : 0.74,
      // The hook's spine plays even when the lead is quiet; its pick-ups come in with the groove.
      rank: i === 0 || sl % 8 === 0 || i === slots.length - 1 ? 0.14 : 0.28 + (i % 3) * 0.06,
    });
  });
  return { bars };
}

/**
 * The hook laid over a phrase: the same notes every bar (or pair of bars), every fourth bar turned
 * round: its last notes lifted to a question (bar 4) or brought home to the tonic chord (bar 8).
 */
export function hookMotif(hook: Hook, prog: Progression, profile: MelodyProfile, melodyScale: readonly number[], phraseBars: number): Motif {
  const ladder = scaleLadder(prog.rootKey, melodyScale, profile.lo, profile.hi);
  const L = hook.bars.length;
  const motif: Motif = [];
  for (let bar = 0; bar < phraseBars; bar++) {
    const src = hook.bars[bar % L].map((n) => ({ ...n }));
    if (bar % 4 === 3 && src.length) {
      const answer = bar === phraseBars - 1;
      const chord = prog.chords[Math.floor(bar / prog.barsPerChord) % prog.chords.length];
      const last = src[src.length - 1];
      let i = ladder.indexOf(last.midi);
      if (i < 0) i = nearestChordIndex(ladder, chord.pcs, last.midi);
      if (answer) {
        // Home: the root or third of the chord, held.
        i = nearestChordIndex(ladder, [prog.rootKey % 12, chord.rootPc, chord.pcs[1] ?? chord.rootPc], ladder[Math.max(0, i - 1)]);
        last.dur = Math.max(last.dur, Math.min(6, 16 - last.step));
      } else {
        // A question: one scale step up from where the hook would have landed, off the tonic.
        i = Math.min(ladder.length - 1, i + 1);
        if (((ladder[i] % 12) + 12) % 12 === prog.rootKey % 12 && i + 1 < ladder.length) i++;
        last.dur = Math.max(last.dur, Math.min(4, 16 - last.step));
      }
      last.midi = ladder[i];
      last.rank = Math.min(last.rank, 0.2);
      // The note before the turn steps toward it.
      if (src.length >= 3) {
        const pre = src[src.length - 2];
        const pi = ladder.indexOf(pre.midi);
        if (pi >= 0) pre.midi = ladder[Math.max(0, Math.min(ladder.length - 1, pi + (ladder[i] > pre.midi ? 1 : -1)))];
      }
    }
    motif.push(src);
  }
  return motif;
}

/* -------------------------------------------------------------------------
 * Chapters
 * ----------------------------------------------------------------------- */

export interface ChapterSpec {
  form: FormId;
  lead: MelodyProfile;
  vocal: MelodyProfile;
  /** The chapter plays slower than the station's tempo (a Café Jazz ballad). */
  slow?: boolean;
  /** A bar or two of ringing silence in each sixteen (Felt Piano, V4-26). */
  breathe?: boolean;
  /** Zen Garden's Spa Calm chords and scale. */
  spa?: boolean;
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
  /** Bars of ringing silence (chapter bars; StyleSpec.breathe). */
  breaths?: Set<number>;
}

function chapterKey(seed: string, genre: GenreId, index: number, journey: number, spa = false): number {
  const h = harmonyFor(genre, spa);
  let key = new SeededRng(`${seed}:${genre}:key`).pick(h.keys);
  for (let i = 1; i <= index; i++) {
    const r = new SeededRng(`${seed}:${genre}:key:${i}`);
    if (r.chance(0.12 + journey * 0.6)) key = genre === 'packout' ? relatedKeyIn(key, r, h.keys) : relatedKey(key, r); // packout
  }
  return key;
}

export function buildChapter(
  seeds: ChapterSeeds, genre: GenreId, index: number, spec: ChapterSpec, bpm: number, journey: number
): Chapter {
  const chordRng = new SeededRng(`${seeds.chords}:${genre}:chapter:${index}`);
  const melodyRng = new SeededRng(`${seeds.melody}:${genre}:melody:${index}`);
  const drumsRng = new SeededRng(`${seeds.drums}:${genre}:drums:${index}`);
  const h = harmonyFor(genre, spec.spa);
  const key = chapterKey(seeds.chords, genre, index, journey, spec.spa);
  const tune = { seed: seeds.chords, index }; // jazz: both banks are one tune
  const progA = buildProgression(genre, key, 'A', chordRng, tune, spec.spa);
  const progB = buildProgression(genre, key, 'B', chordRng, tune, spec.spa);
  const phraseBars = progA.chords.length * progA.barsPerChord;
  const barSec = (60 / bpm) * 4;
  const phraseSec = phraseBars * barSec;
  const lengthScale = 1.55 - journey * 1.0;

  const sections: Section[] = [];
  let bar = 0;
  const plan: Array<[SectionType, number]> = spec.form === 'jazz' // jazz
    ? jazzSections(phraseBars, !!spec.slow, journey) // jazz
    : FORMS[spec.form].map(([type, seconds]): [SectionType, number] => {
      const phrases = (seconds * lengthScale) / phraseSec;
      // Space Ambient's phrases are over a minute (ten-bar chords, V4-24): a short intro or outro is half of one.
      if (genre === 'ambient' && phrases < 0.75 && phraseBars % 2 === 0) return [type, phraseBars / 2];
      return [type, Math.max(1, Math.round(phrases)) * phraseBars];
    });
  for (const [type, bars] of plan) {
    // Liquid DnB's second drop lands on a 16-bar boundary (V4-27): the lift before it grows to get there.
    if (spec.form === 'dnb' && type === 'peak2' && bar % 16 !== 0 && sections.length) {
      const pad = 16 - (bar % 16);
      sections[sections.length - 1].bars += pad;
      bar += pad;
    }
    const useB = type === 'breakdown' || type === 'grooveB' || type === 'build2';
    sections.push({ type, startBar: bar, bars, bank: useB ? 'B' : 'A', motif: useB ? 'B' : 'A' });
    bar += bars;
  }
  // Ringing silence (V4-26): the last bar of each sixteen, sometimes the last two, once the intro is over and
  // before the outro. Nothing new starts in them; what was played rings on under the pedal.
  let breaths: Set<number> | undefined;
  if (spec.breathe) {
    breaths = new Set();
    const br = new SeededRng(`${seeds.chords}:${genre}:breath:${index}`);
    const from = sections.find((x) => x.type !== 'intro')?.startBar ?? 0;
    const to = sections.find((x) => x.type === 'outro')?.startBar ?? bar;
    for (let b = from + 15; b < to - 1; b += 16) {
      breaths.add(b);
      if (br.chance(0.4)) breaths.add(b - 1);
    }
  }

  const melodyScale = SCALES[h.melodyScale ?? h.scale];
  // v6: over a bank-B progression in its own scale (Desert's Hijaz), the lead and vocal follow it when the spec asks
  const melB: readonly number[] = h.austereB?.lead && progB.scale.join() === SCALES[h.austereB.scale].join() ? SCALES[h.austereB.scale] : melodyScale;
  // A hook station (Tropical House) plays one riff per chapter in both banks.
  const hook = spec.lead.hook ? buildHook(melodyRng, progA, spec.lead, melodyScale) : null;
  return {
    index,
    key,
    progA,
    progB,
    phraseBars,
    sections,
    totalBars: bar,
    motifA: hook ? hookMotif(hook, progA, spec.lead, melodyScale, phraseBars) : buildMotif(melodyRng, progA, spec.lead, melodyScale),
    motifB: hook ? hookMotif(hook, progB, spec.lead, melodyScale, phraseBars) : buildMotif(melodyRng, progB, spec.lead, melB),
    vocalA: buildMotif(melodyRng, progA, spec.vocal, melodyScale),
    vocalB: buildMotif(melodyRng, progB, spec.vocal, melB),
    rng: chordRng,
    drumsRng,
    melodyRng,
    breaths,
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
