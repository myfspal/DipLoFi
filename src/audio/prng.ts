/**
 * Deterministic pseudo-random number generator (Mulberry32) and
 * diplomatic cable-code seed utilities.
 * Everything generated from a seed produces the exact same progression,
 * motif, and atmosphere when shared with colleagues.
 */

export const DIPLOMATIC_POSTS = [
  'GENEVA',
  'VIENNA',
  'LISBON',
  'KYOTO',
  'NAIROBI',
  'REYKJAVIK',
  'SUVA',
  'MONTEVIDEO',
  'PRAGUE',
  'OSLO',
  'ATHENS',
  'RABAT',
  'WELLINGTON',
  'HELSINKI',
  'SANTIAGO',
  'TALLINN',
  'VALLETTA',
  'KIGALI',
  'SINGAPORE',
  'BOGOTA',
  'EDINBURGH',
  'DUBLIN',
  'BRUSSELS',
  'ZURICH',
] as const;

export function hashSeedString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class SeededRng {
  private state: number;

  constructor(seed: number | string) {
    const numeric = typeof seed === 'string' ? hashSeedString(seed) : seed >>> 0;
    this.state = numeric || 0x9e3779b9;
  }

  /** Returns float in [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns integer in [min, max] inclusive */
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /** Returns float in [min, max) */
  range(min: number, max: number): number {
    return this.next() * (max - min) + min;
  }

  /** Picks a random element from a non-empty array */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Returns true with given probability [0..1] */
  chance(probability: number): boolean {
    return this.next() < probability;
  }
}

export function generateDiplomaticSeed(): string {
  const post = DIPLOMATIC_POSTS[Math.floor(Math.random() * DIPLOMATIC_POSTS.length)];
  const code = Math.floor(1000 + Math.random() * 9000);
  return `${post}-${code}`;
}
