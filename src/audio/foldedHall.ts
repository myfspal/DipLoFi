/**
 * A long hall for a fraction of the work. A convolver's cost grows faster than its length, so only the first stretch of
 * the impulse is convolved; what comes after it is that same stretch again, later, quieter and darker, which is all the
 * tail of a diffuse hall is.
 */
type Ctx = BaseAudioContext;

export interface FoldedHall { input: AudioNode; output: GainNode; nodes: AudioNode[] }

/** What a convolver with `normalize` on would scale this impulse by (Web Audio specification, ConvolverNode). */
export function hallScale(ir: AudioBuffer): number {
  let sum = 0;
  for (let ch = 0; ch < ir.numberOfChannels; ch++) for (const x of ir.getChannelData(ch)) sum += x * x;
  const power = Math.max(0.000125, Math.sqrt(sum / (ir.numberOfChannels * ir.length)));
  return (0.00125 / power) * (44100 / ir.sampleRate);
}

/** `folds`: each repeat's darkening (a low-pass, Hz) and level. `scale`: gain applied to the impulse. */
export function foldedHall(ctx: Ctx, ir: AudioBuffer, foldSec: number, folds: ReadonlyArray<readonly [hz: number, gain: number]>, scale: number): FoldedHall {
  const sr = ir.sampleRate;
  const step = Math.floor(foldSec * sr);
  const fade = Math.floor(0.12 * sr);
  const head = ctx.createBuffer(ir.numberOfChannels, step + fade, sr);
  for (let ch = 0; ch < ir.numberOfChannels; ch++) {
    const from = ir.getChannelData(ch), to = head.getChannelData(ch);
    for (let i = 0; i < to.length; i++) to[i] = from[i] * scale * (i < step ? 1 : Math.cos(((i - step) / fade) * (Math.PI / 2)));
  }
  const conv = ctx.createConvolver();
  conv.normalize = false;
  conv.buffer = head;
  const output = ctx.createGain();
  conv.connect(output);
  const nodes: AudioNode[] = [conv, output];
  folds.forEach(([hz, gain], k) => {
    const delay = ctx.createDelay((k + 1) * foldSec + 0.1);
    delay.delayTime.value = (k + 1) * foldSec;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = hz;
    lp.Q.value = -3; // gentle: about 6 dB down at the corner
    const g = ctx.createGain();
    g.gain.value = gain;
    conv.connect(delay).connect(lp).connect(g).connect(output);
    nodes.push(delay, lp, g);
  });
  return { input: conv, output, nodes };
}
