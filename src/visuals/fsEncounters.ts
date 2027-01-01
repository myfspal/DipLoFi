/**
 * Far Station (world 16), step 4: the encounters, the watch log and the shadow.
 *
 * Encounters follow the same rules as the other space scenes (spaceDrift.ts): the first 3 to 5 minutes in,
 * then one every 10 to 15 minutes, dealt from a shuffled bag so each is seen before any repeats, never the
 * same twice in a row. CODEL inbound and an unprompted cable come once in three rounds. Every one is drawn
 * inside the world's own shader (glsl/farStation.ts) from four numbers: kind, phase, seconds and fade.
 *
 * At its moment each encounter writes one watch log line (lower case, the owner's copy) and puts a short
 * line on the notice board. Its Passport id is `far:<kind>`; the three very rare ones are `rare:oldStation`,
 * `rare:alien` and `rare:answer`, armed by the one roll per load (encounters.ts).
 *
 * The shadow: now and then something vast passes between the station and the sun. The scene dims over
 * four seconds, a ring-shaped shadow crosses the planet's face, and the music darkens under a low swell
 * (engine.fsShadow), then all of it comes back. Never in Quiet hours, never during an encounter, never
 * sudden, and only while the station is in sunlight: with the sun behind the planet there is nothing to
 * block. If night comes while one passes (a picked time of day), the light comes back now and the music with it. It is the scene listening to itself: nothing in the music's composition changes.
 *
 * Randomness: one seeded stream of its own ("FARS"), as spaceDrift.ts keeps one. Reduced motion: an
 * encounter rests at its pose and fades in and out; the shadow holds still while the light dims and returns.
 */

import { mulberry } from './math';
import { FS_FRAME, stationMinutes } from './fsBoard';

/** Kind numbers, as the shader reads u_fsF.x. Never renumber: the shader's branches use them. */
export const FE = {
  pouch: 1, courier: 2, cable: 3, relief: 4, queue: 5, reception: 6, codel: 7, aurora: 8, ringglint: 9, comet: 10, lights: 11,
  box: 12, oldStation: 13, alien: 14, answer: 15,
} as const;
export type FeKind = keyof typeof FE;

/** The three very rare ones (encounters.ts RARE). The regular kinds' ids are far:<kind> (encounters.ts FAR_KINDS). */
export type FarRare = 'oldStation' | 'alien' | 'answer';
export const FAR_RARE: readonly FarRare[] = ['oldStation', 'alien', 'answer'];

interface Spec {
  /** seconds on screen */
  dur: number;
  /** the moment (share of the pass) the log line is written and the Passport files it */
  at: number;
  /** where it rests under reduced motion */
  pose: number;
  /** the watch log line (the owner's copy, 19 Dec 2026; drafts where marked) */
  log: string;
  /** the notice board's line (drafts, 44 characters at most, capitals) */
  board: string;
}

export const FS_ENCOUNTERS: Record<FeKind, Spec> = {
  pouch: { dur: 60, at: 0.62, pose: 0.8, log: 'Pouch run docked. Nothing to sign for. Yet.', board: 'POUCH RUN DOCKED · NOTHING TO SIGN FOR' },
  courier: { dur: 70, at: 0.45, pose: 0.5, log: 'Diplomatic courier aboard. The pouch never leaves their hand.', board: 'DIPLOMATIC COURIER ABOARD · STAND CLEAR' }, // draft
  cable: { dur: 9, at: 0.05, pose: 0.5, log: 'Cable transmitted. Reply expected in eleven days.', board: 'CABLE TRANSMITTED · REPLY IN 11 DAYS' },
  relief: { dur: 60, at: 0.25, pose: 0.3, log: 'Relief ship departed. Someone’s tour is over. Safe travels.', board: 'RELIEF SHIP DEPARTED · SAFE TRAVELS' },
  queue: { dur: 75, at: 0.55, pose: 0.4, log: 'Consular dock: queue holding. Number 42, please.', board: 'CONSULAR DOCK · NOW SERVING 42' },
  reception: { dur: 60, at: 0.3, pose: 0.5, log: 'Reception at the Residence. The canapés are freeze-dried.', board: 'RECEPTION AT THE RESIDENCE · DECK 3' },
  codel: { dur: 60, at: 0.72, pose: 0.85, log: 'CODEL inbound. Everyone up. Nobody panic.', board: 'CODEL INBOUND · ALL HANDS' },
  aurora: { dur: 70, at: 0.35, pose: 0.5, log: 'Aurora on the primary. Logged for the record.', board: 'AURORA ON THE PRIMARY' },
  ringglint: { dur: 30, at: 0.45, pose: 0.5, log: 'Ring glint, bearing 040. Nothing further.', board: 'RING GLINT · BEARING 040' },
  comet: { dur: 80, at: 0.4, pose: 0.5, log: 'Comet transiting. MOVE TO SAFE AREA.', board: 'COMET TRANSITING · MOVE TO SAFE AREA' },
  lights: { dur: 60, at: 0.5, pose: 0.55, log: 'Lights on the primary. Steady, then gone. Not weather.', board: 'LIGHTS ON THE PRIMARY · NO SIGNAL' }, // draft
  box: { dur: 40, at: 0.4, pose: 0.5, log: 'Item adrift, marked “SEND THIS TO THE OPPOSITE SIDE OF THE WORLD”. Holding for pickup.', board: 'ITEM ADRIFT · HOLDING FOR PICKUP' },
  oldStation: { dur: 75, at: 0.5, pose: 0.5, log: 'Old chancery still in long orbit, closed before your time. Records retired.', board: 'OLD CHANCERY PASSING · DO NOT SIGNAL' },
  alien: { dur: 30, at: 0.4, pose: 0.4, log: 'Unidentified vessel, far off the ring plane. No flag, no manifest. RSO notified.', board: 'UNIDENTIFIED VESSEL · NOT ON MANIFEST' }, // the owner's line, 19 Dec 2026
  answer: { dur: 48, at: 0.55, pose: 0.5, log: 'Another post answered our beacon. Nobody knows whose.', board: 'BEACON ANSWERED · ORIGIN UNKNOWN' }, // the owner's copy, 19 Dec 2026
};

/** The Passport id of an encounter. */
export function feId(k: FeKind): string {
  if ((FAR_RARE as readonly string[]).includes(k)) return `rare:${k}`;
  if (k === 'box') return 'space:box'; // the same moving box as the other space scenes
  return `far:${k}`;
}

/** The watch log's heading for a time-of-day position. */
export function watchHeader(tod: number, extraMin: number): string {
  const m = (((Math.round(stationMinutes(tod) + extraMin)) % 1440) + 1440) % 1440;
  return `FAR STATION · WATCH LOG · ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** The shadow, in seconds: the light goes over ATTACK, the shadow crosses, and the light comes back over RELEASE. */
export const SHADOW_S = 44;
const SHADOW_ATTACK = 4;
const SHADOW_RELEASE = 7;
/** The sun the station needs for a shadow to start (1 - u_fsD.w), and below which one under way ends. */
const SUNLIT_MIN = 0.85;
const SUNLIT_END = 0.4;

interface Cur { kind: FeKind; t0: number; dur: number; told: boolean }

export class FsEncounters {
  /** (kind, phase 0..1, seconds in, fade 0..1): u_fsF */
  readonly f = new Float32Array(4);
  /** the shadow: (light lost 0..1, phase 0..1 or -1) */
  readonly shade = new Float32Array(2);
  onSeen?: (id: string) => void;
  /** A watch log line and its board line, at an encounter's moment. */
  onLog?: (kind: FeKind, log: string, board: string) => void;
  /** The shadow begins (seconds it lasts): the music darkens with it. 0 ends it at once; -n ends it over n seconds. */
  onShadow?: (sec: number) => void;
  /** A regular cable came up in the bag: the dish sends one (the renderer passes it to the scene). */
  onCable?: () => void;

  private rnd = mulberry((Date.now() ^ 0x46415253) >>> 0); // "FARS"
  private sec = 0;
  private nextAt = 180 + this.rnd() * 120;
  private shadeAt = 420 + this.rnd() * 180;
  private shadeT0 = -1;
  /** seconds skipped ahead (night came mid-pass), so the release starts now */
  private shadeSkip = 0;
  private bag: FeKind[] = [];
  private last: FeKind | null = null;
  private round = 0;
  private cur: Cur | null = null;
  private armed: FarRare | null = null;
  private strays = false;
  private quiet = false;
  private sunlit = 1;

  /** The one roll per load armed a very rare encounter for Far Station: it plays next. */
  armRare(k: FarRare): void { this.armed = k; }
  /** "Postcards from the Pouch": the moving box may drift past too. */
  setStrays(on: boolean): void { this.strays = on; }
  setQuiet(on: boolean): void { this.quiet = on; }
  /** How much sun reaches the station, 0..1 (1 - its share of the planet's shadow): the shadow needs the sun. */
  setSunlit(v: number): void { this.sunlit = v; }
  get active(): FeKind | null { return this.cur?.kind ?? null; }
  get shadowing(): boolean { return this.shadeT0 >= 0; }

  /** A sprint ran to its end on Far Station: the cable home is the payoff (filed and logged like the others). */
  sprintCable(): void {
    if (this.cur) { this.tell('cable'); return; } // the dish sends it over whatever is passing (the renderer's fsSprintDone has already fired the dish)
    this.begin('cable');
  }

  /** Development and tests: start one now, `at` of the way through (0..1). */
  force(k: FeKind, at = 0): void { this.begin(k); if (this.cur) this.cur.t0 = this.sec - Math.max(0, Math.min(0.99, at)) * this.cur.dur; }
  forceShadow(): void { this.startShadow(); }
  /** Leaving the scene mid-shadow: it ends there (the music is told), and the next comes later. */
  cancelShadow(): void {
    if (this.shadeT0 < 0) return;
    this.shadeT0 = -1;
    this.shadeAt = this.sec + 600;
    this.shade[0] = 0; this.shade[1] = -1;
    this.onShadow?.(0);
  }
  /** Minutes on the station this visit, for the watch log's clock. */
  get minutes(): number { return this.sec / 60; }

  private begin(k: FeKind): void {
    this.cur = { kind: k, t0: this.sec, dur: FS_ENCOUNTERS[k].dur, told: false };
    if (k === 'cable') this.onCable?.();
  }

  private tell(k: FeKind): void {
    const s = FS_ENCOUNTERS[k];
    this.onSeen?.(feId(k));
    this.onLog?.(k, s.log, s.board);
  }

  private deal(): FeKind {
    if (this.armed) { const k = this.armed; this.armed = null; return k; }
    if (this.bag.length === 0) {
      this.round++;
      const kinds: FeKind[] = ['pouch', 'courier', 'relief', 'queue', 'reception', 'aurora', 'ringglint', 'comet', 'lights'];
      if (this.round % 3 === 2) kinds.push('codel');
      if (this.round % 3 === 0) kinds.push('cable');
      if (this.strays) kinds.push('box');
      for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
      if (this.round === 1) kinds.unshift(...kinds.splice(kinds.indexOf('pouch'), 1)); // the pouch run first, the scene's namesake
      if (kinds[0] === this.last) kinds.push(kinds.shift()!);
      this.bag = kinds;
    }
    let k = this.bag.shift()!;
    if (k === 'box' && !this.strays) k = this.bag.shift() ?? 'pouch';
    this.last = k;
    return k;
  }

  private startShadow(): void {
    this.shadeT0 = this.sec;
    this.shadeSkip = 0;
    this.onShadow?.(SHADOW_S);
  }

  /** Each frame on Far Station. */
  update(dt: number, reducedMotion: boolean): void {
    this.sec += Math.max(0, Math.min(dt, 1));

    // the shadow first: nothing else is dealt while it passes
    if (this.shadeT0 < 0 && !this.cur && this.sec >= this.shadeAt) {
      if (this.quiet) this.shadeAt = this.sec + 300; // not in Quiet hours; look again later
      else if (this.sunlit < SUNLIT_MIN) this.shadeAt = this.sec + 120; // night at the station: nothing to block the sun
      else this.startShadow();
    }
    let lost = 0;
    let sp = -1;
    if (this.shadeT0 >= 0 && this.sunlit < SUNLIT_END && this.sec - this.shadeT0 + this.shadeSkip < SHADOW_S - SHADOW_RELEASE) {
      // night came while it passed: skip to the light coming back, and the music comes back with it
      this.shadeSkip = SHADOW_S - SHADOW_RELEASE - (this.sec - this.shadeT0);
      this.onShadow?.(-SHADOW_RELEASE);
    }
    if (this.shadeT0 >= 0) {
      const s = this.sec - this.shadeT0 + this.shadeSkip;
      if (s >= SHADOW_S) {
        this.shadeT0 = -1;
        this.shadeSkip = 0;
        this.onShadow?.(0);
        this.shadeAt = this.sec + 960 + this.rnd() * 480;
        this.nextAt = Math.max(this.nextAt, this.sec + 45);
      } else {
        lost = smooth(0, SHADOW_ATTACK, s) * smooth(SHADOW_S, SHADOW_S - SHADOW_RELEASE, s);
        sp = reducedMotion ? 0.5 : s / SHADOW_S;
      }
    }
    this.shade[0] = lost;
    this.shade[1] = sp;

    if (!this.cur && this.shadeT0 < 0 && this.sec >= this.nextAt) this.begin(this.deal());
    const c = this.cur;
    if (!c) { this.f.fill(0); return; }
    const s = this.sec - c.t0;
    const ph = s / c.dur;
    if (!c.told && ph >= FS_ENCOUNTERS[c.kind].at) { c.told = true; this.tell(c.kind); }
    if (ph >= 1) {
      this.cur = null;
      this.nextAt = this.sec + 600 + this.rnd() * 300;
      this.shadeAt = Math.max(this.shadeAt, this.sec + 60);
      this.f.fill(0);
      return;
    }
    const edge = reducedMotion ? 3 : 1.5;
    this.f[0] = FE[c.kind];
    this.f[1] = reducedMotion ? FS_ENCOUNTERS[c.kind].pose : ph;
    this.f[2] = reducedMotion ? FS_ENCOUNTERS[c.kind].pose * c.dur : s;
    this.f[3] = smooth(0, edge, s) * smooth(c.dur, c.dur - edge, s);
  }
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * The watch log: one line at a time in the glass's upper right corner, under the board, in the app's mono
 * face, for about eight seconds. Screen readers hear it once. Never takes focus or the pointer.
 */
export class FsLog {
  private el: HTMLDivElement | null = null;
  private timer = 0;
  private readonly live: HTMLDivElement;

  constructor() {
    this.live = document.createElement('div');
    this.live.setAttribute('role', 'status');
    this.live.setAttribute('aria-live', 'polite');
    Object.assign(this.live.style, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' });
    document.body.appendChild(this.live);
  }

  /** The line on show now (tests). */
  get line(): string { return this.el?.querySelector('.fs-log-line')?.textContent ?? ''; }

  show(header: string, line: string, quiet: boolean): void {
    this.stop();
    const el = document.createElement('div');
    el.className = 'fs-log' + (quiet ? ' is-quiet' : '');
    el.setAttribute('aria-hidden', 'true');
    const h = document.createElement('div');
    h.className = 'fs-log-head';
    h.textContent = header;
    const l = document.createElement('div');
    l.className = 'fs-log-line';
    l.textContent = line;
    el.append(h, l);
    this.el = el;
    this.place();
    window.addEventListener('resize', this.place);
    document.body.insertBefore(el, document.getElementById('crt-overlay') ?? document.getElementById('app'));
    this.live.textContent = `${header}. ${line}`;
    requestAnimationFrame(() => el.classList.add('is-on'));
    this.timer = window.setTimeout(() => {
      el.classList.remove('is-on');
      this.timer = window.setTimeout(() => this.stop(), 1300);
    }, 8000);
  }

  stop(): void {
    window.clearTimeout(this.timer);
    window.removeEventListener('resize', this.place);
    this.el?.remove();
    this.el = null;
  }

  /** Inside the glass, upper right, below the board; again on a resize or a phone turning, as the board does. */
  private readonly place = (): void => {
    const el = this.el;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fw = Math.max(0, Math.min(1, (vw / Math.max(1, vh) - 0.7) / 0.5));
    const side = (FS_FRAME.side[0] + (FS_FRAME.side[1] - FS_FRAME.side[0]) * fw) * vh;
    const top = (FS_FRAME.top[0] + (FS_FRAME.top[1] - FS_FRAME.top[0]) * fw) * vh;
    el.style.top = `${Math.round(top + Math.max(34, vh * 0.05))}px`;
    el.style.right = `${Math.round(side + Math.max(16, vh * 0.03))}px`;
  };
}
