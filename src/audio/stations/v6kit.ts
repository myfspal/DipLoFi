/**
 * Small helpers shared by the v6 stations (Desert Acoustic; the backlog stations use it too).
 *
 * Every musical choice in those stations comes from `pick` below: a hash of the cable code and a
 * position (bar, step, voice), never from Math.random and never from the composition's own random
 * streams. So a cable code always plays the same notes, and adding these voices changed no other
 * station's notes.
 */

const seedHashes = new Map<string, number>();

/** A stable 32-bit number for a cable code (FNV-1a). */
export function seedHash(seed: string): number {
  let h = seedHashes.get(seed);
  if (h === undefined) {
    h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
    if (seedHashes.size > 256) seedHashes.clear();
    seedHashes.set(seed, h);
  }
  return h;
}

/** A deterministic 0..1 number for a code and up to three positions. */
export function pick(seed: string, a: number, b = 0, c = 0): number {
  const x = Math.sin(((seedHash(seed) % 9973) + a * 127.1 + b * 311.7 + c * 74.7) * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** The pitch class `pc` placed in [lo, lo + 12). */
export const placeIn = (pc: number, lo: number): number => lo + ((((pc - lo) % 12) + 12) % 12);

/**
 * Long-lived nodes a station keeps for its whole piece (an echo loop, a bed), per audio context. `retire`
 * fades them and unplugs them a few seconds later, after the last echo has died: the station's teardown.
 */
export class Keep {
  private byCtx = new WeakMap<BaseAudioContext, { nodes: AudioNode[]; fades: AudioParam[]; stops: AudioScheduledSourceNode[] }>();

  add(ctx: BaseAudioContext, nodes: AudioNode[], fades: AudioParam[] = [], stops: AudioScheduledSourceNode[] = []): void {
    let e = this.byCtx.get(ctx);
    if (!e) {
      e = { nodes: [], fades: [], stops: [] };
      this.byCtx.set(ctx, e);
    }
    e.nodes.push(...nodes);
    e.fades.push(...fades);
    e.stops.push(...stops);
  }

  count(ctx: BaseAudioContext): number {
    return this.byCtx.get(ctx)?.nodes.length ?? 0;
  }

  /** Fades every kept gain to silence over `fade` s, then stops the sources and unplugs everything. */
  retire(ctx: BaseAudioContext, fade = 0.6, ring = 4): void {
    const e = this.byCtx.get(ctx);
    if (!e) return;
    this.byCtx.delete(ctx);
    const now = ctx.currentTime;
    for (const p of e.fades) {
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.setTargetAtTime(0, now, fade / 3);
    }
    for (const s of e.stops) {
      try { s.stop(now + fade + ring); } catch { /* already stopped */ }
    }
    const timer = ctx.createConstantSource();
    const sink = ctx.createGain();
    sink.gain.value = 0;
    timer.connect(sink).connect(ctx.destination);
    timer.onended = () => {
      timer.disconnect();
      sink.disconnect();
      for (const n of e.nodes) n.disconnect();
    };
    timer.start(now);
    timer.stop(now + fade + ring + 0.1);
  }
}
