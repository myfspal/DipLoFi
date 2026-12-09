/**
 * Studio-grade procedural effects bus built entirely with native Web Audio API.
 * - Algorithmic stereo convolution reverb (synthesized warm hall impulse response)
 * - Tempo-synced stereo ping-pong dotted-eighth delay
 * - Smooth sidechain pumping bus (for RÜFÜS / ODESZA / Tropical / Synthwave groove)
 * - Subtle analog tape saturator (WaveShaper)
 * - Master warmth low-pass filter, dynamics limiter, and real-time AnalyserNode
 */

export interface AudioEffectsBus {
  musicIn: GainNode;
  sidechainIn: GainNode;
  drumsIn: GainNode;
  ambienceIn: GainNode;
  reverbSend: GainNode;
  delaySend: GainNode;
  masterGain: GainNode;
  analyser: AnalyserNode;
  setWarmth(warmth: number): void;
  setTapeGrit(grit: number): void;
  setDelayTimeForBpm(bpm: number): void;
  setMasterVolume(vol: number, muted: boolean): void;
  triggerSidechain(time: number, depth: number, releaseSec: number): void;
}

function createHallImpulse(ctx: AudioContext, durationSec = 2.8, decay = 2.6): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Soft pre-delay & smooth exponential tail with progressive high-frequency damping
      const env = Math.pow(1 - t, decay) * Math.min(1, i / (sampleRate * 0.018));
      const white = Math.random() * 2 - 1;
      const damp = 0.25 + 0.65 * (1 - t);
      lp = lp + damp * (white - lp);
      data[i] = lp * env * 0.85;
    }
  }
  return buffer;
}

function createTapeCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const k = 1 + drive * 3.8;
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

export function createEffectsBus(ctx: AudioContext): AudioEffectsBus {
  const musicIn = ctx.createGain();
  const sidechainIn = ctx.createGain();
  const sidechainGain = ctx.createGain();
  const drumsIn = ctx.createGain();
  const ambienceIn = ctx.createGain();

  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 0.42;

  const delaySend = ctx.createGain();
  delaySend.gain.value = 0.28;

  // Convolution Reverb
  const convolver = ctx.createConvolver();
  convolver.buffer = createHallImpulse(ctx, 2.7, 2.7);
  const reverbHighpass = ctx.createBiquadFilter();
  reverbHighpass.type = 'highpass';
  reverbHighpass.frequency.value = 180;
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.value = 0.62;

  reverbSend.connect(convolver);
  convolver.connect(reverbHighpass);
  reverbHighpass.connect(reverbReturn);

  // Stereo Ping-Pong Delay
  const delayL = ctx.createDelay(2.0);
  const delayR = ctx.createDelay(2.0);
  delayL.delayTime.value = 0.375;
  delayR.delayTime.value = 0.375;

  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 2800;

  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = 0.38;

  const panL = ctx.createStereoPanner();
  panL.pan.value = -0.65;
  const panR = ctx.createStereoPanner();
  panR.pan.value = 0.65;

  const delayReturn = ctx.createGain();
  delayReturn.gain.value = 0.5;

  delaySend.connect(delayFilter);
  delayFilter.connect(delayL);
  delayL.connect(delayR);
  delayR.connect(delayFeedback);
  delayFeedback.connect(delayFilter);
  delayL.connect(panL);
  delayR.connect(panR);
  panL.connect(delayReturn);
  panR.connect(delayReturn);

  // Sidechain pump path
  sidechainIn.connect(sidechainGain);

  // Warmth filter + subtle tape saturation on musical bus (ambience bypasses heavy lowpass)
  const warmthFilter = ctx.createBiquadFilter();
  warmthFilter.type = 'lowpass';
  warmthFilter.frequency.value = 6500;
  warmthFilter.Q.value = 0.65;

  const tapeShaper = ctx.createWaveShaper();
  tapeShaper.curve = createTapeCurve(0.25);
  tapeShaper.oversample = '2x';

  musicIn.connect(warmthFilter);
  sidechainGain.connect(warmthFilter);
  reverbReturn.connect(warmthFilter);
  delayReturn.connect(warmthFilter);
  drumsIn.connect(warmthFilter);

  warmthFilter.connect(tapeShaper);

  // Gentle Glue Compressor / Limiter
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.2;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.18;

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.0001;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.82;

  tapeShaper.connect(compressor);
  ambienceIn.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(analyser);
  analyser.connect(ctx.destination);

  return {
    musicIn,
    sidechainIn,
    drumsIn,
    ambienceIn,
    reverbSend,
    delaySend,
    masterGain,
    analyser,

    setWarmth(warmth: number) {
      // Exponential curve: 0 -> 1500Hz warm muffled room, 1 -> 15500Hz bright open air
      const clamped = Math.max(0, Math.min(1, warmth));
      const freq = 1500 * Math.pow(10.3, clamped);
      warmthFilter.frequency.setTargetAtTime(freq, ctx.currentTime, 0.08);
    },

    setTapeGrit(grit: number) {
      tapeShaper.curve = createTapeCurve(Math.max(0, Math.min(1, grit)) * 0.85);
    },

    setDelayTimeForBpm(bpm: number) {
      const dottedEighth = (60 / Math.max(50, bpm)) * 0.75;
      delayL.delayTime.setTargetAtTime(dottedEighth, ctx.currentTime, 0.12);
      delayR.delayTime.setTargetAtTime(dottedEighth * 0.985, ctx.currentTime, 0.12);
    },

    setMasterVolume(vol: number, muted: boolean) {
      const target = muted ? 0.0001 : Math.max(0.0001, Math.min(1, vol) * 0.88);
      masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.04);
    },

    triggerSidechain(time: number, depth: number, releaseSec: number) {
      if (depth <= 0.02) return;
      const g = sidechainGain.gain;
      const duckFloor = Math.max(0.18, 1 - depth * 0.72);
      g.cancelScheduledValues(time);
      g.setValueAtTime(1.0, time);
      g.linearRampToValueAtTime(duckFloor, time + 0.014);
      g.exponentialRampToValueAtTime(1.0, time + Math.max(0.08, releaseSec));
    },
  };
}
