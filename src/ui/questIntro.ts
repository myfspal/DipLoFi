/**
 * 8-Bit Quest opening: a fake retro loading screen, shown the first time each day the listener
 * tunes to the 8-Bit Quest station. A dark pixel screen covers the scene (never the controls),
 * two lines of story type out in a home-made bitmap font, a pretend loading bar fills, and the
 * screen dissolves to the world that has been getting ready underneath. Any key, click or tap
 * skips it; leaving the station dismisses it. The music is never touched.
 *
 * Everything is drawn into one small canvas (one canvas pixel per "game pixel") that the browser
 * scales up without smoothing, so it only repaints when something on it changes, and it is
 * removed from the page, with its timers, as soon as it ends.
 */
import '../styles/questIntro.css';
import type { Store } from '../state';

const STORY_1 = 'The Diplomatic Courier awakes in a strange land...';
const STORY_2 = 'With his pouch secured, his adventure begins.';
const LOADING = 'NOW LOADING';

/* ---- Pixel font -----------------------------------------------------------------------------
 * Original glyphs: two-pixel stems, capitals 7 rows tall, small letters 5, two rows of descender.
 * Rows run top to bottom and are separated by "/"; "#" is ink. Width is the longest row. */
const FONT: Record<string, string> = {
  A: '..##../.####./##..##/##..##/######/##..##/##..##',
  B: '#####./##..##/##..##/#####./##..##/##..##/#####.',
  C: '.####./##..##/##/##/##/##..##/.####.',
  D: '####../##.##./##..##/##..##/##..##/##.##./####..',
  E: '######/##/##/#####./##/##/######',
  F: '######/##/##/#####./##/##/##',
  G: '.####./##..##/##/##.###/##..##/##..##/.#####',
  H: '##..##/##..##/##..##/######/##..##/##..##/##..##',
  I: '####/.##./.##./.##./.##./.##./####',
  J: '..####/...##./...##./...##./...##./##.##./.###..',
  K: '##..##/##.##./####../###.../####../##.##./##..##',
  L: '##/##/##/##/##/##/######',
  M: '##...##/###.###/#######/##.#.##/##...##/##...##/##...##',
  N: '##..##/###.##/###.##/######/##.###/##.###/##..##',
  O: '.####./##..##/##..##/##..##/##..##/##..##/.####.',
  P: '#####./##..##/##..##/#####./##/##/##',
  Q: '.####./##..##/##..##/##..##/##.###/##..#./.###.#',
  R: '#####./##..##/##..##/#####./####../##.##./##..##',
  S: '.####./##..##/##..../.####./....##/##..##/.####.',
  T: '######/..##/..##/..##/..##/..##/..##',
  U: '##..##/##..##/##..##/##..##/##..##/##..##/.####.',
  V: '##..##/##..##/##..##/##..##/##..##/.####./..##',
  W: '##...##/##...##/##...##/##.#.##/#######/###.###/##...##',
  X: '##..##/##..##/.####./..##/.####./##..##/##..##',
  Y: '##..##/##..##/##..##/.####./..##/..##/..##',
  Z: '######/....##/...##./..##/.##/##/######',
  a: '//.####./....##/.#####/##..##/.#####',
  b: '##/##/#####./##..##/##..##/##..##/#####.',
  c: '//.####/##/##/##/.####',
  d: '....##/....##/.#####/##..##/##..##/##..##/.#####',
  e: '//.####./##..##/######/##/.####.',
  f: '..###/.##/#####/.##/.##/.##/.##',
  g: '//.#####/##..##/##..##/##..##/.#####/....##/.####.',
  h: '##/##/#####./##..##/##..##/##..##/##..##',
  i: '##//##/##/##/##/##',
  j: '..##//..##/..##/..##/..##/..##/..##/###.',
  k: '##/##/##..##/##.##./####../##.##./##..##',
  l: '##/##/##/##/##/##/##',
  m: '//#######./##.##.##/##.##.##/##.##.##/##.##.##',
  n: '//#####./##..##/##..##/##..##/##..##',
  o: '//.####./##..##/##..##/##..##/.####.',
  p: '//#####./##..##/##..##/##..##/#####./##/##',
  q: '//.#####/##..##/##..##/##..##/.#####/....##/....##',
  r: '//##.##/###/##/##/##',
  s: '//.#####/##/.####./....##/#####.',
  t: '.##/.##/#####/.##/.##/.##/..###',
  u: '//##..##/##..##/##..##/##..##/.#####',
  v: '//##..##/##..##/##..##/.####./..##',
  w: '//##.##.##/##.##.##/##.##.##/##.##.##/.######.',
  x: '//##..##/.####./..##/.####./##..##',
  y: '//##..##/##..##/##..##/##..##/.#####/....##/.####.',
  z: '//######/...##./..##/.##/######',
  '.': '/////##/##',
  ',': '/////##/##/.#',
  "'": '##/##/#',
  '!': '##/##/##/##//##/##',
  '?': '.####./##..##/....##/...##./..##//..##',
  '-': '///####',
  ':': '//##/##//##/##',
  '…': '/////##.##.##/##.##.##',
};
const SPACE = 3;
const LINE = 12;

interface Glyph { w: number; runs: number[] }
const glyphs = new Map<string, Glyph>();

function glyph(ch: string): Glyph {
  let g = glyphs.get(ch);
  if (g) return g;
  const runs: number[] = [];
  let w = ch === ' ' ? SPACE : 0;
  (FONT[ch] ?? '').split('/').forEach((row, y) => {
    w = Math.max(w, row.length);
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== '#') continue;
      let end = x;
      while (row[end + 1] === '#') end++;
      runs.push(x, y, end - x + 1);
      x = end;
    }
  });
  g = { w, runs };
  glyphs.set(ch, g);
  return g;
}

function textWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += glyph(ch).w + 1;
  return Math.max(0, w - 1);
}

/** Draws up to `count` characters of `text` and returns the x where the next one would start. */
function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, count = text.length): number {
  let i = 0;
  for (const ch of text) {
    if (i++ >= count) break;
    const g = glyph(ch);
    for (let r = 0; r < g.runs.length; r += 3) ctx.fillRect(x + g.runs[r], y + g.runs[r + 1], g.runs[r + 2], 1);
    x += g.w + 1;
  }
  return x;
}

function wrap(text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Word wrap with lines of similar length: the narrowest width that needs no more lines than `maxWidth` does. */
function wrapEvenly(text: string, maxWidth: number): string[] {
  const count = wrap(text, maxWidth).length;
  let lo = 1;
  let hi = maxWidth;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (wrap(text, mid).length > count) lo = mid + 1;
    else hi = mid;
  }
  return wrap(text, lo);
}

/* ---- The courier ---------------------------------------------------------------------------- */
const INK: Record<string, string> = {
  h: '#57b5ac', b: '#2f7f78', s: '#f2c9a0', d: '#b98866', e: '#141826', c: '#b8493a', w: '#f4efe4',
  t: '#5f6fb8', f: '#7a5632', r: '#7a5632', p: '#d8b46a', q: '#a8843c',
};
const HEAD = ['...hhhhhh...', '..hhhhhhhh..', '.bbbbbbbbbb.', '..ssssssss..'];
const FACE_AWAKE = ['..sesssses..', '..ssssssss..', '...ssssss...'];
const FACE_ASLEEP = ['..ssssssss..', '..sddssdds..', '...ssssss...'];
const BODY = ['..cccwwccc..', '.cccccccccc.', '.sccccccccs.', '.sccccccccs.', '..cccccccc..'];
const BODY_STEP_A = ['..cccwwccc..', '.cccccccccc.', '.sccccccccc.', '.cccccccccs.', '..cccccccc..'];
const BODY_STEP_B = ['..cccwwccc..', '.cccccccccc.', '.cccccccccs.', '.sccccccccc.', '..cccccccc..'];
const LEGS = ['..ttt..ttt..', '..ttt..ttt..', '..ttt..ttt..', '..fff..fff..'];
const LEGS_STEP_A = ['..ttt..ttt..', '..ttt..ttt..', '..ttt..fff..', '..fff.......'];
const LEGS_STEP_B = ['..ttt..ttt..', '..ttt..ttt..', '..fff..ttt..', '.......fff..'];
/** Strap and pouch, drawn over the body from row 7. */
const POUCH = ['..r.........', '...r........', '....r.......', '.....rqqqqq.', '......ppwpp.', '......ppppp.'];
const SPRITE_W = 12;
const SPRITE_H = 16;

function drawRows(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number): void {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ink = INK[row[i]];
      if (!ink) continue;
      ctx.fillStyle = ink;
      ctx.fillRect(x + i, y + j, 1, 1);
    }
  });
}

/* ---- Timeline (milliseconds) ---------------------------------------------------------------- */
const CHAR_MS = 34;

/** When each character of a sentence appears, counted from the start of that sentence. */
function typingTimes(text: string): number[] {
  const times: number[] = [];
  let t = 0;
  for (const ch of text) {
    times.push(t);
    t += CHAR_MS + (ch === '.' ? 150 : ch === ',' ? 220 : 0);
  }
  return times;
}
const TIMES_1 = typingTimes(STORY_1);
const TIMES_2 = typingTimes(STORY_2);
const T_TYPE_1 = 700;
const T_END_1 = T_TYPE_1 + TIMES_1[TIMES_1.length - 1];
const T_TYPE_2 = T_END_1 + 1250;
const T_POUCH = T_TYPE_2 + TIMES_2[STORY_2.indexOf(',')];
const T_END_2 = T_TYPE_2 + TIMES_2[TIMES_2.length - 1];
const T_LOAD = T_END_2 + 1300;
const LOAD_MS = 2100;
const T_DISSOLVE = T_LOAD + LOAD_MS;
const DISSOLVE_MS = 1300;
const T_END = T_DISSOLVE + DISSOLVE_MS;
/** The pretend progress: the share of the loading time at which each block of the bar lights. */
const BAR_STEPS = [0.03, 0.08, 0.12, 0.19, 0.33, 0.37, 0.41, 0.53, 0.58, 0.77, 0.83, 0.9];
/** With reduced motion nothing moves: the whole card is shown for this long, then fades. */
const STILL_MS = 8600;
const ARM_MS = 350;
const DISSOLVE_CELL = 2;

const C_SCREEN = '#04050c';
const C_STAR = '#161b3d';
const C_STAR_2 = '#2c3566';
const C_BOX = '#0b1244';
const C_BEVEL = '#33429c';
const C_SHADOW = '#040828';
const C_INK = '#f4efe4';
const C_DIM = '#8f98c4';
const C_BRASS = '#e2c27c';

interface Layout {
  w: number;
  h: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  textX: number;
  textY: number;
  lines1: string[];
  lines2: string[];
  spriteY: number; // -1: no room for the courier
  loadY: number;
  label: boolean;
}

class QuestIntro {
  private el: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private lay: Layout | null = null;
  private raf = 0;
  private closeTimer = 0;
  private last = 0;
  private t = 0;
  private still = false;
  private closing = false;
  private key = -1;
  private order: Uint32Array | null = null;
  private cleared = 0;
  private readonly live: HTMLDivElement;

  constructor() {
    // The story is read out once, whole, by screen readers; the canvas itself is hidden from them.
    this.live = document.createElement('div');
    this.live.id = 'questIntro-sr';
    this.live.setAttribute('role', 'status');
    this.live.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.live);
  }

  get active(): boolean {
    return this.el !== null && !this.closing;
  }

  /** True once the opening has been up long enough that a key or tap is meant for it. */
  get armed(): boolean {
    return this.active && this.t >= ARM_MS;
  }

  play(): void {
    this.remove();
    const el = document.createElement('div');
    el.id = 'questIntro-screen';
    el.setAttribute('aria-hidden', 'true');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    el.appendChild(canvas);
    // Above both scene canvases, below the CRT filter and the whole interface.
    const crt = document.getElementById('crt-overlay');
    document.body.insertBefore(el, crt ?? document.getElementById('app'));
    this.el = el;
    this.canvas = canvas;
    this.ctx = ctx;
    this.still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.t = 0;
    this.last = 0;
    this.key = -1;
    this.order = null;
    this.cleared = 0;
    this.closing = false;
    this.fit();
    this.paint();
    void el.offsetWidth; // so the fade-in starts from fully clear
    el.classList.add('questIntro-on');
    this.live.textContent = `${STORY_1} ${STORY_2}`;
    window.addEventListener('pointerdown', this.onPointer, true);
    window.addEventListener('resize', this.onResize);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Fades the screen away quickly (skip, or the listener has left the station). */
  dismiss(slow = false): void {
    const el = this.el;
    if (!el || this.closing) return;
    this.closing = true;
    this.stopClock();
    el.classList.add(slow ? 'questIntro-slow' : 'questIntro-out');
    el.classList.remove('questIntro-on');
    this.closeTimer = window.setTimeout(() => this.remove(), slow ? 850 : 330);
  }

  private stopClock(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    window.removeEventListener('pointerdown', this.onPointer, true);
    window.removeEventListener('resize', this.onResize);
  }

  private remove(): void {
    this.stopClock();
    if (this.closeTimer) window.clearTimeout(this.closeTimer);
    this.closeTimer = 0;
    this.el?.remove();
    this.el = this.canvas = this.ctx = this.lay = this.order = null;
    this.closing = false;
    this.live.textContent = '';
  }

  private onPointer = (): void => {
    if (this.armed) this.dismiss();
  };

  private onResize = (): void => {
    if (!this.active) return;
    // Mid-dissolve the scene is already showing through: finish rather than rebuild the screen.
    if (this.order) return this.dismiss();
    this.fit();
    this.key = -1;
    this.paint();
  };

  /** The clock only runs on painted frames, so a hidden tab holds the opening where it was. */
  private tick = (now: number): void => {
    this.raf = 0;
    if (!this.active) return;
    if (this.last) this.t += Math.min(250, Math.max(0, now - this.last));
    this.last = now;
    if (this.still) {
      if (this.t >= STILL_MS) return this.dismiss(true);
    } else if (this.t >= T_END) {
      return this.remove();
    } else if (this.t >= T_DISSOLVE) {
      this.dissolve((this.t - T_DISSOLVE) / DISSOLVE_MS);
    } else {
      this.paint();
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Sizes the canvas so one of its pixels is a whole number of device pixels, then lays the card out. */
  private fit(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    const cssPerPixel = Math.max(1.5, Math.min(6, vw / 230, vh / 215));
    const device = Math.max(1, Math.round(cssPerPixel * dpr));
    const scale = device / dpr;
    const w = Math.ceil(vw / scale);
    const h = Math.ceil(vh / scale);
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w * scale}px`;
    canvas.style.height = `${h * scale}px`;

    // Keep the card between the top bar and the dock, which stay usable above this screen.
    const edge = (selector: string, side: 'top' | 'bottom', fallback: number): number => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return r && r.height > 0 ? r[side] : fallback;
    };
    const safeTop = Math.min(vh * 0.3, Math.max(0, edge('.hud-top', 'bottom', 0))) / scale;
    const safeBottom = Math.max(vh * 0.62, Math.min(vh, edge('.dock-wrapper', 'top', vh))) / scale;

    const pad = w < 220 ? 7 : 10;
    const frame = 3;
    const inner = Math.min(w - (w < 220 ? 10 : 20), 226) - 2 * (frame + pad);
    const lines1 = wrapEvenly(STORY_1, inner);
    const lines2 = wrapEvenly(STORY_2, inner);
    const widest = Math.max(...[...lines1, ...lines2].map(textWidth));
    const boxW = Math.max(widest, 110) + 2 * (frame + pad);
    const textH = (lines1.length + lines2.length) * LINE + 5;
    const boxH = textH + 2 * (frame + 7);
    // On a short screen the courier goes first, then the loading caption (the bar stays).
    let showSprite = true;
    let showLabel = true;
    const need = (): number => (showSprite ? SPRITE_H + 7 : 0) + boxH + (showLabel ? 9 + 19 : 6 + 7);
    const room = safeBottom - safeTop - 4;
    if (need() > room) showSprite = false;
    if (need() > room) showLabel = false;
    const total = need();
    const top = total > room ? Math.max(2, Math.round((h - total) / 2)) : Math.round(safeTop + 2 + (room - total) / 2);
    const boxY = top + (showSprite ? SPRITE_H + 7 : 0);
    const boxX = Math.round((w - boxW) / 2);
    this.lay = {
      w, h, boxX, boxY, boxW, boxH,
      textX: boxX + frame + pad,
      textY: boxY + frame + 7,
      lines1, lines2,
      spriteY: showSprite ? top : -1,
      loadY: boxY + boxH + (showLabel ? 9 : 6),
      label: showLabel,
    };
  }

  private paint(): void {
    const ctx = this.ctx;
    const L = this.lay;
    if (!ctx || !L) return;
    const t = this.t;
    const still = this.still;

    const typed = (times: number[], from: number): number => {
      if (still) return times.length;
      let n = 0;
      while (n < times.length && from + times[n] <= t) n++;
      return n;
    };
    const n1 = typed(TIMES_1, T_TYPE_1);
    const n2 = typed(TIMES_2, T_TYPE_2);
    const loading = still || t >= T_LOAD;
    const beat = !still && ((t >= T_END_1 + 200 && t < T_TYPE_2 - 120) || (t >= T_END_2 + 200 && t < T_LOAD - 120));
    const marker = beat && (t - (t < T_TYPE_2 ? T_END_1 : T_END_2) - 200) % 900 < 560;
    // 0 asleep, 1 asleep (second "z"), 2 awake, 3 pouch on, 4 and 5 walking
    let pose = 3;
    if (!still) {
      if (t < T_END_1) pose = Math.floor(t / 850) % 2;
      else if (t < T_POUCH) pose = 2;
      else if (loading) pose = 4 + (Math.floor((t - T_LOAD) / 270) % 2);
    }
    const share = (t - T_LOAD) / LOAD_MS;
    const dots = still ? 3 : loading ? Math.floor((t - T_LOAD) / 380) % 4 : 0;
    let blocks = still ? BAR_STEPS.length : 0;
    if (!still && loading) while (blocks < BAR_STEPS.length && BAR_STEPS[blocks] <= share) blocks++;

    const key = n1 + n2 * 64 + (marker ? 4096 : 0) + pose * 8192 + dots * 65536 + blocks * 262144 + (loading ? 8388608 : 0);
    if (key === this.key) return;
    this.key = key;

    // Screen, with a few still, dim specks so the dark is not flat.
    ctx.fillStyle = C_SCREEN;
    ctx.fillRect(0, 0, L.w, L.h);
    for (let i = 0, s = 7; i < 56; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const x = (s >>> 9) % L.w;
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      ctx.fillStyle = i % 5 ? C_STAR : C_STAR_2;
      ctx.fillRect(x, (s >>> 9) % L.h, 1, 1);
    }

    // Dialogue box: a light frame with clipped corners, a quiet inner line, deep blue inside.
    const { boxX: bx, boxY: by, boxW: bw, boxH: bh } = L;
    ctx.fillStyle = C_INK;
    ctx.fillRect(bx + 2, by, bw - 4, bh);
    ctx.fillRect(bx, by + 2, bw, bh - 4);
    ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
    ctx.fillStyle = C_BEVEL;
    ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
    ctx.fillStyle = C_BOX;
    ctx.fillRect(bx + 3, by + 3, bw - 6, bh - 6);

    // Story, with a one-pixel shadow for weight.
    let y = L.textY;
    for (const [lines, count] of [[L.lines1, n1], [L.lines2, n2]] as const) {
      let left = count;
      for (const line of lines) {
        if (left > 0) {
          ctx.fillStyle = C_SHADOW;
          drawText(ctx, line, L.textX + 1, y + 1, left);
          ctx.fillStyle = C_INK;
          drawText(ctx, line, L.textX, y, left);
        }
        left -= line.length + 1; // the space the line broke on
        y += LINE;
      }
      y += 5;
    }

    if (marker) {
      const mx = bx + bw - 15;
      const my = by + bh - 10;
      ctx.fillStyle = C_BRASS;
      for (let i = 0; i < 4; i++) ctx.fillRect(mx + i, my + i, 7 - 2 * i, 1);
    }

    if (L.spriteY >= 0) {
      const sx = Math.round((L.w - SPRITE_W) / 2);
      const sy = L.spriteY;
      ctx.fillStyle = C_STAR;
      ctx.fillRect(sx + 1, sy + SPRITE_H, SPRITE_W - 2, 1);
      ctx.fillRect(sx + 3, sy + SPRITE_H + 1, SPRITE_W - 6, 1);
      drawRows(ctx, HEAD, sx, sy);
      drawRows(ctx, pose < 2 ? FACE_ASLEEP : FACE_AWAKE, sx, sy + 4);
      drawRows(ctx, pose === 4 ? BODY_STEP_A : pose === 5 ? BODY_STEP_B : BODY, sx, sy + 7);
      drawRows(ctx, pose === 4 ? LEGS_STEP_A : pose === 5 ? LEGS_STEP_B : LEGS, sx, sy + 12);
      if (pose >= 3) drawRows(ctx, POUCH, sx, sy + 7);
      if (pose < 2) {
        ctx.fillStyle = C_DIM;
        drawText(ctx, 'z', sx + SPRITE_W + 2, sy + 1);
        if (pose === 1) drawText(ctx, 'z', sx + SPRITE_W + 9, sy - 5);
      }
    }

    if (loading) {
      ctx.fillStyle = C_DIM;
      if (L.label) {
        const lx = Math.round((L.w - textWidth(LOADING) - 12) / 2);
        drawText(ctx, '...', drawText(ctx, LOADING, lx, L.loadY) + 1, L.loadY, dots);
      }
      const barW = BAR_STEPS.length * 8 + 2;
      const barX = Math.round((L.w - barW) / 2);
      const barY = L.loadY + (L.label ? 12 : 0);
      ctx.fillRect(barX, barY, barW, 7);
      ctx.fillStyle = C_SCREEN;
      ctx.fillRect(barX + 1, barY + 1, barW - 2, 5);
      ctx.fillStyle = C_BRASS;
      for (let i = 0; i < blocks; i++) ctx.fillRect(barX + 2 + i * 8, barY + 2, 6, 3);
    }
  }

  /** Pixel dissolve: small blocks of the screen are cleared in a scattered order, easing in and out. */
  private dissolve(share: number): void {
    const ctx = this.ctx;
    const L = this.lay;
    if (!ctx || !L) return;
    const cols = Math.ceil(L.w / DISSOLVE_CELL);
    if (!this.order) {
      const n = cols * Math.ceil(L.h / DISSOLVE_CELL);
      const order = new Uint32Array(n);
      for (let i = 0; i < n; i++) order[i] = i;
      for (let i = n - 1, s = 99991; i > 0; i--) {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        const j = s % (i + 1);
        const v = order[i];
        order[i] = order[j];
        order[j] = v;
      }
      this.order = order;
      this.cleared = 0;
    }
    const p = Math.min(1, Math.max(0, share));
    // The last scattered blocks thin out rather than sit hard-edged on the scene.
    if (p >= 0.4 && this.el?.classList.contains('questIntro-on')) {
      this.el.classList.add('questIntro-slow');
      this.el.classList.remove('questIntro-on');
    }
    const upTo = Math.floor(p * p * (3 - 2 * p) * this.order.length);
    for (let i = this.cleared; i < upTo; i++) {
      const cell = this.order[i];
      ctx.clearRect((cell % cols) * DISSOLVE_CELL, Math.floor(cell / cols) * DISSOLVE_CELL, DISSOLVE_CELL, DISSOLVE_CELL);
    }
    this.cleared = Math.max(this.cleared, upTo);
  }
}

/**
 * Shows the opening once per local calendar day, when the listener arrives at 8-Bit Quest by any
 * route after entering. Q replays it while tuned to that station.
 */
export function initQuestIntro(store: Store): void {
  const intro = new QuestIntro();
  let tuned = false;

  const check = (): void => {
    const s = store.get();
    if (!s.hasEntered || s.config.genre !== 'chiptune') {
      tuned = false;
      intro.dismiss();
      return;
    }
    // Audio only: nothing is drawn, the opening included. It waits, unclaimed, for the backdrop to come back.
    if (s.audioOnly) {
      intro.dismiss();
      return;
    }
    if (tuned || document.hidden) return; // a hidden tab waits: the arrival counts when the page is seen
    tuned = true;
    if (store.claimQuestIntro()) intro.play();
  };

  store.subscribe((_state, changed) => {
    if (changed.has('config') || changed.has('hasEntered') || changed.has('audioOnly')) check();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
  });

  const typingIn = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    const tag = el?.tagName;
    return tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && (el as HTMLInputElement).type !== 'range');
  };

  // Capture phase: this runs before every other key handler on the page, whatever order they were
  // registered in. Space and Enter that skip the opening do only that: they must not also pause the
  // music or press whichever button happens to hold focus. Every other key skips and still does its
  // usual job (Escape closes an open drawer too).
  let swallowed: string | null = null; // the key that skipped the opening, until it is released
  const swallow = (e: KeyboardEvent): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (swallowed !== null && e.code === swallowed) {
        if (e.repeat) return swallow(e); // held down: still the same press
        swallowed = null;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.key === 'Shift' || e.key === 'CapsLock') return;
      if (intro.active) {
        if (!intro.armed) return;
        intro.dismiss();
        // In a text field the key is still typed; the page's shortcuts ignore it there anyway.
        if ((e.code === 'Space' || e.key === 'Enter') && !typingIn(e.target)) {
          swallowed = e.code;
          swallow(e);
        }
        return;
      }
      if (typingIn(e.target)) return;
      const s = store.get();
      // Not behind a dialog (the guide or the Passport), and not when the backdrop is off (Audio only).
      const dialogOpen = !!document.querySelector('.pp-root');
      if ((e.key || '').toLowerCase() === 'q' && s.hasEntered && s.config.genre === 'chiptune' && !s.shortcutsOpen && !dialogOpen && !s.audioOnly) intro.play();
    },
    true
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (swallowed === null || e.code !== swallowed) return;
      swallowed = null;
      swallow(e); // a focused button must not be pressed by the release either
    },
    true
  );
  window.addEventListener('blur', () => {
    swallowed = null;
  });
}
