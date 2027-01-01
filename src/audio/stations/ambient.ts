import type { StationBarInfo, StationHooks, Tone } from '../styles';
import type { Mix } from '../effects';
import { foldedHall, hallScale } from '../foldedHall';
import { midiToFreq } from '../theory';
import { hushTakes, playTake, rehearseTakes, type Take } from '../singer';
import { farVoiceTake } from './farVoice';
import { DEFAULT_SPACE_LAYERS, effectiveSeeds, type DipLoFiConfig, type SpaceLayerId, type SpaceLayers } from '../../state';

/**
 * Space Ambient v2 station engine (Mass Effect x Futurescapes).
 *
 * Completely self-contained (`ownMix: true`): every single voice routes through one of the six
 * Sound Lab sub-buses, so every switch in the Mix tab truly controls the music you hear (and
 * muting all six brings true silence).
 *
 *   1. nebula  -> mix.bass    (clean C1/C2 anchor + slow 18 s resonant LP saw sweep)
 *   2. pulse   -> mix.chords  (dark syncopated analog arp + dotted-8th 1050 Hz echo, from bar 0)
 *   3. swells  -> mix.chords  (austere open-5th/Phrygian swells + low drawn-out Cold Holo-Bloom)
 *   4. motif   -> mix.melody  (mid-register A3-E5 CS-80 motif + Star Chart Chime FM flourish)
 *   5. beacon  -> mix.melody  (3.4 s semitone-gliding beacon + Phosphor Telemetry sonar blip)
 *   6. strings -> mix.melody  (bowed cello/viola/violin carrying a real 4-act musical arc)
 *
 * Beside the six there is a far-off voice on the Voices slider (mix.vocals): one long breath a few times a
 * chapter, mostly hall. It is silent when all six layers are off, so an empty lab is still true silence.
 *
 * Glass tones (with the motif) mark some of the chord changes. In every other chapter the peak ends in a near silence:
 * the layers fall away to one held string note, and the strings lead them back in (see NEAR_SILENCE).
 *
 * Deep-space hall: a true stereo 7.5 s dark-velvet ConvolverNode IR (45 ms pre-delay, 115 Hz
 * high-pass, progressive two-pole damping 1850 Hz -> 407 Hz) matching space_ambient_full_arc.html.
 *
 * Variety & determinism: every chapter rotates key, ascent path, horizon payoff family (including
 * occasional austere no-major-release chapters), pulse cell, CS-80 phrase, flourish choice, and
 * string orchestration purely from the cable code's deterministic hash. Zero Math.random().
 */

type Ctx = BaseAudioContext;

/** Minimal note lifetime: unplug disposable per-note sinks once every source has ended. */
function lifetime(sinks: AudioNode[]): (src: AudioScheduledSourceNode) => void {
  let pending = 0;
  return (src) => {
    pending++;
    src.onended = () => {
      if (--pending > 0) return;
      for (const n of sinks) {
        try { n.disconnect(); } catch { /* already gone */ }
      }
    };
  };
}

function scheduleUnplug(ctx: Ctx, delaySec: number, nodes: AudioNode[], also?: () => void): void {
  const now = ctx.currentTime;
  const timer = ctx.createConstantSource();
  timer.offset.value = 0;
  const sink = ctx.createGain();
  sink.gain.value = 0;
  timer.connect(sink).connect(ctx.destination);
  timer.onended = () => {
    try { timer.disconnect(); } catch { /* noop */ }
    try { sink.disconnect(); } catch { /* noop */ }
    for (const n of nodes) {
      try { n.disconnect(); } catch { /* noop */ }
    }
    also?.();
  };
  timer.start(now);
  timer.stop(now + delaySec);
}

/* ---------------------------------------------------------------------------
 * Dark velvet deep-space hall (7.5 s stereo ConvolverNode IR, 45 ms pre-delay)
 * ------------------------------------------------------------------------- */

const velvetIRCache = new Map<number, AudioBuffer>();

function makeVelvetIR(ctx: Ctx): AudioBuffer {
  const sr = ctx.sampleRate;
  const hit = velvetIRCache.get(sr);
  if (hit) return hit;
  const len = Math.floor(sr * 7.5);
  const pre = Math.floor(sr * 0.045);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0, lp2 = 0, hpS = 0, hpP = 0;
    let seed = ch === 0 ? 123456789 : 987654321;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0xffffffff) * 2 - 1;
    const hpA = Math.exp((-2 * Math.PI * 115) / sr);
    for (let i = pre; i < len; i++) {
      const p = (i - pre) / Math.max(1, len - pre);
      const env = Math.pow(1 - p, 2.0) * Math.min(1, (i - pre) / (sr * 0.032));
      const cutoff = 1850 * (0.22 + 0.78 * Math.pow(1 - p, 1.55));
      const a = Math.min(0.95, (2 * Math.PI * cutoff) / sr);
      const x0 = rand();
      const x = hpA * (hpS + x0 - hpP);
      hpP = x0;
      hpS = x;
      lp += a * (x - lp);
      lp2 += a * 0.72 * (lp - lp2);
      data[i] = lp2 * env * 0.78;
    }
  }
  velvetIRCache.set(sr, buf);
  return buf;
}

/** How much of each layer goes into the hall. */
const HALL_SEND = { bass: 0.52, chords: 0.82, melody: 0.82, vocals: 1.5 } as const;

interface HallEntry {
  mix: Mix;
  sends: Array<{ from: AudioNode; send: GainNode }>;
  wet: GainNode;
  nodes: AudioNode[];
}

const liveHalls = new WeakMap<Ctx, HallEntry>();

function retireHall(ctx: Ctx): void {
  const h = liveHalls.get(ctx);
  if (!h) return;
  liveHalls.delete(ctx);
  const now = ctx.currentTime;
  // The layers it listens to carry on into the next piece, so the sends close at once and the tail fades.
  for (const { send } of h.sends) {
    send.gain.cancelScheduledValues(now);
    send.gain.setValueAtTime(send.gain.value, now);
    send.gain.linearRampToValueAtTime(0, now + 0.02);
  }
  h.wet.gain.cancelScheduledValues(now);
  h.wet.gain.setValueAtTime(h.wet.gain.value, now);
  h.wet.gain.setTargetAtTime(0, now, 0.38);
  scheduleUnplug(ctx, 4.8, h.nodes, () => {
    for (const { from, send } of h.sends) {
      try { from.disconnect(send); } catch { /* already gone */ }
    }
  });
}

/**
 * The station's one hall, shared by bass, chords, melody and the voice (a convolver this long is most of the station's
 * processing, so three of them cost three times as much for the same sound). It is fed after each layer's slider.
 */
function ensureHall(ctx: Ctx, mix: Mix): void {
  if (liveHalls.get(ctx)?.mix === mix) return;
  retireHall(ctx);
  const ir = makeVelvetIR(ctx);
  const hall = foldedHall(ctx, ir, 2.1, [[1500, 0.66], [900, 0.23]], hallScale(ir));
  const conv = hall.input;
  const wet = hall.output;
  wet.connect(mix.hall.into);
  const sends = (Object.keys(HALL_SEND) as Array<keyof typeof HALL_SEND>).map((layer) => {
    const from = mix.hall.from[layer];
    const send = ctx.createGain();
    send.gain.value = HALL_SEND[layer];
    from.connect(send).connect(conv);
    return { from, send };
  });
  liveHalls.set(ctx, { mix, sends, wet, nodes: [...sends.map((s) => s.send), ...hall.nodes] });
}

/* ---------------------------------------------------------------------------
 * Six Sound Lab sub-buses + activity meters + shared tempo-synced echoes
 * ------------------------------------------------------------------------- */

const BUS_TC = 0.18;
export const BUS_ON: Record<SpaceLayerId, number> = {
  nebula: 0.90,
  pulse: 0.44,
  swells: 0.86,
  motif: 0.64,
  beacon: 0.72,
  strings: 1.00,
};

const busesByDest = new WeakMap<AudioNode, Map<SpaceLayerId, GainNode>>();
const liveBuses = new WeakMap<Ctx, Set<{ id: SpaceLayerId; g: GainNode; an: AnalyserNode | null }>>();
const layerState = new WeakMap<Ctx, SpaceLayers>();
/** One gate behind each layer's bus, for the near silence. The buses themselves belong to the lab's switches. */
const liveGates = new WeakMap<Ctx, Set<{ id: SpaceLayerId; gate: GainNode }>>();

interface DelayRig {
  inNode: AudioNode;
  dl: DelayNode;
  dr: DelayNode;
  nodes: AudioNode[];
}

const beaconDelays = new WeakMap<AudioNode, DelayRig>();
const pulseDelays = new WeakMap<AudioNode, DelayRig>();
const liveDelays = new WeakMap<Ctx, DelayRig[]>();

const isOn = (ctx: Ctx, id: SpaceLayerId): boolean => (layerState.get(ctx) ?? DEFAULT_SPACE_LAYERS)[id] !== false;

function spaceBus(ctx: Ctx, id: SpaceLayerId, dest: AudioNode, gated = true): AudioNode {
  let byId = busesByDest.get(dest);
  if (!byId) {
    byId = new Map();
    busesByDest.set(dest, byId);
  }
  let g = byId.get(id);
  if (!g) {
    g = ctx.createGain();
    g.gain.value = isOn(ctx, id) ? BUS_ON[id] : 0.0001;
    const gate = ctx.createGain();
    g.connect(gate).connect(dest);
    let gates = liveGates.get(ctx);
    if (!gates) {
      gates = new Set();
      liveGates.set(ctx, gates);
    }
    if (gated) gates.add({ id, gate });
    byId.set(id, g);
    let set = liveBuses.get(ctx);
    if (!set) {
      set = new Set();
      liveBuses.set(ctx, set);
    }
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

function getPingPong(ctx: Ctx, dest: AudioNode, dlySec: number): AudioNode {
  let rig = beaconDelays.get(dest);
  if (!rig) {
    const inNode = ctx.createGain();
    const dl = ctx.createDelay(2.0);
    const dr = ctx.createDelay(2.0);
    dl.delayTime.value = Math.min(1.9, dlySec);
    dr.delayTime.value = Math.min(1.9, dlySec);
    const lpL = ctx.createBiquadFilter(); lpL.type = 'lowpass'; lpL.frequency.value = 1720;
    const lpR = ctx.createBiquadFilter(); lpR.type = 'lowpass'; lpR.frequency.value = 1480;
    const fbL = ctx.createGain(); fbL.gain.value = 0.54;
    const fbR = ctx.createGain(); fbR.gain.value = 0.54;
    const panL = ctx.createStereoPanner(); panL.pan.value = -0.68;
    const panR = ctx.createStereoPanner(); panR.pan.value = 0.68;
    inNode.connect(dl);
    dl.connect(lpL); lpL.connect(panL); panL.connect(dest);
    lpL.connect(fbL); fbL.connect(dr);
    dr.connect(lpR); lpR.connect(panR); panR.connect(dest);
    lpR.connect(fbR); fbR.connect(dl);
    rig = { inNode, dl, dr, nodes: [inNode, dl, dr, lpL, lpR, fbL, fbR, panL, panR] };
    beaconDelays.set(dest, rig);
    const list = liveDelays.get(ctx) ?? [];
    list.push(rig);
    liveDelays.set(ctx, list);
  } else {
    const target = Math.max(0.15, Math.min(1.9, dlySec));
    rig.dl.delayTime.setTargetAtTime(target, ctx.currentTime, 0.25);
    rig.dr.delayTime.setTargetAtTime(target, ctx.currentTime, 0.25);
  }
  return rig.inNode;
}

function getPulseEcho(ctx: Ctx, dest: AudioNode, dlySec: number): AudioNode {
  let rig = pulseDelays.get(dest);
  if (!rig) {
    const inNode = ctx.createGain();
    const dl = ctx.createDelay(2.0);
    dl.delayTime.value = Math.min(1.9, dlySec);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1050;
    const fb = ctx.createGain(); fb.gain.value = 0.42;
    inNode.connect(dl);
    dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(dest);
    rig = { inNode, dl, dr: dl, nodes: [inNode, dl, lp, fb] };
    pulseDelays.set(dest, rig);
    const list = liveDelays.get(ctx) ?? [];
    list.push(rig);
    liveDelays.set(ctx, list);
  } else {
    rig.dl.delayTime.setTargetAtTime(Math.max(0.15, Math.min(1.9, dlySec)), ctx.currentTime, 0.25);
  }
  return rig.inNode;
}

const meterBuf = new Float32Array(256);
export function spaceActivity(ctx: Ctx): Record<SpaceLayerId, number> | null {
  const set = liveBuses.get(ctx);
  if (!set || !set.size) return null;
  const out: Record<SpaceLayerId, number> = { nebula: 0, pulse: 0, motif: 0, swells: 0, beacon: 0, strings: 0 };
  for (const { id, an } of set) {
    if (!an) continue;
    an.getFloatTimeDomainData(meterBuf);
    let sum = 0;
    for (let i = 0; i < meterBuf.length; i++) sum += meterBuf[i] * meterBuf[i];
    const rms = Math.sqrt(sum / meterBuf.length);
    out[id] = Math.max(out[id], Math.min(1, rms / 0.015));
  }
  return out;
}

function setLayers(ctx: Ctx, cfg: DipLoFiConfig): void {
  if (cfg.vocals < 0.02) hushTakes(ctx);
  const next = { ...DEFAULT_SPACE_LAYERS, ...(cfg.spaceLayers ?? {}) };
  const prev = layerState.get(ctx);
  layerState.set(ctx, next);
  if (prev && (Object.keys(next) as SpaceLayerId[]).every((k) => prev[k] === next[k])) return;
  if (!Object.values(next).some(Boolean)) hushTakes(ctx); // an empty lab is silent, the far-off voice too
  const now = ctx.currentTime;
  for (const { id, g } of liveBuses.get(ctx) ?? []) {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
    g.gain.setTargetAtTime(next[id] ? BUS_ON[id] : 0.0001, now, BUS_TC);
  }
}

interface NebulaHandle {
  amp: GainNode;
  out: AudioNode;
  rootMidi: number;
  oscs: Array<{ osc: OscillatorNode; semi: number }>;
  allOscs: OscillatorNode[];
  nodes: AudioNode[];
  dead: boolean;
}

const liveNebulas = new WeakMap<Ctx, NebulaHandle>();

function retireNebula(ctx: Ctx, h: NebulaHandle): void {
  if (h.dead) return;
  h.dead = true;
  const now = ctx.currentTime;
  h.amp.gain.cancelScheduledValues(now);
  h.amp.gain.setValueAtTime(h.amp.gain.value, now);
  h.amp.gain.setTargetAtTime(0.0001, now, 0.35);
  for (const o of h.allOscs) {
    try { o.stop(now + 2.4); } catch { /* already stopped */ }
  }
  scheduleUnplug(ctx, 2.8, h.nodes);
}

/** Continuous C1/C2 Deep Nebula drone matching space_ambient_full_arc.html, gliding cleanly between chapters. */
function ensureNebula(ctx: Ctx, out: AudioNode, rootMidi: number, time: number, level: number): void {
  let h = liveNebulas.get(ctx);
  // A new rig fades in from silence: its quiet start is set at `time`, so it must not be cancelled below.
  const fresh = !h || h.dead || h.out !== out;
  if (!h || fresh) {
    if (h && !h.dead) retireNebula(ctx, h);
    const amp = ctx.createGain();
    amp.gain.value = 0.0001;
    amp.gain.setValueAtTime(0.0001, time);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;
    lp.Q.value = 2.4;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 1 / 18;
    const amt = ctx.createGain();
    amt.gain.value = 165;
    lfo.connect(amt);
    amt.connect(lp.frequency);
    const nebMix = ctx.createGain();
    nebMix.gain.value = 0.65;
    nebMix.connect(lp);
    lp.connect(amp);
    amp.connect(out);

    const nodes: AudioNode[] = [amp, lp, lfo, amt, nebMix];
    const oscs: Array<{ osc: OscillatorNode; semi: number }> = [];
    const allOscs: OscillatorNode[] = [lfo];
    const defs: Array<[OscillatorType, number, number, number, boolean]> = [
      ['sine', -12, 0, 0.38, true],
      ['sine', 0, 0, 0.32, true],
      ['sawtooth', 0, -7, 0.16, false],
      ['sawtooth', 0, 8, 0.16, false],
      ['sawtooth', 7, 3, 0.10, false],
    ];
    for (const [type, semi, det, gv, dry] of defs) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(midiToFreq(rootMidi + semi), time);
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = gv;
      o.connect(g);
      g.connect(dry ? amp : nebMix);
      o.start(time);
      nodes.push(o, g);
      allOscs.push(o);
      oscs.push({ osc: o, semi });
    }
    lfo.start(time);
    h = { amp, out, rootMidi, oscs, allOscs, nodes, dead: false };
    liveNebulas.set(ctx, h);
  } else if (h.rootMidi !== rootMidi) {
    h.rootMidi = rootMidi;
    for (const { osc, semi } of h.oscs) {
      osc.frequency.cancelScheduledValues(time);
      osc.frequency.setTargetAtTime(midiToFreq(rootMidi + semi), time, 0.6);
    }
  }
  if (!fresh) h.amp.gain.cancelScheduledValues(time);
  h.amp.gain.setTargetAtTime(Math.max(0.0001, level), time, 0.9);
}

function teardown(ctx: Ctx): void {
  hushTakes(ctx, true);
  velvetIRCache.clear();
  const neb = liveNebulas.get(ctx);
  if (neb) {
    retireNebula(ctx, neb);
    liveNebulas.delete(ctx);
  }
  retireHall(ctx);
  const delays = liveDelays.get(ctx);
  if (delays && delays.length) {
    const oldDelays = delays.splice(0, delays.length);
    const allNodes = oldDelays.flatMap((d) => d.nodes);
    scheduleUnplug(ctx, 8, allNodes);
  }
  const buses = liveBuses.get(ctx);
  if (buses && buses.size) {
    const old = [...buses];
    buses.clear();
    scheduleUnplug(ctx, 8, old.flatMap(({ g, an }) => (an ? [g, an] : [g])));
  }
  const gates = liveGates.get(ctx);
  if (gates && gates.size) {
    const old = [...gates];
    gates.clear();
    scheduleUnplug(ctx, 8, old.map(({ gate }) => gate));
  }
  silences.delete(ctx);
}

export function ambientLiveCounts(ctx: Ctx): { halls: number; buses: number } {
  return { halls: liveHalls.has(ctx) ? 1 : 0, buses: liveBuses.get(ctx)?.size ?? 0 };
}

export function ambientBusLevels(ctx: Ctx): Array<{ id: SpaceLayerId; gain: number; node: GainNode }> {
  return [...(liveBuses.get(ctx) ?? [])].map(({ id, g }) => ({ id, gain: g.gain.value, node: g }));
}

/* ---------------------------------------------------------------------------
 * Deterministic hashes & musical vocabulary
 * ------------------------------------------------------------------------- */

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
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

const hash = (n: number): number => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

interface SpaceChord {
  root: number;       // semitones above chapter tonic
  quality: string;    // display suffix
  pad: readonly number[];
  arp: readonly number[];
  cello: number;      // semitones above chapter tonic (low)
  viola: readonly number[];
  violin: readonly number[];
}

const C_ORBIT_SETS: readonly (readonly SpaceChord[])[] = [
  [
    { root: 0, quality: 'm(add9)', pad: [0, 7, 14, 15], arp: [0, 7, 14, 15, 7, 14], cello: 0, viola: [7, 10, 12], violin: [19, 17, 15] },
    { root: 8, quality: 'maj7(no3)', pad: [8, 15, 19, 24], arp: [8, 15, 19, 24, 15, 19], cello: 8, viola: [15, 19, 14], violin: [15, 14, 12] },
    { root: 1, quality: 'maj7#11', pad: [1, 8, 12, 19], arp: [1, 8, 12, 19, 8, 12], cello: 1, viola: [8, 12, 17], violin: [17, 15, 13] },
    { root: 7, quality: 'sus4', pad: [7, 12, 14, 19], arp: [7, 12, 14, 19, 12, 14], cello: 7, viola: [14, 12, 7], violin: [19, 17, 14] },
  ],
  [
    { root: 0, quality: 'm(add9)', pad: [0, 7, 14, 15], arp: [0, 7, 15, 14, 7, 0], cello: 0, viola: [3, 7, 10], violin: [15, 14, 12] },
    { root: 5, quality: 'm9', pad: [5, 12, 19, 20], arp: [5, 12, 19, 20, 12, 19], cello: 5, viola: [12, 15, 17], violin: [17, 15, 12] },
    { root: 8, quality: 'maj7(no3)', pad: [8, 15, 19, 26], arp: [8, 15, 19, 26, 19, 15], cello: 8, viola: [15, 19, 20], violin: [19, 15, 14] },
    { root: 0, quality: '5', pad: [0, 7, 12, 19], arp: [0, 7, 12, 19, 12, 7], cello: 0, viola: [7, 12, 10], violin: [12, 19, 15] },
  ],
];

const C_ASCENT_SETS: readonly (readonly SpaceChord[])[] = [
  [
    { root: 5, quality: 'm9', pad: [5, 12, 19, 20], arp: [5, 12, 19, 24, 20, 19], cello: 5, viola: [12, 15, 17], violin: [17, 19] },
    { root: 8, quality: 'maj7', pad: [8, 15, 19, 24], arp: [8, 15, 19, 24, 27, 19], cello: 8, viola: [17, 19, 20], violin: [19, 20] },
    { root: 1, quality: 'maj7#11', pad: [1, 8, 12, 19], arp: [1, 8, 12, 19, 12, 8], cello: 1, viola: [20, 24, 19], violin: [24, 26] },
    { root: 7, quality: 'sus4', pad: [7, 14, 19, 24], arp: [7, 14, 19, 24, 26, 19], cello: 7, viola: [26, 24, 22], violin: [31, 29] },
  ],
  [
    { root: 0, quality: 'm11', pad: [0, 7, 10, 17], arp: [0, 7, 10, 17, 14, 7], cello: 0, viola: [10, 12, 15], violin: [17, 19] },
    { root: 3, quality: 'maj7', pad: [3, 10, 14, 19], arp: [3, 10, 14, 19, 22, 14], cello: 3, viola: [14, 15, 19], violin: [19, 22] },
    { root: 8, quality: 'maj9#11', pad: [8, 15, 19, 26], arp: [8, 15, 19, 26, 27, 19], cello: 8, viola: [19, 20, 24], violin: [24, 26] },
    { root: 10, quality: 'sus4', pad: [10, 17, 22, 27], arp: [10, 17, 22, 27, 24, 17], cello: 10, viola: [22, 24, 27], violin: [29, 31] },
  ],
];

const C_HORIZON_SETS: readonly (readonly SpaceChord[])[] = [
  // 0: Relative major release (EbMaj9 -> AbMaj9#11 -> Cm(add9) -> Bb6/Ab)
  [
    { root: 3, quality: 'maj9', pad: [3, 10, 14, 19], arp: [3, 10, 14, 19, 14, 10], cello: 3, viola: [14, 19, 22], violin: [31, 29, 27] },
    { root: 8, quality: 'maj9#11', pad: [8, 15, 19, 26], arp: [8, 15, 19, 26, 27, 19], cello: 8, viola: [12, 15, 19], violin: [27, 26, 24] },
    { root: 0, quality: 'm(add9)', pad: [0, 7, 14, 15], arp: [0, 7, 14, 15, 19, 7], cello: 0, viola: [15, 14, 12], violin: [22, 24, 31] },
    { root: 10, quality: '6sus4', pad: [10, 17, 22, 26], arp: [10, 17, 22, 26, 22, 17], cello: 10, viola: [17, 14, 15], violin: [29, 27, 26] },
  ],
  // 1: Luminous Lydian crest (bVI -> bIII -> iv9 -> i(add9))
  [
    { root: 8, quality: 'maj9#11', pad: [8, 15, 19, 26], arp: [8, 15, 19, 26, 19, 15], cello: 8, viola: [19, 22, 24], violin: [27, 29, 31] },
    { root: 3, quality: 'maj7', pad: [3, 10, 14, 19], arp: [3, 10, 14, 19, 22, 14], cello: 3, viola: [14, 15, 19], violin: [29, 27, 24] },
    { root: 5, quality: 'm9', pad: [5, 12, 19, 20], arp: [5, 12, 19, 20, 24, 19], cello: 5, viola: [15, 17, 19], violin: [24, 26, 27] },
    { root: 0, quality: 'm(add9)', pad: [0, 7, 14, 15], arp: [0, 7, 14, 15, 12, 7], cello: 0, viola: [14, 12, 7], violin: [27, 24, 19] },
  ],
  // 2: Warm fifth resolution (i(add9) -> bVII6 -> bVI -> bIII)
  [
    { root: 0, quality: 'm(add9)', pad: [0, 7, 14, 15], arp: [0, 7, 14, 15, 7, 0], cello: 0, viola: [15, 19, 22], violin: [27, 29, 27] },
    { root: 10, quality: 'add9', pad: [10, 17, 22, 24], arp: [10, 17, 22, 24, 17, 10], cello: 10, viola: [14, 17, 22], violin: [26, 24, 22] },
    { root: 8, quality: 'maj9', pad: [8, 15, 19, 24], arp: [8, 15, 19, 24, 19, 15], cello: 8, viola: [15, 19, 20], violin: [24, 22, 20] },
    { root: 3, quality: 'maj9', pad: [3, 10, 14, 19], arp: [3, 10, 14, 19, 14, 10], cello: 3, viola: [14, 19, 22], violin: [27, 24, 19] },
  ],
  // 3: Austere Phrygian hold (no major release — keeps bright arrivals rare & earned)
  [
    { root: 0, quality: '5', pad: [0, 7, 12, 19], arp: [0, 7, 12, 19, 13, 7], cello: 0, viola: [7, 8, 7], violin: [19, 20, 19] },
    { root: 1, quality: 'maj7#11', pad: [1, 8, 12, 19], arp: [1, 8, 12, 19, 12, 8], cello: 1, viola: [12, 13, 8], violin: [25, 24, 19] },
    { root: 8, quality: 'maj7(no3)', pad: [8, 15, 19, 24], arp: [8, 15, 19, 24, 15, 8], cello: 8, viola: [15, 14, 12], violin: [20, 19, 15] },
    { root: 0, quality: 'm(add9)', pad: [0, 7, 14, 15], arp: [0, 7, 14, 15, 7, 14], cello: 0, viola: [14, 12, 7], violin: [24, 20, 19] },
  ],
];

const PULSE_PATTERNS: readonly (readonly number[])[] = [
  [1, 0, 1, 0, 1, 1, 0, 1],
  [1, 0, 0, 1, 1, 0, 1, 0],
  [1, 0, 1, 0, 0, 1, 1, 0],
  [1, 1, 0, 1, 0, 1, 0, 1],
];

const MOTIF_CELLS: readonly (readonly number[])[] = [
  [7, 3, 2, 0],
  [3, 2, -5, 0],
  [8, 7, 0, 1],
  [2, 0, -5, 2],
  [7, 10, 8, 7, 3],
  [0, 7, 8, 7],
];

const STAR_CHART_CELLS: readonly (readonly number[])[] = [
  [19, 14, 15, 12],
  [12, 14, 19, 15],
  [15, 19, 22, 14],
];

const HOLO_CHORDS: readonly (readonly number[])[] = [
  [7, 14, 15],
  [3, 10, 14],
  [5, 12, 19],
];

const placeIn = (pc: number, lo: number): number => lo + ((((pc - lo) % 12) + 12) % 12);

/* ---------------------------------------------------------------------------
 * Voices (all deterministic, zero Math.random())
 * ------------------------------------------------------------------------- */

/** 1. Nebula: clean C1/C2 sine sub + root anchor around resonant LP-swept detuned saws. */
function playNebula(ctx: Ctx, out: AudioNode, root: number, time: number, phraseSec: number, level: number, seedPhase: number, until: number, warmth = 0.56): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const full = phraseSec * 1.4;
  const stop = time + Math.max(phraseSec * 0.35, Math.min(full, until - time));
  const f = (stop - time) / full;
  const at = (share: number): number => time + phraseSec * share * f;

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, at(0.28));
  amp.gain.setValueAtTime(level, at(0.9));
  amp.gain.linearRampToValueAtTime(0.0001, stop - 0.05);
  amp.connect(out);
  sinks.push(amp);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2.4;
  const lo = 165 + 45 * warmth + 25 * seedPhase;
  lp.frequency.setValueAtTime(lo, time);
  lp.frequency.exponentialRampToValueAtTime(lo * (2.2 + warmth * 0.8), at(0.52));
  lp.frequency.exponentialRampToValueAtTime(lo * 1.15, stop);
  lp.connect(amp);
  sinks.push(lp);

  const wob = ctx.createOscillator();
  wob.frequency.value = 1 / (16 + 6 * seedPhase);
  const wobG = ctx.createGain();
  wobG.gain.value = 115;
  wob.connect(wobG);
  wobG.connect(lp.frequency);
  sinks.push(wobG);

  const oscs: OscillatorNode[] = [wob];
  const voices: Array<[number, OscillatorType, number, number, boolean]> = [
    [-12, 'sine', 0, 0.38, true],  // C1 clean sub
    [0, 'sine', 0, 0.32, true],    // C2 clean anchor
    [0, 'sawtooth', -7, 0.16, false],
    [0, 'sawtooth', 8, 0.16, false],
    [7, 'sawtooth', 3, 0.10, false],
  ];
  for (const [semi, wave, cents, g, dry] of voices) {
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.value = midiToFreq(root + semi);
    o.detune.value = cents;
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn);
    gn.connect(dry ? amp : lp);
    sinks.push(gn);
    oscs.push(o);
  }

  for (const o of oscs) {
    track(o);
    o.start(time);
    o.stop(stop);
  }
}

/** 2. Dark syncopated analog pulse into dotted-8th LP echo. */
function playPulseNote(ctx: Ctx, dryOut: AudioNode, echoOut: AudioNode, midi: number, time: number, dur: number, vel: number, energy: number, warmth: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const f = midiToFreq(midi);
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.setValueAtTime(f, time); o1.detune.value = -5;
  const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.setValueAtTime(f, time); o2.detune.value = 6;

  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.5 + energy * 0.7;
  const cutMax = 720 + warmth * 260 + energy * 980;
  lp.frequency.setValueAtTime(240 + energy * 150, time);
  lp.frequency.exponentialRampToValueAtTime(Math.min(cutMax, f * (2.6 + energy * 1.4)), time + 0.085);
  lp.frequency.exponentialRampToValueAtTime(230 + energy * 110, time + dur);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(vel, time + 0.032);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.sin(time * 0.4) * 0.36;

  o1.connect(lp); o2.connect(lp); lp.connect(amp); amp.connect(pan);
  pan.connect(dryOut); pan.connect(echoOut);
  sinks.push(lp, amp, pan);
  track(o1); track(o2);
  o1.start(time); o2.start(time);
  o1.stop(time + dur + 0.08); o2.stop(time + dur + 0.08);
}

/** 3a. Austere open-5th / Phrygian detuned-saw swell. */
function playSwell(ctx: Ctx, out: AudioNode, midis: readonly number[], time: number, dur: number, level: number, energy = 0.3): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.45;
  lp.frequency.setValueAtTime(175, time);
  lp.frequency.exponentialRampToValueAtTime(780 + energy * 420, time + dur * 0.4);
  lp.frequency.exponentialRampToValueAtTime(215, time + dur + 1.4);

  const amp = ctx.createGain();
  amp.gain.value = 0.0001;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + dur * 0.34);
  amp.gain.setTargetAtTime(0.0001, time + dur * 0.72, 1.4);
  amp.gain.setTargetAtTime(0.00001, time + dur + 4.3, 0.08);
  lp.connect(amp); amp.connect(out);
  sinks.push(lp, amp);

  for (const m of midis) {
    const f = midiToFreq(m);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      const g = ctx.createGain(); g.gain.value = 0.24 / Math.max(1, midis.length);
      o.connect(g); g.connect(lp);
      sinks.push(g);
      track(o);
      o.start(time);
      o.stop(time + dur + 5.0);
    }
  }
}

/** 3b. Flourish C — Cold Holo-Bloom: one octave lower, drawn out ~9.5 s slow bloom. */
function playHoloBloom(ctx: Ctx, out: AudioNode, midis: readonly number[], time: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const dur = 9.5;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.4;
  bp.frequency.setValueAtTime(300, time);
  bp.frequency.exponentialRampToValueAtTime(920, time + dur * 0.45);
  bp.frequency.exponentialRampToValueAtTime(340, time + dur);
  const amp = ctx.createGain();
  amp.gain.value = 0.0001;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + 2.4);
  amp.gain.setTargetAtTime(0.0001, time + 5.2, 2.2);
  amp.gain.setTargetAtTime(0.00001, time + dur + 2.8, 0.08);
  bp.connect(amp); amp.connect(out);
  sinks.push(bp, amp);
  for (const m of midis) {
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midiToFreq(m);
      o.detune.value = det;
      const g = ctx.createGain(); g.gain.value = 0.22 / Math.max(1, midis.length);
      o.connect(g); g.connect(bp);
      sinks.push(g);
      track(o);
      o.start(time);
      o.stop(time + dur + 3.5);
    }
  }
}

/** 4a. CS-80 lonely mid-register motif (-12c pitch-in drift, delayed 4.4 Hz vibrato). */
function playMotif(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const f = midiToFreq(midi);

  const oS = ctx.createOscillator(); oS.type = 'sine'; oS.frequency.setValueAtTime(f, time);
  const oW = ctx.createOscillator(); oW.type = 'sawtooth'; oW.frequency.setValueAtTime(f, time);
  oS.detune.setValueAtTime(-12, time); oS.detune.linearRampToValueAtTime(0, time + 0.52);
  oW.detune.setValueAtTime(-14, time); oW.detune.linearRampToValueAtTime(2, time + 0.62);

  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.9;
  lp.frequency.setValueAtTime(Math.max(240, f * 0.9), time);
  lp.frequency.exponentialRampToValueAtTime(Math.min(1850, f * 3.4), time + dur * 0.38);
  lp.frequency.exponentialRampToValueAtTime(Math.max(220, f * 1.1), time + dur + 0.8);

  const sawMix = ctx.createGain(); sawMix.gain.value = 0.28;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + Math.min(0.85, dur * 0.32));
  amp.gain.setTargetAtTime(0.0001, time + dur * 0.72, 0.8);

  const vib = ctx.createOscillator(); vib.frequency.value = 4.4;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, time);
  vg.gain.linearRampToValueAtTime(7, time + 1.1);
  vib.connect(vg); vg.connect(oS.detune); vg.connect(oW.detune);

  oW.connect(sawMix); sawMix.connect(lp); oS.connect(lp); lp.connect(amp); amp.connect(out);
  sinks.push(lp, sawMix, amp, vg);
  const stop = time + dur + 3.0;
  track(oS); track(oW); track(vib);
  oS.start(time); oW.start(time); vib.start(time);
  oS.stop(stop); oW.stop(stop); vib.stop(stop);
}

/** 4b. Flourish A — Star Chart Chime: warm 2:1 FM crystalline chime arpeggio into dark stereo echo. */
function playStarChart(ctx: Ctx, dryOut: AudioNode, echoOut: AudioNode, midis: readonly number[], time: number, level: number): void {
  midis.forEach((m, i) => {
    const sinks: AudioNode[] = [];
    const track = lifetime(sinks);
    const t = time + i * 0.32;
    const f = midiToFreq(m);
    const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * 2.003;
    const modG = ctx.createGain();
    modG.gain.setValueAtTime(f * 1.1, t);
    modG.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.04), t + 0.9);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level * (1 - i * 0.1), t + 0.018);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    const pan = ctx.createStereoPanner(); pan.pan.value = -0.42 + i * 0.28;
    mod.connect(modG); modG.connect(car.frequency);
    car.connect(lp); lp.connect(amp); amp.connect(pan);
    pan.connect(dryOut); pan.connect(echoOut);
    sinks.push(modG, lp, amp, pan);
    track(car); track(mod);
    car.start(t); mod.start(t);
    car.stop(t + 2.8); mod.stop(t + 2.8);
  });
}

/** 5a. Beacon Call: 3.4 s continuous exponential semitone glide + 2.002x shimmer into dark ping-pong. */
function playBeacon(ctx: Ctx, dryOut: AudioNode, echoOut: AudioNode, a: number, bMidi: number, time: number, level: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const o = ctx.createOscillator(); o.type = 'sine';
  const o2 = ctx.createOscillator(); o2.type = 'triangle';
  o.frequency.setValueAtTime(midiToFreq(a), time);
  o.frequency.exponentialRampToValueAtTime(midiToFreq(bMidi), time + 3.4);
  o2.frequency.setValueAtTime(midiToFreq(a) * 2.002, time);
  o2.frequency.exponentialRampToValueAtTime(midiToFreq(bMidi) * 2.002, time + 3.4);
  const g2 = ctx.createGain(); g2.gain.value = 0.14;
  const amp = ctx.createGain();
  amp.gain.value = 0.0001;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level, time + 0.52);
  amp.gain.setTargetAtTime(0.0001, time + 1.8, 1.6);
  amp.gain.setTargetAtTime(0.00001, time + 7.2, 0.08);
  o.connect(amp); o2.connect(g2); g2.connect(amp);
  amp.connect(dryOut); amp.connect(echoOut);
  sinks.push(g2, amp);
  track(o); track(o2);
  o.start(time); o2.start(time);
  o.stop(time + 8.0); o2.stop(time + 8.0);
}

/** 5b. Flourish B — Phosphor Telemetry: soft star-chart sonar ping + resonant filter sigh. */
function playPhosphor(ctx: Ctx, dryOut: AudioNode, echoOut: AudioNode, a: number, bMidi: number, time: number, level: number): void {
  [a, bMidi].forEach((m, i) => {
    const sinks: AudioNode[] = [];
    const track = lifetime(sinks);
    const t = time + i * 0.56;
    const f = midiToFreq(m);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 0.5;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 4.2;
    bp.frequency.setValueAtTime(f * 1.4, t);
    bp.frequency.exponentialRampToValueAtTime(f * 0.85, t + 1.25);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(level, t + 0.015);
    amp.gain.setTargetAtTime(0.0001, t + 0.06, 0.3);
    o.connect(bp); o2.connect(amp); bp.connect(amp);
    amp.connect(dryOut); amp.connect(echoOut);
    sinks.push(bp, amp);
    track(o); track(o2);
    o.start(t); o2.start(t);
    o.stop(t + 2.1); o2.stop(t + 2.1);
  });
}

/** 6. Horizon Strings: wood-body bowed cello, viola, or distant violin voice. */
function playBowedString(ctx: Ctx, out: AudioNode, midi: number, time: number, dur: number, peak: number, panVal: number, bodyHz: number, brightHz: number, vibCents: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const f = midiToFreq(midi);
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = f; o1.detune.value = -5;
  const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = 5.5;
  const o3 = ctx.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = f; o3.detune.value = 2;

  const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = bodyHz; body.Q.value = 1.4; body.gain.value = 4.0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.9;
  lp.frequency.setValueAtTime(Math.max(220, brightHz * 0.34), time);
  lp.frequency.exponentialRampToValueAtTime(brightHz, time + dur * 0.36);
  lp.frequency.exponentialRampToValueAtTime(Math.max(220, brightHz * 0.42), time + dur);

  const atk = Math.min(1.5, dur * 0.32);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + atk);
  amp.gain.linearRampToValueAtTime(peak * 0.92, time + dur * 0.62);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.6);

  const vib = ctx.createOscillator(); vib.frequency.value = 5.1;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, time);
  vg.gain.linearRampToValueAtTime(vibCents, time + Math.min(1.4, dur * 0.45));
  vib.connect(vg); vg.connect(o1.detune); vg.connect(o2.detune); vg.connect(o3.detune);

  const g1 = ctx.createGain(); g1.gain.value = 0.45;
  const g2 = ctx.createGain(); g2.gain.value = 0.38;
  const g3 = ctx.createGain(); g3.gain.value = 0.24;
  const pan = ctx.createStereoPanner(); pan.pan.value = panVal;

  o1.connect(g1); g1.connect(body);
  o2.connect(g2); g2.connect(body);
  o3.connect(g3); g3.connect(body);
  body.connect(lp); lp.connect(amp); amp.connect(pan); pan.connect(out);
  sinks.push(body, lp, amp, vg, g1, g2, g3, pan);
  const stop = time + dur + 0.9;
  track(o1); track(o2); track(o3); track(vib);
  o1.start(time); o2.start(time); o3.start(time); vib.start(time);
  o1.stop(stop); o2.stop(stop); o3.stop(stop); vib.stop(stop);
}

/** 4c. Bowed glass: nearly pure, slow to speak, with the slight shudder and breath of a wet rim. */
function playGlass(ctx: Ctx, out: AudioNode, noise: AudioBuffer, midi: number, time: number, dur: number, level: number, panVal: number, shudderHz: number): void {
  const sinks: AudioNode[] = [];
  const track = lifetime(sinks);
  const f = midiToFreq(midi);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(level * 0.5, time + 0.95);
  amp.gain.linearRampToValueAtTime(level, time + 1.9);
  amp.gain.setValueAtTime(level, time + dur * 0.55);
  amp.gain.setTargetAtTime(0.0001, time + dur * 0.55, dur * 0.14);
  const pan = ctx.createStereoPanner();
  pan.pan.value = panVal;
  const rub = ctx.createGain();
  const shudder = ctx.createOscillator();
  shudder.frequency.value = shudderHz;
  const depth = ctx.createGain();
  depth.gain.value = 0.16;
  shudder.connect(depth).connect(rub.gain);
  rub.connect(amp);
  amp.connect(pan).connect(out);
  sinks.push(amp, pan, rub, depth);
  const sources: AudioScheduledSourceNode[] = [shudder];
  for (const [ratio, g] of [[1, 1], [2.003, 0.09], [2.76, 0.035]]) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f * ratio;
    o.detune.setValueAtTime(-7, time);
    o.detune.setTargetAtTime(0, time, 0.5);
    const gn = ctx.createGain();
    gn.gain.value = g;
    o.connect(gn).connect(rub);
    sinks.push(gn);
    sources.push(o);
  }
  const breath = ctx.createBufferSource();
  breath.buffer = noise;
  breath.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = f;
  bp.Q.value = 18;
  const bg = ctx.createGain();
  bg.gain.value = 2.8;
  breath.connect(bp).connect(bg).connect(amp);
  sinks.push(bp, bg);
  sources.push(breath);
  for (const src of sources) {
    track(src);
    src.start(time);
    src.stop(time + dur + 0.6);
  }
}

/* ---------------------------------------------------------------------------
 * The near silence
 * ------------------------------------------------------------------------- */

/**
 * How far each layer's gate is open, over the eight bars from the start of the breakdown. The strings come back first,
 * then the drone, the swells and the rest. The hall is fed behind the gates, so it rings out by itself.
 */
const NEAR_SILENCE: Record<SpaceLayerId, ReadonlyArray<readonly [number, number]>> = {
  strings: [[0, 1], [0.45, 0], [2.375, 0], [2.875, 1]],
  nebula: [[0, 1], [0.9, 0.16], [2.875, 0.16], [4.625, 1]],
  swells: [[0, 1], [0.45, 0], [4, 0], [5.75, 1]],
  motif: [[0, 1], [0.45, 0], [5.25, 0], [6.5, 1]],
  beacon: [[0, 1], [0.45, 0], [5.5, 0], [6.5, 1]],
  pulse: [[0, 1], [0.45, 0], [5.5, 0], [7.5, 1]],
};
const SILENCE_BARS = 8;
/** Glass goes through the motif's bus, so this makes up for that bus's own level. */
const GLASS_LEVEL = 0.045 / BUS_ON.motif;

/** Every other chapter, so it stays an event. */
const fallsSilent = (chapter: number): boolean => chapter % 2 === 0;

/** The silence that is playing: the bar it began on, in the piece (`mix`) it belongs to. */
const silences = new WeakMap<Ctx, { mix: Mix; from: number }>();
/** The held note's way past the gates, one for each melody input. */
const heldOuts = new WeakMap<AudioNode, GainNode>();

function gateAt(id: SpaceLayerId, bar: number): number {
  const pts = NEAR_SILENCE[id];
  for (let i = 1; i < pts.length; i++) {
    const [b0, v0] = pts[i - 1], [b1, v1] = pts[i];
    if (bar < b1) return v0 + (v1 - v0) * Math.max(0, (bar - b0) / (b1 - b0));
  }
  return pts[pts.length - 1][1];
}

/** Moves the gates through this bar. Returns the silence's bar number, or -1 outside one. */
function nearSilence(b: StationBarInfo): number {
  const { ctx, mix } = b;
  if (b.section === 'breakdown' && b.barInSection === 0 && fallsSilent(b.chapterIndex ?? 0)) silences.set(ctx, { mix, from: b.absBar });
  const s = silences.get(ctx);
  if (!s) return -1;
  const at = b.absBar - s.from;
  if (s.mix !== mix || at < 0 || at >= SILENCE_BARS) {
    silences.delete(ctx);
    return -1;
  }
  for (const { id, gate } of liveGates.get(ctx) ?? []) {
    gate.gain.setValueAtTime(gateAt(id, at), b.time);
    for (const [p, v] of NEAR_SILENCE[id]) if (p > at && p < at + 1) gate.gain.linearRampToValueAtTime(v, b.time + (p - at) * b.barSec);
    gate.gain.linearRampToValueAtTime(gateAt(id, at + 1), b.time + b.barSec);
  }
  return at;
}

/** The one note left in the silence: the key's fifth, which every chord it sounds over holds. It starts under the peak's end. */
function playHeldNote(b: StationBarInfo, tonicPc: number): void {
  const { ctx, mix, barSec } = b;
  let out = heldOuts.get(mix.melody);
  if (!out) {
    out = ctx.createGain();
    out.connect(mix.melody);
    heldOuts.set(mix.melody, out);
  }
  // Through a strings bus of its own, so the lab's switch still governs it. That bus's gate is kept open.
  const bus = spaceBus(ctx, 'strings', out, false);
  playBowedString(ctx, bus, placeIn(tonicPc + 7, 67), b.time + 0.65 * barSec, 4.25 * barSec, 0.042, 0.1, 900, 1500, 6);
}

/* ---------------------------------------------------------------------------
 * Bar scheduler — maps DipLoFi's drift form onto the 4-Act journey
 * ------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
 * The far-off voice (Voices slider)
 * ------------------------------------------------------------------------- */

type Act = 'orbit' | 'ascent' | 'horizon';
/** Where the voice may come in, in the order of a chapter: which chords it sings over (two bars each). */
const FAR_VOICE: ReadonlyArray<{ section: StationBarInfo['section']; bar: number; set: Act; chords: readonly number[]; chance: number; lift: number }> = [
  { section: 'intro', bar: 2, set: 'orbit', chords: [1], chance: 0.9, lift: 0 },
  { section: 'grooveA', bar: 4, set: 'ascent', chords: [2, 3], chance: 0.6, lift: 2 },
  { section: 'peak', bar: 4, set: 'horizon', chords: [2, 3], chance: 0.7, lift: 4 },
  { section: 'breakdown', bar: 0, set: 'orbit', chords: [2, 3], chance: 1, lift: 0 },
  { section: 'breakdown', bar: 6, set: 'orbit', chords: [1], chance: 0.6, lift: -3 },
  { section: 'grooveB', bar: 2, set: 'orbit', chords: [2], chance: 0.5, lift: 0 },
  { section: 'peak2', bar: 2, set: 'horizon', chords: [1, 2], chance: 0.75, lift: 5 },
  { section: 'outro', bar: 0, set: 'orbit', chords: [2], chance: 0.8, lift: -4 },
];
const FAR_ORDER: ReadonlyArray<StationBarInfo['section']> = ['intro', 'grooveA', 'build', 'peak', 'breakdown', 'grooveB', 'build2', 'peak2', 'outro'];

/** Sings what this bar holds and gets the next phrases ready. */
function farVoice(b: StationBarInfo, seed: string, sets: Record<Act, readonly SpaceChord[]>, tonicPc: number): void {
  const { ctx, cfg } = b;
  if (cfg.vocals < 0.02) {
    hushTakes(ctx);
    return;
  }
  const lab = { ...DEFAULT_SPACE_LAYERS, ...(cfg.spaceLayers ?? {}) };
  if (!Object.values(lab).some(Boolean)) return;
  const chapter = b.chapterIndex ?? 0;
  const place = (section: StationBarInfo['section'], bar: number): number => FAR_ORDER.indexOf(section) * 100 + bar;
  const here = place(b.section, b.barInSection);
  const plan = FAR_VOICE.map((s, i) => ({ ...s, slot: chapter * FAR_VOICE.length + i }))
    .filter((s) => !(s.section === 'breakdown' && fallsSilent(chapter))) // nobody sings in the near silence
    .filter((s) => hash(seedOffset(seed) + s.slot * 53 + 17) < s.chance);
  const takeOf = (s: (typeof plan)[number]): Take => farVoiceTake(seed, s.slot, tonicPc, s.chords.map((c) => sets[s.set][c % sets[s.set].length].pad), b.barSec, s.lift);
  const now = plan.find((s) => s.section === b.section && s.bar === b.barInSection);
  if (now) {
    const bars = now.chords.length * 2;
    if (bars <= Math.min(b.chapterBarsLeft, Math.max(1, b.sectionBars ?? 8) - b.barInSection)) playTake(ctx, b.mix.vocals, takeOf(now), b.time, 0.75 + 0.25 * b.I.vocals);
  }
  rehearseTakes(ctx, plan.filter((s) => place(s.section, s.bar) > here).slice(0, 4).map(takeOf));
}

const chordLabel = (tonicPc: number, ch: SpaceChord): string => `${NOTE_NAMES[(tonicPc + ch.root) % 12]}${ch.quality}`;

function onBar(b: StationBarInfo): void {
  const { ctx, mix, cfg, I } = b;
  const chIdx = b.chapterIndex ?? 0;
  const secBars = Math.max(1, b.sectionBars ?? 8);
  const effSeeds = effectiveSeeds(cfg);
  const chSeedC = seedOffset(effSeeds.chords) + chIdx * 97;
  const chSeedM = seedOffset(effSeeds.melody) + chIdx * 97;
  const chSeed = chSeedM;
  const tonicPc = ((b.key % 12) + 12) % 12;
  const rootMidi = 36 + tonicPc; // True C2..B2 anchor (never jumps C up to C3)
  const eighth = b.barSec / 8;
  const d8 = (b.barSec / 4) * 0.75;
  const warmth = cfg.warmth ?? 0.56;
  const sec = b.section;

  // Deterministic chapter character (rotates every ~5-6 min chapter)
  const orbitSet = C_ORBIT_SETS[Math.floor(hash(chSeedC * 3 + 1) * C_ORBIT_SETS.length)];
  const ascentSet = C_ASCENT_SETS[Math.floor(hash(chSeedC * 5 + 2) * C_ASCENT_SETS.length)];
  const horizonSet = C_HORIZON_SETS[Math.floor(hash(chSeedC * 7 + 3) * C_HORIZON_SETS.length)];
  const pulsePat = PULSE_PATTERNS[Math.floor(hash(chSeedC * 11 + 4) * PULSE_PATTERNS.length)];
  const motifCell = MOTIF_CELLS[Math.floor(hash(chSeedM * 13 + 5) * MOTIF_CELLS.length)];
  const useHighViolin = hash(chSeedM * 17 + 6) < 0.78;
  const flourishKind = Math.floor(hash(b.absBar * 19 + chSeedM) * 3); // 0=StarChart, 1=Phosphor, 2=HoloBloom

  // Determine Act and harmonic chord (2 bars per chord across the tightened 4-Act drift chapter)
  let act: 0 | 1 | 2 | 3 = 0;
  let chordObj: SpaceChord = orbitSet[0];
  let isChordStart = false;
  const chordDurBars = 2;
  let arcEnergy = 0.14;

  if (sec === 'intro') {
    act = 0;
    const i = Math.floor(b.barInSection / 2) % orbitSet.length;
    chordObj = orbitSet[i];
    isChordStart = b.barInSection % 2 === 0;
    arcEnergy = 0.10 + (b.barInSection / secBars) * 0.10;
  } else if (sec === 'grooveA') {
    // Full 8-bar Act II: The Ascent across all 4 chords of ascentSet
    act = 1;
    const i = Math.floor(b.barInSection / 2) % ascentSet.length;
    chordObj = ascentSet[i];
    isChordStart = b.barInSection % 2 === 0;
    arcEnergy = 0.40 + (b.barInSection / Math.max(1, secBars)) * 0.48;
  } else if (sec === 'peak' || sec === 'peak2') {
    // Full 8-bar Act III: The Horizon across all 4 chords of horizonSet
    act = 2;
    const i = Math.floor(b.barInSection / 2) % horizonSet.length;
    chordObj = horizonSet[i];
    isChordStart = b.barInSection % 2 === 0;
    arcEnergy = sec === 'peak2' ? 1.0 : 0.92;
  } else if (sec === 'breakdown') {
    act = 3;
    const i = Math.floor(b.barInSection / 2) % orbitSet.length;
    chordObj = orbitSet[(2 + i) % orbitSet.length];
    isChordStart = b.barInSection % 2 === 0;
    arcEnergy = Math.max(0.12, 0.46 - (b.barInSection / secBars) * 0.34);
  } else if (sec === 'grooveB') {
    // First half revisits Orbit; second half climbs back into peak2
    const ascentStart = Math.max(2, Math.floor(secBars / 2));
    if (b.barInSection < ascentStart) {
      act = 0;
      const i = Math.floor(b.barInSection / 2) % orbitSet.length;
      chordObj = orbitSet[(i + 1) % orbitSet.length];
      isChordStart = b.barInSection % 2 === 0;
      arcEnergy = 0.22 + (b.barInSection / ascentStart) * 0.20;
    } else {
      act = 1;
      const pos = b.barInSection - ascentStart;
      const i = Math.floor(pos / 2) % ascentSet.length;
      chordObj = ascentSet[i];
      isChordStart = pos % 2 === 0;
      arcEnergy = 0.46 + (pos / Math.max(1, secBars - ascentStart)) * 0.46;
    }
  } else {
    // outro -> Return to Void
    act = 3;
    chordObj = b.barInSection < secBars - 2 ? orbitSet[2] : orbitSet[0];
    isChordStart = b.barInSection === 0 || b.barInSection === Math.max(0, secBars - 2);
    arcEnergy = Math.max(0.08, 0.28 - (b.barInSection / secBars) * 0.2);
  }

  // Blend arrangement energy with listener's Energy slider
  const energyNow = Math.max(0.06, Math.min(1.0, arcEnergy * (0.65 + (cfg.energy ?? 0.54) * 0.55)));
  if (isChordStart) b.onChord?.(chordLabel(tonicPc, chordObj), b.time);

  // Route through the six honest Sound Lab sub-buses
  ensureHall(ctx, mix);

  const nebulaBus = spaceBus(ctx, 'nebula', mix.bass);
  const pulseBus = spaceBus(ctx, 'pulse', mix.chords);
  const swellsBus = spaceBus(ctx, 'swells', mix.chords);
  const motifBus = spaceBus(ctx, 'motif', mix.melody);
  const beaconBus = spaceBus(ctx, 'beacon', mix.melody);
  const stringsBus = spaceBus(ctx, 'strings', mix.melody);

  const pulseEcho = getPulseEcho(ctx, pulseBus, d8);
  const beaconEcho = getPingPong(ctx, beaconBus, d8);
  const motifEcho = getPingPong(ctx, motifBus, d8);

  // The far-off voice. The CS-80 plays on under it (the owner's choice, by ear).
  farVoice(b, effSeeds.melody, { orbit: orbitSet, ascent: ascentSet, horizon: horizonSet }, tonicPc);

  // The near silence: the gates for this bar, and the note that is left
  const quiet = nearSilence(b);
  if (sec === 'peak' && b.barInSection === secBars - 1 && fallsSilent(chIdx) && I.melody > 0.04) playHeldNote(b, tonicPc);

  // 1. Deep C2 Nebula (continuous rig gliding smoothly across chapter keys; no phrase re-triggers)
  const nebI = Math.max(0.35, I.bass);
  const nebScale = act === 2 ? 1.08 : act === 3 ? 0.92 : 1.0;
  const nebLvl = cfg.bass < 0.02 ? 0.0001 : (0.34 + 0.24 * nebI) * nebScale;
  ensureNebula(ctx, nebulaBus, rootMidi, b.time, nebLvl);

  // 2. Dark Analog Pulse (subtle rhythmic undertone, opens filter across Ascent/Horizon)
  const pulseShut = quiet >= 0 && gateAt('pulse', quiet) === 0 && gateAt('pulse', quiet + 1) === 0;
  if (I.chords > 0.04 && !pulseShut) {
    for (let s = 0; s < 8; s++) {
      if (!pulsePat[s]) continue;
      const stepIdx = b.absBar * 8 + s;
      const notePc = chordObj.arp[stepIdx % chordObj.arp.length];
      const octaveLift = act === 2 && sec === 'peak2' && s % 4 === 2 ? 12 : 0;
      const midi = 48 + tonicPc + notePc + octaveLift;
      const breath = 0.72 + 0.28 * Math.sin(stepIdx * 0.22);
      const vel = (0.095 + I.chords * 0.045) * (0.76 + energyNow * 0.5) * breath;
      playPulseNote(ctx, pulseBus, pulseEcho, midi, b.time + s * eighth, 1.35, vel, energyNow, warmth);
    }
  }

  // 3a. Austere Fifths / Chord Swells
  if (isChordStart && I.chords > 0.04) {
    const padMidis = chordObj.pad.map((iv) => 48 + tonicPc + iv);
    playSwell(ctx, swellsBus, padMidis, b.time, b.barSec * chordDurBars * 1.08, 0.16 + I.chords * 0.06 + energyNow * 0.06, energyNow);
  }

  // 4a. CS-80 Lonely Mid-Register Motif (Orbit, Breakdown, and sparingly over Horizon)
  if (I.melody > 0.04) {
    const inQuiet = act === 0 || act === 3;
    const speakHere = (inQuiet && b.barInPhrase % 4 < 2) || (act === 2 && b.barInSection % 4 === 0);
    if (speakHere) {
      // The whole phrase moves by octaves to sit around G4, so it stays mid-register with every interval as written.
      const written = placeIn(tonicPc, 60);
      const centre = written + (motifCell[0] + motifCell[1] + motifCell[2]) / 3;
      const mRoot = written + 12 * Math.round((67 - centre) / 12);
      const baseVel = 0.16 + I.melody * 0.08;
      if (b.barInSection % 2 === 0) {
        playMotif(ctx, motifBus, mRoot + motifCell[0], b.time + 2 * eighth, 2.8, baseVel);
        if (hash(b.absBar * 7 + chSeed) < 0.72) {
          playMotif(ctx, motifBus, mRoot + motifCell[1 % motifCell.length], b.time + 6 * eighth, 2.6, baseVel * 0.92);
        }
      } else {
        playMotif(ctx, motifBus, mRoot + motifCell[2 % motifCell.length], b.time + 4 * eighth, 3.4, baseVel * 0.9);
      }
    }
  }

  // 4c. Glass tones: one or two bowed notes from the chord as it changes, oftener where the music is thin
  if (isChordStart && I.melody > 0.04 && (quiet < 0 || quiet >= 6) && hash(b.absBar * 37 + chSeed + 5) < (act === 2 ? 0.3 : act === 1 ? 0.5 : 0.7)) {
    const pcs = new Set(chordObj.pad.map((iv) => (tonicPc + iv) % 12));
    const pool = Array.from({ length: 12 }, (_, i) => 80 + i).filter((m) => pcs.has(m % 12));
    const first = pool[Math.floor(hash(b.absBar * 53 + chSeed) * pool.length)];
    const side = hash(b.absBar * 59 + chSeed) < 0.5 ? -1 : 1;
    playGlass(ctx, motifBus, b.buffers.white, first, b.time + 0.1, 8, GLASS_LEVEL, side * 0.4, 3.6 + hash(b.absBar * 61 + chSeed));
    const others = pool.filter((m) => Math.abs(m - first) >= 3 && Math.abs(m - first) <= 9);
    if (others.length && hash(b.absBar * 67 + chSeed) < 0.6) {
      const second = others[Math.floor(hash(b.absBar * 71 + chSeed) * others.length)];
      playGlass(ctx, motifBus, b.buffers.white, second, b.time + 0.6 * b.barSec, 7.5, GLASS_LEVEL * 0.9, -side * 0.35, 3.6 + hash(b.absBar * 73 + chSeed));
    }
  }

  // 5a. Beacon Call (3.4 s semitone glide + 2.002x shimmer into dark ping-pong every ~5 bars)
  const beaconBar = (b.absBar === 0) || (b.absBar > 0 && b.absBar % 5 === 0);
  if (beaconBar && I.melody > 0.04) {
    const upper = hash(b.absBar * 29 + chSeed) < 0.5 ? 7 : 3;
    const bm = placeIn(tonicPc + upper, 72);
    const offsetSec = b.absBar === 0 ? Math.min(2.1, b.barSec * 0.52) : 3 * eighth;
    playBeacon(ctx, beaconBus, beaconEcho, bm, bm - 1, b.time + offsetSec, 0.11 + I.melody * 0.05);
  }

  // Seeded Sci-Fi Flourishes (A: Star Chart Chime, B: Phosphor Telemetry, C: Low Drawn-Out Cold Holo-Bloom)
  // Float softly in gaps every ~6 bars across the 44-bar chapter, never taking over.
  const flourishHash = hash(b.absBar * 31 + chSeed + 11);
  if (b.absBar > 2 && b.absBar % 6 === 3 && flourishHash < 0.72) {
    if (flourishKind === 0 && I.melody > 0.04) {
      // A. Star Chart Chime (warm 2:1 FM crystalline chime arp)
      const cell = STAR_CHART_CELLS[Math.floor(hash(b.absBar * 41 + chSeed) * STAR_CHART_CELLS.length)];
      const base = placeIn(tonicPc, 60);
      playStarChart(ctx, motifBus, motifEcho, cell.map((iv) => base + iv), b.time + eighth * 2, 0.08 + I.melody * 0.05);
    } else if (flourishKind === 1 && I.melody > 0.04) {
      // B. Phosphor Telemetry (subtle star-chart sonar ping)
      const pair = hash(b.absBar * 43 + chSeed) < 0.5 ? [84, 79] : [79, 72];
      const shift = tonicPc <= 6 ? tonicPc : tonicPc - 12;
      playPhosphor(ctx, beaconBus, beaconEcho, pair[0] + shift, pair[1] + shift, b.time + eighth * 4, 0.095 + I.melody * 0.055);
    } else if (flourishKind === 2 && I.chords > 0.04) {
      // C. Cold Holo-Bloom — lower octave & drawn out longer (~9.5 s)
      const hChord = HOLO_CHORDS[Math.floor(hash(b.absBar * 47 + chSeed) * HOLO_CHORDS.length)];
      const base = placeIn(tonicPc, 48); // one octave lower
      playHoloBloom(ctx, swellsBus, hChord.map((iv) => base + iv), b.time + eighth, 0.16 + I.chords * 0.09);
    }
  }

  // 6. Horizon Strings — lush bowed voices leading the real 4-Act thematic arc
  if (I.melody > 0.04) {
    const sScale = 0.78 + I.melody * 0.35;
    if (quiet === 2 || quiet === 4) {
      // Out of the near silence: a low cello, then viola and (over the next chord) violin
      const t = b.barSec / 4, back = quiet === 4;
      playBowedString(ctx, stringsBus, 36 + tonicPc + chordObj.cello, b.time + (back ? 0 : 2 * t), (back ? 8 : 6.5) * t, back ? 0.24 : 0.22, -0.32, 210, back ? 900 : 800, 7);
      playBowedString(ctx, stringsBus, 48 + tonicPc + chordObj.viola[0], b.time + (back ? 0.4 : 4.6) * t, (back ? 7 : 4.6) * t, back ? 0.16 : 0.12, 0.14, 480, back ? 1450 : 1300, 9);
      if (back) playBowedString(ctx, stringsBus, 48 + tonicPc + chordObj.violin[0], b.time + 2.2 * t, 6.5 * t, 0.1, 0.36, 900, 2000, 11);
    }
    if (act === 0 && sec === 'intro' && b.barInSection === secBars - 1) {
      // Distant low cello shadow on bar 3 announcing Act II: Ascent
      playBowedString(ctx, stringsBus, 36 + tonicPc + chordObj.cello, b.time + 4 * eighth, b.barSec * 1.35, 0.11 * sScale, -0.32, 210, 720, 7);
    } else if (act === 0 && sec === 'grooveB' && b.barInSection === Math.max(2, Math.floor(secBars / 2)) - 1) {
      // Distant cello breath before second Ascent
      playBowedString(ctx, stringsBus, 36 + tonicPc + chordObj.cello, b.time + 4 * eighth, b.barSec * 1.25, 0.11 * sScale, -0.32, 210, 740, 7);
    } else if (act === 1) {
      // Act II: Ascent — cello steps up, viola climbs rising theme, violin breathes softly on bars 4-7
      const cNote = 36 + tonicPc + chordObj.cello;
      playBowedString(ctx, stringsBus, cNote, b.time, b.barSec * 1.15, (0.20 + energyNow * 0.07) * sScale, -0.32, 210, 760 + energyNow * 320, 7);
      const vn = chordObj.viola;
      playBowedString(ctx, stringsBus, 48 + tonicPc + vn[0], b.time, b.barSec * 0.56, (0.13 + energyNow * 0.07) * sScale, 0.12, 480, 1280 + energyNow * 480, 9.5);
      playBowedString(ctx, stringsBus, 48 + tonicPc + vn[1 % vn.length], b.time + 4 * eighth, b.barSec * 0.58, (0.15 + energyNow * 0.07) * sScale, 0.16, 480, 1380 + energyNow * 480, 10);
      if (useHighViolin && (energyNow > 0.55 || b.barInSection >= 4) && chordObj.violin.length) {
        playBowedString(ctx, stringsBus, 48 + tonicPc + chordObj.violin[0], b.time + 2 * eighth, b.barSec * 1.0, (0.07 + energyNow * 0.04) * sScale, 0.36, 900, 2050, 12);
      }
    } else if (act === 2) {
      // Act III: Horizon — wide cello + fifth foundation, inner viola harmony, soaring high violin theme
      const octLift = sec === 'peak2' ? 12 : 0;
      const cNote = 36 + tonicPc + chordObj.cello;
      playBowedString(ctx, stringsBus, cNote, b.time, b.barSec * 1.2, 0.29 * sScale, -0.34, 210, 1020, 7);
      playBowedString(ctx, stringsBus, cNote + 7, b.time, b.barSec * 1.15, 0.19 * sScale, 0.30, 280, 1080, 8);
      const v0 = 48 + tonicPc + chordObj.viola[0];
      playBowedString(ctx, stringsBus, v0, b.time, b.barSec * 1.1, 0.18 * sScale, -0.14, 480, 1560, 9.5);
      if (useHighViolin && chordObj.violin.length) {
        const hi = chordObj.violin;
        const vLift = octLift && hi.slice(0, 2).every((n) => n < 24) ? 12 : 0;
        playBowedString(ctx, stringsBus, 48 + tonicPc + hi[0] + vLift, b.time, b.barSec * 0.62, 0.16 * sScale, 0.36, 900, 2150, 12);
        if (hi.length > 1) {
          playBowedString(ctx, stringsBus, 48 + tonicPc + hi[1] + vLift, b.time + 4 * eighth, b.barSec * 0.6, 0.145 * sScale, 0.32, 900, 2050, 11.5);
        }
      }
    } else if (act === 3 && b.barInSection < 3) {
      // Act IV: Return — high strings dissolve over bars 0-2 to a fading lone cello harmonic
      const fade = 1 - b.barInSection / 3;
      playBowedString(ctx, stringsBus, 36 + tonicPc + chordObj.cello, b.time, b.barSec * 1.35, 0.16 * fade * sScale, -0.25, 210, 680, 7);
      if (b.barInSection < 2 && useHighViolin && chordObj.violin.length) {
        playBowedString(ctx, stringsBus, 48 + tonicPc + chordObj.violin[0], b.time + 2 * eighth, b.barSec * 1.1, 0.065 * fade * sScale, 0.36, 900, 1780, 10);
      }
    }
  }
}

function tone(_ctx: BaseAudioContext, _t: Tone, _out: AudioNode, _midi: number, _time: number, _dur: number, _vel: number, _pan: number): boolean {
  return false;
}

export const AMBIENT_HOOKS: StationHooks = {
  tone,
  bar: onBar,
  ownSectionFx: true,
  ownMix: true,
  bus: (ctx, id, out) => (id === 'pulse' ? spaceBus(ctx, 'pulse', out) : out),
  layers: setLayers,
  teardown,
};

/** Development and tests: direct access to the station's voices. */
export const AMBIENT_VOICES = { playNebula, playPulseNote, playSwell, playHoloBloom, playMotif, playGlass, playStarChart, playBeacon, playPhosphor, playBowedString };
