import type { SampleBank } from '../instruments';
import type { DrumGrid } from '../styles';
import { midiToFreq } from '../theory';

/**
 * Liquid Drum & Bass: the station's own drum grid and voices.
 *
 * The genre lives on a few things the shared kit did not have:
 *  - a two-step break (kick on 1 and the "and" of 3, snare on 2 and 4) with
 *    ghost snares 10 dB down on the 16ths around the backbeat, under a rolling
 *    16th shaker and offbeat hats, a ride joining in the drops;
 *  - a snare with a real crack *and* body, whose quiet ghosts are shorter and
 *    darker like the soft hits of a played break;
 *  - a warm, rounded sub with only a hint of detuned "reese" grit, gliding
 *    between notes, instead of an aggressive mid-bass;
 *  - a wide, airy pad (left/right ensembles + a breath of filtered air) under
 *    the soulful keys.
 */

type Ctx = BaseAudioContext;

/** 16-step lanes. X accent, x normal, o soft, - ghost (≈ -10 dB), r 32nd roll. */
export const LIQUID_GRID: DrumGrid = [
  // Intro / outro: a rolling shaker and offbeat hats, no kick yet.
  { h: '..o...o...o...o.', p: '-.o--.o--.o--.o-' },
  { k: 'X.........X.....', s: '....X.......X...', h: '..x...x...x...x.', p: 'o-x-o-x-o-x-o-x-' },
  // Grooves: ghost snares on the e of 3 / a of 2, top tick answering the shaker.
  {
    k: ['X.........X.....', 'X.........X...-.'],
    s: ['....X..-.-..X...', '....X..-.-..X..-'],
    h: '..x...x...x...x.',
    p: 'o-x-o-x-o-x-o-x-',
    q: ['...-.......-....', '...-.......-.-.-'],
  },
  // Drops: ride on the quarters with soft offbeat bell taps, offbeat hats, busier ghosts,
  // a hat roll at the turn of the bar and the second kick pushed to the 'a' of 3 in bar two.
  {
    k: ['X.........X.....', 'X..........x..-.'],
    s: ['....X..-.-..X..-', '....X.-..-..X.-.'],
    h: ['..x...x...x...xr', '..x...x...x...x.'],
    o: ['x...x.-.x...x...', 'x...x...x.-.x...'],
    p: 'o-x-o-x-o-x-o-x-',
    q: ['...-.......-....', '.-.-.......-.-.-'],
  },
];

/** Disconnects a note's nodes once every source in it has ended. */
function voice(): { src<T extends AudioScheduledSourceNode>(n: T): T; keep(...n: AudioNode[]): void } {
  let pending = 0;
  const nodes: AudioNode[] = [];
  return {
    src(n) {
      pending++;
      nodes.push(n);
      n.onended = () => {
        if (--pending > 0) return;
        for (const x of nodes) x.disconnect();
        nodes.length = 0;
      };
      return n;
    },
    keep(...n) {
      nodes.push(...n);
    },
  };
}

function kFilter(ctx: Ctx, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate only: still correct */
  }
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function noise(ctx: Ctx, v: ReturnType<typeof voice>, buf: AudioBuffer, time: number, sec: number): AudioBufferSourceNode {
  const s = v.src(ctx.createBufferSource());
  s.buffer = buf;
  s.start(time, Math.random() * Math.max(0, buf.duration - sec - 0.05));
  s.stop(time + sec + 0.05);
  return s;
}

/**
 * Two-part snare: a bright crack (band-limited noise) on top of a tuned body
 * (~200 Hz + ~330 Hz shell mode). Ghost notes come out shorter and darker,
 * with no room send, so the backbeat stays the only thing that "speaks".
 */
export function playLiquidSnare(ctx: Ctx, out: AudioNode, wet: AudioNode, white: AudioBuffer, time: number, level: number): void {
  if (level <= 0.01) return;
  const v = voice();
  const ghost = level < 0.45;
  const decay = ghost ? 0.075 : 0.19;
  const src = noise(ctx, v, white, time, decay + 0.05);
  const hp = kFilter(ctx, 'highpass', ghost ? 1400 : 1050);
  const lp = kFilter(ctx, 'lowpass', ghost ? 6500 : 11500);
  const pk = kFilter(ctx, 'peaking', 4200, 0.9);
  pk.gain.value = ghost ? 0 : 4;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.6 * level, time + 0.002);
  amp.gain.exponentialRampToValueAtTime(0.25 * level, time + 0.03);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + decay);
  src.connect(hp).connect(pk).connect(lp).connect(amp).connect(out);
  v.keep(hp, pk, lp, amp);
  if (!ghost) {
    const w = ctx.createGain();
    w.gain.value = 0.32;
    amp.connect(w).connect(wet);
    v.keep(w);
  }
  const body = (f: number, amt: number, dec: number): void => {
    const o = v.src(ctx.createOscillator());
    o.type = 'triangle';
    o.frequency.setValueAtTime(f * 1.3, time);
    o.frequency.exponentialRampToValueAtTime(f, time + 0.03);
    const g = ctx.createGain();
    g.gain.setValueAtTime(amt * level, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dec);
    o.connect(g).connect(out);
    v.keep(g);
    o.start(time);
    o.stop(time + dec + 0.02);
  };
  body(196, ghost ? 0.18 : 0.34, ghost ? 0.06 : 0.12);
  if (!ghost) body(332, 0.14, 0.07);
}

let shaper: { ctx: Ctx; curve: Float32Array<ArrayBuffer> } | null = null;
function warmCurve(ctx: Ctx): Float32Array<ArrayBuffer> {
  if (shaper?.ctx === ctx) return shaper.curve;
  const curve = new Float32Array(new ArrayBuffer(1024 * 4));
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(1.6 * x) / Math.tanh(1.6);
  }
  shaper = { ctx, curve };
  return curve;
}

/**
 * Warm liquid sub: a softly saturated sine (its 2nd/3rd harmonics are what a
 * laptop speaker can play) plus a low-passed pair of detuned saws for a hint of
 * reese movement that opens a little with velocity. Glides when asked.
 */
export function playLiquidBass(
  ctx: Ctx, out: AudioNode, midi: number, time: number, duration: number, velocity: number, glideFrom?: number
): void {
  const v = voice();
  const f = midiToFreq(midi);
  const from = glideFrom !== undefined ? midiToFreq(glideFrom) : f;
  const stop = time + duration + 0.3;
  const amp = ctx.createGain();
  const peak = 0.5 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.006);
  amp.gain.setTargetAtTime(peak * 0.88, time + 0.05, 0.25);
  amp.gain.setTargetAtTime(0.0001, time + duration, 0.06);
  amp.connect(out);
  v.keep(amp);

  const osc = (type: OscillatorType, mult: number, detune: number): OscillatorNode => {
    const o = v.src(ctx.createOscillator());
    o.type = type;
    o.frequency.setValueAtTime(from * mult, time);
    if (from !== f) o.frequency.exponentialRampToValueAtTime(f * mult, time + 0.075);
    o.detune.value = detune;
    o.start(time);
    o.stop(stop);
    return o;
  };

  const ws = ctx.createWaveShaper();
  ws.curve = warmCurve(ctx);
  const drive = ctx.createGain();
  drive.gain.value = 1.25;
  const subG = ctx.createGain();
  subG.gain.value = 0.72;
  osc('sine', 1, 0).connect(drive).connect(ws).connect(subG).connect(amp);

  const lp = kFilter(ctx, 'lowpass', 200, 0.6);
  const open = 260 + 280 * velocity;
  lp.frequency.setValueAtTime(190, time);
  lp.frequency.linearRampToValueAtTime(open, time + Math.min(0.5, duration * 0.4));
  lp.frequency.linearRampToValueAtTime(210, time + duration);
  const grit = ctx.createGain();
  grit.gain.value = 0.2;
  osc('sawtooth', 1, -9).connect(lp);
  osc('sawtooth', 1, 9).connect(lp);
  lp.connect(grit).connect(amp);
  v.keep(drive, ws, subG, lp, grit);
}

let airNoise: { ctx: Ctx; buf: AudioBuffer } | null = null;
function airBuffer(ctx: Ctx): AudioBuffer {
  if (airNoise?.ctx === ctx) return airNoise.buf;
  const len = Math.floor(ctx.sampleRate * 3);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  airNoise = { ctx, buf };
  return buf;
}

/**
 * Wide airy pad: the chord on two slightly detuned ensembles hard-ish left and
 * right, softly low-passed and kept out of the bass range, with a breath of
 * high, slowly swelling air on top.
 */
export function playLiquidAirPad(
  ctx: Ctx, out: AudioNode, bank: SampleBank, voicing: number[], time: number, duration: number, velocity: number,
  attack: number, brightness: number, release: number
): void {
  const v = voice();
  const atk = Math.min(attack, duration * 0.55);
  const stop = time + duration + release + 0.4;
  const peak = (0.4 / Math.sqrt(Math.max(1, voicing.length))) * velocity;
  const hp = kFilter(ctx, 'highpass', 170, 0.6);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + atk);
  amp.gain.setTargetAtTime(0.0001, time + duration, release / 3);
  hp.connect(amp).connect(out);
  v.keep(hp, amp);
  const base = 700 + brightness * 2400;
  [-0.7, 0.7].forEach((pan, side) => {
    const lp = kFilter(ctx, 'lowpass', base * 0.6, 0.8);
    lp.frequency.setValueAtTime(base * 0.55, time);
    lp.frequency.exponentialRampToValueAtTime(base * (side ? 1.25 : 1.1), time + Math.min(duration * 0.5, 2));
    lp.frequency.exponentialRampToValueAtTime(base * 0.65, time + duration + release * 0.5);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    lp.connect(p).connect(hp);
    v.keep(lp, p);
    for (const midi of voicing) {
      const { buffer, rate } = bank.ensemble(side ? 'tri2' : 'saw2', midi);
      const s = v.src(ctx.createBufferSource());
      s.buffer = buffer;
      s.loop = true;
      s.playbackRate.value = rate * (1 + (side ? 0.0025 : -0.0025) + (Math.random() - 0.5) * 0.002);
      s.connect(lp);
      s.start(time, Math.random() * buffer.duration);
      s.stop(stop);
    }
  });
  // Air: stereo noise band around 7-9 kHz swelling with the chord.
  const n = v.src(ctx.createBufferSource());
  n.buffer = airBuffer(ctx);
  n.loop = true;
  const bp = kFilter(ctx, 'bandpass', 7200 + brightness * 1800, 0.9);
  const ag = ctx.createGain();
  const airPeak = 0.05 * velocity;
  ag.gain.setValueAtTime(0.0001, time);
  ag.gain.linearRampToValueAtTime(airPeak, time + Math.max(atk, duration * 0.4));
  ag.gain.linearRampToValueAtTime(airPeak * 0.4, time + duration);
  ag.gain.setTargetAtTime(0.0001, time + duration, release / 3);
  n.connect(bp).connect(ag).connect(out);
  v.keep(bp, ag);
  n.start(time, Math.random() * 2);
  n.stop(stop);
}
