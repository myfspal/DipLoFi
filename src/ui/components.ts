import { DipLoFiAudioEngine } from '../audio/engine';
import { generateDiplomaticSeed } from '../audio/prng';
import {
  AppState,
  DRUM_PATTERNS,
  DrumPatternId,
  DrawerTab,
  encodeConfigToHash,
  GENRE_ORDER,
  GENRES,
  GenreId,
  Store,
  TimeOfDayId,
  WeatherId,
  WORLD_ORDER,
  WORLDS,
  WorldId,
} from '../state';
import { ICONS } from './icons';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class DipLoFiUI {
  private root: HTMLElement;
  private store: Store;
  private audio: DipLoFiAudioEngine;
  private toastTimeout: number | null = null;
  private timerInterval: number | null = null;

  constructor(root: HTMLElement, store: Store, audio: DipLoFiAudioEngine) {
    this.root = root;
    this.store = store;
    this.audio = audio;

    this.mountSkeleton();
    this.bindEvents();
    this.sync(this.store.get());

    this.store.subscribe((state) => this.sync(state));
    this.timerInterval = window.setInterval(() => this.tickTimer(), 1000);
  }

  private mountSkeleton(): void {
    const landingGenres = GENRE_ORDER.map((id) => {
      const g = GENRES[id];
      return `
        <button type="button" class="genre-tile" id="landing-genre-${id}" data-genre="${id}">
          <span class="genre-tile-name">${g.name}</span>
          <span class="genre-tile-post">${g.postTitle}</span>
        </button>
      `;
    }).join('');

    const dockGenres = GENRE_ORDER.map((id) => {
      const g = GENRES[id];
      return `<button type="button" class="genre-chip" id="dock-genre-${id}" data-genre="${id}" title="${g.name} — ${g.postTitle}">${g.shortName}</button>`;
    }).join('');

    const drawerGenres = GENRE_ORDER.map((id) => {
      const g = GENRES[id];
      return `
        <button type="button" class="choice-btn" id="drawer-genre-${id}" data-genre="${id}">
          <strong>${g.name}</strong>
          <span class="choice-sub">${g.postTitle}</span>
        </button>
      `;
    }).join('');

    const drumOptions = (Object.keys(DRUM_PATTERNS) as DrumPatternId[])
      .map((id) => `<option value="${id}">${DRUM_PATTERNS[id]}</option>`)
      .join('');

    const worldChoices = WORLD_ORDER.map((id) => {
      const w = WORLDS[id];
      return `
        <button type="button" class="choice-btn" id="world-${id}" data-world="${id}">
          <strong>${w.name}</strong>
          <span class="choice-sub">${w.subtitle}</span>
        </button>
      `;
    }).join('');

    const todChoices: Array<{ id: TimeOfDayId; label: string }> = [
      { id: 'dawn', label: 'Dawn' },
      { id: 'golden', label: 'Golden' },
      { id: 'twilight', label: 'Twilight' },
      { id: 'midnight', label: 'Midnight' },
    ];

    const weatherChoices: Array<{ id: WeatherId; label: string }> = [
      { id: 'clear', label: 'Clear' },
      { id: 'rain', label: 'Rain' },
      { id: 'mist', label: 'Mist' },
      { id: 'starlight', label: 'Starlight' },
    ];

    this.root.innerHTML = `
      <!-- INSTANT-PLAY LANDING OVERLAY -->
      <main class="landing-overlay" id="landing-overlay">
        <section class="landing-card" aria-label="DipLoFi Radio Entry">
          <div class="brand-mark">${ICONS.globe}<span>Embassy Focus Frequency</span></div>
          <h1 class="landing-title">DipLoFi</h1>
          <p class="landing-subtitle" id="landing-subtitle">
            Choose-your-own-adventure procedural music for work, study, and cable drafting.
            Zero streaming, zero ads — generated live in your browser.
          </p>
          <div class="landing-genre-grid" role="group" aria-label="Choose starting station">
            ${landingGenres}
          </div>
          <div class="landing-actions">
            <button type="button" class="btn-primary" id="btn-tune-in">
              ${ICONS.play}<span>Tune In</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-landing-random">
              ${ICONS.shuffle}<span>Random Dispatch</span>
            </button>
          </div>
          <div class="landing-footnote">
            <span>0 KB/s streamed</span>
            <span>·</span>
            <span>100% Procedural Web Audio &amp; WebGL</span>
            <span>·</span>
            <span>Works offline &amp; in background tabs</span>
          </div>
        </section>
      </main>

      <!-- ACTIVE WORKSPACE HUD -->
      <div class="workspace-hud" id="workspace-hud">
        <header class="hud-top hud-hideable">
          <div class="station-badge glass">
            <div class="station-globe">${ICONS.globe}</div>
            <div class="station-info">
              <div class="station-title-row">
                <span class="station-brand">DipLoFi</span>
                <span class="station-post" id="hud-station-post">Lo-Fi Study · The Chancellery Desk</span>
              </div>
              <div class="station-meta-row">
                <span class="chord-readout" id="chord-readout">—</span>
                <span>·</span>
                <span id="hud-bpm-readout">78 BPM</span>
                <span>·</span>
                <span>0 KB/s streamed</span>
              </div>
            </div>
          </div>

          <div class="hud-top-actions">
            <button type="button" class="hud-pill glass hud-pill-mono" id="btn-share-code" title="Copy shareable link for this exact mix &amp; backdrop">
              ${ICONS.share}<span id="hud-seed-label">GENEVA-4821</span>
            </button>
            <button type="button" class="hud-pill glass" id="btn-timer-pill" title="Open Drafting Sprint Timer">
              ${ICONS.timer}<span id="hud-timer-label">Sprint</span>
            </button>
            <button type="button" class="hud-icon-btn glass" id="btn-zen-mode" title="Zen Mode — Hide UI (H)" aria-label="Toggle Zen Mode">
              ${ICONS.eyeOff}
            </button>
            <button type="button" class="hud-icon-btn glass" id="btn-shortcuts" title="Keyboard Shortcuts (?)" aria-label="Keyboard Shortcuts">
              ${ICONS.keyboard}
            </button>
          </div>
        </header>

        <button type="button" class="zen-restore-btn glass" id="btn-zen-restore">
          ${ICONS.eyeOff}<span>Show Controls (H)</span>
        </button>

        <!-- RIGHT-HAND COLLAPSIBLE BRIEFING DRAWER -->
        <aside class="drawer hud-hideable" id="briefing-drawer" aria-label="Customize Mix and Backdrop">
          <div class="drawer-header">
            <div class="drawer-tabs" role="tablist">
              <button type="button" class="drawer-tab" role="tab" id="tab-sound" data-tab="sound">Sound</button>
              <button type="button" class="drawer-tab" role="tab" id="tab-backdrop" data-tab="backdrop">Backdrop</button>
              <button type="button" class="drawer-tab" role="tab" id="tab-timer" data-tab="timer">Sprint</button>
            </div>
            <button type="button" class="hud-icon-btn" id="btn-close-drawer" aria-label="Close drawer">
              ${ICONS.close}
            </button>
          </div>

          <div class="drawer-body">
            <!-- TAB 1: SOUND CUSTOMIZATION -->
            <div id="panel-sound" class="control-section">
              <div class="control-section">
                <h2 class="section-heading">Station / Genre</h2>
                <div class="option-grid-2">${drawerGenres}</div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Cable Code (Shareable Seed)</h2>
                <div class="seed-row">
                  <input type="text" class="seed-input" id="input-seed" maxlength="24" aria-label="Cable code seed" />
                  <button type="button" class="small-action-btn" id="btn-apply-seed">Go</button>
                  <button type="button" class="small-action-btn" id="btn-new-seed">New</button>
                </div>
                <button type="button" class="small-action-btn" id="btn-copy-link">
                  Copy Shareable Vibe Link
                </button>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Musical Character &amp; Layers</h2>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Hypnotic Vocals <span class="slider-label-sub">formant chops</span></span>
                    <span class="slider-val" id="val-vocals">0%</span>
                  </div>
                  <input type="range" id="slider-vocals" min="0" max="100" step="1" />
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Melody &amp; Motifs</span>
                    <span class="slider-val" id="val-melody">0%</span>
                  </div>
                  <input type="range" id="slider-melody" min="0" max="100" step="1" />
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Video Game / Chiptune <span class="slider-label-sub">8-bit nostalgia</span></span>
                    <span class="slider-val" id="val-chiptune">0%</span>
                  </div>
                  <input type="range" id="slider-chiptune" min="0" max="100" step="1" />
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Drum Groove</span>
                    <span class="slider-val" id="val-drums">0%</span>
                  </div>
                  <input type="range" id="slider-drums" min="0" max="100" step="1" />
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Drum Beat Pattern</span>
                  </div>
                  <select class="styled-select" id="select-drum-pattern" aria-label="Drum beat pattern">
                    ${drumOptions}
                  </select>
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Rain &amp; Atmosphere</span>
                    <span class="slider-val" id="val-rain">0%</span>
                  </div>
                  <input type="range" id="slider-rain" min="0" max="100" step="1" />
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Vinyl Grain &amp; Grit</span>
                    <span class="slider-val" id="val-vinyl">0%</span>
                  </div>
                  <input type="range" id="slider-vinyl" min="0" max="100" step="1" />
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Tone Brightness <span class="slider-label-sub">cozy ↔ crisp</span></span>
                    <span class="slider-val" id="val-warmth">0%</span>
                  </div>
                  <input type="range" id="slider-warmth" min="0" max="100" step="1" />
                </div>

                <div class="slider-row">
                  <div class="slider-label-row">
                    <span>Tempo</span>
                    <span class="slider-val" id="val-bpm">78 BPM</span>
                  </div>
                  <input type="range" id="slider-bpm" min="56" max="132" step="1" />
                </div>
              </div>
            </div>

            <!-- TAB 2: BACKDROP CUSTOMIZATION -->
            <div id="panel-backdrop" class="control-section" hidden>
              <div class="control-section">
                <h2 class="section-heading">Procedural World</h2>
                <div class="option-grid-2">${worldChoices}</div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Time of Day / Palette</h2>
                <div class="option-grid-4">
                  ${todChoices
                    .map(
                      (c) =>
                        `<button type="button" class="choice-btn is-centered" id="tod-${c.id}" data-tod="${c.id}">${c.label}</button>`
                    )
                    .join('')}
                </div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Atmospheric Weather</h2>
                <div class="option-grid-4">
                  ${weatherChoices
                    .map(
                      (c) =>
                        `<button type="button" class="choice-btn is-centered" id="weather-${c.id}" data-weather="${c.id}">${c.label}</button>`
                    )
                    .join('')}
                </div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Display &amp; Hardware</h2>

                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title">Retro CRT Scanlines</span>
                    <span class="toggle-desc">Subtle phosphor texture &amp; vignette</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-crt" role="switch" aria-checked="false"></button>
                </div>

                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title">Embassy Laptop Saver</span>
                    <span class="toggle-desc">Low-power 20 FPS mode to keep fans silent</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-lowpower" role="switch" aria-checked="false"></button>
                </div>
              </div>
            </div>

            <!-- TAB 3: POMODORO DRAFTING SPRINT TIMER -->
            <div id="panel-timer" class="control-section" hidden>
              <div class="timer-card">
                <div class="timer-mode-label" id="timer-mode-label">Cable Drafting Sprint</div>
                <div class="timer-clock" id="timer-clock">25:00</div>
                <div class="timer-controls">
                  <button type="button" class="btn-primary" id="btn-timer-toggle" style="padding: 9px 20px; font-size: 0.84rem;">
                    Start Sprint
                  </button>
                  <button type="button" class="small-action-btn" id="btn-timer-reset" title="Reset timer">
                    ${ICONS.reset}
                  </button>
                  <button type="button" class="small-action-btn" id="btn-timer-switch">
                    Switch Mode
                  </button>
                </div>
                <div class="sprint-counter" id="sprint-count">Completed sprints today: 0</div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Sprint Cadence</h2>
                <div class="option-grid-2">
                  <button type="button" class="choice-btn is-centered" data-cadence="25-5">
                    <strong>25 / 5 min</strong>
                    <span class="choice-sub">Classic Dispatch</span>
                  </button>
                  <button type="button" class="choice-btn is-centered" data-cadence="50-10">
                    <strong>50 / 10 min</strong>
                    <span class="choice-sub">Deep Briefing</span>
                  </button>
                  <button type="button" class="choice-btn is-centered" data-cadence="15-3">
                    <strong>15 / 3 min</strong>
                    <span class="choice-sub">Quick Cable</span>
                  </button>
                  <button type="button" class="choice-btn is-centered" data-cadence="90-15">
                    <strong>90 / 15 min</strong>
                    <span class="choice-sub">Summit Session</span>
                  </button>
                </div>
                <button type="button" class="small-action-btn" id="btn-timer-chime">
                  Preview Soft Transition Chime
                </button>
              </div>
            </div>
          </div>
        </aside>

        <!-- BOTTOM FLOATING CONTROL DOCK -->
        <nav class="dock-wrapper hud-hideable" aria-label="Playback Controls">
          <div class="dispatch-whisper" id="dispatch-whisper"></div>
          <div class="control-dock glass" id="control-dock">
            <div class="dock-left">
              <button type="button" class="play-btn" id="btn-play-pause" title="Play / Pause (Space)" aria-label="Play or Pause">
                ${ICONS.play}
              </button>
              <button type="button" class="hud-icon-btn" id="btn-dock-random" title="Random Dispatch (R)" aria-label="Randomize vibe">
                ${ICONS.shuffle}
              </button>
            </div>

            <div class="dock-center" role="group" aria-label="Quick station switch">
              ${dockGenres}
            </div>

            <div class="dock-right">
              <div class="volume-wrap">
                <button type="button" class="hud-icon-btn" id="btn-mute" title="Mute (M)" aria-label="Toggle mute">
                  ${ICONS.volume}
                </button>
                <input type="range" class="volume-slider" id="slider-volume" min="0" max="100" step="1" aria-label="Master volume" />
              </div>
              <button type="button" class="dock-customize-btn" id="btn-customize" aria-expanded="false">
                ${ICONS.sliders}<span>Customize</span>
              </button>
            </div>
          </div>
        </nav>
      </div>

      <!-- KEYBOARD SHORTCUTS MODAL -->
      <div class="modal-backdrop" id="shortcuts-modal" role="dialog" aria-modal="true" aria-label="Keyboard Shortcuts">
        <div class="modal-card glass">
          <div class="modal-head">
            <h2 class="modal-title">Diplomatic Shortcuts</h2>
            <button type="button" class="hud-icon-btn" id="btn-close-shortcuts" aria-label="Close shortcuts">
              ${ICONS.close}
            </button>
          </div>
          <div class="shortcut-list">
            <div class="shortcut-row"><span>Play / Pause audio</span><kbd>Space</kbd></div>
            <div class="shortcut-row"><span>Instant Mute (Boss Key)</span><kbd>M</kbd></div>
            <div class="shortcut-row"><span>Random Dispatch (new vibe)</span><kbd>R</kbd></div>
            <div class="shortcut-row"><span>Zen Mode (hide / show UI)</span><kbd>H</kbd></div>
            <div class="shortcut-row"><span>Open Customize Drawer</span><kbd>C</kbd></div>
            <div class="shortcut-row"><span>Switch Station 1 – 6</span><kbd>1 – 6</kbd></div>
            <div class="shortcut-row"><span>Toggle Shortcuts Help</span><kbd>?</kbd></div>
          </div>
        </div>
      </div>

      <!-- TOAST NOTIFICATION -->
      <div class="toast glass" id="toast" role="status" aria-live="polite"></div>
    `;
  }

  private bindEvents(): void {
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

    // Landing entry buttons
    $('btn-tune-in').addEventListener('click', () => this.enterAndPlay());
    $('btn-landing-random').addEventListener('click', () => {
      this.store.randomizeAll();
      this.enterAndPlay();
      this.showToast('New random dispatch tuned in');
    });

    // Genre selection (landing, dock, drawer)
    this.root.querySelectorAll<HTMLButtonElement>('[data-genre]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const genre = btn.dataset.genre as GenreId;
        this.store.selectGenre(genre);
        const state = this.store.get();
        if (state.hasEntered) {
          this.showToast(`${GENRES[genre].name} — ${GENRES[genre].postTitle}`);
        }
      });
    });

    // Playback & quick dock controls
    $('btn-play-pause').addEventListener('click', () => this.togglePlayback());
    $('btn-dock-random').addEventListener('click', () => {
      this.store.randomizeAll();
      if (!this.store.get().isPlaying) {
        this.togglePlayback();
      }
      this.showToast(`Random Dispatch: ${GENRES[this.store.get().config.genre].name}`);
    });

    $('btn-mute').addEventListener('click', () => {
      const s = this.store.get();
      this.store.updateUI({ muted: !s.muted });
    });

    $('slider-volume').addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value) / 100;
      this.store.updateUI({ volume: val, muted: val === 0 });
    });

    $('btn-customize').addEventListener('click', () => {
      const s = this.store.get();
      this.store.updateUI({ drawerOpen: !s.drawerOpen });
    });

    $('btn-close-drawer').addEventListener('click', () => {
      this.store.updateUI({ drawerOpen: false });
    });

    // Drawer tabs
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.updateUI({ drawerTab: btn.dataset.tab as DrawerTab });
        const body = this.root.querySelector<HTMLElement>('.drawer-body');
        if (body) body.scrollTop = 0;
      });
    });

    // Top bar pills
    $('btn-share-code').addEventListener('click', () => this.copyShareUrl());
    $('btn-copy-link').addEventListener('click', () => this.copyShareUrl());

    $('btn-timer-pill').addEventListener('click', () => {
      const s = this.store.get();
      this.store.updateUI({
        drawerOpen: !(s.drawerOpen && s.drawerTab === 'timer'),
        drawerTab: 'timer',
      });
    });

    $('btn-zen-mode').addEventListener('click', () => this.store.updateUI({ zenMode: true }));
    $('btn-zen-restore').addEventListener('click', () => this.store.updateUI({ zenMode: false }));

    $('btn-shortcuts').addEventListener('click', () => this.store.updateUI({ shortcutsOpen: true }));
    $('btn-close-shortcuts').addEventListener('click', () => this.store.updateUI({ shortcutsOpen: false }));
    $('shortcuts-modal').addEventListener('click', (e) => {
      if (e.target === $('shortcuts-modal')) {
        this.store.updateUI({ shortcutsOpen: false });
      }
    });

    // Seed / Cable Code controls
    const applySeed = () => {
      const raw = ($('input-seed') as HTMLInputElement).value.trim().toUpperCase();
      if (!raw) return;
      this.store.updateConfig({ seed: raw.slice(0, 24) });
      this.showToast(`Tuned to cable code ${raw.slice(0, 24)}`);
    };
    $('btn-apply-seed').addEventListener('click', applySeed);
    $('input-seed').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') applySeed();
    });
    $('btn-new-seed').addEventListener('click', () => {
      const seed = generateDiplomaticSeed();
      this.store.updateConfig({ seed });
      this.showToast(`Fresh progression: ${seed}`);
    });

    // Musical Sliders
    const bindPctSlider = (id: string, key: 'vocals' | 'melody' | 'chiptune' | 'drumsLevel' | 'rain' | 'vinyl' | 'warmth') => {
      $(id).addEventListener('input', (e) => {
        const v = Number((e.target as HTMLInputElement).value) / 100;
        const patch: Record<string, unknown> = { [key]: v };
        // Gentle UX touch: dialing rain above 20% while weather is clear subtly brings rain visuals in too
        if (key === 'rain' && v > 0.25 && this.store.get().config.weather === 'clear') {
          patch.weather = 'rain';
        }
        this.store.updateConfig(patch);
      });
    };
    bindPctSlider('slider-vocals', 'vocals');
    bindPctSlider('slider-melody', 'melody');
    bindPctSlider('slider-chiptune', 'chiptune');
    bindPctSlider('slider-drums', 'drumsLevel');
    bindPctSlider('slider-rain', 'rain');
    bindPctSlider('slider-vinyl', 'vinyl');
    bindPctSlider('slider-warmth', 'warmth');

    $('slider-bpm').addEventListener('input', (e) => {
      this.store.updateConfig({ bpm: Number((e.target as HTMLInputElement).value) });
    });

    $('select-drum-pattern').addEventListener('change', (e) => {
      this.store.updateConfig({ drumPattern: (e.target as HTMLSelectElement).value as DrumPatternId });
    });

    // Backdrop choices
    this.root.querySelectorAll<HTMLButtonElement>('[data-world]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.updateConfig({ world: btn.dataset.world as WorldId });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.updateConfig({ timeOfDay: btn.dataset.tod as TimeOfDayId });
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const weather = btn.dataset.weather as WeatherId;
        const cfg = this.store.get().config;
        const patch: Partial<AppState['config']> = { weather };
        if (weather === 'rain' && cfg.rain < 0.15) {
          patch.rain = 0.38;
        }
        this.store.updateConfig(patch);
      });
    });

    $('toggle-crt').addEventListener('click', () => {
      this.store.updateConfig({ crt: !this.store.get().config.crt });
    });

    $('toggle-lowpower').addEventListener('click', () => {
      const next = !this.store.get().config.lowPower;
      this.store.updateConfig({ lowPower: next });
      this.showToast(next ? 'Embassy Laptop Saver enabled (20 FPS)' : 'Full visual detail enabled');
    });

    // Pomodoro Timer Controls
    $('btn-timer-toggle').addEventListener('click', () => {
      const t = this.store.get().timer;
      this.store.updateTimer({ running: !t.running });
    });

    $('btn-timer-reset').addEventListener('click', () => {
      const t = this.store.get().timer;
      const mins = t.mode === 'focus' ? t.focusMinutes : t.breakMinutes;
      this.store.updateTimer({ running: false, remainingSeconds: mins * 60 });
    });

    $('btn-timer-switch').addEventListener('click', () => {
      const t = this.store.get().timer;
      const nextMode = t.mode === 'focus' ? 'break' : 'focus';
      const mins = nextMode === 'focus' ? t.focusMinutes : t.breakMinutes;
      this.store.updateTimer({ mode: nextMode, running: false, remainingSeconds: mins * 60 });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-cadence]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [f, b] = (btn.dataset.cadence || '25-5').split('-').map(Number);
        this.store.updateTimer({
          focusMinutes: f,
          breakMinutes: b,
          mode: 'focus',
          running: false,
          remainingSeconds: f * 60,
        });
        this.showToast(`Drafting sprint set to ${f} / ${b} min`);
      });
    });

    $('btn-timer-chime').addEventListener('click', () => {
      this.audio.playFocusChime(true);
    });
  }

  async enterAndPlay(): Promise<void> {
    this.store.updateUI({ hasEntered: true, isPlaying: true });
    await this.audio.start();
  }

  async togglePlayback(): Promise<void> {
    const state = this.store.get();
    if (!state.hasEntered) {
      await this.enterAndPlay();
      return;
    }
    if (state.isPlaying) {
      this.audio.pause();
      this.store.updateUI({ isPlaying: false });
    } else {
      await this.audio.start();
      this.store.updateUI({ isPlaying: true });
    }
  }

  private tickTimer(): void {
    const { timer } = this.store.get();
    if (!timer.running) return;
    if (timer.remainingSeconds > 1) {
      this.store.updateTimer({ remainingSeconds: timer.remainingSeconds - 1 });
      return;
    }

    // Completed a phase!
    const wasFocus = timer.mode === 'focus';
    const nextMode = wasFocus ? 'break' : 'focus';
    const nextSecs = (nextMode === 'focus' ? timer.focusMinutes : timer.breakMinutes) * 60;
    this.audio.playFocusChime(wasFocus);
    this.store.updateTimer({
      mode: nextMode,
      remainingSeconds: nextSecs,
      running: false,
      completedSprints: wasFocus ? timer.completedSprints + 1 : timer.completedSprints,
    });
    this.showToast(
      wasFocus
        ? 'Drafting sprint complete — time for a diplomatic tea break!'
        : 'Break finished — ready for your next sprint.'
    );
  }

  private async copyShareUrl(): Promise<void> {
    const hash = encodeConfigToHash(this.store.get().config);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      this.showToast(`Copied shareable link (${this.store.get().config.seed})`);
    } catch {
      this.showToast(`Cable code: ${this.store.get().config.seed}`);
    }
  }

  showToast(message: string): void {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    if (this.toastTimeout !== null) clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      el.classList.remove('is-visible');
    }, 2600);
  }

  private sync(state: AppState): void {
    const { config, timer } = state;
    const genreMeta = GENRES[config.genre];
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

    // Body global visual flags
    document.body.classList.toggle('crt-enabled', config.crt);
    document.body.classList.toggle('zen-mode', state.zenMode && state.hasEntered);

    // Landing vs Workspace visibility
    $('landing-overlay').classList.toggle('is-hidden', state.hasEntered);
    $('workspace-hud').classList.toggle('is-visible', state.hasEntered);

    // Top bar info
    $('hud-station-post').textContent = `${genreMeta.name} · ${genreMeta.postTitle}`;
    $('chord-readout').textContent = state.currentChordLabel;
    $('hud-bpm-readout').textContent = `${Math.round(config.bpm)} BPM`;
    $('hud-seed-label').textContent = config.seed;
    $('dispatch-whisper').textContent = state.dispatchLine;

    // Timer pill
    const timerPill = $('btn-timer-pill');
    timerPill.classList.toggle('is-accent', timer.running);
    $('hud-timer-label').textContent =
      timer.running || timer.remainingSeconds !== timer.focusMinutes * 60
        ? formatClock(timer.remainingSeconds)
        : 'Sprint';

    // Play / Pause & Mute icons
    $('btn-play-pause').innerHTML = state.isPlaying ? ICONS.pause : ICONS.play;
    $('btn-mute').innerHTML = state.muted || state.volume === 0 ? ICONS.volumeMute : ICONS.volume;

    const volSlider = $('slider-volume') as HTMLInputElement;
    if (document.activeElement !== volSlider) {
      volSlider.value = String(Math.round((state.muted ? 0 : state.volume) * 100));
    }

    // Active Genre indicators
    this.root.querySelectorAll<HTMLButtonElement>('[data-genre]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.genre === config.genre);
    });

    // Drawer state & tabs
    $('briefing-drawer').classList.toggle('is-open', state.drawerOpen);
    const customizeBtn = $('btn-customize');
    customizeBtn.classList.toggle('is-open', state.drawerOpen);
    customizeBtn.setAttribute('aria-expanded', String(state.drawerOpen));

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      const active = btn.dataset.tab === state.drawerTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    $('panel-sound').hidden = state.drawerTab !== 'sound';
    $('panel-backdrop').hidden = state.drawerTab !== 'backdrop';
    $('panel-timer').hidden = state.drawerTab !== 'timer';

    // Seed input (only update if user isn't typing in it)
    const seedInput = $('input-seed') as HTMLInputElement;
    if (document.activeElement !== seedInput) {
      seedInput.value = config.seed;
    }

    // Sync sliders cleanly
    const syncSlider = (id: string, valId: string, pct: number, suffix = '%') => {
      const input = $(id) as HTMLInputElement;
      const rounded = Math.round(pct);
      if (document.activeElement !== input) input.value = String(rounded);
      $(valId).textContent = `${rounded}${suffix}`;
    };

    syncSlider('slider-vocals', 'val-vocals', config.vocals * 100);
    syncSlider('slider-melody', 'val-melody', config.melody * 100);
    syncSlider('slider-chiptune', 'val-chiptune', config.chiptune * 100);
    syncSlider('slider-drums', 'val-drums', config.drumsLevel * 100);
    syncSlider('slider-rain', 'val-rain', config.rain * 100);
    syncSlider('slider-vinyl', 'val-vinyl', config.vinyl * 100);
    syncSlider('slider-warmth', 'val-warmth', config.warmth * 100);
    syncSlider('slider-bpm', 'val-bpm', config.bpm, ' BPM');

    ($('select-drum-pattern') as HTMLSelectElement).value = config.drumPattern;

    // Sync Backdrop controls
    this.root.querySelectorAll<HTMLButtonElement>('[data-world]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.world === config.world);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tod === config.timeOfDay);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.weather === config.weather);
    });

    const crtBtn = $('toggle-crt');
    crtBtn.classList.toggle('is-on', config.crt);
    crtBtn.setAttribute('aria-checked', String(config.crt));

    const lpBtn = $('toggle-lowpower');
    lpBtn.classList.toggle('is-on', config.lowPower);
    lpBtn.setAttribute('aria-checked', String(config.lowPower));

    // Sync Pomodoro Timer panel
    $('timer-mode-label').textContent =
      timer.mode === 'focus' ? 'Cable Drafting Sprint' : 'Diplomatic Tea Break';
    $('timer-clock').textContent = formatClock(timer.remainingSeconds);
    $('btn-timer-toggle').textContent = timer.running ? 'Pause' : 'Start Sprint';
    $('sprint-count').textContent = `Completed sprints today: ${timer.completedSprints}`;

    this.root.querySelectorAll<HTMLButtonElement>('[data-cadence]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.cadence === `${timer.focusMinutes}-${timer.breakMinutes}`);
    });

    // Shortcuts modal
    $('shortcuts-modal').classList.toggle('is-open', state.shortcutsOpen);
  }

  dispose(): void {
    if (this.timerInterval !== null) clearInterval(this.timerInterval);
  }
}
