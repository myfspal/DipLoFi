/**
 * The faint glow in the clouds before distant thunder (audio/thunder.ts). It lifts the three sky colours around
 * one place on the skyline, so every scene that paints its sky, haze and windows from them gets the glow behind
 * its own silhouettes. Goes between COMMON and a world's own code; MAIN calls stormSky() first.
 */
export const STORM = `
uniform vec4 u_storm;       // x: lift of the sky colours, y: where along the screen (0..1), z: the glow itself 0..1
vec3 stTop, stMid, stHor, stLift;
void stormSky(vec2 uv) {
  stTop = u_skyTop;
  stMid = u_skyMid;
  stHor = u_horizon;
  stLift = vec3(0.0);
  if (u_storm.x <= 0.0) return;
  float dx = (uv.x - u_storm.y) * 3.2;
  float cloud = 0.55 + 0.9 * fbm(uv * vec2(3.2, 5.0) + u_storm.y * 40.0);
  stLift = vec3(0.66, 0.74, 1.0) * u_storm.x * exp(-dx * dx) * cloud;
  stTop += stLift * 0.4;
  stMid += stLift * 0.8;
  stHor += stLift;
}
#define u_skyTop stTop
#define u_skyMid stMid
#define u_horizon stHor
`;
