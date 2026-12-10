import { fileFieldObject, isFiled, KIND_PROTOSTAR, type FieldKind } from '../fieldLog';

/**
 * Deep Field, CPU side: mirrors the shader's landmark placement (glsl/deepField.ts,
 * "landmarks" block) with the same integer hashes, a couple of times a second, so
 * the field log only files what has genuinely been on screen and of a readable
 * size for a few seconds. Costs a handful of hashes per sample and nothing per pixel.
 */

// common.ts hashU / hashI2, bit for bit (float(n) rounds to a 24-bit mantissa on the GPU too)
function hashU(n: number): number {
  n >>>= 0;
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d);
  n ^= n >>> 15;
  n = Math.imul(n, 0x846ca68b);
  n ^= n >>> 16;
  return Math.fround(n >>> 0) / 4294967296;
}
const hashI2 = (x: number, y: number): number =>
  hashU(Math.imul(x, 0x9e3779b1) ^ ((Math.imul(y, 0x85ebca77) + 0x27d4eb2f) >>> 0));
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const SAMPLE_MS = 500;
const DWELL_MS = 3000;
const MIN_RADIUS_PX = 16;
// how much of the landmark's unit disc reads as the object (the spiral's faint disc least of all)
const BODY = [0.55, 0.45, 0.25, 0.4];

export interface DeepFieldFrame {
  cell: number[];
  frac: number[];
  pB: number[];
}

export interface SpottedLandmark {
  k: number;
  depth: number;
  kind: FieldKind;
  /** centre in screen space (1 unit = screen height, origin at the centre, y up) */
  x: number;
  y: number;
  /** radius of the visible body in CSS pixels */
  radiusPx: number;
  fade: number;
}

/** Landmarks the shader is drawing right now, with where and how large. Mirrors renderDeepField(). */
export function deepFieldLandmarks(j: DeepFieldFrame, aspect: number, cssHeight: number, lowPower: boolean): SpottedLandmark[] {
  const [zc, cy, cz] = j.cell;
  const zf = j.frac[0];
  const base = Math.round(zc + zf - j.pB[0]);
  const nL = lowPower ? 5 : 7;
  const out: SpottedLandmark[] = [];
  for (let i = 0; i < nL; i++) {
    const l = i - zf;
    if (l >= 3.6 || l <= -1) continue;
    const k = zc + i;
    if (hashI2(k, cy + 7919) >= 0.12) continue;
    const la = hashI2(k, cy + 101) * Math.PI * 2;
    const rad = 0.42 + 0.3 * hashI2(k, 211);
    const mult = Math.pow(2, l) * 1.25;
    const sz = 0.1 + 0.05 * hashI2(k, 307);
    const kf = hashI2(k, cz + 401);
    const kind: FieldKind = kf < 0.34 ? 0 : kf < 0.58 ? 1 : kf < 0.9 ? 2 : 3;
    out.push({
      k,
      depth: k - base,
      kind,
      x: (Math.cos(la) * Math.min(aspect, 1) * 0.85 * rad) / mult,
      y: (Math.sin(la) * 0.6 * rad) / mult,
      radiusPx: (BODY[kind] * sz * cssHeight) / mult,
      fade: smooth(3.6, 2.6, l) * smooth(-1, -0.3, l),
    });
  }
  return out;
}

export class DeepFieldSpotter {
  private nextAt = 0;
  private lastAt = 0;
  private dwell = new Map<number, number>();
  private code = '';

  /** Call every frame while Deep Field is drawn; does real work only every SAMPLE_MS. */
  sample(j: DeepFieldFrame, canvas: HTMLCanvasElement, lowPower: boolean, code: string): void {
    const now = performance.now();
    if (now < this.nextAt) return;
    this.nextAt = now + SAMPLE_MS;
    // layout is read here, behind the gate, never once per frame
    const aspect = canvas.width / Math.max(1, canvas.height);
    const cssHeight = canvas.clientHeight || canvas.height;
    // a gap (hidden tab, another world) does not count as watching
    const gap = now - this.lastAt;
    const dt = gap > SAMPLE_MS * 3 ? 0 : gap;
    this.lastAt = now;
    if (code !== this.code) {
      this.code = code;
      this.dwell.clear();
    }
    const seen = new Set<number>();
    for (const m of deepFieldLandmarks(j, aspect, cssHeight, lowPower)) {
      const inFrame = Math.abs(m.x) < aspect * 0.5 - 0.02 && Math.abs(m.y) < 0.47;
      if (!inFrame || m.fade < 0.5 || m.radiusPx < MIN_RADIUS_PX) continue;
      if (isFiled(code, m.depth)) continue;
      seen.add(m.k);
      const t = (this.dwell.get(m.k) ?? 0) + dt;
      this.dwell.set(m.k, t);
      if (t >= DWELL_MS) fileFieldObject(code, m.kind, m.depth);
    }
    for (const k of this.dwell.keys()) if (!seen.has(k)) this.dwell.delete(k);
  }

  /** A focus sprint ran to its end while Deep Field was showing: file the protostar it kindled (numbered in order). */
  fileProtostar(code: string): void {
    fileFieldObject(code, KIND_PROTOSTAR, 0);
  }
}
