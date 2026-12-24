/**
 * The Border's dust storm (v6.0, BP_SANDSTORM): while the storm sits on the pass, a warm band of wind
 * rises around the booth and the mix is tucked under a mild high cut, as if heard from inside with the door
 * shut. Built like Far Station's shadow (shadow.ts) and sharing its shade:
 *
 *  - outside the composition: no note of a cable code changes, nothing is drawn at random;
 *  - never sudden: the wind comes in over the storm's roll-in (about 15 s) and leaves over its clearing;
 *  - the tuck is gentle (the dry path dips to about -4 dB and a 1.35 kHz low-passed copy fills in under it),
 *    so the music stays plainly the music;
 *  - it goes through the master gain, so volume, mute and pause apply; and every node is unplugged once it
 *    has faded, or at once (over a second and a half) when the listener leaves the scene.
 */

import type { ShadePath } from './shadow';

/** The wind's level at the storm's peak, before the master gain. About 14 dB under the music: felt, not loud. */
const LEVEL = 0.075;
/** The storm's beats (seconds from its start; visuals/borderPost.ts plays it for 85 s). */
const PEAK_IN = 20;
const PEAK_OUT = 65;

export class Shelter {
  private all: AudioNode[] = [];
  private srcs: AudioScheduledSourceNode[] = [];
  private gains: GainNode[] = [];
  /** Calls off the unplugging due at the running storm's own end (a cut storm is unplugged after its fade instead). */
  private cancelCleanup: (() => void) | null = null;
  private stopAt = 0;

  constructor(private readonly ctx: AudioContext, private readonly shade: ShadePath, private readonly out: AudioNode, private readonly pink: AudioBuffer) {}

  get running(): boolean { return this.ctx.currentTime < this.stopAt; }
  /** How many nodes the running storm holds (tests: 0 once it has been torn down). */
  get liveNodes(): number { return this.all.length; }

  /** The storm, `sec` seconds long (85 at The Border). */
  start(sec: number): void {
    this.cut(0.5);
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.05;
    const len = Math.max(30, sec);
    const k = len / 85; // the beats scale with the storm
    const peakIn = t0 + PEAK_IN * k;
    const peakOut = t0 + PEAK_OUT * k;
    const t1 = t0 + len;
    this.stopAt = t1 + 1;
    const all = this.all;
    const keep = <T extends AudioNode>(n: T): T => { all.push(n); return n; };
    this.cancelCleanup = this.scheduleUnplug(all, t1 + 1.5);

    // the wind: pink noise through a warm band (280-650 Hz) that wanders slowly, in gusts
    const src = keep(ctx.createBufferSource());
    src.buffer = this.pink;
    src.loop = true;
    const bp = keep(ctx.createBiquadFilter());
    bp.type = 'bandpass';
    bp.frequency.value = 430;
    bp.Q.value = 0.8;
    const sweep = keep(ctx.createOscillator());
    sweep.frequency.value = 0.045;
    const sweepAmt = keep(ctx.createGain());
    sweepAmt.gain.value = 160; // 430 +- 160: 270..590 Hz, with the band's skirt reaching 650
    sweep.connect(sweepAmt).connect(bp.frequency);
    const lp = keep(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const env = keep(ctx.createGain());
    env.gain.value = 0;
    env.gain.setValueAtTime(0, t0);
    env.gain.setTargetAtTime(LEVEL * 0.55, t0 + 3 * k, 5 * k);
    env.gain.setTargetAtTime(LEVEL, peakIn - 4 * k, 3 * k);
    env.gain.setTargetAtTime(0, peakOut, 5 * k);
    this.gains.push(env);
    // gusts: a slow wobble on the level, 0.7..1.0
    const gust = keep(ctx.createGain());
    gust.gain.value = 0.85;
    const gLfo = keep(ctx.createOscillator());
    gLfo.frequency.value = 0.11;
    const gAmt = keep(ctx.createGain());
    gAmt.gain.value = 0.15;
    gLfo.connect(gAmt).connect(gust.gain);
    // a little width: the band a touch to each side, out of step
    const pan = keep(ctx.createStereoPanner());
    const pLfo = keep(ctx.createOscillator());
    pLfo.frequency.value = 0.07;
    const pAmt = keep(ctx.createGain());
    pAmt.gain.value = 0.35;
    pLfo.connect(pAmt).connect(pan.pan);
    src.connect(bp).connect(lp).connect(env).connect(gust).connect(pan).connect(this.out);
    for (const s of [src, sweep, gLfo, pLfo]) {
      s.start(t0, s === src ? 0.37 : undefined);
      s.stop(t1 + 1);
      this.srcs.push(s);
    }

    // the tuck: in with the peak, out with the clearing
    const { dry, wet, lp: shLp } = this.shade;
    dry.gain.cancelScheduledValues(t0); dry.gain.setValueAtTime(dry.gain.value, t0);
    wet.gain.cancelScheduledValues(t0); wet.gain.setValueAtTime(wet.gain.value, t0);
    shLp.frequency.cancelScheduledValues(t0); shLp.frequency.setValueAtTime(1350, t0);
    shLp.Q.cancelScheduledValues(t0); shLp.Q.setValueAtTime(0.7, t0);
    dry.gain.setTargetAtTime(0.62, peakIn - 6 * k, 3 * k);
    wet.gain.setTargetAtTime(0.42, peakIn - 6 * k, 3 * k);
    dry.gain.setTargetAtTime(1, peakOut, 4 * k);
    wet.gain.setTargetAtTime(0, peakOut, 4 * k);
    dry.gain.setValueAtTime(1, t1);
    wet.gain.setValueAtTime(0, t1);
    shLp.frequency.setValueAtTime(1600, t1);
    shLp.Q.setValueAtTime(0.9, t1);
  }

  /** End it now, over `fade` seconds: the storm cleared early, or the listener left The Border. */
  cut(fade = 1.5): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const wasRunning = this.all.length > 0 || this.running;
    for (const g of this.gains) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.setTargetAtTime(0, t, fade / 3); }
    for (const s of this.srcs) { try { s.stop(t + fade + 0.2); } catch { /* already stopped */ } }
    this.srcs = [];
    this.gains = [];
    const all = this.all;
    this.all = [];
    this.cancelCleanup?.();
    this.cancelCleanup = null;
    // Not kept: a second cut during this fade (paused, then left the scene) must not call this one off.
    if (all.length) this.scheduleUnplug(all, t + fade + 0.4);
    this.stopAt = 0;
    if (!wasRunning) return;
    const { dry, wet, lp } = this.shade;
    for (const [p, v] of [[dry.gain, 1], [wet.gain, 0], [lp.frequency, 1600]] as const) {
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
      p.setTargetAtTime(v, t, fade / 3);
    }
    lp.Q.cancelScheduledValues(t);
    lp.Q.setValueAtTime(0.9, t + fade * 2);
    dry.gain.setValueAtTime(1, t + fade * 2);
    wet.gain.setValueAtTime(0, t + fade * 2);
  }

  /**
   * Unplugs `nodes` at `at` on the audio clock, which stands still while the player is paused, so a paused
   * storm keeps its nodes until it has ended. Returns a function that calls it off.
   */
  private scheduleUnplug(nodes: AudioNode[], at: number): () => void {
    const ctx = this.ctx;
    const timer = ctx.createConstantSource();
    timer.offset.value = 0;
    const sink = ctx.createGain();
    sink.gain.value = 0;
    timer.connect(sink).connect(ctx.destination);
    const drop = (): void => { timer.onended = null; timer.disconnect(); sink.disconnect(); };
    const cancel = (): void => {
      drop();
      try { timer.stop(); } catch { /* already stopped */ }
    };
    timer.onended = () => {
      if (this.cancelCleanup === cancel) this.cancelCleanup = null;
      drop();
      this.unplug(nodes);
    };
    timer.start(ctx.currentTime);
    timer.stop(Math.max(ctx.currentTime + 0.05, at));
    return cancel;
  }

  private unplug(nodes: AudioNode[]): void {
    for (const n of nodes) { try { n.disconnect(); } catch { /* already unplugged */ } }
    nodes.length = 0;
  }
}
