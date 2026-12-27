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
import { EV_HEAD } from './sceneEvents';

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
  [9, 10, -1, -1, 0, 0], // 7: THIS SIDE / UP, always upside down (poBoxFace)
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
${EV_HEAD}
// Is event k on? (visuals/sceneEvents.ts)
#define poEv(k) (abs(u_evE.x - (k)) < 0.5)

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
float gFlo = 0.0;      // how much of the bare floor still shows (its reflections go only there)
float gHall = 0.0;     // and how much of the hall, through the open door
float gUp = 0.0;       // how squarely the topmost surface takes the sun: 1 the floor and lids, little on a front (its back is to the window)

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
  gFlo *= 1.0 - m;
  gHall *= 1.0 - m;
  gUp = mix(gUp, 0.1, m);
}
// The same for a surface that faces up: a lid, a flap, something lying on the floor.
void poPaintUp(inout vec3 alb, vec3 c, float m) {
  poPaint(alb, c, m);
  gUp = mix(gUp, 1.0, m);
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

// Paper fibre and a scuff or two, as a factor around 1.
float poFibre(vec2 p, float seed) {
  return 0.94 + 0.09 * noiset(p * vec2(420.0, 130.0) + seed * 37.0, ivec2(0)) + 0.07 * smoothstep(0.35, 0.75, noiset(p * 34.0 + seed * 11.0, ivec2(0)));
}
// Packing tape: a film with a sheen, wrinkled a little. x across (-1..1), y along.
vec3 poTapeCol(vec2 p, float seed) {
  float sheen = smoothstep(0.5, 0.0, abs(p.x + 0.35 + 0.25 * sin(p.y * 90.0 + seed)));
  return vec3(0.78, 0.63, 0.41) * (0.92 + 0.3 * sheen);
}

// Front face of a closed box: lp from its bottom-left corner, size sz.
vec3 poBoxFace(vec2 lp, vec2 sz, int n, int num, int label, float px, float low, out vec4 cell, out vec3 ink, out float amt) {
  float v = hash11(float(n) * 1.37 + 0.4);
  vec3 c = poCard(v) * (0.8 + 0.24 * smoothstep(0.0, sz.y, lp.y));
  // corrugation catching the light, very faint, and the paper itself
  if (low < 0.5) c *= poFibre(lp, v) * (0.985 + 0.015 * sin(lp.x * 900.0 + v * 9.0));
  // THIS SIDE UP is stacked upside down (the owner's ask): all its print is, the light on it is not
  bool over = label == 7;
  vec2 pp = over ? sz - lp : lp;
  // printed handling marks, two arrows over a line, on some of them
  vec2 hp = pp - vec2(sz.x - 0.017, sz.y - 0.02);
  if ((v > 0.35 || over) && abs(hp.x) < 0.013 && abs(hp.y) < 0.013) {
    vec2 a = vec2(abs(hp.x) - 0.0052, hp.y);
    float ar = min(poRect(a, vec2(0.0, -0.0025), vec2(0.0011, 0.0055)), max(abs(a.x) * 0.9 + a.y - 0.0095, 0.0025 - a.y));
    ar = min(ar, poRect(hp, vec2(0.0, -0.0105), vec2(0.0095, 0.0009)));
    c = mix(c, vec3(0.2, 0.13, 0.09), poFill(ar, px) * 0.62);
  }
  // H-taped top seam running down the face
  float tl = 0.024 + 0.012 * hash11(v * 91.0);
  float tape = poFill(abs(lp.x - sz.x * 0.5) - 0.0075, px) * poFill(sz.y - tl + 0.0012 * sin(lp.x * 2600.0) - lp.y, px);
  c = mix(c, poTapeCol(vec2((lp.x - sz.x * 0.5) / 0.0075, lp.y), v * 9.0), tape * 0.88);
  // numbered inventory sticker
  vec2 sc = vec2(0.031, sz.y - 0.02);
  float st = poFill(poRect(pp, sc, vec2(0.023, 0.012)), px);
  cell = PO_NONE; ink = vec3(0.08); amt = 0.0;
  if (st > 0.0) {
    c = mix(c, vec3(0.93, 0.92, 0.87) * (0.93 + 0.07 * smoothstep(-0.012, 0.012, lp.y - sc.y)), st);
    cell = poNumberCell(pp - sc, num, 0.015, float(n), px);
    amt = st;
  } else c *= 1.0 - 0.25 * smoothstep(0.003, 0.0, poRect(pp, sc + vec2(0.0006, -0.001) * (over ? -1.0 : 1.0), vec2(0.023, 0.012))); // its little shadow
  // marker label
  vec4 lc = poLabelCell(pp - vec2(sz.x * 0.5, 0.0), label, sz.x * 0.84, sz.y - 0.037, float(n) * 2.3, px);
  if (lc.z > -100.0) { cell = lc; ink = poInkCol(PO_INK[label]); amt = 0.92; }
  // edges: a worn, lighter top edge, darker sides and foot
  float e = min(min(lp.x, sz.x - lp.x), lp.y);
  c *= 0.66 + 0.34 * smoothstep(0.0, 0.006, e);
  c *= 1.0 - 0.3 * smoothstep(0.016, 0.0, lp.y);
  c += vec3(0.2, 0.15, 0.09) * smoothstep(0.0032, 0.0008, sz.y - lp.y);
  return c;
}

// --------------------------------------------------------------------------
// The view: an invented hillside city
// --------------------------------------------------------------------------
// The branch outside: leaves over the top left of the glass. The same leaves dapple the sun on the floor.
// w: screen units on the window's plane; soft: blur in the same units. Returns leaf cover, and which leaf.
vec2 poLeaf(vec2 w, float soft, float t) {
  w += vec2(0.0022 * sin(t * 0.61 + w.y * 19.0) + 0.0012 * sin(t * 1.37 + w.x * 40.0), 0.0016 * sin(t * 0.83 + w.x * 24.0));
  float d1 = sdSeg2(w, vec2(-0.135, 0.79), vec2(-0.03, 0.838));
  float d2 = sdSeg2(w, vec2(-0.135, 0.69), vec2(-0.07, 0.755));
  float d3 = sdSeg2(w, vec2(-0.03, 0.838), vec2(0.012, 0.802));
  float d = min(d1, min(d2, d3));
  if (d > 0.036) return vec2(0.0);
  float cover = smoothstep(soft, -soft, d - 0.0009);
  float which = 0.5;
  for (int k = 0; k < 2; k++) {
    vec2 g = (k == 0 ? w : rot2(0.7) * w + 0.31) * 46.0;
    vec2 id = floor(g);
    float h = hash21(id + float(k) * 17.0), h2 = hash21(id + 41.0);
    vec2 l = rot2(h * 6.283) * (fract(g) - 0.5 - (vec2(h2, fract(h * 13.0)) - 0.5) * 0.25);
    l.y += l.x * l.x * 0.5;
    float e = (length(l * vec2(1.0, 2.5)) - 0.37) / 46.0;
    float m = smoothstep(soft, -soft, e) * step(d, 0.036 * (0.35 + 0.65 * h2));
    if (m > cover) which = h;
    cover = max(cover, m);
  }
  return vec2(cover, which);
}

// One row of houses across the glass. Returns colour and cover. n: how many across, top: how high they stand.
vec4 poRow(vec2 cv, float n, float seed, float lo, float hi, float night, vec3 haze, float hz, float low, float aa) {
  float bx = cv.x * n + seed * 0.37;
  float id = floor(bx), fx = fract(bx);
  float r = hash11(id * 3.7 + seed), r2 = hash11(id * 5.3 + seed * 2.0 + 9.0);
  float top = lo + (hi - lo) * r;
  float w = 1.0 / n;                                    // a house's width in glass units
  float hip = step(0.4, r2);
  float ridge = hip * w * 0.42 * (0.5 - abs(fx - 0.5)) * 1.5;
  float y = cv.y - top;
  // a chimney, a mast or a water tank on top of it
  float ex = 1e3;
  if (r2 < 0.4) ex = r < 0.5 ? poRect(vec2(fx, y), vec2(0.62, 0.02), vec2(0.13, 0.016)) : poRect(vec2(fx, y), vec2(0.4, 0.03), vec2(0.018, 0.03));
  else ex = poRect(vec2(fx, y), vec2(0.27, 0.02), vec2(0.06, 0.028));
  float body = max(smoothstep(aa, -aa, y - ridge), smoothstep(aa, -aa, ex));
  if (body <= 0.0) return vec4(0.0);
  float sunSide = u_poT.x * step(fx, 0.5) + (u_poT.y + 0.4 * u_poT.w) * step(0.5, fx);
  vec3 wall = mix(vec3(0.86, 0.76, 0.6), vec3(0.74, 0.6, 0.5), hash11(id + seed + 9.0));
  wall = mix(wall, vec3(0.62, 0.7, 0.72), step(0.82, hash11(id * 1.9 + seed)));
  vec3 lit = mix(vec3(0.62), u_sunCol, 0.55) * (0.42 + 0.5 * sunSide) * (1.0 - night * 0.8) + mix(u_horizon, u_skyMid, 0.5) * 0.2;
  vec3 c = wall * lit * (0.78 + 0.22 * smoothstep(0.25, 0.0, -y));
  float eave = smoothstep(0.012, 0.0, abs(y + 0.004));
  if (y > -0.004) {
    c = mix(vec3(0.36, 0.33, 0.32), vec3(0.62, 0.28, 0.17) * (0.9 + 0.2 * step(0.5, fract(cv.y * 150.0))), hip) * lit;
    if (ex < 0.0 && y > ridge) c = vec3(0.4, 0.36, 0.35) * lit;
  } else {
    c *= 1.0 - 0.3 * eave;
    if (low < 0.5) {
      vec2 wg = vec2(fx * 3.0, -y * n * 2.4);
      vec2 wf = fract(wg);
      float wh = hash21(floor(wg) + vec2(id * 13.0, seed));
      float win = poFill(poRect(wf, vec2(0.5, 0.5), vec2(0.17, 0.27)), 0.12);
      vec3 pane = mix(vec3(0.16, 0.17, 0.2) * (1.0 - 0.6 * night), u_horizon * 1.1, step(0.86, wh) * (1.0 - night));       // some throw the sky back
      pane = mix(pane, mix(vec3(1.0, 0.74, 0.4), vec3(0.85, 0.9, 1.0), step(0.9, fract(wh * 7.0))) * (0.6 + 0.6 * fract(wh * 23.0)), step(0.58, wh) * smoothstep(0.15, 0.6, night));
      c = mix(c, pane, win);
      c = mix(c, vec3(0.3, 0.42, 0.38) * lit, poFill(poRect(vec2(abs(wf.x - 0.5), wf.y), vec2(0.25, 0.5), vec2(0.05, 0.27)), 0.12) * step(0.5, r) * 0.8); // shutters
    }
  }
  return vec4(mix(c, haze, hz), body);
}

vec3 poCity(vec2 cv, float low, float t) {
  // cv: 0..1 across the glass
  float night = u_sky.x;
  vec3 col = mix(u_horizon * 1.08, u_skyMid, smoothstep(0.42, 0.74, cv.y));
  col = mix(col, u_skyTop, smoothstep(0.66, 1.05, cv.y));
  // sun or moon
  float sx = 0.18 * u_poT.x + 0.8 * u_poT.y + 0.5 * u_poT.z + 0.7 * u_poT.w;
  vec2 sp = vec2(sx, 0.36 + u_sky.y * 0.95);
  float sd = length((cv - sp) * vec2(0.69, 1.0));
  if (night > 0.3 && low < 0.5) col += vec3(0.9) * starCell(cv * vec2(0.69, 1.0), 26.0, u_resolution.y * 0.25 / 26.0, 3.0) * (night - 0.3);
  col += u_sunCol * (exp(-sd * 5.5) * 0.5 + smoothstep(0.048, 0.042, sd) * 0.9);
  if (night > 0.5) col -= vec3(0.16, 0.15, 0.13) * smoothstep(0.045, 0.03, sd) * smoothstep(0.35, 0.7, noiset(cv * 30.0, ivec2(0))) * night; // the moon's seas
  // long clouds, lit from under
  if (low < 0.5) {
    float n = fbmr(vec2(cv.x * 1.7 - t * 0.0035, cv.y * 8.5));
    float n2 = fbmr(vec2(cv.x * 1.7 - t * 0.0035, cv.y * 8.5 - 0.35));
    float c = smoothstep(0.47, 0.72, n) * smoothstep(0.44, 0.62, cv.y);
    vec3 under = u_horizon * 1.25 + u_sunCol * 0.42 * exp(-sd * 2.6);
    col = mix(col, mix(u_skyMid * 0.72, under, clamp(0.45 + (n - n2) * 4.0, 0.0, 1.0)), c * (0.62 - 0.36 * night));
  }
  // three folds of hill, each a little less lost in the haze than the one behind it
  vec3 hz = mix(u_horizon, u_skyMid, 0.25);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float hill = 0.5 - 0.075 * fi + (0.06 - 0.012 * fi) * sin(cv.x * (3.6 + fi * 1.7) + 1.3 + fi * 2.1) + 0.02 * sin(cv.x * (11.0 + fi * 5.0) + fi);
    if (low < 0.5) hill += 0.012 * noiset(vec2(cv.x * 60.0, fi * 9.0), ivec2(0));
    if (cv.y > hill + 0.004) continue;
    vec3 g = mix(vec3(0.2, 0.24, 0.17), vec3(0.3, 0.24, 0.17), u_poT.y) * (0.75 + 0.35 * noiset(cv * vec2(50.0, 80.0), ivec2(0)));
    g *= mix(vec3(0.7), u_sunCol, 0.5) * (1.0 - 0.86 * night);
    g = mix(g, hz * (0.95 - 0.35 * night), 0.72 - 0.21 * fi) + u_sunCol * 0.1 * smoothstep(0.02, 0.0, hill - cv.y) * (1.0 - night * 0.7);
    if (i > 0) { // houses up the slope
      vec2 q = vec2(cv.x * (30.0 - 6.0 * fi), cv.y * (46.0 - 10.0 * fi));
      q.x += 0.5 * mod(floor(q.y), 2.0);
      vec2 id = floor(q), f = fract(q);
      float h = hash21(id + fi * 31.0);
      if (h > 0.42 && cv.y < hill - 0.018) {
        float hw = 0.22 + 0.16 * fract(h * 17.0);
        float roof = 0.62 - abs(f.x - 0.5) * 0.35;
        if (abs(f.x - 0.5) < hw && f.y > 0.18 && f.y < roof) {
          vec3 w = mix(vec3(0.9, 0.8, 0.66), vec3(0.72, 0.55, 0.45), fract(h * 7.0)) * mix(vec3(0.6), u_sunCol, 0.5) * (0.95 - 0.8 * night);
          if (f.y > roof - 0.14) w = vec3(0.58, 0.27, 0.17) * (0.95 - 0.75 * night);
          g = mix(g, mix(w, hz, 0.42 - 0.14 * fi), 0.85);
        }
        vec2 lw = vec2(abs(f.x - 0.5) - 0.08, f.y - 0.34);
        float on = step(0.62, fract(h * 41.0));
        g += vec3(1.0, 0.7, 0.36) * on * night * (exp(-dot(lw, lw) * 90.0) * 0.8 + exp(-length(f - vec2(0.5, 0.34)) * 7.0) * 0.12);
      }
    }
    col = mix(col, g, smoothstep(hill + 0.002, hill - 0.002, cv.y));
  }
  // the town: a slim tower, then two rows of roofs
  float tw = max(smoothstep(0.004, -0.001, poRect(cv, vec2(0.64, 0.3), vec2(0.021, 0.21))), smoothstep(0.004, -0.001, max(poRect(cv, vec2(0.64, 0.545), vec2(0.03, 0.035)), (cv.y - 0.51) + abs(cv.x - 0.64) * 2.4 - 0.066)));
  if (tw > 0.0) {
    vec3 tc = vec3(0.8, 0.7, 0.57) * mix(vec3(0.6), u_sunCol, 0.5) * (0.5 + 0.4 * smoothstep(-0.02, 0.02, (cv.x - 0.64) * (u_poT.x > 0.5 ? -1.0 : 1.0))) * (1.0 - 0.78 * night);
    if (cv.y > 0.51) tc = vec3(0.34, 0.42, 0.4) * (0.8 - 0.6 * night);
    tc = mix(tc, mix(vec3(0.1), vec3(1.0, 0.72, 0.38), night), smoothstep(0.004, 0.0, poRect(cv, vec2(0.64, 0.462), vec2(0.008, 0.02))));
    col = mix(col, mix(tc, hz, 0.2), tw);
  }
  vec4 a = poRow(cv, 8.0, 3.0, 0.17, 0.3, night, hz, 0.26, low, 0.003);
  col = mix(col, a.rgb, a.a);
  // chimney smoke, leaning with the breeze
  if (low < 0.5) {
    float sy = (cv.y - 0.2) / 0.3;
    if (sy > 0.0 && sy < 1.0) {
      float cx = 0.335 + 0.1 * sy * sy + 0.018 * sin(sy * 7.0 - t * 0.5) * sy;
      col = mix(col, hz * 1.1, smoothstep(0.012 + 0.05 * sy, 0.0, abs(cv.x - cx)) * (1.0 - sy) * 0.42 * (0.6 + 0.6 * noiset(vec2(cv.x * 30.0, cv.y * 20.0 - t * 0.35), ivec2(0))));
    }
  }
  if (poEv(3.0)) { // up over the roofs on a string, dancing, and then the string lets go
    float et = u_evE.y;
    float up = smoothstep(0.0, 13.0, et), off = smoothstep(46.0, 60.0, et);
    vec2 S = vec2(0.69, 1.0);
    vec2 kp = vec2(0.36 + 0.09 * sin(et * 0.43) + 0.03 * sin(et * 1.1) + 0.5 * off * off, 0.25 + 0.47 * up + 0.035 * sin(et * 0.71 + 1.0) + 0.45 * off * off);
    vec2 g = (cv - kp) * S;
    float an = 0.35 * sin(et * 0.8) - 0.25;
    vec2 l = rot2(an) * g;
    float st = 1e3;
    if (off < 0.02) st = evBend(cv * S, kp * S, vec2(0.34, 0.36) * S, vec2(0.24, 0.24) * S) - 0.0008;
    col = mix(col, vec3(0.9, 0.86, 0.78) * (0.4 + 0.6 * (1.0 - night)), poFill(st, 0.002) * 0.55 * u_evE.w);
    vec2 tl = l + vec2(0.0, 0.045);
    if (tl.y < 0.004 && tl.y > -0.1) { // its tail, with bows
      float x = tl.x - 0.009 * sin(tl.y * 70.0 + et * 4.0) * smoothstep(0.0, -0.03, tl.y);
      col = mix(col, vec3(0.85, 0.3, 0.2), poFill(min(abs(x) - 0.0009, max(abs(abs(x) - 0.005) - 0.004, abs(fract(tl.y * 36.0) - 0.5) / 36.0 - 0.0028)), 0.002) * u_evE.w);
    }
    float kd = abs(l.x) / 0.03 + abs(l.y - 0.008) / (l.y > 0.008 ? 0.034 : 0.054) - 1.0;
    vec3 kc = (l.x * (l.y - 0.008) > 0.0) ? vec3(0.94, 0.7, 0.2) : vec3(0.84, 0.25, 0.18);
    kc *= mix(vec3(0.75), u_sunCol, 0.4) * (0.95 + 0.25 * step(0.0, l.x));
    col = mix(col, kc, poFill(kd * 0.022, 0.0025) * u_evE.w);
  }
  vec4 b = poRow(cv + vec2(0.05, 0.0), 4.6, 11.0, 0.05, 0.17, night, hz, 0.08, low, 0.003);
  col = mix(col, b.rgb, b.a);
  // three birds, morning and evening
  float bd = (u_poT.x + u_poT.y) * (1.0 - u_poS.w);
  if (bd > 0.05 && low < 0.5) {
    float ft = fract(t / 95.0);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 p = cv - vec2(-0.15 + 1.4 * ft - 0.05 * fi, 0.73 + 0.03 * sin(ft * 9.0 + fi) - 0.026 * abs(fi - 1.0));
      p.x *= 0.69;
      float flap = 0.35 + 0.3 * sin(t * 5.2 + fi * 1.9);
      col = mix(col, vec3(0.12, 0.1, 0.12), poFill(max(abs(p.y - abs(p.x) * flap) - 0.0016, abs(p.x) - 0.013), 0.003) * bd * 0.8);
    }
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

// The shadow of something standing on the floor, thrown toward you by light from the window. q: a floor point;
// foot: where the thing meets the floor on screen; r: its front, as x0 y0 x1 y1 on screen.
float poCast(vec2 q, float foot, vec4 r, vec2 sun) {
  float Z = 1.0 / max(PO_EY - q.y, 0.05), Zb = 1.0 / (PO_EY - foot);
  float dz = Zb - Z;
  if (dz <= 0.0) return 0.0;
  vec2 w = vec2(PO_VX + ((q.x - PO_VX) * Z - dz * sun.y) / Zb, foot + dz * sun.x / Zb);
  float soft = 0.002 + dz * 0.016;
  return smoothstep(soft, -soft, poRect(w, (r.xy + r.zw) * 0.5, (r.zw - r.xy) * 0.5));
}
// The same from the lamp, a point: L is its place on the floor plan (X, Z) and its height.
float poCastLamp(vec2 q, float foot, vec4 r, vec3 L) {
  float Z = 1.0 / max(PO_EY - q.y, 0.05), Zb = 1.0 / (PO_EY - foot);
  float s = (Zb - Z) / (L.y - Z);
  if (s <= 0.0 || s >= 1.0) return 0.0;
  float X = (q.x - PO_VX) * Z;
  vec2 w = vec2(PO_VX + (X + s * (L.x - X)) / Zb, foot + s * L.z / Zb);
  float soft = 0.003 + s * 0.02;
  return smoothstep(soft, -soft, poRect(w, (r.xy + r.zw) * 0.5, (r.zw - r.xy) * 0.5));
}

// Window light reaching floor point q (screen coords treated as on the floor).
float poBeam(vec2 q, float px, float low, float t) {
  float Z = 1.0 / max(PO_EY - q.y, 0.05);
  float Zw = 1.0 / (PO_EY - PO_FY);
  float dz = Zw - Z;
  if (dz <= 0.0) return 0.0;
  float X = (q.x - PO_VX) * Z;
  vec2 wq = vec2(PO_VX + (X - dz * u_poS.y) / Zw, PO_FY + dz * u_poS.x / Zw);
  float soft = 0.003 + dz * 0.006;
  vec2 gc = (PO_GL.xy + PO_GL.zw) * 0.5, gh = (PO_GL.zw - PO_GL.xy) * 0.5;
  float m = smoothstep(soft, -soft, poRect(wq, gc, gh));
  if (m <= 0.0) return 0.0;
  m *= smoothstep(0.004, 0.004 + soft, abs(wq.x - PO_MUL.x)) * smoothstep(0.004, 0.004 + soft, abs(wq.y - PO_MUL.y));
  if (low < 0.5) m *= 1.0 - 0.8 * poLeaf(wq, 0.0025 + dz * 0.0012, t).x;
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
// Things that happen now and then (visuals/sceneEvents.ts deals them; u_evE.x is which):
// 1 the cat and the open box, 2 the movers go down the hall and out, 3 a neighbour's kite, 4 a moth at the lamp,
// 5 a card under the door, 6 (very rare) the diplomatic courier.
// --------------------------------------------------------------------------

// How far the door stands open, 0..1.
float poDoor() {
  float et = u_evE.y, o = 0.0;
  if (poEv(2.0)) o = smoothstep(1.0, 3.6, et) * (1.0 - smoothstep(27.0, 30.0, et));
  if (poEv(6.0)) o = smoothstep(1.0, 3.2, et) * (1.0 - smoothstep(47.0, 50.0, et));
  return o * u_evE.w;
}

// The moth's place: in out of the dark, round and round the shade, now and then a rest on it.
vec2 poMoth() {
  float et = u_evE.y;
  vec2 L = vec2(0.205, 0.418);
  float a = et * 1.9 + 0.8 * sin(et * 0.7);
  vec2 o = vec2(0.062 * cos(a) + 0.012 * sin(et * 5.3), 0.03 + 0.034 * sin(a * 1.3) + 0.008 * sin(et * 6.7));
  float rest = smoothstep(21.0, 23.0, et) * (1.0 - smoothstep(29.0, 30.0, et));
  o = mix(o, vec2(0.012, 0.0), rest);
  float come = 1.0 - smoothstep(0.0, 6.0, et), go = smoothstep(38.0, 46.0, et);
  return L + o + vec2(-0.26, 0.22) * come + vec2(0.3, 0.32) * go;
}

// A mover seen from behind, wheeling three boxes away on a hand truck. p: feet at y 0, one unit tall.
vec4 poMover(vec2 p, float walk, float aa) {
  vec4 o = vec4(0.0);
  #define poPut(col, d) { float m_ = aaFill(d, aa); o = vec4(mix(o.rgb, col, m_), max(o.a, m_)); }
  // the load goes ahead of them: it shows on both sides and over the shoulder
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 bx = p - vec2(0.03 + 0.014 * sin(fi * 3.0), 0.21 + 0.27 * fi + (i == 2 ? 0.006 * sin(walk * 2.0) : 0.0));
    vec3 c = poCard(fract(fi * 0.37 + 0.2)) * (0.75 + 0.35 * smoothstep(-0.12, 0.12, bx.y));
    c = mix(c, vec3(0.85, 0.74, 0.52), step(abs(bx.x), 0.02) * step(0.06, bx.y));
    poPut(c * 0.55, poRect(bx, vec2(0.0), vec2(0.242 - 0.012 * fi, 0.134)));
    poPut(c, poRect(bx, vec2(0.0), vec2(0.236 - 0.012 * fi, 0.128)));
  }
  poPut(vec3(0.07), poRect(vec2(abs(p.x - 0.03) - 0.17, p.y), vec2(0.0, 0.05), vec2(0.022, 0.05)));                // its wheels
  poPut(vec3(0.62, 0.16, 0.1), poRect(vec2(abs(p.x - 0.03) - 0.14, p.y), vec2(0.0, 0.37), vec2(0.011, 0.33)));   // and rails
  vec2 b = p - vec2(0.008 * sin(walk), 0.012 * abs(sin(walk)));
  for (int i = 0; i < 2; i++) { // legs: one foot lifts, then the other
    float s = i == 0 ? -1.0 : 1.0, up = max(0.0, s * sin(walk));
    vec2 ft = vec2(s * 0.062, 0.035 + 0.07 * up);
    poPut(vec3(0.12, 0.16, 0.24) * (1.05 - 0.3 * up), sdSeg2(b, vec2(s * 0.055, 0.46), ft + vec2(0.0, 0.03)) - 0.056);
    poPut(vec3(0.1, 0.07, 0.05), sdSeg2(p, ft - vec2(0.012, 0.0), ft + vec2(0.012, 0.0)) - 0.034);
  }
  vec3 blue = vec3(0.17, 0.24, 0.36);
  for (int i = 0; i < 2; i++) { // arms, out to the handles
    float s = i == 0 ? -1.0 : 1.0;
    poPut(blue * 0.85, min(sdSeg2(b, vec2(s * 0.12, 0.76), vec2(s * 0.185, 0.6)), sdSeg2(b, vec2(s * 0.185, 0.6), vec2(s * 0.15, 0.56))) - 0.036);
  }
  poPut(blue, sdRBox2(b - vec2(0.0, 0.64), vec2(0.128 + 0.02 * smoothstep(0.5, 0.8, b.y), 0.19), 0.07));
  poPut(blue * 0.7, sdSeg2(b, vec2(-0.1, 0.47), vec2(0.1, 0.47)) - 0.012);                                       // the belt
  poPut(vec3(0.55, 0.38, 0.28), min(length(b - vec2(0.0, 0.915)) - 0.066, sdSeg2(b, vec2(0.0, 0.82), vec2(0.0, 0.87)) - 0.036));
  poPut(vec3(0.6, 0.22, 0.14), max(length(b - vec2(0.0, 0.93)) - 0.073, 0.925 - b.y));                           // the cap
  return o;
}

// The hall beyond the door: it runs straight back, away from the window's wall, to the front door, which stands
// open. Lit, papered, busy. Everything in it is the doorway drawn smaller about the point PV: k 1 here, HK at the end.
vec3 poHall(vec2 q, float et, float px) {
  const float HK = 0.44;
  const vec2 PV = vec2(0.297, PO_EY);
  vec2 r = q - PV;
  float up = r.y > 0.0 ? r.y / 0.19 : r.y / (PO_FY - PV.y);   // how far out toward the ceiling or the floor, 1 at the doorway
  float side = r.x > 0.0 ? r.x / 0.128 : r.x / -0.052;      // and toward either wall
  float k = max(max(up, side), HK);                            // the depth of what is seen here
  float lampD = length((q - vec2(0.297, 0.75)) * vec2(1.0, 1.3));
  float glow = 0.5 + 0.5 * exp(-lampD * 5.0);
  float y0 = PV.y + r.y / k;                                   // the height it would have at the doorway
  vec3 c = vec3(0.7, 0.52, 0.34) * (side > up ? 0.86 + 0.22 * (k - HK) : 0.92);
  c *= 1.0 - 0.08 * step(0.5, fract((side > up ? 1.0 / k : q.x / HK * 3.0) * 9.0)) * step(0.47, y0);
  float ln = side > up || k <= HK ? 1.0 : 0.0;
  c = mix(c, vec3(0.5, 0.42, 0.33), poFill(abs(y0 - 0.47) - 0.005, px * 1.5) * ln);
  if (up > side && k > HK) {
    if (r.y < 0.0) c = vec3(0.36, 0.22, 0.13) * (0.75 + 0.5 * smoothstep(1.0, HK, k)) * (1.0 - 0.12 * step(0.86, fract(r.x / k * 60.0)));
    else c = vec3(0.72, 0.62, 0.48);
  }
  c *= glow * 1.25;
  if (k <= HK) {
    // the front door, open on the street
    vec2 e = r / HK;
    float fr = poRect(e, vec2(0.02, -0.09), vec2(0.056, 0.23));
    c = mix(c, vec3(0.8, 0.74, 0.64) * glow, poFill(fr - 0.009, px * 2.0));
    vec3 out3 = mix(u_horizon, u_skyMid, smoothstep(-0.12, 0.14, e.y)) * 1.1 + 0.02;             // the same evening as in the window
    out3 = mix(out3, out3 * vec3(0.62, 0.58, 0.56), step(e.y, -0.2));                       // the path outside
    c = mix(c, out3, poFill(fr, px * 2.0));
  }
  c += vec3(1.0, 0.75, 0.45) * exp(-lampD * 30.0);
  if (poEv(2.0)) {
    // out of the room on the right, then down the hall and out of the front door
    float turn = smoothstep(5.0, 8.5, et), go = clamp((et - 7.0) / 13.0, 0.0, 1.0);
    float mk = 1.0 / mix(1.0 / 0.93, 1.0 / 0.36, go);        // even steps along the hall
    vec2 f = PV + vec2(mix(0.2, mix(0.014, 0.02, go), turn), PO_FY - PV.y) * mk;
    float h = 0.4 * mk;
    vec4 m = poMover((q - f) / h, et * 5.2, px / h);
    // past the front door only what the doorway leaves in view
    float seen = mk > HK ? 1.0 : poFill(poRect(r / HK, vec2(0.02, -0.09), vec2(0.056, 0.23)), px * 2.0) * smoothstep(20.0, 18.6, et);
    c = mix(c, m.rgb * vec3(0.95, 0.78, 0.6) * (0.5 + 0.45 * glow), m.a * seen);
  }
  return c;
}

// The cat. Walking left: p feet at y 0, one unit to the ears.
vec4 poCatWalk(vec2 p, float walk, float leap, float aa) {
  vec2 w = rot2(-0.5 * leap) * (p - vec2(0.0, 0.3)) + vec2(0.0, 0.3 - 0.012 * sin(walk * 2.0));
  float d = sdSeg2(w, vec2(-0.24, 0.47), vec2(0.26, 0.45)) - 0.125;
  d = min(d, sdSeg2(w, vec2(-0.3, 0.52), vec2(-0.47, 0.66)) - 0.075);
  vec2 h = vec2(-0.52, 0.68);
  d = min(d, evEll(w - h, vec2(0.12, 0.1)));
  d = min(d, min(evTri(w, h + vec2(-0.08, 0.05), h + vec2(-0.01, 0.08), h + vec2(-0.06, 0.18)), evTri(w, h + vec2(0.01, 0.08), h + vec2(0.1, 0.04), h + vec2(0.08, 0.18))));
  for (int i = 0; i < 4; i++) {
    float fi = float(i), ph = walk + fi * 1.5708 + (i > 1 ? 0.8 : 0.0);
    float a = mix(0.09 * sin(ph), i < 2 ? -0.2 : 0.2, leap);
    vec2 hip = vec2(i < 2 ? -0.26 : 0.27, 0.4);
    vec2 paw = vec2(hip.x + a + (mod(fi, 2.0) - 0.5) * 0.05, 0.03 + (1.0 - leap) * max(0.0, 0.05 * cos(ph)));
    vec2 kn = mix(hip, paw, 0.5) + vec2(i < 2 ? -0.005 : 0.035, 0.0);
    d = min(d, min(sdSeg2(w, hip, kn) - 0.05, sdSeg2(w, kn, paw) - 0.036));
  }
  d = min(d, evBend(w, vec2(0.34, 0.5), vec2(0.72, 0.5), vec2(0.6 + 0.05 * sin(walk * 0.4), 1.0)) - 0.036);
  vec3 c = vec3(0.4, 0.37, 0.35) * (0.62 + 0.55 * smoothstep(0.3, 0.6, w.y));
  c *= 1.0 - 0.38 * smoothstep(0.2, 0.7, sin(w.x * 42.0 + 3.0 * w.y)) * smoothstep(0.36, 0.5, w.y);
  c = mix(c, vec3(0.72, 0.69, 0.64), smoothstep(0.1, 0.04, w.y) * 0.8);                       // white socks
  c = mix(c, vec3(0.1, 0.09, 0.05), aaFill(length(w - h - vec2(-0.055, 0.012)) - 0.014, aa));
  return vec4(c, aaFill(d, aa));
}
// And sitting in a box, looking out of it. p: the middle of its face.
vec4 poCatFace(vec2 p, float et, float aa) {
  float tw = 0.02 * smoothstep(0.96, 1.0, sin(et * 0.9));
  float look = 0.25 * (smoothstep(26.0, 27.0, et) - 2.0 * smoothstep(34.0, 35.2, et) + smoothstep(42.0, 43.0, et));
  float d = evEll(p, vec2(1.0, 0.82));
  d = min(d, min(evTri(p, vec2(-0.93, 0.2), vec2(-0.2, 0.72), vec2(-0.82 - tw, 1.42)), evTri(p, vec2(0.2, 0.72), vec2(0.93, 0.2), vec2(0.82, 1.42))));
  d = min(d, evEll(p - vec2(0.0, -1.3), vec2(1.15, 1.1)));                                   // shoulders, seen only on a closed lid
  vec3 c = vec3(0.42, 0.39, 0.37) * (0.7 + 0.35 * smoothstep(-0.8, 0.8, p.y));
  c *= 1.0 - 0.4 * smoothstep(0.35, 0.75, sin(abs(p.x) * 13.0)) * smoothstep(0.2, 0.5, p.y) * step(p.y, 0.8) ; // the tabby M
  float ear = min(evTri(p, vec2(-0.76, 0.5), vec2(-0.42, 0.7), vec2(-0.74, 1.16)), evTri(p, vec2(0.42, 0.7), vec2(0.76, 0.5), vec2(0.74, 1.16)));
  c = mix(c, vec3(0.6, 0.4, 0.36), aaFill(ear, aa));
  c = mix(c, vec3(0.78, 0.75, 0.7), aaFill(evEll(p - vec2(0.0, -0.38), vec2(0.48, 0.32)), aa * 3.0));
  float bl = 1.0 - smoothstep(0.14, 0.0, abs(fract(et / 6.1 + 0.2) - 0.5) * 6.1);
  vec2 e = vec2(abs(p.x) - 0.43, p.y - 0.06);
  float eye = evEll(e, vec2(0.21, 0.2 * bl + 0.018));
  vec3 iris = mix(vec3(0.74, 0.78, 0.26), vec3(0.03), aaFill(evEll(vec2(p.x - sign(p.x) * 0.43 - look * 0.3, e.y), vec2(0.075, 0.17)), aa));
  c = mix(c, vec3(0.09, 0.07, 0.06), aaFill(eye - 0.045, aa));
  c = mix(c, iris, aaFill(eye, aa));
  c += vec3(0.7) * aaFill(length(e - vec2(-0.05, 0.08)) - 0.03, aa) * step(0.5, bl);
  c = mix(c, vec3(0.62, 0.32, 0.3), aaFill(evTri(p, vec2(-0.1, -0.2), vec2(0.1, -0.2), vec2(0.0, -0.31)), aa));
  c = mix(c, vec3(0.2, 0.15, 0.14), aaFill(min(sdSeg2(vec2(abs(p.x), p.y), vec2(0.0, -0.31), vec2(0.0, -0.4)), sdSeg2(vec2(abs(p.x), p.y), vec2(0.0, -0.4), vec2(0.15, -0.47))) - 0.012, aa));
  float a = aaFill(d, aa);
  return vec4(c, a);
}

// The diplomatic courier: hood, cloak, the pouch with its seal. p: feet at y 0, one unit tall.
vec4 poCourier(vec2 p, float et, float walk, float moving, float aa) {
  vec4 o = vec4(0.0);
  float bob = 0.008 * abs(sin(walk)) * moving;
  float down = smoothstep(13.0, 14.5, et) * (1.0 - smoothstep(24.0, 25.0, et));       // reading the number on the box
  float no = 0.018 * sin((et - 20.0) * 5.0) * smoothstep(20.0, 20.4, et) * (1.0 - smoothstep(23.2, 23.8, et)); // not his
  float sal = smoothstep(29.0, 30.0, et) * (1.0 - smoothstep(34.0, 35.0, et));
  vec3 blue = vec3(0.13, 0.23, 0.42), skin = vec3(0.56, 0.38, 0.27);
  for (int i = 0; i < 2; i++) {
    float a = sin(walk + float(i) * 3.14159) * moving;
    vec2 f = vec2((i == 0 ? -0.055 : 0.055) + 0.03 * a, 0.03 + 0.025 * max(0.0, a));
    poPut(vec3(0.09, 0.06, 0.045), sdRBox2(p - f, vec2(0.045, 0.03), 0.018));
  }
  vec2 b = p - vec2(0.0, bob);
  float hem = 0.125 + 0.055 * smoothstep(0.55, 0.06, b.y) + 0.006 * sin(b.x * 50.0 + walk);
  vec3 cl = blue * (0.62 + 0.5 * smoothstep(-0.16, 0.16, b.x)) * (0.9 + 0.12 * sin(b.x * 75.0 + b.y * 6.0));
  poPut(cl, sdRBox2(b - vec2(0.0, 0.415), vec2(hem, 0.36), 0.1));
  poPut(blue * 0.35, sdSeg2(b, vec2(-0.012, 0.09), vec2(0.0, 0.7)) - 0.004);
  vec2 hd = vec2(-0.03 * down + no, 0.86 - 0.02 * down + bob);
  poPut(blue * 1.05, min(evEll(p - hd, vec2(0.115, 0.128)), evTri(p, hd + vec2(0.03, 0.1), hd + vec2(0.11, 0.0), hd + vec2(0.15, 0.09))));
  vec2 fc = p - hd - vec2(-0.012 - 0.02 * down + no * 0.6, -0.018 - 0.014 * down);
  poPut(vec3(0.03, 0.04, 0.08), evEll(fc, vec2(0.088, 0.096)));
  poPut(skin * (0.8 + 0.25 * smoothstep(-0.05, 0.05, fc.x)), evEll(fc, vec2(0.077, 0.086)));
  float bl = 1.0 - smoothstep(0.07, 0.0, abs(fract(et / 4.7) - 0.5) * 4.7);
  poPut(vec3(0.05, 0.03, 0.03), evEll(vec2(abs(fc.x + 0.008) - 0.03, fc.y - 0.006 + 0.012 * down), vec2(0.0085, 0.011 * bl * (1.0 - 0.5 * down) + 0.0014)));
  poPut(vec3(0.05, 0.03, 0.03), abs(sdSeg2(vec2(abs(fc.x + 0.008), fc.y), vec2(0.0, -0.04), vec2(0.02, -0.035))) - 0.0026);
  // the pouch, held to his side, seal outward
  vec2 pq = rot2(0.06) * (b - vec2(0.105, 0.42));
  float pouch = sdRBox2(pq, vec2(0.115, 0.088), 0.02);
  vec3 can = vec3(0.68, 0.52, 0.29) * (0.72 + 0.35 * smoothstep(-0.09, 0.09, pq.y)) * (0.93 + 0.07 * sin(pq.x * 260.0) * sin(pq.y * 260.0));
  can = mix(can, can * 0.5, aaFill(abs(pq.y - 0.04 + abs(pq.x) * 0.3) - 0.003, aa));
  can = mix(can, vec3(0.68, 0.09, 0.07), aaFill(length(pq - vec2(0.0, 0.016)) - 0.024, aa));
  can = mix(can, vec3(0.88, 0.28, 0.2), aaFill(abs(length(pq - vec2(0.0, 0.016)) - 0.014) - 0.002, aa));
  poPut(blue * 0.25, pouch - 0.005);
  poPut(can, pouch);
  poPut(blue * 1.05, min(sdSeg2(b, vec2(0.12, 0.68), vec2(0.19, 0.52)), sdSeg2(b, vec2(0.19, 0.52), vec2(0.13, 0.37))) - 0.037);
  poPut(skin, length(b - vec2(0.115, 0.36)) - 0.026);
  // the other hand: at his side, then the manifest, then a salute
  vec2 el = mix(mix(vec2(-0.19, 0.5), vec2(-0.2, 0.5), down), vec2(-0.245, 0.72), sal);
  vec2 hn = mix(mix(vec2(-0.17, 0.35), vec2(-0.14, 0.58), down), hd + vec2(-0.105, 0.035), sal);
  poPut(blue * 0.95, min(sdSeg2(b, vec2(-0.12, 0.68), el), sdSeg2(b, el, hn)) - 0.037);
  if (down > 0.01) {
    vec2 pg = rot2(-0.2) * (b - hn - vec2(0.012, 0.05));
    float pd = poRect(pg, vec2(0.0), vec2(0.05, 0.065) * down);
    poPut(mix(vec3(0.9, 0.88, 0.8), vec3(0.3, 0.32, 0.4), aaFill(abs(fract(pg.y * 42.0) - 0.5) / 42.0 - 0.003, aa) * step(abs(pg.x), 0.036)), pd);
  }
  poPut(skin, sdSeg2(b, hn, hn + vec2(0.03, 0.012) * sal) - 0.024);
  return o;
}

// --------------------------------------------------------------------------
vec3 renderPackout(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  float zoom = asp < 1.0 ? pow(max(1.0, 0.9 / asp), 0.75) : 1.0;
  vec2 q = vec2((uv.x - 0.5) * asp, uv.y - 0.5) * zoom + vec2(0.0, 0.5);
  q += u_pointer * vec2(0.006, 0.004);
  // The card comes in at the door, past the edge of a tall screen: the view turns that way while it is there.
  // Under reduced motion nothing turns, so there the view always takes in the door.
  float turn = max(0.0, 0.53 - 0.5 * asp * zoom);
  if (turn > 0.0) q.x += turn * (u_poA.x >= 2.0 ? 1.0 : poEv(5.0) ? smoothstep(0.0, 2.4, u_evE.y) * (1.0 - smoothstep(44.0, 48.0, u_evE.y)) * u_evE.w : 0.0);
  float px = zoom / u_resolution.y;
  float low = mod(u_poA.x, 2.0);
  float still = step(2.0, u_poA.x);
  float wD = u_poT.x, wG = u_poT.y, wT = u_poT.z, wM = u_poT.w;
  float t = u_time;
  float mins = u_poA.w;

  vec3 alb;            // surface colour (lit by the room)
  vec3 emi = vec3(0.0); // light of its own (the view, the lamp shade)
  float onFloor = 0.0;
  float dopen = poDoor();
  float night0 = u_sky.x;
  float worn = 0.5;
  gFlo = 0.0; gUp = 0.0; gHall = 0.0;
  vec3 hallC = vec3(0.0);

  // ---- room shell ----
  float side = max(abs(q.x) - 1.05, 0.0);
  float fy = PO_FY - side * 0.45;
  vec2 gc = (PO_GL.xy + PO_GL.zw) * 0.5, gh = (PO_GL.zw - PO_GL.xy) * 0.5;
  if (q.y >= fy) {
    alb = vec3(0.8, 0.76, 0.69);
    if (side > 0.0) alb *= 0.82;
    if (low < 0.5) {
      // painted plaster: the roller's stipple, and old patches that took the paint differently
      alb *= 0.965 + 0.045 * noiset(q * 210.0, ivec2(0)) + 0.05 * (noiset(q * 5.0 + 3.0, ivec2(0)) - 0.5);
      // a hairline crack from the window's corner
      float ck = q.x - 0.19 - 0.012 * sin(q.y * 60.0) - (q.y - 0.89) * 0.5 - 0.004 * noiset(q * 90.0, ivec2(0));
      alb *= 1.0 - 0.2 * poFill(abs(ck) - 0.0006, px) * smoothstep(0.885, 0.9, q.y) * smoothstep(0.96, 0.93, q.y);
    }
    // skirting board: a moulded top edge that catches the light, and its shadow line
    float sy = q.y - fy;
    if (sy < 0.034) {
      vec3 sk = vec3(0.86, 0.85, 0.82) * (0.84 + 0.16 * smoothstep(0.0, 0.02, sy));
      sk *= 1.0 - 0.22 * poFill(abs(sy - 0.0215) - 0.0008, px);
      sk += 0.08 * smoothstep(0.0022, 0.0, abs(sy - 0.0262));
      alb = mix(alb * (1.0 - 0.3 * smoothstep(0.034, 0.028, sy)), sk, poFill(sy - 0.028, px));
      alb *= 1.0 - 0.45 * smoothstep(0.005, 0.0, sy);
    }
    // the cornice, and the ceiling above it on tall screens
    if (q.y > 0.945) {
      float cy = q.y - 0.96;
      if (cy > 0.0) {
        alb = vec3(0.88, 0.86, 0.82) * (0.8 + 0.2 * sin(clamp(cy / 0.03, 0.0, 1.0) * 3.14));
        alb *= 1.0 - 0.25 * (poFill(abs(cy - 0.006) - 0.0008, px) + poFill(abs(cy - 0.026) - 0.0008, px));
        if (cy > 0.034) alb = vec3(0.74, 0.72, 0.68) * (1.0 - 0.25 * smoothstep(0.03, 0.0, cy - 0.034));
      } else alb *= 1.0 - 0.28 * smoothstep(-0.015, 0.0, cy);
    }
    // paler rectangles where the pictures hung, each with its nail
    vec2 rc[3] = vec2[3](vec2(-0.49, 0.73), vec2(-0.26, 0.75), vec2(0.61, 0.62));
    vec2 rh[3] = vec2[3](vec2(0.09, 0.07), vec2(0.04, 0.05), vec2(0.09, 0.1));
    for (int i = 0; i < 3; i++) {
      if (q.y < 0.5) break;
      float d = poRect(q, rc[i], rh[i]);
      if (d < 0.01) {
        // years of dust stopped at the frame: a cleaner patch with a grey line round it
        alb = mix(alb, alb * 1.08 + 0.02, poFill(d, px * 2.0));
        alb *= 1.0 - 0.1 * smoothstep(0.007, 0.0, abs(d - 0.001)) * (0.6 + 0.8 * noiset(q * 40.0, ivec2(0)));
        vec2 nl = q - rc[i] - vec2(0.0, rh[i].y - 0.012);
        alb *= 1.0 - 0.3 * poFill(sdSeg2(nl, vec2(0.0), vec2(0.004, -0.012)) - 0.0012, px * 2.0); // the nail and its shadow
        alb = mix(alb, vec3(0.3, 0.28, 0.26), poFill(length(nl) - 0.0022, px));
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
        pic *= 1.0 - 0.25 * step(-0.012, d) * smoothstep(0.004, -0.004, lp.x + lp.y * 0.6) * step(d, -0.005);
        pic += vec3(0.1) * smoothstep(0.12, 0.0, abs(lp.x + lp.y * 0.5 + 0.3)) * step(d, -0.012); // the glass
        alb = mix(alb, pic, poFill(d, px) * wD);
      } else if (d < 0.03) alb *= 1.0 - 0.3 * wD * smoothstep(0.022, 0.0, poRect(q, rc[2] + vec2(0.006, -0.009), rh[2]));
    }
    // the split-unit air conditioner every post house has, its light on
    vec2 ac = q - vec2(0.62, 0.862);
    if (abs(ac.x) < 0.14 && abs(ac.y) < 0.07) {
      alb *= 1.0 - 0.3 * smoothstep(0.03, 0.0, poRect(ac, vec2(0.004, -0.012), vec2(0.105, 0.028)));
      float bd = sdRBox2(ac, vec2(0.108, 0.03), 0.009);
      vec3 c = vec3(0.86, 0.86, 0.84) * (0.8 + 0.26 * smoothstep(-0.03, 0.03, ac.y));
      c *= 1.0 - 0.5 * poFill(abs(ac.y + 0.0175) - 0.0045, px) * step(abs(ac.x), 0.095); // the louvre, shut
      c = mix(c, vec3(0.8, 0.8, 0.78), poFill(abs(ac.y + 0.0175) - 0.0016, px) * step(abs(ac.x), 0.093));
      c *= 1.0 - 0.16 * poFill(abs(ac.y - 0.004) - 0.0005, px);
      alb = mix(alb, c, poFill(bd, px));
      emi += vec3(0.25, 0.95, 0.5) * (poFill(length(ac - vec2(0.09, -0.006)) - 0.0014, px) * 0.8 + 0.12 * exp(-length(ac - vec2(0.09, -0.006)) * 230.0));
    }
    // a light switch by the door, a socket low down and the hole the television cable left
    vec2 sw = q - vec2(0.212, 0.545);
    if (abs(sw.x) < 0.02 && abs(sw.y) < 0.03) {
      float p = sdRBox2(sw, vec2(0.0095, 0.0145), 0.002);
      alb *= 1.0 - 0.25 * smoothstep(0.004, 0.0, sdRBox2(sw + vec2(-0.001, 0.0016), vec2(0.0095, 0.0145), 0.002));
      alb = mix(alb, vec3(0.88, 0.87, 0.83) * (0.95 + 0.08 * step(0.0, sw.y)) * (1.0 - 0.3 * poFill(abs(poRect(sw, vec2(0.0), vec2(0.0045, 0.008))) - 0.0005, px)), poFill(p, px));
    }
    vec2 so = q - vec2(0.478, 0.365);
    if (abs(so.x) < 0.03 && abs(so.y) < 0.03) {
      float p = sdRBox2(so, vec2(0.014, 0.011), 0.002);
      vec3 c = vec3(0.86, 0.85, 0.81);
      c = mix(c, vec3(0.1), poFill(length(vec2(abs(so.x) - 0.0045, so.y)) - 0.0015, px));
      alb = mix(alb * (1.0 - 0.25 * smoothstep(0.004, 0.0, p)), c, poFill(p, px));
    }
  } else {
    // floorboards in perspective: grain, knots, a bevel on every board, the varnish worn where people walked
    float Z = 1.0 / max(PO_EY - q.y, 0.05);
    float X = (q.x - PO_VX) * Z;
    float bi = floor(X / 0.26);
    float bh = hash11(bi * 1.7 + 0.3);
    float zj = Z * 1.1 + bh * 3.0;
    float bj = floor(zj);
    float v = hash11(bi * 3.1 + bj * 7.7);
    alb = mix(vec3(0.4, 0.25, 0.145), vec3(0.54, 0.36, 0.21), v);
    float sx = (fract(X / 0.26 + 0.5) - 0.5) * 0.26 / Z;      // across the nearest seam, on screen
    if (low < 0.5) {
      vec2 gp = vec2(X * 44.0 + v * 57.0, Z * 2.6 + v * 31.0);
      float warp = noiset(gp * vec2(0.25, 1.0), ivec2(0));
      float gr = noiset(vec2(gp.x + warp * 5.0, gp.y * 0.7), ivec2(0));
      float fine = noiset(vec2(X * 260.0 + v * 9.0, Z * 9.0), ivec2(0));
      alb *= 0.76 + 0.34 * gr + 0.14 * fine * smoothstep(3.4, 1.6, Z);
      float kn = length((vec2(fract(X / 0.26) - 0.5, fract(zj) - 0.3 - 0.4 * v)) * vec2(0.26, 0.9)) ;
      if (v > 0.72) alb *= 1.0 - 0.45 * smoothstep(0.03, 0.006, kn) - 0.12 * smoothstep(0.012, 0.0, abs(fract(kn * 26.0) - 0.5) * 0.1) * smoothstep(0.1, 0.02, kn);
      worn = noiset(vec2(X * 1.6, Z * 1.6) + 5.0, ivec2(0));
    }
    float seamZ = abs(fract(zj) - 0.5) * 2.0;
    float end = smoothstep(0.985, 1.0, seamZ);
    alb *= 1.0 - 0.6 * poFill(abs(sx) - 0.0006, px) - 0.5 * end;
    alb += vec3(0.1, 0.075, 0.05) * smoothstep(0.0026, 0.0008, abs(sx - 0.0016)) * (1.0 - end); // the bevel's lit edge
    if (side > 0.0) alb *= 0.85;
    onFloor = 1.0;
    gFlo = 1.0 - 0.7 * max(poFill(abs(sx) - 0.0008, px), end);
    gUp = 1.0;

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
        rug *= 0.86 + 0.2 * noiset(rw * vec2(120.0, 60.0), ivec2(0)) + 0.06 * sin(rw.y * 260.0);
        poPaintUp(alb, rug, poFill(d * (1.0 / Z), px) * wD);
        // a fringe at either end
        float fr = step(0.7, abs(rw.x + 0.2)) * step(abs(rw.x + 0.2), 0.722) * step(abs(rw.y - 2.45), 0.36) * step(0.45, fract(rw.y * 34.0));
        poPaintUp(alb, vec3(0.74, 0.67, 0.55), fr * wD * 0.8);
      }
    }
    // contact shadows of whatever stands on the floor
    float sh = 0.0;
    if (q.y > 0.02) {
      float stackVis = wD + wG + wT * 0.4;
      if (q.x < 0.0) sh += max((stackVis - wD) * smoothstep(0.03, 0.0, poRect(q, vec2(-0.4, 0.292), vec2(0.29, 0.004))), (wD + wT) * smoothstep(0.03, 0.0, poRect(q, vec2(-0.188, 0.292), vec2(0.066, 0.004))));
      if (abs(q.x) < 0.14) sh += smoothstep(0.025, 0.0, poRect(q, vec2(0.004, 0.155), vec2(0.08, 0.005)));
      if (q.x > 0.08 && q.x < 0.28) sh += (1.0 - wM) * smoothstep(0.02, 0.0, poRect(q, vec2(0.18, 0.14), vec2(0.056, 0.004)));
      if (q.x > 0.23 && q.x < 0.44) sh += (1.0 - wD) * smoothstep(0.025, 0.0, poRect(q, vec2(0.33, 0.205), vec2(0.062, 0.004)));
      if (q.x > 0.44 && q.x < 0.66) sh += (1.0 - wM) * smoothstep(0.025, 0.0, poRect(q, vec2(0.55, 0.222), vec2(0.066, 0.004)));
      if (q.x > 0.7) sh += 0.8 * smoothstep(0.02, 0.0, poRect(q, vec2(0.772, 0.222), vec2(0.034, 0.003)));
      // and a wider, softer one spreading from the window behind them
      float wide = 0.0;
      wide += smoothstep(0.075, 0.0, poRect(q, vec2(0.0, 0.125), vec2(0.075, 0.02)));
      wide += (1.0 - wM) * smoothstep(0.05, 0.0, poRect(q, vec2(0.182, 0.115), vec2(0.05, 0.014)));
      wide += (1.0 - wD) * smoothstep(0.06, 0.0, poRect(q, vec2(0.34, 0.18), vec2(0.055, 0.014)));
      wide += (1.0 - wM) * smoothstep(0.05, 0.0, poRect(q, vec2(0.565, 0.2), vec2(0.06, 0.01)));
      wide += wG * smoothstep(0.05, 0.0, poRect(q, vec2(-0.4, 0.28), vec2(0.28, 0.004)));
      alb *= 1.0 - 0.6 * clamp(sh, 0.0, 1.0);
      alb *= 1.0 - 0.3 * clamp(wide, 0.0, 1.0);
    }
  }

  // ---- window and its view ----
  if (q.x > PO_GL.x - 0.03 && q.x < PO_GL.z + 0.03 && q.y > PO_GL.y - 0.03 && q.y < PO_GL.w + 0.02) {
    float dg = poRect(q, gc, gh);
    float df = poRect(q, gc, gh + 0.014);
    float sill = poRect(q, vec2(gc.x, PO_GL.y - 0.016), vec2(gh.x + 0.026, 0.006));
    if (dg < 0.0) {
      vec2 cv = (q - PO_GL.xy) / (PO_GL.zw - PO_GL.xy);
      vec3 view = poCity(cv, low, t);
      if (low < 0.5) { // the branch outside, against the light
        vec2 lf = poLeaf(q, max(px, 0.0008), t);
        vec3 lc = mix(vec3(0.1, 0.13, 0.06), vec3(0.24, 0.25, 0.08), lf.y) * (mix(vec3(0.5), u_sunCol, 0.6) * (1.0 - 0.85 * u_sky.x) + 0.1);
        view = mix(view, lc + u_sunCol * 0.12 * step(0.6, lf.y) * (1.0 - u_sky.x), lf.x * 0.94);
      }
      if (u_poS.w + u_poD.z > 0.01) view = poWeather(view, cv, px, PO_GL.z - PO_GL.x, still > 0.5 ? 0.0 : t, low);
      view += vec3(0.045) * smoothstep(0.022, 0.0, abs(q.x - q.y * 0.4 - 0.06 + 0.2)) + vec3(0.025) * smoothstep(0.008, 0.0, abs(q.x - q.y * 0.4 + 0.18)); // faint glass sheen
      view *= 0.86 + 0.14 * smoothstep(0.0, 0.012, -dg);
      vec2 mo = abs(q - PO_MUL) - 0.004;
      float md = min(mo.x, mo.y);
      float mull = poFill(md, px);
      emi = view * (1.0 - mull);
      alb = mix(vec3(0.0), vec3(0.86, 0.85, 0.82) * (0.62 + 0.3 * smoothstep(0.0, -0.004, md)), mull);
      emi += (u_horizon * 0.5 + u_poC.rgb * 0.35) * mull * smoothstep(-0.0022, 0.0, md) * (1.0 - 0.8 * u_sky.x);   // light wrapping round the bars
      // the catch, on the lower sash
      alb = mix(alb, vec3(0.62, 0.5, 0.3), poFill(sdRBox2(q - vec2(PO_MUL.x, PO_MUL.y + 0.004), vec2(0.009, 0.003), 0.002), px));
    } else if (df < 0.0) {
      alb = vec3(0.88, 0.87, 0.84) * (0.72 + 0.2 * smoothstep(0.0, 0.006, -df) - 0.16 * smoothstep(0.004, 0.0, dg));
      alb *= 1.0 - 0.3 * poFill(abs(df + 0.0085) - 0.0007, px);
      emi += (u_horizon * 0.3 + u_poC.rgb * 0.16) * smoothstep(0.0035, 0.0, dg) * (1.0 - 0.8 * u_sky.x);
    } else alb *= 1.0 - 0.28 * smoothstep(0.012, 0.0, df);
    if (sill < 0.0) alb = vec3(0.9, 0.89, 0.86) * (0.72 + 0.4 * smoothstep(-0.022, -0.012, q.y - PO_GL.y));
    if (sill < 0.0) emi += (u_horizon * 0.22 + u_poC.rgb * 0.2) * smoothstep(-0.0135, -0.0105, q.y - PO_GL.y) * step(abs(q.x - gc.x), gh.x) * (1.0 - 0.8 * u_sky.x);
    // the plant that is staying: it goes to whoever comes next
    vec2 pl = (q - vec2(0.118, PO_GL.y - 0.01)) / 0.9;
    if (abs(pl.x) < 0.062 && pl.y > -0.002 && pl.y < 0.15) {
      float PX = px / 0.9;
      float sway = 0.0022 * sin(t * 0.5) * smoothstep(0.03, 0.12, pl.y);
      vec3 back = (u_horizon * 0.45 + u_poC.rgb * 0.5) * (1.0 - 0.75 * u_sky.x);
      for (int i = 0; i < 9; i++) {
        float fi = float(i);
        float a = (fi - 4.0) * 0.27 + 0.1 * sin(fi * 5.1);
        float len = 0.05 + 0.024 * hash11(fi * 3.3 + 2.0);
        vec2 l = rot2(a) * (pl - vec2(sway * (1.0 + fi * 0.1), 0.036));
        l.x -= sin(a) * l.y * l.y * 5.0;
        float k = clamp(l.y / len, 0.0, 1.0);
        float d = max(abs(l.x) - 0.0082 * sin(k * 3.0) * (1.0 - 0.3 * k) - 0.0004, max(-l.y, l.y - len));
        if (d < PX) {
          float m = poFill(d, PX);
          vec3 c = mix(vec3(0.13, 0.24, 0.12), vec3(0.25, 0.36, 0.15), k) * (0.75 + 0.25 * step(0.0, l.x));
          alb = mix(alb, c, m);
          emi = mix(emi, back * vec3(0.3, 0.42, 0.1) * (0.5 + 0.5 * k), m); // the light comes through the leaves
        }
      }
      float pw = 0.021 - 0.12 * (0.036 - pl.y);
      float pot = max(abs(pl.x) - pw, max(-pl.y, pl.y - 0.037));
      pot = min(pot, sdRBox2(pl - vec2(0.0, 0.034), vec2(0.0235, 0.0045), 0.001));
      vec3 pc = vec3(0.62, 0.32, 0.21) * (0.6 + 0.5 * smoothstep(-0.02, 0.016, pl.x)) * (1.0 - 0.3 * poFill(abs(pl.y - 0.0285) - 0.0008, PX));
      float m = poFill(pot, PX);
      alb = mix(alb, pc, m);
      emi *= 1.0 - m;
    }
  }

  // ---- the door, with the hand-carry suitcase in front of it ----
  if (q.x > 0.235 && q.x < 0.435 && q.y > 0.29 && q.y < 0.8) {
    vec2 dc = vec2(0.335, 0.545);
    float dd = poRect(q, dc, vec2(0.085, 0.245));
    float casing = poRect(q, dc, vec2(0.097, 0.255));
    vec2 q0 = q;
    float hall = 0.0;
    if (dopen > 0.001 && dd < 0.0) { // open: the leaf swings into the hall on its right-hand hinges, and foreshortens
      float th = dopen * 1.2;
      float u = (0.42 - q.x) / (0.17 * cos(th));
      float k = 1.0 - 0.2 * sin(th) * u;
      q = vec2(0.42 - u * 0.17, PO_EY + (q.y - PO_EY) / k);
      if (u > 1.0 || q.y < 0.3 || q.y > 0.79) hall = 1.0;
      dd = poRect(q, dc, vec2(0.085, 0.245));
    }
    if (casing < 0.0) {
      vec3 door = vec3(0.7, 0.68, 0.63);
      if (dd > 0.0) {
        door = vec3(0.86, 0.85, 0.82) * (0.82 + 0.18 * smoothstep(0.0, 0.004, dd)) * (1.0 - 0.18 * poFill(abs(dd - 0.0075) - 0.0006, px));
        // on the casing, in pencil: how tall everyone was, one line a birthday
        if (q.x > 0.41 && low < 0.5) {
          float ph = 0.0;
          for (int i = 0; i < 7; i++) {
            float fi = float(i);
            float hy = 0.425 + fi * 0.021 + 0.006 * hash11(fi * 3.1) + step(3.5, fi) * 0.012;
            if (abs(q.y - hy) > 0.006) continue;
            ph = max(ph, poFill(poRect(q, vec2(0.4235 + 0.0016 * mod(fi, 2.0), hy), vec2(0.0034, 0.0004)), px));
            ph = max(ph, 0.7 * poFill(abs(q.y - hy - 0.003 - 0.0011 * sin(q.x * 2600.0 + fi * 2.0)) - 0.0004, px) * step(abs(q.x - 0.4265), 0.0032));
          }
          door = mix(door, vec3(0.25, 0.27, 0.34), ph * 0.75);
        }
      }
      else {
        float pa = poRect(q, dc + vec2(0.0, 0.11), vec2(0.06, 0.09));
        float pb = poRect(q, dc - vec2(0.0, 0.1), vec2(0.06, 0.1));
        // two sunk panels: the edges facing the window light, the others in shade
        for (int i = 0; i < 2; i++) {
          vec2 pp = q - dc + (i == 0 ? vec2(0.0, 0.11) : vec2(0.0, -0.1));
          vec2 hs = i == 0 ? vec2(0.06, 0.09) : vec2(0.06, 0.1);
          float pd = poRect(pp, vec2(0.0), hs);
          float bev = smoothstep(0.0, -0.001, pd) * smoothstep(-0.0065, -0.005, pd);
          vec2 e = abs(pp) - hs;
          float up = e.y > e.x ? -sign(pp.y) : sign(pp.x);
          door *= 1.0 + 0.2 * bev * up;
          door *= 1.0 - 0.05 * step(pd, -0.006);
        }
        door *= 0.97 + 0.05 * noiset(q * vec2(260.0, 14.0), ivec2(0));
        vec2 kn = q - vec2(0.267, 0.52);
        door *= 1.0 - 0.3 * smoothstep(0.008, 0.0, length(kn + vec2(-0.001, 0.004)) - 0.005);
        door = mix(door, vec3(0.5, 0.4, 0.24), poFill(sdRBox2(kn, vec2(0.006, 0.014), 0.003), px));
        door = mix(door, vec3(0.7, 0.55, 0.3) * (0.7 + 0.6 * smoothstep(0.004, -0.004, length(kn - vec2(-0.002, 0.003)))), poFill(length(kn) - 0.006, px));
      }
      q = q0;
      if (hall > 0.5) { door = vec3(0.0); hallC = poHall(q, u_evE.y, px) * mix(0.9, 0.55, night0); gHall = poFill(casing, px); }
      else if (dopen > 0.001 && dd < 0.0) door *= 1.0 - 0.35 * dopen;
      alb = mix(alb, door, poFill(casing, px));
      alb *= 1.0 - 0.5 * smoothstep(0.004, 0.0, q.y - PO_FY) * step(dd, 0.0);
    } else alb *= 1.0 - 0.22 * smoothstep(0.012, 0.0, casing) * step(PO_FY, q.y);
  }

  // a card, pushed under the door
  if (poEv(5.0)) {
    float k = 1.0 - pow(1.0 - clamp((u_evE.y - 2.0) / 1.5, 0.0, 1.0), 3.0);
    float big = turn > 0.0 ? 1.45 : 1.0, cpx = px / big; // a phone is small: a larger card, a little farther in
    vec2 cp = mix(vec2(0.385, 0.315), turn > 0.0 ? vec2(0.455, 0.255) : vec2(0.436, 0.262), k);
    vec2 l = (q - cp) / big;
    l.x += l.y * 0.55; l.y *= 1.9;                         // lying flat
    l = rot2(0.22 + 0.25 * k) * l;
    if (q.y < 0.3008 && abs(l.x) < 0.05 && abs(l.y) < 0.045) {
      float d = poRect(l, vec2(0.0), vec2(0.028, 0.0195));
      alb *= 1.0 - 0.45 * smoothstep(0.007, 0.0, poRect(l + vec2(-0.001, 0.003), vec2(0.0), vec2(0.028, 0.0195))) * u_evE.w * k;
      vec3 c = vec3(0.95, 0.91, 0.8);
      c *= 1.0 - 0.22 * poFill(abs(l.y - abs(l.x) * 0.62 + 0.001) - 0.0006, cpx);          // the flap
      vec2 hh = vec2(abs(l.x), l.y - 0.0035);
      float heart = max(length(hh - vec2(0.0028, 0.0012)) - 0.0036, -1.0);
      heart = min(heart, max(hh.x * 0.75 + abs(hh.y + 0.001) * 0.66 - 0.0042, hh.y - 0.001));
      c = mix(c, vec3(0.75, 0.14, 0.12), poFill(heart, cpx));
      poPaintUp(alb, c, poFill(d, cpx) * u_evE.w);
    }
  }

  // Everything below stands on the floor or leans on the wall's lower part: the upper wall skips it.
  vec2 lampP = vec2(0.205, 0.418);
  float lampOn = u_poS.z;
  if (q.y < 0.74) {
    // ---- floor lamp standing on the floor, no table to put it on ----
    // and beside it the step-down transformer it runs through, humming, its switch lit
    if (abs(q.x - 0.158) < 0.05 && q.y > 0.27 && q.y < 0.36) {
      vec2 T = q - vec2(0.155, 0.314);
      float cd = min(sdSeg2(q, vec2(0.172, 0.298), vec2(0.186, 0.293)), sdSeg2(q, vec2(0.186, 0.293), vec2(0.2, 0.3))) - 0.0011;
      poPaint(alb, vec3(0.1), poFill(cd, px));
      float bd = sdRBox2(T, vec2(0.0195, 0.0185), 0.003);
      if (bd < 0.02) alb *= 1.0 - 0.4 * smoothstep(0.012, 0.0, max(bd, 0.0)) * step(q.y, 0.31);
      vec3 c = vec3(0.3, 0.31, 0.33) * (0.75 + 0.4 * smoothstep(-0.018, 0.018, T.y));
      c *= 1.0 - 0.4 * poFill(abs(fract(T.x * 260.0) - 0.5) / 260.0 - 0.0007, px) * step(abs(T.y - 0.0085), 0.005) * step(abs(T.x), 0.014);
      c = mix(c, vec3(0.8, 0.78, 0.7), poFill(poRect(T, vec2(-0.005, -0.007), vec2(0.009, 0.0045)), px));
      poPaint(alb, c, poFill(bd, px));
      float hd = max(abs(length((T - vec2(0.0, 0.019)) * vec2(1.0, 1.5)) - 0.009) - 0.0014, 0.019 - T.y);
      poPaint(alb, vec3(0.14), poFill(hd, px));
      emi += vec3(1.0, 0.24, 0.08) * (poFill(sdRBox2(T - vec2(0.011, -0.007), vec2(0.0032, 0.0042), 0.001), px) * 0.75 + 0.1 * exp(-length(T - vec2(0.011, -0.007)) * 160.0)) * (0.35 + 0.65 * lampOn);
    }
    if (abs(q.x - lampP.x) < 0.05 && q.y > 0.28 && q.y < 0.46) {
      vec2 l = q - lampP;
      float base = sdRBox2(q - vec2(lampP.x, 0.3015), vec2(0.024, 0.0045), 0.003);
      float stem = poRect(q, vec2(lampP.x, 0.345), vec2(0.0022, 0.045));
      float yy = (q.y - 0.384) / 0.064;
      float hw = mix(0.04, 0.026, clamp(yy, 0.0, 1.0));
      float shade = max(abs(l.x) - hw, abs(yy - 0.5) * 0.064 - 0.032);
      vec3 brass = vec3(0.5, 0.4, 0.24) * (0.5 + 0.9 * smoothstep(0.0022, -0.0012, abs(l.x + 0.0006)));
      poPaint(alb, brass, poFill(stem, px));
      poPaint(alb, vec3(0.42, 0.33, 0.2) * (0.6 + 0.7 * smoothstep(0.299, 0.306, q.y)), poFill(base, px));
      float sm = poFill(shade, px);
      float u = l.x / hw;                                    // -1..1 round the shade
      float pleat = 0.93 + 0.07 * sin(asin(clamp(u, -1.0, 1.0)) * 26.0);
      float trim = poFill(abs(abs(yy - 0.5) - 0.475) * 0.064 - 0.0012, px);
      poPaint(alb, vec3(0.86, 0.79, 0.66) * (0.62 + 0.38 * sqrt(max(0.0, 1.0 - u * u))) * pleat * (1.0 - 0.25 * trim), sm);
      // the bulb inside: brightest low in the middle, the linen glowing round it
      float glow = 0.4 + 0.75 * exp(-dot(vec2(u * 0.9, (yy - 0.4) * 1.5), vec2(u * 0.9, (yy - 0.4) * 1.5)) * 1.6);
      emi = mix(emi, vec3(1.0, 0.66, 0.34) * lampOn * glow * pleat * (1.0 - 0.35 * trim), sm);
    }

    // the courier, in from the hall to read the number on a box
    if (poEv(6.0)) {
      float et = u_evE.y;
      float in1 = smoothstep(4.0, 11.5, et), out1 = smoothstep(37.0, 45.0, et);
      float k = in1 - out1;
      float mv = step(4.0, et) * step(et, 11.5) + step(37.0, et) * step(et, 45.0);
      vec2 ft = vec2(mix(0.335, 0.145, k), mix(0.312, 0.236, k));
      float H = (0.655 - ft.y);
      vec2 p = (q - ft) / H;
      if (abs(p.x) < 0.4 && p.y > -0.05 && p.y < 1.08) {
        float cv = u_evE.w * smoothstep(3.0, 4.6, et) * (1.0 - smoothstep(45.0, 46.6, et));
        alb *= 1.0 - 0.4 * cv * smoothstep(0.03, 0.0, poRect(q, ft, vec2(0.05, 0.003))) * gFlo;
        vec4 c = poCourier(p, et, et * 5.0, mv, px / H);
        poPaint(alb, c.rgb, c.a * cv);
        emi *= 1.0 - c.a * cv;
      }
    }

    // ---- the box stacks ----
    // A box front under the pixel is noted here (stacks, then the kitchen box) and drawn once below,
    // so its sticker, label and cardboard are compiled once.
    vec2 fLp = vec2(0.0), fSz = vec2(1.0);
    int fN = 0, fNum = 1, fLab = 0;
    float fPX = px, fM = 0.0;
    float stackVis = wD + wG;
    if (q.x > -0.76 && q.x < -0.05 && q.y > PO_FY && q.y < 0.64 && stackVis + wT > 0.01) { // the stacks' shadow on the wall
      float clock = 10.0 - 7.0 * wD / max(wD + wG, 1e-3) + u_poA.y;
      float C = floor(clock), G = floor((C - 1.0) / 3.0), sm = 0.0;
      for (int i = 0; i < 4; i++) {
        float fi = float(i), gS = G - mod(G - fi + 400.0, 4.0);
        if (gS < 0.0) continue;
        float h = 0.094 * (gS == G ? C - 3.0 * G : 3.0);
        float d = poRect(q, vec2(-0.189 - fi * 0.145, 0.28 + 0.5 * h), vec2(0.062, 0.5 * h));
        sm = max(sm, smoothstep(0.045, 0.0, d) * stackVis);
        if (i == 0) sm = max(sm, smoothstep(0.045, 0.0, poRect(q, vec2(-0.189, 0.374), vec2(0.062, 0.094))) * wT);
      }
      alb *= 1.0 - 0.36 * sm;
    }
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
                vec3 c = poCard(hash11(float(n) * 1.37 + 0.4)) * (0.52 + 0.2 * smoothstep(0.0, sz.y, lp.y));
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
                vec3 c = poCard(hash11(float(n) * 1.37 + 0.4)) * 1.2;
                c = mix(c, vec3(0.9, 0.76, 0.54), poFill(abs(lp.x - sz.x * 0.5) - 0.0075, px) * 0.8);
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
    if (wG > 0.01 && q.x < -0.62 && q.x > -0.89 && q.y > 0.24 && q.y < 0.75) {
      vec2 a = vec2(-0.79, 0.29), b = vec2(-0.73, 0.66);
      alb *= 1.0 - 0.38 * wG * smoothstep(0.035, 0.0, poSeg(q - vec2(-0.012, -0.006), a, b) - 0.02);
      float d = poSeg(q, a, b) - 0.022;
      vec2 ax = normalize(b - a);
      float along = dot(q - a, ax);
      float across = dot(q - a, vec2(-ax.y, ax.x)) / 0.022;
      vec3 rug = mix(vec3(0.46, 0.24, 0.18), vec3(0.3, 0.29, 0.34), smoothstep(0.4, 0.6, fract(along * 9.0)));
      rug = mix(rug, vec3(0.74, 0.66, 0.52), step(0.9, fract(along * 4.5 + 0.3)) * 0.6);
      rug *= 0.88 + 0.16 * noiset(vec2(along * 300.0, across * 9.0), ivec2(0));
      float tw = min(abs(along - 0.09), abs(along - 0.29)) - 0.0028; // tied twice, with movers' twine
      rug = mix(rug, vec3(0.8, 0.72, 0.54) * (0.8 + 0.2 * sin(across * 30.0 + along * 900.0)), poFill(tw, px));
      rug *= 0.42 + 0.62 * sqrt(max(0.0, 1.0 - (across - 0.25) * (across - 0.25) * 0.64));
      float endD = length((q - b) * vec2(1.0, 2.2)) - 0.022;
      if (endD < 0.0) rug = mix(vec3(0.56, 0.36, 0.28), vec3(0.4, 0.24, 0.18), smoothstep(0.3, 0.7, fract(length((q - b) * vec2(1.0, 2.2)) * 260.0)));
      poPaint(alb, rug, poFill(min(d, endD), px) * wG);
    }

    // ---- pet carrier (not at midnight) ----
    float carV = 1.0 - wM;
    if (carV > 0.01 && q.x > 0.47 && q.x < 0.63 && q.y > 0.21 && q.y < 0.36) {
      vec2 cc = vec2(0.55, 0.27);
      float body = poRect(q, cc, vec2(0.055, 0.032)) - 0.018;
      vec3 c = q.y > 0.27 ? vec3(0.8, 0.77, 0.71) : vec3(0.36, 0.42, 0.47);
      c *= 0.62 + 0.38 * smoothstep(-0.05, 0.05, q.y - cc.y) + 0.2 * smoothstep(-0.004, -0.014, body) * step(0.27, q.y); // moulded plastic, rounded over the top
      c += vec3(0.16) * smoothstep(0.004, 0.0, abs(body + 0.0055)) * smoothstep(0.29, 0.318, q.y);
      c *= 1.0 - 0.14 * poFill(abs(fract((q.x - 0.52) * 38.0) - 0.5) / 38.0 - 0.0012, px) * step(0.52, q.x) * step(q.y, 0.262);
      c *= 1.0 - 0.45 * poFill(abs(q.y - 0.27) - 0.0014, px);
      c = mix(c, vec3(0.62, 0.63, 0.65), poFill(poRect(vec2(abs(q.x - 0.56) - 0.028, q.y), vec2(0.0, 0.27), vec2(0.0035, 0.006)), px)); // the two catches
      for (int i = 0; i < 3; i++) c *= 1.0 - 0.45 * poFill(poRect(q, vec2(0.565 + float(i) * 0.022, 0.29), vec2(0.007, 0.0022)), px);
      float grille = poRect(q, vec2(0.497, 0.27), vec2(0.014, 0.03));
      if (grille < 0.0) c = mix(vec3(0.08, 0.08, 0.09), vec3(0.6), poFill(abs(fract(q.x * 260.0) - 0.5) * (1.0 / 260.0) - 0.0008, px));
      float handle = abs(length((q - vec2(0.55, 0.318)) * vec2(1.0, 1.6)) - 0.022) - 0.003;
      handle = max(handle, 0.318 - q.y);
      poPaint(alb, c, poFill(body, px) * carV);
      // LIVE ANIMAL, as the airline likes it: a green label with a paw
      vec2 lb = rot2(0.06) * (q - vec2(0.582, 0.247));
      float ld = poRect(lb, vec2(0.0), vec2(0.014, 0.0105));
      if (ld < px) {
        vec3 lc = mix(vec3(0.92, 0.93, 0.88), vec3(0.12, 0.45, 0.25), poFill(abs(ld + 0.0018) - 0.0008, px));
        float paw = evEll(lb - vec2(0.0, -0.0025), vec2(0.0042, 0.0032));
        paw = min(paw, min(length(vec2(abs(lb.x) - 0.0019, lb.y - 0.0036)), length(vec2(abs(lb.x) - 0.0052, lb.y - 0.0014))) - 0.0014);
        lc = mix(lc, vec3(0.12, 0.45, 0.25), poFill(paw, px));
        poPaint(alb, lc, poFill(ld, px) * carV);
      }
      poPaint(alb, vec3(0.3, 0.31, 0.33), poFill(handle, px) * carV);
      // now and then a pair of eyes looks out through the grille, and blinks
      if (grille < 0.004) {
        float look = smoothstep(0.04, 0.08, fract(t / 41.0 + 0.3)) * (1.0 - smoothstep(0.36, 0.4, fract(t / 41.0 + 0.3)));
        float open = 1.0 - step(fract(t * 0.21 + 0.13), 0.035);
        vec2 e = vec2(abs(q.x - 0.497) - 0.0058, q.y - 0.279);
        float eye = length(e / vec2(1.0, max(open, 0.08))) - 0.0026;
        emi += vec3(0.7, 0.84, 0.3) * 0.6 * poFill(eye, px) * look * carV * step(grille, 0.0) * (poEv(1.0) ? 1.0 - u_evE.w : 1.0);
      }
    }

    // ---- the guitar, leaning on the wall by the carrier ----
    if (q.x > 0.67 && q.x < 0.85 && q.y > 0.18 && q.y < 0.55) {
      vec2 B = vec2(0.765, 0.226), T = vec2(0.722, 0.523);
      vec2 ax = normalize(T - B);
      vec2 l = vec2(dot(q - B, ax), dot(q - B, vec2(-ax.y, ax.x))) / 1.15; // along, and across (+ toward the window), in guitar units
      float gpx = px / 1.15;
      // its shadow on the wall
      if (q.y > PO_FY) alb *= 1.0 - 0.42 * smoothstep(0.022, 0.0, poSeg(q - vec2(0.014, -0.003), B + ax * 0.06, T - ax * 0.01) - 0.014);
      float lo = length(l - vec2(0.045, 0.0)) - 0.044, up = length(l - vec2(0.098, 0.0)) - 0.033;
      float hk = clamp(0.5 + 0.5 * (up - lo) / 0.016, 0.0, 1.0);
      float body = mix(up, lo, hk) - 0.016 * hk * (1.0 - hk); // the waist
      float neck = sdBox2(l - vec2(0.18, 0.0), vec2(0.055, 0.0052));
      float head = sdBox2(l - vec2(0.247, 0.0), vec2(0.013, 0.0068 + (l.x - 0.234) * 0.08));
      vec3 top = mix(vec3(0.3, 0.11, 0.05), vec3(0.86, 0.61, 0.32), smoothstep(-0.003, -0.026, body)); // sunburst spruce
      top *= 0.93 + 0.12 * noiset(vec2(l.y * 900.0, l.x * 24.0), ivec2(0));                             // its grain, and the lacquer on it
      top += vec3(0.2, 0.17, 0.13) * smoothstep(0.008, 0.0, abs(l.y - 0.012 - (l.x - 0.05) * 0.35)) * smoothstep(-0.004, -0.014, body);
      float pg = length((l - vec2(0.069, -0.018)) * vec2(1.0, 1.25)) - 0.0125;
      top = mix(top, vec3(0.13, 0.06, 0.04), poFill(max(pg, 0.0168 - length(l - vec2(0.088, 0.0))), gpx) * 0.85); // pickguard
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
    if (q.y > PO_FY && q.y < 0.45 && abs(q.x - 0.338) < 0.1) alb *= 1.0 - 0.32 * suitV * smoothstep(0.03, 0.0, poRect(q, vec2(0.338, 0.3), vec2(0.066, 0.092)));
    if (suitV > 0.01 && q.x > 0.25 && q.x < 0.41 && q.y > 0.195 && q.y < 0.47) {
      vec2 sc = vec2(0.33, 0.3);
      float body = poRect(q, sc, vec2(0.056, 0.085)) - 0.012;
      vec2 sq = q - sc;
      float rib = fract(sq.x * 42.0) - 0.5;
      vec3 c = vec3(0.1, 0.235, 0.29) * (0.78 + 0.3 * smoothstep(-0.095, 0.09, sq.y));
      c *= 1.0 + 0.24 * sin(rib * 6.283) - 0.35 * poFill(abs(rib) / 42.0 - 0.0007, px);
      c *= 0.55 + 0.45 * smoothstep(0.0, -0.013, body);                                   // rounded over at the edges
      c += vec3(0.1, 0.14, 0.16) * smoothstep(0.02, 0.0, abs(sq.x + 0.034 - sq.y * 0.05)) * smoothstep(-0.09, 0.02, sq.y); // a long shine down the shell
      c += vec3(0.16, 0.18, 0.19) * smoothstep(0.004, 0.0, abs(body + 0.004)) * smoothstep(0.03, 0.09, sq.y);
      // corners, a zip, and the stickers of posts nobody has heard of
      c = mix(c, vec3(0.07, 0.1, 0.12), poFill(length(max(abs(sq) - vec2(0.05, 0.079), 0.0)) * -1.0 + 0.0085, px) * 0.8);
      vec2 s1 = sq - vec2(-0.03, 0.056), s2 = rot2(0.25) * (sq - vec2(-0.036, -0.042)), s3 = rot2(-0.18) * (sq - vec2(0.022, -0.05));
      float d1 = length(s1) - 0.0155, d2 = poRect(s2, vec2(0.0), vec2(0.0165, 0.0105)), d3 = max(abs(s3.x) * 0.87 + s3.y * 0.5, -s3.y) - 0.0095;
      vec3 k1 = mix(vec3(0.86, 0.5, 0.2), vec3(0.9, 0.84, 0.68), step(s1.y, 0.002 + 0.004 * sin(s1.x * 260.0)));
      k1 = mix(k1, vec3(0.93, 0.9, 0.82), poFill(abs(d1 + 0.0018) - 0.0008, px));
      vec3 k2 = mix(vec3(0.75, 0.2, 0.17), vec3(0.93, 0.9, 0.82), step(abs(s2.y), 0.0035));
      k2 = mix(k2, vec3(0.15, 0.2, 0.35), poFill(evEll(s2, vec2(0.008, 0.0016)), px));
      vec3 k3 = mix(vec3(0.93, 0.9, 0.82), vec3(0.2, 0.42, 0.36), poFill(d3 + 0.0025, px));
      c = mix(c, k1, poFill(d1, px) * 0.92); c = mix(c, k2, poFill(d2, px) * 0.92); c = mix(c, k3, poFill(d3, px) * 0.92);
      float tape = abs(q.y - 0.31) - 0.014;
      c = mix(c, vec3(0.86, 0.79, 0.62) * (0.8 + 0.25 * smoothstep(0.056, 0.0, abs(sq.x + 0.02))), poFill(tape, px));
      vec4 cell = poTextCell(q - vec2(sc.x, 0.31), 11, 0.0145, 11.0, px);
      float bars = min(poRect(q, vec2(0.308, 0.43), vec2(0.0022, 0.04)), poRect(q, vec2(0.352, 0.43), vec2(0.0022, 0.04)));
      float grip = poRect(q, vec2(0.33, 0.468), vec2(0.026, 0.004)) - 0.002;
      float wheels = min(length(q - vec2(0.29, 0.203)), length(q - vec2(0.37, 0.203))) - 0.007;
      poPaint(alb, vec3(0.62, 0.63, 0.66) * (0.7 + 0.5 * step(fract((q.x - 0.308) / 0.044 + 0.5), 0.5)), poFill(bars, px) * suitV);
      poPaint(alb, vec3(0.1), poFill(min(grip, wheels), px) * suitV);
      poPaint(alb, c, poFill(body, px) * suitV);
      poWrite(cell, vec3(0.07), poFill(tape, px) * poFill(body, px) * suitV);
      // the luggage tag, on its loop
      vec2 tg = rot2(0.16 + 0.03 * sin(t * 0.7)) * (q - vec2(0.352, 0.402));
      poPaint(alb, vec3(0.2, 0.13, 0.08), poFill(sdSeg2(tg, vec2(0.0), vec2(0.0, -0.018)) - 0.0008, px) * suitV);
      float td = sdRBox2(tg - vec2(0.0, -0.032), vec2(0.0095, 0.0145), 0.003);
      vec3 tc = mix(vec3(0.5, 0.28, 0.15), vec3(0.92, 0.9, 0.83), poFill(poRect(tg, vec2(0.0, -0.034), vec2(0.0065, 0.009)), px));
      tc = mix(tc, vec3(0.2, 0.22, 0.3), poFill(abs(fract(tg.y * 220.0) - 0.5) / 220.0 - 0.0005, px) * step(poRect(tg, vec2(0.0, -0.034), vec2(0.0048, 0.0065)), 0.0) * 0.7);
      poPaint(alb, tc, poFill(td, px) * suitV);
    }

    // ---- bubble wrap in front of the stacks (golden, a scrap at twilight) ----
    {
    vec2 Q = q - vec2(-0.5, 0.216);
    if (wG > 0.01 && Q.x > -0.15 && Q.x < 0.17 && Q.y > -0.05 && Q.y < 0.06) {
      alb *= 1.0 - 0.34 * wG * smoothstep(0.02, 0.0, poRect(Q, vec2(0.0, -0.034), vec2(0.105, 0.003)));
      float body = sdRBox2(Q, vec2(0.108, 0.036), 0.006);
      vec2 eq = (Q - vec2(0.108, 0.0)) / vec2(0.016, 0.036);
      float end = (length(eq) - 1.0) * 0.016;
      // the loose end, lying toward you
      float lap = max(poRect(Q, vec2(-0.004, -0.04), vec2(0.1, 0.0065)), -0.048 - Q.y + 0.0018 * sin(Q.x * 70.0));
      float m = poFill(min(min(body, end), lap), px) * wG;
      if (m > 0.0) {
        float yy = clamp(Q.y / 0.036, -1.0, 1.0);
        float round = sqrt(1.0 - yy * yy);
        vec3 c = vec3(0.72, 0.8, 0.86) * (0.42 + 0.5 * round * (0.6 + 0.4 * yy));
        float bub = 0.0;
        if (low < 0.5) {
          vec2 g = vec2(Q.x * 118.0, asin(yy) * 5.2);
          g.x += 0.5 * mod(floor(g.y), 2.0);
          vec2 f = fract(g) - 0.5;
          float r = length(f);
          bub = smoothstep(0.42, 0.34, r) * (0.35 + 0.65 * smoothstep(0.12, -0.3, f.x - f.y)) + 0.8 * smoothstep(0.12, 0.05, length(f - vec2(-0.13, 0.14)));
        }
        c += vec3(0.16, 0.17, 0.18) * bub * (0.4 + 0.6 * round);
        c += vec3(0.16) * smoothstep(0.12, 0.0, abs(yy - 0.45)) * 0.6; // the film's long highlight
        if (end < 0.0) c = mix(vec3(0.62, 0.7, 0.75), vec3(0.4, 0.46, 0.5), smoothstep(0.3, 0.7, fract(length(eq) * 5.5))) * (0.7 + 0.2 * eq.y);
        if (end < 0.0 && length(eq) < 0.24) c = vec3(0.16, 0.11, 0.07);
        poPaint(alb, c, m * 0.93);
        emi += u_poC.rgb * 0.05 * bub * m;
      }
    }
    }

    // ---- sleeping bag (twilight) ----
    {
    vec2 Q = q - vec2(-0.44, 0.185);
    if (wT > 0.01 && abs(Q.x) < 0.25 && abs(Q.y) < 0.085) {
      alb *= 1.0 - 0.45 * wT * smoothstep(0.035, 0.0, sdRBox2(Q - vec2(0.0, -0.012), vec2(0.19, 0.036), 0.03)) * gFlo;
      // laid out on the boards: quilted in puffy channels, unzipped at the head, the liner showing
      float top = 0.034 + 0.006 * sin(Q.x * 21.0) + 0.004 * sin(Q.x * 47.0 + 1.0);
      float d = sdRBox2(vec2(Q.x, Q.y * (0.036 / top)), vec2(0.195, 0.036), 0.022);
      float ch = fract(Q.x * 21.0 + Q.y * 1.5) - 0.5;
      float puff = sqrt(max(0.0, 1.0 - ch * ch * 3.6));
      vec3 c = vec3(0.13, 0.29, 0.24) * (0.34 + 0.72 * puff) * (0.62 + 0.55 * smoothstep(-0.036, 0.022, Q.y));
      c += vec3(0.07, 0.11, 0.1) * smoothstep(0.3, 0.05, abs(ch - 0.12)) * smoothstep(-0.005, 0.02, Q.y);
      c *= 0.93 + 0.1 * noiset(Q * vec2(160.0, 90.0), ivec2(0));
      float zip = abs(Q.y + 0.008 - 0.003 * sin(Q.x * 30.0)) - 0.0012;
      c = mix(c, vec3(0.5, 0.48, 0.4) * (0.7 + 0.3 * step(0.5, fract(Q.x * 260.0))), poFill(zip, px) * step(-0.09, Q.x));
      poPaintUp(alb, c, poFill(d, px) * wT);
      float fold = max(d + 0.002, max(Q.x + 0.075 + Q.y * 0.9, -0.012 - Q.y));
      vec3 li = vec3(0.68, 0.42, 0.24) * (0.72 + 0.3 * smoothstep(-0.01, 0.03, Q.y)) * (0.92 + 0.08 * step(0.5, fract((Q.x + Q.y) * 60.0)) * step(0.5, fract((Q.x - Q.y) * 60.0)));
      poPaintUp(alb, li, poFill(fold, px) * wT);
      vec2 pw = rot2(-0.05) * (Q - vec2(-0.15, 0.02));
      float pd = sdRBox2(pw, vec2(0.043, 0.0215 - 0.003 * cos(pw.x * 60.0)), 0.014);
      vec3 pc = vec3(0.88, 0.85, 0.79) * (0.66 + 0.36 * smoothstep(-0.02, 0.015, pw.y)) * (1.0 - 0.16 * smoothstep(0.022, 0.0, length(pw * vec2(0.8, 1.9) - vec2(0.004, 0.002))));
      alb *= 1.0 - 0.3 * wT * smoothstep(0.012, 0.0, pd);
      poPaintUp(alb, pc, poFill(pd, px) * wT);
      // tonight's paperback, face down
      vec2 bk = rot2(0.3) * (Q - vec2(0.055, 0.032));
      float bd = max(abs(bk.x) - 0.019, abs(bk.y - 0.006 + abs(bk.x) * 0.42) - 0.0085);
      poPaintUp(alb, mix(vec3(0.62, 0.2, 0.14), vec3(0.84, 0.76, 0.58), poFill(abs(abs(bk.x) - 0.0095) - 0.003, px) * step(abs(bk.y - 0.002), 0.006)) * (0.8 + 0.3 * step(bk.x, 0.0)), poFill(bd, px) * wT);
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
        c *= poFibre(Q, 0.4);
        poPaintUp(alb, c, poFill(topD, PX) * kbV);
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
        vec3 bc = poCard(v) * (0.8 + 0.24 * smoothstep(0.0, sz.y, lp.y)) * (low < 0.5 ? poFibre(lp, 0.7) : 1.0);
        // a hand hole, and the wear round it
        float hh = sdRBox2(lp - vec2(0.105, 0.112), vec2(0.0165, 0.0055), 0.0055);
        bc *= 1.0 - 0.2 * smoothstep(0.006, 0.0, hh);
        bc = mix(bc, vec3(0.07, 0.04, 0.025), poFill(hh, PX) * (1.0 - smoothstep(0.35, 0.8, c)));
        bc += vec3(0.16, 0.12, 0.07) * poFill(abs(length((lp - vec2(0.105, 0.112)) * vec2(0.34, 1.0)) - 0.0068) - 0.0005, PX) * step(lp.y, 0.11);
        vec2 sc = vec2(0.034, 0.112);
        float st = poFill(poRect(lp, sc, vec2(0.026, 0.015)), PX);
        bc = mix(bc, vec3(0.93, 0.92, 0.87), st);
        vec4 cell = st > 0.0 ? poNumberCell(lp - sc, no, min(0.02, 0.042 / (0.8 * float(no >= 100 ? 3 : 2))), float(no), PX) : poTextCell(lp - vec2(0.135, 0.06), 12, 0.026, 12.0, PX);
        float e = min(min(lp.x, sz.x - lp.x), min(lp.y, sz.y - lp.y));
        bc *= 0.66 + 0.34 * smoothstep(0.0, 0.006, e);
        bc *= 1.0 - 0.3 * smoothstep(0.02, 0.0, lp.y);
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
        inside *= 0.55 + 0.75 * smoothstep(0.224, 0.19, Q.y);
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
      vec3 card = poCard(0.35) * (low < 0.5 ? poFibre(Q * 1.3 + 0.2, 0.2) : 1.0);
      poPaint(alb, card * (1.0 + 0.1 * sin(fb)) * (0.8 + 0.25 * smoothstep(0.222, 0.27, Q.y)), poFill(dB, PX));
      poPaintUp(alb, card * (1.12 - 0.15 * sin(ff)), poFill(dF, PX));
      poPaintUp(alb, card * (1.04 + 0.2 * smoothstep(0.0, -0.6, cos(lr))), poFill(dL, PX)); // open: the paler inside face
      poPaintUp(alb, card * (0.97 + 0.12 * smoothstep(0.0, -0.6, cos(lr))), poFill(dR, PX));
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
      float onFlap = step(min(min(dB, dF), min(dL, dR)), 0.002);
      alb *= 1.0 - 0.4 * poFill(edges - 0.0009, PX) * onFlap;
      emi += (u_horizon * 0.1 + u_poC.rgb * 0.24) * smoothstep(0.0028, 0.0006, abs(edges - 0.0014)) * step(min(min(dB, dF), min(dL, dR)), 0.0) * (1.0 - c) * (1.0 - 0.7 * u_sky.x); // the cut edges, lit from behind
      if (poEv(1.0) && u_evE.y > 18.0) {
        float et = u_evE.y, S = 0.026;
        float upk = smoothstep(18.6, 20.6, et) * (1.0 - smoothstep(52.0, 54.0, et));
        float lid = smoothstep(0.5, 0.9, c);
        vec2 fp = vec2(0.024, mix(0.168 + 0.078 * upk, 0.25, lid));
        vec4 k = poCatFace((Q - fp) / S, et, PX / S);
        float rim = mix(step(FL.y + of.y, Q.y), smoothstep(0.196, 0.2, Q.y) * upk, lid);
        poPaint(alb, k.rgb, k.a * rim * u_evE.w);
      }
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
    if (length(q - cc) < 0.1) alb *= 1.0 - 0.4 * smoothstep(0.016, 0.0, poRect(rot2(-0.12) * (q - cc + vec2(-0.002, 0.005)), vec2(0.0), vec2(0.046, 0.058))) * gFlo;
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
        c *= 0.95 + 0.07 * smoothstep(-0.06, 0.06, l.y);
        poPaintUp(alb, c, poFill(board, PX));
        poWrite(cell, vec3(0.12), 0.85 * poFill(board, PX));
      }
    }

    // ---- the cat, out of its carrier, on its way to the open box ----
    if (poEv(1.0) && u_evE.y < 17.6) {
      float et = u_evE.y;
      float k = clamp(et / 16.0, 0.0, 1.0), j = clamp((et - 16.0) / 1.5, 0.0, 1.0);
      const float S = 0.088;
      vec2 ft = vec2(mix(0.47, 0.135, k), mix(0.2, 0.098, smoothstep(0.0, 0.34, k)));
      ft = mix(ft, vec2(0.01, 0.232), j) + vec2(0.0, 0.13 * sin(3.14159 * j));
      vec2 p = (q - ft) / S;
      if (abs(p.x) < 1.0 && abs(p.y - 0.5) < 0.9) {
        alb *= 1.0 - 0.5 * u_evE.w * (1.0 - j) * smoothstep(0.022, 0.0, poRect(q, ft + vec2(0.0, 0.002), vec2(0.028, 0.002))) * gFlo;
        vec4 c = poCatWalk(p, et * 6.2, sin(3.14159 * j), px / S);
        poPaint(alb, c.rgb, c.a * u_evE.w * (j > 0.62 ? smoothstep(0.288, 0.292, q.y) : 1.0));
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
  vec3 amb = wD * vec3(0.86, 0.86, 0.96) + wG * vec3(1.34, 1.05, 0.77) + wT * vec3(0.4, 0.38, 0.55) + wM * vec3(0.085, 0.1, 0.165);
  amb = mix(amb, vec3(dot(amb, vec3(0.32, 0.5, 0.18))) * vec3(0.8, 0.86, 0.96), max(u_poS.w * 0.62, u_poD.z * 0.4) * (1.0 - wM)); // a grey day comes in grey
  vec2 wc = gc;
  vec2 toW = q - wc;
  float dW = length(toW * vec2(0.8, 1.0));
  // The window lights the wall round it and the floor under it; the far corners and the ceiling line fall away.
  amb *= mix(0.66, 1.0, wM * 0.6) + 0.62 * exp(-dW * 2.7) * (1.0 - 0.75 * wM);
  amb *= 1.0 - 0.3 * smoothstep(0.45, 0.95, abs(q.x)) - 0.14 * smoothstep(0.75, 1.0, q.y);
  // the sunlit boards throw warm light back up at whatever is near them
  vec2 patchC = wc + vec2(1.0 / u_poD.x, 1.0 / u_poD.y);
  vec3 bounce = u_poC.rgb * vec3(1.0, 0.72, 0.45) * 0.42 * exp(-length((q - patchC) * vec2(1.5, 1.9)) * 3.4) * (1.0 - 0.6 * gFlo);
  vec3 light = amb + bounce;
  // lamp: a pool on the floor, cones up and down the wall, and a general glow; what stands in front of it throws a shadow
  if (lampOn > 0.002) {
    vec2 ld = q - lampP;
    float lamp = 0.55 / (1.0 + dot(ld * vec2(1.0, 1.4), ld * vec2(1.0, 1.4)) * 38.0);
    float cone = 0.0;
    if (abs(ld.x) < 0.05 + abs(ld.y) * 0.75 && q.y > PO_FY) cone = smoothstep(0.05 + abs(ld.y) * 0.75, abs(ld.y) * 0.2, abs(ld.x)) * smoothstep(0.03, 0.08, abs(ld.y)) * exp(-abs(ld.y) * 4.2);
    float pool = 0.85 * exp(-length((q - vec2(lampP.x, 0.255)) * vec2(1.0, 2.1)) * 5.2);
    float shd = 0.0;
    if (gFlo > 0.01) {
      vec3 L = vec3((lampP.x - PO_VX) * 3.145, 3.145, 0.32);
      shd = poCastLamp(q, 0.155, vec4(-0.078, 0.155, 0.09, 0.29), L);
      shd = max(shd, (1.0 - wM) * poCastLamp(q, 0.14, vec4(0.121, 0.14, 0.239, 0.222), L));
      shd = max(shd, (1.0 - wD) * poCastLamp(q, 0.2, vec4(0.262, 0.2, 0.398, 0.4), L));
    }
    lamp += cone * 0.42 + onFloor * pool * (gFlo > 0.01 ? 1.0 - 0.85 * shd : 0.55);
    light += vec3(1.0, 0.62, 0.32) * lampOn * lamp * 1.55;
  }
  // the hall's light falls in through the open door
  if (dopen > 0.001) {
    vec3 L = vec3(1.02, 4.3, 0.86);
    vec4 gap = vec4(0.25, PO_FY, 0.42 - 0.17 * cos(dopen * 1.2), 0.79);
    float w = q.y < PO_FY ? poCastLamp(q, PO_FY, gap, L) * (1.0 - 0.9 * (1.0 - wD) * poCastLamp(q, 0.2, vec4(0.262, 0.2, 0.398, 0.39), L)) : 0.0;
    light += vec3(1.0, 0.7, 0.42) * dopen * (0.75 * w * gUp + 0.1 * exp(-length(q - vec2(0.3, 0.4)) * 4.0));
  }
  // sunbeam on the floor, with the shadows of what stands in it
  if (dot(u_poC.rgb, vec3(1.0)) > 0.01 && q.y < PO_FY + 0.002) {
    float b = poBeam(q, px, low, t);
    if (b > 0.0) {
      vec2 sun = u_poS.xy;
      float sh = poCast(q, 0.155, vec4(-0.078, 0.155, 0.09, 0.27), sun);
      sh = max(sh, (1.0 - wM) * poCast(q, 0.14, vec4(0.121, 0.14, 0.239, 0.22), sun));
      sh = max(sh, (1.0 - wD) * poCast(q, 0.2, vec4(0.262, 0.2, 0.398, 0.4), sun));
      light += u_poC.rgb * 1.75 * b * gUp * (1.0 - sh * step(0.5, gFlo)) * mix(0.75, 1.0, onFloor);
    }
  }
  if (poEv(4.0)) { // the moth: its shadow, many times its size, goes round the wall with it
    vec2 mp = poMoth();
    vec2 sp = q - lampP - (mp - lampP) * 3.6 - vec2(0.0, 0.07);
    float fl = 0.35 + 0.65 * abs(sin(u_evE.y * 17.0));
    float sd = min(evEll(rot2(0.5) * (vec2(abs(sp.x) / fl, sp.y) - vec2(0.045, 0.012)), vec2(0.05, 0.03)), evEll(rot2(-0.6) * (vec2(abs(sp.x) / fl, sp.y) - vec2(0.032, -0.024)), vec2(0.03, 0.022)));
    if (q.y > PO_FY) light *= 1.0 - 0.42 * lampOn * u_evE.w * smoothstep(0.02, -0.012, sd) * exp(-length(sp + (mp - lampP) * 3.6) * 2.2);
  }
  vec3 col = alb * light + emi + hallC * gHall;
  // ---- the varnish: the room upside down in the boards, softer the further it falls ----
  if (gFlo > 0.01 && low < 0.5) {
    float dn = PO_FY - q.y;
    vec2 r = vec2(q.x, 2.0 * PO_FY - q.y);
    r.x += (noiset(vec2(q.x * 90.0, q.y * 30.0), ivec2(0)) - 0.5) * (0.002 + 0.05 * dn);
    float b = 0.004 + dn * 0.12;
    vec3 rf = vec3(0.8, 0.76, 0.69) * amb * 0.5;
    rf += vec3(0.5) * amb * smoothstep(0.03, 0.02, dn);                                               // the skirting
    rf = mix(rf, vec3(0.72, 0.7, 0.65) * amb * 0.9, smoothstep(b, -b, poRect(r, vec2(0.335, 0.545), vec2(0.09, 0.25))) * 0.8);
    float wm = smoothstep(b, -b, poRect(r, gc, gh)) * (1.0 - 0.6 * smoothstep(0.006 + b, 0.0, abs(r.x - PO_MUL.x)));
    vec3 wcol = mix(u_horizon * 1.1, u_skyMid, smoothstep(0.62, 0.8, r.y)) * 1.5 + u_poC.rgb * 0.4;
    rf = mix(rf, wcol * mix(1.0, 0.55, night), wm);
    // the wall above the skirting is dark behind the stacks, the boxes and the case: they stand on their own reflections
    float sb = 0.01 + b;
    float st = (wD * smoothstep(-0.265 - sb, -0.255 + sb, q.x) + wG * smoothstep(-0.7 - sb, -0.69 + sb, q.x)) * smoothstep(-0.11 + sb, -0.125 - sb, q.x);
    rf = mix(rf, vec3(0.42, 0.28, 0.16) * amb * 0.6, st * smoothstep(0.3, 0.1, dn));
    rf = mix(rf, vec3(0.36, 0.25, 0.15) * amb * 0.6, smoothstep(b, -b, poRect(vec2(r.x, 0.31 - q.y), vec2(0.0, 0.215), vec2(0.084, 0.056))));
    rf = mix(rf, vec3(0.36, 0.25, 0.15) * amb * 0.6, (1.0 - wM) * smoothstep(b, -b, poRect(vec2(r.x, 0.28 - q.y), vec2(0.18, 0.18), vec2(0.06, 0.04))));
    rf = mix(rf, vec3(0.07, 0.15, 0.18) * amb, (1.0 - wD) * smoothstep(b, -b, poRect(vec2(r.x, 0.4 - q.y), vec2(0.33, 0.3), vec2(0.066, 0.095))));
    // the lamp's long streak
    vec2 lq = r - lampP;
    rf += vec3(1.0, 0.6, 0.3) * lampOn * exp(-abs(lq.x) * (46.0 - 90.0 * dn)) * exp(-abs(lq.y) * 9.0) * 1.5;
    float fr = mix(0.12, 0.42, smoothstep(0.0, 0.3, q.y)) * (0.45 + 0.8 * worn) * gFlo;
    col = mix(col, rf, fr * 0.55) + rf * fr * 0.3;
  }
  if (poEv(4.0)) {
    vec2 mp = (q - poMoth()) / 1.35;
    if (dot(mp, mp) < 0.0009) {
      float fl = 0.3 + 0.7 * abs(sin(u_evE.y * 17.0));
      vec2 m = rot2(0.5 * sin(u_evE.y * 0.9)) * mp;
      float w = min(evEll(rot2(0.5) * (vec2(abs(m.x) / fl, m.y) - vec2(0.0068, 0.002)), vec2(0.0078, 0.0046)), evEll(rot2(-0.6) * (vec2(abs(m.x) / fl, m.y) - vec2(0.0048, -0.0036)), vec2(0.0046, 0.0034)));
      col = mix(col, vec3(0.72, 0.6, 0.45) * (0.45 + 0.75 * lampOn), poFill(w, px) * u_evE.w);
      col = mix(col, vec3(0.3, 0.22, 0.15), poFill(evEll(m, vec2(0.0015, 0.0055)), px) * u_evE.w);
    }
  }
  // light hanging in the air round the window and the lamp
  float air = max(poRect(q, gc, gh), 0.0);
  col += (u_horizon * 0.16 * (1.0 - night) + u_poC.rgb * 0.1) * exp(-air * 8.0) * max(step(0.0005, air), poEv(6.0) ? 1.0 - smoothstep(0.0, 0.02, dot(emi, vec3(1.0))) : 0.0);
  col += vec3(1.0, 0.58, 0.28) * lampOn * 0.13 * exp(-length((q - lampP) * vec2(1.0, 0.9)) * 11.0);
  // the shaft and its dust motes
  if (u_poC.a > 0.01 && q.y < PO_GL.w && low < 0.5) { // Low Power: the sunlit patch only, no shaft
    float sh = poShaft(q);
    if (sh > 0.0) {
      col += u_poC.rgb * sh * u_poC.a * 0.13;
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

