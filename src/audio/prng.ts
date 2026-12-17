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

  /** Weighted pick: weights need not sum to 1. */
  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    let total = 0;
    for (const w of weights) total += w;
    let r = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }
}

/** Hands out every item once in random order before repeating any of them. */
export class ShuffleBag<T> {
  private queue: T[] = [];
  private last: T | undefined;

  constructor(private readonly items: readonly T[]) {}

  next(): T {
    if (this.queue.length === 0) {
      this.queue = [...this.items];
      for (let i = this.queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
      }
      // Never repeat the same line across a reshuffle boundary.
      if (this.queue.length > 1 && this.queue[this.queue.length - 1] === this.last) {
        this.queue.unshift(this.queue.pop() as T);
      }
    }
    this.last = this.queue.pop() as T;
    return this.last;
  }
}

/**
 * A new cable code in the style of a real cable number, YY-POST-NNNNN: the two-digit year it was made, the post, and a
 * five-digit number in that post's sequence (e.g. 26-DUBLIN-35921; owner, 17 Dec 2026, was four digits). Any text is
 * still a valid code, so older codes (26-DUBLIN-3592, DUBLIN-3592) and every saved or shared mix keep playing exactly as before.
 */
export function generateDiplomaticSeed(now = new Date()): string {
  const yy = String(now.getFullYear() % 100).padStart(2, '0');
  const post = DIPLOMATIC_POSTS[Math.floor(Math.random() * DIPLOMATIC_POSTS.length)];
  const code = Math.floor(10000 + Math.random() * 90000);
  return `${yy}-${post}-${code}`;
}
