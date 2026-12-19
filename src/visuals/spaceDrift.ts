/**
 * Space drift, CPU side: brief, slow, silent encounters in the two space scenes.
 *
 * Orbital Horizon (world 4) and Deep Field (world 8) each keep their own clock of
 * time spent on the scene. The first encounter comes 3-5 minutes in, then one every
 * 10-15 minutes, each on screen for 28-40 s. Encounters are dealt from a shuffled
 * bag of what suits the scene, so every one is seen before any repeats, and never
 * the same one twice in a row. The first of all is the moving box that overshot.
 *
 * Each object enters from beyond a side edge and leaves through the top (or the
 * reverse), crossing an upper corner of the frame; the satellite crosses the upper
 * third. Positions, size and tumble are worked out here, once a frame, and handed
 * to the shader (glsl/spaceDrift.ts) in four uniforms; the shader draws only the
 * one object, inside its bounding circle.
 *
 * Reduced motion: an object rests, still, at one point of its path for the length
 * of the encounter (fading in and out); the meteor shower, which is only motion,
 * is skipped. Low Power keeps the encounters and drops their finest texture.
 */

import { fileFieldObject, type FieldKind } from '../fieldLog';
import { VERTEX_SHADER } from './glsl/common';
import { buildSpaceDriftShader } from './glsl/spaceDrift';
import type { SkyState } from './sky';
import { mulberry } from './math';

export const SD_BOX = 1;
export const SD_MOLD = 2;
export const SD_SUITCASE = 3;
export const SD_POUCH = 4;
export const SD_FLAG = 5;
export const SD_SATELLITE = 6;
export const SD_METEORS = 7;
export const SD_MUG = 8;
export const SD_TRANSFORMER = 9;
/** A bare asteroid: the flag's rock with nothing planted on it (the flag's program, built without the flag). */
export const SD_ROCK = 10;

interface KindSpec {
  /** seconds on screen */
  dur: number;
  /** screen units (1 = screen height) per object unit, near and far */
  near: number;
  far: number;
  /** bounding radius in object units */
  rad: number;
}

const SPEC: Record<number, KindSpec> = {
  [SD_BOX]: { dur: 36, near: 1.1, far: 0.55, rad: 0.098 },
  [SD_MOLD]: { dur: 32, near: 1.2, far: 0.58, rad: 0.092 },
  [SD_SUITCASE]: { dur: 32, near: 0.62, far: 0.36, rad: 0.19 },
  [SD_POUCH]: { dur: 30, near: 0.115, far: 0.06, rad: 0.78 },
  [SD_FLAG]: { dur: 40, near: 0.06, far: 0.034, rad: 1.85 },
  [SD_SATELLITE]: { dur: 38, near: 0.07, far: 0.04, rad: 0.8 },
  [SD_METEORS]: { dur: 34, near: 1, far: 1, rad: 0 },
  [SD_MUG]: { dur: 32, near: 0.62, far: 0.38, rad: 0.165 },
  [SD_TRANSFORMER]: { dur: 34, near: 0.74, far: 0.44, rad: 0.215 },
  [SD_ROCK]: { dur: 40, near: 0.085, far: 0.05, rad: 1.2 },
};

/** What suits each scene. The meteor shower needs a planet and a night; the satellite needs something to orbit. */
const SCENE_KINDS: Record<number, number[]> = {
  4: [SD_BOX, SD_MOLD, SD_SUITCASE, SD_POUCH, SD_FLAG, SD_SATELLITE, SD_METEORS, SD_MUG, SD_TRANSFORMER],
  8: [SD_BOX, SD_MOLD, SD_SUITCASE, SD_POUCH, SD_FLAG, SD_MUG, SD_TRANSFORMER],
};

/** v5 WO-0.6: what drifts past on a station that keeps the jokes out (Space Ambient): only neutral things. */
const NEUTRAL_KINDS: Record<number, number[]> = {
  4: [SD_SATELLITE, SD_METEORS, SD_ROCK],
  8: [SD_ROCK],
};

// Orbital Horizon's planet (postcards.ts, renderOrbitalHorizon), for the meteors
const PLANET_Y = -1.62;
const PLANET_R = 1.44;

interface Encounter {
  kind: number;
  /** told to the Passport (onSeen) */
  reported?: boolean;
  /** scene seconds when it began */
  t0: number;
  dur: number;
  near: boolean;
  /** 0 rise (in from a side edge, out through the top), 1 sink (the reverse), 2 cross (side to side) */
  path: number;
  /** the side it is seen best on (+1 right) */
  side: number;
  /** where it is seen best: how far out (0..1 of the room there is) and how high (screen units) */
  bx: number;
  by: number;
  /** slope of the path (radians above the horizontal) */
  ang: number;
  /** orientation at the middle of the pass, and how fast it turns (rad/s) */
  rot: [number, number, number];
  spin: [number, number, number];
  /** meteor shower: per-streak start (s), x fraction, depth below the limb, length */
  streaks: number[][];
  /** Deep Field: filed in the field log (the packout strays, once they have been seen properly) */
  filed?: boolean;
}

/** Deep Field's field log kinds for the packout strays (fieldLog.ts). */
const STRAY_LOG: Record<number, FieldKind> = { [SD_BOX]: 5, [SD_MOLD]: 6, [SD_SUITCASE]: 7 };
/** Each kind's id in encounters.ts (SPACE_KINDS). */
const SD_IDS: Record<number, string> = { [SD_BOX]: 'box', [SD_MOLD]: 'mold', [SD_SUITCASE]: 'suitcase', [SD_POUCH]: 'pouch', [SD_FLAG]: 'flag', [SD_SATELLITE]: 'satellite', [SD_METEORS]: 'meteors', [SD_MUG]: 'mug', [SD_TRANSFORMER]: 'transformer' };

class SceneClock {
  sec = 0;
  nextAt: number;
  /** the kind dealt for the next encounter (0: not yet), chosen PREP seconds ahead so its build is ready */
  next = 0;
  bag: number[] = [];
  last = 0;
  dealt = 0;
  cur: Encounter | null = null;
  seen = new Set<number>();
  constructor(rnd: () => number) {
    this.nextAt = 180 + rnd() * 120;
  }
}

/** A small seeded generator, so a page's encounters do not depend on Math.random's quality. */

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Seconds before an encounter when its object's program is built (in the background where the browser can). */
const PREP = 90;

const NAMES = ['u_resolution', 'u_time', 'u_rain', 'u_sky', 'u_sunCol', 'u_skyMid', 'u_sdA', 'u_sdB', 'u_sdC', 'u_sdR'] as const;

interface SpaceDriftProgram {
  program: WebGLProgram;
  u: Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
}

export class SpaceDrift {
  /** A stray has been on screen long enough to count as seen (encounter id, see encounters.ts). */
  onSeen: ((id: string) => void) | null = null;
  private rnd = mulberry((Date.now() ^ 0x5bd1e995) >>> 0);
  readonly scenes: Record<number, SceneClock> = { 4: new SceneClock(this.rnd), 8: new SceneClock(this.rnd) };
  /** uniforms, refreshed by update() */
  readonly a = new Float32Array(4);
  readonly b = new Float32Array(4);
  readonly c = new Float32Array(4);
  readonly r = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  private lastMs = -1e9;
  /** the kind whose program the scene on screen wants now (0: none) */
  private want = 0;
  private progs = new Map<number, SpaceDriftProgram>();
  private building: { kind: number; program: WebGLProgram } | null = null;
  private failed = false;
  /** false: only NEUTRAL_KINDS are dealt (v5 WO-0.6). */
  private jokes = true;

  /**
   * Let the joke strays drift past, or keep to neutral things. A change empties the bags, and an object
   * dealt but not yet begun that no longer suits is put back; one already crossing finishes its pass.
   */
  setJokes(on: boolean): void {
    if (on === this.jokes) return;
    this.jokes = on;
    for (const sc of Object.values(this.scenes)) {
      sc.bag = [];
      if (!on && sc.next && !NEUTRAL_KINDS[4].concat(NEUTRAL_KINDS[8]).includes(sc.next)) sc.next = 0;
    }
  }

  /**
   * Advance the scene's clock and work out this frame's object. The clock runs on real time (reduced motion
   * draws a few frames a second and still counts every second); a gap of more than a second (a hidden tab,
   * another world) does not count.
   */
  update(nowMs: number, world: number, night: number, reduced: boolean, lowPower: boolean, aspect: number, code = '', pointer: [number, number] = [0, 0]): void {
    const sc = this.scenes[world];
    const gap = (nowMs - this.lastMs) / 1000;
    this.lastMs = nowMs;
    this.a[3] = 0;
    this.want = 0;
    if (!sc) return;
    if (gap > 0 && gap < 1) sc.sec += gap;
    if (sc.cur && sc.sec - sc.cur.t0 >= sc.cur.dur) {
      sc.nextAt = sc.cur.t0 + 600 + this.rnd() * 300;
      sc.cur = null;
    }
    if (!sc.cur && !sc.next && sc.sec >= sc.nextAt - PREP) this.deal(sc, world, night, reduced);
    // it begins once its build is in (started PREP seconds ahead; a slow compile only delays it)
    if (!sc.cur && sc.next && sc.sec >= sc.nextAt && (this.failed || this.progs.has(sc.next))) {
      const showerGone = sc.next === SD_METEORS && (reduced || night < 0.6); // the night or the motion setting changed meanwhile
      if (!this.failed && !showerGone) {
        sc.cur = this.make(sc.next, sc.sec, !sc.seen.has(sc.next) || this.rnd() < 0.55, world);
        sc.seen.add(sc.next);
      } else sc.nextAt = sc.sec + (this.failed ? 1e9 : 60);
      sc.next = 0;
    }
    this.want = sc.cur ? sc.cur.kind : sc.next;
    const e = sc.cur;
    if (!e) return;
    const t = sc.sec - e.t0;
    if (e.kind === SD_METEORS) this.meteor(e, t, night, aspect, reduced, pointer);
    else this.object(e, t, world, reduced, lowPower, aspect);
    // Deep Field files a packout stray in its field log once it has passed its best point, as it files landmarks
    if (world === 8 && !e.filed && STRAY_LOG[e.kind] !== undefined && this.a[3] > 0 && (reduced ? t > 6 : this.seenWell)) {
      e.filed = true;
      fileFieldObject(code, STRAY_LOG[e.kind], 0);
    }
    // the Passport hears of every stray once it has been on screen a while (either space scene)
    if (!e.reported && this.a[3] > 0 && t > 8) {
      e.reported = true;
      const id = SD_IDS[e.kind];
      if (id) this.onSeen?.(`space:${id}`);
    }
  }

  /** The object has reached the point of its path where it is seen best (set by object()). */
  private seenWell = false;

  private deal(sc: SceneClock, world: number, night: number, reduced: boolean): void {
    const ok = (k: number) => k !== sc.last && !(k === SD_METEORS && (reduced || night < 0.75));
    for (let pass = 0; pass < 2; pass++) {
      if (sc.bag.length === 0 || !sc.bag.some(ok)) {
        // a fresh bag; anything left unplayable in the old one (a shower by day) waits for the next round
        const kinds = (this.jokes ? SCENE_KINDS : NEUTRAL_KINDS)[world].slice();
        for (let i = kinds.length - 1; i > 0; i--) {
          const j = Math.floor(this.rnd() * (i + 1));
          [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
        }
        if (sc.dealt === 0 && kinds.includes(SD_BOX)) kinds.unshift(...kinds.splice(kinds.indexOf(SD_BOX), 1)); // the owner's favourite comes first
        sc.bag = kinds;
      }
      const i = sc.bag.findIndex(ok);
      if (i < 0) continue;
      const kind = sc.bag.splice(i, 1)[0];
      sc.last = kind;
      sc.dealt++;
      sc.next = kind;
      return;
    }
    sc.nextAt = sc.sec + 60; // nothing playable right now (cannot happen with these bags); look again in a minute
  }

  /** Build the wanted kind's program in the background; free the others. Called once a frame. */
  private khr: { COMPLETION_STATUS_KHR: number } | null | undefined = undefined;

  private ensure(gl: WebGL2RenderingContext): SpaceDriftProgram | null {
    const kind = this.failed ? 0 : this.want;
    // keep the last three kinds built (least recently used goes first), so a bag that comes back round
    // does not recompile (V4V-04)
    while (this.progs.size > 3) {
      const [k, p] = this.progs.entries().next().value as [number, SpaceDriftProgram];
      gl.deleteProgram(p.program);
      this.progs.delete(k);
    }
    if (this.building && this.building.kind !== kind) {
      gl.deleteProgram(this.building.program);
      this.building = null;
    }
    if (!kind) return null;
    const ready = this.progs.get(kind);
    if (ready) {
      if (this.progs.size > 1) { this.progs.delete(kind); this.progs.set(kind, ready); } // most recently used last
      return ready;
    }
    if (!this.building) {
      const prog = gl.createProgram();
      const vs = gl.createShader(gl.VERTEX_SHADER);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!prog || !vs || !fs) {
        this.failed = true;
        return null;
      }
      gl.shaderSource(vs, VERTEX_SHADER);
      gl.shaderSource(fs, buildSpaceDriftShader(kind));
      gl.compileShader(vs);
      gl.compileShader(fs);
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, 'a_position');
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      this.building = { kind, program: prog };
      return null;
    }
    if (this.khr === undefined) this.khr = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null; // looked up once
    const ext = this.khr;
    if (ext && !gl.getProgramParameter(this.building.program, ext.COMPLETION_STATUS_KHR)) return null;
    const prog = this.building.program;
    this.building = null;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) {
        console.warn('DipLoFi shader link error (space drift):', gl.getProgramInfoLog(prog));
        this.failed = true; // the scenes go on without encounters
      }
      gl.deleteProgram(prog);
      return null;
    }
    const u = {} as SpaceDriftProgram['u'];
    for (const n of NAMES) u[n] = gl.getUniformLocation(prog, n);
    this.progs.set(kind, { program: prog, u });
    return null; // drawn from the frame its encounter begins
  }

  /**
   * Draw this frame's object over the finished frame (default framebuffer, w x h), inside a scissor around
   * it, with the scene's own finishing curve; the world program and its cost are untouched.
   */
  draw(gl: WebGL2RenderingContext, w: number, h: number, time: number, rain: number, sky: SkyState): void {
    const p = this.ensure(gl);
    if (!p || this.a[3] <= 0 || this.b[0] <= 0) return;
    const cx = w * 0.5 + this.a[0] * h;
    const cy = h * 0.5 + this.a[1] * h;
    const r = this.c[3] * h + 2;
    const x0 = Math.max(0, Math.floor(cx - r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const x1 = Math.min(w, Math.ceil(cx + r));
    const y1 = Math.min(h, Math.ceil(cy + r));
    if (x1 <= x0 || y1 <= y0) return;
    gl.useProgram(p.program);
    gl.uniform2f(p.u.u_resolution, w, h);
    gl.uniform1f(p.u.u_time, time);
    gl.uniform1f(p.u.u_rain, rain);
    gl.uniform4f(p.u.u_sky, sky.night, sky.sunAlt, sky.ambient, sky.moon);
    gl.uniform3fv(p.u.u_sunCol, sky.sunCol);
    gl.uniform3fv(p.u.u_skyMid, sky.skyMid);
    gl.uniform4fv(p.u.u_sdA, this.a);
    gl.uniform4fv(p.u.u_sdB, this.b);
    gl.uniform4fv(p.u.u_sdC, this.c);
    gl.uniformMatrix3fv(p.u.u_sdR, false, this.r);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, y0, x1 - x0, y1 - y0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied; a meteor's light is simply added
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** The GL context was lost: builds are made again when next wanted. */
  drop(): void {
    this.progs.clear();
    this.khr = undefined;
    this.building = null;
    this.failed = false;
  }

  private make(kind: number, t0: number, near: boolean, world = 8): Encounter {
    const R = this.rnd;
    const sgn = () => (R() < 0.5 ? -1 : 1);
    const path = kind === SD_SATELLITE ? 2 : R() < 0.6 ? 0 : 1;
    const streaks: number[][] = [];
    if (kind === SD_METEORS) {
      // five or six streaks, one at a time, several seconds apart
      const n = 5 + (R() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) streaks.push([3 + i * 5.2 + (R() - 0.5) * 1.8, 0.2 + 0.6 * R(), 0.012 + 0.05 * R(), 0.045 + 0.03 * R()]);
    }
    return {
      kind,
      t0,
      dur: SPEC[kind].dur,
      near,
      path,
      side: world === 4 && path !== 2 ? 1 : sgn(), // Orbital Horizon's upper left belongs to its moon
      bx: path === 2 ? 0.1 * R() : 0.55 + 0.45 * R(),
      by: path === 2 ? 0.2 + 0.08 * R() : 0.17 + 0.09 * R(),
      ang: path === 2 ? (R() - 0.5) * 0.12 : 0.4 + 0.35 * R(),
      rot: [(0.15 + 0.2 * R()), sgn() * (0.25 + 0.2 * R()), (R() - 0.5) * 0.4],
      spin: [sgn() * (0.018 + 0.02 * R()), sgn() * (0.022 + 0.025 * R()), sgn() * (0.02 + 0.03 * R())],
      streaks,
    };
  }

  private object(e: Encounter, t: number, world: number, reduced: boolean, lowPower: boolean, aspect: number): void {
    const sp = SPEC[e.kind];
    const hw = aspect * 0.5;
    // narrow screens shrink the object a little, never below what the labels need
    let s = (e.near ? sp.near : sp.far) * Math.max(0.78, Math.min(1, hw / 0.5));
    const m = sp.rad * s + 0.01;
    // The path is a straight line through the point where the object is seen best (label square on, seal
    // toward the sun): in the upper third, wholly in frame and clear of the controls along the top. It runs
    // from beyond one edge to beyond another. Under reduced motion the object rests at that point, still.
    const r = sp.rad * s;
    const bx = e.side * Math.max(0, Math.min(0.62 * hw, hw - r - 0.03)) * e.bx;
    const by = Math.min(e.by, 0.37 - r);
    const dx = e.path === 1 ? e.side * Math.cos(e.ang) : -e.side * Math.cos(e.ang);
    const dy = e.path === 1 ? -Math.sin(e.ang) : Math.sin(e.ang);
    // distance along (dx, dy) from the best point to the frame's edge (plus the object's size), either way
    const reach = (sx: number, sy: number) => {
      let k = 1e3;
      if (sx > 1e-6) k = Math.min(k, (hw + m - bx) / sx); else if (sx < -1e-6) k = Math.min(k, (-hw - m - bx) / sx);
      if (sy > 1e-6) k = Math.min(k, (0.5 + m - by) / sy); else if (sy < -1e-6) k = Math.min(k, (-0.5 - m - by) / sy);
      return k;
    };
    const kb = reach(-dx, -dy);
    const kf = reach(dx, dy);
    const um = kb / (kb + kf);
    const u = reduced ? um : t / e.dur;
    this.seenWell = u >= um;
    const k = (u - um) * (kb + kf);
    this.a[0] = bx + dx * k;
    this.a[1] = by + dy * k;
    this.a[2] = s;
    this.a[3] = e.kind;
    // a gentle fade at each end, on top of entering and leaving beyond the frame
    const fade = reduced ? 4 : 2.5;
    this.b[0] = smooth(0, fade, t) * smooth(e.dur, e.dur - fade, t);
    const tm = (u - um) * e.dur;
    this.b[2] = lowPower ? 1 : 0;
    this.b[3] = 0;
    if (e.kind === SD_BOX || e.kind === SD_MOLD) {
      const ax = e.rot[0] + e.spin[0] * tm;
      const ay = e.rot[1] + e.spin[1] * tm;
      const az = e.rot[2] + e.spin[2] * tm;
      this.setRot(ax, ay, az);
      this.b[1] = 0;
    } else if (e.kind === SD_SUITCASE) {
      this.b[1] = e.rot[2] * 0.35 + (reduced ? 0 : 0.07 * Math.sin(t * 0.21 + e.rot[0] * 9)); // handle up, rocking a little
    } else if (e.kind === SD_POUCH) {
      const ang = e.rot[1] * 4 + e.spin[2] * 1.6 * tm;
      this.b[1] = ang;
      // the seal catches the sun when it turns to face it: strongest near the middle of the pass
      this.b[3] = smooth(0.7, 1, Math.cos(ang - e.rot[1] * 4)) * (reduced ? 0.5 : 1);
    } else if (e.kind === SD_FLAG || e.kind === SD_ROCK) {
      this.b[1] = e.rot[2] * 0.5 + e.spin[2] * 0.4 * tm;
    } else if (e.kind === SD_MUG) {
      this.b[1] = e.rot[2] * 0.8 + e.spin[2] * 0.9 * tm; // turning end over end, slowly
    } else if (e.kind === SD_TRANSFORMER) {
      this.b[1] = e.rot[2] * 0.4 + e.spin[2] * 0.35 * tm; // fifteen pounds: it turns slowly
    } else {
      this.b[1] = e.rot[2] * 0.6 + e.spin[2] * 0.15 * tm;
    }
    // light: Orbital Horizon's sun rises at the limb below and to the right; Deep Field's star sits up and to the left
    const L = world === 4 ? [0.5, -0.42, 0.76] : [-0.38, 0.5, 0.78];
    const n = Math.hypot(L[0], L[1], L[2]);
    this.c[0] = L[0] / n;
    this.c[1] = L[1] / n;
    this.c[2] = L[2] / n;
    this.c[3] = m;
  }

  private meteor(e: Encounter, t: number, night: number, aspect: number, reduced: boolean, pointer: [number, number] = [0, 0]): void {
    if (reduced) return;
    const hw = aspect * 0.5;
    const life = 1.9;
    for (const [ts, xf, depth, len] of e.streaks) {
      const a = (t - ts) / life;
      if (a < 0 || a > 1) continue;
      // on the night side of the globe (left of the terminator), just inside the limb
      // (the globe shifts a touch with the pointer, as the shader's parallax does)
      const ox = pointer[0] * 0.06;
      const x = -Math.min(hw, 0.8) * (0.12 + 0.7 * xf);
      const limb = PLANET_Y + pointer[1] * 0.03 + Math.sqrt(PLANET_R * PLANET_R - (x - ox) * (x - ox));
      const p0 = [x, limb - depth];
      // all from one radiant, high on the right, so the shower reads as one
      const rx = hw * 1.3;
      const ry = 0.95;
      const dx = p0[0] - rx;
      const dy = p0[1] - ry;
      const dl = Math.hypot(dx, dy);
      const dir = [dx / dl, dy / dl];
      const L = len * Math.min(1, a * 2.5);
      const head = [p0[0] + dir[0] * len * 0.9 * a, p0[1] + dir[1] * len * 0.9 * a];
      this.a[0] = head[0];
      this.a[1] = head[1];
      this.a[2] = Math.max(L, 1e-3);
      this.a[3] = SD_METEORS;
      this.b[0] = 1;
      this.b[1] = Math.atan2(dir[1], dir[0]);
      this.b[3] = Math.pow(Math.sin(Math.PI * a), 1.5) * smooth(0.5, 0.8, night);
      this.c[3] = L + 0.01;
      return;
    }
  }

  /** Rz * Ry * Rx, column-major for uniformMatrix3fv. */
  private setRot(ax: number, ay: number, az: number): void {
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(az), sz = Math.sin(az);
    // rows of R = Rz Ry Rx
    const m = [
      [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
      [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
      [-sy, cy * sx, cy * cx],
    ];
    for (let col = 0; col < 3; col++) for (let row = 0; row < 3; row++) this.r[col * 3 + row] = m[row][col];
  }
}
