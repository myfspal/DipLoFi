import { currentVoiceGain, type NoiseBuffers } from '../instruments';
import { midiToFreq } from '../theory';

/**
 * Tropical House voices. The station's leads are blown instruments: a breathy
 * pan flute (stopped pipes — strong fundamental, odd partials, a "chiff" of air
 * on every attack and a lot of breath around the tone) and a soft, reedy
 * sax-like lead (saw through a reed formant, a scoop into each note and a
 * delayed vibrato). Both are fully procedural.
 */

type Ctx = BaseAudioContext;

/** One note's nodes: everything goes through `sink`, which is unplugged when the last source ends. */
function voice(ctx: Ctx, out: AudioNode, pan: number): { sink: AudioNode; add: <T extends AudioScheduledSourceNode>(n: T) => T } {
  const g = ctx.createGain();
  g.gain.value = currentVoiceGain();
  g.connect(out);
  const nodes: AudioNode[] = [g];
  let sink: AudioNode = g;
  if (Math.abs(pan) >= 0.02) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    p.connect(g);
    nodes.push(p);
    sink = p;
  }
  let pending = 0;
  const add = <T extends AudioScheduledSourceNode>(n: T): T => {
    pending++;
    n.onended = () => {
      if (--pending > 0) return;
      for (const x of nodes) x.disconnect();
    };
    return n;
  };
  return { sink, add };
}

function filter(ctx: Ctx, type: BiquadFilterType, freq: number, q = 0.7, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  try {
    f.frequency.automationRate = 'k-rate';
  } catch {
    /* a-rate fallback */
  }
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.gain.value = gain;
  return f;
}

function noise(ctx: Ctx, add: <T extends AudioScheduledSourceNode>(n: T) => T, buf: AudioBuffer, time: number, sec: number): AudioBufferSourceNode {
  const src = add(ctx.createBufferSource());
  src.buffer = buf;
  src.start(time, Math.random() * Math.max(0, buf.duration - sec - 0.05));
  src.stop(time + sec + 0.05);
  return src;
}

/** Breathy pan flute: chiff + odd-partial tone + breath that follows the note, slow delayed vibrato, a small fall at the end. */
export function playPanFlute(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, time: number, duration: number, velocity: number, pan = 0
): void {
  const { sink, add } = voice(ctx, out, pan);
  const f = midiToFreq(midi);
  const dur = Math.max(0.08, duration);
  const end = time + dur;
  const stop = end + 0.35;

  const amp = ctx.createGain();
  const peak = 0.3 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.035);
  amp.gain.setTargetAtTime(peak * 0.78, time + 0.05, 0.18);
  amp.gain.setTargetAtTime(0.0001, end, 0.07);
  amp.connect(sink);

  // Pitch: blown slightly flat into the note, settles, sags a touch as the breath runs out.
  const tone = add(ctx.createOscillator());
  tone.frequency.setValueAtTime(f * 0.985, time);
  tone.frequency.exponentialRampToValueAtTime(f, time + 0.06);
  if (dur > 0.3) {
    tone.frequency.setValueAtTime(f, end - 0.04);
    tone.frequency.exponentialRampToValueAtTime(f * 0.99, end + 0.12);
  }
  const third = add(ctx.createOscillator());
  third.frequency.value = f * 3;
  const thirdG = ctx.createGain();
  thirdG.gain.value = 0.09;
  third.connect(thirdG);
  thirdG.connect(amp);
  tone.connect(amp);

  if (dur > 0.28) {
    const vib = add(ctx.createOscillator());
    vib.frequency.value = 5.1;
    const vd = ctx.createGain();
    vd.gain.setValueAtTime(0, time);
    vd.gain.setValueAtTime(0, time + 0.18);
    vd.gain.linearRampToValueAtTime(f * 0.0055, time + Math.min(0.6, dur));
    vib.connect(vd);
    vd.connect(tone.frequency);
    vib.start(time);
    vib.stop(stop);
  }

  // Breath around the pitch (the pipe's own resonance) and a little broadband hiss.
  const air = noise(ctx, add, buffers.white, time, dur + 0.3);
  const res = filter(ctx, 'bandpass', Math.min(7000, f * 1.02), 9);
  const resG = ctx.createGain();
  resG.gain.value = 0.55;
  const hiss = filter(ctx, 'bandpass', Math.min(9000, f * 3.2), 0.9);
  const hissG = ctx.createGain();
  hissG.gain.value = 0.05;
  air.connect(res);
  res.connect(resG);
  resG.connect(amp);
  air.connect(hiss);
  hiss.connect(hissG);
  hissG.connect(amp);

  // Chiff: a short burst of air as the lip seals over the pipe.
  const chiff = ctx.createGain();
  chiff.gain.setValueAtTime(0.0001, time);
  chiff.gain.linearRampToValueAtTime(0.42 * velocity, time + 0.006);
  chiff.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
  const chiffBP = filter(ctx, 'bandpass', Math.min(8000, f * 2.4), 1.6);
  air.connect(chiffBP);
  chiffBP.connect(chiff);
  chiff.connect(sink);

  tone.start(time);
  third.start(time);
  tone.stop(stop);
  third.stop(stop);
}

/** Soft reed lead in the alto range: scooped attack, reedy formant, delayed vibrato, a hint of breath. */
export function playIslandSax(
  ctx: Ctx, out: AudioNode, buffers: NoiseBuffers, midi: number, time: number, duration: number, velocity: number, pan = 0
): void {
  const { sink, add } = voice(ctx, out, pan);
  // The lead range sits around C5–E6; a sax sings it an octave lower, in its warm register.
  const m = midi - 12;
  const f = midiToFreq(m);
  const dur = Math.max(0.1, duration);
  const end = time + dur;
  const stop = end + 0.3;

  const osc = add(ctx.createOscillator());
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f * 0.966, time);
  osc.frequency.exponentialRampToValueAtTime(f, time + 0.09);
  const sq = add(ctx.createOscillator());
  sq.type = 'square';
  sq.frequency.setValueAtTime(f * 0.966, time);
  sq.frequency.exponentialRampToValueAtTime(f, time + 0.09);
  sq.detune.value = 4;
  const sqG = ctx.createGain();
  sqG.gain.value = 0.35;

  if (dur > 0.3) {
    const vib = add(ctx.createOscillator());
    vib.frequency.value = 5.4;
    const vd = ctx.createGain();
    vd.gain.setValueAtTime(0, time);
    vd.gain.setValueAtTime(0, time + 0.22);
    vd.gain.linearRampToValueAtTime(f * 0.007, time + Math.min(0.7, dur));
    vib.connect(vd);
    vd.connect(osc.frequency);
    vd.connect(sq.frequency);
    vib.start(time);
    vib.stop(stop);
  }

  // Brightness follows the breath: a quick bloom on the attack, then a mellow body.
  const lp = filter(ctx, 'lowpass', f * 2, 0.9);
  const open = Math.min(9000, f * (4 + velocity * 4));
  lp.frequency.setValueAtTime(f * 2, time);
  lp.frequency.exponentialRampToValueAtTime(open, time + 0.05);
  lp.frequency.exponentialRampToValueAtTime(Math.min(6000, f * 4.5), time + 0.3);
  const hp = filter(ctx, 'highpass', 170, 0.6);
  const reed = filter(ctx, 'peaking', 1150, 1.6, 7);
  const bite = filter(ctx, 'peaking', 2700, 2.2, 4);
  osc.connect(lp);
  sq.connect(sqG);
  sqG.connect(lp);
  lp.connect(hp);
  hp.connect(reed);
  reed.connect(bite);

  const amp = ctx.createGain();
  const peak = 0.17 * velocity;
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(peak, time + 0.03);
  amp.gain.setTargetAtTime(peak * 0.8, time + 0.05, 0.15);
  amp.gain.setTargetAtTime(0.0001, end, 0.06);
  bite.connect(amp);

  const air = noise(ctx, add, buffers.white, time, dur + 0.2);
  const airBP = filter(ctx, 'bandpass', 2400, 1.2);
  const airG = ctx.createGain();
  airG.gain.value = 0.06;
  air.connect(airBP);
  airBP.connect(airG);
  airG.connect(amp);
  amp.connect(sink);

  osc.start(time);
  sq.start(time);
  osc.stop(stop);
  sq.stop(stop);
}
