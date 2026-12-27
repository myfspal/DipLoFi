/**
 * Rain Corridor: the flight turns corners.
 *
 * The first corner comes about two minutes into the flight, then one every four to six. A crossroads is
 * laid down far ahead, beyond the last drawn block, so it never pops open: four blocks of open boulevard
 * crossing the avenue from one end of the city to the other. The camera eases to the middle of the
 * avenue, banks round a quarter circle into the boulevard, and flies on down it. The boulevard is then
 * the new avenue.
 *
 * The shader always draws the city in its own corridor frame (travel along +z, the avenue at
 * |x| < 2), so when the turn is done the frame is swapped for the boulevard's. Towers are hashed by
 * their global block (A * local + T, u_rcFA and u_cell.zw), so every tower in sight stands exactly
 * where it stood; things laid along the old avenue (signs on the old front row, bridges, the
 * embassy) are held back near the start of the new one (u_rcTurn), so nothing appears out of
 * nowhere, and the renderer dissolves the frame across the swap for what is left (a sign's colour,
 * a lit window). Under reduced motion the flight never travels, so it never turns.
 */

const R = 2; // the turn's radius in blocks: from the middle of the avenue to the middle of the boulevard
const ARC = (Math.PI / 2) * R;
const LAY = 52; // blocks ahead where the crossroads is laid: beyond the last drawn block (46)
const EASE = 10; // blocks over which the camera's sway eases out before the turn and back in after it
const SETTLE = 48; // blocks after a turn with no bridges, embassy or blade signs on the new avenue
const SIDE_HOLD = 8; // side avenues kept closed this far either side of the crossroads
const FAR = 1e9; // "none": far beyond any row the corridor uses (rows run to 2^20)

export interface RcPose {
  /** local camera block and fraction along the corridor (for u_cell.y / u_frac.y) */
  z: number;
  /** camera x in the corridor (sway, or the turn's arc) */
  x: number;
  /** how far the sway is let in, 0..1 */
  swayK: number;
  /** the camera's yaw off the corridor (radians, + to the right) during a turn */
  yaw: number;
}

export class RcTurns {
  /** local -> global block transform: a 2x2 integer rotation and a translation */
  readonly A = new Int32Array([1, 0, 0, 1]);
  readonly T = new Int32Array(2);
  /** the corridor's heading in the city, radians (the sun and moon keep their place in the sky) */
  heading = 0;
  /** (boulevard centre row, -, settle end row, side-avenue hold end row), in local rows */
  private bZ = FAR;
  private dir = 1;
  private settleEnd = -FAR;
  private sideEnd = -FAR;
  private zBase = 0;
  private lane = 0;
  private nextAt = 0;
  private count = 0;
  private rnd: () => number = Math.random;
  private swapDue = false;
  private lastZ = NaN;
  /** blocks travelled along the arc past its end, carried into the new frame */
  private over = 0;

  /** A new cable code: back to the straight avenue it always was. */
  reset(zBase: number, lane: number, rnd: () => number, cityZ: number): void {
    this.A.set([1, 0, 0, 1]);
    this.T[0] = 0;
    this.T[1] = 0;
    this.heading = 0;
    this.bZ = FAR;
    this.settleEnd = -FAR;
    this.sideEnd = -FAR;
    this.zBase = zBase;
    this.lane = lane;
    this.rnd = rnd;
    this.count = 0;
    this.swapDue = false;
    this.lastZ = NaN;
    this.nextAt = cityZ + rnd() * 25; // laid almost at once, and reached a minute and a half to two minutes in
  }

  /** Where the camera is this frame, for travel `cityZ` (blocks flown since the page opened). */
  pose(cityZ: number, hold: boolean): RcPose {
    let z = cityZ + this.zBase;
    // a jump (the test hook, a long stall): any turn under way is simply finished
    if (Number.isFinite(this.lastZ) && Math.abs(z - this.lastZ) > 8 && this.bZ < FAR / 2 && z > this.bZ - R) this.swapDue = true;
    this.lastZ = z;
    if (this.bZ > FAR / 2 && cityZ >= this.nextAt && !hold) this.plan(z);
    let swayK = Math.min(1, Math.max(0, (z - (this.settleEnd - SETTLE)) / EASE));
    if (this.bZ > FAR / 2) return { z, x: 0, swayK, yaw: 0 };
    const s = z - (this.bZ - R);
    swayK = Math.min(swayK, Math.min(1, Math.max(0, -s / EASE)));
    if (s <= 0) return { z, x: 0, swayK, yaw: 0 };
    const sa = Math.min(s, ARC);
    if (s >= ARC) {
      this.swapDue = true;
      this.over = s - ARC;
    }
    const phi = sa / R;
    // eased in and out along the arc, so the yaw never starts or stops with a jolt
    const e = phi / (Math.PI / 2);
    const ph = (Math.PI / 2) * e * e * (3 - 2 * e);
    return { z: this.bZ - R + R * Math.sin(ph), x: this.dir * R * (1 - Math.cos(ph)), swayK: 0, yaw: this.dir * ph };
  }

  /** The first row of the avenue the next turn leads into (the boulevard's traffic is drawn in its frame). */
  get nextC(): number { return 300000 + (this.count % 2) * 200000; }
  /** The way the planned turn goes: +1 right, -1 left. */
  get turnDir(): number { return this.dir; }

  /** A turn is laid down ahead, or under way. */
  get planned(): boolean { return this.bZ < FAR / 2; }

  /** The avenue belongs to a turn: one is planned, or was made so lately that the camera is still settling. No encounter begins. */
  get busy(): boolean { return this.planned || this.lastZ < this.settleEnd - SETTLE + EASE; }

  /** True when the turn is done and the frame should be swapped after this frame is drawn. */
  get due(): boolean { return this.swapDue; }

  /** Swap to the boulevard's frame. `cityZ` as for pose(). */
  commit(cityZ: number): void {
    if (!this.swapDue) return;
    this.swapDue = false;
    const d = this.dir;
    const Z = this.bZ;
    const L = this.lane;
    const C = this.nextC;
    // local cells, old (xo, zo) from new (xn, zn), with xn/xo including the lane offset L:
    //   right (d = +1): zo = Z - 1 - (xn - L), xo - L = zn - C
    //   left  (d = -1): zo = (xn - L) + Z,     xo - L = C - 1 - zn
    const M = d > 0 ? [0, 1, -1, 0] : [0, -1, 1, 0];
    const V = d > 0 ? [L - C, Z - 1 + L] : [C - 1 + L, Z - L];
    const [a, b, c, e] = this.A;
    this.T[0] = a * V[0] + b * V[1] + this.T[0];
    this.T[1] = c * V[0] + e * V[1] + this.T[1];
    this.A.set([a * M[0] + b * M[2], a * M[1] + b * M[3], c * M[0] + e * M[2], c * M[1] + e * M[3]]);
    this.heading += d * (Math.PI / 2);
    // the camera stands at x = d * R on row Z: in the new frame, x' = 0 and z' = C + R (+ what it flew past)
    const zNew = C + R + this.over;
    this.zBase = zNew - cityZ;
    this.lastZ = zNew;
    this.settleEnd = zNew + SETTLE;
    this.sideEnd = zNew + SIDE_HOLD + 2;
    this.bZ = FAR;
    this.count++;
    this.nextAt = cityZ + 70 + this.rnd() * 80; // the next is laid 2-4 minutes on, and takes about 90 s to reach
  }

  /** u_rcTurn for the local camera block zc: boulevard centre, side hold, settle end, side-avenue end (rows from the camera block). */
  uniform(zc: number, out: Float32Array): void {
    out[0] = this.bZ > FAR / 2 ? FAR : this.bZ - zc;
    out[1] = SIDE_HOLD;
    out[2] = this.settleEnd < -FAR / 2 ? -FAR : this.settleEnd - zc;
    out[3] = this.sideEnd < -FAR / 2 ? -FAR : this.sideEnd - zc;
  }

  private plan(z: number): void {
    let Z = Math.floor(z) + LAY;
    // keep the boulevard clear of a skybridge's row (17k + 8), so no deck is left hanging over it
    for (let i = 0; i < 17; i++) {
      let clash = false;
      for (let r = Z - 3; r <= Z + 2; r++) if ((((r % 17) + 17) % 17) === 8) clash = true;
      if (!clash) break;
      Z++;
    }
    this.bZ = Z;
    this.dir = this.rnd() < 0.5 ? -1 : 1;
  }
}
