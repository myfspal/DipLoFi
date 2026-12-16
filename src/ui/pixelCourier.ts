/**
 * The Diplomatic Courier's pixel art and the home-made bitmap font he talks in, shared by the
 * 8-Bit Quest opening (questIntro.ts) and his visit to the Inbox Desk (visuals/deskCourier.ts).
 * Plain data and a few drawing helpers: one canvas pixel per "game pixel", scaled up without smoothing.
 */

/* ---- Pixel font -----------------------------------------------------------------------------
 * Original glyphs: two-pixel stems, capitals 7 rows tall, small letters 5, two rows of descender.
 * Rows run top to bottom and are separated by "/"; "#" is ink. Width is the longest row. */
export const FONT: Record<string, string> = {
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
  // digits, in the capitals' 2-pixel strokes (the woods' message in a bottle needs a 3)
  '0': '.####./##..##/##.###/######/###.##/##..##/.####.',
  '1': '..##/.###/..##/..##/..##/..##/.####',
  '2': '.####./##..##/....##/...##./..##/.##/######',
  '3': '.####./##..##/....##/..###./....##/##..##/.####.',
  '4': '...###/..####/.##.##/##..##/######/....##/....##',
  '5': '######/##/#####./....##/....##/##..##/.####.',
  '6': '.####./##/##/#####./##..##/##..##/.####.',
  '7': '######/....##/...##./..##/..##/..##/..##',
  '8': '.####./##..##/##..##/.####./##..##/##..##/.####.',
  '9': '.####./##..##/##..##/.#####/....##/....##/.####.',
  '.': '/////##/##',
  ',': '/////##/##/.#',
  "'": '##/##/#',
  '!': '##/##/##/##//##/##',
  '?': '.####./##..##/....##/...##./..##//..##',
  '-': '///####',
  ':': '//##/##//##/##',
  '…': '/////##.##.##/##.##.##',
};
export const SPACE = 3;
export const LINE = 12;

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

export function textWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += glyph(ch).w + 1;
  return Math.max(0, w - 1);
}

/** Draws up to `count` characters of `text` and returns the x where the next one would start. */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, count = text.length): number {
  let i = 0;
  for (const ch of text) {
    if (i++ >= count) break;
    const g = glyph(ch);
    for (let r = 0; r < g.runs.length; r += 3) ctx.fillRect(x + g.runs[r], y + g.runs[r + 1], g.runs[r + 2], 1);
    x += g.w + 1;
  }
  return x;
}

export function wrap(text: string, maxWidth: number): string[] {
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

/* ---- The courier ---------------------------------------------------------------------------- */
export const INK: Record<string, string> = {
  h: '#57b5ac', b: '#2f7f78', s: '#f2c9a0', d: '#b98866', e: '#141826', c: '#b8493a', w: '#f4efe4',
  t: '#5f6fb8', f: '#7a5632', r: '#7a5632', p: '#d8b46a', q: '#a8843c',
};
export const HEAD = ['...hhhhhh...', '..hhhhhhhh..', '.bbbbbbbbbb.', '..ssssssss..'];
export const FACE_AWAKE = ['..sesssses..', '..ssssssss..', '...ssssss...'];
export const FACE_ASLEEP = ['..ssssssss..', '..sddssdds..', '...ssssss...'];
export const BODY = ['..cccwwccc..', '.cccccccccc.', '.sccccccccs.', '.sccccccccs.', '..cccccccc..'];
export const BODY_STEP_A = ['..cccwwccc..', '.cccccccccc.', '.sccccccccc.', '.cccccccccs.', '..cccccccc..'];
export const BODY_STEP_B = ['..cccwwccc..', '.cccccccccc.', '.cccccccccs.', '.sccccccccc.', '..cccccccc..'];
export const LEGS = ['..ttt..ttt..', '..ttt..ttt..', '..ttt..ttt..', '..fff..fff..'];
export const LEGS_STEP_A = ['..ttt..ttt..', '..ttt..ttt..', '..ttt..fff..', '..fff.......'];
export const LEGS_STEP_B = ['..ttt..ttt..', '..ttt..ttt..', '..fff..ttt..', '.......fff..'];
/** Strap and pouch, drawn over the body from row 7. */
export const POUCH = ['..r.........', '...r........', '....r.......', '.....rqqqqq.', '......ppwpp.', '......ppppp.'];
export const SPRITE_W = 12;
export const SPRITE_H = 16;

export function drawRows(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number): void {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ink = INK[row[i]];
      if (!ink) continue;
      ctx.fillStyle = ink;
      ctx.fillRect(x + i, y + j, 1, 1);
    }
  });
}
