import { levelled, sing, type Onset, type Phrase, type Singer, type Take, type Vowel } from '../singer';
import { pick, placeIn } from './v6kit';

/**
 * Desert Acoustic — rare solo canyon cries (Path 1).
 *
 * Five original wordless syllabic cries written as scale steps above the chapter's key note,
 * so every phrase adapts to Phrygian and Hijaz chapters and follows the tempo deterministically
 * from the cable code.
 */

type Ctx = BaseAudioContext;
const SOLO_SR = 32000;

interface Cry { bars: number; build: (d: Steps) => Omit<Phrase, 'seconds'> }
interface Steps { o: number; r: number; t: number; f: number; v: number; x: number; s: number; low: number }

const syl = (at: number, dur: number, on: Onset, from: Vowel, to: Vowel, end?: 'm' | 'n' | 'cut') => ({ at, dur, on, from, to, end });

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

/** Deterministic solo cry number `nth` for this cable code. */
export function cryTake(seed: string, nth: number, keyPc: number, scale: readonly number[], barSec: number): Take & { bars: number } {
  const round = Math.floor(nth / CRIES.length);
  // Every song shuffles the five cries again. A song sings four at most, so the one it left out opens the next: a cry
  // is never followed by itself, not even from one song to the next.
  let order: number[] = [];
  for (let k = 0; k <= round; k++) {
    const opens = order[CRIES.length - 1];
    order = CRIES.map((_, i) => i).sort((a, b) => (a === opens ? -1 : b === opens ? 1 : pick(seed, k, a, 201) - pick(seed, k, b, 201)));
  }
  const which = order[nth % CRIES.length];
  const cry = CRIES[which];
  const root = placeIn(keyPc, 55);
  const has = (n: number): boolean => scale.includes(n);
  const steps: Steps = { o: 0, r: has(1) ? 1.12 : 2, t: has(4) ? 4 : 3, f: 5, v: 7, x: has(8) ? 8.1 : 9, s: 10, low: -5 };
  const k = Math.min(1.2, Math.max(0.86, barSec / 2.8));
  const singerNo = Math.floor(pick(seed, nth, 203) * 3);
  return {
    key: `cry:${which}:${root}:${has(4) ? 'h' : 'p'}:${singerNo}:${k.toFixed(3)}`,
    bars: cry.bars,
    *render(ctx) {
      const phrase = stretched(cry.build(steps), k, root, 13 * k);
      const who: Singer = { seed: 11 + singerNo * 7 + which, size: [1.13, 1.09, 1.16][singerNo], vibratoHz: [5.3, 5, 5.5][singerNo], jitter: 0.0045 };
      const raw = yield* sing(phrase, who, SOLO_SR);
      const out = yield* levelled(raw, SOLO_SR, 0.1);
      yield;
      return mono(ctx, out, SOLO_SR);
    },
  };
}
