/**
 * Rain Corridor's events (visuals/sceneEvents.ts deals them, u_evE): the diplomatic courier in the next lane, a
 * holographic whale, a noodle stall at anchor, delivery drones in formation, umbrellas lost to the wind, and
 * somebody's national day. Everything stands in the corridor's own frame (x across the avenue, y up, z ahead of the
 * camera) and is timed by u_evE.y alone, so a still picture really is still. Nothing here runs between events.
 *
 * The courier, the whale, the stall and the drones are marched as solids inside a bounding sphere, with their edges softened by
 * how near the ray came; the umbrellas are cut from spheres. A solid one
 * shortens hitT, so the traffic behind it stays behind it.
 */
export const RC_EVENTS_HEAD = `
uniform vec4 u_evE;   // kind (0 none), seconds in, seed, opacity

// National day: how far the avenue at distance z has gone over to the national colours. The change rolls in
// from the far end of the avenue and, at the end, rolls away again the same way.
float reNation(float z) {
  if (abs(u_evE.x - 5.0) > 0.5) return 0.0;
  float a = 46.0 - 3.4 * u_evE.y, b = 46.0 - 3.4 * (u_evE.y - 50.0);
  return smoothstep(a, a + 5.0, z) * (1.0 - smoothstep(b, b + 5.0, z)) * u_evE.w;
}
float reNat = 0.0;   // the same, for the wall or sign being shaded now
// The embassy flag's own colours: teal and gold.
vec3 reTint(vec3 c, float h) {
  return reNat <= 0.0 ? c : mix(c, fract(h * 5.17) < 0.55 ? vec3(0.04, 0.80, 0.74) : vec3(1.0, 0.66, 0.20), reNat);
}
`;

export const RC_EVENTS = `
float reBox(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float reCap(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0.0, 1.0)) - r; }
float reEll(vec3 p, vec3 r) { float k = length(p / r); return k * (k - 1.0) / max(length(p / (r * r)), 1e-4); }
float reCyl(vec3 p, float r, float h) { vec2 d = vec2(length(p.xz) - r, abs(p.y) - h); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)); }
vec2 reU(vec2 a, float d, float m) { return d < a.x ? vec2(d, m) : a; }
mat2 reRot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// The courier on a hover scooter, pouch strapped on behind. +z is the way they ride, y = 0 under the hull.
vec2 reCourier(vec3 p, float et) {
  float up = smoothstep(17.5, 19.0, et) * (1.0 - smoothstep(23.0, 24.5, et));   // a hand raised, in passing
  vec3 s = vec3(abs(p.x), p.yz);
  vec2 r = vec2(reBox(p - vec3(0.0, 0.25, 0.02), vec3(0.085, 0.045, 0.38), 0.04), 1.0);
  r = reU(r, reBox(p - vec3(0.0, 0.35, -0.2), vec3(0.085, 0.07, 0.21), 0.05), 1.0);
  r = reU(r, reCap(p, vec3(0.0, 0.27, 0.40), vec3(0.0, 0.55, 0.29), 0.06), 1.0);
  r = reU(r, reCyl(vec3(p.x, p.y - 0.15, abs(p.z) - 0.33), 0.135, 0.03) - 0.012, 8.0);
  r = reU(r, reCap(s, vec3(0.0, 0.60, 0.27), vec3(0.18, 0.62, 0.23), 0.014), 1.0);
  // coat, arms, legs
  float c = min(reCap(p, vec3(0.0, 0.47, -0.13), vec3(0.0, 0.72, -0.05), 0.098), reEll(p - vec3(0.0, 0.44, -0.12), vec3(0.15, 0.09, 0.16)));
  vec3 eR = mix(vec3(0.18, 0.60, 0.09), vec3(0.27, 0.75, 0.02), up), hR = mix(vec3(0.16, 0.62, 0.22), vec3(0.25, 0.98, 0.05), up);
  c = min(c, min(reCap(p, vec3(0.10, 0.73, -0.04), eR, 0.042), reCap(p, eR, hR, 0.034)));
  c = min(c, min(reCap(p, vec3(-0.10, 0.73, -0.04), vec3(-0.18, 0.60, 0.09), 0.042), reCap(p, vec3(-0.18, 0.60, 0.09), vec3(-0.16, 0.62, 0.22), 0.034)));
  r = reU(r, c, 2.0);
  r = reU(r, min(reCap(s, vec3(0.08, 0.43, -0.08), vec3(0.11, 0.42, 0.13), 0.05), reCap(s, vec3(0.11, 0.42, 0.13), vec3(0.10, 0.31, 0.12), 0.04)), 3.0);
  r = reU(r, reEll(p - vec3(0.0, 0.91, -0.01), vec3(0.092, 0.1, 0.108)), 4.0);
  // the pouch
  r = reU(r, reBox(p - vec3(0.0, 0.57, -0.36), vec3(0.17, 0.155, 0.10), 0.03), 5.0);
  return r;
}

// The whale, half a length = 1, +z its head.
vec2 reWhale(vec3 p, float et) {
  float tw = smoothstep(0.35, -1.0, p.z);
  p.y -= (0.17 * tw + 0.015) * sin(et * 1.05 + p.z * 1.9);
  float u = clamp((p.z + 1.0) * 0.5, 0.0, 1.0);
  float u2 = u * u, u4 = u2 * u2;
  float r = mix(0.028, 0.25, smoothstep(0.0, 0.70, u)) * sqrt(max(1.0 - u4 * u2, 0.0));
  float jaw = 0.86 + 0.18 * smoothstep(0.45, 0.8, u) * step(p.y, 0.0);
  vec3 q = vec3(p.x, p.y / jaw, max(abs(p.z) - 0.995, 0.0));
  float d = (length(q) - r) * 0.7;
  vec3 s = vec3(abs(p.x), p.yz);
  // flukes, long pectoral fins, a small dorsal
  vec3 f = s - vec3(0.17, 0.0, -1.03);
  f.z += 0.65 * f.x + 0.5 * f.x * f.x;
  d = min(d, reEll(f, vec3(0.24, 0.018, 0.085)) * 0.7);
  vec3 g = s - vec3(0.17, -0.10, 0.36);
  g.xy = reRot(0.55 + 0.12 * sin(et * 0.6)) * g.xy;
  g.z += 0.75 * g.x;
  d = min(d, reEll(g - vec3(0.20, 0.0, 0.0), vec3(0.27, 0.02, 0.075)) * 0.7);
  vec3 h = p - vec3(0.0, 0.17, -0.34);
  h.z += 0.8 * h.y;
  d = min(d, reEll(h, vec3(0.014, 0.09, 0.085)) * 0.7);
  return vec2(d, 1.0);
}

// The noodle stall. x across (- toward the open avenue), y up from the deck, z along it.
vec2 reStall(vec3 p, float et) {
  float az = abs(p.z);
  vec2 r = vec2(reBox(p - vec3(0.0, -0.07 + 0.05 * az * az, 0.0), vec3(0.38, 0.055, 0.86), 0.04) * 0.9, 1.0);
  r = reU(r, reBox(p - vec3(-0.06, 0.15, 0.02), vec3(0.055, 0.15, 0.62), 0.01), 2.0);
  r = reU(r, reBox(p - vec3(-0.08, 0.31, 0.02), vec3(0.10, 0.012, 0.66), 0.008), 2.0);
  r = reU(r, reBox(p - vec3(0.355, 0.42, 0.0), vec3(0.012, 0.42, 0.74), 0.005), 11.0);
  r = reU(r, reCap(vec3(abs(p.x), p.y, az), vec3(0.34, 0.0, 0.74), vec3(0.34, 0.86, 0.74), 0.016), 2.0);
  // a tiled roof, its corners turned up
  float ax = abs(p.x);
  float rf = 1.06 - 0.62 * ax + 0.42 * ax * ax + 0.10 * az * az * az * az;
  r = reU(r, max(max((abs(p.y - rf) - 0.028) * 0.8, ax - 0.48), az - 0.93), 3.0);
  // lanterns along the open side and across the near end, the cloth behind them
  float i = clamp(floor(p.z / 0.29 + 0.5), -2.0, 2.0);
  float sw = 0.012 * sin(et * 1.1 + i * 1.7);
  float l = reEll(p - vec3(-0.44 + sw, 0.70, i * 0.29), vec3(0.062, 0.075, 0.062));
  l = min(l, reEll(vec3(abs(p.x) - 0.31, p.y - 0.735, p.z + 0.88 + sw), vec3(0.052, 0.064, 0.052)));
  r = reU(r, l, 4.0);
  r = reU(r, reBox(p - vec3(-0.35 + 0.008 * sin(et * 1.3 + p.z * 9.0) * (0.86 - p.y) * 6.0, 0.765, 0.0), vec3(0.004, 0.075, 0.70), 0.003) * 0.8, 5.0);
  // the cook, one arm at the pot
  float st = et * 1.6;
  vec3 ladle = vec3(0.10 + 0.03 * cos(st), 0.47, -0.24 + 0.03 * sin(st));
  float k = min(reCap(p, vec3(0.20, 0.08, 0.0), vec3(0.19, 0.44, 0.0), 0.078), min(reCap(p, vec3(0.17, 0.46, -0.07), ladle, 0.026), reCap(p, vec3(0.17, 0.46, 0.07), vec3(0.05, 0.36, 0.13), 0.026)));
  r = reU(r, k, 6.0);
  r = reU(r, reEll(p - vec3(0.18, 0.59, 0.0), vec3(0.055, 0.065, 0.055)), 7.0);
  r = reU(r, reCyl(p - vec3(0.10, 0.37, -0.26), 0.085, 0.055) - 0.006, 8.0);
  // two at the counter, on stools: a grey suit, and a yellow raincoat with a pouch by its feet
  for (int c = 0; c < 2; c++) {
    vec3 q = p - vec3(-0.27, 0.0, c == 0 ? -0.16 : 0.27);
    q.x += 0.02 * sin(et * 0.5 + float(c) * 2.0) * q.y;
    float b = min(reCap(q, vec3(0.0, 0.23, 0.0), vec3(0.03, 0.42, 0.0), 0.070), reCap(vec3(q.xy, abs(q.z)), vec3(0.02, 0.42, 0.075), vec3(0.13, 0.35, 0.06), 0.024));
    r = reU(r, b, c == 0 ? 9.0 : 10.0);
    r = reU(r, reEll(q - vec3(0.045, 0.555, 0.0), vec3(0.052, 0.062, 0.052)), 7.0);
    r = reU(r, min(reCyl(q - vec3(0.0, 0.15, 0.0), 0.062, 0.012), reCyl(q - vec3(0.0, 0.07, 0.0), 0.012, 0.08)), 1.0);
  }
  r = reU(r, reBox(p - vec3(-0.29, 0.045, 0.46), vec3(0.05, 0.06, 0.075), 0.02), 12.0);
  return r;
}

// A delivery drone: a slim body, four ducted rotors on arms, the parcel slung below. +z is the way it goes.
vec2 reDrone(vec3 p) {
  vec3 s = abs(p);
  vec2 r = vec2(reBox(p - vec3(0.0, 0.012, 0.0), vec3(0.05, 0.026, 0.095), 0.022), 1.0);
  r = reU(r, reCap(vec3(s.x, p.y, s.z), vec3(0.02, 0.012, 0.04), vec3(0.10, 0.018, 0.075), 0.011), 1.0);
  vec3 q = vec3(s.x - 0.15, p.y - 0.022, s.z - 0.115);
  r = reU(r, length(vec2(length(q.xz) - 0.068, max(abs(q.y) - 0.012, 0.0))) - 0.007, 8.0);
  r = reU(r, max(length(q.xz) - 0.018, abs(q.y) - 0.012), 1.0);
  r = reU(r, reBox(p - vec3(0.0, -0.075, 0.0), vec3(0.062, 0.052, 0.062), 0.006), 5.0);
  return r;
}

vec2 reMap(vec3 p, float et) { return u_evE.x < 1.5 ? reCourier(p, et) : u_evE.x < 2.5 ? reWhale(p, et) : u_evE.x < 3.5 ? reStall(p, et) : reDrone(p); }

// March o + d t (d a unit vector) through the solid of this event, inside radius R of its middle.
// Returns distance, material and coverage (0: clear of it). w = a pixel's width at distance 1.
vec3 reMarch(vec3 o, vec3 d, vec3 mid, float R, float tMax, float w, float et) {
  vec3 m = o - mid;
  float b = dot(m, d), h = b * b - dot(m, m) + R * R;
  if (h <= 0.0) return vec3(0.0);
  h = sqrt(h);
  float t = max(-b - h, 0.02), tE = min(-b + h, tMax);
  float best = 1e3, bt = 0.0, bm = 0.0;
  for (int i = 0; i < 72; i++) {
    if (t > tE) break;
    vec2 r = reMap(o + d * t, et);
    float k = r.x / (w * t);
    if (k < best) { best = k; bt = t; bm = r.y; }
    if (k < 0.3) break;
    t += max(r.x * 0.92, w * t * 0.3);
  }
  return vec3(bt, bm, clamp(1.3 - best, 0.0, 1.0));
}
vec3 reNormal(vec3 p, float e, float et) {
  vec3 n = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 k = 0.5773 * (2.0 * vec3(float(((i + 3) >> 1) & 1), float((i >> 1) & 1), float(i & 1)) - 1.0);
    n += k * reMap(p + k * e, et).x;
  }
  return normalize(n);
}

// Light on something small in the open avenue: each side of the street's neon, the sky, a wet edge.
vec3 reLit(vec3 base, vec3 n, vec3 rd, float night, float gloss) {
  vec3 L = mix(neonSide(0.2, -1.0), vec3(0.6), 0.35), R = mix(neonSide(0.2, 1.0), vec3(0.6), 0.35);
  float f = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  float l = max(-n.x * 0.8 + 0.25, 0.0), r = max(n.x * 0.8 + 0.25, 0.0);
  vec3 c = base * (u_skyMid * (0.7 + 0.5 * n.y) + vec3(0.20, 0.21, 0.25) * (0.6 + 0.4 * n.y) + (L * l + R * r) * (0.25 + 0.45 * night) + vec3(0.9) * u_sky.z * (1.0 - night) * (0.5 + 0.5 * n.y));
  c += base * vec3(1.0, 0.86, 0.68) * 0.42 * max(dot(n, normalize(vec3(-0.35, 0.55, -0.75))), 0.0);   // the lit city behind the camera
  return c + (L * l + R * r) * f * gloss * (0.4 + 0.6 * night);
}

const vec3 RE_POUCH = vec3(0.95, 0.40, 0.07);
const vec3 RE_COAT = vec3(0.92, 0.70, 0.10);

// Paints the event over col. ro / rd as in the corridor; hitT comes in as the wall behind and is shortened by a solid.
void rcEvent(inout vec3 col, inout float hitT, vec3 ro, vec3 rd, float pixA, float night, float neonK, float fogK, vec3 haze) {
  float et = u_evE.y, op = u_evE.w;
  int kind = int(u_evE.x + 0.5);
  float flip = u_evE.z < 0.5 ? -1.0 : 1.0;   // which side of the avenue
  float wall = hitT;

  if (kind == 1) {
    // up from behind, alongside for a while, then off ahead
    float a = smoothstep(0.0, 9.0, et), z = smoothstep(29.0, 47.0, et);
    float go = z * z * 40.0;
    float beside = min(0.62, 0.62 * u_resolution.x / u_resolution.y);   // on a tall screen, nearer the middle
    vec3 P = vec3(ro.x * (1.0 - 0.7 * z) + flip * mix(mix(0.95, beside, a), 0.2, smoothstep(28.0, 38.0, et)), ro.y - mix(1.2, 0.60, a) + 0.018 * sin(et * 1.3) + 0.35 * z, mix(-1.4, 2.0, a) + 0.12 * sin(et * 0.37) + go);
    float lean = -flip * (0.10 * sin(et * 0.45) + 0.28 * smoothstep(27.0, 30.0, et) * (1.0 - smoothstep(33.0, 38.0, et)));
    const float S = 0.62;
    mat2 B = reRot(lean), Y = reRot(flip * 0.20 * (1.0 - z));
    vec3 o = (ro - P) / S, d = rd;
    o.xz = Y * o.xz; d.xz = Y * d.xz;
    o.xy = B * o.xy; d.xy = B * d.xy;
    vec3 m = reMarch(o, d, vec3(0.0, 0.52, 0.0), 0.72, wall / S, pixA, et);
    // head lamp ahead of it, the ring of light it rides on
    vec3 G = P + vec3(0.0, 0.05, 0.0);
    float under = pointGlow(ro + rd * 0.0, rd, G + vec3(0.0, 0.0, 0.21), wall, pixA, 0.07) + pointGlow(ro, rd, G - vec3(0.0, 0.0, 0.21), wall, pixA, 0.07);
    col += vec3(0.25, 0.85, 1.0) * under * 0.9 * op;
    float near = smoothstep(0.35, 0.9, P.z);
    if (m.z > 0.0) {
      vec3 p = o + d * m.x;
      vec3 n = reNormal(p, max(0.002, pixA * m.x), et);
      vec3 c;
      float gloss = 0.7;
      if (m.y < 1.5) { c = mix(vec3(0.05, 0.06, 0.08), vec3(0.10, 0.22, 0.30), step(0.3, p.y)); gloss = 1.1; }
      else if (m.y < 2.5) {
        // a yellow raincoat: a reflective band across the back, a seam, dark gloves
        float w2 = max(pixA * m.x, 0.002);
        c = RE_COAT * (0.62 + 0.2 * smoothstep(0.45, 0.7, p.y)) * (1.0 - 0.35 * lineAA(abs(p.y - 0.455), 0.004, w2));
        if (abs(p.x) < 0.115) c = mix(c, vec3(0.86, 0.88, 0.90), boxAA(p.y, 0.745, 0.768, w2));
        c = mix(c, vec3(0.04), smoothstep(0.075, 0.05, min(length(p - vec3(-0.16, 0.62, 0.22)), length(p - mix(vec3(0.16, 0.62, 0.22), vec3(0.25, 0.98, 0.05), smoothstep(17.5, 19.0, et) * (1.0 - smoothstep(23.0, 24.5, et)))))));
      }
      else if (m.y < 3.5) c = vec3(0.05, 0.055, 0.075);
      else if (m.y < 4.5) { c = mix(vec3(0.62, 0.64, 0.66), vec3(0.02, 0.03, 0.05), smoothstep(0.02, 0.035, p.z) * smoothstep(0.98, 0.96, p.y)); c = mix(c, RE_POUCH, step(abs(p.x), 0.014) * step(p.z, 0.03)); gloss = 1.4; }
      else if (m.y < 5.5) c = RE_POUCH * 0.75;
      else c = vec3(0.03, 0.035, 0.045);
      c = reLit(c, n, d, night, gloss * 0.6);
      if (m.y > 4.5 && m.y < 5.5) {
        float w2 = max(pixA * m.x, 0.002);
        // the pouch from behind: straps, a flap, the tag and its seal
        if (n.z < -0.4) {
          c *= 1.0 - 0.45 * lineAA(abs(p.y - 0.60), 0.004, w2);
          c = mix(c, vec3(0.10, 0.05, 0.03), boxAA(abs(p.x), 0.095, 0.115, w2));
          c = mix(c, vec3(0.78, 0.76, 0.68) * (0.5 + 0.3 * night), boxAA(p.x, -0.06, 0.06, w2) * boxAA(p.y, 0.48, 0.56, w2));
          c = mix(c, vec3(0.7, 0.05, 0.07), clamp(0.5 - (length(p.xy - vec2(0.03, 0.51)) - 0.016) / w2, 0.0, 1.0));
          c = mix(c, vec3(0.12), boxAA(p.x, -0.05, 0.0, w2) * boxAA(abs(p.y - 0.525), 0.006, 0.013, w2));
        }
      }
      if (m.y < 1.5 && p.z < -0.36 && p.y < 0.4) c += vec3(1.0, 0.10, 0.12) * 1.5 * step(abs(p.x), 0.07) * step(abs(p.y - 0.33), 0.022);
      if (m.y > 7.5 && n.y < -0.3) c += vec3(0.25, 0.85, 1.0) * 1.1;
      float tH = m.x * S, k = m.z * op * near;
      col = mix(col, mix(c, haze, 1.0 - exp(-tH * fogK)), k);
      if (k > 0.5) hitT = min(hitT, tH);
    }
    // the pouch's own green lamp, as on the courier drones, and the tail lamp's bloom
    vec3 lampO = vec3(0.0, 0.745, -0.36) * S, tailO = vec3(0.0, 0.33, -0.44) * S;
    lampO.xy = lampO.xy * B; tailO.xy = tailO.xy * B;
    lampO.xz = lampO.xz * Y; tailO.xz = tailO.xz * Y;
    vec2 e1 = vec2(0.0), e2 = vec2(0.0);
    vec3 dl = P + lampO - ro, dt = P + tailO - ro;
    float tl = dot(dl, rd), tt = dot(dt, rd);
    float pl = length(dl - rd * tl), pt = length(dt - rd * tt);
    if (tl > 0.3 && tl < wall) col += vec3(0.3, 1.0, 0.45) * (exp(-pl * pl / max(2e-4, 2.0 * pixA * pixA * tl * tl)) * 1.6 + exp(-pl * 22.0) * 0.28) * (0.65 + 0.35 * sin(et * 2.1)) * near * op;
    if (tt > 0.3 && tt < wall) col += vec3(1.0, 0.14, 0.16) * exp(-pt * 16.0) * 0.35 * near * op;
  } else if (kind == 2) {
    // out of one side of the street, across the avenue above the traffic, into the other
    float k = et / 62.0;
    float yaw = -flip * mix(1.18, 0.95, k);
    vec3 P = vec3(flip * mix(5.0, -5.6, k), ro.y + 1.0 + 0.22 * sin(et * 0.21), mix(10.5, 7.0, k));
    const float S = 2.9;
    // its nose toward -flip x and the camera
    float cy = cos(yaw), sy = sin(yaw);
    vec3 fwd = vec3(sy, 0.05 * cos(et * 0.21), -cy); fwd = normalize(fwd);
    vec3 sd = normalize(cross(vec3(0.0, 1.0, 0.0), fwd)), upv = cross(fwd, sd);
    vec3 rel = (ro - P) / S;
    vec3 o = vec3(dot(rel, sd), dot(rel, upv), dot(rel, fwd)), d = vec3(dot(rd, sd), dot(rd, upv), dot(rd, fwd));
    vec3 cA = vec3(0.10, 0.75, 1.0), cB = vec3(0.55, 0.35, 1.0);
    // the light it throws on the walls and the wet air
    vec3 W = ro + rd * wall - P;
    if (wall < 45.0) col += mix(cA, cB, 0.35) * exp(-dot(W, W) * 0.16) * 0.10 * op * (0.35 + 0.65 * night);
    vec3 m = reMarch(o, d, vec3(0.0), 1.25, wall / S, pixA, et);
    float tc = -dot(o, d);
    vec3 cl = o + d * tc;
    if (tc * S < wall + 2.0) col += cA * exp(-dot(cl * vec3(1.0, 1.6, 0.7), cl) * 5.0) * 0.07 * op;
    if (m.z > 0.0) {
      vec3 p = o + d * m.x;
      vec3 n = reNormal(p, max(0.004, pixA * m.x), et);
      float w2 = pixA * m.x;
      float f = 1.0 - abs(dot(n, d));
      float belly = smoothstep(0.02, -0.12, p.y);
      vec3 hue = mix(cA, cB, clamp(0.5 - 0.5 * p.z + 0.25 * sin(et * 0.3), 0.0, 1.0));
      vec3 c = hue * (0.10 + 0.95 * f * f + 0.16 * max(n.y, 0.0));
      // throat grooves, a mottled back that glints like plankton
      float gr = abs(fract(atan(p.x, -p.y) * 7.0) - 0.5);
      c += hue * lineAA(gr, 0.10, w2 * 40.0) * belly * smoothstep(-0.1, 0.2, p.z) * 0.42;
      vec3 g = p * 17.0; vec3 gi = floor(g);
      float hs = hashI2(ivec2(int(gi.x) + int(gi.z) * 57, int(gi.y) + 91));
      float dotR = length(fract(g) - 0.5);
      c += vec3(0.7, 0.95, 1.0) * step(0.80, hs) * smoothstep(0.42, 0.08, dotR) * (0.45 + 0.4 * sin(et * 0.8 + hs * 60.0)) * (1.0 - belly) * (1.0 - smoothstep(0.02, 0.06, w2));
      // projected line by line
      float ln = p.y * 34.0 - et * 0.7;
      c *= 1.0 - 0.34 * smoothstep(0.25, 0.5, abs(fract(ln) - 0.5)) * (1.0 - smoothstep(0.2, 0.6, w2 * 34.0));
      // the eye
      vec3 ey = vec3(abs(p.x) - 0.225, p.y + 0.055, p.z - 0.60);
      float ed = length(ey.yz);
      if (abs(ey.x) < 0.09) c = mix(c, vec3(0.01, 0.03, 0.06), smoothstep(0.030, 0.022, ed)) + vec3(0.9, 1.0, 1.0) * (smoothstep(0.010, 0.004, length(ey.yz - vec2(0.008, 0.006))) + 0.6 * smoothstep(0.008, 0.0, abs(ed - 0.034)));
      float kA = m.z * op * exp(-m.x * S * fogK * 0.6);
      col = mix(col, col * 0.34 + c * (1.0 + 0.6 * night), kA);
    }
  } else if (kind == 3) {
    // at anchor on one side; the flight goes by it
    vec3 P = vec3(flip * max(0.92, flip * ro.x + 0.74), 4.95 + 0.02 * sin(et * 0.8), 30.5 - 0.55 * et);
    vec3 o = ro - P, d = rd;
    o.x *= flip; d.x *= flip;
    float R = 1.12;
    vec3 mid = vec3(0.0, 0.45, 0.0);
    vec3 warm = vec3(1.0, 0.62, 0.28);
    // its light on the wall and in the rain
    vec3 W = o + d * wall - mid;
    col += warm * exp(-dot(W, W) * 0.8) * 0.16 * op * (0.4 + 0.6 * night);
    float tc = dot(mid - o, d);
    if (tc > 0.0 && tc < wall + 1.0) { vec3 q = o + d * tc - mid; col += warm * exp(-dot(q, q) * 1.9) * 0.10 * op * exp(-tc * fogK); }
    vec3 m = reMarch(o, d, mid, R, wall, pixA, et);
    float tS = wall;
    if (m.z > 0.0) {
      vec3 p = o + d * m.x;
      vec3 n = reNormal(p, max(0.002, pixA * m.x), et);
      float w2 = max(pixA * m.x, 0.002);
      vec3 b = vec3(0.1), em = vec3(0.0);
      float ms = m.y;
      if (ms < 1.5) { b = vec3(0.09, 0.10, 0.12); em = vec3(0.1, 0.8, 0.9) * lineAA(abs(p.y + 0.075 - 0.05 * p.z * p.z), 0.008, w2) * 1.3 * neonK; }
      else if (ms < 2.5) { b = vec3(0.34, 0.18, 0.09) * (0.8 + 0.3 * step(0.5, fract(p.z * 9.0)) * (1.0 - smoothstep(0.02, 0.05, w2))); }
      else if (ms < 3.5) { float tl = abs(fract(p.z * 14.0) - 0.5); b = mix(vec3(0.05, 0.10, 0.12), vec3(0.10, 0.19, 0.21), smoothstep(0.1, 0.4, tl)); em = vec3(1.0, 0.25, 0.2) * step(0.462, abs(p.x)) * 0.55 * neonK; }
      else if (ms < 4.5) { float rib = 0.82 + 0.18 * smoothstep(0.1, 0.35, abs(fract(p.y * 55.0) - 0.5)); b = vec3(0.3, 0.05, 0.03); em = mix(vec3(1.0, 0.20, 0.08), vec3(1.0, 0.62, 0.26), pow(max(dot(n, -d), 0.0), 2.0)) * 1.25 * rib * smoothstep(0.075, 0.066, abs(p.y - (p.z < -0.75 ? 0.735 : 0.70))); }
      else if (ms < 5.5) { float sl = abs(fract(p.z / 0.28 + 0.5) - 0.5); b = vec3(0.06, 0.09, 0.30); b = mix(b, vec3(0.8, 0.78, 0.7), clamp(0.5 - (abs(length(vec2(sl * 0.28, p.y - 0.755)) - 0.034) - 0.007) / w2, 0.0, 1.0)); b *= 1.0 - 0.8 * lineAA(0.5 - sl, 0.02, w2 * 3.6) * step(p.y, 0.80); em = b * 0.35; }
      else if (ms < 6.5) b = vec3(0.72, 0.72, 0.70);
      else if (ms < 7.5) { b = p.y > 0.57 + 0.4 * (p.x < 0.0 ? -p.x - 0.225 : 0.0) ? vec3(0.05, 0.035, 0.03) : vec3(0.55, 0.36, 0.25); if (p.x > 0.05) b = mix(b, vec3(0.75, 0.1, 0.08), boxAA(p.y, 0.595, 0.62, w2)); }
      else if (ms < 8.5) { b = vec3(0.38, 0.40, 0.42); em = warm * 0.8 * step(0.42, p.y) * step(length(p.xz - vec2(0.10, -0.26)), 0.075); }
      else if (ms < 9.5) b = vec3(0.13, 0.14, 0.18);
      else if (ms < 10.5) b = RE_COAT * 0.8;
      else if (ms < 11.5) {
        // shelves of bottles and bowls against the back, a paper menu
        vec2 g = vec2(p.z * 13.0, (p.y - 0.42) * 5.5);
        float hb = hashI2(ivec2(floor(g)) + ivec2(9, 40));
        vec2 gf = fract(g);
        b = vec3(0.17, 0.10, 0.06) * (0.8 + 0.2 * step(0.08, abs(fract(p.z * 6.5) - 0.5)));
        float bt = step(0.42, p.y) * step(p.y, 0.78) * step(0.25, hb) * boxAA(gf.x, 0.2, 0.8, w2 * 13.0) * boxAA(gf.y, 0.08, 0.35 + 0.4 * fract(hb * 7.0), w2 * 5.5);
        vec3 bc = hb < 0.45 ? vec3(0.10, 0.45, 0.30) : hb < 0.65 ? vec3(0.75, 0.72, 0.65) : hb < 0.82 ? vec3(0.6, 0.25, 0.08) : vec3(0.15, 0.3, 0.6);
        b = mix(b, bc, bt); em = bc * bt * 0.18;
      } else b = RE_POUCH * 0.8;
      vec3 c = reLit(b, n, d, night, 0.45);
      // the stall's own light: under the roof, and from the lanterns
      vec3 l1 = vec3(-0.02, 0.82, -0.05) - p, l2 = vec3(-0.44, 0.70, clamp(p.z, -0.58, 0.58)) - p, l3 = vec3(0.0, 0.70, -0.90) - p;
      c += b * vec3(1.0, 0.70, 0.40) * (max(dot(n, normalize(l1)), 0.0) * 0.42 / (0.08 + dot(l1, l1)) * step(p.y, 0.95)
        + max(dot(n, normalize(l2)) * 0.8 + 0.2, 0.0) * 0.05 / (0.02 + dot(l2, l2)) + max(dot(n, normalize(l3)) * 0.8 + 0.2, 0.0) * 0.05 / (0.02 + dot(l3, l3)));
      c += em;
      col = mix(col, mix(c, haze, 1.0 - exp(-m.x * fogK)), m.z * op);
      if (m.z * op > 0.5) { hitT = min(hitT, m.x); tS = m.x; }
    }
    // steam off the pot, curling out from under the roof
    vec3 pot = vec3(0.02, 0.45, -0.26);
    vec2 dh = d.xz; float th = dot(pot.xz - o.xz, dh) / max(dot(dh, dh), 1e-4);
    if (th > 0.3 && th < tS + 0.25) {
      vec3 q = o + d * th - pot;
      float h = q.y, across = dot(q.xz, normalize(vec2(d.z, -d.x)));
      if (h > 0.0 && h < 1.1) {
        across += 0.10 * h * sin(h * 7.0 - et * 1.1) + 0.15 * h * h;
        float wd = 0.05 + 0.17 * h;
        float nz = noiset(vec2(across * 9.0, h * 5.0 - et * 0.8), ivec2(3, 8));
        col += vec3(1.0, 0.86, 0.70) * exp(-across * across / (wd * wd)) * smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.35, 1.1, h)) * smoothstep(0.25, 0.8, nz) * 0.34 * op * exp(-th * fogK);
      }
    }
  } else if (kind == 4) {
    // nine in a V overhead, going the camera's way a little faster, and one more that is late
    float bT = 1e4; vec4 body = vec4(0.0); vec3 acc = vec3(0.0);
    const float DS = 1.45;
    for (int i = 0; i < 10; i++) {
      float fi = float(i);
      bool late = i == 9;
      float arm = late ? 0.0 : floor((fi + 1.0) * 0.5), sd = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
      vec3 q = vec3(sd * arm * 0.33, 0.115 * arm + 0.03 * sin(et * 0.9 + fi * 1.9), -0.62 * arm);
      float lead = -0.6 + 0.24 * et + 0.0025 * et * et;
      if (late) q = vec3(flip * (0.45 + 0.30 * sin(et * 0.8)), -0.42 + 0.10 * sin(et * 1.7), -mix(9.5, 3.4, smoothstep(12.0, 52.0, et)));
      vec3 P = vec3(q.x, ro.y + 0.62 + q.y, lead + q.z);
      if (P.z < 0.2) continue;
      vec3 dc = P - ro;
      float tc = dot(dc, rd);
      vec3 cl = dc - rd * tc;
      float near = smoothstep(0.7, 1.8, P.z);
      if (tc < 0.3 || tc > wall || dot(cl, cl) > 0.6 + 40.0 * pixA * pixA * tc * tc) continue;
      float ph = et * 1.7 - arm * 0.55 + (late ? 2.0 : 0.0);
      // nav lamps, a warm glow from the parcel
      acc += (sd > 0.0 ? vec3(0.25, 1.0, 0.45) : vec3(1.0, 0.18, 0.2)) * pointGlow(ro, rd, P + vec3(sd * 0.2, 0.0, 0.0), wall, pixA, 0.026) * (0.7 + 0.9 * smoothstep(0.4, 1.0, sin(ph))) * near;
      acc += vec3(1.0, 0.62, 0.25) * exp(-dot(cl, cl) * 30.0) * 0.10 * near * exp(-tc * fogK);
      if (dot(cl, cl) < 0.16) {
        float tilt = late ? 0.30 * cos(et * 0.8) * flip : 0.06 * sin(et * 0.7 + fi);
        mat2 M = reRot(tilt);
        vec3 o = -dc / DS, d = rd;
        o.xy = M * o.xy; d.xy = M * d.xy;
        vec3 m = reMarch(o, d, vec3(0.0, -0.03, 0.0), 0.27, min(bT, wall) / DS, pixA, et);
        if (m.z > 0.0) {
          float tH = m.x * DS;
          vec3 p = o + d * m.x, n = reNormal(p, max(0.0015, pixA * m.x), et);
          float w2 = max(pixA * m.x, 0.001);
          vec3 b;
          if (m.y > 4.5 && m.y < 5.5) {
            // brown paper, tape and a label; the late one carries orange
            bool endOn = abs(n.z) > 0.6;
            b = late ? RE_POUCH : vec3(0.62, 0.42, 0.24);
            b = mix(b, late ? vec3(0.12, 0.06, 0.03) : vec3(0.80, 0.64, 0.42), boxAA(endOn || abs(n.y) > 0.6 ? p.x : p.z, -0.012, 0.012, w2));
            if (endOn) b = mix(b, vec3(0.85, 0.83, 0.76), boxAA(p.x, 0.02, 0.05, w2) * boxAA(p.y, -0.075, -0.045, w2));
            b = reLit(b, n, d, night, 0.2);
          } else b = reLit(m.y > 7.5 ? vec3(0.06, 0.065, 0.075) : vec3(0.42, 0.45, 0.50), n, d, night, 0.8);
          if (m.y < 1.5 && p.z < -0.085) b += vec3(1.0, 0.12, 0.14) * 1.4;
          if (m.y > 7.5) b += (p.x > 0.0 ? vec3(0.1, 0.9, 0.35) : vec3(1.0, 0.12, 0.15)) * 0.35 * smoothstep(-0.2, -0.9, n.y);
          bT = tH; body = mix(body, vec4(b, 1.0), m.z * near);
        }
      }
    }
    if (body.w > 0.0) {
      col = mix(col, mix(body.rgb, haze, 1.0 - exp(-bT * fogK)), body.w * op);
      if (body.w * op > 0.5) hitT = bT;
    }
    col += acc * op;
  } else if (kind == 5) {
    // strings of pennants and small lamps over the avenue, three blocks apart, going up as the colours arrive
    if (rd.z > 0.05) {
      float zf = float(((u_cell.y % 3) + 3) % 3) + u_frac.y;
      for (int j = 1; j < 11; j++) {
        float z = float(j) * 3.0 - zf + 0.5;
        float t = (z - ro.z) / rd.z;
        if (t < 0.8 || t > wall) continue;
        float up = reNation(z) * (1.0 - smoothstep(20.0, 28.0, z)) * smoothstep(0.8, 2.2, z);
        if (up <= 0.0 || abs(z - u_rcTurn.x) < 3.0) continue;
        vec3 q = ro + rd * t;
        if (abs(q.x) > 2.0) continue;
        int row = u_cell.y + j * 3 - ((u_cell.y % 3) + 3) % 3;
        float hr = hashI(row * 13 + 5);
        float w2 = max(pixA * t, 1e-4);
        float y0 = 7.05 + 1.0 * hr + (hr - 0.5) * 0.3 * q.x - 0.45 * (1.0 - q.x * q.x * 0.25) + 0.012 * sin(et * 0.9 + q.x * 2.0 + hr * 6.0);
        float dy = y0 - q.y;
        if (dy < -0.08 || dy > 0.34) continue;
        float fade = up * op;
        float u = (q.x + 2.0) / 0.21, id = floor(u), fx = (fract(u) - 0.5) * 0.21;
        float sway = 0.018 * sin(et * 1.6 + id * 0.9 + hr * 9.0) * dy * 5.0;
        float ht = 0.21;
        float pen = clamp(0.5 - (abs(fx + sway) - 0.085 * (1.0 - dy / ht)) / w2, 0.0, 1.0) * boxAA(dy, 0.0, ht, w2);
        int ci = int(mod(id + float(row), 3.0));
        vec3 pc = ci == 0 ? vec3(0.05, 0.50, 0.52) : ci == 1 ? vec3(0.86, 0.80, 0.66) : vec3(0.95, 0.62, 0.16);
        pc *= 0.62 + 0.30 * (1.0 - night) + 0.12 * sin(et * 1.6 + id);
        float fg = 1.0 - exp(-t * fogK);
        col = mix(col, mix(pc, haze, fg), pen * fade);
        col = mix(col, vec3(0.03), lineAA(abs(dy), 0.006, w2) * fade);
        vec2 bl = vec2(abs(fx) - 0.105, dy - 0.02);
        float br = max(0.017, 1.1 * w2);
        col += vec3(1.0, 0.78, 0.42) * (exp(-dot(bl, bl) / (br * br)) * (0.017 / br) * 1.5 + exp(-length(bl) * 26.0) * 0.12) * fade * (1.0 - fg);
      }
    }
  } else if (kind == 6) {
    // umbrellas on the wind, up from the street and past; the last is large, blue and official (its caption says so, so no other is blue)
    float bT = wall; vec4 body = vec4(0.0);
    for (int i = 0; i < 13; i++) {
      float fi = float(i);
      float h = hashI(i * 17 + int(u_evE.z * 900.0)), h2 = fract(h * 13.7), h3 = fract(h * 71.3);
      bool own = i == 12;
      float s = et - (own ? 13.0 : fi * 1.55 + h * 1.2);
      if (s < 0.0) continue;
      float z = 23.0 - 0.72 * s - 0.006 * s * s;
      if (z < 0.5) continue;
      float R = own ? 0.40 : 0.27 + 0.05 * h2;
      float lane = own ? 0.15 * flip : (fract(fi * 0.618 + 0.1) - 0.5) * 2.5;
      vec3 P = vec3(lane + 0.28 * sin(s * 0.42 + h * 9.0), ro.y - 3.4 + (own ? 0.150 : 0.10 + 0.12 * h3) * s + 0.22 * sin(s * 0.7 + h2 * 8.0), z);
      vec3 dc = ro - P;
      float b = dot(dc, rd), cc = dot(dc, dc);
      float R2 = R * 1.75;
      if (b > 0.0 || cc - b * b > R2 * R2) continue;
      float t1 = 0.5 * s + h * 6.28, t2 = own ? 0.35 + 0.18 * sin(s * 0.5) : 0.65 + 0.55 * sin(s * 0.55 + h2 * 6.0);
      vec3 ax = vec3(sin(t2) * cos(t1), cos(t2), sin(t2) * sin(t1));
      vec3 e1 = normalize(cross(ax, vec3(0.31, 0.2, 0.93))), e2 = cross(ax, e1);
      float vis = smoothstep(0.7, 1.7, z) * smoothstep(0.0, 2.0, s) * op;
      vec3 hue = own ? vec3(0.05, 0.17, 0.46) : h3 < 0.2 ? vec3(0.95, 0.20, 0.28) : h3 < 0.4 ? vec3(0.98, 0.70, 0.14) : h3 < 0.6 ? vec3(0.55, 0.36, 0.86) : h3 < 0.8 ? vec3(0.90, 0.30, 0.66) : vec3(0.22, 0.78, 0.60);
      // its handle: a thin shaft down the axis and a crook at the end
      vec3 C = P - ax * R * 0.45;                 // the canopy's sphere sits below its crown
      float w2 = pixA * max(-b, 0.3);
      {
        vec3 a0 = P + ax * R * 0.62, bv = -ax * R * 1.75;
        vec3 w0 = ro - a0;
        float B = dot(rd, bv), D = dot(rd, w0), E = dot(bv, w0), CC = dot(bv, bv);
        float den = max(CC - B * B, 1e-5);
        float u = clamp((E - B * D) / den, 0.0, 1.0);
        float ts = u * B - D;
        float ds = length(w0 + rd * ts - bv * u);
        float sh = clamp(0.5 - (ds - R * (u > 0.88 ? 0.045 : 0.018)) / (pixA * max(ts, 0.3)), 0.0, 1.0);
        if (sh > 0.0 && ts > 0.3 && ts < bT) { body = mix(body, vec4(u > 0.88 ? vec3(0.32, 0.17, 0.08) : vec3(0.34, 0.36, 0.40), 1.0), sh * vis); if (sh * vis > 0.5) bT = ts; }
      }
      vec3 oc = ro - C;
      float bb = dot(oc, rd), RR = R * 1.08, hh = bb * bb - dot(oc, oc) + RR * RR;
      if (hh <= 0.0) continue;
      hh = sqrt(hh);
      for (int k = 0; k < 2; k++) {
        float t = -bb + (k == 0 ? -hh : hh);
        if (t < 0.4 || t > bT) continue;
        vec3 n = (oc + rd * t) / RR;
        float ca = dot(n, ax);
        float an = atan(dot(n, e2), dot(n, e1)) / 6.28318 * 8.0;
        float fr = abs(fract(an) - 0.5);                       // 0.5 on a rib, 0 between two
        float rim = 0.36 + 0.075 * (1.0 - 4.0 * fr * fr);     // scalloped between the ribs
        float cov = clamp(0.5 + (ca - rim) * RR / w2, 0.0, 1.0);
        if (cov <= 0.0) continue;
        bool inside = dot(n, rd) > 0.0;
        float rr = sqrt(max(1.0 - ca * ca, 0.0));
        float rib = lineAA((0.5 - fr) / 8.0 * 6.2832 * rr * RR, 0.0035, w2);
        vec3 c = hue * (mod(floor(an), 2.0) < 0.5 || own ? 1.0 : 0.72);
        vec3 nn = inside ? -n : n;
        c = reLit(c, nn, rd, night, own ? 0.9 : 0.5) + (own ? vec3(0.0) : hue * (inside ? 0.34 : 0.16) * (0.5 + 0.5 * night));   // the city's light through it
        c = mix(c, inside ? vec3(0.5, 0.52, 0.56) : c * 0.55, rib * 0.8);
        c = mix(c, c * 1.5 + 0.03, lineAA(abs(ca - rim), 0.02, w2 / RR));
        float fg = 1.0 - exp(-t * fogK);
        body = vec4(mix(c, haze, fg), 1.0) * (cov * vis) + body * (1.0 - cov * vis);
        if (cov * vis > 0.5) { bT = t; break; }
      }
    }
    if (body.w > 0.0) { col = col * (1.0 - min(body.w, 1.0)) + body.rgb; if (body.w > 0.5) hitT = min(hitT, bT); }
  }
}
`;
