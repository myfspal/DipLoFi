import type { StationBarInfo, StationHooks } from '../styles';
import { midiToFreq } from '../theory';

/**
 * Space Ambient station voices.
 *
 * The shared bus has one 2.4 s hall, which is right for a beat but far too small for
 * weightless ambient, where a note should hang in the air for many seconds. This file
 * adds, for this station only:
 *  - a long dark "deep space" hall (≈7 s tail, pre-delay, low-cut, darkening tail) on the
 *    chords, lead and voice layers, after which the stock sends still apply;
 *  - a nebula drone: a pedal on the key centre whose filter, partial balance and stereo
 *    position drift over a whole phrase and cross-fade into the next one;
 *  - solar wind: band-passed pink noise sweeping slowly through the upper mids;
 *  - section swells instead of the stock cymbal impact: a slow-blooming open-fifth cluster
 *    into a peak, a falling sine "orbit" into a breakdown.
 * Every sound goes into its layer's normal input, so the mixer sliders still govern it.
 */

type Ctx = BaseAudioContext;

/** Minimal note lifetime: unplug the sinks once every source has ended (keeps long sessions light). */
function lifetime(sinks: AudioNode[]): (src: AudioScheduledSourceNode) => void {
  let pending = 0;
  return (src) => {
    pending++;
    src.onended = () => {
      if (--pending > 0) return;
      for (const n of sinks) n.disconnect();
    };
  };
}

/* ---------------------------------------------------------------------------
 * Deep-space hall
 * ------------------------------------------------------------------------- */

interface HallEntry {
  input: AudioNode;
  /** the send into the loop (no dry): the shimmer's wet-only tap feeds it */
  send: AudioNode;
  /** wet-only taps, by the stock wet node they also feed */
  taps: Map<AudioNode, AudioNode>;
  fbs: GainNode[];
  nodes: AudioNode[];
  dead: boolean;
}

const halls = new WeakMap<AudioNode, HallEntry>();
const liveHalls = new WeakMap<Ctx, Map<keyof typeof HALL_SEND, HallEntry>>();
const HALL_SEND = { chords: 0.5, melody: 0.6 } as const;
/** Feedback-delay-network line lengths (s): mutually prime-ish so the modes don't stack up. */
const FDN_LINES = [0.0797, 0.1123, 0.1451, 0.1877];
const RT60 = 7;

function retireHall(ctx: Ctx, h: HallEntry): void {
  if (h.dead) return;
  h.dead = true;
  const now = ctx.currentTime;
  for (const fb of h.fbs) {
    fb.gain.cancelScheduledValues(now);
    fb.gain.setTargetAtTime(0, now, 0.45);
  }
  const timer = ctx.createConstantSource();
  timer.offset.value = 0;
  timer.connect(h.input);
  timer.onended = () => {
    timer.disconnect();
    for (const n of h.nodes) n.disconnect();
  };
  timer.start(now);
  timer.stop(now + 6);
}

/**
 * Wraps a layer input: dry straight through, plus a send into the station's long hall.
 * The hall is a four-line, mono feedback delay network with a Householder mix (orthogonal, so it
 * is stable for any per-line gain < 1) and a low-pass in every loop, so highs die first and
 * the tail darkens as it fades — about 7 s to -60 dB. A convolver with an impulse that long
 * costs several times the whole station's render time; this costs a few dozen plain nodes.
 * Its return goes back into the layer input, so the stock 2.4 s hall diffuses it further.
 */
function hall(ctx: Ctx, layer: keyof typeof HALL_SEND, out: AudioNode): AudioNode {
  const existing = halls.get(out);
  if (existing) return existing.input;

  let byLayer = liveHalls.get(ctx);
  if (!byLayer) {
    byLayer = new Map();
    liveHalls.set(ctx, byLayer);
  }
  const prev = byLayer.get(layer);
  if (prev) retireHall(ctx, prev);

  const nodes: AudioNode[] = [];
  const fbs: GainNode[] = [];
  const inGain = ctx.createGain();
  inGain.connect(out);
  const send = ctx.createGain();
  send.gain.value = HALL_SEND[layer] / FDN_LINES.length;
  send.channelCount = 1; // the loop runs in mono: half the work; the two output sides still differ
  send.channelCountMode = 'explicit';
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 320;
  inGain.connect(send);
  send.connect(hp);

  const n = FDN_LINES.length;
  const mixBus = ctx.createGain(); // Householder: y_i = x_i - (2/n) * sum(x)
  mixBus.gain.value = -2 / n;
  const merger = ctx.createChannelMerger(2);
  const ret = ctx.createGain();
  ret.gain.value = 1.1;
  merger.connect(ret);
  ret.connect(out);
  nodes.push(inGain, send, hp, mixBus, merger, ret);
  FDN_LINES.forEach((d, i) => {
    const line = ctx.createDelay(0.5);
    line.delayTime.value = d;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 7000 - i * 450;
    damp.Q.value = -6; // dB: over-damped, no resonant peak (a peak > 0 dB makes the loop unstable)
    const fb = ctx.createGain();
    fb.gain.value = Math.pow(10, (-3 * d) / RT60);
    const lineIn = ctx.createGain();
    hp.connect(lineIn);
    lineIn.connect(line);
    line.connect(damp);
    damp.connect(fb);
    fb.connect(lineIn);
    fb.connect(mixBus);
    mixBus.connect(lineIn);
    line.connect(merger, 0, i % 2);
    fbs.push(fb);
    nodes.push(line, damp, fb, lineIn);
  });
  const entry: HallEntry = { input: inGain, send, taps: new Map(), fbs, nodes, dead: false };
  halls.set(out, entry);
  byLayer.set(layer, entry);
  return inGain;
}

/**
 * A wet-only input: what reaches `wet` (the stock hall's send) as before, plus the long hall's send, with no
 * dry signal, so the stock shimmer's glass and bell sparkles ring in the same deep space as the lead.
 */
function hallWet(ctx: Ctx, layer: 'melody', out: AudioNode, wet: AudioNode): AudioNode {
  hall(ctx, layer, out);
  const h = halls.get(out)!;
  let tap = h.taps.get(wet);
  if (!tap) {
    tap = ctx.createGain();
    tap.connect(wet);
    tap.connect(h.send);
    h.taps.set(wet, tap);
    h.nodes.push(tap);
  }
  return tap;
}

/* ---------------------------------------------------------------------------
 * Nebula drone
 * ------------------------------------------------------------------------- */

/**
 * One drone a phrase, cross-fading into the next. `until` caps its end (the chapter's end plus a short
 * crossfade): the whole shape, bloom and fade, is then drawn in proportion over the shorter life.
 */
function playNebula(ctx: Ctx, out: AudioNode, root: number, time: number, phraseSec: number, level: number, seedPhase: number, until: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const full = phraseSec * 1.55;
  const stop = time + Math.max(phraseSec * 0.3, Math.min(full, until - time));
  const f = (stop - time) / full;   // 1 for a whole drone; less when it must end with the chapter
  const at = (share: number): number => time + phraseSec * share * f;

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, at(0.38));
  amp.gain.setValueAtTime(level, at(0.92));
  amp.gain.linearRampToValueAtTime(0.0001, stop - 0.05);

  const pan = ctx.createStereoPanner();
  const panLfo = ctx.createOscillator();
  panLfo.frequency.value = 1 / (phraseSec * 0.8);
  const panDepth = ctx.createGain();
  panDepth.gain.value = 0.35;
  panLfo.connect(panDepth);
  panDepth.connect(pan.pan);
  amp.connect(pan);
  pan.connect(out);
  sinks.push(amp, pan, panDepth);

  // Body: detuned saws on the pedal and its fifth through a resonant low-pass that opens
  // across the first half of the phrase and settles again, with a slower wobble on top.
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 3.2;
  const lo = 170 + 40 * seedPhase;
  lp.frequency.setValueAtTime(lo, time);
  lp.frequency.exponentialRampToValueAtTime(lo * (3.6 + seedPhase), at(0.55));
  lp.frequency.exponentialRampToValueAtTime(lo * 1.4, stop);
  const wob = ctx.createOscillator();
  wob.frequency.value = 0.07 + 0.04 * seedPhase;
  const wobDepth = ctx.createGain();
  wobDepth.gain.value = 90;
  wob.connect(wobDepth);
  wobDepth.connect(lp.frequency);
  lp.connect(amp);
  sinks.push(lp, wobDepth);

  const body: Array<[number, OscillatorType, number, number]> = [
    [0, 'sawtooth', -7, 0.5],
    [0, 'sawtooth', 8, 0.5],
    [7, 'sawtooth', 3, 0.32],
    [12, 'triangle', -2, 0.4],
  ];
  const oscs: OscillatorNode[] = [panLfo, wob];
  for (const [semi, wave, cents, g] of body) {
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.value = midiToFreq(root + semi);
    o.detune.value = cents;
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn);
    gn.connect(lp);
    sinks.push(gn);
    oscs.push(o);
  }

  // Halo: two quiet sines two octaves up (octave and ninth) that fade in late and beat
  // slowly against each other — the "distant starlight" above the drone.
  const halo = ctx.createGain();
  halo.gain.setValueAtTime(0.0001, time);
  halo.gain.linearRampToValueAtTime(0.07, at(0.7));
  halo.gain.linearRampToValueAtTime(0.0001, stop - 0.05);
  halo.connect(amp);
  sinks.push(halo);
  for (const [semi, cents] of [[24, 3], [26, -4], [31, 2]] as const) {
    const o = ctx.createOscillator();
    o.frequency.value = midiToFreq(root + semi);
    o.detune.value = cents;
    o.connect(halo);
    oscs.push(o);
  }

  for (const o of oscs) {
    track(o);
    o.start(time);
    o.stop(stop);
  }
}

/* ---------------------------------------------------------------------------
 * Solar wind and section swells
 * ------------------------------------------------------------------------- */

function playSolarWind(ctx: Ctx, out: AudioNode, noise: AudioBuffer, time: number, dur: number, level: number, up: boolean): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 5;
  const [a, b] = up ? [500, 4200] : [3600, 520];
  bp.frequency.setValueAtTime(a, time);
  bp.frequency.exponentialRampToValueAtTime(b, time + dur * 0.6);
  bp.frequency.exponentialRampToValueAtTime(Math.sqrt(a * b), time + dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.45);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  const pan = ctx.createStereoPanner();
  pan.pan.setValueAtTime(up ? -0.6 : 0.6, time);
  pan.pan.linearRampToValueAtTime(up ? 0.6 : -0.6, time + dur);
  src.connect(bp);
  bp.connect(amp);
  amp.connect(pan);
  pan.connect(out);
  sinks.push(bp, amp, pan);
  track(src);
  src.start(time, Math.random() * 3);
  src.stop(time + dur + 0.05);
}

/** Slow-blooming open-fifth cluster (root, fifth, ninth, octave up) that swells into a peak. */
function playSwell(ctx: Ctx, out: AudioNode, root: number, time: number, dur: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 1.8;
  lp.frequency.setValueAtTime(300, time);
  lp.frequency.exponentialRampToValueAtTime(2400, time + dur * 0.5);
  lp.frequency.exponentialRampToValueAtTime(500, time + dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.4);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  lp.connect(amp);
  amp.connect(out);
  sinks.push(lp, amp);
  for (const [semi, cents] of [[12, -6], [12, 6], [19, 0], [26, 4], [24, -3]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midiToFreq(root + semi);
    o.detune.value = cents;
    track(o);
    o.connect(lp);
    o.start(time);
    o.stop(time + dur + 0.05);
  }
}

/** A falling sine "orbit" that drifts down an octave into a breakdown. */
function playOrbit(ctx: Ctx, out: AudioNode, root: number, time: number, dur: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(midiToFreq(root + 36), time);
  o.frequency.exponentialRampToValueAtTime(midiToFreq(root + 24), time + dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.25);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  const pan = ctx.createStereoPanner();
  pan.pan.setValueAtTime(0.5, time);
  pan.pan.linearRampToValueAtTime(-0.5, time + dur);
  o.connect(amp);
  amp.connect(pan);
  pan.connect(out);
  sinks.push(amp, pan);
  track(o);
  o.start(time);
  o.stop(time + dur + 0.05);
}

/** Stardust: a tiny high sine glint (with a faint inharmonic partial) that lives mostly in the hall. */
function playGlint(ctx: Ctx, out: AudioNode, midi: number, time: number, level: number, pan: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + 0.012);
  amp.gain.setTargetAtTime(0.0001, time + 0.02, 0.5);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  amp.connect(p);
  p.connect(out);
  sinks.push(amp, p);
  const f = midiToFreq(midi);
  for (const [mult, g] of [[1, 1], [2.76, 0.12]] as const) {
    const o = ctx.createOscillator();
    o.frequency.value = f * mult;
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn);
    gn.connect(amp);
    sinks.push(gn);
    track(o);
    o.start(time);
    o.stop(time + 3);
  }
}

/** Deterministic 0..1 hash so the same cable code twinkles the same way. */
const hash = (n: number): number => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function onBar(b: StationBarInfo): void {
  const { ctx, mix, I } = b;
  if (I.chords <= 0.05) return;
  const chords = hall(ctx, 'chords', mix.chords);
  const phraseSec = b.phraseBars * b.barSec;
  // C2..B2: the station's own keys (D to A) sit where they always did, and C sits at the bottom, not an
  // octave up at C3, where the drone and its halo went thin and bright
  const pedal = 36 + (((b.key % 12) + 12) % 12);
  // a drone ends with its chapter (with an eight-second crossfade): the next chapter may change key
  const chapterEnd = b.time + b.chapterBarsLeft * b.barSec;

  if (b.barInPhrase === 0) {
    const phase = (b.absBar * 0.618) % 1;
    playNebula(ctx, chords, pedal, b.time, phraseSec, 0.13 + I.chords * 0.16, phase, chapterEnd + 8);
    const windDur = Math.min(phraseSec * 0.7, chapterEnd + 4 - (b.time + b.barSec));
    if (I.chords > 0.5 && windDur > 8) playSolarWind(ctx, chords, b.buffers.pink, b.time + b.barSec, windDur, 0.1 * I.chords, phase > 0.5);
  }

  // A few glints per bar, more as the lead layer opens up; chord tones up in the 2-4 kHz octave.
  if (I.melody > 0.05) {
    const melody = hall(ctx, 'melody', mix.melody);
    const count = Math.floor(hash(b.absBar) * (1 + I.melody * 3.2));
    for (let i = 0; i < count; i++) {
      const r = hash(b.absBar * 7 + i * 13 + 1);
      const pc = b.chord.pcs[Math.floor(r * b.chord.pcs.length)];
      const midi = 96 + (((pc % 12) + 12) % 12) + (r > 0.7 ? 12 : 0);   // C7 is pitch class 0
      playGlint(ctx, melody, midi, b.time + hash(b.absBar * 3 + i) * b.barSec, 0.018 + 0.02 * I.melody, (r - 0.5) * 1.4);
    }
  }

  if (b.barInSection === 0 && b.contrast > 0.3) {
    if (b.section === 'peak' || b.section === 'peak2') {
      playSwell(ctx, chords, pedal, b.time, b.barSec * 3, 0.05 * b.contrast);
    } else if (b.section === 'breakdown') {
      playOrbit(ctx, chords, pedal, b.time, b.barSec * 2.5, 0.05 * b.contrast);
    }
  }
}

export const AMBIENT_HOOKS: StationHooks = {
  // Voices keep the stock hall only: their own long tails plus a second hall cost more than they add.
  out: (ctx, layer, out) => (layer === 'vocals' ? out : hall(ctx, layer, out)),
  wet: hallWet,
  bar: onBar,
  ownSectionFx: true,
};
