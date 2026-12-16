/**
 * The five "postcard" worlds:
 *   0 Embassy Window · 1 Tropical Coast · 2 Cascade Valley · 3 Neon Grid City · 4 Orbital Horizon
 *
 * v2 changes: palette comes from CPU-blended uniforms (continuous time of day),
 * horizontal features use an aspect-stable coordinate so ultrawide and portrait
 * screens add / remove scenery instead of stretching it, and the synthwave grid
 * scroll uses a wrapped phase so it stays sharp after a full working day.
 */
// Neon Grid City's airship sign: a 3 x 5 LED font (rows top first, bit = row * 3 + column).
const LED_FONT: Record<string, string[]> = {
  A: ['010', '101', '111', '101', '101'], C: ['011', '100', '100', '100', '011'], D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'], H: ['101', '101', '111', '101', '101'], I: ['111', '010', '010', '010', '111'],
  L: ['100', '100', '100', '100', '111'], M: ['101', '111', '111', '101', '101'], N: ['101', '111', '111', '111', '101'],
  O: ['111', '101', '101', '101', '111'], Q: ['010', '101', '101', '110', '011'], R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'], T: ['111', '010', '010', '010', '010'], U: ['101', '101', '101', '101', '111'],
  W: ['101', '101', '111', '111', '101'], '0': ['010', '101', '101', '101', '010'], '2': ['110', '001', '010', '100', '111'],
  '9': ['111', '101', '111', '001', '110'], ':': ['000', '010', '000', '010', '000'], '.': ['000', '000', '010', '000', '000'],
  ' ': ['000', '000', '000', '000', '000'],
};
const ledCodes = (msg: string): number[] => [...msg].map((ch) => (LED_FONT[ch] ?? LED_FONT[' ']).reduce((v, row, r) => v | [...row].reduce((w, b, c) => w | (b === '1' ? 1 << (r * 3 + c) : 0), 0), 0));
/** What the airship's sign scrolls: one notice a pass (drafts for the owner). Both the same length. */
const NEON_NOTICES = ['QUIET HOURS 22:00 . TUNE IN . ', 'WELCOME CODEL . WHEELS DOWN 0900 . '].map((m) => m.padEnd(36, ' '));
const NEON_MSG_LEN = 36;
const neonMsg = (i: number): string => `int[${NEON_MSG_LEN}](${ledCodes(NEON_NOTICES[i]).join(', ')})`;

export const POSTCARD_FN = ['renderStudyWindow', 'renderTropicalCoast', 'renderCascadeValley', 'renderNeonCity', 'renderOrbitalHorizon'];

export const POSTCARDS: string[] = [
  `
// Rain on the windowpane (lean single-pass, Low-Power friendly). p is aspect-correct (x scaled by the
// aspect), so drops stay round on any screen. Two parts, as real glass shows them: still beads that slowly
// form and dry, and a few drops that slide down in stops and starts and leave a broken line of tiny beads.
// No continuous tail: a round head on a thin wavy trail read as a tadpole.
float paneBeads(vec2 p, float t, float scale) {
  vec2 g = p * scale;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float r1 = hash21(id), r2 = hash21(id + 7.31);
  vec2 c = (vec2(r1, r2) - 0.5) * 0.55;
  float life = fract(t * 0.03 + r1 * 9.1);
  float fade = smoothstep(0.0, 0.3, life) * smoothstep(1.0, 0.75, life);
  float rad = 0.06 + 0.12 * r2 * r2;
  return smoothstep(rad, rad * 0.35, length(f - c)) * fade * step(0.45, r1);
}

float paneRunnel(vec2 p, float t, float scale) {
  // Tall cells: one column per cell, four cell-widths high.
  vec2 g = vec2(p.x * scale, p.y * scale * 0.25);
  vec2 id = floor(g);
  float rnd = hash21(id);
  if (rnd < 0.78) return 0.0;
  vec2 f = fract(g);
  // Stop and go: the drop waits, then slips a little, six times a pass.
  float s = (t * (0.035 + 0.035 * rnd) + rnd * 13.7) * 6.0;
  // The per-column offset keeps waiting drops from lining up in rows; the head stays clear of the cell edge.
  float prog = fract((floor(s) + smoothstep(0.55, 1.0, fract(s))) / 6.0 + rnd * 4.37);
  float headY = 0.93 - prog * 0.86;
  float xOff = 0.5 + 0.06 * sin(rnd * 31.0 + f.y * 2.5);
  // Head: a small bead, a touch taller than wide (in cell-width units; a cell is 4 widths high).
  vec2 dHead = vec2(f.x - xOff, (f.y - headY) * 4.0 * 0.85);
  float head = smoothstep(0.19, 0.08, length(dHead)) * 0.75 + smoothstep(0.07, 0.02, length(dHead - vec2(-0.05, 0.06))) * 0.5;
  // What it leaves behind: tiny beads at uneven spacing that thin out with distance, not a line.
  float along = (f.y - headY) * 4.0;                // cell widths above the head
  float q = along / 0.42;
  float n = floor(q);
  float keep = step(0.45, hash21(id + n * 1.73)) * step(0.5, along) * smoothstep(5.0, 1.0, along);
  float br = 0.05 + 0.06 * hash21(id + n * 3.1);
  vec2 dBead = vec2(f.x - xOff, (fract(q) - 0.5) * 0.42);
  float beads = smoothstep(br, br * 0.3, length(dBead)) * keep;
  return max(head, beads * 0.8);
}

vec3 renderStudyWindow(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate
  float night = u_sky.x;
  // a completed sprint (V4V-06): the rain eases off for a while, the desk lamp warms, a tram goes by below
  float sg = u_sprintGlow.x, ss = u_sprintGlow.y;
  float damp = clamp(u_rain, 0.0, 1.0) * (1.0 - 0.6 * sg);
  float hor = 0.34 + u_pointer.y * 0.018;

  // Atmospheric twilight / evening sky gradient
  vec3 col = mix(horizon, skyMid, smoothstep(hor - 0.05, hor + 0.30, uv.y));
  col = mix(col, skyTop, smoothstep(hor + 0.20, 0.98, uv.y));

  // Quiet starlight when night deepens
  if (night > 0.05 && uv.y > hor + 0.08) {
    float stars = starField(uv * vec2(asp, 1.0), 42.0, t * 0.65);
    col += vec3(0.95, 0.93, 0.88) * stars * smoothstep(hor + 0.10, 0.86, uv.y) * night * 0.55;
  }

  // Two-layer drifting evening cloud bank
  float cl1 = fbm(vec2(ax * 2.1 + t * 0.011, uv.y * 3.6));
  float cl2 = fbm(vec2(ax * 3.8 - t * 0.007 + 4.1, uv.y * 5.2 + 1.3));
  float clMask = smoothstep(0.46, 0.84, cl1 * 0.65 + cl2 * 0.35) * smoothstep(hor + 0.01, 0.86, uv.y);
  vec3 cloudTint = mix(horizon * 0.32 + vec3(0.05, 0.06, 0.09), sunCol * 0.38, 0.35 * (1.0 - night));
  col += cloudTint * clMask * 0.42;

  // Serene moon / dusk sun glow (calm arrangement warmth, never bass-pumping)
  vec2 moonPos = vec2(0.74 + u_pointer.x * 0.016, 0.74 + u_sky.y * 0.04);
  float md = length((uv - moonPos) * vec2(asp, 1.0));
  col += sunCol * exp(-md * 6.8) * (0.34 + u_intensity * 0.14);
  float disc = smoothstep(0.048, 0.043, md);
  col = mix(col, sunCol * 1.08, disc * 0.72);

  // ---- Layer 1: Distant capital skyline (spires, domes & misty roofs) ----
  float farX = (ax + u_pointer.x * 0.012 + 0.18) * 30.0;
  float bxFar = floor(farX);
  float fxFar = fract(farX);
  float rFar = hash11(bxFar * 1.73 + 3.1);
  float bhFar = hor + 0.045 + rFar * 0.145;
  // Occasional embassy dome or cathedral spire on distant skyline
  float domeFar = step(0.84, rFar) * sqrt(max(0.0, 1.0 - pow((fxFar - 0.5) * 2.5, 2.0))) * 0.036;
  float spireFar = step(0.73, rFar) * step(rFar, 0.80) * max(0.0, 1.0 - abs(fxFar - 0.5) * 7.5) * 0.058;
  float farTop = bhFar + domeFar + spireFar;
  if (uv.y < farTop && uv.y > hor - 0.04) {
    float haze = smoothstep(hor - 0.01, farTop + 0.05, uv.y);
    vec3 bCol = mix(mix(horizon, skyMid, 0.48) * 0.62, mix(skyTop, skyMid, 0.32) * 0.64, haze);
    // Tiny distant amber office/apartment lights
    vec2 wCell = fract(vec2(farX * 2.0, uv.y * 54.0));
    float wId = hash21(vec2(floor(farX * 2.0), floor(uv.y * 54.0)));
    if (wId > 0.76 && uv.y < bhFar - 0.012 && wCell.x > 0.28 && wCell.x < 0.72 && wCell.y > 0.30 && wCell.y < 0.72) {
      vec3 lit = mix(vec3(1.0, 0.82, 0.52), accent, 0.30);
      bCol += lit * (0.28 + 0.32 * night) * (0.92 + 0.08 * sin(t * 0.35 + wId * 19.0));
    }
    col = bCol;
  }

  // Soft city horizon mist separating distant skyline from the embassy avenue
  float mistBand = exp(-pow((uv.y - (hor + 0.025)) * 16.0, 2.0));
  col += mix(horizon, accent, 0.25) * mistBand * (0.14 + damp * 0.08);

  // ---- Layer 2: Mid-ground Haussmann / diplomatic row buildings ----
  float nearX = (ax + u_pointer.x * 0.026) * 12.5;
  float bxNear = floor(nearX);
  float fxNear = fract(nearX);
  float rNear = hash11(bxNear * 3.17 + 11.4);
  float rRoof = hash11(bxNear * 7.41 + 2.7);
  float eaveY = hor - 0.015 + rNear * 0.135;
  // Architectural rooflines: mansard trapezoid, classic gable, or parapet with chimneys
  float roofH = 0.0;
  if (rRoof < 0.45) {
    // Mansard roof
    roofH = 0.026 * smoothstep(0.04, 0.18, fxNear) * smoothstep(0.96, 0.82, fxNear);
  } else if (rRoof < 0.78) {
    // Stepped stone cornice + twin chimneys
    float chim1 = step(0.16, fxNear) * step(fxNear, 0.25) * 0.024;
    float chim2 = step(0.76, fxNear) * step(fxNear, 0.84) * 0.019;
    roofH = max(chim1, chim2);
  } else {
    // Low classical pediment / pitched gable
    roofH = max(0.0, 1.0 - abs(fxNear - 0.5) * 2.2) * 0.032;
  }
  float nearTop = eaveY + roofH;
  if (uv.y < nearTop && fxNear > 0.03 && fxNear < 0.97) {
    vec3 facade = mix(skyTop * 0.30, vec3(0.04, 0.05, 0.075), 0.55);
    // Subtle roof ridge highlight catching moonlight/sky
    float rim = smoothstep(0.005, 0.0, abs(uv.y - nearTop));
    facade += mix(skyMid, horizon, 0.4) * rim * 0.22;
    // Stone cornice band at eave line
    float cornice = smoothstep(0.004, 0.0, abs(uv.y - eaveY));
    facade += vec3(0.07, 0.075, 0.09) * cornice;

    // Multi-pane tall embassy windows (3 columns per building)
    vec2 wGrid = vec2((fxNear - 0.08) / 0.84 * 3.0, (uv.y - 0.085) * 22.0);
    vec2 wCell = floor(wGrid);
    vec2 wF = fract(wGrid);
    float wSeed = hash21(vec2(bxNear * 5.0 + wCell.x, wCell.y + 3.0));
    bool inFacade = fxNear > 0.10 && fxNear < 0.90 && uv.y < eaveY - 0.018 && uv.y > 0.09;
    bool inPane = wF.x > 0.20 && wF.x < 0.80 && wF.y > 0.16 && wF.y < 0.82;
    if (inFacade && inPane) {
      // Dark glass recess even for unlit rooms
      facade = mix(facade, skyMid * 0.16, 0.45);
      // Warm occupied rooms (~32% lit, steady lamp glow with soft curtains — zero bass flicker)
      if (wSeed > 0.68) {
        float warmHue = hash11(wSeed * 91.7);
        vec3 roomCol = mix(vec3(1.0, 0.79, 0.46), vec3(0.96, 0.88, 0.72), warmHue * 0.45);
        roomCol = mix(roomCol, accent, 0.16);
        // Subtle vertical gradient (brighter toward desk lamp at bottom) + cross sash bar
        float grad = 0.78 + 0.26 * (1.0 - wF.y);
        float sash = (1.0 - smoothstep(0.03, 0.06, abs(wF.x - 0.5))) + (1.0 - smoothstep(0.03, 0.06, abs(wF.y - 0.52)));
        float litAmt = (0.52 + 0.34 * night) * grad * (1.0 - clamp(sash, 0.0, 0.75));
        facade += roomCol * litAmt;
      }
    }
    col = facade;
  }

  // ---- Layer 3: Quiet avenue streetlamps, distant traffic & wet asphalt sheen ----
  float streetY = 0.105;
  if (uv.y < streetY) {
    float roadFade = smoothstep(streetY, 0.0, uv.y);
    vec3 road = mix(vec3(0.03, 0.035, 0.05), skyTop * 0.16, 0.4);
    col = mix(col, road, smoothstep(streetY, streetY - 0.025, uv.y));
    // Soft vertical puddle reflections of building lights when damp
    float refl = (0.28 + damp * 0.55) * (0.7 + 0.3 * sin(ax * 42.0 + sin(uv.y * 85.0 + t * 0.7)));
    col += mix(vec3(0.95, 0.72, 0.38), accent, 0.35) * exp(-abs(uv.y - 0.065) * 18.0) * refl * 0.22 * (0.45 + 0.55 * night);
    col *= 1.0 - roadFade * 0.22;
  }

  // Calm avenue streetlamps spaced along the boulevard
  float lampX = (ax + u_pointer.x * 0.032) * 5.2;
  float lFrac = fract(lampX) - 0.5;
  float lDist = length(vec2(lFrac * 0.32, (uv.y - 0.125) * 1.15));
  col += vec3(1.0, 0.80, 0.48) * exp(-lDist * 26.0) * (0.35 + 0.30 * night);
  col += vec3(1.0, 0.92, 0.74) * smoothstep(0.011, 0.004, lDist) * (0.45 + 0.45 * night);

  // Slow distant car headlights / red taillights gliding quietly along the boulevard
  float carA = fract(ax * 0.65 - t * 0.026 + 0.15) - 0.5;
  float carB = fract(ax * 0.52 + t * 0.021 + 0.62) - 0.5;
  float dCarA = length(vec2(carA * 1.5, (uv.y - 0.095) * 6.5));
  float dCarB = length(vec2(carB * 1.6, (uv.y - 0.088) * 6.5));
  col += vec3(1.0, 0.90, 0.72) * exp(-dCarA * 18.0) * (0.22 + 0.25 * night);
  col += vec3(0.95, 0.28, 0.24) * exp(-dCarB * 18.0) * (0.20 + 0.25 * night);
  if (sg > 0.001) {
    // the late tram: a lit carriage gliding along the avenue, left to right
    float tx = ax - (-0.25 + ss * 0.048);
    if (abs(tx) < 0.1 && uv.y > 0.068 && uv.y < 0.1) {
      float win = step(0.3, fract(tx * 70.0)) * step(uv.y, 0.093) * step(0.076, uv.y);
      vec3 body = vec3(0.05, 0.06, 0.08) + vec3(1.0, 0.82, 0.55) * win * (0.55 + 0.35 * night);
      col = mix(col, body, sg * smoothstep(0.1, 0.095, abs(tx)));
    }
    col += vec3(1.0, 0.8, 0.5) * exp(-abs(uv.y - 0.06) * 30.0) * exp(-tx * tx * 120.0) * 0.12 * sg; // its light on the wet road
  }

  // ---- Rain falling outside, beyond the glass (the room itself stays dry: the world is sheltered) ----
  if (damp > 0.10) {
    vec2 rq = vec2(uv.x * asp * 46.0 + uv.y * 3.0, uv.y * 3.2 + t * 2.6);
    vec2 rid = floor(rq);
    float rr = hash21(rid);
    vec2 rf = fract(rq);
    float streak = step(0.72, rr) * smoothstep(0.08, 0.0, abs(rf.x - 0.2 - 0.6 * hash11(rr * 17.0))) * smoothstep(0.0, 0.25, rf.y) * smoothstep(0.75, 0.3, rf.y);
    col += mix(horizon, vec3(0.75, 0.82, 0.95), 0.6) * streak * smoothstep(0.10, 0.5, damp) * (0.05 + 0.05 * night) * smoothstep(0.05, 0.2, uv.y);
  }

  // ---- Subtle windowpane rain droplets when Rain / Ambience moisture is active ----
  if (damp > 0.10) {
    vec2 pIso = vec2(uv.x * asp, uv.y);
    float beads = paneBeads(pIso + vec2(0.11, 0.0), t, 34.0) + paneBeads(pIso + vec2(0.47, 0.23), t, 55.0) * 0.6;
    float runs = paneRunnel(pIso + vec2(0.31, 0.0), t, 16.0);
    float droplets = clamp(beads * 0.7 + runs, 0.0, 1.0) * smoothstep(0.10, 0.45, damp);
    vec3 glassSpec = mix(horizon, vec3(1.0, 0.88, 0.68), 0.55);
    col += glassSpec * droplets * 0.24;
  }

  // ---- Interior Chancery Window Frame & Desk-Lamp Warmth ----
  // Soft warm desk-lamp reflection hugging the lower-left pane
  float lampDist = length(uv - vec2(0.07, 0.06));
  col += vec3(0.98, 0.70, 0.36) * exp(-lampDist * 3.1) * (0.14 + 0.06 * night) * (1.0 + 0.9 * sg);

  // Architectural mahogany/bronze window mullions & sill: solid wood (v4: was see-through at 58%), placed
  // in screen-height units from the centre so the panes keep their proportions on any screen shape.
  float mx = (uv.x - 0.5) * asp;
  float mLeft = smoothstep(0.0085, 0.003, abs(mx + 0.40));
  float mRight = smoothstep(0.0085, 0.003, abs(mx - 0.40));
  float mTransom = smoothstep(0.009, 0.0035, abs(uv.y - 0.80));
  float sill = smoothstep(0.056, 0.048, uv.y);
  float frameMask = clamp(mLeft + mRight + mTransom, 0.0, 1.0);
  // a faint bevel so the wood reads as wood, lit from the room side
  vec3 woodCol = vec3(0.034, 0.026, 0.026) + vec3(0.05, 0.03, 0.018) * smoothstep(0.006, 0.0, abs(abs(mx) - 0.397)) * step(abs(mx), 0.41);
  // Warm interior rim highlight along the sill edge and left mullion
  float sillEdge = smoothstep(0.005, 0.0, abs(uv.y - 0.052));
  col = mix(col, woodCol, frameMask);
  col = mix(col, vec3(0.034, 0.026, 0.026) * 0.85, sill);
  col += vec3(0.55, 0.38, 0.22) * sillEdge * (0.20 + 0.25 * exp(-uv.x * 2.2));

  return col;
}
`,
  `
// One palm frond: a drooping arc with feathered leaflets. p is relative to the crown, isotropic units.
float palmFrond(vec2 p, float ang, float len, float droop) {
  vec2 dir = vec2(cos(ang), sin(ang));
  float s = clamp(dot(p, dir) / len, 0.0, 1.0);
  vec2 c = dir * (len * s) - vec2(0.0, droop * s * s);
  // re-project once so the nearest point follows the bent rib
  vec2 tang = normalize(dir * len - vec2(0.0, 2.0 * droop * s));
  s = clamp(s + dot(p - c, tang) / len, 0.0, 1.0);
  c = dir * (len * s) - vec2(0.0, droop * s * s);
  tang = normalize(dir * len - vec2(0.0, 2.0 * droop * s));
  s = clamp(s + dot(p - c, tang) / len, 0.0, 1.0);
  c = dir * (len * s) - vec2(0.0, droop * s * s);
  float d = length(p - c);
  float rib = mix(0.0045, 0.0012, s) * (len / 0.24);
  float comb = 0.35 + 0.65 * abs(sin(s * 46.0 + ang * 3.0));
  float leaf = len * 0.15 * sin(3.14159 * pow(s, 0.8)) * comb * smoothstep(1.0, 0.9, s);
  // leaflets hang below the rib more than they stand above it
  float side = (p.y - c.y) < 0.0 ? 1.0 : 0.55;
  return smoothstep(rib + leaf * side + 0.0025, rib + leaf * side * 0.55, d) * step(s, 0.995);
}

// ---- Staffer on Duty: a strip of beach with a towel, the work laptop and the phone -------------
#define ocBox sdRBox2

// Everything is in isotropic units (1 = screen height), anchored to the right edge, and fades
// in with u_onCall. Light follows the sky, so it reads at noon, at golden hour and at night.
vec3 onCallBeach(vec3 col, vec2 P, float asp, float t, vec3 sunCol, vec3 horizon, vec3 accent) {
  float a = u_onCall;
  float day = clamp(dot(horizon + sunCol * 0.5, vec3(0.3, 0.5, 0.2)) * 1.35, 0.12, 1.0);
  float aaw = 1.5 / u_resolution.y;
  float k = clamp(asp / 1.6, 0.6, 1.0);   // prop scale: 1 on wide screens, smaller on phones
  float lift = mix(0.27, 0.10, smoothstep(0.7, 1.2, asp)) * k;   // clear of the dock (taller on phones)

  // Sand: a low dune across the bottom, a little higher on the right where the towel lies.
  float sandTop = 0.075 + (lift + 0.05 * k) * smoothstep(asp - 0.85 * k, asp - 0.25 * k, P.x) + 0.006 * sin(P.x * 7.0 + 1.3);
  float sand = smoothstep(sandTop + aaw, sandTop - aaw, P.y);
  vec3 sandCol = mix(vec3(0.80, 0.66, 0.47), sunCol, 0.22) * day;
  sandCol *= 0.88 + 0.12 * noise(P * vec2(180.0, 260.0));
  sandCol *= 0.8 + 0.2 * smoothstep(0.0, sandTop, P.y);
  // Wet edge with a slow wash of foam
  float wash = 0.004 + 0.004 * (0.5 + 0.5 * sin(t * 0.7 + P.x * 3.0));
  float wet = smoothstep(sandTop - wash - 0.012, sandTop - wash, P.y) * sand;
  sandCol = mix(sandCol, sandCol * 0.72, wet * 0.6);
  float foam = smoothstep(0.004, 0.0, abs(P.y - (sandTop + wash * 0.6))) * (0.6 + 0.4 * noise(vec2(P.x * 40.0 - t * 0.6, 2.0)));
  vec3 outCol = mix(col, sandCol, sand);
  outCol += vec3(0.9) * day * foam * 0.35 * (1.0 - sand);

  // The props are drawn in Q: measured from the right edge, lifted above the control dock and
  // scaled down on narrow screens, so on a phone they sit in the corner, clear of the palm.
  vec2 Q = vec2(P.x - asp, P.y - lift) / k;
  aaw /= k;

  // Towel, in gentle perspective (wider at the front), with stripes in the scene's accent colour.
  vec2 tc = vec2(-0.40, 0.055);
  vec2 tp = Q - tc;
  tp.x /= 1.0 + tp.y * -2.2;
  float towelD = ocBox(tp, vec2(0.25, 0.04), 0.006);
  float towel = smoothstep(aaw, -aaw, towelD);
  float stripe = step(0.5, fract(tp.x * 14.0));
  vec3 towelCol = mix(vec3(0.93, 0.90, 0.84), mix(accent, vec3(0.85, 0.35, 0.30), 0.35), stripe) * day;
  // Shadow under the towel edge
  outCol = mix(outCol, outCol * 0.7, smoothstep(0.02, 0.0, ocBox(tp + vec2(0.0, 0.006), vec2(0.25, 0.04), 0.006)) * (1.0 - towel) * 0.5);
  outCol = mix(outCol, towelCol, towel);

  // Laptop: a dark base on the towel and the lid tilted back, screen facing us.
  vec2 lc = vec2(-0.47, 0.068);
  float baseD = ocBox(Q - lc, vec2(0.075, 0.0055), 0.002);
  vec2 lidP = Q - (lc + vec2(0.0, 0.058));
  lidP.x -= (lidP.y) * 0.18;               // a little lean
  float lidD = ocBox(lidP, vec2(0.072, 0.052), 0.004);
  float screenD = ocBox(lidP, vec2(0.064, 0.044), 0.002);
  vec3 shell = vec3(0.16, 0.17, 0.19) * (0.5 + 0.5 * day);
  outCol = mix(outCol, outCol * 0.65, smoothstep(0.03, 0.0, ocBox(Q - lc - vec2(0.02, -0.01), vec2(0.085, 0.006), 0.004)) * 0.5);
  outCol = mix(outCol, shell * 1.15, smoothstep(aaw, -aaw, baseD));
  outCol = mix(outCol, shell, smoothstep(aaw, -aaw, lidD));
  // Screen: a calm document (header bar and a few lines), glow stronger as the light falls.
  vec2 sp = (lidP + vec2(0.064, 0.044)) / vec2(0.128, 0.088);   // 0..1 across the screen
  vec3 screenCol = vec3(0.80, 0.88, 0.97);
  float header = step(0.80, sp.y);
  float lines = step(0.5, fract(sp.y * 9.0)) * step(sp.y, 0.72) * step(0.12, sp.y)
              * step(0.08, sp.x) * step(sp.x, 0.30 + 0.62 * hash11(floor(sp.y * 9.0) + 3.0));
  screenCol = mix(screenCol, mix(accent, vec3(0.75, 0.62, 0.35), 0.4), header * 0.85);
  screenCol = mix(screenCol, vec3(0.45, 0.52, 0.62), lines * 0.55);
  float glow = 0.75 + 0.5 * (1.0 - day);
  outCol = mix(outCol, screenCol * glow, smoothstep(aaw, -aaw, screenD));
  outCol += screenCol * 0.10 * (1.0 - day) * exp(-max(lidD, 0.0) * 45.0 / k);

  // Phone, face up beside the laptop. Do Not Disturb is off: every few seconds it lights up.
  vec2 pc = vec2(-0.30, 0.050);
  vec2 pp = Q - pc;
  pp = vec2(pp.x * 0.94 + pp.y * 0.34, pp.y * 0.94 - pp.x * 0.34);   // turned a little
  float phoneD = ocBox(pp, vec2(0.016, 0.026), 0.005);
  float phoneScreenD = ocBox(pp, vec2(0.0125, 0.022), 0.003);
  float cycle = fract(t / 9.0);
  float ping = smoothstep(0.0, 0.03, cycle) * smoothstep(0.30, 0.18, cycle);
  vec3 phoneScreen = mix(vec3(0.03, 0.04, 0.06), vec3(0.55, 0.75, 0.95), ping * 0.85);
  // The notification banner across the top of the lit screen
  phoneScreen = mix(phoneScreen, vec3(0.95), ping * step(0.012, pp.y) * step(pp.y, 0.019) * step(abs(pp.x), 0.010));
  outCol = mix(outCol, vec3(0.06, 0.065, 0.075), smoothstep(aaw, -aaw, phoneD));
  outCol = mix(outCol, phoneScreen, smoothstep(aaw, -aaw, phoneScreenD));
  outCol += vec3(0.5, 0.7, 0.95) * ping * 0.12 * exp(-max(phoneD, 0.0) * 60.0);

  return mix(col, outCol, a);
}

vec3 renderTropicalCoast(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate (== uv.x at 16:9)
  float hor = 0.44 + u_pointer.y * 0.02;
  vec3 col = mix(horizon, skyMid, smoothstep(hor, hor + 0.28, uv.y));
  col = mix(col, skyTop, smoothstep(hor + 0.20, 0.98, uv.y));
  float night = u_sky.x;
  float moonUp = u_sky.w;

  // Night: stars over the bay (v4: midnight used to be the day scene, dimmed)
  if (night > 0.05 && uv.y > hor + 0.04) {
    float stars = starField(uv * vec2(asp, 1.0), 46.0, t);
    col += vec3(0.92, 0.94, 1.0) * stars * smoothstep(hor + 0.05, 0.7, uv.y) * night * 0.8;
  }

  // Sunlit tropical clouds
  float cl = fbm(vec2(ax * 2.4 + t * 0.022, (uv.y - hor) * 5.2));
  float clMask = smoothstep(0.46, 0.78, cl) * smoothstep(hor + 0.02, hor + 0.18, uv.y) * smoothstep(0.96, 0.65, uv.y);
  col = mix(col, mix(horizon, sunCol, 0.55), clMask * 0.52);

  // Glowing sun near horizon (calm steady disc with warm atmospheric glow)
  vec2 sunPos = vec2(0.5 + u_pointer.x * 0.03, hor + 0.09);
  vec2 aspectUv = vec2((uv.x - sunPos.x) * asp, uv.y - sunPos.y);
  float sd = length(aspectUv);
  // At night the disc is the moon: smaller, higher, cool, shaded with a soft terminator and seas
  float sunRadius = mix(0.088, 0.052, night);
  sunPos.y += night * 0.12;
  aspectUv = vec2((uv.x - sunPos.x) * asp, uv.y - sunPos.y);
  sd = length(aspectUv);
  vec3 moonCol = vec3(0.86, 0.9, 0.98);
  vec3 discCol = mix(sunCol, moonCol, night);
  col += mix(sunCol, vec3(0.5, 0.6, 0.8), night) * exp(-sd * mix(4.8, 9.0, night)) * mix(0.55 + u_intensity * 0.16, 0.32 * (0.5 + 0.5 * moonUp), night);
  if (uv.y >= hor) {
    vec2 mq = aspectUv / sunRadius;
    float seas = smoothstep(0.45, 0.7, noise(mq * 2.6 + 3.0)) * 0.22;
    float term = smoothstep(-0.55, 0.35, dot(mq, vec2(0.85, 0.3)) + 0.25);
    float limb = sqrt(max(0.0, 1.0 - dot(mq, mq)));
    float shade = mix(1.0, (0.35 + 0.65 * term) * (0.8 + 0.2 * limb) * (1.0 - seas), night);
    col = mix(col, discCol * 1.15 * shade, smoothstep(sunRadius + 0.004, sunRadius - 0.004, sd));
  }

  // Ocean below the horizon
  if (uv.y < hor) {
    float depth = max(0.002, hor - uv.y);
    vec3 deepSea = mix(skyTop * 0.65, vec3(0.03, 0.14, 0.20), 0.55);
    col = mix(horizon * 0.55, deepSea, smoothstep(0.0, 0.42, depth));

    // Swell lines in perspective: evenly spaced in log-depth, so they bunch up toward the horizon
    // and open out toward the viewer instead of smearing into blobs at the bottom of the frame.
    float rows = log2(depth + 0.006) * 7.0 + t * 0.16;
    float px = (uv.x - sunPos.x) * asp / (0.06 + depth * 1.5);
    float chop = noise(vec2(px * 5.0 + t * 0.25, rows * 2.2));
    float swell = 0.5 + 0.5 * sin(rows * 6.2832 + chop * 4.5 + px * 0.6);
    float facet = smoothstep(0.55, 0.95, swell);
    col += mix(horizon, skyMid, 0.5) * facet * 0.07 * smoothstep(0.0, 0.05, depth);

    // Sun glitter: a column of short horizontal glints that widens toward the viewer
    float dx = abs(uv.x - sunPos.x) * asp / (0.035 + depth * 0.55);
    float column = exp(-dx * dx * 1.6);
    float glints = facet * smoothstep(0.32, 0.7, chop);
    float nearFade = 1.0 - 0.55 * smoothstep(0.2, 0.44, depth);
    vec3 glitCol = mix(mix(horizon, sunCol, 0.75), vec3(0.62, 0.72, 0.9), night);
    col += glitCol * column * (0.16 + glints * 1.15) * nearFade * mix(0.96 + u_intensity * 0.14, 0.55 * (0.4 + 0.6 * moonUp), night);
    // cool silver shimmer across the whole bay at night, not only under the moon
    col += vec3(0.5, 0.6, 0.78) * facet * smoothstep(0.4, 0.8, chop) * night * 0.05 * smoothstep(0.0, 0.08, depth);
    // the harbour lights' reflections: short wavering columns under each light
    if (night > 0.05 && depth < 0.09) {
      float hx = ax * 58.0;
      float hid = floor(hx);
      float hr = hash11(hid * 7.13);
      float onIsl = exp(-pow((ax - 0.18) * 7.0, 2.0)) + exp(-pow((ax - 0.84) * 8.0, 2.0));
      float wob = sin(depth * 260.0 + t * 1.3 + hid) * 0.12;
      float rc = smoothstep(0.22, 0.0, abs(fract(hx) - 0.5 + wob)) * step(0.62, hr) * step(0.35, onIsl);
      col += vec3(1.0, 0.78, 0.45) * rc * smoothstep(0.09, 0.0, depth) * night * 0.35 * facet;
    }
  }

  // Distant island silhouettes along the horizon (soft edge, a little haze at the waterline)
  float island = hor + 0.032 * exp(-pow((uv.x - 0.18) * 5.2 * max(aw, 0.55), 2.0)) + 0.022 * exp(-pow((uv.x - 0.84) * 6.5 * max(aw, 0.55), 2.0));
  island += (noise(vec2(ax * 60.0, 3.0)) - 0.5) * 0.006 * smoothstep(hor + 0.004, hor + 0.02, island);
  float isl = smoothstep(island + 0.0015, island - 0.0015, uv.y) * step(hor - 0.004, uv.y);
  col = mix(col, mix(skyTop * 0.45, horizon * 0.34, 0.35 + 0.4 * smoothstep(hor + 0.02, hor, uv.y)), isl);
  // tiny harbour and village lights at the islands' feet after dark
  if (night > 0.05 && abs(uv.y - hor - 0.004) < 0.006) {
    float hx = ax * 58.0;
    float hid = floor(hx);
    float hr = hash11(hid * 7.13);
    float onIsl = exp(-pow((ax - 0.18) * 7.0, 2.0)) + exp(-pow((ax - 0.84) * 8.0, 2.0));
    vec2 hd = vec2((fract(hx) - 0.5) / 58.0 * asp / aw, uv.y - hor - 0.004 - hr * 0.003);
    float lamp = exp(-dot(hd, hd) * 2.6e6) * step(0.62, hr) * step(0.35, onIsl);
    col += mix(vec3(1.0, 0.76, 0.42), vec3(0.9, 0.95, 1.0), step(0.9, hr)) * lamp * night * (0.85 + 0.15 * sin(t * 0.7 + hr * 40.0));
  }

  // Palm at the left edge, in isotropic units (1 = screen height) so it keeps its shape on any
  // screen. On a narrow phone it shrinks and hugs the edge so it never covers the sun.
  vec2 P = vec2(uv.x * asp, uv.y);
  float sway = sin(t * 0.9) * 0.012;
  vec2 crown = vec2(min(0.15, asp * 0.11) + sway * 0.7, 0.70);
  float len = min(0.25, asp * 0.36);
  float baseX = crown.x - len * 0.34;
  float ty = clamp(P.y / crown.y, 0.0, 1.0);
  float trunkX = baseX + (crown.x - baseX) * pow(ty, 1.7);
  float trunkW = mix(0.013, 0.0075, ty) * (len / 0.25);
  float trunk = smoothstep(trunkW + 0.002, trunkW - 0.001, abs(P.x - trunkX)) * step(P.y, crown.y);
  vec2 cp = P - crown;
  float fr = 0.0;
  if (dot(cp, cp) < (len * 1.25) * (len * 1.25)) {
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float a = -0.55 + fi * 0.612 + sin(fi * 2.3) * 0.1 + sway * (1.0 + fi * 0.25);
      float up = sin(a);
      float L = len * (0.82 + 0.18 * hash11(fi * 3.7 + 1.0)) * (0.8 + 0.2 * max(up, 0.0));
      fr = max(fr, palmFrond(cp, a, L, L * (0.40 - 0.16 * up)));
    }
    fr = max(fr, smoothstep(0.02, 0.012, length(cp)) * (len / 0.25));
  }
  float sil = clamp(max(trunk, fr), 0.0, 1.0);
  col = mix(col, vec3(0.02, 0.04, 0.07), sil * 0.94);

  // a completed sprint (V4V-06): the far lighthouse sweeps the bay and a few birds cross the horizon
  float sg = u_sprintGlow.x;
  if (sg > 0.001) {
    float ss = u_sprintGlow.y;
    vec2 lh = vec2((0.86 - 0.5) / max(aw, 0.55) + 0.5, hor + 0.034);
    vec2 lv = vec2((uv.x - lh.x) * asp, uv.y - lh.y);
    float ang = atan(lv.y, lv.x);
    float beamA = 3.1416 - 0.35 + 0.7 * (0.5 + 0.5 * sin(ss * 0.45));
    float da = abs(ang - beamA);
    float beam = exp(-da * da * 900.0) * exp(-length(lv) * 1.6) * step(0.0, lv.y + 0.002);
    float glow = 0.35 + 0.65 * night;
    col += vec3(1.0, 0.92, 0.72) * (beam * 0.5 + exp(-dot(lv, lv) * 40000.0) * 1.2) * sg * glow;
    // birds: five small wing-beats, crossing right to left
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      vec2 bc = vec2(1.15 - ss * 0.045 + fi * 0.035 * (1.0 + 0.3 * sin(fi * 3.1)), hor + 0.16 + 0.025 * sin(fi * 2.3) + 0.004 * sin(ss * 0.7 + fi));
      vec2 bq = vec2((uv.x - bc.x) * asp, uv.y - bc.y) * 260.0;
      float flap = sin(ss * 6.0 + fi * 1.7) * 0.6;
      float wing = abs(bq.y - abs(bq.x) * (0.55 + flap * 0.5));
      float bird = smoothstep(1.2, 0.4, wing) * step(abs(bq.x), 3.2);
      col = mix(col, vec3(0.05, 0.06, 0.08), bird * sg * 0.8);
    }
  }

  if (u_onCall > 0.001) col = onCallBeach(col, P, asp, t, sunCol, horizon, accent);

  return col;
}
`,
  `
// Ridge profile for layer fi: broad massifs plus sharper ridged detail on the far ranges.
float cascadeRidge(float x, float fi, float sharp) {
  float broad = fbmr(vec2(x * 0.55, fi * 4.2));
  float fine = fbmr(vec2(x * 2.6 + 7.3, fi * 9.1 + 2.0));
  float peaks = pow(1.0 - abs(2.0 * fine - 1.0), 1.7);
  float crag = (noiset(vec2(x * 11.0, fi * 3.0), ivec2(0)) - 0.5) * 0.09 * sharp;
  return (broad - 0.5) * 1.0 + mix((fine - 0.5) * 0.7, (peaks - 0.42) * 1.15, sharp) + crag;
}

vec3 renderCascadeValley(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float night = u_sky.x;
  float lakeY = 0.27 + u_pointer.y * 0.015;
  bool isWater = uv.y < lakeY;
  float wd = max(lakeY - uv.y, 0.0);
  // Mirror the scene in the lake; ripples are finer near the far shore and stretch toward the viewer.
  float rip = isWater ? (noiset(vec2(uv.x * aw * 7.0 + t * 0.12, 5.0 / (wd + 0.035) + t * 0.7), ivec2(0)) - 0.5) * 0.011 * smoothstep(0.0, 0.08, wd) : 0.0;
  vec2 suv = vec2(uv.x + rip, isWater ? lakeY + wd * 1.12 + rip * 0.6 : uv.y);
  float sax = (suv.x - 0.5) * aw + 0.5;

  // Sky, with the low sun (or moon) glowing from behind the right-hand ranges
  vec3 col = mix(horizon, skyMid, smoothstep(lakeY + 0.12, lakeY + 0.46, suv.y));
  col = mix(col, skyTop, smoothstep(lakeY + 0.36, 1.0, suv.y));
  vec2 lightPos = vec2(0.69 + u_pointer.x * 0.01, lakeY + 0.30);
  vec2 ld = vec2((sax - lightPos.x) * 1.7778, suv.y - lightPos.y);
  float lr = length(ld);
  col += sunCol * (exp(-lr * 3.2) * 0.55 + exp(-lr * 11.0) * 0.5) * (0.75 + u_energy * 0.2);
  col += horizon * exp(-abs(suv.y - lightPos.y) * 5.0) * exp(-abs(ld.x) * 1.2) * 0.22;

  // Stars and aurora only once the sky is dark
  float stars = starField(suv * vec2(asp, 1.0), 34.0, t);
  col += vec3(0.95, 0.94, 0.90) * stars * smoothstep(0.5, 0.9, suv.y) * (0.12 + 0.75 * night);
  float ribbonWave = sin(sax * 3.6 + t * 0.24 + fbmr(vec2(sax * 2.0, t * 0.08)) * 2.2);
  float ribbonDist = abs(suv.y - (0.80 + ribbonWave * 0.06));
  float curtain = 0.6 + 0.4 * sin(sax * 38.0 + ribbonWave * 5.0 + t * 0.5);
  col += mix(accent, sunCol, 0.3) * exp(-ribbonDist * 13.0) * curtain * (0.06 + 0.5 * night) * (0.5 + u_energy * 0.4 + u_highs * 0.3);

  // High cloud streaks catching the light
  float cs = fbmr(vec2(sax * 2.2 - t * 0.012, suv.y * 9.0 + 3.0));
  float cloud = smoothstep(0.5, 0.82, cs) * smoothstep(lakeY + 0.34, lakeY + 0.5, suv.y) * smoothstep(1.0, 0.8, suv.y);
  col = mix(col, mix(skyMid * 1.1, sunCol, 0.45 * exp(-lr * 2.0) + 0.12), cloud * 0.42);

  // Six ranges, far to near. Far ranges are sharp, snow-capped and washed out by haze;
  // near ones are dark, forested, and sit in drifting valley mist.
  vec3 hazeCol = mix(mix(horizon, skyMid, 0.45), vec3(0.42, 0.50, 0.64) * (0.25 + 0.75 * u_sky.z), 0.22) + sunCol * exp(-abs(ld.x) * 1.6) * 0.2;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float f = fi / 5.0;
    float x = sax * (1.5 + fi * 0.85) + fi * 13.7 + u_pointer.x * (fi + 1.0) * 0.012 + t * 0.0025 * (fi + 1.0);
    float sharp = 1.0 - f;
    float baseY = lakeY + mix(0.30, 0.012, pow(f, 0.8));
    float amp = mix(0.24, 0.085, f);
    float h = cascadeRidge(x, fi, sharp);
    float ridge = baseY + h * amp;
    // conifer teeth on the three nearest ranges
    if (i >= 3 && !isWater) {
      float tx = x * (60.0 + fi * 16.0);
      float tooth = abs(fract(tx) - 0.5) * 2.0;
      ridge += (1.0 - tooth) * (0.004 + 0.0055 * hash11(floor(tx) + fi * 31.0)) * (0.5 + f);
    }
    if (suv.y < ridge) {
      float below = ridge - suv.y;
      // which way the slope faces: light comes from the right
      // near the crest the skyline slope decides; further down the face, the gullies do
      float h2 = cascadeRidge(x + 0.035, fi, sharp);
      vec2 gp = vec2(x * 5.0 + below * 9.0, below * 34.0 + fi * 5.0);
      float gully = fbmr(gp);
      float gully2 = fbmr(gp + vec2(0.22, 0.0));
      float facing = clamp(mix((gully - gully2) * 7.0, (h - h2) * 9.0, exp(-below * 16.0)), -1.0, 1.0);
      vec3 rock = mix(mix(skyMid * 0.7, vec3(0.16, 0.2, 0.3) * (0.3 + u_sky.z), 0.35), mix(skyTop * 0.3, vec3(0.03, 0.06, 0.05), 0.4), 0.2 + 0.8 * f);
      rock *= 0.82 + 0.36 * gully;
      rock += sunCol * max(facing, 0.0) * (0.34 - 0.24 * f) * (0.45 + 0.55 * gully);
      rock *= 1.0 - 0.28 * max(-facing, 0.0);
      // snow on the two far ranges, thicker on sheltered faces
      if (i < 2) {
        float snowLine = baseY + amp * (0.02 + 0.1 * fi) + (gully - 0.5) * 0.05;
        float snow = smoothstep(snowLine, snowLine + 0.03, suv.y) * smoothstep(0.0, 0.012, below + (gully - 0.45) * 0.02);
        vec3 snowCol = mix(skyMid * 1.25 + vec3(0.12), sunCol * 1.1 + horizon * 0.3, 0.3 + 0.6 * max(facing, 0.0));
        rock = mix(rock, snowCol * (0.7 + 0.4 * (1.0 - night)), snow * 0.9);
      }
      // the cascade itself: a thin fall on the third range, with spray at its foot
      if (i == 2) {
        float fx = 0.365 + u_pointer.x * 0.036;
        float fall = smoothstep(0.0045, 0.0012, abs(sax - fx - sin(below * 60.0) * 0.0012));
        float run = 0.6 + 0.4 * noiset(vec2(sax * 300.0, below * 90.0 + t * 2.6), ivec2(0));
        float span = smoothstep(0.008, 0.025, below) * smoothstep(0.2, 0.15, below);
        rock += (skyMid * 0.9 + vec3(0.35) + sunCol * 0.25) * fall * run * span * (0.5 + 0.3 * (1.0 - night));
        float spray = exp(-pow((sax - fx) * 42.0, 2.0)) * exp(-pow((below - 0.19) * 26.0, 2.0));
        rock = mix(rock, hazeCol * 1.05, spray * 0.5);
      }
      // aerial perspective, then mist pooled at the foot of each range and drifting sideways
      vec3 layer = mix(hazeCol, rock, mix(0.44, 0.97, pow(f, 0.8)));
      float drift = fbmr(vec2(x * 1.3 - t * 0.02 * (1.0 + fi * 0.4), fi * 3.0 + t * 0.006));
      float mist = exp(-max(suv.y - (baseY - amp * 0.42), 0.0) * (15.0 + fi * 4.0)) * (0.3 + 0.75 * drift);
      layer = mix(layer, hazeCol * (0.92 + 0.2 * drift), clamp(mist * (1.0 - 0.5 * f) * (0.75 + u_rain * 0.4), 0.0, 0.85));
      float edge = smoothstep(0.0, 0.0022, below);
      col = mix(col, layer, edge);
    }
  }

  // Lake: darker, cooler mirror with a bright far shoreline, soft ripple glints and a light path
  if (isWater) {
    float fres = smoothstep(0.0, 0.27, wd);
    col = mix(col * 0.82, skyTop * 0.42 + col * 0.3, fres * 0.6);
    float bands = noiset(vec2(uv.x * aw * 9.0 - t * 0.05, 7.0 / (wd + 0.02) - t * 0.6), ivec2(0));
    col += hazeCol * smoothstep(0.62, 0.9, bands) * 0.06 * smoothstep(0.0, 0.03, wd);
    float pathX = abs(((uv.x - 0.5) * aw + 0.5) - lightPos.x) / (0.03 + wd * 0.5);
    col += sunCol * exp(-pathX * pathX * 2.5) * (0.07 + 0.3 * smoothstep(0.5, 0.88, bands)) * smoothstep(0.26, 0.02, wd);
    col += mix(horizon, vec3(1.0), 0.25) * exp(-wd * 120.0) * 0.2;
    // a completed sprint (V4V-06): one paper lantern drifts slowly across the mirror lake
    float sg = u_sprintGlow.x;
    if (sg > 0.001) {
      float lx = -0.05 + u_sprintGlow.y * 0.034;
      float ly = lakeY - 0.075;
      vec2 dl = vec2((((uv.x - 0.5) * aw + 0.5) - lx) * asp / max(aw, 0.55), uv.y - ly);
      float body = smoothstep(0.0015, 0.0, max(abs(dl.x) - 0.007, abs(dl.y - 0.009) - 0.009));
      vec3 warmL = vec3(1.0, 0.62, 0.3);
      col = mix(col, warmL * 1.6, body * sg);
      col += warmL * exp(-length(dl - vec2(0.0, 0.009)) * 70.0) * 0.5 * sg;
      // its reflection: a wavering column below it
      float wob = sin(dl.y * 400.0 + t * 2.0) * 0.0025;
      col += warmL * exp(-pow((dl.x + wob) * 160.0, 2.0)) * smoothstep(0.0, -0.08, dl.y) * step(dl.y, 0.0) * 0.45 * sg;
    }
  }

  // Foreground: a dark bank with a few tall pines framing each corner (isotropic units)
  vec2 P = vec2(uv.x * asp, uv.y);
  float fg = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    bool right = i >= 3;
    float k = right ? fi - 3.0 : fi;
    float bx = (0.035 + k * 0.062 + hash11(fi * 7.1) * 0.02) * min(1.0, asp / 1.1);
    bx = right ? asp - bx : bx;
    float th = (0.30 - k * 0.07 + hash11(fi * 3.3 + 2.0) * 0.05) * (right ? 0.82 : 1.0);
    vec2 q = vec2(P.x - bx - sin(t * 0.5 + fi) * 0.002 * P.y / th, P.y - 0.015);
    float yy = q.y / th;
    if (yy > 0.0 && yy < 1.0) {
      float tier = fract(yy * 7.0 + fi * 0.37);
      float w = th * 0.2 * (1.0 - yy) * (0.45 + 0.55 * (1.0 - tier)) * smoothstep(0.1, 0.2, yy) + th * 0.012;
      fg = max(fg, smoothstep(w + 0.002, w - 0.001, abs(q.x)));
    }
  }
  float edgeDist = min(P.x, asp - P.x);
  float bank = 0.035 + 0.035 * exp(-edgeDist * 5.0) + (noiset(vec2(P.x * 14.0, 1.0), ivec2(0)) - 0.5) * 0.012;
  fg = max(fg, smoothstep(bank + 0.003, bank - 0.002, uv.y) * smoothstep(0.62, 0.3, edgeDist / max(asp, 0.5)));
  col = mix(col, mix(skyTop * 0.1, vec3(0.012, 0.02, 0.025), 0.6), fg * 0.96);

  return col;
}
`,
  `
uniform vec4 u_neonE; // the airship: on (0/1), progress across 0..1, which notice (0/1), direction (+1/-1)
uniform vec4 u_neonS; // wetness 0..1 (rain), low power, motion (0 under reduced motion), 0
const int NG_MSG_A[${NEON_MSG_LEN}] = ${neonMsg(0)};
const int NG_MSG_B[${NEON_MSG_LEN}] = ${neonMsg(1)};
// The skyline: office windows that come and go through the night shift, and a few spires with a blinking light.
// Drawn again upside down for the wet grid in rain.
vec4 ngBuildings(vec2 uv, float hor, float aw, float asp, float t, vec3 skyTop, vec3 accent, vec3 sunCol, out vec3 glow) {
  glow = vec3(0.0);
  if (uv.y < hor - 0.004) return vec4(0.0);
  float ax = (uv.x - 0.5) * aw + 0.5;
  // anchored (v4): the skyline used to slide sideways through the fixed centre dip, so buildings grew and
  // shrank as they passed it like an accordion. Only the pointer moves it now, a little.
  float scrollX = ax * 26.0 + u_pointer.x * 0.3;
  float bid = floor(scrollX);
  float bWidthGap = fract(scrollX);
  float bH = hor + 0.02 + pow(hash11(bid * 2.31), 1.6) * 0.16;
  float centerDip = 1.0 - 0.62 * exp(-pow((ax - 0.5) * 4.6, 2.0));
  bH = hor + (bH - hor) * centerDip;
  if (hash11(bid * 5.7) > 0.8 && bH > hor + 0.09) {
    // a spire with a blinking red light
    float sx = (bWidthGap - 0.52) / 26.0 / aw * asp;
    float spire = step(abs(sx), 0.0012) * step(bH, uv.y) * step(uv.y, bH + 0.035);
    if (spire > 0.0) return vec4(skyTop * 0.25, 1.0);
    float blink = smoothstep(0.0, 0.08, fract(t * 0.45 + hash11(bid))) * smoothstep(0.4, 0.25, fract(t * 0.45 + hash11(bid)));
    float dd = length(vec2(sx, uv.y - bH - 0.037));
    glow += vec3(1.0, 0.1, 0.12) * (exp(-dd * dd / 0.000006) * 2.5 + exp(-dd * 70.0) * 0.4) * blink;
  }
  if (uv.y < bH && bWidthGap > 0.12 && bWidthGap < 0.92) {
    vec3 bCol = skyTop * 0.32;
    if (bH - uv.y < 0.004) {
      bCol += accent * 0.75;
    } else {
      vec2 winGrid = vec2(scrollX * 3.0, uv.y * 65.0);
      vec2 wf = fract(winGrid);
      float wr = hash21(floor(winGrid));
      float lit = hash21(floor(winGrid) + floor(t / (5.0 + wr * 18.0) + wr * 13.0) * vec2(0.37, 1.91));
      if (lit > 0.7 && wf.x > 0.25 && wf.x < 0.75 && wf.y > 0.3 && wf.y < 0.72) {
        bCol += mix(accent, sunCol, hash11(wr * 17.0)) * (0.55 + u_highs * 0.3);
      }
    }
    return vec4(bCol, 1.0);
  }
  return vec4(0.0);
}
vec3 renderNeonCity(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  // Deep in the night the shared navy and brass turn neon here: violet sky, magenta horizon, cyan grid.
  // Dusk keeps its own colours.
  float nn = smoothstep(0.55, 1.0, u_sky.x);
  skyTop = mix(skyTop, vec3(0.05, 0.02, 0.11), 0.7 * nn);
  skyMid = mix(skyMid, vec3(0.16, 0.05, 0.22), 0.7 * nn);
  horizon = mix(horizon, vec3(0.62, 0.16, 0.5), 0.75 * nn);
  accent = mix(accent, vec3(0.2, 0.85, 0.95), 0.7 * nn);
  sunCol = mix(sunCol, vec3(1.0, 0.72, 0.5), 0.6 * nn);
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate (== uv.x at 16:9)
  float hor = 0.44 + u_pointer.y * 0.022;
  vec3 col = mix(horizon, skyMid, smoothstep(hor, hor + 0.28, uv.y));
  col = mix(col, skyTop, smoothstep(hor + 0.22, 0.98, uv.y));

  // Crisp stars, after dark only (they used to shine at noon)
  float starK = smoothstep(0.12, 0.6, u_sky.x);
  if (starK > 0.0) {
    float stars = starField(uv * vec2(u_resolution.x / u_resolution.y, 1.0), 38.0, t);
    col += vec3(0.95, 0.92, 0.88) * stars * smoothstep(hor + 0.12, 0.95, uv.y) * 0.75 * starK;
  }

  // Retro striped sun with calm atmospheric glow (no bass throbbing)
  vec2 sunPos = vec2(0.5 + u_pointer.x * 0.025, hor + 0.16);
  vec2 sDelta = vec2((uv.x - sunPos.x) * (u_resolution.x / u_resolution.y), uv.y - sunPos.y);
  float sd = length(sDelta);
  float r = 0.145;
  col += mix(horizon, sunCol, 0.5) * exp(-sd * 4.5) * (0.58 + u_intensity * 0.16);
  // a completed sprint (V4V-06): the sun flares and breathes slowly on the horizon (no tail-light streams:
  // the owner asked for those to stay out)
  float sg = u_sprintGlow.x, ss = u_sprintGlow.y;
  col += mix(horizon, sunCol, 0.65) * exp(-sd * 3.2) * 0.45 * sg * (0.75 + 0.25 * sin(ss * 0.8));
  col += mix(sunCol, vec3(1.0), 0.4) * exp(-pow((uv.y - hor) * 90.0, 2.0)) * exp(-abs(uv.x - sunPos.x) * aw * 2.5) * 0.35 * sg;

  if (uv.y > hor && sd < r) {
    float grad = clamp((uv.y - (sunPos.y - r)) / (2.0 * r), 0.0, 1.0);
    vec3 discCol = mix(vec3(0.92, 0.30, 0.34), sunCol, grad);
    // Classic synthwave horizontal slices on lower half of sun
    float slice = 1.0;
    if (grad < 0.55) {
      float band = fract((uv.y - hor) * 28.0 - t * 0.15);
      slice = smoothstep(0.18 + (0.55 - grad) * 0.48, 0.24 + (0.55 - grad) * 0.48, band);
    }
    col = mix(col, discCol, slice * smoothstep(r, r - 0.004, sd));
  }

  // Distant mountain range behind city
  if (uv.y > hor) {
    float mx = ax * 7.5 + u_pointer.x * 0.04;
    float mHeight = hor + 0.02 + abs(sin(mx) * 0.055) + fbm(vec2(mx * 1.4, 2.0)) * 0.065;
    if (uv.y < mHeight) {
      col = mix(skyTop * 0.6, horizon * 0.26, smoothstep(hor, mHeight, uv.y));
    }
  }

  if (uv.y > hor) {
    // a second, farther skyline (less pointer parallax than the near one)
    float sx2 = ax * 44.0 + u_pointer.x * 0.15 + 100.0;
    float id2 = floor(sx2), g2 = fract(sx2);
    float h2 = hor + 0.03 + pow(hash11(id2 * 1.7 + 3.0), 1.3) * 0.22;
    h2 = hor + (h2 - hor) * (1.0 - 0.8 * exp(-pow((ax - 0.5) * 4.0, 2.0)));
    if (uv.y < h2 && g2 > 0.08 && g2 < 0.95) {
      vec3 c2 = mix(skyTop * 0.5, horizon * 0.35, 0.35);
      vec2 wg = vec2(sx2 * 3.0, uv.y * 90.0); vec2 wf2 = fract(wg);
      if (hash21(floor(wg) + 7.0) > 0.84 && wf2.x > 0.3 && wf2.x < 0.7 && wf2.y > 0.35 && wf2.y < 0.7) c2 += mix(accent, sunCol, 0.5) * 0.22;
      col = mix(col, c2, 0.85);
    }
  }
  vec3 bGlow;
  vec4 bld = ngBuildings(uv, hor, aw, asp, t, skyTop, accent, sunCol, bGlow);
  col = mix(col, bld.rgb, bld.a);
  col += bGlow;

  // Perspective glowing horizon grid (y < hor). The derivatives are taken outside the branch: inside it,
  // the 2x2 pixel quads that straddle the horizon read garbage and drew a seam along it.
  float dy = max(0.003, hor - uv.y);
  float z = 0.42 / dy;
  float gx = (ax - 0.5 - u_pointer.x * 0.05) * z * 1.9;
  float gz = z + u_gridPhase; // phase wrapped in JS doubles: stays crisp after hours
  float fwx = max(0.001, fwidth(gx)), fwz = max(0.001, fwidth(gz));
  if (uv.y <= hor) {
    float lineX = abs(fract(gx - 0.5) - 0.5) / fwx;
    float lineZ = abs(fract(gz - 0.5) - 0.5) / fwz;
    float grid = 1.0 - min(min(lineX, lineZ), 1.0);

    vec3 ground = mix(horizon * 0.22, skyTop * 0.28, smoothstep(0.0, 0.36, dy));
    // Horizon road reflection of the sun
    float roadGlow = exp(-pow((uv.x - sunPos.x) * aw * 4.2, 2.0)) * exp(-dy * 4.8);
    ground += mix(horizon, sunCol, 0.5) * roadGlow * (0.45 + u_bass * 0.25);

    float fade = smoothstep(0.004, 0.08, dy);
    // at night the grid is a lit tube, cyan running into magenta toward the horizon
    vec3 gridCol = mix(mix(accent, horizon, 0.38), mix(vec3(0.25, 0.95, 1.0), vec3(1.0, 0.25, 0.75), smoothstep(0.25, 0.0, dy)) * 1.5, nn);
    // and a band of light runs down the grid toward the viewer
    float zs = mix(28.0, 0.6, clamp(ss / 30.0, 0.0, 1.0));
    float run = 1.0 + 1.8 * exp(-abs(z - zs) * 0.9) * sg;
    col = ground + gridCol * grid * fade * (0.72 + u_bass * 0.35) * run;
    float wetS = u_neonS.x;
    if (wetS > 0.001) {
      // rain: the wet grid mirrors the city, broken up by ripples
      float rip = (sin(uv.y * 700.0 + t * 5.0) * 0.0012 + (noise(vec2(uv.x * 90.0, uv.y * 260.0 - t * 3.0)) - 0.5) * 0.005) * (u_neonS.y > 0.5 ? 0.5 : 1.0);
      vec2 ru = vec2(uv.x + rip, 2.0 * hor - uv.y);
      vec3 rg;
      vec4 rb = ngBuildings(ru, hor, aw, asp, t, skyTop, accent, sunCol, rg);
      float wet = smoothstep(0.0, 0.03, dy) * (1.0 - smoothstep(0.1, 0.4, dy));
      vec3 skyR = mix(horizon, skyMid, smoothstep(hor, hor + 0.28, ru.y));
      col = mix(col, skyR * 0.55, 0.35 * (1.0 - smoothstep(0.0, 0.3, dy)) * wetS);
      col = mix(col, rb.rgb * 0.75, rb.a * wet * 0.85 * wetS);
      col += rg * 0.5 * wet * wetS;
      col += mix(horizon, sunCol, 0.5) * exp(-pow((uv.x - sunPos.x) * aw * 9.0, 2.0)) * exp(-dy * 3.0) * 0.5 * (0.6 + 0.4 * noise(vec2(uv.x * 40.0, uv.y * 300.0 + t))) * wetS;
    }
  }

  if (u_neonE.x > 0.5) {
    // now and then an airship drifts across over the city, its LED band scrolling a notice
    float SS = mix(0.62, 1.0, smoothstep(0.6, 1.3, asp));   // smaller on a phone
    float span = asp * 0.5 + 0.32 * SS;
    vec2 C0 = vec2(u_neonE.w * (-span + 2.0 * span * u_neonE.y), mix(0.82, 0.8, smoothstep(0.6, 1.3, asp)) + sin(t * 0.21) * 0.004 * u_neonS.z);
    vec2 P = vec2((uv.x - 0.5) * asp, uv.y);
    P = C0 + (P - C0) / SS;                                    // draw at 1:1, scaled about its centre
    vec2 C = C0;
    if (u_neonE.w > 0.0) P.x = 2.0 * C.x - P.x;               // nose first (drawn facing left), whichever way it goes
    vec2 q = (P - C) / vec2(0.23, 0.066);
    float e = length(q);
    float hull = smoothstep(1.0, 0.96, e);
    float fin = step(0.78, q.x) * step(q.x, 1.08) * step(abs(q.y), 0.55 + (q.x - 0.78) * 2.2) * step(0.0, 1.08 - q.x);
    float gond = step(abs(P.x - C.x + 0.01), 0.035) * step(abs(P.y - C.y + 0.058), 0.009);
    float ship = max(max(hull, fin), gond);
    vec3 hc = mix(skyTop * 0.1, skyTop * 0.32, smoothstep(-1.0, 1.0, q.y));
    hc += accent * smoothstep(0.86, 1.0, e) * smoothstep(0.0, 0.6, q.y) * 0.6;
    col = mix(col, hc, ship);
    // the LED band
    float px = 0.0072;
    vec2 bq = vec2(P.x - C.x + 0.16, C.y + 0.018 - P.y);
    if (bq.x > 0.0 && bq.x < 0.32 && bq.y > 0.0 && bq.y < 5.0 * px) {
      float lx = (u_neonE.w > 0.0 ? 0.32 - bq.x : bq.x) + t * 0.035; // the sign reads left to right either way
      int ci = int(floor(lx / px));
      int row = int(floor(bq.y / px));
      int ch = (ci / 4) % ${NEON_MSG_LEN};
      int cc = ci - (ci / 4) * 4;
      int glyph = u_neonE.z < 0.5 ? NG_MSG_A[ch] : NG_MSG_B[ch];
      bool on = cc < 3 && ((glyph >> (row * 3 + cc)) & 1) == 1;
      vec2 cell = fract(vec2(lx, bq.y) / px) - 0.5;
      float dot_ = smoothstep(0.42, 0.25, length(cell));
      col = mix(col, vec3(0.04, 0.03, 0.03), 0.9);
      col += (on ? vec3(1.0, 0.58, 0.14) * 2.4 : vec3(0.08, 0.05, 0.03)) * dot_;
    }
    float bandGlow = exp(-abs(P.y - C.y) * 60.0) * step(abs(P.x - C.x), 0.14) * 0.08;
    col += vec3(1.0, 0.58, 0.14) * bandGlow;
    // a slow searchlight sweeping down from the gondola
    vec2 gv = P - (C - vec2(0.01, 0.065));
    float ang = sin(t * 0.25) * 0.35;
    vec2 dir = vec2(sin(ang), -cos(ang));
    float al = dot(gv, dir);
    float across = length(gv - dir * al);
    if (al > 0.0) col += mix(accent, vec3(1.0), 0.5) * smoothstep(0.012 + al * 0.08, 0.0, across) * exp(-al * 3.0) * 0.12;
  }

  // Horizon bloom line
  col += mix(horizon, accent, 0.4) * exp(-abs(uv.y - hor) * 46.0) * 0.48;
  return col;
}
`,
  `
vec3 renderOrbitalHorizon(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);

  // Deep space
  vec3 col = skyTop * 0.34;

  // The galactic band: a diagonal river of dust and unresolved stars
  vec2 bd = normalize(vec2(0.82, 0.57));
  float across = dot(sp - vec2(-0.1, 0.2), vec2(-bd.y, bd.x));
  float along = dot(sp, bd);
  float band = exp(-across * across * 15.0);
  float core = exp(-across * across * 60.0);
  float dust = fbmr(vec2(along * 3.2 + t * 0.006, across * 7.0 + 1.7));
  float lanes = smoothstep(0.42, 0.7, fbmr(vec2(along * 5.5 - 4.0, across * 16.0 + dust * 2.0)));
  vec3 bandCol = mix(mix(skyMid, accent, 0.55), vec3(0.26, 0.32, 0.66), 0.5) * (0.2 + 0.6 * dust) * band + mix(mix(horizon, sunCol, 0.5), vec3(0.95, 0.66, 0.46), 0.45) * core * (0.22 + 0.34 * dust);
  col += bandCol * (1.0 - 0.8 * lanes * band) * (0.5 + u_energy * 0.2);
  // a wider, fainter nebula so the corners are never empty
  float neb = fbmr(sp * 1.7 + vec2(t * 0.01, -t * 0.007));
  col += mix(accent, horizon, 0.5) * smoothstep(0.5, 0.9, neb) * 0.1;

  // Stars at three depths; they crowd into the band
  float s1 = starField(sp + u_pointer * 0.01 + vec2(t * 0.002, 0.0), 26.0, t);
  float s2 = starField(sp * 1.4 + u_pointer * 0.02 + vec2(t * 0.004, 0.0), 46.0, t + 10.0);
  float s3 = starField(sp * 2.3 + vec2(3.1, 1.7) + u_pointer * 0.03, 70.0, t + 4.0);
  col += vec3(0.92, 0.95, 1.0) * s1 * 0.9;
  col += mix(sunCol, vec3(1.0), 0.5) * s2 * (0.5 + u_highs * 0.5);
  col += mix(accent, vec3(1.0), 0.6) * s3 * (0.25 + 0.9 * band) * (1.0 - 0.6 * lanes * band);

  // Planet. The sun sits just behind the right limb, so the right of the globe is in daylight,
  // a warm terminator runs down the middle and the left is night with city lights.
  vec2 planetCenter = vec2(0.0 + u_pointer.x * 0.06, -1.62 + u_pointer.y * 0.03);
  float planetR = 1.44;
  vec2 pl = sp - planetCenter;
  float pd = length(pl);
  vec3 L = normalize(vec3(0.40, 0.46, -0.80));
  vec2 sunDir = normalize(vec2(0.33, 0.944));
  vec2 flarePos = planetCenter + sunDir * (planetR + 0.012);
  vec2 fdv = sp - flarePos;
  float fd = length(fdv);
  float limbAngle = dot(normalize(pl), sunDir);            // 1 at the sunrise point
  // a completed sprint (V4V-06): a warm flare slides a few degrees along the limb, toward the sunrise
  float sg = u_sprintGlow.x;
  vec2 f2dir = sunDir * rot2(0.16 - u_sprintGlow.y * 0.005);
  vec2 f2 = sp - (planetCenter + f2dir * (planetR + 0.006));
  float f2d = length(f2);
  float sunSide = smoothstep(-0.25, 0.95, limbAngle);

  // A small moon, lit from the same side
  vec2 mc = vec2(-0.52 * min(asp, 1.6) / 1.6, 0.27);
  vec2 mv = sp - mc + u_pointer * 0.012;
  float mr = 0.042;
  float md = length(mv);
  if (md < mr + 0.003) {
    vec3 mn = vec3(mv / mr, sqrt(max(0.0, 1.0 - dot(mv, mv) / (mr * mr))));
    float mday = smoothstep(-0.08, 0.3, dot(mn, normalize(vec3(0.75, -0.35, 0.3))));
    float craters = fbmr(mv * 70.0 + 3.0);
    vec3 moonCol = mix(vec3(0.5, 0.52, 0.56), sunCol, 0.25) * (0.55 + 0.6 * craters) * (0.03 + 0.85 * mday);
    col = mix(col, moonCol, smoothstep(mr + 0.002, mr - 0.002, md));
  }

  if (pd >= planetR) {
    // Atmosphere seen edge-on: a tight bright line, then a blue shell fading into space
    float hgt = pd - planetR;
    vec3 airCol = mix(mix(skyMid, accent, 0.6), sunCol, 0.55 * pow(sunSide, 3.0));
    col += airCol * exp(-hgt * 85.0) * (0.25 + 1.25 * sunSide) * (0.9 + u_energy * 0.3);
    col += mix(skyMid, accent, 0.7) * exp(-hgt * 13.0) * (0.08 + 0.36 * sunSide);
    // Sunrise: the star itself, a soft bloom and a few long rays along and across the limb
    float rays = 0.55 + 0.45 * sin(atan(fdv.y, fdv.x) * 9.0 + 1.3) * sin(atan(fdv.y, fdv.x) * 5.0 - 0.6);
    col += sunCol * (exp(-fd * 26.0) * 2.2 + exp(-fd * 6.0) * 0.62 * (0.75 + 0.25 * rays) + exp(-fd * 1.9) * 0.16) * (0.85 + u_bass * 0.25);
    col += mix(sunCol, vec3(1.0), 0.5) * exp(-abs(dot(fdv, sunDir)) * 120.0) * exp(-fd * 5.0) * 0.4;
    col += mix(sunCol, vec3(1.0, 0.6, 0.35), 0.4) * (exp(-f2d * 30.0) * 1.2 + exp(-hgt * 60.0) * exp(-f2d * 5.0) * 0.6) * sg;
  } else {
    vec3 n = vec3(pl / planetR, sqrt(max(0.0, 1.0 - pd * pd / (planetR * planetR))));
    float day = dot(n, L);
    float lit = smoothstep(0.0, 0.3, day);
    float grazing = 1.0 - n.z;                                 // 1 at the limb
    // Surface coordinates: we look across the top of the globe, so n.x / n.z are "east" and "away"
    vec2 sc = vec2(n.x * 2.6 + t * 0.006, n.z * 2.6) + vec2(4.0, 1.3);
    float landH = fbmr(sc * 1.4) + 0.12 * fbmr(sc * 6.0);         // once: the coastline reuses it
    float land = smoothstep(0.5, 0.58, landH);
    vec2 warp = vec2(fbmr(sc * 1.1 + 9.0), fbmr(sc * 1.1 - 5.0)) - 0.5;
    float cl = fbmr(sc * 2.6 + warp * 2.4 + vec2(t * 0.012, 0.0));
    float clouds = smoothstep(0.52, 0.78, cl);
    float relief = fbmr(sc * 9.0);

    vec3 ocean = mix(vec3(0.015, 0.09, 0.26), skyMid * 0.55, 0.2);
    vec3 ground = mix(mix(vec3(0.10, 0.16, 0.08), vec3(0.30, 0.24, 0.15), relief), horizon * 0.45, 0.25);
    vec3 surf = mix(ocean, ground, land);
    // each side is only worked out where it shows
    vec3 dayCol = vec3(0.0), nightCol = vec3(0.0);
    if (lit > 0.001) {
      // sun glint on open water, near the sunrise point
      float glint = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 10.0) * (1.0 - land) * (1.0 - clouds);
      dayCol = surf * (0.35 + 2.6 * max(day, 0.0)) + sunCol * glint * 0.9;
      vec3 cloudDay = mix(vec3(0.82, 0.86, 0.92), sunCol, 0.3 + 0.5 * (1.0 - smoothstep(0.0, 0.5, day))) * (0.34 + 1.6 * max(day, 0.0));
      dayCol = mix(dayCol, cloudDay, clouds * 0.9);
    }
    if (lit < 0.999) {
      // Night side: dark continents picked out by city lights, moonlit cloud tops
      nightCol = skyTop * 0.16 + surf * 0.05 + vec3(0.06, 0.08, 0.12) * clouds * 0.5;
      float towns = smoothstep(0.55, 0.8, fbmr(sc * 5.0 + 2.1)) * smoothstep(0.7, 0.9, noiset(sc * 60.0 + 4.2, ivec2(0))) * smoothstep(0.5, 0.85, noiset(sc * 130.0, ivec2(0)));
      float coast = smoothstep(0.42, 0.52, landH) * (1.0 - land * 0.4);
      nightCol += vec3(1.0, 0.78, 0.42) * towns * coast * (1.0 - clouds * 0.8) * 1.9 * smoothstep(0.02, 0.2, n.z);
    }

    vec3 planet = mix(nightCol, dayCol, lit);
    // warm band along the terminator
    planet += mix(sunCol, vec3(1.0, 0.45, 0.25), 0.5) * exp(-pow((day - 0.06) * 9.0, 2.0)) * (0.05 + 0.12 * clouds);
    // air thickens toward the limb: blue on the day side, a faint glow at night
    vec3 airCol = mix(mix(skyMid, accent, 0.6), sunCol, 0.45 * pow(sunSide, 3.0));
    planet = mix(planet, airCol * (0.22 + 1.05 * sunSide), pow(grazing, 3.2) * 0.85);
    planet += airCol * pow(grazing, 12.0) * (0.2 + 1.1 * sunSide);
    planet += sunCol * exp(-fd * 7.0) * 0.4;
    planet += mix(sunCol, vec3(1.0, 0.6, 0.35), 0.4) * exp(-f2d * 9.0) * pow(grazing, 4.0) * 0.6 * sg;
    col = planet;
  }

  return col;
}
`,
];
