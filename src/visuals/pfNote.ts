/**
 * 8-Bit Woods: a message shown in the 8-Bit Quest opening's own dialogue box (the light frame with
 * clipped corners, the blue line, deep blue inside, the pixel font typed out at the same pace, the
 * brass marker once it is all there). Used by the rare message in a bottle (pfEncounter.ts: bottle).
 *
 * One small canvas over the scene, above both scene canvases and below the CRT filter and the
 * interface, as the opening is; it never takes focus or the pointer. Centred across the screen, in
 * the sky above the courier, clear of the top bar. Reduced motion: shown whole, then faded. Esc
 * (main.ts, through the renderer) closes it early. Screen readers hear the message once.
 */
import { drawText, LINE, textWidth, wrap } from '../ui/pixelCourier';

const C_FRAME = '#f4efe4';
const C_BEVEL = '#33429c';
const C_BOX = '#0b1244';
const C_SHADOW = '#040828';
const C_BRASS = '#e2c27c';
const PAD = 10;
const IN_MS = 250;
const HOLD_MS = 5200; // after the last character
const OUT_MS = 500;
const STILL_MS = 8600;

/** When each character appears, counted from the start (the 8-Bit Quest opening's pace). */
function typingTimes(text: string): number[] {
  const out: number[] = [];
  let t = 0;
  for (const ch of text) {
    out.push(t);
    t += 34 + (ch === '.' ? 150 : ch === ',' ? 220 : 0);
  }
  return out;
}

/** How long a message stays up, in ms (the encounter holds its reading pose for this long). */
export function noteMs(text: string, still: boolean): number {
  if (still) return STILL_MS + OUT_MS;
  const times = typingTimes(text);
  return IN_MS + times[times.length - 1] + HOLD_MS + OUT_MS;
}

export class PfNote {
  private cv: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private t0 = 0;
  private text = '';
  private times: number[] = [];
  private still = false;
  private endAt = 0;
  private drawn = '';
  private lines: string[] = [];
  private readonly live: HTMLDivElement;

  constructor() {
    this.live = document.createElement('div');
    this.live.setAttribute('role', 'status');
    this.live.setAttribute('aria-live', 'polite');
    this.live.className = 'sr-only';
    // kept off screen without depending on a stylesheet
    Object.assign(this.live.style, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' });
    document.body.appendChild(this.live);
  }

  get showing(): boolean {
    return this.cv !== null;
  }

  show(text: string, still: boolean): void {
    this.stop();
    const cv = document.createElement('canvas');
    cv.className = 'pf-note';
    cv.setAttribute('aria-hidden', 'true');
    Object.assign(cv.style, { position: 'fixed', zIndex: '1', pointerEvents: 'none', imageRendering: 'pixelated', opacity: '0' });
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    this.cv = cv;
    this.ctx = ctx;
    const crt = document.getElementById('crt-overlay');
    document.body.insertBefore(cv, crt ?? document.getElementById('app'));
    this.text = text;
    this.times = typingTimes(text);
    this.still = still;
    this.t0 = performance.now();
    this.endAt = still ? STILL_MS : IN_MS + this.times[this.times.length - 1] + HOLD_MS;
    this.drawn = '';
    this.layout();
    this.live.textContent = text;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Esc: fades out now. True when this closed it (not when it was already going). */
  dismiss(): boolean {
    if (!this.cv) return false;
    const t = performance.now() - this.t0;
    if (t >= this.endAt) return false;
    this.endAt = t;
    return true;
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.cv?.remove();
    this.cv = null;
    this.ctx = null;
    this.live.textContent = '';
  }

  /** Size and place the box: centred across the screen, in the sky above the courier, below the top bar. */
  private layout(): void {
    const cv = this.cv;
    if (!cv) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const s = vw < 600 ? 2 : 3;
    const inner = Math.min(Math.floor((vw - 24) / s) - 2 * (3 + PAD), 220);
    this.lines = wrap(this.text, inner);
    const bw = Math.max(...this.lines.map(textWidth), 110) + 2 * (3 + PAD);
    const bh = this.lines.length * LINE + 5 + 2 * (3 + 7);
    cv.width = bw + 3;
    cv.height = bh + 3;
    cv.style.width = `${cv.width * s}px`;
    cv.style.height = `${cv.height * s}px`;
    const bar = document.querySelector('.hud-top')?.getBoundingClientRect();
    const below = bar && bar.height > 0 && bar.bottom < vh * 0.4 ? bar.bottom + 12 : 0;
    cv.style.left = `${Math.round((vw - cv.width * s) / 2)}px`;
    cv.style.top = `${Math.round(Math.max(below, vh * 0.14))}px`;
  }

  private frame = (now: number): void => {
    const ctx = this.ctx;
    const cv = this.cv;
    if (!ctx || !cv) return;
    const t = now - this.t0;
    const out = (t - this.endAt) / OUT_MS;
    if (out >= 1) return this.stop();
    const fade = Math.min(1, this.still ? t / 400 : t / IN_MS, 1 - Math.max(0, out));
    cv.style.opacity = Math.max(0, fade).toFixed(3);
    let chars = this.text.length;
    if (!this.still) {
      const typed = t - IN_MS;
      chars = typed < 0 ? 0 : this.times.findIndex((x) => x > typed);
      if (chars < 0) chars = this.text.length;
    }
    const done = chars >= this.text.length;
    const marker = done && (this.still || Math.floor((t - IN_MS - this.times[this.times.length - 1]) / 450) % 2 === 0);
    const state = `${chars}|${marker}`;
    if (state !== this.drawn) {
      this.drawn = state;
      const bw = cv.width - 3;
      const bh = cv.height - 3;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = 'rgba(4, 8, 40, 0.35)';
      ctx.fillRect(3, 3, bw, bh);
      const box = (c: string, i: number): void => {
        ctx.fillStyle = c;
        ctx.fillRect(2 + i, i, bw - 4 - 2 * i, bh - 2 * i);
        ctx.fillRect(i, 2 + i, bw - 2 * i, bh - 4 - 2 * i);
        ctx.fillRect(1 + i, 1 + i, bw - 2 - 2 * i, bh - 2 - 2 * i);
      };
      box(C_FRAME, 0);
      box(C_BEVEL, 2);
      box(C_BOX, 3);
      let left = chars;
      let y = 3 + 7;
      for (const line of this.lines) {
        if (left > 0) {
          ctx.fillStyle = C_SHADOW;
          drawText(ctx, line, 3 + PAD + 1, y + 1, left);
          ctx.fillStyle = C_FRAME;
          drawText(ctx, line, 3 + PAD, y, left);
        }
        left -= line.length + 1;
        y += LINE;
      }
      if (marker) {
        const mx = bw - 15;
        const my = bh - 10;
        ctx.fillStyle = C_BRASS;
        for (let i = 0; i < 4; i++) ctx.fillRect(mx + i, my + i, 7 - 2 * i, 1);
      }
    }
    this.raf = requestAnimationFrame(this.frame);
  };
}
