import { SKY3D } from './sky3d';

/**
 * WORLD 6 — ABOVE THE WEATHER
 * The window seat on a long-haul flight: an endless sea of cloud tops marched
 * as a billowed heightfield, towers building on either side of the track,
 * (for some cable codes) snow peaks breaking through, a thin cirrus deck
 * overhead, and at night the warm glow of sleeping cities under the overcast.
 *
 *   u_pA = (tower strength, peaks 0/1, cirrus amount, billow scale)
 *   u_cell.xy + u_frac.xy = (lateral lane, forward travel)
 *   u_ro / u_fw / u_sun = camera position, forward vector, light direction
 */

const deck = (name: string, octaves: number): string => `
float ${name}(vec2 x, float foot) {
  // large-scale structure at 1/4 and 1/16 scale (exact integer cell split)
  ivec2 c4 = u_cell.xy >> 2;
  vec2 P4 = (x + vec2(u_cell.xy & 3)) * 0.25;
  ivec2 c16 = u_cell.xy >> 4;
  vec2 P16 = (x + vec2(u_cell.xy & 15)) * 0.0625;
  float big = noiset(P4, c4 + ivec2(11, 97));
  float huge = noiset(P16, c16 + ivec2(203, 41));
  float away = smoothstep(1.2, 5.0, abs(x.x - u_frac.x));
  float tower = smoothstep(0.5, 0.92, huge * 0.62 + big * 0.5) * u_pA.x * away;

  float a = 0.0;
  float b = 0.5;
  float f = 1.0;
  ivec2 o = u_cell.xy + ivec2(7, 3);
  vec2 q = x;
  for (int i = 0; i < ${octaves}; i++) {
    float w = 1.0 - smoothstep(0.18, 0.5, f * foot);
    if (w <= 0.0) break;
    float n = noiset(q, o);
    float s = abs(2.0 * n - 1.0);
    a += w * b * s * (2.0 - s);            // cauliflower: round tops, tight creases
    b *= 0.45;
    f *= 2.236;
    q = OCT * q;
    o = octCell(o);
  }
  return 0.5 * big + a * (0.42 + 0.5 * big) * u_pA.w + tower * (0.9 + a * 1.1);
}
`;

export const CLOUD_SEA = `
${SKY3D}
const float C_TMAX = 46.0;
${deck('deckM', 3)}
${deck('deckH', 6)}

// Sparse peaks standing proud of the overcast (only for some cable codes)
float peakAt(vec2 x) {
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

float seaM(vec2 p) { return max(deckM(p + u_frac.xy, 0.0), peakAt(p + u_frac.xy)); }

vec3 seaFog(vec3 col, vec3 rd, float t) {
  float sd = max(dot(rd, u_sun), 0.0);
  vec3 fogCol = mix(u_horizon, u_skyMid * 1.15, 0.3);
  fogCol += u_sunCol * (pow(sd, 6.0) * 0.45 + pow(sd, 30.0) * 0.35) * mix(1.0, 0.3, u_sky.w);
  float f = 1.0 - exp(-t * 0.03 * (1.0 + u_rain * 0.7));
  return mix(col, fogCol, f);
}

// Signed distance to a convex quad (negative inside), for the wing silhouette
float quadSd(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) {
  vec2 e0 = b - a, e1 = c - b, e2 = d - c, e3 = a - d;
  float d0 = dot(p - a, normalize(vec2(-e0.y, e0.x)));
  float d1 = dot(p - b, normalize(vec2(-e1.y, e1.x)));
  float d2 = dot(p - c, normalize(vec2(-e2.y, e2.x)));
  float d3 = dot(p - d, normalize(vec2(-e3.y, e3.x)));
  return max(max(d0, d1), max(d2, d3));
}

vec3 renderCloudSea(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.8, 1.2, smoothstep(0.5, 1.4, asp));

  vec3 ro = u_ro;
  vec3 fw = normalize(u_fw);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);

  float maxH = 0.5 + 1.0 * u_pA.w + u_pA.x * 2.2 + (u_pA.y > 0.5 ? 2.6 : 0.0);

  float t = 0.05;
  float hit = -1.0;
  float pt = t;
  float pd = 1.0;
  if (rd.y < 0.0 || ro.y < maxH) {
    bool escaped = false;
    for (int i = 0; i < 60; i++) {
      vec3 p = ro + rd * t;
      if (rd.y > 0.0 && p.y > maxH) { escaped = true; break; }
      float d = p.y - seaM(p.xz);
      if (d < 0.0015 * t) {
        hit = mix(pt, t, clamp(pd / max(pd - d, 1e-4), 0.0, 1.0));
        break;
      }
      pt = t;
      pd = d;
      t += d * 0.5 + 0.008 * t + 0.006;
      if (t > C_TMAX) { escaped = true; break; }
    }
    if (hit < 0.0 && !escaped && (rd.y < 0.0 || pd < 0.01 * t)) hit = t;
  }

  vec3 col;
  float moon = u_sky.w;
  float sunPow = mix(1.6, 0.6, moon) * smoothstep(-0.07, 0.04, u_sun.y);
  if (hit > 0.0) {
    vec3 p = ro + rd * hit;
    vec2 q = p.xz + u_frac.xy;
    float foot = hit * 1.3 / (focal * u_resolution.y);
    float e = max(foot * 2.4, 0.012);
    float dk = deckH(q, foot);
    float pk = peakAt(q);
    bool rock = pk > dk;

    float sh = 1.0;
    float st = 0.12;
    for (int i = 0; i < 4; i++) {
      vec3 s = p + u_sun * st + vec3(0.0, 0.03, 0.0);
      float d = s.y - seaM(s.xz);
      sh = min(sh, clamp(d * 5.0 / st + 0.5, 0.0, 1.0));
      st = st * 2.3 + 0.15;
    }
    float sd = max(dot(rd, u_sun), 0.0);

    if (rock) {
      float hx = peakAt(q + vec2(e, 0.0));
      float hz = peakAt(q + vec2(0.0, e));
      vec3 n = normalize(vec3(pk - hx, e, pk - hz));
      float dif = clamp(dot(n, u_sun), 0.0, 1.0) * sh;
      float snow = smoothstep(0.42, 0.75, n.y + (pk - dk) * 0.25);
      vec3 alb = mix(vec3(0.2, 0.2, 0.24), vec3(0.93, 0.95, 1.0), snow);
      vec3 lin = u_sunCol * dif * sunPow * 1.5 + mix(u_skyMid, u_skyTop, 0.4) * (0.5 + 0.5 * n.y) * (0.45 + u_sky.z * 0.8);
      col = alb * lin;
    } else {
      float hx = deckH(q + vec2(e, 0.0), foot);
      float hz = deckH(q + vec2(0.0, e), foot);
      vec3 n = normalize(vec3(dk - hx, e * 2.2, dk - hz));
      // Clouds scatter rather than reflect: heavily wrapped diffuse, shade that
      // stays bright and sky-coloured, light bleeding through thin crests.
      float wrap = clamp((dot(n, u_sun) + 0.8) / 1.8, 0.0, 1.0);
      float crest = clamp((dk - deckM(q, 0.0)) * 4.0 + 0.5, 0.0, 1.0);
      float crease = mix(0.66, 1.06, crest);
      vec3 ambient = mix(u_skyTop * 1.35, u_skyMid * 1.3, 0.6) * (0.62 + u_sky.z * 0.7);
      vec3 sunLit = mix(u_sunCol, vec3(1.0), 0.3) * sunPow * 1.25;
      col = (ambient + sunLit * wrap * mix(0.4, 1.0, sh)) * crease;
      // afterglow: the horizon under the sun lights the deck even after sunset
      vec3 glowDir = normalize(vec3(u_sun.x, 0.3, u_sun.z));
      float glowWrap = clamp((dot(n, glowDir) + 0.6) / 1.6, 0.0, 1.0);
      col += u_horizon * glowWrap * crease * mix(0.75, 0.22, smoothstep(-0.05, 0.16, u_sun.y)) * (1.0 - 0.6 * moon);
      // translucent crests and silver linings toward the light
      float rim = pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 2.0);
      col += u_sunCol * (rim * 0.55 + crest * 0.3) * (pow(sd, 3.0) * 0.8 + 0.06) * mix(sunPow, 0.6, 0.3);
      col += u_horizon * 0.1 * (1.0 - n.y) * u_sky.z;

      // sleeping cities glowing up through the overcast at night
      if (u_sky.x > 0.3) {
        ivec2 c4 = u_cell.xy >> 2;
        vec2 P = (q + vec2(u_cell.xy & 3)) * 0.25;
        float metro = smoothstep(0.64, 0.9, noiset(P * 2.0, c4 * 2 + ivec2(31, 190)));
        float streets = noiset(q * 4.0, u_cell.xy * 4 + ivec2(9, 9));
        float thin = smoothstep(0.75, 0.2, dk);
        col += vec3(1.0, 0.62, 0.3) * metro * thin * (0.35 + 0.65 * streets) * smoothstep(0.3, 1.0, u_sky.x) * 0.9;
      }
    }
    col = seaFog(col, rd, hit);
  } else {
    col = skyDome(rd, true, 0.0);
    float ci = cirrus(rd) * u_pA.z;
    float sd = max(dot(rd, u_sun), 0.0);
    vec3 ciCol = mix(u_skyMid * 1.2 + u_horizon * 0.3, u_sunCol, 0.3 + 0.6 * pow(sd, 5.0)) * (0.55 + u_sky.z * 0.7);
    col = mix(col, ciCol, ci * 0.55);
    col = mix(col, mix(u_horizon, u_skyMid * 1.15, 0.3), exp(-max(rd.y, 0.0) * 30.0) * 0.55);
  }

  // --- window-seat wing ------------------------------------------------------
  float ws = clamp(asp / 1.5, 0.45, 1.0);
  vec2 wq = vec2((asp * 0.5 - sp.x) / ws, uv.y / ws);   // x: distance from the right edge
  float bob = sin(u_time * 0.31) * 0.004 + sin(u_time * 0.73 + 1.0) * 0.002;
  wq.y -= bob * wq.x;
  float wingD = quadSd(wq, vec2(-0.05, 0.085), vec2(-0.05, 0.3), vec2(0.86, 0.405), vec2(0.9, 0.375));
  float finD = quadSd(wq, vec2(0.84, 0.4), vec2(0.905, 0.5), vec2(0.925, 0.5), vec2(0.9, 0.372));
  float aa = 1.5 / (u_resolution.y * ws);
  float wing = max(smoothstep(aa, -aa, wingD), smoothstep(aa, -aa, finD));
  if (wing > 0.0) {
    float span = clamp(wq.x / 0.9, 0.0, 1.0);
    float chord = clamp((wq.y - mix(0.085, 0.375, span)) / mix(0.215, 0.03, span), 0.0, 1.0);
    vec3 metal = mix(u_skyTop * 0.9, u_skyMid * 1.3, 0.35 + 0.4 * chord) * (0.55 + u_sky.z * 0.8);
    metal = mix(vec3(dot(metal, vec3(0.3, 0.55, 0.15))), metal, 0.55);
    metal += u_sunCol * pow(chord, 6.0) * 0.5 * sunPow;                 // leading-edge glint
    metal *= 0.88 + 0.12 * step(0.5, fract(span * 9.0)) * step(chord, 0.3); // flap seams
    col = mix(col, metal * 1.0, wing * 0.96);
    // wing-tip strobe (steady glow under reduced motion, where u_time is frozen)
    float blink = smoothstep(0.94, 1.0, sin(u_time * 4.2)) * 0.9 + 0.1;
    float tipD = length((wq - vec2(0.905, 0.5)) * vec2(1.0, 1.0));
    col += vec3(1.0, 0.35, 0.3) * exp(-tipD * tipD * 2600.0) * (0.5 + 2.5 * blink) * (0.35 + 0.65 * u_sky.x);
  }

  col *= 1.45;
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 1.12);
  return col;
}
`;
