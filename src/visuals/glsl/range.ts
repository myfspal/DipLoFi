import { SKY3D } from './sky3d';

/**
 * WORLD 5 — ENDLESS RANGE
 * A raymarched heightfield flyover that never repeats. The cable code picks a
 * biome (alpine, dunes, mesa, archipelago, fjord), ridge character, sun azimuth
 * and a private region of the noise lattice; the camera then follows a valley
 * forever. Depth comes from real geometry: aerial perspective, valley mist,
 * soft sun shadows, a parallax cirrus deck and (where there is water) mirrored
 * ridgelines.
 *
 * Uniform layout:
 *   u_pA = (amplitude, ridge fold 0..1, terrace 0..1, water level or -1)
 *   u_pB = (snowline 0..1, valley half-width, erosion, octave gain)
 *   u_pC = (aurora 0..1, strata 0..1, tree line 0..1, haze)
 *   u_pD = (valley floor factor, -, -, -)
 *   u_c0 / u_c1 / u_c2 = low-slope, rock and cap (snow / crest) albedo
 *   u_cell.xy + u_frac.xy = (lateral lane, forward travel) as int cell + fraction
 *   u_ro / u_fw / u_sun = camera position, forward vector, light direction
 */

const mountain = (name: string, octaves: number): string => `
float ${name}(vec2 x, float foot) {
  ivec2 o = u_cell.xy;
  float a = 0.0;
  float b = 1.0;
  float f = 1.0;
  vec2 d = vec2(0.0);
  for (int i = 0; i < ${octaves}; i++) {
    // Band-limit: octaves finer than the pixel footprint fade out instead of shimmering.
    float w = 1.0 - smoothstep(0.18, 0.5, f * foot);
    if (w <= 0.0) break;
    vec3 n = noised(x, o);
    // Folded ("ridged") noise with a rounded crest: a hard abs() crease made the march and the
    // normal disagree along every crest line, which showed up as a string of bright beads on dunes.
    float c = 2.0 * n.x - 1.0;
    float v = mix(n.x, 1.0 - sqrt(c * c + 0.02) + 0.02, u_pA.y);
    d += n.yz * u_pB.z;
    a += w * b * v / (1.0 + dot(d, d));
    b *= u_pB.w;
    f *= 2.236;
    x = OCT * x;
    o = octCell(o);
  }
  return a;
}
`;

export const RANGE = `
${SKY3D}
const float R_TMAX = 26.0;

// The flight path meanders with a 256-unit period (so the wrapped travel cell
// stays seamless); the lateral lane drifts aperiodically in JS, so the terrain
// under the path is never the same twice.
float pathX(float z) {
  float zw = float(u_cell.y & 255) + u_frac.y + z;
  return 3.0 * sin(zw * 0.0736311) + 0.9 * sin(zw * 0.1718058 + 1.7);
}
${mountain('mtnM', 4)}
${mountain('mtnH', 8)}

float shapeHeight(vec2 p, float m) {
  float v = abs(p.x - pathX(p.y));
  float mask = smoothstep(u_pB.y * 0.3, u_pB.y * 2.7, v);
  float a = m * 0.5;
  float s = a * 5.0;
  float fl = floor(s);
  float fr = s - fl;
  float terr = (fl + smoothstep(0.5, 0.92, fr) * 0.92 + fr * 0.08) / 5.0;
  a = mix(a, terr, u_pA.z);
  return u_pA.x * a * mix(u_pD.x, 1.0, mask);
}

float hM(vec2 p) { return shapeHeight(p, mtnM(p + u_frac.xy, 0.0)); }
float hH(vec2 p, float foot) { return shapeHeight(p, mtnH(p + u_frac.xy, foot)); }

vec3 rangeFog(vec3 col, vec3 rd, float t, float py) {
  float sd = max(dot(rd, u_sun), 0.0);
  vec3 fogCol = mix(u_horizon, u_skyMid * 1.15, 0.38);
  fogCol += u_sunCol * (pow(sd, 6.0) * 0.4 + pow(sd, 30.0) * 0.3) * mix(1.0, 0.3, u_sky.w);
  float haze = u_pC.w * (1.0 + u_rain * 0.9);
  // distance haze + mist pooled in the valleys (denser near the floor)
  float dist = 1.0 - exp(-t * 0.034 * haze);
  float low = exp(-max(py, 0.0) * 3.4) * (1.0 - exp(-t * 0.11 * haze));
  return mix(col, fogCol, clamp(dist + low * 0.5, 0.0, 1.0));
}

vec3 renderRange(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  vec2 sp = (uv - 0.5) * vec2(asp, 1.0);
  float focal = mix(0.82, 1.25, smoothstep(0.5, 1.4, asp));

  vec3 ro = u_ro;
  vec3 fw = normalize(u_fw);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(fw * focal + rt * sp.x + up * sp.y);

  float maxH = u_pA.x * 1.05 + 0.02;
  float wl = u_pA.w;

  // --- heightfield march ---------------------------------------------------
  float t = 0.04;
  float hit = -1.0;
  float pt = t;
  float pd = 1.0;
  bool escaped = false;
  for (int i = 0; i < 64; i++) {
    vec3 p = ro + rd * t;
    if (rd.y > 0.0 && p.y > maxH) { escaped = true; break; }
    float d = p.y - hM(p.xz);
    if (d < 0.0012 * t) {
      // secant refinement between the last two samples
      hit = mix(pt, t, clamp(pd / max(pd - d, 1e-4), 0.0, 1.0));
      break;
    }
    pt = t;
    pd = d;
    t += d * 0.42 + 0.006 * t + 0.004;
    if (t > R_TMAX) { escaped = true; break; }
  }
  // out of steps while still skimming distant ground: call it ground, so far
  // summits never float on a strip of sky
  // Out of steps while still skimming the ground (low sun-grazing rays over dunes
  // and far ridgelines): finish with a short, coarse march instead of giving up,
  // so distant summits never float on a strip of sky.
  if (hit < 0.0 && !escaped) {
    for (int i = 0; i < 26; i++) {
      vec3 p = ro + rd * t;
      if (rd.y > 0.0 && p.y > maxH) { escaped = true; break; }
      float d = p.y - hM(p.xz);
      if (d < 0.004 * t) { hit = t; break; }
      t += max(d * 0.9, 0.025 * t);
      if (t > R_TMAX) { escaped = true; break; }
    }
    // still undecided and heading down with no water plane to catch it: far, fogged ground
    if (hit < 0.0 && !escaped && rd.y < 0.0 && wl <= 0.0) hit = R_TMAX;
  }

  // --- water plane ---------------------------------------------------------
  float tw = -1.0;
  if (wl > 0.0 && rd.y < -0.0005) {
    tw = (ro.y - wl) / -rd.y;
    if (tw > R_TMAX || (hit > 0.0 && hit < tw)) tw = -1.0;
  }

  vec3 col;
  if (tw > 0.0) {
    vec3 p = ro + rd * tw;
    vec2 wq = p.xz + u_frac.xy;
    float foot = tw * 1.3 / (focal * u_resolution.y);
    float rip = 1.0 - smoothstep(0.015, 0.16, foot * 9.0);
    vec2 w1 = noised(wq * 6.5 + vec2(u_time * 0.28, u_time * 0.18), u_cell.xy * 7 + 3).yz;
    vec2 w2 = noised(wq * 15.0 - vec2(u_time * 0.4, u_time * 0.25), u_cell.xy * 15 + 11).yz;
    vec3 wn = normalize(vec3((w1 * 0.026 + w2 * 0.012) * rip, 1.0).xzy);
    vec3 rr = reflect(rd, wn);
    rr.y = abs(rr.y);
    vec3 refl = skyDome(rr, true, u_pC.x);
    refl = mix(refl, u_skyMid * 1.2 + u_horizon * 0.4, cirrus(rr) * 0.35);

    // mirrored ridgelines: smooth analytical transition into fogged silhouette
    float rtm = 0.08;
    float rhit = 0.0;
    for (int i = 0; i < 18; i++) {
      vec3 q = p + rr * rtm;
      if (q.y > maxH) break;
      float d = q.y - hM(q.xz);
      if (d < 0.008 * (tw + rtm)) { rhit = smoothstep(0.012 * (tw + rtm), -0.002, d); break; }
      rtm += d * 0.55 + 0.025;
      if (rtm > 9.0) break;
    }
    vec3 sil = mix(u_c0, u_c1, 0.4) * (u_skyMid * 0.9 + u_horizon * 0.25) * (0.35 + u_sky.z * 0.5);
    refl = mix(refl, rangeFog(sil, rr, tw + rtm, 0.3), rhit * 0.84);

    float depthW = clamp((wl - hM(p.xz)) * 7.0, 0.0, 1.0);
    vec3 body = mix(vec3(0.05, 0.2, 0.2) * (0.3 + u_sky.z), u_skyTop * 0.4, depthW) * (0.5 + u_sky.z * 0.5);
    float fres = 0.22 + 0.78 * pow(1.0 - max(dot(-rd, wn), 0.0), 4.0);
    col = mix(body, refl, fres);
    float sunPow = mix(1.0, 0.5, u_sky.w) * smoothstep(-0.05, 0.03, u_sun.y);
    col += u_sunCol * pow(max(dot(rr, u_sun), 0.0), 160.0) * 1.8 * sunPow * (0.8 + u_bass * 0.3);
    // shoreline foam
    col += (u_horizon * 0.4 + 0.25) * (1.0 - smoothstep(0.0, 0.07, depthW)) * 0.22 * u_sky.z;
    col = rangeFog(col, rd, tw, wl);
  } else if (hit > 0.0) {
    vec3 p = ro + rd * hit;
    float foot = hit * 1.3 / (focal * u_resolution.y);
    float e = max(foot * 2.0, 0.0009);
    float h0 = hH(p.xz, foot);
    float hx = hH(p.xz + vec2(e, 0.0), foot);
    float hz = hH(p.xz + vec2(0.0, e), foot);
    vec3 n = normalize(vec3(h0 - hx, e, h0 - hz));
    float hn = h0 / max(u_pA.x, 0.01);

    // soft sun shadow: four coarse probes toward the light
    float sh = 1.0;
    float st = 0.05;
    for (int i = 0; i < 4; i++) {
      vec3 q = p + u_sun * st + vec3(0.0, 0.012, 0.0);
      float d = q.y - hM(q.xz);
      sh = min(sh, clamp(d * 11.0 / st + 0.4, 0.0, 1.0));
      st = st * 2.3 + 0.06;
    }

    float moon = u_sky.w;
    float sunPow = mix(1.7, 0.6, moon) * smoothstep(-0.06, 0.04, u_sun.y);
    // Crest tops seen edge-on are thinner than a pixel; lit at full strength they alias into a
    // string of beads along every dune ridge, so direct light eases off at grazing view angles.
    float nv = clamp(dot(n, -rd), 0.0, 1.0);
    float dif = clamp(dot(n, u_sun), 0.0, 1.0) * sh * mix(0.3, 1.0, smoothstep(0.02, 0.28, nv));
    float amb = 0.5 + 0.5 * n.y;
    float bounce = clamp(dot(n, normalize(vec3(-u_sun.x, 0.3, -u_sun.z))), 0.0, 1.0);

    // materials
    float grain = noiset((p.xz + u_frac.xy) * 37.0, u_cell.xy * 37 + 5);
    float slope = n.y;
    vec3 alb = mix(u_c0, u_c1, smoothstep(u_pC.z - 0.12, u_pC.z + 0.18, hn + (grain - 0.5) * 0.18) * 0.85 + (1.0 - smoothstep(0.55, 0.82, slope)) * 0.5);
    // sedimentary strata (mesa)
    float strata = sin(p.y * 46.0 + grain * 1.6) * 0.5 + 0.5;
    alb = mix(alb, alb * mix(0.72, 1.22, strata), u_pC.y * (1.0 - smoothstep(0.75, 0.95, slope)));
    // cap: snow on shallow high slopes, or lit crests
    float cap = smoothstep(u_pB.x - 0.06, u_pB.x + 0.1, hn + (grain - 0.5) * 0.14) * smoothstep(0.52, 0.78, slope);
    alb = mix(alb, u_c2, cap);
    // beach / wet margin just above the waterline
    if (wl > 0.0) {
      float shore = 1.0 - smoothstep(0.0, 0.035, p.y - wl);
      alb = mix(alb, mix(alb * 0.55, vec3(0.62, 0.55, 0.42), 0.5), shore * 0.7);
    }
    alb *= 0.9 + grain * 0.2;

    // crevice darkening from the fine octaves the march did not see
    float occ = clamp(0.62 + (h0 - hM(p.xz)) * 22.0 / max(u_pA.x, 0.2), 0.3, 1.05);
    vec3 lin = u_sunCol * dif * sunPow * 1.5;
    lin += mix(u_skyMid * 1.2, u_skyTop * 1.4, 0.4) * amb * occ * (0.4 + u_sky.z * 0.8);
    lin += u_horizon * bounce * occ * 0.38 * u_sky.z;
    // cool fill from behind the camera keeps shadowed faces readable
    lin += u_skyTop * clamp(dot(n, normalize(vec3(-fw.x, 0.35, -fw.z))), 0.0, 1.0) * 0.5 * (0.4 + u_sky.z);
    col = alb * lin;
    // snow sparkle under the moon / rim light toward the sun
    col += u_sunCol * cap * pow(max(dot(reflect(rd, n), u_sun), 0.0), 12.0) * 0.25 * sh * sunPow;
    col = rangeFog(col, rd, hit, p.y);
    // The last stretch before the draw distance dissolves into the sky behind it, so the far
    // skyline (marched coarsely) reads as haze rather than a row of teeth.
    float far = smoothstep(0.34, 0.92, hit / R_TMAX);
    if (far > 0.0) {
      vec3 sk = skyDome(normalize(vec3(rd.x, abs(rd.y) + 0.012, rd.z)), true, u_pC.x);
      sk = mix(sk, mix(u_horizon, u_skyMid * 1.15, 0.38), 0.45);
      col = mix(col, sk, far);
    }
  } else {
    col = skyDome(rd, true, u_pC.x);
    float ci = cirrus(rd);
    float sd = max(dot(rd, u_sun), 0.0);
    vec3 ciCol = mix(u_skyMid * 1.15 + u_horizon * 0.25, u_sunCol, 0.25 + 0.6 * pow(sd, 5.0)) * (0.55 + u_sky.z * 0.7);
    col = mix(col, ciCol, ci * 0.5);
    // horizon haze so distant ridges dissolve into the sky rather than cut out
    col = mix(col, mix(u_horizon, u_skyMid * 1.15, 0.38), exp(-max(rd.y, 0.0) * 26.0) * 0.45);
  }
  // exposure + a touch of saturation: the shared filmic curve is tuned for the flat postcards
  col *= 1.5;
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 1.14);
  return col;
}
`;
