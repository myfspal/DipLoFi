/**
 * The five "postcard" worlds:
 *   0 Embassy Window · 1 Tropical Coast · 2 Cascade Valley · 3 Neon Grid City · 4 Orbital Horizon
 *
 * v2 changes: palette comes from CPU-blended uniforms (continuous time of day),
 * horizontal features use an aspect-stable coordinate so ultrawide and portrait
 * screens add / remove scenery instead of stretching it, and the synthwave grid
 * scroll uses a wrapped phase so it stays sharp after a full working day.
 */
import { WINDOW_EVENTS } from './sceneEvents';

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
  `${WINDOW_EVENTS}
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

  // now and then (visuals/sceneEvents.ts)
  float ev = u_evE.x, et = u_evE.y, evA = u_evE.w;
  if (ev > 1.5 && ev < 2.5 && uv.y > 0.3) col += evFireworks(vec2((uv.x - 0.5) * asp, uv.y), et) * evA; // behind the skyline
  // the power cut: it goes along the avenue block by block, and comes back the same way
  float cut = 0.0;
  if (ev > 2.5 && ev < 3.5) {
    float blk = floor((ax + 1.0) * 12.5);
    cut = smoothstep(4.0, 4.25, et - (blk - 9.0) * 0.22) * (1.0 - smoothstep(20.0, 20.5, et - (blk - 9.0) * 0.32)) * evA;
  }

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

  // ---- Layer 1b (shiny pass): a few newer towers between the old town and the avenue ----
  // Office floors lit in cool strips, a slow red aircraft light on each mast, and haze that thickens in rain.
  float lowP = u_pA.x;
  float midX = (ax + u_pointer.x * 0.019 + 0.07) * 17.0;
  float bxMid = floor(midX), fxMid = fract(midX);
  float rMid = hash11(bxMid * 5.31 + 7.7);
  if (rMid > 0.6 && uv.y > hor - 0.02) {
    float hM = (rMid - 0.6) / 0.4;
    float topM = hor + 0.1 + hM * 0.19;
    float wM = 0.2 + 0.18 * hash11(bxMid * 2.9);
    float cxM = abs(fxMid - 0.5);
    float crown = step(cxM, wM * 0.55) * 0.016;
    float mastTop = topM + crown + 0.038;
    bool body = cxM < wM && uv.y < topM + crown;
    bool mast = cxM < 0.012 && uv.y < mastTop;
    if (body || mast) {
      float hazeM = smoothstep(hor - 0.02, mastTop, uv.y);
      vec3 tCol = mix(mix(horizon, skyMid, 0.4) * 0.42, mix(skyTop, skyMid, 0.3) * 0.46, hazeM);
      tCol += mix(skyMid, sunCol, 0.3) * 0.05 * smoothstep(0.0, wM, fxMid - 0.5 + wM); // the side the sky lights
      if (body && uv.y < topM - 0.008) {
        float fl = uv.y * 96.0;
        float row = floor(fl);
        float strip = smoothstep(0.25, 0.4, fract(fl)) * smoothstep(0.85, 0.7, fract(fl));
        float seg = step(0.12, fract((fxMid - 0.5 + wM) / (2.0 * wM) * 6.0));
        float on = step(0.52, hash21(vec2(bxMid * 13.0, row)));
        vec3 office = mix(vec3(0.72, 0.84, 1.0), accent, 0.2);
        tCol += office * strip * seg * on * (0.07 + 0.2 * night);
      }
      col = mix(col, tCol, 1.0 - 0.35 * damp * (1.0 - hazeM));
    }
    // the aircraft light: a slow breath, never a flash
    vec2 ap = vec2((fxMid - 0.5) / 17.0 * 1.7778, uv.y - mastTop);
    float breathe = 0.5 + 0.5 * sin(t * 1.4 + rMid * 37.0);
    col += vec3(1.0, 0.16, 0.1) * (exp(-dot(ap, ap) * 9.0e4) * 0.9 + exp(-length(ap) * 140.0) * 0.18) * breathe * (0.25 + 0.75 * night);
  }

  // The chancery itself: a floodlit dome on the old town's roofline, the flag lifting in the wind.
  {
    vec2 dp = vec2((ax - (0.29 - u_pointer.x * 0.019)) * 1.7778, uv.y - (hor + 0.15)) / 1.35;
    if (abs(dp.x) < 0.09 && dp.y > -0.14 && dp.y < 0.16) {
      float drum = sdBox2(dp - vec2(0.0, 0.016), vec2(0.036, 0.016));
      float dome = max(length(dp / vec2(0.034, 0.042) - vec2(0.0, 0.76)) - 1.0, 0.032 - dp.y);
      float lantern = sdBox2(dp - vec2(0.0, 0.083), vec2(0.0045, 0.007));
      float pole = sdBox2(dp - vec2(0.0, 0.11), vec2(0.0009, 0.022));
      float base = sdBox2(dp - vec2(0.0, -0.075), vec2(0.07, 0.075));
      float bld = min(min(min(drum, dome), min(lantern, base)), pole);
      float ia = 1.5 / u_resolution.y / 1.35;
      if (bld < ia) {
        float flood = (0.25 + 0.75 * night) * smoothstep(0.1, 0.0, dp.y) * step(0.0, dp.y);
        vec3 stone = mix(mix(horizon, skyMid, 0.5) * 0.36, vec3(0.95, 0.82, 0.6) * 0.34, flood * 0.8);
        stone *= 0.82 + 0.18 * smoothstep(0.03, -0.03, dp.x); // lit from the left
        stone += vec3(0.08, 0.07, 0.05) * smoothstep(0.002, 0.0, abs(dp.y - 0.032)) * step(abs(dp.x), 0.036); // the cornice
        float colm = step(0.5, fract(dp.x * 140.0 + 0.25)) * step(dp.y, 0.03) * step(0.003, dp.y) * step(abs(dp.x), 0.033);
        stone *= 1.0 - 0.3 * colm; // the drum's columns
        if (dp.y < 0.0) {
          // the chancery block under the dome: tall lit windows behind the old town's roofs
          vec2 cw = vec2(dp.x * 90.0, dp.y * 60.0);
          float cwin = step(0.35, fract(cw.x)) * step(0.3, fract(cw.y)) * step(fract(cw.y), 0.8) * step(abs(dp.x), 0.062);
          stone = mix(mix(horizon, skyMid, 0.5) * 0.3, vec3(0.04, 0.045, 0.06), 0.4) + vec3(1.0, 0.84, 0.6) * cwin * step(0.45, hash21(floor(cw))) * (0.18 + 0.3 * night);
        }
        col = mix(col, stone, aaFill(bld, ia));
      }
      // the flag, waving from the pole top: folds travel along it, darker in their troughs
      vec2 fp = dp - vec2(0.0009, 0.132);
      if (fp.x > 0.0 && fp.x < 0.036) {
        float ph = fp.x * 170.0 - t * 2.4;
        float wave = 0.0022 * sin(ph) * (fp.x / 0.036) + 0.0012 * sin(ph * 1.7 + 1.0) * (fp.x / 0.036);
        float fy = fp.y - wave + fp.x * 0.05;
        if (abs(fy) < 0.011) {
          float shade = 0.72 + 0.28 * cos(ph);
          vec3 cloth = mix(vec3(0.08, 0.14, 0.36), vec3(0.92, 0.86, 0.7), smoothstep(0.0052, 0.0044, length(vec2(fp.x - 0.018, fy)))); // the service's own: navy, a pale seal
          float lit = 0.18 + 0.6 * (0.25 + 0.75 * night) * 0.8;
          col = mix(col, cloth * shade * lit, aaFill(abs(fy) - 0.011, ia) * smoothstep(0.0, 0.002, fp.x));
        }
      }
    }
  }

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

    // Shiny pass: stone courses at each floor and a little shading toward each building's edges
    facade *= 0.86 + 0.14 * smoothstep(0.03, 0.2, min(fxNear, 1.0 - fxNear));
    facade += vec3(0.02, 0.021, 0.026) * smoothstep(0.0025, 0.0, abs(fract((uv.y - 0.085) * 22.0) - 0.06)) * step(uv.y, eaveY - 0.018);
    // the streetlamps light the lower floors from below
    facade += vec3(0.5, 0.36, 0.2) * 0.07 * smoothstep(0.2, 0.1, uv.y) * (0.4 + 0.6 * night);

    // Multi-pane tall embassy windows (3 columns per building)
    vec2 wGrid = vec2((fxNear - 0.08) / 0.84 * 3.0, (uv.y - 0.085) * 22.0);
    vec2 wCell = floor(wGrid);
    vec2 wF = fract(wGrid);
    float wSeed = hash21(vec2(bxNear * 5.0 + wCell.x, wCell.y + 3.0));
    // the ground floor of some buildings is a shop or a café, lit late, under an awning
    bool shop = hash11(bxNear * 9.7 + 1.3) > 0.42 && uv.y < 0.142;
    bool inFacade = fxNear > 0.10 && fxNear < 0.90 && uv.y < eaveY - 0.018 && uv.y > 0.09;
    bool inPane = wF.x > 0.20 && wF.x < 0.80 && wF.y > 0.16 && wF.y < 0.82;
    if (inFacade && shop) {
      float sy = (uv.y - 0.105) / 0.026;
      if (sy > 0.0 && sy < 1.0 && fxNear > 0.13 && fxNear < 0.87) {
        float sh = hash11(bxNear * 4.3 + 0.7);
        vec3 shopCol = sh < 0.5 ? vec3(1.0, 0.74, 0.42) : sh < 0.8 ? vec3(1.0, 0.86, 0.66) : mix(vec3(0.9, 0.95, 1.0), accent, 0.3);
        float mull = step(0.08, fract((fxNear - 0.13) / 0.74 * 4.0)) ;
        float open = 0.5 + 0.5 * step(0.35, hash21(vec2(bxNear, floor(t / 420.0)))); // some close for the night now and then
        facade = mix(facade, shopCol * (0.32 + 0.3 * night) * (0.75 + 0.25 * sy) * open, mull);
      }
      if (sy >= 1.0 && sy < 1.42 && fxNear > 0.11 && fxNear < 0.89) {
        float sh = hash11(bxNear * 6.1 + 2.0);
        vec3 awn = sh < 0.33 ? vec3(0.42, 0.08, 0.08) : sh < 0.66 ? vec3(0.06, 0.24, 0.16) : vec3(0.1, 0.12, 0.3);
        float stripe = step(0.5, fract(fxNear * 38.0));
        awn = mix(awn, vec3(0.75, 0.72, 0.66), stripe * step(0.5, hash11(bxNear * 3.3)) * 0.8);
        float scallop = step(sy, 1.06 + 0.05 * abs(sin(fxNear * 120.0)));
        facade = mix(facade, awn * (0.55 + 0.6 * night) * (1.25 - (sy - 1.0) * 1.5), max(scallop, step(1.06, sy)));
      }
    } else if (inFacade && inPane) {
      // Dark glass recess even for unlit rooms
      facade = mix(facade, skyMid * 0.16, 0.45);
      // Shiny pass: half the rooms keep their light all evening; the rest switch on and off every few minutes
      float lit = step(0.68, wSeed);
      if (hash11(wSeed * 5.3) < 0.5) {
        float per = 240.0 + 480.0 * hash11(wSeed * 13.1);
        float ep = floor((t + wSeed * 997.0) / per);
        lit = step(0.66, hash21(vec2(wSeed * 71.0, ep)));
      }
      if (lit > 0.5) {
        float kind = hash11(wSeed * 29.3);
        float warmHue = hash11(wSeed * 91.7);
        vec3 roomCol = mix(vec3(1.0, 0.79, 0.46), vec3(0.96, 0.88, 0.72), warmHue * 0.45);
        if (kind > 0.9) roomCol = vec3(0.8, 0.9, 0.95); // a cool office strip light
        roomCol = mix(roomCol, accent, 0.16);
        float px = (wF.x - 0.2) / 0.6, py = (wF.y - 0.16) / 0.66;
        // Subtle vertical gradient (brighter toward desk lamp at bottom) + cross sash bar
        float grad = 0.78 + 0.26 * (1.0 - wF.y);
        float sash = (1.0 - smoothstep(0.03, 0.06, abs(wF.x - 0.5))) + (1.0 - smoothstep(0.03, 0.06, abs(wF.y - 0.52)));
        float litAmt = (0.52 + 0.34 * night) * grad;
        vec3 room = roomCol * litAmt;
        if (kind > 0.8 && kind <= 0.9 && lowP < 0.5) {
          // a television: the room takes its slow blue changes
          float tv = 0.55 + 0.45 * noise(vec2(t * 0.9, wSeed * 50.0)) * noise(vec2(t * 2.3 + 4.0, wSeed * 21.0));
          room = mix(vec3(0.35, 0.5, 1.0), vec3(0.75, 0.85, 1.0), 0.3 * tv) * (0.3 + 0.32 * tv) * (0.5 + 0.5 * night);
        }
        // curtains drawn back to the sides, or a blind half down
        float cs = hash11(wSeed * 41.7);
        if (cs > 0.42) {
          float cw = 0.1 + 0.22 * hash11(wSeed * 7.7);
          float cm = max(smoothstep(cw, cw - 0.04, px), smoothstep(1.0 - cw, 1.0 - cw + 0.04, px));
          float folds = 0.78 + 0.22 * sin(px * 70.0 + wSeed * 9.0);
          vec3 fabric = mix(roomCol, vec3(0.9, 0.45, 0.3), 0.35 * step(0.7, cs)) * litAmt * 0.5 * folds;
          room = mix(room, fabric, cm);
        } else if (cs < 0.16) {
          float drop = 0.45 + 0.4 * hash11(wSeed * 3.9);
          float slat = 0.75 + 0.25 * step(0.5, fract(py * 14.0));
          room = mix(room, roomCol * litAmt * 0.42 * slat, step(drop, py));
        }
        // someone crossing the room now and then: a soft silhouette, head and shoulders
        if (kind > 0.55 && kind <= 0.8 && lowP < 0.5) {
          float cyc = 50.0 + 70.0 * hash11(wSeed * 17.3);
          float ph = fract(t * u_pA.y / cyc + wSeed * 7.0);
          float fx = ph * 3.0 - 0.9;
          vec2 q = vec2((px - fx) * 0.78, py);
          float head = length(q - vec2(0.0, 0.6)) - 0.11;
          float shoulders = sdRBox2(q - vec2(0.0, 0.18), vec2(0.17, 0.3), 0.12);
          float fig = min(head, shoulders);
          room = mix(room, room * 0.22, smoothstep(0.03, -0.03, fig) * step(ph, 0.6));
        }
        room *= 1.0 - clamp(sash, 0.0, 0.75);
        // a wrought-iron balcony rail across the bottom of some windows
        if (hash21(vec2(bxNear * 2.0, wCell.y * 3.1)) > 0.62 && wCell.y > 0.5) {
          float rail = max(step(abs(py - 0.3), 0.025), step(abs(fract(px * 7.0) - 0.5), 0.09) * step(py, 0.3));
          room = mix(room, vec3(0.012, 0.012, 0.016), rail * 0.92);
        }
        facade += room;
        // the room's light spills a little onto the stone around it (added below, outside the pane)
      }
    }
    // a soft spill of light around lit windows, so the facade is not a cut-out
    if (inFacade && !inPane && !shop) {
      float nb = step(0.68, wSeed);
      facade += mix(vec3(1.0, 0.79, 0.46), accent, 0.2) * nb * 0.035 * (0.4 + 0.6 * night);
    }
    if (cut > 0.0) {
      // unlit stone and glass; a candle here and there after a while
      vec3 unlit = min(facade, mix(skyTop * 0.3, vec3(0.04, 0.05, 0.075), 0.55) * 1.15 + skyMid * 0.03);
      float cd = step(0.86, hash11(wSeed * 63.0)) * smoothstep(9.0, 11.0, et - wSeed * 4.0);
      if (inFacade && inPane && !shop) unlit += vec3(1.0, 0.55, 0.2) * cd * exp(-length((wF - vec2(0.5, 0.32)) * vec2(1.0, 0.8)) * 6.0) * (0.42 + 0.06 * sin(et * 5.0 + wSeed * 30.0));
      facade = mix(facade, unlit, cut);
    }
    col = facade;
  }

  vec3 unlitRoad = mix(vec3(0.03, 0.035, 0.05), skyTop * 0.16, 0.4);
  // ---- Layer 3: Quiet avenue streetlamps, distant traffic & wet asphalt sheen ----
  float streetY = 0.105;
  if (uv.y < streetY) {
    float roadFade = smoothstep(streetY, 0.0, uv.y);
    vec3 road = mix(vec3(0.03, 0.035, 0.05), skyTop * 0.16, 0.4);
    col = mix(col, road, smoothstep(streetY, streetY - 0.025, uv.y));
    // Soft vertical puddle reflections of building lights when damp
    float refl = (0.28 + damp * 0.55) * (0.7 + 0.3 * sin(ax * 42.0 + sin(uv.y * 85.0 + t * 0.7)));
    col += mix(vec3(0.95, 0.72, 0.38), accent, 0.35) * exp(-abs(uv.y - 0.065) * 18.0) * refl * 0.12 * (0.45 + 0.55 * night);
    // each street lamp's own reflection: a wavering column on the wet road straight below it
    float lx2 = (ax + u_pointer.x * 0.032) * 5.2;
    float wob = 0.035 * sin(uv.y * 170.0 + t * 1.3 + floor(lx2) * 2.3);
    float colW = 0.0035 + 0.006 * (streetY - uv.y) / streetY;
    float lampCol = exp(-pow((fract(lx2) - 0.5 + wob) * 0.32 / colW, 2.0));
    col += vec3(1.0, 0.8, 0.5) * lampCol * smoothstep(streetY, streetY - 0.012, uv.y) * (0.6 + 0.4 * sin(uv.y * 420.0 - t * 0.9)) * (0.12 + 0.4 * damp) * (0.4 + 0.6 * night);
    // Shiny pass: the lit windows above mirrored in long broken streaks down the wet road
    float rxc = (fract(nearX) - 0.08) / 0.84 * 3.0;
    float rcol = floor(rxc);
    float colLit = 0.0;
    if (lowP < 0.5) for (int k = 0; k < 4; k++) colLit += step(0.68, hash21(vec2(bxNear * 5.0 + rcol, float(k) + 4.0)));
    float rw = 0.06 * sin(uv.y * 210.0 + t * 1.1 + bxNear);
    float streakR = exp(-pow((fract(rxc) - 0.5 + rw) * 4.0, 2.0)) * step(0.0, rcol) * step(rcol, 2.0) * step(0.1, fract(nearX)) * step(fract(nearX), 0.9);
    float broken = 0.55 + 0.45 * noise(vec2(ax * 30.0, uv.y * 140.0 - t * 0.6));
    col += mix(vec3(1.0, 0.78, 0.46), accent, 0.2) * streakR * colLit * 0.025 * broken * (0.25 + 0.75 * damp) * (0.3 + 0.7 * night) * smoothstep(0.0, 0.05, uv.y);
    col *= 1.0 - roadFade * 0.22;
    col = mix(col, min(col, unlitRoad * 1.1), cut);
  }

  // Calm avenue streetlamps spaced along the boulevard
  float lampX = (ax + u_pointer.x * 0.032) * 5.2;
  float lFrac = fract(lampX) - 0.5;
  float lDist = length(vec2(lFrac * 0.32, (uv.y - 0.125) * 1.15));
  col += vec3(1.0, 0.80, 0.48) * exp(-lDist * 26.0) * (0.35 + 0.30 * night) * (1.0 - cut);
  col += vec3(1.0, 0.92, 0.74) * smoothstep(0.011, 0.004, lDist) * (0.45 + 0.45 * night) * (1.0 - cut);
  // Shiny pass: the posts under the lamps, and the tram's two wires sagging from post to post
  {
    float pxw = abs(lFrac) / 5.2 * 1.7778; // screen-height units from the post
    float pw = 1.4 / u_resolution.y;
    float post = smoothstep(pw * 1.6, pw * 0.6, pxw) * step(uv.y, 0.122) * step(0.098, uv.y);
    col = mix(col, vec3(0.02, 0.02, 0.026), post * 0.9);
    float sag = 1.0 - pow(2.0 * abs(lFrac), 2.0);
    for (int k = 0; k < 2; k++) {
      float wy = 0.172 - float(k) * 0.006 - 0.011 * sag;
      float wl = smoothstep(pw * 1.2, pw * 0.3, abs(uv.y - wy));
      col = mix(col, vec3(0.025, 0.025, 0.032), wl * 0.6);
      col += vec3(1.0, 0.82, 0.55) * wl * exp(-abs(lFrac) * 9.0) * 0.06 * (0.4 + 0.6 * night); // lamplight along the wire
    }
  }

  // Slow distant car headlights / red taillights gliding quietly along the boulevard
  float carA = fract(ax * 0.65 - t * 0.026 + 0.15) - 0.5;
  float carB = fract(ax * 0.52 + t * 0.021 + 0.62) - 0.5;
  float dCarA = length(vec2(carA * 1.5, (uv.y - 0.095) * 6.5));
  float dCarB = length(vec2(carB * 1.6, (uv.y - 0.088) * 6.5));
  col += vec3(1.0, 0.90, 0.72) * exp(-dCarA * 18.0) * (0.22 + 0.25 * night);
  col += vec3(0.95, 0.28, 0.24) * exp(-dCarB * 18.0) * (0.20 + 0.25 * night);
  // Shiny pass: a tram every five minutes or so (and always after a finished sprint), its pole on the
  // wire and a blue spark where it touches; its light runs along the wet road beneath it.
  {
    float cycT = mod(t, 300.0); // 300 divides the clock's 600 s wrap, so a pass is never cut
    float tramOn = sg > 0.001 ? sg : smoothstep(0.0, 3.0, cycT) * smoothstep(58.0, 55.0, cycT) * u_pA.y;
    float tramX = sg > 0.001 ? -0.25 + ss * 0.048 : 1.3 - cycT * 0.028;
    if (tramOn > 0.001) {
      float tx = ax - tramX;
      if (abs(tx) < 0.1 && uv.y > 0.068 && uv.y < 0.1) {
        float win = step(0.3, fract(tx * 70.0)) * step(uv.y, 0.093) * step(0.076, uv.y);
        vec3 body = vec3(0.05, 0.06, 0.08) + vec3(1.0, 0.82, 0.55) * win * (0.55 + 0.35 * night);
        body += vec3(0.7, 0.12, 0.08) * 0.25 * step(uv.y, 0.073); // its red skirt
        col = mix(col, body, tramOn * smoothstep(0.1, 0.095, abs(tx)));
      }
      // the trolley pole, leaning back to the lower wire
      vec2 tp = vec2(tx * 1.7778, uv.y);
      float tw = 1.3 / u_resolution.y;
      float poleD = sdSeg2(tp, vec2(0.02, 0.1), vec2(0.075, 0.161));
      col = mix(col, vec3(0.03, 0.03, 0.04), smoothstep(tw * 1.5, tw * 0.4, poleD) * tramOn);
      float sparkOn = step(0.9, hash11(floor(t * 9.0) + 3.7)) * u_pA.y;
      float sd = length(tp - vec2(0.075, 0.162));
      col += vec3(0.6, 0.75, 1.0) * (exp(-sd * 900.0) * 1.2 + exp(-sd * 120.0) * 0.12) * sparkOn * tramOn;
      col += vec3(1.0, 0.8, 0.5) * exp(-abs(uv.y - 0.06) * 30.0) * exp(-tx * tx * 120.0) * 0.12 * tramOn; // its light on the wet road
    }
  }

  if (ev > 0.5 && ev < 1.5) col = mix(col, evMotorcade(col, (uv.x - 0.5) * asp, uv.y, asp * 0.5, et, night, 1.5 / u_resolution.y), evA);
  if (ev > 5.5) {
    // the courier goes up the tallest building opposite the middle of the window
    float midB = floor((0.5 + u_pointer.x * 0.026) * 12.5), tall = -1.0, at = midB;
    for (int i = -1; i <= 1; i++) { if (asp < 0.8 && i != 0) continue; float r = hash11((midB + float(i)) * 3.17 + 11.4); if (r > tall) { tall = r; at = midB + float(i); } }
    if (bxNear == at) {
      vec4 lc = evLift(vec2((fxNear - 0.5) / 12.5 * asp / aw, uv.y), eaveY, nearTop, et, vec3(1.0, 0.72, 0.42), skyMid, 1.5 / u_resolution.y);
      col = mix(col, lc.rgb, lc.a * evA);
    }
  }
  if (ev > 4.5 && ev < 5.5) col = mix(col, evPlane(col, vec2((uv.x - 0.5) * asp, uv.y), asp * 0.5, et, skyMid, vec3(1.0, 0.72, 0.42), 1.5 / u_resolution.y), evA);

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
    // beads near the lamp's reflection catch its warm light
    vec2 lg = vec2((uv.x - 0.5) * asp - (-asp * 0.5 + 0.2 * clamp(aw, 0.6, 1.0)), uv.y - 0.27);
    col += glassSpec * droplets * (0.24 + 0.5 * exp(-dot(lg, lg) * 30.0) * (0.4 + 0.6 * night));
  }

  // ---- Shiny pass: out-of-focus lights on the wet glass, and a breath of mist low on the pane ----
  if (damp > 0.1) {
    if (lowP < 0.5 && uv.y < 0.52) {
      vec2 bp = vec2(uv.x * asp, uv.y) * 7.0;
      vec2 bi = floor(bp);
      vec2 bf = fract(bp) - 0.5;
      float bh = hash21(bi + 31.0);
      if (bh > 0.6) {
        vec2 o = (vec2(hash21(bi + 7.0), hash21(bi + 13.0)) - 0.5) * 0.3;
        float r = 0.16 + 0.17 * hash21(bi + 3.0);
        float d = length(bf - o);
        float disc = smoothstep(r, r - 0.03, d);
        float rim = smoothstep(r - 0.08, r - 0.015, d) * disc;
        vec3 bc = bh > 0.93 ? vec3(1.0, 0.3, 0.25) : bh > 0.84 ? vec3(0.85, 0.9, 1.0) : vec3(1.0, 0.76, 0.45);
        float drift = 0.75 + 0.25 * sin(t * 0.15 + bh * 40.0);
        col += bc * (disc * 0.55 + rim * 0.6) * 0.06 * smoothstep(0.1, 0.6, damp) * (0.25 + 0.75 * night) * smoothstep(0.52, 0.2, uv.y) * drift;
      }
    }
    float mist = uv.y > 0.24 ? 0.0 : smoothstep(0.24, 0.055, uv.y) * (lowP > 0.5 ? 0.8 : 0.6 + 0.4 * fbm(vec2(uv.x * asp * 4.0, uv.y * 9.0 + t * 0.01)));
    col = mix(col, mix(horizon, vec3(0.5, 0.55, 0.62), 0.5) * 0.3, mist * 0.16 * smoothstep(0.1, 0.6, damp));
  }

  // the cat, on the ledge just outside the glass
  if (ev > 3.5 && ev < 4.5) col = mix(col, evCat(col, vec2((uv.x - 0.5) * asp, uv.y), asp * 0.5, et, vec3(1.0, 0.72, 0.42) * (0.7 + 0.3 * night), 1.5 / u_resolution.y), evA);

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

  // ---- On the sill (V4V-16): a green banker's lamp, the embassy mug and a small plant ----
  float os = clamp(aw, 0.6, 1.0);
  vec2 Q = vec2(mx, uv.y);
  float oa = 1.2 / u_resolution.y / os;
  vec3 warm = vec3(1.0, 0.72, 0.42) * (0.55 + 0.3 * night) * (1.0 + 0.6 * sg);
  vec2 L = (Q - vec2(-asp * 0.5 + 0.15 * os, 0.052)) / os;
  // the lamp's faint ghost in the glass, up and to the right of it
  vec2 gq = (L - vec2(0.07, 0.24)) / vec2(0.075, 0.03);
  col += vec3(0.55, 0.75, 0.45) * exp(-dot(gq, gq) * 1.2) * 0.035 * (0.3 + 0.7 * night) + warm * exp(-dot(gq + vec2(0.0, 1.4), gq + vec2(0.0, 1.4)) * 2.5) * 0.03;
  if (abs(L.x) < 0.1 && L.y < 0.24) {
    vec3 brass = vec3(0.55, 0.42, 0.2) * (0.12 + 0.55 * warm * smoothstep(0.03, -0.03, L.x));
    float base = sdRBox2(L - vec2(0.0, 0.007), vec2(0.04, 0.007), 0.005);
    float stem = sdBox2(L - vec2(0.0, 0.09), vec2(0.0032, 0.083));
    float rimB = sdBox2(L - vec2(0.0, 0.171), vec2(0.074, 0.0035));
    float shade = max((length((L - vec2(0.0, 0.171)) / vec2(0.07, 0.036)) - 1.0) * 0.036, 0.171 - L.y);
    float chain = max(abs(L.x - 0.045) - 0.0008, abs(L.y - 0.152) - 0.017);
    float bead = length(L - vec2(0.045, 0.134)) - 0.0028;
    col = mix(col, brass, aaFill(min(min(base, stem), min(chain, bead)), oa));
    vec3 glass = vec3(0.02, 0.1, 0.05) + vec3(0.1, 0.4, 0.18) * 0.18 * (0.6 + 0.4 * night) * smoothstep(0.171, 0.21, L.y);
    glass += vec3(0.5, 0.8, 0.55) * 0.08 * exp(-pow((L.y - 0.197) * 90.0, 2.0)) * smoothstep(0.06, 0.0, abs(L.x + 0.02)); // highlight
    col = mix(col, glass, aaFill(shade, oa));
    col = mix(col, brass * 1.3, aaFill(rimB, oa));
    // light under the shade, and its pool on the sill
    col += warm * 0.5 * exp(-pow((L.y - 0.163) * 160.0, 2.0)) * smoothstep(0.075, 0.03, abs(L.x));
    col += warm * 0.16 * exp(-length((L - vec2(0.0, 0.02)) * vec2(1.0, 3.0)) * 18.0) * step(L.y, 0.0);
  }
  vec2 M = (Q - vec2(-asp * 0.5 + 0.33 * os, 0.052)) / os;
  if (abs(M.x) < 0.04 && M.y < 0.15) {
    float cup = sdRBox2(M - vec2(0.0, 0.024), vec2(0.018, 0.024), 0.003);
    float handle = max(abs(length(M - vec2(0.02, 0.026)) - 0.01) - 0.0028, 0.016 - M.x);
    vec3 cream = vec3(0.86, 0.82, 0.74) * (0.1 + 0.6 * warm * smoothstep(0.03, -0.025, M.x));
    cream = mix(cream, vec3(0.1, 0.16, 0.3) * (0.15 + 0.5 * warm), step(abs(M.y - 0.031), 0.004) * step(abs(M.x), 0.018)); // its band
    col = mix(col, cream, aaFill(min(cup, handle), oa));
    // steam, two thin wisps
    float sy = M.y - 0.05;
    if (sy > 0.0) {
      float dens = 0.0;
      for (int i = 0; i < 2; i++) {
        float fi = float(i);
        float off = (fi - 0.5) * 0.008 + sin(sy * 70.0 - t * 1.1 + fi * 2.0) * (0.002 + 0.05 * sy);
        dens += exp(-pow((M.x - off) / (0.0018 + 0.03 * sy), 2.0));
      }
      dens *= smoothstep(0.0, 0.012, sy) * smoothstep(0.09, 0.02, sy) * (0.55 + 0.45 * noise(vec2(M.x * 160.0, sy * 50.0 - t * 0.8)));
      col += vec3(0.85, 0.85, 0.82) * dens * 0.08 * (0.6 + 0.4 * night);
    }
  }
  vec2 Pn = (Q - vec2(asp * 0.5 - 0.3 * os, 0.052)) / os;
  if (abs(Pn.x) < 0.07 && Pn.y < 0.13) {
    float pot = max(abs(Pn.x) - (0.016 + 0.006 * Pn.y / 0.032), abs(Pn.y - 0.016) - 0.016);
    pot = min(pot, sdBox2(Pn - vec2(0.0, 0.033), vec2(0.024, 0.004)));
    vec3 clay = vec3(0.42, 0.2, 0.11) * (0.12 + 0.3 * warm * smoothstep(0.02, -0.02, Pn.x)) + skyMid * 0.04;
    col = mix(col, clay, aaFill(pot, oa));
    float leaf = 9.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float a = 1.5708 + (fi - 2.5) * 0.34 + sin(t * 0.3 + fi) * 0.02;
      vec2 dir = vec2(cos(a), sin(a));
      float ln = 0.05 + 0.025 * hash11(fi * 4.1 + 1.0);
      vec2 lp = Pn - vec2(0.0, 0.036);
      float sL = clamp(dot(lp, dir) / ln, 0.0, 1.0);
      vec2 c = dir * ln * sL - vec2(0.0, 0.012 * sL * sL * abs(fi - 2.5));
      leaf = min(leaf, length(lp - c) - 0.0075 * sin(3.1416 * sL));
    }
    col = mix(col, vec3(0.04, 0.12, 0.06) + skyMid * 0.05 + warm * 0.03, aaFill(leaf, oa));
  }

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
  float px = 1.0 / u_resolution.y;
  float rib = mix(0.0045, 0.0012, s) * (len / 0.24);
  // v5.3: wispy, like Poolside's palm: a dense comb of thin leaflets raked back along the rib, each tapering
  // to a point, instead of a saw-toothed edge
  float below = (tang.x * (p.y - c.y) - tang.y * (p.x - c.x)) * sign(tang.x + 1e-4) < 0.0 ? 1.0 : 0.0;
  float W = len * 0.17 * sin(3.14159 * pow(s, 0.8)) * smoothstep(1.0, 0.9, s);
  float wl = W * mix(0.55, 1.0, below) * (0.8 + 0.2 * hash11(floor(s * 28.0) + ang * 13.0));
  float kf = 28.0;
  float k = s * kf + d / max(W, 1e-4) * 1.6;
  float duty = 0.96 - 0.7 * pow(clamp(d / max(wl, 1e-4), 0.0, 1.0), 0.8);
  float ak = px * (kf / len + 2.2 / max(W, 1e-4)) * 0.6 + 0.01;
  float lf = smoothstep(duty + ak, duty - ak, fract(k)) * smoothstep(0.0, ak, fract(k)) * smoothstep(wl + px, wl - px, d);
  float ribC = smoothstep(rib + px, rib - px * 0.5, d);
  return max(lf, ribC) * step(s, 0.995);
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

uniform float u_veranda; // 0..1: Bossa Nova's Consulate Veranda (VD3), put away while on call

// A few birds in a loose line: x0, y0 the leader (uv), ss the clock that moves them.
vec3 tcBirds(vec3 col, vec2 uv, float asp, float x0, float y0, float ss, int n, float k) {
  for (int i = 0; i < 5; i++) {
    if (i >= n) break;
    float fi = float(i);
    vec2 bc = vec2(x0 + fi * 0.035 * (1.0 + 0.3 * sin(fi * 3.1)), y0 + 0.025 * sin(fi * 2.3) + 0.004 * sin(ss * 0.7 + fi));
    vec2 bq = vec2((uv.x - bc.x) * asp, uv.y - bc.y) * 260.0;
    float flap = sin(ss * 6.0 + fi * 1.7) * 0.6;
    float wing = abs(bq.y - abs(bq.x) * (0.55 + flap * 0.5));
    float bird = smoothstep(1.2, 0.4, wing) * step(abs(bq.x), 3.2);
    col = mix(col, vec3(0.05, 0.06, 0.08), bird * k * 0.8);
  }
  return col;
}

// The Consulate Veranda: a stone balustrade along the bottom, café string lights overhead and the
// lights of the bay coming on across the water. P in screen heights.
vec3 tcVeranda(vec3 col, vec2 uv, vec2 P, float asp, float hor, float t, float night, vec3 sunCol, vec3 horizon, float k) {
  float lit = 0.3 + 0.7 * smoothstep(0.0, 0.6, night + 0.15); // the bulbs and the bay read strongest from dusk on
  // the far shore, all along the horizon, and their wavering reflections
  float hx = uv.x * asp * 70.0;
  float hid = floor(hx);
  float hr = hash11(hid * 3.71 + 9.0);
  if (abs(uv.y - hor - 0.003) < 0.006) {
    vec2 hd = vec2((fract(hx) - 0.5) / 70.0, uv.y - hor - 0.002 - hr * 0.003);
    col += vec3(1.0, 0.74, 0.42) * exp(-dot(hd, hd) * 2.4e6) * step(0.55, hr) * lit * k * (0.85 + 0.15 * sin(t * 0.6 + hr * 30.0));
  }
  if (uv.y < hor && uv.y > hor - 0.035) {
    float wob = sin((hor - uv.y) * 240.0 + t * 1.1 + hid) * 0.14;
    float dpt = hor - uv.y;
    col += vec3(1.0, 0.72, 0.4) * smoothstep(0.18, 0.0, abs(fract(hx) - 0.5 + wob)) * step(0.72, hr) * smoothstep(0.035, 0.0, dpt) * (0.5 + 0.5 * sin(dpt * 900.0 + hr * 20.0)) * lit * k * 0.14;
  }
  // two strings of bulbs, sagging across the top, swaying a little
  vec3 bulbC = vec3(1.0, 0.72, 0.38);
  for (int s = 0; s < 2; s++) {
    float fs = float(s);
    float x0 = fs < 0.5 ? -0.05 : asp * 0.32, x1 = asp + 0.06;
    float top = fs < 0.5 ? 0.975 : 0.9, sag = fs < 0.5 ? 0.1 : 0.07;
    if (P.x < x0 - 0.08 || P.x > x1 + 0.08 || P.y < top - sag - 0.1 || P.y > top + 0.08) continue;
    float xm = (x0 + x1) * 0.5, hs = (x1 - x0) * 0.5;
    float sw = sin(t * 0.45 + fs * 2.0) * 0.004;
    float u = (P.x - xm) / hs;
    float wy = top - sag * (1.0 - u * u) + sw * (1.0 - u * u);
    col = mix(col, vec3(0.04, 0.035, 0.04), smoothstep(0.0022, 0.0008, abs(P.y - wy)) * step(x0, P.x) * k * 0.9);
    float sp = 0.068;
    float bx = clamp((floor((P.x - x0) / sp) + 0.5) * sp, 0.5 * sp, floor((x1 - x0) / sp - 0.5) * sp + 0.5 * sp) + x0;
    float bu = (bx - xm) / hs;
    vec2 bp = vec2(bx, top - sag * (1.0 - bu * bu) + sw * (1.0 - bu * bu) - 0.013);
    vec2 bd = P - bp;
    float hb = hash11(floor((P.x - x0) / sp) + fs * 31.0);
    float glowK = lit * (0.94 + 0.06 * sin(t * 0.7 + hb * 20.0)) * k;
    col = mix(col, vec3(0.05), smoothstep(0.004, 0.002, length(bd - vec2(0.0, 0.008))) * k); // the socket
    col += bulbC * (smoothstep(0.0065, 0.004, length(bd / vec2(1.0, 1.25))) * 1.3 + exp(-dot(bd, bd) / 0.0006) * 0.34) * glowK;
  }
  // the balustrade
  if (P.y < 0.225) {
    vec3 stoneL = mix(horizon * 0.36 + sunCol * 0.26, vec3(0.05, 0.048, 0.07), night) + bulbC * 0.1 * lit;
    vec3 stone = vec3(0.44, 0.27, 0.2) * stoneL;
    float m = 0.0;
    vec3 c = stone;
    if (P.y > 0.188) { // the rail, its top catching the light
      m = smoothstep(0.226, 0.223, P.y);
      c = stone * (1.0 + 0.35 * smoothstep(0.205, 0.222, P.y));
      c += (sunCol * (1.0 - night) * 0.25 + bulbC * 0.25 * lit) * smoothstep(0.217, 0.222, P.y);
      c *= 1.0 - 0.35 * smoothstep(0.196, 0.188, P.y);
    } else if (P.y < 0.032) { // the plinth
      m = 1.0;
      c = stone * (0.82 + 0.18 * smoothstep(0.0, 0.03, P.y));
      c *= 1.0 - 0.3 * smoothstep(0.026, 0.032, P.y);
    } else { // vase-shaped balusters
      float bs = 0.072;
      float lx = (fract(P.x / bs + 0.5) - 0.5) * bs;
      float yy = (P.y - 0.032) / 0.156;
      float w = 0.0085 + 0.0095 * exp(-pow((yy - 0.33) * 4.0, 2.0)) + 0.003 * smoothstep(0.85, 1.0, yy) + 0.004 * smoothstep(0.1, 0.0, yy);
      m = smoothstep(w + 0.0012, w - 0.0012, abs(lx));
      c = stone * (0.7 + 0.4 * smoothstep(w, -w, lx)); // rounded: lit from the left
    }
    col = mix(col, c, m * k);
  }
  return col;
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
    // v5.3: by day a warmer, brighter golden core that falls off a little toward the rim
    vec3 sunDisc = mix(sunCol, vec3(1.0, 0.76, 0.38), 0.55) * 1.3 + vec3(1.0, 0.86, 0.56) * 0.35 * pow(limb, 1.5);
    vec3 disc = mix(sunDisc, discCol * 1.15, night);
    col = mix(col, disc * shade, smoothstep(sunRadius + 0.004, sunRadius - 0.004, sd));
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
    // the shallows: turquoise and gold over the sand, and a lace of surf rolling in along the bottom
    float shoal = smoothstep(0.16, 0.02, uv.y) * (1.0 - 0.75 * night);
    if (shoal > 0.0) {
      vec3 shallow = mix(vec3(0.16, 0.66, 0.62), mix(sunCol, vec3(0.95, 0.8, 0.5), 0.5), 0.35 + 0.3 * smoothstep(0.06, 0.0, uv.y));
      col = mix(col, shallow * (0.75 + 0.35 * u_sky.z), shoal * 0.55);
      float roll = fract(t * 0.045);
      float yf = 0.018 + roll * 0.07 + 0.008 * sin(ax * 11.0 + t * 0.3) + 0.004 * sin(ax * 29.0 - t * 0.2);
      float lace = noise(vec2(ax * 70.0, uv.y * 90.0 - t * 0.4));
      float foam = smoothstep(0.006, 0.0, abs(uv.y - yf)) * (0.55 + 0.45 * lace) + smoothstep(0.0, -0.03, uv.y - yf) * smoothstep(0.68, 0.85, lace) * 0.28;
      foam *= smoothstep(1.0, 0.75, roll) * smoothstep(0.0, 0.15, roll) * (1.0 - u_veranda);
      col = mix(col, mix(vec3(0.95, 0.96, 0.94), vec3(0.45, 0.5, 0.62), night), clamp(foam, 0.0, 1.0) * shoal * 1.1);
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

  // a sailboat or two, far out, drifting along the horizon
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float bx = fract(0.27 + fi * 0.46 + t * 0.0011 * (1.0 + fi * 0.5)) * 1.3 - 0.15;
    vec2 bq = vec2((uv.x - bx) * asp, uv.y - hor + 0.001) * (1.0 + fi * 0.35);
    if (abs(bq.x) < 0.02 && bq.y > -0.004 && bq.y < 0.03) {
      float hull = max(abs(bq.x) - 0.009 + bq.y * 0.6, abs(bq.y - 0.0005) - 0.0022);
      float sail = max(max(-bq.x - 0.0005, bq.x - 0.0085 + (bq.y - 0.003) * 0.32), max(0.0035 - bq.y, bq.y - 0.027 + bq.x * 2.0));
      float jib = max(max(bq.x + 0.0007, -bq.x - 0.0055 + (bq.y - 0.003) * 0.22), max(0.0035 - bq.y, bq.y - 0.021 - bq.x * 1.4));
      float aa = 0.0015;
      vec3 sailC = mix(mix(horizon, vec3(0.95, 0.92, 0.86), 0.55), vec3(0.08, 0.1, 0.16), night);
      col = mix(col, sailC, smoothstep(aa, -aa, min(sail, jib)) * 0.9);
      col = mix(col, mix(skyTop * 0.35, vec3(0.03), night), smoothstep(aa, -aa, hull));
      col += vec3(1.0, 0.85, 0.6) * exp(-dot(bq - vec2(0.0, 0.028), bq - vec2(0.0, 0.028)) * 6e5) * night * 0.8; // masthead light
    }
  }
  // now and then a few birds cross over the bay
  float bph = fract(t / 83.0 + 0.6);
  if (bph < 0.3) col = tcBirds(col, uv, asp, 1.12 - bph * 4.2, hor + 0.2, t, 3, 1.0 - night * 0.6);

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
  float fr = 0.0, frO = 0.0;
  vec2 toSun = normalize(vec2((sunPos.x - uv.x) * asp, sunPos.y - uv.y)) * 0.008;
  if (dot(cp, cp) < (len * 1.25) * (len * 1.25)) {
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float a = -0.55 + fi * 0.612 + sin(fi * 2.3) * 0.1 + sway * (1.0 + fi * 0.25);
      float up = sin(a);
      float L = len * (0.82 + 0.18 * hash11(fi * 3.7 + 1.0)) * (0.8 + 0.2 * max(up, 0.0));
      fr = max(fr, palmFrond(cp, a, L, L * (0.40 - 0.16 * up)));
      if (fr > 0.01) frO = max(frO, palmFrond(cp + toSun * 0.35, a, L, L * (0.40 - 0.16 * up))); // the same frond, a short step toward the sun (fine leaflets: a fine rim)
    }
    fr = max(fr, smoothstep(0.02, 0.012, length(cp)) * (len / 0.25));
  }
  float trunkO = smoothstep(trunkW + 0.002, trunkW - 0.001, abs(P.x + toSun.x - trunkX)) * step(P.y, crown.y);
  float sil = clamp(max(trunk, fr), 0.0, 1.0);
  col = mix(col, vec3(0.02, 0.04, 0.07), sil * 0.94);
  // the edges that face the low sun glow gold
  float rim = clamp(sil - max(trunkO, frO), 0.0, 1.0);
  col += mix(sunCol, vec3(1.0, 0.78, 0.4), 0.4) * rim * (1.0 - night) * (0.5 + 0.35 * smoothstep(0.6, 0.2, u_sky.z));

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
    col = tcBirds(col, uv, asp, 1.15 - ss * 0.045, hor + 0.16, ss, 5, sg);
  }

  if (u_onCall > 0.001) col = onCallBeach(col, P, asp, t, sunCol, horizon, accent);
  if (u_veranda > 0.001) col = tcVeranda(col, uv, P, asp, hor, t, night, sunCol, horizon, u_veranda);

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
  col += mix(accent, sunCol, 0.3) * exp(-ribbonDist * 13.0) * curtain * 0.56 * smoothstep(0.35, 0.9, night) * (0.5 + u_energy * 0.4 + u_highs * 0.3); // only once it is properly dark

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
      // aerial perspective, then mist pooled at the foot of each range and drifting sideways. v5.3: the mist
      // is a warped, two-octave field in x and height, and its top wanders, so it drifts in irregular wisps
      // behind the peaks instead of an even row of pale blobs.
      vec3 layer = mix(hazeCol, rock, mix(0.44, 0.97, pow(f, 0.8)));
      float lift = (fbmr(vec2(x * 0.32 + fi * 5.1, fi * 2.0 + t * 0.003)) - 0.5) * amp * 0.6;
      float pool = exp(-max(suv.y - (baseY - amp * 0.42 + lift), 0.0) * (15.0 + fi * 4.0));
      float drift = 0.5;
      if (pool > 0.02) {
        vec2 mq = vec2(x * 1.1 - t * 0.02 * (1.0 + fi * 0.4), suv.y * (9.0 + fi * 2.0) + fi * 3.0);
        float wq = fbmr(mq * 0.45 + vec2(t * 0.004, fi * 1.7));
        drift = fbmr(mq + vec2(wq * 1.8, wq * 0.7)) * 0.65 + fbmr(mq * 2.4 + vec2(-t * 0.015, wq * 2.0)) * 0.35;
      }
      float mist = pool * (0.12 + 1.05 * smoothstep(0.3, 0.72, drift));
      layer = mix(layer, hazeCol * (0.92 + 0.2 * drift), clamp(mist * (1.0 - 0.5 * f) * (0.75 + u_rain * 0.4), 0.0, 0.85));
      float edge = smoothstep(0.0, 0.0022, below);
      col = mix(col, layer, edge);
    }
  }

  // a little lakeside pavilion on stilts, lantern lit (drawn in mirror space, so the lake reflects it)
  vec2 pv = vec2((sax - 0.24) * 1.7778, suv.y - lakeY);
  vec3 lanternC = vec3(1.0, 0.66, 0.32);
  if (abs(pv.x) < 0.04 && pv.y > -0.002 && pv.y < 0.05) {
    float stilts = max(abs(abs(pv.x) - 0.011) - 0.0012, pv.y - 0.008);
    float floorD = sdBox2(pv - vec2(0.0, 0.009), vec2(0.016, 0.0014));
    float posts = max(abs(abs(pv.x) - 0.012) - 0.001, abs(pv.y - 0.0165) - 0.0075);
    float rw = 0.026 - (pv.y - 0.024) * 0.9 + 0.006 * smoothstep(0.012, 0.026, abs(pv.x)) * step(pv.y, 0.027);
    float roof = max(abs(pv.x) - rw, max(0.023 - pv.y, pv.y - 0.038 + abs(pv.x) * 0.25));
    float sil = min(min(stilts, floorD), min(posts, roof));
    vec3 dark = mix(skyTop * 0.12, vec3(0.02, 0.025, 0.03), 0.6);
    col = mix(col, dark, smoothstep(0.0012, -0.0006, sil));
    vec2 lq = pv - vec2(0.0, 0.016);
    col += lanternC * (smoothstep(0.004, 0.0025, length(lq / vec2(1.0, 1.3))) * 1.4 + exp(-dot(lq, lq) * 9000.0) * 0.35) * (0.45 + 0.55 * night);
  }

  // a pair of cranes gliding high over the valley, now and then
  float cph = fract(t / 97.0 + 0.15);
  if (!isWater && cph < 0.35 && uv.y > lakeY + 0.25) {
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 cc = vec2(1.12 - cph * 3.6 + fi * 0.045, 0.7 + 0.02 * fi + 0.012 * sin(cph * 9.0 + fi));
      vec2 cq = vec2((uv.x - cc.x) * asp, uv.y - cc.y) * 170.0;
      float flap = sin(t * 1.4 + fi * 2.0) * 0.45;
      float wing = abs(cq.y - abs(cq.x + 0.3) * (0.35 + flap * 0.4)) - 0.25;
      wing = max(wing, abs(cq.x + 0.3) - 3.4);
      float body = max(abs(cq.y + 0.15) - 0.22, abs(cq.x) - 2.6); // the long neck ahead, the legs trailing
      float crane = smoothstep(0.6, -0.2, min(wing, body));
      col = mix(col, mix(skyMid * 0.35, vec3(0.04), 0.5), crane * 0.75);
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
    // the pavilion lantern's reflection: one wavering column
    float pwob = sin(wd * 380.0 + t * 1.6) * 0.0018;
    float pcol = exp(-pow(((uv.x - 0.5) * aw + 0.5 - 0.24 + pwob) * 1.7778 * 260.0, 2.0));
    col += lanternC * pcol * smoothstep(0.12, 0.0, wd) * (0.6 + 0.4 * sin(wd * 900.0 - t * 1.2)) * 0.32 * (0.45 + 0.55 * night);
    // a drop now and then: slow rings spreading on the still water
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float per = 7.0 + fi * 2.3;
      float cyc = t / per + fi * 0.37;
      float ph = fract(cyc);
      float cid = floor(cyc) + fi * 17.0;
      vec2 dc = vec2(0.12 + 0.76 * hash11(cid * 1.7), lakeY - 0.03 - 0.16 * hash11(cid * 3.1 + 2.0));
      float persp = 0.35 + (lakeY - dc.y) * 4.0;
      vec2 dq = vec2((uv.x - dc.x) * asp, (uv.y - dc.y) * 3.2) / persp;
      float dr = length(dq);
      float ring = exp(-pow((dr - ph * 0.07) / 0.0022, 2.0)) + 0.5 * exp(-pow((dr - ph * 0.045) / 0.0018, 2.0)) * step(0.2, ph);
      col += hazeCol * ring * pow(1.0 - ph, 2.0) * 0.2;
    }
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

  // the tea house: the edge of its timber eave along the top-left, the tip turned up
  float eL = min(0.4 * asp, 0.72);
  float es = P.x / eL;
  float yU = 0.958 + 0.03 * pow(clamp(es, 0.0, 1.0), 5.0); // underside of the eave
  if (es < 1.04 && uv.y > yU - 0.02) {
    float tipCut = step(es, 1.0 + (uv.y - yU) * 0.5);
    vec3 timber = mix(skyTop * 0.08, vec3(0.025, 0.018, 0.015), 0.7);
    float under = uv.y - yU;
    // rafter tails along the underside, each a short block pointing down the slope
    float tails = step(abs(fract(es * 16.0) - 0.5), 0.14) * smoothstep(-0.012, -0.0105, under) * step(under, 0.0) * step(es, 0.9);
    float fascia = smoothstep(-0.0012, 0.0008, under) * tipCut;
    vec3 eave = timber * (0.8 + 0.2 * step(0.5, fract(under * 55.0 + es * 3.0)));                   // tile courses on the roof
    eave = mix(eave, timber * 1.7 + vec3(0.07, 0.04, 0.02) * (0.25 + 0.75 * night), smoothstep(0.02, 0.016, under)); // the fascia board, warmed from inside
    col = mix(col, eave, fascia);
    col = mix(col, timber, tails);
  }
  // a paper lantern hangs from it on a cord
  float lsx = 0.72 * eL;
  float lsy = 0.958 + 0.03 * pow(0.72, 5.0);
  vec2 lc = vec2(lsx + sin(t * 0.4) * 0.002, lsy - 0.12);
  if (abs(P.x - lc.x) < 0.04 && uv.y > lc.y - 0.04 && uv.y < lsy + 0.002) {
    float cord = max(abs(P.x - mix(lsx, lc.x, (lsy - uv.y) / 0.12)) - 0.0011, uv.y - lsy);
    vec2 lq = P - lc;
    float body = length(lq / vec2(1.0, 1.25)) - 0.016;
    float caps = sdBox2(vec2(lq.x, abs(lq.y) - 0.02), vec2(0.008, 0.0025));
    vec3 warmL = vec3(1.0, 0.62, 0.3);
    float glowK = 0.35 + 0.65 * smoothstep(0.1, 0.7, night);
    vec3 paper = warmL * glowK * (0.9 + 0.3 * smoothstep(0.016, 0.0, abs(lq.x))) * (1.0 - 0.18 * step(0.5, fract(lq.y * 160.0)));
    col = mix(col, vec3(0.03, 0.022, 0.02), smoothstep(0.001, 0.0, min(cord, caps)));
    col = mix(col, paper, smoothstep(0.0012, -0.0008, body));
    col += warmL * exp(-dot(lq, lq) * 900.0) * 0.18 * glowK;
  }

  return col;
}
`,
  `
uniform vec4 u_neonE; // the airship: on (0/1), progress across 0..1, which notice (0/1), direction (+1/-1)
uniform vec4 u_neonS; // wetness 0..1 (rain), low power, motion (0 under reduced motion), kick envelope 0..1 (-1: no beat)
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
  float bH0 = hor + 0.02 + pow(hash11(bid * 2.31), 1.6) * 0.16;
  float centerDip = 1.0 - 0.62 * exp(-pow((ax - 0.5) * 4.6, 2.0));
  float bH = hor + (bH0 - hor) * centerDip;
  // a spire with a blinking red light on some tall towers. A narrow screen (a phone held upright)
  // sees only the dipped middle of the skyline, about eight towers, and the roll could leave it with
  // none: there every tower that is tall before the dip gets one (three on a phone, four on a tablet)
  bool spire0 = aw < 0.6 ? bH0 > hor + 0.085 : hash11(bid * 5.7) > 0.8 && bH > hor + 0.09;
  if (spire0) {
    // a spire with a blinking red light
    float sx = (bWidthGap - 0.52) / 26.0 / aw * asp;
    // bigger and brighter (owner, 18 Dec 2026): on a narrow screen they grow further, and never below a few pixels
    float bk = mix(1.7, 1.25, smoothstep(0.3, 1.0, aw));
    float px = 1.0 / u_resolution.y;
    float sw = max(0.0012 * bk, 1.0 * px);
    float sh = 0.035 * mix(1.25, 1.0, smoothstep(0.3, 1.0, aw));
    float spire = step(abs(sx), sw) * step(bH, uv.y) * step(uv.y, bH + sh);
    if (spire > 0.0) return vec4(skyTop * 0.25, 1.0);
    float blink = smoothstep(0.0, 0.08, fract(t * 0.45 + hash11(bid))) * smoothstep(0.4, 0.25, fract(t * 0.45 + hash11(bid)));
    // with the music, the beacons flash on the kick instead (a soft rise and fall, never a hard strobe)
    if (u_neonS.w >= 0.0) blink = 0.42 + 0.58 * u_neonS.w * (0.75 + 0.25 * hash11(bid * 3.3));
    float dd = length(vec2(sx, uv.y - bH - sh - 0.002 * bk));
    float core = max(0.0034 * bk, 3.0 * px);
    // the halo fades out before the edge of this tower's column, so it never shows as a box
    float hw = 0.48 / 26.0 / aw * asp;
    float halo = exp(-dd * 55.0 / bk) * 0.75 * (1.0 - smoothstep(0.45 * hw, 0.92 * hw, abs(sx)));
    glow += vec3(1.0, 0.1, 0.12) * (exp(-dd * dd / (core * core)) * 3.4 + halo) * blink;
    glow += vec3(1.0, 0.55, 0.5) * exp(-dd * dd / (core * core * 0.2)) * 1.4 * blink; // a hot centre, so it reads as a lamp
  }
  // Shiny pass: a neon billboard on the roof of some towers, framed in light, with bars of colour
  // sliding slowly across it; its glow spills onto the sky around it.
  float bbK = hash11(bid * 8.13 + 2.0);
  if (!spire0 && bbK > 0.55 && bH > hor + 0.04) {
    float bw = 0.36;
    float bx = (bWidthGap - 0.52) / bw;
    float by = (uv.y - bH - 0.006) / 0.034;
    vec3 neonA = bbK > 0.86 ? vec3(1.0, 0.22, 0.7) : vec3(0.2, 0.9, 1.0);
    if (abs(bx) < 1.0 && by > 0.0 && by < 1.0) {
      float frame = step(0.88, abs(bx)) + step(by, 0.1) + step(0.9, by);
      float bars = step(0.5, fract(bx * 2.0 + by * 0.6 - t * 0.12 * u_neonS.z + bbK * 9.0));
      vec3 face = mix(vec3(0.03, 0.02, 0.06), neonA * 0.55, bars * 0.7) + neonA * 1.6 * clamp(frame, 0.0, 1.0);
      return vec4(face, 1.0);
    }
    if (abs(bx) < 0.08 && uv.y >= bH && by <= 0.0) return vec4(skyTop * 0.25, 1.0); // its post
    float gd = length(vec2(max(abs(bx) - 1.0, 0.0) * bw / 26.0 / aw * asp, max(abs(by - 0.5) - 0.5, 0.0) * 0.034));
    glow += neonA * exp(-gd * 140.0) * 0.12 * step(abs(bWidthGap - 0.52), 0.47);
  }
  if (uv.y < bH && bWidthGap > 0.12 && bWidthGap < 0.92) {
    vec3 bCol = skyTop * 0.32;
    // Shiny pass: neon trim down the edges of some towers, and a little sheen on the glass between
    float trimK = hash11(bid * 3.77 + 5.0);
    float edge = min(bWidthGap - 0.12, 0.92 - bWidthGap);
    vec3 trimC = trimK > 0.75 ? vec3(1.0, 0.25, 0.72) : vec3(0.25, 0.9, 1.0);
    if (trimK > 0.45) bCol += trimC * smoothstep(0.06, 0.0, edge) * (0.35 + 0.65 * smoothstep(hor, bH, uv.y)) * 1.3;
    // and on others, bands of light wrapping the tower every few floors
    if (trimK < 0.2) bCol += trimC * 0.7 * smoothstep(0.004, 0.0, abs(fract((uv.y - hor) * 22.0 + trimK * 5.0) - 0.5) - 0.06) * step(0.004, bH - uv.y);
    bCol += mix(skyTop, accent, 0.3) * 0.06 * smoothstep(0.12, 0.92, bWidthGap);
    if (bH - uv.y < 0.004) {
      bCol += accent * 0.75;
    } else {
      vec2 winGrid = vec2(scrollX * 3.0, uv.y * 65.0);
      vec2 wf = fract(winGrid);
      float wr = hash21(floor(winGrid));
      float lit = hash21(floor(winGrid) + floor(t / (5.0 + wr * 18.0) + wr * 13.0) * vec2(0.37, 1.91));
      if (lit > 0.62 && wf.x > 0.25 && wf.x < 0.75 && wf.y > 0.3 && wf.y < 0.72) {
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
      float shim = u_neonS.y < 0.5 ? sin(uv.y * 340.0 + t * 2.2) * 0.004 * (0.55 - grad) : 0.0; // shiny pass: heat shimmer
      float band = fract((uv.y - hor) * 28.0 - t * 0.15 + shim * 40.0);
      slice = smoothstep(0.18 + (0.55 - grad) * 0.48, 0.24 + (0.55 - grad) * 0.48, band);
    }
    col = mix(col, discCol, slice * smoothstep(r, r - 0.004, sd));
  }

  // Distant mountain range behind city. Shiny pass: drawn as glowing wireframe after dark, contour lines
  // that follow each slope and ribs running up to the ridge, rising toward the sides to frame the sun.
  if (uv.y > hor) {
    float mx = ax * 7.5 + u_pointer.x * 0.04;
    float side = smoothstep(0.1, 0.45, abs(ax - 0.5));
    float mRaw = abs(sin(mx) * 0.055) + fbm(vec2(mx * 1.4, 2.0)) * 0.065;
    float mHeight = hor + 0.02 + mRaw * (0.75 + 0.9 * side);
    float mh = (uv.y - hor) / max(mHeight - hor, 0.001);
    if (uv.y < mHeight) {
      col = mix(skyTop * 0.6, horizon * 0.26, smoothstep(hor, mHeight, uv.y));
      if (u_neonS.y < 0.5) {
        float cl = mh * 7.0;
        float rib = mx * 5.0 + (mh - 0.5) * 1.5 * sin(mx * 2.0);
        float lc = abs(fract(cl) - 0.5) / max(fwidth(cl), 0.001);
        float lr = abs(fract(rib) - 0.5) / max(fwidth(rib), 0.001);
        float wire = 1.0 - min(min(lc, lr), 1.0);
        vec3 wireC = mix(vec3(1.0, 0.25, 0.75), vec3(0.3, 0.9, 1.0), smoothstep(0.2, 1.0, mh));
        col += mix(mix(horizon, accent, 0.5) * 0.25, wireC * 0.55, nn) * wire * (0.25 + 0.75 * smoothstep(0.0, 0.6, mh)) * (0.3 + 0.7 * smoothstep(0.0, 0.3, side + nn * 0.3));
      }
    }
    // the ridge line itself, lit
    float ridgeD = abs(uv.y - mHeight);
    col += mix(mix(horizon, accent, 0.5), vec3(1.0, 0.35, 0.8), nn) * exp(-ridgeD * 900.0) * (0.25 + 0.5 * nn) * step(hor + 0.003, uv.y);
  }

  // Shiny pass: now and then a meteor scratches across the high sky (never under reduced motion or Low Power)
  if (uv.y > hor + 0.25 && u_neonS.z > 0.5 && u_neonS.y < 0.5) {
    float per = 17.0;
    float k = floor(t / per);
    float lt = t - k * per;
    if (hash11(k * 3.1 + 0.4) > 0.45 && lt < 1.1) {
      vec2 P0 = vec2((hash11(k * 7.7) - 0.5) * asp * 0.8, 0.8 + hash11(k * 5.3) * 0.15);
      vec2 dir = normalize(vec2(hash11(k * 1.9) > 0.5 ? 1.0 : -1.0, -0.45));
      vec2 head = P0 + dir * lt * 0.55;
      vec2 P = vec2((uv.x - 0.5) * asp, uv.y);
      vec2 rel = P - head;
      float al = -dot(rel, dir);
      float acr = length(rel + dir * al);
      float tail = step(0.0, al) * exp(-al * 14.0) * smoothstep(0.0012, 0.0, acr);
      float fadeM = smoothstep(0.0, 0.15, lt) * smoothstep(1.1, 0.7, lt);
      col += mix(vec3(1.0), accent, 0.3) * (tail * 0.9 + exp(-length(rel) * 600.0)) * fadeM * starK;
    }
  }

  // Shiny pass: hover traffic in three slow lanes between the towers, white lamps one way, red the other
  if (uv.y > hor && uv.y < hor + 0.2) {
    for (int l = 0; l < 3; l++) {
      float fl = float(l);
      float ly = hor + 0.06 + fl * 0.045 + sin(ax * 6.0 + fl) * 0.006;
      float dir = mod(fl, 2.0) < 0.5 ? 1.0 : -1.0;
      float lane = ax * (5.0 - fl) - t * (0.012 + 0.006 * fl) * dir * u_neonS.z + fl * 3.7;
      float lid = floor(lane);
      float lf = fract(lane) - 0.5;
      if (hash11(lid * 9.1 + fl) > 0.45) {
        float d = length(vec2(lf * (1.0 / (5.0 - fl)) * asp / aw, uv.y - ly));
        vec3 lc = dir > 0.0 ? vec3(1.0, 0.9, 0.8) : vec3(1.0, 0.18, 0.2);
        col += lc * (exp(-d * d * 5.0e4) * 1.6 + exp(-d * 150.0) * 0.16) * (0.4 + 0.6 * nn);
        col += lc * exp(-pow(lf * 3.0 * dir + 0.35, 2.0) * 60.0) * exp(-abs(uv.y - ly) * 2500.0) * 0.25 * (0.4 + 0.6 * nn) * step(0.0, -lf * dir); // its short glow trail
      }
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
    if (u_neonS.y < 0.5) {
      // Shiny pass: a faint finer grid close up, and motes of light lifting off the floor
      float lx2 = abs(fract(gx * 4.0 - 0.5) - 0.5) / max(fwx * 4.0, 0.001);
      float lz2 = abs(fract(gz * 4.0 - 0.5) - 0.5) / max(fwz * 4.0, 0.001);
      float fine = 1.0 - min(min(lx2, lz2), 1.0);
      col += gridCol * fine * 0.12 * smoothstep(0.12, 0.3, dy);
      vec2 mg = vec2((uv.x - 0.5) * asp * 26.0, uv.y * 26.0 - t * 0.35 * u_neonS.z);
      vec2 mi = floor(mg);
      float mk = hash21(mi + 17.0);
      if (mk > 0.94) {
        vec2 mo = fract(mg) - 0.5 - (vec2(hash21(mi + 3.0), hash21(mi + 9.0)) - 0.5) * 0.6;
        float md = length(mo);
        col += mix(vec3(0.3, 0.9, 1.0), vec3(1.0, 0.3, 0.8), hash21(mi)) * exp(-md * md * 260.0) * 0.35 * smoothstep(0.03, 0.2, dy) * (0.3 + 0.7 * nn) * (0.6 + 0.4 * sin(t * 2.0 + mk * 50.0));
      }
    }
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
// the auroral oval round the night-side pole: emerald low, violet fringe above, slow curtains
vec3 orbAurora(vec3 n, float t) {
  vec3 Pn = normalize(vec3(-0.6, 0.78, 0.12));   // just inside the upper-left limb
  float ang = acos(clamp(dot(n, Pn), -1.0, 1.0));
  vec3 e1 = normalize(cross(Pn, vec3(0.0, 0.0, 1.0)));
  float az = atan(dot(n, cross(Pn, e1)), dot(n, e1));
  float cur = 0.55 + 0.45 * sin(az * 13.0 + sin(az * 5.0 + t * 0.05) * 1.6 + t * 0.03);
  float x = ang - 0.32 - 0.014 * sin(az * 4.0 + t * 0.02);
  return (vec3(0.18, 1.0, 0.56) * exp(-x * x / 0.0005) + vec3(0.62, 0.32, 1.0) * 0.45 * exp(-(x - 0.035) * (x - 0.035) / 0.0011)) * cur;
}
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
    // the aurora seen edge-on just above the dark limb
    col += orbAurora(vec3(pl / pd, 0.0), t) * exp(-hgt * 45.0) * 0.3 * (1.0 - 0.6 * sunSide);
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
      // clouds cast shadows away from the sun, longest near the terminator
      vec2 toSun = normalize(vec2(L.x, L.z)) * (0.035 / max(day, 0.12));
      float cs = smoothstep(0.52, 0.78, fbmr(sc * 2.6 + warp * 2.4 + vec2(t * 0.012, 0.0) + toSun * 2.6));
      surf *= 1.0 - 0.5 * cs * (1.0 - clouds);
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
    planet += orbAurora(n, t) * (1.0 - lit) * (0.3 + 0.3 * pow(grazing, 2.0)) * (1.0 - 0.4 * clouds);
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
