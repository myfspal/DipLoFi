/**
 * WORLD 8 — DEEP FIELD
 * An endless, very slow fall into a nebula. Built as a Shepard-tone zoom: a
 * fixed number of octave layers whose scale slides continuously; the coarsest
 * layer fades out as it grows past the frame while a new finest layer fades in
 * behind everything. Each layer's identity is (zoom wraps + layer index), so
 * the picture is continuous across every wrap and never repeats.
 *
 * The same layer stack carries the stars and the occasional galaxy, so they
 * stream outward with true depth parallax as the camera advances.
 *
 *   u_cell.x / u_frac.x = zoom wraps / zoom fraction      u_frac.y = roll angle
 *   u_cell.yz           = lattice offset from the cable code
 *   u_pA = (hue bias, nebula density, dust, galaxy presence)
 */

export const DEEP_FIELD = `
const int DF_N = 8;

vec3 dfHue(float h) { return 0.56 + 0.44 * cos(TAU * (h + vec3(0.0, 0.33, 0.67))); }

vec3 renderDeepField(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0) - u_pointer * 0.014;
  float ca = cos(u_frac.y);
  float sa = sin(u_frac.y);
  p = mat2(ca, sa, -sa, ca) * p;
  float zf = u_frac.x;
  float pxScale = u_resolution.y / 1080.0;

  float dens = 0.0;
  float hue = 0.0;
  float fil = 0.0;
  float dust = 0.0;
  float wsum = 0.0;
  vec2 warp = vec2(0.0);
  vec3 stars = vec3(0.0);
  vec3 galaxies = vec3(0.0);

  for (int i = 0; i < DF_N; i++) {
    float l = float(i) - zf;                                  // continuous depth level
    float w = smoothstep(-1.0, 0.5, l) * (1.0 - smoothstep(float(DF_N) - 2.8, float(DF_N) - 1.0, l));
    if (w <= 0.0) continue;
    int k = u_cell.x + i;
    float ang = float(k & 7) * (TAU / 8.0) + 0.4;
    float cs = cos(ang);
    float sn = sin(ang);
    mat2 R = mat2(cs, sn, -sn, cs);
    float mult = exp2(l) * 1.25;
    ivec2 o = ivec2(int(hashI(k * 3 + 1) * 251.0), int(hashI(k * 3 + 2) * 251.0)) + u_cell.yz;

    // --- gas: coarse layers bend the finer ones (domain warp) ---------------
    vec2 q = R * (p + warp * 0.22) * mult;
    float amp = w * exp2(-0.66 * l);
    float n = noiset(q, o);
    float m = noiset(q + vec2(3.7, 1.3), o + ivec2(57, 113));
    dens += amp * mix(n, 1.0 - abs(2.0 * n - 1.0), 0.3);
    hue += amp * m;
    fil += amp * (1.0 - abs(2.0 * n - 1.0));
    dust += amp * noiset(q * 2.0 + vec2(9.1, 4.4), o * 2 + ivec2(131, 29));
    wsum += amp;
    warp += (vec2(n, m) - 0.5) * amp / mult * 2.2;

    // --- stars: one jittered star per lattice cell ---------------------------
    vec2 qs = R * p * mult;
    float D = 4.5;
    vec2 g = qs * D;
    vec2 ci = floor(g);
    vec2 f = g - ci;
    ivec2 sid = ivec2(ci) + ivec2(k * 131, k * 17) + u_cell.zy;
    float rnd = hashI2(sid);
    float near = exp2(-0.85 * l);
    float ws = smoothstep(-1.0, 0.5, l) * (1.0 - smoothstep(3.0, 4.4, l));
    if (rnd < 0.34 && ws > 0.0) {
      vec2 spos = vec2(hashI2(sid + ivec2(3, 9)), hashI2(sid + ivec2(11, 5))) * 0.64 + 0.18;
      float cellPx = u_resolution.y / (D * mult);
      float d = length(f - spos) * cellPx;
      float mag = pow(hashI2(sid + ivec2(23, 41)), 3.6);
      float r = max(0.8, (0.75 + mag * 2.0 * near) * pxScale);
      float tw = 0.88 + 0.12 * sin(u_time * (0.9 + rnd * 5.0) + rnd * 60.0) * (1.0 + u_highs);
      float core = exp(-d * d / (r * r)) * (0.22 + mag * 2.4) * min(near, 2.2);
      float halo = mag * near * exp(-d / (5.0 * pxScale + 1.0)) * 0.3;
      // faint diffraction cross on the brightest few
      vec2 dv = abs(f - spos) * cellPx / (pxScale + 0.5);
      halo += mag * mag * near * (exp(-dv.x * 0.09 - dv.y * 1.6) + exp(-dv.y * 0.09 - dv.x * 1.6)) * 0.3;
      vec3 tint = mix(vec3(0.68, 0.8, 1.0), vec3(1.0, 0.8, 0.58), hashI2(sid + ivec2(7, 7)));
      stars += tint * (core * tw + halo) * ws;
    }

    // --- a few island universes on a sparser lattice -------------------------
    vec2 gg = qs * 0.9;
    vec2 gi = floor(gg);
    vec2 gf = gg - gi;
    ivec2 gid = ivec2(gi) + ivec2(k * 71, k * 193) + u_cell.yz * 3;
    float gr = hashI2(gid);
    if (gr < 0.1 + 0.2 * u_pA.w && ws > 0.0) {
      vec2 gp = gf - (vec2(hashI2(gid + ivec2(1, 2)), hashI2(gid + ivec2(5, 3))) * 0.36 + 0.32);
      float ga = hashI2(gid + ivec2(9, 4)) * PI;
      float gc = cos(ga);
      float gs = sin(ga);
      vec2 gv = mat2(gc, gs, -gs, gc) * gp;
      gv.y *= 1.8 + 2.6 * hashI2(gid + ivec2(2, 8));
      float rr = dot(gv, gv);
      float arms = 0.72 + 0.28 * sin(atan(gv.y, gv.x) * 2.0 + sqrt(rr) * 62.0);
      float disk = exp(-rr * 230.0) * arms;
      float core = exp(-rr * 4200.0);
      vec3 gcol = mix(vec3(0.62, 0.74, 1.0), u_accent, 0.35) * disk * 0.5 + vec3(1.0, 0.9, 0.74) * core * 1.1;
      galaxies += gcol * ws * min(near, 1.6);
    }
  }

  float inv = 1.0 / max(wsum, 1e-3);
  float d = dens * inv;
  float h = hue * inv;
  float f3 = fil * inv;
  float neb = smoothstep(0.43, 0.74, d + (u_pA.y - 0.85) * 0.22);
  float filament = pow(clamp(f3 * 1.3, 0.0, 1.0), 3.0);
  float lane = smoothstep(0.52, 0.7, dust * inv) * u_pA.z * 0.8;

  vec3 colA = mix(u_accent, dfHue(u_pA.x), 0.5);
  vec3 colB = mix(u_horizon, dfHue(u_pA.x + 0.38), 0.45);
  vec3 colC = mix(u_skyMid * 2.2, dfHue(u_pA.x + 0.7), 0.4);
  vec3 nebCol = mix(colA, colB, smoothstep(0.38, 0.62, h));
  nebCol = mix(nebCol, colC, smoothstep(0.55, 0.8, 1.0 - d) * 0.6);

  // background wash takes the time-of-day sky, kept very dark
  vec3 col = mix(u_skyTop * 0.5, u_skyMid * 0.42, smoothstep(0.3, 0.7, d)) + u_horizon * 0.05 * smoothstep(0.35, 0.6, h);
  vec3 emission = nebCol * (neb * 0.5 + neb * filament * 1.15 + pow(neb, 3.0) * 0.25);
  emission += vec3(1.0, 0.95, 0.88) * pow(neb, 5.0) * filament * 0.5;
  emission *= (0.85 + u_sky.z * 0.45) * (1.0 + u_bass * 0.1);
  col += emission * (1.0 - 0.82 * lane);
  col *= 1.0 - 0.45 * lane * (1.0 - neb);

  float veil = 1.0 - 0.6 * lane - 0.35 * neb;
  col += stars * veil * (0.8 + 0.45 * u_sky.x + u_energy * 0.15) * (1.0 - u_rain * 0.35);
  col += galaxies * veil * 0.8;
  return col * 1.35;
}
`;
