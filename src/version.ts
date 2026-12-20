/**
 * v5 WO-0.1: which DipLoFi this is, and the one-time "What's new" card after an update.
 *
 * The version, commit and build date are set at build time (vite.config.ts). The card shows the first
 * lines of `cardNews()` (from src/changelog.json, made by scripts/build-changelog.cjs) once, to
 * a listener who used an older version in this browser: never on a first visit, never while the music
 * is starting or playing, and never again once it has been shown.
 */
import changelog from './changelog.json';

export const APP_VERSION = __APP_VERSION__;
export const GIT_SHA = __GIT_SHA__;
export const BUILD_DATE = __BUILD_DATE__;

export interface ChangeItem { kind: string; text: string }
export interface ChangeVersion { version: string; date: string; items: ChangeItem[] }
export const CHANGELOG = changelog as ChangeVersion[];

/**
 * What this release brings, most noticeable first. A feature release (5.2.0) is its own section. A patch
 * release (5.2.1) keeps its feature release's news in front, so a fix does not bury it: the x.y.0
 * section's "Added" lines lead, then the patches' lines (newest first), then the rest of x.y.0.
 */
export function releaseNews(log: ChangeVersion[] = CHANGELOG): ChangeItem[] {
  const strip = (v: ChangeVersion): ChangeVersion => ({ ...v, items: v.items.filter((i) => i.kind !== 'highlights') });
  log = log.map(strip);
  const latest = log[0];
  if (!latest) return [];
  const series = (v: string) => v.split('.').slice(0, 2).join('.');
  const same: ChangeVersion[] = [];
  for (const v of log) {
    if (series(v.version) !== series(latest.version)) break;
    same.push(v);
  }
  const base = same[same.length - 1];
  if (same.length < 2 || !/\.0$/.test(base.version)) return latest.items;
  const patches = same.slice(0, -1).flatMap((v) => v.items);
  return [...base.items.filter((i) => i.kind === 'added'), ...patches, ...base.items.filter((i) => i.kind !== 'added')];
}

/** A release's own "Highlights" lines (CHANGELOG.md "### Highlights"), hand-picked for the card; empty if it has none. */
export function highlights(log: ChangeVersion[] = CHANGELOG): ChangeItem[] {
  return (log[0]?.items ?? []).filter((i) => i.kind === 'highlights');
}

/** The card's lines: the Highlights (up to four) when the release has them, else the first three of releaseNews(). */
export function cardNews(log: ChangeVersion[] = CHANGELOG): ChangeItem[] {
  const h = highlights(log);
  return h.length ? h.slice(0, 4) : releaseNews(log).slice(0, 3);
}

/** The guide's What's new: the Highlights first, then everything else in releaseNews() not already said. */
export function guideNews(log: ChangeVersion[] = CHANGELOG): ChangeItem[] {
  const h = highlights(log);
  const said = new Set(h.map((i) => i.text));
  return [...h, ...releaseNews(log).filter((i) => !said.has(i.text))];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2026-12-18 → 18 Dec 2026 */
export function humanDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso;
}

/** "DipLoFi v5.1.0 · a1b2c3d · 18 Dec 2026", as the guide's footer and bug reports show it. */
export function versionLabel(): string {
  return `DipLoFi v${APP_VERSION} · ${GIT_SHA} · ${humanDate(BUILD_DATE)}`;
}

/** -1, 0 or 1, comparing dotted numbers (5.1.0 against 5.0.12); anything unreadable counts as 0.0.0. */
export function compareVersions(a: string, b: string): number {
  const p = (v: string) => v.split('.').map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const SEEN_KEY = 'diplofi:version-seen';
let previous: string | null = null;
/** The version this browser last ran before this page (null: first visit, or the same version), once takeWhatsNew has run. */
export function previousVersion(): string | null {
  return previous;
}
const PREFS_KEY = 'diplofi:v2';

/**
 * The lines to show once after an update, or null. Records this version as seen either way, so the
 * card comes at most once per version. A browser that has never run DipLoFi (no saved preferences)
 * gets nothing: everything is new to it.
 */
export function takeWhatsNew(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): ChangeItem[] | null {
  if (!storage) return null;
  let seen: string | null = null;
  let returning = false;
  try {
    seen = storage.getItem(SEEN_KEY);
    returning = storage.getItem(PREFS_KEY) !== null;
    storage.setItem(SEEN_KEY, APP_VERSION);
  } catch {
    return null; // storage blocked: no card rather than one on every visit
  }
  const older = seen === null ? returning : compareVersions(seen, APP_VERSION) < 0;
  if (older) previous = seen ?? 'unknown';
  const latest = CHANGELOG[0];
  if (!older || !latest || latest.version !== APP_VERSION) return null;
  return cardNews();
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
