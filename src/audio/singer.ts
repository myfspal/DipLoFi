import { runNow, runSliced, slicesChanged, type SliceJob } from './slices';

/**
 * A singing voice made from arithmetic: no samples, no downloads.
 *
 * A glottal pulse (the Liljencrants-Fant model, from pressed to breathy) runs through a chain of moving
 * resonances, the way a throat and a mouth shape it. What makes it sing is the performance laid on top: slides
 * into notes, vibrato that arrives late, breath between syllables, small cracks into the upper register, and
 * the false-fold growl of a throat singer.
 *
 * A phrase is rendered once into a buffer, a few milliseconds of work at a time (slices.ts), and then only
 * played back, so a voice costs next to nothing while it sounds. The same phrase and singer always give the
 * same samples: the noise in here comes from the singer's seed, never from Math.random.
 */

export type Vowel = 'a' | 'A' | 'e' | 'E' | 'o' | 'u' | 'i';
type Nasal = 'm' | 'n';
export type Onset = Nasal | 'h' | 'y' | 'w' | 'r' | 'd' | '';

export interface Syllable {
  /** Seconds from the start of the phrase, and how long it is held. */
  at: number;
  dur: number;
  on: Onset;
  /** The vowel it opens on, and the one it drifts to. */
  from: Vowel;
  to: Vowel;
  /** Closes on a hum, or is cut off in the throat. */
  end?: Nasal | 'cut';
}

export interface Phrase {
  seconds: number;
  syllables: Syllable[];
  /** [time, MIDI pitch, glide in ms]: each pitch is reached by its own slide. */
  pitch: Array<[number, number, number]>;
  /** [time, effort 0..1]: loudness and brightness together, as in a real voice. */
  effort: Array<[number, number]>;
  /** [time, cents] of vibrato. */
  vibrato?: Array<[number, number]>;
  /** [time, 0..1] of extra breath in the tone. */
  breath?: Array<[number, number]>;
  /** [time, semitones, seconds]: a crack into the upper register. */
  cracks?: Array<[number, number, number]>;
}

export interface Singer {
  seed: number;
  /** Size of the head: 1 is a man, about 1.13 a woman. */
  size: number;
  vibratoHz?: number;
  /** Roughness from cycle to cycle (0.003 is a steady voice). */
  jitter?: number;
  /** Throat-singing growl, 0..1. */
  growl?: number;
  /** Tighter (positive) or softer (negative) voice. */
  press?: number;
  /** Draws the upper resonances together, for a voice that carries. */
  ring?: number;
  late?: number;
  cents?: number;
}

/* --------------------------------------------------------------------------- the glottal pulse */

const RD_MIN = 0.3, RD_MAX = 2.7, RD_N = 17, TAB_N = 2048;
let pulses: { tab: Float32Array; open: Float32Array } | null = null;

/** One period of the glottal flow derivative for each voice quality, `RD_MIN` pressed to `RD_MAX` breathy. */
function pulseTable(): { tab: Float32Array; open: Float32Array } {
  if (pulses) return pulses;
  const tab = new Float32Array(RD_N * (TAB_N + 1));
  const open = new Float32Array(RD_N);
  for (let r = 0; r < RD_N; r++) {
    const Rd = RD_MIN + ((RD_MAX - RD_MIN) * r) / (RD_N - 1);
    const Ra = (-1 + 4.8 * Rd) / 100;
    const Rk = (22.4 + 11.8 * Rd) / 100;
    const Rg = Rk / (4 * ((0.11 * Rd) / (0.5 + 1.2 * Rk) - Ra));
    const tp = 1 / (2 * Rg);
    const te = Math.min(tp * (1 + Rk), 0.97);
    const ta = Math.max(Math.min(Ra, (1 - te) * 0.9), 0.003);
    let e = 1 / ta;
    for (let i = 0; i < 60; i++) e = (1 - Math.exp(-e * (1 - te))) / ta;
    const w = Math.PI / tp;
    const tail = Math.exp(-e * (1 - te));
    const sinTe = Math.sin(w * te);
    // Net flow over a period must be zero: find the growth rate that balances the return phase.
    const back = -((1 - tail) / e - (1 - te) * tail) / (e * ta);
    const area = (a: number): number => {
      const k = a * a + w * w;
      return -(a * sinTe - w * Math.cos(w * te) + w * Math.exp(-a * te)) / (k * sinTe) + back;
    };
    let lo = -60, hi = 200;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (area(m) > 0) lo = m;
      else hi = m;
    }
    const a = (lo + hi) / 2;
    for (let i = 0; i <= TAB_N; i++) {
      const t = (i % TAB_N) / TAB_N;
      tab[r * (TAB_N + 1) + i] = t < te
        ? (-Math.exp(a * (t - te)) * Math.sin(w * t)) / sinTe
        : -(Math.exp(-e * (t - te)) - tail) / (e * ta);
    }
    open[r] = te;
  }
  pulses = { tab, open };
  return pulses;
}

/* --------------------------------------------------------------------------- the performance */

/** Control points per second. */
const CR = 250;
/** First four resonances (Hz) of each vowel, for a size of 1. */
const VOWELS: Record<Vowel, readonly number[]> = {
  a: [720, 1180, 2550, 3400], A: [640, 1050, 2500, 3350], e: [500, 1780, 2550, 3450], E: [590, 1600, 2550, 3450],
  o: [480, 860, 2450, 3300], u: [340, 790, 2300, 3300], i: [310, 2150, 2900, 3550],
};
/** The same for hums, with the note the closed mouth swallows. */
const NASALS: Record<Nasal, readonly number[]> = { m: [300, 1050, 2200, 3300, 900], n: [300, 1480, 2500, 3400, 1650] };
const UPPER = [4300, 5300, 6350, 7400, 8500, 9600, 10800];
const UPPER_BW = [190, 260, 340, 420, 520, 640, 760];

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

function rng(seed: number): () => number {
  let x = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

/** Straight lines between [time, value] points, sampled at the control rate. */
function curve(points: Array<readonly [number, number]>, n: number, late = 0): Float32Array {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  const out = new Float32Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / CR - late;
    while (k < p.length - 1 && p[k + 1][0] <= t) k++;
    const a = p[k], b = p[k + 1];
    out[i] = !b || t <= a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
  }
  return out;
}

/** Rounds a curve's corners over about `ms`. */
function soften(x: Float32Array, ms: number): Float32Array {
  const h = Math.max(1, Math.round((ms * CR) / 2000));
  const w: number[] = [];
  let sum = 0;
  for (let i = -h; i <= h; i++) {
    const v = 0.5 + 0.5 * Math.cos((Math.PI * i) / (h + 1));
    w.push(v);
    sum += v;
  }
  const n = x.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -h; j <= h; j++) s += w[j + h] * x[clamp(i + j, 0, n - 1)];
    out[i] = s / sum;
  }
  return out;
}

/** Slow wandering around zero, changing direction about every `ms`: no voice holds perfectly still. */
function wander(rnd: () => number, n: number, ms: number): Float32Array {
  const out = new Float32Array(n);
  const step = Math.max(1, (ms * CR) / 1000);
  let a = rnd() * 2 - 1, b = rnd() * 2 - 1, next = step, from = 0;
  for (let i = 0; i < n; i++) {
    if (i >= next) { a = b; b = rnd() * 2 - 1; from = next; next += step; }
    const u = (i - from) / step;
    out[i] = 1.9 * (a + (b - a) * u * u * (3 - 2 * u));
  }
  return out;
}

/** Sings a phrase. A generator: every step is about a millisecond of work. */
export function* sing(phrase: Phrase, who: Singer, sr: number): Generator<void, Float32Array<ArrayBuffer>, void> {
  const { tab, open } = pulseTable();
  const rnd = rng(who.seed);
  const n = Math.ceil(phrase.seconds * CR) + 2;
  const late = who.late ?? 0;
  const size = who.size;

  // Pitch: slides, then vibrato and drift.
  const pts = [...phrase.pitch].sort((a, b) => a[0] - b[0]);
  const midi = new Float32Array(n).fill(pts[0][1]);
  for (const [at, m, ms] of pts) {
    const g = Math.max(ms, 8) / 1000;
    for (let i = Math.max(0, Math.floor((at + late) * CR)); i < n; i++) {
      const u = clamp((i / CR - late - at) / g, 0, 1);
      midi[i] += (m - midi[i]) * u * u * (3 - 2 * u);
    }
  }
  yield;
  const vibDepth = soften(curve(phrase.vibrato ?? [[0, 0]], n, late), 160);
  const wr = wander(rnd, n, 500), wd = wander(rnd, n, 400), w1 = wander(rnd, n, 220), w2 = wander(rnd, n, 70), we = wander(rnd, n, 260);
  yield;
  let vp = rnd() * 6.28;
  const thin = new Float32Array(n);
  for (const [at, semis, len] of phrase.cracks ?? []) {
    for (let i = 0; i < n; i++) {
      const w = Math.exp(-0.5 * ((i / CR - late - at) / (len / 2.6)) ** 2);
      midi[i] += semis * w;
      if (w > thin[i]) thin[i] = w;
    }
  }
  const f0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    vp += (2 * Math.PI * (who.vibratoHz ?? 5.2) * (1 + 0.05 * wr[i])) / CR;
    const cents = vibDepth[i] * (1 + 0.18 * wd[i]) * Math.sin(vp) + 6 * w1[i] + 3 * w2[i] + (who.cents ?? 0);
    f0[i] = 440 * 2 ** ((midi[i] + cents / 100 - 69) / 12);
  }
  yield;

  // Syllables: where the mouth is, how open the voice and the nose are, how much breath.
  const mouth: Array<[number, readonly number[]]> = [];
  const vk: Array<[number, number]> = [[0, 0]], nk: Array<[number, number]> = [[0, 0]], ak: Array<[number, number]> = [[0, 0]];
  const notch = new Float32Array(n).fill(900);
  const notchAt = (a: number, b: number, hz: number): void => { for (let i = Math.max(0, Math.floor(a * CR)); i < Math.min(n, b * CR); i++) notch[i] = hz; };
  const starts = phrase.syllables.map((s) => s.at);
  for (const s of phrase.syllables) {
    const t = s.at + late + (rnd() - 0.5) * 0.012;
    const a = VOWELS[s.from], b = VOWELS[s.to];
    const end = t + s.dur;
    let open2 = 0.055;
    if (s.on === 'm' || s.on === 'n') {
      const q = NASALS[s.on];
      mouth.push([t - 0.1, q], [t - 0.012, q]);
      nk.push([t - 0.13, 0], [t - 0.11, 1], [t - 0.014, 1], [t + 0.02, 0]);
      vk.push([t - 0.14, 0], [t - 0.09, 0.75], [t, 0.8], [t + 0.05, 1]);
      notchAt(t - 0.15, t + 0.05, q[4]);
    } else if (s.on === 'h') {
      mouth.push([t - 0.12, a]);
      vk.push([t - 0.09, 0], [t - 0.02, 0.12], [t + 0.05, 1]);
      ak.push([t - 0.13, 0], [t - 0.07, 3.2], [t, 2], [t + 0.09, 0]);
    } else if (s.on === 'y' || s.on === 'w') {
      const q = VOWELS[s.on === 'y' ? 'i' : 'u'];
      mouth.push([t - 0.1, q], [t - 0.03, q]);
      open2 = 0.1;
      vk.push([t - 0.12, 0], [t - 0.05, 0.6], [t + 0.08, 1]);
    } else if (s.on === 'r') {
      mouth.push([t - 0.05, [420, 1350, 2050, 3200]], [t - 0.01, [400, 1350, 1950, 3200]]);
      vk.push([t - 0.045, 0.9], [t - 0.022, 0.22], [t - 0.006, 0.25], [t + 0.02, 1]);
    } else if (s.on === 'd') {
      const q = [280, 1650, 2650, 3400];
      mouth.push([t - 0.07, q], [t - 0.005, q]);
      vk.push([t - 0.085, 0.8], [t - 0.06, 0.13], [t - 0.008, 0.13], [t + 0.03, 1]);
    } else {
      // No consonant: the voice comes in over a little breath.
      mouth.push([t - 0.05, a]);
      vk.push([t - 0.03, 0], [t + 0.045, 1]);
      ak.push([t - 0.06, 0], [t - 0.01, 0.8], [t + 0.06, 0]);
    }
    mouth.push([t + open2, a], [t + Math.max(open2 + 0.02, s.dur * 0.45), a.map((x, i) => x * 0.6 + b[i] * 0.4)], [end - 0.06, b]);
    if (s.end === 'm' || s.end === 'n') {
      const q = NASALS[s.end], hum = Math.min(0.45, s.dur * 0.4);
      mouth.push([end - hum, b], [end - hum + 0.09, q], [end, q]);
      nk.push([end - hum, 0], [end - hum + 0.08, 1], [end + 0.03, 1], [end + 0.06, 0]);
      notchAt(end - hum - 0.02, end + 0.1, q[4]);
    }
    const joined = starts.some((x) => x > s.at + 0.02 && x + late - end < 0.09);
    if (s.end === 'cut') vk.push([end - 0.03, 1], [end, 0]);
    else if (joined) vk.push([end - 0.02, 1]);
    else {
      const r = Math.min(0.28, s.dur * 0.3);
      vk.push([end - r, 1], [end - r * 0.35, 0.35], [end + 0.05, 0]);
      ak.push([end - r, 0], [end - r * 0.3, 1.4], [end + 0.06, 0]);
    }
  }
  mouth.sort((x, y) => x[0] - y[0]);
  yield;
  const F: Float32Array[] = [];
  for (let j = 0; j < 4; j++) {
    F.push(soften(curve(mouth.map(([t, q]) => [t, q[j]] as const), n), 26));
    yield;
  }
  const voice = soften(curve(vk, n), 14), nose = soften(curve(nk, n), 14), puff = soften(curve(ak, n), 24);
  yield;
  const effort = soften(curve(phrase.effort, n, late), 50);
  const breath = curve(phrase.breath ?? [[0, 0]], n, late);
  const ring = who.ring ?? 0;
  const gain = new Float32Array(n), hiss = new Float32Array(n), rd = new Float32Array(n), rough = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const e = clamp(effort[i], 0, 1) * (1 + 0.022 * we[i]);
    let f1 = F[0][i] * size * (1 + 0.012 * w1[i]) * (1 + 0.12 * (e - 0.5));
    // Singers open the mouth to follow a high note.
    if (nose[i] < 0.5) f1 = Math.max(f1, f0[i] * 1.04);
    F[0][i] = f1;
    F[1][i] = Math.max(F[1][i] * size * (1 + 0.012 * wd[i]), f1 + 220 * size);
    F[2][i] = (F[2][i] + (2750 - F[2][i]) * ring * 0.6) * size;
    F[3][i] = (F[3][i] + (3100 - F[3][i]) * ring) * size;
    const v = voice[i];
    gain[i] = 10 ** (((e - 1) * 26) / 20) * v * (1 - 0.35 * thin[i]);
    hiss[i] = gain[i] * (0.35 + 1.1 * (1 - e) + breath[i] * 1.6 + puff[i] + 1.2 * thin[i]) + (v < 0.6 ? puff[i] * 0.25 * e : 0);
    rd[i] = clamp(2.15 - 1.65 * e - (who.press ?? 0) + 0.75 * thin[i] + 0.5 * breath[i] + (v > 0 ? 0.9 * (1 - v) : 0), 0.32, 2.6);
    rough[i] = (who.jitter ?? 0.0045) * (1 + 2 * thin[i] + 1.5 * (1 - e));
  }
  yield;

  // The voice itself.
  const N = Math.floor(phrase.seconds * sr);
  const out = new Float32Array(N);
  const upper = UPPER.map((f, i) => [(ring ? (i ? f : 3650) : f) * size, UPPER_BW[i] * size]).filter(([f]) => f < sr * 0.44);
  const NF = 4 + upper.length;
  const A = new Float64Array(NF), B = new Float64Array(NF), C = new Float64Array(NF), y1 = new Float64Array(NF), y2 = new Float64Array(NF);
  const T = 1 / sr, PI2T = 2 * Math.PI * T;
  const reson = (j: number, f: number, bw: number): void => {
    const r = Math.exp(-Math.PI * bw * T);
    C[j] = -r * r;
    B[j] = 2 * r * Math.cos(PI2T * f);
    A[j] = 1 - B[j] - C[j];
  };
  upper.forEach(([f, bw], j) => reson(4 + j, f, bw));
  const growl = who.growl ?? 0;
  const nr = Math.exp(-Math.PI * 110 * T);
  const pc = -nr * nr, pb = 2 * nr * Math.cos(PI2T * 270), pa = 1 - pb - pc;
  // The breath is bright by the ear's measure, whatever the sample rate.
  const hissK = 0.045 * Math.sqrt(sr / 88200);
  let zb = 0, za = 1;
  let ph = 0, odd = false, jf = 1, ja = 1, slow = 0, hp = 0, hx = 0, py1 = 0, py2 = 0, zx1 = 0, zx2 = 0;
  const norm = (): number => rnd() + rnd() + rnd() + rnd() - 2; // about 0.58 wide
  for (let i = 0; i < N; i++) {
    const x = (i / sr) * CR;
    const k = x | 0, u = x - k;
    if ((i & 15) === 0) {
      if ((i & 511) === 0 && i) yield;
      if (gain[k] === 0 && gain[k + 1] === 0 && hiss[k] === 0 && hiss[k + 1] === 0 && Math.abs(y1[NF - 1]) < 1e-7) {
        i += 15; // silence between phrases costs nothing
        continue;
      }
      const e = clamp(effort[k], 0, 1), no = nose[k];
      const at = (c: Float32Array): number => c[k] + (c[k + 1] - c[k]) * u;
      reson(0, at(F[0]), (65 + 45 * (1 - e) + 70 * no + 30 * thin[k]) * size);
      reson(1, at(F[1]), (85 + 90 * no) * size);
      reson(2, at(F[2]), (115 + 80 * no) * size);
      reson(3, at(F[3]), (150 + 60 * no) * size);
      zb = 2 * nr * Math.cos(PI2T * (270 + (notch[k] - 270) * no));
      za = 1 - zb - pc;
    }
    ph += (f0[k] + (f0[k + 1] - f0[k]) * u) * jf * T;
    if (ph >= 1) {
      ph -= 1;
      odd = !odd;
      const j = rough[k];
      slow = 0.85 * slow + norm() * 0.85;
      jf = 1 + j * (0.85 * norm() + 0.6 * slow) + (odd ? 0.045 : -0.045) * growl;
      ja = Math.max(0.1, 1 + j * 9 * norm() - (odd ? 0.62 * growl : 0));
    }
    const r = ((rd[k] - RD_MIN) / (RD_MAX - RD_MIN)) * (RD_N - 1);
    const ri = r | 0, ru = r - ri;
    const p = ph * TAB_N, pi = p | 0, pu = p - pi;
    const o0 = ri * (TAB_N + 1) + pi, o1 = o0 + TAB_N + 1;
    const s0 = tab[o0] + (tab[o0 + 1] - tab[o0]) * pu, s1 = tab[o1] + (tab[o1 + 1] - tab[o1]) * pu;
    let s = (s0 + (s1 - s0) * ru) * ja;
    if (growl) s *= 1 - growl * 0.45 * (0.5 + 0.5 * Math.cos(Math.PI * (odd ? ph + 1 : ph)));
    const te = open[ri];
    const w = (rnd() + rnd() - 1) * 2.45;
    hp = w - hx + 0.6 * hp;
    hx = w;
    const g = gain[k] + (gain[k + 1] - gain[k]) * u, h = hiss[k] + (hiss[k + 1] - hiss[k]) * u;
    let v = g * s + h * hp * hissK * (0.35 + (ph < te ? 1.1 * Math.sin((Math.PI * ph) / te) : 0));
    // The nose: one resonance and one gap.
    const y = pa * v + pb * py1 + pc * py2;
    py2 = py1; py1 = y;
    const z = (y - zb * zx1 - pc * zx2) / za;
    zx2 = zx1; zx1 = y;
    v += (z - v) * nose[k];
    for (let j = 0; j < NF; j++) {
      v = A[j] * v + B[j] * y1[j] + C[j] * y2[j];
      y2[j] = y1[j];
      y1[j] = v;
    }
    out[i] = v;
  }
  return out;
}

/** Evens out a solo voice (loud cries come down toward the quiet ones) and sets its level. */
export function levelled(x: Float32Array<ArrayBuffer>, sr: number, level: number, ratio = 2.6): Float32Array<ArrayBuffer> {
  const hop = Math.floor(sr * 0.02);
  const m = Math.ceil(x.length / hop) + 1;
  const env = new Float32Array(m);
  for (let k = 0; k < m; k++) {
    let s = 0;
    const a = Math.max(0, (k - 1) * hop), b = Math.min(x.length, (k + 1) * hop);
    for (let i = a; i < b; i++) s += x[i] * x[i];
    env[k] = Math.sqrt(s / Math.max(1, b - a));
  }
  const top = env.reduce((a, b) => Math.max(a, b), 1e-9);
  const loud = env.filter((e) => e > top * 0.05);
  const ref = Math.sqrt(loud.reduce((a, e) => a + e * e, 0) / Math.max(1, loud.length)) || 1e-9;
  const knee = ref * 0.55;
  const g = env.map((e) => (e > knee ? (e / knee) ** (1 / ratio - 1) : 1));
  for (let i = 0; i < x.length; i++) {
    const k = (i / hop) | 0, u = i / hop - k;
    x[i] *= ((g[k] + (g[Math.min(m - 1, k + 1)] - g[k]) * u) * level) / knee;
  }
  return x;
}

/* --------------------------------------------------------------------------- rendered phrases */

/** Something to sing, and the name it is kept under. */
export interface Take {
  key: string;
  render: (ctx: BaseAudioContext) => Generator<void, AudioBuffer, void>;
}

interface Booth {
  takes: Map<string, AudioBuffer>;
  queue: Take[];
  working: boolean;
  live: boolean;
  playing: Set<{ src: AudioBufferSourceNode; g: GainNode }>;
}

/** Rendered phrases kept at once (each is 1 to 2.5 MB). */
const KEEP_TAKES = 10;
const booths = new WeakMap<BaseAudioContext, Booth>();

function booth(ctx: BaseAudioContext): Booth {
  let b = booths.get(ctx);
  if (!b) {
    b = { takes: new Map(), queue: [], working: false, live: typeof AudioContext !== 'undefined' && ctx instanceof AudioContext, playing: new Set() };
    booths.set(ctx, b);
  }
  return b;
}

function keepTake(b: Booth, key: string, buf: AudioBuffer): void {
  b.takes.set(key, buf);
  while (b.takes.size > KEEP_TAKES) b.takes.delete(b.takes.keys().next().value as string);
}

function* rehearse(ctx: BaseAudioContext, b: Booth): SliceJob {
  try {
    for (let next = b.queue.shift(); next; next = b.queue.shift()) {
      if (!b.takes.has(next.key)) keepTake(b, next.key, yield* next.render(ctx));
    }
  } finally {
    b.working = false;
  }
}

/** The phrases coming up, soonest first. A live context renders them in idle moments, well before their bar. */
export function rehearseTakes(ctx: BaseAudioContext, takes: Take[]): void {
  const b = booth(ctx);
  if (!b.live) return; // an offline render makes each one as it is sung
  b.queue = takes.filter((t) => !b.takes.has(t.key));
  if (b.queue.length && !b.working) {
    b.working = true;
    runSliced(rehearse(ctx, b));
  } else slicesChanged();
}

/** Sings a take at `time`. On a live context a phrase that is not ready is left out rather than holding up the music. */
export function playTake(ctx: BaseAudioContext, out: AudioNode, take: Take, time: number, gain: number): boolean {
  const b = booth(ctx);
  let buf = b.takes.get(take.key);
  if (!buf) {
    if (b.live) return false;
    buf = runNow(take.render(ctx));
    keepTake(b, take.key, buf);
  } else {
    b.takes.delete(take.key); // most recently used last
    b.takes.set(take.key, buf);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(out);
  const entry = { src, g };
  b.playing.add(entry);
  src.onended = () => {
    b.playing.delete(entry);
    src.disconnect();
    g.disconnect();
  };
  src.start(time);
  return true;
}

/** The singers fall silent (the piece ends, or its station asks), and nothing more is rendered until asked for. */
export function hushTakes(ctx: BaseAudioContext): void {
  const b = booths.get(ctx);
  if (!b) return;
  b.queue = [];
  const now = ctx.currentTime;
  for (const { src, g } of b.playing) {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.setTargetAtTime(0, now, 0.15);
    try { src.stop(now + 0.9); } catch { /* already over */ }
  }
}

/** Development and tests. */
export function boothStats(ctx: BaseAudioContext): { takes: number; queued: number; playing: number; cap: number } {
  const b = booth(ctx);
  return { takes: b.takes.size, queued: b.queue.length + (b.working ? 1 : 0), playing: b.playing.size, cap: KEEP_TAKES };
}
