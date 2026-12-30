import { levelled, sing, type Onset, type Phrase, type Singer, type Take, type Vowel } from '../singer';
import { pick, placeIn } from './v6kit';

/**
 * Desert Acoustic: the low group chants of Chants & Drone.
 *
 * Five chants, each written out by hand: a procession, one man whom the others answer, a held stone of a note, warriors,
 * and one that rises voice by voice. They keep their own slow time instead of the band's, which is silent under them, so
 * each carries its own drum strokes. The syllables are our own and mean nothing in any language.
 */

const LOW_SR = 24000;
/** The first syllable sits this far into a take: its breath comes before the beat. */
export const CHANT_LEAD = 0.14;
/** Bars a chant takes: a short one leaves room for a cry in an eight-bar refrain, a long one fills it. */
export const SHORT_BARS = 5;
export const LONG_BARS = 8;
/** The bar, in seconds, that the chants were written against (86 BPM). */
const HOME_BAR = 2.79;

/** Steps in semitones above the singer's own note. R and T stand for the scale's second and third. */
const R = 1.35, T = 4;
type Step = number | ReadonlyArray<readonly [part: number, semis: number]>;
/** [beat, beats held, onset, vowel from, vowel to, effort, step, closes on a hum] */
type Sung = readonly [number, number, Onset, Vowel, Vowel, number, Step, boolean?];
type Line = readonly Sung[];
type Kind = 'throat' | 'low' | 'mid' | 'fifth' | 'high' | 'hoarse' | 'whisper';
interface Part { kind: Kind; sung: number; /** More people, made from the ones who sing: cheap. */ doubled?: number; line: Line; gain?: number }
interface Hit { at: number; level: number }
interface Score { beat: number; beats: number; parts: Part[]; drum: ReadonlyArray<readonly [number, number]>; vibrato?: number }

const after = (line: Line, beats: number, k = 1): Sung[] => line.map(([b, h, o, v, w, e, s, hum]) => [b + beats, h, o, v, w, e * k, s, hum] as const);
const between = (line: Line, from: number, to: number): Sung[] => line.filter(([b]) => b >= from && b < to);
const each = (n: number, every: number, hits: ReadonlyArray<readonly [number, number]>): Array<readonly [number, number]> =>
  Array.from({ length: n }, (_, k) => hits.map(([b, g]) => [b + k * every, g] as const)).flat();

/** Seven slow beats: a circle walking. */
function procession(long: boolean, turn: number): Score {
  const first: Line = [[0, 0.9, 'd', 'o', 'a', 1, 0], [1, 0.95, 'm', 'a', 'E', 0.84, R], [2, 0.45, 'r', 'a', 'a', 0.74, 0], [2.5, 0.45, '', 'u', 'u', 0.7, 0], [3, 1.4, 'h', 'a', 'a', 0.98, 0], [4.5, 2.2, 'n', 'E', 'o', 0.9, 0]];
  const under: Line = [[0, 0.9, 'd', 'o', 'a', 1, 0], [1, 0.95, 'm', 'a', 'E', 0.84, R], [2, 0.9, 'r', 'a', 'a', 0.8, 0], [3, 1.4, 'y', 'a', 'u', 0.95, -2], [4.5, 2.2, 'm', 'o', 'o', 0.9, [[0, -2], [0.4, 0]], true]];
  const lift: Line = [[0, 1.9, 'h', 'a', 'a', 1, [[0, 0], [0.35, 5]]], [2, 0.45, 'r', 'E', 'E', 0.8, T], [2.5, 0.45, 'n', 'a', 'a', 0.78, R], [3, 1.4, 'w', 'a', 'o', 0.96, 0], [4.5, 2.2, 'd', 'u', 'a', 0.92, 0]];
  const home: Line = [[0, 0.9, 'n', 'a', 'a', 1, R], [1, 0.95, 'm', 'u', 'a', 0.86, 0], [2, 0.9, 'r', 'o', 'o', 0.8, -2], [3, 3.5, 'h', 'a', 'u', 0.95, [[0, -5], [0.3, -5], [0.55, 0]], true]];
  const line = long ? [...first, ...after(turn ? under : lift, 7), ...after(home, 14)] : turn ? [...lift, ...after(home, 7)] : [...first, ...after(under, 7)];
  return {
    beat: 0.94, beats: long ? 21 : 14,
    parts: [{ kind: 'throat', sung: 3, doubled: 1, line }, { kind: 'low', sung: 2, doubled: 2, line }, { kind: 'mid', sung: 2, doubled: 3, line }, { kind: 'fifth', sung: 1, doubled: 1, line }, { kind: 'whisper', sung: 2, line }],
    drum: each(long ? 3 : 2, 7, [[0, 0.95], [3, 0.6], [4.5, 0.74]]),
  };
}

/** One man asks and everyone answers. */
function answered(long: boolean, turn: number): Score {
  const asks: Line = [[0, 1.4, 'y', 'a', 'a', 0.9, [[0, 7], [0.4, 5]]], [1.5, 0.45, 'r', 'E', 'E', 0.74, T], [2, 0.9, 'm', 'a', 'o', 0.8, R], [3, 1.8, 'd', 'u', 'a', 0.8, 0]];
  const asksAgain: Line = [[0, 0.9, 'n', 'a', 'a', 0.95, 7], [1, 0.45, 'd', 'E', 'E', 0.8, 8.2], [1.5, 1.4, 'h', 'a', 'a', 0.95, 7], [3, 0.45, 'r', 'u', 'u', 0.76, 5], [3.5, 1.4, 'm', 'a', 'a', 0.84, [[0, T], [0.4, R]]]];
  const all: Line = [[5, 0.9, 'h', 'a', 'u', 1, 0], [6, 0.45, 'm', 'a', 'a', 0.82, 0], [6.5, 2.6, 'r', 'a', 'o', 0.95, 0, true]];
  const allAgain: Line = [[5, 0.9, 'h', 'a', 'u', 1, R], [6, 0.45, 'm', 'a', 'a', 0.82, 0], [6.5, 2.9, 'r', 'a', 'o', 0.98, [[0, -2], [0.35, 0]], true]];
  const lead = long ? [...asks, ...after(asksAgain, 10)] : turn ? asksAgain : asks;
  const group = long ? [...all, ...after(allAgain, 10)] : turn ? allAgain : all;
  return {
    beat: 0.86, beats: long ? 20 : 10,
    parts: [
      { kind: 'hoarse', sung: 1, line: lead, gain: 3.4 }, { kind: 'throat', sung: 3, doubled: 1, line: group }, { kind: 'low', sung: 2, doubled: 3, line: group },
      { kind: 'mid', sung: 2, doubled: 3, line: group }, { kind: 'fifth', sung: 1, doubled: 1, line: long ? between(group, 10, 20) : group }, { kind: 'whisper', sung: 2, line: group },
    ],
    drum: each(long ? 2 : 1, 10, [[0, 0.32], [5, 1], [6.5, 0.7]]),
  };
}

/** Throat singers hold one note while the vowel turns; whispers count over it. */
function stone(long: boolean, turn: number): Score {
  const turns: ReadonlyArray<readonly [Vowel, Vowel]> = turn ? [['u', 'a'], ['E', 'u'], ['a', 'o']] : [['a', 'o'], ['o', 'E'], ['u', 'a']];
  const spans = long ? [7, 7, 6.4] : [7, 6];
  const held: Sung[] = [], others: Sung[] = [], counted: Sung[] = [];
  let b = 0;
  spans.forEach((span, k) => {
    const [v, w] = turns[k];
    const lean: Step = k === 1 ? [[0, 0], [0.35, R], [0.72, 0]] : 0;
    held.push([b, span - 0.7, k % 2 ? 'm' : '', v, w, 0.88 + 0.03 * k, lean, true]);
    if (k < spans.length - 1) others.push([b + 3.5, spans[k + 1] - 0.2, '', w, v, 0.84 + 0.04 * k, 0, true]); // breathe where the others hold
    const words: ReadonlyArray<readonly [Onset, Vowel]> = [['h', 'a'], ['r', 'E'], ['d', 'a'], ['m', 'u'], ['n', 'a'], ['h', 'E']];
    if (k || !long) words.forEach(([on, x], j) => counted.push([b + 1 + j * 0.5 + (j > 2 ? 1 : 0), 0.4, on, x, x, 1, 0]));
    b += span;
  });
  const from = long ? 14 : 7;
  const above: Line = [[from, spans[spans.length - 1] - 0.6, '', 'u', 'o', 0.7, [[0, 0], [0.35, R], [0.72, 0]]]];
  return {
    beat: 1, beats: b, vibrato: 5,
    parts: [
      { kind: 'throat', sung: 2, doubled: 1, line: held, gain: 1.1 }, { kind: 'throat', sung: 2, doubled: 1, line: others }, { kind: 'low', sung: 2, doubled: 1, line: held },
      { kind: 'mid', sung: 1, doubled: 2, line: others, gain: 0.9 }, { kind: 'fifth', sung: 1, doubled: 1, line: held, gain: 0.7 }, { kind: 'high', sung: 1, doubled: 1, line: above, gain: 0.7 }, { kind: 'whisper', sung: 3, line: counted, gain: 1.8 },
    ],
    drum: long ? [[0, 0.9], [7, 0.9], [14, 0.9]] : [[0, 0.9], [7, 0.9]],
  };
}

/** Short, struck words in three, three and two, then a roar that holds. */
function warriors(long: boolean, turn: number): Score {
  const a: Line = [[0, 2.2, 'd', 'a', 'a', 1, 0], [3, 1.3, 'k', 'a', 'a', 0.98, 0], [4.5, 1.1, 'r', 'E', 'E', 0.8, 0], [6, 1.7, 'h', 'a', 'u', 1, 0]];
  const b: Line = [[0, 2.2, 'g', 'o', 'a', 1, R], [3, 1.3, 'd', 'a', 'a', 0.96, 0], [4.5, 1.1, 'n', 'u', 'u', 0.8, 0], [6, 1.7, 'h', 'a', 'a', 1, -2]];
  const c: Line = [[0, 1.1, 'd', 'a', 'a', 0.95, 0], [1.5, 1.1, 'r', 'a', 'a', 0.85, 0], [3, 1.3, 'k', 'E', 'a', 1, R], [4.5, 1.1, 'r', 'E', 'E', 0.85, R], [6, 1.7, 'h', 'a', 'a', 1, 0]];
  const roar: Line = [[0, 2.2, 'd', 'a', 'a', 1, 3], [3, 9.5, 'h', 'a', 'o', 1, [[0, 3], [0.3, R], [0.6, 0]]]];
  const words = long ? (turn ? [a, c, b, c, a] : [a, b, c, a, b]) : turn ? [c, b] : [a, c];
  const line = [...words.flatMap((w, i) => after(w, i * 8)), ...after(roar, words.length * 8)];
  const threes: ReadonlyArray<readonly [number, number]> = [[0, 1], [3, 0.7], [6, 0.82]];
  return {
    beat: 0.36, beats: words.length * 8 + 12.6, vibrato: 4,
    parts: [
      { kind: 'hoarse', sung: 2, doubled: 2, line }, { kind: 'throat', sung: 2, doubled: 2, line }, { kind: 'low', sung: 2, doubled: 2, line }, { kind: 'mid', sung: 1, doubled: 2, line },
      { kind: 'fifth', sung: 1, doubled: 2, line: long ? between(line, 16, 99) : line }, { kind: 'whisper', sung: 2, line, gain: 1.3 },
    ],
    drum: [...each(words.length, 8, threes), [words.length * 8, 1.15], [words.length * 8 + 3, 0.8]],
  };
}

/** Three low voices; with each line more join above, until everyone sings. */
function rising(long: boolean, turn: number): Score {
  const one: Line = [[0, 1.9, 'n', 'a', 'a', 0.92, 0], [2, 0.95, 'r', 'E', 'a', 0.82, R], [3, 0.95, 'm', 'a', 'a', 0.86, 0], [4, 3.6, 'w', 'a', 'o', 0.95, [[0, -2], [0.35, 0]], true]];
  const two: Line = [[0, 2.9, 'h', 'a', 'a', 0.95, 0], [3, 0.95, 'r', 'a', 'E', 0.85, R], [4, 3.6, 'd', 'o', 'a', 0.95, [[0, T], [0.3, R], [0.55, 0]], true]];
  const lines = long ? [one, two, turn ? two : one] : turn ? [two, one] : [one, two];
  const n = lines.length, line = lines.flatMap((l, i) => after(l, i * 8, 0.78 + 0.22 * (i / (n - 1))));
  const last = (n - 1) * 8;
  const top: Line = lines[n - 1] === two
    ? [[last, 2.9, 'h', 'a', 'a', 0.95, 5], [last + 3, 0.95, 'r', 'a', 'E', 0.85, 7], [last + 4, 3.8, 'd', 'o', 'a', 0.92, [[0, 5], [0.3, T], [0.5, R], [0.75, 0]]]]
    : [[last, 3.8, '', 'a', 'o', 0.85, [[0, 0], [0.45, R]]], [last + 4, 3.8, 'h', 'a', 'o', 0.92, [[0, 5], [0.3, T], [0.5, R], [0.75, 0]]]];
  return {
    beat: 0.8, beats: n * 8, vibrato: 11,
    parts: [
      { kind: 'throat', sung: 2, line }, { kind: 'low', sung: 1, line }, { kind: 'low', sung: 1, doubled: 2, line: between(line, 8, 99) }, { kind: 'fifth', sung: 1, doubled: 2, line: between(line, 8, 99), gain: 0.9 },
      { kind: 'mid', sung: 2, doubled: 3, line: between(line, long ? 16 : 8, 99) }, { kind: 'throat', sung: 1, doubled: 1, line: between(line, last, 99) }, { kind: 'high', sung: 2, doubled: 2, line: top, gain: 1.1 },
    ],
    drum: lines.flatMap((_, k) => [[k * 8, 0.6 + 0.2 * k], [k * 8 + 4, 0.4 + 0.13 * k]] as const),
  };
}

export const CHANTS = [
  { id: 'procession', score: procession }, { id: 'answered', score: answered }, { id: 'stone', score: stone }, { id: 'warriors', score: warriors }, { id: 'rising', score: rising },
] as const;

const KINDS: Record<Kind, { up: number; growl: number; press: number; ring: number; level: number; size?: number }> = {
  throat: { up: 0, growl: 0.85, press: 0.12, ring: 0.4, level: 1 },
  low: { up: 0, growl: 0.18, press: -0.3, ring: 0.1, level: 0.85 },
  mid: { up: 12, growl: 0.1, press: -0.3, ring: 0.1, level: 0.6 },
  fifth: { up: 7, growl: 0.1, press: -0.3, ring: 0.1, level: 0.6 },
  high: { up: 24, growl: 0, press: -0.35, ring: 0.05, level: 0.42, size: 1.12 },
  hoarse: { up: 12, growl: 0.42, press: 0.2, ring: 0.45, level: 0.8 },
  whisper: { up: 12, growl: 0, press: 0, ring: 0, level: 0.54, size: 1.08 },
};

/**
 * Which chant is number `nth` of a cable code: all five are heard before one comes back, and never the same twice
 * running. `turn` picks between two ways of singing it.
 */
export function chantChoice(seed: string, nth: number): { which: number; turn: number } {
  const n = CHANTS.length, round = Math.floor(nth / n);
  const bag = (k: number): number[] => CHANTS.map((_, i) => i).sort((a, b) => pick(seed, k, a, 215) - pick(seed, k, b, 215));
  let now = bag(0);
  for (let k = 1; k <= round; k++) {
    const last = now[n - 1];
    now = bag(k);
    if (now[0] === last) now.push(now.shift()!);
  }
  const which = now[nth % n];
  return { which, turn: (round + Math.floor(pick(seed, which, 217) * 2)) % 2 };
}

/** People added to a singer: the same voice a moment later, drifting, from another place in the circle. */
function double(x: Float32Array, late: number, drift: number, hz: number, phase: number): Float32Array {
  const y = new Float32Array(x.length), w = (2 * Math.PI * hz) / LOW_SR;
  for (let i = 0; i < x.length; i++) {
    const p = i - (late + drift * Math.sin(w * i + phase)) * LOW_SR;
    if (p < 0) continue;
    const k = p | 0, u = p - k;
    y[i] = x[k] + ((x[k + 1] ?? 0) - x[k]) * u;
  }
  return y;
}

export interface ChantTake extends Take { bars: number; drum: readonly Hit[]; /** Seconds of singing in the take. */ seconds: number }

/** Chant number `nth` of a cable code, in the song's key. `long` fills a refrain of eight bars. */
export function chantTake(seed: string, nth: number, long: boolean, keyPc: number, scale: readonly number[], barSec: number): ChantTake {
  const { which, turn } = chantChoice(seed, nth);
  const score = CHANTS[which].score(long, turn);
  const root = placeIn(keyPc, 34);
  const second = scale.includes(1) ? 1.3 : 2, third = scale.includes(4) ? 4 : 3;
  // Their own time, a little slower or faster with the song; never longer than the bars they are given.
  const beat = score.beat * Math.min(1.12, barSec / HOME_BAR);
  const hits = (list: ReadonlyArray<readonly [number, number]>): Hit[] => list.map(([b, level]) => ({ at: CHANT_LEAD + b * beat, level }));
  const semis = (s: number): number => (s === R ? second : s === T ? third : s);
  const seconds = CHANT_LEAD + score.beats * beat + 0.3;
  return {
    key: `chant:${CHANTS[which].id}:${turn}:${long ? 'l' : 's'}:${root}:${second}:${third}:${beat.toFixed(3)}`,
    bars: long ? LONG_BARS : SHORT_BARS,
    seconds,
    drum: hits(score.drum),
    *render(ctx) {
      const N = Math.floor(seconds * LOW_SR);
      const left = new Float32Array(N), right = new Float32Array(N);
      const people = score.parts.reduce((a, p) => a + p.sung + (p.doubled ?? 0), 0);
      let seat = 0;
      const add = (x: Float32Array, gain: number): void => {
        // Seats go round the circle in sevenths, so that no kind of voice sits together. A lone leader stands in the middle.
        const place = gain > 1.5 ? -0.05 : -0.85 + (1.7 * ((seat * 7) % people)) / Math.max(1, people - 1);
        seat++;
        const a = ((place + 1) * Math.PI) / 4, gl = Math.cos(a) * gain, gr = Math.sin(a) * gain;
        const lag = Math.round(Math.abs(place) * 0.0007 * LOW_SR);
        const [near, far, gn, gf] = place > 0 ? [right, left, gr, gl] : [left, right, gl, gr];
        for (let j = 0; j < N; j++) {
          near[j] += x[j] * gn;
          if (j >= lag) far[j] += x[j - lag] * gf;
        }
      };
      let who = 0;
      for (const part of score.parts) {
        const kind = KINDS[part.kind], base = root + kind.up, vib = score.vibrato ?? 8;
        const p: Phrase = { seconds, syllables: [], pitch: [], effort: [[0, 0.3]], vibrato: [[0, vib]] };
        for (const [b, held, on, from, to, e, step, hum] of part.line) {
          const at = CHANT_LEAD + b * beat, d = held * beat;
          p.syllables.push({ at, dur: d, on, from, to, end: hum ? 'n' : undefined });
          for (const [f, s] of typeof step === 'number' ? [[0, step] as const] : step) p.pitch.push([at - 0.03 + f * d, base + semis(s), f ? 230 : 75]);
          p.effort.push([at - 0.02, e], [at + Math.min(0.3, d * 0.5), e * 0.95], [at + d - Math.min(0.13, d * 0.4), e * 0.76], [at + d - 0.04, e * 0.42]);
        }
        p.pitch.unshift([0, p.pitch[0][1], 10]);
        for (let i = 0; i < part.sung; i++, who++) {
          const r = (n: number): number => pick('chanters', which, who, n);
          const singer: Singer = {
            seed: 100 + which * 40 + who, size: (kind.size ?? 1) * (0.94 + 0.12 * r(1)), vibratoHz: 4.6 + r(2), jitter: 0.0025 + 0.0025 * r(3),
            growl: kind.growl, press: kind.press, ring: kind.ring, late: 0.045 * r(4), cents: 24 * (r(5) - 0.5), whisper: part.kind === 'whisper',
          };
          const x = yield* levelled(yield* sing(p, singer, LOW_SR), LOW_SR, 0.03, 1.15);
          const gain = kind.level * (part.gain ?? 1);
          add(x, gain);
          yield;
          for (let k = i; k < (part.doubled ?? 0); k += part.sung) {
            const q = k * 10 + 20;
            const y = double(x, 0.018 + 0.03 * r(q), 0.004 + 0.004 * r(q + 1), 0.11 + 0.16 * r(q + 2), 6.28 * r(q + 3));
            yield;
            add(y, gain * 0.94);
            yield;
          }
        }
      }
      yield* finish(left, right);
      const b = ctx.createBuffer(2, N, LOW_SR);
      b.copyToChannel(left, 0);
      b.copyToChannel(right, 1);
      return b;
    },
  };
}

/** Takes the edge off the group, as distance does, and brings every chant to the same loudness. */
function* finish(left: Float32Array, right: Float32Array): Generator<void, void, void> {
  const a1 = 1 - Math.exp((-2 * Math.PI * 1500) / LOW_SR), a2 = 1 - Math.exp((-2 * Math.PI * 3000) / LOW_SR);
  let sum = 0, n = 0, block = 0;
  const loud: number[] = [];
  for (const x of [left, right]) {
    let l1 = 0, l2 = 0, l3 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      l1 += a1 * (v - l1);
      const h = v - l1;
      l2 += a2 * (v - l2);
      l3 += a2 * (v - l2 - l3);
      x[i] = v - 0.5 * h - 0.3 * (v - l2 - l3);
      block += x[i] * x[i];
      if (i % 2400 === 2399) { loud.push(block / 2400); block = 0; }
      if ((i & 16383) === 0 && i) yield;
    }
  }
  const top = Math.max(...loud, 1e-12);
  for (const e of loud) if (e > top * 0.02) { sum += e; n++; }
  const g = LOUDNESS / Math.sqrt(sum / Math.max(1, n));
  const fade = Math.floor(0.05 * LOW_SR);
  for (const x of [left, right]) {
    for (let i = 0; i < x.length; i++) {
      const v = x[i] * g;
      x[i] = (Math.abs(v) > 0.5 ? Math.sign(v) * (0.5 + 0.4 * Math.tanh((Math.abs(v) - 0.5) / 0.4)) : v) * Math.min(1, (x.length - 1 - i) / fade);
      if ((i & 16383) === 0 && i) yield;
    }
  }
}
const LOUDNESS = 0.095;
