/**
 * The Border Post (Desert Acoustic, v6): a remote crossing where the desert climbs into mountains. A
 * booth with one lit window, a striped barrier arm, two flags, a floodlight full of moths, and a
 * switchback road that brings everything down from the pass, far to near.
 *
 * Its own palette for each time of day: a cold clear morning at dawn, warm late sun at golden, pink
 * alpenglow on the peaks at twilight, and a starlit night under the floodlight at midnight. Weather:
 * rain falls as snow up here (the road closes), mist sits in the pass, starlight clears the sky.
 *
 * Encounters (borderPost.ts on the CPU) are choreographed here from u_bpE: a truck through the arm
 * (papers, please), both flags lowered together at dusk, a consular case (a stranded traveller and the
 * consulate's duty officer), and two travellers on mules coming down from the pass with a treaty.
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
uniform vec4 u_bpE; // encounter: kind (0 none, 1 papers, 2 flags, 3 consular, 4 travellers, 5 dust storm), seconds in, seed, length (s)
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

// A standing figure: feet at f, height h. sway: a walking bob.
float bpFigure(vec2 p, vec2 f, float h, float walk) {
  vec2 q = (p - f) / h;
  float head = length(q - vec2(0.0, 0.88)) - 0.09;
  float body = bpBox(q - vec2(0.0, 0.57), vec2(0.13, 0.22), 0.07);
  float ph = sin(walk) * 0.07;
  float l1 = sdSeg2(q, vec2(-0.05, 0.36), vec2(-0.05 + ph, 0.0)) - 0.045;
  float l2 = sdSeg2(q, vec2(0.05, 0.36), vec2(0.05 - ph, 0.0)) - 0.045;
  return min(min(head, body), min(l1, l2)) * h;
}
// A mule with its rider, facing the camera's left; feet at f, height h (to the rider's head).
float bpMule(vec2 p, vec2 f, float h, float walk) {
  vec2 q = (p - f) / h;
  float body = bpBox(q - vec2(0.0, 0.42), vec2(0.34, 0.1), 0.09);
  float neck = sdSeg2(q, vec2(-0.3, 0.46), vec2(-0.44, 0.6)) - 0.05;
  float head = bpBox(q - vec2(-0.5, 0.6), vec2(0.07, 0.04), 0.03);
  float ph = sin(walk) * 0.06;
  float legs = min(min(sdSeg2(q, vec2(-0.24, 0.36), vec2(-0.24 + ph, 0.0)), sdSeg2(q, vec2(-0.16, 0.36), vec2(-0.16 - ph, 0.0))),
                   min(sdSeg2(q, vec2(0.2, 0.36), vec2(0.2 - ph, 0.0)), sdSeg2(q, vec2(0.28, 0.36), vec2(0.28 + ph, 0.0)))) - 0.03;
  float rider = min(bpBox(q - vec2(0.0, 0.66), vec2(0.07, 0.14), 0.05), length(q - vec2(0.0, 0.88)) - 0.075);
  float hat = bpBox(q - vec2(0.0, 0.95), vec2(0.13, 0.015), 0.01);
  return min(min(min(body, neck), min(head, legs)), min(rider, hat)) * h;
}
float bpGlow(vec2 p, vec2 c, float r) { vec2 d = p - c; return exp(-dot(d, d) / (r * r)); }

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
  float storm = kind > 4.5 ? smoothstep(0.0, 20.0, et) * (1.0 - smoothstep(65.0, 85.0, et)) : 0.0;
  float stormPeak = kind > 4.5 ? smoothstep(14.0, 22.0, et) * (1.0 - smoothstep(62.0, 72.0, et)) : 0.0;
  float night = u_bpW.w + u_bpW.z * 0.45;
  float day = u_bpW.x + u_bpW.y;
  float lamps = clamp(u_bpW.w + u_bpW.z * 0.85 + u_bpW.x * 0.35, 0.0, 1.0); // floodlight and windows
  float glowK = u_bpW.z;                                                       // alpenglow
  // Phones: the view widens (the whole post stays in frame, more sky above) and sits a little higher, clear of
  // the player dock. In portrait (asp < 0.8) the flagpoles also stand closer in (see flagX), so the booth, the
  // arm, both flags and the floodlight mast fit from 390 px wide: the view spans about x -0.56 .. 0.76.
  float land = smoothstep(0.6, 1.3, asp);
  float port = 1.0 - smoothstep(0.7, 0.85, asp);
  float zoom = clamp(mix(1.05, 1.32, port) / asp, 1.0, 2.9);
  P = vec2(P.x * zoom + mix(-0.1, 0.1, port) * (1.0 - land), (P.y - mix(0.25, 0.205, port) * (1.0 - land)) * zoom);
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
  vec2 moonP = vec2(0.55, 0.86);

  vec3 col;
  // =====================================================================
  // SKY
  // =====================================================================
  float s = clamp((P.y - 0.45) / 0.55, 0.0, 1.0);
  col = mix(skyHor, skyMid, smoothstep(0.0, 0.35, s));
  col = mix(col, skyTop, smoothstep(0.3, 1.0, s));
  // the sky laid in one wet wash: soft blooms where the pigment settled, a little warmer and cooler in turn
  {
    float bloom = bpFbm(P * vec2(1.6, 3.2) + vec2(eseed * 0.0, 4.0));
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
    float md = length(P - moonP);
    col += vec3(0.85, 0.88, 1.0) * (exp(-md * 18.0) * 0.25) * u_bpW.w;
    col = mix(col, vec3(1.05, 1.02, 0.95), bpFill(md - 0.026, aa) * u_bpW.w);
    // the sun's glow behind the western ranges
    col += bpLin(vec3(1.0, 0.7, 0.45)) * exp(-length(P - sunP) * 3.5) * (u_bpW.y * 0.5 + u_bpW.z * 0.4);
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
    g = mix(g, mix(snowSh, snowLit, 0.4) * (0.3 + 0.7 * day), snow * (0.85 - road * 0.35));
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
  float flood = lamps * flick;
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
  float guardOut = 0.0;            // 1: out on the apron (else in the booth window)
  float guardWalk = 0.0;
  float stampFlash = 0.0;
  float flagDown = 1.0 - u_bpS.w;   // 0 up, 1 down (the CPU's), the ceremony animates it
  float truckOn = 0.0; vec2 truckC = vec2(0.08, 0.215); float truckS = 1.0;
  float roadLamp = -1.0;           // a lamp coming down the road (consular traveller, mules), s 0..1
  float muleOn = 0.0; vec2 muleC = vec2(0.05, 0.215); float muleS = 1.0;
  float walkerOn = 0.0; vec2 walkerF = vec2(0.0);
  float suvOn = 0.0; vec2 suvC = vec2(0.0); float suvS = 1.0; float suvAway = 1.0;
  float phone = 0.0;
  if (kind > 0.5 && kind < 1.5) {
    // papers, please: a truck from the pass
    float s1 = clamp(et / 18.0, 0.0, 1.0);
    roadLamp = et < 18.0 ? s1 : -1.0;
    float app = smoothstep(18.0, 25.0, et);
    float go = smoothstep(46.0, 53.0, et);
    truckOn = step(18.0, et) * (1.0 - step(53.0, et));
    truckS = mix(mix(0.3, 1.0, app), 3.2, go * go);
    truckC = mix(mix(vec2(0.0, 0.33), vec2(0.08, 0.215), app), vec2(-0.2, -0.35), go * go);
    float o = smoothstep(25.0, 30.0, et) * (1.0 - smoothstep(36.0, 41.0, et));
    guardOut = step(25.0, et) * (1.0 - step(41.0, et));
    guardF = vec2(mix(-0.33, 0.0, o), 0.185);
    guardWalk = (et > 25.0 && et < 30.0) || (et > 36.0 && et < 41.0) ? et * 7.0 : 0.0;
    stampFlash = bpGlow(vec2(et), vec2(42.0), 0.35);
    arm = smoothstep(42.5, 46.0, et) * (1.0 - smoothstep(52.0, 55.5, et));
  } else if (kind > 1.5 && kind < 2.5) {
    // both flags lowered together at dusk
    flagDown = max(flagDown, smoothstep(9.0, 29.0, et));
    guardOut = step(1.0, et) * (1.0 - step(38.0, et));
    float o = smoothstep(1.0, 8.0, et) * (1.0 - smoothstep(30.0, 37.0, et));
    guardF = vec2(mix(-0.33, -0.66, o), 0.17);
    guardWalk = (et > 1.0 && et < 8.0) || (et > 30.0 && et < 37.0) ? et * 7.0 : 0.0;
  } else if (kind > 2.5 && kind < 3.5) {
    // the consular case: a traveller on foot, then the duty officer's 4x4 from our side
    roadLamp = et < 24.0 ? clamp(et / 24.0, 0.0, 1.0) : -1.0;
    walkerOn = step(24.0, et) * (1.0 - step(88.0, et));
    float w1 = smoothstep(24.0, 34.0, et);
    float w2 = smoothstep(80.0, 86.0, et);
    walkerF = mix(mix(vec2(0.0, 0.3), vec2(-0.25, 0.19), w1), vec2(0.3, 0.12), w2);
    arm = smoothstep(26.0, 28.0, et) * (1.0 - smoothstep(31.0, 33.0, et));
    phone = step(36.0, et) * (1.0 - step(62.0, et));
    float a1 = smoothstep(58.0, 72.0, et);
    float a2 = smoothstep(88.0, 100.0, et);
    suvOn = step(58.0, et) * (1.0 - step(100.0, et));
    suvAway = et < 86.0 ? 1.0 : 0.0;
    suvS = mix(mix(2.4, 1.0, a1), 2.6, a2);
    suvC = mix(mix(vec2(0.95, -0.15), vec2(0.32, 0.125), a1), vec2(1.0, -0.2), a2);
  } else if (kind > 3.5 && kind < 4.5) {
    // two travellers from the pass, with a treaty
    roadLamp = et < 30.0 ? clamp(et / 30.0, 0.0, 1.0) : -1.0;
    float app = smoothstep(30.0, 40.0, et);
    float go = smoothstep(58.0, 74.0, et);
    muleOn = step(30.0, et) * (1.0 - step(74.0, et));
    muleS = mix(mix(0.3, 1.0, app), 2.8, go * go);
    muleC = mix(mix(vec2(0.0, 0.33), vec2(0.06, 0.215), app), vec2(-0.75, -0.2), go);
    float o = smoothstep(40.0, 46.0, et) * (1.0 - smoothstep(60.0, 66.0, et));
    guardOut = step(40.0, et) * (1.0 - step(66.0, et));
    guardF = vec2(mix(-0.33, -0.04, o), 0.185);
    guardWalk = (et > 40.0 && et < 46.0) || (et > 60.0 && et < 66.0) ? et * 7.0 : 0.0;
    stampFlash = bpGlow(vec2(et), vec2(52.0), 0.6) * 0.6; // the old seal catches the lamp
    arm = smoothstep(55.0, 58.0, et) * (1.0 - smoothstep(76.0, 80.0, et));
  }
  // the dust storm: the arm stays down, a ROAD CLOSED board hung on it from the roll-in until the air clears
  float closedBoard = snow;
  if (kind > 4.5) closedBoard = max(closedBoard, smoothstep(12.0, 16.0, et) * (1.0 - smoothstep(68.0, 74.0, et)));
  // lamps coming down the road
  if (roadLamp >= 0.0) {
    vec3 rp3 = bpRoadAt(roadLamp);
    vec2 rp = rp3.xy;
    float sz = 0.0012 + roadLamp * 0.003;
    if (kind < 1.5) lightsAdd += vec3(1.0, 0.96, 0.85) * (bpGlow(P, rp + vec2(-sz, 0.0), sz) + bpGlow(P, rp + vec2(sz, 0.0), sz) + bpGlow(P, rp, sz * 6.0) * 0.12) * 2.0 * max(lamps, 0.4) * rp3.z;
    else lightsAdd += warm * (bpGlow(P, rp, sz * 0.9) * 1.4 + (kind > 3.5 ? bpGlow(P, rp + vec2(sz * 2.5, 0.0), sz * 0.9) * 1.4 : 0.0)) * max(lamps, 0.5) * rp3.z;
  }
  col += lightsAdd;

  // =====================================================================
  // THE FLAGS (made-up designs): left, teal over sand with a sand disc; right, maroon with a sand hoist
  // =====================================================================
  float whip = stormPeak;
  for (int k = 0; k < 2; k++) {
    // in portrait the poles stand closer in, so both flags stay on a phone's screen
    float px = k == 0 ? mix(-0.72, -0.54, port) : mix(0.62, 0.58, port);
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

  // =====================================================================
  // THE BOOTH, the sandbags, the barrier and the floodlight
  // =====================================================================
  float boothLit = mix(0.35, 1.0, lamps);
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
    vec3 wcol = mix(bpLin(vec3(0.5, 0.56, 0.62)) * (0.5 + day * 0.6), warm * (0.9 + phone * 0.25 * sin(t * 6.0)), boothLit);
    wcol += vec3(1.2, 1.1, 0.9) * stampFlash;
    // mullions and the guard inside when not out on the apron
    float mull = min(abs(P.x - wc.x), abs(P.y - wc.y - 0.004)) - 0.0015;
    float inside = bpFigure(P, vec2(wc.x - 0.022, wc.y - 0.033), 0.058, 0.0);
    float desk = bpBox(P - vec2(wc.x + 0.02, wc.y - 0.022), vec2(0.018, 0.006), 0.001);
    vec3 wv = wcol;
    wv = mix(wv, wcol * 0.25, bpFill(inside, aa) * (1.0 - guardOut));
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
      col += warm * under * 0.22 * lamps;
      col += bpPin(warm, P - vec2(wc.x, 0.3305), pxw * 1.6) * 0.5 * lamps;
    }
    // the door
    col = mix(col, concrete * 0.45, bpFill(bpBox(P - vec2(-0.335, 0.235), vec2(0.018, 0.05), 0.001), aa));
  }
  // reflector posts down both sides of the road, catching the lamps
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
  // the booth's porch lamp and radio mast
  {
    vec2 pl = vec2(-0.335, 0.297);
    col = mix(col, darkC * 1.5, bpFill(bpBox(P - pl, vec2(0.006, 0.003), 0.001), aa));
    col += warm * (bpGlow(P, pl - vec2(0.0, 0.004), 0.004) * 1.5 + bpGlow(P, pl - vec2(0.0, 0.02), 0.025) * 0.05) * lamps;
    float mast = bpBox(P - vec2(-0.47, 0.41), vec2(0.0011, 0.04), 0.0);
    float rung = abs(fract((P.y - 0.37) * 120.0) - 0.5) < 0.12 ? bpBox(P - vec2(-0.47, 0.41), vec2(0.003, 0.04), 0.0) : 1e3;
    col = mix(col, darkC * (1.0 + day * 1.4), bpFill(min(mast, rung), aa));
    float blink = step(0.85, fract(t * 0.5 * motion + 0.1));
    // the aviation beacon on the roof antenna: a red pinpoint
    col += bpPin(vec3(1.0, 0.12, 0.06), P - vec2(-0.47, 0.452), pxw * 1.5) * (0.35 + 0.9 * blink) * max(lamps, 0.3);
    col += bpPin(warm, P - (pl - vec2(0.0, 0.004)), pxw * 1.5) * 0.7 * lamps;
  }
  // the fire barrel when snow has closed the road
  if (snow > 0.5) {
    vec2 fb = vec2(-0.2, 0.16);
    col = mix(col, darkC * 1.6, bpFill(bpBox(P - fb, vec2(0.014, 0.02), 0.002), aa));
    float fl = 0.8 + 0.2 * sin(t * 11.0) * sin(t * 4.3) * motion;
    col += bpLin(vec3(1.0, 0.6, 0.3)) * (bpGlow(P, fb + vec2(0.0, 0.03), 0.016) * 1.4 + bpGlow(P, fb + vec2(0.0, 0.02), 0.06) * 0.18) * fl;
    col = mix(col, darkC, bpFill(bpFigure(P, vec2(-0.245, 0.15), 0.07, 0.0), aa));
    col = mix(col, darkC, bpFill(bpFigure(P, vec2(-0.155, 0.152), 0.068, 0.0), aa));
  }

  // the truck (papers, please), front-on behind the arm
  if (truckOn > 0.5) {
    col *= 1.0 - 0.4 * bpShadow(P, truckC + vec2(0.012, -0.024) * truckS, vec2(0.1, 0.012) * truckS);
    vec2 q = (P - truckC) / truckS;
    float cargo = bpBox(q - vec2(0.0, 0.105), vec2(0.075, 0.036), 0.003);
    float cab = bpBox(q - vec2(0.0, 0.045), vec2(0.064, 0.04), 0.006);
    float wind = bpBox(q - vec2(0.0, 0.062), vec2(0.052, 0.016), 0.003);
    float bump = bpBox(q - vec2(0.0, 0.0), vec2(0.068, 0.008), 0.002);
    float wheels = min(bpBox(q - vec2(-0.05, -0.012), vec2(0.012, 0.014), 0.003), bpBox(q - vec2(0.05, -0.012), vec2(0.012, 0.014), 0.003));
    vec3 tc = bpLin(bpMix4(vec3(0.3, 0.32, 0.38), vec3(0.4, 0.38, 0.36), vec3(0.17, 0.17, 0.22), vec3(0.04, 0.04, 0.055)));
    col = mix(col, tc * 0.75, bpFill(cargo * truckS, aa));
    col = mix(col, tc, bpFill(cab * truckS, aa));
    col = mix(col, bpLin(vec3(0.4, 0.46, 0.55)) * (0.3 + 0.5 * day) + warm * 0.08 * lamps, bpFill(wind * truckS, aa));
    col = mix(col, darkC, bpFill(bpFigure(q, vec2(0.02, 0.046), 0.026, 0.0) * truckS, aa));
    // the grille
    float gr = abs(fract(q.x * 70.0) - 0.5) - 0.2;
    col = mix(col, darkC * 1.5, bpFill(max(bpBox(q - vec2(0.0, 0.026), vec2(0.03, 0.012), 0.001), gr / 70.0) * truckS, aa));
    col = mix(col, darkC * 1.2, bpFill(bump * truckS, aa));
    col = mix(col, darkC * 0.5, bpFill(wheels * truckS, aa));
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
  // the mules and their riders, a crate lashed between them
  if (muleOn > 0.5) {
    col *= 1.0 - 0.32 * bpShadow(P, muleC + vec2(0.015, -0.002) * muleS, vec2(0.13, 0.01) * muleS);
    float wk = tm * 5.0;
    float moving = (et < 40.0 || et > 58.0) ? 1.0 : 0.0;
    vec3 mc = darkC * (1.0 + day * 2.5);
    col = mix(col, mc, bpFill(bpMule(P, muleC + vec2(-0.06, 0.0) * muleS, 0.1 * muleS, wk * moving), aa));
    col = mix(col, mc * 1.2, bpFill(bpBox(P - muleC - vec2(0.01, 0.05) * muleS, vec2(0.028, 0.016) * muleS, 0.002), aa));
    col = mix(col, mc, bpFill(bpMule(P, muleC + vec2(0.08, 0.004) * muleS, 0.1 * muleS, wk * moving + 1.5), aa));
    col += warm * bpGlow(P, muleC + vec2(-0.115, 0.065) * muleS, 0.006 * muleS) * 1.6 * max(lamps, 0.5);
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
      float lift = kind > 4.5 ? smoothstep(66.0, 73.0, et) * 0.05 : 0.0;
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

  // the guard, out on the apron with a lamp
  if (guardOut > 0.5) {
    float d = bpFigure(P, guardF, 0.1, guardWalk);
    vec2 lamp = guardF + vec2(0.026, 0.046);
    col += warm * bpGlow(P, lamp, 0.03) * 0.1 * max(lamps, 0.45);
    col = mix(col, darkC * (1.0 + day * 2.0), bpFill(d, aa));
    col += warm * bpGlow(P, lamp, 0.0045) * 1.6 * max(lamps, 0.45);
  }
  // the traveller on foot, with a backpack
  if (walkerOn > 0.5) {
    bool moving = (et > 24.0 && et < 34.0) || (et > 80.0 && et < 86.0);
    float d = min(bpFigure(P, walkerF, 0.085, moving ? tm * 7.0 : 0.0), bpBox(P - walkerF - vec2(0.016, 0.055), vec2(0.011, 0.016), 0.004));
    col = mix(col, darkC * (1.0 + day * 2.0), bpFill(d, aa));
  }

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
