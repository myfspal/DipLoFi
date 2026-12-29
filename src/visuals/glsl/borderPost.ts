/**
 * The Border (Desert Acoustic, v6): a remote crossing where the desert climbs into mountains. A
 * booth with one lit window, a striped barrier arm, two flags, a floodlight full of moths, and a
 * switchback road that brings everything down from the pass, far to near.
 *
 * Its own palette for each time of day: a cold clear morning at dawn, warm late sun at golden, pink
 * alpenglow on the peaks at twilight, and a starlit night under the floodlight at midnight. Weather:
 * rain falls as snow up here (the road closes), mist sits in the pass, starlight clears the sky.
 *
 * Encounters (borderPost.ts on the CPU) are choreographed here from u_bpE, each beat timed in its seconds:
 * the kinds and what happens in them are listed in borderPost.ts.
 *
 * v6.0: painted as watercolour and ink wash (a diplomat's travel-journal sketchbook), all procedural, no
 * textures: cold-press paper tooth and cotton fibres over the frame, wobbly hand-drawn edges with pigment
 * pooled along them, wet-on-wet blotches and a drifting hue inside every wash, dry-ink contours on the ridges
 * and the buildings, a valley mist along the mountains' feet, grounded contact shadows, and white-hot
 * pinpoint lamps. Low power drops one octave of the washes' noise; the paper and the pooled edges stay.
 * A dust storm (kind 5) rolls an ochre wash over the pass, the barrier stays down with a ROAD CLOSED board.
 *
 * Both flags are made-up designs, on purpose. Coordinates: P is isotropic (1 = screen height), x centred.
 */

export const BORDER_POST = `
uniform vec4 u_bpW; // eased weights: dawn, golden, twilight, midnight
uniform vec4 u_bpR[3]; // riders (borderRide.ts): two of (x, how far below the horizon, the turn, the step), then walking 0..1
uniform vec4 u_bpE; // encounter: kind (0 none, else borderPost.ts BP_*), seconds in, seed, opacity 0..1
uniform vec4 u_bpS; // low power, weather (0 clear, 1 snow, 2 mist, 3 starlight), motion (0 under reduced motion), flags up 0..1

// On-screen colour to the linear value that shows as it after finish()'s curve.
vec3 bpLin(vec3 d) { d = pow(min(d, vec3(0.93)), vec3(1.0 / 0.92)); return d * (0.8 / 1.06) / (1.0 - d); }
vec3 bpMix4(vec3 a, vec3 b, vec3 c, vec3 d) { return a * u_bpW.x + b * u_bpW.y + c * u_bpW.z + d * u_bpW.w; }

#define bpBox sdRBox2
#define bpFill aaFill

// ---- Watercolour & ink ----
// Octaves of the washes' noise: 3, or 2 under low power (set at the top of renderBorderPost).
int bpOct = 3;
// One screen pixel in P (set at the top of renderBorderPost), so the ink stays legible at any size.
float bpPx = 0.0017;
float bpFbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    if (i >= bpOct) break;
    v += a * noise(p);
    p = r * p * 2.03;
    a *= 0.5;
  }
  return v / (1.0 - pow(0.5, float(bpOct))) * 0.94; // about 0..1 whatever the octaves
}
// A hand-drawn edge: the distance nudged by a fine and a broad wobble.
float bpWob(vec2 P) { return (noise(P * 85.0) - 0.5) * 0.0025 + (noise(P * 21.0 + 5.0) - 0.5) * 0.0016; }
// A wash of pigment pig over col inside d < 0: wobbly edge, blotchy wet-on-wet interior with a drifting hue
// (warm terracotta to dusty rose to violet shadow), and pigment pooled darker just inside the edge.
vec3 bpWashK(vec3 col, vec3 pig, float d, float aa, vec2 P, float seed, float k) {
  if (d > 0.012) return col; // well outside: skip the noise (most of the screen, for each small shape)
  d += bpWob(P + seed * 1.7);
  float a = aaFill(d, aa * 1.2);
  if (a <= 0.0) return col;
  float bl = 0.84 + 0.30 * bpFbm(P * 14.0 + seed * 7.3);
  float hd = noise(P * 3.6 + seed * 2.9) - 0.5;
  vec3 c = pig * mix(1.0, bl, k) * vec3(1.0 + hd * 0.12 * k, 1.0 - abs(hd) * 0.05 * k, 1.0 - hd * 0.1 * k + abs(hd) * 0.06 * k);
  float pool = exp(-max(-d, 0.0) / 0.0045);
  c *= 1.0 - 0.3 * pool * k;
  return mix(col, c, a);
}
vec3 bpWash(vec3 col, vec3 pig, float d, float aa, vec2 P, float seed) { return bpWashK(col, pig, d, aa, P, seed, 1.0); }
// An ink contour along d = 0, a pixel or so wide whatever the screen: the nib swells and eases with pressure
// and only now and then lifts off the paper.
vec3 bpInk(vec3 col, vec3 ink, float d, float aa, vec2 P, float k) {
  if (abs(d) > 0.012) return col;
  float w = max(bpPx * 1.15, 0.0012) * (0.7 + 0.6 * noise(P * 37.0));
  float l = aaFill(abs(d + bpWob(P)) - w, max(bpPx, aa * 0.6));
  float press = 0.72 + 0.28 * smoothstep(0.15, 0.55, noise(P * 64.0 + 3.0));
  return mix(col, ink, l * k * press);
}
// A grounded contact shadow: a soft ellipse at c with radii r (placed off to the east of what casts it).
float bpShadow(vec2 P, vec2 c, vec2 r) { vec2 q = (P - c) / r; return exp(-dot(q, q)); }
// A pinpoint lamp: a white-hot core of a pixel or two in a tight halo of its colour (as Far Station's lamps).
vec3 bpPin(vec3 c, vec2 d, float aa) {
  float d2 = dot(d, d);
  return mix(c, vec3(1.0), 0.7) * exp(-d2 / (aa * aa * 0.4 + 1e-7)) * 1.8 + c * exp(-d2 / (aa * aa * 2.2 + 4e-7)) * 0.9;
}
// The ROAD / CLOSED board's letters, 3x5 cells each (bit 14 top-left .. bit 0 bottom-right).
float bpGlyph(int g, vec2 c) {
  if (c.x < 0.0 || c.x >= 3.0 || c.y < 0.0 || c.y >= 5.0) return 0.0;
  int bits = g == 0 ? 27565 : g == 1 ? 31599 : g == 2 ? 11245 : g == 3 ? 27502 : g == 4 ? 14627 : g == 5 ? 18727 : g == 6 ? 14478 : 31143;
  int i = (4 - int(c.y)) * 3 + int(c.x);
  return float((bits >> (14 - i)) & 1);
}
// "ROAD" over "CLOSED" in a board whose inner box is uv 0..1 (x across, y up).
float bpRoadClosed(vec2 uv) {
  // 23 columns (six letters of four, less the last gap) by 11 rows (two lines of five, one between)
  vec2 c = uv * vec2(23.0, 11.0);
  float row = c.y >= 6.0 ? 0.0 : c.y < 5.0 ? 1.0 : -1.0;
  if (row < 0.0) return 0.0;
  float x = c.x;
  if (row < 0.5) x -= 4.0; // ROAD, centred (15 columns in 23)
  int k = int(floor(x / 4.0));
  vec2 cell = vec2(mod(x, 4.0), row < 0.5 ? c.y - 6.0 : c.y);
  if (x < 0.0) return 0.0;
  int g = -1;
  if (row < 0.5) g = k == 0 ? 0 : k == 1 ? 1 : k == 2 ? 2 : k == 3 ? 3 : -1;              // R O A D
  else g = k == 0 ? 4 : k == 1 ? 5 : k == 2 ? 1 : k == 3 ? 6 : k == 4 ? 7 : k == 5 ? 3 : -1; // C L O S E D
  if (g < 0) return 0.0;
  return bpGlyph(g, floor(cell));
}

// The pass: a notch where the road leaves for the next country.
const float BP_PASS_X = 0.04;
float bpNotch(float x, float w) { float d = (x - BP_PASS_X) / w; return exp(-d * d); }

// A low-poly mountain range, as in the sketch: a ridgeline of straight segments through peaks and
// valleys, each peak's two faces split down the middle into lit (west) and shadow (east) planes.
// rg: cell width, base, amplitude, seed; nt: notch width, depth.
vec2 bpPeak(float i, vec4 rg, vec2 nt) {
  float x = (i + 0.5 + (hash11(i * 1.31 + rg.w) - 0.5) * 0.55) * rg.x;
  float h = rg.y + rg.z * (0.3 + 0.7 * hash11(i * 7.17 + rg.w * 3.0));
  return vec2(x, h - nt.y * bpNotch(x, nt.x));
}
vec2 bpValley(vec2 a, vec2 b, float i, vec4 rg) {
  float f = 0.4 + 0.2 * hash11(i * 3.7 + rg.w * 5.0);
  float drop = rg.z * (0.16 + 0.3 * hash11(i * 5.3 + rg.w));
  return vec2(mix(a.x, b.x, f), min(a.y, b.y) - drop);
}
// Ridge height at x (.x), and the peak whose faces x is under (.yz).
vec3 bpRange(float x, vec4 rg, vec2 nt) {
  float c = floor(x / rg.x);
  vec2 pl = bpPeak(c - 1.0, rg, nt), p0 = bpPeak(c, rg, nt), pr = bpPeak(c + 1.0, rg, nt);
  float il = c - 1.0;
  vec2 A = pl, B = p0;
  if (x >= p0.x) { A = p0; B = pr; il = c; }
  vec2 V = bpValley(A, B, il, rg);
  float h = x < V.x ? mix(A.y, V.y, (x - A.x) / max(V.x - A.x, 1e-4)) : mix(V.y, B.y, (x - V.x) / max(B.x - V.x, 1e-4));
  vec2 own = x < V.x ? A : B;
  return vec3(h, own);
}
// The face tone at P under peak pk: 1 lit, .72 lit and turned away, .3 shadow catching skylight, 0 shadow.
float bpFace(vec2 P, vec2 pk, float aa) {
  float dy = max(pk.y - P.y, 0.0);
  float split = smoothstep(aa, -aa, P.x - (pk.x + dy * 0.28));        // left of the crease: the west face
  float spurL = smoothstep(aa, -aa, P.x - (pk.x - dy * 0.55));        // the far part of the west face
  float spurR = smoothstep(-aa, aa, P.x - (pk.x + dy * 1.1));         // the far part of the east face
  return split * (1.0 - 0.28 * spurL) + (1.0 - split) * 0.3 * spurR;
}
// The face tone under a whole range, without a hard edge where one peak hands over to the next: each pair of
// neighbouring peaks meets along a crease that runs down from their valley on a slant, and the two faces are
// washed into each other across it (wider the lower it goes, wet-on-wet). .x the tone, .y the blended peak
// height, .z a blended per-peak random (for the snowline), .w the nearest peak's x (for its crease ink).
vec4 bpRangeFace(vec2 P, vec4 rg, vec2 nt, float aa) {
  float c = floor(P.x / rg.x);
  vec2 pk[5];
  for (int i = 0; i < 5; i++) pk[i] = bpPeak(c + float(i) - 2.0, rg, nt);
  float face = bpFace(P, pk[0], aa), py = pk[0].y, hr = hash11(pk[0].x * 31.0);
  float wet = (noise(P * 17.0 + rg.w) - 0.5) * 0.012;
  float near = pk[0].x, best = abs(P.x - pk[0].x);
  for (int i = 1; i < 5; i++) {
    vec2 V = bpValley(pk[i - 1], pk[i], c + float(i) - 3.0, rg);
    float below = max(V.y - P.y, 0.0);
    // the crease leans away from the taller peak, whose foot spreads wider
    float lean = pk[i - 1].y > pk[i].y ? 0.42 : -0.42;
    float seam = P.x - V.x - below * lean + wet;
    float w = aa * 1.5 + below * 0.12;
    float b = smoothstep(-w, w, seam);
    face = mix(face, bpFace(P, pk[i], aa), b);
    py = mix(py, pk[i].y, b);
    hr = mix(hr, hash11(pk[i].x * 31.0), b);
    float dx = abs(P.x - pk[i].x);
    if (dx < best) { best = dx; near = pk[i].x; }
  }
  return vec4(face, py, hr, near);
}
const vec4 BP_FAR = vec4(0.29, 0.6, 0.27, 3.0);
const vec2 BP_FAR_NT = vec2(0.12, 0.2);
const vec4 BP_NEAR = vec4(0.19, 0.43, 0.11, 11.0);
const vec2 BP_NEAR_NT = vec2(0.12, 0.08);
float bpHill(float x) { return 0.355 + 0.018 * sin(x * 5.0 + 1.0) + 0.012 * sin(x * 11.0 + 2.0); }

// The pass: a saddle carved in both ranges, the near one lower, with a farther range seen through it.
const float BP_SAD_N = 0.45;  // the near saddle's crest (the road tops out here, at the other side's post)
const float BP_SAD_F = 0.53;  // the far notch
float bpSaddle(float x, float x0, float y0, float k) { float d = x - x0; return y0 + k * sqrt(d * d + 0.00015); }

// The road, one route from the far notch to the apron: up the far face, over the near crest, down the near
// face in hairpins, behind the foothills, over them and out across the apron to the barrier.
const int BP_N = 16;
const vec2 BP_ROAD[16] = vec2[16](
  vec2(0.04, 0.531), vec2(0.064, 0.508), vec2(0.03, 0.486), vec2(0.06, 0.465), vec2(0.05, 0.452),
  vec2(0.036, 0.4445), vec2(0.082, 0.4375), vec2(0.022, 0.429), vec2(0.104, 0.4205), vec2(0.012, 0.4095),
  vec2(0.122, 0.3985), vec2(0.072, 0.388), vec2(0.05, 0.375),
  vec2(0.03, 0.361), vec2(0.052, 0.347), vec2(0.0, 0.33));
// Half-width of each segment: hairline on the far face, a few pixels on the near one, wide on the foothills.
float bpRoadW(int i) {
  if (i < 4) return 0.0011 + float(i) * 0.0002;
  if (i < 12) return 0.0012 + float(i - 4) * 0.00019;
  return 0.0035 + float(i - 12) * 0.0045;
}
// Distance to segments [i0, i1) of the road, less their width.
float bpRoadSeg(vec2 p, int i0, int i1) {
  // the whole route lies in this box: outside it (most of the screen) there is nothing to measure
  if (abs(p.x - 0.061) > 0.09 || abs(p.y - 0.431) > 0.125) return 1e3;
  float d = 1e3;
  for (int i = 0; i < BP_N - 1; i++) {
    if (i < i0 || i >= i1) continue;
    d = min(d, sdSeg2(p, BP_ROAD[i], BP_ROAD[i + 1]) - bpRoadW(i));
  }
  return d;
}
// A point travelled along the road, s 0 (the far notch) .. 1 (the apron); .z: 0 where hidden behind a ridge.
vec3 bpRoadAt(float s) {
  float f = clamp(s, 0.0, 1.0) * float(BP_N - 1);
  int i = int(min(floor(f), float(BP_N - 2)));
  vec2 p = mix(BP_ROAD[i], BP_ROAD[i + 1], f - float(i));
  float vis = 1.0;
  if (i >= 3 && i <= 4) vis = step(bpSaddle(p.x, 0.05, BP_SAD_N, 0.9), p.y + 0.002); // over the crest
  if (i >= 11 && i < 12) vis = step(0.37, p.y);                                       // behind the foothills
  return vec3(p, vis);
}

// A person in watercolour: a coat of its own colour, a darker head and legs, an ink contour. hat 0 bare, 1 a flat
// cap, 2 a wide brim, 3 a hood. arm: 0 down .. 1 raised to the brow (a salute) on the side dir points to.
vec3 bpWho(vec3 col, vec2 P, vec2 f, float h, float walk, vec3 coat, vec3 dark, vec3 ink, float hat, float arm, float dir, float aa) {
  vec2 q = (P - f) / h;
  if (abs(q.x) > 0.45 || q.y < -0.1 || q.y > 1.2) return col;
  col *= 1.0 - 0.3 * bpShadow(q, vec2(0.12, 0.0), vec2(0.28, 0.05));
  float ph = sin(walk) * 0.08;
  float legs = min(sdSeg2(q, vec2(-0.05, 0.36), vec2(-0.05 + ph, 0.02)), sdSeg2(q, vec2(0.05, 0.36), vec2(0.05 - ph, 0.02))) - 0.042;
  col = mix(col, dark, aaFill(legs * h, aa));
  // the coat flares a little to its hem
  float body = bpBox(q - vec2(0.0, 0.53), vec2(0.115 + 0.035 * smoothstep(0.75, 0.3, q.y), 0.23), 0.07);
  vec2 el = mix(vec2(0.17, 0.5), vec2(0.24, 0.72), arm), ha = mix(vec2(0.15, 0.36), vec2(0.1, 0.92), arm);
  vec2 qa = vec2(q.x * dir, q.y);
  float sleeve = min(sdSeg2(qa, vec2(0.1, 0.68), el), sdSeg2(qa, el, ha)) - 0.038;
  body = min(body, sleeve);
  vec3 cc = coat * mix(1.15, 0.7, smoothstep(-0.12, 0.12, q.x));
  col = mix(col, cc, aaFill(body * h, aa));
  col = bpInk(col, ink, body * h, aa, P, 0.5);
  float head = length(q - vec2(0.0, 0.87)) - 0.085;
  col = mix(col, mix(dark, vec3(0.42, 0.27, 0.19) * (coat.r + coat.g + coat.b + 0.05), 0.5), aaFill(head * h, aa));
  float hd = hat < 0.5 ? 1.0 : hat < 1.5 ? bpBox(q - vec2(0.01 * dir, 0.945), vec2(0.1, 0.028), 0.015)
    : hat < 2.5 ? min(bpBox(q - vec2(0.0, 0.925), vec2(0.17, 0.014), 0.01), bpBox(q - vec2(0.0, 0.97), vec2(0.08, 0.045), 0.03))
    : max(length(q - vec2(0.0, 0.88)) - 0.12, -(length(q - vec2(0.03 * dir, 0.86)) - 0.07));
  return mix(col, hat > 2.5 ? cc * 0.8 : dark, aaFill(hd * h, aa));
}
// How tall someone standing on the apron at height y is: one flat ground, its horizon at 0.368, and the guard's
// height at the booth. Whoever walks toward us or away grows and shrinks by this alone.
float bpTall(float y) { return 0.545 * (0.368 - y); }
// A flashlight, at night: a pool of light on the ground at the feet's level, off in the direction dir, and the beam to it.
vec3 bpTorch(vec3 col, vec2 P, vec2 f, float h, vec2 dir, vec3 c, float k) {
  if (k <= 0.0) return col;
  vec2 hand = f + vec2(0.13 * sign(dir.x), 0.4) * h, at = f + dir * h;
  vec2 q = (P - at) / (h * vec2(0.52, 0.17));
  float pool = exp(-dot(q, q) * 1.3);
  col = col * (1.0 + 1.8 * pool * k) + c * pool * 0.14 * k;
  vec2 ax = at - hand;
  float u = clamp(dot(P - hand, ax) / dot(ax, ax), 0.0, 1.0);
  float w = h * mix(0.02, 0.3, u);
  float d = length(P - hand - ax * u) / w;
  return col + c * exp(-d * d * 2.0) * 0.1 * (1.0 - 0.75 * u) * k;
}
// A goat facing left, feet at the origin, one unit tall at the shoulder.
float bpGoat(vec2 q, float walk, float graze) {
  float body = bpBox(q - vec2(0.05, 0.68), vec2(0.42, 0.19), 0.17);
  vec2 hd = mix(vec2(-0.58, 1.02), vec2(-0.68, 0.22), graze);
  float neck = sdSeg2(q, vec2(-0.3, 0.74), hd) - 0.085;
  float head = sdSeg2(q, hd, hd + vec2(-0.17, -0.1)) - 0.07;
  float beard = sdSeg2(q, hd + vec2(-0.13, -0.14), hd + vec2(-0.12, -0.27)) - 0.022;
  float horn = abs(length(q - hd - vec2(0.13, 0.05)) - 0.14) - 0.022;
  horn = max(horn, -(q.y - hd.y - 0.06));
  float a = sin(walk) * 0.12;
  float legs = min(min(sdSeg2(q, vec2(-0.27, 0.55), vec2(-0.27 + a, 0.0)), sdSeg2(q, vec2(-0.17, 0.55), vec2(-0.17 - a, 0.0))),
                   min(sdSeg2(q, vec2(0.3, 0.55), vec2(0.3 - a, 0.0)), sdSeg2(q, vec2(0.4, 0.55), vec2(0.4 + a, 0.0)))) - 0.036;
  float tail = sdSeg2(q, vec2(0.46, 0.8), vec2(0.56, 0.92)) - 0.035;
  return min(min(min(body, neck), min(head, beard)), min(min(horn, legs), tail));
}
// A snow leopard facing left, feet at the origin, one unit tall at the shoulder: long, low, and mostly tail.
float bpLeopard(vec2 q, float walk) {
  float body = min(sdSeg2(q, vec2(-0.62, 0.72), vec2(0.55, 0.68)) - 0.2, length((q - vec2(-0.55, 0.68)) * vec2(1.0, 0.9)) - 0.25);
  body = min(body, length(q - vec2(0.55, 0.64)) - 0.25);
  float neck = sdSeg2(q, vec2(-0.65, 0.76), vec2(-1.0, 0.84)) - 0.14;
  float head = min(length((q - vec2(-1.05, 0.86)) * vec2(0.9, 1.0)) - 0.17, bpBox(q - vec2(-1.2, 0.8), vec2(0.07, 0.06), 0.05));
  float ear = min(length(q - vec2(-0.97, 1.02)) - 0.055, length(q - vec2(-1.1, 1.03)) - 0.045);
  float a = sin(walk) * 0.2, b = cos(walk) * 0.2;
  float legs = min(min(sdSeg2(q, vec2(-0.6, 0.55), vec2(-0.62 + a, 0.05)), sdSeg2(q, vec2(-0.45, 0.55), vec2(-0.45 - a, 0.05))),
                   min(sdSeg2(q, vec2(0.5, 0.5), vec2(0.5 + b, 0.05)), sdSeg2(q, vec2(0.66, 0.5), vec2(0.66 - b, 0.05)))) - 0.085;
  // the tail: a long low sweep with a thick, turned-up end
  float tail = min(sdSeg2(q, vec2(0.72, 0.68), vec2(1.12, 0.34)) - 0.085, sdSeg2(q, vec2(1.12, 0.34), vec2(1.5, 0.26)) - 0.095);
  tail = min(tail, sdSeg2(q, vec2(1.5, 0.26), vec2(1.78, 0.46)) - 0.1);
  return min(min(min(body, neck), min(head, ear)), min(legs, tail));
}
// ---- Animals to ride ----
// A skeleton of tapered limbs melted together, in three dimensions, so that an animal can be seen from the way it is
// going: head-on down the road, and turning as it leaves. Its own space: -x ahead, y up, z out to its left; feet at the
// origin; 1 to the rider's head (a camel: 1 to the top of its hump). bpView sets what the parts below share.
vec3 bpV; float bpSz, bpAa, bpCov; vec2 bpPt; vec3 bpInkK;   // cos and sin of the turn (0 facing left, 1 facing us) and how much lower nearer ground lies; size; edge; cover; point; ink
void bpView(vec2 P, float yaw, float k, float sz, float aa, vec3 ink) {
  bpV = vec3(cos(yaw), sin(yaw), 1.1 * k); bpSz = sz; bpAa = aa; bpPt = P; bpInkK = ink;
}
vec2 bpTo(vec3 p) { return vec2(p.x * bpV.x + p.z * bpV.y, p.y - (p.z * bpV.x - p.x * bpV.y) * bpV.z); }
// Distance to a limb that tapers from radius ra at a to rb at b, seen from anywhere, even end-on.
float bpLimb(vec2 q, vec3 a3, vec3 b3, float ra, float rb) {
  vec2 a = bpTo(a3), pa = q - a, ba = bpTo(b3) - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return min(length(pa - ba * h) - mix(ra, rb, h), min(length(pa) - ra, length(pa - ba) - rb));
}
// Two shapes joined as flesh is, with a soft hollow of size k between them.
float bpJoin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
// Lay a part down: its colour, its ink, and the cover it adds.
vec3 bpPart(vec3 col, vec3 c, float d, float ink) {
  float f = aaFill(d * bpSz, bpAa);
  bpCov = max(bpCov, f);
  col = mix(col, c, f);
  return ink > 0.01 ? bpInk(col, bpInkK, d * bpSz, bpAa, bpPt + ink * 9.0, ink) : col;
}
// One leg at a walk: the hoof stays on the ground three beats in five, going back under the body, then is picked up and
// swung forward. top: where it leaves the body; x: where the hoof stands at rest; r: radii at the top, the knee, the
// fetlock; bend: which way the joint breaks (- a knee, + a hock). mv 0 standing .. 1 walking.
float bpLeg(vec2 q, vec3 top, float x, vec3 r, float bend, float ph, float stride, float mv) {
  float c = fract(ph), sw = max(c - 0.62, 0.0) / 0.38;
  float along = c < 0.62 ? mix(-1.0, 1.0, c / 0.62) : mix(1.0, -1.0, smoothstep(0.0, 1.0, sw));
  float lift = sin(sw * 3.1416) * mv;
  vec3 f = vec3(x + along * stride * mv, 0.035 + lift * 0.09, top.z * 0.85);
  vec3 k = mix(top, f, 0.52) + vec3(bend * (0.025 + 0.05 * lift) - 0.05 * lift, 0.035 * lift, 0.0);
  float d = bpJoin(bpLimb(q, top, k, r.x, r.y), bpLimb(q, k, f + vec3(0.0, 0.03, 0.0), r.y * 0.92, r.z), 0.03);
  // the hoof, toe forward
  vec2 h = q - bpTo(f);
  h.x += (0.008 + (0.02 - h.y) * 0.25) * bpV.x;
  return min(d, max(max(abs(h.x) - r.z * 1.35, h.y - 0.025), -h.y - 0.035));
}
// The coat: light along the back, a warm shadow under the belly, darker stockings.
vec3 bpCoat(vec2 q, vec3 hide, float back) {
  return hide * (0.66 + 0.5 * smoothstep(back - 0.24, back, q.y)) * (0.92 + 0.16 * noise(q * 11.0 + 3.0)) * mix(0.72, 1.0, smoothstep(0.02, 0.3, q.y));
}
// Someone in the saddle, about the seat, 1 as on a mule. hat: 1 a wide brim, 0 a hood of the coat's own cloth.
vec3 bpRiderOn(vec3 col, vec2 q, vec3 coat, vec3 dark, float hat, float ml) {
  vec3 skin = bpLin(vec3(0.6, 0.42, 0.32)) * ml;
  float ahead = bpV.x, front = bpV.y;
  for (int k = 0; k < 2; k++) {
    float sd = k == 0 ? -1.0 : 1.0;                         // the far side, then the near one
    if (k == 1) {
      float body = bpJoin(bpLimb(q, vec3(0.012, 0.02, 0.0), vec3(0.0, 0.18, 0.0), 0.074, 0.055), bpLimb(q, vec3(0.0, 0.185, -0.042), vec3(0.0, 0.185, 0.042), 0.045, 0.045), 0.03);
      col = bpPart(col, coat * mix(1.16, 0.7, smoothstep(-0.07, 0.08, q.x)), body, 0.55);
    }
    // a bent leg and a boot in the stirrup
    float shin = bpLimb(q, vec3(-0.085, -0.055, sd * 0.13), vec3(-0.065, -0.185, sd * 0.14), 0.034, 0.024);
    col = bpPart(col, dark * 1.5, shin, 0.0);
    col = bpPart(col, dark * 0.8, min(bpLimb(q, vec3(-0.068, -0.165, sd * 0.14), vec3(-0.066, -0.215, sd * 0.14), 0.028, 0.024), bpLimb(q, vec3(-0.066, -0.222, sd * 0.14), vec3(-0.115, -0.228, sd * 0.145), 0.02, 0.015)), 0.0);
    col = bpPart(col, coat * (k == 0 ? 0.8 : 0.92), bpLimb(q, vec3(0.012, 0.0, sd * 0.03), vec3(-0.085, -0.055, sd * 0.12), 0.058, 0.044), 0.4);
    // an arm to the reins
    col = bpPart(col, skin, length(q - bpTo(vec3(-0.158, 0.084, sd * 0.02))) - 0.02, 0.0);
    col = bpPart(col, coat * (k == 0 ? 0.78 : 0.95), min(bpLimb(q, vec3(-0.002, 0.195, sd * 0.055), vec3(-0.07, 0.105, sd * 0.085), 0.033, 0.027), bpLimb(q, vec3(-0.07, 0.105, sd * 0.085), vec3(-0.15, 0.085, sd * 0.025), 0.026, 0.018)), 0.45);
  }
  vec2 hd = q - bpTo(vec3(-0.012, 0.3, 0.0));
  float face = length((hd + vec2(0.02 * ahead, 0.004)) * vec2(1.15 + 0.1 * front, 1.0));
  if (hat > 0.5) {
    col = bpPart(col, dark * 1.2, length(hd * vec2(1.06, 1.0)) - 0.054, 0.0);      // hair
    col = bpPart(col, skin, face - 0.046, 0.0);
    // a wide brim seen from a little above, and the crown of it
    float brim = bpBox(hd - vec2(0.0, 0.032), vec2(0.092, 0.009 + 0.006 * front), 0.009 + 0.006 * front);
    return bpPart(col, dark * 1.8, min(brim, bpBox(hd - vec2(0.004 * ahead, 0.062), vec2(0.046, 0.026), 0.018)), 0.4);
  }
  float hood = bpJoin(length(hd * vec2(1.05, 0.95)) - 0.066, bpLimb(q, vec3(0.012, 0.24, 0.0), vec3(0.0, 0.2, 0.0), 0.05, 0.06), 0.04);
  col = bpPart(col, coat * mix(1.2, 0.75, smoothstep(-0.05, 0.07, q.x)), hood, 0.5);
  float veil = length((hd + vec2(0.03 * ahead, 0.002)) * vec2(1.35 - 0.25 * front, 1.0)) - 0.041;
  col = bpPart(col, skin * 0.85, veil, 0.0);
  return bpPart(col, coat * 0.8, max(veil - 0.002, hd.y + 0.012), 0.0);           // a veil across the face
}
// A lantern hung from the saddle: a small glass in a frame, and its light once it is dark.
vec3 bpLantern(vec3 col, vec2 q, vec3 at, vec3 dark, vec3 warm, float lit) {
  vec2 g = q - bpTo(at);
  float d = bpBox(g, vec2(0.016, 0.024), 0.004);
  col = bpPart(col, dark, min(d, sdSeg2(g, vec2(0.0, 0.024), vec2(0.0, 0.06)) - 0.004), 0.0);
  col = bpPart(col, mix(dark * 2.5, warm * 1.5, lit), d + 0.007, 0.0);
  return col + warm * (exp(-dot(g, g) / 0.0035) * 0.8 + exp(-dot(g, g) / 0.06) * 0.1) * lit;
}
// A mule and its rider. a: where on the ground (x, how far below the horizon), the turn, the step; mv walking 0..1.
// load: 0 none, 1 a crate, 2 a bundle in a cloth; look: how far that cloth has been folded back.
vec3 bpRider(vec3 col, vec2 P, vec4 a, float mv, vec3 hide, vec3 coat, vec3 cloth, vec3 dark, vec3 ink, float ml, float load, float look, float t, float aa) {
  float h = a.y * 0.7085;
  vec2 q = (P - vec2(a.x, 0.368 - a.y)) / h;
  if (abs(q.x) > 0.75 || q.y < -0.25 || q.y > 1.15) return col;
  bpView(P, a.z, a.y, h, aa, ink);
  float front = smoothstep(0.25, 0.7, bpV.y), ph = a.w;
  col *= 1.0 - 0.34 * bpShadow(q, vec2(0.05 * bpV.x, -0.02), vec2(0.4 * bpV.x + 0.17 * bpV.y, 0.045 + 0.06 * bpV.y));
  // legs first: the far ones and the hind ones in shade
  vec3 fr = vec3(0.056, 0.025, 0.018), hr = vec3(0.08, 0.028, 0.018);
  float hn = bpLeg(q, vec3(0.25, 0.43, 0.06), 0.265, hr, 1.0, ph + 0.75, 0.15, mv), fn = bpLeg(q, vec3(-0.2, 0.42, 0.062), -0.205, fr, -1.0, ph, 0.15, mv);
  float hf = bpLeg(q, vec3(0.21, 0.43, -0.06), 0.2, hr * 0.92, 1.0, ph + 0.25, 0.15, mv), ff = bpLeg(q, vec3(-0.17, 0.42, -0.062), -0.16, fr * 0.94, -1.0, ph + 0.5, 0.15, mv);
  vec3 leg = bpCoat(q, hide, 0.62);
  // a thin tail with a brush to it, a stiff mane, and long ears, the one thing nobody mistakes
  float sway = 0.03 * sin(ph * 6.283) * mv;
  col = bpPart(col, hide * 0.38, min(bpLimb(q, vec3(0.342, 0.555, 0.0), vec3(0.385, 0.42, 0.0), 0.015, 0.012), bpLimb(q, vec3(0.385, 0.42, 0.0), vec3(0.39, 0.25, sway), 0.014, 0.026)), 0.0);
  col = bpPart(col, hide * 0.42, hf, 0.45);
  col = bpPart(col, leg * mix(1.0, 0.5, front), hn, 0.45);
  col = bpPart(col, mix(hide * 0.5, leg * 0.92, front), ff, 0.45);
  q.y -= 0.007 * sin(ph * 12.566) * mv * smoothstep(0.1, 0.45, q.y);
  float nod = 0.014 * sin(ph * 12.566 + 0.8) * mv;
  float body = bpJoin(bpLimb(q, vec3(-0.19, 0.5, 0.0), vec3(0.06, 0.485, 0.0), 0.118, 0.128), bpLimb(q, vec3(0.06, 0.485, 0.0), vec3(0.235, 0.515, 0.0), 0.128, 0.118), 0.04);
  vec3 poll = vec3(-0.385, 0.775 + nod, 0.0), nose = vec3(-0.515, 0.65 + nod * 1.3, 0.0);
  float neck = bpLimb(q, vec3(-0.215, 0.545, 0.0), poll, 0.098, 0.05);
  float all = bpJoin(bpJoin(body, neck, 0.09), fn, 0.045);
  if (front < 0.4) all = bpJoin(all, hn, 0.045); else all = bpJoin(all, ff, 0.045);
  col = bpPart(col, leg, all, 0.62);
  // a blanket under the saddle and a girth
  vec2 b = q - bpTo(vec3(0.03, 0.55, 0.0));
  float bl = max(bpBox(b, vec2(0.125 * bpV.x + 0.13 * bpV.y, 0.085), 0.02), body - 0.012);
  col = bpPart(col, mix(cloth, cloth * vec3(1.5, 1.35, 0.9), step(0.62, fract(b.y * 21.0 + 0.5))), bl, 0.45);
  col = bpPart(col, dark, max(bpLimb(q, vec3(-0.03, 0.48, 0.12), vec3(-0.03, 0.36, 0.05), 0.006, 0.006), body), 0.0);
  col = bpPart(col, dark * 1.25, bpJoin(bpLimb(q, vec3(-0.05, 0.635, 0.0), vec3(0.1, 0.635, 0.0), 0.022, 0.024), min(bpLimb(q, vec3(-0.06, 0.64, 0.0), vec3(-0.066, 0.685, 0.0), 0.016, 0.012), bpLimb(q, vec3(0.11, 0.64, 0.0), vec3(0.122, 0.68, 0.0), 0.02, 0.014)), 0.02), 0.0);
  if (load > 1.5) {
    // a bundle in a cloth behind the saddle, which the lamp gets into: five points and a band
    vec2 c = q - bpTo(vec3(0.225, 0.69, 0.0));
    vec3 gold = bpLin(vec3(0.97, 0.76, 0.28)) * (0.6 + 0.5 * ml);
    vec2 e = (c + vec2(0.0, 0.01)) / 0.078;
    float cd = max(max(abs(e.x) - 1.0, -e.y), e.y - 0.55 - 0.85 * (1.0 - abs(fract(e.x * 1.25 + 0.5) - 0.5) * 2.0)) * 0.078;
    col = mix(col, gold * (0.8 + 0.4 * smoothstep(0.6, -0.6, e.x)), aaFill(cd * h, aa) * look);
    bpCov = max(bpCov, aaFill(cd * h, aa) * look);
    float bn = bpBox(c + vec2(0.0, 0.012 + 0.022 * look), vec2(0.088, 0.064 - 0.028 * look), 0.035);
    col = bpPart(col, bpLin(vec3(0.58, 0.2, 0.26)) * ml * (0.85 + 0.3 * noise(c * 30.0)), bn, 0.6);
    c.y -= 0.04;
    col += bpLin(vec3(1.0, 0.8, 0.35)) * look * (exp(-dot(c, c) / 0.09) * 0.1 + exp(-dot(c, c) / 0.0012) * pow(max(0.0, sin(t * 1.3)), 24.0) * 0.9);
  } else if (load > 0.5) {
    // a crate, roped on across the saddle's back
    vec2 c = q - bpTo(vec3(0.235, 0.705, 0.0));
    float w = 0.09 * bpV.x + 0.15 * bpV.y;
    vec3 wood = bpLin(vec3(0.66, 0.48, 0.29)) * ml * (0.78 + 0.22 * step(0.14, fract(c.y * 22.0 + 0.5)));
    wood = mix(wood, dark, aaFill((abs(abs(c.x) - w * 0.52) - 0.007) * h, aa) * 0.8);
    col = bpPart(col, wood, bpBox(c, vec2(w, 0.068), 0.006), 0.65);
  }
  vec2 seat = q - bpTo(vec3(0.03, 0.665, 0.0));
  col = bpRiderOn(col, seat, coat, dark, 1.0, ml);
  // the neck and the head, before everything else when it comes our way
  vec3 mid = mix(poll, nose, 0.55);
  float head = bpJoin(bpLimb(q, poll + vec3(-0.012, -0.005, 0.0), mid, 0.055, 0.04), bpLimb(q, mid, nose, 0.038, 0.033), 0.02);
  col = bpPart(col, hide * 0.38, min(bpLimb(q, poll + vec3(0.006, 0.035, 0.03), poll + vec3(0.03, 0.155, 0.06), 0.023, 0.008), bpLimb(q, poll + vec3(-0.012, 0.035, -0.03), poll + vec3(-0.018, 0.155, -0.06), 0.023, 0.008)), 0.3);
  col = bpPart(col, hide * 0.38, bpLimb(q, poll + vec3(0.04, 0.02, 0.0), vec3(-0.165, 0.645, 0.0), 0.017, 0.013), 0.0);
  float chest = front > 0.4 ? bpJoin(neck, bpLimb(q, vec3(-0.2, 0.5, 0.0), vec3(-0.2, 0.47, 0.0), 0.112, 0.1), 0.06) : neck;
  col = bpPart(col, leg * mix(1.0, 0.86, front), chest, 0.5 * front);
  head = bpJoin(head, neck + 0.1 * front, 0.035);
  col = bpPart(col, bpCoat(q + vec2(0.0, 0.05 * front), hide, 0.62), head, 0.62 * mix(smoothstep(0.0, 0.03, neck), 1.0, front));
  float in_ = aaFill(head * h, aa);
  vec2 n = q - bpTo(nose);
  col = mix(col, mix(hide, vec3(0.8, 0.74, 0.64) * ml, 0.55), in_ * smoothstep(0.075, 0.035, length(n)));
  // the eyes and the nostrils that can be seen from here
  float e = min(length(q - bpTo(poll + vec3(-0.03, 0.0, 0.043))), length(q - bpTo(poll + vec3(-0.03, 0.0, -0.043))) + (1.0 - front)) - 0.012;
  e = min(e, min(length(q - bpTo(nose + vec3(-0.012, 0.006, 0.015))), length(q - bpTo(nose + vec3(-0.012, 0.006, -0.015))) + (1.0 - front)) - 0.007);
  col = mix(col, dark * 0.6, in_ * aaFill(e * h, aa));
  // the bridle, and the reins to the rider's hands
  float tack = min(bpLimb(q, nose + vec3(0.035, 0.055, 0.03), nose + vec3(0.055, -0.005, 0.03), 0.006, 0.006), bpLimb(q, nose + vec3(0.045, 0.03, 0.03), poll + vec3(0.02, 0.015, 0.045), 0.005, 0.005));
  tack = min(tack, min(bpLimb(q, nose + vec3(0.03, 0.05, -0.034), nose + vec3(0.03, 0.05, 0.034), 0.006, 0.006), bpLimb(q, nose + vec3(0.045, 0.03, -0.03), poll + vec3(0.02, 0.015, -0.045), 0.005, 0.005) + (1.0 - front)));
  col = mix(col, dark, in_ * aaFill(tack * h, aa));
  float rein = min(bpLimb(q, vec3(-0.128, 0.749, 0.02), vec3(-0.3, 0.67, 0.09), 0.0045, 0.0045), bpLimb(q, vec3(-0.3, 0.67, 0.09), nose + vec3(0.05, 0.01, 0.035), 0.0045, 0.0045));
  return mix(col, dark, aaFill(rein * h, aa) * 0.9);
}
// The courier's camel: tall on thin legs, the neck a long swan's curve, the head carried level.
vec3 bpCamel(vec3 col, vec2 P, vec4 a, float mv, vec3 hide, vec3 dark, vec3 ink, float ml, float aa) {
  float sz = a.y * 0.654, ph = a.w;
  vec2 q = (P - vec2(a.x, 0.368 - a.y)) / sz;
  if (abs(q.x) > 1.0 || q.y < -0.25 || q.y > 1.6) return col;
  bpView(P, a.z, a.y, sz, aa, ink);
  float front = smoothstep(0.25, 0.7, bpV.y);
  col *= 1.0 - 0.34 * bpShadow(q, vec2(0.08 * bpV.x, -0.02), vec2(0.55 * bpV.x + 0.24 * bpV.y, 0.05 + 0.07 * bpV.y));
  // it paces: the two legs of a side go together
  vec3 fr = vec3(0.07, 0.036, 0.024), hr = vec3(0.09, 0.037, 0.024);
  float fn = bpLeg(q, vec3(-0.215, 0.6, 0.085), -0.215, fr, -0.6, ph + 0.08, 0.2, mv), hn = bpLeg(q, vec3(0.285, 0.62, 0.08), 0.31, hr, 1.3, ph, 0.2, mv);
  float ff = bpLeg(q, vec3(-0.165, 0.6, -0.085), -0.15, fr * 0.94, -0.6, ph + 0.58, 0.2, mv), hf = bpLeg(q, vec3(0.24, 0.62, -0.08), 0.235, hr * 0.94, 1.3, ph + 0.5, 0.2, mv);
  vec3 leg = bpCoat(q, hide, 0.9);
  col = bpPart(col, hide * 0.38, min(bpLimb(q, vec3(0.372, 0.74, 0.0), vec3(0.415, 0.6, 0.0), 0.014, 0.01), bpLimb(q, vec3(0.415, 0.6, 0.0), vec3(0.415, 0.5, 0.0), 0.012, 0.024)), 0.0);
  col = bpPart(col, hide * 0.42, hf, 0.45);
  col = bpPart(col, leg * mix(1.0, 0.5, front), hn, 0.45);
  col = bpPart(col, mix(hide * 0.5, leg * 0.92, front), ff, 0.45);
  q.y -= 0.012 * sin(ph * 12.566) * mv * smoothstep(0.1, 0.6, q.y);
  q.x -= 0.012 * sin(ph * 6.283) * mv * bpV.y * smoothstep(0.3, 0.8, q.y);     // and so it rolls
  float nod = 0.022 * sin(ph * 12.566 + 1.0) * mv;
  float body = bpJoin(bpLimb(q, vec3(-0.2, 0.7, 0.0), vec3(0.08, 0.7, 0.0), 0.15, 0.155), bpLimb(q, vec3(0.08, 0.7, 0.0), vec3(0.27, 0.715, 0.0), 0.155, 0.105), 0.05);
  body = bpJoin(body, bpLimb(q, vec3(0.05, 0.76, 0.0), vec3(0.07, 0.925, 0.0), mix(0.19, 0.15, bpV.y), 0.075), 0.12);   // the hump
  float low = bpLimb(q, vec3(-0.27, 0.69, 0.0), vec3(-0.46, 0.645, 0.0), 0.115, 0.078);
  float all = bpJoin(bpJoin(body, low, 0.06), fn, 0.04);
  if (front < 0.4) all = bpJoin(all, hn, 0.04); else all = bpJoin(all, ff, 0.04);
  col = bpPart(col, leg, all, 0.62);
  // the saddle rug over the hump, its stripes and its tassels
  vec2 rq = q - bpTo(vec3(0.065, 0.82, 0.0));
  float rug = max(bpBox(rq, vec2(0.128 * bpV.x + 0.2 * bpV.y, 0.19), 0.04), body - 0.014);
  rug = max(rug, -rq.y - 0.155 - 0.03 * step(0.45, fract(rq.x * 24.0)));
  vec3 rc = mix(bpLin(vec3(0.64, 0.18, 0.15)), bpLin(vec3(0.92, 0.72, 0.38)), step(0.7, fract(q.y * 13.0)));
  rc = mix(rc, bpLin(vec3(0.2, 0.3, 0.42)), step(0.86, fract(q.y * 6.5 + 0.2)));
  col = bpPart(col, rc * ml, rug, 0.5);
  // the courier: the blue hood and cloak known on every road
  bpSz = sz * 1.083;                                       // a person's size, in the camel's units
  col = bpRiderOn(col, (q - bpTo(vec3(0.03, 1.045, 0.0))) / 1.083, bpLin(vec3(0.2, 0.36, 0.62)) * ml, dark, 0.0, ml);
  bpSz = sz;
  // the pouch at the near flank: canvas, a flap, and a red seal the size of a promise
  vec2 pq = rot2(0.14 * bpV.x) * (q - bpTo(vec3(0.27, 0.84, 0.13)));
  float w = 0.105 * bpV.x + 0.05 * bpV.y, wide = w / 0.105;
  vec3 can = bpLin(vec3(0.88, 0.77, 0.54)) * ml;
  can = mix(can, can * 0.5, aaFill((abs(pq.y - 0.035 + abs(pq.x) * 0.3 / wide) - 0.006) * sz, aa));
  can = mix(can, bpLin(vec3(0.8, 0.12, 0.1)) * max(ml, 0.5), aaFill((length((pq - vec2(0.0, 0.012)) / vec2(min(wide, 1.0), 1.0)) - 0.028) * sz, aa));
  col = bpPart(col, can, bpBox(pq, vec2(w, 0.1), 0.03), 0.7);
  // the neck, up out of the chest, and the head, with small round ears and shaggy hair on the crown and the throat
  vec3 poll = vec3(-0.665 + nod, 1.12 + nod * 0.4, 0.0), brow = poll + vec3(-0.1, -0.02, 0.0), lip = poll + vec3(-0.19, -0.05, 0.0);
  col = bpPart(col, hide * 0.38, min(min(length(q - bpTo(poll + vec3(0.03, 0.05, 0.035))), length(q - bpTo(poll + vec3(0.03, 0.05, -0.035)))) - 0.022, bpLimb(q, poll + vec3(0.0, 0.045, 0.0), poll + vec3(0.045, 0.02, 0.0), 0.02, 0.022)), 0.2);
  col = bpPart(col, hide * 0.38, bpLimb(q, vec3(-0.375, 0.545, 0.0), vec3(-0.5, 0.575, 0.0), 0.02, 0.016), 0.0);
  float neck = bpJoin(low, bpLimb(q, vec3(-0.46, 0.645, 0.0), vec3(-0.585, 0.755, 0.0), 0.078, 0.06), 0.05);
  neck = bpJoin(neck, bpLimb(q, vec3(-0.585, 0.755, 0.0), poll + vec3(0.02, -0.03, 0.0), 0.06, 0.042), 0.05);
  col = bpPart(col, leg, neck, 0.62 * mix(smoothstep(-0.27, -0.4, q.x), 1.0, front));
  float head = bpJoin(bpLimb(q, poll, brow, 0.055, 0.042), bpLimb(q, brow, lip, 0.039, 0.032), 0.025);
  col = bpPart(col, bpCoat(q, hide, 0.9) * mix(1.0, 1.08, front), head, 0.62 * mix(smoothstep(-0.02, 0.02, 0.0 - (q.x - bpTo(poll).x)), 1.0, front));
  // heavy-lidded eyes, the nostrils and the long split lip
  float in_ = aaFill(head * sz, aa);
  float e = min(length(q - bpTo(poll + vec3(-0.052, 0.014, 0.046))), length(q - bpTo(poll + vec3(-0.052, 0.014, -0.046))) + (1.0 - front)) - 0.0125;
  e = min(e, min(length(q - bpTo(poll + vec3(-0.2, -0.038, 0.014))), length(q - bpTo(poll + vec3(-0.2, -0.038, -0.014))) + (1.0 - front)) - 0.007);
  e = min(e, bpLimb(q, poll + vec3(-0.215, -0.064, 0.0), poll + vec3(-0.14, -0.054, 0.03), 0.004, 0.004));
  col = mix(col, dark * 0.6, in_ * aaFill(e * sz, aa));
  float tack = min(bpLimb(q, poll + vec3(-0.13, 0.02, 0.034), poll + vec3(-0.12, -0.075, 0.03), 0.006, 0.006), bpLimb(q, poll + vec3(-0.125, -0.02, 0.036), poll + vec3(0.02, 0.0, 0.05), 0.006, 0.006));
  tack = min(tack, bpLimb(q, poll + vec3(-0.12, 0.012, -0.036), poll + vec3(-0.12, 0.012, 0.036), 0.006, 0.006));
  col = mix(col, bpLin(vec3(0.64, 0.18, 0.15)) * ml, in_ * aaFill(tack * sz, aa));
  float rein = min(bpLimb(q, vec3(-0.14, 1.136, 0.02), vec3(-0.4, 0.98, 0.1), 0.005, 0.005), bpLimb(q, vec3(-0.4, 0.98, 0.1), poll + vec3(-0.11, -0.055, 0.03), 0.005, 0.005));
  return mix(col, dark, aaFill(rein * sz, aa) * 0.9);
}
// the two sips at the tea table, 0 glass down .. 1 raised
float bpSip(float et) { return smoothstep(26.0, 27.5, et) * (1.0 - smoothstep(33.0, 34.5, et)) + smoothstep(39.0, 40.5, et) * (1.0 - smoothstep(44.0, 45.5, et)); }
float bpGlow(vec2 p, vec2 c, float r) { vec2 d = p - c; return exp(-dot(d, d) / (r * r)); }

const float BP_LIFT = 0.11;   // screen heights

vec3 renderBorderPost(vec2 uv) {
  float t = u_time;
  float asp = u_resolution.x / u_resolution.y;
  vec2 P = vec2((uv.x - 0.5) * asp, uv.y);
  P.x += u_pointer.x * 0.006;
  float aa = 1.6 / u_resolution.y;
  bool low = u_bpS.x > 0.5;
  bpOct = low ? 2 : 3;
  vec2 px = uv * u_resolution;   // screen pixels, for the paper (it does not move with the view)
  float wx = u_bpS.y;
  float snow = wx > 0.5 && wx < 1.5 ? 1.0 : 0.0;
  float mist = wx > 1.5 && wx < 2.5 ? 1.0 : 0.0;
  float clear = wx > 2.5 ? 1.0 : 0.0;
  float motion = u_bpS.z;
  float tm = t * motion;
  float kind = u_bpE.x, et = u_bpE.y, eseed = u_bpE.z;
  // the dust storm: 0 -> 1 over its roll-in (0-20 s), held through the peak, back to 0 as it clears (65-85 s)
  float ef = kind > 0.5 ? u_bpE.w : 0.0;       // the encounter's opacity: it fades when it is a still picture or cut short
  bool isStorm = kind > 4.5 && kind < 5.5, isPlow = kind > 9.5 && kind < 10.5, isSwap = kind > 12.5 && kind < 13.5;
  bool isCamel = kind > 13.5 && kind < 14.5, isMilky = kind > 14.5;
  // the snowplow: how far down the road is clear (it stops dead at the line, y 0.236), snow drifting back over it later
  float plowed = isPlow ? smoothstep(20.0, 29.0, et) * (1.0 - smoothstep(56.0, 66.0, et)) * ef : 0.0;
  // the exchange: the booth's lights go out for it, and come back as if nothing had happened
  float hush = isSwap ? smoothstep(3.0, 8.0, et) * (1.0 - smoothstep(64.0, 71.0, et)) * ef : 0.0;
  // the Milky Way: the floodlight goes out, eyes adjust, and it comes up over the pass
  if (isMilky) hush = smoothstep(9.0, 12.0, et) * (1.0 - smoothstep(72.0, 77.0, et)) * ef;
  float milky = isMilky ? smoothstep(12.0, 26.0, et) * (1.0 - smoothstep(66.0, 74.0, et)) * ef : 0.0;
  float storm = isStorm ? ef * smoothstep(0.0, 20.0, et) * (1.0 - smoothstep(65.0, 85.0, et)) : 0.0;
  float stormPeak = isStorm ? ef * smoothstep(14.0, 22.0, et) * (1.0 - smoothstep(62.0, 72.0, et)) : 0.0;
  float night = u_bpW.w + u_bpW.z * 0.45;
  float day = u_bpW.x + u_bpW.y;
  float lamps = clamp(u_bpW.w + u_bpW.z * 0.85 + u_bpW.x * 0.35, 0.0, 1.0); // floodlight and windows
  float glowK = u_bpW.z;                                                       // alpenglow
  // Phones: the view widens (the whole post stays in frame, more sky above) and sits a little higher, clear of
  // the player dock. In portrait (asp < 0.8) the flagpoles also stand closer in (see flagX), so the booth, the
  // arm, both flags and the floodlight mast fit from 390 px wide: the view spans about x -0.56 .. 0.76.
  float land = smoothstep(0.6, 1.3, asp);
  float port = 1.0 - smoothstep(0.7, 0.85, asp);
  float zoom = clamp(mix(1.32, 1.48, land) / asp, 1.0, 2.9);
  // The whole picture sits BP_LIFT up the screen, so what happens at the arm is clear of the caption and its scrim.
  P = vec2(P.x * zoom + mix(-0.1, 0.1, port) * (1.0 - land), (P.y - BP_LIFT - mix(0.25, 0.205, port) * (1.0 - land)) * zoom);
  aa *= zoom;
  float pxw = zoom / u_resolution.y; // one screen pixel in P
  bpPx = pxw;

  // ---- Palette (on-screen colours; dawn, golden, twilight, midnight) ----
  // watercolour palettes: dawn peach and pale rose over cool indigo shadow; golden a sun-baked ochre sky over
  // terracotta; twilight coral and apricot alpenglow melting into lavender-plum; midnight a Prussian-blue ink wash
  vec3 skyTop = bpLin(bpMix4(vec3(0.3, 0.33, 0.55), vec3(0.5, 0.56, 0.66), vec3(0.15, 0.12, 0.3), vec3(0.012, 0.03, 0.075)));
  vec3 skyMid = bpLin(bpMix4(vec3(0.8, 0.68, 0.74), vec3(0.86, 0.7, 0.5), vec3(0.6, 0.38, 0.52), vec3(0.03, 0.07, 0.14)));
  vec3 skyHor = bpLin(bpMix4(vec3(0.97, 0.8, 0.7), vec3(0.97, 0.78, 0.48), vec3(0.98, 0.64, 0.48), vec3(0.08, 0.12, 0.21)));
  vec3 rockLit = bpLin(bpMix4(vec3(0.74, 0.58, 0.62), vec3(0.8, 0.52, 0.37), vec3(0.74, 0.47, 0.53), vec3(0.22, 0.23, 0.33)));
  vec3 rockSh = bpLin(bpMix4(vec3(0.3, 0.3, 0.48), vec3(0.44, 0.3, 0.32), vec3(0.36, 0.27, 0.45), vec3(0.08, 0.09, 0.16)));
  vec3 snowLit = bpLin(bpMix4(vec3(0.98, 0.9, 0.92), vec3(1.0, 0.95, 0.86), vec3(1.0, 0.82, 0.8), vec3(0.62, 0.66, 0.8)));
  vec3 snowSh = bpLin(bpMix4(vec3(0.6, 0.67, 0.86), vec3(0.7, 0.75, 0.88), vec3(0.52, 0.56, 0.8), vec3(0.22, 0.26, 0.4)));
  vec3 hillC = bpLin(bpMix4(vec3(0.46, 0.36, 0.42), vec3(0.62, 0.43, 0.32), vec3(0.4, 0.26, 0.34), vec3(0.07, 0.075, 0.11)));
  vec3 groundC = bpLin(bpMix4(vec3(0.8, 0.68, 0.56), vec3(0.86, 0.7, 0.48), vec3(0.66, 0.5, 0.44), vec3(0.05, 0.07, 0.12)));
  vec3 concrete = bpLin(bpMix4(vec3(0.6, 0.6, 0.62), vec3(0.72, 0.66, 0.58), vec3(0.32, 0.3, 0.36), vec3(0.1, 0.1, 0.12)));
  vec3 darkC = bpLin(bpMix4(vec3(0.12, 0.12, 0.15), vec3(0.16, 0.14, 0.13), vec3(0.07, 0.065, 0.09), vec3(0.015, 0.015, 0.022)));
  vec3 warm = bpLin(vec3(0.97, 0.72, 0.4)) * 1.15;   // window and lamp light
  vec3 floodC = bpLin(vec3(0.93, 0.86, 0.68));
  // snow and mist grey the light
  vec3 grey = vec3(dot(skyMid, vec3(0.3, 0.5, 0.2)));
  skyTop = mix(skyTop, grey * 0.7 + bpLin(vec3(0.1, 0.11, 0.14)) * u_bpW.w, snow * 0.7);
  skyMid = mix(skyMid, grey, snow * 0.7 + mist * 0.3);
  skyHor = mix(skyHor, grey * 1.1, snow * 0.75 + mist * 0.35);
  rockLit = mix(rockLit, rockSh, snow * 0.6);
  snowLit = mix(snowLit, vec3(dot(snowLit, vec3(0.33))), snow * 0.7);
  glowK *= 1.0 - snow;

  // Sun low on the left (west) at golden and twilight; the moon high on the right at midnight.
  vec2 sunP = vec2(-0.75, mix(0.7, 0.5, u_bpW.z / max(u_bpW.y + u_bpW.z, 0.001)));
  vec2 moonP = vec2(0.55, 0.805);

  vec3 col;
  // =====================================================================
  // SKY
  // =====================================================================
  float s = clamp((P.y - 0.45) / 0.55, 0.0, 1.0);
  col = mix(skyHor, skyMid, smoothstep(0.0, 0.35, s));
  col = mix(col, skyTop, smoothstep(0.3, 1.0, s));
  // the sky laid in one wet wash: soft blooms where the pigment settled, a little warmer and cooler in turn
  {
    float bloom = bpFbm(P * vec2(1.6, 3.2) + vec2(0.0, 4.0));
    float blot = bpFbm(P * vec2(6.0, 9.0) + 27.0);
    col *= 0.88 + 0.2 * bloom + 0.1 * (blot - 0.5);
    col *= mix(vec3(0.95, 0.97, 1.1), vec3(1.1, 0.98, 0.9), smoothstep(0.3, 0.7, bloom));
    col *= 1.0 - 0.07 * smoothstep(0.03, 0.0, abs(bloom - 0.55)) * (1.0 - u_bpW.w * 0.6);
  }
  // the ink of an ink inset
  // the pen: warm dark sepia by day, indigo-plum at dusk, Prussian blue at night
  vec3 inkC = bpLin(bpMix4(vec3(0.2, 0.15, 0.2), vec3(0.24, 0.14, 0.09), vec3(0.17, 0.1, 0.19), vec3(0.03, 0.045, 0.09)));
  if (snow < 0.5) {
    float st = starCell(P * 1.3, clear > 0.5 ? 60.0 : 40.0, u_resolution.y / ((clear > 0.5 ? 60.0 : 40.0) * 1.3), 7.0);
    col += vec3(0.9, 0.93, 1.0) * st * smoothstep(0.25, 0.9, night) * smoothstep(0.2, 0.6, s) * 1.5 * (1.0 - mist * 0.6);
    // the evening star at twilight, the moon at midnight
    col += vec3(1.0, 0.97, 0.9) * (bpGlow(P, vec2(0.62, 0.8), 0.006) * 2.5 + bpGlow(P, vec2(0.62, 0.8), 0.03) * 0.15) * u_bpW.z;
    float md = length(P - moonP), moon = u_bpW.w * (1.0 - (kind > 14.5 ? smoothstep(10.0, 22.0, et) * (1.0 - smoothstep(68.0, 76.0, et)) * ef : 0.0)); // it steps aside for the Milky Way
    col += vec3(0.85, 0.88, 1.0) * (exp(-md * 18.0) * 0.25) * moon;
    col = mix(col, vec3(1.05, 1.02, 0.95), bpFill(md - 0.026, aa) * moon);
    // the sun's glow behind the western ranges
    col += bpLin(vec3(1.0, 0.7, 0.45)) * exp(-length(P - sunP) * 3.5) * (u_bpW.y * 0.5 + u_bpW.z * 0.4);
  }
  if (milky > 0.0) {
    // a broad band leaning up out of the pass: ink-blue glow, a warmer heart, a dark rift, and fine star dust
    vec2 m = rot2(-0.95) * (P - vec2(0.05, 0.55));      // x along the band, y across it
    float bend = m.y + 0.05 * sin(m.x * 3.2 + 0.6);
    float cl = smoothstep(0.22, 0.78, bpFbm(m * vec2(7.0, 12.0) + 61.0));
    float fine = bpFbm(m * vec2(26.0, 38.0) + 7.0);
    float wide = exp(-bend * bend / (0.018 + 0.03 * cl));
    float core = exp(-bend * bend / (0.003 + 0.005 * cl)) * (0.55 + 0.45 * exp(-m.x * m.x * 6.0));
    float rift = smoothstep(0.05, 0.0, abs(bend + 0.012 + (cl - 0.5) * 0.09)) * smoothstep(0.3, 0.55, bpFbm(m * vec2(4.0, 13.0) + 17.0));
    vec3 mw = bpLin(vec3(0.34, 0.42, 0.62)) * wide * (0.35 + 0.9 * cl) + bpLin(vec3(0.72, 0.6, 0.6)) * core * (0.3 + 0.8 * cl);
    mw *= (0.55 + 0.9 * fine) * (1.0 - 0.8 * rift);
    float up = smoothstep(0.42, 0.62, P.y);
    col += mw * milky * up * 0.62;
    float dust = starCell(P * 1.3 + 3.1, 95.0, u_resolution.y / (95.0 * 1.3), 23.0) + starCell(P * 1.3 + 9.7, 140.0, u_resolution.y / (140.0 * 1.3), 41.0);
    col += vec3(0.92, 0.94, 1.0) * dust * milky * up * (0.25 + 2.4 * wide) * (1.0 - 0.7 * rift);
  }
  // high thin cloud, catching the light at dusk
  {
    // brushed streaks of cloud, laid on wet and left to feather
    float c = bpFbm(vec2(P.x * 1.6 + t * 0.004, P.y * 7.0));
    float band = smoothstep(0.5, 0.72, c) * smoothstep(0.6, 0.75, P.y) * (1.0 - smoothstep(0.95, 1.15, P.y));
    vec3 cc = mix(skyMid * 1.3, bpLin(vec3(0.97, 0.66, 0.58)), glowK * 0.8) * (1.0 - u_bpW.w * 0.75);
    col = mix(col, cc, band * 0.22 * (1.0 - snow));
  }

  // =====================================================================
  // MOUNTAINS: far range, then near range
  // =====================================================================
  vec3 rf = bpRange(P.x, BP_FAR, BP_FAR_NT);
  float sadF = bpSaddle(P.x, 0.04, BP_SAD_F, 1.15);
  bool inSadF = sadF < rf.x;
  float hf = min(rf.x, sadF);
  vec3 rn = bpRange(P.x, BP_NEAR, BP_NEAR_NT);
  float sadN = bpSaddle(P.x, 0.05, BP_SAD_N, 0.95);
  // around the pass the near range is the saddle itself: two shoulders rising either side of the crest
  float sw = exp(-pow((P.x - 0.05) / 0.15, 2.0));
  bool inSadN = sw > 0.3;
  float hn = mix(rn.x, min(sadN, max(rn.x, 0.5)), sw);
  float hh = bpHill(P.x);
  // Each nearer layer's wash is opaque below its edge: a farther one is not painted where a nearer one will
  // cover it whole (the margin clears the edges' wobble), the biggest saving in the frame.
  bool lowCover = P.y < max(hh, 0.33) - 0.012;   // the foothills and the apron
  bool farHidden = lowCover || P.y < hn - 0.012;  // ... and the near range
  // the next country's range, pale in the distance, seen through the notch
  if (!farHidden && P.y > hf - 0.012) {
    vec3 rd = bpRange(P.x * 1.7 + 0.3, vec4(0.12, 0.555, 0.07, 29.0), vec2(1.0, 0.0));
    if (P.y < rd.x + aa) {
      float face = bpRangeFace(vec2(P.x * 1.7 + 0.3, P.y), vec4(0.12, 0.555, 0.07, 29.0), vec2(1.0, 0.0), aa * 1.7).x;
      vec3 m = mix(mix(skyMid, skyHor, 0.6), mix(skyMid, snowLit, 0.35), 0.25 + 0.35 * face);
      m = mix(m, mix(snowSh, snowLit, face) * 0.8, smoothstep(0.585, 0.59, P.y) * 0.6);
      col = mix(col, m, bpFill(P.y - rd.x, aa));
    }
  }
  float wobF = abs(P.y - hf) < 0.02 ? bpWob(P) : 0.0;        // only near the edge it moves
  if (P.y < hf + aa + 0.004 && !farHidden) {
    float depth = hf - P.y;
    vec4 rfF = bpRangeFace(P, BP_FAR, BP_FAR_NT, aa * 1.8);
    float face = rfF.x;
    // the notch's two walls: the east wall faces the sunset
    if (inSadF && P.y > sadF - 0.07) face = mix(face, P.x > 0.04 ? 0.85 : 0.22, smoothstep(sadF - 0.07, sadF - 0.02, P.y));
    vec3 rock = mix(rockSh, rockLit, face);
    rock *= mix(1.0, 0.75, smoothstep(0.0, 0.25, depth));
    // the wash: wet-on-wet blotches, warmer and cooler in turn
    // broad soft blooms where the wash pooled and dried, and medium blotches inside them; the pigments part,
    // warm terracotta-rose in one bloom and cool violet in the next
    float bigF = bpFbm(P * vec2(2.4, 1.8) + 5.0);
    float blF = bpFbm(P * vec2(9.0, 6.0) + 11.0);
    rock *= 0.8 + 0.3 * smoothstep(0.32, 0.68, blF) + 0.18 * (bigF - 0.5);
    float sepF = smoothstep(0.3, 0.7, bigF);
    rock *= mix(vec3(0.94, 0.95, 1.12), vec3(1.12, 0.97, 0.88), sepF);
    // the wet edge: a dark tideline where a bloom's water stopped
    rock *= 1.0 - 0.14 * smoothstep(0.035, 0.0, abs(bigF - 0.52));
    // snow: in dry weather only the highest far peaks keep a cap; snow weather brings it down every face
    float sl = mix(max(rfF.y - 0.045 - 0.02 * rfF.z, 0.775), max(rfF.y - 0.07 - 0.04 * rfF.z, 0.66) - 0.08, snow);
    // an organic snowline: drifts, gullies and the odd tongue down a couloir, never a regular zigzag
    float jag = abs(P.y - sl) < 0.06 ? (bpFbm(vec2(P.x * 9.0, P.y * 3.0) + 41.0) - 0.5) * 0.1 + (noise(vec2(P.x * 64.0, P.y * 9.0)) - 0.5) * 0.01 : 0.0;
    float sn = smoothstep(-aa, aa, P.y - sl - jag);
    vec3 m = mix(rock, mix(snowSh, snowLit, face), sn);
    // alpenglow on the lit faces near the tops
    m += bpLin(vec3(1.0, 0.55, 0.55)) * face * glowK * smoothstep(0.62, 0.84, P.y) * 0.22;
    // the far peaks sit in the haze at their feet
    m = mix(m, mix(skyMid, skyHor, 0.55), (0.2 + mist * 0.4) * smoothstep(0.7, 0.42, P.y));
    // pigment pooled along the ridge, where the wash dried
    m *= 1.0 - 0.3 * exp(-max(depth + wobF, 0.0) / 0.004);
    col = mix(col, m, bpFill(P.y - hf + wobF, aa * 1.2));
  }
  // a dry-ink contour along the far ridges, and faint along each face's crease
  col = bpInk(col, mix(inkC, rockSh, 0.25), P.y - hf, aa, P, 0.66 * (1.0 - snow * 0.4));
  if (P.y < hf && !low && !farHidden) {
    float dy = rf.z - P.y;
    float cr = P.x - (rf.y + dy * 0.28);
    col = bpInk(col, mix(inkC, rockSh, 0.5), cr * 0.96, aa, P + 3.0, 0.34 * smoothstep(0.16, 0.0, dy) * step(0.0, dy));
  }
  // the road up the far face to the notch: a hairline track, hazed by distance
  {
    float d = bpRoadSeg(P, 0, 4);
    vec3 rc = mix(mix(skyMid, skyHor, 0.5), concrete, 0.35) * (0.8 + 0.4 * day);
    col = mix(col, rc, bpFill(d, aa) * 0.7 * (1.0 - mist));
  }
  float wobN = abs(P.y - hn) < 0.02 ? bpWob(P + 7.0) : 0.0;
  if (P.y < hn + aa + 0.004 && !lowCover) {
    float depth = hn - P.y;
    vec4 rnF = bpRangeFace(P, BP_NEAR, BP_NEAR_NT, aa * 1.8);
    float face = rnF.x;
    if (inSadN && P.y > sadN - 0.08) face = mix(face, P.x > 0.05 ? 0.8 : 0.25, smoothstep(sadN - 0.08, sadN - 0.025, P.y));
    vec3 rock = mix(rockSh * 0.6, rockLit * 0.5, face);
    rock *= mix(1.0, 0.72, smoothstep(0.0, 0.14, depth));
    float bigN = bpFbm(P * vec2(3.0, 2.2) + 19.0);
    float blN = bpFbm(P * vec2(12.0, 8.0) + 23.0);
    rock *= 0.8 + 0.32 * smoothstep(0.32, 0.68, blN) + 0.18 * (bigN - 0.5);
    rock *= mix(vec3(0.93, 0.95, 1.13), vec3(1.14, 0.97, 0.86), smoothstep(0.3, 0.7, bigN));
    rock *= 1.0 - 0.14 * smoothstep(0.035, 0.0, abs(bigN - 0.52));
    // the near range is lower: bare rock in dry weather, snow on its tops only when it snows
    float sl = mix(9.0, max(rnF.y - 0.04 - 0.03 * rnF.z, 0.53) - 0.035, snow);
    float jag = abs(P.y - sl) < 0.04 ? (bpFbm(vec2(P.x * 13.0, P.y * 4.0) + 57.0) - 0.5) * 0.07 + (noise(vec2(P.x * 80.0, P.y * 11.0)) - 0.5) * 0.008 : 0.0;
    float sn = smoothstep(-aa, aa, P.y - sl - jag);
    vec3 m = mix(rock, mix(snowSh, snowLit, face) * 0.85, sn * 0.9);
    m += bpLin(vec3(1.0, 0.5, 0.5)) * face * glowK * smoothstep(0.46, 0.58, P.y) * 0.12;
    m = mix(m, mix(skyMid, skyHor, 0.4), (0.1 + mist * 0.3) * smoothstep(0.5, 0.36, P.y));
    m *= 1.0 - 0.32 * exp(-max(depth + wobN, 0.0) / 0.0035);
    col = mix(col, m, bpFill(P.y - hn + wobN, aa * 1.2));
  }
  col = bpInk(col, inkC, P.y - hn, aa, P + 7.0, 0.78);
  // the hairpins down the near face: a cut in the slope (lit above, a shadowed wall below), then the road
  {
    float d = bpRoadSeg(P, 4, 12);
    float dWall = bpRoadSeg(P + vec2(0.0, 0.0018), 4, 12);
    float dCut = bpRoadSeg(P - vec2(0.0, 0.0014), 4, 12);
    vec3 roadC = mix(mix(rockLit, concrete, 0.5) * 0.8, vec3(dot(groundC, vec3(0.4))) * 2.4, snow * 0.8);
    col = mix(col, rockSh * 0.35, bpFill(dWall, aa) * 0.7);
    col = mix(col, mix(rockLit, roadC, 0.5) * 1.1, bpFill(dCut, aa) * 0.5);
    col = mix(col, roadC * (0.75 + 0.35 * day), bpFill(d, aa));
  }
  // the other side's post on the crest: a hut, one window, their flag
  {
    vec2 hp = vec2(0.062, BP_SAD_N + 0.0015);
    float hut = bpBox(P - hp - vec2(0.0, 0.006), vec2(0.009, 0.006), 0.0005);
    float roofD = bpBox(P - hp - vec2(0.0, 0.0125), vec2(0.0105, 0.0012), 0.0);
    float pole = bpBox(P - vec2(hp.x - 0.016, hp.y + 0.014), vec2(0.0006, 0.014), 0.0);
    float fl = bpBox(P - vec2(hp.x - 0.011, hp.y + 0.025), vec2(0.005, 0.003), 0.0);
    vec3 hc = mix(concrete * 0.7, mix(skyMid, skyHor, 0.4), 0.25);
    col = mix(col, hc, bpFill(min(hut, roofD), aa));
    col = mix(col, darkC * 1.6, bpFill(pole, aa));
    col = mix(col, bpLin(vec3(0.46, 0.15, 0.22)) * (0.4 + 0.6 * day), bpFill(fl, aa));
    vec2 wp = hp + vec2(0.003, 0.006);
    col = mix(col, mix(darkC * 2.0, warm, lamps), bpFill(bpBox(P - wp, vec2(0.0028, 0.002), 0.0), aa));
    col += warm * bpGlow(P, wp, 0.007) * 0.12 * lamps;
    col += bpPin(warm, P - wp, pxw * 1.4) * 0.6 * lamps * (1.0 - storm * 0.85);
  }
  // mist pools in the pass
  if (mist > 0.5) {
    float c = fbm(vec2(P.x * 3.0 + tm * 0.01, P.y * 9.0 - tm * 0.004));
    float band = smoothstep(0.09, 0.0, abs(P.y - 0.47 - 0.03 * sin(P.x * 3.0))) * smoothstep(0.3, 0.65, c);
    col = mix(col, mix(skyMid, skyHor, 0.5) * 1.15, band * 0.8);
  }
  // the valley mist: a luminous cream-and-rose band along the feet of the ridges, breaking the horizon
  vec3 mistC = mix(skyHor, bpLin(bpMix4(vec3(0.98, 0.88, 0.84), vec3(0.98, 0.9, 0.74), vec3(0.98, 0.78, 0.72), vec3(0.16, 0.2, 0.3))), 0.6);
  {
    float yc = 0.362 + 0.008 * sin(P.x * 4.3 + 1.0) + 0.005 * sin(P.x * 11.0);
    float band = exp(-pow((P.y - yc) / 0.022, 2.0)) * (0.55 + 0.6 * bpFbm(vec2(P.x * 5.0 + tm * 0.004, P.y * 18.0)));
    col = mix(col, mistC, clamp(band, 0.0, 1.0) * (0.32 + mist * 0.35) * (1.0 - snow * 0.4));
  }
  // the dust storm comes over the pass first: the far ranges go under an ochre wash as it rolls in
  vec3 dustC = bpLin(bpMix4(vec3(0.86, 0.66, 0.5), vec3(0.88, 0.66, 0.4), vec3(0.84, 0.55, 0.42), vec3(0.3, 0.24, 0.24)));
  float dustTex = storm > 0.0 ? bpFbm(vec2(P.x * 2.2 + t * 0.06, P.y * 4.0 - t * 0.01)) : 0.5;
  if (storm > 0.0) {
    // the front climbs from the notch and spreads out along the ranges
    float front = smoothstep(0.0, 18.0, et);
    float reach = smoothstep(0.2 + front * 1.6, front * 1.6 - 0.2, abs(P.x - BP_PASS_X) + (P.y - 0.36) * 1.2);
    float veil = storm * mix(reach, 1.0, stormPeak) * (0.55 + 0.5 * dustTex);
    col = mix(col, dustC * (0.85 + 0.3 * dustTex), clamp(veil * 0.7, 0.0, 0.62) * smoothstep(0.3, 0.42, P.y));
  }
  // foothills
  float wobH = abs(P.y - hh) < 0.02 ? bpWob(P + 13.0) : 0.0;
  if (P.y < hh + 0.006 && P.y > 0.318) {
    vec3 m = hillC * (0.8 + 0.34 * bpFbm(P * vec2(14.0, 24.0)));
    // strata and the odd boulder catching the light
    if (!low) {
      float str = smoothstep(0.42, 0.5, noise(vec2(P.x * 8.0, (hh - P.y) * 90.0)));
      m *= 1.0 + 0.12 * str * (day + glowK);
    }
    m = mix(m, vec3(dot(m, vec3(0.33))) * 1.6, snow * 0.6);
    m *= 1.0 - 0.2 * exp(-max(hh - P.y + wobH, 0.0) / 0.003);
    col = mix(col, m, bpFill(P.y - hh + wobH, aa * 1.2));
  }
  col = bpInk(col, inkC, P.y - hh, aa, P + 13.0, 0.6);
  // the mist lies on into the foothills' feet
  col = mix(col, mistC, exp(-pow((P.y - 0.338 - 0.004 * sin(P.x * 7.0)) / 0.012, 2.0)) * (0.3 + 0.35 * bpFbm(vec2(P.x * 9.0, 3.0))) * (1.0 - snow * 0.5));
  // the road over the foothills: dusty, with a shadowed downhill edge
  {
    float d = bpRoadSeg(P, 12, 15);
    float dWall = bpRoadSeg(P + vec2(0.0, 0.0025), 12, 15);
    vec3 roadC = mix(darkC * 2.2 + groundC * 0.4, vec3(dot(groundC, vec3(0.4))) * 2.4, snow * 0.8);
    col = mix(col, hillC * 0.55, bpFill(dWall, aa) * 0.5);
    col = mix(col, roadC, bpFill(d, aa));
    // its centre line
    float cl = 1e3;
    for (int i = 12; i < 15; i++) cl = min(cl, sdSeg2(P, BP_ROAD[i], BP_ROAD[i + 1]));
    float dash = step(0.5, fract((P.y - 0.33) * 140.0));
    col = mix(col, concrete * 1.1, bpFill(cl - 0.0007, aa) * dash * 0.5 * (1.0 - snow) * step(d, 0.0));
  }
  // telephone poles beside the road, the wire sagging between them, down to the booth
  {
    vec3 pt[5] = vec3[5](vec3(-0.31, 0.372, 0.0), vec3(0.22, 0.17, 0.2), vec3(0.15, 0.3, 0.075), vec3(0.11, 0.337, 0.04), vec3(0.085, 0.356, 0.024));
    for (int i = 1; i < 5; i++) {
      vec3 q = pt[i];
      float wd = 0.0006 + q.z * 0.012;
      float d = min(bpBox(P - vec2(q.x, q.y + q.z * 0.5), vec2(wd, q.z * 0.5), 0.0),
                    bpBox(P - vec2(q.x, q.y + q.z * 0.93), vec2(q.z * 0.09, wd * 0.7), 0.0));
      col = mix(col, darkC * (1.0 + day * 1.5), bpFill(d, aa));
    }
    for (int i = 0; i < 4; i++) {
      vec2 a = pt[i].xy + vec2(0.0, pt[i].z * 0.93), b = pt[i + 1].xy + vec2(0.0, pt[i + 1].z * 0.93);
      if (i == 0) a = vec2(-0.31, 0.372);
      float lo = min(a.x, b.x), hi = max(a.x, b.x);
      if (P.x > lo && P.x < hi) {
        float u = (P.x - a.x) / (b.x - a.x);
        float y = mix(a.y, b.y, u) - (0.006 + 0.03 * abs(b.x - a.x)) * 4.0 * u * (1.0 - u);
        col = mix(col, darkC, bpFill(abs(P.y - y) - 0.0005, aa) * 0.8);
      }
    }
  }

  // =====================================================================
  // VEHICLE LIGHTS on the switchbacks (ambient traffic, and the encounters' arrivals)
  // =====================================================================
  vec3 lightsAdd = vec3(0.0);
  if (snow < 0.5 && storm < 0.5) {
    // one going up (tail lights), one coming down (headlights) on their own long loops
    float up = fract(t * motion / 140.0 + 0.3);
    vec3 pu3 = bpRoadAt(1.0 - up);
    vec2 pu = pu3.xy;
    float su = 0.0012 + (1.0 - up) * 0.0028;
    float vis = smoothstep(0.0, 0.05, up) * smoothstep(1.0, 0.92, up) * lamps * pu3.z;
    lightsAdd += vec3(1.0, 0.12, 0.08) * (bpGlow(P, pu + vec2(-su, 0.0), su * 0.7) + bpGlow(P, pu + vec2(su, 0.0), su * 0.7)) * vis * 1.5;
    float dn = fract(t * motion / 170.0);
    bool busy = kind > 0.5;
    vec3 pd3 = bpRoadAt(dn * 0.93);
    vec2 pd = pd3.xy;
    float sd = 0.0012 + dn * 0.003;
    float vd = smoothstep(0.0, 0.05, dn) * smoothstep(0.93, 0.85, dn) * (busy ? 0.0 : 1.0) * max(lamps, 0.4) * pd3.z;
    lightsAdd += vec3(1.0, 0.96, 0.85) * (bpGlow(P, pd + vec2(-sd, 0.0), sd) + bpGlow(P, pd + vec2(sd, 0.0), sd) + bpGlow(P, pd, sd * 6.0) * 0.12) * vd * 2.0;
  }

  // =====================================================================
  // THE APRON (ground below the foothills)
  // =====================================================================
  float hor = 0.33;
  // the apron's far edge, washed in unevenly
  float horW = hor + (abs(P.y - hor) < 0.02 ? bpWob(P + 17.0) * 1.4 + 0.0025 * (noise(vec2(P.x * 26.0, 1.0)) - 0.5) : 0.0);
  if (P.y < hor + 0.006) {
    float z = (hor - P.y);
    vec3 g = groundC * (0.86 + 0.24 * bpFbm(vec2(P.x * 18.0 / (0.3 + z * 4.0), P.y * 30.0)));
    float gb = bpFbm(P * vec2(5.0, 9.0) + 31.0);
    g *= mix(vec3(0.96, 0.97, 1.06), vec3(1.06, 0.98, 0.9), smoothstep(0.3, 0.7, gb));
    // dry brush: loose horizontal drags of pigment that skip over the paper's tooth
    float drag = smoothstep(0.55, 0.85, noise(vec2(P.x * 9.0 + 3.0, P.y * 70.0))) * smoothstep(0.4, 0.7, noise(vec2(P.x * 2.5, P.y * 12.0) + 8.0));
    g *= 1.0 - 0.16 * drag * (1.0 - snow);
    // the shade gathers toward the foreground's edges, as a wash laid darker at the sheet's foot
    g *= 1.0 - 0.18 * smoothstep(0.15, 0.0, P.y) * (1.0 - u_bpW.w);
    // the road out to us, widening
    float half_ = 0.0125 + z * 1.2;
    float rx = abs(P.x - z * 0.25);
    float road = smoothstep(half_ + 0.004, half_, rx);
    g = mix(g, darkC * 2.2 + groundC * 0.4, road * 0.85);
    float dash = step(0.5, fract(1.0 / (0.02 + z) * 0.6)) * smoothstep(0.003 + z * 0.02, 0.0, abs(P.x - z * 0.25));
    g = mix(g, concrete * 1.2, dash * 0.6 * road);
    // kerb stones, red and white, along both edges
    float kw = 0.0015 + z * 0.035;
    float kerb = smoothstep(half_ + kw + 0.002, half_ + kw, rx) * smoothstep(half_ - 0.001, half_ + 0.001, rx);
    vec3 kc = mix(bpLin(vec3(0.85, 0.84, 0.8)), bpLin(vec3(0.7, 0.18, 0.15)), step(0.5, fract(1.0 / (0.02 + z) * 1.4)));
    g = mix(g, kc * (0.3 + 0.6 * day + 0.25 * lamps), kerb * 0.85 * (1.0 - snow * 0.7));
    // the stop line at the arm
    g = mix(g, concrete * 1.25, smoothstep(0.003, 0.0, abs(P.y - 0.236)) * road * (1.0 - snow) * 0.7);
    // snow lies on everything
    g = mix(g, mix(snowSh, snowLit, 0.4) * (0.3 + 0.7 * day), snow * (0.85 - road * 0.35) * (1.0 - 0.85 * plowed * road * step(0.236, P.y) * step(0.33 - plowed * 0.12, P.y)));
    g *= 1.0 - 0.16 * exp(-max(horW - P.y, 0.0) / 0.003);
    col = mix(col, g, bpFill(P.y - horW, aa * 1.2));
    // the road's two edges in ink, fading toward the horizon
    col = bpInk(col, inkC, (rx - half_ - kw - 0.001) * 0.9, aa, P + 21.0, 0.68 * smoothstep(0.0, 0.03, z) * (1.0 - snow * 0.6) * bpFill(P.y - horW, aa));
  }
  // Desert rock and scrub, only on the apron and the foothills' feet (each shape's wash is noise: skip the sky).
  vec3 earthC = bpLin(bpMix4(vec3(0.6, 0.48, 0.42), vec3(0.66, 0.48, 0.33), vec3(0.5, 0.36, 0.34), vec3(0.06, 0.065, 0.09)));
  vec3 olive = bpLin(bpMix4(vec3(0.5, 0.5, 0.36), vec3(0.56, 0.52, 0.3), vec3(0.4, 0.37, 0.28), vec3(0.045, 0.05, 0.045)));
  if (P.y < hor + 0.025) {
    // scrub: low tufts of dry grass and thorn, a pale wash under a fan of inked blades
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      vec2 c = vec2(-0.86 + fi * 0.29 + 0.05 * sin(fi * 3.1), 0.035 + 0.08 * fract(fi * 0.37 + 0.2));
      if (abs(c.x + 0.05) < 0.2) continue;   // clear of the road and its shoulders
      float sz = 0.02 + 0.015 * fract(fi * 0.61);
      if (abs(P.x - c.x) > sz * 2.6 || abs(P.y - c.y) > sz * 1.6) continue;
      vec2 q = (P - c) / sz;
      col *= 1.0 - 0.26 * bpShadow(P, c + vec2(sz * 0.7, -sz * 0.15), vec2(sz * 1.7, sz * 0.22)) * (1.0 - snow * 0.5);
      // the wash: a low, ragged mound
      float mound = length(q * vec2(0.62, 1.9) - vec2(0.0, 0.25)) - 1.0 + 0.25 * (noise(q * 3.0 + fi) - 0.5);
      mound = max(mound, -q.y - 0.05);
      vec3 bc = olive * (0.8 + 0.3 * smoothstep(-0.1, 0.6, q.y - q.x * 0.2));
      bc = mix(bc, snowLit * 0.7, snow * 0.6);
      col = bpWashK(col, bc, mound * sz, aa, P, fi, 0.8);
      // the blades: short dry strokes fanning up from the root, inked darker
      float bl = 1e3;
      for (int j = 0; j < 7; j++) {
        float fj = float(j);
        float ang = (fj - 3.0) * 0.34 + (hash11(fi * 7.0 + fj) - 0.5) * 0.3;
        float len = 0.7 + 0.6 * hash11(fi * 13.0 + fj * 3.0);
        vec2 r0 = vec2((fj - 3.0) * 0.16, 0.0);
        vec2 tip = r0 + vec2(sin(ang) * 1.5, cos(ang)) * len;
        bl = min(bl, sdSeg2(q, r0, tip) - 0.05 * (1.0 - clamp(dot(q - r0, tip - r0) / dot(tip - r0, tip - r0), 0.0, 1.0)) - 0.012);
      }
      vec3 bladeC = mix(olive * 0.45, inkC, 0.45);
      col = mix(col, mix(bladeC, snowLit * 0.6, snow * 0.4), aaFill(bl * sz, aa) * 0.85);
    }
    // boulders: clusters of broken, angular rock, a facet lit from the west and one in shade, each grounded
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      vec2 c = vec2(-0.95 + fi * 0.235 + 0.06 * sin(fi * 5.3), 0.06 + 0.26 * fract(fi * 0.618 + 0.13));
      float zc = hor - c.y;
      float sz = 0.006 + zc * 0.06 * (0.6 + 0.6 * hash11(fi * 4.1));
      if (abs(c.x - zc * 0.25) < 0.05 + zc * 1.55 + sz * 2.0) continue; // clear of the road and its kerbs
      if (c.x > -0.72 && c.x < -0.2 && c.y < 0.26) continue;           // not in the booth's yard
      if (abs(P.x - c.x) > sz * 3.2 || abs(P.y - c.y) > sz * 2.2) continue;
      col *= 1.0 - 0.34 * bpShadow(P, c + vec2(sz * 0.6, -sz * 0.7), vec2(sz * 1.9, sz * 0.38));
      for (int m = 0; m < 2; m++) {
        float fm = float(m);
        // the second stone of the cluster: smaller, leaning on the first
        vec2 cc = c + (m == 0 ? vec2(0.0) : vec2(sz * (0.95 + 0.3 * hash11(fi + 9.0)), -sz * 0.25));
        float s2 = sz * (m == 0 ? 1.0 : 0.55 + 0.2 * hash11(fi + 2.0));
        vec2 q = (P - cc) / s2;
        // a convex stone of six cut planes; which plane is nearest picks the facet's tone
        float d = -1e3, tone = 0.0;
        for (int k = 0; k < 6; k++) {
          float fk = float(k);
          float a = fk * 1.047 + hash11(fi * 3.0 + fm * 11.0 + fk) * 0.6;
          vec2 n = vec2(cos(a), sin(a));
          float r = (0.75 + 0.35 * hash11(fi * 5.0 + fm * 7.0 + fk * 2.0)) * (n.y < -0.3 ? 0.55 : 1.0);
          float dk = dot(q * vec2(0.85, 1.25), n) - r;
          if (dk > d) { d = dk; tone = dot(n, normalize(vec2(-0.7, 0.75))); }
        }
        d = max(d, -q.y - 0.45);
        vec3 rc = earthC * mix(0.62, 1.12, smoothstep(-0.4, 0.6, tone));
        rc = mix(rc, snowLit * 0.75, snow * smoothstep(0.2, 0.7, tone));
        col = bpWash(col, rc, d * s2, aa, P, fi + 40.0 + fm * 3.0);
        col = bpInk(col, inkC, d * s2, aa, P, 0.62);
      }
    }
  }
  // gravel and old tyre tracks on the apron
  if (P.y < hor && !low) {
    float z = hor - P.y;
    float tr = abs(abs(P.x - z * 0.25 + 0.0) - (0.06 + z * 1.6));
    col *= 1.0 - 0.12 * smoothstep(0.004 + z * 0.03, 0.0, tr) * (1.0 - snow);
    col *= 0.95 + 0.1 * hash21(floor(P * u_resolution.y * 0.5));
  }
  // =====================================================================
  // THE FLOODLIGHT's pool on the ground
  // =====================================================================
  vec2 head = vec2(0.46, 0.6);
  float flick = 0.94 + 0.06 * sin(t * 37.0) * sin(t * 3.1 + 1.0) * motion;
  float flood = lamps * flick * (1.0 - (isMilky ? 1.0 : 0.72) * hush);
  {
    vec2 q = (P - vec2(0.2, 0.17)) * vec2(1.0, 3.2);
    float pool = exp(-dot(q, q) / 0.06);
    if (P.y < hor) col += floodC * pool * flood * 0.15 * (0.4 + 0.6 * night);
  }

  // =====================================================================
  // ENCOUNTER CHOREOGRAPHY (all times in seconds from u_bpE.y)
  // =====================================================================
  float arm = 0.0;                 // barrier lift 0..1
  vec2 guardF = vec2(-0.33, 0.185); // the guard's feet
  float guardOut = 0.0;            // 1: out on the apron (else in the booth, unseen)
  float guardWalk = 0.0;
  float stampFlash = 0.0;
  float flagDown = 1.0 - u_bpS.w;   // 0 up, 1 down (the CPU's), the ceremony animates it
  float truckOn = 0.0; vec2 truckC = vec2(0.08, 0.215); float truckS = 1.0;
  float roadLamp = -1.0;           // a lamp coming down the road (consular traveller, mules), s 0..1
  float muleOn = 0.0;              // whoever rides goes by u_bpR (borderRide.ts)
  float walkerOn = 0.0; vec2 walkerF = vec2(0.0); bool walkerMoves = false;
  float suvOn = 0.0; vec2 suvC = vec2(0.0); float suvS = 1.0; float suvAway = 1.0;
  float phone = 0.0;
  float leave = 1.0;               // whatever drives or rides out past us fades over its last second
  // the crossing's people and their props: feet, height, walking phase, and which coat, hat and arm (bpWho)
  float gArm = 0.0;                                        // the guard's salute 0..1
  float g2On = 0.0; vec2 g2F = vec2(0.0); float g2H = 0.1, g2Walk = 0.0, g2Lamp = 0.0, g2Arm = 0.0; bool g2Theirs = false;
  float offOn = 0.0; vec2 offF = vec2(0.0); float offWalk = 0.0; // the consulate's duty officer, on foot
  float busOn = 0.0, plowOn = 0.0, goatsOn = 0.0, teaOn = 0.0, crownOn = 0.0, leoOn = 0.0, camelOn = 0.0;
  vec3 letter = vec3(0.0);                                 // the travellers' letter: where, and how plainly
  float gLamp = 1.0;                                       // the guard carries the lamp
  vec3 coatOurs = bpLin(vec3(0.16, 0.44, 0.44)), coatTheirs = bpLin(vec3(0.55, 0.2, 0.26));
  if (kind > 0.5 && kind < 1.5) {
    // papers, please: a truck from the pass
    float s1 = clamp(et / 18.0, 0.0, 1.0);
    roadLamp = et < 18.0 ? s1 : -1.0;
    float app = smoothstep(18.0, 25.0, et);
    float go = smoothstep(46.0, 53.0, et);
    truckOn = step(18.0, et) * (1.0 - step(53.0, et));
    leave = et < 53.0 ? 1.0 - smoothstep(52.0, 53.0, et) : 1.0;
    truckS = mix(mix(0.3, 1.0, app), 3.2, go * go);
    truckC = mix(mix(vec2(0.0, 0.33), vec2(0.08, 0.215), app), vec2(-0.2, -0.6), go * go);
    float o = smoothstep(25.0, 30.0, et) * (1.0 - smoothstep(36.0, 41.0, et));
    guardOut = step(25.0, et) * (1.0 - step(41.0, et));
    guardF = vec2(mix(-0.33, -0.05, o), 0.185);
    guardWalk = (et > 25.0 && et < 30.0) || (et > 36.0 && et < 41.0) ? et * 7.0 : 0.0;
    stampFlash = bpGlow(vec2(et), vec2(42.0), 0.35);
    arm = smoothstep(42.5, 46.0, et) * (1.0 - smoothstep(52.0, 55.5, et));
  } else if (kind > 1.5 && kind < 2.5) {
    // both flags lowered together at dusk
    flagDown = max(flagDown, smoothstep(9.0, 29.0, et));
    guardOut = step(1.0, et) * (1.0 - step(38.0, et));
    float o = smoothstep(1.0, 8.0, et) * (1.0 - smoothstep(30.0, 37.0, et));
    guardF = vec2(mix(-0.33, mix(-0.68, -0.5, port), o), mix(0.17, 0.145, o));
    guardWalk = (et > 1.0 && et < 8.0) || (et > 30.0 && et < 37.0) ? et * 7.0 : 0.0;
    // the other side's guard, in step, at the other pole
    g2On = guardOut; g2Theirs = true; g2Lamp = 1.0;
    g2F = mix(vec2(0.412, 0.24), vec2(mix(0.58, 0.54, port), 0.145), o); g2H = mix(0.07, 0.1, o); g2Walk = guardWalk;
    // a salute each once the flags are folded
    gArm = g2Arm = smoothstep(29.0, 29.6, et) * (1.0 - smoothstep(30.4, 31.0, et));
  } else if (kind > 2.5 && kind < 3.5) {
    // the consular case: a traveller on foot, then the duty officer's 4x4 from our side
    roadLamp = et < 24.0 ? clamp(et / 24.0, 0.0, 1.0) : -1.0;
    // down the road to the booth at a steady pace: even steps on the ground, so slow on screen far off and quicker near
    walkerOn = smoothstep(23.6, 24.6, et) * (1.0 - smoothstep(87.0, 87.6, et));
    float w1 = clamp((et - 24.0) / 13.0, 0.0, 1.0);
    float w2 = smoothstep(80.6, 87.0, et);
    walkerMoves = w1 < 1.0 || (w2 > 0.0 && w2 < 1.0);
    walkerF = vec2(0.0, 0.368 - 1.0 / mix(1.0 / 0.038, 1.0 / 0.19, w1));
    walkerF.x = -0.185 * (0.33 - walkerF.y) / 0.152;                 // along the road's near edge
    walkerF = mix(walkerF, vec2(0.18, 0.152), w2);
    arm = smoothstep(29.5, 32.5, et) * (1.0 - smoothstep(37.5, 40.0, et));
    phone = step(40.0, et) * (1.0 - step(62.0, et));
    float a1 = smoothstep(58.0, 72.0, et);
    float a2 = smoothstep(88.0, 100.0, et);
    suvOn = step(58.0, et) * (1.0 - step(100.0, et));
    leave = et < 100.0 ? 1.0 - smoothstep(99.0, 100.0, et) : 1.0;
    suvAway = et < 87.6 ? 1.0 : 0.0;
    suvC = mix(mix(vec2(1.05, -0.32), vec2(0.29, 0.155), a1), vec2(1.1, -0.36), a2);
    suvS = 12.5 * bpTall(suvC.y);       // on the same ground as the people: the roof just above their heads
    // the officer walks over, shakes hands, signs the logbook, and leads the traveller back to the car
    offOn = smoothstep(72.0, 72.5, et) * (1.0 - smoothstep(87.0, 87.6, et));
    offF = mix(mix(vec2(0.18, 0.152), vec2(-0.12, 0.178), smoothstep(72.0, 77.0, et)), vec2(0.395, 0.152), smoothstep(79.6, 86.6, et));
    offWalk = (et > 72.0 && et < 77.0) || (et > 79.6 && et < 86.6) ? et * 7.0 : 0.0;
  } else if (kind > 3.5 && kind < 4.5) {
    // two travellers from the pass, with a treaty
    roadLamp = et < 21.0 ? clamp(et / 21.0, 0.0, 1.0) : -1.0;
    muleOn = step(20.5, et) * (1.0 - step(79.0, et));
    leave = smoothstep(20.5, 21.5, et) * (1.0 - smoothstep(78.0, 79.0, et));
    float o = smoothstep(40.0, 46.0, et) * (1.0 - smoothstep(71.0, 77.0, et));
    guardOut = step(40.0, et) * (1.0 - step(77.0, et));
    guardF = vec2(mix(-0.33, -0.075, o), 0.185);
    guardWalk = (et > 40.0 && et < 46.0) || (et > 71.0 && et < 77.0) ? et * 7.0 : 0.0;
    stampFlash = bpGlow(vec2(et), vec2(52.0), 0.6) * 0.6; // the old seal catches the lamp
    arm = smoothstep(55.0, 58.0, et) * (1.0 - smoothstep(76.0, 80.0, et));
    gArm = smoothstep(57.0, 58.0, et) * (1.0 - smoothstep(66.0, 67.0, et)); // the guard reads it twice, then salutes them past
  } else if (kind > 5.5 && kind < 6.5) {
    // shift change: the relief walks up from our side, a minute's talk, the logbook and the lamp change hands
    float i1 = smoothstep(0.0, 17.0, et), i2 = smoothstep(42.0, 48.0, et);
    g2On = step(et, 48.0); g2F = mix(mix(vec2(-1.0, 0.07), vec2(-0.13, 0.17), i1), vec2(-0.33, 0.185), i2);
    g2Walk = et < 17.0 || et > 42.0 ? et * 7.0 : 0.0;
    guardOut = step(13.0, et) * (1.0 - step(60.0, et));
    guardF = mix(mix(vec2(-0.33, 0.185), vec2(-0.215, 0.172), smoothstep(13.0, 18.0, et)), vec2(-1.05, 0.055), smoothstep(41.0, 60.0, et));
    guardWalk = (et > 13.0 && et < 18.0) || et > 41.0 ? et * 7.0 : 0.0;
    gLamp = 1.0 - step(33.0, et); g2Lamp = step(33.0, et);
  } else if (kind > 6.5 && kind < 7.5) {
    // the bus from the pass: down the road, everyone off, stamped one by one, everyone back on
    roadLamp = et < 20.0 ? et / 20.0 : -1.0;
    float app = smoothstep(20.0, 28.0, et), go = smoothstep(60.0, 68.0, et);
    busOn = step(20.0, et) * (1.0 - step(68.0, et));
    leave = et < 68.0 ? 1.0 - smoothstep(67.0, 68.0, et) : 1.0;
    truckS = mix(mix(0.3, 1.12, app), 3.4, go * go);
    truckC = mix(mix(vec2(0.0, 0.33), vec2(0.1, 0.212), app), vec2(-0.2, -0.75), go * go);
    stampFlash = bpGlow(vec2(et), vec2(39.0), 0.3) + bpGlow(vec2(et), vec2(42.5), 0.3) + bpGlow(vec2(et), vec2(46.0), 0.3);
    arm = smoothstep(56.0, 59.5, et) * (1.0 - smoothstep(67.0, 71.0, et));
  } else if (kind > 7.5 && kind < 8.5) {
    // goats: the guard comes out to look, thinks better of it, and goes back in
    goatsOn = 1.0;
    float o = smoothstep(14.0, 19.0, et) * (1.0 - smoothstep(46.0, 51.0, et));
    guardOut = step(14.0, et) * (1.0 - step(51.0, et));
    guardF = vec2(mix(-0.33, -0.2, o), 0.19);
    guardWalk = (et > 14.0 && et < 19.0) || et > 46.0 ? et * 7.0 : 0.0;
  } else if (kind > 8.5 && kind < 9.5) {
    // tea at the line: our guard brings the table, theirs brings the pot
    float o = smoothstep(1.0, 14.0, et) * (1.0 - smoothstep(50.0, 63.0, et));
    guardOut = step(1.0, et) * (1.0 - step(63.0, et));
    guardF = mix(vec2(-0.33, 0.185), vec2(0.225, 0.2), o);
    guardWalk = et < 14.0 || et > 50.0 ? et * 7.0 : 0.0;
    float q2 = smoothstep(7.0, 15.0, et) * (1.0 - smoothstep(49.0, 57.0, et));
    g2On = step(7.0, et) * step(et, 57.0); g2Theirs = true;
    g2F = mix(vec2(0.412, 0.24), vec2(0.355, 0.202), q2); g2H = mix(0.07, 0.1, q2);
    g2Walk = et < 15.0 || et > 49.0 ? et * 7.0 : 0.0;
    teaOn = guardOut; gLamp = 0.0;
    gArm = g2Arm = 0.5 * bpSip(et);
  } else if (isPlow) {
    // the snowplow: down from the pass, blade to the line, a wave, and back up
    float back = smoothstep(42.0, 56.0, et);
    roadLamp = et < 20.0 ? et / 20.0 : et > 56.0 ? 1.0 - (et - 56.0) / 14.0 : -1.0;
    plowOn = step(20.0, et) * (1.0 - step(56.0, et));
    float app = smoothstep(20.0, 29.0, et) * (1.0 - back);
    truckS = mix(0.3, 1.0, app);
    truckC = mix(vec2(0.0, 0.33), vec2(0.06, 0.262), app);
    float o = smoothstep(28.0, 32.0, et) * (1.0 - smoothstep(44.0, 49.0, et));
    guardOut = step(28.0, et) * (1.0 - step(49.0, et));
    guardF = vec2(mix(-0.33, -0.12, o), 0.185);
    guardWalk = (et > 28.0 && et < 32.0) || et > 44.0 ? et * 7.0 : 0.0;
    gArm = smoothstep(34.0, 35.0, et) * (1.0 - smoothstep(42.0, 43.0, et)) * (0.8 + 0.2 * sin(tm * 6.0));
  } else if (kind > 10.5 && kind < 11.5) {
    // the crown: one rider, one mule, no crate; the guard looks under the cloth, and takes a step back
    roadLamp = et < 23.0 ? et / 23.0 : -1.0;
    crownOn = step(22.5, et) * (1.0 - step(82.0, et));
    leave = smoothstep(22.5, 23.5, et) * (1.0 - smoothstep(81.0, 82.0, et));
    float o = smoothstep(43.0, 48.0, et) * (1.0 - smoothstep(76.0, 82.0, et));
    guardOut = step(43.0, et) * (1.0 - step(82.0, et));
    guardF = vec2(mix(-0.33, mix(-0.03, -0.07, smoothstep(55.0, 56.5, et)), o), 0.185);
    guardWalk = (et > 43.0 && et < 48.0) || et > 76.0 ? et * 7.0 : 0.0;
    gArm = smoothstep(57.0, 58.0, et) * (1.0 - smoothstep(71.0, 72.0, et));
    arm = smoothstep(58.0, 62.0, et) * (1.0 - smoothstep(78.0, 82.0, et));
  } else if (kind > 11.5 && kind < 12.5) {
    leoOn = 1.0;
  } else if (isCamel) {
    // the diplomatic courier, by camel: a salute, the arm up, and the pouch goes through unopened
    roadLamp = et < 21.0 ? et / 21.0 : -1.0;
    camelOn = step(20.5, et) * (1.0 - step(79.0, et));
    leave = smoothstep(20.5, 21.5, et) * (1.0 - smoothstep(78.0, 79.0, et));
    float o = smoothstep(39.0, 45.0, et) * (1.0 - smoothstep(75.0, 80.0, et));
    guardOut = step(39.0, et) * (1.0 - step(80.0, et));
    guardF = vec2(mix(-0.33, -0.1, o), 0.185);
    guardWalk = (et > 39.0 && et < 45.0) || et > 75.0 ? et * 7.0 : 0.0;
    gArm = smoothstep(47.0, 48.0, et) * (1.0 - smoothstep(70.0, 71.0, et));
    arm = smoothstep(52.0, 57.0, et) * (1.0 - smoothstep(76.0, 80.0, et));
  } else if (isMilky) {
    // a guard from each side, out from under the lights, looking up
    float o = smoothstep(2.0, 10.0, et) * (1.0 - smoothstep(72.0, 81.0, et));
    guardOut = step(2.0, et) * (1.0 - step(81.0, et));
    guardF = mix(vec2(-0.33, 0.185), vec2(-0.06, 0.18), o);
    guardWalk = et < 10.0 || et > 72.0 ? et * 7.0 : 0.0;
    float q2 = smoothstep(2.0, 13.0, et) * (1.0 - smoothstep(71.0, 82.0, et));
    g2On = step(2.0, et) * step(et, 82.0); g2Theirs = true;
    g2F = mix(vec2(0.412, 0.24), vec2(0.13, 0.19), q2); g2H = mix(0.07, 0.1, q2);
    g2Walk = et < 13.0 || et > 71.0 ? et * 7.0 : 0.0;
    gLamp = 1.0 - hush; g2Lamp = 1.0 - hush;
    // one of them points something out
    gArm = 0.75 * smoothstep(32.0, 33.0, et) * (1.0 - smoothstep(41.0, 42.0, et));
  } else if (isSwap) {
    // the exchange: the arm goes up for nobody in particular
    arm = smoothstep(16.0, 21.0, et) * (1.0 - smoothstep(52.0, 57.0, et));
  }
  // the dust storm: the arm stays down, a ROAD CLOSED board hung on it from the roll-in until the air clears
  float closedBoard = snow;
  arm *= ef; phone *= ef; stampFlash *= ef;
  if (isStorm) closedBoard = max(closedBoard, smoothstep(12.0, 16.0, et) * (1.0 - smoothstep(68.0, 74.0, et)) * ef);
  // lamps coming down the road
  if (roadLamp >= 0.0) {
    vec3 rp3 = bpRoadAt(roadLamp); rp3.z *= ef;
    vec2 rp = rp3.xy;
    float sz = 0.0012 + roadLamp * 0.003;
    if (kind < 1.5 || (kind > 6.5 && kind < 7.5) || isPlow) lightsAdd += vec3(1.0, 0.96, 0.85) * (bpGlow(P, rp + vec2(-sz, 0.0), sz) + bpGlow(P, rp + vec2(sz, 0.0), sz) + bpGlow(P, rp, sz * 6.0) * 0.12) * 2.0 * max(lamps, 0.4) * rp3.z;
    else lightsAdd += warm * (bpGlow(P, rp, sz * 0.9) * 1.4 + (kind > 3.5 && kind < 4.5 ? bpGlow(P, rp + vec2(sz * 2.5, 0.0), sz * 0.9) * 1.4 : 0.0)) * max(lamps, 0.5) * rp3.z;
  }
  if (isPlow && roadLamp >= 0.0) { // its amber beacon, all the way down
    vec3 rp3 = bpRoadAt(roadLamp);
    lightsAdd += bpLin(vec3(1.0, 0.62, 0.15)) * bpGlow(P, rp3.xy + vec2(0.0, 0.004), 0.004 + roadLamp * 0.004) * (0.4 + 1.6 * step(0.5, fract(tm * 1.1))) * rp3.z * ef;
  }
  col += lightsAdd;

  // =====================================================================
  // THE BOOTH, the sandbags, the barrier and the floodlight
  // =====================================================================
  float boothLit = mix(0.35, 1.0, lamps) * (1.0 - 0.94 * hush);
  {
    // the booth's and the sandbags' shadows on the apron, cast away from the low western light
    col *= 1.0 - 0.36 * bpShadow(P, vec2(-0.37, 0.18), vec2(0.15, 0.014)) * (1.0 - snow * 0.4);
    col *= 1.0 - 0.3 * bpShadow(P, vec2(-0.56, 0.142), vec2(0.12, 0.012)) * (1.0 - snow * 0.4);
    // sandbags (only near their pile: each one's wash is noise)
    if (P.x > -0.74 && P.x < -0.44 && P.y > 0.12 && P.y < 0.24)
    for (int r = 0; r < 3; r++) {
      for (int k = 0; k < 6; k++) {
        if (k >= 6 - r) continue;
        vec2 c = vec2(-0.66 + float(k) * 0.034 + float(r) * 0.017, 0.155 + float(r) * 0.019);
        float d = length((P - c) * vec2(1.0, 1.7)) - 0.018;
        vec3 sb = bpLin(bpMix4(vec3(0.5, 0.44, 0.36), vec3(0.62, 0.52, 0.4), vec3(0.3, 0.26, 0.26), vec3(0.06, 0.055, 0.06)));
        sb = mix(sb, snowLit * 0.7, snow * smoothstep(-0.004, 0.006, P.y - c.y));
        col = bpWash(col, sb * (0.8 + 0.4 * smoothstep(-0.01, 0.01, P.y - c.y)), d / 1.35, aa, P, float(k * 3 + r));
        col = bpInk(col, inkC, d / 1.35, aa, P, 0.66);
      }
    }
    // booth body, its lit side and its shadow side
    vec2 bc = vec2(-0.4, 0.27);
    float body = bpBox(P - bc, vec2(0.09, 0.085), 0.002);
    // weathered stucco: a wash with old rain streaks down from the roof and a damp, darker foot
    vec3 bcol = concrete * mix(1.05, 0.72, smoothstep(-0.09, 0.09, P.x - bc.x));
    float streak = smoothstep(0.55, 0.85, noise(vec2(P.x * 140.0, P.y * 5.0))) * smoothstep(0.2, 0.33, P.y);
    bcol *= 1.0 - 0.12 * streak - 0.1 * smoothstep(0.215, 0.188, P.y);
    // the floodlight's warm bounce across the booth's right wall
    bcol += floodC * flood * (0.05 + 0.16 * smoothstep(-0.42, -0.31, P.x)) * (0.5 + 0.5 * night);
    col = bpWash(col, bcol, body, aa, P, 3.0);
    // a drip line of shadow under the roof
    col = mix(col, darkC, bpFill(bpBox(P - vec2(bc.x, 0.351), vec2(0.09, 0.004), 0.0), aa) * 0.6);
    // roof slab
    float roof = bpBox(P - vec2(bc.x, 0.362), vec2(0.104, 0.008), 0.001);
    col = mix(col, mix(concrete * 1.15, snowLit, snow), bpFill(roof, aa));
    col = bpInk(col, inkC, body, aa, P, 0.78);
    col = bpInk(col, inkC, roof, aa, P + 2.0, 0.8);
    // the sign above (blank: no country's name)
    col = bpWash(col, bpLin(vec3(0.16, 0.22, 0.4)) * (0.5 + 0.5 * day + 0.3 * lamps), bpBox(P - vec2(bc.x - 0.01, 0.385), vec2(0.035, 0.012), 0.002), aa, P, 5.0);
    // the window: the warmest light for miles
    vec2 wc = vec2(-0.43, 0.29);
    float win = bpBox(P - wc, vec2(0.05, 0.033), 0.002);
    vec3 wcol = mix(bpLin(vec3(0.5, 0.56, 0.62)) * (0.5 + day * 0.6) * (1.0 - (0.9 - 0.35 * min(day, 1.0)) * hush), warm * (0.9 + phone * 0.25 * sin(t * 6.0)), boothLit);
    wcol += vec3(1.2, 1.1, 0.9) * stampFlash;
    // mullions and the desk (nobody is drawn inside: the light says the guard is in)
    float mull = min(abs(P.x - wc.x), abs(P.y - wc.y - 0.004)) - 0.0015;
    float desk = bpBox(P - vec2(wc.x + 0.02, wc.y - 0.022), vec2(0.018, 0.006), 0.001);
    vec3 wv = wcol;
    wv = mix(wv, wcol * 0.45, bpFill(desk, aa));
    wv = mix(wv, darkC * 2.0, bpFill(mull, aa));
    col = mix(col, wv, bpFill(win, aa));
    col += warm * 0.04 * bpGlow(P, wc, 0.07) * boothLit * night;
    // a corrugated tin awning over the window, its ribs catching the light, warm light spilling under the eave
    {
      float awn = bpBox(P - vec2(wc.x, 0.336), vec2(0.064, 0.0045), 0.0005);
      float slope = smoothstep(-0.0045, 0.0045, P.y - 0.336);   // 0 the front lip .. 1 the back
      vec3 tin = mix(concrete * 0.55, concrete * 1.15, 0.5 + 0.5 * sin(P.x * 520.0)) * (0.7 + 0.35 * slope);
      tin = mix(tin, snowLit, snow * slope);
      col *= 1.0 - 0.35 * bpFill(bpBox(P - vec2(wc.x + 0.004, 0.327), vec2(0.064, 0.006), 0.003), aa * 4.0) * (1.0 - lamps * 0.6); // its shadow on the wall
      col = mix(col, tin, bpFill(awn, aa));
      col = bpInk(col, inkC, awn, aa, P, 0.72);
      // the eave light: a soft warm wedge under the lip, on the wall above the window
      float under = smoothstep(0.334, 0.318, P.y) * smoothstep(0.31, 0.32, P.y) * smoothstep(0.07, 0.04, abs(P.x - wc.x));
      col += warm * under * 0.22 * lamps * (1.0 - hush);
      col += bpPin(warm, P - vec2(wc.x, 0.3305), pxw * 1.6) * 0.5 * lamps * (1.0 - hush);
    }
    // the door
    col = mix(col, concrete * 0.45, bpFill(bpBox(P - vec2(-0.335, 0.235), vec2(0.018, 0.05), 0.001), aa));
  }
  // the other side's booth, past the free end of the arm: the same plan as ours (stucco, slab roof, awning, one lit
  // window), farther off and years behind on its upkeep. The plaster has come off the brick, the roof sags, a pane is
  // boarded, the awning has slipped, and it has settled a little into the sand.
  if (P.x > 0.18 && P.x < 0.58 && P.y > 0.20 && P.y < 0.47) {
    vec2 b0 = vec2(0.375, 0.243);                                    // the middle of its foot
    vec2 q = P - b0;
    col *= 1.0 - 0.36 * bpShadow(P, b0 + vec2(0.022, -0.003), vec2(0.1, 0.01)) * (1.0 - snow * 0.4);
    q.x += q.y * 0.025;                                              // settled toward the line
    q.y += q.x * 0.02;
    // the walls: our stucco, gone sandier, with longer rain streaks and a damp foot
    float body = bpBox(q - vec2(0.0, 0.057), vec2(0.06, 0.057), 0.002);
    vec3 wall = mix(concrete, earthC * 1.25, 0.32) * mix(1.02, 0.68, smoothstep(-0.06, 0.06, q.x));
    float streak = smoothstep(0.5, 0.8, noise(vec2(P.x * 170.0, P.y * 6.0))) * smoothstep(0.01, 0.1, q.y);
    float grime = smoothstep(0.035, 0.0, q.y + 0.018 * (noise(vec2(q.x * 60.0, 2.0)) - 0.5));
    wall *= 1.0 - 0.2 * streak - 0.22 * grime;
    // where the plaster has fallen away: courses of old brick, at the foot of the wall and by the roof
    float fall = 0.55 * noise(q * 48.0 + 3.0) + 0.45 * noise(q * 115.0 + 9.0);
    float bare = max(bpGlow(q, vec2(-0.044, 0.016), 0.026), 0.85 * bpGlow(q, vec2(0.05, 0.096), 0.018));
    float bareD = 0.62 - bare - (fall - 0.5) * 0.55;                 // < 0 inside the patch
    vec2 bk = vec2(q.x / 0.0115, q.y / 0.0056);
    bk.x += 0.5 * mod(floor(bk.y), 2.0);
    vec2 bf = abs(fract(bk) - 0.5);
    float joint = max(smoothstep(0.4, 0.47, bf.x), smoothstep(0.32, 0.45, bf.y));
    vec3 brick = mix(hillC * 1.1, earthC, 0.35) * (0.8 + 0.35 * hash21(floor(bk))) * mix(1.0, 0.72, smoothstep(-0.06, 0.06, q.x));
    brick = mix(brick, wall * 0.72, joint * 0.7);
    wall = mix(wall, brick, smoothstep(0.03, -0.03, bareD));
    wall *= 1.0 - 0.28 * smoothstep(0.07, 0.0, abs(bareD));          // the broken edge of the plaster
    wall += floodC * flood * (0.03 + 0.07 * smoothstep(-0.02, 0.06, q.x)) * (0.5 + 0.5 * night);
    col = bpWash(col, wall, body, aa, P, 23.0);
    // a crack down from the corner of the window
    float cx = q.x - 0.006 - 0.006 * sin(q.y * 150.0) - 0.05 * (0.05 - q.y);
    col = mix(col, inkC, bpFill(abs(cx) - 0.0005, aa) * step(0.012, q.y) * step(q.y, 0.052) * 0.55);
    // a drip line of shadow under the roof, and the slab, sagging in the middle, one end broken short
    float ry = 0.119 - 0.005 * exp(-pow((q.x - 0.012) / 0.03, 2.0));
    col = mix(col, darkC, bpFill(bpBox(vec2(q.x, q.y - ry + 0.0075), vec2(0.06, 0.003), 0.0), aa) * 0.6);
    float roof = bpBox(vec2(q.x + 0.002, q.y - ry), vec2(0.068 - 0.003 * noise(vec2(q.y * 500.0, 1.0)), 0.0055), 0.001);
    col = mix(col, mix(mix(concrete, earthC, 0.25) * 1.05 * (0.85 + 0.25 * noise(vec2(q.x * 70.0, 6.0))), snowLit, snow), bpFill(roof, aa));
    col = bpInk(col, inkC, body, aa, P + 71.0, 0.78);
    col = bpInk(col, inkC, roof, aa, P + 73.0, 0.8);
    // its sign (blank, as ours is), faded and down at one end
    vec2 sq = rot2(-0.1) * (q - vec2(0.004, 0.1335));
    col = bpWash(col, bpLin(vec3(0.44, 0.2, 0.25)) * (0.45 + 0.5 * day + 0.3 * lamps), bpBox(sq, vec2(0.023, 0.0078), 0.001), aa, P, 25.0);
    // the window: a dimmer lamp than ours, one pane boarded over
    vec2 wq = q - vec2(-0.02, 0.069);
    float win = bpBox(wq, vec2(0.031, 0.0215), 0.002);
    float buzz = 1.0 - 0.3 * step(0.8, noise(vec2(t * 7.0 * motion, 3.0))) * step(0.62, noise(vec2(t * 0.35 * motion, 9.0)));
    float lit2 = boothLit * buzz;
    vec3 w2 = mix(bpLin(vec3(0.5, 0.56, 0.62)) * (0.35 + day * 0.5) * (1.0 - 0.6 * hush), warm * 0.62, lit2 * 0.92);
    w2 *= 0.86 + 0.2 * noise(wq * 90.0);                             // nobody has cleaned it
    float board = max(-(wq.x - 0.001), -(wq.y - 0.002));             // the upper right pane
    vec3 plank = earthC * (0.85 + 0.2 * noise(vec2(wq.x * 40.0, wq.y * 500.0))) * (1.0 - 0.4 * smoothstep(0.0012, 0.0, abs(wq.y - 0.0118)));
    w2 = mix(w2, plank, bpFill(board, aa));
    w2 = mix(w2, darkC * 2.0, bpFill(min(abs(wq.x), abs(wq.y - 0.002)) - 0.0011, aa));
    col = mix(col, w2, bpFill(win, aa));
    col = bpInk(col, inkC, win, aa, P, 0.45);
    col += warm * 0.03 * bpGlow(P, b0 + vec2(-0.02, 0.069), 0.05) * lit2 * night;
    // the same tin awning, slipped at one end and gone to rust
    {
      vec2 aq = rot2(0.075) * (q - vec2(-0.02, 0.0985));
      float awn = bpBox(aq, vec2(0.039, 0.003), 0.0005);
      vec3 tin = mix(concrete * 0.55, concrete * 1.1, 0.5 + 0.5 * sin(aq.x * 800.0));
      tin = mix(tin, hillC * 0.95, 0.6 * smoothstep(0.35, 0.65, noise(vec2(aq.x * 75.0, 5.0))));
      col *= 1.0 - 0.3 * bpFill(bpBox(aq + vec2(-0.003, 0.006), vec2(0.039, 0.004), 0.002), aa * 4.0) * (1.0 - lamps * 0.6);
      col = mix(col, mix(tin, snowLit, snow * smoothstep(-0.002, 0.003, aq.y)), bpFill(awn, aa));
      col = bpInk(col, inkC, awn, aa, P, 0.7);
    }
    // the door, standing a little open on the lamp inside
    float door = bpBox(q - vec2(0.037, 0.033), vec2(0.0125, 0.034), 0.001);
    col = mix(col, mix(concrete, earthC, 0.3) * 0.42, bpFill(door, aa));
    col = mix(col, mix(darkC, warm * 0.45, lit2 * lamps), bpFill(max(door, q.x - 0.029), aa));
    // the stovepipe through the roof, and a thread of smoke
    float pipe = min(sdSeg2(q, vec2(0.043, 0.122), vec2(0.043, 0.142)), sdSeg2(q, vec2(0.0395, 0.1435), vec2(0.0465, 0.1435))) - 0.0014;
    col = mix(col, darkC * (1.2 + day * 1.4), bpFill(pipe, aa));
    float su = q.y - 0.146;
    if (su > 0.0 && su < 0.06) {
      float sx = q.x - 0.043 - su * 0.3 - 0.004 * sin(su * 85.0 - tm * 0.8);
      float puff = exp(-pow(sx / (0.0018 + su * 0.12), 2.0)) * smoothstep(0.0, 0.01, su) * smoothstep(0.06, 0.012, su);
      col = mix(col, mix(skyMid, skyHor, 0.5) * 1.05, puff * 0.3 * (0.6 + 0.6 * noise(vec2(P.x * 80.0, su * 60.0 - tm * 0.6))));
    }
    // sand drifted against the wall
    float dr = q.y - 0.007 * smoothstep(0.02, -0.07, q.x) * smoothstep(-0.085, -0.055, q.x) - 0.001;
    if (dr < 0.004 && q.y > -0.004) col = mix(col, mix(groundC * 0.92, mix(snowSh, snowLit, 0.4) * (0.3 + 0.7 * day), snow * 0.85), bpFill(dr + bpWob(P), aa) * smoothstep(-0.004, 0.0, q.y) * step(-0.085, q.x) * step(q.x, 0.02) * (1.0 - min(night * 1.5, 1.0)));   // by night it would sit dark in the floodlight's pool
  }
  // reflector posts down both sides of the road, catching the lamps
  if (P.y < hor + 0.03) {
    for (int k = 0; k < 7; k++) {
      float z = 0.012 * pow(1.75, float(k));
      float y = hor - z;
      float cx = z * 0.25, hw = 0.0125 + z * 1.2 + 0.012 + z * 0.35;
      float hgt = 0.006 + z * 0.22, wd = 0.0008 + z * 0.012;
      for (int sd = 0; sd < 2; sd++) {
        float x = cx + (sd == 0 ? -hw : hw);
        if (abs(x - head.x) < 0.02 || (sd == 0 && x < -0.2)) continue;
        float d = bpBox(P - vec2(x, y + hgt * 0.5), vec2(wd, hgt * 0.5), wd * 0.5);
        col = mix(col, concrete * (0.5 + 0.7 * day + 0.2 * lamps), bpFill(d, aa));
        vec2 rp = vec2(x, y + hgt * 0.8);
        col = mix(col, bpLin(vec3(0.85, 0.2, 0.1)), bpFill(bpBox(P - rp, vec2(wd * 0.7, hgt * 0.08), 0.0), aa));
        col += vec3(1.0, 0.3, 0.12) * bpGlow(P, rp, wd * 1.5 + 0.001) * 0.6 * lamps;
      }
    }
  }
  // the booth's porch lamp and radio mast
  {
    vec2 pl = vec2(-0.335, 0.297);
    col = mix(col, darkC * 1.5, bpFill(bpBox(P - pl, vec2(0.006, 0.003), 0.001), aa));
    col += warm * (bpGlow(P, pl - vec2(0.0, 0.004), 0.004) * 1.5 + bpGlow(P, pl - vec2(0.0, 0.02), 0.025) * 0.05) * lamps * (1.0 - hush);
    float mast = bpBox(P - vec2(-0.47, 0.41), vec2(0.0011, 0.04), 0.0);
    float rung = abs(fract((P.y - 0.37) * 120.0) - 0.5) < 0.12 ? bpBox(P - vec2(-0.47, 0.41), vec2(0.003, 0.04), 0.0) : 1e3;
    col = mix(col, darkC * (1.0 + day * 1.4), bpFill(min(mast, rung), aa));
    float blink = step(0.85, fract(t * 0.5 * motion + 0.1));
    // the aviation beacon on the roof antenna: a red pinpoint
    col += bpPin(vec3(1.0, 0.12, 0.06), P - vec2(-0.47, 0.452), pxw * 1.5) * (0.35 + 0.9 * blink) * max(lamps, 0.3);
    col += bpPin(warm, P - (pl - vec2(0.0, 0.004)), pxw * 1.5) * 0.7 * lamps * (1.0 - hush);
  }
  // the fire barrel when snow has closed the road
  if (snow > 0.5) {
    vec2 fb = vec2(-0.2, 0.16);
    col = mix(col, darkC * 1.6, bpFill(bpBox(P - fb, vec2(0.014, 0.02), 0.002), aa));
    float fl = 0.8 + 0.2 * sin(t * 11.0) * sin(t * 4.3) * motion;
    col += bpLin(vec3(1.0, 0.6, 0.3)) * (bpGlow(P, fb + vec2(0.0, 0.03), 0.016) * 1.4 + bpGlow(P, fb + vec2(0.0, 0.02), 0.06) * 0.18) * fl;
    // two drivers waiting it out, stamping their feet now and then
    float fl2 = 0.35 + 0.7 * day + 0.3 * lamps;
    col = bpWho(col, P, vec2(-0.25, 0.146), 0.094, 0.6 * sin(tm * 2.0) * step(0.8, sin(tm * 0.21)), bpLin(vec3(0.5, 0.34, 0.22)) * fl2, darkC * (1.0 + day * 1.6), inkC, 3.0, 0.0, 1.0, aa);
    col = bpWho(col, P, vec2(-0.148, 0.148), 0.09, 0.6 * sin(tm * 2.2) * step(0.8, sin(tm * 0.17 + 2.0)), bpLin(vec3(0.3, 0.36, 0.48)) * fl2, darkC * (1.0 + day * 1.6), inkC, 1.0, 0.0, -1.0, aa);
  }

  // =====================================================================
  // THE FLAGS (made-up designs): left, teal over sand with a sand disc; right, maroon with a sand hoist.
  // The poles stand nearer to us than either hut, so a flag on its way down passes in front of them.
  // =====================================================================
  float whip = stormPeak;
  for (int k = 0; k < 2; k++) {
    // in portrait (and gently on 4:3 / 1:1) the poles stand closer in, so both flags stay on screen
    float tuck = max(port, (1.0 - smoothstep(0.85, 1.45, asp)) * 0.55);
    float px = k == 0 ? mix(-0.72, -0.54, tuck) : mix(0.62, 0.58, tuck);
    float top = 0.62;
    col *= 1.0 - 0.3 * bpShadow(P, vec2(px + 0.02, 0.148), vec2(0.03, 0.006));
    float poleD = bpBox(P - vec2(px, 0.385), vec2(0.0022, 0.235), 0.001);
    col = mix(col, mix(concrete * 1.2, darkC, night * 0.6), bpFill(poleD, aa));
    col = mix(col, bpLin(vec3(0.85, 0.72, 0.35)) * (0.4 + 0.6 * day + lamps * 0.3), bpFill(length(P - vec2(px, top + 0.005)) - 0.005, aa));
    // lowered: the flag comes down the pole, and is gone once folded away
    float fy = top - 0.01 - flagDown * 0.33;
    float shown = 1.0 - smoothstep(0.92, 1.0, flagDown);
    float fw = 0.16, fh = 0.095;
    vec2 q = P - vec2(px, fy);
    float u = q.x / fw;                         // 0 at the pole .. 1 at the fly
    // in the storm the flags stand straight out and whip: faster, tighter ripples and a snapping fly
    float spd = mix(4.6, 13.0, whip), amp = mix(0.011, 0.016, whip);
    float wave = sin(u * mix(7.0, 11.0, whip) - tm * spd + float(k) * 1.7) * amp * u + sin(u * 13.0 - tm * 7.0 * (1.0 + whip)) * (0.003 + 0.006 * whip) * u * u;
    float v = (q.y - wave + fh) / fh;           // 0 bottom .. 1 top
    if (u > 0.0 && u < 1.0 && v > 0.0 && v < 1.0 && shown > 0.0) {
      vec3 fc;
      if (k == 0) {
        fc = v > 0.5 ? bpLin(vec3(0.1, 0.38, 0.38)) : bpLin(vec3(0.84, 0.75, 0.54));
        if (length(vec2(u * fw - 0.035, (v - 0.72) * fh)) < 0.012) fc = bpLin(vec3(0.84, 0.75, 0.54));
      } else {
        fc = bpLin(vec3(0.46, 0.15, 0.22));
        if (u < 0.32 * (1.0 - abs(v - 0.5) * 2.0)) fc = bpLin(vec3(0.88, 0.78, 0.56));
      }
      // shading from the ripple's slope
      float sh = cos(u * mix(7.0, 11.0, whip) - tm * spd + float(k) * 1.7);
      fc *= (0.72 + 0.28 * sh) * (0.25 + 0.75 * day + 0.55 * lamps * (k == 1 ? 1.0 : 0.4));
      // painted, not printed: the dye blooms a little and pools at the hem
      fc *= 0.88 + 0.24 * bpFbm(vec2(u * 3.0, v * 2.0) + float(k) * 5.0);
      fc *= 1.0 - 0.16 * exp(-min(min(u, 1.0 - u) * fw, min(v, 1.0 - v) * fh) / 0.0035);
      float edge = smoothstep(0.0, 0.02, u) * smoothstep(1.0, 0.98, u) * smoothstep(0.0, 0.03, v) * smoothstep(1.0, 0.97, v);
      col = mix(col, fc, edge * shown);
    }
  }

  // Everything the encounters bring, up to the barrier; the whole group fades together (ef).
  vec3 before = col;
  float figL = 0.38 + 0.67 * day + 0.24 * u_bpW.z + 0.25 * flood;   // the light on a coat
  vec3 figD = darkC * (1.0 + day * 1.6);
  // the truck (papers, please), front-on behind the arm
  if (truckOn > 0.5) {
    col *= 1.0 - 0.4 * bpShadow(P, truckC + vec2(0.012, -0.024) * truckS, vec2(0.1, 0.012) * truckS);
    vec2 q = (P - truckC) / truckS;
    float cargo = bpBox(q - vec2(0.0, 0.105), vec2(0.075, 0.036), 0.003);
    float cab = bpBox(q - vec2(0.0, 0.045), vec2(0.064, 0.04), 0.006);
    float wind = bpBox(q - vec2(0.0, 0.062), vec2(0.052, 0.016), 0.003);
    float bump = bpBox(q - vec2(0.0, 0.0), vec2(0.068, 0.008), 0.002);
    float wheels = min(bpBox(q - vec2(-0.05, -0.012), vec2(0.012, 0.014), 0.003), bpBox(q - vec2(0.05, -0.012), vec2(0.012, 0.014), 0.003));
    // no two trucks alike: the paint and the load come from the seed
    float paint = floor(eseed * 4.0), load = floor(fract(eseed * 7.31) * 3.0);
    vec3 tint = paint < 0.5 ? vec3(0.4, 0.42, 0.46) : paint < 1.5 ? vec3(0.2, 0.42, 0.46) : paint < 2.5 ? vec3(0.62, 0.24, 0.17) : vec3(0.74, 0.55, 0.22);
    vec3 tc = bpLin(tint) * figL;
    vec3 cc = tc * 0.62;
    if (load > 0.5 && load < 1.5) {
      // canvas stretched over hoops
      cargo = max(bpBox(q - vec2(0.0, 0.1), vec2(0.076, 0.046), 0.034), -q.y + 0.07);
      cc = bpLin(vec3(0.6, 0.53, 0.38)) * figL * (0.72 + 0.28 * smoothstep(-0.07, 0.03, -q.x)) * (0.88 + 0.12 * sin(q.x * 150.0));
    } else if (load > 1.5) {
      // rugs, rolled and roped, stacked higher than anyone would approve
      cargo = 1e3;
      float id = 0.0;
      for (int k = 0; k < 9; k++) {
        float row = k < 4 ? 0.0 : k < 7 ? 1.0 : 2.0;
        float cx = k < 4 ? float(k) - 1.5 : k < 7 ? float(k) - 5.0 : float(k) - 7.5;
        float dr = length(q - vec2(cx * 0.037, 0.1 + row * 0.03)) - 0.0185;
        if (dr < cargo) { cargo = dr; id = float(k); }
      }
      vec3 rug = mod(id, 3.0) < 0.5 ? vec3(0.6, 0.18, 0.15) : mod(id, 3.0) < 1.5 ? vec3(0.2, 0.3, 0.46) : vec3(0.78, 0.6, 0.32);
      cc = bpLin(rug) * figL * (0.7 + 0.3 * step(0.5, fract(cargo * 130.0)));
    }
    col = mix(col, cc, bpFill(cargo * truckS, aa));
    col = bpInk(col, inkC, cargo * truckS, aa, P, 0.6);
    // the painted one: a crown board of bright lozenges over the cab
    if (paint > 2.5) {
      float cb = bpBox(q - vec2(0.0, 0.091), vec2(0.066, 0.009), 0.002);
      vec2 lz = vec2(fract(q.x * 62.0) - 0.5, (q.y - 0.091) * 62.0);
      vec3 lc = mod(floor(q.x * 62.0), 2.0) < 0.5 ? bpLin(vec3(0.16, 0.5, 0.5)) : bpLin(vec3(0.8, 0.2, 0.22));
      col = mix(col, mix(bpLin(vec3(0.94, 0.86, 0.62)), lc, step(abs(lz.x) + abs(lz.y), 0.42)) * figL, bpFill(cb * truckS, aa));
    }
    col = mix(col, tc, bpFill(cab * truckS, aa));
    col = bpInk(col, inkC, cab * truckS, aa, P + 5.0, 0.6);
    col = mix(col, bpLin(vec3(0.4, 0.46, 0.55)) * (0.3 + 0.5 * day) + warm * 0.08 * lamps, bpFill(wind * truckS, aa));
    // the driver, head and shoulders, behind the wheel
    float dv = min(length(q - vec2(0.02, 0.0655)) - 0.0062, bpBox(q - vec2(0.02, 0.05), vec2(0.0125, 0.008), 0.006));
    dv = min(dv, bpBox(q - vec2(0.02, 0.0705), vec2(0.0075, 0.0018), 0.001));
    col = mix(col, darkC, bpFill(max(dv, wind) * truckS, aa));
    // the grille
    float gr = abs(fract(q.x * 70.0) - 0.5) - 0.2;
    col = mix(col, darkC * 1.5, bpFill(max(bpBox(q - vec2(0.0, 0.026), vec2(0.03, 0.012), 0.001), gr / 70.0) * truckS, aa));
    col = mix(col, darkC * 1.2, bpFill(bump * truckS, aa));
    col = mix(col, darkC * 0.5, bpFill(wheels * truckS, aa));
    // the papers: a folder held out of the cab window, taken, and handed back
    float fo = smoothstep(28.5, 30.0, et) * (1.0 - smoothstep(36.0, 37.5, et));
    if (fo > 0.0) {
      vec2 fp = truckC + vec2(-0.058 - 0.012 * fo, 0.052);
      col = mix(col, tc * 0.8, bpFill(sdSeg2(P, truckC + vec2(-0.052, 0.054), fp) - 0.0035, aa) * fo);
      col = mix(col, bpLin(vec3(0.95, 0.9, 0.76)) * figL, bpFill(bpBox(P - fp - vec2(-0.006, 0.0), vec2(0.007, 0.0095), 0.001), aa) * fo);
    }
    // headlights
    for (int k = 0; k < 2; k++) {
      vec2 hp = truckC + vec2(k == 0 ? -0.046 : 0.046, 0.022) * truckS;
      col += vec3(1.0, 0.97, 0.88) * (bpGlow(P, hp, 0.006 * truckS) * 1.4 + bpGlow(P, hp, 0.05 * truckS) * 0.35) * max(lamps, 0.35);
      col += bpPin(vec3(1.0, 0.95, 0.82), P - hp, pxw * (1.2 + truckS * 0.6)) * max(lamps, 0.35);
    }
    // the beams on the apron
    if (P.y < truckC.y) {
      float bx = abs(P.x - truckC.x) - (truckC.y - P.y) * 0.5 - 0.05 * truckS;
      col += vec3(1.0, 0.96, 0.85) * smoothstep(0.03, -0.03, bx) * exp(-(truckC.y - P.y) * 4.0) * 0.08 * max(lamps, 0.3);
    }
  }
  // the bus from the pass: cream over teal, a lit destination board, everybody's luggage on the roof
  if (busOn > 0.5) {
    col *= 1.0 - 0.4 * bpShadow(P, truckC + vec2(0.014, -0.022) * truckS, vec2(0.11, 0.012) * truckS);
    vec2 q = (P - truckC) / truckS;
    vec3 cream = bpLin(vec3(0.9, 0.84, 0.7)) * figL, teal = bpLin(vec3(0.2, 0.46, 0.46)) * figL;
    for (int k = 0; k < 5; k++) {
      float fk = float(k);
      float bh = 0.01 + 0.008 * hash11(fk * 3.1 + 1.0);
      float bd = bpBox(q - vec2(-0.052 + fk * 0.026, 0.158 + bh), vec2(0.0125, bh), 0.004);
      vec3 bc = bpLin(k == 0 ? vec3(0.62, 0.36, 0.2) : k == 1 ? vec3(0.3, 0.36, 0.5) : k == 2 ? vec3(0.72, 0.58, 0.3) : k == 3 ? vec3(0.5, 0.2, 0.2) : vec3(0.36, 0.42, 0.28)) * figL;
      col = mix(col, bc, bpFill(bd * truckS, aa));
      col = bpInk(col, inkC, bd * truckS, aa, P + fk, 0.5);
    }
    float body = bpBox(q - vec2(0.0, 0.078), vec2(0.077, 0.079), 0.012);
    col = mix(col, mix(teal, cream, smoothstep(0.044, 0.046, q.y)), bpFill(body * truckS, aa));
    col = bpInk(col, inkC, body * truckS, aa, P, 0.7);
    // the windscreen, lit from inside, with the driver and the front row
    float ws = min(bpBox(q - vec2(-0.034, 0.088), vec2(0.031, 0.025), 0.004), bpBox(q - vec2(0.034, 0.088), vec2(0.031, 0.025), 0.004));
    vec3 inside = mix(bpLin(vec3(0.46, 0.54, 0.58)) * (0.4 + 0.5 * day), warm * 0.55, lamps);
    float heads = 1e3;
    for (int k = 0; k < 4; k++) heads = min(heads, length(q - vec2(-0.047 + float(k) * 0.031, 0.079 + 0.004 * hash11(float(k) + 2.0))) - 0.0085);
    inside = mix(inside, inside * 0.3, bpFill(min(heads, bpBox(q - vec2(0.0, 0.064), vec2(0.06, 0.007), 0.002)) * truckS, aa));
    col = mix(col, inside, bpFill(ws * truckS, aa));
    // the destination board: a word nobody can read from here
    float bdD = bpBox(q - vec2(0.0, 0.133), vec2(0.044, 0.0095), 0.002);
    vec3 board = mix(darkC * 1.5, bpLin(vec3(0.98, 0.76, 0.3)), step(0.35, hash21(floor(q * vec2(210.0, 260.0)))) * step(abs(q.x), 0.036) * step(abs(q.y - 0.133), 0.0055));
    col = mix(col, board * (0.5 + 0.5 * figL), bpFill(bdD * truckS, aa));
    col = mix(col, figD, bpFill(min(bpBox(q - vec2(0.0, -0.002), vec2(0.08, 0.007), 0.002), min(bpBox(q - vec2(-0.056, -0.012), vec2(0.013, 0.013), 0.003), bpBox(q - vec2(0.056, -0.012), vec2(0.013, 0.013), 0.003))) * truckS, aa));
    for (int k = 0; k < 2; k++) {
      vec2 hp = truckC + vec2(k == 0 ? -0.058 : 0.058, 0.022) * truckS;
      col += vec3(1.0, 0.95, 0.8) * (bpGlow(P, hp, 0.006 * truckS) * 1.2 + bpGlow(P, hp, 0.05 * truckS) * 0.25) * max(lamps, 0.3);
    }
    // three of the passengers: out, along to the booth, stamped, and back to the wrong seats
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float a = smoothstep(29.0 + fk * 1.4, 35.0 + fk * 1.4, et) * (1.0 - smoothstep(48.0 + fk * 1.2, 54.0 + fk * 1.2, et));
      if (a <= 0.01) continue;
      vec2 f = mix(vec2(0.035, 0.196), vec2(-0.2 + fk * 0.056, 0.172 - fk * 0.002), a);
      vec3 coat = bpLin(k == 0 ? vec3(0.62, 0.3, 0.2) : k == 1 ? vec3(0.32, 0.36, 0.56) : vec3(0.72, 0.6, 0.36)) * figL;
      col = bpWho(col, P, f, k == 1 ? 0.078 : 0.09, a < 0.99 ? et * 7.0 + fk : 0.0, coat, figD, inkC, k == 2 ? 2.0 : k == 1 ? 3.0 : 0.0, 0.0, -1.0, aa);
    }
  }
  // the snowplow: an orange truck behind a blade as wide as its half of the road, an amber beacon going round
  if (plowOn > 0.5) {
    vec2 q = (P - truckC) / truckS;
    bool moving = et < 29.0;
    vec3 oc = bpLin(vec3(0.88, 0.44, 0.12)) * figL;
    float cab = bpBox(q - vec2(0.0, 0.07), vec2(0.056, 0.05), 0.006);
    float hop = bpBox(q - vec2(0.0, 0.118), vec2(0.066, 0.018), 0.003);
    col = mix(col, oc * 0.6, bpFill(hop * truckS, aa));
    col = mix(col, oc, bpFill(cab * truckS, aa));
    col = bpInk(col, inkC, min(cab, hop) * truckS, aa, P, 0.65);
    col = mix(col, mix(bpLin(vec3(0.4, 0.46, 0.55)) * (0.3 + 0.5 * day), warm * 0.4, lamps * 0.6), bpFill(bpBox(q - vec2(0.0, 0.086), vec2(0.046, 0.017), 0.003) * truckS, aa));
    col = mix(col, figD, bpFill(max(min(length(q - vec2(0.02, 0.0895)) - 0.0066, bpBox(q - vec2(0.02, 0.073), vec2(0.0135, 0.0085), 0.006)), 0.0695 - q.y) * truckS, aa));
    // the blade, a little dished, with a worn bright edge
    float bl = bpBox(q - vec2(0.0, 0.008 + q.x * q.x * 1.2), vec2(0.1, 0.021), 0.004);
    col = mix(col, bpLin(vec3(0.93, 0.76, 0.2)) * figL * (0.65 + 0.35 * smoothstep(-0.012, 0.028, q.y)), bpFill(bl * truckS, aa));
    col = mix(col, concrete * 1.4, bpFill(bpBox(q - vec2(0.0, -0.011 + q.x * q.x * 1.2), vec2(0.097, 0.003), 0.001) * truckS, aa));
    col = bpInk(col, inkC, bl * truckS, aa, P + 4.0, 0.75);
    for (int k = 0; k < 2; k++) {
      vec2 hp = truckC + vec2(k == 0 ? -0.044 : 0.044, 0.047) * truckS;
      col += vec3(1.0, 0.97, 0.88) * (bpGlow(P, hp, 0.006 * truckS) * 1.3 + bpGlow(P, hp, 0.05 * truckS) * 0.3) * max(lamps, 0.4);
    }
    vec2 bp = truckC + vec2(0.0, 0.143) * truckS;
    float turn = 0.35 + 0.65 * step(0.5, fract(tm * 1.1));
    col += bpLin(vec3(1.0, 0.6, 0.12)) * (bpGlow(P, bp, 0.007) * 2.0 + bpGlow(P, bp, 0.06) * 0.07) * turn;
    // the bow wave of snow to either side while it is working
    if (moving) {
      vec2 w = vec2(abs(q.x) - 0.11, q.y - 0.012);
      float sp = smoothstep(0.075, 0.0, length(w * vec2(1.0, 1.5))) * smoothstep(0.3, 0.75, noise(vec2(q.x * 70.0, q.y * 70.0 - tm * 9.0)) + 0.2);
      col = mix(col, snowLit * (0.45 + 0.55 * figL), clamp(sp, 0.0, 1.0) * 0.9);
    }
  }
  // Whoever rides through: two gentlemen on mules, one of them again with a crown, or the courier on a camel. They come
  // down behind the arm and leave in front of it (rideCov and rideCol lay them over the barrier and the guard then).
  float rideCov = 0.0;
  if (muleOn + crownOn + camelOn > 0.5) {
    float ml = figL + 0.26 * lamps;                         // their own lantern lights them at night
    float mv = u_bpR[2].x;
    bpCov = 0.0;
    vec3 wool = bpLin(vec3(0.62, 0.2, 0.18)) * ml, red = bpLin(vec3(0.7, 0.28, 0.2)) * ml, bay = bpLin(vec3(0.45, 0.31, 0.23)) * ml;
    if (muleOn > 0.5) {
      // whichever of the two is farther off first; the second, a length behind, has the crate
      for (int k = 0; k < 2; k++) {
        bool lead = (k == 1) == (u_bpR[0].y >= u_bpR[1].y);
        vec4 a = lead ? u_bpR[0] : u_bpR[1];
        if (lead) col = bpRider(col, P, a, mv, bay, red, wool, figD, inkC, ml, 0.0, 0.0, tm, aa);
        else col = bpRider(col, P, a, mv, bpLin(vec3(0.62, 0.53, 0.45)) * ml, bpLin(vec3(0.78, 0.62, 0.36)) * ml, bpLin(vec3(0.24, 0.36, 0.42)) * ml, figD, inkC, ml, 1.0, 0.0, tm, aa);
      }
    } else if (crownOn > 0.5) {
      float look = smoothstep(50.0, 52.0, et) * (1.0 - smoothstep(61.0, 63.0, et));
      col = bpRider(col, P, u_bpR[0], mv, bpLin(vec3(0.52, 0.38, 0.29)) * ml, bpLin(vec3(0.46, 0.5, 0.62)) * ml, bpLin(vec3(0.3, 0.33, 0.45)) * ml, figD, inkC, ml, 2.0, look, tm, aa);
    } else {
      // the diplomatic courier on a camel, the pouch strapped on behind, sealed
      col = bpCamel(col, P, u_bpR[0], mv, bpLin(vec3(0.76, 0.57, 0.38)) * ml, figD, inkC, ml, aa);
    }
    // the lantern at the near side of the one in front
    float sz = u_bpR[0].y * (camelOn > 0.5 ? 0.654 : 0.7085);
    vec2 q = (P - vec2(u_bpR[0].x, 0.368 - u_bpR[0].y)) / sz;
    bpView(P, u_bpR[0].z, u_bpR[0].y, sz, aa, inkC);
    if (abs(q.x) < 1.2 && q.y > -0.6 && q.y < 1.8) col = bpLantern(col, q, camelOn > 0.5 ? vec3(-0.16, 0.77, 0.17) : vec3(-0.135, 0.5, 0.14), figD, warm, lamps);
    rideCov = bpCov;
  }
  vec3 rideCol = col;
  bool rideFront = u_bpR[0].y > 0.183;                       // past the arm, and the guard
  // the letter, under a seal as red as the day it was pressed, held up to the light
  if (muleOn > 0.5) {
    float lt = smoothstep(46.0, 47.0, et) * (1.0 - smoothstep(56.0, 57.0, et));
    letter = vec3(-0.05, 0.249, lt);
  }
  // the snow leopard: down out of the rocks, under the arm, one long look at whoever is watching, and gone
  // (painted once, then laid behind the arm until it is through and in front of it after)
  vec4 leo = vec4(0.0); vec3 leoEyes = vec3(0.0); float leoSh = 0.0; bool leoFront = false;
  if (leoOn > 0.5) {
    vec2 f = mix(mix(vec2(1.15, 0.29), vec2(0.13, 0.138), clamp(et / 22.0, 0.0, 1.0)), vec2(-1.3, 0.05), clamp((et - 33.0) / 26.0, 0.0, 1.0));
    leoFront = f.y < 0.215;
    float sz = 0.034 + (0.3 - f.y) * 0.17;
    bool moving = et < 22.0 || et > 33.0;
    vec2 q = (P - f) / sz;
    if (abs(q.x) < 2.2 && q.y > -0.3 && q.y < 1.4) {
      leoSh = 0.36 * bpShadow(q, vec2(0.15, 0.0), vec2(1.2, 0.1));
      float d = bpLeopard(q, moving ? et * 5.2 : 0.6);
      // smoke-grey over cream, darker along the spine, the far legs in shadow, a little violet under the belly
      float back = smoothstep(0.45, 1.0, q.y + 0.12 * (noise(q * 5.0) - 0.5));
      vec3 fur = mix(bpLin(vec3(0.7, 0.66, 0.66)), bpLin(vec3(0.84, 0.78, 0.68)), smoothstep(0.35, 0.6, q.y));
      fur = mix(fur, bpLin(vec3(0.58, 0.54, 0.5)), back * 0.8) * (0.4 + 0.6 * figL) * (0.82 + 0.3 * noise(q * vec2(14.0, 9.0)));
      // rosettes in broken rows on the flank, solid spots on the legs and neck, bands toward the end of the tail
      vec2 rc = q * vec2(5.2, 6.4) + vec2(0.5 * floor(q.y * 6.4), 0.0);
      vec2 ri = floor(rc), rf2 = fract(rc) - 0.5 - 0.22 * (vec2(hash21(ri + 1.0), hash21(ri + 5.0)) - 0.5);
      float rr = length(rf2 * vec2(1.0, 1.15));
      float flank = smoothstep(-0.8, -0.55, q.x) * smoothstep(0.5, 0.58, q.y);
      float spot = mix(smoothstep(0.24, 0.12, rr), smoothstep(0.11, 0.03, abs(rr - 0.25)) * (0.45 + 0.55 * step(0.3, hash21(floor(rc * 3.0)))), flank);
      if (q.x > 0.85) spot = smoothstep(0.35, 0.5, abs(fract(q.x * 4.2) - 0.5) * 2.0 * 0.6);
      spot *= smoothstep(-1.3, -1.0, q.x);
      fur = mix(fur, bpLin(vec3(0.24, 0.2, 0.2)) * (0.4 + 0.6 * figL), spot * 0.72);
      leo = vec4(bpInk(fur, inkC, d * sz, aa, P, 0.6), bpFill(d * sz - pxw * 0.7, aa));
    }
    // it turns its head: two pale green points under the floodlight
    float gaze = smoothstep(23.5, 24.5, et) * (1.0 - smoothstep(31.5, 32.5, et)) * (1.0 - bpGlow(vec2(et), vec2(28.4), 0.1));
    vec3 eye = bpLin(vec3(0.72, 0.95, 0.6));
    leoEyes = (bpPin(eye, P - f - vec2(-1.1, 0.88) * sz, max(pxw * 0.7, sz * 0.018)) + bpPin(eye, P - f - vec2(-0.99, 0.88) * sz, max(pxw * 0.7, sz * 0.018))) * gaze * (0.5 + 0.7 * night);
    if (!leoFront) col = mix(col * (1.0 - leoSh), leo.rgb, leo.a);
  }
  // the exchange: two hats, two cases, one line
  if (isSwap) {
    // headlights at the crest, twice, and once more when it is done
    float sig = bpGlow(vec2(et), vec2(8.0), 0.3) + bpGlow(vec2(et), vec2(9.6), 0.3) + bpGlow(vec2(et), vec2(62.0), 0.5);
    col += vec3(1.0, 0.95, 0.82) * (bpGlow(P, vec2(0.045, 0.456), 0.006) * 2.5 + bpGlow(P, vec2(0.045, 0.456), 0.05) * 0.3) * sig;
    // ground fog comes up for the occasion
    float fog = bpFbm(vec2(P.x * 3.0 + tm * 0.03, P.y * 11.0)) * smoothstep(0.02, 0.16, P.y) * smoothstep(0.36, 0.26, P.y);
    col = mix(col, mix(skyMid, skyHor, 0.4) * (0.7 + 0.3 * day), clamp(fog * hush * 1.2, 0.0, 0.7));
    for (int k = 0; k < 2; k++) {
      float u = k == 0 ? clamp((et - 12.0) / 46.0, 0.0, 1.0) : clamp((et - 14.0) / 44.0, 0.0, 1.0);
      if (u <= 0.0 || u >= 1.0) continue;
      // they draw level at the arm half way, at 36 s
      vec2 f;
      if (k == 0) f = u < 0.52 ? mix(vec2(-0.005, 0.331), vec2(-0.01, 0.222), u / 0.52) : mix(vec2(-0.01, 0.222), vec2(-0.24, -0.42), (u - 0.52) / 0.48);
      else f = u < 0.5 ? mix(vec2(0.38, -0.42), vec2(0.1, 0.216), u / 0.5) : mix(vec2(0.1, 0.216), vec2(0.02, 0.331), (u - 0.5) / 0.5);
      float h = 0.028 + (0.332 - f.y) * 0.62;
      float a = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.94, u);
      vec3 coat = bpLin(k == 0 ? vec3(0.38, 0.42, 0.5) : vec3(0.62, 0.5, 0.34)) * max(figL, 0.6);
      vec3 c2 = bpWho(col, P, f, h, et * 5.5 + float(k) * 1.6, coat, figD, inkC, 2.0, 0.0, k == 0 ? 1.0 : -1.0, aa);
      float cs = bpBox(P - f - vec2(k == 0 ? 0.17 : -0.17, 0.27) * h, vec2(0.085, 0.06) * h, 0.012 * h);
      c2 = mix(c2, figD * 1.3, bpFill(cs, aa));
      col = mix(col, c2, a);
    }
  }
  // the duty officer's 4x4, with a small flag on its wing
  if (suvOn > 0.5) {
    col *= 1.0 - 0.38 * bpShadow(P, suvC + vec2(0.01, -0.004) * suvS, vec2(0.065, 0.009) * suvS);
    vec2 q = (P - suvC) / suvS;
    float bodyD = bpBox(q - vec2(0.0, 0.025), vec2(0.05, 0.02), 0.006);
    float top = bpBox(q - vec2(0.0, 0.052), vec2(0.038, 0.014), 0.005);
    vec3 sc = bpLin(bpMix4(vec3(0.85, 0.85, 0.86), vec3(0.9, 0.88, 0.84), vec3(0.4, 0.4, 0.45), vec3(0.08, 0.08, 0.1)));
    col = mix(col, sc, bpFill(min(bodyD, top) * suvS, aa));
    col = mix(col, darkC * 1.3, bpFill(bpBox(q - vec2(0.0, 0.054), vec2(0.03, 0.008), 0.002) * suvS, aa));
    col = mix(col, darkC * 0.5, bpFill(min(bpBox(q - vec2(-0.034, 0.003), vec2(0.01, 0.009), 0.003), bpBox(q - vec2(0.034, 0.003), vec2(0.01, 0.009), 0.003)) * suvS, aa));
    // the pennant on the wing
    col = mix(col, bpLin(vec3(0.84, 0.75, 0.54)), bpFill(sdSeg2(q, vec2(0.048, 0.04), vec2(0.048, 0.07)) * suvS - 0.0008, aa));
    col = mix(col, bpLin(vec3(0.1, 0.38, 0.38)), bpFill(bpBox(q - vec2(0.058, 0.064), vec2(0.01, 0.006), 0.0) * suvS, aa));
    for (int k = 0; k < 2; k++) {
      vec2 lp = suvC + vec2(k == 0 ? -0.036 : 0.036, 0.028) * suvS;
      if (suvAway > 0.5) col += vec3(1.0, 0.1, 0.06) * bpGlow(P, lp, 0.004 * suvS) * 2.2 * max(lamps, 0.4);
      else col += vec3(1.0, 0.97, 0.88) * (bpGlow(P, lp, 0.005 * suvS) * 3.0 + bpGlow(P, lp, 0.04 * suvS) * 0.3) * max(lamps, 0.35);
    }
  }

  if (kind > 0.5 && ef * leave < 1.0) col = mix(before, col, ef * leave);

  // the barrier: post, counterweight, the striped arm and the lamp on its tip
  {
    vec2 piv = vec2(-0.24, 0.248);
    col *= 1.0 - 0.3 * bpShadow(P, vec2(piv.x + 0.02, 0.18), vec2(0.035, 0.006));
    col *= 1.0 - 0.14 * bpShadow(P, vec2(0.02, 0.19), vec2(0.26, 0.006)) * (1.0 - arm); // the arm's long thin shadow
    col = bpWash(col, concrete * 0.8, bpBox(P - vec2(piv.x, 0.215), vec2(0.007, 0.035), 0.001), aa, P, 9.0);
    float ang = arm * 1.32;
    vec2 q = rot2(-ang) * (P - piv);
    col = mix(col, concrete * 0.7, bpFill(bpBox(q - vec2(-0.022, 0.0), vec2(0.014, 0.009), 0.002), aa));
    float L = 0.5;
    float armD = bpBox(q - vec2(L * 0.5, 0.0), vec2(L * 0.5, 0.0055), 0.002);
    float stripe = step(0.5, fract(q.x / 0.06));
    vec3 ac = mix(bpLin(vec3(0.92, 0.9, 0.86)), bpLin(vec3(0.75, 0.16, 0.13)), stripe) * (0.35 + 0.65 * day + 0.45 * flood * 0.8);
    col = mix(col, ac, bpFill(armD, aa));
    // the road closed (snow, or the dust storm): a red board hung from the arm on two short chains
    if (closedBoard > 0.01) {
      // in the storm it sways a little in the gusts, and lifts away as the air clears
      float sway = sin(t * 2.3) * 0.04 * stormPeak * motion;
      float lift = isStorm ? smoothstep(66.0, 73.0, et) * 0.05 : 0.0;
      vec2 bq = rot2(sway) * (q - vec2(0.3, -0.006 + lift)) + vec2(0.0, 0.006);
      vec2 bh = vec2(0.054, 0.024);
      float bd = bpBox(bq - vec2(0.0, -0.03), bh, 0.003);
      float chain = min(sdSeg2(bq, vec2(-0.04, -0.006), vec2(-0.04, 0.003)), sdSeg2(bq, vec2(0.04, -0.006), vec2(0.04, 0.003))) - 0.0008;
      vec3 boardC = bpLin(vec3(0.74, 0.13, 0.1)) * (0.4 + 0.6 * day + 0.3 * flood + 0.25 * storm);
      vec3 letterC = bpLin(vec3(0.97, 0.94, 0.88)) * (0.45 + 0.6 * day + 0.3 * flood + 0.25 * storm);
      col = mix(col, darkC * 2.0, bpFill(chain, aa) * closedBoard);
      vec3 bcol2 = bpWash(col, boardC, bd, aa, P, 21.0);
      // ROAD / CLOSED in white, inset from the edges
      vec2 luv = (bq - vec2(0.0, -0.03) + bh - vec2(0.006, 0.005)) / (bh * 2.0 - vec2(0.012, 0.01));
      float lt = bpRoadClosed(luv);
      bcol2 = mix(bcol2, letterC, lt * step(bd, 0.0));
      bcol2 = bpInk(bcol2, inkC, bd, aa, P, 0.75);
      col = mix(col, bcol2, closedBoard);
    }
    vec2 tip = piv + rot2(ang) * vec2(L, 0.0);
    float blink = 0.6 + 0.4 * step(0.5, fract(t * 0.8 * motion + 0.25));
    col += vec3(1.0, 0.15, 0.08) * bpGlow(P, tip, 0.02) * 0.2 * blink * max(lamps, 0.3);
    col += bpPin(vec3(1.0, 0.18, 0.08), P - tip, pxw * 1.6) * blink * max(lamps, 0.4);
  }

  // the people out on the apron, in front of the arm (they fade as the first group does)
  before = col;
  if (leoFront) col = mix(col * (1.0 - leoSh), leo.rgb, leo.a) + leoEyes;
  // tea at the line: the table, its cloth half in each country's colour, a brass pot and two glasses
  if (teaOn > 0.5) {
    float down = smoothstep(13.0, 14.5, et) * (1.0 - smoothstep(49.5, 51.0, et));
    vec2 tp = mix(guardF + vec2(0.03, 0.028), vec2(0.29, 0.196), down);
    col *= 1.0 - 0.3 * down * bpShadow(P, tp + vec2(0.008, 0.0), vec2(0.045, 0.006));
    vec2 q = P - tp;
    float legs = min(sdSeg2(vec2(abs(q.x), q.y), vec2(0.026, 0.03), vec2(0.031, 0.0)), sdSeg2(vec2(abs(q.x), q.y), vec2(0.02, 0.03), vec2(0.014, 0.004))) - 0.0014;
    col = mix(col, figD * 1.4, bpFill(legs, aa));
    float cloth = bpBox(q - vec2(0.0, 0.0285 + 0.0015 * sin(q.x * 260.0)), vec2(0.034, 0.0075), 0.001);
    col = mix(col, (q.x < 0.0 ? coatOurs : coatTheirs) * 1.25 * figL, bpFill(cloth, aa));
    col = mix(col, bpLin(vec3(0.95, 0.9, 0.78)) * figL, bpFill(bpBox(q - vec2(0.0, 0.0365), vec2(0.036, 0.0016), 0.0005), aa));
    col = bpInk(col, inkC, min(cloth, bpBox(q - vec2(0.0, 0.0365), vec2(0.036, 0.0016), 0.0005)), aa, P, 0.6);
    // the pot, exactly on the line, once theirs has set it down
    float pot = smoothstep(15.0, 16.0, et) * down;
    float pd = min(length((q - vec2(0.0, 0.0455)) * vec2(1.0, 1.15)) - 0.0075, sdSeg2(q, vec2(0.006, 0.045), vec2(0.0125, 0.0515)) - 0.0013);
    pd = min(pd, length(q - vec2(0.0, 0.0535)) - 0.0018);
    vec3 brass = bpLin(vec3(0.86, 0.64, 0.28)) * (0.5 + 0.6 * figL);
    col = mix(col, brass * (0.75 + 0.4 * smoothstep(0.004, -0.005, q.x)), bpFill(pd, aa) * pot);
    // the glasses, lifted together at half past
    float sip = bpSip(et);
    for (int k = 0; k < 2; k++) {
      float sg = k == 0 ? -1.0 : 1.0;
      vec2 gp = mix(vec2(sg * 0.02, 0.0415), vec2(sg * 0.0385, 0.0665), sip);
      col = mix(col, bpLin(vec3(0.78, 0.38, 0.14)) * (0.5 + 0.6 * figL), bpFill(bpBox(q - gp, vec2(0.0024, 0.0038), 0.0008), aa) * pot);
    }
    // steam
    float st = smoothstep(0.004, 0.0, abs(q.x - 0.012 - 0.004 * sin(q.y * 130.0 - tm * 2.0) * smoothstep(0.05, 0.09, q.y))) * smoothstep(0.052, 0.058, q.y) * smoothstep(0.1, 0.06, q.y);
    col += vec3(0.9, 0.88, 0.82) * st * 0.22 * pot * (0.4 + 0.6 * max(day, lamps));
  }
  // the guard, with a lamp
  if (guardOut > 0.5) {
    vec2 lamp = guardF + vec2(0.016, 0.034);
    col += warm * bpGlow(P, lamp, 0.03) * 0.1 * max(lamps, 0.45) * gLamp;
    col = bpWho(col, P, guardF, 0.1, guardWalk, coatOurs * figL, figD, inkC, 1.0, gArm, 1.0, aa);
    col += warm * bpGlow(P, lamp, 0.0045) * 1.6 * max(lamps, 0.45) * gLamp;
  }
  if (letter.z > 0.01) {
    // the travellers' letter in the guard's hand, with its red seal
    vec2 q = rot2(0.2) * (P - letter.xy);
    float d = bpBox(q, vec2(0.0095, 0.007), 0.001);
    col = mix(col, bpLin(vec3(0.97, 0.94, 0.86)) * (figL + 0.25 * lamps), bpFill(d, aa) * letter.z);
    col = bpInk(col, inkC, d, aa, P, 0.7 * letter.z);
    col = mix(col, bpLin(vec3(0.8, 0.14, 0.1)) * max(figL, 0.5), bpFill(length(q + vec2(0.0, 0.001)) - 0.0026, aa) * letter.z);
  }
  // riders on their way out pass in front of the arm and of whoever let them through
  if (rideFront) col = mix(col, rideCol, rideCov * ef * leave);
  // a second guard: the relief from our side, or the other country's
  if (g2On > 0.5) {
    vec2 lamp = g2F + vec2(-0.016, 0.034) * (g2H / 0.1);
    col = bpWho(col, P, g2F, g2H, g2Walk, (g2Theirs ? coatTheirs : coatOurs * vec3(1.1, 0.95, 0.85)) * figL, figD, inkC, 1.0, g2Arm, -1.0, aa);
    col += warm * (bpGlow(P, lamp, 0.0045) * 1.6 + bpGlow(P, lamp, 0.03) * 0.1) * max(lamps, 0.45) * g2Lamp;
  }
  // shift change: the logbook crosses, and two mugs steam in the cold
  if (kind > 5.5 && kind < 6.5) {
    float hand = smoothstep(26.0, 28.0, et), own = 1.0 - smoothstep(48.0, 48.5, et);
    vec2 lb = mix(guardF + vec2(0.02, 0.052), g2F + vec2(-0.016, 0.052), hand);
    float bk = bpBox(P - lb, vec2(0.0085, 0.0105), 0.001);
    col = mix(col, bpLin(vec3(0.66, 0.22, 0.16)) * figL, bpFill(bk, aa) * own * step(13.0, et));
    col = mix(col, bpLin(vec3(0.95, 0.9, 0.78)) * figL, bpFill(bpBox(P - lb - vec2(0.0, 0.002), vec2(0.0045, 0.003), 0.0), aa) * own * step(13.0, et));
  }
  // the consulate's duty officer, in a good coat thrown over whatever they were wearing
  if (offOn > 0.0) {
    float h = bpTall(offF.y) * 1.02, way = et < 79.6 ? -1.0 : 1.0;
    vec3 was = col;
    col = bpTorch(col, P, offF, h, vec2(way * 0.75, -0.12), floodC, lamps * lamps * step(0.5, u_bpW.w + u_bpW.z));
    col = bpWho(col, P, offF, h, offWalk, bpLin(vec3(0.24, 0.3, 0.46)) * figL, figD, inkC, 0.0, 0.0, way, aa);
    col = mix(was, col, offOn);
  }
  // the traveller on foot, with a backpack, and a flashlight once it is dark
  if (walkerOn > 0.0) {
    float h = bpTall(walkerF.y) * 0.94;
    bool back = et > 80.0;                                 // off to the car, to the right
    vec3 was = col;
    vec2 beam = back ? vec2(0.75, -0.12) : walkerMoves ? vec2(-0.18, -0.42) : vec2(-0.1, -0.12);
    float torch = lamps * lamps * step(0.5, u_bpW.w + u_bpW.z);
    col = bpTorch(col, P, walkerF, h, beam, floodC, torch);
    float pack = bpBox((P - walkerF) / h - vec2(back ? -0.17 : 0.17, 0.63), vec2(0.13, 0.19), 0.045) * h;
    col = mix(col, bpLin(vec3(0.72, 0.5, 0.2)) * figL, bpFill(pack, aa));
    col = bpInk(col, inkC, pack, aa, P, 0.6);
    col = bpWho(col, P, walkerF, h, walkerMoves ? et * 7.0 : 0.0, bpLin(vec3(0.6, 0.28, 0.2)) * figL, figD, inkC, 3.0, 0.0, back ? 1.0 : -1.0, aa);
    vec2 hand = walkerF + vec2(back ? 0.13 : -0.13, 0.4) * h;
    col += floodC * (bpGlow(P, hand, max(0.0022, 0.035 * h)) * 1.6 + bpGlow(P, hand, 0.2 * h) * 0.12) * torch;
    col = mix(was, col, walkerOn);
  }
  // goats: nine of them, round the free end of the arm, and whoever is meant to be in charge
  if (goatsOn > 0.5 && P.y < 0.44) {
    float tt = et - 6.0 * smoothstep(24.0, 34.0, et);        // the leader stops to consider the guard
    float idle = smoothstep(24.0, 26.0, et) * (1.0 - smoothstep(32.0, 34.0, et));
    for (int k = 9; k >= 0; k--) {
      float fk = float(k);
      float u = clamp((tt - fk * 1.35) / 44.0, 0.0, 1.0);
      if (u <= 0.0 || u >= 1.0) continue;
      vec2 f = (1.0 - u) * (1.0 - u) * vec2(0.95, 0.327) + 2.0 * u * (1.0 - u) * vec2(0.28, 0.2) + u * u * vec2(-1.3, -0.01);
      f += vec2(0.0, (hash11(fk * 5.7) - 0.5) * 0.07 * smoothstep(0.3, 0.55, u));
      float sz = 0.011 + (0.335 - f.y) * 0.22;
      float walk = et * 8.0 * (1.0 - idle * 0.999) + fk * 2.0;
      if (idle > 0.0) walk = fk * 2.0 + et * 0.6;
      if (k == 9) {
        // the herder, with a crook, looking at the view
        float h = sz * 2.15;
        float cr = min(sdSeg2(P, f + vec2(-0.27, 0.0) * h, f + vec2(-0.24, 1.0) * h), abs(length(P - f - vec2(-0.18, 1.0) * h) - 0.06 * h) + 0.02 * step(P.y, f.y + h)) - 0.012 * h;
        col = mix(col, figD * 1.6, bpFill(cr, aa));
        col = bpWho(col, P, f, h, walk * 0.8, bpLin(vec3(0.6, 0.46, 0.3)) * figL, figD, inkC, 2.0, 0.0, -1.0, aa);
        continue;
      }
      vec2 q = (P - f) / sz;
      if (abs(q.x) > 1.2 || q.y < -0.3 || q.y > 1.5) continue;
      col *= 1.0 - 0.32 * bpShadow(q, vec2(0.12, 0.0), vec2(0.65, 0.1));
      float d = bpGoat(q, walk, k == 0 ? 0.0 : idle * step(0.45, hash11(fk * 9.1)));
      float hc = hash11(fk * 3.3 + 0.7);
      vec3 gc = bpLin(hc < 0.45 ? vec3(0.84, 0.79, 0.7) : hc < 0.75 ? vec3(0.52, 0.34, 0.22) : vec3(0.2, 0.18, 0.2)) * figL;
      // a white blaze or a dark saddle on some
      gc = mix(gc, hc < 0.45 ? gc * 0.45 : bpLin(vec3(0.85, 0.8, 0.72)) * figL, step(0.5, fract(hc * 13.0)) * smoothstep(0.12, 0.06, length((q - vec2(0.15, 0.78)) * vec2(0.5, 1.0)) - 0.1));
      col = mix(col, gc * (0.75 + 0.35 * smoothstep(0.35, 0.95, q.y)), bpFill(d * sz, aa));
      col = bpInk(col, inkC, d * sz, aa, P + fk, 0.62);
    }
  }
  if (kind > 0.5 && ef < 1.0) col = mix(before, col, ef);

  // the floodlight: mast, head, its cone through the air, and the moths
  {
    col *= 1.0 - 0.3 * bpShadow(P, vec2(head.x + 0.03, 0.142), vec2(0.035, 0.006));
    col = mix(col, darkC * 1.6, bpFill(bpBox(P - vec2(head.x + 0.012, 0.37), vec2(0.0035, 0.23), 0.001), aa));
    col = mix(col, darkC * 2.0, bpFill(bpBox(P - head - vec2(0.012, 0.005), vec2(0.022, 0.009), 0.003), aa));
    col += floodC * (bpGlow(P, head, 0.008) * 1.2 + bpGlow(P, head, 0.06) * 0.25) * flood;
    col += bpPin(floodC, P - head, pxw * 2.2) * flood;
    if (!low) {
      // the cone: brighter near the head, widening to the ground
      vec2 d = P - head;
      float down = -d.y;
      if (down > 0.0) {
        float w = down * 0.45 + 0.01;
        float cx = (d.x + down * 0.42) / w;   // tilted toward the arm
        float cone = smoothstep(1.0, 0.2, abs(cx)) * exp(-down * 2.2) * smoothstep(0.0, 0.03, down);
        col += floodC * cone * flood * (0.06 + 0.12 * night) * (1.0 + mist * 0.8 + snow * 0.6);
      }
    }
    // motes: crisp one-pixel specks of golden dust drifting through the light (in the storm, streaming past)
    // only where a mote can be: under the head in the light, or the storm's band across the apron
    bool moteZone = storm > 0.5 ? (P.y > 0.08 && P.y < 0.47) : (P.x > head.x - 0.16 && P.x < head.x + 0.1 && P.y > head.y - 0.27 && P.y < head.y + 0.03);
    int nm = !moteZone ? 0 : low ? 8 : 20;
    vec3 moteC = bpLin(vec3(1.0, 0.86, 0.55));
    for (int i = 0; i < 20; i++) {
      if (i >= nm) break;
      float fi = float(i);
      float a = tm * (0.25 + hash11(fi) * 0.35) + fi * 2.4;
      vec2 mp = head + vec2(cos(a) * (0.03 + 0.07 * hash11(fi + 3.0)) - 0.03, -0.02 - fract(hash11(fi + 7.0) + tm * 0.01 * (0.5 + hash11(fi))) * 0.22);
      // the storm carries them across the apron instead
      vec2 sp = vec2(fract(hash11(fi + 11.0) - tm * (0.09 + 0.06 * hash11(fi + 2.0))) * 2.4 - 1.2, 0.12 + 0.3 * hash11(fi + 5.0) + 0.02 * sin(tm * 3.0 + fi));
      mp = mix(mp, sp, step(0.5, storm));
      float lit = max(flood * night * bpGlow(mp, head + vec2(-0.05, -0.1), 0.16), storm * 0.9) + day * 0.35;
      float d = length(P - mp);
      col += moteC * aaFill(d - pxw * 0.5, pxw) * 1.4 * lit;
    }
  }

  // =====================================================================
  // SNOW falling (rain, up here) and the cold
  // =====================================================================
  if (snow > 0.5) {
    int layers = low ? 1 : 3;
    for (int l = 0; l < 3; l++) {
      if (l >= layers) break;
      float fl = float(l);
      float sc = 22.0 + fl * 14.0;
      vec2 q = P * sc + vec2(sin(tm * 0.3 + fl) * 1.5, tm * (1.2 - fl * 0.25));
      vec2 id = floor(q);
      vec2 f = fract(q) - 0.5;
      float h = hash21(id + fl * 17.0);
      vec2 o = vec2(hash21(id + 3.1) - 0.5, hash21(id + 7.7) - 0.5) * 0.6;
      float flake = smoothstep(0.12 - fl * 0.025, 0.0, length(f - o)) * step(0.5, h);
      // brighter in the floodlight's cone
      float inCone = smoothstep(0.35, 0.0, length((P - vec2(0.28, 0.3)) * vec2(1.0, 0.8)));
      col += vec3(0.95, 0.96, 1.0) * flake * (0.35 + 0.5 * day + inCone * 1.2 * flood) * (0.6 + fl * 0.2);
    }
  }

  // =====================================================================
  // THE DUST STORM over everything: a swirling ochre-amber wash, brushstroke ribbons of blown sand across the
  // road, and the booth's window and the arm's lamp still glowing warm through it
  // =====================================================================
  if (storm > 0.0) {
    float sw = bpFbm(vec2(P.x * 3.0 + t * 0.22, P.y * 5.0 + sin(P.x * 2.0 + t * 0.3) * 0.4));
    vec3 amber = mix(dustC, bpLin(vec3(0.92, 0.62, 0.34)), 0.35 + 0.3 * sw);
    // thicker low down and toward the pass, thinner up in the sky
    float thick = storm * (0.2 + 0.24 * stormPeak) * (0.7 + 0.5 * sw) * mix(1.0, 0.6, smoothstep(0.35, 0.9, P.y));
    col = mix(col, amber, clamp(thick, 0.0, 0.6));
    // gusts: broad, curved brushstrokes of ochre-gold sand swept across the pass and the apron from the right,
    // each one rising on a slant, its bristles dragging streaks along it and its ends tapering dry
    vec3 gustC = mix(dustC, bpLin(vec3(0.97, 0.8, 0.5)), 0.55) * (0.8 + 0.3 * day + 0.2 * lamps);
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float spd = 0.035 + 0.012 * hash11(fi + 1.3);
      float head = 1.6 - fract(t * spd * (0.4 + 0.6 * motion) + hash11(fi * 2.7)) * 3.6; // drifts right to left
      float len = 0.7 + 0.5 * hash11(fi + 4.1);
      float along = (P.x - head) / len;                     // 0 at the stroke's head .. 1 at its tail
      if (along < -0.05 || along > 1.05) continue;
      float base = 0.08 + fi * 0.085 + 0.03 * hash11(fi + 6.0);
      // the stroke's spine: a slant up to the left, bowed, with a slow wave as the gust breathes
      float yc = base + (P.x - head) * 0.16 + 0.05 * sin(along * 3.1) + 0.012 * sin(P.x * 3.0 + t * 0.4 + fi);
      float w = (0.024 + 0.034 * hash11(fi + 8.0)) * (0.55 + 0.45 * sin(clamp(along, 0.0, 1.0) * 3.1416));
      float across = (P.y - yc) / w;
      float body = smoothstep(1.0, 0.55, abs(across + 0.25 * (noise(vec2(P.x * 6.0, fi)) - 0.5)));
      // bristle streaks along the stroke, and the dry break-up toward its tail
      float bristle = 0.55 + 0.45 * noise(vec2(along * 6.0 + fi * 3.0, across * 7.0 + fi));
      float dry = smoothstep(1.05, 0.55, along + 0.3 * (noise(vec2(P.x * 14.0, P.y * 40.0) + fi) - 0.5)) * smoothstep(-0.05, 0.08, along);
      float g = body * bristle * dry;
      col = mix(col, gustC * (0.9 + 0.2 * bristle), clamp(g, 0.0, 1.0) * 0.5 * (0.3 * storm + 0.7 * stormPeak));
    }
    // the warm lights glow through
    col += warm * (bpGlow(P, vec2(-0.43, 0.29), 0.08) * 0.22 * boothLit + bpGlow(P, vec2(-0.24, 0.248) + vec2(0.5, 0.0), 0.05) * 0.12) * storm;
    col += bpPin(warm, P - vec2(-0.43, 0.29), pxw * 6.0) * 0.12 * storm * boothLit;
  }

  // =====================================================================
  // THE PAPER: cold-press tooth and cotton fibres, fixed to the screen like the sheet under the paint
  // =====================================================================
  {
    float tooth = noise(px * 0.42) * 0.62 + noise(px * 1.1 + 17.0) * 0.38;     // two octaves
    float paper = 0.925 + 0.14 * tooth;                                          // 0.925 .. 1.065
    // the tooth in relief, lit from the upper left: each little hill of cotton has a bright and a shadow side
    float relief = clamp((dFdy(tooth) - dFdx(tooth)) * 2.5, -1.0, 1.0);
    paper *= 1.0 + 0.05 * relief;
    // fibres: a few long, faint horizontal and diagonal hairs in the rag
    float fh = smoothstep(0.93, 1.0, noise(vec2(px.x * 0.018, px.y * 0.55)));
    vec2 dg = rot2(0.6) * px;
    float fd = smoothstep(0.95, 1.0, noise(vec2(dg.x * 0.02, dg.y * 0.5) + 9.0));
    paper *= 1.0 - 0.035 * fh - 0.025 * fd;
    // the paper shows most where the wash is thin and light; in the deep washes the pigment granulates
    float lum = dot(col, vec3(0.3, 0.5, 0.2));
    col *= mix(1.0, paper, 0.55 + 0.45 * smoothstep(0.02, 0.4, lum));
    float gran = smoothstep(0.45, 0.95, noise(px * 0.7 + 31.0)) * (1.0 - smoothstep(0.03, 0.35, lum));
    col *= 1.0 - 0.1 * gran;
  }
  return col;
}
`;
