/**
 * v5 WO-0.5: "Keep screen awake". While the switch is on, DipLoFi is playing, the scene is showing and the
 * page is in front, it holds a screen wake lock, so the scene stays on screen. The browser lets go of the
 * lock whenever the page is hidden; it is asked for again when the page comes back. Paused, Audio only or
 * switched off: released. A refusal (Low Power Mode, a battery saver, a policy) is said once per session.
 *
 * While the lock is held the scene shifts by a pixel or two every 3 minutes (the canvases' `translate`),
 * so a still postcard does not mark an OLED screen.
 */
import type { AppState, Store } from './state';

interface Sentinel { released: boolean; release(): Promise<void>; addEventListener(t: 'release', f: () => void): void }
type WakeLockApi = { request(type: 'screen'): Promise<Sentinel> };

const SHIFT_MS = 3 * 60 * 1000;
const SHIFTS: Array<[number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export interface WakeLockHooks {
  toast: (message: string, ms?: number) => void;
  /** granted, refused or released: for analytics (WO-0.4) */
  onResult?: (result: 'granted' | 'refused' | 'released') => void;
}

export function initWakeLock(store: Store, hooks: WakeLockHooks): void {
  const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
  if (!api) return;
  let sentinel: Sentinel | null = null;
  let asking = false;
  let refusedSaid = false;
  let shiftTimer: number | null = null;
  let shiftIdx = 0;

  const want = (s: AppState): boolean => s.keepAwake && s.isPlaying && !s.audioOnly && document.visibilityState === 'visible';

  const setShift = (on: boolean): void => {
    const root = document.documentElement.style;
    if (!on) {
      if (shiftTimer !== null) clearInterval(shiftTimer);
      shiftTimer = null;
      root.removeProperty('--burnin-x');
      root.removeProperty('--burnin-y');
      return;
    }
    if (shiftTimer !== null) return;
    shiftTimer = window.setInterval(() => {
      shiftIdx = (shiftIdx + 1) % SHIFTS.length;
      const [x, y] = SHIFTS[shiftIdx];
      root.setProperty('--burnin-x', `${x}px`);
      root.setProperty('--burnin-y', `${y}px`);
    }, SHIFT_MS);
  };

  const release = (): void => {
    const s = sentinel;
    sentinel = null;
    setShift(false);
    if (s && !s.released) s.release().then(() => hooks.onResult?.('released'), () => undefined);
  };

  const sync = (): void => {
    const s = store.get();
    if (!want(s)) {
      release();
      return;
    }
    if ((sentinel && !sentinel.released) || asking) return;
    asking = true;
    api.request('screen').then(
      (lock) => {
        asking = false;
        if (!want(store.get())) {
          lock.release().catch(() => undefined);
          return;
        }
        sentinel = lock;
        setShift(true);
        lock.addEventListener('release', () => {
          if (sentinel === lock) {
            sentinel = null;
            setShift(false);
          }
        });
        hooks.onResult?.('granted');
      },
      () => {
        asking = false;
        hooks.onResult?.('refused');
        if (!refusedSaid) {
          refusedSaid = true;
          hooks.toast('Your device declined to keep the screen on (Low Power Mode or a battery saver?).', 5000);
        }
      }
    );
  };

  document.addEventListener('visibilitychange', sync);
  store.subscribe((_s, changed) => {
    if (changed.has('keepAwake') || changed.has('isPlaying') || changed.has('audioOnly')) {
      if (changed.has('keepAwake')) refusedSaid = false;
      sync();
    }
  });
  sync();
}
