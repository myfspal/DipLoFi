/**
 * WORLD 10 — 8-BIT WOODS (Procedural Pixel-Art Forest Walk)
 *
 * An endless, seed-driven scrolling pixel forest:
 *  - A virtual pixel grid snapped to a whole number of canvas pixels (~164 rows), so
 *    every "pixel" is the same size at any resolution, and every parallax layer
 *    scrolls by whole virtual pixels, so sprites translate rigidly (no edge shimmer)
 *  - Banded, lightly dithered sky for Dawn / Golden / Twilight / Midnight, pixel
 *    sun or crescent moon, blocky clouds, distant ridge with ruined watchtowers
 *  - Parallax pines and oaks, stepped sunbeams, waystone lanterns, toadstools,
 *    a world-anchored grass / dirt / brook strip, fireflies
 *  - Rare, seeded finds: a tiny embassy outpost with an invented pennant, a
 *    courier bird carrying a pouch, the odd shooting star; session details: the
 *    lanterns charge during a focus sprint, a sky lantern rises when it ends, and
 *    the canopy slowly turns to autumn over a long session
 */

export const FOREST_LAYERS: ReadonlyArray<{ parallax: number; freq: number }> = [
  { parallax: 0.04, freq: 1.8 },  // 0: drifting pixel clouds
  { parallax: 0.11, freq: 2.2 },  // 1: distant pixel mountains & castle spires
  { parallax: 0.24, freq: 4.5 },  // 2: far misty woodland ridge
  { parallax: 0.46, freq: 3.4 },  // 3: mid-ground enchanted pines & ancient oaks
  { parallax: 0.78, freq: 2.6 },  // 4: foreground glade trees, shrines & mushrooms
  { parallax: 1.00, freq: 5.0 },  // 5: mossy footpath, grass tufts & shimmering brook
  { parallax: 0.62, freq: 2.0 },  // 6: drifting pixel firefly swarm
  { parallax: 0.34, freq: 1.5 },  // 7: dappled diagonal sunbeams / moonbeams
];

export const PIXEL_FOREST = `
// x: flags (1 = low power, 2 = reduced motion), y: session minutes,
// z: focus sprint progress 0..1 (-1 none), w: seconds since a sprint finished (-1 none)
uniform vec4 u_pfState;
uniform float u_pfLift; // fraction of the screen height the world is lifted (pfTraveller.ts)
// The courier on foot (set on the CPU, see pfTraveller.ts): x,y sprite's left column and foot
// row, z campfire centre column, w fire strength; B: x pouch glint, y flame frame, z campfire
// logs, w lantern pixel (column + 1 + 16 * row)
uniform vec4 u_pfTrav;
uniform vec4 u_pfTravB;
uniform ivec2 u_pfTravRows[14]; // this frame, bottom row first: 10 px of 3 bits, 11-px outline mask
// Encounters on the road (pfEncounter.ts): a 320x96 overlay anchored to the ground. x,y: screen
// pixel of its texel (0,0); w: opacity, 0 when there is no encounter (then nothing is read).
// Texel alpha: bit 7 in front of the courier, bit 6 glows past the palette (x3), bits 0-5 opacity.
uniform vec4 u_pfEnc;
uniform highp sampler2D u_pfEncTex;

// 7x6 courier bird sprite rows, bottom up (bit x = column): two wing frames and its pouch
const int PF_BIRD_UP[6] = int[6](0, 0, 0, 63, 12, 2);
const int PF_BIRD_DN[6] = int[6](0, 2, 12, 63, 0, 0);
const int PF_POUCH[6] = int[6](28, 8, 0, 0, 0, 0);

ivec2 pfPx;     // virtual pixel
vec2 pfG;       // virtual grid size
float pfZoom;   // < 1 on portrait screens: see more of the forest, smaller sprites
float pfRows;   // virtual rows per world unit (grid.y * zoom)

// Classic 4x4 Bayer threshold in [0..1), bit-interleaved (no table)
float bayer4(ivec2 p) {
  int x = p.x & 3, y = p.y & 3, v = x ^ y;
  int m = ((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y & 2) >> 1);
  return (float(m) + 0.5) / 16.0;
}

// Smooth 1D value noise on integer lattice (cell + frac)
float pfRidge(int cell, float f, int salt) {
  float a = hashI(cell * 17 + salt);
  float b = hashI((cell + 1) * 17 + salt);
  return mix(a, b, f * f * (3.0 - 2.0 * f));
}

// Pixel-locked layer coordinate: one cell is a whole number P of virtual pixels and the
// scroll offset is floored to whole pixels, so a layer moves rigidly, a pixel at a time.
void pfLayerCoord(int idx, float freq, out int cell, out float fracX) {
  float P = max(4.0, floor(pfRows / freq + 0.5));
  float v = (float(pfPx.x) + 0.5 - pfG.x * 0.5) / P + 0.5 * pfG.x / pfG.y * freq / pfZoom
          + floor(u_layerFrac[idx] * P) / P;
  float fl = floor(v);
  cell = u_layerCell[idx] + int(fl);
  fracX = v - fl;
}

// Pine or oak in cell-local coords (lx in cells, ly in world units above its base).
// Returns vec2(mask, shade): shade < 0.2 trunk, else foliage light level.
vec2 pfEvalTree(float lx, float ly, float h, float w, float style, int seed, float px) {
  if (ly < 0.0 || ly > h || abs(lx) > w * 0.95) return vec2(0.0);
  float trunkH = h * (style > 0.45 ? 0.36 : 0.24);
  float trunkW = w * (style > 0.45 ? 0.14 : 0.11);
  float flare = max(0.0, 1.0 - ly / max(0.02, trunkH * 0.45)) * trunkW * 0.45;
  if (ly < trunkH && abs(lx) < trunkW + flare) return vec2(1.0, lx > 0.0 ? 0.12 : 0.05);
  if (ly < trunkH * 0.65) return vec2(0.0);

  if (style <= 0.45) {
    float t = clamp((ly - trunkH * 0.65) / max(0.05, h - trunkH * 0.65), 0.0, 1.0);
    float tierF = fract(t * 4.0);
    float tierWidth = w * (1.0 - t * 0.78) * (0.58 + 0.42 * (1.0 - tierF));
    if (abs(lx) < tierWidth) {
      return vec2(1.0, clamp(0.55 - lx / max(0.05, tierWidth) * 0.35 + (1.0 - tierF) * 0.28 + t * 0.18, 0.25, 1.0));
    }
  } else {
    float crownBase = trunkH * 0.76;
    float crownH = max(0.08, h - crownBase);
    float rx = w * 0.56;
    float ry = crownH * 0.38;
    vec2 q = vec2(lx, ly - crownBase);
    float d = length((q - vec2(0.0, crownH * 0.44)) / vec2(rx, ry));
    d = min(d, length((q - vec2(-w * 0.34, crownH * 0.36)) / vec2(rx * 0.72, ry * 0.78)));
    d = min(d, length((q - vec2(w * 0.34, crownH * 0.39)) / vec2(rx * 0.72, ry * 0.78)));
    d = min(d, length((q - vec2(-w * 0.14, crownH * 0.68)) / vec2(rx * 0.66, crownH * 0.30)));
    d = min(d, length((q - vec2(w * 0.16, crownH * 0.66)) / vec2(rx * 0.62, crownH * 0.28)));
    if (d < 1.0) {
      // 2x2-pixel leaf clusters on the tree's own pixel lattice (moves with the tree)
      float cluster = px > 0.0 ? hashI2(ivec2(floor(vec2(lx, ly) * px * 0.5)) + ivec2(seed & 63, 7)) : 0.5;
      return vec2(1.0, clamp(0.45 + q.y / crownH * 0.42 - lx / max(0.08, w) * 0.25 + (cluster - 0.5) * 0.22 - d * 0.08, 0.24, 1.0));
    }
    if (ly < crownBase + crownH * 0.25 && ly > crownBase * 0.42) {
      float vineX = hashI(seed * 23 + 5) > 0.5 ? -w * 0.28 : w * 0.28;
      if (abs(lx - vineX) < 0.014) return vec2(1.0, 0.46);
    }
  }
  return vec2(0.0);
}

vec3 renderPixelForest(vec2 uv) {
  // ---- Virtual pixel grid: a whole number of canvas pixels per virtual pixel ----
  float pxS = max(1.0, floor(u_resolution.y / 164.0 + 0.5));
  pfG = u_resolution / pxS;
  pfPx = ivec2(floor(gl_FragCoord.xy / pxS));
  vec2 sUv = (vec2(pfPx) + 0.5) / pfG;
  float asp = pfG.x / pfG.y;
  pfZoom = mix(0.7, 1.0, smoothstep(0.6, 1.3, asp));
  pfRows = pfG.y * pfZoom;
  // World height: lifted so the path, the brook and the courier sit above the player dock and the
  // caption (u_pfLift, worked out in pfTraveller.ts from the screen's CSS height), and zoomed out
  // around the tree line on portrait screens.
  float wy = (sUv.y - u_pfLift - 0.27) / pfZoom + 0.27;
  float wx = 0.5 + (sUv.x - 0.5) / pfZoom;

  float dith = bayer4(pfPx);
  float night = u_sky.x;
  float sunElev = u_sky.y;
  float flags = u_pfState.x;
  bool low = mod(flags, 2.0) > 0.5;
  bool still = flags > 1.5;
  float rain = clamp(u_rain, 0.0, 1.0);
  float T = u_time;

  // =========================================================================
  // 1. SKY: solid bands with a narrow dithered seam, sun / moon, stars, clouds
  // =========================================================================
  float skyT = clamp((wy - 0.26) / 0.74, 0.0, 1.0);
  float bandT = clamp(floor(skyT * 7.0 + (dith - 0.5) * 0.2), 0.0, 7.0) / 7.0;
  vec3 col = bandT < 0.45
    ? mix(u_horizon, u_skyMid, bandT / 0.45)
    : mix(u_skyMid, u_skyTop, (bandT - 0.45) / 0.55);
  col = mix(col, vec3(dot(col, vec3(0.33))) * 0.9, rain * 0.25);

  if (night > 0.22 && wy > 0.42) {
    float sr = hashI2(pfPx / 2 + ivec2(int(u_seed.x * 130.0), 19));
    if (sr > 0.992 && (pfPx.x & 1) == 0 && (pfPx.y & 1) == 0) {
      float tw = 0.75 + 0.25 * sin(T * 1.1 + sr * 90.0);
      float sVis = smoothstep(0.22, 0.75, night) * smoothstep(0.42, 0.62, wy) * (1.0 - rain * 0.7);
      col = mix(col, vec3(0.95, 0.97, 1.0), tw * sVis * 0.85);
    }
  }

  // Pixel sun or crescent moon with a stepped (not speckled) halo
  vec2 celPos = vec2(0.24 + u_pA.y * 0.52, mix(0.62, 0.82, clamp(sunElev * 1.4, 0.0, 1.0)));
  vec2 dCel = vec2((wx - celPos.x) * asp, wy - celPos.y);
  float rCel = length(dCel);
  float celRad = night > 0.55 ? 0.055 : 0.068;
  float celDim = 1.0 - rain * 0.55;
  float ring = max(0.0, floor(exp(-rCel * 7.0) * 4.0 + (dith - 0.5) * 0.35)) / 4.0;
  col = mix(col, u_sunCol, ring * 0.32 * (1.0 - night * 0.4) * celDim);
  float celWarm = smoothstep(0.4, 0.05, sunElev);
  vec3 celPix = vec3(-1.0); // the disc pixel as drawn, so it can be lit past the palette later
  if (rCel < celRad) {
    if (night > 0.55) {
      float cut = length(dCel - vec2(0.024, 0.012));
      if (cut > celRad * 0.88) { col = mix(col, vec3(0.94, 0.96, 1.0), celDim); celPix = col; }
    } else {
      col = mix(col, mix(u_sunCol, mix(vec3(1.0, 0.97, 0.86), vec3(1.0, 0.8, 0.42), celWarm), 0.6), celDim);
      celPix = col;
    }
  }

  // Shooting star: one short, dim streak in some 200 s slots at night (seeded)
  if (night > 0.6 && !still && wy > 0.55) {
    float slot = floor(T / 200.0);
    float mr = hashI(int(slot) * 13 + int(u_seed.z * 977.0));
    float mt = T - slot * 200.0 - 20.0 - mr * 150.0;
    if (mr > 0.55 && mt > 0.0 && mt < 1.2) {
      vec2 hp = floor(vec2(0.25 + fract(mr * 7.7) * 0.65, 0.95 - fract(mr * 3.3) * 0.1) * pfG - vec2(1.0, 0.55) * mt * 50.0);
      vec2 rel = vec2(pfPx) - hp;
      float along = rel.x;
      if (along >= 0.0 && along < 9.0 && abs(rel.y - floor(along * 0.55 + 0.5)) < 0.5) {
        float fade = (1.0 - along / 9.0) * smoothstep(0.0, 0.2, mt) * smoothstep(1.2, 0.8, mt);
        col = mix(col, vec3(0.92, 0.95, 1.0), 0.75 * fade);
      }
    }
  }

  // Drifting blocky clouds (Layer 0); more and greyer in rain
  if (wy > 0.58) {
    int cCell; float cFrac;
    pfLayerCoord(0, 1.8, cCell, cFrac);
    // a cloud spans at most +-0.42 of its cell, so only the pixel's own cell matters
    {
      int id = cCell;
      float r = hashI(id * 31 + 11);
      float cx = cFrac - 0.5;
      float cy = wy - (0.64 + fract(r * 7.3) * 0.24);
      float cw = 0.22 + fract(r * 3.1) * 0.16;
      float ch = 0.032 + fract(r * 5.7) * 0.022;
      // three kinds: the round heap, a long flat bank, a tall tower
      float kind = fract(r * 17.3);
      if (kind > 0.7) { cw *= 1.35; ch *= 0.62; } else if (kind > 0.45) { cw *= 0.62; ch *= 1.55; }
      float p1 = length(vec2(cx / cw, cy / ch));
      float p2 = length(vec2((cx - cw * 0.42) / (cw * 0.65), (cy + ch * 0.18) / (ch * 0.72)));
      float p3 = length(vec2((cx + cw * 0.44) / (cw * 0.6), (cy + ch * 0.22) / (ch * 0.68)));
      if (kind > 0.7) p1 = min(p1, length(vec2((cx + cw * 0.15) / (cw * 0.3), (cy - ch * 0.45) / (ch * 0.7)))); // a bump on the bank
      else if (kind > 0.45) p1 = min(p1, length(vec2((cx - cw * 0.1) / (cw * 0.55), (cy - ch * 0.75) / (ch * 0.55)))); // the tower's crown
      if (r >= 0.38 - rain * 0.3 && min(min(p1, p2), p3) < 1.0 && cy > -ch * 0.65) {
        vec3 clLight = mix(u_horizon, vec3(0.98, 0.96, 0.92), 0.55 - night * 0.35);
        clLight = mix(clLight, vec3(0.5, 0.52, 0.56) * (1.0 - night * 0.6), rain * 0.6);
        vec3 clDark = mix(u_skyMid, u_skyTop, 0.45);
        float shade = cy > 0.0 ? 1.0 : (cy > -ch * 0.35 ? 0.5 : 0.15);
        col = mix(clDark, clLight, shade);
      }
    }
  }

  // Courier bird with a diplomatic pouch: crosses in some 8-minute slots (seeded), 70 s flight
  if (wy > 0.55) {
    float slot = floor(T / 480.0);
    float br = hashI(int(slot) * 7 + int(u_seed.y * 1000.0));
    float bt = T - slot * 480.0 - 40.0 - br * 300.0;
    if (br > 0.3 && bt > 0.0 && bt < 70.0) {
      bool ltr = fract(br * 11.0) > 0.5;
      float bx = mix(-0.06, 1.06, bt / 70.0);
      if (!ltr) bx = 1.0 - bx;
      float by = 0.72 + fract(br * 5.0) * 0.1 + 0.012 * sin(bt * 0.5);
      ivec2 b = pfPx - ivec2(floor(vec2(bx, by) * pfG)) + ivec2(3, 3);
      if (!ltr) b.x = 6 - b.x;
      if (b.x >= 0 && b.x < 7 && b.y >= 0 && b.y < 6) {
        int f = (int(bt * 2.2) & 1);
        int body = f == 0 ? PF_BIRD_UP[b.y] : PF_BIRD_DN[b.y];
        int pouch = PF_POUCH[b.y];
        int bit = 1 << b.x;
        if ((body & bit) != 0) col = mix(vec3(0.16, 0.14, 0.2), vec3(0.08, 0.08, 0.12), night);
        else if (b.x == 6 && b.y == 3) col = vec3(0.95, 0.7, 0.25);
        else if ((pouch & bit) != 0) col = (b.x == 3 && b.y == 0) ? vec3(0.95, 0.78, 0.3) : vec3(0.45, 0.28, 0.16);
      }
    }
  }

  // =========================================================================
  // 2. DISTANT PIXEL MOUNTAINS & RUINED WATCHTOWERS (Layer 1)
  // =========================================================================
  if (wy < 0.66) {
    int mCell; float mFrac;
    pfLayerCoord(1, 2.2, mCell, mFrac);
    float ridge = 0.34 + 0.14 * pfRidge(mCell, mFrac, 13) + 0.07 * pfRidge(mCell * 2 + int(mFrac >= 0.5), fract(mFrac * 2.0), 47);
    float spireR = hashI(mCell * 43 + 9);
    bool isSpire = false;
    if (spireR > 0.74 && abs(mFrac - 0.5) < 0.055 && wy >= ridge - 0.02 && wy < ridge + 0.09) {
      float dx = abs(mFrac - 0.5);
      if (wy < ridge + 0.078 + (dx > 0.032 || dx < 0.012 ? 0.012 : 0.0)) isSpire = true;
    }
    if (wy < ridge || isSpire) {
      vec3 mtFar = mix(u_skyMid * 0.78, vec3(0.14, 0.22, 0.28), 0.55);
      col = ((ridge - wy) < 0.018 && !isSpire) ? mix(mtFar, u_horizon, 0.25) : mtFar;
      if (isSpire && abs(mFrac - 0.5) < 0.014 && abs(wy - (ridge + 0.048)) < 0.01) {
        col = mix(vec3(0.5, 0.42, 0.3), vec3(1.0, 0.82, 0.38), smoothstep(0.1, 0.5, night + 0.3));
      }
    }
  }

  // =========================================================================
  // 3. FAR MISTY WOODLAND CANOPY (Layer 2) — 3 stepped mist bands, no speckle
  // =========================================================================
  if (wy < 0.45) {
    int fCell; float fFrac;
    pfLayerCoord(2, 4.5, fCell, fFrac);
    float canopy = 0.28 + 0.10 * pfRidge(fCell, fFrac, 89) + 0.035 * abs(sin((float(fCell & 63) + fFrac) * 6.2831853));
    if (wy < canopy) {
      vec3 farForest = mix(vec3(0.06, 0.17, 0.15), vec3(0.12, 0.26, 0.20), 1.0 - night * 0.6);
      float mist = max(0.0, floor(smoothstep(canopy, 0.12, wy) * 3.0 + (dith - 0.5) * 0.35)) / 3.0;
      col = mix(farForest, mix(u_horizon, farForest, 0.55), 0.12 + mist * 0.38);
    }
  }

  // =========================================================================
  // 4. STEPPED DIAGONAL SUNBEAMS / MOONBEAMS (Layer 7; skipped in low power)
  // =========================================================================
  if (!low && wy > 0.16 && wy < 0.88 && rain < 0.95) {
    float v = (wx + wy * 0.42) * 1.5 * asp + u_layerFrac[7];
    int bCell = u_layerCell[7] + int(floor(v));
    float bFrac = fract(v);
    float bRnd = hashI(bCell * 29 + 5);
    if (bRnd > 0.52) {
      float beamW = 0.12 + fract(bRnd * 5.3) * 0.12;
      float dBeam = abs(bFrac - 0.5) / beamW;
      if (dBeam < 1.0) {
        float strength = (1.0 - dBeam) * smoothstep(0.16, 0.45, wy) * smoothstep(0.92, 0.55, wy);
        float sway = 0.8 + 0.2 * sin(T * 0.5 + bRnd * 20.0);
        float s = max(0.0, floor(strength * sway * 3.0 + (dith - 0.5) * 0.3)) / 3.0;
        vec3 beamCol = night > 0.55 ? vec3(0.55, 0.78, 0.98) : mix(u_sunCol, vec3(1.0, 0.92, 0.62), 0.5);
        col = mix(col, beamCol, s * (0.16 + u_energy * 0.05) * (1.0 - rain));
      }
    }
  }

  // =========================================================================
  // 5. MID-GROUND PINES & OAKS (Layer 3)
  // =========================================================================
  float session = u_pfState.y;
  float autumn = smoothstep(70.0, 200.0, session) * 0.75; // a long session turns the canopy
  // 16-bit ramps: shadows lean cool (violet bark, teal needles), lit crowns lean warm (chartreuse, gold)
  vec3 barkDark  = mix(vec3(0.15, 0.09, 0.13), vec3(0.07, 0.06, 0.11), night);
  vec3 barkLight = mix(vec3(0.36, 0.22, 0.14), vec3(0.15, 0.12, 0.17), night);
  vec3 leafDeep  = mix(vec3(0.05, 0.15, 0.19), vec3(0.03, 0.07, 0.13), night);
  vec3 leafMid   = mix(vec3(0.12, 0.37, 0.2), vec3(0.05, 0.17, 0.19), night);
  vec3 leafLit   = mix(vec3(0.46, 0.68, 0.2), vec3(0.13, 0.33, 0.29), night);
  float warmTint = (1.0 - night) * smoothstep(0.35, 0.0, sunElev) * 0.42;
  leafLit = mix(leafLit, vec3(0.86, 0.66, 0.24), warmTint + u_pA.x * 0.22);
  vec3 autLit = mix(vec3(0.98, 0.5, 0.16), vec3(0.42, 0.3, 0.2), night);
  vec3 autMid = mix(vec3(0.62, 0.2, 0.1), vec3(0.26, 0.14, 0.12), night);
  float autW = autumn * (1.0 - night * 0.45);

  if (wy > 0.2 && wy < 0.76) {
    int tCell; float tFrac;
    pfLayerCoord(3, 3.4, tCell, tFrac);
    float pxc = low ? 0.0 : pfRows / 3.4;
    // a tree reaches at most 0.6 cells from its cell centre: own cell + the nearer neighbour
    int nb = tFrac < 0.5 ? -1 : 0;
    for (int i = 0; i < 2; i++) {
      int o = nb + i;
      int id = tCell + o;
      float r = hashI(id * 37 + 3);
      if (r < 0.16) continue;
      float jx = (hashI(id * 53 + 7) - 0.5) * 0.28;
      float th = 0.30 + fract(r * 7.1) * 0.24;
      float tw = 0.32 + fract(r * 4.3) * 0.16;
      float st = fract(r * 11.7);
      vec2 hit = pfEvalTree(tFrac - float(o) - 0.5 - jx, wy - 0.21, th, tw, st, id, pxc);
      if (hit.x > 0.5) {
        if (hit.y < 0.2) {
          col = hit.y > 0.09 ? barkLight * 0.78 : barkDark * 0.82;
        } else {
          float aw = autW * (st > 0.45 ? 1.0 : 0.2);
          vec3 lc = hit.y > 0.68 ? mix(leafLit, autLit, aw) : (hit.y > 0.42 ? mix(leafMid, autMid, aw) : leafDeep);
          col = mix(lc, mix(u_horizon, leafMid, 0.6), 0.18);
        }
      }
    }
  }

  // =========================================================================
  // 6. FOREGROUND: GLADE TREES, WAYSTONE LANTERNS, TOADSTOOLS, OUTPOST (Layer 4)
  // =========================================================================
  vec3 lanternGlow = vec3(0.0);
  float sprint = u_pfState.z;
  if (wy < 0.88) {
    int gCell; float gFrac;
    pfLayerCoord(4, 2.6, gCell, gFrac);
    float fgGround = 0.175;
    float P = max(4.0, floor(pfRows / 2.6 + 0.5));
    float ly = wy - fgGround;
    ivec2 postQ = ivec2(-99);
    // Trees (and the rare outpost) overhang their cell by < 0.7: own cell + the nearer neighbour
    int nb = gFrac < 0.5 ? -1 : 0;
    for (int i = 0; i < 2; i++) {
      int o = nb + i;
      int id = gCell + o;
      float r = hashI(id * 71 + 19);
      float lx = gFrac - float(o) - 0.5;
      if (hashI(id * 131 + 977) < 0.01) {
        // Rare find (about 1 cell in 100): remembered here, drawn once below
        postQ = ivec2(int(floor(lx * P)), int(floor(ly * pfRows)));
      } else if (r > 0.28 && r <= 0.80) {
        float jx = (hashI(id * 83 + 5) - 0.5) * 0.24;
        float th = 0.44 + fract(r * 6.3) * 0.24;
        float tw = 0.36 + fract(r * 9.1) * 0.16;
        float st = fract(r * 13.3);
        vec2 hit = pfEvalTree(lx - jx, ly, th, tw, st, id + 100, low ? 0.0 : P);
        if (hit.x > 0.5) {
          float aw = autW * (st > 0.45 ? 1.0 : 0.2);
          if (hit.y < 0.2) col = hit.y > 0.09 ? barkLight : barkDark;
          else col = hit.y > 0.70 ? mix(leafLit, autLit, aw) : (hit.y > 0.44 ? mix(leafMid, autMid, aw) : leafDeep);
        }
      }
    }

    // Waystones and toadstools stay well inside their own cell: evaluate it alone
    int id = gCell;
    float lx = gFrac - 0.5;
    float r = hashI(id * 71 + 19);
    if (r > 0.80 && hashI(id * 131 + 977) >= 0.01) {
      // ---- Waystone lantern; during a focus sprint its window fills like a charging save point
      float pulse = 0.82 + 0.14 * sin(T * 1.2 + float(id & 31)) + u_bass * 0.12;
      float dLamp = length(vec2(lx * 1.15, ly - 0.095));
      vec3 runeCol = hashI(id * 19 + 3) > 0.45 ? vec3(1.0, 0.78, 0.32) : vec3(0.32, 0.96, 0.88);
      if (dLamp < 0.3) {
        float hs = max(0.0, floor(exp(-dLamp * 9.5) * pulse * 4.0 + (dith - 0.5) * 0.4)) / 4.0;
        lanternGlow += runeCol * hs * 0.22 * (0.6 + night * 0.6);
      }
      // its warm pool on the path and grass, in three flat steps
      float pool = exp(-(lx * lx / 0.03 + (wy - 0.12) * (wy - 0.12) / 0.0012));
      lanternGlow += runeCol * max(0.0, floor(pool * pulse * 3.0 + (dith - 0.5) * 0.5)) / 3.0 * 0.14 * smoothstep(0.3, 0.8, night);
      if (ly >= -0.01 && ly < 0.155 && abs(lx) < 0.085) {
        vec3 stoneD = vec3(0.22, 0.25, 0.29) * (1.0 - night * 0.35);
        vec3 stoneL = vec3(0.44, 0.48, 0.52) * (1.0 - night * 0.30);
        bool inBase = ly < 0.025 && abs(lx) < 0.062;
        bool inPost = ly >= 0.025 && ly < 0.078 && abs(lx) < 0.026;
        bool inBox  = ly >= 0.078 && ly < 0.118 && abs(lx) < 0.044;
        bool inRoof = ly >= 0.118 && ly < 0.148 && abs(lx) < (0.078 - (ly - 0.118) * 1.8);
        if (inBase || inPost || inRoof) {
          col = lx < 0.0 ? stoneL : stoneD;
        } else if (inBox) {
          bool inWindow = abs(lx) < 0.024 && ly > 0.086 && ly < 0.110;
          float fill = sprint < 0.0 ? 1.0 : step((ly - 0.086) / 0.024, 0.08 + sprint * 0.92);
          col = inWindow ? mix(stoneD * 0.7, mix(runeCol, vec3(1.0), 0.4) * pulse, fill) : stoneD;
        }
      }
    }
    // Toadstools nestled near the grass line
    float my = wy - (fgGround - 0.012);
    if (my >= 0.0 && my < 0.036) {
      float mRnd = hashI(id * 97 + 23);
      float mx = lx - (fract(mRnd * 7.3) - 0.5) * 0.55;
      if (mRnd > 0.46 && abs(mx) < 0.038) {
        if (my < 0.016 && abs(mx) < 0.010) {
          col = vec3(0.88, 0.84, 0.72) * (1.0 - night * 0.3);
        } else if (my >= 0.014 && length(vec2(mx / 0.030, (my - 0.015) / 0.020)) < 1.0) {
          bool spot = abs(mx) < 0.008 && my > 0.022;
          vec3 capCol = mRnd > 0.74 ? vec3(0.32, 0.94, 0.84) : vec3(0.92, 0.28, 0.28);
          col = spot ? vec3(1.0, 0.96, 0.86) : capCol * (1.0 - night * 0.25);
        }
      }
    }
    // ---- A tiny embassy outpost, drawn on its own pixel lattice ----
    ivec2 q = postQ;
    if (q.x >= -18 && q.x <= 30 && q.y >= 0 && q.y <= 40) {
      vec3 wood = mix(vec3(0.46, 0.3, 0.18), vec3(0.2, 0.15, 0.16), night);
      vec3 woodD = wood * 0.72;
      vec3 roofC = mix(vec3(0.5, 0.2, 0.16), vec3(0.22, 0.11, 0.13), night);
      vec3 stone = mix(vec3(0.5, 0.5, 0.52), vec3(0.22, 0.23, 0.27), night);
      float roofW = 17.0 - float(q.y - 17) * 1.2;
      bool onCallLit = u_onCall > 0.5;
      if (q.y < 17 && abs(q.x) <= 13) {
        col = ((q.y >> 1) & 1) == 0 ? wood : woodD;                          // log walls
        if (q.x >= -4 && q.x <= 2 && q.y < 10) col = woodD * 0.7;           // door
        if (q.x == 1 && q.y == 5) col = vec3(0.95, 0.78, 0.3);              // brass knob
        if (q.x >= -9 && q.x <= -7 && q.y >= 7 && q.y <= 8) col = vec3(0.95, 0.78, 0.3); // plaque
        if (q.x >= 5 && q.x <= 10 && q.y >= 6 && q.y <= 11) {               // window
          vec3 lit = onCallLit ? vec3(0.62, 0.85, 1.0) : vec3(1.0, 0.8, 0.4);
          col = mix(mix(u_skyMid, u_horizon, 0.5), lit, max(smoothstep(0.25, 0.6, night), onCallLit ? 1.0 : 0.0));
          if (q.x == 7 || q.y == 8) col = woodD * 0.6;
        }
      } else if (q.y >= 17 && q.y < 28 && abs(float(q.x)) < roofW) {
        col = abs(float(q.x)) > roofW - 2.0 ? roofC * 0.7 : roofC;           // roof
      } else if (q.x >= -9 && q.x <= -6 && q.y >= 20 && q.y < 30) {
        col = stone;                                                         // chimney
      } else if (q.x == 18 && q.y < 40) {
        col = vec3(0.72, 0.72, 0.7) * (1.0 - night * 0.4);                   // flagpole
      } else if (q.x > 18 && q.x <= 29) {
        // Invented swallow-tailed pennant: deep green, ochre hoist stripe, cream dot.
        // The whole pennant lifts as one piece by 1px now and then (no split halves).
        int wave = still ? 0 : int(sin(T * 0.7) > 0.4);
        int fy = q.y - 31 - wave;
        bool notch = abs(float(fy) - 3.5) < float(q.x - 25) * 0.5;
        if (fy >= 0 && fy <= 7 && !notch) {
          col = q.x <= 20 ? vec3(0.8, 0.58, 0.2) : vec3(0.1, 0.36, 0.22);
          if (q.x >= 23 && q.x <= 24 && fy >= 3 && fy <= 4) col = vec3(0.94, 0.9, 0.78);
          col *= 1.0 - night * 0.45;
        }
      } else if (onCallLit && q.x == 9 && q.y >= 28 && q.y < 34) {
        col = stone;                                                         // duty antenna
        if (q.y == 33) col = mix(stone, vec3(1.0, 0.35, 0.3), 0.5 + 0.5 * sin(T * 1.6));
      } else if (!low && q.y >= 30 && q.y < 41 && (night > 0.25 || sunElev < 0.25)) {
        // chimney smoke: three slow 2x2 puffs
        for (int k = 0; k < 3; k++) {
          float rise = fract(T * 0.05 + float(k) / 3.0);
          ivec2 c = ivec2(-8 + int(floor(sin(rise * 4.0 + float(k)) * 1.5)), 30 + int(rise * 10.0));
          ivec2 dq = q - c;
          if (dq.x >= 0 && dq.x < 2 && dq.y >= 0 && dq.y < 2 && rise < 0.85) {
            col = mix(col, vec3(0.7, 0.7, 0.72) * (1.0 - night * 0.45), 0.55 * (1.0 - rise));
          }
        }
      }
      // a courier pouch waiting on the step
      if (q.x >= -15 && q.x <= -12 && q.y >= 0 && q.y <= 2) col = q.y == 2 && q.x == -14 ? vec3(0.95, 0.78, 0.3) : vec3(0.42, 0.27, 0.16);
    }
  }

  // =========================================================================
  // 7. GRASS, WILDFLOWERS, PATH & BROOK (Layer 5), textured in world space
  // =========================================================================
  if (wy < 0.2) {
    int pCell; float pFrac;
    pfLayerCoord(5, 5.0, pCell, pFrac);
    float P = max(4.0, floor(pfRows / 5.0 + 0.5));
    // world-anchored texel column: the texture scrolls with the ground instead of re-rolling
    int tx = (pCell & 4095) * int(P) + int(floor(pFrac * P));
    int ty = int(floor(wy * pfRows));
    float ph = (float(pCell & 63) + pFrac) * (6.2831853 / 64.0); // shimmer phase, periodic over the 64-cell wrap
    float blade = 0.012 * hashI(pCell * 19 + int(floor(pFrac * 6.0)));
    if (wy < 0.185 + blade) {
      // banks meander on 4-cell lattice noise: never repeats
      int c4 = pCell >> 2;
      float f4 = (float(pCell & 3) + pFrac) * 0.25;
      float brookY = 0.058 + 0.02 * pfRidge(c4, f4, 5);
      float pathMid = 0.102 + 0.016 * pfRidge(c4, f4, 61);
      if (wy < brookY) {
        vec3 waterDeep = mix(vec3(0.08, 0.24, 0.36), vec3(0.05, 0.11, 0.20), night);
        vec3 waterMid  = mix(vec3(0.14, 0.34, 0.48), vec3(0.08, 0.17, 0.29), night);
        vec3 waterSpark = mix(u_sunCol, vec3(0.68, 0.94, 1.0), 0.48);
        waterMid = mix(waterMid, u_skyMid, 0.28); // the sky, mirrored
        waterDeep = mix(waterDeep, u_skyTop, 0.18);
        float rowPhase = hashI(ty * 37 + 11) * 6.283;
        float shimmer = sin(ph * 46.0 + T * 1.6 + rowPhase);
        float bankFoam = smoothstep(brookY - 0.010, brookY, wy);
        col = bankFoam > 0.65 || shimmer > 0.86 - u_highs * 0.06 ? mix(waterMid, waterSpark, 0.5) : (shimmer > 0.15 ? waterMid : waterDeep);
        // waystone lanterns, mirrored as broken warm streaks
        {
          int lc; float lf;
          pfLayerCoord(4, 2.6, lc, lf);
          if (hashI(lc * 71 + 19) > 0.8 && hashI(lc * 131 + 977) >= 0.01 && abs(lf - 0.5) < 0.025 && sin(ph * 30.0 + T * 1.1 + float(ty)) > -0.2) {
            vec3 rc = hashI(lc * 19 + 3) > 0.45 ? vec3(1.0, 0.78, 0.32) : vec3(0.32, 0.96, 0.88);
            col = mix(col, rc, 0.55 * smoothstep(0.25, 0.75, night));
          }
        }
        // rain rings: a few 1px ripples
        if (rain > 0.3 && hashI2(ivec2(tx >> 2, ty) + ivec2(int(T * 0.8), 0)) > 0.985) col = mix(col, waterSpark, 0.5);
      } else if (abs(wy - pathMid) < 0.022) {
        float peb = hashI2(ivec2(tx, ty) + ivec2(0, 13));
        vec3 dirtBase = mix(vec3(0.46, 0.34, 0.22), vec3(0.20, 0.16, 0.15), night);
        vec3 dirtLit  = mix(vec3(0.58, 0.45, 0.30), vec3(0.28, 0.23, 0.20), night);
        col = peb > 0.65 ? dirtLit : dirtBase;
        col *= 1.0 - rain * 0.18;
      } else {
        float gRnd = hashI2(ivec2(tx, ty) + ivec2(0, 31));
        vec3 g1 = mix(vec3(0.11, 0.34, 0.16), vec3(0.05, 0.16, 0.14), night);
        vec3 g2 = mix(vec3(0.22, 0.50, 0.20), vec3(0.09, 0.25, 0.20), night);
        col = gRnd > 0.52 ? g2 : g1;
        if (gRnd > 0.965 && wy > pathMid + 0.03) {
          col = gRnd > 0.985 ? vec3(1.0, 0.86, 0.32) : (gRnd > 0.975 ? vec3(0.95, 0.45, 0.58) : vec3(0.68, 0.78, 1.0));
          col *= 1.0 - night * 0.3;
        }
      }
    }
  }

  col += lanternGlow;

  // =========================================================================
  // 8. FIREFLIES (Layer 6): pixel-snapped sprites; falling leaves late in a session.
  //    Each sprite stays inside its own cell (offset <= 0.43 + 2 px glow), so no neighbours.
  // =========================================================================
  if (wy > 0.08 && wy < 0.76) {
    int id; float fFrac;
    pfLayerCoord(6, 2.0, id, fFrac);
    float P = max(4.0, floor(pfRows / 2.0 + 0.5));
    for (int k = 0; k < 2; k++) {
      if (k == 1 && low) break;
      float r = hashI(id * 41 + k * 17 + 9);
      if (r < 0.32 + rain * 0.4) continue;
      float fx = 0.5 + (fract(r * 5.7) - 0.5) * 0.7 + sin(T * (0.5 + fract(r * 3.1) * 0.5) + r * 30.0) * 0.08;
      float fy = 0.18 + fract(r * 9.3) * 0.48 + cos(T * (0.4 + fract(r * 2.3) * 0.4) + r * 20.0) * 0.045;
      ivec2 d = ivec2(floor((fFrac - fx) * P), floor((wy - fy) * pfRows));
      int m = abs(d.x) + abs(d.y);
      if (m > 2) continue;
      float blink = 0.5 + 0.5 * sin(T * (1.3 + fract(r * 6.1)) + r * 50.0);
      float bright = clamp((0.55 + night * 0.45 + u_energy * 0.25) * blink * (1.0 + 0.4 * u_highs), 0.0, 1.0);
      vec3 flyCol = fract(r * 13.1) > 0.35 ? vec3(1.0, 0.95, 0.45) : vec3(0.45, 1.0, 0.82);
      if (m == 0) col = mix(col, vec3(1.0, 1.0, 0.92), 0.9 * bright);
      else if (m == 1) col = mix(col, flyCol, 0.5 * bright);
      else if (dith < 0.5) col = mix(col, flyCol, 0.22 * bright);
    }
    // a single drifting leaf in some cells once the canopy has turned
    if (!low && autumn > 0.05 && hashI(id * 59 + 3) < autumn * 0.8) {
      float lr = hashI(id * 61 + 1);
      float fall = fract(T * 0.018 + lr);
      float lxp = 0.5 + (lr - 0.5) * 0.6 + sin(T * 0.6 + lr * 9.0) * 0.04;
      ivec2 d = ivec2(floor((fFrac - lxp) * P), floor((wy - (0.75 - fall * 0.62)) * pfRows));
      if (d.y == 0 && (d.x == 0 || d.x == (int(T * 0.8 + lr * 5.0) & 1))) col = mix(vec3(0.85, 0.45, 0.15), vec3(0.35, 0.2, 0.12), night);
    }
  }

  // Overhanging boughs in the two top corners, nearest of all: dark, pixel-snapped, swaying a little
  // and sliding with the pointer more than anything else
  if (sUv.y > 0.7) {
    for (int s = 0; s < 2; s++) {
      float bx = s == 0 ? sUv.x : 1.0 - sUv.x;
      float X = bx * asp + u_pointer.x * 0.03 * (s == 0 ? -1.0 : 1.0);
      if (X > 0.42) continue;
      float sw = sin(T * 0.45 + float(s) * 2.0) * 0.004 * (X / 0.42);
      float yb = 1.03 - 0.5 * X * X - 0.06 * X + sw + u_pointer.y * 0.01;     // the branch
      float limb = abs(sUv.y - yb) - mix(0.012, 0.003, X / 0.42);
      // tufts of needles hanging below it, blocky
      float tc = floor(X * 22.0);
      float th = hashI(int(tc) + s * 97);
      float tl = (0.03 + 0.05 * th) * (1.0 - X / 0.5);
      float tuft = (yb - sUv.y) - tl * (1.0 - pow(abs(fract(X * 22.0) - 0.5) * 2.0, 1.5));
      if (limb < 0.0 || (sUv.y < yb && tuft < 0.0 && th > 0.2)) {
        col = mix(vec3(0.04, 0.07, 0.08), vec3(0.02, 0.03, 0.05), night) + u_skyTop * 0.04;
        if (sUv.y < yb && dith > 0.75 && tuft > -0.01) col += vec3(0.04, 0.06, 0.03) * (1.0 - night); // a lit needle edge
      }
    }
  }

  // 16-bit palette quantization (posterized; dithering stays in the band seams), with a
  // touch of extra exposure: the shared filmic curve flattens flat pixel-art palettes
  col = floor(clamp(col * 1.12, 0.0, 1.0) * 22.0 + 0.5) / 22.0;
  // Sun / moon disc (where still unoccluded) shines past the palette so it survives the
  // shared tonemap: warm gold low in the sky, soft white at noon, pale silver at night
  if (celPix.x >= 0.0 && distance(col, floor(clamp(celPix * 1.12, 0.0, 1.0) * 22.0 + 0.5) / 22.0) < 0.01) {
    vec3 boost = night > 0.55 ? vec3(1.9, 2.0, 2.2) : mix(vec3(1.9, 1.9, 1.8), vec3(3.4, 2.3, 1.4), celWarm);
    col *= mix(vec3(1.0), boost, 1.0 - rain * 0.7);
  }

  // =========================================================================
  // 9. THE COURIER ON FOOT: a 10x13 sprite on the path a third of the way in, a campfire
  //    when they rest, a lantern at night; frames are chosen on the CPU (pfTraveller.ts).
  //    Drawn after quantization (its colours are snapped here) so the flames can glow.
  // =========================================================================
  ivec2 d = pfPx - ivec2(u_pfTrav.xy);
  bool cMe = false, cEdge = false; // the courier's sprite (or lantern) under this pixel, and their outline: reused below
  if (d.y >= -5 && d.y < 19) {
    ivec2 fd = ivec2(pfPx.x - int(u_pfTrav.z), d.y); // campfire: stays where it was lit
    bool inFire = u_pfTravB.z > 0.004 && abs(fd.x) < 11 && fd.y >= -1 && fd.y < 11;
    bool inMe = d.x >= -7 && d.x < 17;
    if (inFire || inMe) {
      vec3 dim = vec3(1.0 - night * 0.3) * 1.12;
      vec3 glow = vec3(0.0);
      vec4 hot = vec4(0.0); // a flame or lantern pixel that glows past the palette
      if (inFire) {
        float fire = u_pfTrav.w;
        float rg = length(vec2(fd) - vec2(0.0, 2.0));
        glow += vec3(1.0, 0.5, 0.18) * (max(0.0, floor((1.0 - rg / 10.0) * 3.0 + (dith - 0.5) * 0.5)) / 3.0) * 0.3 * fire * (0.35 + 0.65 * night);
        int ax = abs(fd.x);
        int side = int(u_pfTravB.y) * 2 - 1; // the flame leans one way, then the other
        if (fd.y == 0 && ax <= 2) col = mix(col, ((ax & 1) == 1 ? vec3(0.46, 0.27, 0.15) : vec3(0.27, 0.16, 0.1)) * dim, u_pfTravB.z); // crossed logs
        else if (fd.y == 0 && ax == 3) col *= 1.0 - 0.25 * u_pfTravB.z;
        else if (fd.y == 1 && ax <= 1 && fire > 0.06) hot = vec4(ax == 0 ? vec3(2.6, 1.9, 0.7) : vec3(1.9, 0.75, 0.2), min(1.0, fire * 2.5));
        else if (fd.y == 2 && (ax == 0 || fd.x == side) && fire > 0.3) hot = vec4(ax == 0 ? vec3(2.2, 1.25, 0.35) : vec3(1.5, 0.5, 0.14), fire);
        else if (fd.y == 3 && fd.x == (side > 0 ? 0 : -1) && fire > 0.6) hot = vec4(1.5, 0.55, 0.15, fire);
      }
      if (inMe) {
        // a lantern at night: carried, or set down beside them while they sit
        float lan = smoothstep(0.45, 0.75, night);
        int lp = int(u_pfTravB.w);
        ivec2 ld = d - ivec2((lp & 15) - 1, lp >> 4);
        if (lan > 0.0) glow += vec3(1.0, 0.72, 0.32) * (max(0.0, floor((1.0 - length(vec2(ld)) / 7.0) * 3.0 + (dith - 0.5) * 0.5)) / 3.0) * 0.3 * lan;
        if (d.y == -1 && d.x >= 1 && d.x <= 8) col *= 0.72; // a soft shadow underfoot
        if (d.x >= 0 && d.x <= 10 && d.y >= 0 && d.y <= 13) {
          ivec2 rw = u_pfTravRows[d.y];
          int c = d.x < 10 ? (rw.x >> (3 * d.x)) & 7 : 0;
          if (c != 0) {
            vec3 sc = c == 1 ? vec3(0.13, 0.11, 0.14)
                    : c == 2 ? vec3(0.27, 0.33, 0.54)
                    : c == 3 ? vec3(0.44, 0.52, 0.72)
                    : c == 4 ? vec3(0.9, 0.7, 0.52)
                    : c == 5 ? vec3(0.47, 0.29, 0.16)
                    : c == 6 ? vec3(0.9, 0.66, 0.22) + u_pfTravB.x * 0.1
                    : mix(vec3(0.78, 0.2, 0.18), vec3(1.0, 0.92, 0.6), u_pfTravB.x);
            col = sc * dim;
            hot.a = 0.0; // the courier stands in front of the fire
            cMe = true;
          } else if (((rw.y >> d.x) & 1) != 0) {
            col = mix(col, vec3(0.06, 0.05, 0.08), 0.55); // a soft dark outline keeps them readable on the grass
            cEdge = true;
          }
        }
        if (lan > 0.0 && ld.x == 0 && (ld.y == 0 || ld.y == 1)) cMe = true;
        if (lan > 0.0 && ld.x == 0 && ld.y == 1) col = mix(col, vec3(0.2, 0.16, 0.14), lan);
        if (lan > 0.0 && ld == ivec2(0)) hot = vec4(2.4, 1.6, 0.6, lan);
      }
      col = floor(clamp(col + glow * 1.12, 0.0, 1.0) * 22.0 + 0.5) / 22.0;
      col = mix(col, hot.rgb, hot.a);
    }
  }

  // Encounter scenery (one texel, only while an encounter is on screen). Its back layer stays
  // behind the courier: their sprite and lantern keep the pixel, their outline, shadow and
  // lantern glow are laid over it again.
  if (u_pfEnc.w > 0.0) {
    ivec2 e = pfPx - ivec2(u_pfEnc.xy);
    if (e.x >= 0 && e.y >= 0 && e.x < 320 && e.y < 96) {
      vec4 et = texelFetch(u_pfEncTex, e, 0);
      int ea = int(et.a * 255.0 + 0.5);
      if (ea != 0) {
        bool hotPx = (ea & 64) != 0;
        vec4 ec = vec4(et.rgb * (hotPx ? 3.0 : 1.0), float(ea & 63) / 63.0 * u_pfEnc.w);
        if ((ea & 128) != 0) col = mix(col, ec.rgb, ec.a);
        else {
          float lan = smoothstep(0.45, 0.75, night);
          int lp = int(u_pfTravB.w);
          ivec2 ld = d - ivec2((lp & 15) - 1, lp >> 4);
          bool edge = cEdge;
          if (!cMe) {
            vec3 c = ec.rgb;
            if (!hotPx) {
              float g = lan > 0.0 ? max(0.0, floor((1.0 - length(vec2(ld)) / 7.0) * 3.0 + (dith - 0.5) * 0.5)) / 3.0 * 0.3 * lan : 0.0;
              if (edge) c = mix(c, vec3(0.06, 0.05, 0.08), 0.55);
              if (d.y == -1 && d.x >= 1 && d.x <= 8) c *= 0.72;
              c = floor(clamp(c + vec3(1.0, 0.72, 0.32) * g * 1.12, 0.0, 1.0) * 22.0 + 0.5) / 22.0;
            }
            col = mix(col, c, ec.a);
          }
        }
      }
    }
  }

  // Sky lantern released when a focus sprint ends: rises from the trees for 150 s
  // (drawn after quantization so it can glow past the palette)
  float lanAge = u_pfState.w;
  if (lanAge >= 0.0 && lanAge < 150.0 && wy > 0.3) {
    vec2 lp = vec2(0.5 + (u_pA.y - 0.5) * 0.3 + 0.025 * sin(lanAge * 0.35), 0.38 + lanAge * 0.0046);
    ivec2 l = pfPx - ivec2(floor(lp * pfG));
    float vis = smoothstep(0.0, 4.0, lanAge) * smoothstep(150.0, 120.0, lanAge);
    int ax = abs(l.x), ay = abs(2 * l.y + 1); // centred on the 3x4 body
    if (ax <= 1 && l.y >= -2 && l.y <= 1) {
      // paper body: cap, lit panel with a bright flame core, open base
      // (values chosen against the shared x/(x+0.88) tonemap so they read as lit amber)
      vec3 body = l.y == 1 ? vec3(1.2, 0.35, 0.1) : (l.y == -2 ? vec3(6.0, 2.4, 0.6) : (ax == 0 ? vec3(8.0, 1.8, 0.35) : vec3(4.0, 0.9, 0.18)));
      col = mix(col, body, vis);
    } else if ((ax <= 2 && ay <= 3) || (ax == 0 && ay <= 7) || (ay <= 1 && ax <= 3)) {
      // solid one-pixel warm glow (plus shape), no dither
      col = mix(col, vec3(1.8, 0.7, 0.16), (ax <= 2 && ay <= 3 ? 0.5 : 0.3) * vis);
    }
  }

  return col;
}
`;
