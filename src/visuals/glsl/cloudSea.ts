import { SKY3D } from './sky3d';

/**
 * WORLD 6 — ABOVE THE WEATHER
 * The window seat on a long-haul flight: an endless sea of cloud tops marched
 * as a billowed heightfield, towers building on either side of the track,
 * (for some cable codes) snow peaks breaking through, a thin cirrus deck
 * overhead, and at night the warm glow of sleeping cities under the overcast.
 *
 *   u_pA = (tower strength, peaks 0/1, cirrus amount, billow scale)
 *   u_pB = (low power, weather 0-3 clear/rain/mist/starlight, sprint halo, motion)
 *   u_cell.xy + u_frac.xy = (lateral lane, forward travel)
 * Rare sights (balloon, airliner, the Upper Air Consulate) are hashed per 64
 * cells flown (~5 min), so they are found, not scheduled.
 *
 * Chapters of a long flight (see cloudSeaStory.ts) reshape the same deck and
 * peaks from noise already fetched there; no extra march or texture loop. Each
 * kind's code is only in its own build of this program (CS_STORY = kind, plus
 * CS_LOW for Low Power), which the renderer swaps in (compiled ahead, off
 * screen) for the minutes that chapter is on its way:
 *   u_csA = (chapter start z, end z in cells ahead, lateral shift, global weight)
 *   u_csB = (kind 1 sea / 2 front / 3 range, variant, variant, light change)
 *   u_csC = (far-horizon dawn, dawn hue, haze crossing the front, variant)
 */

// ch: this copy of the deck carries the chapter's reshaping (a chapter build only)
const deck = (name: string, octaves: number, ch: boolean): string => `
float ${name}(vec2 x, float foot, int nOct) {
  // large-scale structure at 1/4 and 1/16 scale (exact integer cell split)
  ivec2 c4 = u_cell.xy >> 2;
  vec2 P4 = (x + vec2(u_cell.xy & 3)) * 0.25;
  ivec2 c16 = u_cell.xy >> 4;
  vec2 P16 = (x + vec2(u_cell.xy & 15)) * 0.0625;
  float big = noiset(P4, c4 + ivec2(11, 97));
  float huge = noiset(P16, c16 + ivec2(203, 41));
  float away = smoothstep(1.2, 5.0, abs(x.x - u_frac.x));
  float tower = smoothstep(0.5, 0.92, huge * 0.62 + big * 0.5) * gTower * away;

  float a = 0.0;
  float b = 0.5;
  float f = 1.0;
  ivec2 o = u_cell.xy + ivec2(7, 3);
  vec2 q = x;
  for (int i = 0; i < ${octaves}; i++) {
    float w = 1.0 - smoothstep(0.18, 0.5, f * foot);
    if (w <= 0.0 || i >= nOct) break;
    float n = noiset(q, o);
    float s = abs(2.0 * n - 1.0);
    a += w * b * s * (2.0 - s);            // cauliflower: round tops, tight creases
    b *= 0.45;
    f *= 2.236;
    q = OCT * q;
    o = octCell(o);
  }
  ${ch ? 'return csDeck(x, 0.5 * big + a * (0.42 + 0.5 * big) * u_pA.w + tower * (0.9 + a * 1.1), big, huge, a, tower);' : 'return 0.5 * big + a * (0.42 + 0.5 * big) * u_pA.w + tower * (0.9 + a * 1.1);'}
}
`;

// Sparse peaks standing proud of the overcast (only for some cable codes)
const peak = (name: string): string => `
float ${name}(vec2 x) {
  if (u_pA.y < 0.5) return -1.0;
  ivec2 c4 = u_cell.xy >> 2;
  vec2 P = (x + vec2(u_cell.xy & 3)) * 0.25;
  ivec2 c16 = u_cell.xy >> 4;
  vec2 P16 = (x + vec2(u_cell.xy & 15)) * 0.0625;
  float mask = smoothstep(0.56, 0.8, noiset(P16 * 2.0, c16 * 2 + ivec2(77, 150))) * smoothstep(2.5, 7.0, abs(x.x - u_frac.x));
  if (mask <= 0.0) return -1.0;
  float a = 0.0;
  float b = 0.6;
  ivec2 o = c4 + ivec2(140, 9);
  for (int i = 0; i < 4; i++) {
    float n = noiset(P, o);
    a += b * (1.0 - abs(2.0 * n - 1.0));
    b *= 0.5;
    P = OCT * P;
    o = octCell(o);
  }
  return a * a * 2.6 * mask - 0.1;
}
`;

export const CLOUD_SEA = `
${SKY3D}
const float C_TMAX = 46.0;
float gTower;     // tower strength (storms build taller towers)
vec3 gLm;         // landmark summit: local xz, w = height (0 = none)
// A chapter build defines CS_STORY as its kind (1 sea, 2 front, 3 range, 4 far
// dawn), and CS_LOW for Low Power; the plain build has none of this code.
#ifndef CS_STORY
#define CS_STORY 0
#endif
#if CS_STORY > 0
uniform vec4 u_csA;
uniform vec4 u_csB;
uniform vec4 u_csC;
#endif
#if CS_STORY > 0 && CS_STORY < 4
// How much of the chapter lies at z cells ahead (ramps over 16 cells)
float csW(float z) {
  return max(smoothstep(0.0, 16.0, min(z - u_csA.x, u_csA.y + 16.0 - z)), u_csA.w);
}
#endif
#if CS_STORY == 1
float gHole;      // how open the deck is at the last deck sample
const float CS_SEA = -3.0;  // the sea, far below the deck
// Sea: the deck thins and breaks into soft, shallow gaps (seen through when
// shaded). In Low Power the deck keeps its shape and the gaps are only seen
// through, so the march is the usual one.
float csDeck(vec2 x, float h, float big, float huge, float a, float tower) {
  float w = csW(x.y - u_frac.y);
  float thr = mix(-0.2, u_csB.z, w);
  gHole = smoothstep(thr, thr - 0.22, big * 0.6 + huge * 0.4 + 0.05 * a);
#ifdef CS_LOW
  return h;
#else
  h *= 1.0 - 0.4 * w;
  return mix(h, min(h, 0.12), gHole);
#endif
}
#endif
#if CS_STORY == 2 || CS_STORY == 3
// the tallest a front's wall or a range's massif stands: about the plain peaks'
// height, so the march's ceiling hardly moves
#ifdef CS_LOW
const float CS_TOP = 2.9;
#else
const float CS_TOP = 3.3;
#endif
// eases tall tops under CS_TOP instead of cutting them flat
float csCap(float h) { float e = max(h - CS_TOP + 0.6, 0.0); return h - e + e / (1.0 + e / 0.6); }
#endif
#if CS_STORY == 2
// Front: a wall of towers crossing the track at a shallow angle (a lower saddle
// where we fly through), then running alongside; anchored where it began
float csDeck(vec2 x, float h, float big, float huge, float a, float tower) {
  float lx = x.x - u_frac.x;
  float dw = lx + u_csA.z - u_csB.y * clamp((x.y - u_frac.y - u_csA.x - 30.0) / 14.0, -1.0, 1.0);
  float wall = csW(x.y - u_frac.y) * u_csB.z * (0.9 + 0.4 * big) / (1.0 + dw * dw * 0.16) * (1.0 - 0.8 / (1.0 + lx * lx * 0.25));
  return max(h, csCap(h + max(wall - tower, 0.0) * (0.9 + a * 1.1)));
}
#elif CS_STORY == 3
float gMs;        // > 0 where the massif stands proud of the deck at the last sample (shaded as rock)
// Range: a massif raised from the deck's own noise crowds in along a ridge line
// to one side (or both), standing taller than the towers, which settle around it
// (Low Power: a little lower, smoother, the towers left as they are)
float csDeck(vec2 x, float h, float big, float huge, float a, float tower) {
  float lx = x.x - u_frac.x;
  gMs = -1.0;
#ifdef CS_LOW
  const float IN = 4.0;   // Low Power: the massif keeps a little further off
#else
  const float IN = 3.0;
#endif
  if (abs(lx) < IN) return h;   // the track itself stays clear: most march steps end here
  float xc = lx + u_csA.z;
  float dr = abs(xc) - 7.5;
  float m = csW(x.y - u_frac.y) * smoothstep(IN, IN + 4.5, abs(lx)) * clamp(1.0 + u_csB.y * xc * 0.25, 0.0, 1.0)
    * max(smoothstep(0.4, 0.64, huge * 0.6 + big * 0.4), (0.5 + 0.5 * huge) / (1.0 + dr * dr * 0.1));
  float ms = m * u_csB.z * (1.1 + 1.4 * (1.0 - abs(2.0 * big - 1.0)) + 0.9 * a) - 0.3;
#ifdef CS_LOW
  ms *= 0.85;
#else
  // towers settle around the massif (only there: a lower deck everywhere would
  // let every ray run further)
  h -= 0.7 * min(m * 2.5, 1.0) * tower * (0.9 + a * 1.1);
  if (m > 0.0) {   // crags: one ridged octave finer than the deck's broad swell
    float n = 1.0 - abs(2.0 * noiset((x + vec2(u_cell.xy & 3)) * 0.5, (u_cell.xy >> 2) * 2 + ivec2(140, 9)) - 1.0);
    ms += m * u_csB.z * 1.1 * n * n - 0.2 * m;
  }
#endif
  gMs = ms - h;
  return max(h, csCap(ms));
}
#endif

#if CS_STORY > 0 && CS_STORY < 4
${deck('deckH', 6, true)}
#else
${deck('deckH', 6, false)}
#endif
#if CS_STORY == 2 || CS_STORY == 3 || (CS_STORY == 1 && !defined(CS_LOW))
${deck('deckM', 3, true)}
${deck('deckS', 3, false)}
#else
${deck('deckM', 3, false)}
#define deckS deckM
#endif
${peak('peakAt')}
// The Upper Air Consulate's summit (local coords), flat-topped at gLm.z for the
// hut; analytic (lopsided, broad spurs), so its flanks stay clean at any range.
float lmAt(vec2 p) {
  if (gLm.z <= 0.0) return -1.0;
  vec2 d = p - gLm.xy;
  float r = length(d);
  if (r > 3.5) return -1.0;
  float sp = sin(d.x * 3.1 + gLm.z * 9.0) * sin(d.y * 2.7 + 1.0);
  float rr = r + dot(d, vec2(0.2, -0.1)) + (0.14 * sp + 0.1 * abs(sin(d.x * 4.7 - d.y * 3.3)) + 0.06 * abs(sin(d.x * 2.9 + d.y * 6.1))) * smoothstep(0.25, 1.0, r);
  float k = clamp(1.0 - (rr - 0.22) / 2.2, 0.0, 1.0);   // small level top for the building
  return gLm.z * k * sqrt(k) - 0.1;
}

float rockAt(vec2 q) { return max(peakAt(q), lmAt(q - u_frac.xy)); }
float seaM(vec2 p) { return max(deckM(p + u_frac.xy, 0.0, 3), rockAt(p + u_frac.xy)); }
float seaS(vec2 p) { return max(deckS(p + u_frac.xy, 0.0, 3), peakAt(p + u_frac.xy)); }

vec3 gFog;        // haze colour along this pixel's ray
vec3 seaFog(vec3 col, float t, float dens) {
  return mix(col, gFog, 1.0 - exp(-t * 0.03 * dens));
}

#if CS_STORY == 1
// Sea chapter: the sea and a coast far below, seen through a break in the deck
// (an analytic plane: no march; two noise reads, only for pixels in a break)
vec3 csSeaBelow(vec3 ro, vec3 rd, float dens, float sunPow, float focal) {
  float ts = (CS_SEA - ro.y) / rd.y;
  vec3 s = ro + rd * ts;
  // signed distance to the coast (> 0 land), anchored where the chapter began:
  // headlands and bays from a few waves along the chapter (no texture reads)
  float zc = s.z - u_csA.x;
  float cs = sign(u_csB.y) * (s.x + u_csA.z - u_csB.y - u_csC.w * zc) + 2.2 * sin(zc * 0.13 + u_csB.y) + 1.2 * sin(zc * 0.29 + s.x * 0.2);
  float foot = ts * 4.0 / (focal * u_resolution.y);
  float land = smoothstep(-foot, foot, cs);
  vec3 amb = mix(u_skyMid, u_skyTop, 0.4) * (0.3 + u_sky.z * 0.6);
  vec3 lsun = u_sunCol * sunPow * max(u_sun.y + 0.1, 0.0);
  // water: deep blue with a little sky, the sun's (or moon's) glitter path; green land
  vec2 lq = (s.xz + u_frac.xy) * 6.0;
  float lh = hashI2(u_cell.xy * 6 + ivec2(floor(lq)));
  float sg = max(dot(reflect(rd, vec3(0.0, 1.0, 0.0)), u_sun), 0.0);
  float gn = noiset(lq * 0.5, u_cell.xy * 3 + ivec2(5, 71));   // broken glitter up close, even further off
  vec3 sea = vec3(0.03, 0.09, 0.16) * (0.3 + u_sky.z * 1.2) + u_skyTop * 0.06
    + u_sunCol * sunPow * pow(sg, 40.0) * mix(0.6, 0.2 + 2.2 * gn * gn, smoothstep(0.1, 0.03, foot));
  vec3 g = mix(sea, mix(vec3(0.11, 0.16, 0.09), vec3(0.24, 0.23, 0.16), smoothstep(0.5, 4.0, cs)) * (amb + lsun), land);
  // surf along the shore; a few harbour lights after dark
  g = mix(g, amb * 1.4 + lsun, smoothstep(0.3 + foot, 0.0, abs(cs + 0.18)) * 0.75 * (1.0 - land));
  vec2 lo = fract(lq) - 0.35 - 0.3 * fract(vec2(lh * 7.31, lh * 13.17));
  float lr = max(0.08, foot * 2.5);
  g += vec3(3.0, 2.0, 1.1) * max(1.0 - dot(lo, lo) / (lr * lr), 0.0) * min(1.0, 0.02 / (lr * lr)) * step(0.8, lh)
    * land * smoothstep(1.0, 0.2, cs) * smoothstep(0.3, 1.0, u_sky.x);
  // the cooler, clearer air under the deck (dark after dark, so the lights show)
  float night = smoothstep(0.3, 1.0, u_sky.x);
  return mix(g, mix(gFog, u_skyMid, 0.45) * (1.0 - 0.6 * night), (1.0 - exp(-ts * 0.011 * dens)) * (1.0 - 0.35 * night));
}
#endif

// Signed distance to a convex quad (negative inside), for the wing silhouette
float quadSd(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) {
  vec2 e0 = b - a, e1 = c - b, e2 = d - c, e3 = a - d;
  float d0 = dot(p - a, normalize(vec2(-e0.y, e0.x)));
  float d1 = dot(p - b, normalize(vec2(-e1.y, e1.x)));
  float d2 = dot(p - c, normalize(vec2(-e2.y, e2.x)));
  float d3 = dot(p - d, normalize(vec2(-e3.y, e3.x)));
  return max(max(d0, d1), max(d2, d3));
}

float boxSd(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// This pixel in the camera-facing plane through S (world units); z = depth of S
vec2 billboard(vec3 S, vec3 ro, vec3 fw, vec3 rt, vec3 up, vec2 sp, float focal, out float z) {
  vec3 v = S - ro;
  z = dot(v, fw);
  return sp * z / focal - vec2(dot(v, rt), dot(v, up));
}

vec3 renderCloudSea(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.8, 1.2, smoothstep(0.5, 1.4, asp));
  bool lowP = u_pB.x > 0.5;
  int wx = int(u_pB.y + 0.5);
  float storm = wx == 1 ? 1.0 : 0.0;
  float mist = wx == 2 ? 1.0 : 0.0;
  float dens = (1.0 + u_rain * 0.7) * (1.0 + 0.6 * mist + 0.25 * storm) * (wx == 3 ? 0.8 : 1.0);
#if CS_STORY == 2
  dens *= 1.0 + 0.8 * u_csC.z;   // haze crossing a front
#endif
  gTower = u_pA.x * (1.0 + 0.35 * storm);

  vec3 ro = u_ro;
  vec3 fw = normalize(u_fw);
  // portrait: turn the view toward the sun so it is not cut off at the edge
  float yaw = atan(u_sun.x, u_sun.z) * 0.75 * (1.0 - smoothstep(0.7, 1.3, asp));
  fw.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw)) * fw.xz;
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);
  float sd = max(dot(rd, u_sun), 0.0);
  gFog = mix(u_horizon, u_skyMid * 1.15, 0.3) + u_sunCol * (pow(sd, 6.0) * 0.45 + pow(sd, 30.0) * 0.35) * mix(1.0, 0.3, u_sky.w);
#if CS_STORY == 4
  // a long flight's far-horizon dawn: a faint warm band low ahead, any time of day
  vec3 dawnC = mix(vec3(1.0, 0.5, 0.45), vec3(1.0, 0.75, 0.4), u_csC.y) * u_csC.x * mix(0.14, 0.5, u_sky.x)
    * exp(-abs(rd.y + 0.01) * 11.0) * smoothstep(-0.2, 0.95, rd.z);
  gFog += dawnC;
#elif CS_STORY == 1
  gHole = 0.0;
#endif

  // --- rare sights: this 64-cell stretch until it is behind us, then the next ---
  gLm = vec3(0.0);
  int evK = 0;                  // 1 balloon, 2 airliner, 3 consulate
  vec3 evP = vec3(0.0);         // balloon centre / (liner progress, lane z, side)
  int n64 = u_cell.y >> 6;
  float nearer = mix(0.55, 1.0, smoothstep(0.7, 1.3, asp));   // keep them in a phone's narrow view
  for (int j = 0; j < 2; j++) {
    int k = n64 + j;
    float relZ = float(k * 64 + 40 - u_cell.y) - u_frac.y;
    if (evK > 0 || relZ < -10.0 || hashI2(ivec2(k, 4127)) > 0.42) continue;   // most stretches are just cloud
    float kind = hashI2(ivec2(k, 977));
    float side = hashI2(ivec2(k, 31)) < 0.6 ? -1.0 : 1.0;
    float off = side * (3.5 + 3.5 * hashI2(ivec2(k, 5))) * nearer + tan(yaw) * 18.0 + 0.045 * relZ;
    if (kind < 0.36) {
      evK = 1;   // hot-air balloon drifting at eye level, well off the track
      evP = vec3(off, 2.35 + 0.8 * hashI2(ivec2(k, 6)) + 0.002 * relZ, relZ);
    } else if (kind < 0.7) {
      evK = 2;   // airliner crossing far ahead, high above
      evP = vec3((50.0 - relZ) / 48.0, relZ + 18.0, side);
    } else {
      evK = 3;   // the Upper Air Consulate: a lone summit with a lit window and a flag
      gLm = vec3(off, relZ, 2.75 + 0.3 * hashI2(ivec2(k, 10)));
    }
  }

  float maxH = max(0.55 + 0.76 * u_pA.w + 1.81 * gTower, max(u_pA.y > 0.5 ? 3.2 : 0.0, gLm.z));
#if CS_STORY == 2 || CS_STORY == 3
  maxH = max(maxH, CS_TOP);   // a front's wall, a range's massif
#endif

  float t = 0.05;
  float hit = -1.0;
  float pt = t;
  float pd = 1.0;
  int nSteps = lowP ? 40 : 60;
  float grow = lowP ? 0.016 : 0.009;
  // March, then refine the bracketed crossing by regula falsi in the same loop
  // (one seaM call site); a pinned crossing has no contour-like banding.
  int ref = 0;
  int nRef = lowP ? 1 : 2;
  float a0 = 0.0, a1 = 0.0, d0 = 0.0, d1 = 0.0;
  if (rd.y < 0.0 || ro.y < maxH) {
    for (int i = 0; i < 62; i++) {
      vec3 p = ro + rd * t;
      if (ref == 0) {
        if (rd.y > 0.0 && p.y > maxH) break;
        if (i >= nSteps) {
          if (rd.y < 0.0 || pd < 0.01 * t) hit = t;   // out of steps on a grazing ray
          break;
        }
      }
      float d = p.y - seaM(p.xz);
      if (ref > 0) {
        if (d < 0.0) { a1 = t; d1 = d; } else { a0 = t; d0 = d; }
        t = mix(a0, a1, d0 / (d0 - d1));
        if (ref++ >= nRef) { hit = t; break; }
        continue;
      }
      if (d < 0.0) {
        a0 = pt; d0 = pd; a1 = t; d1 = d;
        ref = 1;
        t = mix(a0, a1, d0 / (d0 - d1));
        continue;
      }
      pt = t;
      pd = d;
      t += d * 0.5 + grow * t + 0.006;
      if (t > C_TMAX) break;
    }
  }

  vec3 col;
  float moon = u_sky.w;
  float sunPow = mix(1.6, 0.6, moon) * smoothstep(-0.07, 0.04, u_sun.y);
#if CS_STORY == 2
  sunPow *= 1.0 - 0.3 * max(u_csB.w, 0.0) - 0.1 * min(u_csB.w, 0.0);   // the light under a front
#endif
  float calm = u_pB.w;
  // rain after dark: a distant storm cell glows dimly inside the towers
  float bolt = 0.0;
  if (storm > 0.5 && u_sky.x > 0.25 && calm > 0.5) {
    // at most one glow per 80 s window, half the windows, >= 40 s apart
    float win = floor(u_time / 80.0);
    float tt = u_time - win * 80.0 - 20.0 - 40.0 * hashI(int(win) * 7 + 3);
    bolt = step(hashI(int(win) * 13 + 1), 0.5) * smoothstep(0.0, 0.3, tt) * exp(-max(tt - 0.3, 0.0) * 1.4);
  }
  // the cell drifts past with the flight: one per 32-cell stretch, either side
#if CS_STORY == 1
  float seaA = 0.0;   // sea chapter: how far this pixel sees through a break in the deck
#endif
  int n32 = (u_cell.y >> 5) + 1;
  vec2 cellP = vec2(hashI(n32) < 0.5 ? -6.0 : 7.0, float(n32 * 32 - u_cell.y) - u_frac.y + 8.0);
  if (hit > 0.0) {
    vec3 p = ro + rd * hit;
    vec2 q = p.xz + u_frac.xy;
    // pixel footprint, stretched at grazing angles so fine billows fade, not alias
    float foot = hit * 1.3 / (focal * u_resolution.y) / clamp(-rd.y * 4.0, 0.55, 1.0);
    float e = max(foot * 2.4, 0.012);
    int nOct = lowP ? 4 : 6;
    // height, gradient taps and the coarse deck in one loop: one inlined copy
    // of each field function compiles far faster than four
    vec4 dkv;
    vec3 pkv;
    for (int i = 0; i < 4; i++) {
      vec2 o = i == 1 ? vec2(e, 0.0) : (i == 2 ? vec2(0.0, e) : vec2(0.0));
      dkv[i] = deckH(q + o, i == 3 ? 0.0 : foot, i == 3 ? 3 : nOct);
      if (i < 3) pkv[i] = rockAt(q + o);
    }
    float dk = dkv.x;
    float pk = pkv.x;
    bool rock = pk > dk;
#if CS_STORY == 3
    if (!rock && gMs > 0.0) { rock = true; pk = dk; pkv = dkv.xyz; }   // the massif, raised from the deck
#endif

    // soft shadow (the consulate summit casts none: smaller shader, same look)
    float sh = 1.0;
    if (hit < 30.0) {
      float st = 0.12;
      for (int i = 0; i < 3; i++) {
        if (i >= (lowP ? 2 : 3)) break;
        vec3 s = p + u_sun * st + vec3(0.0, 0.03, 0.0);
        sh = min(sh, clamp((s.y - seaS(s.xz)) * 5.0 / st + 0.5, 0.0, 1.0));
        st = st * (lowP ? 3.5 : 3.0) + 0.15;
      }
      sh = mix(sh, 1.0, smoothstep(22.0, 30.0, hit));
    }

    if (rock) {
      vec3 n = normalize(vec3(pk - pkv.y, e, pk - pkv.z));
      float dif = clamp(dot(n, u_sun), 0.0, 1.0) * sh;
#if CS_STORY == 3
      // range chapter on some codes: an ice field, snow far down the flanks, a cold blue cast
      float iceK = u_csC.w * csW(p.z);
      float snow = smoothstep(0.42, 0.75, n.y + (pk - dk) * 0.25 + 0.3 * iceK);
      vec3 alb = mix(vec3(0.2, 0.2, 0.24), mix(vec3(0.93, 0.95, 1.0), vec3(0.8, 0.9, 1.0), iceK), snow);
#else
      float snow = smoothstep(0.42, 0.75, n.y + (pk - dk) * 0.25);
      vec3 alb = mix(vec3(0.2, 0.2, 0.24), vec3(0.93, 0.95, 1.0), snow);
#endif
      vec3 lin = u_sunCol * dif * sunPow * 1.5 + mix(u_skyMid, u_skyTop, 0.4) * (0.5 + 0.5 * n.y) * (0.45 + u_sky.z * 0.8);
      col = alb * lin;
    } else {
      vec3 n = normalize(vec3(dk - dkv.y, e * 2.2, dk - dkv.z));
      // Clouds scatter rather than reflect: heavily wrapped diffuse, shade that
      // stays bright and sky-coloured, light bleeding through thin crests.
      float wrap = clamp((dot(n, u_sun) + 0.8) / 1.8, 0.0, 1.0);
      float crest = clamp((dk - dkv.w) * 4.0 + 0.5, 0.0, 1.0);
      float crease = mix(0.66, 1.06, crest);
      vec3 ambient = mix(u_skyTop * 1.35, u_skyMid * 1.3, 0.6) * (0.62 + u_sky.z * 0.7) * (1.0 - 0.14 * storm);
#if CS_STORY == 2
      ambient *= 1.0 - vec3(0.12, 0.08, 0.0) * max(u_csB.w, 0.0);   // cooler under a front
#endif
      vec3 sunLit = mix(u_sunCol, vec3(1.0), 0.3) * sunPow * 1.25;
      col = (ambient + sunLit * wrap * mix(0.4, 1.0, sh)) * crease;
      // afterglow: the horizon under the sun lights the deck even after sunset
      vec3 glowDir = normalize(vec3(u_sun.x, 0.3, u_sun.z));
      float glowWrap = clamp((dot(n, glowDir) + 0.6) / 1.6, 0.0, 1.0);
      col += u_horizon * glowWrap * crease * mix(0.75, 0.22, smoothstep(-0.05, 0.16, u_sun.y)) * (1.0 - 0.6 * moon);
      // silver linings, a touch livelier with the music's smoothed energy
      float rim = pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 2.0);
      col += u_sunCol * (rim * 0.5 + crest * 0.3) * (pow(sd, 3.0) * 0.8 + 0.06) * mix(sunPow, 0.6, 0.3) * (0.92 + 0.16 * u_energy);
      col += u_horizon * 0.1 * (1.0 - n.y) * u_sky.z;

      // sleeping cities glowing through gaps at night (a little brighter as the
      // arrangement builds)
      if (u_sky.x > 0.3) {
        ivec2 c4 = u_cell.xy >> 2;
        vec2 P = (q + vec2(u_cell.xy & 3)) * 0.25;
        float metro = smoothstep(0.64, 0.9, noiset(P * 2.0, c4 * 2 + ivec2(31, 190)));
        // one dot per small cell, widening but dimming with the footprint
        vec2 lq = q * 12.0;
        ivec2 lc = u_cell.xy * 12 + ivec2(floor(lq));
        vec2 lo = fract(lq) - 0.25 - 0.5 * vec2(hashI2(lc), hashI2(lc + ivec2(5, 9)));
        float lr = max(0.08, foot * 14.0);
        float streets = exp(-dot(lo, lo) / (lr * lr)) * min(1.0, 0.012 / (lr * lr)) * step(0.3, hashI2(lc + ivec2(3, 1)));
        float thin = smoothstep(0.85, 0.25, dk);
        col += vec3(1.0, 0.62, 0.3) * metro * thin * (0.04 + 3.0 * streets) * smoothstep(0.3, 1.0, u_sky.x)
          * (0.8 + 0.3 * u_intensity) * (wx == 3 ? 1.15 : 1.0);
      }
#if CS_STORY == 1
      // sea chapter: through the breaks, the sea and a coast far below
      seaA = smoothstep(0.3, 0.85, gHole) * smoothstep(0.02, 0.16, -rd.y);
#endif
    }
    col = seaFog(col, hit, dens);
    // the storm cell, lit from inside (a soft glow through the haze)
    if (bolt > 0.0) {
      vec2 dc = p.xz - cellP;
      col += vec3(0.6, 0.66, 0.9) * exp(-dot(dc, dc) * 0.03) * bolt * 0.4 * (0.6 + 0.4 * smoothstep(1.5, 0.3, p.y));
    }
    // mist: a low veil lying in the hollows of the deck
    col = mix(col, mix(u_horizon, u_skyMid * 1.2, 0.45) * (0.85 + 0.3 * u_sky.z), mist * 0.3 * (1.0 - smoothstep(0.2, 1.4, p.y)));
#if CS_STORY == 1
    if (seaA > 0.0) col = mix(col, csSeaBelow(ro, rd, dens * (1.0 + mist), sunPow, focal), seaA);
#endif
  } else {
    col = skyDome(rd, true, 0.0);
    float ci = cirrus(rd) * u_pA.z;
    vec3 ciCol = mix(u_skyMid * 1.2 + u_horizon * 0.3, u_sunCol, 0.3 + 0.6 * pow(sd, 5.0)) * (0.55 + u_sky.z * 0.7);
    col = mix(col, ciCol, ci * 0.55);
    col = mix(col, mix(u_horizon, u_skyMid * 1.15, 0.3), exp(-max(rd.y, 0.0) * 30.0 / (1.0 + mist)) * 0.55);
#if CS_STORY == 4
    col += dawnC * 0.8;
#endif
    if (bolt > 0.0) col += vec3(0.5, 0.55, 0.8) * bolt * 0.12 * exp(-max(rd.y, 0.0) * 25.0) * smoothstep(0.75, 0.97, dot(normalize(rd.xz), normalize(cellP)));
  }
  float tHit = hit > 0.0 ? hit : 1e5;

  vec3 lamb = mix(u_skyMid, u_skyTop, 0.3) * (0.6 + u_sky.z) + 0.08;   // ambient for small solids
  vec3 lsun = u_sunCol * sunPow;
  float rf = dot(rd, fw);
  // --- balloon: a teardrop envelope in an invented teal/cream/gold livery -------
  if (evK == 1) {
    float z;
    vec2 w = billboard(evP, ro, fw, rt, up, sp, focal, z);
    float pix = z / (focal * u_resolution.y);
    if (z > 0.5 && z / rf < tHit && abs(w.x) < 0.45 && abs(w.y + 0.12) < 0.52) {
      float R = 0.34;
      float hw = w.y > -0.1 ? sqrt(max(R * R - w.y * w.y, 0.0)) : mix(0.075, 0.325, smoothstep(-0.46, -0.1, w.y));
      float env = smoothstep(pix, -pix, w.y > -0.1 ? length(w) - R : max(abs(w.x) - hw, -0.46 - w.y));
      float nx = clamp(w.x / max(hw, 1e-3), -1.0, 1.0);
      vec3 nn = normalize(rt * nx + up * clamp(w.y / R, -0.6, 1.0) - fw * sqrt(1.0 - nx * nx));
      float g = fract(asin(nx) * 1.6 + 0.25);
      vec3 alb = mix(vec3(0.16, 0.5, 0.52), vec3(0.95, 0.9, 0.78), smoothstep(0.47, 0.53, g) - smoothstep(0.97, 1.0, g));
      alb = mix(alb, vec3(0.95, 0.72, 0.22), smoothstep(0.045, 0.03, abs(w.y + 0.02)));
      vec3 lit = alb * (lamb + lsun * clamp(dot(nn, u_sun) * 0.6 + 0.5, 0.0, 1.0));
      // basket and the ropes that hang it from the throat
      float bas = smoothstep(pix, -pix, boxSd(w + vec2(0.0, 0.565), vec2(0.055, 0.045)));
      float ry = clamp((-0.46 - w.y) / 0.06, 0.0, 1.0);
      bas = max(bas, smoothstep(pix * 1.2, 0.0, abs(abs(w.x) - mix(0.075, 0.05, ry))) * step(-0.52, w.y) * step(w.y, -0.46) * 0.7);
      float fade = smoothstep(50.0, 40.0, z);
      col = mix(col, seaFog(vec3(0.12, 0.09, 0.07) * (0.6 + u_sky.z), z, dens), bas * fade);
      col = mix(col, seaFog(lit, z, dens), env * fade);
    }
  }

  // --- airliner crossing far ahead: contrail by day, one steady light by night --
  if (evK == 2 && evP.x > -0.05 && evP.x < 1.2) {
    float Y = 5.6;
    float head = evP.z * (-30.0 + 60.0 * evP.x);
    vec3 w0 = ro - vec3(0.0, Y, evP.y);
    float bb = rd.x;
    float den = max(1.0 - bb * bb, 1e-4);
    float sc = (bb * w0.x - dot(rd, w0)) / den;
    float xl = (w0.x - bb * dot(rd, w0)) / den;
    float age = (head - xl) * evP.z;                    // > 0 behind the aircraft
    vec3 lp = vec3(clamp(xl, head - 26.0 * max(evP.z, 0.0), head + 26.0 * max(-evP.z, 0.0)), Y, evP.y);
    float tl = dot(lp - ro, rd);
    if (sc > 0.0 && tl < tHit) {
      float pix = tl / (focal * u_resolution.y);
      float dist = length(ro + rd * tl - lp);
      float wid = 0.05 + max(age, 0.0) * 0.012 + pix;
      float trail = exp(-dist * dist / (wid * wid)) * exp(-age * 0.08) * smoothstep(0.0, 1.5, age) * step(0.0, 26.0 - age);
      vec3 tcol = mix(vec3(1.0), u_sunCol, 0.35 + 0.4 * pow(sd, 3.0)) * (0.6 + u_sky.z * 0.75);
      float on = smoothstep(-0.05, 0.1, evP.x) * smoothstep(1.2, 0.95, evP.x);
      col = mix(col, seaFog(tcol, tl, 0.2), clamp(trail * (0.06 / wid + 0.6), 0.0, 0.8) * on * (1.0 - u_sky.x * 0.85));
      // a glint by day; by night the near wing-tip light, steady
      float dh = length(cross(vec3(head, Y, evP.y) - ro, rd)) / max(pix, 1e-4);
      vec3 navC = evP.z > 0.0 ? vec3(1.0, 0.3, 0.22) : vec3(0.3, 1.0, 0.45);
      col += mix(u_sunCol * 0.5, navC * 1.4, u_sky.x) * exp(-dh * dh * 0.35) * on;
    }
  }

  // --- the Upper Air Consulate: a hut on the summit, lit window, invented flag --
  if (evK == 3) {
    float z;
    vec2 w = billboard(vec3(gLm.x, gLm.z - 0.1, gLm.y), ro, fw, rt, up, sp, focal, z);
    float pix = z / (focal * u_resolution.y);
    if (z > 0.5 && abs(w.x) < 0.5 && w.y > -0.1 && w.y < 0.5 && (hit < 0.0 || hit * rf > z * 0.96)) {
      float hut = boxSd(w - vec2(0.0, 0.06), vec2(0.09, 0.06));
      float roof = max(boxSd(w - vec2(0.0, 0.15), vec2(0.11, 0.04)), abs(w.x) * 0.45 + w.y - 0.19);
      float body = min(hut, roof);
      float pole = boxSd(w - vec2(0.14, 0.2), vec2(pix * 0.45, 0.2));
      vec2 fq = w - vec2(0.205, 0.34 + sin(w.x * 30.0 - u_time * 1.3) * 0.008 * calm);
      float flag = boxSd(fq, vec2(0.065, 0.045));
      vec3 bc = mix(vec3(0.35, 0.22, 0.18), vec3(0.78, 0.77, 0.74), step(0.0, roof - hut)) * (lamb * 0.75 + lsun * 0.6);
      // one warm window, lit as the light goes
      float lamp = smoothstep(0.05, 0.6, u_sky.x);
      vec2 wl = w - vec2(-0.03, 0.055);
      bc = mix(bc, mix(vec3(0.25, 0.25, 0.3), vec3(1.6, 1.05, 0.5), lamp), smoothstep(pix, -pix, boxSd(wl, vec2(0.022, 0.02))));
      // invented flag: teal field, gold band, white disc
      vec3 fc = mix(vec3(0.1, 0.45, 0.48), vec3(0.95, 0.72, 0.22), step(abs(fq.y), 0.012));
      fc = mix(fc, vec3(0.95), smoothstep(pix, -pix, length(fq + vec2(0.03, -0.022)) - 0.012)) * (lamb * 0.75 + lsun * 0.6);
      float cF = smoothstep(pix, -pix, flag), cB = smoothstep(pix, -pix, body);
      vec3 ec = mix(mix(vec3(0.2, 0.2, 0.22) * (0.4 + u_sky.z), fc, cF), bc, cB);
      col = mix(col, seaFog(ec, z, dens), max(max(smoothstep(pix, -pix, pole), cF), cB) * smoothstep(50.0, 40.0, z));
      col += vec3(1.0, 0.7, 0.35) * lamp * 0.25 * exp(-dot(wl, wl) / (0.004 + pix * pix * 4.0)) * step(0.0, body);
    }
  }

  // --- sprint complete: a faint 22-degree halo round the sun or moon ------------
  if (u_pB.z > 0.0) {
    float x = acos(clamp(dot(rd, u_sun), -1.0, 1.0)) - 0.384;
    float ring = exp(-x * x / 0.00018) + 0.35 * exp(-x * x / 0.0016) * step(0.0, x);
    vec3 hc = mix(vec3(1.0, 0.55, 0.35), vec3(0.85, 0.92, 1.0), smoothstep(-0.008, 0.02, x));
    col += hc * ring * u_pB.z * mix(0.22, 0.12, moon) * smoothstep(-0.05, 0.05, u_sun.y + 0.04)
      * mix(u_sunCol, vec3(1.0), 0.4) * (hit > 0.0 ? 0.6 : 1.0);
  }

  // --- window-seat wing ------------------------------------------------------
  // A right-hand window seat behind the wing, looking a little forward. The wing reaches out
  // sideways from the fuselage (beyond the lower left) to the right edge, swept back, its leading edge
  // facing the way we fly; the flight itself heads into the distance just left of centre.
  float ws = clamp(asp / 1.5, 0.45, 1.0);
  // portrait: raise the wing above the dock
  float lift = 0.13 * (1.0 - smoothstep(0.75, 1.2, asp));
  vec2 wq = vec2((asp * 0.5 - sp.x) / ws, (uv.y - lift) / ws);   // x: distance from the right edge
  float bob = sin(u_time * 0.31) * 0.004 + sin(u_time * 0.73 + 1.0) * 0.002;
  wq.y -= bob * (1.1 - wq.x);                                       // the tip flexes most
  // tip (right) to root (toward the middle), clockwise: tip trailing, tip leading, root leading, root trailing
  float wingD = quadSd(wq, vec2(0.1, 0.215), vec2(0.065, 0.26), vec2(1.9, 0.33), vec2(1.9, -0.3));
  // a winglet at the tip, canted up and out
  float finD = quadSd(wq, vec2(0.065, 0.26), vec2(0.045, 0.35), vec2(0.062, 0.352), vec2(0.13, 0.2625));
  float aa = 1.5 / (u_resolution.y * ws);
  float wing = max(smoothstep(aa, -aa, wingD), smoothstep(aa, -aa, finD));
  if (wing > 0.0) {
    float span = clamp((wq.x - 0.065) / (1.9 - 0.065), 0.0, 1.0);       // 0 at the tip, 1 at the root (past the left edge)
    float lead = mix(0.26, 0.33, span), trail = mix(0.215, -0.3, span);
    float chord = clamp((wq.y - trail) / max(lead - trail, 0.01), 0.0, 1.0); // 0 trailing edge, 1 leading edge
    vec3 metal = mix(u_skyTop * 0.9, u_skyMid * 1.3, 0.35 + 0.4 * chord) * (0.55 + u_sky.z * 0.8);
    metal = mix(vec3(dot(metal, vec3(0.3, 0.55, 0.15))), metal, 0.55);
    metal += u_sunCol * pow(chord, 6.0) * 0.5 * sunPow;                 // leading-edge glint
    metal *= 0.94 + 0.06 * step(0.5, fract(span * 7.0)) * step(chord, 0.3); // flap seams along the trailing edge
    col = mix(col, metal * 1.0, wing * 0.96);
  }
  // steady green navigation light on the right wing tip (no strobe)
  float tipD = length(wq - vec2(0.06, 0.26));
  col += vec3(0.35, 1.0, 0.55) * (exp(-tipD * tipD * 9000.0) * 0.6 + exp(-tipD * tipD * 2500.0) * 0.025) * (0.25 + 0.5 * u_sky.x);

  col *= 1.45;
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 1.12);
  return col;
}
`;
