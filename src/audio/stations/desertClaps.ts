import type { SectionType } from '../arrangement';
import { pick } from './v6kit';

/**
 * Desert Acoustic: hand clapping with the oud and the frame drum.
 *
 * Two small groups face each other. One claps the pattern, the other claps in its gaps, so that neither plays the whole
 * rhythm and together they make it run. Twelve hashed variants per group eliminate the n%4 loop lock; far palms are
 * darker than near ones, and soft courtyard reflections blend the circle into the canyon.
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
const MAY_CLAP: readonly SectionType[] = ['grooveA', 'peak', 'grooveB', 'peak2'];

/**
 * The rhythm clapped in this section of a song, or null.
 * `taken`: sections that belong to a chant. `maxSections`: cast allowance (default 2, up to 3 for chantClaps, 0 for sacred).
 */
export function clapRhythm(
  seed: string,
  chapter: number,
  section: SectionType,
  taken?: ReadonlySet<SectionType>,
  maxSections = 2,
): (typeof RHYTHMS)[number] | null {
  if (maxSections <= 0) return null;
  const free = MAY_CLAP.filter((s) => !taken?.has(s)).sort(
    (a, b) => pick(seed, chapter, MAY_CLAP.indexOf(a), 281) - pick(seed, chapter, MAY_CLAP.indexOf(b), 281),
  );
  const at = free.indexOf(section);
  if (at < 0 || at >= maxSections) return null;
  // Adjacent clapped sections never share the same rhythm.
  return RHYTHMS[(Math.floor(pick(seed, chapter, 283) * RHYTHMS.length) + at) % RHYTHMS.length];
}

/**
 * What each group claps on a step: 0 is nothing. The near group begins; the far one joins after two bars.
 * `fadeOutLevel`: 0 = normal, 1 = 2 bars before exit (far drops, near softens), 2 = 1 bar before exit (half-time taps).
 */
export function clapsAt(
  rhythm: (typeof RHYTHMS)[number],
  barInSection: number,
  step: number,
  fadeOutLevel = 0,
): { near: number; far: number } {
  const level = (c: string): number => (c === 'X' ? 1 : c === 'x' ? 0.62 : 0);
  if (fadeOutLevel >= 2) {
    return { near: step === 0 ? 0.55 : step === 8 ? 0.42 : 0, far: 0 };
  }
  if (fadeOutLevel === 1) {
    return { near: level(rhythm.near[step]) * 0.78, far: 0 };
  }
  if (barInSection % 4 === 3) {
    return { near: level(TOGETHER[step]), far: level(TOGETHER[step]) * 0.8 };
  }
  return {
    near: level(rhythm.near[step]) * (step === 0 ? 1.12 : 1),
    far: barInSection < 2 ? 0 : level(rhythm.far[step]),
  };
}

interface BP {
  b: number;
  a1: number;
  a2: number;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

function biquadBP(freq: number, q: number, gain: number): BP {
  const w = (2 * Math.PI * freq) / SR;
  const al = Math.sin(w) / (2 * q);
  return {
    b: (al * gain) / (1 + al),
    a1: (-2 * Math.cos(w)) / (1 + al),
    a2: (1 - al) / (1 + al),
    x1: 0, x2: 0, y1: 0, y2: 0,
  };
}

function onePoleLP(data: Float32Array, cutoff: number): void {
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / SR);
  let y = 0;
  for (let i = 0; i < data.length; i++) {
    y += a * (data[i] - y);
    data[i] = y;
  }
}

const buffers = new Map<number, AudioBuffer>();
const VARIANTS = 12;

/**
 * One clap of a small circle (6 hands near, 7 hands far), loosely staggered with fleshy palm hollow + body + air,
 * micro double-slap bounce, darkened far tone, and subtle courtyard early reflections.
 * Twelve hashed variants per group keep repeating rhythms organic. Buffer stays 0.22 s (< 0.5 s) at 24 kHz.
 */
export function clapBuffer(ctx: BaseAudioContext, far: boolean, n: number): AudioBuffer {
  const variant = Math.floor(pick('clapv', n, far ? 1 : 0) * VARIANTS);
  const id = (far ? VARIANTS : 0) + variant;
  const have = buffers.get(id);
  if (have) return have;

  const N = Math.floor(0.22 * SR);
  const buf = ctx.createBuffer(2, N, SR);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  let x = (9941 + id * 7919 + (far ? 31337 : 0)) >>> 0;
  const rnd = (): number => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };

  const people = far ? 7 : 6;
  const spreadSec = far ? 0.036 : 0.028;

  for (let i = 0; i < people; i++) {
    const who = i + (far ? 11 : 0);
    // Three physical bands: hollow palm cavity (320-480 Hz), fleshy slap body (far darker!), soft finger air.
    const hollowHz = 320 + 160 * pick('claph', who, 3, variant);
    const bodyHz = (far ? 740 : 920) + (far ? 340 : 430) * pick('claph', who, 7, variant);
    const airHz = (far ? 1500 : 2100) + (far ? 550 : 650) * pick('claph', who, 9, variant);
    const decay = 0.012 + 0.010 * pick('claph', who, 5, variant);
    const airDecay = 0.0065 + 0.004 * pick('claph', who, 11, variant);
    const size = 0.65 + 0.45 * pick('claph', who, 13, variant);
    const panPos = (far ? 0.42 : -0.42) + 0.56 * (pick('claph', who, 2, variant) - 0.5);
    const panA = ((panPos + 1) * Math.PI) / 4;
    const gl = Math.cos(panA), gr = Math.sin(panA);
    const from = Math.floor(spreadSec * rnd() * SR);
    const bounceAt = Math.floor((0.004 + 0.004 * rnd()) * SR);

    const bHollow = biquadBP(hollowHz, 1.5, 1.05);
    const bBody = biquadBP(bodyHz, 1.25, 1.0);
    const bAir = biquadBP(airHz, 0.95, far ? 0.22 : 0.42);

    for (let j = 0; j + from < N; j++) {
      const t = j / SR;
      const w = rnd() * 2 - 1;

      const hOut = bHollow.b * (w - bHollow.x2) - bHollow.a1 * bHollow.y1 - bHollow.a2 * bHollow.y2;
      bHollow.x2 = bHollow.x1; bHollow.x1 = w; bHollow.y2 = bHollow.y1; bHollow.y1 = hOut;

      const bdOut = bBody.b * (w - bBody.x2) - bBody.a1 * bBody.y1 - bBody.a2 * bBody.y2;
      bBody.x2 = bBody.x1; bBody.x1 = w; bBody.y2 = bBody.y1; bBody.y1 = bdOut;

      const aOut = bAir.b * (w - bAir.x2) - bAir.a1 * bAir.y1 - bAir.a2 * bAir.y2;
      bAir.x2 = bAir.x1; bAir.x1 = w; bAir.y2 = bAir.y1; bAir.y1 = aOut;

      // Rounded 1.8 ms palm attack + subtle double-slap bounce 4-8 ms later.
      const atk = Math.min(1, t / 0.0018);
      const tb = j >= bounceAt ? (j - bounceAt) / SR : -1;
      const bounce = tb >= 0 ? 0.36 * Math.min(1, tb / 0.0014) * Math.exp(-tb / (decay * 0.72)) : 0;
      const envH = atk * (Math.exp(-t / decay) + 0.14 * Math.exp(-t / 0.045)) + bounce * 0.85;
      const envB = atk * (Math.exp(-t / (decay * 0.86)) + 0.09 * Math.exp(-t / 0.036)) + bounce;
      const envA = atk * Math.exp(-t / airDecay) + bounce * 0.4;
      const v = (hOut * envH + bdOut * envB + aOut * envA) * size;
      L[j + from] += v * gl;
      R[j + from] += v * gr;
    }
  }

  // Soft transient rounding + physically accurate distance darkening (far is darker than near).
  let peak = 1e-9;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const norm = 1.0 / peak;
  const lpHz = far ? 2150 : 3400;
  for (const d of [L, R]) {
    for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * norm * 2.5);
    onePoleLP(d, lpHz);
    onePoleLP(d, lpHz * 1.15);
  }

  // Fold subtle dry courtyard early reflections (17 ms, 31 ms, 47 ms) into the tail.
  const taps: ReadonlyArray<readonly [number, number]> = [[0.017, 0.2], [0.031, 0.14], [0.047, 0.09]];
  const copyL = new Float32Array(L), copyR = new Float32Array(R);
  for (const [sec, g] of taps) {
    const off = Math.floor(sec * SR);
    for (let i = off; i < N; i++) {
      L[i] += copyR[i - off] * g;
      R[i] += copyL[i - off] * g;
    }
  }
  onePoleLP(L, far ? 2100 : 3200);
  onePoleLP(R, far ? 2100 : 3200);

  // Normalize to 0.78 peak with smooth 25 ms end fade.
  peak = 1e-9;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const endFade = Math.floor(0.025 * SR);
  for (const d of [L, R]) {
    for (let i = 0; i < N; i++) {
      d[i] *= (0.78 / peak) * Math.min(1, (N - 1 - i) / endFade);
    }
  }

  buffers.set(id, buf);
  return buf;
}
