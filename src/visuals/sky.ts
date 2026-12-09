import { TimeOfDayId } from '../state';

/**
 * Continuous time-of-day model. v1 switched between four hard-coded palettes
 * inside the fragment shader (an int uniform); v2 blends them on the CPU and
 * hands the shader five colours plus a few lighting scalars, so the sky can
 * cross-fade, drift through a full day ("Living Sky") or deepen toward dusk as
 * a drafting sprint runs down — at zero per-pixel cost.
 */
export interface SkyState {
  skyTop: [number, number, number];
  skyMid: [number, number, number];
  horizon: [number, number, number];
  accent: [number, number, number];
  sunCol: [number, number, number];
  /** 0 = no stars, 1 = full night sky */
  night: number;
  /** Elevation of the sun / moon above the horizon (radians-ish; negative = set) */
  sunAlt: number;
  /** Overall ambient light level for lit 3D worlds */
  ambient: number;
  /** 0 = the disc is the sun, 1 = the disc is the moon */
  moon: number;
}

export const TOD_INDEX: Record<TimeOfDayId, number> = {
  dawn: 0,
  golden: 1,
  twilight: 2,
  midnight: 3,
};

// Colours are identical to the v1 palettes so the postcard worlds look the same.
const KEYS: SkyState[] = [
  {
    // Dawn: cool slate indigo to rose-champagne horizon
    skyTop: [0.09, 0.13, 0.22],
    skyMid: [0.24, 0.25, 0.36],
    horizon: [0.88, 0.62, 0.52],
    accent: [0.95, 0.78, 0.56],
    sunCol: [1.0, 0.89, 0.72],
    night: 0.16,
    sunAlt: 0.13,
    ambient: 0.62,
    moon: 0,
  },
  {
    // Golden hour: deep teal zenith to warm terracotta & amber gold
    skyTop: [0.07, 0.16, 0.24],
    skyMid: [0.32, 0.25, 0.26],
    horizon: [0.94, 0.56, 0.32],
    accent: [0.98, 0.79, 0.44],
    sunCol: [1.0, 0.86, 0.55],
    night: 0,
    sunAlt: 0.2,
    ambient: 0.8,
    moon: 0,
  },
  {
    // Twilight: deep Nordic marine blue to burnt amber & teal glow
    skyTop: [0.04, 0.08, 0.15],
    skyMid: [0.11, 0.18, 0.28],
    horizon: [0.68, 0.39, 0.34],
    accent: [0.34, 0.76, 0.74],
    sunCol: [0.96, 0.68, 0.48],
    night: 0.5,
    sunAlt: -0.045,
    ambient: 0.42,
    moon: 0,
  },
  {
    // Midnight: obsidian navy with warm brass & moonlight teal
    skyTop: [0.02, 0.04, 0.08],
    skyMid: [0.05, 0.09, 0.16],
    horizon: [0.16, 0.23, 0.32],
    accent: [0.86, 0.68, 0.38],
    sunCol: [0.9, 0.86, 0.74],
    night: 1,
    sunAlt: 0.27,
    ambient: 0.25,
    moon: 1,
  },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

export function mixSky(a: SkyState, b: SkyState, t: number): SkyState {
  return {
    skyTop: lerp3(a.skyTop, b.skyTop, t),
    skyMid: lerp3(a.skyMid, b.skyMid, t),
    horizon: lerp3(a.horizon, b.horizon, t),
    accent: lerp3(a.accent, b.accent, t),
    sunCol: lerp3(a.sunCol, b.sunCol, t),
    night: lerp(a.night, b.night, t),
    sunAlt: lerp(a.sunAlt, b.sunAlt, t),
    ambient: lerp(a.ambient, b.ambient, t),
    moon: lerp(a.moon, b.moon, t),
  };
}

/** tod is a wrapping float: 0 dawn, 1 golden, 2 twilight, 3 midnight, 4 == 0. */
export function skyAt(tod: number): SkyState {
  const w = ((tod % 4) + 4) % 4;
  const i = Math.floor(w);
  const f = w - i;
  // Ease so the sky lingers near each named time and moves between them.
  const e = f * f * (3 - 2 * f);
  return mixSky(KEYS[i], KEYS[(i + 1) % 4], e);
}
