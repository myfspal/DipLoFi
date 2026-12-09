import { AudioEffectsBus } from './effects';
import { midiToFreq } from './theory';

/**
 * Shared cached noise buffers (created once per AudioContext) so drum hits,
 * rain, and vinyl beds allocate almost zero memory during long sessions.
 */
export interface NoiseBuffers {
  white: AudioBuffer;
  pink: AudioBuffer;
  vinylCrackle: AudioBuffer;
}

export function createNoiseBuffers(ctx: AudioContext): NoiseBuffers {
  const sr = ctx.sampleRate;

  // 2s white noise for crisp percussion
  const white = ctx.createBuffer(2, sr * 2, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = white.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      d[i] = Math.random() * 2 - 1;
    }
  }

  // 4s stereo pink noise (Paul Kellet's filter) for rich rain & ambience
  const pink = ctx.createBuffer(2, sr * 4, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = pink.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.095;
      b6 = w * 0.115926;
    }
  }

  // 6s warm vinyl dust & crackle loop (subtle hiss + sparse organic pops)
  const vinylCrackle = ctx.createBuffer(2, sr * 6, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = vinylCrackle.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      lp = lp * 0.86 + w * 0.14;
      let sample = lp * 0.045;
      const r = Math.random();
      if (r < 0.00022) {
        // Gentle warm vinyl tick
        sample += (Math.random() * 2 - 1) * (0.28 + Math.random() * 0.45);
      } else if (r < 0.0014) {
        // Micro grain dust
        sample += (Math.random() * 2 - 1) * 0.08;
      }
      d[i] = sample;
    }
  }

  return { white, pink, vinylCrackle };
}

/**
 * Continuous procedural Rain + Vinyl Ambience Bed Controller.
 */
export class AmbienceBed {
  private rainGain: GainNode;
  private vinylGain: GainNode;
  private rainSources: AudioBufferSourceNode[] = [];
  private vinylSource: AudioBufferSourceNode | null = null;
  private lfo: OscillatorNode | null = null;

  constructor(ctx: AudioContext, bus: AudioEffectsBus, buffers: NoiseBuffers) {
    // Stereo layered rain: warm low body + crisp window shimmer modulated slowly
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.0001;

    const rainBodyFilter = ctx.createBiquadFilter();
    rainBodyFilter.type = 'bandpass';
    rainBodyFilter.frequency.value = 820;
    rainBodyFilter.Q.value = 0.55;

    const rainHighFilter = ctx.createBiquadFilter();
    rainHighFilter.type = 'highpass';
    rainHighFilter.frequency.value = 2600;

    const rainHighTrim = ctx.createGain();
    rainHighTrim.gain.value = 0.24;

    const srcA = ctx.createBufferSource();
    srcA.buffer = buffers.pink;
    srcA.loop = true;

    const srcB = ctx.createBufferSource();
    srcB.buffer = buffers.pink;
    srcB.loop = true;
    srcB.playbackRate.value = 1.07;

    // Gentle wind swell LFO modulating rain filter
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 0.09;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 240;
    this.lfo.connect(lfoDepth);
    lfoDepth.connect(rainBodyFilter.frequency);

    srcA.connect(rainBodyFilter);
    rainBodyFilter.connect(this.rainGain);
    srcB.connect(rainHighFilter);
    rainHighFilter.connect(rainHighTrim);
    rainHighTrim.connect(this.rainGain);
    this.rainGain.connect(bus.ambienceIn);

    srcA.start();
    srcB.start();
    this.lfo.start();
    this.rainSources = [srcA, srcB];

    // Vinyl dust & tape crackle bed
    this.vinylGain = ctx.createGain();
    this.vinylGain.gain.value = 0.0001;

    const vinylHP = ctx.createBiquadFilter();
    vinylHP.type = 'highpass';
    vinylHP.frequency.value = 550;

    const vinylLP = ctx.createBiquadFilter();
    vinylLP.type = 'lowpass';
    vinylLP.frequency.value = 7200;

    const vSrc = ctx.createBufferSource();
    vSrc.buffer = buffers.vinylCrackle;
    vSrc.loop = true;
    vSrc.connect(vinylHP);
    vinylHP.connect(vinylLP);
    vinylLP.connect(this.vinylGain);
    this.vinylGain.connect(bus.ambienceIn);
    vSrc.start();
    this.vinylSource = vSrc;
  }

  setLevels(ctx: AudioContext, rain: number, vinyl: number, active: boolean): void {
    const rTarget = active ? Math.max(0.0001, rain * 0.42) : 0.0001;
    const vTarget = active ? Math.max(0.0001, vinyl * 0.48) : 0.0001;
    this.rainGain.gain.setTargetAtTime(rTarget, ctx.currentTime, 0.14);
    this.vinylGain.gain.setTargetAtTime(vTarget, ctx.currentTime, 0.14);
  }

  dispose(): void {
    for (const s of this.rainSources) {
      try { s.stop(); } catch { /* noop */ }
    }
    try { this.vinylSource?.stop(); } catch { /* noop */ }
    try { this.lfo?.stop(); } catch { /* noop */ }
  }
}

/* =========================================================================
 * MELODIC & HARMONIC INSTRUMENTS
 * ========================================================================= */

/**
 * Warm Rhodes / Wurlitzer electric piano chord voice with gentle FM tine
 * and subtle analog wow/flutter when vinyl grit is dialed up.
 */
export function playRhodesNote(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  vinylDrift = 0.3,
  useSidechain = false
): void {
  const freq = midiToFreq(midi);
  const driftCents = (Math.random() - 0.5) * 14 * vinylDrift;

  const carrier = ctx.createOscillator();
  carrier.type = 'sine';
  carrier.frequency.setValueAtTime(freq, time);
  carrier.detune.setValueAtTime(driftCents, time);

  // Classic Rhodes FM bell tine (ratio 3x or 4x, fast decay)
  const mod = ctx.createOscillator();
  mod.type = 'sine';
  mod.frequency.setValueAtTime(freq * 3.0, time);

  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(freq * 0.85 * velocity, time);
  modGain.gain.exponentialRampToValueAtTime(0.01, time + Math.min(0.45, duration * 0.5));

  // Warm body overtone
  const overtone = ctx.createOscillator();
  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq, time);
  overtone.detune.setValueAtTime(driftCents + 4, time);

  const overtoneGain = ctx.createGain();
  overtoneGain.gain.value = 0.24;

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.14 * velocity, time + 0.014);
  amp.gain.exponentialRampToValueAtTime(0.055 * velocity, time + Math.min(0.7, duration * 0.65));
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.35);

  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.55, Math.min(0.55, (midi - 62) * 0.032));

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(amp);
  overtone.connect(overtoneGain);
  overtoneGain.connect(amp);
  amp.connect(pan);

  const dest = useSidechain ? bus.sidechainIn : bus.musicIn;
  pan.connect(dest);
  pan.connect(bus.reverbSend);

  carrier.start(time);
  mod.start(time);
  overtone.start(time);
  const stopAt = time + duration + 0.4;
  carrier.stop(stopAt);
  mod.stop(stopAt);
  overtone.stop(stopAt);
}

/**
 * Lush detuned analog Juno / Prophet pad chord (sidechained for breathing RÜFÜS / ODESZA / Synthwave vibes).
 */
export function playAnalogPadChord(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  voicing: number[],
  time: number,
  duration: number,
  velocity: number,
  brightness = 0.55,
  attackSec = 0.35,
  sidechained = true
): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const baseCut = 420 + brightness * 1750;
  filter.frequency.setValueAtTime(baseCut * 0.55, time);
  filter.frequency.exponentialRampToValueAtTime(baseCut * 1.35, time + Math.min(duration * 0.45, 1.2));
  filter.frequency.exponentialRampToValueAtTime(baseCut * 0.65, time + duration + 0.5);
  filter.Q.value = 1.2;

  const chordGain = ctx.createGain();
  const peak = (0.17 / Math.sqrt(Math.max(1, voicing.length))) * velocity;
  chordGain.gain.setValueAtTime(0.0001, time);
  chordGain.gain.linearRampToValueAtTime(peak, time + Math.min(attackSec, duration * 0.4));
  chordGain.gain.setValueAtTime(peak * 0.9, time + duration * 0.78);
  chordGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.75);

  filter.connect(chordGain);
  const dest = sidechained ? bus.sidechainIn : bus.musicIn;
  chordGain.connect(dest);
  chordGain.connect(bus.reverbSend);

  const stopAt = time + duration + 0.85;
  voicing.forEach((midi, idx) => {
    const freq = midiToFreq(midi);
    const detunes = [-9, 9];
    for (const dt of detunes) {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.setValueAtTime(dt + (Math.random() - 0.5) * 4, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(stopAt);
    }
  });
}

/**
 * Tropical Marimba / Steel-Pan Pluck (sunny FM percussive decay).
 */
export function playTropicalPluck(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  midi: number,
  time: number,
  velocity: number
): void {
  const freq = midiToFreq(midi);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, time);

  // Marimba 4th harmonic mallet ping
  const mod = ctx.createOscillator();
  mod.type = 'sine';
  mod.frequency.setValueAtTime(freq * 4, time);

  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(freq * 1.45 * velocity, time);
  modGain.gain.exponentialRampToValueAtTime(0.01, time + 0.065);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.2 * velocity, time + 0.006);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + 0.34);

  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.5, Math.min(0.5, ((midi - 66) / 14) * 0.45));

  mod.connect(modGain);
  modGain.connect(osc.frequency);
  osc.connect(amp);
  amp.connect(pan);
  pan.connect(bus.musicIn);
  pan.connect(bus.delaySend);
  pan.connect(bus.reverbSend);

  osc.start(time);
  mod.start(time);
  osc.stop(time + 0.38);
  mod.stop(time + 0.38);
}

/**
 * Deep Warm Bass (sub sine + filtered Moog-style sawtooth).
 * Adapts effortlessly between velvety lo-fi sub, tropical bounce, and rolling RÜFÜS/synthwave 16ths.
 */
export function playBassNote(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  style: 'sub' | 'moog' | 'octave' | 'chiptune'
): void {
  const freq = midiToFreq(midi);

  const sub = ctx.createOscillator();
  sub.type = style === 'chiptune' ? 'triangle' : 'sine';
  sub.frequency.setValueAtTime(freq, time);

  const saw = ctx.createOscillator();
  saw.type = style === 'chiptune' ? 'square' : 'sawtooth';
  saw.frequency.setValueAtTime(freq, time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = style === 'moog' || style === 'octave' ? 3.2 : 1.0;

  const startCut = style === 'sub' ? 240 : style === 'chiptune' ? 1400 : 980;
  const endCut = style === 'sub' ? 140 : style === 'chiptune' ? 700 : 210;
  filter.frequency.setValueAtTime(startCut, time);
  filter.frequency.exponentialRampToValueAtTime(endCut, time + Math.min(0.22, duration));

  const sawMix = ctx.createGain();
  sawMix.gain.value = style === 'sub' ? 0.22 : 0.65;

  const amp = ctx.createGain();
  const peak = (style === 'sub' ? 0.28 : 0.24) * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.01);
  amp.gain.setValueAtTime(peak * 0.85, time + Math.max(0.02, duration * 0.72));
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.08);

  sub.connect(amp);
  saw.connect(sawMix);
  sawMix.connect(filter);
  filter.connect(amp);
  amp.connect(bus.musicIn);

  sub.start(time);
  saw.start(time);
  const stopAt = time + duration + 0.12;
  sub.stop(stopAt);
  saw.stop(stopAt);
}

/**
 * HYPNOTIC FORMANT VOCAL CHOP & CHOIR SYNTHESIZER
 * 100% procedural human-like vocal timbres via parallel vowel formant filters
 * (Ah / Ooh / Eh / Ee) with expressive pitch glide, gentle vibrato, and
 * optional ODESZA-style stutter gating.
 */
const VOWEL_FORMANTS: Record<'ah' | 'ooh' | 'eh' | 'ee', [number, number, number]> = {
  ah: [710, 1120, 2450],
  ooh: [320, 860, 2260],
  eh: [540, 1820, 2500],
  ee: [290, 2240, 2980],
};
const VOWEL_KEYS: Array<'ah' | 'ooh' | 'eh' | 'ee'> = ['ah', 'ooh', 'eh', 'ee'];

export function playFormantVocalChop(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  stutterSlices = 1,
  vowelIndex = 0
): void {
  const freq = midiToFreq(midi);
  const vowel = VOWEL_FORMANTS[VOWEL_KEYS[vowelIndex % VOWEL_KEYS.length]];

  // Harmonic vocal-cord source (slightly detuned saw pair + pitch glide-in)
  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  oscA.type = 'sawtooth';
  oscB.type = 'sawtooth';

  const glideStart = freq * 0.945;
  oscA.frequency.setValueAtTime(glideStart, time);
  oscA.frequency.exponentialRampToValueAtTime(freq, time + 0.045);
  oscB.frequency.setValueAtTime(glideStart * 1.004, time);
  oscB.frequency.exponentialRampToValueAtTime(freq * 1.004, time + 0.045);

  // Subtle human vibrato
  const vib = ctx.createOscillator();
  vib.frequency.value = 5.2;
  const vibDepth = ctx.createGain();
  vibDepth.gain.value = freq * 0.008;
  vib.connect(vibDepth);
  vibDepth.connect(oscA.frequency);
  vibDepth.connect(oscB.frequency);

  const sourceBus = ctx.createGain();
  sourceBus.gain.value = 0.55;
  oscA.connect(sourceBus);
  oscB.connect(sourceBus);

  // Three parallel formant bandpass resonators
  const formantSum = ctx.createGain();
  const formantGains = [1.0, 0.72, 0.34];
  const formantQs = [5.5, 7.5, 9.0];

  for (let i = 0; i < 3; i++) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(vowel[i], time);
    bp.Q.value = formantQs[i];
    const g = ctx.createGain();
    g.gain.value = formantGains[i];
    sourceBus.connect(bp);
    bp.connect(g);
    g.connect(formantSum);
  }

  // Envelope with optional ODESZA rhythmic stutter gating
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);

  const peak = 0.24 * velocity;
  if (stutterSlices > 1) {
    const sliceLen = duration / stutterSlices;
    for (let s = 0; s < stutterSlices; s++) {
      const t0 = time + s * sliceLen;
      const tOn = t0 + 0.008;
      const tOff = t0 + sliceLen * 0.68;
      amp.gain.setValueAtTime(0.0001, t0);
      amp.gain.linearRampToValueAtTime(peak * (s === 0 ? 1.0 : 0.85), tOn);
      amp.gain.exponentialRampToValueAtTime(0.004, tOff);
    }
    amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.08);
  } else {
    amp.gain.linearRampToValueAtTime(peak, time + Math.min(0.09, duration * 0.35));
    amp.gain.exponentialRampToValueAtTime(peak * 0.6, time + duration * 0.75);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.25);
  }

  const pan = ctx.createStereoPanner();
  pan.pan.value = (Math.random() - 0.5) * 0.7;

  formantSum.connect(amp);
  amp.connect(pan);
  pan.connect(bus.sidechainIn);
  pan.connect(bus.reverbSend);
  pan.connect(bus.delaySend);

  const stopAt = time + duration + 0.32;
  oscA.start(time);
  oscB.start(time);
  vib.start(time);
  oscA.stop(stopAt);
  oscB.stop(stopAt);
  vib.stop(stopAt);
}

/**
 * Melodic Lead / Arp / Video-Game Chiptune Synth.
 * Smoothly blends between lush glassy analog lead (chiptune = 0)
 * and nostalgic 8-bit/16-bit video game pulse wave (chiptune = 1).
 */
export function playLeadNote(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  chiptuneBlend: number,
  panPos = 0
): void {
  const freq = midiToFreq(midi);

  const analogOsc = ctx.createOscillator();
  analogOsc.type = 'triangle';
  analogOsc.frequency.setValueAtTime(freq, time);

  const chipOsc = ctx.createOscillator();
  chipOsc.type = 'square';
  chipOsc.frequency.setValueAtTime(freq, time);

  const analogGain = ctx.createGain();
  analogGain.gain.value = 1 - chiptuneBlend * 0.65;

  const chipGain = ctx.createGain();
  chipGain.gain.value = chiptuneBlend * 0.42;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1900 + chiptuneBlend * 3600, time);
  filter.frequency.exponentialRampToValueAtTime(950 + chiptuneBlend * 1500, time + duration);

  const amp = ctx.createGain();
  const peak = 0.14 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + (chiptuneBlend > 0.5 ? 0.005 : 0.018));
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.18);

  const pan = ctx.createStereoPanner();
  pan.pan.value = Math.max(-0.7, Math.min(0.7, panPos));

  analogOsc.connect(analogGain);
  chipOsc.connect(chipGain);
  analogGain.connect(filter);
  chipGain.connect(filter);
  filter.connect(amp);
  amp.connect(pan);
  pan.connect(bus.musicIn);
  pan.connect(bus.delaySend);
  pan.connect(bus.reverbSend);

  const stopAt = time + duration + 0.22;
  analogOsc.start(time);
  chipOsc.start(time);
  analogOsc.stop(stopAt);
  chipOsc.stop(stopAt);
}

/**
 * Crystalline Space / Bell Harmonic Chime (used in Space Ambient & Pomodoro transitions).
 */
export function playBellChime(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  midi: number,
  time: number,
  velocity = 0.6
): void {
  const freq = midiToFreq(midi);
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sine';
  osc2.type = 'sine';
  osc1.frequency.setValueAtTime(freq, time);
  osc2.frequency.setValueAtTime(freq * 2.003, time);

  const g1 = ctx.createGain();
  const g2 = ctx.createGain();
  g1.gain.setValueAtTime(0.0001, time);
  g1.gain.linearRampToValueAtTime(0.14 * velocity, time + 0.012);
  g1.gain.exponentialRampToValueAtTime(0.0001, time + 2.2);

  g2.gain.setValueAtTime(0.0001, time);
  g2.gain.linearRampToValueAtTime(0.05 * velocity, time + 0.008);
  g2.gain.exponentialRampToValueAtTime(0.0001, time + 1.1);

  osc1.connect(g1);
  osc2.connect(g2);
  g1.connect(bus.musicIn);
  g1.connect(bus.reverbSend);
  g2.connect(bus.reverbSend);

  osc1.start(time);
  osc2.start(time);
  osc1.stop(time + 2.3);
  osc2.stop(time + 1.2);
}

/* =========================================================================
 * PERCUSSION & DRUMS (100% PROCEDURAL)
 * ========================================================================= */

export function playKick(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  time: number,
  level: number,
  punchy = false
): void {
  if (level <= 0.01) return;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  const startFreq = punchy ? 148 : 112;
  const endFreq = punchy ? 44 : 48;
  osc.frequency.setValueAtTime(startFreq, time);
  osc.frequency.exponentialRampToValueAtTime(endFreq, time + (punchy ? 0.085 : 0.11));

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.46 * level, time + 0.005);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + (punchy ? 0.28 : 0.24));

  osc.connect(amp);
  amp.connect(bus.drumsIn);
  osc.start(time);
  osc.stop(time + 0.32);
}

export function playSnare(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  buffers: NoiseBuffers,
  time: number,
  level: number,
  style: 'lofi' | 'snap' | 'gated' | 'crisp'
): void {
  if (level <= 0.01) return;

  // Noise burst
  const src = ctx.createBufferSource();
  src.buffer = buffers.white;

  const filter = ctx.createBiquadFilter();
  filter.type = style === 'snap' ? 'bandpass' : 'highpass';
  filter.frequency.value =
    style === 'lofi' ? 950 : style === 'snap' ? 2100 : style === 'gated' ? 1100 : 1500;
  filter.Q.value = style === 'snap' ? 1.8 : 0.7;

  const noiseAmp = ctx.createGain();
  const decay = style === 'gated' ? 0.26 : style === 'snap' ? 0.075 : style === 'lofi' ? 0.14 : 0.16;
  noiseAmp.gain.setValueAtTime(0.0001, time);
  noiseAmp.gain.linearRampToValueAtTime((style === 'snap' ? 0.22 : 0.26) * level, time + 0.004);
  noiseAmp.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  src.connect(filter);
  filter.connect(noiseAmp);
  noiseAmp.connect(bus.drumsIn);
  if (style === 'gated' || style === 'crisp') {
    noiseAmp.connect(bus.reverbSend);
  }
  src.start(time);
  src.stop(time + decay + 0.05);

  // Tonal drum body (except snap)
  if (style !== 'snap') {
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(style === 'lofi' ? 175 : 210, time);
    body.frequency.exponentialRampToValueAtTime(110, time + 0.065);

    const bodyAmp = ctx.createGain();
    bodyAmp.gain.setValueAtTime(0.22 * level, time);
    bodyAmp.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

    body.connect(bodyAmp);
    bodyAmp.connect(bus.drumsIn);
    body.start(time);
    body.stop(time + 0.11);
  }
}

export function playHat(
  ctx: AudioContext,
  bus: AudioEffectsBus,
  buffers: NoiseBuffers,
  time: number,
  level: number,
  open = false
): void {
  if (level <= 0.01) return;
  const src = ctx.createBufferSource();
  src.buffer = buffers.white;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = open ? 6200 : 7600;

  const amp = ctx.createGain();
  const decay = open ? 0.19 : 0.045;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(0.11 * level, time + 0.003);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  const pan = ctx.createStereoPanner();
  pan.pan.value = (Math.random() - 0.5) * 0.35;

  src.connect(hp);
  hp.connect(amp);
  amp.connect(pan);
  pan.connect(bus.drumsIn);

  src.start(time);
  src.stop(time + decay + 0.03);
}
