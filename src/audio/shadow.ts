/**
 * Far Station's shadow (v5 WO-1.4, the owner's note of 19 Dec 2026): while something vast passes between
 * the station and the sun, the music goes dark and muffled under a low, haunting swell, then comes back.
 *
 * Two parts, both outside the composition, so a cable code still plays exactly the same notes:
 *  - the shade: the whole mix crossfades into a low-passed copy of itself and dips, then crossfades back.
 *    At rest the low-passed path is silent and the dry path passes at a gain of exactly 1, so nothing changes.
 *  - the swell: a detuned drone on the music's key note, a slow cluster a semitone and a tritone above it,
 *    a deep sub, and twice a falling call through a long, dark echo. It goes through the master gain, so the
 *    listener's volume, mute and pause apply to it.
 *
 * Never sudden: every part comes in over seconds (at least 1.5 s, as the audio rules ask). No random draws:
 * the pitches come from the key that is playing.
 */

export interface ShadePath {
  dry: GainNode;
  wet: GainNode;
  lp: BiquadFilterNode;
}

/** Put the shade between the analyser and the speakers. The analyser keeps seeing the plain mix. */
export function createShade(ctx: AudioContext, from: AudioNode): ShadePath {
  const dry = ctx.createGain();
  dry.gain.value = 1;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 650;
  lp.Q.value = 0.9;
  const wet = ctx.createGain();
  wet.gain.value = 0;
  from.disconnect();
  from.connect(dry).connect(ctx.destination);
  from.connect(lp).connect(wet).connect(ctx.destination);
  return { dry, wet, lp };
}

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
/**
 * The swell's level. At a master gain of 1 its body measures about -24.5 dBFS after the shade: a little under
 * the darkened mix, and about 7.5 dB under the music as it normally plays (Space Ambient, about -17 dBFS).
 */
const LEVEL = 0.63;

export class ShadowSwell {
  private stopAt = 0;
  private nodes: AudioScheduledSourceNode[] = [];
  private gains: GainNode[] = [];
  /** Every node of the running shadow (sources, gains, filters, the echo loop): unplugged once it has faded. */
  private all: AudioNode[] = [];
  private cleanup: number | null = null;

  constructor(private readonly ctx: AudioContext, private readonly shade: ShadePath, private readonly out: AudioNode) {}

  get running(): boolean { return this.ctx.currentTime < this.stopAt; }

  /** The shadow, for `sec` seconds, on the key whose tonic is pitch class `keyPc`. */
  start(sec: number, keyPc: number): void {
    this.cut(0.5);
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.05;
    const t1 = t0 + Math.max(12, sec);
    const rel = t1 - 7;
    this.stopAt = t1 + 2;
    const all = this.all;
    const keep = <T extends AudioNode>(n: T): T => { all.push(n); return n; };
    // the echo rings for a second or two after the last tone: unplug it all once that has faded
    this.cleanup = window.setTimeout(() => this.unplug(all), Math.max(0, (t1 + 2.5 - ctx.currentTime) * 1000));
    const root = 36 + (((keyPc % 12) + 12) % 12); // C2..B2

    // the shade: in over about four seconds, back over about seven
    const { dry, wet, lp } = this.shade;
    dry.gain.cancelScheduledValues(t0); dry.gain.setValueAtTime(dry.gain.value, t0);
    wet.gain.cancelScheduledValues(t0); wet.gain.setValueAtTime(wet.gain.value, t0);
    lp.frequency.cancelScheduledValues(t0); lp.frequency.setValueAtTime(1600, t0);
    dry.gain.setTargetAtTime(0.32, t0, 1.3);
    wet.gain.setTargetAtTime(0.55, t0, 1.3);
    lp.frequency.setTargetAtTime(520, t0, 3);
    dry.gain.setTargetAtTime(1, rel, 2);
    wet.gain.setTargetAtTime(0, rel, 2);
    lp.frequency.setTargetAtTime(1600, rel, 2);
    dry.gain.setValueAtTime(1, t1 + 1.5);
    wet.gain.setValueAtTime(0, t1 + 1.5);

    const env = (peak: number, inAt: number, inTau: number, outAt: number, outTau = 2): GainNode => {
      const g = keep(ctx.createGain());
      g.gain.setValueAtTime(0, t0);
      g.gain.setTargetAtTime(peak * LEVEL, inAt, inTau);
      g.gain.setTargetAtTime(0, outAt, outTau);
      this.gains.push(g);
      return g;
    };
    const osc = (type: OscillatorType, f: number, detune: number, into: AudioNode): OscillatorNode => {
      const o = keep(ctx.createOscillator());
      o.type = type;
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(into);
      o.start(t0);
      o.stop(t1 + 2);
      this.nodes.push(o);
      return o;
    };

    // the drone: two saws a little apart, under a filter that opens slowly toward the middle and closes again
    const droneLp = keep(ctx.createBiquadFilter());
    droneLp.type = 'lowpass';
    droneLp.Q.value = 3.5;
    droneLp.frequency.setValueAtTime(180, t0);
    droneLp.frequency.setTargetAtTime(560, t0 + 4, (t1 - t0) * 0.18);
    droneLp.frequency.setTargetAtTime(160, Math.max(t0, rel - 6), 4);
    const drone = env(0.09, t0, 2.2, rel, 2.4);
    droneLp.connect(drone).connect(this.out);
    osc('sawtooth', hz(root), -9, droneLp);
    osc('sawtooth', hz(root), 8, droneLp);
    const sub = env(0.1, t0 + 1.5, 3, rel, 2.4); // the sub, felt more than heard
    sub.connect(this.out);
    osc('sine', hz(root - 12), 0, sub);

    // the cluster: a semitone and a tritone above the key, slow to arrive, with a slow waver
    const cl = env(0.035, t0 + 6, 3.5, rel - 2, 3);
    cl.connect(this.out);
    const wav = keep(ctx.createOscillator());
    wav.frequency.value = 0.13;
    const wavAmt = keep(ctx.createGain());
    wavAmt.gain.value = 9;
    wav.connect(wavAmt);
    wav.start(t0); wav.stop(t1 + 2);
    this.nodes.push(wav);
    for (const [semi, det] of [[13, -4], [18, 5], [25, 0]]) {
      const o = osc('triangle', hz(root + semi), det, cl);
      wavAmt.connect(o.detune);
    }

    // the call: twice, a long tone falling a semitone, into a dark echo that rings on
    const echo = keep(ctx.createDelay(2));
    echo.delayTime.value = 0.83;
    const fb = keep(ctx.createGain());
    fb.gain.value = 0.58;
    const echoLp = keep(ctx.createBiquadFilter());
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 900;
    echo.connect(echoLp).connect(fb).connect(echo);
    const echoOut = env(0.8, t0, 0.5, t1 - 2, 1.6);
    echoLp.connect(echoOut).connect(this.out);
    for (const at of [0.25, 0.58]) {
      const s = t0 + (t1 - t0) * at;
      const o = keep(ctx.createOscillator());
      o.type = 'sine';
      o.frequency.setValueAtTime(hz(root + 31), s);
      o.frequency.setTargetAtTime(hz(root + 30), s + 1.2, 2.2);
      const g = keep(ctx.createGain());
      g.gain.setValueAtTime(0, s);
      g.gain.setTargetAtTime(0.045 * LEVEL, s, 0.9);
      g.gain.setTargetAtTime(0, s + 4.5, 1.1);
      o.connect(g);
      g.connect(this.out);
      g.connect(echo);
      o.start(s);
      o.stop(s + 10);
      this.nodes.push(o);
      this.gains.push(g);
    }
  }

  /** End it now, over `fade` seconds (leaving the scene, or a new shadow starting). */
  cut(fade = 1.5): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const g of this.gains) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, fade / 3); }
    for (const n of this.nodes) { try { n.stop(t + fade + 0.2); } catch { /* already stopped */ } }
    this.nodes = [];
    this.gains = [];
    // unplug the run once its fade is over (the echo loop included, which would otherwise ring on, wired up, forever)
    const all = this.all;
    this.all = [];
    if (this.cleanup !== null) window.clearTimeout(this.cleanup);
    this.cleanup = null;
    if (all.length) window.setTimeout(() => this.unplug(all), (fade + 0.4) * 1000);
    const { dry, wet, lp } = this.shade;
    for (const [p, v] of [[dry.gain, 1], [wet.gain, 0], [lp.frequency, 1600]] as const) {
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
      p.setTargetAtTime(v, t, fade / 3);
    }
    dry.gain.setValueAtTime(1, t + fade * 2);
    wet.gain.setValueAtTime(0, t + fade * 2);
    this.stopAt = 0;
  }

  /** How many nodes the running shadow holds (tests). */
  get liveNodes(): number { return this.all.length; }

  private unplug(nodes: AudioNode[]): void {
    for (const n of nodes) { try { n.disconnect(); } catch { /* already unplugged */ } }
    nodes.length = 0;
  }
}
