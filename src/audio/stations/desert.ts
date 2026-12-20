import { StationVoice as Voice } from '../instruments';
import { midiToFreq } from '../theory';
import type { StationHooks, Tone } from '../styles';
import type { StationStep } from './bossa';
import type { StationModule } from './lazy';
import { Keep, pick, placeIn } from './v6kit';

/**
 * Desert Acoustic (v6): an oud in a courtyard at golden hour, procedural, no samples.
 *
 *  - Plucked strings are Karplus-Strong: a burst of plectrum noise through a delay line one period long,
 *    averaged on every pass, rendered once per note into a 3.2 s buffer and kept in a small cache (at most
 *    36 buffers, least recently used out first), so a long session never grows its memory.
 *  - Double-course oud: every pluck plays its string twice, the second course 7 cents sharp and 6 ms late,
 *    through a body resonance (340 Hz) and a gentle top cut. Desert Guitar (the station's second voice):
 *    one brighter, longer string with a quick spring-like flutter, no second course.
 *  - The band: the oud picks the chord in a rocking figure, a low string sounds the root, a soft open-fifth
 *    drone holds the key, and a breeze drifts through each phrase. With Drums up, the bendir: the dum (a
 *    sine falling from 145 to 66 Hz) and the tek (pink noise through a 2.1 kHz band) in a maqsum-like figure.
 *  - Space: the stock hall, plus a short canyon slapback (0.24 s, darkened, three or four repeats) on the
 *    chords and the lead. The echo loops are let go when the piece ends (teardown).
 * Every pluck is placed from the cable code (v6kit.pick).
 */

type Ctx = BaseAudioContext;

/* ---------------------------------------------------------------------------
 * Karplus-Strong strings, cached
 * ------------------------------------------------------------------------- */

const KS_SECONDS = 3.2;
const KS_CACHE_MAX = 36;
const ksCache = new Map<string, AudioBuffer>();
let ksMade = 0;

/** Development and tests: how many string buffers are cached and how many were ever made. */
export function desertCacheStats(): { cached: number; made: number; cap: number } {
  return { cached: ksCache.size, made: ksMade, cap: KS_CACHE_MAX };
}

function ksBuffer(ctx: Ctx, midi: number, decay: number, bright: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const key = `${sr}:${midi}:${decay}:${bright}`;
  const hit = ksCache.get(key);
  if (hit) {
    ksCache.delete(key);
    ksCache.set(key, hit); // most recently used last
    return hit;
  }
  const len = Math.floor(sr * KS_SECONDS);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const period = sr / midiToFreq(midi);
  const n = Math.max(2, Math.floor(period));
  const frac = period - n;
  const line = new Float32Array(n + 1);
  // the plectrum: noise from a fixed generator (the same string every time), low-passed by `bright`
  let x = (midi * 2654435761) >>> 0;
  let lpState = 0;
  for (let i = 0; i <= n; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const w = (x / 4294967296) * 2 - 1;
    lpState += bright * (w - lpState);
    line[i] = lpState;
  }
  let mean = 0;
  for (let i = 0; i <= n; i++) mean += line[i];
  mean /= n + 1;
  for (let i = 0; i <= n; i++) line[i] -= mean;
  let idx = 0;
  let prev = 0;
  // fractional delay by a one-pole all-pass, so higher notes stay in tune
  const ap = (1 - frac) / (1 + frac);
  let apX = 0, apY = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const next = line[(idx + 1) % (n + 1)];
    const avg = decay * 0.5 * (cur + next);
    const y = ap * avg + apX - ap * apY;
    apX = avg;
    apY = y;
    line[idx] = y;
    d[i] = cur;
    prev = cur;
    idx = (idx + 1) % (n + 1);
  }
  void prev;
  // a short fade at the end so a buffer that outlives its note never clicks
  const fade = Math.floor(sr * 0.05);
  for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
  ksCache.set(key, buf);
  ksMade++;
  while (ksCache.size > KS_CACHE_MAX) ksCache.delete(ksCache.keys().next().value as string);
  return buf;
}

/* ---------------------------------------------------------------------------
 * The canyon slapback (per layer input, kept for the piece)
 * ------------------------------------------------------------------------- */

const keep = new Keep();
const echoes = new WeakMap<AudioNode, AudioNode>();

function withEcho(ctx: Ctx, out: AudioNode): AudioNode {
  const have = echoes.get(out);
  if (have) return have;
  const input = ctx.createGain();
  input.connect(out);
  const send = ctx.createGain();
  send.gain.value = 0.34;
  const dl = ctx.createDelay(1);
  dl.delayTime.value = 0.24;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  const fb = ctx.createGain();
  fb.gain.value = 0.36;
  input.connect(send).connect(dl).connect(lp);
  lp.connect(fb).connect(dl);
  lp.connect(out);
  echoes.set(out, input);
  keep.add(ctx, [input, send, dl, lp, fb], [fb.gain, send.gain]);
  return input;
}

/* ---------------------------------------------------------------------------
 * Voices
 * ------------------------------------------------------------------------- */

const guitar = new WeakMap<Ctx, boolean>();

/** One pluck of the oud (two courses) or the desert guitar (one bright string). */
function pluck(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, kind: 'oud' | 'guitar' | 'bass'): void {
  if (vel <= 0.005) return;
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = kind === 'bass' ? 160 : 340;
  body.Q.value = 1.6;
  body.gain.value = kind === 'guitar' ? 1.5 : 4.2;
  const top = ctx.createBiquadFilter();
  top.type = 'lowpass';
  top.frequency.value = kind === 'guitar' ? 5200 : kind === 'bass' ? 1400 : 3100;
  const amp = ctx.createGain();
  const ring = Math.min(KS_SECONDS - 0.05, Math.max(0.35, dur + (kind === 'guitar' ? 1.6 : 0.9)));
  amp.gain.setValueAtTime(0.42 * vel, time);
  amp.gain.setValueAtTime(0.42 * vel, time + Math.max(0.05, ring - 0.25));
  amp.gain.linearRampToValueAtTime(0.0001, time + ring);
  body.connect(top).connect(amp).connect(dest);
  const decay = kind === 'guitar' ? 0.9984 : kind === 'bass' ? 0.9955 : 0.9968;
  const bright = kind === 'guitar' ? 0.78 : kind === 'bass' ? 0.32 : 0.58;
  const courses: Array<[number, number, number]> = kind === 'oud' ? [[0, 0, 1], [7, 0.006, 0.55]] : [[0, 0, 1]];
  for (const [cents, late, g] of courses) {
    const src = v.src(ctx.createBufferSource());
    src.buffer = ksBuffer(ctx, midi, decay, bright);
    src.detune.value = cents;
    const gn = ctx.createGain();
    gn.gain.value = g;
    src.connect(gn).connect(body);
    src.start(time + late);
    src.stop(time + late + ring + 0.02);
  }
  if (kind === 'guitar') {
    // a quick, shallow flutter on the held note, as a spring tank wobbles a clean guitar
    const lfo = v.src(ctx.createOscillator());
    lfo.frequency.value = 5.6;
    const lg = ctx.createGain();
    lg.gain.value = 0.08 * vel;
    lfo.connect(lg).connect(amp.gain);
    lfo.start(time + 0.15);
    lfo.stop(time + ring);
  }
}

/** A soft open-fifth drone under the chord: the key held, as a tanpura or a bowed string would. */
function drone(ctx: Ctx, out: AudioNode, root: number, time: number, dur: number, level: number): void {
  const v = new Voice(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 620;
  lp.Q.value = 0.7;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + Math.min(2.5, dur * 0.3));
  amp.gain.setValueAtTime(level, time + dur * 0.8);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur + 1.2);
  lp.connect(amp).connect(v.to(out, 0));
  for (const [semi, cents, g, type] of [[0, -4, 0.5, 'sawtooth'], [7, 3, 0.35, 'sawtooth'], [12, 0, 0.3, 'triangle']] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = type;
    o.frequency.value = midiToFreq(root + semi);
    o.detune.value = cents;
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn).connect(lp);
    o.start(time);
    o.stop(time + dur + 1.3);
  }
}

function breeze(ctx: Ctx, out: AudioNode, pink: AudioBuffer, time: number, dur: number, level: number, offset: number): void {
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = pink;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(320, time);
  bp.frequency.linearRampToValueAtTime(420, time + dur * 0.5);
  bp.frequency.linearRampToValueAtTime(340, time + dur);
  bp.Q.value = 0.7;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.4);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  src.connect(bp).connect(amp).connect(v.to(out, 0));
  src.start(time, offset % Math.max(0.1, pink.duration - 0.1));
  src.stop(time + dur + 0.05);
}

function dum(ctx: Ctx, out: AudioNode, time: number, level: number): void {
  const v = new Voice(ctx);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(145, time);
  o.frequency.exponentialRampToValueAtTime(66, time + 0.14);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.9 * level, time + 0.004);
  amp.gain.setTargetAtTime(0.0001, time + 0.01, 0.34 / 4);
  o.connect(amp).connect(v.to(out, -0.05));
  o.start(time);
  o.stop(time + 0.4);
}

function tek(ctx: Ctx, out: AudioNode, pink: AudioBuffer, time: number, level: number, pan: number, offset: number): void {
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2100;
  bp.Q.value = 3.2;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(1.6 * level, time + 0.002);
  amp.gain.setTargetAtTime(0.0001, time + 0.004, 0.065 / 4);
  src.connect(bp).connect(amp).connect(v.to(out, pan));
  src.start(time, offset % Math.max(0.1, pink.duration - 0.2));
  src.stop(time + 0.09);
}

function tone(ctx: Ctx, t: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): boolean {
  if (t !== 'oud' && t !== 'desertGuitar') return false;
  const g = t === 'desertGuitar' || guitar.get(ctx) === true;
  pluck(ctx, out, midi, time, dur, vel * (g ? 0.85 : 1), pan * 0.5 + 0.08, g ? 'guitar' : 'oud');
  return true;
}

/* ---------------------------------------------------------------------------
 * The band, one sixteenth at a time
 * ------------------------------------------------------------------------- */

/** The oud's chord figures (16ths): x = a chord tone, o = a softer one, b = the low course on the root. */
const FIGURES = ['b..x..x.o..x..o.', 'b.x...x.b..x.o..', 'b..xo..xb..x..o.', 'b.....x...x..x..'];
const QUIET_FIGURE = 'b.......o.......';
/** The bendir: maqsum-like, D = dum, t = tek, - = a ghost tek. */
const BENDIR = ['D.......t.......', 'D...t.t.D...t...', 'D.-.t.t.D.-.t.-.', 'D.-.t.t-D.t.t.-t'];

export function step(s: StationStep): void {
  const { ctx, mix, I, step: st, time, six, chord } = s;
  const seed = s.seeds?.chords ?? s.cfg.seed;
  const barSec = six * 16;
  const quiet = s.section === 'intro' || s.section === 'outro' || s.section === 'breakdown';
  const isGuitar = s.cfg.stationStyle === 'alt';
  const chords = withEcho(ctx, mix.chords);

  // The drone, on each chord, and a breeze through each phrase.
  if (st === 0 && s.isChordStart && I.chords > 0.05) {
    drone(ctx, mix.chords, placeIn(((s.key ?? chord.rootPc) % 12 + 12) % 12, 38), time, (s.chordBarsLeft ?? 1) * barSec, 0.05 + 0.05 * I.chords);
  }
  if (st === 0 && (s.barInPhrase ?? 0) === 0 && I.chords > 0.05) {
    const phrase = (s.phraseBars ?? 8) * barSec;
    breeze(ctx, mix.chords, s.buffers.pink, time, phrase * 0.9, 0.04, pick(seed, s.absBar, 1) * 7);
  }

  // The oud picks the chord.
  if (I.chords > 0.15) {
    const fig = quiet ? QUIET_FIGURE : FIGURES[Math.floor(pick(seed, s.chapterIndex, Math.floor(s.barInSection / 4)) * FIGURES.length)];
    const ch = fig[st];
    if (ch && ch !== '.') {
      const v = chord.voicing.map((n) => placeIn(((n % 12) + 12) % 12, 55)).sort((a, b) => a - b);
      const vel = (ch === 'o' ? 0.42 : ch === 'b' ? 0.62 : 0.55) * (0.55 + I.chords * 0.45) * (0.9 + 0.2 * pick(seed, s.absBar, st, 2));
      const n = ch === 'b' ? placeIn(chord.rootPc, 50) : v[Math.floor(pick(seed, s.absBar, st, 5) * v.length)];
      pluck(ctx, chords, n, time, six * 3, vel * (isGuitar ? 0.85 : 1), ch === 'b' ? -0.15 : 0.2, isGuitar ? 'guitar' : 'oud');
    }
  }

  // The low string: the root on one and three (and a pickup), on the Bass slider.
  if (I.bass >= 0.2 && s.cfg.bass >= 0.02 && (st === 0 || st === 8 || (st === 14 && pick(seed, s.absBar, 11) < 0.35))) {
    const n = st === 14 ? s.nextChord.rootMidi : chord.rootMidi;
    pluck(ctx, mix.bass, n, time, six * (st === 14 ? 2 : 6), (st === 0 ? 0.85 : 0.65) * (0.7 + I.bass * 0.3), -0.1, 'bass');
  }

  // The bendir, with Drums.
  if (s.tier > 0) {
    const lane = BENDIR[Math.min(3, s.tier - 1)];
    const ch = lane[st];
    const dyn = 0.75 + I.drums * 0.25;
    if (ch === 'D') dum(ctx, mix.drums, time, dyn * (st === 0 ? 1 : 0.85));
    else if (ch === 't') tek(ctx, mix.drums, s.buffers.pink, time, dyn * 0.6, st % 8 === 4 ? 0.25 : -0.2, pick(seed, s.absBar, st) * 5);
    else if (ch === '-') tek(ctx, mix.drums, s.buffers.pink, time, dyn * 0.22, 0.3, pick(seed, s.absBar, st, 1) * 5);
  }
}

export const hooks: StationHooks = {
  // the lead goes through the slapback too
  out: (ctx, layer, out) => (layer === 'melody' ? withEcho(ctx, out) : out),
  tone,
  layers: (ctx, cfg) => { guitar.set(ctx, cfg.stationStyle === 'alt'); },
  teardown: (ctx) => keep.retire(ctx, 0.5, 3),
  ownSectionFx: true,
};

/** Checked by the compiler: this module is a StationModule (stations/lazy.ts). */
export const _module: StationModule = { hooks, step };
