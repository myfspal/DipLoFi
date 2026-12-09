/**
 * Deterministic 256x256 value-noise lattice packed for single-fetch, full-precision
 * bilinear interpolation in the shader: each RGBA texel holds the four corner
 * values (v00, v10, v01, v11) of its lattice cell. Sampling with texelFetch +
 * manual interpolation avoids the 8-bit sub-texel weights of hardware filtering
 * (which terrace heightfields) and gives analytic derivatives for free.
 *
 * Generated in JS at start-up: zero downloads, ~1 MB of GPU memory.
 */
export const NOISE_SIZE = 256;

export function createNoiseData(): Float32Array {
  const n = NOISE_SIZE;
  const base = new Float32Array(n * n);
  // Mulberry32 with a fixed seed: every device gets the same lattice, so a cable
  // code maps to the same landscape everywhere.
  let s = 0x2f6e2b1 >>> 0;
  for (let i = 0; i < base.length; i++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    base[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const data = new Float32Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const y1 = (y + 1) & (n - 1);
    for (let x = 0; x < n; x++) {
      const x1 = (x + 1) & (n - 1);
      const o = (y * n + x) * 4;
      data[o] = base[y * n + x];
      data[o + 1] = base[y * n + x1];
      data[o + 2] = base[y1 * n + x];
      data[o + 3] = base[y1 * n + x1];
    }
  }
  return data;
}
