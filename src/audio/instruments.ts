import type { ChoirVoiceId } from '../state';
import type { AudioEffectsBus } from './effects';
import { midiToFreq } from './theory';
import { playRollingBass } from './stations/indie'; // indie
import { playNeonSnare } from './stations/synthwave'; // synthwave
import { playLiquidAirPad, playLiquidBass, playLiquidSnare } from './stations/liquid'; // liquid
import { runNow, runSliced } from './slices';
import {
  addMode,
  filterInPlaceSliced,
  noiseGen,
  playGlideBass,
  playAcousticConga,
  playAcousticMarimba,
  playAcousticSteelpan,
  playAcousticUpright,
  playAcousticVibe,
  playAltoFlute,
  playBowedStrings,
  playBronzeCrash,
  playBronzeHat,
  playBrushSnare,
  playFeltKick,
  playGanzaShaker,
  playNylonBody,
  playWoodRim,
} from './acoustic';

/**
 * Every DipLoFi instrument: 100% synthesized, zero samples downloaded.
 * All voices accept a BaseAudioContext so the same code runs live and in an
 * OfflineAudioContext (used by the audio audit to measure levels objectively).
 *
 * Level convention: each voice peaks at roughly the same loudness for
 * velocity 1.0, so the mixer sliders — not hidden per-instrument constants —
 * decide what the listener hears. (v1 had vocals and leads 18–30 dB under the
 * chords, which is why moving those sliders did nothing audible.)
 */

type Ctx = BaseAudioContext;

/* =========================================================================
 * NOISE + PHYSICALLY-MODELLED SAMPLE BANK (rendered in JS on first use)
 * ========================================================================= */

import type { AmbienceModeId } from '../state';

export interface NoiseBuffers {
  white: AudioBuffer;
  pink: AudioBuffer;
  brown: AudioBuffer;
  hearth: AudioBuffer;
  vinylCrackle: AudioBuffer;
}

function xfadeLoop(d: Float32Array, xf: number): void {
  for (let i = 0; i < xf; i++) {
    const a = i / xf;
    d[i] = d[i] * a + d[d.length - xf + i] * (1 - a);
  }
}

/** Samples per step of the two generators below: a millisecond or two of work each (src/audio/slices.ts). */
const BED_CHUNK = 8192;

/**
 * Café Murmur loops. A generator: on a live context it is run a few milliseconds at a time in the
 * background (all of it at once took 400-470 ms of the main thread and dropped audio).
 */
function* makeCafeBuffers(ctx: Ctx): Generator<void, { cafeMurmur: AudioBuffer; cafeDetail: AudioBuffer }, void> {
  const sr = ctx.sampleRate;
  // 12 s stereo café room murmur: warm room air + 6 overlapping indistinct conversational
  // formant bands turning asynchronously (no intelligible speech, no mechanical LFO pulsing).
  const mLen = Math.floor(sr * 12);
  const cafeMurmur = ctx.createBuffer(2, mLen, sr);
  const mL = cafeMurmur.getChannelData(0);
  const mR = cafeMurmur.getChannelData(1);
  const rnd = noiseGen(4219);

  // Warm cozy room floor (140–650 Hz soft pink bed)
  for (let ch = 0; ch < 2; ch++) {
    const dst = ch === 0 ? mL : mR;
    let b0 = 0, b1 = 0, b2 = 0;
    for (let from = 0; from < mLen; from += BED_CHUNK) {
      const to = Math.min(mLen, from + BED_CHUNK);
      for (let i = from; i < to; i++) {
        const w = rnd();
        b0 = 0.996 * b0 + w * 0.06;
        b1 = 0.975 * b1 + w * 0.14;
        b2 = 0.91 * b2 + w * 0.25;
        dst[i] = (b0 + b1 + b2) * 0.12;
      }
      yield;
    }
    yield* filterInPlaceSliced(dst, sr, 'hp', 120, 0.7);
    yield* filterInPlaceSliced(dst, sr, 'lp', 680, 0.65);
  }

  // 6 distant muffled voice-formant beds at different chest/vowel bands and stereo positions
  const tables: Array<{ f: number; q: number; pan: number; syllHz: number; turnHz: number; ph: number; lvl: number }> = [
    { f: 350, q: 1.8, pan: -0.65, syllHz: 3.1, turnHz: 0.25, ph: 0.2, lvl: 0.26 },
    { f: 520, q: 2.1, pan: 0.58, syllHz: 3.7, turnHz: 0.333, ph: 1.7, lvl: 0.23 },
    { f: 740, q: 2.2, pan: -0.28, syllHz: 4.2, turnHz: 0.167, ph: 3.1, lvl: 0.20 },
    { f: 1020, q: 2.4, pan: 0.32, syllHz: 3.4, turnHz: 0.417, ph: 4.4, lvl: 0.17 },
    { f: 1380, q: 2.5, pan: -0.52, syllHz: 4.5, turnHz: 0.25, ph: 2.5, lvl: 0.13 },
    { f: 1760, q: 2.6, pan: 0.66, syllHz: 3.9, turnHz: 0.333, ph: 5.1, lvl: 0.09 },
  ];
  const scratch = new Float32Array(mLen);
  for (let ti = 0; ti < tables.length; ti++) {
    const tb = tables[ti];
    const trnd = noiseGen(8009 + ti * 389);
    // Exact integer cycles over 12 s so loop boundary is 100% seamless
    const turnW = (2 * Math.PI * Math.max(1, Math.round(tb.turnHz * 12))) / mLen;
    const syllW = (2 * Math.PI * Math.max(1, Math.round(tb.syllHz * 12))) / mLen;
    const syllW2 = (2 * Math.PI * Math.max(1, Math.round((tb.syllHz * 0.63) * 12))) / mLen;
    for (let from = 0; from < mLen; from += BED_CHUNK) {
      const to = Math.min(mLen, from + BED_CHUNK);
      for (let i = from; i < to; i++) {
        const turn = Math.pow(0.5 + 0.5 * Math.sin(i * turnW + tb.ph), 1.6);
        const syll = 0.48 + 0.32 * Math.sin(i * syllW + tb.ph * 2.1) + 0.2 * Math.sin(i * syllW2 + tb.ph * 0.7);
        scratch[i] = trnd() * (0.28 + 0.72 * turn) * Math.max(0.15, syll);
      }
      yield;
    }
    yield* filterInPlaceSliced(scratch, sr, 'bp', tb.f, tb.q);
    yield* filterInPlaceSliced(scratch, sr, 'lp', 2150, 0.7); // strip consonants so speech stays warm & indistinct
    const gL = Math.cos(((tb.pan + 1) * Math.PI) / 4) * tb.lvl;
    const gR = Math.sin(((tb.pan + 1) * Math.PI) / 4) * tb.lvl;
    for (let i = 0; i < mLen; i++) {
      mL[i] += scratch[i] * gL;
      mR[i] += scratch[i] * gR;
    }
    yield;
  }
  const xfM = Math.floor(sr * 0.18);
  xfadeLoop(mL, xfM);
  xfadeLoop(mR, xfM);

  // 17 s stereo detail buffer (prime-ish length vs 12 s -> 204 s before alignment):
  // sparse distant porcelain cup/saucer clinks, soft teaspoon tap, and one quiet espresso steam sigh.
  const dLen = Math.floor(sr * 17);
  const cafeDetail = ctx.createBuffer(2, dLen, sr);
  const dL = cafeDetail.getChannelData(0);
  const dR = cafeDetail.getChannelData(1);
  const clinks: Array<{ sec: number; pan: number; f1: number; f2: number; amp: number; double?: boolean }> = [
    { sec: 2.3, pan: -0.62, f1: 2740, f2: 4380, amp: 0.085, double: true },
    { sec: 7.8, pan: 0.55, f1: 3180, f2: 5120, amp: 0.065 },
    { sec: 12.6, pan: -0.35, f1: 2490, f2: 3940, amp: 0.072, double: true },
    { sec: 15.1, pan: 0.68, f1: 3420, f2: 5490, amp: 0.055 },
  ];
  for (const cl of clinks) {
    const offsets = cl.double ? [0, 0.14] : [0];
    const gL = Math.cos(((cl.pan + 1) * Math.PI) / 4);
    const gR = Math.sin(((cl.pan + 1) * Math.PI) / 4);
    offsets.forEach((off, oi) => {
      const idx = Math.floor((cl.sec + off) * sr);
      const a = cl.amp * (oi === 0 ? 1 : 0.62);
      addMode(dL, sr, cl.f1, a * gL, 0.038, 0.4, idx);
      addMode(dR, sr, cl.f1, a * gR, 0.038, 0.4, idx);
      addMode(dL, sr, cl.f2, a * 0.65 * gL, 0.024, 1.5, idx);
      addMode(dR, sr, cl.f2, a * 0.65 * gR, 0.024, 1.5, idx);
      addMode(dL, sr, cl.f2 * 1.48, a * 0.25 * gL, 0.015, 2.3, idx);
      addMode(dR, sr, cl.f2 * 1.48, a * 0.25 * gR, 0.015, 2.3, idx);
    });
    yield;
  }
  // Distant quiet espresso steam wand sigh at 9.2 s (softly panned right)
  const steamStart = Math.floor(9.2 * sr);
  const steamLen = Math.floor(1.55 * sr);
  const steam = new Float32Array(steamLen);
  const srnd = noiseGen(9911);
  for (let from = 0; from < steamLen; from += BED_CHUNK) {
    const to = Math.min(steamLen, from + BED_CHUNK);
    for (let i = from; i < to; i++) {
      const u = i / steamLen;
      const env = Math.sin(Math.PI * Math.pow(u, 0.72));
      steam[i] = srnd() * env;
    }
    yield;
  }
  yield* filterInPlaceSliced(steam, sr, 'bp', 2600, 1.1);
  yield* filterInPlaceSliced(steam, sr, 'lp', 4200, 0.7);
  for (let i = 0; i < steamLen && steamStart + i < dLen; i++) {
    dL[steamStart + i] += steam[i] * 0.032;
    dR[steamStart + i] += steam[i] * 0.058;
  }
  yield;
  yield* filterInPlaceSliced(dL, sr, 'lp', 5600, 0.65);
  yield* filterInPlaceSliced(dR, sr, 'lp', 5600, 0.65);
  const xfD = Math.floor(sr * 0.12);
  xfadeLoop(dL, xfD);
  xfadeLoop(dR, xfD);

  return { cafeMurmur, cafeDetail };
}

/** One Coastal Surf loop (a generator, like `makeCafeBuffers`: built in the background on a live context). */
function* makeSurfBuffer(ctx: Ctx, seconds: number, seed: number, panDrift: number): Generator<void, AudioBuffer, void> {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  // Asymmetric wave profile: smooth swell -> steep crest -> gentle long foamy backwash
  const waveEnv = (phase: number): { swell: number; crest: number; fizz: number } => {
    const p = ((phase % 1) + 1) % 1;
    // Swell peaks around p = 0.30
    const swell = p < 0.32
      ? Math.pow(Math.sin((p / 0.32) * (Math.PI / 2)), 1.7)
      : Math.pow(Math.max(0, 1 - (p - 0.32) / 0.56), 1.8);
    // Breaking crest peaks sharply around p = 0.38
    const crest = Math.exp(-Math.pow((p - 0.38) / 0.11, 2));
    // White-water receding fizz trails from p = 0.38 to p = 0.88
    const fizz = p < 0.34
      ? 0.05
      : p < 0.44
        ? 0.05 + 0.95 * ((p - 0.34) / 0.1)
        : Math.max(0.05, Math.exp(-(p - 0.44) / 0.22));
    return { swell, crest, fizz };
  };

  for (let ch = 0; ch < 2; ch++) {
    const rnd = noiseGen(seed + ch * 1733);
    const dst = ch === 0 ? L : R;
    const lowArr = new Float32Array(len);
    const midArr = new Float32Array(len);
    const hiArr = new Float32Array(len);
    let brown = 0;
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
    const stereoShift = ch === 0 ? 0 : panDrift; // shoreline wave rolls gently across stereo field

    for (let from = 0; from < len; from += BED_CHUNK) {
      const to = Math.min(len, from + BED_CHUNK);
      for (let i = from; i < to; i++) {
        const w = rnd();
        brown = (brown + 0.026 * w) / 1.026;
        b0 = 0.997 * b0 + w * 0.055;
        b1 = 0.98 * b1 + w * 0.12;
        b2 = 0.92 * b2 + w * 0.22;
        b3 = 0.72 * b3 + w * 0.35;
        const pink = (b0 + b1 + b2 + b3) * 0.16;

        const u = i / len + stereoShift;
        const e = waveEnv(u);
        lowArr[i] = brown * (0.28 + 1.85 * e.swell);
        midArr[i] = pink * (0.14 + 1.05 * e.crest + 0.42 * e.swell);
        hiArr[i] = pink * (0.04 + 0.58 * e.fizz);
      }
      yield;
    }
    yield* filterInPlaceSliced(lowArr, sr, 'lp', 240, 0.6);
    yield* filterInPlaceSliced(midArr, sr, 'bp', 780, 0.65);
    yield* filterInPlaceSliced(hiArr, sr, 'hp', 2100, 0.7);
    yield* filterInPlaceSliced(hiArr, sr, 'lp', 6400, 0.65);
    for (let from = 0; from < len; from += BED_CHUNK * 4) {
      const to = Math.min(len, from + BED_CHUNK * 4);
      for (let i = from; i < to; i++) dst[i] = lowArr[i] * 0.85 + midArr[i] * 0.52 + hiArr[i] * 0.24;
      yield;
    }
    xfadeLoop(dst, Math.floor(sr * 0.2));
  }
  return buf;
}

export function createNoiseBuffers(ctx: Ctx): NoiseBuffers {
  const sr = ctx.sampleRate;

  const white = ctx.createBuffer(1, sr * 2, sr);
  {
    const d = white.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // 5 s stereo pink noise (Paul Kellet's filter) for rain, surf, cabin and breath.
  const pink = ctx.createBuffer(2, sr * 5, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = pink.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.095;
      b6 = w * 0.115926;
    }
    xfadeLoop(d, Math.floor(sr * 0.05));
  }

  // 6 s stereo warm Brownian noise (-6 dB/oct leaky integrator) for deep focus masking.
  const brown = ctx.createBuffer(2, sr * 6, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = brown.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.024 * w) / 1.024;
      d[i] = last * 3.1;
    }
    xfadeLoop(d, Math.floor(sr * 0.08));
  }

  // 8 s warm hearth crackle: soft ember pop clusters + low wood-fire rumble.
  const hearth = ctx.createBuffer(2, sr * 8, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = hearth.getChannelData(ch);
    let rumble = 0;
    let crack = 0;
    let crackLp = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      rumble = rumble * 0.985 + w * 0.015;
      const r = Math.random();
      if (r < 0.00018) crack = (Math.random() * 2 - 1) * (0.45 + Math.random() * 0.55);
      else if (r < 0.0012) crack += (Math.random() * 2 - 1) * 0.14;
      crack *= 0.78;
      crackLp = crackLp * 0.45 + crack * 0.55;
      d[i] = rumble * 1.45 + crackLp * 0.55;
    }
    xfadeLoop(d, Math.floor(sr * 0.08));
  }

  // 9 s vinyl dust loop: hiss floor + sparse pops with a tiny decay tail each.
  const vinylCrackle = ctx.createBuffer(2, sr * 9, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = vinylCrackle.getChannelData(ch);
    let lp = 0;
    let pop = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      lp = lp * 0.86 + w * 0.14;
      const r = Math.random();
      if (r < 0.00009) pop = (Math.random() * 2 - 1) * (0.25 + Math.random() * 0.4);
      else if (r < 0.0011) pop += (Math.random() * 2 - 1) * 0.07;
      pop *= 0.72;
      d[i] = lp * 0.04 + pop;
    }
  }

  return { white, pink, brown, hearth, vinylCrackle };
}

export type PluckPreset = 'nylon' | 'koto' | 'harp';

const PLUCK_PARAMS: Record<PluckPreset, { t60: number; blend: number; pickLP: number; seconds: number }> = {
  nylon: { t60: 2.6, blend: 0.5, pickLP: 0.42, seconds: 2.0 },
  koto: { t60: 3.4, blend: 0.34, pickLP: 0.82, seconds: 2.4 },
  harp: { t60: 4.2, blend: 0.5, pickLP: 0.3, seconds: 2.6 },
};

export type MalletPreset = 'marimba' | 'vibes' | 'kalimba' | 'bell' | 'steelpan' | 'glass';

const MALLETS: Record<MalletPreset, { ratio: number; index: number; modDecay: number; decay: number; gain: number; trem?: number }> = {
  marimba: { ratio: 4, index: 1.5, modDecay: 0.06, decay: 0.42, gain: 0.36 },
  vibes: { ratio: 4, index: 0.55, modDecay: 0.3, decay: 1.6, gain: 0.26, trem: 5.2 },
  kalimba: { ratio: 5.43, index: 0.9, modDecay: 0.05, decay: 0.7, gain: 0.3 },
  bell: { ratio: 3.51, index: 1.7, modDecay: 0.9, decay: 2.4, gain: 0.2 },
  steelpan: { ratio: 2, index: 1.25, modDecay: 0.22, decay: 0.8, gain: 0.28 },
  glass: { ratio: 2.76, index: 0.7, modDecay: 0.5, decay: 1.9, gain: 0.2 },
};

const SAMPLE_BUDGET_BYTES = 28 * 1024 * 1024;

export type EnsembleKind = 'saw3' | 'saw2' | 'sawsq' | 'tri2';
type Shape = 'saw' | 'square' | 'tri';
const ENSEMBLES: Record<EnsembleKind, Array<[Shape, number]>> = {
  saw3: [['saw', -14], ['saw', 0], ['saw', 14]],
  saw2: [['saw', -9], ['saw', 9]],
  sawsq: [['saw', -9], ['square', 9]],
  tri2: [['tri', -5], ['tri', 5]],
};

/** Polynomial band-limited step: removes most of the aliasing of a naive saw/square edge. */
function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/**
 * Renders plucked strings (Karplus–Strong with allpass fractional tuning) and
 * a felt piano (decaying inharmonic partials) into small cached mono buffers.
 * A buffer is rendered once per ~3 semitones and repitched, so a whole session
 * needs a few MB of RAM and no network at all.
 */
export class SampleBank {
  private cache = new Map<string, AudioBuffer>();

  constructor(private readonly ctx: Ctx) {}

  private bytes = 0;

  /** Oldest-first eviction under a fixed memory budget, so a day-long session cannot grow without bound. */
  private remember(key: string, make: () => AudioBuffer): AudioBuffer {
    const hit = this.cache.get(key);
    if (hit) return hit;
    const buf = make();
    this.cache.set(key, buf);
    this.bytes += buf.length * buf.numberOfChannels * 4;
    while (this.bytes > SAMPLE_BUDGET_BYTES && this.cache.size > 1) {
      const [oldKey, old] = this.cache.entries().next().value as [string, AudioBuffer];
      this.cache.delete(oldKey);
      this.bytes -= old.length * old.numberOfChannels * 4;
    }
    return buf;
  }

  /** Returns a buffer plus the playbackRate needed to hit `midi`. */
  pluck(preset: PluckPreset, midi: number): { buffer: AudioBuffer; rate: number } {
    const base = Math.round(midi / 3) * 3;
    const buffer = this.remember(`${preset}:${base}`, () => this.renderPluck(preset, base));
    return { buffer, rate: Math.pow(2, (midi - base) / 12) };
  }

  piano(midi: number): { buffer: AudioBuffer; rate: number } {
    const base = Math.round(midi / 2) * 2;
    const buffer = this.remember(`piano:${base}`, () => this.renderPiano(base));
    return { buffer, rate: Math.pow(2, (midi - base) / 12) };
  }

  /**
   * A seamless loop of two or three detuned band-limited waves at one pitch —
   * the raw material for pads, choirs and vocal chops. One looping buffer
   * replaces up to three live oscillators per note; on a four-note super-saw
   * pad that is 4 voices instead of 12, which is where most of the engine's
   * CPU used to go.
   */
  ensemble(kind: EnsembleKind, midi: number): { buffer: AudioBuffer; rate: number } {
    const base = Math.round(midi / 3) * 3;
    const buffer = this.remember(`ens:${kind}:${base}`, () => this.renderEnsemble(kind, base));
    return { buffer, rate: Math.pow(2, (midi - base) / 12) };
  }

  /**
   * Electric piano note (FM tine + triangle body) rendered once and replayed.
   * Live FM needs an audio-rate-modulated oscillator per note, which is the
   * slowest path in every browser's oscillator; a five-note chord of those was
   * the single most expensive thing on the Lo-Fi station.
   */
  rhodes(midi: number, velocity: number): { buffer: AudioBuffer; rate: number } {
    const base = Math.round(midi / 3) * 3;
    const hard = velocity > 0.7 ? 1 : 0;
    const buffer = this.remember(`rhodes:${base}:${hard}`, () => this.renderRhodes(base, hard ? 0.95 : 0.55));
    return { buffer, rate: Math.pow(2, (midi - base) / 12) };
  }

  /** Two-operator FM mallet (marimba, vibes, kalimba, bell, steel pan, glass), rendered once per pitch and touch. */
  mallet(preset: MalletPreset, midi: number, velocity: number): { buffer: AudioBuffer; rate: number } {
    const base = Math.round(midi / 3) * 3;
    const touch = velocity > 0.8 ? 1 : velocity > 0.5 ? 0.7 : 0.4;
    const buffer = this.remember(`mallet:${preset}:${base}:${touch}`, () => this.renderMallet(preset, base, touch));
    return { buffer, rate: Math.pow(2, (midi - base) / 12) };
  }

  private renderRhodes(midi: number, velocity: number): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const f = midiToFreq(midi);
    const seconds = Math.max(2.4, Math.min(4.6, 3.8 * Math.pow(220 / f, 0.3)));
    const len = Math.floor(sr * seconds);
    const buffer = this.ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const d0 = f * (0.5 + velocity * 1.4);
    const d1 = f * 0.04;
    const modSec = 0.45;
    const tau = 2.0 * Math.pow(220 / f, 0.3);
    const bodyStep = (f * Math.pow(2, 5 / 1200)) / sr;
    const modStep = (2 * Math.PI * f * 3) / sr;
    const fade = Math.floor(sr * 0.18);
    let phase = 0;
    let modPhase = 0;
    let bodyPhase = 0.25;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const dev = t < modSec ? d0 * Math.pow(d1 / d0, t / modSec) : d1;
      phase += (2 * Math.PI * (f + dev * Math.sin(modPhase))) / sr;
      modPhase += modStep;
      bodyPhase += bodyStep;
      if (bodyPhase >= 1) bodyPhase -= 1;
      const body = 1 - 4 * Math.abs(bodyPhase - 0.5);
      // Bark, then a long singing tail.
      const env = t < 0.012 ? t / 0.012 : t < 0.7 ? Math.pow(0.42, (t - 0.012) / 0.688) : 0.42 * Math.exp(-(t - 0.7) / tau);
      const tail = i > len - fade ? (len - i) / fade : 1;
      out[i] = (Math.sin(phase) + 0.3 * body) * env * tail;
    }
    return buffer;
  }

  private renderMallet(preset: MalletPreset, midi: number, velocity: number): AudioBuffer {
    const p = MALLETS[preset];
    const sr = this.ctx.sampleRate;
    const f = midiToFreq(midi);
    const len = Math.floor(sr * (p.decay + 0.05));
    const buffer = this.ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const d0 = f * p.index * (0.4 + velocity * 0.8);
    const modStep = (2 * Math.PI * f * p.ratio) / sr;
    let phase = 0;
    let modPhase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const dev = t < p.modDecay ? d0 * Math.pow(0.01 / d0, t / p.modDecay) : 0.01;
      phase += (2 * Math.PI * (f + dev * Math.sin(modPhase))) / sr;
      modPhase += modStep;
      const env = t < 0.004 ? t / 0.004 : t < p.decay ? Math.pow(0.0001, (t - 0.004) / (p.decay - 0.004)) : 0;
      out[i] = Math.sin(phase) * env;
    }
    return buffer;
  }

  private renderEnsemble(kind: EnsembleKind, midi: number): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const f = midiToFreq(midi);
    // Every partial completes a whole number of cycles in the loop, so it repeats without a click.
    const seconds = f < 200 ? 2 : 1;
    const len = Math.round(sr * seconds);
    const buffer = this.ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const spec = ENSEMBLES[kind];
    const used = new Set<number>();
    spec.forEach(([shape, cents]) => {
      let cycles = Math.max(1, Math.round(f * Math.pow(2, cents / 1200) * seconds));
      while (used.has(cycles)) cycles += cents >= 0 ? 1 : -1;
      used.add(cycles);
      const dt = cycles / len;
      const phase0 = Math.random();
      for (let i = 0; i < len; i++) {
        const ph = (i * dt + phase0) % 1;
        let v: number;
        if (shape === 'tri') {
          v = 1 - 4 * Math.abs(ph - 0.5);
        } else if (shape === 'square') {
          v = (ph < 0.5 ? 1 : -1) + polyBlep(ph, dt) - polyBlep((ph + 0.5) % 1, dt);
        } else {
          v = 2 * ph - 1 - polyBlep(ph, dt);
        }
        out[i] += v;
      }
    });
    return buffer;
  }

  private renderPluck(preset: PluckPreset, midi: number): AudioBuffer {
    const p = PLUCK_PARAMS[preset];
    const sr = this.ctx.sampleRate;
    const f = midiToFreq(midi);
    const period = sr / f;
    let n = Math.floor(period - p.blend);
    let frac = period - p.blend - n;
    if (frac < 0.12) {
      n -= 1;
      frac += 1;
    }
    n = Math.max(2, n);
    const c = (1 - frac) / (1 + frac);
    const g = Math.pow(10, -3 / (f * p.t60));
    const len = Math.floor(sr * p.seconds);
    const buffer = this.ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);

    const line = new Float32Array(n);
    let lp = 0;
    let mean = 0;
    for (let i = 0; i < n; i++) {
      lp += p.pickLP * (Math.random() * 2 - 1 - lp);
      line[i] = lp;
      mean += lp;
    }
    mean /= n;
    for (let i = 0; i < n; i++) line[i] -= mean;

    let idx = 0;
    let prev = 0;
    let apX = 0;
    let apY = 0;
    let peak = 1e-6;
    for (let i = 0; i < len; i++) {
      const x = line[idx];
      const filtered = g * ((1 - p.blend) * x + p.blend * prev);
      prev = x;
      const ap = c * filtered + apX - c * apY;
      apX = filtered;
      apY = ap;
      line[idx] = ap;
      out[i] = x;
      if (Math.abs(x) > peak) peak = Math.abs(x);
      idx++;
      if (idx >= n) idx = 0;
    }
    const fade = Math.floor(sr * 0.12);
    const norm = 0.9 / peak;
    for (let i = 0; i < len; i++) {
      const tail = i > len - fade ? (len - i) / fade : 1;
      out[i] *= norm * tail;
    }
    return buffer;
  }

  private renderPiano(midi: number): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const f0 = midiToFreq(midi);
    const seconds = Math.max(1.6, Math.min(3.2, 2.9 * Math.pow(220 / f0, 0.35)));
    const len = Math.floor(sr * seconds);
    const buffer = this.ctx.createBuffer(1, len, sr);
    const out = buffer.getChannelData(0);
    const inharm = 0.00035;
    const count = Math.max(3, Math.min(14, Math.floor(7000 / f0)));
    const tau0 = Math.max(0.5, Math.min(2.4, 1.5 * Math.pow(220 / f0, 0.5)));

    const addPartial = (freq: number, amp: number, tau: number): void => {
      if (freq >= sr * 0.45) return;
      const w = (2 * Math.PI * freq) / sr;
      const r = Math.exp(-1 / (tau * sr));
      const cr = Math.cos(w) * r;
      const sn = Math.sin(w) * r;
      let re = 0;
      let im = amp;
      for (let i = 0; i < len; i++) {
        const nre = re * cr - im * sn;
        im = re * sn + im * cr;
        re = nre;
        out[i] += re;
      }
    };

    for (let k = 1; k <= count; k++) {
      const fk = k * f0 * Math.sqrt(1 + inharm * k * k);
      // Felt hammer: steep spectral roll-off, struck near 1/8 of the string.
      const amp = (1 / Math.pow(k, 1.45)) * Math.exp(-k / 7) * (0.35 + 0.65 * Math.abs(Math.sin((Math.PI * k) / 8)));
      const tau = tau0 / (1 + 0.42 * (k - 1));
      // Two decay stages (fast "prompt" sound + slow aftersound) and a second,
      // slightly detuned string on the lower partials for the natural beating.
      addPartial(fk, amp * 0.62, tau * 0.32);
      addPartial(fk * (k <= 4 ? 1.0006 : 1), amp * 0.38, tau);
    }

    // Hammer thump.
    let lp = 0;
    const thump = Math.floor(sr * 0.02);
    for (let i = 0; i < thump; i++) {
      lp += 0.08 * (Math.random() * 2 - 1 - lp);
      out[i] += lp * 0.5 * (1 - i / thump);
    }

    let peak = 1e-6;
    const attack = Math.floor(sr * 0.004);
    const fade = Math.floor(sr * 0.2);
    for (let i = 0; i < len; i++) {
      if (i < attack) out[i] *= i / attack;
      if (i > len - fade) out[i] *= (len - i) / fade;
      if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
    }
    const norm = 0.9 / peak;
    for (let i = 0; i < len; i++) out[i] *= norm;
    return buffer;
  }
}

/* =========================================================================
 * AMBIENCE BED (rain / surf / vinyl)
 * ========================================================================= */

type LazyBed = 'cafe' | 'surf';

interface LazyBedState {
  /** The finished loops (café: murmur, detail; surf: main break, wash). */
  buffers: AudioBuffer[] | null;
  /** Drops the background build while it is running. */
  cancel: (() => void) | null;
  /** Everything connected for the running loops, and the loops themselves. */
  nodes: AudioNode[];
  sources: AudioBufferSourceNode[];
  stopTimer: number | null;
  /** The bed's current target gain, and whether it is the chosen bed right now. */
  level: number;
  wanted?: boolean;
}

export class AmbienceBed {
  /** The rain's bed: distant thunder (audio/thunder.ts) plays into it, so it follows the rain's level. */
  get rainBed(): AudioNode { return this.bedGains.rain; }
  private bedGains: Record<AmbienceModeId, GainNode>;
  private vinylGain: GainNode;
  private sources: AudioScheduledSourceNode[] = [];
  /** Café Murmur and Coastal Surf are built on first selection, in the background, and stopped when not in use. */
  private lazy: Record<LazyBed, LazyBedState> = {
    cafe: { buffers: null, cancel: null, nodes: [], sources: [], stopTimer: null, level: 0.0001 },
    surf: { buffers: null, cancel: null, nodes: [], sources: [], stopTimer: null, level: 0.0001 },
  };

  constructor(ctx: Ctx, bus: AudioEffectsBus, buffers: NoiseBuffers) {
    // 1. Rain (stereo pink with dual incommensurate gust LFOs)
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;
    const body = biquad(ctx);
    body.type = 'bandpass';
    body.frequency.value = 820;
    body.Q.value = 0.55;
    const high = biquad(ctx);
    high.type = 'highpass';
    high.frequency.value = 2600;
    const highTrim = ctx.createGain();
    highTrim.gain.value = 0.24;

    const srcA = ctx.createBufferSource();
    srcA.buffer = buffers.pink;
    srcA.loop = true;
    const srcB = ctx.createBufferSource();
    srcB.buffer = buffers.pink;
    srcB.loop = true;
    srcB.playbackRate.value = 1.07;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.037;
    const depth = ctx.createGain();
    depth.gain.value = 220;
    const depth2 = ctx.createGain();
    depth2.gain.value = 140;
    lfo.connect(depth);
    lfo2.connect(depth2);
    depth.connect(body.frequency);
    depth2.connect(body.frequency);

    srcA.connect(body);
    body.connect(rainGain);
    srcB.connect(high);
    high.connect(highTrim);
    highTrim.connect(rainGain);
    rainGain.connect(bus.ambienceIn);

    // 2. Brown Focus Noise (deep warm chatter mask)
    const brownGain = ctx.createGain();
    brownGain.gain.value = 0.0001;
    const brownLP = biquad(ctx);
    brownLP.type = 'lowpass';
    brownLP.frequency.value = 460;
    brownLP.Q.value = 0.5;
    const bSrc = ctx.createBufferSource();
    bSrc.buffer = buffers.brown;
    bSrc.loop = true;
    bSrc.loopEnd = buffers.brown.duration - 0.08; // the tail is already blended into the head
    bSrc.connect(brownLP);
    brownLP.connect(brownGain);
    brownGain.connect(bus.ambienceIn);

    // 3. Jet Cabin Hum (35,000 ft widebody cabin air + gentle dual turbine drone)
    const cabinGain = ctx.createGain();
    cabinGain.gain.value = 0.0001;
    const cabinLP = biquad(ctx);
    cabinLP.type = 'lowpass';
    cabinLP.frequency.value = 340;
    const cabinHP = biquad(ctx);
    cabinHP.type = 'highpass';
    cabinHP.frequency.value = 55;
    const cSrc = ctx.createBufferSource();
    cSrc.buffer = buffers.brown;
    cSrc.loop = true;
    cSrc.loopEnd = buffers.brown.duration - 0.08;
    cSrc.playbackRate.value = 0.92;
    cSrc.connect(cabinHP);
    cabinHP.connect(cabinLP);
    cabinLP.connect(cabinGain);

    const turb1 = ctx.createOscillator();
    turb1.type = 'sine';
    turb1.frequency.value = 114;
    const turb2 = ctx.createOscillator();
    turb2.type = 'sine';
    turb2.frequency.value = 171.4;
    const turbMix = ctx.createGain();
    turbMix.gain.value = 0.048;
    turb1.connect(turbMix);
    turb2.connect(turbMix);
    turbMix.connect(cabinGain);
    cabinGain.connect(bus.ambienceIn);

    // 4. Warm Hearth (low fire rumble + stochastic wood crackle)
    const hearthGain = ctx.createGain();
    hearthGain.gain.value = 0.0001;
    const hearthLP = biquad(ctx);
    hearthLP.type = 'lowpass';
    hearthLP.frequency.value = 4200;
    const hSrc = ctx.createBufferSource();
    hSrc.buffer = buffers.hearth;
    hSrc.loop = true;
    hSrc.loopEnd = buffers.hearth.duration - 0.08;
    hSrc.connect(hearthLP);
    hearthLP.connect(hearthGain);
    hearthGain.connect(bus.ambienceIn);

    // 5. Café Murmur & 6. Coastal Surf (synthesized in the background on first selection, see `wantBed`)
    const cafeGain = ctx.createGain();
    cafeGain.gain.value = 0.0001;
    cafeGain.connect(bus.ambienceIn);

    const surfGain = ctx.createGain();
    surfGain.gain.value = 0.0001;
    surfGain.connect(bus.ambienceIn);

    this.bedGains = { rain: rainGain, brown: brownGain, cabin: cabinGain, hearth: hearthGain, cafe: cafeGain, surf: surfGain };

    // 7. Vinyl dust & crackle
    this.vinylGain = ctx.createGain();
    this.vinylGain.gain.value = 0.0001;
    const vinylHP = biquad(ctx);
    vinylHP.type = 'highpass';
    vinylHP.frequency.value = 550;
    const vinylLP = biquad(ctx);
    vinylLP.type = 'lowpass';
    vinylLP.frequency.value = 7200;
    const vSrc = ctx.createBufferSource();
    vSrc.buffer = buffers.vinylCrackle;
    vSrc.loop = true;
    vSrc.connect(vinylHP);
    vinylHP.connect(vinylLP);
    vinylLP.connect(this.vinylGain);
    this.vinylGain.connect(bus.ambienceIn);

    for (const s of [srcA, srcB, lfo, lfo2, bSrc, cSrc, turb1, turb2, hSrc, vSrc]) {
      s.start();
      this.sources.push(s);
    }
  }

  /** Starts a lazy bed's loops from its finished buffers and fades the bed in. */
  private startBed(ctx: Ctx, mode: LazyBed): void {
    const bed = this.lazy[mode];
    const out = this.bedGains[mode];
    if (!bed.buffers || bed.sources.length) return;
    const loop = (buffer: AudioBuffer, tail: number, gain: number | null, lowpass: number | null, offset = 0): void => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopEnd = buffer.duration - tail;
      let node: AudioNode = src;
      if (lowpass !== null) {
        const lp = biquad(ctx);
        lp.type = 'lowpass';
        lp.frequency.value = lowpass;
        node = node.connect(lp);
        bed.nodes.push(lp);
      }
      if (gain !== null) {
        const g = ctx.createGain();
        g.gain.value = gain;
        node = node.connect(g);
        bed.nodes.push(g);
      }
      node.connect(out);
      bed.nodes.push(src);
      src.start(0, offset);
      bed.sources.push(src);
    };
    if (mode === 'cafe') {
      loop(bed.buffers[0], 0.18, null, 2600);
      loop(bed.buffers[1], 0.12, 0.65, null);
    } else {
      // Dual asynchronous asymmetric ocean wave sets (11 s + 17 s -> 187 s interference cycle)
      loop(bed.buffers[0], 0.2, 0.68, null);
      loop(bed.buffers[1], 0.2, 0.56, null, 4.7); // offset secondary shore break so waves overlap naturally from second 0
    }
    // The bed's gain has been sitting at its level with nothing playing: fade in from silence.
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setValueAtTime(0.0001, now);
    out.gain.setTargetAtTime(bed.level, now, 0.35);
  }

  /** Stops a lazy bed's loops (after its fade) so they do not keep running in silence. */
  private stopBed(mode: LazyBed): void {
    const bed = this.lazy[mode];
    for (const src of bed.sources) {
      try {
        src.stop();
      } catch {
        /* never started */
      }
    }
    for (const n of bed.nodes) n.disconnect();
    bed.sources = [];
    bed.nodes = [];
  }

  /** Café / surf is wanted: build it if needed (in the background on a live context) and start it. */
  private wantBed(ctx: Ctx, mode: LazyBed): void {
    const bed = this.lazy[mode];
    if (bed.stopTimer !== null) {
      clearTimeout(bed.stopTimer);
      bed.stopTimer = null;
    }
    if (bed.sources.length || bed.cancel) return;
    if (bed.buffers) {
      this.startBed(ctx, mode);
      return;
    }
    // Only one of the two beds (about 11 MB each) is kept: the other is rebuilt if it is chosen again.
    const other = this.lazy[mode === 'cafe' ? 'surf' : 'cafe'];
    other.cancel?.();
    other.cancel = null;
    if (!other.sources.length) other.buffers = null;
    const build = function* (): Generator<void, AudioBuffer[], void> {
      if (mode === 'cafe') {
        const { cafeMurmur, cafeDetail } = yield* makeCafeBuffers(ctx);
        return [cafeMurmur, cafeDetail];
      }
      return [yield* makeSurfBuffer(ctx, 11, 5171, 0.045), yield* makeSurfBuffer(ctx, 17, 9241, -0.055)];
    };
    const live = typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && ctx instanceof AudioContext;
    if (!live) {
      // Offline render: nothing is waiting on this thread.
      bed.buffers = runNow(build());
      this.startBed(ctx, mode);
      return;
    }
    const job = build();
    bed.cancel = runSliced((function* (): Generator<void, void, void> {
      bed.buffers = yield* job;
    })(), {
      // Just chosen: built back to back in 6 ms slices (about half a second), not at idle pace (several seconds).
      urgent: () => (bed.wanted ? 1 : 0),
      done: () => {
        bed.cancel = null;
        if (bed.wanted) this.startBed(ctx, mode);
      },
    });
  }

  setLevels(ctx: Ctx, level: number, vinyl: number, active: boolean, mode: AmbienceModeId = 'rain'): void {
    const scales: Record<AmbienceModeId, number> = { rain: 0.5, brown: 0.44, cabin: 0.52, hearth: 0.56, cafe: 0.62, surf: 0.58 };
    for (const key of ['rain', 'brown', 'cabin', 'hearth', 'cafe', 'surf'] as const) {
      const target = active && key === mode ? Math.max(0.0001, level * level * scales[key]) : 0.0001;
      this.bedGains[key].gain.setTargetAtTime(target, ctx.currentTime, 0.18);
      if (key !== 'cafe' && key !== 'surf') continue;
      const bed = this.lazy[key];
      bed.level = target;
      bed.wanted = active && key === mode && level > 0.01;
      if (bed.wanted) this.wantBed(ctx, key);
      else if (bed.sources.length && bed.stopTimer === null) {
        // Faded out (five time constants and a margin): stop the loops. Chosen again before that, they just carry on.
        const stop = (): void => {
          bed.stopTimer = null;
          if (bed.wanted) return;
          this.stopBed(key);
          // Only one of the two beds (about 11 MB each) is kept. When the listener went straight from one to the
          // other, this one's loops were still fading when the other was chosen, so wantBed could not drop it then.
          const other = this.lazy[key === 'cafe' ? 'surf' : 'cafe'];
          if (other.wanted || other.sources.length || other.cancel) bed.buffers = null;
        };
        if (typeof window === 'undefined') stop();
        else bed.stopTimer = window.setTimeout(stop, 1200);
      }
    }
    const vTarget = active ? Math.max(0.0001, vinyl * vinyl * 0.42) : 0.0001;
    this.vinylGain.gain.setTargetAtTime(vTarget, ctx.currentTime, 0.14);
  }

  dispose(): void {
    for (const key of ['cafe', 'surf'] as const) {
      const bed = this.lazy[key];
      bed.wanted = false;
      bed.cancel?.();
      bed.cancel = null;
      if (bed.stopTimer !== null) clearTimeout(bed.stopTimer);
      bed.stopTimer = null;
      this.stopBed(key);
    }
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
  }
}

/* =========================================================================
 * SMALL HELPERS
 * ========================================================================= */

/**
 * Biquad whose parameters update once per render quantum (k-rate) instead of
 * per sample. An automated a-rate filter recomputes its coefficients 44 100
 * times a second; with formant morphs and pad sweeps running that was most of
 * the engine's CPU, for no audible gain.
 */
function biquad(ctx: Ctx): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
    f.detune.automationRate = 'k-rate';
    f.gain.automationRate = 'k-rate';
  } catch {
    /* older engines: a-rate only, still correct */
  }
  return f;
}

/**
 * Lifetime of one note.
 *
 * Web Audio keeps processing a finished note's filters and gains for as long
 * as they stay connected — which, without this, is until the garbage collector
 * happens to run. Over a multi-hour session that is thousands of dead filter
 * chains being pulled every render quantum. A Voice routes everything a note
 * sends to the mix through its own sink node and disconnects that sink the
 * moment its last oscillator/buffer has ended.
 */
/** Loudness trim picked up by every voice created inside `withVoiceGain`. */
let voiceGain = 1;

/** Runs `fn` with all voices it creates scaled by `gain` (timbre and touch are unaffected). Nested calls multiply. */
export function withVoiceGain(gain: number, fn: () => void): void {
  const prev = voiceGain;
  voiceGain = prev * gain;
  try {
    fn();
  } finally {
    voiceGain = prev;
  }
}

class Voice {
  private pending = 0;
  private sinks: AudioNode[] = [];
  private plain = new Map<AudioNode, AudioNode>();
  private readonly gain = voiceGain;

  constructor(private readonly ctx: Ctx) {}

  /** A per-note entry point into `out`, optionally panned. */
  to(out: AudioNode, pan = 0): AudioNode {
    let g = this.plain.get(out);
    if (!g) {
      g = this.ctx.createGain();
      (g as GainNode).gain.value = this.gain;
      g.connect(out);
      this.plain.set(out, g);
      this.sinks.push(g);
    }
    if (Math.abs(pan) < 0.02) return g;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    p.connect(g);
    this.sinks.push(p);
    return p;
  }

  /** Registers a sound source; when every registered source has ended the note is unplugged. */
  src<T extends AudioScheduledSourceNode>(node: T): T {
    this.pending++;
    node.onended = () => {
      if (--this.pending > 0) return;
      for (const n of this.sinks) n.disconnect();
      this.sinks.length = 0;
    };
    return node;
  }
}

function noiseSource(v: Voice, ctx: Ctx, buffer: AudioBuffer, time: number, seconds: number): AudioBufferSourceNode {
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  const maxOffset = Math.max(0, buffer.duration - seconds - 0.05);
  src.start(time, Math.random() * maxOffset);
  src.stop(time + seconds + 0.05);
  return src;
}

function loopNoiseSource(v: Voice, ctx: Ctx, buffer: AudioBuffer, time: number, seconds: number): AudioBufferSourceNode {
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.loop = true;
  src.start(time, Math.random() * buffer.duration * 0.7);
  src.stop(time + seconds + 0.05);
  return src;
}

/* =========================================================================
 * KEYS, STRINGS, MALLETS
 * ========================================================================= */

/** Electric piano: cached FM tine + warm body, with optional tape drift and stereo tremolo. */
export function playRhodes(
  ctx: Ctx, out: AudioNode, bank: SampleBank, midi: number, time: number, duration: number, velocity: number,
  drift = 0.3, tremolo = 0
): void {
  const v = new Voice(ctx);
  const { buffer, rate } = bank.rhodes(midi, velocity);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  const cents = (Math.random() - 0.5) * 16 * drift;
  src.playbackRate.value = rate * Math.pow(2, cents / 1200);

  const amp = ctx.createGain();
  const peak = 0.26 * velocity;
  amp.gain.setValueAtTime(peak, time);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.12);
  src.connect(amp);

  let dest: AudioNode = v.to(out, (midi - 62) * 0.03);
  const stop = Math.min(time + duration + 0.7, time + buffer.duration / src.playbackRate.value);
  if (tremolo > 0.02) {
    const trem = ctx.createGain();
    const lfo = v.src(ctx.createOscillator());
    lfo.frequency.value = 4.6;
    const d = ctx.createGain();
    d.gain.value = 0.28 * tremolo;
    lfo.connect(d);
    d.connect(trem.gain);
    trem.connect(dest);
    dest = trem;
    lfo.start(time);
    lfo.stop(stop);
  }
  amp.connect(dest);
  src.start(time);
  src.stop(stop);
}

/** Felt piano from the rendered sample bank. Softer notes are darker, like a real hammer. */
export function playPiano(
  ctx: Ctx, out: AudioNode, bank: SampleBank, midi: number, time: number, duration: number,
  velocity: number, pan = 0
): void {
  const v = new Voice(ctx);
  const { buffer, rate } = bank.piano(midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const lp = biquad(ctx);
  lp.type = 'lowpass';
  lp.frequency.value = 700 + velocity * velocity * 5200;
  lp.Q.value = 0.4;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.5 * (0.25 + velocity * 0.75), time);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.22);
  src.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out, pan));
  src.start(time);
  src.stop(time + duration + 1.4);
}

/** Karplus–Strong string (wood-body nylon guitar / koto / harp). */
export function playPluck(
  ctx: Ctx, out: AudioNode, bank: SampleBank, preset: PluckPreset, midi: number, time: number,
  velocity: number, pan = 0, damp = 0
): void {
  if (preset === 'nylon') {
    return playNylonBody(ctx, out, midi, time, damp > 0 ? damp : 1.4, velocity, pan, damp > 0);
  }
  const v = new Voice(ctx);
  const { buffer, rate } = bank.pluck(preset, midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(rate, time);
  if (preset === 'koto') {
    // The characteristic pitch "bloom" of a pressed koto string.
    src.playbackRate.setValueAtTime(rate * 1.012, time);
    src.playbackRate.exponentialRampToValueAtTime(rate, time + 0.09);
  }
  const lp = biquad(ctx);
  lp.type = 'lowpass';
  lp.frequency.value = (preset === 'koto' ? 5200 : 2600) + velocity * 3200;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.42 * (0.3 + velocity * 0.7), time);
  if (damp > 0) amp.gain.setTargetAtTime(0.0001, time + damp, 0.05);
  src.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out, pan));
  src.start(time);
  src.stop(time + (damp > 0 ? damp + 0.4 : buffer.duration / rate));
}

/**
 * Tropical House's signature lead (V4-07): a warm, mallet-like synth pluck. Two FM pairs (carrier
 * at the note, modulator an octave up), detuned a few cents and spread a little left and right,
 * whose modulation index starts high and falls within about a tenth of a second: a crisp,
 * marimba-ish strike that settles to a round, almost pure tone. A low-pass scaled by velocity
 * (never above about 3.6 kHz, so no 3-5 kHz sting) closes quickly after the strike, and a soft
 * pitched tick marks the mallet. The station's dotted-eighth delay does the rest.
 */
export function playTropicalPluck(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, velocity: number, pan = 0): void {
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const vel = Math.max(0.05, Math.min(1.2, velocity));
  const decay = Math.max(0.14, Math.min(0.45, 0.32 * Math.pow(440 / f, 0.3)));
  const ring = Math.min(Math.max(0.12, dur), 0.9);
  const stop = time + ring + Math.min(1.2, decay * 5);
  const mix = ctx.createGain();
  for (const [cents, side] of [[-4, -0.22], [4, 0.22]] as const) {
    const car = v.src(ctx.createOscillator());
    car.frequency.value = f;
    car.detune.value = cents + (Math.random() - 0.5) * 1.5;
    const mod = v.src(ctx.createOscillator());
    mod.frequency.value = f * 2;
    mod.detune.value = cents;
    // Modulation depth in Hz: the index times the modulator's frequency, falling fast after the strike.
    const depth = ctx.createGain();
    const d0 = (1.1 + 1.6 * Math.min(1, vel)) * f * 2;
    depth.gain.setValueAtTime(d0, time);
    depth.gain.setTargetAtTime(d0 * 0.08, time, 0.045 + 0.035 * (1 - Math.min(1, vel)));
    mod.connect(depth).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.5;
    const p = ctx.createStereoPanner();
    p.pan.value = side;
    car.connect(g).connect(p).connect(mix);
    car.start(time);
    mod.start(time);
    car.stop(stop);
    mod.stop(stop);
  }
  // The mallet: a soft tick a twelfth up, gone in a few milliseconds.
  const tick = v.src(ctx.createOscillator());
  tick.frequency.value = Math.min(3000, f * 3);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(0, time);
  tg.gain.linearRampToValueAtTime(0.12 * vel, time + 0.0015);
  tg.gain.setTargetAtTime(0, time + 0.0015, 0.006);
  tick.connect(tg).connect(mix);
  tick.start(time);
  tick.stop(time + 0.06);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.6;
  lp.frequency.setValueAtTime(Math.min(3600, 1400 + 2400 * vel), time);
  lp.frequency.setTargetAtTime(Math.max(650, Math.min(2200, f * 2.4)), time + 0.004, 0.09);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, time);
  amp.gain.linearRampToValueAtTime(0.34 * vel, time + 0.002);
  amp.gain.setTargetAtTime(0.0001, time + 0.002, decay);
  amp.gain.setTargetAtTime(0.0001, time + ring, 0.05);
  mix.connect(lp).connect(amp).connect(v.to(out, pan));
}

/** Modal acoustic bars (marimba, vibraphone, steelpan) + FM mallets (kalimba, bell, glass). */
export function playMallet(
  ctx: Ctx, out: AudioNode, bank: SampleBank, preset: MalletPreset, midi: number, time: number, velocity: number, pan = 0
): void {
  if (preset === 'marimba') return playAcousticMarimba(ctx, out, midi, time, 0.45, velocity, pan);
  if (preset === 'vibes') return playAcousticVibe(ctx, out, midi, time, 1.35, velocity, pan, 0.18);
  if (preset === 'steelpan') return playAcousticSteelpan(ctx, out, midi, time, 0.75, velocity, pan);
  const v = new Voice(ctx);
  const p = MALLETS[preset];
  const { buffer, rate } = bank.mallet(preset, midi, velocity);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const amp = ctx.createGain();
  amp.gain.value = p.gain * velocity;
  src.connect(amp);

  let dest: AudioNode = v.to(out, pan);
  const stop = time + buffer.duration / rate;
  if (p.trem) {
    const trem = ctx.createGain();
    const lfo = v.src(ctx.createOscillator());
    lfo.frequency.value = p.trem;
    const d = ctx.createGain();
    d.gain.value = 0.3;
    lfo.connect(d);
    d.connect(trem.gain);
    trem.connect(dest);
    dest = trem;
    lfo.start(time);
    lfo.stop(stop);
  }
  amp.connect(dest);
  src.start(time);
  src.stop(stop);
}

/* =========================================================================
 * PADS, STABS, PLUCK SYNTH
 * ========================================================================= */

export type PadType = 'juno' | 'glass' | 'dark' | 'strings' | 'brass' | 'super' | 'spaceBrass' | 'chipPad'
  | 'liquidAir'; // liquid

export interface PadOptions {
  type?: PadType;
  brightness?: number; // 0..1
  attack?: number;     // seconds
  release?: number;    // seconds
  /** Rhythmic gate: 16 values 0..1 per bar, applied for the pad's whole duration. */
  gate?: number[];
  sixteenth?: number;
}

/** Detuned polysynth pad (or wood-body chamber strings for 'strings'). */
export function playPad(
  ctx: Ctx, out: AudioNode, bank: SampleBank, voicing: number[], time: number, duration: number, velocity: number,
  opts: PadOptions = {}
): void {
  if (opts.type === 'liquidAir') return playLiquidAirPad(ctx, out, bank, voicing, time, duration, velocity, opts.attack ?? 0.6, opts.brightness ?? 0.5, opts.release ?? 0.7); // liquid
  if (opts.type === 'strings' && !opts.gate) {
    return playBowedStrings(ctx, out, voicing, time, duration, velocity, {
      attack: opts.attack,
      release: opts.release,
      brightness: opts.brightness,
    });
  }
  const v = new Voice(ctx);
  const type = opts.type ?? 'juno';
  const brightness = opts.brightness ?? 0.55;
  const attack = Math.min(opts.attack ?? 0.35, duration * 0.55);
  const release = opts.release ?? 0.7;

  const filter = biquad(ctx);
  filter.type = 'lowpass';
  const base =
    (type === 'dark' ? 240 : type === 'glass' ? 900 : type === 'spaceBrass' ? 320 : type === 'chipPad' ? 540 : 420) +
    brightness * (type === 'super' ? 5200 : type === 'spaceBrass' ? 2100 : type === 'chipPad' ? 1650 : 2600);
  filter.Q.value = type === 'brass' ? 2.2 : type === 'spaceBrass' ? 2.6 : type === 'chipPad' ? 1.1 : 0.9;
  if (type === 'brass' || type === 'spaceBrass') {
    // Haunting slow bloom: opens slowly into warm upper harmonics then sighs away.
    filter.frequency.setValueAtTime(Math.max(140, base * 0.22), time);
    filter.frequency.exponentialRampToValueAtTime(base * (type === 'spaceBrass' ? 1.65 : 1.5), time + Math.max(0.18, attack * 1.15));
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, base * 0.45), time + duration + release * 0.5);
  } else {
    filter.frequency.setValueAtTime(base * 0.6, time);
    filter.frequency.exponentialRampToValueAtTime(base * 1.3, time + Math.min(duration * 0.45, 1.4));
    filter.frequency.exponentialRampToValueAtTime(base * 0.7, time + duration + release * 0.6);
  }

  const amp = ctx.createGain();
  const peak = (0.42 / Math.sqrt(Math.max(1, voicing.length))) * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + attack);
  amp.gain.setTargetAtTime(0.0001, time + duration, release / 3);

  filter.connect(amp);
  let dest: AudioNode = v.to(out);
  if (opts.gate && opts.sixteenth) {
    const gate = ctx.createGain();
    gate.gain.setValueAtTime(0, time);
    const steps = Math.ceil(duration / opts.sixteenth);
    for (let s = 0; s < steps; s++) {
      const val = opts.gate[s % opts.gate.length];
      const t0 = time + s * opts.sixteenth;
      gate.gain.setTargetAtTime(val, t0, 0.004);
      if (val > 0) gate.gain.setTargetAtTime(val * 0.25, t0 + opts.sixteenth * 0.62, 0.012);
    }
    gate.connect(dest);
    dest = gate;
  }
  amp.connect(dest);

  const kind: EnsembleKind =
    type === 'super' || type === 'spaceBrass' ? 'saw3' : type === 'glass' ? 'tri2' : type === 'chipPad' ? 'sawsq' : 'saw2';
  const stop = time + duration + release + 0.45;
  for (const midi of voicing) {
    const { buffer, rate } = bank.ensemble(kind, midi);
    const src = v.src(ctx.createBufferSource());
    src.buffer = buffer;
    src.loop = true;
    const r = rate * (1 + (Math.random() - 0.5) * (type === 'spaceBrass' ? 0.005 : 0.003));
    if (type === 'brass' || type === 'spaceBrass') {
      const bendSec = type === 'spaceBrass' ? 0.42 : 0.09;
      src.playbackRate.setValueAtTime(r * (type === 'spaceBrass' ? 0.988 : 0.983), time);
      src.playbackRate.linearRampToValueAtTime(r, time + bendSec);
    } else {
      src.playbackRate.value = r;
    }
    src.connect(filter);
    src.start(time, Math.random() * buffer.duration);
    src.stop(stop);
  }
}

/**
 * Slow, breathing analog pulse arpeggio:
 * warm slightly detuned saw+triangle through a velvety low-pass sweep (gentle Q = 1.45),
 * designed to bloom inside stereo dotted-eighth delay and hall reverb.
 */
export function playPulseArp(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number,
  brightness = 0.5, pan = 0
): void {
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const stop = time + duration + 0.55;
  const drift = (Math.random() - 0.5) * 4;

  const o1 = v.src(ctx.createOscillator());
  o1.type = 'sawtooth';
  o1.frequency.setValueAtTime(freq, time);
  o1.detune.value = -6 + drift;

  const o2 = v.src(ctx.createOscillator());
  o2.type = 'triangle';
  o2.frequency.setValueAtTime(freq, time);
  o2.detune.value = 6 + drift;

  const sub = v.src(ctx.createOscillator());
  sub.type = 'sine';
  sub.frequency.setValueAtTime(freq * 0.5, time);
  const subG = ctx.createGain();
  subG.gain.value = 0.25;

  const filter = biquad(ctx);
  filter.type = 'lowpass';
  filter.Q.value = 1.45;
  const peakCut = Math.min(5800, freq * (2.2 + brightness * 3.6));
  const floorCut = Math.max(200, freq * 1.1);
  filter.frequency.setValueAtTime(floorCut, time);
  filter.frequency.exponentialRampToValueAtTime(peakCut, time + 0.06);
  filter.frequency.exponentialRampToValueAtTime(floorCut, time + Math.max(0.2, duration * 0.95));

  const amp = ctx.createGain();
  const peak = 0.28 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.028);
  amp.gain.setTargetAtTime(peak * 0.48, time + 0.06, 0.2);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.18);

  o1.connect(filter);
  o2.connect(filter);
  sub.connect(subG);
  subG.connect(filter);
  filter.connect(amp);
  amp.connect(v.to(out, pan));

  for (const o of [o1, o2, sub]) {
    o.start(time);
    o.stop(stop);
  }
}

/** Haunting lone analog cosmic brass melody voice with slow pitch bloom & resonant swell. */
export function playSpaceBrassLead(
  ctx: Ctx, out: AudioNode, bank: SampleBank, midi: number, time: number, duration: number,
  velocity: number, pan = 0
): void {
  const v = new Voice(ctx);
  const { buffer, rate } = bank.ensemble('saw3', midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.loop = true;
  src.playbackRate.setValueAtTime(rate * 0.985, time);
  src.playbackRate.linearRampToValueAtTime(rate, time + Math.min(0.45, duration * 0.35));

  const vib = v.src(ctx.createOscillator());
  vib.frequency.value = 4.6;
  const vd = ctx.createGain();
  vd.gain.setValueAtTime(0, time);
  vd.gain.linearRampToValueAtTime(rate * 0.0055, time + Math.min(0.9, duration * 0.6));
  vib.connect(vd);
  vd.connect(src.playbackRate);

  const filter = biquad(ctx);
  filter.type = 'lowpass';
  filter.Q.value = 2.4;
  const f0 = midiToFreq(midi);
  filter.frequency.setValueAtTime(Math.max(240, f0 * 1.1), time);
  filter.frequency.exponentialRampToValueAtTime(Math.min(4800, f0 * 4.4), time + Math.min(1.1, duration * 0.5));
  filter.frequency.exponentialRampToValueAtTime(Math.max(220, f0 * 1.25), time + duration + 0.6);

  const amp = ctx.createGain();
  const peak = 0.34 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + Math.min(0.55, duration * 0.4));
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.35);

  src.connect(filter);
  filter.connect(amp);
  amp.connect(v.to(out, pan));

  const stop = time + duration + 1.1;
  src.start(time, Math.random() * buffer.duration);
  src.stop(stop);
  vib.start(time);
  vib.stop(stop);
}

const pulseWaveCache = new WeakMap<Ctx, Map<string, PeriodicWave>>();

/** Alias-free 8-bit console style variable duty-cycle pulse wave (e.g. 0.25 or 0.125), cached per context. */
function getPulseWave(ctx: Ctx, duty: number): PeriodicWave {
  let map = pulseWaveCache.get(ctx);
  if (!map) {
    map = new Map();
    pulseWaveCache.set(ctx, map);
  }
  const key = duty.toFixed(3);
  let wave = map.get(key);
  if (!wave) {
    const N = 24;
    const real = new Float32Array(N + 1);
    const imag = new Float32Array(N + 1);
    for (let n = 1; n <= N; n++) {
      imag[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
    }
    wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    map.set(key, wave);
  }
  return wave;
}

/**
 * Classic 8-bit RPG shimmering arpeggio note:
 * 25% duty pulse blended with a warm triangle harmonic through a gentle low-pass so it
 * stays cozy and non-fatiguing over multi-hour study sessions.
 */
export function playRpgArp(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number,
  brightness = 0.55, pan = 0
): void {
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const stop = time + duration + 0.18;

  const pulse = v.src(ctx.createOscillator());
  pulse.setPeriodicWave(getPulseWave(ctx, 0.25));
  pulse.frequency.setValueAtTime(freq, time);

  const tri = v.src(ctx.createOscillator());
  tri.type = 'triangle';
  tri.frequency.setValueAtTime(freq, time);
  tri.detune.value = 3;

  const pG = ctx.createGain();
  pG.gain.value = 0.56;
  const tG = ctx.createGain();
  tG.gain.value = 0.44;

  const lp = biquad(ctx);
  lp.type = 'lowpass';
  const fTop = 1400 + brightness * 2400;
  lp.frequency.setValueAtTime(fTop, time);
  lp.frequency.exponentialRampToValueAtTime(Math.max(520, fTop * 0.45), time + Math.max(0.08, duration));
  lp.Q.value = 0.9;

  const amp = ctx.createGain();
  const peak = 0.25 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.005);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.28), time + Math.max(0.07, duration * 0.72));
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.045);

  pulse.connect(pG);
  tri.connect(tG);
  pG.connect(lp);
  tG.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out, pan));

  pulse.start(time);
  tri.start(time);
  pulse.stop(stop);
  tri.stop(stop);
}

/**
 * Nostalgic 8-bit/16-bit RPG melody lead:
 * 25% duty pulse paired with a subtle 12.5% shimmer and delayed retro vibrato, softly rounded
 * above ~3.2 kHz so it sings sweetly without harsh square buzz.
 */
export function playRpgLead(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number,
  chip = 0.85, pan = 0, glideFrom?: number
): void {
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const startFreq = glideFrom !== undefined ? midiToFreq(glideFrom) : freq;
  const stop = time + duration + 0.28;

  const main = v.src(ctx.createOscillator());
  main.setPeriodicWave(getPulseWave(ctx, chip > 0.5 ? 0.25 : 0.35));
  main.frequency.setValueAtTime(startFreq, time);
  if (startFreq !== freq) main.frequency.exponentialRampToValueAtTime(freq, time + 0.035);

  const sub = v.src(ctx.createOscillator());
  sub.type = 'triangle';
  sub.frequency.setValueAtTime(startFreq, time);
  if (startFreq !== freq) sub.frequency.exponentialRampToValueAtTime(freq, time + 0.035);
  sub.detune.value = -4;

  const mainG = ctx.createGain();
  mainG.gain.value = 0.38 + chip * 0.32;
  const subG = ctx.createGain();
  subG.gain.value = 0.52 - chip * 0.22;

  if (duration > 0.22) {
    const vib = v.src(ctx.createOscillator());
    vib.frequency.value = 5.8;
    const vd = ctx.createGain();
    vd.gain.setValueAtTime(0, time);
    vd.gain.linearRampToValueAtTime(freq * 0.008, time + Math.min(0.28, duration * 0.55));
    vib.connect(vd);
    vd.connect(main.frequency);
    vd.connect(sub.frequency);
    vib.start(time);
    vib.stop(stop);
  }

  const lp = biquad(ctx);
  lp.type = 'lowpass';
  const top = 1600 + chip * 1800;
  lp.frequency.setValueAtTime(top, time);
  lp.frequency.exponentialRampToValueAtTime(Math.max(680, top * 0.58), time + Math.max(0.12, duration));
  lp.Q.value = 1.1;

  const amp = ctx.createGain();
  const peak = 0.29 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.006);
  amp.gain.setTargetAtTime(peak * 0.68, time + 0.04, 0.11);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.055);

  main.connect(mainG);
  sub.connect(subG);
  mainG.connect(lp);
  subG.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out, pan));

  main.start(time);
  sub.start(time);
  main.stop(stop);
  sub.stop(stop);
}

/** Dub-techno chord stab: the whole chord through a resonant band-pass with a short pluck envelope. */
export function playStab(
  ctx: Ctx, out: AudioNode, voicing: number[], time: number, velocity: number, tone = 0.5, length = 0.16
): void {
  const v = new Voice(ctx);
  const filter = biquad(ctx);
  filter.type = 'bandpass';
  filter.Q.value = 1.6;
  const centre = 420 + tone * 1900;
  filter.frequency.setValueAtTime(centre * 1.6, time);
  filter.frequency.exponentialRampToValueAtTime(centre, time + length);
  const amp = ctx.createGain();
  const peak = (0.95 / Math.sqrt(voicing.length)) * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.006);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + length);
  filter.connect(amp);
  amp.connect(v.to(out));
  for (const midi of voicing) {
    const osc = v.src(ctx.createOscillator());
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi), time);
    osc.detune.value = (Math.random() - 0.5) * 12;
    osc.connect(filter);
    osc.start(time);
    osc.stop(time + length + 0.05);
  }
}

/** Short filtered synth pluck for arpeggios (melodic house, synthwave, chiptune). */
export function playSynthPluck(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number,
  brightness = 0.5, chip = 0, pan = 0
): void {
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const saw = v.src(ctx.createOscillator());
  saw.type = chip > 0.5 ? 'square' : 'sawtooth';
  saw.frequency.setValueAtTime(freq, time);
  const sq = v.src(ctx.createOscillator());
  sq.type = 'square';
  sq.frequency.setValueAtTime(freq * (chip > 0.5 ? 2 : 1.005), time);
  const sqGain = ctx.createGain();
  sqGain.gain.value = 0.35 + chip * 0.3;
  const filter = biquad(ctx);
  filter.type = 'lowpass';
  filter.Q.value = 2.4 - chip * 1.6;
  const top = 700 + brightness * 4200 + chip * 3500;
  filter.frequency.setValueAtTime(top, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(260, top * (0.18 + chip * 0.5)), time + Math.max(0.05, duration * 0.8));
  const amp = ctx.createGain();
  const peak = 0.2 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.06);
  saw.connect(filter);
  sq.connect(sqGain);
  sqGain.connect(filter);
  filter.connect(amp);
  amp.connect(v.to(out, pan));
  const stop = time + duration + 0.1;
  saw.start(time);
  sq.start(time);
  saw.stop(stop);
  sq.stop(stop);
}

/* =========================================================================
 * LEADS, FLUTE
 * ========================================================================= */

export type LeadType = 'soft' | 'saw' | 'sine' | 'whistle';

export function playLead(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number,
  type: LeadType = 'soft', chip = 0, pan = 0, glideFrom?: number
): void {
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const startFreq = glideFrom !== undefined ? midiToFreq(glideFrom) : freq;
  const oscs: OscillatorNode[] = [];
  const filter = biquad(ctx);
  filter.type = 'lowpass';
  const top = (type === 'saw' ? 3400 : type === 'sine' ? 2400 : 2000) + chip * 4200;
  filter.frequency.setValueAtTime(top, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(500, top * 0.55), time + duration);
  filter.Q.value = type === 'saw' ? 1.8 : 0.7;

  const add = (wave: OscillatorType, gain: number, detune: number, mult = 1): void => {
    const o = v.src(ctx.createOscillator());
    o.type = wave;
    o.frequency.setValueAtTime(startFreq * mult, time);
    if (startFreq !== freq) o.frequency.exponentialRampToValueAtTime(freq * mult, time + 0.07);
    o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.value = gain;
    o.connect(g);
    g.connect(filter);
    oscs.push(o);
  };

  const analog = 1 - chip * 0.75;
  if (type === 'saw') {
    add('sawtooth', 0.5 * analog, -9);
    add('sawtooth', 0.5 * analog, 9);
  } else if (type === 'sine') {
    add('sine', 0.9 * analog, 0);
    add('triangle', 0.25 * analog, 4, 2);
  } else if (type === 'whistle') {
    add('sine', 1.0 * analog, 0);
    add('sine', 0.12 * analog, 0, 3);
  } else {
    add('triangle', 0.9 * analog, -4);
    add('sawtooth', 0.22 * analog, 5);
  }
  if (chip > 0.05) add('square', 0.42 * chip, 0);

  // Delayed vibrato on held notes only.
  const stop = time + duration + 0.3;
  if (duration > 0.28 && chip < 0.7) {
    const vib = v.src(ctx.createOscillator());
    vib.frequency.value = 5.4;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, time);
    depth.gain.linearRampToValueAtTime(freq * 0.006, time + Math.min(0.35, duration));
    vib.connect(depth);
    for (const o of oscs) depth.connect(o.frequency);
    vib.start(time);
    vib.stop(stop);
  }

  const amp = ctx.createGain();
  const peak = 0.3 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + (chip > 0.5 ? 0.004 : 0.016));
  amp.gain.setTargetAtTime(peak * 0.7, time + 0.05, 0.12);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.07);
  filter.connect(amp);
  amp.connect(v.to(out, pan));
  for (const o of oscs) {
    o.start(time);
    o.stop(stop);
  }
}

/** The flute lead of Lo-Fi Study and Bossa Nova: a low alto flute, an octave under the line (acoustic.ts). */
export function playFlute(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, time: number, duration: number,
  velocity: number, _breath = 0.4, pan = 0, _bend = 0
): void {
  return playAltoFlute(ctx, out, buffers, midi, time, duration, velocity, pan);
}

/* =========================================================================
 * BASS
 * ========================================================================= */

export type BassStyle = 'sub' | 'moog' | 'octave' | 'reese' | 'upright' | 'chip' | 'pluck' | 'glideSub'
  | 'feltBass' // piano
  | 'rolling' // indie
  | 'liquid'; // liquid

/**
 * Every bass style carries energy at 2×–4× the fundamental on purpose: a pure
 * 55–110 Hz sine is simply absent on 13" laptop speakers, which is where this
 * app lives.
 */
export function playBass(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number,
  style: BassStyle, glideFrom?: number
): void {
  if (style === 'rolling') return playRollingBass(ctx, out, midi, time, duration, velocity); // indie
  if (style === 'liquid') return playLiquidBass(ctx, out, midi, time, duration, velocity, glideFrom); // liquid
  if (style === 'upright') return playAcousticUpright(ctx, out, midi, time, duration, velocity, glideFrom);
  if (style === 'glideSub') return playGlideBass(ctx, out, midi, time, duration, velocity, glideFrom);
  const v = new Voice(ctx);
  const freq = midiToFreq(midi);
  const from = glideFrom !== undefined ? midiToFreq(glideFrom) : freq;
  const stop = time + duration + 0.25;
  const amp = ctx.createGain();
  const peak = 0.5 * velocity;
  const oscs: OscillatorNode[] = [];

  const osc = (wave: OscillatorType, mult: number, detune = 0): OscillatorNode => {
    const o = v.src(ctx.createOscillator());
    o.type = wave;
    o.frequency.setValueAtTime(from * mult, time);
    if (from !== freq) o.frequency.exponentialRampToValueAtTime(freq * mult, time + 0.09);
    o.detune.value = detune;
    oscs.push(o);
    return o;
  };

  const sub = osc(style === 'chip' ? 'triangle' : 'sine', 1);
  const subGain = ctx.createGain();
  subGain.gain.value = style === 'reese' ? 0.7 : 0.85;
  sub.connect(subGain);
  subGain.connect(amp);

  const filter = biquad(ctx);
  filter.type = 'lowpass';
  const colour = ctx.createGain();
  filter.connect(colour);
  colour.connect(amp);

  if (style === 'sub') {
    osc('triangle', 2).connect(filter);
    filter.frequency.setValueAtTime(520, time);
    filter.frequency.exponentialRampToValueAtTime(300, time + Math.min(0.3, duration));
    colour.gain.value = 0.28;
  } else if (style === 'reese') {
    osc('sawtooth', 1, -16).connect(filter);
    osc('sawtooth', 1, 16).connect(filter);
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(340, time);
    filter.frequency.linearRampToValueAtTime(760, time + duration * 0.5);
    filter.frequency.linearRampToValueAtTime(360, time + duration);
    colour.gain.value = 0.4;
  } else if (style === 'chip') {
    osc('square', 1).connect(filter);
    filter.frequency.value = 2200;
    colour.gain.value = 0.3;
  } else if (style === 'pluck') {
    osc('sawtooth', 1).connect(filter);
    filter.Q.value = 2.2;
    filter.frequency.setValueAtTime(1500, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + 0.14);
    colour.gain.value = 0.5;
  } else {
    // moog / octave
    osc('sawtooth', 1).connect(filter);
    if (style === 'octave') osc('square', 2, 6).connect(filter);
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(style === 'octave' ? 1500 : 1100, time);
    filter.frequency.exponentialRampToValueAtTime(260, time + Math.min(0.2, duration));
    colour.gain.value = 0.5;
  }

  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.008);
  if (style === 'pluck') {
    amp.gain.setTargetAtTime(peak * 0.35, time + 0.02, 0.18);
  }
  amp.gain.setTargetAtTime(0.0001, time + duration, style === 'sub' || style === 'reese' ? 0.06 : 0.03);
  amp.connect(v.to(out));
  for (const o of oscs) {
    o.start(time);
    o.stop(stop);
  }
}

/* =========================================================================
 * FORMANT VOICE (chops + choir) — Rosenberg/LF Glottal-Pulse Model
 * ========================================================================= */

export type Vowel = 'ah' | 'oh' | 'oo' | 'eh' | 'ee';

/** First four formants (Hz) for a warm alto/mezzo vocal tract (F1–F3 vowel + F4 presence). */
const VOWELS: Record<Vowel, [number, number, number, number]> = {
  ah: [740, 1180, 2680, 3400],
  oh: [460, 840, 2620, 3350],
  oo: [330, 750, 2450, 3250],
  eh: [550, 1740, 2580, 3380],
  ee: [310, 2120, 2900, 3550],
};
const FORMANT_GAIN = [1.0, 0.64, 0.28, 0.11];
// Wider than textbook bandwidths so fundamentals above 300 Hz still excite the vowel evenly.
const FORMANT_Q = [3.1, 4.6, 5.8, 6.5];

const glottalWaveCache = new WeakMap<Ctx, PeriodicWave>();
const pressedGlottalWaveCache = new WeakMap<Ctx, PeriodicWave>();

/**
 * Rosenberg / LF-style glottal pulse wave (~-12 dB/oct vocal fold rolloff):
 * warm, breathy human chest harmonics without the harsh buzz of a raw sawtooth.
 */
function getGlottalWave(ctx: Ctx): PeriodicWave {
  let w = glottalWaveCache.get(ctx);
  if (!w) {
    const K = 28;
    const real = new Float32Array(K + 1);
    const imag = new Float32Array(K + 1);
    let power = 0;
    for (let k = 1; k <= K; k++) {
      // Natural glottal source: smooth -12 dB/oct rolloff with soft spectral tilt
      const a = (k === 1 ? 1.15 : Math.pow(k, -1.48)) * Math.exp(-k / 20);
      const ph = k * 0.65;
      real[k] = a * Math.cos(ph);
      imag[k] = a * Math.sin(ph);
      power += (a * a) / 2;
    }
    const norm = 0.55 / Math.sqrt(power);
    for (let k = 1; k <= K; k++) {
      real[k] *= norm;
      imag[k] *= norm;
    }
    w = ctx.createPeriodicWave(real, imag, { disableNormalization: true });
    glottalWaveCache.set(ctx, w);
  }
  return w;
}

/** Pressed glottal wave with richer upper chest harmonics for low baritone chants. */
function getPressedGlottalWave(ctx: Ctx): PeriodicWave {
  let w = pressedGlottalWaveCache.get(ctx);
  if (!w) {
    const K = 30;
    const real = new Float32Array(K + 1);
    const imag = new Float32Array(K + 1);
    let power = 0;
    for (let k = 1; k <= K; k++) {
      const a = (k === 1 ? 1.05 : Math.pow(k, -1.12)) * Math.exp(-k / 16);
      const ph = k * 0.65;
      real[k] = a * Math.cos(ph);
      imag[k] = a * Math.sin(ph);
      power += (a * a) / 2;
    }
    const norm = 0.55 / Math.sqrt(power);
    for (let k = 1; k <= K; k++) {
      real[k] *= norm;
      imag[k] *= norm;
    }
    w = ctx.createPeriodicWave(real, imag, { disableNormalization: true });
    pressedGlottalWaveCache.set(ctx, w);
  }
  return w;
}

function formantBank(
  ctx: Ctx, source: AudioNode, a: Vowel, b: Vowel, time: number, morphSec: number,
  tractScale = 1.0, qScale = 1.0, extraPresence = 0
): GainNode {
  const sum = ctx.createGain();
  const va = VOWELS[a];
  const vb = VOWELS[b];
  for (let i = 0; i < 4; i++) {
    const bp = biquad(ctx);
    bp.type = 'bandpass';
    bp.Q.value = FORMANT_Q[i] * qScale;
    const fa = Math.min(5800, va[i] * tractScale);
    const fb = Math.min(5800, vb[i] * tractScale);
    bp.frequency.setValueAtTime(fa, time);
    if (fa !== fb) bp.frequency.exponentialRampToValueAtTime(fb, time + Math.max(0.08, morphSec));
    const g = ctx.createGain();
    g.gain.value = FORMANT_GAIN[i] * (i === 2 ? 1 + extraPresence : 1);
    source.connect(bp);
    bp.connect(g);
    g.connect(sum);
  }
  return sum;
}

export interface ChopOptions {
  from?: Vowel;
  to?: Vowel;
  stutter?: number;  // number of rhythmic slices
  scoop?: number;    // 0..1 pitch scoop depth
  pan?: number;
}

/**
 * Human-like vocal chop: Rosenberg glottal-pulse double-tracked voices + soft vocal breath
 * through a 4-formant morphing vocal tract ("ah→oo", "eh→ah" …).
 */
export function playVocalChop(
  ctx: Ctx, out: AudioNode, _bank: SampleBank, buffers: NoiseBuffers, midi: number, time: number, duration: number,
  velocity: number, opts: ChopOptions = {}
): void {
  const v = new Voice(ctx);
  const from = opts.from ?? 'ah';
  const to = opts.to ?? from;
  const stutter = Math.max(1, opts.stutter ?? 1);
  const scoop = opts.scoop ?? 0.4;
  const stop = time + duration + 0.42;
  const freq = midiToFreq(midi);
  const wave = getGlottalWave(ctx);

  const tilt = biquad(ctx);
  tilt.type = 'lowpass';
  tilt.frequency.value = 3900;

  const vib = v.src(ctx.createOscillator());
  vib.frequency.value = 5.15 + (Math.random() - 0.5) * 0.4;
  const vd = ctx.createGain();
  vd.gain.setValueAtTime(0, time);
  vd.gain.linearRampToValueAtTime(14, time + Math.min(0.32, duration));
  vib.connect(vd);

  // Double-tracked glottal voice for natural vocal warmth (zero raw saw buzz)
  for (const cents of [-7, 7]) {
    const o = v.src(ctx.createOscillator());
    o.setPeriodicWave(wave);
    o.frequency.setValueAtTime(freq * (1 - 0.055 * scoop), time);
    o.frequency.exponentialRampToValueAtTime(freq, time + 0.045 + 0.045 * scoop);
    o.detune.value = cents + (Math.random() - 0.5) * 4;
    vd.connect(o.detune);
    o.connect(tilt);
    o.start(time);
    o.stop(stop);
  }

  const breath = noiseSource(v, ctx, buffers.pink, time, duration + 0.3);
  const breathHP = biquad(ctx);
  breathHP.type = 'highpass';
  breathHP.frequency.value = 950;
  const breathGain = ctx.createGain();
  breathGain.gain.value = 0.34;
  breath.connect(breathHP);
  breathHP.connect(breathGain);
  breathGain.connect(tilt);

  const formants = formantBank(ctx, tilt, from, to, time, Math.max(0.06, duration * 0.6));
  const amp = ctx.createGain();
  const peak = 2.05 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  if (stutter > 1) {
    const slice = duration / stutter;
    for (let s = 0; s < stutter; s++) {
      const t0 = time + s * slice;
      amp.gain.setTargetAtTime(peak * (s === 0 ? 1 : 0.82), t0, 0.006);
      amp.gain.setTargetAtTime(0.0001, t0 + slice * 0.6, 0.014);
    }
  } else {
    amp.gain.linearRampToValueAtTime(peak, time + Math.min(0.065, duration * 0.35));
    amp.gain.setTargetAtTime(peak * 0.72, time + 0.07, 0.16);
    amp.gain.setTargetAtTime(0.0001, time + duration, 0.075);
  }
  formants.connect(amp);
  amp.connect(v.to(out, opts.pan ?? 0));
  vib.start(time);
  vib.stop(stop);
}

/** Sustained warm wordless choir ("ooh" / "ah") with Classic, Wide SATB, and Baritone Chant variants. */
export function playChoir(
  ctx: Ctx, out: AudioNode, _bank: SampleBank, buffers: NoiseBuffers, notes: number[], time: number, duration: number,
  velocity: number, vowel: Vowel = 'oo', toVowel: Vowel = 'ah', variant: ChoirVoiceId = 'classic',
  chord: { rootPc: number; pcs: number[] } | null = null
): void {
  if (variant === 'satb') {
    const v = new Voice(ctx);
    const base = notes.length >= 4
      ? [...notes.slice(-4)].sort((a, b) => a - b)
      : [Math.max(40, Math.min(55, (notes[0] ?? 57) - 12)), ...notes].sort((a, b) => a - b);
    const tracts = [0.78, 0.90, 1.00, 1.14]; // Bass, Tenor, Alto, Soprano
    const pans = [-0.76, -0.26, 0.26, 0.76];
    const gains = [0.30, 0.25, 0.24, 0.22];
    const wave = getGlottalWave(ctx);

    base.forEach((midi, idx) => {
      const slot = Math.min(3, idx);
      const f0 = midiToFreq(midi);
      for (let s = 0; s < 2; s++) {
        const delay = slot * 0.018 + s * 0.036 + Math.random() * 0.02;
        const ts = time + delay;
        const stop = ts + duration + 1.5;
        const src = ctx.createGain();

        const o = v.src(ctx.createOscillator());
        o.setPeriodicWave(wave);
        o.frequency.setValueAtTime(f0 * Math.pow(2, -0.18 / 12), ts);
        o.frequency.exponentialRampToValueAtTime(f0, ts + 0.18);
        o.detune.value = (s === 0 ? -7.5 : 7.5) + (Math.random() - 0.5) * 6;
        o.connect(src);
        o.start(ts);
        o.stop(stop);

        const vib = v.src(ctx.createOscillator());
        vib.frequency.value = 4.2 + slot * 0.32 + s * 0.28 + Math.random() * 0.25;
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(0, ts);
        vg.gain.linearRampToValueAtTime(slot === 0 ? 5.5 : 10.5, ts + 0.75 + s * 0.25);
        vib.connect(vg).connect(o.detune);
        vib.start(ts);
        vib.stop(stop);

        const br = loopNoiseSource(v, ctx, buffers.pink, ts, duration + 1.2);
        const bh = biquad(ctx);
        bh.type = 'highpass';
        bh.frequency.value = 700;
        const bg = ctx.createGain();
        bg.gain.value = slot === 3 ? 0.48 : 0.32;
        br.connect(bh);
        bh.connect(bg);
        bg.connect(src);

        const formants = formantBank(ctx, src, vowel, toVowel, ts, duration * 0.75, tracts[slot], 1.15, slot === 3 ? 0.18 : 0);
        const lp = biquad(ctx);
        lp.type = 'lowpass';
        lp.frequency.value = slot === 0 ? 2200 : 4200;
        const amp = ctx.createGain();
        const peak = gains[slot] * velocity * 1.18;
        amp.gain.setValueAtTime(0.0001, ts);
        amp.gain.linearRampToValueAtTime(peak, ts + Math.min(0.95 + slot * 0.1, duration * 0.48));
        amp.gain.setTargetAtTime(0.0001, ts + duration * 0.88, 0.42);
        formants.connect(lp);
        lp.connect(amp);
        amp.connect(v.to(out, Math.max(-0.9, Math.min(0.9, pans[slot] + (s === 0 ? -0.14 : 0.14)))));
      }
    });
    return;
  }

  if (variant === 'baritone') {
    const v = new Voice(ctx);
    const wave = getPressedGlottalWave(ctx);
    // `notes` are the top of the voicing, so the chord itself says where the root is.
    const pc = chord?.rootPc ?? (((notes[0] ?? 50) % 12) + 12) % 12;
    const root = 36 + pc; // C2..B2
    // Open fifths & octaves; a chord with an altered fifth keeps its own.
    const fifth = [7, 6, 8].find((iv) => chord?.pcs.includes((pc + iv) % 12)) ?? 7;
    const stack = [root, root + fifth, root + 12, root + 12 + fifth];
    const pans = [0, -0.58, 0.58, 0];
    const gains = [0.56, 0.36, 0.35, 0.21];

    stack.forEach((midi, idx) => {
      const f0 = midiToFreq(midi);
      const ts = time + idx * 0.035;
      const stop = ts + duration + 1.6;
      const src = ctx.createGain();

      for (const det of [-5.5, 5.5]) {
        const o = v.src(ctx.createOscillator());
        o.setPeriodicWave(wave);
        o.frequency.setValueAtTime(f0 * Math.pow(2, -0.35 / 12), ts);
        o.frequency.exponentialRampToValueAtTime(f0, ts + 0.42);
        o.detune.value = det + (Math.random() - 0.5) * 3;
        o.connect(src);
        o.start(ts);
        o.stop(stop);
      }
      if (idx === 0) {
        const sub = v.src(ctx.createOscillator());
        sub.type = 'sine';
        sub.frequency.value = f0;
        const sg = ctx.createGain();
        sg.gain.value = 0.28;
        sub.connect(sg);
        sg.connect(src);
        sub.start(ts);
        sub.stop(stop);
      }

      const br = loopNoiseSource(v, ctx, buffers.pink, ts, duration + 1.3);
      const blp = biquad(ctx);
      blp.type = 'lowpass';
      blp.frequency.value = 1400;
      const bg = ctx.createGain();
      bg.gain.value = 0.34;
      br.connect(blp);
      blp.connect(bg);
      bg.connect(src);

      const tract = 0.74 + idx * 0.03;
      const formants = formantBank(ctx, src, 'oh', idx % 2 === 0 ? 'ah' : 'oo', ts, duration * 0.85, tract, 1.3);
      const chest = biquad(ctx);
      chest.type = 'peaking';
      chest.frequency.value = 155;
      chest.Q.value = 1.25;
      chest.gain.value = 5.5;
      const lp = biquad(ctx);
      lp.type = 'lowpass';
      lp.frequency.value = 1950;
      const amp = ctx.createGain();
      const peak = gains[idx] * velocity * 0.95;
      amp.gain.setValueAtTime(0.0001, ts);
      amp.gain.linearRampToValueAtTime(peak, ts + Math.min(0.95, duration * 0.45));
      amp.gain.setTargetAtTime(0.0001, ts + duration * 0.88, 0.48);
      formants.connect(chest);
      chest.connect(lp);
      lp.connect(amp);
      amp.connect(v.to(out, pans[idx]));
    });
    return;
  }

  const v = new Voice(ctx);
  const src = ctx.createGain();
  const stop = time + duration + 1.35;
  const wave = getGlottalWave(ctx);

  const vibA = v.src(ctx.createOscillator());
  vibA.frequency.value = 4.65;
  const vdA = ctx.createGain();
  vdA.gain.value = 9.5;
  vibA.connect(vdA);
  vibA.start(time);
  vibA.stop(stop);

  const vibB = v.src(ctx.createOscillator());
  vibB.frequency.value = 5.15;
  const vdB = ctx.createGain();
  vdB.gain.value = 8.5;
  vibB.connect(vdB);
  vibB.start(time);
  vibB.stop(stop);

  notes.forEach((midi, idx) => {
    const f0 = midiToFreq(midi);
    for (let p = 0; p < 2; p++) {
      const o = v.src(ctx.createOscillator());
      o.setPeriodicWave(wave);
      o.frequency.setValueAtTime(f0, time);
      o.detune.value = (p === 0 ? -8 : 8) + (Math.random() - 0.5) * 5;
      ((idx + p) % 2 === 0 ? vdA : vdB).connect(o.detune);
      o.connect(src);
      o.start(time);
      o.stop(stop);
    }
  });

  const breath = noiseSource(v, ctx, buffers.pink, time, Math.min(4.5, duration + 1));
  const bg = ctx.createGain();
  bg.gain.value = 0.72;
  breath.connect(bg);
  bg.connect(src);

  const formants = formantBank(ctx, src, vowel, toVowel, time, duration * 0.8);
  const amp = ctx.createGain();
  const peak = (1.35 / Math.sqrt(Math.max(1, notes.length))) * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + Math.min(1.25, duration * 0.42));
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.34);
  formants.connect(amp);
  amp.connect(v.to(out));
}

/* =========================================================================
 * DRUMS & PERCUSSION
 * ========================================================================= */

export type KickKit = 'soft' | 'punch' | 'deep' | 'long' | 'dusty' | 'chip'
  | 'lofiDusty' // lofi
  | 'house'; // indie

export function playKick(ctx: Ctx, out: AudioNode, time: number, level: number, kit: KickKit = 'punch'): void {
  if (level <= 0.01) return;
  if (kit === 'soft') return playFeltKick(ctx, out, time, level, false);
  const v = new Voice(ctx);
  const p = {
    punch: { f0: 165, f1: 46, sweep: 0.075, decay: 0.3, click: 0.45, knock: 0.35 },
    deep: { f0: 110, f1: 42, sweep: 0.12, decay: 0.42, click: 0.0, knock: 0.25 },
    long: { f0: 140, f1: 40, sweep: 0.1, decay: 0.7, click: 0.25, knock: 0.3 },
    dusty: { f0: 135, f1: 55, sweep: 0.09, decay: 0.22, click: 0.0, knock: 0.48 },
    chip: { f0: 195, f1: 44, sweep: 0.065, decay: 0.17, click: 0.38, knock: 0.45 },
    lofiDusty: { f0: 116, f1: 49, sweep: 0.085, decay: 0.31, click: 0.0, knock: 0.42 }, // warm felt boom-bap, zero digital square click
    house: { f0: 150, f1: 47, sweep: 0.085, decay: 0.46, click: 0.26, knock: 0.3 }, // indie
  }[kit];

  const osc = v.src(ctx.createOscillator());
  if (kit === 'chip') osc.type = 'triangle';
  osc.frequency.setValueAtTime(p.f0, time);
  osc.frequency.exponentialRampToValueAtTime(p.f1, time + p.sweep);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.95 * level, time + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + p.decay);
  osc.connect(amp);
  amp.connect(v.to(out));
  osc.start(time);
  osc.stop(time + p.decay + 0.05);

  // "Knock" an octave-and-a-half up: the part of a kick a laptop speaker can play.
  const knock = v.src(ctx.createOscillator());
  knock.type = 'triangle';
  knock.frequency.setValueAtTime(p.f0 * 2.4, time);
  knock.frequency.exponentialRampToValueAtTime(p.f1 * 2.6, time + p.sweep * 0.8);
  const kAmp = ctx.createGain();
  kAmp.gain.setValueAtTime(p.knock * level, time);
  kAmp.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
  knock.connect(kAmp);
  kAmp.connect(v.to(out));
  knock.start(time);
  knock.stop(time + 0.12);

  if (p.click > 0.05) {
    const click = v.src(ctx.createOscillator());
    click.type = kit === 'chip' ? 'square' : 'triangle';
    click.frequency.setValueAtTime(kit === 'chip' ? 1900 : 1450, time);
    click.frequency.exponentialRampToValueAtTime(220, time + 0.011);
    const cAmp = ctx.createGain();
    cAmp.gain.setValueAtTime(0.2 * p.click * level, time);
    cAmp.gain.exponentialRampToValueAtTime(0.0001, time + 0.016);
    click.connect(cAmp);
    cAmp.connect(v.to(out));
    click.start(time);
    click.stop(time + 0.03);
  }
}

export type SnareKit = 'dusty' | 'crisp' | 'gated' | 'big' | 'brush' | 'tight' | 'chip'
  | 'lofiDusty' // lofi
  | 'neonGate' // synthwave
  | 'liquid'; // liquid

export function playSnare(
  ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number, kit: SnareKit = 'crisp'
): void {
  if (kit === 'neonGate') return playNeonSnare(ctx, out, wet, buffers, time, level); // synthwave
  if (kit === 'liquid') return playLiquidSnare(ctx, out, wet, buffers.white, time, level); // liquid
  if (kit === 'brush') return playBrushSnare(ctx, out, time, level);
  const v = new Voice(ctx);
  if (level <= 0.01) return;
  const p = {
    dusty: { hp: 900, lp: 5200, decay: 0.15, body: 172, bodyAmt: 0.5, wet: 0.08 },
    crisp: { hp: 1500, lp: 11000, decay: 0.16, body: 205, bodyAmt: 0.45, wet: 0.18 },
    gated: { hp: 1000, lp: 9000, decay: 0.3, body: 190, bodyAmt: 0.55, wet: 0.9 },
    big: { hp: 800, lp: 10000, decay: 0.26, body: 180, bodyAmt: 0.6, wet: 0.6 },
    tight: { hp: 1900, lp: 12000, decay: 0.1, body: 230, bodyAmt: 0.4, wet: 0.1 },
    chip: { hp: 1400, lp: 6400, decay: 0.11, body: 260, bodyAmt: 0.48, wet: 0.12 },
    lofiDusty: { hp: 750, lp: 4600, decay: 0.17, body: 185, bodyAmt: 0.55, wet: 0.12 }, // lofi: thicker, darker
    neonGate: { hp: 1000, lp: 9000, decay: 0.3, body: 190, bodyAmt: 0.55, wet: 0.9 }, // synthwave (fallback)
  }[kit];

  const src = noiseSource(v, ctx, buffers.white, time, p.decay + 0.08);
  const hp = biquad(ctx);
  hp.type = 'highpass';
  hp.frequency.value = p.hp;
  const lp = biquad(ctx);
  lp.type = 'lowpass';
  lp.frequency.value = p.lp;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.55 * level, time + 0.003);
  if (kit === 'gated') {
    // 80s gate: the tail holds, then is cut off.
    amp.gain.setTargetAtTime(0.3 * level, time + 0.02, 0.05);
    amp.gain.setTargetAtTime(0.0001, time + p.decay * 0.75, 0.012);
  } else {
    amp.gain.exponentialRampToValueAtTime(0.0001, time + p.decay);
  }
  src.connect(hp);
  hp.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out));
  if (p.wet > 0.05) {
    const w = ctx.createGain();
    w.gain.value = p.wet;
    amp.connect(w);
    w.connect(v.to(wet));
  }

  if (p.bodyAmt > 0.05) {
    const body = v.src(ctx.createOscillator());
    body.type = 'triangle';
    body.frequency.setValueAtTime(p.body * 1.25, time);
    body.frequency.exponentialRampToValueAtTime(p.body * 0.75, time + 0.07);
    const bAmp = ctx.createGain();
    bAmp.gain.setValueAtTime(0.55 * p.bodyAmt * level, time);
    bAmp.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    body.connect(bAmp);
    bAmp.connect(v.to(out));
    body.start(time);
    body.stop(time + 0.14);
  }
}

export function playClap(
  ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number, tail = 0.3
): void {
  const v = new Voice(ctx);
  if (level <= 0.01) return;
  const bp = biquad(ctx);
  bp.type = 'bandpass';
  bp.frequency.value = 1350;
  bp.Q.value = 1.1;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  // Three quick "hands" then the room.
  for (let i = 0; i < 3; i++) {
    const t = time + i * 0.011;
    amp.gain.setValueAtTime(0.7 * level, t);
    amp.gain.exponentialRampToValueAtTime(0.12 * level, t + 0.009);
  }
  amp.gain.setValueAtTime(0.6 * level, time + 0.033);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.033 + 0.16);
  const src = noiseSource(v, ctx, buffers.white, time, 0.3);
  src.connect(bp);
  bp.connect(amp);
  amp.connect(v.to(out));
  const w = ctx.createGain();
  w.gain.value = tail;
  amp.connect(w);
  w.connect(v.to(wet));
}

export type HatType = 'closed' | 'open' | 'shaker' | 'ride' | 'tick' | 'dusty' | 'chip';

export function playHat(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, level: number, type: HatType = 'closed', pan = 0
): void {
  if (level <= 0.01) return;
  if (type === 'shaker') return playGanzaShaker(ctx, out, time, level, pan);
  if (type === 'closed' || type === 'open' || type === 'dusty' || type === 'ride') {
    return playBronzeHat(ctx, out, time, level, type, pan);
  }
  const v = new Voice(ctx);
  const p = {
    tick: { hp: 9500, lp: 18000, attack: 0.001, decay: 0.022, gain: 0.3 },
    chip: { hp: 5600, lp: 10500, attack: 0.001, decay: 0.026, gain: 0.26 },
  }[type];
  const src = noiseSource(v, ctx, buffers.white, time, p.decay + 0.04);
  const hp = biquad(ctx);
  hp.type = 'highpass';
  hp.frequency.value = p.hp;
  const lp = biquad(ctx);
  lp.type = 'lowpass';
  lp.frequency.value = p.lp;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(p.gain * level, time + p.attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + p.attack + p.decay);
  src.connect(hp);
  hp.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out, pan));
}

export type PercType = 'conga' | 'bongo' | 'tomLow' | 'tomMid' | 'tomHigh' | 'rim' | 'wood' | 'taiko';

export function playPerc(ctx: Ctx, out: AudioNode, time: number, level: number, type: PercType, pan = 0): void {
  if (level <= 0.01) return;
  if (type === 'conga') return playAcousticConga(ctx, out, time, level, pan, false);
  if (type === 'bongo') return playAcousticConga(ctx, out, time, level, pan, true);
  if (type === 'rim') return playWoodRim(ctx, out, time, level, pan, false);
  if (type === 'wood') return playWoodRim(ctx, out, time, level, pan, true);
  const v = new Voice(ctx);
  const p = {
    tomLow: { f0: 150, f1: 85, sweep: 0.12, decay: 0.34, wave: 'sine', gain: 0.7 },
    tomMid: { f0: 210, f1: 125, sweep: 0.1, decay: 0.28, wave: 'sine', gain: 0.62 },
    tomHigh: { f0: 290, f1: 180, sweep: 0.08, decay: 0.22, wave: 'sine', gain: 0.55 },
    taiko: { f0: 105, f1: 58, sweep: 0.16, decay: 0.9, wave: 'sine', gain: 0.85 },
  }[type] as { f0: number; f1: number; sweep: number; decay: number; wave: OscillatorType; gain: number };
  const osc = v.src(ctx.createOscillator());
  osc.type = p.wave;
  osc.frequency.setValueAtTime(p.f0, time);
  osc.frequency.exponentialRampToValueAtTime(p.f1, time + p.sweep);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(p.gain * level, time + 0.002);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + p.decay);
  osc.connect(amp);
  const dest = v.to(out, pan);
  amp.connect(dest);
  if (type === 'taiko') {
    // Warm wooden bachi mallet impact + coupled drumhead overtone (no raw square wave!)
    const o2 = v.src(ctx.createOscillator());
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(165, time);
    o2.frequency.exponentialRampToValueAtTime(94, time + 0.06);
    const lp = biquad(ctx);
    lp.type = 'lowpass';
    lp.frequency.value = 480;
    const a2 = ctx.createGain();
    a2.gain.setValueAtTime(0.32 * level, time);
    a2.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    o2.connect(lp);
    lp.connect(a2);
    a2.connect(dest);
    o2.start(time);
    o2.stop(time + 0.12);
  }
  osc.start(time);
  osc.stop(time + p.decay + 0.05);
}

export function playCrash(ctx: Ctx, out: AudioNode, _buffers: NoiseBuffers, time: number, level: number): void {
  if (level <= 0.01) return;
  return playBronzeCrash(ctx, out, time, level);
}

/* =========================================================================
 * TRANSITION FX
 * ========================================================================= */

/** Rising filtered-noise sweep into a peak. */
export function playRiser(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, duration: number, level: number): void {
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffers.pink;
  src.loop = true;
  const bp = biquad(ctx);
  bp.type = 'bandpass';
  bp.Q.value = 1.3;
  bp.frequency.setValueAtTime(320, time);
  bp.frequency.exponentialRampToValueAtTime(7200, time + duration);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, 1.3 * level), time + duration * 0.96);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.02);
  src.connect(bp);
  bp.connect(amp);
  amp.connect(v.to(out));
  src.start(time);
  src.stop(time + duration + 0.2);
}

/** Falling sweep that eases the track into a breakdown. */
export function playDownlifter(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, duration: number, level: number): void {
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffers.pink;
  src.loop = true;
  const bp = biquad(ctx);
  bp.type = 'bandpass';
  bp.Q.value = 1.0;
  bp.frequency.setValueAtTime(6200, time);
  bp.frequency.exponentialRampToValueAtTime(260, time + duration);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(1.0 * level, time);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  src.connect(bp);
  bp.connect(amp);
  amp.connect(v.to(out));
  src.start(time);
  src.stop(time + duration + 0.1);
}

/** Downbeat impact for the first bar of a peak: sub drop + cymbal wash. */
export function playImpact(ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number): void {
  const v = new Voice(ctx);
  const osc = v.src(ctx.createOscillator());
  osc.frequency.setValueAtTime(130, time);
  osc.frequency.exponentialRampToValueAtTime(38, time + 0.5);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.6 * level, time + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.9);
  osc.connect(amp);
  amp.connect(v.to(out));
  osc.start(time);
  osc.stop(time + 1);
  playCrash(ctx, out, buffers, time, level * 0.8);
  playCrash(ctx, wet, buffers, time, level * 0.5);
}

/** Slow drone (root + fifth) for beatless stations. */
export function playDrone(ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number): void {
  const v = new Voice(ctx);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.2 * velocity, time + duration * 0.4);
  amp.gain.setTargetAtTime(0.0001, time + duration * 0.8, duration * 0.2);
  const lp = biquad(ctx);
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  lp.connect(amp);
  amp.connect(v.to(out));
  const stop = time + duration * 1.9;
  for (const [semi, wave, dt] of [[0, 'sawtooth', -6], [0, 'sawtooth', 7], [7, 'triangle', 0], [12, 'sine', 3]] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = wave;
    o.frequency.value = midiToFreq(midi + semi);
    o.detune.value = dt;
    o.connect(lp);
    o.start(time);
    o.stop(stop);
  }
}

/** The voice-gain trim currently in force, for station voices built outside this file. */ // piano
export const voiceGainNow = (): number => voiceGain; // piano
/** Loudness trim of the enclosing withVoiceGain, for station voices kept in their own files. */ // tropical
export const currentVoiceGain = (): number => voiceGain; // tropical
export { Voice as StationVoice }; // chiptune
