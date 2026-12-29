/**
 * The Border's riders: where the mules and the camel are, and which way they face. They walk the ground itself, in metres,
 * so an animal always goes the way it is pointing: head-on down the road, a quarter turn aside at the arm while the
 * papers are read, on through it, and round to our left across the apron. glsl/borderPost.ts draws them from u_bpR.
 */

/** Metres across and away, to the picture: a person of 1.75 m is 0.545 k tall, k being how far below the horizon they stand. */
const M = 0.545 / 1.75;
const FOCAL = 0.9 / M; // k times how many metres off
const HALF = Math.PI / 2;

interface Ride {
  /** set out from far up the road, at the arm, on again, gone */
  t: readonly [number, number, number, number];
  /** metres to our right of the point the road comes from, and how far below the horizon they stop */
  x: number; k: number;
  /** metres walked in one full step, and metres a second once on their way again */
  step: number; pace: number;
}
const RIDES: Readonly<Record<number, Ride>> = {
  4 /* BP_TRAVELLERS */: { t: [20.5, 40, 58, 79], x: 0.35, k: 0.155, step: 1.1, pace: 1.35 },
  11 /* BP_CROWN */: { t: [22.5, 43, 63, 82], x: 0.6, k: 0.158, step: 1.1, pace: 1.35 },
  14 /* BP_COURIER */: { t: [20.5, 41, 60, 79], x: 0.7, k: 0.16, step: 1.38, pace: 1.35 },
};
const FAR_K = 0.05;      // where they come into view
const TURN_K = 0.19;     // past the arm and the guard: they begin to turn
const RADIUS = 3.6;      // of the turn, in metres
const ACROSS = 0.14;     // then a shade nearer all the way (radians off square across)
const ASIDE = 0.62;      // how far they swing round while they wait
const BEHIND = 3.1, BESIDE = 1.5; // the second rider, metres behind and to the first one's left

const ease = (a: number, b: number, v: number): number => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
/** Seconds of walking since a, gathering pace over r seconds. */
const gather = (s: number, r: number): number => (s <= 0 ? 0 : s < r ? (s * s) / (2 * r) : s - r / 2);

/** On their way, s metres past the arm (less than 0: still coming): metres across, metres off, and the heading. */
function at(r: Ride, s: number): [number, number, number] {
  const z0 = FOCAL / r.k, z1 = FOCAL / TURN_K, straight = z0 - z1;
  if (s < straight) return [r.x, z0 - s, HALF];
  const a = Math.min((s - straight) / RADIUS, HALF - ACROSS), h = HALF - a;
  const x = r.x - RADIUS * (1 - Math.cos(a)), z = z1 - RADIUS * Math.sin(a);
  const on = s - straight - a * RADIUS;
  return [x - on * Math.cos(h), z - on * Math.sin(h), h];
}

export function borderRide(kind: number, t: number, out: Float32Array): Float32Array {
  out.fill(0);
  const r = RIDES[kind];
  if (!r) return out;
  const [t0, t1, t2] = r.t, slow = 2;
  const way = FOCAL / FAR_K - FOCAL / r.k, pace = way / (t1 - t0 - slow / 2);
  const s = t < t2 ? -pace * gather(t1 - t, slow) : r.pace * gather(t - t2, 1.6);
  const wait = ease(t1 - 1.6, t1 + 1.2, t) * (1 - ease(t2 - 0.4, t2 + 2.4, t));
  // the feet go with the ground, and shuffle round as they swing aside
  const phase = s / r.step + wait * 0.9;
  const shuffle = 0.45 * Math.min(1, 6 * wait * (1 - wait));
  const mv = Math.max(shuffle, t < t2 ? 1 - ease(t1 - 1.3, t1, t) : ease(t2, t2 + 1, t));
  for (let i = 0; i < 2; i++) {
    const [x, z, h] = at(r, s - i * BEHIND);
    const px = x + i * BESIDE * Math.sin(h), pz = z - i * BESIDE * Math.cos(h);
    const k = FOCAL / Math.max(pz, 1);
    out[i * 4] = px * M * k;
    out[i * 4 + 1] = k;
    out[i * 4 + 2] = h - ASIDE * wait * (i ? 0.8 : 1);
    out[i * 4 + 3] = ((phase + i * 0.37) % 1 + 1) % 1;
  }
  out[8] = mv;
  return out;
}
