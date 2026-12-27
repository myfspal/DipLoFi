/**
 * WORLD 7 — NIGHT TRAIN
 * The view from a sleeper-car window: eight parallax layers scrolling at
 * different speeds — far massif, mid range, valley floor with lakes, wooded
 * hills, villages with lit windows, line-side trees, telegraph poles with
 * sagging wires, the embankment and motion-blurred brush against the glass.
 *
 * Each layer has its own travel coordinate (integer cell + fraction, integrated
 * in JS doubles — see Journey.nightTrain), so every layer is endless and stays
 * exact however long the journey runs. Houses, trees and lit windows are hashed
 * from the integer cell id: nothing repeats for weeks.
 *
 *   u_layerCell[i] / u_layerFrac[i] = travel of layer i (in that layer's cells)
 *   u_pA = (relief, celestial x, village density, forest mix)
 *
 * Things met now and then, minutes apart and seeded so they feel found: a
 * country halt (and when a focus sprint completes the train brakes and stands
 * at one, see nightTrainStop.ts and u_ntHalt / u_ntStop), the Residence with its pennant and one late window, another
 * train crossing the far valley. Snow from December to February, string
 * lights through Advent (u_ntDate). u_ntLow selects the Low-Power path.
 */

import { TRAIN_LAYERS } from './layers';
import { TRAIN_EVENTS } from './sceneEvents';

const F = (i: number) => TRAIN_LAYERS[i].freq.toFixed(2);
const P = (i: number) => (TRAIN_LAYERS[i].parallax * 0.014).toFixed(5);

export const NIGHT_TRAIN = `${TRAIN_EVENTS}
uniform int u_ntHalt;   // block id of the halt called at when a focus sprint ends (-1: none)
uniform float u_ntLow;  // 1 in Low-Power mode: fewer octaves, no second star / cloud layer
uniform float u_ntDate; // month (0..11) + day / 32, for the seasons
uniform vec4 u_ntStop;  // the halt called at: opacity, starting signal (0 red..1 green), station life, halt-only offset (cells)
uniform vec2 u_ntStop2; // local clock hours (station clock), chimney smoke amount

float tRidge(float X, int c, int k, int oct) {
  float a = 0.0;
  float b = 0.5;
  float f = 1.0;
  for (int i = 0; i < 4; i++) {
    if (i >= oct) break;
    float n = noiset(vec2(X * f, 0.37), ivec2(c, k + i * 31));
    a += b * (1.0 - abs(2.0 * n - 1.0));
    b *= 0.5;
    f *= 2.0;
    c *= 2;
  }
  return a;
}

// broad two-octave version, used only for the lit / shaded side of a massif
float tRidgeLo(float X, int c, int k) {
  float n0 = noiset(vec2(X, 0.37), ivec2(c, k));
  float n1 = noiset(vec2(X * 2.0, 0.37), ivec2(c * 2, k + 31));
  return 0.5 * (1.0 - abs(2.0 * n0 - 1.0)) + 0.25 * (1.0 - abs(2.0 * n1 - 1.0));
}

float tHills(float X, int c, int k) {
  float a = 0.0;
  float b = 0.5;
  float f = 1.0;
  for (int i = 0; i < 3; i++) {
    a += b * noiset(vec2(X * f, 0.61), ivec2(c, k + i * 17));
    b *= 0.5;
    f *= 2.0;
    c *= 2;
  }
  return a;
}

// anti-aliased rectangle
float ntBox(vec2 p, vec2 lo, vec2 hi, float e) {
  vec2 a = smoothstep(lo - e, lo + e, p) * smoothstep(hi + e, hi - e, p);
  return a.x * a.y;
}

// the line's own (invented) pennant: teal over cream, a brass disc at the hoist
vec3 ntFlag(vec2 q) {
  vec3 c = q.y > 0.5 ? vec3(0.16, 0.48, 0.5) : vec3(0.9, 0.84, 0.68);
  return mix(c, vec3(0.95, 0.72, 0.28), smoothstep(0.24, 0.17, length((q - vec2(0.27, 0.5)) * vec2(1.4, 1.0))));
}

// noise at 1/2^n of a layer's cell frequency, exact across cell wraps
float tSlow(float X, int c, int n, int k) {
  int m = (1 << n) - 1;
  return noiset(vec2((float(c & m) + X) / float(1 << n), 0.5), ivec2(c >> n, k));
}

// Warm light thrown by the sleeper car's windows: three or four soft pools fixed to the train
// (x, y on screen), 0 by day.
float ntPool(float x, float y) {
  float k = smoothstep(0.3, 0.8, u_sky.x) * smoothstep(0.62, 0.08, y);
  if (k <= 0.0) return 0.0;
  float asp = u_resolution.x / u_resolution.y;
  float sp = max(0.5, asp * 0.3);
  float c = (floor(x / sp) + 0.5) * sp;
  float w = sp * 0.2 * (1.0 + (0.25 - y) * 1.2);
  float dx = (x - c) / w;
  return k * exp(-dx * dx * 1.6);
}

vec3 renderNightTrain(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  float x = (uv.x - 0.5) * asp;
  float y = uv.y;
  float px = 1.0 / u_resolution.y;
  float aa = 1.4 * px;
  float night = u_sky.x;
  float moon = u_sky.w;
  float amb = u_sky.z;
  float relief = u_pA.x;
  float hz = 0.45;
  float ptr = u_pointer.x;
  bool lowQ = u_ntLow > 0.5;
  int ridgeOct = lowQ ? 3 : 4;

  // --- sky -----------------------------------------------------------------
  float sy = clamp((y - hz + 0.06) / (1.06 - hz), 0.0, 1.0);
  vec3 col = mix(u_horizon, u_skyMid, smoothstep(0.0, 0.66, sy));
  col = mix(col, u_skyTop, smoothstep(0.5, 1.15, sy));

  vec2 cpos = vec2((u_pA.y - 0.5) * min(1.15, asp * 0.72), hz + 0.03 + u_sky.y * 0.95);
  float cd = length(vec2(x, y) - cpos);
  float sunSide = clamp((cpos.x - x) * 3.0, -1.0, 1.0);
  col += u_sunCol * (exp(-cd * cd * 22.0) * 0.45 + exp(-cd * cd * 2.4) * 0.22) * mix(1.25, 0.42, moon);
  col += mix(u_horizon, u_sunCol, 0.4) * exp(-cd * 2.1) * 0.42 * (1.0 - moon);
  col += u_sunCol * exp(-abs(x - cpos.x) * 1.5) * exp(-sy * 6.0) * 0.34 * (1.0 - moon * 0.7);

  float X0 = (x + ptr * ${P(0)}) * ${F(0)} + u_layerFrac[0];
  int C0 = u_layerCell[0];

  // Stars sit at infinity: no travel drift (v1 drifted them by layer 0's
  // fraction, so the whole field jumped ~2% of the screen every 3 minutes).
  // Everything below hz - 0.07 is covered by the valley floor, so the sky's
  // costly parts are skipped there.
  if (y > hz - 0.05 && night > 0.0) {
    vec2 sp = vec2(x, y);
    float st = starCell(sp, 44.0, u_resolution.y / 44.0, 0.0);
    if (!lowQ) st += starCell(sp + 3.7, 86.0, u_resolution.y / 86.0, 13.0) * 0.7;
    col += vec3(0.84, 0.9, 1.0) * st * night * smoothstep(0.02, 0.4, sy) * (1.0 - u_rain * 0.6) * (0.85 + u_highs * 0.3);
  }

  float cr = mix(0.034, 0.027, moon);
  if (cd < cr + 2.0 * aa) {
    float disc = smoothstep(cr + aa, cr - aa, cd);
    float mare = noiset((vec2(x, y) - cpos) * 46.0 + 7.0, ivec2(0)) * 0.5 + noiset((vec2(x, y) - cpos) * 110.0, ivec2(0)) * 0.25;
    vec3 discCol = u_sunCol * mix(2.6, 1.7 * (0.72 + 0.4 * mare), moon);
    col = mix(col, discCol, disc);
  }

  // high cloud streaks, lit from the horizon
  if (y > hz + 0.1 && y < 1.02) {
    float cl = noiset(vec2(X0 * 1.0, y * 9.0), ivec2(C0, 40)) * 0.6;
    cl += lowQ ? 0.2 : noiset(vec2(X0 * 3.0, y * 26.0), ivec2(C0 * 3, 90)) * 0.4;
    float band = smoothstep(hz + 0.1, hz + 0.3, y) * smoothstep(1.02, 0.7, y);
    float cloud = smoothstep(0.52 - u_rain * 0.16, 0.86, cl) * band * (0.55 + u_rain * 0.4);
    vec3 cloudCol = mix(u_skyMid * 1.25, u_horizon, 0.45 * smoothstep(0.75, 0.2, sy)) + u_sunCol * exp(-cd * cd * 5.0) * 0.35;
    col = mix(col, cloudCol * (0.7 + amb * 0.4), cloud);
  }

  // --- shared light --------------------------------------------------------
  vec3 haze = mix(u_horizon, u_skyMid, 0.42) * (0.94 - 0.1 * night);
  vec3 light = mix(u_skyMid * 1.5, u_sunCol, 0.55 - 0.3 * moon) * (0.16 + amb * 1.08);
  vec3 warm = vec3(1.0, 0.7, 0.36);
  float lamps = smoothstep(0.22, 0.5, night);                    // lights come on at dusk
  float awake = mix(0.78, 0.3, smoothstep(0.5, 1.0, night));     // ...and go out toward midnight
  // seasons from the listener's calendar: snow Dec-Feb, string lights through Advent
  float winter = max(smoothstep(10.6, 11.2, u_ntDate), 1.0 - smoothstep(1.6, 2.2, u_ntDate));
  bool advent = u_ntDate >= 11.0 || u_ntDate < 0.2;
  vec3 snowC = vec3(0.8, 0.83, 0.9) * light;

  // Each layer below is evaluated only inside the band of rows it can reach
  // and that nearer, opaque layers do not fully cover (ridge sums <= 0.9375,
  // lattice noise is 0..1). The picture is unchanged; roughly half the
  // per-pixel noise work disappears.
  float yFloor = hz - 0.07 - aa;   // valley floor is opaque below this
  float yVillage = hz - 0.26 - aa; // village ground is opaque below this
  float yLine = hz - 0.335 - aa;   // line-side ground is opaque below this
  float yBank = 0.07 - 3.0 * aa;   // embankment is opaque below this

  // --- 0: far massif -------------------------------------------------------
  if (y > yFloor && y < hz - 0.03 + relief * 0.352 + aa) {
    float r = tRidge(X0, C0, 3, ridgeOct);
    float h = hz - 0.03 + relief * 0.25 * r * r * 1.6;
    float sl = lowQ ? 0.0 : (tRidgeLo(X0 + 0.06, C0, 3) - tRidgeLo(X0 - 0.06, C0, 3)) / 0.12;
    float lit = mix(0.5, clamp(0.5 - sl * sunSide * 0.45, 0.0, 1.0), exp(-(h - y) * 7.0));
    float m = smoothstep(aa, -aa, y - h);
    float alt = (y - hz) / (relief * 0.24);
    float snow = smoothstep(0.42, 0.62, alt + winter * 0.2 + noiset(vec2(X0 * 9.0, y * 30.0), ivec2(C0 * 9, 31)) * 0.2);
    vec3 c = mix(vec3(0.3, 0.32, 0.4), vec3(0.95, 0.96, 1.0), snow) * light * (0.55 + 0.75 * lit);
    col = mix(col, mix(c, haze, 0.58), m);   // v5.3: a little less haze, so the massif stands off the sky
  }

  // --- 1: mid range --------------------------------------------------------
  float X1 = (x + ptr * ${P(1)}) * ${F(1)} + u_layerFrac[1];
  int C1 = u_layerCell[1];
  if (y > yFloor && y < hz - 0.075 + relief * 0.141 + aa) {
    float r = tRidge(X1, C1, 9, ridgeOct);
    float h = hz - 0.075 + relief * 0.15 * r;
    float sl = lowQ ? 0.0 : (tRidgeLo(X1 + 0.06, C1, 9) - tRidgeLo(X1 - 0.06, C1, 9)) / 0.12;
    float lit = mix(0.5, clamp(0.5 - sl * sunSide * 0.5, 0.0, 1.0), exp(-(h - y) * 9.0));
    float m = smoothstep(aa, -aa, y - h);
    vec3 c = mix(vec3(0.17, 0.22, 0.21), vec3(0.32, 0.31, 0.31), smoothstep(0.3, 0.7, r)) * light * (0.45 + 0.9 * lit);
    col = mix(col, mix(c, haze, 0.38), m);   // v5.3: darker and crisper than the massif behind it
  }

  // --- valley floor: fields and still water --------------------------------
  if (y > yVillage) {
    float top = hz - 0.07;
    if (y < top + aa) {
    float m = smoothstep(aa, -aa, y - top);
    float fieldN = noiset(vec2(X1 * 6.0, y * 60.0), ivec2(C1 * 6, 5));
    vec3 c = mix(vec3(0.36, 0.4, 0.2), vec3(0.5, 0.44, 0.24), fieldN) * light;
    float lake = smoothstep(0.44, 0.62, noiset(vec2(X1, 0.2), ivec2(C1, 150))) * smoothstep(top - 0.05, top - 0.02, y) * smoothstep(top, top - 0.012, y);
    vec3 water = mix(u_horizon, u_skyMid, 0.35) * 0.82;
    water += u_sunCol * exp(-abs(x - cpos.x) * 9.0) * (0.55 + 0.45 * noiset(vec2(x * 90.0, y * 400.0 + u_time * 1.5), ivec2(0))) * 0.6;
    // the far villages' street lamps, each a wavering warm streak on the water after dark
    float lx = X1 * 34.0;
    float lh = hash11(floor(lx) + float(C1 * 34) * 0.013);
    float wob = sin(y * 900.0 + u_time * 1.2 + lh * 30.0) * 0.08;
    water += warm * smoothstep(0.16, 0.0, abs(fract(lx) - 0.5 + wob)) * step(0.82, lh) * smoothstep(0.4, 0.8, night) * (0.5 + 0.5 * sin(y * 2600.0 + lh * 9.0)) * 0.5;
    c = mix(c, snowC, winter * 0.45);
    c = mix(mix(c, haze, 0.36), water, lake);
    // v5.3: distant villages: small clusters of warm lights across the valley floor after dusk
    if (lamps > 0.0) {
      float cl = smoothstep(0.58, 0.78, noiset(vec2(X1 * 2.0, 3.0), ivec2(C1 * 2, 61)));
      if (cl > 0.0) {
        for (int k = 0; k < 3; k++) {
          float fk = float(k);
          float yr = top - 0.011 - fk * 0.009;
          float K = 60.0 + fk * 23.0;   // each row its own spacing, so they never line up like windows
          float lx = X1 * K + fk * 0.37;
          float h = hash11(floor(lx) + float(C1) * K + fk * 1000.0);
          float dx = (fract(lx) - (0.1 + 0.8 * fract(h * 7.0))) / (K * ${F(1)});
          float dy = y - yr - (fract(h * 13.0) - 0.5) * 0.008;
          float glow = 0.5 + 0.7 * fract(h * 29.0);
          c += warm * step(h, 0.32 * cl) * (1.0 - lake) * exp(-(dx * dx + dy * dy) / (aa * aa * 0.7)) * glow * lamps;
        }
      }
    }
    col = mix(col, c, m);
    }
    // Now and then another train crosses the far valley: in ~6 of 10 five-minute
    // slots (hashed with the cable code, so it feels met, not scheduled) it
    // takes ~100 s to pass. Lit windows after dusk; a dim headlamp.
    float yb = top - 0.008;
    if (abs(y - yb - 0.003) < 0.012) {
      float tp = u_time / 300.0;
      int sid = int(floor(tp)) * 3 + int(u_seed.x * 4096.0) * 7;
      float s = (fract(tp) * 300.0 - hashI(sid + 13) * 190.0) / 100.0;
      if (hashI(sid + 11) < 0.6 && s > 0.0 && s < 1.0) {
        float dir = hashI(sid + 12) < 0.5 ? -1.0 : 1.0;
        float q = (x - dir * mix(-1.3, 1.3, s)) * dir; // 0 at the locomotive, negative along the cars
        float len = 0.2 + 0.12 * hashI(sid + 14);
        float car = step(0.06, fract(-q / 0.042));
        float body = ntBox(vec2(q, y), vec2(-len, yb), vec2(0.0, yb + 0.0055), aa) * car;
        float wq = fract(-q / 0.0084);
        float win = step(0.3, wq) * step(wq, 0.72) * step(abs(y - yb - 0.0032), 0.0011) * step(q, -0.012);
        vec3 tc = mix(vec3(0.2, 0.17, 0.17) * light, mix(u_skyMid, warm * 1.3, lamps), win);
        col = mix(col, mix(tc, haze, 0.42 - 0.3 * win * lamps), body);
        vec2 hd = vec2(q, y - yb - 0.002);
        col += vec3(1.0, 0.88, 0.7) * smoothstep(0.1, 0.5, night) * (exp(-dot(hd, hd) * 90000.0) * 0.9 + exp(-dot(hd, hd) * 2500.0) * 0.06);
      }
    }
    // mist pooling under the mountains
    float mist = exp(-abs(y - (hz - 0.07)) * 34.0) * (0.16 + 0.3 * night * (1.0 - moon * 0.5) + u_rain * 0.3);
    col = mix(col, haze * 1.05, clamp(mist, 0.0, 0.7));
  }

  // --- 2: wooded hills -----------------------------------------------------
  float X2 = (x + ptr * ${P(2)}) * ${F(2)} + u_layerFrac[2];
  int C2 = u_layerCell[2];
  if (y > yVillage && y < hz - 0.062 + aa) {
    float hl = tHills(X2, C2, 21);
    float wood = smoothstep(0.35, 0.65, noiset(vec2(X2 * 2.0, 0.8), ivec2(C2 * 2, 60)) + (u_pA.w - 0.5) * 0.7);
    float trees = noiset(vec2(X2 * 48.0, 0.3), ivec2(C2 * 48, 33)) * 0.6;
    trees = (trees + (lowQ ? 0.2 : noiset(vec2(X2 * 96.0, 0.3), ivec2(C2 * 96, 35)) * 0.4)) * 0.014 * wood;
    float h = hz - 0.19 + 0.13 * hl + trees;
    float m = smoothstep(aa, -aa, y - h);
    float depth = clamp((h - y) * 9.0, 0.0, 1.0);
    vec3 c = mix(vec3(0.34, 0.4, 0.18), vec3(0.11, 0.19, 0.12), wood) * light * (0.95 - 0.3 * depth);
    c *= lowQ ? 1.0 : 0.85 + 0.3 * noiset(vec2(X2 * 12.0, y * 50.0), ivec2(C2 * 12, 71));
    c = mix(c, snowC * 0.9, winter * 0.4 * (1.0 - wood));
    col = mix(col, mix(c, haze, 0.27), m);
  }

  if (u_evE.x > 2.5 && u_evE.x < 3.5) col += evLanterns(vec2(x, y), asp, u_evE.y) * u_evE.w * mix(0.55, 1.0, lamps); // lanterns, behind the near village

  // --- 3: villages ---------------------------------------------------------
  float X3 = (x + ptr * ${P(3)}) * ${F(3)} + u_layerFrac[3];
  int C3 = u_layerCell[3];
  if (y > yLine && y < hz - 0.103 + aa) {
    float g = hz - 0.26 + 0.03 * tSlow(X3, C3, 4, 77) + 0.012 * tSlow(X3, C3, 2, 79);
    float m = smoothstep(aa, -aa, y - g);
    float fieldN = noiset(vec2(X3, (y - g) * 90.0), ivec2(C3, 12));
    vec3 ground = mix(vec3(0.3, 0.36, 0.17), vec3(0.44, 0.4, 0.2), fieldN) * light * 0.9;
    ground = mix(ground, snowC * 0.88, winter * 0.5);
    col = mix(col, mix(ground, haze, 0.17), m);

    float cellX = floor(X3);
    float fx = X3 - cellX;
    // sampled once per plot (at its centre) so a house is never cut by the region edge
    float Xc3 = cellX + 0.5;
    float region = smoothstep(0.9 - u_pA.z * 0.62, 1.02 - u_pA.z * 0.5, tSlow(Xc3, C3, 5, 91) + 0.4 * tSlow(Xc3, C3, 3, 93));
    int id = C3 + int(cellX);
    float h1 = hashI(id * 7 + 1);
    float h2 = hashI(id * 7 + 2);
    float h3 = hashI(id * 7 + 3);
    float v = (y - g) * ${F(3)};
    // The Residence: about one plot in 400 (every ~7 min), village or not. A
    // pennant on the roof, and one upstairs window lit however late it gets.
    bool resid = hashI(id * 7 + 6) < 0.0025;
    if ((h1 < region * 0.82 || resid) && v > -0.05 && v < 1.6) {
      bool church = h3 > 0.93 && !resid;
      float w = resid ? 0.42 : church ? 0.16 : mix(0.3, 0.46, h2);
      float bh = resid ? 0.5 : church ? 0.95 : mix(0.26, 0.5, h3 * 1.07);
      float rh = resid ? 0.16 : church ? 0.5 : mix(0.14, 0.3, h2);
      float cx = resid ? 0.5 : 0.5 + (h3 - 0.5) * 0.12;
      float u = (fx - cx) / w;
      float au = abs(u);
      float top = bh + rh * max(0.0, 1.0 - au);
      float ea = aa * ${F(3)};
      float body = smoothstep(1.0 + ea / w, 1.0 - ea / w, au) * smoothstep(top + ea, top - ea, v) * step(-0.02, v);
      float roof = step(bh, v);
      vec3 wall = (resid ? vec3(0.88, 0.85, 0.76) : mix(vec3(0.82, 0.76, 0.66), vec3(0.62, 0.52, 0.44), h2)) * light * mix(0.95, 0.6, step(0.0, -u * sunSide));
      vec3 roofC = mix(vec3(0.46, 0.2, 0.13), vec3(0.2, 0.2, 0.24), step(0.5, h1 / max(region, 0.01)) + float(resid)) * light;
      roofC = mix(roofC, snowC, winter * 0.85);
      vec3 hc = mix(wall, roofC, roof);
      // windows
      float cols = church ? 1.0 : (h2 > 0.5 || resid ? 3.0 : 2.0);
      float rows = church ? 3.0 : (bh > 0.38 ? 2.0 : 1.0);
      float wu = (u * 0.5 + 0.5) * cols;
      float wv = v / bh * rows;
      vec2 wf = vec2(fract(wu), fract(wv)) - 0.5;
      float win = step(abs(wf.x), 0.22) * step(abs(wf.y), 0.24) * step(v, bh) * step(au, 1.0);
      float wh = hashI(id * 31 + int(floor(wu)) * 5 + int(floor(wv)) * 11 + 9);
      float on = (resid ? float(floor(wu) == 2.0 && floor(wv) == 1.0) : step(wh, awake)) * lamps;
      vec3 glass = mix(u_skyMid * 0.8, wall * 0.35, 0.5);
      vec3 lit = warm * mix(1.0, 0.75 + 0.5 * wh, 0.6) * (1.55 + u_energy * 0.25);
      hc = mix(hc, mix(glass, lit, on), win);
      col = mix(col, mix(hc, haze, 0.15 * (1.0 - on * win)), body);
      // spill of light around lit houses
      float litHouse = (resid ? 1.0 : step(hashI(id * 31 + 9), awake)) * lamps;
      // Advent: a string of small static bulbs under the eaves of some lit houses
      if (advent && litHouse > 0.0 && h2 < 0.55 && !church) {
        float bu = (u * 0.5 + 0.5) * 8.0;
        vec2 bd = vec2((fract(bu) - 0.5) * w * 0.25, v - bh + 0.04);
        float bi = hashI(id * 17 + int(floor(bu)));
        vec3 bc = bi < 0.25 ? vec3(1.0, 0.55, 0.2) : bi < 0.5 ? vec3(1.0, 0.3, 0.25) : bi < 0.75 ? vec3(0.4, 0.9, 0.45) : vec3(1.0, 0.9, 0.7);
        col += bc * exp(-dot(bd, bd) * 2500.0) * 1.1 * litHouse * step(au, 1.0);
      }
      if (resid) {
        // flagpole and pennant on the ridge
        vec2 fp = vec2(fx, v);
        float tv = bh + rh;
        col = mix(col, vec3(0.12, 0.12, 0.14) * light, ntBox(fp, vec2(cx - 0.011, tv - 0.05), vec2(cx + 0.011, tv + 0.42), ea));
        vec2 fq = (fp - vec2(cx + 0.011, tv + 0.22)) / vec2(0.26, 0.18);
        fq.y += 0.05 * sin(fq.x * 5.0 - u_time * 1.2) * fq.x;
        col = mix(col, mix(ntFlag(fq) * (light * 0.8 + 0.25 * lamps), haze, 0.12), ntBox(fq, vec2(0.0), vec2(1.0), ea * 4.0));
      }
      float gd = length(vec2((fx - cx) * 1.0, (v - bh * 0.5) * 1.0));
      col += warm * exp(-gd * gd * 7.0) * 0.1 * litHouse * (1.0 - body * 0.6);
    }
    // street lamps at the edge of a plot
    float lampHere = step(hashI(id * 7 + 5), region * 0.45) * lamps;
    vec2 ld = vec2(fx - 0.04, v - 0.34);
    col += warm * (exp(-dot(ld, ld) * 900.0) * 1.4 + exp(-dot(ld, ld) * 40.0) * 0.12) * lampHere;
  }

  // --- 4: line-side trees ---------------------------------------------------
  float X4 = (x + ptr * ${P(4)}) * ${F(4)} + u_layerFrac[4];
  int C4 = u_layerCell[4];
  if (y > yBank && y < hz - 0.03) {
    float g = hz - 0.335 + 0.035 * tSlow(X4, C4, 2, 51) + 0.01 * noiset(vec2(X4 * 2.0, 0.4), ivec2(C4 * 2, 53));
    float tree = 0.0;
    for (int k = 0; k < 2; k++) {
      float Xs = X4 + float(k) * 0.5;
      float cellX = floor(Xs);
      float fx = Xs - cellX;
      int id = (C4 + int(cellX)) * 2 + k;
      float ha = hashI(id * 5 + 1);
      float hb = hashI(id * 5 + 2);
      float hc = hashI(id * 5 + 3);
      float clearing = smoothstep(0.28, 0.6, tSlow(cellX + 0.5 - float(k) * 0.5, C4, 3, 57) + (u_pA.w - 0.5) * 0.5);
      if (ha > clearing * 0.9) continue;
      float th = mix(0.32, 0.95, hb) * (0.75 + 0.5 * clearing);
      float cx = 0.5 + (hc - 0.5) * 0.3;
      float u = (fx - cx) / mix(0.16, 0.26, hc);
      float v = (y - g) * ${F(4)} / th;
      float ea = aa * ${F(4)} * 3.5;
      float shape;
      if (hc < u_pA.w * 0.9 + 0.1) {
        // conifer: stacked tiers
        float tier = fract(v * 5.0);
        float wdt = (1.0 - v) * (0.62 + 0.38 * (1.0 - tier));
        shape = smoothstep(ea, -ea, abs(u) - wdt) * step(0.0, v) * step(v, 1.0);
      } else {
        // broadleaf: lumpy crown on a trunk
        vec2 cq = vec2(u * 0.75, (v - 0.62) * 1.9);
        float an = atan(cq.y, cq.x);
        float lump = (sin(an * 3.0 + ha * 40.0) * 0.5 + sin(an * 5.0 + ha * 17.0) * 0.32 + sin(an * 9.0 + ha * 7.0) * 0.18) * 0.1 + 0.1;
        float crown = smoothstep(ea, -ea, length(cq) - 0.6 - lump);
        float trunk = smoothstep(ea, -ea, abs(u) - 0.07) * step(0.0, v) * step(v, 0.5);
        shape = max(crown, trunk);
      }
      tree = max(tree, shape);
    }
    float m = max(smoothstep(aa, -aa, y - g), tree);
    vec3 c = mix(vec3(0.07, 0.13, 0.09), vec3(0.16, 0.2, 0.1), smoothstep(g + 0.02, g - 0.06, y)) * light * 0.8;
    col = mix(col, mix(c, haze, 0.08), m);
  }

  // --- 5: poles and wires ---------------------------------------------------
  float X5 = (x + ptr * ${P(5)}) * ${F(5)} + u_layerFrac[5];
  if (y > yBank && y < 0.6 + aa) {
    // The occasional halt: about one four-pole block in 50 (every ~6 min, at
    // seeded, irregular intervals), and always the block just ahead when a
    // focus sprint finishes, so the sprint ends with the train calling at a
    // lit country station.
    // The halt called at may be drawn with its own offset (reduced motion
    // frames it without moving the scene); every other block uses X5.
    float X5h = X5 + u_ntStop.w;
    int pc = u_layerCell[5] + int(floor(X5h));
    int blk = pc >> 2;
    bool stopHalt = blk == u_ntHalt;
    if (!stopHalt && u_ntStop.w != 0.0) {
      X5h = X5;
      pc = u_layerCell[5] + int(floor(X5));
      blk = pc >> 2;
    }
    float occ = 0.0; // station parts the pole line passes behind
    if (y < (stopHalt ? 0.37 : 0.3) && (stopHalt || hashI(blk * 13 + 5) < 0.02)) {
      vec3 col0 = col;
      vec2 p = vec2((float(pc & 3) + fract(X5h)) / ${F(5)}, y); // 0..1.67 along the block
      vec3 hb = vec3(hashI(blk * 13 + 6), hashI(blk * 13 + 7), hashI(blk * 13 + 8));
      // a station expecting a train has its lamps lit a little early
      float lampsH = stopHalt ? max(lamps, u_ntStop.z * smoothstep(0.05, 0.3, night)) : lamps;
      float yP = 0.158;
      vec3 stone = mix(vec3(0.46, 0.43, 0.38), vec3(0.55, 0.5, 0.43), hb.x) * light;
      float pl = ntBox(p, vec2(0.1, 0.0), vec2(1.57, yP), aa);
      col = mix(col, mix(stone * 0.45, stone * 1.1, smoothstep(yP - 0.007, yP - 0.004, y)), pl);
      // station house with a canopy over the platform
      float b0 = 0.62 + hb.x * 0.25;
      float bw = 0.3;
      float bh = 0.07;
      float rx = abs((p.x - b0) / bw - 0.5);
      float roof = smoothstep(aa, -aa, y - yP - bh - 0.034 * (1.0 - rx / 0.56)) * step(yP + bh - 0.004, y) * step(rx, 0.56);
      float house = ntBox(p, vec2(b0, yP), vec2(b0 + bw, yP + bh), aa);
      vec3 hc = vec3(0.78, 0.7, 0.58) * light;
      vec2 wp = vec2(abs(p.x - b0 - bw * 0.5), y);
      float wn = ntBox(wp, vec2(0.075, yP + 0.03), vec2(0.105, yP + 0.055), aa);
      wn *= 1.0 - 0.7 * max(ntBox(wp, vec2(0.0888, 0.0), vec2(0.0912, 1.0), aa * 0.5), ntBox(wp, vec2(0.0, yP + 0.0415), vec2(1.0, yP + 0.0435), aa * 0.5));
      hc = mix(hc, mix(u_skyMid * 0.6, warm * 1.25, lampsH), wn);
      col = mix(col, vec3(0.25, 0.2, 0.19) * light, ntBox(p, vec2(b0 + bw * 0.72, yP + bh), vec2(b0 + bw * 0.78, yP + bh + 0.034), aa));
      hc = mix(hc, vec3(0.2, 0.15, 0.12) * light, ntBox(p, vec2(b0 + bw * 0.5 - 0.016, yP), vec2(b0 + bw * 0.5 + 0.016, yP + 0.05), aa));
      // station clock over the door, showing the listener's own time
      vec2 kd = p - vec2(b0 + bw * 0.5, yP + 0.0605);
      if (dot(kd, kd) < 0.0001) {
        float kr = length(kd);
        hc = mix(hc, vec3(0.1, 0.1, 0.11) * light, smoothstep(0.0074 + aa, 0.0074 - aa, kr));
        vec3 face = vec3(0.9, 0.88, 0.8) * (light + 0.55 * lampsH * warm);
        float hand = 0.0;
        for (int k = 0; k < 2; k++) {
          float ang = 6.2832 * (k == 0 ? u_ntStop2.x / 12.0 : fract(u_ntStop2.x));
          vec2 dir = vec2(sin(ang), cos(ang));
          float t = clamp(dot(kd, dir), 0.0, k == 0 ? 0.0034 : 0.0052);
          hand = max(hand, smoothstep(0.0008 + px * 0.6, 0.0008 - px * 0.3, length(kd - dir * t)));
        }
        hc = mix(hc, mix(face, vec3(0.08, 0.08, 0.1), hand), smoothstep(0.0062 + aa, 0.0062 - aa, kr));
      }
      col = mix(col, hc, house);
      col = mix(col, mix(vec3(0.22, 0.2, 0.24) * light, snowC, winter * 0.85), roof);
      float cpx = (b0 - p.x) / 0.1;
      float canopy = ntBox(p, vec2(b0 - 0.3, yP + 0.064), vec2(b0, yP + 0.071), aa);
      canopy = max(canopy, step(abs(fract(cpx) - 0.5), 0.018) * step(0.0, cpx) * step(cpx, 3.0) * step(y, yP + 0.068));
      col = mix(col, vec3(0.17, 0.22, 0.2) * light, canopy);
      occ = max(max(pl, house), max(roof, canopy));
      // a bench under the canopy
      vec2 bq = vec2(abs(p.x - (b0 - 0.15)), y - yP);
      if (bq.x < 0.03 && bq.y < 0.02) {
        float bench = max(ntBox(bq, vec2(0.0, 0.0075), vec2(0.026, 0.0102), aa), ntBox(bq, vec2(0.0, 0.0128), vec2(0.026, 0.0152), aa));
        bench = max(bench, ntBox(bq, vec2(0.0, 0.0168), vec2(0.026, 0.0188), aa));
        bench = max(bench, ntBox(bq, vec2(0.0195, 0.0), vec2(0.0225, 0.0188), aa * 0.7));
        col = mix(col, vec3(0.2, 0.14, 0.1) * light * (1.0 + lampsH * 0.5), bench);
      }
      // name board: a line of small glyphs nobody can quite read at this speed
      float nb = max(1.22, b0 + bw + 0.15);
      col = mix(col, vec3(0.1, 0.1, 0.12) * light, ntBox(vec2(abs(p.x - nb - 0.085), y), vec2(0.06, yP), vec2(0.064, yP + 0.045), aa));
      float board = ntBox(p, vec2(nb, yP + 0.042), vec2(nb + 0.17, yP + 0.064), aa);
      float lq = (p.x - nb - 0.014) / 0.0118;
      vec2 gq = vec2(fract(lq) * 1.25, (y - yP - 0.047) / 0.012) * 3.0;
      int gi = int(floor(lq));
      float glyph = step(hashI(blk * 131 + gi * 9 + int(gq.x) * 3 + int(gq.y)), 0.6) * step(gq.x, 3.0) * step(0.0, gq.y) * step(gq.y, 3.0);
      glyph *= step(0.0, lq) * step(lq, 12.0) * step(0.14, hashI(blk * 7 + gi));
      col = mix(col, mix(vec3(0.12, 0.17, 0.22), vec3(0.66, 0.64, 0.56), glyph) * (light + 0.12 * lampsH), board);
      // the line's pennant on a short mast by the house, at some halts
      if (hb.z < 0.45) {
        float mx = b0 + bw + 0.035;
        col = mix(col, vec3(0.12, 0.12, 0.14) * light, ntBox(p, vec2(mx - 0.0017, yP), vec2(mx + 0.0017, yP + 0.13), aa * 0.8));
        vec2 fq = (p - vec2(mx, yP + 0.098)) / vec2(0.046, 0.03);
        fq.y += 0.06 * sin(fq.x * 5.0 - u_time * 1.2) * fq.x;
        col = mix(col, ntFlag(fq) * (light * 0.9 + 0.2 * lampsH), ntBox(fq, vec2(0.0), vec2(1.0), aa / 0.03));
      }
      // someone waiting under the first lamp, case at their feet
      if (hb.y < 0.6) {
        vec2 fg = p - vec2(0.27 + hb.z * 0.08, yP);
        float fig = max(ntBox(fg, vec2(-0.0042, 0.0), vec2(0.0042, 0.024), aa), smoothstep(0.0046 + aa, 0.0046 - aa, length(fg - vec2(0.0, 0.03))));
        fig = max(fig, ntBox(fg, vec2(0.0065, 0.0), vec2(0.0145, 0.008), aa));
        col = mix(col, vec3(0.06, 0.06, 0.08) * (0.5 + light), fig);
      }
      // platform lamps
      for (int k = 0; k < 2; k++) {
        float lpx = 0.2 + float(k) * 1.28;
        col = mix(col, vec3(0.1, 0.1, 0.12) * light, max(ntBox(p, vec2(lpx - 0.0018, yP), vec2(lpx + 0.0018, yP + 0.086), aa * 0.8), ntBox(p, vec2(lpx - 0.007, yP + 0.084), vec2(lpx + 0.007, yP + 0.09), aa)));
        vec2 ld = p - vec2(lpx, yP + 0.082);
        col += warm * lampsH * (exp(-dot(ld, ld) * 30000.0) * 1.3 + exp(-dot(ld, ld) * 500.0) * 0.1);
        col += warm * lampsH * 0.1 * exp(-ld.x * ld.x * 80.0) * pl;
      }
      // warm spill from the lit station windows across the platform
      float spill = (p.x - b0 - bw * 0.5) / 0.24;
      col += warm * lampsH * 0.08 * exp(-spill * spill) * pl * smoothstep(yP - 0.045, yP, y);
      // starting signal past the house: red while a train stands here, then a
      // slow crossfade to green before it leaves (passing halts show green)
      float sx = b0 + bw + 0.1;
      vec2 sq = vec2(p.x - sx, y - yP - 0.118);
      if (abs(sq.x) < 0.07 && abs(sq.y) < 0.12) {
        vec3 iron = vec3(0.1, 0.1, 0.12) * light;
        col = mix(col, iron, ntBox(sq, vec2(-0.0016, -0.118), vec2(0.0016, -0.01), aa * 0.8));
        col = mix(col, vec3(0.05, 0.05, 0.06), smoothstep(aa, -aa, length(max(abs(sq) - vec2(0.0035, 0.0125), 0.0)) - 0.003));
        float sg = stopHalt ? smoothstep(0.0, 1.0, u_ntStop.y) : 1.0;
        vec2 dr = sq - vec2(0.0, 0.0072);
        vec2 dg = sq + vec2(0.0, 0.0072);
        vec3 red = vec3(1.0, 0.16, 0.08);
        vec3 grn = vec3(0.25, 1.0, 0.6);
        float glow = 0.35 + 0.65 * smoothstep(0.1, 0.6, night);
        col = mix(col, mix(vec3(0.1, 0.06, 0.06), red * (1.0 + glow), 1.0 - sg), smoothstep(0.0036 + aa, 0.0036 - aa, length(dr)));
        col = mix(col, mix(vec3(0.05, 0.09, 0.07), grn * (1.0 + glow), sg), smoothstep(0.0036 + aa, 0.0036 - aa, length(dg)));
        col += (red * (1.0 - sg) * exp(-dot(dr, dr) * 6000.0) + grn * sg * exp(-dot(dg, dg) * 6000.0)) * 0.16 * glow;
      }
      // chimney smoke while a train stands here
      if (stopHalt && u_ntStop2.y > 0.0) {
        vec2 cq = vec2(p.x - b0 - bw * 0.75, y - yP - bh - 0.036);
        if (cq.y > -0.006 && cq.y < 0.105 && cq.x > -0.1 && cq.x < 0.035) {
          float sm = 0.0;
          for (int k = 0; k < 4; k++) {
            float a = fract(u_time * 0.085 + float(k) * 0.25);
            vec2 d = cq - vec2(-0.055 * a * a + 0.003 * sin(u_time * 0.4 + float(k) * 2.3), 0.078 * a);
            float r = 0.0045 + 0.016 * a;
            sm += exp(-dot(d, d) / (r * r)) * smoothstep(0.0, 0.12, a) * (1.0 - a);
          }
          vec3 smokeC = mix(haze * 1.3, vec3(0.8, 0.79, 0.77) * light, 0.45) + warm * 0.06 * lampsH;
          col = mix(col, smokeC, clamp(sm * 0.6, 0.0, 0.5) * u_ntStop2.y);
        }
      }
      float ha = stopHalt ? u_ntStop.x : 1.0;
      col = mix(col0, col, ha);
      occ *= ha;
    }

    float fx = fract(X5);
    float dpole = min(fx, 1.0 - fx) / ${F(5)};
    float yT = 0.6;
    vec3 ink = mix(vec3(0.05, 0.05, 0.06), u_skyTop * 0.5, 0.4) * (0.4 + amb * 0.5);
    float pw = max(0.0026, 1.0 * px);
    float pole = smoothstep(pw + aa, pw - aa, dpole) * smoothstep(yT + aa, yT - aa, y) * (1.0 - occ);
    float arm = smoothstep(0.034 + aa, 0.034 - aa, dpole) * smoothstep(0.004 + aa, 0.004 - aa, abs(y - (yT - 0.022)));
    arm = max(arm, smoothstep(0.022 + aa, 0.022 - aa, dpole) * smoothstep(0.0035 + aa, 0.0035 - aa, abs(y - (yT - 0.055))));
    float sagc = 1.0 - (2.0 * fx - 1.0) * (2.0 * fx - 1.0);
    float wire = 0.0;
    float wt = max(0.0007, 0.5 * px); // v4: about a third thinner, so the far peaks breathe
    for (int j = 0; j < 3; j++) {
      float base = j == 2 ? yT - 0.055 : yT - 0.022;
      float yw = base + 0.004 - (0.042 + 0.006 * float(j)) * sagc;
      wire = max(wire, smoothstep(wt + px, wt - px * 0.4, abs(y - yw)) * (0.6 + 0.12 * float(j)));
    }
    col = mix(col, ink + warm * ntPool(x, y) * 0.5, max(max(pole, arm), wire * 0.9));
  }

  // the other train, on the next track: it runs against us, so it goes by the way the country does (evDiner
  // draws it heading right, hence the mirror)
  if (u_evE.x > 1.5 && u_evE.x < 2.5) {
    vec4 dn = evDiner(vec2(-x, y), u_evE.y, light, warm, lamps, aa * 1.6);
    col = mix(col, dn.rgb, dn.a * u_evE.w);
  }

  // --- 6: embankment --------------------------------------------------------
  float X6 = (x + ptr * ${P(6)}) * ${F(6)} + u_layerFrac[6];
  int C6 = u_layerCell[6];
  if (y < 0.13 + 3.0 * aa) {
    float g = 0.07 + 0.045 * tHills(X6 * 2.0, C6 * 2, 81);
    float grass = noiset(vec2(X6 * 40.0, 0.2), ivec2(C6 * 40, 83)) * 0.012 + noiset(vec2(X6 * 90.0, 0.2), ivec2(C6 * 90, 85)) * 0.006;
    float m = smoothstep(aa * 2.5, -aa * 2.5, y - g - grass);
    vec3 c = vec3(0.07, 0.1, 0.06) * light * (0.5 + 0.5 * smoothstep(g - 0.1, g, y));
    col = mix(col, c, m);
  }

  // --- 7: brush against the glass (motion-blurred) --------------------------
  float X7 = (x + ptr * ${P(7)}) * ${F(7)} + u_layerFrac[7];
  int C7 = u_layerCell[7];
  if (y < 0.21) {
    float n = noiset(vec2(X7, 0.5), ivec2(C7, 97));
    float h = 0.0 + 0.1 * n * n + 0.07 * smoothstep(0.68, 1.0, tSlow(X7, C7, 2, 99));
    float m = smoothstep(h + 0.035, h - 0.02, y);
    col = mix(col, vec3(0.025, 0.035, 0.03) * (0.4 + amb * 0.7), m * 0.94);
  }

  // the sleeper car's lit windows throw warm pools across the embankment and the brush going by,
  // broken up by the leaves rushing past; at night only, breathing a little with the bass
  if (y < 0.26) {
    float leaves = 0.7 + 0.3 * noiset(vec2(X7 * 3.0, y * 9.0), ivec2(C7 * 3, 101));
    col += warm * ntPool(x, y) * leaves * 0.11 * (1.0 + 0.08 * u_bass) * (0.25 + 0.75 * smoothstep(0.0, 0.08, y)) * smoothstep(0.26, 0.15, y);
  }
  // and the cabin's own reading lamp, faintly mirrored in the top corner of the glass
  vec2 rl = vec2(x - asp * 0.5 + 0.16, y - 0.88);
  col += warm * (exp(-dot(rl, rl * vec2(1.0, 3.0)) * 60.0) * 0.05 + exp(-dot(rl, rl) * 2600.0) * 0.1) * smoothstep(0.35, 0.85, night);

  // the tunnel: a dark wall comes along the glass from ahead (the right: the country runs to the left), its lamps go
  // by, and the glass gives back the compartment; then daylight comes from ahead the same way
  if (u_evE.x > 3.5) {
    float et = u_evE.y;
    float mouth = asp * 0.7 - asp * 1.4 * clamp((et - 2.0) / 1.3, 0.0, 1.0);   // where the tunnel begins on the glass
    float day = asp * 0.7 - asp * 1.4 * clamp((et - 27.0) / 1.3, 0.0, 1.0);    // and where it ends
    float k = smoothstep(-0.12, 0.12, x - mouth) * smoothstep(-0.12, 0.12, day - x) * u_evE.w;
    if (k > 0.0) {
      vec3 wall = vec3(0.016, 0.015, 0.018) * (0.7 + 0.6 * noise(vec2(x * 1.5 + et * 9.0, y * 34.0)));
      vec3 room = evCompartment(vec2(x, y), et, warm, aa);
      vec3 tn = wall + room * smoothstep(4.0, 6.5, et) * (1.0 - smoothstep(25.0, 27.0, et));
      float lx = (1.7 - mod(et, 4.4) / 4.4 * 3.4) * max(asp, 1.0);
      tn += warm * exp(-abs(y - 0.77) * 26.0) * exp(-(x - lx) * (x - lx) * 5.0) * 0.16; // a lamp on the wall, smeared by the speed
      col = mix(col, tn, k);
    }
  }
  // the conductor, mirrored in the glass: clearer after dark. A reflection is light laid over the view, so it
  // only dims what is outside a little and adds to it
  if (u_evE.x > 0.5 && u_evE.x < 1.5) {
    vec4 cd = evConductor(vec2(x, y), asp, u_evE.y, warm, aa * 1.5);
    float dark = smoothstep(0.2, 0.7, night);
    col = mix(col, col * mix(0.5, 0.32, dark) + cd.rgb * mix(0.42, 0.66, dark), cd.a * u_evE.w);
  }

  // rain on the glass softens the far layers
  col = mix(col, haze * 0.8, u_rain * 0.12 * smoothstep(0.1, 0.5, y));
  col *= 1.3;
  return mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 1.15);
}
`;
