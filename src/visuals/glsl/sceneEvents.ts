/**
 * The events of Embassy Window, Night Train and The Residence, and what Packout Day (glsl/packout.ts) shares with them (visuals/sceneEvents.ts deals them): the uniform
 * they share and the shapes each scene draws. A scene tests u_evE.x before calling any of them, so nothing here
 * costs anything between events. Everything is timed by u_evE.y alone, so a still picture really is still.
 */
export const EV_HEAD = `
uniform vec4 u_evE;   // kind (0 none), seconds in, seed, opacity
// signed distance to a triangle
float evTri(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 e0 = b - a, e1 = c - b, e2 = a - c, v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
// distance to a smooth bend from a to c, pulled toward b
float evBend(vec2 p, vec2 a, vec2 b, vec2 c) {
  float d = 1e3;
  vec2 m = a;
  for (int i = 1; i < 8; i++) { float k = float(i) / 7.0; vec2 n = mix(mix(a, b, k), mix(b, c, k), k); d = min(d, sdSeg2(p, m, n)); m = n; }
  return d;
}
float evEll(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }
`;

/** Embassy Window: a motorcade, fireworks, a power cut, a cat on the ledge, a paper plane. */
export const WINDOW_EVENTS = `${EV_HEAD}
// Fireworks behind the old town: six shells, each a rising spark and a ring of falling embers.
// P: x in screen heights from the middle, y up the screen.
vec3 evFireworks(vec2 P, float et) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float s = et - 3.0 - fi * 1.35;
    float n = floor(s / 8.1);
    if (s < 0.0 || n > 5.0) continue;
    s -= n * 8.1;
    float h = hash11(fi * 7.3 + n * 3.1 + 1.7), h2 = hash11(fi * 3.9 + n * 5.7 + 0.3);
    vec2 at = vec2(-0.36 + 0.62 * fract(h + fi * 0.37), 0.57 + 0.15 * h2);
    vec3 tint = h < 0.35 ? vec3(1.0, 0.72, 0.34) : h < 0.6 ? vec3(1.0, 0.36, 0.3) : h < 0.82 ? vec3(0.5, 0.75, 1.0) : vec3(0.6, 1.0, 0.7);
    if (s < 1.1) {
      vec2 d = P - vec2(at.x, mix(0.36, at.y, 1.0 - (1.0 - s / 1.1) * (1.0 - s / 1.1)));
      c += vec3(1.0, 0.8, 0.5) * exp(-length(d * vec2(3.0, 1.0)) * 170.0) * 0.8;
    } else {
      float b = s - 1.1;
      vec2 d = P - at + vec2(0.0, 0.012 * b * b);
      float r = length(d), life = exp(-b * 0.75);
      c += tint * exp(-r * 8.0) * exp(-b * 1.8) * 0.75;                        // the flash on the cloud
      if (r < 0.24) {
        float R = 0.155 * (0.8 + 0.4 * h2) * (1.0 - exp(-b * 2.2));
        float a = atan(d.y, d.x) / 6.2832 * 26.0;
        float ray = floor(a), hr = hash11(ray + fi * 31.0 + n * 11.0);
        for (int k = 0; k < 2; k++) {
          float Rk = R * (k == 0 ? 1.0 : 0.6) * (0.86 + 0.2 * hr);
          vec2 q = vec2((fract(a) - 0.5) / 26.0 * 6.2832 * r, r - Rk);
          float tail = q.y < 0.0 ? 60.0 : 300.0;
          c += tint * exp(-abs(q.x) * 330.0 - abs(q.y) * tail) * life * (2.1 + 1.2 * sin(b * 23.0 + hr * 40.0) * smoothstep(1.2, 2.4, b));
        }
      }
    }
  }
  return c;
}
// The motorcade: two outriders, cars, the principal's long one with a fender flag, cars. X in screen heights.
vec3 evMotorcade(vec3 col, float X, float y, float edge, float et, float night, float aa) {
  float lead = mix(edge + 0.1, -edge - 1.05, et / 58.0);
  if (y > 0.12 || X < lead - 0.12 || X > lead + 1.0) return col;
  float blueT = 0.5 + 0.5 * sin(et * 3.6);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    bool bike = i < 2;
    bool limo = i == 4;
    vec2 q = vec2(X - lead - (bike ? fi * 0.055 : 0.13 + (fi - 2.0) * 0.115 + (i > 4 ? 0.035 : 0.0)), y - 0.0715);
    float L = bike ? 0.011 : limo ? 0.05 : 0.034;
    vec3 body = vec3(0.012, 0.013, 0.018);
    float d;
    if (bike) d = min(evEll(q - vec2(0.0, 0.004), vec2(0.011, 0.0045)), min(evEll(q - vec2(0.001, 0.0125), vec2(0.0035, 0.006)), length(q - vec2(-0.001, 0.02)) - 0.003));
    else {
      d = sdRBox2(q - vec2(0.0, 0.0065), vec2(L, 0.0065), 0.003);
      float cab = max(sdRBox2(q - vec2(L * 0.12, 0.0145), vec2(L * 0.62, 0.0065), 0.004), -q.x - L * 0.62 + (q.y - 0.012) * 1.4);
      d = min(d, cab);
      d = min(d, min(length(q - vec2(-L * 0.62, 0.001)), length(q - vec2(L * 0.62, 0.001))) - 0.0042);
    }
    // a lamp's shine along the roof, and dim glass
    vec3 cc = body + vec3(0.5, 0.42, 0.3) * 0.32 * smoothstep(0.0035, 0.0, abs(d + 0.001)) * step(0.006, q.y);
    if (!bike) cc = mix(cc, vec3(0.1, 0.12, 0.16) + vec3(0.12, 0.09, 0.05) * night, aaFill(sdRBox2(q - vec2(L * 0.12, 0.015), vec2(L * 0.5, 0.0032), 0.001), aa) * step(0.12, fract((q.x + 0.1) / L * 1.6)));
    col = mix(col, cc, aaFill(d, aa));
    if (limo) { // its pennant, on the front wing
      vec2 f = q - vec2(-L * 0.8, 0.013);
      col = mix(col, vec3(0.5, 0.5, 0.52), aaFill(sdBox2(f - vec2(0.0, 0.004), vec2(0.0005, 0.0065)), aa));
      f.y -= 0.0008 * sin(f.x * 500.0 - et * 9.0);
      col = mix(col, mix(vec3(0.75, 0.62, 0.3), vec3(0.1, 0.2, 0.5), step(0.0075, f.y)) * 1.1, aaFill(sdBox2(f - vec2(0.0065, 0.0075), vec2(0.006, 0.003)), aa));
    }
    vec2 hl = q - vec2(-L, bike ? 0.009 : 0.007), tl = q - vec2(L, 0.008);
    float k = 0.45 + 0.55 * night;
    col += vec3(1.0, 0.94, 0.8) * (exp(-dot(hl, hl) * 9.0e4) * 1.1 + exp(-length((hl + vec2(0.022, 0.002)) * vec2(1.0, 5.0)) * 60.0) * 0.4 * step(hl.x, 0.003)) * k;
    if (!bike) col += vec3(1.0, 0.12, 0.08) * (exp(-dot(tl, tl) * 1.2e5) * 0.9 + exp(-length(tl) * 130.0) * 0.12) * k;
    if (bike || i == 2 || i == 7) { // slow blue lights: a swell, never a strobe
      vec2 bl = q - vec2(bike ? 0.008 : 0.004, bike ? 0.015 : 0.0225);
      float b = mix(blueT, 1.0 - blueT, mod(fi, 2.0));
      col += vec3(0.16, 0.36, 1.0) * (exp(-dot(bl, bl) * 1.2e5) * 1.3 + exp(-length(bl) * 55.0) * 0.4) * (0.25 + 0.75 * b) * k;
    }
    col += vec3(1.0, 0.85, 0.6) * exp(-abs(y - 0.058) * 190.0) * exp(-hl.x * hl.x * 1500.0) * 0.12 * k;       // on the wet road
  }
  return col;
}
// The cat on the ledge outside: walks in from the right, sits, looks in, thinks better of it. q in ledge units.
vec3 evCat(vec3 col, vec2 Q, float edge, float et, vec3 rim, float aa) {
  const float S = 0.17;
  float sit = smoothstep(17.0, 19.0, et) * (1.0 - smoothstep(48.0, 50.0, et));
  float seat = mix(-0.02, 0.12, smoothstep(0.35, 0.6, edge));   // clear of the plant on a narrow screen
  float cx = et < 33.0 ? mix(edge + 0.2, seat, smoothstep(0.0, 1.0, clamp(et / 17.0, 0.0, 1.0) * 0.5 + 0.0) * 2.0) : mix(seat, -edge - 0.25, clamp((et - 50.0) / 18.0, 0.0, 1.0));
  vec2 q = (Q - vec2(cx, 0.054)) / S;
  if (abs(q.x) > 0.85 || q.y < -0.02 || q.y > 1.0) return col;
  float walk = et * 5.0 * (1.0 - sit);
  // walking, facing left
  float bob = 0.008 * sin(walk * 2.0);
  vec2 w = q - vec2(0.0, bob);
  float dW = sdSeg2(w, vec2(-0.2, 0.36), vec2(0.2, 0.35)) - 0.105;
  dW = min(dW, length(w - vec2(-0.24, 0.37)) - 0.1);
  vec2 hW = vec2(-0.41, 0.5);
  dW = min(dW, sdSeg2(w, vec2(-0.27, 0.4), hW) - 0.065);
  dW = min(dW, min(evEll(w - hW, vec2(0.095, 0.082)), min(evTri(w, hW + vec2(-0.075, 0.04), hW + vec2(-0.01, 0.07), hW + vec2(-0.06, 0.15)), evTri(w, hW + vec2(0.0, 0.07), hW + vec2(0.075, 0.04), hW + vec2(0.055, 0.15)))));
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float a = 0.06 * sin(walk + fi * 1.5708 + (i > 1 ? 0.8 : 0.0));
    vec2 hip = vec2(i < 2 ? -0.22 : 0.21, 0.3);
    vec2 paw = vec2(hip.x + a + (fi == 1.0 || fi == 3.0 ? 0.03 : -0.02), 0.025 + max(0.0, 0.04 * cos(walk + fi * 1.5708)));
    dW = min(dW, min(sdSeg2(q, hip, mix(hip, paw, 0.5) + vec2(i < 2 ? 0.0 : 0.025, 0.0)), sdSeg2(q, mix(hip, paw, 0.5) + vec2(i < 2 ? 0.0 : 0.025, 0.0), paw)) - 0.034);
  }
  float sw = 0.05 * sin(et * 1.9);
  dW = min(dW, evBend(w, vec2(0.26, 0.38), vec2(0.62, 0.42), vec2(0.45 + sw, 0.82)) - 0.03);
  // sitting, its face to the glass
  float turn = 0.02 * sin(et * 0.5);
  vec2 hS = vec2(turn, 0.6);
  float dS = evEll(q - vec2(0.0, 0.2), vec2(0.2, 0.215));
  dS = min(dS, evEll(q - vec2(0.0, 0.36), vec2(0.13, 0.2)));
  dS = min(dS, evEll(q - hS, vec2(0.125, 0.105)));
  dS = min(dS, min(evTri(q, hS + vec2(-0.115, 0.03), hS + vec2(-0.02, 0.09), hS + vec2(-0.1, 0.19)), evTri(q, hS + vec2(0.02, 0.09), hS + vec2(0.115, 0.03), hS + vec2(0.1, 0.19))));
  dS = min(dS, min(evEll(q - vec2(-0.06, 0.02), vec2(0.055, 0.03)), evEll(q - vec2(0.06, 0.02), vec2(0.055, 0.03))));
  float tip = 0.05 * sin(et * 1.3);
  dS = min(dS, evBend(q, vec2(0.12, 0.06), vec2(0.42, -0.02), vec2(0.46, 0.13 + tip)) - 0.032);
  float d = mix(dW, dS, sit);
  vec3 fur = vec3(0.022, 0.02, 0.024) + rim * 0.05 * smoothstep(0.6, 0.0, q.y);
  fur += rim * 0.42 * smoothstep(-0.03, -0.002, d) * (0.4 + 0.6 * smoothstep(0.1, -0.2, q.x - 0.05)); // lit from the desk side
  if (sit > 0.5) {
    fur += rim * 0.16 * smoothstep(0.075, 0.03, length((q - vec2(0.0, 0.42)) * vec2(1.0, 0.7)));           // a pale bib
    float blink = 1.0 - smoothstep(0.05, 0.0, abs(fract(et / 7.3 + 0.35) - 0.5) * 7.3 - 0.1);
    vec2 e = vec2(abs(q.x - hS.x) - 0.05, q.y - hS.y - 0.008);
    float eye = evEll(e, vec2(0.027, 0.021 * blink + 0.0015));
    fur = mix(fur, vec3(0.75, 0.7, 0.22), aaFill(eye * S, aa));
    fur = mix(fur, vec3(0.01), aaFill(evEll(e, vec2(0.007, 0.018 * blink + 0.001)) * S, aa));
    fur = mix(fur, vec3(0.3, 0.16, 0.15), aaFill(evTri(q, hS + vec2(-0.012, -0.03), hS + vec2(0.012, -0.03), hS + vec2(0.0, -0.044)) * S, aa));
  }
  return mix(col, fur, aaFill(d * S, aa));
}
// The paper plane: a cable, folded, on a long lazy glide past the glass.
vec3 evPlane(vec3 col, vec2 Q, float edge, float et, vec3 sky, vec3 warm, float aa) {
  float s = et / 34.0;
  vec2 at = vec2(mix(-edge - 0.15, edge + 0.2, s), 0.66 - 0.24 * s + 0.05 * sin(s * 11.0));
  float slope = (-0.24 + 0.55 * cos(s * 11.0)) / (2.0 * edge + 0.35);
  vec2 q = rot2(atan(slope) * 1.2) * (Q - at) / 0.16;
  if (abs(q.x) > 0.75 || abs(q.y) > 0.5) return col;
  float roll = 0.07 * sin(et * 1.1);
  vec2 nose = vec2(0.6, 0.0), tail = vec2(-0.45, 0.03);
  float farW = evTri(q, nose, tail, vec2(-0.5, 0.25 + roll));
  float keel = evTri(q, nose, tail, vec2(-0.38, -0.17));
  float nearW = evTri(q, nose, tail + vec2(0.02, -0.01), vec2(-0.56, -0.05 - roll));
  vec3 paper = mix(vec3(1.0, 0.97, 0.9), sky, 0.1);
  col = mix(col, paper * 0.62, aaFill(farW * 0.16, aa));
  col = mix(col, paper * 0.4, aaFill(keel * 0.16, aa));
  vec3 top = paper * 0.86 + warm * 0.1;
  float ln = step(0.45, fract((q.y + q.x * 0.045) * 34.0)) * smoothstep(0.35, 0.1, q.x) * step(-0.42, q.x);    // the text, nobody's business
  top *= 1.0 - 0.3 * ln;
  col = mix(col, top, aaFill(nearW * 0.16, aa));
  return mix(col, paper * 0.3, aaFill((abs(sdSeg2(q, nose, tail)) - 0.004) * 0.16, aa) * 0.7);
}
// The diplomatic courier across the avenue, on a window cleaner's cradle: up the front of a building, a pause, a
// salute to whoever is watching, on up to the eaves, and gone behind the roof. P: x from the middle of the building,
// y up the screen; eave and roof: the heights of its gutter and of its roofline here.
vec4 evLift(vec2 P, float eave, float roof, float et, vec3 warm, vec3 sky, float aa) {
  const float S = 0.16;                              // the shapes below are drawn at a cradle half a screen wide, then scaled
  float mid = mix(0.1, eave, 0.42);
  float y0 = et < 25.0 ? mix(0.1, mid, smoothstep(1.0, 17.0, et)) : mix(mid, eave, smoothstep(30.0, 42.0, et));
  float show = smoothstep(0.0, 2.0, et) * smoothstep(50.0, 47.5, et);
  float moving = (1.0 - smoothstep(15.0, 17.0, et)) + smoothstep(30.0, 32.0, et) * (1.0 - smoothstep(41.0, 42.0, et));
  vec2 q = (P - vec2(0.0, y0)) / S;
  aa /= S;
  q.x += 0.008 * sin(et * 1.3) * (0.4 + 0.6 * moving);
  float top = (eave - y0) / S;                       // the ropes hang from the gutter
  float down = 0.75 * smoothstep(43.5, 47.0, et);    // over the edge, and down out of sight behind the roof
  float W = 0.27;
  if (abs(q.x) > W + 0.03 || q.y < -0.09) return vec4(0.0);
  float a = 0.0; vec3 c = vec3(0.0);
  // two ropes, a rail and the plank
  float rope = abs(abs(q.x) - W + 0.02) - 0.0026;
  c = vec3(0.3, 0.26, 0.2) * (0.6 + 0.4 * step(0.5, fract((q.y + q.x) * 60.0))); a = aaFill(max(rope, max(-q.y - 0.03, q.y - top)), aa);
  float ropeA = a; vec3 ropeC = c;
  a = 0.0; q.y += down;
  float side = smoothstep(0.14, -0.14, q.x);        // the desk lamp's side
  vec3 blue = vec3(0.1, 0.19, 0.37), skin = vec3(0.56, 0.37, 0.26) * (0.6 + 0.5 * side);
  // boots, cloak, hood
  float boots = min(sdRBox2(q - vec2(-0.045, 0.02), vec2(0.036, 0.02), 0.012), sdRBox2(q - vec2(0.05, 0.02), vec2(0.036, 0.02), 0.012));
  c = mix(c, vec3(0.07, 0.045, 0.035), aaFill(boots, aa)); a = max(a, aaFill(boots, aa));
  float hem = 0.105 + 0.05 * smoothstep(0.4, 0.05, q.y) + 0.004 * sin(q.x * 60.0 + et);
  float cloak = sdRBox2(q - vec2(0.0, 0.235), vec2(hem, 0.2), 0.075);
  vec3 cl = blue * (0.55 + 0.85 * side) * (0.9 + 0.1 * sin(q.x * 90.0 + q.y * 8.0));
  c = mix(c, cl, aaFill(cloak, aa)); a = max(a, aaFill(cloak, aa));
  vec2 hd = vec2(0.0, 0.5);
  float hood = min(evEll(q - hd, vec2(0.1, 0.112)), evTri(q, hd + vec2(0.03, 0.09), hd + vec2(0.1, 0.0), hd + vec2(0.125, 0.085)));
  c = mix(c, blue * (0.75 + 0.95 * side), aaFill(hood, aa)); a = max(a, aaFill(hood, aa));
  vec2 fc = q - hd - vec2(-0.008, -0.014);
  float face = evEll(fc, vec2(0.068, 0.077));
  c = mix(c, vec3(0.03, 0.04, 0.08), aaFill(face - 0.009, aa));
  c = mix(c, skin * (0.75 + 0.25 * smoothstep(0.07, 0.0, fc.y)), aaFill(face, aa));
  float bl = 1.0 - smoothstep(0.06, 0.0, abs(fract(et / 5.3) - 0.5) * 5.3);
  c = mix(c, vec3(0.05, 0.03, 0.03), aaFill(evEll(vec2(abs(fc.x) - 0.027, fc.y - 0.006), vec2(0.0075, 0.0095 * bl + 0.0012)), aa));
  c = mix(c, vec3(0.05, 0.03, 0.03), aaFill(abs(sdSeg2(vec2(abs(fc.x), fc.y), vec2(0.0, -0.034), vec2(0.018, -0.029))) - 0.0022, aa));
  c = mix(c, vec3(0.12, 0.07, 0.05), aaFill(sdSeg2(vec2(abs(fc.x), fc.y), vec2(0.018, 0.026), vec2(0.036, 0.027)) - 0.0028, aa));
  // the pouch under one arm, seal outward
  vec2 pq = rot2(0.08) * (q - vec2(0.075, 0.245));
  float pouch = sdRBox2(pq, vec2(0.098, 0.074), 0.018);
  vec3 can = vec3(0.62, 0.47, 0.25) * (0.65 + 0.5 * side) * (0.93 + 0.07 * sin(pq.x * 300.0) * sin(pq.y * 300.0));
  can = mix(can, can * 0.5, aaFill(abs(pq.y - 0.034 + abs(pq.x) * 0.3) - 0.0024, aa));
  can = mix(can, vec3(0.66, 0.08, 0.07), aaFill(length(pq - vec2(0.0, 0.014)) - 0.02, aa));
  can = mix(can, vec3(0.86, 0.26, 0.2), aaFill(abs(length(pq - vec2(0.0, 0.014)) - 0.0115) - 0.0018, aa));
  c = mix(c, can * 0.35, aaFill(pouch - 0.004, aa)); a = max(a, aaFill(pouch - 0.004, aa));
  c = mix(c, can, aaFill(pouch, aa));
  float arm2 = min(sdSeg2(q, vec2(0.1, 0.37), vec2(0.155, 0.25)), sdSeg2(q, vec2(0.155, 0.25), vec2(0.1, 0.185))) - 0.031;
  c = mix(c, blue * (0.5 + 0.7 * side), aaFill(arm2, aa)); a = max(a, aaFill(arm2, aa));
  c = mix(c, skin * 0.85, aaFill(length(q - vec2(0.082, 0.18)) - 0.021, aa));
  // the other hand: on the rope, then a salute, then back
  float sal = smoothstep(19.0, 20.0, et) * (1.0 - smoothstep(28.0, 29.0, et));
  vec2 el = mix(vec2(-0.185, 0.33), vec2(-0.2, 0.42), sal), hn = mix(vec2(-0.246, 0.43), vec2(-0.088, 0.535), sal);
  float arm1 = min(sdSeg2(q, vec2(-0.095, 0.375), el), sdSeg2(q, el, hn)) - 0.031;
  c = mix(c, blue * (0.9 + 0.8 * side), aaFill(arm1, aa)); a = max(a, aaFill(arm1, aa));
  float hand = sdSeg2(q, hn, hn + mix(vec2(0.0, 0.012), vec2(0.03, 0.012), sal)) - 0.017;
  c = mix(c, skin, aaFill(hand, aa)); a = max(a, aaFill(hand, aa));
  a *= step(mix(-0.1, (roof - y0) / S, smoothstep(42.8, 43.8, et)), q.y - down);   // stepping over: the roof hides what is behind it
  q.y -= down;
  c = mix(ropeC, c, a); a = max(a, ropeA);
  // the plank, a bucket, a rail across the front
  float plank = sdRBox2(q - vec2(0.0, -0.018), vec2(W, 0.018), 0.004);
  c = mix(c, vec3(0.36, 0.24, 0.13) * (0.6 + 0.5 * side) * (0.85 + 0.15 * noise(q * vec2(20.0, 200.0))), aaFill(plank, aa)); a = max(a, aaFill(plank, aa));
  float bucket = max(sdRBox2(q - vec2(-0.17, 0.034), vec2(0.03 + 0.12 * (q.y - 0.034), 0.034), 0.003), -1.0);
  c = mix(c, vec3(0.4, 0.44, 0.48) * (0.45 + 0.6 * smoothstep(-0.13, -0.2, q.x)), aaFill(bucket, aa)); a = max(a, aaFill(bucket, aa));
  c = c * 1.25 + warm * 0.05 * side + sky * 0.05;   // the streetlamps reach that far up
  return vec4(c, a * show);
}
`;

/** Night Train: the conductor in the glass, the other train's dining car, a village's lanterns, a tunnel. */
export const TRAIN_EVENTS = `${EV_HEAD}
// Lanterns let go from a village beyond the line, rising slowly and falling behind the train.
vec3 evLanterns(vec2 P, float asp, float et) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    float fi = float(i);
    float h = hash11(fi * 5.17 + 0.9), h2 = hash11(fi * 2.71 + 4.4);
    float a = et - fi * 1.5;
    if (a < 0.0) continue;
    float depth = 0.55 + 0.6 * h2;
    vec2 at = vec2(0.3 * min(1.0, asp) + (h - 0.5) * 0.22 - a * 0.009 * depth + 0.012 * sin(a * 0.3 + fi), 0.31 + a * (0.0075 + 0.0035 * h) * depth + 0.00005 * a * a);
    float sz = 0.0085 * depth;
    vec2 q = (P - at) / sz;
    if (abs(q.x) > 9.0 || abs(q.y) > 9.0) continue;
    float w = 0.75 + 0.2 * smoothstep(-1.0, 0.8, q.y);
    float d = sdRBox2(q, vec2(w, 1.05), 0.4);
    float fl = 0.88 + 0.12 * sin(et * (2.0 + h) + fi * 2.0);
    float on = smoothstep(0.0, 2.0, a);
    c += (mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.82, 0.45), smoothstep(0.9, -1.0, q.y)) * aaFill(d, 0.35) * 0.95 + vec3(1.0, 0.5, 0.2) * exp(-dot(q, q) * 0.09) * 0.16) * fl * on;
  }
  return c;
}
// Another train on the next track, coming the other way: ordinary cars, and in the middle the dining car.
vec4 evDiner(vec2 P, float et, vec3 light, vec3 warm, float lamps, float aa) {
  const float CAR = 1.5;
  float head = mix(-1.6, 14.6, et / 30.0);        // how far its front has come past the left edge of the glass
  float u = head - (P.x + 1.4);                    // distance back along the train
  if (u < 0.0 || u > CAR * 8.0 || P.y < 0.08 || P.y > 0.63) return vec4(0.0);
  float n = floor(u / CAR), f = u - n * CAR;
  bool diner = n == 3.0 || n == 4.0;
  vec2 q = vec2(f - CAR * 0.5, P.y - 0.37);
  float body = sdRBox2(q, vec2(CAR * 0.5 - 0.022, 0.215), 0.035);
  float under = sdBox2(vec2(abs(q.x) - 0.48, P.y - 0.135), vec2(0.13, 0.03));
  float gang = sdBox2(vec2(abs(q.x) - CAR * 0.5, q.y + 0.02), vec2(0.03, 0.15));
  float a = max(aaFill(min(body, gang), aa), aaFill(under, aa));
  if (a <= 0.0) return vec4(0.0);
  vec3 paint = diner ? vec3(0.28, 0.07, 0.1) : vec3(0.08, 0.13, 0.2);
  vec3 c = paint * (light * 0.8 + 0.09) * (0.75 + 0.35 * smoothstep(-0.2, 0.2, q.y));
  c = mix(c, vec3(0.75, 0.6, 0.32) * (light * 0.8 + 0.12), smoothstep(aa, 0.0, abs(abs(q.y + 0.03) - 0.135) - 0.0035));   // two brass lines
  c = mix(c, vec3(0.02), smoothstep(0.0, aa, body));
  float wn = (q.x + 0.66) / 0.33;
  float wi = floor(wn);
  vec2 w = vec2((fract(wn) - 0.5) * 0.33, q.y - 0.035);
  float win = sdRBox2(w, vec2(0.13, 0.083), 0.015);
  if (wi >= 0.0 && wi < 4.0 && win < aa) {
    float id = n * 7.0 + wi;
    vec3 room = mix(vec3(0.5, 0.36, 0.22), vec3(0.85, 0.6, 0.34), smoothstep(-0.08, 0.08, w.y)) * (0.55 + 0.5 * lamps);
    if (diner) {
      // a table for two: a white cloth, a shaded lamp, glasses, and someone on either side
      float two = step(0.25, hash11(id * 3.3));
      float raise = wi == 1.0 && n == 3.0 ? 1.0 : 0.0;
      for (int k = 0; k < 2; k++) {
        float s = k == 0 ? -1.0 : 1.0;
        if (k == 1 && two < 0.5) continue;
        vec2 g = vec2(w.x * s - 0.078, w.y);
        float fig = min(evEll(g - vec2(0.004, -0.055), vec2(0.036, 0.052)), length(g - vec2(0.0, 0.024)) - 0.02);
        if (k == 0) fig = min(fig, sdSeg2(g, vec2(-0.015, -0.03), mix(vec2(-0.04, -0.04), vec2(-0.045, 0.012), raise)) - 0.0075);
        vec3 coat = hash11(id + s) < 0.5 ? vec3(0.1, 0.09, 0.13) : vec3(0.26, 0.07, 0.08);
        room = mix(room, mix(coat, vec3(0.32, 0.19, 0.12), step(0.006, g.y)) * (0.6 + 0.3 * smoothstep(0.03, -0.03, g.x)), aaFill(fig, aa * 1.5));
      }
      room = mix(room, vec3(0.95, 0.9, 0.8) * 0.85, aaFill(sdBox2(w - vec2(0.0, -0.068), vec2(0.056, 0.0165)), aa));
      room = mix(room, vec3(0.5, 0.38, 0.16), aaFill(sdBox2(w - vec2(0.0, -0.04), vec2(0.0018, 0.016)), aa));
      room = mix(room, vec3(1.0, 0.62, 0.3) * 1.15, aaFill(sdBox2(w - vec2(0.0, -0.018), vec2(0.016 - 0.3 * (w.y + 0.026), 0.009)), aa));
      room += vec3(1.0, 0.66, 0.34) * exp(-length(w - vec2(0.0, -0.02)) * 26.0) * 0.4;
      room = mix(room, vec3(0.95, 0.85, 0.6), aaFill(sdBox2(vec2(abs(w.x) - 0.034, w.y - (w.x < 0.0 ? 0.02 * raise - 0.043 : -0.043)), vec2(0.0035, 0.009)), aa) * 0.9);
    } else {
      float h = hash11(id * 5.9);
      if (h > 0.45) {
        vec2 g = w - vec2((h - 0.7) * 0.2, 0.0);
        room = mix(room, vec3(0.09, 0.08, 0.1), aaFill(min(evEll(g - vec2(0.0, -0.066), vec2(0.04, 0.052)), length(g - vec2(0.0, 0.012)) - 0.021), aa * 1.5));
      } else if (h < 0.2) room *= 0.24 + 0.05 * step(0.5, fract(w.y * 90.0));   // a blind down
    }
    room = mix(room, vec3(0.42, 0.08, 0.09) * 0.8, smoothstep(0.1, 0.112, abs(w.x)) * (diner ? 1.0 : 0.0));
    c = mix(c, room, aaFill(win, aa));
  }
  // windows' light down its own side
  c += warm * 0.06 * lamps * smoothstep(-0.05, -0.2, q.y) * (0.5 + 0.5 * cos(wn * 6.2832 + 3.1416));
  return vec4(c, a);
}
// The compartment as the dark glass shows it. P from the middle of the window.
vec3 evCompartment(vec2 P, float et, vec3 warm, float aa) {
  vec3 c = vec3(0.028, 0.022, 0.022);
  // panelling, a luggage rack, the seat back
  c += vec3(0.05, 0.028, 0.016) * (0.7 + 0.3 * smoothstep(0.02, 0.0, abs(fract(P.x * 2.2) - 0.5) * 0.45)) * step(0.62, P.y);
  float rack = sdBox2(P - vec2(0.0, 0.86), vec2(0.62, 0.006));
  float bag = min(sdRBox2(P - vec2(0.3, 0.915), vec2(0.13, 0.047), 0.015), sdRBox2(P - vec2(-0.32, 0.9), vec2(0.09, 0.033), 0.02));
  c = mix(c, vec3(0.16, 0.09, 0.05), aaFill(bag, aa));
  c = mix(c, vec3(0.3, 0.22, 0.1), aaFill(rack, aa));
  float seat = sdRBox2(P - vec2(0.0, 0.3), vec2(0.6, 0.33), 0.06);
  vec3 plush = vec3(0.17, 0.035, 0.045) * (0.8 + 0.2 * cos(P.x * 42.0) * step(0.25, P.y));
  c = mix(c, plush, aaFill(seat, aa));
  float wing = sdRBox2(vec2(abs(P.x) - 0.6, P.y - 0.33), vec2(0.045, 0.34), 0.04);
  c = mix(c, vec3(0.12, 0.026, 0.034), aaFill(wing, aa));
  // the courier: hood, cloak, chin down, breathing; the pouch held flat on both knees
  float br = 0.004 * sin(et * 1.25);
  vec2 q = P - vec2(-0.08, 0.0);
  vec2 hd = vec2(0.03, 0.52 + br);
  float cloak = min(evEll(q - vec2(0.0, 0.2 + br), vec2(0.2, 0.27)), sdRBox2(q - vec2(0.0, 0.08), vec2(0.235, 0.12), 0.08));
  float hood = evEll(rot2(-0.16) * (q - hd), vec2(0.105, 0.122));
  hood = min(hood, evTri(q, hd + vec2(-0.1, 0.02), hd + vec2(0.02, 0.11), hd + vec2(-0.12, 0.1)));
  vec3 cl = vec3(0.1, 0.17, 0.3);
  float side = smoothstep(0.25, -0.2, q.x);
  c = mix(c, cl * (0.45 + 0.6 * side), aaFill(cloak, aa));
  c = mix(c, cl * (0.32 + 0.2 * side), aaFill(abs(q.x + 0.02 + 0.03 * sin(q.y * 9.0)) - 0.003, aa) * aaFill(cloak, aa));
  c = mix(c, cl * (0.62 + 0.65 * side), aaFill(hood, aa));
  vec2 fc = rot2(-0.16) * (q - hd - vec2(0.018, -0.022));
  float face = evEll(fc, vec2(0.066, 0.078));
  vec3 skin = vec3(0.52, 0.33, 0.22) * (0.5 + 0.5 * side) * (0.55 + 0.45 * smoothstep(0.06, -0.04, fc.y));
  c = mix(c, skin, aaFill(face, aa));
  // eyes shut: two small arcs
  vec2 ey = vec2(abs(fc.x) - 0.028, fc.y - 0.004);
  c = mix(c, vec3(0.08, 0.04, 0.03), aaFill(max(abs(length(ey - vec2(0.0, 0.012)) - 0.016) - 0.0022, ey.y - 0.004), aa) * aaFill(face, aa));
  vec2 pq = q - vec2(0.02, 0.135 + br * 0.4);
  float pouch = sdRBox2(pq, vec2(0.15, 0.092), 0.02);
  vec3 can = vec3(0.62, 0.47, 0.24) * (0.55 + 0.5 * side) * (0.92 + 0.08 * sin(pq.x * 260.0) * sin(pq.y * 260.0));
  can = mix(can, can * 0.55, aaFill(abs(pq.y - 0.05 + abs(pq.x) * 0.28) - 0.003, aa));                                     // the flap
  can = mix(can, vec3(0.62, 0.08, 0.07), aaFill(length(pq - vec2(0.0, 0.032)) - 0.021, aa));                               // the seal
  can = mix(can, vec3(0.8, 0.22, 0.17), aaFill(abs(length(pq - vec2(0.0, 0.032)) - 0.012) - 0.002, aa));
  c = mix(c, can, aaFill(pouch, aa));
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? -1.0 : 1.0;
    c = mix(c, cl * (k == 0 ? 0.95 : 0.55), aaFill(sdSeg2(q, vec2(s * 0.17, 0.3), vec2(s * 0.185, 0.15)) - 0.04, aa));
    c = mix(c, vec3(0.5, 0.32, 0.21) * (k == 0 ? 0.95 : 0.6), aaFill(sdSeg2(q, vec2(s * 0.18 + 0.01, 0.13), vec2(s * 0.12 + 0.02, 0.125)) - 0.023, aa));
  }
  // the reading lamp, and what it lights
  vec2 lp = P - vec2(-0.5, 0.72);
  c = mix(c, vec3(0.4, 0.3, 0.14), aaFill(min(sdSeg2(lp, vec2(-0.05, 0.05), vec2(0.0, 0.02)) - 0.005, evTri(lp, vec2(0.0, 0.035), vec2(-0.05, -0.025), vec2(0.05, -0.025))), aa));
  c += warm * (exp(-length(lp + vec2(0.0, 0.035)) * 22.0) * 0.9 + exp(-length(lp + vec2(-0.12, 0.2)) * 3.6) * 0.13);
  return c;
}
// The conductor, as the glass shows the room behind you: the compartment door slides back, the corridor's light
// falls in, and there is the conductor in the doorway. .a is how much of the reflection there is at this point.
vec4 evConductor(vec2 P, float asp, float et, vec3 warm, float aa) {
  // a phone held upright: smaller, and up clear of the caption
  float fit = mix(0.68, 1.0, smoothstep(0.55, 1.1, asp)), foot = mix(0.25, 0.0, smoothstep(0.55, 1.1, asp));
  const float S = 0.7;                               // the shapes below are drawn at 1, and stand well behind you
  P.y = (P.y - foot) / fit;
  aa /= fit;
  vec2 D = vec2((P.x - min(0.27, asp * 0.5 - 0.17)) / fit, P.y);   // from the doorway: its middle, half its width, its top
  const float W = 0.155, TOP = 0.79;
  if (abs(D.x) > W * 3.0) return vec4(0.0);
  float open = smoothstep(0.5, 4.0, et) * (1.0 - smoothstep(35.5, 39.0, et));
  float slide = W - 2.0 * W * open;                  // the door's edge: it slides away to the left
  // the corridor: panelling under a lamp, a window rail, the dark window beyond
  vec3 wall = mix(vec3(0.3, 0.17, 0.09), vec3(0.6, 0.4, 0.22), smoothstep(0.15, 0.75, P.y));
  wall += vec3(1.0, 0.76, 0.46) * 0.55 * exp(-length((D - vec2(0.02, TOP - 0.03)) * vec2(1.0, 1.5)) * 9.0);
  wall = mix(wall, vec3(0.07, 0.07, 0.1), aaFill(sdRBox2(D - vec2(0.0, 0.53), vec2(0.115, 0.125), 0.02), aa));
  wall = mix(wall, vec3(0.62, 0.47, 0.22), aaFill(abs(P.y - 0.375) - 0.005, aa));
  // the door itself, dark wood, its glass catching a little light
  vec3 leaf = vec3(0.075, 0.045, 0.03) + vec3(0.04, 0.03, 0.02) * aaFill(sdRBox2(D - vec2(slide - W, 0.55), vec2(W * 0.68, 0.15), 0.012), aa);
  float shut = aaFill(D.x - slide, aa);
  vec3 room = wall;
  float x = et < 26.0 ? mix(0.46, 0.0, smoothstep(3.0, 11.0, et)) : mix(0.0, -0.46, smoothstep(26.0, 36.0, et));
  float walk = et < 11.0 || et > 26.0 ? et * 3.4 : 0.0;
  vec2 q = (vec2(D.x - x, P.y - 0.11)) / S - vec2(0.0, 0.012 * abs(sin(walk)));
  aa /= S;
  float look = smoothstep(12.0, 13.5, et) * (1.0 - smoothstep(24.0, 25.5, et));      // head bent to the page
  float again = smoothstep(17.0, 17.6, et) * (1.0 - smoothstep(19.0, 19.6, et));    // a glance up, then again
  vec2 hd = vec2(-0.012 * look, 0.7 - 0.014 * look * (1.0 - again));
  float coat = min(sdRBox2(q - vec2(0.0, 0.27), vec2(0.165, 0.32), 0.09), evEll(q - vec2(0.0, 0.505), vec2(0.17, 0.115)));
  vec3 navy = vec3(0.075, 0.09, 0.16);
  float side = smoothstep(0.16, -0.16, q.x);
  vec3 c = navy * (0.6 + 0.9 * side);
  float a = aaFill(coat, aa);
  c = mix(c, vec3(0.7, 0.55, 0.25), aaFill(length(vec2(abs(q.x) - 0.035, fract(q.y * 9.0) / 9.0 - 0.055)) - 0.0075, aa) * step(q.y, 0.45));
  float neck = sdRBox2(q - vec2(0.0, 0.605), vec2(0.046, 0.05), 0.01);
  float face = evEll(q - hd, vec2(0.068, 0.085));
  float fd = min(neck, face);
  vec3 skin = vec3(0.58, 0.38, 0.27) * (0.45 + 0.6 * side);
  c = mix(c, skin, aaFill(fd, aa)); a = max(a, aaFill(fd, aa));
  c = mix(c, vec3(0.16, 0.13, 0.12), aaFill(evEll(rot2(-0.3) * (vec2(abs(q.x - hd.x), q.y - hd.y) - vec2(0.02, -0.036)), vec2(0.027, 0.0105)), aa));        // a moustache
  c = mix(c, vec3(0.06, 0.04, 0.04), aaFill(length(vec2(abs(q.x - hd.x) - 0.028, (q.y - hd.y - 0.012) * mix(1.6, 0.8, again))) - 0.006, aa));
  float cap = min(sdRBox2(q - hd - vec2(0.0, 0.088), vec2(0.086, 0.03), 0.02), sdRBox2(q - hd - vec2(0.0, 0.052), vec2(0.08, 0.009), 0.006));
  c = mix(c, navy * (0.8 + 1.0 * side), aaFill(cap, aa)); a = max(a, aaFill(cap, aa));
  c = mix(c, vec3(0.8, 0.62, 0.28), aaFill(length(q - hd - vec2(0.0, 0.085)) - 0.012, aa));
  // the passport, open, in both hands
  vec2 pp = q - vec2(-0.02, mix(0.24, 0.4, look));
  float bk = sdRBox2(vec2(abs(pp.x) - 0.036, pp.y - abs(pp.x) * 0.12), vec2(0.036, 0.048), 0.005);
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? -1.0 : 1.0;
    float arm = min(sdSeg2(q, vec2(s * 0.15, 0.5), vec2(s * 0.2, 0.3)), sdSeg2(q, vec2(s * 0.2, 0.3), pp - pp + vec2(-0.02 + s * 0.085, mix(0.16, 0.37, look)))) - 0.037;
    c = mix(c, navy * (k == 0 ? 1.45 : 0.6), aaFill(arm, aa)); a = max(a, aaFill(arm, aa));
  }
  float hands = length(vec2(abs(pp.x) - 0.076, pp.y + 0.012)) - 0.02;
  c = mix(c, vec3(0.13, 0.05, 0.06) * 2.0, aaFill(bk - 0.004, aa) * look);
  c = mix(c, vec3(0.85, 0.8, 0.68), aaFill(bk, aa) * look);
  c = mix(c, vec3(0.45, 0.2, 0.2), aaFill(abs(length(pp - vec2(0.034, 0.012)) - 0.013) - 0.0022, aa) * smoothstep(21.0, 21.4, et) * look);  // stamped
  c = mix(c, skin, aaFill(hands, aa) * look);
  c += warm * 0.06 * side;
  aa *= S;
  room = mix(room, c * 1.5, a);
  room = mix(room, leaf, shut);
  float jamb = sdBox2(D - vec2(0.0, TOP * 0.5), vec2(W, TOP * 0.5));
  float in_ = aaFill(jamb, aa);
  vec3 frame = vec3(0.34, 0.22, 0.12);
  room = mix(frame * (0.35 + 0.65 * open), room, in_);
  float amt = aaFill(jamb - 0.014, aa);
  // outside the frame only the light that spills into the room, fading out
  float spill = exp(-max(jamb, 0.0) * 16.0) * open * 0.28 * smoothstep(3.0 * W, 1.6 * W, abs(D.x));
  room = mix(warm * 0.55, room, amt);
  amt = max(amt * smoothstep(0.0, 2.0, et) * (1.0 - smoothstep(38.0, 40.0, et)), spill * (1.0 - amt));
  return vec4(room, amt * smoothstep(0.08, 0.26, P.y));  // the seat backs and the sill take the rest
}
`;

/** The Residence: the dog, a gift, two dancers, a balloon (the lights dipping is only gLit). q in metres. */
export const RESIDENCE_EVENTS = `${EV_HEAD}
// The ambassador's dog, facing left (feet at the origin, metres). sit 0 trotting .. 1 sitting.
float evDog(vec2 q, float walk, float sit, float wag, out float ear) {
  float bob = 0.012 * abs(sin(walk));
  vec2 b = q - vec2(0.0, bob);
  vec2 rump = mix(vec2(0.26, 0.42), vec2(0.17, 0.17), sit), chest = mix(vec2(-0.24, 0.44), vec2(-0.14, 0.44), sit);
  float d = sdSeg2(b, rump, chest) - 0.115;
  d = min(d, length(b - rump) - mix(0.115, 0.155, sit));
  d = min(d, length(b - chest) - 0.13);
  vec2 hd = chest + mix(vec2(-0.2, 0.25), vec2(-0.1, 0.33), sit);
  d = min(d, sdSeg2(b, chest + vec2(-0.03, 0.05), hd) - 0.08);
  d = min(d, length(b - hd) - 0.093);
  d = min(d, sdSeg2(b, hd + vec2(-0.04, -0.02), hd + vec2(-0.165, -0.045)) - 0.045);
  ear = evEll(rot2(0.25) * (b - hd - vec2(0.055, -0.05)), vec2(0.045, 0.1));
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    bool front = i < 2;
    float ph = 0.13 * sin(walk + (fi == 1.0 || fi == 2.0 ? 3.1416 : 0.0)) * (1.0 - sit);
    vec2 hip = front ? chest + vec2(0.02 + 0.05 * mod(fi, 2.0), -0.06) : rump + vec2(0.05 * mod(fi, 2.0), -0.05);
    vec2 paw = vec2(front ? hip.x - 0.02 * sit + ph : mix(hip.x + ph, hip.x - 0.2, sit), 0.03);
    d = min(d, sdSeg2(q, hip, paw) - 0.036);
    d = min(d, evEll(q - paw + vec2(0.02, 0.005), vec2(0.05, 0.026)));
  }
  vec2 t0 = rump + vec2(0.09, 0.05), t1 = t0 + mix(vec2(0.15, 0.2 + 0.06 * wag), vec2(0.26, -0.13 + 0.06 * wag), sit);
  return min(d, sdSeg2(b, t0, t1) - 0.028);
}
`;
