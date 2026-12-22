import type { StationBarInfo, StationHooks, Tone } from '../styles';
import { midiToFreq, signalRest } from '../theory';
import { voiceGainNow } from '../instruments';
import { DEFAULT_SPACE_LAYERS, effectiveSeeds, type DipLoFiConfig, type SpaceLayerId, type SpaceLayers } from '../../state';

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
 *    into a peak, a falling sine "orbit" into a breakdown;
 *  - the gliding lead (the 'sine' tone here): it slides from each note into the next, with a slow,
 *    late vibrato and a long soft tail, so the line draws arcs rather than striking notes;
 *  - arcs: now and then, inside a section, a slow tone sweeps from one chord tone to another in the
 *    middle register and fades;
 *  - two rare, quiet textures: the hull (a low metallic resonance, as if the ring creaked) and
 *    telemetry (a few soft, distant tones, now only in the outro, as the station signs off);
 *  - (v5.3) each part of the chapter has its own life, all on the same chords: a soft sub under the
 *    pedal; a beacon call through a ping-pong delay in the intro and the breakdown; in the breakdown,
 *    a Phrygian sigh (the fifth leaning to the flat sixth) while the lead falls silent and the pads open
 *    up; and in the second groove a short signal motif that answers into the lead's rests. The lead's
 *    rests and the open voicing live in the sequencer; see signalRest and openVoicing in theory.ts.
 * Everything new is placed by the deterministic hash below, never by the composition's random streams,
 * so a cable code plays the same notes as before.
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
  const sink = ctx.createGain();
  sink.gain.value = 0;
  timer.connect(sink).connect(ctx.destination);
  timer.onended = () => {
    timer.disconnect();
    sink.disconnect();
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
    const g = ctx.createGain();
    g.gain.value = 0.7;   // the shimmer a touch quieter: sparkles are colour here, not the line
    g.connect(wet);
    g.connect(h.send);
    tap = g;
    h.taps.set(wet, tap);
    h.nodes.push(tap);
  }
  return tap;
}

/* ---------------------------------------------------------------------------
 * v6: the five layers of the Sound tab's lab
 * ------------------------------------------------------------------------- */

/**
 * Each of the station's own voices sounds through one of five sub-buses, one per layer the listener can
 * switch: the nebula (drone, sub and solar wind), the pulse (the arpeggio, played by the sequencer), the
 * motif (the signal and the telemetry), the swells (open fifths, the orbit, the arcs, the Phrygian sigh and
 * the hull) and the beacon. A bus is a plain gain in front of the long hall's input. v6.0 brings the five
 * forward (BUS_ON, owner's runbook: every switch should be plainly heard): on, each sits a few dB above the
 * 5.3 balance (the nebula most, it was about 10 dB under the pads), and STATION_MIX_DB.ambient is
 * recalibrated around that; off it glides to silence in about half a second. Voices are still scheduled
 * while their layer is off, so a long drone turned back on mid-phrase is heard at once, and the composition
 * (every note of a cable code) never depends on the switches.
 *
 * Each bus also feeds a tiny analyser (never the speakers) so the Sound tab can light a dot on a layer's
 * switch while that layer is actually sounding (spaceActivity).
 */
const BUS_TC = 0.18;
/** A bus's gain when its layer is on (dB above the 5.3 balance: nebula +10, motif and beacon +9, swells +7, pulse +6). */
export const BUS_ON: Record<SpaceLayerId, number> = { nebula: 3.16, pulse: 2.0, motif: 2.82, swells: 2.24, beacon: 2.82 };
const busesByDest = new WeakMap<AudioNode, Map<SpaceLayerId, GainNode>>();
const liveBuses = new WeakMap<Ctx, Set<{ id: SpaceLayerId; g: GainNode; an: AnalyserNode | null }>>();
const layerState = new WeakMap<Ctx, SpaceLayers>();

const isOn = (ctx: Ctx, id: SpaceLayerId): boolean => (layerState.get(ctx) ?? DEFAULT_SPACE_LAYERS)[id] !== false;

function spaceBus(ctx: Ctx, id: SpaceLayerId, dest: AudioNode): AudioNode {
  let byId = busesByDest.get(dest);
  if (!byId) {
    byId = new Map();
    busesByDest.set(dest, byId);
  }
  let g = byId.get(id);
  if (!g) {
    g = ctx.createGain();
    g.gain.value = isOn(ctx, id) ? BUS_ON[id] : 0.0001;
    g.connect(dest);
    byId.set(id, g);
    let set = liveBuses.get(ctx);
    if (!set) {
      set = new Set();
      liveBuses.set(ctx, set);
    }
    // the activity meter: only on a live context (an offline render, the audit, has nobody to show it to)
    let an: AnalyserNode | null = null;
    if (typeof AudioContext !== 'undefined' && ctx instanceof AudioContext) {
      an = ctx.createAnalyser();
      an.fftSize = 256;
      g.connect(an);
    }
    set.add({ id, g, an });
  }
  return g;
}

const meterBuf = new Float32Array(256);
/**
 * How loud each layer is right now, 0..1 (RMS over the last few milliseconds, scaled so a plainly audible
 * voice reads near 1). Null when Space Ambient has no buses on this context. The Sound tab polls it a few
 * times a second while it is open.
 */
export function spaceActivity(ctx: Ctx): Record<SpaceLayerId, number> | null {
  const set = liveBuses.get(ctx);
  if (!set || !set.size) return null;
  const out: Record<SpaceLayerId, number> = { nebula: 0, pulse: 0, motif: 0, swells: 0, beacon: 0 };
  for (const { id, an } of set) {
    if (!an) continue;
    an.getFloatTimeDomainData(meterBuf);
    let sum = 0;
    for (let i = 0; i < meterBuf.length; i++) sum += meterBuf[i] * meterBuf[i];
    const rms = Math.sqrt(sum / meterBuf.length);
    out[id] = Math.max(out[id], Math.min(1, rms / 0.01));
  }
  return out;
}

/** The listener switched a layer: each of its buses glides there (no click, no restart). */
function setLayers(ctx: Ctx, cfg: DipLoFiConfig): void {
  const next = { ...DEFAULT_SPACE_LAYERS, ...(cfg.spaceLayers ?? {}) };
  const prev = layerState.get(ctx);
  layerState.set(ctx, next);
  if (prev && (Object.keys(next) as SpaceLayerId[]).every((k) => prev[k] === next[k])) return;
  const now = ctx.currentTime;
  for (const { id, g } of liveBuses.get(ctx) ?? []) {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
    g.gain.setTargetAtTime(next[id] ? BUS_ON[id] : 0.0001, now, BUS_TC);
  }
}

/** The piece ends (another station or cable code): the halls' loops die away and every bus and hall is unplugged. */
function teardown(ctx: Ctx): void {
  const byLayer = liveHalls.get(ctx);
  if (byLayer) {
    for (const h of byLayer.values()) retireHall(ctx, h);
    byLayer.clear();
  }
  const buses = liveBuses.get(ctx);
  if (buses && buses.size) {
    const old = [...buses];
    buses.clear();
    const timer = ctx.createConstantSource();
    timer.offset.value = 0;
    const sink = ctx.createGain();
    sink.gain.value = 0;
    timer.connect(sink).connect(ctx.destination);
    timer.onended = () => {
      timer.disconnect();
      sink.disconnect();
      for (const { g, an } of old) { g.disconnect(); an?.disconnect(); }
    };
    timer.start(ctx.currentTime);
    timer.stop(ctx.currentTime + 8);
  }
}

/** Live and dead node counts the lab's leak test reads (scripts and test pages only). */
export function ambientLiveCounts(ctx: Ctx): { halls: number; buses: number } {
  return { halls: liveHalls.get(ctx)?.size ?? 0, buses: liveBuses.get(ctx)?.size ?? 0 };
}

/** Development and tests: each lab bus's current gain, by layer (BUS_ON when on, 0.0001 off). */
export function ambientBusLevels(ctx: Ctx): Array<{ id: SpaceLayerId; gain: number; node: GainNode }> {
  return [...(liveBuses.get(ctx) ?? [])].map(({ id, g }) => ({ id, gain: g.gain.value, node: g }));
}

/* ---------------------------------------------------------------------------
 * Nebula drone
 * ------------------------------------------------------------------------- */

/**
 * One drone a phrase, cross-fading into the next. `until` caps its end (the chapter's end plus a short
 * crossfade): the whole shape, bloom and fade, is then drawn in proportion over the shorter life.
 */
function playNebula(ctx: Ctx, out: AudioNode, root: number, time: number, phraseSec: number, level: number, seedPhase: number, until: number, phrygian = false): void {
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
  const haloNotes = phrygian ? ([[24, 3], [31, 2]] as const) : ([[24, 3], [26, -4], [31, 2]] as const);
  for (const [semi, cents] of haloNotes) {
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

/* ---------------------------------------------------------------------------
 * The gliding lead
 * ------------------------------------------------------------------------- */

/** The last gliding note per output: where the next one slides from. */
const lastGlide = new WeakMap<AudioNode, { midi: number; start: number; end: number }>();

/**
 * The gliding lead: a sine with a quiet detuned twin and a soft triangle, low-passed, that slides from the
 * previous note (when it ended less than three seconds ago) or scoops up a whole tone into a fresh phrase.
 * The slide is slower for wider leaps. Vibrato comes in late and slow; the tail is long and soft. A note
 * that starts with another (the peak's harmony) is its own voice and does not slide.
 */
function playGlide(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const prev = lastGlide.get(out);
  const together = !!prev && Math.abs(time - prev.start) < 0.05;
  const from = together ? midi : prev && time - prev.end < 3 && time >= prev.start ? prev.midi : midi - 2;
  if (!together) lastGlide.set(out, { midi, start: time, end: time + dur });
  const leap = Math.abs(midi - from);
  const slide = leap === 0 ? 0 : Math.min(dur * 0.45, 0.35 + leap * 0.07);
  const f0 = midiToFreq(from), f1 = midiToFreq(midi);
  const stop = time + dur + 3.2;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.6;
  lp.frequency.setValueAtTime(1500, time);
  lp.frequency.linearRampToValueAtTime(2100, time + Math.min(dur, 2));
  const amp = ctx.createGain();
  const peak = 0.3 * vel * voiceGainNow();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.32);
  amp.gain.setTargetAtTime(peak * 0.8, time + 0.4, 0.8);
  amp.gain.setTargetAtTime(0.0001, time + dur, 0.75);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  lp.connect(amp);
  amp.connect(p);
  p.connect(out);
  sinks.push(lp, amp, p);

  const vib = ctx.createOscillator();
  vib.frequency.value = 4.3;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, time);
  depth.gain.setValueAtTime(0, time + Math.min(0.9, dur * 0.4));
  depth.gain.linearRampToValueAtTime(f1 * 0.005, time + Math.min(2, dur * 0.8));
  vib.connect(depth);
  sinks.push(depth);
  track(vib);
  vib.start(time);
  vib.stop(stop);

  for (const [wave, mult, cents, g] of [['sine', 1, 0, 0.82], ['sine', 1, -7, 0.3], ['triangle', 1, 5, 0.16], ['sine', 2, 3, 0.07]] as const) {
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f0 * mult, time);
    if (slide > 0) o.frequency.exponentialRampToValueAtTime(f1 * mult, time + slide);
    o.detune.value = cents;
    depth.connect(o.frequency);
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn);
    gn.connect(lp);
    sinks.push(gn);
    track(o);
    o.start(time);
    o.stop(stop);
  }
}

function tone(ctx: BaseAudioContext, t: Tone, out: AudioNode, midi: number, time: number, dur: number, vel: number, pan: number): boolean {
  if (t !== 'sine') return false;
  playGlide(ctx, out, midi, time, dur, vel, pan);
  return true;
}

/* ---------------------------------------------------------------------------
 * Arcs, the hull and telemetry
 * ------------------------------------------------------------------------- */

/** A slow tone sweeping from one pitch to another over most of `dur`, then fading: an arc across the sky. */
function playArc(ctx: Ctx, out: AudioNode, from: number, to: number, time: number, dur: number, level: number, panFrom: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const stop = time + dur + 0.1;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 1.4;
  lp.frequency.setValueAtTime(500, time);
  lp.frequency.exponentialRampToValueAtTime(1900, time + dur * 0.55);
  lp.frequency.exponentialRampToValueAtTime(700, time + dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.35);
  amp.gain.setValueAtTime(level, time + dur * 0.6);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  const p = ctx.createStereoPanner();
  p.pan.setValueAtTime(panFrom, time);
  p.pan.linearRampToValueAtTime(-panFrom, time + dur);
  lp.connect(amp);
  amp.connect(p);
  p.connect(out);
  sinks.push(lp, amp, p);
  for (const [wave, mult, cents, g] of [['sine', 1, -4, 0.6], ['sine', 1, 4, 0.6], ['triangle', 0.5, 0, 0.25]] as const) {
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(midiToFreq(from) * mult, time);
    o.frequency.exponentialRampToValueAtTime(midiToFreq(to) * mult, time + dur * 0.7);
    o.detune.value = cents;
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn);
    gn.connect(lp);
    sinks.push(gn);
    track(o);
    o.start(time);
    o.stop(stop);
  }
}

/** The hull: pink noise through three narrow, inharmonic low resonances that drift a little, swelling and fading. */
function playHull(ctx: Ctx, out: AudioNode, noise: AudioBuffer, root: number, time: number, dur: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.3);
  amp.gain.linearRampToValueAtTime(0.0001, time + dur);
  amp.connect(out);
  sinks.push(amp);
  const base = midiToFreq(root + 12);
  for (const [ratio, g, drift] of [[1, 1, 0.985], [1.59, 0.7, 1.012], [2.43, 0.45, 0.99]] as const) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 38;
    bp.frequency.setValueAtTime(base * ratio, time);
    bp.frequency.linearRampToValueAtTime(base * ratio * drift, time + dur);
    const gn = ctx.createGain();
    gn.gain.value = g * 26;   // a narrow band of noise is quiet: bring it up to be heard at all
    src.connect(bp);
    bp.connect(gn);
    gn.connect(amp);
    sinks.push(bp, gn);
  }
  track(src);
  src.start(time, (root * 0.37) % 2);
  src.stop(time + dur + 0.05);
}

/** Telemetry: a few soft tones from far off, two pitches a fourth apart, through the long hall. */
function playTelemetry(ctx: Ctx, out: AudioNode, midi: number, time: number, count: number, level: number, pan: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  p.connect(out);
  sinks.push(p);
  for (let i = 0; i < count; i++) {
    const t = time + i * 0.34;
    const o = ctx.createOscillator();
    o.frequency.value = midiToFreq(i % 2 === 0 ? midi : midi - 5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.035);
    g.gain.setTargetAtTime(0.0001, t + 0.09, 0.07);
    o.connect(g);
    g.connect(p);
    sinks.push(g);
    track(o);
    o.start(t);
    o.stop(t + 0.6);
  }
}

/** The pitch class `pc` in [lo, lo + 12). */
const placeIn = (pc: number, lo: number): number => lo + ((((pc - lo) % 12) + 12) % 12);

/** A small number from the melody's seed (its cable code), so each code places its arcs, hull and telemetry its own way. */
const offsets = new Map<string, number>();
function seedOffset(seed: string): number {
  let o = offsets.get(seed);
  if (o === undefined) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
    o = h % 7919;
    offsets.set(seed, o);
  }
  return o;
}

/** Deterministic 0..1 hash so the same cable code twinkles the same way. */
const hash = (n: number): number => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function onBar(b: StationBarInfo): void {
  const { ctx, mix, I } = b;
  if (I.chords <= 0.05) return;
  const chordsHall = hall(ctx, 'chords', mix.chords);
  const nebula = spaceBus(ctx, 'nebula', chordsHall);
  const swells = spaceBus(ctx, 'swells', chordsHall);
  const phraseSec = b.phraseBars * b.barSec;
  // C2..B2: the station's own keys (D to A) sit where they always did, and C sits at the bottom, not an
  // octave up at C3, where the drone and its halo went thin and bright
  const pedal = 36 + (((b.key % 12) + 12) % 12);
  // a drone ends with its chapter (with an eight-second crossfade): the next chapter may change key
  const chapterEnd = b.time + b.chapterBarsLeft * b.barSec;

  if (b.barInPhrase === 0) {
    const phase = (b.absBar * 0.618) % 1;
    playNebula(ctx, nebula, pedal, b.time, phraseSec, 0.13 + I.chords * 0.16, phase, chapterEnd + 8, !!b.scale?.includes(1) && !b.scale.includes(2));
    playSub(ctx, nebula, pedal - 12, b.time, Math.min(phraseSec * 1.55, chapterEnd + 8 - b.time), 0.07 + I.chords * 0.05);
    const windDur = Math.min(phraseSec * 0.7, chapterEnd + 4 - (b.time + b.barSec));
    if (I.chords > 0.5 && windDur > 8) playSolarWind(ctx, nebula, b.buffers.pink, b.time + b.barSec, windDur, 0.1 * I.chords, phase > 0.5);
  }

  // A few glints per bar, more as the lead layer opens up; chord tones up in the 2-4 kHz octave.
  if (I.melody > 0.05) {
    const melody = hall(ctx, 'melody', mix.melody);
    const count = Math.floor(hash(b.absBar) * (0.5 + I.melody * 1.8));   // fewer than before: colour, not a line
    for (let i = 0; i < count; i++) {
      const r = hash(b.absBar * 7 + i * 13 + 1);
      const pc = b.chord.pcs[Math.floor(r * b.chord.pcs.length)];
      const midi = 84 + (((pc % 12) + 12) % 12);   // C6..B6, lower than before (C7..B7): no needles
      playGlint(ctx, melody, midi, b.time + hash(b.absBar * 3 + i) * b.barSec, 0.018 + 0.02 * I.melody, (r - 0.5) * 1.4);
    }
  }

  if (b.barInSection === 0 && b.contrast > 0.3) {
    if (b.section === 'peak' || b.section === 'peak2') {
      playSwell(ctx, swells, pedal, b.time, b.barSec * 3, 0.05 * b.contrast);
    } else if (b.section === 'breakdown') {
      playOrbit(ctx, swells, pedal, b.time, b.barSec * 2.5, 0.05 * b.contrast);
    }
  }

  const left = b.chapterBarsLeft;
  const pcs = b.chord.pcs;
  const n = b.absBar + seedOffset(effectiveSeeds(b.cfg).melody);   // this code's own bar count, for the hash
  // Arcs: twice a phrase a chance of one, inside the grooves and peaks (falling, in the breakdown), from one
  // chord tone in the middle register to another a fourth to an octave away, over about four bars.
  const arcBars = 4;
  if ((b.barInPhrase === 3 || b.barInPhrase === 13) && left > arcBars && b.section !== 'intro' && b.section !== 'outro') {
    const r = hash(n * 5 + 2);
    const odds = b.section === 'breakdown' ? 0.5 : 0.6;
    if (r < odds) {
      const a = placeIn(pcs[Math.floor(hash(n * 9 + 4) * pcs.length)], 60);
      const span = [5, 7, 12][Math.floor(hash(n * 13 + 6) * 3)];
      const up = b.section !== 'breakdown' && hash(n * 17 + 8) < 0.7;
      const [from, to] = up ? [a, a + span] : [a + span, a];
      playArc(ctx, swells, from, to, b.time + b.barSec * 0.5, b.barSec * arcBars, (0.05 + 0.04 * I.chords) * (0.6 + 0.4 * b.contrast), r < odds / 2 ? -0.6 : 0.6);
    }
  }
  // The hull: about one phrase in five, mid-phrase, never in the intro.
  if (b.barInPhrase === 7 && b.section !== 'intro' && left > 3 && hash(n * 11 + 3) < 0.2) {
    playHull(ctx, swells, b.buffers.pink, pedal, b.time, b.barSec * 3, 0.05 + 0.03 * I.chords);
  }
  // Each part of the chapter has its own life. Telemetry: the station signing off, in the outro, every other phrase.
  if (b.barInPhrase === 11 && I.melody > 0.05 && b.section === 'outro' && hash(n * 19 + 5) < 0.5) {
    const melody = spaceBus(ctx, 'motif', hall(ctx, 'melody', mix.melody));
    const m = placeIn(pcs[Math.floor(hash(n * 23 + 1) * pcs.length)], 76);
    playTelemetry(ctx, melody, m, b.time + b.barSec * (0.25 + 0.5 * hash(n * 29)), 3 + Math.floor(hash(n * 31) * 3), 0.05 + 0.03 * I.melody, hash(n * 37) < 0.5 ? -0.75 : 0.75);
  }
  // The beacon: a call through a ping-pong delay, once as the intro settles and twice in the breakdown.
  const beaconHere = (b.section === 'intro' && b.barInSection === 3) || (b.section === 'breakdown' && (b.barInSection === 1 || b.barInSection === 6));
  if (beaconHere && I.melody > 0.05 && left > 3) {
    const melody = spaceBus(ctx, 'beacon', hall(ctx, 'melody', mix.melody));
    const m = placeIn(pcs[Math.floor(hash(n * 43 + 2) * pcs.length)], 67);
    const fifth = hash(n * 47 + 3) < 0.5;
    playBeacon(ctx, melody, m, fifth ? m - 7 : m - 1, b.time + b.barSec * 0.4, (b.barSec / 4) * 0.75, 0.05 + 0.025 * I.melody);
  }
  // The signal: in the second groove the station answers into the lead's rests with a short, fragile motif.
  if (I.melody > 0.05 && b.section === 'grooveB' && left > 3) {
    const start = b.absBar - b.barInSection;
    const seed = b.cfg.seed;
    if (signalRest(b.barInSection, start, seed) && (b.barInSection === 0 || !signalRest(b.barInSection - 1, start, seed))) {
      let len = 1;
      while (len < 6 && signalRest(b.barInSection + len, start, seed)) len++;
      const shape = SIGNALS[Math.floor(hash(seedOffset(effectiveSeeds(b.cfg).melody) + b.key * 7) * SIGNALS.length)];
      const root = placeIn(((b.key % 12) + 12) % 12, 60);
      const each = (Math.min(len, 3) * b.barSec) / shape.length;
      const melody = spaceBus(ctx, 'motif', hall(ctx, 'melody', mix.melody));
      shape.forEach((iv, i) => playSignal(ctx, melody, root + iv, b.time + b.barSec * 0.25 + i * each, each * 1.15, 0.07 + 0.03 * I.melody));
    }
  }
  // The breakdown's sigh: the fifth leans to the flat sixth (Phrygian), the same chord made colder.
  if (b.section === 'breakdown' && b.barInSection === 2 && left > 5) {
    const r = placeIn(((b.chord.rootMidi % 12) + 12) % 12, 55);
    playArc(ctx, swells, r + 7, r + 8, b.time, b.barSec * 4, 0.04 + 0.03 * I.chords, -0.3);
  }
}

/** The signal's shapes, in semitones over the key: one per code, chosen by its melody seed. */
const SIGNALS: readonly number[][] = [[0, 7, 8, 7], [0, 14, 5, 0], [0, 3, 7, 5, 3], [7, 5, 3, 0]];

/** A very soft sine an octave under the pedal, for weight under the phrase. */
function playSub(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, level: number): void {
  const o = ctx.createOscillator();
  o.frequency.value = midiToFreq(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(level, time + dur * 0.35);
  g.gain.setValueAtTime(level, time + dur * 0.8);
  g.gain.linearRampToValueAtTime(0.0001, time + dur);
  o.connect(g).connect(out);
  o.onended = () => { o.disconnect(); g.disconnect(); };
  o.start(time);
  o.stop(time + dur + 0.05);
}

/** The signal voice: a slow-attack, drifting sine and triangle with a soft filtered saw. */
function playSignal(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + Math.min(1.2, dur * 0.4));
  amp.gain.setTargetAtTime(0.0001, time + dur * 0.75, dur * 0.18);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1400;
  lp.connect(amp).connect(out);
  sinks.push(amp, lp);
  const drift = ctx.createOscillator();
  drift.frequency.value = 0.21;
  const dg = ctx.createGain();
  dg.gain.value = 6;
  drift.connect(dg);
  sinks.push(dg);
  const stop = time + dur * 1.6;
  for (const [wave, cents, g] of [['sine', 0, 0.6], ['triangle', 6, 0.25], ['sawtooth', -5, 0.12]] as const) {
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.value = midiToFreq(midi);
    o.detune.value = cents;
    dg.connect(o.detune);
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn).connect(lp);
    sinks.push(gn);
    track(o);
    o.start(time);
    o.stop(stop);
  }
  track(drift);
  drift.start(time);
  drift.stop(stop);
}

/** The beacon: two long tones (a falling semitone or an open fifth) through a dotted-eighth ping-pong delay. */
function playBeacon(ctx: Ctx, out: AudioNode, a: number, bMidi: number, time: number, dly: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const merge = ctx.createChannelMerger(2);
  merge.connect(out);
  const dl = ctx.createDelay(2);
  const dr = ctx.createDelay(2);
  dl.delayTime.value = dly;
  dr.delayTime.value = dly;
  const fl = ctx.createGain();
  const fr = ctx.createGain();
  fl.gain.value = 0.5;
  fr.gain.value = 0.5;
  const tone = ctx.createGain();
  tone.connect(dl);
  dl.connect(merge, 0, 0);
  dl.connect(fl).connect(dr);
  dr.connect(merge, 0, 1);
  dr.connect(fr).connect(dl);
  tone.connect(out);
  sinks.push(merge, dl, dr, fl, fr, tone);
  for (const [m, t] of [[a, time], [bMidi, time + 1.6]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = midiToFreq(m);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.25);
    g.gain.setTargetAtTime(0.0001, t + 0.9, 0.35);
    o.connect(g).connect(tone);
    sinks.push(g);
    track(o);
    o.start(t);
    o.stop(t + 3);
  }
  // the echoes ring on after the tones: a silent source keeps the loop until they have died away
  const keep = ctx.createConstantSource();
  keep.offset.value = 0;
  const kg = ctx.createGain();
  kg.gain.value = 0;
  keep.connect(kg).connect(out);
  sinks.push(kg);
  track(keep);
  keep.start(time);
  keep.stop(time + 10);
}

export const AMBIENT_HOOKS: StationHooks = {
  // Voices keep the stock hall only: their own long tails plus a second hall cost more than they add.
  out: (ctx, layer, out) => (layer === 'vocals' ? out : hall(ctx, layer, out)),
  wet: hallWet,
  tone,
  bar: onBar,
  ownSectionFx: true,
  // v6: the lab. The sequencer's pulse arpeggio asks for its bus here; the switches arrive through `layers`.
  bus: (ctx, id, out) => (id === 'pulse' ? spaceBus(ctx, 'pulse', out) : out),
  layers: setLayers,
  teardown,
};

/** Development and tests: the station's voices on their own (scripts and test pages only). */
export const AMBIENT_VOICES = { playNebula, playArc, playHull, playTelemetry, playGlide, playGlint };
