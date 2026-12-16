/**
 * Marks shared by several worlds (V4V-05 / V4V-22): the sixteen-segment marker hand of Packout Day's box
 * labels (also on the boxes that drift through space) and the DipLoFi device (Visa Window's mug, and the mug
 * in space). Kept apart from the worlds so each world's shader module can load on its own.
 */

// Stroke names: a1 a2 top, b c right, d2 d1 bottom, e f left, g1 g2 middle,
// h i j upper diagonals / centre, k l m lower diagonals / centre.
// n o p q r: rounded bowls for D and B (bits 16-20).
export const SEG = ['a1', 'a2', 'b', 'c', 'd2', 'd1', 'e', 'f', 'g1', 'g2', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r'];
export const GLYPHS: Record<string, string> = {
  '0': 'a1 a2 b c d1 d2 e f',
  '1': 'b c',
  '2': 'a1 a2 b g1 g2 e d1 d2',
  '3': 'a1 a2 b c d1 d2 g2',
  '4': 'b c f g1 g2',
  '5': 'a1 a2 f g1 g2 c d1 d2',
  '6': 'a1 a2 f e d1 d2 c g1 g2',
  '7': 'a1 a2 b c',
  '8': 'a1 a2 b c d1 d2 e f g1 g2',
  '9': 'a1 a2 b c d1 d2 f g1 g2',
  A: 'a1 a2 b c e f g1 g2',
  B: 'e f a1 d1 g1 n q r p',
  C: 'a1 a2 d1 d2 e f',
  D: 'e f a1 d1 n o p',
  E: 'a1 a2 d1 d2 e f g1',
  F: 'a1 a2 e f g1',
  G: 'a1 a2 c d1 d2 e f g2',
  H: 'b c e f g1 g2',
  I: 'a1 a2 d1 d2 i l',
  K: 'e f g1 j m',
  L: 'd1 d2 e f',
  M: 'b c e f h j',
  N: 'b c e f h m',
  O: 'a1 a2 b c d1 d2 e f',
  P: 'a1 a2 b e f g1 g2',
  R: 'a1 a2 b e f g1 g2 m',
  S: 'a1 a2 c d1 d2 f g1 g2',
  T: 'a1 a2 i l',
  U: 'b c d1 d2 e f',
  X: 'h j k m',
  W: 'b c e f k m',
  Y: 'h j l',
};
/** A character's stroke mask for the marker hand. */
export const markMask = (ch: string): number =>
  (GLYPHS[ch] ?? '').split(' ').filter(Boolean).reduce((m, s) => m | (1 << SEG.indexOf(s)), 0);

/** The marker hand in GLSL: stroke ends, and the distance to a glyph given its stroke mask (needs sdSeg2). */
export const MARKER_GLSL = `
const vec2 MK_SA[21] = vec2[21](vec2(0.0, 2.0), vec2(0.5, 2.0), vec2(1.0, 2.0), vec2(1.0, 1.0), vec2(1.0, 0.0), vec2(0.5, 0.0), vec2(0.0, 0.0), vec2(0.0, 1.0),
  vec2(0.0, 1.0), vec2(0.5, 1.0), vec2(0.0, 2.0), vec2(0.5, 2.0), vec2(1.0, 2.0), vec2(0.5, 1.0), vec2(0.5, 1.0), vec2(0.5, 1.0),
  vec2(0.5, 2.0), vec2(1.0, 1.5), vec2(1.0, 0.5), vec2(1.0, 1.5), vec2(0.5, 1.0));
const vec2 MK_SB[21] = vec2[21](vec2(0.5, 2.0), vec2(1.0, 2.0), vec2(1.0, 1.0), vec2(1.0, 0.0), vec2(0.5, 0.0), vec2(0.0, 0.0), vec2(0.0, 1.0), vec2(0.0, 2.0),
  vec2(0.5, 1.0), vec2(1.0, 1.0), vec2(0.5, 1.0), vec2(0.5, 1.0), vec2(0.5, 1.0), vec2(0.0, 0.0), vec2(0.5, 0.0), vec2(1.0, 0.0),
  vec2(1.0, 1.5), vec2(1.0, 0.5), vec2(0.5, 0.0), vec2(0.5, 1.0), vec2(1.0, 0.5));
float mkGlyph(vec2 p, int m) {
  float d = 9.0;
  for (int k = 0; k < 10; k++) { // no glyph has more than ten strokes
    if (m == 0) break;
    int i = int(log2(float(m & -m)) + 0.5); // lowest set stroke (GLSL ES 3.00 has no findLSB)
    m &= m - 1;
    d = min(d, sdSeg2(p, MK_SA[i], MK_SB[i]));
  }
  return d;
}
`;

/** The DipLoFi device in GLSL, shared with the mug that drifts through space (spaceDrift.ts). */
export const VW_MARK = `
// The DipLoFi device, as on the Diplomatic Passport's cover (passportView.ts, device() and WAVE):
// a globe (outline, one meridian, two parallels) with a sound wave through it in place of the equator.
// q in units of the globe's radius / 0.9; the SVG's 120-unit box maps at 0.9 / 44 per unit, y flipped.
float vwWaveY(float x) { // SVG units, y up
  float env = 1.6 + 15.0 * exp(-(x / 17.0) * (x / 17.0));
  return env * sin(6.2831853 * x / 8.6);
}
float vwMark(vec2 q) {
  const float S = 0.9 / 44.0;
  const float W = 0.05;                                    // half a stroke, a little bolder than the cover's for small sizes
  vec2 u = q / S;                                          // SVG units around the centre, y up
  float d = abs(length(u) - 44.0);
  // the meridian: an ellipse 19 x 44 (distance by its gradient)
  vec2 e = vec2(19.0, 44.0);
  float k = length(u / e);
  d = min(d, abs(k - 1.0) * k / max(length(u / (e * e)), 1e-4));
  // two parallels
  d = min(d, length(vec2(max(abs(u.x) - 38.1, 0.0), abs(u.y) - 22.0)));
  // the wave, capped at its two ends
  float x = clamp(u.x, -56.0, 56.0);
  float env = 1.6 + 15.0 * exp(-(x / 17.0) * (x / 17.0));
  float denv = -2.0 * x / (17.0 * 17.0) * 15.0 * exp(-(x / 17.0) * (x / 17.0));
  float w = 6.2831853 / 8.6;
  float slope = denv * sin(w * x) + env * w * cos(w * x);
  float dw = abs(u.x) > 56.0 ? length(u - vec2(x, vwWaveY(x))) : abs(u.y - vwWaveY(x)) / sqrt(1.0 + slope * slope);
  d = min(d, dw);
  return d * S - W;
}
`;

