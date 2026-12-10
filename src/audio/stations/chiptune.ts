import { StationVoice as Voice } from '../instruments';
import type { ChordLayer, DrumGrid, StationVoices } from '../styles';
import { midiToFreq } from '../theory';

/**
 * 8-Bit Quest: voices modelled on a classic home-console sound chip.
 *
 * Two pulse channels (12.5 / 25 / 50 % duty), a 4-bit stepped triangle and an
 * LFSR noise channel with its long (hiss) and short (metallic) modes. Volume
 * moves in 16 steps once per video frame, the way a sound driver writes the
 * chip's registers, and chords are either broken into arpeggios or faked on one
 * channel by cycling the chord tones every frame. Nothing here is sampled.
 *
 * The only concessions to hours of listening: a fixed low-pass per voice (the
 * chips fed a TV speaker, never a tweeter) that opens as the Chiptune slider
 * rises, and the shared echo bus doing what a second channel's delayed copy
 * did on the original hardware.
 */

type Ctx = BaseAudioContext;

const FRAME = 1 / 60;
const CPU_HZ = 1789773;

/* -------------------------------------------------------------------------
 * Waveforms and noise, cached per context
 * ----------------------------------------------------------------------- */

const waveCache = new WeakMap<Ctx, Map<string, PeriodicWave>>();
const noiseCache = new WeakMap<Ctx, Map<string, AudioBuffer>>();

function cached<T>(store: WeakMap<Ctx, Map<string, T>>, ctx: Ctx, key: string, make: () => T): T {
  let map = store.get(ctx);
  if (!map) store.set(ctx, (map = new Map()));
  let v = map.get(key);
  if (!v) map.set(key, (v = make()));
  return v;
}

/** Band-limited pulse with the given duty (fraction of the period spent high). */
function pulseWave(ctx: Ctx, duty: number): PeriodicWave {
  return cached(waveCache, ctx, `p${duty}`, () => {
    const N = 64;
    const re = new Float32Array(N + 1);
    const im = new Float32Array(N + 1);
    for (let n = 1; n <= N; n++) {
      const a = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
      re[n] = a * Math.cos(n * Math.PI * duty);
      im[n] = a * Math.sin(n * Math.PI * duty);
    }
    return ctx.createPeriodicWave(re, im);
  });
}

/** The chip's triangle: 32 four-bit steps (15 → 0 → 15), whose staircase adds a faint buzz. */
function triWave(ctx: Ctx): PeriodicWave {
  return cached(waveCache, ctx, 'tri', () => {
    const N = 40;
    const S = 32 * 32;
    const re = new Float32Array(N + 1);
    const im = new Float32Array(N + 1);
    for (let i = 0; i < S; i++) {
      const k = Math.floor((i / S) * 32);
      const x = (k < 16 ? 15 - k : k - 16) / 7.5 - 1;
      for (let n = 1; n <= N; n++) {
        const ph = (2 * Math.PI * n * i) / S;
        re[n] += (2 / S) * x * Math.cos(ph);
        im[n] += (2 / S) * x * Math.sin(ph);
      }
    }
    return ctx.createPeriodicWave(re, im);
  });
}

/** 15-bit LFSR noise clocked at CPU/period; short mode taps bit 6 and loops after 93 steps (metallic). */
function lfsr(ctx: Ctx, period: number, short = false): AudioBuffer {
  return cached(noiseCache, ctx, `${period}${short ? 's' : 'l'}`, () => {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.7);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const per = CPU_HZ / period / sr;
    const tap = short ? 6 : 1;
    let reg = 1;
    let acc = 0;
    for (let i = 0; i < len; i++) {
      acc += per;
      while (acc >= 1) {
        acc -= 1;
        const fb = (reg ^ (reg >> tap)) & 1;
        reg = (reg >> 1) | (fb << 14);
      }
      d[i] = reg & 1 ? -0.8 : 0.8;
    }
    return buf;
  });
}

/* -------------------------------------------------------------------------
 * Frame-stepped helpers
 * ----------------------------------------------------------------------- */

/** Writes 4-bit volume levels (0..15), one every `every` frames; returns when the last one lands. */
function steps(g: AudioParam, t: number, peak: number, levels: number[], every = 1): number {
  g.setValueAtTime(0, t);
  levels.forEach((l, i) => g.setTargetAtTime((l / 15) * peak, t + i * every * FRAME, 0.0015));
  return t + levels.length * every * FRAME;
}

function lowpass(ctx: Ctx, hz: number): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = hz;
  f.Q.value = 0.5;
  return f;
}

function osc(v: Voice, ctx: Ctx, wave: PeriodicWave, hz: number, t: number, stop: number): OscillatorNode {
  const o = v.src(ctx.createOscillator());
  o.setPeriodicWave(wave);
  o.frequency.setValueAtTime(hz, t);
  o.start(t);
  o.stop(stop);
  return o;
}

function noise(v: Voice, ctx: Ctx, buf: AudioBuffer, t: number, secs: number): AudioBufferSourceNode {
  const s = v.src(ctx.createBufferSource());
  s.buffer = buf;
  s.loop = true; // LFSR noise is periodic anyway, so long hits (the crash) never run off the buffer
  s.start(t, Math.random() * buf.duration);
  s.stop(t + secs + 0.02);
  return s;
}

/** Tone colour cap: about 4 kHz at a low Chiptune blend, about 8 kHz at the station default. */
const capHz = (chip: number, extra = 0): number => 3600 + chip * 5200 + extra;

/* -------------------------------------------------------------------------
 * Melodic voices
 * ----------------------------------------------------------------------- */

/**
 * Pulse lead. The first three frames use a thinner duty (the attack "bite" a
 * sound driver gets by rewriting the duty register), longer notes sometimes
 * scoop up from a semitone below, and a triangle-LFO vibrato fades in late.
 */
export function playChipLead(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, duty: number, chip = 0.85, pan = 0
): void {
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const stop = time + dur + 6 * FRAME;
  const body = osc(v, ctx, pulseWave(ctx, duty), f, time, stop);
  const bite = osc(v, ctx, pulseWave(ctx, duty === 0.125 ? 0.25 : 0.125), f, time, time + 4 * FRAME);
  if (dur > 0.25 && Math.random() < 0.25) {
    body.frequency.setValueAtTime(f * 0.944, time);
    body.frequency.setValueAtTime(f * 0.972, time + FRAME);
    body.frequency.setValueAtTime(f, time + 2 * FRAME);
  }
  const bodyG = ctx.createGain();
  bodyG.gain.setValueAtTime(0, time);
  bodyG.gain.setValueAtTime(1, time + 3 * FRAME);
  const biteG = ctx.createGain();
  biteG.gain.setValueAtTime(1, time);
  biteG.gain.setValueAtTime(0, time + 3 * FRAME);
  if (dur > 0.2) {
    const lfo = v.src(ctx.createOscillator());
    lfo.type = 'triangle';
    lfo.frequency.value = 5.6;
    const depth = ctx.createGain();
    // Delayed vibrato: from about 0.12 s on an 8th note, later on held notes, deeper the longer it sounds.
    const onset = time + Math.min(0.28, Math.max(0.1, dur * 0.4));
    depth.gain.setValueAtTime(0, onset);
    depth.gain.linearRampToValueAtTime(f * (dur > 0.4 ? 0.011 : 0.007), onset + Math.min(0.22, dur * 0.5));
    lfo.connect(depth);
    depth.connect(body.frequency);
    lfo.start(onset);
    lfo.stop(stop);
  }
  const amp = ctx.createGain();
  const peak = 0.3 * vel;
  const end = time + Math.max(dur, 5 * FRAME);
  steps(amp.gain, time, peak, [15, 14, 13, 12, 11]);
  amp.gain.setTargetAtTime((10 / 15) * peak, time + 5 * FRAME, 0.0015);
  if (dur > 0.5) amp.gain.setTargetAtTime((8 / 15) * peak, time + dur * 0.6, 0.0015);
  [6, 3, 1, 0].forEach((l, i) => amp.gain.setTargetAtTime((l / 15) * peak, end + i * FRAME, 0.0015));
  const lp = lowpass(ctx, capHz(chip));
  body.connect(bodyG).connect(lp);
  bite.connect(biteG).connect(lp);
  lp.connect(amp).connect(v.to(out, pan));
}

/** Second pulse channel as a quiet harmony line: 50 % duty, swelled in and vibrato'd, under the lead. */
function playChipHarmony(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number, chip: number): void {
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const stop = time + dur + 8 * FRAME;
  const o = osc(v, ctx, pulseWave(ctx, 0.5), f, time, stop);
  if (dur > 0.4) {
    const lfo = v.src(ctx.createOscillator());
    lfo.type = 'triangle';
    lfo.frequency.value = 4.8;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, time + 0.3);
    depth.gain.linearRampToValueAtTime(f * 0.008, time + 0.6);
    lfo.connect(depth).connect(o.frequency);
    lfo.start(time + 0.3);
    lfo.stop(stop);
  }
  const amp = ctx.createGain();
  const peak = 0.52 * vel;
  steps(amp.gain, time, peak, [4, 6, 8, 9, 10], 2);
  amp.gain.setTargetAtTime((7 / 15) * peak, time + dur * 0.55, 0.0015);
  const end = time + Math.max(dur, 0.2);
  [5, 3, 2, 1, 0].forEach((l, i) => amp.gain.setTargetAtTime((l / 15) * peak, end + i * 1.5 * FRAME, 0.0015));
  o.connect(lowpass(ctx, capHz(chip, -1600))).connect(amp).connect(v.to(out, pan));
}

/**
 * Triangle bass: no volume control on the chip, so every note is full level, cut clean by the length counter.
 * Played at its written register (roots about 55-110 Hz, octave jumps up to 220 Hz), where the chip's triangle
 * bass lives; the 4-bit staircase's upper harmonics keep it audible on small speakers.
 */
function playTriBass(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number): void {
  const v = new Voice(ctx);
  let n = midi;
  while (n < 33) n += 12;
  const end = time + Math.max(dur, 3 * FRAME);
  const o = osc(v, ctx, triWave(ctx), midiToFreq(n), time, end + 0.05);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, time);
  amp.gain.setTargetAtTime(0.62 * (0.86 + 0.14 * vel), time, 0.0015);
  amp.gain.setTargetAtTime(0, end, 0.005);
  o.connect(amp).connect(v.to(out));
}

/**
 * Chord layers. 'arp': the broken-chord figure on a 25 % pulse, staccato and
 * frame-enveloped. 'frame': the whole chord on ONE channel, its tones cycled
 * every frame (the tracker arpeggio effect) so it warbles like a chord.
 */
function playChipChord(
  ctx: Ctx, out: AudioNode, layer: ChordLayer, voicing: number[], time: number, six: number,
  vel: number, pos: number, bright: number, chip: number
): void {
  const v = new Voice(ctx);
  const oct = layer.octave ?? 0;
  const dur = (layer.dur ?? 1.5) * six;
  const amp = ctx.createGain();
  const cap = capHz(chip, -2200 + bright * 1400 + (oct > 0 ? 1200 : 0));
  if (layer.chip === 'frame') {
    // Three chord tones at least a minor third apart, so the warble never cycles through a cluster.
    const picked: number[] = [];
    for (const n of voicing) if (picked.length < 3 && (!picked.length || n - picked[picked.length - 1] >= 3)) picked.push(n);
    const tones = picked.map((n) => midiToFreq(n + oct));
    const frames = Math.max(4, Math.round(dur / FRAME));
    const o = osc(v, ctx, pulseWave(ctx, 0.125), tones[0], time, time + (frames + 3) * FRAME);
    for (let i = 1; i < frames + 3; i++) o.frequency.setValueAtTime(tones[i % tones.length], time + i * FRAME);
    const peak = 0.72 * vel;
    const lv: number[] = [];
    for (let i = 0; i < Math.ceil(frames / 2); i++) lv.push(Math.max(3, 12 - i));
    lv.push(2, 0);
    steps(amp.gain, time, peak, lv, 2);
    o.connect(lowpass(ctx, cap)).connect(amp).connect(v.to(out, (pos % 2 ? 0.25 : -0.25)));
    return;
  }
  const seq = layer.order === 'updown' && voicing.length > 2 ? [...voicing, ...voicing.slice(1, -1).reverse()] : voicing;
  const n = seq[pos % seq.length] + oct;
  const frames = Math.max(3, Math.round(dur / FRAME));
  const o = osc(v, ctx, pulseWave(ctx, 0.25), midiToFreq(n), time, time + (frames + 2) * FRAME);
  const lv = [12, 10, 9, 8, 7, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1].slice(0, frames);
  lv.push(0);
  steps(amp.gain, time, 0.78 * vel, lv);
  o.connect(lowpass(ctx, cap)).connect(amp).connect(v.to(out, Math.sin(pos * 0.85) * 0.4));
}

/** A rare twinkle: three quick rising chord tones high up on a thin pulse, sent into the echo. */
function playSparkle(ctx: Ctx, out: AudioNode, voicing: number[], time: number, chip: number): void {
  const pcs = voicing.slice(-3);
  let base = pcs[0];
  while (base < 84) base += 12;
  const notes = [base, ...pcs.slice(1).map((n) => { while (n <= base) n += 12; return n; })];
  const pan = Math.random() * 1.2 - 0.6;
  notes.forEach((n, i) => {
    const v = new Voice(ctx);
    const t = time + i * 3 * FRAME;
    const o = osc(v, ctx, pulseWave(ctx, 0.125), midiToFreq(n), t, t + 8 * FRAME);
    const amp = ctx.createGain();
    steps(amp.gain, t, 0.12, [9, 7, 5, 4, 3, 2, 1, 0]);
    o.connect(lowpass(ctx, capHz(chip, 600))).connect(amp).connect(v.to(out, pan));
  });
}

/* -------------------------------------------------------------------------
 * Noise-channel and triangle drums
 * ----------------------------------------------------------------------- */

function noiseHit(ctx: Ctx, out: AudioNode, t: number, level: number, period: number, short: boolean, lv: number[], every: number, pan: number): void {
  const v = new Voice(ctx);
  const src = noise(v, ctx, lfsr(ctx, period, short), t, (lv.length * every + 1) * FRAME);
  const amp = ctx.createGain();
  steps(amp.gain, t, level, lv, every);
  src.connect(amp).connect(v.to(out, pan));
}

/** Triangle pitch drop, one pitch per frame, then the length counter cuts it. */
function triDrop(ctx: Ctx, out: AudioNode, t: number, level: number, hz: number[], pan = 0): void {
  const v = new Voice(ctx);
  const end = t + hz.length * FRAME;
  const o = osc(v, ctx, triWave(ctx), hz[0], t, end + 0.03);
  hz.forEach((f, i) => i && o.frequency.setValueAtTime(f, t + i * FRAME));
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, t);
  amp.gain.setTargetAtTime(level, t, 0.001);
  amp.gain.setTargetAtTime(0, end, 0.004);
  o.connect(amp).connect(v.to(out, pan));
}

function playChipDrum(ctx: Ctx, out: AudioNode, kind: string, t: number, level: number, pan = 0, step = 0): void {
  switch (kind) {
    case 'k':
      triDrop(ctx, out, t, 0.95 * level, [196, 131, 92, 70, 58, 52]);
      noiseHit(ctx, out, t, 0.32 * level, 1016, false, [12, 5, 0], 1, 0);
      break;
    case 's':
    case 'c':
      triDrop(ctx, out, t, 0.45 * level, [247, 185, 156]);
      noiseHit(ctx, out, t, 0.5 * level, 202, false, [15, 12, 10, 8, 7, 5, 4, 3, 2, 1, 0], 1, pan * 0.3);
      break;
    case 'h':
      noiseHit(ctx, out, t, 0.2 * level, 8, false, [10, 6, 3, 1, 0], 1, pan);
      break;
    case 'o':
      noiseHit(ctx, out, t, 0.13 * level, 32, true, [10, 9, 8, 7, 5, 4, 3, 2, 1, 0], 2, 0.22);
      break;
    case 'p':
      noiseHit(ctx, out, t, 0.13 * level, 64, true, [9, 4, 1, 0], 1, pan);
      break;
    case 'q':
      triDrop(ctx, out, t, 0.7 * level, [175, 156, 139, 124, 110, 98, 87], pan);
      break;
    case 'fill': {
      const top = 262 * Math.pow(0.86, Math.max(0, step - 10));
      triDrop(ctx, out, t, 0.75 * level, [top, top * 0.89, top * 0.79, top * 0.71, top * 0.63, top * 0.56], pan);
      break;
    }
    case 'crash':
      noiseHit(ctx, out, t, 0.22 * level, 16, false, [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], 4, 0);
      break;
  }
}

/* -------------------------------------------------------------------------
 * Station wiring
 * ----------------------------------------------------------------------- */

export const CHIP_VOICES: StationVoices = {
  drum: playChipDrum,
  bass: (ctx, out, midi, time, dur, vel) => playTriBass(ctx, out, midi, time, dur, vel),
  chord: playChipChord,
  vocal: playChipHarmony,
  sparkle: (ctx, out, voicing, time, I, chance, chip) => {
    if (chance(0.006 + I * 0.012)) playSparkle(ctx, out, voicing, time, chip);
  },
};

/** Noise-channel groove: 8th-note hiss hats, triangle kick, metallic short-mode ticks; 16ths only at the peak. */
export const CHIP_GRID: DrumGrid = [
  { h: 'o...o...o...o...' },
  { k: 'X.......x.......', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
  { k: ['X.....x.x.......', 'X.......x..x....'], s: '....X.......X...', h: 'x.o.x.o.x.o.x.o.', p: '..............o.' },
  {
    k: ['X.....x.x...x...', 'X..x....x..x....'], s: ['....X.......X..-', '....X..-....X...'],
    h: 'x-o-x-o-x-o-x-o-', o: ['..............o.', '......o.......o.'], p: '..o.......o.....', q: ['................', '............x.x.'],
  },
];
