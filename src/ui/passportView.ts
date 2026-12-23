/**
 * The Diplomatic Passport, drawn from the local record (src/passport.ts): a bearer page with rank and
 * numbers, an entry stamp per station, a round stamp per cable-code city, the unheard stations as a bid
 * list, endorsements, a duty roster and a burn bag. Opened from the More menu; a modal over the scene.
 *
 * All stamps are inline SVG in the page's own fonts. Unofficial, and obviously so: an invented issuing
 * authority, no real state's design, no emblem.
 */

import { CITY_COUNT, ENDORSEMENTS, EXPIRED_STAMPS, rankFor, STATION_COUNT, type EndorsementId, type Passport } from '../passport';
import { GENRE_ORDER, GENRES, type GenreId } from '../state';
import { ICONS } from './icons';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const pad2 = (n: number): string => String(n).padStart(2, '0');
const stampDate = (ms: number, short = false): string => {
  if (!ms) return 'ON FILE';
  const d = new Date(ms);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${short ? pad2(d.getFullYear() % 100) : d.getFullYear()}`;
};
const longDate = (ms: number): string => {
  const d = new Date(ms);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()].charAt(0)}${MONTHS[d.getMonth()].slice(1).toLowerCase()} ${d.getFullYear()}`;
};
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Ink = 'blue' | 'red' | 'green' | 'violet' | 'grey';
const INKS: Ink[] = ['blue', 'green', 'violet', 'red'];
const INK: Record<Ink, string> = { blue: 'var(--stamp-blue)', red: 'var(--stamp-red)', green: 'var(--stamp-green)', violet: 'var(--stamp-violet)', grey: 'var(--stamp-grey)' };

/** A small stable number from a string, so a stamp keeps its tilt and ink between visits. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

let filterN = 0;
const filt = (): string => `url(#pp-ink${(filterN++ % 3) + 1})`;

function entryStamp(genre: GenreId, at: number): string {
  const g = GENRES[genre];
  const title = g.postTitle.toUpperCase();
  const k = hash(genre);
  const shape = k < 0.34 ? 'rect' : k < 0.67 ? 'notch' : 'oval';
  const c = INK[INKS[Math.floor(hash(genre + 'i') * 4)]];
  const oval = shape === 'oval';
  const w = Math.round(Math.max(156, title.length * 9.5 + (oval ? 62 : 30)));
  const h = oval ? 70 : 62;
  const date = stampDate(at);
  let frame: string;
  let text: string;
  if (oval) {
    frame = `<ellipse cx="${w / 2}" cy="35" rx="${w / 2 - 2}" ry="33" stroke-width="2.2"/><ellipse cx="${w / 2}" cy="35" rx="${w / 2 - 6.5}" ry="28.5" stroke-width="0.8"/>`;
    text = `<text x="${w / 2}" y="19" text-anchor="middle" font-size="8" letter-spacing="1.8">ADMITTED</text>
      <text x="${w / 2}" y="39.5" text-anchor="middle" font-size="12.5" letter-spacing="0.7" textLength="${title.length * 9.3}">${esc(title)}</text>
      <text x="${w / 2}" y="55" text-anchor="middle" font-family="JetBrains Mono Variable, monospace" font-weight="600" font-size="9.5" letter-spacing="0.6">${date}</text>`;
  } else {
    frame = shape === 'notch'
      ? `<path d="M9 1.5H${w - 9}L${w - 1.5} 9V${h - 9}L${w - 9} ${h - 1.5}H9L1.5 ${h - 9}V9Z" stroke-width="2.2"/>`
      : `<rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="4" stroke-width="2.2"/><rect x="5.5" y="5.5" width="${w - 11}" height="${h - 11}" rx="2" stroke-width="0.8"/>`;
    text = `<text x="13" y="19.5" font-size="8" letter-spacing="1.8">ADMITTED</text>
      <text x="${w - 13}" y="19.5" text-anchor="end" font-family="JetBrains Mono Variable, monospace" font-weight="600" font-size="9.5" letter-spacing="0.4">${date}</text>
      <text x="${w / 2}" y="38.5" text-anchor="middle" font-size="12.5" letter-spacing="0.7" textLength="${w - 28}">${esc(title)}</text>
      <path d="M13 44.5H${w - 13}" stroke-width="0.8"/>
      <text x="13" y="54" font-size="7.5" letter-spacing="1.4">${esc(g.name.toUpperCase())}</text>`;
  }
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Admitted, ${esc(g.postTitle)} (${esc(g.name)}), ${at ? longDate(at) : 'date not recorded'}">
    <g filter="${filt()}" fill="none" stroke="${c}">${frame}<g fill="${c}" stroke="none" font-family="Inter Variable, sans-serif" font-weight="800">${text}</g></g></svg>`;
}

let arcN = 0;
function cityStamp(city: string, at: number): string {
  const c = INK[INKS[Math.floor(hash(city) * 4)]];
  const id = `pp-arc${arcN++}`;
  return `<svg width="86" height="86" viewBox="0 0 88 88" role="img" aria-label="Cable-code city, ${esc(city.charAt(0) + city.slice(1).toLowerCase())}, ${longDate(at)}">
    <defs><path id="${id}t" d="M16 44A28 28 0 0 1 72 44"/><path id="${id}b" d="M9.5 44A34.5 34.5 0 0 0 78.5 44"/></defs>
    <g filter="${filt()}" fill="none" stroke="${c}">
      <circle cx="44" cy="44" r="41.5" stroke-width="2"/><circle cx="44" cy="44" r="37.6" stroke-width="0.7"/>
      <path d="M14 37.5H74M14 51.5H74" stroke-width="0.8"/>
      <g fill="${c}" stroke="none" font-family="Inter Variable, sans-serif" font-weight="800">
        <text font-size="${city.length > 7 ? 8.2 : 9.6}" letter-spacing="1.3"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${esc(city)}</textPath></text>
        <text font-size="6" letter-spacing="1.5"><textPath href="#${id}b" startOffset="50%" text-anchor="middle">CABLE ROUTE</textPath></text>
        <text x="44" y="47.6" text-anchor="middle" font-family="JetBrains Mono Variable, monospace" font-weight="600" font-size="9.4" letter-spacing="0.2">${stampDate(at, true)}</text>
      </g></g></svg>`;
}

/**
 * Far Station's unidentified vessel: each letter of the stamp's words becomes a glyph of three or four
 * strokes on a small grid, the same glyph for the same letter every time. A script, made up, that nobody reads.
 */
function alienLine(text: string, cx: number, base: number): string {
  const gw = 7.2;
  const x0 = cx - (text.length * gw) / 2;
  const P = [[0, 0], [2.7, 0], [5.4, 0], [0, 3.6], [2.7, 3.6], [5.4, 3.6], [0, 7.2], [2.7, 7.2], [5.4, 7.2]];
  let d = '';
  [...text].forEach((ch, i) => {
    if (ch === ' ') return;
    let h = Math.imul(ch.charCodeAt(0) + 7, 2654435761) >>> 0;
    const x = x0 + i * gw + 0.9;
    const y = base - 7.2;
    const n = 3 + (h & 1);
    for (let s = 0; s < n; s++) {
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      const a = P[h % 9];
      const b = P[(h >>> 8) % 9];
      if (a === b) { d += `M${(x + a[0]).toFixed(1)} ${(y + a[1]).toFixed(1)}h0.01`; continue; }
      d += `M${(x + a[0]).toFixed(1)} ${(y + a[1]).toFixed(1)}L${(x + b[0]).toFixed(1)} ${(y + b[1]).toFixed(1)}`;
    }
  });
  return `<path d="${d}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function endorseStamp(lines: readonly string[], ink: Ink, rot: number, label: string, alien = false): string {
  const c = INK[ink];
  if (alien) {
    const w = Math.round(lines.reduce((m, l) => Math.max(m, l.length), 0) * 7.2 + 20);
    const h = 12 + lines.length * 12.6;
    return `<svg width="${w}" height="${h + 6}" viewBox="0 -3 ${w} ${h + 6}" role="img" aria-label="${esc(label)}">
    <g transform="rotate(${rot} ${w / 2} ${h / 2})" filter="${filt()}" fill="none" stroke="${c}">
      <rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="${(h - 3) / 2}" stroke-width="1.8"/>
      ${lines.map((l, i) => alienLine(l, w / 2, 16.2 + i * 12.6)).join('')}
    </g></svg>`;
  }
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
  const w = Math.round(longest * 7.2 + 20);
  const h = 12 + lines.length * 12.6;
  return `<svg width="${w}" height="${h + 6}" viewBox="0 -3 ${w} ${h + 6}" role="img" aria-label="${esc(label)}">
    <g transform="rotate(${rot} ${w / 2} ${h / 2})" filter="${filt()}" fill="none" stroke="${c}">
      <rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="3" stroke-width="1.8"/>
      <g fill="${c}" stroke="none" font-family="Inter Variable, sans-serif" font-weight="800" font-size="9.8" letter-spacing="0.85">
        ${lines.map((l, i) => `<text x="${w / 2}" y="${16.2 + i * 12.6}" text-anchor="middle">${esc(l)}</text>`).join('')}
      </g></g></svg>`;
}

function inkFilters(): string {
  const f = (id: string, seed: number, seed2: number): string => `<filter id="${id}" x="-6%" y="-10%" width="112%" height="120%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${seed}" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="1.5" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.03 0.07" numOctaves="3" seed="${seed2}" result="b"/>
    <feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.9 1.74" result="m"/>
    <feComposite in="d" in2="m" operator="in"/></filter>`;
  return `<svg class="pp-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>${f('pp-ink1', 3, 11)}${f('pp-ink2', 7, 23)}${f('pp-ink3', 12, 5)}</defs></svg>`;
}

function guilloche(w: number, h: number, variant: number): string {
  const out: string[] = [];
  const cx = variant ? w * 0.62 : w * 0.3;
  const cy = variant ? h * 0.42 : h * 0.6;
  for (let k = 0; k < 14; k++) {
    const p: string[] = [];
    const R = 54 + k * 13;
    for (let t = 0; t <= 360; t += 2) {
      const a = (t * Math.PI) / 180;
      const r = R * (1 + 0.085 * Math.sin(12 * a + k * 0.5));
      p.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
    }
    out.push(`<path d="M${p.join('L')}Z" stroke="${k % 2 ? 'rgba(160,128,58,0.26)' : 'rgba(62,128,122,0.2)'}"/>`);
  }
  return `<svg class="guilloche" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" fill="none" stroke-width="0.6" aria-hidden="true" focusable="false">${out.join('')}</svg>`;
}

function portrait(): string {
  let rings = '';
  for (let k = 0; k < 9; k++) {
    const p: string[] = [];
    const R = 14 + k * 9;
    for (let t = 0; t <= 360; t += 3) {
      const a = (t * Math.PI) / 180;
      const r = R * (1 + 0.1 * Math.sin(10 * a + k * 0.6));
      p.push(`${(62 + r * Math.cos(a)).toFixed(1)},${(74 + r * Math.sin(a)).toFixed(1)}`);
    }
    rings += `<path d="M${p.join('L')}Z"/>`;
  }
  return `<svg viewBox="0 0 124 158" role="img" aria-label="No photograph. A pair of headphones stands in for the bearer.">
    <g fill="none" stroke="rgba(160,128,58,0.42)" stroke-width="0.6">${rings}</g>
    <g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M34 92V78a28 28 0 0 1 56 0v14"/><rect x="27" y="88" width="15" height="27" rx="6"/><rect x="82" y="88" width="15" height="27" rx="6"/>
    </g></svg>`;
}

/**
 * The DipLoFi device: a globe (outline, one meridian, two parallels) with a sound wave running
 * through it in place of the equator, loudest at the centre and trailing off past the rim.
 * The Visa Window's mug and plaque draw the same mark (src/visuals/glsl/visaWindow.ts, vwMark).
 */
export const WAVE = { from: -56, to: 56, amp: 15, width: 17, floor: 1.6, period: 8.6 };
function waveY(x: number): number {
  const env = WAVE.floor + WAVE.amp * Math.exp(-((x / WAVE.width) ** 2));
  return -env * Math.sin((2 * Math.PI * x) / WAVE.period);
}
/** The DipLoFi mark: a globe with one meridian and two parallels, and a sound wave along the equator. */
export function device(cls: string): string {
  const pts: string[] = [];
  for (let x = WAVE.from; x <= WAVE.to + 1e-6; x += 0.5) pts.push(`${(60 + x).toFixed(2)} ${(60 + waveY(x)).toFixed(2)}`);
  const lat = Math.sqrt(44 * 44 - 22 * 22).toFixed(2);
  return `<svg class="${cls}" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    <circle cx="60" cy="60" r="44"/><ellipse cx="60" cy="60" rx="19" ry="44"/>
    <path d="M${(60 - +lat).toFixed(2)} 38H${(60 + +lat).toFixed(2)}M${(60 - +lat).toFixed(2)} 82H${(60 + +lat).toFixed(2)}"/>
    <path d="M${pts.join('L')}"/></svg>`;
}

function roster(hourMin: readonly number[]): string {
  const max = Math.max(1, ...hourMin);
  const W = 450;
  const base = 62;
  const step = W / 24;
  const bw = 13;
  const bars = hourMin
    .map((v, i) => {
      const bh = Math.max(1.2, (v / max) * 58);
      return `<rect x="${(i * step + (step - bw) / 2).toFixed(2)}" y="${(base - bh).toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" rx="1.5" fill="${i < 5 ? 'var(--stamp-red)' : 'var(--paper-ink)'}"/>`;
    })
    .join('');
  const ticks = [0, 6, 12, 18, 24]
    .map((t) => {
      const x = t * step;
      return `<path d="M${x} ${base + 3}v5" stroke="var(--paper-ink)" stroke-width="0.8"/><text x="${x}" y="${base + 20}" text-anchor="${t === 0 ? 'start' : t === 24 ? 'end' : 'middle'}">${pad2(t)}:00</text>`;
    })
    .join('');
  const busiest = hourMin.indexOf(Math.max(...hourMin));
  const label = hourMin.some((v) => v > 0) ? `Minutes listened by hour of the day. The busiest hour starts at ${pad2(busiest)}:00.` : 'Minutes listened by hour of the day. Nothing on the roster yet.';
  return `<svg viewBox="0 0 450 86" role="img" aria-label="${label}">${bars}<path d="M0 ${base + 3}H450" stroke="var(--paper-ink)" stroke-width="0.8"/>
    <g font-family="JetBrains Mono Variable, monospace" font-size="11" fill="var(--paper-ink)">${ticks}</g></svg>`;
}

const formatHours = (min: number): string => {
  const h = Math.floor(min / 60);
  const m = Math.floor(min % 60);
  return h ? `${h} h ${m} min` : `${m} min`;
};

function mrz(code: string, hours: number, posts: number, sprints: number, cities: number): string {
  const padTo = (s: string): string => (s + '<'.repeat(44)).slice(0, 44);
  const c = code.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 14) || 'UNASSIGNED';
  return `<p class="mrz" aria-hidden="true">${esc(padTo('P<DLF<LISTENER<<THE'))}\n${esc(padTo(`${c}<<${String(hours).padStart(4, '0')}H<<${pad2(posts)}P${STATION_COUNT}<<${String(sprints).padStart(3, '0')}S<<${pad2(cities)}C`))}</p>`;
}

export class PassportView {
  private root: HTMLElement | null = null;
  /** v6.0: a post on the bid list was picked: the book closes and that station tunes in (extras.ts). */
  onBid: ((genre: GenreId) => void) | null = null;
  private opener: HTMLElement | null = null;
  private confirming = false;
  private restoring = false;
  /** A line to show by the transfer buttons after the next render (restore result). */
  private note = '';
  private readonly onKey = (e: KeyboardEvent): void => {
    // A modal: the player's shortcuts wait until it closes. Tab, Enter and Space still work its own controls.
    e.stopImmediatePropagation();
    if (e.key === 'Tab') {
      // Focus stays inside: from the last control Tab comes back round to the first, and Shift+Tab the other way.
      const all = [...(this.root?.querySelectorAll<HTMLElement>('button, textarea, [href], [tabindex]:not([tabindex="-1"])') ?? [])].filter((el) => !el.closest('[hidden]') && el.getClientRects().length);
      if (!all.length) return;
      const first = all[0];
      const last = all[all.length - 1];
      const at = document.activeElement;
      const outside = !at || !this.root?.contains(at);
      if (e.shiftKey && (at === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || outside)) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (this.confirming) this.setConfirm(false);
    else if (this.restoring) this.setRestore(false);
    else this.close();
  };

  constructor(private readonly passport: Passport, private readonly app: HTMLElement) {
    passport.onChange(() => {
      if (!this.root || this.confirming || this.restoring) return;
      // Listening time ticks every 15 s while the music plays: only the counters change, in place, so the
      // page keeps its scroll, focus and any copy message. Anything else (a stamp, a rank) redraws the page.
      if (this.majorKey() === this.shownKey) this.refreshCounts();
      else this.redraw();
    });
  }

  /** What the page shows apart from the listening counters (hours, roster, the machine-readable line). */
  private shownKey = '';
  private majorKey(): string {
    const r = this.passport.get();
    return JSON.stringify([r.since, r.firstCode, r.sprints, r.stamped, r.cities, r.endorsed, r.encounters, rankFor(r.listenedMin / 60).title]);
  }

  /** The counters only: the bearer fields, the duty roster and the machine-readable line, swapped for fresh ones. */
  private refreshCounts(): void {
    if (!this.root) return;
    const fresh = document.createElement('div');
    fresh.innerHTML = this.markup();
    for (const sel of ['.fields', '.roster', '.mrz']) {
      const next = fresh.querySelector(sel);
      const now = this.root.querySelector(sel);
      if (next && now) now.replaceWith(next);
    }
  }

  /** The whole page again, keeping where the listener was: scroll, the focused control, the copy message and code. */
  private redraw(): void {
    if (!this.root) return;
    const scroller = this.root.querySelector<HTMLElement>('.pp');
    const top = scroller?.scrollTop ?? 0;
    const active = document.activeElement as HTMLElement | null;
    const bidGenre = active && this.root.contains(active) ? active.dataset.bidGenre ?? '' : '';
    const focusClass = active && this.root.contains(active) && !bidGenre ? [...active.classList].find((c) => c.startsWith('pp-') || c.startsWith('burn')) ?? '' : '';
    const note = this.root.querySelector<HTMLElement>('.pp-move-note')?.textContent ?? '';
    const codeOut = this.root.querySelector<HTMLTextAreaElement>('.pp-code-out:not([hidden])')?.value ?? '';
    this.render();
    const sc = this.root.querySelector<HTMLElement>('.pp');
    if (sc) sc.scrollTop = top;
    if (note) this.say(note);
    if (codeOut) this.root.querySelectorAll<HTMLTextAreaElement>('.pp-code-out').forEach((t) => { t.value = codeOut; t.hidden = false; });
    if (bidGenre) this.root.querySelector<HTMLElement>(`[data-bid-genre="${bidGenre}"]`)?.focus({ preventScroll: true });
    else if (focusClass) [...this.root.querySelectorAll<HTMLElement>(`.${focusClass}`)].find((el) => el.getClientRects().length > 0)?.focus({ preventScroll: true });
  }

  get isOpen(): boolean {
    return !!this.root;
  }

  open(opener: HTMLElement | null): void {
    if (this.root) return;
    this.opener = opener;
    this.root = document.createElement('div');
    this.root.className = 'pp-root';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'pp-title');
    document.body.appendChild(this.root);
    this.app.setAttribute('inert', '');
    document.querySelector('.mini-dock')?.setAttribute('inert', ''); // the docked mini player is outside the app
    this.render();
    window.addEventListener('keydown', this.onKey, true);
    this.root.querySelector<HTMLElement>('.pp-close')?.focus();
  }

  close(): void {
    if (!this.root) return;
    window.removeEventListener('keydown', this.onKey, true);
    this.root.remove();
    this.root = null;
    this.confirming = false;
    this.restoring = false;
    this.note = '';
    this.app.removeAttribute('inert');
    document.querySelector('.mini-dock')?.removeAttribute('inert');
    if (this.opener?.isConnected && !this.opener.closest('[inert]')) this.opener.focus({ preventScroll: true });
  }

  private setConfirm(on: boolean): void {
    this.confirming = on;
    if (!this.root) return;
    this.root.querySelectorAll<HTMLElement>('.burn-confirm').forEach((el) => (el.hidden = !on));
    this.root.querySelectorAll<HTMLElement>('.burn').forEach((el) => (el.hidden = on));
    // Burn bag sits in the side column or at the foot, depending on the width: focus the one on screen.
    const shown = (sel: string): HTMLElement | undefined => [...this.root!.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length > 0);
    if (on) shown('.burn-confirm:not([hidden]) .burn-keep')?.focus();
    else shown('.burn:not([hidden])')?.focus();
  }

  /** The restore form: open it (focus in the paste box) or close it (focus back on its button). */
  private setRestore(on: boolean): void {
    this.restoring = on;
    if (!this.root) return;
    this.root.querySelectorAll<HTMLElement>('.pp-restore-form').forEach((el) => (el.hidden = !on));
    this.root.querySelectorAll<HTMLElement>('.pp-move-btns').forEach((el) => (el.hidden = on));
    const shown = (sel: string): HTMLElement | undefined => [...this.root!.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length > 0);
    if (on) shown('.pp-restore-form:not([hidden]) textarea')?.focus();
    else shown('.pp-restore')?.focus();
  }

  private say(line: string): void {
    this.root?.querySelectorAll<HTMLElement>('.pp-move-note').forEach((el) => (el.textContent = line));
  }

  private render(): void {
    if (!this.root) return;
    this.root.innerHTML = this.markup();
    this.shownKey = this.majorKey();
    this.wire();
  }

  private markup(): string {
    filterN = 0;
    arcN = 0;
    const r = this.passport.get();
    const hours = r.listenedMin / 60;
    const rank = rankFor(hours);
    const heard = GENRE_ORDER.filter((g) => r.stamped[g] !== undefined).sort((a, b) => (r.stamped[a] ?? 0) - (r.stamped[b] ?? 0));
    const bid = GENRE_ORDER.filter((g) => r.stamped[g] === undefined);
    const cities = Object.entries(r.cities).sort((a, b) => a[1] - b[1]);
    const earned = (Object.keys(ENDORSEMENTS) as EndorsementId[]).filter((id) => r.endorsed[id] !== undefined);

    const field = (label: string, value: string, opts: { mono?: boolean; small?: string; wide?: boolean } = {}): string =>
      `<div class="field${opts.wide ? ' wide' : ''}"><dt>${label}</dt><dd${opts.mono ? ' class="mono"' : ''}>${value}${opts.small ? `<small>${opts.small}</small>` : ''}</dd></div>`;

    // Stamps: stations and cities in the order they were first stamped, overlapping a little.
    const stamps = [
      ...heard.map((g) => ({ at: r.stamped[g] ?? 0, key: g, html: entryStamp(g, r.stamped[g] ?? 0) })),
      ...cities.map(([c, at]) => ({ at, key: c, html: cityStamp(c, at) })),
    ].sort((a, b) => a.at - b.at);
    const stampField = stamps.length
      ? stamps
          .map((s, i) => {
            const k = hash(s.key + i);
            const rot = (k - 0.5) * (s.html.includes('CABLE ROUTE') ? 24 : 10);
            return `<div class="stamp" style="--r:${rot.toFixed(1)}deg;--dy:${((hash(s.key) - 0.5) * 14).toFixed(0)}px">${s.html}</div>`;
          })
          .join('')
      : '<p class="pp-empty">No stamps yet. The first one is inked when a station has played for a moment.</p>';

    // Earned ones show their stamp and how; the rest are blank, unlabelled spaces, all alike, so the
    // book never says how a stamp is earned, or which one is missing (Home Leave included).
    const total = Object.keys(ENDORSEMENTS).length;
    const blanks = total - earned.length;
    const endorseCells =
      earned
        .map((id) => {
          const e = ENDORSEMENTS[id];
          const rot = ((hash(id) - 0.5) * 5).toFixed(1);
          return `<div class="endorse-cell">${endorseStamp(e.lines, e.ink as Ink, +rot, id === 'alien' ? `A stamp in a script nobody here can read. ${e.note}` : `${e.lines.join(' ')}. ${e.note}`, id === 'alien')}<p>${e.note}</p></div>`;
        })
        .join('') +
      EXPIRED_STAMPS.filter((e) => e.ids.some((k) => k in r.encounters))
        .map((e) => `<div class="endorse-cell"><div class="endorse-expired">${endorseStamp(e.lines, e.ink, -1.4, `${e.lines[0]}. Expired. ${e.note}`)}<span aria-hidden="true">Expired</span></div><p>${e.note}</p></div>`)
        .join('') +
      (blanks
        ? `<p class="endorse-more">${blanks} more ${blanks === 1 ? 'endorsement' : 'endorsements'} on file to earn.</p>`
        : '');

    const burn = `
      <p class="pp-kept">Kept only in this browser.${__DIPLOFI_ANALYTICS__ ? ' Stamps are counted, without names.' : ''}</p>
      <div class="pp-move">
        <div class="pp-move-btns"${this.restoring ? ' hidden' : ''}><button type="button" class="pp-copy">Copy passport</button><button type="button" class="pp-restore">Restore passport</button></div>
        <div class="pp-restore-form"${this.restoring ? '' : ' hidden'}>
          <label>Paste the code from your other browser<textarea class="pp-code" rows="3" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea></label>
          <div><button type="button" class="pp-restore-yes">Restore</button><button type="button" class="pp-restore-no">Cancel</button></div>
        </div>
        <textarea class="pp-code-out" rows="3" readonly hidden aria-label="Passport code"></textarea>
        <p class="pp-move-note" aria-live="polite">${esc(this.note)}</p>
      </div>
      <button type="button" class="burn"${this.confirming ? ' hidden' : ''}>${ICONS.close}<span>Burn bag: erase this passport</span></button>
      <div class="burn-confirm" role="group" aria-label="Erase this passport?"${this.confirming ? '' : ' hidden'}>
        <p>Burn this passport? Hours, stamps and endorsements are erased from this browser. Saved mixes and settings stay.</p>
        <div><button type="button" class="burn-yes">Burn it</button><button type="button" class="burn-keep">Keep it</button></div>
      </div>`;

    return `
      ${inkFilters()}
      <div class="pp-veil" aria-hidden="true"></div>
      <button type="button" class="pp-close">${ICONS.close}<span>Close passport</span></button>
      <div class="pp">
        <aside class="pp-side">
          <div class="pp-cover" role="img" aria-label="Passport cover: Diplomatic Passport, DipLoFi, unofficial">
            <span class="pp-cover-title">Diplomatic<br>Passport</span>${device('pp-device')}
            <span><span class="pp-cover-mark">DipLoFi</span><br><span class="pp-cover-note">Unofficial</span></span>
          </div>
          <p class="pp-blurb">A private record of where you have listened. It is not a travel document, and no border will honour it.</p>
          <div class="pp-side-foot">${burn}</div>
        </aside>
        <div class="booklet">
          <article class="page page-left" aria-label="Bearer page">
            ${guilloche(510, 744, 0)}
            <header class="page-head"><h2 class="pm" id="pp-title">Diplomatic Passport</h2><span class="pd">DipLoFi · unofficial</span></header>
            <div class="bearer">
              <div class="portrait">${portrait()}</div>
              <dl class="fields">
                ${field('Bearer', 'The Listener')}
                ${field('Rank', esc(rank.title), { small: rank.next ? `Next: ${esc(rank.next.title)} at ${rank.next.hours} h` : 'The top of the ladder', wide: rank.title.length > 22 })}
                ${field('Issued', longDate(r.since))}
                ${field('No.', esc(r.firstCode || '—'), { mono: true })}
                ${field('Time in service', formatHours(r.listenedMin))}
                ${field('Posts served', `${heard.length} of ${STATION_COUNT}`)}
                ${field('Cities passed through', `${cities.length} of ${CITY_COUNT}`)}
                ${field('Sprints filed', String(r.sprints))}
              </dl>
            </div>
            <section class="endorse"><h3 class="p-h">Endorsements <small>${earned.length} of ${total}, earned, not requested</small></h3><div class="endorse-grid">${endorseCells}</div></section>
            <section class="roster"><h3 class="p-h">Duty roster <small>hours of the day in service; red is midnight to five</small></h3>${roster(r.hourMin)}</section>
            ${mrz(r.firstCode, Math.floor(hours), heard.length, r.sprints, cities.length)}
          </article>
          <article class="page page-right" aria-label="Stamps">
            ${guilloche(510, 744, 1)}
            <h3 class="p-h pp-stamps-head">Posts served <small>${heard.length} of ${STATION_COUNT} stations, ${cities.length} cable-code ${cities.length === 1 ? 'city' : 'cities'}</small></h3>
            <div class="stamps">${stampField}</div>
            <section class="bid"${bid.length ? '' : ' hidden'}><h3 class="p-h">Bid list <small>posts not yet served</small></h3>
              <ul class="bid-grid">${bid.map((g) => `<li><button type="button" class="bid-slot" data-bid-genre="${g}" title="Tune in to ${esc(GENRES[g].name)}"><b>${esc(GENRES[g].postTitle)}</b>${esc(GENRES[g].name)}</button></li>`).join('')}</ul>
            </section>
          </article>
        </div>
        <div class="pp-foot">${burn}</div>
      </div>`;
  }

  private wire(): void {
    if (!this.root) return;
    this.root.querySelector('.pp-close')?.addEventListener('click', () => this.close());
    this.root.querySelectorAll<HTMLButtonElement>('[data-bid-genre]').forEach((b) => b.addEventListener('click', () => {
      const g = b.dataset.bidGenre as GenreId;
      this.close();
      this.onBid?.(g);
    }));
    this.root.querySelectorAll('.burn').forEach((b) => b.addEventListener('click', () => this.setConfirm(true)));
    this.root.querySelectorAll('.burn-keep').forEach((b) => b.addEventListener('click', () => this.setConfirm(false)));
    this.root.querySelectorAll('.burn-yes').forEach((b) =>
      b.addEventListener('click', () => {
        this.confirming = false;
        this.passport.burn();
        this.render();
        this.root?.querySelector<HTMLElement>('.pp-close')?.focus();
      })
    );
    // ---- Moving browsers: copy the code here, restore it there
    this.root.querySelectorAll<HTMLButtonElement>('.pp-copy').forEach((b) =>
      b.addEventListener('click', () => {
        const code = this.passport.exportCode();
        const fallback = (): void => {
          // no clipboard (blocked, or an old browser): show the code, selected, to copy by hand
          this.root?.querySelectorAll<HTMLTextAreaElement>('.pp-code-out').forEach((t) => {
            t.value = code;
            t.hidden = false;
          });
          const t = [...(this.root?.querySelectorAll<HTMLTextAreaElement>('.pp-code-out') ?? [])].find((el) => el.getClientRects().length > 0);
          t?.focus();
          t?.select();
          this.say('Copy this code, then choose Restore passport in your other browser.');
        };
        if (!navigator.clipboard?.writeText) return fallback();
        navigator.clipboard.writeText(code).then(() => this.say('Passport copied. In your other browser, open the Passport and choose Restore passport.'), fallback);
      })
    );
    this.root.querySelectorAll<HTMLButtonElement>('.pp-restore').forEach((b) => b.addEventListener('click', () => { this.say(''); this.setRestore(true); }));
    this.root.querySelectorAll<HTMLButtonElement>('.pp-restore-no').forEach((b) => b.addEventListener('click', () => this.setRestore(false)));
    this.root.querySelectorAll<HTMLButtonElement>('.pp-restore-yes').forEach((b) =>
      b.addEventListener('click', () => {
        const box = b.closest('.pp-restore-form')?.querySelector<HTMLTextAreaElement>('textarea');
        if (!box) return;
        this.restoring = false;
        if (!this.passport.restoreCode(box.value)) {
          this.restoring = true;
          this.say('That is not a passport code, or part of it is missing.');
          box.focus();
          return;
        }
        this.note = 'Restored. Hours and stamps from both browsers are now in this passport.';
        this.render();
        this.note = '';
        [...(this.root?.querySelectorAll<HTMLElement>('.pp-restore') ?? [])].find((el) => el.getClientRects().length > 0)?.focus();
      })
    );
  }
}
