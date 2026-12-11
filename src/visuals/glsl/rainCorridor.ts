import { SKY3D } from './sky3d';

/**
 * WORLD 9 — RAIN CORRIDOR (infinite megacity canyon)
 *
 * A slow glide down an endless canyon of wet towers at night: neon signs, lit
 * offices, unhurried sky traffic and soft searchlights in the rain haze.
 *
 * Uses exact 2D grid DDA traversal (Amanatides & Woo) over integer tower cells,
 * started where the ray leaves the open central avenue, plus analytic traffic:
 * every vehicle is a point light found by closest approach between the view ray
 * and its lane line, so lights stay round, pixel-sized and alias-free at any
 * distance. Facade detail (windows, seams, strips, glyphs) is filtered by the
 * pixel footprint, so distant towers settle into a calm average instead of
 * shimmering.
 *
 * Rare, seeded things to find (all tied to the flight position, never a timer):
 *  - an embassy (jittered, ~4-8 min apart, some windows skipped, never on an avenue):
 *    a low pale-stone block with an invented flag on the roof, a brass
 *    band, and one "night desk" window whose green lamp is on while a sprint runs;
 *  - a slow advertising airship drifting down the canyon (~one per 15 min);
 *  - a diplomatic courier drone with its pouch, crossing on a side avenue.
 * Session details: the searchlights cross in a warm salute when a sprint ends,
 * quiet hours dim the signs and thin the traffic, and late at night the city
 * slowly goes to sleep over a long session. December adds string lights.
 *
 * Uniform layout:
 *   u_cell.xy + u_frac.xy = (lateral seed offset, forward corridor travel)
 *   u_ro / u_fw / u_sun   = camera position, forward vector, sun/moon direction
 *   u_pA = (neon hue bias, fog density, traffic density, sign intensity)
 *   u_rc  = (low power, weather 0 clear/1 rain/2 mist/3 starlight, sprint 0..1 or -1, session minutes)
 *   u_rcB = (salute envelope, quiet hours 0..1, minutes since a sprint ended, month 1..12)
 *   u_rcEnv = (tower height multiplier at knot 0, -, searchlight gain of the current district,
 *              wetness 0..1)
 *   u_rcDist / u_rcDistB = the laid-down district as tower height multipliers on five knots,
 *               16 world blocks apart: where each of the four ramps between them starts (in knots,
 *               from the camera block) and how much the multiplier changes along it (all 0 when flat).
 *               Traffic and sign brightness follow the current district through u_pA.z / u_pA.w,
 *               set on the CPU.
 *
 * Wet streets (rain; lighter in mist; none under Low Power): facades take a wet sheen and
 * the streets far below catch long smears of neon. The few drops on the lens are not drawn
 * here but by a tiny pass over the finished frame (rainCorridorLens.ts), so this shader
 * pays nothing for them.
 * Districts from the music: breakdowns and intros drift the flight into a quieter
 * residential stretch (lower towers, warm windows, few signs, light traffic), peaks
 * into the bright commercial core. The district is laid down 46-62 blocks ahead on
 * world-aligned knots, beyond the last drawn block, so nothing on screen changes shape.
 *
 * Under Low Power the program is compiled with RC_LOW defined: no wet streets and a neutral
 * city shape, so it is the same work as before; the music still moves the traffic, signs and
 * searchlights through u_pA / u_rcEnv.z.
 */

let rcLowPower = false;
/** The renderer sets this before (re)compiling the corridor: Low Power gets the RC_LOW variant. */
export function setRainCorridorLowPower(on: boolean): void {
  rcLowPower = on;
}
/** Preprocessor lines to put in front of RAIN_CORRIDOR. */
export function rainCorridorDefines(): string {
  return rcLowPower ? '#define RC_LOW 1\n' : '';
}

export const RAIN_CORRIDOR = `
${SKY3D}

uniform vec4 u_rc;
uniform vec4 u_rcB;
uniform vec4 u_rcEnv;
uniform vec4 u_rcDist;
uniform vec4 u_rcDistB;

const float BR_TMAX = 46.0;

vec3 neonPalette(float h) {
  float k = fract(h + u_pA.x);
  if (k < 0.28) return vec3(0.18, 0.88, 0.96);   // cyan
  if (k < 0.56) return vec3(1.00, 0.58, 0.16);   // sodium amber
  if (k < 0.80) return vec3(0.98, 0.24, 0.34);   // coral crimson
  return vec3(0.32, 0.96, 0.72);                 // mint teal
}

#ifndef RC_LOW
// Tower height multiplier the district laid down at a block (relZ = blocks ahead of the camera
// block): four world-aligned ramps between five knots. Lower at home (x0.74), taller in the core (x1.12).
float rcHeightMul(float relZ) {
  return u_rcEnv.x + dot(clamp(relZ * (1.0 / 16.0) - u_rcDist, 0.0, 1.0), u_rcDistB);
}
#endif
// Fraction of a pixel footprint [x - w/2, x + w/2] that falls inside [a, b].
float boxAA(float x, float a, float b, float w) {
  return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0);
}

// Thin line of half-width hw at distance d, filtered by footprint w (energy-preserving).
float lineAA(float d, float hw, float w) {
  return clamp((hw + 0.5 * w - d) / w, 0.0, 1.0) * min(1.0, 2.0 * hw / w);
}

// Procedural glyph plate. 'fp' = footprint in glyph cells; detail fades to its mean.
float holoGlyphs(vec2 uv, float seed, float fp) {
  vec2 g = uv * vec2(3.0, 9.0);
  ivec2 cid = ivec2(floor(g));
  vec2 f = fract(g);
  float r = hashI2(cid + ivec2(int(seed * 97.0), 13));
  float hBar = step(0.18, f.x) * step(f.x, 0.82) * step(0.35, f.y) * step(f.y, 0.58);
  float vBar = step(0.42, f.x) * step(f.x, 0.62) * step(0.15, f.y) * step(f.y, 0.85);
  float dotB = step(0.22, f.x) * step(f.x, 0.42) * step(0.65, f.y) * step(f.y, 0.85);
  float glyph = clamp(hBar * step(0.32, r) + vBar * step(0.52, fract(r * 3.7)) + dotB * step(0.65, fract(r * 7.1)), 0.0, 1.0);
  return mix(glyph, 0.3, smoothstep(0.25, 0.8, fp));
}

// The embassy of 211-block window w: its world z, or -1 if this window has none.
// Jittered and sometimes skipped so it feels found, never on an avenue block.
int embassyZ(int w) {
  float h = hashI(w * 31 + int(u_seed.z * 997.0));
  if (h < 0.3) return -1;
  int z = w * 211 + 5 + int(u_seed.z * 70.0) + int(fract(h * 7.31) * 60.0);
  return z % 6 == 0 ? z + 1 : z;
}

// Round, never-sub-pixel point light; rad = physical radius in world units.
float pointGlow(vec3 ro, vec3 rd, vec3 P, float maxT, float pixA, float rad) {
  vec3 d = P - ro;
  float tc = dot(d, rd);
  if (tc < 0.6 || tc > maxT) return 0.0;
  float perp = length(d - rd * tc);
  float r = max(rad, 1.3 * pixA * tc);
  float k = perp / r;
  float h = perp / (rad * 7.0);
  return (exp(-k * k) * (rad / r) + exp(-h * h) * 0.07 * (1.0 - smoothstep(12.0, 24.0, tc))) * smoothstep(1.2, 4.5, tc) * exp(-tc * 0.035);
}

// A pair of lights (head or tail lamps) at P +- e, sharing one projection.
float twinGlow(vec3 ro, vec3 rd, vec3 P, vec3 e, float maxT, float pixA, float rad) {
  vec3 d = P - ro;
  float tc = dot(d, rd);
  if (tc < 0.6 || tc > maxT) return 0.0;
  vec3 w = d - rd * tc;
  vec3 ep = e - rd * dot(e, rd);
  float r = max(rad, 1.3 * pixA * tc);
  vec3 a = w - ep;
  vec3 b = w + ep;
  float core = exp(-dot(a, a) / (r * r)) + exp(-dot(b, b) / (r * r));
  float hw = rad * 6.5;
  float halo = exp(-dot(w, w) / (hw * hw)) * 0.1 * (1.0 - smoothstep(12.0, 24.0, tc));
  return (core * (rad / r) + halo) * smoothstep(1.2, 4.5, tc) * exp(-tc * 0.035);
}

// Sky traffic. Each lane is a line; the nearest car on it to the view ray is lit.
vec3 evalFlyers(vec3 ro, vec3 rd, float maxT, float pixA, float thin) {
  vec3 acc = vec3(0.0);
  float density = u_pA.z * thin;
  int nLanes = u_rc.x > 0.5 ? 2 : 4;
  float invXY = 1.0 / max(dot(rd.xy, rd.xy), 1e-6);
  float invYZ = 1.0 / max(dot(rd.yz, rd.yz), 1e-6);

  // 1. Along the canyon: departing (right, red tail lights) and oncoming (left, headlights)
  for (int i = 0; i < 4; i++) {
    if (i >= nLanes) break;
    float fi = float(i);
    float laneY = 1.9 + fi * 2.35 + sin(fi * 2.7 + u_seed.x * 6.0) * 0.45;
    int n = 330 - i * 30;                   // spacing = 1024 / n: integer slots stay exact
    float spacing = 1024.0 / float(n);
    for (int s = 0; s < 2; s++) {
      float side = s == 0 ? -1.0 : 1.0;
      float cx = side * (0.48 + 0.92 * fract(fi * 0.618 + u_seed.y));
      vec2 o = ro.xy - vec2(cx, laneY);
      float tl = -dot(o, rd.xy) * invXY;
      if (tl < 0.6 || tl > min(maxT + 4.0, 40.0)) continue;
      // Too far from this lane for any glow to reach: skip (most pixels, most lanes)
      vec2 dl = o + rd.xy * tl;
      float reach = max(0.3, 4.0 * pixA * tl);
      if (dot(dl, dl) > reach * reach) continue;
      float zAt = ro.z + rd.z * tl;
      float speed = (0.7 + fi * 0.22) * side;
      int A = u_cell.y * n;
      float q = float(A & 1023) / 1024.0 + (zAt + u_frac.y - u_time * speed) / spacing;
      float fq = floor(q);
      int slot = (A >> 10) + int(fq);
      float rnd = hashI2(ivec2(slot, i * 31 + s * 7 + 5));
      if (rnd > density) continue;
      float vis = min(1.0, (density - rnd) * 12.0);   // as the traffic thickens or thins, cars fade in and out
      float zc = zAt - (q - fq - 0.5) * spacing;
      vec3 lc = side < 0.0
        ? mix(vec3(0.80, 0.95, 1.0), vec3(1.0, 0.86, 0.64), fract(rnd * 9.3))
        : mix(vec3(1.0, 0.16, 0.20), vec3(1.0, 0.42, 0.16), fract(rnd * 5.7));
      acc += lc * twinGlow(ro, rd, vec3(cx, laneY, zc), vec3(0.05, 0.0, 0.0), maxT, pixA, 0.028) * 1.6 * (1.0 - smoothstep(20.0, 38.0, tl)) * vis;
    }
  }

  // 2. Cross traffic on the side avenues (every 6th block), plus the rare courier
  int m = u_cell.y % 6;
  int nAve = u_rc.x > 0.5 ? 4 : 7;
  for (int k = 0; k < 7; k++) {
    if (k >= nAve) break;
    float zA = float(6 * k - m) + 0.5 - u_frac.y;
    if (zA < 1.5) continue;
    int ave = (u_cell.y - m) / 6 + k;
    // ~3.5% of avenues (doubled after 90 min): a multiplicative hash, cheap enough to test before rejection
    bool courier = ((uint(ave) * 0x9E3779B1u) >> 22) < (u_rc.w > 90.0 ? 72u : 36u);
    float alt = courier ? 4.2 : 3.0 + float(((ave * 7919) >> 3) & 255) * (7.0 / 255.0);
    vec2 o = ro.yz - vec2(alt, zA);
    float tl = -dot(o, rd.yz) * invYZ;
    if (tl < 0.6 || tl > maxT + 4.0) continue;
    vec2 dl = o + rd.yz * tl;
    float reach = max(courier ? 0.75 : 0.3, 4.0 * pixA * tl);
    if (dot(dl, dl) > reach * reach) continue;
    float xAt = ro.x + rd.x * tl;
    if (abs(xAt) > 7.5) continue;
    if (courier) {
      // Diplomatic courier drone: a slow green lamp over its warm, lit pouch, crossing slowly
      float cxp = (fract(u_time * 0.022 + hashI(ave)) - 0.5) * 15.0;
      float blink = 0.35 + 0.65 * smoothstep(0.55, 1.0, sin(u_time * 2.1));
      acc += vec3(0.30, 1.0, 0.45) * pointGlow(ro, rd, vec3(cxp, alt + 0.1, zA), maxT, pixA, 0.04) * 2.0 * blink;
      acc += vec3(1.0, 0.70, 0.32) * twinGlow(ro, rd, vec3(cxp, alt - 0.12, zA), vec3(0.05, 0.0, 0.0), maxT, pixA, 0.055) * 1.8;
      continue;
    }
    float dir = hashI(ave * 29 + 3) > 0.5 ? 1.0 : -1.0;
    float spd = (0.8 + hashI(ave * 41) * 0.9) * dir;
    float xq = (xAt - u_time * spd) / 4.6;
    float fx = floor(xq);
    float hc = hashI2(ivec2(int(fx), ave));
    if (hc > density * 0.9) continue;
    float cvis = min(1.0, (density * 0.9 - hc) * 12.0);
    float xc = xAt - (xq - fx - 0.5) * 4.6;
    vec3 cc = dir > 0.0 ? vec3(0.45, 0.92, 1.0) : vec3(1.0, 0.55, 0.22);
    acc += cc * pointGlow(ro, rd, vec3(xc, alt, zA), maxT, pixA, 0.035) * 1.7 * cvis;
  }
  return acc;
}

// Slow advertising airship drifting down the canyon: one slot per 512 blocks.
vec4 evalAirship(vec3 ro, vec3 rd, float maxT, float pixA, out float tShip) {
  tShip = 1e4;
  float drift = u_time * 0.14;
  int base = u_cell.y - int(drift);
  int slot0 = base >> 9;
  for (int s = 0; s < 2; s++) {
    int slot = slot0 + s;
    float h = hashI(slot * 13 + 101);
    if (h < 0.3) continue;
    float zr = float(slot * 512 - u_cell.y) + 40.0 + fract(h * 7.3) * 380.0 + drift - u_frac.y;
    if (zr < -12.0 || zr > 60.0) continue;
    // Small enough to fit whole in the open avenue, so its cigar shape and tail always read
    vec3 C = vec3(sin(u_time * 0.013 + h * 6.0) * 0.12, 10.2 + fract(h * 5.9) * 1.6, zr);
    vec3 R = vec3(1.55, 0.31, 0.31);   // ~5:1
    // bounding sphere first: nothing to do for almost every pixel
    vec3 dc = C - ro;
    float tb = dot(dc, rd);
    if (length(dc - rd * tb) > 2.0 + 4.0 * pixA * max(tb, 0.0)) continue;
    // Never presented at the very start of a session: it emerges from the haze later
    float appear = smoothstep(2.5, 4.5, u_rc.w);
    if (appear <= 0.0) continue;
    float tailS = fract(h * 11.7) > 0.5 ? 1.0 : -1.0;
    // Cruciform tail fins at one end, cut by the plane through the hull axis
    float finA = 0.0;
    vec3 finC = vec3(0.0);
    if (abs(rd.z) > 1e-3) {
      float tf = (C.z - ro.z) / rd.z;
      if (tf > 0.5 && tf < maxT) {
        vec3 q = ro + rd * tf - C;
        float fw = max(tf * pixA, 1e-3);
        float f = (q.x * tailS - 1.12) / 0.5;   // 0 at the fin root, 1 at the trailing edge
        float span = 0.6 * R.y + 0.3 * clamp(f, 0.0, 1.0);
        finA = boxAA(q.x * tailS, 1.12, 1.62, fw) * boxAA(abs(q.y), 0.0, span, fw);
        float rim = boxAA(abs(q.y), span - 0.05, span, fw) + boxAA(q.x * tailS, 1.56, 1.62, fw);
        finC = vec3(0.06, 0.065, 0.075) + u_horizon * 0.14 + vec3(0.5, 0.62, 0.7) * rim * 0.2;
        if (finA > 0.0 && tf < tShip) tShip = tf;
      }
    }
    vec3 oc = (ro - C) / R;
    vec3 dr = rd / R;
    float a = dot(dr, dr);
    float b = dot(oc, dr);
    float c = dot(oc, oc) - 1.0;
    float disc = b * b - a * c;
    // nav lights are drawn even outside the hull
    vec3 navc = vec3(0.0);
    for (int k = 0; k < 3; k++) {   // port red, starboard green, warm gondola lamp
      vec3 off = k == 0 ? vec3(-1.56, 0.0, -0.05) : k == 1 ? vec3(1.56, 0.0, -0.05) : vec3(-0.25 * tailS, -0.35, 0.0);
      vec3 lc = k == 0 ? vec3(1.0, 0.2, 0.22) : k == 1 ? vec3(0.3, 1.0, 0.5) : vec3(1.0, 0.8, 0.55);
      navc += lc * pointGlow(ro, rd, C + off, maxT, pixA, k == 2 ? 0.045 : 0.03) * 2.2;
    }
    navc *= appear;
    float tE = disc > 0.0 ? (-b - sqrt(disc)) / a : -1.0;
    if (tE < 0.5 || tE > maxT) return vec4(finC * finA * appear + navc, finA * appear);
    tShip = tE;
    vec3 P = ro + rd * tE;
    vec3 L = (P - C) / R;
    vec3 N = normalize(L / R);
    float night = u_sky.x;
    vec3 hull = vec3(0.035, 0.04, 0.05) + u_skyMid * 0.25 * max(N.y, 0.0);
    hull += mix(vec3(0.9, 0.45, 0.2), vec3(0.2, 0.6, 0.7), u_pA.x) * max(-N.y, 0.0) * 0.3 * (0.4 + night);
    hull += (u_horizon * 0.25 + vec3(0.10, 0.12, 0.14)) * pow(1.0 - abs(dot(N, rd)), 3.0);
    // Glowing side panel with slowly drifting invented glyphs
    float fp = tE * pixA * 36.0;
    // belly: a row of warm cabin windows seen from below
    float gond = smoothstep(-0.78, -0.9, L.y) * (1.0 - smoothstep(0.2, 0.26, abs(L.x)));
    hull += vec3(1.0, 0.78, 0.5) * gond * mix(0.25, 0.6, step(0.45, fract(L.x * 24.0))) * (1.0 - smoothstep(0.5, 1.5, fp));
    if (abs(L.y) < 0.4 && abs(L.x) < 0.5 && L.z < 0.0) {
      vec2 pu = vec2(L.x * 2.0 + u_time * 0.03, L.y * 1.25 + 0.5);
      float gl = mix(step(0.45, hashI(int(floor(pu.x * 7.0)) + int(h * 97.0))) * step(abs(pu.y - 0.5), 0.22), 0.3, smoothstep(0.2, 0.6, fp * 3.5));   // drifting word-blocks
      float edge = smoothstep(0.4, 0.33, abs(L.y)) * smoothstep(0.5, 0.43, abs(L.x));
      hull += neonPalette(h * 2.3) * (0.18 + gl * 0.75) * edge * mix(0.5, 1.0, night) * (1.0 - 0.35 * u_rcB.y);
    }
    float cover = clamp(disc / (a * max(fp * 0.04, 0.002)), 0.0, 1.0);
    hull = mix(finC, hull, cover);
    cover = max(cover, finA);
    return vec4(hull * cover * appear + navc, cover * appear);
  }
  return vec4(0.0);
}

// Sweeping searchlights in the haze (screen space). The salute crosses them in gold.
vec3 evalSearchlights(vec2 sp, float hitT) {
  vec3 beams = vec3(0.0);
  float fogMask = 1.0 - exp(-hitT * 0.065);
  float sal = u_rcB.x;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float sgn = fi == 0.0 ? -1.0 : 1.0;
    float sweep = sgn * 0.12 + sin(u_time * (0.1 + fi * 0.035) + fi * 3.1 + u_seed.z * 6.0) * 0.3;
    float angle = mix(sweep, -sgn * 0.36, sal);   // salute: a V crossing high in the sky slot
    vec2 origin = vec2(sgn * mix(0.6, 0.48, sal), -0.62);
    vec2 d = sp - origin;
    vec2 dir = vec2(sin(angle), cos(angle));
    float along = dot(d, dir);
    if (along > 0.0) {
      float perp = abs(d.x * dir.y - d.y * dir.x);
      float width = 0.012 + along * 0.07;
      float cone = exp(-(perp / width) * (perp / width)) * exp(-along * mix(1.25, 0.55, sal));
      vec3 beamCol = fi == 0.0 ? mix(vec3(0.24, 0.80, 0.95), u_accent, 0.3) : mix(vec3(1.0, 0.64, 0.28), u_horizon, 0.35);
      beamCol = mix(beamCol, vec3(1.0, 0.78, 0.42), sal);
      beams += beamCol * cone * (0.16 + u_energy * 0.04 + sal * 0.2) * mix(fogMask, max(fogMask, 0.6), sal);
    }
  }
  return beams;
}

vec3 renderRainCorridor(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.84, 1.15, smoothstep(0.5, 1.4, asp));
  float pixA = 1.0 / (focal * u_resolution.y);
  bool lowP = u_rc.x > 0.5;
  float night = u_sky.x;
  float wx = u_rc.y;
  float mist = step(1.5, wx) * step(wx, 2.5);
  float starl = step(2.5, wx);
  float quiet = u_rcB.y;
  float mins = u_rc.w;

  vec3 ro = u_ro + vec3(0.0, 1.4, 0.0);
  vec3 fw = normalize(u_fw - vec3(0.0, 0.05, 0.0));
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);

  // Haze colour shared by the horizon band and the distance fog, so far towers
  // dissolve into exactly the sky behind them.
  vec3 neonHaze = mix(vec3(0.10, 0.32, 0.40), vec3(0.50, 0.22, 0.26), u_pA.x);
  vec3 haze = mix(u_horizon * 0.8, u_skyMid, 0.35) + neonHaze * (0.05 + 0.12 * night) * (1.0 - 0.5 * starl);
  vec3 deep = mix(haze, mix(vec3(0.30, 0.16, 0.08), vec3(0.08, 0.22, 0.26), u_pA.x) * (0.5 + 0.5 * night), 0.55);

  vec3 col = skyDome(rd, false, 0.0) * 0.8;
  float band = exp(-abs(rd.y + 0.02) * mix(7.0, 4.5, mist));
  col = mix(col, haze, clamp(band * 0.85, 0.0, 1.0));
  if (rd.y < 0.0) col = mix(col, deep, smoothstep(0.0, -0.35, rd.y));
  float fogK = (0.030 + u_rain * 0.016) * u_pA.y * (1.0 + mist * 1.5 - starl * 0.4);

  // --- Grid DDA, started where the ray leaves the open central avenue ----------
  float t0 = BR_TMAX;
  if (abs(rd.x) > 1e-4) t0 = max(0.0, ((rd.x > 0.0 ? 2.0 : -2.0) - ro.x) / rd.x - 0.01);
  vec2 dirXZ = rd.xz;
  vec2 pos = ro.xz + vec2(0.0, u_frac.y) + dirXZ * t0;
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
  bool emb = false;

  int maxSteps = lowP ? 28 : 44;
  int embLo = 5 + int(u_seed.z * 70.0);

  if (t0 < BR_TMAX) {
    for (int i = 0; i < 44; i++) {
      if (i >= maxSteps) break;
      if (sideDist.x < sideDist.y) {
        sideDist.x += deltaDist.x;
        mapPos.x += stepDir.x;
        sideAxis = 0;
      } else {
        sideDist.y += deltaDist.y;
        mapPos.y += stepDir.y;
        sideAxis = 1;
      }
      float tCell = t0 + (sideAxis == 0 ? (sideDist.x - deltaDist.x) : (sideDist.y - deltaDist.y));
      if (tCell > BR_TMAX) break;

      int worldZ = mapPos.y + u_cell.y;
      if (mapPos.x >= -2 && mapPos.x <= 1) continue;
      int modZ = worldZ - (worldZ / 6) * 6;
      if (modZ == 0 && mapPos.x >= -6 && mapPos.x <= 5) continue;

      ivec2 id = ivec2(mapPos.x + u_cell.x, worldZ);
      float rnd = hashI2(id);
      bool isFrontRow = (mapPos.x == -3 || mapPos.x == 2);
      int er = worldZ - (worldZ / 211) * 211 - embLo;   // cheap window test before any hashing
      bool isEmb = isFrontRow && er >= 0 && er <= 61 && worldZ == embassyZ(worldZ / 211) && ((hashI(worldZ / 211) > 0.5) == (mapPos.x == 2));
      if (!isEmb && rnd < (isFrontRow ? 0.14 : 0.22)) continue;

      float tierBoost = isFrontRow ? 1.0 : 1.48;
      float bHeight = isEmb ? 7.8 : (4.6 + pow(hashI2(id + ivec2(19, 37)), 1.15) * 18.0) * tierBoost;

      float rayY = ro.y + rd.y * tCell;
#ifndef RC_LOW
      // The district laid down at this block: lower towers at home (x0.74), taller in the core
      // (x1.12). Only looked up for a block this ray could touch at all.
      if (!isEmb && rayY < bHeight * 1.12) bHeight *= rcHeightMul(float(mapPos.y));
#endif
      if (rayY < bHeight) {
        hit = true;
        hitT = tCell;
        hitCell = id;
        hitH = bHeight;
        hitRnd = rnd;
        emb = isEmb;
        if (sideAxis == 0) hitNormal = vec3(-float(stepDir.x), 0.0, 0.0);
        else hitNormal = vec3(0.0, 0.0, -float(stepDir.y));
        break;
      }
    }
  }

  vec3 fogCol = haze;
  if (hit) {
    vec3 p = ro + rd * hitT;
    vec3 pLocal = vec3(p.x, p.y, p.z + u_frac.y);
    float faceU = sideAxis == 0 ? fract(pLocal.z) : fract(pLocal.x);
    float faceV = pLocal.y;
    float cosI = max(abs(dot(rd, hitNormal)), 0.1);
    float fpU = hitT * pixA / cosI;   // world units per pixel across the face
    float fpV = hitT * pixA;          // and up it

    float seamFade = 1.0 - smoothstep(0.02, 0.07, max(fpU, fpV));
    float seamX = lineAA(abs(fract(faceU * 5.0) - 0.5), 0.02, fpU * 5.0) * seamFade;
    float seamY = lineAA(abs(fract(faceV * 2.5) - 0.5), 0.025, fpV * 2.5) * seamFade;
    vec3 baseConcrete = mix(vec3(0.026, 0.034, 0.05), vec3(0.05, 0.058, 0.08), hashI2(hitCell + ivec2(7, 11)));
    float faceLight = 0.45 + 0.55 * max(dot(hitNormal, normalize(vec3(0.3, 0.6, -0.5))), 0.0);
    float dayLight = 0.9 + 2.6 * u_sky.z * (1.0 - night);
    vec3 bCol = baseConcrete * faceLight * dayLight * (1.0 - 0.3 * max(seamX, seamY));
    bCol += u_skyMid * 0.1 * (1.0 - night);

    // Warm / teal glow rising out of the deep streets below
    float lowerGlow = smoothstep(5.0, -9.0, faceV);
    bCol += mix(vec3(0.10, 0.34, 0.40), vec3(0.62, 0.30, 0.12), fract(hitRnd * 5.3)) * lowerGlow * (0.10 + 0.14 * night);

    float neonK = mix(0.5, 1.0, night) * (1.0 - 0.35 * quiet);
#ifndef RC_LOW
    float hitHm = rcHeightMul(float(hitCell.y - u_cell.y)) - 1.0;
    float hitD = hitHm * (hitHm > 0.0 ? 1.0 / 0.12 : 1.0 / 0.26);   // the district: -1 home .. +1 core
#else
    const float hitD = 0.0;   // Low Power keeps the city's shape neutral
#endif
    // the district of this block shifts the thresholds for neon strips and signs (none when neutral)
    float dShift = hitD * (hitD > 0.0 ? 0.2 : 0.42);
    float winFade = 1.0 - smoothstep(18.0, 44.0, hitT);

    if (emb) {
      // Pale stone embassy, floodlit from below, tall regular windows
      bCol = mix(vec3(0.15, 0.14, 0.12), vec3(0.23, 0.22, 0.20), 1.0 - night) * (0.55 + 0.45 * faceLight) * (0.6 + 0.3 * dayLight);
      bCol += vec3(1.0, 0.78, 0.5) * (smoothstep(5.0, -1.0, faceV) * 0.14 + smoothstep(hitH - 1.6, hitH, faceV) * 0.06);
      {   // windows on every face: the street face may be hidden by a gap block
        vec2 wu = vec2(faceU * 4.0, faceV * 1.4);
        vec2 ef = fract(wu);
        float ew = boxAA(ef.x, 0.3, 0.7, max(fpU * 4.0, 1e-3)) * boxAA(ef.y, 0.2, 0.75, max(fpV * 1.4, 1e-3));
        ivec2 eid = ivec2(floor(wu));
        float lit = step(0.35 - 0.3 * step(u_rcB.z, 10.0), hashI2(eid + hitCell * 3));
        vec3 ecol = vec3(1.0, 0.8, 0.52) * (0.62 + 0.25 * step(u_rcB.z, 10.0));
        // The night desk: a green banker's lamp while a sprint is running
        bool desk = eid.x == 2 && eid.y == 8;
        if (desk) { lit = u_rc.z >= 0.0 ? 1.0 : 0.0; ecol = vec3(0.42, 0.95, 0.55) * 0.75; }
        bCol = mix(bCol, ecol * lit + vec3(0.02, 0.025, 0.03) * (1.0 - lit), ew * (faceV < hitH - 0.5 ? 1.0 : 0.0));
        // Brass band above the entrance level
        float bandY = boxAA(faceV, 3.0, 3.3, max(fpV, 1e-3)) * boxAA(faceU, 0.15, 0.85, max(fpU, 1e-3));
        bCol = mix(bCol, vec3(0.95, 0.70, 0.32) * (0.7 + 0.6 * (1.0 - night)), bandY);
      }
      if (hitH - faceV < 0.12) bCol += vec3(1.0, 0.85, 0.6) * 0.12;
    } else {
      // Office windows, box-filtered and faded to their average when sub-pixel
      vec2 winUv = vec2(faceU * 9.0, faceV * 4.4);
      ivec2 winId = ivec2(floor(winUv)) + hitCell * 13;
      vec2 wf = fract(winUv);
      float wfu = max(fpU * 9.0, 1e-3);
      float wfv = max(fpV * 4.4, 1e-3);
      float inWin = boxAA(wf.x, 0.18, 0.82, wfu) * boxAA(wf.y, 0.28, 0.70, wfv);
      float wRnd = hashI2(winId);
      float floorBand = hashI2(ivec2(int(floor(winUv.y)), hitCell.y * 7 + hitCell.x));
      float sleep = night * smoothstep(40.0, 200.0, mins) * 0.14 + quiet * 0.06;
      float thr = mix(0.54, 0.75, floorBand) + (1.0 - night) * 0.12 + sleep;
      vec3 wCol = wRnd > 0.86 ? vec3(0.42, 0.92, 1.0) : wRnd > 0.70 ? vec3(1.0, 0.72, 0.36) : vec3(0.95, 0.86, 0.72);
#ifndef RC_LOW
      wCol = mix(wCol, vec3(1.0, 0.7, 0.4), max(0.0, -0.6 * hitD));   // homes: warm lamps, not office tubes
#endif
      float lit = step(thr, wRnd) * (0.5 + 0.34 * fract(wRnd * 11.3)) * (0.94 + 0.06 * sin(u_time * 0.4 + wRnd * 40.0));
      vec3 glass = mix(u_skyMid, u_horizon, 0.4) * 0.22 * (1.0 - 0.6 * night);
      vec3 winSharp = mix(glass, wCol * lit * 1.15, step(0.001, lit)) * inWin;
      float avgLit = (1.0 - thr) * 0.66 * 0.27;
      vec3 winAvg = vec3(0.92, 0.8, 0.62) * avgLit * 1.15 + glass * 0.27;
      float detail = smoothstep(0.35, 1.0, max(wfu, wfv));
      bCol += mix(winSharp, winAvg, detail) * winFade * (faceV < hitH - 0.42 ? 1.0 : 0.0);

      // Vertical neon edge strips on some towers (a gentle breath with the music)
      if (fract(hitRnd * 13.7) > 0.5 - dShift) {
        float edge = lineAA(min(faceU, 1.0 - faceU), 0.025, fpU);
        bCol += neonPalette(hitRnd * 3.1) * edge * (1.0 + u_bass * 0.12) * neonK * winFade * 1.4;
      }

      // Holographic signs mounted on avenue facades
      float signChance = hashI2(hitCell + ivec2(43, 89));
      if (signChance > 0.32 - dShift && abs(hitCell.x - u_cell.x) <= 4) {
        float signMinV = 2.2 + fract(signChance * 5.7) * min(6.5, max(0.5, hitH - 4.5));
        float signH = 2.0 + fract(signChance * 11.3) * 3.0;
        float signU0 = 0.12 + fract(signChance * 3.1) * 0.28;
        float signW = 0.34 + fract(signChance * 7.9) * 0.28;
        vec3 sCol = neonPalette(signChance * 4.3);
        float su = boxAA(faceU, signU0, signU0 + signW, max(fpU, 1e-3));
        float sv = boxAA(faceV, signMinV, signMinV + signH, max(fpV, 1e-3));
        float inSign = su * sv;
        if (inSign > 0.0) {
          vec2 sUv = vec2((faceU - signU0) / signW, (faceV - signMinV) / signH);
          float gfp = max(fpU * 3.0 / signW, fpV * 9.0 / signH);
          float bw = max(fpU / signW, 0.0);
          float border = 1.0 - boxAA(sUv.x, 0.055, 0.945, max(bw, 1e-3)) * boxAA(sUv.y, 0.03, 0.97, max(fpV / signH, 1e-3));
          float glyphs = holoGlyphs(sUv, signChance, gfp);
          float scanP = signH / 15.0;   // scanlines, faded out before they can alias
          float scan = 1.0 - 0.18 * (0.5 + 0.5 * sin(sUv.y * 95.0 - u_time * 1.2)) * (1.0 - smoothstep(0.15, 0.4, fpV / scanP));
          float breathe = signChance > 0.88 ? 0.86 + 0.14 * sin(u_time * 0.5 + signChance * 50.0) : 1.0;
          vec3 plate = sCol * 0.12 + sCol * (glyphs * scan * 1.4 + border * 1.1) * breathe * u_pA.w * (0.95 + u_energy * 0.08);
          bCol = mix(bCol, plate * neonK, 0.94 * inSign);
        }
        vec2 sCenter = vec2(signU0 + signW * 0.5, signMinV + signH * 0.5);
        float dSpill = length((vec2(faceU, faceV) - sCenter) * vec2(1.3, 0.42));
        bCol += sCol * exp(-dSpill * 2.2) * 0.2 * u_pA.w * neonK * (1.0 - inSign);
      }

      // Rooftop rim glow, a slow red aviation lamp, and string lights in December
      float top = hitH - faceV;
      if (top < 0.22) {
        bCol += neonPalette(hitRnd * 7.1) * (0.2 * neonK * (1.0 + hitD * (hitD > 0.0 ? 0.3 : 0.6)));
        float beacon = lineAA(abs(faceU - 0.5), 0.05, fpU) * step(top, 0.12);
        float pulse = 0.4 + 0.6 * pow(0.5 + 0.5 * sin(u_time * 1.1 + hitRnd * 20.0), 3.0);
        bCol += vec3(1.0, 0.18, 0.22) * beacon * pulse * 2.2;
        int rowX = hitCell.x - u_cell.x;
        if (u_rcB.w > 11.5 && fract(hitRnd * 29.0) > 0.8 && (rowX == -3 || rowX == 2)) {
          float sv = hitH - 0.13 - 0.045 * sin(3.14159 * fract(faceU * 2.0));   // the strand sags between hooks
          float bu = (fract(faceU * 12.0) - 0.5) / 12.0;
          float r = 0.017;
          float fw = max(max(fpU, fpV), 1e-3);
          float bulb = clamp((r + 0.5 * fw - length(vec2(bu, faceV - sv))) / fw, 0.0, 1.0) * min(1.0, 4.0 * r * r / (fw * fw));
          float meanB = lineAA(abs(faceV - sv), r, fw) * 0.4;   // far away: a soft dotted line
          float lights = mix(bulb, meanB, smoothstep(0.012, 0.03, fw));
          vec3 warm = mix(vec3(1.0, 0.80, 0.48), vec3(1.0, 0.32, 0.28), step(0.66, hashI(int(floor(faceU * 12.0)) + hitCell.y * 5)));
          bCol += warm * lights * 1.6 * night;
        }
      }
    }

#ifndef RC_LOW
    if (u_rcEnv.w > 0.0) {
      // Rain-wet facades: a grazing sheen of the neon haze
      float fres = 1.0 - cosI;
      bCol += (neonHaze * 1.1 + haze * 0.3) * (fres * fres * fres * u_rcEnv.w * 0.18);
    }

#endif
    float fogAmt = 1.0 - exp(-hitT * fogK);
    fogCol = mix(haze, deep, smoothstep(2.0, -12.0, p.y));
    col = mix(bCol, fogCol, clamp(fogAmt, 0.0, 1.0));
  }

#ifndef RC_LOW
  if (u_rcEnv.w > 0.0 && rd.y < -0.06 && (!hit || hitT > 25.0)) {
    // A wet street far below catches the canyon's neon as long, soft vertical smears.
    // Seen only down the open avenue and through far haze, so only those pixels pay for it.
    float tg = (ro.y + 16.0) / -rd.y;
    vec2 g = ro.xz + rd.xz * tg;
    float side = g.x < 0.0 ? 0.0 : 1.0;
    float gzf = g.y + u_frac.y;
    int wz = u_cell.y + int(floor(gzf));   // world block under this point of the street
    int slot = wz / 5;
    float zq = (float(wz - slot * 5) + fract(gzf)) / 5.0;
    float hz = hashI(slot * 2 + int(side) + 17);
    float hz2 = hashI(slot * 2 + 2 + int(side) + 17);
    vec3 nc = mix(neonPalette(hz * 3.7), neonPalette(hz2 * 3.7), smoothstep(0.2, 0.8, zq));
    float lx = abs(g.x) - (1.45 + 0.35 * hz);
    float wid = 0.3 + tg * 0.014;
    float smear = exp(-lx * lx / (wid * wid)) * (0.35 + 0.65 * step(0.35, hz));
    float seen = hit ? (1.0 - exp(-hitT * fogK)) * smoothstep(2.0, -12.0, ro.y + rd.y * hitT) : smoothstep(0.0, -0.35, rd.y);
    col += nc * smear * exp(-tg * 0.02) * u_rcEnv.w * (0.13 + 0.32 * night) * seen;
  }

#endif
  // Embassy flag on a short pole at the roof edge, flying out over the canyon
  {
    int ez = embassyZ(u_cell.y / 211);
    if (ez < u_cell.y) ez = embassyZ(u_cell.y / 211 + 1);
    int mz = ez - u_cell.y;
    float fx = hashI(ez / 211) > 0.5 ? 1.0 : -1.0;
    float zc = float(mz) + 0.5 - u_frac.y;
    if (ez >= 0 && rd.z > 1e-3 && zc > 0.6 && zc < BR_TMAX) {
      float tf = (zc - ro.z) / rd.z;
      if (tf < hitT + 0.01 && tf < BR_TMAX) {
        vec3 q = ro + rd * tf;
        float fwid = tf * pixA * 1.2;
        float lx = (q.x - fx * 2.12) * -fx;   // 0 at the pole, growing over the street
        float ly = q.y - 7.8;
        float wave = sin(lx * 6.0 - u_time * 1.3) * 0.04 * lx;
        float fy = ly - wave;
        float pole = lineAA(abs(lx), 0.014, max(fwid, 1e-3)) * boxAA(ly, 0.0, 1.25, max(fwid, 1e-3));
        float flag = boxAA(lx, 0.0, 0.9, max(fwid, 1e-3)) * boxAA(fy, 0.68, 1.22, max(fwid, 1e-3));
        // Invented colours: deep teal over cream, a small gold disc at the hoist
        vec3 fc = mix(vec3(0.80, 0.76, 0.64), vec3(0.06, 0.40, 0.44), step(0.95, fy));
        float disk = 1.0 - smoothstep(0.08, 0.08 + fwid, length(vec2(lx - 0.22, fy - 0.95)));
        fc = mix(fc, vec3(0.95, 0.72, 0.3), disk);
        fc *= (0.55 + 0.45 * (1.0 - night)) * (0.88 + 0.12 * sin(lx * 6.0 - u_time * 1.3));
        float fa = 1.0 - exp(-tf * fogK);
        col = mix(col, mix(vec3(0.22, 0.22, 0.24), haze, fa), pole);
        col = mix(col, mix(fc, haze, fa), flag);
      }
    }
  }

  // The rare airship
  {
    float tS;
    vec4 ship = evalAirship(ro, rd, hitT, pixA, tS);
    if (ship.w > 0.0) {
      float fa = 1.0 - exp(-tS * fogK);
      col = mix(col, mix(ship.rgb, haze, fa), ship.w);
    } else {
      col += ship.rgb;
    }
  }

  float thin = 1.0 - 0.45 * quiet;
  col += evalFlyers(ro, rd, hitT, pixA, thin) * mix(0.75, 1.0, night);
  if (!lowP) col += evalSearchlights(sp, hitT) * (0.5 + 0.5 * night) * (1.0 - 0.5 * starl) * u_rcEnv.z;

  return col * 1.12;
}
`;
