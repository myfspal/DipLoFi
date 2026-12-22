/**
 * Neon Grid City, CPU side: now and then an airship drifts across over the city with a notice scrolling
 * on its LED band (glsl/postcards.ts draws it), and the grid's wetness eases in and out with the rain.
 *
 * As at Endless Range: the first pass 4-7 minutes into the scene, then one every 9-14 minutes; none under
 * reduced motion (it is motion and little else). Rain does not stop it: the wet grid shows it twice.
 */

/** Seconds a pass takes from one edge to the other. */
const DURATION = 80;
/** When it counts as seen: well into the frame by then. */
const SEEN_AT = 22;
export const AIRSHIP_ID = 'neon:airship';
/** Its caption (approved by the owner, 22 Dec 2026). */
export const AIRSHIP_LINE = 'An airship drifts over the city. Even the sky has a notice board.';

export class NeonSky {
  /** on, progress 0..1, notice (0/1), direction (+1/-1): the shader's u_neonE. */
  readonly uni = new Float32Array(4);
  /** Wetness of the grid, eased toward 1 in rain. */
  wet = 0;
  onSeen: ((id: string) => void) | null = null;
  onLine: ((line: string) => void) | null = null;
  private sceneSec = 0;
  private nextAt = 240 + Math.random() * 180;
  private on = false;
  private t = 0;
  private notice = 0;
  private dir = 1;
  private reported = false;

  /** Arriving from another world: the wetness snaps to the weather. */
  resettle(rain: boolean): void { this.wet = rain ? 1 : 0; }

  /** Call each frame while Neon Grid City is on screen. */
  update(dt: number, rain: boolean, reducedMotion: boolean): void {
    this.wet += ((rain ? 1 : 0) - this.wet) * (1 - Math.exp(-dt / 1.5));
    this.sceneSec += dt;
    if (this.on) {
      this.t += dt;
      if (!this.reported && this.t >= SEEN_AT) {
        this.reported = true;
        this.onSeen?.(AIRSHIP_ID);
      }
      // reduced motion switched on mid-pass: it goes at once (before it was seen, it does not count)
      if (reducedMotion) { this.reported = true; this.end(); }
      else if (this.t >= DURATION) this.end();
    } else if (this.sceneSec >= this.nextAt && !reducedMotion) {
      this.start();
    }
    this.uni[0] = this.on ? 1 : 0;
    this.uni[1] = this.on ? Math.min(1, this.t / DURATION) : 0;
    this.uni[2] = this.notice;
    this.uni[3] = this.dir;
  }

  /** Tests: begin a pass now. */
  force(): void { this.start(); }

  private start(): void {
    this.on = true;
    this.t = 0;
    this.reported = false;
    this.notice = this.notice ? 0 : 1; // the two notices take turns
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.onLine?.(AIRSHIP_LINE);
  }

  private end(): void {
    this.on = false;
    this.t = 0;
    this.sceneSec = 0;
    this.nextAt = 540 + Math.random() * 300;
  }
}
