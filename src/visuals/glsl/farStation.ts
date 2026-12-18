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
 *
 * No flags, seals or emblems; nothing shaped like a real agency's or a franchise's station.
 */

export const FAR_STATION = `
uniform vec4 u_fsA;
uniform vec4 u_fsB;
uniform vec4 u_fsC;
uniform vec4 u_fsD;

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
const float FS_ROUT = 2.25;

float fsRingDensity(float rr) {
  if (rr < FS_RIN || rr > FS_ROUT) return 0.0;
  float x = (rr - FS_RIN) / (FS_ROUT - FS_RIN);
  float bands = 0.55 + 0.45 * noise(vec2(rr * 26.0, 3.7));
  bands *= 0.75 + 0.25 * noise(vec2(rr * 90.0, 11.0));
  float gap = smoothstep(0.012, 0.0, abs(x - 0.62) - 0.018);          // one clear gap
  float inner = smoothstep(0.0, 0.08, x) * (0.45 + 0.55 * smoothstep(0.05, 0.3, x));
  float outer = smoothstep(1.0, 0.86, x);
  return bands * inner * outer * (1.0 - gap * 0.9);
}

vec3 fsBands(float lat, float lon) {
  vec3 teal = vec3(0.22, 0.44, 0.48);
  vec3 amber = vec3(0.70, 0.52, 0.33);
  vec3 blue = vec3(0.28, 0.36, 0.55);
  vec3 cream = vec3(0.80, 0.74, 0.62);
  float w = fbm(vec2(lon * 1.6, lat * 3.0)) - 0.5;
  float b = lat * 7.5 + w * 1.4;
  float s = 0.5 + 0.5 * sin(b);
  float s2 = 0.5 + 0.5 * sin(b * 2.3 + 1.7);
  vec3 col = mix(teal, amber, smoothstep(0.25, 0.85, s));
  col = mix(col, blue, smoothstep(0.55, 0.95, s2) * 0.6);
  col = mix(col, cream, smoothstep(0.86, 1.0, s) * 0.35);
  // fine streaks along the bands
  col *= 0.86 + 0.14 * noise(vec2(lon * 9.0, lat * 60.0 + w * 4.0));
  return col;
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
    // the planet's shadow on the ring
    // the planet's shadow on the ring, with a soft edge: how close the ray toward the sun passes the centre
    float b = dot(P, L);
    float miss = sqrt(max(dot(P, P) - b * b, 0.0));
    float shade = b < 0.0 ? mix(0.12, 1.0, smoothstep(0.92, 1.06, miss)) : 1.0;
    // sunlight on a thin ring goes with the angle it strikes; with the sun behind, a faint forward glow
    float behind = max(-L.z, 0.0);
    float lit = 0.08 + 0.75 * sqrt(abs(dot(N, L))) * (1.0 - 0.75 * behind) + 0.22 * behind * behind;
    ringCol = mix(vec3(0.62, 0.56, 0.48), vec3(0.75, 0.70, 0.62), noise(vec2(rr * 40.0, 1.0))) * lit * shade;
    ringA = clamp(dens * 0.85, 0.0, 0.92);
  }

  float sz = sqrt(max(0.0, 1.0 - r2));
  bool ringFront = r2 >= 1.0 || rz > sz;

  // the back half of the ring first (only where the planet does not hide it)
  if (dens > 0.0 && !ringFront && r2 >= 1.0) { col = ringCol * ringA; cover = ringA; }

  float edge = clamp((1.0 - sqrt(r2)) / aa, 0.0, 1.0);
  if (edge > 0.0) {
    vec3 n = vec3(d, sz);
    // axial tilt, then spin
    vec3 nb = n;
    float tc = cos(0.32), ts = sin(0.32);
    nb.xy = mat2(tc, ts, -ts, tc) * nb.xy;
    float lat = asin(clamp(nb.y, -1.0, 1.0));
    float lon = atan(nb.x, nb.z) + u_fsA.y;
    vec3 base = fsBands(lat, lon);
    float ndl = dot(n, L);
    float day = smoothstep(-0.06, 0.32, ndl);
    float limb = pow(max(sz, 0.0), 0.42);
    // the ring's shadow across the face
    float t = -dot(n, N) / dot(L, N);
    float rs = 0.0;
    if (t > 0.0) { vec3 Q = n + L * t; rs = fsRingDensity(length(Q)) * 0.75; }
    vec3 lit = base * day * limb * (1.0 - rs) * 1.05;
    vec3 night = base * 0.025 + vec3(0.01, 0.015, 0.03);
    vec3 pc = lit + night * (1.0 - day);
    // atmosphere: a thin bright rim on the lit side, a faint one all round
    float fres = pow(1.0 - sz, 3.0);
    float rimLit = smoothstep(-0.25, 0.4, dot(normalize(vec3(d, 0.0)), L) + L.z * 0.3);
    pc += vec3(0.35, 0.62, 0.72) * fres * (0.25 + 1.1 * rimLit) * 0.55;
    // the unlit limb catches sunlight through the atmosphere when the sun is behind
    pc += vec3(0.55, 0.42, 0.30) * fres * smoothstep(0.0, -0.7, L.z) * rimLit * 0.6;
    col = mix(col, pc, edge);
    cover = max(cover, edge);
  }
  // halo just outside the disc
  if (r2 > 0.98) {
    float h = exp(-(sqrt(r2) - 1.0) * 26.0);
    float sideLit = smoothstep(-0.3, 0.6, dot(normalize(d), normalize(L.xy + 1e-4)) * length(L.xy) + max(-L.z, 0.0) * 0.8);
    col += vec3(0.30, 0.55, 0.70) * h * (0.08 + 0.4 * sideLit) * (1.0 - cover);
  }
  // the front half of the ring over everything
  if (dens > 0.0 && ringFront) { col = mix(col, ringCol, ringA); cover = max(cover, ringA); }
  return col;
}

// --- the station ---------------------------------------------------------------------------------------------
// Station frame: x right, y up, ring radius 1. 'sun' is how much sunlight reaches it (0 in the planet's shadow).

float fsWin(float theta, float rows, float level, float quietOut, float seed) {
  // a window cell on a wall: lit if its hash is under the current level, unless Quiet hours has put it out
  float cell = floor(theta * rows);
  float h = hashI2(ivec2(int(cell) + 4000, int(seed)));
  float on = step(h, 0.18 + 0.72 * level);
  on *= step(quietOut, hashI2(ivec2(int(cell) + 9000, int(seed) + 7)));
  // the night watch: one window stays on, whatever happens
  if (abs(cell - 17.0) < 0.5 && seed < 1.5) on = 1.0;
  float f = fract(theta * rows);
  return on * smoothstep(0.12, 0.25, f) * smoothstep(0.88, 0.75, f);
}

vec3 fsStation(vec2 q, float aa, vec3 L, float sun, out float cover) {
  cover = 0.0;
  vec3 col = vec3(0.0);
  float t = u_time;
  float motion = u_fsC.z;
  float win = u_fsB.x;
  float quietOut = u_fsB.y;

  const float B = 0.26;     // the ring seen from a little above: ellipse y squash
  const float W = 0.11;     // radial width of the ring's deck
  const float H = 0.085;    // height of the walls
  vec3 hull = vec3(0.50, 0.53, 0.58);
  vec3 hullDark = vec3(0.05, 0.06, 0.08);
  vec3 warm = vec3(1.0, 0.78, 0.46);

  float spin = t * 0.012 * motion;
  // lighting for the parts of the station
  float topLit = sun * (0.25 + 0.75 * clamp(L.y * 1.6 + 0.35, 0.0, 1.0));

  // ellipse coordinates
  vec2 e = vec2(q.x, q.y / B);
  float rr = length(e);
  float th = atan(e.y, e.x);
  bool far = q.y > 0.0;

  // --- far half: top deck behind the hub, and the inner wall facing us (the window band)
  // inner wall: below the far inner edge, down by H
  float ai = 1.0 - W;
  float xi = q.x / ai;
  if (abs(xi) < 1.0) {
    float yTop = B * ai * sqrt(1.0 - xi * xi);
    if (q.y < yTop + aa && q.y > yTop - H) {
      float a = clamp((yTop - q.y) / H, 0.0, 1.0);
      float m = aaFill(abs(q.y - (yTop - H * 0.5)) - H * 0.5, aa);
      float thw = atan(sqrt(1.0 - xi * xi), xi) + spin; // around the ring
      float lit = sun * 0.35 * (0.5 + 0.5 * dot(normalize(vec3(-xi, 0.0, -0.4)), L));
      vec3 wc = hullDark + hull * lit * 0.6;
      float band = smoothstep(0.25, 0.4, a) * smoothstep(0.85, 0.7, a);
      float w1 = fsWin(thw / TAU, 64.0, win, quietOut, 1.0) * band;
      wc += warm * w1 * (0.55 + 0.45 * win);
      col = mix(col, wc, m);
      cover = max(cover, m);
    }
  }
  // far deck (top face)
  if (far) {
    float m = aaFill(abs(rr - (1.0 - W * 0.5)) - W * 0.5, aa / B);
    if (m > 0.0) {
      float panel = 0.9 + 0.1 * step(0.5, fract((th + spin) * 40.0 / TAU));
      vec3 dc = hullDark + hull * topLit * panel;
      col = mix(col, dc, m);
      cover = max(cover, m);
    }
  }

  // --- spokes (four), the hub and the spindle, inside the ring
  for (int k = 0; k < 4; k++) {
    float ph = spin + float(k) * 1.5707963;
    vec2 tip = vec2(cos(ph), sin(ph) * B) * (1.0 - W);
    float d = sdSeg2(q, vec2(0.0), tip) - 0.012;
    float m = aaFill(d, aa);
    // a spoke on the near side passes in front of the spindle; one on the far side behind it
    if (m > 0.0) { col = mix(col, hullDark + hull * topLit * 0.7, m); cover = max(cover, m); }
  }
  // spindle
  {
    float d = sdBox2(q - vec2(0.0, -0.06), vec2(0.032, 0.70));
    float m = aaFill(d, aa);
    float side = 0.5 + 0.5 * clamp(q.x / 0.032, -1.0, 1.0);
    vec3 sc = hullDark + hull * sun * mix(0.25, 0.85, side * clamp(L.x * 0.5 + 0.5, 0.0, 1.0) + (1.0 - side) * clamp(-L.x * 0.5 + 0.5, 0.0, 1.0)) * 0.8;
    col = mix(col, sc, m); cover = max(cover, m);
    // collars
    float c1 = aaFill(sdRBox2(q - vec2(0.0, 0.62), vec2(0.075, 0.035), 0.01), aa);
    float c2 = aaFill(sdRBox2(q - vec2(0.0, -0.74), vec2(0.085, 0.04), 0.01), aa);
    float hub = aaFill(sdRBox2(q, vec2(0.095, 0.05), 0.02), aa);
    vec3 cc = hullDark + hull * topLit * 0.9;
    col = mix(col, cc, max(c1, max(c2, hub))); cover = max(cover, max(c1, max(c2, hub)));
    // collar windows
    float cw = step(0.5, fract(q.x * 40.0 + 0.25)) * aaFill(abs(q.y - 0.62) - 0.008, aa) * step(abs(q.x), 0.06);
    col += warm * cw * 0.5 * (0.4 + 0.6 * win) * (1.0 - quietOut);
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

  // --- consular dock: a short arm off the ring, a green approach light
  {
    float d = sdBox2(q - vec2(1.12, -0.03), vec2(0.12, 0.016));
    float box = sdRBox2(q - vec2(1.26, -0.035), vec2(0.04, 0.03), 0.01);
    float m = aaFill(min(d, box), aa);
    col = mix(col, hullDark + hull * sun * 0.7, m); cover = max(cover, m);
  }

  // --- a break: the shuttle comes in and idles at the consular dock
  float dock = u_fsC.w;
  if (dock > 0.01) {
    vec2 sp0 = vec2(1.38 + (1.0 - dock) * 0.9, -0.035 + (1.0 - dock) * 0.25);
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
    float tether = sdSeg2(q, vec2(-1.0, 0.0), rc + vec2(0.06, -0.06)) - 0.0035;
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
      col = mix(col, sc, sm); cover = max(cover, sm);
    }
  }

  // --- near half: the deck and the outer wall, over the hub and spindle
  if (!far) {
    float m = aaFill(abs(rr - (1.0 - W * 0.5)) - W * 0.5, aa / B);
    if (m > 0.0) {
      float panel = 0.9 + 0.1 * step(0.5, fract((th + spin) * 40.0 / TAU));
      col = mix(col, hullDark + hull * topLit * panel, m); cover = max(cover, m);
    }
  }
  {
    float xo = q.x;
    if (abs(xo) < 1.0) {
      float yTop = -B * sqrt(1.0 - xo * xo);
      float m = aaFill(abs(q.y - (yTop - H * 0.5)) - H * 0.5, aa);
      if (m > 0.0) {
        float a = clamp((yTop - q.y) / H, 0.0, 1.0);
        vec3 nrm = normalize(vec3(xo, -0.2, sqrt(1.0 - xo * xo)));
        float lit = sun * clamp(0.15 + 0.85 * dot(nrm, L), 0.0, 1.0);
        float thw = atan(-sqrt(1.0 - xo * xo), xo) + spin;
        vec3 wc = hullDark + hull * lit * 0.85;
        wc *= 0.82 + 0.18 * step(0.5, fract(thw * 48.0 / TAU));          // panel seams
        float band = smoothstep(0.3, 0.42, a) * smoothstep(0.7, 0.58, a);
        wc += warm * fsWin(thw / TAU, 80.0, win * 0.8, quietOut, 2.0) * band * 0.55 * (0.4 + 0.6 * win);
        // the one mark on the hull: a brass glint, once per orbit (u_fsD.z)
        float g = exp(-pow((xo - 0.42) * 22.0, 2.0)) * band;
        wc += vec3(1.0, 0.82, 0.5) * g * u_fsD.z * 0.9;
        col = mix(col, wc, m); cover = max(cover, m);
      }
    }
  }

  // --- lights (added on top, never covering)
  // running lights on the rim, slow blink
  for (int k = 0; k < 6; k++) {
    float ph = float(k) * 1.0471976 + spin;
    vec2 lp = vec2(cos(ph), sin(ph) * B) * 1.0 + vec2(0.0, -H * 0.5 * step(sin(ph), 0.0));
    float blink = step(0.86, fract(t * 0.5 * motion + float(k) * 0.37)) + (1.0 - motion) * 0.5;
    float behind = step(0.0, sin(ph)) * step(abs(cos(ph)), 0.9); // far side hidden behind the hub at the centre
    vec3 lc = (k % 2 == 0) ? vec3(1.0, 0.32, 0.25) : vec3(0.35, 1.0, 0.5);
    col += lc * exp(-dot(q - lp, q - lp) / (aa * aa * 9.0 + 0.00002)) * blink * 0.9 * (1.0 - behind * 0.6);
  }
  // consular approach light: green, steady breathing
  col += vec3(0.35, 1.0, 0.55) * exp(-dot(q - vec2(1.31, -0.035), q - vec2(1.31, -0.035)) / (aa * aa * 10.0 + 0.00003)) * (0.6 + 0.4 * sin(t * 1.3 * motion));
  // Post One: one steady white light at the main airlock. It never goes out.
  vec2 po = vec2(0.0, -0.79);
  float poD = dot(q - po, q - po);
  col += vec3(0.95, 0.97, 1.0) * (exp(-poD / (aa * aa * 8.0 + 0.00002)) * 1.3 + exp(-poD / 0.0035) * 0.18 * (0.5 + u_fsB.z));
  // mast beacon: a short blink every few seconds, swelling with u_fsB.w
  vec2 bp = m1 + vec2(0.012, 0.015);
  float bD = dot(q - bp, q - bp);
  float bl = step(0.9, fract(t * 0.42 * motion + 0.2)) + (1.0 - motion) * 0.3;
  float bw = clamp(bl + u_fsB.w, 0.0, 1.6);
  col += vec3(1.0, 0.45, 0.32) * (exp(-bD / (aa * aa * 9.0 + 0.00002)) * bw + exp(-bD / 0.004) * u_fsB.w * 0.35);
  return col;
}

vec3 renderFarStation(vec2 uv) {
  float aspect = u_resolution.x / u_resolution.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  vec3 L = fsSunDir();
  float low = u_fsA.w;
  float drift = u_fsA.z;
  float wide = clamp((aspect - 0.6) / 1.0, 0.0, 1.0);

  // the camera's own slow orbit: a gentle sway of everything, periods unrelated to the planet's spin
  vec2 sway = vec2(sin(drift * 0.21) * 0.012 + sin(drift * 0.077) * 0.008, cos(drift * 0.17) * 0.008);
  p += sway + u_pointer * 0.006;

  // --- sky: stars and a faint band of the galaxy
  vec3 col = vec3(0.006, 0.009, 0.018);
  vec2 sp = p + vec2(drift * 0.004, 0.0);
  float band = fbm(sp * 1.6 + vec2(3.0, 7.0)) * smoothstep(0.55, 0.0, abs(sp.y * 0.8 + sp.x * 0.35 - 0.05));
  col += vec3(0.10, 0.11, 0.16) * band * 0.35;
  col += vec3(0.85, 0.9, 1.0) * starField(sp, 90.0, u_time) * 0.75;
  if (low < 0.5) col += vec3(1.0, 0.92, 0.82) * starField(sp + 3.1, 240.0, u_time) * 0.45;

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
    col = mix(col, vec3(0.03, 0.035, 0.045) + vec3(0.25, 0.26, 0.28) * (1.0 - u_fsD.w) * 0.25, om * 0.9);
  }

  // --- planet and rings
  float pc;
  vec3 planet = fsPlanet(p, aspect, L, pc);
  col = col * (1.0 - pc) + planet;

  // --- dust in the light: two thin, drifting layers, only where the sun reaches
  float dustLit = clamp(L.z * 0.6 + 0.5, 0.15, 1.0) * (1.0 - u_fsD.w * 0.7);
  float dz = fbm(p * 2.2 + vec2(drift * 0.03, drift * 0.011));
  float dust = smoothstep(0.52, 0.85, dz) * 0.05;
  if (low < 0.5) dust += smoothstep(0.55, 0.9, fbm(p * 5.0 - vec2(drift * 0.05, 0.0))) * 0.025;
  dust *= 1.0 - 0.6 * smoothstep(0.35, 0.1, u_intensity);       // the breakdown thins the dust
  col += vec3(0.55, 0.5, 0.42) * dust * dustLit;

  // --- the station, upper left on wide screens, upper middle on phones
  float scale = mix(0.17, 0.24, wide) * min(1.0, aspect * 0.95 + 0.25);
  vec2 sc = vec2(mix(0.0, -0.26, wide) * min(aspect, 1.8), mix(0.17, 0.14, wide));
  // the close pass: once in a while the orbit swings near the chancery ring
  float near = u_fsD.y;
  scale *= 1.0 + near * 0.35;
  sc += vec2(0.05, -0.02) * near;
  vec2 q = (p - sc) / scale;
  q = rot2(-0.10 + sin(drift * 0.13) * 0.025) * q;
  float aa = 1.6 / (u_resolution.y * scale);
  float sunAtStation = 1.0 - u_fsD.w;
  float stc;
  vec3 st = fsStation(q, aa, L, sunAtStation, stc);
  col = col * (1.0 - stc) + st;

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

  // unease: the scene dims a little (driven by the music once WO-1.3 lands)
  col *= 1.0 - 0.15 * u_fsD.x;
  return col;
}
`;
