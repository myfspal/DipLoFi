/**
 * The Diplomatic Passport's record: a private, local log of where the listener has been.
 *
 * Kept under its own localStorage key, beside `diplofi:v2` and never inside it, so the existing prefs are
 * neither renamed nor repurposed, and "Burn bag" can erase the passport without touching saved mixes or
 * settings. Read back defensively: anything malformed is dropped, never thrown. Nothing here is ever sent
 * anywhere; analytics never see it.
 *
 * There are no streaks: nothing counts days in a row, and nothing asks the listener to come back.
 */

import { DIPLOMATIC_POSTS } from './audio/prng';
import { ENCOUNTER_IDS } from './encounters';
import { GENRE_ORDER, GENRES, type GenreId } from './state';

const KEY = 'diplofi:passport';

/** Rank, by hours listened. Draft: the owner has not approved the thresholds yet (docs/v3/PASSPORT-DRAFT.md). */
export const RANKS: Array<{ title: string; hours: number }> = [
  { title: 'Third Secretary', hours: 0 },
  { title: 'Second Secretary', hours: 8 },
  { title: 'First Secretary', hours: 25 },
  { title: 'Counselor', hours: 60 },
  { title: 'Minister-Counselor', hours: 120 },
  { title: 'Chargé d’Affaires, a.i.', hours: 200 },
  { title: 'Ambassador Extraordinary and Plenipotentiary', hours: 400 },
  // Above ambassador, the Department's own ladder (owner, 14 Dec 2026). About 1.5x apart, as below.
  { title: 'Assistant Secretary', hours: 650 },
  { title: 'Under Secretary', hours: 1000 },
  { title: 'Deputy Secretary', hours: 1500 },
  { title: 'Secretary of State', hours: 2200 },
];

/** Endorsements: inside jokes earned by behaviour. Draft copy, see docs/v3/PASSPORT-DRAFT.md. */
export const ENDORSEMENTS = {
  cancelled: { lines: ['CANCELLED', 'WITHOUT PREJUDICE'], ink: 'red', note: 'Left a station within ten seconds.' },
  handshake: { lines: ['HANDSHAKE ACCEPTED'], ink: 'green', note: 'Opened a mix someone shared.' },
  cleared: { lines: ['CLEARED BY: EVERYONE'], ink: 'blue', note: 'Locked chords, beat and melody at once.' },
  rnr: { lines: ['R&R TAKEN'], ink: 'green', note: 'Sat through a whole break.' },
  language: { lines: ['LANGUAGE DESIGNATED 3i'], ink: 'violet', note: 'Three hours on Language Study.' },
  overtaken: { lines: ['OVERTAKEN BY EVENTS'], ink: 'blue', note: 'Twenty new variations in one sitting.' },
  curtailed: { lines: ['CURTAILED', 'NO FAULT OF THE BEARER'], ink: 'red', note: 'Reset a sprint before it was done.' },
  homeleave: { lines: ['HOME LEAVE'], ink: 'violet', note: 'Came back after a month away.' },
  night: { lines: ['NIGHT', 'DIFFERENTIAL'], ink: 'violet', note: 'Ten hours between midnight and five.' },
} as const;
export type EndorsementId = keyof typeof ENDORSEMENTS;

export interface PassportRecord {
  /** First visit this record knows of (epoch ms). */
  since: number;
  /** Last time anything was written (epoch ms), for Home leave. */
  seen: number;
  /** Minutes listened, in total. Fractions kept. */
  listenedMin: number;
  /** Minutes listened in each local hour of the day, 0-23. */
  hourMin: number[];
  /** Minutes listened on the Language Study tasking. */
  languageMin: number;
  /** Sprints filed. */
  sprints: number;
  /** Station → first heard (epoch ms); 0 = heard before this record existed ("on file"). */
  stamped: Partial<Record<GenreId, number>>;
  /** Cable-code city → first played (epoch ms). */
  cities: Record<string, number>;
  /** The first cable code on record, shown as the passport's number. */
  firstCode: string;
  /** Endorsement → when earned (epoch ms). */
  endorsed: Partial<Record<EndorsementId, number>>;
  /** Encounter id (see encounters.ts) → first seen (epoch ms). Absent in older records. */
  encounters: Record<string, number>;
}

function blank(now: number): PassportRecord {
  return { since: now, seen: now, listenedMin: 0, hourMin: new Array(24).fill(0), languageMin: 0, sprints: 0, stamped: {}, cities: {}, firstCode: '', endorsed: {}, encounters: {} };
}

const num = (x: unknown, max = Number.MAX_SAFE_INTEGER): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(x, max) : 0);

function parse(raw: string | null): PassportRecord | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (!p || typeof p !== 'object') return null;
    const now = Date.now();
    const r = blank(num(p.since) || now);
    r.seen = num(p.seen) || r.since;
    r.listenedMin = num(p.listenedMin);
    if (Array.isArray(p.hourMin) && p.hourMin.length === 24) r.hourMin = p.hourMin.map((x) => num(x));
    r.languageMin = num(p.languageMin);
    r.sprints = Math.floor(num(p.sprints));
    if (p.stamped && typeof p.stamped === 'object') {
      for (const [k, v] of Object.entries(p.stamped as Record<string, unknown>)) if (Object.prototype.hasOwnProperty.call(GENRES, k)) r.stamped[k as GenreId] = num(v);
    }
    if (p.cities && typeof p.cities === 'object') {
      for (const [k, v] of Object.entries(p.cities as Record<string, unknown>)) if ((DIPLOMATIC_POSTS as readonly string[]).includes(k)) r.cities[k] = num(v);
    }
    r.firstCode = typeof p.firstCode === 'string' ? p.firstCode.slice(0, 24) : '';
    if (p.endorsed && typeof p.endorsed === 'object') {
      for (const [k, v] of Object.entries(p.endorsed as Record<string, unknown>)) if (Object.prototype.hasOwnProperty.call(ENDORSEMENTS, k)) r.endorsed[k as EndorsementId] = num(v);
    }
    if (p.encounters && typeof p.encounters === 'object') {
      // only real times: a damaged entry is dropped, so the encounter can be recorded again
      for (const [k, v] of Object.entries(p.encounters as Record<string, unknown>)) if (ENCOUNTER_IDS.includes(k) && num(v) > 0) r.encounters[k] = num(v);
    }
    return r;
  } catch {
    return null;
  }
}

/** What the old prefs already know, for a record started now. */
export interface Known {
  stationsHeard: GenreId[];
  lifetimeSprints: number;
}

export class Passport {
  private rec: PassportRecord;
  private saveTimer: number | null = null;
  /** Set once at load: the last visit was more than thirty days ago. */
  readonly backFromLeave: boolean;
  private listeners = new Set<() => void>();

  constructor(known: Known, now = Date.now()) {
    const stored = parse(window.localStorage.getItem(KEY));
    if (stored) {
      this.rec = stored;
      this.backFromLeave = now - stored.seen > 30 * 86_400_000;
    } else {
      // A first passport: start from what the old prefs know. Stations heard before have no date.
      this.rec = blank(now);
      for (const g of known.stationsHeard) this.rec.stamped[g] = 0;
      this.rec.sprints = Math.floor(num(known.lifetimeSprints));
      this.backFromLeave = false;
    }
  }

  get(): Readonly<PassportRecord> {
    return this.rec;
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    this.rec.seen = Date.now();
    if (this.saveTimer === null) {
      this.saveTimer = window.setTimeout(() => {
        this.saveTimer = null;
        this.flush();
      }, 1000);
    }
    this.listeners.forEach((fn) => fn());
  }

  flush(): void {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(this.rec));
    } catch {
      /* storage full or blocked: the passport lives for this visit only */
    }
  }

  /** Adds listening time, spread over the local hours it fell in. */
  addListening(fromMs: number, toMs: number, onLanguageStudy: boolean): void {
    if (toMs <= fromMs) return;
    let t = fromMs;
    while (t < toMs) {
      const d = new Date(t);
      const hourEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
      const end = Math.min(toMs, hourEnd);
      this.rec.hourMin[d.getHours()] += (end - t) / 60000;
      t = end;
    }
    const min = (toMs - fromMs) / 60000;
    this.rec.listenedMin += min;
    if (onLanguageStudy) this.rec.languageMin += min;
    if (this.rec.languageMin >= 180) this.endorse('language', false);
    if (this.lateMinutes() >= 600) this.endorse('night', false);
    this.changed();
  }

  /** Minutes listened between midnight and five. */
  lateMinutes(): number {
    return this.rec.hourMin.slice(0, 5).reduce((a, b) => a + b, 0);
  }

  /** A station was heard, with this cable code. */
  heard(genre: GenreId, code: string, now = Date.now()): void {
    let changed = false;
    if (!(genre in this.rec.stamped)) {
      this.rec.stamped[genre] = now;
      changed = true;
    }
    const city = cityOf(code);
    if (city && !(city in this.rec.cities)) {
      this.rec.cities[city] = now;
      changed = true;
    }
    if (!this.rec.firstCode && code) {
      this.rec.firstCode = code;
      changed = true;
    }
    if (changed) this.changed();
  }

  /** An encounter was seen. True when it is the first time. */
  encountered(id: string, now = Date.now()): boolean {
    if (!ENCOUNTER_IDS.includes(id) || id in this.rec.encounters) return false;
    this.rec.encounters[id] = now;
    this.changed();
    return true;
  }

  sprintFiled(): void {
    this.rec.sprints++;
    this.changed();
  }

  /** True when this was earned just now. */
  endorse(id: EndorsementId, notify = true): boolean {
    if (this.rec.endorsed[id] !== undefined) return false;
    this.rec.endorsed[id] = Date.now();
    if (notify) this.changed();
    return true;
  }

  /** Burn bag: everything goes, and the record starts again empty (not from the old prefs). */
  burn(): void {
    this.rec = blank(Date.now());
    this.flush();
    this.listeners.forEach((fn) => fn());
  }
}

/** The post in a cable code (26-DUBLIN-3592 or DUBLIN-3592), if it is one of the 24. */
export function cityOf(code: string): string | null {
  const parts = code.toUpperCase().split('-');
  for (const p of parts) if ((DIPLOMATIC_POSTS as readonly string[]).includes(p)) return p;
  return null;
}

export function rankFor(hours: number): { title: string; next: { title: string; hours: number } | null } {
  let i = 0;
  while (i + 1 < RANKS.length && hours >= RANKS[i + 1].hours) i++;
  return { title: RANKS[i].title, next: RANKS[i + 1] ?? null };
}

export const STATION_COUNT = GENRE_ORDER.length;
export const CITY_COUNT = DIPLOMATIC_POSTS.length;
