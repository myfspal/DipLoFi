/**
 * Packout Day: the CPU side of the scene (world 14).
 *
 * Holds the slow state the shader reads:
 *  - the room's time of day as four eased weights (dawn, golden, twilight,
 *    midnight), blended the way sky.ts blends the sky, so props cross-fade
 *    instead of popping when the time of day changes;
 *  - the session clock (a new box joins the stacks every few minutes, a strip
 *    of tape turns up now and then);
 *  - the focus-sprint box: open while you work, taped shut when a sprint really
 *    completes, its number then ticked off on the clipboard.
 */

const BOX_MIN = 4; // a new box joins the stacks every 4 minutes
const TAU = Math.PI * 2;

/** Per time of day: tan(sun elevation), tan(azimuth), beam rgb (premultiplied), shaft, lamp. */
const LIGHT = [
  { e: 1.5, az: 0.5, beam: [0.95, 0.78, 0.6], shaft: 0.55, lamp: 0.55 }, // dawn
  { e: 1.25, az: -0.6, beam: [1.3, 0.92, 0.56], shaft: 0.75, lamp: 0 }, // golden
  { e: 1.3, az: 0.05, beam: [0, 0, 0], shaft: 0, lamp: 0.9 }, // twilight
  { e: 1.9, az: 0.28, beam: [0.17, 0.21, 0.32], shaft: 0.12, lamp: 1 }, // midnight
];

/** Room geometry shared with the shader (glsl/packout.ts PO_EY, PO_FY, PO_VX, PO_GL). */
const EY = 0.62, FY = 0.3, VX = 0.03;
const GL_C = [(-0.108 + 0.158) / 2, (0.482 + 0.868) / 2];

const smooth = (x: number) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

export class PackoutState {
  /** Eased time-of-day weights: dawn, golden, twilight, midnight. */
  readonly w = new Float32Array([0, 1, 0, 0]);
  private t0 = performance.now();
  private ticks = 0;
  private doneAt = -1e12;
  private closeTarget = 0;
  private close = 0;
  private settled = false;
  /** Eased weather seen through the window: rain 0..1, mist 0..1. */
  private wet = 0;
  private haze = 0;

  /** A focus sprint really completed: tape the box shut and tick it off. */
  sprintDone(now = performance.now()): void {
    this.ticks += 1;
    this.doneAt = now;
    this.closeTarget = 1;
  }

  /** A new sprint starting opens the next box. */
  sprint(progress: number | null, now = performance.now()): void {
    if (progress !== null && progress < 0.5 && this.closeTarget === 1 && now - this.doneAt > 8000) this.closeTarget = 0;
  }

  /** tod: 0 dawn .. 3 midnight (wrapping float, as in sky.ts); k: the sky's easing factor this frame. */
  update(tod: number, k: number, dt: number, reduced = false, weather = 'clear'): void {
    const wetT = weather === 'rain' ? 1 : 0, hazeT = weather === 'mist' ? 1 : 0;
    this.wet = this.settled ? this.wet + (wetT - this.wet) * k : wetT;
    this.haze = this.settled ? this.haze + (hazeT - this.haze) * k : hazeT;
    const wv = ((tod % 4) + 4) % 4;
    const i = Math.floor(wv);
    const e = smooth(wv - i);
    for (let j = 0; j < 4; j++) {
      const target = j === i ? 1 - e : j === (i + 1) % 4 ? e : 0;
      this.w[j] = this.settled ? this.w[j] + (target - this.w[j]) * k : target;
    }
    this.settled = true;
    // The box closes over ~4 s (flaps, then tape) and reopens a little faster.
    const rate = dt / (reduced ? 7 : this.closeTarget > this.close ? 4 : 2.5); // slower still under reduced motion
    this.close = this.closeTarget > this.close ? Math.min(this.closeTarget, this.close + rate) : Math.max(this.closeTarget, this.close - rate);
  }

  /** Test hook: pretend the scene has been up `seconds` longer (boxes and tape catch up). */
  skip(seconds: number): void {
    this.t0 -= seconds * 1000;
    this.doneAt -= seconds * 1000;
  }

  /** Snap the weights next time (a world switch or a settled sky). */
  resettle(): void {
    this.settled = false;
  }

  upload(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation | null>, lowPower: boolean, reduced: boolean, sprintProgress: number | null, now: number): void {
    const min = (now - this.t0) / 60000;
    const w = this.w;
    let e = 0, az = 0, sh = 0, lamp = 0;
    const beam = [0, 0, 0];
    for (let j = 0; j < 4; j++) {
      const L = LIGHT[j];
      e += L.e * w[j];
      az += L.az * w[j];
      sh += L.shaft * w[j];
      lamp += L.lamp * w[j];
      for (let c = 0; c < 3; c++) beam[c] += L.beam[c] * w[j];
    }
    // Rain clouds all but put out the sunbeam and its shaft; mist softens them.
    const sun = 1 - 0.85 * this.wet - 0.5 * this.haze;
    for (let c = 0; c < 3; c++) beam[c] *= sun;
    sh *= sun;
    // The light walks slowly across the floor over the session (frozen under reduced motion).
    if (!reduced) az += 0.14 * Math.sin((min / 95) * TAU);
    const tickAge = this.ticks > 0 ? Math.min(1e4, (now - this.doneAt) / 1000) : 1e4;
    const boxNo = 47 + this.ticks - (this.closeTarget === 1 ? 1 : 0);
    gl.uniform4f(u.u_poA, (lowPower ? 1 : 0) + (reduced ? 2 : 0), min / BOX_MIN, sprintProgress ?? -1, min);
    gl.uniform4f(u.u_poB, this.close, boxNo, this.ticks, tickAge);
    gl.uniform4f(u.u_poT, w[0], w[1], w[2], w[3]);
    gl.uniform4f(u.u_poS, e, az, lamp, this.wet);
    gl.uniform4f(u.u_poC, beam[0], beam[1], beam[2], sh);
    // The shaft runs from the glass to the sunlit patch on the floor: project the glass centre through the sun.
    const Zw = 1 / (EY - FY);
    const dz = ((GL_C[1] - FY) * Zw) / Math.max(e, 0.1);
    const Z = Math.max(Zw - dz, 0.4);
    let dx = VX + ((GL_C[0] - VX) * Zw + dz * az) / Z - GL_C[0];
    const dy = EY - 1 / Z - GL_C[1];
    if (Math.abs(dx) < 1e-4) dx = 1e-4;
    gl.uniform4f(u.u_poD, 1 / dx, 1 / dy, this.haze, 0);
  }
}
