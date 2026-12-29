import { smooth } from './math';
import { noteMs } from './pfNote';
/**
 * 8-Bit Woods: encounters on the courier's road.
 *
 * About once every 10-15 minutes of walking (the first 3-5 minutes in), scenery for a
 * small scene scrolls in from the right and the courier eases to a stop beside it: a
 * border post, an inn that is full (at night), a relay handoff at a waystone, a river
 * ferry, a toll bridge, a big tree to shelter under (in rain), a flock of sheep, a
 * messenger bird, a crossroads signpost. Each plays for 20-60 s (the border about a
 * minute, the inn up to a couple), then the courier walks on and it scrolls away.
 *
 * Everything is drawn here on the CPU into a small RGBA overlay (320x96 virtual pixels,
 * anchored to the ground where the courier stops) and uploaded only when a frame of it
 * changes; the shader reads one texel, and only while an encounter is on screen.
 * Alpha byte: bit 7 drawn in front of the courier, bit 6 glows past the palette (x3),
 * bits 0-5 opacity. Colours are shaded for the night and snapped to the forest palette here.
 *
 * Under reduced motion an encounter is a still tableau that fades in and out around the
 * standing courier (the inn shows the courier reading the sign, not asleep).
 */

export type EncKind = 'border' | 'inn' | 'relay' | 'ferry' | 'toll' | 'shelter' | 'sheep' | 'bird' | 'crossroads'
  | 'teaCart' | 'fallenLog' | 'sealRepress' | 'carriage' | 'delivery'
  | 'pouchOverboard' | 'mailBoat' | 'duckConvoy' | 'heron' | 'paperLanterns' | 'steppingStones' // on the brook (owner, 16 Dec 2026)
  | 'pigeon' | 'bottle'; // very rare: only when armed at load (see encounters.ts)

/** The very rare ones: recorded as rare:<kind>, not woods:<kind>. */
export const RARE_KINDS: ReadonlySet<string> = new Set(['pigeon', 'bottle']);

/** Extra courier frames, 10x13, top row first; digits are the sprite's palette (see pixelForest.ts). */
const COURIER_EXTRA: Record<string, string[]> = {
  // the pouch brought round to the front, held under the right hand, seal showing
  present: ['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222253.', '..22222534', '..22225666', '..22222676', '.1222222..', '...11.1...', '...11.11..'],
  // a finger on the wax seal
  tap: ['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222253.', '..22222533', '..22225646', '..22222666', '.1222222..', '...11.1...', '...11.11..'],
  // arm out, pouch held forward (the pouch itself is drawn in the overlay)
  offer: ['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222533.', '..22252334', '..2222222.', '..2222222.', '.1222222..', '...11.1...', '...11.11..'],
  // both hands at the chest (a map or a cable is drawn in the overlay)
  hold: ['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222533.', '.662522344', '.67222222.', '..2222222.', '.1222222..', '...11.1...', '...11.11..'],
  // reading: the paper raised to the face
  read: ['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...222254.', '..2222534.', '.66252233.', '.67222222.', '..2222222.', '.1222222..', '...11.1...', '...11.11..'],
  // a small nod: the head dips a pixel
  nod: ['..........', '..........', '....2222..', '...222222.', '...22241..', '...22244..', '..2222532.', '..2225232.', '.662522332', '.672222232', '.12222242.', '...11.1...', '...11.11..'],
  // peering ahead at something: the head leans forward a pixel
  peer: ['..........', '.....2222.', '....222222', '....22241.', '....22244.', '...22225..', '..2222532.', '..2225232.', '.662522332', '.672222232', '.12222242.', '...11.1...', '...11.11..'],
  // waving at a passing boat: the right hand up by the hood, two frames
  waveA: ['..........', '....2222..', '...222222.', '...22241.4', '...22244.3', '...222253.', '..2222532.', '..2225232.', '.66252233.', '.67222223.', '.1222222..', '...11.1...', '...11.11..'],
  waveB: ['..........', '....2222..', '...222222.', '...22241..', '...22244.4', '...22225.3', '..22225323', '..2225232.', '.66252233.', '.67222223.', '.1222222..', '...11.1...', '...11.11..'],
  // a hop from stone to stone: the standing frame a pixel off the ground
  hop: ['....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222532.', '..2225232.', '.662522332', '.672222232', '.12222242.', '...11.1...', '...11.11..', '..........'],
  // asleep: the sprite is hidden and the overlay draws them lying down
  none: Array(13).fill('..........'),
};

/** Packed like pfTraveller's frames: bottom row first, 3 bits a pixel. */
export const EXTRA_FRAMES: Record<string, number[]> = {};
for (const [k, rows] of Object.entries(COURIER_EXTRA)) {
  EXTRA_FRAMES[k] = rows.slice().reverse().map((r) => {
    let v = 0;
    for (let x = 0; x < 10; x++) if (r[x] !== '.') v |= (+r[x]) << (3 * x);
    return v;
  });
}

type RGB = readonly [number, number, number];
type Pose = string | null; // null: walking frames

// ---- Overlay buffer ----------------------------------------------------------------------
const OW = 320;
const OH = 96;
const OX = 112; // texel column of local x = 0 (the courier's left column at the stop)
const OX_SKY = 24; // the same for a scene anchored to the courier (the bird), reaching far to the right
const OY = 24; // texel row of local y = 0 (the courier's foot row)
const FRONT = 128;
const HOT = 64;

/** Palette (day colours; night shading is applied when written). */
const P: Record<string, RGB> = {
  k: [0.13, 0.11, 0.14], // outline, boots
  s: [0.9, 0.7, 0.52], // skin
  w: [0.94, 0.9, 0.78], // paper, cream
  y: [0.95, 0.78, 0.3], // brass
  r: [0.74, 0.22, 0.18], // stripe red, ink
  g: [0.24, 0.38, 0.3], // guard tunic
  G: [0.36, 0.52, 0.4], // tunic, lit side
  c: [0.15, 0.22, 0.2], // guard cap
  d: [0.22, 0.22, 0.28], // trousers
  h: [0.3, 0.26, 0.26], // keeper's felt hat
  e: [0.78, 0.78, 0.76], // grey beard
  m: [0.46, 0.24, 0.2], // keeper's coat
  M: [0.6, 0.34, 0.26],
  f: [0.32, 0.44, 0.52], // ferryman's smock
  F: [0.46, 0.58, 0.64],
  t: [0.82, 0.7, 0.42], // straw hat
  o: [0.9, 0.66, 0.22], // pouch ochre
  b: [0.47, 0.29, 0.16], // leather, stamp
  W: [0.96, 0.95, 0.9], // wool
  V: [0.76, 0.75, 0.72], // wool shade
  K: [0.2, 0.18, 0.2], // sheep face and legs
  q: [0.8, 0.82, 0.86], // pigeon
  Q: [0.44, 0.47, 0.58], // pigeon wing
  // courier palette 1..7 as the shader draws them
  '1': [0.13, 0.11, 0.14], '2': [0.2, 0.34, 0.72], '3': [0.42, 0.6, 0.95], '4': [0.9, 0.7, 0.52],
  '5': [0.47, 0.29, 0.16], '6': [0.9, 0.66, 0.22], '7': [0.78, 0.2, 0.18],
};
/** The relay courier: an olive cloak instead of the blue one. */
const RELAY: Record<string, RGB> = { ...P, '2': [0.3, 0.38, 0.24], '3': [0.46, 0.55, 0.34] };

type Spr = { w: number; h: number; rows: string[] };
const sp = (rows: string[]): Spr => ({ w: Math.max(...rows.map((r) => r.length)), h: rows.length, rows });

// The courier's base frames (as in pfTraveller.ts), top row first, for the relay courier and the sleeper
const C_STAND = sp(['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222532.', '..2225232.', '.662522332', '.672222232', '.12222242.', '...11.1...', '...11.11..']);
const C_WALK = [
  sp(['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222533.', '..2225223.', '.662522234', '.672222224', '.12222222.', '..11..1...', '.11....11.']),
  sp(['....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222532.', '..2225232.', '.662522332', '.672222232', '.12222242.', '...2222...', '....11....', '....111...']),
  sp(['..........', '....2222..', '...222222.', '...22241..', '...22244..', '...22225..', '..2222532.', '..2225232.', '.662522322', '.672222422', '.12222222.', '..11..1...', '.11....11.']),
];
const C_OFFER = sp(COURIER_EXTRA.offer);
const C_NOD = sp(COURIER_EXTRA.nod);
// lying curled on the path, head on the pouch
const C_SLEEP = sp(['.........222....', '.....222222222..', '..22222333322244', '.12222222222244.', '..111122222667..']);

// Border guards (drawn facing right, flipped to face the courier)
const G_STAND = sp(['.........', '...ccc...', '..ccccc..', '..ccccccc', '..kss1s..', '...ssss..', '...ggg...', '..gGggg..', '..gGgyg..', '..gGggs..', '..gkkkg..', '..dd.dd..', '..kk.kk..']);
const G_REACH = sp(['.........', '...ccc...', '..ccccc..', '..ccccccc', '..kss1s..', '...ssss..', '...ggg...', '..gGggg..', '..gGgggss', '..gGggg..', '..gkkkg..', '..dd.dd..', '..kk.kk..']);
const G_SALUTE = sp(['.........', '...ccc...', '..cccccs.', '..cccccgc', '..kss1g..', '...ssg...', '...ggg...', '..gGggg..', '..gGgyg..', '..gGgg...', '..gkkkg..', '..dd.dd..', '..kk.kk..']);
const G_NOD = sp(['.........', '.........', '...ccc...', '..ccccc..', '..ccccccc', '..kss1s..', '...ggg...', '..gGggg..', '..gGgyg..', '..gGggs..', '..gkkkg..', '..dd.dd..', '..kk.kk..']);
const G_HOLD = sp(['.........', '...ccc...', '..ccccc..', '..ccccccc', '..kss1s..', '...ssss..', '...ggg...', '..gGggsg.', '..gGgygs.', '..gGggg..', '..gkkkg..', '..dd.dd..', '..kk.kk..']);

// Toll keeper
const K_STAND = sp(['..........', '...hhhh...', '..hhhhhh..', '.hhhhhhhh.', '...kss1...', '...seee...', '...eee....', '..mmmmm...', '..mMmmm...', '..mMmms...', '..mmmmm...', '..dd.dd...', '..kk.kk...']);
const K_HAND = sp(['..........', '...hhhh...', '..hhhhhh..', '.hhhhhhhh.', '...kss1...', '...seee...', '...eee....', '..mmmmm...', '..mMmmmmss', '..mMmmm...', '..mmmmm...', '..dd.dd...', '..kk.kk...']);
const K_SIGH = sp(['..........', '..........', '...hhhh...', '..hhhhhh..', '.hhhhhhhh.', '...kss1...', '...seee...', '..meeem...', '..mMmmm...', '..mMmms...', '..mmmmm...', '..dd.dd...', '..kk.kk...']);
const K_WAVE = sp(['......s...', '...hhhms..', '..hhhhhm..', '.hhhhhhm..', '...kss1m..', '...seeem..', '...eee....', '..mmmmm...', '..mMmmm...', '..mMmmm...', '..mmmmm...', '..dd.dd...', '..kk.kk...']);

// Ferryman (pole drawn separately)
const F_POLE = sp(['....tt....', '..tttttt..', '...kss1...', '...ssss...', '...fff....', '..fFffss..', '..fFfff...', '..ffff....', '..dd.dd...', '..kk.kk...']);

// Sheep (facing right), two leg frames, and grazing
const SHEEP = [
  sp(['..WWWW...', '.WWWWWWKK', 'WWWWWWWKs', 'WWWWWWWK.', '.VVVVVV..', '.K.K.K.K.']),
  sp(['..WWWW...', '.WWWWWWKK', 'WWWWWWWKs', 'WWWWWWWK.', '.VVVVVV..', 'K..K.K..K']),
];
const SHEEP_GRAZE = sp(['..WWWW...', '.WWWWWW..', 'WWWWWWW..', 'WWWWWWWKK', '.VVVVVVKs', '.K.K.K.K.']);

// Messenger bird: two wing frames and perched
const BIRD = [
  sp(['.Q.....', '..QQ...', 'qqqqqqy', '.......']),
  sp(['.......', 'qqqqqqy', '..QQ...', '.Q.....']),
];
const BIRD_PERCH = sp(['..qq.', '.qqqy', 'Qqqq.', '..y..']);

// Pixel letters (3x5) for the inn's plank
const GLYPH: Record<string, string[]> = {
  F: ['###', '#..', '##.', '#..', '#..'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  L: ['#..', '#..', '#..', '#..', '###'],
};

const NIGHT_TINT: RGB = [0.45, 0.47, 0.62];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Small integer hash for pixel texture (stable per pixel). */
const h2 = (x: number, y: number): number => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

class Overlay {
  readonly buf = new Uint8Array(OW * OH * 4);
  night = 0;
  rain = 0;
  ox = OX;
  /** Local rows below this are left alone (the brook under something afloat). */
  clipY = -1e9;

  /** Rows written since the last upload (with the rows cleared), so only those go to the GPU (V4V-04). */
  y0 = 0;
  y1 = OH;
  private drawn0 = 0;
  private drawn1 = OH;

  clear(): void {
    // only the rows that held something need clearing, and the next upload must cover them
    this.buf.fill(0, this.drawn0 * OW * 4, this.drawn1 * OW * 4);
    this.y0 = Math.min(this.y0, this.drawn0);
    this.y1 = Math.max(this.y1, this.drawn1);
    this.drawn0 = OH;
    this.drawn1 = 0;
  }

  /** The upload has been made: nothing pending. */
  uploaded(): void { this.y0 = OH; this.y1 = 0; }

  /** Write one pixel: `prop` colours take the forest's night tint, characters the courier's dimming. */
  px(x: number, y: number, c: RGB, layer = 0, prop = true, a = 1): void {
    if (y < this.clipY) return;
    // whole pixels only: a fractional index into the buffer writes nothing
    const tx = Math.floor(this.ox + x);
    const ty = Math.floor(OY + y);
    if (tx < 0 || ty < 0 || tx >= OW || ty >= OH || a <= 0) return;
    const i = (ty * OW + tx) * 4;
    const b = this.buf;
    if (ty < this.drawn0) this.drawn0 = ty;
    if (ty + 1 > this.drawn1) this.drawn1 = ty + 1;
    if (ty < this.y0) this.y0 = ty;
    if (ty + 1 > this.y1) this.y1 = ty + 1;
    if (layer & HOT) {
      b[i] = Math.round(clamp01(c[0] / 3) * 255);
      b[i + 1] = Math.round(clamp01(c[1] / 3) * 255);
      b[i + 2] = Math.round(clamp01(c[2] / 3) * 255);
    } else {
      const n = this.night;
      for (let k = 0; k < 3; k++) {
        const s = prop ? 1 + (NIGHT_TINT[k] - 1) * n - this.rain * 0.12 : 1 - 0.3 * n;
        b[i + k] = Math.round((Math.round(clamp01(c[k] * s * 1.12) * 22) / 22) * 255);
      }
    }
    b[i + 3] = (layer & (FRONT | HOT)) | Math.round(clamp01(a) * 63);
  }

  rect(x0: number, y0: number, w: number, h: number, c: RGB, layer = 0, prop = true): void {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.px(x, y, c, layer, prop);
  }

  /** Sprite with its bottom-left at (x, y); `flip` mirrors it (to face left). */
  blit(s: Spr, x: number, y: number, pal: Record<string, RGB>, flip = false, layer = 0, prop = false): void {
    for (let r = 0; r < s.h; r++) {
      const row = s.rows[r];
      const yy = y + s.h - 1 - r;
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch === '.' || ch === ' ') continue;
        const c = pal[ch];
        if (c) this.px(flip ? x + s.w - 1 - i : x + i, yy, c, layer, prop);
      }
    }
  }

  /** A soft dark outline around a character sprite, as the shader gives the courier. */
  outline(s: Spr, x: number, y: number, flip = false, layer = 0): void {
    const on = (cx: number, cy: number): boolean => {
      const r = s.h - 1 - cy;
      if (r < 0 || r >= s.h) return false;
      const i = flip ? s.w - 1 - cx : cx;
      const ch = s.rows[r][i];
      return ch !== undefined && ch !== '.' && ch !== ' ';
    };
    for (let cy = -1; cy <= s.h; cy++) {
      for (let cx = -1; cx <= s.w; cx++) {
        if (on(cx, cy)) continue;
        if (on(cx - 1, cy) || on(cx + 1, cy) || on(cx, cy - 1) || on(cx, cy + 1)) {
          const tx = this.ox + x + cx;
          const ty = OY + y + cy;
          if (tx < 0 || ty < 0 || tx >= OW || ty >= OH) continue;
          const i = (ty * OW + tx) * 4;
          if (this.buf[i + 3] === 0) this.px(x + cx, y + cy, [0.06, 0.05, 0.08], layer, false, 0.55);
        }
      }
    }
  }

  /** A character: outline, then the sprite. */
  figure(s: Spr, x: number, y: number, pal: Record<string, RGB>, flip = false, layer = 0): void {
    this.blit(s, x, y, pal, flip, layer);
    this.outline(s, x, y, flip, layer);
  }

  /** Night window: dark glass by day, lit (glowing past the palette) after dusk. */
  window(x: number, y: number, w: number, h: number, frame: RGB, cross = true): void {
    const lit = smooth(0.25, 0.6, this.night);
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        if (cross && (xx === x + (w >> 1) || yy === y + (h >> 1))) { this.px(xx, yy, frame); continue; }
        if (lit > 0.05) {
          const g: RGB = [0.34 + 1.9 * lit, 0.3 + 1.3 * lit, 0.3 + 0.35 * lit];
          this.px(xx, yy, g, HOT);
        } else this.px(xx, yy, [0.32, 0.36, 0.42]);
      }
    }
  }
}

/** What the encounter's current moment asks of the courier. */
interface Act {
  pose: Pose; // null: walking frames
  to?: number; // walk (or ride) to this local column
  max?: number; // pace cap for that move
}

interface Env {
  night: number;
  rain: boolean;
  low: boolean;
  rows: number; // virtual rows per world unit (depth placement)
  right: number; // screen columns to the right of the courier's left column
  left: number; // screen columns to the left of it
}

interface Enc {
  kind: EncKind;
  t: number; // seconds since the stop (frozen for a tableau)
  cl: number; // courier's local column (0 at the stop)
  prog: number; // approach progress 0..1
  env: Env;
  v: Record<string, number>; // per-encounter memory
}

interface KindDef {
  minX: number; // leftmost prop column (for the approach: everything starts off screen)
  maxX: number; // rightmost prop column (scene leaves once this is off the left edge)
  sky?: boolean; // drawn relative to the courier on screen (not to the ground), from x = 0
  ox?: number; // a sky scene's texel column of local x = 0, when it reaches left of the courier as well
  fps: number; // overlay redraw rate while it changes
  ok: (env: Env) => boolean;
  stillT: number; // the moment shown as a still tableau under reduced motion
  line: string;
  lineT: number;
  act: (e: Enc) => Act | null; // null: done, walk on
  draw: (o: Overlay, e: Enc) => void;
  brisk?: boolean; // walk on briskly for a few seconds
  note?: { text: string; at: number }; // a message in the 8-Bit Quest box (pfNote.ts), at this moment
}

/** Depth placement: a row offset from the courier's feet for a world-height offset. */
const D = (e: Enc, w: number): number => Math.round(w * e.env.rows);

// ---- Shared props ---------------------------------------------------------------------
function waystone(o: Overlay, x: number, y: number, t: number): void {
  const sd: RGB = [0.22, 0.25, 0.29];
  const sl: RGB = [0.44, 0.48, 0.52];
  o.rect(x - 4, y, 9, 2, sl);
  o.rect(x - 4 + 5, y, 4, 2, sd);
  o.rect(x - 1, y + 2, 3, 6, sl);
  o.rect(x + 1, y + 2, 1, 6, sd);
  o.rect(x - 3, y + 8, 7, 5, sd);
  const pulse = 0.85 + 0.1 * Math.sin(t * 1.2);
  for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 3; xx++) o.px(x - 1 + xx, y + 9 + yy, [1.4 * pulse, 1.05 * pulse, 0.5 * pulse], HOT);
  for (let r = 0; r < 3; r++) o.rect(x - 4 + r, y + 13 + r, 9 - 2 * r, 1, r === 0 ? sd : sl);
}

function dirt(o: Overlay, x: number, y: number): void {
  const lit = h2(x * 3 + 7, y * 5 + 1) > 0.65;
  o.px(x, y, lit ? [0.58, 0.45, 0.3] : [0.46, 0.34, 0.22]);
}

function water(o: Overlay, x: number, y: number, t: number, still: boolean): void {
  // as the brook: per-row glints drifting slowly along the current (held still in Low Power)
  const sh = Math.sin(x * 0.55 + (still ? 0 : t * 1.2) + h2(y, 11) * 6.283);
  o.px(x, y, sh > 0.9 ? [0.44, 0.7, 0.84] : sh > 0.1 ? [0.16, 0.46, 0.68] : [0.07, 0.3, 0.5]);
}

/** A dark line from (x0,y0) to (x1,y1) (poles, barrier arm). */
function line(o: Overlay, x0: number, y0: number, x1: number, y1: number, c: (i: number) => RGB, layer = 0): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) {
    const f = n === 0 ? 0 : i / n;
    o.px(Math.round(x0 + (x1 - x0) * f), Math.round(y0 + (y1 - y0) * f), c(i), layer);
  }
}

// ---- The carriage procession ---------------------------------------------------------------
const HORSE_PAL: Record<string, RGB> = { ...P, n: [0.44, 0.28, 0.17], N: [0.28, 0.17, 0.11], x: [0.9, 0.86, 0.78], X: [0.7, 0.62, 0.54] };
// a horse facing right (drawn flipped: the procession comes from the right), two gaits
const HORSE_TOP = ['............N.n..', '...........Nnnnn.', '..........NNnnknn', '..........NnnnnxX', 'N........NNnnn...', 'NN.nnnnnnnnnnn...', 'NNnnnnnnnnnnnn...', 'N.nnnnnnnnnnnn...', 'N.nnnnnnnnnnn....', '..nnnNNNNNnnn....'];
const HORSE = [
  sp([...HORSE_TOP, '..nn.N....N.nn...', '..n...N..N...n...', '.n....N..N....n..', '.k....k..k....k..']),
  sp([...HORSE_TOP, '..nnN......Nnn...', '...nN......nN....', '...Nn......nN....', '...kk......kk....']),
];
// an outrider or the coachman: cap, face, tunic, boots
const RIDER = sp(['.cc.', 'cccc', '.ss.', 'gGgg', 'gGgg', '.dd.']);

const LEAD = 78; // from the lead outrider's nose to the coach
/** Where the procession is: columns of the lead outrider, the coach's front and the very end. */
function procession(e: Enc): { head: number; coach: number; tail: number } {
  const speed = 13;
  // reduced motion: one still moment, the coach beside the courier
  const coachAt = e.t === CARRIAGE_STILL ? 8 : Math.round(Math.max(1, e.env.right) + 6 + LEAD - speed * Math.max(0, e.t));
  return { head: coachAt - LEAD, coach: coachAt, tail: coachAt + 38 };
}
const CARRIAGE_STILL = -100;

/** The coach, front (left) end at x: body, window, roof, lamp, two spoked wheels, the driver up front. */
function coach(o: Overlay, x: number, y: number, t: number): void {
  const body: RGB = [0.16, 0.27, 0.25];
  const roof: RGB = [0.1, 0.17, 0.16];
  o.rect(x + 1, y + 3, 15, 8, body);
  o.rect(x + 1, y + 10, 15, 1, P.y);
  o.rect(x, y + 11, 17, 2, roof);
  o.rect(x + 11, y + 4, 1, 6, roof);
  o.window(x + 4, y + 5, 6, 4, roof, false);
  o.px(x + 13, y + 6, P.y);
  const lamp = smooth(0.3, 0.7, o.night);
  o.px(x, y + 9, lamp > 0.05 ? [2.2 * lamp + 0.4, 1.6 * lamp + 0.3, 0.6] : [0.7, 0.62, 0.4], lamp > 0.05 ? HOT : 0);
  for (const wx of [x + 3, x + 13]) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const r = Math.abs(dx) + Math.abs(dy);
      if (r === 2 || (r === 3 && Math.abs(dx) !== 3 && Math.abs(dy) !== 3)) o.px(wx + dx, y + 2 + dy, [0.18, 0.13, 0.1]);
    }
    const a = -t * 3;
    o.px(wx + Math.round(Math.cos(a)), y + 2 + Math.round(Math.sin(a)), P.y);
    o.px(wx, y + 2, [0.5, 0.36, 0.2]);
  }
  o.rect(x - 2, y + 9, 4, 1, [0.3, 0.22, 0.15]);
  o.figure(RIDER, x - 2, y + 10, P, true);
}

// ---- The carrier pigeon's message ------------------------------------------------------------
const WHITE_PIGEON: Record<string, RGB> = { ...P, q: [0.96, 0.95, 0.92], Q: [0.74, 0.74, 0.78], y: [0.74, 0.22, 0.18] };

/** Messages by pigeon post, all approved by the owner (17 Dec 2026). */
const PIGEON_POST = [
  'FREQUENT WALKER CLUB: 1,000,000 STEPS!',
  'PER DIEM UPDATE: $0 LODGING',
  'EXTRA MILE AWARD: POUCH QUEST',
  'TRAVEL VOUCHER RETURNED FOR CORRECTION',
  'POST: DEFER ROUTINE TRAVEL',
  'BOOTS ALLOWANCE APPROVED. EVENTUALLY.',
];

/** 3x5 capitals, digits and the punctuation the messages use. */
const FONT: Record<string, string> = {
  A: '.#.#.#####.##.#', B: '##.#.###.#.###.', C: '.###..#..#...##', D: '##.#.##.##.###.', E: '####..##.#..###',
  F: '####..##.#..#..', G: '.###..#.##.#.##', H: '#.##.#####.##.#', I: '###.#..#..#.###', J: '..#..#..##.#.#.',
  K: '#.##.###.#.##.#', L: '#..#..#..#..###', M: '#.########.##.#', N: '##.#.##.##.##.#', O: '.#.#.##.##.#.#.',
  P: '##.#.###.#..#..', Q: '.#.#.##.###..##', R: '##.#.###.#.##.#', S: '.###...#...###.', T: '###.#..#..#..#.',
  U: '#.##.##.##.####', V: '#.##.##.##.#.#.', W: '#.##.########.#', X: '#.##.#.#.#.##.#', Y: '#.##.#.#..#..#.',
  Z: '###..#.#.#..###', '0': '####.##.##.####', '1': '.#.##..#..#.###', '2': '##...#.#.#..###',
  '3': '##...#.#...###.', '4': '#.##.####..#..#', '5': '####..##...###.', '6': '.###..####.####',
  '7': '###..#.#..#..#.', '8': '####.#####.####', '9': '####.####..###.', ':': '....#.....#....',
  ',': '..........#.#..', '!': '.#..#..#.....#.', '$': '.####..#..####.', '.': '.............#.',
  '-': '......###......', '/': '..#..#.#.#..#..', "'": '.#..#..........', ' ': '...............',
};
function glyph(ch: string): string {
  return FONT[ch] ?? FONT[' '];
}

/** A text box centred on column cx with its bottom at row y, words wrapped to fit `avail` columns either side. */
function textBox(o: Overlay, text: string, cx: number, y: number, avail: number, a: number): void {
  if (a <= 0) return;
  const maxW = Math.max(40, Math.min(300, 2 * avail - 8));
  const perLine = Math.max(6, Math.floor((maxW - 6 + 1) / 4));
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const cur = lines[lines.length - 1];
    if (cur !== undefined && cur.length + 1 + word.length <= perLine) lines[lines.length - 1] = `${cur} ${word}`;
    else lines.push(word);
  }
  const longest = Math.max(...lines.map((l) => l.length));
  const w = longest * 4 - 1 + 6;
  const h = lines.length * 6 - 1 + 6;
  const x0 = Math.round(cx - w / 2);
  const ink: RGB = [0.96, 0.93, 0.84];
  const fill: RGB = [0.07, 0.09, 0.17];
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const edge = xx === 0 || yy === 0 || xx === w - 1 || yy === h - 1;
    const corner = (xx === 0 || xx === w - 1) && (yy === 0 || yy === h - 1);
    if (corner) continue;
    o.px(x0 + xx, y + yy, edge ? P.y : fill, FRONT, false, a);
  }
  // a small tail down towards the courier
  o.px(cx, y - 1, P.y, FRONT, false, a);
  lines.forEach((line, li) => {
    const top = y + h - 4 - li * 6;
    const lx = x0 + 3 + Math.floor((longest - line.length) * 2);
    for (let i = 0; i < line.length; i++) {
      const g = glyph(line[i]);
      for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r * 3 + c] === '#') o.px(lx + i * 4 + c, top - r, ink, FRONT, false, a);
    }
  });
}

/** The inn: stone ground floor, timber-framed upper floor, lit windows at night, a smoking chimney. */
function innHouse(o: Overlay, e: Enc, x0: number, b: number): void {
  const t = e.t;
  const W = 50;
  const plaster: RGB = [0.82, 0.76, 0.62];
  const beam: RGB = [0.36, 0.24, 0.16];
  // ground floor of stone, timber-framed upper floor
  for (let y = b; y < b + 10; y++) for (let x = x0; x < x0 + W; x++) o.px(x, y, ((x + ((y >> 1) & 1) * 2) & 3) === 0 || ((y & 1) === 0 && h2(x, y) > 0.8) ? [0.4, 0.4, 0.44] : [0.52, 0.52, 0.55]);
  o.rect(x0, b + 10, W, 12, plaster);
  o.rect(x0, b + 10, W, 1, beam);
  o.rect(x0, b + 21, W, 1, beam);
  for (let x = x0; x < x0 + W; x += 8) o.rect(x, b + 10, 1, 12, beam);
  // windows (lit at night: one just above the sleeper), the door, a lamp by it
  o.window(x0 + 3, b + 3, 5, 5, beam);
  o.window(x0 + 40, b + 3, 5, 5, beam);
  o.window(x0 + 11, b + 13, 5, 6, beam);
  o.window(x0 + 27, b + 13, 5, 6, beam);
  o.window(x0 + 42, b + 13, 4, 6, beam);
  o.rect(x0 + 14, b, 7, 9, [0.3, 0.2, 0.14]);
  o.rect(x0 + 14, b + 9, 7, 1, beam);
  o.px(x0 + 19, b + 4, P.y);
  const lamp = smooth(0.3, 0.7, e.env.night);
  o.px(x0 + 22, b + 7, [0.3, 0.3, 0.3]);
  o.px(x0 + 22, b + 6, lamp > 0.05 ? [2.2 * lamp + 0.4, 1.5 * lamp + 0.3, 0.5] : [0.5, 0.45, 0.35], lamp > 0.05 ? HOT : 0);
  // roof, overhanging the path on the left (the eaves), and a chimney
  for (let r = 0; r < 9; r++) {
    const l = x0 - 4 + r;
    o.rect(l, b + 22 + r, W + 8 - 2 * r, 1, r === 0 ? [0.3, 0.18, 0.16] : (r & 1 ? [0.46, 0.22, 0.18] : [0.56, 0.28, 0.22]));
  }
  o.rect(x0 + 36, b + 27, 4, 8, [0.45, 0.43, 0.45]);
  if (!e.env.low && t >= 0) {
    for (let k = 0; k < 3; k++) {
      const rise = (t * 0.05 + k / 3) % 1;
      const sx = x0 + 37 + Math.round(Math.sin(rise * 4 + k) * 1.5);
      const sy = b + 35 + Math.floor(rise * 10);
      if (rise < 0.85) o.rect(sx, sy, 2, 2, [0.7, 0.7, 0.72]);
    }
  }
}

const walkFrame = (dist: number): Spr => {
  const s = Math.floor(Math.abs(dist) / 5) & 3;
  return s === 0 ? C_WALK[0] : s === 2 ? C_WALK[2] : C_WALK[1];
};

// ---- The nine encounters ----------------------------------------------------------------
// ---- The brook: what floats and wades on it ------------------------------------------------
const WATER_PAL: Record<string, RGB> = {
  ...P,
  u: [0.36, 0.64, 0.5], U: [0.2, 0.42, 0.34], z: [0.78, 0.94, 0.86], // bottle glass
  n: [0.56, 0.4, 0.24], N: [0.38, 0.27, 0.17], M: [0.72, 0.56, 0.36], a: [0.95, 0.62, 0.2], // duck, wing, bill
  Y: [0.98, 0.86, 0.36], // duckling
  q: [0.66, 0.7, 0.76], Q: [0.44, 0.48, 0.56], // heron
};
const RIPPLE: RGB = [0.58, 0.8, 0.92];
/** The brook's middle lane, in rows from the courier's feet: clear of both banks wherever they wander. */
const lane = (e: Enc): number => D(e, -0.105);

/** Something afloat: its bottom row under the waterline, a glint either side, a wake behind it (to the right). */
function afloat(o: Overlay, s: Spr, x: number, wl: number, t: number, flip: boolean, wake = 0): void {
  o.clipY = wl;
  o.blit(s, x, wl - 1, WATER_PAL, flip, 0, true);
  o.clipY = -1e9;
  o.px(x - 1, wl, RIPPLE);
  o.px(x + s.w, wl, RIPPLE);
  for (let i = 1; i <= wake; i++) if (((i + Math.floor(t * 4)) & 1) === 0) o.px(x + s.w + i * 2, wl - (i & 1), RIPPLE);
}

const POUCH_FLOAT = sp(['.ooooo.', 'oooyooo', 'ooorooo', 'ooooooo', '.bbbbb.']);
const BOTTLE_FLOAT = sp(['.uuuuu...', 'uzwwwuuub', 'uwwwwuuub', '.UUUUU...']);
const BOTTLE_UP = sp(['.b.', '.u.', '.u.', 'uzu', 'uwu', 'uwu', 'UUU']);
const BOTTLE_OPEN = sp(['...', '.u.', '.u.', 'uzu', 'u.u', 'u.u', 'UUU']);
// facing right (drawn flipped: they swim downstream, to the left)
const DUCK = sp(['......nn...', '.....nnnkaa', '......nn...', 'n....nnnn..', 'nnnMMMnnn..', 'NNNNNNNN...', 'NNNNNNN....']);
const DUCKLING = sp(['...YY.', '..YYka', 'Y..YY.', 'YYYYY.', 'YYYY..']);

/** A grey heron wading in the brook, facing left: legs from w (its waterline) up; 0 neck up, 1 halfway, 2 bill in the water. */
function heron(o: Overlay, x: number, w: number, pose: number, cable: boolean, look: boolean): void {
  const q = WATER_PAL.q;
  const Q = WATER_PAL.Q;
  const k = P.k;
  const bill: RGB = [0.9, 0.74, 0.34];
  for (let y = w; y < w + 3; y++) { o.px(x + 1, y, k); o.px(x + 3, y, k); }
  // a tapering body, the tail end to the right, the dark flight feathers along its back
  o.rect(x, w + 3, 4, 1, q);
  o.rect(x - 1, w + 4, 7, 1, q);
  o.rect(x - 1, w + 5, 8, 1, Q);
  o.rect(x, w + 6, 6, 1, Q);
  o.rect(x + 1, w + 7, 3, 1, q);
  o.rect(x + 2, w + 5, 5, 1, [0.26, 0.28, 0.34]);
  if (pose === 0) {
    for (const [nx, ny] of [[0, 8], [-1, 9], [-1, 10], [0, 11], [0, 12]]) o.px(x + nx, w + ny, q);
    o.rect(x - 1, w + 13, 3, 1, q);
    o.px(x + 2, w + 13, k); // the black plume, trailing back
    o.px(x + 3, w + 12, k);
    o.px(x - 1, w + 13, k); // the eye
    const lift = look ? 1 : 0; // the head tilts a little now and then
    for (let i = 1; i <= 4; i++) o.px(x - 1 - i, w + 13 + (i > 2 ? lift : 0), bill);
    if (cable) { o.rect(x - 6, w + 9, 2, 4, P.w); o.px(x - 6, w + 10, P.r); }
  } else if (pose === 1) {
    line(o, x, w + 7, x - 4, w + 7, () => q);
    o.rect(x - 6, w + 7, 2, 1, q);
    o.px(x - 6, w + 7, k);
    for (let i = 1; i <= 3; i++) o.px(x - 6 - i, w + 7 - i, bill);
  } else {
    line(o, x, w + 7, x - 4, w + 3, () => q);
    o.rect(x - 5, w + 1, 1, 2, q);
    o.px(x - 6, w, bill);
    o.px(x - 6, w + 1, bill);
  }
}

/** A paper lantern on its little float, lit past the palette, its light broken in the water below. */
function paperLantern(o: Overlay, x: number, w: number, t: number, i: number, still: boolean): void {
  const f = still ? 1 : 0.86 + 0.14 * Math.sin(t * 6.5 + i * 2.1);
  o.rect(x - 2, w, 5, 1, [0.86, 0.8, 0.66]);
  o.rect(x - 1, w + 1, 3, 3, [2.1 * f, 1.05 * f, 0.32], HOT);
  o.px(x, w + 2, [2.9 * f, 2.2 * f, 0.95], HOT);
  o.rect(x - 1, w + 4, 3, 1, [0.5, 0.3, 0.2]);
  for (let r = 1; r <= 3; r++) if ((r + Math.floor(t * 3 + i)) % 3 !== 0) o.px(x + (r & 1 ? 0 : -1), w - r, [1.3 * f, 0.62, 0.2], HOT, true, 0.55);
  for (const [dx, dy] of [[-2, 2], [2, 2], [0, 5], [-2, 3], [2, 3]]) o.px(x + dx, w + dy, [1.1 * f, 0.5, 0.16], HOT, true, 0.28);
}

/** The mail packet: a little steamer, bow to the left, its smoke trailing back; it toots once as it passes. */
function packetBoat(o: Overlay, x: number, wl: number, t: number, still: boolean, toot: boolean): void {
  const hull: RGB = [0.55, 0.17, 0.14];
  const dark: RGB = [0.16, 0.12, 0.12];
  const cream: RGB = [0.93, 0.89, 0.77];
  const wood: RGB = [0.42, 0.3, 0.18];
  o.rect(x + 2, wl, 24, 1, dark);
  o.rect(x + 1, wl + 1, 26, 1, hull);
  o.rect(x, wl + 2, 28, 1, hull);
  o.rect(x, wl + 3, 28, 1, cream); // the rail
  o.rect(x + 8, wl + 4, 13, 3, cream);
  for (const wx of [x + 10, x + 13, x + 16]) o.window(wx, wl + 5, 2, 1, dark, false);
  o.rect(x + 7, wl + 7, 15, 1, dark);
  o.rect(x + 16, wl + 8, 3, 4, hull); // the funnel, a brass band, a black top
  o.rect(x + 16, wl + 9, 3, 1, P.y);
  o.rect(x + 16, wl + 12, 3, 1, dark);
  for (let y = wl + 4; y <= wl + 11; y++) o.px(x + 4, y, wood); // the mast at the bow, a plain pennant
  o.rect(x + 5, wl + 11, 3, 1, P.y);
  o.px(x + 5, wl + 10, P.y);
  for (let i = 0; i < 4; i++) {
    const a = still ? i * 0.25 : (t * 0.9 + i * 0.25) % 1;
    const g = 0.66 - a * 0.14;
    o.rect(x + 17 + Math.round(a * 11), wl + 13 + Math.round(a * 6), a > 0.5 ? 3 : 2, 2, [g, g, g + 0.04]);
  }
  if (toot && !still) {
    o.rect(x + 14, wl + 12, 1, 2, cream); // the whistle's steam
    if (Math.floor(t * 4) & 1) o.rect(x + 13, wl + 14, 2, 1, cream);
  }
  o.px(x - 1, wl, RIPPLE);
  o.px(x - 2, wl - 1, RIPPLE);
  for (let i = 0; i < 4; i++) if (((i + Math.floor(t * 5)) & 1) === 0 || still) o.px(x + 28 + i * 3, wl - (i & 1), RIPPLE);
}

/** Where the packet is: it comes in past the right edge once the courier has stopped, and steams off to the left. */
const BOAT_STILL = -100;
const boatX = (e: Enc): number => (e.t === BOAT_STILL ? 6 : Math.round(Math.max(1, e.env.right) + 4 - 12 * e.t));

/** The message in the bottle (owner, 16 Dec 2026), and how long he reads it: as long as the box is up. */
const BOTTLE_NOTE = "The scroll outlines the entire 3 FAM. You don't have time for this.";
const bottleRead = (): number => noteMs(BOTTLE_NOTE, false) / 1000;

const KINDS: Record<EncKind, KindDef> = {
  // 1. Border crossing (about a minute): barrier, gatehouse, two guards
  border: {
    minX: 11, maxX: 54, fps: 8, ok: () => true, stillT: 30,
    line: 'Border post: the seal held. The guard saluted the pouch, not the courier.', lineT: 30,
    act: (e) => {
      const t = e.t;
      if (t < 4) return { pose: 'stand' };
      if (t < 5) return { pose: 'present' };
      if (t < 9) return { pose: Math.floor((t - 5) / 0.7) % 2 === 0 ? 'tap' : 'present' };
      if (t < 34) return { pose: 'present' };
      if (t < 37) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const back = D(e, 0.03);
      // gatehouse: plank walls, a window (lit at night), a door, a shingled roof
      const gx0 = 38;
      const gb = back + 1;
      const wall: RGB = [0.56, 0.44, 0.3];
      o.rect(gx0, gb, 15, 13, wall);
      for (let y = gb; y < gb + 13; y += 3) o.rect(gx0, y, 15, 1, [0.44, 0.33, 0.22]);
      o.rect(gx0 + 2, gb, 4, 8, [0.28, 0.2, 0.15]);
      o.px(gx0 + 5, gb + 4, P.y);
      o.window(gx0 + 8, gb + 5, 5, 5, [0.3, 0.22, 0.16]);
      for (let r = 0; r < 5; r++) o.rect(gx0 - 2 + r, gb + 13 + r, 19 - 2 * r, 1, r & 1 ? [0.5, 0.2, 0.16] : [0.62, 0.26, 0.2]);
      o.rect(gx0 + 11, gb + 15, 2, 5, [0.45, 0.45, 0.48]); // stovepipe
      // barrier: post with a counterweight; the striped arm lifts in steps
      const px0 = 33;
      o.rect(px0, 0, 2, 9, [0.5, 0.5, 0.54]);
      o.rect(px0 - 1, 0, 4, 1, [0.36, 0.36, 0.4]);
      const lift = t >= 27 ? Math.min(4, Math.floor((t - 27) / 1.2) + 1) : 0;
      const ang = (Math.min(4, lift) / 4) * (Math.PI / 2) * 0.94;
      const L = 14;
      const ex = Math.round(px0 - Math.cos(ang) * L);
      const ey = Math.round(8 + Math.sin(ang) * L);
      line(o, px0, 8, ex, ey, (i) => (Math.floor(i / 3) & 1 ? P.w : P.r));
      o.rect(px0 + 2, 7, 3, 3, [0.3, 0.3, 0.34]); // counterweight
      // the guards: A reaches, confers, salutes; B stamps a paper, salutes
      const ax = 11 + (t > 2 && t < 7.5 ? -1 : 0);
      const ay = 1;
      let A = G_STAND;
      let aFace = true; // faces the courier (left)
      if (t > 2 && t < 7.5) A = G_REACH;
      if (t >= 10 && t < 23) { aFace = false; if (Math.floor((t - 10) / 2.5) % 2 === 1) A = G_NOD; }
      if (t >= 25) A = G_SALUTE;
      if (t >= 25 && e.cl > 24) A = G_STAND;
      o.figure(A, ax, ay, P, aFace);
      const bx = 35;
      let B = G_STAND;
      if (t >= 10 && t < 16 && Math.floor((t - 10) / 2.5) % 2 === 0) B = G_NOD;
      const stamping = t >= 16 && t < 24;
      if (stamping) B = G_HOLD;
      if (t >= 25) B = e.cl > 36 ? G_STAND : G_SALUTE;
      o.figure(B, bx, back, P, true);
      if (stamping) {
        // a travel paper held out, a rubber stamp brought down on it twice
        const s = t - 16;
        const down = s > 1.5 && s < 6 && Math.floor((s - 1.5) / 1.1) % 2 === 1;
        o.rect(bx - 2, back + 4, 3, 2, P.w, FRONT, false);
        if (s > 2.6) o.px(bx - 1, back + 4, P.r, FRONT, false);
        if (s > 1.5 && s < 6) {
          const sy = back + (down ? 6 : 8);
          o.rect(bx - 2, sy, 3, 1, P.b, FRONT, false);
          o.px(bx - 1, sy + 1, P.k, FRONT, false);
        }
      }
    },
  },

  // 2. The inn is full (night only): sleep under the eaves, pouch for a pillow
  inn: {
    minX: -8, maxX: 52, fps: 4, ok: (env) => env.night >= 0.45, stillT: 4,
    line: 'The inn was full. The pouch made an acceptable pillow.', lineT: 10,
    act: (e) => {
      const t = e.t;
      if (t < 2.5) return { pose: 'stand' };
      if (t < 6) return { pose: 'peer' };
      if (t < 7.2) return { pose: 'nod' };
      if (t < 8.2) return { pose: 'crouch' };
      // asleep until first light, or a couple of minutes at most
      if (e.v.wake === undefined && t > 8.2 && ((e.env.night < 0.3 && t > 30) || t > 104)) e.v.wake = t;
      const w = e.v.wake;
      if (w === undefined) return { pose: 'none' };
      if (t < w + 1.2) return { pose: 'crouch' };
      if (t < w + 3) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const back = D(e, 0.03);
      const b = back + 1;
      const x0 = -2;
      innHouse(o, e, x0, b);
      // the inn's signpost on the path: a painted board (a mug, no lettering) and, hung under it, FULL
      const px = 33;
      const wood: RGB = [0.4, 0.28, 0.17];
      o.rect(px, 0, 2, b + 18, wood);
      o.rect(px + 1, 0, 1, b + 18, [0.3, 0.2, 0.13]);
      o.rect(px - 12, b + 17, 13, 1, wood);
      o.px(px - 10, b + 16, [0.2, 0.18, 0.2]);
      o.px(px - 3, b + 16, [0.2, 0.18, 0.2]);
      o.rect(px - 12, b + 11, 11, 5, [0.42, 0.28, 0.16]);
      o.rect(px - 9, b + 12, 3, 3, [0.92, 0.82, 0.5]);
      o.px(px - 6, b + 13, [0.92, 0.82, 0.5]);
      const plY = b + 3; // the plank's bottom row
      o.px(px - 10, plY + 7, [0.2, 0.18, 0.2]);
      o.px(px - 3, plY + 7, [0.2, 0.18, 0.2]);
      o.rect(px - 15, plY, 17, 7, [0.7, 0.54, 0.32]);
      o.rect(px - 15, plY, 17, 1, [0.5, 0.36, 0.22]);
      'FULL'.split('').forEach((ch, i) => {
        const g = GLYPH[ch];
        for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r][c] === '#') o.px(px - 14 + i * 4 + c, plY + 5 - r, [0.16, 0.1, 0.08]);
      });
      // the courier asleep on the path under the eaves, and a slow "z"
      const asleep = e.t >= 8.2 && (e.v.wake === undefined || e.t < e.v.wake);
      if (asleep) {
        o.figure(C_SLEEP, -2, 0, P, false, FRONT);
        if (!e.env.low && e.env.rows > 0) {
          const zt = (t - 8.2) % 7;
          if (zt < 4.5) {
            const zy = 6 + Math.floor(zt * 1.3);
            const a = smooth(0, 0.8, zt) * smooth(4.5, 3.2, zt);
            const zx = 10 + Math.floor(zt * 0.5);
            const zc: RGB = [0.85, 0.88, 0.95];
            for (let i = 0; i < 3; i++) { o.px(zx + i, zy + 2, zc, FRONT, false, a); o.px(zx + i, zy, zc, FRONT, false, a); }
            o.px(zx + 1, zy + 1, zc, FRONT, false, a);
          }
        }
      }
    },
  },

  // 3. Relay handoff at a waystone: pouches swapped, a nod, and off the other way
  relay: {
    minX: 12, maxX: 30, fps: 24, ok: () => true, stillT: 6,
    line: 'Relay at the waystone: pouches exchanged, chain of custody intact.', lineT: 10,
    act: (e) => {
      const t = e.t;
      if (t < 1.5) return { pose: 'stand' };
      if (t < 2.5) return { pose: 'nod' };
      if (t < 4) return { pose: 'stand' };
      if (t < 8) return { pose: 'offer' };
      if (t < 10) return { pose: 'stand' };
      if (t < 11) return { pose: 'nod' };
      if (t < 19) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const back = D(e, 0.03);
      waystone(o, 26, back + 1, t);
      // the other courier: waits facing us, offers, nods, walks off to the left
      const rx0 = 14;
      const ry = 1;
      if (t < 11.5) {
        let s = C_STAND;
        if ((t >= 1.5 && t < 2.5) || (t >= 10 && t < 11)) s = C_NOD;
        if (t >= 4 && t < 8) s = C_OFFER;
        o.figure(s, rx0, ry, RELAY, true);
      } else {
        const d = (t - 11.5) * 20;
        const x = rx0 - Math.round(d);
        if (x > -120) o.figure(walkFrame(d), x, ry, RELAY, true);
      }
      // the two pouches pass between them
      if (t >= 4 && t < 8) {
        const k = clamp01((t - 5.2) / 1.2);
        const step = Math.round(k * 3);
        const ours = 10 + step;
        const theirs = 13 - step;
        const lift = k > 0 && k < 1 ? 1 : 0;
        const pouch = (x: number, y: number, seal: boolean): void => {
          o.rect(x, y, 2, 2, P['6'], FRONT, false);
          if (seal) o.px(x + (x < 12 ? 0 : 1), y, P['7'], FRONT, false);
        };
        pouch(ours, 4 + lift, true);
        pouch(theirs, 4, true);
      }
    },
  },

  // 4. River ferry: wait on the bank, then a raft across while the ferryman poles
  ferry: {
    minX: 12, maxX: 84, fps: 20, ok: () => true, stillT: 1,
    line: 'River crossing by raft. The ferryman asked no questions; the pouch offered no answers.', lineT: 20,
    act: (e) => {
      const t = e.t;
      const v = e.v;
      if (t < 15) return { pose: 'stand' };
      if (v.ph === undefined) v.ph = 0;
      // The courier boards at the bow and rides ahead of the ferryman, who poles from the stern,
      // so stepping off at the far bank never means walking through him.
      if (v.ph === 0) { if (e.cl >= 28) { v.ph = 1; v.t1 = t; } return { pose: null, to: 28, max: 0.5 }; }
      if (v.ph === 1) { if (t - v.t1 > 2) v.ph = 2; return { pose: 'stand' }; }
      if (v.ph === 2) { if (e.cl >= 70) { v.ph = 3; v.t3 = t; } return { pose: 'stand', to: 70, max: 0.2 }; }
      if (t - v.t3 < 2.5) return { pose: t - v.t3 > 1 ? 'nod' : 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const top = D(e, 0.067);
      const bot = D(e, -0.06);
      // the river, a little narrower towards the far bank
      for (let y = bot; y <= top; y++) {
        const f = (y - bot) / Math.max(1, top - bot);
        const l = Math.round(14 + 3 * f);
        const r = Math.round(80 - 3 * f);
        for (let x = l; x <= r; x++) {
          if (x === l || x === r) dirt(o, x, y);
          else water(o, x, y, t, e.env.low);
        }
      }
      // raft: at the far bank, poled across, boarded, ridden, left at the far bank
      const v = e.v;
      let rx: number;
      if (t < 2) rx = 58;
      else if (t < 14) rx = Math.round(58 - smooth(2, 14, t) * 42);
      else rx = 16;
      if (v.ph === 2) rx = e.cl - 12;
      if (v.ph === 3) rx = 58;
      const ry = -1; // the deck is the row under the courier's boots: no water shows between

      for (let x = rx; x < rx + 22; x++) {
        o.px(x, ry, (x & 3) === 0 ? [0.36, 0.24, 0.14] : [0.5, 0.35, 0.2]);
        o.px(x, ry - 1, [0.34, 0.22, 0.14]);
      }
      // ferryman at the stern, poling
      const fx = rx + 4;
      o.figure(F_POLE, fx, ry + 1, P, true);
      const moving = (t >= 2 && t < 14) || v.ph === 2;
      const phase = moving ? Math.floor(t / 1.3) & 1 : 0;
      const topX = fx + (phase ? 6 : 4);
      line(o, topX, ry + 12, topX - (phase ? -3 : 3) , ry - 6, () => [0.45, 0.33, 0.2]);
    },
  },

  // 5. Toll bridge: a hand held out, the seal shown, a sigh, a wave
  toll: {
    minX: 10, maxX: 50, fps: 6, ok: () => true, stillT: 6,
    line: 'Toll bridge: diplomatic exemption invoked. The keeper sighed, for the record.', lineT: 12,
    act: (e) => {
      const t = e.t;
      if (t < 3.5) return { pose: 'stand' };
      if (t < 4.5) return { pose: 'present' };
      if (t < 8) return { pose: Math.floor((t - 4.5) / 0.7) % 2 === 0 ? 'tap' : 'present' };
      if (t < 13) return { pose: 'present' };
      if (t < 15.5) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const back = D(e, 0.03);
      const top = D(e, 0.067);
      const bot = D(e, -0.06);
      // a creek under a plank bridge
      for (let y = bot; y <= top; y++) {
        const f = (y - bot) / Math.max(1, top - bot);
        const l = Math.round(24 + 2 * f);
        const r = Math.round(42 - 2 * f);
        for (let x = l; x <= r; x++) {
          if (x === l || x === r) dirt(o, x, y);
          else water(o, x, y, t, e.env.low);
        }
      }
      for (let x = 20; x <= 46; x++) {
        o.px(x, -1, (x & 1) ? [0.5, 0.36, 0.22] : [0.42, 0.3, 0.18]);
        o.px(x, -2, [0.3, 0.2, 0.13]);
        // the deck itself, back to the rail: planks across, a darker seam every third
        for (let y = 0; y < back; y++) o.px(x, y, x % 3 === 0 ? [0.34, 0.23, 0.15] : (y & 1) ? [0.47, 0.34, 0.21] : [0.43, 0.31, 0.19]);
      }
      // the back rail
      for (let x = 20; x <= 46; x++) o.px(x, back + 4, [0.46, 0.32, 0.2]);
      for (let x = 20; x <= 46; x += 6) o.rect(x, back, 1, 5, [0.4, 0.28, 0.17]);
      // the toll post with its box and a lantern
      o.rect(19, 0, 2, 12, [0.4, 0.28, 0.17]);
      o.rect(16, 7, 3, 3, [0.3, 0.22, 0.16]);
      o.px(17, 9, P.y);
      const lamp = smooth(0.3, 0.7, e.env.night);
      o.px(21, 11, [0.25, 0.22, 0.22]);
      o.px(21, 10, lamp > 0.05 ? [2.2 * lamp + 0.4, 1.5 * lamp + 0.3, 0.5] : [0.5, 0.45, 0.35], lamp > 0.05 ? HOT : 0);
      // the keeper
      let K = K_STAND;
      if (t > 2 && t < 8.5) K = K_HAND;
      if (t >= 8.5 && t < 10.5) K = K_SIGH;
      if (t >= 10.5 && t < 14) K = Math.floor((t - 10.5) / 0.8) % 2 === 0 ? K_WAVE : K_STAND;
      o.figure(K, 11, back, P, true);
      // the sigh: one small breath of mist
      if (!e.env.low && t >= 8.6 && t < 10.4) {
        const a = smooth(8.6, 9.0, t) * smooth(10.4, 9.6, t);
        o.px(11, back + 7, [0.86, 0.88, 0.92], FRONT, false, 0.6 * a);
        o.px(10, back + 8, [0.86, 0.88, 0.92], FRONT, false, 0.4 * a);
      }
    },
  },

  // 6. Rain shelter (rain only): under a big tree, the pouch checked and patted
  shelter: {
    minX: -18, maxX: 58, fps: 6, ok: (env) => env.rain, stillT: 8,
    line: 'Sheltering from the rain. The pouch remains dry, and inviolable.', lineT: 9,
    act: (e) => {
      const t = e.t;
      if (t < 3) return { pose: 'stand' };
      if (t < 4) return { pose: 'present' };
      if (t < 6.5) return { pose: 'nod' };
      if (t < 7) return { pose: 'present' };
      if (t < 10) return { pose: Math.floor((t - 7) / 0.6) % 2 === 0 ? 'tap' : 'present' };
      if (t < 11) return { pose: 'present' };
      if (t < 36) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const back = D(e, 0.03);
      const tx = 15;
      const leaf: RGB[] = [[0.05, 0.18, 0.12], [0.12, 0.36, 0.18], [0.3, 0.55, 0.24]];
      // trunk with roots
      for (let y = back; y < back + 26; y++) {
        const w = y < back + 2 ? 9 : y < back + 4 ? 7 : 6;
        const l = tx + 3 - (w >> 1);
        for (let x = l; x < l + w; x++) o.px(x, y, x < l + 2 ? [0.36, 0.24, 0.16] : (h2(x, y >> 1) > 0.8 ? [0.12, 0.08, 0.07] : [0.2, 0.13, 0.1]));
      }
      line(o, tx + 2, back + 16, tx - 8, back + 25, () => [0.2, 0.13, 0.1]);
      line(o, tx + 5, back + 18, tx + 15, back + 26, () => [0.2, 0.13, 0.1]);
      // canopy: overlapping lobes, 2x2 leaf clusters
      const lobes = [[tx + 3, back + 32, 21, 9], [tx - 13, back + 26, 13, 7], [tx + 20, back + 27, 14, 7], [tx - 2, back + 38, 14, 6], [tx + 12, back + 37, 13, 6]];
      for (let y = back + 17; y < back + 46; y++) {
        for (let x = tx - 26; x < tx + 36; x++) {
          let d = 9;
          for (const [cx, cy, rx, ry] of lobes) d = Math.min(d, Math.hypot((x - cx) / rx, (y - cy) / ry));
          if (d >= 1) continue;
          const c = h2(x >> 1, y >> 1);
          const lv = (y - back - 26) / 18 - (x - tx) / 80 + (c - 0.5) * 0.5 - d * 0.3;
          o.px(x, y, leaf[lv > 0.35 ? 2 : lv > -0.15 ? 1 : 0]);
        }
      }
      // drips from the canopy's edge (slow, a pixel each)
      if (!e.env.low) {
        for (let k = 0; k < 3; k++) {
          const dx = [tx - 22, tx + 30, tx - 14][k];
          const ph = ((t + k * 1.7) % 2.6) / 2.6;
          const dy = back + 23 - Math.floor(ph * (back + 25));
          if (dy >= -2) o.px(dx, dy, [0.6, 0.72, 0.86], 0, true, 0.7);
        }
      }
    },
  },

  // 7. Sheep crossing: a small flock crosses the path ahead; the courier waits
  sheep: {
    minX: 14, maxX: 52, fps: 8, ok: () => true, stillT: 9,
    line: 'Delayed by a flock in transit. Right of way conceded without protest.', lineT: 6,
    act: (e) => {
      const t = e.t;
      if (t < 10) return { pose: 'stand' };
      if (t < 11) return { pose: 'nod' };
      if (t < 27) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const top = D(e, 0.062);
      const bot = Math.min(-4, D(e, -0.03));
      // [end column, start delay, start row offset]: grazing by the brook, then up across the path
      // to the far grass, where they spread out (and stay behind the courier as he walks on)
      const flock = [[11, 0, 0], [31, 1.6, 1], [21, 3.4, 0], [51, 5, 1], [41, 7, 0]];
      const sheep = flock.map(([x1, s0, dy], i) => {
        const s = t - 1.5 - s0;
        const dur = 9;
        const k = clamp01(s / dur);
        const y0 = bot + dy;
        const y1 = top + (i & 1);
        const walking = s > 0 && s < dur;
        const graze = !walking && Math.floor(t / 2.3 + i * 1.7) % 3 === 0;
        return {
          x: x1 + 4 - Math.round(k * 4),
          y: Math.round(y0 + (y1 - y0) * k),
          spr: walking ? SHEEP[Math.floor(t * 3 + i) & 1] : graze ? SHEEP_GRAZE : SHEEP[0],
          flip: s < dur * 0.5 ? i % 2 === 0 : i % 3 !== 0,
        };
      });
      sheep.sort((a, b) => b.y - a.y); // far ones first
      for (const q of sheep) o.figure(q.spr, q.x, q.y, P, q.flip);
    },
  },

  // 8. Messenger bird: lands on the satchel, drops a tiny scroll; a brisk few steps after
  bird: {
    minX: 0, maxX: 12, sky: true, fps: 24, ok: () => true, stillT: 1, brisk: true,
    line: 'Urgent cable received by bird. Pace adjusted accordingly.', lineT: 4,
    act: (e) => {
      const t = e.t;
      if (t < 2) return { pose: 'stand' };
      if (t < 2.8) return { pose: 'hold' };
      if (t < 8) return { pose: 'read' };
      if (t < 9) return { pose: 'hold' };
      if (t < 10) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      // drawn relative to the courier on screen: it flies in from beyond the right edge and back out
      const t = e.t;
      const perchX = -1;
      const perchY = 5;
      const far = Math.min(e.env.right + 8, OW - OX_SKY - 10);
      if (t < 0 && e.prog < 1) {
        const p = smooth(0, 1, e.prog);
        const x = Math.round(perchX + (far - perchX) * (1 - p));
        const y = Math.round(perchY + 2 + 34 * Math.sin((1 - p) * 1.4));
        o.figure(BIRD[Math.floor(e.prog * 30) & 1], x - 3, y, P, true, FRONT);
        return;
      }
      if (t < 3.2) {
        o.figure(BIRD_PERCH, perchX, perchY, P, t > 2.2, FRONT); // perched (already while the courier slows)
        // the scroll drops from its beak into the courier's hand
        if (t > 1.2 && t < 2.2) {
          const k = clamp01((t - 1.2) / 0.9);
          o.px(Math.round(perchX + 4 + k * 5), Math.round(perchY + 3 - k * 2), P.w, FRONT, false);
        }
      } else {
        // off again, the way it came: up and away to the right
        const s = t - 3.2;
        const x = Math.round(perchX + s * 26);
        const y = Math.round(perchY + 2 + 30 * Math.sin(Math.min(1, s / 5) * 1.3));
        if (x < far) o.figure(BIRD[Math.floor(s * 6) & 1], x - 3, y, P, false, FRONT);
        else e.v.gone = 1;
      }
      // the cable in the courier's hands
      if (t >= 2 && t < 9) {
        const reading = t >= 2.8 && t < 8;
        const bx = reading ? 8 : 9;
        const by = reading ? 6 : 4;
        o.rect(bx, by, 2, 3, P.w, FRONT, false);
        o.px(bx, by + 2, [0.6, 0.55, 0.5], FRONT, false);
      }
    },
  },

  // 9. Crossroads: a squint at the signpost, the map turned upside down, a path picked
  crossroads: {
    minX: 8, maxX: 60, fps: 6, ok: () => true, stillT: 11,
    line: 'At the crossroads, the map was consulted from both ends.', lineT: 12,
    act: (e) => {
      const t = e.t;
      if (t < 2) return { pose: 'stand' };
      if (t < 6) return { pose: 'peer' };
      if (t < 15) return { pose: 'hold' };
      if (t < 16) return { pose: 'nod' };
      if (t < 17.5) return { pose: 'peer' };
      if (t < 19) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const back = D(e, 0.03);
      const top = D(e, 0.067);
      // a side path branching off up the bank
      for (let y = 2; y <= top + 2; y++) {
        const c = 18 + Math.round((y - 2) * 1.3);
        for (let x = c - 3; x <= c + 3; x++) dirt(o, x, y);
      }
      // signpost: a post and three boards (dots for lettering), pointing three ways
      const sx = 13;
      o.rect(sx, back, 2, 18, [0.42, 0.3, 0.18]);
      o.rect(sx + 1, back, 1, 18, [0.32, 0.22, 0.14]);
      const board = (y: number, dir: number, len: number, col: RGB): void => {
        for (let i = 0; i < len; i++) {
          const x = dir > 0 ? sx + 2 + i : sx - 1 - i;
          const tip = i === len - 1;
          o.px(x, y, col);
          if (!tip) { o.px(x, y + 1, col); o.px(x, y - 1, col); }
          if (!tip && i > 0 && i < len - 2 && (i & 1)) o.px(x, y, [0.25, 0.18, 0.12]);
        }
      };
      board(back + 16, 1, 9, [0.66, 0.5, 0.3]);
      board(back + 12, -1, 8, [0.6, 0.44, 0.26]);
      board(back + 8, 1, 7, [0.56, 0.4, 0.24]);
      // the map: unfolded, turned upside down, turned back
      if (t >= 6 && t < 15) {
        const flipped = t >= 9 && t < 13.5;
        const lift = (t >= 8.6 && t < 9.2) || (t >= 13.1 && t < 13.7) ? 1 : 0;
        const mx = 7;
        const my = 4 + lift;
        o.rect(mx, my, 5, 4, [0.9, 0.84, 0.66], FRONT, false);
        // a route line and a red mark, which end up the other way up
        const route = [[0, 0], [1, 1], [2, 1], [3, 2]];
        for (const [rx, ry] of route) o.px(mx + (flipped ? 4 - rx : rx), my + (flipped ? 3 - ry : ry), [0.4, 0.5, 0.62], FRONT, false);
        o.px(mx + (flipped ? 0 : 4), my + (flipped ? 0 : 3), P.r, FRONT, false);
      }
    },
  },

  // 10. Tea cart at the bend: a cup poured, taken standing, handed back
  teaCart: {
    minX: 10, maxX: 34, fps: 10, ok: () => true, stillT: 10,
    line: 'A tea cart at the bend. One cup, taken standing, as protocol allows.', lineT: 9,
    act: (e) => {
      const t = e.t;
      if (t < 2) return { pose: 'stand' };
      if (t < 3) return { pose: 'nod' };
      if (t < 7) return { pose: 'stand' };
      if (t < 8) return { pose: 'offer' };
      if (t < 15) return { pose: 'read' };
      if (t < 16) return { pose: 'offer' };
      if (t < 17) return { pose: 'nod' };
      if (t < 18) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const back = D(e, 0.02);
      const cx = 14; // the cart's left end
      const wood: RGB = [0.5, 0.33, 0.19];
      const dark: RGB = [0.34, 0.22, 0.13];
      // the vendor stands behind the cart, facing the courier
      let K = K_STAND;
      if (t >= 4 && t < 6.5) K = K_HAND;
      if (t >= 16 && t < 17) K = K_SIGH;
      o.figure(K, cx + 9, back + 1, P, true);
      // cart: a box on two spoked wheels, a striped awning on two poles
      o.rect(cx, 3, 16, 6, wood);
      o.rect(cx, 8, 16, 1, dark);
      o.rect(cx, 3, 16, 1, dark);
      for (let x = cx + 2; x < cx + 16; x += 4) o.rect(x, 4, 1, 4, dark);
      for (const wx of [cx + 3, cx + 12]) {
        o.rect(wx - 1, 0, 3, 3, [0.2, 0.15, 0.12]);
        o.px(wx, 1, P.y);
      }
      o.rect(cx + 1, 9, 1, 10, dark);
      o.rect(cx + 14, 9, 1, 10, dark);
      for (let x = cx - 1; x <= cx + 16; x++) {
        const stripe = ((x - cx) >> 1) & 1 ? P.w : P.r;
        o.px(x, 19, stripe);
        o.px(x, 18, stripe);
        if (((x - cx) & 1) === 0) o.px(x, 17, stripe);
      }
      // the brass kettle on the cart (tilted to pour), the cups beside it, steam while it is hot
      const pour = t >= 4 && t < 6.5;
      const kx = cx + 9;
      o.rect(kx, 9, 4, 3, P.y);
      o.px(kx + 1, 12, P.y);
      o.px(kx + 2, 12, P.y);
      if (pour) {
        o.px(kx - 1, 10, P.y);
        o.px(kx - 2, 9, P.y);
        o.px(kx - 2, 8, [0.62, 0.42, 0.22], FRONT, false);
      } else o.px(kx + 4, 10, P.y);
      o.rect(cx + 3, 9, 2, 2, P.w);
      o.rect(cx + 6, 9, 2, 2, P.w);
      if (!e.env.low && t >= 0) {
        for (let k = 0; k < 2; k++) {
          const rise = (t * 0.35 + k / 2) % 1;
          o.px(kx + 2 + Math.round(Math.sin(rise * 5 + k)), 13 + Math.floor(rise * 5), [0.82, 0.82, 0.84], 0, false, 1 - rise);
        }
      }
      // the cup in the courier's hand, then handed back
      const cup = (x: number, y: number): void => {
        o.rect(x, y, 2, 2, P.w, FRONT, false);
        o.px(x, y + 1, [0.62, 0.42, 0.22], FRONT, false);
      };
      if (t >= 6.5 && t < 7.5) cup(cx - 1, 9);
      if (t >= 7.5 && t < 8) cup(9, 5);
      if (t >= 8 && t < 15) cup(8, 7);
      if (t >= 15 && t < 16) cup(10, 5);
    },
  },

  // 11. A fallen log across the road, rolled aside by hand
  fallenLog: {
    minX: 11, maxX: 32, fps: 16, ok: () => true, stillT: 4,
    line: 'A fallen log on the road. Moved by hand; no work order raised.', lineT: 11,
    act: (e) => {
      const t = e.t;
      if (t < 2) return { pose: 'stand' };
      if (t < 5) return { pose: 'peer' };
      if (t < 6) return { pose: 'stand' };
      if (t < 7.5) return { pose: 'crouch', to: 2, max: 0.4 };
      if (t < 11) return { pose: 'crouch' };
      if (t < 12) return { pose: 'stand' };
      if (t < 13) return { pose: 'nod' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      // the log lies along the road just ahead; pushed, it rolls off the near edge and away
      const roll = clamp01((t - 8) / 3);
      const dy = -Math.round(roll * roll * 30);
      const lx = 13;
      const L = 20;
      const bark: RGB = [0.38, 0.26, 0.17];
      const barkD: RGB = [0.26, 0.18, 0.12];
      const ring: RGB = [0.78, 0.62, 0.4];
      const turn = Math.floor(roll * 6);
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < L; x++) {
          const edge = (y === 0 || y === 4) && (x === 0 || x === L - 1);
          if (edge) continue;
          const groove = ((x * 3 + y * 5 + turn * 2) % 7) === 0;
          o.px(lx + x, y + dy, y === 4 ? barkD : groove ? barkD : bark, roll > 0 ? FRONT : 0);
        }
      }
      // the cut end, with its rings, and a stub of a branch with two leaves
      o.rect(lx + L - 2, 1 + dy, 2, 3, ring, roll > 0 ? FRONT : 0);
      o.px(lx + L - 1, 2 + dy, [0.55, 0.4, 0.24], roll > 0 ? FRONT : 0);
      const bx = lx + 7 + (turn & 1);
      o.px(bx, 5 + dy, barkD, roll > 0 ? FRONT : 0);
      o.px(bx + 1, 6 + dy, barkD, roll > 0 ? FRONT : 0);
      o.px(bx + 2, 7 + dy, [0.34, 0.52, 0.28], roll > 0 ? FRONT : 0);
      o.px(bx + 1, 7 + dy, [0.28, 0.44, 0.24], roll > 0 ? FRONT : 0);
      // a little dust where it was
      if (t >= 8 && t < 10 && !e.env.low) {
        for (let i = 0; i < 6; i++) o.px(lx + 2 + i * 3, 1 + ((i + Math.floor(t * 4)) & 1), [0.66, 0.58, 0.46], 0, true, 1 - (t - 8) / 2);
      }
    },
  },

  // 12. Seal re-press: the wax seal cracked in transit, warmed at a candle on a stump and pressed again
  sealRepress: {
    minX: 10, maxX: 20, fps: 12, ok: () => true, stillT: 8,
    line: 'Seal cracked in transit. Re-pressed by candlelight; integrity restored.', lineT: 12,
    act: (e) => {
      const t = e.t;
      if (t < 2) return { pose: 'stand' };
      if (t < 4) return { pose: 'present' };
      if (t < 5) return { pose: 'peer' };
      if (t < 8) return { pose: 'present' };
      if (t < 11) return { pose: Math.floor((t - 8) / 0.6) % 2 === 0 ? 'tap' : 'present' };
      if (t < 12.5) return { pose: 'present' };
      if (t < 13.5) return { pose: 'nod' };
      if (t < 14.5) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      // the stump, cut flat, and a stub of candle on it
      const sx = 12;
      o.rect(sx, 0, 6, 5, [0.42, 0.3, 0.19]);
      o.rect(sx, 5, 6, 1, [0.72, 0.58, 0.38]);
      o.px(sx + 2, 5, [0.6, 0.46, 0.3]);
      o.px(sx - 1, 0, [0.42, 0.3, 0.19]);
      o.px(sx + 6, 0, [0.42, 0.3, 0.19]);
      o.rect(sx + 2, 6, 2, 3, P.w);
      const flick = Math.floor(t * 9) % 3;
      const glow = 1.4 + 0.25 * flick;
      o.px(sx + 2 + (flick === 1 ? 1 : 0), 9, [glow + 0.6, glow * 0.75, 0.35], HOT);
      o.px(sx + 2 + (flick === 1 ? 1 : 0), 10, [glow + 0.3, glow * 0.55, 0.25], HOT);
      // the stick of red wax held to the flame, then a drop on the seal
      if (t >= 5 && t < 8) {
        o.rect(sx, 9, 1, 2, P.r, FRONT, false);
        if (t >= 6.5) {
          const k = clamp01((t - 6.5) / 1.2);
          o.px(Math.round(sx - 1 - k * 3), Math.round(8 - k * 3), P.r, FRONT, false);
        }
      }
      // the seal flashes as it takes the ring
      if (t >= 8 && t < 11 && Math.floor((t - 8) / 0.6) % 2 === 0) o.px(8, 4, [2.4, 0.9, 0.6], FRONT | HOT);
      if (t >= 11 && t < 12.5) o.px(8, 4, [1.6, 0.5, 0.4], FRONT | HOT, true, 1 - (t - 11) / 1.5);
    },
  },

  // 13. A carriage procession: outriders with pennants, two horses and a coach; the courier stands aside
  carriage: {
    minX: 0, maxX: 6, fps: 16, ok: () => true, stillT: CARRIAGE_STILL,
    line: 'A carriage procession had the right of way. The courier stood aside and counted the horses.', lineT: 6,
    act: (e) => {
      const t = e.t;
      const p = procession(e);
      if (t < 1) return { pose: 'stand' };
      if (p.coach > -4 && p.coach < 20) return { pose: 'nod' };
      if (p.tail > -18) return { pose: 'stand' };
      if (e.v.passed === undefined) e.v.passed = t;
      if (t < e.v.passed + 1.5) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const p = procession(e);
      const y = D(e, 0.016); // the far side of the road: they pass behind the courier
      const gait = Math.floor(t * 6) & 1;
      const pennant = (x: number, yy: number, a: RGB, b: RGB): void => {
        o.rect(x, yy, 1, 10, [0.3, 0.24, 0.18]);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3 - (i >> 1); j++) o.px(x - 1 - i, yy + 9 - j, j === 1 ? b : a);
      };
      const outrider = (x: number, a: RGB, b: RGB): void => {
        o.figure(HORSE[gait], x, y, HORSE_PAL, true);
        o.rect(x + 7, y + 6, 6, 2, a); // the saddle cloth
        o.figure(RIDER, x + 8, y + 9, P, true);
        o.rect(x + 9, y + 5, 2, 4, P.d); // a leg down its side, and the boot
        o.px(x + 8, y + 5, P.d);
        pennant(x + 6, y + 12, a, b);
      };
      outrider(p.head, P.y, P.G);
      outrider(p.head + 21, P.w, P.r);
      // the coach horses in harness, then the coach with its driver up front
      o.figure(HORSE[gait], p.coach - 36, y, HORSE_PAL, true);
      o.figure(HORSE[gait ^ 1], p.coach - 18, y, HORSE_PAL, true);
      o.rect(p.coach - 26, y + 6, 27, 1, [0.3, 0.22, 0.15]);
      coach(o, p.coach, y, t);
      outrider(p.coach + 22, P.y, P.G);
    },
  },

  // 14. Delivery to the inn by day: the pouch handed over at the door, a fresh one received
  delivery: {
    minX: -8, maxX: 52, fps: 10, ok: (env) => env.night < 0.45, stillT: 7.5,
    line: 'Delivered to the inn. A fresh pouch was waiting behind the bar.', lineT: 9,
    act: (e) => {
      const t = e.t;
      if (t < 4) return { pose: 'stand' };
      if (t < 6.5) return { pose: 'offer' };
      if (t < 7.2) return { pose: 'stand' };
      if (t < 9) return { pose: 'hold' };
      if (t < 10) return { pose: 'nod' };
      if (t < 13) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const b = D(e, 0.03) + 1;
      const x0 = -2;
      innHouse(o, e, x0, b);
      // the open door while the keeper is out
      const out = t >= 1.5 && t < 13.5;
      o.rect(x0 + 14, b, 7, 9, out ? [0.12, 0.09, 0.08] : [0.3, 0.2, 0.14]);
      o.rect(x0 + 14, b + 9, 7, 1, [0.36, 0.24, 0.16]);
      // the keeper: out of the door and down to the road, the exchange, a wave, and back in
      if (out) {
        const down = smooth(1.5, 3.8, t) * smooth(13.5, 11.5, t);
        const ky = Math.round(b - (b - 1) * down);
        let K = K_STAND;
        if (t >= 5 && t < 7.2) K = K_HAND;
        if (t >= 10 && t < 11.6) K = Math.floor((t - 10) / 0.4) % 2 === 0 ? K_WAVE : K_STAND;
        o.figure(K, 12, ky, P, true);
      }
      // the courier's pouch goes to the keeper; the fresh one (a green seal) comes back
      const pouch = (x: number, y: number, seal: RGB): void => {
        o.rect(x, y, 2, 2, P['6'], FRONT, false);
        o.px(x + 1, y + 1, seal, FRONT, false);
      };
      if (t >= 5 && t < 6.5) pouch(Math.round(10 + clamp01((t - 5) / 1.2) * 3), 4, P['7']);
      if (t >= 6.5 && t < 7.2) pouch(Math.round(13 - clamp01((t - 6.5) / 0.6) * 3), 4, [0.3, 0.6, 0.36]);
      if (t >= 7.2 && t < 9) pouch(8, 3, [0.3, 0.6, 0.36]);
    },
  },

  // Very rare: a white carrier pigeon with a message on a scroll, shown in a text box above the courier
  pigeon: {
    minX: 0, maxX: 12, sky: true, ox: 160, fps: 24, ok: () => true, stillT: 6,
    line: '', lineT: 3,
    act: (e) => {
      const t = e.t;
      if (t < 2) return { pose: 'stand' };
      if (t < 2.8) return { pose: 'hold' };
      if (t < 11) return { pose: 'read' };
      if (t < 12) return { pose: 'hold' };
      if (t < 13) return { pose: 'nod' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const perchX = -1;
      const perchY = 5;
      const far = Math.min(e.env.right + 8, OW - 160 - 10);
      if (e.v.msg === undefined) e.v.msg = Math.floor(Math.random() * PIGEON_POST.length);
      if (t < 0 && e.prog < 1) {
        const p = smooth(0, 1, e.prog);
        const x = Math.round(perchX + (far - perchX) * (1 - p));
        const y = Math.round(perchY + 2 + 34 * Math.sin((1 - p) * 1.4));
        o.figure(BIRD[Math.floor(e.prog * 30) & 1], x - 3, y, WHITE_PIGEON, true, FRONT);
        return;
      }
      if (t < 12) {
        o.figure(BIRD_PERCH, perchX, perchY, WHITE_PIGEON, t > 11, FRONT);
      } else {
        const s = t - 12;
        const x = Math.round(perchX + s * 26);
        const y = Math.round(perchY + 2 + 30 * Math.sin(Math.min(1, s / 5) * 1.3));
        if (x < far) o.figure(BIRD[Math.floor(s * 6) & 1], x - 3, y, WHITE_PIGEON, false, FRONT);
        else e.v.gone = 1;
      }
      // the scroll in the courier's hands, and its message above
      if (t >= 2 && t < 12) {
        o.rect(8, 6, 2, 3, P.w, FRONT, false);
        o.px(8, 8, P.r, FRONT, false);
      }
      if (t >= 2.8 && t < 11) textBox(o, PIGEON_POST[e.v.msg], 5, 22, Math.min(e.env.left, e.env.right), smooth(2.8, 3.3, t) * smooth(11, 10.5, t));
    },
  },

  // ---- On the brook (owner, 16 Dec 2026). Their lines are the owner's copy, 22 Dec 2026. ----

  // A pouch floats down; the courier hooks it out with a pole, checks the seal and takes it on
  pouchOverboard: {
    minX: 30, maxX: 40, fps: 12, ok: () => true, stillT: 8.4,
    line: 'A pouch came down the brook. Fished out, seal intact. Contents: damp, but still classified.', lineT: 12,
    act: (e) => {
      const t = e.t;
      if (t < 1) return { pose: 'stand' };
      if (t < 6.5) return { pose: 'peer' };
      if (t < 9.4) return { pose: 'offer' }; // the pole out, hooking it, lifting it in
      if (t < 10.4) return { pose: 'stand' };
      if (t < 12) return { pose: 'present' };
      if (t < 13) return { pose: 'tap' };
      if (t < 14) return { pose: 'nod' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const wl = lane(e);
      const bob = Math.floor(t * 1.6) & 1;
      const pole = (tx: number, ty: number): void => line(o, 9, 5, tx, ty, (i) => (i & 3 ? [0.46, 0.33, 0.2] : [0.36, 0.25, 0.15]), FRONT);
      const px = t < 0 ? 30 : Math.round(30 - Math.min(t, 6.8) * 2.2);
      if (t < 7.5) afloat(o, POUCH_FLOAT, px, wl + bob, t, false, 2);
      if (t >= 6.5 && t < 7.5) {
        // the pole goes down to it
        const k = smooth(6.5, 7.4, t);
        pole(Math.round(12 + (px + 3 - 12) * k), Math.round(1 + (wl + 3 - 1) * k));
      } else if (t >= 7.5 && t < 9.4) {
        // and lifts it, dripping, up onto the bank beside him
        const k = smooth(7.5, 9.2, t);
        const tx = Math.round(px + 3 + (13 - px - 3) * k);
        const ty = Math.round(wl + 3 + (5 - wl - 3) * k + Math.sin(k * Math.PI) * 4);
        pole(tx, ty);
        o.blit(POUCH_FLOAT, tx - 3, ty - 4, WATER_PAL, false, 0, true);
        if (Math.floor(t * 6) & 1) o.px(tx - 1, ty - 6, RIPPLE);
      }
      if (t >= 9.4 && t < 10.4) o.blit(POUCH_FLOAT, 11, 0, WATER_PAL, false, 0, true);
    },
  },

  // The mail packet steams past downstream; the courier waves
  mailBoat: {
    minX: 0, maxX: 30, fps: 16, ok: () => true, stillT: BOAT_STILL,
    line: 'The mail packet steamed past downstream. It does not stop for couriers; it barely stops for mail.', lineT: 7,
    act: (e) => {
      if (e.t === BOAT_STILL) return { pose: 'waveA' };
      const bx = boatX(e);
      if (bx > 34) return { pose: 'stand' };
      if (bx > -8) return { pose: Math.floor(e.t * 3) % 2 ? 'waveA' : 'waveB' };
      if (bx > -36) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      if (e.t < 0 && e.t !== BOAT_STILL) return;
      const bx = boatX(e);
      packetBoat(o, bx, lane(e) + 1, e.t === BOAT_STILL ? 0 : e.t, e.env.low || e.t === BOAT_STILL, bx > 6 && bx < 20);
    },
  },

  // A duck convoy swims by in formation; the last duckling carries an envelope
  duckConvoy: {
    minX: 44, maxX: 84, fps: 10, ok: (env) => env.night < 0.6, stillT: 9,
    line: 'The duck convoy really messed up brook traffic, during rush hour too!', lineT: 13,
    act: (e) => {
      const t = e.t;
      if (t < 2) return { pose: 'stand' };
      if (t < 13) return { pose: 'peer' };
      if (t < 14) return { pose: 'nod' };
      if (t < 17) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const wl = lane(e);
      const x0 = Math.round(46 - 4.5 * Math.max(0, t));
      afloat(o, DUCK, x0, wl, t, true, 3);
      for (let i = 0; i < 4; i++) {
        const x = x0 + 13 + i * 8;
        const bob = Math.floor(t * 2.4 + i * 0.7) & 1;
        afloat(o, DUCKLING, x, wl + bob, t, true, 1);
        if (i === 3) {
          // the envelope, on its back
          o.rect(x + 3, wl + 1 + bob, 3, 2, P.w);
          o.px(x + 4, wl + 2 + bob, P.r);
        }
      }
    },
  },

  // A heron in the shallows strikes, comes up with an old cable, reads it and lets it go
  heron: {
    minX: 12, maxX: 34, fps: 12, ok: () => true, stillT: 7,
    line: 'A heron fished out the cable, yet another daily activity report, and released it back into the wild.', lineT: 10,
    act: (e) => {
      const t = e.t;
      if (t < 4) return { pose: 'stand' };
      if (t < 9.5) return { pose: 'peer' };
      if (t < 10.5) return { pose: 'nod' };
      if (t < 13) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const hx = 26;
      const w = lane(e) + 2;
      const pose = t < 4 ? 0 : t < 4.25 ? 1 : t < 5 ? 2 : t < 5.4 ? 1 : 0;
      heron(o, hx, w, pose, t >= 5 && t < 9.2, t < 4 && Math.floor(t / 1.7) % 2 === 1);
      if (pose === 2) {
        o.px(hx - 8, w, RIPPLE);
        o.px(hx - 4, w, RIPPLE);
        if (t > 4.6) o.px(hx - 6, w + 2, RIPPLE);
      }
      if (t >= 9.2) {
        // the cable drops to the water and drifts off downstream
        const s = t - 9.2;
        const fall = Math.min(1, s / 0.4);
        const cx = Math.round(hx - 6 - Math.max(0, s - 0.4) * 2.5);
        const cy = Math.round(w + 9 - fall * 9);
        o.rect(cx, cy, 3, 1, P.w);
        o.px(cx + 1, cy, P.r);
        if (fall >= 1) { o.px(cx - 1, w, RIPPLE); o.px(cx + 3, w, RIPPLE); }
      }
    },
  },

  // At night: paper lanterns float past, lit, their light broken in the water
  paperLanterns: {
    minX: 40, maxX: 112, fps: 12, ok: (env) => env.night > 0.55, stillT: 8,
    line: 'Paper lanterns floated past, each one a wish from the ICASS Survey.', lineT: 7,
    act: (e) => {
      const t = e.t;
      if (t < 3) return { pose: 'stand' };
      if (t < 15) return { pose: 'peer' };
      if (t < 16) return { pose: 'nod' };
      if (t < 18) return { pose: 'stand' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const wl = lane(e);
      for (let i = 0; i < 5; i++) {
        const x = Math.round(42 + i * 17 - 3.4 * Math.max(0, t));
        paperLantern(o, x, wl + (i % 3) - 1, t, i, e.env.low);
      }
    },
  },

  // In rain: the brook is over the road, and the courier crosses by stepping stones
  steppingStones: {
    minX: 12, maxX: 54, fps: 12, ok: (env) => env.rain, stillT: 6,
    line: 'The brook was over the road. Crossed by stepping stone, boots nearly dry.', lineT: 8,
    act: (e) => {
      const t = e.t;
      if (t < 1.8) return { pose: 'peer' };
      if (e.cl < 44 && !e.v.over) return { pose: Math.floor(t * 2.6) & 1 ? 'hop' : 'stand', to: 44, max: 0.28 };
      if (!e.v.over) e.v.over = t;
      if (t - e.v.over < 1) return { pose: 'nod' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      // a rounded spill over the road, and a run-off channel down to the brook
      const lo = D(e, -0.075);
      const top = D(e, 0.028);
      const bot = D(e, -0.03);
      const mid = (top + bot) / 2;
      const half = Math.max(1, (top - bot) / 2);
      for (let y = lo; y <= top; y++) {
        let x0: number;
        let x1: number;
        if (y >= bot) {
          const f = Math.sqrt(Math.max(0, 1 - ((y - mid) / (half + 0.8)) ** 2));
          x0 = Math.round(33 - 21 * f + h2(y, 5) * 2);
          x1 = Math.round(33 + 21 * f - h2(y, 9) * 2);
        } else {
          x0 = 27 + Math.floor(h2(y, 3) * 2);
          x1 = 36 - Math.floor(h2(y, 7) * 2);
        }
        for (let x = x0; x <= x1; x++) water(o, x, y, t, e.env.low);
      }
      // rain rings on the flood
      if (!e.env.low) for (let i = 0; i < 3; i++) {
        const k = Math.floor(t * 2 + i * 0.37);
        const rx = 16 + Math.floor(h2(k, i) * 34);
        const ry = bot + Math.floor(h2(i, k) * (top - bot));
        o.px(rx, ry, RIPPLE);
      }
      for (const sx of [14, 22, 30, 38, 46]) {
        o.rect(sx, -1, 5, 1, [0.36, 0.38, 0.42]);
        o.rect(sx, 0, 5, 1, [0.62, 0.64, 0.68]);
        o.rect(sx + 1, 1, 3, 1, [0.74, 0.76, 0.8]);
        o.px(sx - 1, -1, RIPPLE);
        o.px(sx + 5, -1, RIPPLE);
      }
    },
  },

  // Very rare: a message in a bottle. He fishes it out and reads the scroll (in the 8-Bit Quest box),
  // then puts it back and sets it on its way down the brook (owner, 16 Dec 2026).
  bottle: {
    minX: 30, maxX: 30, fps: 12, ok: () => true, stillT: 9,
    line: '', lineT: 4.6,
    note: { text: BOTTLE_NOTE, at: 4.6 },
    act: (e) => {
      const t = e.t;
      const r = bottleRead();
      if (t < 1) return { pose: 'stand' };
      if (t < 3) return { pose: 'peer' };
      if (t < 3.8) return { pose: 'crouch' }; // down to the water for it
      if (t < 4.6) return { pose: 'hold' }; // uncorked, the scroll out
      if (t < 4.6 + r) return { pose: 'read' };
      if (t < 5.4 + r) return { pose: 'hold' }; // rolled up and back in
      if (t < 6.2 + r) return { pose: 'crouch' }; // set back on the water
      if (t < 8.6 + r) return { pose: 'stand' };
      if (t < 9.6 + r) return { pose: 'nod' };
      return null;
    },
    draw: (o, e) => {
      const t = e.t;
      const r = bottleRead();
      const wl = lane(e);
      const bob = Math.floor(t * 1.4) & 1;
      if (t < 3.2) {
        // drifting in from upstream
        const bx = t < 0 ? 30 : Math.round(30 - Math.min(t, 3) * 5);
        afloat(o, BOTTLE_FLOAT, bx, wl + bob, t, true, 2);
      } else if (t < 3.8) {
        // lifted out, dripping
        const k = smooth(3.2, 3.8, t);
        const x = Math.round(15 - 5 * k);
        const y = Math.round(wl + (3 - wl) * k);
        o.blit(BOTTLE_UP, x, y, WATER_PAL, false, FRONT, false);
        o.px(x + 1, y - 2, RIPPLE);
      } else if (t < 4.6 || (t >= 4.6 + r && t < 5.4 + r)) {
        // held at the chest; the cork out while the scroll is
        o.blit(t < 4.2 || t >= 5.1 + r ? BOTTLE_UP : BOTTLE_OPEN, 10, 3, WATER_PAL, false, FRONT, false);
      } else if (t < 4.6 + r) {
        // reading the scroll; the bottle stood on the path beside him
        o.rect(8, 6, 2, 3, P.w, FRONT, false);
        o.px(8, 8, P.r, FRONT, false);
        o.blit(BOTTLE_OPEN, 12, 0, WATER_PAL, false, 0, true);
      } else if (t < 6.2 + r) {
        // set back on the water
        const k = smooth(5.4 + r, 6.1 + r, t);
        const x = Math.round(10 + 4 * k);
        const y = Math.round(3 + (wl - 3) * k);
        if (k < 0.9) o.blit(BOTTLE_UP, x, y, WATER_PAL, false, FRONT, false);
        else afloat(o, BOTTLE_FLOAT, x, wl, t, true, 0);
      } else {
        // and on down the brook it goes
        const bx = Math.round(14 - (t - 6.2 - r) * 4.5);
        afloat(o, BOTTLE_FLOAT, bx, wl + bob, t, true, 2);
      }
    },
  },
};

const ALL: EncKind[] = ['border', 'inn', 'relay', 'ferry', 'toll', 'shelter', 'sheep', 'bird', 'crossroads', 'teaCart', 'fallenLog', 'sealRepress', 'carriage', 'delivery',
  'pouchOverboard', 'mailBoat', 'duckConvoy', 'heron', 'paperLanterns', 'steppingStones'];
const BRAKE_PX = 0.35; // forestX units, as the waystone brake
const BIRD_FLY = 5; // seconds of the messenger bird's flight in
const TABLEAU_FADE = 3;

export interface EncControl {
  pace: number;
  pose: Pose; // null: walking frames (or stand when stopped)
}

/**
 * The encounter scheduler and player. `update` runs every frame on 8-Bit Woods; it returns
 * control of the courier while an encounter holds them, or null for the ordinary walk.
 */
export class PfEncounters {
  /** A quiet ticker line, once per encounter. */
  onLine: ((line: string) => void) | null = null;
  /** An encounter has been seen (once per encounter, at the moment of its line). */
  onSeen: ((kind: EncKind) => void) | null = null;
  /** A message for the 8-Bit Quest box (pfNote.ts); null takes it down. still: shown whole (reduced motion). */
  onNote: ((text: string | null, still: boolean) => void) | null = null;
  /** A very rare encounter armed for this visit: it is the next one to play. */
  private rare: EncKind | null = null;

  armRare(kind: EncKind): void {
    this.rare = kind;
  }
  /** The upload uniform (x, y: screen column/row of overlay texel 0,0; w: opacity). */
  readonly uni = new Float32Array(4);

  private walkSec = 0;
  private nextAt = 180 + Math.random() * 120;
  private bag: EncKind[] = [];
  private last: EncKind | null = null;

  private cur: (Enc & { def: KindDef; anchor: number; phase: 'approach' | 'act' | 'leave' | 'tableau' | 'done'; pace: number; ramp: number; brisk: number; tableau: number; lineSent: boolean; remStart: number }) | null = null;

  private ov = new Overlay();
  private dirty = true;
  private key = '';
  private tex: WebGLTexture | null = null;

  /** True while an encounter holds the courier (no rests start until it lets go). */
  get busy(): boolean { return !!this.cur && this.cur.phase !== 'done'; }

  /**
   * A fresh visit to the woods (the listener came here from another world): the first encounter comes
   * 3-5 minutes in. Time with the tab in the background is not a fresh visit: nothing is drawn then,
   * so the walk simply pauses and the minutes walked add up across short looks at the page.
   */
  freshVisit(): void {
    if (this.cur?.v.noted) this.onNote?.(null, false);
    this.cur = null;
    this.walkSec = 0;
    this.nextAt = 180 + Math.random() * 120;
    this.uni[3] = 0; // nothing of an abandoned encounter is drawn on the first frame back
  }

  /**
   * fx: forestX; P5: path-layer pixels per cell; cx0: courier's left column on screen;
   * walking: the courier is walking freely (not resting, braking or rising) with no break on.
   */
  update(dt: number, fx: number, P5: number, cx0: number, foot: number, walking: boolean, still: boolean, env: Env): EncControl | null {
    const k5 = 5 * P5; // path-layer pixels per forestX unit

    // ---- Schedule ----
    if (!this.cur) {
      if (walking) this.walkSec += dt;
      if (walking && this.walkSec >= this.nextAt) {
        const kind = this.rare && KINDS[this.rare].ok(env) ? this.rare : this.pick(env);
        if (kind === this.rare) this.rare = null;
        if (kind) this.start(kind, fx, k5, still, env);
      }
      this.uni[3] = 0;
      return null;
    }

    const e = this.cur;
    e.env = env;
    const def = e.def;
    const A = Math.floor(e.anchor * k5);
    e.cl = Math.floor(fx * k5) - A;

    // reduced motion switched on mid-scene: fade the scene out where it stands
    if (still && e.phase !== 'tableau') { e.phase = 'tableau'; e.v.abort = 1; }

    let ctl: EncControl | null = null;
    if (e.phase === 'act' || e.phase === 'leave' || e.phase === 'done') e.t += dt;
    this.uni[3] = 1;
    if (e.phase === 'tableau') {
      e.tableau += dt;
      const hold = e.kind === 'inn' ? 40 : 25;
      let a: number;
      let over: boolean;
      if (e.v.abort) {
        // fading out an interrupted scene where it stands
        e.v.fadeOut = (e.v.fadeOut ?? 1) - dt / TABLEAU_FADE;
        a = Math.max(0, e.v.fadeOut);
        over = a <= 0;
      } else {
        a = smooth(0, TABLEAU_FADE, e.tableau) * smooth(hold + 2 * TABLEAU_FADE, hold + TABLEAU_FADE, e.tableau);
        over = e.tableau >= hold + 2 * TABLEAU_FADE;
      }
      if (over) { this.finish(); return null; }
      this.uni[3] = a;
      let pose: Pose = 'stand';
      if (!e.v.abort) {
        e.t = def.stillT;
        const act = def.act(e);
        // the courier takes up the scene's pose once it has mostly faded in, and drops it as it fades
        if (act && a > 0.5 && act.pose && act.pose !== 'none') pose = act.pose;
      }
      ctl = { pace: 0, pose };
    } else if (e.phase === 'approach') {
      const remPx = A - fx * k5;
      e.prog = clamp01(1 - remPx / Math.max(1, e.remStart));
      if (def.sky) {
        // the bird flies in over a few seconds and lands while the courier walks; then they slow to a stop
        e.v.fly = (e.v.fly ?? 0) + dt;
        e.prog = clamp01(e.v.fly / BIRD_FLY);
        if (!e.v.landed && e.v.fly >= BIRD_FLY) {
          e.v.landed = 1;
          e.anchor = fx + BRAKE_PX * 0.8;
        }
      }
      let pace = 1;
      const rem = remPx / k5;
      if (rem < BRAKE_PX) pace = Math.max(0.035, Math.sqrt(smooth(0, 1, rem / BRAKE_PX)));
      ctl = { pace, pose: null };
      if (e.cl >= 0) { e.phase = 'act'; e.t = 0; e.pace = 0; ctl = { pace: 0, pose: 'stand' }; }
    } else if (e.phase === 'act') {
      const act = def.act(e);
      if (act) {
        let target = 0;
        if (act.to !== undefined && e.cl < act.to) {
          const remPx = A + act.to - fx * k5;
          target = Math.min(act.max ?? 1, Math.max(0.035, Math.sqrt(smooth(0, 1, remPx / 14))));
        }
        // ease up to a walk; stop exactly at the mark
        e.pace = target > e.pace ? e.pace + (target - e.pace) * Math.min(1, dt / 0.7) : target;
        ctl = { pace: e.pace, pose: act.pose === null && e.pace <= 0.02 ? 'stand' : act.pose };
      } else {
        e.phase = 'leave';
        e.ramp = 0;
      }
    }
    if (e.phase === 'leave') {
      // walking on, easing up to pace as after a rest (briskly for a while after an urgent cable)
      e.ramp = Math.min(1, e.ramp + dt / 3);
      let pace = smooth(0, 1, e.ramp);
      if (e.ramp >= 1) {
        if (def.brisk) {
          e.brisk += dt;
          pace = 1 + 0.35 * smooth(0, 1.5, e.brisk) * smooth(9, 6, e.brisk);
          if (e.brisk > 9) e.phase = 'done';
        } else e.phase = 'done';
      }
      ctl = e.phase === 'done' ? null : { pace, pose: e.ramp < 0.05 ? 'stand' : null };
    }
    if (e.phase === 'done') {
      // the scenery scrolls away to the left, then the overlay switches off
      if (def.sky ? e.v.gone : e.cl - cx0 > def.maxX + 2) { this.finish(); return null; }
    }

    // ---- A message in the 8-Bit Quest box, once ----
    if (def.note && !e.v.noted && !e.v.abort && (e.phase === 'tableau' ? e.tableau > TABLEAU_FADE : e.phase === 'act' && e.t >= def.note.at)) {
      e.v.noted = 1;
      this.onNote?.(def.note.text, e.phase === 'tableau');
    }

    // ---- The ticker line, once ----
    if (!e.lineSent && (e.phase === 'tableau' ? e.tableau > TABLEAU_FADE && !e.v.abort : e.t >= def.lineT)) {
      e.lineSent = true;
      if (def.line) this.onLine?.(def.line);
      this.onSeen?.(e.kind);
    }

    // ---- Overlay frame ----
    const fpsCap = env.low ? Math.min(def.fps, 10) : def.fps;
    const nightQ = Math.round(env.night * 24);
    const key = `${e.kind}|${Math.floor((e.t < 0 ? e.prog * 40 : e.t) * fpsCap)}|${nightQ}|${env.rain}|${e.kind === 'ferry' ? e.cl : 0}|${e.v.ph ?? ''}|${e.v.wake ?? ''}|${Math.round(env.rows)}|${env.right}`;
    if (key !== this.key) {
      this.key = key;
      this.ov.night = env.night;
      this.ov.rain = env.rain ? 1 : 0;
      this.ov.clear();
      this.ov.ox = def.ox ?? (def.sky ? OX_SKY : OX);
      def.draw(this.ov, e);
      this.dirty = true;
    }
    this.uni[0] = def.sky ? cx0 - (def.ox ?? OX_SKY) : cx0 - e.cl - OX;
    this.uni[1] = foot - OY;
    return ctl;
  }

  /** Upload (when changed) and bind the overlay; the shader skips it entirely when w is 0. */
  upload(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation | null>): void {
    if (!u.u_pfEnc) return;
    gl.uniform4fv(u.u_pfEnc, this.uni);
    if (this.uni[3] <= 0) return;
    gl.activeTexture(gl.TEXTURE3);
    if (!this.tex || !gl.isTexture(this.tex)) {
      this.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, OW, OH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.ov.y0 = 0; // a new texture: everything goes up once
      this.ov.y1 = OH;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.dirty = true;
    } else gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (this.dirty) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      // dirty rows only: a sprite change touches a band, not the whole 320 x 96 overlay
      const { y0, y1 } = this.ov;
      if (y1 > y0) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y0, OW, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, this.ov.buf.subarray(y0 * OW * 4, y1 * OW * 4));
      this.ov.uploaded();
      this.dirty = false;
    }
    gl.uniform1i(u.u_pfEncTex, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  private start(kind: EncKind, fx: number, k5: number, still: boolean, env: Env): void {
    const def = KINDS[kind];
    // far enough ahead that all of the scenery starts beyond the right edge
    const distPx = still ? 0 : def.sky ? 1e4 : Math.max(1, env.right) - def.minX + 6;
    const anchor = fx + distPx / k5;
    this.cur = {
      kind, def, anchor, t: still ? def.stillT : -1, cl: -distPx, prog: 0, env, v: {},
      phase: still ? 'tableau' : 'approach', pace: 0, ramp: 0, brisk: 0, tableau: 0, lineSent: false, remStart: distPx,
    };
    this.key = '';
    this.last = kind;
  }

  private finish(): void {
    this.cur = null;
    this.walkSec = 0;
    this.nextAt = 600 + Math.random() * 300;
    this.uni[3] = 0;
  }

  /** Next kind from a shuffled bag: every kind before any repeats, never the same twice running. */
  private pick(env: Env): EncKind | null {
    for (let pass = 0; pass < 2; pass++) {
      const i = this.bag.findIndex((k) => KINDS[k].ok(env) && k !== this.last);
      if (i >= 0) return this.bag.splice(i, 1)[0];
      // nothing left that fits: refill (kinds that never fit stay out of the way)
      this.bag = ALL.slice();
      for (let j = this.bag.length - 1; j > 0; j--) {
        const r = Math.floor(Math.random() * (j + 1));
        [this.bag[j], this.bag[r]] = [this.bag[r], this.bag[j]];
      }
    }
    return null;
  }
}
