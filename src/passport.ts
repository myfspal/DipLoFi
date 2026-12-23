/**
 * The Diplomatic Passport's record: a private, local log of where the listener has been.
 *
 * Kept under its own localStorage key, beside `diplofi:v2` and never inside it, so the existing prefs are
 * neither renamed nor repurposed, and "Burn bag" can erase the passport without touching saved mixes or
 * settings. Read back defensively: anything malformed is dropped, never thrown. The record itself is never sent
 * anywhere. The copy on www.myfspal.com counts stamps as they are earned, by id and without saying whose (owner,
 * 22 Dec 2026; see trackStamp in analytics.ts): not hours, cities, dates, encounters or the passport's number.
 *
 * There are no streaks: nothing counts days in a row, and nothing asks the listener to come back.
 */

import { DIPLOMATIC_POSTS } from './audio/prng';
import { ENCOUNTER_IDS, RARE, RETIRED_IDS, type RareId } from './encounters';
import { GENRE_ORDER, GENRES, type GenreId } from './state';

const KEY = 'diplofi:passport';
/** Transfer codes start with this (the version is in it, so a later format can still read this one). */
const CODE_PREFIX = 'DIPLOFI-PASSPORT-1.';

/** Four characters that catch a code cut short or mistyped. */
function check(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36).slice(-4).padStart(4, '0');
}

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
  // Scenes and encounters (DP-14, DP-15). Draft copy for the owner.
  consular: { lines: ['CONSULAR SECTION', 'NUMBER CALLED'], ink: 'blue', note: 'A quarter of an hour at the Visa Window.' },
  movingday: { lines: ['MOVING DAY', 'HOUSEHOLD EFFECTS'], ink: 'green', note: 'A quarter of an hour of Packout Day.' },
  sighting: { lines: ['COURIER SIGHTING', 'POUCH INTACT'], ink: 'green', note: 'Met someone on the road in 8-Bit Woods.' },
  deepfield: { lines: ['DEEP FIELD', 'OBJECT FILED'], ink: 'violet', note: 'Filed a find in the field log.' },
  everything: { lines: ['NOTHING FURTHER', 'TO REPORT'], ink: 'blue', note: 'Saw every encounter on every road.' },
  pigeon: { lines: ['PIGEON POST', 'RECEIVED'], ink: 'red', note: 'A carrier pigeon found the courier.' },
  visacourier: { lines: ['APPLICANT', 'KNOWN TO US'], ink: 'red', note: 'The courier queued for a visa of his own.' },
  motorcade: { lines: ['MOTORCADE', 'ROAD CLOSED'], ink: 'red', note: 'A motorcade went by in the rain.' },
  burnbag: { lines: ['CONTINGENCY', 'PLANNING'], ink: 'red', note: 'The courier offered to put your computer in a burn bag.' },
  bottle: { lines: ['DOWNSTREAM'], ink: 'red', note: 'A message in a bottle came down the brook.' },
  // Far Station (v5 WO-1.4, the owner's copy, 19 Dec 2026)
  farstation: { lines: ['FAR STATION'], ink: 'blue', note: 'Arrived at Far Station.' },
  postclosed: { lines: ['POST CLOSED', 'RECORDS RETIRED'], ink: 'grey', note: 'The old chancery passed close.' },
  // An unidentified vessel. The stamp is in a script nobody at post can read (passportView draws its glyphs).
  alien: { lines: ['VAEL THURIN', 'OSK NAERA'], ink: 'violet', note: 'A vessel on no manifest. Nobody here stamped this.' },
  answered: { lines: ['BEACON ANSWERED', 'ORIGIN UNKNOWN'], ink: 'green', note: 'Another post blinked back at ours.' }, // the owner's copy, 19 Dec 2026
  // The Border (v6). The owner's copy, 22 Dec 2026. The exchange has no stamp: it did not occur.
  borderpost: { lines: ['THE BORDER', 'ENTRY PERMITTED'], ink: 'green', note: 'Arrived at The Border.' },
  roadclosed: { lines: ['ROAD CLOSED', 'SNOW DAY'], ink: 'blue', note: 'A quarter of an hour snowed in at The Border.' },
  logbook: { lines: ['LOGBOOK FULL', 'NEW ONE ON ORDER'], ink: 'violet', note: 'Saw all the regular traffic at The Border.' },
  crown: { lines: ['NOTHING TO DECLARE', 'BUT A CROWN'], ink: 'red', note: 'One of the two gentlemen came back over the pass.' },
  leopard: { lines: ['ADMITTED', 'ON FOUR FEET'], ink: 'grey', note: 'A snow leopard used the crossing.' },
  // Embassy Window, Night Train and The Residence: everything seen there (v6). The owner's copy, 22 Dec 2026.
  window: { lines: ['VIEW FROM POST', 'FULLY REPORTED'], ink: 'blue', note: 'Saw everything that goes by the Embassy Window.' },
  train: { lines: ['ALL STATIONS', 'NO DELAYS NOTED'], ink: 'green', note: 'Saw everything there is to see from the Night Train.' },
  residence: { lines: ['GUEST OF HONOR', 'LAST TO LEAVE'], ink: 'red', note: 'Stayed for all of it at The Residence.' },
  visaroom: { lines: ['ALL VISITORS', 'SEEN AND SIGNED IN'], ink: 'green', note: 'Saw every visitor at the Visa Window, by day and after hours.' }, // draft
  // Asked for by the owner, 22 Dec 2026: WEATHERED / TOGETHER and INBOX ZERO are the owner's words, the rest is draft copy.
  weathered: { lines: ['WEATHERED', 'TOGETHER'], ink: 'blue', note: 'Flew through every chapter Above the Weather.' },
  inboxzero: { lines: ['INBOX ZERO'], ink: 'green', note: 'Made it through the whole day at the Inbox Desk.' },
  windowcourier: { lines: ['DELIVERED', 'BY ANOTHER ENTRANCE'], ink: 'red', note: 'The courier went up the building across from the Embassy Window.' },
  traincourier: { lines: ['POUCH ACCOMPANIED', 'COURIER ASLEEP'], ink: 'violet', note: 'A tunnel showed who else was in the compartment.' },
  // Rain Corridor (v6). Draft copy for the owner.
  corridor: { lines: ['WET SIGNATURE', 'DO NOT SMUDGE'], ink: 'violet', note: 'Saw everything that goes by in Rain Corridor.' },
  detour: { lines: ['DETOUR', 'APPROVED IN TRANSIT'], ink: 'blue', note: 'Turned a corner in Rain Corridor.' },
  // Packout Day (v6): draft copy.
  packout: { lines: ['HOUSE CLEARED', 'KEYS RETURNED'], ink: 'green', note: 'Saw everything that happens on Packout Day.' },
  packoutcourier: { lines: ['BOX 47', 'NOT A POUCH'], ink: 'red', note: 'The courier came by about a box that was not his.' },
} as const;
export type EndorsementId = keyof typeof ENDORSEMENTS;

/**
 * What a passport shows for a retired scene (owner, 23 Dec 2026): a stamp with an "Expired" sticker over it,
 * only for a bearer who has one of its encounters on file. It is drawn from those (encounters.ts,
 * RETIRED_IDS), so it is not an endorsement: it is in no count and can no longer be earned. Draft copy.
 */
export const EXPIRED_STAMPS: ReadonlyArray<{ ids: readonly string[]; lines: readonly string[]; ink: 'blue' | 'red' | 'green' | 'violet' | 'grey'; note: string }> = [
  { ids: ['space:satellite', 'space:meteors'], lines: ['ORBITAL HORIZON', 'ENTRY ON FILE'], ink: 'blue', note: 'Kept a lookout at Orbital Horizon, before it retired.' },
];

/** Each very rare encounter's own stamp. The exchange has none, on purpose: officially it did not occur. */
const RARE_STAMP: Partial<Record<RareId, EndorsementId>> = { pigeon: 'pigeon', visaCourier: 'visacourier', motorcade: 'motorcade', inboxBurnBag: 'burnbag', bottle: 'bottle', oldStation: 'postclosed', alien: 'alien', answer: 'answered', crown: 'crown', snowLeopard: 'leopard', windowCourier: 'windowcourier', trainTunnel: 'traincourier', packoutCourier: 'packoutcourier' };
/** Every encounter on every road, the very rare ones apart (they have stamps of their own). */
const REGULAR_IDS = ENCOUNTER_IDS.filter((k) => !k.startsWith('rare:'));
/** Scenes with a stamp for having seen all of their regular encounters. */
const SCENE_SETS: ReadonlyArray<[EndorsementId, readonly string[]]> = (
  [['logbook', 'border:'], ['window', 'window:'], ['train', 'train:'], ['residence', 'residence:'], ['corridor', 'corridor:'], ['visaroom', 'visa:'], ['packout', 'packout:']] as const
).map(([stamp, prefix]) => [stamp, REGULAR_IDS.filter((k) => k.startsWith(prefix))]);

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
/** The latest time a Date can hold: a time past it (a damaged or edited code) would print as "NaN". */
const MAX_TIME = 8.64e15;
const when = (x: unknown): number => num(x, MAX_TIME);

function parse(raw: string | null): PassportRecord | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (!p || typeof p !== 'object') return null;
    const now = Date.now();
    const r = blank(when(p.since) || now);
    r.seen = when(p.seen) || r.since;
    r.listenedMin = num(p.listenedMin);
    if (Array.isArray(p.hourMin) && p.hourMin.length === 24) r.hourMin = p.hourMin.map((x) => num(x));
    r.languageMin = num(p.languageMin);
    r.sprints = Math.floor(num(p.sprints));
    if (p.stamped && typeof p.stamped === 'object') {
      for (const [k, v] of Object.entries(p.stamped as Record<string, unknown>)) if (Object.prototype.hasOwnProperty.call(GENRES, k)) r.stamped[k as GenreId] = when(v);
    }
    if (p.cities && typeof p.cities === 'object') {
      for (const [k, v] of Object.entries(p.cities as Record<string, unknown>)) if ((DIPLOMATIC_POSTS as readonly string[]).includes(k)) r.cities[k] = when(v);
    }
    r.firstCode = typeof p.firstCode === 'string' ? p.firstCode.slice(0, 24) : '';
    if (p.endorsed && typeof p.endorsed === 'object') {
      for (const [k, v] of Object.entries(p.endorsed as Record<string, unknown>)) if (Object.prototype.hasOwnProperty.call(ENDORSEMENTS, k)) r.endorsed[k as EndorsementId] = when(v);
    }
    if (p.encounters && typeof p.encounters === 'object') {
      // only real times: a damaged entry is dropped, so the encounter can be recorded again
      for (const [k, v] of Object.entries(p.encounters as Record<string, unknown>)) if ((ENCOUNTER_IDS.includes(k) || RETIRED_IDS.includes(k)) && when(v) > 0) r.encounters[k] = when(v);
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
  /** A stamp was earned just now, here: not one restored from another browser. For the anonymous count. */
  onEarned: ((id: EndorsementId) => void) | null = null;

  constructor(known: Known, now = Date.now()) {
    // Storage can be blocked outright (site data switched off, some locked-down browsers): reading it then
    // throws, and the app must still start. The passport then lives for this visit only, as flush() says.
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(KEY);
    } catch {
      /* blocked: start a fresh record from what the old prefs know */
    }
    const stored = parse(raw);
    if (stored) {
      this.rec = stored;
      this.backFromLeave = now - stored.seen > 30 * 86_400_000;
      // A retired scene's encounters are no longer asked for: what is on file may now be all of them.
      this.endorseSets();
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
    if (id.startsWith('woods:')) this.endorse('sighting', false);
    const rare = id.startsWith('rare:') ? (id.slice(5) as RareId) : null;
    const own = rare && rare in RARE ? RARE_STAMP[rare] : undefined;
    if (own) this.endorse(own, false);
    this.endorseSets();
    this.changed();
    return true;
  }

  /** The stamps for having seen everything: on every road, and in each scene that has one. */
  private endorseSets(): void {
    if (REGULAR_IDS.every((k) => k in this.rec.encounters)) this.endorse('everything', false);
    for (const [stamp, ids] of SCENE_SETS) if (ids.every((k) => k in this.rec.encounters)) this.endorse(stamp, false);
  }

  sprintFiled(): void {
    this.rec.sprints++;
    this.changed();
  }

  /** True when this was earned just now. */
  endorse(id: EndorsementId, notify = true): boolean {
    if (this.rec.endorsed[id] !== undefined) return false;
    this.rec.endorsed[id] = Date.now();
    this.onEarned?.(id);
    if (notify) this.changed();
    return true;
  }

  /**
   * Moving browsers: the record as a short text code. Only the Passport record goes in it, and not its
   * number (the first cable code on record): no cable code, link or pouch name is ever in a code.
   */
  exportCode(): string {
    const r = this.rec;
    const m = (ms: number): number => Math.floor(ms / 60000);
    const map = (o: Record<string, number | undefined>): Record<string, number> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, m(v as number)]));
    const body = JSON.stringify({
      s: m(r.since),
      l: Math.round(r.listenedMin * 10) / 10,
      h: r.hourMin.map((x) => Math.round(x * 10) / 10),
      g: Math.round(r.languageMin * 10) / 10,
      n: r.sprints,
      st: map(r.stamped),
      c: map(r.cities),
      e: map(r.endorsed),
      x: map(r.encounters),
    });
    const b64 = btoa(body).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${CODE_PREFIX}${b64}.${check(b64)}`;
  }

  /**
   * Restore passport: merge a code from another browser into this one. Hours and counts take the higher
   * of the two, every stamp is kept (with the earlier date). False, and nothing changed, if it is not a code.
   */
  restoreCode(code: string): boolean {
    const t = code.replace(/\s+/g, '');
    if (t.length > 16384 || !t.startsWith(CODE_PREFIX)) return false;
    const parts = t.slice(CODE_PREFIX.length).split('.');
    if (parts.length !== 2) return false;
    const [b64, sum] = parts;
    if (!b64 || sum !== check(b64)) return false;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(atob(b64.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
    } catch {
      return false;
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    const ms = (x: unknown): unknown => (typeof x === 'number' ? x * 60000 : x);
    const msMap = (x: unknown): unknown => (x && typeof x === 'object' ? Object.fromEntries(Object.entries(x as Record<string, unknown>).map(([k, v]) => [k, ms(v)])) : {});
    // through the same defensive reader as the stored record: anything malformed or unknown is dropped
    const other = parse(JSON.stringify({ since: ms(o.s), seen: 0, listenedMin: o.l, hourMin: o.h, languageMin: o.g, sprints: o.n, stamped: msMap(o.st), cities: msMap(o.c), endorsed: msMap(o.e), encounters: msMap(o.x) }));
    if (!other) return false;
    const r = this.rec;
    r.since = Math.min(r.since, other.since || r.since);
    r.listenedMin = Math.max(r.listenedMin, other.listenedMin);
    r.hourMin = r.hourMin.map((x, i) => Math.max(x, other.hourMin[i] ?? 0));
    r.languageMin = Math.max(r.languageMin, other.languageMin);
    r.sprints = Math.max(r.sprints, other.sprints);
    // The earliest real date wins; 0 ("ON FILE", a stamp from before dates were kept) never replaces a date.
    const keep = <K extends string>(a: Partial<Record<K, number>>, b: Partial<Record<K, number>>): void => {
      for (const [k, v] of Object.entries(b) as Array<[K, number]>) {
        const had = a[k];
        if (had === undefined || had === 0) a[k] = v;
        else if (v > 0) a[k] = Math.min(had, v);
      }
    };
    keep(r.stamped, other.stamped);
    keep(r.cities, other.cities);
    keep(r.endorsed, other.endorsed);
    keep(r.encounters, other.encounters);
    // Two browsers can each hold half of the encounters or hours: together they may now have them all.
    // (Those stamps come from the merge, not from something seen now, so they are not counted.)
    const earned = this.onEarned;
    this.onEarned = null;
    if (this.lateMinutes() >= 600) this.endorse('night', false);
    if (r.languageMin >= 180) this.endorse('language', false);
    this.endorseSets();
    this.onEarned = earned;
    this.changed();
    this.flush();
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
