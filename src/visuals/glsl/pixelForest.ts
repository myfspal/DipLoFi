/**
 * WORLD 10 — 8-BIT WOODS (Procedural Pixel-Art RPG Forest)
 *
 * An endless, seed-driven 8-bit/16-bit scrolling RPG forest inspired by
 * Chrono Trigger (Guardia Forest), Zelda (Lost Woods), and Secret of Mana:
 *  - Crisp quantized virtual pixel grid (~168px tall) with 4x4 Bayer ordered dithering
 *  - Dithered sky reacting to Dawn / Golden / Twilight / Midnight + pixel sun/moon & blocky clouds
 *  - Distant stepped pixel mountain peaks with occasional ancient ruined castle watchtowers
 *  - Multi-layer parallax pine & ancient oak canopies with sunlit leaf clusters & hanging vines
 *  - Diagonal dappled sunbeams / moonbeams cutting through the enchanted glade
 *  - Mossy foreground path, wildflowers, glowing toadstools, shimmering pixel brook,
 *    and ancient glowing RPG save-point waystone lanterns pulsing gently with the music
 *  - Floating pixel fireflies drifting organically through the trees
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
// Classic 4x4 Bayer ordered dithering matrix in [0..1)
float bayer4(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int idx = y * 4 + x;
  int m = 0;
  if (idx == 0) m = 0;  else if (idx == 1) m = 8;  else if (idx == 2) m = 2;  else if (idx == 3) m = 10;
  else if (idx == 4) m = 12; else if (idx == 5) m = 4;  else if (idx == 6) m = 14; else if (idx == 7) m = 6;
  else if (idx == 8) m = 3;  else if (idx == 9) m = 11; else if (idx == 10) m = 1; else if (idx == 11) m = 9;
  else if (idx == 12) m = 15; else if (idx == 13) m = 7; else if (idx == 14) m = 13; else m = 5;
  return (float(m) + 0.5) / 16.0;
}

// Smooth 1D value noise on integer lattice (cell + frac)
float pfRidge(int cell, float f, int salt) {
  float a = hashI(cell * 17 + salt);
  float b = hashI((cell + 1) * 17 + salt);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u);
}

// Compute layer cell + frac at screen X coordinate (0..1 across width, scaled by aspect)
void pfLayerCoord(int idx, float sx, float scale, out int cell, out float fracX) {
  float v = sx * scale + u_layerFrac[idx];
  int fl = int(floor(v));
  cell = u_layerCell[idx] + fl;
  fracX = v - float(fl);
}

// Draw a classic RPG pixel pine or ancient oak tree inside a local cell (lx in [-0.5..0.5], ly above base)
// Returns vec2(mask, shade): mask > 0.5 means inside tree; shade in [0..1] encodes trunk/shadow/mid/sunlit
vec2 pfEvalTree(float lx, float ly, float h, float w, float style, int seed) {
  // Trunk check (with subtle pixel bark variation)
  float trunkH = h * (style > 0.45 ? 0.36 : 0.24);
  float trunkW = w * (style > 0.45 ? 0.14 : 0.11);
  // Slight root flare near ground
  float flare = max(0.0, 1.0 - ly / max(0.02, trunkH * 0.45)) * trunkW * 0.45;
  if (ly >= 0.0 && ly < trunkH && abs(lx) < trunkW + flare) {
    float bark = lx > 0.0 ? 0.12 : 0.05;
    return vec2(1.0, bark); // trunk shade < 0.2
  }

  if (ly < trunkH * 0.65 || ly > h) return vec2(0.0);

  if (style <= 0.45) {
    // --- Multi-tiered pixel conifer / RPG pine ---
    float t = clamp((ly - trunkH * 0.65) / max(0.05, h - trunkH * 0.65), 0.0, 1.0);
    float tiers = 4.0;
    float tierF = fract(t * tiers);
    float tierWidth = w * (1.0 - t * 0.78) * (0.58 + 0.42 * (1.0 - tierF));
    // Notched pixel silhouette
    float notch = sin(lx * 42.0 + float(seed & 15)) * 0.015 * w;
    if (abs(lx) < tierWidth + notch) {
      // Sunlit upper-left foliage, deep shadowed lower-right
      float lit = clamp(0.55 - lx / max(0.05, tierWidth) * 0.35 + (1.0 - tierF) * 0.28 + t * 0.18, 0.25, 1.0);
      return vec2(1.0, lit);
    }
  } else {
    // --- Lush RPG ancient oak (plump, rounded pixel leaf puffs) ---
    float crownBase = trunkH * 0.76;
    float crownH = max(0.08, h - crownBase);
    float rx = w * 0.56;
    float ry = crownH * 0.38;
    vec2 c0 = vec2(0.0, crownBase + crownH * 0.44);
    vec2 c1 = vec2(-w * 0.34, crownBase + crownH * 0.36);
    vec2 c2 = vec2(w * 0.34, crownBase + crownH * 0.39);
    vec2 c3 = vec2(-w * 0.14, crownBase + crownH * 0.68);
    vec2 c4 = vec2(w * 0.16, crownBase + crownH * 0.66);
    float d0 = length((vec2(lx, ly) - c0) / vec2(rx, ry));
    float d1 = length((vec2(lx, ly) - c1) / vec2(rx * 0.72, ry * 0.78));
    float d2 = length((vec2(lx, ly) - c2) / vec2(rx * 0.72, ry * 0.78));
    float d3 = length((vec2(lx, ly) - c3) / vec2(rx * 0.66, crownH * 0.30));
    float d4 = length((vec2(lx, ly) - c4) / vec2(rx * 0.62, crownH * 0.28));
    float d = min(min(min(d0, d1), min(d2, d3)), d4);
    if (d < 1.0) {
      // Pixel leaf cluster shading
      float cluster = hashI2(ivec2(int(floor(lx * 38.0)), int(floor(ly * 38.0))) + ivec2(seed & 63, 7));
      float lit = clamp(0.45 + (ly - crownBase) / crownH * 0.42 - lx / max(0.08, w) * 0.25 + (cluster - 0.5) * 0.22, 0.24, 1.0);
      return vec2(1.0, lit);
    }
    // Occasional hanging moss vine from the oak boughs
    if (ly < crownBase + crownH * 0.25 && ly > crownBase * 0.42) {
      float vineX = hashI(seed * 23 + 5) > 0.5 ? -w * 0.28 : w * 0.28;
      if (abs(lx - vineX) < 0.014) {
        return vec2(1.0, 0.46);
      }
    }
  }
  return vec2(0.0);
}

vec3 renderPixelForest(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  // Crisp retro RPG virtual pixel resolution (~168 vertical pixels)
  float pxH = 168.0;
  vec2 grid = vec2(floor(pxH * asp), pxH);
  ivec2 px = ivec2(floor(uv * grid));
  vec2 pUv = (vec2(px) + 0.5) / grid;
  float dith = bayer4(px);
  float night = u_sky.x;
  float sunElev = u_sky.y;

  // =========================================================================
  // 1. DITHERED PIXEL SKY, CELESTIAL DISC, STARS & BLOCKY CLOUDS
  // =========================================================================
  float skyT = clamp((pUv.y - 0.26) / 0.74, 0.0, 1.0);
  // 5-band classic 16-bit sky gradient with ordered Bayer dithering
  float bandT = floor(skyT * 6.0 + (dith - 0.5) * 0.85) / 6.0;
  vec3 skyCol = bandT < 0.45
    ? mix(u_horizon, u_skyMid, bandT / 0.45)
    : mix(u_skyMid, u_skyTop, (bandT - 0.45) / 0.55);

  // Enchanted twilight/golden woodland warmth bias
  vec3 col = skyCol;

  // Crisp 1-pixel twinkling stars at night / twilight
  if (night > 0.22 && pUv.y > 0.42) {
    float sr = hashI2(px / 2 + ivec2(u_seed.x * 130.0, 19));
    if (sr > 0.992 && (px.x & 1) == 0 && (px.y & 1) == 0) {
      float tw = 0.55 + 0.45 * sin(u_time * 2.2 + sr * 90.0);
      float sVis = smoothstep(0.22, 0.75, night) * smoothstep(0.42, 0.65, pUv.y);
      col = mix(col, vec3(0.95, 0.97, 1.0), tw * sVis * 0.92);
    }
  }

  // Pixel Sun or Crescent Moon
  vec2 celPos = vec2(0.24 + u_pA.y * 0.52, mix(0.62, 0.82, clamp(sunElev * 1.4, 0.0, 1.0)));
  vec2 dCel = (pUv - celPos) * vec2(asp, 1.0);
  float rCel = length(dCel);
  float celRad = night > 0.55 ? 0.055 : 0.068;
  // Dithered pixel halo around sun/moon
  float halo = exp(-rCel * 8.5);
  if (halo > dith * 0.55) {
    col = mix(col, u_sunCol, 0.24 * (1.0 - night * 0.35));
  }
  if (rCel < celRad) {
    if (night > 0.55) {
      // Crisp pixel crescent moon
      float cut = length((pUv - (celPos + vec2(0.024 / asp, 0.012))) * vec2(asp, 1.0));
      if (cut > celRad * 0.88) col = vec3(0.94, 0.96, 1.0);
    } else {
      col = mix(u_sunCol, vec3(1.0, 0.98, 0.88), 0.55);
    }
  }

  // Drifting blocky 8-bit clouds (Layer 0)
  {
    int cCell; float cFrac;
    pfLayerCoord(0, pUv.x, 1.8 * asp, cCell, cFrac);
    for (int o = -1; o <= 1; o++) {
      int id = cCell + o;
      float r = hashI(id * 31 + 11);
      if (r < 0.38) continue;
      float cx = cFrac - float(o) - 0.5;
      float cy = pUv.y - (0.64 + fract(r * 7.3) * 0.24);
      float cw = 0.22 + fract(r * 3.1) * 0.16;
      float ch = 0.032 + fract(r * 5.7) * 0.022;
      // Stepped pixel puffs
      float p1 = length(vec2(cx / cw, cy / ch));
      float p2 = length(vec2((cx - cw * 0.42) / (cw * 0.65), (cy + ch * 0.18) / (ch * 0.72)));
      float p3 = length(vec2((cx + cw * 0.44) / (cw * 0.6), (cy + ch * 0.22) / (ch * 0.68)));
      if (min(min(p1, p2), p3) < 1.0 && cy > -ch * 0.65) {
        vec3 clLight = mix(u_horizon, vec3(0.98, 0.96, 0.92), 0.55 - night * 0.35);
        vec3 clDark = mix(u_skyMid, u_skyTop, 0.45);
        float shade = cy > 0.0 ? 1.0 : (cy > -ch * 0.35 ? 0.5 : 0.15);
        col = mix(clDark, clLight, shade > dith * 0.45 ? shade : shade * 0.5);
      }
    }
  }

  // =========================================================================
  // 2. DISTANT PIXEL MOUNTAINS & ANCIENT RUINED WATCHTOWERS (Layer 1)
  // =========================================================================
  {
    int mCell; float mFrac;
    pfLayerCoord(1, pUv.x, 2.2 * asp, mCell, mFrac);
    float ridge = 0.34 + 0.14 * pfRidge(mCell, mFrac, 13) + 0.07 * pfRidge(mCell * 2 + int(mFrac >= 0.5), fract(mFrac * 2.0), 47);
    // Occasional distant pixel watchtower / RPG castle spire on ridge
    float spireR = hashI(mCell * 43 + 9);
    bool isSpire = false;
    if (spireR > 0.74 && abs(mFrac - 0.5) < 0.055 && pUv.y >= ridge - 0.02 && pUv.y < ridge + 0.09) {
      float dx = abs(mFrac - 0.5);
      // Battlements at top of tower
      float topH = ridge + 0.078 + (dx > 0.032 || dx < 0.012 ? 0.012 : 0.0);
      if (pUv.y < topH) isSpire = true;
    }
    if (pUv.y < ridge || isSpire) {
      vec3 mtFar = mix(u_skyMid * 0.78, vec3(0.14, 0.22, 0.28), 0.55);
      vec3 mtLit = mix(mtFar, u_horizon, 0.25);
      bool rim = (ridge - pUv.y) < 0.018 && !isSpire;
      col = rim ? mtLit : mtFar;
      // Tiny glowing warm pixel window in the distant watchtower
      if (isSpire && abs(mFrac - 0.5) < 0.014 && abs(pUv.y - (ridge + 0.048)) < 0.01) {
        col = vec3(1.0, 0.82, 0.38);
      }
    }
  }

  // =========================================================================
  // 3. FAR MISTY WOODLAND CANOPY (Layer 2)
  // =========================================================================
  {
    int fCell; float fFrac;
    pfLayerCoord(2, pUv.x, 4.5 * asp, fCell, fFrac);
    float canopy = 0.28 + 0.10 * pfRidge(fCell, fFrac, 89) + 0.035 * abs(sin((float(fCell & 63) + fFrac) * 6.283));
    if (pUv.y < canopy) {
      vec3 farForest = mix(vec3(0.06, 0.17, 0.15), vec3(0.12, 0.26, 0.20), 1.0 - night * 0.6);
      float mist = smoothstep(canopy, 0.14, pUv.y);
      vec3 mistCol = mix(u_horizon, farForest, 0.55);
      col = mix(farForest, mistCol, mist > dith ? 0.45 : 0.15);
    }
  }

  // =========================================================================
  // 4. DAPPLED DIAGONAL SUNBEAMS / MOONBEAMS (Layer 7)
  // =========================================================================
  {
    int bCell; float bFrac;
    pfLayerCoord(7, pUv.x + pUv.y * 0.42, 1.5 * asp, bCell, bFrac);
    float bRnd = hashI(bCell * 29 + 5);
    if (bRnd > 0.52 && pUv.y > 0.16 && pUv.y < 0.88) {
      float beamW = 0.12 + fract(bRnd * 5.3) * 0.12;
      float dBeam = abs(bFrac - 0.5) / beamW;
      if (dBeam < 1.0) {
        float strength = (1.0 - dBeam) * smoothstep(0.16, 0.45, pUv.y) * smoothstep(0.92, 0.55, pUv.y);
        float sway = 0.78 + 0.22 * sin(u_time * 0.7 + bRnd * 20.0);
        if (strength * sway > dith * 0.85) {
          vec3 beamCol = night > 0.55 ? vec3(0.55, 0.78, 0.98) : mix(u_sunCol, vec3(1.0, 0.92, 0.62), 0.5);
          col = mix(col, beamCol, 0.22 + u_energy * 0.08);
        }
      }
    }
  }

  // =========================================================================
  // 5. MID-GROUND ENCHANTED PINE & ANCIENT OAK TREES (Layer 3)
  // =========================================================================
  vec3 barkDark  = mix(vec3(0.16, 0.10, 0.08), vec3(0.07, 0.06, 0.09), night);
  vec3 barkLight = mix(vec3(0.32, 0.21, 0.14), vec3(0.14, 0.12, 0.16), night);
  vec3 leafDeep  = mix(vec3(0.05, 0.18, 0.12), vec3(0.03, 0.09, 0.11), night);
  vec3 leafMid   = mix(vec3(0.12, 0.36, 0.18), vec3(0.06, 0.20, 0.19), night);
  vec3 leafLit   = mix(vec3(0.34, 0.62, 0.24), vec3(0.16, 0.42, 0.34), night);
  // Subtle autumn/golden tint shift when time-of-day is golden/dawn
  float warmTint = (1.0 - night) * smoothstep(0.35, 0.0, sunElev) * 0.42;
  leafLit = mix(leafLit, vec3(0.86, 0.66, 0.24), warmTint + u_pA.x * 0.22);

  {
    int tCell; float tFrac;
    pfLayerCoord(3, pUv.x, 3.4 * asp, tCell, tFrac);
    float groundY = 0.21;
    for (int o = -1; o <= 1; o++) {
      int id = tCell + o;
      float r = hashI(id * 37 + 3);
      if (r < 0.16) continue;
      float jx = (hashI(id * 53 + 7) - 0.5) * 0.28;
      float lx = tFrac - float(o) - 0.5 - jx;
      float ly = pUv.y - groundY;
      float th = 0.30 + fract(r * 7.1) * 0.24;
      float tw = 0.32 + fract(r * 4.3) * 0.16;
      float style = fract(r * 11.7);
      vec2 hit = pfEvalTree(lx, ly, th, tw, style, id);
      if (hit.x > 0.5) {
        if (hit.y < 0.2) {
          col = hit.y > 0.09 ? barkLight * 0.78 : barkDark * 0.82;
        } else {
          float s = hit.y;
          vec3 lc = s > 0.68 ? leafLit : (s > 0.42 ? leafMid : leafDeep);
          // Slight atmospheric blend for mid-ground depth
          col = mix(lc, mix(u_horizon, leafMid, 0.6), 0.18);
        }
      }
    }
  }

  // =========================================================================
  // 6. FOREGROUND GLADE TREES, ANCIENT RPG SHRINE LANTERNS & TOADSTOOLS (Layer 4)
  // =========================================================================
  vec3 lanternGlow = vec3(0.0);
  {
    int gCell; float gFrac;
    pfLayerCoord(4, pUv.x, 2.6 * asp, gCell, gFrac);
    float fgGround = 0.175;

    for (int o = -1; o <= 1; o++) {
      int id = gCell + o;
      float r = hashI(id * 71 + 19);
      float lx = gFrac - float(o) - 0.5;
      float ly = pUv.y - fgGround;

      // Every ~6th cell: Ancient RPG Save-Point Stone Shrine / Lantern!
      bool hasShrine = (r > 0.80);
      if (hasShrine) {
        float pulse = 0.78 + 0.22 * sin(u_time * 2.4 + float(id & 31)) + u_bass * 0.22;
        vec2 lampPos = vec2(0.0, 0.095);
        float dLamp = length(vec2(lx * 1.15, ly - lampPos.y));
        // Soft dithered warm/cyan lantern halo around the shrine
        float haloS = exp(-dLamp * 9.5) * pulse;
        vec3 runeCol = hashI(id * 19 + 3) > 0.45 ? vec3(1.0, 0.78, 0.32) : vec3(0.32, 0.96, 0.88);
        if (haloS > dith * 0.55) {
          lanternGlow += runeCol * haloS * 0.42;
        }
        // Pixel stone pedestal + lantern box + peaked roof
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
            col = inWindow ? mix(runeCol, vec3(1.0), 0.4) * pulse : stoneD;
          }
        }
      } else if (r > 0.28) {
        // Large lush foreground framing tree
        float jx = (hashI(id * 83 + 5) - 0.5) * 0.24;
        float th = 0.44 + fract(r * 6.3) * 0.24;
        float tw = 0.36 + fract(r * 9.1) * 0.16;
        float style = fract(r * 13.3);
        vec2 hit = pfEvalTree(lx - jx, ly, th, tw, style, id + 100);
        if (hit.x > 0.5) {
          if (hit.y < 0.2) {
            col = hit.y > 0.09 ? barkLight : barkDark;
          } else {
            float s = hit.y;
            col = s > 0.70 ? leafLit : (s > 0.44 ? leafMid : leafDeep);
          }
        }
      }

      // Cute glowing RPG toadstool mushrooms nestled near the grass line
      float mRnd = hashI(id * 97 + 23);
      if (mRnd > 0.46) {
        float mx = lx - (fract(mRnd * 7.3) - 0.5) * 0.55;
        float my = pUv.y - (fgGround - 0.012);
        if (my >= 0.0 && my < 0.036 && abs(mx) < 0.038) {
          if (my < 0.016 && abs(mx) < 0.010) {
            col = vec3(0.88, 0.84, 0.72) * (1.0 - night * 0.3); // mushroom stem
          } else if (my >= 0.014 && length(vec2(mx / 0.030, (my - 0.015) / 0.020)) < 1.0) {
            bool spot = abs(mx) < 0.008 && my > 0.022;
            vec3 capCol = mRnd > 0.74 ? vec3(0.32, 0.94, 0.84) : vec3(0.92, 0.28, 0.28);
            col = spot ? vec3(1.0, 0.96, 0.86) : capCol;
          }
        }
      }
    }
  }

  // =========================================================================
  // 7. FOREGROUND MOSSY GRASS, WILDFLOWERS, WINDING PATH & PIXEL BROOK (Layer 5)
  // =========================================================================
  {
    int pCell; float pFrac;
    pfLayerCoord(5, pUv.x, 5.0 * asp, pCell, pFrac);
    float blade = 0.012 * hashI(pCell * 19 + int(floor(pFrac * 6.0)));
    float grassTop = 0.185 + blade;

    if (pUv.y < grassTop) {
      // Shimmering RPG forest brook along the bottom foreground edge
      float brookY = 0.068 + 0.010 * sin((float(pCell & 63) + pFrac) * 1.4);
      // Warm dirt adventurer footpath between brook and tree line
      float pathTop = 0.132 + 0.008 * sin((float(pCell & 63) + pFrac) * 0.9);
      float pathBot = 0.088 + 0.008 * sin((float(pCell & 63) + pFrac) * 0.9);

      if (pUv.y < brookY) {
        // Horizontal 16-bit RPG pixel water shimmers reflecting sky
        vec3 waterDeep = mix(vec3(0.08, 0.24, 0.36), vec3(0.05, 0.11, 0.20), night);
        vec3 waterMid  = mix(vec3(0.14, 0.34, 0.48), vec3(0.08, 0.17, 0.29), night);
        vec3 waterSpark = mix(u_sunCol, vec3(0.68, 0.94, 1.0), 0.48);
        float rowPhase = hashI(px.y * 37 + 11) * 6.283;
        float shimmer = sin((float(pCell & 63) + pFrac) * 4.5 + u_time * 2.2 + rowPhase);
        float bankFoam = smoothstep(brookY - 0.010, brookY, pUv.y);
        col = bankFoam > 0.65 || shimmer > 0.84 ? mix(waterMid, waterSpark, 0.55) : (shimmer > 0.15 ? waterMid : waterDeep);
      } else if (pUv.y > pathBot && pUv.y < pathTop) {
        // Cozy speckled dirt trail with stepping pebbles
        float peb = hashI2(px + ivec2(u_layerCell[5] * 7, 13));
        vec3 dirtBase = mix(vec3(0.46, 0.34, 0.22), vec3(0.20, 0.16, 0.15), night);
        vec3 dirtLit  = mix(vec3(0.58, 0.45, 0.30), vec3(0.28, 0.23, 0.20), night);
        col = peb > 0.65 ? dirtLit : dirtBase;
      } else {
        // Lush mossy forest grass + occasional tiny pixel wildflowers
        float gRnd = hashI2(px + ivec2(u_layerCell[5] * 11, 31));
        vec3 g1 = mix(vec3(0.11, 0.34, 0.16), vec3(0.05, 0.16, 0.14), night);
        vec3 g2 = mix(vec3(0.22, 0.50, 0.20), vec3(0.09, 0.25, 0.20), night);
        col = gRnd > 0.52 ? g2 : g1;
        if (gRnd > 0.965 && pUv.y > pathTop + 0.008) {
          col = gRnd > 0.985 ? vec3(1.0, 0.86, 0.32) : (gRnd > 0.975 ? vec3(0.95, 0.45, 0.58) : vec3(0.68, 0.78, 1.0));
        }
      }
    }
  }

  // Add shrine lantern warm/cyan glow over foreground
  col += lanternGlow;

  // =========================================================================
  // 8. ANIMATED PIXEL FIREFLIES / FOREST SPRITES (Layer 6)
  // =========================================================================
  {
    int fCell; float fFrac;
    pfLayerCoord(6, pUv.x, 2.0 * asp, fCell, fFrac);
    for (int o = -1; o <= 1; o++) {
      int id = fCell + o;
      for (int k = 0; k < 2; k++) {
        float r = hashI(id * 41 + k * 17 + 9);
        if (r < 0.32) continue;
        float fx = (fFrac - float(o) - 0.5) - (fract(r * 5.7) - 0.5) * 0.75 - sin(u_time * (0.9 + fract(r * 3.1)) + r * 30.0) * 0.08;
        float fy = pUv.y - (0.18 + fract(r * 9.3) * 0.48 + cos(u_time * (0.7 + fract(r * 2.3)) + r * 20.0) * 0.045);
        float d = length(vec2(fx, fy * 1.4));
        float blink = 0.45 + 0.55 * sin(u_time * (2.6 + fract(r * 6.1) * 2.0) + r * 50.0);
        float bright = (0.75 + night * 0.45 + u_energy * 0.35) * blink;
        vec3 flyCol = fract(r * 13.1) > 0.35 ? vec3(1.0, 0.95, 0.45) : vec3(0.45, 1.0, 0.82);
        if (d < 0.011) {
          col = mix(col, vec3(1.0, 1.0, 0.92), 0.92 * bright);
        } else if (d < 0.032 && (1.0 - d / 0.032) * bright > dith * 0.65) {
          col = mix(col, flyCol, 0.55 * bright);
        }
      }
    }
  }

  // Authentic 16-bit palette quantization with subtle Bayer dithering
  float steps = 22.0;
  col = floor(clamp(col, 0.0, 1.0) * steps + (dith - 0.5) * 0.55) / steps;
  return col;
}
`;
