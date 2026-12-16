/**
 * Packout Day (world 14): a half-packed living room on moving day.
 *
 * Flat, layered 2D shapes only (no raymarching, no texture loops). Every prop
 * is bounding-box gated so a pixel only pays for what is under it.
 *
 * Time of day arrives as four eased weights (u_poT): dawn has coffee on a box
 * before the movers come, golden hour is mid-packout, twilight is nearly empty
 * with a sleeping bag on the floor, and midnight is the bare room with one lamp
 * and the hand-carry suitcase by the door.
 *
 * Marker labels are drawn with a small sixteen-segment hand: each glyph is a
 * bitmask of strokes, built below from readable tables so the shader holds no
 * magic numbers.
 */
import { markMask, MARKER_GLSL } from './sharedMarks';

const CODES = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ ';

const mask = markMask;

/** Every line of marker text in the room (ids used in the shader below). */
const TEXTS = [
  'KITCHEN', // 0
  'FRAGILE', // 1
  'UAB', // 2
  'HHE', // 3
  'STORAGE', // 4
  'DO NOT', // 5
  'PACK', // 6
  'KIDS', // 7
  'ROOM', // 8
  'THIS SIDE', // 9
  'UP', // 10
  'HAND CARRY', // 11
  'MISC', // 12
  'BOX LIST', // 13
  'SEND THIS TO', // 14
  'THE OPPOSITE', // 15
  'SIDE OF THE', // 16
  'WORLD', // 17
  'MOLD', // 18
  'GOES HERE', // 19
  'BOOKS', // 20
  'OFFICE', // 21
  'WINTER', // 22
  'CLOTHES', // 23
  'BATHROOM', // 24
  'TOYS', // 25
  'LINENS', // 26
  'GARAGE', // 27
];
const starts: number[] = [];
const codes: number[] = [];
for (const s of TEXTS) {
  starts.push(codes.length);
  for (const ch of s) codes.push(CODES.indexOf(ch));
}
const glslInts = (name: string, xs: number[]) => `const int ${name}[${xs.length}] = int[${xs.length}](${xs.join(', ')});`;

/** Box labels: up to four lines (-1 none), ink (0 black, 1 red, 2 blue), big letters. 0-7 are dealt at random;
 * 8 and 9 go on every tenth box (stickers 2, 12, 22… and 3, 13, 23…), so one of each is always in the stacks. */
const LABELS = [
  [0, -1, -1, -1, 0, 0],
  [1, -1, -1, -1, 1, 0],
  [2, -1, -1, -1, 0, 1],
  [3, -1, -1, -1, 0, 1],
  [4, -1, -1, -1, 0, 0],
  [5, 6, -1, -1, 1, 0],
  [7, 8, -1, -1, 2, 0],
  [9, 10, -1, -1, 0, 0],
  [14, 15, 16, 17, 0, 0], // 8: SEND THIS TO / THE OPPOSITE / SIDE OF THE / WORLD
  [18, 19, -1, -1, 1, 0], // 9: MOLD / GOES HERE
  [20, -1, -1, -1, 2, 1], // 10: BOOKS
  [21, -1, -1, -1, 0, 0], // 11: OFFICE
  [22, 23, -1, -1, 2, 0], // 12: WINTER / CLOTHES
  [24, -1, -1, -1, 0, 0], // 13: BATHROOM
  [25, -1, -1, -1, 1, 1], // 14: TOYS
  [26, -1, -1, -1, 2, 0], // 15: LINENS
  [27, -1, -1, -1, 0, 1], // 16: GARAGE
];

const TABLES = [
  glslInts('PO_GLYPH', [...CODES].map(mask)),
  glslInts('PO_TXT', codes),
  glslInts('PO_TS', starts),
  glslInts('PO_TL', TEXTS.map((s) => s.length)),
  glslInts('PO_L1', LABELS.map((l) => l[0])),
  glslInts('PO_L2', LABELS.map((l) => l[1])),
  glslInts('PO_L3', LABELS.map((l) => l[2])),
  glslInts('PO_L4', LABELS.map((l) => l[3])),
  glslInts('PO_INK', LABELS.map((l) => l[4])),
  glslInts('PO_BIG', LABELS.map((l) => l[5])),
].join('\n');

export const PACKOUT = `
uniform vec4 u_poA; // x: flags (1 Low Power, 2 reduced motion), y: box clock (boxes since start), z: sprint progress (-1 none), w: minutes on the scene
uniform vec4 u_poB; // x: sprint box closed 0..1, y: its number, z: sprints ticked off, w: seconds since the last tick
uniform vec4 u_poT; // time-of-day weights: dawn, golden, twilight, midnight
uniform vec4 u_poS; // x: tan(sun elevation), y: tan(sun azimuth), z: floor lamp 0..1, w: rain outside 0..1
uniform vec4 u_poC; // rgb: sunbeam colour x strength, a: light shaft strength
uniform vec4 u_poD; // light shaft: xy 1 / (floor patch centre - glass centre), computed on the CPU (packoutState.ts); z: mist outside 0..1

${TABLES}

${MARKER_GLSL}

const float PO_EY = 0.62;  // eye height on screen: the floor's vanishing line
const float PO_FY = 0.30;  // where the back wall meets the floor
const float PO_VX = 0.03;  // vanishing point x
const vec4 PO_GL = vec4(-0.108, 0.482, 0.158, 0.868); // window glass x0 y0 x1 y1
const vec2 PO_MUL = vec2(0.025, 0.675);                // mullion cross

vec3 poInkCol(int k) { return k == 1 ? vec3(0.6, 0.1, 0.08) : k == 2 ? vec3(0.1, 0.19, 0.48) : vec3(0.07, 0.07, 0.08); }

#define poRect(p, c, hs) sdBox2((p) - (c), hs)
#define poFill aaFill
#define poSeg sdSeg2
float poEdge(vec2 p, vec2 a, vec2 b) {
  vec2 e = b - a;
  return (e.x * (p.y - a.y) - e.y * (p.x - a.x)) / max(length(e), 1e-5);
}
// Signed distance-ish to a convex quad (negative inside), either winding.
float poQuad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) {
  float s = sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) + 1e-9);
  return -min(min(s * poEdge(p, a, b), s * poEdge(p, b, c)), min(s * poEdge(p, c, d), s * poEdge(p, d, a)));
}

// --------------------------------------------------------------------------
// Marker lettering
// --------------------------------------------------------------------------
#define poGlyph mkGlyph

// Glyph cell under p for a centred line of len characters of cap height h.
// Returns local glyph coords (x 0..1, y 0..2) and the character index (-1: outside).
vec3 poCell(vec2 p, int len, float h, float seed) {
  float u = h * 0.5;
  float W = 1.6 * float(len) - 0.6;
  vec2 g = p / u + vec2(W * 0.5, 1.0);
  if (g.y < -0.45 || g.y > 2.45 || g.x < -0.35 || g.x > W + 0.35) return vec3(0.0, 0.0, -1.0);
  float fc = clamp(floor((g.x + 0.3) / 1.6), 0.0, float(len - 1));
  vec2 lp = vec2(g.x - fc * 1.6, g.y);
  float r = hash11(fc * 7.31 + seed);
  float r2 = hash11(fc * 3.17 + seed * 1.7 + 5.0);
  lp.x -= lp.y * 0.05;
  lp -= (vec2(r, r2) - 0.5) * vec2(0.1, 0.16);
  lp.y *= 1.0 + (r - 0.5) * 0.12;
  return vec3(lp, fc);
}

// Text is written in two steps so the glyph strokes are evaluated in one place only (one copy in the
// compiled shader, once per pixel): a prop finds the glyph cell under the pixel (a "cell": glyph-local
// x y, which character, ink sharpness), and the topmost cell still uncovered is inked at the end
// (poInkPending). poPaint covers whatever is pending underneath, as paint would. The character is an
// index into PO_TXT, or -1 - glyph code for a digit; -1e3 for none. The tables are read in one place
// only, too (each dynamically indexed table read costs compile time wherever it is inlined).
const vec4 PO_NONE = vec4(0.0, 0.0, -1e3, 1.0);
vec4 gTxt = PO_NONE; // pending glyph cell
vec3 gInk = vec3(0.0); // its ink colour
float gAmt = 0.0;      // and how much of it is still visible

vec4 poTextCell(vec2 p, int id, float h, float seed, float px) {
  vec3 c = poCell(p, PO_TL[id], h, seed);
  if (c.z < 0.0) return PO_NONE;
  return vec4(c.xy, float(PO_TS[id]) + c.z, h * 0.5 / px);
}

vec4 poNumberCell(vec2 p, int n, float h, float seed, float px) {
  int len = n >= 100 ? 3 : n >= 10 ? 2 : 1;
  vec3 c = poCell(p, len, h, seed);
  if (c.z < 0.0) return PO_NONE;
  int ci = int(c.z);
  int div = ci == len - 1 ? 1 : ci == len - 2 ? 10 : 100;
  return vec4(c.xy, -1.0 - float((n / div) % 10), h * 0.5 / px);
}

// A box label of one to four lines, fitted to width wMax. p is measured from the face's bottom centre;
// one or two lines sit centred 0.034 up, longer labels fill the face below the inventory sticker (height hMax).
vec4 poLabelCell(vec2 p, int id, float wMax, float hMax, float seed, float px) {
  int a = PO_L1[id], b = PO_L2[id], c = PO_L3[id], d = PO_L4[id];
  int nl = b < 0 ? 1 : c < 0 ? 2 : d < 0 ? 3 : 4;
  int len = PO_TL[a];
  if (b >= 0) len = max(len, PO_TL[b]);
  if (c >= 0) len = max(len, PO_TL[c]);
  if (d >= 0) len = max(len, PO_TL[d]);
  float h = min(PO_BIG[id] == 1 ? 0.032 : 0.019, wMax / (0.8 * float(len)));
  float pitch = h * 1.44;
  float cy = 0.034;
  if (nl > 2) {
    h = min(wMax * 1.12 / (0.8 * float(len)), hMax / (float(nl - 1) * 1.22 + 1.0)); // a long label uses the whole face
    pitch = h * 1.22;
    cy = 0.006 + (float(nl - 1) * pitch + h) * 0.5;
  }
  p.y -= cy;
  // one line per pixel
  int i = clamp(int(floor((float(nl - 1) * 0.5 * pitch - p.y) / pitch + 0.5)), 0, nl - 1);
  int t = i == 0 ? a : i == 1 ? b : i == 2 ? c : d;
  return poTextCell(p - vec2(0.0, (float(nl - 1) * 0.5 - float(i)) * pitch), t, h, seed + 3.0 * float(i), px);
}

void poWrite(vec4 cell, vec3 ink, float amt) {
  if (cell.z > -100.0 && amt > 0.0) { gTxt = cell; gInk = ink; gAmt = amt; }
}

void poPaint(inout vec3 alb, vec3 c, float m) {
  alb = mix(alb, c, m);
  gAmt *= 1.0 - m;
}

vec3 poInkPending(vec3 alb) {
  if (gTxt.z < -100.0 || gAmt <= 0.0) return alb;
  int ref = int(floor(gTxt.z + 0.5));
  float d = poGlyph(gTxt.xy, PO_GLYPH[ref >= 0 ? PO_TXT[ref] : -1 - ref]);
  return mix(alb, gInk, clamp((0.17 - d) * gTxt.w + 0.5, 0.0, 1.0) * gAmt);
}

// --------------------------------------------------------------------------
// Cardboard
// --------------------------------------------------------------------------
vec3 poCard(float v) { return vec3(0.6, 0.44, 0.27) * (0.9 + 0.2 * v) + vec3(0.02, 0.0, -0.02) * v; }

// Front face of a closed box: lp from its bottom-left corner, size sz.
vec3 poBoxFace(vec2 lp, vec2 sz, int n, int num, int label, float px, float low, out vec4 cell, out vec3 ink, out float amt) {
  float v = hash11(float(n) * 1.37 + 0.4);
  vec3 c = poCard(v) * (0.9 + 0.1 * smoothstep(0.0, sz.y, lp.y));
  // corrugation catching the light, very faint
  if (low < 0.5) c *= 0.985 + 0.015 * sin(lp.x * 900.0 + v * 9.0);
  // H-taped top seam running down the face
  float tape = poFill(abs(lp.x - sz.x * 0.5) - 0.0075, px) * step(sz.y - 0.024, lp.y);
  c = mix(c, vec3(0.8, 0.67, 0.46) * (0.95 + 0.1 * smoothstep(-0.007, 0.007, lp.x - sz.x * 0.5)), tape * 0.85);
  // numbered inventory sticker
  vec2 sc = vec2(0.031, sz.y - 0.02);
  float st = poFill(poRect(lp, sc, vec2(0.023, 0.012)), px);
  cell = PO_NONE; ink = vec3(0.08); amt = 0.0;
  if (st > 0.0) {
    c = mix(c, vec3(0.93, 0.92, 0.87), st);
    cell = poNumberCell(lp - sc, num, 0.015, float(n), px);
    amt = st;
  }
  // marker label
  vec4 lc = poLabelCell(lp - vec2(sz.x * 0.5, 0.0), label, sz.x * 0.84, sz.y - 0.037, float(n) * 2.3, px);
  if (lc.z > -100.0) { cell = lc; ink = poInkCol(PO_INK[label]); amt = 0.92; }
  // edges
  float e = min(min(lp.x, sz.x - lp.x), min(lp.y, sz.y - lp.y));
  c *= 0.72 + 0.28 * smoothstep(0.0, 0.004, e);
  return c;
}

// --------------------------------------------------------------------------
// The view: an invented hillside city
// --------------------------------------------------------------------------
vec3 poCity(vec2 cv, float low) {
  // cv: 0..1 across the glass
  float night = u_sky.x;
  vec3 col = mix(u_horizon, u_skyMid, smoothstep(0.25, 0.7, cv.y));
  col = mix(col, u_skyTop, smoothstep(0.6, 1.0, cv.y));
  // sun or moon
  float sx = 0.18 * u_poT.x + 0.8 * u_poT.y + 0.5 * u_poT.z + 0.7 * u_poT.w;
  vec2 sp = vec2(sx, 0.3 + u_sky.y * 1.0);
  float sd = length((cv - sp) * vec2(0.69, 1.0));
  col += u_sunCol * (exp(-sd * 7.0) * 0.45 + smoothstep(0.05, 0.04, sd) * 0.8);
  if (night > 0.3 && low < 0.5) col += vec3(0.9) * starCell(cv * vec2(0.69, 1.0), 26.0, u_resolution.y * 0.25 / 26.0, 3.0) * (night - 0.3);
  // far hills with a scatter of houses
  float hill = 0.4 + 0.05 * sin(cv.x * 5.0 + 1.3) + 0.025 * sin(cv.x * 13.0 + 0.4);
  if (cv.y < hill) {
    vec3 hc = mix(u_horizon, u_skyMid, 0.35) * 0.62;
    vec2 g = vec2(cv.x * 46.0, cv.y * 70.0);
    float hh = hash21(floor(g));
    vec2 f = fract(g);
    if (hh > 0.62 && f.x > 0.25 && f.x < 0.75 && f.y > 0.3) hc = mix(hc, vec3(0.86, 0.72, 0.6) * (0.7 + 0.3 * (1.0 - night)), 0.16 * (1.0 - night));
    if (hh > 0.8 && f.x > 0.35 && f.x < 0.65 && f.y > 0.4 && f.y < 0.7) hc += vec3(1.0, 0.78, 0.45) * night * 0.7;
    col = mix(col, hc, smoothstep(hill, hill - 0.006, cv.y));
  }
  // near rooftops: terracotta, flat roofs, a water tower and a slim bell tower
  float bx = cv.x * 9.0;
  float id = floor(bx);
  float fx = fract(bx);
  float r = hash11(id * 3.7 + 1.0);
  float top = 0.17 + r * 0.14;
  float pitch = step(0.45, r) * max(0.0, 0.5 - abs(fx - 0.5)) * 0.09;
  if (cv.x > 0.62 && cv.x < 0.66) top = max(top, 0.52 + step(abs(cv.x - 0.64), 0.006) * 0.04);
  float tower = 0.0;
  vec2 wt = vec2(0.22, 0.38);
  tower = max(poFill(poRect(cv, wt, vec2(0.035, 0.025)), 0.004), poFill(poRect(vec2(abs(cv.x - wt.x) - 0.022, cv.y), vec2(0.0, 0.3), vec2(0.003, 0.06)), 0.004));
  if (cv.y < top + pitch || tower > 0.0) {
    vec3 roof = mix(vec3(0.52, 0.27, 0.18), vec3(0.4, 0.38, 0.36), step(r, 0.45));
    vec3 wall = mix(vec3(0.82, 0.74, 0.62), vec3(0.7, 0.66, 0.6), hash11(id + 9.0));
    vec3 b = cv.y > top - 0.012 ? roof : wall;
    b *= mix(vec3(1.0), u_sunCol, 0.35) * (0.5 + 0.25 * (1.0 - night)) * (1.0 - night * 0.62) + mix(u_horizon, u_skyMid, 0.5) * 0.12;
    if (low < 0.5) {
      vec2 wg = vec2(fx * 4.0, cv.y * 30.0);
      float wh = hash21(floor(wg) + id * 13.0);
      vec2 wf = fract(wg);
      if (cv.y < top - 0.03 && wf.x > 0.3 && wf.x < 0.7 && wf.y > 0.3 && wf.y < 0.75) b = mix(b * 0.7, vec3(1.0, 0.8, 0.5), step(0.6, wh) * night * 0.85);
    }
    col = mix(col, tower > 0.0 && cv.y >= top + pitch ? vec3(0.35, 0.33, 0.34) * (1.0 - night * 0.75) : b, max(tower, smoothstep(top + pitch, top + pitch - 0.006, cv.y)));
  }
  return col;
}

// Weather through the glass. cv: 0..1 across the glass; gw: glass width in screen units; t: frozen under reduced motion.
vec3 poWeather(vec3 view, vec2 cv, float px, float gw, float t, float low) {
  float wet = u_poS.w, haze = u_poD.z;
  float night = u_sky.x;
  float lum = dot(view, vec3(0.3, 0.55, 0.15));
  // overcast: a flat grey sky, the far hills fading into it
  vec3 grey = mix(vec3(0.55, 0.58, 0.62), vec3(0.08, 0.09, 0.11), night) * (0.75 + 0.25 * smoothstep(0.2, 0.9, cv.y));
  view = mix(view, mix(vec3(lum), grey, 0.55), wet * 0.6);
  view = mix(view, mix(vec3(0.78, 0.78, 0.76), vec3(0.16, 0.17, 0.19), night), haze * (0.35 + 0.35 * smoothstep(0.15, 0.6, cv.y)));
  if (wet < 0.01) return view;
  vec2 g = cv * vec2(1.0, gw / 0.386); // square units across the glass (it is 0.266 wide, 0.386 tall)
  float ppx = px / gw; // one pixel in glass units
  vec3 streakCol = mix(vec3(0.8, 0.82, 0.86), vec3(0.45, 0.5, 0.6), night);
  // falling rain beyond the glass: thin slanted streaks in two depths
  float rain = 0.0;
  for (int l = 0; l < 2; l++) {
    if (low > 0.5 && l == 1) break;
    float fl = float(l);
    float n = 34.0 + fl * 22.0;
    vec2 r = vec2(g.x + g.y * 0.08, g.y) * n;
    float col = floor(r.x);
    float h = hash11(col * 1.7 + fl * 31.0);
    float y = fract(r.y * 0.12 + t * (1.1 + h * 0.6 - fl * 0.3) + h * 7.0);
    float len = 0.3 + 0.2 * h;
    float seg = smoothstep(0.0, 0.05, y) * smoothstep(len, len - 0.1, y) * step(y, len);
    float wid = max(0.06, ppx * n * 0.7);
    rain += seg * smoothstep(wid, 0.0, abs(fract(r.x) - 0.5)) * (0.55 - fl * 0.2) * step(0.35, h);
  }
  view = mix(view, streakCol, clamp(rain, 0.0, 1.0) * wet * 0.55);
  if (low > 0.5) return view;
  // beads on the pane, a few sliding down slowly
  vec2 bg = g * 30.0;
  vec2 bc = floor(bg);
  float bh = hash21(bc);
  vec2 bf = fract(bg) - 0.5 - (vec2(hash21(bc + 7.0), hash21(bc + 3.0)) - 0.5) * 0.5;
  float rr = 0.12 + 0.12 * hash21(bc + 1.0);
  float d = length(bf);
  float bead = smoothstep(rr, rr - 0.06, d) * step(0.55, bh);
  vec3 refr = mix(view, view * 1.25 + 0.04, 0.6); // a bead lenses the brighter sky above it
  view = mix(view, refr, bead * 0.7 * wet);
  view += vec3(0.25) * smoothstep(rr * 0.5, 0.0, length(bf - vec2(-0.05, 0.06))) * bead * wet * (1.0 - night * 0.6);
  // slow rivulets: a few wavering trails with a drop at the head
  float rv = g.x * 9.0;
  float ri = floor(rv);
  float rh = hash11(ri * 5.3 + 2.0);
  if (rh > 0.6) {
    float head = 1.2 - fract(t * (0.025 + rh * 0.02) + rh * 3.0) * 1.6;
    float xc = 0.5 + 0.18 * sin(g.y * 14.0 + rh * 20.0) + 0.08 * sin(g.y * 31.0 + rh * 5.0);
    float dx = abs(fract(rv) - xc);
    float w2 = max(0.03, ppx * 9.0 * 1.4);
    float trail = smoothstep(w2, 0.0, dx) * step(head, g.y) * smoothstep(head + 0.5, head, g.y);
    float hd = length(vec2((fract(rv) - xc) / 9.0, g.y - head) * vec2(1.0, 1.3));
    float drop = smoothstep(0.012, 0.007, hd);
    view = mix(view, view * 1.2 + 0.05, (trail * 0.45 + drop * 0.8) * wet);
  }
  return view;
}

// Window light reaching floor point q (screen coords treated as on the floor).
float poBeam(vec2 q, float px) {
  float Z = 1.0 / max(PO_EY - q.y, 0.05);
  float Zw = 1.0 / (PO_EY - PO_FY);
  float dz = Zw - Z;
  if (dz <= 0.0) return 0.0;
  float X = (q.x - PO_VX) * Z;
  vec2 wq = vec2(PO_VX + (X - dz * u_poS.y) / Zw, PO_FY + dz * u_poS.x / Zw);
  float soft = 0.003 + dz * 0.006;
  vec2 gc = (PO_GL.xy + PO_GL.zw) * 0.5, gh = (PO_GL.zw - PO_GL.xy) * 0.5;
  float m = smoothstep(soft, -soft, poRect(wq, gc, gh));
  m *= smoothstep(0.004, 0.004 + soft, abs(wq.x - PO_MUL.x)) * smoothstep(0.004, 0.004 + soft, abs(wq.y - PO_MUL.y));
  return m;
}

// Light shaft from the glass toward its patch on the floor: thickness of the swept window along the ray.
float poShaft(vec2 p) {
  vec2 sx = vec2(p.x - PO_GL.z, p.x - PO_GL.x) * u_poD.x;
  if (sx.x > sx.y) sx = sx.yx;
  vec2 sy = vec2(p.y - PO_GL.w, p.y - PO_GL.y) * u_poD.y;
  if (sy.x > sy.y) sy = sy.yx;
  float lo = max(0.0, max(sx.x, sy.x));
  float hi = min(1.0, min(sx.y, sy.y));
  if (hi <= lo) return 0.0;
  return clamp((hi - lo) * 3.0, 0.0, 1.0) * smoothstep(0.0, 0.08, lo) * (1.0 - lo * 0.7);
}

// --------------------------------------------------------------------------
vec3 renderPackout(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  float zoom = asp < 1.0 ? pow(max(1.0, 0.9 / asp), 0.75) : 1.0;
  vec2 q = vec2((uv.x - 0.5) * asp, uv.y - 0.5) * zoom + vec2(0.0, 0.5);
  q += u_pointer * vec2(0.006, 0.004);
  float px = zoom / u_resolution.y;
  float low = mod(u_poA.x, 2.0);
  float still = step(2.0, u_poA.x);
  float wD = u_poT.x, wG = u_poT.y, wT = u_poT.z, wM = u_poT.w;
  float t = u_time;
  float mins = u_poA.w;

  vec3 alb;            // surface colour (lit by the room)
  vec3 emi = vec3(0.0); // light of its own (the view, the lamp shade)
  float onFloor = 0.0;

  // ---- room shell ----
  float side = max(abs(q.x) - 1.05, 0.0);
  float fy = PO_FY - side * 0.45;
  if (q.y >= fy) {
    alb = vec3(0.8, 0.76, 0.69);
    if (side > 0.0) alb *= 0.82;
    // skirting board
    float sk = step(q.y, fy + 0.024);
    alb = mix(alb, vec3(0.86, 0.85, 0.82), sk);
    alb *= 1.0 - 0.25 * poFill(abs(q.y - fy - 0.024) - 0.0012, px) - 0.3 * smoothstep(0.006, 0.0, q.y - fy);
    // cornice (seen on tall phone screens) and ceiling
    if (q.y > 1.07) alb = q.y > 1.1 ? vec3(0.74, 0.72, 0.68) : vec3(0.88, 0.86, 0.82);
    // paler rectangles where the pictures hung, each with its nail
    vec2 rc[3] = vec2[3](vec2(-0.49, 0.73), vec2(-0.26, 0.75), vec2(0.61, 0.62));
    vec2 rh[3] = vec2[3](vec2(0.09, 0.07), vec2(0.04, 0.05), vec2(0.09, 0.1));
    for (int i = 0; i < 3; i++) {
      if (q.y < 0.5) break;
      float d = poRect(q, rc[i], rh[i]);
      if (d < 0.01) {
        alb = mix(alb, alb * 1.09 + 0.02, poFill(d, px * 2.0));
        alb *= 1.0 - 0.5 * poFill(length(q - rc[i] - vec2(0.0, rh[i].y - 0.012)) - 0.0022, px);
      }
    }
    // dawn: one picture still on its nail
    if (wD > 0.01) {
      float d = poRect(q, rc[2], rh[2]);
      if (d < 0.004) {
        vec2 lp = (q - rc[2]) / rh[2];
        vec3 art = mix(vec3(0.85, 0.66, 0.45), vec3(0.33, 0.45, 0.52), smoothstep(-0.1, 0.25, lp.y + 0.15 * sin(lp.x * 3.0)));
        art = mix(art, vec3(0.3, 0.36, 0.3), smoothstep(-0.35, -0.4, lp.y - 0.1 * sin(lp.x * 5.0 + 1.0)));
        vec3 pic = poRect(q, rc[2], rh[2] - 0.012) < 0.0 ? art : vec3(0.9, 0.88, 0.84);
        pic = mix(pic, vec3(0.25, 0.18, 0.12), step(-0.005, d));
        alb = mix(alb, pic, poFill(d, px) * wD);
      }
    }
  } else {
    // floorboards in perspective
    float Z = 1.0 / max(PO_EY - q.y, 0.05);
    float X = (q.x - PO_VX) * Z;
    float bi = floor(X / 0.26);
    float bh = hash11(bi * 1.7 + 0.3);
    float zj = Z * 1.1 + bh * 3.0;
    float bj = floor(zj);
    float v = hash11(bi * 3.1 + bj * 7.7);
    alb = vec3(0.47, 0.32, 0.2) * (0.86 + 0.22 * v);
    if (low < 0.5) alb *= 0.95 + 0.05 * sin(X * 210.0 + sin(Z * 2.3 + v * 9.0) * 3.0 + v * 30.0); // wood grain along the board
    float seamX = abs(fract(X / 0.26 + 0.5) - 0.5) * 0.26 / Z;
    float seamZ = abs(fract(zj) - 0.5) * 2.0;
    alb *= 1.0 - 0.45 * poFill(seamX - 0.0006, px) - 0.35 * smoothstep(0.985, 1.0, seamZ);
    if (side > 0.0) alb *= 0.85;
    onFloor = 1.0;

    // dawn: the rug is still down
    if (wD > 0.01) {
      vec2 rw = vec2(X, Z);
      float d = poRect(rw, vec2(-0.2, 2.45), vec2(0.7, 0.36));
      if (d < 0.02) {
        vec2 rl = (rw - vec2(-0.2, 2.45)) / vec2(0.7, 0.36);
        float border = step(0.82, max(abs(rl.x), abs(rl.y)));
        float med = abs(fract(rl.x * 3.0 + rl.y * 2.0) - 0.5) + abs(fract(rl.x * 3.0 - rl.y * 2.0) - 0.5);
        vec3 rug = mix(vec3(0.5, 0.29, 0.22), vec3(0.3, 0.32, 0.4), smoothstep(0.5, 0.6, med));
        rug = mix(rug, vec3(0.7, 0.6, 0.46), smoothstep(0.08, 0.0, abs(med - 0.3)) * 0.5);
        rug = mix(rug, vec3(0.66, 0.55, 0.42), border * 0.8);
        alb = mix(alb, rug, poFill(d * (1.0 / Z), px) * wD);
      }
    }
    // contact shadows of whatever stands on the floor
    float sh = 0.0;
    if (q.y > 0.1) {
      float stackVis = wD + wG + wT * 0.4;
      if (q.x < -0.06) sh += stackVis * smoothstep(0.03, 0.0, poRect(q, vec2(-0.4, 0.292), vec2(0.29, 0.004)));
      else if (q.x < 0.12) sh += smoothstep(0.025, 0.0, poRect(q, vec2(-0.005, 0.155), vec2(0.088, 0.005)));
      else if (q.x < 0.27) sh += (1.0 - wM) * smoothstep(0.02, 0.0, poRect(q, vec2(0.18, 0.14), vec2(0.06, 0.004)));
      else if (q.x < 0.44) sh += (1.0 - wD) * smoothstep(0.025, 0.0, poRect(q, vec2(0.33, 0.205), vec2(0.065, 0.004)));
      else if (q.x < 0.66) sh += (1.0 - wM) * smoothstep(0.025, 0.0, poRect(q, vec2(0.55, 0.222), vec2(0.07, 0.004)));
      else sh += 0.8 * smoothstep(0.02, 0.0, poRect(q, vec2(0.772, 0.222), vec2(0.034, 0.003)));
      alb *= 1.0 - 0.45 * clamp(sh, 0.0, 1.0);
    }
  }

  // ---- window and its view ----
  if (q.x > PO_GL.x - 0.03 && q.x < PO_GL.z + 0.03 && q.y > PO_GL.y - 0.03 && q.y < PO_GL.w + 0.02) {
    vec2 gc = (PO_GL.xy + PO_GL.zw) * 0.5, gh = (PO_GL.zw - PO_GL.xy) * 0.5;
    float dg = poRect(q, gc, gh);
    float df = poRect(q, gc, gh + 0.014);
    float sill = poRect(q, vec2(gc.x, PO_GL.y - 0.016), vec2(gh.x + 0.026, 0.006));
    if (dg < 0.0) {
      vec3 view = poCity((q - PO_GL.xy) / (PO_GL.zw - PO_GL.xy), low);
      if (u_poS.w + u_poD.z > 0.01) view = poWeather(view, (q - PO_GL.xy) / (PO_GL.zw - PO_GL.xy), px, PO_GL.z - PO_GL.x, still > 0.5 ? 0.0 : t, low);
      view += vec3(0.05) * smoothstep(0.02, 0.0, abs(q.x - q.y * 0.4 - 0.06 + 0.2)); // faint glass sheen
      float mull = max(poFill(abs(q.x - PO_MUL.x) - 0.004, px), poFill(abs(q.y - PO_MUL.y) - 0.004, px));
      emi = view * (1.0 - mull);
      alb = mix(vec3(0.0), vec3(0.86, 0.85, 0.82), mull);
    } else if (df < 0.0) {
      alb = vec3(0.88, 0.87, 0.84) * (0.86 + 0.14 * smoothstep(0.0, 0.01, -df));
    }
    if (sill < 0.0) alb = vec3(0.9, 0.89, 0.86) * (0.85 + 0.15 * step(PO_GL.y - 0.013, q.y));
  }

  // ---- the door, with the hand-carry suitcase in front of it ----
  if (q.x > 0.235 && q.x < 0.435 && q.y > 0.29 && q.y < 0.8) {
    vec2 dc = vec2(0.335, 0.545);
    float dd = poRect(q, dc, vec2(0.085, 0.245));
    float casing = poRect(q, dc, vec2(0.097, 0.255));
    if (casing < 0.0) {
      vec3 door = vec3(0.7, 0.68, 0.63);
      if (dd > 0.0) door = vec3(0.86, 0.85, 0.82);
      else {
        float pa = poRect(q, dc + vec2(0.0, 0.11), vec2(0.06, 0.09));
        float pb = poRect(q, dc - vec2(0.0, 0.1), vec2(0.06, 0.1));
        door *= 1.0 - 0.12 * (poFill(abs(pa) - 0.0015, px) + poFill(abs(pb) - 0.0015, px));
        door *= 1.0 - 0.06 * step(min(pa, pb), 0.0);
        float knob = length(q - vec2(0.27, 0.52)) - 0.0065;
        door = mix(door, vec3(0.62, 0.5, 0.3), poFill(knob, px));
      }
      alb = mix(alb, door, poFill(casing, px));
    }
  }

  // Everything below stands on the floor or leans on the wall's lower part: the upper wall skips it.
  vec2 lampP = vec2(0.205, 0.418);
  float lampOn = u_poS.z;
  if (q.y < 0.74) {
    // ---- floor lamp standing on the floor, no table to put it on ----
    if (abs(q.x - lampP.x) < 0.05 && q.y > 0.28 && q.y < 0.46) {
      float base = poRect(q, vec2(lampP.x, 0.302), vec2(0.022, 0.004)) - 0.003;
      float stem = poRect(q, vec2(lampP.x, 0.345), vec2(0.0022, 0.045));
      float yy = (q.y - 0.384) / 0.064;
      float shade = max(abs(q.x - lampP.x) - mix(0.04, 0.026, clamp(yy, 0.0, 1.0)), abs(yy - 0.5) * 0.064 - 0.032);
      alb = mix(alb, vec3(0.2, 0.19, 0.18), poFill(min(base, stem), px));
      float sm = poFill(shade, px);
      alb = mix(alb, vec3(0.86, 0.8, 0.68), sm);
      emi = mix(emi, vec3(1.0, 0.7, 0.4) * lampOn * (0.55 + 0.25 * yy), sm);
    }

    // ---- the box stacks ----
    // A box front under the pixel is noted here (stacks, then the kitchen box) and drawn once below,
    // so its sticker, label and cardboard are compiled once.
    vec2 fLp = vec2(0.0), fSz = vec2(1.0);
    int fN = 0, fNum = 1, fLab = 0;
    float fPX = px, fM = 0.0;
    float stackVis = wD + wG;
    if (q.x > -0.695 && q.x < -0.1 && q.y > 0.275 && q.y < 0.64 && stackVis + wT > 0.01) {
      int s = int(floor((-0.185 - q.x) / 0.145 + 0.5));
      if (s >= 0 && s < 4) {
        float cx = -0.185 - float(s) * 0.145; // the nearest stack clears the open box's flap
        float clock = 10.0 - 7.0 * wD / max(wD + wG, 1e-3) + u_poA.y;
        int C = int(floor(clock));
        float f = fract(clock);
        int G = (C - 1) / 3;
        int gS = G - (G - s + 400) % 4;
        if (gS >= 0) {
          int count = gS == G ? C - 3 * G : 3;
          float oldA = (C % 3 == 0 && (C / 3) % 4 == s) ? 1.0 - smoothstep(0.82, 0.92, f) : 1.0;
          float yb = 0.288;
          for (int l = 0; l < 3; l++) {
            if (l >= count) break;
            int n = 3 * gS + l;
            float h1 = hash11(float(n) * 5.13 + 0.7), h2 = hash11(float(n) * 2.71 + 3.1), h3 = hash11(float(n) * 9.17 + 1.9);
            // A far-flung box and a moldy one in every ten; the others step through fifteen labels
            // (7 is coprime with 15), so the twelve boxes in view never repeat one.
            int pick = (n * 7 + 3) % 15;
            int label = n % 10 == 1 ? 8 : n % 10 == 2 ? 9 : pick < 8 ? pick : pick + 2;
            vec2 sz = label == 8 ? vec2(0.14, 0.106) : vec2(0.118 + 0.016 * h1, 0.084 + 0.016 * h2); // the long label gets the biggest box
            float age = (clock - float(n + 1)) * ${(4 * 60).toFixed(1)};
            float drop = (1.0 - smoothstep(0.0, 3.0, age)) * 0.02 * (1.0 - still);
            float x0 = cx + (h3 - 0.5) * 0.01 - sz.x * 0.5;
            float y0 = yb + drop;
            bool topBox = l == count - 1;
            float tf = topBox ? (PO_EY - (y0 + sz.y)) * 0.08 : 0.0;
            vec2 lp = q - vec2(x0, y0);
            float vis = (stackVis + (s == 0 && l < 2 ? wT : 0.0)) * oldA * smoothstep(0.0, 4.0, age);
            // the narrow side face, receding toward the vanishing point like the top face
            float sw = (PO_VX - x0 - sz.x) * 0.08;
            if (lp.x > sz.x - 0.002 && lp.x < sz.x + sw + 0.002) {
              float u = clamp((lp.x - sz.x) / sw, 0.0, 1.0);
              float yB = u * 0.08 * (PO_EY - y0), yT = sz.y + u * 0.08 * (PO_EY - y0 - sz.y);
              float d = max(max(lp.y - yT, yB - lp.y), max(sz.x - lp.x, lp.x - sz.x - sw));
              if (d < px) {
                vec3 c = poCard(hash11(float(n) * 1.37 + 0.4)) * 0.7;
                c *= 1.0 - 0.3 * poFill(abs(lp.y - yT) - 0.0007, px);
                float m = poFill(d, px);
                poPaint(alb, c, m * vis);
                onFloor = mix(onFloor, 0.6, m * vis);
              }
            }
            if (lp.x > -0.002 && lp.x < sz.x + 0.002 && lp.y > -0.002 && lp.y < sz.y + tf + 0.002) {
              float m;
              if (lp.y <= sz.y) {
                m = poFill(poRect(lp, sz * 0.5, sz * 0.5), px);
                fLp = lp; fSz = sz; fN = n; fNum = n + (n >= 22 ? 2 : 1); fLab = label; fM = m * vis; // #23 is the kitchen box's
              } else {
                // top face of the stack, H-tape along its seam
                vec3 c = poCard(hash11(float(n) * 1.37 + 0.4)) * 1.14;
                c = mix(c, vec3(0.82, 0.7, 0.5), poFill(abs(lp.x - sz.x * 0.5) - 0.0075, px) * 0.8);
                m = poFill(poRect(lp, vec2(sz.x * 0.5, sz.y + tf * 0.5), vec2(sz.x * 0.5, tf * 0.5)), px);
                poPaint(alb, c, m * vis);
              }
              onFloor = mix(onFloor, 0.6, m * vis);
            }
            yb += sz.y;
          }
        }
      }
    }

    // the kitchen box's front (not at midnight; its top, the mug and the tape roll come further down)
    {
      vec2 lp = (q - vec2(0.18, 0.14)) / 0.78 + vec2(0.27, 0.035) - vec2(0.195, 0.035);
      float kbV = 1.0 - wM;
      if (kbV > 0.01 && lp.x > -0.015 && lp.x < 0.165 && lp.y > -0.005 && lp.y < 0.1) {
        fLp = lp; fSz = vec2(0.15, 0.1); fN = 22; fNum = 23; fLab = 0; fPX = px / 0.78;
        fM = poFill(poRect(lp, fSz * 0.5, fSz * 0.5), fPX) * kbV;
      }
    }
    if (fM > 0.0) {
      vec4 cell;
      vec3 ink;
      float amt;
      vec3 c = poBoxFace(fLp, fSz, fN, fNum, fLab, fPX, low, cell, ink, amt);
      poPaint(alb, c, fM);
      poWrite(cell, ink, amt * fM);
    }

    // ---- rolled rug leaning in the corner (golden) ----
    if (wG > 0.01 && q.x < -0.66 && q.x > -0.84 && q.y > 0.27 && q.y < 0.73) {
      vec2 a = vec2(-0.79, 0.29), b = vec2(-0.73, 0.66);
      float d = poSeg(q, a, b) - 0.022;
      vec2 ax = normalize(b - a);
      float along = dot(q - a, ax);
      float across = dot(q - a, vec2(-ax.y, ax.x)) / 0.022;
      vec3 rug = mix(vec3(0.46, 0.24, 0.18), vec3(0.3, 0.29, 0.34), smoothstep(0.4, 0.6, fract(along * 9.0)));
      rug = mix(rug, vec3(0.74, 0.66, 0.52), step(0.9, fract(along * 4.5 + 0.3)) * 0.6);
      rug *= 0.7 + 0.3 * sqrt(max(0.0, 1.0 - across * across));
      float endD = length((q - b) * vec2(1.0, 2.2)) - 0.022;
      if (endD < 0.0) rug = mix(vec3(0.56, 0.36, 0.28), vec3(0.4, 0.24, 0.18), smoothstep(0.3, 0.7, fract(length((q - b) * vec2(1.0, 2.2)) * 260.0)));
      poPaint(alb, rug, poFill(min(d, endD), px) * wG);
    }

    // ---- pet carrier (not at midnight) ----
    float carV = 1.0 - wM;
    if (carV > 0.01 && q.x > 0.47 && q.x < 0.63 && q.y > 0.21 && q.y < 0.36) {
      vec2 cc = vec2(0.55, 0.27);
      float body = poRect(q, cc, vec2(0.055, 0.032)) - 0.018;
      vec3 c = q.y > 0.27 ? vec3(0.78, 0.76, 0.71) : vec3(0.42, 0.45, 0.48);
      c *= 1.0 - 0.3 * poFill(abs(q.y - 0.27) - 0.001, px);
      for (int i = 0; i < 3; i++) c *= 1.0 - 0.45 * poFill(poRect(q, vec2(0.565 + float(i) * 0.022, 0.29), vec2(0.007, 0.0022)), px);
      float grille = poRect(q, vec2(0.497, 0.27), vec2(0.014, 0.03));
      if (grille < 0.0) c = mix(vec3(0.08, 0.08, 0.09), vec3(0.6), poFill(abs(fract(q.x * 260.0) - 0.5) * (1.0 / 260.0) - 0.0008, px));
      float handle = abs(length((q - vec2(0.55, 0.318)) * vec2(1.0, 1.6)) - 0.022) - 0.003;
      handle = max(handle, 0.318 - q.y);
      poPaint(alb, c, poFill(body, px) * carV);
      poPaint(alb, vec3(0.3, 0.31, 0.33), poFill(handle, px) * carV);
      // now and then a pair of eyes looks out through the grille, and blinks
      if (grille < 0.004) {
        float look = smoothstep(0.04, 0.08, fract(t / 41.0 + 0.3)) * (1.0 - smoothstep(0.36, 0.4, fract(t / 41.0 + 0.3)));
        float open = 1.0 - step(fract(t * 0.21 + 0.13), 0.035);
        vec2 e = vec2(abs(q.x - 0.497) - 0.0058, q.y - 0.279);
        float eye = length(e / vec2(1.0, max(open, 0.08))) - 0.0026;
        emi += vec3(0.7, 0.84, 0.3) * 0.6 * poFill(eye, px) * look * carV * step(grille, 0.0);
      }
    }

    // ---- the guitar, leaning on the wall by the carrier ----
    if (q.x > 0.67 && q.x < 0.85 && q.y > 0.18 && q.y < 0.55) {
      vec2 B = vec2(0.765, 0.226), T = vec2(0.722, 0.523);
      vec2 ax = normalize(T - B);
      vec2 l = vec2(dot(q - B, ax), dot(q - B, vec2(-ax.y, ax.x))) / 1.15; // along, and across (+ toward the window), in guitar units
      float gpx = px / 1.15;
      // its shadow on the wall
      if (q.y > PO_FY) alb *= 1.0 - 0.2 * smoothstep(0.02, 0.0, poSeg(q - vec2(0.014, -0.003), B + ax * 0.06, T - ax * 0.01) - 0.014);
      float lo = length(l - vec2(0.045, 0.0)) - 0.044, up = length(l - vec2(0.098, 0.0)) - 0.033;
      float hk = clamp(0.5 + 0.5 * (up - lo) / 0.016, 0.0, 1.0);
      float body = mix(up, lo, hk) - 0.016 * hk * (1.0 - hk); // the waist
      float neck = sdBox2(l - vec2(0.18, 0.0), vec2(0.055, 0.0052));
      float head = sdBox2(l - vec2(0.247, 0.0), vec2(0.013, 0.0068 + (l.x - 0.234) * 0.08));
      vec3 top = mix(vec3(0.36, 0.15, 0.07), vec3(0.82, 0.59, 0.32), smoothstep(-0.003, -0.026, body)); // sunburst spruce
      top = mix(top, vec3(0.93, 0.86, 0.7), poFill(abs(body + 0.0016) - 0.0007, gpx) * 0.7); // binding
      float hole = length(l - vec2(0.088, 0.0));
      top = mix(top, vec3(0.42, 0.24, 0.12), poFill(abs(hole - 0.0155) - 0.0012, gpx)); // rosette
      top = mix(top, vec3(0.05, 0.03, 0.02), poFill(hole - 0.012, gpx));
      top = mix(top, vec3(0.22, 0.12, 0.07), poFill(sdBox2(l - vec2(0.03, 0.0), vec2(0.0028, 0.014)), gpx)); // bridge
      vec3 nc = mix(vec3(0.13, 0.08, 0.06), vec3(0.7, 0.66, 0.6), poFill(abs(fract(sqrt(max(l.x - 0.12, 0.0)) * 22.0) - 0.5) * 0.02 - 0.0004, gpx) * 0.5);
      vec3 hc = vec3(0.16, 0.09, 0.06);
      hc = mix(hc, vec3(0.75, 0.72, 0.66), poFill(abs(abs(l.y) - 0.0086) + abs(fract((l.x - 0.237) * 75.0 + 0.5) - 0.5) * 0.013 - 0.0022, gpx) * step(0.234, l.x)); // tuning pegs
      // strings, only just there
      float str = poFill(abs(fract(l.y / 0.0021 + 0.5) - 0.5) * 0.0021 - 0.00018, gpx) * step(abs(l.y), 0.0042) * step(0.03, l.x) * step(l.x, 0.236);
      float mB = poFill(body, gpx), mN = poFill(min(neck, head + 0.0015), gpx);
      poPaint(alb, mix(top, vec3(0.82, 0.8, 0.74), str * 0.35), mB);
      poPaint(alb, mix(l.x > 0.234 ? hc : nc, vec3(0.82, 0.8, 0.74), str * 0.25 * step(l.x, 0.234)), mN * (1.0 - mB));
      // the low sun catches its edge and the curve of the top
      float rim = smoothstep(-0.007, -0.001, min(body, neck)) * smoothstep(0.0, 0.02, l.y) * max(mB, mN);
      float sheen = smoothstep(0.026, 0.0, length(l - vec2(0.062, 0.017))) * mB;
      emi += u_poC.rgb * (rim * 0.4 + sheen * 0.14);
    }

    // ---- HAND CARRY suitcase by the door ----
    float suitV = 1.0 - wD;
    if (suitV > 0.01 && q.x > 0.25 && q.x < 0.41 && q.y > 0.195 && q.y < 0.47) {
      vec2 sc = vec2(0.33, 0.3);
      float body = poRect(q, sc, vec2(0.056, 0.085)) - 0.012;
      vec3 c = vec3(0.13, 0.25, 0.31) * (0.9 + 0.1 * smoothstep(-0.06, 0.06, q.x - sc.x));
      c *= 1.0 - 0.18 * poFill(abs(fract((q.x - sc.x) * 42.0) - 0.5) * (1.0 / 42.0) - 0.001, px);
      float tape = abs(q.y - 0.31) - 0.014;
      c = mix(c, vec3(0.86, 0.79, 0.62), poFill(tape, px));
      vec4 cell = poTextCell(q - vec2(sc.x, 0.31), 11, 0.0145, 11.0, px);
      float bars = min(poRect(q, vec2(0.308, 0.43), vec2(0.0022, 0.04)), poRect(q, vec2(0.352, 0.43), vec2(0.0022, 0.04)));
      float grip = poRect(q, vec2(0.33, 0.468), vec2(0.026, 0.004)) - 0.002;
      float wheels = min(length(q - vec2(0.29, 0.203)), length(q - vec2(0.37, 0.203))) - 0.007;
      poPaint(alb, vec3(0.55, 0.56, 0.58), poFill(bars, px) * suitV);
      poPaint(alb, vec3(0.1), poFill(min(grip, wheels), px) * suitV);
      poPaint(alb, c, poFill(body, px) * suitV);
      poWrite(cell, vec3(0.07), poFill(tape, px) * poFill(body, px) * suitV);
    }

    // ---- bubble wrap in front of the stacks (golden, a scrap at twilight) ----
    {
    vec2 Q = q - vec2(-0.06, 0.05);
    float PX = px;
    float bwV = wG;
    if (bwV > 0.01 && Q.x > -0.57 && Q.x < -0.31 && Q.y > 0.16 && Q.y < 0.26) {
      float top = 0.236 + 0.006 * sin(Q.x * 55.0) + 0.004 * sin(Q.x * 131.0);
      float d = max(poRect(Q, vec2(-0.44, 0.2), vec2(0.1, 0.022)) - 0.022, Q.y - top);
      float m = poFill(d, PX) * bwV;
      if (m > 0.0) {
        vec3 c = vec3(0.86, 0.9, 0.94);
        float bub = 0.0;
        float roll = smoothstep(0.0, 0.03, top - Q.y) * smoothstep(0.0, 0.02, Q.y - 0.16); // a soft, puffy body
        if (low < 0.5) {
          vec2 g = Q * vec2(150.0, 190.0);
          g.x += 0.5 * mod(floor(g.y), 2.0);
          vec2 f = fract(g) - 0.5;
          bub = smoothstep(0.42, 0.3, length(f)) * (0.5 + 0.5 * smoothstep(0.1, -0.25, f.x + f.y));
        }
        alb = mix(alb, mix(alb * 1.1, c, 0.22 + 0.25 * bub + 0.12 * (1.0 - roll)), m);
        gAmt *= 1.0 - 0.45 * m;
        emi += vec3(0.07) * bub * m * (1.0 - u_sky.x * 0.7);
      }
    }
    }

    // ---- sleeping bag (twilight) ----
    {
    vec2 Q = (q - vec2(-0.42, 0.205)) / 0.85 + vec2(-0.32, 0.133);
    float PX = px / 0.85;
    if (wT > 0.01 && Q.x > -0.53 && Q.x < -0.13 && Q.y > 0.08 && Q.y < 0.2) {
      float d = poRect(Q, vec2(-0.32, 0.133), vec2(0.17, 0.028)) - 0.018;
      vec3 c = vec3(0.17, 0.29, 0.24);
      c *= 0.8 + 0.2 * smoothstep(0.0, 0.012, abs(fract(Q.x * 30.0) - 0.5) * (1.0 / 30.0));
      c *= 0.78 + 0.32 * smoothstep(0.09, 0.15, Q.y) * smoothstep(0.19, 0.15, Q.y);
      c = mix(c, vec3(0.45, 0.5, 0.45), poFill(abs(Q.y - 0.165) - 0.0012, PX) * step(-0.42, Q.x));
      float pillow = poRect(Q, vec2(-0.46, 0.16), vec2(0.03, 0.014)) - 0.012;
      poPaint(alb, c, poFill(d, PX) * wT);
      poPaint(alb, vec3(0.86, 0.83, 0.76), poFill(pillow, PX) * wT);
    }
    }

    // ---- the kitchen box (not at midnight), coffee at dawn, the tape roll at golden ----
    {
    vec2 Q = (q - vec2(0.18, 0.14)) / 0.78 + vec2(0.27, 0.035);
    float PX = px / 0.78;
    float kbV = 1.0 - wM;
    if (kbV > 0.01 && Q.x > 0.18 && Q.x < 0.36 && Q.y > 0.03 && Q.y < 0.26) {
      vec2 lp = Q - vec2(0.195, 0.035);
      vec2 sz = vec2(0.15, 0.1);
      if (lp.y >= sz.y) {
        float topD = poQuad(Q, vec2(0.195, 0.135), vec2(0.345, 0.135), vec2(0.34, 0.158), vec2(0.2, 0.158));
        vec3 c = poCard(0.5) * 1.15;
        c = mix(c, vec3(0.82, 0.7, 0.5), poFill(abs(Q.x - 0.27) - 0.0075, PX) * 0.8);
        poPaint(alb, c, poFill(topD, PX) * kbV);
      }
      // coffee mug (dawn)
      if (wD > 0.01) {
        float mug = min(poRect(Q, vec2(0.235, 0.163), vec2(0.013, 0.015)), length((Q - vec2(0.235, 0.148)) * vec2(1.0, 3.2)) - 0.013);
        float handle = abs(length(Q - vec2(0.25, 0.163)) - 0.0065) - 0.0018;
        float coffee = length((Q - vec2(0.235, 0.178)) * vec2(1.0, 3.0)) - 0.0115;
        vec3 c = vec3(0.32, 0.43, 0.54) * (0.85 + 0.15 * smoothstep(0.222, 0.248, Q.x));
        poPaint(alb, c, poFill(min(mug, handle), PX) * wD);
        poPaint(alb, vec3(0.16, 0.09, 0.05), poFill(coffee, PX) * wD);
        // steam, two slow wisps
        if (Q.y > 0.182 && Q.y < 0.25 && abs(Q.x - 0.235) < 0.02) {
          float k = (Q.y - 0.182) / 0.068;
          float w1 = abs(Q.x - 0.231 - 0.005 * sin(Q.y * 90.0 - t * 1.3) * k) - 0.0018;
          float w2 = abs(Q.x - 0.24 - 0.005 * sin(Q.y * 80.0 - t * 1.1 + 2.0) * k) - 0.0015;
          emi += vec3(0.5) * poFill(min(w1, w2), PX * 2.0) * (1.0 - k) * k * 1.6 * wD * (1.0 - u_sky.x * 0.5);
        }
      }
      // tape roll (golden)
      if (wG > 0.01) {
        vec2 tc = vec2(0.305, 0.152);
        float outer = length((Q - tc) * vec2(1.0, 2.2)) - 0.021;
        float hole = length((Q - tc - vec2(0.0, 0.002)) * vec2(1.0, 2.2)) - 0.011;
        float band = poRect(Q, tc - vec2(0.0, 0.006), vec2(0.021, 0.006));
        float roll = min(outer, max(band, -(Q.y - tc.y)));
        vec3 c = mix(vec3(0.74, 0.6, 0.38), vec3(0.85, 0.72, 0.5), step(tc.y - 0.001, Q.y));
        c = mix(c, vec3(0.5, 0.36, 0.22), poFill(hole, PX));
        poPaint(alb, c, poFill(roll, PX) * wG);
      }
    }
    }

    // ---- the box you are packing: open while you work, taped shut when a sprint completes ----
    {
    vec2 Q = (q - vec2(-0.01, 0.155)) / 0.8 + vec2(0.02, 0.05);
    float PX = px / 0.8;
    if (Q.x > -0.18 && Q.x < 0.22 && Q.y > 0.04 && Q.y < 0.3) {
      float c = u_poB.x;
      vec2 FL = vec2(-0.085, 0.19), FR = vec2(0.125, 0.19), BR = vec2(0.119, 0.224), BL = vec2(-0.079, 0.224);
      int no = int(u_poB.y + 0.5);
      // front face
      vec2 lp = Q - vec2(-0.085, 0.05);
      vec2 sz = vec2(0.21, 0.14);
      if (lp.y < sz.y + 0.001 && lp.x > -0.002 && lp.x < sz.x + 0.002) {
        float v = 0.35;
        vec3 bc = poCard(v) * (0.9 + 0.1 * smoothstep(0.0, sz.y, lp.y));
        vec2 sc = vec2(0.034, 0.112);
        float st = poFill(poRect(lp, sc, vec2(0.026, 0.015)), PX);
        bc = mix(bc, vec3(0.93, 0.92, 0.87), st);
        vec4 cell = st > 0.0 ? poNumberCell(lp - sc, no, min(0.02, 0.042 / (0.8 * float(no >= 100 ? 3 : 2))), float(no), PX) : poTextCell(lp - vec2(0.135, 0.06), 12, 0.026, 12.0, PX);
        float e = min(min(lp.x, sz.x - lp.x), min(lp.y, sz.y - lp.y));
        bc *= 0.72 + 0.28 * smoothstep(0.0, 0.004, e);
        float m = poFill(poRect(lp, sz * 0.5, sz * 0.5), PX);
        poPaint(alb, bc, m);
        poWrite(cell, vec3(0.08), (st > 0.0 ? st : 0.9) * m);
      }
      // top: the opening (dark, a little packing paper) or the closed lid
      float topD = poQuad(Q, FL, FR, BR, BL);
      // a sprint fills it: crumpled paper rises, then wrapped things peek over the rim
      float fillK = max(clamp(u_poA.z, 0.0, 1.0), step(0.001, c));
      float crumple = noise(Q * 140.0);
      if (topD < PX) {
        float paper = smoothstep(0.55 - 0.45 * fillK, 0.75 - 0.4 * fillK, crumple);
        vec3 inside = vec3(0.17, 0.11, 0.07) + vec3(0.55, 0.52, 0.47) * paper * (0.6 + 0.3 * fillK) * (0.8 + 0.2 * noise(Q * 310.0));
        poPaint(alb, mix(inside, poCard(0.35) * 1.12, smoothstep(0.35, 0.6, c)), poFill(topD, PX));
      }
      // flaps: front and back fold first, then the long side flaps over them
      float fb = (1.0 - smoothstep(0.0, 0.45, c)) * 1.5708;
      float lr = (1.0 - smoothstep(0.4, 0.85, c)) * 2.4;
      vec2 ob = vec2(0.0, 0.045 * sin(fb) - 0.017 * cos(fb));
      float ff = fb * 1.34; // the front flap leans out toward you when open
      vec2 of = vec2(0.0, 0.045 * sin(ff) + 0.017 * cos(ff));
      vec2 ol = vec2(0.105 * cos(lr), 0.055 * sin(lr));
      vec2 orr = vec2(-ol.x, ol.y);
      float dB = poQuad(Q, BL, BR, BR + ob + vec2(-0.004, 0.0) * sin(fb), BL + ob + vec2(0.004, 0.0) * sin(fb));
      float dF = poQuad(Q, FL, FR, FR + of, FL + of);
      float dL = poQuad(Q, FL, BL, BL + ol, FL + ol);
      float dR = poQuad(Q, FR, BR, BR + orr, FR + orr);
      vec3 card = poCard(0.35);
      poPaint(alb, card * (1.0 + 0.1 * sin(fb)), poFill(dB, PX));
      poPaint(alb, card * (1.12 - 0.15 * sin(ff)), poFill(dF, PX));
      poPaint(alb, card * (1.04 + 0.2 * smoothstep(0.0, -0.6, cos(lr))), poFill(dL, PX)); // open: the paler inside face
      poPaint(alb, card * (0.97 + 0.12 * smoothstep(0.0, -0.6, cos(lr))), poFill(dR, PX));
      // what shows over the rim, in front of the back flap, behind the front one
      float peek = (1.0 - smoothstep(0.0, 0.35, c)) * step(FL.y + of.y, Q.y);
      if (peek > 0.0 && Q.y < 0.3 && Q.x > -0.08 && Q.x < 0.12) {
        float mound = Q.y - 0.221 - fillK * (0.006 + 0.007 * noise(vec2(Q.x * 70.0, 3.0)));
        float mP = poFill(max(mound, max(-0.076 - Q.x, Q.x - 0.116)), PX) * smoothstep(0.1, 0.35, fillK);
        poPaint(alb, vec3(0.86, 0.84, 0.78) * (0.82 + 0.18 * crumple), mP * peek);
        float vb = smoothstep(0.3, 0.55, fillK); // a vase wrapped in newsprint
        float bun = length((Q - vec2(-0.025, 0.22 + 0.022 * vb)) / vec2(1.0, 1.25)) - 0.019;
        vec3 news = vec3(0.74, 0.73, 0.7) * (1.0 - 0.18 * poFill(abs(fract(Q.y * 520.0) - 0.5) * 0.0019 - 0.0003, PX) * step(abs(Q.x + 0.03), 0.009));
        poPaint(alb, news, poFill(bun, PX) * vb * peek);
        float vt = smoothstep(0.55, 0.85, fillK); // a rolled-up map in its tube
        float tube = poSeg(Q, vec2(0.074, 0.215), vec2(0.088, 0.215 + 0.06 * vt)) - 0.0065;
        poPaint(alb, vec3(0.46, 0.53, 0.6) * (0.9 + 0.1 * step(0.0, Q.x - 0.081)), poFill(tube, PX) * vt * peek);
        poPaint(alb, vec3(0.86, 0.85, 0.8), poFill(length(Q - vec2(0.088, 0.215 + 0.06 * vt)) - 0.0058, PX) * vt * peek);
      }
      float edges = min(min(abs(dB), abs(dF)), min(abs(dL), abs(dR)));
      alb *= 1.0 - 0.4 * poFill(edges - 0.0009, PX) * step(min(min(dB, dF), min(dL, dR)), 0.002);
      // tape run along the seam and down the front
      float tp = smoothstep(0.82, 1.0, c);
      if (tp > 0.0) {
        float y1 = 0.224 - tp * 0.068;
        float tape = max(abs(Q.x - 0.02 - (Q.y - 0.19) * 0.0) - 0.0095, max(Q.y - 0.226, y1 - Q.y));
        poPaint(alb, vec3(0.84, 0.72, 0.5) * (0.95 + 0.1 * step(0.02, Q.x)), poFill(tape, PX) * 0.9);
      }
    }
    }

    // ---- tape gun: on the floor at golden, on the kitchen box at twilight ----
    for (int k = 0; k < 2; k++) {
      float gv = k == 0 ? wG : wT * (1.0 - wM);
      vec2 P = k == 0 ? vec2(0.33, 0.125) : vec2(0.203, 0.231);
      float gs = k == 0 ? 0.85 : 0.78;
      if (gv < 0.01 || abs(q.x - P.x) > 0.045 || q.y < P.y - 0.03 || q.y > P.y + 0.045) continue;
      vec2 Q = (q - P) / gs + P;
      float PX = px / gs;
      float roll = length(Q - P - vec2(0.0, 0.022)) - 0.017;
      float hole = length(Q - P - vec2(0.0, 0.022)) - 0.007;
      float frame = poQuad(Q, P + vec2(-0.032, 0.006), P + vec2(0.01, 0.0), P + vec2(0.012, 0.01), P + vec2(-0.03, 0.02));
      float grip = poSeg(Q, P + vec2(0.004, 0.004), P + vec2(0.024, -0.016)) - 0.0055;
      float blade = poRect(Q, P + vec2(-0.033, 0.016), vec2(0.0025, 0.008));
      poPaint(alb, vec3(0.3, 0.31, 0.33), poFill(min(frame, blade), PX) * gv);
      poPaint(alb, mix(vec3(0.75, 0.62, 0.4), vec3(0.42, 0.3, 0.18), poFill(hole, PX)), poFill(roll, PX) * gv);
      poPaint(alb, vec3(0.55, 0.16, 0.11), poFill(grip, PX) * gv);
    }

    // ---- the clipboard with the inventory: one tick per completed sprint ----
    vec2 cc = vec2(-0.245, 0.19);
    if (length(q - cc) < 0.085) {
      float cs = cos(-0.12), sn = sin(-0.12);
      vec2 l = mat2(cs, sn, -sn, cs) * (q - cc) / 0.85;
      float PX = px / 0.85;
      float board = poRect(l, vec2(0.0), vec2(0.052, 0.066)) - 0.005;
      float paper = poRect(l, vec2(0.0, -0.004), vec2(0.046, 0.058));
      if (board < PX) {
        vec3 c = vec3(0.46, 0.34, 0.21);
        vec4 cell = PO_NONE;
        if (paper < 0.0) {
          c = vec3(0.94, 0.93, 0.89);
          cell = poTextCell(l - vec2(0.0, 0.04), 13, 0.0105, 13.0, PX);
          int ticks = int(u_poB.z + 0.5);
          int shown = ticks == 0 ? 0 : (ticks - 1) % 6 + 1;
          for (int r = 0; r < 6; r++) {
            float ry = 0.024 - float(r) * 0.0135;
            if (abs(l.y - ry) > 0.008) continue;
            float bx = poRect(l, vec2(-0.034, ry), vec2(0.0042));
            c = mix(c, vec3(0.25), poFill(abs(bx) - 0.0005, PX));
            float len = 0.03 + 0.03 * hash11(float(r) * 3.3 + 1.0);
            float sq = abs(l.y - ry - 0.0016 * sin(l.x * 700.0 + float(r) * 2.0)) - 0.0006;
            sq = max(sq, max(-0.024 - l.x, l.x - (-0.024 + len)));
            c = mix(c, vec3(0.2, 0.22, 0.3), poFill(sq, PX) * 0.8);
            if (r < shown) {
              float pr = 1.0;
              float fade = 1.0;
              if (r == shown - 1) {
                pr = still > 0.5 ? 1.0 : clamp(u_poB.w / 1.4, 0.0, 1.0);
                fade = still > 0.5 ? smoothstep(0.0, 2.0, u_poB.w) : 1.0;
              }
              vec2 a = vec2(-0.0375, ry + 0.0005), b = vec2(-0.0345, ry - 0.0035), e = vec2(-0.028, ry + 0.007);
              float p1 = clamp(pr * 2.2, 0.0, 1.0), p2 = clamp(pr * 2.2 - 1.0, 0.0, 1.0);
              float tick = poSeg(l, a, mix(a, b, p1));
              if (p2 > 0.0) tick = min(tick, poSeg(l, b, mix(b, e, p2)));
              c = mix(c, vec3(0.12, 0.22, 0.55), poFill(tick - 0.001, PX) * fade);
            }
          }
        }
        float clip = poRect(l, vec2(0.0, 0.062), vec2(0.017, 0.007)) - 0.002;
        c = mix(c, vec3(0.62, 0.63, 0.66) * (0.85 + 0.25 * step(0.064, l.y)), poFill(clip, PX));
        poPaint(alb, c, poFill(board, PX));
        poWrite(cell, vec3(0.12), 0.85 * poFill(board, PX));
      }
    }

    // ---- strips of tape that turn up during the session ----
    {
      float n = min(8.0, floor(mins / 6.0));
      vec3 ts[8] = vec3[8](vec3(0.46, 0.235, -0.12), vec3(0.47, 0.12, 0.55), vec3(-0.49, 0.6, 0.3), vec3(0.33, 0.66, 0.05),
        vec3(0.13, 0.31, 0.0), vec3(-0.42, 0.04, -0.45), vec3(0.7, 0.42, -0.35), vec3(-0.02, 0.476, 0.18));
      for (int i = 0; i < 8; i++) {
        if (float(i) >= n) break;
        vec2 d = q - ts[i].xy;
        if (dot(d, d) > 0.0016) continue;
        float a = smoothstep(0.0, 5.0, (mins - float(i + 1) * 6.0) * 60.0);
        float cs = cos(ts[i].z), sn = sin(ts[i].z);
        vec2 l = mat2(cs, sn, -sn, cs) * d;
        float tape = poRect(l, vec2(0.0), vec2(0.022 + 0.008 * hash11(float(i)), 0.0055));
        poPaint(alb, vec3(0.86, 0.75, 0.55), poFill(tape, px) * 0.75 * a);
      }
    }
  }

  alb = poInkPending(alb);

  // ---- light ----
  float night = u_sky.x;
  vec3 amb = wD * vec3(0.9, 0.88, 0.95) + wG * vec3(1.22, 1.0, 0.76) + wT * vec3(0.42, 0.4, 0.55) + wM * vec3(0.085, 0.095, 0.15);
  vec2 wc = (PO_GL.xy + PO_GL.zw) * 0.5;
  amb *= 1.0 + 0.3 * exp(-length(q - wc) * 3.0) * (1.0 - wM);
  // lamp: a pool on the floor, cones up and down the wall, and a general glow
  vec3 light = amb;
  if (lampOn > 0.002) {
    vec2 ld = q - lampP;
    float lamp = 0.55 / (1.0 + dot(ld * vec2(1.0, 1.4), ld * vec2(1.0, 1.4)) * 45.0);
    float cone = 0.0;
    if (abs(ld.x) < 0.05 + abs(ld.y) * 0.75 && q.y > PO_FY) cone = smoothstep(0.05 + abs(ld.y) * 0.75, abs(ld.y) * 0.2, abs(ld.x)) * smoothstep(0.03, 0.08, abs(ld.y)) * exp(-abs(ld.y) * 5.0);
    lamp += cone * 0.35 + onFloor * 0.5 * exp(-length((q - vec2(lampP.x, 0.27)) * vec2(1.0, 3.0)) * 9.0);
    light += vec3(1.0, 0.66, 0.36) * lampOn * lamp * 1.5;
  }
  // sunbeam on the floor
  if (dot(u_poC.rgb, vec3(1.0)) > 0.01 && q.y < PO_FY + 0.002) {
    light += u_poC.rgb * poBeam(q, px) * mix(0.7, 1.0, onFloor);
  }
  vec3 col = alb * light + emi;
  // the shaft and its dust motes
  if (u_poC.a > 0.01 && q.y < PO_GL.w && low < 0.5) { // Low Power: the sunlit patch only, no shaft
    float sh = poShaft(q);
    if (sh > 0.0) {
      col += u_poC.rgb * sh * u_poC.a * 0.09;
      vec2 g = q * 85.0 + vec2(sin(t * 0.07), -t * 0.07);
      vec2 id = floor(g);
      float h = hash21(id);
      if (h > 0.86) { // one dust mote in about one cell in seven
        vec2 f = fract(g) - 0.5 - (fract(vec2(h * 37.1, h * 91.7)) - 0.5) * 0.6;
        f += 0.15 * vec2(sin(t * 0.3 + h * 30.0), cos(t * 0.23 + h * 20.0));
        float motes = smoothstep(0.09, 0.02, length(f)) * (0.6 + 0.4 * sin(t * 0.5 + h * 40.0));
        col += u_poC.rgb * mix(vec3(1.0), vec3(1.18, 0.96, 0.72), u_energy * 0.6) * motes * sh * u_poC.a * (0.35 + 0.12 * u_energy);
      }
    }
  }
  return col;
}
`;

