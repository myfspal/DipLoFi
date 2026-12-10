import { TRAIN_LAYERS } from './glsl/nightTrain';

/**
 * Night Train: the train really stops when a focus sprint completes.
 *
 * On the completion signal a halt block far enough ahead (and still off-screen)
 * is chosen. The train runs on at line speed until it is within braking
 * distance, then brakes on a distance-based curve (gentle onset, the brake
 * eased off just before the stop, 9-15 s) so it comes to rest with the station
 * house framed in the window — centred on desktop, house + signal on a phone.
 * It stands ~25 s (or until the break ends, at most 3 min), the starting
 * signal fades from red to green, and the train pulls away over ~20 s.
 *
 * Everything moves through one speed factor that scales the whole journey, so
 * every parallax layer slows and stops together. Under prefers-reduced-motion
 * the scene never travels, so the halt instead fades in already framed (via a
 * halt-only offset), stays, and fades out: no added motion.
 */

const POLE_RATE = TRAIN_LAYERS[5].parallax * TRAIN_LAYERS[5].freq; // layer-5 cells per unit of train travel
const POLE_FREQ = TRAIN_LAYERS[5].freq; // layer-5 cells per screen-height unit across the window
const BRAKE_MIN = 9; // braking time from line speed: at least...
const BRAKE_MAX = 15; // ...and at most (beyond that the train runs on, then brakes)
const BRAKE_AREA = 1.837; // integral of 1 / brakeCurve over 0..1
const DWELL_SEC = 25;
const DWELL_MAX = 180;
const SIGNAL_SEC = 3.5; // red -> green crossfade
const SIGNAL_LEAD = 6; // signal starts to clear this long before departure
const DEPART_SEC = 22;
const FADE_SEC = 6; // reduced motion: halt fades in / out
const BLOCKS = 1 << 18; // the shader's block ids wrap with the 2^20 layer cells

/** Same integer hash as hashI() in glsl/common.ts. */
function hashI(a: number): number {
  let n = (Math.imul(a, 0x9e3779b1) + 0x632be5ab) >>> 0;
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d) >>> 0;
  n ^= n >>> 15;
  n = Math.imul(n, 0x846ca68b) >>> 0;
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

/** Speed (0..1) as a function of the remaining fraction of braking distance. */
const brakeCurve = (s: number) => Math.pow(Math.max(0, s * (2 - s)), 0.6);
const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

type Phase = 'idle' | 'approach' | 'rest' | 'depart';

export class NightTrainStop {
  /** Block id of the halt to call at (-1: none). */
  halt = -1;
  /** Halt opacity (reduced motion fades it in and out). */
  alpha = 1;
  /** Starting signal, 0 red .. 1 green (linear; the shader eases it). */
  signal = 1;
  /** Station life while standing: lamps lit early, chimney smoke (0..1). */
  life = 0;
  /** Halt-only offset in layer-5 cells (reduced motion: frames it without moving the scene). */
  shift = 0;
  /** Wall-clock end of a running break (ms), or null. */
  breakEndsAt: number | null = null;
  private phase: Phase = 'idle';
  private pending = false;
  private doneAt = 0;
  private lastPoles = NaN;
  private still = false;
  private clock = 0;
  private target = 0;
  private brakeLen = 1;
  private restAt = 0;
  private departAt = 0;
  private ramp = 1;

  /** A focus sprint just ran to its end. */
  sprintDone(): void {
    this.pending = true;
    this.doneAt = Date.now();
  }

  /** Smoke only when the scene may move. */
  smoke(reduced: boolean): number {
    return reduced ? 0 : this.life;
  }

  /**
   * Advance one frame. `poles` is the unwrapped layer-5 travel, `intensity`
   * the audio intensity the journey uses, `aspect` the canvas width / height.
   * Returns the journey speed factor (1 = line speed, 0 = standing).
   */
  update(dt: number, poles: number, intensity: number, aspect: number, reduced: boolean): number {
    this.clock += dt;
    const lineRate = 0.42 * (0.82 + 0.4 * intensity) * POLE_RATE; // layer-5 cells per second
    // a new cable code is a different line: whatever we were calling at is gone
    if (this.phase !== 'idle' && Math.abs(poles - this.lastPoles) > 4) this.cancel();
    this.lastPoles = poles;
    if (this.pending) {
      this.pending = false;
      // (a sprint that ended while the tab was hidden is not announced minutes later)
      const fresh = Date.now() - this.doneAt < 60000;
      if (fresh && (this.phase === 'idle' || this.phase === 'depart')) this.plan(poles, lineRate, aspect, reduced);
    }
    let speed = 1;
    let lifeTarget = 0;
    if (this.phase === 'approach') {
      const rem = this.target - poles;
      if (this.ramp < 1) this.ramp = smooth((this.clock - this.departAt) / DEPART_SEC); // re-planned while pulling away
      if (reduced) {
        this.arrive(); // travel froze mid-approach: stand where we are
        speed = 0;
      } else {
        speed = Math.min(this.ramp, rem < this.brakeLen ? brakeCurve(rem / this.brakeLen) : 1);
        const step = lineRate * dt;
        if (step > 0) speed = Math.min(speed, Math.max(0, rem) / step);
        if (rem <= 1e-5 || speed <= 0) {
          this.arrive();
          speed = 0;
        }
        if (speed < 0.4) lifeTarget = 1;
      }
    } else if (this.phase === 'rest') {
      speed = 0;
      lifeTarget = 1;
      if (this.still) this.alpha = Math.min(1, this.alpha + dt / FADE_SEC);
      let dwellEnd = this.restAt + DWELL_SEC;
      if (this.breakEndsAt !== null) {
        const until = this.clock + (this.breakEndsAt - Date.now()) / 1000;
        dwellEnd = Math.max(dwellEnd, Math.min(this.restAt + DWELL_MAX, until));
      }
      if (this.clock >= dwellEnd - SIGNAL_LEAD && this.alpha >= 1) this.signal = Math.min(1, this.signal + dt / SIGNAL_SEC);
      if (this.clock >= dwellEnd && this.signal >= 1) {
        this.phase = 'depart';
        this.departAt = this.clock;
        this.ramp = 0;
      }
    } else if (this.phase === 'depart') {
      const k = (this.clock - this.departAt) / DEPART_SEC;
      this.ramp = smooth(k);
      speed = this.ramp;
      if (this.still) {
        this.alpha = Math.max(0, 1 - (this.clock - this.departAt) / FADE_SEC);
        if (this.alpha <= 0) {
          this.halt = -1;
          this.shift = 0;
        }
      }
      if (k >= 1) {
        this.phase = 'idle';
        this.ramp = 1;
        this.alpha = 1;
      }
    }
    this.life = lifeTarget > this.life ? Math.min(lifeTarget, this.life + dt / 5) : Math.max(lifeTarget, this.life - dt / 7);
    return speed;
  }

  private cancel(): void {
    this.phase = 'idle';
    this.halt = -1;
    this.shift = 0;
    this.alpha = 1;
    this.ramp = 1;
    this.signal = 1;
  }

  private arrive(): void {
    this.phase = 'rest';
    this.restAt = this.clock;
  }

  /** Where the house centre should stand on screen (screen-height units from the centre). */
  private frameX(aspect: number, house: number): number {
    const half = aspect / 2;
    const lo = -half + 0.17; // house's left wall inside the window
    const hi = half - 0.29; // starting signal inside the window
    const centred = house - 0.835; // whole platform centred
    return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, centred));
  }

  /** Layer-5 travel at which block B's house stands framed. */
  private stopAt(B: number, aspect: number): number {
    const blk = ((B % BLOCKS) + BLOCKS) % BLOCKS;
    const house = 0.62 + hashI(blk * 13 + 6) * 0.25 + 0.15; // matches b0 + bw / 2 in the shader
    return 4 * B + POLE_FREQ * (house - this.frameX(aspect, house));
  }

  private plan(poles: number, lineRate: number, aspect: number, reduced: boolean): void {
    const b0 = Math.floor(poles / 4);
    let B = b0 + 1;
    this.still = reduced;
    this.signal = 0;
    if (reduced) {
      // nearest block, drawn framed through a halt-only offset; it fades in
      for (let b = b0 - 1; b <= b0 + 2; b++) if (Math.abs(this.stopAt(b, aspect) - poles) < Math.abs(this.stopAt(B, aspect) - poles)) B = b;
      this.shift = this.stopAt(B, aspect) - poles;
      this.alpha = 0;
      this.ramp = 0;
      this.halt = ((B % BLOCKS) + BLOCKS) % BLOCKS;
      this.arrive();
      return;
    }
    // first block that is still beyond the right edge and far enough to brake for
    const edge = (aspect / 2 + 0.06) * POLE_FREQ;
    for (; B < b0 + 40; B++) {
      const offscreen = 4 * B + 0.1 * POLE_FREQ - poles > edge;
      if (offscreen && this.stopAt(B, aspect) - poles >= (lineRate * BRAKE_MIN) / BRAKE_AREA) break;
    }
    this.target = this.stopAt(B, aspect);
    this.brakeLen = Math.min(this.target - poles, (lineRate * BRAKE_MAX) / BRAKE_AREA);
    this.shift = 0;
    this.alpha = 1;
    this.halt = ((B % BLOCKS) + BLOCKS) % BLOCKS;
    this.phase = 'approach';
  }
}
