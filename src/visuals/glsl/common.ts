/**
 * Shared GLSL prelude for every DipLoFi world.
 *
 * Each world is compiled as its own small program (lazily, the first time it is
 * shown) rather than one giant shader with nine branches: ANGLE/D3D unrolls
 * loops at compile time, so a single monolithic raymarching shader can stall a
 * locked-down Windows laptop for seconds at start-up.
 */

export const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_resolution;
uniform float u_time;       // seconds, kept small by the renderer (see WorldRenderer.wrapClock)
uniform float u_bass;
uniform float u_energy;
uniform float u_highs;
uniform float u_intensity;  // slow arrangement energy 0..1
uniform vec2 u_pointer;     // normalized -1..1 gentle parallax
uniform float u_onCall;     // 0..1: Staffer on Duty laptop and phone on the beach
uniform float u_rain;       // 0..1 dampness / reflection sheen
uniform vec2 u_sprintGlow;  // classic postcards: x envelope 0..1 for ~32 s after a completed sprint, y seconds since

// Sky state, blended on the CPU (see sky.ts)
uniform vec3 u_skyTop;
uniform vec3 u_skyMid;
uniform vec3 u_horizon;
uniform vec3 u_accent;
uniform vec3 u_sunCol;
uniform vec4 u_sky;         // x: night 0..1, y: sun/moon elevation, z: ambient, w: moon 0..1

// Journey state for the infinite worlds. Travel is integrated in JS doubles and
// handed over as integer cell + fractional part, so precision never degrades.
uniform ivec4 u_cell;
uniform vec4 u_frac;
uniform vec4 u_seed;        // four 0..1 floats hashed from the cable code
uniform vec4 u_pA;
uniform vec4 u_pB;
uniform vec4 u_pC;
uniform vec4 u_pD;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_ro;
uniform vec3 u_fw;
uniform vec3 u_sun;
uniform float u_gridPhase;
uniform float u_layerFrac[8];
uniform int u_layerCell[8];
uniform sampler2D u_noise;

const float PI = 3.14159265;
const float TAU = 6.2831853;

// ---------------------------------------------------------------------------
// v1 hash noise (kept so the postcard worlds render exactly as before)
// ---------------------------------------------------------------------------
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}

// ---------------------------------------------------------------------------
// Exact integer hashing (no float-precision drift, ever)
// ---------------------------------------------------------------------------
float hashU(uint n) {
  n ^= n >> 16;
  n *= 0x7feb352dU;
  n ^= n >> 15;
  n *= 0x846ca68bU;
  n ^= n >> 16;
  return float(n) * (1.0 / 4294967296.0);
}

float hashI(int a) { return hashU(uint(a) * 0x9E3779B1U + 0x632BE5ABU); }
float hashI2(ivec2 c) { return hashU(uint(c.x) * 0x9E3779B1U ^ (uint(c.y) * 0x85EBCA77U + 0x27D4EB2FU)); }

// ---------------------------------------------------------------------------
// Lattice noise from the generated texture: one texelFetch per sample.
// 'o' is an integer cell offset, so position = cell (int) + local (float).
// ---------------------------------------------------------------------------
vec4 latt(ivec2 i) { return texelFetch(u_noise, i & 255, 0); }

// value + analytic derivatives (quintic interpolation)
vec3 noised(vec2 x, ivec2 o) {
  vec2 i = floor(x);
  vec2 f = x - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec4 t = latt(ivec2(i) + o);
  float k1 = t.y - t.x;
  float k2 = t.z - t.x;
  float k4 = t.x - t.y - t.z + t.w;
  return vec3(t.x + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * vec2(k1 + k4 * u.y, k2 + k4 * u.x));
}

float noiset(vec2 x, ivec2 o) {
  vec2 i = floor(x);
  vec2 f = x - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec4 t = latt(ivec2(i) + o);
  return mix(mix(t.x, t.y, u.x), mix(t.z, t.w, u.x), u.y);
}

// Octave step that maps the integer lattice onto itself (rotation 26.57 deg,
// lacunarity sqrt(5)), so a 256-periodic lattice stays seamless at any octave
// when the camera cell wraps.
const mat2 OCT = mat2(2.0, 1.0, -1.0, 2.0);
ivec2 octCell(ivec2 o) { return ivec2(2 * o.x - o.y, o.x + 2 * o.y) & 255; }

float fbmt(vec2 x, ivec2 o) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noiset(x, o);
    x = OCT * x;
    o = octCell(o);
    a *= 0.5;
  }
  return v;
}

// Texture-backed twin of fbm(): same rotation and lacunarity, so a scene that
// never wraps its camera cell keeps fbm's look at one fetch per octave.
float fbmr(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noiset(p, ivec2(0));
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}

// ---------------------------------------------------------------------------
// Stars. v1 used a hard cutoff and a fixed sub-pixel radius, which aliases and
// flickers as soon as the canvas is rendered below native resolution. Here the
// radius never drops below ~0.8 px and brightness is energy-compensated.
// ---------------------------------------------------------------------------
float starCell(vec2 p, float density, float cellPx, float seedOff) {
  vec2 g = p * density;
  ivec2 id = ivec2(floor(g));
  vec2 f = g - floor(g) - 0.5;
  float rnd = hashI2(id + ivec2(int(seedOff), 71));
  float pick = smoothstep(0.955, 0.975, rnd);
  if (pick <= 0.0) return 0.0;
  vec2 offset = vec2(hashI2(id + ivec2(17, 3)) - 0.5, hashI2(id + ivec2(91, 7)) - 0.5) * 0.55;
  float d = length(f - offset);
  float r0 = 0.085;
  float r = max(r0, 0.85 / max(cellPx, 1.0));
  float twinkle = 0.6 + 0.4 * sin(u_time * (1.2 + rnd * 3.0) + rnd * 40.0);
  float mag = 0.35 + 0.65 * hashI2(id + ivec2(5, 113));
  return smoothstep(r, 0.0, d) * (r0 * r0) / (r * r) * twinkle * pick * mag * 2.2;
}

// screen-space starfield (p is aspect-corrected, 1 unit = screen height)
float starField(vec2 p, float density, float t) {
  return starCell(p + vec2(0.0, t * 0.0), density, u_resolution.y / density, 0.0);
}

// Chroma-preserving filmic curve (v4). The old per-channel x/(x+0.88) pulled every channel of a colour
// toward the same value as it brightened, so sunsets went taupe and neon went matte, and a 1.0 white
// showed at 0.55. Here a hue-preserving branch (luminance mapped, colour scaled with it) is blended with
// a per-channel Reinhard; near a channel's ceiling it hands over to the per-channel curve, so emissives
// still roll off without clipping or washing to pastel. Darks are nearly unchanged (night stays night,
// the HUD keeps its contrast); mid-tones gain about 10% and keep their saturation.
vec3 tonemap(vec3 c) {
  c = max(c, 0.0) * 1.06;
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 per = c / (c + 0.8);
  vec3 lum = c / (L + 0.8);
  float mx = max(lum.r, max(lum.g, lum.b));
  vec3 m = mix(per, lum, 0.65 * (1.0 - smoothstep(0.75, 1.1, mx)));
  return pow(min(m, vec3(1.0)), vec3(0.92));
}

// Shared 2D distance helpers (V4V-05: one copy here instead of one per world; the worlds alias them)
float sdBox2(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdRBox2(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdSeg2(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float aaFill(float d, float aa) { return clamp(0.5 - d / aa, 0.0, 1.0); }
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// Shared finishing: rain tint, vignette for UI legibility, filmic curve, dither
vec3 finish(vec3 col, vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  col = mix(col, col * vec3(0.88, 0.93, 1.02), u_rain * 0.22);
  float vig = 1.0 - dot(p * vec2(0.55, 0.65), p * vec2(0.55, 0.65)) * 0.42;
  col *= clamp(vig, 0.52, 1.0);
  col = tonemap(col);
  col += (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.008;
  return col;
}
`;

export const MAIN = (fn: string): string => `
void main() {
  stormSky(v_uv);
  vec3 col = ${fn}(v_uv);
  outColor = vec4(finish(col, v_uv), 1.0);
}
`;

/** Cross-fade pass: draws the snapshot of the previous frame over the new world. */
export const BLIT_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform float u_alpha;
void main() {
  outColor = vec4(texture(u_tex, v_uv).rgb, u_alpha);
}
`;
