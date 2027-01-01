/**
 * WORLD 11: VISA WINDOW
 * The adjudicator's seat at a generic consular interview window. On this side
 * of the pane: the counter, a comically large cup of coffee that never stops
 * steaming, and a big red push button labelled 214b that the scene never
 * presses. Beyond the glass: a plain waiting room with rows of chairs, a rope
 * line, a wall clock on the listener's own time, a ticket display, a ticket
 * dispenser, a plant and a notice board nobody can read from here.
 *
 * The room is a small pinhole projection (back wall, floor, ceiling) with
 * everything in it drawn as flat cut-outs at their own depth, so the pointer
 * gives a little parallax between counter, glass and room. The queue itself is
 * choreographed on the CPU (visaWindowDesk.ts) and handed over as seven
 * figures, far to near.
 *
 *   u_vwA = (local clock hours, flags: 1 Low Power + 2 starlight, button press 0..1, sprint glow 0..1)
 *   u_vwB = (number now, number before, cross-fade 0..1, seats taken 0..1)
 *   u_vwC = (steam 0..1, light warmth 0..1, rain 0..1, mist 0..1)
 *   u_vwD = (passport and form in the tray 0..1, the cup's clicked puff of steam 0..1, -, -)
 *   u_vwFig[i] = (x in metres, depth in metres, opacity, id; + 1000 while being seen at the window, + 2000
 *                while walking, + 4000 with their back to us)
 *   u_evE      = the visitor on now (visuals/sceneEvents.ts; drawn in visaFolk.ts)
 *
 * Time of day: daylight from the exterior window by day, ceiling lights up at
 * dusk with a thinner room, and at midnight the section is closed: chairs
 * empty, one cleaning light, the coffee still steaming under the desk lamp.
 */
import { VW_MARK } from './sharedMarks';
import { VW_FOLK, VW_VISITORS } from './visaFolk';

import { VW_BASE_Y, VW_LINE } from './visaLayout';

const v2 = (a: number[][]): string => `mix(vec2(${a[0][0].toFixed(2)}, ${a[0][1].toFixed(2)}), vec2(${a[1][0].toFixed(2)}, ${a[1][1].toFixed(2)}), lay)`;

// 5x5 dot-matrix letters for the ticket display, rows top to bottom.
const G5: Record<string, string[]> = {
  N: ['10001', '11001', '10101', '10011', '10001'],
  O: ['01110', '10001', '10001', '10001', '01110'],
  W: ['10001', '10001', '10101', '10101', '01010'],
  C: ['01111', '10000', '10000', '10000', '01111'],
  L: ['10000', '10000', '10000', '10000', '11111'],
  S: ['01111', '10000', '01110', '00001', '11110'],
  E: ['11111', '10000', '11110', '10000', '11111'],
  D: ['11110', '10001', '10001', '10001', '11110'],
};
const word = (w: string): string => `int[${w.length}](${[...w].map((ch) => parseInt(G5[ch].join(''), 2)).join(', ')})`;

export const VISA_WINDOW = `
uniform vec4 u_vwA;      // local clock hours, flags (1 Low Power, 2 starlight), button press 0..1, sprint glow 0..1
uniform vec4 u_vwB;      // number now, number before, cross-fade 0..1, seats taken 0..1
uniform vec4 u_vwC;      // steam 0..1, light warmth 0..1, rain 0..1, mist 0..1
uniform vec4 u_vwD;      // passport and form in the tray 0..1, clicked puff of steam 0..1
uniform vec4 u_vwFig[7]; // the queue, far to near: x (m), depth (m), opacity, id

const float VW_YH = 0.13;   // eye level on screen
const float VW_EYE = 1.45;  // eye height above the waiting-room floor (m)
const float VW_TOP = 1.65;  // ceiling above eye level (m)
const float VW_D = 10.5;    // distance to the back wall (m)
const int VW_NOW[3] = ${word('NOW')};
const int VW_SHUT[6] = ${word('CLOSED')};
// seven-segment masks: 0..9, A, blank
const int VW_SEG[12] = int[12](63, 6, 91, 79, 102, 109, 125, 7, 127, 111, 119, 0);

vec3 vwCeil;    // ceiling light reaching the room
vec3 vwDay;     // daylight from the exterior window
vec3 vwAmb;     // what is left at night
vec3 vwClean;   // the cleaning light after hours
float vwXw;     // exterior window, metres along the back wall
float vwCleanX;

#define vwBox sdRBox2
#define vwSeg sdSeg2
// signed distance to an ellipse, first order (exact enough near its edge)
float vwEll(vec2 q, vec2 r) {
  float k = length(q / r);
  return (k - 1.0) * k / max(length(q / (r * r)), 1e-4);
}
float vwIn(float d, float aa) { return smoothstep(aa, -aa, d); }

// Light in the waiting room at a floor position.
vec3 vwLight(float X, float Z) {
  float dx = X - vwXw;
  float dz = VW_D - Z;
  float wd = 1.0 / (1.0 + 0.035 * dx * dx + 0.02 * dz * dz);
  vec2 cd = vec2(X - vwCleanX, Z - 7.35);
  return vwCeil + vwDay * (0.4 + 0.6 * wd) + vwAmb + vwClean * exp(-dot(cd, cd) * 0.14);
}

// The 8-Bit Woods courier, queuing like anyone else (a very rare visit: visaWindowDesk.ts). His own frames
// from pfTraveller.ts, untouched: 10x13 pixels, bottom row first, 3 bits a pixel (bit 3x = column x).
const int VW_CR_STAND[13] = int[13](2363904, 266752, 42542216, 323560944, 325670320, 40543360, 41231488, 11084800, 9511936, 3220480, 38347776, 4792320, 0);
const int VW_CR_WALK_A[13] = int[13](18874440, 262720, 38347912, 575219184, 592008624, 55223424, 58008704, 11084800, 9511936, 3220480, 38347776, 4792320, 0);
const int VW_CR_WALK_C[13] = int[13](18874440, 262720, 38347912, 310978032, 308893104, 40543360, 41231488, 11084800, 9511936, 3220480, 38347776, 4792320, 0);
int vwCourierRow(float frame, int y) {
  return frame > -1.5 ? VW_CR_STAND[y] : frame > -2.5 ? VW_CR_WALK_A[y] : VW_CR_WALK_C[y];
}

// A calm rounded figure (someone in the seats): q in metres, floor at y = 0.
float vwPerson(vec2 q, float h) {
  float head = length(q - vec2(0.0, h - 0.125)) - 0.125;
  float top = h - 0.5;
  float rad = mix(0.185, 0.23, clamp(q.y / top, 0.0, 1.0));
  float body = length(vec2(q.x, q.y - clamp(q.y, 0.0, top))) - rad;
  return min(head, max(body, -q.y));
}
${VW_FOLK}${VW_VISITORS}// One row of linked seats facing the window, some of them taken.
void vwChairs(inout vec3 col, vec2 r, float cam, float Zc, vec2 xr, float pm, float seats, float row) {
  vec2 m = vec2(r.x * Zc + cam, r.y * Zc + VW_EYE);
  if (m.y < 0.0 || m.y > 1.42 || m.x < xr.x || m.x > xr.y) return;
  float aa = pm * Zc;
  float cx = (m.x - xr.x) / 0.6;
  float ci = floor(cx);
  vec2 q = vec2((cx - ci - 0.5) * 0.6, m.y);
  vec3 L = vwLight(m.x, Zc);
  float k3 = mod(ci, 3.0);
  float legX = k3 < 0.5 ? q.x + 0.3 : (k3 > 1.5 ? q.x - 0.3 : 9.0);
  float metal = vwIn(abs(q.y - 0.36) - 0.022, aa);
  metal = max(metal, vwIn(max(abs(legX) - 0.022, q.y - 0.36), aa));
  metal = max(metal, vwIn(max(abs(legX) - 0.1, q.y - 0.03), aa));
  col = mix(col, vec3(0.2, 0.21, 0.23) * L, metal);
  vec3 shell = vec3(0.22, 0.38, 0.44);
  float bk = vwBox(q - vec2(0.0, 0.72), vec2(0.235, 0.2), 0.07);
  vec3 bkC = shell * L * (0.72 + 0.6 * (q.y - 0.52)) * vwRound(q.x / 0.3);
  bkC += shell * L * 0.5 * smoothstep(0.03, 0.0, abs(bk + 0.018)) * smoothstep(0.7, 0.92, q.y);
  bkC *= 1.0 - 0.5 * vwIn(vwBox(q - vec2(0.0, 0.8), vec2(0.075, 0.014), 0.014), aa);   // the hand slot
  col = mix(col, bkC, vwIn(bk, aa));
  col = mix(col, shell * (1.05 + 0.4 * smoothstep(0.44, 0.49, q.y)) * L, vwIn(vwBox(q - vec2(0.0, 0.455), vec2(0.25, 0.04), 0.03), aa));
  float hs = hash21(vec2(ci, row));
  float sit = smoothstep(hs, hs + 0.06, seats);
  if (sit > 0.0) {
    float hh = 0.74 + 0.1 * hash21(vec2(ci + 7.0, row));
    // seated: the same people as in the line, cut at the lap, reading something or looking at the number
    float id = ci * 5.0 + row * 13.0 + 3.0;
    VwLook k = vwLookOf(id);
    k.hem = 0.0;
    vec4 o = vwFolk(q - vec2(0.0, 0.44 - (1.46 - hh)), 1.46, k, 0.0, 0.0, 0.02 * smoothstep(0.7, 1.0, sin(u_time * 0.31 + id)), 0.0, id, aa);
    vec2 lp = q - vec2(0.0, 0.5);
    o.a *= step(0.45, q.y);
    vwPut(o, k.legs * (0.8 + 0.4 * smoothstep(0.42, 0.56, q.y)), vwBox(vec2(abs(lp.x) - 0.085, lp.y + 0.01), vec2(0.075, 0.06), 0.05), aa);
    vwPut(o, k.legs * 0.75, vwBox(vec2(abs(q.x) - 0.085, q.y - 0.25), vec2(0.045, 0.2), 0.02), aa);
    vwPut(o, vec3(0.08, 0.06, 0.05), vwBox(vec2(abs(q.x) - 0.088, q.y - 0.035), vec2(0.055, 0.035), 0.025), aa);
    vec2 pg = q - vec2(0.0, 0.71);
    vwPut(o, hs > 0.5 ? vec3(0.9, 0.89, 0.85) : vec3(0.3, 0.5, 0.58), max(vwBox(pg, vec2(0.12, 0.075), 0.008), 0.004 - abs(pg.x)), aa);
    col = mix(col, o.rgb * L, o.a * sit);
  }
}

// Seven-segment character: q.x in -0.5..0.5, q.y in -1..1. Returns distance to the lit strokes.
float vwSeven(vec2 q, int mask) {
  float d = 9.0;
  float h = max(abs(q.x) - 0.27, 0.0);
  if ((mask & 1) != 0) d = min(d, length(vec2(h, q.y - 0.84)));
  if ((mask & 64) != 0) d = min(d, length(vec2(h, q.y)));
  if ((mask & 8) != 0) d = min(d, length(vec2(h, q.y + 0.84)));
  float v = max(abs(abs(q.y) - 0.42) - 0.27, 0.0);
  float dr = length(vec2(q.x - 0.4, v));
  float dl = length(vec2(q.x + 0.4, v));
  if (q.y > 0.0) {
    if ((mask & 2) != 0) d = min(d, dr);
    if ((mask & 32) != 0) d = min(d, dl);
  } else {
    if ((mask & 4) != 0) d = min(d, dr);
    if ((mask & 16) != 0) d = min(d, dl);
  }
  return d;
}
// "A" and three digits, q in metres from the display's centre.
float vwNumber(vec2 q, float n, float aa) {
  float x = q.x - 0.03;
  if (x < -0.12 || x > 0.86 || abs(q.y) > 0.2) return 0.0;
  int slot = x < 0.14 ? 0 : int(floor((x - 0.19) / 0.22)) + 1;
  if (slot > 3) return 0.0;
  float cx = slot == 0 ? 0.0 : 0.08 + 0.22 * float(slot);
  int digit = 10;
  if (slot == 1) digit = int(mod(floor(n / 100.0), 10.0));
  if (slot == 2) digit = int(mod(floor(n / 10.0), 10.0));
  if (slot == 3) digit = int(mod(n, 10.0));
  float d = vwSeven(vec2((x - cx) / 0.18, q.y / 0.18), VW_SEG[digit]);
  return smoothstep(0.105 + aa / 0.18, 0.105 - aa / 0.18, d);
}
// One 5x5 dot-matrix cell: is the lamp at t (columns from the left, rows from the top) part of glyph g?
float vwDot(vec2 t, int g, float aa) {
  int ch = int(floor(t.x)) / 6;
  int cx = int(floor(t.x)) - ch * 6;
  int ry = int(floor(t.y));
  float lit = cx > 4 ? 0.0 : float((g >> ((4 - ry) * 5 + (4 - cx))) & 1);
  float dotD = length(fract(t) - 0.5);
  return smoothstep(0.42 + aa, 0.42 - aa, dotD) * (0.04 + 0.96 * lit) * (cx > 4 ? 0.0 : 1.0);
}

// "214b": q.y 0..1 over the cap height, the word runs x = 0..2.88. Returns distance to the strokes.
float vwLabel(vec2 q) {
  vec2 c2 = q - vec2(0.3, 0.69);
  float ang = atan(c2.x, c2.y);
  float d = (ang > -1.75 && ang < 2.2)
    ? abs(length(c2) - 0.3)
    : min(length(c2 - vec2(-0.2952, -0.0535)), length(c2 - vec2(0.2425, -0.1766)));
  d = min(d, vwSeg(q, vec2(0.5425, 0.5134), vec2(0.02, 0.0)));
  d = min(d, vwSeg(q, vec2(0.02, 0.0), vec2(0.62, 0.0)));
  vec2 a = q - vec2(0.86, 0.0);
  d = min(d, vwSeg(a, vec2(0.26, 0.0), vec2(0.26, 1.0)));
  d = min(d, vwSeg(a, vec2(0.26, 1.0), vec2(0.02, 0.76)));
  a = q - vec2(1.42, 0.0);
  d = min(d, vwSeg(a, vec2(0.46, 0.0), vec2(0.46, 1.0)));
  d = min(d, vwSeg(a, vec2(0.46, 1.0), vec2(0.0, 0.32)));
  d = min(d, vwSeg(a, vec2(0.0, 0.32), vec2(0.66, 0.32)));
  a = q - vec2(2.34, 0.0);
  d = min(d, vwSeg(a, vec2(0.0, 0.0), vec2(0.0, 1.0)));
  d = min(d, abs(length(a - vec2(0.27, 0.27)) - 0.27));
  return d;
}

${VW_MARK}
// the lighthouse's two beams on a poster (unit: half the poster's width)
float evBeam(vec2 u) { return abs(u.y - 0.1 * u.x) - 0.24 * abs(u.x); }
// The city through the exterior window. q in metres from its middle; sky: the light it lets in.
vec3 vwOutside(vec2 q, vec3 sky, float night, float dayL, float rain, float mist, float aa, float t) {
  float v = q.y / 0.78 * 0.5 + 0.5;
  vec3 c = mix(sky * 1.12, u_skyTop * (0.7 + 1.2 * dayL) + sky * 0.35, smoothstep(0.2, 1.05, v));
  // cloud, lit from under when the sun is low
  float cl = fbmt(vec2(q.x * 1.5 + t * 0.012, q.y * 3.6 + 4.0), ivec2(7, 3));
  c = mix(c, mix(u_horizon * (0.5 + 0.9 * dayL), sky, 0.35) * 1.15, smoothstep(0.48, 0.78, cl) * (0.55 - 0.3 * night));
  // the sun or the moon
  vec2 sd = q - vec2(0.38, mix(-0.12, 0.42, smoothstep(0.0, 0.25, u_sky.y)));
  float disc = vwIn(length(sd) - 0.062, aa) * step(0.0, u_sky.y);
  float clr = 1.0 - max(rain, mist);
  c += u_sunCol * (exp(-dot(sd, sd) * 9.0) * 0.3 * dayL + disc * mix(1.3, 0.9, u_sky.w)) * clr;
  // three ranks of buildings, paler with distance, their windows coming on toward evening
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float wd = 0.2 + 0.07 * fi;
    float x = q.x + fi * 0.071 + u_pointer.x * 0.01 * fi;
    float n = floor(x / wd), fx = fract(x / wd) - 0.5;
    float h1 = hash21(vec2(n, fi * 7.0 + 3.0)), h2 = hash21(vec2(n + 31.0, fi));
    float top = -0.2 - 0.17 * fi + 0.36 * h1 * (1.0 - 0.22 * fi);
    float hw = 0.5 - 0.1 * h2 * step(0.4, h2);
    float bd = max(q.y - top, (abs(fx) - hw) * wd);
    if (h2 > 0.72 && i < 2) bd = min(bd, vwSeg(vec2(fx * wd, q.y), vec2(0.0, top), vec2(0.0, top + 0.14)) - 0.004);
    vec3 bc = mix(u_skyTop * 0.4 + sky * (0.34 - 0.11 * fi), sky * 0.8, mist * (0.75 - 0.2 * fi));
    bc *= 0.82 + 0.3 * smoothstep(0.5, -0.5, fx);
    vec2 wg = vec2(fx * wd / 0.04, q.y / 0.058);
    vec2 wi = floor(wg), wf = abs(fract(wg) - 0.5);
    float on = step(mix(0.93, 0.5, smoothstep(0.05, 0.55, night)) + 0.24 * smoothstep(0.7, 1.0, night), hash21(wi + vec2(n * 13.0, fi * 5.0)));
    float pane = step(wf.x, 0.27) * step(wf.y, 0.3) * step((abs(fx) + 0.07) * wd, hw * wd) * step(q.y, top - 0.03) * (1.0 - 0.75 * mist);
    bc = mix(bc, mix(bc * 0.72, vec3(1.0, 0.74, 0.4) * (0.35 + 0.75 * night), on), pane * (1.0 - smoothstep(0.02, 0.05, aa)));
    c = mix(c, bc, vwIn(bd, aa));
    if (h2 > 0.72 && i < 2) c += vec3(1.0, 0.18, 0.12) * exp(-length(vec2(fx * wd, q.y - top - 0.14)) * 60.0) * (0.3 + 0.7 * smoothstep(0.2, 0.9, sin(t * 1.3 + n))) * (0.25 + night);
  }
  // a flag on the nearest roof
  vec2 fq = q - vec2(-0.45, -0.38);
  c = mix(c, vec3(0.7, 0.7, 0.7) * (0.25 + dayL), vwIn(vwSeg(fq, vec2(0.0), vec2(0.0, 0.52)) - 0.007, aa));
  float wv = 0.022 * sin(fq.x * 17.0 - t * 2.1) * smoothstep(0.0, 0.2, fq.x);
  vec2 fl = fq - vec2(0.137, 0.42 + wv);
  vec3 fc = abs(fl.y) < 0.028 ? vec3(0.92, 0.88, 0.78) : vec3(0.16, 0.42, 0.44);
  c = mix(c, fc * (0.22 + 0.8 * dayL) * (0.9 + 0.25 * cos(fq.x * 17.0 - t * 2.1)), vwIn(vwBox(fl, vec2(0.13, 0.082), 0.0), aa));
  return c;
}
vec3 renderVisaWindow(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  float hw = asp * 0.5;
  vec2 p = vec2((uv.x - 0.5) * asp, uv.y - 0.5);
  float px = 1.0 / u_resolution.y;
  float night = u_sky.x;
  float lay = smoothstep(0.5, 1.3, asp);          // 0: phone held upright, 1: desktop
  float f = mix(0.8, 1.1, lay);                   // a wider lens on a narrow screen
  float low = mod(u_vwA.y, 2.0);
  float rain = u_vwC.z;
  float mist = u_vwC.w;
  float closed = smoothstep(0.72, 0.95, night);
  float t = u_time;

  // ---- light -----------------------------------------------------------
  float warmth = u_vwC.y;
  float dayL = smoothstep(0.3, 0.78, u_sky.z) * (1.0 - 0.4 * rain - 0.25 * mist);
  vec3 dayC = mix(vec3(1.0), mix(u_horizon, u_sunCol, 0.55), 0.7);
  dayC = mix(dayC, vec3(0.7, 0.76, 0.84), max(rain, mist) * 0.7);
  float ceilOn = mix(0.5, 0.86, smoothstep(0.1, 0.5, night)) * (1.0 - closed);
  float evening = smoothstep(0.1, 0.5, night);
  vec3 ceilC = mix(vec3(0.96, 0.96, 0.92), vec3(1.0, 0.75, 0.47), 0.16 + 0.56 * evening + 0.2 * warmth) * (0.97 + 0.06 * warmth);
  vwCeil = ceilC * ceilOn * 0.96;
  vwDay = dayC * dayL * 1.5;
  vwAmb = mix(vec3(0.03, 0.035, 0.05), vec3(0.055, 0.075, 0.12), closed) + u_skyMid * 0.1;
  vwClean = vec3(1.0, 0.93, 0.8) * closed * 0.55;
  vwXw = mix(-2.45, -6.0, lay);
  vwCleanX = lay > 0.5 ? 3.6 : 1.2;
  vec3 roomSpill = vwCeil + vwDay * 0.62 + vwAmb;                   // what the room throws back at the booth
  float lampOn = 0.3 + 0.7 * smoothstep(0.15, 0.6, night);
  vec3 lampC = vec3(1.0, 0.8, 0.56);
  vec3 boothL = lampC * (0.5 + 0.55 * lampOn) * (0.96 + 0.08 * warmth) + roomSpill * 0.34;

  // ---- layout ----------------------------------------------------------
  float mt = mix(0.015, 0.028, lay);              // mullion width
  float fx = min(hw - 0.012, 1.12);
  float paneX = fx - mt;
  float yC = -0.205;                              // far edge of the counter, foot of the glass
  float sill = 0.022;
  float yTop = 0.418;
  float tw = mix(0.075, 0.13, lay);               // half width of the pass-through tray
  vec2 pn = p - u_pointer * vec2(0.004, 0.0015);  // things on the counter sit nearest
  float cs = mix(0.62, 1.0, lay);
  float cupX = -min(0.52, hw - 0.135 * cs - 0.018);
  vec2 cq = (pn - vec2(cupX, -0.335)) / cs;
  float bs = mix(0.78, 1.0, lay);
  float btnX = min(0.5, hw - 0.1 * bs - 0.016);
  vec2 bq = (pn - vec2(btnX, ${VW_BASE_Y.toFixed(3)})) / bs;

  // ---- the cup, first: where it is solid nothing behind it is drawn ------
  float cupA = 0.0;
  vec3 cupC = vec3(0.0);
  float cupH = 0.33;
  if (abs(cq.x - 0.04) < 0.24 && cq.y > -0.03 && cq.y < 0.38) {
    float aa = px / cs;
    float wy = mix(0.106, 0.135, clamp(cq.y / cupH, 0.0, 1.0));
    float foot = -0.02 * sqrt(max(0.0, 1.0 - cq.x * cq.x / (0.106 * 0.106)));
    float body = max(abs(cq.x) - wy, max(cq.y - cupH, foot - cq.y));
    float rimD = vwEll(cq - vec2(0.0, cupH), vec2(0.135, 0.03));
    vec3 cream = vec3(0.9, 0.86, 0.78);
    // handle
    vec2 hq = cq - vec2(0.152, cupH * 0.53);
    float hd = abs(vwEll(hq, vec2(0.056, 0.088))) - 0.0165;
    float hA = vwIn(hd, aa) * step(0.1, cq.x);
    cupC = cream * boothL * (0.55 + 0.4 * smoothstep(-0.09, 0.09, hq.y) - 0.25 * smoothstep(0.02, 0.07, hq.x)) + roomSpill * 0.1 * smoothstep(0.03, 0.07, hq.x);
    cupA = hA;
    // body
    float nx = clamp(cq.x / wy, -1.0, 1.0);
    float nz = sqrt(1.0 - nx * nx);
    float diff = clamp(-nx * 0.55 + nz * 0.82, 0.0, 1.0);
    vec3 bc = cream;
    vec3 teal = vec3(0.2, 0.4, 0.44);
    float bandY = cq.y - foot * 0.6;
    bc = mix(bc, teal, vwIn(abs(bandY - 0.062) - 0.022, aa));
    bc = mix(bc, teal, vwIn(vwMark((cq - vec2(0.0, 0.205)) / 0.058) * 0.058, aa) * 0.9);
    vec3 bodyC = bc * boothL * (0.36 + 0.66 * diff) * (0.86 + 0.14 * smoothstep(0.0, cupH, cq.y));
    bodyC += lampC * lampOn * 0.16 * exp(-pow((nx + 0.4) / 0.13, 2.0));
    bodyC += roomSpill * cream * 0.22 * smoothstep(0.55, 1.0, nx);
    float bA = vwIn(min(body, rimD), aa);
    cupC = mix(cupC, bodyC, bA);
    cupA = max(cupA, bA);
    // rim, the far inside wall and the coffee
    float rimA = vwIn(rimD, aa);
    cupC = mix(cupC, cream * boothL * (0.86 + 0.14 * diff), rimA);
    vec2 oq = cq - vec2(0.0, cupH);
    float inner = vwIn(vwEll(oq, vec2(0.1235, 0.0245)), aa);
    cupC = mix(cupC, cream * boothL * (0.46 + 0.3 * smoothstep(-0.02, 0.025, oq.y)), inner);
    vec2 fq = oq + vec2(0.0, 0.011);
    float coffee = inner * vwIn(vwEll(fq, vec2(0.119, 0.0215)), aa);
    vec3 cof = vec3(0.19, 0.105, 0.055) * boothL * (0.75 + 0.5 * smoothstep(-0.02, 0.02, fq.y));
    cof += lampC * (0.1 + 0.16 * lampOn) * exp(-dot((fq - vec2(-0.035, 0.004)) / vec2(0.04, 0.0065), (fq - vec2(-0.035, 0.004)) / vec2(0.04, 0.0065)));
    cof += roomSpill * 0.07 * smoothstep(0.0, 0.02, fq.y);
    cupC = mix(cupC, cof, coffee);
  }

  // ---- the button --------------------------------------------------------
  float btnA = 0.0;
  vec3 btnC = vec3(0.0);
  if (abs(bq.x) < 0.125 && bq.y > -0.015 && bq.y < 0.2) {
    float aa = px / bs;
    float press = u_vwA.z;
    // housing: a low front face and a top panel tilted toward the seat
    float front = vwBox(bq - vec2(0.0, 0.016), vec2(0.1, 0.021), 0.008);
    float taper = mix(1.0, 0.93, clamp((bq.y - 0.03) / 0.125, 0.0, 1.0));
    float panel = vwBox(vec2(bq.x / taper, bq.y - 0.095), vec2(0.1, 0.064), 0.022);
    btnC = vec3(0.075, 0.078, 0.088) * boothL * (0.7 + 0.5 * smoothstep(0.0, 0.035, bq.y));
    btnA = vwIn(front, aa);
    float pA = vwIn(panel, aa);
    vec3 panelC = vec3(0.17, 0.175, 0.19) * boothL * (0.8 + 0.5 * smoothstep(0.03, 0.16, bq.y));
    panelC += vec3(0.22) * boothL * vwIn(abs(panel + 0.005) - 0.0022, aa) * smoothstep(0.1, 0.03, bq.y);
    btnC = mix(btnC, panelC, pA);
    btnA = max(btnA, pA);
    // bezel
    vec2 fc0 = vec2(0.0, 0.098);
    vec2 e = bq - fc0;
    float bez = vwEll(e, vec2(0.083, 0.0605));
    float bang = 0.5 + 0.5 * dot(normalize(e + 1e-5), vec2(-0.6, 0.8));
    btnC = mix(btnC, vec3(0.58, 0.6, 0.64) * boothL * (0.45 + 0.75 * bang), vwIn(bez, aa));
    btnC = mix(btnC, vec3(0.02, 0.018, 0.018), vwIn(vwEll(e, vec2(0.0745, 0.054)), aa));
    // plunger: side wall, then the domed face
    float dy = 0.021 * (1.0 - 0.72 * press);
    vec2 rr = vec2(0.068, 0.049);
    vec2 ef = e - vec2(0.0, dy);
    float faceD = vwEll(ef, rr);
    float wall = min(min(vwEll(e, rr), faceD), max(abs(e.x) - rr.x, max(-e.y, e.y - dy)));
    float wnx = clamp(e.x / rr.x, -1.0, 1.0);
    vec3 red = vec3(0.9, 0.105, 0.07);
    btnC = mix(btnC, red * boothL * (0.2 + 0.24 * clamp(0.6 - wnx * 0.5, 0.0, 1.0)), vwIn(wall, aa));
    float fA = vwIn(faceD, aa);
    if (fA > 0.0) {
      vec2 fn = ef / rr;
      float r2 = dot(fn, fn);
      vec3 fcCol = red * boothL * mix(1.08, 0.62, r2) * (1.0 - 0.1 * press);
      fcCol *= 0.9 + 0.2 * clamp(dot(fn, vec2(-0.55, 0.75)), -1.0, 1.0);
      vec2 hl = (ef - vec2(-0.018, 0.024)) / vec2(0.034, 0.011);
      fcCol += vec3(1.0, 0.93, 0.88) * boothL * 0.42 * exp(-dot(hl, hl) * 1.6);
      fcCol += vec3(1.0, 0.8, 0.7) * boothL * 0.12 * smoothstep(0.82, 0.95, r2) * smoothstep(0.0, -0.6, fn.y);
      fcCol += roomSpill * 0.1 * smoothstep(0.4, 1.0, fn.y) * (1.0 - smoothstep(0.75, 1.0, r2) * 0.5);
      // the label, flattened with the tilt of the face
      float hcap = 0.0335;
      vec2 lq = vec2(ef.x / hcap + 1.44, (ef.y + 0.001) / (hcap * 0.78) + 0.5);
      float ld = vwLabel(lq);
      float la = px / (bs * hcap * 0.78);
      fcCol = mix(fcCol, vec3(0.98, 0.96, 0.92) * (0.72 + 0.4 * boothL), smoothstep(0.105 + la * 0.7, 0.105 - la * 0.7, ld) * 0.96);
      btnC = mix(btnC, fcCol, fA);
    }
  }

  bool pane = abs(p.x) < paneX && p.y > yC + sill && p.y < yTop;
  vec3 col;

  if (pane && cupA < 0.995 && btnA < 0.995) {
    // =====================================================================
    // Beyond the glass
    // =====================================================================
    vec2 r = vec2(p.x, p.y - VW_YH) / f;
    float cam = u_pointer.x * 0.06;
    float pm = px / f;                             // one pixel, in metres per metre of depth
    float Y = r.y * VW_D;
    float Z = VW_D;
    int surf = 0;                                  // 0 back wall, 1 floor, 2 ceiling
    if (Y < -VW_EYE) { surf = 1; Z = -VW_EYE / r.y; }
    else if (Y > VW_TOP) { surf = 2; Z = VW_TOP / r.y; }
    float X = r.x * Z + cam;
    float aaW = pm * VW_D;
    vec3 L = vwLight(X, Z);
    float seats = u_vwB.w;
    float glow = u_vwA.w;
    float xClock = mix(-0.78, -1.15, lay);
    float xSign = mix(0.72, 1.15, lay);
    float ySign = 1.13;
    vec2 qHead = ${v2(VW_LINE.head)};
    vec2 qTail = ${v2(VW_LINE.tail)};
    vec2 qDir = (qTail - qHead) * 0.25;                 // one place in the line
    float qStep = length(qDir);
    float xDoor = mix(3.3, 5.9, lay);
    float wide = smoothstep(0.55, 0.8, lay);       // room for the notice board and the DipLoFi device
    vec3 amber = vec3(1.0, 0.6, 0.17);
    float signOn = (1.0 - closed) * (1.0 + 0.3 * glow) + closed * 0.4;
    float clearSky = 1.0 - max(rain, mist);
    float sunS = smoothstep(0.02, 0.12, u_sky.y) * mix(dayL, 0.3, u_sky.w) * clearSky;
    vec3 sunC = mix(mix(u_horizon, u_sunCol, 0.6) * 1.5, vec3(0.42, 0.52, 0.72), u_sky.w);
    vec3 skyGlass = mix(u_horizon, u_skyMid, 0.4) * (0.75 + 0.9 * dayL) + u_skyTop * 0.6;
    skyGlass = mix(skyGlass, vec3(0.62, 0.66, 0.7) * (0.25 + 1.1 * dayL), max(rain * 0.6, mist * 0.85));

    if (surf == 1) {
      // ---- floor: big pale tiles, a soft shine of the far wall ----------
      float aaX = pm * Z;
      float aaZ = pm * Z * Z / VW_EYE;
      vec2 tq = vec2(X, Z) / 0.9;
      float cs2 = sin(PI * tq.x) * sin(PI * tq.y);
      float soft = max(aaX, aaZ) * 3.5;
      float chk = mix(0.5, smoothstep(-soft, soft, cs2), 1.0 - smoothstep(0.08, 0.4, aaZ));
      vec3 alb = mix(vec3(0.4, 0.41, 0.415), vec3(0.475, 0.47, 0.45), chk);
      if (low < 0.5) {
        // terrazzo: chips of three stones, and the brass strips between the tiles
        float near = 1.0 - smoothstep(0.012, 0.05, aaZ);
        vec2 tz = vec2(X, Z) * 19.0;
        vec2 ti = floor(tz);
        float th = hash21(ti + 40.0);
        vec2 tj = fract(tz) - 0.5 - (vec2(hash21(ti + 3.0), hash21(ti + 71.0)) - 0.5) * 0.5;
        float chip = smoothstep(0.34, 0.2, length(tj * vec2(1.0, 0.8 + th))) * step(0.42, th);
        alb = mix(alb, th > 0.86 ? vec3(0.62, 0.42, 0.33) : th > 0.64 ? vec3(0.22, 0.27, 0.3) : vec3(0.7, 0.69, 0.65), chip * near * 0.5);
        vec2 gj = abs(fract(tq) - 0.5);
        alb = mix(alb, vec3(0.52, 0.43, 0.25), max(vwIn((0.5 - gj.x) * 0.9 - 0.008, aaX), vwIn((0.5 - gj.y) * 0.9 - 0.008, aaZ) * near) * 0.5);
      }
      // floor markers: a wait line and a square for each place in the queue
      vec2 fv = vec2(X, Z) - qHead;
      float along = dot(fv, qDir) / (qStep * qStep);
      float across = (fv.x * qDir.y - fv.y * qDir.x) / qStep;
      float line = vwIn(abs(Z - qHead.y + 0.75) - 0.05, aaZ) * vwIn(abs(X - qHead.x + 0.2) - 0.6, aaX);
      vec2 mk = vec2((fract(along + 0.5) - 0.5) * qStep, across);
      float aaM = max(aaX, aaZ);
      float sq = vwIn(abs(max(abs(mk.x), abs(mk.y)) - 0.21) - 0.022, aaM) * step(-0.5, along) * step(along, 4.5) * (1.0 - smoothstep(0.03, 0.12, aaM));
      alb = mix(alb, vec3(0.8, 0.66, 0.2), clamp(line + sq * 0.6, 0.0, 1.0) * 0.75);
      col = alb * L;
      // sun or moon through the exterior window, laid along the floor
      float su = X - vwXw - (VW_D - Z) * 0.42;
      float sunPatch = smoothstep(0.92, 0.74, abs(su)) * smoothstep(VW_D - 4.6, VW_D - 3.7, Z);
      sunPatch *= 1.0 - 0.75 * smoothstep(0.08, 0.03, abs(su)) - 0.6 * smoothstep(0.12, 0.05, abs(Z - (VW_D - 2.1)));
      col += alb * sunC * max(sunPatch, 0.0) * sunS * 0.9;
      // polish
      float Yr = -VW_EYE - r.y * (VW_D - Z);
      float Xr = r.x * VW_D + cam;
      // the far wall upside down in it, and more of everything the shallower the look
      float fres = 0.12 + 0.2 * smoothstep(3.5, 10.0, Z);
      vec3 shine = mix(vec3(0.25, 0.33, 0.34), vec3(0.8, 0.765, 0.69), smoothstep(-0.55, -0.3, Yr)) * vwLight(Xr, VW_D) * 0.62 * smoothstep(-1.5, -1.1, Yr);
      shine += skyGlass * smoothstep(1.5, 0.4, abs(Xr - vwXw)) * smoothstep(1.5, 0.5, abs(Yr - 0.45));
      shine += amber * signOn * 0.35 * smoothstep(1.3, 0.5, abs(Xr - xSign)) * smoothstep(0.8, 0.2, abs(Yr - ySign));
      shine += vec3(0.2, 0.8, 0.45) * 0.3 * smoothstep(0.7, 0.2, abs(Xr - xDoor)) * smoothstep(0.5, 0.1, abs(Yr - 1.07));
      shine += vwCeil * 0.5 * smoothstep(0.2, 1.4, Yr);
      float rip = 0.86 + 0.28 * noiset(vec2(X * 2.1, Z * 5.0), ivec2(17, 60));
      if (u_evE.x > 5.5 && u_evE.x < 6.5) {
        // where the polisher has been, it gleams
        float bx = vvPolishX(u_evE.y, lay);
        float done = smoothstep(bx - 0.5, bx - 0.1, X) * smoothstep(0.62, 0.5, abs(Z - 6.2 - 0.05 * sin(X * 9.0)));
        fres *= 1.0 + 2.2 * done * u_evE.w;
        col += vec3(0.3, 0.34, 0.4) * done * u_evE.w * 0.12;
        // the machine's own headlamp, on the floor in front of it
        vec2 hl = (vec2(X, Z) - vec2(bx - 1.15, 6.15)) / vec2(0.95, 0.6);
        col += alb * vec3(1.0, 0.92, 0.75) * exp(-dot(hl, hl)) * 0.75 * u_evE.w;
      }
      col += shine * fres * rip;
      // contact shadows under the queue
      float sh = 0.0;
      for (int i = 0; i < 7; i++) {
        vec4 fg = u_vwFig[i];
        vec2 sd = vec2(X - fg.x, Z - fg.y) / vec2(0.36, 0.3);
        sh = max(sh, fg.z * smoothstep(1.0, 0.25, length(sd)));
      }
      if (u_evE.x > 0.5) sh = max(sh, vvShadow(vec2(X, Z), lay, vec2(xDoor, 10.1)));
      col *= 1.0 - 0.42 * sh;
      col *= 1.0 - 0.25 * exp(-(VW_D - Z) * 2.2);
    } else if (surf == 2) {
      // ---- ceiling: tiles and light panels ------------------------------
      float aaX = pm * Z;
      float aaZ = pm * Z * Z / VW_TOP;
      vec2 cq2 = vec2(X / 2.4, Z / 2.1);
      vec2 cf = (fract(cq2) - 0.5) * vec2(2.4, 2.1);
      float pan = vwIn(abs(cf.x) - 0.62, aaX) * vwIn(abs(cf.y) - 0.3, aaZ);
      vec2 cid = floor(cq2);
      float mine = (cid.x == floor(vwCleanX / 2.4) && cid.y == 3.0) ? 1.0 : 0.0;
      col = vec3(0.74, 0.74, 0.71) * (L * 0.62 + vwCeil * 0.25);
      col *= 1.0 - 0.07 * vwIn(abs(fract(X / 1.2) - 0.5) * 1.2 - 0.02, aaX * 1.5) * (1.0 - smoothstep(0.02, 0.1, aaX));
      vec3 panelC = ceilC * (ceilOn * 2.3 + closed * mine * 1.5) + vec3(0.2, 0.21, 0.23) * (L + 0.05);
      // the prismatic cover, its frame, and the light it throws on the tiles round it
      float cell = max(smoothstep(0.42, 0.5, abs(fract(cf.x / 0.155) - 0.5)), smoothstep(0.42, 0.5, abs(fract(cf.y / 0.15) - 0.5)));
      panelC *= 1.0 - 0.22 * cell * (1.0 - smoothstep(0.02, 0.06, aaZ));
      float pd = vwBox(cf, vec2(0.62, 0.3), 0.0);
      col += ceilC * (ceilOn + closed * mine) * 0.5 * exp(-max(pd, 0.0) * 5.0);
      col = mix(col, vec3(0.5, 0.5, 0.48) * (L + 0.1), vwIn(abs(pd - 0.02) - 0.022, aaZ) * 0.8);
      col = mix(col, panelC, pan);
      // an air vent and a sprinkler in the tiles between
      vec2 vf = (fract(cq2 + vec2(0.5, 0.0)) - 0.5) * vec2(2.4, 2.1);
      float vent = vwBox(vf, vec2(0.24, 0.24), 0.02);
      if (mod(cid.x + cid.y, 3.0) < 0.5) col = mix(col, vec3(0.42) * (L + 0.05) * (0.6 + 0.6 * step(0.5, fract(vf.y * 14.0))), vwIn(vent, aaZ));
      col *= 1.0 - 0.3 * exp(-(VW_D - Z) * 1.6);
    } else {
      // ---- back wall ----------------------------------------------------
      vec3 alb = vec3(0.8, 0.765, 0.69);
      alb = mix(alb, vec3(0.38, 0.47, 0.48), vwIn(Y + 0.42, aaW));
      alb = mix(alb, vec3(0.66, 0.63, 0.57), vwIn(abs(Y + 0.42) - 0.035, aaW));
      alb = mix(alb, vec3(0.16, 0.17, 0.18), vwIn(Y + VW_EYE - 0.11, aaW));
      float ao = 1.0 - 0.24 * exp(-(VW_TOP - Y) * 3.0) - 0.3 * exp(-(Y + VW_EYE) * 3.5);
      alb *= 0.975 + 0.05 * noiset(vec2(X, Y) * 5.0, ivec2(33, 2));
      if (Y < -0.46 && Y > -1.3) alb *= 1.0 - 0.1 * vwIn(abs(abs(fract(X / 1.5) - 0.5) * 1.5 - 0.68) - 0.012, aaW) - 0.07 * vwIn(abs(abs(Y + 0.88) - 0.34) - 0.01, aaW) * step(abs(fract(X / 1.5) - 0.5) * 1.5, 0.68);
      // pools of light under each ceiling panel
      float scal = 0.5 + 0.5 * cos((X / 2.4 - 0.5) * TAU);
      col = alb * L * ao * (1.0 + 0.16 * scal * smoothstep(-0.8, 1.65, Y));
      alb *= 0.96;
      // daylight spilling across the wall beside the window
      col += alb * sunC * sunS * 0.16 * exp(-abs(X - vwXw - 1.6) * 0.8) * smoothstep(-1.45, 0.6, Y);

      vec2 q = vec2(X - vwXw, Y - 0.45);
      if (abs(q.x) < 1.0 && abs(q.y) < 0.95) {
        // exterior window: the only weather the room gets
        float fr = vwBox(q, vec2(0.93, 0.88), 0.02);
        col = mix(col, vec3(0.82, 0.81, 0.78) * L, vwIn(fr, aaW));
        float gl = vwBox(q, vec2(0.83, 0.78), 0.0);
        if (gl < aaW) {
          vec3 wc = vwOutside(q, skyGlass, night, dayL, rain, mist, aaW, t);
          if (u_vwA.y > 1.5) wc += vec3(0.95, 0.93, 0.88) * starCell(q + 3.0, 9.0, 0.11 / aaW, 5.0) * night * 0.7;
          if (rain > 0.01) {
            vec2 g = vec2(q.x * 26.0, q.y * 2.2);
            float rn = hash11(floor(g.x) + 3.7);
            float fall = fract(g.y + t * (0.22 + 0.25 * rn) + rn * 7.0);
            float streak = smoothstep(0.5, 0.2, abs(fract(g.x) - 0.5)) * smoothstep(0.0, 0.1, fall) * smoothstep(0.55, 0.1, fall) * step(0.45, rn);
            wc += vec3(0.75, 0.82, 0.9) * streak * rain * (0.08 + 0.16 * dayL);
          }
          wc = mix(wc, vec3(0.8, 0.79, 0.75) * (L * 0.5 + skyGlass * 0.4), step(0.42, q.y) * (0.35 + 0.5 * step(fract(q.y * 11.0), 0.62)));
          wc += vec3(0.8, 0.9, 1.0) * 0.05 * smoothstep(0.1, 0.0, abs(q.x * 0.7 - q.y * 0.5 + 0.2)) * (0.4 + dayL);
          float bars = min(abs(q.x), abs(q.y + 0.1)) - 0.028;
          wc = mix(wc, vec3(0.8, 0.79, 0.76) * L, vwIn(bars, aaW));
          col = mix(col, wc, vwIn(gl, aaW));
        }
        // the frame's own thickness, and three small pots on the ledge
        col *= 1.0 - 0.35 * smoothstep(0.05, 0.0, abs(gl)) * step(0.0, gl);
        for (int k = 0; k < 3; k++) {
          vec2 pq = q - vec2(-0.55 + 0.2 * float(k), -0.78);
          float ph = 0.1 + 0.03 * float(k % 2);
          col = mix(col, vec3(0.22, 0.4, 0.26) * (L * 0.7 + skyGlass * 0.2) * (0.7 + 0.5 * step(0.0, sin(atan(pq.y - ph, pq.x) * 9.0))), vwIn(length(pq - vec2(0.0, ph + 0.03)) - 0.07 + 0.015 * sin(atan(pq.y - ph, pq.x) * 9.0), aaW));
          col = mix(col, (k == 1 ? vec3(0.75, 0.72, 0.65) : vec3(0.66, 0.36, 0.24)) * L * vwRound(pq.x / 0.06), vwIn(vwBox(pq - vec2(0.0, ph * 0.5), vec2(0.052 + 0.1 * (pq.y - ph * 0.5) * 0.6, ph * 0.5), 0.01), aaW));
        }
      } else if (wide > 0.0 && abs(X + 3.4) < 1.0 && abs(Y - 0.35) < 0.72) {
        // notice board: paper and pins, nothing legible from this seat
        q = vec2(X + 3.4, Y - 0.35);
        float fr = vwBox(q, vec2(0.93, 0.66), 0.015);
        vec3 bc = vec3(0.42, 0.31, 0.2);
        float cork = vwBox(q, vec2(0.87, 0.6), 0.0);
        bc = mix(bc, vec3(0.6, 0.47, 0.33), vwIn(cork, aaW));
        vec2 g = (q + vec2(0.87, 0.6)) / vec2(0.435, 0.4);
        vec2 gi = floor(g);
        float hs = hash21(gi + 11.0);
        vec2 nq = (fract(g) - 0.5) * vec2(0.435, 0.4) - (vec2(hash21(gi + 3.0), hash21(gi + 5.0)) - 0.5) * 0.06;
        vec2 nh = vec2(0.12 + 0.06 * hash21(gi + 7.0), 0.13 + 0.04 * hs);
        float note = vwBox(nq, nh, 0.004);
        if (hs > 0.16 && note < aaW && cork < 0.0) {
          vec3 paper = hs > 0.8 ? vec3(0.93, 0.87, 0.6) : (hs > 0.62 ? vec3(0.72, 0.82, 0.88) : vec3(0.92, 0.91, 0.87));
          float lines = step(fract((nq.y + nh.y) * 34.0), 0.42) * step(abs(nq.x), nh.x - 0.025 - 0.05 * hash11(floor((nq.y + nh.y) * 34.0) + hs * 9.0)) * step(nq.y, nh.y - 0.05);
          paper = mix(paper, paper * 0.62, lines * (1.0 - smoothstep(0.012, 0.03, aaW)) * 0.8 + 0.12 * smoothstep(0.012, 0.03, aaW));
          paper = mix(paper, vec3(0.3, 0.42, 0.5), step(nh.y - 0.04, nq.y) * step(0.5, hash21(gi + 17.0)));
          paper = mix(paper, vec3(0.75, 0.3, 0.25), vwIn(length(nq - vec2(0.0, nh.y - 0.018)) - 0.014, aaW));
          bc = mix(bc, paper, vwIn(note, aaW));
        }
        col = mix(col, bc * L, vwIn(fr, aaW) * wide);
      } else if (abs(X - xClock) < 0.34 && abs(Y - ySign) < 0.34) {
        // wall clock on the listener's own time
        q = vec2(X - xClock, Y - ySign);
        float rad = length(q);
        col = mix(col, vec3(0.1, 0.1, 0.11) * L, vwIn(rad - 0.29, aaW));
        vec3 face = vec3(0.93, 0.91, 0.85) * (L * 0.9 + 0.04);
        float a12 = (fract(atan(q.x, q.y) / TAU * 12.0 + 0.5) - 0.5) * (TAU / 12.0) * rad;
        float tick = vwIn(abs(a12) - 0.011, aaW) * step(0.2, rad) * step(rad, 0.238);
        face = mix(face, vec3(0.15), tick * 0.85);
        float hand = 9.0;
        float hr = u_vwA.x;
        vec2 dh = vec2(sin(TAU * hr / 12.0), cos(TAU * hr / 12.0));
        vec2 dm = vec2(sin(TAU * fract(hr)), cos(TAU * fract(hr)));
        hand = min(hand, vwSeg(q, -dh * 0.03, dh * 0.145) - 0.016);
        hand = min(hand, vwSeg(q, -dm * 0.04, dm * 0.215) - 0.0105);
        hand = min(hand, rad - 0.024);
        face = mix(face, vec3(0.09, 0.09, 0.1), vwIn(hand, aaW));
        col = mix(col, face, vwIn(rad - 0.255, aaW));
      } else if (abs(X - xSign) < 1.05 && abs(Y - ySign) < 0.4) {
        // ticket display
        q = vec2(X - xSign, Y - ySign);
        float pd = vwBox(q, vec2(0.97, 0.33), 0.03);
        col += amber * signOn * 0.05 * exp(-max(pd, 0.0) * 9.0) * (1.0 + 2.0 * glow);
        col = mix(col, vec3(0.07, 0.07, 0.078) * (L + 0.1), vwIn(pd, aaW));
        if (vwBox(q, vec2(0.92, 0.28), 0.0) < 0.0) {
          vec3 sc = vec3(0.016, 0.016, 0.02);
          float open = 1.0 - closed;
          if (open > 0.0) {
            vec2 tt = vec2((q.x + 0.86) / 0.042, (0.105 - q.y) / 0.042);
            if (tt.x >= 0.0 && tt.x < 17.0 && tt.y >= 0.0 && tt.y < 5.0) sc += amber * vwDot(tt, VW_NOW[int(tt.x) / 6], aaW / 0.042) * 1.2 * open;
            float num = 0.0;
            for (int k = 0; k < 2; k++) {
              float wgt = k == 0 ? u_vwB.z : 1.0 - u_vwB.z;
              if (wgt > 0.001) num += wgt * vwNumber(q, k == 0 ? u_vwB.x : u_vwB.y, aaW);
            }
            sc += mix(amber, vec3(1.0, 0.8, 0.45), 0.35) * num * 1.25 * open * (1.0 + 0.25 * glow);
          }
          if (closed > 0.0) {
            vec2 tt = vec2((q.x + 0.8225) / 0.047, (0.1175 - q.y) / 0.047);
            if (tt.x >= 0.0 && tt.x < 35.0 && tt.y >= 0.0 && tt.y < 5.0) sc += amber * vwDot(tt, VW_SHUT[int(tt.x) / 6], aaW / 0.047) * 0.5 * closed;
          }
          col = sc;
        }
      } else if (wide > 0.0 && abs(X - 3.0) < 0.76 && abs(Y - 0.56) < 0.5) {
        // two framed travel posters: a lake under a mountain, and a lighthouse
        float wh = step(3.0, X);
        q = vec2(X - 2.64 - 0.72 * wh, Y - 0.56);
        float fr = vwBox(q, vec2(0.31, 0.43), 0.01);
        col *= 1.0 - 0.3 * wide * smoothstep(0.1, 0.0, vwBox(q - vec2(0.03, -0.04), vec2(0.31, 0.43), 0.02));
        vec3 pc = vec3(0.13, 0.1, 0.085);
        float art = vwBox(q, vec2(0.275, 0.395), 0.0);
        if (art < aaW) {
          vec3 a;
          vec2 u = q / 0.275;                                   // x -1..1, y -1.44..1.44
          float ab = aaW / 0.275;
          if (wh < 0.5) {
            a = mix(vec3(0.95, 0.72, 0.45), vec3(0.3, 0.55, 0.62), smoothstep(-0.1, 1.3, u.y));
            a = mix(a, vec3(0.98, 0.9, 0.68), vwIn(length(u - vec2(0.45, 0.72)) - 0.2, ab));
            float mt2 = u.y - 0.62 + abs(u.x + 0.22) * 0.95;
            a = mix(a, u.x > -0.22 + 0.12 * sin(u.y * 9.0) ? vec3(0.27, 0.32, 0.45) : vec3(0.4, 0.46, 0.58), vwIn(mt2, ab));
            a = mix(a, vec3(0.96, 0.95, 0.92), vwIn(max(mt2, 0.24 + 0.07 * sin(u.x * 26.0) - u.y), ab));
            a = mix(a, vec3(0.13, 0.27, 0.25), vwIn(u.y + 0.2 - 0.09 * abs(sin(u.x * 9.0)), ab));
            a = mix(a, vec3(0.2, 0.46, 0.52) + 0.16 * step(0.75, sin(u.y * 38.0 + sin(u.x * 5.0))), vwIn(u.y + 0.34, ab));
          } else {
            a = mix(vec3(0.94, 0.83, 0.66), vec3(0.78, 0.38, 0.3), smoothstep(-0.3, 1.3, u.y));
            a = mix(a, vec3(0.99, 0.93, 0.76), vwIn(evBeam(u - vec2(0.0, 0.72)), ab) * 0.45);
            a = mix(a, vec3(0.16, 0.34, 0.44) + 0.14 * step(0.8, sin(u.y * 34.0 + sin(u.x * 7.0))), vwIn(u.y + 0.42, ab));
            a = mix(a, vec3(0.2, 0.22, 0.25), vwIn(vwEll(u - vec2(0.05, -0.55), vec2(0.6, 0.26)), ab));
            float tw2 = max(abs(u.x) - 0.15 + 0.06 * u.y, max(u.y - 0.6, -0.45 - u.y));
            a = mix(a, step(0.5, fract(u.y * 1.9)) > 0.5 ? vec3(0.95, 0.93, 0.88) : vec3(0.76, 0.2, 0.17), vwIn(tw2, ab));
            a = mix(a, vec3(0.99, 0.86, 0.45), vwIn(vwBox(u - vec2(0.0, 0.7), vec2(0.09, 0.1), 0.0), ab));
            a = mix(a, vec3(0.2, 0.16, 0.18), vwIn(max(abs(u.x) - (0.98 - u.y) * 0.8, max(u.y - 0.98, 0.8 - u.y)), ab));
          }
          // a title nobody can read from here
          a = mix(a, vec3(0.95, 0.92, 0.84), vwIn(u.y + 1.02, ab));
          a = mix(a, vec3(0.2, 0.25, 0.3), vwIn(abs(u.y + 1.17) - 0.05, ab) * step(abs(u.x), 0.66) * step(0.22, fract(u.x * 4.6 + 0.1)));
          pc = mix(pc, a * 0.9, vwIn(art, aaW));
        }
        pc = pc * L + vec3(0.8, 0.9, 1.0) * 0.05 * smoothstep(0.12, 0.0, abs(q.x + q.y * 0.6 - 0.08)) * step(art, 0.0);
        col = mix(col, pc, vwIn(fr, aaW) * wide);
      } else if (wide > 0.0 && abs(X - 7.5) < 0.9 && abs(Y - 0.82) < 0.62) {
        // the information screen, on its loop: a passport, a photograph, a date
        q = vec2(X - 7.5, Y - 0.82);
        float fr = vwBox(q, vec2(0.74, 0.44), 0.02);
        float on = 1.0 - 0.93 * closed;
        col += vec3(0.3, 0.55, 0.65) * 0.1 * on * wide * exp(-max(fr, 0.0) * 5.0);
        vec3 sc = vec3(0.02, 0.022, 0.026);
        if (vwBox(q, vec2(0.7, 0.4), 0.0) < 0.0) {
          float ph = t / 9.0, n = mod(floor(ph), 3.0), fp = fract(ph) * 9.0;
          vec3 s1 = mix(vec3(0.1, 0.32, 0.42), vec3(0.16, 0.46, 0.5), smoothstep(-0.4, 0.4, q.y + 0.2 * q.x));
          vec2 u = q - vec2(-0.34, 0.03);
          vec3 wt = vec3(0.94, 0.95, 0.92);
          if (n < 0.5) {
            s1 = mix(s1, vec3(0.09, 0.14, 0.3), vwIn(vwBox(u, vec2(0.16, 0.22), 0.02), aaW));
            s1 = mix(s1, vec3(0.86, 0.7, 0.36), vwIn(min(abs(length(u - vec2(0.0, 0.03)) - 0.07) - 0.01, vwBox(u + vec2(0.0, 0.13), vec2(0.08, 0.012), 0.0)), aaW));
          } else if (n < 1.5) {
            s1 = mix(s1, wt, vwIn(vwBox(u, vec2(0.17, 0.21), 0.01), aaW));
            s1 = mix(s1, vec3(0.3, 0.42, 0.55), vwIn(max(min(length(u - vec2(0.0, 0.05)) - 0.07, length((u + vec2(0.0, 0.17)) / vec2(1.0, 0.9)) - 0.13), -0.17 - u.y), aaW));
          } else {
            s1 = mix(s1, wt, vwIn(vwBox(u, vec2(0.2, 0.18), 0.02), aaW));
            s1 = mix(s1, vec3(0.75, 0.25, 0.22), vwIn(max(vwBox(u, vec2(0.2, 0.18), 0.02), 0.1 - u.y), aaW));
            vec2 g = u / 0.075;
            float day = vwBox(fract(g) - 0.5, vec2(0.28), 0.05);
            s1 = mix(s1, floor(g.x) == 1.0 && floor(g.y) == -1.0 ? vec3(0.75, 0.25, 0.22) : vec3(0.6, 0.65, 0.68), vwIn(day, aaW / 0.075) * step(abs(u.x), 0.15) * step(-0.15, u.y) * step(u.y, 0.075));
          }
          for (int k = 0; k < 3; k++) {
            float fk = float(k), in2 = smoothstep(0.8 + fk * 0.9, 1.4 + fk * 0.9, fp);
            vec2 b = q - vec2(0.3, 0.17 - 0.15 * fk);
            s1 = mix(s1, wt, vwIn(vwBox(b - vec2(0.02 - 0.05 * fk * 0.5, 0.0), vec2(0.21 - 0.05 * fk * 0.5, 0.026), 0.01), aaW) * in2 * 0.85);
            s1 = mix(s1, vec3(0.5, 0.9, 0.55), vwIn(min(vwSeg(b, vec2(-0.3, 0.0), vec2(-0.275, -0.025)), vwSeg(b, vec2(-0.275, -0.025), vec2(-0.235, 0.035))) - 0.01, aaW) * in2);
          }
          s1 = mix(s1, vec3(0.95, 0.7, 0.25), vwIn(max(abs(q.y + 0.35) - 0.012, q.x + 0.6 - 1.2 * fract(ph)), aaW) * step(-0.6, q.x));
          sc = s1 * on * (0.85 + 0.3 * night) * smoothstep(0.0, 0.3, min(fp, 9.0 - fp) + 0.12);
        }
        col = mix(col, sc, vwIn(fr, aaW) * wide);
      } else if (wide > 0.0 && abs(X - 4.5) < 0.5 && abs(Y - 0.78) < 0.5) {
        // the DipLoFi device, in brass
        float md = vwMark(vec2(X - 4.5, Y - 0.78) / 0.44) * 0.44;
        col = mix(col, vec3(0.7, 0.56, 0.3) * (L * 0.95 + 0.03) * (0.85 + 0.3 * smoothstep(0.3, 1.2, Y)), vwIn(md, aaW) * wide);
      } else if (abs(X - xDoor) < 0.75 && Y < 1.3) {
        // the way out, and the green sign over it
        q = vec2(X - xDoor, Y + VW_EYE);
        col = mix(col, vec3(0.55, 0.53, 0.49) * L, vwIn(vwBox(q - vec2(0.0, 1.08), vec2(0.62, 1.14), 0.0), aaW));
        vec3 dc = vec3(0.27, 0.34, 0.37) * L * (0.9 + 0.1 * q.y);
        dc = mix(dc, skyGlass * 0.5 + vec3(0.03), vwIn(vwBox(q - vec2(0.0, 1.5), vec2(0.17, 0.32), 0.02), aaW));
        dc = mix(dc, vec3(0.7, 0.7, 0.68) * L, vwIn(vwBox(q - vec2(0.38, 1.02), vec2(0.035, 0.09), 0.02), aaW));
        col = mix(col, dc, vwIn(vwBox(q - vec2(0.0, 1.05), vec2(0.53, 1.06), 0.0), aaW));
        float ex = vwBox(q - vec2(0.0, 2.52), vec2(0.3, 0.115), 0.02);
        col += vec3(0.15, 0.7, 0.4) * 0.07 * exp(-max(ex, 0.0) * 7.0);
        vec3 exC = vec3(0.16, 0.72, 0.42) * 1.15;
        exC = mix(exC, vec3(0.9, 1.0, 0.94), vwIn(vwBox(q - vec2(-0.03, 2.52), vec2(0.13, 0.022), 0.0), aaW) + vwIn(vwSeg(q, vec2(0.1, 2.52), vec2(0.04, 2.58)) - 0.02, aaW) + vwIn(vwSeg(q, vec2(0.1, 2.52), vec2(0.04, 2.46)) - 0.02, aaW));
        col = mix(col, exC, vwIn(ex, aaW));
      }
      // low sun, or the moon, through the side windows: two panes of light leaning across the wall
      float u1 = X - mix(-1.25, -2.35, lay) - (Y - 0.2) * 0.55;
      float lit = vwIn(abs(abs(u1) - 0.5) - 0.42, 0.07) * vwIn(abs(Y - 0.02) - 0.86, 0.07) * (1.0 - 0.75 * vwIn(abs(Y - 0.1) - 0.04, 0.035));
      col *= 1.0 + sunC * lit * sunS * (1.0 - u_sky.w) * 0.5;
      col += vec3(0.3, 0.4, 0.6) * lit * sunS * u_sky.w * 0.09;
      if (u_evE.x > 6.5) {
        // the guard's torch finds things
        float tt = u_evE.y;
        vec4 gw = vvGuardWay(tt, vec2(xDoor, 10.1), lay);
        vec2 td = vec2(X, Y) - vvAim(tt, gw.x, lay);
        float pool = smoothstep(0.62, 0.3, length(td)) * (0.75 + 0.25 * smoothstep(0.1, 0.3, length(td))) + 0.12 * exp(-dot(td, td) * 0.9);
        col += (col * 5.0 + alb * 0.16) * vec3(1.0, 0.93, 0.78) * pool * u_evE.w * smoothstep(0.0, 0.05, gw.w);
      }
    }

    // ---- things standing against the far wall -----------------------------
    {
      float Zo = 9.6;
      vec2 m = vec2(r.x * Zo + cam, r.y * Zo + VW_EYE);
      float aa = pm * Zo;
      // potted plant
      vec2 q = m - vec2(mix(-1.45, -4.78, lay), 0.0);
      if (abs(q.x) < 0.75 && q.y > 0.0 && q.y < 1.75) {
        vec3 Lp = vwLight(m.x, Zo);
        float leaf = 9.0;
        float shade = 0.0;
        for (int k = 0; k < 9; k++) {
          float a = (float(k) - 4.0) * 0.27 + 0.05 * sin(float(k) * 5.0);
          vec2 dir = vec2(sin(a), cos(a));
          vec2 lq = q - vec2(0.0, 0.42);
          float ln = 0.44 + 0.13 * hash11(float(k) + 2.0);
          vec2 ll = vec2(lq.x * dir.y - lq.y * dir.x + 0.12 * a * lq.y * lq.y, dot(lq, dir) - ln);
          float d = vwEll(ll, vec2(0.085, ln));
          if (d < leaf) { leaf = d; shade = float(k) + 0.45 * smoothstep(0.0, 0.01, ll.x); }
        }
        col = mix(col, vec3(0.15, 0.36, 0.2) * Lp * (0.6 + 0.24 * mod(shade, 2.0) + 0.3 * q.y) * (0.8 + 0.2 * smoothstep(0.0, -0.03, leaf)), vwIn(leaf, aa));
        float pot = vwBox(vec2(q.x / mix(0.82, 1.0, clamp(q.y / 0.42, 0.0, 1.0)), q.y - 0.21), vec2(0.2, 0.21), 0.03);
        col = mix(col, vec3(0.66, 0.63, 0.58) * Lp * (0.75 + 0.4 * smoothstep(0.2, -0.2, q.x)), vwIn(pot, aa));
      }
      // ticket dispenser
      q = m - vec2(mix(2.05, 4.55, lay), 0.0);
      if (abs(q.x) < 0.3 && q.y > 0.0 && q.y < 1.4) {
        vec3 Lp = vwLight(m.x, Zo);
        vec3 dc = vec3(0.3, 0.33, 0.37) * Lp * (0.8 + 0.3 * smoothstep(0.22, -0.22, q.x));
        dc = mix(dc, vec3(0.45, 0.78, 0.82) * (0.55 + 0.25 * (1.0 - closed)), vwIn(vwBox(q - vec2(0.0, 1.05), vec2(0.13, 0.095), 0.015), aa));
        dc = mix(dc, vec3(0.03), vwIn(vwBox(q - vec2(0.0, 0.76), vec2(0.1, 0.014), 0.0), aa));
        dc = mix(dc, vec3(0.93, 0.92, 0.88) * (Lp + 0.05), vwIn(vwBox(q - vec2(0.0, 0.71), vec2(0.055, 0.05), 0.0), aa));
        col = mix(col, dc, vwIn(vwBox(q - vec2(0.0, 0.62), vec2(0.2, 0.62), 0.05), aa));
      }
    }

    if (wide > 0.0 && r.x > 0.6) {
      float Zo = 9.7;
      vec2 m = vec2(r.x * Zo + cam, r.y * Zo + VW_EYE);
      float aa = pm * Zo;
      vec3 Lp = vwLight(m.x, Zo);
      // a flag on its stand, hanging in folds
      vec2 q = m - vec2(6.86, 0.0);
      q.y /= 0.84;
      if (abs(q.x) < 0.4 && q.y > 0.0 && q.y < 2.1) {
        float pole = min(vwBox(q - vec2(0.0, 0.95), vec2(0.016, 0.95), 0.0), vwEll(q - vec2(0.0, 0.03), vec2(0.17, 0.035)));
        col = mix(col, vec3(0.62, 0.5, 0.28) * Lp * vwRound(q.x / 0.1), vwIn(min(pole, length(q - vec2(0.0, 1.95)) - 0.035), aa) * wide);
        float fw = mix(0.2, 0.06, smoothstep(0.7, 1.86, q.y)) + 0.012 * sin(q.y * 9.0);
        float fd = max(abs(q.x - 0.03) - fw, max(q.y - 1.86, 0.66 + 0.05 * sin(q.x * 30.0) - q.y));
        float fold = sin(q.x / max(fw, 0.02) * 7.5 + q.y * 2.0);
        vec3 fc = abs(q.x / fw - 0.3 + 0.25 * fold) < 0.3 ? vec3(0.9, 0.86, 0.75) : vec3(0.13, 0.4, 0.43);
        col = mix(col, fc * Lp * (0.78 + 0.26 * fold), vwIn(fd, aa) * wide);
      }
      // the water cooler; a bubble goes up now and then
      q = m - vec2(7.36, 0.0);
      if (abs(q.x) < 0.3 && q.y > 0.0 && q.y < 1.6) {
        col = mix(col, vec3(0.78, 0.79, 0.78) * Lp * vwRound(q.x / 0.19), vwIn(vwBox(q - vec2(0.0, 0.5), vec2(0.18, 0.5), 0.03), aa) * wide);
        col = mix(col, vec3(0.2, 0.22, 0.25) * Lp, vwIn(vwBox(q - vec2(0.0, 0.76), vec2(0.12, 0.09), 0.02), aa) * wide);
        col = mix(col, vec3(0.25, 0.5, 0.85) * (Lp + 0.05), vwIn(vwBox(q - vec2(-0.05, 0.8), vec2(0.018, 0.022), 0.0), aa) * wide);
        col = mix(col, vec3(0.85, 0.25, 0.2) * (Lp + 0.05), vwIn(vwBox(q - vec2(0.05, 0.8), vec2(0.018, 0.022), 0.0), aa) * wide);
        float jug = min(vwBox(q - vec2(0.0, 1.27), vec2(0.15, 0.2), 0.06), vwBox(q - vec2(0.0, 1.04), vec2(0.06, 0.06), 0.02));
        vec3 jc = mix(vec3(0.55, 0.74, 0.84), vec3(0.32, 0.56, 0.72), step(q.y, 1.39 + 0.004 * sin(q.x * 30.0 + t * 2.0))) * Lp * (0.8 + 0.35 * vwRound(q.x / 0.15));
        jc += vec3(0.7) * Lp * exp(-pow((q.x + 0.09) / 0.018, 2.0)) * 0.5;
        float bt = fract(t / 11.0) * 11.0;
        for (int k = 0; k < 3; k++) {
          float s = bt - float(k) * 0.35;
          jc += vec3(0.5) * Lp * vwIn(abs(length(q - vec2(0.03 * sin(s * 5.0 + float(k)), 1.1 + s * 0.22)) - 0.022) - 0.006, aa) * step(0.0, s) * step(s, 1.25);
        }
        col = mix(col, jc, vwIn(jug, aa) * 0.92 * wide);
      }
    }

    // ---- rows of seats ------------------------------------------------------
    vec2 seatX = vec2(mix(-3.75, -6.9, lay), mix(-1.95, -1.5, lay));
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      vwChairs(col, r, cam, 8.8 - 1.5 * fk, seatX + 0.3 * fk, pm, seats, 1.0 + fk);
    }

    // ---- after hours: a bucket and a folding sign under the cleaning light ----
    if (closed > 0.0) {
      float Zb = 7.6;
      vec2 q = vec2(r.x * Zb + cam - vwCleanX - 0.2, r.y * Zb + VW_EYE);
      if (abs(q.x) < 0.9 && q.y > 0.0 && q.y < 1.5) {
        float aa = pm * Zb;
        vec3 Lp = vwLight(vwCleanX, Zb);
        vec2 s = q - vec2(-0.45, 0.0);
        float board = max(abs(s.x) - 0.2 * (1.0 - s.y / 0.75), max(-s.y, s.y - 0.62));
        vec3 bc = vec3(0.9, 0.72, 0.16) * Lp;
        bc = mix(bc, vec3(0.12), vwIn(abs(max(abs(s.x) - 0.1 * (1.0 - (s.y - 0.2) / 0.26), max(0.2 - s.y, s.y - 0.44))) - 0.012, aa));
        col = mix(col, bc, vwIn(board, aa) * closed);
        vec2 b = q - vec2(0.3, 0.0);
        col = mix(col, vec3(0.42, 0.44, 0.47) * Lp, vwIn(vwSeg(b, vec2(0.08, 0.3), vec2(0.3, 1.32)) - 0.018, aa) * closed);
        float bucket = vwBox(vec2(b.x / mix(0.85, 1.0, clamp(b.y / 0.36, 0.0, 1.0)), b.y - 0.18), vec2(0.17, 0.18), 0.02);
        col = mix(col, vec3(0.34, 0.46, 0.56) * Lp * (0.8 + 0.3 * smoothstep(0.15, -0.15, b.x)), vwIn(bucket, aa) * closed);
      }
    }

    // ---- the light through the exterior window, in the air ----------------------
    if (sunS > 0.01 && low < 0.5 && r.x < 0.35) {
      float shaft = 0.0, mote = 0.0;
      for (int k = 0; k < 4; k++) {
        float Zs = VW_D - 0.6 - 0.95 * float(k), dz = VW_D - Zs;
        vec2 c = vec2(r.x * Zs + cam - vwXw - dz * 0.42, r.y * Zs - 0.45 + dz * 0.4);
        float in1 = smoothstep(0.95, 0.6, abs(c.x)) * smoothstep(0.9, 0.55, abs(c.y)) * (1.0 - 0.45 * smoothstep(0.09, 0.03, abs(c.x)));
        shaft += in1;
        if (in1 > 0.0) {
          vec2 g = vec2(c.x + 0.05 * sin(t * 0.13 + float(k)), c.y - t * 0.013) * 5.0 + float(k) * 13.0;
          vec2 gi = floor(g), gf = fract(g) - 0.5;
          float h1 = hash21(gi);
          gf -= 0.33 * vec2(sin(t * 0.21 + h1 * 40.0), cos(t * 0.17 + h1 * 23.0));
          mote += in1 * step(0.7, h1) * smoothstep(0.055 + pm * Zs * 4.0, 0.0, length(gf)) * (0.5 + 0.5 * sin(t * 0.5 + h1 * 60.0));
        }
      }
      col += sunC * sunS * (shaft * 0.034 + mote * 0.3) * (1.0 - 0.55 * u_sky.w);
    }

    // ---- rope line -----------------------------------------------------------
    // Worked out here but laid on after the queue, so it can go in front of the people standing
    // behind it and behind the people standing in front of it (ropeD: its depth at this pixel).
    vec3 ropeC = vec3(0.0);
    float ropeA = 0.0, ropeD = 1e3;
    vec2 side = vec2(qDir.y, -qDir.x) / qStep * mix(0.45, 0.7, lay);
    float ropeZ = qHead.y - 0.5 * qDir.y + side.y;      // the nearest post; the farthest is 4.2 places on
    if (r.y > -2.3 / ropeZ && r.y < -0.36 / (ropeZ + 4.2 * qDir.y)) {
      vec2 prev = vec2(0.0);
      float prevSc = 1.0, prevZ = 1.0;
      for (int i = 0; i < 4; i++) {
        vec2 pp = qHead + qDir * (float(i) * 1.4 - 0.5) + side;
        float Zp = pp.y;
        float Xp = pp.x;
        float sc = f / Zp;
        vec2 top = vec2((Xp - cam) * sc, VW_YH + (0.95 - VW_EYE) * sc);
        vec2 q = vec2((p.x - top.x) / sc, (p.y - top.y) / sc + 0.95);
        float aa = pm * Zp;
        vec3 Lp = vwLight(Xp, Zp);
        if (i > 0) {
          vec2 ab = top - prev;
          float s = clamp(dot(p - prev, ab) / dot(ab, ab), 0.0, 1.0);
          vec2 on = mix(prev, top, s) - vec2(0.0, 0.16 * sc * 4.0 * s * (1.0 - s));
          float thick = 0.018 * mix(prevSc, sc, s);
          float ra = vwIn(length(p - on) - thick, px);
          if (ra > 0.0) { ropeC = ropeA > 0.0 ? mix(ropeC, vec3(0.2, 0.3, 0.42) * Lp, ra) : vec3(0.2, 0.3, 0.42) * Lp; ropeA = max(ropeA, ra); ropeD = min(ropeD, mix(prevZ, Zp, s)); }
        }
        if (abs(q.x) < 0.2 && q.y > -0.02 && q.y < 1.05) {
          float post = min(vwBox(q - vec2(0.0, 0.48), vec2(0.03, 0.48), 0.0), min(vwBox(q - vec2(0.0, 0.02), vec2(0.16, 0.022), 0.02), length(q - vec2(0.0, 0.97)) - 0.055));
          float pa = vwIn(post, aa);
          if (pa > 0.0) { vec3 pc = vec3(0.6, 0.58, 0.54) * Lp * (0.45 + 0.55 * smoothstep(0.04, -0.02, q.x) + 1.1 * exp(-pow((q.x + 0.012) / 0.008, 2.0))); ropeC = ropeA > 0.0 ? mix(ropeC, pc, pa) : pc; ropeA = max(ropeA, pa); ropeD = min(ropeD, Zp); }
        }
        if (abs(q.x) < 0.17 && q.y < 0.0 && q.y > -0.8 && low < 0.5) col = mix(col, vec3(0.6, 0.58, 0.54) * Lp * 0.8, vwIn(vwBox(vec2(q.x, -q.y - 0.48), vec2(0.03, 0.5), 0.0), aa * 3.0) * 0.26 * exp(q.y * 2.0));
        prev = top;
        prevSc = sc;
        prevZ = Zp;
      }
    }

    // ---- the queue ------------------------------------------------------------
    float nearCov = 0.0; // how much of this pixel is someone standing nearer than the rope
    vec2 vDoor = vec2(xDoor, 10.1);
    bool vDue = u_evE.x > 0.5;                           // a visitor still to be drawn, at their own depth
    float vZ = vDue ? vvDepth(u_evE.x, u_evE.y, lay, vDoor) : 0.0;
    for (int i = 0; i < 7; i++) {
      vec4 fg = u_vwFig[i];
      if (vDue && vZ >= fg.y) {
        float vc = 0.0;
        vvDraw(col, vc, r, cam, pm, lay, vDoor, low);
        if (vZ < ropeD) nearCov = max(nearCov, vc);
        vDue = false;
      }
      if (r.y > 0.1) continue;                           // nobody in the line is that tall
      if (fg.z < 0.004) continue;
      vec2 m = vec2(r.x * fg.y + cam - fg.x, r.y * fg.y + VW_EYE);
      if (fg.w < -0.5) {
        // the courier: square pixels about 10 cm across, a soft dark outline, lit by the room
        const float PS = 0.105;
        ivec2 cp = ivec2(floor(m.x / PS + 5.0), floor(m.y / PS));
        if (cp.x < -1 || cp.x > 10 || cp.y < -1 || cp.y > 13) continue;
        float frame = fg.w;
        if (frame < -10.5) { frame += 10.0; cp.x = 9 - cp.x; }   // walking left: the frames are drawn facing right
        int c = (cp.x >= 0 && cp.x <= 9 && cp.y >= 0 && cp.y <= 12) ? (vwCourierRow(frame, cp.y) >> (3 * cp.x)) & 7 : 0;
        vec3 Lp = min(vwLight(fg.x, fg.y) * 1.25, vec3(1.25));
        if (c == 0) {
          // outline: a clear pixel next to a set one
          bool near = false;
          for (int k = 0; k < 4; k++) {
            ivec2 nb = cp + (k == 0 ? ivec2(1, 0) : k == 1 ? ivec2(-1, 0) : k == 2 ? ivec2(0, 1) : ivec2(0, -1));
            if (nb.x >= 0 && nb.x <= 9 && nb.y >= 0 && nb.y <= 12 && ((vwCourierRow(frame, nb.y) >> (3 * nb.x)) & 7) != 0) near = true;
          }
          if (near) col = mix(col, vec3(0.06, 0.05, 0.08), 0.5 * fg.z);
          continue;
        }
        vec3 sc = c == 1 ? vec3(0.13, 0.11, 0.14)
                : c == 2 ? vec3(0.27, 0.33, 0.54)
                : c == 3 ? vec3(0.44, 0.52, 0.72)
                : c == 4 ? vec3(0.9, 0.7, 0.52)
                : c == 5 ? vec3(0.47, 0.29, 0.16)
                : c == 6 ? vec3(0.9, 0.66, 0.22)
                : vec3(0.78, 0.2, 0.18);
        col = mix(col, sc * Lp, fg.z);
        if (fg.y < ropeD) nearCov = max(nearCov, fg.z);
        continue;
      }
      if (abs(m.x) > 0.42 || m.y < -0.9 || m.y > 1.95) continue;
      float fid = mod(fg.w, 1000.0);
      int fl = int(fg.w / 1000.0);
      float hgt = 1.52 + 0.2 * hash11(fid * 7.31 + 2.0);
      float mir = 1.0;                                   // below the feet: their mirror image in the polish
      if (m.y < 0.0) { if (low > 0.5) continue; mir = 0.2 * exp(m.y * 2.2); m.y = -m.y; }
      float aa = pm * fg.y * (mir < 1.0 ? 4.0 : 1.0);
      // standing about: a slow sway; at the window, a nod now and then
      float walk = (fl & 2) != 0 ? t * 5.4 + fid : 0.0;
      float back = (fl & 4) != 0 ? 1.0 : 0.0;
      float sway = sin(t * 0.37 + fid * 1.7) * 0.012;
      float nod = float(fl & 1) * smoothstep(0.55, 1.0, sin(t * 1.1 + fid)) * 0.022;
      vec2 mq = vec2(m.x - sway * smoothstep(0.3, hgt, m.y), m.y);
      VwLook lk = vwLookOf(fid);
      vec4 fo = vwFolk(mq, hgt, lk, walk, back, nod, 0.0, fid, aa);
      if (fo.a <= 0.0) continue;
      if (back < 0.5) {
        // a number ticket, or a folder of papers, held in both hands
        float odd = mod(fid, 2.0), cy = hgt - lk.hr * 2.0 - 0.068 - (odd > 0.5 ? 0.33 : 0.35);
        vec2 hq = mq - vec2(0.0, cy);
        vec2 hs2 = odd > 0.5 ? vec2(0.095, 0.125) : vec2(0.055, 0.07);
        float held = vwBox(hq, hs2, 0.007);
        vec3 pc = odd > 0.5 ? vec3(0.8, 0.64, 0.38) * (0.88 + 0.2 * smoothstep(-0.12, 0.12, hq.y)) : vec3(0.95, 0.94, 0.9);
        if (odd > 0.5) {
          pc = mix(pc, vec3(0.95, 0.94, 0.9), vwIn(vwBox(hq - vec2(0.012, 0.128), vec2(0.075, 0.014), 0.0), aa));
          pc = mix(pc, vec3(0.93, 0.92, 0.88), vwIn(vwBox(hq - vec2(0.0, 0.05), vec2(0.05, 0.018), 0.0), aa));
        } else pc *= 1.0 - 0.6 * vwIn(vwBox(vec2(hq.x, hq.y - 0.012), vec2(0.03, 0.02), 0.004), aa) * (0.4 + 0.6 * step(0.4, fract(hq.x * 60.0)));
        vwPut(fo, pc, held, aa);
        vwPut(fo, lk.skin * 0.95, min(length(vec2(abs(hq.x) - hs2.x, hq.y + 0.045)) - 0.03, 9.0), aa);
      }
      float a = fo.a * fg.z * mir;
      vec3 tone = fo.rgb * vwLight(fg.x, fg.y) * 1.04;
      tone += (vwDay * 0.16 + sunC * sunS * 0.05) * smoothstep(-0.08, -0.24, m.x) * mir;  // daylight down their window side
      col = mix(col, tone, a);
      if (fg.y < ropeD && mir > 0.99) nearCov = max(nearCov, a);
    }
    if (vDue) {
      float vc = 0.0;
      vvDraw(col, vc, r, cam, pm, lay, vDoor, low);
      if (vZ < ropeD) nearCov = max(nearCov, vc);
      vDue = false;
    }
    if (u_evE.x > 2.5 && u_evE.x < 3.5) col += vec3(0.8, 0.86, 1.0) * 0.1 * u_evE.w * exp(-pow((u_evE.y - 24.0) / 0.35, 2.0));  // one photograph, softly
    col = mix(col, ropeC, ropeA * (1.0 - nearCov));
    if (u_evE.x > 3.5 && u_evE.x < 4.5) vvChild(col, vec2(p.x - mix(0.1, 0.17, lay), p.y - yC - sill), px, u_evE.y, u_evE.w);

    // =====================================================================
    // The pane itself
    // =====================================================================
    col *= vec3(0.93, 0.965, 0.95);
    float refl = 0.05 + 0.06 * night;
    float dg = p.x / max(hw, 0.3) * 0.5 + p.y * 0.36;
    float bands = exp(-pow((dg + 0.17) * 6.5, 2.0)) + 0.55 * exp(-pow((dg - 0.2) * 13.0, 2.0));
    col += vec3(0.8, 0.9, 1.0) * bands * refl;
    // the desk lamp, mirrored faintly
    vec2 lr = p - vec2(-hw * 0.5, 0.275);
    float lampRef = 0.05 + 0.2 * smoothstep(0.2, 0.9, night);
    float shadeD = max(abs(lr.x) - (0.03 + 0.5 * (0.02 - lr.y)), abs(lr.y) - 0.02);
    col += lampC * lampRef * (0.55 * exp(-dot(lr, lr) / 0.011) + 0.8 * vwIn(shadeD, 0.004) + 0.5 * exp(-dot(lr + vec2(0.0, 0.03), lr + vec2(0.0, 0.03)) / 0.0006));
    if (low < 0.5) {
      // hand prints and old wipe marks, mostly at reaching height
      float sm = noiset(p * vec2(6.0, 9.0) + 2.3, ivec2(5, 9));
      float sm2 = noiset(vec2(dg * 44.0, p.y * 3.0) + 7.1, ivec2(21, 3));
      float where = smoothstep(0.3, -0.05, p.y);
      col += vec3(0.85, 0.92, 1.0) * (smoothstep(0.55, 0.9, sm) * where * 0.03 + smoothstep(0.62, 0.9, sm2) * 0.012) * (0.5 + 0.9 * night + 0.5 * dayL);
    }
    float edge = min(paneX - abs(p.x), min(yTop - p.y, p.y - yC - sill));
    col *= 1.0 - 0.3 * smoothstep(0.02, 0.0, edge);
    // speak-through
    float gr = mix(0.032, 0.041, lay);
    vec2 gq = (p - vec2(0.0, 0.035)) / gr;
    float gl2 = length(gq);
    if (gl2 < 1.1) {
      float aa = px / gr;
      vec3 steel = vec3(0.56, 0.58, 0.61) * (boothL * 0.7 + roomSpill * 0.25);
      float ga = 0.5 + 0.5 * dot(gq / max(gl2, 1e-4), vec2(-0.6, 0.8));
      vec3 plate = steel * 0.5;
      vec2 hg = gq * 3.4 + vec2(0.5 * step(0.5, fract(gq.y * 1.7 + 0.25)), 0.0);
      float hole = smoothstep(0.3 + aa * 3.4, 0.3 - aa * 3.4, length(fract(hg) - 0.5)) * step(gl2, 0.72);
      plate = mix(plate, col * 0.35, hole);
      col = mix(col, plate, vwIn(gl2 - 0.84, aa));
      col = mix(col, steel * (0.55 + 0.75 * ga), vwIn(abs(gl2 - 0.9) - 0.1, aa));
    }
  } else if (p.y > yC) {
    // ---- frame and the booth around it ------------------------------------
    float lum = dot(boothL, vec3(0.33));
    vec3 frameC = vec3(0.07, 0.073, 0.082) * (0.35 + 0.7 * lum);
    col = vec3(0.026, 0.029, 0.036) * (0.5 + lum) * (1.0 + 0.5 * smoothstep(0.5, -0.3, p.y));
    float inFrame = step(abs(p.x), fx) * step(p.y, yTop + 0.026);
    float inner = min(abs(abs(p.x) - paneX), abs(p.y - yTop));
    vec3 fc = frameC * (1.0 + 0.9 * smoothstep(0.004, 0.0, inner)) + roomSpill * 0.02;
    col = mix(col, fc, inFrame);
  } else {
    col = vec3(0.0);
  }

  // ---- counter, sill and pass-through tray -----------------------------------
  if (p.y < yC + sill + 0.02) {
    float lum = dot(boothL, vec3(0.33));
    if (p.y < yC) {
      float den = VW_YH + 0.07 - p.y;
      vec2 cp = vec2(p.x / den, 1.0 / den);
      vec3 wood = vec3(0.235, 0.15, 0.095);
      float signOn2 = 1.0 - 0.7 * closed;
      if (low < 0.5) {
        float grain = noiset(vec2(cp.x * 52.0, cp.y * 2.2), ivec2(3, 17));
        wood = mix(vec3(0.19, 0.118, 0.075), vec3(0.285, 0.18, 0.11), grain);
      }
      wood *= 1.0 - 0.35 * smoothstep(0.012, 0.003, abs(fract(cp.x / 0.46 + 0.5) - 0.5) * 0.46);
      vec2 ld = (p - vec2(cupX + 0.2 * cs, -0.31)) / vec2(0.46, 0.15);
      vec3 light = boothL * 0.5 + lampC * lampOn * 1.0 * exp(-dot(ld, ld)) + roomSpill * 0.7 * exp((p.y - yC) * 11.0);
      col = wood * light + roomSpill * 0.09 * exp((p.y - yC) * 24.0);
      if (low < 0.5) {
        // varnish: the bright room, the cup and the button stand on their heads in it
        float gr2 = noiset(vec2(cp.x * 52.0, cp.y * 2.2), ivec2(3, 17));
        float dn = yC - p.y;
        float vx = 0.6 + 0.4 * smoothstep(0.62, 0.2, abs(p.x)) ;
        col += roomSpill * vec3(1.0, 0.92, 0.8) * 0.085 * vx * exp(-dn * 7.0) * (0.55 + 0.9 * gr2);
        col += vec3(1.0, 0.6, 0.17) * signOn2 * 0.05 * exp(-pow((p.x - mix(0.04, 0.12, lay)) / 0.09, 2.0)) * exp(-dn * 9.0);
        float cr = smoothstep(0.108, 0.085, abs(cq.x)) * smoothstep(0.0, -0.02, cq.y + 0.02) * exp(min(cq.y + 0.02, 0.0) * 9.0);
        col = mix(col, vec3(0.9, 0.86, 0.78) * boothL * 0.34, cr * (0.2 + 0.2 * gr2));
        float br2 = smoothstep(0.1, 0.05, abs(bq.x)) * smoothstep(0.0, -0.03, bq.y + 0.012) * exp(min(bq.y + 0.012, 0.0) * 13.0);
        col += vec3(0.8, 0.09, 0.05) * boothL * 0.12 * br2 * (0.7 + 0.5 * gr2);
      }
      // what stands on the counter darkens it a little
      vec2 s1 = (cq - vec2(0.05, -0.014)) / vec2(0.2, 0.04);
      vec2 s2 = (bq - vec2(0.02, -0.004)) / vec2(0.135, 0.026);
      col *= 1.0 - 0.5 * smoothstep(1.0, 0.3, length(s1)) - 0.45 * smoothstep(1.0, 0.35, length(s2));
    }
    // sill rail under the glass
    if (p.y >= yC && abs(p.x) < fx) {
      col = vec3(0.085, 0.088, 0.098) * (0.4 + 0.7 * lum) * (1.0 + 0.8 * smoothstep(0.005, 0.0, abs(p.y - yC - sill))) + roomSpill * 0.025;
    }
    // tray: a steel scoop under a slot in the glass
    vec2 tq = p - vec2(0.0, yC - 0.026);
    float dish = vwBox(tq, vec2(tw, 0.05), 0.022);
    if (dish < px * 1.5) {
      float brush = low < 0.5 ? noiset(vec2(p.x * 9.0, p.y * 240.0), ivec2(40, 2)) : 0.5;
      vec3 st = vec3(0.47, 0.49, 0.52) * (boothL * 0.62 + roomSpill * 0.3) * (0.82 + 0.3 * brush);
      st *= mix(0.3, 1.05, smoothstep(0.035, -0.035, tq.y));
      st += (boothL * 0.3 + roomSpill * 0.2) * vwIn(abs(dish + 0.007) - 0.0028, px);
      col = mix(col, st, vwIn(dish, px));
      // the applicant's form and passport, slid through the slot while they are at the window
      float trayK = u_vwD.x;
      float eF = smoothstep(0.0, 0.85, trayK), eP = smoothstep(0.15, 1.0, trayK);
      float inDish = vwIn(dish + 0.008, px);
      vec2 tf = tq - vec2(0.0, (1.0 - eF) * 0.075);
      vec2 fq = vec2(tf.x + 0.012 + tf.y * 0.35, tf.y + 0.004) / tw;
      float form = vwBox(fq, vec2(0.5, 0.25), 0.01) * tw;
      vec3 lit = (boothL * 0.62 + roomSpill * 0.3) * mix(0.55, 1.0, smoothstep(0.03, -0.03, tq.y));
      vec3 paper = vec3(0.9, 0.885, 0.84) * lit;
      paper *= 1.0 - 0.3 * step(fract(fq.y * 13.0 + 0.4), 0.3) * step(abs(fq.x + 0.04), 0.36) * step(abs(fq.y), 0.17);
      col = mix(col, paper, vwIn(form, px) * inDish * step(0.001, eF));
      vec2 pq = rot2(0.12) * (tq - vec2(tw * 0.3, -0.012 + (1.0 - eP) * 0.085));
      float book = vwBox(pq, vec2(tw * 0.2, tw * 0.14), 0.004);
      vec3 pc = vec3(0.12, 0.17, 0.3) * lit * (1.0 + 0.5 * vwIn(abs(book + 0.0025) - 0.0012, px));
      pc = mix(pc, vec3(0.75, 0.6, 0.3) * lit, vwIn(abs(length(pq - vec2(0.0, tw * 0.02)) - tw * 0.055) - 0.0013, px)); // a plain round emblem
      col = mix(col, pc, vwIn(book, px) * inDish * step(0.001, eP));
    }
    float slot = vwBox(p - vec2(0.0, yC + sill * 0.5 + 0.004), vec2(tw * 0.9, sill * 0.5 + 0.007), 0.004);
    col = mix(col, vec3(0.012, 0.012, 0.014) + roomSpill * 0.03 * smoothstep(yC, yC + sill, p.y), vwIn(slot, px));
  }

  // ---- the officer's things, where the screen is wide enough for them ---------------
  float desk = smoothstep(0.84, 0.88, hw);
  if (desk > 0.0 && p.y < -0.13) {
    vec3 lit = boothL * 0.62 + roomSpill * 0.3;
    // passports waiting to go back, a rubber band round them
    vec2 q = pn - vec2(0.735, -0.33);
    if (abs(q.x) < 0.13 && abs(q.y - 0.03) < 0.1) {
      col *= 1.0 - 0.5 * desk * smoothstep(1.0, 0.3, length((q - vec2(0.012, -0.012)) / vec2(0.115, 0.03)));
      for (int i = 0; i < 6; i++) {
        float fi = float(i);
        vec2 b = q - vec2(0.006 * sin(fi * 2.7), 0.004 + fi * 0.0125);
        float bk = vwBox(b, vec2(0.074, 0.0062), 0.003);
        vec3 pc = i == 1 || i == 4 ? vec3(0.42, 0.1, 0.12) : i == 2 ? vec3(0.1, 0.27, 0.2) : vec3(0.09, 0.14, 0.27);
        pc = mix(pc, vec3(0.86, 0.83, 0.74), vwIn(abs(b.y) - 0.0024, px) * step(b.x, 0.069));
        col = mix(col, pc * lit * (0.75 + 0.35 * smoothstep(0.08, -0.08, b.x)), vwIn(bk, px) * desk);
      }
      // the top cover, foreshortened
      vec2 c = vec2((q.x + 0.002) / mix(1.0, 0.86, clamp((q.y - 0.073) / 0.04, 0.0, 1.0)), q.y - 0.091);
      float cv = vwBox(c, vec2(0.074, 0.019), 0.003);
      vec3 tc = vec3(0.1, 0.16, 0.31) * lit * (1.0 + 0.4 * smoothstep(0.02, -0.02, c.y));
      tc = mix(tc, vec3(0.8, 0.64, 0.32) * lit, vwIn(min(abs(vwEll(c - vec2(0.0, 0.002), vec2(0.018, 0.0085))) - 0.0012, vwBox(c + vec2(0.0, 0.0125), vec2(0.026, 0.0014), 0.0)), px));
      col = mix(col, tc, vwIn(cv, px) * desk);
      col = mix(col, vec3(0.62, 0.42, 0.26) * lit, vwIn(vwBox(q - vec2(0.045, 0.052), vec2(0.0035, 0.056), 0.0), px) * desk);
    }
    // the stamp and its pad
    q = pn - vec2(0.262, -0.335);
    if (abs(q.x) < 0.13 && abs(q.y - 0.04) < 0.13) {
      col *= 1.0 - 0.5 * desk * smoothstep(1.0, 0.3, length((q - vec2(0.01, -0.008)) / vec2(0.115, 0.026)));
      vec2 pd = q - vec2(0.035, 0.012);
      col = mix(col, vec3(0.16, 0.17, 0.19) * lit * (0.8 + 9.0 * max(pd.y, 0.0)), vwIn(vwBox(pd, vec2(0.066, 0.02), 0.006), px) * desk);
      col = mix(col, vec3(0.12, 0.13, 0.42) * lit * (0.95 + 0.25 * smoothstep(-0.05, 0.05, pd.x)), vwIn(vwBox(pd - vec2(0.0, 0.008), vec2(0.054, 0.008), 0.003), px) * desk);
      vec2 st = q - vec2(-0.052, 0.0);
      float knob = min(length(st - vec2(0.0, 0.098)) - 0.0185, max(abs(st.x) - 0.0075 - 0.006 * smoothstep(0.045, 0.03, st.y), abs(st.y - 0.06) - 0.032));
      vec3 tk = vec3(0.5, 0.25, 0.12) * lit * (0.55 + 0.6 * vwRound(st.x / 0.02) * 0.8);
      tk += vec3(1.0, 0.9, 0.75) * lit * 0.5 * exp(-dot(st - vec2(-0.006, 0.104), st - vec2(-0.006, 0.104)) / 0.00002);
      col = mix(col, tk, vwIn(knob, px) * desk);
      col = mix(col, vec3(0.63, 0.5, 0.26) * lit * vwRound(st.x / 0.03) * 1.1, vwIn(vwBox(st - vec2(0.0, 0.026), vec2(0.026, 0.0045), 0.002), px) * desk);
      col = mix(col, vec3(0.12, 0.1, 0.1) * lit * (0.8 + 0.5 * vwRound(st.x / 0.03)), vwIn(vwBox(st - vec2(0.0, 0.011), vec2(0.029, 0.0125), 0.003), px) * desk);
    }
    // case files, squared off, with a pen on a chain that has outlived several
    q = pn - vec2(-0.785, -0.33);
    if (abs(q.x) < 0.14 && abs(q.y - 0.04) < 0.12) {
      col *= 1.0 - 0.45 * desk * smoothstep(1.0, 0.3, length((q - vec2(0.01, -0.012)) / vec2(0.13, 0.03)));
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        vec2 b = q - vec2(0.008 * sin(fi * 3.9), 0.007 + fi * 0.0175);
        float fd = vwBox(b, vec2(0.092, 0.0085), 0.002);
        vec3 fc = i == 2 ? vec3(0.42, 0.55, 0.6) : vec3(0.78, 0.62, 0.38);
        fc = mix(fc, vec3(0.93, 0.91, 0.86) * (0.75 + 0.25 * step(0.5, fract(b.y * 420.0))), vwIn(abs(b.y + 0.001) - 0.005, px) * step(b.x, 0.086));
        col = mix(col, fc * lit * (0.75 + 0.3 * smoothstep(-0.1, 0.1, b.x)), vwIn(fd, px) * desk);
        float tb = vwBox(b - vec2(-0.055 + 0.032 * fi, -0.001), vec2(0.012, 0.0055), 0.001);
        col = mix(col, (i % 2 == 0 ? vec3(0.8, 0.25, 0.2) : vec3(0.25, 0.5, 0.45)) * lit, vwIn(tb, px) * desk);
      }
      vec2 c = vec2(q.x / mix(1.0, 0.88, clamp((q.y - 0.088) / 0.04, 0.0, 1.0)), q.y - 0.107);
      col = mix(col, vec3(0.82, 0.66, 0.41) * lit * (1.02 + 3.0 * -c.y), vwIn(vwBox(c, vec2(0.092, 0.019), 0.003), px) * desk);
      col = mix(col, vec3(0.94, 0.93, 0.88) * lit, vwIn(vwBox(c - vec2(-0.03, 0.002), vec2(0.036, 0.008), 0.001), px) * desk);
      col = mix(col, vec3(0.05, 0.07, 0.12) + 0.2 * lit * smoothstep(0.002, 0.0, abs(c.y - 0.002 - (c.x - 0.05) * 0.28)), vwIn(vwSeg(c, vec2(0.02, -0.007), vec2(0.08, 0.01)) - 0.0032, px) * desk);
    }
  }

  // ---- what stands on the counter ----------------------------------------------
  col = mix(col, btnC, btnA);
  col = mix(col, cupC, cupA);

  // ---- steam ---------------------------------------------------------------------
  vec2 sq = cq - vec2(0.0, cupH - 0.012);
  if (abs(sq.x) < 0.24 && sq.y > 0.0 && sq.y < 0.62) {
    float hgt = sq.y;
    float lean = (noiset(vec2(hgt * 2.2 - t * 0.075, 1.7 + t * 0.013), ivec2(0, 0)) - 0.5) * 0.13 * smoothstep(0.0, 0.5, hgt);
    float dens = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float ph = hgt * (11.0 + fi * 3.1) - t * (0.31 + 0.07 * fi) + fi * 2.1;
      float xi = (fi - 1.0) * 0.04 + lean + sin(ph) * (0.012 + 0.1 * hgt) * (1.0 - 0.3 * fi);
      float d = (sq.x - xi) / (0.012 + 0.04 * hgt);
      dens += exp(-d * d) * (0.72 + 0.28 * sin(ph * 0.5 + fi * 1.3));
    }
    float n2 = noiset(vec2(sq.x * 9.0 + lean * 6.0, hgt * 5.0 - t * 0.16), ivec2(91, 5));
    dens *= (0.4 + 0.95 * n2) * smoothstep(0.0, 0.045, hgt) * smoothstep(0.6, 0.08, hgt);
    // a click on the cup sends up one round puff
    float pf = u_vwD.y;
    if (pf > 0.0) {
      vec2 pc = sq - vec2(lean * 0.6, 0.05 + (1.0 - pf) * 0.42);
      float pr = 0.05 + (1.0 - pf) * 0.07;
      dens += 1.3 * pf * exp(-dot(pc, pc) / (pr * pr)) * (0.6 + 0.6 * n2);
    }
    vec3 steamC = vec3(0.96, 0.97, 1.0) * (0.8 + 0.9 * dot(boothL, vec3(0.33))) + roomSpill * 0.6;
    col = mix(col, max(steamC, col * 1.5), clamp(dens * (0.42 + 0.24 * u_vwC.x), 0.0, 0.75));
  }
  return col;
}
`;
