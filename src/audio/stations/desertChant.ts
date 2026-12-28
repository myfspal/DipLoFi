import { levelled, sing, type Onset, type Phrase, type Singer, type Take, type Vowel } from '../singer';
import { pick, placeIn } from './v6kit';

/**
 * Desert Acoustic: the low group chant of Chants & Drone.
 *
 * A group of voices sings four bars, locked to the beat, around the chapter's key note. Four different groups,
 * seven rhythms and five melodies take turns. The syllables are our own and mean nothing in any language. Every song has a chant of its
 * own, made from the cable code.
 */

const LOW_SR = 24000;

const syl = (at: number, dur: number, on: Onset, from: Vowel, to: Vowel, end?: 'm' | 'n' | 'cut') => ({ at, dur, on, from, to, end });

/** Where a syllable sits: o key note, r the second, t the third, v the fifth below, u rising to the key note. */
type Step = 'o' | 'r' | 't' | 'v' | 'u';
/** One line: two bars of [beat, beats held, onset, vowel, vowel, effort, step, closes on a hum]. */
type Line = ReadonlyArray<readonly [number, number, Onset, Vowel, Vowel, number, Step, boolean?]>;
/** Rhythms for a line, as [beat, beats held]. */
const RHYTHMS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[0, 0.9], [1, 0.45], [1.5, 1.4], [3, 0.95], [4, 0.45], [4.5, 2.6]],
  [[0, 1.4], [1.5, 0.45], [2, 1.8], [4, 0.45], [4.5, 0.45], [5, 2.4]],
  [[0, 1.9], [2, 1.9], [4, 0.9], [5, 2.4]],
  [[0, 0.45], [0.5, 1.4], [2, 0.9], [3, 0.9], [4, 3]],
  [[0, 2.8], [3, 0.9], [4, 0.45], [4.5, 2.6]],
  [[0, 0.9], [1, 0.9], [2, 1.9], [4, 0.9], [5, 0.45], [5.5, 2]],
  [[0, 1.4], [1.5, 1.4], [3, 0.9], [4, 1.4], [5.5, 2]],
];
const OPENINGS: readonly Onset[] = ['h', 'd', 'w'];
const ONSETS: readonly Onset[] = ['r', 'n', 'm', 'h', 'w', 'd'];
const LONG: ReadonlyArray<readonly [Vowel, Vowel]> = [['o', 'a'], ['u', 'o'], ['a', 'E'], ['a', 'a'], ['o', 'u'], ['E', 'E'], ['e', 'o']];
const SHORT: readonly Vowel[] = ['A', 'u', 'E', 'a', 'o'];

/** Melodies: what the syllables between the first and the last do, cycled over them. */
const TUNES: ReadonlyArray<readonly Step[]> = [
  ['o', 'r', 'o'], // leans on the second
  ['r', 't', 'r'], // climbs and comes back
  ['o', 'v', 'o', 'r'], // drops to the fifth below
  ['o'], // one note, all in the words
  ['t', 'r', 'o'], // falls home
];

/** A list walked in steps that visit everything before anything comes back; `at` and the stride are the code's. */
const walk = (seed: string, salt: number, n: number, nth: number): number => {
  const order = Array.from({ length: n }, (_, i) => i);
  const round = Math.floor(nth / n);
  const bag = (k: number): number[] => [...order].sort((a, b) => pick(seed, k, a, salt) - pick(seed, k, b, salt));
  const now = bag(round);
  if (round > 0 && now[0] === bag(round - 1)[n - 1]) now.push(now.shift()!);
  return now[nth % n];
};

/**
 * The chant of a cable code's chant song number `nth`: a line, and the line again with a new ending. It always comes
 * home on a hum. `verse` counts its returns within the song: the first line stays, so it is known again, and the
 * second ends in another way.
 */
export function chantLines(seed: string, nth: number, verse = 0): readonly [Line, Line] {
  const r = (a: number, b = 0): number => pick(seed, nth, a, 401 + b);
  const of = <T>(list: readonly T[], x: number): T => list[Math.min(list.length - 1, Math.floor(x * list.length))];
  const rhythm = RHYTHMS[walk(seed, 211, RHYTHMS.length, nth)];
  const tune = TUNES[walk(seed, 213, TUNES.length, nth)];
  const line = (second: number): Line => {
    let last: Onset = '';
    return rhythm.map(([at, held], i) => {
      const end = i === rhythm.length - 1, own = second && i >= rhythm.length - 3 ? 50 * (1 + verse) : 0; // its own ending
      const on = of((i ? ONSETS : OPENINGS).filter((o) => o !== last), r(10 + i + own));
      last = on;
      const long = held > 0.6;
      const [from, to] = long ? of(LONG, r(30 + i + own)) : [of(SHORT, r(30 + i + own)), 'a' as Vowel];
      const step: Step = end ? (second && r(3 + own) < 0.6 ? 'u' : 'o') : i === 0 ? 'o' : own ? of(tune, r(5 + i + own)) : tune[(i - 1) % tune.length];
      return [at, held, on, from, long ? to : from, i === 0 ? 1 : long ? 0.92 : 0.76, step, end && second === 1] as const;
    });
  };
  return [line(0), line(1)];
}

/** Bars the low chant takes. */
export const CHANT_BARS = 4;

interface Chanter { up: number; growl: number; press: number; ring: number; level: number; pan: number; /** Sings only the second line. */ answers?: boolean }
const soft = (up: number, level: number, pan: number, answers = false): Chanter => ({ up, growl: 0.12, press: -0.3, ring: 0.1, level, pan, answers });
const throat = (level: number, pan: number, answers = false): Chanter => ({ up: 0, growl: 0.8, press: 0.12, ring: 0.4, level, pan, answers });

/** Who sings: another group for every song. */
const GROUPS: ReadonlyArray<readonly Chanter[]> = [
  // The full circle: throat singers, men on the key note, some an octave up and one on the fifth.
  [throat(1, -0.3), throat(0.95, 0.36), soft(0, 0.85, -0.72), soft(0, 0.85, 0.78), { ...throat(0.8, 0.05), growl: 0.6 }, soft(0, 0.7, 0.2), soft(12, 0.5, -0.86), soft(12, 0.62, -0.1), soft(12, 0.58, 0.55), soft(7, 0.55, -0.5)],
  // A leader sings the line; the others answer with it.
  [{ up: 0, growl: 0.3, press: 0.1, ring: 0.5, level: 1.9, pan: -0.08 }, throat(1, 0.4, true), throat(0.9, -0.45, true), soft(0, 0.95, -0.75, true), soft(0, 0.95, 0.75, true), soft(12, 0.65, -0.3, true), soft(12, 0.6, 0.6, true), soft(7, 0.55, 0.15, true)],
  // Soft men in octaves, no throat at all: closer to a prayer.
  [soft(0, 1.15, -0.2), soft(0, 1.1, 0.3), soft(0, 0.95, -0.7), soft(0, 0.95, 0.75), soft(12, 0.95, -0.45), soft(12, 0.95, 0.5), soft(12, 0.8, 0), soft(7, 0.6, 0.15)],
  // Three throat singers and one high, thin line above them.
  [throat(1.3, -0.4), throat(1.25, 0.4), { ...throat(1.15, 0), growl: 0.95 }, soft(12, 0.85, 0.12), soft(19, 0.4, -0.25)],
];

const intSeed = (seed: string, a: number, b = 0): number => Math.floor(pick(seed, a, b, 97) * 2147483647);

/** The low chant: four bars, two lines, locked to the beat. */
export function chantTake(seed: string, nth: number, verse: number, keyPc: number, scale: readonly number[], barSec: number): Take & { bars: number } {
  const lines = chantLines(seed, nth, verse);
  const group = GROUPS[walk(seed, 215, GROUPS.length, nth)];
  const third = scale.includes(4) ? 4 : 3;
  const root = placeIn(keyPc, 36);
  const second = scale.includes(1) ? 1.1 : 2;
  const beat = barSec / 4;
  return {
    key: `chant:${seed}:${nth}.${verse}:${root}:${second}:${third}:${beat.toFixed(3)}`,
    bars: CHANT_BARS,
    *render(ctx) {
      const seconds = CHANT_BARS * barSec + 0.6;
      const N = Math.floor(seconds * LOW_SR);
      const left = new Float32Array(N), right = new Float32Array(N);
      // Groups of different sizes come out about as loud.
      const even = Math.sqrt((10 * 0.55) / group.reduce((a, g) => a + g.level * g.level, 0));
      for (let i = 0; i < group.length; i++) {
        const m = group[i];
        const base = root + m.up;
        const p: Phrase = { seconds, syllables: [], pitch: [[0, base, 10]], effort: [[0, 0.3]], vibrato: [[0, 7]] };
        lines.forEach((line, l) => {
          if (m.answers && l === 0) return;
          for (const [b, len, on, from, to, e, step, hum] of line) {
            const at = 0.14 + (l * 8 + b) * beat;
            const d = len * beat;
            p.syllables.push(syl(at, d, on, from, to, hum ? 'n' : undefined));
            p.pitch.push([at - 0.03, base + (step === 'r' ? second : step === 't' ? third : step === 'v' ? -5 : step === 'u' ? -2 : 0), 75]);
            if (step === 'u') p.pitch.push([at + d * 0.45, base, 260]);
            p.effort.push([at - 0.02, e], [at + Math.min(0.3, d * 0.5), e * 0.93], [at + d - 0.13, e * 0.74], [at + d - 0.05, e * 0.45]);
          }
        });
        const s = intSeed('choir', i);
        const who: Singer = {
          seed: s, size: 0.94 + 0.12 * pick('choir', i, 1), vibratoHz: 4.6 + pick('choir', i, 2), jitter: 0.003 + 0.002 * pick('choir', i, 3),
          growl: m.growl, press: m.press, ring: m.ring, late: 0.045 * pick('choir', i, 4), cents: 18 * (pick('choir', i, 5) - 0.5),
        };
        const x = yield* levelled(yield* sing(p, who, LOW_SR), LOW_SR, 0.042 * m.level * even, 1.6);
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
