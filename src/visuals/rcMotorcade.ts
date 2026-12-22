/**
 * Rain Corridor, very rarely (the load's rare roll, encounters.ts): a motorcade. Nine vehicles in close
 * order down the open middle of the avenue, oncoming: outrider drones with strobes front and back, cars,
 * and a long limousine pod in the middle, all in neon. They pass just above or just below the camera.
 *
 * Armed at load, it comes once, 1.5-4 minutes after the scene is first on screen; the shader
 * (glsl/rainCorridor.ts, part 3 of evalFlyers) draws it from four numbers. Under reduced motion it is a
 * still picture of the column ahead, which fades in and out.
 */

/** Metres a second the convoy closes on the camera, where it starts ahead, and its length. */
const CLOSING = 3.2;
const START = 46;
const SPAN = 8 * 2.1;
const END_T = (START + SPAN + 6) / CLOSING;
/** Under reduced motion: how long the picture stays, its fade, and how far ahead the front vehicle stands. */
const STILL_S = 34;
const STILL_FADE = 3;
const STILL_AT = 4.5;

export class RcMotorcade {
  /** opacity (0 none), front vehicle's distance ahead (m), height above (+) or below (-) the camera, seed. */
  readonly uni = new Float32Array(4);
  onSeen: ((id: string) => void) | null = null;
  private armed = false;
  private at = 0;
  private sceneSec = 0;
  private t = -1;
  private still = false;

  arm(): void {
    this.armed = true;
    this.at = 90 + Math.random() * 150;
  }

  /** Development and tests: play it now. */
  force(): void {
    this.armed = true;
    this.at = this.sceneSec;
  }

  /** Call each frame while Rain Corridor is on screen. hold: an event has the avenue, so it waits. */
  update(dt: number, reducedMotion: boolean, hold = false): void {
    this.sceneSec += dt;
    if (this.t < 0) {
      if (!this.armed || hold || this.sceneSec < this.at) { this.uni[0] = 0; return; }
      this.armed = false;
      this.t = 0;
      this.still = reducedMotion;
      this.uni[2] = (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 0.25);
      this.uni[3] = Math.random();
    }
    this.t += dt;
    if (this.onSeen && this.t > (this.still ? STILL_FADE : 9)) {
      this.onSeen('rare:motorcade');
      this.onSeen = null;
    }
    if (this.t > (this.still ? STILL_S : END_T) || reducedMotion !== this.still) {
      if (reducedMotion !== this.still && this.onSeen) {
        this.armed = true;
        this.at = this.sceneSec + 5;
      }
      this.t = -1;
      this.uni[0] = 0;
      return;
    }
    this.uni[0] = this.still ? Math.min(1, this.t / STILL_FADE, (STILL_S - this.t) / STILL_FADE) : 1;
    this.uni[1] = this.still ? STILL_AT : START - CLOSING * this.t;
  }
}
