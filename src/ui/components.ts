import type { DipLoFiAudioEngine } from '../audio/engine';
import { MILESTONE_LINES, pickSprintLine, pickWireLines } from '../dispatches';
import { onFieldLogFiled } from '../fieldLog'; // deepField
import {
  AMBIENCE_META,
  AMBIENCE_MODES,
  AmbienceModeId,
  AppState,
  decodeConfigFromHash,
  DipLoFiConfig,
  DRUM_PATTERNS,
  DrumPatternId,
  DrawerTab,
  encodeConfigToHash,
  GENRE_ORDER,
  GENRES,
  GenreId,
  LockKey,
  PianoVoiceId,
  sanitizeSeed,
  STATION_MODES,
  StationStyleId,
  Store,
  TASKINGS,
  TimeOfDayId,
  WeatherId,
  WORLD_ORDER,
  WORLDS,
  WorldId,
} from '../state';
import { ICONS } from './icons';
import { setVia, track } from '../analytics'; // analytics
import { fieldLogSection, renderFieldLog } from './fieldLogView'; // deepField

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

type PctKey = 'vocals' | 'melody' | 'chords' | 'bass' | 'drumsLevel' | 'chiptune' | 'rain' | 'vinyl' | 'warmth' | 'energy' | 'journey';

interface SliderSpec {
  key: PctKey;
  label: string;
  sub?: string;
  /** Words for the two ends, read out by screen readers and shown under the track. */
  ends?: [string, string];
}

const SHAPE_SLIDERS: SliderSpec[] = [
  { key: 'energy', label: 'Energy', ends: ['calm', 'driving'] },
  { key: 'journey', label: 'Journey', ends: ['steady loop', 'rises & falls'] },
  { key: 'warmth', label: 'Tone', ends: ['cozy', 'crisp'] },
];

const LAYER_SLIDERS: SliderSpec[] = [
  { key: 'vocals', label: 'Voices', sub: 'chops & choir' },
  { key: 'melody', label: 'Lead melody' },
  { key: 'chords', label: 'Chords & keys' },
  { key: 'bass', label: 'Bass' },
  { key: 'drumsLevel', label: 'Drums' },
  { key: 'chiptune', label: 'Chiptune', sub: '8-bit blend' },
];

const ATMOS_SLIDERS: SliderSpec[] = [
  { key: 'rain', label: 'Rain', sub: 'soft window gusts' },
  { key: 'vinyl', label: 'Vinyl & tape', sub: 'crackle, wobble, grit' },
];

const ALL_SLIDERS = [...SHAPE_SLIDERS, ...LAYER_SLIDERS, ...ATMOS_SLIDERS];

const SECTION_LABELS: Record<string, string> = {
  intro: 'Intro',
  grooveA: 'Groove',
  build: 'Build',
  peak: 'Peak',
  breakdown: 'Breakdown',
  grooveB: 'Groove II',
  build2: 'Build',
  peak2: 'Final peak',
  outro: 'Outro',
};

export function sectionLabel(type: string): string {
  return SECTION_LABELS[type] ?? '';
}

function sliderRow(spec: SliderSpec): string {
  const ends = spec.ends
    ? `<div class="slider-ends" aria-hidden="true"><span>${spec.ends[0]}</span><span>${spec.ends[1]}</span></div>`
    : '';
  return `
    <div class="slider-row">
      <label class="slider-label-row" for="slider-${spec.key}">
        <span><span id="lbl-slider-${spec.key}">${spec.label}</span>${spec.sub ? ` <span class="slider-label-sub" id="sub-slider-${spec.key}">${spec.sub}</span>` : ''}</span>
        <span class="slider-val" id="val-${spec.key}">0%</span>
      </label>
      <input type="range" id="slider-${spec.key}" data-pct="${spec.key}" min="0" max="100" step="1" />
      ${ends}
    </div>`;
}

export interface UIOptions {
  /** True when the opening mix was restored from the previous visit. */
  resumed: boolean;
}

/** The element the user reached with the keyboard, if any (a mouse click or a shortcut key leaves none). */
function keyboardFocused(): HTMLElement | null {
  const a = document.activeElement;
  return a instanceof HTMLElement && a !== document.body && a.matches(':focus-visible') ? a : null;
}

/** Hands focus back to `to`, or lets go of it entirely. */
function releaseFocus(to: HTMLElement | null): void {
  if (to && to.isConnected) to.focus({ preventScroll: true });
  else (document.activeElement as HTMLElement | null)?.blur?.();
}

export class DipLoFiUI {
  private toastTimeout: number | null = null;
  private lastHeardGenre: GenreId | null = null;
  private timerInterval: number | null = null;
  private lastWhisper = '';
  private lastPouchKey = '';
  private lastPlayingIcon: boolean | null = null;
  private lastSilentIcon: boolean | null = null;
  private lastModeGenre: GenreId | null = null;
  private lastFocus: HTMLElement | null = null;
  private drawerReturn: HTMLElement | null = null;
  private pinHintShown = false;
  private quietGenre: GenreId | null = null;
  private quietDimmed = false;
  private readonly baseTitle = document.title;

  constructor(
    private readonly root: HTMLElement,
    private readonly store: Store,
    private readonly audio: DipLoFiAudioEngine,
    private readonly options: UIOptions = { resumed: false }
  ) {
    this.mountSkeleton();
    this.bindEvents();
    this.sync(this.store.get());

    this.fillWire();
    this.store.subscribe((state, changed) => this.sync(state, changed));
    onFieldLogFiled(() => renderFieldLog(this.store.get().config.world, this.store.get().config.seed)); // deepField
    this.timerInterval = window.setInterval(() => this.tickTimers(), 500);
    document.addEventListener('visibilitychange', () => this.tickTimers());
  }

  /* ----------------------------------------------------------------------- *
   * Markup
   * ----------------------------------------------------------------------- */

  /**
   * The welcome-screen wire: a slow ticker of dispatch lines. The lines are written
   * twice so the loop is seamless; its speed is set from its length so every visit
   * scrolls at the same reading pace. It is decoration (aria-hidden) and stops when
   * the welcome screen closes or the system asks for less motion.
   */
  private fillWire(): void {
    const track = document.getElementById('landing-wire-track');
    if (!track) return;
    const lines = pickWireLines(10);
    const run = () => {
      const frag = document.createDocumentFragment();
      for (const line of lines) {
        const item = document.createElement('span');
        item.className = 'landing-wire-item';
        item.textContent = line;
        frag.appendChild(item);
      }
      return frag;
    };
    track.replaceChildren(run(), run());
    const chars = lines.reduce((n, l) => n + l.length, 0);
    track.style.setProperty('--wire-seconds', `${Math.round(chars / 7)}s`);
  }

  /** A one-time note for a first. Shown once per browser, then never again. */
  private milestone(id: keyof typeof MILESTONE_LINES, prefix = '', delayMs = 0): boolean {
    if (!this.store.claimMilestone(id)) return false;
    const show = () => this.showToast(`${prefix}${MILESTONE_LINES[id]}`, 6000);
    if (delayMs > 0) window.setTimeout(show, delayMs);
    else show();
    return true;
  }

  private mountSkeleton(): void {
    const taskingChips = TASKINGS.map(
      (t) => `<button type="button" class="tasking-chip" data-tasking="${t.id}" title="${t.blurb}">${t.label}</button>`
    ).join('');

    const landingGenres = GENRE_ORDER.map((id) => {
      const g = GENRES[id];
      return `
        <button type="button" class="genre-tile" data-genre="${id}" title="${g.tagline}">
          <span class="genre-tile-name">${g.name}</span>
          <span class="genre-tile-post">${g.postTitle}</span>
        </button>`;
    }).join('');

    const drawerTaskings = TASKINGS.map(
      (t) => `
        <button type="button" class="choice-btn" data-tasking="${t.id}">
          <strong>${t.label}</strong>
          <span class="choice-sub">${t.blurb}</span>
        </button>`
    ).join('');

    const drawerGenres = GENRE_ORDER.map((id, i) => {
      const g = GENRES[id];
      const key = i < 9 ? String(i + 1) : i === 9 ? '0' : `⇧${i - 9}`;
      return `
        <button type="button" class="choice-btn" data-genre="${id}" title="${g.tagline}">
          <strong>${g.name}<kbd class="choice-key">${key}</kbd></strong>
          <span class="choice-sub">${g.postTitle}</span>
        </button>`;
    }).join('');

    const drumOptions = (Object.keys(DRUM_PATTERNS) as DrumPatternId[])
      .map((id) => `<option value="${id}">${DRUM_PATTERNS[id]}</option>`)
      .join('');

    const ambienceChoices = AMBIENCE_MODES.map(
      (id) => `<button type="button" class="choice-btn is-centered" data-ambience="${id}">${AMBIENCE_META[id].label}</button>`
    ).join('');

    const worldChoice = (id: WorldId): string => {
      const w = WORLDS[id];
      return `
        <button type="button" class="choice-btn" data-world="${id}">
          <strong>${w.name}</strong>
          <span class="choice-sub">${w.subtitle}</span>
        </button>`;
    };
    const infiniteWorlds = WORLD_ORDER.filter((id) => WORLDS[id].kind === 'infinite').map(worldChoice).join('');
    const postcardWorlds = WORLD_ORDER.filter((id) => WORLDS[id].kind === 'postcard').map(worldChoice).join('');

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
      <!-- LANDING -->
      <main class="landing-overlay" id="landing-overlay">
        <section class="landing-card" aria-label="DipLoFi entry">
          <div class="brand-mark">${ICONS.globe}<span>Embassy Focus Frequency</span></div>
          <h1 class="landing-title">DipLoFi</h1>
          <p class="landing-subtitle">
            Focus music that composes itself in your browser — fifteen stations, endless worlds,
            nothing streamed. Pick a tasking or a station and press play.
          </p>
          <div class="landing-wire" id="landing-wire" aria-hidden="true">
            <span class="landing-wire-tag">Wire</span>
            <div class="landing-wire-window"><div class="landing-wire-track" id="landing-wire-track"></div></div>
          </div>

          <h2 class="landing-heading">What is the tasking?</h2>
          <div class="tasking-row" role="group" aria-label="Choose by tasking">${taskingChips}</div>

          <h2 class="landing-heading">Or choose a station</h2>
          <div class="landing-genre-grid" role="group" aria-label="Choose starting station">${landingGenres}</div>

          <div class="landing-actions">
            <button type="button" class="btn-primary" id="btn-tune-in">
              ${ICONS.play}<span id="tune-in-label">${this.options.resumed ? 'Resume Last Session' : 'Tune In'}</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-landing-daily" title="Same daily mix for every post today">
              ${ICONS.globe}<span>Selected by today’s Duty Officer</span>
            </button>
            <button type="button" class="btn-secondary" id="btn-landing-random">
              ${ICONS.shuffle}<span>Random Dispatch</span>
            </button>
          </div>
          <div class="landing-footnote">
            <span>0 KB/s streamed</span><span>·</span>
            <span>No accounts, ads or trackers</span><span>·</span>
            <span>Works offline &amp; in background tabs</span>
          </div>
        </section>
      </main>

      <!-- WORKSPACE HUD -->
      <div class="workspace-hud" id="workspace-hud">
        <header class="hud-top hud-hideable">
          <div class="station-badge glass">
            <div class="station-globe">${ICONS.globe}</div>
            <div class="station-info">
              <div class="station-title-row">
                <span class="station-brand">DipLoFi</span>
                <span class="station-post" id="hud-station-post"></span>
              </div>
              <div class="station-meta-row">
                <span class="chord-readout" id="chord-readout">—</span>
                <span class="meta-dot" id="hud-section-dot">·</span>
                <span id="hud-section"></span>
                <span>·</span>
                <span id="hud-bpm-readout"></span>
                <span class="meta-optional">·</span>
                <span class="meta-optional">0 KB/s streamed</span>
              </div>
            </div>
          </div>

          <div class="hud-top-actions">
            <button type="button" class="hud-pill glass hud-pill-mono" id="btn-share-code" title="Copy a link to this exact mix and backdrop">
              ${ICONS.share}<span id="hud-seed-label"></span>
            </button>
            <button type="button" class="hud-pill glass" id="btn-timer-pill" title="Drafting sprint timer">
              ${ICONS.timer}<span id="hud-timer-label">Sprint</span>
            </button>
            <button type="button" class="hud-icon-btn glass" id="btn-zen-mode" title="Zen mode — hide controls (H)" aria-label="Hide controls">
              ${ICONS.eyeOff}
            </button>
            <button type="button" class="hud-icon-btn glass" id="btn-shortcuts" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
              ${ICONS.keyboard}
            </button>
          </div>
        </header>

        <button type="button" class="zen-restore-btn glass" id="btn-zen-restore">
          ${ICONS.eyeOff}<span>Show controls (H)</span>
        </button>

        <!-- DRAWER -->
        <aside class="drawer hud-hideable" id="briefing-drawer" aria-label="Customize mix and backdrop">
          <div class="drawer-header">
            <div class="drawer-tabs" role="tablist">
              <button type="button" class="drawer-tab" role="tab" id="tab-sound" data-tab="sound" aria-controls="panel-sound">Sound</button>
              <button type="button" class="drawer-tab" role="tab" id="tab-backdrop" data-tab="backdrop" aria-controls="panel-backdrop">Backdrop</button>
              <button type="button" class="drawer-tab" role="tab" id="tab-timer" data-tab="timer" aria-controls="panel-timer">Sprint</button>
            </div>
            <button type="button" class="hud-icon-btn" id="btn-close-drawer" aria-label="Close drawer">${ICONS.close}</button>
          </div>

          <div class="drawer-body">
            <!-- SOUND -->
            <div id="panel-sound" class="control-section" role="tabpanel" aria-labelledby="tab-sound">
              <div class="control-section" id="station-mode-section" hidden>
                <h2 class="section-heading" id="lbl-station-mode">Character</h2>
                <div class="option-grid-2" role="group" aria-labelledby="lbl-station-mode">
                  <button type="button" class="choice-btn" data-station-mode="0">
                    <strong id="station-mode-lbl-0"></strong>
                    <span class="choice-sub" id="station-mode-sub-0"></span>
                  </button>
                  <button type="button" class="choice-btn" data-station-mode="1">
                    <strong id="station-mode-lbl-1"></strong>
                    <span class="choice-sub" id="station-mode-sub-1"></span>
                  </button>
                </div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Shape</h2>
                ${SHAPE_SLIDERS.map(sliderRow).join('')}
                <div class="slider-row">
                  <label class="slider-label-row" for="slider-bpm">
                    <span>Tempo</span>
                    <span class="slider-val" id="val-bpm"></span>
                  </label>
                  <input type="range" id="slider-bpm" min="56" max="132" step="1" />
                </div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Layers</h2>
                <p class="section-note">Each slider is that part's volume. Raise one and you will hear it straight away.</p>
                ${LAYER_SLIDERS.map(sliderRow).join('')}
                <div class="slider-row">
                  <label class="slider-label-row" for="select-drum-pattern"><span>Drum pattern</span></label>
                  <select class="styled-select" id="select-drum-pattern">${drumOptions}</select>
                </div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Lock &amp; Mutate</h2>
                <p class="section-note">Freeze the parts you love, then press <kbd>N</kbd> or Mutate to reroll only the rest.</p>
                <div class="lock-row">
                  <button type="button" class="choice-btn is-centered" data-lock="chords">Chords</button>
                  <button type="button" class="choice-btn is-centered" data-lock="drums">Beat</button>
                  <button type="button" class="choice-btn is-centered" data-lock="melody">Melody</button>
                </div>
                <button type="button" class="small-action-btn" id="btn-mutate">Mutate unlocked parts (N)</button>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Focus Atmosphere</h2>
                <div class="option-grid-3">${ambienceChoices}</div>
                ${ATMOS_SLIDERS.map(sliderRow).join('')}
                <button type="button" class="small-action-btn" id="btn-reset-mix">Reset to station defaults</button>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Station</h2>
                <div class="option-grid-2">${drawerGenres}</div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Tasking</h2>
                <div class="option-grid-2">${drawerTaskings}</div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Cable code</h2>
                <p class="section-note">The same code always composes the same piece. Share it, or tune to the mix selected by today’s Duty Officer.</p>
                <div class="seed-row">
                  <input type="text" class="seed-input" id="input-seed" maxlength="24" aria-label="Cable code" autocomplete="off" spellcheck="false" />
                  <button type="button" class="small-action-btn" id="btn-apply-seed">Go</button>
                  <button type="button" class="small-action-btn" id="btn-new-seed">New</button>
                </div>
                <button type="button" class="small-action-btn" id="btn-copy-link">Copy mix link</button>
                <button type="button" class="small-action-btn" id="btn-drawer-daily">Selected by today’s Duty Officer</button>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Diplomatic pouch</h2>
                <p class="section-note">Mixes you have sealed for later. Stored only in this browser.</p>
                <div class="seed-row">
                  <input type="text" class="seed-input pouch-input" id="input-pouch" maxlength="32" placeholder="Name this mix" aria-label="Name for saved mix" autocomplete="off" />
                  <button type="button" class="small-action-btn" id="btn-save-pouch">Seal</button>
                </div>
                <div class="pouch-list" id="pouch-list"></div>
              </div>
            </div>

            <!-- BACKDROP -->
            <div id="panel-backdrop" class="control-section" role="tabpanel" aria-labelledby="tab-backdrop" hidden>
              <div class="control-section">
                <h2 class="section-heading">Infinite worlds</h2>
                <p class="section-note">Generated from the cable code and never repeating. A new code is a new landscape.</p>
                <div class="option-grid-2">${infiniteWorlds}</div>
              </div>
              ${fieldLogSection()}<!-- deepField -->

              <div class="control-section">
                <h2 class="section-heading">Postcards</h2>
                <div class="option-grid-2">${postcardWorlds}</div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Time of day</h2>
                <div class="option-grid-4">
                  ${todChoices.map((c) => `<button type="button" class="choice-btn is-centered" data-tod="${c.id}">${c.label}</button>`).join('')}
                </div>
                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title" id="lbl-skydrift">Living sky</span>
                    <span class="toggle-desc">The day drifts by: a full cycle every 24 minutes</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-skydrift" role="switch" aria-checked="false" aria-labelledby="lbl-skydrift"></button>
                </div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Weather</h2>
                <div class="option-grid-4">
                  ${weatherChoices.map((c) => `<button type="button" class="choice-btn is-centered" data-weather="${c.id}">${c.label}</button>`).join('')}
                </div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Display</h2>
                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title" id="lbl-follow">Backdrop follows station</span>
                    <span class="toggle-desc">Each station brings its own world. Off keeps this one.</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-follow" role="switch" aria-checked="false" aria-labelledby="lbl-follow"></button>
                </div>
                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title" id="lbl-crt">CRT scanlines</span>
                    <span class="toggle-desc">Subtle phosphor texture and vignette</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-crt" role="switch" aria-checked="false" aria-labelledby="lbl-crt"></button>
                </div>
                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title" id="lbl-lowpower">Laptop saver</span>
                    <span class="toggle-desc">Lower resolution at 20 fps to keep the fan quiet</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-lowpower" role="switch" aria-checked="false" aria-labelledby="lbl-lowpower"></button>
                </div>
              </div>
            </div>

            <!-- SPRINT -->
            <div id="panel-timer" class="control-section" role="tabpanel" aria-labelledby="tab-timer" hidden>
              <div class="timer-card">
                <div class="timer-mode-label" id="timer-mode-label">Cable drafting sprint</div>
                <div class="timer-clock" id="timer-clock" role="timer" aria-live="off">25:00</div>
                <div class="timer-controls">
                  <button type="button" class="btn-primary btn-compact" id="btn-timer-toggle">Start sprint</button>
                  <button type="button" class="small-action-btn" id="btn-timer-reset" title="Reset timer" aria-label="Reset timer">${ICONS.reset}</button>
                  <button type="button" class="small-action-btn" id="btn-timer-switch">Switch mode</button>
                </div>
                <div class="sprint-counter" id="sprint-count"></div>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Cadence</h2>
                <div class="option-grid-2">
                  <button type="button" class="choice-btn is-centered" data-cadence="25-5"><strong>25 / 5 min</strong><span class="choice-sub">Classic dispatch</span></button>
                  <button type="button" class="choice-btn is-centered" data-cadence="50-10"><strong>50 / 10 min</strong><span class="choice-sub">Deep briefing</span></button>
                  <button type="button" class="choice-btn is-centered" data-cadence="15-3"><strong>15 / 3 min</strong><span class="choice-sub">Quick cable</span></button>
                  <button type="button" class="choice-btn is-centered" data-cadence="90-15"><strong>90 / 15 min</strong><span class="choice-sub">Summit session</span></button>
                </div>
                <p class="section-note">The chime rings even if the music is paused, and the countdown shows in the tab title.</p>
                <button type="button" class="small-action-btn" id="btn-timer-chime">Preview the chime</button>
              </div>

              <div class="control-section">
                <h2 class="section-heading">Wind-Down &amp; Transitions</h2>
                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title" id="lbl-handover">Handover note</span>
                    <span class="toggle-desc">Ease drums &amp; layers into a calm cadence in the final 30 s</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-handover" role="switch" aria-checked="true" aria-labelledby="lbl-handover"></button>
                </div>
                <div class="toggle-row">
                  <div class="toggle-meta">
                    <span class="toggle-title" id="lbl-quiet">Quiet hours (20 min)</span>
                    <span class="toggle-desc" id="quiet-desc">Gradually fade energy, drums &amp; voices into a midnight hush</span>
                  </div>
                  <button type="button" class="switch-btn" id="toggle-quiet" role="switch" aria-checked="false" aria-labelledby="lbl-quiet"></button>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <!-- DOCK -->
        <nav class="dock-wrapper hud-hideable" aria-label="Playback controls">
          <div class="dispatch-whisper" id="dispatch-whisper" aria-live="off"></div>
          <div class="control-dock glass" id="control-dock">
            <div class="dock-left">
              <button type="button" class="play-btn" id="btn-play-pause" title="Play / pause (Space)" aria-label="Play">${ICONS.play}</button>
              <button type="button" class="hud-icon-btn" id="btn-dock-random" title="Random dispatch (R)" aria-label="Random station and mix">${ICONS.shuffle}</button>
            </div>

            <div class="dock-center tuner" role="group" aria-label="Station">
              <button type="button" class="hud-icon-btn" id="btn-prev-station" title="Previous station ( [ )" aria-label="Previous station">${ICONS.chevLeft}</button>
              <button type="button" class="tuner-readout" id="btn-station-list" title="All stations">
                <span class="tuner-name" id="tuner-name"></span>
                <span class="tuner-post" id="tuner-post"></span>
              </button>
              <button type="button" class="hud-icon-btn" id="btn-next-station" title="Next station ( ] )" aria-label="Next station">${ICONS.chevRight}</button>
            </div>

            <div class="dock-right">
              <div class="volume-wrap">
                <button type="button" class="hud-icon-btn" id="btn-mute" title="Mute (M)" aria-label="Mute" aria-pressed="false">${ICONS.volume}</button>
                <input type="range" class="volume-slider" id="slider-volume" min="0" max="100" step="1" aria-label="Volume" />
              </div>
              <button type="button" class="dock-customize-btn" id="btn-customize" aria-label="Customize mix and backdrop" aria-expanded="false" aria-controls="briefing-drawer">
                ${ICONS.sliders}<span>Customize</span>
              </button>
            </div>
          </div>
        </nav>
      </div>

      <!-- SHORTCUTS -->
      <div class="modal-backdrop" id="shortcuts-modal" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <div class="modal-card glass">
          <div class="modal-head">
            <h2 class="modal-title" id="shortcuts-title">Diplomatic shortcuts</h2>
            <button type="button" class="hud-icon-btn" id="btn-close-shortcuts" aria-label="Close shortcuts">${ICONS.close}</button>
          </div>
          <div class="shortcut-list">
            <div class="shortcut-row"><span>Play / pause</span><kbd>Space</kbd></div>
            <div class="shortcut-row"><span>Mute instantly (boss key)</span><kbd>M</kbd></div>
            <div class="shortcut-row"><span>Previous / next station</span><span><kbd>[</kbd> <kbd>]</kbd></span></div>
            <div class="shortcut-row"><span>Jump to station 1 – 10</span><span><kbd>1</kbd> … <kbd>0</kbd></span></div>
            <div class="shortcut-row"><span>Jump to station 11 – ${GENRE_ORDER.length}</span><span><kbd>Shift</kbd> + <kbd>1</kbd> … <kbd>${GENRE_ORDER.length - 10}</kbd></span></div>
            <div class="shortcut-row"><span>New variation of this station</span><kbd>N</kbd></div>
            <div class="shortcut-row"><span>Random dispatch</span><kbd>R</kbd></div>
            <div class="shortcut-row"><span>Volume up / down</span><span><kbd>↑</kbd> <kbd>↓</kbd></span></div>
            <div class="shortcut-row"><span>Start / pause sprint</span><kbd>T</kbd></div>
            <div class="shortcut-row"><span>Customize drawer</span><kbd>C</kbd></div>
            <div class="shortcut-row"><span>Zen mode (hide controls)</span><kbd>H</kbd></div>
            <div class="shortcut-row"><span>Replay the opening (on 8-Bit Quest)</span><kbd>Q</kbd></div><!-- questIntro -->
            <div class="shortcut-row"><span>This list</span><kbd>?</kbd></div>
          </div>
        </div>
      </div>

      <div class="toast glass" id="toast" role="status" aria-live="polite"></div>
    `;
  }

  /* ----------------------------------------------------------------------- *
   * Events
   * ----------------------------------------------------------------------- */

  private bindEvents(): void {
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

    // After a mouse or touch press, let go of the button so Space goes back to play/pause.
    // Keyboard activation (detail === 0) keeps focus where the keyboard user put it.
    this.root.addEventListener('click', (e) => {
      if (e.detail === 0) return;
      (e.target as HTMLElement).closest<HTMLElement>('button')?.blur();
    });

    $('btn-tune-in').addEventListener('click', () => void this.enterAndPlay());
    $('btn-landing-daily').addEventListener('click', () => {
      setVia('daily'); // analytics
      const label = this.store.applyDailyCable();
      void this.enterAndPlay();
      this.showToast(`Selected by today’s Duty Officer: ${label}`, 3600);
    });
    $('btn-landing-random').addEventListener('click', () => {
      setVia('random'); // analytics
      this.store.randomizeAll();
      void this.enterAndPlay();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-genre]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fromLanding = !this.store.get().hasEntered;
        setVia('button'); // analytics
        this.selectStation(btn.dataset.genre as GenreId);
        if (fromLanding) void this.enterAndPlay();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tasking]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tasking = TASKINGS.find((t) => t.id === btn.dataset.tasking);
        if (!tasking) return;
        const entered = this.store.get().hasEntered;
        setVia('tasking', tasking.id); // analytics
        this.store.applyTasking(tasking);
        if (entered) this.showToast(`${tasking.label} — ${GENRES[tasking.genre].name}`);
        else void this.enterAndPlay();
      });
    });

    $('btn-play-pause').addEventListener('click', () => void this.togglePlayback());
    $('btn-dock-random').addEventListener('click', () => this.randomDispatch());
    $('btn-prev-station').addEventListener('click', () => this.stepStation(-1));
    $('btn-next-station').addEventListener('click', () => this.stepStation(1));
    $('btn-station-list').addEventListener('click', () => {
      this.store.updateUI({ drawerOpen: true, drawerTab: 'sound', zenMode: false });
      window.setTimeout(() => {
        this.root.querySelector<HTMLElement>('#panel-sound [data-genre].is-active')?.scrollIntoView({ block: 'center' });
      }, 60);
    });

    $('btn-mute').addEventListener('click', () => this.store.updateUI({ muted: !this.store.get().muted }));
    $('slider-volume').addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value) / 100;
      this.store.updateUI({ volume: val, muted: false });
    });

    $('btn-customize').addEventListener('click', () => this.store.updateUI({ drawerOpen: !this.store.get().drawerOpen }));
    $('btn-close-drawer').addEventListener('click', () => this.store.updateUI({ drawerOpen: false }));

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.updateUI({ drawerTab: btn.dataset.tab as DrawerTab });
        const body = this.root.querySelector<HTMLElement>('.drawer-body');
        if (body) body.scrollTop = 0;
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const tabs = Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-tab]'));
        const next = tabs[(tabs.indexOf(btn) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        next.click();
        e.stopPropagation();
      });
    });

    $('btn-share-code').addEventListener('click', () => void this.copyShareUrl());
    $('btn-copy-link').addEventListener('click', () => void this.copyShareUrl());
    $('btn-drawer-daily').addEventListener('click', () => {
      setVia('daily'); // analytics
      const label = this.store.applyDailyCable();
      this.showToast(`Selected by today’s Duty Officer: ${label}`, 3600);
    });

    $('btn-timer-pill').addEventListener('click', () => {
      const s = this.store.get();
      this.store.updateUI({ drawerOpen: !(s.drawerOpen && s.drawerTab === 'timer'), drawerTab: 'timer' });
    });

    $('btn-zen-mode').addEventListener('click', () => this.store.updateUI({ zenMode: true, drawerOpen: false }));
    $('btn-zen-restore').addEventListener('click', () => this.store.updateUI({ zenMode: false }));

    $('btn-shortcuts').addEventListener('click', () => this.store.updateUI({ shortcutsOpen: true }));
    $('btn-close-shortcuts').addEventListener('click', () => this.store.updateUI({ shortcutsOpen: false }));
    $('shortcuts-modal').addEventListener('click', (e) => {
      if (e.target === $('shortcuts-modal')) this.store.updateUI({ shortcutsOpen: false });
    });
    $('shortcuts-modal').addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        $('btn-close-shortcuts').focus();
      }
    });

    // Cable code & Lock/Mutate
    const applySeed = () => {
      const seed = sanitizeSeed(($('input-seed') as HTMLInputElement).value);
      if (!seed) return;
      this.store.updateConfig({ seed, layerSeeds: {}, locks: { chords: false, drums: false, melody: false } });
      ($('input-seed') as HTMLInputElement).blur();
      this.showToast(`Tuned to cable code ${seed}`);
    };
    $('btn-apply-seed').addEventListener('click', applySeed);
    $('input-seed').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') applySeed();
    });
    $('btn-new-seed').addEventListener('click', () => this.newVariation());
    $('btn-mutate').addEventListener('click', () => this.newVariation());

    this.root.querySelectorAll<HTMLButtonElement>('[data-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.lock as LockKey;
        const locked = this.store.toggleLock(key);
        const label = key === 'drums' ? 'Beat' : key === 'chords' ? 'Chords' : 'Melody';
        this.showToast(locked ? `${label} locked — stays as it is when you mutate` : `${label} unlocked — changes on the next mutate`);
      });
    });

    // Focus Ambience Mode
    this.root.querySelectorAll<HTMLButtonElement>('[data-ambience]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.ambience as AmbienceModeId;
        const cur = this.store.get().config;
        const patch: Partial<DipLoFiConfig> = { ambienceMode: mode };
        if (cur.rain < 0.15) patch.rain = 0.36;
        this.store.updateConfig(patch);
        this.showToast(`Atmosphere: ${AMBIENCE_META[mode].sliderLabel}`);
      });
    });

    // Contextual station character (Felt/Grand on Piano, Brushes/Ride on Jazz, Nylon/Rhodes on Bossa, etc.)
    this.root.querySelectorAll<HTMLButtonElement>('[data-station-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.stationMode) as 0 | 1;
        const cfg = this.store.get().config;
        const spec = STATION_MODES[cfg.genre];
        if (!spec) return;
        const opt = spec.options[idx];
        if (!opt) return;
        if (spec.key === 'pianoVoice') {
          const voice = opt.value as PianoVoiceId;
          if (cfg.pianoVoice === voice) return;
          this.store.updateConfig({ pianoVoice: voice });
        } else {
          const style = opt.value as StationStyleId;
          if (cfg.stationStyle === style) return;
          this.store.updateConfig({ stationStyle: style });
        }
        this.showToast(opt.toast);
      });
    });

    // Sliders
    this.root.querySelectorAll<HTMLInputElement>('[data-pct]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.pct as PctKey;
        const v = Number(input.value) / 100;
        const patch: Partial<DipLoFiConfig> = { [key]: v };
        if (key === 'rain' && v > 0.25 && this.store.get().config.ambienceMode === 'rain' && this.store.get().config.weather === 'clear') {
          patch.weather = 'rain';
        }
        // Quiet hours drives these three; a hand on one of them means the listener has taken over.
        if (this.store.get().quietHours.active && (key === 'energy' || key === 'drumsLevel' || key === 'vocals')) {
          this.store.updateQuietHours({ active: false, startedAt: null, endsAt: null });
          this.showToast('Quiet hours ended — the mixer is yours again');
        }
        this.store.updateConfig(patch);
      });
    });
    $('slider-bpm').addEventListener('input', (e) => {
      this.store.updateConfig({ bpm: Number((e.target as HTMLInputElement).value) });
    });
    $('select-drum-pattern').addEventListener('change', (e) => {
      this.store.updateConfig({ drumPattern: (e.target as HTMLSelectElement).value as DrumPatternId });
    });
    $('btn-reset-mix').addEventListener('click', () => {
      const cfg = this.store.get().config;
      const meta = GENRES[cfg.genre];
      this.store.updateConfig({ ...meta.defaultMix, bpm: meta.defaultBpm, stationStyle: 'classic' });
      this.showToast(`${meta.name} restored to station defaults. Status quo ante.`);
    });

    // Diplomatic pouch
    const savePouch = () => {
      const input = $('input-pouch') as HTMLInputElement;
      const cfg = this.store.get().config;
      const name = input.value.trim() || `${GENRES[cfg.genre].shortName} · ${cfg.seed}`;
      if (this.store.savePouch(name)) {
        track('diplofi_favorite_save', { station: cfg.genre }); // analytics
        input.value = '';
        if (!this.milestone('firstPouch', `Sealed: ${name.slice(0, 32)}. `)) {
          this.showToast(`Sealed in the pouch: ${name.slice(0, 32)}. Courier departs on your next visit.`, 3600);
        }
      }
    };
    $('btn-save-pouch').addEventListener('click', savePouch);
    $('input-pouch').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') savePouch();
    });
    $('pouch-list').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pouch]');
      if (!btn) return;
      const pouch = this.store.get().pouches[Number(btn.dataset.pouch)];
      if (!pouch) return;
      if (btn.dataset.action === 'delete') {
        this.store.deletePouch(pouch.name);
        return;
      }
      const cfg = decodeConfigFromHash(pouch.hash);
      if (!cfg) return;
      setVia('favorite'); // analytics
      this.store.updateConfig({ ...cfg, lowPower: this.store.get().config.lowPower });
      this.showToast(`Pouch opened: ${pouch.name}. Contents as declared.`, 3200);
    });

    // Backdrop
    // A backdrop picked by hand lasts until the station changes: each station brings its own world
    // unless "Backdrop follows station" is switched off.
    const pin = (patch: Partial<DipLoFiConfig>) => {
      this.store.updateConfig(patch);
      if (this.store.get().followStation && !this.pinHintShown) {
        this.pinHintShown = true;
        this.showToast('Backdrop changed — switch off “Backdrop follows station” to keep it', 5000);
      }
    };
    this.root.querySelectorAll<HTMLButtonElement>('[data-world]').forEach((btn) => {
      btn.addEventListener('click', () => pin({ world: btn.dataset.world as WorldId }));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((btn) => {
      btn.addEventListener('click', () => pin({ timeOfDay: btn.dataset.tod as TimeOfDayId }));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const weather = btn.dataset.weather as WeatherId;
        const patch: Partial<DipLoFiConfig> = { weather };
        if (weather === 'rain' && this.store.get().config.rain < 0.15) {
          patch.rain = 0.38;
          patch.ambienceMode = 'rain';
        }
        pin(patch);
      });
    });

    $('toggle-skydrift').addEventListener('click', () => {
      const next = !this.store.get().config.skyDrift;
      this.store.updateConfig({ skyDrift: next });
      this.showToast(next ? 'Living sky on — the day will drift by' : 'Sky held at the chosen hour');
    });
    $('toggle-follow').addEventListener('click', () => {
      const next = !this.store.get().followStation;
      this.store.updateUI({ followStation: next });
      this.showToast(next ? 'Each station brings its own backdrop' : 'Backdrop pinned — it stays when you change station');
    });
    $('toggle-crt').addEventListener('click', () => this.store.updateConfig({ crt: !this.store.get().config.crt }));
    $('toggle-lowpower').addEventListener('click', () => {
      const next = !this.store.get().config.lowPower;
      this.store.updateConfig({ lowPower: next });
      this.showToast(next ? 'Laptop saver on' : 'Full visual detail');
    });

    // Sprint timer, Handover Note & Quiet Hours
    $('btn-timer-toggle').addEventListener('click', () => this.toggleTimer());
    $('btn-timer-reset').addEventListener('click', () => {
      const t = this.store.get().timer;
      const mins = t.mode === 'focus' ? t.focusMinutes : t.breakMinutes;
      this.store.updateTimer({ running: false, endsAt: null, remainingSeconds: mins * 60 });
    });
    $('btn-timer-switch').addEventListener('click', () => {
      const t = this.store.get().timer;
      const nextMode = t.mode === 'focus' ? 'break' : 'focus';
      const mins = nextMode === 'focus' ? t.focusMinutes : t.breakMinutes;
      this.store.updateTimer({ mode: nextMode, running: false, endsAt: null, remainingSeconds: mins * 60 });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cadence]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [f, b] = (btn.dataset.cadence || '25-5').split('-').map(Number);
        this.store.updateTimer({ focusMinutes: f, breakMinutes: b, mode: 'focus', running: false, endsAt: null, remainingSeconds: f * 60 });
        this.showToast(`Sprint set to ${f} / ${b} min`);
      });
    });
    $('btn-timer-chime').addEventListener('click', () => this.audio.playFocusChime(true));

    $('toggle-handover').addEventListener('click', () => {
      const next = !this.store.get().timer.handoverNote;
      this.store.updateTimer({ handoverNote: next });
      this.showToast(next ? 'Handover note on — sprints resolve gently' : 'Handover note off');
    });
    $('toggle-quiet').addEventListener('click', () => this.toggleQuietHours());
  }

  /* ----------------------------------------------------------------------- *
   * Actions (also used by keyboard shortcuts and media keys)
   * ----------------------------------------------------------------------- */

  async enterAndPlay(): Promise<void> {
    this.store.updateUI({ hasEntered: true, isPlaying: true });
    await this.audio.start();
    if (!this.audio.playing) this.store.updateUI({ isPlaying: false });
    else this.noteHeard();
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
      this.store.updateUI({ isPlaying: true });
      await this.audio.start();
      if (!this.audio.playing) this.store.updateUI({ isPlaying: false });
    else this.noteHeard();
    }
  }

  /** Every station actually heard at least once earns the every-post note (after the station's own note). */
  private noteHeard(): void {
    const s = this.store.get();
    if (!s.isPlaying || !this.audio.playing || s.config.genre === this.lastHeardGenre) return;
    this.lastHeardGenre = s.config.genre;
    if (this.store.noteStationHeard(s.config.genre)) this.milestone('allStations', '', 2900);
  }

  selectStation(genre: GenreId): void {
    this.store.selectGenre(genre);
    if (this.store.get().hasEntered) this.showToast(`${GENRES[genre].name} — ${GENRES[genre].postTitle}`);
  }

  stepStation(delta: number): void {
    setVia(delta > 0 ? 'next' : 'previous'); // analytics
    const i = GENRE_ORDER.indexOf(this.store.get().config.genre);
    this.selectStation(GENRE_ORDER[(i + delta + GENRE_ORDER.length) % GENRE_ORDER.length]);
  }

  newVariation(): void {
    const locks = this.store.get().config.locks;
    const lockedCount = (locks.chords ? 1 : 0) + (locks.drums ? 1 : 0) + (locks.melody ? 1 : 0);
    if (lockedCount === 3) {
      this.showToast('All 3 parts are locked. The delegation refuses to budge — unlock one to mutate.', 3600);
      return;
    }
    const seed = this.store.mutateVariation();
    if (lockedCount > 0) {
      this.showToast(`Mutated unlocked parts (${seed}). Reshuffle approved.`);
    } else {
      this.showToast(`New variation: ${seed}`);
    }
  }

  randomDispatch(): void {
    setVia('random'); // analytics
    this.store.randomizeAll();
    const s = this.store.get();
    if (!s.hasEntered) void this.enterAndPlay();
    else if (!s.isPlaying) void this.togglePlayback();
    this.showToast(`Random dispatch: ${GENRES[this.store.get().config.genre].name}`);
  }

  toggleTimer(): void {
    const t = this.store.get().timer;
    if (t.running) {
      const remaining = t.endsAt ? Math.max(1, Math.ceil((t.endsAt - Date.now()) / 1000)) : t.remainingSeconds;
      this.store.updateTimer({ running: false, endsAt: null, remainingSeconds: remaining });
    } else {
      this.store.updateTimer({ running: true, endsAt: Date.now() + t.remainingSeconds * 1000 });
      if (t.mode === 'focus' && t.remainingSeconds === t.focusMinutes * 60) this.showToast(pickSprintLine('start'), 4200);
    }
  }

  toggleQuietHours(): void {
    const s = this.store.get();
    if (s.quietHours.active) {
      // Cancelling puts back what the fade took away; finishing leaves the hush in place.
      const q = s.quietHours;
      this.store.updateQuietHours({ active: false, startedAt: null, endsAt: null });
      this.store.updateConfig({ energy: q.startEnergy, drumsLevel: q.startDrums, vocals: q.startVocals });
      this.showToast('Quiet hours cancelled. Mix restored, lights back on.');
      return;
    }
    const now = Date.now();
    const durMs = s.quietHours.durationMinutes * 60 * 1000;
    this.store.updateQuietHours({
      active: true,
      startedAt: now,
      endsAt: now + durMs,
      startEnergy: s.config.energy,
      startDrums: s.config.drumsLevel,
      startVocals: s.config.vocals,
    });
    this.quietGenre = s.config.genre;
    this.quietDimmed = false;
    this.showToast(`Quiet hours started. Music and lights easing down over ${s.quietHours.durationMinutes} min.`, 4200);
  }

  private tickTimers(): void {
    this.tickSprint();
    this.tickQuietHours();
  }

  private tickSprint(): void {
    const { timer } = this.store.get();
    if (!timer.running || timer.endsAt === null) return;
    const left = (timer.endsAt - Date.now()) / 1000;
    if (left > 0) {
      const whole = Math.ceil(left);
      if (whole !== timer.remainingSeconds) this.store.updateTimer({ remainingSeconds: whole });
      return;
    }

    const wasFocus = timer.mode === 'focus';
    this.audio.playFocusChime(wasFocus);
    if (wasFocus) {
      const secs = timer.breakMinutes * 60;
      this.store.updateTimer({
        mode: 'break', remainingSeconds: secs, running: true, endsAt: Date.now() + secs * 1000,
        completedSprints: timer.completedSprints + 1,
      });
      const lifetime = this.store.countLifetimeSprint();
      const firstNote = lifetime === 1 && this.milestone('firstSprint');
      const tenthNote = !firstNote && lifetime >= 10 && this.milestone('tenthSprint');
      if (!firstNote && !tenthNote) this.showToast(pickSprintLine('done'), 6000);
    } else {
      this.store.updateTimer({ mode: 'focus', remainingSeconds: timer.focusMinutes * 60, running: false, endsAt: null });
      this.showToast(pickSprintLine('breakOver'), 6000);
    }
  }

  private tickQuietHours(): void {
    const { config } = this.store.get();
    const { active, startedAt, endsAt } = this.store.get().quietHours;
    if (!active || !startedAt || !endsAt) return;
    // A new station brings its own levels: carry on fading from those, not from the old station's.
    if (config.genre !== this.quietGenre) {
      this.quietGenre = config.genre;
      this.store.updateQuietHours({ startEnergy: config.energy, startDrums: config.drumsLevel, startVocals: config.vocals });
    }
    const quietHours = { ...this.store.get().quietHours, startedAt, endsAt };
    const now = Date.now();
    const total = Math.max(1, quietHours.endsAt - quietHours.startedAt);
    const p = Math.max(0, Math.min(1, (now - quietHours.startedAt) / total));
    const energy = Math.max(0.08, quietHours.startEnergy * (1 - p * 0.85));
    const drumsLevel = quietHours.startDrums * Math.pow(1 - p, 1.35);
    const vocals = quietHours.startVocals * Math.max(0.15, 1 - p * 0.85);
    const patch: Partial<DipLoFiConfig> = {};
    if (Math.abs(energy - config.energy) >= 0.01) patch.energy = energy;
    if (Math.abs(drumsLevel - config.drumsLevel) >= 0.01) patch.drumsLevel = drumsLevel;
    if (Math.abs(vocals - config.vocals) >= 0.01) patch.vocals = vocals;
    // Halfway through, the sky goes to midnight once; after that the listener's own choice stands.
    if (p > 0.5 && !this.quietDimmed) {
      this.quietDimmed = true;
      if (config.timeOfDay !== 'midnight') patch.timeOfDay = 'midnight';
    }
    if (Object.keys(patch).length > 0) this.store.updateConfig(patch, false);

    // Refresh remaining minutes text in UI
    const desc = document.getElementById('quiet-desc');
    if (desc) {
      const leftSec = Math.max(0, (quietHours.endsAt - now) / 1000);
      desc.textContent = p >= 1 ? 'Midnight hush reached.' : `Fading into quiet hush · ${formatClock(leftSec)} left`;
    }
    if (p >= 1) {
      this.store.updateQuietHours({ active: false, startedAt: null, endsAt: null });
      this.showToast('Quiet hours complete. The building is asleep.', 5000);
    }
  }

  private async copyShareUrl(): Promise<void> {
    const cfg = this.store.get().config;
    const url = `${window.location.origin}${window.location.pathname}${encodeConfigToHash(cfg)}`;
    try {
      await navigator.clipboard.writeText(url);
      track('diplofi_share_copy', { station: cfg.genre }); // analytics
      if (!this.milestone('firstLink', `Link copied — ${cfg.seed}. `)) {
        this.showToast(`Link copied — ${cfg.seed}. Share it through official channels.`, 3200);
      }
    } catch {
      this.showToast('Copy the address bar — the link there is this exact mix', 4200);
    }
  }

  showToast(message: string, ms = 2600): void {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    if (this.toastTimeout !== null) clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => el.classList.remove('is-visible'), ms);
  }

  /* ----------------------------------------------------------------------- *
   * State → DOM
   * ----------------------------------------------------------------------- */

  private syncTimerUI(state: AppState): void {
    const { timer, quietHours } = state;
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
    const idle = !timer.running && timer.mode === 'focus' && timer.remainingSeconds === timer.focusMinutes * 60;
    $('btn-timer-pill').classList.toggle('is-accent', timer.running || quietHours.active);
    $('hud-timer-label').textContent = idle
      ? quietHours.active
        ? 'Quiet'
        : 'Sprint'
      : `${timer.mode === 'break' ? 'Break ' : ''}${formatClock(timer.remainingSeconds)}`;
    const title = timer.running
      ? `${formatClock(timer.remainingSeconds)} · ${timer.mode === 'focus' ? 'Sprint' : 'Break'} — DipLoFi`
      : this.baseTitle;
    if (document.title !== title) document.title = title;

    const hand = $('toggle-handover');
    hand.classList.toggle('is-on', timer.handoverNote);
    hand.setAttribute('aria-checked', String(timer.handoverNote));

    $('timer-mode-label').textContent = timer.mode === 'focus' ? 'Cable drafting sprint' : 'Diplomatic tea break';
    $('timer-clock').textContent = formatClock(timer.remainingSeconds);
    $('btn-timer-toggle').textContent = timer.running ? 'Pause' : timer.mode === 'focus' ? 'Start sprint' : 'Start break';
    $('sprint-count').textContent = `Sprints completed today: ${timer.completedSprints}`;
    const cadence = `${timer.focusMinutes}-${timer.breakMinutes}`;
    this.root.querySelectorAll<HTMLButtonElement>('[data-cadence]').forEach((btn) => {
      const active = btn.dataset.cadence === cadence;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  private sync(state: AppState, changed?: Set<string>): void {
    const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

    // Fast path for high-frequency events (every chord change and every 1-second timer tick)
    if (changed && changed.size === 1) {
      if (changed.has('currentChordLabel')) {
        $('chord-readout').textContent = state.isPlaying ? state.currentChordLabel : '—';
        if (state.isPlaying) {
          const eff = Math.round(this.audio.getEffectiveBpm());
          $('hud-bpm-readout').textContent = `${eff} BPM`;
        }
        return;
      }
      if (changed.has('timer')) {
        this.syncTimerUI(state);
        return;
      }
    }

    const { config, quietHours } = state;
    const meta = GENRES[config.genre];

    document.body.classList.toggle('crt-enabled', config.crt);
    document.body.classList.toggle('zen-mode', state.zenMode && state.hasEntered);
    document.body.classList.toggle('drawer-is-open', state.drawerOpen);

    $('landing-overlay').classList.toggle('is-hidden', state.hasEntered);
    this.noteHeard();
    $('landing-overlay').toggleAttribute('inert', state.hasEntered);
    $('workspace-hud').classList.toggle('is-visible', state.hasEntered);
    $('workspace-hud').toggleAttribute('inert', !state.hasEntered);

    $('hud-station-post').textContent = `${meta.name} · ${meta.postTitle}`;
    $('tuner-name').textContent = meta.name;
    $('tuner-post').textContent = meta.postTitle;
    $('chord-readout').textContent = state.isPlaying ? state.currentChordLabel : '—';
    const section = state.isPlaying ? state.sectionLabel : 'Paused';
    $('hud-section').textContent = section;
    $('hud-section-dot').hidden = !section;
    const shownBpm = Math.round(state.isPlaying ? this.audio.getEffectiveBpm() : config.bpm);
    $('hud-bpm-readout').textContent = `${shownBpm} BPM`;
    $('hud-seed-label').textContent = config.seed;

    if (state.dispatchLine !== this.lastWhisper) {
      this.lastWhisper = state.dispatchLine;
      const w = $('dispatch-whisper');
      w.classList.remove('is-fresh');
      w.textContent = state.dispatchLine;
      void w.offsetWidth;
      w.classList.add('is-fresh');
    }

    this.syncTimerUI(state);

    const playBtn = $('btn-play-pause');
    if (this.lastPlayingIcon !== state.isPlaying) {
      this.lastPlayingIcon = state.isPlaying;
      playBtn.innerHTML = state.isPlaying ? ICONS.pause : ICONS.play;
      playBtn.setAttribute('aria-label', state.isPlaying ? 'Pause' : 'Play');
    }
    const silent = state.muted || state.volume === 0;
    const muteBtn = $('btn-mute');
    if (this.lastSilentIcon !== silent) {
      this.lastSilentIcon = silent;
      muteBtn.innerHTML = silent ? ICONS.volumeMute : ICONS.volume;
    }
    muteBtn.setAttribute('aria-pressed', String(state.muted));
    muteBtn.classList.toggle('is-muted', state.muted);

    const volSlider = $('slider-volume') as HTMLInputElement;
    if (document.activeElement !== volSlider) volSlider.value = String(Math.round(state.volume * 100));
    volSlider.setAttribute('aria-valuetext', state.muted ? 'Muted' : `${Math.round(state.volume * 100)}%`);

    this.root.querySelectorAll<HTMLButtonElement>('[data-genre]').forEach((btn) => {
      const active = btn.dataset.genre === config.genre;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    // Drawer
    const drawer = $('briefing-drawer');
    const wasOpen = drawer.classList.contains('is-open');
    drawer.classList.toggle('is-open', state.drawerOpen);
    drawer.toggleAttribute('inert', !state.drawerOpen);
    const customizeBtn = $('btn-customize');
    customizeBtn.classList.toggle('is-open', state.drawerOpen);
    customizeBtn.setAttribute('aria-expanded', String(state.drawerOpen));
    if (state.drawerOpen && !wasOpen) {
      this.drawerReturn = keyboardFocused();
      window.setTimeout(() => $(`tab-${state.drawerTab}`)?.focus({ preventScroll: true }), 80);
    }
    if (!state.drawerOpen && wasOpen) {
      if (drawer.contains(document.activeElement)) releaseFocus(this.drawerReturn);
      this.drawerReturn = null;
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      const active = btn.dataset.tab === state.drawerTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
    });
    $('panel-sound').hidden = state.drawerTab !== 'sound';
    $('panel-backdrop').hidden = state.drawerTab !== 'backdrop';
    $('panel-timer').hidden = state.drawerTab !== 'timer';

    const seedInput = $('input-seed') as HTMLInputElement;
    if (document.activeElement !== seedInput) seedInput.value = config.seed;

    // Dynamic ambience slider label & subtitle
    const ambMeta = AMBIENCE_META[config.ambienceMode];
    const ambLbl = $('lbl-slider-rain');
    if (ambLbl) ambLbl.textContent = ambMeta.sliderLabel;
    const ambSub = $('sub-slider-rain');
    if (ambSub) ambSub.textContent = ambMeta.sub;

    for (const spec of ALL_SLIDERS) {
      const input = $(`slider-${spec.key}`) as HTMLInputElement;
      const pct = Math.round(config[spec.key] * 100);
      if (document.activeElement !== input) input.value = String(pct);
      const text = pct === 0 && spec.key !== 'energy' && spec.key !== 'journey' && spec.key !== 'warmth' ? 'Off' : `${pct}%`;
      $(`val-${spec.key}`).textContent = text;
      input.setAttribute('aria-valuetext', spec.ends ? `${pct}% between ${spec.ends[0]} and ${spec.ends[1]}` : text);
    }
    const bpm = $('slider-bpm') as HTMLInputElement;
    bpm.min = String(meta.bpmMin);
    bpm.max = String(meta.bpmMax);
    if (document.activeElement !== bpm) bpm.value = String(Math.round(config.bpm));
    $('val-bpm').textContent = `${Math.round(config.bpm)} BPM`;
    bpm.setAttribute('aria-valuetext', `${Math.round(config.bpm)} beats per minute`);

    ($('select-drum-pattern') as HTMLSelectElement).value = config.drumPattern;

    // Lock & Mutate buttons
    this.root.querySelectorAll<HTMLButtonElement>('[data-lock]').forEach((btn) => {
      const key = btn.dataset.lock as LockKey;
      const locked = config.locks[key];
      btn.classList.toggle('is-active', locked);
      btn.setAttribute('aria-pressed', String(locked));
      const base = key === 'drums' ? 'Beat' : key === 'chords' ? 'Chords' : 'Melody';
      btn.textContent = locked ? `Locked: ${base}` : base;
    });

    // Pouch list
    const pouchKey = state.pouches.map((p) => `${p.name}\u0000${p.hash}`).join('\u0001');
    if (pouchKey !== this.lastPouchKey) {
      this.lastPouchKey = pouchKey;
      const list = $('pouch-list');
      list.replaceChildren();
      state.pouches.forEach((p, i) => {
        const row = document.createElement('div');
        row.className = 'pouch-row';
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'pouch-open';
        open.dataset.pouch = String(i);
        open.textContent = p.name;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'pouch-delete';
        del.dataset.pouch = String(i);
        del.dataset.action = 'delete';
        del.setAttribute('aria-label', `Remove ${p.name}`);
        del.innerHTML = ICONS.close;
        row.append(open, del);
        list.append(row);
      });
      if (!state.pouches.length) {
        const empty = document.createElement('p');
        empty.className = 'section-note';
        empty.textContent = 'The pouch is empty. Find a mix you like and seal it.';
        list.append(empty);
      }
    }

    const mark = (sel: string, attr: string, value: string) => {
      this.root.querySelectorAll<HTMLButtonElement>(sel).forEach((btn) => {
        const active = btn.dataset[attr] === value;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    };
    mark('[data-ambience]', 'ambience', config.ambienceMode);

    // Contextual station character section
    const modeSpec = STATION_MODES[config.genre];
    const modeSec = $('station-mode-section');
    modeSec.hidden = !modeSpec;
    if (modeSpec) {
      if (this.lastModeGenre !== config.genre) {
        this.lastModeGenre = config.genre;
        $('lbl-station-mode').textContent = modeSpec.heading;
        $('station-mode-lbl-0').textContent = modeSpec.options[0].label;
        $('station-mode-sub-0').textContent = modeSpec.options[0].sub;
        $('station-mode-lbl-1').textContent = modeSpec.options[1].label;
        $('station-mode-sub-1').textContent = modeSpec.options[1].sub;
      }
      const curVal = modeSpec.key === 'pianoVoice' ? config.pianoVoice : config.stationStyle;
      const activeIdx = modeSpec.options[1].value === curVal ? '1' : '0';
      mark('[data-station-mode]', 'stationMode', activeIdx);
    }

    mark('[data-world]', 'world', config.world);
    renderFieldLog(config.world, config.seed); // deepField
    mark('[data-tod]', 'tod', config.timeOfDay);
    mark('[data-weather]', 'weather', config.weather);

    const setSwitch = (id: string, on: boolean) => {
      const el = $(id);
      el.classList.toggle('is-on', on);
      el.setAttribute('aria-checked', String(on));
    };
    setSwitch('toggle-skydrift', config.skyDrift);
    setSwitch('toggle-follow', state.followStation);
    setSwitch('toggle-crt', config.crt);
    setSwitch('toggle-lowpower', config.lowPower);
    setSwitch('toggle-quiet', quietHours.active);
    if (!quietHours.active) {
      $('quiet-desc').textContent = 'Gradually fade energy, drums & voices into a midnight hush';
    }

    const modal = $('shortcuts-modal');
    const modalWasOpen = modal.classList.contains('is-open');
    modal.classList.toggle('is-open', state.shortcutsOpen);
    modal.toggleAttribute('inert', !state.shortcutsOpen);
    if (state.shortcutsOpen && !modalWasOpen) {
      this.lastFocus = keyboardFocused();
      window.setTimeout(() => $('btn-close-shortcuts').focus(), 30);
    } else if (!state.shortcutsOpen && modalWasOpen) {
      if (modal.contains(document.activeElement)) releaseFocus(this.lastFocus);
      this.lastFocus = null;
    }
  }

  dispose(): void {
    if (this.timerInterval !== null) clearInterval(this.timerInterval);
  }
}
