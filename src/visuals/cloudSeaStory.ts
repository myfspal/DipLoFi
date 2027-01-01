import { hashSeed } from './journey';
import { smooth } from './math';

/**
 * ABOVE THE WEATHER — the long-haul flight as a story.
 *
 * The longer a listener stays on this flight, the more of the trip unfolds:
 * the first four chapters inside one long study session, then one every hour or so, each lasting several
 * minutes and blending in and out over a minute or more. Chapters are parameter changes to the
 * existing cloud deck (three uniforms), never new geometry or march loops.
 *
 *   ~6-8 min     the deck thins and breaks over the sea: a coastline, surf,
 *                glints by day, a few harbour lights at night
 *   ~17-19 min   a weather front: a long wall of towering cloud crossing the
 *                track at a shallow angle, a saddle to fly through, then
 *                alongside for minutes, with a soft change of light
 *   ~27-29 min   a mountain range (some codes: an ice field) breaks through
 *   ~37-39 min   a long, faint dawn glow low on the horizon ahead, whatever
 *                the chosen time of day, as if flying into the morning
 * then the cycle continues every 30-55 min in a cable-code-seeded order with
 * fresh variants (side, openness, angle, height), never the same kind twice
 * in a row.
 *
 * Deck chapters are anchored to the world: when one begins it is placed just
 * beyond the draw distance ahead and approaches with the flight, so nothing
 * already on screen changes. With reduced motion the flight stands still, so
 * the chapter instead fades in place over ~1.5 minutes.
 *
 * Session time counts only while this world is on screen and the tab visible.
 *
 * Each deck kind's code lives in its own build of the world's program (CS_STORY =
 * kind, CS_LOW in Low Power, where chapters are pared down to cost little;
 * the far dawn is only a tint, carried by the plain build),
 * compiled a couple of minutes before it is needed (in the background where
 * the browser allows) and used only while that chapter is on: between chapters
 * the flight runs the plain program, at exactly its usual cost.
 */

const MIN = 60;
const LEAD = 48; // cells ahead of the camera where a chapter is anchored (draw distance is 46)
const RAMP = 16; // cells over which a deck chapter blends in and out (~80 s at cruise); matches the shader
const CELLS_PER_SEC = 0.2; // cruise speed (journey.advance), converts a chapter's minutes to distance
const FRONT_CROSS = 30; // cells into a front chapter where the wall crosses the track (matches the shader)
const PREP = 150; // seconds before a chapter when its program build starts

export interface CloudSeaStoryProgram {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

/** 1 sea, 2 front, 3 range, 4 dawn */
interface Chapter {
  kind: number;
  start: number;
  dur: number;
  v: [number, number, number];
}

function rng(seed: number): () => number {
  let s = seed >>> 0 || 0x2545f491;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


export class CloudSeaStory {
  /** Every kind of chapter (coast, front, mountains, dawn) has been flown through this visit. Called once. */
  onAllSeen: (() => void) | null = null;
  private readonly flown = new Set<number>();
  /** Seconds this flight has been on screen. */
  sessionSec = 0;
  readonly a = new Float32Array(4); // window start z, end z (cells ahead), lateral shift, global weight
  readonly b = new Float32Array(4); // kind, variant x, variant y, light change at the camera
  readonly c = new Float32Array(4); // dawn weight, dawn hue, front-crossing haze, variant z
  private seed = '';
  private list: Chapter[] = [];
  private idx = 0;
  private act = -1; // session second the current chapter began (-1: between chapters)
  private zS = 0;
  private zE = 0;
  private z0 = 0;
  private glob = 0;
  private lastMs = -1;
  /** A chapter build of the program is wanted now (a chapter is on or close). */
  need = false;
  /** The build wanted is not in yet: it still has to start, or is under way. */
  get unbuilt(): boolean { return this.need && !this.failed && !this.progs.has(this.want); }
  private want = 0; // build key wanted: kind, + 8 in Low Power
  private progs = new Map<number, CloudSeaStoryProgram>();
  private building: WebGLProgram | null = null;
  private buildKey = 0;
  private failed = false;

  /**
   * The chapter's build of the world's program while it is wanted, else null
   * (the plain one is used). Starts its compile and returns null until it has
   * finished, without waiting on it where the browser can say. After a Low
   * Power switch mid-chapter the other build carries on until the new one is in.
   */
  program(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: () => string, names: readonly string[]): CloudSeaStoryProgram | null {
    if (!this.need || this.failed) return null;
    const ready = this.progs.get(this.want);
    if (ready) return ready;
    const other = this.progs.get(this.want ^ 8) ?? null;
    if (!this.building) {
      const prog = gl.createProgram();
      const vs = gl.createShader(gl.VERTEX_SHADER);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!prog || !vs || !fs) {
        this.failed = true;
        return null;
      }
      gl.shaderSource(vs, vsSrc);
      // the same program with one chapter kind's code switched on
      const defs = `#define CS_STORY ${this.want & 7}\n${this.want & 8 ? '#define CS_LOW\n' : ''}`;
      gl.shaderSource(fs, fsSrc().replace(/^(#version[^\n]*\n)/, `$1${defs}`));
      gl.compileShader(vs);
      gl.compileShader(fs);
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, 'a_position');
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      this.building = prog;
      this.buildKey = this.want;
      return other;
    }
    const ext = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
    if (ext && !gl.getProgramParameter(this.building, ext.COMPLETION_STATUS_KHR)) return other;
    const prog = this.building;
    this.building = null;
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) {
        console.warn('DipLoFi shader link error (cloudSea chapters):', gl.getProgramInfoLog(prog));
        this.failed = true; // the flight goes on without chapters
      }
      gl.deleteProgram(prog);
      return null;
    }
    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    for (const n of names) uniforms[n] = gl.getUniformLocation(prog, n);
    this.progs.set(this.buildKey, { program: prog, uniforms });
    return other; // the new build is in use from the next frame
  }

  /** The GL context was lost: chapter builds are rebuilt when next wanted. */
  drop(): void {
    this.progs.clear();
    this.building = null;
    this.failed = false;
  }

  private chapter(i: number): Chapter {
    while (this.list.length <= i) {
      const n = this.list.length;
      const r = rng(hashSeed(`${this.seed}:flight:${n}`));
      let kind: number;
      let start: number;
      let dur: number;
      if (n < 4) {
        kind = n + 1;
        start = [6, 17, 27, 37][n] * MIN + r() * 2 * MIN; // all four inside a 45-minute session, never overlapping
        dur = (kind === 4 ? 14 + r() * 8 : 5.5 + r() * 2) * MIN;
      } else {
        // later cycles: a seeded order of the four kinds, never twice in a row
        const prev = this.list[n - 1];
        const cyc = rng(hashSeed(`${this.seed}:cycle:${n >> 2}`));
        const order = [1, 2, 3, 4];
        for (let k = 3; k > 0; k--) {
          const j = Math.floor(cyc() * (k + 1));
          [order[k], order[j]] = [order[j], order[k]];
        }
        kind = order[n & 3];
        if (kind === prev.kind) kind = order[(n + 1) & 3];
        start = prev.start + prev.dur + (30 + r() * 25) * MIN;
        dur = (kind === 4 ? 18 + r() * 14 : 5.5 + r() * 3) * MIN;
      }
      const s = r() < 0.5 ? -1 : 1;
      let v: [number, number, number];
      if (kind === 1) v = [s * (5 + r() * 4), 0.6 + r() * 0.08, (r() - 0.5) * 0.14]; // coast offset, openness, coast angle
      else if (kind === 2) v = [(r() < 0.65 ? 1 : -1) * (4 + r() * 2), 1.45 + r() * 0.3, 0]; // side (+: sun side) * distance, wall height
      else if (kind === 3) v = [(r() - 0.5) * 2, 0.95 + r() * 0.3, r() < 0.55 ? 0.6 + r() * 0.4 : 0]; // side bias, height, ice field
      else v = [r(), 0, 0]; // dawn hue
      this.list.push({ kind, start, dur, v });
    }
    return this.list[i];
  }

  private through(kind: number): void {
    const had = this.flown.size;
    this.flown.add(kind);
    if (had === 3 && this.flown.size === 4) this.onAllSeen?.();
  }

  /** Once per frame while the flight is on screen. */
  update(nowMs: number, cloudZ: number, reduced: boolean, seed: string, seedF1: number, lowPower = false): void {
    const dt = this.lastMs < 0 ? 0 : Math.min(0.5, Math.max(0, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;
    this.sessionSec += dt;
    if (seed !== this.seed) {
      // a new cable code is a new flight plan (the change happens behind the world cross-fade)
      this.seed = seed;
      this.list = [];
      this.idx = 0;
      this.act = -1;
      this.glob = 0;
      while (this.sessionSec > this.chapter(this.idx).start + this.chapter(this.idx).dur) this.idx++;
    }
    if (this.act < 0) {
      let ch = this.chapter(this.idx);
      while (this.sessionSec > ch.start + ch.dur) ch = this.chapter(++this.idx); // only after a jump in time
      this.want = ch.kind + (lowPower ? 8 : 0);
      this.need = !this.failed && ch.kind !== 4 && this.sessionSec > ch.start - PREP;
      // a chapter begins once its build is ready (it was started PREP seconds ahead; the far dawn needs none)
      if (this.sessionSec >= ch.start && (ch.kind === 4 || this.progs.has(this.want))) {
        this.act = this.sessionSec;
        this.z0 = cloudZ;
        this.zS = cloudZ + LEAD;
        this.zE = this.zS + ch.dur * CELLS_PER_SEC;
      }
    }
    this.a.set([1e4, 1e4, 0, 0]);
    this.b.fill(0);
    this.c.fill(0);
    if (this.act < 0) return;
    this.want = this.chapter(this.idx).kind + (lowPower ? 8 : 0);
    this.need = (this.want & 7) !== 4;

    const ch = this.chapter(this.idx);
    const t = this.sessionSec - this.act;
    if (ch.kind === 4) {
      this.c[0] = smooth(0, 6 * MIN, t) * smooth(ch.dur, ch.dur - 7 * MIN, t);
      this.c[1] = ch.v[0];
      if (t > 7 * MIN) this.through(4); // the glow is full: no need to sit out the slow fade
      if (t > ch.dur) {
        this.act = -1;
        this.idx++;
      }
      return;
    }
    const inTime = t < ch.dur;
    const k = dt <= 0 ? 0 : 1 - Math.exp(-dt / 35);
    this.glob += ((reduced && inTime ? 1 : 0) - this.glob) * k;
    const relS = this.zS - cloudZ;
    const relE = this.zE - cloudZ;
    const passed = relE + RAMP < -12; // well behind, even for a phone turned toward the sun
    const unseen = relS > 46;
    if (this.glob < 0.002 && (passed || (unseen && !inTime))) {
      this.through(ch.kind);
      this.act = -1;
      this.idx++;
      this.glob = 0;
      return;
    }
    const wCam = Math.max(smooth(relS, relS + RAMP, 4) * smooth(relE + RAMP, relE, 4), this.glob);
    this.a.set([relS, relE, 0.045 * (cloudZ - this.z0), this.glob]);
    let v0 = ch.v[0];
    let light = 0;
    if (ch.kind === 2) {
      const sunSide = seedF1 < 0.5 ? -1 : 1; // the sun's side of the track (journey.cloudSea azimuth)
      const towardSun = v0 > 0;
      v0 = Math.abs(v0) * (towardSun ? sunSide : -sunSide);
      light = wCam * (towardSun ? 1 : -0.35); // in the wall's shade, or lit by it
      const dc = (-relS - FRONT_CROSS) / 7;
      this.c[2] = Math.exp(-dc * dc) * (1 - this.glob);
    }
    this.b.set([ch.kind, v0, ch.v[1], light]);
    this.c[3] = ch.v[2];
  }
}
