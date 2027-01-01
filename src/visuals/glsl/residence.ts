/**
 * The Residence (world 13): an invented ambassador's reception room for the
 * Café Jazz station. One fixed, very slowly drifting camera; every shape is a
 * 2D layer in a one-point-perspective room (no raymarching), lit by a single
 * chandelier term plus window daylight.
 *
 * u_resA: eased weights of the four room states: x the morning after (dawn),
 *         y setup (golden), z the reception (twilight), w winding down (midnight).
 * u_resB: x Low Power, y weather (0 clear, 1 rain, 2 mist, 3 starlight),
 *         z toast lift 0..1 (0 under reduced motion), w music playing 0..1 (sway itself stops under reduced motion).
 * u_resC: x camera-drift clock (s), y toast 0..1 (also under reduced motion: light only), z motion 0/1.
 */
import { RESIDENCE_EVENTS } from './sceneEvents';

export const RESIDENCE = `${RESIDENCE_EVENTS}
uniform vec4 u_resA;
uniform vec4 u_resB;
uniform vec4 u_resC;

const float FL = -0.16;   // floor line on the back wall (eye level is y = 0)
const float CE = 0.34;    // ceiling line on the back wall
const float WW = 0.6;     // half width of the back wall
const float ZB = 1.25;    // back-wall distance, for floor / ceiling patterns
const vec3 CHAND = vec3(0.0, 0.215, 0.74); // chandelier: screen x, screen y, depth
const vec3 WARM = vec3(1.0, 0.74, 0.46);
const vec3 INK = vec3(0.085, 0.075, 0.075); // heads and hands of every silhouette: one neutral tone

#define rsBox sdBox2
#define rsSeg sdSeg2
float rsSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
#define rsFill aaFill
#define rsRot rot2

// Chandelier + daylight on a point of the room (screen position, depth).
float gLit;   // chandelier power 0..1
vec3 gDay;    // window daylight colour
vec3 rsLight(vec2 p, float z) {
  vec3 P = vec3(p * z, z * 1.6);
  vec3 C = vec3(CHAND.xy * CHAND.z, CHAND.z * 1.6);
  vec3 D = P - C;
  float d2 = dot(D, D);
  vec3 l = WARM * gLit * (0.13 + 0.2 / (0.03 + d2));
  l += gDay * (0.8 + 0.5 * smoothstep(-0.5, 0.3, p.y));
  l += vec3(0.05, 0.055, 0.07);
  return l;
}

// ---------------------------------------------------------------- the city through the windows
// Rain on the glass: beads (dark body, bright lower crescent) and a few slow rivulets.
// x: highlight, y: shade.
vec2 rsDrops(vec2 p, float t) {
  vec2 g = p * vec2(75.0, 55.0);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float r = hash21(id + 7.3);
  vec2 o = vec2(hash21(id + 1.9) - 0.5, hash21(id + 5.1) - 0.5) * 0.45;
  float rad = 0.12 + 0.2 * hash21(id + 3.3);
  vec2 d = f - o;
  float inB = step(0.5, r) * smoothstep(rad, rad * 0.75, length(d * vec2(1.0, 1.2)));
  float cres = inB * smoothstep(-rad * 0.2, -rad * 0.75, d.y);
  float cx = p.x * 30.0;
  float cr = hash11(floor(cx) * 3.1 + 0.7);
  float xo = (cr - 0.5) * 0.4 + 0.08 * sin(p.y * 55.0 + cr * 10.0);
  float head = fract(-t * (0.02 + 0.03 * cr) + cr * 9.0);
  float above = fract(p.y * 1.4 + cr * 5.0) - head;
  float lx = abs(fract(cx) - 0.5 - xo);
  float on = step(0.68, cr);
  float trail = smoothstep(0.08, 0.02, lx) * step(0.0, above) * smoothstep(0.3, 0.0, above) * on;
  float drop = smoothstep(0.22, 0.12, length(vec2(lx, above * 22.0))) * on;
  return vec2(max(cres, max(trail * 0.6, drop)), max(inB, max(trail, drop)));
}

vec3 rsOutside(vec2 p, float wx) {
  float t = u_time;
  float night = u_sky.x;
  float wxType = u_resB.y;
  vec2 v = p + vec2(0.0, 0.03);
  vec3 col = mix(u_horizon, u_skyMid, smoothstep(-0.03, 0.12, v.y));
  col = mix(col, u_skyTop, smoothstep(0.08, 0.3, v.y));
  // sun or moon, low in the left window
  vec2 mp = vec2(-0.30, 0.02 + u_sky.y * 0.45);
  float md = length(v - mp);
  col += u_sunCol * exp(-md * 16.0) * (0.25 + 0.2 * (1.0 - night)) * (wxType == 2.0 ? 0.5 : 1.0);
  col = mix(col, u_sunCol * 1.1, smoothstep(0.019, 0.016, md) * (wxType == 1.0 ? 0.3 : wxType == 2.0 ? 0.45 : 0.85));
  // stars: clear nights a few, starlight many
  if (night > 0.1 && wxType != 1.0 && wxType != 2.0) {
    float st = starField(v * 1.4 + 3.0, 60.0, 0.0);
    col += vec3(0.95, 0.93, 0.85) * st * night * smoothstep(0.03, 0.12, v.y) * (wxType == 3.0 ? 1.0 : 0.45);
  }
  // an invented capital: low roofs, a dome, a slender clock tower, a river of lamps
  float hx = v.x * 70.0;
  float bi = floor(hx);
  float r = hash11(bi * 1.37 + 4.1);
  float top = -0.012 + r * r * 0.035;
  float dome = sqrt(max(0.0, 1.0 - pow((v.x - 0.02) / 0.03, 2.0))) * 0.03;
  top = max(top, 0.018 + dome * step(abs(v.x - 0.02), 0.03));
  top = max(top, step(abs(v.x - 0.045), 0.004) * 0.065);            // the dome's lantern spire
  top = max(top, step(abs(v.x - 0.375), 0.006) * 0.085); // the clock tower
  top = max(top, step(abs(v.x + 0.36), 0.012) * 0.03 + step(abs(v.x + 0.36), 0.004) * 0.025);
  if (v.y < top) {
    float haze = smoothstep(-0.05, top, v.y);
    vec3 b = mix(u_skyMid * 0.35, mix(u_horizon, u_skyMid, 0.6) * 0.55, 0.3 + 0.2 * haze);
    b *= 0.6 + 0.4 * (1.0 - night);
    vec2 wc = fract(vec2(hx * 2.0, v.y * 160.0));
    float wid = hash21(floor(vec2(hx * 2.0, v.y * 160.0)));
    float lit = step(0.72, wid) * step(0.3, wc.x) * step(wc.x, 0.7) * step(0.35, wc.y) * step(wc.y, 0.75);
    b += vec3(1.0, 0.78, 0.48) * lit * (0.15 + 0.55 * night) * step(v.y, top - 0.004);
    // the clock face glows warm at night
    b += vec3(1.0, 0.86, 0.6) * smoothstep(0.006, 0.003, length(v - vec2(0.375, 0.07))) * (0.3 + 0.7 * night);
    col = b;
  }
  // avenues and the river: warm lamp strings near the horizon
  float lamp = smoothstep(0.004, 0.0, abs(v.y + 0.018 + 0.004 * sin(v.x * 9.0))) * step(0.55, fract(v.x * 120.0));
  col += vec3(1.0, 0.8, 0.5) * lamp * (0.25 + 0.6 * night);
  col += mix(u_horizon, WARM, 0.5) * exp(-abs(v.y + 0.02) * 40.0) * (0.12 + 0.2 * night);
  // weather
  if (wxType == 2.0) {
    col = mix(col, mix(u_horizon, u_skyMid, 0.5) * 0.85 + 0.05, 0.6 * smoothstep(0.14, -0.04, v.y) + 0.25);
    col += mix(u_horizon, WARM, 0.5) * exp(-abs(v.y + 0.005) * 22.0) * 0.12;
  }
  if (wxType == 1.0) {
    col *= 0.75;
    col = mix(col, u_skyMid * 0.85 + 0.015, 0.35);
    if (u_resB.x < 0.5) {
      vec2 dr = rsDrops(p + vec2(wx * 3.7, 0.0), t);
      col *= 1.0 - dr.y * 0.35;
      col += (mix(u_skyMid, WARM, 0.45) * 0.9 + vec3(0.05)) * dr.x * 0.6;
    } else {
      col += vec3(0.06) * step(0.97, hash21(floor(p * vec2(90.0, 30.0))));
    }
  }
  return col;
}

// ---------------------------------------------------------------- silhouettes
// q: metres, x right, y up from the floor. dress 0..1, lift 0..1 (toast), side +-1 (glass hand),
// second: 1 draws the other arm hanging relaxed (guests), 0 leaves it to the caller (staff, the band).
float rsFig(vec2 q, float dress, float lift, float side, float second, out vec2 hand) {
  float d = length(q - vec2(0.0, 1.6)) - 0.105;
  d = min(d, rsBox(q - vec2(0.0, 1.45), vec2(0.045, 0.07)));
  float ty = clamp((q.y - 0.92) / 0.5, 0.0, 1.0);
  float tw = mix(0.15, 0.2, ty * ty);
  float torso = max(abs(q.x) - tw, abs(q.y - 1.155) - 0.235);
  torso = rsSmin(torso, length(q - vec2(0.0, 1.32)) - 0.17, 0.08);
  d = rsSmin(d, torso, 0.03);
  float legW = mix(0.145, mix(0.15, 0.27, 1.0 - clamp(q.y / 0.95, 0.0, 1.0)), dress);
  float legs = max(abs(q.x) - legW, abs(q.y - 0.47) - 0.47);
  legs = max(legs, -max(abs(q.x) - 0.016, q.y - 0.8) * (1.0 - dress) - dress * 1.0);
  d = min(d, legs);
  vec2 sh = vec2(side * 0.15, 1.36);
  vec2 el = mix(vec2(side * 0.23, 1.0), vec2(side * 0.29, 1.32), lift);
  hand = mix(vec2(side * 0.2, 1.1), vec2(side * 0.27, 1.62), lift);
  if (second > -0.5) { // second -1: no arms at all (the pianist draws their own)
    d = min(d, rsSeg(q, sh, el) - 0.045);
    d = min(d, rsSeg(q, el, hand) - 0.038);
  }
  if (second > 0.5) {
    vec2 sh2 = vec2(-side * 0.15, 1.36);
    vec2 el2 = vec2(-side * 0.2, 1.04);
    vec2 hd2 = vec2(-side * 0.185, 0.8);
    d = min(d, rsSeg(q, sh2, el2) - 0.043);
    d = min(d, rsSeg(q, el2, hd2) - 0.036);
  }
  return d;
}

// A champagne flute in hand.
float rsFlute(vec2 q, vec2 hand) {
  vec2 g = q - hand;
  float bowl = rsBox(g - vec2(0.0, 0.11), vec2(0.022 - 0.008 * smoothstep(0.17, 0.05, g.y), 0.06));
  float stem = rsBox(g - vec2(0.0, 0.03), vec2(0.004, 0.035));
  return min(bowl, stem);
}

// Draws one guest. Returns coverage in .a, colour in .rgb.
vec4 rsGuest(vec2 p, vec2 feet, float z, float dress, vec3 cloth, float lift, float side, float seed, float px, int extra, float face) {
  // everyone a little different in height, and turned a little toward whoever they are talking to
  float hs = 0.93 + 0.13 * fract(seed * 13.17);
  vec2 q = (p - feet) * z * 10.0 / hs;
  float t = u_time;
  q.x += sin(t * 0.21 + seed * 17.0) * 0.012 * u_resC.z;
  q.x -= face * 0.035 * smoothstep(0.9, 1.7, q.y);           // leaning in
  q.x *= 1.0 + 0.14 * face * sign(q.x);                       // 3/4: the far shoulder narrower
  float aa = px * z * 10.0 * 1.6 / hs;
  vec2 hand;
  // The one on the phone holds it in the right hand and lets the left hang (no glass: one right arm).
  float d = extra == 1 ? rsFig(q, dress, 0.0, -1.0, 0.0, hand) : rsFig(q, dress, lift, side, 1.0, hand);
  // hair: a bun, hair to the shoulders, short, or swept up; and a nose toward the partner
  float hk = fract(seed * 29.7 + dress * 0.31);
  float hair = hk < 0.28 ? length(q - vec2(-face * 0.07, 1.7)) - 0.055
             : hk < 0.5 ? rsBox(q - vec2(-face * 0.02, 1.52), vec2(0.105, 0.11))
             : hk < 0.78 ? 1.0
             : length((q - vec2(0.0, 1.69)) / vec2(1.0, 1.4)) - 0.09;
  d = min(d, max(hair, -(q.y - 1.42)));
  if (abs(face) > 0.5) d = min(d, length(q - vec2(face * 0.105, 1.585)) - 0.025);
  float glassD = rsFlute(q, hand);
  vec2 phone = vec2(0.07, 1.57);
  if (extra == 1) {
    // the one on their phone: hand at the cheek, screen glow
    d = min(d, rsSeg(q, vec2(0.12, 1.36), vec2(0.15, 1.2)) - 0.04);
    d = min(d, rsSeg(q, vec2(0.15, 1.2), phone + vec2(0.04, -0.06)) - 0.035);
    glassD = 1.0;
  }
  float cov = rsFill(d, aa);
  float gcov = rsFill(glassD, aa) * (extra == 0 ? 1.0 : 0.0);
  float shadow = smoothstep(1.0, 0.3, length(q / vec2(0.34, 0.06))) * 0.45;
  float phoneCov = extra == 1 ? rsFill(rsBox(q - phone, vec2(0.022, 0.04)), aa) : 0.0;
  if (cov + gcov + phoneCov <= 0.0) return vec4(vec3(0.02, 0.015, 0.01), shadow);
  vec3 L = rsLight(vec2(feet.x, 0.02), z);
  float up = smoothstep(0.2, 1.7, q.y);
  vec3 base = mix(cloth, INK, smoothstep(1.4, 1.5, q.y) * (1.0 - smoothstep(1.4, 1.5, abs(q.x) * 10.0)));
  vec3 c = base * L * (0.55 + 0.45 * up);
  // rim toward the chandelier
  // (the edge band of the silhouette, facing the light; the body centre stands in for the normal)
  vec2 toL = normalize(vec2(CHAND.x - feet.x, 0.8));
  vec2 nrm = normalize(q - vec2(0.0, q.y > 1.5 ? 1.6 : 1.05) + vec2(0.0, 1e-3));
  float facing = clamp(dot(nrm, toL) * 0.9 + 0.1, 0.0, 1.0);
  c += WARM * gLit * smoothstep(-0.05, -0.008, d) * facing * 0.26 * (0.4 + up);
  vec3 gcol = vec3(1.0, 0.86, 0.55) * (0.5 + 0.5 * gLit) * (0.55 + 0.45 * smoothstep(0.02, 0.16, q.y - hand.y));
  gcol += vec3(1.0, 0.95, 0.8) * u_resC.y * 0.35;
  c = mix(c, gcol, gcov);
  float a = max(cov, gcov);
  if (extra == 1) {
    float pd = rsBox(q - phone, vec2(0.022, 0.04));
    c = mix(c, vec3(0.75, 0.85, 1.0), rsFill(pd, aa));
    a = max(a, rsFill(pd, aa));
    float glow = exp(-length(q - phone) * 9.0) * 0.35;
    c += vec3(0.35, 0.5, 0.8) * glow * cov;
  }
  return vec4(c, a);
}

// One of the two dancers. q in metres from between the feet; turn: 0 square to us .. 1 in profile; to: which way
// the partner is (-1..1 across the screen); step: the waltz step. .x: distance, .y: 1 where it is head or shoes.
vec2 rsDancer(vec2 q, bool lead, float turn, float to, float step_) {
  vec2 hd = vec2(0.02 * to, lead ? 1.67 : 1.59);
  float head = evEll(q - hd, vec2(mix(0.088, 0.1, turn), 0.115));
  head = min(head, length(q - hd - vec2(0.1 * to * turn, -0.012)) - 0.02 * turn);                  // the nose, in profile
  if (!lead) head = min(head, evEll(q - hd - vec2(-0.085 * to, 0.075), vec2(0.056, 0.05)));        // hair up at the back
  float sh = lead ? mix(0.205, 0.125, turn) : mix(0.165, 0.1, turn);
  float wa = lead ? mix(0.145, 0.115, turn) : mix(0.105, 0.085, turn);
  float shY = lead ? 1.43 : 1.36, waY = lead ? 0.98 : 1.06;
  float neck = max(abs(q.x - 0.01 * to) - (lead ? 0.05 : 0.036), abs(q.y - shY - 0.05) - 0.09);
  // shoulders to waist, with a rounded slope at the shoulder
  float k = clamp((q.y - waY) / (shY - waY), 0.0, 1.0);
  float torso = max(abs(q.x) - mix(wa, sh, k * k * (3.0 - 2.0 * k)), max(waY - 0.03 - q.y, q.y - shY - 0.04 + 0.4 * max(abs(q.x) - 0.04, 0.0)));
  float d = rsSmin(torso, neck, 0.05);
  float shoes = 1.0;
  if (lead) {
    float spread = mix(0.085, 0.03, turn), st = 0.11 * step_ * turn;
    vec2 f1 = vec2(-spread + st, 0.05), f2 = vec2(spread - st, 0.05);
    float legs = min(rsSeg(q, vec2(-0.065 * (1.0 - turn * 0.6), 0.92), f1), rsSeg(q, vec2(0.065 * (1.0 - turn * 0.6), 0.92), f2)) - mix(0.055, 0.078, clamp(q.y / 0.9, 0.0, 1.0));
    legs = max(legs, 0.03 - q.y);
    float coat = max(abs(q.x + 0.015 * to) - mix(0.15, wa, smoothstep(0.78, 1.0, q.y)), abs(q.y - 0.9) - 0.13);
    d = min(d, min(legs, coat));
    float fx = 0.05 * to * turn;
    shoes = min(evEll(q - f1 - vec2(fx, -0.025), vec2(0.062 + 0.03 * turn, 0.03)), evEll(q - f2 - vec2(fx, -0.025), vec2(0.062 + 0.03 * turn, 0.03)));
  } else {
    // the gown: close at the waist, then full, and it swings a beat behind her
    float fl = clamp((1.08 - q.y) / 1.04, 0.0, 1.0);
    float swing = 0.09 * fl * fl * step_;
    float hem = 0.035 + 0.012 * sin(q.x * 21.0 + step_ * 2.0);
    float skirt = max(abs(q.x - swing + 0.03 * to * fl) - (0.095 + 0.06 * smoothstep(0.0, 0.25, fl) + 0.2 * fl * fl), max(hem - q.y, q.y - 1.1));
    d = rsSmin(d, skirt * 0.94, 0.03);
  }
  float dark = min(head, shoes);
  return vec2(min(d, dark), step(dark, d));
}

// Two people waltzing, seen as they turn. an: the angle of the line between them; c0: metres from under them.
// They hold each other the usual way: his hand on her back, hers on his shoulder, the other two out to the side.
void rsDancers(inout vec3 col, vec2 c0, float an, float et, float aa, vec3 L) {
  float ca = cos(an), sa = sin(an), turn = abs(ca), step_ = sin(et * 1.8);
  c0.y -= 0.012 * abs(step_);
  c0.x -= 0.018 * sin(et * 0.9) * c0.y;
  const vec3 SUIT = vec3(0.085, 0.095, 0.16), GOWN = vec3(0.56, 0.1, 0.1);
  vec2 J = vec2(-0.5 * sa, 1.34 + 0.02 * step_);                 // the joined hands
  float leadX = 0.155 * ca + 0.03 * sa;                          // he is at +x when ca > 0, nearer to us when sa > 0
  bool leadNear = sa > 0.0;
  vec3 warm = WARM * gLit;
  for (int pass = 0; pass < 2; pass++) {
    bool lead = leadNear == (pass == 1);
    float at = lead ? leadX : -leadX, to = lead ? -ca : ca;
    vec2 q = c0 - vec2(at, pass == 0 ? 0.025 * abs(sa) : 0.0);
    vec2 b = rsDancer(q, lead, turn, to, lead ? step_ : -step_);
    // the arm that goes out to the joined hands
    float w = lead ? mix(0.17, 0.04, turn) : mix(0.135, 0.03, turn);
    vec2 s0 = vec2(sign(J.x + 1e-4) * w, lead ? 1.39 : 1.32), h = J - vec2(at, 0.0);
    vec2 el = mix(s0, h, 0.5) - vec2(0.0, 0.075 * (0.4 + 0.6 * abs(sa)));
    float arm = min(rsSeg(q, s0, el) - (lead ? 0.044 : 0.034), rsSeg(q, el, h) - (lead ? 0.037 : 0.028));
    float hand = length(q - h) - 0.036;
    vec3 cloth = lead ? SUIT : GOWN;
    float up = smoothstep(0.1, 1.5, q.y);
    float round_ = 1.0 - 0.3 * smoothstep(0.02, 0.3, abs(q.x));  // rounder than a cut-out
    if (!lead) cloth *= 1.0 - 0.28 * smoothstep(1.0, 0.45, q.y) * (0.5 + 0.5 * sin(q.x / (0.12 + 0.24 * clamp(1.08 - q.y, 0.0, 1.0)) * 7.0 + step_ * 1.4));   // folds that spread to the hem
    float d = min(b.x, min(arm, hand));
    vec3 cc = mix(cloth * round_, INK * 1.15, b.y * step(b.x, min(arm, hand))) * L * (0.62 + 0.42 * up);
    cc += warm * smoothstep(-0.022, -0.004, d) * 0.13 * up * smoothstep(-0.25, 0.25, -q.x * sign(c0.x + 1e-4) + 0.2);   // a thin edge of light
    col = mix(col, cc, rsFill(d, aa));
    col = mix(col, INK * 2.4 * L, rsFill(hand, aa));
  }
  // The arm round the other: on our side of them for half of every turn.
  float prof = smoothstep(0.4, 0.65, turn), seen = smoothstep(-0.68, -0.84, ca);
  float herX = -leadX, side = sign(leadX + 1e-4);
  if (seen > 0.0) {
    vec2 s1 = vec2(leadX, 1.37), h1 = vec2(herX - 0.05 * side * turn, 1.17), e1 = mix(s1, h1, 0.5) - vec2(0.0, 0.09);
    float a1 = min(rsSeg(c0, s1, e1) - 0.044, rsSeg(c0, e1, h1) - 0.037);
    col = mix(col, SUIT * 1.25 * L + warm * 0.05 * smoothstep(-0.02, -0.004, a1), rsFill(a1, aa) * seen);
    col = mix(col, INK * 2.4 * L, rsFill(length(c0 - h1) - 0.036, aa) * seen);
    vec2 s2 = vec2(herX, 1.32), h2 = vec2(leadX, 1.42), e2 = mix(s2, h2, 0.55) + vec2(0.0, -0.03);
    float a2 = min(rsSeg(c0, s2, e2) - 0.034, rsSeg(c0, e2, h2) - 0.028);
    col = mix(col, GOWN * 1.12 * L + warm * 0.05 * smoothstep(-0.02, -0.004, a2), rsFill(a2, aa) * seen);
    col = mix(col, INK * 2.4 * L, rsFill(length(c0 - h2) - 0.032, aa) * seen);
  }
  // one of them with their back to us: his hand on her back, or hers over his shoulder
  float back = (1.0 - prof) * smoothstep(0.3, 0.6, abs(sa));
  if (leadNear) col = mix(col, INK * 2.4 * L, rsFill(rsSeg(c0, vec2(leadX + 0.12, 1.45), vec2(leadX + 0.105, 1.41)) - 0.028, aa) * back);
  else {
    vec2 h3 = vec2(-leadX - 0.02, 1.16), w3 = vec2(-leadX - 0.115, 1.19);
    col = mix(col, SUIT * 1.25 * L, rsFill(rsSeg(c0, w3, h3 - vec2(0.045, -0.012)) - 0.034, aa) * back);
    col = mix(col, INK * 2.4 * L, rsFill(length(c0 - h3) - 0.034, aa) * back);
  }
}

// A member of staff in a white jacket with a tray at the shoulder: five canapés (or flutes),
// taken one by one as 'taken' passes 0.16, 0.29, 0.42 ... (pass -1 to keep them all).
vec4 rsWaiter(vec2 p, float px, float x, float z, float taken, float flutes, float walk) {
  vec2 q = (p - vec2(x, FL / z)) * z * 10.0;
  if (abs(q.x) > 0.6 || q.y < -0.08 || q.y > 1.9) return vec4(0.0);
  float aa = px * z * 16.0;
  vec2 hd;
  vec2 wq = q;
  wq.y -= abs(sin(walk)) * 0.018;
  float body = rsFig(wq, 0.0, 0.0, -1.0, 0.0, hd);
  body = min(body, rsSeg(wq, vec2(0.15, 1.36), vec2(0.27, 1.2)) - 0.042);
  body = min(body, rsSeg(wq, vec2(0.27, 1.2), vec2(0.3, 1.42)) - 0.036);
  vec2 tq = wq - vec2(0.3, 1.45);
  float tray = (length(tq / vec2(0.24, 0.02)) - 1.0) * 0.02;
  float item = 1.0;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float th = 0.16 + fk * 0.13;
    float keep = 1.0 - smoothstep(th, th + 0.012, taken);
    vec2 cq = tq - vec2(-0.16 + fk * 0.08, 0.0);
    float it = flutes > 0.5 ? rsFlute(cq, vec2(0.0, 0.0)) : rsBox(cq - vec2(0.0, 0.025), vec2(0.024, 0.013));
    item = min(item, it + (1.0 - keep) * 0.05);
  }
  vec3 L = rsLight(vec2(x, 0.0), z);
  float jacket = step(0.86, wq.y) * step(wq.y, 1.46) * step(abs(wq.x), 0.33);
  vec3 c = mix(vec3(0.05, 0.05, 0.06), vec3(0.86, 0.84, 0.78), jacket);
  c = mix(c, INK, step(1.48, wq.y)) * L;
  float a = rsFill(body, aa);
  c = mix(c, vec3(0.8, 0.8, 0.78) * L * 1.2 + WARM * 0.1 * gLit, rsFill(tray, aa));
  a = max(a, rsFill(tray, aa));
  vec3 ic = flutes > 0.5 ? vec3(1.0, 0.86, 0.55) * (0.5 + 0.6 * gLit) : vec3(0.78, 0.5, 0.3) * L * 1.2;
  c = mix(c, ic, rsFill(item, aa));
  a = max(a, rsFill(item, aa));
  float shadow = smoothstep(1.0, 0.3, length(q / vec2(0.42, 0.07))) * 0.45;
  if (a <= 0.0) return vec4(vec3(0.02, 0.015, 0.01), shadow);
  return vec4(c, a);
}

// ---------------------------------------------------------------- the back wall
vec3 rsBackWall(vec2 p, float px, out float isWin) {
  isWin = 0.0;
  float t = u_time;
  vec3 ivory = vec3(0.78, 0.71, 0.6);
  vec3 gilt = vec3(0.95, 0.72, 0.36);
  vec3 col = ivory;
  // dado, skirting, chair rail
  if (p.y < -0.07) {
    col = ivory * 0.86;
    vec2 pq = vec2(fract(p.x * 6.0) - 0.5, p.y + 0.115);
    float pan = abs(rsBox(pq, vec2(0.4, 0.03)));
    col = mix(col, gilt * 0.7, smoothstep(0.003, 0.0, pan) * 0.6);
  }
  col = mix(col, ivory * 1.08, smoothstep(0.003, 0.0, abs(p.y + 0.07)));
  col = mix(col, ivory * 0.55, step(p.y, -0.148));
  // cornice: frieze, dentils, crown
  if (p.y > 0.285) {
    col = ivory * 1.02;
    col *= 0.86 + 0.14 * step(0.5, fract(p.x * 140.0)) * step(p.y, 0.3) * step(0.29, p.y);
    col = mix(col, gilt, smoothstep(0.0025, 0.0, abs(p.y - 0.305)) * 0.8);
    col *= 0.8 + 0.3 * smoothstep(0.31, 0.34, p.y);
  }
  // pier panels with gilt mouldings
  {
    float cx = p.x < -0.165 ? -0.48 : p.x < 0.165 ? -0.165 : 0.48;
    if (abs(p.x) > 0.08 && abs(p.x) < 0.25) cx = sign(p.x) * 0.165;
    float hw = abs(cx) > 0.3 ? 0.09 : 0.06;
    float pan = abs(rsBox(p - vec2(cx, 0.1), vec2(hw, 0.15)));
    col = mix(col, gilt, smoothstep(0.0028, 0.0, pan) * 0.75 * step(abs(p.x - cx), hw + 0.01));
    if (rsBox(p - vec2(cx, 0.1), vec2(hw - 0.003, 0.147)) < 0.0) {
      // celadon silk with a faint damask
      vec2 dq = (p - vec2(cx, 0.1)) * vec2(90.0, 60.0);
      float dam = cos(dq.x) * cos(dq.y) + cos(dq.x * 0.5 + dq.y * 0.5);
      col = vec3(0.42, 0.5, 0.42) * (0.93 + 0.07 * smoothstep(0.6, 1.2, dam));
    }
  }
  // three tall windows with arched heads
  float wx = abs(p.x) < 0.165 ? 0.0 : sign(p.x) * 0.33;
  vec2 wq = p - vec2(wx, 0.0);
  float hw = 0.072;
  float winD = max(abs(wq.x) - hw, max(-0.105 - wq.y, wq.y - 0.165));
  winD = min(winD, max(length(wq - vec2(0.0, 0.165)) - hw, -0.105 - wq.y));
  float frame = winD - 0.012;
  if (frame < 0.0) {
    col = mix(ivory * 1.05, gilt, 0.25);
    if (winD < 0.0) {
      vec3 o = rsOutside(p, wx);
      // mullions and glazing bars
      float bars = min(abs(wq.x), abs(fract((wq.y + 0.105) / 0.068) - 0.5) * 0.068);
      bars = min(bars, abs(length(wq - vec2(0.0, 0.165)) - hw * 0.55) + step(wq.y, 0.165));
      // the room's warm light, faintly mirrored in the glass
      o += WARM * gLit * (0.05 * exp(-length(p - CHAND.xy) * 5.0) + 0.02);
      o = mix(o, ivory * 0.5 * (0.4 + gLit), smoothstep(0.003, 0.0012, bars));
      col = o;
      isWin = 1.0;
    }
  }
  // claret velvet drapes with gold tiebacks, and a swagged valance
  {
    float dx = abs(p.x - wx);
    float y = p.y;
    float tie = -0.035;
    float inner = y > tie ? mix(0.093, 0.062, smoothstep(tie, 0.27, y)) : mix(0.093, 0.07, smoothstep(tie, FL, y));
    float outer = 0.118;
    float val = 0.262 - 0.012 * abs(sin((p.x - wx) / 0.1 * 3.1416 * 1.5));
    if ((dx > inner && dx < outer && y < 0.29 && y > FL) || (dx < outer && y > val && y < 0.295)) {
      float sp = y > val ? 0.0 : 1.0;
      float fold = sp > 0.5 ? cos((dx - inner) / (outer - inner) * 6.2832 * 2.5 + 0.6) : cos((y - val) * 300.0);
      vec3 vel = vec3(0.4, 0.07, 0.09) * (0.72 + 0.28 * fold);
      vel *= sp > 0.5 ? 0.9 + 0.1 * smoothstep(FL, 0.2, y) : 1.05;
      col = vel;
      isWin = 0.0;
      col = mix(col, gilt, smoothstep(0.004, 0.0, abs(y - val - 0.002)) * (1.0 - sp));
      float tb = length(vec2(dx - inner - 0.008, (y - tie) * 1.6)) - 0.008;
      col = mix(col, gilt * 1.1, smoothstep(0.002, 0.0, tb) * sp);
      col = mix(col, gilt * 0.8, smoothstep(0.0025, 0.0, abs(y - tie)) * step(inner, dx) * sp * 0.8);
    }
  }
  // the crest above the left pier panel: an invented rosette in a gilt oval
  {
    vec2 cq = p - vec2(-0.165, 0.245);
    float ov = length(cq * vec2(1.0, 0.8)) - 0.028;
    float ang = atan(cq.y, cq.x);
    float ros = length(cq) - (0.012 + 0.004 * cos(ang * 8.0));
    col = mix(col, vec3(0.16, 0.2, 0.32), rsFill(ov + 0.004, px));
    col = mix(col, gilt * 1.1, rsFill(abs(ov) - 0.0025, px));
    col = mix(col, gilt, rsFill(ros, px) * (0.8 + 0.2 * rsFill(abs(ros) - 0.001, px)));
    col = mix(col, gilt * 0.9, rsFill(abs(rsBox(cq - vec2(0.0, -0.032), vec2(0.03, 0.003))), px));
  }
  // four paintings in gilt frames: a harbour, a portrait, a night arch, and hills
  {
    float cx = p.x < 0.0 ? -0.165 : 0.165;
    float big = abs(p.x) > 0.4 ? 1.0 : 0.0;
    if (big > 0.5) cx = sign(p.x) * 0.48;
    vec2 lq = p - vec2(cx, mix(0.105, 0.12, big));
    vec2 lb = mix(vec2(0.045, 0.06), vec2(0.06, 0.045), big);
    float fd = rsBox(lq, lb);
    if (fd < 0.009) {
      vec2 u = lq / lb;   // -1..1 across the canvas
      vec3 pic;
      if (big > 0.5 && cx < 0.0) {
        // a harbour at evening: warm sky, a breakwater, two boats with masts, the sun on the water
        pic = mix(vec3(0.86, 0.66, 0.44), vec3(0.55, 0.62, 0.68), smoothstep(-0.1, 1.0, u.y));
        vec3 sea = mix(vec3(0.2, 0.3, 0.36), vec3(0.36, 0.42, 0.44), smoothstep(-1.0, -0.2, u.y));
        sea += vec3(0.5, 0.36, 0.18) * smoothstep(0.12, 0.0, abs(u.x - 0.35)) * smoothstep(-1.0, -0.2, u.y) * (0.6 + 0.4 * sin(u.y * 60.0));
        pic = mix(pic, sea, smoothstep(0.02, -0.02, u.y + 0.15));
        pic = mix(pic, vec3(0.86, 0.72, 0.5), smoothstep(0.1, 0.06, length((u - vec2(0.35, 0.05)) * vec2(1.0, 1.5))));
        float quay = max(abs(u.y + 0.2) - 0.05, -u.x - 0.45);
        float tower = rsBox(u - vec2(-0.55, 0.05), vec2(0.05, 0.22));
        float hulls = min(rsBox(u - vec2(-0.05, -0.45), vec2(0.16, 0.04)), rsBox(u - vec2(0.55, -0.6), vec2(0.12, 0.035)));
        float masts = min(rsBox(u - vec2(-0.05, -0.15), vec2(0.008, 0.28)), rsBox(u - vec2(0.55, -0.35), vec2(0.008, 0.22)));
        pic = mix(pic, vec3(0.16, 0.13, 0.12), step(min(min(quay, tower), min(hulls, masts)), 0.0));
      } else if (big < 0.5 && cx < 0.0) {
        // a portrait: head and shoulders in shadow against a warm umber ground
        pic = mix(vec3(0.24, 0.16, 0.1), vec3(0.12, 0.08, 0.06), smoothstep(0.2, 1.3, length(u)));
        float head = length((u - vec2(0.05, 0.25)) * vec2(1.0, 0.82)) - 0.3;
        float body = length((u - vec2(0.0, -1.05)) * vec2(0.62, 1.0)) - 0.62;
        float fig = min(head, body);
        vec3 sitter = mix(vec3(0.07, 0.06, 0.07), vec3(0.6, 0.42, 0.3), smoothstep(0.05, -0.25, u.x - 0.05) * step(head, 0.0) * 0.6);
        pic = mix(pic, sitter, step(fig, 0.0));
        pic = mix(pic, vec3(0.78, 0.76, 0.7), step(abs(u.y + 0.45) - 0.05, 0.0) * step(abs(u.x) - 0.16, 0.0)); // a white collar
      } else if (big < 0.5) {
        // a night piece: a stone arch under a moon, a few stars
        pic = mix(vec3(0.06, 0.08, 0.16), vec3(0.16, 0.18, 0.3), smoothstep(1.0, -0.6, u.y));
        pic += vec3(0.9, 0.88, 0.75) * smoothstep(0.17, 0.13, length(u - vec2(0.42, 0.62)));
        pic += vec3(0.8) * step(0.985, hash21(floor(u * 18.0))) * smoothstep(-0.2, 0.4, u.y);
        float arch = max(rsBox(u - vec2(-0.05, -0.35), vec2(0.6, 0.55)), -max(rsBox(u - vec2(-0.05, -0.55), vec2(0.28, 0.35)), -(0.28 - length(u - vec2(-0.05, -0.2)))));
        pic = mix(pic, vec3(0.2, 0.18, 0.2), step(arch, 0.0));
        pic = mix(pic, vec3(0.09, 0.1, 0.12), smoothstep(-0.55, -0.62, u.y));
      } else {
        // hills under a pale sky, nobody in them
        float hseed = cx * 7.0;
        vec3 sky = mix(vec3(0.62, 0.66, 0.66), vec3(0.85, 0.72, 0.52), smoothstep(lb.y, -lb.y, lq.y));
        float hill = -0.01 + 0.015 * sin(lq.x * 60.0 + hseed) + 0.008 * sin(lq.x * 140.0 + hseed * 3.0);
        vec3 land = mix(vec3(0.24, 0.3, 0.2), vec3(0.4, 0.38, 0.24), smoothstep(-lb.y, hill, lq.y));
        pic = mix(sky, land, smoothstep(0.002, -0.002, lq.y - hill));
        pic = mix(pic, vec3(0.18, 0.22, 0.16), smoothstep(0.002, -0.002, lq.y - hill + 0.02 + 0.01 * sin(lq.x * 90.0 + hseed)));
      }
      col = mix(gilt * (0.75 + 0.35 * smoothstep(0.009, 0.0, abs(fd))), pic * 0.8, step(fd, 0.0));
    }
  }
  // wall sconces between the windows
  {
    float sx = abs(p.x) < 0.3 ? sign(p.x) * 0.165 : sign(p.x) * 0.48;
    vec2 sq = p - vec2(sx, 0.02);
    float arm = rsSeg(sq, vec2(-0.012, 0.0), vec2(0.012, 0.0)) - 0.0018;
    col = mix(col, gilt, rsFill(arm, px));
    col = mix(col, vec3(1.0, 0.9, 0.7) * (0.6 + gLit), rsFill(min(rsBox(sq - vec2(-0.012, 0.012), vec2(0.004, 0.007)), rsBox(sq - vec2(0.012, 0.012), vec2(0.004, 0.007))), px));
  }
  return col;
}

// Wall-sconce and window glow added after lighting.
vec3 rsWallGlow(vec2 p) {
  vec3 g = vec3(0.0);
  float sx = abs(p.x) < 0.3 ? sign(p.x) * 0.165 : sign(p.x) * 0.48;
  vec2 sq = p - vec2(sx, 0.032);
  float up = smoothstep(-0.01, 0.01, sq.y);
  g += WARM * exp(-length(sq * vec2(1.0, 1.4)) * 34.0) * 0.45 * gLit;
  g += WARM * exp(-length(sq * vec2(1.1, 0.45)) * 14.0) * 0.22 * gLit * up;
  return g;
}

// ---------------------------------------------------------------- floor, ceiling, side walls
vec3 rsFloor(vec2 p, float z, float px) {
  vec2 f = vec2(p.x * z, z * ZB) * 10.0;   // metres on the floor
  // long walnut boards running toward the windows
  float bx = f.x / 0.16;
  float bi = floor(bx);
  float by = (f.y + hash11(bi * 3.7) * 3.0) / 2.4;
  float plank = hash21(vec2(bi, floor(by)));
  vec3 wood = mix(vec3(0.2, 0.11, 0.06), vec3(0.32, 0.19, 0.1), plank);
  float seam = min(abs(fract(bx) - 0.5) * 0.16, abs(fract(by) - 0.5) * 2.4);
  float sw = px * z * 10.0 * 1.2;
  wood *= 0.8 + 0.2 * smoothstep(0.5 * 0.16 - sw, 0.5 * 0.16 - sw * 0.2, 0.5 * 0.16 - seam);
  wood *= 0.92 + 0.08 * sin(f.y * 7.0 + plank * 20.0);
  vec3 col = wood;
  // the rug: navy field, claret border, gold lines, a central medallion
  vec2 rq = vec2(f.x, f.y - 9.0);
  vec2 rb = vec2(3.9, 2.7);
  float rd = rsBox(rq, rb);
  if (rd < 0.0) {
    vec3 field = vec3(0.07, 0.09, 0.18);
    vec3 border = vec3(0.36, 0.07, 0.08);
    vec3 goldR = vec3(0.7, 0.52, 0.26);
    vec3 r = field;
    if (u_resB.x < 0.5) {
      vec2 mq = fract(rq * 1.6) - 0.5;
      r = mix(r, vec3(0.11, 0.12, 0.22), smoothstep(0.2, 0.16, abs(mq.x) + abs(mq.y)) * 0.7);
      r = mix(r, border * 0.8, smoothstep(0.05, 0.0, length(mq)) * 0.6);
    }
    {
      float ang = atan(rq.y, rq.x);
      float med = length(rq * vec2(1.0, 1.35)) - 0.12 * cos(ang * 8.0);
      r = mix(r, border * 1.05, smoothstep(1.32, 1.27, med));
      r = mix(r, vec3(0.78, 0.7, 0.55), smoothstep(0.62, 0.57, med));
      r = mix(r, border, smoothstep(0.3, 0.25, med));
      r = mix(r, goldR, smoothstep(0.06, 0.0, abs(med - 1.3)) + smoothstep(0.05, 0.0, abs(med - 0.6)));
    }
    r = mix(r, border, step(-0.55, rd));
    r = mix(r, goldR, smoothstep(0.05, 0.0, abs(rd + 0.55)) + smoothstep(0.04, 0.0, abs(rd + 0.12)) * 0.8);
    col = r * 0.85;
  }
  return col;
}

vec3 rsCeiling(vec2 p, float z) {
  vec2 c = vec2(p.x * z, z * ZB) * 10.0;
  vec2 g = fract(c / vec2(2.4, 2.0)) - 0.5;
  float cof = max(abs(g.x), abs(g.y));
  vec3 col = vec3(0.8, 0.74, 0.64);
  col *= 0.82 + 0.18 * smoothstep(0.44, 0.38, cof);
  col = mix(col, vec3(0.95, 0.72, 0.36), smoothstep(0.012, 0.0, abs(cof - 0.4)) * 0.6);
  // ceiling rose above the chandelier
  float rose = length(vec2(c.x, (c.y - CHAND.z * ZB * 10.0) * 1.0));
  col = mix(col, vec3(0.95, 0.88, 0.76), smoothstep(0.9, 0.85, rose) * (0.6 + 0.4 * cos(atan(c.y - CHAND.z * ZB * 10.0, c.x) * 12.0)));
  return col;
}

vec3 rsSideWall(vec2 p, float z) {
  float d = z * ZB * 10.0;                // metres from the camera along the wall
  float y = p.y * z * 10.0 - FL * 10.0;   // metres above the floor
  vec3 ivory = vec3(0.74, 0.67, 0.57);
  vec3 col = ivory;
  float bay = fract(d / 3.0);
  col *= 0.9 + 0.1 * step(abs(bay - 0.5), 0.38) * step(1.2, y) * step(y, 4.4);
  col = mix(col, vec3(0.95, 0.72, 0.36), smoothstep(0.02, 0.0, abs(abs(bay - 0.5) - 0.38)) * step(1.2, y) * step(y, 4.4) * 0.6);
  // a tall mirror in each bay: reflects the warm room
  float mir = step(abs(bay - 0.5), 0.22) * step(1.4, y) * step(y, 4.1);
  col = mix(col, vec3(0.35, 0.28, 0.22) + WARM * 0.25 * gLit, mir * 0.8);
  col *= mix(0.6, 1.0, step(0.9, y));
  col = mix(col, ivory * 0.5, step(y, 0.12));
  return col;
}

// ---------------------------------------------------------------- the chandelier
vec4 rsChandelier(vec2 p, float px) {
  vec2 q = p - CHAND.xy;
  float t = u_time;
  vec4 o = vec4(0.0);
  if (abs(q.x) > 0.15 || q.y < -0.1 || q.y > 0.3) return o;
  vec3 gilt = vec3(1.0, 0.68, 0.28) * (0.35 + 0.85 * gLit);
  float aa = px * 1.2;
  bool lowP = u_resB.x > 0.5;
  // chain, canopy crown, baluster stem and finial
  float chain = max(abs(q.x) - 0.0015, 0.11 - q.y);
  float crown = rsBox(q - vec2(0.0, 0.1), vec2(0.016 - (q.y - 0.1) * 0.9, 0.007));
  crown = min(crown, length((q - vec2(0.0, 0.088)) / vec2(0.03, 0.006)) - 1.0);
  float stem = rsBox(q - vec2(0.0, 0.02), vec2(0.004 + 0.007 * smoothstep(0.05, 0.0, abs(q.y - 0.0)), 0.075));
  float balls = min(length((q - vec2(0.0, -0.045)) * vec2(1.0, 0.8)) - 0.014, length(q - vec2(0.0, 0.055)) - 0.01);
  balls = min(balls, rsSeg(q, vec2(0.0, -0.06), vec2(0.0, -0.082)) - 0.003);
  float body = min(min(chain, crown), min(stem, balls));
  float armD = 1.0, candleD = 1.0, flame = 0.0, halo = 0.0, crys = 0.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 cc = vec2(0.0, mix(-0.02, 0.04, fk));
    vec2 rr = mix(vec2(0.112, 0.024), vec2(0.07, 0.015), fk);
    float n = mix(10.0, 6.0, fk);
    vec2 e = (q - cc) / rr;
    float el = (length(e) - 1.0) * rr.y * 1.4;
    armD = min(armD, abs(el) - 0.0022);
    // S-scroll arms from the stem out to the ring's front
    armD = min(armD, max(abs(q.y - cc.y + 0.012 * sin(q.x / rr.x * 3.1416)) - 0.0014, abs(q.x) - rr.x));
    float ang = atan(e.y, e.x);
    float cell = ang / TAU * n;
    for (int j = 0; j < 2; j++) {
      float a = (floor(cell) + 0.5 + float(j) * sign(fract(cell) - 0.5 + 1e-4)) * TAU / n;
      vec2 cp = cc + rr * vec2(cos(a), sin(a));
      float front = 0.7 + 0.3 * sin(a);
      candleD = min(candleD, rsBox(q - cp - vec2(0.0, 0.009), vec2(0.0019, 0.008)));
      candleD = min(candleD, rsBox(q - cp - vec2(0.0, 0.001), vec2(0.0055 - (q.y - cp.y) * 0.4, 0.0022)));
      vec2 fq = q - cp - vec2(0.0, 0.0215);
      float fd = length(fq * vec2(1.5, 0.8));
      flame = max(flame, front * smoothstep(0.0055, 0.001, fd));
      halo += front * exp(-length(fq) * 75.0);
      vec2 dq = q - cp - vec2(0.0, -0.014);
      float tw = lowP ? 0.9 : 0.84 + 0.16 * sin(t * 0.3 + a * 7.0 + fk * 3.0) * u_resC.z;
      crys = max(crys, rsFill(length(dq * vec2(1.0, 0.6)) - 0.0034, aa) * tw);
      crys = max(crys, rsFill(rsSeg(q, cp, cp + vec2(0.0, -0.01)) - 0.0006, aa) * 0.5);
    }
  }
  // festoons of crystal beads between the arms, sagging under each ring
  float fest = 1.0;
  float beads = 0.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 c0 = vec2(0.0, mix(-0.045, 0.02, fk));
    vec2 rr = mix(vec2(0.1, 0.034), vec2(0.062, 0.02), fk);
    vec2 e = (q - c0) / rr;
    float sag = 0.006 * abs(sin(atan(e.y, e.x) * mix(5.0, 3.0, fk)));
    vec2 e2 = (q - c0 + vec2(0.0, sag)) / rr;
    float fd = abs(length(e2) - 1.0) * rr.y - 0.0011;
    fest = min(fest, fd);
    if (!lowP) beads = max(beads, step(0.55, fract(atan(e2.y, e2.x) * 14.0)) * rsFill(fd - 0.0005, aa));
  }
  o.rgb = gilt * (0.8 + 0.3 * smoothstep(-0.05, 0.05, q.y));
  o.a = rsFill(min(body, armD), aa);
  vec3 crystal = mix(vec3(0.7, 0.72, 0.75), vec3(1.0, 0.95, 0.85), gLit) * (0.6 + 0.9 * gLit);
  o = mix(o, vec4(crystal * 0.85, 1.0), rsFill(fest, aa) * 0.75);
  o.rgb += crystal * beads * 0.35;
  o = mix(o, vec4(vec3(1.0, 0.93, 0.8) * (0.4 + 0.7 * gLit), 1.0), rsFill(candleD, aa));
  o = mix(o, vec4(crystal, 1.0), crys);
  // the crystal mass glows: a scatter of slow glints inside the tiers
  float inBody = length((q - vec2(0.0, 0.005)) / vec2(0.11, 0.07));
  if (inBody < 1.0) {
    vec2 gc = floor(q / 0.0065);
    float h = hash21(gc + 13.0);
    vec2 gp = (fract(q / 0.0065) - 0.5);
    float gl = step(0.72, h) * smoothstep(0.32, 0.05, length(gp)) * (lowP ? 0.7 : 0.55 + 0.45 * sin(t * (0.2 + h * 0.3) + h * 40.0 * u_resC.z));
    o.rgb += vec3(1.0, 0.93, 0.8) * gl * gLit * 0.9 * smoothstep(1.0, 0.5, inBody);
    o.a = max(o.a, gl * gLit * 0.8 * smoothstep(1.0, 0.5, inBody));
    o.rgb += WARM * 0.18 * gLit * smoothstep(1.0, 0.2, inBody);
    o.a = max(o.a, 0.25 * gLit * smoothstep(1.0, 0.2, inBody));
  }
  o.rgb += (vec3(1.0, 0.82, 0.5) * flame * 2.6 + vec3(1.0, 0.66, 0.3) * halo * 0.9) * gLit;
  o.a = max(o.a, clamp(flame + halo * 1.2, 0.0, 1.0) * gLit);
  return o;
}

// ---------------------------------------------------------------- the quartet
// Grand piano, side view, keyboard to the left. lidUp 0..1.
float rsPiano(vec2 q, float lidUp, out float lidD, out float keys) {
  // q in metres from the floor below the keyboard end; the case curves down into the tail
  float body = rsBox(q - vec2(0.8, 0.84), vec2(0.8, 0.12));
  float tail = length((q - vec2(1.32, 0.84)) / vec2(0.44, 0.12)) - 1.0;
  body = min(max(body, q.x - 1.32), tail * 0.12);
  float legs = min(rsBox(q - vec2(0.12, 0.38), vec2(0.035, 0.36)), rsBox(q - vec2(1.5, 0.38), vec2(0.035, 0.36)));
  float lyre = rsBox(q - vec2(0.42, 0.45), vec2(0.025, 0.27));
  // the lid, propped open: a tilted wedge above the case (flat when closed)
  float top = 0.955;
  float lidH = (q.x - 0.28) * 0.46 * lidUp;
  lidD = max(max(top - q.y, q.y - top - lidH), max(0.28 - q.x, q.x - 1.68));
  keys = rsBox(q - vec2(0.02, 0.8), vec2(0.12, 0.03));
  return min(min(body, legs), lyre);
}

vec4 rsQuartet(vec2 p, float px, float play, float present, float bow, float after) {
  vec4 o = vec4(0.0);
  if (p.x < -0.33 || p.x > 0.5 || p.y > 0.12) return o;
  float t = u_time;
  float idle = 1.0 - play;
  float lidUp = 1.0 - after;
  vec3 Lq = rsLight(vec2(0.28, -0.05), 0.9);
  float sway = play * (0.6 + 0.4 * u_intensity) * u_resC.z;
  // the horn leans into the louder passages; drums and bass move a little more with the music
  float swH = sin(t * 0.75) * 0.035 * sway * (0.8 + 0.5 * u_energy) - 0.05 * play * smoothstep(0.45, 0.9, u_energy) * u_resC.z;
  float drive = play * u_resC.z;
  float swB = sin(t * 0.8 + 1.3) * 0.02 * sway;
  // One silhouette per pixel: whichever musician (or the morning's staffer) stands here.
  // Their boxes do not overlap, so a single figure evaluation serves all five.
  int who = -1;
  vec2 fq = vec2(9.0);
  float fz = 1.0;
  {
    vec2 q = (p - vec2(-0.005, FL / 0.98)) * 9.8;
    if (abs(q.x) < 0.36) { who = 0; fz = 0.98; fq = q - vec2(0.0, -0.45 + sin(t * 1.7) * 0.012 * sway); }
    q = (p - vec2(0.075, FL / 0.86)) * 8.6;
    if (abs(q.x) < 0.36) { who = 1; fz = 0.86; fq = rsRot(swH) * q; fq.y += bow * 0.25 * smoothstep(0.9, 1.7, fq.y); }
    q = (p - vec2(0.165, FL / 0.88)) * 8.8 - vec2(0.12, 0.0);
    if (abs(q.x) < 0.36) { who = 2; fz = 0.88; fq = rsRot(swB) * q; fq.y += bow * 0.22 * smoothstep(0.9, 1.7, fq.y); }
    q = (p - vec2(0.285, FL / 0.9)) * 9.0 - vec2(-0.32, -0.42);
    if (q.x > -0.36 && q.x < 0.56) { who = 3; fz = 0.9; fq = q - vec2(sin(t * 0.9) * 0.015 * sway, 0.0); }
    q = (p - vec2(-0.27, FL / 0.74)) * 7.4;
    if (abs(q.x) < 0.5) { who = 4; fz = 0.74; fq = q; }
  }
  float fa = who == 4 ? after : present;
  if (who >= 0 && fa > 0.0) {
    vec2 hd;
    float d = rsFig(fq, 0.0, 0.0, who == 2 ? -1.0 : 1.0, who == 3 ? -1.0 : 0.0, hd);
    if (who == 0) d = max(d, 1.0 - fq.y);           // seated behind the kit
    if (who == 3) {
      // Seated at the keyboard: on the bench, thighs forward under the keys, shins down to the
      // pedals, both hands on the keys (the far one a touch behind), the wrists lifting in turn.
      d = max(d, 0.95 - fq.y);
      float bob = sin(t * 3.1) * 0.012 * play * u_resC.z;
      vec2 sh = vec2(0.12, 1.33), el = vec2(0.25, 1.09);
      d = min(d, rsSeg(fq, sh, el) - 0.045);
      d = min(d, rsSeg(fq, el, vec2(0.4, 1.235 + bob)) - 0.036);
      d = min(d, rsSeg(fq, vec2(0.4, 1.235 + bob), vec2(0.45, 1.225 + bob)) - 0.03);
      d = min(d, rsSeg(fq, el - vec2(0.03, 0.0), vec2(0.33, 1.24 - bob)) - 0.033);
      vec2 hip = vec2(0.02, 1.01), knee = vec2(0.33, 1.0), ankle = vec2(0.35, 0.47);
      d = min(d, rsSeg(fq, hip, knee) - 0.075);
      d = min(d, rsSeg(fq, knee, ankle) - 0.055);
      d = min(d, rsBox(fq - vec2(0.39, 0.445), vec2(0.075, 0.028)));
    }
    if (who == 1) d = min(d, rsSeg(fq, vec2(-0.15, 1.35), vec2(0.02, 1.08)) - 0.04);
    if (who == 0) {
      // the drummer's other hand: a brush on the snare, its sweep wider with the hi-hats
      vec2 bh = vec2(-0.3 + 0.05 * sin(t * 3.6) * drive * (0.4 + 0.6 * u_highs), 0.74 + 0.02 * sin(t * 7.2) * drive);
      d = min(d, rsSeg(fq, vec2(-0.15, 1.36), vec2(-0.27, 1.02)) - 0.043);
      d = min(d, rsSeg(fq, vec2(-0.27, 1.02), bh) - 0.036);
      d = min(d, rsSeg(fq, bh, bh + vec2(-0.12, -0.06)) - 0.012);
    }
    if (who == 2) {
      // the bassist's plucking hand, by the strings, moving with the music
      vec2 ph = vec2(-0.2 + 0.025 * sin(t * 4.4) * drive * (0.4 + 0.6 * u_energy), 0.92);
      d = min(d, rsSeg(fq, vec2(0.15, 1.36), vec2(0.0, 1.02)) - 0.043);
      d = min(d, rsSeg(fq, vec2(0.0, 1.02), ph) - 0.036);
    }
    if (who == 4) {
      float mop = sin(t * 0.9) * 0.08 * u_resC.z;
      d = min(d, rsSeg(fq, vec2(0.13, 1.12), vec2(0.3 + mop, 0.02)) - 0.012);
      d = min(d, rsBox(fq - vec2(0.3 + mop, 0.02), vec2(0.1, 0.02)));
    }
    vec3 c = who == 4 ? vec3(0.08, 0.08, 0.09) * rsLight(vec2(-0.27, -0.1), 0.74) : vec3(0.07, 0.07, 0.09) * Lq;
    float up = smoothstep(0.2, 1.7, fq.y);
    c += WARM * gLit * smoothstep(-0.05, -0.008, d) * 0.12 * up;
    o = mix(o, vec4(c, 1.0), rsFill(d, px * fz * 14.0) * fa);
  }
  // the drum kit, z 0.98
  {
    float z = 0.98;
    vec2 q = (p - vec2(-0.005, FL / z)) * z * 10.0;
    if (abs(q.x) < 0.65 && q.y < 1.2) {
      float aa = px * z * 14.0;
      float kick = length(q - vec2(0.0, 0.3)) - 0.28;
      float snare = rsBox(q - vec2(-0.32, 0.62), vec2(0.16, 0.07));
      float cym = length((q - vec2(0.38, 1.05)) / vec2(0.24, 0.025)) - 1.0;
      float stand = rsBox(q - vec2(0.38, 0.52), vec2(0.008, 0.52));
      float hat = length((q - vec2(-0.45, 0.95)) / vec2(0.16, 0.02)) - 1.0;
      float hstand = rsBox(q - vec2(-0.45, 0.47), vec2(0.008, 0.47));
      vec4 kc = vec4(mix(vec3(0.3, 0.06, 0.07), vec3(0.8, 0.75, 0.66), step(length(q - vec2(0.0, 0.3)), 0.23)) * Lq, 1.0);
      o = mix(o, kc, rsFill(kick, aa));
      o = mix(o, vec4(vec3(0.75, 0.7, 0.62) * Lq, 1.0), rsFill(snare, aa));
      o = mix(o, vec4(vec3(0.2) * Lq, 1.0), rsFill(min(stand, hstand), aa));
      o = mix(o, vec4(vec3(0.95, 0.7, 0.32) * Lq * 1.2, 1.0), rsFill(min(cym * 0.03, hat * 0.03), aa));
    }
  }
  // the grand piano and its bench, z 0.9
  {
    float z = 0.9;
    vec2 q = (p - vec2(0.285, FL / z)) * z * 10.0;
    if (q.x > -0.65 && q.x < 1.8 && q.y < 1.75) {
      float aa = px * z * 14.0;
      float bench = rsBox(q - vec2(-0.32, 0.5), vec2(0.28, 0.03));
      bench = min(bench, min(rsBox(q - vec2(-0.56, 0.245), vec2(0.018, 0.235)), rsBox(q - vec2(-0.08, 0.245), vec2(0.018, 0.235))));
      o = mix(o, vec4(vec3(0.03, 0.025, 0.025), 1.0), rsFill(bench, aa));
      float lidD, keys;
      float pd = rsPiano(q, lidUp, lidD, keys);
      vec3 lac = vec3(0.03, 0.026, 0.03) + Lq * 0.025;
      float sheen = smoothstep(0.035, 0.0, abs(q.y - 0.93)) * step(q.x, 1.7);
      vec4 pc = vec4(lac + WARM * sheen * 0.45 * (0.3 + gLit), 1.0);
      o = mix(o, pc, rsFill(pd, aa));
      // lacquered underside of the lid catches the room light; a bright raised edge
      float lidEdge = abs(q.y - 0.955 - (q.x - 0.28) * 0.46 * lidUp);
      vec3 lidC = lac * 1.4 + WARM * (0.05 + 0.1 * smoothstep(0.4, 1.6, q.x)) * (0.3 + gLit);
      lidC += WARM * smoothstep(0.03, 0.0, lidEdge) * 0.5 * (0.3 + gLit);
      o = mix(o, vec4(lidC, 1.0), rsFill(lidD, aa));
      o = mix(o, vec4(vec3(0.85, 0.82, 0.74) * Lq, 1.0), rsFill(keys, aa) * 0.9);
    }
  }
  // the double bass, z 0.88 (lying on its side the morning after)
  {
    float z = 0.88;
    vec2 q = (p - vec2(0.165, FL / z)) * z * 10.0;
    if (abs(q.x) < 1.0 && q.y < 2.0) {
      float aa = px * z * 14.0;
      vec2 iq = rsRot(mix(-0.12 + swB * 0.5, -1.5708, after)) * (q - mix(vec2(-0.05, 0.05), vec2(0.9, 0.28), after));
      float upper = length((iq - vec2(0.0, 0.92)) / vec2(0.2, 0.22)) - 1.0;
      float lower = length((iq - vec2(0.0, 0.52)) / vec2(0.27, 0.32)) - 1.0;
      float bodyB = min(upper, lower) * 0.2;
      float neck = rsBox(iq - vec2(0.0, 1.4), vec2(0.022, 0.34));
      float scroll = length(iq - vec2(0.0, 1.76)) - 0.04;
      float pin = rsBox(iq - vec2(0.0, 0.1), vec2(0.006, 0.1));
      vec3 wood = vec3(0.4, 0.17, 0.07) * Lq * 1.3;
      wood += WARM * 0.15 * gLit * smoothstep(0.1, -0.2, iq.x);
      o = mix(o, vec4(wood, 1.0), rsFill(bodyB, aa));
      o = mix(o, vec4(vec3(0.04, 0.03, 0.03), 1.0), rsFill(min(min(neck, scroll), pin), aa));
      o = mix(o, vec4(vec3(0.05, 0.03, 0.02), 1.0), rsFill(abs(iq.x) - 0.008 + step(iq.y, 0.45) + step(1.3, iq.y), aa) * 0.6);
    }
  }
  // the horn: at the lips when playing, lowered when idle
  {
    float z = 0.86;
    vec2 q = (p - vec2(0.075, FL / z)) * z * 10.0;
    if (abs(q.x) < 0.5 && q.y < 1.7 && present > 0.0) {
      float aa = px * z * 14.0;
      vec2 hq = rsRot(swH) * q;
      hq.y += bow * 0.25 * smoothstep(0.9, 1.7, hq.y);
      vec2 sq = hq - mix(vec2(0.0, 1.0), vec2(0.06, 0.82), idle);
      sq = rsRot(mix(-0.25, 0.1, idle)) * sq;
      float tube = rsSeg(sq, vec2(-0.04, 0.5), vec2(0.0, 0.0)) - 0.03;
      tube = min(tube, rsSeg(sq, vec2(0.0, 0.0), vec2(0.1, -0.08)) - 0.04);
      tube = min(tube, rsSeg(sq, vec2(0.1, -0.08), vec2(0.17, 0.08)) - 0.045);
      float bell = length((sq - vec2(0.19, 0.12)) / vec2(0.07, 0.035)) - 1.0;
      float horn = min(tube, bell * 0.04);
      vec3 brass = vec3(0.85, 0.6, 0.24) * Lq * 1.35 + WARM * 0.25 * gLit * smoothstep(0.03, -0.03, sq.x);
      o = mix(o, vec4(brass, 1.0), rsFill(horn, aa) * present);
    }
  }
  return o;
}

// ---------------------------------------------------------------- furniture and staff
vec4 rsProps(vec2 p, float px, float after, float setup, float social) {
  vec4 o = vec4(0.0);
  vec3 gilt = vec3(0.95, 0.72, 0.36);
  // the console with flowers under the left pier landscape
  {
    vec2 q = (p - vec2(-0.165, FL)) * 10.0;
    if (abs(q.x) < 0.9 && q.y < 2.1) {
      float aa = px * 14.0;
      vec3 L = rsLight(vec2(-0.165, -0.1), 1.0);
      float top = rsBox(q - vec2(0.0, 0.86), vec2(0.62, 0.035));
      float legs = rsBox(vec2(abs(q.x) - 0.52, q.y - 0.42), vec2(0.03, 0.42));
      float apron = rsBox(q - vec2(0.0, 0.79), vec2(0.58, 0.04));
      o = mix(o, vec4(vec3(0.24, 0.17, 0.1) * L + gilt * 0.15 * gLit, 1.0), rsFill(min(min(top, legs), apron), aa));
      // urn and bouquet
      float urn = rsBox(q - vec2(0.0, 1.0), vec2(0.09 - 0.05 * smoothstep(1.06, 0.92, q.y), 0.11));
      o = mix(o, vec4(vec3(0.75, 0.72, 0.68) * L, 1.0), rsFill(urn, aa));
      vec2 bq = q - vec2(0.0, 1.38);
      float bun = length(bq * vec2(1.0, 1.25)) - 0.34 - 0.04 * sin(atan(bq.y, bq.x) * 7.0);
      if (bun < 0.02) {
        vec2 fc = floor(bq * 11.0);
        float h = hash21(fc);
        vec3 bloom = h < 0.45 ? vec3(0.9, 0.86, 0.8) : h < 0.75 ? vec3(0.85, 0.5, 0.52) : h < 0.9 ? vec3(0.3, 0.42, 0.25) : vec3(0.95, 0.75, 0.45);
        float petal = smoothstep(0.5, 0.2, length(fract(bq * 11.0) - 0.5));
        bloom = mix(vec3(0.18, 0.26, 0.15), bloom, petal);
        o = mix(o, vec4(bloom * L, 1.0), rsFill(bun, aa));
      }
    }
  }
  // the flag stand at the far right: an invented flag hanging in folds (lilac field, cream band, gold fringe)
  {
    vec2 q = (p - vec2(0.555, FL / 0.97)) * 0.97 * 10.0;
    if (abs(q.x) < 0.5 && q.y < 3.1) {
      float aa = px * 14.0;
      vec3 L = rsLight(vec2(0.55, 0.0), 0.97);
      float pole = rsBox(q - vec2(0.0, 1.4), vec2(0.015, 1.4));
      float fin = length(q - vec2(0.0, 2.86)) - 0.05;
      float base = rsBox(q - vec2(0.0, 0.04), vec2(0.18, 0.04));
      o = mix(o, vec4(gilt * L * 0.9, 1.0), rsFill(min(min(pole, fin), base), aa));
      vec2 fq = q - vec2(0.02, 2.2);
      float wdt = 0.06 + 0.14 * smoothstep(0.55, -1.1, fq.y);
      float flag = max(abs(fq.x - wdt) - wdt, max(fq.y - 0.6, -1.15 - fq.y));
      float folds = 0.7 + 0.3 * sin(fq.x / max(wdt, 0.01) * 9.0 + fq.y * 2.0);
      vec3 fcol = mix(vec3(0.58, 0.5, 0.66), vec3(0.9, 0.86, 0.76), smoothstep(0.03, 0.0, abs(fq.y + 0.25) - 0.06));
      fcol = mix(fcol, gilt, step(fq.y, -1.08));
      o = mix(o, vec4(fcol * L * folds, 1.0), rsFill(flag, aa));
    }
  }
  // cocktail tables with long white cloths (setup and reception)
  float tables = clamp(setup + social, 0.0, 1.0);
  if (tables > 0.01) {
    for (int i = 0; i < 2; i++) {
      float z = i == 0 ? 0.8 : 0.88;
      float tx = i == 0 ? -0.24 : -0.585;
      vec2 q = (p - vec2(tx, FL / z)) * z * 10.0;
      if (abs(q.x) < 0.5 && q.y < 1.3) {
        float aa = px * z * 14.0;
        vec3 L = rsLight(vec2(tx, -0.05), z);
        float wq = (q.y - 0.62) / (q.y > 0.62 ? 0.46 : 0.62);
        float hwid = mix(0.1, q.y > 0.62 ? 0.34 : 0.27, pow(abs(wq), 1.6));
        float cloth = max(abs(q.x) - hwid, max(q.y - 1.08, -q.y));
        float topE = length((q - vec2(0.0, 1.08)) / vec2(0.34, 0.05)) - 1.0;
        cloth = min(cloth, topE * 0.05);
        float folds = 0.82 + 0.18 * smoothstep(0.0, 1.0, 1.0 - abs(q.x) / max(hwid, 0.01)) ;
        vec3 cc = vec3(0.93, 0.91, 0.87) * L * folds;
        cc = mix(cc, vec3(0.4, 0.07, 0.09) * L, smoothstep(0.035, 0.025, abs(q.y - 0.62)));
        cc = mix(cc, vec3(1.0, 0.97, 0.92) * L * 1.05, step(0.0, -topE) * step(1.06, q.y));
        o = mix(o, vec4(cc, 1.0), rsFill(cloth, aa) * tables);
        // two flutes waiting on the table
        float fl = min(rsFlute(q, vec2(-0.1, 1.08)), rsFlute(q, vec2(0.08, 1.06)));
        o = mix(o, vec4(vec3(1.0, 0.86, 0.55) * (0.5 + 0.6 * gLit), 1.0), rsFill(fl, aa) * tables * social);
      }
    }
  }
  // the morning after: stacked chairs, a cleaning cart, one staffer
  if (after > 0.01) {
    // two stacks of gilt banquet chairs
    for (int sI = 0; sI < 2; sI++) {
      float z = sI == 0 ? 0.95 : 0.9;
      float sx = sI == 0 ? -0.5 : -0.43;
      vec2 q = (p - vec2(sx, FL / z)) * z * 10.0;
      if (abs(q.x) < 0.45 && q.y < 1.9 && q.y > -0.02) {
        float aa = px * z * 14.0;
        vec3 L = rsLight(vec2(sx, 0.0), z);
        float frame = 1.0, pad = 1.0;
        for (int i = 0; i < 5; i++) {
          float y0 = 0.46 + float(i) * 0.075;
          vec2 cq = q - vec2(float(i) * 0.012, y0);
          frame = min(frame, rsBox(cq, vec2(0.23, 0.012)));
          pad = min(pad, rsBox(cq - vec2(0.0, 0.03), vec2(0.21, 0.018)));
        }
        frame = min(frame, rsBox(vec2(abs(q.x) - 0.2, q.y - 0.24), vec2(0.014, 0.24)));
        // the backs of the stack, leaning together
        vec2 bq = q - vec2(-0.21, 1.15);
        float back = rsBox(bq, vec2(0.028, 0.42));
        pad = min(pad, rsBox(bq - vec2(0.0, 0.15), vec2(0.016, 0.2)));
        frame = min(frame, back);
        o = mix(o, vec4(gilt * 0.55 * L, 1.0), rsFill(frame, aa) * after);
        o = mix(o, vec4(vec3(0.42, 0.07, 0.09) * L, 1.0), rsFill(pad, aa) * after);
      }
    }
    {
      float z = 0.72;
      float t = u_time;
      vec2 q = (p - vec2(-0.21, FL / z)) * z * 10.0;
      if (abs(q.x) < 0.9 && q.y < 1.95) {
        float aa = px * z * 14.0;
        vec3 L = rsLight(vec2(-0.04, -0.1), z);
        float cart = rsBox(q - vec2(0.45, 0.45), vec2(0.22, 0.3));
        cart = min(cart, length(q - vec2(0.3, 0.06)) - 0.06);
        cart = min(cart, length(q - vec2(0.6, 0.06)) - 0.06);
        cart = min(cart, rsSeg(q, vec2(0.67, 0.75), vec2(0.7, 1.0)) - 0.015);
        o = mix(o, vec4(vec3(0.3, 0.32, 0.36) * L, 1.0), rsFill(cart, aa) * after);
        float bucket = rsBox(q - vec2(0.45, 0.85), vec2(0.12, 0.1));
        o = mix(o, vec4(vec3(0.6, 0.62, 0.3) * L, 1.0), rsFill(bucket, aa) * after);
      }
    }
  }
  return o;
}

void rsDrawGuest(inout vec3 col, vec2 p, float px, vec4 g, vec2 th, int i, float social, float late) {
  // conversation pairs turn toward each other: 1-2, 4-5, 7-8 and the two by the right window
  float face = (i == 1 || i == 4 || i == 7 || i == 3) ? 1.0 : (i == 2 || i == 5 || i == 8 || i == 6) ? -1.0 : 0.0;
  float here = smoothstep(th.x, th.x + 0.1, social) * (1.0 - smoothstep(th.y, th.y + 0.1, late));
  if (here <= 0.001) return;
  float side = fract(g.w * 7.0) > 0.5 ? 1.0 : -1.0;
  // suits: navy, charcoal, midnight; dresses: claret, emerald, plum
  float ci = floor(mod(g.w * 37.0, 3.0));
  vec3 cloth = g.z > 0.5 ? (ci < 0.5 ? vec3(0.36, 0.07, 0.1) : ci < 1.5 ? vec3(0.05, 0.19, 0.17) : vec3(0.24, 0.09, 0.22))
                         : (ci < 0.5 ? vec3(0.07, 0.08, 0.12) : ci < 1.5 ? vec3(0.09, 0.09, 0.1) : vec3(0.1, 0.1, 0.16));
  vec4 gc = rsGuest(p, vec2(g.x, FL / g.y), g.y, g.z, cloth, i == 0 ? 0.0 : u_resB.z, side, g.w, px, i == 0 ? 1 : 0, face);
  col = mix(col, gc.rgb, gc.a * here);
}

// ---------------------------------------------------------------- the whole room
vec3 renderResidence(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  // narrow screens keep the chandelier (left third) and the quartet (right): 0.66 units across
  float zoom = clamp(asp / 0.66, 0.5, 1.1);
  float narrow = 1.0 - smoothstep(0.75, 1.3, asp);
  vec2 p = (uv - 0.5) * vec2(asp, 1.0) / zoom;
  p += vec2(0.165 * narrow, mix(0.018, 0.03, narrow));
  float dt = u_resC.x;
  p += vec2(sin(dt * 0.0151), sin(dt * 0.0107 + 1.0)) * 0.0035;
  float px = 1.0 / (u_resolution.y * zoom);
  float t = u_time;

  float after = u_resA.x, setup = u_resA.y, party = u_resA.z, late = u_resA.w;
  float social = clamp(party + late, 0.0, 1.0);
  gLit = clamp(setup * 0.55 + party + late * 0.9, 0.0, 1.0) * (1.0 + 0.12 * u_resC.y);
  if (u_evE.x > 4.5) { // the lights dip: twice, briefly, then up again as if nothing had happened
    float et = u_evE.y;
    float dip = smoothstep(4.0, 4.8, et) * (1.0 - smoothstep(6.2, 7.0, et)) * 0.6 + smoothstep(7.6, 8.6, et) * (1.0 - smoothstep(17.0, 20.0, et));
    gLit *= 1.0 - 0.8 * min(dip, 1.0) * u_evE.w;
  }
  gDay = mix(u_horizon, vec3(0.86, 0.9, 0.96), 0.6) * 1.05 * clamp((1.0 - u_sky.x) * (after + setup * 0.75 + party * 0.2), 0.0, 1.0);
  gDay *= u_resB.y == 1.0 ? 0.75 : 1.0;

  // which surface does this pixel see?
  float ax = abs(p.x);
  float zf = p.y < -1e-4 ? FL / p.y : 1e3;
  float zc = p.y > 1e-4 ? CE / p.y : 1e3;
  float zs = ax > 1e-4 ? WW / ax : 1e3;
  float z = min(min(zf, zc), min(zs, 1.0));
  vec3 col;
  float isWin = 0.0;
  if (z >= 1.0) {
    col = rsBackWall(p, px, isWin);
    if (isWin < 0.5) col = col * rsLight(p, 1.0) * (0.7 + 0.3 * smoothstep(FL, FL + 0.05, p.y)) * (0.75 + 0.25 * smoothstep(WW, WW - 0.06, ax)) + rsWallGlow(p);
  } else if (z == zf) {
    col = rsFloor(p, z, px) * rsLight(p, z) * mix(0.55, 1.0, smoothstep(0.25, 0.7, z));
    col *= (0.7 + 0.3 * smoothstep(1.0, 0.94, z)) * (0.7 + 0.3 * smoothstep(WW, WW - 0.06, ax * z));
    // low sun through the windows: long bright panes on the boards (morning and setup)
    float sunK = (after * 0.55 + setup) * (1.0 - u_sky.x) * (u_resB.y == 1.0 || u_resB.y == 2.0 ? 0.3 : 1.0);
    if (sunK > 0.01) {
      float X = p.x * z;
      float wxs = abs(X - 0.1 * (1.0 - z)) < 0.165 ? 0.0 : sign(X) * 0.33;
      float sx = X - wxs - 0.1 * (1.0 - z) * 1.0;
      float sy = (1.0 - z) / 0.5;
      float pane = smoothstep(0.075, 0.06, abs(sx)) * smoothstep(1.0, 0.75, sy) * step(0.0, sy);
      pane *= 1.0 - 0.6 * smoothstep(0.006, 0.0, abs(sx)) - 0.6 * smoothstep(0.03, 0.0, abs(fract(sy * 5.0) - 0.5) * 0.3);
      col += u_sunCol * vec3(1.0, 0.85, 0.6) * pane * sunK * 0.35;
    }
    // the polished floor mirrors the chandelier and the windows
    float refl = exp(-length((p - vec2(CHAND.x, FL - 0.03)) * vec2(3.0, 9.0))) * gLit;
    col += WARM * refl * 0.06;
    float wr = 0.0;
    // each window's reflection runs from its foot toward the viewer, widening in perspective
    // (the perspective term was multiplied by zero, so all three were flat vertical bands)
    float Xr = p.x * z;
    float wx = abs(Xr) < 0.165 ? 0.0 : sign(Xr) * 0.33;
    wr = smoothstep(0.075, 0.02, abs(Xr - wx)) * smoothstep(-0.45, FL, p.y) * (0.75 + 0.25 * sin(Xr * 160.0));
    col += mix(u_skyMid, u_horizon, 0.4) * wr * 0.06;
  } else if (z == zc) {
    col = rsCeiling(p, z) * rsLight(p, z) * mix(0.42, 0.7, smoothstep(0.75, 1.0, z));
  } else {
    col = rsSideWall(p, z) * rsLight(p, z);
  }

  // things standing on the floor, back to front
  vec4 o = rsProps(p, px, after, setup, social);
  col = mix(col, o.rgb, o.a);
  vec4 qt = rsQuartet(p, px, u_resB.w * social, clamp(setup + social, 0.0, 1.0), u_resB.z, after);
  col = mix(col, qt.rgb, qt.a);

  // the waiter: every two minutes a slow walk from the far left toward the camera
  float wph = fract(t / 120.0);
  float wk = clamp((wph - 0.1) / 0.42, 0.0, 1.0);
  float wOn = social * smoothstep(0.1, 0.115, wph) * (1.0 - smoothstep(0.505, 0.52, wph));
  float wz = mix(0.98, 0.44, wk);
  float wxp = mix(-0.78, 0.86, wk);

  // Guests, back to front (x, depth, dress, seed; then arrive / leave thresholds). The waiter's
  // path passes in front of the first seven and behind the last two. Within each group the
  // boxes never overlap, so each pixel belongs to at most one guest per group: plain tests,
  // no arrays (dynamically indexed arrays are slow on software renderers).
  int hb = -1;
  vec4 gb = vec4(0.0);
  vec2 tb = vec2(0.0);
#define RS_HIT(I, X, Z, DR, SD, A, L) if (abs(p.x - X) * Z < 0.036 && p.y < (FL + 0.2) / Z) { hb = I; gb = vec4(X, Z, DR, SD); tb = vec2(A, L); }
  RS_HIT(0, -0.355, 0.97, 0.0, 0.11, 0.05, 2.0)   // by the left window, on the phone
  RS_HIT(1, -0.53, 0.9, 1.0, 0.23, 0.15, 0.4)
  RS_HIT(2, -0.44, 0.9, 0.0, 0.37, 0.25, 0.55)
  RS_HIT(3, 0.585, 0.86, 0.0, 0.61, 0.55, 0.3)
  RS_HIT(4, -0.215, 0.84, 1.0, 0.41, 0.35, 2.0)
  RS_HIT(5, -0.125, 0.84, 0.0, 0.53, 0.45, 2.0)
  RS_HIT(6, 0.68, 0.7, 1.0, 0.89, 0.8, 0.5)
  if (hb >= 0) rsDrawGuest(col, p, px, gb, tb, hb, social, late);
  hb = -1;
  // the waiter, or (while the room is being set up) two of the staff laying out flutes
  {
    vec4 wp = vec4(wxp, wz, wk, 0.0);
    float wa = wOn;
    float walk = wk * 45.0 * u_resC.z;
    if (setup > 0.01 && p.x + 0.31 > -0.05 && p.x + 0.31 < 0.072) { wp = vec4(-0.31, 0.79, -1.0, 1.0); wa = setup; walk = 0.0; }
    if (setup > 0.01 && p.x + 0.07 > -0.045 && p.x + 0.07 < 0.064) { wp = vec4(-0.07, 0.9, 0.2, 1.0); wa = setup; walk = 0.0; }
    if (wa > 0.0) {
      vec4 wc = rsWaiter(p, px, wp.x, wp.y, wp.z, wp.w, walk);
      col = mix(col, wc.rgb, wc.a * wa);
    }
  }
  RS_HIT(7, -0.53, 0.66, 0.0, 0.67, 0.62, 0.7)
  RS_HIT(8, -0.415, 0.64, 1.0, 0.79, 0.7, 0.62)
#undef RS_HIT
  if (hb >= 0) rsDrawGuest(col, p, px, gb, tb, hb, social, late);

  // now and then (visuals/sceneEvents.ts): in front of the guests, metres q as in rsGuest
  if (u_evE.x > 0.5 && u_evE.x < 4.5) {
    float et = u_evE.y, ea = u_evE.w;
    vec3 before = col;
    if (u_evE.x < 1.5) {
      // the dog: in from the right, sits down in the middle of everything, and moves along
      float z = 0.52, sit = smoothstep(15.0, 16.0, et) * (1.0 - smoothstep(29.0, 30.0, et));
      float dx = et < 22.0 ? mix(0.95, 0.02, clamp(et / 15.0, 0.0, 1.0)) : mix(0.02, -1.0, clamp((et - 30.0) / 15.0, 0.0, 1.0));
      vec2 q = (p - vec2(dx, FL / z)) * z * 10.0;
      if (abs(q.x) < 0.9 && q.y > -0.1 && q.y < 1.2) {
        col *= 1.0 - smoothstep(1.0, 0.3, length(q / vec2(0.45, 0.06))) * 0.45;
        float ear;
        float d = evDog(q, sit > 0.5 ? 0.0 : et * 7.0, sit, sin(et * 9.0), ear);
        vec3 L = rsLight(vec2(dx, -0.1), z);
        vec3 coat = vec3(0.62, 0.36, 0.16) * (0.6 + 0.5 * smoothstep(0.1, 0.7, q.y));
        coat = mix(coat, vec3(0.86, 0.76, 0.6), smoothstep(0.12, 0.02, length(q - mix(vec2(-0.29, 0.4), vec2(-0.2, 0.42), sit)) - 0.03) * 0.8);
        float aa = px * z * 14.0;
        col = mix(col, coat * L + WARM * gLit * 0.16 * smoothstep(-0.05, 0.0, d) * step(0.3, q.y), rsFill(d, aa));
        col = mix(col, vec3(0.3, 0.15, 0.07) * L, rsFill(ear, aa));
        vec2 hd = mix(vec2(-0.44, 0.69), vec2(-0.24, 0.77), sit);
        col = mix(col, vec3(0.02), rsFill(min(length(q - hd - vec2(-0.045, 0.022)) - 0.014, length(q - hd - vec2(-0.2, -0.03)) - 0.024), aa));
        col = mix(col, vec3(0.5, 0.06, 0.08) * L * 1.3, rsFill(abs(dot(q - hd - vec2(0.08, -0.12), normalize(vec2(-0.55, 0.8)))) - 0.02 + step(0.1, length(q - hd - vec2(0.08, -0.12))), aa));
      }
    } else if (u_evE.x < 2.5) {
      // the gift: a box with a ribbon, and somewhere behind it a member of staff
      float z = 0.54;
      float dx = et < 24.0 ? mix(-1.0, -0.02, smoothstep(0.0, 1.0, et / 15.0)) : mix(-0.02, 1.0, smoothstep(0.0, 1.0, (et - 26.0) / 16.0));
      bool go = et < 14.5 || et > 27.0;
      vec2 q = (p - vec2(dx, FL / z)) * z * 10.0;
      if (abs(q.x) < 0.9 && q.y > -0.1 && q.y < 2.6) {
        float aa = px * z * 14.0, wk = go ? et * 5.0 : 0.0;
        col *= 1.0 - smoothstep(1.0, 0.3, length(q / vec2(0.62, 0.07))) * 0.45;
        vec3 L = rsLight(vec2(dx, 0.0), z);
        float lg = min(rsSeg(q, vec2(-0.09, 0.7), vec2(-0.09 + 0.17 * sin(wk), 0.04)), rsSeg(q, vec2(0.09, 0.7), vec2(0.09 - 0.17 * sin(wk), 0.04))) - 0.06;
        col = mix(col, vec3(0.05, 0.05, 0.06) * L, rsFill(lg, aa));
        vec2 b = rsRot(0.02 * sin(wk)) * (q - vec2(0.0, 1.32 + 0.015 * abs(sin(wk))));
        float bx = rsBox(b, vec2(0.52, 0.76));
        vec3 wrap = mix(vec3(0.1, 0.3, 0.32), vec3(0.13, 0.36, 0.37), step(0.5, fract((b.x + b.y) * 4.0)));
        wrap = mix(wrap, vec3(0.85, 0.66, 0.3), step(length(fract(b * 4.0 + 0.25) - 0.5), 0.07) * 0.8);
        wrap *= 0.8 + 0.25 * smoothstep(0.55, -0.5, b.x);
        wrap = mix(wrap, vec3(0.72, 0.13, 0.14) * (0.85 + 0.25 * cos(min(abs(b.x), abs(b.y - 0.1)) * 40.0)), step(min(abs(b.x), abs(b.y - 0.1)), 0.06));
        col = mix(col, wrap * L * 1.15, rsFill(bx, aa));
        // the bow, two loops and tails; the tag; and the fingers that hold it all up
        vec2 w = vec2(abs(b.x), b.y - 0.8);
        float bow = min(abs(length(rsRot(0.5) * (w - vec2(0.15, 0.09)) * vec2(1.0, 1.7)) - 0.12) - 0.035, length(w) - 0.06);
        col = mix(col, vec3(0.85, 0.17, 0.17) * L * 1.2, rsFill(bow, aa));
        col = mix(col, vec3(0.92, 0.88, 0.76) * L, rsFill(rsBox(rsRot(0.25) * (b - vec2(0.26, 0.36)), vec2(0.1, 0.06)), aa));
        float fg = 1.0;
        for (int k = 0; k < 4; k++) fg = min(fg, rsSeg(vec2(abs(b.x), b.y), vec2(0.54, -0.32 - 0.045 * float(k)), vec2(0.45, -0.32 - 0.045 * float(k))) - 0.021);
        col = mix(col, vec3(0.5, 0.34, 0.25) * L, rsFill(fg, aa));
        // a pair of eyes round the side, now and then, to see where it is going
        float pk = smoothstep(17.0, 18.0, et) * (1.0 - smoothstep(22.0, 23.0, et));
        float hdD = max(length(q - vec2(0.44 + 0.2 * pk, 1.62)) - 0.115, -bx);
        col = mix(col, INK * 2.2 * L, rsFill(min(hdD, max(rsBox(q - vec2(0.44 + 0.2 * pk, 1.72), vec2(0.115, 0.035)), -bx)), aa) * pk);
      }
    } else if (u_evE.x < 3.5) {
      // two dancers, turning slowly down the middle of the carpet
      float z = 0.56;
      float cx = et < 36.0 ? mix(1.0, 0.08, smoothstep(0.0, 18.0, et)) : mix(0.08, -1.05, smoothstep(50.0, 71.0, et));
      cx += 0.05 * sin(et * 0.35) * smoothstep(16.0, 22.0, et) * (1.0 - smoothstep(46.0, 52.0, et));
      float an = et * 0.9;
      if (abs(p.x - cx) * z < 0.1) {
        vec2 c0 = (p - vec2(cx, FL / z)) * z * 10.0;
        col *= 1.0 - smoothstep(1.0, 0.3, length(c0 / vec2(0.5, 0.07))) * 0.45;
        rsDancers(col, c0, an, et, px * z * 11.0, rsLight(vec2(cx, 0.0), z));
      }
    } else {
      // the balloon: up from the floor, and then along the ceiling with nowhere to be
      float z = 0.7, up = smoothstep(0.0, 1.0, clamp(et / 22.0, 0.0, 1.0));
      vec2 at = vec2(0.3 - 0.0045 * et + 0.02 * sin(et * 0.5), mix(FL / z + 0.1, CE / z - 0.045, up) + 0.004 * sin(et * 1.1) * step(22.0, et));
      vec2 q = (p - at) * z * 10.0;
      if (abs(q.x) < 0.5 && q.y < 0.3 && q.y > -1.5) {
        float aa = px * z * 14.0;
        float d = evEll(q - vec2(0.0, 0.03 * smoothstep(0.1, -0.25, q.y)), vec2(0.17 + 0.03 * q.y, 0.205));
        float knot = evTri(q, vec2(0.0, -0.195), vec2(-0.022, -0.235), vec2(0.022, -0.235));
        float st = max(abs(q.x - 0.03 * sin(q.y * 7.0 + et * 1.2) * smoothstep(-0.2, -0.8, q.y)) - 0.004, max(q.y + 0.23, -1.25 - q.y));
        vec3 L = rsLight(at, z);
        col = mix(col, vec3(0.75) * L, rsFill(st, aa) * 0.8);
        vec3 rd = vec3(0.86, 0.16, 0.16) * (0.65 + 0.5 * smoothstep(0.2, -0.2, q.x + q.y * 0.4)) * min(L, vec3(1.3));
        rd += vec3(1.0, 0.9, 0.8) * smoothstep(0.05, 0.02, length((q - vec2(-0.065, -0.05)) * vec2(1.3, 0.8))) * 0.45;
        col = mix(col, rd, rsFill(min(d, knot), aa));
      }
    }
    col = mix(before, col, ea);
  }

  // the chandelier, and its glow in the room
  vec4 ch = rsChandelier(p, px);
  col = mix(col, ch.rgb, ch.a);
  vec2 cq = p - CHAND.xy;
  float cr = length(cq * vec2(1.0, 1.3));
  col += WARM * gLit * (exp(-cr * 16.0) * 0.16 + exp(-cr * 4.0) * 0.05);
  // a few soft, out-of-focus motes of candlelight drifting about the chandelier
  if (abs(cq.x) < 0.2 && abs(cq.y) < 0.14) {
    for (int k = 0; k < 6; k++) {
      float fk = float(k);
      float sp = 0.03 + 0.012 * fk;
      vec2 mp = vec2(sin(t * sp + fk * 2.1) * 0.15, cos(t * sp * 0.8 + fk * 1.7) * 0.08 - 0.01);
      float r = 0.007 + 0.003 * fract(fk * 0.618);
      float b = smoothstep(r, r * 0.6, length(cq - mp));
      col += WARM * b * gLit * (0.07 + 0.04 * sin(t * 0.3 + fk));
    }
  }

  // a gentle evening grade
  col *= mix(vec3(1.0), vec3(0.92, 0.95, 1.05), u_sky.x * (1.0 - gLit) * 0.5);
  return col;
}
`;
