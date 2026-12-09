/**
 * The five v1 "postcard" worlds, ported unchanged in look at 16:9:
 *   0 Embassy Window · 1 Tropical Coast · 2 Cascade Valley · 3 Neon Grid City · 4 Orbital Horizon
 *
 * v2 changes: palette comes from CPU-blended uniforms (continuous time of day),
 * horizontal features use an aspect-stable coordinate so ultrawide and portrait
 * screens add / remove scenery instead of stretching it, and the synthwave grid
 * scroll uses a wrapped phase so it stays sharp after a full working day.
 */
export const POSTCARD_FN = ['renderStudyWindow', 'renderTropicalCoast', 'renderCascadeValley', 'renderNeonCity', 'renderOrbitalHorizon'];

export const POSTCARDS: string[] = [
  `
vec3 renderStudyWindow(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate (== uv.x at 16:9)
  float hor = 0.34 + u_pointer.y * 0.02;
  vec3 col = mix(horizon, skyMid, smoothstep(hor - 0.05, hor + 0.32, uv.y));
  col = mix(col, skyTop, smoothstep(hor + 0.22, 0.98, uv.y));

  // Soft night clouds
  float cl = fbm(vec2(ax * 2.6 + t * 0.015, uv.y * 3.4));
  col += (horizon * 0.22 + vec3(0.04, 0.06, 0.09)) * smoothstep(0.45, 0.85, cl) * smoothstep(hor, 0.85, uv.y) * 0.45;

  // Soft moonlight / distant sun halo
  vec2 moonPos = vec2(0.74 + u_pointer.x * 0.02, 0.74);
  float md = length((uv - moonPos) * vec2(u_resolution.x / u_resolution.y, 1.0));
  col += sunCol * exp(-md * 7.5) * (0.42 + u_energy * 0.18);
  col += sunCol * smoothstep(0.055, 0.048, md) * 0.65;

  // Far capital skyline silhouette
  float bxFar = floor((ax + u_pointer.x * 0.015 + 0.2) * 34.0);
  float bhFar = hor + 0.05 + hash11(bxFar * 1.7) * 0.17;
  if (uv.y < bhFar && uv.y > hor - 0.02) {
    vec3 bCol = mix(skyTop, skyMid, 0.35) * 0.72;
    // Soft lit windows
    vec2 wCell = fract(vec2((ax + u_pointer.x * 0.015 + 0.2) * 34.0, uv.y * 46.0));
    float wId = hash21(vec2(bxFar, floor(uv.y * 46.0)));
    if (wId > 0.72 && wCell.x > 0.26 && wCell.x < 0.74 && wCell.y > 0.28 && wCell.y < 0.72) {
      float flicker = 0.85 + 0.15 * sin(t * 0.5 + wId * 20.0);
      bCol += mix(accent, vec3(1.0, 0.84, 0.54), 0.65) * 0.55 * flicker;
    }
    col = bCol;
  }

  // Near embassy district silhouette
  float bxNear = floor((ax + u_pointer.x * 0.032) * 16.0);
  float bhNear = hor - 0.01 + hash11(bxNear * 3.1 + 11.0) * 0.16;
  if (uv.y < bhNear) {
    vec3 nearCol = skyTop * 0.42;
    vec2 wUv = vec2((ax + u_pointer.x * 0.032) * 16.0, uv.y * 30.0);
    vec2 wF = fract(wUv);
    float wRnd = hash21(floor(wUv));
    if (wRnd > 0.62 && uv.y < bhNear - 0.025 && uv.y > 0.06 && wF.x > 0.22 && wF.x < 0.78 && wF.y > 0.22 && wF.y < 0.72) {
      vec3 warmLamp = mix(vec3(0.98, 0.76, 0.42), accent, 0.25);
      nearCol += warmLamp * (0.62 + u_bass * 0.24);
    }
    col = nearCol;
  }

  // Soft wet street bokeh glow at bottom
  float streetGlow = exp(-abs(uv.y - 0.08) * 12.0);
  float bokehSpots = pow(max(0.0, sin(ax * 26.0 + 1.2) * sin(ax * 11.0)), 4.0);
  col += mix(accent, vec3(1.0, 0.72, 0.36), 0.5) * streetGlow * (0.18 + bokehSpots * 0.35 + u_bass * 0.12);

  // Subtle cozy interior desk-lamp warmth hugging the bottom-left glass edge
  float lampDist = length(uv - vec2(0.06, 0.04));
  col += vec3(0.95, 0.68, 0.36) * exp(-lampDist * 3.2) * 0.14;

  // Subtle architectural window mullions (very understated, atmospheric)
  float mullionV = smoothstep(0.008, 0.002, abs(uv.x - 0.28)) + smoothstep(0.008, 0.002, abs(uv.x - 0.72));
  float mullionH = smoothstep(0.01, 0.003, abs(uv.y - 0.14));
  col = mix(col, vec3(0.02, 0.03, 0.05), clamp((mullionV + mullionH) * 0.42, 0.0, 0.55));

  return col;
}
`,
  `
vec3 renderTropicalCoast(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate (== uv.x at 16:9)
  float hor = 0.44 + u_pointer.y * 0.02;
  vec3 col = mix(horizon, skyMid, smoothstep(hor, hor + 0.28, uv.y));
  col = mix(col, skyTop, smoothstep(hor + 0.20, 0.98, uv.y));

  // Sunlit tropical clouds
  float cl = fbm(vec2(ax * 2.4 + t * 0.022, (uv.y - hor) * 5.2));
  float clMask = smoothstep(0.46, 0.78, cl) * smoothstep(hor + 0.02, hor + 0.18, uv.y) * smoothstep(0.96, 0.65, uv.y);
  col = mix(col, mix(horizon, sunCol, 0.55), clMask * 0.52);

  // Glowing sun near horizon
  vec2 sunPos = vec2(0.5 + u_pointer.x * 0.03, hor + 0.09);
  vec2 aspectUv = vec2((uv.x - sunPos.x) * (u_resolution.x / u_resolution.y), uv.y - sunPos.y);
  float sd = length(aspectUv);
  float sunRadius = 0.088 + u_bass * 0.008;
  col += sunCol * exp(-sd * 4.8) * (0.55 + u_energy * 0.22);
  if (uv.y >= hor) {
    col = mix(col, sunCol * 1.15, smoothstep(sunRadius + 0.004, sunRadius - 0.004, sd));
  }

  // Ocean water below horizon with animated specular reflection path
  if (uv.y < hor) {
    float depth = max(0.002, hor - uv.y);
    float z = 0.28 / depth;
    float wave = sin(z * 5.5 - t * 1.9 + noise(vec2(ax * 9.0, z * 0.7)) * 3.2);
    float ripple = noise(vec2(ax * 24.0 + t * 0.35, z * 1.4 - t * 0.85));

    vec3 deepSea = mix(skyTop * 0.65, vec3(0.03, 0.14, 0.20), 0.55);
    vec3 shallowGlow = mix(horizon * 0.55, deepSea, smoothstep(0.0, 0.42, depth));
    col = shallowGlow;

    // Shimmering sun reflection path on waves
    float dx = abs(uv.x - sunPos.x) * aw / (0.045 + depth * 0.58);
    float glitter = exp(-dx * dx * 2.2) * smoothstep(0.25, 0.92, ripple + wave * 0.25);
    col += mix(horizon, sunCol, 0.7) * glitter * (0.95 + u_bass * 0.35);

    // Subtle foaming horizontal wave crests
    float crest = smoothstep(0.84, 0.98, wave * 0.5 + 0.5) * smoothstep(0.01, 0.18, depth);
    col += horizon * crest * 0.14;
  }

  // Distant island silhouette along the horizon
  float island = hor + 0.032 * exp(-pow((uv.x - 0.18) * 5.2 * max(aw, 0.55), 2.0)) + 0.022 * exp(-pow((uv.x - 0.84) * 6.5 * max(aw, 0.55), 2.0));
  if (uv.y < island && uv.y >= hor - 0.005) {
    col = mix(skyTop * 0.45, horizon * 0.28, 0.35);
  }

  // Gentle swaying palm frond silhouettes at the left edge. 'q' keeps the palm
  // isotropic on any aspect ratio (v1 stretched it on ultrawide / portrait).
  vec2 fit = aw >= 1.0 ? vec2(aw, 1.0) : vec2(pow(aw, 0.3), 1.0);
  vec2 q = uv * fit;
  float sway = sin(t * 0.9) * 0.012;
  float trunkX = 0.06 + pow(max(q.y, 0.0), 1.45) * 0.11 + sway * q.y;
  float trunk = smoothstep(0.016, 0.007, abs(q.x - trunkX)) * step(q.y, 0.62);
  vec2 crownL = q - vec2(0.06 + pow(0.62, 1.45) * 0.11 + sway * 0.62, 0.62);
  float angL = atan(crownL.y, crownL.x);
  float radL = length(crownL * vec2(1.0, 1.35));
  float frondsL = smoothstep(0.22 + 0.07 * sin(angL * 7.0 + sway * 10.0), 0.15, radL) * step(crownL.y, 0.16);

  float sil = clamp(trunk + frondsL * 0.85, 0.0, 1.0);
  col = mix(col, vec3(0.02, 0.04, 0.07), sil * 0.92);

  return col;
}
`,
  `
vec3 renderCascadeValley(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate (== uv.x at 16:9)
  float lakeY = 0.26 + u_pointer.y * 0.015;
  bool isWater = uv.y < lakeY;
  float sampleY = isWater ? lakeY + (lakeY - uv.y) * 1.15 : uv.y;
  float rippleOffset = isWater ? sin(uv.y * 140.0 - t * 2.2) * 0.004 * (lakeY - uv.y) * 4.0 : 0.0;
  vec2 suv = vec2(uv.x + rippleOffset, sampleY);
  float sax = (suv.x - 0.5) * aw + 0.5;

  // Twilight sky
  vec3 col = mix(horizon, skyMid, smoothstep(lakeY, lakeY + 0.34, suv.y));
  col = mix(col, skyTop, smoothstep(lakeY + 0.26, 0.98, suv.y));

  // Subtle twinkling stars in upper zenith
  float stars = starField(suv * vec2(u_resolution.x / u_resolution.y, 1.0), 34.0, t);
  col += vec3(0.95, 0.94, 0.90) * stars * smoothstep(0.55, 0.92, suv.y) * 0.65;

  // Flowing auroral twilight ribbons reacting gently to vocals & highs
  float ribbonWave = sin(sax * 3.6 + t * 0.24 + fbm(vec2(sax * 2.0, t * 0.08)) * 2.2);
  float ribbonDist = abs(suv.y - (0.68 + ribbonWave * 0.08));
  float aurora = exp(-ribbonDist * 14.0) * (0.28 + u_energy * 0.45 + u_highs * 0.35);
  col += mix(accent, sunCol, 0.35) * aurora * 0.65;

  // 4 layered atmospheric alpine ridges
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float par = (fi + 1.0) * 0.012;
    float x = sax * (2.6 + fi * 1.35) + fi * 13.7 + u_pointer.x * par + t * 0.004 * (fi + 1.0);
    float ridge = lakeY + (0.29 - fi * 0.052)
      + (fbm(vec2(x, fi * 4.2)) - 0.45) * (0.22 - fi * 0.032)
      + sin(x * 1.4) * 0.025;

    if (suv.y < ridge) {
      float mist = exp(-(ridge - suv.y) * (10.0 + fi * 3.0));
      vec3 baseMount = mix(skyMid * 0.55, skyTop * 0.28, fi / 3.0);
      vec3 mistCol = mix(horizon, accent, 0.25) * 0.48;
      col = mix(baseMount, mistCol, mist * 0.55);
    }
  }

  // Calm reflective lake tint
  if (isWater) {
    col *= 0.72;
    col = mix(col, skyTop * 0.45, smoothstep(lakeY, 0.0, uv.y) * 0.45);
    col += mix(horizon, accent, 0.4) * exp(-abs(uv.y - lakeY) * 32.0) * 0.28;
  }

  return col;
}
`,
  `
vec3 renderNeonCity(vec2 uv) {
  float t = u_time;
  vec3 skyTop = u_skyTop, skyMid = u_skyMid, horizon = u_horizon, accent = u_accent, sunCol = u_sunCol;
  float asp = u_resolution.x / u_resolution.y;
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate (== uv.x at 16:9)
  float hor = 0.44 + u_pointer.y * 0.022;
  vec3 col = mix(horizon, skyMid, smoothstep(hor, hor + 0.28, uv.y));
  col = mix(col, skyTop, smoothstep(hor + 0.22, 0.98, uv.y));

  // Crisp stars
  float stars = starField(uv * vec2(u_resolution.x / u_resolution.y, 1.0), 38.0, t);
  col += vec3(0.95, 0.92, 0.88) * stars * smoothstep(hor + 0.12, 0.95, uv.y) * 0.75;

  // Retro striped sun pulsing gently with bass
  vec2 sunPos = vec2(0.5 + u_pointer.x * 0.025, hor + 0.16);
  vec2 sDelta = vec2((uv.x - sunPos.x) * (u_resolution.x / u_resolution.y), uv.y - sunPos.y);
  float sd = length(sDelta);
  float r = 0.145 + u_bass * 0.012;
  col += mix(horizon, sunCol, 0.5) * exp(-sd * 4.5) * (0.55 + u_bass * 0.28);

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

  // Procedural scrolling retro skyline silhouette with glowing windows
  if (uv.y > hor - 0.004) {
    float scrollX = ax * 26.0 + t * 0.08 + u_pointer.x * 0.3;
    float bid = floor(scrollX);
    float bWidthGap = fract(scrollX);
    float bH = hor + 0.02 + pow(hash11(bid * 2.31), 1.6) * 0.16;
    // Keep center avenue slightly lower so sun shines cleanly down the boulevard
    float centerDip = 1.0 - 0.62 * exp(-pow((ax - 0.5) * 4.6, 2.0));
    bH = hor + (bH - hor) * centerDip;

    if (uv.y < bH && bWidthGap > 0.12 && bWidthGap < 0.92) {
      vec3 bCol = skyTop * 0.32;
      // Glowing roof rim
      if (bH - uv.y < 0.004) {
        bCol += accent * 0.75;
      } else {
        vec2 winGrid = vec2(scrollX * 3.0, uv.y * 65.0);
        vec2 wf = fract(winGrid);
        float wr = hash21(floor(winGrid));
        if (wr > 0.7 && wf.x > 0.25 && wf.x < 0.75 && wf.y > 0.3 && wf.y < 0.72) {
          bCol += mix(accent, sunCol, hash11(wr * 17.0)) * (0.55 + u_highs * 0.3);
        }
      }
      col = bCol;
    }
  }

  // Perspective glowing horizon grid (y < hor)
  if (uv.y <= hor) {
    float dy = max(0.003, hor - uv.y);
    float z = 0.42 / dy;
    float gx = (ax - 0.5 - u_pointer.x * 0.05) * z * 1.9;
    float gz = z + u_gridPhase; // phase wrapped in JS doubles: stays crisp after hours

    float lineX = abs(fract(gx - 0.5) - 0.5) / max(0.001, fwidth(gx));
    float lineZ = abs(fract(gz - 0.5) - 0.5) / max(0.001, fwidth(gz));
    float grid = 1.0 - min(min(lineX, lineZ), 1.0);

    vec3 ground = mix(horizon * 0.22, skyTop * 0.28, smoothstep(0.0, 0.36, dy));
    // Horizon road reflection of the sun
    float roadGlow = exp(-pow((uv.x - sunPos.x) * aw * 4.2, 2.0)) * exp(-dy * 4.8);
    ground += mix(horizon, sunCol, 0.5) * roadGlow * (0.45 + u_bass * 0.25);

    float fade = smoothstep(0.004, 0.08, dy);
    vec3 gridCol = mix(accent, horizon, 0.38);
    col = ground + gridCol * grid * fade * (0.72 + u_bass * 0.35);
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
  float aw = asp / 1.7778;              // 1.0 on a 16:9 screen
  float ax = (uv.x - 0.5) * aw + 0.5;   // aspect-stable horizontal coordinate (== uv.x at 16:9)
  vec2 aspect = vec2(u_resolution.x / u_resolution.y, 1.0);
  vec2 sp = (uv - 0.5) * aspect;

  // Deep cosmic canvas
  vec3 col = skyTop * 0.55;

  // Volumetric cosmic nebula clouds
  float neb1 = fbm(sp * 2.1 + vec2(t * 0.012, -t * 0.008));
  float neb2 = fbm(sp * 3.8 - vec2(t * 0.016, t * 0.01));
  vec3 nebColA = mix(skyMid, accent, 0.42);
  vec3 nebColB = mix(horizon, sunCol, 0.35);
  col += nebColA * smoothstep(0.36, 0.85, neb1) * (0.34 + u_energy * 0.22);
  col += nebColB * smoothstep(0.45, 0.90, neb2) * 0.22;

  // Multi-depth starfield
  float s1 = starField(sp + u_pointer * 0.01 + vec2(t * 0.002, 0.0), 28.0, t);
  float s2 = starField(sp * 1.4 + u_pointer * 0.02 + vec2(t * 0.004, 0.0), 46.0, t + 10.0);
  col += vec3(0.92, 0.95, 1.0) * s1 * 0.85;
  col += mix(sunCol, vec3(1.0), 0.5) * s2 * (0.5 + u_highs * 0.5);

  // Curved planetary horizon rising at bottom with glowing atmospheric limb
  vec2 planetCenter = vec2(0.0 + u_pointer.x * 0.06, -1.62 + u_pointer.y * 0.03);
  float planetR = 1.44;
  float pd = length(sp - planetCenter);

  // Orbital sunrise flare hugging the right limb
  vec2 flarePos = planetCenter + vec2(0.58, 1.32);
  float fd = length(sp - flarePos);
  col += sunCol * exp(-fd * 5.2) * (0.65 + u_bass * 0.3);

  // Atmospheric limb glow
  float limb = exp(-abs(pd - planetR) * 26.0);
  float outerHalo = exp(-max(0.0, pd - planetR) * 7.5);
  col += mix(accent, sunCol, 0.42) * limb * (0.95 + u_energy * 0.35);
  col += mix(skyMid, accent, 0.65) * outerHalo * 0.38;

  // Planet night-side surface with delicate orbital city lights
  if (pd < planetR) {
    vec2 pLocal = (sp - planetCenter);
    float cloudTex = fbm(pLocal * 6.5 + vec2(t * 0.015, 0.0));
    vec3 nightSurface = skyTop * 0.28 + mix(accent, sunCol, 0.35) * cloudTex * exp(-(planetR - pd) * 14.0) * 0.35;
    float macroContinent = smoothstep(0.54, 0.78, fbm(pLocal * 5.2 + 2.1));
    float fineLights = smoothstep(0.74, 0.91, noise(pLocal * 78.0 + 4.2)) * smoothstep(0.62, 0.88, noise(pLocal * 165.0));
    float cityGlow = macroContinent * fineLights * smoothstep(0.015, 0.16, planetR - pd);
    nightSurface += vec3(0.98, 0.80, 0.46) * cityGlow * 0.95;
    col = mix(nightSurface, mix(accent, sunCol, 0.5), smoothstep(planetR - 0.022, planetR, pd));
  }

  return col;
}
`,
];
