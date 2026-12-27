import './styles/fonts.css'; // Latin-only @font-face rules for the three variable fonts
import './styles/index.css';
import './styles/landing.css';
import './styles/player.css';
import './styles/panels.css';
import { DipLoFiAudioEngine } from './audio/engine';
import { pickDispatch } from './dispatches';
import { createDefaultConfig, decodeConfigFromHash, encodeConfigToHash, GENRE_ORDER, GENRES, loadPrefs, Store } from './state';
import { DipLoFiUI, sectionLabel } from './ui/components';
import { WorldRenderer } from './visuals/renderer';
import { rollRare } from './encounters';
import { fieldLogWhisper, onFieldLogFiled, setFieldLogWatch } from './fieldLog'; // deepField
import { initQuestIntro } from './ui/questIntro'; // questIntro
import { applySiteFootnote, initAnalytics, noteAudioState, noteFirstNote, noteInterrupted, setVia, trackError, trackUpdate, trackWakeLock } from './analytics'; // analytics
import { initMiniPlayer, initPassport } from './ui/extras';
import { initHelpExtras, setUpdateReady } from './support/helpExtras'; // v5 WO-0.1 to 0.3
import { initWakeLock } from './wakeLock'; // v5 WO-0.5
import { initNowPlaying } from './nowPlaying';
import { APP_VERSION, previousVersion } from './version';

function bootstrap(): void {
  const prefs = loadPrefs();
  const fromHash = decodeConfigFromHash(window.location.hash);
  // No link in the address bar → pick up where the last visit left off.
  const lastConfig = decodeConfigFromHash(prefs.lastHash);
  const fromLast = fromHash ? null : lastConfig;
  const initialConfig = fromHash ?? fromLast ?? createDefaultConfig('lofi');
  // Reloading the tab leaves the last mix in the address bar: that is a return visit too, not a shared link.
  const resumed = !!lastConfig && encodeConfigToHash(initialConfig) === encodeConfigToHash(lastConfig);
  // A link that is there but cannot be decoded: the recipient is told, not handed a different mix in silence.
  const unreadableLink = window.location.hash.startsWith('#v=') && !fromHash;

  const store = new Store(initialConfig, prefs, resumed);
  let ui: DipLoFiUI | null = null;

  const audio = new DipLoFiAudioEngine(store.get().config, {
    onChord: (label) => {
      store.updateUI({ currentChordLabel: label });
      noteFirstNote(); // analytics: ends a play / switch timing
    },
    onAudioState: (state) => noteAudioState(state), // analytics
    onSection: (type, chapter) => {
      const patch: { sectionLabel: string; dispatchLine?: string } = { sectionLabel: sectionLabel(type) };
      // The whisper line reacts to the music's arc: always at a new chapter, often at the big moments.
      const config = store.get().config;
      const genre = config.genre;
      const sprint = store.sprinting();
      if (type === 'intro' && chapter > 0) patch.dispatchLine = pickDispatch({ genre, config, sprint, section: 'chapter' });
      else if ((type === 'build' || type === 'peak' || type === 'peak2' || type === 'breakdown') && Math.random() < 0.6) {
        patch.dispatchLine = pickDispatch({ genre, config, sprint, section: type === 'peak2' ? 'peak' : type });
      }
      renderer.setRainCorridorSection(type); // rainCorridor: the arrangement drifts the city between districts
      renderer.fsSetSection(type); // farStation: the arrangement lights the chancery's windows
      store.updateUI(patch);
    },
    onInterrupted: () => {
      noteInterrupted(); // analytics
      store.updateUI({ isPlaying: false });
      ui?.showToast('Your device paused the audio. A higher authority, apparently. Press play to resume.', 5000);
    },
    onStationError: () => {
      ui?.showToast('Station couldn’t load offline. Pause and press play once you’re back online.', 6000);
    },
  });
  // The hallway knock: D turns the music down to this share of the slider (its taper makes it about -18 dB).
  const DUCK = 0.35;
  const level = (s: { volume: number; ducked: boolean }): number => (s.ducked ? s.volume * DUCK : s.volume);
  audio.setVolume(level(store.get()), store.get().muted);

  const worldCanvas = document.getElementById('world-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const renderer = new WorldRenderer(worldCanvas, overlayCanvas, store.get().config, () => audio.getMetrics(), store.get().audioOnly);
  if (import.meta.env.DEV) (window as unknown as { __renderer: unknown }).__renderer = renderer; // dev-only test hook
  if (import.meta.env.DEV) (window as unknown as { __audio: unknown }).__audio = audio; // dev-only test hook (v6.0: the storm's shelter)
  renderer.onBuild(() => audio.reserve()); // music enough to play through a scene's build
  renderer.deskSetTheme(store.get().deskTheme); // deskInbox
  renderer.setPouchStrays(store.get().pouchStrays); // spaceDrift: Postcards from the Pouch
  document.documentElement.classList.toggle('audio-only', store.get().audioOnly);
  let rangeSprints = store.get().timer.completedSprints; // endlessRange

  const appRoot = document.getElementById('app') as HTMLElement;
  ui = new DipLoFiUI(appRoot, store, audio, { resumed, lastConfig: fromHash && !resumed ? lastConfig : null });
  const view = ui;
  renderer.setOnCall(store.get().onCall); // a resumed "Staffer on Duty" tasking keeps its laptop on the beach
  if (unreadableLink) {
    view.showToast(`That link could not be read, so it was not followed. ${fromLast ? 'Your last mix is here instead.' : 'Lo-Fi Study is here instead.'}`, 0, { persistent: true });
  }
  initQuestIntro(store); // questIntro: the once-a-day opening screen on 8-Bit Quest
  applySiteFootnote(appRoot); // analytics
  initWakeLock(store, { toast: (m, ms) => view.showToast(m, ms), onResult: trackWakeLock });
  initHelpExtras({ store, audioInfo: () => audio.audioInfo(), glRenderer: () => renderer.glRenderer(), toast: (m, ms) => view.showToast(m, ms) });
  const prevVersion = previousVersion();
  if (prevVersion) trackUpdate(prevVersion, APP_VERSION, true); // analytics: this page is the first of a newer release here
  initAnalytics(store, { fromLink: !!fromHash, audioRunning: () => audio.playing, lateStats: () => audio.takeLateStats(), canvas: worldCanvas, glRenderer: () => renderer.glRenderer() }); // analytics
  const mini = initMiniPlayer(store, view);
  const passport = initPassport(store, view, appRoot, prefs, { fromLink: !!fromHash && !resumed });
  // Encounters seen go in the Passport; one roll per load may arm a very rare one (encounters.ts).
  renderer.onEncounter((id) => { if (store.get().hasEntered && !store.get().audioOnly) passport.encountered(id); });
  renderer.rainCorridorOnTurn(() => { if (store.get().hasEntered && !store.get().audioOnly) passport.endorse('detour'); }); // rainCorridor
  renderer.onWholeStory((w) => { if (store.get().hasEntered && !store.get().audioOnly) passport.endorse(w === 'cloudSea' ? 'weathered' : 'inboxzero'); });
  const rare = rollRare(passport.get().encounters);
  if (rare) renderer.armRare(rare);
  if (__DIPLOFI_TEST__) void import('./support/testPanel').then((m) => m.initTestPanel({ store, renderer, audio, view, passport })); // a review build only
  renderer.deskSetQuiet(store.get().quietHours.active); // deskInbox: no courier visit in Quiet hours
  renderer.fsSetQuiet(store.get().quietHours.active); // farStation
  renderer.fsOnShadow((sec) => audio.fsShadow(sec)); // farStation: the music darkens while the shadow passes
  renderer.bpOnStorm((sec) => audio.bpStorm(sec)); // borderPost: the dust storm's wind, heard from inside the booth
  // farStation, borderPost: the first arrival stamps the Passport and says where you are (once, ever)
  const fsArrive = (): void => {
    const s = store.get();
    if (s.hasEntered && !s.audioOnly && s.config.world === 'farStation' && passport.endorse('farstation')) view.showToast('Embassy Far Station. Outer Rim. No POVs.', 6000);
    if (s.hasEntered && !s.audioOnly && s.config.world === 'borderPost' && passport.endorse('borderpost')) view.showToast('Welcome to The Border. Please have your papers ready.', 6000); // borderPost
  };
  fsArrive();
  store.subscribe((_s, changed) => { if (changed.has('config.world') || changed.has('hasEntered') || changed.has('audioOnly')) fsArrive(); });

  // ---- Hardware media keys / lock-screen controls ---------------------------
  const nowPlaying = initNowPlaying({
    play: () => { if (!store.get().isPlaying) void view.togglePlayback(); },
    pause: () => { if (store.get().isPlaying) void view.togglePlayback(); },
    next: () => view.stepStation(1),
    previous: () => view.stepStation(-1),
  });
  const describeStation = (): void => {
    const g = GENRES[store.get().config.genre];
    nowPlaying.describe(g.name, `DipLoFi · ${g.postTitle}`, store.get().config.seed);
  };
  describeStation();
  if (import.meta.env.DEV) (window as unknown as { __nowPlaying?: unknown }).__nowPlaying = nowPlaying;

  // ---- Store → engines -----------------------------------------------------
  let rcSprints = store.get().timer.completedSprints; // rainCorridor
  let pfSprints = store.get().timer.completedSprints; // pixelForest
  renderer.pfOnEncounter((line) => { if (store.get().isPlaying && !document.hidden) store.updateUI({ dispatchLine: line }); }); // pfEncounter
  renderer.poolOnEncounter((line) => { if (store.get().isPlaying && !document.hidden) store.updateUI({ dispatchLine: line }); }); // poolside
  renderer.bpOnEncounter((line) => { if (store.get().isPlaying && !document.hidden) store.updateUI({ dispatchLine: line }); }); // borderPost
  renderer.evOnEncounter((line) => { if (store.get().isPlaying && !document.hidden) store.updateUI({ dispatchLine: line }); }); // sceneEvents
  renderer.rangeOnEncounter((line) => { if (store.get().isPlaying && !document.hidden) store.updateUI({ dispatchLine: line }); }); // rangeSky
  renderer.neonOnEncounter((line) => { if (store.get().isPlaying && !document.hidden) store.updateUI({ dispatchLine: line }); }); // neonCity
  renderer.sdOnEncounter((line) => { if (store.get().isPlaying && !document.hidden) store.updateUI({ dispatchLine: line }); }); // spaceDrift
  let cloudSeaSprints = store.get().timer.completedSprints; // cloudSea
  let dfSprints = store.get().timer.completedSprints; // deepField
  let poSprints = store.get().timer.completedSprints; // packout
  // deepField: the first landmark of each kind filed under a code gets one quiet whisper line, nothing more
  onFieldLogFiled((e) => { if (e.announce && store.get().config.seed === e.code) store.updateUI({ dispatchLine: fieldLogWhisper(e) }); }); // deepField
  store.subscribe((state) => setFieldLogWatch(state.hasEntered)); // deepField: nothing is filed behind the welcome screen
  let ntSprints = store.get().timer.completedSprints; // nightTrain
  let vwSprints = store.get().timer.completedSprints; // visaWindow
  renderer.vwDesk.onButton = (line) => view.showToast(line, 5200); // visaWindow: the red button is for decoration, and says so
  let resSprints = store.get().timer.completedSprints; // residence
  let dkSprints = store.get().timer.completedSprints; // deskInbox
  store.subscribe((state, changed) => {
    if (changed.has('config')) {
      if (changed.has('config.world') || changed.has('config.lowPower')) audio.brace(); // a world's program may be built next
      audio.updateConfig(state.config);
      renderer.updateConfig(state.config);
      if (changed.has('config.genre') || changed.has('config.seed')) describeStation();
    }
    if (changed.has('onCall')) renderer.setOnCall(state.onCall);
    if (changed.has('audioOnly')) {
      if (!state.audioOnly) audio.brace(); // the world's program is built next
      renderer.setAudioOnly(state.audioOnly);
      document.documentElement.classList.toggle('audio-only', state.audioOnly);
    }
    if (changed.has('quietHours')) renderer.setRainCorridorQuiet(state.quietHours.active); // rainCorridor
    if (changed.has('quietHours')) renderer.deskSetQuiet(state.quietHours.active); // deskInbox
    if (changed.has('quietHours')) renderer.fsSetQuiet(state.quietHours.active); // farStation
    if (changed.has('isPlaying') || changed.has('muted')) renderer.setRainCorridorPlaying(state.isPlaying && !state.muted); // rainCorridor
    if (changed.has('isPlaying') || changed.has('muted')) renderer.deskSetPlaying(state.isPlaying && !state.muted); // deskInbox
    if (changed.has('deskTheme')) renderer.deskSetTheme(state.deskTheme); // deskInbox: light / dark screen
    if (changed.has('pouchStrays')) renderer.setPouchStrays(state.pouchStrays); // spaceDrift
    // A duck eases down and back up (about 0.6 s); every other change is immediate.
    if (changed.has('volume') || changed.has('muted') || changed.has('ducked')) audio.setVolume(level(state), state.muted, changed.has('ducked') ? 0.2 : undefined);
    if (changed.has('isPlaying')) {
      nowPlaying.setPlaying(state.isPlaying);
    }
    if (changed.has('timer')) {
      const t = state.timer;
      const total = t.focusMinutes * 60;
      const focusRunning = t.running && t.mode === 'focus';
      renderer.setSprintProgress(focusRunning ? 1 - t.remainingSeconds / total : null);
      if (t.completedSprints > rcSprints) renderer.rainCorridorSprintDone(); // rainCorridor
      rcSprints = t.completedSprints; // rainCorridor
      if (t.completedSprints > pfSprints) renderer.pfSprintDone(); pfSprints = t.completedSprints; // pixelForest
      renderer.pfSetBreak(t.running && t.mode === 'break'); // pixelForest
      renderer.fsSetBreak(t.running && t.mode === 'break'); // farStation
      renderer.fsTimer(t); // farStation: the notice board
      if (t.completedSprints > cloudSeaSprints) renderer.cloudSeaSprintDone(); // cloudSea
      cloudSeaSprints = t.completedSprints; // cloudSea
      if (t.completedSprints > ntSprints) renderer.ntSprintDone(); // nightTrain
      ntSprints = t.completedSprints; // nightTrain
      if (t.completedSprints > vwSprints) renderer.vwSprintDone(); vwSprints = t.completedSprints; // visaWindow
      renderer.ntBreak(t.running && t.mode === 'break' ? t.endsAt : null); // nightTrain
      audio.setSprintEndTime(focusRunning && t.handoverNote ? t.endsAt : null);
      if (t.completedSprints > rangeSprints) renderer.rangeSprintDone(); // endlessRange
      rangeSprints = t.completedSprints; // endlessRange
      if (t.completedSprints > dfSprints) renderer.dfSprintDone(); dfSprints = t.completedSprints; // deepField
      if (t.completedSprints > resSprints) renderer.resSprintDone(); resSprints = t.completedSprints; // residence
      if (t.completedSprints > dkSprints) renderer.deskSprintDone(); dkSprints = t.completedSprints; // deskInbox
      if (t.completedSprints > poSprints) renderer.poSprintDone(); // packout
      if (t.completedSprints > poSprints) renderer.postcardSprintDone(); // the classic postcards (uses packout's count)
      if (t.completedSprints > poSprints) renderer.poolSprintDone(); // poolside (uses packout's count)
      if (t.completedSprints > poSprints) renderer.fsSprintDone(); // farStation (uses packout's count)
      poSprints = t.completedSprints; // packout
    }
  });

  // A fresh line every so often, so the whisper never becomes wallpaper.
  window.setInterval(() => {
    const s = store.get();
    if (s.isPlaying && !document.hidden) store.updateUI({ dispatchLine: pickDispatch({ genre: s.config.genre, config: s.config, sprint: store.sprinting() }) });
  }, 95_000);

  // ---- Keyboard --------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName;
    const typing = tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && (target as HTMLInputElement).type !== 'range');
    // The guide ("How it works") is a modal: behind it the player's shortcuts wait. Esc and ? close it;
    // every other key belongs to the guide (arrows and Space scroll it, Tab stays inside it).
    if (store.get().shortcutsOpen) {
      if (e.key === 'Escape' || e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        store.updateUI({ shortcutsOpen: false });
      }
      return;
    }
    // v6.0: the quick switcher, on / or Cmd/Ctrl+K (its own keys never reach here while it is open)
    if (!typing && ((e.key === '/' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) || ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k'))) {
      e.preventDefault();
      view.palette.open();
      return;
    }
    // Ctrl/Cmd+Z is Undo here too, outside text fields (where it belongs to the field).
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      view.undo();
      return;
    }
    // A key a control has already used (arrows inside a list, for one) is not a shortcut as well.
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;

    const state = store.get();
    if (e.key === 'Escape') {
      // The ladder: palette, guide, small prompts, text field, menu, stations, settings, hidden controls.
      if (view.palette.isOpen) { view.palette.close(); return; }
      if (view.dismissTransient()) return;
      else if (renderer.deskDismissCourier()) return; // the courier on the Inbox Desk goes on his way
      else if (renderer.pfDismissNote()) return; // 8-Bit Woods: the message in a bottle closes
      else if (typing) target?.blur();
      else if (state.menuOpen) store.updateUI({ menuOpen: false });
      else if (state.stationsOpen) store.updateUI({ stationsOpen: false });
      else if (state.drawerOpen) store.updateUI({ drawerOpen: false });
      else if (mini.isDocked) mini.close(); // "Return to post (Esc)", as its button says
      else if (state.zenMode) store.updateUI({ zenMode: false });
      return;
    }
    if (typing) return;
    // Space/Enter on a focused control should press that control, not also toggle playback.
    const onControl = tag === 'BUTTON' || tag === 'A' || tag === 'INPUT';
    const key = e.key.toLowerCase();

    if (e.code === 'Space') {
      if (onControl && tag !== 'INPUT') return;
      e.preventDefault();
      void view.togglePlayback();
    } else if (key === 'm') {
      store.updateUI({ muted: !state.muted });
      view.showToast(!state.muted ? 'Muted. The delegation has stepped out.' : 'Sound restored. Relations normalized.');
    } else if (key === 'd') {
      if (state.hasEntered) view.toggleDuck(); // nothing plays on the landing screen to duck
    } else if (key === 'r') {
      view.randomDispatch();
    } else if (key === 'z') {
      view.undo();
    } else if (key === 'n') {
      if (state.hasEntered) view.newVariation();
    } else if (key === 't') {
      if (state.hasEntered) view.toggleTimer();
    } else if (key === 'h') {
      if (state.hasEntered) {
        if (state.zenMode) store.updateUI({ zenMode: false });
        else store.updateUI({ zenMode: true, drawerOpen: false, stationsOpen: false, menuOpen: false });
      }
    } else if (key === 'c') {
      if (state.hasEntered) view.toggleDrawer();
    } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      store.updateUI({ shortcutsOpen: !state.shortcutsOpen, menuOpen: false });
    } else if (e.key === '[' || e.key === ']') {
      view.stepStation(e.key === ']' ? 1 : -1);
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && tag !== 'INPUT' && state.hasEntered) {
      // (On the landing screen the arrows scroll the page, as on any page.)
      e.preventDefault();
      const volume = Math.max(0, Math.min(1, state.volume + (e.key === 'ArrowUp' ? 0.05 : -0.05)));
      // Up unmutes (the listener wants sound); down only lowers the level and never brings sound back.
      // Either one also ends a duck: the listener has set the level they want.
      store.updateUI(e.key === 'ArrowUp' ? { volume, muted: false, ducked: false } : { volume, ducked: false });
    } else if (tag !== 'INPUT' && (/^[0-9]$/.test(e.key) || (e.shiftKey && /^Digit[0-9]$/.test(e.code)))) {
      // 1–0 are stations 1–10; Shift+1, Shift+2 … carry on from station 11. (On layouts where a digit
      // already needs Shift, e.key is the digit itself and it stays a plain 1–10.)
      const plain = /^[0-9]$/.test(e.key);
      const digit = plain ? e.key : e.code.slice(5);
      const genre = GENRE_ORDER[(digit === '0' ? 9 : Number(digit) - 1) + (plain ? 0 : 10)];
      if (genre) setVia('keyboard'); // analytics
      if (genre) view.selectStation(genre);
    }
  });

  // A pasted or navigated-to link replaces the mix but never the listener's own hardware choice.
  window.addEventListener('hashchange', () => {
    const decoded = decodeConfigFromHash(window.location.hash);
    if (decoded) setVia('link'); // analytics
    if (decoded) {
      // loadMix's answer is whether Quiet hours ended, not whether the link worked: a good link is always followed
      if (store.loadMix({ ...decoded, lowPower: store.get().config.lowPower }, false)) view.showToast('Link followed. Quiet hours cancelled: the new mix plays at its own levels.', 4200);
    } else if (window.location.hash.startsWith('#v=')) view.showToast('That link could not be read, so it was not followed. The mix has not changed.', 0, { persistent: true });
  });

  // Offline: after the first visit the app works offline while always checking sw.js fresh.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      const hadController = !!navigator.serviceWorker.controller;
      const thisScript = import.meta.url;
      const RELOADED_KEY = 'diplofi:reloaded-from';
      let handled = false;
      // The page is fetched network-first, so it is normally the current release already. It is
      // stale only when it came from the offline copy while a newer release was waiting (a slow or
      // dropped connection). The test: once a new worker has taken over, the old cache is gone,
      // so a stale page's own script is in no cache at all.
      const refreshIfStale = (): void => {
        if (handled || !hadController || !('caches' in window)) return;
        caches.match(thisScript, { ignoreVary: true }).then(
          (hit) => {
            if (hit || handled) return;
            handled = true;
            let alreadyTried = false;
            try {
              alreadyTried = window.sessionStorage.getItem(RELOADED_KEY) === thisScript;
              window.sessionStorage.setItem(RELOADED_KEY, thisScript);
            } catch {
              /* storage blocked */
            }
            if (alreadyTried) return; // never reload twice for the same script: no loops
            if (!store.get().isPlaying) window.location.reload();
            else view.showToast('DipLoFi has been updated. New instructions from headquarters: refresh when ready.', 6000);
          },
          () => undefined
        );
      };
      // A worker that has just taken over is still clearing out the previous release's cache;
      // the answer is only meaningful once it reports "activated".
      const checkOnceActive = (): void => {
        const worker = navigator.serviceWorker.controller;
        if (!worker || worker.state === 'activated') return refreshIfStale();
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated') refreshIfStale();
        });
      };
      let restarting = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (restarting) window.location.reload(); // "restart now": the listener asked for the new version
        else checkOnceActive();
      });
      // v5 WO-0.1: a new release that has installed waits (sw.js). Before anything has played on this page (it was
      // just opened, so it is the new release already: the page is fetched network-first) it takes over at once.
      // Later it never cuts in: the listener hears that it applies next time, and while paused may restart now.
      let offered = false;
      const onWaiting = (w: ServiceWorker): void => {
        const s = store.get();
        if (!s.hasEntered && !s.isPlaying) {
          w.postMessage('diplofi:skip-waiting');
          return;
        }
        const restart = (): void => {
          restarting = true;
          w.postMessage('diplofi:skip-waiting');
        };
        setUpdateReady(restart);
        if (offered) return;
        offered = true;
        trackUpdate(APP_VERSION, 'unknown', false); // analytics: a newer release is waiting
        view.showToast('Update ready. It applies the next time you open DipLoFi.', 7000, s.isPlaying ? {} : { action: { label: 'Restart now', run: restart } });
      };
      const watchUpdates = (reg: ServiceWorkerRegistration): void => {
        if (reg.waiting && navigator.serviceWorker.controller) onWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          w?.addEventListener('statechange', () => {
            if (w.state === 'installed' && navigator.serviceWorker.controller) onWaiting(w);
          });
        });
      };
      // After a minute on the page, when the browser is idle: let the worker cache the scenes not
      // visited yet, so they work offline next time. Never in Audio only (no scene fetches at all)
      // or when the connection asks to save data.
      window.setTimeout(() => {
        const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1));
        idle(() => {
          const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
          if (store.get().audioOnly || conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '')) return;
          navigator.serviceWorker.controller?.postMessage('diplofi:prefetch');
        }, { timeout: 20000 });
      }, 60000);
      // BASE_URL is where the built files live; __DIPLOFI_PAGE__ is set only when the page's own address is not that folder.
      const opts: RegistrationOptions = __DIPLOFI_PAGE__
        ? { scope: __DIPLOFI_PAGE__, updateViaCache: 'none' }
        : { updateViaCache: 'none' };
      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`, opts)
        .then((reg) => {
          watchUpdates(reg);
          return reg.update().catch(() => undefined); // offline, most likely: not worth a report
        })
        .catch(() => trackError('E_SW_UPDATE', 'sw')) // analytics: registration itself failed
        // A new worker can take over before this page has finished loading, in which case the
        // event above was missed: look once more after the update check.
        .then(checkOnceActive);
    });
  }
}

bootstrap();
