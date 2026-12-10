/**
 * WORLD 8 — DEEP FIELD
 * An endless, very slow fall into a nebula. Built as a Shepard-tone zoom: a
 * fixed number of octave layers whose scale slides continuously; the coarsest
 * layer fades out as it grows past the frame while a new finest layer fades in
 * behind everything. Each layer's identity is (zoom wraps + layer index), so
 * the picture is continuous across every wrap and never repeats.
 *
 * The same layer stack carries the stars, the occasional galaxy and, now and
 * then, a landmark (planetary nebula, globular cluster, grand spiral or, rarely,
 * a small lit outpost flying an invented pennant). Landmarks belong to a layer,
 * so they are found where they are, grow out of the vanishing point and drift
 * past over a few minutes.
 *
 *   u_cell.x / u_frac.x = zoom wraps / zoom fraction      u_frac.y = roll angle
 *   u_cell.yz           = lattice offset from the cable code
 *   u_pA = (hue bias, nebula density, dust, galaxy presence)
 *   u_pB.x = travel since the page loaded (zoom octaves), drives the courier
 *   u_dfA = (sprint progress or -1, finished-star presence 1..0, low power, completion bloom 0..1)
 */

export const DEEP_FIELD = `
const int DF_N = 7;
uniform vec4 u_dfA;

// Curated emission / reflection pairs: never olive, never sage.
vec3 dfPair(int i, bool second) {
  if (i == 0) return second ? vec3(0.16, 0.56, 0.66) : vec3(0.82, 0.28, 0.40); // H-alpha rose / OIII teal
  if (i == 1) return second ? vec3(0.86, 0.52, 0.30) : vec3(0.26, 0.40, 0.86); // reflection blue / dust amber
  if (i == 2) return second ? vec3(0.28, 0.52, 0.88) : vec3(0.70, 0.28, 0.70); // magenta / cornflower
  if (i == 3) return second ? vec3(0.92, 0.5, 0.44) : vec3(0.76, 0.22, 0.32);  // crimson / peach-rose
  return second ? vec3(0.88, 0.42, 0.56) : vec3(0.44, 0.32, 0.86);              // violet / rose
}

float dfBox(vec2 u, vec2 b) { vec2 d = abs(u) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// A landmark in its own unit disc. aa = one screen pixel in these units.
// rgb is added light (premultiplied), a is how much of the sky behind it is covered.
vec4 dfLandmark(vec2 u, float kind, float h, float aa) {
  float r = length(u);
  if (kind < 0.34) {
    // planetary nebula: a soft, slightly elliptical shell around a hot dwarf
    vec2 e = u * vec2(1.0, 1.18 + 0.2 * h);
    float re = length(e);
    float lobes = 0.8 + 0.2 * cos(atan(e.y, e.x) * 2.0 + h * 6.0);
    float sx = (re - 0.5) / (0.13 + aa);
    float shell = exp(-sx * sx) * lobes;
    float inner = exp(-re * re * 7.0);
    float dwarf = exp(-r * r / (aa * aa * 1.6 + 0.0004));
    return vec4(vec3(0.86, 0.34, 0.42) * shell * 0.5 + vec3(0.25, 0.66, 0.72) * inner * 0.32 + vec3(0.85, 0.92, 1.0) * dwarf * 0.9, 0.0);
  }
  if (kind < 0.58) {
    // globular cluster: a warm glow; individual suns only once they are big enough to resolve
    float glow = exp(-r * r * 3.2);
    vec2 g = u * 13.0;
    ivec2 gc = ivec2(floor(g)) + ivec2(int(h * 997.0), 31);
    float hs = hashI2(gc);
    vec2 f = fract(g) - 0.5 - (vec2(hashI2(gc + ivec2(5, 1)), hashI2(gc + ivec2(2, 7))) - 0.5) * 0.7;
    float cellPx = 1.0 / (13.0 * aa);
    float sr = max(0.12, 0.9 / cellPx);
    float pin = step(hs, glow * 0.7) * exp(-dot(f, f) / (sr * sr)) * (0.12 * 0.12) / (sr * sr);
    pin *= smoothstep(2.0, 5.0, cellPx);
    return vec4(vec3(1.0, 0.86, 0.66) * (glow * 0.3 + exp(-r * r * 22.0) * 0.25) + vec3(1.0, 0.93, 0.8) * pin * 0.9, 0.0);
  }
  if (kind < 0.9) {
    // grand spiral, a little tilted
    vec2 t = u * vec2(1.0, 1.35 + h);
    float rt = length(t) + 1e-3;
    float th = atan(t.y, t.x);
    float arm = 0.5 + 0.5 * cos(2.0 * (th - log(rt) * 2.4) + h * 9.0);
    float detail = smoothstep(0.09, 0.025, aa);              // no arm pattern below ~10 px
    float disk = exp(-rt * 3.4) * mix(0.55, pow(arm, 1.6) * 0.8 + 0.25, detail);
    float core = exp(-rt * rt * 55.0);
    return vec4(vec3(0.55, 0.66, 1.0) * disk * 0.55 + vec3(1.0, 0.86, 0.66) * core * 0.75, 0.0);
  }
  // the outpost: a small station with one lit window and an invented pennant
  float hull = dfBox(u, vec2(0.3, 0.1)) - 0.03;
  float wing = dfBox(vec2(abs(u.x) - 0.66, u.y), vec2(0.22, 0.075));
  float truss = dfBox(u, vec2(0.86, 0.012));
  float mast = dfBox(u - vec2(0.22, 0.24), vec2(0.012, 0.13));
  vec2 fu = u - vec2(0.33, 0.31);
  float flag = dfBox(fu, vec2(0.1, 0.06));
  float a = aa * 1.2;
  float mHull = smoothstep(a, -a, hull);
  float mWing = smoothstep(a, -a, wing);
  float mThin = smoothstep(a, 0.0, min(truss, mast)) * 0.6;
  float mFlag = smoothstep(a, -a, flag);
  vec3 c = vec3(0.12, 0.14, 0.17) * mThin;
  c = mix(c, vec3(0.05, 0.08, 0.2) + vec3(0.04, 0.06, 0.12) * step(0.5, fract(u.x * 18.0)) * smoothstep(0.05, 0.02, aa), mWing);
  c = mix(c, vec3(0.1, 0.11, 0.13) * (0.6 + 0.8 * smoothstep(-0.1, 0.1, u.y)), mHull);
  // invented bicolour: teal hoist over gold fly, split on the diagonal
  c = mix(c, mix(vec3(0.15, 0.55, 0.55), vec3(0.85, 0.66, 0.28), step(fu.x * 0.6 - fu.y, 0.0)) * 0.7, mFlag);
  // a row of portholes, one of them lit late into the night
  vec2 wp = vec2(fract((u.x + 0.2) / 0.1 + 0.5) - 0.5, u.y / 0.1);
  float port = step(abs(u.x), 0.22) * exp(-dot(wp, wp) * 9.0) * mHull;
  float lit = exp(-dot(u - vec2(-0.1, 0.0), u - vec2(-0.1, 0.0)) / (aa * aa * 2.0 + 0.0016));
  float cover = max(max(mHull, mWing), max(mThin, mFlag));
  return vec4(c + vec3(0.25, 0.3, 0.38) * port * 0.3 + vec3(1.0, 0.7, 0.36) * lit * 1.4, cover);
}

// The diplomatic pouch: a sealed canvas bag with a brass seal, tumbling very slowly.
vec4 dfPouch(vec2 u, float aa) {
  float body = dfBox(u, vec2(0.52, 0.36)) - 0.08;
  float handle = abs(length((u - vec2(0.0, 0.44)) * vec2(1.0, 1.4)) - 0.2) - 0.035;
  handle = max(handle, 0.44 - u.y);
  // the flap: a V from the top corners down to the seal
  float flap = max(body + 0.03, 0.44 - 0.62 * (0.6 - abs(u.x)) - u.y);
  float mB = smoothstep(aa, -aa, body);
  float mH = smoothstep(aa, -aa, handle);
  float mF = smoothstep(aa, -aa, flap);
  float seal = smoothstep(aa, -aa, length(u - vec2(0.0, 0.07)) - 0.1);
  float lightSide = 0.65 + 0.6 * smoothstep(-0.5, 0.5, u.y + u.x * 0.4);
  vec3 c = vec3(0.25, 0.21, 0.16) * lightSide * mB + vec3(0.16, 0.13, 0.1) * mH * (1.0 - mB);
  c = mix(c, vec3(0.15, 0.12, 0.1) * lightSide, mF);
  float glint = exp(-dot(u - vec2(-0.03, 0.1), u - vec2(-0.03, 0.1)) * 120.0);   // a catch-light on the brass
  c = mix(c, vec3(0.78, 0.6, 0.28) + vec3(0.5, 0.42, 0.26) * glint, seal);
  return vec4(c, max(mB, mH));
}

vec3 renderDeepField(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 ps = (uv - 0.5) * vec2(asp, 1.0);                     // screen space, 1 unit = screen height
  vec2 p = ps - u_pointer * 0.014;
  float ca = cos(u_frac.y);
  float sa = sin(u_frac.y);
  p = mat2(ca, sa, -sa, ca) * p;
  float zf = u_frac.x;
  float pxScale = u_resolution.y / 1080.0;
  bool low = u_dfA.z > 0.5;
  // Low Power: 5 octave layers instead of 7 and no dust lanes or diffraction spikes.
  float nL = low ? 5.0 : float(DF_N);
  int nLi = int(nL);

  float dens = 0.0;
  float hue = 0.0;
  float fil = 0.0;
  float dust = 0.0;
  float wsum = 0.0;
  float dsum = 0.0;
  vec2 warp = vec2(0.0);
  vec3 stars = vec3(0.0);
  vec3 galaxies = vec3(0.0);
  vec2 mU = vec2(0.0);
  float mKind = 0.0;
  float mH = 0.0;
  float mAA = 1.0;
  float mFade = 0.0;

  for (int i = 0; i < DF_N; i++) {
    if (i >= nLi) break;
    float l = float(i) - zf;                                  // continuous depth level
    float w = smoothstep(-1.0, 0.5, l) * (1.0 - smoothstep(nL - 2.8, nL - 1.0, l));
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
    dens += amp * mix(n, 1.0 - abs(2.0 * n - 1.0), 0.3);
    fil += amp * (1.0 - abs(2.0 * n - 1.0));
    wsum += amp;
    // fine layers barely move hue, warp or dust: fade those terms out with depth
    // (smoothly, so nothing steps when a layer crosses the cut) and skip the fetches
    float hm = 1.0 - smoothstep(3.0, 4.0, l);
    if (hm > 0.0) {
      float m = noiset(q + vec2(3.7, 1.3), o + ivec2(57, 113));
      hue += amp * mix(0.5, m, hm);
      warp += (vec2(n, m) - 0.5) * amp / mult * 2.2 * hm;
      float dm = low ? 0.0 : 1.0 - smoothstep(1.0, 2.0, l);
      if (dm > 0.0) {
        dust += amp * dm * noiset(q * 2.0 + vec2(9.1, 4.4), o * 2 + ivec2(131, 29));
        dsum += amp * dm;
      }
    } else {
      hue += amp * 0.5;
    }

    float ws = w * (1.0 - smoothstep(3.0, 4.4, l));             // w: no pop-in on the short Low Power stack
    if (ws <= 0.0) continue;
    float near = exp2(-0.85 * l);

    // --- stars: one jittered star per lattice cell ---------------------------
    vec2 qs = R * p * mult;
    float D = 4.5;
    vec2 g = qs * D;
    vec2 ci = floor(g);
    vec2 f = g - ci;
    ivec2 sid = ivec2(ci) + ivec2(k * 131, k * 17) + u_cell.zy;
    float rnd = hashI2(sid);
    if (rnd < 0.34) {
      vec2 spos = vec2(hashI2(sid + ivec2(3, 9)), hashI2(sid + ivec2(11, 5))) * 0.64 + 0.18;
      float cellPx = u_resolution.y / (D * mult);
      float d = length(f - spos) * cellPx;
      float mag = pow(hashI2(sid + ivec2(23, 41)), 3.6);
      float r = max(0.8, (0.75 + mag * 2.0 * near) * pxScale);
      // slow, shallow twinkle; the music only deepens it a little
      float tw = 0.9 + 0.1 * sin(u_time * (0.5 + rnd * 2.4) + rnd * 60.0) * (1.0 + u_highs * 0.6);
      float core = exp(-d * d / (r * r)) * (0.22 + mag * 2.4) * min(near, 2.2);
      float halo = mag * near * exp(-d / (5.0 * pxScale + 1.0)) * 0.3;
      if (!low) {
        // faint diffraction cross on the brightest few
        vec2 dv = abs(f - spos) * cellPx / (pxScale + 0.5);
        halo += mag * mag * near * (exp(-dv.x * 0.09 - dv.y * 1.6) + exp(-dv.y * 0.09 - dv.x * 1.6)) * 0.3;
      }
      vec3 tint = mix(vec3(0.68, 0.8, 1.0), vec3(1.0, 0.8, 0.58), hashI2(sid + ivec2(7, 7)));
      stars += tint * (core * tw + halo) * ws;
    }

    // --- a few island universes on a sparser lattice -------------------------
    vec2 gg = qs * 0.9;
    vec2 gi = floor(gg);
    vec2 gf = gg - gi;
    ivec2 gid = ivec2(gi) + ivec2(k * 71, k * 193) + u_cell.yz * 3;
    float gr = hashI2(gid);
    if (gr < 0.1 + 0.2 * u_pA.w) {
      vec2 gp = gf - (vec2(hashI2(gid + ivec2(1, 2)), hashI2(gid + ivec2(5, 3))) * 0.36 + 0.32);
      float ga = hashI2(gid + ivec2(9, 4)) * PI;
      float gc = cos(ga);
      float gs = sin(ga);
      vec2 gv = mat2(gc, gs, -gs, gc) * gp;
      gv.y *= 1.8 + 2.6 * hashI2(gid + ivec2(2, 8));
      float rr = dot(gv, gv);
      float galPx = u_resolution.y / (0.9 * mult);                // pixels per galaxy cell
      float arms = 0.72 + 0.28 * sin(atan(gv.y, gv.x) * 2.0 + sqrt(rr) * 62.0) * smoothstep(250.0, 600.0, galPx);
      float disk = exp(-rr * 230.0) * arms;
      float core = exp(-rr * 4200.0);
      vec3 gcol = vec3(0.62, 0.72, 1.0) * disk * 0.5 + vec3(1.0, 0.9, 0.74) * core * 1.1;
      galaxies += gcol * ws * min(near, 1.6);
    }

    // --- landmarks: roughly one layer in eight carries something worth finding --
    float lh = hashI2(ivec2(k, u_cell.y + 7919));
    if (lh < 0.12 && l < 3.6) {
      float la = hashI2(ivec2(k, u_cell.y + 101)) * TAU;
      // placed in screen space (then into this layer's frame) so the best octave stays
      // inside a phone's narrow frame and clear of the top pills and bottom dock
      vec2 c = R * (mat2(ca, sa, -sa, ca) * vec2(cos(la) * min(asp, 1.0) * 0.85, sin(la) * 0.6) * (0.42 + 0.3 * hashI2(ivec2(k, 211))));
      float sz = 0.1 + 0.05 * hashI2(ivec2(k, 307));
      vec2 du = (qs - c) / sz;
      if (dot(du, du) < 2.25) {
        float aa = mult / (sz * u_resolution.y);
        float kind = hashI2(ivec2(k, u_cell.z + 401));
        float fade = smoothstep(3.6, 2.6, l) * smoothstep(-1.0, -0.3, l);
        // remember it and draw once after the loop (keeps the unrolled shader small)
        mU = du; mKind = kind; mH = hashI2(ivec2(k, 503)); mAA = aa; mFade = fade;
      }
    }
  }

  float inv = 1.0 / max(wsum, 1e-3);
  float d = dens * inv;
  float h = hue * inv;
  float f3 = fil * inv;
  // more open sky than before: the nebula sits in dark space instead of filling the frame
  // (the per-seed term is narrow, and a faint floor keeps some gas in the sparsest skies)
  float neb = smoothstep(0.48, 0.8, d + (u_pA.y - 0.85) * 0.08);
  neb = max(neb, 0.09 * smoothstep(0.42, 0.62, d));
  float filament = pow(clamp(f3 * 1.3, 0.0, 1.0), 3.0);
  float lane = low ? 0.0 : smoothstep(0.52, 0.7, dust / max(dsum, 1e-3)) * u_pA.z * 0.85;

  // palette: one curated pair per cable code, nudged by the time of day
  int pi = int(floor(u_pA.x * 4.999));
  vec3 colA = dfPair(pi, false);
  vec3 colB = dfPair(pi, true);
  float night = u_sky.x;
  vec3 hz = u_horizon / max(max(u_horizon.r, u_horizon.g), max(u_horizon.b, 0.05));
  vec3 todTint = mix(vec3(1.0), hz, 0.24 * (1.0 - 0.7 * night));
  vec3 nebCol = mix(colA, colB, smoothstep(0.36, 0.64, h));
  nebCol = mix(nebCol, vec3(0.24, 0.32, 0.62), smoothstep(0.55, 0.8, 1.0 - d) * 0.45) * todTint;  // thin edges read as blue reflection

  // background stays deep at every hour; daylight hours only lift it a touch
  vec3 bg = mix(vec3(dot(u_skyTop, vec3(0.3, 0.5, 0.2))), u_skyTop, 0.6);    // tame the daytime teal
  vec3 col = bg * (0.32 + 0.12 * (1.0 - night)) + u_skyMid * 0.1 * smoothstep(0.3, 0.7, d);
  // a nearby sun, off-frame, rims the gas from one side by day; gone at midnight
  vec2 sd = normalize(vec2(cos(u_pA.x * 40.0), sin(u_pA.x * 40.0)));
  float rim = smoothstep(-0.2, 1.0, dot(ps / vec2(asp * 0.5, 0.5), sd));
  vec3 sunTint = mix(u_sunCol, u_horizon, 0.6);
  col += sunTint * rim * rim * 0.07 * (1.0 - night);
  vec3 emission = nebCol * (neb * 0.44 + neb * filament * (1.0 + u_energy * 0.18) + pow(neb, 3.0) * 0.2);
  emission += vec3(1.0, 0.95, 0.88) * pow(neb, 5.0) * filament * 0.35;
  emission *= (0.8 + u_sky.z * 0.3) * mix(vec3(1.0), 0.7 + sunTint * 0.9, rim * (1.0 - night) * 0.6);
  col += emission * (1.0 - 0.82 * lane);
  col *= 1.0 - 0.45 * lane * (1.0 - neb);

  float veil = 1.0 - 0.6 * lane - 0.35 * neb;
  col += stars * veil * (0.8 + 0.45 * night + u_energy * 0.1) * (1.0 - u_rain * 0.3);
  col += galaxies * veil * 0.8;
  if (mFade > 0.0) {
    vec4 lm = dfLandmark(mU, mKind, mH, mAA) * mFade;
    col = col * (1.0 - lm.a) + lm.rgb * (1.0 - 0.4 * lane);
  }

  // --- focus sprint: a protostar kindles in a dark globule near the vanishing point
  if (u_dfA.x >= 0.0 || u_dfA.y > 0.0) {
    float prog = max(u_dfA.x, 0.0);
    float done = u_dfA.y;
    vec2 sp = ps - vec2(0.12, 0.07);
    // after a finished sprint the star stays fully kindled and only fades as a whole
    if (done > 0.0) prog = 1.0;
    float bloom = u_dfA.w;
    float on = done > 0.0 ? done : smoothstep(0.0, 0.03, prog);
    float glob = exp(-dot(sp * vec2(1.0, 1.4), sp * vec2(1.0, 1.4)) / 0.0045);
    col *= 1.0 - 0.6 * glob * on * (1.0 - bloom * 0.5);
    float heat = prog * prog;
    vec3 ember = mix(vec3(0.9, 0.3, 0.16), vec3(1.0, 0.88, 0.72), heat);
    col += ember * glob * (1.0 - glob) * on * (0.03 + 0.06 * prog);   // its rim catches the new light
    float px = 1.0 / u_resolution.y;
    float core = exp(-dot(sp, sp) / (px * px * (2.0 + 4.0 * heat)));
    float halo = exp(-length(sp) / (0.006 + 0.02 * heat + 0.03 * bloom));
    // bipolar jets in the last third of the sprint
    float jet = exp(-abs(sp.x * 0.8 + sp.y * 0.6) / (px * 1.5)) * exp(-abs(sp.y * 0.8 - sp.x * 0.6) / 0.03);
    col += ember * on * (core * (0.25 + 0.9 * heat) + halo * (0.05 + 0.2 * heat + 0.25 * bloom) + jet * smoothstep(0.66, 1.0, prog) * 0.12);
  }

  // --- long sessions: after ~40 min, a diplomatic pouch drifts across now and then
  float T = u_pB.x * 45.5;                                    // ~seconds of travel since the page opened
  if (T > 2400.0) {
    float slot = floor((T - 2400.0) / 3300.0);
    int ps0 = int(slot) * 3 + u_cell.y;
    float lt = T - 2400.0 - slot * 3300.0 - hashI(ps0 + 9001) * 1500.0;
    if (lt > 0.0 && lt < 170.0) {
      float dir = hashI(ps0 + 9002) < 0.5 ? -1.0 : 1.0;
      float y0 = -0.18 + 0.4 * hashI(ps0 + 9003);
      float span = asp * 0.5 + 0.08;
      vec2 pc = vec2(dir * mix(-span, span, lt / 170.0), y0 + 0.05 * (lt / 170.0 - 0.5));
      vec2 pu = ps - pc;
      float s = 0.032;
      if (dot(pu, pu) < s * s * 4.0) {
        float a2 = lt * 0.03 + slot;
        pu = mat2(cos(a2), sin(a2), -sin(a2), cos(a2)) * pu / s;
        vec4 pc4 = dfPouch(pu, 1.0 / (s * u_resolution.y));
        col = mix(col, pc4.rgb, pc4.a * smoothstep(0.0, 8.0, lt) * smoothstep(170.0, 162.0, lt));
      }
    }
  }
  return col * 1.35;
}
`;
