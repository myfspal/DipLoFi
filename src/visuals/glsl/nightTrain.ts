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
 */

export const TRAIN_LAYERS = [
  { freq: 1.1, parallax: 0.012 }, // 0 far massif
  { freq: 1.7, parallax: 0.03 }, //  1 mid range
  { freq: 2.3, parallax: 0.07 }, //  2 wooded hills
  { freq: 14.0, parallax: 0.15 }, // 3 villages
  { freq: 5.0, parallax: 0.3 }, //   4 line-side trees
  { freq: 2.4, parallax: 0.55 }, //  5 poles and wires
  { freq: 1.0, parallax: 1.0 }, //   6 embankment
  { freq: 2.6, parallax: 1.7 }, //   7 brush against the glass
];

const F = (i: number) => TRAIN_LAYERS[i].freq.toFixed(2);
const P = (i: number) => (TRAIN_LAYERS[i].parallax * 0.014).toFixed(5);

export const NIGHT_TRAIN = `
uniform int u_ntHalt;   // block id of the halt called at when a focus sprint ends (-1: none)
uniform float u_ntLow;  // 1 in Low-Power mode: fewer octaves, no second star / cloud layer
uniform float u_ntDate; // month (0..11) + day / 32, for the seasons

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

// noise at 1/2^n of a layer's cell frequency, exact across cell wraps
float tSlow(float X, int c, int n, int k) {
  int m = (1 << n) - 1;
  return noiset(vec2((float(c & m) + X) / float(1 << n), 0.5), ivec2(c >> n, k));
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
    float mare = noise((vec2(x, y) - cpos) * 46.0 + 7.0) * 0.5 + noise((vec2(x, y) - cpos) * 110.0) * 0.25;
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
    float snow = smoothstep(0.42, 0.62, alt + noise(vec2(X0 * 9.0, y * 30.0)) * 0.2);
    vec3 c = mix(vec3(0.3, 0.32, 0.4), vec3(0.95, 0.96, 1.0), snow) * light * (0.55 + 0.75 * lit);
    col = mix(col, mix(c, haze, 0.66), m);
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
    vec3 c = mix(vec3(0.2, 0.26, 0.24), vec3(0.34, 0.33, 0.33), smoothstep(0.3, 0.7, r)) * light * (0.5 + 0.8 * lit);
    col = mix(col, mix(c, haze, 0.46), m);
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
    water += u_sunCol * exp(-abs(x - cpos.x) * 9.0) * (0.55 + 0.45 * noise(vec2(x * 90.0, y * 400.0 + u_time * 1.5))) * 0.6;
    c = mix(mix(c, haze, 0.36), water, lake);
    col = mix(col, c, m);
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
    col = mix(col, mix(c, haze, 0.27), m);
  }

  // --- 3: villages ---------------------------------------------------------
  float X3 = (x + ptr * ${P(3)}) * ${F(3)} + u_layerFrac[3];
  int C3 = u_layerCell[3];
  if (y > yLine && y < hz - 0.103 + aa) {
    float g = hz - 0.26 + 0.03 * tSlow(X3, C3, 4, 77) + 0.012 * tSlow(X3, C3, 2, 79);
    float m = smoothstep(aa, -aa, y - g);
    float fieldN = noiset(vec2(X3, (y - g) * 90.0), ivec2(C3, 12));
    vec3 ground = mix(vec3(0.3, 0.36, 0.17), vec3(0.44, 0.4, 0.2), fieldN) * light * 0.9;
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
    if (h1 < region * 0.82 && v > -0.05 && v < 1.6) {
      bool church = h3 > 0.93;
      float w = church ? 0.16 : mix(0.3, 0.46, h2);
      float bh = church ? 0.95 : mix(0.26, 0.5, h3 * 1.07);
      float rh = church ? 0.5 : mix(0.14, 0.3, h2);
      float cx = 0.5 + (h3 - 0.5) * 0.12;
      float u = (fx - cx) / w;
      float au = abs(u);
      float top = bh + rh * max(0.0, 1.0 - au);
      float ea = aa * ${F(3)};
      float body = smoothstep(1.0 + ea / w, 1.0 - ea / w, au) * smoothstep(top + ea, top - ea, v) * step(-0.02, v);
      float roof = step(bh, v);
      vec3 wall = mix(vec3(0.82, 0.76, 0.66), vec3(0.62, 0.52, 0.44), h2) * light * mix(0.95, 0.6, step(0.0, -u * sunSide));
      vec3 roofC = mix(vec3(0.46, 0.2, 0.13), vec3(0.2, 0.2, 0.24), step(0.5, h1 / max(region, 0.01))) * light;
      vec3 hc = mix(wall, roofC, roof);
      // windows
      float cols = church ? 1.0 : (h2 > 0.5 ? 3.0 : 2.0);
      float rows = church ? 3.0 : (bh > 0.38 ? 2.0 : 1.0);
      float wu = (u * 0.5 + 0.5) * cols;
      float wv = v / bh * rows;
      vec2 wf = vec2(fract(wu), fract(wv)) - 0.5;
      float win = step(abs(wf.x), 0.22) * step(abs(wf.y), 0.24) * step(v, bh) * step(au, 1.0);
      float wh = hashI(id * 31 + int(floor(wu)) * 5 + int(floor(wv)) * 11 + 9);
      float on = step(wh, awake) * lamps;
      vec3 glass = mix(u_skyMid * 0.8, wall * 0.35, 0.5);
      vec3 lit = warm * mix(1.0, 0.75 + 0.5 * wh, 0.6) * (1.55 + u_energy * 0.25);
      hc = mix(hc, mix(glass, lit, on), win);
      col = mix(col, mix(hc, haze, 0.15 * (1.0 - on * win)), body);
      // spill of light around lit houses
      float litHouse = step(hashI(id * 31 + 9), awake) * lamps;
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
    float fx = fract(X5);
    float dpole = min(fx, 1.0 - fx) / ${F(5)};
    float yT = 0.6;
    vec3 ink = mix(vec3(0.05, 0.05, 0.06), u_skyTop * 0.5, 0.4) * (0.4 + amb * 0.5);
    float pw = max(0.0026, 1.0 * px);
    float pole = smoothstep(pw + aa, pw - aa, dpole) * smoothstep(yT + aa, yT - aa, y);
    float arm = smoothstep(0.034 + aa, 0.034 - aa, dpole) * smoothstep(0.004 + aa, 0.004 - aa, abs(y - (yT - 0.022)));
    arm = max(arm, smoothstep(0.022 + aa, 0.022 - aa, dpole) * smoothstep(0.0035 + aa, 0.0035 - aa, abs(y - (yT - 0.055))));
    float sagc = 1.0 - (2.0 * fx - 1.0) * (2.0 * fx - 1.0);
    float wire = 0.0;
    float wt = max(0.0011, 0.75 * px);
    for (int j = 0; j < 3; j++) {
      float base = j == 2 ? yT - 0.055 : yT - 0.022;
      float yw = base + 0.004 - (0.042 + 0.006 * float(j)) * sagc;
      wire = max(wire, smoothstep(wt + px, wt - px * 0.4, abs(y - yw)) * (0.6 + 0.12 * float(j)));
    }
    col = mix(col, ink, max(max(pole, arm), wire * 0.9));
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

  // rain on the glass softens the far layers
  col = mix(col, haze * 0.8, u_rain * 0.12 * smoothstep(0.1, 0.5, y));
  col *= 1.3;
  return mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 1.15);
}
`;
