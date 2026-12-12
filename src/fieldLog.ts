/**
 * Deep Field's field log: a small star chart kept per cable code.
 *
 * The renderer files a landmark once it has been genuinely on screen for a few
 * seconds (see visuals/deepFieldSpotter.ts); a finished focus sprint in Deep
 * Field files the protostar it kindled. Entries are stored in localStorage
 * under one key, newest first, capped per code and across codes, and read back
 * defensively: anything malformed is dropped, never thrown.
 *
 * Catalogue names are invented: a short prefix per kind, the cable code, and
 * the landmark's depth in octaves from where the drift starts. The same code
 * finds the same objects at the same depths on every machine.
 */

export const FIELD_KINDS = [
  { prefix: 'SHL', label: 'Planetary nebula' },
  { prefix: 'GLC', label: 'Globular cluster' },
  { prefix: 'SPR', label: 'Grand spiral' },
  { prefix: 'LGN', label: 'Lit outpost' },
  { prefix: 'KDL', label: 'Kindled protostar' },
  { prefix: 'PCS', label: 'Item: moving box, cardboard. Destination: the opposite side of the world. Status: overshot.' }, // spaceDrift
  { prefix: 'MLD', label: 'Item: moving box, marked for mold. Destination: wherever mold goes. Status: still looking.' }, // spaceDrift
  { prefix: 'HHC', label: 'Item: suitcase, hand carry. Destination: a hand to carry it. Status: travelling light.' }, // spaceDrift
] as const;

export type FieldKind = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; // spaceDrift: 5-7 are strays from moving day (visuals/spaceDrift.ts)
export const KIND_PROTOSTAR: FieldKind = 4;
/** spaceDrift: strays are filed at every sighting, numbered in order, like protostars. */ // spaceDrift
export const isStray = (k: FieldKind): boolean => k >= 5; // spaceDrift

export interface FieldEntry {
  /** kind index into FIELD_KINDS */
  kind: FieldKind;
  /** catalogue number: depth in octaves from the start of the drift (protostars: their ordinal) */
  depth: number;
  /** when it was filed (epoch ms) */
  at: number;
}

interface CodeLog {
  /** everything ever filed under this code */
  total: number;
  /** newest first, at most MAX_ENTRIES */
  entries: FieldEntry[];
  /** depths of landmarks already filed, so a revisit is not filed twice */
  seen: number[];
  /** kinds filed at least once (bit mask) */
  kinds: number;
  /** protostars kindled under this code so far */
  stars: number;
  /** spaceDrift: strays sighted under this code so far */
  strays?: number;
  /** last write, for evicting old codes */
  touched: number;
}

export interface FiledEvent {
  code: string;
  entry: FieldEntry;
  /** the first landmark of its kind under this code (a protostar already has the sprint's own toast) */
  announce: boolean;
}

const STORAGE_KEY = 'diplofi:fieldlog:v1';
const MAX_ENTRIES = 60;
const MAX_SEEN = 400;
const MAX_CODES = 40;

type Book = Record<string, CodeLog>;

let book: Book | null = null;
let version = 0;
let watching = false;
const listeners = new Set<(e: FiledEvent) => void>();

const int = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

function parseLog(raw: unknown): CodeLog | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const entries: FieldEntry[] = [];
  if (Array.isArray(r.entries)) {
    for (const e of r.entries) {
      if (!e || typeof e !== 'object') continue;
      const x = e as Record<string, unknown>;
      const kind = int(x.kind, 0, FIELD_KINDS.length - 1);
      const depth = int(x.depth, 0, 1e7);
      const at = typeof x.at === 'number' && Number.isFinite(x.at) ? x.at : 0;
      if (kind !== null && depth !== null) entries.push({ kind: kind as FieldKind, depth, at });
      if (entries.length >= MAX_ENTRIES) break;
    }
  }
  const seen = Array.isArray(r.seen) ? r.seen.filter((d): d is number => int(d, 0, 1e7) !== null).slice(0, MAX_SEEN) : [];
  let kinds = int(r.kinds, 0, 255) ?? 0; // spaceDrift: eight kinds
  for (const e of entries) kinds |= 1 << e.kind;
  const total = Math.max(int(r.total, 0, 1e7) ?? 0, entries.length);
  const touched = typeof r.touched === 'number' && Number.isFinite(r.touched) ? r.touched : 0;
  let stars = int(r.stars, 0, 1e7) ?? 0;
  for (const e of entries) if (e.kind === KIND_PROTOSTAR) stars = Math.max(stars, e.depth);
  let strays = int(r.strays, 0, 1e7) ?? 0; // spaceDrift
  for (const e of entries) if (isStray(e.kind)) strays = Math.max(strays, e.depth); // spaceDrift
  return { total, entries, seen, kinds, stars, strays, touched };
}

function load(): Book {
  if (book) return book;
  book = {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [code, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (code.length > 24) continue;
        const log = parseLog(v);
        if (log) book[code] = log;
      }
    }
  } catch {
    /* storage blocked or corrupt: start a fresh book */
  }
  return book;
}

function save(b: Book): void {
  const codes = Object.keys(b);
  if (codes.length > MAX_CODES) {
    codes.sort((x, y) => b[y].touched - b[x].touched);
    for (const c of codes.slice(MAX_CODES)) delete b[c];
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(b));
  } catch {
    /* storage full or blocked: the log lives for this visit only */
  }
}

/** Only file what the listener could actually see (set false behind the welcome screen). */
export function setFieldLogWatch(on: boolean): void {
  watching = on;
}

/** File an object. Landmarks are filed once per code (by depth); every kindled protostar is a new entry. */
export function fileFieldObject(code: string, kind: FieldKind, depth: number): void {
  if (!watching || !code) return;
  const b = load();
  const log = b[code] ?? (b[code] = { total: 0, entries: [], seen: [], kinds: 0, stars: 0, touched: 0 });
  if (kind === KIND_PROTOSTAR) {
    depth = ++log.stars;
  } else if (isStray(kind)) { // spaceDrift
    depth = log.strays = (log.strays ?? 0) + 1; // spaceDrift
  } else {
    if (log.seen.includes(depth)) return;
    log.seen.unshift(depth);
    if (log.seen.length > MAX_SEEN) log.seen.length = MAX_SEEN;
  }
  const entry: FieldEntry = { kind, depth, at: Date.now() };
  const firstOfKind = (log.kinds & (1 << kind)) === 0;
  log.kinds |= 1 << kind;
  log.entries.unshift(entry);
  if (log.entries.length > MAX_ENTRIES) log.entries.length = MAX_ENTRIES;
  log.total += 1;
  log.touched = Date.now();
  save(b);
  version++;
  for (const fn of listeners) fn({ code, entry, announce: firstOfKind && kind !== KIND_PROTOSTAR });
}

/** Whether a landmark at this depth is already on file (lets the spotter stop watching it). */
export function isFiled(code: string, depth: number): boolean {
  return load()[code]?.seen.includes(depth) ?? false;
}

export function readFieldLog(code: string): { total: number; entries: FieldEntry[] } {
  const log = load()[code];
  return log ? { total: log.total, entries: log.entries } : { total: 0, entries: [] };
}

/** Bumps on every filing: cheap change detection for the panel. */
export function fieldLogVersion(): number {
  return version;
}

export function onFieldLogFiled(fn: (e: FiledEvent) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function catalogueName(code: string, e: FieldEntry): string {
  return `${FIELD_KINDS[e.kind].prefix} ${code}/${e.depth}`;
}

/** The whisper line for the first landmark of a kind under a code: at most four times per code, ever. */
export function fieldLogWhisper(e: FiledEvent): string {
  if (isStray(e.entry.kind)) return `Field log: ${FIELD_KINDS[e.entry.kind].label.replace(/^Item: /, '')}`; // spaceDrift
  const label = FIELD_KINDS[e.entry.kind].label.toLowerCase();
  return `Field log: ${label}, ${catalogueName(e.code, e.entry)}.`;
}
