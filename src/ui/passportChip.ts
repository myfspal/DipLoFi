/**
 * Something new in the Diplomatic Passport: an entry stamp, a city stamp, an endorsement or a promotion.
 *
 * Two quiet signs, and nothing else (no sound, no count of days, nothing that asks the listener to come back):
 * - the stamp chip: a small note at the bottom right that says what was stamped, for a few seconds, then goes;
 * - a dot on the bar's Passport button (and on More, where phones keep it) until the passport is next opened.
 *
 * What counts as seen is kept under its own key, `diplofi:passport-seen`; the passport's own record and
 * `diplofi:v2` are untouched. A browser with no such key starts from what its passport already holds, so an
 * existing record does not light up all at once. Stamps from before dates were kept ("ON FILE") never count.
 * Copy is a draft for the owner.
 */
import { DIPLOMATIC_POSTS } from '../audio/prng';
import { ENDORSEMENTS, rankFor, type EndorsementId, type Passport } from '../passport';
import { GENRES, type GenreId, type Store } from '../state';

const SEEN_KEY = 'diplofi:passport-seen';
/** How long the chip says what was stamped. */
const SHOW_MS = 7000;

interface Seen {
  st: string[];
  c: string[];
  e: string[];
  r: string;
}

type Item = { kind: 'station'; id: GenreId } | { kind: 'city'; id: string } | { kind: 'endorsement'; id: EndorsementId } | { kind: 'rank'; title: string };

function snapshot(p: Passport): Seen {
  const r = p.get();
  const dated = (m: Partial<Record<string, number>>) => Object.entries(m).filter(([, v]) => (v ?? 0) > 0).map(([k]) => k).sort();
  return { st: dated(r.stamped), c: dated(r.cities), e: dated(r.endorsed), r: rankFor(r.listenedMin / 60).title };
}

function readSeen(): Seen | null {
  try {
    const o = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? 'null') as Partial<Seen> | null;
    if (!o || typeof o !== 'object') return null;
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
    return { st: list(o.st), c: list(o.c), e: list(o.e), r: typeof o.r === 'string' ? o.r : '' };
  } catch {
    return null;
  }
}

function writeSeen(s: Seen): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(s));
  } catch {
    /* storage blocked: the dot lasts for this visit only */
  }
}

function diff(now: Seen, seen: Seen): Item[] {
  const out: Item[] = [];
  for (const id of now.st) if (!seen.st.includes(id) && id in GENRES) out.push({ kind: 'station', id: id as GenreId });
  for (const id of now.c) if (!seen.c.includes(id)) out.push({ kind: 'city', id });
  for (const id of now.e) if (!seen.e.includes(id) && id in ENDORSEMENTS) out.push({ kind: 'endorsement', id: id as EndorsementId });
  if (seen.r && now.r !== seen.r) out.push({ kind: 'rank', title: now.r });
  return out;
}

const title = (s: string) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

/** The chip's line for one new thing. Draft copy. */
export function chipLine(item: Item): string {
  switch (item.kind) {
    case 'station':
      return `Admitted · ${GENRES[item.id].postTitle}`;
    case 'city':
      return `${(DIPLOMATIC_POSTS as readonly string[]).includes(item.id) ? title(item.id) : item.id} · city stamp`;
    case 'endorsement':
      return item.id === 'alien' ? 'Endorsed · in a script nobody here can read' : `Endorsed · ${title(ENDORSEMENTS[item.id].lines.join(' '))}`; // farStation
    case 'rank':
      return `Promoted · ${item.title}`;
  }
}

export interface PassportChip {
  /** The passport was opened: everything in it is now seen. */
  markSeen(): void;
}

export function initPassportChip(passport: Passport, store: Store, isOpen: () => boolean, open: (opener: HTMLElement) => void): PassportChip {
  const chip = document.getElementById('stamp-chip') as HTMLButtonElement | null;
  const what = document.getElementById('stamp-chip-what');
  const sub = document.getElementById('stamp-chip-sub');
  const dotted = ['btn-bar-passport', 'btn-more', 'btn-passport'].map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
  const barBtn = document.getElementById('btn-bar-passport');

  let seen = readSeen() ?? snapshot(passport);
  writeSeen(seen);
  let hideTimer: number | null = null;
  // What an earlier visit left unseen has the dot, not a second chip.
  let shownFor = JSON.stringify(diff(snapshot(passport), seen));
  let showing: Item[] = [];

  const setDot = (n: number): void => {
    for (const el of dotted) el.classList.toggle('has-new', n > 0);
    if (barBtn) barBtn.setAttribute('aria-label', n > 0 ? `Diplomatic Passport, ${n === 1 ? 'one new stamp' : `${n} new stamps`}` : 'Diplomatic Passport');
  };

  const hide = (): void => {
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    hideTimer = null;
    chip?.classList.remove('is-shown');
    // after the fade: out of the tab order and away from screen readers
    window.setTimeout(() => {
      if (chip && !chip.classList.contains('is-shown')) chip.hidden = true;
    }, 400);
  };

  // Not over a panel, the mini player's dock, the guide, or hidden controls: the dot says it until those are gone.
  const blocked = (): boolean => {
    const s = store.get();
    return !s.hasEntered || s.zenMode || s.drawerOpen || s.stationsOpen || s.shortcutsOpen || document.body.classList.contains('mini-docked');
  };

  const show = (line: string, more: number): void => {
    if (!chip || !what || !sub) return;
    what.textContent = line;
    sub.textContent = more > 0 ? `and ${more === 1 ? 'one more' : more} · Diplomatic Passport` : 'Diplomatic Passport';
    chip.hidden = false;
    void chip.offsetWidth; // let the fade start from hidden
    chip.classList.add('is-shown');
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hide, SHOW_MS);
  };

  const markSeen = (): void => {
    shownFor = '';
    seen = snapshot(passport);
    writeSeen(seen);
    setDot(0);
    hide();
  };

  const check = (): void => {
    const now = snapshot(passport);
    if (isOpen()) {
      // Earned while looking at it (or merged in by Restore): seen already.
      seen = now;
      writeSeen(seen);
      setDot(0);
      return;
    }
    // Burn bag: the record is empty again, and so is what counts as seen.
    if (now.st.length < seen.st.length || now.c.length < seen.c.length || now.e.length < seen.e.length) {
      markSeen();
      return;
    }
    const items = diff(now, seen);
    setDot(items.length);
    const key = JSON.stringify(items);
    if (!items.length || key === shownFor || blocked()) return;
    // Say only what is new since the chip last spoke. A promotion has its own toast already.
    const fresh = items.filter((i) => !shownFor.includes(JSON.stringify(i))).filter((i) => i.kind !== 'rank');
    shownFor = key;
    if (!fresh.length) return;
    // Stamps that land together (a station and its city, then an endorsement a moment later) share one chip:
    // it keeps naming the first and counts the rest.
    if (!chip?.classList.contains('is-shown')) showing = [];
    showing.push(...fresh);
    show(chipLine(showing[0]), showing.length - 1);
  };

  chip?.addEventListener('click', () => {
    hide();
    // Focus comes back to the bar's button, or to More where phones keep the passport.
    const more = document.getElementById('btn-more');
    open(barBtn && barBtn.getClientRects().length ? barBtn : (more ?? chip));
  });
  passport.onChange(check);
  // What was stamped while a panel or docked mini-player was open is said once it closes.
  store.subscribe((_s, changed) => { if (['hasEntered', 'zenMode', 'drawerOpen', 'stationsOpen', 'shortcutsOpen'].some((k) => changed.has(k))) check(); });
  window.addEventListener('diplofi:mini-dock', check);
  check();
  return { markSeen };
}
