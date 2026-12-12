/**
 * Anonymous usage counts for the copy of DipLoFi on www.myfspal.com, and nothing anywhere else.
 *
 * The standalone build (GitHub Pages, local dev, `npm run build`) is made with __DIPLOFI_ANALYTICS__ = false: every
 * function here is then an empty stub and the bundle contains no analytics code at all. The site build
 * (DIPLOFI_ANALYTICS=site) turns it on, and even then events only go to `window.gtag`, which exists only when the
 * host page set up the site's Google tag. That page's cookie banner decides whether anything leaves the browser
 * (it sets `ga-disable-…` and Google consent mode before this code runs), so this module never checks consent itself.
 *
 * Rules: event names start with `diplofi_`; parameters are short ids from fixed lists (station, world, setting
 * names) or small whole numbers. Never a cable code (seed), a share-link hash, a pouch name or any other text a
 * listener typed.
 */
import { GENRE_ORDER, TASKINGS, WORLD_ORDER, type AppState, type DipLoFiConfig, type Store } from './state';

type Params = Record<string, string | number>;
type GtagFn = (command: 'event' | 'set', name: string | Params, params?: Params) => void;

/** How a station came to be picked. */
export type Via = 'button' | 'keyboard' | 'next' | 'previous' | 'tasking' | 'daily' | 'random' | 'link' | 'favorite';

/** Listening minutes are sent in pings of this size while music plays (the remainder goes on pause or page hide). */
const PING_SECONDS = 5 * 60;
/** A tick never counts more than this, so a sleeping laptop or a frozen tab does not add phantom minutes. */
const MAX_TICK_SECONDS = 75;
const TICK_MS = 15_000;
/** Settings changed again within this time count once, with the value they settle on. */
const SETTLE_MS = 4_000;

/** The discrete choices that are counted (sliders are not). */
const SETTINGS = ['pianoVoice', 'stationStyle', 'lowPower', 'ambienceMode'] as const;
type SettingKey = (typeof SETTINGS)[number];

const ALLOWED_VALUE = /^[A-Za-z0-9_-]{1,32}$/;

function gtagFn(): GtagFn | null {
  const g = (window as unknown as { gtag?: unknown }).gtag;
  return typeof g === 'function' ? (g as GtagFn) : null;
}

/** Sends one event through the host page's Google tag, if there is one. A no-op in the standalone app. */
export function track(name: string, params: Params = {}, beacon = false): void {
  if (!__DIPLOFI_ANALYTICS__) return;
  const gtag = gtagFn();
  if (!gtag || !/^diplofi_[a-z_]{1,32}$/.test(name)) return;
  const clean: Params = {};
  for (const [k, v] of Object.entries(params)) {
    // Only short ids and small numbers ever leave: anything else (free text, codes) is dropped here as a last guard.
    if (typeof v === 'number' ? Number.isFinite(v) : ALLOWED_VALUE.test(v)) clean[k] = v;
  }
  // The address bar carries the mix (#v=…); the page's address is sent without it.
  clean.page_location = `${window.location.origin}${window.location.pathname}`;
  if (beacon) clean.transport_type = 'beacon';
  try {
    gtag('event', name, clean);
  } catch {
    /* analytics must never break the music */
  }
}

let pendingVia: { via: Via; tasking?: string; at: number } | null = null;

/** Says how the next station change is being made (the store alone cannot tell a button from a key). */
export function setVia(via: Via, tasking?: string): void {
  if (!__DIPLOFI_ANALYTICS__) return;
  pendingVia = { via, tasking, at: Date.now() };
}

/**
 * Derives every other event from the store's change notifications. Call once, after the store exists.
 * `fromLink`: the page was opened from a shared link (#v=…). `audioRunning`: whether sound is actually coming out.
 */
export function initAnalytics(store: Store, opts: { fromLink: boolean; audioRunning: () => boolean }): void {
  if (!__DIPLOFI_ANALYTICS__) return;
  const tag = (v: string, list: readonly string[]) => (list.includes(v) ? v : 'other');
  const station = (s: AppState = store.get()) => tag(s.config.genre, GENRE_ORDER);

  let prev: AppState = store.get();
  let played = false;

  // Every event, and the page view the cookie banner may send later, carries the page's address without the #v=… mix.
  try {
    gtagFn()?.('set', { page_location: `${window.location.origin}${window.location.pathname}` });
  } catch {
    /* ignore */
  }

  if (opts.fromLink) {
    track('diplofi_link_open', { station: station() });
    track('diplofi_station', { station: station(), via: 'link' });
  }

  // ---- Settings: debounced, and sent only if the value they settle on differs from where they started ----------
  const settle = new Map<string, { from: string; latest: string; timer: number; send: (value: string) => void }>();
  const fire = (key: string) => {
    const open = settle.get(key);
    if (!open) return;
    window.clearTimeout(open.timer);
    settle.delete(key);
    if (open.latest !== open.from) open.send(open.latest);
  };
  const changedTo = (key: string, from: string, latest: string, send: (value: string) => void) => {
    const open = settle.get(key);
    if (open) window.clearTimeout(open.timer);
    settle.set(key, { from: open ? open.from : from, latest, send, timer: window.setTimeout(() => fire(key), SETTLE_MS) });
  };
  const flushSettings = () => Array.from(settle.keys()).forEach(fire);
  const settingValue = (c: DipLoFiConfig, k: SettingKey) => String(c[k]);

  // ---- Listening time ------------------------------------------------------------------------------------
  let listened = 0; // seconds not yet sent
  let listenStation = station();
  let lastTick = Date.now();
  const counting = () => store.get().isPlaying && (document.visibilityState === 'visible' || opts.audioRunning());
  /** `wasPlaying`: the music has just stopped, so the stretch up to now still counts. */
  const tick = (wasPlaying = false) => {
    const now = Date.now();
    const dt = Math.min(MAX_TICK_SECONDS, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;
    if (!wasPlaying && !counting()) return;
    listened += dt;
    while (listened >= PING_SECONDS) {
      listened -= PING_SECONDS;
      track('diplofi_listen', { minutes: PING_SECONDS / 60, station: listenStation });
    }
  };
  const flushListening = (beacon: boolean, wasPlaying = false) => {
    tick(wasPlaying);
    const minutes = Math.floor(listened / 60);
    if (minutes >= 1) {
      listened -= minutes * 60;
      track('diplofi_listen', { minutes, station: listenStation }, beacon);
    }
  };
  window.setInterval(() => tick(), TICK_MS);

  // Listeners can update the store while a change is being announced, so a nested announcement may arrive before the
  // outer one. Everything announced in one go is therefore looked at together, once it has settled (a microtask later),
  // against the state seen the last time.
  const pending = new Set<string>();
  let queued = false;
  store.subscribe((_state, changed) => {
    changed.forEach((k) => pending.add(k));
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      const changedNow = new Set(pending);
      pending.clear();
      const before = prev;
      prev = store.get();
      onChange(prev, before, changedNow);
    });
  });

  function onChange(state: AppState, before: AppState, changed: Set<string>): void {

    if (changed.has('isPlaying')) {
      if (state.isPlaying && !before.isPlaying) {
        lastTick = Date.now(); // count from the moment the music starts
        if (!played) {
          played = true;
          track('diplofi_play', { station: station(state) });
        }
      } else if (!state.isPlaying && before.isPlaying) {
        flushListening(false, true); // the pause itself: nothing more is counted until play
      }
    }

    if (changed.has('config.genre')) {
      // A new station: its minutes start counting under its own name.
      tick(before.isPlaying);
      if (listened >= 60) flushListening(false);
      listenStation = station(state);
      const how = pendingVia && Date.now() - pendingVia.at < 2000 ? pendingVia : null; // a stale note says nothing
      pendingVia = null;
      if (how?.via === 'tasking' && how.tasking) {
        track('diplofi_tasking', { tasking: tag(how.tasking, TASKINGS.map((t) => t.id)), station: station(state) });
      }
      if (how?.via === 'link') track('diplofi_link_open', { station: station(state) });
      track('diplofi_station', { station: station(state), via: how?.via ?? 'other' });
      // Choices made on the old station are sent now; the world and sound choices the new station brings with it
      // are not the listener's, so they are not counted.
      flushSettings();
    } else if (changed.has('config')) {
      if (changed.has('config.world') && state.config.world !== before.config.world) {
        const at = station(state);
        changedTo('world', before.config.world, state.config.world, (world) => track('diplofi_world', { world: tag(world, WORLD_ORDER), station: at }));
      }
      for (const k of SETTINGS) {
        if (changed.has(`config.${k}`) && settingValue(state.config, k) !== settingValue(before.config, k)) {
          const at = station(state);
          changedTo(k, settingValue(before.config, k), settingValue(state.config, k), (value) => track('diplofi_setting', { setting: k, setting_value: value, station: at }));
        }
      }
    }

    if (changed.has('timer')) {
      const t = state.timer;
      const was = before.timer;
      if (t.running && !was.running && t.mode === 'focus' && t.remainingSeconds === t.focusMinutes * 60) {
        track('diplofi_sprint_start', { minutes: t.focusMinutes, station: station(state) });
      }
      if (t.completedSprints > was.completedSprints) {
        track('diplofi_sprint_complete', { minutes: t.focusMinutes, station: station(state) });
      }
    }
  }

  // Leaving or hiding the page: send what is waiting (a background tab still counts on afterwards while music plays).
  const leave = () => {
    flushSettings();
    flushListening(true);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave();
    else lastTick = Date.now();
  });
  window.addEventListener('pagehide', leave);
}

/**
 * The site copy's landing footnote: "No accounts or ads · Cookie settings · Privacy" instead of the standalone app's
 * "No accounts, ads or trackers". The site's cookie script opens its banner from anything carrying
 * data-mfp-cookie-settings.
 */
export function applySiteFootnote(root: HTMLElement): void {
  if (!__DIPLOFI_ANALYTICS__) return;
  const note = Array.from(root.querySelectorAll<HTMLElement>('.landing-footnote span')).find((s) => /trackers/i.test(s.textContent || ''));
  if (!note) return;
  note.textContent = 'No accounts or ads';
  const plain = 'font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-decoration:underline;text-underline-offset:3px';
  const dot = () => Object.assign(document.createElement('span'), { textContent: '·' });
  const settings = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cookie settings' });
  settings.setAttribute('data-mfp-cookie-settings', '');
  settings.style.cssText = plain;
  const privacy = Object.assign(document.createElement('a'), { href: 'https://www.myfspal.com/privacy-policy', textContent: 'Privacy' });
  privacy.style.cssText = plain;
  note.after(dot(), settings, dot(), privacy);
}
