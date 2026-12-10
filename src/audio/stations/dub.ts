import type { NoiseBuffers } from '../instruments';
import { midiToFreq } from '../theory';

/**
 * Dub Techno ("The Back Channel"): the chord stab and its echo chamber.
 *
 * The genre lives in what happens *after* the stab: a short, filtered minor chord thrown into a
 * tape-style feedback delay whose loop is band-limited, so every repeat comes back darker and
 * thinner until it dissolves into the reverb. The cutoff is "ridden" slowly by hand over dozens
 * of bars, so the loop never changes and yet never sounds the same twice.
 *
 *   stab (detuned saws, resonant low-pass, noise chuff) ─┬→ chords layer (dry, ducked by the kick)
 *                                                       ├→ reverb (wet)
 *                                                       └→ echo chamber: hp → lp → tape shaper → L ⇄ R delays
 *                                                                        ↖──────── feedback ──────────┘
 */

type Ctx = BaseAudioContext;

interface Chamber {
  send: GainNode;
  lp: BiquadFilterNode;
  hp: BiquadFilterNode;
  fb: GainNode;
  dl: DelayNode;
  dr: DelayNode;
  delay: number;
}

const FEEDBACK = 0.62;
const chambers = new WeakMap<AudioNode, Chamber>();

function kRate(f: BiquadFilterNode): BiquadFilterNode {
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate only */
  }
  return f;
}

function tapeCurve(): Float32Array<ArrayBuffer> {
  const n = 1024;
  const c = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    c[i] = Math.tanh(x * 1.6) / 1.6; // unity gain for small signals, soft ceiling on loud throws
  }
  return c;
}

/** One chamber per music epoch (keyed on the epoch's chord input), so a station change lets its echoes die with it. */
function chamberFor(ctx: Ctx, out: AudioNode, wet: AudioNode, delay: number): Chamber {
  let c = chambers.get(out);
  if (!c) {
    const send = ctx.createGain();
    const hp = kRate(ctx.createBiquadFilter());
    hp.type = 'highpass';
    hp.frequency.value = 240;
    hp.Q.value = 0.6;
    const lp = kRate(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    lp.Q.value = 0.9;
    const tape = ctx.createWaveShaper();
    tape.curve = tapeCurve();
    const dl = ctx.createDelay(2);
    const dr = ctx.createDelay(2);
    dl.delayTime.value = delay;
    dr.delayTime.value = delay;
    const fb = ctx.createGain();
    fb.gain.value = FEEDBACK;
    const pl = ctx.createStereoPanner();
    pl.pan.value = -0.75;
    const pr = ctx.createStereoPanner();
    pr.pan.value = 0.75;
    const ret = ctx.createGain();
    ret.gain.value = 0.8;
    const toVerb = ctx.createGain();
    toVerb.gain.value = 0.45;
    send.connect(hp);
    hp.connect(lp);
    lp.connect(tape);
    tape.connect(dl);
    dl.connect(dr);
    dr.connect(fb);
    fb.connect(hp);
    dl.connect(pl);
    dr.connect(pr);
    pl.connect(ret);
    pr.connect(ret);
    ret.connect(out);
    ret.connect(toVerb);
    toVerb.connect(wet);
    c = { send, lp, hp, fb, dl, dr, delay };
    chambers.set(out, c);
  }
  if (Math.abs(c.delay - delay) > 1e-4) {
    c.dl.delayTime.setTargetAtTime(delay, ctx.currentTime, 0.1);
    c.dr.delayTime.setTargetAtTime(delay, ctx.currentTime, 0.1);
    c.delay = delay;
  }
  return c;
}

/** Hollow dub voicings around C3–A4: stacked fourths/fifths with the colour tone on top. */
function dubVoicing(rootPc: number, pcs: number[]): number[] {
  const has = (iv: number): boolean => pcs.includes((rootPc + iv) % 12);
  const root = 48 + rootPc > 56 ? 36 + rootPc : 48 + rootPc;
  const minor = has(3) && !has(4);
  let iv: number[];
  if (minor && has(5) && has(10)) iv = [0, 5, 10, 15];          // m11: stacked fourths
  else if (minor && has(2) && has(10)) iv = [0, 7, 10, 14];     // m9: root, fifth, seventh, ninth
  else if (minor) iv = [0, 7, 10, 15];                          // m7 / m: open minor seventh
  else if (has(11)) iv = [0, 7, 11, 14];                        // maj7/maj9
  else iv = [0, 7, 10, 16];                                     // dominant colour
  return iv.map((i) => root + i);
}

/** Rhythm bank: one bar each, chosen per 16-bar block so the loop holds still for a long time. */
const RHYTHMS = [
  '..X.......x.....',
  '..X.....o.x.....',
  '...X......x...o.',
  '..X...o.......x.',
  '..X..x....X.....',
  '..X.......X..o..',
];
const VEL: Record<string, number> = { X: 1, x: 0.8, o: 0.55 };

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** The slow hand on the cutoff knob: two incommensurate sweeps (~24 and ~58 bars), 0..1. */
export function dubHand(absBar: number, step: number): number {
  const t = absBar + step / 16;
  const a = 0.5 + 0.5 * Math.sin((t / 24) * Math.PI * 2 - 1.2);
  const b = 0.5 + 0.5 * Math.sin((t / 58) * Math.PI * 2 + 0.7);
  return 0.62 * a + 0.38 * b;
}

export interface DubStepInfo {
  rootPc: number;
  pcs: number[];
  step: number;
  absBar: number;
  seed: number;
  gain: number;
  energy: number;
  six: number;
}

/** Called every 16th by the chord layer. Plays a stab when the bar's rhythm asks for one. */
export function dubEchoStep(
  ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, s: DubStepInfo
): void {
  const block = Math.floor(s.absBar / 16);
  const a = Math.floor(hash(block * 3 + s.seed) * RHYTHMS.length);
  const b = hash(block * 5 + s.seed + 1) < 0.5 ? a : Math.floor(hash(block * 7 + s.seed) * RHYTHMS.length);
  const bar = RHYTHMS[s.absBar % 2 === 0 ? a : b];
  if (s.step === 0) playHiss(ctx, out, buffers, time, s.six * 16, s.gain);
  const ch = bar[s.step];
  if (ch === '.') return;
  const hand = dubHand(s.absBar, s.step);
  const cutoff = 300 * Math.pow(8, Math.min(1, hand * (0.75 + s.energy * 0.35)));
  // A dub "throw": the last stab of every eighth bar goes into the echo much harder and the loop holds on.
  const lastHit = bar.slice(s.step + 1).replace(/\./g, '') === '';
  const thrw = s.absBar % 8 === 7 && lastHit;
  const c = chamberFor(ctx, out, wet, s.six * 3);
  c.lp.frequency.setTargetAtTime(cutoff * 1.25, time, 0.3);
  c.hp.frequency.setTargetAtTime(200 + (1 - hand) * 260, time, 0.5);
  if (thrw) {
    c.fb.gain.setTargetAtTime(0.8, time, 0.05);
    c.fb.gain.setTargetAtTime(FEEDBACK, time + s.six * 12, 0.4);
  }
  const vel = VEL[ch] * s.gain;
  playDubStab(ctx, out, wet, c.send, buffers, dubVoicing(s.rootPc, s.pcs), time, vel, cutoff, s.six * (1.6 + hand * 1.4), thrw ? 1.9 : 1);
}

function playDubStab(
  ctx: Ctx, out: AudioNode, wet: AudioNode, send: AudioNode, buffers: NoiseBuffers, notes: number[],
  time: number, vel: number, cutoff: number, length: number, sendAmt: number
): void {
  const nodes: AudioNode[] = [];
  const lp = kRate(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.Q.value = 5;
  lp.frequency.setValueAtTime(cutoff * 2.2, time);
  lp.frequency.exponentialRampToValueAtTime(cutoff, time + 0.09);
  const hp = kRate(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 140;
  const amp = ctx.createGain();
  const peak = 0.34 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.004);
  amp.gain.setTargetAtTime(peak * 0.35, time + 0.01, length * 0.25);
  amp.gain.setTargetAtTime(0.0001, time + length, 0.04);
  const end = time + length + 0.25;
  const dry = ctx.createGain();
  dry.gain.value = 1;
  const toEcho = ctx.createGain();
  toEcho.gain.value = 0.85 * sendAmt;
  const toVerb = ctx.createGain();
  toVerb.gain.value = 0.35;
  lp.connect(hp);
  hp.connect(amp);
  amp.connect(dry);
  amp.connect(toEcho);
  amp.connect(toVerb);
  dry.connect(out);
  toEcho.connect(send);
  toVerb.connect(wet);
  nodes.push(lp, hp, amp, dry, toEcho, toVerb);
  // Two slightly detuned saws per note, split left/right: the chord is wide before the echoes even start.
  const sides = [ctx.createStereoPanner(), ctx.createStereoPanner()];
  sides[0].pan.value = -0.45;
  sides[1].pan.value = 0.45;
  sides.forEach((p) => { p.connect(lp); nodes.push(p); });
  let live = 0;
  const done = (): void => {
    if (--live > 0) return;
    for (const n of nodes) n.disconnect();
  };
  const norm = 1 / Math.sqrt(notes.length * 2);
  notes.forEach((midi, i) => {
    for (let k = 0; k < 2; k++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midiToFreq(midi);
      o.detune.value = (k === 0 ? -7 : 7) + (Math.random() - 0.5) * 4;
      const g = ctx.createGain();
      g.gain.value = norm * (i === 0 ? 0.8 : 1);
      o.connect(g);
      g.connect(sides[k]);
      nodes.push(g);
      o.onended = done;
      live++;
      o.start(time);
      o.stop(end);
    }
  });
  // The "chuff": a breath of band-passed noise on the attack, like an old poly synth's noise source.
  const n = ctx.createBufferSource();
  n.buffer = buffers.white;
  const bp = kRate(ctx.createBiquadFilter());
  bp.type = 'bandpass';
  bp.frequency.value = Math.min(4000, cutoff * 2.5);
  bp.Q.value = 0.8;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.09 * vel, time);
  ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  n.connect(bp);
  bp.connect(ng);
  ng.connect(amp);
  nodes.push(bp, ng);
  n.onended = done;
  live++;
  n.start(time, Math.random() * 1.5);
  n.stop(time + 0.06);
}

/** Tape hiss bed, one bar at a time with overlapping fades. It rides the chord layer, so it breathes with the kick. */
function playHiss(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, barSec: number, gain: number): void {
  const src = ctx.createBufferSource();
  src.buffer = buffers.pink;
  const hp = kRate(ctx.createBiquadFilter());
  hp.type = 'highpass';
  hp.frequency.value = 2600;
  const lp = kRate(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.frequency.value = 9000;
  const g = ctx.createGain();
  const lvl = 0.05 * gain;
  const fade = 0.12;
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(lvl, time + fade);
  g.gain.setValueAtTime(lvl, time + barSec);
  g.gain.linearRampToValueAtTime(0.0001, time + barSec + fade);
  src.connect(hp);
  hp.connect(lp);
  lp.connect(g);
  g.connect(out);
  src.onended = () => { src.disconnect(); hp.disconnect(); lp.disconnect(); g.disconnect(); };
  src.start(time, Math.random() * 2.4);
  src.stop(time + barSec + fade + 0.02);
}
