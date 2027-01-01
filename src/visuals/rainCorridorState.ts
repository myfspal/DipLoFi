/**
 * Rain Corridor: CPU-side state for two slow details. The district goes to the city shader as a
 * handful of uniforms; the lens drops are drawn by a tiny pass of their own (rainCorridorLens.ts).
 *
 * 1. Rain on the lens. A few small, soft drops sit on the "lens" in rain (fewer and fainter in
 *    mist): only in the outer thirds of the frame, never over the player controls at the bottom
 *    and never in the middle third. Each one appears over several seconds, lingers, and either
 *    fades or, now and then, slides slowly down leaving a thin rivulet. Usually two or three,
 *    at most four settled at once.
 *    None under Low Power; under reduced motion the ones there fade away and no new ones appear.
 *
 * 2. Districts from the music. The arrangement's sections set a target "district"
 *    (-1 = quiet residential stretch, +1 = bright commercial core). It eases over ~30 s and is
 *    laid down ahead of the camera, beyond the last drawn block, on world-aligned blocks, so a
 *    building never changes once it can be seen: the flight simply drifts into a different
 *    neighbourhood. Silence or pause settles back to neutral; under reduced motion it all
 *    changes three times more slowly.
 */

import { LENS_TRAIL_MAX, MAX_DROPS, RainCorridorLens, type LensDrop } from './rainCorridorLens';

/** Where each section of the arrangement takes the flight. */
const SECTION_DISTRICT: Record<string, number> = {
  intro: -0.85,
  grooveA: 0.1,
  build: 0.5,
  peak: 1,
  breakdown: -1,
  grooveB: 0.2,
  build2: 0.55,
  peak2: 1,
  outro: -0.85,
};

/** Knots of the laid-down district are this many blocks apart, aligned to world blocks. */
const KNOT = 16;
/**
 * A knot is laid down (frozen) once it is this close ahead: the last drawn block (46) plus one
 * knot, so every block that can be drawn lies between frozen knots and never changes.
 */
const LAY_AHEAD = 46 + KNOT;

interface Drop {
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
  /** Seconds after appearing at which it starts to slide, or -1 for a drop that only fades. */
  slideAt: number;
  vy: number;
  /** Top of the rivulet it leaves while sliding (screen units), and that trail's own fade. */
  trailTop: number;
  trailAge: number;
  phase: number;
  /** 0..1 fade multiplier, also used to fade every drop out together. */
  vis: number;
  gone: boolean;
}

export class RainCorridorState {
  private drops: Array<Drop | null> = new Array(MAX_DROPS).fill(null);
  private spawnIn = 4;
  private wet = 0;

  private section: string | null = null;
  private playing = false;
  private distA = 0;
  private distNow = 0;
  private knots = new Map<number, number>();
  private z = NaN;

  private readonly lens = new RainCorridorLens();
  private readonly lensDrops: LensDrop[] = [];
  private lensWanted = false;
  private lensWarm = false;

  /** The arrangement moved to a new section (or null for none). */
  setSection(type: string | null): void {
    this.section = type;
  }

  /** Music audibly playing (not paused, not muted). Otherwise the city settles to neutral. */
  setPlaying(on: boolean): void {
    this.playing = on;
  }

  /**
   * The flight turned a corner (rcTurns.ts): the new avenue starts flat at the district the
   * crossroads stood in, so the towers along it keep the heights they had down the boulevard.
   */
  rebase(): void {
    const v = Number.isFinite(this.z) ? this.knots.get(Math.floor(this.z / KNOT)) ?? this.distNow : this.distNow;
    this.distA = v;
    this.distNow = v;
    this.knots.clear();
    this.z = NaN;
  }

  /** Real-time step: eases the district and runs the lens drops. */
  tick(dt: number, o: { weather: string; lowPower: boolean; reducedMotion: boolean; journey: number; aspect: number }): void {
    const step = Math.min(Math.max(dt, 0), 0.25);

    // District: a two-pole ease (no kink when a new section arrives), ~30 s to settle;
    // three times slower under reduced motion.
    const amp = 0.45 + 0.55 * Math.min(1, o.journey / 0.6);
    const target = this.playing && this.section ? (SECTION_DISTRICT[this.section] ?? 0) * amp : 0;
    const k = 1 - Math.exp(-step / (o.reducedMotion ? 24 : 8));
    this.distA += (target - this.distA) * k;
    this.distNow += (this.distA - this.distNow) * k;

    // Wetness of facades and streets: rain, a little in mist; nothing under Low Power.
    const wetTarget = o.lowPower ? 0 : o.weather === 'rain' ? 1 : o.weather === 'mist' ? 0.4 : 0;
    this.wet += (wetTarget - this.wet) * (1 - Math.exp(-step / 4));
    if (Math.abs(wetTarget - this.wet) < 1e-3) this.wet = wetTarget;

    this.tickLens(step, o);
  }

  private tickLens(dt: number, o: { weather: string; lowPower: boolean; reducedMotion: boolean; aspect: number }): void {
    const mist = o.weather === 'mist';
    const allowed = !o.lowPower && (o.weather === 'rain' || mist);
    const spawning = allowed && !o.reducedMotion;
    this.lensWanted = spawning;
    // sparse: usually two or three, never more than four settled at once (three on a phone)
    const cap = mist ? 2 : o.aspect < 0.8 ? 3 : 4;
    const half = o.aspect / 2;
    const yMin = -0.25; // keep clear of the controls and the whisper line at the bottom
    const yMax = 0.38; // and mostly clear of the top bar

    for (let i = 0; i < MAX_DROPS; i++) {
      const d = this.drops[i];
      if (!d) continue;
      d.age += dt;
      if (!allowed || o.reducedMotion) d.gone = true; // fade out, never pop
      const sliding = d.slideAt >= 0 && d.age > d.slideAt && !o.reducedMotion;
      if (sliding) {
        // creeps, gathers a little speed, then slows as it thins
        const s = d.age - d.slideAt;
        d.y -= d.vy * Math.min(1, s / 4) * dt;
        d.r = Math.max(d.r * (1 - 0.012 * dt), 0.006);
        d.trailAge += dt;
        if (d.y - d.r < yMin + 0.02) d.gone = true;
      }
      if (d.age > d.life) d.gone = true;
      const fadeIn = Math.min(1, d.age / 5);
      d.vis = d.gone ? Math.max(0, d.vis - dt / 5) : fadeIn * fadeIn * (3 - 2 * fadeIn);
      if (d.gone && d.vis <= 0) this.drops[i] = null;
    }

    if (!spawning) return;
    this.spawnIn -= dt;
    if (this.spawnIn > 0) return;
    this.spawnIn = (mist ? 18 : 10) + Math.random() * (mist ? 14 : 10);
    const live = this.drops.filter((d) => d && !d.gone).length;
    const slot = this.drops.findIndex((d) => d === null);
    if (live >= cap || slot < 0) return;

    // a touch smaller on narrow (portrait) screens, where the outer thirds are slim
    const r = ((mist ? 0.008 : 0.009) + Math.random() * (mist ? 0.005 : 0.008)) * (0.72 + 0.28 * Math.min(1, Math.max(0, (o.aspect - 0.5) / 0.7)));
    const inner = o.aspect / 6 + r * 1.6;
    const outer = half - r * 1.4;
    if (outer <= inner) return;
    for (let attempt = 0; attempt < 6; attempt++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      // biased toward the outer edges and the upper corners
      const x = side * (outer - Math.pow(Math.random(), 1.7) * (outer - inner));
      const y = yMin + 0.06 + (yMax - yMin - 0.06) * (1 - Math.pow(Math.random(), 1.8));
      const clash = this.drops.some((e) => e && Math.hypot(e.x - x, e.y - y) < 0.09);
      if (clash) continue;
      const slides = !mist && Math.random() < 0.4;
      this.drops[slot] = {
        x, y, r,
        age: 0,
        life: 26 + Math.random() * 22,
        slideAt: slides ? 9 + Math.random() * 12 : -1,
        vy: 0.006 + Math.random() * 0.007,
        trailTop: y + r,
        trailAge: 0,
        phase: Math.random() * 6.28,
        vis: 0,
        gone: false,
      };
      return;
    }
  }

  /**
   * Upload this frame's uniforms. zc/zf = camera block and fraction along the canyon; pA = the
   * journey's (hue, fog, traffic, signs), re-sent with the current district's traffic and sign
   * brightness folded in, so those cost the shader nothing.
   */
  upload(
    gl: WebGL2RenderingContext,
    u: Record<string, WebGLUniformLocation | null>,
    o: { zc: number; zf: number; pA: number[]; lowPower: boolean }
  ): void {
    const { zc, zf } = o;

    // --- district knots, laid down ahead of the camera on world-aligned blocks
    // zc only wraps after days of flight; a jump (new cable code, skip, wrap) starts fresh at the current value
    const z = zc + zf;
    if (!Number.isFinite(this.z) || Math.abs(z - this.z) > 8) this.knots.clear();
    this.z = z;
    const k0 = Math.floor(z / KNOT);
    const kFront = Math.floor((z + LAY_AHEAD) / KNOT);
    for (let k = k0; k <= kFront; k++) if (!this.knots.has(k)) this.knots.set(k, this.distNow);
    for (const k of this.knots.keys()) if (k < k0 - 1) this.knots.delete(k);
    // Low Power keeps the city's shape neutral; only traffic, signs and searchlights follow the music
    const kv = (k: number): number => (o.lowPower ? 0 : this.knots.get(k) ?? this.distNow);
    // as tower height multipliers: lower towers at home (x0.74), taller in the core (x1.12)
    const hm = (k: number): number => {
      const d = kv(k);
      return 1 + d * (d > 0 ? 0.12 : 0.26);
    };
    const h = [hm(k0), hm(k0 + 1), hm(k0 + 2), hm(k0 + 3), hm(k0 + 4)];
    // the shader adds four ramps, each one knot long, starting at each knot (in knots from the camera block)
    const s0 = (k0 * KNOT - zc) / KNOT;
    gl.uniform4f(u.u_rcDist, s0, s0 + 1, s0 + 2, s0 + 3);
    gl.uniform4f(u.u_rcDistB, h[1] - h[0], h[2] - h[1], h[3] - h[2], h[4] - h[3]);
    const g = this.distNow;
    const com = Math.max(g, 0);
    const res = Math.max(-g, 0);
    gl.uniform4f(u.u_rcEnv, h[0], 0, 1 + 0.3 * com - 0.35 * res, this.wet);
    // busier sky lanes and brighter signs in the core, a lighter trickle and dimmer signs at home
    gl.uniform4f(u.u_pA, o.pA[0], o.pA[1], o.pA[2] * (1 + 0.2 * com - 0.42 * res), o.pA[3] * (1 + 0.15 * com - 0.25 * res));
  }

  /** Draw the drops on the lens over the frame just rendered (w x h canvas pixels). */
  drawLens(gl: WebGL2RenderingContext, w: number, h: number, mist: boolean): void {
    const list = this.lensDrops;
    list.length = 0;
    const strength = mist ? 0.6 : 1;
    for (const d of this.drops) {
      if (!d || d.vis <= 0) continue;
      const sliding = d.slideAt >= 0 && d.age > d.slideAt;
      list.push({
        x: d.x,
        y: d.y,
        r: d.r,
        alpha: d.vis * strength,
        trailTop: Math.min(d.trailTop, d.y + LENS_TRAIL_MAX),
        trailAlpha: sliding ? d.vis * strength * Math.exp(-d.trailAge / 9) * Math.min(1, d.trailAge / 1.5) : 0,
        phase: d.phase,
      });
    }
    if (list.length === 0) {
      // nothing on the lens yet: link the lens program now, while the scene is still loading in
      if (this.lensWanted && !this.lensWarm) {
        this.lens.warm(gl, h);
        this.lensWarm = true;
      }
      return;
    }
    this.lens.draw(gl, w, h, list);
  }
}
