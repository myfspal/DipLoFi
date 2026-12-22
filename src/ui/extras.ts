/**
 * The Mini Player and the Diplomatic Passport, wired onto the hook points the player exposes
 * (`registerPopOut`, `registerPassport`). Both are optional: the player works the same without them.
 */

import { trackPassportOpen, trackStamp } from '../analytics'; // analytics
import { onFieldLogFiled } from '../fieldLog';
import { Passport, rankFor, type EndorsementId } from '../passport';
import type { Prefs, Store, WorldId } from '../state';
import type { DipLoFiUI } from './components';
import { MiniPlayer } from './miniPlayer';
import { initPassportChip, type PassportChip } from './passportChip';
import { PassportView } from './passportView';
import '../styles/mini.css';
import '../styles/passport.css';

export function initMiniPlayer(store: Store, view: DipLoFiUI): MiniPlayer {
  const mini = new MiniPlayer(store, view);
  view.registerPopOut((opener) => void mini.open(opener));
  return mini;
}

/** Longest gap one listening tick may count: a laptop that slept with the tab open does not earn hours. */
const MAX_TICK_MS = 90_000;
const TICK_MS = 15_000;
/** Scenes with a stamp for time spent with them (draft copy in passport.ts). */
const SCENE_STAMPS: Partial<Record<WorldId, EndorsementId>> = { visaWindow: 'consular', packout: 'movingday' };

export function initPassport(store: Store, view: DipLoFiUI, app: HTMLElement, prefs: Prefs, opts: { fromLink: boolean }): Passport {
  const passport = new Passport({ stationsHeard: prefs.stationsHeard, lifetimeSprints: prefs.lifetimeSprints });
  passport.onEarned = (id) => trackStamp(id, store.get().config.world); // analytics
  const book = new PassportView(passport, app);
  let chip: PassportChip | null = null;
  const openBook = (opener: HTMLElement): void => {
    book.open(opener);
    trackPassportOpen(Object.keys(passport.get().endorsed).length); // analytics
    chip?.markSeen();
  };
  view.registerPassport(openBook);
  // v6.0: the bid list's posts are doors: one press and you are posted there
  book.onBid = (g) => view.postTo(g);
  chip = initPassportChip(passport, store, () => book.isOpen, openBook);

  // ---- Listening time: counted only while music plays, not muted.
  let last: number | null = null;
  const sceneMs: Partial<Record<WorldId, number>> = {};
  let snowedInMs = 0; // borderPost
  // Whether the page was on screen over the span a tick settles: a scene's stamp is for time spent looking at it,
  // so a hidden tab's minutes count as listening but not toward the scene.
  let seen = !document.hidden;
  const listening = (): boolean => {
    const s = store.get();
    return s.hasEntered && s.isPlaying && !s.muted;
  };
  const settle = (): void => {
    const now = Date.now();
    if (last !== null) {
      const from = Math.max(last, now - MAX_TICK_MS);
      const before = rankFor(passport.get().listenedMin / 60).title;
      passport.addListening(from, now, store.get().taskingId === 'language');
      // a quarter of an hour in one sitting with the scene on screen earns its stamp
      const s = store.get();
      const stampFor = SCENE_STAMPS[s.config.world];
      if (stampFor && !s.audioOnly && seen) {
        const ms = (sceneMs[s.config.world] ?? 0) + (now - from);
        sceneMs[s.config.world] = ms;
        if (ms >= 15 * 60_000) passport.endorse(stampFor);
      }
      // the same at The Border, for the minutes snow has the road closed (rain falls as snow up there)
      if (s.config.world === 'borderPost' && s.config.weather === 'rain' && !s.audioOnly && seen) {
        snowedInMs += now - from;
        if (snowedInMs >= 15 * 60_000) passport.endorse('roadclosed');
      }
      const after = rankFor(passport.get().listenedMin / 60).title;
      // A promotion is mentioned once, here (owner's wording, 14 Dec 2026).
      if (after !== before) view.showToast(`Promoted to ${after}. Senate confirms.`, 6000);
    }
    last = listening() ? now : null;
    seen = !document.hidden;
  };
  window.setInterval(settle, TICK_MS);
  document.addEventListener('visibilitychange', settle);
  window.addEventListener('pagehide', () => {
    settle();
    passport.flush();
  });

  // A find filed in the Deep Field log.
  onFieldLogFiled(() => passport.endorse('deepfield'));

  // ---- Stamps and endorsements, all from what the store already says.
  let tunedAt = 0;
  let tunedGenre = store.get().config.genre;
  let variations = 0;
  let prevTimer = store.get().timer;
  const stamp = (): void => {
    const c = store.get().config;
    passport.heard(c.genre, c.seed);
  };
  store.subscribe((s, changed) => {
    if (changed.has('isPlaying') || changed.has('muted') || changed.has('hasEntered')) settle();
    if (s.isPlaying && (changed.has('isPlaying') || changed.has('config'))) stamp();
    if (s.isPlaying && changed.has('isPlaying') && opts.fromLink) passport.endorse('handshake');
    if (changed.has('isPlaying') && s.isPlaying && passport.backFromLeave) passport.endorse('homeleave');
    if (changed.has('config')) {
      const c = s.config;
      if (c.genre !== tunedGenre) {
        if (s.isPlaying && tunedAt && Date.now() - tunedAt < 10_000) passport.endorse('cancelled');
        tunedGenre = c.genre;
        tunedAt = s.isPlaying ? Date.now() : 0;
      }
      if (c.locks.chords && c.locks.drums && c.locks.melody) passport.endorse('cleared');
    }
    if (changed.has('isPlaying') && s.isPlaying && !tunedAt) tunedAt = Date.now();
    if (changed.has('timer')) {
      const t = s.timer;
      if (t.completedSprints > prevTimer.completedSprints) passport.sprintFiled();
      // A break that ran out on its own (not switched or reset by hand). Judged by its end time, not the last
      // countdown tick: a tab in the background ticks about once a minute.
      if (prevTimer.mode === 'break' && prevTimer.running && prevTimer.endsAt !== null && Date.now() >= prevTimer.endsAt - 1500 && t.mode === 'focus' && !t.running) passport.endorse('rnr');
      prevTimer = t;
    }
  });

  // New variations in one sitting: counted where the player makes them (button and N key alike).
  const newVariation = view.newVariation.bind(view);
  view.newVariation = (): void => {
    const before = store.get().config.seed;
    newVariation();
    if (store.get().config.seed !== before && ++variations >= 20) passport.endorse('overtaken');
  };

  // A sprint reset before it was done.
  document.getElementById('btn-timer-reset')?.addEventListener(
    'click',
    () => {
      const t = store.get().timer;
      if (t.mode === 'focus' && t.remainingSeconds < t.focusMinutes * 60) passport.endorse('curtailed');
    },
    { capture: true }
  );

  if (store.get().isPlaying) stamp();
  return passport;
}
