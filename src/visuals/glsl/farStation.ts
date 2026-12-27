/**
 * WORLD 16 — FAR STATION (v5 WO-1.4, Direction A "The Ring"; docs/v5/FAR-STATION-CONCEPT.md)
 * The farthest embassy there is: a ring station on a slow orbit around a ringed gas giant. Everything is
 * analytic (no raymarching): an orthographic sphere for the planet with its rings as a tilted plane (each
 * shadows the other), and the station drawn as layered 2D shapes in its own frame, back to front.
 *
 *   u_fsA = (sun angle in radians, planet spin phase, slow drift in minutes, low power 0/1)
 *   u_fsB = (window band 0..1, Quiet hours: share of windows out 0..1, Post One / handover glow 0..1, mast beacon 0..1)
 *   u_fsC = (seconds since a sprint finished or -1, sprint progress or -1, motion 0/1, break 0/1)
 *   u_fsD = (unease dim 0..1, close pass 0..1, hull glint 0..1, station in the planet's shadow 0..1)
 *   u_fsE = (share of the screen's height under the control bar, eased; 0 in Zen, 0, 0, 0)
 *
 * No flags, seals or emblems; nothing shaped like a real agency's or a franchise's station.
 */

export const FAR_STATION = `
uniform vec4 u_fsA;
uniform vec4 u_fsB;
uniform vec4 u_fsC;
uniform vec4 u_fsD;
uniform vec4 u_fsE;
uniform vec4 u_fsF;   // the encounter (fsEncounters.ts): kind, phase 0..1, seconds in, fade

int fsKind() { return int(u_fsF.x + 0.5); }
// how much of an encounter shows: its fade, only while that kind is on
float fsOn(int k) { return fsKind() == k ? u_fsF.w : 0.0; }

vec3 fsSunDir() {
  float a = u_fsA.x;
  return normalize(vec3(cos(a), 0.22, sin(a)));
}

// --- the planet: centre and radius in screen units (1 = screen height), fitted to the aspect ----------------
void fsPlanetFrame(float aspect, out vec2 c, out float r) {
  float wide = clamp((aspect - 0.6) / 1.0, 0.0, 1.0);
  c = vec2(mix(0.10, 0.27, wide) * min(aspect, 1.8), mix(-0.25, -0.16, wide));
  r = mix(0.21, 0.44, wide);
}

// the ring plane's normal (planet frame): seen at a shallow angle, tilted a little
const vec3 FS_RN = vec3(-0.16, 0.94, 0.30);
const float FS_RIN = 1.32;
// the consular dock's height in the station's frame: on a boom slung under the ring from the spindle (the
// ring turns; the spindle and the dock do not)
const float FS_DOCK_Y = -0.30;
const float FS_ROUT = 2.25;

// Shiny pass: the inner moon, a small grey-ochre world on a slightly inclined orbit just inside the rings,
// once round in about seventeen minutes. Planet frame (units of the planet's radius, +z toward us).
const float FS_MOON_R = 0.052;
vec3 fsMoonPos() {
  vec3 N = normalize(FS_RN + vec3(0.0, 0.0, 0.10));            // a few degrees off the ring plane
  vec3 e1 = normalize(vec3(N.y, -N.x, 0.0));
  vec3 e2 = cross(N, e1);
  float ph = u_fsA.z * (TAU / 17.0) + 3.3;
  return 1.17 * (cos(ph) * e1 + sin(ph) * e2);
}
// the moon's disc at d (planet frame, screen plane): colour (premultiplied) and coverage
vec3 fsMoonDisc(vec2 d, vec3 M, vec3 L, float aa, out float a) {
  vec2 m = (d - M.xy) / FS_MOON_R;
  float m2 = dot(m, m);
  a = clamp((1.0 - sqrt(m2)) * FS_MOON_R / aa, 0.0, 1.0);
  if (a <= 0.0) return vec3(0.0);
  vec3 n = vec3(m, sqrt(max(0.0, 1.0 - m2)));
  float k = noise(m * 3.1 + 7.0) * 0.6 + noise(m * 7.3 - 3.0) * 0.4;
  float crater = smoothstep(0.62, 0.7, noise(m * 5.2 + 1.7)) * 0.35;
  vec3 alb = mix(vec3(0.38, 0.38, 0.38), vec3(0.56, 0.55, 0.53), k) * (1.0 - crater);
  float ndl = dot(n, L);
  vec3 c = alb * smoothstep(-0.04, 0.25, ndl) * (0.25 + 0.85 * max(ndl, 0.0));
  // the night side takes the storm giant's light (it lies toward the planet's centre)
  c += alb * vec3(0.10, 0.18, 0.28) * max(dot(n, normalize(vec3(-M.xy, -M.z * 0.5))), 0.0) * 0.35;
  c *= 0.75 + 0.25 * pow(n.z, 0.5);
  return c * a;
}

// The ring: a faint inner ring, a bright middle ring, the main gap, a thin outer gap and fine ringlets,
// patchy and clumped (the grittier storm giant, 19 Dec 2026); v5.3 cuts the main gap sharp and clean.
float fsRingDensity(float rr) {
  if (rr < FS_RIN || rr > FS_ROUT) return 0.0;
  float x = (rr - FS_RIN) / (FS_ROUT - FS_RIN);
  float bands = 0.55 + 0.45 * noise(vec2(rr * 26.0, 3.7));
  bands *= 0.75 + 0.25 * noise(vec2(rr * 90.0, 11.0));
  bands *= 0.85 + 0.15 * noise(vec2(rr * 200.0, 7.0));
  float gap = smoothstep(0.0035, 0.0, abs(x - 0.62) - 0.02);          // the main gap: a crisp, clean cut
  float gap2 = smoothstep(0.004, 0.0, abs(x - 0.9) - 0.004);          // a thin outer gap
  float inner = smoothstep(0.0, 0.08, x) * (0.45 + 0.55 * smoothstep(0.05, 0.3, x));
  float outer = smoothstep(1.0, 0.86, x);
  // fine ringlets, faded out where they would be finer than a pixel
  float fine = 0.82 + 0.18 * sin(rr * 380.0 + noise(vec2(rr * 50.0, 2.0)) * 4.0) * clamp(1.0 - fwidth(rr) * 70.0, 0.0, 1.0);
  float mid = 0.8 + 0.45 * smoothstep(0.24, 0.32, x) * smoothstep(0.6, 0.52, x);
  float faint = mix(0.4, 1.0, smoothstep(0.16, 0.24, x));
  float clump = 0.5 + 0.5 * noise(vec2(rr * 14.0, 9.0));
  return clamp(bands * fine * mid * faint * inner * outer * clump * (1.0 - gap * 0.99) * (1.0 - gap2 * 0.85), 0.0, 1.0);
}

float fsWrap(float a) { return a - TAU * floor((a + PI) / TAU); }

// An oval storm in (lon, lat): returns the distance in oval units, and in 'e' a coordinate swirled
// toward the centre for its texture.
float fsOval(float lat, float lon, float lat0, float lon0, vec2 size, float spinAmt, out vec2 e) {
  float dl = fsWrap(lon - lon0) * cos(lat0);
  e = vec2(dl / size.x, (lat - lat0) / size.y);
  float r = length(e);
  float a = spinAmt * exp(-r * r * 1.6);
  e = mat2(cos(a), sin(a), -sin(a), cos(a)) * e;
  return r;
}

// The storm giant's clouds (v5.3, cool cosmic): charcoal-indigo, deep slate-blue and icy silver-teal bands
// that flow and curl into eddies where they meet, fine filaments along them, a great storm with a dark
// collar (the spin brings it round about every 26 minutes), a string of small pale ovals and hazy poles,
// under a cold, hard grade. 'emit' is the storm's
// lightning, which shows on the night side; it holds still under reduced motion.
float fsBandNoise(vec2 p, float low) {
  return low > 0.5 ? (noise(p) * 0.67 + noise(p * 2.03 + 17.1) * 0.33) : fbm(p);
}

vec3 fsBands(float lat, float lon, float low, out vec3 emit) {
  emit = vec3(0.0);
  vec3 teal = vec3(0.10, 0.11, 0.21);    // charcoal-indigo
  vec3 amber = vec3(0.24, 0.33, 0.47);   // deep slate-blue
  vec3 blue = vec3(0.30, 0.46, 0.52);    // icy silver-teal
  vec3 cream = vec3(0.60, 0.68, 0.75);   // pale ice
  vec2 q = vec2(lon * 1.6, lat * 3.0);
  vec2 w1 = vec2(fsBandNoise(q * 1.7 + vec2(0.0, 3.1), low), fsBandNoise(q * 1.7 + vec2(5.2, 1.3), low)) - 0.5;
  vec2 q2 = q + w1 * vec2(0.9, 0.16);
  float w = fsBandNoise(q2, low) - 0.5;
  float b = lat * 7.5 + w * 1.15;
  // eddies where the bands meet: the flow curls along each boundary
  float eddy = fsBandNoise(q2 * vec2(5.0, 13.0) + 2.0, low) - 0.5;
  b += eddy * 1.1 * pow(abs(cos(b)), 2.0);
  float s = 0.5 + 0.5 * sin(b);
  float s2 = 0.5 + 0.5 * sin(b * 2.3 + 1.7);
  vec3 col = mix(teal, amber, smoothstep(0.36, 0.72, s));
  col = mix(col, blue, smoothstep(0.55, 0.95, s2) * 0.75);
  col = mix(col, cream, smoothstep(0.86, 1.0, s) * 0.3);
  // fine filaments drawn out along the flow, strongest where the bands shear
  float fil = fsBandNoise(q2 * vec2(9.0, 34.0) + vec2(eddy * 3.0, 0.0), low) - 0.5;
  float fil2 = low > 0.5 ? 0.0 : noise(vec2(lon * 40.0 + eddy * 8.0 + fil * 6.0, lat * 260.0)) - 0.5;
  float shear = 0.5 + 0.5 * pow(abs(cos(b)), 1.5);
  col *= 0.9 + 0.22 * fil * shear + 0.12 * fil2;
  col = mix(col, cream, smoothstep(0.18, 0.3, fil) * shear * 0.18);
  // the poles: a cold haze
  float pole = smoothstep(0.85, 1.3, abs(lat));
  col = mix(col, vec3(0.14, 0.17, 0.22) * (0.9 + 0.2 * noise(vec2(lon * 6.0, lat * 30.0))), pole * 0.75);
  // the great storm: a deep sapphire core with pale arms, slowly turning, inside a dark collar, with a pale wake
  vec2 e;
  float r = fsOval(lat, lon, -0.24, 0.42, vec2(0.25, 0.105), 3.2, e);
  float arms = mix(0.5, 0.5 + 0.5 * sin(atan(e.y, e.x) * 2.0 + length(e) * 7.0), smoothstep(0.0, 0.45, length(e)));
  float tex = fsBandNoise(e * 2.6 + 7.0, low) * 0.6 + arms * 0.4;
  vec3 storm = mix(vec3(0.06, 0.10, 0.24), vec3(0.42, 0.62, 0.74), smoothstep(0.35, 0.85, tex) * smoothstep(1.0, 0.1, r));
  col = mix(col, col * 0.4, smoothstep(0.75, 1.0, r) * smoothstep(1.6, 1.0, r));
  col = mix(col, storm, smoothstep(1.0, 0.7, r) * 0.92);
  float wake = smoothstep(0.0, -2.8, e.x) * smoothstep(0.9, 0.0, abs(e.y)) * (fsBandNoise(vec2(lon * 12.0, lat * 40.0), low) - 0.35);
  col = mix(col, cream, clamp(wake, 0.0, 1.0) * 0.5 * step(1.0, r));
  // lightning: now and then a flash in one cloud cell of the storm, striking and fading; each cell
  // keeps its own time, so they never strobe together. Under reduced motion they hold still.
  if (r < 1.0) {
    // laid out in the storm's own oval, not the swirled coordinate, so a flash stays a flash
    vec2 g = vec2(fsWrap(lon - 0.42) * cos(-0.24) / 0.25, (lat + 0.24) / 0.105) * 3.0;
    ivec2 cell = ivec2(floor(g));
    float tt = u_time * 0.8 * u_fsC.z + hashI2(cell + ivec2(0, 401)) * 9.0;
    float hh = hashI2(cell + ivec2(int(floor(tt)) * 17, 400));
    vec2 gc = fract(g) - 0.5 - (vec2(fract(hh * 31.0), fract(hh * 57.0)) - 0.5) * 0.5;
    float flash = step(0.84, hh) * exp(-dot(gc, gc) * 16.0) * exp(-fract(tt) * 6.0) * (0.6 + fract(hh * 13.0));
    emit = vec3(0.62, 0.72, 1.0) * smoothstep(0.95, 0.3, r) * flash * 1.6;
  }
  // a string of small pale ovals along one belt
  for (int k = 0; k < 6; k++) {
    vec2 e2;
    float r2 = fsOval(lat, lon, 0.37, float(k) * 1.05 + 0.15, vec2(0.05, 0.03), 1.2, e2);
    if (r2 > 1.6) continue;
    float ft = 0.6 + 0.4 * fsBandNoise(e2 * 3.0 + float(k), low);
    col = mix(col, col * 0.88, smoothstep(0.7, 1.0, r2) * smoothstep(1.5, 1.0, r2));
    col = mix(col, vec3(0.62, 0.70, 0.76), smoothstep(1.0, 0.3, r2) * 0.4 * ft);
  }
  // the grade: cold, hard and a little dark
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 0.82);
  return pow(col, vec3(1.18)) * 0.92;
}

// Planet and rings, depth-ordered. Returns colour; 'cover' is how much of the sky behind is hidden.
vec3 fsPlanet(vec2 p, float aspect, vec3 L, out float cover) {
  vec2 c; float R;
  fsPlanetFrame(aspect, c, R);
  vec2 d = (p - c) / R;
  float r2 = dot(d, d);
  float aa = 1.5 / (u_resolution.y * R);
  vec3 col = vec3(0.0);
  cover = 0.0;

  // ring point under this pixel (orthographic view along -z)
  vec3 N = normalize(FS_RN);
  float rz = -(d.x * N.x + d.y * N.y) / N.z;
  vec3 P = vec3(d, rz);
  float rr = length(P);
  float dens = fsRingDensity(rr);
  vec3 ringCol = vec3(0.0);
  float ringA = 0.0;
  if (dens > 0.0) {
    // the planet's shadow on the ring, with a wide soft edge: how close the ray toward the sun passes the centre.
    // The rings stay faintly visible inside it: a crisp black slice read as rings cut off along a straight line.
    float b = dot(P, L);
    float miss = sqrt(max(dot(P, P) - b * b, 0.0));
    float shade = b < 0.0 ? mix(0.26, 1.0, smoothstep(0.72, 1.12, miss)) : 1.0;
    // sunlight on a thin ring goes with the angle it strikes; with the sun behind, a faint forward glow
    float behind = max(-L.z, 0.0);
    float lit = 0.06 + 0.95 * sqrt(abs(dot(N, L))) * (1.0 - 0.75 * behind) + 0.22 * behind * behind;
    ringCol = mix(vec3(0.50, 0.60, 0.72), vec3(0.80, 0.86, 0.93), smoothstep(0.25, 0.75, noise(vec2(rr * 40.0, 1.0)))) * lit * shade;   // pale ice and silver
    ringA = clamp(dens * 0.85, 0.0, 0.92);
    // encounter: the ring catches the sun in one slow travelling glint
    float rg = fsOn(9);
    if (rg > 0.0) {
      float gx = mix(-2.4, 2.4, u_fsF.y);
      float g = exp(-pow((d.x - gx) / 0.16, 2.0)) * (0.55 + 0.45 * noise(vec2(rr * 70.0, d.x * 9.0)));
      ringCol += vec3(1.0, 0.88, 0.70) * g * 1.5 * rg * shade;
      ringA = clamp(ringA + g * 0.25 * rg * dens, 0.0, 0.95);
    }
  }

  float sz = sqrt(max(0.0, 1.0 - r2));
  bool ringFront = r2 >= 1.0 || rz > sz;

  // the inner moon: behind the planet it goes first, in front it goes over the disc but under the near ring
  vec3 M = fsMoonPos();
  float moonA;
  vec3 moonC = fsMoonDisc(d, M, L, aa, moonA);
  if (M.z < 0.0) { col = moonC; cover = moonA; }

  // the back half of the ring first (only where the planet does not hide it)
  if (dens > 0.0 && !ringFront && r2 >= 1.0) { col = col * (1.0 - ringA) + ringCol * ringA; cover = cover + ringA * (1.0 - cover); }

  float edge = clamp((1.0 - sqrt(r2)) / aa, 0.0, 1.0);
  if (edge > 0.0) {
    vec3 n = vec3(d, sz);
    // axial tilt, then spin
    vec3 nb = n;
    float tc = cos(0.32), ts = sin(0.32);
    nb.xy = mat2(tc, ts, -ts, tc) * nb.xy;
    float lat = asin(clamp(nb.y, -1.0, 1.0));
    float lon = atan(nb.x, nb.z) + u_fsA.y;
    vec3 storm;
    vec3 base = fsBands(lat, lon, u_fsA.w, storm);
    float ndl = dot(n, L);
    float day = smoothstep(-0.06, 0.32, ndl);
    float limb = pow(max(sz, 0.0), 0.42);
    // the ring's shadow across the face
    float t = -dot(n, N) / dot(L, N);
    float rs = 0.0;
    if (t > 0.0) { vec3 Q = n + L * t; rs = fsRingDensity(length(Q)) * 0.75; }
    // shiny pass: the moon's shadow, a small dark spot with a soft edge, when it is sunward of the face
    float tm = dot(M - n, L);
    float ms = 0.0;
    if (tm > 0.0) ms = smoothstep(FS_MOON_R * 1.15, FS_MOON_R * 0.7, length(M - n - L * tm));
    vec3 lit = base * day * limb * (1.0 - rs) * (1.0 - 0.85 * ms) * 1.05;
    // and a warm band along the terminator, where the light comes in low through the haze
    lit += base * vec3(0.85, 0.62, 0.45) * exp(-pow((ndl - 0.03) / 0.09, 2.0)) * 0.24 * limb * (1.0 - rs);
    vec3 night = base * 0.025 + vec3(0.01, 0.015, 0.03);
    vec3 pc = lit + night * (1.0 - day);
    pc += storm * smoothstep(0.2, -0.1, ndl) * limb;   // the lightning, after dark
    // encounter: an aurora round the pole, a slow green-violet curtain, brightest on the night side
    float au = fsOn(8);
    if (au > 0.0) {
      float env = smoothstep(0.0, 0.25, u_fsF.y) * smoothstep(1.0, 0.7, u_fsF.y);
      float lonA = lon - u_fsA.y;
      float rays = 0.55 + 0.45 * sin(lonA * 38.0 + noise(vec2(lonA * 6.0, u_fsF.z * 0.08)) * 6.0);
      float band = exp(-pow((lat - 1.10) / 0.07, 2.0)) * rays;
      float top = exp(-pow((lat - 1.18) / 0.06, 2.0));
      pc += (vec3(0.25, 1.0, 0.55) * band + vec3(0.55, 0.30, 1.0) * top * 0.6) * env * au * (0.25 + 0.9 * (1.0 - day)) * 0.6;
    }
    // encounter: lights on the primary, one after another along a belt, steady, then gone together
    float pl = fsOn(11);
    if (pl > 0.0) {
      float lon0 = u_fsA.y - u_fsF.z * 0.004;   // where the belt faced when they came on
      vec3 lc = vec3(0.0);
      for (int k = 0; k < 7; k++) {
        float on = smoothstep(0.08 + float(k) * 0.06, 0.12 + float(k) * 0.06, u_fsF.y) * smoothstep(0.92, 0.72, u_fsF.y);
        float lk = lon0 + 0.30 + (float(k) - 3.0) * 0.12 + sin(float(k) * 2.3) * 0.02;
        float latk = 0.30 + sin(float(k) * 1.7) * 0.035;
        vec2 dd = vec2(fsWrap(lon - lk) * cos(latk), lat - latk);
        float r2l = dot(dd, dd);
        lc += vec3(0.85, 0.95, 1.0) * on * (exp(-r2l / 0.00006) * 1.4 + exp(-r2l / 0.0016) * 0.18);
      }
      pc += lc * pl * limb * (0.45 + 0.9 * (1.0 - day));
    }
    // atmosphere: a crisp electric-cyan edge on the lit limb over a soft ice-blue scatter, faint all round
    float fres = pow(1.0 - sz, 3.0);
    float edgeLine = pow(1.0 - sz, 9.0);
    float rimLit = smoothstep(-0.25, 0.4, dot(normalize(vec3(d, 0.0)), L) + L.z * 0.3);
    pc += vec3(0.16, 0.36, 0.52) * fres * (0.15 + 1.1 * rimLit) * 0.55;
    pc += vec3(0.30, 0.85, 1.0) * edgeLine * rimLit * 0.9;
    // the unlit limb catches sunlight through the atmosphere when the sun is behind
    pc += vec3(0.28, 0.55, 0.90) * fres * smoothstep(0.0, -0.7, L.z) * rimLit * 0.6;
    col = mix(col, pc, edge);
    cover = max(cover, edge);
  }
  if (M.z >= 0.0 && moonA > 0.0) { col = col * (1.0 - moonA) + moonC; cover = max(cover, moonA); }
  // halo just outside the disc
  if (r2 > 0.98) {
    float h = exp(-(sqrt(r2) - 1.0) * 42.0);   // fading smoothly into the black
    float sideLit = smoothstep(-0.3, 0.6, dot(normalize(d), normalize(L.xy + 1e-4)) * length(L.xy) + max(-L.z, 0.0) * 0.8);
    col += vec3(0.14, 0.42, 0.72) * h * (0.04 + 0.5 * sideLit) * (1.0 - cover);
    float au = fsOn(8);
    if (au > 0.0) {
      // the curtain stands above the limb by the north pole (the pole sits on the limb, up and to the right)
      float env = smoothstep(0.0, 0.25, u_fsF.y) * smoothstep(1.0, 0.7, u_fsF.y);
      vec2 pole = vec2(0.315, 0.949);
      float near = smoothstep(0.80, 0.98, dot(normalize(d), pole));
      float hgt = sqrt(r2) - 1.0;
      float rays = 0.5 + 0.5 * sin(atan(d.y, d.x) * 140.0 + noise(vec2(atan(d.y, d.x) * 30.0, u_fsF.z * 0.1)) * 5.0);
      vec3 ac = mix(vec3(0.25, 1.0, 0.55), vec3(0.55, 0.30, 1.0), smoothstep(0.02, 0.09, hgt));
      col += ac * near * rays * exp(-hgt * 22.0) * smoothstep(0.0, 0.01, hgt) * env * au * 0.35 * (1.0 - cover);
    }
  }
  // the front half of the ring over everything
  if (dens > 0.0 && ringFront) { col = mix(col, ringCol, ringA); cover = max(cover, ringA); }
  return col;
}

// --- the station ---------------------------------------------------------------------------------------------
// Station frame: x right, y up, ring radius 1. 'sun' is how much sunlight reaches it (0 in the planet's shadow).

float fsWin(float theta, float rows, float level, float quietOut, float seed) {
  // Clustered window bays (dark bulkheads break up the strip so it reads as a real habitat deck, not uniform ticks)
  float bay = hashI2(ivec2(int(floor(theta * 11.0)) + 211, int(seed) + 31));
  float bayOpen = smoothstep(0.22, 0.34, bay);
  float cell = floor(theta * rows);
  float h = hashI2(ivec2(int(cell) + 4000, int(seed)));
  float on = step(h, (0.20 + 0.72 * level) * (0.25 + 0.95 * bayOpen));
  on *= step(quietOut, hashI2(ivec2(int(cell) + 9000, int(seed) + 7)));
  // the night watch: one window stays on, whatever happens
  if (abs(cell - 17.0) < 0.5 && seed < 1.5) on = 1.0;
  float f = fract(theta * rows);
  float w = 0.14 + 0.16 * hashI2(ivec2(int(cell) + 1300, int(seed) + 5));
  return on * smoothstep(w, w + 0.12, f) * smoothstep(1.0 - w, 1.0 - w - 0.12, f);
}

// Shiny pass: the deck's plating. Plates of slightly different tone in rows round the ring, a few dark
// service hatches and vents, and the outer lip catching the light; it all settles to its average where a
// plate would be smaller than a pixel. a = angle round the ring (turning with it), rr = ellipse radius.
float fsDeck(float a, float rr, float W, float aaR) {
  float u = a * 96.0 / TAU;
  float v = (rr - (1.0 - W)) / W * 2.0;
  ivec2 pc = ivec2(floor(u), floor(v));
  float h = hashI2(pc + ivec2(311, 17));
  float tone = 0.82 + 0.26 * h;
  vec2 f = vec2(fract(u), fract(v));
  float seam = 1.0 - 0.22 * (smoothstep(0.08, 0.0, min(f.x, 1.0 - f.x)) + smoothstep(0.1, 0.0, min(f.y, 1.0 - f.y)));
  float hatch = step(0.9, h) * step(abs(f.x - 0.5), 0.28) * step(abs(f.y - 0.5), 0.26);   // a dark hatch or vent
  float lip = smoothstep(0.82, 1.0, (rr - (1.0 - W)) / W);                                // the outer lip, lit
  float detail = 1.0 - smoothstep(0.3, 0.75, aaR * 96.0 / TAU);                           // gone where plates are sub-pixel
  return mix(0.92, tone * seam * (1.0 - 0.55 * hatch), detail) + 0.22 * lip;
}

// The deck's panel seams (v5.3): thin dark lines between the 40 plates and one along the middle of the deck.
float fsSeams(float a, float rr, float aa) {
  float f = abs(fract(a * 40.0 / TAU) - 0.5) * 2.0;                 // 1 at a seam
  float across = 1.0 - smoothstep(0.90, 0.97, f);
  float along = aaFill(abs(rr - 0.945) - 0.0015, fwidth(rr) + 1e-5);
  return mix(0.55, 1.0, across) * (1.0 - 0.4 * along);
}
// A sharp rim of sunlight along the deck's outer edge where it faces the sun.
float fsRim(float th, float rr, float aa, vec3 L) {
  vec3 n = vec3(cos(th), 0.0, -sin(th));
  float face = smoothstep(0.1, 0.6, dot(n, L));
  return aaFill(abs(rr - 0.996) - 0.003, fwidth(rr) + 1e-5) * face * 0.9;
}

// A spoke's sunlit edge: a thin line on the side that faces the sun.
float fsSpokeRim(vec2 q, vec2 tip, float d, float aa, vec3 L) {
  float h = clamp(dot(q, tip) / dot(tip, tip), 0.0, 1.0);
  vec2 off = q - tip * h;
  float side = smoothstep(0.0, 0.5, dot(normalize(off + 1e-6), normalize(L.xy + 1e-4)));
  return aaFill(abs(d + aa * 0.7) - aa * 0.45, aa * 0.6) * side * 0.7;
}

// A navigation light (v5.3): a white-hot pinpoint core of a pixel or two inside a tight, restrained halo of
// its colour. 'd2' is the squared distance, 'aa' about 1.6 pixels in the same units.
vec3 fsPin(vec3 c, float d2, float aa) {
  float core = exp(-d2 / (aa * aa * 0.4 + 0.000001));
  float halo = exp(-d2 / (aa * aa * 2.2 + 0.000004));
  return mix(c, vec3(1.0), 0.7) * core * 1.8 + c * halo * 0.9;
}

vec3 fsStation(vec2 q, float aa, vec3 L, float sun, out float cover) {
  cover = 0.0;
  vec3 col = vec3(0.0);
  float t = u_time;
  float motion = u_fsC.z;
  float win = u_fsB.x;
  float quietOut = u_fsB.y;
  // encounter: CODEL inbound, and every module lights at once
  float codel = fsOn(7) * smoothstep(0.64, 0.72, u_fsF.y);
  win = mix(win, 1.2, codel);
  quietOut *= 1.0 - codel;
  // encounter: a reception at the Residence
  float recep = fsOn(6) * smoothstep(0.03, 0.15, u_fsF.y) * smoothstep(1.0, 0.86, u_fsF.y);

  const float B = 0.26;     // the ring seen from a little above: ellipse y squash
  const float W = 0.11;     // radial width of the ring's deck
  const float H = 0.085;    // height of the walls
  vec3 hull = vec3(0.54, 0.58, 0.65);
  // Real orbital chiaroscuro: deep crushed shadows next to crisp sunlit edges, with cool planet bounce
  // catching strictly the underside/right side that faces the storm giant's cyan atmospheric limb.
  float planetBounce = pow(clamp(0.36 + 0.56 * q.x - 0.55 * q.y, 0.0, 1.0), 1.45) * (1.0 - 0.42 * u_fsD.w);
  vec3 hullDark = vec3(0.016, 0.020, 0.032) + vec3(0.048, 0.115, 0.20) * planetBounce;
  vec3 rimCol = vec3(0.72, 0.88, 1.0);   // the cool blue-silver of hard sunlight on an edge
  vec3 warm = vec3(1.0, 0.60, 0.28);     // sodium
  vec3 ops = vec3(0.76, 0.90, 1.0);      // rare cool ops-room windows

  // The ring turns once in about nine minutes.
  float spin = t * 0.012 * motion;
  float topLit = sun * (0.14 + 0.86 * clamp(L.y * 1.65 + 0.35, 0.0, 1.0)) + 0.12 * planetBounce;
  // Analytic shadow cast by the ring deck down across the lower spindle when lit from above
  float ringSpindleShade = 1.0 - 0.78 * smoothstep(-0.08, -0.22, q.y) * smoothstep(-0.52, -0.34, q.y) * smoothstep(-0.15, 0.35, L.y);

  // ellipse coordinates
  vec2 e = vec2(q.x, q.y / B);
  float rr = length(e);
  float th = atan(e.y, e.x);
  bool far = q.y > 0.0;

  // --- far half: top deck behind the hub, and the inner wall facing us (slightly dimmed for depth)
  float ai = 1.0 - W;
  float xi = q.x / ai;
  if (abs(xi) < 1.0) {
    float yTop = B * ai * sqrt(1.0 - xi * xi);
    if (q.y < yTop + aa && q.y > yTop - H) {
      float a = clamp((yTop - q.y) / H, 0.0, 1.0);
      float m = aaFill(abs(q.y - (yTop - H * 0.5)) - H * 0.5, aa);
      float thw = atan(sqrt(1.0 - xi * xi), xi) + spin;
      float lit = sun * 0.28 * (0.35 + 0.65 * dot(normalize(vec3(-xi, 0.0, -0.4)), L));
      vec3 wc = (hullDark * 0.75 + hull * lit * 0.55) * (0.85 + 0.15 * (1.0 - a));
      float band = smoothstep(0.24, 0.38, a) * smoothstep(0.84, 0.68, a);
      float w1 = fsWin(thw / TAU, 64.0, win, quietOut, 1.0) * band;
      float isOps = step(0.84, hashI2(ivec2(int(floor(thw * 64.0 / TAU)), 19)));
      wc += mix(warm, ops, isOps) * w1 * (0.48 + 0.42 * win);
      col = mix(col, wc, m);
      cover = max(cover, m);
    }
  }
  // far deck (top face, slightly cooler/dimmer with distance)
  if (far) {
    float m = aaFill(abs(rr - (1.0 - W * 0.5)) - W * 0.5, aa / B);
    if (m > 0.0) {
      vec3 dc = hullDark * 0.8 + hull * topLit * 0.82 * fsDeck(th + spin, rr, W, aa) * fsSeams(th + spin, rr, aa);
      dc += rimCol * fsRim(th, rr, aa, L) * sun * 0.85;
      col = mix(col, dc, m);
      cover = max(cover, m);
    }
  }

  // --- the bracing ring: a slim second rim inside the deck
  const float BR = 0.80;
  float brace = aaFill(abs(rr - BR) - 0.011, aa / B);
  if (far && brace > 0.0) { col = mix(col, hullDark * 0.8 + hull * topLit * 0.62, brace); cover = max(cover, brace); }

  // --- far spokes (tapered double-rail trusses behind the spindle, dimmer than near spokes)
  for (int k = 0; k < 6; k++) {
    float ph = float(k) * 1.0471976 - spin;
    if (sin(ph) < 0.0) continue;
    vec2 tip = vec2(cos(ph), sin(ph) * B) * (1.0 - W);
    vec2 dirS = normalize(tip + 1e-6);
    vec2 perpS = vec2(-dirS.y, dirS.x);
    float lenS = length(tip);
    float along = clamp(dot(q, dirS) / max(lenS, 1e-4), 0.0, 1.0);
    float halfW = mix(0.013, 0.0085, along);
    float rail1 = sdSeg2(q, perpS * halfW, tip + perpS * (halfW * 0.6)) - 0.0028;
    float rail2 = sdSeg2(q, -perpS * halfW, tip - perpS * (halfW * 0.6)) - 0.0028;
    float crossB = max((abs(fract(along * 9.0) - 0.5) - 0.225) * lenS / 9.0, abs(dot(q, perpS)) - halfW);   // solid plates, open gaps between
    float d = min(min(rail1, rail2), max(crossB, sdSeg2(q, vec2(0.0), tip) - halfW));
    float m = aaFill(d, aa);
    if (m > 0.0) {
      col = mix(col, hullDark * 0.75 + hull * topLit * 0.52 + rimCol * fsSpokeRim(q, tip, d, aa, L) * sun * 0.5, m);
      cover = max(cover, m);
    }
    vec2 lp = tip * 0.55;
    col += fsPin(warm, dot(q - lp, q - lp), aa) * 0.34 * (0.4 + 0.6 * win) * (1.0 - quietOut * 0.8);
  }
  // spindle (with analytic ring-deck shadow across lower waist and dome shadow at top collar)
  {
    float d = sdBox2(q - vec2(0.0, -0.06), vec2(0.032, 0.70));
    float m = aaFill(d, aa);
    float side = 0.5 + 0.5 * clamp(q.x / 0.032, -1.0, 1.0);
    float sunS = sun * ringSpindleShade;
    vec3 sc = hullDark + hull * sunS * mix(0.10, 0.92, side * clamp(L.x * 0.5 + 0.5, 0.0, 1.0) + (1.0 - side) * clamp(-L.x * 0.5 + 0.5, 0.0, 1.0)) * 0.85;
    float cx = clamp(q.x / 0.032, -1.0, 1.0);
    sc += hull * sunS * 0.45 * exp(-pow((cx - clamp(L.x, -0.8, 0.8) * 0.72) / 0.24, 2.0));
    float seg = fract((q.y + 0.06) / 0.105);
    sc *= 1.0 - 0.42 * smoothstep(0.06, 0.0, min(seg, 1.0 - seg));
    sc += warm * 0.4 * step(0.6, hashI(int(floor((q.y + 0.06) / 0.105)) + 50)) * aaFill(length(vec2(q.x, (seg - 0.5) * 0.105)) - 0.006, aa) * (1.0 - quietOut * 0.7);
    col = mix(col, sc, m); cover = max(cover, m);
    // collars (dome casts subtle shadow onto upper collar)
    float domeShade = 1.0 - 0.55 * smoothstep(0.58, 0.65, q.y) * smoothstep(-0.08, 0.08, -q.x * sign(L.x + 1e-4));
    float c1 = aaFill(sdRBox2(q - vec2(0.0, 0.62), vec2(0.075, 0.035), 0.01), aa);
    float c2 = aaFill(sdRBox2(q - vec2(0.0, -0.74), vec2(0.085, 0.04), 0.01), aa);
    float hub = aaFill(sdRBox2(q, vec2(0.095, 0.05), 0.02), aa);
    vec3 cc = hullDark + hull * topLit * domeShade * ringSpindleShade * 0.92;
    col = mix(col, cc, max(c1, max(c2, hub))); cover = max(cover, max(c1, max(c2, hub)));
    // collar windows
    float cw = step(0.5, fract(q.x * 40.0 + 0.25)) * aaFill(abs(q.y - 0.62) - 0.008, aa) * step(abs(q.x), 0.06);
    col += warm * cw * 0.5 * (0.4 + 0.6 * win) * (1.0 - quietOut);
    // spindle lift car
    float lp = 0.5 + 0.5 * clamp(sin(t * (TAU / 120.0) * motion + 1.3) * 1.6, -1.0, 1.0);
    vec2 lc = vec2(0.0, mix(-0.68, 0.56, lp));
    float car = aaFill(sdRBox2(q - lc, vec2(0.026, 0.02), 0.006), aa) * step(0.06, abs(lc.y));
    col = mix(col, hullDark + hull * sunS * 0.6 + warm * 0.55 * step(abs(q.y - lc.y), 0.008) * (1.0 - quietOut * 0.7), car);
    col += warm * exp(-dot(q - lc, q - lc) / 0.0012) * 0.06 * (1.0 - quietOut * 0.7);
    cover = max(cover, car);
  }

  // --- the chancery under its dome, at the top of the spindle; a band of warm windows round it
  {
    vec2 dq = vec2(q.x / 0.12, (q.y - 0.665) / 0.085);
    float er = length(dq);
    float dm = aaFill((er - 1.0) * 0.085, aa) * smoothstep(-aa, aa, q.y - 0.665);
    float base = aaFill(sdRBox2(q - vec2(0.0, 0.658), vec2(0.132, 0.014), 0.006), aa);
    if (dm > 0.0) {
      vec3 dn = vec3(dq, sqrt(max(0.0, 1.0 - er * er)));
      float lit = max(dot(normalize(dn), L), 0.0) * sun;
      vec3 dc = hullDark + hull * (0.18 + 1.05 * lit);
      dc += vec3(1.0) * pow(lit, 18.0) * 0.35;                         // a soft highlight
      float wb = smoothstep(0.16, 0.22, dq.y) * smoothstep(0.42, 0.36, dq.y) * step(0.3, fract(dq.x * 7.0 + 0.5));
      dc += warm * wb * (0.5 + 0.5 * win) * (1.0 - quietOut * 0.6);    // the chancery keeps a light on
      col = mix(col, dc, dm); cover = max(cover, dm);
    }
    col = mix(col, hullDark + hull * topLit * 0.85, base); cover = max(cover, base);
  }

  // --- radiator fins: two pale pairs low on the spindle
  for (int k = 0; k < 2; k++) {
    float y0 = -0.40 - float(k) * 0.10;
    for (int sgn = -1; sgn <= 1; sgn += 2) {
      float x = float(sgn) * q.x - 0.034;
      float y = q.y - y0 - x * 0.28;
      float fm = aaFill(max(abs(y) - 0.011, abs(x - 0.075) - 0.075), aa) * 0.75;
      col = mix(col, vec3(0.62, 0.65, 0.70) * (0.25 + 0.75 * sun) * 0.75, fm); cover = max(cover, fm);
    }
  }

  // --- shiny pass: two solar wings off the lower spindle, dark cells in a fine frame; when the sun's angle
  // is right a soft glint slides across the cells
  {
    float g0 = 0.5 + 0.5 * sin(u_fsA.x * 2.0 + 0.6);
    for (int sgn = -1; sgn <= 1; sgn += 2) {
      vec2 aq = vec2(float(sgn) * q.x - 0.05, q.y + 0.63 - (float(sgn) * q.x) * 0.06);
      if (aq.x > -0.01 && aq.x < 0.62 && abs(aq.y) < 0.05) {
        float wing = aaFill(max(abs(aq.y) - 0.038, abs(aq.x - 0.33) - 0.27), aa);
        float strut = aaFill(max(abs(aq.y) - 0.004, abs(aq.x - 0.14) - 0.14), aa);
        vec2 cg = vec2((aq.x - 0.06) / 0.54 * 12.0, (aq.y + 0.038) / 0.076 * 2.0);
        vec2 cf = fract(cg);
        float frame = max(smoothstep(0.1, 0.0, min(cf.x, 1.0 - cf.x)), smoothstep(0.08, 0.0, min(cf.y, 1.0 - cf.y)));
        frame = mix(frame, 0.25, smoothstep(0.3, 0.65, aa * 12.0 / 0.54));
        vec3 cell = (vec3(0.035, 0.05, 0.11) + vec3(0.12, 0.16, 0.3) * sun * 0.35) * (0.8 + 0.4 * hashI2(ivec2(floor(cg)) + ivec2(sgn * 31, 5)));
        cell += vec3(0.75, 0.82, 1.0) * exp(-pow((aq.x / 0.62 - g0) / 0.12, 2.0)) * sun * 0.35;   // the glint
        vec3 wcol = mix(cell, hullDark + hull * sun * 0.7, frame * 0.8);
        col = mix(col, hullDark + hull * sun * 0.6, strut); cover = max(cover, strut);
        col = mix(col, wcol, wing * step(0.06, aq.x)); cover = max(cover, wing * step(0.06, aq.x));
      }
    }
  }

  // --- comms mast: a boom up and to the right, one dish, a beacon at its tip
  vec2 m0 = vec2(0.03, 0.64), m1 = vec2(0.36, 0.98);
  {
    float d = sdSeg2(q, m0, m1) - 0.007;
    float m = aaFill(d, aa);
    col = mix(col, hullDark + hull * sun * 0.6, m); cover = max(cover, m);
    vec2 dq = rot2(-0.55) * (q - (m1 + vec2(-0.05, -0.03)));
    float dish = sdBox2(vec2(dq.x, dq.y - dq.x * dq.x * 3.2), vec2(0.095, 0.011));
    dish = min(dish, sdSeg2(dq, vec2(0.0), vec2(0.0, 0.07)) - 0.004);    // the feed
    float dm = aaFill(dish, aa);
    col = mix(col, hullDark + hull * sun * 0.9, dm); cover = max(cover, dm);
  }

  // --- consular dock: a module beside the ring on a boom slung under it from the spindle (the ring turns
  // over the boom; the spindle and the dock do not), a green approach light
  {
    float d = sdBox2(q - vec2(0.63, FS_DOCK_Y), vec2(0.6, 0.009));
    float box = sdRBox2(q - vec2(1.26, FS_DOCK_Y), vec2(0.04, 0.03), 0.01);
    float m = aaFill(min(d, box), aa);
    col = mix(col, hullDark + hull * sun * 0.7, m); cover = max(cover, m);
  }

  // --- a break: the shuttle comes in and idles at the consular dock
  float dock = u_fsC.w;
  if (dock > 0.01) {
    vec2 sp0 = vec2(1.38 + (1.0 - dock) * 0.9, FS_DOCK_Y + (1.0 - dock) * 0.25);
    vec2 sq = q - sp0;
    float body = sdRBox2(sq, vec2(0.075, 0.022), 0.018);
    float fin = sdSeg2(sq, vec2(0.04, 0.0), vec2(0.075, 0.035)) - 0.006;
    float m = aaFill(min(body, fin), aa) * smoothstep(0.0, 0.3, dock);
    col = mix(col, hullDark + hull * sun * 0.75, m); cover = max(cover, m);
    float cab = aaFill(sdBox2(sq - vec2(-0.03, 0.004), vec2(0.022, 0.005)), aa) * m;
    col += warm * cab * 0.6;
  }

  // --- the Residence: a small sphere on a tether, amber windows
  vec2 rc = vec2(-1.30, 0.30);
  {
    float tether = sdSeg2(q, vec2(-0.07, 0.63), rc + vec2(0.07, 0.02)) - 0.0035;   // off the upper collar, over the ring
    float tm = aaFill(tether, aa);
    col = mix(col, hullDark + hull * sun * 0.5, tm); cover = max(cover, tm);
    vec2 sq = (q - rc) / 0.095;
    float s2 = dot(sq, sq);
    float sm = aaFill((sqrt(s2) - 1.0) * 0.095, aa);
    if (sm > 0.0) {
      vec3 sn = vec3(sq, sqrt(max(0.0, 1.0 - s2)));
      vec3 sc = hullDark + hull * sun * max(dot(sn, L), 0.0) * 0.95;
      float band = aaFill(abs(sq.y + 0.05) - 0.12, 0.08) * step(0.5, fract(sq.x * 4.0 + 0.5));
      sc += warm * band * 0.5 * (0.35 + 0.65 * win) * (1.0 - quietOut * 0.8);
      // the reception: every window lit, and a slow sweep of light running round them
      float sweepX = mix(-1.1, 1.1, fract(u_fsF.y * 2.5));
      sc += warm * band * recep * (1.1 + 1.8 * exp(-pow((sq.x - sweepX) / 0.2, 2.0)));
      col = mix(col, sc, sm); cover = max(cover, sm);
    }
    col += warm * exp(-dot(q - rc, q - rc) / 0.04) * 0.3 * recep;
  }

  // --- the near spokes, in front of the spindle and hub
  for (int k = 0; k < 6; k++) {
    float ph = float(k) * 1.0471976 - spin;
    if (sin(ph) >= 0.0) continue;
    vec2 tip = vec2(cos(ph), sin(ph) * B) * (1.0 - W);
    vec2 dirS = normalize(tip + 1e-6);
    vec2 perpS = vec2(-dirS.y, dirS.x);
    float lenS = length(tip);
    float along = clamp(dot(q, dirS) / max(lenS, 1e-4), 0.0, 1.0);
    float halfW = mix(0.0145, 0.0095, along);
    float rail1 = sdSeg2(q, perpS * halfW, tip + perpS * (halfW * 0.62)) - 0.0032;
    float rail2 = sdSeg2(q, -perpS * halfW, tip - perpS * (halfW * 0.62)) - 0.0032;
    float crossB = max((abs(fract(along * 9.0) - 0.5) - 0.225) * lenS / 9.0, abs(dot(q, perpS)) - halfW);   // solid plates, open gaps between
    float d = min(min(rail1, rail2), max(crossB, sdSeg2(q, vec2(0.0), tip) - halfW));
    float m = aaFill(d, aa) * smoothstep(-aa, aa, sdRBox2(q, vec2(0.095, 0.05), 0.02));
    if (m > 0.0) { col = mix(col, hullDark + hull * topLit * 0.88 + rimCol * fsSpokeRim(q, tip, d, aa, L) * sun, m); cover = max(cover, m); }
    vec2 lp = tip * 0.55;
    col += fsPin(warm, dot(q - lp, q - lp), aa) * 0.45 * (0.4 + 0.6 * win) * (1.0 - quietOut * 0.8);
  }

  // --- near half: the bracing ring, then the deck and the outer wall, over the hub and spindle
  if (!far && brace > 0.0) { col = mix(col, hullDark + hull * topLit * 0.85, brace); cover = max(cover, brace); }
  if (!far) {
    float m = aaFill(abs(rr - (1.0 - W * 0.5)) - W * 0.5, aa / B);
    if (m > 0.0) {
      vec3 dc = hullDark + hull * topLit * fsDeck(th + spin, rr, W, aa) * fsSeams(th + spin, rr, aa);
      dc += rimCol * fsRim(th, rr, aa, L) * sun;
      col = mix(col, dc, m); cover = max(cover, m);
    }
  }
  {
    float xo = q.x;
    if (abs(xo) < 1.0) {
      float yTop = -B * sqrt(1.0 - xo * xo);
      float m = aaFill(abs(q.y - (yTop - H * 0.5)) - H * 0.5, aa);
      if (m > 0.0) {
        float a = clamp((yTop - q.y) / H, 0.0, 1.0);
        vec3 nrm = normalize(vec3(xo, -0.22 + (a - 0.5) * 0.35, sqrt(1.0 - xo * xo)));
        float lit = sun * clamp(0.08 + 0.92 * dot(nrm, L), 0.0, 1.0);
        float thw = atan(-sqrt(1.0 - xo * xo), xo) + spin;
        vec3 wc = hullDark + hull * lit * 0.92;
        wc *= 0.84 + 0.16 * step(0.5, fract(thw * 72.0 / TAU));
        wc *= mix(0.45, 1.0, 1.0 - smoothstep(0.88, 0.97, abs(fract(thw * 72.0 / TAU) - 0.5) * 2.0));
        float plH = hashI2(ivec2(int(floor(thw * 72.0 / TAU)) + 700, int(floor(a * 3.0))));
        wc *= 0.80 + 0.36 * plH;
        wc *= 1.0 - 0.58 * step(0.92, plH) * step(abs(fract(thw * 72.0 / TAU) - 0.5), 0.32);
        vec3 hv = normalize(L + vec3(0.0, 0.0, 1.0));
        wc += vec3(0.88, 0.92, 1.0) * pow(max(dot(nrm, hv), 0.0), 48.0) * sun * 0.62;
        wc += vec3(0.14, 0.28, 0.44) * max(dot(nrm, normalize(vec3(0.75, -0.45, 0.45))), 0.0) * 0.18 * (1.0 - 0.6 * u_fsD.w);
        float faceSun = clamp(dot(nrm, L), 0.0, 1.0);
        wc += rimCol * sun * (0.12 + 0.88 * faceSun) * aaFill(a * H - aa * 1.2, aa * 0.6) * 0.85;
        float band = smoothstep(0.18, 0.26, a) * smoothstep(0.46, 0.38, a);
        float band2 = smoothstep(0.56, 0.64, a) * smoothstep(0.84, 0.76, a);
        float ops1 = step(0.82, hashI2(ivec2(int(floor(thw * 80.0 / TAU)), 41)));
        float ops2 = step(0.86, hashI2(ivec2(int(floor(thw * 96.0 / TAU)), 53)));
        wc += mix(warm, ops, ops1) * fsWin(thw / TAU, 80.0, win * 0.82, quietOut, 2.0) * band * 0.62 * (0.4 + 0.6 * win);
        wc += mix(warm, ops, ops2) * fsWin(thw / TAU, 96.0, win * 0.58, quietOut, 3.0) * band2 * 0.4 * (0.4 + 0.6 * win);
        // the one mark on the hull: a brass glint, once per orbit (u_fsD.z)
        float g = exp(-pow((xo - 0.42) * 22.0, 2.0)) * band;
        wc += vec3(1.0, 0.82, 0.5) * g * u_fsD.z * 0.9;
        col = mix(col, wc, m); cover = max(cover, m);
      }
    }
  }

  // --- asymmetric rotating rim pods/tanks so the ring breaks out of a pure geometric ellipse
  for (int k = 0; k < 4; k++) {
    float pa = float(k) * 1.57 + 0.52 + (k == 2 ? 0.35 : 0.0) - spin;
    float s = sin(pa);
    float nearK = 1.0 - smoothstep(-0.2, 0.2, s);   // 1 on the near half, 0 on the far half: eased, so a pod never jumps at the ring's ends
    vec2 rp = vec2(cos(pa) * 1.03, s * B * 1.03 - H * 0.52 * nearK);
    float dep = mix(0.68, 1.0, nearK);
    float clear = s < 0.0 ? 1.0 : 1.0 - aaFill(sdBox2(q - vec2(0.0, -0.06), vec2(0.032, 0.70)), aa);   // a far pod passes behind the spindle
    float pm = aaFill(sdRBox2(q - rp, vec2(0.036, 0.017) * (k % 2 == 0 ? 1.0 : 0.78), 0.006), aa) * clear;
    if (pm > 0.0) {
      vec3 pc = hullDark + hull * sun * (0.28 + 0.65 * clamp(cos(pa) * L.x + 0.3, 0.0, 1.0)) * dep;
      col = mix(col, pc, pm);
      cover = max(cover, pm);
    }
    if (k == 0 || k == 3) {
      // small outer sensor antenna stub
      vec2 atTip = rp + normalize(vec2(cos(pa), s * 0.3)) * 0.052;
      float ant = aaFill(sdSeg2(q, rp, atTip) - 0.002, aa) * clear;
      col = mix(col, hullDark + hull * sun * 0.6 * dep, ant);
      cover = max(cover, ant);
    }
  }

  // --- work pod creeping along the near wall (scaled smaller so the station reads colossal)
  {
    float px = sin(t * (TAU / 300.0) * motion + 0.8) * 0.72;
    float py = -B * sqrt(1.0 - px * px) - H * 0.35;
    vec2 pq = q - vec2(px, py - 0.020);
    float pod = aaFill(sdRBox2(pq, vec2(0.012, 0.0075), 0.004), aa);
    col = mix(col, hullDark + hull * (0.16 + 0.65 * sun), pod); cover = max(cover, pod);
    float dirP = cos(t * (TAU / 300.0) * motion + 0.8) >= 0.0 ? 1.0 : -1.0;
    vec2 lq = q - vec2(px + dirP * 0.013, py - 0.020);
    col += fsPin(vec3(0.95, 0.97, 1.0), dot(lq, lq), aa) * 0.58;
    float wash = exp(-pow((q.x - px - dirP * 0.04) / 0.04, 2.0)) * exp(-pow((q.y - py + 0.01) / 0.032, 2.0)) * step(0.0, (q.x - px) * dirP);
    col += vec3(0.6, 0.65, 0.7) * wash * 0.09;
  }
  // welding on the far deck now and then: short bursts of a blue-white spark (it turns with the ring)
  {
    float k = floor(t / 12.0);
    float burst = step(0.55, hashI(int(k) + 77)) * step(t - k * 12.0, 2.6) * motion;
    if (burst > 0.0) {
      float ph = 2.1 + hashI(int(k) + 5) * 0.9 - spin;
      vec2 wp = vec2(cos(ph), sin(ph) * B) * (1.0 - W * 0.4);
      float fl = step(0.45, hashI(int(floor(t * 18.0)) + 13));
      float wd = dot(q - wp, q - wp);
      col += (fsPin(vec3(0.7, 0.85, 1.0), wd, aa) * 1.1 + vec3(0.7, 0.85, 1.0) * exp(-wd / 0.0009) * 0.08) * fl * burst * step(0.0, sin(ph));
    }
  }

  // --- shiny pass: a tug works the consular dock, once in every 150 s: in from the planet side, a minute at
  // the dock, away up and out. A white lamp and a slow red one; never while the shuttle is in.
  {
    float tc = mod(t, 150.0);
    if (tc < 110.0 && dock < 0.01 && motion > 0.5) {
      vec2 dk = vec2(1.40, FS_DOCK_Y - 0.01);
      vec2 a0 = vec2(3.4, -1.25), a2 = vec2(2.6, 1.6);
      float inT = smoothstep(0.0, 38.0, tc), outT = smoothstep(72.0, 110.0, tc);
      vec2 tp = tc < 72.0 ? mix(a0, dk, inT * inT * (3.0 - 2.0 * inT)) : mix(dk, a2, outT * outT);
      // it comes in from far off, so it grows as it nears and fades in and out at the ends of its run
      float tsz = tc < 72.0 ? mix(0.4, 1.0, inT) : mix(1.0, 0.55, outT);
      float tf = smoothstep(0.0, 6.0, tc) * smoothstep(110.0, 102.0, tc);
      vec2 tq = (q - tp) / tsz;
      float body = aaFill(sdRBox2(tq, vec2(0.034, 0.014), 0.008), aa / tsz) * tf;
      col = mix(col, hullDark + hull * (0.15 + 0.7 * sun), body); cover = max(cover, body);
      col += warm * body * 0.35 * step(abs(tq.y), 0.004) * step(tq.x, 0.0);
      col += fsPin(vec3(0.95, 0.97, 1.0), dot(tq - vec2(0.036, 0.0), tq - vec2(0.036, 0.0)) * tsz * tsz, aa) * 0.7 * tf;
      col += fsPin(vec3(1.0, 0.3, 0.25), dot(tq - vec2(-0.036, 0.012), tq - vec2(-0.036, 0.012)) * tsz * tsz, aa) * 0.7 * tf * (0.3 + 0.7 * pow(0.5 + 0.5 * sin(t * (TAU / 5.0)), 2.0));
      // a short blue push from the thrusters while it moves
      float mv = (tc < 38.0 || tc > 72.0) ? 1.0 : 0.0;
      vec2 back = tc < 72.0 ? normalize(dk - a0) : normalize(a2 - dk);
      vec2 eq = tq + back * 0.05;
      col += vec3(0.45, 0.65, 1.0) * exp(-dot(eq, eq) / (aa * aa * 6.0 + 0.00008)) * 0.35 * mv * tf;
    }
  }

  // --- lights (added on top, never covering)
  // running lights on the rim: a slow breath each, about nine seconds, never in step (no blinking: quick
  // flashes belong to events)
  for (int k = 0; k < 6; k++) {
    float ph = float(k) * 1.0471976 - spin;
    vec2 lp = vec2(cos(ph), sin(ph) * B) * 1.0 + vec2(0.0, -H * 0.5 * step(sin(ph), 0.0));
    float br = 0.5 + 0.5 * sin(t * (TAU / 9.0) * motion + float(k) * 2.4);
    float blink = mix(0.5, 0.15 + 0.85 * br * br, motion);
    float behind = step(0.0, sin(ph)) * step(abs(cos(ph)), 0.9); // far side hidden behind the hub at the centre
    vec3 lc = (k % 2 == 0) ? vec3(1.0, 0.32, 0.25) : vec3(0.35, 1.0, 0.5);
    col += fsPin(lc, dot(q - lp, q - lp), aa) * blink * 0.9 * (1.0 - behind * 0.6);
  }
  // consular approach light: green, steady breathing
  col += fsPin(vec3(0.35, 1.0, 0.55), dot(q - vec2(1.31, FS_DOCK_Y), q - vec2(1.31, FS_DOCK_Y)), aa) * (0.6 + 0.4 * sin(t * (TAU / 7.0) * motion));
  // Post One: one steady white light at the main airlock. It never goes out.
  vec2 po = vec2(0.0, -0.79);
  float poD = dot(q - po, q - po);
  // the answering light (kind 15): once the far post has given its three, Post One gives three back
  float pw = (u_fsF.y - 0.80) / 0.06;
  float po3 = fsOn(15) * step(0.0, pw) * step(pw, 1.0) * step(fract(pw * 3.0), 0.45) * u_fsC.z;
  col += fsPin(vec3(0.95, 0.97, 1.0), poD, aa) * (1.3 + po3) + vec3(0.95, 0.97, 1.0) * (exp(-poD / 0.0006) * 0.16 * (0.5 + u_fsB.z) + exp(-poD / 0.0016) * 0.35 * po3);
  // mast beacon: a slow pulse, about every six seconds, swelling with u_fsB.w
  vec2 bp = m1 + vec2(0.012, 0.015);
  float bD = dot(q - bp, q - bp);
  float bb = 0.5 + 0.5 * sin(t * (TAU / 6.5) * motion + 0.2);
  float bl = mix(0.3, 0.12 + 0.6 * bb * bb * bb, motion);
  // the answering light (kind 15): the beacon swells with Post One's reply
  float reply = fsOn(15) * smoothstep(0.80, 0.83, u_fsF.y) * smoothstep(0.90, 0.86, u_fsF.y);
  float sw = u_fsB.w + reply;
  float bw = clamp(bl + sw, 0.0, 1.6);
  col += fsPin(vec3(1.0, 0.45, 0.32), bD, aa) * bw + vec3(1.0, 0.45, 0.32) * exp(-bD / 0.0008) * sw * 0.35;
  return col;
}

// --- the shuttle's window (the Arrival Window): metrics in screen-height units. fsBoard.ts sizes the
// notice board from the same numbers (FS_FRAME there): keep the two in step.
// inset: the share of the screen's height under the control bar; the sill keeps a strip above it.
void fsWindow(float aspect, float inset, out vec2 c, out vec2 h, out float r, out float bottom) {
  float fw = clamp((aspect - 0.7) / 0.5, 0.0, 1.0);
  float side = mix(0.018, 0.044, fw);
  float top = mix(0.055, 0.049, fw);
  bottom = max(mix(0.075, 0.095, fw), inset + mix(0.024, 0.03, fw));
  r = mix(0.08, 0.167, fw);
  c = vec2(0.0, (bottom - top) * 0.5);
  h = vec2(aspect * 0.5 - side, (1.0 - bottom - top) * 0.5);
}

// The pouch, resting on the sill: a canvas bag with a leather handle, a brass buckle and a luggage tag.
// b: bag units (x -0.5..0.5 across, y 0 at the screen's bottom edge). Returns colour; 'a' its coverage.
vec3 fsPouch(vec2 b, float aa, float quiet, out float a) {
  a = 0.0;
  vec3 col = vec3(0.0);
  vec3 dark = vec3(0.18, 0.14, 0.10);
  // body: a little narrower at the top, rounded top corners
  vec2 bq = vec2(b.x * (1.0 + 0.22 * b.y), b.y - 0.262);
  float body = sdRBox2(bq, vec2(0.5, 0.262), 0.06);
  float bm = aaFill(body, aa);
  if (bm > 0.0) {
    vec3 cv = mix(vec3(0.24, 0.20, 0.14), vec3(0.43, 0.36, 0.26), smoothstep(0.0, 0.5, b.y));
    float flapEdge = 0.32 - 0.06 * (1.0 - 4.0 * b.x * b.x);
    cv = mix(cv, vec3(0.36, 0.30, 0.22), step(flapEdge, b.y));
    cv = mix(cv, dark, aaFill(abs(b.y - flapEdge) - 0.0045, aa));
    cv *= 0.94 + 0.06 * noise(b * vec2(60.0, 140.0));                  // the weave
    cv += vec3(0.10, 0.12, 0.16) * smoothstep(0.44, 0.52, b.y) * smoothstep(-0.2, 0.5, b.x);   // window light on the top
    col = cv; a = bm;
  }
  // the handle
  if (b.y > 0.50) {
    float er = length(vec2(b.x / 0.235, (b.y - 0.518) / 0.18));
    float hm = aaFill(abs((er - 1.0) * 0.2) - 0.0175, aa);
    vec3 hc = mix(dark, vec3(0.30, 0.23, 0.16), smoothstep(0.0, 1.0, (b.y - 0.6) * 8.0));
    col = mix(col, hc, hm); a = max(a, hm);
  }
  // brass buckle
  float bk = aaFill(sdRBox2(b - vec2(0.009, 0.31), vec2(0.05, 0.038), 0.012), aa);
  col = mix(col, vec3(0.79, 0.64, 0.36), bk);
  col = mix(col, vec3(0.24, 0.20, 0.14), aaFill(sdRBox2(b - vec2(0.009, 0.31), vec2(0.026, 0.017), 0.006), aa));
  // the luggage tag on its string
  float st = aaFill(sdSeg2(b, vec2(0.212, 0.382), vec2(0.27, 0.235)) - 0.003, aa);
  col = mix(col, dark, st);
  vec2 tq = rot2(-0.14) * (b - vec2(0.318, 0.159));
  float tg = aaFill(sdRBox2(tq, vec2(0.147, 0.082), 0.014), aa);
  vec3 tc = vec3(0.91, 0.87, 0.78);
  tc = mix(tc, vec3(0.23, 0.20, 0.15), aaFill(length(tq - vec2(-0.112, 0.0)) - 0.013, aa));
  float ink = aaFill(max(abs(tq.y - 0.022) - 0.006, abs(tq.x - 0.02) - 0.075), aa) + aaFill(max(abs(tq.y + 0.03) - 0.006, abs(tq.x - 0.005) - 0.06), aa);
  tc = mix(tc, vec3(0.23, 0.20, 0.15), clamp(ink, 0.0, 1.0) * 0.75);
  col = mix(col, tc, tg); a = max(a, tg);
  return col * (1.0 - 0.3 * quiet);
}

// --- the encounters ------------------------------------------------------------------------------------------
// a small craft along dir (half length len, half width wid): coverage
float fsCraft(vec2 q, vec2 pos, vec2 dir, float len, float wid, float aa) {
  vec2 r = q - pos;
  vec2 l = vec2(dot(r, dir), dot(r, vec2(-dir.y, dir.x)));
  float body = sdRBox2(l, vec2(len, wid), wid * 0.9);
  float fin = sdSeg2(l, vec2(-len * 0.55, 0.0), vec2(-len * 0.95, wid * 1.9)) - wid * 0.35;
  return aaFill(min(body, fin), aa);
}
// a point light: core and halo
vec3 fsLamp(vec2 q, vec2 at, vec3 c, float aa, float halo) {
  vec2 d = q - at;
  float r2 = dot(d, d);
  return c * (exp(-r2 / (aa * aa * 6.0 + 0.00002)) + exp(-r2 / halo) * 0.15);
}
vec2 fsEase(vec2 a, vec2 b, float t) { return mix(a, b, t * t * (3.0 - 2.0 * t)); }

// in the station's own frame, over the station: the craft that come and go
vec3 fsEncNear(vec3 col, vec2 q, float aa, float sun) {
  int k = fsKind();
  float fade = u_fsF.w;
  if (k == 0 || fade <= 0.0) return col;
  float ph = u_fsF.y;
  float tt = u_fsF.z;
  float motion = u_fsC.z;
  vec3 hull = vec3(0.05, 0.06, 0.08) + vec3(0.50, 0.53, 0.58) * sun * 0.75;
  vec3 red = vec3(1.0, 0.32, 0.25), green = vec3(0.35, 1.0, 0.5), white = vec3(0.95, 0.97, 1.0);
  if (k == 1) {
    // the pouch run: a small courier shuttle in from the lower left, its engine lit, then braking under Post
    // One's airlock while the airlock's guide lights walk it in; green on contact, and its lights go out
    float t = smoothstep(0.0, 0.6, ph);
    vec2 pos = fsEase(vec2(-2.6, -1.45), vec2(0.0, -0.895), t) + vec2(0.0, 0.16 * sin(t * PI));
    vec2 dir = normalize(mix(vec2(1.0, 0.42), vec2(1.0, 0.0), smoothstep(0.2, 0.9, t)));
    vec2 side = vec2(-dir.y, dir.x);
    const float len = 0.14, wid = 0.036;
    float m = fsCraft(q, pos, dir, len, wid, aa) * fade;
    vec2 r = q - pos;
    float along = dot(r, dir), across = dot(r, side);
    vec3 amber = vec3(1.0, 0.66, 0.28);
    // the hull, lit from above, with a brass stripe and the cockpit glass lit from inside
    float upper = clamp(across / wid * 0.5 + 0.5, 0.0, 1.0);
    col = mix(col, vec3(0.07, 0.075, 0.09) + vec3(0.55, 0.57, 0.6) * sun * (0.35 + 0.65 * upper), m);
    float stripe = aaFill(max(abs(across + wid * 0.2) - wid * 0.13, abs(along + len * 0.05) - len * 0.62), aa) * m;
    col = mix(col, vec3(0.62, 0.47, 0.25) * (0.35 + 0.65 * sun), stripe * 0.85);
    float lit = smoothstep(0.76, 0.68, ph) * fade;
    float cab = aaFill(max(abs(across - wid * 0.3) - wid * 0.22, abs(along - len * 0.6) - len * 0.18), aa) * m;
    col += amber * cab * (0.2 + 0.8 * lit);
    // the engine while it flies in, then short braking jets at the nose
    float burn = smoothstep(0.02, 0.08, ph) * smoothstep(0.38, 0.3, ph);
    col += fsLamp(q, pos - dir * len * 1.05, vec3(1.0, 0.72, 0.45), aa, 0.0035) * burn * fade * 1.3;
    float brake = smoothstep(0.38, 0.42, ph) * smoothstep(0.58, 0.53, ph) * (0.55 + 0.45 * step(0.5, fract(tt * 1.4 * motion + 0.1)));
    col += fsLamp(q, pos + dir * len * 1.08, white, aa, 0.0016) * brake * fade * 0.8;
    // navigation lights, steady, and a white strobe on the tail while it is under way
    col += fsLamp(q, pos - dir * len * 0.55 + side * wid * 1.15, red, aa, 0.0005) * lit * 0.7;
    col += fsLamp(q, pos - dir * len * 0.55 - side * wid * 1.15, green, aa, 0.0005) * lit * 0.7;
    col += fsLamp(q, pos - dir * len * 0.98, white, aa, 0.0006) * step(0.88, fract(tt * 0.8 * motion)) * smoothstep(0.6, 0.56, ph) * fade;
    // the airlock's guide lights: three a side, amber, running in toward Post One; green on contact
    float guide = smoothstep(0.3, 0.36, ph) * smoothstep(0.62, 0.6, ph);
    float docked = smoothstep(0.6, 0.62, ph) * smoothstep(0.82, 0.74, ph);
    for (int i = 0; i < 3; i++) {
      float x = 0.26 - float(i) * 0.055;
      float on = guide * mix(0.6, step(0.55, fract(tt * 0.9 * motion - float(i) * 0.3)), motion);
      col += (fsLamp(q, vec2(-x, -0.80), amber, aa, 0.0005) + fsLamp(q, vec2(x, -0.80), amber, aa, 0.0005)) * on * fade;
    }
    col += (fsLamp(q, vec2(-0.15, -0.80), green, aa, 0.0008) + fsLamp(q, vec2(0.15, -0.80), green, aa, 0.0008)) * docked * fade;
  } else if (k == 2) {
    // the diplomatic courier: a dark, quick craft holds off the chancery; the courier crosses on a tether with the pouch
    vec2 hold = vec2(0.34, 0.63);
    vec2 pos = ph < 0.5 ? fsEase(vec2(3.2, 1.7), hold, smoothstep(0.0, 0.3, ph)) : mix(hold, vec2(3.6, 1.9), pow(smoothstep(0.74, 1.0, ph), 2.0));
    vec2 dir = ph < 0.5 ? normalize(vec2(-1.0, -0.45)) : normalize(vec2(1.0, 0.4));
    if (ph >= 0.5 && ph < 0.74) dir = vec2(-1.0, 0.0);
    float m = fsCraft(q, pos, dir, 0.06, 0.011, aa) * fade;
    col = mix(col, vec3(0.02, 0.022, 0.03) + vec3(0.4, 0.42, 0.48) * sun * 0.45, m);
    col += fsLamp(q, pos + dir * 0.058, white, aa, 0.0008) * fade;
    col += fsLamp(q, pos - dir * 0.04, vec3(0.4, 0.6, 1.0), aa, 0.0015) * step(0.85, fract(tt * 0.7 * motion + 0.3)) * fade;
    // the tether and the courier on it, there and back
    float out1 = smoothstep(0.34, 0.46, ph) * smoothstep(0.72, 0.6, ph);
    if (out1 > 0.0) {
      vec2 a = pos + vec2(-0.05, 0.0), b = vec2(0.085, 0.62);
      float tm = aaFill(sdSeg2(q, a, b) - 0.0012, aa) * out1 * fade * 0.7;
      col = mix(col, vec3(0.55, 0.56, 0.6) * (0.3 + 0.7 * sun), tm);
      float w = ph < 0.53 ? smoothstep(0.36, 0.5, ph) : smoothstep(0.7, 0.56, ph);
      vec2 who = mix(a, b, w);
      float body = aaFill(length((q - who) / vec2(1.0, 1.4)) - 0.008, aa) * fade * out1;
      col = mix(col, vec3(0.85, 0.85, 0.82) * (0.35 + 0.65 * sun), body);
      col += fsLamp(q, who + vec2(0.0, 0.009), vec3(1.0, 0.9, 0.7), aa, 0.0004) * fade * out1;
    }
  } else if (k == 4) {
    // wheels up: a long transport leaves the consular dock and recedes toward the planet until it is a star
    float t = smoothstep(0.06, 1.0, ph);
    float s = mix(1.0, 0.06, pow(t, 0.8));
    vec2 pos = mix(vec2(1.62, FS_DOCK_Y - 0.025), vec2(4.2, FS_DOCK_Y - 2.57), t * t);
    vec2 dir = normalize(vec2(1.0, -0.55));
    float m = fsCraft(q, pos, dir, 0.17 * s, 0.024 * s, aa) * fade;
    col = mix(col, hull, m);
    float eng = smoothstep(0.03, 0.12, ph);
    col += fsLamp(q, pos - dir * 0.17 * s, vec3(1.0, 0.72, 0.45), aa, 0.002 * s + 0.0004) * eng * fade * 1.3;
    col += fsLamp(q, pos + dir * 0.15 * s, white, aa, 0.0003) * fade * 0.6;
  } else if (k == 5) {
    // the queue: seven small craft hold in a line off the consular dock; one moves up
    float s = smoothstep(0.45, 0.6, ph);
    float arrive = smoothstep(0.0, 0.15, ph);
    for (int i = 0; i < 7; i++) {
      float slot = float(i) - s;
      vec2 pos = slot < 0.0 ? mix(vec2(1.48, FS_DOCK_Y + 0.015), vec2(1.34, FS_DOCK_Y), -slot) : vec2(1.48 + slot * 0.11, FS_DOCK_Y + 0.015 + slot * 0.014);
      float a = fade * (i == 0 ? 1.0 - s : 1.0) * smoothstep(float(i) * 0.12, float(i) * 0.12 + 0.2, arrive);
      float m = fsCraft(q, pos, vec2(-1.0, 0.0), 0.022, 0.009, aa) * a;
      col = mix(col, hull, m);
      col += fsLamp(q, pos + vec2(-0.022, 0.0), white, aa, 0.0003) * a * 0.35;
    }
  } else if (k == 7) {
    // CODEL inbound: three craft in loose formation from the upper left, to hold by the Residence
    float t = smoothstep(0.0, 0.66, ph);
    vec2 lead = fsEase(vec2(-3.4, 1.5), vec2(-0.72, 0.62), t);
    vec2 dir = normalize(vec2(1.0, -0.35));
    for (int i = 0; i < 3; i++) {
      vec2 off = i == 0 ? vec2(0.0) : i == 1 ? vec2(-0.13, 0.08) : vec2(-0.12, -0.1);
      vec2 pos = lead + off * (1.0 + (1.0 - t) * 0.4);
      float m = fsCraft(q, pos, dir, 0.045, 0.013, aa) * fade;
      col = mix(col, hull, m);
      vec2 side = vec2(-dir.y, dir.x);
      col += fsLamp(q, pos - dir * 0.04 + side * 0.014, red, aa, 0.001) * fade;
      col += fsLamp(q, pos - dir * 0.04 - side * 0.014, green, aa, 0.001) * fade;
      col += fsLamp(q, pos + dir * 0.045, white, aa, 0.0006) * step(0.8, fract(tt * 0.9 * motion + float(i) * 0.31)) * fade;
    }
  }
  return col;
}

// in screen units, behind the station and in front of the planet: things in the sky
vec3 fsEncFar(vec3 col, vec2 p, float aspect, vec3 L, float wide) {
  int k = fsKind();
  float fade = u_fsF.w;
  if (k == 0 || fade <= 0.0) return col;
  float ph = u_fsF.y;
  float tt = u_fsF.z;
  float px = 1.0 / u_resolution.y;
  float sunLit = 1.0 - u_fsD.w;
  float hwid = aspect * 0.5;   // half the screen's width
  if (k == 10) {
    // a comet: a small head and a faint tail, pointed away from the sun, crossing the upper sky very slowly
    vec2 h = mix(vec2(-1.1 * hwid, 0.37), vec2(1.1 * hwid, 0.29), ph);
    vec2 td = -normalize(L.xy + vec2(0.0001, 0.0));
    vec2 r = p - h;
    float along = dot(r, td);
    float across = dot(r, vec2(-td.y, td.x));
    float al = max(along, 0.0);
    float tail = step(0.0, along) * exp(-across * across / (0.000012 + al * 0.0012)) * exp(-al * 7.0);
    float dust = step(0.0, along) * exp(-pow(across - al * al * 0.8, 2.0) / (0.00003 + al * 0.003)) * exp(-al * 9.0);
    float head = exp(-dot(r, r) / (px * px * 4.0 + 0.000004));
    float coma = exp(-dot(r, r) / 0.00008);
    col += (vec3(0.65, 0.8, 1.0) * (tail * 0.5 + coma * 0.35) + vec3(1.0, 0.9, 0.7) * dust * 0.18 + vec3(1.0) * head) * fade;
  } else if (k == 13) {
    // the old chancery passes close: the dark, half-built ring slides across the sky; one light flickers on it.
    // It goes by underneath our station and never overlaps it, so there is no telling (or mistaking) which is in
    // front; it climbs only once it is clear of it
    vec2 oc = vec2(mix(-1.7, 1.7, ph) * hwid, mix(-0.29, -0.02, smoothstep(0.55, 1.0, ph)));
    vec2 oq = rot2(0.35) * ((p - oc) / 0.30);
    float er = length(vec2(oq.x, oq.y / 0.38));
    float aa = 2.0 * px / 0.30;
    float ang = atan(oq.y, oq.x);
    // a broad dark deck, open lattice on the far side, a section never built
    float deck = aaFill(abs(er - 1.0) - 0.10, aa);
    float lat1 = step(0.55, fract(ang * 36.0 / TAU)) + step(0.6, fract((er - 0.9) * 22.0));
    float latt = clamp(lat1, 0.0, 1.0) * step(0.0, oq.y);
    float edges = aaFill(abs(abs(er - 1.0) - 0.09) - 0.012, aa);
    float rim = max(deck * (1.0 - latt * 0.8), edges);
    rim *= 1.0 - step(2.0, ang + PI) * step(ang + PI, 3.1);
    float spoke = 0.0;
    for (int i = 0; i < 3; i++) {
      float a = float(i) * 2.094 + 0.4;
      spoke = max(spoke, aaFill(sdSeg2(vec2(oq.x, oq.y / 0.38), vec2(0.0), vec2(cos(a), sin(a)) * 0.92) - 0.025, aa) * step(float(i), 1.5));
    }
    float m = max(rim, spoke * 0.9) * fade;
    vec3 sil = vec3(0.014, 0.016, 0.02) + vec3(0.32, 0.31, 0.29) * sunLit * 0.22 * smoothstep(-0.2, 0.6, dot(normalize(oq), normalize(L.xy + 0.0001)));
    col = mix(col, sil, m * 0.96);
    // one light comes on, flickers, and goes
    float fl = smoothstep(0.42, 0.46, ph) * smoothstep(0.62, 0.56, ph) * step(0.35, noise(vec2(tt * 9.0 * u_fsC.z + 3.0, 1.0)));
    if (u_fsC.z < 0.5) fl = smoothstep(0.3, 0.5, ph) * smoothstep(0.7, 0.5, ph);
    vec2 lp = oc + rot2(-0.35) * (vec2(cos(2.3), sin(2.3) * 0.38) * 0.30);
    col += fsLamp(p, lp, vec3(0.7, 1.0, 0.82), px, 0.00012) * fl * fade * 1.2;
  } else if (k == 14) {
    // an unidentified vessel, far off: a long slender seed with lights that run along it; it drifts, then folds away
    vec2 c0 = vec2(mix(-0.5, -0.70, wide) * hwid, mix(-0.01, -0.24, wide));   // the empty sky: lower left, between the station and the planet on a phone
    vec2 c = c0 + vec2(-0.05, 0.012) * ph;
    float stretch = 1.0 + smoothstep(0.78, 0.86, ph) * 6.0;
    float gone = smoothstep(0.86, 0.80, ph);
    vec2 r = rot2(-0.28) * (p - c);
    float len = 0.05, wid = 0.0065;
    vec2 l = vec2(r.x / stretch, r.y * stretch * 0.6 + r.y * 0.4);
    float x = clamp(l.x / len, -1.0, 1.0);
    float hw = wid * sqrt(max(0.0, 1.0 - x * x)) * (1.0 + 0.4 * x);
    float m = aaFill(abs(l.y) - hw, px * 1.5) * step(abs(l.x), len) * fade * gone;
    vec3 sheen = mix(vec3(0.35, 0.85, 0.80), vec3(0.65, 0.40, 1.0), 0.5 + 0.5 * x) * (0.15 + 0.35 * smoothstep(0.6, 1.0, abs(l.y) / max(hw, 1e-4)));
    col = mix(col, vec3(0.01, 0.012, 0.018) + sheen, m);
    for (int i = 0; i < 3; i++) {
      float xi = (float(i) - 1.0) * 0.6;
      float pulse = 0.5 + 0.5 * sin(tt * 2.2 * u_fsC.z - float(i) * 1.7);
      col += fsLamp(r, vec2(xi * len * stretch, 0.0), vec3(0.75, 0.6, 1.0), px, 0.00005) * pulse * fade * gone * 0.9;
    }
    // where it was: a fading thread of light
    float thread = smoothstep(0.80, 0.86, ph) * smoothstep(0.98, 0.86, ph);
    col += vec3(0.7, 0.6, 1.0) * exp(-r.y * r.y / (px * px * 2.0)) * smoothstep(0.35, 0.0, abs(r.x)) * thread * fade * 0.5;
  } else if (k == 15) {
    // the answering light: far across the system another post's beacon blinks back at ours, a beat late
    // (the light's long way here). It finds our rhythm, gives three of its own, Post One gives three back, and it goes.
    vec2 ap = vec2(mix(-0.62, 0.03, wide) * hwid, mix(0.30, 0.31, wide));   // the empty sky: under the board, upper left on a phone
    float motion = u_fsC.z;
    float on = smoothstep(0.10, 0.20, ph) * smoothstep(0.93, 0.87, ph);
    float echo = step(0.9, fract((u_time - 1.2) * 0.42 * motion + 0.2)) * step(0.12, ph) * step(ph, 0.68);
    float w = (ph - 0.70) / 0.06;
    float own = step(0.0, w) * step(w, 1.0) * step(fract(w * 3.0), 0.45);
    float hold = smoothstep(0.78, 0.82, ph) * 0.35;
    float b = max(max(echo * mix(0.35, 1.0, smoothstep(0.12, 0.40, ph)), own * 1.15), hold);
    if (motion < 0.5) b = 0.7;
    col += fsLamp(p, ap, vec3(0.78, 0.92, 1.0), px, 0.00010) * b * on * fade * 1.3;
    col += vec3(0.55, 0.75, 1.0) * exp(-dot(p - ap, p - ap) / 0.0012) * b * on * fade * 0.05;
  } else if (k == 12) {
    // a moving box, tumbling slowly across the upper right
    vec2 bc = mix(vec2(1.15 * hwid, -0.08), vec2(0.2 * hwid, 0.30), ph);   // up across the planet's face, clear of the watch log
    vec2 r = rot2(ph * 5.0) * (p - bc);
    float s = 0.02;
    float m = aaFill(sdBox2(r, vec2(s, s * 0.8)), px * 1.5) * fade;
    vec3 kraft = vec3(0.55, 0.40, 0.24) * (0.25 + 0.75 * sunLit);
    float tape = step(abs(r.x), s * 0.15);
    float label = step(abs(r.x - s * 0.5), s * 0.3) * step(abs(r.y + s * 0.35), s * 0.18);
    vec3 bcol = mix(kraft, kraft * 0.7, tape);
    bcol = mix(bcol, vec3(0.85, 0.83, 0.78) * (0.3 + 0.7 * sunLit), label);
    col = mix(col, bcol, m);
  }
  return col;
}

// the shadow: something vast passes between the station and the sun, and its ring-shaped shadow crosses the planet
vec3 fsShadowPass(vec3 col, vec2 p, float aspect, float planetCover) {
  float lost = u_fsD.x;
  float ph = u_fsE.y;
  if (lost <= 0.0 || ph < 0.0) return col;
  vec2 c; float R;
  fsPlanetFrame(aspect, c, R);
  vec2 sc = c + vec2(mix(-1.7, 1.7, ph), mix(0.35, -0.25, ph)) * R;
  vec2 r = rot2(0.35) * (p - sc) / R;
  float e = length(vec2(r.x / 1.05, r.y / 0.4));
  float ring = smoothstep(0.36, 0.14, abs(e - 0.78));
  float hub = smoothstep(0.32, 0.12, e);
  float spokes = smoothstep(0.08, 0.02, abs(sin(atan(r.y / 0.4, r.x / 1.05) * 1.5))) * step(e, 0.8);
  float sh = clamp(max(max(ring, hub), spokes * 0.8), 0.0, 1.0) * planetCover * lost;
  return mix(col, col * 0.1, sh * 0.9);
}

vec3 fsOutside(vec2 p0, float aspect, vec3 L, float low, float drift, float wide);

vec3 renderFarStation(vec2 uv) {
  float aspect = u_resolution.x / u_resolution.y;
  vec2 p0 = (uv - 0.5) * vec2(aspect, 1.0);   // the cabin: the frame and the pouch stay still
  vec3 L = fsSunDir();
  float low = u_fsA.w;
  float drift = u_fsA.z;
  float wide = clamp((aspect - 0.6) / 1.0, 0.0, 1.0);
  float px = 1.0 / u_resolution.y;

  vec2 wc, wh; float wr, wb;
  float inset = u_fsE.x;
  fsWindow(aspect, inset, wc, wh, wr, wb);
  float wd = sdRBox2(p0 - wc, wh, wr);          // < 0 on the glass

  vec3 col = vec3(0.0);
  if (wd < px * 2.0) col = fsOutside(p0, aspect, L, low, drift, wide);
  // the glass: a soft inner shadow round the edge
  col *= 1.0 - 0.5 * exp(min(wd, 0.0) / 0.024);
  col += vec3(0.6, 0.7, 0.85) * 0.012 * smoothstep(0.5, -0.4, p0.y - p0.x * 0.4) * step(wd, 0.0);
  // a worn window: smears that catch the light, grime at the edges, a few long scratches (all still)
  if (wd < 0.0) {
    float lum = dot(col, vec3(0.3, 0.55, 0.15));
    float smear = smoothstep(0.5, 0.82, fbm(p0 * vec2(2.6, 4.2) + 17.0));
    col += vec3(0.40, 0.42, 0.46) * smear * (0.02 + lum * 0.22);   // v5.3: half the haze, so the black stays velvet
    float grime = smoothstep(-0.09, 0.0, wd) * smoothstep(0.3, 0.75, fbm(p0 * 16.0 + 3.0));
    col = mix(col, vec3(0.05, 0.04, 0.03), grime * 0.55);
    if (low < 0.5) {
      for (int k = 0; k < 6; k++) {
        float ang = 0.35 + hashI2(ivec2(k, 77)) * 0.5;
        vec2 cdir = vec2(cos(ang), sin(ang));
        // v5.3: out in the corners of the glass, near the bezel, so none crosses the planet's face
        vec2 sgn = vec2(k % 2 == 0 ? -1.0 : 1.0, (k / 2) % 2 == 0 ? 1.0 : -1.0);
        vec2 c0 = wc + sgn * (wh - vec2(0.05 + 0.05 * hashI2(ivec2(k, 78)), 0.05 + 0.04 * hashI2(ivec2(k, 79))));
        cdir = normalize(vec2(-sgn.y, sgn.x) + (vec2(hashI2(ivec2(k, 81)), hashI2(ivec2(k, 82))) - 0.5) * 0.5);   // along the corner
        vec2 dq = p0 - c0;
        float across = abs(dot(dq, vec2(-cdir.y, cdir.x)));
        float len = 0.03 + 0.06 * hashI2(ivec2(k, 80));
        col += vec3(0.55, 0.55, 0.52) * 0.09 * aaFill(across - px * 0.35, px) * smoothstep(len, len * 0.4, abs(dot(dq, cdir)));
      }
    }
  }

  // --- the frame: satin graphite, a lit inner edge, one trim line, a cabin light along the sill
  float fm = aaFill(-wd, px * 1.4);
  if (fm > 0.0) {
    float y01 = p0.y + 0.5;
    vec3 fc = y01 > 0.5 ? mix(vec3(0.110, 0.122, 0.145), vec3(0.149, 0.165, 0.192), (y01 - 0.5) * 2.0)
                        : mix(vec3(0.165, 0.180, 0.208), vec3(0.110, 0.122, 0.145), y01 * 2.0);
    fc *= 0.975 + 0.025 * noise(vec2(p0.x * 3.0, p0.y * 420.0));
    // worn and scuffed, dirtier at the foot
    fc *= 0.8 * (0.88 + 0.2 * fbm(p0 * 38.0));
    fc = mix(fc, vec3(0.10, 0.085, 0.065), smoothstep(0.35, 0.8, fbm(p0 * 7.0 + 5.0)) * smoothstep(0.1, -0.45, p0.y) * 0.6);
    fc += vec3(0.05, 0.06, 0.075) * exp(-wd / 0.012) * (1.0 - u_fsD.w * 0.6);   // the outside's light on the bezel
    fc = mix(fc, vec3(0.62, 0.66, 0.72) * 0.55, aaFill(abs(wd - px * 1.4) - px * 0.75, px));
    fc = mix(fc, vec3(0.21, 0.23, 0.265), aaFill(abs(wd - 0.018) - px * 0.6, px));
    float ys = wc.y - wh.y - min(wb * 0.35, (wb - inset) * 0.45);
    float dy = p0.y - ys;
    float span = smoothstep(0.34 * aspect, 0.29 * aspect, abs(p0.x));
    float cabin = (exp(-dy * dy / 0.00004) * 0.22 + aaFill(abs(dy) - px * 0.6, px) * 0.5) * span * (1.0 - 0.6 * u_fsB.y) * (1.0 - 0.45 * u_fsD.x);   // the shadow takes the cabin's light too
    fc += vec3(1.0, 0.55, 0.22) * 0.6 * cabin;   // a dim sodium light
    col = mix(col, fc, fm);
  }

  // --- the pouch, on the sill: past the dispatch line on a wide screen, in the right-hand corner on a phone
  // (clear of the dispatch line), standing on the control bar when it is up
  float fw = clamp((aspect - 0.7) / 0.5, 0.0, 1.0);
  float bw = mix(0.12, 0.227, fw);
  float left = mix(aspect * 0.5 - 0.035 - bw, -0.2 * aspect, fw);
  vec2 b = (p0 - vec2(left + bw * 0.5, -0.5 + inset)) / bw;
  if (b.y < 0.75 && abs(b.x) < 0.75) {
    col *= 1.0 - 0.45 * exp(-(b.x * b.x / 0.32 + b.y * b.y / 0.0016)) * step(0.0, wd);   // its shadow on the sill
    float pa;
    vec3 pc = fsPouch(b, px * 1.4 / bw, u_fsB.y, pa);
    col = mix(col, pc, pa);
  }
  // a fine film grain over everything (it holds still under reduced motion)
  col += (hashI2(ivec2(gl_FragCoord.xy) + ivec2(int(u_time * 24.0 * u_fsC.z) * 131, 0)) - 0.5) * 0.0175;   // v5.3: half the grain
  return col;
}

// Dense pinpoint stars local to Far Station (~10% cell occupancy vs ~3.5% in shared starCell)
float fsStarLayer(vec2 p, float density, float seedOff) {
  vec2 g = p * density;
  ivec2 id = ivec2(floor(g));
  vec2 f = g - floor(g) - 0.5;
  float rnd = hashI2(id + ivec2(int(seedOff), 71));
  float pick = smoothstep(0.885, 0.925, rnd);
  if (pick <= 0.0) return 0.0;
  vec2 offset = vec2(hashI2(id + ivec2(17, 3)) - 0.5, hashI2(id + ivec2(91, 7)) - 0.5) * 0.62;
  float d = length(f - offset);
  float cellPx = u_resolution.y / density;
  float r0 = 0.095;
  float r = max(r0, 0.92 / max(cellPx, 1.0));
  float twinkle = 0.72 + 0.28 * sin(u_time * (0.9 + rnd * 2.2) + rnd * 47.0);
  float mag = 0.30 + 0.70 * pow(hashI2(id + ivec2(5, 113)), 1.4);
  return smoothstep(r, 0.0, d) * (r0 * r0) / (r * r) * twinkle * pick * mag * 2.4;
}

// Small, subtle distant tilted spiral/elliptical galaxy in the deep field
vec3 fsGalaxy(vec2 p, vec2 center, float size, float angle, float tilt, vec3 coreCol, vec3 armCol, float phase) {
  vec2 r = rot2(angle) * (p - center);
  vec2 e = vec2(r.x, r.y / tilt) / size;
  float d = length(e);
  if (d > 2.6) return vec3(0.0);
  float ang = atan(e.y, e.x);
  float spiral = 0.5 + 0.5 * sin(ang * 2.0 - d * 5.2 + phase);
  float swirl = smoothstep(0.25, 0.95, spiral) * (0.65 + 0.35 * fbm(e * 2.2 + phase));
  float disc = exp(-d * d * 1.45) * (0.35 + 0.65 * swirl);
  float core = exp(-d * d * 14.0);
  return (armCol * disc * 0.14 + coreCol * core * 0.28);
}

// Everything outside the glass: the sky, the old station, the planet, the dust and the station.
vec3 fsOutside(vec2 p0, float aspect, vec3 L, float low, float drift, float wide) {
  vec2 wc, wh; float wr, wb;
  fsWindow(aspect, 0.0, wc, wh, wr, wb);   // the scene holds still while the sill follows the control bar
  vec2 p = p0 - vec2(0.0, wc.y * 0.6);
  vec2 sway = vec2(sin(drift * 0.21) * 0.012 + sin(drift * 0.077) * 0.008, cos(drift * 0.17) * 0.008) * u_fsC.z;
  p += sway + u_pointer * 0.006;

  // --- sky: deep velvet black, luminous Milky Way dust band, dense stars, and distant galaxies
  vec3 col = vec3(0.003, 0.004, 0.010);
  vec2 sp = p + vec2(drift * 0.004, 0.0);
  float band = fbm(sp * 1.65 + vec2(3.0, 7.0)) * smoothstep(0.62, 0.0, abs(sp.y * 0.78 + sp.x * 0.32 - 0.06));
  float lane = low < 0.5 ? smoothstep(0.45, 0.68, fbm(sp * 4.5 + vec2(11.0, -2.0))) : 0.0;
  band *= 1.0 - 0.72 * lane;
  col += vec3(0.085, 0.095, 0.21) * band * 0.72;   // lifted cool blue-violet galactic band
  col += vec3(0.09, 0.065, 0.15) * smoothstep(0.38, 0.78, band) * 0.52;
  col += vec3(0.11, 0.09, 0.07) * smoothstep(0.55, 0.92, band) * 0.22;

  // small, subtle distant galaxies tucked into open dark sky
  if (low < 0.5) {
    col += fsGalaxy(sp, vec2(-0.56 * min(aspect, 1.8) * 0.72, 0.31), 0.052, -0.52, 0.36, vec3(1.0, 0.89, 0.70), vec3(0.56, 0.72, 1.0), 1.3);
    col += fsGalaxy(sp, vec2(0.07 * min(aspect, 1.8), 0.34), 0.034, 0.74, 0.48, vec3(0.96, 0.92, 0.85), vec3(0.70, 0.58, 0.98), 3.7);
    col += fsGalaxy(sp, vec2(-0.50 * min(aspect, 1.8), -0.04), 0.028, 0.24, 0.32, vec3(1.0, 0.84, 0.64), vec3(0.50, 0.76, 0.94), 5.1);
    col += fsGalaxy(sp, vec2(0.45 * min(aspect, 1.8), 0.28), 0.023, -1.05, 0.60, vec3(0.90, 0.92, 1.0), vec3(0.60, 0.68, 0.96), 0.4);
  }

  // rich multi-layer starfield with clear warm/cool spectral diversity
  float hue = noise(sp * 9.0 + 4.0);
  vec3 sc1 = mix(vec3(0.68, 0.82, 1.0), vec3(1.0, 0.84, 0.62), hue);
  col += sc1 * fsStarLayer(sp, 82.0, 11.0) * 0.85 * (1.0 - 0.42 * lane);
  if (low < 0.5) {
    col += mix(vec3(1.0, 0.90, 0.76), vec3(0.72, 0.84, 1.0), noise(sp * 13.0)) * fsStarLayer(sp + 3.1, 195.0, 37.0) * 0.72 * (1.0 - 0.52 * lane);
    col += vec3(0.82, 0.86, 0.96) * fsStarLayer(sp + 7.7, 420.0, 83.0) * 0.44 * (0.42 + band);
  }
  // bright pinpoint stars with delicate four-point diffraction spikes
  {
    vec2 g = sp * 3.0;
    vec2 gi = floor(g);
    float h = hashI2(ivec2(gi) + ivec2(61, 23));
    if (h < 0.25) {
      vec2 o = vec2(hashI2(ivec2(gi) + ivec2(5, 9)), hashI2(ivec2(gi) + ivec2(17, 3))) * 0.64 + 0.18;
      vec2 dq = (g - gi - o) / 3.0 * u_resolution.y;
      float br = 0.55 + 0.55 * hashI2(ivec2(gi) + ivec2(41, 1));
      vec3 tint = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.84, 0.60), hashI2(ivec2(gi) + ivec2(2, 77)));
      float core = exp(-dot(dq, dq) / 2.0);
      float cross = (exp(-abs(dq.y) * 1.45) * exp(-abs(dq.x) / 11.0) + exp(-abs(dq.x) * 1.45) * exp(-abs(dq.y) / 11.0)) * 0.30;
      float tw = 0.86 + 0.14 * sin(u_time * (TAU / 20.0) + h * 60.0);
      col += tint * (core + cross) * br * tw * 1.1;
    }
  }

  // --- the old station: a half-built ring far off, dark for years (only its outline catches the light)
  {
    vec2 oc = vec2(mix(0.12, 0.34, wide) * min(aspect, 1.8), mix(0.40, 0.39, wide));
    vec2 oq = (p - oc) / 0.045;
    oq = rot2(0.35) * oq;
    float er = length(vec2(oq.x, oq.y / 0.3));
    float om = aaFill(abs(er - 1.0) - 0.09, 2.0 / (u_resolution.y * 0.045));
    float gap = step(0.5, fract(atan(oq.y, oq.x) * 3.0 / TAU + 0.15)) * step(0.0, oq.y);   // girders, no deck
    om *= 1.0 - gap * 0.85;
    om *= 1.0 - step(2.0, atan(oq.y, oq.x) + 3.1416) * step(atan(oq.y, oq.x) + 3.1416, 3.6);  // a section never built
    om *= 1.0 - fsOn(13);   // it is the one passing close
    col = mix(col, vec3(0.03, 0.035, 0.045) + vec3(0.25, 0.26, 0.28) * (1.0 - u_fsD.w) * 0.25, om * 0.9);
  }

  // --- shiny pass: a far moon, a thin crescent high over the planet, and now and then a convoy crossing
  // far off, three lamps in a line (once in every 200 s, for about 80)
  {
    vec2 mc = vec2(mix(0.06, 0.12, wide) * min(aspect, 1.8), mix(0.30, 0.36, wide)) + vec2(drift * 0.0015, 0.0);
    float mr = 0.0105;
    vec2 m = (p - mc) / mr;
    float m2 = dot(m, m);
    float ma = clamp((1.0 - sqrt(m2)) * mr * u_resolution.y / 1.4, 0.0, 1.0);
    if (ma > 0.0) {
      vec3 n = vec3(m, sqrt(max(0.0, 1.0 - m2)));
      vec3 alb = mix(vec3(0.46, 0.45, 0.43), vec3(0.62, 0.58, 0.52), noise(m * 2.4 + 3.0));
      vec3 mcol = alb * smoothstep(-0.05, 0.3, dot(n, L)) * (0.2 + 0.9 * max(dot(n, L), 0.0)) + vec3(0.012, 0.012, 0.016);
      col = mix(col, mcol, ma);
    }
    float cv = mod(u_time, 200.0);
    if (cv < 80.0 && u_fsC.z > 0.5) {
      float cx = mix(-1.1, 1.3, cv / 80.0) * min(aspect, 1.8);
      vec2 dir = normalize(vec2(1.0, -0.12));
      for (int k = 0; k < 3; k++) {
        vec2 lp = vec2(cx, 0.43 - cx * 0.12) - dir * float(k) * 0.016;
        vec2 dq = (p - lp) * u_resolution.y;
        float f = smoothstep(0.0, 8.0, cv) * smoothstep(80.0, 72.0, cv);
        col += vec3(0.85, 0.9, 1.0) * exp(-dot(dq, dq) / 0.9) * 0.6 * f;   // pinpoints, like the station's lights
        col += vec3(0.4, 0.6, 1.0) * exp(-dot(dq + dir * 3.0, dq + dir * 3.0) / 6.0) * 0.08 * f;   // drive glow
      }
    }
  }

  // --- planet and rings
  float pc;
  vec3 planet = fsPlanet(p, aspect, L, pc);
  col = col * (1.0 - pc) + planet;
  col = fsShadowPass(col, p, aspect, pc);

  // --- dust in the light: two thin, drifting layers, only where the sun reaches
  float dustLit = clamp(L.z * 0.6 + 0.5, 0.15, 1.0) * (1.0 - u_fsD.w * 0.7);
  float dz = fbm(p * 2.2 + vec2(drift * 0.03, drift * 0.011));
  float dust = smoothstep(0.52, 0.85, dz) * 0.05;
  if (low < 0.5) dust += smoothstep(0.55, 0.9, fbm(p * 5.0 - vec2(drift * 0.05, 0.0))) * 0.025;
  dust *= 1.0 - 0.6 * smoothstep(0.35, 0.1, u_intensity);       // the breakdown thins the dust
  col += vec3(0.42, 0.48, 0.58) * dust * dustLit;

  // --- encounters in the sky, behind the station
  col = fsEncFar(col, p, aspect, L, wide);

  // --- the station, upper left on wide screens, upper middle on phones
  float scale = mix(0.17, 0.24, wide) * min(1.0, aspect * 0.95 + 0.25);
  vec2 sc = vec2(mix(0.0, -0.26, wide) * min(aspect, 1.8), mix(0.17, 0.14, wide));
  // the close pass: once in a while the orbit swings near the chancery ring
  float near = u_fsD.y;
  scale *= 1.0 + near * 0.12;
  sc += vec2(0.02, -0.008) * near;
  vec2 q = (p - sc) / scale;
  q = rot2(-0.10 + sin(drift * 0.13) * 0.025) * q;
  float aa = 1.6 / (u_resolution.y * scale);
  float sunAtStation = 1.0 - u_fsD.w;
  float stc;
  vec3 st = fsStation(q, aa, L, sunAtStation, stc);
  col = col * (1.0 - stc) + st;
  col = fsEncNear(col, q, aa, sunAtStation);

  // --- a finished sprint: the dish sends a cable home, a pulse along its beam, then two blinks
  float cs = u_fsC.x;
  if (cs >= 0.0 && cs < 9.0) {
    vec2 m1 = vec2(0.36, 0.98);
    vec2 dir = normalize(vec2(0.9, 0.55));
    vec2 pp = m1 + dir * (cs * 0.55) * u_fsC.z;
    vec2 dq = q - pp;
    float pulse = exp(-dot(dq, dq) / (aa * aa * 14.0 + 0.0002)) * smoothstep(6.0, 2.0, cs) * u_fsC.z;
    vec2 bq = q - m1;
    float along = dot(bq, dir);
    float beam = exp(-pow(abs(bq.x * dir.y - bq.y * dir.x) / (aa * 2.0 + 0.004), 2.0)) * step(0.0, along) * smoothstep(cs * 0.55 + 0.3, cs * 0.55, along) * smoothstep(5.0, 0.5, cs) * 0.12 * u_fsC.z;
    col += vec3(0.75, 0.9, 1.0) * (pulse * 1.4 + beam);
  }

  // the shadow: the light goes out of the whole scene while it passes
  col *= 1.0 - 0.3 * u_fsD.x;
  return col;
}
`;
