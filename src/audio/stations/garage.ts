import { kBiquad, playFoleyPerc } from '../acoustic';
import { playClap, playHat, playKick, playSnare } from '../instruments';
import type { HatType, NoiseBuffers, Vowel } from '../instruments';
import type { DrumGrid, Lane, LaneKey, StationDrumStep, StationVoices } from '../styles';
import { midiToFreq } from '../theory';

/**
 * Future Garage ("Night Duty Officer"): the station's own groove and voices.
 *
 * The genre's drums are 2-step garage pushed through a sampler at night: kick on the one and a
 * skipped kick late in the bar, clap/snare on 2 and 4 held on the grid, and everything between
 * them nudged late by different amounts (hats and ghost snares swung hard, the shaker almost
 * in between), so the beat limps rather than marches. Bass is a deep sub with a warm, slowly
 * filtered detuned layer on top; the vocal texture is pitched chops plus reversed swells that
 * suck into the next chord.
 */

/* ---------------------------------------------------------------------------
 * Drum grid. X=accent x=normal o=soft -=ghost r=roll .=rest
 *   k kick  c clap (2 & 4)  s ghost snare  h closed hat  o open hat  p foley/rim  q shaker
 * ------------------------------------------------------------------------- */
export const GARAGE_GRID: DrumGrid = [
  { h: '..o...o-..o...o-', p: ['...o............', '.........o......'] },
  { k: 'X.........x.....', c: '....X.......X...', h: '..x...x-..x...x-', q: 'o.o.o.o.o.o.o.o.' },
  {
    k: ['X.........x.....', 'X......x..x.....'], c: '....X.......X...', s: ['.......-.....-..', '..-....-......-.'],
    h: ['-.x-..x-.-x-..x-', '-.x-.-x-..x-..xr'], q: 'o.o.o.o.o.o.o.o.', p: ['...x.....x......', '...x.........x..'],
  },
  {
    k: ['X.........x..x..', 'X......x..x.....'], c: '....X.......X...', s: ['..-....-.-...-..', '.......-..-...-.'],
    h: ['x-x-.-x--.x-.-x-', 'x-x--.x-x-x-.-xr'], o: ['..............o.', '......o.......o.'],
    q: 'o-o-o-o-o-o-o-o-', p: ['...x.....x......', '.x.x.........x..'],
  },
];

/**
 * Per-lane micro-timing as fractions of a 16th: [swing on odd 16ths, extra lateness off the beat].
 * Claps on 2 and 4 stay put (quarter positions are never moved); skipped kicks drag; hats and
 * ghost snares lean back further than the global swing. The shaker plays 8ths in the groove tiers
 * (so the swung hats own the odd 16ths) and only fills in the 16ths, swung too, at the peak.
 */
const GROOVE: Partial<Record<LaneKey, [number, number]>> = {
  k: [0.16, 0.1],
  s: [0.26, 0.07],
  h: [0.22, 0.05],
  o: [0.16, 0.04],
  p: [0.2, 0.04],
  q: [0.2, 0.03],
};

const VELOCITY: Record<string, number> = { X: 1, x: 0.78, o: 0.55, '-': 0.3, r: 0.62 };

function laneAt(lane: Lane | undefined, bar: number, step: number): string {
  if (!lane) return '.';
  const str = typeof lane === 'string' ? lane : lane[bar % 2];
  return str[step] ?? '.';
}

/** Hit time for a lane: `time` already carries the station swing, so swap it for the lane's own. */
function grooved(key: LaneKey, time: number, step: number, six: number, swing: number): number {
  const g = GROOVE[key];
  if (!g) return time;
  return time + (step % 2 === 1 ? six * (g[0] - swing) : 0) + (step % 4 !== 0 ? six * g[1] : 0);
}

/** Bass notes that land with a skipped kick drag with it; everything else stays put. */
const SKIP_STEPS = new Set([7, 10, 13]);

/**
 * Closed hat with a little more bite than the shared one: a slightly lower high-pass, a crunchy
 * band around 8–9 kHz and a longer tail, so the shuffle cuts through the pads without the mix
 * itself getting brighter.
 */
function playGarageHat(ctx: BaseAudioContext, out: AudioNode, buffers: NoiseBuffers, time: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const src = ctx.createBufferSource();
  src.buffer = buffers.white;
  const hp = kBiquad(ctx, 'highpass', 6200);
  const bite = kBiquad(ctx, 'peaking', 8600, 1.4, 5);
  const amp = ctx.createGain();
  const decay = 0.06 + Math.random() * 0.015;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.36 * level, time + 0.0015);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + decay);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  src.connect(hp);
  hp.connect(bite);
  bite.connect(amp);
  amp.connect(p);
  p.connect(out);
  src.start(time, Math.random() * Math.max(0, buffers.white.duration - 0.2));
  src.stop(time + decay + 0.02);
  lifetime([p], [src]);
}

/** One 16th of the station's own grid with per-lane groove (Auto drum pattern only). */
function playGarageDrums(d: StationDrumStep): void {
  const { ctx, out, wet, buffers, time, six, step, kit, dyn, jitter, swing } = d;
  const grid = GARAGE_GRID[d.tier - 1];
  const at = (key: LaneKey): number => grooved(key, time, step, six, swing);
  const lane = (key: LaneKey): number => VELOCITY[laneAt(grid[key], d.bar, step)] ?? 0;
  const cleared = d.fillBar && step >= 12;

  const k = lane('k');
  if (k > 0 && !cleared) {
    playKick(ctx, out, at('k'), k * dyn, kit.kick);
    d.sidechain(at('k'), 0.5 * k, six * 3);
  }
  const s = lane('s');
  if (s > 0 && !cleared) playSnare(ctx, out, wet, buffers, at('s') + jitter, s * dyn, kit.snare);
  const c = lane('c');
  if (c > 0 && !cleared) playClap(ctx, out, wet, buffers, time + jitter, c * dyn * 0.9, kit.clapTail);
  const h = lane('h');
  if (h > 0) {
    const pan = step % 4 === 2 ? 0.18 : -0.12;
    if (laneAt(grid.h, d.bar, step) === 'r') {
      playGarageHat(ctx, out, buffers, at('h'), h * dyn, pan);
      playGarageHat(ctx, out, buffers, at('h') + six / 2, h * dyn * 0.8, pan);
    } else {
      playGarageHat(ctx, out, buffers, at('h') + jitter, h * dyn, pan);
    }
  }
  const o = lane('o');
  if (o > 0) playHat(ctx, out, buffers, at('o'), o * dyn, kit.open, 0.22);
  const pv = lane('p');
  if (pv > 0) {
    // Organic foley micro-kit: alternates wooden pen knock, metallic key-click, and vinyl pop-rim.
    const variant = ((d.bar + step) % 3) as 0 | 1 | 2;
    playFoleyPerc(ctx, out, wet, at('p') + jitter, pv * dyn * 1.15, step % 2 ? -0.32 : 0.26, variant);
  }
  const qv = lane('q');
  if (qv > 0) playHat(ctx, out, buffers, at('q') + jitter, qv * dyn, kit.q as HatType, 0.3);
}

/* ---------------------------------------------------------------------------
 * Voice plumbing: one output gain per note, unplugged when its last source ends.
 * ------------------------------------------------------------------------- */
function lifetime(nodes: AudioNode[], sources: AudioScheduledSourceNode[]): void {
  let pending = sources.length;
  for (const s of sources) {
    s.onended = () => {
      if (--pending > 0) return;
      for (const n of nodes) n.disconnect();
    };
  }
}

function lowpass(ctx: BaseAudioContext, hz: number, q = 0.7): BiquadFilterNode {
  return kBiquad(ctx, 'lowpass', hz, q);
}

/**
 * Warm filtered reese over a clean sub. Two saws ±13 cents through a two-pole-pair low-pass whose
 * cutoff breathes slowly between about 300 and 700 Hz (one cycle ≈ 2–3 s), so the bass moves without ever wobbling. A sine sub
 * carries the weight and a quiet octave triangle keeps it audible on laptop speakers.
 */
function playGarageBass(
  ctx: BaseAudioContext, out: AudioNode, midi: number, at: number, dur: number, vel: number, glideFrom: number | undefined,
  step: number, six: number
): void {
  const time = SKIP_STEPS.has(step) ? grooved('k', at, step, six, 0.14) : at;
  const f = midiToFreq(midi);
  const from = glideFrom !== undefined ? midiToFreq(glideFrom) : f;
  const stop = time + dur + 0.35;
  const amp = ctx.createGain();
  const peak = 0.5 * vel;
  const srcs: OscillatorNode[] = [];
  const osc = (type: OscillatorType, mult: number, detune = 0): OscillatorNode => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from * mult, time);
    if (from !== f) o.frequency.exponentialRampToValueAtTime(f * mult, time + 0.12);
    o.detune.value = detune;
    srcs.push(o);
    return o;
  };

  // Roots from E2 up (82 Hz+) get a sine an octave down too, so the weight sits in the 40-55 Hz sub band.
  const deep = midi >= 40;
  const subG = ctx.createGain();
  subG.gain.value = deep ? 0.6 : 0.82;
  osc('sine', 1).connect(subG);
  subG.connect(amp);
  if (deep) {
    const lowG = ctx.createGain();
    lowG.gain.value = 0.5;
    osc('sine', 0.5).connect(lowG);
    lowG.connect(amp);
  }

  const octG = ctx.createGain();
  octG.gain.value = 0.12;
  osc('triangle', 2).connect(octG);
  octG.connect(amp);

  const lp1 = lowpass(ctx, 300, 1.1);
  const lp2 = lowpass(ctx, 300, 0.6);
  osc('sawtooth', 1, -13).connect(lp1);
  osc('sawtooth', 1, 13).connect(lp1);
  lp1.connect(lp2);
  const reeseG = ctx.createGain();
  reeseG.gain.value = 0.33;
  lp2.connect(reeseG);
  reeseG.connect(amp);
  // Slow cutoff breathing: base ~450 Hz, ±170 Hz (so roughly 300-700), opening on the attack.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.38 + Math.random() * 0.12;
  const depth = ctx.createGain();
  depth.gain.value = 170;
  lfo.connect(depth);
  depth.connect(lp1.frequency);
  depth.connect(lp2.frequency);
  for (const lp of [lp1, lp2]) {
    lp.frequency.setValueAtTime(820, time);
    lp.frequency.exponentialRampToValueAtTime(450, time + Math.min(0.4, dur));
  }
  srcs.push(lfo);

  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.012);
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.07);
  amp.connect(out);
  for (const o of srcs) {
    o.start(time);
    o.stop(stop);
  }
  lifetime([amp], srcs);
}

const FORMANTS: Record<Vowel, [number, number, number]> = {
  ah: [780, 1180, 2750],
  oh: [470, 840, 2700],
  oo: [340, 760, 2500],
  eh: [560, 1750, 2600],
  ee: [320, 2150, 2950],
};

/**
 * Reversed vocal: what a sampled "ooh" sounds like played backwards through its own reverb. The
 * level swells exponentially from nothing, the formants slide *backwards* (to → from), the tone
 * darkens-to-bright as it grows, and the note stops dead at `time + dur`, which the sequencer puts
 * on a downbeat. Its quiet early part feeds the reverb, so it reads as a ghost rather than a singer,
 * but the send closes before the peak so the cut is followed by silence, not a tail.
 */
function playReverseChop(
  ctx: BaseAudioContext, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, midi: number, time: number, dur: number,
  vel: number, vowels: [Vowel, Vowel], pan: number
): void {
  const f = midiToFreq(midi);
  const end = time + dur;
  const srcs: AudioScheduledSourceNode[] = [];
  const nodes: AudioNode[] = [];
  const src = ctx.createGain();
  for (const det of [-9, 8]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.985, time);
    o.frequency.exponentialRampToValueAtTime(f, end);
    o.detune.value = det;
    o.connect(src);
    srcs.push(o);
  }
  const breath = ctx.createBufferSource();
  breath.buffer = buffers.white;
  const bg = ctx.createGain();
  bg.gain.value = 0.2;
  breath.connect(bg);
  bg.connect(src);
  srcs.push(breath);

  const tone = lowpass(ctx, 900);
  tone.frequency.setValueAtTime(900, time);
  tone.frequency.exponentialRampToValueAtTime(4200, end);
  src.connect(tone);

  const sum = ctx.createGain();
  const [a, b] = [FORMANTS[vowels[1]], FORMANTS[vowels[0]]];
  const fg = [1, 0.6, 0.28];
  const fq = [2.6, 4.2, 5.5];
  for (let i = 0; i < 3; i++) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = fq[i];
    bp.frequency.setValueAtTime(a[i], time);
    bp.frequency.exponentialRampToValueAtTime(b[i], end);
    const g = ctx.createGain();
    g.gain.value = fg[i];
    tone.connect(bp);
    bp.connect(g);
    g.connect(sum);
  }

  const amp = ctx.createGain();
  const peak = 1.5 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.exponentialRampToValueAtTime(peak * 0.25, time + dur * 0.7);
  amp.gain.exponentialRampToValueAtTime(peak, end - 0.01);
  amp.gain.linearRampToValueAtTime(0.0001, end + 0.012);
  sum.connect(amp);
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
  amp.connect(p);
  const dry = ctx.createGain();
  dry.gain.value = 0.7;
  // Reverse-reverb shape: the wash belongs before the cut, not after it. The send is full while the
  // swell is faint and fades out over its loud last 40%, so almost nothing rings past the downbeat.
  const send = ctx.createGain();
  send.gain.setValueAtTime(0.9, time);
  send.gain.setValueAtTime(0.9, time + dur * 0.6);
  send.gain.linearRampToValueAtTime(0.0001, end - 0.02);
  p.connect(dry);
  p.connect(send);
  dry.connect(out);
  send.connect(wet);
  nodes.push(dry, send);

  const stop = end + 0.03;
  for (const s of srcs) {
    if (s === breath) breath.start(time, Math.random() * Math.max(0, buffers.white.duration - dur - 0.1));
    else s.start(time);
    s.stop(stop);
  }
  lifetime(nodes, srcs);
}

export const GARAGE_VOICES: StationVoices = { drums: playGarageDrums, bass: playGarageBass, reverseChop: playReverseChop };
