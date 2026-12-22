import { RC_EVENTS, RC_EVENTS_HEAD } from './rcEvents';
import { SKY3D } from './sky3d';

/**
 * WORLD 9 — RAIN CORRIDOR (infinite megacity canyon)
 *
 * A slow glide down an endless canyon of wet towers at night: neon signs, lit
 * offices, unhurried sky traffic and soft searchlights in the rain haze.
 *
 * Uses exact 2D grid DDA traversal (Amanatides & Woo) over integer tower cells,
 * started where the ray leaves the open central avenue, plus analytic traffic:
 * every vehicle's lamps are found by closest approach between the view ray and
 * its lane line, so lights stay round, pixel-sized and alias-free at any
 * distance; near vehicles also get a hull (low sleek car, boxy cab, long transit
 * pod or small drone: two boxes with a dark wet shell, neon rim, lit glazing,
 * head and tail lamps, a short beam in the rain and a soft glow underneath).
 * Towers vary by their own hash: setbacks, stepped crowns, slender spires, slabs,
 * low blocks with water tanks or landing pads, antenna masts with steady lamps,
 * and façades of grid, ribbon, dark-glass, braced-frame or balconied flats, with
 * lamps of several colour temperatures; skybridges now and then cross the canyon.
 * Facade detail (windows, seams, strips, glyphs) is filtered by the pixel
 * footprint, so distant towers settle into a calm average instead of shimmering.
 *
 * Now and then something happens in the avenue (rcEvents.ts, dealt by visuals/sceneEvents.ts).
 *
 * Rare, seeded things to find (all tied to the flight position, never a timer):
 *  - an embassy (jittered, ~4-8 min apart, some windows skipped, never on an avenue):
 *    a low pale-stone block with an invented flag on the roof, a brass
 *    band, and one "night desk" window whose green lamp is on while a sprint runs;
 *  - a slow advertising airship drifting down the canyon (~one per 15 min);
 *  - a diplomatic courier drone with its pouch, crossing on a side avenue.
 * Session details: the searchlights cross in a warm salute when a sprint ends,
 * quiet hours dim the signs and thin the traffic, and late at night the city
 * slowly goes to sleep over a long session. December adds string lights.
 *
 * Uniform layout:
 *   u_cell.xy + u_frac.xy = (lateral seed offset, forward corridor travel)
 *   u_ro / u_fw / u_sun   = camera position, forward vector, sun/moon direction
 *   u_pA = (neon hue bias, fog density, traffic density, sign intensity)
 *   u_rc  = (low power, weather 0 clear/1 rain/2 mist/3 starlight, sprint 0..1 or -1, session minutes)
 *   u_rcB = (salute envelope, quiet hours 0..1, minutes since a sprint ended, month 1..12)
 *   u_rcEnv = (tower height multiplier at knot 0, -, searchlight gain of the current district,
 *              wetness 0..1)
 *   u_rcDist / u_rcDistB = the laid-down district as tower height multipliers on five knots,
 *               16 world blocks apart: where each of the four ramps between them starts (in knots,
 *               from the camera block) and how much the multiplier changes along it (all 0 when flat).
 *               Traffic and sign brightness follow the current district through u_pA.z / u_pA.w,
 *               set on the CPU.
 *
 * Wet streets (rain; lighter in mist; none under Low Power): facades take a wet sheen and
 * the streets far below catch long smears of neon. The few drops on the lens are not drawn
 * here but by a tiny pass over the finished frame (rainCorridorLens.ts), so this shader
 * pays nothing for them.
 * Districts from the music: breakdowns and intros drift the flight into a quieter
 * residential stretch (lower towers, warm windows, few signs, light traffic), peaks
 * into the bright commercial core. The district is laid down 46-62 blocks ahead on
 * world-aligned knots, beyond the last drawn block, so nothing on screen changes shape.
 *
 * Under Low Power the program is compiled with RC_LOW defined: no wet streets, a neutral
 * city shape and plain box tops (no setbacks, crowns, spires or masts), so it costs less than before; the music still moves the traffic, signs and
 * searchlights through u_pA / u_rcEnv.z.
 */


export const RAIN_CORRIDOR = `
#define SKY_LITE 1
${SKY3D}

uniform vec4 u_rc;
uniform vec4 u_rcB;
uniform vec4 u_rcEnv;
uniform vec4 u_rcDist;
uniform vec4 u_rcDistB;
uniform vec4 u_rcMot; // the rare motorcade (rcMotorcade.ts): opacity (0 none), front vehicle's distance ahead, height off the camera, seed
// Turning corners (rcTurns.ts), in rows from the camera block: x the crossroads' boulevard centre (open for
// |row - x| < 2, side avenues closed within y of it), z the end of the settling stretch at the start of a new
// avenue (no bridges, embassy or blade signs before it), w the end of its closed side avenues.
uniform vec4 u_rcTurn;
uniform ivec4 u_rcFA; // local -> global block rotation (with u_cell.zw): towers keep their hash through a turn
ivec2 rcG(ivec2 l) { return ivec2(u_rcFA.x * l.x + u_rcFA.y * l.y, u_rcFA.z * l.x + u_rcFA.w * l.y) + u_cell.zw; }

const float BR_TMAX = 46.0;

#ifdef RC_LOW
const bool lowP = true;    // compile-time, so the Low Power variant strips the extras outright
#else
const bool lowP = false;
#endif

// Six neon hues: electric cyan, sodium amber, hot magenta, cyber mint, crimson, UV violet
const vec3 NE_CYAN = vec3(0.18, 0.88, 0.96);
const vec3 NE_AMB = vec3(1.00, 0.58, 0.16);
const vec3 NE_MAG = vec3(1.00, 0.165, 0.52);
const vec3 NE_MINT = vec3(0.32, 0.96, 0.72);
const vec3 NE_CRIM = vec3(0.98, 0.18, 0.26);
const vec3 NE_UV = vec3(0.56, 0.30, 1.00);
${RC_EVENTS_HEAD}
vec3 neonPalette(float h) {
  float k = fract(h + u_pA.x) * 6.0;
  return reTint(k < 1.0 ? NE_CYAN : k < 2.0 ? NE_AMB : k < 3.0 ? NE_MAG : k < 4.0 ? NE_MINT : k < 5.0 ? NE_CRIM : NE_UV, h);
}
// Warm hues down one side of the street, cool down the other (which side follows the seed's hue bias).
vec3 neonSide(float h, float side) {
  float k = fract(h) * 3.0;
  return reTint((side > 0.0) == (u_pA.x < 0.5)
    ? (k < 1.0 ? NE_MAG : k < 2.0 ? NE_AMB : NE_CRIM)
    : (k < 1.0 ? NE_CYAN : k < 2.0 ? NE_UV : NE_MINT), h);
}
// A gas tube: hot white-tinted core plus a wide saturated halo; d = distance from the tube (world units).
vec3 tubeGlow(vec3 c, float core, float d) {
  return core * (c + 0.65) + c * 0.45 * exp(-d * 3.5);
}

#ifndef RC_LOW
// Tower height multiplier the district laid down at a block (relZ = blocks ahead of the camera
// block): four world-aligned ramps between five knots. Lower at home (x0.74), taller in the core (x1.12).
float rcHeightMul(float relZ) {
  return u_rcEnv.x + dot(clamp(relZ * (1.0 / 16.0) - u_rcDist, 0.0, 1.0), u_rcDistB);
}
#endif
// Fraction of a pixel footprint [x - w/2, x + w/2] that falls inside [a, b].
float boxAA(float x, float a, float b, float w) {
  return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0);
}

// Thin line of half-width hw at distance d, filtered by footprint w (energy-preserving).
float lineAA(float d, float hw, float w) {
  return clamp((hw + 0.5 * w - d) / w, 0.0, 1.0) * min(1.0, 2.0 * hw / w);
}

// Glyph strokes in a cell (0..1, y up): bars, verticals, slashes and hooks, katakana-like when 3-4 combine.
const vec4 RC_ST[10] = vec4[10](
  vec4(0.18, 0.82, 0.82, 0.82), vec4(0.50, 0.90, 0.50, 0.12), vec4(0.78, 0.80, 0.22, 0.14), vec4(0.30, 0.62, 0.72, 0.30),
  vec4(0.16, 0.50, 0.84, 0.50), vec4(0.26, 0.82, 0.26, 0.22), vec4(0.74, 0.82, 0.74, 0.26), vec4(0.18, 0.16, 0.82, 0.16),
  vec4(0.74, 0.26, 0.60, 0.14), vec4(0.50, 0.50, 0.80, 0.20));
float rcSt(vec2 f, int i) { vec4 q = RC_ST[i]; return sdSeg2(f, q.xy, q.zw); }
// One invented glyph: 3-4 strokes from its hash r, sometimes inside a round seal or a box.
// w = stroke half-width, aa = filter width (both in cell units).
float rcGlyph(vec2 f, float r, float w, float aa) {
  float d = min(rcSt(f, int(r * 10.0)), rcSt(f, int(fract(r * 7.31) * 10.0)));
  d = min(d, rcSt(f, int(fract(r * 13.7) * 10.0)));
  if (fract(r * 3.3) > 0.45) d = min(d, rcSt(f, int(fract(r * 29.1) * 10.0)));
  float kind = fract(r * 51.7);
  if (kind > 0.86) d = min(d, abs(length(f - 0.5) - 0.38));
  else if (kind > 0.74) d = min(d, abs(sdBox2(f - 0.5, vec2(0.38))));
  return clamp((w + 0.5 * aa - d) / aa, 0.0, 1.0);
}

// Procedural glyph plate: columns of invented glyphs, now and then a column of data bars that
// scroll up and breathe with the music. 'fp' = footprint in glyph cells; detail fades to its mean.
float holoGlyphs(vec2 uv, float seed, float fp) {
  if (fp > 0.8) return 0.3;
  vec2 g = uv * vec2(3.0, 9.0);
  ivec2 cid = ivec2(floor(g));
  vec2 f = fract(g);
  int sd = int(seed * 97.0);
  float sh;
  if (hashI2(ivec2(cid.x + sd, 71)) > 0.8) {
    float row = g.y - u_time * 0.35;
    float rr = hashI(int(floor(row)) * 7 + cid.x * 131 + sd);
    float len = (0.3 + 0.55 * (0.5 + 0.5 * sin(u_time * 0.5 + rr * 30.0))) * (0.85 + 0.25 * u_energy);
    float aw = max(fp, 0.03);
    sh = boxAA(f.x, 0.12, 0.12 + 0.76 * min(len, 1.0), aw) * boxAA(fract(row), 0.3, 0.7, aw * 3.0);
  } else {
    float r = hashI2(cid + ivec2(sd, 13));
    sh = r < 0.1 ? 0.0 : rcGlyph(f, r, 0.065, max(fp, 0.03) * 1.3);
  }
  return mix(sh, 0.3, smoothstep(0.25, 0.8, fp));
}

// The embassy of 211-block window w: its world z, or -1 if this window has none.
// Jittered and sometimes skipped so it feels found, never on an avenue block.
int embassyZ(int w) {
  float h = hashI(w * 31 + int(u_seed.z * 997.0));
  if (h < 0.3) return -1;
  int z = w * 211 + 5 + int(u_seed.z * 70.0) + int(fract(h * 7.31) * 60.0);
  return z % 6 == 0 ? z + 1 : z;
}

// A skybridge may cross the canyon in each 17-block window: its deck height, or -1 for none.
// Heights sit in the gaps between the traffic lanes; never on an avenue or at the embassy.
float rcBridgeY(int w) {
  float h = hashI(w * 7 + 31 + int(u_seed.z * 577.0));
  int z = w * 17 + 8;
  if (h < 0.42 || z - (z / 6) * 6 == 0 || z == embassyZ(z / 211)) return -1.0;
  float f = fract(h * 5.3);
  return fract(h * 9.7) < 0.4 ? 8.55 + 0.5 * f : 12.3 + 1.5 * f;
}

#ifndef RC_LOW
// A blade sign on world block wz, on one side of the street (-1 left, +1 right): a tall neon sign
// on struts, jutting out of the front-row wall and facing down the canyon. Placed in a gap between
// the traffic lanes, below any setback of the tower it hangs on; none on low blocks, empty lots,
// avenues, skybridge towers or the embassy. b = (inner edge |x|, bottom y, top y, -), h = its hash.
bool rcBlade(int wz, float side, out vec4 b, out float h) {
  h = hashI2(ivec2(wz * 3 + (side < 0.0 ? 1 : 2), 517));
  b = vec4(0.0);
  if (h < 0.42 || wz - (wz / 6) * 6 == 0 || wz - (wz / 17) * 17 == 8) return false;
  float rnd = hashI2(rcG(ivec2((side < 0.0 ? -3 : 2) + u_cell.x, wz)));
  float wr = float(wz - u_cell.y);
  if (rnd < 0.215 || abs(wr + 0.5 - u_rcTurn.x) < 3.0 || wr < u_rcTurn.z) return false;
  float hr = fract(rnd * 7919.3);
  float lim = (4.6 + hr * (0.25 + 0.75 * hr) * 18.0) * 0.43;   // the tower's base wall, even in the lowest district
  vec2 yy = fract(h * 7.7) > 0.35 && lim > 6.0 ? vec2(4.75, min(6.4 + 0.95 * fract(h * 3.1), lim)) : vec2(2.45, 3.65);
  if (yy.y > lim || wz == embassyZ(wz / 211)) return false;
  b = vec4(1.55 - 0.4 * fract(h * 11.3), yy, 0.0);
  return true;
}

// The blade signs on one side of the street over the next forty blocks, nearest first. Only the
// blocks where this ray is within reach of that side's blades (|x| 0.55..2, y 1.55..8.25) are
// visited, so most pixels test one to three planes. The first blade the ray meets covers what
// lies behind it; the halos of the nearer ones it passes are added in glow.
// Returns (colour, coverage) and its distance tB.
vec4 rcBladeSide(vec3 ro, vec3 rd, float side, float maxT, float pixA, float neonK, float fogK, vec3 haze, inout vec3 glow, out float tB) {
  tB = 1e4;
  float sx = rd.x * side;
  if (rd.z < 0.05 || sx <= 1e-4) return vec4(0.0);
  float ox = ro.x * side;
  float tA = max((0.55 - ox) / sx, 0.4);
  float tE = min((2.0 - ox) / sx, maxT);
  if (abs(rd.y) > 1e-4) {
    float ya = (1.55 - ro.y) / rd.y, yb = (8.25 - ro.y) / rd.y;
    tA = max(tA, min(ya, yb));
    tE = min(tE, max(ya, yb));
  }
  if (tA >= tE) return vec4(0.0);
  float off = side < 0.0 ? 0.32 : 0.68;
  float zf = u_frac.y + ro.z - off;
  int j0 = max(0, int(ceil(zf + rd.z * tA)));
  int j1 = min(39, int(floor(zf + rd.z * tE)));
  float invZ = 1.0 / rd.z;
  for (int j = j0; j <= j1; j++) {
    float t = (float(j) - zf) * invZ;
    vec3 q = ro + rd * t;
    float ax = q.x * side;
    vec4 b;
    float h;
    // the next forty blocks are searched, about as far as the towers are drawn, so a blade is there
    // from the far end of the canyon (its glow on the wall is drawn at any distance); over the last
    // few blocks it comes out of the haze rather than popping in
    float farK = 1.0 - smoothstep(31.0, 38.5, float(j) - zf);
    if (farK <= 0.0 || !rcBlade(u_cell.y + j, side, b, h)) continue;
    float fw = max(t * pixA, 1e-4);
    reNat = reNation(q.z);
    vec3 sc = neonSide(h * 2.9, side) * neonK;
    float fog = exp(-t * fogK);
    float flick = h > 0.93 ? 1.0 - 0.1 * u_highs * (0.5 + 0.5 * sin(u_time * 1.7 + h * 40.0)) : 1.0;
    vec2 hb = vec2((1.93 - b.x) * 0.5, (b.z - b.y) * 0.5);
    vec2 lp = vec2(ax - (b.x + 1.93) * 0.5, q.y - (b.y + b.z) * 0.5);
    float dB = sdBox2(lp, hb);
    if (dB > 0.6) continue;
    float dT = abs(sdBox2(lp, hb - 0.045));
    float nearK = smoothstep(0.4, 1.3, t);
    float hk = 0.3 * exp(-dT * 3.5) * (1.0 - smoothstep(0.3, 0.6, dB)) * fog * nearK * farK * (1.0 + 0.22 * u_bass);
    // two struts back to the wall
    float strut = boxAA(ax, 1.9, 2.0, fw) * (boxAA(q.y, b.y + 0.18, b.y + 0.25, fw) + boxAA(q.y, b.z - 0.25, b.z - 0.18, fw));
    float cov = clamp(0.5 - dB / fw, 0.0, 1.0);
    if (cov + strut > 0.0) {
      float tube = lineAA(dT, 0.012, fw) * flick;
      // the panel: one column of glyphs, as many rows as fit
      float pw = 2.0 * hb.x - 0.14;
      float rows = max(2.0, floor((2.0 * hb.y - 0.14) / (pw * 0.9)));
      vec2 pu = vec2((lp.x + hb.x - 0.07) / pw, (lp.y + hb.y - 0.07) / (2.0 * hb.y - 0.14));
      float inP = boxAA(pu.x, 0.0, 1.0, fw / pw) * boxAA(pu.y, 0.0, 1.0, fw / (2.0 * hb.y));
      float gfp = fw * rows / (2.0 * hb.y);
      float gy = pu.y * rows;
      float gr = hashI2(ivec2(int(floor(gy)), int(h * 997.0)));
      float gl = mix(gr < 0.12 ? 0.0 : rcGlyph(vec2(pu.x, fract(gy)), gr, 0.07, max(gfp, 0.03) * 1.3), 0.3, smoothstep(0.25, 0.8, gfp));
      vec3 c = vec3(0.018, 0.02, 0.026) * (0.6 + 0.4 * neonK) + sc * 0.05;
      c = mix(c, sc * 0.08 + (sc * 1.3 + 0.12) * gl * (0.9 + 0.12 * u_energy) * flick, inP);
      c += tubeGlow(sc, tube, dT) * 1.1 * (1.0 + 0.22 * u_bass);
      c = mix(vec3(0.03, 0.032, 0.04), c, cov / max(cov + strut, 1e-3));
      float a = min(1.0, cov + strut) * nearK * farK;
      glow += sc * hk * (1.0 - a);
      tB = t;
      return vec4(mix(haze, c, fog), a);
    }
    glow += sc * hk;
  }
  return vec4(0.0);
}
#endif

// Round, never-sub-pixel point light; rad = physical radius in world units.
float pointGlow(vec3 ro, vec3 rd, vec3 P, float maxT, float pixA, float rad) {
  vec3 d = P - ro;
  float tc = dot(d, rd);
  if (tc < 0.6 || tc > maxT) return 0.0;
  float perp = length(d - rd * tc);
  float r = max(rad, 1.3 * pixA * tc);
  float k = perp / r;
  float h = perp / (rad * 7.0);
  return (exp(-k * k) * (rad / r) + exp(-h * h) * 0.07 * (1.0 - smoothstep(12.0, 24.0, tc))) * smoothstep(1.2, 4.5, tc) * exp(-tc * 0.035);
}

// A pair of lights (head or tail lamps) at P +- e, sharing one projection.
float twinGlow(vec3 ro, vec3 rd, vec3 P, vec3 e, float maxT, float pixA, float rad) {
  vec3 d = P - ro;
  float tc = dot(d, rd);
  if (tc < 0.6 || tc > maxT) return 0.0;
  vec3 w = d - rd * tc;
  vec3 ep = e - rd * dot(e, rd);
  float r = max(rad, 1.3 * pixA * tc);
  vec3 a = w - ep;
  vec3 b = w + ep;
  float core = exp(-dot(a, a) / (r * r)) + exp(-dot(b, b) / (r * r));
  float hw = rad * 6.5;
  float halo = exp(-dot(w, w) / (hw * hw)) * 0.1 * (1.0 - smoothstep(12.0, 24.0, tc));
  return (core * (rad / r) + halo) * smoothstep(1.2, 4.5, tc) * exp(-tc * 0.035);
}

// Which vehicle a traffic slot holds: 0 low sleek car, 1 boxy cab, 2 long transit pod, 3 small drone.
float rcCarType(float r) {
  float t = fract(r * 23.7);
  return t < 0.5 ? 0.0 : t < 0.76 ? 1.0 : t < 0.88 ? 2.0 : 3.0;
}
float rcCarHalf(float typ) {
  return typ < 0.5 ? 0.31 : typ < 1.5 ? 0.27 : typ < 2.5 ? 0.72 : 0.15;
}

// A vehicle in its own frame (+z = nose): a hull box plus a cabin / roof piece, with a dark
// wet shell, a neon rim on its edges, lit glazing, lamps on the end faces and thrusters below.
// o = ray origin relative to the hull centre, d = ray direction. Returns colour and coverage;
// tH = distance along the ray.
vec4 rcVehicle(vec3 o, vec3 d, float typ, float h, float pixA, vec3 headC, out float tH) {
  tH = 1e4;
  vec3 hb = vec3(0.12, 0.04, 0.31);
  vec3 cc = vec3(0.0, 0.066, -0.05);
  vec3 cb = vec3(0.085, 0.028, 0.14);
  if (typ > 2.5) { hb = vec3(0.15, 0.02, 0.15); cc = vec3(0.0, -0.06, 0.0); cb = vec3(0.06, 0.04, 0.06); }
  else if (typ > 1.5) { hb = vec3(0.12, 0.10, 0.72); cc = vec3(0.0, 0.112, 0.0); cb = vec3(0.05, 0.014, 0.52); }
  else if (typ > 0.5) { hb = vec3(0.125, 0.095, 0.27); cc = vec3(0.0, 0.107, 0.07); cb = vec3(0.05, 0.013, 0.035); }
  vec3 sg = step(0.0, d) * 2.0 - 1.0;
  vec3 inv = sg / max(abs(d), vec3(1e-6));
  vec3 tA = (-o - hb * sg) * inv;
  vec3 tB = (-o + hb * sg) * inv;
  float tN = max(max(tA.x, tA.y), tA.z);
  float tF = min(min(tB.x, tB.y), tB.z);
  vec3 o2 = o - cc;
  vec3 tA2 = (-o2 - cb * sg) * inv;
  vec3 tB2 = (-o2 + cb * sg) * inv;
  float tN2 = max(max(tA2.x, tA2.y), tA2.z);
  float tF2 = min(min(tB2.x, tB2.y), tB2.z);
  float ch1 = tN > 0.3 ? tF - tN : 0.0;
  float ch2 = tN2 > 0.3 ? tF2 - tN2 : 0.0;
  if (max(ch1, ch2) <= 0.0) return vec4(0.0);
  bool top = ch2 > 0.0 && (ch1 <= 0.0 || tN2 < tN);
  if (top) { tN = tN2; tA = tA2; o = o2; hb = cb; }
  tH = tN;
  float cov = clamp(max(ch1, ch2) / (1.5 * pixA * tN), 0.0, 1.0);
  vec3 p = o + d * tN;
  vec3 n = -sg * step(tA.yzx, tA.xyz) * step(tA.zxy, tA.xyz);
  vec3 e = abs(p) / hb;
  float mid = e.x + e.y + e.z - max(e.x, max(e.y, e.z)) - min(e.x, min(e.y, e.z));

  float night = u_sky.x;
  float day = 0.9 + 2.6 * u_sky.z * (1.0 - night);
  float hp = fract(h * 7.3);
  vec3 paint = mix(vec3(0.045, 0.05, 0.065), hp < 0.5 ? vec3(0.14, 0.035, 0.045) : vec3(0.03, 0.09, 0.10), step(0.45, fract(h * 3.1)));
  if (typ > 0.5 && typ < 1.5) paint = vec3(0.21, 0.155, 0.03);
  if (typ > 1.5 && typ < 2.5) paint = vec3(0.13, 0.14, 0.15);
  vec3 neon = mix(vec3(0.10, 0.55, 0.65), vec3(0.75, 0.30, 0.32), u_pA.x);
  float up = max(n.y, 0.0);
  float side = abs(n.x);
  vec3 c = paint * (0.5 + 0.8 * up + 0.3 * side) * day;
  c += u_skyMid * 0.10 * up * (1.0 - night) + neon * (0.03 + 0.09 * night) * (0.35 + 0.65 * up);
  c += mix(neon, vec3(0.8, 0.9, 1.0), 0.3) * smoothstep(0.78, 1.0, mid) * (0.10 + 0.26 * night);
  vec3 cabin = hp < 0.6 ? vec3(1.0, 0.74, 0.44) : vec3(0.55, 0.88, 1.0);
  float ax = e.x;
  float ay = p.y / hb.y;
  float zl = p.z / hb.z;
  if (top) {
    if (typ < 0.5) c = vec3(0.02, 0.03, 0.04) + cabin * (0.26 + 0.26 * side) * step(abs(zl), 0.86) + neon * 0.12 * up;   // canopy, lit from inside
    else if (typ < 1.5) c = vec3(1.0, 0.72, 0.22) * 1.2;                         // the cab's roof lamp
    else if (typ > 2.5) c = vec3(1.0, 0.70, 0.32) * (0.65 + 0.35 * side);         // the drone's lit pouch
  } else {
    if (typ > 0.5 && typ < 2.5) {
      // glazing along the sides and across the ends
      float band = step(0.08, ay) * step(ay, 0.74);
      float win = typ < 1.5
        ? step(-0.55, zl) * step(zl, 0.72) * step(0.07, abs(zl - 0.08))
        : mix(step(0.14, fract(p.z * 6.5)), 0.86, smoothstep(0.25, 0.8, pixA * tN * 20.0)) * step(abs(zl), 0.95);
      float gl = band * (side * win + abs(n.z) * step(ax, 0.8));
      c = mix(c, vec3(0.02, 0.025, 0.03) + cabin * (typ < 1.5 ? 0.5 : 0.75), gl);
      // the pod's coloured waistband, the cab's dark sill
      if (typ > 1.5) c = mix(c, neonPalette(h * 5.1) * (0.25 + 0.3 * night), side * step(abs(ay + 0.38), 0.13));
      else c *= 1.0 - 0.6 * side * step(ay, -0.45);
    }
    if (n.z > 0.5) c += headC * 1.7 * step(0.5, ax) * step(ax, 0.9) * step(abs(ay + 0.1), typ < 0.5 ? 0.6 : 0.3);
    if (n.z < -0.5) c += vec3(1.0, 0.13, 0.16) * 1.4 * step(ax, 0.9) * (typ < 0.5 ? step(abs(ay), 0.45) : step(0.5, ax) * step(abs(ay + 0.1), 0.3));
    if (n.y < -0.5) {
      // thrusters under the hull
      vec2 q = vec2(e.x, abs(zl) - 0.55);
      vec3 thr = fract(h * 5.1) < 0.5 ? vec3(0.35, 0.85, 1.0) : vec3(1.0, 0.6, 0.25);
      c += thr * 1.1 * exp(-(q.x * q.x * 1.6 + q.y * q.y * 14.0));
    }
    if (typ > 2.5 && n.y > 0.5) {
      // four rotor wells
      vec2 q = abs(p.xz) - 0.085;
      c = mix(c, vec3(0.008), 1.0 - smoothstep(0.035, 0.05, length(q)));
    }
  }
  return vec4(c, cov);
}

// Sky traffic. Each lane is a line; a branch-free test over all lanes finds the few a pixel can
// see at all, then the nearest vehicle on each is lit and, close enough, drawn as a hull.
// Returns the additive light; body = the nearest hull (colour, coverage), bodyT = its distance.
// cy / fy: the camera block and fraction along the corridor the traffic flies in (cy / fy, or a
// turn's boulevard); side: false leaves out the cross traffic and the motorcade (the boulevard has neither).
vec3 evalFlyers(vec3 ro, vec3 rd, float maxT, float pixA, float thin, int cy, float fy, bool side, out vec4 body, out float bodyT) {
  vec3 acc = vec3(0.0);
  body = vec4(0.0);
  bodyT = 1e4;
  float density = u_pA.z * thin;
  float dXY = max(dot(rd.xy, rd.xy), 1e-6);
  float invXY = 1.0 / dXY;
  float invYZ = 1.0 / max(dot(rd.yz, rd.yz), 1e-6);
  float coneK = (0.3 + 0.7 * u_rcEnv.w) * 0.5;
  float tMax = min(maxT + 4.0, 40.0);
  float candT = 1e4;        // the nearest hull this ray could touch, drawn once at the end
  vec3 candO = vec3(0.0);
  vec3 candD = vec3(0.0);
  vec3 candK = vec3(0.0);

  // 1. Along the canyon: oncoming on the left (headlights), departing on the right (tail lights).
  //    Four heights, clear of the camera's own altitude so nothing brushes past the lens.
  vec4 laneY = vec4(1.9, 4.2, 7.9, 10.1) + (fract(vec4(0.0, 0.37, 0.74, 0.11) + u_seed.x) - 0.5) * 0.8;
  vec4 laneX = 0.95 + 0.55 * fract(vec4(0.0, 0.618, 0.236, 0.854) + u_seed.y);
  vec4 oy = ro.y - laneY;
  vec4 sA = ro.x * rd.x + oy * rd.y;
  vec4 sB = laneX * rd.x;
  vec4 oy2 = oy * oy;
  vec4 tL = -(sA + sB) * invXY;
  vec4 tR = -(sA - sB) * invXY;
  vec4 oxL = ro.x + laneX;
  vec4 oxR = ro.x - laneX;
  vec4 d2L = oxL * oxL + oy2 - tL * tL * dXY;
  vec4 d2R = oxR * oxR + oy2 - tR * tR * dXY;
  vec4 rL = max(vec4(0.3), 4.0 * pixA * tL);
  vec4 rR = max(vec4(0.3), 4.0 * pixA * tR);
  vec4 on = lowP ? vec4(1.0, 1.0, 0.0, 0.0) : vec4(1.0);
  vec4 mL = step(d2L, rL * rL) * step(vec4(0.6), tL) * step(tL, vec4(tMax)) * on;
  vec4 mR = step(d2R, rR * rR) * step(vec4(0.6), tR) * step(tR, vec4(tMax)) * on;
  if (dot(mL + mR, vec4(1.0)) > 0.0) {
    for (int j = 0; j < 8; j++) {
      int i = j & 3;
      bool left = j < 4;
      if ((left ? mL[i] : mR[i]) < 0.5) continue;
      float fi = float(i);
      float side = left ? -1.0 : 1.0;
      float cx = side * laneX[i];
      float ly = laneY[i];
      float tl = left ? tL[i] : tR[i];
      float d2 = left ? d2L[i] : d2R[i];
      int n = 330 - i * 30;                   // spacing = 1024 / n: integer slots stay exact
      float spacing = 1024.0 / float(n);
      float speed = left ? -(0.44 + fi * 0.14) : 0.7 + fi * 0.22;
      int A = cy * n;
      int key = i * 31 + (left ? 5 : 12);
      float q0 = float(A & 1023) / 1024.0 + (ro.z + fy - u_time * speed) / spacing;   // the camera's own slot coordinate
      float kz = rd.z / spacing;
      float q = q0 + kz * tl;
      float fq = floor(q);
      float rnd = hashI2(ivec2((A >> 10) + int(fq), key));
      float farK = 1.0 - smoothstep(20.0, 38.0, tl);
      if (rnd <= density) {
        float vis = min(1.0, (density - rnd) * 12.0);   // as the traffic thickens or thins, cars fade in and out
        float typ = rcCarType(rnd);
        float hl = rcCarHalf(typ);
        float zAt = ro.z + rd.z * tl;
        float zc = zAt - (q - fq - 0.5) * spacing;
        vec3 lc = left
          ? mix(vec3(0.80, 0.95, 1.0), vec3(1.0, 0.86, 0.64), fract(rnd * 9.3))
          : mix(vec3(1.0, 0.16, 0.20), vec3(1.0, 0.42, 0.16), fract(rnd * 5.7));
        // the lamps on the end that faces the camera
        acc += lc * twinGlow(ro, rd, vec3(cx, ly, zc - hl), vec3(typ > 2.5 ? 0.0 : 0.085, 0.0, 0.0), maxT, pixA, 0.028) * (typ > 2.5 ? 0.9 : 1.6) * farK * vis;
#ifndef RC_LOW
        // a short headlight cone in the wet air ahead of the nose, and a soft glow under the hull
        float sAh = (zAt - zc) * side - hl;
        float room = 0.5 * spacing - hl;
        if (sAh > 0.0 && sAh < room) {
          float w = 0.05 + 0.16 * sAh;
          vec3 hc = left ? lc : vec3(1.0, 0.9, 0.74);
          acc += hc * (exp(-d2 / (w * w)) * (0.05 / w) * min(sqrt(invXY), 4.0) * smoothstep(0.0, 0.12, sAh) * (1.0 - sAh / room) * coneK * farK * vis * smoothstep(1.2, 4.5, tl));
        }
        vec3 du = vec3(cx, ly - 0.14, zc) - ro;
        float tu = dot(du, rd);
        vec3 wu = du - rd * tu;
        acc += (fract(rnd * 5.1) < 0.5 ? vec3(0.35, 0.85, 1.0) : vec3(1.0, 0.6, 0.25)) * (exp(-dot(wu, wu) * 80.0) * 0.22 * (1.0 + 0.25 * u_bass) * vis * farK * smoothstep(1.2, 4.5, tu));
        // a fading ribbon of light behind it along its lane: red behind departing tail lights,
        // cyan behind oncoming spinners
        float sT = -(zAt - zc) * side - hl;
        if (sT > 0.0 && sT < room) {
          float rw = max(0.016, 1.2 * pixA * tl);
          vec3 rc = left ? mix(vec3(0.35, 0.85, 1.0), lc, 0.35) : lc;
          acc += rc * (exp(-d2 / (rw * rw)) * (0.016 / rw) * exp(-sT * 1.6) * smoothstep(0.0, 0.1, sT) * (1.0 - sT / room) * 0.7 * farK * vis * smoothstep(1.2, 4.5, tl));
        }
#endif
      }
      // hulls: the stretch of the ray inside this lane's tube says which slot it can touch first
      vec2 sgx = step(0.0, rd.xy) * 2.0 - 1.0;
      vec2 ivx = sgx / max(abs(rd.xy), vec2(1e-6));
      vec2 oc = vec2(cx, ly) - ro.xy;
      vec2 ta = (oc - vec2(0.17, 0.15) * sgx) * ivx;
      vec2 tb = (oc + vec2(0.17, 0.15) * sgx) * ivx;
      float tIn = max(max(ta.x, ta.y), 0.3);
      float tOut = min(min(tb.x, tb.y), maxT);
      if (tIn < tOut && tIn < 26.0) {
        float qb = q0 + kz * tOut;
        float k = floor(q0 + kz * tIn + 0.26);
        float qa = q0 + kz * tIn;
        for (int c = 0; c < 2; c++) {
          if (k + 0.26 > qb) break;
          float r2 = hashI2(ivec2((A >> 10) + int(k), key));
          float ty2 = rcCarType(r2);
          float hq = rcCarHalf(ty2) / spacing;
          if (r2 <= density && qa < k + 0.5 + hq && qb > k + 0.5 - hq) {
            // this hull is in the ray's way: keep it if it is the nearest so far
            if (tIn < candT) {
              candT = tIn;
              candO = vec3(-oc.x, -oc.y, (q0 - k - 0.5) * spacing * side);
              candD = vec3(rd.xy, rd.z * side);
              candK = vec3(ty2, r2, min(1.0, (density - r2) * 12.0));
            }
            break;
          }
          k += 1.0;
        }
      }
    }
  }

  // 2. Cross traffic on the side avenues (every 6th block), plus the rare courier
  int m = cy % 6;
  float aveB = float((cy - m) / 6);
  float invZ = 1.0 / max(rd.z, 1e-3);
  vec4 k0 = vec4(0.0, 1.0, 2.0, 3.0);
  float cth = u_rc.w > 90.0 ? 0.07 : 0.035;   // ~3.5% of avenues carry the courier (doubled after 90 min)
  vec4 zA1 = 6.0 * k0 + (0.5 - float(m) - fy);
  vec4 zA2 = zA1 + 24.0;
  vec4 a1 = fract((aveB + k0) * 0.618034);
  vec4 a2 = fract((aveB + 4.0 + k0) * 0.618034);
  vec4 c1 = step(fract((aveB + k0) * 0.7548777), vec4(cth));
  vec4 c2 = step(fract((aveB + 4.0 + k0) * 0.7548777), vec4(cth));
  // altitudes in the gaps between the canyon lanes, so crossing vehicles never meet one
  vec4 alt1 = mix(2.6 + 3.6 * a1 + step(0.25, a1) * 1.6 + step(0.75, a1) * 1.8 + step(0.9, a1) * 1.66, 2.8 + 0.6 * a1, c1);
  vec4 alt2 = mix(2.6 + 3.6 * a2 + step(0.25, a2) * 1.6 + step(0.75, a2) * 1.8 + step(0.9, a2) * 1.66, 2.8 + 0.6 * a2, c2);
  vec4 tz1 = (zA1 - ro.z) * invZ;
  vec4 tz2 = (zA2 - ro.z) * invZ;
  vec4 mA1 = step(abs(ro.y + rd.y * tz1 - alt1), max(0.3 + 0.45 * c1, 4.0 * pixA * tz1) * 1.3) * step(vec4(1.5), zA1) * step(tz1, vec4(maxT + 4.0));
  vec4 mA2 = step(abs(ro.y + rd.y * tz2 - alt2), max(0.3 + 0.45 * c2, 4.0 * pixA * tz2) * 1.3) * step(tz2, vec4(maxT + 4.0)) * (lowP ? vec4(0.0) : vec4(1.0, 1.0, 1.0, 0.0));
  if (side && dot(mA1 + mA2, vec4(1.0)) > 0.0) {
    for (int k = 0; k < 7; k++) {
      int kk = k & 3;
      bool nearHalf = k < 4;
      if ((nearHalf ? mA1[kk] : mA2[kk]) < 0.5) continue;
      float zA = nearHalf ? zA1[kk] : zA2[kk];
      float alt = nearHalf ? alt1[kk] : alt2[kk];
      bool courier = (nearHalf ? c1[kk] : c2[kk]) > 0.5;
      if (abs(zA - u_rcTurn.x) < u_rcTurn.y + 0.5 || zA < u_rcTurn.w) continue; // its side avenue is closed round a turn
      int ave = (cy - m) / 6 + k;
      vec2 o = ro.yz - vec2(alt, zA);
      float tl = -dot(o, rd.yz) * invYZ;
      if (tl < 0.6 || tl > maxT + 4.0) continue;
      vec2 dl = o + rd.yz * tl;
      float reach = max(courier ? 0.75 : 0.3, 4.0 * pixA * tl);
      float d2 = dot(dl, dl);
      if (d2 > reach * reach) continue;
      float xAt = ro.x + rd.x * tl;
      if (abs(xAt) > 7.5) continue;
      float typ = 3.0;
      float dir = 1.0;
      float xc;
      float cvis = 1.0;
      float hc = 0.37;
      // two lamps per vehicle: (position offset from its centre, radius), colour and strength
      vec4 lampA = vec4(0.0, 0.1, 0.0, 0.04);
      vec4 lampB = vec4(0.0, -0.11, 0.0, 0.07);
      vec3 colA = vec3(0.30, 1.0, 0.45);
      vec3 colB = vec3(1.0, 0.70, 0.32) * 2.2;
      if (courier) {
        // Diplomatic courier drone: a slow green lamp over its warm, lit pouch, crossing slowly
        xc = (fract(u_time * 0.022 + hashI(ave)) - 0.5) * 15.0;
        colA *= 2.0 * (0.35 + 0.65 * smoothstep(0.55, 1.0, sin(u_time * 2.1)));
      } else {
        dir = hashI(ave * 29 + 3) > 0.5 ? 1.0 : -1.0;
        float spd = (0.6 + hashI(ave * 41) * 0.7) * dir;
        float xq = (xAt - u_time * spd) / 4.6;
        float fx = floor(xq);
        hc = hashI2(ivec2(int(fx), ave));
        if (hc > density * 0.9) continue;
        cvis = min(1.0, (density * 0.9 - hc) * 12.0);
        xc = xAt - (xq - fx - 0.5) * 4.6;
        typ = rcCarType(hc);
        float hl = rcCarHalf(typ);
        vec3 cc = dir > 0.0 ? vec3(0.45, 0.92, 1.0) : vec3(1.0, 0.55, 0.22);
        // seen side-on: the head lamp at the nose, the tail lamp behind
        lampA = vec4(dir * hl, 0.0, 0.0, 0.035);
        lampB = vec4(-dir * hl, 0.0, 0.0, 0.03);
        colA = cc * 1.7 * cvis;
        colB = vec3(1.0, 0.16, 0.2) * 0.9 * cvis;
#ifndef RC_LOW
        float sAh = (xAt - xc) * dir - hl;
        if (sAh > 0.0 && sAh < 1.6) {
          float w = 0.05 + 0.16 * sAh;
          acc += cc * (exp(-d2 / (w * w)) * (0.05 / w) * smoothstep(0.0, 0.12, sAh) * (1.0 - sAh / 1.6) * coneK * cvis * smoothstep(1.2, 4.5, tl) * exp(-tl * 0.035));
        }
#endif
      }
      vec3 pc = vec3(xc, alt, zA);
      acc += colA * pointGlow(ro, rd, pc + lampA.xyz, maxT, pixA, lampA.w) + colB * pointGlow(ro, rd, pc + lampB.xyz, maxT, pixA, lampB.w);
      // its hull, where the ray passes through its place in the cross street
      if (abs(xAt - xc) < rcCarHalf(typ) + 0.1 && d2 < 0.04 && tl < min(candT, 27.0)) {
        candT = tl;
        candO = vec3(ro.z - zA, ro.y - alt, (ro.x - xc) * dir);
        candD = vec3(rd.z, rd.y, rd.x * dir);
        candK = vec3(typ, hc, cvis);
      }
    }
  }
  // 3. Very rarely, a motorcade down the open middle of the avenue, oncoming, just above or below the
  //    camera: outrider drones with strobes front and back, cars, the long limousine pod in the middle.
  //    Half as big again as everyday traffic (MS), in looser order.
  const float MS = 1.5;
  const float MGAP = 2.1;
  float candMot = 0.0;
  if (side && u_rcMot.x > 0.0) {
    float my = ro.y + u_rcMot.z;
    float oyM = ro.y - my;
    float tl = -(ro.x * rd.x + oyM * rd.y) * invXY;
    float d2 = ro.x * ro.x + oyM * oyM - tl * tl * dXY;
    float reach = max(0.9 * MS, 6.0 * pixA * tl);
    if (tl > 0.6 && tl < maxT + 4.0 && d2 < reach * reach) {
      float z0 = ro.z + u_rcMot.y;
      float zAt = ro.z + rd.z * tl;
      float strobe = u_time * 3.3;
      for (int v = 0; v < 9; v++) {
        float zc = z0 + float(v) * MGAP;
        if (abs(zAt - zc) > 3.2 * MS + 6.0 * pixA * tl) continue;
        // the order of march: drones, two cars, the limousine pod, two cars, drones
        float typ = (v == 0 || v == 1 || v == 7 || v == 8) ? 3.0 : (v == 4 ? 2.0 : 0.0);
        float hl = rcCarHalf(typ) * MS;
        float fv = float(v);
        vec3 pc = vec3(0.0, my, zc);
        float far = (1.0 - smoothstep(26.0, 40.0, zc - ro.z)) * u_rcMot.x;
        // head lamps, white and bright, on the nose facing the camera
        acc += vec3(0.85, 0.95, 1.0) * twinGlow(ro, rd, pc - vec3(0.0, 0.0, hl), vec3(typ > 2.5 ? 0.06 : 0.09, 0.0, 0.0) * MS, maxT, pixA, 0.03 * MS) * 1.9 * far;
        // neon underglow, a different colour down the column
        vec3 nc = neonPalette(fract(u_rcMot.w + fv * 0.13));
        acc += nc * 1.6 * pointGlow(ro, rd, pc + vec3(0.0, -0.16 * MS, 0.0), maxT, pixA, (0.05 + 0.04 * step(1.5, typ)) * MS) * far;
        if (typ > 2.5) {
          // outriders: red and blue strobes, taking turns
          float ph = fract(strobe + fv * 0.5);
          float onR = step(ph, 0.18), onB = step(0.5, ph) * step(ph, 0.68);
          acc += vec3(1.6, 0.12, 0.15) * 3.0 * onR * pointGlow(ro, rd, pc + vec3(-0.1, 0.06, 0.0) * MS, maxT, pixA, 0.035 * MS) * far;
          acc += vec3(0.2, 0.35, 1.8) * 3.0 * onB * pointGlow(ro, rd, pc + vec3(0.1, 0.06, 0.0) * MS, maxT, pixA, 0.035 * MS) * far;
        } else {
          // two small gold pennant lamps on the front corners
          acc += vec3(1.5, 1.05, 0.35) * twinGlow(ro, rd, pc + vec3(0.0, 0.07 * MS, -hl + 0.05), vec3(0.12 * MS, 0.0, 0.0), maxT, pixA, 0.018 * MS) * 1.3 * far;
        }
        // its hull, if the ray is inside the column's tube where this vehicle is
        if (abs(zAt - zc) < hl + 0.15 * MS && d2 < 0.06 * MS * MS && tl < min(candT, 30.0)) {
          candT = tl;
          // in the vehicle's own frame, shrunk by MS: the hull comes out MS times its usual size
          candO = vec3(ro.x, ro.y - my, -(ro.z - zc)) / MS;
          candD = vec3(rd.x, rd.y, -rd.z);
          candK = vec3(typ, fract(u_rcMot.w * 7.0 + fv * 0.31), far);
          candMot = 1.0;
        }
      }
    }
  }
  if (candT < 1e3) {
    float tb;
    vec4 b = rcVehicle(candO, candD, candK.x, candK.y, pixA, vec3(1.0, 0.93, 0.8), tb);
    tb *= mix(1.0, MS, candMot);
    b.w *= candK.z * smoothstep(mix(2.6, 1.0, candMot), mix(5.5, 2.2, candMot), tb) * (1.0 - smoothstep(18.0, 26.0, tb));
    if (b.w > 0.0 && tb < maxT) { body = b; bodyT = tb; }
  }
  return acc;
}

// Slow advertising airship drifting down the canyon: one slot per 512 blocks.
vec4 evalAirship(vec3 ro, vec3 rd, float maxT, float pixA, out float tShip) {
  tShip = 1e4;
  float drift = u_time * 0.14;
  int base = u_cell.y - int(drift);
  int slot0 = base >> 9;
  for (int s = 0; s < 2; s++) {
    int slot = slot0 + s;
    float h = hashI(slot * 13 + 101);
    if (h < 0.3) continue;
    float zr = float(slot * 512 - u_cell.y) + 40.0 + fract(h * 7.3) * 380.0 + drift - u_frac.y;
    if (zr < -12.0 || zr > 60.0) continue;
    // Small enough to fit whole in the open avenue, so its cigar shape and tail always read
    vec3 C = vec3(sin(u_time * 0.013 + h * 6.0) * 0.12, 10.2 + fract(h * 5.9) * 1.6, zr);
    vec3 R = vec3(1.55, 0.31, 0.31);   // ~5:1
    // bounding sphere first: nothing to do for almost every pixel
    vec3 dc = C - ro;
    float tb = dot(dc, rd);
    if (length(dc - rd * tb) > 2.0 + 4.0 * pixA * max(tb, 0.0)) continue;
    // Never presented at the very start of a session: it emerges from the haze later
    float appear = smoothstep(2.5, 4.5, u_rc.w);
    if (appear <= 0.0) continue;
    float tailS = fract(h * 11.7) > 0.5 ? 1.0 : -1.0;
    // Cruciform tail fins at one end, cut by the plane through the hull axis
    float finA = 0.0;
    vec3 finC = vec3(0.0);
    if (abs(rd.z) > 1e-3) {
      float tf = (C.z - ro.z) / rd.z;
      if (tf > 0.5 && tf < maxT) {
        vec3 q = ro + rd * tf - C;
        float fw = max(tf * pixA, 1e-3);
        float f = (q.x * tailS - 1.12) / 0.5;   // 0 at the fin root, 1 at the trailing edge
        float span = 0.6 * R.y + 0.3 * clamp(f, 0.0, 1.0);
        finA = boxAA(q.x * tailS, 1.12, 1.62, fw) * boxAA(abs(q.y), 0.0, span, fw);
        float rim = boxAA(abs(q.y), span - 0.05, span, fw) + boxAA(q.x * tailS, 1.56, 1.62, fw);
        finC = vec3(0.06, 0.065, 0.075) + u_horizon * 0.14 + vec3(0.5, 0.62, 0.7) * rim * 0.2;
        if (finA > 0.0 && tf < tShip) tShip = tf;
      }
    }
    vec3 oc = (ro - C) / R;
    vec3 dr = rd / R;
    float a = dot(dr, dr);
    float b = dot(oc, dr);
    float c = dot(oc, oc) - 1.0;
    float disc = b * b - a * c;
    // nav lights are drawn even outside the hull
    vec3 navc = vec3(0.0);
    for (int k = 0; k < 3; k++) {   // port red, starboard green, warm gondola lamp
      vec3 off = k == 0 ? vec3(-1.56, 0.0, -0.05) : k == 1 ? vec3(1.56, 0.0, -0.05) : vec3(-0.25 * tailS, -0.35, 0.0);
      vec3 lc = k == 0 ? vec3(1.0, 0.2, 0.22) : k == 1 ? vec3(0.3, 1.0, 0.5) : vec3(1.0, 0.8, 0.55);
      navc += lc * pointGlow(ro, rd, C + off, maxT, pixA, k == 2 ? 0.045 : 0.03) * 2.2;
    }
    navc *= appear;
    float tE = disc > 0.0 ? (-b - sqrt(disc)) / a : -1.0;
    if (tE < 0.5 || tE > maxT) return vec4(finC * finA * appear + navc, finA * appear);
    tShip = tE;
    vec3 P = ro + rd * tE;
    vec3 L = (P - C) / R;
    vec3 N = normalize(L / R);
    float night = u_sky.x;
    vec3 hull = vec3(0.035, 0.04, 0.05) + u_skyMid * 0.25 * max(N.y, 0.0);
    hull += mix(vec3(0.9, 0.45, 0.2), vec3(0.2, 0.6, 0.7), u_pA.x) * max(-N.y, 0.0) * 0.3 * (0.4 + night);
    hull += (u_horizon * 0.25 + vec3(0.10, 0.12, 0.14)) * pow(1.0 - abs(dot(N, rd)), 3.0);
    // Glowing side panel with slowly drifting invented glyphs
    float fp = tE * pixA * 36.0;
    // belly: a row of warm cabin windows seen from below
    float gond = smoothstep(-0.78, -0.9, L.y) * (1.0 - smoothstep(0.2, 0.26, abs(L.x)));
    hull += vec3(1.0, 0.78, 0.5) * gond * mix(0.25, 0.6, step(0.45, fract(L.x * 24.0))) * (1.0 - smoothstep(0.5, 1.5, fp));
    if (abs(L.y) < 0.4 && abs(L.x) < 0.5 && L.z < 0.0) {
      vec2 pu = vec2(L.x * 2.0 + u_time * 0.03, L.y * 1.25 + 0.5);
      float gl = mix(step(0.45, hashI(int(floor(pu.x * 7.0)) + int(h * 97.0))) * step(abs(pu.y - 0.5), 0.22), 0.3, smoothstep(0.2, 0.6, fp * 3.5));   // drifting word-blocks
      float edge = smoothstep(0.4, 0.33, abs(L.y)) * smoothstep(0.5, 0.43, abs(L.x));
      hull += neonPalette(h * 2.3) * (0.18 + gl * 0.75) * edge * mix(0.5, 1.0, night) * (1.0 - 0.35 * u_rcB.y);
    }
    float cover = clamp(disc / (a * max(fp * 0.04, 0.002)), 0.0, 1.0);
    hull = mix(finC, hull, cover);
    cover = max(cover, finA);
    return vec4(hull * cover * appear + navc, cover * appear);
  }
  return vec4(0.0);
}

// Sweeping searchlights in the haze (screen space). The salute crosses them in gold.
vec3 evalSearchlights(vec2 sp, float hitT) {
  vec3 beams = vec3(0.0);
  float fogMask = 1.0 - exp(-hitT * 0.065);
  float sal = u_rcB.x;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float sgn = fi == 0.0 ? -1.0 : 1.0;
    float sweep = sgn * 0.12 + sin(u_time * (0.1 + fi * 0.035) + fi * 3.1 + u_seed.z * 6.0) * 0.3;
    float angle = mix(sweep, -sgn * 0.36, sal);   // salute: a V crossing high in the sky slot
    vec2 origin = vec2(sgn * mix(0.6, 0.48, sal), -0.62);
    vec2 d = sp - origin;
    float a2 = angle * angle;   // |angle| < 0.45 rad: these series are sin and cos to well under a pixel
    vec2 dir = vec2(angle * (1.0 - a2 * (1.0 / 6.0) + a2 * a2 * (1.0 / 120.0)), 1.0 - a2 * 0.5 + a2 * a2 * (1.0 / 24.0));
    float along = dot(d, dir);
    if (along > 0.0) {
      float perp = abs(d.x * dir.y - d.y * dir.x);
      float width = 0.012 + along * 0.07;
      float cone = exp(-(perp / width) * (perp / width) - along * mix(1.25, 0.55, sal));
      vec3 beamCol = fi == 0.0 ? mix(vec3(0.24, 0.80, 0.95), u_accent, 0.3) : mix(vec3(1.0, 0.64, 0.28), u_horizon, 0.35);
      beamCol = mix(beamCol, vec3(1.0, 0.78, 0.42), sal);
      beams += beamCol * cone * (0.16 + u_energy * 0.07 + sal * 0.2) * mix(fogMask, max(fogMask, 0.6), sal);
    }
  }
  return beams;
}

// The canyon's air, by height: warm amber / magenta steam rising out of the deep streets (one
// drifting noise tap, swelling a little with the bass), cool indigo rain fog high up.
vec3 rcFog(vec3 haze, vec3 deep, vec3 p, float night) {
  vec3 f = mix(haze, deep, smoothstep(2.0, -12.0, p.y));
#ifndef RC_LOW
  float zl = (float(u_cell.y & 3) + p.z + u_frac.y) * 0.25;
  float plume = noiset(vec2(p.x * 0.3 - p.y * 0.06 + u_time * 0.03, zl - u_time * 0.01), ivec2(0, u_cell.y >> 2));
  float k = smoothstep(2.0, -6.0, p.y) * (0.45 + 0.55 * plume) * (1.0 + 0.22 * u_bass);
  vec3 steam = mix(vec3(0.62, 0.30, 0.10), vec3(0.55, 0.12, 0.34), plume) * (0.3 + 0.7 * night);
  f = mix(f, steam, clamp(k * 0.42, 0.0, 0.6));
  f += vec3(0.02, 0.04, 0.09) * smoothstep(9.0, 22.0, p.y) * night;
#endif
  return f;
}

// Far beyond the canyon: one or two colossal stepped arcologies in the haze, dotted with slow red
// aviation lamps, under storm cloud lit from below by the city. Only sky pixels pay for it.
vec3 rcSkyline(vec3 col, vec3 rd, vec3 haze, vec3 neonHaze, float night, float pixA, float wx) {
  float iz = 1.0 / max(rd.z, 0.2);
  vec2 a = vec2(rd.x, rd.y) * iz;   // direction on a far screen
  int era = u_cell.y / 1600;        // the skyline changes very slowly over a long flight
  for (int i = 0; i < 2; i++) {
    float h = hashI(era * 7 + i * 3 + int(u_seed.z * 311.0));
    if (i == 1 && h < 0.45) break;
    float cx = (i == 0 ? -0.06 : 0.0) + (h - 0.5) * (i == 0 ? 0.22 : 0.6);
    float apex = 0.17 + 0.12 * fract(h * 7.3) - 0.05 * float(i);
    float base = -0.05;
    float hw = 0.2 + 0.12 * fract(h * 3.7) - 0.05 * float(i);
    float s = clamp((a.y - base) / (apex - base), 0.0, 1.0);
    float tiers = 5.0 + floor(fract(h * 11.0) * 4.0);
    float w = hw * (1.0 - floor(s * tiers) / tiers) * (0.96 + 0.04 * fract(s * tiers));
    float dx = abs(a.x - cx);
    float spire = lineAA(dx, 0.0015, pixA * iz) * step(apex, a.y) * step(a.y, apex + 0.07);
    float body = clamp((w - dx) / (pixA * iz) + 0.5, 0.0, 1.0) * step(a.y, apex) * step(base - 0.2, a.y);
    float m = max(body, spire);
    if (m <= 0.0) continue;
    float far = 0.62 - 0.1 * float(i);
    vec3 sil = mix(haze * 0.42, haze, s * 0.35) + neonHaze * (0.25 + 0.35 * night) * (1.0 - s) * 0.6;
    // a few lit floors in bands, and the aviation lamps on a coarse lattice over its faces
    float band = step(0.82, fract(s * tiers * 3.0)) * step(0.5, hashI(int(floor(s * tiers * 3.0)) + i * 50));
    sil += vec3(1.0, 0.7, 0.42) * band * 0.05 * night;
    vec2 g = vec2((a.x - cx) * 40.0, a.y * 40.0);
    vec2 gc = floor(g) + 0.5;
    vec2 gd = (g - gc) / 40.0;
    float lamp = step(abs(gc.x / 40.0), w - 0.004) * step(gc.y / 40.0, apex) * step(0.72, hashI2(ivec2(gc) + ivec2(i * 91, era)));
    float pulse = 0.6 + 0.4 * sin(u_time * 0.7 + hashI2(ivec2(gc)) * 6.28);
    float r = 1.4 * pixA * iz;
    sil += vec3(1.0, 0.12, 0.14) * lamp * pulse * exp(-dot(gd, gd) / (r * r)) * (0.5 + 0.8 * night);
    col = mix(col, sil, m * far);
  }
  // storm cloud over the city, lit from underneath by its neon
  if (rd.y > 0.0) {
    float n = noiset(vec2(a.x * 2.4 + u_time * 0.004, a.y * 5.0), ivec2(11, 3)) * 0.65 + noiset(vec2(a.x * 6.3 - u_time * 0.006, a.y * 12.0), ivec2(5, 29)) * 0.35;
    float cl = smoothstep(0.42, 0.78, n) * smoothstep(0.03, 0.14, rd.y) * (1.0 - smoothstep(0.38, 0.7, rd.y));
    float amt = wx > 2.5 ? 0.3 : wx < 0.5 ? 0.55 : 1.0;
    vec3 under = neonHaze * (0.5 + 0.9 * night) + vec3(0.10, 0.03, 0.08) * night;
    col = mix(col, mix(col * 0.7, under, 0.55 * (1.0 - smoothstep(0.05, 0.4, rd.y))), cl * amt);
  }
  return col;
}

// Shiny pass: an elevated maglev line low down each side of the avenue, a concrete beam with a neon strip
// under it and a lamp every block, and now and then a train gliding along it (oncoming on the right,
// departing on the left). Lines parallel to the avenue, found by closest approach like the traffic.
// zr = the camera's fraction along its block; returns colour and coverage, tR the distance.
vec4 rcRail(vec3 ro, vec3 rd, float maxT, float pixA, float zr, float night, float neonK, out float tR) {
  tR = 1e4;
  vec4 res = vec4(0.0);
  vec2 d = rd.xy;
  float dd = max(dot(d, d), 1e-6);
  for (int k = 0; k < 2; k++) {
    float side = k == 0 ? -1.0 : 1.0;
    vec2 o = ro.xy - vec2(side * 1.74, 1.3);
    float tl = -dot(o, d) / dd;
    if (tl < 0.4 || tl > maxT || tl > tR) continue;
    vec2 c = o + d * tl;
    float fw = max(pixA * tl, 1e-4);
    float zAt = ro.z + rd.z * tl;
    // the train: one every 150 s on each side (150 divides the clock's wrap), six cars long
    float tau = mod(u_time + (side > 0.0 ? 0.0 : 75.0), 150.0);
    float head = side > 0.0 ? 52.0 - 4.2 * tau : -8.0 + 3.6 * tau;   // camera-relative
    float rel = side > 0.0 ? zAt - head : head - zAt;                // 0 at the nose, growing toward the tail
    bool inTrain = rel > 0.0 && rel < 7.2 && tau < 40.0;
    float rad = inTrain ? 0.2 : 0.085;
    float dist = length(c * vec2(1.0, inTrain ? 1.0 : 1.6));
    float cov = clamp((rad + fw * 0.7 - dist) / (fw * 1.4), 0.0, 1.0);
    if (cov <= 0.0) {
      // the beam's lamps and its strip glow a little beyond it, in the rain haze
      float g = exp(-dist * dist * 260.0) * 0.06 * neonK;
      res.rgb += mix(vec3(0.2, 0.85, 1.0), vec3(1.0, 0.3, 0.75), step(0.0, side)) * g;
      continue;
    }
    vec3 colR;
    if (inTrain) {
      float car = fract(rel / 1.2);
      float gap = smoothstep(0.0, 0.03, car) * smoothstep(1.0, 0.97, car);
      float zfw = fw / max(length(rd.xy), 0.05) * 6.0 / 1.2;       // windows per pixel along the car
      float wq = fract(car * 6.0);
      float winP = mix(smoothstep(0.2, 0.3, wq) * smoothstep(0.9, 0.8, wq), 0.6, smoothstep(0.25, 0.6, zfw));
      float win = smoothstep(0.075, 0.05, abs(c.y - 0.04)) * winP * gap;
      vec3 shell = mix(vec3(0.05, 0.06, 0.08), vec3(0.32, 0.36, 0.42), smoothstep(-0.15, 0.2, c.y)) * (0.6 + 0.4 * night);
      colR = shell * gap + vec3(1.0, 0.88, 0.7) * win * (0.9 + 0.3 * night);
      colR += mix(vec3(0.2, 0.85, 1.0), vec3(1.0, 0.3, 0.75), step(0.0, side)) * 1.4 * step(c.y, -0.15) * gap; // its underglow
      float nose = smoothstep(0.35, 0.0, rel);
      colR += (side > 0.0 ? vec3(1.0, 0.95, 0.85) : vec3(1.0, 0.15, 0.2)) * nose * 2.2;
    } else {
      float lamp = smoothstep(0.08, 0.0, abs(fract(zAt + zr) - 0.5)) * step(c.y, -0.03);
      colR = mix(vec3(0.03, 0.035, 0.045), vec3(0.09, 0.1, 0.12), smoothstep(-0.05, 0.06, c.y)) * (0.6 + 0.6 * u_sky.z);
      colR += mix(vec3(0.2, 0.85, 1.0), vec3(1.0, 0.3, 0.75), step(0.0, side)) * 1.6 * neonK * smoothstep(-0.01, -0.035, c.y);
      colR += vec3(1.0, 0.8, 0.5) * lamp * 1.2;
      colR += (u_rcEnv.w * 0.12) * smoothstep(0.02, 0.07, c.y) * vec3(0.6, 0.7, 0.9); // the wet top
    }
    res = vec4(colR, cov);
    tR = tl;
  }
  return res;
}

${RC_EVENTS}
vec3 renderRainCorridor(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.84, 1.15, smoothstep(0.5, 1.4, asp));
  float pixA = 1.0 / (focal * u_resolution.y);
  float night = u_sky.x;
  float wx = u_rc.y;
  float mist = step(1.5, wx) * step(wx, 2.5);
  float starl = step(2.5, wx);
  float quiet = u_rcB.y;
  float mins = u_rc.w;
  float dayLight = 0.9 + 2.6 * u_sky.z * (1.0 - night);   // worked out once for walls, masts and bridges
  float neonK = mix(0.5, 1.0, night) * (1.0 - 0.35 * quiet);

  vec3 ro = u_ro + vec3(0.0, 1.4, 0.0);
  vec3 fw = normalize(u_fw - vec3(0.0, 0.05, 0.0));
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);

  // Haze colour shared by the horizon band and the distance fog, so far towers
  // dissolve into exactly the sky behind them.
  vec3 neonHaze = mix(vec3(0.10, 0.32, 0.40), vec3(0.50, 0.22, 0.26), u_pA.x);
  vec3 haze = mix(u_horizon * 0.8, u_skyMid, 0.35) + neonHaze * (0.05 + 0.12 * night) * (1.0 - 0.5 * starl);
  vec3 deep = mix(haze, mix(vec3(0.30, 0.16, 0.08), vec3(0.08, 0.22, 0.26), u_pA.x) * (0.5 + 0.5 * night), 0.55);

  vec3 col = vec3(0.0);   // the sky, worked out below only where no tower covers it
  float fogK = (0.030 + u_rain * 0.016) * u_pA.y * (1.0 + mist * 1.5 - starl * 0.4);

  // --- Grid DDA, started where the ray leaves the open central avenue ----------
  float t0 = BR_TMAX;
  if (abs(rd.x) > 1e-4) t0 = max(0.0, ((rd.x > 0.0 ? 2.0 : -2.0) - ro.x) / rd.x - 0.01);
  vec2 dirXZ = rd.xz;
  vec2 pos = ro.xz + vec2(0.0, u_frac.y) + dirXZ * t0;
  ivec2 mapPos = ivec2(floor(pos));
  vec2 deltaDist = abs(vec2(1.0) / (abs(dirXZ) + vec2(1e-5)));
  ivec2 stepDir = ivec2(sign(dirXZ));
  vec2 sideDist = (sign(dirXZ) * (vec2(mapPos) - pos) + (sign(dirXZ) * 0.5) + 0.5) * deltaDist;

  float hitT = BR_TMAX;
  bool hit = false;
  vec3 hitNormal = vec3(0.0, 1.0, 0.0);
  ivec2 hitCell = ivec2(0);
  ivec2 hitG = ivec2(0);   // the same block in the city's own (global) numbering, for everything hashed from it
  float hitH = 0.0;       // top of the wall (or the level of the roof) that was hit
  float hitRnd = 0.0;
  int sideAxis = 0;
  bool emb = false;
  float hitKind = 0.0;    // 0 tower wall, 1 wall of an upper tier, 2 roof
  float hitIn = 0.0;      // how far that wall stands in from the block edge
  vec2 hitIns = vec2(0.0);
  float hitLow = 0.0;     // low block: 1 = rooftop tank, 2 = landing pad
  float hitB = 0.0;       // the block's full height
  float mastA = 0.0;      // antenna masts passed on the way: coverage, and their steady tip lamps
  float beac = 0.0;
  float hitMul = 1.0;     // the district's height multiplier at the block that was hit

  int maxSteps = lowP ? 28 : 44;
  int embLo = 5 + int(u_seed.z * 70.0);
  float invD2 = 1.0 / max(dot(dirXZ, dirXZ), 1e-6);
  vec2 sgXZ = sign(dirXZ);
  vec2 sgT = sgXZ + (1.0 - abs(sgXZ));
  vec2 cellF = floor(pos);
  float cz6 = float(u_cell.y - (u_cell.y / 6) * 6);

  // The march is written without branches where it can be: per step one test for open street,
  // one for the front row's rare buildings, one for an empty lot, one for "could this ray touch it".
  if (t0 < BR_TMAX) {
    for (int i = 0; i < 44; i++) {
      if (i >= maxSteps) break;
      float sx = step(sideDist.x, sideDist.y);
      vec2 adv = vec2(sx, 1.0 - sx);
      float tCell = t0 + min(sideDist.x, sideDist.y);
      if (tCell > BR_TMAX) break;
      sideDist += deltaDist * adv;
      cellF += sgXZ * adv;

      // the open central avenue, and the side avenue on every 6th block
      float ax = abs(cellF.x + 0.5);
      // and a turn's boulevard, right across the city; side avenues stay closed round it and at the start of a new avenue
      float bzd = abs(cellF.y + 0.5 - u_rcTurn.x);
      float sideOpen = step(fract((cellF.y + cz6) * (1.0 / 6.0) + 0.02), 0.1) * step(u_rcTurn.y, bzd) * step(u_rcTurn.w, cellF.y);
      if (ax < 2.0 + 4.0 * sideOpen || bzd < 2.0) continue;

      int worldZ = int(cellF.y) + u_cell.y;
      ivec2 id = ivec2(int(cellF.x) + u_cell.x, worldZ);
      ivec2 gid = rcG(id);
      float rnd = hashI2(gid);
      float frontF = max(step(ax, 3.0), step(bzd, 3.0));   // the rows that line a turn's boulevard are front rows too
      float embF = 0.0;
      float brY = -1.0;
      if (ax < 3.0 && cellF.y >= u_rcTurn.z) {
        int er = worldZ - (worldZ / 211) * 211 - embLo;   // cheap window test before any hashing
        if (uint(er) <= 61u) {
          if (worldZ == embassyZ(worldZ / 211)) embF = (hashI(worldZ / 211) > 0.5) == (cellF.x > 0.0) ? 1.0 : 0.0;
        }
        // the two towers a skybridge lands on always stand, and stand tall enough
        if (worldZ - (worldZ / 17) * 17 == 8) brY = rcBridgeY(worldZ / 17);
      }
      float force = min(embF + step(0.0, brY), 1.0);
      if (rnd + force < 0.22 - 0.08 * frontF) continue;

      float hr = fract(rnd * 7919.3);
      float lowF = frontF * step(rnd, 0.215) * (1.0 - force);   // a low block among the towers
      float bHeight = mix((4.6 + hr * mix(0.82 + 0.18 * hr, 0.25 + 0.75 * hr, frontF) * 18.0) * (1.48 - 0.48 * frontF), 3.3 + hr * 2.3, lowF);
      bHeight = mix(bHeight, 7.8, embF);
      // 30% of towers carry something above the roof: an antenna mast, or a spire's tip
      float topX = max(0.0, fract(rnd * 31.7) - 0.7) * 11.0 * (1.0 - lowF) * (1.0 - force);

      float rayY = ro.y + rd.y * tCell;
      float tExit = t0 + min(sideDist.x, sideDist.y);
      float yMin = rayY + min(0.0, rd.y * (tExit - tCell));
#ifndef RC_LOW
      // The district laid down at this block: lower towers at home (x0.74), taller in the core
      // (x1.12). Only looked up for a block this ray could touch at all.
      float hm = 1.0;
      if (yMin + 1e3 * (embF + lowF) < bHeight * 1.12 + topX) hm = rcHeightMul(cellF.y);
      bHeight *= hm;
#endif
      bHeight = max(bHeight, brY + 2.2);
#ifdef RC_LOW
      // Low Power: plain boxes, as the corridor always was
      if (rayY < bHeight) {
        hit = true;
        hitT = tCell;
        hitH = bHeight;
        sideAxis = int(adv.y);
        hitLow = lowF;
        hitCell = id; hitG = gid;
        hitRnd = rnd;
        hitB = bHeight;
        emb = embF > 0.5;
        break;
      }
#else
      if (yMin < bHeight + topX) {
        // Massing, from the block's own hash: most towers are plain; others step back, wear a
        // stepped crown, rise to a slender spire or thin to a slab. Low blocks may carry a tank.
        float tH = -1.0;
        if (rayY + 1e3 * embF < bHeight * 0.58 - 1.0) {
          // far below any setback: the tower's own wall, no need to work out its top
          tH = tCell;
          hitH = 1e3;
          hitKind = 0.0;
          hitIn = 0.0;
          sideAxis = int(adv.y);
          hitLow = lowF;
        } else {
        float mk = fract(rnd * 57.9);
        float mf = fract(rnd * 173.3);
        float plain = (1.0 - force) * (1.0 - lowF);
        float k1 = step(mk, 0.20) * plain;                      // setback tower
        float k2 = step(0.20, mk) * step(mk, 0.36) * plain;     // stepped crown
        float k3 = step(0.36, mk) * step(mk, 0.47) * plain;     // slender spire
        float k4 = step(0.47, mk) * step(mk, 0.57) * plain;     // slab
        float kt = lowF * step(mk, 0.55);                       // water tank on a low block
        float drop = bHeight * (k1 * (0.18 + 0.24 * mf) + k3 * 0.28 + k4 * (0.22 + 0.2 * mf)) + k2 * (0.7 + 1.1 * mf) + kt * 0.42;
        float in0 = (k1 + k2) * (0.12 + 0.09 * mf) + k3 * (0.34 + 0.04 * mf) + kt * (0.3 + 0.08 * mf);
        float sl = step(mf, 0.5);
        vec2 ins = vec2(in0) + k4 * vec2(0.04 + 0.26 * sl, 0.30 - 0.26 * sl);
        float tierTop = bHeight + k3 * topX;
        float hBase = bHeight - drop;
        hitLow = lowF * (2.0 - kt);
        // Two boxes, worked out without branches: the base (the whole block up to hBase) and the
        // upper tier (inset by ins, up to tierTop). Distances are from where the ray enters the block.
        vec2 P = pos + dirXZ * (tCell - t0) - cellF;   // where the ray enters the block (0..1)
        float tLen = tExit - tCell;
        float iy = rd.y < 0.0 ? 1.0 / rd.y : -1e5;
        float tB = rayY < hBase ? 0.0 : (hBase - rayY) * iy;
        vec2 ta = (0.5 - sgT * (0.5 - ins) - P) * sgT * deltaDist;
        vec2 tb = (0.5 + sgT * (0.5 - ins) - P) * sgT * deltaDist;
        float tn = max(max(ta.x, ta.y), 0.0);
        float tf = min(min(tb.x, tb.y), tLen);
        bool tierWall = rayY + rd.y * tn < tierTop;
        float tT = tierWall ? tn : (tierTop - rayY) * iy;
        if (tB >= 0.0 && tB < tLen && !(tT >= tn && tT < tf && tT < tB)) {
          tH = tCell + tB;
          hitH = hBase;
          hitKind = tB > 0.0 ? 2.0 : 0.0;
          hitIn = 0.0;
          hitIns = vec2(0.0);
          sideAxis = int(adv.y);
        } else if (tT >= tn && tT < tf) {
          tH = tCell + tT;
          hitH = tierTop;
          hitKind = tierWall ? 1.0 : 2.0;
          sideAxis = ta.x > ta.y ? 0 : 1;
          hitIn = sideAxis == 0 ? ins.y : ins.x;
          hitIns = ins;
        } else if (topX * (1.0 - k3) > 0.0) {
          // an antenna mast on the roof, with a steady lamp at its tip
          vec2 c = vec2(0.5) - P;
          float tm = dot(c, dirXZ) * invD2;
          float tt = tCell + tm;
          float fw = max(tt * pixA, 1e-4);
          float seen = exp(-tt * fogK);
          float perp = abs(c.x * dirXZ.y - c.y * dirXZ.x) * sqrt(invD2);
          mastA = max(mastA, lineAA(perp, 0.011, fw) * boxAA(rayY + rd.y * tm, bHeight - 0.05, bHeight + topX, fw) * seen);
          vec3 q = vec3(c.x, bHeight + topX - rayY, c.y);
          vec3 wq = q - rd * dot(q, rd);
          float r = max(0.035, 1.3 * fw);
          beac += exp(-dot(wq, wq) / (r * r)) * (0.035 / r) * seen;
        }
        }
        if (tH >= 0.0) {
          hit = true;
          hitT = tH;
          hitMul = hm;
          hitCell = id; hitG = gid;
          hitRnd = rnd;
          hitB = bHeight;
          emb = embF > 0.5;
          break;
        }
      }
#endif
    }
  }
  if (hitKind > 1.5) hitNormal = vec3(0.0, 1.0, 0.0);
  else if (sideAxis == 0) hitNormal = vec3(-sgXZ.x, 0.0, 0.0);
  else hitNormal = vec3(0.0, 0.0, -sgXZ.y);

  vec3 fogCol = haze;
  if (hit) {
    vec3 p = ro + rd * hitT;
    reNat = reNation(p.z);
    vec3 pLocal = vec3(p.x, p.y, p.z + u_frac.y);
    bool roof = hitKind > 1.5;
    float faceU = sideAxis == 0 ? fract(pLocal.z) : fract(pLocal.x);
    float faceV = pLocal.y;
    float cosI = max(abs(dot(rd, hitNormal)), 0.1);
    float fpU = hitT * pixA / cosI;   // world units per pixel across the face
    float fpV = hitT * pixA;          // and up it

    // Wall material, from the block's hash: blue-grey concrete, now and then pale stone or dark brick
    float matH = hashI2(hitG + ivec2(7, 11));
    float matK = fract(matH * 9.7);
    vec3 baseConcrete = mix(vec3(0.026, 0.034, 0.05), vec3(0.05, 0.058, 0.08), matH);
    baseConcrete = matK > 0.8 ? vec3(0.066, 0.046, 0.04) : matK < 0.14 ? vec3(0.07, 0.072, 0.08) : baseConcrete;
    float faceLight = 0.45 + 0.55 * max(dot(hitNormal, normalize(vec3(0.3, 0.6, -0.5))), 0.0);
    vec3 bCol = baseConcrete * faceLight * dayLight;
    bCol += u_skyMid * 0.1 * (1.0 - night);

    // Warm / teal glow rising out of the deep streets below
    float lowerGlow = smoothstep(5.0, -9.0, faceV);
    bCol += mix(vec3(0.10, 0.34, 0.40), vec3(0.62, 0.30, 0.12), fract(hitRnd * 5.3)) * lowerGlow * (0.10 + 0.14 * night);

#ifndef RC_LOW
    float hitHm = hitMul - 1.0;   // from the march: no second lookup
    float hitD = hitHm * (hitHm > 0.0 ? 1.0 / 0.12 : 1.0 / 0.26);   // the district: -1 home .. +1 core
#else
    const float hitD = 0.0;   // Low Power keeps the city's shape neutral
#endif
    // the district of this block shifts the thresholds for neon strips and signs (none when neutral)
    float dShift = hitD * (hitD > 0.0 ? 0.2 : 0.42);
    float winFade = 1.0 - smoothstep(18.0, 44.0, hitT);

    if (roof) {
      // Rooftops: a parapet, a few plant boxes, and on some low blocks a softly lit landing pad
      vec2 ruv = fract(pLocal.xz);
      float fr = max(fpU, 1e-3);
      vec2 ed = min(ruv, 1.0 - ruv) - hitIns;
      bCol *= 1.25 + 0.9 * lineAA(min(ed.x, ed.y), 0.035, fr);
      vec2 g = ruv * 4.0;
      float unit = step(0.6, hashI2(ivec2(floor(g)) + hitG * 7));
      vec2 gf = fract(g);
      bCol *= 1.0 - 0.45 * unit * boxAA(gf.x, 0.2, 0.8, fr * 4.0) * boxAA(gf.y, 0.25, 0.75, fr * 4.0) * (1.0 - smoothstep(0.15, 0.5, fr * 4.0)) * step(hitLow, 1.5);
      if (hitLow > 1.5) {
        vec2 pc = ruv - 0.5;
        float rr = length(pc);
        vec3 padC = neonPalette(hitRnd * 5.3);
        bCol *= 1.0 - 0.4 * (1.0 - smoothstep(0.3, 0.3 + fr, rr));
        float ring = lineAA(abs(rr - 0.3), 0.02, fr);
        vec2 fo = abs(pc);
        fo = fo.x > fo.y ? fo : fo.yx;
        float lamps = (1.0 - smoothstep(0.03, 0.055, min(length(fo - vec2(0.3, 0.0)), length(fo - vec2(0.212, 0.212))))) * (1.0 - smoothstep(0.03, 0.09, fr));
        bCol += padC * ring * 0.35 * neonK + vec3(1.0, 0.9, 0.7) * lamps * 0.6;
        bCol += padC * (lineAA(abs(pc.x), 0.02, fr) * step(abs(pc.y), 0.14) + lineAA(abs(abs(pc.y) - 0.14), 0.02, fr) * step(abs(pc.x), 0.1)) * 0.3 * neonK;
        bCol += padC * exp(-rr * rr * 9.0) * 0.05 * neonK;
      }
    } else if (emb) {
      // Pale stone embassy, floodlit from below, tall regular windows
      bCol = mix(vec3(0.15, 0.14, 0.12), vec3(0.23, 0.22, 0.20), 1.0 - night) * (0.55 + 0.45 * faceLight) * (0.6 + 0.3 * dayLight);
      bCol += vec3(1.0, 0.78, 0.5) * (smoothstep(5.0, -1.0, faceV) * 0.14 + smoothstep(hitH - 1.6, hitH, faceV) * 0.06);
      {   // windows on every face: the street face may be hidden by a gap block
        vec2 wu = vec2(faceU * 4.0, faceV * 1.4);
        vec2 ef = fract(wu);
        float ew = boxAA(ef.x, 0.3, 0.7, max(fpU * 4.0, 1e-3)) * boxAA(ef.y, 0.2, 0.75, max(fpV * 1.4, 1e-3));
        ivec2 eid = ivec2(floor(wu));
        float lit = step(0.35 - 0.3 * step(u_rcB.z, 10.0), hashI2(eid + hitG * 3));
        vec3 ecol = vec3(1.0, 0.8, 0.52) * (0.62 + 0.25 * step(u_rcB.z, 10.0));
        // The night desk: a green banker's lamp while a sprint is running
        bool desk = eid.x == 2 && eid.y == 8;
        if (desk) { lit = u_rc.z >= 0.0 ? 1.0 : 0.0; ecol = vec3(0.42, 0.95, 0.55) * 0.75; }
        bCol = mix(bCol, ecol * lit + vec3(0.02, 0.025, 0.03) * (1.0 - lit), ew * (faceV < hitH - 0.5 ? 1.0 : 0.0));
        // Brass band above the entrance level
        float bandY = boxAA(faceV, 3.0, 3.3, max(fpV, 1e-3)) * boxAA(faceU, 0.15, 0.85, max(fpU, 1e-3));
        bCol = mix(bCol, vec3(0.95, 0.70, 0.32) * (0.7 + 0.6 * (1.0 - night)), bandY);
      }
      if (hitH - faceV < 0.12) bCol += vec3(1.0, 0.85, 0.6) * 0.12;
    } else if (hitLow > 0.5 && hitKind > 0.5) {
      // A rooftop water tank: staves and hoops, a little light on its rim
      float st = mix(step(0.5, fract(faceU * 16.0)), 0.5, smoothstep(0.2, 0.6, fpU * 16.0));
      bCol = mix(vec3(0.07, 0.05, 0.036), vec3(0.10, 0.074, 0.05), st) * faceLight * dayLight + u_skyMid * 0.06 * (1.0 - night);
      bCol *= 1.0 - 0.5 * lineAA(abs(fract((hitH - faceV) * 3.5) - 0.5), 0.07, fpV * 3.5) * (1.0 - smoothstep(0.3, 0.9, fpV * 3.5));
      bCol += neonHaze * (0.06 + 0.08 * night) + vec3(1.0, 0.8, 0.55) * 0.05 * step(hitH - faceV, 0.05);
    } else {
      float eU = min(faceU - hitIn, 1.0 - hitIn - faceU);   // distance in from this wall's own edges
      float wallSide = hitCell.x - u_cell.x < 0 ? -1.0 : 1.0;
      // Facade type, from the block's hash: grid windows of three densities, ribbon windows,
      // dark glass, an exposed braced frame, or flats with balconies and ducts. Homes lean
      // toward flats; low blocks are shopfront ribbons.
      float ft = mix(fract(hitRnd * 97.1), 1.0, 0.3 * max(0.0, -hitD));
      if (hitLow > 0.5) ft = 0.4;
      float cols = 9.0;
      float rows = 4.4;
      vec4 wr = vec4(0.18, 0.82, 0.28, 0.70);
      float thrB = (fract(hitRnd * 23.3) - 0.5) * 0.26;   // some towers are mostly dark, some mostly lit
      float tK = fract(hitRnd * 41.7);                     // colour temperature of the lamps inside
      vec3 wBase = tK < 0.28 ? vec3(1.0, 0.70, 0.40) : tK < 0.66 ? vec3(0.95, 0.86, 0.72) : tK < 0.88 ? vec3(0.76, 0.90, 1.0) : vec3(0.42, 0.92, 1.0);
      int ftype = 0;
      if (ft < 0.30) { cols = 7.0 + 2.0 * floor(fract(hitRnd * 211.0) * 3.0); }
      else if (ft < 0.47) { ftype = 1; cols = 3.0; wr = vec4(0.0, 1.0, 0.30, 0.76); }
      else if (ft < 0.62) { ftype = 2; cols = 8.0; wr = vec4(0.04, 0.96, 0.05, 0.95); thrB += 0.2; }
      else if (ft < 0.78) { ftype = 3; cols = 6.0; wr = vec4(0.2, 0.8, 0.24, 0.74); }
      else { ftype = 4; cols = 5.0; rows = 3.7; wr = vec4(0.24, 0.76, 0.38, 0.82); thrB -= 0.06; wBase = mix(wBase, vec3(1.0, 0.7, 0.4), 0.6); }

      if (ftype == 2) {
        // Dark glass: the sky and haze slide over it, and a neon sign across the street smears down it
        float fres = 1.0 - cosI;
        float sm = abs(fract(faceU * 2.0 + hitRnd * 9.0 + 0.07 * sin(faceV * 1.1 + hitRnd * 30.0)) - 0.5);
        float skyR = smoothstep(0.0, 26.0, faceV);   // higher panes catch more of the open sky
        bCol = vec3(0.008, 0.02, 0.03) * dayLight + mix(haze, u_skyMid * 1.3 + u_skyTop * 0.4, skyR) * (0.10 + 0.22 * skyR + 0.5 * fres * fres)
          + neonPalette(hitRnd * 9.1) * smoothstep(0.17, 0.0, sm) * (0.09 + 0.10 * u_rcEnv.w) * neonK * winFade
          + mix(vec3(0.10, 0.34, 0.40), vec3(0.62, 0.30, 0.12), fract(hitRnd * 5.3)) * lowerGlow * (0.07 + 0.10 * night);
      } else {
        float seamFade = 1.0 - smoothstep(0.02, 0.07, max(fpU, fpV));
        float seamX = lineAA(abs(fract(faceU * 5.0) - 0.5), 0.02, fpU * 5.0) * seamFade;
        float seamY = lineAA(abs(fract(faceV * 2.5) - 0.5), 0.025, fpV * 2.5) * seamFade;
        bCol *= 1.0 - 0.3 * max(seamX, seamY);
      }

      // Windows, box-filtered and faded to their average when sub-pixel
      vec2 winUv = vec2(faceU * cols, faceV * rows);
      ivec2 winId = ivec2(floor(winUv)) + hitG * 13;
      vec2 wf = fract(winUv);
      float wfu = max(fpU * cols, 1e-3);
      float wfv = max(fpV * rows, 1e-3);
      float inWin = boxAA(wf.x, wr.x, wr.y, wfu) * boxAA(wf.y, wr.z, wr.w, wfv);
      float wArea = (wr.y - wr.x) * (wr.w - wr.z);
      float wRnd = hashI2(winId);
      float floorBand = hashI2(ivec2(int(floor(winUv.y)), hitG.y * 7 + hitG.x));
      float sleep = night * smoothstep(40.0, 200.0, mins) * 0.14 + quiet * 0.06;
      float thr = mix(0.54, 0.75, floorBand) + (1.0 - night) * 0.12 + sleep + thrB;
      // now and then a floor lit from end to end, or a dark plant floor
      thr = floorBand > 0.95 ? thr - 0.36 : floorBand < 0.05 ? 1.0 : thr;
      float cw = fract(wRnd * 37.7);
      vec3 wCol = cw > 0.74 ? (cw > 0.87 ? vec3(0.42, 0.92, 1.0) : vec3(1.0, 0.72, 0.36)) : wBase;
#ifndef RC_LOW
      wCol = mix(wCol, vec3(1.0, 0.7, 0.4), max(0.0, -0.6 * hitD));   // homes: warm lamps, not office tubes
#endif
      float lit = step(thr, wRnd) * (0.5 + 0.34 * fract(wRnd * 11.3)) * (0.94 + 0.06 * sin(u_time * 0.4 + wRnd * 40.0));
      vec3 glass = mix(u_skyMid, u_horizon, 0.4) * 0.22 * (1.0 - 0.6 * night);
      vec3 winSharp = mix(glass, wCol * lit * 1.15, step(0.001, lit)) * inWin;
      float avgLit = (1.0 - min(thr, 1.0)) * 0.66 * wArea;
      vec3 winAvg = mix(wBase, vec3(0.92, 0.8, 0.62), 0.5) * avgLit * 1.15 + glass * wArea;
      float detail = smoothstep(0.35, 1.0, max(wfu, wfv));
      vec3 wins = mix(winSharp, winAvg, detail) * winFade * (faceV < hitH - 0.42 ? 1.0 : 0.0);
      float nearK = 1.0 - detail;

      if (ftype == 1) {
        // Ribbon windows: long bands with thin mullions, pale spandrels between them
        wins *= 1.0 - 0.7 * lineAA(abs(fract(faceU * 12.0) - 0.5), 0.05, fpU * 12.0) * nearK;
        bCol *= 1.0 + 0.55 * (1.0 - inWin) * nearK;
      } else if (ftype == 2) {
        // glass panels: dim, tinted light behind them and a fine dark grid
        wins *= 0.55;
        bCol *= mix(1.0, 0.6 + 0.4 * inWin, nearK);
      } else if (ftype == 4) {
        // Flats: a balcony slab and rail under most windows, a pair of ducts up one side
        float bay = step(fract(floor(winUv.x) * 0.618 + hitRnd * 7.0), 0.66) * boxAA(wf.x, 0.1, 0.9, wfu) * nearK;
        bCol = mix(bCol, vec3(0.085, 0.085, 0.092) * faceLight * dayLight + wCol * lit * 0.10, bay * boxAA(wf.y, 0.2, 0.33, wfv));
        wins *= 1.0 - 0.55 * bay * lineAA(abs(wf.y - 0.47), 0.03, wfv);
      }
      bCol += wins;
      if (ftype == 3) {
        // Exposed frame: piers, deep beams every six floors and diagonal braces in front of the glass
        vec2 bf = vec2(fract(faceU * 2.0), fract(faceV * 0.7333));
        float fwb = max(max(fpU * 2.0, fpV * 0.7333), 1e-3);
        float fr = max(lineAA(min(abs(bf.x - bf.y), abs(bf.x + bf.y - 1.0)) * 0.707, 0.028, fwb),
          max(lineAA(min(bf.x, 1.0 - bf.x), 0.045, fwb), lineAA(min(bf.y, 1.0 - bf.y), 0.03, fwb)));
        bCol = mix(bCol, vec3(0.08, 0.085, 0.10) * faceLight * dayLight + neonHaze * (0.03 + 0.05 * night), fr * (1.0 - smoothstep(0.4, 1.2, fwb)));
      } else if (ftype == 4) {
        float du = lineAA(abs(eU - 0.07), 0.016, fpU) + lineAA(abs(eU - 0.115), 0.01, fpU);
        bCol = mix(bCol, vec3(0.075, 0.07, 0.065) * faceLight * dayLight, min(du, 1.0) * step(faceU, 0.5) * (1.0 - smoothstep(0.02, 0.06, fpU)));
      }

      // Vertical neon edge strips on some towers (a gentle breath with the music)
      if (ftype != 2 && fract(hitRnd * 13.7) > 0.5 - dShift) {
        float edge = lineAA(eU, 0.025, fpU);
        bCol += tubeGlow(neonSide(hitRnd * 3.1, wallSide), edge, max(eU, 0.0) * 1.3) * (1.0 + u_bass * 0.22) * neonK * winFade;
      }

      // Holographic signs mounted on avenue facades
      float signChance = hashI2(hitG + ivec2(43, 89));
      // the boulevard's own front rows carry signs too, facing it, as they will once it is the avenue
      float bRow = abs(float(hitCell.y - u_cell.y) + 0.5 - u_rcTurn.x);
      bool bFront = sideAxis == 1 && bRow < 4.5;
      if (hitKind < 0.5 && signChance > 0.32 - dShift && (abs(hitCell.x - u_cell.x) <= 4 || bFront)) {
        float signTop = hitB * 0.58 + 2.0;   // always below any setback
        float signMinV = 2.2 + fract(signChance * 5.7) * min(6.5, max(0.5, signTop - 6.5));
        float signH = min(2.0 + fract(signChance * 11.3) * 3.0, max(1.2, signTop - 3.0 - signMinV));
        float signU0 = 0.12 + fract(signChance * 3.1) * 0.28;
        float signW = 0.34 + fract(signChance * 7.9) * 0.28;
        vec3 sCol = neonSide(signChance * 4.3, wallSide);
        float su = boxAA(faceU, signU0, signU0 + signW, max(fpU, 1e-3));
        float sv = boxAA(faceV, signMinV, signMinV + signH, max(fpV, 1e-3));
        float inSign = su * sv;
        if (inSign > 0.0) {
          vec2 sUv = vec2((faceU - signU0) / signW, (faceV - signMinV) / signH);
          float gfp = max(fpU * 3.0 / signW, fpV * 9.0 / signH);
          float bw = max(fpU / signW, 0.0);
          float border = 1.0 - boxAA(sUv.x, 0.055, 0.945, max(bw, 1e-3)) * boxAA(sUv.y, 0.03, 0.97, max(fpV / signH, 1e-3));
          float glyphs = holoGlyphs(sUv, signChance, gfp);
          float scanP = signH / 15.0;   // scanlines, faded out before they can alias
          float scan = 1.0 - 0.18 * (0.5 + 0.5 * sin(sUv.y * 95.0 - u_time * 1.2)) * (1.0 - smoothstep(0.15, 0.4, fpV / scanP));
          float breathe = signChance > 0.88 ? 0.86 + 0.14 * sin(u_time * 0.5 + signChance * 50.0) : 1.0;
          // ~10% of signs: a slow, shallow tube flicker with the hi-hats (never a strobe)
          breathe *= signChance > 0.9 ? 1.0 - 0.1 * u_highs * (0.5 + 0.5 * sin(u_time * 1.3 + signChance * 60.0)) : 1.0;
          vec3 plate = sCol * 0.12 + (sCol * glyphs * scan * 1.4 + (sCol + 0.65) * border * 0.9) * breathe * u_pA.w * (0.95 + u_energy * 0.08);
          bCol = mix(bCol, plate * neonK, 0.94 * inSign);
        }
        vec2 sCenter = vec2(signU0 + signW * 0.5, signMinV + signH * 0.5);
        float dSpill = length((vec2(faceU, faceV) - sCenter) * vec2(1.3, 0.42));
        bCol += sCol * exp(-dSpill * 2.2) * 0.26 * (1.0 + 0.2 * u_bass) * u_pA.w * neonK * (1.0 - inSign);
      }

#ifndef RC_LOW
      // light spilling onto the front-row wall from the root of a blade sign mounted on it
      int rowX0 = hitCell.x - u_cell.x;
      if (sideAxis == 0 && hitKind < 0.5 && (rowX0 == -3 || rowX0 == 2)) {
        vec4 bb;
        float bh;
        if (rcBlade(hitCell.y, wallSide, bb, bh)) {
          float dz = faceU - (wallSide < 0.0 ? 0.32 : 0.68);
          float dy = max(max(bb.y - faceV, faceV - bb.z), 0.0);
          bCol += neonSide(bh * 2.9, wallSide) * exp(-dz * dz * 14.0 - dy * dy * 2.5) * 0.3 * neonK * (1.0 + 0.2 * u_bass);
        }
      }
#endif
      // Rooftop rim glow (stronger on crowns and tiers), a steady red aviation lamp, and string lights in December
      float top = hitH - faceV;
      if (top < 0.22) {
        float rimK = hitKind > 0.5 ? 1.7 : step(0.3, fract(hitRnd * 67.0));
        bCol += neonPalette(hitRnd * 7.1) * (0.2 * neonK * rimK * (1.0 + hitD * (hitD > 0.0 ? 0.3 : 0.6)));
        float beacon = lineAA(abs(faceU - 0.5), 0.05, fpU) * step(top, 0.12) * step(0.45, fract(hitRnd * 19.0));
        float pulse = 0.82 + 0.18 * sin(u_time * 0.45 + hitRnd * 20.0);
        bCol += vec3(1.0, 0.18, 0.22) * beacon * pulse * 1.8;
        int rowX = hitCell.x - u_cell.x;
        if (u_rcB.w > 11.5 && fract(hitRnd * 29.0) > 0.8 && (rowX == -3 || rowX == 2)) {
          float sv = hitH - 0.13 - 0.045 * sin(3.14159 * fract(faceU * 2.0));   // the strand sags between hooks
          float bu = (fract(faceU * 12.0) - 0.5) / 12.0;
          float r = 0.017;
          float fw = max(max(fpU, fpV), 1e-3);
          float bulb = clamp((r + 0.5 * fw - length(vec2(bu, faceV - sv))) / fw, 0.0, 1.0) * min(1.0, 4.0 * r * r / (fw * fw));
          float meanB = lineAA(abs(faceV - sv), r, fw) * 0.4;   // far away: a soft dotted line
          float lights = mix(bulb, meanB, smoothstep(0.012, 0.03, fw));
          vec3 warm = mix(vec3(1.0, 0.80, 0.48), vec3(1.0, 0.32, 0.28), step(0.66, hashI(int(floor(faceU * 12.0)) + hitCell.y * 5)));
          bCol += warm * lights * 1.6 * night;
        }
      }
    }

#ifndef RC_LOW
    if (u_rcEnv.w > 0.0 && !roof) {
      // Rain-wet facades: water running down in streaks breaks up the sheen, and the far side of
      // the street smears down them as rippled columns of its own neon
      float fres = 1.0 - cosI;
      float streak = noiset(vec2(faceU * 14.0, faceV * 1.8 + u_time * 0.25), ivec2(hitG.x * 7, hitG.y * 3));
      streak *= 0.9 + 0.2 * u_highs * sin(faceV * 3.0 + u_time * 0.8);
      float col2 = 0.5 + 0.5 * sin(faceU * 9.0 + faceV * 0.35 + streak * 3.0);
      vec3 opp = neonSide(hashI(hitCell.y * 5 + int(floor(faceV * 0.4))) , -float(hitCell.x - u_cell.x < 0 ? -1.0 : 1.0));
      bCol += (neonHaze * 0.9 + haze * 0.25) * (fres * fres * fres * u_rcEnv.w * 0.16) * (0.5 + streak);
      bCol += opp * (0.05 + 0.22 * fres * fres) * smoothstep(0.35, 0.85, streak) * col2 * u_rcEnv.w * neonK * winFade * 0.5;
    }

#endif
    float fogAmt = 1.0 - exp(-hitT * fogK);
    fogCol = rcFog(haze, deep, p, night);
    col = mix(bCol, fogCol, clamp(fogAmt, 0.0, 1.0));
  } else {
    col = skyDome(rd, false, 0.0) * 0.8;
#ifndef RC_LOW
    col = rcSkyline(col, rd, haze, neonHaze, night, pixA, wx);
#endif
    float band = exp(-abs(rd.y + 0.02) * mix(7.0, 4.5, mist));
    col = mix(col, haze, clamp(band * 0.85, 0.0, 1.0));
    if (rd.y < 0.0) col = mix(col, rcFog(haze, deep, ro + rd * min((ro.y + 6.0) / max(-rd.y, 1e-3), BR_TMAX), night), smoothstep(0.0, -0.35, rd.y));
  }

  // Antenna masts against the sky, and their steady tip lamps
  if (mastA > 0.0) col = mix(col, vec3(0.03, 0.034, 0.044) * dayLight, mastA);
  col += vec3(1.0, 0.2, 0.22) * (beac * 1.5 * (0.55 + 0.45 * night));

  // Skybridges: a glazed deck between two towers, crossing the canyon overhead
  if (ro.y + rd.y * hitT > 8.5) {
    int w0 = u_cell.y / 17;
    float invZ = 1.0 / max(rd.z, 1e-3);
    for (int j = 0; j < 3; j++) {
      int w = w0 + j;
      float zr = float(w * 17 + 8 - u_cell.y) + 0.5 - u_frac.y;
      if (zr < u_rcTurn.z || abs(zr - u_rcTurn.x) < 3.0) continue;
      float tzN = (zr - 0.2 - ro.z) * invZ;
      float tzF = (zr + 0.2 - ro.z) * invZ;
      if (tzF < 0.5 || tzN > hitT) continue;
      float yN = ro.y + rd.y * tzN;
      float yF = ro.y + rd.y * tzF;
      if (max(yN, yF) < 8.5 || min(yN, yF) > 14.3) continue;
      float by = rcBridgeY(w);
      if (by < 0.0) continue;
      float iy = 1.0 / (abs(rd.y) > 1e-5 ? rd.y : 1e-5);
      float ty0 = (by - ro.y) * iy;
      float ty1 = (by + 0.4 - ro.y) * iy;
      float tyN = min(ty0, ty1);
      float tN = max(tzN, tyN);
      float tF = min(tzF, max(ty0, ty1));
      if (tN >= tF || tN < 0.5 || tN > hitT) continue;
      vec3 q = ro + rd * tN;
      if (abs(q.x) > 3.0) continue;
      float fw = max(tN * pixA, 1e-4);
      float cov = clamp((tF - tN) / (1.5 * fw), 0.0, 1.0) * (1.0 - smoothstep(27.0, 34.0, tN));
      float hb = hashI(w * 13 + 7);
      vec3 steel = vec3(0.034, 0.038, 0.048) * dayLight + u_skyMid * 0.06 * (1.0 - night);
      vec3 bc = steel * 1.3 + neonHaze * 0.04;
      vec3 bN = neonPalette(hb * 3.7) * neonK;
      if (tzN > tyN) {
        // its long glazed side: a band of lit panels between two chords
        float v = (q.y - by) * 2.5;
        float fv = fw * 2.5;
        float px = q.x * 4.0;
        float pane = mix(boxAA(fract(px), 0.08, 0.92, fw * 4.0) * step(0.3, hashI2(ivec2(int(floor(px)), w))), 0.59, smoothstep(0.3, 0.9, fw * 4.0));
        bc = mix(steel * 1.2, (hb < 0.5 ? vec3(1.0, 0.8, 0.55) : vec3(0.7, 0.9, 1.0)) * (0.42 + 0.2 * night), pane * boxAA(v, 0.28, 0.74, fv));
        bc += bN * (lineAA(abs(v - 0.1), 0.05, fv) + lineAA(abs(v - 0.9), 0.05, fv)) * 0.3;
      } else if (rd.y > 0.0) {
        // from below: a line of small downlights along a neon keel
        float dz = (q.z - zr) * 5.0;
        float dx = (fract(q.x * 2.0) - 0.5) * 7.0;
        float far2 = smoothstep(0.2, 0.7, fw * 2.0 / max(rd.y, 0.15));   // far away the dots merge into the keel line
        float keel = exp(-dz * dz * 6.0 - dx * dx * (1.0 - far2)) * mix(1.0, 0.25, far2);
        bc += tubeGlow(bN, keel * 0.75, abs(q.z - zr)) * (1.0 + 0.2 * u_bass);
      }
      col = mix(col, mix(bc, haze, 1.0 - exp(-tN * fogK)), cov);
      if (cov > 0.5) { hit = true; hitT = tN; }
      break;
    }
  }

#ifndef RC_LOW
  {
    // a ray heads toward one side of the street, so only that side's blades can be in its way
    vec3 bGlow = vec3(0.0);
    float tBl;
    vec4 bl = rcBladeSide(ro, rd, rd.x < 0.0 ? -1.0 : 1.0, hitT, pixA, neonK, fogK, haze, bGlow, tBl);
    col = mix(col, bl.rgb, bl.w) + bGlow;
    if (bl.w > 0.5) { hit = true; hitT = tBl; }
  }
#endif

#ifndef RC_LOW
  if (u_rcEnv.w > 0.0 && rd.y < -0.06 && (!hit || hitT > 25.0)) {
    // A wet street far below catches the canyon's neon as long, soft vertical smears.
    // Seen only down the open avenue and through far haze, so only those pixels pay for it.
    float tg = (ro.y + 12.0) / -rd.y;
    vec2 g = ro.xz + rd.xz * tg;
    float side = g.x < 0.0 ? 0.0 : 1.0;
    float gzf = g.y + u_frac.y;
    int wz = u_cell.y + int(floor(gzf));   // world block under this point of the street
    int slot = wz / 5;
    float zq = (float(wz - slot * 5) + fract(gzf)) / 5.0;
    float hz = hashI(slot * 2 + int(side) + 17);
    float hz2 = hashI(slot * 2 + 2 + int(side) + 17);
    vec3 nc = mix(neonPalette(hz * 3.7), neonPalette(hz2 * 3.7), smoothstep(0.2, 0.8, zq));
    // rain ripples break the reflections into long, wavering columns
    float rip = noiset(vec2(g.x * 2.0 + u_time * 0.35, gzf), ivec2(0, u_cell.y));
    float lx = abs(g.x) - (1.45 + 0.35 * hz) + (rip - 0.5) * 0.22;
    float wid = 0.3 + tg * 0.014;
    float smear = exp(-lx * lx / (wid * wid)) * (0.35 + 0.65 * step(0.35, hz)) * (0.6 + 0.8 * rip);
    float seen = hit ? (1.0 - exp(-hitT * fogK)) * smoothstep(2.0, -12.0, ro.y + rd.y * hitT) : smoothstep(0.0, -0.35, rd.y);
    col += nc * smear * exp(-tg * 0.02) * u_rcEnv.w * (0.13 + 0.32 * night) * seen;
    // the traffic overhead, mirrored faintly: white head lamps on the left, red tail lamps on the right
    float lt = abs(g.x) - 1.22 + (rip - 0.5) * 0.1;
    float tw = 0.07 + tg * 0.004;
    float dash = smoothstep(0.6, 1.0, 0.5 + 0.5 * sin(gzf * 0.9 + (g.x < 0.0 ? 1.4 : -1.0) * u_time + hz * 6.0));
    vec3 tcol = g.x < 0.0 ? vec3(0.75, 0.88, 1.0) : vec3(1.0, 0.16, 0.2);
    col += tcol * exp(-lt * lt / (tw * tw)) * dash * (0.5 + 0.5 * rip) * exp(-tg * 0.02) * u_rcEnv.w * 0.08 * seen;
  }

#endif
  // Embassy flag on a short pole at the roof edge, flying out over the canyon
  // (it and the airship fly above the camera: only rays that climb that high need to look)
  float skyY = ro.y + rd.y * hitT;
  if (skyY > 7.7) {
    int ez = embassyZ(u_cell.y / 211);
    if (ez < u_cell.y) ez = embassyZ(u_cell.y / 211 + 1);
    int mz = ez - u_cell.y;
    float fx = hashI(ez / 211) > 0.5 ? 1.0 : -1.0;
    float zc = float(mz) + 0.5 - u_frac.y;
    if (ez >= 0 && rd.z > 1e-3 && zc > 0.6 && zc < BR_TMAX && zc > u_rcTurn.z && abs(zc - u_rcTurn.x) > 2.5) {
      float tf = (zc - ro.z) / rd.z;
      if (tf < hitT + 0.01 && tf < BR_TMAX) {
        vec3 q = ro + rd * tf;
        float fwid = tf * pixA * 1.2;
        float lx = (q.x - fx * 2.12) * -fx;   // 0 at the pole, growing over the street
        float ly = q.y - 7.8;
        float wave = sin(lx * 6.0 - u_time * 1.3) * 0.04 * lx;
        float fy = ly - wave;
        float pole = lineAA(abs(lx), 0.014, max(fwid, 1e-3)) * boxAA(ly, 0.0, 1.25, max(fwid, 1e-3));
        float flag = boxAA(lx, 0.0, 0.9, max(fwid, 1e-3)) * boxAA(fy, 0.68, 1.22, max(fwid, 1e-3));
        // Invented colours: deep teal over cream, a small gold disc at the hoist
        vec3 fc = mix(vec3(0.80, 0.76, 0.64), vec3(0.06, 0.40, 0.44), step(0.95, fy));
        float disk = 1.0 - smoothstep(0.08, 0.08 + fwid, length(vec2(lx - 0.22, fy - 0.95)));
        fc = mix(fc, vec3(0.95, 0.72, 0.3), disk);
        fc *= (0.55 + 0.45 * (1.0 - night)) * (0.88 + 0.12 * sin(lx * 6.0 - u_time * 1.3));
        float fa = 1.0 - exp(-tf * fogK);
        col = mix(col, mix(vec3(0.22, 0.22, 0.24), haze, fa), pole);
        col = mix(col, mix(fc, haze, fa), flag);
      }
    }
  }

  // The rare airship
  if (skyY > 9.4) {
    float tS;
    vec4 ship = evalAirship(ro, rd, hitT, pixA, tS);
    if (ship.w > 0.0) {
      float fa = 1.0 - exp(-tS * fogK);
      col = mix(col, mix(ship.rgb, haze, fa), ship.w);
    } else {
      col += ship.rgb;
    }
  }

#ifndef RC_LOW
  {
    // the maglev line, and the boulevard's own while a turn is near
    float tR;
    vec4 rl = rcRail(ro, rd, hitT, pixA, u_frac.y, night, neonK, tR);
    col = mix(col, mix(rl.rgb, haze, 1.0 - exp(-tR * fogK)), rl.w) + rl.rgb * (1.0 - rl.w);
    if (u_rcTurn.x < 60.0) {
      float dT = u_frac.w;
      vec3 roB = vec3(-dT * (u_frac.y - u_rcTurn.x), ro.y, 0.0);
      vec3 rdB = vec3(-dT * rd.z, rd.y, dT * rd.x);
      vec4 rb = rcRail(roB, rdB, hitT, pixA, fract(dT * ro.x), night, neonK, tR);
      col = mix(col, mix(rb.rgb, haze, 1.0 - exp(-tR * fogK)), rb.w) + rb.rgb * (1.0 - rb.w);
    }
  }
#endif
  reNat = 0.0;
  if (u_evE.x > 0.5) rcEvent(col, hitT, ro, rd, pixA, night, neonK, fogK, haze); // what is happening now, if anything

  float thin = 1.0 - 0.45 * quiet;
  vec4 carB;
  float carT;
  vec3 carL = evalFlyers(ro, rd, hitT, pixA, thin, u_cell.y, u_frac.y, true, carB, carT);
  if (carB.w > 0.0) col = mix(col, mix(carB.rgb, haze, 1.0 - exp(-carT * fogK)), carB.w);
  col += carL * (mix(0.75, 1.0, night) * (1.0 - 0.6 * carB.w));
  // A turn's boulevard has its own traffic: the very traffic of the avenue it becomes (u_frac.z its first
  // row, u_frac.w the way the turn goes), so nothing changes when the corridor's frame is swapped.
  if (u_rcTurn.x < 60.0 && rd.x * u_frac.w > -0.2) {
    float dT = u_frac.w;
    vec3 roB = vec3(-dT * (u_frac.y - u_rcTurn.x), ro.y, 0.0);
    vec3 rdB = vec3(-dT * rd.z, rd.y, dT * rd.x);
    float zB = dT * ro.x;
    vec4 bB;
    float bT;
    vec3 bL = evalFlyers(roB, rdB, hitT, pixA, thin, int(u_frac.z) + int(floor(zB)), fract(zB), false, bB, bT);
    if (bB.w > 0.0) col = mix(col, mix(bB.rgb, haze, 1.0 - exp(-bT * fogK)), bB.w);
    col += bL * (mix(0.75, 1.0, night) * (1.0 - 0.6 * bB.w));
  }
  if (!lowP) col += evalSearchlights(sp, hitT) * (0.5 + 0.5 * night) * (1.0 - 0.5 * starl) * u_rcEnv.z;

  return col * 1.12;
}
`;
