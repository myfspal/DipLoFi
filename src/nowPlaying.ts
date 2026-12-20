/**
 * The page's claim on the system's media controls: hardware media keys, headset buttons, the lock
 * screen and the phone's "Now Playing" entry.
 *
 * A silent, looping <audio> element plays alongside the Web Audio graph. Browsers only route media
 * keys and lock-screen controls to a page with a playing media element, and iOS only lets Web Audio
 * through the ring/silent switch while one is active.
 *
 * The claim is given back once the player has been paused for a while out of sight (and at once
 * when the page goes away). Without that, a paused tab left in the background stays the phone's
 * "Now Playing" app for hours: connecting earbuds or a car, or a headset button, sends it "play",
 * and the station starts on its own with no browser in view. Given back, those presses go to the
 * listener's other apps, and the next Play on the page takes the controls again.
 */

/** How long a paused, hidden player keeps the lock-screen controls (resume from the lock screen still works in this window). */
export const RELEASE_AFTER_MS = 2 * 60_000;

export interface NowPlayingHandlers {
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
}

export interface NowPlaying {
  /** The player started or stopped. */
  setPlaying(playing: boolean): void;
  /** The station's title, post and code changed. */
  describe(title: string, artist: string, album: string): void;
  /** For tests: whether the page holds the controls now. */
  readonly held: boolean;
}

function silentWavUrl(): string | null {
  try {
    const sampleRate = 8000;
    const samples = sampleRate / 2;
    const bytes = new Uint8Array(44 + samples);
    const view = new DataView(bytes.buffer);
    const ascii = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
    };
    ascii(0, 'RIFF');
    view.setUint32(4, 36 + samples, true);
    ascii(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    ascii(36, 'data');
    view.setUint32(40, samples, true);
    bytes.fill(128, 44);
    return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  } catch {
    return null;
  }
}

const ACTIONS = ['play', 'pause', 'nexttrack', 'previoustrack'] as const;

export function initNowPlaying(handlers: NowPlayingHandlers): NowPlaying {
  const url = silentWavUrl();
  let anchor: HTMLAudioElement | null = null;
  try {
    anchor = url ? new Audio() : null;
    if (anchor) {
      anchor.loop = true;
      anchor.preload = 'none';
    }
  } catch {
    anchor = null;
  }
  const media = 'mediaSession' in navigator ? navigator.mediaSession : null;
  let playing = false;
  let held = false;
  let meta: [string, string, string] | null = null;
  let timer: number | null = null;

  const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null): void => {
    try {
      media?.setActionHandler(action, handler);
    } catch {
      /* action not supported by this browser */
    }
  };
  const showMeta = (): void => {
    if (!media || !meta || typeof MediaMetadata === 'undefined') return;
    try {
      media.metadata = new MediaMetadata({ title: meta[0], artist: meta[1], album: meta[2] });
    } catch {
      /* ignore */
    }
  };
  const clearTimer = (): void => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };

  const take = (): void => {
    clearTimer();
    if (!held) {
      held = true;
      if (anchor && url && anchor.getAttribute('src') !== url) anchor.src = url;
      set('play', () => {
        // a late press after the controls were given back is not obeyed
        if (held) handlers.play();
      });
      set('pause', () => handlers.pause());
      set('nexttrack', () => handlers.next());
      set('previoustrack', () => handlers.previous());
      showMeta();
    }
  };

  const release = (): void => {
    clearTimer();
    if (!held || playing) return;
    held = false;
    if (anchor) {
      anchor.pause();
      anchor.removeAttribute('src');
      try {
        anchor.load(); // with no source the element is no longer a media session the system can resume
      } catch {
        /* ignore */
      }
    }
    if (media) {
      for (const a of ACTIONS) set(a, null);
      try {
        media.metadata = null;
        media.playbackState = 'none';
      } catch {
        /* ignore */
      }
    }
  };

  /** Paused and out of sight: the controls go back after the grace period; paused in view, they stay. */
  const schedule = (): void => {
    clearTimer();
    if (playing || !held || !document.hidden) return;
    timer = window.setTimeout(release, RELEASE_AFTER_MS);
  };

  document.addEventListener('visibilitychange', schedule);
  // The page going away gives the controls back; a tab closed mid-play too, as nothing is left to play.
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) playing = false;
    if (!playing) release();
  });

  return {
    setPlaying(next: boolean): void {
      playing = next;
      if (next) {
        take();
        anchor?.play().catch(() => undefined);
        if (media) media.playbackState = 'playing';
      } else {
        anchor?.pause();
        if (held && media) media.playbackState = 'paused';
        schedule();
      }
    },
    describe(title: string, artist: string, album: string): void {
      meta = [title, artist, album];
      if (held) showMeta();
    },
    get held() {
      return held;
    },
  };
}
