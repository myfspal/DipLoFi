/**
 * Distant thunder (v6.0): while it rains, a low roll every three to six minutes, a few seconds after a soft
 * glow in the clouds (glsl/storm.ts draws it). Always far away: no crack, nothing sudden.
 *
 *  - "raining" means the rain can be both seen and heard: Rain weather with the Rain atmosphere up. The engine
 *    decides that (`thunderWeather`); in orbit, and at The Border where rain falls as snow, there is none;
 *  - it plays beside the rain, not under it: it follows the Rain slider, but more gently than the rain does, so
 *    a station with light rain still has thunder one can hear. Mute, pause and a change of atmosphere apply;
 *  - it has to be heard through the music. What counts there is 120-500 Hz, which small speakers can play too:
 *    in that range the roll's loudest seconds sit 2 to 5 dB under the music (docs/v6/test-scripts/v6-thunder.cjs);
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
/** The roll's level with the Rain slider at Lo-Fi's 42 %. */
const LEVEL = 0.46;

/** The roll's level for a Rain slider position (0..1). */
export function thunderLevel(rain: number): number {
  return LEVEL * Math.min(1.05, Math.sqrt(Math.max(0, rain) / 0.42));
}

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
  const n = Math.ceil(sec * 20);
  const lobes = [0, 1, 2, 3].map((i) => ({ at: 0.16 + i * 0.17 + Math.random() * 0.06, w: 0.07 + Math.random() * 0.05, g: (1 - i * 0.2) * (0.7 + Math.random() * 0.3) }));
  // the rumble's own unevenness: slow flutter at three unrelated rates, so it reads as thunder and not as wind
  const flutter = [1.3, 2.9, 4.7].map((hz) => ({ hz, ph: Math.random() * 6.28 }));
  const c = new Float32Array(new ArrayBuffer(n * 4));
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    let v = 0.35 * (1 - x);
    for (const l of lobes) v += l.g * Math.exp(-(((x - l.at) / l.w) ** 2));
    let f = 1;
    for (const w of flutter) f += 0.14 * Math.sin(6.28 * w.hz * x * sec + w.ph);
    c[i] = v * f * smooth((x * sec) / 2.2) * smooth((1 - x) / 0.4);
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

  private level = LEVEL;

  constructor(private readonly ctx: BaseAudioContext, private readonly to: AudioNode, private readonly brown: AudioBuffer) {}

  /** Follow the Rain slider (0..1), also in the middle of a roll. */
  setLevel(rain: number): void {
    const next = thunderLevel(rain);
    if (next === this.level) return;
    this.level = next;
    this.roll?.out.gain.setTargetAtTime(next, this.ctx.currentTime, 0.18);
  }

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
    // little under 60 Hz (it would only move the speaker cone), more body where the ear and small speakers are,
    // and the top closes as the roll moves off
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 60;
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 280;
    body.Q.value = 0.6;
    body.gain.value = 9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(700, t0);
    lp.frequency.linearRampToValueAtTime(220, t0 + sec);
    const env = ctx.createGain();
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(rollCurve(sec), t0, sec);
    const pan = ctx.createStereoPanner();
    const side = (this.x - 0.5) * 1.2;
    pan.pan.setValueAtTime(side, t0);
    pan.pan.linearRampToValueAtTime(-side * 0.5, t0 + sec);
    const out = ctx.createGain();
    out.gain.value = this.level;
    src.connect(hp).connect(body).connect(lp).connect(env).connect(pan).connect(out).connect(this.to);
    const nodes: AudioNode[] = [src, hp, body, lp, env, pan, out];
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
    if (t < r.t0) {
      r.out.gain.cancelScheduledValues(t);
      r.out.gain.setValueAtTime(0, t);
      try { r.src.stop(t + 0.01); } catch { /* already stopped */ }
      for (const n of r.nodes) {
        try { n.disconnect(); } catch { /* already disconnected */ }
      }
      return;
    }
    const g = r.out.gain as AudioParam & { cancelAndHoldAtTime?: (when: number) => void };
    if (g.cancelAndHoldAtTime) {
      g.cancelAndHoldAtTime(t);
    } else {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
    }
    g.setTargetAtTime(0, t, fade / 4);
    try { r.src.stop(t + fade); } catch { /* already stopped */ }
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
