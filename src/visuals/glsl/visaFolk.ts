/**
 * Visa Window: the people. Everyone in the waiting room is drawn by vwFolk(): the queue (visaWindowDesk.ts) with a
 * look dealt from their id, and the visitors (visuals/sceneEvents.ts deals them, on u_evE) with looks of their own.
 * Figures are in metres, feet at y = 0. Needs the room's helpers (vwIn, vwEll, vwBox, vwSeg, vwLight, vwDay).
 */
export const VW_FOLK = `
struct VwLook {
  vec3 coat; vec3 legs; vec3 skin; vec3 hair; vec3 acc;
  float style;   // hair: 0 short, 1 long, 2 bun, 3 hat, 4 cropped, 5 headscarf, 6 curls
  float hem;     // where the coat ends, share of the height
  float skirt;   // 1: a dress or a long coat, no trousers
  float sh;      // half the shoulders
  float hr;      // head radius
  float neckwear;// 0 open shirt, 1 scarf, 2 tie, 3 plain (a jersey, a gown)
  float glasses;
  float beard;
};
vec3 vwTone(float id) {
  int k = int(mod(id * 2.0, 7.0) + 0.5);
  if (k == 0) return vec3(0.2, 0.33, 0.52);
  if (k == 1) return vec3(0.33, 0.47, 0.34);
  if (k == 2) return vec3(0.62, 0.36, 0.27);
  if (k == 3) return vec3(0.46, 0.3, 0.46);
  if (k == 4) return vec3(0.72, 0.53, 0.25);
  if (k == 5) return vec3(0.24, 0.26, 0.31);
  return vec3(0.7, 0.62, 0.52);
}
vec3 vwSkin(float h) {
  return h < 0.2 ? vec3(0.86, 0.64, 0.5) : h < 0.42 ? vec3(0.7, 0.48, 0.34) : h < 0.62 ? vec3(0.47, 0.31, 0.21) : h < 0.8 ? vec3(0.33, 0.21, 0.15) : vec3(0.93, 0.74, 0.62);
}
VwLook vwLookOf(float id) {
  float r1 = hash11(id * 3.71 + 1.13), r2 = hash11(id * 5.37 + 2.91), r3 = hash11(id * 9.13 + 0.37), r4 = hash11(id * 6.1 + 0.9), r5 = hash11(id * 8.3 + 1.7);
  VwLook k;
  k.coat = vwTone(id);
  k.style = min(floor(r2 * 7.0), 6.0);
  k.skirt = (k.style == 1.0 || k.style == 2.0 || k.style == 5.0) && r3 > 0.45 ? 1.0 : 0.0;
  k.hem = k.skirt > 0.5 ? 0.2 : mix(0.36, 0.47, r3);
  k.legs = r3 < 0.35 ? vec3(0.13, 0.15, 0.2) : r3 < 0.7 ? vec3(0.27, 0.23, 0.2) : vec3(0.2, 0.27, 0.36);
  k.skin = vwSkin(hash11(id * 2.17 + 4.3));
  k.hair = r4 < 0.42 ? vec3(0.055, 0.045, 0.045) : r4 < 0.68 ? vec3(0.2, 0.115, 0.07) : r4 < 0.86 ? vec3(0.6, 0.59, 0.57) : vec3(0.45, 0.2, 0.09);
  if (r4 >= 0.86 && k.skin.r < 0.8) k.hair = vec3(0.09, 0.06, 0.05);
  if (k.style == 3.0) k.hair = vwTone(id + 2.0) * 0.6;
  if (k.style == 5.0) k.hair = r5 < 0.4 ? vec3(0.16, 0.42, 0.44) : r5 < 0.7 ? vec3(0.76, 0.62, 0.5) : vec3(0.5, 0.2, 0.3);
  k.acc = r5 < 0.33 ? vec3(0.68, 0.16, 0.14) : r5 < 0.66 ? vec3(0.8, 0.6, 0.2) : vec3(0.14, 0.46, 0.48);
  k.sh = 0.2 + 0.05 * r1 - 0.02 * k.skirt;
  k.hr = 0.104 + 0.012 * r2;
  k.neckwear = k.style == 5.0 ? 3.0 : r1 > 0.62 ? 1.0 : r1 > 0.34 ? 0.0 : 2.0;
  k.glasses = step(0.66, hash11(id * 1.93 + 5.1));
  k.beard = (k.style == 0.0 || k.style == 3.0 || k.style == 4.0) && r5 > 0.45 ? 1.0 : 0.0;
  return k;
}
// lay a part over what is drawn so far (rgb, coverage)
void vwPut(inout vec4 o, vec3 c, float d, float aa) {
  float k = vwIn(d, aa);
  if (o.a <= 0.0) o.rgb = c;
  o.rgb = mix(o.rgb, c, k);
  o.a = max(o.a, k);
}
// light on something round: nx -1 (its left, toward the window) .. 1
float vwRound(float nx) { nx = clamp(nx, -1.0, 1.0); return 0.58 + 0.46 * sqrt(1.0 - nx * nx * 0.92) - 0.14 * nx; }

// One person. walk: phase of the step (0: standing). back: 1 seen from behind. nod: head dip (m).
// pose: 0 both hands at the front, holding something; 1 arms down; 2 the right arm (screen) raised; 3 like 0, with the hands high.
vec4 vwFolk(vec2 q, float h, VwLook k, float walk, float back, float nod, float pose, float seed, float aa) {
  vec4 o = vec4(0.0);
  if (abs(q.x) > k.sh + 0.15 || q.y > h + 0.09) return o;   // nobody reaches further than this
  float stride = walk == 0.0 ? 0.0 : 1.0;
  q.y -= stride * abs(sin(walk)) * 0.018;
  float shY = h - k.hr * 2.0 - 0.068;
  float hemY = h * k.hem;
  vec2 hc = vec2(nod * 0.3, h - k.hr - 0.02 - abs(nod) * 0.5);
  float fine = 1.0 - smoothstep(0.012, 0.026, aa);          // small marks only where there are pixels for them
  // legs and shoes
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    float up = stride * max(0.0, sin(walk + (s > 0.0 ? 0.0 : PI))) * 0.075;
    float hx = s * mix(0.082, 0.06, k.skirt);
    float r = mix(0.066, 0.036, k.skirt) * mix(0.8, 1.0, clamp(q.y / max(hemY, 0.1), 0.0, 1.0));
    float d = max(vwSeg(q, vec2(hx, 0.06 + up), vec2(hx * 0.95, hemY + 0.05)) - r, 0.0 - q.y + up);
    vec3 lc = k.skirt > 0.5 ? k.skin * 0.8 : k.legs;
    vwPut(o, lc * vwRound((q.x - hx) / r) * (0.75 + 0.3 * smoothstep(hemY, 0.0, q.y)), d, aa);
    float shoe = max(vwEll(q - vec2(hx + s * 0.012, 0.026 + up), vec2(0.066 - 0.016 * k.skirt, 0.05)), up - q.y);
    vwPut(o, vec3(0.09, 0.065, 0.055) * (0.7 + 1.4 * smoothstep(0.02, 0.07, q.y - up)), shoe, aa);
  }
  // hair that falls behind the shoulders
  if (k.style == 1.0) vwPut(o, k.hair * 0.75, vwBox(q - vec2(hc.x, hc.y - k.hr * 0.75), vec2(k.hr * 1.12, k.hr * 1.1), 0.05), aa);
  // the coat: shoulders, a little waist, then out again to the hem
  float v = clamp((q.y - hemY) / max(shY - hemY, 0.1), 0.0, 1.0);
  float w = k.sh * (mix(0.98 + 0.3 * k.skirt, 1.0, v) - (0.13 + 0.1 * k.skirt) * exp(-pow((v - 0.55) / 0.24, 2.0)));
  float slope = 0.055 * smoothstep(0.35, 1.0, abs(q.x) / k.sh);
  float rs = 0.06;
  vec2 cq = vec2(abs(q.x) - (w - rs), q.y - (shY - slope - rs));
  float coat = cq.y > 0.0 && cq.x > 0.0 ? length(cq) - rs : max(abs(q.x) - w, max(q.y - shY + slope, hemY + 0.012 * cos(q.x * 9.0) - q.y));
  float nx = q.x / max(w, 0.01);
  vec3 cloth = k.coat * vwRound(nx);
  cloth *= 0.93 + 0.14 * noiset(vec2(q.x * 17.0 + seed * 3.0, q.y * 4.5), ivec2(9, 31));   // folds
  cloth *= 0.8 + 0.2 * smoothstep(0.0, 0.35, v) + 0.08 * v;
  vwPut(o, cloth, coat, aa);
  if (back < 0.5 && k.neckwear < 2.5) {
    // the open collar: a shirt, lapels, and a tie or a scarf
    float dip = k.neckwear > 1.5 ? 0.3 : 0.21;
    float open = max(abs(q.x) - (q.y - shY + dip) * 0.36, max(q.y - shY - 0.02, shY - dip - q.y));
    vwPut(o, k.coat * 1.22 * vwRound(nx), max(open - 0.03, coat), aa);
    vwPut(o, vec3(0.86, 0.86, 0.83) * (0.75 + 0.25 * smoothstep(shY - dip, shY, q.y)), max(open, coat), aa);
    if (k.neckwear > 1.5) vwPut(o, k.acc * 0.85, max(abs(q.x) - 0.014 - 0.05 * clamp(shY - q.y, 0.0, 0.3), max(q.y - shY + 0.005, shY - dip + 0.02 - q.y)), aa);
    o.rgb *= 1.0 - 0.45 * fine * vwIn(abs(q.x - 0.012) - 0.003, aa) * step(q.y, shY - dip) * step(hemY, q.y) * (1.0 - k.skirt);
    for (int i = 0; i < 2; i++) vwPut(o, k.coat * 0.45, length(q - vec2(-0.018, shY - dip - 0.06 - 0.12 * float(i))) - 0.011 + (1.0 - fine) * 0.03, aa);
  } else if (back > 0.5) {
    o.rgb *= 1.0 - 0.3 * fine * vwIn(abs(q.x) - 0.003, aa) * step(hemY, q.y) * step(q.y, shY - 0.08);
  }
  // neck and head
  vec3 skin = k.skin;
  vwPut(o, skin * 0.66, vwBox(q - vec2(hc.x * 0.4, shY + 0.03), vec2(0.045, 0.06), 0.02), aa);
  if (k.neckwear == 1.0) {
    vwPut(o, k.acc * (0.8 + 0.25 * cos(q.x * 26.0)) * vwRound(q.x / 0.1), vwBox(q - vec2(hc.x * 0.4, shY + 0.012), vec2(0.098, 0.04), 0.035), aa);
    if (back < 0.5) vwPut(o, k.acc * (0.78 + 0.16 * step(0.5, fract(q.y * 17.0))), vwBox(q - vec2(0.05, shY - 0.12), vec2(0.029, 0.12), 0.01), aa);
  }
  vec2 f = (q - hc) / k.hr;                                  // the head, in head radii
  float ha = aa / k.hr;
  if (back < 0.5) {
    vwPut(o, skin * 0.8, min(length(f - vec2(-0.93, -0.08)), length(f - vec2(0.93, -0.08))) - 0.17 + 2.0 * step(4.5, k.style) * step(k.style, 5.5), ha);
    float face = length(vec2(f.x / (0.9 - 0.13 * smoothstep(0.1, -1.0, f.y)), f.y)) - 1.0;
    vec3 fc = skin * (0.72 + 0.36 * sqrt(max(0.0, 1.0 - f.x * f.x * 0.9)) - 0.09 * f.x) * (0.92 + 0.1 * f.y);
    fc += vec3(0.16, 0.03, 0.02) * exp(-dot(vec2(abs(f.x) - 0.48, f.y + 0.3), vec2(abs(f.x) - 0.48, f.y + 0.3)) * 22.0) * dot(skin, vec3(0.4));
    if (k.beard > 0.5) {
      float bd = max(face, max(f.y + 0.12 + 0.42 * smoothstep(0.72, 0.2, abs(f.x)), -(length((f - vec2(0.0, -0.43)) / vec2(0.26, 0.09)) - 1.0) * 0.1));
      fc = mix(fc, k.style == 3.0 ? vec3(0.5, 0.48, 0.45) : k.hair * 1.25, vwIn(bd, ha * 1.5) * 0.9);
    }
    if (fine > 0.0) {
      // eyes that blink, brows, the side of a nose, a mouth
      vec2 e = vec2(abs(f.x) - 0.36, f.y + 0.02);
      float lid = 1.0 - 0.9 * smoothstep(0.965, 0.985, fract(u_time * 0.21 + seed * 0.37));
      float look = clamp(nod * 6.0, -0.05, 0.05);
      fc = mix(fc, vec3(0.93, 0.91, 0.88), vwIn((length(e / vec2(0.17, 0.105 * lid + 0.012)) - 1.0) * 0.1, ha) * 0.85 * fine);
      fc = mix(fc, vec3(0.07, 0.045, 0.04), vwIn((length((vec2(f.x > 0.0 ? f.x - 0.36 : f.x + 0.36, e.y) - vec2(look, 0.0)) / vec2(0.088, 0.1 * lid + 0.012)) - 1.0) * 0.09, ha) * fine);
      fc = mix(fc, k.style == 5.0 ? vec3(0.1, 0.07, 0.06) : k.style == 3.0 ? vec3(0.2, 0.16, 0.13) : k.hair * 0.8, vwIn(vwSeg(vec2(abs(f.x), f.y), vec2(0.22, 0.245), vec2(0.5, 0.2)) - 0.03, ha) * 0.8 * fine);
      fc *= 1.0 - 0.24 * fine * vwIn(vwSeg(f, vec2(0.05, 0.0), vec2(0.1, -0.24)) - 0.03, ha * 1.5);
      fc = mix(fc, skin * vec3(0.62, 0.36, 0.34), vwIn(vwSeg(vec2(abs(f.x), f.y), vec2(0.0, -0.49), vec2(0.23, -0.425)) - 0.035, ha) * 0.85 * fine);
      if (k.glasses > 0.5) {
        float rim = min(abs(vwBox(e, vec2(0.23, 0.19), 0.1)), vwSeg(vec2(abs(f.x), f.y), vec2(0.0, 0.02), vec2(0.13, 0.02)));
        fc = mix(fc, vec3(0.08, 0.07, 0.08), vwIn(rim - 0.028, ha) * 0.9 * fine);
        fc += vec3(0.5, 0.55, 0.6) * 0.3 * fine * vwIn(vwBox(e, vec2(0.21, 0.17), 0.1), ha) * smoothstep(0.03, 0.0, abs(f.x * 0.6 - f.y * 0.5 + 0.1));
      }
    }
    vwPut(o, fc, face, ha);
  } else {
    vwPut(o, skin * 0.75, length(f / vec2(0.9, 1.0)) - 1.0, ha);
  }
  // hair, hats and scarves
  float hd = 9.0;
  float top = length(f - vec2(0.0, 0.06)) - 1.06;
  vec3 hcl = k.hair * (0.75 + 0.5 * smoothstep(-0.2, 1.0, f.y - 0.35 * f.x));
  hcl += k.hair * 0.5 * exp(-pow((length(f - vec2(-0.12, 0.1)) - 0.82) / 0.09, 2.0)) * smoothstep(0.1, 0.8, f.y);
  float line = 0.42 - 0.22 * f.x * f.x + 0.1 * f.x;            // the hairline, parted a little to one side
  if (back > 0.5 && k.style != 3.0) line = -0.55;
  if (k.style == 0.0) hd = max(top, max(line - f.y, -9.0));
  else if (k.style == 1.0) hd = min(max(top - 0.05, line - f.y), max(top - 0.1, 0.72 - abs(f.x) - (back > 0.5 ? 2.0 : 0.0)));
  else if (k.style == 2.0) hd = min(max(top, line + 0.06 - f.y), length(f - vec2(0.0, 1.22)) - 0.36);
  else if (k.style == 4.0) { hd = max(top + 0.05, line + 0.12 - f.y); hcl = mix(hcl, skin * 0.6, 0.35); }
  else if (k.style == 5.0) {
    hd = max(length(f - vec2(0.0, -0.02)) - 1.17, back > 0.5 ? -9.0 : -(length((f - vec2(0.0, -0.08)) / vec2(0.76, 0.9)) - 1.0));
    hd = min(hd, max(vwBox(f - vec2(0.0, -1.2), vec2(0.86, 0.46), 0.3), back > 0.5 ? -9.0 : -(length((f - vec2(0.0, -0.08)) / vec2(0.76, 0.9)) - 1.0)));
    hcl = k.hair * vwRound(f.x / 1.2) * (0.94 + 0.12 * sin(f.x * 7.0 + f.y * 9.0));
  } else if (k.style == 6.0) hd = max(length(f - vec2(0.0, 0.32)) - 1.2 + 0.07 * sin(atan(f.y - 0.3, f.x) * 13.0), back > 0.5 ? -9.0 : line - 0.02 - f.y + 0.6 * smoothstep(0.78, 0.95, abs(f.x)) * -1.0);
  if (k.style == 3.0) {
    // a felt hat, its brim shading the brow
    if (back < 0.5) o.rgb *= 1.0 - 0.35 * vwIn(length(f / vec2(0.9, 1.0)) - 1.0, ha) * smoothstep(0.1, 0.42, f.y);
    vwPut(o, k.hair * vwRound(f.x / 0.9) * (1.0 + 0.2 * f.y), max(vwBox(f - vec2(0.0, 0.86), vec2(0.84 - 0.12 * smoothstep(0.6, 1.3, f.y), 0.46), 0.2), -(length(f - vec2(0.0, 1.62)) - 0.36)), ha);
    vwPut(o, k.acc * 0.55, vwBox(f - vec2(0.0, 0.6), vec2(0.86, 0.11), 0.02), ha);
    vwPut(o, k.hair * (0.8 + 0.35 * smoothstep(0.4, 0.5, f.y)), vwEll(f - vec2(0.0, 0.44), vec2(1.5, 0.13)), ha);
  } else vwPut(o, hcl, hd, ha);
  // sleeves and hands, over the coat, each edged with its own shade so it reads apart from it
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    float swing = stride * sin(walk + (s > 0.0 ? PI : 0.0)) * 0.05;
    vec2 a = vec2(s * (k.sh - 0.045), shY - 0.1), b, c;
    if (pose > 1.5 && pose < 2.5 && s > 0.0) { b = vec2(k.sh + 0.1, shY - 0.16); c = vec2(k.sh + 0.1 + 0.03 * nod, shY + 0.2); }
    else if (pose < 0.5) { b = vec2(s * (k.sh + 0.012), shY - 0.31); c = vec2(s * 0.085, shY - 0.37); }
    else if (pose > 2.5) { b = vec2(s * (k.sh + 0.03), shY - 0.26); c = vec2(s * 0.1, shY - 0.14); }
    else { b = vec2(s * (k.sh + 0.018), shY - 0.32 + swing * 0.3); c = vec2(s * (k.sh + 0.012), shY - 0.56 + swing); }
    if (back > 0.5 && pose != 1.0 && pose != 2.0) c = mix(b, c, 0.35);
    float r = 0.048 - 0.008 * k.skirt;
    float d = min(vwSeg(q, a, b), vwSeg(q, b, c)) - r;
    vec2 hand = c + normalize(c - b) * 0.042;
    vwPut(o, skin * 0.92 * vwRound((q.x - hand.x) / 0.04), length(q - hand) - 0.036, aa);
    vwPut(o, k.coat * (0.56 + 0.5 * smoothstep(0.004, -0.034, d)) * (0.98 - 0.1 * s), d, aa);
  }
  return o;
}
`;

/** The visitors: a cellist, a wedding, a team, a child at the glass, a pigeon; after hours a polisher and the guard. */
export const VW_VISITORS = `
uniform vec4 u_evE;      // the visitor on now (visuals/sceneEvents.ts): kind (0 none), seconds in, seed, opacity
const float VV_IN = 11.0;  // seconds from the door to the place they stop

// The way in from the door and back out again: xy = where on the floor, z = the step's phase (0 standing), w = 1 walking off.
vec4 vvWay(float t, float out0, vec2 door, vec2 bend, vec2 at) {
  float u = t < out0 ? clamp(t / VV_IN, 0.0, 1.0) : 1.0 - clamp((t - out0) / VV_IN, 0.0, 1.0);
  u = mix(u, u * u * (3.0 - 2.0 * u), 0.7);
  float l1 = length(bend - door), l2 = length(at - bend), s = u * (l1 + l2);
  vec2 p = s < l1 ? mix(door, bend, s / l1) : mix(bend, at, (s - l1) / l2);
  float going = t > out0 ? 1.0 : 0.0;
  return vec4(p, u > 0.002 && u < 0.998 ? t * 6.6 + 0.01 : 0.0, going);
}
float vvIn(float t, float a, float b) { return smoothstep(a, b, t); }
VwLook vvLook(vec3 coat, vec3 legs, float skin, vec3 hair, float style, float skirt, float sh, float neck) {
  VwLook k;
  k.coat = coat; k.legs = legs; k.skin = vwSkin(skin); k.hair = hair; k.acc = vec3(0.68, 0.16, 0.14);
  k.style = style; k.skirt = skirt; k.hem = skirt > 0.5 ? 0.1 : 0.45; k.sh = sh; k.hr = 0.108; k.neckwear = neck; k.glasses = 0.0; k.beard = 0.0;
  return k;
}
// what is laid on the picture: light it, and fade its mirror image in the floor
void vvLay(inout vec3 col, inout float cov, vec4 o, vec3 L, float mirror, float a) {
  float k = o.a * a * mirror;
  col = mix(col, o.rgb * L, k);
  if (mirror > 0.99) cov = max(cov, k);
}

// How far off the visitors on now stand (m): the queue is drawn far to near, and they are drawn at their place in it.
float vvDepth(float ev, float t, float lay, vec2 door) {
  if (ev < 1.5) return vvWay(t, 48.0, door, vec2(0.0, 9.35), mix(vec2(-1.05, 6.9), vec2(-1.75, 7.0), lay)).y;
  if (ev < 2.5) return vvWay(t, 47.0, door, vec2(0.0, 9.35), mix(vec2(-1.05, 6.9), vec2(-1.75, 7.0), lay)).y;
  if (ev < 3.5) return 9.3;
  if (ev < 4.5) return 1.0;          // the child is nearer than anyone: drawn after the queue
  if (ev < 5.5) return 5.72;
  if (ev < 6.5) return 6.2;
  return 8.9;
}

void vvCello(inout vec3 col, inout float cov, vec2 r, float cam, float pm, float t, float a, vec2 door, float lay, float low) {
  vec4 w = vvWay(t, 48.0, door, vec2(0.0, 9.35), mix(vec2(-1.05, 6.9), vec2(-1.75, 7.0), lay));
  vec2 m = vec2(r.x * w.y + cam - w.x, r.y * w.y + VW_EYE);
  if (abs(m.x) > 0.95 || m.y > 2.2 || m.y < -0.9 || (low > 0.5 && m.y < 0.0)) return;
  float mir = m.y < 0.0 ? 0.2 * exp(m.y * 2.2) : 1.0;
  m.y = abs(m.y);
  float aa = pm * w.y * (mir < 1.0 ? 4.0 : 1.0);
  a *= smoothstep(0.0, 1.0, t) * smoothstep(48.0 + VV_IN, 47.0 + VV_IN, t);
  vec3 L = vwLight(w.x, w.y);
  float set = vvIn(t, 12.0, 14.0) * (1.0 - vvIn(t, 45.5, 47.5));     // the case comes off the back and stands beside them
  vec4 o = vec4(0.0);
  vec4 me = vwFolk(m, 1.66, vvLook(vec3(0.1, 0.1, 0.13), vec3(0.1, 0.1, 0.13), 0.3, vec3(0.3, 0.13, 0.06), 6.0, 0.0, 0.21, 0.0), w.z, w.w, 0.0, 1.0, 3.0, aa);
  // the case: a body with a waist, a long neck, latches and a travel sticker or two
  vec2 c = m - mix(vec2(0.0, 0.34), vec2(0.51, 0.03), set);
  c.x += mix(0.0, 0.05, set) * (c.y - 0.6);
  // two bouts joined by a waist, and a short neck with a rounded top
  float y = c.y;
  float wd = mix(0.29, 0.195, smoothstep(0.32, 0.62, y));
  wd = mix(wd, 0.228, smoothstep(0.62, 0.84, y));
  wd = mix(wd, 0.098, smoothstep(0.86, 1.1, y));
  float cs = y < 0.3 ? length(c - vec2(0.0, 0.3)) - 0.29 : y > 1.3 ? vwBox(c - vec2(0.0, 1.2), vec2(0.098, 0.22), 0.07) : (abs(c.x) - wd) * 0.85;
  vec3 cc = vec3(0.42, 0.06, 0.075) * (0.62 + 0.5 * smoothstep(0.0, -0.12, cs) - 0.5 * c.x);
  cc += vec3(0.9, 0.7, 0.6) * 0.3 * exp(-pow((c.x + 0.13 + 0.05 * sin(c.y * 5.0)) / 0.028, 2.0)) * smoothstep(0.0, -0.06, cs);
  cc = mix(cc, vec3(0.16, 0.03, 0.03), vwIn(abs(cs + 0.022) - 0.006, aa));
  cc = mix(cc, vec3(0.78, 0.62, 0.3), vwIn(vwBox(vec2(c.x - wd + 0.02, abs(c.y - 0.6) - 0.3), vec2(0.03, 0.02), 0.005), aa));
  cc = mix(cc, vec3(0.86, 0.82, 0.68), vwIn(length(c - vec2(-0.1, 0.24)) - 0.062, aa));
  cc = mix(cc, vec3(0.15, 0.4, 0.5), vwIn(length(c - vec2(-0.1, 0.24)) - 0.04, aa));
  cc = mix(cc, vec3(0.88, 0.66, 0.2), vwIn(vwBox(rot2(0.3) * (c - vec2(0.08, 0.42)), vec2(0.062, 0.034), 0.008), aa));
  // and it has a ticket of its own
  float tk = vwBox(rot2(-0.12) * (c - vec2(0.0, 0.93)), vec2(0.05, 0.068), 0.005);
  if (set > 0.98) cc = mix(cc, vec3(0.95, 0.94, 0.9) * (1.0 - 0.6 * vwIn(abs(c.y - 0.93) - 0.012, aa) * step(abs(c.x), 0.03)), vwIn(tk, aa));
  float front = max(set, w.w);                                          // on the back: behind them coming in, in front of them going out
  if (front < 0.5) { vwPut(o, cc, cs, aa); o.rgb = mix(o.rgb, me.rgb, me.a); o.a = max(o.a, me.a); }
  else { o = me; vwPut(o, cc, cs, aa); }
  vvLay(col, cov, o, L, mir, a);
}

void vvWedding(inout vec3 col, inout float cov, vec2 r, float cam, float pm, float t, float a, vec2 door, float lay, float low) {
  vec4 w = vvWay(t, 47.0, door, vec2(0.0, 9.35), mix(vec2(-1.05, 6.9), vec2(-1.75, 7.0), lay));
  vec2 m = vec2(r.x * w.y + cam - w.x, r.y * w.y + VW_EYE);
  if (abs(m.x) > 1.15 || m.y > 2.7 || m.y < -0.9 || (low > 0.5 && m.y < 0.0)) return;
  float mir = m.y < 0.0 ? 0.2 * exp(m.y * 2.2) : 1.0;
  m.y = abs(m.y);
  float aa = pm * w.y * (mir < 1.0 ? 4.0 : 1.0);
  a *= smoothstep(0.0, 1.0, t) * smoothstep(47.0 + VV_IN, 46.0 + VV_IN, t);
  vec3 L = vwLight(w.x, w.y);
  float lean = 0.02 * sin(t * 0.9) * (w.z == 0.0 ? 1.0 : 0.0);
  VwLook g = vvLook(vec3(0.09, 0.1, 0.15), vec3(0.09, 0.1, 0.14), 0.5, vec3(0.05, 0.04, 0.04), 4.0, 0.0, 0.225, 2.0);
  g.acc = vec3(0.75, 0.6, 0.55);
  VwLook b = vvLook(vec3(1.02, 1.0, 0.96), vec3(0.9), 0.3, vec3(0.12, 0.06, 0.04), 2.0, 1.0, 0.18, 3.0);
  vec2 qg = m - vec2(0.27, 0.0), qb = m - vec2(-0.27, 0.0);
  vec4 o = vwFolk(qg, 1.76, g, w.z, w.w, -lean, 1.0, 5.0, aa);
  vwPut(o, vec3(0.8, 0.2, 0.24), length(qg - vec2(-0.105, 1.3)) - 0.024 + w.w, aa);   // a buttonhole
  // the veil, then the gown spreading to the floor
  float veil = max(length(vec2(qb.x, max(0.0, abs(qb.y - 1.17) - 0.42))) - 0.21 - 0.05 * smoothstep(1.5, 0.8, qb.y), 0.7 - qb.y);
  vec4 ve = vec4(vec3(0.95, 0.96, 1.0) * (0.86 + 0.12 * sin(qb.x * 40.0)), vwIn(veil, aa) * 0.62);
  if (w.w < 0.5) { o.rgb = mix(o.rgb, ve.rgb, ve.a); o.a = max(o.a, ve.a); }
  float gw = 0.15 + 0.29 * pow(clamp(1.0 - qb.y / 0.95, 0.0, 1.0), 1.35) + 0.012 * sin(t * 6.6) * step(0.001, w.z);
  vwPut(o, vec3(1.02, 1.0, 0.96) * vwRound(qb.x / gw) * (0.9 + 0.1 * cos(qb.x / gw * 13.0)), max(abs(qb.x) - gw, max(qb.y - 0.95, 0.01 - qb.y)), aa);
  vec4 br = vwFolk(qb, 1.62, b, 0.0, w.w, lean, 0.0, 7.0, aa);
  br.a *= smoothstep(0.55, 0.75, qb.y);
  o.rgb = mix(o.rgb, br.rgb, br.a); o.a = max(o.a, br.a);
  if (w.w > 0.5) { o.rgb = mix(o.rgb, ve.rgb, ve.a); o.a = max(o.a, ve.a); }
  else {
    // the bouquet
    vec2 bq = qb - vec2(0.0, 0.9);
    vwPut(o, vec3(0.18, 0.36, 0.2), max(length(bq) - 0.125, -9.0), aa);
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      vec2 fp = i == 6 ? vec2(0.0) : 0.075 * vec2(cos(fi * 1.047), sin(fi * 1.047));
      float fd = length(bq - fp) - 0.041;
      vwPut(o, (mod(fi, 3.0) < 0.5 ? vec3(0.86, 0.25, 0.3) : mod(fi, 3.0) < 1.5 ? vec3(0.98, 0.76, 0.72) : vec3(0.97, 0.93, 0.85)) * (0.7 + 0.35 * smoothstep(0.0, -0.03, fd)), fd, aa);
    }
  }
  vvLay(col, cov, o, L, mir, a);
  // rice paper in the air: somebody brought confetti, and somebody else will sweep it up
  float ct = t - 14.0;
  if (ct > 0.0 && ct < 15.0 && mir > 0.99) {
    for (int i = 0; i < 26; i++) {
      float fi = float(i), h1 = hash11(fi * 3.7 + 0.4), h2 = hash11(fi * 5.9 + 1.2);
      float s = ct - h2 * 6.0;
      if (s < 0.0) continue;
      float y = 1.55 + 0.75 * min(1.0, s * 3.0) * (0.5 + 0.5 * h1) - 0.33 * s;
      vec2 at = vec2((h1 - 0.5) * 1.9 + 0.08 * sin(s * 2.4 + fi), max(y, 0.0));
      float tw = abs(cos(s * 4.0 * (0.6 + h2) + fi));
      vec3 cc = i % 4 == 0 ? vec3(0.95, 0.72, 0.25) : i % 4 == 1 ? vec3(0.9, 0.35, 0.4) : i % 4 == 2 ? vec3(0.35, 0.7, 0.75) : vec3(0.97, 0.95, 0.9);
      col = mix(col, cc * L * (0.7 + 0.5 * tw), vwIn(vwBox(m - at, vec2(0.022, 0.006 + 0.016 * tw), 0.0), aa) * a * smoothstep(15.0, 12.0, ct));
    }
  }
}

// A football team, five abreast for the photograph under the number display.
void vvTeam(inout vec3 col, inout float cov, vec2 r, float cam, float pm, float t, float a, vec2 door, float lay, float low) {
  const float Z = 9.3;
  vec2 m0 = vec2(r.x * Z + cam, r.y * Z + VW_EYE);
  if (m0.y > 2.1 || m0.y < -0.8 || (low > 0.5 && m0.y < 0.0)) return;
  float mir = m0.y < 0.0 ? 0.2 * exp(m0.y * 2.2) : 1.0;
  m0.y = abs(m0.y);
  float aa = pm * Z * (mir < 1.0 ? 4.0 : 1.0);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float home = mix(-0.75, 0.16, lay) + fi * 0.45;
    float away = door.x + 0.15;
    float len = (away - home) / 0.95;
    float t0 = 0.6 + fi * 1.0, t1 = 46.0 + (4.0 - fi) * 0.9;
    float u = t < t1 ? clamp((t - t0) / len, 0.0, 1.0) : 1.0 - clamp((t - t1) / len, 0.0, 1.0);
    float x = mix(away, home, u);
    vec2 m = vec2(m0.x - x, m0.y);
    if (u <= 0.0 || abs(m.x) > 0.5) continue;
    float walk = u < 1.0 ? t * 7.0 + fi : 0.0;
    vec3 kit = mod(floor(m.x / 0.075 + 0.5), 2.0) < 0.5 ? vec3(0.86, 0.68, 0.2) : vec3(0.1, 0.32, 0.28);
    if (i == 0) kit = vec3(0.82, 0.38, 0.16);                          // the goalkeeper
    VwLook k = vvLook(kit, vec3(0.93, 0.92, 0.88), hash11(fi * 2.3 + 0.7), hash11(fi + 4.0) > 0.4 ? vec3(0.06, 0.05, 0.05) : vec3(0.36, 0.2, 0.1), i == 1 ? 6.0 : i == 3 ? 2.0 : i == 4 ? 4.0 : 0.0, 0.0, 0.215, 3.0);
    float cheer = u >= 1.0 && t > 21.0 && t < 27.0 && i != 0 ? 2.0 : i == 0 ? 0.0 : 1.0;
    vec4 o = vwFolk(m, 1.62 + 0.13 * hash11(fi * 4.1 + 2.0), k, walk, 0.0, 0.0, cheer, fi + 11.0, aa);
    vwPut(o, vec3(0.1, 0.32, 0.28), max(vwBox(vec2(abs(m.x) - 0.085, m.y - 0.19), vec2(0.055, 0.12), 0.02), -9.0), aa); // socks
    if (i == 0) {
      // the ball, under the goalkeeper's hands
      vec2 b = m - vec2(0.0, 0.99);
      float bd = length(b) - 0.115;
      vec3 bc = vec3(0.95, 0.94, 0.9) * vwRound(b.x / 0.115);
      vec2 bp = rot2(0.4) * b;
      bc = mix(bc, vec3(0.08), vwIn(min(length(bp) - 0.036, length(vec2(abs(bp.x) - 0.09, abs(bp.y) - 0.05)) - 0.028), aa));
      vwPut(o, bc, bd, aa);
    }
    vvLay(col, cov, o, vwLight(x, Z), mir, a * smoothstep(0.0, 0.06, u));
  }
}

// A child on tiptoe at the glass with a drawing for the officer. P: x in screen heights from where they stand, y up from the sill.
void vvChild(inout vec3 col, vec2 P, float px, float t, float a) {
  float up = vvIn(t, 0.5, 2.2) * (1.0 - vvIn(t, 45.0, 47.0));
  float show = vvIn(t, 7.0, 9.0) * (1.0 - vvIn(t, 40.0, 42.0));
  const float SC = 0.5;                                                   // screen heights per metre, this close
  vec2 m = P / SC - vec2(0.0, 0.13);
  if (abs(m.x) > 0.42 || m.y > 0.7) return;
  float aa = px / SC;
  m.y += (1.0 - up) * 0.5 - 0.012 * sin(t * 1.7) * up;
  vec3 L = vwLight(0.4, 3.0);
  VwLook k = vvLook(vec3(0.86, 0.6, 0.14), vec3(0.2), 0.3, vec3(0.11, 0.06, 0.045), 1.0, 0.0, 0.15, 3.0);
  k.hr = 0.112; k.hem = 0.2;
  float tilt = 0.012 * sin(t * 0.8);
  vec4 o = vwFolk(m + vec2(0.0, 0.62), 1.0, k, 0.0, 0.0, tilt, 1.0, 2.0, aa);
  vec2 f = (m + vec2(0.0, 0.62) - vec2(tilt * 0.3, 1.0 - 0.112 - 0.02)) / 0.112;
  vwPut(o, vec3(0.86, 0.22, 0.2), min(length((vec2(abs(f.x - 0.62) - 0.22, f.y - 0.86)) / vec2(1.0, 0.8)) - 0.2, length(f - vec2(0.62, 0.86)) - 0.1) * 0.112, aa); // a bow
  o.rgb = mix(o.rgb, vec3(0.35, 0.12, 0.1), vwIn((length((f - vec2(0.0, -0.47)) / vec2(0.2, 0.1)) - 1.0) * 0.01, aa) * step(-0.47, -f.y) * show);   // a proud grin
  col = mix(col, o.rgb * L, o.a * a);
  // the drawing, pressed flat to the glass
  vec2 d = rot2(0.07) * (m - vec2(-0.02, mix(-0.4, 0.05, show)));
  vec2 half_ = vec2(0.21, 0.15);
  float sheet = vwBox(d, half_, 0.004);
  col = mix(col, col * 0.7, a * show * smoothstep(0.03, 0.0, vwBox(d - vec2(0.012, -0.014), half_, 0.01)) * step(0.0, sheet));
  if (sheet < aa * 2.0) {
    float wob = (noiset(d * 60.0, ivec2(3, 8)) - 0.5) * 0.006;
    vec3 c = vec3(0.96, 0.95, 0.9);
    float cr = 0.72 + 0.28 * smoothstep(0.25, 0.6, noiset(d * vec2(150.0, 60.0), ivec2(12, 5)));   // wax on paper
    c = mix(c, vec3(0.45, 0.72, 0.36), vwIn(d.y + 0.095 + 0.012 * sin(d.x * 30.0) + wob, aa) * cr);
    c = mix(c, vec3(0.98, 0.78, 0.15), vwIn(length(d - vec2(-0.155, 0.095)) - 0.032 + wob, aa) * cr);
    float ray = abs(fract(atan(d.y - 0.095, d.x + 0.155) / TAU * 9.0) - 0.5);
    c = mix(c, vec3(0.98, 0.78, 0.15), smoothstep(0.36, 0.42, ray) * step(0.04, length(d - vec2(-0.155, 0.095))) * step(length(d - vec2(-0.155, 0.095)), 0.062) * cr);
    // the chancery, with its flag
    c = mix(c, vec3(0.88, 0.5, 0.38), vwIn(vwBox(d - vec2(-0.05, -0.04), vec2(0.062, 0.058), 0.0) + wob, aa) * cr);
    c = mix(c, vec3(0.62, 0.22, 0.2), vwIn(max(abs(d.x + 0.05) - (0.075 - (d.y - 0.018) * 1.6), max(0.018 - d.y, d.y - 0.06)) + wob, aa) * cr);
    c = mix(c, vec3(0.3, 0.5, 0.75), vwIn(vwBox(vec2(abs(d.x + 0.05) - 0.032, d.y + 0.022), vec2(0.012, 0.013), 0.0) + wob, aa) * cr);
    c = mix(c, vec3(0.35, 0.25, 0.2), vwIn(vwSeg(d, vec2(-0.05, 0.05), vec2(-0.05, 0.118)) - 0.003, aa));
    c = mix(c, vec3(0.2, 0.55, 0.55), vwIn(vwBox(d - vec2(-0.027, 0.104), vec2(0.022, 0.013), 0.0) + wob, aa) * cr);
    // a small person, and a tall one holding an enormous cup of coffee
    for (int i = 0; i < 2; i++) {
      vec2 g = d - (i == 0 ? vec2(0.05, -0.1) : vec2(0.108, -0.1));
      float s = i == 0 ? 0.7 : 1.15;
      g /= s;
      float ink = min(abs(length(g - vec2(0.0, 0.098)) - 0.018), min(vwSeg(g, vec2(0.0, 0.08), vec2(0.0, 0.032)), min(vwSeg(vec2(abs(g.x), g.y), vec2(0.0, 0.032), vec2(0.016, 0.0)), vwSeg(vec2(abs(g.x), g.y), vec2(0.0, 0.066), vec2(0.024, 0.056)))));
      c = mix(c, i == 0 ? vec3(0.8, 0.25, 0.4) : vec3(0.2, 0.3, 0.6), vwIn(ink * s - 0.0032, aa) * cr);
    }
    float mug = min(vwBox(d - vec2(0.158, -0.03), vec2(0.022, 0.028), 0.003), abs(length(d - vec2(0.186, -0.03)) - 0.014) - 0.003);
    c = mix(c, vec3(0.25, 0.5, 0.45), vwIn(mug + wob, aa) * cr);
    c = mix(c, vec3(0.6), vwIn(abs(d.x - 0.158 - 0.006 * sin(d.y * 120.0)) - 0.002, aa) * step(0.006, d.y) * step(d.y, 0.05));
    col = mix(col, c * (L * 0.85 + 0.06), vwIn(sheet, aa) * a * show);
  }
  // the fingers holding it, and two hands on the sill before that
  vec2 hp = vec2(abs(m.x) - 0.2, m.y - mix(0.015, 0.05, show));
  float fing = 9.0;
  for (int i = 0; i < 4; i++) fing = min(fing, vwSeg(hp, vec2(-0.012, -0.024 + float(i) * 0.015), vec2(0.03, -0.028 + float(i) * 0.015)) - 0.0085);
  col = mix(col, k.skin * L * (0.75 + 0.3 * smoothstep(0.0, -0.008, fing)), vwIn(fing, aa) * a * up);
}

// A pigeon: walks in, stops at the yellow line as the sign asks, waits, and flies out when nobody calls it.
void vvPigeon(inout vec3 col, inout float cov, vec2 r, float cam, float pm, float t, float a, float lay, float low) {
  const float Z = 5.72;
  float stopX = mix(0.45, 0.75, lay), from = mix(1.9, 4.9, lay);
  float w = clamp((t - 0.5) / 15.0, 0.0, 1.0);
  float fly = max(0.0, t - 40.0);
  vec2 at = vec2(mix(from, stopX, w) + fly * fly * 0.5 + fly * 0.3, fly * fly * 0.42);
  vec2 m = vec2(r.x * Z + cam, r.y * Z + VW_EYE) - vec2(at.x, 0.0);
  if (low > 0.5 && m.y < 0.0) return;
  float mir = m.y < 0.0 ? 0.22 * exp(m.y * 3.0) : 1.0;
  m.y = abs(m.y) - at.y;
  if (abs(m.x) > 0.55 || m.y > 0.75 || m.y < -0.35) return;
  float aa = pm * Z * (mir < 1.0 ? 3.0 : 1.0);
  m /= 1.45; aa /= 1.45;                                                  // a well-fed pigeon
  bool air = fly > 0.0;
  float going = w > 0.0 && w < 1.0 ? 1.0 : 0.0;
  float face = air ? -1.0 : 1.0;
  vec2 q = vec2(m.x * -face, m.y);                                          // it looks toward +x here
  float ph = t * 2.4;
  float bob = going * (fract(ph) < 0.55 ? 0.035 * (fract(ph) / 0.55) : 0.035 * (1.0 - (fract(ph) - 0.55) / 0.45)) - 0.0175 * going;
  float peek = (1.0 - going) * (air ? 0.0 : 1.0) * smoothstep(0.3, 0.9, sin(t * 1.3)) * 0.02;     // looks up at the number
  vec2 hd = vec2(0.115 + bob, 0.275 + peek);
  vec4 o = vec4(0.0);
  vec3 grey = vec3(0.45, 0.48, 0.56);
  if (!air) for (int i = 0; i < 2; i++) {
    float s = going * sin(ph * PI + float(i) * PI) * 0.03;
    vec2 ft = vec2(0.0 + s + float(i) * 0.012, 0.0);
    vwPut(o, vec3(0.82, 0.36, 0.3), min(vwSeg(q, vec2(0.005, 0.09), ft + vec2(0.0, 0.008)), vwSeg(q, ft + vec2(-0.015, 0.006), ft + vec2(0.032, 0.006))) - 0.006, aa);
  }
  vwPut(o, grey * 0.62, max(vwSeg(q, vec2(-0.1, 0.13), vec2(-0.225, 0.085)) - 0.026, -9.0), aa);   // tail
  vec2 b = rot2(-0.25) * (q - vec2(0.0, 0.155));
  float bd = vwEll(b, vec2(0.135, 0.078));
  vwPut(o, grey * (0.78 + 0.35 * smoothstep(-0.06, 0.07, b.y)), bd, aa);
  float neck = vwSeg(q, vec2(0.07, 0.19), hd - vec2(0.012, 0.02)) - 0.04;
  vwPut(o, mix(vec3(0.16, 0.42, 0.36), vec3(0.42, 0.22, 0.46), smoothstep(0.19, 0.24, q.y + 0.2 * q.x)) * (0.8 + 0.5 * smoothstep(0.0, -0.03, neck)), neck, aa);
  vwPut(o, grey * 0.85, length(q - hd) - 0.041, aa);
  vwPut(o, vec3(0.2, 0.19, 0.2), vwSeg(q, hd + vec2(0.035, -0.004), hd + vec2(0.066, -0.014)) - 0.008, aa);
  vwPut(o, vec3(0.95, 0.5, 0.15), length(q - hd - vec2(0.012, 0.008)) - 0.011, aa);
  vwPut(o, vec3(0.03), length(q - hd - vec2(0.012, 0.008)) - 0.005, aa);
  if (air) {
    float fl = sin(fly * 26.0);
    vec2 tip = vec2(-0.12, 0.17 + 0.2 * fl);
    vwPut(o, grey * 1.05, vwSeg(q, vec2(0.02, 0.18), tip) - 0.045 * (1.0 - 0.5 * clamp(length(q - vec2(0.02, 0.18)) / 0.3, 0.0, 1.0)), aa);
  } else {
    float wg = vwEll(rot2(-0.32) * (q - vec2(-0.035, 0.16)), vec2(0.115, 0.046));
    vwPut(o, grey * 1.18, wg, aa);
    vec2 bars = rot2(-0.95) * (q - vec2(-0.07, 0.14));
    o.rgb = mix(o.rgb, vec3(0.12, 0.13, 0.16), vwIn(max(wg, abs(abs(bars.y) - 0.02) - 0.008), aa));
  }
  vvLay(col, cov, o, vwLight(at.x, Z), mir, a * smoothstep(0.0, 1.0, t) * (1.0 - smoothstep(1.6, 2.3, fly)));
}

// After hours: the floor polisher and the one who drives it. X position on the floor over time.
float vvPolishX(float t, float lay) {
  float w = mix(1.7, 4.6, lay);
  float u = clamp((t - 1.0) / 60.0, 0.0, 1.0);
  return mix(w + 1.6, -w - 1.6, u) + 0.12 * sin(t * 0.9);
}
void vvPolisher(inout vec3 col, inout float cov, vec2 r, float cam, float pm, float t, float a, float lay, float low) {
  const float Z = 6.2;
  float x = vvPolishX(t, lay), sw = 0.16 * sin(t * 1.5);
  vec2 m = vec2(r.x * Z + cam - x, r.y * Z + VW_EYE);
  if (abs(m.x) > 1.3 || m.y > 1.95 || m.y < -0.9 || (low > 0.5 && m.y < 0.0)) return;
  float mir = m.y < 0.0 ? 0.3 * exp(m.y * 1.8) : 1.0;
  m.y = abs(m.y);
  float aa = pm * Z * (mir < 1.0 ? 3.0 : 1.0);
  VwLook k = vvLook(vec3(0.16, 0.36, 0.44), vec3(0.14, 0.2, 0.27), 0.5, vec3(0.75, 0.5, 0.2), 4.0, 0.0, 0.22, 3.0);
  vec2 q = m - vec2(0.36, 0.0);
  vec4 o = vwFolk(q, 1.7, k, t * 3.4 + 0.01, 0.0, 0.012 * sin(t * 1.5), 0.0, 17.0, aa);
  vec2 hc = q - vec2(0.0, 1.57);
  vwPut(o, vec3(0.1, 0.1, 0.12), min(abs(length(hc) - 0.118) - 0.01 + 9.0 * step(hc.y, 0.02), length(vec2(abs(hc.x) - 0.108, hc.y + 0.01) / vec2(0.6, 1.0)) - 0.042), aa); // headphones
  // the machine: handle, motor, a skirt and the turning pad
  vec2 p = m - vec2(-0.42 + sw, 0.0);
  vwPut(o, vec3(0.5, 0.52, 0.55), vwSeg(p, vec2(0.05, 0.34), vec2(0.68 - sw, 1.02)) - 0.018, aa);
  vwPut(o, vec3(0.08), vwSeg(p, vec2(0.62 - sw, 1.0), vec2(0.8 - sw, 1.02)) - 0.024, aa);
  float mot = vwBox(p - vec2(0.0, 0.26), vec2(0.13, 0.12), 0.05);
  vwPut(o, vec3(0.74, 0.5, 0.12) * vwRound(p.x / 0.15), mot, aa);
  vwPut(o, vec3(1.0, 0.3, 0.2) * (1.2 + 0.6 * sin(t * 5.0)), length(p - vec2(0.07, 0.31)) - 0.013, aa);
  vwPut(o, vec3(0.3, 0.32, 0.35) * (0.8 + 0.3 * sin(p.x * 30.0 + t * 20.0) * step(p.y, 0.05)), vwBox(p - vec2(0.0, 0.085), vec2(0.27, 0.065), 0.03), aa);
  vec3 L = vwLight(x, Z) + vec3(0.36, 0.34, 0.3) * (0.75 + 0.25 * smoothstep(0.9, 0.0, m.y));
  vvLay(col, cov, o, L, mir, a);
}

// After hours: the guard on rounds, with a torch. aim: where on the back wall the beam points (m).
vec4 vvGuardWay(float t, vec2 door, float lay) {
  float at = mix(0.7, 1.4, lay), out0 = 38.0, w = (door.x - at) / 0.75;
  float u = t < out0 ? clamp((t - 1.0) / w, 0.0, 1.0) : 1.0 - clamp((t - out0) / w, 0.0, 1.0);
  return vec4(mix(door.x, at, u), 8.9, u > 0.0 && u < 1.0 ? t * 5.6 + 0.01 : 0.0, u);
}
vec2 vvAim(float t, float x, float lay) {
  float s = smoothstep(9.0, 12.0, t) * (1.0 - smoothstep(35.0, 38.0, t));
  vec2 roam = vec2(mix(-0.9, -2.6, lay) + mix(1.3, 3.2, lay) * sin(t * 0.36), 0.25 + 0.55 * sin(t * 0.53 + 1.0));
  return mix(vec2(x - 1.6, -1.1), roam, s);
}
void vvGuard(inout vec3 col, inout float cov, vec2 r, float cam, float pm, float t, float a, vec2 door, float lay, float low) {
  vec4 w = vvGuardWay(t, door, lay);
  vec2 m = vec2(r.x * w.y + cam - w.x, r.y * w.y + VW_EYE);
  float vis = a * smoothstep(0.0, 0.05, w.w);
  vec2 lamp = vec2(-0.14, 1.08);
  vec2 aim = vvAim(t, w.x, lay) - vec2(w.x, -VW_EYE);
  // the beam in the air
  if (m.y > 0.0) {
    vec2 d = normalize(aim - lamp), e = m - lamp;
    float al = dot(e, d), ac = abs(dot(e, vec2(-d.y, d.x)));
    if (al > 0.0) col += vec3(1.0, 0.94, 0.8) * 0.2 * vis * smoothstep(1.0, 0.0, ac / (0.03 + al * 0.17)) * exp(-al * 0.55);
  }
  if (abs(m.x) > 0.5 || m.y > 1.95 || m.y < -0.8 || (low > 0.5 && m.y < 0.0)) return;
  float mir = m.y < 0.0 ? 0.2 * exp(m.y * 2.2) : 1.0;
  m.y = abs(m.y);
  float aa = pm * w.y * (mir < 1.0 ? 4.0 : 1.0);
  VwLook k = vvLook(vec3(0.2, 0.25, 0.36), vec3(0.1, 0.12, 0.17), 0.1, vec3(0.1, 0.12, 0.18), 0.0, 0.0, 0.23, 2.0);
  k.acc = vec3(0.1);
  vec4 o = vwFolk(m, 1.74, k, w.z, 0.0, 0.0, 0.0, 23.0, aa);
  vec2 hc = m - vec2(0.0, 1.69);
  vwPut(o, vec3(0.1, 0.12, 0.18), vwBox(hc - vec2(0.0, 0.035), vec2(0.128, 0.045), 0.03), aa);          // a peaked cap
  vwPut(o, vec3(0.04), vwBox(hc - vec2(0.0, -0.02), vec2(0.1, 0.014), 0.01), aa);
  vwPut(o, vec3(0.8, 0.65, 0.3), length(hc - vec2(0.0, 0.035)) - 0.019, aa);
  vwPut(o, vec3(0.8, 0.65, 0.3), length(m - vec2(0.11, 1.3)) - 0.026, aa);
  vwPut(o, vec3(0.05), vwSeg(m, vec2(0.0, 1.05), lamp) - 0.028, aa);
  vvLay(col, cov, o, vwLight(w.x, w.y) + vec3(0.13, 0.125, 0.12), mir, vis);
  if (mir > 0.99) col += vec3(1.0, 0.95, 0.82) * vis * exp(-dot(m - lamp, m - lamp) * 500.0) * 1.3;
}

// The shadow the visitors stand in. P: a place on the floor (m).
float vvShadow(vec2 P, float lay, vec2 door) {
  float ev = u_evE.x, t = u_evE.y;
  vec2 at, rad = vec2(0.42, 0.3);
  if (ev < 2.5) {
    vec4 w = vvWay(t, ev < 1.5 ? 48.0 : 47.0, door, vec2(0.0, 9.35), mix(vec2(-1.05, 6.9), vec2(-1.75, 7.0), lay));
    at = w.xy; rad.x = ev < 1.5 ? 0.5 : 0.75;
  } else if (ev < 3.5 || (ev > 3.5 && ev < 4.5)) return 0.0;
  else if (ev < 5.5) { at = vec2(mix(mix(1.9, 4.9, lay), mix(0.45, 0.75, lay), clamp((t - 0.5) / 15.0, 0.0, 1.0)), 5.72); rad = vec2(0.24, 0.12) * step(t, 40.3); }
  else if (ev < 6.5) { at = vec2(vvPolishX(t, lay), 6.2); rad.x = 0.8; }
  else at = vvGuardWay(t, door, lay).xy;
  return smoothstep(1.0, 0.2, length((P - at) / max(rad, vec2(1e-3)))) * u_evE.w;
}

void vvDraw(inout vec3 col, inout float cov, vec2 r, float cam, float pm, float lay, vec2 door, float low) {
  float ev = u_evE.x, t = u_evE.y, a = u_evE.w;
  if (ev < 1.5) vvCello(col, cov, r, cam, pm, t, a, door, lay, low);
  else if (ev < 2.5) vvWedding(col, cov, r, cam, pm, t, a, door, lay, low);
  else if (ev < 3.5) vvTeam(col, cov, r, cam, pm, t, a, door, lay, low);
  else if (ev < 4.5) return;
  else if (ev < 5.5) vvPigeon(col, cov, r, cam, pm, t, a, lay, low);
  else if (ev < 6.5) vvPolisher(col, cov, r, cam, pm, t, a, lay, low);
  else vvGuard(col, cov, r, cam, pm, t, a, door, lay, low);
}
`;
