/**
 * Space drift: brief, slow, silent encounters in the two space scenes
 * (Orbital Horizon, world 4, and Deep Field, world 8). The schedule, the path
 * and the tumble are worked out on the CPU (visuals/spaceDrift.ts). The object
 * is drawn by its own small program, over the finished frame, inside a scissor
 * around it; the scenes' own programs are untouched, so between encounters they
 * cost exactly what they did, and during one only the object's few pixels are
 * added. One program per kind (SD_KIND), built in the background ahead of time.
 *
 *   kind 1  the PCS box: "SEND THIS TO THE OPPOSITE SIDE OF THE WORLD", sticker #2
 *   kind 2  the "MOLD GOES HERE" box, red marker, sticker #3
 *   kind 3  the teal HAND CARRY suitcase, handle up
 *   kind 4  a diplomatic pouch: ochre canvas, red wax seal
 *   kind 5  a small asteroid with an invented flag planted on it
 *   kind 6  a satellite with one steady light
 *   kind 7  one meteor of a gentle shower (Orbital Horizon, at night)
 *   kind 8  a ceramic mug with the DipLoFi device, three drops of coffee floating off it
 *   kind 9  the 15-lb gray step-down transformer, 110V and 220V, cord and plug trailing
 *
 * The boxes and the suitcase are the ones from Packout Day (glsl/packout.ts):
 * same cardboard, tape, inventory stickers and the same sixteen-segment marker hand.
 */
import { COMMON } from './common';
import { poGlyphMask } from './packout';
import { VW_MARK } from './visaWindow';

const TEXTS = [
  'SEND THIS TO', // 0
  'THE OPPOSITE', // 1
  'SIDE OF THE', // 2
  'WORLD', // 3
  'MOLD', // 4
  'GOES HERE', // 5
  'HAND CARRY', // 6
  '2', // 7
  '3', // 8
  '110', // 9
  '220', // 10
];
const txt: number[] = [];
const ts: number[] = [];
for (const s of TEXTS) {
  ts.push(txt.length);
  for (const ch of s) txt.push(poGlyphMask(ch));
}
const ints = (name: string, xs: number[]) => `const int ${name}[${xs.length}] = int[${xs.length}](${xs.join(', ')});`;

const SPACE_DRIFT = `
uniform vec4 u_sdA; // xy: centre (screen units: 1 = screen height, origin at the centre), z: screen units per object unit, w: kind (0 none)
uniform vec4 u_sdB; // x: opacity, y: in-plane angle (flat objects; a meteor's heading), z: 1 in Low Power, w: seal glint / meteor brightness
uniform vec4 u_sdC; // xyz: toward the light (screen space, z toward the viewer), w: bounding radius in screen units
uniform mat3 u_sdR; // the boxes' orientation, object to screen

float sdFill(float d, float px) { return clamp(0.5 - d / px, 0.0, 1.0); }
float sdRect(vec2 p, vec2 c, vec2 hs) {
  vec2 d = abs(p - c) - hs;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
mat2 sdRot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

#if SD_KIND <= 3 || SD_KIND == 9
${ints('SD_TXT', txt)}
${ints('SD_TS', ts)}
${ints('SD_TL', TEXTS.map((s) => s.length))}

// stroke ends of the marker hand (as PO_SA / PO_SB in packout.ts)
const vec2 SD_SA[21] = vec2[21](vec2(0.0, 2.0), vec2(0.5, 2.0), vec2(1.0, 2.0), vec2(1.0, 1.0), vec2(1.0, 0.0), vec2(0.5, 0.0), vec2(0.0, 0.0), vec2(0.0, 1.0),
  vec2(0.0, 1.0), vec2(0.5, 1.0), vec2(0.0, 2.0), vec2(0.5, 2.0), vec2(1.0, 2.0), vec2(0.5, 1.0), vec2(0.5, 1.0), vec2(0.5, 1.0),
  vec2(0.5, 2.0), vec2(1.0, 1.5), vec2(1.0, 0.5), vec2(1.0, 1.5), vec2(0.5, 1.0));
const vec2 SD_SB[21] = vec2[21](vec2(0.5, 2.0), vec2(1.0, 2.0), vec2(1.0, 1.0), vec2(1.0, 0.0), vec2(0.5, 0.0), vec2(0.0, 0.0), vec2(0.0, 1.0), vec2(0.0, 2.0),
  vec2(0.5, 1.0), vec2(1.0, 1.0), vec2(0.5, 1.0), vec2(0.5, 1.0), vec2(0.5, 1.0), vec2(0.0, 0.0), vec2(0.5, 0.0), vec2(1.0, 0.0),
  vec2(1.0, 1.5), vec2(1.0, 0.5), vec2(0.5, 0.0), vec2(0.5, 1.0), vec2(1.0, 0.5));

float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

// Ink coverage of text line id, centred at p = 0, cap height h, in the packout marker hand.
float sdText(vec2 p, int id, float h, float seed, float px) {
  int len = SD_TL[id];
  float u = h * 0.5;
  float W = 1.6 * float(len) - 0.6;
  vec2 g = p / u + vec2(W * 0.5, 1.0);
  if (g.y < -0.45 || g.y > 2.45 || g.x < -0.35 || g.x > W + 0.35) return 0.0;
  float fc = clamp(floor((g.x + 0.3) / 1.6), 0.0, float(len - 1));
  vec2 lp = vec2(g.x - fc * 1.6, g.y);
  float r = hash11(fc * 7.31 + seed);
  float r2 = hash11(fc * 3.17 + seed * 1.7 + 5.0);
  lp.x -= lp.y * 0.05;
  lp -= (vec2(r, r2) - 0.5) * vec2(0.1, 0.16);
  lp.y *= 1.0 + (r - 0.5) * 0.12;
  int m = SD_TXT[SD_TS[id] + int(fc)];
  float d = 9.0;
  for (int k = 0; k < 10; k++) { // no glyph has more than ten strokes
    if (m == 0) break;
    int i = int(log2(float(m & -m)) + 0.5);
    m &= m - 1;
    d = min(d, sdSeg(lp, SD_SA[i], SD_SB[i]));
  }
  return clamp((0.17 - d) * u / px + 0.5, 0.0, 1.0);
}

#endif

#if SD_KIND <= 2
// The box's label, laid out as Packout Day lays it out (poLabelCell): four lines filling the face
// below the sticker for the far-flung box, two lines low on the face for the moldy one.
float sdLabel(vec2 p, int box, vec2 sz, float seed, float px) {
  float wMax = sz.x * 0.84;
  int first = box == 1 ? 0 : 4;
  int nl = box == 1 ? 4 : 2;
  float h, pitch, cy;
  if (box == 1) {
    h = min(wMax * 1.07 / (0.8 * 12.0), (sz.y - 0.037) / (3.0 * 1.25 + 1.0));
    pitch = h * 1.25;
    cy = 0.006 + (3.0 * pitch + h) * 0.5;
  } else {
    h = min(0.019, wMax / (0.8 * 9.0));
    pitch = h * 1.44;
    cy = 0.034;
  }
  p.y -= cy;
  int i = clamp(int(floor((float(nl - 1) * 0.5 * pitch - p.y) / pitch + 0.5)), 0, nl - 1);
  return sdText(p - vec2(0.0, (float(nl - 1) * 0.5 - float(i)) * pitch), first + i, h, seed + 3.0 * float(i), px);
}

vec3 sdCard(float v) { return vec3(0.6, 0.44, 0.27) * (0.9 + 0.2 * v) + vec3(0.02, 0.0, -0.02) * v; }

// A closed moving box, ray-cast in its own frame (orthographic: it is small and far).
// p: object units from its centre. Returns lit colour and coverage.
vec4 sdBox(vec2 p, int box, float px, float low, vec3 L, vec3 sunL, vec3 amb) {
  vec3 b = box == 1 ? vec3(0.067, 0.05, 0.05) : vec3(0.062, 0.045, 0.047);
  mat3 Rt = transpose(u_sdR);
  vec3 ro = Rt * vec3(p, 1.0);
  vec3 rd = -Rt[2];
  vec3 sg = step(0.0, rd) * 2.0 - 1.0;
  vec3 ad = max(abs(rd), vec3(1e-4));
  vec3 inv = sg / ad;
  vec3 t1 = (-b - ro) * inv, t2 = (b - ro) * inv;
  vec3 tn = min(t1, t2), tf = max(t1, t2);
  float tN = max(max(tn.x, tn.y), tn.z);
  float tF = min(min(tf.x, tf.y), tf.z);
  int iN = tn.x >= tN ? 0 : tn.y >= tN ? 1 : 2;
  int iF = tf.x <= tF ? 0 : tf.y <= tF ? 1 : 2;
  // distance to the silhouette in the screen plane (a close lower bound), for a clean edge
  float dist = (tN - tF) * ad[iN] * ad[iF] / (ad[iN] + ad[iF]);
  float cov = clamp(0.5 - dist / px, 0.0, 1.0);
  if (cov <= 0.0) return vec4(0.0);
  vec3 h = clamp(ro + rd * tN, -b, b);
  vec3 nl = vec3(0.0);
  nl[iN] = -sg[iN];
  vec3 nv = u_sdR * nl;
  vec2 lp, sz;
  if (iN == 2) { lp = vec2(nl.z > 0.0 ? h.x + b.x : b.x - h.x, h.y + b.y); sz = 2.0 * b.xy; }
  else if (iN == 0) { lp = vec2(nl.x > 0.0 ? b.z - h.z : h.z + b.z, h.y + b.y); sz = 2.0 * b.zy; }
  else { lp = vec2(h.x + b.x, nl.y > 0.0 ? h.z + b.z : b.z - h.z); sz = 2.0 * b.xz; }
  float pxF = px / max(sqrt(abs(nv.z)), 0.35);
  float v = hash11(float(box) * 1.37 + 0.4);
  vec3 c = sdCard(v) * (0.92 + 0.08 * smoothstep(0.0, sz.y, lp.y));
  // corrugation catching the light, very faint, and only where it is more than a pixel wide
  if (low < 0.5) c *= 1.0 - 0.015 * sin(lp.x * 900.0 + v * 9.0) * smoothstep(0.004, 0.002, pxF);
  vec3 ink = vec3(0.0);
  float inkA = 0.0;
  if (iN == 2) {
    // a label face: the tape's tail down from the top seam, the numbered sticker, the marker label
    float tape = sdFill(abs(lp.x - sz.x * 0.5) - 0.0075, pxF) * step(sz.y - 0.024, lp.y);
    c = mix(c, vec3(0.8, 0.67, 0.46) * (0.95 + 0.1 * smoothstep(-0.007, 0.007, lp.x - sz.x * 0.5)), tape * 0.85);
    vec2 sc = vec2(0.031, sz.y - 0.02);
    float st = sdFill(sdRect(lp, sc, vec2(0.023, 0.012)), pxF);
    if (st > 0.0) {
      c = mix(c, vec3(0.93, 0.92, 0.87), st);
      inkA = sdText(lp - sc, box == 1 ? 7 : 8, 0.015, float(box), pxF) * st;
      ink = vec3(0.08);
    } else if (lp.y < sz.y - 0.03) {
      inkA = sdLabel(lp - vec2(sz.x * 0.5, 0.0), box, sz, float(box) * 2.3, pxF) * 0.92;
      ink = box == 1 ? vec3(0.07, 0.07, 0.08) : vec3(0.6, 0.1, 0.08);
    }
  } else if (iN == 1) {
    // top and bottom: the seam taped along its length
    float tape = sdFill(abs(lp.x - sz.x * 0.5) - 0.0075, pxF);
    c = mix(c * 1.04, vec3(0.8, 0.67, 0.46), tape * 0.85);
    c *= 1.0 - 0.25 * sdFill(abs(lp.y - sz.y * 0.5) - 0.0006, pxF) * (1.0 - tape); // the flaps meet
  } else {
    // the ends: a hand hole
    float hole = sdRect(lp, vec2(sz.x * 0.5, sz.y * 0.74), vec2(0.014, 0.0035)) - 0.004;
    c = mix(c, vec3(0.1, 0.07, 0.05), sdFill(hole, pxF));
  }
  c = mix(c, ink, inkA);
  float e = min(min(lp.x, sz.x - lp.x), min(lp.y, sz.y - lp.y));
  c *= 0.74 + 0.26 * smoothstep(0.0, max(0.004, pxF * 1.5), e);
  float diff = max(dot(nv, L), 0.0);
  return vec4(c * (amb + sunL * diff), cov);
}

#endif

#if SD_KIND == 3
// The HAND CARRY suitcase from the door of Packout Day, upright, handle out. q: object units from the body centre.
vec4 sdSuitcase(vec2 q, float px, vec3 L, vec3 sunL, vec3 amb) {
  float body = sdRect(q, vec2(0.0), vec2(0.056, 0.085)) - 0.012;
  float bars = min(sdRect(q, vec2(-0.022, 0.13), vec2(0.0022, 0.04)), sdRect(q, vec2(0.022, 0.13), vec2(0.0022, 0.04)));
  float grip = sdRect(q, vec2(0.0, 0.168), vec2(0.026, 0.004)) - 0.002;
  float wheels = min(length(q - vec2(-0.04, -0.097)), length(q - vec2(0.04, -0.097))) - 0.007;
  float mB = sdFill(body, px);
  float cover = max(max(mB, sdFill(bars, px)), sdFill(min(grip, wheels), px));
  if (cover <= 0.0) return vec4(0.0);
  vec3 c = vec3(0.13, 0.25, 0.31) * (0.9 + 0.1 * smoothstep(-0.06, 0.06, q.x));
  c *= 1.0 - 0.18 * sdFill(abs(fract(q.x * 42.0) - 0.5) * (1.0 / 42.0) - 0.001, px) * smoothstep(0.006, 0.003, px);
  float tape = abs(q.y - 0.01) - 0.017;
  float mT = sdFill(tape, px);
  c = mix(c, vec3(0.86, 0.79, 0.62), mT);
  if (mT > 0.0) c = mix(c, vec3(0.07), sdText(q - vec2(0.0, 0.01), 6, 0.0175, 11.0, px) * mT); // a size up from the room's, to read in passing
  // a soft bevel toward the light
  float rim = smoothstep(-0.02, 0.0, body);
  c *= 1.0 - 0.25 * rim * (1.0 - max(dot(normalize(q + 1e-5), L.xy), 0.0));
  vec3 col = c * mB;
  col = mix(col, vec3(0.55, 0.56, 0.58), sdFill(bars, px) * (1.0 - mB));
  col = mix(col, vec3(0.1), sdFill(min(grip, wheels), px) * (1.0 - mB));
  float diff = L.z * 0.8 + 0.2 * clamp(dot(q * 9.0, L.xy), -1.0, 1.0);
  return vec4(col * (amb + sunL * max(diff, 0.0)), cover);
}

#endif

#if SD_KIND == 8
${VW_MARK}
// A ceramic mug, side on, the DipLoFi device in teal on its side; it left in a hurry, so three drops of
// coffee float off the rim. q: object units from the body centre.
vec4 sdMug(vec2 q, float px, vec3 L, vec3 sunL, vec3 amb) {
  const float HW = 0.072, HH = 0.08;
  float body = sdRect(q, vec2(0.0), vec2(HW, HH) - 0.008) - 0.008;
  float handle = max(abs(length((q - vec2(HW + 0.004, 0.004)) * vec2(1.0, 0.9)) - 0.04) - 0.011, HW - 0.006 - q.x);
  // the opening, seen a little from above: an ellipse sitting on the top edge
  vec2 oq = (q - vec2(0.0, HH)) * vec2(1.0, 5.2);
  float lip = length(oq) - HW;
  float mB = sdFill(min(body, lip / 5.2), px);
  float mH = sdFill(handle, px) * (1.0 - mB);
  vec3 col = vec3(0.0);
  float cover = max(mB, mH);
  // the drops: floating free, each a little sphere of coffee
  float drops = min(min(length(q - vec2(-0.03, 0.128)) - 0.011, length(q - vec2(0.018, 0.146)) - 0.008), length(q - vec2(-0.062, 0.152)) - 0.006);
  float mD = sdFill(drops, px) * (1.0 - cover);
  if (cover + mD <= 0.0) return vec4(0.0);
  vec3 glaze = vec3(0.93, 0.9, 0.83);
  // round across: light by the normal of a cylinder
  float nx = clamp(q.x / (HW + 0.004), -1.0, 1.0);
  vec3 n = vec3(nx, 0.0, sqrt(1.0 - nx * nx));
  float lam = max(dot(n, L), 0.0);
  float spec = exp(-pow((nx - 0.55 * L.x) * 7.0, 2.0)) * 0.22;
  vec3 c = glaze;
  // the device, a little left of centre, where the turn of the mug shows it whole
  float mk = vwMark((q - vec2(-0.012, -0.004)) / 0.03) * 0.03;
  c = mix(c, vec3(0.08, 0.4, 0.44), sdFill(mk, px) * smoothstep(0.95, 0.6, abs(nx)));
  // a foot ring at the base
  c *= 1.0 - 0.18 * sdFill(abs(q.y + HH - 0.008) - 0.003, px);
  vec3 bodyCol = c * (amb + sunL * (0.25 + 0.85 * lam)) + sunL * spec;
  // inside the opening: a dark ring of what is left of the coffee, the glaze rim around it
  float inner = length(oq) - (HW - 0.009);
  vec3 cup = mix(glaze * 0.75, vec3(0.16, 0.09, 0.05), sdFill(inner, px * 5.2));
  bodyCol = mix(bodyCol, cup * (amb + sunL * 0.7), sdFill(lip, px * 5.2) * step(HH - 0.016, q.y));
  col = bodyCol * mB;
  // the handle: the same glaze, lit by its own curve
  vec2 hq = normalize(q - vec2(HW + 0.004, 0.004) + 1e-5);
  col += glaze * (amb + sunL * (0.3 + 0.7 * max(dot(hq, L.xy), 0.0) * 0.8 + 0.2 * L.z)) * mH;
  // the drops: dark, each with a pin of light toward the sun
  // lit from the sun's side like little spheres, so they read against the dark
  vec2 dc0 = q - vec2(-0.03, 0.128), dc1 = q - vec2(0.018, 0.146), dc2 = q - vec2(-0.062, 0.152);
  vec2 dq = dot(dc0, dc0) < dot(dc1, dc1) ? (dot(dc0, dc0) < dot(dc2, dc2) ? dc0 / 0.011 : dc2 / 0.006) : (dot(dc1, dc1) < dot(dc2, dc2) ? dc1 / 0.008 : dc2 / 0.006);
  vec3 dn = vec3(dq, sqrt(max(0.0, 1.0 - dot(dq, dq))));
  vec3 dc = vec3(0.42, 0.25, 0.13) * (amb + sunL * (0.2 + 0.9 * max(dot(dn, L), 0.0))) + sunL * 0.5 * pow(max(dot(reflect(-L, dn), vec3(0.0, 0.0, 1.0)), 0.0), 12.0);
  col += dc * mD;
  return vec4(col, max(cover, mD));
}

#endif

#if SD_KIND == 9
// A "V" in the marker hand's proportions (it has none of its own). p as in sdText's glyph space.
float sdVee(vec2 p) { return min(sdSeg(p, vec2(0.0, 2.0), vec2(0.5, 0.0)), sdSeg(p, vec2(0.5, 0.0), vec2(1.0, 2.0))); }
// 110V or 220V on the plate, printed: the digits from the marker set with a V after them, held straight.
float sdVolts(vec2 p, int id, float h, float px) {
  float u = h * 0.5;
  vec2 g = p / u + vec2(3.1, 1.0);                         // four glyphs, 1.6 apart, centred
  if (g.y < -0.4 || g.y > 2.4 || g.x < -0.4 || g.x > 6.4) return 0.0;
  float fc = clamp(floor((g.x + 0.3) / 1.6), 0.0, 3.0);
  vec2 lp = vec2(g.x - fc * 1.6, g.y);
  float d = 9.0;
  if (fc > 2.5) d = sdVee(lp);
  else {
    int m = SD_TXT[SD_TS[id] + int(fc)];
    for (int k = 0; k < 10; k++) {
      if (m == 0) break;
      int i = int(log2(float(m & -m)) + 0.5);
      m &= m - 1;
      d = min(d, sdSeg(lp, SD_SA[i], SD_SB[i]));
    }
  }
  return clamp((0.15 - d) * u / px + 0.5, 0.0, 1.0);
}
// The step-down transformer every household ships: a chunky gray box with a carry handle, a plate
// reading 110V and 220V, a two-pin outlet, a rocker switch, vents, and its cord and plug trailing.
vec4 sdTransformer(vec2 q, float px, float low, vec3 L, vec3 sunL, vec3 amb) {
  float body = sdRect(q, vec2(0.0), vec2(0.088, 0.058)) - 0.012;
  float handle = max(abs(length((q - vec2(0.0, 0.07)) * vec2(1.0, 1.5)) - 0.042) - 0.008, 0.07 - q.y);
  // the cord leaves the left end and loops away; the plug at its end has two flat prongs
  float cord = 9.0;
  vec2 a = vec2(-0.1, -0.03);
  for (int i = 1; i <= 8; i++) {
    float t = float(i) / 8.0;
    vec2 b = vec2(-0.1 - 0.075 * t, -0.03 - 0.06 * t + 0.022 * sin(t * 5.5));
    cord = min(cord, sdSeg(q, a, b));
    a = b;
  }
  cord -= max(0.005, 0.7 * px);
  vec2 pe = a;                                            // the cord's end
  float plug = sdRect(q, pe + vec2(-0.012, -0.004), vec2(0.012, 0.009)) - 0.003;
  float prongs = min(sdRect(q, pe + vec2(-0.03, -0.0), vec2(0.007, 0.0016)), sdRect(q, pe + vec2(-0.03, -0.009), vec2(0.007, 0.0016)));
  float mB = sdFill(body, px);
  float mH = sdFill(handle, px) * (1.0 - mB);
  float mC = sdFill(min(cord, plug), px) * (1.0 - mB);
  float mP = sdFill(prongs, px) * (1.0 - mB) * (1.0 - mC);
  float cover = max(max(mB, mH), max(mC, mP));
  if (cover <= 0.0) return vec4(0.0);
  // gray enamel, a soft bevel toward the light, a faint crackle finish
  vec3 c = vec3(0.47, 0.48, 0.5);
  if (low < 0.5) c *= 0.96 + 0.04 * noise(q * 160.0);
  float rim = smoothstep(-0.016, 0.0, body);
  c *= 1.0 - 0.3 * rim * (1.0 - max(dot(normalize(q + 1e-5), L.xy), 0.0));
  c *= 1.0 + 0.15 * rim * max(dot(normalize(q + 1e-5), L.xy), 0.0);
  // vents along the bottom
  float vent = sdRect(vec2(mod(q.x + 0.06, 0.016) - 0.008, q.y), vec2(0.0, -0.05), vec2(0.0035, 0.006));
  c *= 1.0 - 0.45 * sdFill(vent, px) * step(abs(q.x), 0.07);
  // the plate: cream, with the two voltages
  float plate = sdRect(q, vec2(-0.032, 0.002), vec2(0.04, 0.038)) - 0.003;
  float mPl = sdFill(plate, px);
  vec3 pc = vec3(0.86, 0.83, 0.74);
  float ink = max(sdVolts(q - vec2(-0.032, 0.017), 9, 0.02, px), sdVolts(q - vec2(-0.032, -0.019), 10, 0.02, px));
  pc = mix(pc, vec3(0.12), ink);
  pc = mix(pc, vec3(0.6, 0.18, 0.12), sdFill(abs(q.y - 0.0) - 0.0012, px) * step(abs(q.x + 0.032), 0.03)); // a red rule between them
  c = mix(c, pc, mPl);
  // the outlet: two round holes in a beige face; the rocker switch above it
  float face = sdRect(q, vec2(0.05, -0.006), vec2(0.022, 0.022)) - 0.004;
  c = mix(c, vec3(0.8, 0.77, 0.69), sdFill(face, px));
  float holes = min(length(q - vec2(0.041, -0.006)), length(q - vec2(0.059, -0.006))) - 0.0045;
  c = mix(c, vec3(0.08), sdFill(holes, px));
  float rocker = sdRect(q, vec2(0.05, 0.036), vec2(0.011, 0.0065)) - 0.002;
  c = mix(c, vec3(0.1), sdFill(rocker, px));
  float diff = L.z * 0.85 + 0.15;
  vec3 col = c * mB * (amb + sunL * diff);
  col += vec3(0.32, 0.33, 0.35) * (amb + sunL * (0.4 + 0.6 * L.z)) * mH;
  col += vec3(0.3, 0.3, 0.32) * (amb + sunL * (0.3 + 0.6 * L.z)) * mC; // black rubber, but it has to read against space
  col += vec3(0.72, 0.68, 0.55) * (amb + sunL * 0.9) * mP;
  return vec4(col, cover);
}

#endif

#if SD_KIND == 4
// A diplomatic pouch: ochre canvas, a leather handle and a red wax seal that catches the sun as it turns.
vec4 sdPouch(vec2 u, float px, float low, float glint, vec3 L, vec3 sunL, vec3 amb) {
  float body = sdRect(u, vec2(0.0), vec2(0.52, 0.36)) - 0.08;
  float handle = abs(length((u - vec2(0.0, 0.44)) * vec2(1.0, 1.4)) - 0.2) - 0.035;
  handle = max(handle, 0.44 - u.y);
  float flap = max(body + 0.03, 0.44 - 0.62 * (0.6 - abs(u.x)) - u.y);
  float mB = sdFill(body, px);
  float mH = sdFill(handle, px);
  float cover = max(mB, mH);
  if (cover <= 0.0) return vec4(0.0);
  float mF = sdFill(flap, px);
  float lightSide = 0.75 + 0.35 * clamp(dot(u, L.xy) * 1.6, -1.0, 1.0);
  vec3 canvas = vec3(0.62, 0.45, 0.2);
  if (low < 0.5) canvas *= 1.0 - 0.06 * smoothstep(0.012, 0.006, px) * (0.5 + 0.5 * sin(u.x * 220.0) * sin(u.y * 220.0));
  vec3 c = canvas * lightSide;
  c = mix(c, canvas * 0.78 * lightSide, mF);
  // stitching along the flap's edge
  float stitch = sdFill(abs(flap + 0.04) - 0.012, px) * step(0.5, fract((u.x + u.y * 0.3) * 9.0)) * mB;
  c = mix(c, vec3(0.86, 0.78, 0.6) * lightSide, stitch * 0.7);
  vec3 col = mix(vec3(0.22, 0.14, 0.09) * lightSide, c, mB);
  // the seal: an irregular disc of red wax with a pressed ring
  vec2 su = u - vec2(0.0, 0.07);
  float sr = length(su);
  float sa = atan(su.y, su.x);
  float wob = 0.006 * sin(sa * 3.0 + 1.0) + 0.004 * sin(sa * 7.0 + 2.0);
  float seal = sdFill(sr - 0.105 - wob, px);
  if (seal > 0.0) {
    vec3 wax = vec3(0.56, 0.07, 0.06) * (0.8 + 0.4 * smoothstep(0.1, -0.1, dot(su, -L.xy) * 6.0));
    wax *= 1.0 - 0.3 * sdFill(abs(sr - 0.062) - 0.008, px);
    // the catch-light: a soft spot on the side toward the sun, brighter while the seal faces it
    vec2 gp = su - normalize(L.xy + 1e-4) * 0.035;
    wax += mix(sunL, vec3(1.0), 0.4) * exp(-dot(gp, gp) * 900.0) * (0.12 + 0.55 * glint);
    col = mix(col, wax, seal);
  }
  float diff = L.z * 0.85 + 0.15;
  return vec4(col * (amb + sunL * diff), cover);
}

#endif

#if SD_KIND == 5
// A small asteroid with an invented flag planted on it (violet field, cream foot band, an ochre square
// with a seam down it in the upper fly: a box, of course). Flags do not fly in a vacuum, so a rod holds it out.
vec4 sdRock(vec2 q, float px, float low, vec3 L, vec3 sunL, vec3 amb) {
  // flag and pole first; the rock is drawn over the pole's foot
  float pole = sdRect(q, vec2(0.12, 1.28), vec2(max(0.026, 0.75 * px), 0.46)); // never thinner than a pixel and a half
  vec2 fq = q - vec2(0.146, 1.28);                        // the flag's lower hoist corner
  float flag = sdRect(fq, vec2(0.37, 0.22), vec2(0.37, 0.22));
  float rod = sdRect(fq, vec2(0.38, 0.45), vec2(0.39, max(0.02, 0.6 * px)));
  vec3 col = vec3(0.0);
  float cover = 0.0;
  float mP = sdFill(min(pole, rod), px);
  col = vec3(0.7, 0.7, 0.72) * mP;
  cover = mP;
  float mFl = sdFill(flag, px);
  if (mFl > 0.0) {
    vec3 fc = vec3(0.4, 0.29, 0.55);
    fc = mix(fc, vec3(0.9, 0.85, 0.72), sdFill(fq.y - 0.1, px));
    float sq = sdRect(fq, vec2(0.56, 0.29), vec2(0.09, 0.09));
    fc = mix(fc, vec3(0.8, 0.58, 0.25), sdFill(sq, px));
    fc = mix(fc, vec3(0.5, 0.33, 0.14), sdFill(abs(fq.x - 0.56) - 0.014, px) * sdFill(sq, px));
    // creases from being folded in a box for the trip
    fc *= 1.0 - 0.07 * (sdFill(abs(fq.x - 0.25) - 0.008, px) + sdFill(abs(fq.x - 0.49) - 0.008, px));
    col = mix(col, fc * (0.85 + 0.15 * L.z), mFl);
    cover = max(cover, mFl);
  }
  float th = atan(q.y, q.x);
  float r = length(q);
  float R = 1.0 + 0.09 * sin(3.0 * th + 1.3) + 0.05 * sin(5.0 * th + 0.4) + 0.025 * sin(9.0 * th + 2.0);
  float mR = sdFill(r - R, px);
  if (mR > 0.0) {
    vec2 qn = q / R;
    vec3 n = vec3(qn * 0.92, sqrt(max(0.0, 1.0 - dot(qn, qn) * 0.85)));
    // a few craters: bowls tip the normal away from their centres
    vec3 cr = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 cc = vec2(cos(float(i) * 2.4 + 0.6), sin(float(i) * 2.4 + 0.6)) * (0.25 + 0.13 * float(i));
      float rr = 0.2 + 0.07 * float(i & 1);
      vec2 dq = (q - cc) / rr;
      float dd = dot(dq, dq);
      if (dd < 1.0) { n.xy -= dq * 0.55 * (1.0 - dd); cr.x += smoothstep(0.5, 0.85, dd) * smoothstep(1.0, 0.86, dd) * clamp(0.25 - dot(dq, L.xy), 0.0, 1.0) * 0.3; } // a soft lit inner wall, no drawn ring
    }
    n = normalize(n);
    float tex = low < 0.5 ? noise(q * 7.0 + 3.1) * 0.6 + noise(q * 17.0) * 0.4 : 0.5;
    vec3 rc = vec3(0.34, 0.31, 0.29) * (0.75 + 0.5 * tex) * (1.0 + cr.x);
    vec3 rock = rc * (amb * 0.8 + sunL * max(dot(n, L), 0.0) * 1.15);
    col = mix(col, rock, mR);
    cover = max(cover, mR);
  }
  return vec4(col * mix(vec3(1.0), amb + sunL * 0.8, 1.0 - mR), cover);
}

#endif

#if SD_KIND == 6
// A small satellite crossing: foil body, two panels, a dish, and one steady light.
vec4 sdSatellite(vec2 q, float px, vec3 L, vec3 sunL, vec3 amb) {
  float bodyD = sdRect(q, vec2(0.0), vec2(0.12, 0.09)) - 0.01;
  vec2 pq = vec2(abs(q.x) - 0.47, q.y);
  float panel = sdRect(pq, vec2(0.0), vec2(0.28, 0.12));
  float strut = sdRect(vec2(abs(q.x) - 0.16, q.y), vec2(0.0), vec2(0.05, 0.012));
  float dish = max(length((q - vec2(-0.02, 0.15)) * vec2(1.0, 2.2)) - 0.085, 0.13 - q.y);
  float mast = sdRect(q, vec2(-0.02, 0.12), vec2(0.008, 0.03));
  float mB = sdFill(bodyD, px), mP = sdFill(panel, px), mS = sdFill(min(min(strut, mast), dish), px);
  float cover = max(max(mB, mP), mS);
  vec3 col = vec3(0.0);
  if (mP > 0.0) {
    vec2 cell = pq / vec2(0.07, 0.06);
    float grid = max(sdFill(abs(fract(cell.x) - 0.5) * 0.07 - 0.032, px), sdFill(abs(fract(cell.y + 0.5) - 0.5) * 0.06 - 0.027, px));
    vec3 pc = mix(vec3(0.05, 0.08, 0.2), vec3(0.03, 0.05, 0.12), grid);
    pc += mix(sunL, vec3(0.6, 0.7, 1.0), 0.5) * 0.12 * smoothstep(-0.3, 0.3, dot(pq, L.xy) * 3.0);
    col = mix(col, pc, mP);
  }
  col = mix(col, vec3(0.5, 0.5, 0.52), mS);
  if (mB > 0.0) {
    float crinkle = 0.85 + 0.15 * sin(q.x * 90.0 + sin(q.y * 70.0) * 2.0);
    vec3 foil = vec3(0.78, 0.6, 0.28) * crinkle * (0.75 + 0.35 * clamp(dot(q * 8.0, L.xy), -1.0, 1.0));
    col = mix(col, foil, mB);
  }
  col *= amb + sunL * (0.4 + 0.6 * L.z);
  // the light: steady, warm, a couple of pixels across with a faint halo
  vec2 lq = q - vec2(0.1, -0.075);
  float lr2 = dot(lq, lq) / (px * px);
  float lamp = exp(-lr2 * 0.3) + 0.3 * exp(-sqrt(lr2) * 0.4);
  col += vec3(1.0, 0.62, 0.38) * lamp * 1.2;
  return vec4(col, max(cover, min(1.0, lamp)));
}

#endif

// The object under this pixel: rgb before the frame's finishing curve, a its coverage (0 outside).
// A meteor is light added to the frame: rgb is that light, already in display terms.
vec4 sdObject(vec2 ps) {
  vec2 v = ps - u_sdA.xy;
  if (dot(v, v) > u_sdC.w * u_sdC.w) return vec4(0.0);
  float s = u_sdA.z;
  float px = 1.0 / (s * u_resolution.y);
  float low = u_sdB.z;
  vec3 L = u_sdC.xyz;
  vec3 sunL = mix(vec3(1.0), u_sunCol, 0.35) * mix(1.1, 0.8, u_sky.x);
  vec3 amb = vec3(0.14) + u_skyMid * 0.3;
#if SD_KIND == 7
  {
    // a meteor burning up far below: a thin, short streak with a soft head, fading in and out
    vec2 dir = vec2(cos(u_sdB.y), sin(u_sdB.y));
    float along = dot(v, -dir) / s;                      // 0 at the head, 1 at the tail
    float across = dot(v, vec2(-dir.y, dir.x)) * u_resolution.y;
    float body = exp(-across * across * 0.9) * smoothstep(1.0, 0.0, along) * smoothstep(-0.03, 0.0, along);
    return vec4(vec3(0.86, 0.95, 0.82) * body * u_sdB.w * 0.42, 0.0);
  }
#else
#if SD_KIND <= 2
  vec4 o = sdBox(v / s, SD_KIND, px, low, L, sunL, amb);
#else
  mat2 r = sdRot(-u_sdB.y);
  vec2 q = r * v / s;
  vec3 Ll = vec3(r * L.xy, L.z);
#if SD_KIND == 3
  vec4 o = sdSuitcase(q, px, Ll, sunL, amb);
#elif SD_KIND == 4
  vec4 o = sdPouch(q, px, low, u_sdB.w, Ll, sunL, amb);
#elif SD_KIND == 5
  vec4 o = sdRock(q, px, low, Ll, sunL, amb);
#elif SD_KIND == 8
  vec4 o = sdMug(q, px, Ll, sunL, amb);
#elif SD_KIND == 9
  vec4 o = sdTransformer(q, px, low, Ll, sunL, amb);
#else
  vec4 o = sdSatellite(q, px, Ll, sunL, amb);
#endif
#endif
  return vec4(o.rgb, o.a * u_sdB.x);
#endif
}

void main() {
  vec2 ps = (v_uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec4 o = sdObject(ps);
#if SD_KIND == 7
  if (dot(o.rgb, o.rgb) < 1e-7) discard;
  outColor = vec4(o.rgb, 0.0);                         // added to the frame (premultiplied blend)
#else
  if (o.a < 0.002) discard;
  outColor = vec4(finish(o.rgb, v_uv) * o.a, o.a);     // finished as the scenes finish their own pixels
#endif
}
`;

/** The fragment shader for one kind of encounter (1-9). */
export function buildSpaceDriftShader(kind: number): string {
  return COMMON.replace(/^(#version[^\n]*\n)/, `$1#define SD_KIND ${kind}\n`) + SPACE_DRIFT;
}
