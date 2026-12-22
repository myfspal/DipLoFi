import { DeskCourier } from './deskCourier';
import '../styles/deskInbox.css';
import type { WeatherId } from '../state';
import { buildDeskStory, DeskEv, DeskStory } from './deskInboxStory';

/**
 * Inbox Desk (world 12): an invented desktop with a mail window, a corner
 * panel of pings, a sticky note and a mug, drawn as plain DOM over the
 * wallpaper shader. Text stays crisp at any pixel ratio and costs nothing per
 * frame: the DOM only changes when the story does (a burst every one to two
 * minutes, a quiet read in between, the clock once a minute). Motion is CSS
 * transitions on transform and opacity, and none at all under Low Power or
 * reduced motion, where each change simply lands in place.
 *
 * The story clock follows listening time: it runs while this world is on
 * screen and the music is playing, and holds its place otherwise.
 *
 * Around the story, on the same listening clock, the desk is never quite left
 * alone: an Agenda reminder slides in every few minutes and snoozes itself, a
 * notice strip drops over the top of the mail list, the battery runs down until
 * it is plugged into the step-down transformer, the search box changes with the
 * chapter, and the mug steams. All of it is drawn as part of the invented
 * desktop, never as a real system dialog, and none of it takes a click.
 */

const ARCHIVE_BASE = 4812;
const DRAFTS = 17;
const SPRINT_PINGS = [
  'That sprint? Done. Proud of us.',
  'Sprint complete. I owe you a coffee. I am you, so: coffee.',
  'Inbox zero, briefly. Let us enjoy it.',
  'That was focus. The mail waited politely.',
  'Look at that. Nothing on fire. Well done.',
  'Another sprint filed. Stand up and stretch, please.',
];

/** What the search box holds in each chapter (the script's eight, in order). */
const SEARCHES = ['per my last email', 'control officer', 'motorcade v5', 'bid list', 'name cards', 'where is car 3', 'voucher receipt', 'out of office'];

interface Reminder {
  title: string;
  when: string;
  /** shown first in this chapter */
  ch?: number;
  /** snoozed, it comes back a few minutes later (the running joke) */
  again?: boolean;
}
const REMINDERS: Reminder[] = [
  { title: 'Country Team', when: '8:30 · starts in 5 min · Conf. Rm B, or A, or online', ch: 0 },
  { title: 'Clearance call: talking points v9', when: '14:00 · 23 attendees, 1 sentence', ch: 2 },
  { title: 'Lunch (aspirational)', when: '12:00 · declined by reality', ch: 3 },
  { title: 'Mandatory cybersecurity refresher', when: 'Overdue by 412 days', again: true },
  { title: 'Weekend radio check', when: 'Channel 1 · test the balcony reception' },
];
/** The notice strip over the mail list. The VPN one counts its attempts while it is up. */
const NOTICES = ['vpn', 'System update: restarting at 02:00 unless postponed a ninth time.', 'Commissary: the avocados have arrived. Shelf life: 11 minutes.', 'Badge removed. Reinsert to continue looking busy.'];
const LOW_NOTICE = 'Battery 12%. Plugging into the 15-lb step-down transformer…';

/** The battery: down 1% a minute of listening to 12%, then on the transformer, up 1% every 12 s. */
const DRAIN = 60;
const CHARGE = 12;
const LOW = 12;
const CYCLE = (100 - LOW) * DRAIN + (100 - LOW) * CHARGE;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const ICON = {
  clip: '<svg viewBox="0 0 16 16"><path d="M10.5 4.5 5.8 9.2a1.4 1.4 0 0 0 2 2l5-5a2.6 2.6 0 0 0-3.7-3.7l-5.2 5.2a3.8 3.8 0 0 0 5.4 5.4L13 9.3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  reply: '<svg viewBox="0 0 16 16"><path d="M6.5 3.5 2.5 7.5l4 4M3 7.5h6.5a4 4 0 0 1 4 4v1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  flag: '<svg viewBox="0 0 16 16"><path d="M3.5 14.5v-12M3.5 3h8l-1.8 3 1.8 3h-8" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  inbox: '<svg viewBox="0 0 16 16"><path d="M2 9.5h3.2l1 1.8h3.6l1-1.8H14M2 9.5 4 3.5h8l2 6v3H2z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  sent: '<svg viewBox="0 0 16 16"><path d="M2 8 14 2.5 10.5 14 8 9.2zM8 9.2 14 2.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  archive: '<svg viewBox="0 0 16 16"><path d="M2 3h12v3H2zM3 6v7h10V6M6.5 8.5h3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  trash: '<svg viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.3 4.5l.7 9h6l.7-9" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  draft: '<svg viewBox="0 0 16 16"><path d="M3 13l1-3.5 6.5-6.5 2.5 2.5L6.5 12zM9.5 4l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  folder: '<svg viewBox="0 0 16 16"><path d="M2 4.5h4.2l1.3 1.3H14V13H2z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m10.2 10.2 3.3 3.3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  // an invented mark for the invented desktop: a four-point star in a ring
  mark: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M8 3.6 9 7 12.4 8 9 9 8 12.4 7 9 3.6 8 7 7z" fill="currentColor"/></svg>',
  pouch: '<svg viewBox="0 0 16 16"><rect x="2" y="4" width="12" height="9" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M2.5 5 8 9l5.5-4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  dots: '<svg viewBox="0 0 16 16"><circle cx="3.5" cy="8" r="1.1" fill="currentColor"/><circle cx="8" cy="8" r="1.1" fill="currentColor"/><circle cx="12.5" cy="8" r="1.1" fill="currentColor"/></svg>',
  battery: '<svg viewBox="0 0 22 12"><rect x=".6" y=".6" width="18" height="10.8" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.1"/><rect class="dkx-batt-fill" x="2.4" y="2.4" width="14.4" height="7.2" rx="1.2" fill="currentColor"/><path d="M20.4 4v4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path class="dkx-batt-bolt" d="M10.6 1.6 6.8 6.6h3l-1.2 3.8 3.9-5h-3z" fill="currentColor"/></svg>',
  cal: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M2 6.5h12M5.5 1.8v2.6M10.5 1.8v2.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="8" cy="10" r="1.3" fill="currentColor"/></svg>',
  info: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="8" cy="4.9" r=".9" fill="currentColor"/></svg>',
  plug: '<svg viewBox="0 0 16 16"><path d="M5.5 1.8v3M10.5 1.8v3M3.8 4.8h8.4v2.6a4.2 4.2 0 0 1-8.4 0zM8 11.6v2.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sun: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="3" fill="currentColor"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 16 16"><path d="M12.8 10.2A5.4 5.4 0 0 1 5.8 3.2a5.4 5.4 0 1 0 7 7z" fill="currentColor"/></svg>',
  cloud: '<svg viewBox="0 0 16 16"><path d="M4.6 10.5a2.6 2.6 0 0 1 .3-5.2 3.4 3.4 0 0 1 6.4.9 2.2 2.2 0 0 1 .2 4.3z" fill="currentColor"/><path d="M5.5 12.5l-.6 1.6M8.3 12.5l-.6 1.6M11 12.5l-.6 1.6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  fog: '<svg viewBox="0 0 16 16"><path d="M2.5 6h11M1.5 9h13M3.5 12h9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  doc: '<svg viewBox="0 0 40 48"><path d="M6 2h20l10 10v34H6z" fill="#f4f1ea" stroke="rgba(0,0,0,.25)"/><path d="M26 2v10h10" fill="#dcd6ca" stroke="rgba(0,0,0,.25)"/><path d="M11 20h18M11 25h18M11 30h14M11 35h16" stroke="#9aa3b2" stroke-width="1.6"/></svg>',
  dir: '<svg viewBox="0 0 48 40"><path d="M2 6h16l4 4h24v28H2z" fill="#8fb3d6" stroke="rgba(0,0,0,.22)"/><path d="M2 14h44v24H2z" fill="#a9c6e3" stroke="rgba(0,0,0,.18)"/></svg>',
  mug: '<svg viewBox="0 0 48 48"><g fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.6" stroke-linecap="round"><path class="dkx-steam" d="M17 12c-2-3 2-4 0-7"/><path class="dkx-steam" d="M24 12c-2-3 2-4 0-7"/><path class="dkx-steam" d="M31 12c-2-3 2-4 0-7"/></g><path d="M9 16h28v17a9 9 0 0 1-9 9H18a9 9 0 0 1-9-9z" fill="#c9764f" stroke="rgba(0,0,0,.22)"/><path d="M37 20h3a5 5 0 0 1 0 10h-3" fill="none" stroke="#c9764f" stroke-width="3.2"/><path d="M14 24h18" stroke="rgba(255,255,255,.45)" stroke-width="1.6" stroke-linecap="round"/></svg>',
};

type Rgba = [number, number, number, number];
/** Day and night-shift palettes; the screen eases between them with the time of day. */
const PALETTE: Record<string, [Rgba, Rgba]> = {
  win: [[250, 248, 244, 1], [31, 30, 34, 1]],
  side: [[240, 237, 231, 1], [25, 24, 28, 1]],
  bar: [[235, 232, 226, 1], [39, 37, 41, 1]],
  line: [[60, 50, 40, 0.1], [255, 240, 220, 0.08]],
  text: [[30, 32, 38, 1], [234, 226, 212, 1]],
  sub: [[98, 100, 110, 1], [160, 151, 138, 1]],
  acc: [[44, 104, 186, 1], [216, 170, 98, 1]],
  sel: [[44, 104, 186, 0.11], [216, 170, 98, 0.13]],
  menu: [[252, 250, 246, 0.62], [12, 12, 16, 0.62]],
  menuText: [[22, 22, 28, 1], [222, 214, 202, 1]],
  note: [[251, 233, 152, 1], [112, 98, 58, 1]],
  noteText: [[64, 52, 22, 1], [238, 224, 186, 1]],
  bubble: [[234, 238, 245, 1], [45, 44, 50, 1]],
  shade: [[20, 16, 10, 0.2], [0, 0, 0, 0.5]],
  label: [[255, 255, 255, 1], [226, 220, 210, 1]],
};

interface Row {
  el: HTMLDivElement;
  slot: number;
}

export interface DeskInboxOptions {
  seed: string;
  lowPower: boolean;
  weather: WeatherId;
}

export class DeskInbox {
  /** Encounters seen, for the Passport (encounters.ts ids). */
  onSeen: ((id: string) => void) | null = null;
  // the courier's very rare visit (deskCourier.ts): armed at load, at most once a visit, never in Quiet hours
  private courier: DeskCourier | null = null;
  private courierArmed = false;
  private courierAt = 0;
  private quiet = false;
  private story: DeskStory = buildDeskStory();
  private root: HTMLDivElement;
  private q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
  private list: HTMLDivElement;
  private pingsEl: HTMLDivElement;
  private rows = new Map<number, Row>();
  private rowH = 54;
  private visibleRows = 8;

  // story state
  private t = 0;
  private ei = 0;
  private inbox: number[] = [];
  private unread = new Set<number>();
  private flagged = new Set<number>();
  private replied = new Set<number>();
  private arrived = new Map<number, number>();
  private sel = -1;
  private chapter = 0;
  private archived = 0;
  private deleted = 0;
  private sent = 0;
  private pingLog: Array<{ from: string; text: string }> = [];
  private status = '';
  private statusUntil = 0;
  // what changed since the last render, for the animation
  private fresh = new Set<number>();
  private gone = new Map<number, 'del' | 'arch'>();
  private freshPings = 0;
  private noteChanged = false;

  // runtime
  private active = false;
  private playing = false;
  private lowPower: boolean;
  private reduced = false;
  private weather: WeatherId;
  private night = -1;
  private rawNight = 0;
  private theme: 'auto' | 'light' | 'dark' = 'auto';

  /** Inbox Desk's screen theme, from the listener's preference. */
  setTheme(theme: 'auto' | 'light' | 'dark'): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.night = -1; // restyle now
    this.setNight(this.rawNight);
  }
  private dim = -1;
  private zero = false;
  private zeroPick = 0;
  private wallAt = performance.now();
  private timer = 0;
  private clockTimer = 0;
  private statusTimer = 0;
  private typingTimer = 0;
  private motionQuery: MediaQueryList | null = null;
  // around the story: listening seconds on this world (never loops), reminders, notices, the battery
  private lt = 0;
  private seed = '';
  private battOff = 0;
  private wasLow = false;
  private calAt = 0;
  private noteAt = 0;
  private calBag: Reminder[] = [];
  private calAgain: Reminder[] = [];
  private calShown = new Set<number>();
  private noteBag: string[] = [];
  private ambTimer = 0;
  private calTimers: number[] = [];
  private noteTimers: number[] = [];
  private sprintTimers: number[] = [];
  private battTimer = 0;
  private searchCh = -1;
  private phoneQuery: MediaQueryList | null = null;

  constructor(opts: DeskInboxOptions) {
    this.lowPower = opts.lowPower;
    this.weather = opts.weather;
    this.root = document.createElement('div');
    this.root.className = 'dkx-root';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = this.template();
    const overlay = document.getElementById('overlay-canvas');
    if (overlay) overlay.after(this.root);
    else document.body.prepend(this.root);
    this.list = this.q('.dkx-list');
    this.pingsEl = this.q('.dkx-pings');
    if (typeof window.matchMedia === 'function') {
      this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reduced = this.motionQuery.matches;
      this.motionQuery.addEventListener?.('change', this.onMotion);
      this.phoneQuery = window.matchMedia('(max-width: 640px)');
    }
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.reseed(opts.seed);
    this.applyWeather();
  }

  /** A new visit, or a new cable code, starts at a chapter picked by the code, not always at dawn. */
  reseed(seed: string): void {
    if (seed === this.seed) return;
    this.commit();
    this.seed = seed;
    let h = 2166136261;
    for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h >>>= 0;
    this.seek(this.story.chapters[h % this.story.chapters.length].t);
    // the battery starts somewhere between 30% and 85%, running down
    this.battOff = (100 - (30 + ((h >>> 8) % 56))) * DRAIN - this.lt;
    this.wasLow = false;
    this.calAt = this.lt + 70 + ((h >>> 4) % 60);
    this.noteAt = this.lt + 150 + ((h >>> 12) % 70);
    this.noteChanged = true;
    if (this.active) this.renderAll(false);
    this.schedule();
  }

  // ------------------------------------------------------------------ host API

  setActive(on: boolean): void {
    if (on === this.active) return;
    this.commit();
    this.active = on;
    this.root.classList.toggle('is-on', on);
    // the weather particles fade out with the old world (the renderer owns the overlay's opacity);
    // here the weather is a word in the menu bar
    if (on) {
      this.layout();
      this.renderAll(false);
      this.tickClock();
    } else {
      window.clearTimeout(this.clockTimer);
      // the reminder's snooze and the notice's VPN count belong to the scene: they stop with it
      for (const id of this.calTimers) window.clearTimeout(id);
      for (const id of this.noteTimers) window.clearTimeout(id);
      this.calTimers = [];
      this.noteTimers = [];
      this.q('.dkx-cal').classList.remove('is-on', 'is-snoozed');
      this.q('.dkx-notice').classList.remove('is-on');
      this.courier?.stop();
    }
    this.schedule();
  }

  /** The very rare visit was rolled at load: he comes by after a while on this desk. */
  armCourier(): void {
    if (this.courierArmed) return;
    this.courierArmed = true;
    this.courierAt = this.lt + 240 + Math.random() * 120;
    this.schedule();
  }

  /** Tests: he comes by now (the scene must be on). */
  forceCourier(): void {
    this.commit();
    this.courierArmed = true;
    this.courierAt = this.lt;
    this.ambient();
  }

  /** Quiet hours: he waits until they are over, and leaves if he is already here. */
  setQuiet(on: boolean): void {
    this.quiet = on;
    if (on) this.courier?.leave();
  }

  /** Esc: he goes. True when he was here. */
  dismissCourier(): boolean {
    return this.courier?.leave() ?? false;
  }

  setPlaying(on: boolean): void {
    if (on === this.playing) return;
    this.commit();
    this.playing = on;
    this.schedule();
  }

  setOptions(lowPower: boolean, weather: WeatherId): void {
    this.lowPower = lowPower;
    if (weather !== this.weather) {
      this.weather = weather;
      this.applyWeather();
    }
    this.root.classList.toggle('dkx-still', this.still());
  }

  /**
   * Eased sky from the renderer: 0 day .. 1 night. The day theme dims and warms
   * towards dusk (screen brightness, night shift); the dark theme only takes
   * over past twilight, through a narrow band the eased sky crosses in a few
   * seconds, so the screen never sits in a muddy half-way grey.
   * Restyles only when it has really moved.
   */
  setNight(night: number): void {
    this.rawNight = night;
    // the listener's choice (a preference): light keeps the day theme, only dimmed a little after dark;
    // dark is the night-shift theme all day; auto follows the time of day
    const dim = Math.max(0, Math.min(1, night / 0.6)) * (this.theme === 'light' ? 0.5 : 1);
    const n = Math.max(0, Math.min(1, (night - 0.62) / 0.2));
    const e = this.theme === 'dark' ? 1 : this.theme === 'light' ? 0 : n * n * (3 - 2 * n);
    if (Math.abs(e - this.night) < 0.012 && Math.abs(dim - this.dim) < 0.02) return;
    const moonWas = this.night > 0.5;
    this.night = e;
    this.dim = dim;
    const warm = [1 - 0.07 * dim, 1 - 0.1 * dim, 1 - 0.17 * dim];
    const s = this.root.style;
    for (const key in PALETTE) {
      const [a, b] = PALETTE[key];
      const c = a.map((v, i) => (i < 3 ? Math.round(v * warm[i] + (b[i] - v * warm[i]) * e) : +(v + (b[i] - v) * e).toFixed(3)));
      s.setProperty(`--dkx-${key}`, `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`);
    }
    if (moonWas !== e > 0.5) this.applyWeather();
  }

  /** A focus sprint ran to its end: the inbox steps aside for a beat, then the day carries on. */
  sprintDone(): void {
    if (!this.active || this.zero) return;
    this.commit();
    this.courier?.leave();
    this.zero = true;
    this.schedule();
    const still = this.still();
    this.root.classList.toggle('dkx-still', still);
    this.list.classList.add('is-swept');
    this.renderCounts();
    this.q('.dkx-empty').classList.add('is-on', 'is-sprint');
    const line = SPRINT_PINGS[this.zeroPick++ % SPRINT_PINGS.length];
    for (const id of this.sprintTimers) window.clearTimeout(id); // a second sprint inside the first one's quiet: one ending, not two
    this.sprintTimers = [];
    this.sprintTimers.push(window.setTimeout(() => {
      this.pingLog.push({ from: 'Your future self', text: line });
      this.freshPings = 1;
      this.renderPings(!this.still());
    }, still ? 0 : 2600));
    this.sprintTimers.push(window.setTimeout(() => {
      this.commit();
      this.zero = false;
      this.list.classList.remove('is-swept');
      this.renderCounts();
      this.q('.dkx-empty').classList.remove('is-sprint');
      this.renderEmpty();
      if (this.inbox.length) this.flashStatus(`Focus mode off. ${this.inbox.length} conversations waited politely.`);
      this.schedule();
    }, 24000));
  }

  // ------------------------------------------------------------------ story clock

  private running(): boolean {
    return this.active && this.playing && !this.zero;
  }

  private still(): boolean {
    return this.lowPower || this.reduced;
  }

  /** Brings the story clock up to the present. */
  private commit(): void {
    const now = performance.now();
    if (this.running()) {
      const dt = (now - this.wallAt) / 1000;
      this.t += dt;
      this.lt += dt;
    }
    this.wallAt = now;
  }

  private schedule(): void {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.ambTimer);
    window.clearTimeout(this.battTimer);
    if (!this.running() || document.hidden) return;
    const next = this.ei < this.story.events.length ? this.story.events[this.ei].t : this.story.loop;
    this.timer = window.setTimeout(this.step, Math.max(30, (next - this.t) * 1000));
    const due = Math.min(this.calAt, this.noteAt, this.courierArmed ? this.courierAt : Infinity);
    this.ambTimer = window.setTimeout(this.ambient, Math.max(30, (due - this.lt) * 1000));
    this.battTimer = window.setTimeout(this.tickBattery, 15_000);
  }

  // ------------------------------------------------------------------ around the story

  /** Battery level (0..100) and whether it is on the transformer, from listening time. */
  private battery(): { level: number; charging: boolean } {
    const p = (((this.lt + this.battOff) % CYCLE) + CYCLE) % CYCLE;
    const down = (100 - LOW) * DRAIN;
    return p < down ? { level: 100 - p / DRAIN, charging: false } : { level: LOW + (p - down) / CHARGE, charging: true };
  }

  private tickBattery = (): void => {
    this.commit();
    this.renderBattery();
    window.clearTimeout(this.battTimer);
    if (this.running() && !document.hidden) this.battTimer = window.setTimeout(this.tickBattery, 15_000);
  };

  private renderBattery(): void {
    const { level, charging } = this.battery();
    const pct = Math.round(level);
    const batt = this.q('.dkx-batt');
    batt.style.setProperty('--dkx-lvl', (Math.max(4, level) / 100).toFixed(3));
    batt.classList.toggle('is-low', pct <= 20 && !charging);
    batt.classList.toggle('is-charging', charging);
    this.q('.dkx-pct').textContent = `${pct}%`;
    // plugged in: say so once, over whatever else the notice strip was doing
    if (charging && !this.wasLow && this.active) this.showNotice(LOW_NOTICE, ICON.plug);
    this.wasLow = charging;
  }

  /** The next Agenda reminder or notice is due. */
  private ambient = (): void => {
    this.commit();
    if (!this.running() || document.hidden || !this.active) return this.schedule();
    if (this.courierArmed && this.courierAt <= this.lt + 0.5) {
      if (this.quiet) this.courierAt = this.lt + 60;
      else {
        this.courierArmed = false;
        this.courier ??= new DeskCourier(this.root);
        this.courier.onSeen = () => this.onSeen?.('rare:inboxBurnBag');
        this.courier.show(this.still());
        // the reminder card and the notice strip keep out of his way while he is here
        this.calAt = Math.max(this.calAt, this.lt + 20);
        this.noteAt = Math.max(this.noteAt, this.lt + 30);
      }
    }
    if (this.calAt <= this.lt + 0.5) {
      this.showReminder();
      this.calAt = this.lt + 190 + Math.random() * 130;
      if (Math.abs(this.calAt - this.noteAt) < 30) this.noteAt += 40;
    }
    if (this.noteAt <= this.lt + 0.5) {
      const n = this.noteBag.length ? this.noteBag : (this.noteBag = NOTICES.slice().sort(() => Math.random() - 0.5));
      const text = n.shift()!;
      this.showNotice(text, ICON.info);
      this.noteAt = this.lt + 240 + Math.random() * 140;
      if (Math.abs(this.calAt - this.noteAt) < 30) this.noteAt += 40;
    }
    this.schedule();
  };

  private showReminder(): void {
    // the chapter's own reminder first, then the snoozed one coming back, then the rest in turn
    let r = REMINDERS.find((x, i) => x.ch === this.chapter && !this.calShown.has(i));
    if (!r && this.calAgain.length) r = this.calAgain.shift();
    if (!r) {
      if (!this.calBag.length) this.calBag = REMINDERS.filter((x) => x.ch === undefined).sort(() => Math.random() - 0.5);
      r = this.calBag.shift()!;
    }
    this.calShown.add(REMINDERS.indexOf(r));
    if (r.again) this.calAgain.push(r);
    const card = this.q('.dkx-cal');
    for (const id of this.calTimers) window.clearTimeout(id);
    card.classList.remove('is-on', 'is-snoozed');
    this.q('.dkx-cal-t').textContent = r.title;
    this.q('.dkx-cal-w').textContent = r.when;
    void card.offsetWidth;
    card.classList.add('is-on');
    // it waits, the snooze goes down by itself, and it leaves
    this.calTimers = [window.setTimeout(() => card.classList.add('is-snoozed'), 7000), window.setTimeout(() => card.classList.remove('is-on'), 10_500)];
  }

  private showNotice(text: string, icon: string): void {
    const el = this.q('.dkx-notice');
    for (const id of this.noteTimers) window.clearTimeout(id);
    this.noteTimers = [];
    const t = this.q('.dkx-notice-t');
    this.q('.dkx-notice-i').innerHTML = icon;
    if (text === 'vpn') {
      // the attempts keep counting while it is up
      let n = 4;
      t.textContent = `VPN reconnecting… (attempt ${n} of ∞)`;
      for (let k = 1; k <= 3; k++) this.noteTimers.push(window.setTimeout(() => (t.textContent = `VPN reconnecting… (attempt ${++n} of ∞)`), k * 3200));
    } else t.textContent = text;
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    this.noteTimers.push(window.setTimeout(() => el.classList.remove('is-on'), 13_000));
  }

  private renderSearch(): void {
    if (this.searchCh === this.chapter) return;
    this.searchCh = this.chapter;
    this.q('.dkx-search-t').textContent = `Search: “${SEARCHES[this.chapter % SEARCHES.length]}”`;
  }

  /** Every chapter of the day has been sat through, start to finish, this visit. Called once. */
  onWholeDay: (() => void) | null = null;
  private readonly satThrough = new Set<number>();

  private step = (): void => {
    this.commit();
    let due = 0;
    while (this.ei < this.story.events.length && this.story.events[this.ei].t <= this.t) {
      const e = this.story.events[this.ei++];
      // a chapter begins, so the one before it is done; seek() always lands on a chapter's start, so it was a whole one
      if (e.k === 'chapter' && this.t > 0 && e.i !== this.chapter) {
        const had = this.satThrough.size;
        this.satThrough.add(this.chapter);
        const all = this.story.chapters.length;
        if (had === all - 1 && this.satThrough.size === all) this.onWholeDay?.();
      }
      this.apply(e);
      due++;
    }
    if (this.ei >= this.story.events.length && this.t >= this.story.loop) {
      // the day starts again from an empty inbox (it is empty by now)
      this.t -= this.story.loop;
      this.ei = 0;
      this.inbox = [];
      this.fresh.clear();
    }
    if (due) this.renderAll(!this.still() && due <= 4 && !document.hidden);
    this.schedule();
  };

  /** Jumps the story to a point, replaying it without animation. */
  private seek(t: number): void {
    this.t = t;
    this.ei = 0;
    this.inbox = [];
    this.unread.clear();
    this.flagged.clear();
    this.replied.clear();
    this.arrived.clear();
    this.pingLog = [];
    for (const row of this.rows.values()) row.el.remove(); // their arrival times belong to the old position
    this.rows.clear();
    while (this.ei < this.story.events.length && this.story.events[this.ei].t <= t) this.apply(this.story.events[this.ei++]);
    this.sel = -1;
    this.status = '';
  }

  private apply(ev: DeskEv): void {
    const id = ev.i;
    switch (ev.k) {
      case 'mail':
        this.inbox.unshift(id);
        this.unread.add(id);
        this.arrived.set(id, ev.t);
        this.fresh.add(id);
        break;
      case 'read':
        this.unread.delete(id);
        break;
      case 'sel':
        this.sel = id;
        this.unread.delete(id);
        break;
      case 'unsel':
        if (this.sel === id) this.sel = -1;
        break;
      case 'flag':
        this.flagged.add(id);
        break;
      case 'reply': {
        this.replied.add(id);
        this.sent++;
        const m = this.story.mails[id];
        this.status = `Sent: “${m.reply || 'Re: ' + m.subj}”`;
        this.statusUntil = this.t + 7;
        break;
      }
      case 'del':
      case 'arch':
        if (this.inbox.includes(id)) {
          this.inbox.splice(this.inbox.indexOf(id), 1);
          this.gone.set(id, ev.k);
          if (ev.k === 'del') this.deleted++;
          else this.archived++;
        }
        if (this.sel === id) this.sel = -1;
        this.flagged.delete(id);
        this.replied.delete(id);
        break;
      case 'typing':
        this.showTyping(this.story.pings[id].from);
        break;
      case 'ping':
        this.pingLog.push(this.story.pings[id]);
        if (this.pingLog.length > 12) this.pingLog.shift();
        this.freshPings++;
        break;
      case 'chapter':
        this.chapter = id;
        this.noteChanged = true;
        break;
    }
  }

  // ------------------------------------------------------------------ rendering

  private onResize = (): void => {
    if (!this.active) return;
    this.layout();
    this.renderAll(false);
  };

  private onMotion = (e: MediaQueryListEvent): void => {
    this.reduced = e.matches;
    this.root.classList.toggle('dkx-still', this.still());
  };

  private onVisibility = (): void => {
    this.commit();
    if (document.hidden) this.courier?.stop();
    if (!document.hidden && this.active) this.step();
    else this.schedule();
  };

  private layout(): void {
    this.rowH = this.phoneQuery?.matches ? 64 : 54;
    this.root.style.setProperty('--dkx-row', `${this.rowH}px`);
    this.visibleRows = Math.max(3, Math.ceil(this.list.clientHeight / this.rowH) + 1);
  }

  private renderAll(anim: boolean): void {
    if (!this.active) {
      this.fresh.clear();
      this.gone.clear();
      this.freshPings = 0;
      return;
    }
    this.root.classList.toggle('dkx-still', !anim || this.still());
    this.renderList(anim);
    this.renderCounts();
    this.renderPings(anim);
    this.renderEmpty();
    if (this.noteChanged) {
      this.noteChanged = false;
      const c = this.story.chapters[this.chapter];
      const note = this.q('.dkx-note-text');
      note.textContent = c.note;
      if (anim) this.fadeIn(note);
    }
    this.renderStatus(anim);
    this.renderSearch();
    this.renderBattery();
  }

  private fadeIn(el: HTMLElement): void {
    el.classList.remove('dkx-fade');
    void el.offsetWidth;
    el.classList.add('dkx-fade');
  }

  private clockText(t: number): string {
    const d = new Date(Date.now() - (this.t - t) * 1000);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  private makeRow(id: number): HTMLDivElement {
    const m = this.story.mails[id];
    const el = document.createElement('div');
    el.className = 'dkx-row';
    el.innerHTML =
      `<i class="dkx-dot"></i><div class="dkx-l1"><b class="dkx-from">${esc(m.from)}</b>` +
      `<span class="dkx-ic">${m.clip ? `<i class="dkx-clip">${ICON.clip}</i>` : ''}<i class="dkx-rep">${ICON.reply}</i><i class="dkx-flag">${ICON.flag}</i></span>` +
      `<span class="dkx-time">${this.clockText(this.arrived.get(id) ?? this.t)}</span></div>` +
      `<div class="dkx-l2"><span class="dkx-subj">${esc(m.subj)}</span>${m.snip ? `<span class="dkx-snip"><i> — </i>${esc(m.snip)}</span>` : ''}</div>`;
    return el;
  }

  private place(row: Row, slot: number): void {
    row.slot = slot;
    row.el.style.setProperty('--y', `${slot * this.rowH}px`);
    row.el.style.setProperty('--i', String(slot));
  }

  private renderList(anim: boolean): void {
    const show = this.inbox.slice(0, this.visibleRows);
    const keep = new Set(show);
    // rows that left the list: deleted to the left, archived to the right, or pushed below the fold
    for (const [id, row] of this.rows) {
      if (keep.has(id)) continue;
      this.rows.delete(id);
      const how = this.gone.get(id);
      if (!anim) {
        row.el.remove();
        continue;
      }
      row.el.classList.add(how === 'del' ? 'is-del' : how === 'arch' ? 'is-arch' : 'is-below');
      if (!how) this.place(row, this.visibleRows);
      window.setTimeout(() => row.el.remove(), 700);
    }
    const entering: Array<[Row, number]> = [];
    show.forEach((id, slot) => {
      let row = this.rows.get(id);
      if (!row) {
        row = { el: this.makeRow(id), slot };
        this.rows.set(id, row);
        if (anim) {
          // arrivals drop in from just above their slot; rows uncovered from below simply fade in
          row.el.classList.add('is-enter');
          if (this.fresh.has(id)) row.el.style.setProperty('--y', `${(slot - 0.6) * this.rowH}px`);
          else row.el.style.setProperty('--y', `${slot * this.rowH}px`);
          entering.push([row, slot]);
        }
        this.list.appendChild(row.el);
      }
      const el = row.el;
      el.classList.toggle('is-unread', this.unread.has(id));
      el.classList.toggle('is-flagged', this.flagged.has(id));
      el.classList.toggle('is-replied', this.replied.has(id));
      el.classList.toggle('is-sel', this.sel === id);
      if (!entering.some(([r]) => r === row)) this.place(row, slot);
    });
    if (entering.length) {
      void this.list.offsetWidth; // commit the start position, then ease to the slot
      for (const [row, slot] of entering) {
        row.el.classList.remove('is-enter');
        this.place(row, slot);
      }
    }
    this.fresh.clear();
    this.gone.clear();
  }

  private renderCounts(): void {
    const n = this.inbox.length;
    const u = this.inbox.filter((id) => this.unread.has(id)).length;
    const fmt = (v: number) => v.toLocaleString();
    this.q('.dkx-c-inbox').textContent = u && !this.zero ? String(u) : '';
    this.q('.dkx-c-flag').textContent = this.flagged.size ? String(this.flagged.size) : '';
    this.q('.dkx-c-sent').textContent = fmt(this.sent + 1204);
    this.q('.dkx-c-arch').textContent = fmt(ARCHIVE_BASE + this.archived);
    this.q('.dkx-c-trash').textContent = fmt(this.deleted);
    this.q('.dkx-count').textContent = this.zero ? 'Focus mode · everything else is waiting' : n ? `${n} conversation${n === 1 ? '' : 's'} · ${u} unread` : 'Nothing here';
  }

  private renderEmpty(): void {
    const empty = this.q('.dkx-empty');
    if (empty.classList.contains('is-sprint')) return;
    empty.classList.toggle('is-on', this.inbox.length === 0);
  }

  private renderPings(anim: boolean): void {
    const box = this.pingsEl;
    const want = this.pingLog.slice(-6);
    const before = new Map<Element, number>();
    if (anim) for (const el of box.children) before.set(el, (el as HTMLElement).offsetTop);
    const have = box.children.length;
    // rebuild only what changed: append the new bubbles, drop the oldest
    const add = Math.min(this.freshPings, want.length);
    if (!anim || add === 0 || have === 0) {
      box.innerHTML = want.map((p) => this.bubble(p.from, p.text)).join('');
    } else {
      for (const p of want.slice(-add)) box.insertAdjacentHTML('beforeend', this.bubble(p.from, p.text));
      while (box.children.length > want.length) box.firstElementChild?.remove();
    }
    if (anim && add) {
      // the older bubbles glide up to make room instead of jumping
      const els = [...box.children] as HTMLElement[];
      for (const el of els) {
        const was = before.get(el);
        el.style.transition = 'none';
        el.style.transform = was === undefined ? 'translateY(10px)' : `translateY(${was - el.offsetTop}px)`;
        if (was === undefined) el.style.opacity = '0';
      }
      void box.offsetWidth;
      for (const el of els) {
        el.style.transition = '';
        el.style.transform = '';
        el.style.opacity = '';
      }
      this.q('.dkx-typing').classList.remove('is-on');
    }
    this.freshPings = 0;
  }

  private bubble(from: string, text: string): string {
    const initials = from.replace(/[’']s\b/g, '').split(/\s+/).filter((w) => /^[A-Za-z]/.test(w) && !/^(the|of|your|and)$/i.test(w)).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || from[0];
    let h = 0;
    for (const c of from) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return `<div class="dkx-ping"><i class="dkx-av" style="--h:${h % 360}">${esc(initials)}</i><div class="dkx-pb"><b>${esc(from)}</b><span>${esc(text)}</span></div></div>`;
  }

  private showTyping(from: string): void {
    if (this.still() || document.hidden || !this.active) return;
    const el = this.q('.dkx-typing');
    this.q('.dkx-typing-who').textContent = from;
    el.classList.add('is-on');
    window.clearTimeout(this.typingTimer);
    this.typingTimer = window.setTimeout(() => el.classList.remove('is-on'), 2600);
  }

  private renderStatus(anim: boolean): void {
    const live = this.status && this.t < this.statusUntil;
    const text = live ? this.status : this.story.chapters[this.chapter].status;
    const el = this.q('.dkx-status-text');
    if (el.textContent !== text) {
      el.textContent = text;
      if (anim) this.fadeIn(el);
    }
    window.clearTimeout(this.statusTimer);
    if (live) this.statusTimer = window.setTimeout(() => this.renderStatus(!this.still()), (this.statusUntil - this.t) * 1000 + 50);
  }

  private flashStatus(text: string): void {
    this.status = text;
    this.statusUntil = this.t + 7;
    this.renderStatus(!this.still());
  }

  private applyWeather(): void {
    const moon = this.night > 0.5;
    const w = this.weather;
    const icon = w === 'rain' ? ICON.cloud : w === 'mist' ? ICON.fog : moon ? ICON.moon : ICON.sun;
    const word = w === 'rain' ? 'Rain' : w === 'mist' ? 'Fog' : w === 'starlight' ? (moon ? 'Starry' : 'Clear') : moon ? 'Clear night' : 'Sunny';
    this.q('.dkx-wx').innerHTML = `${icon}<span>${word}</span>`;
  }

  /** The menu bar clock: real local time, redrawn once a minute. */
  private tickClock = (): void => {
    const d = new Date();
    const day = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    this.q('.dkx-clock').textContent = `${day}  ${time}`;
    this.q('.dkx-mclock').textContent = time;
    window.clearTimeout(this.clockTimer);
    if (this.active) this.clockTimer = window.setTimeout(this.tickClock, 60_000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 50);
  };

  private template(): string {
    const folder = (icon: string, name: string, cls: string, extra = '', count = '') => `<li${extra}>${icon}<span>${name}</span><em class="${cls}">${count}</em></li>`;
    return `
<div class="dkx-menubar">
  <span class="dkx-menu-l"><i class="dkx-mark">${ICON.mark}</i><b>Pouch</b><span>File</span><span>Edit</span><span>View</span><span>Mailbox</span><span>Help</span></span>
  <span class="dkx-clock"></span>
  <span class="dkx-menu-r"><span class="dkx-wx"></span><span class="dkx-pct"></span><i class="dkx-batt">${ICON.battery}</i></span>
</div>
<section class="dkx-win dkx-mail">
  <header class="dkx-title"><i>${ICON.pouch}</i><span>Inbox — Pouch</span><i class="dkx-more">${ICON.dots}</i></header>
  <div class="dkx-body">
    <nav class="dkx-side">
      <ul>
        ${folder(ICON.inbox, 'Inbox', 'dkx-c-inbox', ' class="is-cur"')}
        ${folder(ICON.flag, 'Flagged', 'dkx-c-flag')}
        ${folder(ICON.draft, 'Drafts', '', '', String(DRAFTS))}
        ${folder(ICON.sent, 'Sent', 'dkx-c-sent')}
        ${folder(ICON.archive, 'Archive', 'dkx-c-arch')}
        ${folder(ICON.trash, 'Trash', 'dkx-c-trash')}
      </ul>
      <p>Folders</p>
      <ul class="dkx-sub">
        ${folder(ICON.folder, 'Cables', '')}
        ${folder(ICON.folder, 'Taskers', '')}
        ${folder(ICON.folder, 'Receipts', '')}
        ${folder(ICON.folder, 'Someday', '')}
      </ul>
    </nav>
    <div class="dkx-main">
      <div class="dkx-tools"><span class="dkx-search">${ICON.search}<span class="dkx-search-t"></span></span>
        <span class="dkx-tool">${ICON.archive}</span><span class="dkx-tool">${ICON.trash}</span><span class="dkx-tool">${ICON.reply}</span><span class="dkx-tool">${ICON.flag}</span></div>
      <div class="dkx-notice"><i class="dkx-notice-i"></i><span class="dkx-notice-t"></span></div>
      <div class="dkx-head"><b>Inbox</b><span class="dkx-count"></span><span class="dkx-mclock"></span></div>
      <div class="dkx-list"></div>
      <div class="dkx-empty"><b class="dkx-e-n">Inbox zero.</b><span class="dkx-e-s">Nothing here. Savor it.</span><b class="dkx-z-n">Inbox: 0</b><span class="dkx-z-s">Sprint complete. Everything else is waiting politely.</span></div>
      <footer class="dkx-status"><span class="dkx-status-text"></span><span>Drafts ${DRAFTS}</span></footer>
    </div>
  </div>
</section>
<section class="dkx-win dkx-chat">
  <header class="dkx-title"><i>${ICON.dots}</i><span>Pings</span></header>
  <div class="dkx-pings"></div>
  <div class="dkx-typing"><span class="dkx-typing-who"></span> is typing<i></i><i></i><i></i></div>
</section>
<div class="dkx-note"><div class="dkx-note-text"></div></div>
<div class="dkx-cal">
  <header><i>${ICON.cal}</i><span>Agenda</span><em>now</em></header>
  <b class="dkx-cal-t"></b><span class="dkx-cal-w"></span>
  <div class="dkx-cal-btns"><span class="dkx-cal-snooze">Snooze 5 min</span><span>Dismiss</span></div>
  <p class="dkx-cal-done">Snoozed. Courage.</p>
</div>
<div class="dkx-icons">
  <figure>${ICON.mug}<figcaption>Mug</figcaption></figure>
  <figure>${ICON.doc}<figcaption>Bid list FINAL v7</figcaption></figure>
  <figure>${ICON.dir}<figcaption>Receipts (all)</figcaption></figure>
  <figure>${ICON.doc}<figcaption>Talking points (old)</figcaption></figure>
</div>`;
  }
}
