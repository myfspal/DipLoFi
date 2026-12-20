/**
 * Far Station, the Arrival Window: the notice board on the shuttle's window. Smoked glass with warm
 * white type in the app's own mono face, centred on the frame's top edge. It shows one whole line at a
 * time; lines change with a slow fade and never scroll.
 *
 * What it shows, highest first: an encounter's line, then the timer's, then the arrangement's, then the
 * standing rotation (one line every 40 s). Any line stays up for at least 12 s, and an event line for
 * 20 s; up to three events wait their turn. A sprint's countdown updates in place.
 *
 * It only ever shows the lines below (all drafts for the owner's review). It never shows a cable code, a
 * share link, a pouch name or anything typed. Screen readers hear the timer, Quiet hours and encounter
 * lines once, through a polite live region; the rotation and the arrangement's lines stay silent.
 * Reduced motion: lines swap without the fade. Quiet hours: the board dims to half.
 *
 * One DOM element over the scene, below the CRT filter and the interface (as pfNote.ts is); it never
 * takes focus or the pointer. The renderer shows it on Far Station only and removes it on leaving, in
 * audio-only mode and when the scene stops.
 */

/** Every line the board can show (the owner's copy, 19 Dec 2026). Each fits in 44 characters. */
export const FS_BOARD = {
  rotation: [
    'NOW APPROACHING FAR STATION · BERTH 2',
    'DISTANCE FROM HOME · 4.2 LIGHT-YEARS',
    'STATION TIME {time}',
    'PLEASE KEEP YOUR POUCH WITH YOU',
    'COURIER SHUTTLE 7 · ON TIME',
    'CONSULAR ARRIVALS · BERTH 2',
    'NO DUTY-FREE ON THIS SERVICE',
    'CABIN PRESSURE: DIPLOMATIC',
    'WE HOPE YOU ENJOYED CRYO',
  ],
  welcome: 'WELCOME ABOARD · NEXT STOP FAR STATION',
  section: {
    build: 'APPROACH LANE CLEAR · VAR APPROVED',
    peak: 'THE RING IS LIT FOR THE NIGHT WATCH',
    breakdown: 'HOLDING · TRAFFIC AT THE DOCK',
    outro: 'LIGHTS DIMMING ON DECK 2',
  } as Record<string, string>,
  eta: 'ARRIVING IN {n} MIN',
  final: 'FINAL APPROACH · PLEASE STOW YOUR POUCH',
  done: 'TRANSMISSION RECEIVED FROM POST',
  breakOn: 'SHORT HOLD · STRETCH YOUR LEGS',
  breakOff: 'CLEARED TO CONTINUE',
  reset: 'APPROACH ABORTED · GOING AROUND',
  quietOn: 'QUIET HOURS · CABIN LIGHTS LOW',
  quietOff: 'CABIN LIGHTS UP · GOOD MORNING',
};

/**
 * Set a board line so that, when it has to wrap, it breaks at a ' · ' first: each part is an inline block
 * (it still wraps inside if it must). The text itself, textContent included, is unchanged.
 */
function setBoardText(el: HTMLElement, line: string): void {
  const parts = line.split(' · ');
  if (parts.length < 2) { el.textContent = line; return; }
  el.textContent = '';
  parts.forEach((p, i) => {
    const span = document.createElement('span');
    span.className = 'fs-board-part';
    span.textContent = i < parts.length - 1 ? `${p} ·` : p;
    el.append(span);
    if (i < parts.length - 1) el.append(' ');
  });
}

/** The window's metrics, in screen heights: the same numbers as fsWindow in glsl/farStation.ts. */
export const FS_FRAME = { side: [0.018, 0.044], top: [0.055, 0.049], radius: [0.08, 0.167] } as const;

const ROTATE_S = 40;
const MIN_HOLD_S = 12;
const EVENT_S = 20;
const SECTION_GAP_S = 120;
const FADE_MS = 600;
const MAX_QUEUE = 3;

/** Priorities: higher shows first. */
const P_SECTION = 1;
const P_TIMER = 2;
export const P_ENCOUNTER = 3;

interface Line { key: string; text: string; prio: number; speak: boolean }

/** The timer, as the board needs it (a structural slice of state.ts TimerState). */
export interface FsTimer { mode: 'focus' | 'break'; focusMinutes: number; remainingSeconds: number; running: boolean; endsAt: number | null; completedSprints: number }

/** Station time for a time-of-day position (dawn 0, golden 1, twilight 2, midnight 3), in minutes past midnight. */
const HOURS = [6, 17, 20, 24, 30];
export function stationMinutes(tod: number): number {
  const p = ((tod % 4) + 4) % 4;
  const i = Math.floor(p);
  return Math.round((HOURS[i] + (HOURS[i + 1] - HOURS[i]) * (p - i)) * 60) % 1440;
}

function hhmm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export class FsBoard {
  private el: HTMLDivElement | null = null;
  private textEl: HTMLSpanElement | null = null;
  private readonly live: HTMLDivElement;
  private placed = '';

  private t = 0; // seconds on the station this visit
  private shownAt = 0;
  private cur: Line | null = null;
  private queue: Line[] = [];
  private sectionAt: Record<string, number> = {};
  private quiet = false;
  private timer: FsTimer | null = null;
  private swapTimer = 0;
  private reducedMotion = false;

  constructor() {
    this.live = document.createElement('div');
    this.live.setAttribute('role', 'status');
    this.live.setAttribute('aria-live', 'polite');
    this.live.className = 'sr-only';
    Object.assign(this.live.style, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' });
    document.body.appendChild(this.live);
  }

  get showing(): boolean { return this.el !== null; }
  /** The line on the board now (tests). */
  get line(): string { return this.cur?.text ?? ''; }

  /** Arriving: the board lights with the welcome line, and the rotation starts from the top. */
  private start(): void {
    const el = document.createElement('div');
    el.className = 'fs-board';
    el.setAttribute('aria-hidden', 'true');
    const dot = document.createElement('span');
    dot.className = 'fs-board-dot';
    const text = document.createElement('span');
    text.className = 'fs-board-text';
    el.append(dot, text);
    const crt = document.getElementById('crt-overlay');
    document.body.insertBefore(el, crt ?? document.getElementById('app'));
    this.el = el;
    this.textEl = text;
    this.placed = '';
    this.t = 0;
    this.shownAt = -MIN_HOLD_S;
    this.cur = null;
    this.queue = [];
    this.sectionAt = {};
    this.push({ key: 'welcome', text: FS_BOARD.welcome, prio: P_SECTION, speak: false });
  }

  stop(): void {
    window.clearTimeout(this.swapTimer);
    this.el?.remove();
    this.el = null;
    this.textEl = null;
    this.cur = null;
    this.queue = [];
    this.live.textContent = '';
  }

  /** An encounter's line (step 4 sends these). Uppercase, 44 characters at most. */
  say(text: string): void {
    this.push({ key: 'enc:' + text, text, prio: P_ENCOUNTER, speak: true });
  }

  setSection(type: string | null): void {
    const k = type === 'peak2' ? 'peak' : type ?? '';
    const text = FS_BOARD.section[k];
    if (!text || !this.el) return;
    const last = this.sectionAt[k];
    if (last !== undefined && this.t - last < SECTION_GAP_S) return;
    this.sectionAt[k] = this.t;
    this.push({ key: 'sec:' + k, text, prio: P_SECTION, speak: false });
  }

  setQuiet(on: boolean): void {
    if (on === this.quiet) return;
    this.quiet = on;
    this.el?.classList.toggle('is-quiet', on);
    if (this.el) this.push({ key: on ? 'quietOn' : 'quietOff', text: on ? FS_BOARD.quietOn : FS_BOARD.quietOff, prio: P_TIMER, speak: true });
  }

  /** Every timer change: the transitions become lines; the countdown is read each frame. */
  setTimer(t: FsTimer): void {
    const p = this.timer;
    this.timer = { ...t };
    if (!p || !this.el) return;
    const total = t.focusMinutes * 60;
    const ev = (key: keyof typeof FS_BOARD): void => this.push({ key, text: FS_BOARD[key] as string, prio: P_TIMER, speak: true });
    if (t.completedSprints > p.completedSprints) ev('done');
    if (t.mode === 'break' && p.mode === 'focus' && t.running) ev('breakOn');
    else if (t.mode === 'focus' && p.mode === 'break') ev('breakOff');
    else if (t.mode === 'focus' && p.mode === 'focus' && !t.running && t.remainingSeconds >= total && t.completedSprints === p.completedSprints && (p.running || p.remainingSeconds < total)) ev('reset');
  }

  private push(l: Line): void {
    if (this.cur?.key === l.key || this.queue.some((q) => q.key === l.key)) return;
    this.queue.push(l);
    this.queue.sort((a, b) => b.prio - a.prio); // stable: same priority keeps its order
    if (this.queue.length > MAX_QUEUE) this.queue.length = MAX_QUEUE;
  }

  /** The line under the events: the countdown while a sprint runs, otherwise the rotation. */
  private base(tod: number, drift: boolean): Line {
    const t = this.timer;
    if (t && t.running && t.mode === 'focus') {
      const total = t.focusMinutes * 60;
      const left = t.endsAt ? Math.max(0, (t.endsAt - Date.now()) / 1000) : t.remainingSeconds;
      if (total > 0 && 1 - left / total > 0.9) return { key: 'final', text: FS_BOARD.final, prio: 0, speak: true };
      return { key: 'eta', text: FS_BOARD.eta.replace('{n}', String(Math.max(1, Math.ceil(left / 60)))), prio: 0, speak: false };
    }
    const i = Math.floor(this.t / ROTATE_S) % FS_BOARD.rotation.length;
    let text = FS_BOARD.rotation[i];
    if (text.includes('{time}')) text = text.replace('{time}', hhmm(stationMinutes(tod) + (drift ? 0 : this.t / 60)));
    return { key: 'rot:' + i, text, prio: 0, speak: false };
  }

  /** Each frame on Far Station. tod: the sky's time-of-day position; drift: the sky is drifting by itself. */
  update(dt: number, tod: number, drift: boolean, reducedMotion: boolean): void {
    if (!this.el) this.start();
    this.reducedMotion = reducedMotion;
    this.t += Math.max(0, Math.min(dt, 1));
    this.place();
    const held = this.t - this.shownAt;
    const isEvent = !!this.cur && this.cur.prio > 0;
    let next: Line | null = null;
    if (isEvent) {
      if (held >= EVENT_S || (this.queue.length && this.queue[0].prio > this.cur!.prio && held >= MIN_HOLD_S)) next = this.queue.shift() ?? this.base(tod, drift);
    } else if (this.queue.length && (held >= MIN_HOLD_S || this.cur?.key === 'eta' || this.cur?.key === 'final')) {
      next = this.queue.shift()!;
    } else {
      const b = this.base(tod, drift);
      if (!this.cur) next = b;
      else if (b.key === this.cur.key) { if (b.text !== this.cur.text) this.show(b, true); }
      else if (held >= MIN_HOLD_S || this.cur.key === 'eta' || b.key === 'eta') next = b;
    }
    if (next) this.show(next, false);
  }

  private show(l: Line, inPlace: boolean): void {
    const text = this.textEl;
    if (!text) return;
    const fresh = !this.cur || this.cur.key !== l.key;
    this.cur = l;
    if (fresh) this.shownAt = this.t;
    if (l.speak && fresh) this.live.textContent = l.text;
    window.clearTimeout(this.swapTimer);
    if (inPlace || this.reducedMotion || !text.textContent) {
      text.style.opacity = '1';
      setBoardText(text, l.text);
      return;
    }
    text.style.opacity = '0';
    this.swapTimer = window.setTimeout(() => {
      if (this.textEl !== text || this.cur !== l) return;
      setBoardText(text, l.text);
      text.style.opacity = '1';
    }, FADE_MS);
  }

  /** Centre the board on the window's top edge, as wide as the glass allows. */
  private place(): void {
    const el = this.el;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const key = `${vw}x${vh}`;
    if (key === this.placed) return;
    this.placed = key;
    const fw = Math.max(0, Math.min(1, (vw / Math.max(1, vh) - 0.7) / 0.5));
    const side = (FS_FRAME.side[0] + (FS_FRAME.side[1] - FS_FRAME.side[0]) * fw) * vh;
    const top = (FS_FRAME.top[0] + (FS_FRAME.top[1] - FS_FRAME.top[0]) * fw) * vh;
    el.style.top = `${Math.round(top)}px`;
    // on a narrow phone, keep the board's ends clear of the glass's rounded top corners (v5.3)
    const corner = vw < 480 ? (FS_FRAME.radius[0] + (FS_FRAME.radius[1] - FS_FRAME.radius[0]) * fw) * vh * 0.6 : 0;
    el.style.maxWidth = `${Math.round(Math.min(820, vw - 2 * (side + corner) - 24))}px`;
  }
}
