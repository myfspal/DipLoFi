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
  ret: GainNode;
  hiss: GainNode;
  src: AudioBufferSourceNode;
  nodes: AudioNode[];
  delay: number;
  /** Audio time of the last stab, and until when the current watchdog runs. */
  last: number;
  dogUntil: number;
  dead: boolean;
}

const FEEDBACK = 0.62;
/** Chamber return into the chord layer: low enough that the dry stab leads and the repeats fall away. */
const RETURN = 0.45;
/** A chamber that has had no stab for this long is torn down (station change, chords muted). */
const IDLE_SEC = 90;
const chambers = new WeakMap<AudioNode, Chamber>();
const newest = new WeakMap<Ctx, Chamber>();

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

/** Fade the loop out at `time` and detach the whole chamber once its tail has gone. */
function retire(ctx: Ctx, c: Chamber, time: number): void {
  if (c.dead) return;
  c.dead = true;
  c.fb.gain.cancelScheduledValues(time);
  c.fb.gain.setTargetAtTime(0, time, 0.5);
  c.hiss.gain.cancelScheduledValues(time);
  c.hiss.gain.setTargetAtTime(0, time, 0.5);
  const t = ctx.createConstantSource();
  t.offset.value = 0;
  t.connect(c.send);
  t.onended = () => { t.disconnect(); c.nodes.forEach((n) => n.disconnect()); };
  t.start(time);
  t.stop(time + 8);
  c.src.stop(time + 8);
}

/** A cheap timer on the audio clock: when it ends, retire the chamber if it has gone idle. */
function watchdog(ctx: Ctx, c: Chamber, time: number): void {
  c.dogUntil = time + IDLE_SEC;
  const t = ctx.createConstantSource();
  t.offset.value = 0;
  t.connect(c.send);
  t.onended = () => {
    t.disconnect();
    if (c.dead) return;
    const now = ctx.currentTime;
    if (now - c.last > IDLE_SEC * 0.9) retire(ctx, c, now);
    else if (c.dogUntil <= now + 0.5) watchdog(ctx, c, now); // the latest timer ran out: keep watching
  };
  t.start(time);
  t.stop(c.dogUntil);
}

/** One chamber per music epoch (keyed on the epoch's chord input); the previous epoch's chamber is retired. */
function chamberFor(ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, delay: number, time: number): Chamber {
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
    ret.gain.value = RETURN;
    const toVerb = ctx.createGain();
    toVerb.gain.value = 0.5;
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
    // Tape hiss: one looping band-limited pink source per chamber. Its level is set once a bar and
    // simply holds when the chord layer goes quiet, so the texture never drops out.
    const src = ctx.createBufferSource();
    src.buffer = buffers.pink;
    src.loop = true;
    const hhp = kRate(ctx.createBiquadFilter());
    hhp.type = 'highpass';
    hhp.frequency.value = 2600;
    const hlp = kRate(ctx.createBiquadFilter());
    hlp.type = 'lowpass';
    hlp.frequency.value = 9000;
    const hiss = ctx.createGain();
    hiss.gain.value = 0;
    src.connect(hhp);
    hhp.connect(hlp);
    hlp.connect(hiss);
    hiss.connect(out);
    src.start(time, Math.random() * 2);
    c = {
      send, lp, hp, fb, dl, dr, ret, hiss, src, delay, last: time, dogUntil: 0, dead: false,
      nodes: [send, hp, lp, tape, dl, dr, fb, pl, pr, ret, toVerb, src, hhp, hlp, hiss],
    };
    chambers.set(out, c);
    const prev = newest.get(ctx);
    if (prev && prev !== c) retire(ctx, prev, time + 6);
    newest.set(ctx, c);
    watchdog(ctx, c, time);
  }
  c.last = time;
  if (time > c.dogUntil - 10) watchdog(ctx, c, time);
  if (Math.abs(c.delay - delay) > 1e-4) {
    c.dl.delayTime.setTargetAtTime(delay, time, 0.1);
    c.dr.delayTime.setTargetAtTime(delay, time, 0.1);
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
  /** Layer gain (style gain, before the arrangement). */
  gain: number;
  /** Chord intensity from the arrangement, 0..1. */
  I: number;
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
  const ch = bar[s.step];
  if (s.step !== 0 && ch === '.') return;
  const c = chamberFor(ctx, out, wet, buffers, s.six * 3, time);
  // Quiet sections thin out: the stab drops further than the hiss, which barely follows the arrangement.
  const I = Math.max(0, Math.min(1, s.I));
  if (s.step === 0) c.hiss.gain.setTargetAtTime(0.036 * s.gain * (0.75 + 0.25 * I), time, 0.5);
  if (ch === '.') return;
  const hand = dubHand(s.absBar, s.step);
  // The cutoff opens with the hand, and further in the fuller sections (to ~3.5 kHz at a peak).
  const open = Math.min(1, hand * (0.42 + 0.5 * I + 0.15 * s.energy) + 0.08 * I);
  const cutoff = 260 * Math.pow(13.5, open);
  // Dub "throws": a seeded, irregular handful of last-stabs (about one bar in six) go into the echo
  // much harder, and the loop holds on for a varying while at a varying height.
  const lastHit = bar.slice(s.step + 1).replace(/\./g, '') === '';
  const hT = hash(s.absBar * 11 + s.seed * 3 + 0.5);
  const thrw = lastHit && hT < 0.17 && s.absBar % 4 !== 0;
  c.lp.frequency.setTargetAtTime(cutoff * 1.2, time, 0.3);
  c.hp.frequency.setTargetAtTime(200 + (1 - hand) * 260, time, 0.5);
  let send = 1;
  if (thrw) {
    const hV = hash(s.absBar * 17 + s.seed + 2);
    c.fb.gain.setTargetAtTime(0.72 + 0.14 * hV, time, 0.05);
    c.fb.gain.setTargetAtTime(FEEDBACK, time + s.six * (6 + Math.floor(hV * 11)), 0.4);
    send = 1.6 + 0.6 * hV;
  }
  const vel = VEL[ch] * s.gain * (0.15 + 0.85 * I * I * I);
  playDubStab(ctx, out, wet, c.send, buffers, dubVoicing(s.rootPc, s.pcs), time, vel, cutoff, s.six * (1.4 + hand * 1.2), send);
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
  const peak = 0.4 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.004);
  amp.gain.setTargetAtTime(peak * 0.3, time + 0.01, length * 0.22);
  amp.gain.setTargetAtTime(0.0001, time + length, 0.035);
  const end = time + length + 0.22;
  const toEcho = ctx.createGain();
  toEcho.gain.value = 0.58 * sendAmt;
  const toVerb = ctx.createGain();
  toVerb.gain.value = 0.3;
  lp.connect(hp);
  hp.connect(amp);
  amp.connect(out);
  amp.connect(toEcho);
  amp.connect(toVerb);
  toEcho.connect(send);
  toVerb.connect(wet);
  nodes.push(lp, hp, amp, toEcho, toVerb);
  // One saw per note, alternately detuned and split left/right: wide before the echoes start, at half the voices.
  const sides = [ctx.createStereoPanner(), ctx.createStereoPanner()];
  sides[0].pan.value = -0.5;
  sides[1].pan.value = 0.5;
  sides.forEach((p) => { p.connect(lp); nodes.push(p); });
  let live = 0;
  const done = (): void => {
    if (--live > 0) return;
    for (const n of nodes) n.disconnect();
  };
  const norm = 1.25 / Math.sqrt(notes.length);
  notes.forEach((midi, i) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midiToFreq(midi);
    o.detune.value = (i % 2 === 0 ? -6 : 6) + (Math.random() - 0.5) * 4;
    const g = ctx.createGain();
    g.gain.value = norm * (i === 0 ? 0.8 : 1);
    o.connect(g);
    g.connect(sides[i % 2]);
    nodes.push(g);
    o.onended = done;
    live++;
    o.start(time);
    o.stop(end);
  });
  // The "chuff": a breath of band-passed noise on the attack, like an old poly synth's noise source.
  const n = ctx.createBufferSource();
  n.buffer = buffers.white;
  const bp = kRate(ctx.createBiquadFilter());
  bp.type = 'bandpass';
  bp.frequency.value = Math.min(4500, cutoff * 2.5);
  bp.Q.value = 0.8;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.1 * vel, time);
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
