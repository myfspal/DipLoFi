import {
  AMBIENCE_META,
  AMBIENCE_MODES,
  CHOIR_VOICES,
  DESERT_VOICES,
  DRUM_PATTERNS,
  DrumPatternId,
  FEATURED_TASKINGS,
  GENRE_ORDER,
  GENRES,
  GenreId,
  POUCH_LIMIT,
  SPACE_LAYER_META,
  SPACE_LAYER_ORDER,
  STATION_GROUPS,
  Tasking,
  TASKING_GROUPS,
  TASKINGS,
  TimeOfDayId,
  WeatherId,
  WORLDS,
  WorldId,
} from '../state';
import { fieldLogSection } from './fieldLogView'; // deepField
import { ICONS } from './icons';
import { device as logoMark } from './passportView';

/** Config values that are a 0–1 level and get a percentage slider. */
export type PctKey = 'vocals' | 'melody' | 'chords' | 'bass' | 'drumsLevel' | 'chiptune' | 'rain' | 'vinyl' | 'warmth' | 'energy' | 'journey';

export interface SliderSpec {
  key: PctKey;
  label: string;
  sub?: string;
  /** Words for the two ends, read out by screen readers and shown under the track. */
  ends?: [string, string];
}

/** The two sliders that are always showing in the mixer. */
export const SHAPE_SLIDERS: SliderSpec[] = [
  { key: 'energy', label: 'Energy', ends: ['calm', 'driving'] },
  { key: 'journey', label: 'Journey', ends: ['steady loop', 'rises & falls'] },
];

const TONE_SLIDER: SliderSpec = { key: 'warmth', label: 'Tone', ends: ['cozy', 'crisp'] };

const LAYER_SLIDERS: SliderSpec[] = [
  { key: 'vocals', label: 'Voices', sub: 'chops & choir' },
  { key: 'melody', label: 'Lead melody' },
  { key: 'chords', label: 'Chords & keys' },
  { key: 'bass', label: 'Bass' },
  { key: 'drumsLevel', label: 'Drums' },
  { key: 'chiptune', label: 'Chiptune', sub: '8-bit blend' },
  { key: 'vinyl', label: 'Vinyl & tape', sub: 'crackle, wobble' },
];

/** The atmosphere level: its label follows the chosen atmosphere. */
const ATMOS_SLIDER: SliderSpec = { key: 'rain', label: 'Rain', sub: 'soft window gusts' };

export const ALL_SLIDERS: SliderSpec[] = [...SHAPE_SLIDERS, TONE_SLIDER, ...LAYER_SLIDERS, ATMOS_SLIDER];

/** v6.0: one-click Sound Lab presets for Space Ambient, above its six layer switches. */
export const SPACE_PRESETS: ReadonlyArray<{ id: string; label: string; note: string; layers: Record<'nebula' | 'pulse' | 'motif' | 'swells' | 'beacon' | 'strings', boolean> }> = [
  { id: 'void', label: 'Deep Void', note: 'Nebula and Austere Fifths only: the drone and the slow blooms', layers: { nebula: true, pulse: false, motif: false, swells: true, beacon: false, strings: false } },
  { id: 'watch', label: 'Orbital Watch', note: 'Nebula, pulse, motif and beacon: the station at work', layers: { nebula: true, pulse: true, motif: true, swells: false, beacon: true, strings: false } },
  { id: 'cosmos', label: 'Full Cosmos', note: 'All six layers including the Horizon Strings arc', layers: { nebula: true, pulse: true, motif: true, swells: true, beacon: true, strings: true } },
];

/** v6.0: the Backdrop tab's three groups (every world in exactly one). */
export const BACKDROP_GROUPS: ReadonlyArray<{ name: string; note: string; ids: WorldId[] }> = [
  { name: 'Infinite Journeys', note: 'Generated from the cable code and never repeating. A new code is a new landscape.', ids: ['rainCorridor', 'pixelForest', 'endlessRange', 'nightTrain', 'cloudSea'] },
  { name: 'Posts & Windows', note: '', ids: ['studyWindow', 'visaWindow', 'residence', 'deskInbox', 'packout', 'borderPost', 'poolside', 'tropicalCoast', 'cascadeValley', 'neonCity'] },
  { name: 'Space & Sky', note: '', ids: ['farStation', 'deepField'] },
];

/** v6.0: each backdrop's mood in three colours (a CSS gradient strip on its card; nothing downloaded). */
export const WORLD_SWATCH: Record<WorldId, [string, string, string]> = {
  rainCorridor: ['#1b2436', '#3d6f9e', '#e2557a'],
  pixelForest: ['#24452c', '#6aa84f', '#e8c46a'],
  endlessRange: ['#2b2f4d', '#8a6f9e', '#f0b47a'],
  cloudSea: ['#5b7fb8', '#d9c7d8', '#f6d7a8'],
  nightTrain: ['#10172a', '#3b4a6b', '#f2c35b'],
  deepField: ['#0b0b1e', '#55307a', '#3fb4c9'],
  farStation: ['#05070f', '#27406b', '#f0c070'],
  studyWindow: ['#1f2a3a', '#4c6a8a', '#f3c27a'],
  tropicalCoast: ['#2c3e74', '#e0748a', '#f7c07a'],
  poolside: ['#2a8fb0', '#8fd6e0', '#f6e1b0'],
  cascadeValley: ['#2e3d52', '#7d97a8', '#d9dfe6'],
  neonCity: ['#170c2e', '#7a2b8f', '#29e0d4'],
  visaWindow: ['#3a3f45', '#8c9aa4', '#e8d9b0'],
  residence: ['#3b1f24', '#9c5b4a', '#f0d08a'],
  deskInbox: ['#2e3440', '#7c8aa0', '#f2e4c4'],
  packout: ['#5a3f2a', '#c49a6c', '#f2dcb4'],
  borderPost: ['#3a2a4f', '#d77a6a', '#f6c08a'],
};

/** The keys that jump straight to a station, in station order: 1–0, then Shift+1 and on. */
export function stationKeys(id: GenreId): string[] {
  const i = GENRE_ORDER.indexOf(id);
  return i < 9 ? [String(i + 1)] : i === 9 ? ['0'] : ['Shift', i === 19 ? '0' : String(i - 9)];
}

const keycaps = (keys: string[]): string => keys.map((k) => `<kbd>${k}</kbd>`).join('');

/** A slider with its name and value above the track and, for the shape sliders, a word at each end. */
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

/** A switch whose whole row is the control. */
function switchRow(id: string, title: string, desc: string, descId = `${id}-desc`): string {
  return `
    <button type="button" class="switch-row" id="${id}" role="switch" aria-checked="false" aria-labelledby="${id}-title" aria-describedby="${descId}">
      <span class="switch-text">
        <span class="switch-title" id="${id}-title">${title}</span>
        <span class="switch-desc" id="${descId}">${desc}</span>
      </span>
      <span class="switch-knob" aria-hidden="true"></span>
    </button>`;
}

function taskingById(id: string): Tasking {
  return TASKINGS.find((t) => t.id === id) as Tasking;
}

/** A tasking's sprint cadence: "50/10" on screen, said in full to a screen reader. */
function cadence([f, b]: [number, number]): string {
  return `<span aria-hidden="true">${f}/${b}</span><span class="sr-only">${f}-minute sprints, ${b}-minute breaks</span>`;
}

function landing(): string {
  const featured = FEATURED_TASKINGS.map(taskingById)
    .map(
      (t) => `
        <li>
          <button type="button" class="featured-btn" data-tasking="${t.id}">
            <span class="featured-name">${t.label}</span>
            <span class="featured-blurb">${t.blurb}</span>
            <span class="featured-plays">Plays ${GENRES[t.genre].name} · ${cadence(t.cadence)}</span>
          </button>
        </li>`
    )
    .join('');

  return `
    <main class="landing" id="landing-overlay">
      <div class="landing-scrim" aria-hidden="true"></div>
      <div class="landing-block">
        <h1 class="wordmark">DipLoFi</h1>
        <p class="landing-line">Focus radio for the long hours at post, composed live in your browser.</p>
        <button type="button" class="tune-in" id="btn-tune-in">
          <span class="tune-in-disc">${ICONS.play}</span>
          <span class="tune-in-text">
            <span class="tune-in-verb" id="tune-in-label"></span>
            <span class="tune-in-what" id="tune-in-what"></span>
          </span>
        </button>

        <h2 class="landing-question" id="landing-question">
          Or pick by tasking <span>what you are working on. Pick one and it starts.</span>
        </h2>
        <ul class="featured" aria-labelledby="landing-question">${featured}</ul>

        <div class="landing-more">
          <button type="button" class="pill-btn is-resume" id="btn-landing-resume" hidden>${ICONS.play}<span>Resume <span id="landing-resume-label"></span></span></button>
          <button type="button" class="pill-btn" id="btn-landing-taskings" aria-haspopup="dialog">More taskings</button>
          <button type="button" class="pill-btn" id="btn-landing-stations" aria-haspopup="dialog">or pick a station</button>
          <button type="button" class="pill-btn" id="btn-landing-daily">${ICONS.calendar}<span>Today’s mix <span class="pill-sub">· selected by the Duty Officer</span></span></button>
          <button type="button" class="pill-btn" id="btn-landing-random">${ICONS.shuffle}<span>Surprise me</span></button>
        </div>
      </div>
      <footer class="landing-footnote">
        <p><span>Nothing streamed</span><span>·</span><span>No accounts, ads or trackers</span><span>·</span><span>Works offline</span><span>·</span><span>A free side project from <a href="https://www.myfspal.com/" target="_blank" rel="noopener">myFSpal</a></span></p>
        <p class="landing-view" id="landing-view"></p>
      </footer>
    </main>`;
}

function bar(): string {
  return `
    <nav class="dock-wrapper hud-hideable" aria-label="Player">
      <p class="dispatch-whisper" id="dispatch-whisper" aria-live="off"></p>
      <div class="bar" id="control-dock">
        <div class="bar-left">
          <button type="button" class="play-btn" id="btn-play-pause" title="Play / pause (Space)" aria-label="Play">${ICONS.play}</button>
          <p class="now" title="Chord, section and tempo of what is playing right now">
            <span class="now-label">Now:</span>
            <span class="mono"><span id="chord-readout">—</span><span id="hud-section-dot"> · </span><span id="hud-section"></span> · <span id="hud-bpm-readout"></span></span>
          </p>
        </div>

        <div class="tuner" role="group" aria-label="Station">
          <button type="button" class="tuner-step" id="btn-prev-station" title="Previous station ( [ )" aria-label="Previous station">${ICONS.chevLeft}</button>
          <button type="button" class="tuner-main" id="btn-station-list" aria-haspopup="dialog" aria-expanded="false" aria-controls="stations-sheet">
            <span class="tuner-text">
              <span class="tuner-tasking" id="tuner-tasking" hidden></span>
              <span class="tuner-name" id="tuner-name"></span>
              <span class="tuner-post" id="tuner-post"></span>
            </span>
            <span class="tuner-caret" aria-hidden="true">${ICONS.chevUp}</span>
          </button>
          <button type="button" class="tuner-step" id="btn-next-station" title="Next station ( ] )" aria-label="Next station">${ICONS.chevRight}</button>
        </div>

        <div class="bar-right">
          <div class="vol">
            <button type="button" class="icon-btn" id="btn-mute" title="Mute (M)" aria-label="Mute" aria-pressed="false">${ICONS.volume}</button>
            <input type="range" id="slider-volume" min="0" max="100" step="1" aria-label="Volume" />
          </div>
          <button type="button" class="bar-btn b-sprint" id="btn-timer-pill" title="Drafting sprint timer (T)" aria-expanded="false" aria-controls="briefing-drawer">
            ${ICONS.timer}<span id="hud-timer-label">Sprint</span>
          </button>
          <!-- Hook: the mini player. Hidden until DipLoFiUI.registerPopOut() is given a handler. -->
          <button type="button" class="bar-btn b-popout" id="btn-popout" title="Mini player: a small always-on-top window" aria-label="Mini player" hidden>${ICONS.popOut}<span id="popout-label">Mini player</span></button>
          <button type="button" class="bar-btn b-mix" id="btn-customize" title="Mix, backdrop and sprint settings (C)" aria-expanded="false" aria-controls="briefing-drawer">
            ${ICONS.sliders}<span>Mix</span>
          </button>
          <!-- Hook: the Passport, on the bar so it can be found. Hidden until DipLoFiUI.registerPassport() is given a handler. -->
          <button type="button" class="bar-btn b-passport" id="btn-bar-passport" title="Diplomatic Passport" hidden>${ICONS.passport}<span>Passport</span><i class="new-dot" aria-hidden="true"></i></button>
          <button type="button" class="bar-btn b-more" id="btn-more" title="Share, Passport, display options and help" aria-haspopup="menu" aria-expanded="false" aria-controls="more-menu">
            ${ICONS.more}<span>More</span><i class="new-dot" aria-hidden="true"></i>
          </button>
        </div>
      </div>

      <!-- The resting line: what the bar dims to after a few idle seconds. A display, not a control. -->
      <div class="slim" id="resting-line" aria-hidden="true">
        <span class="slim-dot"></span>
        <span class="slim-id"><span class="slim-name" id="slim-name"></span> <span class="slim-post" id="slim-post"></span></span>
        <span class="slim-sprint" id="slim-sprint" hidden>${ICONS.timer}<span class="count" id="slim-sprint-count"></span></span>
      </div>
    </nav>`;
}

function menu(): string {
  const item = (id: string, icon: string, title: string, sub: string, key = '', attrs = ''): string => `
    <button type="button" class="menu-item" id="${id}" role="menuitem" tabindex="-1" ${attrs}>
      ${icon}
      <span><span class="menu-title">${title}</span><span class="menu-sub">${sub}</span></span>
      ${key ? `<kbd>${key}</kbd>` : '<span></span>'}
    </button>`;
  return `
    <div class="menu" id="more-menu" role="menu" aria-label="More" data-roving inert>
      <div class="menu-group">
        ${item('btn-share-code', ICONS.share, 'Copy share link', '<span class="mono" id="hud-seed-label"></span> · this exact mix and view')}
        <!-- Hook: the Passport. Hidden until DipLoFiUI.registerPassport() is given a handler. -->
        ${item('btn-passport', ICONS.passport, '<span id="passport-label">Diplomatic Passport</span>', '<span id="passport-sub">Your private record of posts served</span>', '', 'hidden')}
        ${item('btn-dock-random', ICONS.shuffle, 'Surprise me', 'A random station and mix', 'R')}
      </div>
      <div class="menu-group">
        <button type="button" class="menu-item" id="menu-lowpower" role="menuitemcheckbox" aria-checked="false" tabindex="-1">
          ${ICONS.leaf}
          <span><span class="menu-title">Laptop saver</span><span class="menu-sub">Lower resolution at 20 fps to keep the fan quiet</span></span>
          <span class="switch-knob" aria-hidden="true"></span>
        </button>
        <button type="button" class="menu-item" id="menu-audioonly" role="menuitemcheckbox" aria-checked="false" tabindex="-1">
          ${ICONS.headphones}
          <span><span class="menu-title">Audio only</span><span class="menu-sub">No backdrop at all, so the graphics card can rest</span></span>
          <span class="switch-knob" aria-hidden="true"></span>
        </button>
        <!-- Shown only where the browser has a Screen Wake Lock (components.ts). -->
        <button type="button" class="menu-item" id="menu-wakelock" role="menuitemcheckbox" aria-checked="false" tabindex="-1" hidden>
          ${ICONS.sun}
          <span><span class="menu-title">Keep screen awake</span><span class="menu-sub">The screen stays on while DipLoFi is in front and playing</span></span>
          <span class="switch-knob" aria-hidden="true"></span>
        </button>
        ${item('btn-zen-mode', ICONS.eyeOff, 'Hide controls', 'Leave only the view', 'H')}
        ${item('btn-shortcuts', ICONS.keyboard, 'How it works', 'A short guide, a glossary and the keyboard shortcuts', '?')}
      </div>
    </div>`;
}

function stationsSheet(): string {
  const stationGroups = STATION_GROUPS.map(
    (g, gi) => `
      <section>
        <div class="group-head"><h3 id="station-group-${gi}">${g.name}</h3><span>${g.note}</span></div>
        <ul role="group" aria-labelledby="station-group-${gi}" data-roving>
          ${g.ids
            .map((id) => {
              const s = GENRES[id];
              return `
                <li>
                  <button type="button" class="row" data-genre="${id}" title="${s.tagline}">
                    <span class="row-text"><span class="row-name">${s.name}</span><span class="row-sub">${s.postTitle.replace(/&/g, "&amp;")}</span></span>
                    <span class="row-key"><span class="row-live">Playing</span>${GENRE_ORDER.indexOf(id) < 10 ? keycaps(stationKeys(id)) : ''}</span>
                  </button>
                </li>`;
            })
            .join('')}
        </ul>
      </section>`
  ).join('');

  const taskingGroups = TASKING_GROUPS.map(
    (g, gi) => `
      <section>
        <div class="group-head"><h3 id="tasking-group-${gi}">${g.name}</h3></div>
        <ul role="group" aria-labelledby="tasking-group-${gi}" data-roving>
          ${g.ids
            .map(taskingById)
            .map(
              (t) => `
                <li>
                  <button type="button" class="row is-tasking" data-tasking="${t.id}">
                    <span class="row-text">
                      <span class="row-name">${t.label} <span class="row-plays">${GENRES[t.genre].name} · ${cadence(t.cadence)}</span></span>
                      <span class="row-sub">${t.blurb}</span>
                    </span>
                    <span class="row-key"><span class="row-live">Set</span></span>
                  </button>
                </li>`
            )
            .join('')}
        </ul>
      </section>`
  ).join('');

  return `
    <section class="sheet" id="stations-sheet" role="dialog" aria-label="Stations, taskings and saved mixes" inert>
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="sheet-head">
        <div class="seg" role="tablist" aria-label="List by">
          <button type="button" role="tab" id="sheet-tab-station" data-sheet-view="station" aria-controls="sheet-panel-station">${GENRE_ORDER.length} stations</button>
          <button type="button" role="tab" id="sheet-tab-tasking" data-sheet-view="tasking" aria-controls="sheet-panel-tasking">By tasking</button>
          <button type="button" role="tab" id="sheet-tab-pouch" data-sheet-view="pouch" aria-controls="sheet-panel-pouch">Saved mixes</button>
        </div>
        <button type="button" class="icon-btn" id="btn-close-stations" aria-label="Close station list">${ICONS.close}</button>
      </div>

      <div class="sheet-body">
        <div class="groups" id="sheet-panel-station" role="tabpanel" aria-labelledby="sheet-tab-station">${stationGroups}</div>
        <div class="groups" id="sheet-panel-tasking" role="tabpanel" aria-labelledby="sheet-tab-tasking" hidden>${taskingGroups}</div>
        <div class="pouch" id="sheet-panel-pouch" role="tabpanel" aria-labelledby="sheet-tab-pouch" hidden>
          <p class="section-note">The diplomatic pouch: mixes you have saved for later, up to ${POUCH_LIMIT}. Stored only in this browser.</p>
          <div class="field-row">
            <input type="text" class="text-input" id="input-pouch" maxlength="32" placeholder="Name this mix" aria-label="Name for saved mix" autocomplete="off" />
            <button type="button" class="action-btn" id="btn-save-pouch">Save mix</button>
          </div>
          <div class="pouch-confirm" id="pouch-confirm" role="alertdialog" aria-labelledby="pouch-confirm-text" hidden>
            <p id="pouch-confirm-text"></p>
            <button type="button" class="action-btn" id="btn-pouch-replace">Replace</button>
            <button type="button" class="action-btn" id="btn-pouch-keep">Cancel</button>
          </div>
          <p class="section-note" id="pouch-count"></p>
          <div class="pouch-list" id="pouch-list" data-roving></div>
        </div>
      </div>

      <div class="sheet-foot">
        <button type="button" class="text-btn" id="btn-sheet-random">${ICONS.shuffle}<span>Surprise me</span><kbd>R</kbd></button>
        <button type="button" class="text-btn" id="btn-drawer-daily">${ICONS.calendar}<span>Today’s mix <span class="pill-sub">· selected by the Duty Officer</span></span></button>
      </div>
    </section>`;
}

function drawer(): string {
  const drumOptions = (Object.keys(DRUM_PATTERNS) as DrumPatternId[])
    .map((id) => `<option value="${id}">${DRUM_PATTERNS[id]}</option>`)
    .join('');

  const ambienceChoices = AMBIENCE_MODES.map(
    (id) => `<button type="button" class="choice-btn is-centered" data-ambience="${id}">${AMBIENCE_META[id].sliderLabel}</button>`
  ).join('');

  const worldChoice = (id: WorldId): string => {
    const w = WORLDS[id];
    const [a, b, c] = WORLD_SWATCH[id];
    return `
      <button type="button" class="choice-btn world-card" data-world="${id}">
        <span class="world-swatch" style="background: linear-gradient(90deg, ${a}, ${b} 55%, ${c})" aria-hidden="true"></span>
        <strong>${w.name}</strong>
        <span class="choice-sub">${w.subtitle}${w.kind === 'infinite' && BACKDROP_GROUPS[0].ids.indexOf(id) < 0 ? ' · endless' : ''}</span>
      </button>`;
  };
  const backdropGroups = BACKDROP_GROUPS.map((g, gi) => `
          <section class="control-section">
            <h2 class="section-heading" id="lbl-backdrops-${gi}">${g.name}</h2>
            ${g.note ? `<p class="section-note">${g.note}</p>` : ''}
            <div class="option-grid-2" role="group" aria-labelledby="lbl-backdrops-${gi}">${g.ids.map(worldChoice).join('')}</div>
          </section>`);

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

  return `
    <aside class="drawer" id="briefing-drawer" aria-label="Mix, backdrop and sprint" inert>
      <div class="drawer-header">
        <div class="seg" role="tablist" aria-label="Settings">
          <button type="button" role="tab" id="tab-sound" data-tab="sound" aria-controls="panel-sound">Mix</button>
          <button type="button" role="tab" id="tab-backdrop" data-tab="backdrop" aria-controls="panel-backdrop">Backdrop</button>
          <button type="button" role="tab" id="tab-timer" data-tab="timer" aria-controls="panel-timer">Sprint</button>
        </div>
        <button type="button" class="icon-btn" id="btn-close-drawer" aria-label="Close settings">${ICONS.close}</button>
      </div>

      <div class="drawer-body">
        <!-- MIX -->
        <div id="panel-sound" class="panel" role="tabpanel" aria-labelledby="tab-sound">
          <!-- v6.0: the controls only this station has come first -->
          <section class="control-section" id="station-mode-section" hidden>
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
          </section>
          <section class="control-section" id="desert-voices-section" hidden>
            <h2 class="section-heading" id="lbl-desert-voices">Desert voices</h2>
            <div class="option-grid-2 desert-voices-grid" role="group" aria-labelledby="lbl-desert-voices">
              ${DESERT_VOICES.map((v) => `<button type="button" class="choice-btn" data-desert-voice="${v.id}" aria-pressed="false">
                <strong>${v.label}</strong>
                <span class="choice-sub">${v.sub}</span>
              </button>`).join('')}
            </div>
            <div class="slider-row">
              <label class="slider-label-row" for="slider-desert-vocals">
                <span>Voices</span>
                <span class="slider-val" id="val-desert-vocals">Off</span>
              </label>
              <input type="range" id="slider-desert-vocals" min="0" max="100" step="1" />
            </div>
          </section>
          <section class="control-section" id="space-layers-section" hidden>
            <h2 class="section-heading" id="lbl-space-layers">Space Ambient layers</h2>
            <div class="space-presets" role="group" aria-label="Sound Lab presets">
              ${SPACE_PRESETS.map((p) => `<button type="button" class="pill-btn space-preset" data-space-preset="${p.id}" aria-pressed="false" title="${p.note}">${p.label}</button>`).join('')}
            </div>
            <div class="option-grid-2 space-layers" role="group" aria-labelledby="lbl-space-layers">
              ${SPACE_LAYER_ORDER.map((id) => `<button type="button" class="choice-btn" data-space-layer="${id}" aria-pressed="true">
                <strong>${SPACE_LAYER_META[id].label}<i class="layer-dot" data-layer-dot="${id}" aria-hidden="true"></i></strong>
                <span class="choice-sub">${SPACE_LAYER_META[id].sub}</span>
              </button>`).join('')}
            </div>
            <p class="section-note" id="space-layers-hint" hidden>All Space Ambient layers muted. Turn a layer back on to hear the station.</p>
          </section>

          <section class="control-section">
            <h2 class="section-heading">Shape</h2>
            ${SHAPE_SLIDERS.map(sliderRow).join('')}
          </section>

          <section class="control-section">
            <h2 class="section-heading" id="lbl-atmosphere">Atmosphere</h2>
            <div class="option-grid-3" role="group" aria-labelledby="lbl-atmosphere">${ambienceChoices}</div>
            ${sliderRow(ATMOS_SLIDER)}
          </section>




          <button type="button" class="fold" id="btn-fine-tune" aria-expanded="false" aria-controls="fine-tune">
            <span class="fold-name">Fine-tune</span>
            <span class="fold-now">Tone, tempo, layers, locks</span>
            ${ICONS.chevDown}
          </button>
          <div id="fine-tune" class="fold-body" hidden>


            <section class="control-section">
              <h2 class="section-heading">Tone &amp; tempo</h2>
              ${sliderRow(TONE_SLIDER)}
              <div class="slider-row">
                <label class="slider-label-row" for="slider-bpm">
                  <span>Tempo</span>
                  <span class="slider-val" id="val-bpm"></span>
                </label>
                <input type="range" id="slider-bpm" min="56" max="132" step="1" />
              </div>
            </section>

            <section class="control-section">
              <h2 class="section-heading">Layers</h2>
              <p class="section-note">Each slider is that part’s volume. Raise one and you will hear it straight away.</p>
              ${LAYER_SLIDERS.map(sliderRow).join('')}
              <div class="slider-row" id="choir-voice-row" hidden>
                <span class="slider-label-row" id="lbl-choir-voice">
                  <span>Choir voice</span>
                  <span class="slider-val" id="val-choir-voice">Classic</span>
                </span>
                <div class="option-grid-3" role="group" aria-labelledby="lbl-choir-voice">
                  ${CHOIR_VOICES.map((v) => `<button type="button" class="choice-btn is-centered" data-choir-voice="${v.id}" aria-pressed="false" title="${v.sub}">${v.label}</button>`).join('')}
                </div>
              </div>
              <div class="slider-row">
                <label class="slider-label-row" for="select-drum-pattern"><span>Drum pattern</span></label>
                <select class="styled-select" id="select-drum-pattern">${drumOptions}</select>
              </div>
            </section>

            <section class="control-section">
              <h2 class="section-heading" id="lbl-locks">Lock parts</h2>
              <p class="section-note">Lock the parts you love. A new variation (<kbd>N</kbd>) then rerolls only the rest.</p>
              <div class="lock-row" role="group" aria-labelledby="lbl-locks">
                <button type="button" class="lock-btn" role="switch" aria-checked="false" data-lock="chords"><span>Chords</span><span class="switch-knob" aria-hidden="true"></span></button>
                <button type="button" class="lock-btn" role="switch" aria-checked="false" data-lock="drums"><span>Beat</span><span class="switch-knob" aria-hidden="true"></span></button>
                <button type="button" class="lock-btn" role="switch" aria-checked="false" data-lock="melody"><span>Melody</span><span class="switch-knob" aria-hidden="true"></span></button>
              </div>
            </section>
          </div>

          <section class="control-section">
            <h2 class="section-heading">Save &amp; share</h2>
            <p class="section-note">The cable code is this piece’s number: the same code always composes the same music.</p>
            <div class="field-row">
              <input type="text" class="text-input mono" id="input-seed" maxlength="24" aria-label="Cable code" aria-describedby="seed-error" autocomplete="off" spellcheck="false" />
              <button type="button" class="action-btn" id="btn-apply-seed">Apply</button>
            </div>
            <p class="field-error" id="seed-error" role="alert" hidden></p>
            <div class="action-row">
              <button type="button" class="action-btn" id="btn-new-seed">New variation <kbd>N</kbd></button>
              <button type="button" class="action-btn" id="btn-copy-link">Copy share link</button>
              <button type="button" class="action-btn" id="btn-open-pouch">Save mix…</button>
            </div>
          </section>

          <div class="panel-foot">
            <button type="button" class="text-btn" id="btn-reset-mix">${ICONS.reset}<span>Reset whole mix</span></button>
          </div>
        </div>

        <!-- BACKDROP -->
        <div id="panel-backdrop" class="panel" role="tabpanel" aria-labelledby="tab-backdrop" hidden>
          <section class="control-section">
            ${switchRow('toggle-lowpower', 'Laptop saver', 'Lower resolution at 20 fps to keep the fan quiet')}
            ${switchRow('toggle-audioonly', 'Audio only', 'No backdrop at all, so the graphics card can rest')}
            <div id="wakelock-row" hidden>${switchRow('toggle-wakelock', 'Keep screen awake', 'The screen stays on while DipLoFi is in front and playing')}</div>
            ${switchRow('toggle-follow', 'Backdrop follows station', 'Each station brings its own world. Off keeps this one.')}
          </section>

${backdropGroups[0]}
${backdropGroups[1]}
${backdropGroups[2]}
          ${fieldLogSection()}<!-- deepField -->

          <section class="control-section" id="oncall-section" hidden>
            ${switchRow('toggle-oncall', 'Staffer on Duty', 'The work laptop and phone come to the beach. Shared links keep them.')}
          </section>

          <section class="control-section" id="pouchstrays-section" hidden>
            ${switchRow('toggle-pouchstrays', 'Postcards from the Pouch', 'Strays from moving day drift past out here too')}
          </section>

          <section class="control-section" id="desktheme-section" hidden>
            <h2 class="section-heading" id="lbl-desktheme">Desk screen</h2>
            <div class="option-grid-3" role="group" aria-labelledby="lbl-desktheme">
              <button type="button" class="choice-btn is-centered" data-desktheme="auto" title="Light by day, dark after dusk">Auto</button>
              <button type="button" class="choice-btn is-centered" data-desktheme="light">Light</button>
              <button type="button" class="choice-btn is-centered" data-desktheme="dark">Dark</button>
            </div>
          </section>

          <section class="control-section">
            <h2 class="section-heading" id="lbl-tod">Time of day</h2>
            <div class="option-grid-4" role="group" aria-labelledby="lbl-tod">
              ${todChoices.map((c) => `<button type="button" class="choice-btn is-centered" data-tod="${c.id}">${c.label}</button>`).join('')}
            </div>
            ${switchRow('toggle-skydrift', 'Living sky', 'The day drifts by: a full cycle every 24 minutes')}
          </section>

          <section class="control-section" id="weather-section">
            <h2 class="section-heading" id="lbl-weather">Weather</h2>
            <div class="option-grid-4" role="group" aria-labelledby="lbl-weather">
              ${weatherChoices.map((c) => `<button type="button" class="choice-btn is-centered" data-weather="${c.id}">${c.label}</button>`).join('')}
            </div>
          </section>

          <section class="control-section">
            <h2 class="section-heading">Display</h2>
            ${switchRow('toggle-crt', 'CRT scanlines', 'Subtle phosphor texture and vignette')}
          </section>
        </div>

        <!-- SPRINT -->
        <div id="panel-timer" class="panel" role="tabpanel" aria-labelledby="tab-timer" hidden>
          <div class="timer-card">
            <div class="timer-mode-label" id="timer-mode-label">Cable drafting sprint</div>
            <div class="timer-clock" id="timer-clock" role="timer" aria-live="off">25:00</div>
            <div class="timer-controls">
              <button type="button" class="action-btn is-primary" id="btn-timer-toggle">Start sprint</button>
              <button type="button" class="action-btn" id="btn-timer-reset" title="Reset timer" aria-label="Reset timer">${ICONS.reset}</button>
              <button type="button" class="action-btn" id="btn-timer-switch">Skip to break</button>
            </div>
            <div class="sprint-counter" id="sprint-count"></div>
          </div>

          <section class="control-section">
            <h2 class="section-heading" id="lbl-cadence">Cadence</h2>
            <div class="option-grid-2" role="group" aria-labelledby="lbl-cadence">
              <button type="button" class="choice-btn is-centered" data-cadence="25-5"><strong>25 / 5 min</strong><span class="choice-sub">Standard cable</span></button>
              <button type="button" class="choice-btn is-centered" data-cadence="50-10"><strong>50 / 10 min</strong><span class="choice-sub">Deep briefing</span></button>
              <button type="button" class="choice-btn is-centered" data-cadence="15-3"><strong>15 / 3 min</strong><span class="choice-sub">Quick cable</span></button>
              <button type="button" class="choice-btn is-centered" data-cadence="90-15"><strong>90 / 15 min</strong><span class="choice-sub">Summit session</span></button>
            </div>
            <p class="section-note">Sprint minutes, then break minutes. The chime rings even if the music is paused, and the countdown shows in the tab title.</p>
            <button type="button" class="action-btn" id="btn-timer-chime">Preview the chime</button>
          </section>

          <section class="control-section">
            <h2 class="section-heading">Winding down</h2>
            ${switchRow('toggle-handover', 'Handover note', 'Ease drums &amp; layers into a calm cadence in the final 30 s')}
            ${switchRow('toggle-quiet', 'Quiet hours (20 min)', 'Gradually fade energy, drums &amp; voices into a midnight hush', 'quiet-desc')}
          </section>
        </div>
      </div>
    </aside>`;
}

function helpSheet(): string {
  const row = (what: string, keys: string): string => `<div class="shortcut-row"><span>${what}</span><span>${keys}</span></div>`;
  return `
    <div class="modal-backdrop" id="shortcuts-modal" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" inert>
      <div class="modal-card" tabindex="-1" id="shortcuts-card">
        <div class="modal-head">
          <h2 class="modal-title" id="shortcuts-title">How DipLoFi works</h2>
          <button type="button" class="icon-btn" id="btn-close-shortcuts" aria-label="Close this guide">${ICONS.close}</button>
        </div>
        <ul class="help-lines">
          <li>Press play. The music and the view are composed live in your browser; nothing is streamed.</li>
          <li><b>Stations</b> are seventeen kinds of music, each with a post title. Press the station name to change station.</li>
          <li><b>Taskings</b> pick for you by what you are working on: a station, a mix and a view in one step.</li>
          <li><b>Mix</b> shapes the music: Energy, Journey and Atmosphere, with the rest under Fine-tune.</li>
          <li><b>Cable code</b> (like 26-DUBLIN-35921) is the number of this exact piece. The same code always composes the same music, so a code or a link shares a mix.</li>
        </ul>

        <h3 class="modal-sub">Glossary</h3>
        <dl class="glossary">
          <div><dt>Post</dt><dd>Where an officer is assigned. Here: a station’s nickname.</dd></div>
          <div><dt>Tasking</dt><dd>An assignment. Here: what you are working on.</dd></div>
          <div><dt>Cable</dt><dd>An official message between a post and headquarters.</dd></div>
          <div><dt>Duty Officer</dt><dd>Whoever is on call after hours. Here: picks one mix a day, the same for everyone.</dd></div>
          <div><dt>Pouch</dt><dd>The diplomatic bag. Here: your saved mixes.</dd></div>
          <div><dt>CODEL</dt><dd>A visiting congressional delegation.</dd></div>
          <div><dt>PCS</dt><dd>Permanent change of station: moving to the next post.</dd></div>
          <div><dt>BCL</dt><dd>Briefing checklist: the paper drafted before a principal’s meeting.</dd></div>
          <div><dt>NODIS</dt><dd>No distribution: for very few eyes.</dd></div>
        </dl>

        <h3 class="modal-sub">Keyboard shortcuts</h3>
        <div class="shortcut-list">
          ${row('Play / pause', '<kbd>Space</kbd>')}
          ${row('Mute instantly (boss key)', '<kbd>M</kbd>')}
          ${row('Duck the music for a knock at the door, and back', '<kbd>D</kbd>')}
          ${row('Previous / next station', '<kbd>[</kbd> <kbd>]</kbd>')}
          ${row('Jump to station 1 – 10', '<kbd>1</kbd> … <kbd>0</kbd>')}
          ${row(`Jump to station 11 – ${GENRE_ORDER.length}`, `<kbd>Shift</kbd> + <kbd>1</kbd> … <kbd>${GENRE_ORDER.length - 10}</kbd>`)}
          ${row('New variation of this station', '<kbd>N</kbd>')}
          ${row('Surprise me: a random station and mix', '<kbd>R</kbd>')}
          ${row('Undo the last change of mix', '<kbd>Z</kbd>')}
          ${row('Volume up / down', '<kbd>↑</kbd> <kbd>↓</kbd>')}
          ${row('Start / pause sprint', '<kbd>T</kbd>')}
          ${row('Mix, backdrop and sprint settings', '<kbd>C</kbd>')}
          ${row('Hide controls', '<kbd>H</kbd>')}
          ${row('Replay the opening (on 8-Bit Quest)', '<kbd>Q</kbd>')}<!-- questIntro -->
          ${row('Quick switcher', '<kbd>/</kbd> or <kbd>Ctrl</kbd> + <kbd>K</kbd>')}
          ${row('This guide', '<kbd>?</kbd>')}
        </div>

        <h3 class="modal-sub" id="help-whatsnew-title">What’s new</h3>
        <ul class="help-lines" id="help-whatsnew" aria-labelledby="help-whatsnew-title"></ul>

        <h3 class="modal-sub" id="help-trouble">Trouble?</h3>
        <ul class="help-lines">
          <li><b>No sound on an iPhone:</b> turn the volume up and press Play again. If the music stops when the screen locks, unlock and press Play: iPhones sometimes pause web audio when locked.</li>
          <li><b>Stutter or crackle:</b> turn on Laptop saver, or Audio only, in the Backdrop tab.</li>
          <li><b>Stuck after an update:</b> close DipLoFi and open it again.</li>
          <li><b>Blocked on a work network:</b> try the copy at myfspal.github.io/DipLoFi, or ask IT about the address.</li>
          <li><b>The screen keeps going dark:</b> turn on Keep screen awake in the Backdrop tab, where your browser offers it.</li>
        </ul>
        <div class="diag">
          <p class="diag-lead">Still stuck? Copy these details into your report. Nothing is sent until you send it yourself.</p>
          <label class="diag-opt"><input type="checkbox" id="diag-code" checked> Include the cable code (random; it helps reproduce the music)</label>
          <label class="diag-opt"><input type="checkbox" id="diag-gpu"> Include the graphics card’s full name</label>
          <pre class="diag-preview" id="diag-preview" tabindex="0" aria-label="Details to copy"></pre>
          <div class="diag-actions">
            <button type="button" class="action-btn" id="btn-copy-diag">Copy diagnostics</button>
            <a class="action-btn" id="link-report-github" href="https://github.com/myfspal/DipLoFi/issues/new?template=bug.yml" target="_blank" rel="noopener">Report on GitHub</a>
            <a class="action-btn" id="link-report-email" href="mailto:" hidden>Report by email</a>
          </div>
        </div>

        <h3 class="modal-sub">About</h3>
        <p class="help-about">DipLoFi is a free side project from <a href="https://www.myfspal.com/" target="_blank" rel="noopener">myFSpal</a>, independent tools for the Foreign Service community. Not affiliated with or endorsed by the U.S. Government.</p>
        <p class="help-about">Café Jazz’s piano is synthesized from overtone measurements of the <a href="https://archive.org/details/SalamanderGrandPianoV3" target="_blank" rel="noopener">Salamander Grand Piano V3</a> by Alexander Holm (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>). No recordings are downloaded.</p>
        <p class="help-links"><a href="https://www.myfspal.com/" target="_blank" rel="noopener">myFSpal</a><span aria-hidden="true">·</span><a href="https://github.com/myfspal/DipLoFi" target="_blank" rel="noopener">Source on GitHub</a><span aria-hidden="true">·</span><a href="https://github.com/myfspal/DipLoFi/blob/main/CHANGELOG.md" target="_blank" rel="noopener">Changelog</a><span aria-hidden="true">·</span><a href="#help-trouble" id="link-help-trouble">Report a problem</a></p>
        <p class="help-version"><span id="help-version"></span><button type="button" class="text-btn" id="btn-update-restart" hidden>Update ready: restart now</button></p>
      </div>
    </div>`;
}

/** The whole interface, built once. State is written into it afterwards by DipLoFiUI.sync(). */
export function skeleton(): string {
  return `
    ${landing()}

    <div class="workspace-hud" id="workspace-hud" role="main">
      <h1 class="vh" id="hud-title"></h1>
      <button type="button" class="zen-restore-btn" id="btn-zen-restore">
        ${ICONS.eyeOff}<span>Show controls</span><kbd>H</kbd><span class="count" id="zen-sprint" hidden></span>
      </button>
      <div class="audio-only-card hud-hideable" id="audio-only-card" hidden>
        ${logoMark('audio-only-mark')}
        <p class="audio-only-title">Audio only</p>
        <p class="audio-only-note">The backdrop is off and the graphics card is idle. The music, the timer and the shortcuts carry on.</p>
        <button type="button" class="text-btn" id="btn-audioonly-off">Show the backdrop</button>
      </div>
      <div class="bar-scrim hud-hideable" aria-hidden="true"></div>
      ${bar()}
      <!-- A stamp just earned: says so for a few seconds at the bottom right, then goes (src/ui/passportChip.ts). -->
      <div class="stamp-chip-wrap hud-hideable" aria-live="polite">
        <button type="button" class="stamp-chip" id="stamp-chip" hidden>
          ${ICONS.passport}<span class="stamp-chip-text"><span class="stamp-chip-what" id="stamp-chip-what"></span><span class="stamp-chip-sub" id="stamp-chip-sub">Diplomatic Passport</span></span>
        </button>
      </div>
    </div>

    ${stationsSheet()}
    ${drawer()}
    ${menu()}
    ${helpSheet()}

    <aside class="whatsnew-card" id="whatsnew-card" aria-labelledby="whatsnew-title" hidden>
      <div class="whatsnew-head">
        <h2 class="whatsnew-title" id="whatsnew-title">What’s new</h2>
        <button type="button" class="icon-btn" id="btn-whatsnew-close" aria-label="Close what’s new">${ICONS.close}</button>
      </div>
      <ul class="whatsnew-list" id="whatsnew-list"></ul>
    </aside>

    <div class="toast" id="toast">
      <span class="toast-text" id="toast-text" role="status" aria-live="polite"></span>
      <button type="button" class="toast-action" id="toast-action" hidden></button>
      <button type="button" class="icon-btn toast-close" id="toast-close" aria-label="Dismiss this message" hidden>${ICONS.close}</button>
    </div>
  `;
}
