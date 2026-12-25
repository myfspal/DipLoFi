import { levelled, sing, type Onset, type Phrase, type Singer, type Take, type Vowel } from '../singer';
import { pick, placeIn } from './v6kit';

/**
 * Desert Acoustic: the low group chant of Chants & Drone.
 *
 * Ten voices (three of them in the throat) sing four bars together, locked to the beat, on the chapter's key
 * note and its neighbours. The syllables are our own and mean nothing in any language. Which chant is sung
 * comes from the cable code.
 */

const LOW_SR = 24000;

const syl = (at: number, dur: number, on: Onset, from: Vowel, to: Vowel, end?: 'm' | 'n' | 'cut') => ({ at, dur, on, from, to, end });

/** One line: two bars of [beat, beats held, onset, vowel, vowel, effort, step (o key note, r the second, u rising to it), closes on a hum]. */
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

/** The low chant: four bars, two lines, locked to the beat. */
export function chantTake(seed: string, nth: number, keyPc: number, scale: readonly number[], barSec: number): Take & { bars: number } {
  const which = Math.floor(pick(seed, 211) * 2 + nth) % CHANTS.length;
  const root = placeIn(keyPc, 36);
  const second = scale.includes(1) ? 1.1 : 2;
  const beat = barSec / 4;
  return {
    key: `chant:${which}:${root}:${second}:${beat.toFixed(3)}`,
    bars: CHANT_BARS,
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
        const x = yield* levelled(yield* sing(p, who, LOW_SR), LOW_SR, 0.042 * m.level, 1.6);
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
