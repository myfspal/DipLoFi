/**
 * Poolside (Tropical House, R&R Daydreams): the time of day the shader paints, and now and then an
 * encounter on or over the pool. glsl/poolside.ts draws them.
 *
 * - The courier out on a paddle board in the sun (by day; the id says sunbather): he paddles across
 *   and goes a little pinker as he goes.
 * - A PCS box, taped shut, floating past (any time).
 * - Fireworks far out over the sea (blue hour and night).
 *
 * As at Endless Range: the first 4-7 minutes into the scene, then one every 9-14 minutes; none in rain
 * and none under reduced motion (they are motion and little else). By day the courier and the box take
 * turns; after dark the box and the fireworks.
 */

export const POOL_NONE = 0;
export const POOL_SUNBATHER = 1;
export const POOL_BOX = 2;
export const POOL_FIREWORKS = 3;

/** Seconds each plays (the shader fades in and out at the ends). */
const DURATION = [0, 80, 55, 42];
/** When it counts as seen: well into the frame by then. */
const SEEN_AT = [0, 20, 14, 6];
const IDS = ['', 'pool:sunbather', 'pool:box', 'pool:fireworks'];
/** One quiet caption each (the owner's copy, 22 Dec 2026). */
const LINES = [
  '',
  'The courier is out on a paddle board, working on his tan. The pouch stays dry.',
  'A PCS box drifts by. HHE goes by sea, apparently.',
  'Fireworks over the water. Somebody else’s National Day.',
];

export class PoolScene {
  /** kind, seconds in, seed, length: the shader's u_poolE. */
  readonly uni = new Float32Array(4);
  /** Eased weights of morning, afternoon, blue hour, night: u_poolW. */
  readonly w = new Float32Array([0, 1, 0, 0]);
  onSeen: ((id: string) => void) | null = null;
  onLine: ((line: string) => void) | null = null;
  private sceneSec = 0;
  private nextAt = 240 + Math.random() * 180;
  private kind = POOL_NONE;
  private t = 0;
  private seed = 0;
  private reported = false;
  private lastDay = POOL_BOX;
  private lastNight = POOL_FIREWORKS;

  /** Arriving from another world: the weights snap to the time of day (no slow fade from the last visit). */
  resettle(tod: number): void { this.ease(tod, 1); }

  /** Call each frame while Poolside is on screen. tod: 0 dawn .. 3 midnight, wrapping. */
  update(dt: number, tod: number, rain: boolean, reducedMotion: boolean): void {
    this.ease(tod, dt <= 0 ? 1 : 1 - Math.exp(-dt / 1.6));
    this.sceneSec += dt;
    // dark by the time of day asked for, not the eased weights (a switch counts at once)
    const td = ((tod % 4) + 4) % 4;
    const dark = td > 1.5 && td < 3.5;
    if (this.kind !== POOL_NONE) {
      this.t += dt;
      if (!this.reported && this.t >= SEEN_AT[this.kind]) {
        this.reported = true;
        this.onSeen?.(IDS[this.kind]);
      }
      const len = DURATION[this.kind];
      // rain, reduced motion, or the fireworks' night ending: wind it down (cut short before it was
      // seen, it does not count)
      const stop = rain || reducedMotion || (this.kind === POOL_FIREWORKS && !dark) || (this.kind === POOL_SUNBATHER && dark);
      if (this.t >= len) this.end();
      else if (stop && this.t < len - 4) {
        if (!this.reported) this.reported = true;
        this.t = len - 4;
      }
    } else if (this.sceneSec >= this.nextAt && !rain && !reducedMotion) {
      let kind: number;
      if (dark) kind = this.lastNight = this.lastNight === POOL_FIREWORKS ? POOL_BOX : POOL_FIREWORKS;
      else kind = this.lastDay = this.lastDay === POOL_BOX ? POOL_SUNBATHER : POOL_BOX;
      this.start(kind);
    }
    this.uni[0] = this.kind;
    this.uni[1] = this.t;
    this.uni[2] = this.seed;
    this.uni[3] = DURATION[this.kind];
  }

  /** Tests and the very first visit: begin one now (kind as POOL_*). */
  force(kind = POOL_BOX): void { this.start(kind); }

  private start(kind: number): void {
    this.kind = kind;
    this.t = 0;
    this.seed = Math.random();
    this.reported = false;
    this.onLine?.(LINES[kind]);
  }

  private end(): void {
    this.kind = POOL_NONE;
    this.t = 0;
    this.sceneSec = 0;
    this.nextAt = 540 + Math.random() * 300;
  }

  private ease(tod: number, k: number): void {
    tod = ((tod % 4) + 4) % 4;
    for (let i = 0; i < 4; i++) {
      const d = Math.abs(tod - i);
      const want = Math.max(0, 1 - Math.min(d, 4 - d));
      this.w[i] += (want - this.w[i]) * k;
    }
  }
}
