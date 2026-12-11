import { currentVoiceGain, playHat } from '../instruments';
import type { ChopOptions, NoiseBuffers, SampleBank, Vowel } from '../instruments';
import type { SectionType } from '../arrangement';
import type { ChordLayer, DrumGrid, Lane, LaneKey, StationBarInfo, StationDrumStep, StationHooks, StationVoices, Tier } from '../styles';
import { midiToFreq } from '../theory';

/**
 * Downtempo ("Surprise CODEL"): slow, heavy trip-hop for keeping your cool while the delegation
 * is in the air.
 *
 *  - Drums: an almost straight break (53 % swing) on a big round long-decay kick and a fat snare
 *    with its own short, dark room. Ghost-note hats and a shaker keep it busy underneath; build
 *    openings and some groove bars fall into half-time, and the kit drops out before a lift.
 *  - Bass: one mono sub voice that slides (slow portamento) from note to note, with a saturated
 *    upper harmonic that thickens at the peaks. The intro and breakdown hold a sub pedal instead.
 *  - Chords: a dark string section (slow bow, section vibrato, a cello octave), measured tremolo
 *    strings in the builds, short string stabs at the peaks and a music-box celesta figure.
 *  - Lead: a steel-string twang through amp tremolo and a spring tank; in breakdowns a theremin
 *    sings instead, gliding between notes.
 *  - Voice: one low, breathy, sustained "ooh/aah" at a time. No chops.
 *  - Texture: a crackle and a turntable gesture only at section changes, and now and then a
 *    distant airport chime with a murmuring PA wash, or some far-off radio chatter (no words).
 */

type Ctx = BaseAudioContext;

/* ---------------------------------------------------------------------------
 * Per-context scene state, written by the bar hook and read by the voices. Keyed by the audio
 * context so parallel offline renders (the audit) never see each other's state.
 * ------------------------------------------------------------------------- */
interface Scene {
  section: SectionType;
  barInSection: number;
  barInPhrase: number;
}
const scenes = new WeakMap<Ctx, Scene>();
const scene = (ctx: Ctx): Scene => {
  let s = scenes.get(ctx);
  if (!s) scenes.set(ctx, (s = { section: 'grooveA', barInSection: 0, barInPhrase: 0 }));
  return s;
};

/** Deterministic 0..1 hash so the same cable code always makes the same choices. */
const hash = (n: number): number => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/* ---------------------------------------------------------------------------
 * Note plumbing: one output gain per note (carrying the caller's voice-gain trim), unplugged
 * once its last source has ended. Feedback loops register their nodes so they are cut too.
 * ------------------------------------------------------------------------- */
class Note {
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

  keep(...nodes: AudioNode[]): void {
    this.sinks.push(...nodes);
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

function filter(ctx: Ctx, type: BiquadFilterType, hz: number, q = 0.707): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate only */
  }
  return f;
}

const curves = new Map<number, Float32Array<ArrayBuffer>>();
/** tanh soft-saturation curve, normalised so full scale stays full scale. */
function softClip(k: number): Float32Array<ArrayBuffer> {
  let c = curves.get(k);
  if (c) return c;
  c = new Float32Array(new ArrayBuffer(1024 * 4));
  const norm = Math.tanh(k);
  for (let i = 0; i < 1024; i++) {
    const x = (i * 2) / 1023 - 1;
    c[i] = Math.tanh(x * k) / norm;
  }
  curves.set(k, c);
  return c;
}

function noise(n: Note, ctx: Ctx, buffer: AudioBuffer, time: number, seconds: number, loop = false): AudioBufferSourceNode {
  const s = n.src(ctx.createBufferSource());
  s.buffer = buffer;
  s.loop = loop;
  s.start(time, Math.random() * Math.max(0, buffer.duration - seconds - 0.05));
  s.stop(time + seconds + 0.05);
  return s;
}

/* ===========================================================================
 * DRUMS
 * ========================================================================= */

/**
 * The break. X=accent x=normal o=soft -=ghost .=rest
 *   k kick  s snare (2 & 4, ghosts between)  h ghost-note hat  q shaker  o open hat
 * Tier 1 is a heartbeat for the outro and very low energy; tier 4 is the full break of a peak.
 */
export const NOIR_GRID: DrumGrid = [
  { k: 'X...............', s: '............x...', q: '..-...-...-...-.' },
  {
    k: ['X.........X.....', 'X......x..X.....'], s: '....X.......X...',
    h: 'x-o-x-o-x-o-x-o-', q: '..-...-...-...-.',
  },
  {
    k: ['X.........X..x..', 'X......x..X.....'], s: ['....X..-....X...', '....X.......X.-.'],
    h: 'x-o-x-oox-o-x-o-', q: '-.-.-.-.-.-.-.-.', o: ['................', '..............o.'],
  },
  {
    k: ['X..x......X..x..', 'X......x..X.x...'], s: ['....X..-.-..X..-', '....X.-.....X.-.'],
    h: 'x-oox-o-x-oox-oo', q: '-o-o-o-o-o-o-o-o', o: ['......o.......o.', '..............o.'],
  },
];

/** Slow-motion bar: kick, one big snare on beat three, eighth hats. */
const HALF: Tier = { k: 'X.........x.....', s: '........X.......', h: 'x.o.x.o.x.o.x.o.', q: '..-...-...-...-.' };

/** The intro's second phrase and the breakdown: a far shaker, plus a faint heartbeat kick when the energy is up. */
const SHAKER: Tier = { q: '..-...-...-...-.' };
const PULSE: Tier = { k: 'o.........-.....', q: '..-...-...-...-.' };

const VELOCITY: Record<string, number> = { X: 1, x: 0.78, o: 0.55, '-': 0.3 };

function laneAt(lane: Lane | undefined, bar: number, step: number): string {
  if (!lane) return '.';
  const str = typeof lane === 'string' ? lane : lane[bar % 2];
  return str[step] ?? '.';
}

/** Big, round kick: a slow pitch fall into a long sine decay, softly saturated so small speakers hear the body. */
function playNoirKick(ctx: Ctx, out: AudioNode, time: number, level: number): void {
  if (level <= 0.01) return;
  const n = new Note(ctx);
  const dest = n.to(out);
  const sat = ctx.createWaveShaper();
  sat.curve = softClip(1.8);
  sat.connect(dest);
  const o = n.src(ctx.createOscillator());
  o.frequency.setValueAtTime(96, time);
  o.frequency.exponentialRampToValueAtTime(44, time + 0.16);
  o.frequency.exponentialRampToValueAtTime(40, time + 0.8);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.85 * level, time + 0.005);
  amp.gain.setTargetAtTime(0.3 * level, time + 0.03, 0.08);
  amp.gain.setTargetAtTime(0.0001, time + 0.18, 0.15);
  o.connect(amp);
  amp.connect(sat);
  o.start(time);
  o.stop(time + 0.95);
  // A soft knock up where a laptop can play it.
  const k = n.src(ctx.createOscillator());
  k.type = 'triangle';
  k.frequency.setValueAtTime(190, time);
  k.frequency.exponentialRampToValueAtTime(92, time + 0.05);
  const kg = ctx.createGain();
  kg.gain.setValueAtTime(0.2 * level, time);
  kg.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
  k.connect(kg);
  kg.connect(dest);
  k.start(time);
  k.stop(time + 0.1);
}

/**
 * Fat cracking snare: a mid-heavy noise crack over a dropping tone body, then its own short dark
 * room (low-passed noise that blooms a few milliseconds late and dies in under half a second).
 */
function playNoirSnare(ctx: Ctx, out: AudioNode, wet: AudioNode, buffers: NoiseBuffers, time: number, level: number, ghost: boolean): void {
  if (level <= 0.01) return;
  const n = new Note(ctx);
  const dest = n.to(out);
  const crack = noise(n, ctx, buffers.white, time, 0.3);
  const hp = filter(ctx, 'highpass', 650);
  const peak = filter(ctx, 'peaking', 2300, 0.9);
  peak.gain.value = 5;
  const lp = filter(ctx, 'lowpass', ghost ? 4200 : 6800);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(1.1 * level, time + 0.002);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + (ghost ? 0.09 : 0.22));
  crack.connect(hp);
  hp.connect(peak);
  peak.connect(lp);
  lp.connect(amp);
  amp.connect(dest);

  const body = n.src(ctx.createOscillator());
  body.type = 'triangle';
  body.frequency.setValueAtTime(215, time);
  body.frequency.exponentialRampToValueAtTime(160, time + 0.07);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0.85 * level, time);
  bg.gain.exponentialRampToValueAtTime(0.0001, time + (ghost ? 0.06 : 0.13));
  body.connect(bg);
  bg.connect(dest);
  body.start(time);
  body.stop(time + 0.16);
  if (ghost) return;

  const room = noise(n, ctx, buffers.white, time, 0.5);
  const rlp = filter(ctx, 'lowpass', 2400);
  const rhp = filter(ctx, 'highpass', 280);
  const ra = ctx.createGain();
  ra.gain.setValueAtTime(0.0001, time);
  ra.gain.linearRampToValueAtTime(0.36 * level, time + 0.018);
  ra.gain.setTargetAtTime(0.0001, time + 0.03, 0.09);
  room.connect(rlp);
  rlp.connect(rhp);
  rhp.connect(ra);
  ra.connect(dest);
  const send = ctx.createGain();
  send.gain.value = 0.12;
  amp.connect(send);
  send.connect(n.to(wet));
}

/** Dark ghost-note hat: short, soft, well below the snare's crack. */
function playNoirHat(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, level: number, pan: number): void {
  if (level <= 0.01) return;
  const n = new Note(ctx);
  const src = noise(n, ctx, buffers.white, time, 0.08);
  const hp = filter(ctx, 'highpass', 6600);
  const lp = filter(ctx, 'lowpass', 11000);
  const amp = ctx.createGain();
  const decay = 0.026 + level * 0.03;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.4 * level, time + 0.0015);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + decay);
  src.connect(hp);
  hp.connect(lp);
  lp.connect(amp);
  amp.connect(n.to(out, pan));
}

function playNoirDrums(d: StationDrumStep): void {
  const { ctx, out, wet, buffers, time, six, step, dyn, jitter } = d;
  const sc = scene(ctx);
  const s = sc.section;
  let grid: Tier = NOIR_GRID[d.tier - 1];
  const quiet = s === 'intro' || s === 'breakdown';
  if (s === 'intro') {
    // Strings and sub alone; the second phrase adds a shaker, and a faint heartbeat if the energy asks for it.
    if (sc.barInSection < 8) return;
    grid = d.tier >= 2 ? PULSE : SHAKER;
  } else if (s === 'breakdown') {
    grid = SHAKER;
  } else if (d.tier >= 2 && ((s === 'build' || s === 'build2') && sc.barInSection < 4)) {
    grid = HALF;
  } else if (d.tier >= 2 && (s === 'grooveA' || s === 'grooveB') && sc.barInPhrase === 3 && hash(d.bar * 1.37) < 0.5) {
    grid = HALF;
  }
  // The kit falls away before a lift (the sequencer flags the bar); a peak's eighth bar drops its last beat.
  const drop = (d.fillBar && step >= 8) || ((s === 'peak' || s === 'peak2') && sc.barInPhrase === 7 && step >= 12);
  const v = (key: LaneKey): number => VELOCITY[laneAt(grid[key], d.bar, step)] ?? 0;

  const k = v('k');
  if (k > 0 && !drop) {
    playNoirKick(ctx, out, time, k * dyn);
    d.sidechain(time, 0.35 * k, six * 4);
  }
  const sn = v('s');
  if (sn > 0 && !drop) {
    const ghost = sn < 0.5;
    playNoirSnare(ctx, out, wet, buffers, time + (ghost ? 0.012 : 0.007) + jitter, sn * dyn, ghost);
  }
  if (d.fillBar && step === 15) playNoirSnare(ctx, out, wet, buffers, time + 0.01, 0.42 * dyn, true);
  const h = v('h');
  if (h > 0) playNoirHat(ctx, out, buffers, time + jitter, h * dyn * (drop ? 0.6 : 1), step % 4 === 2 ? 0.22 : -0.14);
  const q = v('q');
  if (q > 0) playHat(ctx, out, buffers, time + jitter * 1.5, q * dyn * (quiet ? 0.75 : 1), 'shaker', 0.32);
  const o = v('o');
  if (o > 0 && !drop) playHat(ctx, out, buffers, time, o * dyn * 0.7, 'open', -0.28);
}

/* ===========================================================================
 * BASS: one mono sub that slides
 * ========================================================================= */

interface MonoNote {
  midi: number;
  start: number;
  end: number;
  amp: GainNode;
}
const monos = new WeakMap<AudioNode, MonoNote>();

/**
 * Mono legato sub. A new pitch while the last note still sounds slides there over ~0.3 s (the old
 * note fades as the new one takes over); the same pitch while it still sounds just keeps ringing.
 * A triangle an octave up runs through a soft clipper and a low-pass: the "weight" layer, pushed
 * harder at the peaks.
 */
export function playNoirBass(
  ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, glideFrom: number | undefined,
): void {
  const prev = monos.get(out);
  const sounding = !!prev && prev.start < time && prev.end > time + 0.05;
  if (sounding && prev!.midi === midi) return;
  const from = sounding ? prev!.midi : glideFrom;
  if (sounding) {
    prev!.amp.gain.cancelScheduledValues(time);
    prev!.amp.gain.setTargetAtTime(0.0001, time, 0.03);
  }
  const glide = sounding ? 0.3 : 0.16;
  const n = new Note(ctx);
  const f = midiToFreq(midi);
  const f0 = from !== undefined ? midiToFreq(from) : f;
  const stop = time + dur + 0.6;
  const amp = ctx.createGain();
  amp.connect(n.to(out));
  const peakSection = scene(ctx).section === 'peak' || scene(ctx).section === 'peak2';

  const osc = (type: OscillatorType, mult: number): OscillatorNode => {
    const o = n.src(ctx.createOscillator());
    o.type = type;
    o.frequency.setValueAtTime(f0 * mult, time);
    if (f0 !== f) o.frequency.exponentialRampToValueAtTime(f * mult, time + glide);
    o.start(time);
    o.stop(stop);
    return o;
  };
  const sub = ctx.createGain();
  sub.gain.value = midi >= 41 ? 0.62 : 0.82;
  osc('sine', 1).connect(sub);
  sub.connect(amp);
  if (midi >= 41) {
    const low = ctx.createGain();
    low.gain.value = 0.3;
    osc('sine', 0.5).connect(low);
    low.connect(amp);
  }
  const drive = ctx.createWaveShaper();
  drive.curve = softClip(peakSection ? 3.2 : 2.2);
  const dlp = filter(ctx, 'lowpass', peakSection ? 820 : 620);
  const dg = ctx.createGain();
  dg.gain.value = peakSection ? 0.26 : 0.17;
  osc('triangle', 2).connect(drive);
  drive.connect(dlp);
  dlp.connect(dg);
  dg.connect(amp);

  const peak = 0.5 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + (sounding ? 0.05 : 0.014));
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.09);
  monos.set(out, { midi, start: time, end: time + dur, amp });
}

/* ===========================================================================
 * CHORDS: string section, tremolo, stabs, celesta
 * ========================================================================= */

/**
 * Dark string section: a three-saw ensemble per note through a two-pole low-pass that opens with
 * the slow bow, one shared section vibrato, a high-pass so the sub keeps the floor to itself.
 * `tremolo` (a 16th in seconds) turns it into measured tremolo: the bow re-strokes every 16th.
 */
function playNoirStrings(
  ctx: Ctx, out: AudioNode, bank: SampleBank, notes: number[], time: number, dur: number, vel: number, bright: number,
  attack: number, tremolo = 0
): void {
  const n = new Note(ctx);
  const release = 1.3;
  const atk = Math.min(attack, dur * 0.5);
  const stop = time + dur + release + 0.3;
  const hp = filter(ctx, 'highpass', 150);
  const lp1 = filter(ctx, 'lowpass', 400, 0.8);
  const lp2 = filter(ctx, 'lowpass', 400, 0.6);
  const base = 380 + bright * 1300;
  for (const lp of [lp1, lp2]) {
    lp.frequency.setValueAtTime(base * 0.55, time);
    lp.frequency.exponentialRampToValueAtTime(base * 1.2, time + atk * 1.3);
    lp.frequency.exponentialRampToValueAtTime(base * 0.75, time + dur + release);
  }
  const amp = ctx.createGain();
  const peak = (0.42 / Math.sqrt(Math.max(1, notes.length))) * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + atk);
  amp.gain.setTargetAtTime(0.0001, time + dur, release / 3);
  hp.connect(lp1);
  lp1.connect(lp2);
  lp2.connect(amp);
  let dest = n.to(out);
  if (tremolo > 0) {
    const trem = ctx.createGain();
    trem.gain.value = 0.6;
    const lfo = n.src(ctx.createOscillator());
    lfo.frequency.value = 1 / tremolo;
    const depth = ctx.createGain();
    depth.gain.value = 0.4;
    lfo.connect(depth);
    depth.connect(trem.gain);
    lfo.start(time);
    lfo.stop(stop);
    trem.connect(dest);
    dest = trem;
  }
  amp.connect(dest);

  const vib = n.src(ctx.createOscillator());
  vib.frequency.value = 4.9 + Math.random() * 0.6;
  const vd = ctx.createGain();
  vd.gain.setValueAtTime(0, time);
  vd.gain.linearRampToValueAtTime(7, time + atk + 0.4);
  vib.connect(vd);
  vib.start(time);
  vib.stop(stop);
  for (const midi of notes) {
    const { buffer, rate } = bank.ensemble('saw3', midi);
    const s = n.src(ctx.createBufferSource());
    s.buffer = buffer;
    s.loop = true;
    s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 0.004);
    vd.connect(s.detune);
    s.connect(hp);
    s.start(time, Math.random() * buffer.duration);
    s.stop(stop);
  }
}

/** Short orchestral string stab: a hard bow, a fast-closing filter and a dark tail. */
function playNoirStab(ctx: Ctx, out: AudioNode, bank: SampleBank, notes: number[], time: number, vel: number, bright: number): void {
  const n = new Note(ctx);
  const stop = time + 1.2;
  const lp = filter(ctx, 'lowpass', 2000, 0.9);
  lp.frequency.setValueAtTime(1200 + bright * 1800, time);
  lp.frequency.exponentialRampToValueAtTime(500, time + 0.35);
  const hp = filter(ctx, 'highpass', 180);
  const amp = ctx.createGain();
  const peak = (0.5 / Math.sqrt(Math.max(1, notes.length))) * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.012);
  amp.gain.setTargetAtTime(peak * 0.3, time + 0.03, 0.07);
  amp.gain.setTargetAtTime(0.0001, time + 0.2, 0.18);
  hp.connect(lp);
  lp.connect(amp);
  amp.connect(n.to(out));
  for (const midi of notes) {
    const { buffer, rate } = bank.ensemble('saw3', midi);
    const s = n.src(ctx.createBufferSource());
    s.buffer = buffer;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(hp);
    s.start(time, Math.random() * buffer.duration);
    s.stop(stop);
  }
}

/**
 * Music box: a clamped steel tine, so its overtones are inharmonic (about 6.3 and 17.5 times the
 * fundamental, never the bar-percussion 4:1), with a slow beat from a second, slightly detuned tine
 * and a short, dry decay. Low-passed and soft; it lives an octave or two above the strings.
 */
function playCelesta(ctx: Ctx, out: AudioNode, midi: number, time: number, vel: number, pan: number): void {
  const n = new Note(ctx);
  const f = midiToFreq(midi);
  const lp = filter(ctx, 'lowpass', 5200);
  lp.connect(n.to(out, pan));
  const partials: Array<[number, number, number]> = [[1, 1, 0.75], [1.0045, 0.22, 0.55], [6.27, 0.07, 0.035], [17.55, 0.018, 0.012]];
  for (const [mult, g, tau] of partials) {
    if (f * mult > ctx.sampleRate * 0.45) continue; // the top tine partial of the highest notes
    const o = n.src(ctx.createOscillator());
    o.frequency.value = f * mult;
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, time);
    a.gain.linearRampToValueAtTime(0.55 * g * vel, time + 0.004);
    a.gain.setTargetAtTime(0.0001, time + 0.01, tau);
    o.connect(a);
    a.connect(lp);
    o.start(time);
    o.stop(time + tau * 6 + 0.1);
  }
}

export interface NoirChordStep {
  ctx: Ctx; out: AudioNode; bank: SampleBank; layer: ChordLayer; ch: string;
  step: number; time: number; six: number; voicing: number[]; rootMidi: number; bar: number;
  isChordStart: boolean; chordSec: number; section: SectionType; gain: number; bright: number; human: () => number;
}

/** Chord layers with mode 'noir' (see StyleSpec.chords): which part is in `layer.noir`. */
export function noirChordStep(a: NoirChordStep): void {
  const { ctx, out, bank, layer, ch, step, time, six, voicing } = a;
  if (layer.noir === 'strings') {
    if (step !== 0 || !a.isChordStart) return;
    const cello = a.rootMidi + 12;
    const notes = voicing.includes(cello) ? voicing : [cello, ...voicing];
    const bright = (layer.bright ?? 0.4) * (0.6 + a.bright * 0.6);
    playNoirStrings(ctx, out, bank, notes, time, a.chordSec * 0.98, a.gain, bright, layer.attack ?? 1.8);
    if (a.section === 'build' || a.section === 'build2') {
      // Tension: the top voice an octave up, bowed in measured 16ths.
      const top = voicing[voicing.length - 1] + 12;
      playNoirStrings(ctx, out, bank, [top], time, a.chordSec * 0.98, a.gain * 0.45, bright * 1.3, 0.9, six);
    }
  } else if (layer.noir === 'stabs') {
    if (ch === '.') return;
    const top = voicing.slice(-3);
    playNoirStab(ctx, out, bank, [...top, top[top.length - 1] + 12], a.human(), (VELOCITY[ch] ?? 0.7) * a.gain, a.bright);
  } else if (layer.noir === 'celesta') {
    // The figure comes and goes: four bars on, four bars off.
    const d = Number(ch);
    if (ch === '.' || Number.isNaN(d) || Math.floor(a.bar / 4) % 2 === 1) return;
    const tone = voicing[Math.max(0, voicing.length - d)];
    const midi = tone + (tone + 24 <= 96 ? 24 : 12);
    const vel = (step % 8 === 0 ? 0.85 : 0.65) * a.gain * (0.9 + Math.random() * 0.2);
    playCelesta(ctx, out, midi, a.human(), vel, 0.35 - d * 0.12);
  }
}

/* ===========================================================================
 * LEAD: steel-string twang through tremolo and a spring tank; theremin in breakdowns
 * ========================================================================= */

interface Pluck {
  buffer: AudioBuffer;
  hz: number;
}
const plucks = new WeakMap<Ctx, Map<number, Pluck>>();

/**
 * Karplus-Strong steel string rendered once per whole tone and repitched. A bright, lightly
 * damped loop (three-quarter/one-quarter averaging) and a pick close to the bridge (a comb on the
 * excitation) give the nasal twang; the real loop period sets the pitch, so it is exactly in tune.
 */
function twangBuffer(ctx: Ctx, midi: number): { buffer: AudioBuffer; rate: number } {
  let map = plucks.get(ctx);
  if (!map) plucks.set(ctx, (map = new Map()));
  const base = Math.round(midi / 2) * 2;
  let p = map.get(base);
  if (!p) {
    const sr = ctx.sampleRate;
    const target = midiToFreq(base);
    const N = Math.max(2, Math.floor(sr / target - 0.25));
    const hz = sr / (N + 0.25);
    const len = Math.floor(sr * 2.6);
    const buffer = ctx.createBuffer(1, len, sr);
    const y = buffer.getChannelData(0);
    const t60 = 3.2 - Math.max(0, base - 60) * 0.05;
    const g = Math.pow(10, -3 / (t60 * hz));
    const pick = Math.max(1, Math.round(N * 0.13));
    // Seeded excitation, levelled by energy rather than by its (random) highest sample, so every
    // render of a note is equally loud.
    let lp = 0;
    let seed = (base * 2654435761) >>> 0 || 1;
    const exc = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      lp += 0.45 * ((seed / 4294967296) * 2 - 1 - lp);
      exc[i] = lp;
    }
    for (let i = 0; i < N; i++) y[i] = exc[i] - (i >= pick ? exc[i - pick] : 0) * 0.9;
    for (let i = N; i < len; i++) y[i] = g * (0.75 * y[i - N] + 0.25 * y[i - N - 1 < 0 ? 0 : i - N - 1]);
    let energy = 0;
    const win = Math.min(len, Math.floor(sr * 0.3));
    for (let i = 0; i < win; i++) energy += y[i] * y[i];
    const norm = 0.3 / Math.sqrt(Math.max(1e-12, energy / win));
    for (let i = 0; i < len; i++) y[i] *= norm;
    p = { buffer, hz };
    map.set(base, p);
    if (map.size > 24) map.delete(map.keys().next().value as number);
  }
  return { buffer: p.buffer, rate: midiToFreq(midi) / p.hz };
}

/**
 * The twang: pickup-ish EQ, a touch of amp drive, amp tremolo, a whammy wobble on long notes,
 * and a per-note spring tank (an allpass dispersion chain in a filtered feedback loop) that is
 * unplugged once the note and its drip have died.
 */
function playTwang(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): void {
  const n = new Note(ctx);
  const { buffer, rate } = twangBuffer(ctx, midi);
  const len = Math.min(2.5, Math.max(0.6, dur + 0.5));
  const stop = time + len;
  const src = n.src(ctx.createBufferSource());
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(rate, time);
  if (dur > 0.7) {
    // Whammy: a slow, shallow wobble that starts once the note has spoken.
    const wob = n.src(ctx.createOscillator());
    wob.frequency.value = 4.6;
    const wd = ctx.createGain();
    wd.gain.setValueAtTime(0, time);
    wd.gain.linearRampToValueAtTime(14, time + Math.min(dur, 1.2));
    wob.connect(wd);
    wd.connect(src.detune);
    wob.start(time);
    wob.stop(stop);
  }
  const hp = filter(ctx, 'highpass', 140);
  const body = filter(ctx, 'peaking', 1250, 1);
  body.gain.value = 4;
  const lp = filter(ctx, 'lowpass', 2500, 0.6);
  const drive = ctx.createWaveShaper();
  drive.curve = softClip(1.6);
  // Into the drive well inside its range (a wave shaper hard-limits anything past full scale).
  const pre = ctx.createGain();
  pre.gain.value = 0.4;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.6 * vel, time + 0.004);
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.12);
  src.connect(hp);
  hp.connect(body);
  body.connect(pre);
  pre.connect(drive);
  drive.connect(lp);
  lp.connect(amp);

  // Amp tremolo, slightly different speed every note.
  const trem = ctx.createGain();
  trem.gain.value = 0.72;
  const tl = n.src(ctx.createOscillator());
  tl.frequency.value = 5.2 + Math.random() * 0.8;
  const td = ctx.createGain();
  td.gain.value = 0.28;
  tl.connect(td);
  td.connect(trem.gain);
  tl.start(time);
  tl.stop(stop + 1.6);
  amp.connect(trem);
  const dest = n.to(out, pan);
  const dry = ctx.createGain();
  dry.gain.value = 0.8;
  trem.connect(dry);
  dry.connect(dest);

  // Spring tank: a dispersive allpass chain feeding two short band-limited feedback loops of
  // unrelated lengths. Two gentle loops instead of one strong one, so no single comb tooth rings.
  const send = ctx.createGain();
  send.gain.value = 0.5;
  trem.connect(send);
  let node: AudioNode = send;
  for (const hz of [700, 1300, 2100, 950]) {
    const ap = filter(ctx, 'allpass', hz, 0.55);
    node.connect(ap);
    node = ap;
  }
  const ret = ctx.createGain();
  ret.gain.value = 0.42;
  ret.connect(dest);
  n.keep(ret);
  for (const [delay, cut] of [[0.0317, 2700], [0.0433, 2300]] as const) {
    const loopIn = ctx.createGain();
    const line = ctx.createDelay(0.1);
    line.delayTime.value = delay;
    const shp = filter(ctx, 'highpass', 320);
    const slp = filter(ctx, 'lowpass', cut);
    const fb = ctx.createGain();
    fb.gain.value = 0.6;
    node.connect(loopIn);
    loopIn.connect(line);
    line.connect(shp);
    shp.connect(slp);
    slp.connect(fb);
    fb.connect(loopIn);
    slp.connect(ret);
    n.keep(fb, loopIn, line);
  }
  src.start(time);
  src.stop(stop + 1.5);
}

const thereminLast = new WeakMap<AudioNode, { midi: number; end: number }>();

/** Theremin: a near-sine that glides from its last pitch, swells in, and sings with a vibrato that grows. */
function playTheremin(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): void {
  const n = new Note(ctx);
  const m = midi < 72 ? midi + 12 : midi;
  const last = thereminLast.get(out);
  const from = last && time - last.end < 1.2 ? last.midi : m - 0.6;
  thereminLast.set(out, { midi: m, end: time + dur });
  const f = midiToFreq(m);
  const f0 = midiToFreq(from);
  const glide = last && time - last.end < 1.2 ? 0.24 : 0.12;
  const hold = Math.max(0.4, dur);
  const stop = time + hold + 0.9;
  const lp = filter(ctx, 'lowpass', 2600, 0.6);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.095 * vel, time + 0.16);
  amp.gain.setTargetAtTime(0.0001, time + hold, 0.18);
  lp.connect(amp);
  amp.connect(n.to(out, pan));
  const vib = n.src(ctx.createOscillator());
  vib.frequency.value = 5.8 + Math.random() * 0.6;
  const vd = ctx.createGain();
  vd.gain.setValueAtTime(0, time);
  vd.gain.linearRampToValueAtTime(18, time + Math.min(hold, 0.9));
  vib.connect(vd);
  vib.start(time);
  vib.stop(stop);
  for (const [mult, g] of [[1, 1], [2, 0.1], [3, 0.035]] as const) {
    const o = n.src(ctx.createOscillator());
    o.frequency.setValueAtTime(f0 * mult, time);
    o.frequency.exponentialRampToValueAtTime(f * mult, time + glide);
    vd.connect(o.detune);
    const og = ctx.createGain();
    og.gain.value = g;
    o.connect(og);
    og.connect(lp);
    o.start(time);
    o.stop(stop);
  }
}

/** The 'noirTwang' tone: the twang guitar, or the theremin while a breakdown is playing. */
export function playNoirLead(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): void {
  if (scene(ctx).section === 'breakdown') playTheremin(ctx, out, midi, time, dur, vel, pan);
  else playTwang(ctx, out, midi, time, dur, vel, pan);
}

/* ===========================================================================
 * VOICE: one low, breathy, sustained vowel
 * ========================================================================= */

const FORMANTS: Record<Vowel, [number, number, number]> = {
  ah: [700, 1100, 2600],
  oh: [450, 800, 2550],
  oo: [330, 740, 2400],
  eh: [530, 1700, 2500],
  ee: [300, 2100, 2850],
};

/** Replaces the shared chop (StyleSpec.vocal.voice): a slow-swelling breathy vowel that sags a little at its end. */
export function playNoirVoice(
  ctx: Ctx, out: AudioNode, bank: SampleBank, buffers: NoiseBuffers, midi: number, time: number, dur: number, vel: number,
  o: ChopOptions
): void {
  const n = new Note(ctx);
  const hold = Math.max(1.2, dur);
  const stop = time + hold + 1.6;
  const src = ctx.createGain();
  const { buffer, rate } = bank.ensemble('saw2', midi);
  const voice = n.src(ctx.createBufferSource());
  voice.buffer = buffer;
  voice.loop = true;
  voice.playbackRate.value = rate;
  voice.detune.setValueAtTime(-18, time);
  voice.detune.linearRampToValueAtTime(0, time + 0.5);
  voice.detune.setValueAtTime(0, time + hold * 0.8);
  voice.detune.linearRampToValueAtTime(-22, time + hold + 0.8);
  const vib = n.src(ctx.createOscillator());
  vib.frequency.value = 4.4;
  const vd = ctx.createGain();
  vd.gain.setValueAtTime(0, time);
  vd.gain.linearRampToValueAtTime(9, time + hold * 0.6);
  vib.connect(vd);
  vd.connect(voice.detune);
  vib.start(time);
  vib.stop(stop);
  const vg = ctx.createGain();
  vg.gain.value = 0.55;
  voice.connect(vg);
  vg.connect(src);
  voice.start(time, Math.random() * buffer.duration);
  voice.stop(stop);
  const breath = noise(n, ctx, buffers.pink, time, hold + 1.6);
  const bg = ctx.createGain();
  bg.gain.value = 1.3;
  breath.connect(bg);
  bg.connect(src);

  const a = FORMANTS[o.from ?? 'oo'];
  const b = FORMANTS[o.to ?? o.from ?? 'ah'];
  const sum = ctx.createGain();
  const fg = [1, 0.5, 0.18];
  const fq = [3, 4.5, 6];
  for (let i = 0; i < 3; i++) {
    const bp = filter(ctx, 'bandpass', a[i], fq[i]);
    bp.frequency.setValueAtTime(a[i], time);
    bp.frequency.exponentialRampToValueAtTime(b[i], time + hold * 0.85);
    const g = ctx.createGain();
    g.gain.value = fg[i];
    src.connect(bp);
    bp.connect(g);
    g.connect(sum);
  }
  const lp = filter(ctx, 'lowpass', 2300);
  const amp = ctx.createGain();
  const peak = 1.25 * vel;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + Math.min(1.1, hold * 0.45));
  amp.gain.setTargetAtTime(0.0001, time + hold, 0.4);
  sum.connect(lp);
  lp.connect(amp);
  amp.connect(n.to(out, (o.pan ?? 0) * 0.8));
}

/* ===========================================================================
 * TEXTURE: section-change crackle + turntable gesture, airport chime + PA wash, radio chatter
 * ========================================================================= */

/** A short burst of crackle and an abstract back-and-forth "scratch" (band-passed noise swept fast). */
function playTurntable(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, level: number, scratch: boolean): void {
  const n = new Note(ctx);
  const dest = n.to(out, -0.15);
  const cr = noise(n, ctx, buffers.vinylCrackle, time, 1.6);
  const chp = filter(ctx, 'highpass', 900);
  const clp = filter(ctx, 'lowpass', 5200);
  const ca = ctx.createGain();
  ca.gain.setValueAtTime(0.0001, time);
  ca.gain.linearRampToValueAtTime(1.4 * level, time + 0.25);
  ca.gain.linearRampToValueAtTime(0.0001, time + 1.5);
  cr.connect(chp);
  chp.connect(clp);
  clp.connect(ca);
  ca.connect(dest);
  if (!scratch) return;
  const s = noise(n, ctx, buffers.pink, time, 0.6);
  const bp = filter(ctx, 'bandpass', 600, 2.2);
  const pts: Array<[number, number]> = [[0, 520], [0.09, 2300], [0.19, 650], [0.27, 1900], [0.4, 560]];
  bp.frequency.setValueAtTime(pts[0][1], time);
  for (const [t, hz] of pts.slice(1)) bp.frequency.exponentialRampToValueAtTime(hz, time + t);
  const lp = filter(ctx, 'lowpass', 2800);
  const sa = ctx.createGain();
  sa.gain.setValueAtTime(0.0001, time);
  sa.gain.linearRampToValueAtTime(0.9 * level, time + 0.04);
  sa.gain.linearRampToValueAtTime(0.35 * level, time + 0.19);
  sa.gain.linearRampToValueAtTime(0.8 * level, time + 0.25);
  sa.gain.exponentialRampToValueAtTime(0.0001, time + 0.48);
  s.connect(bp);
  bp.connect(lp);
  lp.connect(sa);
  sa.connect(dest);
}

/** Murmur: band-limited noise shaped by two slow "syllable" LFOs, like a voice too far away to make out. */
function playMurmur(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, dur: number, level: number, centre: number, q: number,
  rates: [number, number], pan: number
): void {
  const n = new Note(ctx);
  const src = noise(n, ctx, buffers.pink, time, Math.min(4.5, dur), dur > 4.4);
  const bp = filter(ctx, 'bandpass', centre, q);
  const hp = filter(ctx, 'highpass', 320);
  const lp = filter(ctx, 'lowpass', 2900);
  const pa = filter(ctx, 'peaking', 1600, 1.4);
  pa.gain.value = 7;
  const syll = ctx.createGain();
  syll.gain.value = 0.5;
  for (const r of rates) {
    const l = n.src(ctx.createOscillator());
    l.frequency.value = r;
    const lg = ctx.createGain();
    lg.gain.value = 0.25;
    l.connect(lg);
    lg.connect(syll.gain);
    l.start(time);
    l.stop(time + dur + 0.1);
  }
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.5);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  src.connect(bp);
  bp.connect(hp);
  hp.connect(pa);
  pa.connect(lp);
  lp.connect(syll);
  syll.connect(amp);
  amp.connect(n.to(out, pan));
}

/** Two-tone arrivals-hall chime, far away, tuned to the chapter's key, then the PA murmurs softly. */
function playTannoy(ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, time: number, level: number, pan: number, key: number): void {
  const n = new Note(ctx);
  const dest = n.to(out, pan);
  const lp = filter(ctx, 'lowpass', 2400);
  lp.connect(dest);
  // Classic descending fourth / fifth chime tuned to the piece's key (around C5–A5).
  const tonic = 72 + ((key % 12) + 12) % 12;
  const hi = tonic > 78 ? tonic - 5 : tonic + 7;
  const lo = tonic > 78 ? tonic - 12 : tonic;
  [[hi, 0], [lo, 0.62]].forEach(([midi, at]) => {
    for (const [mult, g] of [[1, 1], [3, 0.08]] as const) {
      const o = n.src(ctx.createOscillator());
      o.frequency.value = midiToFreq(midi) * mult;
      const a = ctx.createGain();
      a.gain.setValueAtTime(0.0001, time + at);
      a.gain.linearRampToValueAtTime(0.55 * level * g, time + at + 0.01);
      a.gain.setTargetAtTime(0.0001, time + at + 0.02, 0.45);
      o.connect(a);
      a.connect(lp);
      o.start(time + at);
      o.stop(time + at + 2.6);
    }
  });
  playMurmur(ctx, out, buffers, time + 1.4, 4.2, level * 0.7, 950, 1.1, [3.3, 4.9], pan);
}

function onBar(b: StationBarInfo): void {
  const { ctx, mix, I, buffers } = b;
  const sc = scene(ctx);
  sc.section = b.section;
  sc.barInSection = b.barInSection;
  sc.barInPhrase = b.barInPhrase;

  // Sub pedal while the bass layer rests: the intro, the breakdown and the outro still have a floor.
  const pedal = b.section === 'intro' || b.section === 'breakdown' || b.section === 'outro';
  if (pedal && b.cfg.bass >= 0.02 && I.bass < 0.2 && I.chords > 0.05 && b.barInPhrase % 2 === 0) {
    playNoirBass(ctx, mix.bass, b.chord.rootMidi, b.time, b.barSec * 2 * 0.98, 0.56 + 0.16 * I.chords, undefined);
  }

  if (b.contrast <= 0.3) return;
  const fx = b.contrast * 0.05;
  if (b.barInSection === 0 && b.absBar > 0) {
    // The beat entering or leaving gets the scratch; the quieter changes only a breath of crackle.
    const beatMoves = b.section === 'grooveA' || b.section === 'grooveB' || b.section === 'breakdown' || b.section === 'peak2';
    playTurntable(ctx, mix.fx, buffers, b.time, fx, beatMoves);
  }
  const h = hash(b.absBar * 0.731 + b.key * 3.1);
  if (b.section === 'grooveB' && b.barInSection === 4 && h < 0.6) {
    playTannoy(ctx, mix.fx, buffers, b.time + b.barSec * 0.25, fx * 1.1, h < 0.3 ? -0.55 : 0.55, b.key);
  } else if (b.section === 'breakdown' && b.barInSection === 2 && h < 0.45) {
    // Far-off radio chatter: narrower, quicker, ending in a squelch-less fade.
    playMurmur(ctx, mix.fx, buffers, b.time, b.barSec * 1.5, fx * 0.8, 1450, 3, [6.1, 7.7], h < 0.2 ? 0.6 : -0.6);
  }
}

export const DOWNTEMPO_VOICES: StationVoices = {
  drums: playNoirDrums,
  bass: (ctx, out, midi, time, dur, vel, glideFrom) => playNoirBass(ctx, out, midi, time, dur, vel, glideFrom),
};

export const DOWNTEMPO_HOOKS: StationHooks = { bar: onBar, ownSectionFx: true };
