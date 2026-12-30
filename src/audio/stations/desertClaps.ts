import type { SectionType } from '../arrangement';
import { pick } from './v6kit';

/**
 * Desert Acoustic: hand clapping with the oud and the frame drum.
 *
 * Two small groups face each other. One claps the pattern, the other claps in its gaps, so that neither plays the whole
 * rhythm and together they make it run. It is an occasion, not a beat: two verses a song, never under a chant or a cry.
 */

const SR = 24000;
/** Sixteen steps a bar: X a full clap, x a lighter one. `near` keeps the pattern, `far` answers in the gaps. */
const RHYTHMS: ReadonlyArray<{ id: string; near: string; far: string }> = [
  { id: 'long walk', near: 'X..X..X...X.X...', far: '..x..x..x..x..x.' },
  { id: 'gallop', near: 'X...X...X...X...', far: '..xx..xx..xx..xx' },
  { id: 'rolling threes', near: 'X..X..X.X..X..X.', far: '.xx.xx...xx.xx..' },
];
/** Every fourth bar the two groups land together, then leave a breath. */
const TOGETHER = 'X..X..X.X.X.X...';
const MAY_CLAP: readonly SectionType[] = ['build', 'peak', 'grooveB', 'build2', 'peak2'];

/** The rhythm clapped in this section of a song, or null. `taken`: sections that belong to a chant. */
export function clapRhythm(seed: string, chapter: number, section: SectionType, taken?: ReadonlySet<SectionType>): (typeof RHYTHMS)[number] | null {
  const free = MAY_CLAP.filter((s) => !taken?.has(s)).sort((a, b) => pick(seed, chapter, MAY_CLAP.indexOf(a), 281) - pick(seed, chapter, MAY_CLAP.indexOf(b), 281));
  const at = free.indexOf(section);
  if (at < 0 || at > 1) return null;
  // The song's two clapped verses never share a rhythm.
  return RHYTHMS[(Math.floor(pick(seed, chapter, 283) * RHYTHMS.length) + at) % RHYTHMS.length];
}

/** What each group claps on a step: 0 is nothing. The near group begins; the far one joins after two bars. */
export function clapsAt(rhythm: (typeof RHYTHMS)[number], barInSection: number, step: number): { near: number; far: number } {
  const level = (c: string): number => (c === 'X' ? 1 : c === 'x' ? 0.62 : 0);
  if (barInSection % 4 === 3) return { near: level(TOGETHER[step]), far: level(TOGETHER[step]) * 0.8 };
  return { near: level(rhythm.near[step]) * (step === 0 ? 1.12 : 1), far: barInSection < 2 ? 0 : level(rhythm.far[step]) };
}

const buffers = new Map<number, AudioBuffer>();
/** One clap of a group of five, nearly together. Four takes each, so that no two in a row are the same. */
export function clapBuffer(ctx: BaseAudioContext, far: boolean, n: number): AudioBuffer {
  const id = (far ? 4 : 0) + (n % 4), have = buffers.get(id);
  if (have) return have;
  const N = Math.floor(0.2 * SR), buf = ctx.createBuffer(2, N, SR);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  let x = 9176 + id * 7919;
  const rnd = (): number => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  for (let i = 0; i < 5; i++) {
    const who = i + (far ? 5 : 0);
    const hz = (far ? 1350 : 900) + 650 * pick('hands', who, 1), dies = 0.007 + 0.006 * pick('hands', who, 3), size = 0.6 + 0.4 * pick('hands', who, 4);
    const a = (((far ? 0.45 : -0.45) + 0.5 * (pick('hands', who, 2) - 0.5) + 1) * Math.PI) / 4;
    const from = Math.floor(0.009 * rnd() * SR);
    // Two resonances: the palms, and the hollow between them.
    const bands = [[hz, 1.8, 1], [hz * 0.4, 1.3, 0.7]].map(([f, q, g]) => {
      const w = (2 * Math.PI * f) / SR, al = Math.sin(w) / (2 * q);
      return { b: (al * g) / (1 + al), a1: (-2 * Math.cos(w)) / (1 + al), a2: (1 - al) / (1 + al), x1: 0, x2: 0, y1: 0, y2: 0 };
    });
    for (let j = 0; j + from < N; j++) {
      const t = j / SR, w = rnd() * 2 - 1;
      let v = 0;
      for (const z of bands) {
        const y = z.b * (w - z.x2) - z.a1 * z.y1 - z.a2 * z.y2;
        z.x2 = z.x1; z.x1 = w; z.y2 = z.y1; z.y1 = y;
        v += y;
      }
      v *= size * Math.min(1, t / 0.0006) * (Math.exp(-t / dies) + 0.07 * Math.exp(-t / 0.045));
      L[j + from] += v * Math.cos(a);
      R[j + from] += v * Math.sin(a);
    }
  }
  let peak = 1e-9;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  for (const d of [L, R]) for (let i = 0; i < N; i++) d[i] *= (0.8 / peak) * Math.min(1, (N - i) / 600);
  buffers.set(id, buf);
  return buf;
}
