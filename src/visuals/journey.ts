import { TRAIN_LAYERS } from './glsl/layers';
import { FOREST_LAYERS } from './glsl/layers';
import { mulberry } from './math';
import { RcTurns } from './rcTurns'; // rainCorridor: the flight turns corners

/**
 * Journey state for the four infinite worlds.
 *
 * All travel is integrated here in JS doubles and handed to the shaders as an
 * integer cell plus a 0..1 fraction. GPU floats therefore only ever see small
 * numbers, so the picture is exactly as sharp after eight hours (or eight days
 * in a pinned tab) as in the first second — v1 fed raw seconds-since-load into
 * the shader, which slowly quantises.
 *
 * The cable code ("26-GENEVA-4821") is hashed into four floats and a handful of
 * integer lattice offsets: every code is a different place, and the same code
 * is the same place on every machine.
 */

const CELL_MASK = 0xfffff; // 2^20 cells; a multiple of every lattice period the shaders use

export function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Seed 0 is replaced, as it always was here. */
const mulberryJ = (seed: number): (() => number) => mulberry(seed >>> 0 || 0x9e3779b9);

export function split(v: number): [number, number] {
  const fl = Math.floor(v);
  const cell = ((fl % (CELL_MASK + 1)) + CELL_MASK + 1) % (CELL_MASK + 1);
  return [cell, v - fl];
}

export interface Biome {
  name: string;
  /** amplitude, ridge fold, terrace, water level (-1 = dry) */
  a: [number, number, number, number];
  /** snowline, valley half-width, erosion, octave gain */
  b: [number, number, number, number];
  /** aurora, strata, tree line, haze */
  c: [number, number, number, number];
  /** how much relief survives on the valley floor (0 = flat corridor) */
  floor: number;
  low: [number, number, number];
  high: [number, number, number];
  cap: [number, number, number];
}

export const BIOMES: Biome[] = [
  {
    name: 'alpine',
    a: [2.1, 0.62, 0.0, 0.05],
    b: [0.27, 0.62, 0.8, 0.52],
    c: [0, 0, 0.2, 1.0],
    floor: 0.07,
    low: [0.17, 0.25, 0.14],
    high: [0.4, 0.38, 0.4],
    cap: [0.95, 0.97, 1.0],
  },
  {
    name: 'dunes',
    a: [0.95, 0.88, 0.0, -1],
    b: [9, 0.6, 0.12, 0.3],
    c: [0, 0, -1, 1.3],
    floor: 0.42,
    low: [0.66, 0.42, 0.25],
    high: [0.9, 0.62, 0.36],
    cap: [0.98, 0.76, 0.5],
  },
  {
    name: 'mesa',
    a: [1.7, 0.12, 0.92, 0.03],
    b: [9, 0.7, 0.4, 0.46],
    c: [0, 1, 0.08, 0.95],
    floor: 0.06,
    low: [0.46, 0.25, 0.17],
    high: [0.78, 0.43, 0.27],
    cap: [0.9, 0.7, 0.5],
  },
  {
    name: 'archipelago',
    a: [1.7, 0.35, 0.0, 0.5],
    b: [9, 1.3, 0.8, 0.5],
    c: [0, 0, 0.62, 0.9],
    floor: 0.06,
    low: [0.14, 0.3, 0.15],
    high: [0.4, 0.37, 0.31],
    cap: [0.8, 0.78, 0.7],
  },
  {
    name: 'fjord',
    a: [1.9, 0.5, 0.0, 0.17],
    b: [0.24, 0.85, 0.8, 0.5],
    c: [1, 0, 0.16, 1.05],
    floor: 0.05,
    low: [0.19, 0.22, 0.24],
    high: [0.38, 0.4, 0.45],
    cap: [0.93, 0.96, 1.0],
  },
];

export class Journey {
  /** Four 0..1 floats derived from the cable code. */
  seedF: [number, number, number, number] = [0, 0, 0, 0];
  /** Integer lattice offsets derived from the cable code. */
  private off: number[] = [];
  biome: Biome = BIOMES[0];

  private rangeZ = 0;
  private cloudZ = 0;
  private train = 0;
  private zoom = 0;
  private cityZ = 0;
  private forestX = 0;
  pfPace = 1; // pixelForest: the courier's walking pace (0..1), eased to a stop at a waystone
  private grid = 0;
  private morph = 0;
  ntSpeed = 1; // nightTrain: travel-speed factor, eased to 0 while the train stands at a halt
  resT = 0; // residence: seconds of (unhurried) camera drift in the reception room
  readonly rcTurns = new RcTurns(); // rainCorridor
  rcHold = false; // rainCorridor: no turn is laid while the motorcade or an event is on

  setSeed(seed: string): void {
    const rnd = mulberryJ(hashSeed(`${seed}:world`));
    this.seedF = [rnd(), rnd(), rnd(), rnd()];
    this.off = [];
    for (let i = 0; i < 12; i++) this.off.push(Math.floor(rnd() * (CELL_MASK + 1)));
    this.biome = BIOMES[Math.min(BIOMES.length - 1, Math.floor(this.seedF[0] * BIOMES.length))];
    this.rcTurns.reset(this.off[0], this.off[1] & 0xffff, mulberryJ(hashSeed(`${seed}:turns`)), this.cityZ); // rainCorridor
  }

  /** Advance travel. `motion` is 0 under prefers-reduced-motion. */
  advance(dt: number, world: number, intensity: number, motion: number): void {
    const push = dt * motion * (0.82 + 0.4 * intensity);
    if (world === 5) this.rangeZ += push * 0.21;
    else if (world === 6) this.cloudZ += push * 0.2;
    else if (world === 7) {
      this.train += push * 0.42;
      this.train -= push * 0.42 * (1 - this.ntSpeed); // nightTrain: every layer follows the same eased speed
      this.morph += push * 0.0016;
    } else if (world === 8) this.zoom += push * 0.022;
    else if (world === 9) this.cityZ += push * 0.58;
    else if (world === 10) this.forestX += push * 0.15; // pixelForest: an unhurried walking pace
    else if (world === 3) this.grid = (this.grid + dt * motion * 1.85) % 1;
    if (world === 10) this.forestX -= push * 0.15 * (1 - this.pfPace); // pixelForest: the courier rests
    if (world === 13) this.resT += dt * motion; // residence: the camera's slow drift clock
  }

  /** Test hook: jump every journey forward as if `seconds` of flight had passed. */
  skip(seconds: number): void {
    this.rangeZ += seconds * 0.21;
    this.cloudZ += seconds * 0.2;
    this.train += seconds * 0.42;
    this.morph += seconds * 0.0016;
    this.zoom += seconds * 0.022;
    this.cityZ += seconds * 0.58;
    this.forestX += seconds * 0.15; // pixelForest
    this.grid = (this.grid + seconds * 1.85) % 1;
  }

  get cloudSeaZ(): number { return this.cloudZ; } // cloudSea: distance flown, anchors the flight's chapters
  get gridPhase(): number {
    return this.grid;
  }

  // -- Endless Range -------------------------------------------------------
  private static pathX(zw: number): number {
    return 3.0 * Math.sin(zw * 0.0736311) + 0.9 * Math.sin(zw * 0.1718058 + 1.7);
  }

  range(pointerX: number, pointerY: number, sunAlt: number) {
    const [zc, zf] = split(this.rangeZ + this.off[0]);
    // The lane drifts at ~3% of forward speed: the flight never retraces its own valley.
    const [lc, lf] = split(this.rangeZ * 0.031 + this.off[1]);
    const zw = (zc & 255) + zf;
    const x0 = Journey.pathX(zw);
    const lead = 2.2;
    const dx = Journey.pathX(zw + lead) - x0;
    const b = this.biome;
    const camY = Math.max(b.a[3], b.a[0] * b.floor * 0.8) + 0.3;
    const az = (this.seedF[1] - 0.5) * 0.9 + 0.12 * Math.sign(this.seedF[1] - 0.5);
    const alt = sunAlt;
    return {
      cell: [lc, zc, 0, 0],
      frac: [lf, zf, 0, 0],
      ro: [x0, camY, 0],
      fw: [dx * 0.75 + pointerX * 0.14, -0.1 + pointerY * 0.05, lead],
      sun: [Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)],
      pA: [b.a[0] * (0.85 + this.seedF[2] * 0.3), b.a[1], b.a[2], b.a[3]],
      pB: [b.b[0], b.b[1] * (0.85 + this.seedF[3] * 0.35), b.b[2], b.b[3]],
      pC: b.c,
      pD: [b.floor, b.name === 'dunes' ? 1 : 0, 0, 0],
      c0: b.low,
      c1: b.high,
      c2: b.cap,
    };
  }

  // -- Above the Weather ---------------------------------------------------
  cloudSea(pointerX: number, pointerY: number, sunAlt: number) {
    const [zc, zf] = split(this.cloudZ + this.off[2]);
    const [lc, lf] = split(this.cloudZ * 0.045 + this.off[3]);
    const az = (this.seedF[1] - 0.5) * 1.0 + 0.16 * Math.sign(this.seedF[1] - 0.5);
    const alt = Math.min(sunAlt, 0.2);
    return {
      cell: [lc, zc, 0, 0],
      frac: [lf, zf, 0, 0],
      ro: [0, 2.0, 0],
      fw: [pointerX * 0.12, -0.09 + pointerY * 0.05, 1.0],
      sun: [Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)],
      // tower strength, peaks on/off, cirrus amount, billow scale
      pA: [0.55 + this.seedF[0] * 0.75, this.seedF[2] > 0.42 ? 1 : 0, 0.25 + this.seedF[3] * 0.75, 0.85 + this.seedF[2] * 0.4],
      pB: [0, 0, 0, 0],
      pC: [0, 0, 0, 0],
    };
  }

  // -- Night Train ---------------------------------------------------------
  ntPoles(): number { return this.train * TRAIN_LAYERS[5].parallax * TRAIN_LAYERS[5].freq + this.off[5] + 5 * 4099; } // nightTrain: unwrapped pole-layer travel
  nightTrain() {
    const layerCell: number[] = [];
    const layerFrac: number[] = [];
    for (let i = 0; i < 8; i++) {
      const L = TRAIN_LAYERS[i];
      const [c, f] = split(this.train * L.parallax * L.freq + this.off[4 + (i % 4)] + i * 4099);
      layerCell.push(c);
      layerFrac.push(f);
    }
    const [mc, mf] = split(this.morph + this.off[8]);
    return {
      layerCell,
      layerFrac,
      cell: [0, 0, mc, 0],
      frac: [0, 0, mf, 0],
      // relief, celestial x, village density, forest mix
      pA: [0.8 + this.seedF[0] * 0.65, 0.2 + this.seedF[1] * 0.6, 0.25 + this.seedF[2] * 0.6, this.seedF[3]],
    };
  }

  // -- Deep Field ----------------------------------------------------------
  deepField() {
    // start low in the 2^20 cell range so the wrap (a visible jump) is >1 year of travel away
    const [zc, zf] = split(this.zoom + (this.off[9] & 0xffff));
    const rot = ((this.zoom * 0.11 * (this.seedF[2] > 0.5 ? 1 : -1)) % (Math.PI * 2)) + this.seedF[2] * 6.28;
    return {
      cell: [zc, this.off[10] & 0xffff, this.off[11] & 0xffff, 0],
      frac: [zf, rot, 0, 0],
      // hue bias, nebula density, dust amount, galaxy presence
      pA: [this.seedF[0], 0.55 + this.seedF[1] * 0.6, 0.3 + this.seedF[3] * 0.6, this.seedF[2]],
      // travel since the page opened (octaves): schedules the long-session courier
      pB: [this.zoom, 0, 0, 0],
    };
  }

  // -- Rain Corridor (endless megacity canyon) --------------------------
  rainCorridor(pointerX: number, pointerY: number, sunAlt: number) {
    // rainCorridor: the camera's place in the corridor's own frame, which a turn swaps (rcTurns.ts)
    const pose = this.rcTurns.pose(this.cityZ, this.rcHold);
    const [zc, zf] = split(pose.z);
    const swayX = Math.sin(this.cityZ * 0.14 + this.seedF[1] * 6.28) * 0.46 * pose.swayK;
    const altY = 4.6 + Math.sin(this.cityZ * 0.09 + this.seedF[2] * 6.28) * 0.68;
    // the sun and moon keep their place in the sky whichever way the avenue runs
    const az = (this.seedF[3] - 0.5) * 0.9 - this.rcTurns.heading;
    // looking ahead along the arc during a turn (yaw), with the sway's own small lean
    const fx = -swayX * 0.18 + pointerX * 0.16;
    const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw);
    const T = this.rcTurns.T;
    return {
      cell: [this.off[1] & 0xffff, zc, T[0], T[1]],
      frac: [0, zf, this.rcTurns.nextC, this.rcTurns.turnDir],
      ro: [swayX + pose.x, altY, 0],
      fw: [fx * cy + sy, 0.06 + pointerY * 0.08, -fx * sy + cy],
      sun: [Math.sin(az) * Math.cos(sunAlt), Math.sin(sunAlt), Math.cos(az) * Math.cos(sunAlt)],
      // neon hue bias, fog density, sky traffic density, sign brightness
      pA: [this.seedF[0], 0.85 + this.seedF[1] * 0.4, 0.68 + this.seedF[2] * 0.24, 0.95 + this.seedF[3] * 0.25],
    };
  }

  /** rainCorridor: the turn is done; swap to the boulevard's frame (after the frame that finished it is drawn). */
  rcTurnCommit(): void { this.rcTurns.commit(this.cityZ); }

  // -- 8-Bit Woods (Procedural Pixel-Art RPG Forest) -----------------------
  pfRef(): [number, number] { return [this.forestX, this.off[4] + 4 * 3571]; } // pixelForest: travel + waystone-layer offset
  pixelForest() {
    const layerCell: number[] = [];
    const layerFrac: number[] = [];
    for (let i = 0; i < 8; i++) {
      const L = FOREST_LAYERS[i];
      const [c, f] = split(this.forestX * L.parallax * L.freq + this.off[4 + (i % 4)] + i * 3571);
      layerCell.push(c);
      layerFrac.push(f);
    }
    return {
      layerCell,
      layerFrac,
      // autumn/golden foliage tint, celestial x, shrine density, mist strength
      pA: [this.seedF[0], this.seedF[1], this.seedF[2], this.seedF[3]],
    };
  }
}
