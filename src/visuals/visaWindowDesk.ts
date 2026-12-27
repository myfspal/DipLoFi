import { VW_LINE, visaWindowButton, visaWindowCup, vwLay } from './glsl/visaLayout';

/**
 * Visa Window: everything that happens over time at the interview window.
 *
 * The queue. Up to five figures stand in line along the rope and one at the
 * window. Every minute or so the one at the window is done and walks back out
 * through the door, the display ticks up one number, and after a breath the
 * head of the line steps forward while the others close up one place, each a
 * little after the one in front. New arrivals come in through the door. How
 * many wait depends on the hour: a full line by day, a couple at dusk, and at
 * midnight the section is closed and the room stands empty.
 *
 * A completed focus sprint moves the display on by several numbers and leaves
 * the line shorter for a few minutes: the work got done while you were busy.
 *
 * The red button. It is never pressed by the scene. A click or tap on it dips
 * it softly and hands the caller one dry line for a toast. The coffee cup works
 * the same way: a click sends up a puff of steam (not under reduced motion)
 * and raises a coffee toast.
 *
 * The tray. When someone reaches the window, their passport and form slide
 * through the slot into the tray, and back out again when they leave.
 *
 * Under prefers-reduced-motion nobody walks: the line holds still, the number
 * still changes on a completed sprint (a cross-fade, not motion).
 */

const SLOTS = 5; // places in the line (slot 0 is the window itself)
const WALK = 0.5; // metres per second
const MAX_FIGS = 7;

/** Dry one-liners for the button, in the voice of the dispatch line. */
export const VISA_BUTTON_LINES = [
  'Consular section reminder: the red button is decorative. The coffee does the real work.',
  'Button pressed. Nothing filed, nothing changed. The coffee remains the senior officer present.',
  'For the record: that button is not connected to anything. Patience is.',
  'Duty note: the button is for morale. The line moves at the speed of kindness and caffeine.',
  'No action required, and none taken. Sip the coffee; call the next number when ready.',
  'The button thanks you for your interest. Whoever is at the window gets your full attention first.',
];

/** Dry coffee toasts for the cup. Drafts, for the owner to approve. */
export const VISA_CUP_LINES = [
  'A toast to the coffee: cleared for every post, no waiver required.',
  'To the coffee pot in the consular section, which has never once asked for a supporting document.',
  'Cheers. The coffee is the only thing in this building approved on the first submission.',
  'Raise the mug: it outlasted three section chiefs and an ordered departure.',
  'To fresh coffee and short lines. We can only guarantee the coffee.',
  'Diplomatic Security loves the coffee mug: no leaks.',
  'Bring the coffee during the evacuation drill.',
];

interface Person {
  id: number;
  /** where along the way in from the door (metres from the window) they started this move, and are headed */
  from: number;
  to: number;
  /** seconds into the move, its length, and a wait before it starts */
  t: number;
  dur: number;
  wait: number;
  slot: number; // 0 window, 1..SLOTS line
  leaving: boolean; // on the way out from the window (walks the other path)
  quit: boolean; // gave up their place: walking back to the door
  alpha: number;
  gone: boolean; // fading out where they stand
  courier?: boolean; // the very rare one: the 8-Bit Woods courier, queuing for a visa like anyone else
  left?: boolean; // the courier, seen from the side: which way they last walked
}

type Phase = 'serving' | 'gap' | 'called' | 'stepping';

const ease = (u: number): number => {
  const c = Math.max(0, Math.min(1, u));
  return c * c * c * (c * (c * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class VisaWindowDesk {
  readonly a = new Float32Array(4);
  readonly b = new Float32Array(4);
  readonly c = new Float32Array(4);
  readonly d = new Float32Array(4);
  readonly figs = new Float32Array(MAX_FIGS * 4);
  /** Called with a line for the toast when the listener presses the button or clicks the cup. */
  onButton: ((line: string) => void) | null = null;
  /** Called once when the rare courier reaches the window (encounters.ts: rare:visaCourier). */
  onSeen: ((id: string) => void) | null = null;
  /** The next one through the door is the courier (armed by the rare roll at load). */
  courierArmed = false;

  private people: Person[] = [];
  private nextId = Math.floor(Math.random() * 40);
  private phase: Phase = 'serving';
  private timer = 0;
  private stillCourierSec = 0;
  private arriveIn = 0;
  private num = 24 + Math.floor(Math.random() * 150);
  private numOld = this.num;
  private numMix = 1;
  private seats = -1;
  private steam = 0.5;
  private warmth = 0.5;
  private rain = 0;
  private mist = 0;
  private glowAt = -1e9; // seconds on this desk's clock when a sprint last completed
  private clock = 0;
  private wasClosed = false;
  private idleSec = 1e9; // seconds since the scene was last on screen
  private press = 0;
  private pressHold = 0;
  private lastPressMs = -1e9;
  private lineBag: number[] = [];
  private cupBag: number[] = [];
  private lastCupMs = -1e9;
  private tray = 0; // the passport and form: 0 through the slot, 1 in the tray
  private puff = 0; // the cup's extra puff of steam, 1 when clicked
  private motion = 1;
  private hour = 0;
  private hourAt = -1e9;
  private lay = 1;
  private active: () => boolean = () => false;

  /** Listen for presses on the button; `active` says whether this scene is the one on screen. */
  attach(active: () => boolean): void {
    this.active = active;
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
  }

  detach(): void {
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.dropHover();
  }

  /** A focus sprint ran to its end. */
  sprintDone(): void {
    this.numOld = this.num;
    this.num = (this.num + 6 + Math.floor(Math.random() * 6)) % 1000;
    this.numMix = 0;
    this.glowAt = this.clock;
  }

  /** The scene is not on screen this frame. */
  rest(dt: number): void {
    this.idleSec += dt;
    this.dropHover();
  }

  /** The hand cursor belongs to the button: give it back once the scene is gone (it was left by keyboard). */
  private dropHover(): void {
    if (!this.hovering) return;
    this.hovering = false;
    document.documentElement.style.cursor = '';
  }

  /**
   * Advance one frame. `dt` is real seconds, `motion` 0 under reduced motion;
   * `night` is the sky's night factor (0 day .. 1 midnight).
   */
  update(dt: number, motion: number, night: number, weather: string, energy: number, intensity: number, aspect: number): void {
    this.lay = vwLay(aspect);
    const closed = night > 0.86;
    const sinceSprint = this.clock - this.glowAt;
    const want = closed ? 0 : night < 0.08 ? 5 : night < 0.3 ? 3 : 1;
    const lull = sinceSprint >= 0 && sinceSprint < 240; // after a sprint nobody new joins for a while

    if (this.idleSec > 20 || this.seats < 0) this.populate(want, closed);
    this.idleSec = 0;
    this.clock += dt;

    // slow followers
    const k = (tau: number): number => 1 - Math.exp(-dt / tau);
    const seatsWant = closed ? 0 : lerp(0.55, 0.14, Math.max(0, Math.min(1, (night - 0.05) / 0.45))) * (lull ? 0.6 : 1);
    this.seats = this.seats < 0 ? seatsWant : this.seats + (seatsWant - this.seats) * k(1.6);
    this.steam += ((motion ? energy : 0.5) - this.steam) * k(2.5);
    this.warmth += (intensity - this.warmth) * k(3);
    this.rain += ((weather === 'rain' ? 1 : 0) - this.rain) * k(1.2);
    this.mist += ((weather === 'mist' ? 1 : 0) - this.mist) * k(1.2);
    this.numMix = Math.min(1, this.numMix + dt / 2.2);
    const now = performance.now();
    if (now - this.hourAt > 1000) {
      this.hourAt = now;
      const d = new Date();
      this.hour = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    }
    if (this.pressHold > 0) this.pressHold -= dt;
    const pressWant = this.pressHold > 0 ? 1 : 0;
    this.press += (pressWant - this.press) * k(pressWant > this.press ? 0.09 : 0.36);

    this.choreograph(dt * motion, dt, want, closed, lull);

    // the papers come through when someone reaches the window, and go back with them
    this.motion = motion;
    const win = this.people.find((p) => !p.leaving && !p.gone && !p.quit && p.slot === 0 && p.wait <= 0 && p.t >= p.dur);
    const trayWant = win && !closed ? 1 : 0;
    this.tray = motion ? this.tray + Math.max(-dt / 1.4, Math.min(dt / 1.4, trayWant - this.tray)) : trayWant;
    this.puff = Math.max(0, this.puff - dt / 3.2);

    const glow = sinceSprint < 0 || sinceSprint > 110 ? 0 : Math.min(1, sinceSprint / 6) * Math.min(1, (110 - sinceSprint) / 25);
    this.a.set([this.hour, 0, this.press, glow]);
    this.b.set([this.num, this.numOld, this.numMix, this.seats]);
    this.c.set([this.steam, this.warmth, this.rain, this.mist]);
    this.d.set([this.tray, this.puff, 0, 0]);
    this.pack();
  }

  upload(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation | null>, lowPower: boolean, starlight: boolean): void {
    this.a[1] = (lowPower ? 1 : 0) + (starlight ? 2 : 0);
    gl.uniform4fv(u.u_vwA, this.a);
    gl.uniform4fv(u.u_vwB, this.b);
    gl.uniform4fv(u.u_vwC, this.c);
    gl.uniform4fv(u.u_vwD, this.d);
    gl.uniform4fv(u.u_vwFig, this.figs);
  }

  // ---------------------------------------------------------------------
  // The line
  // ---------------------------------------------------------------------

  /** Where the line stands for this screen shape: window, head and tail of the line, the door. */
  private marks(): { win: [number, number]; head: [number, number]; tail: [number, number]; door: [number, number] } {
    const at = (m: number[][]): [number, number] => [lerp(m[0][0], m[1][0], this.lay), lerp(m[0][1], m[1][1], this.lay)];
    return { win: at(VW_LINE.win), head: at(VW_LINE.head), tail: at(VW_LINE.tail), door: at(VW_LINE.door) };
  }

  /** Metres from the window, along the way in, of a place in the line (SLOTS + 1: the door). */
  private metres(slot: number): number {
    const m = this.marks();
    const first = Math.hypot(m.head[0] - m.win[0], m.head[1] - m.win[1]);
    if (slot <= 0) return 0;
    if (slot <= SLOTS) return first + (slot - 1) * this.step();
    return first + (SLOTS - 1) * this.step() + Math.hypot(m.door[0] - m.tail[0], m.door[1] - m.tail[1]);
  }

  private step(): number {
    const m = this.marks();
    return Math.hypot(m.tail[0] - m.head[0], m.tail[1] - m.head[1]) / (SLOTS - 1);
  }

  /** Position on the way in, `d` metres from the window. */
  private wayIn(d: number): [number, number] {
    const m = this.marks();
    const d1 = this.metres(1);
    const d5 = this.metres(SLOTS);
    if (d <= d1) return [lerp(m.win[0], m.head[0], d / d1), lerp(m.win[1], m.head[1], d / d1)];
    if (d <= d5) return [lerp(m.head[0], m.tail[0], (d - d1) / (d5 - d1)), lerp(m.head[1], m.tail[1], (d - d1) / (d5 - d1))];
    const u = Math.min(1, (d - d5) / (this.metres(SLOTS + 1) - d5));
    return [lerp(m.tail[0], m.door[0], u), lerp(m.tail[1], m.door[1], u)];
  }

  /** The way out: away from the window on the open side of the rope, round the end of the line, to the door. */
  private wayOut(): Array<[number, number]> {
    const m = this.marks();
    return [m.win, [m.head[0] - 1.3, m.head[1] + 0.3], [m.head[0] - 0.2, 9.6], [m.tail[0] + 0.5, 9.95], m.door];
  }

  private outLength(): number {
    const w = this.wayOut();
    let len = 0;
    for (let i = 1; i < w.length; i++) len += Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]);
    return len;
  }

  private outAt(d: number): [number, number] {
    const w = this.wayOut();
    for (let i = 1; i < w.length; i++) {
      const seg = Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]);
      if (d <= seg || i === w.length - 1) {
        const u = Math.min(1, d / seg);
        return [lerp(w[i - 1][0], w[i][0], u), lerp(w[i - 1][1], w[i][1], u)];
      }
      d -= seg;
    }
    return w[w.length - 1];
  }

  private person(slot: number, at: number): Person {
    return { id: this.nextId++, from: at, to: this.metres(slot), t: 0, dur: 0, wait: 0, slot, leaving: false, quit: false, alpha: 1, gone: false };
  }

  private send(p: Person, slot: number, wait: number): void {
    const at = this.where(p);
    p.from = at;
    p.to = this.metres(slot);
    p.slot = slot;
    p.t = 0;
    p.wait = wait;
    p.dur = Math.max(3.5, Math.abs(p.to - p.from) / WALK + 2.2);
  }

  /** Metres from the window right now (for those on the way in). */
  private where(p: Person): number {
    return p.dur <= 0 ? p.to : lerp(p.from, p.to, ease(p.t / p.dur));
  }

  /** Fill the room as if the day had been going on for a while. */
  private populate(want: number, closed: boolean): void {
    this.people = [];
    if (!closed) {
      this.people.push(this.person(0, 0));
      for (let s = 1; s <= want; s++) this.people.push(this.person(s, this.metres(s)));
    }
    this.phase = 'serving';
    this.timer = 12 + Math.random() * 26;
    this.arriveIn = 8 + Math.random() * 10;
  }

  private choreograph(dt: number, realDt: number, want: number, closed: boolean, lull: boolean): void {
    const inLine = this.people.filter((p) => !p.leaving && !p.quit && !p.gone && p.slot > 0);
    const atWindow = this.people.find((p) => !p.leaving && !p.gone && p.slot === 0);
    if (this.wasClosed && !closed) { this.arriveIn = 2.5; this.phase = 'gap'; this.timer = 8; } // doors open: the first one in is called straight away
    this.wasClosed = closed;

    if (closed) {
      // doors shut: whoever is still here was shown out
      for (const p of this.people) p.gone = true;
    } else if (dt > 0) {
      this.timer -= dt;
      if (this.phase === 'serving' && this.timer <= 0) {
        if (atWindow && atWindow.t >= atWindow.dur) {
          atWindow.leaving = true;
          atWindow.t = 0;
          atWindow.wait = 0;
          atWindow.dur = this.outLength() / WALK + 3;
        }
        this.phase = 'gap';
        this.timer = 5 + Math.random() * 3;
      } else if (this.phase === 'gap' && this.timer <= 0) {
        const head = inLine.find((p) => p.slot === 1 && p.t >= p.dur);
        if (head) {
          this.numOld = this.num;
          this.num = (this.num + 1) % 1000;
          this.numMix = 0;
          this.phase = 'called';
          this.timer = 2.6;
        } else {
          this.timer = 3; // nobody waiting yet: look again shortly
        }
      } else if (this.phase === 'called' && this.timer <= 0) {
        for (const p of inLine) this.send(p, p.slot - 1, (p.slot - 1) * 1.5);
        this.phase = 'stepping';
        this.timer = 12;
        this.arriveIn = Math.max(this.arriveIn, 7 + Math.random() * 6); // the end of the line has to clear first
      } else if (this.phase === 'stepping' && this.timer <= 0) {
        this.phase = 'serving';
        this.timer = 30 + Math.random() * 20;
      }

      // arrivals: one at a time through the door, to the end of the line
      this.arriveIn -= dt;
      const count = inLine.length;
      if (count < (lull ? Math.min(want, 1) : want) && this.arriveIn <= 0 && this.phase !== 'called' && this.people.length < MAX_FIGS) {
        const taken = inLine.reduce((mx, p) => Math.max(mx, p.slot), 0);
        if (taken < SLOTS) {
          const p = this.person(taken + 1, this.metres(SLOTS + 1));
          if (this.courierArmed) {
            this.courierArmed = false;
            p.courier = true;
          }
          p.from = this.metres(SLOTS + 1);
          p.alpha = 0;
          p.dur = Math.max(4, (p.from - p.to) / WALK + 2.2);
          this.people.push(p);
        }
        this.arriveIn = 9 + Math.random() * 14;
      } else if (count > want && this.phase !== 'called') {
        // more waiting than the hour allows: the last in line gives up the place and walks back out
        const last = inLine.reduce((x, y) => (y.slot > x.slot ? y : x));
        this.send(last, SLOTS + 1, 0);
        last.quit = true;
      }
    } else if (realDt > 0) {
      // reduced motion: nobody walks, so the room is simply as full as the hour says
      if (!atWindow) this.people.push({ ...this.person(0, 0), alpha: 0 });
      for (let s = inLine.length + 1; s <= want; s++) this.people.push({ ...this.person(s, this.metres(s)), alpha: 0 });
      for (const p of inLine) if (p.slot > want) p.gone = true;
      if (!closed && this.courierArmed) {
        this.stillCourierSec += realDt;
        if (this.stillCourierSec >= 12) {
          this.courierArmed = false;
          this.stillCourierSec = 0;
          const cur = this.people.find((p) => !p.leaving && !p.gone && p.slot === 0);
          if (cur) cur.gone = true;
          const c = this.person(0, 0);
          c.courier = true;
          c.alpha = 0;
          this.people.push(c);
        }
      }
    }

    for (const p of this.people) {
      if (p.wait > 0) p.wait -= dt;
      else if (p.t < p.dur) p.t = Math.min(p.dur, p.t + dt);
      if (p.courier && p.slot === 0 && !p.leaving && p.t >= p.dur && (dt > 0 || p.alpha > 0.7) && this.onSeen) {
        this.onSeen('rare:visaCourier');
        this.onSeen = null; // once a load
      }
      const doorFade = p.leaving || p.quit ? Math.min(1, ((p.dur - p.t) * WALK) / 1.2) : 1;
      const target = p.gone ? 0 : doorFade;
      p.alpha += (target - p.alpha) * (1 - Math.exp(-realDt / (p.gone ? 0.9 : 0.5)));
    }
    this.people = this.people.filter((p) => !(p.gone && p.alpha < 0.01) && !((p.leaving || p.quit) && p.t >= p.dur));
  }

  /** Hand the figures to the shader, far to near. */
  private pack(): void {
    const out: Array<[number, number, number, number]> = [];
    for (const p of this.people) {
      let pos: [number, number];
      const d = p.leaving ? ease(p.t / p.dur) * this.outLength() : this.where(p);
      if (p.leaving) pos = this.outAt(d);
      else pos = this.wayIn(d);
      if (p.courier) {
        // facing the way the path runs from here; standing still keeps the last way
        const on = p.leaving ? this.outAt(d + 0.05) : this.wayIn(Math.max(0, d + (p.to > p.from ? 0.05 : -0.05)));
        if (Math.abs(on[0] - pos[0]) > 0.002) p.left = on[0] < pos[0];
      }
      // the courier goes as a negative id: -1 standing, -2 and -3 the two walking frames, and 10 less facing left
      const walking = p.wait <= 0 && p.dur > 0 && p.t < p.dur;
      // + 1000: at the window and being seen to, so they nod along; + 2000: walking; + 4000: seen from behind, on the way out
      const seen = this.phase === 'serving' && p.slot === 0 && !p.leaving && !walking ? 1000 : 0;
      const w = p.courier ? (walking ? (Math.floor(this.clock * 4) % 2 === 0 ? -2 : -3) : -1) - (p.left ? 10 : 0) : (p.id % 1000) + seen + (walking ? 2000 : 0) + (p.leaving || p.quit ? 4000 : 0);
      out.push([pos[0], pos[1], p.alpha, w]);
    }
    out.sort((x, y) => y[1] - x[1]);
    this.figs.fill(0);
    for (let i = 0; i < Math.min(MAX_FIGS, out.length); i++) this.figs.set(out[i], i * 4);
  }

  // ---------------------------------------------------------------------
  // The button
  // ---------------------------------------------------------------------

  /** Only the bare scene: never through a panel, the dock or the welcome screen. */
  private onScene(e: PointerEvent): boolean {
    if (!this.active()) return false;
    const el = e.target as Element | null;
    return !(el && el !== document.body && el !== document.documentElement && el.id !== 'app' && !el.classList?.contains('workspace-hud'));
  }

  /** The pointer in scene units: screen heights from the centre, y up. */
  private at(e: PointerEvent): [number, number, number] {
    const h = Math.max(1, window.innerHeight);
    return [(e.clientX - window.innerWidth / 2) / h, 0.5 - e.clientY / h, window.innerWidth / h];
  }

  private overButton(e: PointerEvent): boolean {
    if (!this.onScene(e)) return false;
    const [x, y, aspect] = this.at(e);
    const b = visaWindowButton(aspect);
    const dx = (x - b.x) / b.rx;
    const dy = (y - b.y) / b.ry;
    return dx * dx + dy * dy <= 1;
  }

  private overCup(e: PointerEvent): boolean {
    if (!this.onScene(e)) return false;
    const [x, y, aspect] = this.at(e);
    const c = visaWindowCup(aspect);
    return Math.abs(x - c.x) <= c.rx && Math.abs(y - c.y) <= c.ry;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !e.isPrimary) return;
    if (this.overCup(e)) {
      if (this.motion) this.puff = 1;
      const now = performance.now();
      if (now - this.lastCupMs < 900) return;
      this.lastCupMs = now;
      if (!this.cupBag.length) this.cupBag = VISA_CUP_LINES.map((_, i) => i).sort(() => Math.random() - 0.5);
      this.onButton?.(VISA_CUP_LINES[this.cupBag.pop()!]);
      return;
    }
    if (!this.overButton(e)) return;
    this.pressHold = 0.3;
    const now = performance.now();
    if (now - this.lastPressMs < 900) return; // one line per press, not per flurry
    this.lastPressMs = now;
    if (!this.lineBag.length) {
      this.lineBag = VISA_BUTTON_LINES.map((_, i) => i).sort(() => Math.random() - 0.5);
    }
    this.onButton?.(VISA_BUTTON_LINES[this.lineBag.pop()!]);
  };

  private hovering = false;
  private onPointerMove = (e: PointerEvent): void => {
    const over = e.pointerType === 'mouse' && (this.overButton(e) || this.overCup(e));
    if (over === this.hovering) return;
    this.hovering = over;
    document.documentElement.style.cursor = over ? 'pointer' : '';
  };
}
