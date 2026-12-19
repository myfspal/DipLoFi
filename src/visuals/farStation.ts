/**
 * Far Station (world 16, v5 WO-1.4): the CPU side of the scene. It turns the time of day, the music's
 * sections, the timer and Quiet hours into the four uniforms glsl/farStation.ts reads. Nothing here draws.
 *
 * Every rhythm is a fixed clock or follows the timer and the music: no random draws, so the same cable at
 * the same moment shows the same station.
 */

/** Sun angle (radians) at each time of day: dawn, golden, twilight, midnight, and dawn again. */
const SUN_AT = [-0.35, 0.9, 2.3, 3 * Math.PI / 2, -0.35 + Math.PI * 2];

/** The close pass, in seconds: first at, then every, lasting. */
const PASS_FIRST = 720, PASS_EVERY = 1500, PASS_LEN = 240;

/** The window band each section asks for (the music's arrangement lights the chancery). */
const SECTION_LIGHT: Record<string, number> = { intro: 0.5, build: 0.75, peak: 0.95, peak2: 0.95, breakdown: 0.45, outro: 0.25 };

export class FarStationState {
  readonly a = new Float32Array(4);
  readonly b = new Float32Array(4);
  readonly c = new Float32Array(4);
  readonly d = new Float32Array(4);
  /** (share of the screen's height the control bar covers, eased; 0 in Zen; the shadow's phase or -1), the rest spare */
  readonly e = new Float32Array(4);

  private sun = SUN_AT[3];
  private win = 0.6;
  private sectionLight = 0.6;
  private quiet = 0;
  private quietTarget = 0;
  private post = 0;
  private sprintDoneAt = -1e9;
  private breakOn = false;
  private dock = 0;
  private t = 0;
  private inset = 0;
  private insetTarget = 0;
  private shadeLost = 0;
  private shadePhase = -1;

  setSection(type: string | null): void { this.sectionLight = type && type in SECTION_LIGHT ? SECTION_LIGHT[type] : 0.6; }
  setQuiet(on: boolean): void { this.quietTarget = on ? 1 : 0; }
  setBreak(on: boolean): void { this.breakOn = on; }
  sprintDone(now = performance.now()): void { this.sprintDoneAt = now; }
  /** The share of the screen's height the control bar covers (0 when it is hidden): the sill rises above it. */
  setInset(frac: number): void { this.insetTarget = Math.max(0, Math.min(0.3, frac)); }
  /** The shadow (fsEncounters.ts): how much light is lost 0..1, and where it is (0..1, or -1 for none). */
  setShade(lost: number, phase: number): void { this.shadeLost = lost; this.shadePhase = phase; }

  /**
   * tod: 0..4 (dawn 0, golden 1, twilight 2, midnight 3), the same position the sky uses.
   * progress: the focus sprint's progress, or null. intensity: the slow arrangement energy 0..1.
   */
  update(dt: number, tod: number, progress: number | null, intensity: number, reducedMotion: boolean, lowPower: boolean, now = performance.now()): void {
    this.t += dt;
    const k = (tau: number): number => (dt <= 0 ? 1 : 1 - Math.exp(-dt / tau));

    // the sun's angle around the planet, eased so a picked time of day swings round rather than cutting
    const p = ((tod % 4) + 4) % 4;
    const i = Math.floor(p);
    let want = SUN_AT[i] + (SUN_AT[i + 1] - SUN_AT[i]) * (p - i);
    while (want - this.sun > Math.PI) want -= Math.PI * 2;
    while (this.sun - want > Math.PI) want += Math.PI * 2;
    this.sun += (want - this.sun) * k(1.2);
    if (this.sun > Math.PI * 4) this.sun -= Math.PI * 2;
    if (this.sun < -Math.PI * 2) this.sun += Math.PI * 2;

    // the window band: the arrangement's section and energy; the ring dims as a sprint runs down
    const music = this.sectionLight * 0.7 + Math.max(0, Math.min(1, intensity)) * 0.3;
    const sprintDim = progress === null ? 0 : progress * 0.35;
    this.win += (Math.max(0.1, music - sprintDim) - this.win) * k(4);

    // Quiet hours: windows go out one by one over about a minute (each has its own threshold in the shader)
    this.quiet += Math.sign(this.quietTarget - this.quiet) * Math.min(Math.abs(this.quietTarget - this.quiet), dt / 60);

    // handover: the last tenth of a sprint, Post One brightens
    this.post += ((progress !== null && progress > 0.9 ? 1 : 0) - this.post) * k(3);

    // the shuttle at the consular dock idles through a break
    this.dock += ((this.breakOn ? 1 : 0) - this.dock) * k(2.5);

    const sunZ = Math.sin(this.sun);
    const shadow = smooth(-0.55, -0.88, sunZ);

    // the mast beacon swells once every 47 s (the horn call takes this over in WO-1.3)
    const bp = (this.t % 47) / 4;
    const beacon = reducedMotion ? 0 : bp < 1 ? Math.sin(bp * Math.PI) : 0;

    // the brass glint on the hull: three seconds in every six minutes, only in sunlight
    const gp = (this.t % 360) / 3;
    const glint = gp < 1 ? Math.sin(gp * Math.PI) * (1 - shadow) : 0;

    // the close pass: the shuttle's orbit drifts a little nearer the ring, first about 12 minutes in and then
    // every 25, over four minutes (a minute and a half in, one held, a minute and a half out), so it is felt
    // more than seen. Never under reduced motion.
    const cp = this.t < PASS_FIRST ? -1 : ((this.t - PASS_FIRST) % PASS_EVERY) / PASS_LEN;
    const pass = reducedMotion || cp < 0 || cp >= 1 ? 0 : smooth(0, 0.375, cp) * smooth(1, 0.625, cp);

    // the sill follows the control bar up and down
    this.inset = reducedMotion ? this.insetTarget : this.inset + (this.insetTarget - this.inset) * k(0.16);

    const since = (now - this.sprintDoneAt) / 1000;
    const cable = since >= 0 && since < 9 ? since : -1;

    this.a[0] = this.sun; this.a[1] = this.t * 0.004; this.a[2] = this.t / 60; this.a[3] = lowPower ? 1 : 0;
    this.b[0] = this.win; this.b[1] = this.quiet; this.b[2] = this.post; this.b[3] = beacon;
    this.c[0] = cable; this.c[1] = progress ?? -1; this.c[2] = reducedMotion ? 0 : 1; this.c[3] = this.dock;
    this.d[0] = this.shadeLost; this.d[1] = pass; this.d[2] = glint; this.d[3] = shadow;
    this.e[0] = this.inset; this.e[1] = this.shadePhase;
  }
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
