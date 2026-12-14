import { addMode, filterInPlace, noiseGen, playBrushSnare, playFeltKick, playGanzaShaker } from '../acoustic';
import type { Intensities, SectionType } from '../arrangement';
import type { Mix } from '../effects';
import { playVocalChop, StationVoice as Voice, type NoiseBuffers, type SampleBank } from '../instruments';
import { SeededRng } from '../prng';
import { midiToFreq, type ChordStep } from '../theory';
import type { DipLoFiConfig } from '../../state';

/**
 * PCS Packout ("Last Night at Post"): one steel-string guitar in a half-packed house, and a few
 * friends who drop by to help (procedural, no samples).
 *
 * The station plays every part itself (StyleSpec.combo) and plans each bar on its downbeat.
 *
 *  - The guitar is fingerpicked: an alternating thumb bass (palm-muted in the grooves, ringing in
 *    the intro and outro) under fingers on the off-beats, with the tune on the top strings. Chord
 *    shapes are worked out on a real six-string fretboard in standard tuning, preferring open
 *    strings, so the drones ring through the changes. One voice per string: a new note on a string
 *    stops the one before. Hammer-ons, slides, a fret squeak on the bigger shifts, and natural
 *    harmonics at the ends of sections.
 *  - Harmony: major keys with borrowed chords (the minor iv, the flat seven), sus and add9 colours.
 *  - Supporting cast, sparse and rotating per chapter: a second guitar (soft strums, or a capo'd
 *    arpeggio high up the neck), an upright or a soft electric bass, a cajón or brushes with a
 *    shaker, and a guest for the tune in the peaks: a cello, a reed (harmonica-like), or a
 *    glockenspiel from the kids' room.
 *  - Form: one guitar alone, the band joins, a lift, a "box count" breakdown (knuckles knocking on
 *    a cardboard box, harmonics, the glockenspiel, a roll of tape somewhere), the peak, and the
 *    guitar alone again.
 *  - Room: an empty house, a little roomy: a set of early reflections before the shared reverb.
 *
 * Guitar and bass strings are rendered once per audio context (a two-polarisation plucked string
 * with a body), in idle moments, ahead of need (see `warmAll`). Everything else is oscillators
 * and the shared noise buffers.
 */

type Ctx = BaseAudioContext;

/** What the sequencer hands the station's combo hook on every 16th (only the downbeat is used). */
export interface PackoutStep {
  ctx: Ctx;
  mix: Mix;
  buffers: NoiseBuffers;
  bank: SampleBank;
  cfg: DipLoFiConfig;
  time: number;
  six: number;
  step: number;
  absBar: number;
  chapterIndex: number;
  I: Intensities;
  tier: number;
  chord: ChordStep;
  nextChord: ChordStep;
  section: SectionType;
  barInSection: number;
  sectionBars: number;
  barInPhrase: number;
  phraseBars: number;
  seeds: { chords: string; drums: string; melody: string };
  mem: Record<string, unknown>;
  /** Handover Note: 1 untouched, falling to 0 in the last half-minute of a sprint. */
  handover?: number;
}

/* =========================================================================
 * Small helpers
 * ========================================================================= */

const pc = (m: number): number => ((m % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const jitter = (amount: number): number => 1 + (Math.random() - 0.5) * 2 * amount;

function peakOf(out: Float32Array, upTo = out.length): number {
  let peak = 1e-9;
  for (let i = 0; i < Math.min(upTo, out.length); i++) peak = Math.max(peak, Math.abs(out[i]));
  return peak;
}

function scaleBy(out: Float32Array, k: number): void {
  for (let i = 0; i < out.length; i++) out[i] *= k;
}

/** Raised-cosine fade-in over `sec` and a linear fade-out over the last `tail` seconds. */
function edges(out: Float32Array, sr: number, sec: number, tail: number): void {
  const a = Math.max(1, Math.floor(sr * sec));
  for (let i = 0; i < Math.min(a, out.length); i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  const z = Math.floor(sr * tail);
  for (let i = Math.max(0, out.length - z); i < out.length; i++) out[i] *= (out.length - i) / z;
}

function filt(ctx: Ctx, type: BiquadFilterType, hz: number, q = 0.707, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  if (gain) f.gain.value = gain;
  return f;
}

/** A slice of one of the shared noise buffers, from a random offset. */
function noiseSrc(v: Voice, ctx: Ctx, buffer: AudioBuffer, time: number, seconds: number): AudioBufferSourceNode {
  const s = v.src(ctx.createBufferSource());
  s.buffer = buffer;
  s.start(time, Math.random() * Math.max(0, buffer.duration - seconds - 0.05));
  s.stop(time + seconds + 0.02);
  return s;
}

/* =========================================================================
 * String buffers, rendered ahead of need in idle moments
 * ========================================================================= */

interface StringCache {
  bufs: Map<string, AudioBuffer>;
  queue: string[];
  busy: boolean;
}
const CACHE = new WeakMap<Ctx, StringCache>();

function cacheOf(ctx: Ctx): StringCache {
  let c = CACHE.get(ctx);
  if (!c) CACHE.set(ctx, (c = { bufs: new Map(), queue: [], busy: false }));
  return c;
}

const isLive = (ctx: Ctx): boolean => typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && ctx instanceof AudioContext;

/** Guitar strings every two semitones, E2 to B5; bass strings every two semitones, E1 to D3. */
const GUITAR_LO = 40;
const GUITAR_HI = 84;
const BASS_LO = 28;
const BASS_HI = 50;
const gBase = (midi: number): number => clamp(Math.round(midi / 2) * 2, GUITAR_LO, GUITAR_HI);
const bBase = (midi: number): number => clamp(Math.round(midi / 2) * 2, BASS_LO, BASS_HI);

/**
 * Steel string: a plucked string (Karplus-Strong) in two polarisations, the second a hair sharp and
 * dying sooner, so the note blooms and shimmers. A flesh pluck (a rounded shape, not a pick), the
 * loop losing its highs faster on the low strings, then the body: air cavity, top plate, a little
 * sparkle, and the knock of the wood.
 */
function renderGuitar(ctx: Ctx, base: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const f0 = midiToFreq(base);
  const seconds = clamp(3.4 - (base - 40) * 0.036, 1.9, 3.4);
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const rnd = noiseGen(base * 977 + 31);
  const t60 = clamp(6.5 * Math.sqrt(110 / f0), 2.2, 7);
  const blend = clamp(0.3 * Math.pow(110 / f0, 0.45), 0.08, 0.34);
  const pols: Array<[number, number, number]> = [[1, t60, 0.74], [Math.pow(2, 1.2 / 1200), t60 * 0.55, 0.26]];
  for (const [mult, T, amp] of pols) {
    const f = f0 * mult;
    const period = sr / f;
    let n = Math.floor(period - blend);
    let frac = period - blend - n;
    if (frac < 0.12) {
      n -= 1;
      frac += 1;
    }
    n = Math.max(2, n);
    const c = (1 - frac) / (1 + frac);
    const g = Math.pow(10, -3 / (f * T));
    const line = new Float32Array(n);
    const pk = Math.max(1, Math.floor(n * 0.17));
    for (let i = 0; i < n; i++) line[i] = (i < pk ? i / pk : (n - i) / (n - pk)) * 0.9 + rnd() * 0.28;
    // Fingertip, not a pick: smooth the shape twice.
    for (let pass = 0; pass < 2; pass++) {
      let lp = line[n - 1];
      for (let i = 0; i < n; i++) {
        lp += 0.55 * (line[i] - lp);
        line[i] = lp;
      }
    }
    let mean = 0;
    for (let i = 0; i < n; i++) mean += line[i];
    mean /= n;
    for (let i = 0; i < n; i++) line[i] -= mean;
    let idx = 0, prev = 0, apX = 0, apY = 0;
    for (let i = 0; i < len; i++) {
      const x = line[idx];
      const lowp = g * ((1 - blend) * x + blend * prev);
      prev = x;
      const ap = c * lowp + apX - c * apY;
      apX = lowp;
      apY = ap;
      line[idx] = ap;
      out[i] += x * amp;
      if (++idx >= n) idx = 0;
    }
  }
  filterInPlace(out, sr, 'hp', 72, 0.7);
  filterInPlace(out, sr, 'peak', 102, 2.0, 4.2);
  filterInPlace(out, sr, 'peak', 210, 1.6, 2.6);
  filterInPlace(out, sr, 'peak', 520, 1.1, -2);
  filterInPlace(out, sr, 'peak', 2700, 0.9, 2.2);
  filterInPlace(out, sr, 'lp', 7600, 0.6);
  // The flesh on the string, and the knock of the top.
  const flesh = new Float32Array(Math.floor(sr * 0.012));
  for (let i = 0; i < flesh.length; i++) flesh[i] = rnd() * Math.exp(-i / (sr * 0.0022));
  filterInPlace(flesh, sr, 'bp', 2300, 0.9);
  for (let i = 0; i < flesh.length; i++) out[i] += flesh[i] * 0.07;
  addMode(out, sr, 113, 0.05, 0.07, 0.3);
  addMode(out, sr, 231, 0.03, 0.05, 1.1);
  edges(out, sr, 0.0012, 0.14);
  scaleBy(out, 0.9 / peakOf(out, Math.floor(sr * 0.25)));
  return buf;
}

/**
 * Bass string, additive: the partials of a finger pluck with their own decays. 'upright' has the
 * wood (body modes and a thump); 'electric' is a soft, rolled-off fingered bass with a longer ring.
 */
function renderBass(ctx: Ctx, base: number, upright: boolean): AudioBuffer {
  const sr = ctx.sampleRate;
  const f0 = midiToFreq(base);
  const len = Math.floor(sr * 2.0);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const pluckAt = upright ? 0.21 : 0.26;
  const tau0 = (upright ? 0.95 : 1.5) * Math.pow(55 / f0, 0.2);
  const top = upright ? 14 : 9;
  for (let k = 1; k <= top && k * f0 < (upright ? 2400 : 1500); k++) {
    const a = (Math.abs(Math.sin(Math.PI * k * pluckAt)) / Math.pow(k, upright ? 1.0 : 1.25)) * (k === 1 ? 1.15 : 1);
    const fk = k * f0 * Math.sqrt(1 + 0.00018 * k * k);
    addMode(out, sr, fk, a * 0.8, tau0 / (1 + (upright ? 0.7 : 0.42) * (k - 1)), k * 2.39);
  }
  const rnd = noiseGen(base * 131 + (upright ? 17 : 29));
  const thump = new Float32Array(Math.floor(sr * 0.035));
  for (let i = 0; i < thump.length; i++) thump[i] = rnd() * Math.sin((Math.PI * i) / thump.length) * (1 - i / thump.length);
  filterInPlace(thump, sr, 'lp', upright ? 280 : 200, 0.7);
  for (let i = 0; i < thump.length; i++) out[i] += thump[i] * (upright ? 2.2 : 1.1);
  if (upright) {
    for (const [bf, ba, bt] of [[98, 0.1, 0.12], [146, 0.07, 0.09], [221, 0.05, 0.06]] as const) addMode(out, sr, bf, ba, bt, bf * 0.01);
  }
  edges(out, sr, upright ? 0.0025 : 0.004, 0.1);
  scaleBy(out, 0.9 / peakOf(out, Math.floor(sr * 0.3)));
  return buf;
}

function renderKey(ctx: Ctx, key: string): AudioBuffer {
  const [kind, a, b] = key.split(':');
  if (kind === 'g') return renderGuitar(ctx, Number(a));
  return renderBass(ctx, Number(b), a === 'u');
}

/** Renders queued buffers in idle moments, a few milliseconds' worth (at least one) per moment. */
function runQueue(ctx: Ctx, c: StringCache): void {
  if (c.busy) return;
  c.busy = true;
  type Deadline = { timeRemaining(): number; didTimeout?: boolean };
  type Idle = (cb: (d: Deadline) => void, o?: { timeout: number }) => number;
  const idle = (window as Window & { requestIdleCallback?: Idle }).requestIdleCallback;
  const next = (): void => {
    if (idle) idle(work, { timeout: 150 });
    else window.setTimeout(() => work(null), 16);
  };
  const work = (deadline: Deadline | null): void => {
    const t0 = performance.now();
    for (;;) {
      const key = c.queue.shift();
      if (!key) {
        c.busy = false;
        return;
      }
      if (!c.bufs.has(key)) c.bufs.set(key, renderKey(ctx, key));
      if (performance.now() - t0 > 8 || (deadline && !deadline.didTimeout && deadline.timeRemaining() < 3)) break;
    }
    next();
  };
  next();
}

/** Asks for buffers ahead of need (live contexts only; offline renders make them on first use). */
function want(ctx: Ctx, keys: string[], front = false): void {
  if (!isLive(ctx)) return;
  const c = cacheOf(ctx);
  const missing = keys.filter((k) => !c.bufs.has(k));
  if (!missing.length) return;
  const rest = c.queue.filter((k) => !missing.includes(k));
  c.queue = front ? [...missing, ...rest] : [...rest, ...missing];
  runQueue(ctx, c);
}

/**
 * True while this station still has strings to render in the background (or has not started on
 * them): the engine schedules further ahead meanwhile.
 */
export function packoutRendering(ctx: Ctx): boolean {
  const c = CACHE.get(ctx);
  return !c || c.queue.length > 0 || !c.bufs.has(`g:${GUITAR_HI}`);
}

/** Every guitar string and the chapter's bass, queued for idle rendering. */
function warmAll(ctx: Ctx, upright: boolean): void {
  const keys: string[] = [];
  for (let m = GUITAR_LO; m <= GUITAR_HI; m += 2) keys.push(`g:${m}`);
  for (let m = BASS_LO; m <= BASS_HI; m += 2) keys.push(`b:${upright ? 'u' : 'e'}:${m}`);
  want(ctx, keys);
}

/**
 * A buffer for this pitch and the playback rate that tunes it. On a live context nothing is ever
 * rendered here: a string that is not rendered yet borrows the nearest one that is (a few semitones
 * away at most), and with nothing near (the first moments of play) the caller plays a light
 * oscillator pluck instead. Offline renders (the audit) make the buffer on first use.
 */
function stringBuffer(ctx: Ctx, key: string, base: number, midi: number, spacing: (m: number) => string): { buffer: AudioBuffer; rate: number } | null {
  const c = cacheOf(ctx);
  const have = c.bufs.get(key);
  if (have) return { buffer: have, rate: Math.pow(2, (midi - base) / 12) };
  if (isLive(ctx)) {
    want(ctx, [key], true);
    for (const d of [2, -2, 4, -4, 6, -6]) {
      const near = c.bufs.get(spacing(base + d));
      if (near) return { buffer: near, rate: Math.pow(2, (midi - base - d) / 12) };
    }
    return null;
  }
  const b = renderKey(ctx, key);
  c.bufs.set(key, b);
  return { buffer: b, rate: Math.pow(2, (midi - base) / 12) };
}

const guitarBuffer = (ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } | null => {
  const base = gBase(midi);
  return stringBuffer(ctx, `g:${base}`, base, midi, (m) => `g:${clamp(m, GUITAR_LO, GUITAR_HI)}`);
};

const bassBuffer = (ctx: Ctx, midi: number, upright: boolean): { buffer: AudioBuffer; rate: number } | null => {
  const base = bBase(midi);
  const t = upright ? 'u' : 'e';
  return stringBuffer(ctx, `b:${t}:${base}`, base, midi, (m) => `b:${t}:${clamp(m, BASS_LO, BASS_HI)}`);
};

/* =========================================================================
 * The fretboard: chord shapes on six strings in standard tuning
 * ========================================================================= */

/** Open strings, low E to high E. */
const OPEN = [40, 45, 50, 55, 59, 64];

interface Shape {
  /** MIDI note per string (null = not played). */
  notes: Array<number | null>;
  /** Thumb strings: root, the alternate, and the root's partner for beat three. */
  bass: number;
  alt: number;
  bass2: number;
  /** Finger strings (from the G string up), low to high. */
  fingers: number[];
  pos: number;
}

const SHAPES = new Map<string, Shape>();

/** The chord's third as an interval above the root (0 when it is a sus or power chord). */
function thirdOf(chord: ChordStep): number {
  if (chord.pcs.includes(pc(chord.rootPc + 4))) return 4;
  if (chord.pcs.includes(pc(chord.rootPc + 3))) return 3;
  return 0;
}

/**
 * Finds a playable shape: the root in the bass, the third covered, open strings wherever they are
 * chord tones or the ninth (that is the drone), at most four fretted notes inside a four-fret span.
 * `high` asks for a shape up the neck (the capo'd second guitar).
 */
function shapeFor(chord: ChordStep, high = false): Shape {
  const id = `${chord.label}:${high ? 1 : 0}`;
  const known = SHAPES.get(id);
  if (known) return known;
  const root = chord.rootPc;
  const third = thirdOf(chord);
  const allowed = new Set([...chord.pcs, pc(root + 2)]);
  const weight = (p: number): number => {
    const iv = pc(p - root);
    if (third && iv === third) return 3;
    if (iv === 10 || iv === 11 || iv === 9) return chord.pcs.includes(p) ? 2 : 0.6;
    if (iv === 7) return 1.1;
    if (iv === 0) return 1;
    if (iv === 2) return chord.pcs.includes(p) ? 1.6 : 1.1;
    return chord.pcs.includes(p) ? 1.4 : 0;
  };
  let best: Shape | null = null;
  let bestScore = -1e9;
  for (const pos of high ? [5, 7, 4, 9] : [0, 2, 3, 4, 5, 7]) {
    const lo = pos === 0 ? 1 : pos;
    const hi = pos === 0 ? 3 : pos + 3;
    const frets = (): number[] => {
      const out = high ? [] : [0];
      for (let f = lo; f <= hi; f++) out.push(f);
      return out;
    };
    // Root in the bass on string 6, 5 or 4.
    let bassStr = -1;
    let bassNote = 0;
    for (let s = 0; s <= 2 && bassStr < 0; s++) {
      for (const f of frets()) {
        if (pc(OPEN[s] + f) === root) {
          bassStr = s;
          bassNote = OPEN[s] + f;
          break;
        }
      }
    }
    if (bassStr < 0) continue;
    const notes: Array<number | null> = OPEN.map(() => null);
    notes[bassStr] = bassNote;
    let score = 0;
    let fretted = bassNote > OPEN[bassStr] ? 1 : 0;
    let open = bassNote === OPEN[bassStr] ? 1 : 0;
    for (let s = bassStr + 1; s < 6; s++) {
      let pick: number | null = null;
      let pickScore = -1e9;
      for (const f of frets()) {
        const m = OPEN[s] + f;
        if (!allowed.has(pc(m))) continue;
        let sc = weight(pc(m));
        if (f === 0) sc += pos === 0 ? 0.5 : 1.3;
        if (notes.includes(m)) sc -= 2.2;
        if (pc(m) === root && s < 3) sc -= 0.3;
        if (sc > pickScore) {
          pickScore = sc;
          pick = m;
        }
      }
      if (pick === null) {
        if (s < 5) score -= 2;
        continue;
      }
      notes[s] = pick;
      score += pickScore;
      if (pick === OPEN[s]) open++;
      else fretted++;
    }
    const pcsIn = notes.filter((m): m is number => m !== null).map(pc);
    if (third && !pcsIn.includes(pc(root + third))) score -= 4;
    if (fretted > 4) score -= (fretted - 4) * 2.5;
    score += open * (high ? 0.4 : 0.7) - pos * 0.22;
    if (score > bestScore) {
      // Thumb: the root, then the next string up that holds the fifth (or the third) as the alternate.
      let alt = bassStr + 1;
      for (const s of [bassStr + 2, bassStr + 1]) {
        if (s <= 3 && notes[s] !== null && pc(notes[s]! - root) === 7) alt = s;
      }
      if (alt > 3 || notes[alt] === null) alt = Math.min(3, bassStr + 1);
      const bass2 = bassStr === 0 && notes[1] !== null && alt !== 1 ? 1 : bassStr;
      const fingers = [3, 4, 5].filter((s) => s !== alt && notes[s] !== null);
      bestScore = score;
      best = { notes, bass: bassStr, alt, bass2, fingers, pos };
    }
  }
  if (!best) {
    // Fallback: the chord's own voicing on the top strings, the root on the A string.
    const notes: Array<number | null> = OPEN.map(() => null);
    notes[1] = 45 + pc(root - 9);
    const v = chord.voicing.slice(-3);
    v.forEach((m, i) => (notes[3 + i] = clamp(m, 55 + i * 4, 76)));
    best = { notes, bass: 1, alt: 3, bass2: 1, fingers: [4, 5], pos: 5 };
  }
  if (SHAPES.size > 400) SHAPES.clear();
  SHAPES.set(id, best);
  return best;
}

/* =========================================================================
 * The room: an empty house, half packed
 * ========================================================================= */

const ROOMS = new WeakMap<AudioNode, AudioNode>();

/** Input for `out` that passes the note dry and adds the house's early reflections. */
function room(ctx: Ctx, out: AudioNode, amount: number): AudioNode {
  const known = ROOMS.get(out);
  if (known) return known;
  const input = ctx.createGain();
  input.connect(out);
  const hp = filt(ctx, 'highpass', 180);
  const lp = filt(ctx, 'lowpass', 4300, 0.5);
  input.connect(hp);
  hp.connect(lp);
  // Bare walls, a bare floor, a ceiling: 9 to 48 ms, alternating sides, and one late slap across the room.
  const taps: Array<[number, number, number]> = [
    [0.0093, 0.3, -0.5], [0.0141, 0.26, 0.55], [0.0197, 0.21, -0.25], [0.0263, 0.18, 0.42],
    [0.0347, 0.14, -0.6], [0.0478, 0.11, 0.6], [0.0712, 0.07, -0.1],
  ];
  for (const [t, g, p] of taps) {
    const d = ctx.createDelay(0.1);
    d.delayTime.value = t;
    const gn = ctx.createGain();
    gn.gain.value = g * amount;
    const pan = ctx.createStereoPanner();
    pan.pan.value = p;
    lp.connect(d);
    d.connect(gn);
    gn.connect(pan);
    pan.connect(out);
  }
  ROOMS.set(out, input);
  return input;
}

const HUMS = new WeakMap<AudioNode, AudioNode>();

/** The humming comes from the next room: a soft low-pass in front of the vocals. */
function humOut(ctx: Ctx, out: AudioNode): AudioNode {
  const known = HUMS.get(out);
  if (known) return known;
  const lp = filt(ctx, 'lowpass', 1700, 0.5);
  lp.connect(out);
  HUMS.set(out, lp);
  return lp;
}

/* =========================================================================
 * Guitar voices
 * ========================================================================= */

interface Ring {
  amp: GainNode;
  src: AudioBufferSourceNode;
  end: number;
}

interface StringOpts {
  /** How long the note rings before it is let go (seconds). */
  ring?: number;
  /** Palm-muted. */
  damp?: boolean;
  /** 0..1 tone (fingers on the string's sweet spot vs near the bridge). */
  bright?: number;
  pan?: number;
  /** Hammer on (or pull off) to this pitch after `hammerAt` seconds. */
  hammerTo?: number;
  hammerAt?: number;
  /** Slide in from this pitch over `slideDur` seconds. */
  slideFrom?: number;
  slideDur?: number;
}

/**
 * Stand-in for a string whose buffer is still being rendered (only the first moments after play
 * starts): a triangle and its octave under a closing lowpass, no buffers involved.
 */
function playPluckFallback(ctx: Ctx, out: AudioNode, midi: number, t: number, vel: number, ring: number, bass: boolean, pan = 0): void {
  const v = new Voice(ctx);
  const f = midiToFreq(midi);
  const lp = filt(ctx, 'lowpass', bass ? 900 : 3200, 0.6);
  lp.frequency.setValueAtTime(bass ? 900 : 1600 + vel * 2600, t);
  lp.frequency.setTargetAtTime(bass ? 260 : 700, t + 0.005, bass ? 0.25 : 0.18);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime((bass ? 0.5 : 0.22) * vel, t + 0.003);
  a.gain.setTargetAtTime(0.0001, t + 0.01, Math.max(0.12, ring * 0.35));
  const stop = t + Math.max(0.12, ring * 0.35) * 6;
  for (const [mult, type, g] of [[1, 'triangle', 1], [2, 'sine', bass ? 0.2 : 0.35]] as const) {
    const o = v.src(ctx.createOscillator());
    o.type = type;
    o.frequency.value = f * mult;
    const og = ctx.createGain();
    og.gain.value = g;
    o.connect(og).connect(lp);
    o.start(t);
    o.stop(stop);
  }
  lp.connect(a).connect(v.to(out, pan));
}

/** One plucked note on one string; the string's previous note stops where this one starts. */
function playString(ctx: Ctx, out: AudioNode, rings: Map<string, Ring>, ringKey: string, midi: number, t: number, vel: number, o: StringOpts = {}): void {
  if (vel <= 0.005) return;
  const startMidi = o.slideFrom ?? midi;
  const got = guitarBuffer(ctx, startMidi);
  if (!got) {
    playPluckFallback(ctx, out, midi, t, vel, o.damp ? 0.2 : o.ring ?? 2.5, false, o.pan ?? 0);
    return;
  }
  const prev = rings.get(ringKey);
  if (prev && prev.end > t) {
    prev.amp.gain.setTargetAtTime(0, t, 0.012);
    prev.src.stop(t + 0.09);
    prev.end = t;
  }
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = got.buffer;
  const rate = got.rate * jitter(0.0012);
  src.playbackRate.setValueAtTime(rate, t);
  if (o.slideFrom !== undefined && o.slideFrom !== midi) {
    const to = rate * Math.pow(2, (midi - o.slideFrom) / 12);
    const sd = o.slideDur ?? 0.09;
    src.playbackRate.setValueAtTime(rate, t + 0.025);
    src.playbackRate.linearRampToValueAtTime(to, t + 0.025 + sd);
  }
  const bright = clamp(o.bright ?? 0.55, 0, 1);
  const lp = filt(ctx, 'lowpass', o.damp ? 1000 + vel * 900 : (2300 + vel * vel * 5600) * (0.6 + bright * 0.8), 0.5); // steel strings: some sparkle on top
  const amp = ctx.createGain();
  const level = 0.5 * vel * jitter(0.06);
  amp.gain.setValueAtTime(level, t);
  if (o.hammerTo !== undefined) {
    const ht = t + (o.hammerAt ?? 0.08);
    src.playbackRate.setValueAtTime(rate * Math.pow(2, (o.hammerTo - startMidi) / 12), ht);
    amp.gain.setValueAtTime(level * 0.9, ht);
    lp.frequency.setValueAtTime(lp.frequency.value * 1.25, ht);
    lp.frequency.setTargetAtTime(lp.frequency.value, ht + 0.01, 0.08);
  }
  const ring = o.damp ? Math.min(o.ring ?? 0.2, 0.22) : o.ring ?? 2.5;
  const maxLen = got.buffer.duration / Math.max(rate, rate * Math.pow(2, ((o.hammerTo ?? midi) - startMidi) / 12)) - 0.02;
  amp.gain.setTargetAtTime(0.0001, t + ring, o.damp ? 0.035 : 0.22);
  const end = Math.min(t + ring + (o.damp ? 0.2 : 1.2), t + maxLen);
  src.connect(lp).connect(amp).connect(v.to(out, o.pan ?? 0));
  src.start(t);
  src.stop(end);
  rings.set(ringKey, { amp, src, end });
}

/** Natural harmonic: a pure, glassy note that rings long (the string touched over a fret wire). */
function playHarmonic(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  for (const [mult, g, tau] of [[1, 1, 1.4], [2, 0.12, 0.5], [3, 0.04, 0.25]] as const) {
    const o = v.src(ctx.createOscillator());
    o.frequency.value = f * mult;
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(0.16 * vel * g, t + 0.004);
    a.gain.setTargetAtTime(0.0001, t + 0.01, tau);
    o.connect(a).connect(dest);
    o.start(t);
    o.stop(t + tau * 6);
  }
  const tick = noiseSrc(v, ctx, buffers.white, t, 0.02);
  const bp = filt(ctx, 'bandpass', 3200, 1.2);
  const ta = ctx.createGain();
  ta.gain.setValueAtTime(0.025 * vel, t);
  ta.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
  tick.connect(bp).connect(ta).connect(dest);
}

/** A wound string under a sliding finger: a short, quiet squeak. */
function playSqueak(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, pan: number): void {
  const v = new Voice(ctx);
  const src = noiseSrc(v, ctx, buffers.white, t, 0.16);
  const bp = filt(ctx, 'bandpass', 1300, 7);
  bp.frequency.setValueAtTime(1300, t);
  bp.frequency.exponentialRampToValueAtTime(2900, t + 0.12);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(level, t + 0.03);
  a.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  src.connect(bp).connect(a).connect(v.to(out, pan));
}

/* =========================================================================
 * Bass
 * ========================================================================= */

function playBass(ctx: Ctx, out: AudioNode, rings: Map<string, Ring>, midi: number, t: number, dur: number, vel: number, upright: boolean, slideFrom?: number): void {
  if (vel <= 0.005) return;
  const got = bassBuffer(ctx, midi, upright);
  if (!got) {
    playPluckFallback(ctx, out, midi, t, vel, dur, true);
    return;
  }
  const prev = rings.get('bass');
  if (prev && prev.end > t) {
    prev.amp.gain.setTargetAtTime(0, t, 0.015);
    prev.src.stop(t + 0.1);
    prev.end = t;
  }
  const v = new Voice(ctx);
  const src = v.src(ctx.createBufferSource());
  src.buffer = got.buffer;
  if (slideFrom !== undefined && slideFrom !== midi) {
    src.playbackRate.setValueAtTime(got.rate * Math.pow(2, clamp(slideFrom - midi, -3, 3) / 12), t);
    src.playbackRate.setTargetAtTime(got.rate, t + 0.02, 0.035);
  } else src.playbackRate.value = got.rate;
  const lp = filt(ctx, 'lowpass', (upright ? 750 : 600) + vel * (upright ? 1000 : 700), 0.55);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(1.2 * vel * jitter(0.05), t);
  amp.gain.setTargetAtTime(0.0001, t + Math.max(0.08, dur), upright ? 0.06 : 0.09);
  const end = Math.min(t + dur + 0.45, t + got.buffer.duration / got.rate - 0.02);
  src.connect(lp).connect(amp).connect(v.to(out));
  src.start(t);
  src.stop(end);
  rings.set('bass', { amp, src, end });
}

/* =========================================================================
 * Guests: cello, reed, glockenspiel; and the humming from the next room
 * ========================================================================= */

const WAVES = new WeakMap<Ctx, Map<string, PeriodicWave>>();

function wave(ctx: Ctx, id: 'bow' | 'reed'): PeriodicWave {
  let m = WAVES.get(ctx);
  if (!m) WAVES.set(ctx, (m = new Map()));
  let w = m.get(id);
  if (w) return w;
  const K = id === 'bow' ? 26 : 18;
  const re = new Float32Array(K + 1);
  const im = new Float32Array(K + 1);
  for (let k = 1; k <= K; k++) {
    const a = id === 'bow'
      ? Math.pow(k, -1.05) * Math.exp(-k / 20) * (1 - 0.18 * Math.sin(k * 1.3))
      : (k <= 5 ? Math.pow(k, -0.55) : Math.pow(5, -0.55) * Math.pow(k / 5, -1.9)) * (k % 2 === 0 ? 0.78 : 1);
    const ph = k * k * 0.37;
    re[k] = a * Math.cos(ph);
    im[k] = a * Math.sin(ph);
  }
  w = ctx.createPeriodicWave(re, im);
  m.set(id, w);
  return w;
}

/** Solo cello: a bowed spectrum through body formants, a slow bow, and vibrato that arrives late. */
function playCello(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, dur: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  const atk = clamp(dur * 0.3, 0.12, 0.32);
  const end = t + dur;
  const body = filt(ctx, 'highpass', 65);
  const f1 = filt(ctx, 'peaking', 260, 1.4, 5);
  const f2 = filt(ctx, 'peaking', 1150, 1.3, 3.5);
  const lp = filt(ctx, 'lowpass', 2600 + vel * 1400, 0.6);
  body.connect(f1).connect(f2).connect(lp);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.linearRampToValueAtTime(0.19 * vel, t + atk);
  amp.gain.setValueAtTime(0.19 * vel, Math.max(t + atk, end - 0.05));
  amp.gain.setTargetAtTime(0.0001, end, 0.12);
  lp.connect(amp).connect(dest);
  const vib = v.src(ctx.createOscillator());
  vib.frequency.value = 5.1 * jitter(0.06);
  const vd = ctx.createGain();
  vd.gain.setValueAtTime(0, t);
  vd.gain.setValueAtTime(0, t + 0.22);
  vd.gain.linearRampToValueAtTime(11, t + 0.6);
  vib.connect(vd);
  for (const cents of [-3, 4]) {
    const o = v.src(ctx.createOscillator());
    o.setPeriodicWave(wave(ctx, 'bow'));
    o.frequency.value = f;
    o.detune.value = cents;
    vd.connect(o.detune);
    const g = ctx.createGain();
    g.gain.value = 0.5;
    o.connect(g).connect(body);
    o.start(t);
    o.stop(end + 0.7);
  }
  vib.start(t);
  vib.stop(end + 0.7);
  // Rosin.
  const hiss = noiseSrc(v, ctx, buffers.pink, t, dur + 0.3);
  const hb = filt(ctx, 'bandpass', 2400, 1.1);
  const ha = ctx.createGain();
  ha.gain.setValueAtTime(0.0001, t);
  ha.gain.linearRampToValueAtTime(0.012 * vel, t + atk * 0.6);
  ha.gain.setTargetAtTime(0.0001, end, 0.1);
  hiss.connect(hb).connect(ha).connect(dest);
}

/** A free-reed melody (harmonica-like): a rich reed spectrum, a scoop into the note, breath, hand tremolo on long notes. */
function playReed(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, dur: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  const end = t + dur;
  const o = v.src(ctx.createOscillator());
  o.setPeriodicWave(wave(ctx, 'reed'));
  o.frequency.setValueAtTime(f * Math.pow(2, -38 / 1200), t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.075);
  const nasal = filt(ctx, 'peaking', 1500, 1.6, 4.5);
  const lp = filt(ctx, 'lowpass', 3000 + vel * 1500, 0.6);
  const hp = filt(ctx, 'highpass', 220);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.linearRampToValueAtTime(0.13 * vel, t + 0.045);
  amp.gain.setValueAtTime(0.13 * vel, Math.max(t + 0.05, end - 0.04));
  amp.gain.setTargetAtTime(0.0001, end, 0.07);
  o.connect(hp).connect(nasal).connect(lp).connect(amp);
  if (dur > 0.6) {
    // Cupped hands, slowly.
    const trem = ctx.createGain();
    trem.gain.value = 1;
    const l = v.src(ctx.createOscillator());
    l.frequency.value = 5.2;
    const ld = ctx.createGain();
    ld.gain.setValueAtTime(0, t);
    ld.gain.setValueAtTime(0, t + 0.3);
    ld.gain.linearRampToValueAtTime(0.16, t + 0.7);
    l.connect(ld).connect(trem.gain);
    l.start(t);
    l.stop(end + 0.4);
    amp.connect(trem).connect(dest);
  } else amp.connect(dest);
  o.start(t);
  o.stop(end + 0.4);
  const air = noiseSrc(v, ctx, buffers.pink, t, dur + 0.2);
  const ab = filt(ctx, 'bandpass', 1800, 1.4);
  const aa = ctx.createGain();
  aa.gain.setValueAtTime(0.0001, t);
  aa.gain.linearRampToValueAtTime(0.014 * vel, t + 0.03);
  aa.gain.setTargetAtTime(0.0001, end, 0.06);
  air.connect(ab).connect(aa).connect(dest);
}

/** Glockenspiel from the kids' room: a free steel bar (partials at 1, 2.76, 5.40) and a light mallet. */
function playGlock(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, t: number, vel: number, pan: number): void {
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const f = midiToFreq(midi);
  for (const [mult, g, tau] of [[1, 1, 0.75], [2.756, 0.22, 0.2], [5.404, 0.06, 0.06]] as const) {
    if (f * mult > 15000) continue;
    const o = v.src(ctx.createOscillator());
    o.frequency.value = f * mult;
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(0.11 * vel * g, t + 0.002);
    a.gain.setTargetAtTime(0.0001, t + 0.004, tau);
    o.connect(a).connect(dest);
    o.start(t);
    o.stop(t + tau * 6);
  }
  const click = noiseSrc(v, ctx, buffers.white, t, 0.01);
  const cb = filt(ctx, 'bandpass', 5200, 1.5);
  const ca = ctx.createGain();
  ca.gain.setValueAtTime(0.02 * vel, t);
  ca.gain.exponentialRampToValueAtTime(0.0001, t + 0.008);
  click.connect(cb).connect(ca).connect(dest);
}

/* =========================================================================
 * Percussion: cajón, a knuckle on a cardboard box, and the shared shaker / brushes / felt kick
 * ========================================================================= */

function playCajon(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, kind: 'bass' | 'slap' | 'ghost', pan: number): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  if (kind === 'bass') {
    const o = v.src(ctx.createOscillator());
    o.frequency.setValueAtTime(96, t);
    o.frequency.exponentialRampToValueAtTime(56, t + 0.05);
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(0.8 * level, t + 0.004);
    a.gain.setTargetAtTime(0.0001, t + 0.02, 0.09);
    o.connect(a).connect(dest);
    o.start(t);
    o.stop(t + 0.6);
    const n = noiseSrc(v, ctx, buffers.white, t, 0.06);
    const nl = filt(ctx, 'lowpass', 420, 0.8);
    const na = ctx.createGain();
    na.gain.setValueAtTime(0.35 * level, t);
    na.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(nl).connect(na).connect(dest);
    return;
  }
  const ghost = kind === 'ghost';
  const n = noiseSrc(v, ctx, buffers.white, t, 0.22);
  const hp = filt(ctx, 'highpass', ghost ? 700 : 950);
  const bp = filt(ctx, 'peaking', 2500, 0.8, 5);
  const lp = filt(ctx, 'lowpass', ghost ? 3200 : 6200, 0.6);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime((ghost ? 0.3 : 0.75) * level, t + 0.002);
  a.gain.setTargetAtTime(0.0001, t + 0.004, ghost ? 0.025 : 0.05);
  n.connect(hp).connect(bp).connect(lp).connect(a).connect(dest);
  // The snare wires behind the front plate.
  const w = noiseSrc(v, ctx, buffers.white, t, 0.22);
  const wb = filt(ctx, 'bandpass', 4300, 1.6);
  const wa = ctx.createGain();
  wa.gain.setValueAtTime(0.0001, t + 0.004);
  wa.gain.linearRampToValueAtTime((ghost ? 0.06 : 0.18) * level, t + 0.012);
  wa.gain.setTargetAtTime(0.0001, t + 0.02, 0.06);
  w.connect(wb).connect(wa).connect(dest);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(230, t);
  o.frequency.exponentialRampToValueAtTime(190, t + 0.04);
  const oa = ctx.createGain();
  oa.gain.setValueAtTime((ghost ? 0.12 : 0.3) * level, t);
  oa.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(oa).connect(dest);
  o.start(t);
  o.stop(t + 0.09);
}

/** A knuckle on a taped cardboard box: dull, papery, with the box's own boom. */
function playBoxKnock(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const v = new Voice(ctx);
  const dest = v.to(out, pan);
  const n = noiseSrc(v, ctx, buffers.white, t, 0.1);
  const bp = filt(ctx, 'bandpass', 340 * jitter(0.05), 2.2);
  const lp = filt(ctx, 'lowpass', 1500, 0.6);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(1.1 * level, t + 0.002);
  a.gain.setTargetAtTime(0.0001, t + 0.004, 0.03);
  n.connect(bp).connect(lp).connect(a).connect(dest);
  const o = v.src(ctx.createOscillator());
  o.frequency.setValueAtTime(150 * jitter(0.04), t);
  o.frequency.exponentialRampToValueAtTime(118, t + 0.06);
  const oa = ctx.createGain();
  oa.gain.setValueAtTime(0.0001, t);
  oa.gain.linearRampToValueAtTime(0.42 * level, t + 0.003);
  oa.gain.setTargetAtTime(0.0001, t + 0.006, 0.04);
  o.connect(oa).connect(dest);
  o.start(t);
  o.stop(t + 0.25);
}

/** Somewhere in the house, a strip of packing tape comes off the roll. */
function playTape(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, t: number, level: number, pan: number): void {
  const v = new Voice(ctx);
  const dur = 0.62;
  const n = noiseSrc(v, ctx, buffers.white, t, dur + 0.05);
  const bp = filt(ctx, 'bandpass', 1500, 1.8);
  bp.frequency.setValueAtTime(1200, t);
  bp.frequency.linearRampToValueAtTime(2300, t + dur);
  const crackle = ctx.createGain();
  crackle.gain.value = 0.55;
  const l = v.src(ctx.createOscillator());
  l.frequency.setValueAtTime(48, t);
  l.frequency.linearRampToValueAtTime(76, t + dur);
  const ld = ctx.createGain();
  ld.gain.value = 0.45;
  l.connect(ld).connect(crackle.gain);
  l.start(t);
  l.stop(t + dur + 0.05);
  const a = ctx.createGain();
  a.gain.setValueAtTime(0.0001, t);
  a.gain.linearRampToValueAtTime(level, t + 0.08);
  a.gain.setValueAtTime(level, t + dur - 0.1);
  a.gain.linearRampToValueAtTime(0.0001, t + dur);
  n.connect(bp).connect(crackle).connect(a).connect(v.to(out, pan));
}

/* =========================================================================
 * The chapter's line-up and tune
 * ========================================================================= */

type Guest = 'cello' | 'reed' | 'glock' | 'guitar';

interface Lineup {
  second: 'strum' | 'capo';
  guest: Guest;
  kit: 'cajon' | 'brushes';
  upright: boolean;
  /** Where the off-beat eighth falls (0.5 straight). */
  lilt: number;
  /** Travis-pattern variant. */
  pick: 0 | 1 | 2;
  palm: boolean;
}

interface Band {
  chapter: number;
  lineup: Lineup;
  rings: Map<string, Ring>;
  lastShape: Shape | null;
}

function band(s: PackoutStep): Band {
  const mem = s.mem as { packout?: Band };
  const b = mem.packout;
  if (b && b.chapter === s.chapterIndex) return b;
  const r = new SeededRng(`${s.seeds.chords}:packout:lineup:${s.chapterIndex}`);
  const rp = new SeededRng(`${s.seeds.melody}:packout:guest:${s.chapterIndex}`);
  const rd = new SeededRng(`${s.seeds.drums}:packout:kit:${s.chapterIndex}`);
  // The first chapter keeps it simple: the guitar keeps its own tune, or the cello sits in.
  const guest: Guest = s.chapterIndex === 0 ? rp.pick(['guitar', 'cello'] as const) : rp.pick(['cello', 'reed', 'glock', 'guitar', 'cello', 'reed'] as const);
  const lineup: Lineup = {
    second: r.chance(0.55) ? 'strum' : 'capo',
    guest,
    kit: rd.chance(0.62) ? 'cajon' : 'brushes',
    upright: r.chance(0.55),
    lilt: rd.range(0.5, 0.555), // the band's swing goes with the Beat (BUG-AUD-05)
    pick: r.pick([0, 1, 2] as const),
    palm: r.chance(0.7),
  };
  const next: Band = { chapter: s.chapterIndex, lineup, rings: b?.rings ?? new Map(), lastShape: b?.lastShape ?? null };
  mem.packout = next;
  warmAll(s.ctx, lineup.upright);
  return next;
}

interface MelNote {
  /** Start, in eighths from the downbeat (fractions are sixteenths). */
  at: number;
  /** Length in eighths. */
  len: number;
  midi: number;
  vel: number;
  /** Played only when the melody intensity is above this. */
  rank: number;
  slide: boolean;
}

/** The notes a tune may use over this chord: its own tones, the ninth, and the sixth (major) or eleventh (minor). */
function chordScale(chord: ChordStep): number[] {
  const r = chord.rootPc;
  const minor = thirdOf(chord) === 3;
  return Array.from(new Set([...chord.pcs, pc(r + 2), pc(r + (minor ? 5 : 9))]));
}

function nearestIn(pcs: number[], near: number, lo: number, hi: number): number {
  let best = clamp(near, lo, hi);
  let bestD = 1e9;
  for (let m = lo; m <= hi; m++) {
    if (!pcs.includes(pc(m))) continue;
    const d = Math.abs(m - near);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

/** Rhythm cells, as [start, length] in eighths. The last two are cadences for a phrase's last bar. */
const CELLS: Array<Array<[number, number]>> = [
  [[0, 2], [2, 1], [3, 1], [4, 4]],
  [[0, 3], [3, 1], [4, 2], [6, 2]],
  [[1, 1], [2, 2], [4, 3], [7, 1]],
  [[0, 4], [4, 2], [6, 2]],
  [[0, 6], [6, 1], [7, 1]],
  [[2, 2], [4, 4]],
  [[0, 2], [2, 2], [4, 2], [6, 2]],
  [[0, 1.5], [1.5, 0.5], [2, 2], [4, 4]],
];
const CADENCES: Array<Array<[number, number]>> = [
  [[0, 2], [2, 6]],
  [[0, 8]],
  [[0, 3], [3, 5]],
];

/**
 * One bar of the tune. Same chapter, same bank, same bar of the phrase: same notes, so a phrase that
 * comes round again is recognisably the tune. A contour (rise to the second bar, settle by the
 * last) keeps bar-to-bar steps small; strong beats take chord tones, weak ones step through the
 * chord's scale; the phrase's last bar is a cadence on a chord tone.
 */
function tuneBar(s: PackoutStep, bankB: boolean): MelNote[] {
  const r = new SeededRng(`${s.seeds.melody}:packout:tune:${s.chapterIndex}:${bankB ? 'B' : 'A'}:${s.barInPhrase}`);
  const bars = Math.max(1, s.phraseBars);
  const i = s.barInPhrase % bars;
  const last = i === bars - 1;
  const contour = [0.45, 0.78, 0.62, 0.32, 0.5, 0.85, 0.66, 0.3];
  const lo = 64;
  const hi = 79;
  // A four-bar phrase sings the contour's first half, then its second on the next pass (MUS-04), so the second
  // time round climbs higher before it settles.
  const step = bars <= 4 ? (Math.floor(s.barInSection / bars) % 2) * 4 + i : i;
  const target = lo + (hi - lo) * (contour[step % 8] + (bankB ? 0.08 : 0));
  const scale = chordScale(s.chord);
  const cell = last ? r.pick(CADENCES) : r.pick(CELLS);
  let cur = Math.round(target + r.range(-2, 2));
  const notes: MelNote[] = [];
  cell.forEach(([at, len], n) => {
    const strong = at % 4 === 0 || n === cell.length - 1;
    let m: number;
    if (strong) {
      m = nearestIn(s.chord.pcs, cur + (n === 0 ? 0 : r.pick([-2, -1, 1, 2])), lo, hi);
    } else {
      const ladder: number[] = [];
      for (let k = lo; k <= hi; k++) if (scale.includes(pc(k))) ladder.push(k);
      let idx = ladder.indexOf(nearestIn(scale, cur, lo, hi));
      const dir = cur < target ? 1 : cur > target + 2 ? -1 : r.chance(0.5) ? 1 : -1;
      idx = clamp(idx + dir * (r.chance(0.22) ? 2 : 1), 0, ladder.length - 1);
      m = ladder[idx];
    }
    const prev = notes[notes.length - 1];
    notes.push({
      at, len, midi: m,
      vel: (strong ? 0.82 : 0.66) * r.range(0.92, 1.05),
      rank: n === 0 || (last && n === cell.length - 1) ? 0 : strong ? 0.25 : r.range(0.35, 0.75),
      slide: !!prev && m - prev.midi >= 2 && r.chance(0.28),
    });
    cur = m;
  });
  return notes;
}

/* =========================================================================
 * Drum lanes (16ths): X accent, x normal, o soft, - ghost
 * ========================================================================= */

const VEL: Record<string, number> = { X: 1, x: 0.78, o: 0.55, '-': 0.3 };

interface Kit {
  b: string;
  s: string;
  g: string;
  q: string;
}

const CAJON: Kit[] = [
  { b: 'X.......o.......', s: '................', g: '................', q: '..o...o...o...o.' },
  { b: 'X.........x.....', s: '....X.......X...', g: '................', q: '..x...x...x...x.' },
  { b: 'X.........x.....', s: '....X.......X...', g: '..-....-..-...-.', q: 'o-x-o-x-o-x-o-x-' },
  { b: 'X.....x...x.....', s: '....X.......X..-', g: '.--.-.-..-.--.-.', q: '-oxo-oxo-oxo-oxo' },
];
const KNOCKS = 'X...x...x...x...';
const KNOCKS_LAST = 'X...x...x.......';

/* =========================================================================
 * The bar
 * ========================================================================= */

/** The station's hook (StyleSpec.combo). Plans and schedules a whole bar on its downbeat. */
export function packoutStep(s: PackoutStep): void {
  if (s.step !== 0) return;
  const b = band(s);
  const L = b.lineup;
  const { ctx, mix, buffers, I } = s;
  const beat = s.six * 4;
  const t0 = Math.max(s.time, 0.004);
  /** Eighths from the downbeat to seconds; off-beat eighths lilt a little. */
  const at = (e: number): number => {
    const bt = Math.floor(e / 2);
    const r = e - bt * 2;
    const frac = r < 1 ? r * L.lilt : L.lilt + (r - 1) * (1 - L.lilt);
    return t0 + beat * (bt + frac);
  };
  const human = (ms: number): number => Math.max(0, (Math.random() - 0.3) * ms * 0.001);
  const barSec = beat * 4;

  const sec = s.section;
  const intro = sec === 'intro';
  const outro = sec === 'outro';
  const bd = sec === 'breakdown';
  const build = sec === 'build' || sec === 'build2';
  const peak = sec === 'peak' || sec === 'peak2';
  const groove = sec === 'grooveA' || sec === 'grooveB';
  const bankB = sec === 'breakdown' || sec === 'grooveB' || sec === 'build2';
  const lastBar = s.barInSection === s.sectionBars - 1;
  const phrase = Math.floor(s.barInSection / Math.max(1, s.phraseBars));
  const alone = (intro && phrase === 0) || (outro && phrase >= 1);
  const auto = s.cfg.drumPattern === 'auto';
  // Handover Note: in the sprint's last quarter-minute the second guitar leaves and the bass holds roots.
  const thin = (s.handover ?? 1) < 0.5;
  const r = new SeededRng(`${s.seeds.chords}:packout:bar:${s.chapterIndex}:${s.absBar}`);
  const rm = new SeededRng(`${s.seeds.melody}:packout:bar:${s.chapterIndex}:${s.absBar}`);
  const rd = new SeededRng(`${s.seeds.drums}:packout:bar:${s.chapterIndex}:${s.absBar}`);

  const drumsOut = room(ctx, mix.drums, 0.85);
  const bassOut = room(ctx, mix.bass, 0.3);
  const chordsOut = room(ctx, mix.chords, 0.75);
  const melodyOut = room(ctx, mix.melody, 0.7);
  const vocalsOut = room(ctx, humOut(ctx, mix.vocals), 0.6);
  const fxOut = room(ctx, mix.fx, 0.9);

  const shape = shapeFor(s.chord);
  const notes = shape.notes;
  const gPan = (str: number): number => -0.14 + (str - 2.5) * 0.035;

  /* ---------------- The guitar ---------------- */
  const gv = (0.5 + 0.5 * I.chords) * (alone ? 0.95 : 0.85);
  if (I.chords > 0.02) {
    const palm = L.palm && (groove || peak || build) && !alone;
    const thumbRing = palm ? 0.16 : alone || bd ? beat * 3.5 : beat * 1.6;
    const thumb = (e: number, str: number, vel: number): void => {
      const m = notes[str];
      if (m === null) return;
      playString(ctx, chordsOut, b.rings, `g${str}`, m, at(e) + human(6), vel * gv, { damp: palm, ring: thumbRing, bright: 0.42, pan: gPan(str) });
    };
    /** A finger on one of the treble strings (slot 0 = the highest); `hammer` semitones below, then hammered on. */
    const finger = (e: number, slot: number, vel: number, hammer = 0): void => {
      const f = shape.fingers;
      if (!f.length) return;
      const str = f[clamp(f.length - 1 - slot, 0, f.length - 1)];
      const m = notes[str];
      if (m === null) return;
      playString(ctx, chordsOut, b.rings, `g${str}`, m - hammer, at(e) + human(9), vel * gv, {
        ring: beat * 2.5, bright: 0.58, pan: gPan(str), hammerTo: hammer ? m : undefined, hammerAt: beat * 0.22,
      });
    };
    // Fret squeak when the hand moves up or down the neck.
    if (b.lastShape && Math.abs(b.lastShape.pos - shape.pos) >= 2 && r.chance(0.45) && !intro) {
      playSqueak(ctx, chordsOut, buffers, t0 - 0.07, 0.012 * gv, gPan(1));
    }
    b.lastShape = shape;

    if (bd) {
      // The box count: the guitar barely moves. A low string rings, a harmonic or two, a single inner note.
      if (s.barInPhrase % 2 === 0) thumb(0, shape.bass, 0.62);
      if (r.chance(0.6)) finger(3, 1, 0.42);
      if (s.barInPhrase % 2 === 1) harmonics(4, 0.7);
      else if (r.chance(0.5)) finger(7, 0, 0.36);
    } else if (alone || (outro && phrase === 0)) {
      // One guitar, unhurried: thumb on one and three, a pinch, fingers on the and-of-two and the and-of-four.
      thumb(0, shape.bass, 0.74);
      thumb(4, s.barInPhrase % 2 ? shape.bass2 : shape.alt, 0.58);
      finger(0, 0, 0.5);
      finger(3, 1, 0.46);
      // (Both dice are thrown in this order whatever is played, so a cable code keeps its notes.) A
      // string's notes must be scheduled in the order they sound: a new note stops the one before
      // it on that string (playString), so the and-of-three goes down before the and-of-four.
      const lastSlot = r.chance(0.5) ? 0 : 2;
      const andOfThree = r.chance(0.35);
      if (andOfThree) finger(5, 2, 0.34);
      finger(7, lastSlot, 0.42);
    } else {
      // Travis picking: the thumb on every beat (root, alternate, root's partner, alternate), fingers between.
      const seq = [shape.bass, shape.alt, shape.bass2, shape.alt];
      for (let k = 0; k < 4; k++) thumb(k * 2, seq[k], k === 0 ? 0.74 : k === 2 ? 0.64 : 0.56);
      const pats: Array<Array<[number, number, number]>> = [
        [[0, 0, 0.52], [3, 1, 0.46], [5, 0, 0.48], [7, 1, 0.42]],
        [[1, 2, 0.42], [3, 1, 0.46], [5, 0, 0.5], [7, 1, 0.42]],
        [[0, 0, 0.5], [1, 1, 0.4], [3, 2, 0.42], [4, 0, 0.44], [5, 1, 0.42], [7, 2, 0.38]],
      ];
      const pat = pats[L.pick];
      // One hammer-on a bar at most: the ninth onto the third.
      const third = thirdOf(s.chord);
      const hammerAt = (groove || peak) && third && r.chance(peak ? 0.55 : 0.35) ? r.pick([3, 5, 7]) : -1;
      // Sixteenth pickups when the band is in full flow. (The dice are thrown here, after the
      // hammer-on's and in this order, so a cable code keeps its notes.)
      let pickupLate = false;
      let pickupEarly = false;
      if ((build || peak) && I.chords > 0.6) {
        pickupLate = r.chance(0.6);
        pickupEarly = build && s.barInSection >= s.sectionBars / 2 && r.chance(0.6);
      }
      // The pattern and its pickups, in the order they sound: a new note on a string stops the one
      // before it (playString), so a pickup scheduled after the note it leads into would silence it.
      const hits: Array<[number, number, number, boolean]> = pat.map(([e, slot, vel]) => [e, slot, vel, true]);
      if (pickupLate) hits.push([6.5, 1, 0.34, false]);
      if (pickupEarly) hits.push([2.5, 2, 0.3, false]);
      hits.sort((x, y) => x[0] - y[0]);
      for (const [e, slot, vel, inPattern] of hits) {
        if (inPattern && e === hammerAt) {
          const f = shape.fingers;
          const str = f[clamp(f.length - 1 - slot, 0, f.length - 1)];
          const m = str !== undefined ? notes[str] : null;
          if (m !== null && m !== undefined && pc(m - s.chord.rootPc) === third) {
            finger(e, slot, vel, third === 4 ? 2 : 1);
            continue;
          }
        }
        finger(e, slot, vel);
      }
    }

    // Natural harmonics at a section's end (and the very last bar), let ring into the next.
    if (lastBar && !bd && !build && contrastOk()) harmonics(6, 0.85);
  }

  function contrastOk(): boolean {
    return s.cfg.journey > 0.12 || outro;
  }

  function harmonics(e: number, vel: number): void {
    const target = lastBar ? s.nextChord : s.chord;
    const cand: number[] = [];
    for (const o of OPEN) {
      for (const h of [12, 19, 24]) if (target.pcs.includes(pc(o + h)) && o + h >= 57 && o + h <= 88) cand.push(o + h);
    }
    const picks = Array.from(new Set(cand)).sort((x, y) => x - y).slice(-4);
    const chosen = picks.filter((_, i) => i % 2 === (r.chance(0.5) ? 0 : 1) || picks.length <= 2).slice(0, 3);
    chosen.forEach((m, i) => playHarmonic(ctx, chordsOut, buffers, m, at(e) + i * 0.035, vel * gv, gPan(3 + i)));
  }

  /* ---------------- The second guitar ---------------- */
  const secondIn = !thin && I.chords > 0.35 && (peak || build || (sec === 'grooveB' && s.barInSection >= s.phraseBars));
  if (secondIn) {
    const sv = 0.32 * (0.4 + 0.6 * I.chords);
    if (L.second === 'strum') {
      // A soft strum on the top four strings: down, down-up, up-down-up.
      const strum = (e: number, down: boolean, vel: number): void => {
        const strs = down ? [2, 3, 4, 5] : [5, 4, 3];
        strs.forEach((str, i) => {
          const m = notes[str];
          if (m === null) return;
          playString(ctx, chordsOut, b.rings, `s${str}`, m, at(e) + i * (down ? 0.011 : 0.008) + human(5), vel * (1 - i * 0.07), {
            ring: beat * 1.2, bright: down ? 0.35 : 0.5, pan: 0.36 + (str - 3) * 0.03,
          });
        });
      };
      const pattern: Array<[number, boolean, number]> = build && s.barInSection < s.sectionBars / 2
        ? [[0, true, 1], [4, true, 0.8]]
        : [[0, true, 1], [2, true, 0.75], [3, false, 0.6], [5, false, 0.62], [6, true, 0.8], [7, false, 0.55]];
      for (const [e, down, vel] of pattern) strum(e, down, sv * vel);
    } else {
      // Capo'd high up the neck: a ringing eighth-note arpeggio.
      const hs = shapeFor(s.chord, true);
      const strs = [2, 3, 4, 5].filter((x) => hs.notes[x] !== null);
      if (strs.length) {
        const order = [0, 1, 2, 3, 2, 1, 2, 3];
        order.forEach((o, e) => {
          const str = strs[o % strs.length];
          playString(ctx, chordsOut, b.rings, `s${str}`, hs.notes[str]!, at(e) + human(6), sv * (e % 2 ? 0.66 : 0.82), {
            ring: beat * 2, bright: 0.68, pan: 0.38 + (str - 3) * 0.04,
          });
        });
      }
    }
  }

  /* ---------------- The bass ---------------- */
  if (I.bass > 0.04 && !intro && !bd && !(outro && phrase >= 1)) {
    const bv = 0.55 + 0.45 * I.bass;
    let root = s.chord.rootMidi;
    while (root > 45) root -= 12;
    const fifth = root + 7 > 50 ? root - 5 : root + 7;
    const nextRoot = (() => {
      let n = s.nextChord.rootMidi;
      while (n > 45) n -= 12;
      return n;
    })();
    const lastB = b.rings.get('bass');
    if (build && !thin && s.barInSection >= s.sectionBars - 2) {
      // The lift: a pedal of eighths on the root.
      for (let e = 0; e < 8; e++) playBass(ctx, bassOut, b.rings, root, at(e) + human(4), beat * 0.42, bv * (e % 2 ? 0.55 : 0.72), L.upright);
    } else if (outro || thin) {
      playBass(ctx, bassOut, b.rings, root, at(0), beat * 3.5, bv * 0.7, L.upright);
    } else {
      playBass(ctx, bassOut, b.rings, root, at(0) + human(4), beat * 1.6, bv * 0.82, L.upright, lastB && r.chance(0.3) ? root - 2 : undefined);
      if (peak && r.chance(0.5)) playBass(ctx, bassOut, b.rings, root, at(3) + human(4), beat * 0.4, bv * 0.5, L.upright);
      playBass(ctx, bassOut, b.rings, fifth, at(4) + human(4), beat * 1.3, bv * 0.7, L.upright);
      if (nextRoot !== root && r.chance(peak ? 0.7 : 0.45)) {
        const approach = nextRoot > root ? nextRoot - (r.chance(0.5) ? 1 : 2) : nextRoot + (r.chance(0.5) ? 1 : 2);
        playBass(ctx, bassOut, b.rings, approach, at(7) + human(4), beat * 0.45, bv * 0.55, L.upright);
      } else if (peak) playBass(ctx, bassOut, b.rings, root + 12 <= 52 ? root + 12 : fifth, at(6) + human(4), beat * 0.9, bv * 0.5, L.upright);
    }
  }

  /* ---------------- Percussion ---------------- */
  if (auto && s.tier > 0) {
    const dyn = 0.55 + 0.45 * I.drums;
    if (bd) {
      // The box count: a knuckle on a cardboard box, one to four; the shaker comes back for the second half.
      const lane = lastBar ? KNOCKS_LAST : KNOCKS;
      for (let st = 0; st < 16; st++) {
        const v = VEL[lane[st]] ?? 0;
        if (v > 0) playBoxKnock(ctx, drumsOut, buffers, at(st / 2) + human(8), v * dyn * 0.8, -0.18 + (st / 16) * 0.1);
      }
      if (s.barInSection >= s.sectionBars / 2) {
        for (const st of [2, 6, 10, 14]) playGanzaShaker(ctx, drumsOut, at(st / 2) + human(6), 0.45 * dyn, 0.3);
      }
    } else if (!intro && !(outro && phrase >= 1)) {
      const tier = outro ? 1 : build && s.barInSection < s.sectionBars / 2 ? Math.min(s.tier, 2) : s.tier;
      const k = CAJON[clamp(tier, 1, 4) - 1];
      const fill = build && lastBar;
      for (let st = 0; st < 16; st++) {
        const tt = at(st / 2);
        if (fill && st >= 12) {
          // Into the peak: a flam and a held breath.
          if (st === 12 || st === 13) playCajon(ctx, drumsOut, buffers, tt + human(5), (st === 12 ? 0.6 : 0.85) * dyn, 'slap', 0.05);
          continue;
        }
        const bv = VEL[k.b[st]] ?? 0;
        const sv = VEL[k.s[st]] ?? 0;
        const gvv = VEL[k.g[st]] ?? 0;
        const qv = VEL[k.q[st]] ?? 0;
        if (L.kit === 'cajon') {
          if (bv) playCajon(ctx, drumsOut, buffers, tt + human(5), bv * dyn, 'bass', 0);
          if (sv) playCajon(ctx, drumsOut, buffers, tt + human(7), sv * dyn, 'slap', 0.06);
          if (gvv) playCajon(ctx, drumsOut, buffers, tt + human(9), gvv * dyn * 1.6, 'ghost', 0.1);
        } else {
          if (bv) playFeltKick(ctx, drumsOut, tt + human(5), bv * dyn * 0.8, false);
          if (sv) playBrushSnare(ctx, drumsOut, tt + human(7), sv * dyn * 0.9, 0.08);
          if (gvv) playBrushSnare(ctx, drumsOut, tt + human(9), gvv * dyn * 0.6, 0.12);
        }
        if (qv && !(build && s.barInSection < 1)) playGanzaShaker(ctx, drumsOut, tt + human(8), qv * dyn * 0.62, 0.32);
      }
      // Build: the cajón walks up in eighths through the second half.
      if (build && !lastBar && s.barInSection >= s.sectionBars / 2) {
        for (let e = 1; e < 8; e += 2) playCajon(ctx, drumsOut, buffers, at(e) + human(6), 0.3 * dyn, 'ghost', 0.12);
      }
    }
  }

  /* ---------------- The tune ---------------- */
  // Worked out once a bar, for the tune and for the humming (it has its own dice: the same notes either way).
  let tuneNotes: MelNote[] | null = null;
  const tuneOf = (): MelNote[] => (tuneNotes ??= tuneBar(s, bankB));
  if (I.melody > 0.02) {
    const mv = 0.62 + 0.38 * I.melody;
    const tune = tuneOf();
    const thresh = clamp(I.melody * 1.15, 0, 1);
    const kept = tune.filter((n) => n.rank <= thresh);
    const guitarTune = (oct: number, level: number): void => {
      kept.forEach((n) => {
        const m = n.midi + oct;
        const slide = n.slide && m - 2 >= GUITAR_LO;
        playString(ctx, melodyOut, b.rings, 'mel', m, at(n.at) + human(8), n.vel * level, {
          ring: Math.max(beat * 0.6, (n.len / 2) * beat * 1.1), bright: 0.62, pan: -0.08,
          slideFrom: slide ? m - 2 : undefined, slideDur: beat * 0.16,
        });
      });
    };
    const guestLine = (g: Exclude<Guest, 'guitar'>, level: number): void => {
      kept.forEach((n, i) => {
        const nextAt = kept[i + 1]?.at ?? 8;
        const len = Math.max(n.len, Math.min(nextAt - n.at, n.len + 1));
        const dur = (len / 2) * beat * 0.98;
        if (g === 'cello') playCello(ctx, melodyOut, buffers, n.midi - 12, at(n.at) + 0.01, dur, n.vel * level, 0.22);
        else if (g === 'reed') playReed(ctx, melodyOut, buffers, n.midi, at(n.at) + 0.008, dur, n.vel * level, 0.18);
        else playGlock(ctx, melodyOut, buffers, n.midi + 12 + (n.midi < 72 ? 12 : 0), at(n.at), n.vel * level, 0.28);
      });
    };
    const guest = L.guest;
    if (bd) {
      // The kids' room: a few glockenspiel notes, high and far apart.
      const count = rm.int(1, I.melody > 0.5 ? 3 : 2);
      const spots = [1, 3, 5, 6, 7].sort(() => rm.next() - 0.5).slice(0, count).sort((x, y) => x - y);
      for (const e of spots) {
        const m = nearestIn(s.chord.pcs, rm.int(84, 95), 82, 96);
        playGlock(ctx, melodyOut, buffers, m, at(e) + human(10), 0.7 * mv, rm.range(0.15, 0.45));
      }
    } else if (intro) {
      if (phrase >= 1) guitarTune(0, 0.62 * mv);
    } else if (outro) {
      if (phrase === 0) guitarTune(0, 0.56 * mv);
    } else if (build) {
      if (guest === 'cello' || guest === 'reed') {
        // The guest enters on long notes: the first note of each half bar, held.
        const longs = kept.filter((n) => n.at === 0 || n.at === 4).map((n) => ({ ...n, len: 4 }));
        if (s.barInSection >= Math.floor(s.sectionBars / 2) || s.sectionBars <= 4) {
          longs.forEach((n) => {
            const dur = beat * 1.96;
            if (guest === 'cello') playCello(ctx, melodyOut, buffers, n.midi - 12, at(n.at) + 0.01, dur, n.vel * 0.85 * mv, 0.22);
            else playReed(ctx, melodyOut, buffers, n.midi, at(n.at) + 0.008, dur, n.vel * 0.8 * mv, 0.18);
          });
        } else guitarTune(0, 0.6 * mv);
      } else guitarTune(0, 0.62 * mv);
    } else if (peak) {
      if (guest === 'guitar') guitarTune(0, 0.68 * mv);
      else if (guest === 'glock') {
        guitarTune(0, 0.6 * mv);
        guestLine('glock', 0.55 * mv);
      } else guestLine(guest, 0.95 * mv);
    } else {
      // Grooves: the guitar keeps its own tune.
      guitarTune(0, 0.62 * mv);
    }
  }

  /* ---------------- Humming in the next room ---------------- */
  if (I.vocals > 0.08 && !intro && (bd || sec === 'grooveB' || sec === 'peak' || sec === 'peak2' || sec === 'grooveA' || (outro && phrase === 0) || build)) {
    const hv = 0.3 + 0.5 * I.vocals;
    const tune = tuneOf();
    const longest = tune.reduce((x, y) => (y.len > x.len ? y : x), tune[0]);
    if (longest && (s.barInPhrase % 2 === 0 || bd || rm.chance(0.5))) {
      let m = longest.midi - 12;
      while (m < 55) m += 12;
      while (m > 67) m -= 12;
      const dur = Math.min(barSec * 0.9, (Math.max(longest.len, 3) / 2) * beat);
      playVocalChop(ctx, vocalsOut, s.bank, buffers, m, at(longest.at) + 0.03, dur, hv, { from: 'oo', to: 'oo', scoop: 0.25, pan: -0.2 });
    }
  }

  /* ---------------- The house ---------------- */
  if (bd && s.barInSection === 0 && s.cfg.journey > 0.15) {
    playTape(ctx, fxOut, buffers, t0 + beat * 0.5, 0.05, rd.chance(0.5) ? 0.55 : -0.55);
  }
}
