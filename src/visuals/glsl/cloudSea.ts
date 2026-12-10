import { SKY3D } from './sky3d';

/**
 * WORLD 6 — ABOVE THE WEATHER
 * The window seat on a long-haul flight: an endless sea of cloud tops marched
 * as a billowed heightfield, towers building on either side of the track,
 * (for some cable codes) snow peaks breaking through, a thin cirrus deck
 * overhead, and at night the warm glow of sleeping cities under the overcast.
 *
 *   u_pA = (tower strength, peaks 0/1, cirrus amount, billow scale)
 *   u_pB = (low power 0/1, weather 0 clear 1 rain 2 mist 3 starlight,
 *           sprint-complete halo 0..1, motion 1 / reduced-motion 0)
 *   u_cell.xy + u_frac.xy = (lateral lane, forward travel)
 *   u_ro / u_fw / u_sun = camera position, forward vector, light direction
 *
 * Rare sights are anchored to the distance flown (one candidate per 64 cells,
 * roughly every five minutes), hashed from the cable code, so they are found
 * rather than scheduled and freeze with the flight under reduced motion:
 * a hot-air balloon, an airliner crossing far ahead (contrail by day, steady
 * navigation lights by night) and the lone summit of the Upper Air Consulate.
 */

const deck = (name: string, octaves: number): string => `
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
  return 0.5 * big + a * (0.42 + 0.5 * big) * u_pA.w + tower * (0.9 + a * 1.1);
}
`;

export const CLOUD_SEA = `
${SKY3D}
const float C_TMAX = 46.0;
float gTower;     // tower strength (storms build taller towers)
vec3 gLm;         // landmark summit: local xz, w = height (0 = none)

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

// The lone summit of the Upper Air Consulate (local coordinates); its tip is
// exactly gLm.z high so the little building can sit on it.
float lmAt(vec2 p) {
  if (gLm.z <= 0.0) return -1.0;
  vec2 d = p - gLm.xy;
  float r = length(d);
  if (r > 2.4) return -1.0;
  vec2 g = p + u_frac.xy;
  float ridge = abs(noiset(g * 3.0, u_cell.xy * 3 + ivec2(51, 13)) - 0.5) * 1.3;
  float k = max(1.0 - max(r - 0.22, 0.0) / 2.18, 0.0);   // small level top for the building
  return gLm.z * k * sqrt(k) * (1.0 - ridge * 0.9 * smoothstep(0.3, 0.9, r)) - 0.1;
}

float rockAt(vec2 q) { return max(peakAt(q), lmAt(q - u_frac.xy)); }
float seaM(vec2 p) { return max(deckM(p + u_frac.xy, 0.0, 3), rockAt(p + u_frac.xy)); }
// shadow probes skip the (rare) consulate summit: smaller shader, same look
float seaS(vec2 p) { return max(deckM(p + u_frac.xy, 0.0, 3), peakAt(p + u_frac.xy)); }

vec3 gFog;        // haze colour along this pixel's ray
vec3 seaFog(vec3 col, float t, float dens) {
  return mix(col, gFog, 1.0 - exp(-t * 0.03 * dens));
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

float boxSd(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

vec3 renderCloudSea(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.8, 1.2, smoothstep(0.5, 1.4, asp));
  bool lowP = u_pB.x > 0.5;
  int wx = int(u_pB.y + 0.5);
  float storm = wx == 1 ? 1.0 : 0.0;
  float mist = wx == 2 ? 1.0 : 0.0;
  float dens = (1.0 + u_rain * 0.7) * (1.0 + 0.6 * mist + 0.25 * storm) * (wx == 3 ? 0.8 : 1.0);
  gTower = u_pA.x * (1.0 + 0.35 * storm);

  vec3 ro = u_ro;
  vec3 fw = normalize(u_fw);
  // Portrait screens are narrow: turn the window a little toward the sun so it
  // is not lost (or cut in half) at the edge.
  float yaw = atan(u_sun.x, u_sun.z) * 0.75 * (1.0 - smoothstep(0.7, 1.3, asp));
  fw.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw)) * fw.xz;
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);
  float sd = max(dot(rd, u_sun), 0.0);
  gFog = mix(u_horizon, u_skyMid * 1.15, 0.3) + u_sunCol * (pow(sd, 6.0) * 0.45 + pow(sd, 30.0) * 0.35) * mix(1.0, 0.3, u_sky.w);

  // --- rare sights, anchored to the distance flown -----------------------------
  // Candidate stretches k (64 cells each): the one we are in and the next.
  gLm = vec3(0.0);
  vec4 balloon = vec4(0.0);     // xyz local centre, w = on
  vec4 liner = vec4(0.0);       // x = progress 0..1, y = lane z, z = side, w = on
  int n64 = u_cell.y >> 6;
  float nearer = mix(0.55, 1.0, smoothstep(0.7, 1.3, asp));   // keep them in a phone's narrow view
  for (int j = 0; j < 2; j++) {
    int k = n64 + j;
    float h = hashI2(ivec2(k, 4127));
    if (h > 0.42) continue;                         // most stretches are just cloud
    float kind = hashI2(ivec2(k, 977));
    float side = hashI2(ivec2(k, 31)) < 0.6 ? -1.0 : 1.0;
    if (nearer < 0.99) side = u_sun.x < 0.0 ? -1.0 : 1.0;   // portrait: the side the view leans to
    float relZ = float(k * 64 + 40 - u_cell.y) - u_frac.y;
    if (kind < 0.36) {
      // hot-air balloon drifting at eye level, well off the track
      float off = side * (3.5 + 4.0 * hashI2(ivec2(k, 5))) * nearer;
      balloon = vec4(off + 0.045 * relZ, 2.35 + 0.8 * hashI2(ivec2(k, 6)) + 0.002 * relZ, relZ, 1.0);
    } else if (kind < 0.7) {
      // airliner crossing far ahead, high above
      liner = vec4(clamp((60.0 - relZ) / 52.0, -0.2, 1.4), relZ + 18.0, side, 1.0);
    } else {
      // the Upper Air Consulate: a lone summit with a lit window and a flag
      float off = side * (4.0 + 3.0 * hashI2(ivec2(k, 9))) * nearer;
      gLm = vec3(off + 0.045 * relZ, relZ, 2.75 + 0.3 * hashI2(ivec2(k, 10)));
    }
  }

  float maxH = max(0.55 + 0.76 * u_pA.w + 1.81 * gTower, max(u_pA.y > 0.5 ? 3.2 : 0.0, gLm.z));

  float t = 0.05;
  float hit = -1.0;
  float pt = t;
  float pd = 1.0;
  int nSteps = lowP ? 40 : 60;
  float grow = lowP ? 0.016 : 0.009;
  // One loop marches and, once the surface is bracketed, refines it by regula
  // falsi (one seaM call site keeps the shader small); pinning the crossing
  // stops the hit jumping in contour-like bands from pixel to pixel.
  int ref = 0;
  int nRef = lowP ? 1 : 2;
  float a0 = 0.0, a1 = 0.0, d0 = 0.0, d1 = 0.0;
  if (rd.y < 0.0 || ro.y < maxH) {
    bool escaped = false;
    for (int i = 0; i < 62; i++) {
      vec3 p = ro + rd * t;
      if (ref == 0) {
        if (i >= nSteps) break;
        if (rd.y > 0.0 && p.y > maxH) { escaped = true; break; }
      }
      float d = p.y - seaM(p.xz);
      if (ref > 0) {
        if (d < 0.0) { a1 = t; d1 = d; } else { a0 = t; d0 = d; }
        if (ref++ >= nRef) break;
        t = mix(a0, a1, d0 / (d0 - d1));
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
      if (t > C_TMAX) { escaped = true; break; }
    }
    if (ref > 0) hit = mix(a0, a1, d0 / (d0 - d1));
    else if (!escaped && (rd.y < 0.0 || pd < 0.01 * t)) hit = t;
  }

  vec3 col;
  float moon = u_sky.w;
  float sunPow = mix(1.6, 0.6, moon) * smoothstep(-0.07, 0.04, u_sun.y);
  float calm = u_pB.w;
  // distant storm cell under the deck (rain weather, after dark): a rare, slow,
  // dim glow inside the towers — never a flash across the screen
  float bolt = 0.0;
  if (storm > 0.5 && u_sky.x > 0.25 && calm > 0.5) {
    float win = floor(u_time / 20.0);
    float tt = u_time - win * 20.0 - 3.0 - 12.0 * hashI(int(win) * 7 + 3);
    bolt = step(hashI(int(win) * 13 + 1), 0.55) * smoothstep(0.0, 0.3, tt) * exp(-max(tt - 0.3, 0.0) * 1.4);
  }
  // the cell drifts past with the flight: one per 32-cell stretch, either side
  int n32 = (u_cell.y >> 5) + 1;
  vec2 cellP = vec2(hashI(n32) < 0.5 ? -6.0 : 7.0, float(n32 * 32 - u_cell.y) - u_frac.y + 8.0);
  if (hit > 0.0) {
    vec3 p = ro + rd * hit;
    vec2 q = p.xz + u_frac.xy;
    // pixel footprint on the surface, stretched at grazing angles so the finest
    // billows fade out instead of combing into hairs along the crests
    float foot = hit * 1.3 / (focal * u_resolution.y) / clamp(-rd.y * 4.0, 0.55, 1.0);
    float e = max(foot * 2.4, 0.012);
    int nOct = lowP ? 4 : 6;
    float dk = deckH(q, foot, nOct);
    float pk = rockAt(q);
    bool rock = pk > dk;

    float sh = 1.0;
    if (hit < 30.0) {
      float st = 0.12;
      int nSh = lowP ? 2 : 3;
      for (int i = 0; i < 3; i++) {
        if (i >= nSh) break;
        vec3 s = p + u_sun * st + vec3(0.0, 0.03, 0.0);
        float d = s.y - seaS(s.xz);
        sh = min(sh, clamp(d * 5.0 / st + 0.5, 0.0, 1.0));
        st = st * (lowP ? 3.5 : 3.0) + 0.15;
      }
      sh = mix(sh, 1.0, smoothstep(22.0, 30.0, hit));
    }

    if (rock) {
      float hx = rockAt(q + vec2(e, 0.0));
      float hz = rockAt(q + vec2(0.0, e));
      vec3 n = normalize(vec3(pk - hx, e, pk - hz));
      float dif = clamp(dot(n, u_sun), 0.0, 1.0) * sh;
      float snow = smoothstep(0.42, 0.75, n.y + (pk - dk) * 0.25);
      vec3 alb = mix(vec3(0.2, 0.2, 0.24), vec3(0.93, 0.95, 1.0), snow);
      vec3 lin = u_sunCol * dif * sunPow * 1.5 + mix(u_skyMid, u_skyTop, 0.4) * (0.5 + 0.5 * n.y) * (0.45 + u_sky.z * 0.8);
      col = alb * lin;
    } else {
      float hx = deckH(q + vec2(e, 0.0), foot, nOct);
      float hz = deckH(q + vec2(0.0, e), foot, nOct);
      vec3 n = normalize(vec3(dk - hx, e * 2.2, dk - hz));
      // Clouds scatter rather than reflect: heavily wrapped diffuse, shade that
      // stays bright and sky-coloured, light bleeding through thin crests.
      float wrap = clamp((dot(n, u_sun) + 0.8) / 1.8, 0.0, 1.0);
      float crest = clamp((dk - deckM(q, 0.0, 3)) * 4.0 + 0.5, 0.0, 1.0);
      float crease = mix(0.66, 1.06, crest);
      vec3 ambient = mix(u_skyTop * 1.35, u_skyMid * 1.3, 0.6) * (0.62 + u_sky.z * 0.7) * (1.0 - 0.14 * storm);
      vec3 sunLit = mix(u_sunCol, vec3(1.0), 0.3) * sunPow * 1.25;
      col = (ambient + sunLit * wrap * mix(0.4, 1.0, sh)) * crease;
      // afterglow: the horizon under the sun lights the deck even after sunset
      vec3 glowDir = normalize(vec3(u_sun.x, 0.3, u_sun.z));
      float glowWrap = clamp((dot(n, glowDir) + 0.6) / 1.6, 0.0, 1.0);
      col += u_horizon * glowWrap * crease * mix(0.75, 0.22, smoothstep(-0.05, 0.16, u_sun.y)) * (1.0 - 0.6 * moon);
      // translucent crests and silver linings toward the light (a touch livelier
      // when the music is fuller; smoothed energy, so it never pulses)
      float rim = pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 2.0);
      col += u_sunCol * (rim * 0.5 + crest * 0.3) * (pow(sd, 3.0) * 0.8 + 0.06) * mix(sunPow, 0.6, 0.3) * (0.92 + 0.16 * u_energy);
      col += u_horizon * 0.1 * (1.0 - n.y) * u_sky.z;

      // sleeping cities glowing up through the overcast at night; they brighten
      // a little as the arrangement builds
      if (u_sky.x > 0.3) {
        ivec2 c4 = u_cell.xy >> 2;
        vec2 P = (q + vec2(u_cell.xy & 3)) * 0.25;
        float metro = smoothstep(0.64, 0.9, noiset(P * 2.0, c4 * 2 + ivec2(31, 190)));
        float streets = smoothstep(0.5, 0.9, noiset(q * 8.0, u_cell.xy * 8 + ivec2(9, 9)));
        float thin = smoothstep(0.75, 0.2, dk);
        col += vec3(1.0, 0.62, 0.3) * metro * thin * (0.12 + 0.6 * streets) * smoothstep(0.3, 1.0, u_sky.x)
          * (0.8 + 0.3 * u_intensity) * (wx == 3 ? 1.15 : 1.0);
      }
    }
    col = seaFog(col, hit, dens);
    // the storm cell, lit from inside (a soft glow through the haze)
    if (bolt > 0.0) {
      vec2 dc = p.xz - cellP;
      col += vec3(0.6, 0.66, 0.9) * exp(-dot(dc, dc) * 0.03) * bolt * 0.4 * (0.6 + 0.4 * smoothstep(1.5, 0.3, p.y));
    }
    // mist: a low veil lying in the hollows of the deck
    col = mix(col, mix(u_horizon, u_skyMid * 1.2, 0.45) * (0.85 + 0.3 * u_sky.z), mist * 0.3 * (1.0 - smoothstep(0.2, 1.4, p.y)));
  } else {
    col = skyDome(rd, true, 0.0);
    float ci = cirrus(rd) * u_pA.z;
    vec3 ciCol = mix(u_skyMid * 1.2 + u_horizon * 0.3, u_sunCol, 0.3 + 0.6 * pow(sd, 5.0)) * (0.55 + u_sky.z * 0.7);
    col = mix(col, ciCol, ci * 0.55);
    col = mix(col, mix(u_horizon, u_skyMid * 1.15, 0.3), exp(-max(rd.y, 0.0) * 30.0 / (1.0 + mist)) * 0.55);
    if (bolt > 0.0) col += vec3(0.5, 0.55, 0.8) * bolt * 0.12 * exp(-max(rd.y, 0.0) * 25.0) * smoothstep(0.75, 0.97, dot(normalize(rd.xz), normalize(cellP)));
  }
  float tHit = hit > 0.0 ? hit : 1e5;

  // --- balloon: striped envelope in an invented livery, tiny basket -------------
  if (balloon.w > 0.0 && balloon.z > 0.5) {
    vec3 c = balloon.xyz;
    vec3 v = c - ro;
    float tc = dot(v, rd);
    if (tc > 0.0 && tc < tHit) {
      float pix = tc / (focal * u_resolution.y);
      float b = length(v - rd * tc);
      float R = 0.34;
      float env = smoothstep(R + pix, R - pix, b);
      vec3 bk = c + vec3(0.0, -0.5, 0.0);
      float tb = dot(bk - ro, rd);
      float bas = smoothstep(0.06 + pix, 0.06 - pix * 0.5, length(bk - ro - rd * tb));
      float ropes = smoothstep(pix * 1.2, 0.0, abs(length((ro + rd * tc - c).xz) - 0.08 * (1.0 - clamp(((ro + rd * tc).y - c.y + 0.45) / 0.25, 0.0, 1.0)))) * step(abs((ro + rd * tc).y - c.y + 0.37), 0.1);
      if (env + bas + ropes > 0.0) {
        vec3 hp = ro + rd * (tc - sqrt(max(R * R - b * b, 0.0)));
        vec3 nn = normalize(hp - c);
        float gore = step(0.5, fract(atan(nn.x, nn.z) * 1.27 + 0.25));
        vec3 alb = mix(vec3(0.16, 0.5, 0.52), vec3(0.95, 0.9, 0.78), gore);
        alb = mix(alb, vec3(0.92, 0.7, 0.25), smoothstep(0.03, 0.0, abs(nn.y - 0.05)));
        vec3 lit = alb * (mix(u_skyMid, u_skyTop, 0.3) * (0.6 + u_sky.z) + u_sunCol * sunPow * clamp(dot(nn, u_sun) * 0.6 + 0.5, 0.0, 1.0));
        lit = seaFog(lit, tc, dens);
        col = mix(col, seaFog(vec3(0.12, 0.09, 0.07) * (0.6 + u_sky.z), tc, dens), clamp(bas + ropes * 0.6, 0.0, 1.0));
        col = mix(col, lit, env);
      }
    }
  }

  // --- airliner crossing far ahead: contrail by day, steady lights by night -----
  if (liner.w > 0.0 && liner.x > -0.15) {
    float Y = 5.6;
    float Z = liner.y;
    float head = liner.z * (-30.0 + 60.0 * liner.x);
    float tail = head - liner.z * 26.0;
    vec3 w0 = ro - vec3(0.0, Y, Z);
    float bb = rd.x;
    float den = max(1.0 - bb * bb, 1e-4);
    float sc = (bb * w0.x - dot(rd, w0)) / den;
    float lo = min(head, tail), hi = max(head, tail);
    float xc = clamp((w0.x - bb * dot(rd, w0)) / den, lo, hi);
    vec3 lp = vec3(xc, Y, Z);
    float tl = max(dot(lp - ro, rd), 0.0);
    if (tl > 0.0 && tl < tHit && sc > 0.0) {
      float dist = length(ro + rd * tl - lp);
      float age = abs(xc - head);
      float pix = tl / (focal * u_resolution.y);
      float wid = 0.05 + age * 0.01 + pix;
      float dayK = (1.0 - u_sky.x * 0.85);
      float trail = exp(-dist * dist / (wid * wid)) * exp(-age * 0.09) * smoothstep(0.0, 1.5, age) * 0.55 * dayK;
      vec3 tcol = mix(vec3(1.0), u_sunCol, 0.35 + 0.4 * pow(sd, 3.0)) * (0.55 + u_sky.z * 0.75);
      col = mix(col, seaFog(tcol, tl, 0.2), clamp(trail * (0.05 / wid + 0.5), 0.0, 0.75) * smoothstep(-0.15, 0.05, liner.x) * smoothstep(1.4, 1.1, liner.x));
      // the aircraft itself: a glint by day, red and green wing-tip lights by night
      float vis = (smoothstep(-0.1, 0.0, liner.x) * smoothstep(1.3, 1.2, liner.x));
      for (int s = -1; s <= 1; s += 2) {
        vec3 hp = vec3(head, Y, Z + float(s) * 0.2 * liner.z);
        float th = dot(hp - ro, rd);
        float dh = length(ro + rd * th - hp) / max(pix, 1e-4);
        vec3 navC = s > 0 ? vec3(1.0, 0.25, 0.2) : vec3(0.25, 1.0, 0.45);
        col += mix(u_sunCol * 0.45, navC * 1.6, u_sky.x) * exp(-dh * dh * 0.35) * (th < tHit ? vis : 0.0);
      }
    }
  }

  // --- the Upper Air Consulate: a hut on the summit, lit window, invented flag --
  if (gLm.z > 0.0) {
    vec3 S = vec3(gLm.x, gLm.z - 0.1, gLm.y);
    vec3 v = S - ro;
    float z = dot(v, fw);
    if (z > 0.5) {
      vec2 sS = vec2(dot(v, rt), dot(v, up)) * focal / z;
      float pix = z / (focal * u_resolution.y);
      vec2 w = (sp - sS) * z / focal;   // world units in the summit plane
      if (abs(w.x) < 0.5 && w.y > -0.1 && w.y < 0.5 && (hit < 0.0 || hit > z * 0.96)) {
        float hut = boxSd(w - vec2(0.0, 0.06), vec2(0.09, 0.06));
        float roof = max(boxSd(w - vec2(0.0, 0.15), vec2(0.11, 0.04)), (abs(w.x) * 0.45 + w.y - 0.19));
        float body = min(hut, roof);
        float pole = boxSd(w - vec2(0.14, 0.2), vec2(pix * 0.45, 0.2));
        float wave = sin(w.x * 30.0 - u_time * 1.3) * 0.008 * calm;
        vec2 fq = w - vec2(0.205, 0.34 + wave);
        float flag = boxSd(fq, vec2(0.065, 0.045));
        float aa = pix;
        vec3 wallC = mix(vec3(0.82, 0.8, 0.74), vec3(0.6, 0.62, 0.7), 0.3) * (mix(u_skyMid, u_skyTop, 0.3) * 0.9 + u_sunCol * sunPow * 0.6 + 0.12);
        vec3 roofC = vec3(0.35, 0.22, 0.18) * (0.5 + u_sunCol * sunPow * 0.5 + u_sky.z * 0.4);
        vec3 bc = mix(roofC, wallC, step(0.0, roof - hut));
        // one warm window, lit as the light goes
        float win = boxSd(w - vec2(-0.03, 0.055), vec2(0.022, 0.02));
        float lamp = smoothstep(0.05, 0.6, u_sky.x);
        bc = mix(bc, mix(vec3(0.25, 0.25, 0.3), vec3(1.6, 1.05, 0.5), lamp), smoothstep(aa, -aa, win));
        // invented flag: teal field, gold band, white disc
        vec3 fc = mix(vec3(0.1, 0.45, 0.48), vec3(0.95, 0.72, 0.22), step(abs(fq.y), 0.012));
        fc = mix(fc, vec3(0.95), smoothstep(aa, -aa, length(fq + vec2(0.03, -0.022)) - 0.012));
        fc *= mix(u_skyMid, u_skyTop, 0.3) * 0.8 + u_sunCol * sunPow * 0.6 + 0.15;
        float cP = smoothstep(aa, -aa, pole), cF = smoothstep(aa, -aa, flag), cB = smoothstep(aa, -aa, body);
        vec3 ec = mix(mix(vec3(0.2, 0.2, 0.22) * (0.4 + u_sky.z), fc, cF), bc, cB);
        col = mix(col, seaFog(ec, z, dens), max(max(cP, cF), cB));
        vec2 wl = w - vec2(-0.03, 0.055);
        col += vec3(1.0, 0.7, 0.35) * lamp * 0.25 * exp(-dot(wl, wl) / (0.004 + pix * pix * 4.0)) * step(0.0, body);
      }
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
  float ws = clamp(asp / 1.5, 0.45, 1.0);
  // on portrait screens the dock covers the bottom: raise the wing above it
  float lift = 0.13 * (1.0 - smoothstep(0.75, 1.2, asp));
  vec2 wq = vec2((asp * 0.5 - sp.x) / ws, (uv.y - lift) / ws);   // x: distance from the right edge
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
    metal *= 0.94 + 0.06 * step(0.5, fract(span * 9.0)) * step(chord, 0.3); // flap seams
    col = mix(col, metal * 1.0, wing * 0.96);
  }
  // steady green navigation light on the (right) wing tip: no strobe blinking
  float tipD = length(wq - vec2(0.905, 0.5));
  col += vec3(0.35, 1.0, 0.55) * (exp(-tipD * tipD * 6000.0) * 0.9 + exp(-tipD * tipD * 900.0) * 0.06) * (0.2 + 0.8 * u_sky.x);

  col *= 1.45;
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 1.12);
  return col;
}
`;
