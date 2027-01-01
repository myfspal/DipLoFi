import { SKY3D } from './sky3d';

/**
 * WORLD 5 — ENDLESS RANGE
 * A raymarched heightfield flyover that never repeats. The cable code picks a
 * biome (alpine, dunes, mesa, archipelago, fjord), ridge character, sun azimuth
 * and a private region of the noise lattice; the camera then follows a valley
 * forever. Depth comes from real geometry: aerial perspective, valley mist,
 * soft sun shadows, a parallax cirrus deck and (where there is water) mirrored
 * ridgelines.
 *
 * Uniform layout:
 *   u_pA = (amplitude, ridge fold 0..1, terrace 0..1, water level or -1)
 *   u_pB = (snowline 0..1, valley half-width, erosion, octave gain)
 *   u_pC = (aurora 0..1, strata 0..1, tree line 0..1, haze)
 *   u_pD = (valley floor factor, dunes 0/1 (wind ripples), -, -)
 *   u_c0 / u_c1 / u_c2 = low-slope, rock and cap (snow / crest) albedo
 *   u_cell.xy + u_frac.xy = (lateral lane, forward travel) as int cell + fraction
 *   u_ro / u_fw / u_sun = camera position, forward vector, light direction
 */

const mountain = (name: string, octaves: number): string => `
float ${name}(vec2 x, float foot) {
  ivec2 o = u_cell.xy;
  float a = 0.0;
  float b = 1.0;
  float f = 1.0;
  vec2 d = vec2(0.0);
  for (int i = 0; i < ${octaves}; i++) {
    // Band-limit: octaves finer than the pixel footprint fade out instead of shimmering.
    float w = 1.0 - smoothstep(0.18, 0.5, f * foot);
    if (w <= 0.0) break;
    vec3 n = noised(x, o);
    // Folded ("ridged") noise with a rounded crest: a hard abs() crease made the march and the
    // normal disagree along every crest line, which showed up as a string of bright beads on dunes.
    float c = 2.0 * n.x - 1.0;
    float v = mix(n.x, 1.0 - sqrt(c * c + 0.02) + 0.02, u_pA.y);
    d += n.yz * u_pB.z;
    a += w * b * v / (1.0 + dot(d, d));
    b *= u_pB.w;
    f *= 2.236;
    x = OCT * x;
    o = octCell(o);
  }
  return a;
}
`;

export const RANGE = `
${SKY3D}
const float R_TMAX = 26.0;
uniform vec4 u_rangeX; // overcast (rain), valley mist, sprint progress (-1 = none), motion allowed
uniform vec4 u_rangeY; // low power, session minutes, seconds since a sprint was completed (-1 = none), courier lantern fade
uniform vec4 u_rangeE; // far-off sky encounter (rangeSky.ts): kind (0 none, 1 launch, 2 fireworks), seconds in, azimuth, seed

// Horizon haze, greyed under rain cloud.
vec3 rangeHaze() {
  vec3 c = mix(u_horizon, u_skyMid * 1.15, 0.38);
  return mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * 1.1, u_rangeX.x * 0.5);
}

// Sky with the weather on it: rain pulls a soft grey deck over the sun.
vec3 rangeSky(vec3 rd) {
  vec3 c = skyDome(rd, true, u_pC.x);
  float ov = u_rangeX.x;
  if (ov > 0.002) {
    vec3 base = mix(u_skyMid, u_horizon, 0.45);
    vec3 deck = mix(vec3(dot(base, vec3(0.3, 0.55, 0.15))), base, 0.4) * (1.08 - 0.3 * smoothstep(0.0, 0.6, rd.y));
    c = mix(c, deck, ov * 0.8);
  }
  return c;
}

// The flight path meanders with a 256-unit period (so the wrapped travel cell
// stays seamless); the lateral lane drifts aperiodically in JS, so the terrain
// under the path is never the same twice.
float pathX(float z) {
  float zw = float(u_cell.y & 255) + u_frac.y + z;
  return 3.0 * sin(zw * 0.0736311) + 0.9 * sin(zw * 0.1718058 + 1.7);
}
${mountain('mtnM', 4)}
${mountain('mtnH', 8)}

float shapeHeight(vec2 p, float m) {
  float v = abs(p.x - pathX(p.y));
  float mask = smoothstep(u_pB.y * 0.3, u_pB.y * 2.7, v);
  float a = m * 0.5;
  float s = a * 5.0;
  float fl = floor(s);
  float fr = s - fl;
  float terr = (fl + smoothstep(0.5, 0.92, fr) * 0.92 + fr * 0.08) / 5.0;
  a = mix(a, terr, u_pA.z);
  return u_pA.x * a * mix(u_pD.x, 1.0, mask);
}

float hM(vec2 p) { return shapeHeight(p, mtnM(p + u_frac.xy, 0.0)); }
float hH(vec2 p, float foot) { return shapeHeight(p, mtnH(p + u_frac.xy, foot)); }

vec3 rangeFog(vec3 col, vec3 rd, float t, float py) {
  float sd = max(dot(rd, u_sun), 0.0);
  vec3 fogCol = mix(u_horizon, u_skyMid * 1.15, 0.38);
  fogCol += u_sunCol * (pow(sd, 6.0) * 0.4 + pow(sd, 30.0) * 0.3) * mix(1.0, 0.3, u_sky.w) * (0.92 + 0.12 * u_intensity + 0.1 * u_bass); // the glow round the sun breathes with a build
  float mist = u_rangeX.y;
  fogCol = mix(fogCol, vec3(dot(fogCol, vec3(0.3, 0.55, 0.15))) * 1.1, u_rangeX.x * 0.5);
  float haze = u_pC.w * (1.0 + u_rain * 0.9 + mist * 0.5);
  // distance haze + valley mist
  float dist = 1.0 - exp(-t * 0.034 * haze);
  float low = exp(-max(py, 0.0) * mix(3.4, 1.9, mist)) * (1.0 - exp(-t * 0.11 * haze));
  return mix(col, fogCol, clamp(dist + low * (0.5 + mist * 0.35), 0.0, 1.0));
}

// Discoveries (rare, seeded, slow): hillside outposts, a courier's lantern during a focus sprint,
// a sky lantern when it completes, a balloon by day, a faint meteor at night.
float rBox(vec3 ro, vec3 rd, vec3 c, vec3 h, out vec3 n) {
  vec3 m = 1.0 / (rd + vec3(1e-7));
  vec3 o = (ro - c) * m;
  vec3 k = abs(m) * h;
  vec3 t1 = -o - k;
  vec3 t2 = -o + k;
  float tn = max(max(t1.x, t1.y), t1.z);
  float tf = min(min(t2.x, t2.y), t2.z);
  n = -sign(rd) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz);
  return (tn > tf || tn < 0.0) ? -1.0 : tn;
}

// Point light with a faint halo, hidden behind nearer ground.
float rGlow(vec3 ro, vec3 rd, vec3 q, float tScene, float px) {
  vec3 d = q - ro;
  float tq = length(d);
  if (tScene < tq - 0.05) return 0.0;
  float a = max(1.0 - dot(rd, d / tq), 0.0); // ~ angle^2 / 2
  float s2 = px * px / (u_resolution.y * u_resolution.y);
  return (exp(-a / s2) + 0.12 * exp(-a / (s2 * 16.0))) * exp(-tq * 0.03 * u_pC.w);
}

float rSeed(int k, int salt) { return hashI2(ivec2(k, int(u_seed.z * 65535.0) + salt)); }

// Cheap gate: does the ray pass near the vertical column over xz?
bool rNear(vec3 ro, vec3 rd, vec2 xz, float r) {
  vec2 rel = xz - ro.xz;
  float t = max(dot(rel, rd.xz) / max(dot(rd.xz, rd.xz), 1e-6), 0.0);
  return length(rel - rd.xz * t) < r + t * 0.045;
}

// Outpost j cells ahead (7 units of travel; ~1 in 10 holds one) on a dry, gentle plot.
// c.y = floor (highest corner), base = foundation depth.
bool rHut(int j, vec3 ro, vec3 rd, out vec3 c, out float base, out float lit) {
  int kz0 = u_cell.y / 7;
  int kz = kz0 + j;
  float h = rSeed(kz, 911);
  c = vec3(0.0);
  lit = step(0.022, h); // most keep a light on
  base = 0.0;
  float dz = float(j * 7 - (u_cell.y - kz0 * 7)) - u_frac.y + 1.0 + 5.0 * rSeed(kz, 13);
  float side = rSeed(kz, 29) < 0.5 ? -1.0 : 1.0;
  float o = u_pB.y * (0.4 + 0.7 * rSeed(kz, 47));
  // world-fixed (the lane drifts 3.1% of travel)
  float x = pathX(dz) + 0.031 * dz;
  vec2 p1 = vec2(x + side * o, dz);
  vec2 p2 = vec2(x + side * o * 2.0, dz);
  bool n1 = rNear(ro, rd, p1, 0.1);
  bool n2 = rNear(ro, rd, p2, 0.1);
  if (!n1 && !n2) return false;
  // Plot choice is pixel-independent (fallback only where plot 1 fails: no twin huts), and judged
  // on the arrival geometry (the valley mask follows the lane) so a hut never pops on approach.
  float hi = -1e9, lo = 1e9, vhi = -1e9, vlo = 1e9;
  // flatness from the two diagonal corners of each plot (v4: was all four; same verdicts in practice)
  for (int i = 0; i < 4; i++) {
    if (i == 2) {
      if (vhi - vlo < 0.06 && vlo > u_pA.w + 0.012) break;
      if (!n2) return false;
      hi = vhi = -1e9;
      lo = vlo = 1e9;
    }
    vec2 xz = i < 2 ? p1 : p2;
    vec2 q = xz + ((i & 1) == 0 ? vec2(-0.034, -0.028) : vec2(0.034, 0.028));
    float m = mtnM(q + u_frac.xy, 0.0);
    float g = shapeHeight(q, m);
    float gv = shapeHeight(q - vec2(0.031 * dz, 0.0), m);
    hi = max(hi, g);
    lo = min(lo, g);
    vhi = max(vhi, gv);
    vlo = min(vlo, gv);
    c = vec3(xz.x, 0.0, dz);
  }
  c.y = hi;
  base = min(hi - lo, 0.09);
  return vhi - vlo < 0.06 && vlo > u_pA.w + 0.012;
}

vec3 rLight(vec3 n, vec3 alb) {
  float sunPow = mix(1.7, 0.6, u_sky.w) * smoothstep(-0.06, 0.04, u_sun.y) * (1.0 - 0.6 * u_rangeX.x);
  vec3 lin = u_sunCol * clamp(dot(n, u_sun), 0.0, 1.0) * sunPow * 1.3;
  lin += mix(u_skyMid * 1.2, u_skyTop * 1.4, 0.4) * (0.6 + 0.4 * n.y) * (0.4 + u_sky.z * 0.8);
  return alb * lin;
}

// ---- Lights out on the water: a small boat fishing by lamplight; where there is no water, a camp ----
// One cell every 3 units of travel holds one or not (hashed, so it is always the same boat in the same place).
// Drawn on an upright card facing us; the water mirrors it. q: units of the boat's half length, its waterline at y 0.
vec4 rBoat(vec2 q, float aa, float kind, float lit, vec3 warm) {
  vec4 o = vec4(0.0);
  #define rPut(c_, d_) { float m_ = clamp(0.5 - (d_) / aa, 0.0, 1.0); o = vec4(mix(o.rgb, c_, m_), max(o.a, m_)); }
  vec3 sky = u_skyMid * 0.7 + u_horizon * 0.25;
  if (kind > 0.5) {
    // a tent, lit from inside
    float tent = max(abs(q.x) * 0.86 + q.y * 0.62 - 0.6, -q.y - 0.2);
    rPut(mix(vec3(0.62, 0.5, 0.36) * sky, warm * (0.5 + 0.5 * exp(-dot(q - vec2(0.0, 0.2), q - vec2(0.0, 0.2)) * 4.0)), lit * 0.8), tent);
    rPut(mix(vec3(0.1) * sky, warm * 1.5, lit), max(abs(q.x) * 1.9 + q.y * 0.62 - 0.36, -q.y - 0.2));
    return o;
  }
  // the hull: a sheer that rises to the bow (left) and a little to the stern
  float sheer = 0.17 + 0.17 * q.x * q.x + (q.x < 0.0 ? 0.13 * q.x * q.x : 0.0);
  float hull = max(max(q.y - sheer, -q.y - 0.03), abs(q.x + 0.02) - 0.78 - 0.55 * q.y);
  // someone sitting amidships, a stub of a cabin aft, and the lamp's pole over the side
  rPut(vec3(0.16, 0.12, 0.1) * sky + warm * 0.3 * lit, min(length((q - vec2(-0.12, 0.3)) * vec2(1.25, 0.8)) - 0.14, length(q - vec2(-0.13, 0.54)) - 0.085));
  rPut(vec3(0.75, 0.7, 0.6) * sky + warm * 0.12 * lit, max(abs(q.x - 0.45) - 0.2, max(q.y - 0.56, 0.1 - q.y)));
  rPut(vec3(0.3, 0.12, 0.09) * sky, max(abs(q.x - 0.45) - 0.25, abs(q.y - 0.585) - 0.035));
  rPut(vec3(0.12) * sky, max(abs(q.x + 0.5) - 0.018, max(q.y - 0.8, -q.y)));
  rPut(mix(vec3(0.14, 0.26, 0.3), vec3(0.72, 0.68, 0.6), step(sheer - 0.075, q.y)) * sky + warm * lit * 0.22 * exp(-dot(q - vec2(-0.5, 0.3), q - vec2(-0.5, 0.3)) * 3.0), hull);
  return o;
}
vec3 rFleet(vec3 col, vec3 ro, vec3 rd, float tScene, float tWater, float focal, float dusk) {
  vec3 warm = vec3(1.0, 0.72, 0.38);
  int kz0 = u_cell.y / 3;
  for (int j = 7; j >= 0; j--) {
    int kz = kz0 + j;
    bool sea = u_pA.w > 0.0;
    if (rSeed(kz, 607) > (sea ? 0.72 : 0.34)) continue;
    float dz = float(j * 3 - (u_cell.y - kz0 * 3)) - u_frac.y + 3.0 * rSeed(kz, 613);
    if (dz < 0.9) continue;
    float o = (rSeed(kz, 617) < 0.5 ? -1.0 : 1.0) * u_pB.y * (0.3 + 1.15 * rSeed(kz, 619));
    // world-fixed, as the outposts are; where that is dry land, a small lake nearer the lane may do instead
    float lane = pathX(dz) + 0.031 * dz;
    vec2 xz = vec2(lane + o, dz), xz2 = vec2(lane + o * 0.22, dz);
    bool n1 = rNear(ro, rd, xz, 0.16), n2 = rNear(ro, rd, xz2, 0.3);
    if (!n1 && !n2) continue;
    float base = u_pA.w;
    // open water all round, judged on the arrival geometry so that none comes or goes as we near it
    float g = 0.0;
    vec2 v = vec2(0.031 * dz, 0.0);
    if (sea) {
      for (int i = 0; i < 6; i++) {
        if (i == 3) {
          if (g < base * 0.8) break;
          if (!n2) { g = 1e3; break; }
          xz = xz2;
          g = 0.0;
        }
        int e = i % 3;
        vec2 p = xz + (e == 0 ? vec2(0.0) : e == 1 ? vec2(-0.09, 0.0) : vec2(0.09, 0.0));
        g = max(g, shapeHeight(p - v, mtnM(p + u_frac.xy, 0.0)));
      }
      if (g >= base * 0.8) {
        // the mountains and the mesas have little water: there it may be a camp on the shore
        if (base > 0.1 || rSeed(kz, 653) > 0.45) continue;
        sea = false;
      }
    }
    if (!sea) {
      // on fairly level ground, judged as the water is
      xz = vec2(lane + o * 0.45, dz);
      if (!rNear(ro, rd, xz, 0.16)) continue;
      float gl = shapeHeight(xz - v - vec2(0.05, 0.0), mtnM(xz - vec2(0.05, 0.0) + u_frac.xy, 0.0));
      float gr = shapeHeight(xz - v + vec2(0.05, 0.0), mtnM(xz + vec2(0.05, 0.0) + u_frac.xy, 0.0));
      if (abs(gl - gr) > 0.035 || min(gl, gr) < u_pA.w + 0.01) continue;
      base = hM(xz);
    }
    float S = (sea ? 0.056 : 0.06) * (0.85 + 0.3 * rSeed(kz, 631));
    vec2 n = normalize(xz - ro.xz);
    float den = dot(rd.xz, n);
    if (den < 0.05) continue;
    float t = dot(xz - ro.xz, n) / den;
    vec3 h = ro + rd * t;
    float turn = rSeed(kz, 641) < 0.5 ? -1.0 : 1.0, ph = rSeed(kz, 643) * 6.28;
    float calm = u_rangeX.w;
    vec2 q = vec2(dot(h.xz - xz, vec2(n.y, -n.x)) * turn, h.y - base) / S;
    float px = t / (focal * u_resolution.y) / S;           // a pixel, in the boat's units
    float show = smoothstep(21.0, 16.0, dz) * smoothstep(0.9, 1.3, dz);
    float lit = dusk;
    // the picture, or below the waterline its mirror image
    bool mirror = sea && q.y < 0.0 && tWater > 0.0;
    vec2 b = vec2(q.x, abs(q.y));
    if (mirror) b.x += 0.06 * sin(q.y * 16.0 + u_time * 1.7 * calm + ph);
    b.y -= 0.02 * sin(u_time * 0.9 * calm + ph);
    b = rot2(0.03 * sin(u_time * 0.7 * calm + ph * 2.0)) * b;
    bool open = mirror || t < tScene + 0.02;
    if (open && abs(b.x) < 1.5 && b.y < 1.1) {
      vec4 bt = rBoat(b, max(px * 1.4, 0.03), sea ? 0.0 : 1.0, lit, warm);
      col = mix(col, rangeFog(bt.rgb, rd, t, base), bt.a * show * (mirror ? 0.42 * exp(q.y * 1.6) : 1.0));
    }
    if (lit > 0.0) {
      // the lamp, its halo, and its long broken reflection toward us
      vec2 lp = sea ? vec2(-0.5, 0.86) : vec2(0.0, 0.16);
      float far = exp(-t * 0.03 * u_pC.w) * lit * show;
      vec2 d = q - lp;
      float r = max(px * 1.5, 0.08);
      if (open && !mirror) col += warm * (exp(-dot(d, d) / (r * r)) * (sea ? 1.9 : 0.9) + exp(-dot(d, d) / (r * r * 14.0 + 0.6)) * 0.26) * far;
      if (mirror) {
        float w = max(px * 1.4, 0.1 + 0.07 * -q.y);
        float x = q.x - lp.x + 0.1 * sin(q.y * 9.0 + u_time * 2.1 * calm + ph) * min(-q.y, 1.0);
        float dash = 0.55 + 0.45 * sin(q.y * 21.0 / (1.0 - q.y * 0.4) - u_time * 1.6 * calm + ph);
        col += warm * exp(-x * x / (w * w)) * exp(q.y * 0.42) * mix(0.7, dash, smoothstep(0.35, 0.1, px)) * 0.95 * far;
      }
    }
  }
  return col;
}

vec3 rDiscover(vec3 col, vec3 ro, vec3 rd, float tScene, float focal) {
  float px = 1.0 / focal;
  float night = smoothstep(0.3, 0.75, u_sky.x);
  vec3 warm = vec3(1.0, 0.68, 0.34);
  int sd = int(u_seed.w * 65535.0);

  // --- outposts: two nearest candidates ---
  int ja = -1;
  int jb = -1;
  for (int j = 0; j < 5; j++) {
    if (rSeed(u_cell.y / 7 + j, 911) > 0.1) continue;
    if (ja < 0) ja = j;
    else if (jb < 0) jb = j;
  }
  for (int m = 0; m < 2; m++) {
    int j = m == 0 ? ja : jb;
    if (j < 0) break;
    vec3 c;
    float lit, base;
    if (!rHut(j, ro, rd, c, base, lit)) continue;
    float lamp = lit * max(night, u_onCall);
    vec3 nb, nr, nf, np;
    float hh = 0.027 + base * 0.5;
    vec3 bc = c + vec3(0.0, 0.044 - hh, 0.0);
    float tb = rBox(ro, rd, bc, vec3(0.034, hh, 0.028), nb);
    float tr = rBox(ro, rd, c + vec3(0.0, 0.05, 0.0), vec3(0.041, 0.006, 0.034), nr);
    float tp = rBox(ro, rd, c + vec3(0.03, 0.074, 0.024), vec3(0.0016, 0.02, 0.0016), np);
    float tf = rBox(ro, rd, c + vec3(0.044, 0.086, 0.024), vec3(0.013, 0.0075, 0.001), nf);
    float tm = 1e9;
    vec3 hc = vec3(0.0);
    if (tb > 0.0 && tb < tm) {
      tm = tb;
      vec3 lp = ro + rd * tb - c - vec3(0.0, 0.022, 0.0);
      float foot = tb / (focal * u_resolution.y);
      // windows fade to their mean when sub-pixel
      float wk = 1.0 - smoothstep(0.005, 0.012, foot);
      float win = 0.0;
      if (nb.z < -0.5) win = step(abs(abs(lp.x) - 0.016), 0.0065) * step(abs(lp.y), 0.0075);
      else if (abs(nb.x) > 0.5) win = step(abs(lp.z), 0.008) * step(abs(lp.y), 0.0075);
      win = mix(0.12, win, wk);
      // dry-stone footing below the floor
      float stone = step(lp.y, -0.023);
      vec3 wall = rLight(nb, mix(vec3(0.84, 0.8, 0.72), vec3(0.4, 0.36, 0.31), stone));
      win *= 1.0 - stone;
      hc = mix(wall, mix(vec3(0.05, 0.07, 0.09) * u_sky.z, warm * 2.2, lamp), win);
    }
    if (tr > 0.0 && tr < tm) { tm = tr; hc = rLight(nr, vec3(0.33, 0.17, 0.13)); }
    if (tp > 0.0 && tp < tm) { tm = tp; hc = rLight(np, vec3(0.2)); }
    if (tf > 0.0 && tf < tm) {
      tm = tf;
      // an invented pennant: teal at the hoist, sand at the fly
      float fx = (ro + rd * tf - c).x;
      hc = rLight(vec3(0.0, 0.3, -1.0), fx < 0.044 ? vec3(0.12, 0.5, 0.5) : vec3(0.92, 0.74, 0.4));
    }
    if (tm < tScene) {
      col = rangeFog(hc, rd, tm, c.y);
      tScene = tm;
    }
    // a wisp of chimney smoke from an occupied outpost, leaning with the wind
    if (lit > 0.5 && u_sky.z > 0.15) {
      vec3 A = c + vec3(-0.018, 0.058, 0.0);
      vec3 up = normalize(vec3(0.4, 1.0, 0.12));
      vec3 w0 = ro - A;
      float bb = dot(rd, up), dd = dot(rd, w0), ee = dot(up, w0);
      float den = max(1.0 - bb * bb, 1e-4);
      float tr0 = (bb * ee - dd) / den, sr = (ee - bb * dd) / den;
      if (tr0 > 0.0 && tr0 < tScene && sr > 0.0 && sr < 0.14) {
        float dist = length(w0 + rd * tr0 - up * sr);
        float wd = 0.003 + 0.045 * sr;
        float dens = exp(-pow(dist / wd, 2.0)) * smoothstep(0.0, 0.012, sr) * smoothstep(0.14, 0.05, sr) * (0.55 + 0.45 * sin(sr * 70.0 - u_time * 0.9));
        vec3 smk = mix(rangeHaze(), vec3(0.85, 0.85, 0.88), 0.45) * (0.35 + 0.65 * u_sky.z) + u_sunCol * 0.12;
        col = mix(col, rangeFog(smk, rd, tr0, c.y), dens * 0.4);
      }
    }
    if (lamp > 0.0) {
      // lamplight just in front of each window
      float g = rGlow(ro, rd, c + vec3(-0.016, 0.022, -0.031), tScene + 0.1, px) + rGlow(ro, rd, c + vec3(0.016, 0.022, -0.031), tScene + 0.1, px);
      col += warm * g * lamp * 0.7;
    }
  }

  // --- courier's lantern (sprint running), sky lantern (sprint completed) ---
  float spr = u_rangeX.z;
  float done = u_rangeY.z;
  if (spr >= 0.0 || done >= 0.0) {
    // walks closer as the sprint runs down (still under reduced motion)
    float dL = spr >= 0.0 ? mix(15.0, 5.5, u_rangeX.w > 0.5 ? spr : 0.5) : 5.5 + done * 0.12 * u_rangeX.w;
    vec2 lxz = vec2(pathX(dL) + 0.031 * dL + 0.1, dL);
    if (rNear(ro, rd, lxz, 0.1)) {
      vec3 q = vec3(lxz.x, max(hM(lxz), u_pA.w) + 0.03, lxz.y);
      float amt = spr >= 0.0 ? smoothstep(0.0, 0.03, spr) * u_rangeY.w : 1.0 - smoothstep(35.0, 80.0, done);
      if (spr < 0.0) q.y += done * done * 0.0006 * u_rangeX.w; // released: drifts up and away
      col += warm * rGlow(ro, rd, q, tScene, 1.3 * px) * amt * mix(0.7, 1.5, u_sky.x) * (0.92 + 0.08 * u_energy);
    }
  }

  float longSession = smoothstep(40.0, 50.0, u_rangeY.y);

  // --- a meteor, now and then, at night (never under reduced motion) ---
  if (u_rangeX.w > 0.5 && u_sky.x > 0.6 && rd.y > 0.04 && tScene > 1e8) {
    float sl = floor(u_time / 300.0);
    int si = int(sl);
    if (rSeed(si, sd + 17) < mix(0.3, 0.55, longSession)) {
      float age = (u_time - sl * 300.0 - 15.0 - 260.0 * rSeed(si, sd + 23)) / 1.6;
      if (age > 0.0 && age < 1.0) {
        float az = atan(u_fw.x, u_fw.z) + (rSeed(si, sd + 31) - 0.5) * 1.3;
        float el = 0.13 + 0.17 * rSeed(si, sd + 37);
        float sg = rSeed(si, sd + 41) < 0.5 ? -1.0 : 1.0;
        vec3 a = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
        vec3 T = normalize(vec3(cos(az) * sg, -0.55, -sin(az) * sg));
        vec3 p1 = a + T * 0.16 * age;
        vec3 p0 = a + T * 0.16 * max(age - 0.3, 0.0);
        vec3 ba = p1 - p0;
        float hh = clamp(dot(rd - p0, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
        // width >= ~1.5 px (scales up on HiDPI): faint but resolvable
        float dd = length(rd - p0 - ba * hh) * focal * u_resolution.y / max(1.2, u_resolution.y / 600.0);
        col += vec3(0.85, 0.9, 1.0) * exp(-dd * dd * 0.5) * hh * sin(3.14159 * age) * 0.55;
      }
    }
  }

  // --- a balloon on the wind, by day ---
  if (u_sky.x < 0.45 && u_rangeX.x < 0.5) {
    float bs = floor(u_time / 420.0);
    int bi = int(bs);
    if (rSeed(bi, sd + 71) < mix(0.14, 0.4, longSession)) {
      float ph = u_time / 420.0 - bs;
      // in from the haze to ~12 units, then rises away as it fades
      float dz = 25.0 - 13.0 * smoothstep(0.0, 0.75, ph);
      float side = rSeed(bi, sd + 83) < 0.5 ? -1.0 : 1.0;
      vec3 bc = vec3(pathX(dz) + side * (1.4 + 1.2 * rSeed(bi, sd + 89) + 0.8 * ph), u_pA.x * 0.8 + 0.55 + 1.1 * smoothstep(0.6, 1.0, ph), dz);
      float fade = smoothstep(0.0, 0.1, ph) * (1.0 - smoothstep(0.72, 0.97, ph)) * (1.0 - smoothstep(0.25, 0.45, u_sky.x));
      vec3 o = ro - bc;
      float tc = dot(-o, rd);
      if (fade > 0.0 && tc > 0.0 && dot(o, o) - tc * tc < 0.16) {
        float ppu = focal * u_resolution.y / tc; // pixels per world unit at the balloon
        vec3 sc = vec3(0.2, 0.24, 0.2);
        vec3 os = o / sc;
        vec3 d = rd / sc;
        float qa = dot(d, d);
        float qb = dot(os, d);
        float dm2 = dot(os, os) - qb * qb / qa; // squared miss distance, envelope units
        vec3 nk;
        float tk = rBox(ro, rd, bc - vec3(0.0, 0.285, 0.0), vec3(0.03, 0.022, 0.03), nk);
        float tm = 1e9;
        float cov = 0.0;
        vec3 bcol = vec3(0.0);
        if (dm2 < 1.0) {
          float te = (-qb - sqrt(qa * (1.0 - dm2))) / qa;
          tm = te;
          vec3 lp = ro + rd * te - bc;
          vec3 n = normalize(lp / (sc * sc));
          float stripe = mix(0.5, 0.5 + 0.5 * sin(atan(lp.x, lp.z) * 8.0), smoothstep(6.0, 14.0, 0.2 * ppu));
          bcol = rLight(n, mix(vec3(0.74, 0.3, 0.18), vec3(0.92, 0.86, 0.7), stripe));
          // soft pixel-wide rim
          cov = clamp((1.0 - sqrt(dm2)) * 0.2 * ppu * 1.4, 0.0, 1.0);
        }
        if (tk > 0.0 && tk < tm) { tm = tk; cov = 1.0; bcol = rLight(nk, vec3(0.3, 0.2, 0.12)); }
        if (tm < tScene) col = mix(col, rangeFog(bcol, rd, tm, bc.y), fade * cov);
        // rigging lines
        for (int k = 0; k < 2; k++) {
          float sx = k == 0 ? -1.0 : 1.0;
          vec3 la = bc + vec3(0.12 * sx, -0.19, 0.0);
          vec3 lb = bc + vec3(0.03 * sx, -0.263, 0.0);
          vec3 ba = lb - la;
          vec3 oa = ro - la;
          float bb = dot(ba, ba), bd = dot(ba, rd), ob = dot(oa, ba), od = dot(oa, rd);
          float s = clamp((ob - od * bd) / max(bb - bd * bd, 1e-9), 0.0, 1.0);
          float tl = bd * s - od;
          float dpx = length(oa + rd * tl - ba * s) * ppu;
          if (tl < tScene && tl < tm) col *= 1.0 - exp(-dpx * dpx) * min(0.006 * ppu, 0.6) * fade * 0.35 * exp(-tl * 0.05 * u_pC.w);
        }
      }
    }
  }
  return col;
}

// ---- Far off in the sky: a rocket launch, or fireworks over the far ridges (rangeSky.ts) --------------
// Angles from the encounter's bearing: x along the horizon, y up. Sky pixels only, so ridges hide them.
float rEvH(int i, int salt) { return hashI2(ivec2(i * 7 + salt, int(u_rangeE.w * 9973.0))); }
vec2 rLaunchAt(float tau, float dir) {
  // climbs out from behind the horizon, then pitches over downrange
  return vec2(dir * 0.000035 * pow(tau, 2.3), -0.02 + 0.0009 * pow(tau, 1.5));
}
vec3 rEvent(vec3 col, vec3 rd, float focal) {
  float kind = u_rangeE.x;
  if (kind < 0.5) return col;
  float T = u_rangeE.y;
  float px = 1.0 / (focal * u_resolution.y); // one pixel, in radians
  float dAz = atan(rd.x, rd.z) - u_rangeE.z;
  dAz = mod(dAz + 3.14159265, 6.2831853) - 3.14159265;
  vec2 q = vec2(dAz, asin(clamp(rd.y, -1.0, 1.0)));
  float mist = 1.0 - 0.55 * u_rangeX.y;
  if (kind < 1.5) {
    // ---- launch: bright engine, a plume left hanging behind it that spreads and fades ----
    float dur = 72.0;
    float fade = (1.0 - smoothstep(dur - 3.0, dur, T)) * mist;
    float dir = rEvH(0, 3) < 0.5 ? -1.0 : 1.0;
    float burn = 1.0 - smoothstep(50.0, 54.0, T); // main engine cut-off
    vec2 head = rLaunchAt(T, dir);
    // only near the path: from the pad to the rocket, with room for the drifting, widening smoke
    float m = 0.012 + 0.00025 * T + px * 4.0;
    if (q.x < min(0.0, head.x) - m || q.x > max(0.0, head.x) + m || q.y < -0.05 || q.y > head.y + m) return col;
    float sunUp = smoothstep(-0.12, 0.05, u_sun.y);
    // the plume: the path sampled behind the rocket; older smoke is wider and fainter
    float best = 1e9, age = 0.0;
    vec2 prev = rLaunchAt(max(T - 0.01, 0.0), dir);
    for (int i = 1; i <= 18; i++) {
      float tau = T * (1.0 - float(i) / 18.0);
      vec2 a = rLaunchAt(tau, dir);
      // the smoke drifts a little with the high wind
      float ag = T - tau;
      a.x += 0.00025 * ag;
      vec2 ba = a - prev, pa = q - prev;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
      float d = length(pa - ba * h);
      if (d < best) { best = d; age = mix(T - tau - T / 18.0, ag, h); }
      prev = a;
    }
    float w = px * 0.8 + age * 0.00022;
    float a = exp(-best * best / (w * w)) * exp(-age / 26.0) * smoothstep(0.0, 3.0, T) * fade;
    // lit smoke by day; at twilight the high plume catches the sun after the ground has lost it
    vec3 smoke = vec3(0.86, 0.88, 0.92) * (0.3 + 0.7 * u_sky.z) + u_sunCol * 0.35 * sunUp;
    float high = smoothstep(0.08, 0.3, q.y) * (1.0 - smoothstep(0.1, 0.3, u_sun.y)) * smoothstep(-0.3, -0.04, u_sun.y);
    smoke = mix(smoke, vec3(0.75, 0.85, 1.25) * 1.2, high);
    col = mix(col, smoke, clamp(a * mix(0.55, 0.8, high), 0.0, 1.0));
    // the engine: a point of light with a soft glow, brighter at night
    float dh = length(q - head);
    float core = exp(-dh * dh / (px * px * 1.4)) + 0.25 * exp(-dh / (px * 5.0));
    col += vec3(1.25, 0.95, 0.62) * core * burn * fade * mix(0.9, 1.6, u_sky.x) * smoothstep(0.0, 1.0, T);
    return col;
  }
  // ---- fireworks: shells rise from behind the far ridges and burst; each burst blooms, droops and fades ----
  float dur = 42.0;
  float fade = (1.0 - smoothstep(dur - 3.0, dur, T)) * mist;
  if (abs(q.x) > 0.25 || q.y < -0.04 || q.y > 0.22) return col;
  for (int i = 0; i < 18; i++) {
    float t0 = 1.5 + float(i) * 2.1 + rEvH(i, 5) * 1.6;
    float s = T - t0;
    if (s < -0.9 || s > 3.6) continue;
    vec2 c = vec2((rEvH(i, 11) - 0.5) * 0.3, 0.05 + rEvH(i, 17) * 0.09);
    float pick = rEvH(i, 23);
    vec3 tint = pick < 0.2 ? vec3(1.3, 0.95, 0.45) : pick < 0.38 ? vec3(1.3, 0.35, 0.3) : pick < 0.54 ? vec3(0.45, 1.2, 0.55)
      : pick < 0.7 ? vec3(0.5, 0.7, 1.4) : pick < 0.85 ? vec3(1.2, 0.5, 1.2) : vec3(1.25, 1.2, 1.1);
    if (s < 0.0) {
      // the shell going up: a faint spark
      vec2 sp = c + vec2(0.0, s * 0.035);
      float d = length(q - sp);
      col += vec3(1.1, 0.8, 0.5) * exp(-d * d / (px * px)) * 0.5 * fade;
      continue;
    }
    float R = 0.016 + rEvH(i, 29) * 0.016;
    float r = R * (1.0 - exp(-2.8 * s));
    vec2 rel = q - c + vec2(0.0, 0.0035 * s * s); // the sparks droop as they fall
    float lr = length(rel);
    float glow = exp(-1.1 * s);
    // the sky around the burst flashes faintly
    col += tint * 0.05 * exp(-s * 5.0) * exp(-lr / 0.05) * fade;
    if (lr > r * 1.1 + px * 6.0) continue;
    // two shells of sparks (outer and inner), each spark a short streak back toward the centre
    float spark = 0.0;
    for (int l = 0; l < 2; l++) {
      float N = l == 0 ? 20.0 : 11.0;
      float rl = l == 0 ? 1.0 : 0.52;
      float ph = rEvH(i * 3 + l, 31) * 6.2831853;
      float ang = atan(rel.y, rel.x) - ph;
      float k0 = floor(ang * N / 6.2831853 + 0.5);
      for (int j = -1; j <= 1; j++) {
        float a = (k0 + float(j)) * 6.2831853 / N + ph;
        float rr = r * rl * (0.86 + 0.28 * rEvH(i * 61 + l * 29 + int(mod(k0 + float(j) + N, N)), 37));
        vec2 dirv = vec2(cos(a), sin(a));
        vec2 p = dirv * rr;
        vec2 ba = -dirv * min(rr * 0.45, px * 9.0) * (0.35 + 0.65 * exp(-0.9 * s));
        vec2 pa = rel - p;
        float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
        float ds = length(pa - ba * h);
        spark += exp(-ds * ds / (px * px * 0.8)) * (1.0 - 0.7 * h) * (l == 0 ? 1.0 : 0.75);
      }
    }
    // late sparks twinkle out
    float tw = s > 1.9 ? step(0.4, rEvH(i * 101 + int(T * 14.0), 41)) : 1.0;
    col += tint * spark * glow * tw * 2.0 * fade;
  }
  return col;
}

vec3 renderRange(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.82, 1.25, smoothstep(0.5, 1.4, asp));
  // Portrait: tilt up so the ridgeline sits clear of the control dock.
  sp.y += 0.09 * (1.0 - smoothstep(0.6, 1.0, asp));
  bool lowP = u_rangeY.x > 0.5;
  float ov = u_rangeX.x;

  vec3 ro = u_ro;
  vec3 fw = normalize(u_fw);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);

  float maxH = u_pA.x * 1.05 + 0.02;
  float wl = u_pA.w;

  // --- heightfield march ---------------------------------------------------
  float t = 0.04;
  float hit = -1.0;
  float pt = t;
  float pd = 1.0;
  bool escaped = false;
  // v5.3: how near the ray came to clipping a ridge, in pixels at that distance (for a soft silhouette)
  float pxA = 1.0 / (focal * u_resolution.y);
  float graze = 1e3, gT = 0.0;
  int steps = lowP ? 44 : 64;
  for (int i = 0; i < 64; i++) {
    if (i >= steps) break;
    vec3 p = ro + rd * t;
    if (rd.y > 0.0 && p.y > maxH) { escaped = true; break; }
    float d = p.y - hM(p.xz);
    float gr = d / (t * pxA);
    if (gr < graze) { graze = gr; gT = t; }
    if (d < 0.0012 * t) {
      // secant refinement between the last two samples
      hit = mix(pt, t, clamp(pd / max(pd - d, 1e-4), 0.0, 1.0));
      break;
    }
    pt = t;
    pd = d;
    t += lowP ? d * 0.5 + 0.009 * t + 0.006 : d * 0.42 + 0.006 * t + 0.004;
    if (t > R_TMAX) { escaped = true; break; }
  }
  // out of steps while still skimming distant ground: call it ground, so far
  // summits never float on a strip of sky
  // Out of steps while still skimming the ground (low sun-grazing rays over dunes
  // and far ridgelines): finish with a short, coarse march instead of giving up,
  // so distant summits never float on a strip of sky.
  if (hit < 0.0 && !escaped) {
    for (int i = 0; i < 26; i++) {
      vec3 p = ro + rd * t;
      if (rd.y > 0.0 && p.y > maxH) { escaped = true; break; }
      float d = p.y - hM(p.xz);
      float gr = d / (t * pxA);
      if (gr < graze) { graze = gr; gT = t; }
      if (d < 0.004 * t) { hit = t; break; }
      t += max(d * 0.9, 0.025 * t);
      if (t > R_TMAX) { escaped = true; break; }
    }
    // still undecided and heading down with no water plane to catch it: far, fogged ground
    if (hit < 0.0 && !escaped && rd.y < 0.0 && wl <= 0.0) hit = R_TMAX;
  }

  // --- water plane ---------------------------------------------------------
  float tw = -1.0;
  if (wl > 0.0 && rd.y < -0.0005) {
    tw = (ro.y - wl) / -rd.y;
    if (tw > R_TMAX || (hit > 0.0 && hit < tw)) tw = -1.0;
  }

  vec3 col;
  if (tw > 0.0) {
    vec3 p = ro + rd * tw;
    vec2 wq = p.xz + u_frac.xy;
    float foot = tw * 1.3 / (focal * u_resolution.y);
    float rip = 1.0 - smoothstep(0.015, 0.16, foot * 9.0);
    vec2 w1 = noised(wq * 6.5 + vec2(u_time * 0.28, u_time * 0.18), u_cell.xy * 7 + 3).yz;
    vec2 w2 = noised(wq * 15.0 - vec2(u_time * 0.4, u_time * 0.25), u_cell.xy * 15 + 11).yz;
    vec3 wn = normalize(vec3((w1 * 0.026 + w2 * 0.012) * rip, 1.0).xzy);
    vec3 rr = reflect(rd, wn);
    rr.y = abs(rr.y);
    vec3 refl = rangeSky(rr);
    refl = mix(refl, u_skyMid * 1.2 + u_horizon * 0.4, cirrus(rr) * 0.35);

    // mirrored ridgelines: smooth analytical transition into fogged silhouette
    float rtm = 0.08;
    float rhit = 0.0;
    int rsteps = lowP ? 9 : 18;
    for (int i = 0; i < 18; i++) {
      if (i >= rsteps) break;
      vec3 q = p + rr * rtm;
      if (q.y > maxH) break;
      float d = q.y - hM(q.xz);
      if (d < 0.008 * (tw + rtm)) { rhit = smoothstep(0.012 * (tw + rtm), -0.002, d); break; }
      rtm += lowP ? d * 0.8 + 0.05 : d * 0.55 + 0.025;
      if (rtm > 9.0) break;
    }
    vec3 sil = mix(u_c0, u_c1, 0.4) * (u_skyMid * 0.9 + u_horizon * 0.25) * (0.35 + u_sky.z * 0.5);
    refl = mix(refl, rangeFog(sil, rr, tw + rtm, 0.3), rhit * 0.84);

    float depthW = clamp((wl - hM(p.xz)) * 7.0, 0.0, 1.0);
    vec3 body = mix(vec3(0.05, 0.2, 0.2) * (0.3 + u_sky.z), u_skyTop * 0.4, depthW) * (0.5 + u_sky.z * 0.5);
    float fres = 0.22 + 0.78 * pow(1.0 - max(dot(-rd, wn), 0.0), 4.0);
    col = mix(body, refl, fres);
    float sunPow = mix(1.0, 0.5, u_sky.w) * smoothstep(-0.05, 0.03, u_sun.y) * (1.0 - 0.75 * ov);
    col += u_sunCol * pow(max(dot(rr, u_sun), 0.0), 160.0) * 1.8 * sunPow * (0.8 + u_bass * 0.3);
    // shoreline foam
    col += (u_horizon * 0.4 + 0.25) * (1.0 - smoothstep(0.0, 0.07, depthW)) * 0.22 * u_sky.z;
    col = rangeFog(col, rd, tw, wl);
  } else if (hit > 0.0) {
    vec3 p = ro + rd * hit;
    float foot = hit * 1.3 / (focal * u_resolution.y);
    if (lowP) foot *= 1.6; // fewer fine octaves in the normal: the cheap path
    float e = max(foot * 2.0, 0.0009);
    float h0 = hH(p.xz, foot);
    float hx = hH(p.xz + vec2(e, 0.0), foot);
    float hz = hH(p.xz + vec2(0.0, e), foot);
    vec3 n = normalize(vec3(h0 - hx, e, h0 - hz));
    float hn = h0 / max(u_pA.x, 0.01);

    // soft sun shadow: four coarse probes toward the light
    float sh = 1.0;
    float st = 0.05;
    int sprobes = lowP ? 2 : 4;
    for (int i = 0; i < 4; i++) {
      if (i >= sprobes) break;
      vec3 q = p + u_sun * st + vec3(0.0, 0.012, 0.0);
      float d = q.y - hM(q.xz);
      sh = min(sh, clamp(d * 11.0 / st + 0.4, 0.0, 1.0));
      st = st * 2.3 + 0.06;
    }

    // drifting cloud shadows: the cloud deck's pattern, cast down along the sun onto the ground
    vec2 cxz = p.xz + u_frac.xy + u_sun.xz / max(u_sun.y, 0.18) * max(1.1 - p.y, 0.0) + vec2(u_time * 0.012, u_time * 0.004);
    float deck = noiset(cxz * 2.0, u_cell.xy * 2);
    float cloudSh = 1.0 - 0.5 * smoothstep(0.5, 0.72, deck) * (1.0 - 0.7 * ov) * smoothstep(0.02, 0.12, u_sun.y);
    sh *= cloudSh;

    float moon = u_sky.w;
    float sunPow = mix(1.7, 0.6, moon) * smoothstep(-0.06, 0.04, u_sun.y) * (1.0 - 0.6 * ov);
    // Crest tops seen edge-on are thinner than a pixel; lit at full strength they alias into a
    // string of beads along every dune ridge, so direct light eases off at grazing view angles.
    float nv = clamp(dot(n, -rd), 0.0, 1.0);
    float dif = clamp(dot(n, u_sun), 0.0, 1.0) * sh * mix(0.3, 1.0, smoothstep(0.02, 0.28, nv));
    float amb = 0.5 + 0.5 * n.y;
    float bounce = clamp(dot(n, normalize(vec3(-u_sun.x, 0.3, -u_sun.z))), 0.0, 1.0);

    // materials
    // sub-pixel grain and strata fade to their mean
    float fineK = 1.0 - smoothstep(0.006, 0.02, foot);
    float grain = fineK > 0.0 ? mix(0.5, noiset((p.xz + u_frac.xy) * 37.0, u_cell.xy * 37 + 5), fineK) : 0.5;
    float slope = n.y;
    vec3 alb = mix(u_c0, u_c1, smoothstep(u_pC.z - 0.12, u_pC.z + 0.18, hn + (grain - 0.5) * 0.18) * 0.85 + (1.0 - smoothstep(0.55, 0.82, slope)) * 0.5);
    // sedimentary strata (mesa)
    float strata = mix(0.5, sin(p.y * 46.0 + grain * 1.6) * 0.5 + 0.5, 1.0 - smoothstep(0.012, 0.04, foot));
    alb = mix(alb, alb * mix(0.72, 1.22, strata), u_pC.y * (1.0 - smoothstep(0.75, 0.95, slope)));
    // cap: snow on shallow high slopes, or lit crests
    float cap = smoothstep(u_pB.x - 0.06, u_pB.x + 0.1, hn + (grain - 0.5) * 0.14) * smoothstep(0.52, 0.78, slope);
    alb = mix(alb, u_c2, cap);
    // beach / wet margin just above the waterline
    if (wl > 0.0) {
      float shore = 1.0 - smoothstep(0.0, 0.035, p.y - wl);
      alb = mix(alb, mix(alb * 0.55, vec3(0.62, 0.55, 0.42), 0.5), shore * 0.7);
    }
    alb *= 0.9 + grain * 0.2;
    // dunes: fine wind ripples running across the slopes (whole waves per cell, so they never seam)
    if (u_pD.y > 0.5 && fineK > 0.0) {
      vec2 wq = p.xz + u_frac.xy;
      float rip = sin(6.2832 * (40.0 * wq.x + 29.0 * wq.y) + grain * 2.5 + sin(6.2832 * (3.0 * wq.x - 2.0 * wq.y)) * 2.0);
      alb *= 1.0 + 0.07 * rip * fineK * smoothstep(0.55, 0.85, n.y);
    }

    // crevice darkening from the fine octaves the march did not see
    float occ = clamp(0.62 + (h0 - hM(p.xz)) * 22.0 / max(u_pA.x, 0.2), 0.3, 1.05);
    // warm amber on the sunlit ridges, cool indigo in the valleys' shade
    vec3 lin = u_sunCol * vec3(1.06, 1.0, 0.9) * dif * sunPow * 1.5;
    lin += mix(u_skyMid * 1.2, u_skyTop * 1.4, 0.4) * amb * occ * (0.4 + u_sky.z * 0.8) * mix(vec3(1.0), vec3(0.84, 0.88, 1.16), (1.0 - dif) * u_sky.z);
    lin += u_horizon * bounce * occ * 0.38 * u_sky.z;
    // cool fill from behind the camera keeps shadowed faces readable
    lin += u_skyTop * clamp(dot(n, normalize(vec3(-fw.x, 0.35, -fw.z))), 0.0, 1.0) * 0.5 * (0.4 + u_sky.z);
    col = alb * lin;
    // snow sparkle under the moon / rim light toward the sun
    col += u_sunCol * cap * pow(max(dot(reflect(rd, n), u_sun), 0.0), 12.0) * 0.25 * sh * sunPow * fineK;
    col = rangeFog(col, rd, hit, p.y);
    // The last stretch before the draw distance dissolves into the sky behind it, so the far
    // skyline (marched coarsely) reads as haze rather than a row of teeth.
    float far = smoothstep(0.34, 0.92, hit / R_TMAX);
    if (far > 0.0) {
      vec3 sk = rangeSky(normalize(vec3(rd.x, abs(rd.y) + 0.012, rd.z)));
      sk = mix(sk, rangeHaze(), 0.45);
      col = mix(col, sk, far);
    }
  } else {
    col = rangeSky(rd);
    float ci = cirrus(rd);
    ci = mix(ci, 0.35 + 0.65 * ci, u_rangeX.x * smoothstep(0.0, 0.1, rd.y));
    float sd = max(dot(rd, u_sun), 0.0);
    vec3 ciCol = mix(u_skyMid * 1.15 + u_horizon * 0.25, u_sunCol, 0.25 + 0.6 * pow(sd, 5.0)) * (0.55 + u_sky.z * 0.7);
    col = mix(col, ciCol, ci * 0.5);
    col = rEvent(col, rd, focal);
    // horizon haze so distant ridges dissolve into the sky rather than cut out
    col = mix(col, rangeHaze(), exp(-max(rd.y, 0.0) * 26.0) * 0.45);
    // v5.3: a sky pixel the ray only just cleared takes a little of the fogged ridge it skimmed, so far
    // silhouettes come out smooth rather than stair-stepped
    if (graze < 1.6 && gT > 0.0) {
      vec3 sil = mix(u_c0, u_c1, 0.4) * (u_skyMid * 0.9 + u_horizon * 0.25) * (0.35 + u_sky.z * 0.5);
      sil = rangeFog(sil, rd, gT, ro.y + rd.y * gT);
      col = mix(col, sil, (1.0 - smoothstep(0.0, 1.6, graze)) * 0.5 * smoothstep(0.06, 0.3, gT / R_TMAX));
    }
  }
  // v5.3: a soft bloom round the sun as it nears the horizon, spilling a little over the ridges
  {
    float sd = max(dot(rd, u_sun), 0.0);
    float low = smoothstep(0.32, 0.03, u_sun.y) * smoothstep(-0.1, 0.0, u_sun.y) * (1.0 - 0.7 * u_sky.w) * (1.0 - 0.75 * ov) * (1.0 - 0.6 * u_rain);
    col += u_sunCol * (pow(sd, 14.0) * 0.10 + pow(sd, 90.0) * 0.12) * low;
  }
  col = rFleet(col, ro, rd, tw > 0.0 ? tw : (hit > 0.0 ? hit : 1e9), tw, focal, max(smoothstep(0.2, 0.6, u_sky.x), u_onCall));
  col = rDiscover(col, ro, rd, tw > 0.0 ? tw : (hit > 0.0 ? hit : 1e9), focal);
  // exposure + a touch of saturation: the shared filmic curve is tuned for the flat postcards
  col *= 1.5;
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 1.14);
  return col;
}
`;
