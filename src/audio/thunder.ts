/**
 * Distant thunder (v6.0): while it rains, a low roll every three to six minutes, a few seconds after a soft
 * glow in the clouds (glsl/storm.ts draws it). Always far away: no crack, nothing sudden.
 *
 *  - "raining" means the rain can be both seen and heard: Rain weather with the Rain atmosphere up. The engine
 *    decides that (`thunderWeather`); in orbit, and at The Border where rain falls as snow, there is none;
 *  - it plays into the rain's own bed, so the Rain slider, a change of atmosphere, mute and pause all apply;
 *  - outside the composition: a cable code's notes never change;
 *  - it runs on the audio clock from the scheduler's tick, so it carries on in a hidden tab and in Audio only,
 *    and time spent paused does not count.
 */

import type { DipLoFiConfig, WorldId } from '../state';

/** Seconds from the start of the rain to the first roll, and from one roll to the next. */
const FIRST: readonly [number, number] = [45, 90];
const GAP: readonly [number, number] = [180, 360];
/** Seconds from the start of the glow to the start of the roll: a storm this quiet is some way off. */
const DELAY: readonly [number, number] = [3.5, 6];
/** How long the glow lasts (s). */
export const GLOW_SEC = 4.2;
/** The roll's level inside the rain bed: plainly over the rain, on small speakers too, and some 10 dB under the music. */
const LEVEL = 2;

/** Scenes without rain to thunder in: space, and The Border's snow. */
const DRY_WORLDS: readonly WorldId[] = ['deepField', 'farStation', 'borderPost'];

/** Whether this mix has rain that is both seen and heard. */
export function thunderWeather(c: DipLoFiConfig): boolean {
  return c.weather === 'rain' && c.ambienceMode === 'rain' && c.rain > 0.02 && !DRY_WORLDS.includes(c.world);
}

const between = ([a, b]: readonly [number, number]): number => a + Math.random() * (b - a);
const smooth = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

/** The glow `t` seconds in, 0..1: two slow swells, the second the brighter. Never a flash. */
export function glowAt(t: number): number {
  if (t <= 0 || t >= GLOW_SEC) return 0;
  const swell = (at: number, w: number): number => Math.exp(-(((t - at) / w) ** 2));
  return (0.55 * swell(1.1, 0.6) + swell(2.4, 0.85)) * smooth(t / 0.8) * smooth((GLOW_SEC - t) / 1.4);
}

/** The roll's loudness over its length, 0..1: a slow rise, a few overlapping rumbles, a long tail. */
function rollCurve(sec: number): Float32Array<ArrayBuffer> {
  const n = Math.ceil(sec * 12);
  const lobes = [0, 1, 2, 3].map((i) => ({ at: 0.16 + i * 0.17 + Math.random() * 0.06, w: 0.07 + Math.random() * 0.05, g: (1 - i * 0.2) * (0.7 + Math.random() * 0.3) }));
  const c = new Float32Array(new ArrayBuffer(n * 4));
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    let v = 0.35 * (1 - x);
    for (const l of lobes) v += l.g * Math.exp(-(((x - l.at) / l.w) ** 2));
    c[i] = v * smooth((x * sec) / 2.2) * smooth((1 - x) / 0.4);
    peak = Math.max(peak, c[i]);
  }
  for (let i = 0; i < n; i++) c[i] /= peak;
  return c;
}

export class Thunder {
  /** When the next glow begins (audio clock), or -1 while it is not raining. */
  private nextAt = -1;
  private glowT0 = -1e9;
  /** Where along the skyline the glow is, 0..1 from the left; the roll leans the same way. */
  private x = 0.5;
  private roll: { src: AudioBufferSourceNode; out: GainNode; nodes: AudioNode[]; t0: number } | null = null;

  constructor(private readonly ctx: BaseAudioContext, private readonly rainBed: AudioNode, private readonly brown: AudioBuffer) {}

  /** Called on every tick of the scheduler while playing. */
  tick(raining: boolean): void {
    const now = this.ctx.currentTime;
    if (!raining) {
      if (this.nextAt >= 0) { this.nextAt = -1; this.cut(); }
      return;
    }
    if (this.nextAt < 0) this.nextAt = now + between(FIRST);
    if (now < this.nextAt) return;
    this.strike();
    this.nextAt = now + between(GAP);
  }

  /** A glow now, and its roll a few seconds later. */
  strike(): void {
    this.cut();
    const ctx = this.ctx;
    this.glowT0 = ctx.currentTime;
    this.x = 0.2 + Math.random() * 0.6;
    const t0 = this.glowT0 + between(DELAY);
    const sec = 10 + Math.random() * 4;

    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.2;
    // little under 50 Hz (it would only move the speaker cone), and the top closes as the roll moves off
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 50;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(380, t0);
    lp.frequency.linearRampToValueAtTime(140, t0 + sec);
    const env = ctx.createGain();
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(rollCurve(sec), t0, sec);
    const pan = ctx.createStereoPanner();
    const side = (this.x - 0.5) * 1.2;
    pan.pan.setValueAtTime(side, t0);
    pan.pan.linearRampToValueAtTime(-side * 0.5, t0 + sec);
    const out = ctx.createGain();
    out.gain.value = LEVEL;
    src.connect(hp).connect(lp).connect(env).connect(pan).connect(out).connect(this.rainBed);
    const nodes: AudioNode[] = [src, hp, lp, env, pan, out];
    const roll = { src, out, nodes, t0 };
    this.roll = roll;
    src.onended = () => {
      for (const n of nodes) n.disconnect();
      if (this.roll === roll) this.roll = null;
    };
    src.start(t0, Math.random() * (this.brown.duration - 0.1));
    src.stop(t0 + sec + 0.1);
  }

  /** Ends a glow or a roll that is under way: the rain stopped, or the player paused. */
  cut(fade = 1.5): void {
    this.glowT0 = -1e9;
    const r = this.roll;
    if (!r) return;
    this.roll = null;
    const t = this.ctx.currentTime;
    r.out.gain.cancelScheduledValues(t);
    if (t < r.t0) {
      r.out.gain.setValueAtTime(0, t);
    } else {
      r.out.gain.setValueAtTime(r.out.gain.value, t);
      r.out.gain.setTargetAtTime(0, t, fade / 4);
    }
    const stopAt = Math.max(r.t0 + 0.01, t + fade);
    try { r.src.stop(stopAt); } catch { /* already stopped */ }
  }

  /** For the visuals: how bright the clouds are right now (0..1), and where along the skyline. */
  get glow(): { level: number; x: number } {
    return { level: glowAt(this.ctx.currentTime - this.glowT0), x: this.x };
  }

  /** Tests: how many nodes the current roll holds, and when the next glow is due (-1: it is not raining). */
  get state(): { nodes: number; nextAt: number } {
    return { nodes: this.roll?.nodes.length ?? 0, nextAt: this.nextAt };
  }
}
