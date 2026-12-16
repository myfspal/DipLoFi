/** Small numeric helpers shared by the world controllers (V4V-05: one copy instead of several). */

/** Mulberry32: a fast seeded generator, 0 <= r < 1. Seed 0 is a valid (if dull) seed; guard it where needed. */
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** GLSL's smoothstep. */
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Exact integer hash to 0..1, the same as the shaders' hashI. */
export function hashI(a: number): number {
  let n = (Math.imul(a, 0x9e3779b1) + 0x632be5ab) >>> 0;
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d) >>> 0;
  n ^= n >>> 15;
  n = Math.imul(n, 0x846ca68b) >>> 0;
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
