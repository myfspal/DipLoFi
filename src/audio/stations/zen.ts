/**
 * Zen Garden station voices and garden events.
 *
 * Everything here is procedural: an end-blown bamboo flute with head-bend
 * attacks, swelling breath and late vibrato; a koto lead with plectrum click
 * and press-and-release ornaments; a low 17-string koto for the bass; a deep
 * temple bell and a small singing bowl with slow beating partials; a wooden
 * fish, a bamboo water-knocker, water drops, and koto glissandi across the
 * strings of the scale tuning. The sequencer only calls in here when the
 * station's StyleSpec opts in (`garden: true`).
 */
import { currentVoiceGain, NoiseBuffers, playPluck, SampleBank } from '../instruments';
import type { SeededRng } from '../prng';
import { midiToFreq } from '../theory';

type Ctx = BaseAudioContext;

/** Per-note sink that unplugs itself when its last source ends (same idea as the shared Voice). */
class ZVoice {
  private pending = 0;
  private sinks: AudioNode[] = [];
  private readonly gain = currentVoiceGain();
  constructor(private readonly ctx: Ctx) {}

  to(out: AudioNode, pan = 0): AudioNode {
    const g = this.ctx.createGain();
    g.gain.value = this.gain;
    g.connect(out);
    this.sinks.push(g);
    if (Math.abs(pan) < 0.02) return g;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    p.connect(g);
    this.sinks.push(p);
    return p;
  }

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

function noise(v: ZVoice, ctx: Ctx, buf: AudioBuffer, time: number, seconds: number): AudioBufferSourceNode {
  const s = v.src(ctx.createBufferSource());
  s.buffer = buf;
  s.loop = seconds > buf.duration - 0.1;
  s.start(time, s.loop ? 0 : Math.random() * Math.max(0, buf.duration - seconds - 0.05));
  s.stop(time + seconds + 0.05);
  return s;
}

function filt(ctx: Ctx, type: BiquadFilterType, freq: number, q = 0.7, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  if (gain !== 0) f.gain.value = gain;
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate fallback */
  }
  return f;
}

const waves = new WeakMap<Ctx, PeriodicWave>();
/** Bamboo flute spectrum: strong fundamental, a clear octave, faint upper partials. */
function fluteWave(ctx: Ctx): PeriodicWave {
  let w = waves.get(ctx);
  if (!w) {
    const amps = [0, 1, 0.3, 0.13, 0.05, 0.025];
    w = ctx.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps));
    waves.set(ctx, w);
  }
  return w;
}

/* =========================================================================
 * LEADS
 * ========================================================================= */

/**
 * End-blown bamboo flute. Each note scoops up from below (a head-down bend lifted into pitch),
 * swells and recedes, grows a slow vibrato only once it has settled, sometimes starts with
 * an explosive rush of breath and sometimes falls off at the end. `soft` (Spa Calm): a slower start, a
 * smaller scoop and never the rush of breath.
 */
export function playZenShaku(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, time: number, duration: number, velocity: number, pan = 0, soft = false
): void {
  const v = new ZVoice(ctx);
  const dur = Math.max(0.35, duration);
  const end = time + dur;
  const f = midiToFreq(midi);
  const r = Math.random;

  const tone = v.src(ctx.createOscillator());
  tone.setPeriodicWave(fluteWave(ctx));
  const scoop = r() < (soft ? 0.35 : 0.6) ? -(soft ? 30 + r() * 40 : 55 + r() * 95) : -(10 + r() * 15);
  const scoopT = Math.min(dur * 0.4, 0.1 + r() * 0.25);
  tone.frequency.setValueAtTime(f * Math.pow(2, scoop / 1200), time);
  tone.frequency.exponentialRampToValueAtTime(f, time + scoopT);
  const fall = dur > 0.9 && r() < 0.4;
  if (fall) {
    tone.frequency.setValueAtTime(f, end - 0.2);
    tone.frequency.exponentialRampToValueAtTime(f * Math.pow(2, -(40 + r() * 50) / 1200), end + 0.12);
  }

  // Yuri: a slow vibrato that only arrives once the note has settled.
  const vib = v.src(ctx.createOscillator());
  vib.frequency.value = 3.6 + r() * 1.4;
  const vd = ctx.createGain();
  const vibFrom = time + Math.max(0.45, dur * 0.4);
  vd.gain.setValueAtTime(0, time);
  if (dur > 1) {
    vd.gain.setValueAtTime(0, vibFrom);
    vd.gain.linearRampToValueAtTime(f * (0.006 + r() * 0.007), Math.max(vibFrom + 0.1, end - 0.1));
  }
  vib.connect(vd);
  vd.connect(tone.frequency);

  // Brightness follows the breath swell.
  const lp = filt(ctx, 'lowpass', f * 1.6, 0.5);
  const swellAt = time + dur * (0.45 + r() * 0.2);
  lp.frequency.setValueAtTime(f * 1.6, time);
  lp.frequency.linearRampToValueAtTime(Math.min(7000, f * (2.6 + velocity * 1.2)), swellAt);
  lp.frequency.linearRampToValueAtTime(f * 2, end + 0.1);

  const amp = ctx.createGain();
  const peak = 0.36 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak * 0.5, time + (soft ? Math.min(0.22, (swellAt - time) * 0.5) : 0.09));
  amp.gain.linearRampToValueAtTime(peak, swellAt);
  amp.gain.linearRampToValueAtTime(peak * 0.62, end);
  amp.gain.setTargetAtTime(0.0001, end, 0.09);

  // Breath: bamboo tube-resonant air column (pink noise tuned to the bore + edge chiff).
  const air = noise(v, ctx, buffers.pink, time, dur + 0.4);
  const airTube = filt(ctx, 'bandpass', Math.min(3200, f * 1.01), 6.5);
  const airTubeG = ctx.createGain();
  airTubeG.gain.value = 0.42;
  const airBP = filt(ctx, 'bandpass', Math.min(3600, f * 2.1), 1.0);
  const airG = ctx.createGain();
  const muraiki = !soft && r() < 0.3;
  airG.gain.setValueAtTime(muraiki ? 1.1 : 0.45, time);
  airG.gain.exponentialRampToValueAtTime(0.14, time + (muraiki ? 0.32 : 0.12));
  air.connect(airTube);
  airTube.connect(airTubeG);
  airTubeG.connect(amp);
  air.connect(airBP);
  airBP.connect(airG);
  airG.connect(amp);

  tone.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out, pan));
  const stop = end + 0.5;
  tone.start(time);
  tone.stop(stop);
  vib.start(time);
  vib.stop(stop);
}

/** Koto line note: paulownia soundboard resonance, plectrum click, pitch bloom, and press-and-release ornaments. */
export function playZenKoto(
  ctx: Ctx, out: AudioNode, bank: SampleBank, buffers: NoiseBuffers, midi: number, time: number, duration: number,
  velocity: number, pan = 0, soft = false
): void {
  const v = new ZVoice(ctx);
  const { buffer, rate } = bank.pluck('koto', midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  const pr = src.playbackRate;
  pr.setValueAtTime(rate * 1.012, time);
  pr.exponentialRampToValueAtTime(rate, time + 0.09);
  const r = Math.random();
  if (duration > 1.1 && r < 0.3) {
    // Press the string just after the pluck and let it go again.
    const t = time + 0.22 + Math.random() * 0.12;
    pr.setValueAtTime(rate, t);
    pr.linearRampToValueAtTime(rate * Math.pow(2, 1 / 12), t + 0.12);
    pr.setValueAtTime(rate * Math.pow(2, 1 / 12), t + 0.24);
    pr.linearRampToValueAtTime(rate, t + 0.42);
  } else if (duration > 1.1 && r < 0.6) {
    // Pressed vibrato: a slow waver left-hand on the far side of the bridge.
    const t = time + 0.35;
    for (let i = 0; i < 6; i++) {
      pr.linearRampToValueAtTime(rate * (i % 2 ? 1 : 1.009), t + i * 0.19);
    }
    pr.linearRampToValueAtTime(rate, t + 1.2);
  }
  const body1 = filt(ctx, 'peaking', 220, 2.2, 3.8);
  const body2 = filt(ctx, 'peaking', 490, 1.8, 2.6);
  const lp = filt(ctx, 'lowpass', soft ? 1500 + velocity * 1300 : 4200 + velocity * 3400, 0.6);
  const amp = ctx.createGain();
  // Silk strings under a soft-held plectrum: the first few milliseconds are rounded off, which keeps
  // the line's peaks near its body instead of spiking into the limiter.
  const peak = 0.42 * (0.3 + velocity * 0.7);
  amp.gain.setValueAtTime(soft ? 0.0001 : peak * 0.4, time);
  amp.gain.linearRampToValueAtTime(peak, time + (soft ? 0.05 : 0.03));
  amp.gain.setTargetAtTime(0.0001, time + Math.max(1.2, duration + 0.8), 0.4);
  src.connect(body1);
  body1.connect(body2);
  body2.connect(lp);
  lp.connect(amp);
  const dest = v.to(out, pan);
  amp.connect(dest);
  // Ivory plectrum on silk.
  const click = noise(v, ctx, buffers.white, time, 0.03);
  const hp = filt(ctx, 'bandpass', 3200, 1.1);
  const cg = ctx.createGain();
  cg.gain.setValueAtTime((soft ? 0.02 : 0.1) * velocity, time);
  cg.gain.exponentialRampToValueAtTime(0.0001, time + 0.022);
  click.connect(hp);
  hp.connect(cg);
  cg.connect(dest);
  src.start(time);
  src.stop(time + Math.min(buffer.duration / rate, Math.max(1.6, duration + 2.4)));
}

/** Spa Calm's chord and glissando koto: the shared koto string under a fingertip, dark and with no click. */
export function playSoftKoto(ctx: Ctx, out: AudioNode, bank: SampleBank, midi: number, time: number, velocity: number, pan = 0): void {
  const v = new ZVoice(ctx);
  const { buffer, rate } = bank.pluck('koto', midi);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(rate * 1.012, time);
  src.playbackRate.exponentialRampToValueAtTime(rate, time + 0.09);
  const lp = filt(ctx, 'lowpass', 1300 + velocity * 1200, 1);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.42 * (0.3 + velocity * 0.7), time + 0.035);
  src.connect(lp);
  lp.connect(amp);
  amp.connect(v.to(out, pan));
  src.start(time);
  src.stop(time + buffer.duration / rate);
}

/* =========================================================================
 * BASS: 17-string bass koto
 * ========================================================================= */

export function playZenBass(ctx: Ctx, out: AudioNode, bank: SampleBank, midi: number, time: number, duration: number, velocity: number): void {
  const v = new ZVoice(ctx);
  const { buffer, rate } = bank.pluck('koto', midi + 12);
  const src = v.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(rate * 0.5 * 1.01, time);
  src.playbackRate.exponentialRampToValueAtTime(rate * 0.5, time + 0.12);
  const lp = filt(ctx, 'lowpass', 1500, 0.8);
  const amp = ctx.createGain();
  amp.gain.value = 0.55 * velocity;
  src.connect(lp);
  lp.connect(amp);
  const dest = v.to(out);
  amp.connect(dest);
  src.start(time);
  src.stop(time + buffer.duration / (rate * 0.5));
  // Body: a soft sine that blooms under the string and carries the root through the bar.
  const o = v.src(ctx.createOscillator());
  o.frequency.value = midiToFreq(midi);
  const g = ctx.createGain();
  const hold = Math.min(duration, 9);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(0.32 * velocity, time + 0.5);
  g.gain.setTargetAtTime(0.0001, time + hold * 0.7, hold * 0.25);
  o.connect(g);
  g.connect(dest);
  o.start(time);
  o.stop(time + hold * 1.5 + 0.3);
}

/* =========================================================================
 * BELLS, WOOD, WATER
 * ========================================================================= */

/** Struck metal: partial list [ratio, amplitude, decay seconds], each paired with a slightly detuned twin so it beats. */
function bell(
  ctx: Ctx, out: AudioNode, wet: AudioNode, f0: number, time: number, level: number,
  partials: Array<[number, number, number]>, beat: number, wetMix: number, pan = 0
): void {
  const v = new ZVoice(ctx);
  const sum = ctx.createGain();
  sum.gain.value = level;
  sum.connect(v.to(out, pan));
  const w = ctx.createGain();
  w.gain.value = wetMix;
  sum.connect(w);
  w.connect(v.to(wet, pan));
  for (const [ratio, a, decay] of partials) {
    for (const twin of [0, 1]) {
      const o = v.src(ctx.createOscillator());
      o.frequency.value = f0 * ratio + twin * beat * (0.6 + ratio * 0.25);
      const g = ctx.createGain();
      const amt = a * (twin ? 0.55 : 1);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(amt, time + 0.004 + 0.01 / ratio);
      g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
      o.connect(g);
      g.connect(sum);
      o.start(time);
      o.stop(time + decay + 0.05);
    }
  }
}

/** Large temple bell struck with a hanging log: deep hum, slow beating, a long, long tail. */
export function playTempleBell(ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, midi: number, time: number, level: number): void {
  const f = midiToFreq(midi);
  bell(ctx, out, wet, f, time, 0.1 * level, [
    [0.5, 0.9, 16], [1, 1, 12], [1.19, 0.32, 7], [1.5, 0.34, 8], [2.01, 0.42, 6], [2.68, 0.22, 4], [3.2, 0.15, 3], [4.26, 0.08, 2],
  ], 1.1, 0.6);
  // The log: a dull wooden thump under the strike.
  const v = new ZVoice(ctx);
  const n = noise(v, ctx, buffers.brown, time, 0.2);
  const lp = filt(ctx, 'lowpass', 380, 0.9);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.5 * level, time);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
  n.connect(lp);
  lp.connect(g);
  g.connect(v.to(out));
}

/** Small singing bowl / altar bell, struck lightly. */
export function playRin(ctx: Ctx, out: AudioNode, wet: AudioNode, midi: number, time: number, level: number, pan = 0, soft = false): void {
  // `soft`: a larger bowl under a felt mallet, longer, rounder and beating more slowly.
  bell(ctx, out, wet, midiToFreq(midi), time, (soft ? 0.31 : 0.07) * level, soft
    ? [[1, 1, 12], [2.74, 0.26, 7], [5.36, 0.05, 3]]
    : [[1, 1, 7], [2.74, 0.42, 4.5], [5.36, 0.18, 2.6], [8.86, 0.08, 1.4]], soft ? 0.9 : 2.1, 0.5, pan);
}

/** Wooden fish: a hollow, rounded knock with a short cavity resonance. */
export function playMokugyo(ctx: Ctx, out: AudioNode, wet: AudioNode, time: number, level: number, pan = 0, pitch = 1): void {
  const v = new ZVoice(ctx);
  const dest = v.to(out, pan);
  const wg = ctx.createGain();
  wg.gain.value = 0.35;
  wg.connect(v.to(wet, pan));
  for (const [f, a, d] of [[560 * pitch, 0.5, 0.11], [1430 * pitch, 0.16, 0.05]] as const) {
    const o = v.src(ctx.createOscillator());
    o.frequency.setValueAtTime(f * 1.06, time);
    o.frequency.exponentialRampToValueAtTime(f, time + 0.012);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(a * level, time + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + d);
    o.connect(g);
    g.connect(dest);
    g.connect(wg);
    o.start(time);
    o.stop(time + d + 0.02);
  }
}

/** Bamboo water-knocker: the tube tips, knocks on its stone, rebounds once and spills its water. */
export function playShishiOdoshi(ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number): void {
  playMokugyo(ctx, out, wet, time, 0.9 * level, -0.35, 0.86);
  playMokugyo(ctx, out, wet, time + 0.23, 0.3 * level, -0.35, 0.88);
  const v = new ZVoice(ctx);
  const n = noise(v, ctx, buffers.pink, time + 0.05, 0.9);
  const bp = filt(ctx, 'bandpass', 2400, 0.9);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time + 0.05);
  g.gain.linearRampToValueAtTime(0.28 * level, time + 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.9);
  n.connect(bp);
  bp.connect(g);
  g.connect(v.to(wet, -0.35));
}

/** One drop falling into still water: a short upward-gliding resonance. */
export function playDrop(ctx: Ctx, out: AudioNode, time: number, level: number, pan = 0): void {
  const v = new ZVoice(ctx);
  const f = 700 + Math.random() * 1300;
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(f, time);
  o.frequency.exponentialRampToValueAtTime(f * (1.6 + Math.random() * 0.8), time + 0.05);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(0.14 * level, time + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
  o.connect(g);
  g.connect(v.to(out, pan));
  o.start(time);
  o.stop(time + 0.09);
}

/* =========================================================================
 * GARDEN EVENTS (called once per 16th by the sequencer)
 * ========================================================================= */

export interface GardenStep {
  ctx: Ctx;
  bank: SampleBank;
  buffers: NoiseBuffers;
  rng: SeededRng;
  drums: AudioNode;
  drumsWet: AudioNode;
  chords: AudioNode;
  step: number;
  time: number;
  six: number;
  absBar: number;
  barInSection: number;
  barInPhrase: number;
  section: string;
  rootKey: number;
  scale: number[];
  chordRoot: number;
  chordPcs: number[];
  drumsI: number;
  chordsI: number;
  /** Spa Calm: more and lower bowls, a fainter temple bell and water-knocker, slower glissandi. */
  spa: boolean;
}

/** The koto's strings are tuned to the scale: this is that tuning between lo and hi. */
function strings(rootKey: number, scale: number[], lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (scale.includes((((m - rootKey) % 12) + 12) % 12)) out.push(m);
  return out;
}

export function gardenStep(g: GardenStep): void {
  const { ctx, rng, step, time, six, spa } = g;
  const atSection = g.barInSection === 0 && step === 0;

  // Temple bell: opens the piece and marks the quiet turns of the form; rarely, a lone strike mid-phrase.
  if (step === 0 && g.drumsI > 0.02) {
    const mark = atSection && (g.section === 'intro' || g.section === 'breakdown' || (!spa && (g.section === 'outro' || g.section === 'peak')));
    if (mark || (g.barInPhrase === 0 && rng.chance(0.06))) {
      const m = 43 + ((g.rootKey - 43 + 120) % 12);
      playTempleBell(ctx, g.drums, g.drumsWet, g.buffers, m, time, spa ? 0.35 + g.drumsI * 0.2 : 0.6 + g.drumsI * 0.5);
    }
  }

  // Singing bowl on the first bar of some phrases, on a chord tone, two octaves up.
  if (step === 8 && (spa ? g.barInPhrase % 4 === 0 : g.barInPhrase === 0) && g.drumsI > 0.02 && rng.chance(spa ? 0.8 : 0.3 + g.drumsI * 0.3)) {
    const pc = rng.pick(g.chordPcs);
    const lo = spa ? 62 : 74;
    const m = lo + ((pc - lo + 120) % 12);
    playRin(ctx, g.drums, g.drumsWet, m, time + rng.range(0, six), 0.6 + g.drumsI * 0.4, rng.range(-0.5, 0.5), spa);
  }

  // Bamboo water-knocker: fills and tips on a slow, almost regular cycle.
  if ((spa ? g.absBar % 16 === 13 : g.absBar % 8 === 5) && step === 6 && g.drumsI > 0.02 && rng.chance(0.7)) {
    playShishiOdoshi(ctx, g.drums, g.drumsWet, g.buffers, time + rng.range(0, six * 2), spa ? 0.16 + g.drumsI * 0.08 : 0.55 + g.drumsI * 0.3);
  }

  // Water drops, sometimes a small cluster.
  if (g.drumsI > 0.02 && rng.chance(0.022)) {
    const n = rng.chance(0.3) ? rng.int(2, 3) : 1;
    const pan = rng.range(-0.7, 0.7);
    for (let i = 0; i < n; i++) playDrop(ctx, g.drumsWet, time + i * rng.range(0.07, 0.2), spa ? rng.range(0.32, 0.65) : rng.range(0.5, 1), pan + i * 0.1);
  }

  // Koto glissando across the strings into a new section or (sometimes) a new phrase.
  const gliss = atSection ? g.section !== 'outro' : step === 0 && g.barInPhrase === 0 && rng.chance(spa ? 0.12 : 0.25);
  if (gliss && g.chordsI > 0.3) {
    const set = strings(g.rootKey, g.scale, 55, 81);
    const down = rng.chance(0.3);
    const n = rng.int(6, 9);
    const start = rng.int(0, Math.max(0, set.length - n));
    const run = set.slice(start, start + n);
    if (down) run.reverse();
    const gap = spa ? rng.range(0.1, 0.15) : rng.range(0.045, 0.07);
    const t0 = time + six * 0.02;
    run.forEach((m, i) => {
      const last = i === run.length - 1;
      const vel = (0.32 + (i / run.length) * 0.25 + (last ? 0.2 : 0)) * (0.7 + g.chordsI * 0.4);
      if (spa) playSoftKoto(ctx, g.chords, g.bank, m, t0 + i * gap, vel * 0.55, (m - 68) * 0.03);
      else playPluck(ctx, g.chords, g.bank, 'koto', m, t0 + i * gap, vel * 0.55, (m - 68) * 0.03);
    });
  }
}
