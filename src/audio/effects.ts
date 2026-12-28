/**
 * Mix bus built from native Web Audio nodes only (works in AudioContext and
 * OfflineAudioContext, so the whole mix can be rendered and measured offline).
 *
 * Every musical layer (drums, bass, chords, melody, vocals, fx) has its own
 * level gain. A mixer slider moves that gain directly, so a change is heard on
 * notes that are already sounding — not only on notes scheduled later.
 *
 *   voice → epoch gain → layer level ─┬→ duck (sidechain) → tone → saturation → glue → master
 *                                     ├→ reverb send
 *                                     └→ delay send
 *   ambience (rain / vinyl) → master   (bypasses compression so the kick cannot pump the rain)
 */

export type LayerId = 'drums' | 'bass' | 'chords' | 'melody' | 'vocals' | 'fx';
export const LAYERS: LayerId[] = ['drums', 'bass', 'chords', 'melody', 'vocals', 'fx'];

/** Destination nodes for one "epoch" of music (one station/seed). */
export type Mix = Record<LayerId, AudioNode> & {
  /** Extra-wet inputs: reverb only, still scaled by the layer slider. */
  wet: Record<LayerId, AudioNode>;
  /** A station's own reverb: `from` taps each layer after its slider, `into` takes the reverb back to the mix. */
  hall: { from: Record<LayerId, AudioNode>; into: AudioNode };
};

export interface LayerRouting {
  reverb: number;
  delay: number;
  duck: number; // 0..1 how strongly the kick ducks this layer
}

export type BusRouting = Record<LayerId, LayerRouting>;

export interface AudioEffectsBus {
  ambienceIn: GainNode;
  masterGain: GainNode;
  analyser: AnalyserNode;
  /** Start a fresh set of voice inputs and fade the previous set out (station / seed change). */
  newEpoch(fadeSec?: number): Mix;
  setLayerLevel(layer: LayerId, gain: number, when?: number): void;
  setRouting(routing: BusRouting): void;
  setWarmth(warmth: number): void;
  setTapeGrit(grit: number): void;
  setDelayTimeForBpm(bpm: number, feel?: 'dotted' | 'quarter' | 'triplet'): void;
  setMasterVolume(vol: number, muted: boolean, timeConstant?: number): void;
  triggerSidechain(time: number, depth: number, releaseSec: number): void;
  /** Arrangement filter move on the chord layer (0 = closed/dark, 1 = fully open). */
  rampChordTone(open: number, time: number, durationSec: number): void;
  /** Arrangement high-pass lift on bass + chords used by builds (0 = off, 1 = thin). */
  rampLift(amount: number, time: number, durationSec: number): void;
  /** A silent beat before a drop: the dry mix dips from `time` for `durationSec` while reverb and echoes ring on. */
  gap(time: number, durationSec: number): void;
  /** Centre (Hz) and Q of the band-pass the echoes run through. */
  setDelayBand(centerHz: number, q: number): void;
}

function createHallImpulse(ctx: BaseAudioContext, durationSec: number, decay: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay) * Math.min(1, i / (sampleRate * 0.012));
      const white = Math.random() * 2 - 1;
      const damp = 0.22 + 0.68 * (1 - t);
      lp = lp + damp * (white - lp);
      // A few early reflections give the tail a sense of walls instead of pure wash.
      const early = i < sampleRate * 0.09 && i % Math.floor(sampleRate * (0.011 + ch * 0.003)) === 0 ? 0.5 : 0;
      data[i] = (lp + early * white) * env * 0.85;
    }
  }
  return buffer;
}

function createTapeCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = 1 + drive * 3.4;
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

/** Soft clipper: transparent below ~-3 dBFS, rounds everything above so the output can never hard-clip. */
function createSafetyCurve(): Float32Array<ArrayBuffer> {
  const samples = 4096;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const knee = 0.7;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee)) * 0.92;
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

const DEFAULT_ROUTING: BusRouting = {
  drums: { reverb: 0.06, delay: 0, duck: 0 },
  bass: { reverb: 0, delay: 0, duck: 0.6 },
  chords: { reverb: 0.3, delay: 0.05, duck: 0.6 },
  melody: { reverb: 0.3, delay: 0.25, duck: 0.15 },
  vocals: { reverb: 0.4, delay: 0.3, duck: 0.2 },
  fx: { reverb: 0.3, delay: 0.1, duck: 0 },
};

/** k-rate filter: coefficients once per render quantum instead of per sample (see instruments.ts). */
function biquad(ctx: BaseAudioContext): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  try {
    f.frequency.automationRate = 'k-rate';
    f.Q.automationRate = 'k-rate';
  } catch {
    /* a-rate only */
  }
  return f;
}

export function createEffectsBus(ctx: BaseAudioContext): AudioEffectsBus {
  // ---- Reverb ------------------------------------------------------------
  const reverbIn = ctx.createGain();
  const convolver = ctx.createConvolver();
  convolver.buffer = createHallImpulse(ctx, 2.4, 2.2);
  const reverbHP = biquad(ctx);
  reverbHP.type = 'highpass';
  reverbHP.frequency.value = 260; // keeps low-mid mud out of the return
  const reverbLP = biquad(ctx);
  reverbLP.type = 'lowpass';
  reverbLP.frequency.value = 7200;
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.value = 0.8;
  reverbIn.connect(reverbHP);
  reverbHP.connect(convolver); // unplugged while a station sends nothing here (setRouting)
  convolver.connect(reverbLP);
  reverbLP.connect(reverbReturn);

  // ---- Ping-pong delay ---------------------------------------------------
  const delayIn = ctx.createGain();
  const delayL = ctx.createDelay(2.0);
  const delayR = ctx.createDelay(2.0);
  delayL.delayTime.value = 0.375;
  delayR.delayTime.value = 0.375;
  const delayFilter = biquad(ctx);
  delayFilter.type = 'bandpass';
  delayFilter.frequency.value = 1500;
  delayFilter.Q.value = 0.45;
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = 0.42;
  const panL = ctx.createStereoPanner();
  panL.pan.value = -0.7;
  const panR = ctx.createStereoPanner();
  panR.pan.value = 0.7;
  const delayReturn = ctx.createGain();
  delayReturn.gain.value = 0.7;
  delayIn.connect(delayFilter);
  delayFilter.connect(delayL);
  delayL.connect(delayR);
  delayR.connect(delayFeedback);
  delayFeedback.connect(delayFilter);
  delayL.connect(panL);
  delayR.connect(panR);
  panL.connect(delayReturn);
  panR.connect(delayReturn);
  delayReturn.connect(reverbIn); // a little diffusion on the echoes

  // ---- Master chain ------------------------------------------------------
  const preMaster = ctx.createGain();
  const warmthFilter = biquad(ctx);
  warmthFilter.type = 'lowpass';
  warmthFilter.frequency.value = 9000;
  warmthFilter.Q.value = 0.6;
  const tapeShaper = ctx.createWaveShaper();
  tapeShaper.curve = createTapeCurve(0.2);
  tapeShaper.oversample = '2x';
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 14;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.012;
  compressor.release.value = 0.22;
  const makeup = ctx.createGain();
  makeup.gain.value = 1.25;
  // Brick-wall stage: the glue compressor's 12 ms attack lets drum and pluck transients
  // through, and with make-up gain they used to hit the safety shaper's hard ceiling.
  // The node looks ahead a few ms, so a 1 ms attack catches them cleanly.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.09;
  // Cancels the node's built-in make-up gain (≈ +1.7 dB at these settings).
  const limiterTrim = ctx.createGain();
  limiterTrim.gain.value = 0.82;
  const safety = ctx.createWaveShaper();
  safety.curve = createSafetyCurve();
  safety.oversample = '2x';
  const ambienceIn = ctx.createGain();
  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.0001;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.82;

  preMaster.connect(warmthFilter);
  reverbReturn.connect(warmthFilter);
  delayReturn.connect(warmthFilter);
  warmthFilter.connect(tapeShaper);
  tapeShaper.connect(compressor);
  compressor.connect(makeup);
  makeup.connect(limiter);
  limiter.connect(limiterTrim);
  limiterTrim.connect(safety);
  ambienceIn.connect(safety);
  safety.connect(masterGain);
  masterGain.connect(analyser);
  analyser.connect(ctx.destination);

  // ---- Arrangement filters -----------------------------------------------
  const chordTone = biquad(ctx);
  chordTone.type = 'lowpass';
  chordTone.frequency.value = 16000;
  chordTone.Q.value = 0.9;
  const lift = biquad(ctx);
  lift.type = 'highpass';
  lift.frequency.value = 20;
  lift.Q.value = 0.7;
  chordTone.connect(lift);
  lift.connect(preMaster);

  // ---- Layers ------------------------------------------------------------
  interface Layer {
    level: GainNode;
    wetLevel: GainNode;
    duck: GainNode;
    reverbSend: GainNode;
    delaySend: GainNode;
    duckDepth: number;
    // Last sidechain envelope, kept so an overlapping trigger can start from the
    // exact value the previous release has reached (no jump, same in every browser).
    scT: number;
    scFloor: number;
    scTc: number;
  }
  const layers = {} as Record<LayerId, Layer>;
  for (const id of LAYERS) {
    const level = ctx.createGain();
    const wetLevel = ctx.createGain();
    const duck = ctx.createGain();
    const reverbSend = ctx.createGain();
    const delaySend = ctx.createGain();
    level.connect(duck);
    if (id === 'chords') {
      duck.connect(chordTone);
    } else if (id === 'bass') {
      duck.connect(lift);
    } else {
      duck.connect(preMaster);
    }
    duck.connect(reverbSend);
    duck.connect(delaySend);
    reverbSend.connect(reverbIn);
    delaySend.connect(delayIn);
    wetLevel.connect(reverbIn);
    layers[id] = { level, wetLevel, duck, reverbSend, delaySend, duckDepth: 0, scT: -1, scFloor: 1, scTc: 0.1 };
  }

  let currentEpoch: { ins: GainNode[] } | null = null;
  let lastGrit = -1;
  let hallUsed = true;
  let hallTimer: number | null = null;

  const bus: AudioEffectsBus = {
    ambienceIn,
    masterGain,
    analyser,

    newEpoch(fadeSec = 0.4) {
      const now = ctx.currentTime;
      if (currentEpoch) {
        const old = currentEpoch.ins;
        for (const g of old) {
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(g.gain.value, now);
          g.gain.linearRampToValueAtTime(0, now + fadeSec);
        }
        // Ducks, gaps and filter moves the old piece had scheduled ahead (seconds of them, around a scene's build).
        for (const id of LAYERS) {
          layers[id].duck.gain.cancelScheduledValues(now);
          layers[id].duck.gain.setTargetAtTime(1, now, 0.05);
          layers[id].scT = -1;
        }
        preMaster.gain.cancelScheduledValues(now);
        preMaster.gain.setTargetAtTime(1, now, 0.02);
        chordTone.frequency.cancelScheduledValues(now);
        lift.frequency.cancelScheduledValues(now);
        // Voices are scheduled at most about seven seconds ahead (engine.ts, RESERVE_SEC); once
        // that has passed nothing audible can reach these nodes, so detach them for GC.
        if (typeof window !== 'undefined' && ctx instanceof AudioContext) {
          window.setTimeout(() => old.forEach((g) => g.disconnect()), (fadeSec + 8) * 1000);
        }
      }
      const ins: GainNode[] = [];
      const mix = { wet: {}, hall: { from: {}, into: lift } } as unknown as Mix;
      for (const id of LAYERS) {
        const dry = ctx.createGain();
        const wet = ctx.createGain();
        dry.connect(layers[id].level);
        wet.connect(layers[id].wetLevel);
        ins.push(dry, wet);
        mix[id] = dry;
        mix.wet[id] = wet;
        mix.hall.from[id] = layers[id].duck;
      }
      currentEpoch = { ins };
      return mix;
    },

    setLayerLevel(layer, gain, when) {
      const t = when ?? ctx.currentTime;
      const g = Math.max(0, gain);
      layers[layer].level.gain.setTargetAtTime(g, t, 0.05);
      layers[layer].wetLevel.gain.setTargetAtTime(g, t, 0.05);
    },

    setRouting(routing) {
      const now = ctx.currentTime;
      for (const id of LAYERS) {
        const r = routing[id] ?? DEFAULT_ROUTING[id];
        layers[id].reverbSend.gain.setTargetAtTime(r.reverb, now, 0.1);
        layers[id].delaySend.gain.setTargetAtTime(r.delay, now, 0.1);
        layers[id].duckDepth = r.duck;
      }
      // A station with a hall of its own (Space Ambient) sends nothing, and then this one rests: a hall works as hard on
      // next to nothing as on music. Its predecessor's sends fade first. (Only live: an offline render has no timers.)
      hallUsed = LAYERS.some((id) => { const r = routing[id] ?? DEFAULT_ROUTING[id]; return r.reverb > 0 || r.delay > 0; });
      if (hallTimer !== null) {
        window.clearTimeout(hallTimer);
        hallTimer = null;
      }
      if (hallUsed) reverbHP.connect(convolver);
      else if (typeof window !== 'undefined' && ctx instanceof AudioContext) {
        hallTimer = window.setTimeout(() => {
          hallTimer = null;
          if (!hallUsed) reverbHP.disconnect();
        }, 2000);
      }
    },

    setWarmth(warmth) {
      // 0 → 1.6 kHz (muffled, cosy) … 1 → 17 kHz (open, crisp)
      const clamped = Math.max(0, Math.min(1, warmth));
      const freq = 1600 * Math.pow(10.6, clamped);
      warmthFilter.frequency.setTargetAtTime(freq, ctx.currentTime, 0.08);
    },

    setTapeGrit(grit) {
      const g = Math.round(Math.max(0, Math.min(1, grit)) * 20) / 20;
      if (g === lastGrit) return; // swapping curves mid-signal clicks; only do it on real change
      lastGrit = g;
      tapeShaper.curve = createTapeCurve(g * 0.8);
    },

    setDelayTimeForBpm(bpm, feel = 'dotted') {
      const beat = 60 / Math.max(40, bpm);
      const t = Math.min(1.9, feel === 'dotted' ? beat * 0.75 : feel === 'triplet' ? beat * (2 / 3) : beat);
      delayL.delayTime.setTargetAtTime(t, ctx.currentTime, 0.12);
      delayR.delayTime.setTargetAtTime(t, ctx.currentTime, 0.12);
    },

    setMasterVolume(vol, muted, timeConstant = 0.04) {
      // Perceptual taper: the bottom half of the slider is actually usable.
      const v = Math.max(0, Math.min(1, vol));
      const target = muted ? 0.0001 : Math.max(0.0001, v * v * 0.9);
      masterGain.gain.setTargetAtTime(target, ctx.currentTime, timeConstant);
    },

    triggerSidechain(time, depth, releaseSec) {
      if (depth <= 0.02) return;
      for (const id of LAYERS) {
        const L = layers[id];
        const d = L.duckDepth * depth;
        if (d <= 0.01) continue;
        const g = L.duck.gain;
        const floor = Math.max(0.12, 1 - d);
        const tc = Math.max(0.03, releaseSec / 3);
        let from = 1;
        if (L.scT >= 0) {
          const since = time - (L.scT + 0.03);
          from = since <= 0 ? L.scFloor : 1 + (L.scFloor - 1) * Math.exp(-since / L.scTc);
        }
        g.cancelScheduledValues(time);
        g.setValueAtTime(from, time);
        g.linearRampToValueAtTime(Math.min(from, floor), time + 0.012);
        g.setTargetAtTime(1.0, time + 0.03, tc);
        L.scT = time;
        L.scFloor = Math.min(from, floor);
        L.scTc = tc;
      }
    },

    rampChordTone(open, time, durationSec) {
      const f = 380 * Math.pow(42, Math.max(0, Math.min(1, open)));
      chordTone.frequency.setTargetAtTime(f, time, Math.max(0.05, durationSec / 3));
    },

    rampLift(amount, time, durationSec) {
      const f = 20 * Math.pow(22, Math.max(0, Math.min(1, amount)));
      lift.frequency.setTargetAtTime(f, time, Math.max(0.05, durationSec / 3));
    },

    gap(time, durationSec) {
      const g = preMaster.gain;
      const back = time + Math.max(0.05, durationSec);
      g.cancelScheduledValues(time);
      g.setValueAtTime(1, time);
      g.setTargetAtTime(0.03, time, 0.014);
      // Back in full on the drop's downbeat, not a ramp after it: a 4 ms ramp that ends exactly there,
      // anchored where the fall has got to, so tails still ringing don't click (A7).
      const ramp = 0.004;
      const from = Math.max(time + 0.01, back - ramp);
      g.setValueAtTime(0.03 + 0.97 * Math.exp(-(from - time) / 0.014), from);
      g.linearRampToValueAtTime(1, back);
    },

    setDelayBand(centerHz, q) {
      delayFilter.frequency.setTargetAtTime(centerHz, ctx.currentTime, 0.1);
      delayFilter.Q.setTargetAtTime(q, ctx.currentTime, 0.1);
    },
  };

  bus.setRouting(DEFAULT_ROUTING);
  return bus;
}
