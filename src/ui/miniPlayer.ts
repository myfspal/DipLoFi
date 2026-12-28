/**
 * The mini player ("on TDY": temporary duty, away from your home post). The player moves to a small
 * always-on-top window while the listener works in another app.
 *
 * Where the browser has Document Picture-in-Picture (Chrome and Edge on the desktop), it opens there:
 * the page's own stylesheets are cloned into the new window (allowed by the CSP: same origin, no inline
 * script), and every control is wired from here with addEventListener. Elsewhere it docks in a corner of
 * the page instead, with the playing bar put away. Either way "Return to post" brings the full player back.
 *
 * Standard size about 340x150; made smaller than about 100px tall, the window folds into a 56px strip.
 */

import { GENRES, type AppState, type Store } from '../state';
import type { DipLoFiUI } from './components';
import { ICONS } from './icons';

interface DocumentPiP {
  requestWindow(opts: { width: number; height: number; disallowReturnToOpener?: boolean }): Promise<Window>;
  window: Window | null;
}

const pip = (): DocumentPiP | null => ((window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture ?? null);

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function markup(inPage: boolean): string {
  return `
    <section class="mini${inPage ? ' is-in-page' : ''}" aria-label="Mini player" ${inPage ? 'role="region"' : ''}>
      <div class="mini-top">
        <div class="mini-id">
          <div class="mini-name" data-mini="name"></div>
          <div class="mini-post" data-mini="post"></div>
        </div>
        <div class="mini-sprint" data-mini="sprint" hidden><span data-mini="sprint-label">Sprint</span><span class="count" data-mini="count"></span></div>
      </div>
      <div class="mini-ctl">
        <button type="button" class="icon-btn" data-mini="prev" aria-label="Previous station" title="Previous station ( [ )">${ICONS.chevLeft}</button>
        <button type="button" class="mini-play" data-mini="play" aria-label="Play" title="Play / pause (Space)">${ICONS.play}</button>
        <button type="button" class="icon-btn" data-mini="next" aria-label="Next station" title="Next station ( ] )">${ICONS.chevRight}</button>
        <button type="button" class="icon-btn" data-mini="duck" aria-label="Duck the music" aria-pressed="false" title="Duck for a knock at the door (D)">${ICONS.volumeLow}</button>
        <button type="button" class="icon-btn" data-mini="mute" aria-label="Mute" aria-pressed="false" title="Mute (M)">${ICONS.volume}</button>
        <button type="button" class="mini-back" data-mini="back" title="Return to post (Esc)">${ICONS.chevLeft}<span>Return to post</span></button>
      </div>
    </section>`;
}

export class MiniPlayer {
  private win: Window | null = null;
  private dock: HTMLElement | null = null;
  private opener: HTMLElement | null = null;
  private lastPlaying: boolean | null = null;
  private lastMuted: boolean | null = null;
  private lastDucked: boolean | null = null;

  constructor(private readonly store: Store, private readonly view: DipLoFiUI) {
    store.subscribe((s, changed) => {
      if (!this.root()) return;
      if (changed.has('config') || changed.has('isPlaying') || changed.has('muted') || changed.has('ducked') || changed.has('volume') || changed.has('timer') || changed.has('quietHours')) this.paint(s);
    });
  }

  /** Whether this browser gets the always-on-top window (otherwise the in-page dock). */
  static get floats(): boolean {
    return !!pip();
  }

  get isOpen(): boolean {
    return !!this.root();
  }

  /** Docked in the page (no floating window in this browser): Esc on the page returns to the full player. */
  get isDocked(): boolean {
    return !!this.dock;
  }

  private root(): ParentNode | null {
    return this.win?.document ?? this.dock;
  }

  async open(opener: HTMLElement | null): Promise<void> {
    if (this.isOpen) {
      this.win?.focus();
      return;
    }
    this.opener = opener;
    const api = pip();
    if (api) {
      try {
        const w = await api.requestWindow({ width: 340, height: 150 });
        this.mountWindow(w);
        return;
      } catch {
        /* refused (no user gesture, or blocked): dock in the page instead */
      }
    }
    this.mountDock();
  }

  /** Back to the full player. */
  close(): void {
    const w = this.win;
    this.win = null;
    if (w) {
      try {
        window.focus();
      } catch {
        /* the browser decides */
      }
      w.close();
    }
    if (this.dock) {
      this.dock.remove();
      this.dock = null;
      document.body.classList.remove('mini-docked');
      window.dispatchEvent(new Event('diplofi:mini-dock'));
    }
    this.lastPlaying = this.lastMuted = this.lastDucked = null;
    const back = this.opener;
    this.opener = null;
    // Back to the button that opened it; if that is gone or hidden (the window was made narrow meanwhile), to Play.
    const target = back?.isConnected && !back.closest('[inert]') && back.getClientRects().length ? back : document.getElementById('btn-play-pause');
    target?.focus({ preventScroll: true });
  }

  private mountWindow(w: Window): void {
    this.win = w;
    const doc = w.document;
    // The same stylesheets as the page: link elements (production) and style elements (development).
    for (const node of document.head.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel="stylesheet"], style')) {
      const copy = node.cloneNode(true) as HTMLLinkElement | HTMLStyleElement;
      if (copy instanceof HTMLLinkElement || copy.tagName === 'LINK') (copy as HTMLLinkElement).href = (node as HTMLLinkElement).href; // absolute: the new window has no base of its own
      doc.head.appendChild(copy);
    }
    doc.title = 'DipLoFi mini player';
    doc.documentElement.lang = document.documentElement.lang || 'en';
    doc.body.className = 'mini-doc';
    doc.body.innerHTML = markup(false);
    this.wire(doc.body, doc);
    w.addEventListener('pagehide', () => {
      if (this.win === w) {
        this.win = null;
        this.lastPlaying = this.lastMuted = this.lastDucked = null;
      }
    });
    this.paint(this.store.get());
    doc.querySelector<HTMLElement>('[data-mini="play"]')?.focus();
  }

  private mountDock(): void {
    const host = document.createElement('div');
    host.className = 'mini-dock';
    host.innerHTML = markup(true);
    document.body.appendChild(host);
    document.body.classList.add('mini-docked');
    this.dock = host;
    this.wire(host, document);
    this.paint(this.store.get());
    host.querySelector<HTMLElement>('[data-mini="play"]')?.focus();
  }

  private wire(scope: HTMLElement, doc: Document): void {
    const on = (name: string, fn: () => void): void => scope.querySelector(`[data-mini="${name}"]`)?.addEventListener('click', fn);
    on('play', () => void this.view.togglePlayback());
    on('prev', () => this.view.stepStation(-1));
    on('next', () => this.view.stepStation(1));
    on('mute', () => this.store.updateUI({ muted: !this.store.get().muted }));
    on('duck', () => this.view.toggleDuck());
    on('back', () => this.close());
    if (doc === document) return; // the page's own shortcuts already work in the dock
    // In the floating window: the few keys that make sense there.
    doc.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const onButton = (e.target as HTMLElement | null)?.tagName === 'BUTTON';
      if (e.key === 'Escape') this.close();
      else if (e.code === 'Space' && !onButton) {
        e.preventDefault();
        void this.view.togglePlayback();
      } else if (e.key.toLowerCase() === 'm') this.store.updateUI({ muted: !this.store.get().muted });
      else if (e.key.toLowerCase() === 'd') this.view.toggleDuck();
      else if (e.key === '[' || e.key === ']') this.view.stepStation(e.key === ']' ? 1 : -1);
      else return;
    });
  }

  private paint(s: AppState): void {
    const root = this.root();
    if (!root) return;
    const q = (name: string): HTMLElement | null => root.querySelector(`[data-mini="${name}"]`);
    const g = GENRES[s.config.genre];
    q('name')!.textContent = g.name;
    q('post')!.textContent = g.postTitle;
    const t = s.timer;
    const sprint = q('sprint')!;
    sprint.hidden = !t.running;
    q('sprint-label')!.textContent = t.mode === 'break' ? 'Break' : 'Sprint';
    q('count')!.textContent = clock(t.remainingSeconds);
    const play = q('play')!;
    if (this.lastPlaying !== s.isPlaying) {
      this.lastPlaying = s.isPlaying;
      play.innerHTML = s.isPlaying ? ICONS.pause : ICONS.play;
      play.setAttribute('aria-label', s.isPlaying ? 'Pause' : 'Play');
    }
    const duck = q('duck')!;
    if (this.lastDucked !== s.ducked) {
      this.lastDucked = s.ducked;
      duck.setAttribute('aria-pressed', String(s.ducked));
      duck.setAttribute('aria-label', s.ducked ? 'Bring the music back up' : 'Duck the music');
    }
    const mute = q('mute')!;
    // Volume all the way down shows as silent too, as the bar's own button does.
    const silent = s.muted || s.volume === 0;
    if (this.lastMuted !== silent) {
      this.lastMuted = silent;
      mute.innerHTML = silent ? ICONS.volumeMute : ICONS.volume;
      mute.setAttribute('aria-pressed', String(s.muted));
      mute.setAttribute('aria-label', s.muted ? 'Unmute' : 'Mute');
    }
  }
}
