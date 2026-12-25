import { StationVoice as Voice } from '../instruments';
import type { StationBarInfo } from '../styles';
import { midiToFreq, SCALES } from '../theory';
import { Keep, pick, placeIn } from './v6kit';

/**
 * Desert Acoustic — physically modeled LF-glottal vocal & throat-chant engine (v3 lab port).
 *
 * Bundled inside Desert Acoustic's lazy chunk (zero initial bundle cost, zero samples, zero Math.random).
 *  - Pre-renders deterministic 2.0 s seamless Liljencrants-Fant (LF) glottal excitation buffers lazily
 *    on first use of each voice: pink-smoothed jitter/shimmer, optional ventricular false-fold period
 *    doubling (f0/2 rattle), glottal-synchronous turbulent air, 1-pole DC blocker, 45 ms crossfade.
 *  - Parallel high-rejection cavity vocal tracts with nasal anti-resonance notch and darkening lung LP.
 *  - Five modes driven by `cfg.desertVoice`: `full`, `cry`, `kargyraa`, `monastery`, `sygyt`.
 */

type Ctx = BaseAudioContext;
type VowelKey = 'oo' | 'oh' | 'ah' | 'ae' | 'mm';

const VOWEL: Record<VowelKey, readonly [number, number, number]> = {
  oo: [315, 720, 2380],
  oh: [470, 890, 2580],
  ah: [730, 1220, 2760],
  ae: [810, 1540, 2900],
  mm: [245, 960, 2120],
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface GlottalOpts {
  seed: number;
  f0: number;
  duration?: number;
  oq: number;
  skew: number;
  jitter: number;
  shimmer: number;
  doubling: number;
  shift?: number;
  breathAmt: number;
  breathCutoff: number;
}

function makeGlottalBuffer(ctx: Ctx, opts: GlottalOpts): AudioBuffer {
  const {
    seed,
    f0,
    duration = 2.0,
    oq,
    skew,
    jitter,
    shimmer,
    doubling,
    shift = 0.08,
    breathAmt,
    breathCutoff,
  } = opts;

  const sr = ctx.sampleRate;
  const targetLen = Math.floor(sr * duration);
  const xfade = Math.floor(sr * 0.045);
  const totalLen = targetLen + xfade;
  const raw = new Float32Array(totalLen);
  const rng = mulberry32(seed);

  let phase = 0;
  let cycle = 0;
  let jState = 0;
  let sState = 0;
  let cycPeriod = sr / f0;
  let cycAmp = 1.0;
  let cycOq = oq;
  let bnLp = 0;
  let bnLp2 = 0;
  const bnA = Math.min(0.95, (2 * Math.PI * breathCutoff) / sr);
  let dcX = 0;
  let dcY = 0;
  const dcR = 1 - (2 * Math.PI * 18) / sr;

  for (let i = 0; i < totalLen; i++) {
    if (phase >= 1.0) {
      phase -= 1.0;
      cycle++;
      jState = jState * 0.62 + (rng() * 2 - 1) * 0.38;
      sState = sState * 0.58 + (rng() * 2 - 1) * 0.42;
      const isOdd = (cycle & 1) === 1;
      const dblShift = doubling > 0 ? (isOdd ? shift : -shift) : 0;
      const dblAmp = doubling > 0 ? (isOdd ? 1.0 - doubling * (0.85 + 0.3 * rng()) : 1.0 + doubling * 0.18) : 1.0;
      cycOq = Math.max(0.35, Math.min(0.82, oq + (doubling > 0 && isOdd ? 0.08 : 0) + jState * 0.02));
      const periodMul = Math.max(0.82, Math.min(1.22, 1.0 + dblShift + jState * jitter));
      cycPeriod = (sr / f0) * periodMul;
      cycAmp = Math.max(0.18, dblAmp * (1.0 + sState * shimmer));
    }

    const u = phase;
    const te = cycOq;
    const tp = te * skew;
    let g = 0;
    let openEnv = 0;

    if (u < tp) {
      const x = u / tp;
      g = Math.sin(Math.PI * x) * 0.62;
      openEnv = 0.5 * (1 - Math.cos(Math.PI * x));
    } else if (u < te) {
      const x = (u - tp) / Math.max(0.001, te - tp);
      g = -Math.pow(x, 1.45);
      openEnv = 1.0 - 0.85 * x;
    } else {
      const x = (u - te) / Math.max(0.001, 1.0 - te);
      const ta = 0.16 + 0.08 * doubling;
      const e1 = Math.exp(-x / ta);
      const eEnd = Math.exp(-1.0 / ta);
      g = -((e1 - eEnd) / (1.0 - eEnd));
      openEnv = 0.12 * (1.0 - x);
    }

    const w = rng() * 2 - 1;
    bnLp += bnA * (w - bnLp);
    bnLp2 += bnA * 0.72 * (bnLp - bnLp2);
    const air = bnLp2 * (0.2 + 0.8 * openEnv) * breathAmt;

    const x0 = g * cycAmp + air;
    const y = x0 - dcX + dcR * dcY;
    dcX = x0;
    dcY = y;
    raw[i] = y;
    phase += 1.0 / cycPeriod;
  }

  const buf = ctx.createBuffer(1, targetLen, sr);
  const out = buf.getChannelData(0);
  let maxAbs = 0;
  for (let i = 0; i < targetLen; i++) {
    let s = raw[i];
    if (i < xfade) {
      const k = i / xfade;
      s = raw[i] * Math.sin(k * Math.PI * 0.5) + raw[targetLen + i] * Math.cos(k * Math.PI * 0.5);
    }
    out[i] = s;
    const a = Math.abs(s);
    if (a > maxAbs) maxAbs = a;
  }
  const norm = maxAbs > 1e-6 ? 0.85 / maxAbs : 1;
  for (let i = 0; i < targetLen; i++) out[i] *= norm;
  return buf;
}

function makeDriveCurve(amount = 1.9): Float32Array<ArrayBuffer> {
  const n = 2048;
  const c = new Float32Array(new ArrayBuffer(n * 4));
  const denom = Math.tanh(amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = Math.tanh((x + 0.08 * x * x) * amount) / denom;
  }
  return c;
}

interface MonkSpec {
  seed: number;
  pan: number;
  tract: number;
  delayFrac: number;
  oq: number;
  dbl: number;
  j: number;
  s: number;
  sag: number;
  buf?: AudioBuffer;
}

interface VocalBank {
  driveCurve: Float32Array<ArrayBuffer>;
  cry?: AudioBuffer;
  karg?: AudioBuffer;
  sygyt?: AudioBuffer;
  monks: MonkSpec[];
}

const banksByCtx = new WeakMap<Ctx, VocalBank>();

function getBank(ctx: Ctx): VocalBank {
  let b = banksByCtx.get(ctx);
  if (!b) {
    b = {
      driveCurve: makeDriveCurve(1.9),
      monks: [
        { seed: 4101, pan: -0.78, tract: 0.69, delayFrac: 0.06, oq: 0.62, dbl: 0.72, j: 0.025, s: 0.18, sag: -18 },
        { seed: 4202, pan: -0.38, tract: 0.73, delayFrac: 0.072, oq: 0.58, dbl: 0.58, j: 0.02, s: 0.15, sag: -12 },
        { seed: 4303, pan: 0.0, tract: 0.76, delayFrac: 0.084, oq: 0.6, dbl: 0.68, j: 0.023, s: 0.17, sag: -15 },
        { seed: 4404, pan: 0.38, tract: 0.72, delayFrac: 0.096, oq: 0.63, dbl: 0.64, j: 0.022, s: 0.19, sag: -21 },
        { seed: 4505, pan: 0.78, tract: 0.8, delayFrac: 0.108, oq: 0.57, dbl: 0.52, j: 0.019, s: 0.14, sag: -10 },
      ],
    };
    banksByCtx.set(ctx, b);
  }
  return b;
}

function getCryBuf(ctx: Ctx, bank: VocalBank): AudioBuffer {
  if (!bank.cry) {
    bank.cry = makeGlottalBuffer(ctx, {
      seed: 1001, f0: 329.628, duration: 2.0, oq: 0.54, skew: 0.8,
      jitter: 0.0085, shimmer: 0.095, doubling: 0.0, breathAmt: 0.16, breathCutoff: 2200,
    });
  }
  return bank.cry;
}

function getKargBuf(ctx: Ctx, bank: VocalBank): AudioBuffer {
  if (!bank.karg) {
    bank.karg = makeGlottalBuffer(ctx, {
      seed: 2003, f0: 73.416, duration: 2.0, oq: 0.6, skew: 0.76,
      jitter: 0.022, shimmer: 0.17, doubling: 0.66, shift: 0.095, breathAmt: 0.24, breathCutoff: 880,
    });
  }
  return bank.karg;
}

function getSygytBuf(ctx: Ctx, bank: VocalBank): AudioBuffer {
  if (!bank.sygyt) {
    bank.sygyt = makeGlottalBuffer(ctx, {
      seed: 3007, f0: 73.416, duration: 2.0, oq: 0.42, skew: 0.84,
      jitter: 0.011, shimmer: 0.1, doubling: 0.0, breathAmt: 0.2, breathCutoff: 1950,
    });
  }
  return bank.sygyt;
}

function getMonkBuf(ctx: Ctx, mk: MonkSpec): AudioBuffer {
  if (!mk.buf) {
    mk.buf = makeGlottalBuffer(ctx, {
      seed: mk.seed, f0: 73.416, duration: 2.0, oq: mk.oq, skew: 0.75,
      jitter: mk.j, shimmer: mk.s, doubling: mk.dbl, shift: 0.085, breathAmt: 0.22, breathCutoff: 820,
    });
  }
  return mk.buf;
}

interface ThroatBus {
  out: AudioNode;
  comp: DynamicsCompressorNode;
  makeup: GainNode;
}

const vocalKeep = new Keep();
const throatByCtx = new WeakMap<Ctx, ThroatBus>();

function getThroatComp(ctx: Ctx, out: AudioNode): DynamicsCompressorNode {
  const have = throatByCtx.get(ctx);
  if (have && have.out === out) return have.comp;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -22;
  comp.knee.value = 8;
  comp.ratio.value = 8.5;
  comp.attack.value = 0.008;
  comp.release.value = 0.32;
  const makeup = ctx.createGain();
  makeup.gain.value = 1.48;
  comp.connect(makeup);
  makeup.connect(out);
  throatByCtx.set(ctx, { out, comp, makeup });
  vocalKeep.add(ctx, [comp, makeup], [makeup.gain]);
  return comp;
}

const vocalBusByCtx = new WeakMap<Ctx, { out: AudioNode; bus: GainNode }>();

function getVocalBus(ctx: Ctx, out: AudioNode): GainNode {
  const have = vocalBusByCtx.get(ctx);
  if (have && have.out === out) return have.bus;
  const bus = ctx.createGain();
  bus.gain.value = 0.8;
  // Half of the throat voices' energy sits under 300 Hz, where the drone and the bass already are and small
  // speakers play nothing: there it only makes the mix louder. Less of it, and more of the vowels.
  const low = ctx.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 220;
  low.gain.value = -8;
  const vowel = ctx.createBiquadFilter();
  vowel.type = 'peaking';
  vowel.frequency.value = 900;
  vowel.Q.value = 0.6;
  vowel.gain.value = 2;
  bus.connect(low).connect(vowel).connect(out);
  vocalBusByCtx.set(ctx, { out, bus });
  vocalKeep.add(ctx, [bus, low, vowel], [bus.gain]);
  return bus;
}

/** Retires long-lived Desert vocal compressor and master bus nodes cleanly on station teardown or mode switch. */
export function retireDesertVocals(ctx: Ctx): void {
  throatByCtx.delete(ctx);
  vocalBusByCtx.delete(ctx);
  vocalKeep.retire(ctx, 0.45, 2.2);
}

function scaleNoteNear(key: number, scale: readonly number[], degIdx: number, center: number): number {
  const len = scale.length;
  const wrapped = ((degIdx % len) + len) % len;
  const pc = (key + scale[wrapped]) % 12;
  let m = placeIn(pc, Math.floor(center - 6));
  while (m < center - 6) m += 12;
  while (m > center + 6) m -= 12;
  return m;
}

function buildCavityTract(
  ctx: Ctx, src: AudioNode, ts: number, dur: number,
  vowels: readonly [VowelKey, VowelKey, VowelKey],
  tractScale: number, chestGain = 0.65, lpHz = 1550
): BiquadFilterNode {
  const sum = ctx.createGain();
  const [va, vb, vc] = vowels.map((k) => VOWEL[k]);

  const chest = ctx.createBiquadFilter();
  chest.type = 'lowpass';
  chest.frequency.value = 165;
  chest.Q.value = 0.8;
  const cG = ctx.createGain();
  cG.gain.value = chestGain;
  src.connect(chest).connect(cG).connect(sum);

  const fQs = [5.2, 6.8, 7.6];
  const fGs = [1.45, 0.92, 0.42];
  for (let i = 0; i < 3; i++) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = fQs[i];
    bp.frequency.setValueAtTime(va[i] * tractScale, ts);
    bp.frequency.exponentialRampToValueAtTime(vb[i] * tractScale, ts + dur * 0.42);
    bp.frequency.exponentialRampToValueAtTime(vc[i] * tractScale, ts + dur * 0.86);
    const g = ctx.createGain();
    g.gain.value = fGs[i];
    src.connect(bp).connect(g).connect(sum);
  }

  const notch = ctx.createBiquadFilter();
  notch.type = 'notch';
  notch.frequency.value = 1120 * tractScale;
  notch.Q.value = 2.8;
  const outLp = ctx.createBiquadFilter();
  outLp.type = 'lowpass';
  outLp.frequency.setValueAtTime(lpHz, ts);
  outLp.frequency.exponentialRampToValueAtTime(Math.max(480, lpHz * 0.56), ts + dur * 0.95);
  sum.connect(notch).connect(outLp);
  return outLp;
}

function triggerOnsetPuff(
  ctx: Ctx, dest: AudioNode, pinkBuf: AudioBuffer, ts: number, dur: number,
  freq: number, level: number, offset: number
): void {
  const start = Math.max(ctx.currentTime, ts);
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = pinkBuf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 1.6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, level), start + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(bp).connect(g).connect(v.to(dest));
  src.start(start, offset % Math.max(0.5, pinkBuf.duration * 0.7));
  src.stop(start + dur + 0.05);
}

const CRY_VOWELS: ReadonlyArray<readonly [VowelKey, VowelKey, VowelKey]> = [
  ['oo', 'ah', 'ae'],
  ['oh', 'ae', 'ah'],
  ['oh', 'ah', 'oo'],
  ['ae', 'ah', 'oh'],
];

function playDesertCryV3(
  info: StationBarInfo, vocalOut: AudioNode, bank: VocalBank,
  inten: number, levelScale: number
): void {
  const { ctx, buffers, cfg, time, barSec, key, absBar, section, scale } = info;
  const melSeed = cfg.layerSeeds?.melody ?? cfg.seed;
  const keyPc = ((key % 12) + 12) % 12;
  const chordPc = ((info.chord.rootPc % 12) + 12) % 12;
  const sc: readonly number[] = scale && scale.length ? scale : SCALES.phrygian;
  const quiet = section === 'intro' || section === 'outro' || section === 'breakdown';
  const peak = section === 'peak' || section === 'peak2';
  const center = peak ? 71 : quiet ? 65 : 68;
  const cryBuf = getCryBuf(ctx, bank);
  const baseHz = 329.628; // E4

  // Deterministic 1–3 note melismatic phrase scaled to barSec
  const count = quiet ? 1 : peak && pick(melSeed, absBar, 301) > 0.32 ? 3 : pick(melSeed, absBar, 303) > 0.38 ? 2 : 1;
  const startDeg = Math.floor(pick(melSeed, absBar, 307) * sc.length);
  const dir = pick(melSeed, absBar, 311) < 0.5 ? 1 : -1;
  const span = barSec * 0.88;
  const startOffset = barSec * (0.04 + 0.06 * pick(melSeed, absBar, 313));
  const noiseSpan = Math.max(0.5, buffers.pink.duration * 0.7);

  let prev = center;
  for (let ni = 0; ni < count; ni++) {
    const slotFrac = count === 1 ? 0.72 : count === 2 ? (ni === 0 ? 0.52 : 0.44) : (ni === 0 ? 0.4 : ni === 1 ? 0.32 : 0.25);
    const at = startOffset + (ni === 0 ? 0 : ni === 1 ? span * (count === 2 ? 0.5 : 0.38) : span * 0.69);
    const dur = Math.max(0.75, span * slotFrac);
    const ts = time + at;
    const stop = ts + dur + 1.4;

    const m0 = scaleNoteNear(keyPc, sc, startDeg + ni * dir, ni === 0 ? center : prev);
    const m1 = ni === 0 && pick(melSeed, absBar, 317, ni) < 0.7
      ? scaleNoteNear(keyPc, sc, startDeg + (ni + 1) * dir, m0)
      : m0;
    prev = m1;
    const grace = ni === 0 && pick(melSeed, absBar, 319) < 0.58
      ? scaleNoteNear(keyPc, sc, startDeg + (ni + 1) * dir, m1)
      : 0;
    const iv = ((m1 - keyPc) % 12 + 12) % 12;
    const chordIv = ((chordPc - keyPc) % 12 + 12) % 12;
    const bend = (iv === 1 || iv === 8) && iv !== chordIv ? -(18 + Math.round(pick(melSeed, absBar, 323, ni) * 8)) : 0;
    const catchOn = ni === 0 || pick(melSeed, absBar, 329, ni) < 0.35;
    const exhale = ni === count - 1 || pick(melSeed, absBar, 331, ni) < 0.4;
    const vowels = CRY_VOWELS[Math.floor(pick(melSeed, absBar, 337, ni) * CRY_VOWELS.length)];

    const r0 = midiToFreq(m0) / baseHz;
    const r1 = midiToFreq(m1) / baseHz;
    const glideT = Math.min(0.26, dur * 0.22);

    const v = new Voice(ctx);
    const src = v.src(ctx.createBufferSource());
    src.buffer = cryBuf;
    src.loop = true;

    const vib = v.src(ctx.createOscillator());
    vib.frequency.setValueAtTime(5.1, ts);
    vib.frequency.linearRampToValueAtTime(6.1, ts + dur);
    const vFmG = ctx.createGain();
    vFmG.gain.setValueAtTime(0, ts);
    vFmG.gain.setValueAtTime(0, ts + Math.min(0.42, dur * 0.32));
    vFmG.gain.linearRampToValueAtTime(14 + inten * 11, ts + Math.min(1.15, dur * 0.72));
    vib.connect(vFmG).connect(src.detune);
    vib.start(ts);
    vib.stop(stop);

    if (catchOn) {
      src.playbackRate.setValueAtTime(r0 * 0.9, ts);
      src.playbackRate.exponentialRampToValueAtTime(r0, ts + 0.055);
    } else {
      src.playbackRate.setValueAtTime(r0, ts);
    }
    if (grace) {
      const rG = midiToFreq(grace) / baseHz;
      src.playbackRate.exponentialRampToValueAtTime(rG, ts + 0.11);
      src.playbackRate.exponentialRampToValueAtTime(r1, ts + 0.22);
    } else {
      src.playbackRate.exponentialRampToValueAtTime(r1, ts + glideT);
    }
    if (bend) {
      src.detune.setValueAtTime(0, ts + dur * 0.45);
      src.detune.linearRampToValueAtTime(bend, ts + dur * 0.86);
    }
    if (exhale) {
      src.detune.linearRampToValueAtTime(bend - 34, ts + dur + 0.18);
    }

    const excite = ctx.createGain();
    src.connect(excite);
    src.start(ts, (absBar * 0.93 + ni * 1.17) % 1.8);
    src.stop(stop);

    // Pre-tract aspirated 'h' onset + trailing exhale sigh
    const asp = v.src(ctx.createBufferSource());
    asp.buffer = buffers.pink;
    asp.loop = true;
    const aspBp = ctx.createBiquadFilter();
    aspBp.type = 'bandpass';
    aspBp.frequency.value = 2300;
    aspBp.Q.value = 0.85;
    const aspG = ctx.createGain();
    aspG.gain.setValueAtTime(0.0001, ts);
    aspG.gain.linearRampToValueAtTime(0.42, ts + 0.055);
    aspG.gain.exponentialRampToValueAtTime(0.09, ts + 0.3);
    if (exhale) {
      aspG.gain.setValueAtTime(0.09, ts + dur * 0.72);
      aspG.gain.linearRampToValueAtTime(0.32, ts + dur * 0.88);
      aspG.gain.exponentialRampToValueAtTime(0.0001, ts + dur + 0.55);
    }
    asp.connect(aspBp).connect(aspG).connect(excite);
    asp.start(ts, (absBar * 1.3 + ni * 0.7) % noiseSpan);
    asp.stop(stop);

    // External Klatt cascade vocal tract (F1 blends vowel with Bulgarian 2*f0 resonance)
    const f1Hz = midiToFreq(m1);
    const f1Track = Math.max(400, Math.min(1150, f1Hz * 2.0));
    const f1Blend = (vf: number) => vf * (1 - 0.55 * inten) + f1Track * (0.55 * inten);
    const [k0, k1, k2] = vowels.map((k) => VOWEL[k]);

    const rad = ctx.createBiquadFilter();
    rad.type = 'highpass';
    rad.frequency.value = 175;
    rad.Q.value = 0.6;
    const pF1 = ctx.createBiquadFilter();
    pF1.type = 'peaking';
    pF1.Q.value = 3.8;
    pF1.gain.value = 12.0;
    pF1.frequency.setValueAtTime(f1Blend(k0[0]), ts);
    pF1.frequency.exponentialRampToValueAtTime(f1Blend(k1[0]), ts + dur * 0.35);
    pF1.frequency.exponentialRampToValueAtTime(f1Blend(k2[0]), ts + dur * 0.78);
    const pF2 = ctx.createBiquadFilter();
    pF2.type = 'peaking';
    pF2.Q.value = 5.0;
    pF2.gain.value = 10.5;
    pF2.frequency.setValueAtTime(k0[1], ts);
    pF2.frequency.exponentialRampToValueAtTime(k1[1], ts + dur * 0.35);
    pF2.frequency.exponentialRampToValueAtTime(k2[1], ts + dur * 0.78);
    const pF3 = ctx.createBiquadFilter();
    pF3.type = 'peaking';
    pF3.Q.value = 6.2;
    pF3.gain.value = 6.5 + inten * 4.0;
    pF3.frequency.setValueAtTime(k0[2], ts);
    pF3.frequency.exponentialRampToValueAtTime(k1[2], ts + dur * 0.5);
    pF3.frequency.exponentialRampToValueAtTime(k2[2], ts + dur * 0.85);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200 + inten * 2000;

    const drv = ctx.createGain();
    drv.gain.value = 0.3 + inten * 0.45;
    const shaper = ctx.createWaveShaper();
    shaper.curve = bank.driveCurve;
    shaper.oversample = '2x';
    const am = ctx.createGain();
    am.gain.value = 0.94;
    const amD = ctx.createGain();
    amD.gain.setValueAtTime(0, ts);
    amD.gain.linearRampToValueAtTime(0.05, ts + Math.min(1.0, dur * 0.6));
    vib.connect(amD).connect(am.gain);

    const amp = ctx.createGain();
    const noteWeight = count === 1 ? 0.96 : ni === 0 ? 1.0 : ni === count - 1 ? 0.68 : 0.84;
    const pk = (0.54 + inten * 0.16) * noteWeight * levelScale;
    amp.gain.setValueAtTime(0.0001, ts);
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, pk), ts + Math.min(0.18, dur * 0.18));
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, pk * 0.9), ts + dur * 0.7);
    amp.gain.setTargetAtTime(0.0001, ts + dur * 0.76, exhale ? 0.28 : 0.2);

    const pan = (ni % 2 === 0 ? -0.1 : 0.14) + (pick(melSeed, absBar, 347, ni) - 0.5) * 0.12;
    excite.connect(rad).connect(pF1).connect(pF2).connect(pF3).connect(lp)
      .connect(drv).connect(shaper).connect(am).connect(amp).connect(v.to(vocalOut, pan));
  }
}

function playKargyraaV3(
  info: StationBarInfo, vocalOut: AudioNode, bank: VocalBank,
  baseRate: number, inten: number, levelScale: number
): void {
  const { ctx, buffers, time, barSec, absBar, section } = info;
  const comp = getThroatComp(ctx, vocalOut);
  const kargBuf = getKargBuf(ctx, bank);
  const quiet = section === 'intro' || section === 'outro' || section === 'breakdown';
  const phrases: ReadonlyArray<{ at: number; dur: number; v: readonly [VowelKey, VowelKey, VowelKey]; sag: number }> = quiet
    ? [{ at: barSec * 0.04, dur: barSec * 0.84, v: ['oh', 'ah', 'mm'], sag: -16 }]
    : [
        { at: barSec * 0.03, dur: barSec * 0.43, v: ['oh', 'ah', 'mm'], sag: -16 },
        { at: barSec * 0.52, dur: barSec * 0.42, v: ['oo', 'oh', 'mm'], sag: -18 },
      ];

  phrases.forEach((ph, pi) => {
    const ts = time + ph.at;
    const dur = Math.max(0.6, ph.dur);
    const stop = ts + dur + 0.95;
    const v = new Voice(ctx);
    const src = v.src(ctx.createBufferSource());
    src.buffer = kargBuf;
    src.loop = true;
    src.playbackRate.setValueAtTime(baseRate * 0.965, ts);
    src.playbackRate.exponentialRampToValueAtTime(baseRate, ts + 0.16);
    src.detune.setValueAtTime(0, ts + dur * 0.56);
    src.detune.linearRampToValueAtTime(ph.sag, ts + dur);

    triggerOnsetPuff(ctx, comp, buffers.pink, ts - 0.03, 0.12, 760, 0.24 * levelScale, absBar * 0.9 + pi * 1.4);

    const tractOut = buildCavityTract(ctx, src, ts, dur, ph.v, 0.72, 0.92, 1280 + inten * 420);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, ts);
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, 0.86 * levelScale), ts + Math.min(0.24, dur * 0.2));
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, 0.76 * levelScale), ts + dur * 0.78);
    amp.gain.setTargetAtTime(0.0001, ts + dur * 0.82, 0.22);

    tractOut.connect(amp).connect(v.to(comp));
    src.start(ts, (absBar * 1.1 + pi * 1.8) % 1.8);
    src.stop(stop);
  });
}

function playMonasteryV3(
  info: StationBarInfo, vocalOut: AudioNode, bank: VocalBank,
  baseRate: number, inten: number, levelScale: number
): void {
  const { ctx, buffers, time, barSec, absBar } = info;
  const comp = getThroatComp(ctx, vocalOut);

  triggerOnsetPuff(ctx, vocalOut, buffers.pink, time + barSec * 0.01, barSec * 0.09, 1080, 0.26 * levelScale, absBar * 1.7);

  bank.monks.forEach((mk, mi) => {
    const ts = time + mk.delayFrac * barSec;
    const dur = Math.max(0.85, barSec * (0.76 + (mi % 3) * 0.025));
    const stop = ts + dur + 1.1;
    const v = new Voice(ctx);
    const src = v.src(ctx.createBufferSource());
    src.buffer = getMonkBuf(ctx, mk);
    src.loop = true;
    src.playbackRate.setValueAtTime(baseRate * (0.93 + mi * 0.008), ts);
    src.playbackRate.exponentialRampToValueAtTime(baseRate, ts + 0.24 + mi * 0.025);
    src.detune.setValueAtTime((mi - 2) * 3.8, ts);
    src.detune.setValueAtTime((mi - 2) * 3.8, ts + dur * 0.52);
    src.detune.linearRampToValueAtTime((mi - 2) * 3.8 + mk.sag, ts + dur);

    const vowels: readonly [VowelKey, VowelKey, VowelKey] = mi % 2 === 0 ? ['mm', 'oh', 'mm'] : ['oh', 'ah', 'mm'];
    const tractOut = buildCavityTract(ctx, src, ts, dur, vowels, mk.tract, 0.78, 1220 + inten * 380);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, ts);
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, 0.95 * levelScale), ts + 0.26 + mi * 0.035);
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, 0.83 * levelScale), ts + dur * 0.76);
    amp.gain.setTargetAtTime(0.0001, ts + dur * 0.8, 0.26);

    tractOut.connect(amp).connect(v.to(comp, mk.pan));
    src.start(ts, (absBar * 0.7 + mi * 0.81) % 1.8);
    src.stop(stop);
  });
}

function playSygytV3(
  info: StationBarInfo, vocalOut: AudioNode, bank: VocalBank,
  baseRate: number, bassHz: number, inten: number, levelScale: number
): void {
  const { ctx, buffers, cfg, time, barSec, absBar, scale } = info;
  const melSeed = cfg.layerSeeds?.melody ?? cfg.seed;
  const sc: readonly number[] = scale && scale.length ? scale : SCALES.phrygian;
  const isHijaz = sc.includes(4);
  const partials = isHijaz ? [6, 8, 9, 10, 12] : [6, 8, 9, 12];
  const f0 = bassHz;
  const stop = time + barSec + 1.0;
  const v = new Voice(ctx);

  const src = v.src(ctx.createBufferSource());
  src.buffer = getSygytBuf(ctx, bank);
  src.loop = true;
  src.playbackRate.value = baseRate;
  src.detune.setValueAtTime(0, time + barSec * 0.65);
  src.detune.linearRampToValueAtTime(-10, time + barSec);
  src.start(time, (absBar * 1.15) % 1.8);
  src.stop(stop);

  // Path A: dark chest drone
  const droneLp = ctx.createBiquadFilter();
  droneLp.type = 'lowpass';
  droneLp.frequency.value = 340;
  droneLp.Q.value = 1.1;
  const droneAmp = ctx.createGain();
  droneAmp.gain.setValueAtTime(0.0001, time);
  droneAmp.gain.linearRampToValueAtTime(Math.max(0.0002, 1.28 * levelScale), time + 0.42);
  droneAmp.gain.setTargetAtTime(0.0001, time + barSec * 0.88, 0.35);
  src.connect(droneLp).connect(droneAmp).connect(v.to(vocalOut));

  // Path B: oral overtone cavity with subtle breath whisper
  const ovSrc = ctx.createGain();
  src.connect(ovSrc);
  const ovAir = v.src(ctx.createBufferSource());
  ovAir.buffer = buffers.pink;
  ovAir.loop = true;
  const ovAirG = ctx.createGain();
  ovAirG.gain.value = 0.55;
  ovAir.connect(ovAirG).connect(ovSrc);
  ovAir.start(time, (absBar * 0.9) % Math.max(0.5, buffers.pink.duration * 0.7));
  ovAir.stop(stop);

  const bp1 = ctx.createBiquadFilter();
  bp1.type = 'bandpass';
  bp1.Q.value = 22;
  const bp2 = ctx.createBiquadFilter();
  bp2.type = 'bandpass';
  bp2.Q.value = 14;

  // Deterministic 3-step harmonic overtone melody
  let idx = Math.floor(pick(melSeed, absBar, 401) * partials.length);
  const firstH = partials[idx];
  bp1.frequency.setValueAtTime(f0 * firstH, time);
  bp2.frequency.setValueAtTime(f0 * firstH, time);
  for (let s = 0; s < 3; s++) {
    const hA = partials[idx];
    const step = pick(melSeed, absBar, 409, s) < 0.5 ? 1 : -1;
    idx = Math.max(0, Math.min(partials.length - 1, idx + step));
    const hB = partials[idx];
    const ts = time + barSec * (0.05 + s * 0.3);
    const dur = barSec * 0.28;
    bp1.frequency.exponentialRampToValueAtTime(f0 * hA, ts + 0.08);
    bp2.frequency.exponentialRampToValueAtTime(f0 * hA, ts + 0.08);
    bp1.frequency.setValueAtTime(f0 * hA, ts + dur * 0.38);
    bp2.frequency.setValueAtTime(f0 * hA, ts + dur * 0.38);
    bp1.frequency.exponentialRampToValueAtTime(f0 * hB, ts + dur * 0.88);
    bp2.frequency.exponentialRampToValueAtTime(f0 * hB, ts + dur * 0.88);
  }

  const ovAmp = ctx.createGain();
  ovAmp.gain.setValueAtTime(0.0001, time);
  ovAmp.gain.linearRampToValueAtTime(Math.max(0.0002, (5.8 + inten * 1.3) * levelScale), time + 0.5);
  ovAmp.gain.setTargetAtTime(0.0001, time + barSec * 0.86, 0.38);
  const ovPan = absBar % 2 === 0 ? -0.22 : 0.22;
  ovSrc.connect(bp1).connect(bp2).connect(ovAmp).connect(v.to(vocalOut, ovPan));
}

/** Schedules Desert Acoustic's Path 2 dusk vocals (Desert Cry + Kargyraa + Sygyt) for the current bar. */
export function scheduleDesertVocals(info: StationBarInfo, vocalOut: AudioNode): void {
  const { ctx, key, section, absBar, I } = info;
  const bus = getVocalBus(ctx, vocalOut);
  const bank = getBank(ctx);
  const inten = Math.max(0.25, Math.min(1, 0.35 + 0.65 * I.vocals));
  const keyPc = ((key % 12) + 12) % 12;
  const chordPc = ((info.chord.rootPc % 12) + 12) % 12;
  const bassMidi = placeIn(keyPc, 36); // C2..B2
  const bassHz = midiToFreq(bassMidi);
  const isFlat2 = ((chordPc - keyPc + 12) % 12) === 1;
  const rateMul = isFlat2 ? Math.pow(2, 1 / 12) : 1.0;
  const baseRate = (bassHz / 73.416) * rateMul;
  const sygytHz = bassHz * rateMul;

  // Chants & Drone (Path 2): weaves Kargyraa, Sygyt halo, and LF-glottal Desert Cry across the song arc
  const quiet = section === 'intro' || section === 'outro';
  const breakdown = section === 'breakdown';
  const buildOrPeak = section === 'build' || section === 'build2' || section === 'peak' || section === 'peak2';
  if (quiet) {
    if ((info.chapterIndex ?? 0) % 2 === 1) playMonasteryV3(info, bus, bank, baseRate, inten, 0.62);
    else playKargyraaV3(info, bus, bank, baseRate, inten, 0.68);
    playSygytV3(info, bus, bank, baseRate, sygytHz, inten, 0.34);
  } else if (breakdown) {
    playDesertCryV3(info, bus, bank, inten, 0.94);
    playSygytV3(info, bus, bank, baseRate, sygytHz, inten, 0.36);
  } else if (buildOrPeak) {
    playKargyraaV3(info, bus, bank, baseRate, inten, 0.62);
    playSygytV3(info, bus, bank, baseRate, sygytHz, inten, 0.40);
    playDesertCryV3(info, bus, bank, inten, 0.92);
  } else {
    // grooveA / grooveB: call-and-response between Kargyraa and Desert Cry + soft Sygyt halo
    if (absBar % 2 === 0) playKargyraaV3(info, bus, bank, baseRate, inten, 0.64);
    else playDesertCryV3(info, bus, bank, inten, 0.90);
    playSygytV3(info, bus, bank, baseRate, sygytHz, inten, 0.36);
  }
}
