import { StationVoice as Voice } from '../instruments';
import { midiToFreq, SCALES } from '../theory';
import type { StationHooks, Tone } from '../styles';
import type { StationStep } from './bossa';
import type { StationModule } from './lazy';
import { Keep, pick, placeIn } from './v6kit';

/**
 * Desert Acoustic (v6): an oud at a mountain border post at dusk, procedural, no samples.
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

function ksBuffer(ctx: Ctx, midi: number, perSec: number, bright: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const key = `${sr}:${midi}:${perSec}:${bright}`;
  const hit = ksCache.get(key);
  if (hit) {
    ksCache.delete(key);
    ksCache.set(key, hit); // most recently used last
    return hit;
  }
  const len = Math.floor(sr * KS_SECONDS);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const f0 = midiToFreq(midi);
  const w0 = (2 * Math.PI * f0) / sr;
  // The loss filter: a two-point average weighted (1 - S, S). S = 0.5 (the classic average) up to G3; above it
  // S shrinks (Jaffe and Smith's decay stretch), so the top notes' partials are damped mildly instead of
  // choking the fundamental. Its delay at the note is about S samples (exactly pd below, 0.5 when S = 0.5).
  const S = midi <= 55 ? 0.5 : Math.max(0.12, 0.5 - (midi - 55) * 0.018);
  const hRe = 1 - S + S * Math.cos(w0), hIm = S * Math.sin(w0);
  const mag = Math.hypot(hRe, hIm);
  const pd = Math.atan2(hIm, hRe) / w0;
  // The loop is n + 1 samples of line, less the filter's delay (it reads one sample ahead), plus `frac` from
  // the all-pass: n + 1 - (1 - pd) + frac. So the line is set for the period less the filter's delay
  // (the runbook's half sample, for the classic average).
  const period = Math.max(2.1, sr / f0 - pd);
  // the all-pass's fraction kept in [0.1, 1.1): near 0 its coefficient nears 1 and it rings
  const n = Math.max(2, Math.floor(period - 0.1));
  const frac = period - n;
  // The loss per pass, so every note's fundamental loses the same per second (perSec) whatever its pitch:
  // a pass happens f0 times a second, and the filter already takes mag of it. Kept below 1 (no growth at DC).
  const decay = Math.min(0.99995, Math.pow(perSec, 1 / f0) / mag);
  const wA = decay * S, wB = decay * (1 - S);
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
  // fractional delay by a one-pole all-pass, so higher notes stay in tune
  const ap = (1 - frac) / (1 + frac);
  let apX = 0, apY = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const next = line[(idx + 1) % (n + 1)];
    const avg = wA * cur + wB * next;
    const y = ap * avg + apX - ap * apY;
    apX = avg;
    apY = y;
    line[idx] = y;
    d[i] = cur;
    idx = (idx + 1) % (n + 1);
  }
  // a short fade at the end so a buffer that outlives its note never clicks
  const fade = Math.floor(sr * 0.05);
  for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
  ksCache.set(key, buf);
  ksMade++;
  while (ksCache.size > KS_CACHE_MAX) ksCache.delete(ksCache.keys().next().value as string);
  return buf;
}

/** Tests (v6-audio.cjs): one string as a pluck would get it (kind as pluck's), to check its pitch and decay. */
export function desertStringForTests(ctx: Ctx, midi: number, kind: 'oud' | 'guitar' | 'bass'): AudioBuffer {
  return ksBuffer(ctx, midi, PER_SEC[kind], BRIGHT[kind]);
}

/**
 * How much a string keeps after one second (the loss per pass follows the pitch: see ksBuffer), matched to
 * the old per-pass losses around A3, so high notes now ring as long as low ones instead of choking.
 */
const PER_SEC = { guitar: 0.7, bass: 0.61, oud: 0.5 } as const;
/** How bright the plectrum's noise burst is. */
const BRIGHT = { guitar: 0.78, bass: 0.32, oud: 0.58 } as const;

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
  // Desert Guitar's flutter is its own gain after the envelope (0.80..1.00), so it can never pull the note's gain below zero.
  const trem = kind === 'guitar' ? ctx.createGain() : null;
  if (trem) {
    trem.gain.value = 0.9;
    body.connect(top).connect(amp).connect(trem).connect(dest);
  } else body.connect(top).connect(amp).connect(dest);
  const perSec = PER_SEC[kind];
  // a little softer pluck up high, so the upper partials of the lead's top notes do not glare
  const base = BRIGHT[kind];
  const bright = Math.round(base * (1 - 0.012 * Math.max(0, Math.min(14, midi - 67))) * 100) / 100;
  const courses: Array<[number, number, number]> = kind === 'oud' ? [[0, 0, 1], [7, 0.006, 0.55]] : [[0, 0, 1]];
  for (const [cents, late, g] of courses) {
    const src = v.src(ctx.createBufferSource());
    src.buffer = ksBuffer(ctx, midi, perSec, bright);
    src.detune.value = cents;
    const gn = ctx.createGain();
    gn.gain.value = g;
    src.connect(gn).connect(body);
    src.start(time + late);
    src.stop(time + late + ring + 0.02);
  }
  if (trem) {
    // a quick, shallow flutter on the held note, as a spring tank wobbles a clean guitar: 0.90 +- 0.10
    const lfo = v.src(ctx.createOscillator());
    lfo.frequency.value = 5.6;
    const lg = ctx.createGain();
    lg.gain.value = 0.1;
    lfo.connect(lg).connect(trem.gain);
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

function dum(ctx: Ctx, out: AudioNode, pink: AudioBuffer, time: number, level: number, offset: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, -0.05);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(145, time);
  o.frequency.exponentialRampToValueAtTime(66, time + 0.14);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.9 * level, time + 0.004);
  amp.gain.setTargetAtTime(0.0001, time + 0.01, 0.34 / 4);
  o.connect(amp).connect(dest);
  o.start(time);
  o.stop(time + 0.4);
  // the hand on the goatskin: a short band of noise around 600 Hz on the attack (about 25 ms)
  const slap = v.src(ctx.createBufferSource());
  slap.buffer = pink;
  const sbp = ctx.createBiquadFilter();
  sbp.type = 'bandpass';
  sbp.frequency.value = 600;
  sbp.Q.value = 1.4;
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.0001, time);
  sg.gain.linearRampToValueAtTime(0.75 * level, time + 0.002);
  sg.gain.setTargetAtTime(0.0001, time + 0.004, 0.025 / 4);
  slap.connect(sbp).connect(sg).connect(dest);
  slap.start(time, offset % Math.max(0.1, pink.duration - 0.2));
  slap.stop(time + 0.06);
  // and a whisper of the snare wires strung inside the frame, buzzing a moment after the hit
  const wire = v.src(ctx.createBufferSource());
  wire.buffer = pink;
  const whp = ctx.createBiquadFilter();
  whp.type = 'bandpass';
  whp.frequency.value = 3800;
  whp.Q.value = 0.8;
  const wg = ctx.createGain();
  wg.gain.setValueAtTime(0.0001, time);
  wg.gain.linearRampToValueAtTime(0.12 * level, time + 0.008);
  wg.gain.setTargetAtTime(0.0001, time + 0.02, 0.09 / 4);
  wire.connect(whp).connect(wg).connect(dest);
  wire.start(time, (offset * 1.7 + 0.3) % Math.max(0.1, pink.duration - 0.2));
  wire.stop(time + 0.16);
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

/** Where the band is (per audio context): the lead's ornaments are placed from it, so they follow the cable code. */
interface Pos { seed: string; absBar: number; st: number; key: number; six: number; scale: readonly number[] }
const pos = new WeakMap<Ctx, Pos>();

function graceAbove(midi: number, key: number, pcs: readonly number[]): number {
  const deg = (((midi - key) % 12) + 12) % 12;
  const idx = pcs.indexOf(deg);
  if (idx >= 0) {
    const next = pcs[(idx + 1) % pcs.length];
    const step = (next - deg + 12) % 12;
    return midi + (step || 2);
  }
  return midi + (deg === 0 || deg === 7 ? 1 : 2);
}

function tone(ctx: Ctx, t: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): boolean {
  if (t !== 'oud' && t !== 'desertGuitar') return false;
  const g = t === 'desertGuitar' || guitar.get(ctx) === true;
  const kind = g ? 'guitar' : 'oud';
  const p = pan * 0.5 + 0.08;
  const at = pos.get(ctx);
  // Now and then on a held note, an ornament just ahead of it (45-65 ms): a risha (the plectrum's quick
  // double stroke on the same course) or a grace note from the scale step above.
  if (at && dur >= 0.22 && vel > 0.1) {
    const r = pick(at.seed, at.absBar, at.st, midi + 40);
    const lead = 0.045 + 0.02 * pick(at.seed, at.absBar, at.st, 3);
    if (r < 0.24 && time - lead > ctx.currentTime + 0.005) {
      const grace = r < 0.11 ? midi : graceAbove(midi, at.key, at.scale);
      pluck(ctx, out, grace, time - lead, 0.06, vel * (g ? 0.85 : 1) * (grace === midi ? 0.4 : 0.5), p, kind);
    }
  }
  pluck(ctx, out, midi, time, dur, vel * (g ? 0.85 : 1), p, kind);
  return true;
}

/* ---------------------------------------------------------------------------
 * The band, one sixteenth at a time
 * ------------------------------------------------------------------------- */

/** The oud's chord figures (16ths): x = a chord tone, o = a softer one, b = the low course on the root. */
const FIGURES = ['b..x..x.o..x..o.', 'b.x...x.b..x.o..', 'b..xo..xb..x..o.', 'b.....x...x..x..'];
/** The answer to each figure in the second bar of every pair, and the turn into the next four bars. */
const ANSWERS = ['b..x..x...x.o...', 'b.x...o.b...x...', 'b..xo...b..x.o..', 'b.....x.o.x.....'];
const TURNS = ['b..x.ox.o.x.x.o.', 'b.x.o.x.b.x.o.x.', 'b..xo.xob..xo.x.', 'b...o.x...x.oxo.'];
const QUIET_FIGURE = 'b.......o.......';
/** The bendir: maqsum-like, D = dum, t = tek, - = a ghost tek. */
const BENDIR = ['D.......t.......', 'D...t.t.D...t...', 'D.-.t.t.D.-.t.-.', 'D.-.t.t-D.t.t.-t'];

export function step(s: StationStep): void {
  const { ctx, mix, I, step: st, time, six, chord } = s;
  const seed = s.seeds?.chords ?? s.cfg.seed;
  const barSec = six * 16;
  const quiet = s.section === 'intro' || s.section === 'outro' || s.section === 'breakdown';
  const isGuitar = s.cfg.stationStyle === 'alt';
  // the lead's voice follows the style the band is playing in, even if the listener's choice reached us late
  if (guitar.get(ctx) !== isGuitar) guitar.set(ctx, isGuitar);
  const scale: readonly number[] = s.scale && s.scale.length ? s.scale : SCALES.phrygian;
  pos.set(ctx, { seed, absBar: s.absBar, st, key: ((s.key ?? chord.rootPc) % 12 + 12) % 12, six, scale });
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
    const fi = Math.floor(pick(seed, s.chapterIndex, Math.floor(s.barInSection / 4)) * FIGURES.length);
    const inFour = s.barInSection % 4;
    const fig = quiet ? QUIET_FIGURE : inFour === 3 ? TURNS[fi] : inFour % 2 === 1 ? ANSWERS[fi] : FIGURES[fi];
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
    let ch = lane[st];
    const dyn = 0.75 + I.drums * 0.25;
    // bars in pairs: the first leans on its opening dum, the second answers with a lighter dum and the odd extra ghost
    const answer = s.barInSection % 2 === 1;
    if (answer && ch === '.' && s.tier > 1 && (st === 6 || st === 14) && pick(seed, s.absBar, st, 7) < 0.5) ch = '-';
    if (ch === 'D') dum(ctx, mix.drums, s.buffers.pink, time, dyn * (st === 0 ? (answer ? 0.88 : 1) : 0.85), pick(seed, s.absBar, st, 9) * 5);
    else if (ch === 't') tek(ctx, mix.drums, s.buffers.pink, time, dyn * (answer && st === 12 ? 0.7 : 0.6), st % 8 === 4 ? 0.25 : -0.2, pick(seed, s.absBar, st) * 5);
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
