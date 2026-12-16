/**
 * Sky dome shared by the two raymarched worlds: azimuth-aware horizon glow,
 * sun / moon disc, world-fixed stars, optional aurora and a parallax cirrus deck.
 * A shader that defines SKY_LITE first (Rain Corridor) compiles neither the aurora nor the cirrus.
 */
export const SKY3D = `
vec3 skyDome(vec3 rd, bool withDisc, float auroraAmt) {
  float y = max(rd.y, 0.0);
  float moon = u_sky.w;
  float sd = max(dot(rd, u_sun), 0.0);
  // Azimuthal warmth: the horizon burns brightest under the sun and cools away from it.
  float sunSide = pow(max(dot(normalize(rd.xz + 1e-5), normalize(u_sun.xz + 1e-5)), 0.0), 3.0);
  vec3 hor = u_horizon * mix(0.72, 1.3, sunSide * (1.0 - moon * 0.6));
  vec3 col = mix(hor, u_skyMid * 1.1, smoothstep(0.0, 0.24, y));
  col = mix(col, u_skyTop, smoothstep(0.14, 0.7, y));

  float glow = pow(sd, 5.0) * 0.3 + pow(sd, 36.0) * 0.55 + pow(sd, 400.0) * 1.2;
  col += u_sunCol * glow * mix(1.0, 0.32, moon) * (0.9 + u_energy * 0.2);

  // Stars, fixed to the world so they wheel as the valley turns
  if (u_sky.x > 0.01 && rd.y > 0.0) {
    vec2 sph = vec2(atan(rd.x, rd.z), asin(clamp(rd.y, -1.0, 1.0)));
    float density = 46.0;
    float cellPx = u_resolution.y / (density * 0.8);
    float st = starCell(sph, density, cellPx, 0.0) + 0.6 * starCell(sph + 7.3, density * 1.9, cellPx * 0.53, 31.0);
    col += vec3(0.95, 0.95, 1.0) * st * u_sky.x * smoothstep(0.02, 0.3, rd.y) * (0.75 + u_highs * 0.4);
  }

#ifndef SKY_LITE
  // Aurora curtains (fjord biome, at night)
  float aur = auroraAmt * u_sky.x;
  if (aur > 0.01 && rd.y > 0.0) {
    float az = atan(rd.x, rd.z);
    float acc = 0.0;
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float wob = noiset(vec2(az * (1.6 + fi * 0.9) + u_time * 0.01 + fi * 5.0, 2.5 + fi * 9.0), ivec2(19, 7));
      float fine = noiset(vec2(az * (9.0 + fi * 4.0) - u_time * 0.02, 5.0 + fi), ivec2(61, 23));
      float base = 0.15 + fi * 0.1 + (wob - 0.5) * 0.26 + (fine - 0.5) * 0.05;
      float h = rd.y - base;
      // sharp lower hem, long soft fall-off upward
      float curtain = smoothstep(-0.03, 0.012, h) * exp(-max(h, 0.0) * (7.0 - fi * 2.0));
      float rays = noiset(vec2(az * (26.0 + fi * 17.0) + wob * 6.0, u_time * 0.07 + fi * 3.0), ivec2(3, 41));
      float patches = smoothstep(0.3, 0.75, noiset(vec2(az * 2.6 - u_time * 0.015 + fi * 11.0, 7.0), ivec2(88, 5)));
      acc += curtain * (0.35 + 0.65 * rays * rays) * patches * (1.0 - fi * 0.35);
    }
    vec3 aCol = mix(vec3(0.2, 0.95, 0.58), vec3(0.45, 0.4, 0.95), smoothstep(0.2, 0.5, rd.y));
    col += mix(aCol, u_accent, 0.15) * acc * aur * (0.55 + u_intensity * 0.5 + u_highs * 0.25);
  }
#endif

  if (withDisc) {
    float edge = mix(0.9994, 0.99972, moon);
    float disc = smoothstep(edge, edge + 0.00014, dot(rd, u_sun));
    col = mix(col, u_sunCol * mix(5.0, 2.6, moon), disc * smoothstep(-0.01, 0.01, rd.y + 0.02));
  }
  return col;
}

#ifndef SKY_LITE
// Thin cirrus on a plane far above the camera: moves with the flight, so it
// reads as a second depth layer above the peaks.
float cirrus(vec3 rd) {
  if (rd.y < 0.02) return 0.0;
  vec2 c = rd.xz / rd.y * 0.55;
  // The deck scrolls at 1/4 of ground speed. Integer cell + fraction keeps it exact.
  ivec2 cA = u_cell.xy >> 2;
  vec2 P = c + (vec2(u_cell.xy & 3) + u_frac.xy) * 0.25;
  float n = fbmt(vec2(P.x, P.y * 2.0), ivec2(cA.x, cA.y * 2) + ivec2(57, 113));
  ivec2 cB = u_cell.xy >> 4;
  float n2 = noiset(c * 0.25 + (vec2(u_cell.xy & 15) + u_frac.xy) * 0.0625, cB + ivec2(31, 77));
  float cov = smoothstep(0.5, 0.78, n * 0.7 + n2 * 0.5);
  return cov * smoothstep(0.02, 0.2, rd.y);
}
#endif

`;
