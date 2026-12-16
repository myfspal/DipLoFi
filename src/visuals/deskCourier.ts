/**
 * Inbox Desk's very rare visit (encounters.ts: rare:inboxBurnBag): the Diplomatic Courier from 8-Bit
 * Quest rises from the bottom edge of the screen, makes his offer in his own pixel font, holds up a
 * burn bag, waves, and sinks away. About 14 seconds; nothing to press (owner, 16 Dec 2026): he never
 * takes focus or the pointer, and Esc sends him off early.
 *
 * He stands at the right, left of the "Show controls" button in Zen, or on the top edge of the
 * control bar when it is up, so he never covers the timer. Reduced motion and Low Power: the whole
 * scene fades in still, waits, and fades out. One small canvas, drawn only while he is there and
 * removed afterwards.
 */
import { BODY, drawRows, drawText, FACE_AWAKE, HEAD, INK, LEGS, LINE, POUCH, SPRITE_H, SPRITE_W, textWidth, wrap } from '../ui/pixelCourier';

export const COURIER_LINE = "It looks like you're trying to get to inbox zero. Would you like help putting your computer in a burn bag?";

/** CSS pixels per canvas pixel. */
const U = 2;
const PAD = 7;
const C_FRAME = '#f4efe4';
const C_BEVEL = '#33429c';
const C_BOX = '#0b1244';
const C_SHADOW = '#040828';

/** The burn bag: a paper sack with a folded top, red and white diagonal stripes and a plain label. */
const BAG: string[] = (() => {
  const rows = ['.kkkkkkkkk.', 'kkkkkkkkkkk', '.KKKKKKKKK.'];
  for (let j = 0; j < 10; j++) {
    let row = '';
    for (let i = 0; i < 11; i++) {
      const label = j >= 3 && j <= 5 && i >= 2 && i <= 8;
      row += label ? (j === 4 && i >= 3 && i <= 7 ? 'L' : 'w') : (i + j) % 4 < 2 ? 'R' : 'W';
    }
    rows.push(row);
  }
  return rows;
})();
const BAG_INK: Record<string, string> = { R: '#c23b2e', W: '#f1e9dc', w: '#fbf7ef', L: '#8a8478', k: '#d8c9a3', K: '#b5a47c' };

/** When each character appears, counted from the start of the line (the 8-Bit Quest opening's pace). */
const TYPE_AT: number[] = (() => {
  const out: number[] = [];
  let t = 0;
  for (const ch of COURIER_LINE) {
    out.push(t);
    t += 34 + (ch === '.' ? 150 : ch === ',' ? 220 : 0);
  }
  return out;
})();

// Timeline (ms)
const T_PEEK = 600; // cap and eyes over the edge
const T_UP = 1500; // the rest of him follows
const T_UP_END = 2100;
const T_BUBBLE = 2400;
const T_TYPED = T_BUBBLE + TYPE_AT[TYPE_AT.length - 1];
const HOLD_MS = 6000;
const LEAVE_MS = 1300;
/** Still (reduced motion, Low Power): fade in, wait, fade out. */
const STILL_IN = 400;
const STILL_HOLD = 8600;
const STILL_OUT = 600;

const ease = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) * (1 - x));

interface Layout {
  key: string;
  s: number; // canvas pixels per sprite pixel
  left: number; // canvas origin, in canvas pixels from the viewport's top left
  top: number;
  base: number; // baseline: the courier is cut off below it
  sx: number; // sprite's left
  lines: string[];
  bx: number;
  by: number;
  bw: number;
  bh: number;
}

export class DeskCourier {
  /** Called once a visit, when he starts to speak. */
  onSeen: (() => void) | null = null;
  private cv: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private t0 = 0;
  private still = false;
  private leaveAt = Infinity;
  private seen = false;
  private lay: Layout | null = null;
  /** What the canvas shows now: nothing is redrawn while it would not change (the hold, the still scene). */
  private drawn = '';

  constructor(private parent: HTMLElement) {}

  get showing(): boolean {
    return this.cv !== null;
  }

  show(still: boolean): void {
    this.stop();
    const cv = document.createElement('canvas');
    cv.className = 'dkx-courier';
    cv.setAttribute('aria-hidden', 'true');
    this.ctx = cv.getContext('2d');
    if (!this.ctx) return;
    this.cv = cv;
    this.parent.appendChild(cv);
    this.still = still;
    this.seen = false;
    this.lay = null;
    this.drawn = '';
    this.t0 = performance.now();
    this.leaveAt = still ? STILL_IN + STILL_HOLD : T_TYPED + HOLD_MS;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Esc (or Quiet hours, or a sprint's sweep): on his way now. True when this sent him (not when already going). */
  leave(): boolean {
    if (!this.cv) return false;
    const t = performance.now() - this.t0;
    if (t >= this.leaveAt) return false; // already going: the key belongs to the next step of the ladder
    this.leaveAt = t;
    return true;
  }

  /** Gone at once (the scene closed, or the tab was hidden). */
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.cv?.remove();
    this.cv = null;
    this.ctx = null;
  }

  /** Where he stands: on the control bar's top edge when it is up, else at the screen's bottom edge. */
  private anchor(): { base: number; right: number } {
    // Layout reads are not free: once every quarter second is enough to follow the bar, and a resize reads afresh.
    const now = performance.now();
    const vk = window.innerWidth * 100000 + window.innerHeight;
    if (this.anc && now - this.anc.at < 250 && this.anc.vk === vk) return this.anc.v;
    const v = this.readAnchor();
    this.anc = { at: now, vk, v };
    return v;
  }

  private anc: { at: number; vk: number; v: { base: number; right: number } } | null = null;

  private readAnchor(): { base: number; right: number } {
    const vh = window.innerHeight;
    const shown = (id: string): DOMRect | null => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.top < vh - 1 && cs.visibility !== 'hidden' && +cs.opacity > 0.05 ? r : null;
    };
    const bar = shown('control-dock') || shown('resting-line');
    if (bar) return { base: bar.top - 4, right: bar.right - 12 };
    const pill = shown('btn-zen-restore');
    return { base: vh, right: pill && pill.top > vh * 0.6 ? pill.left - 20 : window.innerWidth - 24 };
  }

  private layout(): Layout {
    const { base, right } = this.anchor();
    const vw = window.innerWidth;
    const key = `${vw}x${window.innerHeight}:${Math.round(base)}:${Math.round(right)}`;
    if (this.lay && this.lay.key === key) return this.lay;
    const s = vw < 600 ? 2 : 3;
    const B = Math.floor(base / U);
    const R = Math.floor(right / U);
    const sx = R - SPRITE_W * s;
    const top = B - SPRITE_H * s;
    const maxW = Math.min(176, Math.floor(vw / U) - 24);
    const lines = wrap(COURIER_LINE, maxW - PAD * 2);
    const bw = Math.max(...lines.map(textWidth)) + PAD * 2;
    const bh = lines.length * LINE + PAD * 2 - 3;
    const bx = Math.max(8, sx - bw + 6);
    const by = Math.max(8, top - bh - 12);
    const left = Math.min(bx, sx - 10 * s) - 1;
    const width = Math.max(bx + bw + 4, R + 2) - left;
    const height = Math.max(1, B - (by - 1));
    const cv = this.cv!;
    cv.width = width;
    cv.height = height;
    cv.style.left = `${left * U}px`;
    cv.style.top = `${(by - 1) * U}px`;
    cv.style.width = `${width * U}px`;
    cv.style.height = `${height * U}px`;
    this.lay = { key, s, left, top: by - 1, base: B, sx, lines, bx, by, bw, bh };
    return this.lay;
  }

  private frame = (now: number): void => {
    const ctx = this.ctx;
    if (!ctx || !this.cv) return;
    const t = now - this.t0;
    let rise: number;
    let chars: number;
    let bubble: number;
    let bag: boolean;
    let wave = false;
    let fade = 1;
    if (this.still) {
      const out = (t - this.leaveAt) / STILL_OUT;
      if (out >= 1) return this.stop();
      fade = Math.min(ease(t / STILL_IN), 1 - Math.max(0, out));
      rise = 1;
      chars = COURIER_LINE.length;
      bubble = 1;
      bag = true;
    } else {
      const l = (t - this.leaveAt) / LEAVE_MS;
      if (l >= 1) return this.stop();
      rise = t < T_UP ? 0.38 * ease(t / T_PEEK) : 0.38 + 0.62 * ease((t - T_UP) / (T_UP_END - T_UP));
      const typed = t - T_BUBBLE;
      chars = typed < 0 ? 0 : TYPE_AT.findIndex((x) => x > typed);
      if (chars < 0) chars = COURIER_LINE.length;
      bubble = typed < 0 ? 0 : 1;
      bag = t >= T_TYPED;
      if (l > 0) {
        // the bubble fades first; he waves, then sinks out of sight
        bubble = Math.max(0, 1 - l / 0.4);
        wave = Math.floor(l * 6) % 2 === 0;
        bag = false;
        rise = Math.min(rise, 1 - ease((l - 0.3) / 0.7));
      }
    }
    if (bubble > 0 && !this.seen) {
      this.seen = true;
      this.onSeen?.();
    }
    const L = this.layout();
    this.cv.style.opacity = fade.toFixed(3);
    const state = `${L.key}|${rise.toFixed(3)}|${chars}|${bubble.toFixed(2)}|${bag}|${wave}`;
    if (state === this.drawn) {
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    this.drawn = state;
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);

    // the courier, cut off at the baseline (the canvas ends there)
    const s = L.s;
    const x = L.sx - L.left;
    const y = L.base - L.top - Math.round(SPRITE_H * s * rise);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    drawRows(ctx, [...HEAD, ...FACE_AWAKE, ...BODY, ...LEGS], 0, 0);
    drawRows(ctx, POUCH, 0, 7);
    if (wave) {
      ctx.fillStyle = INK.s;
      ctx.fillRect(-1, 5, 1, 3);
      ctx.fillRect(-2, 3, 1, 2);
    }
    if (bag) {
      BAG.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const c = BAG_INK[row[i]];
          if (!c) continue;
          ctx.fillStyle = c;
          ctx.fillRect(i - 10, j + 3, 1, 1);
        }
      });
      ctx.fillStyle = INK.s;
      ctx.fillRect(-1, 9, 2, 1);
    }
    ctx.restore();

    if (bubble > 0) {
      // the 8-Bit Quest dialogue box: light frame with clipped corners, a blue line, deep blue inside
      ctx.globalAlpha = bubble;
      const bx = L.bx - L.left;
      const by = L.by - L.top;
      const { bw, bh } = L;
      const box = (c: string, i: number): void => {
        ctx.fillStyle = c;
        ctx.fillRect(bx + 2 + i, by + i, bw - 4 - 2 * i, bh - 2 * i);
        ctx.fillRect(bx + i, by + 2 + i, bw - 2 * i, bh - 4 - 2 * i);
        ctx.fillRect(bx + 1 + i, by + 1 + i, bw - 2 - 2 * i, bh - 2 - 2 * i);
      };
      ctx.fillStyle = 'rgba(4, 8, 40, 0.35)';
      ctx.fillRect(bx + 3, by + 3, bw, bh);
      box(C_FRAME, 0);
      box(C_BEVEL, 2);
      box(C_BOX, 3);
      const tx = bx + bw - 22; // the tail, stepping down towards him
      for (let k = 0; k < 7; k++) {
        ctx.fillStyle = C_FRAME;
        ctx.fillRect(tx + k, by + bh - 1 + k, 8 - k, 1);
        if (k < 5) {
          ctx.fillStyle = C_BOX;
          ctx.fillRect(tx + k + 1, by + bh - 3 + k, 6 - k, 1);
        }
      }
      let left = chars;
      let ty = by + PAD;
      for (const line of L.lines) {
        if (left > 0) {
          ctx.fillStyle = C_SHADOW;
          drawText(ctx, line, bx + PAD + 1, ty + 1, left);
          ctx.fillStyle = C_FRAME;
          drawText(ctx, line, bx + PAD, ty, left);
        }
        left -= line.length + 1;
        ty += LINE;
      }
      ctx.globalAlpha = 1;
    }
    this.raf = requestAnimationFrame(this.frame);
  };
}
