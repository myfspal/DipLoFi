import { levelled, sing, type Onset, type Phrase, type Singer, type Take, type Vowel } from '../singer';
import { pick, placeIn } from './v6kit';

/**
 * Space Ambient's far-off voice. The notes come from the station's own chords and every choice from the cable
 * code (v6kit.pick), so a code always has the same singing.
 */

type Ctx = BaseAudioContext;
const LOW_SR = 24000;

const syl = (at: number, dur: number, on: Onset, from: Vowel, to: Vowel, end?: 'm' | 'n' | 'cut') => ({ at, dur, on, from, to, end });

function mono(ctx: Ctx, x: Float32Array<ArrayBuffer>, sr: number): AudioBuffer {
  const b = ctx.createBuffer(1, x.length, sr);
  b.copyToChannel(x, 0);
  return b;
}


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
      const x = yield* levelled(yield* sing(p, who, LOW_SR), LOW_SR, 0.1, 2.2);
      // It is never heard to begin or to stop: it is there, and then it is not.
      const from = 0.4 * LOW_SR, swell = 1.4 * LOW_SR, away = 1.3 * LOW_SR, last = e * LOW_SR;
      for (let i = 0; i < x.length; i++) {
        x[i] *= Math.sin((Math.PI / 2) * Math.max(0, Math.min(1, (i - from) / swell, (last - i) / away))) ** 2;
        if (i > 0 && (i & 16383) === 0) yield;
      }
      return mono(ctx, x, LOW_SR);
    },
  };
}
