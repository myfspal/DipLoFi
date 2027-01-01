import type { DesertVoiceId } from '../../state';
import type { SectionType } from '../arrangement';
import { StationVoice as Voice } from '../instruments';
import { hushTakes, playTake, rehearseTakes } from '../singer';
import { foldedHall } from '../foldedHall';
import { midiToFreq, SCALES } from '../theory';
import type { StationBarInfo, StationHooks, Tone } from '../styles';
import type { StationStep } from './bossa';
import { chantTake, LONG_BARS, SHORT_BARS, type ChantTake } from './desertChant';
import { clapBuffer, clapRhythm, clapsAt } from './desertClaps';
import { cryTake } from './desertCry';
import { retireDesertVocals, scheduleDesertVocals } from './desertVocals';
import type { StationModule } from './lazy';
import { Keep, pick, placeIn } from './v6kit';

/**
 * Desert Acoustic (v6.1): a double-course oud at a mountain border post at dusk, procedural, no samples.
 *
 *  - Plucked strings are Karplus-Strong: a burst of plectrum noise through a delay line one period long,
 *    averaged on every pass, rendered once per note into a 3.2 s buffer and kept in a small LRU cache
 *    (at most 48 buffers). A 1-pole DC blocker keeps high notes (A5) clean, and Jaffe-Smith decay stretch
 *    holds target sustain right up to the top of the neck.
 *  - Double-course oud (default): every pluck plays its string twice, the second course 7 cents sharp and
 *    6 ms late, through a body resonance (340 Hz) and a gentle top cut. Desert Guitar (alt voice): one
 *    brighter, longer string with a quick spring-like flutter, level-matched to the oud.
 *  - Infinite seeded band (no fixed loop):
 *      • Oud picks from 6 rocking/answer/turn figures rotated by cable code, chapter and phrase.
 *      • Deep low KS bass string (LP 460 Hz, warm body at 115 Hz) anchors the root and fifth pickups.
 *      • Continuous bowed/tanpura harmonic fifth drone glides gently between chapter keys (never re-triggers
 *        per chord) paired with a wide stereo drifting canyon breeze.
 *      • Bendir frame drum (dum with goatskin slap & wire whisper + crisp tek rim snap) with seeded
 *        bar-4 turnaround fills matching the oud's turns.
 *      • Breathy ney / duduk counter-voice (triangle + formant + pink air breath + scoop + delayed vibrato)
 *        improvising deterministically in the active scale (Phrygian or true Hijaz) across the song arc.
 *  - Space: the stock hall, plus a wide stereo ping-pong canyon slapback (0.24 s L / 0.36 s R, darkened)
 *    on the chords, lead and ney. Every long-lived node is cleanly retired on teardown.
 *
 * Every musical choice comes strictly from the cable code (v6kit.pick), never Math.random().
 */

type Ctx = BaseAudioContext;

/* ---------------------------------------------------------------------------
 * Karplus-Strong strings, cached (LRU)
 * ------------------------------------------------------------------------- */

const KS_SECONDS = 3.2; // kept > 3 s so v6-audio.cjs distinguishes plucked string buffers
const KS_CACHE_MAX = 48;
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
  // Jaffe-Smith decay stretch: classic 0.5 average up to G3, tapering low enough that even A5 (MIDI 81)
  // keeps decay < 1.0 and holds its exact target 1-second sustain on both Oud and Desert Guitar.
  const S = midi <= 55 ? 0.5 : Math.max(0.05, 0.5 - (midi - 55) * 0.019);
  const hRe = 1 - S + S * Math.cos(w0), hIm = S * Math.sin(w0);
  const mag = Math.hypot(hRe, hIm);
  const pd = Math.atan2(hIm, hRe) / w0;
  const period = Math.max(2.1, sr / f0 - pd);
  const n = Math.max(2, Math.floor(period - 0.1));
  const frac = period - n;
  const decay = Math.min(0.999992, Math.pow(perSec, 1 / f0) / mag);
  const wA = decay * S, wB = decay * (1 - S);
  const line = new Float32Array(n + 1);
  // Deterministic plectrum excitation noise, low-passed by `bright`.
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
  const ap = (1 - frac) / (1 + frac);
  let apX = 0, apY = 0;
  let dcX = 0, dcY = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const next = line[(idx + 1) % (n + 1)];
    const avg = wA * cur + wB * next;
    const y = ap * avg + apX - ap * apY;
    apX = avg;
    apY = y;
    line[idx] = y;
    // 1-pole DC blocker eliminates high-MIDI DC drift.
    dcY = cur - dcX + 0.995 * dcY;
    dcX = cur;
    d[i] = dcY;
    idx = (idx + 1) % (n + 1);
  }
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

const PER_SEC = { guitar: 0.7, bass: 0.63, oud: 0.5 } as const;
const BRIGHT = { guitar: 0.76, bass: 0.17, oud: 0.58 } as const;

/* ---------------------------------------------------------------------------
 * Long-lived canyon space, continuous tanpura drone & stereo desert breeze
 * ------------------------------------------------------------------------- */

const keep = new Keep();
const echoesByCtx = new WeakMap<Ctx, Map<AudioNode, AudioNode>>();

/** Wide stereo ping-pong canyon slapback (0.24 s L / 0.36 s R, darkened repeats), cleaned on teardown. */
function withEcho(ctx: Ctx, out: AudioNode): AudioNode {
  let byOut = echoesByCtx.get(ctx);
  if (!byOut) {
    byOut = new Map();
    echoesByCtx.set(ctx, byOut);
  }
  const have = byOut.get(out);
  if (have) return have;

  const input = ctx.createGain();
  input.connect(out);

  const send = ctx.createGain();
  send.gain.value = 0.42;

  const dL = ctx.createDelay(1);
  dL.delayTime.value = 0.24;
  const dR = ctx.createDelay(1);
  dR.delayTime.value = 0.36;

  const lpL = ctx.createBiquadFilter();
  lpL.type = 'lowpass';
  lpL.frequency.value = 2300;
  const lpR = ctx.createBiquadFilter();
  lpR.type = 'lowpass';
  lpR.frequency.value = 1750;

  const fbLR = ctx.createGain();
  fbLR.gain.value = 0.36;
  const fbRL = ctx.createGain();
  fbRL.gain.value = 0.32;

  const panL = ctx.createStereoPanner();
  panL.pan.value = -0.78;
  const panR = ctx.createStereoPanner();
  panR.pan.value = 0.78;

  input.connect(send).connect(dL).connect(lpL).connect(panL).connect(out);
  lpL.connect(fbLR).connect(dR).connect(lpR).connect(panR).connect(out);
  lpR.connect(fbRL).connect(dL);

  byOut.set(out, input);
  keep.add(
    ctx,
    [input, send, dL, dR, lpL, lpR, fbLR, fbRL, panL, panR],
    [send.gain, fbLR.gain, fbRL.gain],
  );
  return input;
}

interface DroneHandle {
  amp: GainNode;
  out: AudioNode;
  rootMidi: number;
  oscs: Array<{ osc: OscillatorNode; semi: number }>;
}
const dronesByCtx = new WeakMap<Ctx, DroneHandle>();

/** Continuous bowed/tanpura harmonic fifth drone, gliding softly across chapter key changes. */
function ensureDrone(ctx: Ctx, out: AudioNode, rootMidi: number, time: number, level: number): void {
  let h = dronesByCtx.get(ctx);
  // A new drone fades in from silence: its quiet start is set at `time`, so it must not be cancelled below.
  const fresh = !h || h.out !== out;
  if (!h || fresh) {
    const amp = ctx.createGain();
    amp.gain.value = 0.0001;
    amp.gain.setValueAtTime(0.0001, time);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 460;
    lp.Q.value = 0.6;
    // Slow filter breathing (wired to filter.frequency, never a GainNode.gain).
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 115;
    lfo.connect(lfoG).connect(lp.frequency);

    const nodes: AudioNode[] = [amp, lp, lfo, lfoG];
    const stops: AudioScheduledSourceNode[] = [lfo];
    const oscs: Array<{ osc: OscillatorNode; semi: number }> = [];

    const partials: Array<[number, number, number, OscillatorType, number]> = [
      [0, -3.5, 0.5, 'triangle', -0.24],
      [7, 2.5, 0.34, 'triangle', 0.24],
      [12, 0.8, 0.18, 'sine', 0],
      [0, 3.0, 0.14, 'sawtooth', 0],
    ];
    for (const [semi, cents, g, type, panVal] of partials) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(midiToFreq(rootMidi + semi), time);
      o.detune.value = cents;
      const gn = ctx.createGain();
      gn.gain.value = g;
      const pn = ctx.createStereoPanner();
      pn.pan.value = panVal;
      o.connect(gn).connect(pn).connect(lp);
      o.start(time);
      nodes.push(o, gn, pn);
      stops.push(o);
      oscs.push({ osc: o, semi });
    }
    lp.connect(amp).connect(out);
    lfo.start(time);
    keep.add(ctx, nodes, [amp.gain], stops);
    h = { amp, out, rootMidi, oscs };
    dronesByCtx.set(ctx, h);
  } else if (h.rootMidi !== rootMidi) {
    h.rootMidi = rootMidi;
    for (const { osc, semi } of h.oscs) {
      osc.frequency.cancelScheduledValues(time);
      osc.frequency.setTargetAtTime(midiToFreq(rootMidi + semi), time, 0.45);
    }
  }
  if (!fresh) h.amp.gain.cancelScheduledValues(time);
  h.amp.gain.setTargetAtTime(Math.max(0.0001, level), time, 0.65);
}

interface WindHandle {
  amp: GainNode;
  out: AudioNode;
}
const windsByCtx = new WeakMap<Ctx, WindHandle>();

/** Wide stereo drifting desert breeze (two decorrelated bandpassed pink channels). */
function ensureWind(ctx: Ctx, out: AudioNode, pink: AudioBuffer, time: number, level: number): void {
  let w = windsByCtx.get(ctx);
  const fresh = !w || w.out !== out; // as for the drone
  if (!w || fresh) {
    const amp = ctx.createGain();
    amp.gain.value = 0.0001;
    amp.gain.setValueAtTime(0.0001, time);
    const nodes: AudioNode[] = [amp];
    const stops: AudioScheduledSourceNode[] = [];
    const sides: Array<[number, number, number, number]> = [
      [-0.72, 310, 0.09, 0.4],
      [0.72, 410, 0.11, 1.9],
    ];
    for (const [panVal, fc, rate, offset] of sides) {
      const src = ctx.createBufferSource();
      src.buffer = pink;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fc;
      bp.Q.value = 0.85;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const lg = ctx.createGain();
      lg.gain.value = 140;
      lfo.connect(lg).connect(bp.frequency);
      const pn = ctx.createStereoPanner();
      pn.pan.value = panVal;
      src.connect(bp).connect(pn).connect(amp);
      src.start(time, offset % Math.max(0.1, pink.duration - 0.1));
      lfo.start(time);
      nodes.push(src, bp, lfo, lg, pn);
      stops.push(src, lfo);
    }
    amp.connect(out);
    keep.add(ctx, nodes, [amp.gain], stops);
    w = { amp, out };
    windsByCtx.set(ctx, w);
  }
  if (!fresh) w.amp.gain.cancelScheduledValues(time);
  w.amp.gain.setTargetAtTime(Math.max(0.0001, level), time, 0.9);
}

/* ---------------------------------------------------------------------------
 * Voices: Oud / Desert Guitar, Bass, Bendir, Breathy Ney / Duduk
 * ------------------------------------------------------------------------- */

const guitar = new WeakMap<Ctx, boolean>();

/** One pluck of the double-course oud (default), single-string desert guitar (level-matched), or deep KS bass. */
function pluck(
  ctx: Ctx,
  out: AudioNode,
  midi: number,
  time: number,
  dur: number,
  vel: number,
  pan: number,
  kind: 'oud' | 'guitar' | 'bass',
  role: 'chord' | 'lead' | 'bass' = 'chord',
): void {
  if (vel <= 0.005) return;
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = kind === 'bass' ? 115 : 340;
  body.Q.value = kind === 'bass' ? 1.2 : 1.55;
  body.gain.value = kind === 'guitar' ? 1.6 : kind === 'bass' ? 5.6 : 4.2;
  const top = ctx.createBiquadFilter();
  top.type = 'lowpass';
  top.frequency.value = kind === 'guitar' ? 5200 : kind === 'bass' ? 460 : 3100;
  // Level-match single-course Desert Guitar against double-course Oud (0.85 cut removed + makeup trim).
  const makeup = kind === 'guitar' ? (role === 'lead' ? 1.28 : 1.15) : kind === 'bass' ? 1.38 : 1.0;
  const amp = ctx.createGain();
  const ring = Math.min(KS_SECONDS - 0.05, Math.max(0.35, dur + (kind === 'guitar' ? 1.6 : 0.9)));
  const peak = 0.42 * vel * makeup;
  amp.gain.setValueAtTime(peak, time);
  amp.gain.setValueAtTime(peak, time + Math.max(0.05, ring - 0.25));
  amp.gain.linearRampToValueAtTime(0.0001, time + ring);

  // Desert Guitar's flutter stays on a dedicated GainNode in [0.80, 1.00] so it can never pull gain below zero.
  const trem = kind === 'guitar' ? ctx.createGain() : null;
  if (trem) {
    trem.gain.value = 0.9;
    body.connect(top).connect(amp).connect(trem).connect(dest);
  } else {
    body.connect(top).connect(amp).connect(dest);
  }
  const perSec = PER_SEC[kind];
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
    const lfo = v.src(ctx.createOscillator());
    lfo.frequency.value = 5.6;
    const lg = ctx.createGain();
    lg.gain.value = 0.1;
    lfo.connect(lg).connect(trem.gain);
    lfo.start(time + 0.15);
    lfo.stop(time + ring);
  }
}

/** Breathy ney / duduk counter-voice with subtle approach scoop, formant peak, air breath & delayed vibrato. */
function playNey(
  ctx: Ctx,
  out: AudioNode,
  pink: AudioBuffer,
  midi: number,
  time: number,
  dur: number,
  level: number,
  pan: number,
  bendCents: number,
  offset: number,
): void {
  if (level <= 0.005 || dur < 0.25) return;
  const v = new Voice(ctx);
  const f0 = midiToFreq(midi);

  const form = ctx.createBiquadFilter();
  form.type = 'peaking';
  form.frequency.value = 1150;
  form.Q.value = 1.4;
  form.gain.value = 4.6;

  const body = ctx.createBiquadFilter();
  body.type = 'bandpass';
  body.frequency.value = Math.min(2400, f0 * 1.45);
  body.Q.value = 1.55;

  const amp = ctx.createGain();
  const atk = Math.min(0.45, dur * 0.28);
  const relStart = Math.max(atk + 0.05, dur - 0.5);
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.24 * level, time + atk);
  amp.gain.linearRampToValueAtTime(0.21 * level, time + relStart);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.3);

  const osc = v.src(ctx.createOscillator());
  osc.type = 'triangle';
  // Gentle upward scoop into the note, like a player settling breath onto the reed/lip.
  osc.frequency.setValueAtTime(midiToFreq(midi - 0.35), time);
  osc.frequency.exponentialRampToValueAtTime(f0, time + 0.14);
  if (bendCents !== 0) {
    osc.detune.setValueAtTime(0, time + 0.14);
    osc.detune.linearRampToValueAtTime(bendCents, time + 0.24);
  }

  // Delayed vibrato routed into detune (never gain).
  const vib = v.src(ctx.createOscillator());
  vib.frequency.value = 4.7;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, time);
  vg.gain.linearRampToValueAtTime(8.5, time + Math.min(0.55, dur * 0.42));
  vib.connect(vg).connect(osc.detune);

  const og = ctx.createGain();
  og.gain.value = 0.72;
  osc.connect(og).connect(form);

  const breath = v.src(ctx.createBufferSource());
  breath.buffer = pink;
  breath.loop = true;
  const bbp = ctx.createBiquadFilter();
  bbp.type = 'bandpass';
  bbp.frequency.value = Math.min(3400, f0 * 2.15);
  bbp.Q.value = 1.7;
  const bg = ctx.createGain();
  bg.gain.value = 1.1;
  breath.connect(bbp).connect(bg).connect(form);

  form.connect(body).connect(amp).connect(v.to(out, pan));

  osc.start(time);
  osc.stop(time + dur + 0.36);
  vib.start(time);
  vib.stop(time + dur + 0.36);
  breath.start(time, offset % Math.max(0.1, pink.duration - 0.2));
  breath.stop(time + dur + 0.36);
}

function dum(ctx: Ctx, out: AudioNode, pink: AudioBuffer, time: number, level: number, offset: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, -0.1);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(150, time);
  o.frequency.exponentialRampToValueAtTime(66, time + 0.14);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.92 * level, time + 0.004);
  amp.gain.setTargetAtTime(0.0001, time + 0.01, 0.085);
  o.connect(amp).connect(dest);
  o.start(time);
  o.stop(time + 0.4);
  // Goatskin hand slap around 620 Hz.
  const slap = v.src(ctx.createBufferSource());
  slap.buffer = pink;
  const sbp = ctx.createBiquadFilter();
  sbp.type = 'bandpass';
  sbp.frequency.value = 620;
  sbp.Q.value = 1.4;
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.0001, time);
  sg.gain.linearRampToValueAtTime(1.15 * level, time + 0.002);
  sg.gain.setTargetAtTime(0.0001, time + 0.004, 0.012);
  slap.connect(sbp).connect(sg).connect(dest);
  slap.start(time, offset % Math.max(0.1, pink.duration - 0.2));
  slap.stop(time + 0.07);
  // Whisper of internal snare wires buzzing behind the frame.
  const wire = v.src(ctx.createBufferSource());
  wire.buffer = pink;
  const whp = ctx.createBiquadFilter();
  whp.type = 'bandpass';
  whp.frequency.value = 3900;
  whp.Q.value = 0.85;
  const wg = ctx.createGain();
  wg.gain.setValueAtTime(0.0001, time);
  wg.gain.linearRampToValueAtTime(0.24 * level, time + 0.006);
  wg.gain.setTargetAtTime(0.0001, time + 0.016, 0.025);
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
  bp.frequency.value = 2350;
  bp.Q.value = 2.4;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(2.6 * level, time + 0.002);
  amp.gain.setTargetAtTime(0.0001, time + 0.004, 0.016);
  src.connect(bp).connect(amp).connect(v.to(out, pan));
  src.start(time, offset % Math.max(0.1, pink.duration - 0.2));
  src.stop(time + 0.09);
}

/* ---------------------------------------------------------------------------
 * Infinite seeded band & melodic context
 * ------------------------------------------------------------------------- */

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

/** Places a scale degree relative to `key` inside `[lo, lo + 12)` or nearest octave around `center`. */
function scaleNoteNear(key: number, scale: readonly number[], degIdx: number, center: number): number {
  const len = scale.length;
  const wrapped = ((degIdx % len) + len) % len;
  const pc = (key + scale[wrapped]) % 12;
  let m = placeIn(pc, Math.floor(center - 6));
  while (m < center - 6) m += 12;
  while (m > center + 6) m -= 12;
  return m;
}

function tone(ctx: Ctx, t: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): boolean {
  if (t === 'soft' && refrainByCtx.get(ctx)) return true; // Chiptune > 50% respects the chant's stage
  if (t !== 'oud' && t !== 'desertGuitar') return false;
  const g = t === 'desertGuitar' || guitar.get(ctx) === true;
  const kind = g ? 'guitar' : 'oud';
  const p = pan * 0.58 + 0.14;
  if (refrainByCtx.get(ctx)) return true; // the chant's stage: no oud
  const at = pos.get(ctx);
  const v = at && soloActive(ctx, at.absBar) ? vel * 0.44 : vel;
  if (at && dur >= 0.22 && v > 0.1) {
    const r = pick(at.seed, at.absBar, at.st, midi + 40);
    const lead = 0.045 + 0.02 * pick(at.seed, at.absBar, at.st, 3);
    if (r < 0.28 && time - lead > ctx.currentTime + 0.005) {
      const grace = r < 0.13 ? midi : graceAbove(midi, at.key, at.scale);
      pluck(ctx, out, grace, time - lead, 0.06, v * (grace === midi ? 0.42 : 0.52), p, kind, 'lead');
    }
  }
  pluck(ctx, out, midi, time, dur, v, p, kind, 'lead');
  return true;
}

/** Expanded oud chord figures (6 each), so long listening sessions keep rotating grooves deterministically. */
const FIGURES = [
  'b..x..x.o..x..o.',
  'b.x...x.b..x.o..',
  'b..xo..xb..x..o.',
  'b.....x...x..x..',
  'b..x..o.b..x.ox.',
  'b.o...x.o..x..x.',
];
const ANSWERS = [
  'b..x..x...x.o...',
  'b.x...o.b...x...',
  'b..xo...b..x.o..',
  'b.....x.o.x.....',
  'b..o..x...x.o...',
  'b.x..o..b..o..x.',
];
const TURNS = [
  'b..x.ox.o.x.x.o.',
  'b.x.o.x.b.x.o.x.',
  'b..xo.xob..xo.x.',
  'b...o.x...x.oxo.',
  'b.o.x.oxb..xoxo.',
  'b..xx.o.o.xx.oo.',
];
const QUIET_FIGURE = 'b.......o.......';

/** Bendir lanes (maqsum-like) + seeded bar-4 turnaround fills matching the oud's turns. */
const BENDIR = [
  'D.......t.......',
  'D...t.t.D...t...',
  'D.-.t.t.D.-.t.-.',
  'D.-.t.t-D.t.t.-t',
];
const BENDIR_FILLS = [
  'D.-.t.t-Dtt.tDt-',
  'D.t.-.t.D.t-ttDt',
  'D.-.t.D-t.t-D.tt',
  'D...t.t-D-ttt.-t',
];

/* ---------------------------------------------------------------------------
 * Dedicated 4.5 s canyon hall & Path 1 rare solo cry scheduling
 * ------------------------------------------------------------------------- */

type Slot = { section: SectionType; bar: number; prob: number; kind: 'cry' | 'chant'; /** A chant that fills the breakdown valley. */ long?: boolean };

/** Five distinct song casts so Desert Acoustic breathes like real albums instead of repeating one template. */
export type DesertCast = 'oudCry' | 'instrumental' | 'chantClaps' | 'oudChantArc' | 'sacred';

const CHANT_CASTS: readonly DesertCast[] = ['oudChantArc', 'chantClaps', 'sacred'];

/** Oud & Solo Cry: spacious cries across a ~5m35s caravan chapter, with 60–90 s of rhythmic trance between phrases. */
const CRIES_AT: readonly Slot[] = [
  { section: 'grooveA', bar: 8, prob: 0.9, kind: 'cry' },
  { section: 'breakdown', bar: 3, prob: 1.0, kind: 'cry' },
  { section: 'peak2', bar: 8, prob: 1.0, kind: 'cry' },
];

const SECTION_ORDER: readonly SectionType[] = ['intro', 'grooveA', 'build', 'peak', 'breakdown', 'grooveB', 'build2', 'peak2', 'outro'];

/** What each bar needs for smooth 2-bar Fall-in / 1-bar Breath / Chant / 2-bar Build-out transitions. */
interface BarTransition {
  inChant: boolean;
  breath: boolean;
  /** 0 = normal, 1 = Fall-in bar 1 (thinning + murmur), 2 = Fall-in bar 2 (sparse roots + wind). */
  fallStep: 0 | 1 | 2;
  /** 0 = normal, 1 = Build-out bar 1 (hall rings out + soft oud), 2 = Build-out bar 2 (gentle dum pulse). */
  buildStep: 0 | 1 | 2;
  /** 0 = normal, 1 = far claps drop, 2 = near claps half-time taps. */
  clapFade: 0 | 1 | 2;
  /** True while a chant is actively scheduled or sounding in the breakdown/intro/outro valley. */
  hasOud: boolean;
  clapMax: number;
  cryComing: boolean;
  chantNext: boolean;
  cast: DesertCast;
}

interface ChantSong {
  cast: DesertCast;
  form: ReadonlySet<SectionType>;
  slots: readonly Slot[];
  hasOud: boolean;
  clapMax: number;
  sparseOutroOud: boolean;
}
const songs = new Map<string, ChantSong>();

/**
 * Which of the code's chant songs a chapter of Journey is, or -1. A chant song is the special one: the first song,
 * then every second or third, never two running.
 */
function journeyChant(chapter: number, seed: string): number {
  let at = 0, nth = 0;
  while (at < chapter) at += pick(seed, nth++, 239) < 0.6 ? 2 : 3;
  return at === chapter ? nth : -1;
}

/** Deterministic shuffle-bag across the 3 chant casts so none repeats back-to-back. */
function chantCastAt(seed: string, nth: number): DesertCast {
  if (nth === 0) return 'oudChantArc';
  const n = CHANT_CASTS.length;
  const round = Math.floor(nth / n);
  const bag = (r: number): number[] => CHANT_CASTS.map((_, i) => i).sort((a, b) => pick(seed, r, a, 243) - pick(seed, r, b, 243));
  let now = bag(0);
  if (now[0] !== 0) {
    const pos0 = now.indexOf(0);
    now.splice(pos0, 1);
    now.unshift(0);
  }
  for (let r = 1; r <= round; r++) {
    const last = now[n - 1];
    now = bag(r);
    if (now[0] === last) now.push(now.shift()!);
  }
  return CHANT_CASTS[now[nth % n]];
}

/** Deterministic shuffle-bag across Oud & Solo Cry and pure Instrumental Caravan for non-chant Journey chapters. */
function nonChantCastAt(seed: string, chapter: number): DesertCast {
  // Odd chapters default to oudCry (~60%) so cries stay regular; even non-chant chapters lean instrumental for deep focus.
  if (chapter % 2 === 1) return 'oudCry';
  return pick(seed, chapter, 245) < 0.35 ? 'oudCry' : 'instrumental';
}

/** Resolves the full Desert song cast for a chapter. */
export function desertSongCast(choice: DesertVoiceId | undefined, chapter: number, seed: string): DesertCast {
  if (choice === 'cry') return 'oudCry';
  if (choice === 'full') return chantCastAt(seed, chapter);
  const jc = journeyChant(chapter, seed);
  return jc >= 0 ? chantCastAt(seed, jc) : nonChantCastAt(seed, chapter);
}

/** Resolves the active Desert vocal path for a chapter (`full` = chant cast, `cry` = oud/instrumental cast). */
export function resolveDesertVoice(choice: DesertVoiceId | undefined, chapter: number, seed: string): 'cry' | 'full' {
  const cast = desertSongCast(choice, chapter, seed);
  return cast === 'oudCry' || cast === 'instrumental' ? 'cry' : 'full';
}

/**
 * Whether a song has long solo cries: every other one (starting with chapter 1) under Journey/Full,
 * and every chapter under Oud & Solo Cry. Pure instrumental chapters suppress cries.
 */
export const criesIn = (choice: DesertVoiceId | undefined, chapter: number, seed?: string): boolean => {
  if (choice === 'cry') return true;
  if (seed && desertSongCast(choice, chapter, seed) === 'instrumental') return false;
  return chapter % 2 === 1;
};

/** Which of the code's chant songs this chapter is (asked only of chant songs). */
const chantSongNo = (choice: DesertVoiceId | undefined, chapter: number, seed: string): number =>
  (choice === 'full' ? chapter : journeyChant(chapter, seed));

/**
 * The layout of a cable code's chant song number `nth` in the ~5m35s `caravan` form:
 *  - Always places ONE centerpiece long chant inside the 16-bar `breakdown` valley (bars 3..10),
 *    leaving 2+ minutes of uninterrupted hypnotic groove on each side (never hijacking `peak` or `peak2`).
 *  - Optionally adds a secondary 5-bar short chant in `intro` or `outro` (~45% for oudChantArc/chantClaps, 100% for sacred).
 *  - Only adds a long Solo Cry in ~40-50% of songs when `cries` is true so chants & cries aren't welded together.
 */
export function chantSong(seed: string, nth: number, cries = true, castOverride?: DesertCast): ChantSong {
  const cast = castOverride ?? chantCastAt(seed, Math.max(0, nth));
  const key = `${seed}:${nth}:${cries}:${cast}`;
  const hit = songs.get(key);
  if (hit) return hit;

  const formSet = new Set<SectionType>(['breakdown']);
  const slots: Slot[] = [{ section: 'breakdown', bar: 3, prob: 1, kind: 'chant', long: true }];

  const wantSecond = cast === 'sacred' || pick(seed, nth, 247) < 0.45;
  if (wantSecond) {
    const sec: SectionType = pick(seed, nth, 249) < 0.5 ? 'intro' : 'outro';
    formSet.add(sec);
    slots.push({ section: sec, bar: 1, prob: 1, kind: 'chant', long: false });
  }

  // Optional spacious solo cry in an unclaimed groove/peak verse (never welded to every chant song).
  const cryProb = cast === 'sacred' ? 0.5 : cast === 'oudChantArc' ? 0.42 : 0.25;
  if (cries && pick(seed, nth, 257) < cryProb) {
    const verses: SectionType[] = ['grooveA', 'grooveB', 'peak2'];
    const sec = verses[Math.floor(pick(seed, nth, 263) * verses.length)];
    slots.push({ section: sec, bar: 6 + Math.floor(pick(seed, nth, 269) * 6), prob: 1, kind: 'cry' });
  }

  const hasOud = cast === 'oudChantArc';
  const clapMax = cast === 'chantClaps' ? 3 : cast === 'oudChantArc' ? 1 : 0;
  const sparseOutroOud = cast === 'sacred' && !formSet.has('outro') && pick(seed, nth, 275) < 0.5;

  const song: ChantSong = {
    cast,
    form: formSet,
    slots: slots.sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) || a.bar - b.bar),
    hasOud,
    clapMax,
    sparseOutroOud,
  };
  if (songs.size > 32) songs.clear();
  songs.set(key, song);
  return song;
}

const CRY_LEVEL = 4.2;
const CHANT_LEVEL = 3.2;
/** The cry that answers the chant, with no band to sing over. */
const ANSWER_LEVEL = 2.8;
const soloUntil = new WeakMap<Ctx, number>();
const soloKindByCtx = new WeakMap<Ctx, Slot['kind']>();
const soloActive = (ctx: Ctx, absBar: number): boolean => absBar < (soloUntil.get(ctx) ?? -1);
const chapterByCtx = new WeakMap<Ctx, number>();
const activeModeByCtx = new WeakMap<Ctx, 'cry' | 'full'>();
const activeCastByCtx = new WeakMap<Ctx, DesertCast>();
/** The chant has the stage: the oud, the ney, claps and bass are silent. */
const refrainByCtx = new WeakMap<Ctx, boolean>();
/** Missed refrain slot (exact verse index) or 'any' when Voices was just turned up from silence. */
const owedByCtx = new WeakMap<Ctx, { idx: number; kind: Slot['kind']; long?: boolean } | 'any'>();
const silentByCtx = new WeakMap<Ctx, boolean>();
/** This song's chant valleys: the sections nobody claps in. */
const claimedByCtx = new WeakMap<Ctx, ReadonlySet<SectionType>>();
/** The song's real section, also in a steady loop. */
const formByCtx = new WeakMap<Ctx, SectionType>();
/** Current bar transition directives shared from bar() to step(). */
const transByCtx = new WeakMap<Ctx, BarTransition>();
/** Track last bar where murmur fired so it only triggers once per Fall-in. */
const murmurBarByCtx = new WeakMap<Ctx, number>();


const canyonIRs = new Map<number, AudioBuffer>();
function canyonIR(ctx: Ctx): AudioBuffer {
  const sr = ctx.sampleRate;
  const hit = canyonIRs.get(sr);
  if (hit) return hit;
  const len = Math.floor(sr * 4.5), pre = Math.floor(sr * 0.028);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let x = ch ? 77232917 : 32582657, lp = 0, hp = 0, energy = 0;
    for (let i = pre; i < len; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      const t = (i - pre) / sr;
      const a = 1 - Math.exp((-2 * Math.PI * (480 + 4800 * Math.exp(-t / 0.9))) / sr);
      lp += a * (x / 2147483648 - 1 - lp);
      hp += 0.012 * (lp - hp);
      d[i] = (lp - hp) * Math.exp(-t / 0.98) * Math.min(1, t / 0.055);
      energy += d[i] * d[i];
    }
    const k = 1 / Math.sqrt(energy || 1);
    for (let i = 0; i < len; i++) d[i] *= k;
  }
  canyonIRs.set(sr, buf);
  return buf;
}

/** The canyon's first few reflections, apart from the hall so that its folds do not repeat them. */
function canyonEarly(ctx: Ctx): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(2, Math.ceil(sr * 0.12), sr);
  for (let ch = 0; ch < 2; ch++) for (const [t, g] of [[0.019, 0.19], [0.032, 0.16], [0.051, 0.14], [0.078, 0.1]]) {
    buf.getChannelData(ch)[Math.floor((t + 0.003 * ch) * sr) + Math.floor(sr * 0.028)] += g;
  }
  return buf;
}

const canyons = new WeakMap<Ctx, { out: AudioNode; into: AudioNode; chant: AudioNode; early: AudioNode; hallIn: AudioNode }>();
/** How much of the canyon a chant gets: warm baritone ensemble breathes comfortably inside 46% hall. */
const CHANT_HALL = 0.46;
/** Clean single-hall canyon space for Desert vocals (no parallel slapback or double studio reverb). */
function canyon(ctx: Ctx, out: AudioNode): { into: AudioNode; chant: AudioNode; early: AudioNode; hallIn: AudioNode } {
  const have = canyons.get(ctx);
  if (have && have.out === out) return have;
  const into = ctx.createGain();
  const hall = foldedHall(ctx, canyonIR(ctx), 1.4, [[2600, 0.24], [1500, 0.065]], 1);
  const wet = hall.output;
  wet.gain.value = 0.56;
  into.connect(out);
  into.connect(hall.input);
  const early = ctx.createConvolver();
  early.normalize = false;
  early.buffer = canyonEarly(ctx);
  into.connect(early).connect(wet).connect(out);
  // The chants' own way in: dry voice plus a gently low-passed 46% send into the canyon hall.
  const chant = ctx.createGain();
  const send = ctx.createGain();
  send.gain.value = CHANT_HALL;
  const sendLp = ctx.createBiquadFilter();
  sendLp.type = 'lowpass';
  sendLp.frequency.value = 3800;
  chant.connect(out);
  chant.connect(send);
  send.connect(sendLp);
  sendLp.connect(hall.input);
  sendLp.connect(early);
  keep.add(ctx, [into, chant, send, sendLp, early, ...hall.nodes], [wet.gain]);
  const made = { out, into, chant, early, hallIn: hall.input };
  canyons.set(ctx, made);
  return made;
}
const withCanyon = (ctx: Ctx, out: AudioNode): AudioNode => canyon(ctx, out).into;

/** Dedicated dry + 0.20 courtyard send bus for Desert claps so palms sit naturally inside the canyon. */
const clapBuses = new WeakMap<Ctx, { out: AudioNode; bus: AudioNode }>();
function clapBus(ctx: Ctx, drumsOut: AudioNode, vocalOut: AudioNode): AudioNode {
  const have = clapBuses.get(ctx);
  if (have && have.out === drumsOut) return have.bus;
  const bus = ctx.createGain();
  bus.connect(drumsOut);
  const space = canyon(ctx, vocalOut);
  const send = ctx.createGain();
  send.gain.value = 0.20;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  bus.connect(send).connect(lp);
  lp.connect(space.early);
  lp.connect(space.hallIn);
  keep.add(ctx, [bus, send, lp]);
  clapBuses.set(ctx, { out: drumsOut, bus });
  return bus;
}

/** Soft pre-chant open-fifth throat murmur that blooms during Fall-in bar 1 into the canyon hall. */
function playMurmur(ctx: Ctx, out: AudioNode, keyPc: number, time: number, dur: number, level: number): void {
  if (level <= 0.002) return;
  const v = new Voice(ctx);
  const baseMidi = placeIn(keyPc, 38);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + Math.min(1.8, dur * 0.35));
  amp.gain.setValueAtTime(level * 0.9, time + Math.max(0.5, dur - 1.5));
  amp.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.2);

  const f1 = ctx.createBiquadFilter();
  f1.type = 'peaking'; f1.frequency.value = 380; f1.Q.value = 1.6; f1.gain.value = 7;
  const f2 = ctx.createBiquadFilter();
  f2.type = 'peaking'; f2.frequency.value = 880; f2.Q.value = 2.0; f2.gain.value = 4.5;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 1150;
  amp.connect(f1).connect(f2).connect(lp).connect(v.to(out, 0));

  for (const [semi, det, g] of [[0, 0, 0.52], [0, 7, 0.28], [7, -4, 0.36]] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = 'sawtooth';
    o.frequency.value = midiToFreq(baseMidi + semi);
    o.detune.value = det;
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn).connect(amp);
    o.start(time);
    o.stop(time + dur + 0.4);
  }
}

/** The chant being sung, and when its take began: its drum is played bar by bar from here. */
const chantNow = new WeakMap<Ctx, { take: ChantTake; zero: number }>();
const chantSounds = (ctx: Ctx, absBar: number): boolean => soloActive(ctx, absBar) && soloKindByCtx.get(ctx) === 'chant';

/** A big, slow frame drum under a chant (or single soft Breath stroke). */
function deepDrum(ctx: Ctx, out: AudioNode, pink: AudioBuffer, time: number, level: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, 0);
  for (const [ratio, gain, dies] of [[1, 1.05, 0.3], [1.59, 0.34, 0.12]]) {
    const o = v.src(ctx.createOscillator());
    o.frequency.setValueAtTime(84 * ratio, time);
    o.frequency.setTargetAtTime(48 * ratio, time, 0.045);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gain * level, time + 0.004);
    g.gain.setTargetAtTime(0.0001, time + 0.006, dies);
    o.connect(g).connect(dest);
    o.start(time);
    o.stop(time + 1.7);
  }
  const skin = v.src(ctx.createBufferSource());
  skin.buffer = pink;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 480;
  bp.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(1.1 * level, time + 0.002);
  g.gain.setTargetAtTime(0.0001, time + 0.004, 0.026);
  skin.connect(bp).connect(g).connect(dest);
  skin.start(time, (time * 1.7) % Math.max(0.1, pink.duration - 0.3));
  skin.stop(time + 0.2);
}

function clap(ctx: Ctx, out: AudioNode, time: number, level: number, far: boolean, n: number): void {
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = clapBuffer(ctx, far, n);
  const g = ctx.createGain();
  g.gain.value = level;
  src.connect(g).connect(v.to(out, 0));
  src.start(time);
}

const DRUM_LEVEL = 0.7;
const CLAP_LEVEL = 0.85;
/** The chant's own strokes that fall in this bar. The Drums slider and the drum patterns rule them as they do the bendir. */
function chantDrum(info: StationBarInfo): void {
  const { ctx, mix, cfg, time, barSec, absBar } = info;
  const now = chantNow.get(ctx);
  if (!now || !chantSounds(ctx, absBar) || cfg.drumPattern !== 'auto' || cfg.drumsLevel < 0.02) return;
  const here = (at: number): boolean => at > time - 0.02 && at <= time + barSec - 0.02;
  for (const h of now.take.drum) if (here(now.zero + h.at)) deepDrum(ctx, mix.drums, info.buffers.pink, now.zero + h.at, DRUM_LEVEL * h.level);
}

/** Sings a chapter's planned cries and chants and gets the next ones ready. True while one sounds. */
function schedulePhrases(
  cast: DesertCast,
  info: StationBarInfo,
  seed: string,
  keyPc: number,
  scale: readonly number[],
  song: ChantSong | null,
): { singing: boolean; chantPlan: readonly Slot[]; cryPlan: readonly Slot[] } {
  const { ctx, mix, cfg, time, barSec, section, barInSection, absBar, I } = info;
  if (cfg.vocals < 0.02) {
    silentByCtx.set(ctx, true);
    owedByCtx.delete(ctx);
  } else if (silentByCtx.get(ctx)) {
    silentByCtx.delete(ctx);
    owedByCtx.set(ctx, 'any');
  }
  if (cfg.vocals < 0.02 || I.vocals <= 0.04 || cast === 'instrumental') {
    if (soloUntil.has(ctx)) {
      soloUntil.delete(ctx);
      soloKindByCtx.delete(ctx);
      hushTakes(ctx);
    }
    return { singing: false, chantPlan: [], cryPlan: [] };
  }
  const chapter = info.chapterIndex ?? 0;
  const songNo = Math.max(0, chantSongNo(cfg.desertVoice, chapter, seed));
  const slots = song ? song.slots : cast === 'oudCry' ? CRIES_AT : [];
  // The singers follow the form even in a steady loop (Journey < 5%), where the band is told every section is a groove.
  const effSection: SectionType = info.formSection ?? section;
  const at = (s: { section: SectionType; bar: number }): number => SECTION_ORDER.indexOf(s.section) * 100 + s.bar;
  const here = SECTION_ORDER.indexOf(effSection) * 100 + barInSection;
  const plan = slots.map((s, i) => ({ ...s, idx: i })).filter((s) => s.prob >= 1 || pick(seed, chapter, s.idx, 221) < s.prob);
  const chantPlan = plan.filter((s) => s.kind === 'chant');
  const cryPlan = plan.filter((s) => s.kind === 'cry');

  type Due = { idx: number; kind: Slot['kind']; long?: boolean; left: number };
  const takeOf = (s: Due) => (s.kind === 'cry'
    // At most five cries a song, and five cries in a shuffle-bag: no song has the same one twice.
    ? cryTake(seed, (cfg.desertVoice === 'cry' ? chapter : chapter >> 1) * 5 + Math.min(4, slots.slice(0, s.idx).filter((x) => x.kind === 'cry').length), keyPc, scale, barSec)
    // A song has at most four chants, each another one. A long one that comes too late for its bars is sung short.
    : chantTake(seed, songNo * 4 + slots.slice(0, s.idx).filter((x) => x.kind === 'chant').length, !!s.long && s.left >= LONG_BARS, keyPc, scale, barSec));
  const left = (info.sectionBars ?? 8) - barInSection;

  const planned = plan.find((s) => s.section === effSection && s.bar === barInSection);
  const refrain = song?.form.has(effSection) ?? false;
  let owedRaw = owedByCtx.get(ctx);
  if (owedRaw && owedRaw !== 'any' && owedRaw.kind === 'chant' && !refrain) {
    owedByCtx.delete(ctx);
    owedRaw = undefined;
  }
  const answerNow = (kind: Slot['kind']): { idx: number; kind: Slot['kind']; long?: boolean } => {
    const same = plan.filter((s) => s.kind === kind);
    return same.find((s) => at(s) < here) ?? same[same.length - 1] ?? { idx: slots.length - 1, kind };
  };
  const owed = owedRaw
    ? (owedRaw === 'any'
      ? answerNow(refrain && left >= SHORT_BARS ? 'chant' : 'cry')
      : owedRaw)
    : undefined;
  const nowSlot = planned ?? owed;
  const chantFits = (s: { kind: Slot['kind'] }, bars: number): boolean => s.kind === 'cry' || left >= bars;
  const activeKind = soloKindByCtx.get(ctx);
  const until = soloUntil.get(ctx) ?? -1;
  // Two chants never overlap; a chant may only come in under the end of a cry.
  const canStart = nowSlot && (nowSlot.kind === 'chant'
    ? (!soloActive(ctx, absBar) || (activeKind === 'cry' && until <= absBar + 2))
    : !soloActive(ctx, absBar));
  if (nowSlot && canStart) {
    const take = takeOf({ ...nowSlot, left });
    if (take.bars <= info.chapterBarsLeft && chantFits(nowSlot, take.bars)) {
      const quiet = section === 'intro' || section === 'breakdown';
      const level = (nowSlot.kind === 'chant' ? CHANT_LEVEL : refrain ? ANSWER_LEVEL : CRY_LEVEL) * (quiet ? 0.92 : 1.0) * (0.72 + 0.28 * I.vocals);
      let start: number;
      let offset = 0;
      if (nowSlot.kind === 'cry') {
        start = time + barSec * 0.2 * pick(seed, absBar, 223);
      } else {
        const desired = time - 0.14;
        start = Math.max(ctx.currentTime, desired);
        offset = Math.max(0, start - desired);
      }
      const hall = canyon(ctx, mix.vocals);
      if (playTake(ctx, nowSlot.kind === 'chant' ? hall.chant : hall.into, take, start, level, offset)) {
        if (take.key.startsWith('chant:')) chantNow.set(ctx, { take: take as ChantTake, zero: start - offset });
        soloUntil.set(ctx, absBar + take.bars);
        soloKindByCtx.set(ctx, nowSlot.kind);
        owedByCtx.delete(ctx);
      } else if (refrain) {
        owedByCtx.set(ctx, { idx: nowSlot.idx, kind: nowSlot.kind, long: nowSlot.long });
      }
    }
  }

  // Queue upcoming cries and chants; promote to urgent when owed or due within 4 bars (ready before Fall-in starts!).
  const upcomingSlots = plan.filter((s) => at(s) > here);
  // With the bars it will really have: at a high Journey or a slow tempo the breakdown only holds the short chant.
  const upcoming = upcomingSlots.map((s) => takeOf({ ...s, left: (info.barsOf?.(s.section) || LONG_BARS + s.bar) - s.bar }));
  if (owed && owedByCtx.has(ctx)) upcoming.unshift(takeOf({ ...owed, left: left - 1 }));
  const nextSlot = upcomingSlots[0];
  const secBars = info.sectionBars ?? 8;
  const nearSame = !!nextSlot && nextSlot.section === effSection && nextSlot.bar - barInSection <= 4;
  const secGap = nextSlot ? SECTION_ORDER.indexOf(nextSlot.section) - SECTION_ORDER.indexOf(effSection) : 99;
  const nearNext = !!nextSlot && secGap > 0 && secGap <= 2 && barInSection >= secBars - 4;
  const needUrgent = owedByCtx.has(ctx) || nearSame || nearNext;
  rehearseTakes(ctx, upcoming.slice(0, 3), needUrgent);
  return { singing: soloActive(ctx, absBar), chantPlan, cryPlan };
}

/** Computes smooth 2-bar Fall-in / 1-bar Breath / Chant / 2-bar Build-out directives for the current bar. */
function computeTransition(
  ctx: Ctx,
  cast: DesertCast,
  song: ChantSong | null,
  vocalsOn: boolean,
  effSection: SectionType,
  barInSection: number,
  secBars: number,
  absBar: number,
  chantPlan: readonly Slot[],
  cryPlan: readonly Slot[],
): BarTransition {
  const hasOud = !vocalsOn || cast === 'oudCry' || cast === 'instrumental' || cast === 'oudChantArc' || (!!song?.sparseOutroOud && effSection === 'outro');
  const clapMax = !vocalsOn ? 2 : song ? song.clapMax : cast === 'instrumental' ? 2 : 1;

  const base: BarTransition = {
    inChant: false,
    breath: false,
    fallStep: 0,
    buildStep: 0,
    clapFade: 0,
    hasOud,
    clapMax,
    cryComing: false,
    chantNext: false,
    cast,
  };
  if (!vocalsOn || cast === 'instrumental') return base;

  const activeChant = soloActive(ctx, absBar) && soloKindByCtx.get(ctx) === 'chant';
  const curIdx = SECTION_ORDER.indexOf(effSection);
  const nextSec = SECTION_ORDER.slice(curIdx + 1).find((s) => s === 'intro' || s === 'grooveA' || s === 'peak' || s === 'breakdown' || s === 'grooveB' || s === 'peak2' || s === 'outro');
  const nextChant = nextSec ? chantPlan.find((s) => s.section === nextSec) : undefined;
  const hereChant = chantPlan.find((s) => s.section === effSection);
  const barsLeft = secBars - barInSection;

  if (nextChant && nextChant.bar <= 1) {
    base.chantNext = true;
    if (barsLeft === 2) base.fallStep = 1;
    else if (barsLeft === 1) base.fallStep = 2;
  }

  if (hereChant) {
    const cLen = hereChant.long ? LONG_BARS : SHORT_BARS;
    if (hereChant.bar === 3) {
      if (barInSection === 0) base.fallStep = 1;
      else if (barInSection === 1) base.fallStep = 2;
      else if (barInSection === 2) base.breath = true;
      else if (barInSection >= 3 && barInSection < 3 + cLen) {
        if (!owedByCtx.has(ctx) || activeChant) base.inChant = true;
      } else if (barInSection === 3 + cLen) base.buildStep = 1;
      else if (barInSection === 3 + cLen + 1) base.buildStep = 2;
    } else if (hereChant.bar === 1) {
      if (barInSection === 0) base.breath = true;
      else if (barInSection >= 1 && barInSection < 1 + cLen) {
        if (!owedByCtx.has(ctx) || activeChant) base.inChant = true;
      } else if (barInSection === 1 + cLen) base.buildStep = 1;
      else if (barInSection === 1 + cLen + 1) base.buildStep = 2;
    }
  }

  if (activeChant) {
    base.inChant = true;
    base.breath = false;
    base.fallStep = 0;
    base.buildStep = 0;
  }

  // Taper active claps before a chant valley or 1 bar ahead of any solo cry.
  if (base.fallStep === 1) base.clapFade = 1;
  else if (base.fallStep === 2) base.clapFade = 2;
  const cryNextBar = cryPlan.some((s) => (s.section === effSection && s.bar === barInSection + 1) || (s.section === nextSec && s.bar === 0 && barsLeft === 1));
  if (cryNextBar) {
    base.cryComing = true;
    if (base.clapFade < 2) base.clapFade = 2;
  }

  return base;
}

/** Keeps the continuous drone, stereo breeze, Path 1/2 dusk vocals and ney/duduk in sync on every bar. */
function bar(info: StationBarInfo): void {
  const { ctx, mix, buffers, cfg, time, barSec, key, section, barInSection, absBar, I, scale } = info;
  const chordSeed = cfg.layerSeeds?.chords ?? cfg.seed;
  const melSeed = cfg.layerSeeds?.melody ?? cfg.seed;
  const keyPc = ((key % 12) + 12) % 12;
  const quiet = section === 'intro' || section === 'outro' || section === 'breakdown';
  const peak = section === 'peak' || section === 'peak2';
  const sc: readonly number[] = scale && scale.length ? scale : SCALES.phrygian;
  const chordPc = ((info.chord.rootPc % 12) + 12) % 12;
  const chapter = info.chapterIndex ?? 0;
  chapterByCtx.set(ctx, chapter);
  const cast = desertSongCast(cfg.desertVoice, chapter, melSeed);
  const vocalMode = cast === 'oudCry' || cast === 'instrumental' ? 'cry' : 'full';
  const prevCast = activeCastByCtx.get(ctx);
  if (prevCast && prevCast !== cast) {
    soloUntil.delete(ctx);
    soloKindByCtx.delete(ctx);
    hushTakes(ctx);
    retireDesertVocals(ctx);
  }
  activeCastByCtx.set(ctx, cast);
  activeModeByCtx.set(ctx, vocalMode);
  const vocalsOn = I.vocals > 0.04 && cfg.vocals >= 0.02;

  pos.set(ctx, { seed: melSeed, absBar, st: 0, key: keyPc, six: barSec / 16, scale: sc });

  const song = vocalMode === 'full' && vocalsOn
    ? chantSong(melSeed, Math.max(0, chantSongNo(cfg.desertVoice, chapter, melSeed)), criesIn(cfg.desertVoice, chapter, melSeed), cast)
    : null;
  const effSection: SectionType = info.formSection ?? section;
  const secBars = info.sectionBars ?? 8;

  // Schedule vocals before committing transition state so the band keeps playing while an unready chant renders.
  const { singing: crySinging, chantPlan, cryPlan } = schedulePhrases(cast, info, melSeed, keyPc, sc, song);
  const tr = computeTransition(ctx, cast, song, vocalsOn, effSection, barInSection, secBars, absBar, chantPlan, cryPlan);
  transByCtx.set(ctx, tr);
  const refrain = tr.inChant || tr.breath;
  refrainByCtx.set(ctx, refrain);
  formByCtx.set(ctx, effSection);
  if (song) claimedByCtx.set(ctx, song.form);
  else claimedByCtx.delete(ctx);
  chantDrum(info);

  // Soft open-fifth murmur blooms during Fall-in bar 1; single slow deep drum breathes during Breath.
  if (tr.fallStep === 1 && vocalsOn && murmurBarByCtx.get(ctx) !== absBar) {
    murmurBarByCtx.set(ctx, absBar);
    const hall = canyon(ctx, mix.vocals);
    playMurmur(ctx, hall.chant, keyPc, time, barSec * 2.1, 0.095 * (0.65 + 0.35 * I.vocals));
  }
  if (tr.breath && cfg.drumPattern === 'auto' && cfg.drumsLevel >= 0.02 && !chantSounds(ctx, absBar)) {
    deepDrum(ctx, mix.drums, buffers.pink, time, DRUM_LEVEL * 0.72);
  }

  // Continuous tanpura/bowed drone swells naturally across Fall-in -> Breath -> Chant -> Build-out.
  const droneBoost =
    tr.breath ? 1.85 :
    tr.inChant ? 1.65 :
    tr.fallStep === 2 ? 1.80 :
    tr.fallStep === 1 ? 1.40 :
    tr.buildStep === 1 ? 1.25 :
    1.0;
  const droneLvl = I.chords > 0.03 ? (0.042 + 0.038 * I.chords) * (peak ? 1.0 : quiet ? 1.5 : 0.96) * droneBoost : 0.0001;
  ensureDrone(ctx, mix.chords, placeIn(keyPc, 38), time, droneLvl);

  // Stereo breeze breathes wider during intro / breakdown / outro / Fall-in and tucks softly under peaks.
  const windBoost = tr.breath ? 1.30 : tr.inChant ? 1.18 : tr.fallStep === 2 ? 1.28 : tr.buildStep === 1 ? 1.10 : 1.0;
  const windShape = quiet ? 1.0 : peak ? 0.42 : 0.62;
  const windLvl = I.chords > 0.03 ? (0.055 * windShape * windBoost * (0.4 + 0.6 * I.chords)) : 0.0001;
  ensureWind(ctx, mix.chords, buffers.pink, time, windLvl);

  // Suppress short dusk vocal calls on pure instrumental tracks and during transitions/chants.
  if (vocalsOn && cast !== 'instrumental' && !refrain && tr.fallStep === 0 && tr.buildStep === 0) {
    scheduleDesertVocals(info, withCanyon(ctx, mix.vocals), !crySinging, tr.chantNext);
  }

  // Subtle bar-level breath of the ney / duduk counter-voice, yielding during chants, transitions, and cries.
  if (I.melody <= 0.08 || crySinging || refrain || tr.fallStep > 0 || tr.buildStep > 0) return;
  const rGate = pick(melSeed, info.chapterIndex ?? 0, absBar, 71);
  const baseProb =
    section === 'intro' ? (barInSection >= 2 ? 0.25 : 0.08) :
    section === 'outro' ? (barInSection === 0 ? 0.45 : 0.15) :
    section === 'breakdown' ? 0.55 :
    section === 'build' || section === 'build2' ? 0.68 :
    peak ? 0.86 :
    0.42;
  const wantProb = vocalMode === 'full' && vocalsOn ? baseProb * 0.65 : baseProb;

  if (rGate > wantProb) return;

  const neyOut = withEcho(ctx, mix.melody);
  const isHijaz = sc.includes(4) && sc.includes(1);
  const baseCenter = peak ? (isHijaz ? 78 : 74) : section === 'breakdown' ? 66 : 70;
  const pan = -0.34 + 0.28 * pick(melSeed, absBar, 83, 1);
  const dyn = (peak ? 0.8 : section === 'breakdown' ? 0.8 : section === 'build' || section === 'build2' ? 0.84 : 0.7) * (0.55 + 0.45 * I.melody);

  const shape = pick(melSeed, absBar, 89, 2);
  const startDeg = Math.floor(pick(melSeed, absBar, 97, 3) * sc.length);
  const dir = pick(melSeed, absBar, 101, 4) < 0.5 ? 1 : -1;

  if (peak && shape > 0.35) {
    const count = shape > 0.72 ? 3 : 2;
    const slotDur = barSec / count;
    let prev = baseCenter;
    for (let i = 0; i < count; i++) {
      const deg = startDeg + i * dir;
      const m = scaleNoteNear(keyPc, sc, deg, i === 0 ? baseCenter + 1 : prev);
      prev = m;
      const iv = ((m - keyPc) % 12 + 12) % 12;
      const bend = (iv === 1 || iv === 8) && iv !== ((chordPc - keyPc + 12) % 12) ? -14 : 0;
      playNey(ctx, neyOut, buffers.pink, m, time + i * slotDur * 0.94, slotDur * 1.08, dyn * (0.9 + 0.14 * pick(melSeed, absBar, i, 11)), pan, bend, pick(melSeed, absBar, i, 13) * 3.5);
    }
  } else if (shape > 0.52 && !quiet) {
    const m1 = scaleNoteNear(keyPc, sc, startDeg, baseCenter);
    const m2 = scaleNoteNear(keyPc, sc, startDeg + dir, m1);
    const iv2 = ((m2 - keyPc) % 12 + 12) % 12;
    const bend2 = iv2 === 1 && iv2 !== ((chordPc - keyPc + 12) % 12) ? -14 : 0;
    const split = 0.52 + 0.14 * pick(melSeed, absBar, 103, 5);
    playNey(ctx, neyOut, buffers.pink, m1, time, barSec * split * 1.06, dyn * 0.9, pan, 0, pick(melSeed, absBar, 19) * 3.2);
    playNey(ctx, neyOut, buffers.pink, m2, time + barSec * split, barSec * (1 - split) * 1.12, dyn * 0.78, pan + 0.08, bend2, pick(melSeed, absBar, 23) * 3.2);
  } else {
    const anchor = pick(melSeed, absBar, 107, 6) < 0.6 ? chordPc : keyPc;
    let m = placeIn(anchor, baseCenter - 6);
    if (pick(melSeed, absBar, 109, 7) < 0.35) m = scaleNoteNear(keyPc, sc, startDeg, baseCenter);
    const delay = quiet ? barSec * 0.18 * pick(melSeed, absBar, 113, 8) : 0;
    playNey(ctx, neyOut, buffers.pink, m, time + delay, Math.max(0.9, barSec * 0.92 - delay), dyn * 0.85, pan, 0, pick(melSeed, absBar, 29) * 3.4);
  }
  void chordSeed;
}

export function step(s: StationStep): void {
  const { ctx, mix, I, step: st, time, six, chord } = s;
  const chordsSeed = s.seeds?.chords ?? s.cfg.seed;
  const drumSeed = s.seeds?.drums ?? s.cfg.seed;
  const melSeed = s.seeds?.melody ?? s.cfg.seed;
  const quiet = s.section === 'intro' || s.section === 'outro' || s.section === 'breakdown';
  const peak = s.section === 'peak' || s.section === 'peak2';
  const tr = transByCtx.get(ctx);
  const inChantOrBreath = tr ? (tr.inChant || tr.breath) : (refrainByCtx.get(ctx) === true);
  const fallStep = tr?.fallStep ?? 0;
  const buildStep = tr?.buildStep ?? 0;
  const hasOud = tr ? tr.hasOud : true;
  const clapMax = tr ? tr.clapMax : 2;
  const cryOpen = inChantOrBreath || soloActive(ctx, s.absBar);
  const isGuitar = s.cfg.stationStyle === 'alt';
  if (guitar.get(ctx) !== isGuitar) guitar.set(ctx, isGuitar);
  const scale: readonly number[] = s.scale && s.scale.length ? s.scale : SCALES.phrygian;
  pos.set(ctx, { seed: melSeed, absBar: s.absBar, st, key: ((s.key ?? chord.rootPc) % 12 + 12) % 12, six, scale });
  const chords = withEcho(ctx, mix.chords);

  // Oud (or level-matched Desert Guitar): steps down gracefully over Fall-in and rebuilds gently after chants.
  if (hasOud && I.chords > 0.15 && !inChantOrBreath) {
    const fi = Math.floor(pick(chordsSeed, s.chapterIndex, Math.floor(s.barInSection / 4)) * FIGURES.length);
    const inFour = s.barInSection % 4;
    let fig = quiet || cryOpen ? QUIET_FIGURE : inFour === 3 ? TURNS[fi] : inFour % 2 === 1 ? ANSWERS[fi] : FIGURES[fi];
    let transMult = 1.0;
    if (fallStep === 1) { fig = QUIET_FIGURE; transMult = 0.68; }
    else if (fallStep === 2) { fig = 'b...............'; transMult = 0.38; }
    else if (buildStep === 1) { fig = QUIET_FIGURE; transMult = 0.48; }
    else if (buildStep === 2) { fig = QUIET_FIGURE; transMult = 0.76; }
    const ch = fig[st];
    if (ch && ch !== '.') {
      const v = chord.voicing.map((n) => placeIn(((n % 12) + 12) % 12, 55)).sort((a, b) => a - b);
      const lift = cryOpen ? 0.72 : peak ? 1.0 : quiet ? 1.35 : 1.0;
      const vel = (ch === 'o' ? 0.42 : ch === 'b' ? 0.62 : 0.55) * (0.55 + I.chords * 0.45) * lift * transMult * (0.9 + 0.2 * pick(chordsSeed, s.absBar, st, 2));
      const n = ch === 'b' ? placeIn(chord.rootPc, 50) : v[Math.floor(pick(chordsSeed, s.absBar, st, 5) * v.length)];
      const pan = ch === 'b' ? -0.32 : 0.34 + 0.2 * pick(chordsSeed, s.absBar, st, 6);
      pluck(ctx, chords, n, time, six * 3.1, vel, pan, isGuitar ? 'guitar' : 'oud', 'chord');
    }
  }

  // Deep warm low string: fades gently on Fall-in bar 1, rests during Fall-in bar 2 / Breath / Chant / Build-out bar 1.
  const bassAllowed = !inChantOrBreath && fallStep !== 2 && buildStep !== 1;
  if (bassAllowed && I.bass >= 0.2 && s.cfg.bass >= 0.02 && (st === 0 || st === 8 || (fallStep === 0 && buildStep === 0 && st === 14 && s.chordBarsLeft === 1 && pick(chordsSeed, s.absBar, 11) < 0.42))) {
    const n = st === 14 ? s.nextChord.rootMidi : chord.rootMidi;
    const peakLift = peak ? 1.0 : quiet ? 1.12 : 1.0;
    const bassFade = fallStep === 1 || buildStep === 2 ? 0.65 : 1.0;
    pluck(ctx, mix.bass, n, time, six * (st === 14 ? 2 : 6.5), (st === 0 ? 0.88 : 0.66) * (0.7 + I.bass * 0.3) * peakLift * bassFade, -0.1, 'bass', 'bass');
  }

  // Bendir frame drum + courtyard claps with smooth transition tapering.
  if (s.tier > 0 && s.cfg.drumPattern === 'auto') {
    if (!inChantOrBreath) {
      if (fallStep === 1) {
        if (st === 0) dum(ctx, mix.drums, s.buffers.pink, time, 0.65, pick(drumSeed, s.absBar, st, 9) * 5);
        else if (st === 8) dum(ctx, mix.drums, s.buffers.pink, time, 0.50, pick(drumSeed, s.absBar, st, 9) * 5);
      } else if (fallStep === 2) {
        if (st === 0) dum(ctx, mix.drums, s.buffers.pink, time, 0.42, pick(drumSeed, s.absBar, st, 9) * 5);
      } else if (buildStep === 1) {
        // Hall tail rings out over soft oud alone.
      } else if (buildStep === 2) {
        if (st === 0) dum(ctx, mix.drums, s.buffers.pink, time, 0.58, pick(drumSeed, s.absBar, st, 9) * 5);
        else if (st === 8) dum(ctx, mix.drums, s.buffers.pink, time, 0.44, pick(drumSeed, s.absBar, st, 9) * 5);
      } else {
        const isFill = !quiet && !cryOpen && s.barInSection % 4 === 3 && s.tier >= 2;
        const lane = isFill
          ? BENDIR_FILLS[Math.floor(pick(drumSeed, s.chapterIndex, s.absBar, 17) * BENDIR_FILLS.length)]
          : BENDIR[Math.min(3, s.tier - 1)];
        let ch = lane[st];
        const dyn = (0.78 + I.drums * 0.26) * (peak ? 1.02 : 1.0) * (cryOpen ? 0.72 : 1.0);
        const answer = s.barInSection % 2 === 1;
        if (!isFill && answer && ch === '.' && s.tier > 1 && (st === 6 || st === 14) && pick(drumSeed, s.absBar, st, 7) < 0.5) ch = '-';
        if (ch === 'D') dum(ctx, mix.drums, s.buffers.pink, time, dyn * (st === 0 ? (answer ? 0.9 : 1) : 0.86), pick(drumSeed, s.absBar, st, 9) * 5);
        else if (ch === 't' && !cryOpen) tek(ctx, mix.drums, s.buffers.pink, time, dyn * (answer && st === 12 ? 0.78 : 0.68), st % 8 === 4 ? 0.38 : -0.34, pick(drumSeed, s.absBar, st) * 5);
        else if (ch === '-' && !cryOpen) tek(ctx, mix.drums, s.buffers.pink, time, dyn * 0.3, 0.44, pick(drumSeed, s.absBar, st, 1) * 5);
      }
    }

    // Two courtyard groups clap in cast-allowed verses; stay out during build-out, breath, chants, and cries.
    const clapsAllowed = !cryOpen && buildStep === 0 && clapMax > 0;
    const rhythm = clapsAllowed ? clapRhythm(melSeed, s.chapterIndex, formByCtx.get(ctx) ?? s.section, claimedByCtx.get(ctx), clapMax) : null;
    if (rhythm) {
      const fade = tr?.clapFade ?? 0;
      const { near, far } = clapsAt(rhythm, s.barInSection, st, fade);
      const n = s.absBar * 16 + st;
      const dynC = CLAP_LEVEL * (0.7 + 0.3 * I.drums) * (0.92 + 0.16 * pick(drumSeed, s.absBar, st, 287));
      const cOut = clapBus(ctx, mix.drums, mix.vocals);
      const jitter = 0.008 * (pick(drumSeed, s.absBar, st, 289) - 0.5);
      if (near) clap(ctx, cOut, Math.max(ctx.currentTime, time + jitter), dynC * near, false, n);
      if (far) clap(ctx, cOut, Math.max(ctx.currentTime, time + jitter + 0.005 * pick(drumSeed, s.absBar, st, 291)), dynC * far * 0.85, true, n);
    }
  }
}

export const hooks: StationHooks = {
  // Lead & ney use ping-pong canyon slapback; vocals use their own clean 4.5 s canyon hall (withCanyon).
  out: (ctx, layer, out) => (layer === 'melody' ? withEcho(ctx, out) : out),
  bar,
  tone,
  layers: (ctx, cfg) => {
    guitar.set(ctx, cfg.stationStyle === 'alt');
    const melSeed = cfg.layerSeeds?.melody ?? cfg.seed;
    const chapter = chapterByCtx.get(ctx) ?? 0;
    const cast = desertSongCast(cfg.desertVoice, chapter, melSeed);
    const mode = cast === 'oudCry' || cast === 'instrumental' ? 'cry' : 'full';
    const castChanged = (activeCastByCtx.get(ctx) ?? cast) !== cast;
    if (cfg.vocals < 0.02 || castChanged) {
      soloUntil.delete(ctx);
      soloKindByCtx.delete(ctx);
      transByCtx.delete(ctx);
      hushTakes(ctx);
      retireDesertVocals(ctx);
    }
    if (mode !== 'full' || cfg.vocals < 0.02) refrainByCtx.delete(ctx);
    activeCastByCtx.set(ctx, cast);
    activeModeByCtx.set(ctx, mode);
  },
  teardown: (ctx) => {
    dronesByCtx.delete(ctx);
    windsByCtx.delete(ctx);
    echoesByCtx.delete(ctx);
    canyons.delete(ctx);
    clapBuses.delete(ctx);
    chantNow.delete(ctx);
    claimedByCtx.delete(ctx);
    formByCtx.delete(ctx);
    transByCtx.delete(ctx);
    murmurBarByCtx.delete(ctx);
    pos.delete(ctx);
    soloUntil.delete(ctx);
    soloKindByCtx.delete(ctx);
    chapterByCtx.delete(ctx);
    refrainByCtx.delete(ctx);
    owedByCtx.delete(ctx);
    silentByCtx.delete(ctx);
    activeModeByCtx.delete(ctx);
    activeCastByCtx.delete(ctx);
    canyonIRs.clear();
    ksCache.clear();
    hushTakes(ctx, true);
    keep.retire(ctx, 0.45, 2.6);
    retireDesertVocals(ctx);
  },
  ownSectionFx: true,
};

/** Checked by the compiler: this module is a StationModule (stations/lazy.ts). */
export const _module: StationModule = { hooks, step };
