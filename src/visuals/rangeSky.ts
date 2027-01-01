/**
 * Endless Range, far off in the sky: now and then a distant rocket launch (any time of day) or, at night,
 * fireworks over the far ridges. CPU side: which one, when, and where; glsl/range.ts draws it into the sky
 * only, so the near ridges hide whatever is behind them.
 *
 * The first comes 4-7 minutes into the scene, then one every 9-14 minutes. Under rain cloud nothing is
 * scheduled (the deck would hide it), and nothing under reduced motion (both are motion and little else).
 * At night the two take turns; by day it is always the launch.
 */

export const RANGE_NONE = 0;
export const RANGE_LAUNCH = 1;
export const RANGE_FIREWORKS = 2;

/** How long each plays, in seconds (the shader fades its own last moments). */
const DURATION = [0, 72, 42];
/** When the encounter counts as seen (it has cleared the ridges by then). */
const SEEN_AT = [0, 18, 6];
/** One short caption each, as it is seen (approved by the owner, 22 Dec 2026). */
const LINES = ['', 'A launch, far off. Not ours.', 'Fireworks beyond the ridge.'];

export class RangeSky {
  /** kind, seconds since it began, azimuth (radians, world), seed: the shader's u_rangeE. */
  readonly uni = new Float32Array(4);
  onSeen: ((id: string) => void) | null = null;
  onLine: ((line: string) => void) | null = null;
  private sceneSec = 0;
  private nextAt = 240 + Math.random() * 180;
  private kind = RANGE_NONE;
  private t = 0;
  private reported = false;
  private lastNight = RANGE_FIREWORKS;
  /** A direction is chosen on the first frame of an encounter, from where the camera then looks. */
  private needAz = false;

  /** Call each frame while Endless Range is on screen. */
  update(dt: number, night: number, rain: boolean, reducedMotion: boolean): void {
    this.sceneSec += dt;
    if (this.kind !== RANGE_NONE) {
      this.t += dt;
      if (!this.reported && this.t >= SEEN_AT[this.kind]) {
        this.reported = true;
        this.onSeen?.(this.kind === RANGE_LAUNCH ? 'range:launch' : 'range:fireworks');
        this.onLine?.(LINES[this.kind]);
      }
      // rain moving in, or reduced motion switched on: end it here (the shader fades it out quickly)
      if (this.t >= DURATION[this.kind] || ((rain || reducedMotion) && this.t < DURATION[this.kind] - 3)) {
        if (this.t < DURATION[this.kind] - 3) {
          // cut short before it cleared the ridges: it was not seen, so the Passport is not told
          this.reported = true;
          this.t = DURATION[this.kind] - 3;
        }
        else this.end();
      }
    } else if (this.sceneSec >= this.nextAt && !rain && !reducedMotion) {
      let kind = RANGE_LAUNCH;
      if (night > 0.6) kind = this.lastNight === RANGE_FIREWORKS ? RANGE_LAUNCH : RANGE_FIREWORKS;
      this.start(kind);
    }
    this.uni[0] = this.kind;
    this.uni[1] = this.t;
  }

  /** The camera's heading this frame (x and z of its forward vector), for a new encounter's direction. */
  aim(fwX: number, fwZ: number): void {
    if (!this.needAz) return;
    this.needAz = false;
    // off to one side of straight ahead, never dead centre
    const side = Math.random() < 0.5 ? -1 : 1;
    this.uni[2] = Math.atan2(fwX, fwZ) + side * (0.12 + Math.random() * 0.22);
  }

  /** Development and tests: play one now. */
  force(kind: number): void {
    this.start(kind === RANGE_FIREWORKS ? RANGE_FIREWORKS : RANGE_LAUNCH);
  }

  private start(kind: number): void {
    this.kind = kind;
    if (kind === RANGE_FIREWORKS || kind === RANGE_LAUNCH) this.lastNight = kind;
    this.t = 0;
    this.reported = false;
    this.needAz = true;
    this.uni[3] = Math.random();
  }

  private end(): void {
    this.kind = RANGE_NONE;
    this.t = 0;
    this.nextAt = this.sceneSec + 540 + Math.random() * 300;
  }
}
