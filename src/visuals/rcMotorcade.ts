/**
 * Rain Corridor, very rarely (the load's rare roll, encounters.ts): a motorcade. Nine vehicles in close
 * order down the open middle of the avenue, oncoming: outrider drones with strobes front and back, cars,
 * and a long limousine pod in the middle, all in neon. They pass just above or just below the camera.
 *
 * Armed at load, it comes once, 1.5-4 minutes after the scene is first on screen; the shader
 * (glsl/rainCorridor.ts, part 3 of evalFlyers) draws it from four numbers. Not under reduced motion
 * (it is nothing but motion): on such a load it simply does not come.
 */

/** Metres a second the convoy closes on the camera, where it starts ahead, and its length. */
const CLOSING = 3.2;
const START = 46;
const SPAN = 8 * 2.1;
const END_T = (START + SPAN + 6) / CLOSING;

export class RcMotorcade {
  /** active (0/1), front vehicle's distance ahead (m), height above (+) or below (-) the camera, seed. */
  readonly uni = new Float32Array(4);
  onSeen: ((id: string) => void) | null = null;
  private armed = false;
  private at = 0;
  private sceneSec = 0;
  private t = -1;

  arm(): void {
    this.armed = true;
    this.at = 90 + Math.random() * 150;
  }

  /** Development and tests: play it now. */
  force(): void {
    this.armed = true;
    this.at = this.sceneSec;
  }

  /** Call each frame while Rain Corridor is on screen. */
  update(dt: number, reducedMotion: boolean): void {
    this.sceneSec += dt;
    if (this.t < 0) {
      if (!this.armed || reducedMotion || this.sceneSec < this.at) { this.uni[0] = 0; return; }
      this.armed = false;
      this.t = 0;
      this.uni[2] = (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 0.25);
      this.uni[3] = Math.random();
    }
    this.t += dt;
    if (this.onSeen && this.t > 9) {
      this.onSeen('rare:motorcade');
      this.onSeen = null;
    }
    if (this.t > END_T || reducedMotion) {
      this.t = -1;
      this.uni[0] = 0;
      return;
    }
    this.uni[0] = 1;
    this.uni[1] = START - CLOSING * this.t;
  }
}
