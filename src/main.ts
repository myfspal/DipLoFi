import './styles/index.css';
import { DipLoFiAudioEngine } from './audio/engine';
import {
  createDefaultConfig,
  decodeConfigFromHash,
  GENRE_ORDER,
  GENRES,
  Store,
} from './state';
import { DipLoFiUI } from './ui/components';
import { WorldRenderer } from './visuals/renderer';

function bootstrap(): void {
  const fromHash = decodeConfigFromHash(window.location.hash);
  const initialConfig = fromHash ?? createDefaultConfig('lofi');

  const store = new Store(initialConfig);

  const audio = new DipLoFiAudioEngine(initialConfig, (chordLabel) => {
    store.updateUI({ currentChordLabel: chordLabel });
  });

  const worldCanvas = document.getElementById('world-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const renderer = new WorldRenderer(worldCanvas, overlayCanvas, initialConfig, () => audio.getMetrics());

  const appRoot = document.getElementById('app') as HTMLElement;
  const ui = new DipLoFiUI(appRoot, store, audio);

  // Sync audio & visual engines cleanly on store changes
  store.subscribe((state, changed) => {
    if (changed.has('config')) {
      audio.updateConfig(state.config);
      renderer.updateConfig(state.config);
    }
    if (changed.has('volume') || changed.has('muted')) {
      audio.setVolume(state.volume, state.muted);
    }
  });

  // Global Keyboard Shortcuts (respecting active text inputs)
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const state = store.get();

    if (e.code === 'Space') {
      e.preventDefault();
      ui.togglePlayback();
    } else if (e.key === 'm' || e.key === 'M') {
      store.updateUI({ muted: !state.muted });
      ui.showToast(!state.muted ? 'Audio muted' : 'Audio restored');
    } else if (e.key === 'r' || e.key === 'R') {
      store.randomizeAll();
      if (!state.hasEntered) {
        ui.enterAndPlay();
      }
      ui.showToast(`Random Dispatch: ${GENRES[store.get().config.genre].name}`);
    } else if (e.key === 'h' || e.key === 'H') {
      if (state.hasEntered) {
        store.updateUI({ zenMode: !state.zenMode });
      }
    } else if (e.key === 'c' || e.key === 'C') {
      if (state.hasEntered) {
        store.updateUI({ drawerOpen: !state.drawerOpen, zenMode: false });
      }
    } else if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      store.updateUI({ shortcutsOpen: !state.shortcutsOpen });
    } else if (e.key === 'Escape') {
      if (state.shortcutsOpen) store.updateUI({ shortcutsOpen: false });
      else if (state.drawerOpen) store.updateUI({ drawerOpen: false });
      else if (state.zenMode) store.updateUI({ zenMode: false });
    } else if (/^[1-6]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      const genre = GENRE_ORDER[idx];
      if (genre) {
        store.selectGenre(genre);
        ui.showToast(`${GENRES[genre].name} — ${GENRES[genre].postTitle}`);
      }
    }
  });

  // Support browser back/forward or pasted hash changes
  window.addEventListener('hashchange', () => {
    const decoded = decodeConfigFromHash(window.location.hash);
    if (decoded) {
      store.updateConfig(decoded, false);
    }
  });
}

bootstrap();
