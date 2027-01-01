/**
 * 8-Bit Woods: the courier on foot.
 *
 * A small hooded courier (satchel strap, ochre diplomatic pouch with a wax seal) walks the
 * path a third of the way in. The world scrolls past, so they stay put on screen while
 * their legs keep time with the ground. When a focus sprint completes, or a break is
 * running, the walk eases to a stop at the next waystone: they sit by it with a tiny
 * campfire, then get up and walk on. At night they carry a small lantern.
 *
 * Everything here is CPU-side: it picks the sprite frame (bit-packed rows, 3 bits a pixel),
 * finds the waystone to stop at (the shader's own integer hash, mirrored exactly), and sets
 * the walking pace the journey applies to the forest's scroll.
 */
import { FOREST_LAYERS } from './glsl/layers';
import { EXTRA_FRAMES, PfEncounters } from './pfEncounter';
export { PfNote } from './pfNote'; // the woods' 8-Bit Quest box, in this chunk with the encounters
import { hashI, smooth } from './math';

// 10x13 frames, bottom row first, 3 bits per pixel (bit 3x = column x, facing right).
// 1 boots/outline, 2 cloak, 3 cloak light, 4 skin, 5 strap, 6 pouch, 7 wax seal.
const FRAME_WALK_A = [18874440, 262720, 38347912, 575219184, 592008624, 55223424, 58008704, 11084800, 9511936, 3220480, 38347776, 4792320, 0];
const FRAME_WALK_B = [299008, 36864, 599040, 42542216, 323560944, 325670320, 40543360, 41231488, 11084800, 9511936, 3220480, 38347776, 4792320];
const FRAME_WALK_C = [18874440, 262720, 38347912, 310978032, 308893104, 40543360, 41231488, 11084800, 9511936, 3220480, 38347776, 4792320, 0];
const FRAME_STAND = [2363904, 266752, 42542216, 323560944, 325670320, 40543360, 41231488, 11084800, 9511936, 3220480, 38347776, 4792320, 0];
const FRAME_CROUCH = [19141120, 19145728, 38347912, 340338160, 325670320, 41231488, 11084800, 9511936, 3220480, 38347776, 4792320, 0, 0];
const FRAME_SIT = [19211392, 38347912, 4793840, 594879920, 61416576, 9511936, 3220480, 38347776, 4792320, 0, 0, 0, 0];

type Pose = string; // the frames below, plus the encounter poses (pfEncounter.ts)
const FRAMES: Record<Pose, number[]> = {
  walkA: FRAME_WALK_A, walkB: FRAME_WALK_B, walkC: FRAME_WALK_C,
  stand: FRAME_STAND, crouch: FRAME_CROUCH, sit: FRAME_SIT,
  ...EXTRA_FRAMES,
};
/** Where the lantern hangs (sprite column, row from the bottom of its 1x2 body); encounter poses keep it at the belt. */
const LANTERN: Record<Pose, [number, number]> = {
  walkA: [9, 2], walkB: [7, 2], walkC: [7, 2], stand: [8, 2], crouch: [-1, 0], sit: [-1, 0], none: [-1, 0],
};

const CELLS = 0x100000; // the journey's lattice wrap (2^20 cells)
const BRAKE = 0.35; // journey units of easing before the stop (~4 s at walking pace)
const STONE_DX = -7; // the waystone ends up just behind the courier's left shoulder
const FIRE_DX = 11; // campfire, a few pixels ahead of them on the path
const STRIDE_PX = 5; // ground pixels per walk frame (feet keep time with the path)
const REST_SEC = 25; // a rest after a sprint, unless a break keeps them longer

/** The shader's exact integer hash (hashU(uint(a) * 0x9E3779B1U + 0x632BE5ABU)). */


/** CSS px the dock and the caption cover at the bottom (three caption lines on portrait screens, two on landscape), and the gap kept above them. */
const PF_COVER_PORTRAIT = 238;
const PF_COVER_LANDSCAPE = 162;
const PF_COVER_MARGIN = 14;
const PF_BROOK_CLEAR = 30;

export class PfTraveller {
  /** Set from the timer: a break is running. */
  breakOn = false;
  /** sprite's left column and foot row (virtual px), campfire centre column, fire strength */
  readonly trav = new Float32Array(4);
  /** pouch glint, flame frame, campfire logs, lantern pixel (column + 1 + 16 * row) */
  readonly travB = new Float32Array(4);
  /** Current frame, bottom row first: (3-bit pixels, outline mask) for 14 rows. */
  readonly rows = new Int32Array(28);
  /** Encounters on the road (border posts, ferries, sheep...). */
  readonly enc = new PfEncounters();
  /** Screen height in CSS px (set by the renderer): the dock and caption are a fixed size in CSS px. */
  viewH = 0;
  /** How far the world is lifted (fraction of the screen height), read by the shader as u_pfLift. */
  lift = 0.115;
  private night = 0;
  private rain = false;
  private low = false;
  private deferRest = false; // a rest asked for during an encounter: taken once it is over

  private state: 'walk' | 'brake' | 'rest' | 'rise' = 'walk';
  private t = 0; // seconds in the current state
  private clock = 0;
  private ramp = 1; // 0..1 walking ease after a rest
  private seenDone: number | null = null;
  private wasBreak = false;
  private restUntil = 0;
  private stoneId = -1;
  private fireAt = 0; // forestX where the campfire was lit
  private fire = 0;
  private logs = 0; // the campfire's logs: laid when they sit, left behind (and fading) when they go

  /** Sky and settings the encounters depend on (set each frame by the renderer). */
  setEnv(night: number, rain: boolean, low: boolean): void {
    this.night = night;
    this.rain = rain;
    this.low = low;
  }

  /**
   * Advance one frame; returns the walking pace (0..1) for the journey's scroll.
   * `ref` is [forestX, lane offset of the waystone layer], w/h the canvas size.
   */
  step(dt: number, ref: [number, number], w: number, h: number, sprintDoneAt: number, still: boolean): number {
    const [fx, lane] = ref;
    this.clock += dt;
    this.t += dt;

    // ---- Requests: a completed sprint (real signal) or a break starting ----
    let want = false;
    if (this.seenDone === null) this.seenDone = sprintDoneAt;
    if (sprintDoneAt !== this.seenDone) {
      this.seenDone = sprintDoneAt;
      want = performance.now() - sprintDoneAt < 60000; // not a sprint that ended while away in another world
    }
    if (this.breakOn && !this.wasBreak) want = true;
    this.wasBreak = this.breakOn;
    // an encounter is never interrupted: the rest waits until the courier walks on
    if (this.enc.busy) {
      if (want) this.deferRest = true;
      want = false;
    } else if (this.deferRest) {
      want = true;
      this.deferRest = false;
    }
    if (want && this.state === 'rest') this.restUntil = this.clock + REST_SEC;

    // ---- Screen geometry, as the shader derives it ----
    const pxS = Math.max(1, Math.floor(h / 164 + 0.5));
    const gx = w / pxS;
    const gy = h / pxS;
    const zoom = 0.7 + 0.3 * smooth(0.6, 1.3, gx / gy);
    const rowsW = gy * zoom;
    const L4 = FOREST_LAYERS[4];
    const L5 = FOREST_LAYERS[5];
    const k4 = L4.parallax * L4.freq;
    const p4 = Math.max(4, Math.floor(rowsW / L4.freq + 0.5));
    const p5 = Math.max(4, Math.floor(rowsW / L5.freq + 0.5));
    const cx = Math.floor(gx * 0.3);
    // waystone-layer coordinate under screen column c, for the journey at forestX x
    const coordAt = (x: number, c: number): number => x * k4 + lane + (c + 0.5 - gx * 0.5) / p4 + (0.5 * gx * L4.freq) / rowsW;
    const isStone = (id: number): boolean => {
      const m = ((id % CELLS) + CELLS) % CELLS;
      return hashI(Math.imul(m, 71) + 19) > 0.8 && hashI(Math.imul(m, 131) + 977) >= 0.01;
    };
    // forestX at which stone `id` stands at the resting spot
    const stopAt = (id: number): number => fx + (id + 0.5 - coordAt(fx, cx + STONE_DX)) / k4;
    const findStone = (): void => {
      const from = Math.ceil(coordAt(fx + BRAKE, cx + STONE_DX) - 0.5);
      this.stoneId = -1;
      for (let id = from; id < from + 400; id++) if (isStone(id)) { this.stoneId = id; break; }
    };

    if (want && (this.state === 'walk' || this.state === 'rise')) {
      if (still) this.enter('rest');
      else {
        findStone();
        this.enter(this.stoneId < 0 ? 'rest' : 'brake');
      }
    }

    // ---- Encounters: only while walking freely, never during a rest or a break ----
    // Lift the world so the courier's feet clear the player dock and the caption: they are a
    // fixed height in CSS px (taller on portrait, where the tuner sits above the buttons), so on short
    // or narrow screens they cover more of the picture. Never below the original lift.
    const cover = gx < gy ? PF_COVER_PORTRAIT : PF_COVER_LANDSCAPE;
    const need = this.viewH > 0 ? (cover + PF_COVER_MARGIN) / this.viewH : 0;
    // The world then sits a little higher, so the path is about a third of the way up, not in the bottom quarter (owner, Dec 2026);
    // less of that where the dock already lifted it a lot (short screens), so the treetops stay in view
    const base = Math.max(0.045, need - ((0.108 - 0.27) * zoom + 0.27));
    this.lift = Math.min(0.27, base + 0.07 * Math.max(0.35, Math.min(1, (0.24 - base) / 0.1)));
    // On a wide screen the caption lies beside the brook, not under it: up a little more, so the brook's traffic clears the words
    if (gx >= gy && this.viewH > 0) this.lift = Math.min(0.27, this.lift + PF_BROOK_CLEAR / this.viewH);
    const foot = Math.floor(((0.108 - 0.27) * zoom + 0.27 + this.lift) * gy);
    const walking = this.state === 'walk' && this.ramp >= 1 && !this.breakOn && !want;
    const ctl = this.enc.update(dt, fx, p5, cx - 5, foot, walking, still, { night: this.night, rain: this.rain, low: this.low, rows: rowsW, right: Math.ceil(gx) - (cx - 5), left: cx - 5 });

    // ---- Pace ----
    let pace = smooth(0, 1, this.ramp);
    if (this.state === 'brake') {
      let rem = stopAt(this.stoneId) - fx;
      if (rem < -0.02 || rem > BRAKE * 30) { findStone(); rem = this.stoneId < 0 ? 0 : stopAt(this.stoneId) - fx; }
      if (still || rem <= 0.0008) {
        this.enter('rest');
        pace = 0;
      } else {
        pace = Math.min(pace, Math.max(0.035, Math.sqrt(smooth(0, 1, rem / BRAKE))));
        this.ramp = Math.min(1, this.ramp + dt / 4);
      }
    } else if (this.state === 'rest') {
      pace = 0;
      this.ramp = 0;
      if (this.t > 1.2) this.logs = Math.min(1, this.logs + dt / 0.5);
      if (this.t > 1.6) this.fire += (1 - this.fire) * Math.min(1, dt / 1.6);
      if (this.clock > this.restUntil && !this.breakOn) this.enter('rise');
    } else {
      if (this.state === 'rise' && this.t > 1.2) this.ramp = Math.min(1, this.ramp + dt / 4);
      if (this.state === 'rise' && this.ramp >= 1) this.enter('walk');
      pace = smooth(0, 1, this.ramp);
      this.fire *= Math.exp(-dt / 0.8); // put out as they get up
      this.logs *= Math.exp(-dt / 8);
    }

    if (ctl) pace = ctl.pace;

    // ---- Pose ----
    let pose: Pose;
    if (ctl && ctl.pose) pose = ctl.pose;
    else if (this.state === 'rest') pose = this.t < 0.5 ? 'stand' : this.t < 1.1 ? 'crouch' : 'sit';
    else if (this.state === 'rise' && this.t < 1.2) pose = this.t < 0.6 ? 'crouch' : 'stand';
    else if (still) pose = 'stand';
    else {
      const step = Math.floor((fx * L5.parallax * L5.freq * p5) / STRIDE_PX) & 3;
      pose = step === 0 ? 'walkA' : step === 2 ? 'walkC' : 'walkB';
      if (pace < 0.02 && this.state === 'brake') pose = 'stand';
    }
    const f = FRAMES[pose] ?? FRAME_STAND;
    // the soft outline: clear pixels (columns 0..10, rows 0..13) next to a set one
    const occ = (y: number): number => {
      if (y < 0 || y > 12) return 0;
      let m = 0;
      for (let x = 0; x < 10; x++) if ((f[y] >> (3 * x)) & 7) m |= 1 << x;
      return m;
    };
    for (let y = 0; y < 14; y++) {
      const o = occ(y);
      this.rows[2 * y] = y < 13 ? f[y] : 0;
      this.rows[2 * y + 1] = ((o << 1) | (o >> 1) | occ(y + 1) | occ(y - 1)) & ~o & 0x7ff;
    }

    // ---- Campfire: lit on the path where they sat, left behind as they walk on ----
    if (this.state === 'rest' && this.t < 0.1) this.fireAt = fx;
    const fireDx = FIRE_DX - (fx - this.fireAt) * L5.parallax * L5.freq * p5;
    if (this.state !== 'rest' && (fireDx < -cx - 30 || this.logs < 0.004)) this.fire = this.logs = 0;
    this.trav[0] = cx - 5;
    this.trav[1] = foot; // feet on the path, clear of the player dock
    this.trav[2] = cx + Math.floor(fireDx);
    this.trav[3] = this.fire;

    // ---- The pouch glints faintly while passing the embassy outpost ----
    const here = coordAt(fx, cx);
    let glint = 0;
    for (let id = Math.floor(here) - 1; id <= Math.floor(here) + 1; id++) {
      const m = ((id % CELLS) + CELLS) % CELLS;
      if (hashI(Math.imul(m, 131) + 977) < 0.01) glint = Math.max(glint, 1 - smooth(0.12, 0.55, Math.abs(here - id - 0.5)));
    }
    this.travB[0] = glint * (still ? 0.7 : 0.55 + 0.45 * Math.sin(this.clock * 1.3));
    this.travB[1] = still ? 0 : Math.floor(this.clock * 1.6) & 1;
    this.travB[2] = this.logs;
    const lan = LANTERN[pose] ?? LANTERN.stand;
    this.travB[3] = lan[0] + 1 + 16 * lan[1];
    return pace;
  }

  private enter(s: 'walk' | 'brake' | 'rest' | 'rise'): void {
    this.state = s;
    this.t = 0;
    if (s === 'rest') this.restUntil = this.clock + REST_SEC;
  }
}
