/**
 * Inbox Desk wallpaper (world 12). The readable desktop (mail, pings, sticky
 * note) is DOM, layered over this canvas by deskInbox.ts; the shader only
 * paints a calm, flat wallpaper behind it: a soft abstract skyline in the
 * time-of-day palette. Deliberately cheap: no loops, no noise octaves, no
 * texture fetches, and nothing moves except a very slow band of light.
 */
export const DESK_INBOX = `
// rounded-top block skyline: x in cells, returns the roof height of the block under x
float dkxRoof(float x, float seed, float base, float amp) {
  float id = floor(x);
  float f = fract(x);
  float h = base + amp * hash11(id * 1.37 + seed);
  float gap = step(0.86, hash11(id * 3.11 + seed * 2.0));          // the odd lower, wider plot
  h -= gap * amp * 0.45;
  // softly rounded corners, so it reads as an illustration rather than a city
  float r = 0.16;
  float edge = min(f, 1.0 - f);
  h -= r * 0.05 * (1.0 - smoothstep(0.0, r, edge));
  return h;
}

vec3 renderDeskInbox(vec2 uv) {
  float asp = u_resolution.x / u_resolution.y;
  float ax = (uv.x - 0.5) * asp + 0.5;
  float night = u_sky.x;
  float seed = u_seed.x * 40.0;
  // a wallpaper is lit from inside the screen: lift the sky palette so day reads as day
  float lift = 1.9 - night * 1.05;

  vec3 low = mix(u_horizon, u_accent, 0.25);
  vec3 high = mix(u_skyMid, u_skyTop, 0.4) + vec3(0.03, 0.035, 0.05);
  vec3 col = mix(low, high, smoothstep(0.05, 0.85, uv.y)) * lift;

  // a very slow diagonal band of light, like sun through a blind
  float band = exp(-pow((uv.x * 0.8 + uv.y * 0.6 - 0.95 - sin(u_time * 0.004) * 0.06) * 3.2, 2.0));
  col += u_sunCol * band * 0.08 * (1.0 - night * 0.6);

  // sun or moon: a soft flat disc with a wide glow, low over the skyline
  vec2 sp = vec2(0.5 - 0.3 * asp * 0.5, 0.36 + u_sky.y * 0.2);
  float d = length((uv - sp) * vec2(asp, 1.0));
  col += u_sunCol * exp(-d * 4.5) * 0.22;
  col = mix(col, mix(u_sunCol * 3.0, vec3(1.3, 1.32, 1.4), u_sky.w), smoothstep(0.066, 0.061, d) * 0.75);

  // a few stars at night
  if (night > 0.3 && uv.y > 0.3) {
    col += vec3(0.9, 0.92, 1.0) * starCell(uv * vec2(asp, 1.0), 36.0, u_resolution.y / 36.0, 7.0) * (night - 0.3) * 0.6;
  }

  // three flat skyline layers along the bottom, where they peek out from under the windows
  float y1 = dkxRoof(ax * 11.0 + seed, 1.0, 0.13, 0.1);
  if (uv.y < y1) {
    col = mix(col, mix(high, low, 0.55) * lift * 0.82, 0.75);
    // tiny warm windows on the far layer, only once it is dark
    vec2 wc = vec2(ax * 11.0 * 6.0, uv.y * 90.0);
    float wid = hash21(floor(wc) + seed);
    vec2 wf = fract(wc);
    float lit = step(0.8, wid) * step(0.3, wf.x) * step(wf.x, 0.7) * step(0.3, wf.y) * step(wf.y, 0.7) * step(uv.y, y1 - 0.015);
    col += vec3(1.0, 0.78, 0.48) * lit * smoothstep(0.35, 0.9, night) * 0.4;
  }
  float y2 = dkxRoof(ax * 6.0 + seed * 0.7 + 3.0, 4.0, 0.075, 0.07);
  if (uv.y < y2) col = mix(col, mix(high, low, 0.25) * lift * 0.62, 0.85);
  float y3 = 0.035 + 0.02 * sin(ax * 2.6 + seed) + 0.012 * sin(ax * 6.1 + 1.3);
  if (uv.y < y3) col = mix(col, high * lift * 0.45, 0.9);
  return col;
}
`;
