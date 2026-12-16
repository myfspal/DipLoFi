import { filterInPlace, noiseGen } from './acoustic';

/**
 * Procedural impulse responses (no samples), each made once per audio context in a few
 * milliseconds and played through a ConvolverNode:
 *
 *  - `bodyIR`: the wooden body of an acoustic guitar, heard by two close microphones. The strings
 *    are rendered dry and the whole guitar bus goes through this, so the body's resonances stay at
 *    the same frequencies on every fret (baked into each note and repitched, they moved with the
 *    pitch). A direct impulse carries the string itself; around it ring 25-35 decaying wooden modes:
 *    the air (Helmholtz) bloom near 100 Hz, the top plate near 200 Hz, and the body's upper modes
 *    from 400 Hz to 2.4 kHz, plus a short, dark noise tail for the wood's grain. Steel (a dreadnought,
 *    PCS Packout) or nylon (a classical guitar, warmer and darker, Bossa Nova).
 *  - `clubRoomIR`: a small jazz club, wet only (the dry note goes around it): smooth early
 *    reflections from the walls, the low ceiling and the piano lid, then a short diffuse tail of
 *    band-limited noise (160 Hz to 3.8 kHz) that has died away by about 0.3 s. The shared reverb
 *    still adds the long room behind it.
 *
 * Both are deterministic, start without a click, end on a fade, and carry no DC in their tails.
 */

type Ctx = BaseAudioContext;
export type BodyKind = 'steel' | 'nylon';

const CACHE = new WeakMap<Ctx, Map<string, AudioBuffer>>();

function cached(ctx: Ctx, key: string, make: () => AudioBuffer): AudioBuffer {
  let m = CACHE.get(ctx);
  if (!m) CACHE.set(ctx, (m = new Map()));
  let b = m.get(key);
  if (!b) m.set(key, (b = make()));
  return b;
}

/** Adds a decaying sine whose resonance adds about `gain` (linear, relative to a unit impulse) at its peak. */
function addResonance(out: Float32Array, sr: number, f: number, q: number, gain: number, phase: number): void {
  if (f <= 0 || f >= sr * 0.45 || gain === 0) return;
  const tau = q / (Math.PI * f);
  // The spectrum of A·e^(-t/τ)·sin(ωt), sampled, peaks near A·τ·sr/2 at its own frequency.
  const amp = (2 * gain) / (tau * sr);
  const w = (2 * Math.PI * f) / sr;
  const r = Math.exp(-1 / (tau * sr));
  const cr = Math.cos(w) * r;
  const sn = Math.sin(w) * r;
  let re = amp * Math.sin(phase);
  let im = amp * Math.cos(phase);
  const n = Math.min(out.length, Math.ceil(tau * sr * 8));
  for (let i = 0; i < n; i++) {
    out[i] += re;
    const nre = re * cr - im * sn;
    im = re * sn + im * cr;
    re = nre;
  }
}

/** Magnitude of the buffer's spectrum at `f` (a direct DFT bin). */
function magnitudeAt(x: Float32Array, sr: number, f: number): number {
  // A rotating phasor instead of a sine and cosine per sample.
  const w = (2 * Math.PI * f) / sr;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  let c = 1;
  let sn = 0;
  let re = 0;
  let im = 0;
  for (let i = 0; i < x.length; i++) {
    re += x[i] * c;
    im -= x[i] * sn;
    const nc = c * cw - sn * sw;
    sn = sn * cw + c * sw;
    c = nc;
  }
  return Math.hypot(re, im);
}

function fadeOut(x: Float32Array, sr: number, sec: number): void {
  const n = Math.min(x.length, Math.floor(sr * sec));
  for (let i = 0; i < n; i++) x[x.length - n + i] *= 0.5 + 0.5 * Math.cos((Math.PI * i) / n);
}

interface BodyMode { f: number; q: number; gain: number }

/** The body's modes: measured guitar bodies put the air mode near 100 Hz and the top plate near 200 Hz. */
function bodyModes(kind: BodyKind, rnd: () => number, variant: number): BodyMode[] {
  const nylon = kind === 'nylon';
  // Each `variant` is a slightly different instrument (a few per cent on every mode).
  const shift = [0, 0.025, -0.02][((variant % 3) + 3) % 3];
  const tune = (f: number): number => f * (1 + rnd() * 0.02 + shift);
  const modes: BodyMode[] = [
    { f: tune(nylon ? 96 : 102), q: nylon ? 24 : 28, gain: nylon ? 2.0 : 1.7 }, // air (Helmholtz) bloom
    { f: tune(nylon ? 186 : 204), q: 20, gain: nylon ? 1.35 : 1.25 }, // top plate (1,1)
    { f: tune(nylon ? 222 : 238), q: 17, gain: 0.55 }, // back plate
    { f: tune(nylon ? 268 : 292), q: 15, gain: 0.35 },
    { f: tune(nylon ? 330 : 360), q: 14, gain: 0.3 },
  ];
  // Upper wood modes, log-spaced 400 Hz to 2.4 kHz, softer and denser as they rise.
  const count = nylon ? 24 : 27;
  for (let k = 0; k < count; k++) {
    const x = (k + 0.5 * rnd()) / count;
    const f = 400 * Math.pow(2400 / 400, x);
    const fall = nylon ? 1 - 0.55 * x : 1 - 0.35 * x;
    modes.push({ f: tune(f), q: 11 + rnd() * 16, gain: (rnd() < 0.5 ? -1 : 1) * (0.12 + rnd() * 0.22) * fall });
  }
  return modes;
}

/**
 * A guitar body heard by two close microphones (left nearer the neck, a little brighter; right
 * nearer the lower bout, a little rounder). Stereo, `140-180 ms`. `variant` picks one of a few
 * slightly different instruments (0 by default).
 */
export function bodyIR(ctx: Ctx, kind: BodyKind = 'steel', variant = 0): AudioBuffer {
  return cached(ctx, `body:${kind}:${variant}`, () => {
    const sr = ctx.sampleRate;
    const seconds = kind === 'nylon' ? 0.17 : 0.155;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      const rnd = noiseGen(kind === 'nylon' ? 5113 : 3301);
      const modes = bodyModes(kind, rnd, variant);
      // The same instrument in both microphones: the modes agree, their balance and phase differ.
      const ph = noiseGen(77 + ch * 991 + variant * 13);
      for (const m of modes) {
        const lowSide = m.f < 400 ? (ch === 1 ? 1.12 : 0.9) : ch === 0 ? 1.1 : 0.92;
        addResonance(out, sr, m.f, m.q, m.gain * lowSide, (ph() * 0.5 + 0.5) * 0.6);
      }
      // The wood's grain: a short, dark noise tail.
      const tail = new Float32Array(len);
      const nz = noiseGen(911 + ch * 37 + variant * 5);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        tail[i] = nz() * Math.min(1, t / 0.002) * Math.exp(-t / (kind === 'nylon' ? 0.026 : 0.021));
      }
      filterInPlace(tail, sr, 'hp', 140, 0.7);
      filterInPlace(tail, sr, 'lp', kind === 'nylon' ? 2300 : 3200, 0.6);
      for (let i = 0; i < len; i++) out[i] += tail[i] * 0.012;
      // The string itself, straight into the microphone: on sample 0 in both channels (M2), since a
      // 0.4 ms offset comb-filters in mono (notches at 1.25 and 3.75 kHz). The width comes from the body.
      out[0] += 1;
      fadeOut(out, sr, 0.018);
    }
    // Level: the mid band (500 Hz to 3 kHz) passes at unity, so the body adds colour, not loudness.
    const probe = [520, 700, 900, 1150, 1450, 1800, 2200, 2700];
    let sum = 0;
    for (let ch = 0; ch < 2; ch++) for (const f of probe) sum += magnitudeAt(buf.getChannelData(ch), sr, f);
    const k = probe.length * 2 / sum;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] *= k;
    }
    return buf;
  });
}

/** Early reflections of a small club: [delay s, gain, side (-1 left .. 1 right)]. */
const CLUB_TAPS: Array<[number, number, number]> = [
  [0.0068, 0.3, -0.6], [0.0104, 0.26, 0.55], [0.0151, 0.22, -0.25], [0.0197, 0.18, 0.5],
  [0.0243, 0.15, -0.55], [0.0302, 0.12, 0.3], [0.0371, 0.1, -0.4], [0.0446, 0.08, 0.6], [0.0533, 0.06, -0.15],
];

/**
 * A small jazz club, wet only, stereo, `240-320 ms`: smooth early reflections, then a diffuse,
 * band-limited (160 Hz to 3.8 kHz) noise tail that has faded out by the end.
 */
export function clubRoomIR(ctx: Ctx): AudioBuffer {
  return cached(ctx, 'club', () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.29);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      // Early reflections, each smeared over a few samples so none of them clicks.
      for (const [t, g, side] of CLUB_TAPS) {
        const at = Math.floor(t * sr * (ch === 1 ? 1.03 : 1));
        const weight = g * (ch === 0 ? 1 - side * 0.45 : 1 + side * 0.45);
        const smear = Math.max(2, Math.floor(sr * 0.0006));
        for (let i = 0; i < smear && at + i < len; i++) out[at + i] += (weight * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / smear))) / (smear / 2);
      }
      // The diffuse tail: pink-ish noise that builds over 20 ms from about 12 ms and decays.
      const nz = noiseGen(4049 + ch * 7717);
      let p1 = 0;
      let p2 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const w = nz();
        p1 = 0.97 * p1 + 0.03 * w;
        p2 = 0.6 * p2 + 0.4 * w;
        const pink = p1 * 3.2 + p2 * 0.55 + w * 0.12;
        const env = t < 0.012 ? 0 : Math.min(1, (t - 0.012) / 0.02) * Math.exp(-(t - 0.012) / 0.068);
        out[i] += pink * env * 0.055;
      }
      filterInPlace(out, sr, 'hp', 160, 0.7);
      filterInPlace(out, sr, 'hp', 160, 0.7);
      filterInPlace(out, sr, 'lp', 3800, 0.6);
      filterInPlace(out, sr, 'lp', 3800, 0.6);
      fadeOut(out, sr, 0.04);
    }
    // About the energy the five fixed taps had after their band-pass: the room's share stays put.
    let e = 0;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) e += d[i] * d[i];
    }
    const k = Math.sqrt((0.2 * 2) / Math.max(1e-9, e));
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] *= k;
    }
    return buf;
  });
}

/**
 * A ConvolverNode playing `ir` as given (no automatic normalisation: the builders set the level).
 */
export function convolver(ctx: Ctx, ir: AudioBuffer): ConvolverNode {
  const c = ctx.createConvolver();
  c.normalize = false;
  c.buffer = ir;
  return c;
}
