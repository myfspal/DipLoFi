import { levelled, sing, type Onset, type Phrase, type Singer, type Take, type Vowel } from '../singer';
import { pick, placeIn } from './v6kit';

/**
 * What the singers sing: Desert Acoustic's solo cries and low chant, and Space Ambient's far-off voice.
 *
 * The melodies and syllables are our own; the syllables mean nothing in any language. Every choice comes from
 * the cable code (v6kit.pick), so a code always has the same singing. Phrases are written as steps above the
 * chapter's key note and bent to its scale, and their timing follows the tempo.
 */

type Ctx = BaseAudioContext;

const SOLO_SR = 32000;
const LOW_SR = 24000;

/** A cry written for a bar of 2.8 s. Pitches name the scale's steps, so it fits Phrygian and Hijaz chapters alike. */
interface Cry { bars: number; build: (d: Steps) => Omit<Phrase, 'seconds'> }
/** Semitones above the key note; `r` is a little sharp of the flat second, where a singer leans on it. */
interface Steps { o: number; r: number; t: number; f: number; v: number; x: number; s: number; low: number }

const syl = (at: number, dur: number, on: Onset, from: Vowel, to: Vowel, end?: 'm' | 'n' | 'cut') => ({ at, dur, on, from, to, end });

/** An accelerating shake between two notes. */
function shake(at: number, a: number, b: number, count: number, gap: number): { notes: Array<[number, number, number]>; end: number } {
  const notes: Array<[number, number, number]> = [];
  for (let i = 0; i < count; i++) {
    notes.push([at, i % 2 ? b : a, 60]);
    at += gap;
    gap *= 0.88;
  }
  return { notes, end: at };
}

const CRIES: readonly Cry[] = [
  // A long call from the fifth that comes home by the flat second.
  { bars: 4, build: ({ o, r, t, f, v, x }) => ({
    syllables: [syl(0.3, 3.35, 'h', 'E', 'a'), syl(3.7, 1.75, 'r', 'a', 'a'), syl(5.5, 4.2, 'n', 'A', 'o', 'n')],
    pitch: [[0, v - 2.8, 10], [0.28, v, 210], [2.25, x, 75], [2.42, v, 70], [2.6, f, 80], [2.76, v, 80], [3.15, f, 120], [3.66, t, 110], [4.65, f, 70], [4.8, t, 70], [5, r, 110], [5.45, f, 120], [5.85, t, 150], [6.25, r, 170], [7.45, o, 420]],
    effort: [[0, 0.3], [0.2, 0.42], [1.2, 0.72], [2.2, 0.86], [2.9, 0.74], [3.7, 0.7], [4.5, 0.78], [5.5, 0.72], [6.5, 0.66], [7.9, 0.5], [9.6, 0.18]],
    vibrato: [[0, 0], [1, 0], [1.9, 32], [2.3, 10], [3.7, 8], [4.5, 42], [4.7, 8], [6.3, 10], [7.9, 30], [9.1, 52], [9.7, 30]],
    breath: [[0, 0.5], [0.7, 0.25], [1.8, 0], [7.3, 0.1], [8.8, 0.6], [11, 0.8]],
  }) },
  // The high one: a crack into the flat seven, a shake, and a cut-off.
  { bars: 5, build: ({ o, r, t, f, v, x, s }) => {
    const sh = shake(3.3, x, v, 9, 0.2);
    return {
      syllables: [syl(0.3, 1.15, 'y', 'a', 'a'), syl(1.5, 3.7, '', 'a', 'E'), syl(5.3, 1.3, 'h', 'a', 'a', 'cut'), syl(7.05, 0.6, 'd', 'a', 'a'), syl(7.7, 0.65, 'r', 'E', 'E'), syl(8.4, 4.1, 'n', 'a', 'u')],
      pitch: [[0, f, 10], [0.28, v, 120], [1, s - 0.15, 260], [1.5, s, 60], [2.85, x, 150], ...sh.notes, [sh.end, f, 130], [5.28, v, 130], [5.9, x, 90], [6.05, v, 70], [6.25, s, 120], [7, f, 60], [7.35, t, 80], [7.66, f, 80], [8.05, r, 110], [8.4, t, 110], [8.9, r, 160], [10, o, 300], [11, o - 0.35, 200], [11.3, o, 300]],
      effort: [[0, 0.5], [0.2, 0.62], [1.1, 0.84], [1.7, 0.93], [2.9, 0.88], [4.3, 0.8], [5.1, 0.6], [5.4, 0.76], [6.4, 0.9], [6.7, 0.76], [7, 0.68], [8.1, 0.68], [8.8, 0.6], [10.3, 0.46], [12.5, 0.16]],
      vibrato: [[0, 0], [1.6, 0], [2.4, 46], [2.8, 12], [4.3, 8], [5.1, 30], [5.3, 0], [8.9, 8], [10.1, 34], [11.9, 56]],
      breath: [[0, 0.1], [8.3, 0.1], [10.3, 0.35], [12.3, 0.9]],
      cracks: [[1.51, 4.2, 0.085], [6.57, 6, 0.12], [5.3, 2.5, 0.06]],
    };
  } },
  // Low and close, climbing out of a hum and settling again.
  { bars: 4, build: ({ o, r, t, f, low, s }) => ({
    syllables: [syl(0.3, 2.3, 'm', 'o', 'A'), syl(2.7, 1, 'r', 'E', 'a'), syl(3.8, 4.7, 'w', 'a', 'u', 'm')],
    pitch: [[0, low, 10], [0.9, s - 12, 260], [1.65, o, 200], [2.4, r, 90], [2.68, o, 90], [3.25, t, 170], [3.75, f, 150], [4.25, t, 90], [4.42, f, 80], [4.62, t, 90], [4.9, r, 170], [6.2, o, 420]],
    effort: [[0, 0.4], [0.8, 0.5], [2.7, 0.58], [3.9, 0.68], [4.9, 0.58], [6.3, 0.45], [8.5, 0.14]],
    vibrato: [[0, 0], [1.3, 12], [3.9, 10], [5.3, 20], [6.9, 42], [8.3, 46]],
    breath: [[0, 0.6], [3.3, 0.35], [6.3, 0.5], [8.5, 1]],
  }) },
  // Two short calls thrown at the canyon, with room between them for the echo.
  { bars: 4, build: ({ o, r, t, f, v, x }) => ({
    syllables: [syl(0.3, 0.55, 'h', 'a', 'a'), syl(0.95, 1.5, 'y', 'a', 'A', 'cut'), syl(4, 0.5, 'h', 'E', 'E'), syl(4.6, 0.55, 'r', 'a', 'a'), syl(5.25, 3.6, 'n', 'a', 'o')],
    pitch: [[0, f - 1.5, 10], [0.28, f, 90], [0.9, v, 90], [1.7, x, 90], [1.85, v, 80], [2.2, v - 0.8, 160], [3.98, v, 60], [4.4, f, 90], [4.58, t, 70], [4.9, f, 70], [5.2, t, 90], [5.55, f, 80], [5.75, t, 80], [6.05, r, 150], [7.2, o, 360]],
    effort: [[0, 0.6], [0.4, 0.74], [1.1, 0.88], [2.3, 0.74], [3.9, 0.6], [4.6, 0.7], [5.4, 0.72], [6.6, 0.56], [8.8, 0.16]],
    vibrato: [[0, 0], [1.4, 6], [2.2, 30], [4, 0], [6.2, 12], [7.6, 44], [8.8, 54]],
    breath: [[0, 0.2], [4, 0.2], [6.6, 0.3], [8.8, 0.9]],
    cracks: [[0.96, 3.6, 0.07], [2.42, 4.5, 0.1]],
  }) },
  // One breath, almost straight, that sinks from the fourth like the sun going.
  { bars: 4, build: ({ o, r, t, f, v, low }) => ({
    syllables: [syl(0.4, 4.6, '', 'u', 'a'), syl(5.1, 1.3, 'm', 'a', 'E'), syl(6.5, 3, 'n', 'E', 'u', 'm')],
    pitch: [[0, f - 0.6, 10], [0.6, f, 500], [3.1, v, 110], [3.3, f, 110], [4.3, t, 420], [5.1, f, 120], [5.6, t, 110], [6, r, 160], [6.5, t, 110], [6.9, r, 200], [7.9, o, 420], [9, low + 5, 500]],
    effort: [[0, 0.3], [1.5, 0.56], [3.1, 0.72], [4.6, 0.62], [5.2, 0.66], [6.5, 0.6], [8, 0.42], [9.5, 0.12]],
    vibrato: [[0, 0], [2, 4], [3, 30], [3.4, 8], [4.6, 26], [6.8, 10], [8.4, 48], [9.4, 40]],
    breath: [[0, 0.8], [1.8, 0.35], [5, 0.2], [8, 0.5], [9.5, 1]],
  }) },
];

/** One line of the low chant: two bars, [beat, beats, onset, vowels, effort, steps from the key note, closes on a hum]. */
type Line = ReadonlyArray<readonly [number, number, Onset, Vowel, Vowel, number, 'o' | 'r' | 'u', boolean?]>;
const CHANTS: ReadonlyArray<readonly [Line, Line]> = [
  [
    [[0, 0.9, 'h', 'o', 'a', 1, 'o'], [1, 0.45, 'r', 'A', 'A', 0.72, 'o'], [1.5, 1.4, 'n', 'E', 'E', 0.86, 'r'], [3, 0.95, 'm', 'a', 'a', 0.96, 'o'], [4, 0.45, 'r', 'u', 'u', 0.74, 'o'], [4.5, 2.6, 'w', 'a', 'E', 0.92, 'o']],
    [[0, 0.9, 'h', 'o', 'a', 1, 'o'], [1, 0.45, 'r', 'A', 'A', 0.72, 'o'], [1.5, 1.4, 'n', 'E', 'E', 0.86, 'r'], [3, 0.95, 'm', 'a', 'a', 0.96, 'o'], [4, 0.45, 'r', 'u', 'u', 0.74, 'o'], [4.5, 3, 'w', 'e', 'o', 0.92, 'u', true]],
  ],
  [
    [[0, 1.4, 'd', 'u', 'o', 1, 'o'], [1.5, 0.45, 'n', 'A', 'A', 0.74, 'o'], [2, 1.8, 'h', 'a', 'a', 0.94, 'o'], [4, 0.45, 'm', 'E', 'E', 0.8, 'o'], [4.5, 0.45, 'r', 'a', 'a', 0.8, 'r'], [5, 2.4, 'n', 'o', 'u', 0.86, 'o', true]],
    [[0, 1.4, 'd', 'u', 'o', 1, 'o'], [1.5, 0.45, 'n', 'A', 'A', 0.74, 'o'], [2, 1.8, 'h', 'a', 'a', 0.94, 'r'], [4, 0.95, 'y', 'a', 'a', 0.92, 'o'], [5, 2.6, 'w', 'o', 'u', 0.84, 'u', true]],
  ],
];
/** Bars the low chant takes. */
export const CHANT_BARS = 4;

/** The low voices: three in the throat, three on the key note, three an octave up and one on the fifth. */
const CHOIR = [
  { up: 0, growl: 0.85, press: 0.12, ring: 0.4, level: 1, pan: -0.3 },
  { up: 0, growl: 0.75, press: 0.12, ring: 0.4, level: 0.95, pan: 0.36 },
  { up: 0, growl: 0.18, press: -0.3, ring: 0.1, level: 0.85, pan: -0.72 },
  { up: 0, growl: 0.15, press: -0.3, ring: 0.1, level: 0.85, pan: 0.78 },
  { up: 0, growl: 0.6, press: 0.05, ring: 0.3, level: 0.8, pan: 0.05 },
  { up: 0, growl: 0.2, press: -0.25, ring: 0.1, level: 0.7, pan: 0.2 },
  { up: 12, growl: 0.1, press: -0.3, ring: 0.1, level: 0.5, pan: -0.86 },
  { up: 12, growl: 0.1, press: -0.3, ring: 0.1, level: 0.62, pan: -0.1 },
  { up: 12, growl: 0.1, press: -0.3, ring: 0.1, level: 0.58, pan: 0.55 },
  { up: 7, growl: 0.1, press: -0.3, ring: 0.1, level: 0.55, pan: -0.5 },
] as const;

const intSeed = (seed: string, a: number, b = 0): number => Math.floor(pick(seed, a, b, 97) * 2147483647);

function stretched(p: Omit<Phrase, 'seconds'>, k: number, base: number, seconds: number): Phrase {
  const t = <P extends readonly [number, ...number[]]>(pts: readonly P[] | undefined): P[] | undefined => pts?.map(([at, ...rest]) => [at * k, ...rest] as unknown as P);
  return {
    seconds,
    syllables: p.syllables.map((s) => ({ ...s, at: s.at * k, dur: s.dur * k })),
    pitch: p.pitch.map(([at, m, g]) => [at * k, base + m, g] as [number, number, number]),
    effort: t(p.effort)!, vibrato: t(p.vibrato), breath: t(p.breath), cracks: t(p.cracks),
  };
}

function mono(ctx: Ctx, x: Float32Array<ArrayBuffer>, sr: number): AudioBuffer {
  const b = ctx.createBuffer(1, x.length, sr);
  b.copyToChannel(x, 0);
  return b;
}

/** The solo voice's cry number `nth` of this cable code. */
export function cryTake(seed: string, nth: number, keyPc: number, scale: readonly number[], barSec: number): Take & { bars: number } {
  // A shuffle-bag: every cry is heard once before any comes back.
  const round = Math.floor(nth / CRIES.length);
  const order = CRIES.map((_, i) => i).sort((a, b) => pick(seed, round, a, 201) - pick(seed, round, b, 201));
  const which = order[nth % CRIES.length];
  const cry = CRIES[which];
  const root = placeIn(keyPc, 55);
  const has = (n: number): boolean => scale.includes(n);
  const steps: Steps = { o: 0, r: has(1) ? 1.12 : 2, t: has(4) ? 4 : 3, f: 5, v: 7, x: has(8) ? 8.1 : 9, s: 10, low: -5 };
  const k = Math.min(1.2, Math.max(0.86, barSec / 2.8));
  const singerNo = Math.floor(pick(seed, round, 203) * 3);
  return {
    key: `cry:${which}:${root}:${has(4) ? 'h' : 'p'}:${singerNo}:${k.toFixed(3)}`,
    bars: cry.bars,
    *render(ctx) {
      const phrase = stretched(cry.build(steps), k, root, 13 * k);
      const who: Singer = { seed: 11 + singerNo * 7 + which, size: [1.13, 1.09, 1.16][singerNo], vibratoHz: [5.3, 5, 5.5][singerNo], jitter: 0.0045 };
      return mono(ctx, levelled(yield* sing(phrase, who, SOLO_SR), SOLO_SR, 0.1), SOLO_SR);
    },
  };
}

/** The low chant: four bars, two lines, locked to the beat. */
export function chantTake(seed: string, nth: number, keyPc: number, scale: readonly number[], barSec: number): Take {
  const which = Math.floor(pick(seed, 211) * 2 + nth) % CHANTS.length;
  const root = placeIn(keyPc, 36);
  const second = scale.includes(1) ? 1.1 : 2;
  const beat = barSec / 4;
  return {
    key: `chant:${which}:${root}:${second}:${beat.toFixed(3)}`,
    *render(ctx) {
      const seconds = CHANT_BARS * barSec + 0.6;
      const N = Math.floor(seconds * LOW_SR);
      const left = new Float32Array(N), right = new Float32Array(N);
      for (let i = 0; i < CHOIR.length; i++) {
        const m = CHOIR[i];
        const base = root + m.up;
        const p: Phrase = { seconds, syllables: [], pitch: [[0, base, 10]], effort: [[0, 0.3]], vibrato: [[0, 7]] };
        CHANTS[which].forEach((line, l) => {
          for (const [b, len, on, from, to, e, step, hum] of line) {
            const at = 0.14 + (l * 8 + b) * beat;
            const d = len * beat;
            p.syllables.push(syl(at, d, on, from, to, hum ? 'n' : undefined));
            p.pitch.push([at - 0.03, base + (step === 'r' ? second : step === 'u' ? -2 : 0), 75]);
            if (step === 'u') p.pitch.push([at + d * 0.45, base, 260]);
            p.effort.push([at - 0.02, e], [at + Math.min(0.3, d * 0.5), e * 0.93], [at + d - 0.13, e * 0.74], [at + d - 0.05, e * 0.45]);
          }
        });
        const s = intSeed('choir', i);
        const who: Singer = {
          seed: s, size: 0.94 + 0.12 * pick('choir', i, 1), vibratoHz: 4.6 + pick('choir', i, 2), jitter: 0.003 + 0.002 * pick('choir', i, 3),
          growl: m.growl, press: m.press, ring: m.ring, late: 0.045 * pick('choir', i, 4), cents: 18 * (pick('choir', i, 5) - 0.5),
        };
        const x = levelled(yield* sing(p, who, LOW_SR), LOW_SR, 0.042 * m.level, 1.6);
        yield;
        const a = ((m.pan + 1) * Math.PI) / 4, gl = Math.cos(a), gr = Math.sin(a);
        const lag = Math.round(Math.abs(m.pan) * 0.0007 * LOW_SR);
        const [near, far, gn, gf] = m.pan > 0 ? [right, left, gr, gl] : [left, right, gl, gr];
        for (let j = 0; j < N; j++) {
          near[j] += x[j] * gn;
          if (j >= lag) far[j] += x[j - lag] * gf;
        }
        yield;
      }
      const b = ctx.createBuffer(2, N, LOW_SR);
      b.copyToChannel(left, 0);
      b.copyToChannel(right, 1);
      return b;
    },
  };
}

/* --------------------------------------------------------------------------- Space Ambient */

/**
 * The voice far out: one held breath over one or two of the station's chords, no consonants to speak of, sliding
 * slowly between notes that belong to them. `chords` are pitch steps above the key note, two bars each.
 */
export function farVoiceTake(seed: string, slot: number, keyPc: number, chords: ReadonlyArray<readonly number[]>, barSec: number, lift: number): Take {
  const centre = 64 + lift;
  const notesOf = (steps: readonly number[]): number[] => {
    const all = new Set<number>();
    for (const s of steps) for (let m = placeIn((keyPc + s) % 12, 48); m <= 78; m += 12) if (Math.abs(m - centre) <= 8) all.add(m);
    return [...all].sort((a, b) => a - b);
  };
  const near = (from: number, pool: number[], want: number): number =>
    pool.reduce((best, m) => (Math.abs(m - (from + want)) < Math.abs(best - (from + want)) ? m : best), pool[0]);
  const r = (i: number): number => pick(seed, slot, i, 307);
  const first = notesOf(chords[0]);
  const a = near(centre, first, r(0) * 6 - 2);
  const b = near(a, first.filter((m) => m !== a), r(1) < 0.6 ? 3 : -3);
  const line = [a, b];
  if (chords[1]) {
    const next = notesOf(chords[1]);
    const c = near(b, next, r(2) < 0.5 ? -1 : -3);
    line.push(c, near(c, next.filter((m) => m !== c), -3));
  }
  const vowels = ([['u', 'a'], ['o', 'a'], ['u', 'o'], ['a', 'o']] as const)[Math.floor(r(3) * 4)];
  const singerNo = Math.floor(pick(seed, 311) * 3);
  return {
    key: `far:${line.join('.')}:${vowels.join('')}:${singerNo}:${slot % 7}:${barSec.toFixed(2)}`,
    *render(ctx) {
      const two = line.length > 2;
      const len = barSec * (two ? 4 : 2);
      const h = barSec * 2;
      const e = two ? len - 0.35 : len + 0.4;
      const p: Phrase = {
        seconds: e + 0.7,
        syllables: two
          ? [syl(0.5, h * 0.98, '', vowels[0], vowels[1]), syl(0.5 + h, e - h - 0.5, r(4) < 0.5 ? 'm' : 'w', vowels[1], 'u', 'm')]
          : [syl(0.5, e - 0.6, '', vowels[0], vowels[1], r(4) < 0.5 ? 'm' : undefined)],
        // Long slides: the voice leans off one note well before it finds the next.
        pitch: [[0, a - 0.7, 10], [0.45, a, 700], [h * (0.46 + 0.12 * r(5)), b, 620]],
        effort: [[0, 0.16], [0.5 + h * 0.3, 0.5], [h * 0.66, 0.58], [h, 0.42], ...(two ? [[h * 1.35, 0.56], [h * 1.6, 0.44]] as Array<[number, number]> : []), [e, 0.08]],
        vibrato: [[0, 0], [h * 0.3, 3], [h * 0.46, 22], [h * 0.6, 6], [h * 0.95, 30], ...(two ? [[h * 1.1, 5], [h * 1.7, 34]] as Array<[number, number]> : [])],
        breath: [[0, 1], [h * 0.35, 0.45], [h * 0.9, 0.55], [e, 1]],
        cracks: r(6) < 0.4 ? [[h * 0.47, 1.8, 0.14]] : undefined,
      };
      if (two) p.pitch.push([h + 0.35, line[2], 650], [h * 1.5, line[3], 800], [e - 0.9, line[3] - 0.5, 900]);
      const who: Singer = { seed: 41 + singerNo * 5 + (slot % 7), size: [1.14, 1.17, 1.1][singerNo], vibratoHz: 4.7, jitter: 0.004, press: -0.25 };
      const x = levelled(yield* sing(p, who, LOW_SR), LOW_SR, 0.1, 2.2);
      // It is never heard to begin or to stop: it is there, and then it is not.
      const from = 0.4 * LOW_SR, swell = 1.4 * LOW_SR, away = 1.3 * LOW_SR, last = e * LOW_SR;
      for (let i = 0; i < x.length; i++) x[i] *= Math.sin((Math.PI / 2) * Math.max(0, Math.min(1, (i - from) / swell, (last - i) / away))) ** 2;
      return mono(ctx, x, LOW_SR);
    },
  };
}
