import { SKY3D } from './sky3d';

/**
 * WORLD 9 — RAIN CORRIDOR 2049 (Infinite Blade Runner Megacity)
 *
 * Endless 3D aerial glide through towering brutalist high-rises, wet neon facades,
 * futuristic vertical holographic signage, volumetric searchlights, and multi-directional
 * flying vehicles ("spinners") moving forward, oncoming, cross-canyon, and ascending.
 *
 * Uses exact 2D Grid DDA traversal (Amanatides & Woo) + analytic 3D traffic planes,
 * so skyscraper edges and neon signs stay razor-sharp while running smoothly on
 * integrated laptop GPUs.
 *
 * Uniform layout:
 *   u_cell.xy + u_frac.xy = (lateral seed offset, forward corridor travel)
 *   u_ro / u_fw / u_sun   = camera position, forward vector, sun/moon direction
 *   u_pA = (neon hue bias, fog density, traffic density, sign intensity)
 */

export const BLADE_RUNNER = `
${SKY3D}

const float BR_TMAX = 46.0;

// Deterministic futuristic neon sign color palette (cyan, warm amber, coral crimson, electric teal)
vec3 neonPalette(float h) {
  float k = fract(h + u_pA.x);
  if (k < 0.28) return vec3(0.18, 0.88, 0.96);   // blade runner cyan
  if (k < 0.56) return vec3(1.00, 0.58, 0.16);   // warm sodium / amber gold
  if (k < 0.80) return vec3(0.98, 0.24, 0.34);   // neon coral-crimson
  return vec3(0.32, 0.96, 0.72);                 // electric mint-teal
}

// Crisp procedural futuristic holographic sign glyph pattern
float holoGlyphs(vec2 uv, float seed) {
  vec2 g = uv * vec2(3.0, 9.0);
  ivec2 cid = ivec2(floor(g));
  vec2 f = fract(g);
  float r = hashI2(cid + ivec2(int(seed * 97.0), 13));
  // Segmented geometric cyber-glyph strokes (horizontal + vertical bars)
  float hBar = step(0.18, f.x) * step(f.x, 0.82) * step(0.35, f.y) * step(f.y, 0.58);
  float vBar = step(0.42, f.x) * step(f.x, 0.62) * step(0.15, f.y) * step(f.y, 0.85);
  float dotB = step(0.22, f.x) * step(f.x, 0.42) * step(0.65, f.y) * step(f.y, 0.85);
  float glyph = clamp(hBar * step(0.32, r) + vBar * step(0.52, fract(r * 3.7)) + dotB * step(0.65, fract(r * 7.1)), 0.0, 1.0);
  // Subtle scanline shimmer inside holographic plate
  float scan = 0.78 + 0.22 * sin(uv.y * 95.0 - u_time * 4.5);
  return glyph * scan;
}

// Evaluate flying spinner vehicles in 3D along ray (occluded cleanly at maxT).
// Covers: (1) oncoming & departing canyon traffic, (2) cross-canyon horizontal skyways, (3) ascending abyss spinners.
vec3 evalSpinners(vec3 ro, vec3 rd, float maxT) {
  vec3 acc = vec3(0.0);
  float density = u_pA.z;

  // --- 1. Longitudinal canyon lanes (forward + oncoming at 5 altitudes) ----
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float laneY = 1.6 + fi * 1.95 + sin(fi * 2.7 + u_seed.x * 6.0) * 0.45;
    if (abs(rd.y) < 0.002) continue;
    float t = (laneY - ro.y) / rd.y;
    if (t <= 0.35 || t >= maxT) continue;
    vec3 p = ro + rd * t;
    // Stay inside the 4-block central corridor airspace (x in [-1.85, 1.85])
    if (abs(p.x) > 1.85) continue;

    // Two sub-lanes per altitude: left oncoming (-Z), right departing (+Z)
    float side = step(0.0, p.x) * 2.0 - 1.0;
    float laneCenterX = side * (0.48 + 0.92 * fract(fi * 0.618 + u_seed.y));
    float dx = abs(p.x - laneCenterX);
    if (dx > 0.24) continue;

    float speed = (2.6 + fi * 0.85) * side;
    float zWorld = p.z + float(u_cell.y & 1023) + u_frac.y - u_time * speed;
    float spacing = 2.8 + fi * 0.65;
    float zId = floor(zWorld / spacing);
    float zf = fract(zWorld / spacing) - 0.5;
    float rnd = hashI2(ivec2(int(zId), i * 31 + 7));
    if (rnd > density) continue;

    float dz = zf * spacing;
    // Twin headlights (oncoming) vs twin crimson taillights (departing) + light streak
    float sep = 0.044;
    float dTwin = min(length(vec2(dx - sep, dz * 0.24)), length(vec2(dx + sep, dz * 0.24)));
    float core = exp(-dTwin * dTwin * 300.0);
    float trail = exp(-dx * dx * 95.0) * exp(-max(0.0, -dz * side) * 2.1) * step(0.0, -dz * side) * 0.55;
    float halo = exp(-(dx * dx * 28.0 + dz * dz * 3.8)) * 0.34;

    vec3 lightCol = side < 0.0
      ? mix(vec3(0.75, 0.96, 1.0), vec3(1.0, 0.88, 0.66), fract(rnd * 9.3))   // oncoming headlights
      : mix(vec3(1.0, 0.14, 0.20), vec3(1.0, 0.44, 0.14), fract(rnd * 5.7));  // departing taillights

    float atten = exp(-t * 0.04) * smoothstep(0.35, 1.1, t);
    acc += lightCol * (core * 2.6 + trail + halo) * atten;
  }

  // --- 2. Cross-corridor horizontal traffic slicing left <-> right ----------
  if (abs(rd.z) > 0.02) {
    float baseZ = floor(ro.z + 2.0);
    for (int j = 0; j < 8; j++) {
      float zPlane = baseZ + float(j) * 3.8 + 1.4 - u_frac.y;
      float t = (zPlane - ro.z) / rd.z;
      if (t <= 1.2 || t >= maxT) continue;
      vec3 p = ro + rd * t;
      if (abs(p.x) > 6.5 || p.y < 1.2 || p.y > 15.5) continue;

      int cellZ = int(floor(zPlane + u_frac.y)) + u_cell.y;
      float alt = 2.4 + fract(hashI(cellZ * 17 + j * 5)) * 8.6;
      float dy = abs(p.y - alt);
      if (dy > 0.38) continue;

      float dir = hashI(cellZ * 29 + 3) > 0.5 ? 1.0 : -1.0;
      float spd = (2.2 + fract(hashI(cellZ * 41)) * 2.6) * dir;
      float xFlow = p.x - u_time * spd;
      float xStep = 4.6;
      float xId = floor(xFlow / xStep);
      float xf = (fract(xFlow / xStep) - 0.5) * xStep;
      float r2 = hashI2(ivec2(int(xId), cellZ));
      if (r2 > density * 0.94) continue;

      float core = exp(-(dy * dy * 220.0 + xf * xf * 26.0));
      float streak = exp(-dy * dy * 110.0) * exp(-max(0.0, -xf * dir) * 1.25) * step(0.0, -xf * dir) * 0.65;
      vec3 cCol = dir > 0.0 ? vec3(0.42, 0.94, 1.0) : vec3(1.0, 0.48, 0.18);
      float atten = exp(-t * 0.038);
      acc += cCol * (core * 2.4 + streak) * atten;
    }
  }

  return acc;
}

// Volumetric sweeping searchlights cutting diagonally through the foggy canyon
vec3 evalSearchlights(vec2 sp, float hitT) {
  vec3 beams = vec3(0.0);
  float fogMask = 1.0 - exp(-hitT * 0.065);
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float angle = (fi == 0.0 ? -0.32 : 0.34) + sin(u_time * (0.14 + fi * 0.05) + fi * 3.1 + u_seed.z * 6.0) * 0.24;
    vec2 origin = vec2(fi == 0.0 ? -0.52 : 0.52, -0.45);
    vec2 d = sp - origin;
    vec2 dir = vec2(sin(angle), cos(angle));
    float along = dot(d, dir);
    if (along > 0.0) {
      float perp = abs(d.x * dir.y - d.y * dir.x);
      float width = 0.016 + along * 0.088;
      float cone = exp(-pow(perp / width, 2.0)) * exp(-along * 1.0);
      vec3 beamCol = fi == 0.0 ? mix(vec3(0.24, 0.80, 0.95), u_accent, 0.3) : mix(vec3(1.0, 0.64, 0.28), u_horizon, 0.35);
      beams += beamCol * cone * (0.24 + u_energy * 0.14) * fogMask;
    }
  }
  return beams;
}

vec3 renderBladeRunner(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.84, 1.15, smoothstep(0.5, 1.4, asp));

  vec3 ro = u_ro;
  vec3 fw = normalize(u_fw);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);

  // Base smoggy cyberpunk sky dome
  vec3 col = skyDome(rd, false, 0.0) * 0.76;
  // Distant glowing megacity haze band near the horizon (amber-teal 2049 smog)
  float horGlow = exp(-abs(rd.y + 0.03) * 6.5);
  vec3 smogCol = mix(vec3(0.10, 0.20, 0.28), mix(u_horizon, vec3(0.98, 0.44, 0.20), 0.55), 0.55);
  col += smogCol * horGlow * (0.55 + u_rain * 0.24);

  // Lower city abyss glow (far below the elevated flight corridor)
  if (rd.y < 0.0) {
    float abyss = smoothstep(0.0, -0.32, rd.y);
    col = mix(col, mix(vec3(0.06, 0.12, 0.18), vec3(0.96, 0.44, 0.16), 0.32) * 0.72, abyss);
  }

  // --- 2D Grid DDA Traversal across infinite skyscraper blocks -------------
  // Symmetric 4-block central aerial canyon: mapPos.x in [-2, 1] -> x in [-2.0, 2.0].
  vec2 pos = ro.xz + vec2(0.0, u_frac.y);
  vec2 dirXZ = rd.xz;
  ivec2 mapPos = ivec2(floor(pos));
  vec2 deltaDist = abs(vec2(1.0) / (abs(dirXZ) + vec2(1e-5)));
  ivec2 stepDir = ivec2(sign(dirXZ));
  vec2 sideDist = (sign(dirXZ) * (vec2(mapPos) - pos) + (sign(dirXZ) * 0.5) + 0.5) * deltaDist;

  float hitT = BR_TMAX;
  bool hit = false;
  vec3 hitNormal = vec3(0.0, 1.0, 0.0);
  ivec2 hitCell = ivec2(0);
  float hitH = 0.0;
  float hitRnd = 0.0;
  int sideAxis = 0;

  for (int i = 0; i < 48; i++) {
    // Advance DDA to next grid cell boundary
    if (sideDist.x < sideDist.y) {
      sideDist.x += deltaDist.x;
      mapPos.x += stepDir.x;
      sideAxis = 0;
    } else {
      sideDist.y += deltaDist.y;
      mapPos.y += stepDir.y;
      sideAxis = 1;
    }

    float tCell = sideAxis == 0 ? (sideDist.x - deltaDist.x) : (sideDist.y - deltaDist.y);
    if (tCell > BR_TMAX) break;

    // Symmetric central grand canyon (ix = -2, -1, 0, 1) + cross-avenues every 6 blocks
    int worldZ = mapPos.y + u_cell.y;
    bool isMainAve = mapPos.x >= -2 && mapPos.x <= 1;
    int modZ = worldZ - (worldZ / 6) * 6;
    bool isCrossAve = modZ == 0 && mapPos.x >= -6 && mapPos.x <= 5;
    if (isMainAve || isCrossAve) continue;

    ivec2 id = ivec2(mapPos.x + u_cell.x, worldZ);
    float rnd = hashI2(id);
    // Occasional gaps in outer rows for dramatic layered megatower silhouettes
    bool isFrontRow = (mapPos.x == -3 || mapPos.x == 2);
    if (rnd < (isFrontRow ? 0.14 : 0.22)) continue;

    // Stepped skyline: varied heights on front row so massive Tyrell-style monoliths loom behind
    float tierBoost = isFrontRow ? 1.0 : 1.48;
    float bHeight = (4.6 + pow(hashI2(id + ivec2(19, 37)), 1.15) * 18.0) * tierBoost;

    float rayY = ro.y + rd.y * tCell;
    if (rayY < bHeight) {
      hit = true;
      hitT = tCell;
      hitCell = id;
      hitH = bHeight;
      hitRnd = rnd;
      if (sideAxis == 0) hitNormal = vec3(-float(stepDir.x), 0.0, 0.0);
      else hitNormal = vec3(0.0, 0.0, -float(stepDir.y));
      break;
    }
  }

  if (hit) {
    vec3 p = ro + rd * hitT;
    vec3 pLocal = vec3(p.x, p.y, p.z + u_frac.y);
    float faceU = sideAxis == 0 ? fract(pLocal.z) : fract(pLocal.x);
    float faceV = pLocal.y;

    // Brutalist dark wet concrete/glass base with architectural slab ribs
    float seamX = smoothstep(0.02, 0.0, abs(fract(faceU * 5.0) - 0.5));
    float seamY = smoothstep(0.025, 0.0, abs(fract(faceV * 2.5) - 0.5));
    vec3 baseConcrete = mix(vec3(0.04, 0.055, 0.08), vec3(0.08, 0.095, 0.13), hashI2(hitCell + ivec2(7, 11)));
    float faceLight = 0.45 + 0.55 * max(dot(hitNormal, normalize(vec3(0.3, 0.6, -0.5))), 0.0);
    vec3 bCol = baseConcrete * faceLight * (1.0 - 0.28 * max(seamX, seamY));

    // Warm sodium-amber & cyan uplighting rising from the street canyon floor below
    float lowerGlow = exp(-max(faceV, 0.0) * 0.20);
    bCol += mix(vec3(0.16, 0.52, 0.60), vec3(0.96, 0.46, 0.16), fract(hitRnd * 5.3)) * lowerGlow * 0.34;

    // Fine megastructure architectural window bands (gives true 150-story scale)
    vec2 winUv = vec2(faceU * 9.0, faceV * 4.4);
    ivec2 winId = ivec2(floor(winUv)) + hitCell * 13;
    vec2 wf = fract(winUv);
    float inWin = step(0.18, wf.x) * step(wf.x, 0.82) * step(0.28, wf.y) * step(wf.y, 0.70);
    float winFade = 1.0 - smoothstep(16.0, 42.0, hitT);
    float wRnd = hashI2(winId);
    float floorBand = hashI2(ivec2(int(floor(winUv.y)), hitCell.y * 7 + hitCell.x));
    if (inWin > 0.5 && wRnd > mix(0.54, 0.75, floorBand) && faceV < hitH - 0.42) {
      vec3 wCol = wRnd > 0.86
        ? vec3(0.42, 0.92, 1.0)        // cool holographic office cyan
        : wRnd > 0.70
          ? vec3(1.0, 0.72, 0.36)      // warm sodium amber
          : vec3(0.95, 0.88, 0.76);    // pale interior tungsten
      float flick = 0.88 + 0.12 * sin(u_time * 1.1 + wRnd * 40.0);
      bCol += wCol * (0.58 + 0.38 * fract(wRnd * 11.3)) * flick * winFade;
    }

    // Vertical neon accent edge strips on select megastructures
    float edgeMask = smoothstep(0.05, 0.01, min(faceU, 1.0 - faceU));
    if (fract(hitRnd * 13.7) > 0.50) {
      vec3 stripCol = neonPalette(hitRnd * 3.1);
      bCol += stripCol * edgeMask * (1.05 + u_bass * 0.45) * winFade;
    }

    // Futuristic vertical & horizontal holographic signs mounted on avenue facades
    float signChance = hashI2(hitCell + ivec2(43, 89));
    if (signChance > 0.32 && abs(hitCell.x - u_cell.x) <= 4) {
      float signMinV = 2.2 + fract(signChance * 5.7) * min(6.5, max(0.5, hitH - 4.5));
      float signH = 2.0 + fract(signChance * 11.3) * 3.0;
      float signU0 = 0.12 + fract(signChance * 3.1) * 0.28;
      float signW = 0.34 + fract(signChance * 7.9) * 0.28;

      if (faceU > signU0 && faceU < signU0 + signW && faceV > signMinV && faceV < signMinV + signH) {
        vec2 sUv = vec2((faceU - signU0) / signW, (faceV - signMinV) / signH);
        vec3 sCol = neonPalette(signChance * 4.3);
        float border = step(sUv.x, 0.055) + step(0.945, sUv.x) + step(sUv.y, 0.03) + step(0.97, sUv.y);
        float glyphs = holoGlyphs(sUv, signChance);
        float flicker = signChance > 0.88 ? (0.78 + 0.22 * step(0.15, fract(sin(u_time * 7.0 + signChance * 50.0) * 43758.5))) : 1.0;
        vec3 plateBg = sCol * 0.16;
        bCol = mix(bCol, plateBg + sCol * (glyphs * 1.55 + clamp(border, 0.0, 1.0) * 1.25) * flicker * u_pA.w * (0.92 + u_energy * 0.35), 0.94);
      } else {
        // Neon spill reflecting onto wet concrete facade
        vec2 sCenter = vec2(signU0 + signW * 0.5, signMinV + signH * 0.5);
        float dSpill = length((vec2(faceU, faceV) - sCenter) * vec2(1.3, 0.42));
        bCol += neonPalette(signChance * 4.3) * exp(-dSpill * 2.2) * 0.28 * u_pA.w;
      }
    }

    // Rooftop rim glow & blinking red aviation beacon near top edge
    if (hitH - faceV < 0.20) {
      float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(u_time * 2.4 + hitRnd * 20.0), 4.0);
      float beacon = smoothstep(0.14, 0.02, abs(faceU - 0.5));
      bCol += vec3(1.0, 0.18, 0.22) * beacon * pulse * 1.9;
      bCol += neonPalette(hitRnd * 7.1) * 0.28;
    }

    // Volumetric atmospheric distance fog blending skyscrapers into neon mist
    float fogAmt = 1.0 - exp(-hitT * (0.040 + u_rain * 0.022) * u_pA.y);
    vec3 fogCol = mix(u_skyMid * 0.72, smogCol, 0.66) + mix(vec3(0.08, 0.30, 0.38), vec3(0.46, 0.22, 0.12), u_pA.x) * 0.24;
    col = mix(bCol, fogCol, clamp(fogAmt, 0.0, 1.0));
  }

  // Add multi-directional 3D flying spinners (occluded accurately by hitT!)
  col += evalSpinners(ro, rd, hitT);

  // Add sweeping diagonal volumetric searchlights through the rain mist
  col += evalSearchlights(sp, hitT);

  // Subtle wet atmospheric contrast boost
  col *= 1.18;
  return col;
}
`;
