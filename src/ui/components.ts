import type { DipLoFiAudioEngine } from '../audio/engine';
import { STYLES } from '../audio/styles';
import { MILESTONE_LINES, pickSprintLine } from '../dispatches';
import { onFieldLogFiled } from '../fieldLog'; // deepField
import {
  AMBIENCE_META,
  AmbienceModeId,
  AppState,
  CHOIR_VOICES,
  type ChoirVoiceId,
  decodeConfigFromHash,
  DESERT_VOICES,
  type DesertVoiceId,
  DipLoFiConfig,
  DrawerTab,
  DrumPatternId,
  encodeConfigToHash,
  GENRE_ORDER,
  GENRES,
  GenreId,
  isSpa,
  LockKey,
  PianoVoiceId,
  POUCH_LIMIT,
  sanitizeSeed,
  STATION_MODES,
  defaultStationStyle,
  DEFAULT_SPACE_LAYERS,
  SPACE_LAYER_META,
  SPACE_LAYER_ORDER,
  type SpaceLayerId,
  SKYLESS_WORLDS,
  StationStyleId,
  StationsView,
  Store,
  Tasking,
  TASKINGS,
  TimeOfDayId,
  WeatherId,
  WORLDS,
  WorldId,
  type DeskTheme,
} from '../state';
import { ICONS } from './icons';
import { setVia, track, trackError } from '../analytics'; // analytics
import { renderFieldLog } from './fieldLogView'; // deepField
import { ALL_SLIDERS, PctKey, skeleton, SPACE_PRESETS } from './markup';
import { CommandPalette } from './palette';
import { initRest, RestController } from './rest';
import { initRoving, setRovingStop } from './roving';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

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

export interface UIOptions {
  /** True when the opening mix is the one the previous visit ended on. */
  resumed: boolean;
  /** v6.0: the mix the previous visit ended on, when this visit opened on something else (a shared link). */
  lastConfig?: DipLoFiConfig | null;
}

export interface ToastOptions {
  /** A button in the toast, e.g. Undo. */
  action?: { label: string; run: () => void };
  /** Stays until dismissed or replaced: for things the listener has to act on. */
  persistent?: boolean;
}

/** A change that can be taken back once, and put forward again. */
interface UndoEntry {
  back: () => void;
  forth: () => void;
  /** The confirmation line once it has been taken back (`undone`) or put forward again. */
  describe: (undone: boolean) => string;
  undone: boolean;
}

const LOCK_LABELS: Record<LockKey, string> = { chords: 'Chords', drums: 'Beat', melody: 'Melody' };

const AUDIO_FAILED =
  'No sound: the browser would not start the audio. Check that this site is allowed to play sound and that speakers or headphones are connected, then press play again.';

/** How long a toast with an Undo button stays up. */
const UNDO_TOAST_MS = 8000;

/** Below this width the stations panel and the settings panel do not fit side by side. */
const SIDE_BY_SIDE = '(min-width: 1100px) and (min-height: 521px)';
/** Where an open panel lies over the playing bar (phones, and short landscape screens). */
const PANEL_COVERS_BAR = '(max-width: 760px), (max-height: 520px)';

/** The element that has focus, if it is a real control (not the page itself). */
function focusedControl(): HTMLElement | null {
  const a = document.activeElement;
  return a instanceof HTMLElement && a !== document.body ? a : null;
}


/** Worlds whose events happen low in the picture: the caption's darkness stays close to the caption (player.css). */
const LOW_WORLDS: ReadonlySet<string> = new Set(['studyWindow', 'pixelForest', 'packout', 'residence']);

/**
 * Layer sliders that would change nothing on a station that plays every part itself; they are hidden there.
 * Without `drumsLevel` the Drum pattern list and the Beat lock go too.
 */
const UNUSED_LAYERS: Partial<Record<GenreId, readonly PctKey[]>> = {
  jazz: ['chiptune'],
  packout: ['chiptune'],
  ambient: ['drumsLevel', 'chiptune'], // no beat: its six layers are in the Sound Lab, its far-off voice on Voices
  desert: ['vocals'], // top-level #desert-voices-section exposes the single Desert Voices slider
};
export class DipLoFiUI {
  private toastTimeout: number | null = null;
  private toastIsAudioNotice = false;
  private lastHeardGenre: GenreId | null = null;
  private timerInterval: number | null = null;
  private lastWhisper = '';
  private lastPouchKey = '';
  private lastPlayingIcon: boolean | null = null;
  private lastSilentIcon: boolean | null = null;
  private lastModeGenre: GenreId | null = null;
  private pinHintShown = false;
  private quietGenre: GenreId | null = null;
  private quietDimmed = false;
  /** When the music was paused during a Quiet Hours fade: the fade waits for the music. */
  private quietPausedAt: number | null = null;
  private undoEntry: UndoEntry | null = null;
  private lastMayRest: boolean | null = null;
  /** The name waiting for a yes or no to "Replace?". */
  private pouchPending: string | null = null;
  /** Where focus goes back to when each surface closes. */
  private returnTo: Record<'sheet' | 'drawer' | 'menu' | 'modal', HTMLElement | null> = { sheet: null, drawer: null, menu: null, modal: null };
  private popOutHandler: ((opener: HTMLElement) => void) | null = null;
  private passportHandler: ((opener: HTMLElement) => void) | null = null;
  private readonly rest: RestController;
  private readonly resumeHash: string;
  private readonly baseTitle = document.title;
  /** v6.0: the quick switcher (/ or Cmd/Ctrl+K). */
  readonly palette: CommandPalette;
  private labTimer: number | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly store: Store,
    private readonly audio: DipLoFiAudioEngine,
    private readonly options: UIOptions = { resumed: false }
  ) {
    this.resumeHash = encodeConfigToHash(this.store.get().config);
    this.root.innerHTML = skeleton();
    this.palette = new CommandPalette(this.root, this.store, () => this.store.updateUI({ menuOpen: false, stationsOpen: false, drawerOpen: false }));
    initRoving(this.root);
    this.bindEvents();
    this.rest = initRest(this.el('control-dock'), () => this.mayRest());
    this.sync(this.store.get());

    this.store.subscribe((state, changed) => this.sync(state, changed));
    onFieldLogFiled(() => renderFieldLog(this.store.get().config.world, this.store.get().config.seed)); // deepField
    this.timerInterval = window.setInterval(() => this.tickTimers(), 500);
    document.addEventListener('visibilitychange', () => this.tickTimers());
    for (const query of [SIDE_BY_SIDE, PANEL_COVERS_BAR]) {
      window.matchMedia(query).addEventListener('change', () => this.sync(this.store.get()));
    }
  }

  private el<T extends HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  /* ----------------------------------------------------------------------- *
   * Hook points for features built on top of this interface
   * ----------------------------------------------------------------------- */

  /**
   * The mini player ("pop out"). Its button sits in the playing bar between Sprint and Mix and stays
   * hidden until a handler is registered here. The handler gets the button, to return focus to.
   * Pass null to take the button away again (for example where the browser cannot do it).
   */
  registerPopOut(handler: ((opener: HTMLElement) => void) | null, label = 'Mini player'): void {
    this.popOutHandler = handler;
    this.el('popout-label').textContent = label;
    this.el('btn-popout').title = label; // the name shows as a tooltip where the bar has room for its icon only
    this.el('btn-popout').setAttribute('aria-label', label);
    this.el('btn-popout').hidden = !handler;
  }

  /**
   * The Passport. Its entry sits in the More menu under "Copy share link" and stays hidden until a
   * handler is registered here. The menu closes before the handler runs; the handler gets the More
   * button, to return focus to.
   */
  registerPassport(handler: ((opener: HTMLElement) => void) | null, label = 'Diplomatic Passport', sub = 'Your private record of posts served'): void {
    this.passportHandler = handler;
    this.el('passport-label').textContent = label;
    this.el('passport-sub').textContent = sub;
    this.el('btn-passport').hidden = !handler;
    this.el('btn-bar-passport').hidden = !handler;
  }

  /** A one-time note for a first. Shown once per browser, then never again. */
  private milestone(id: keyof typeof MILESTONE_LINES, prefix = '', delayMs = 0): boolean {
    if (!this.store.claimMilestone(id)) return false;
    const show = () => this.showToast(`${prefix}${MILESTONE_LINES[id]}`, 6000);
    if (delayMs > 0) window.setTimeout(show, delayMs);
    else show();
    return true;
  }

  /* ----------------------------------------------------------------------- *
   * Events
   * ----------------------------------------------------------------------- */

  private bindEvents(): void {
    const $ = <T extends HTMLElement>(id: string) => this.el<T>(id);

    // After a mouse or touch press, let go of the button so Space goes back to play/pause.
    // Keyboard activation (detail === 0) keeps focus where the keyboard user put it.
    this.root.addEventListener('click', (e) => {
      if (e.detail === 0) return;
      (e.target as HTMLElement).closest<HTMLElement>('button')?.blur();
    });

    // ---- Welcome screen: whatever is picked starts playing at once
    $('btn-tune-in').addEventListener('click', () => void this.enterAndPlay());
    $('btn-landing-taskings').addEventListener('click', () => this.openStations('tasking'));
    $('btn-landing-stations').addEventListener('click', () => this.openStations('station'));
    $('btn-landing-daily').addEventListener('click', () => this.dailyMix());
    $('btn-landing-random').addEventListener('click', () => this.randomDispatch());
    // v6.0: a returning listener who arrived on someone else's link can go back to their own last post
    $('btn-landing-resume').addEventListener('click', () => {
      const last = this.options.lastConfig;
      if (!last) return;
      setVia('button'); // analytics
      this.store.loadMix({ ...last, lowPower: this.store.get().config.lowPower });
      void this.enterAndPlay();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-genre]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setVia('button'); // analytics
        this.selectStation(btn.dataset.genre as GenreId);
        if (!this.store.get().hasEntered) void this.enterAndPlay();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tasking]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tasking = TASKINGS.find((t) => t.id === btn.dataset.tasking);
        if (tasking) this.pickTasking(tasking);
      });
    });

    // ---- Playing bar
    $('btn-play-pause').addEventListener('click', () => void this.togglePlayback());
    $('btn-prev-station').addEventListener('click', () => this.stepStation(-1));
    $('btn-next-station').addEventListener('click', () => this.stepStation(1));
    $('btn-station-list').addEventListener('click', () => {
      if (this.store.get().stationsOpen) this.store.updateUI({ stationsOpen: false });
      else this.openStations();
    });

    $('btn-mute').addEventListener('click', () => this.store.updateUI({ muted: !this.store.get().muted }));
    $('slider-volume').addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value) / 100;
      this.store.updateUI({ volume: val, muted: false, ducked: false });
    });

    $('btn-customize').addEventListener('click', () => this.toggleDrawer());
    $('btn-close-drawer').addEventListener('click', () => this.store.updateUI({ drawerOpen: false }));
    $('btn-timer-pill').addEventListener('click', () => {
      const s = this.store.get();
      if (s.drawerOpen && s.drawerTab === 'timer') this.store.updateUI({ drawerOpen: false });
      else this.openDrawer('timer');
    });
    $('btn-popout').addEventListener('click', () => this.popOutHandler?.($('btn-popout')));

    // ---- More menu
    // v6.0: the stations panel fades at its foot while there is more list below
    const sheetBody = this.root.querySelector<HTMLElement>('#stations-sheet .sheet-body');
    if (sheetBody) {
      const fade = (): void => { sheetBody.classList.toggle('can-scroll-more', sheetBody.scrollTop + sheetBody.clientHeight < sheetBody.scrollHeight - 4); };
      sheetBody.addEventListener('scroll', fade, { passive: true });
      window.addEventListener('resize', fade);
      this.store.subscribe((_s, changed) => { if (!changed || changed.has('stationsOpen') || changed.has('stationsView') || changed.has('pouches')) requestAnimationFrame(fade); });
    }

    // v6.0: the menu, the stations panel and the settings panel never stack: opening one puts the others away
    $('btn-more').addEventListener('click', () => {
      const open = !this.store.get().menuOpen;
      this.store.updateUI(open ? { menuOpen: true, stationsOpen: false, drawerOpen: false } : { menuOpen: false });
    });
    const fromMenu = (id: string, run: () => void): void => {
      $(id).addEventListener('click', () => {
        this.store.updateUI({ menuOpen: false });
        run();
      });
    };
    fromMenu('btn-share-code', () => void this.copyShareUrl());
    fromMenu('btn-passport', () => this.passportHandler?.($('btn-more')));
    $('btn-bar-passport').addEventListener('click', () => this.passportHandler?.($('btn-bar-passport')));
    fromMenu('btn-dock-random', () => this.randomDispatch());
    fromMenu('btn-zen-mode', () => this.store.updateUI({ zenMode: true, drawerOpen: false, stationsOpen: false }));
    fromMenu('btn-shortcuts', () => this.store.updateUI({ shortcutsOpen: true }));
    $('menu-lowpower').addEventListener('click', () => this.toggleLowPower());
    $('menu-audioonly').addEventListener('click', () => this.toggleAudioOnly());
    $('menu-wakelock').addEventListener('click', () => this.toggleKeepAwake());
    // A press anywhere else puts the menu away.
    document.addEventListener('pointerdown', (e) => {
      if (!this.store.get().menuOpen) return;
      const t = e.target as Node;
      if (!$('more-menu').contains(t) && !$('btn-more').contains(t)) this.store.updateUI({ menuOpen: false });
    });

    $('btn-zen-restore').addEventListener('click', () => this.store.updateUI({ zenMode: false }));

    // ---- Tab strips (the stations panel's three lists, the settings panel's three tabs)
    const tabStrip = (selector: string, choose: (btn: HTMLButtonElement) => void): void => {
      const tabs = Array.from(this.root.querySelectorAll<HTMLButtonElement>(selector));
      tabs.forEach((btn) => {
        btn.addEventListener('click', () => choose(btn));
        btn.addEventListener('keydown', (e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const next = tabs[(tabs.indexOf(btn) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          next.focus();
          next.click();
          e.preventDefault();
        });
      });
    };
    tabStrip('[data-tab]', (btn) => {
      this.store.updateUI({ drawerTab: btn.dataset.tab as DrawerTab });
      const body = this.root.querySelector<HTMLElement>('.drawer-body');
      if (body) body.scrollTop = 0;
    });
    tabStrip('[data-sheet-view]', (btn) => {
      this.store.updateUI({ stationsView: btn.dataset.sheetView as StationsView });
      const body = this.root.querySelector<HTMLElement>('.sheet-body');
      if (body) body.scrollTop = 0;
    });

    // ---- Stations panel
    $('btn-close-stations').addEventListener('click', () => this.store.updateUI({ stationsOpen: false }));
    $('btn-sheet-random').addEventListener('click', () => this.randomDispatch());
    $('btn-drawer-daily').addEventListener('click', () => this.dailyMix());

    $('btn-save-pouch').addEventListener('click', () => this.savePouch());
    $('input-pouch').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.savePouch();
    });
    $('input-pouch').addEventListener('input', () => this.askReplace(null));
    $('btn-pouch-replace').addEventListener('click', () => this.savePouch(true));
    $('btn-pouch-keep').addEventListener('click', () => {
      this.askReplace(null);
      if (this.rest.lastInputWasKeyboard()) $('input-pouch').focus();
    });
    $('pouch-list').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pouch]');
      if (!btn) return;
      const pouch = this.store.get().pouches[Number(btn.dataset.pouch)];
      if (!pouch) return;
      if (btn.dataset.action === 'delete') {
        const before = this.store.get().pouches;
        this.store.deletePouch(pouch.name);
        const after = this.store.get().pouches;
        this.offerUndo(`Removed from the pouch: ${pouch.name}.`, {
          back: () => this.store.updateUI({ pouches: before }),
          forth: () => this.store.updateUI({ pouches: after }),
          describe: (undone) => (undone ? `Restored: ${pouch.name} is back in the pouch.` : `Removed from the pouch again: ${pouch.name}.`),
        });
        return;
      }
      const cfg = decodeConfigFromHash(pouch.hash);
      if (!cfg) {
        this.showToast(`${pouch.name} could not be read. The seal was broken in transit.`, 4200);
        return;
      }
      setVia('favorite'); // analytics
      this.changeMix(() => {
        this.store.loadMix({ ...cfg, lowPower: this.store.get().config.lowPower });
        return `Pouch opened: ${pouch.name}. Contents as declared.`;
      });
      if (!this.store.get().hasEntered) void this.enterAndPlay();
    });

    // ---- Mixer: fine-tune, cable code, sharing
    $('btn-fine-tune').addEventListener('click', () => {
      const open = $('btn-fine-tune').getAttribute('aria-expanded') !== 'true';
      $('btn-fine-tune').setAttribute('aria-expanded', String(open));
      $('fine-tune').hidden = !open;
    });

    const seedInput = $<HTMLInputElement>('input-seed');
    const seedError = (message: string): void => {
      $('seed-error').textContent = message;
      $('seed-error').hidden = !message;
      seedInput.setAttribute('aria-invalid', String(!!message));
    };
    const applySeed = () => {
      const typed = seedInput.value.trim();
      const seed = sanitizeSeed(typed);
      const cur = this.store.get().config;
      if (!seed) {
        seedError(
          typed
            ? `“${typed.slice(0, 24)}” is not a cable code. Use letters, numbers, spaces and dashes, like 26-DUBLIN-35921.`
            : 'Type a cable code first, like 26-DUBLIN-35921.'
        );
        seedInput.value = cur.seed;
        seedInput.select();
        return;
      }
      seedError('');
      const hadLocks = cur.locks.chords || cur.locks.drums || cur.locks.melody;
      const dropped = seed !== typed.toUpperCase() ? ' Characters a code cannot carry were left out.' : '';
      seedInput.blur();
      this.changeMix(() => {
        this.store.updateConfig({ seed, layerSeeds: {}, locks: { chords: false, drums: false, melody: false } });
        return `Tuned to cable code ${seed}.${hadLocks ? ' Locks released: the whole piece follows the code.' : ''}${dropped}`;
      });
    };
    $('btn-apply-seed').addEventListener('click', applySeed);
    seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') applySeed();
    });
    seedInput.addEventListener('input', () => seedError(''));
    $('btn-new-seed').addEventListener('click', () => this.newVariation());
    $('btn-copy-link').addEventListener('click', () => void this.copyShareUrl());
    $('btn-open-pouch').addEventListener('click', () => this.openStations('pouch'));

    this.root.querySelectorAll<HTMLButtonElement>('[data-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.lock as LockKey;
        const locked = this.store.toggleLock(key);
        const label = LOCK_LABELS[key];
        this.showToast(locked ? `${label} locked. It stays as it is in the next variation.` : `${label} unlocked. It changes with the next variation.`);
      });
    });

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

    // Contextual station character (Felt/Grand on Piano, Nylon/Electric Piano on Bossa, etc.)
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
          const other = spec.options[1 - idx];
          this.store.updateConfig({ stationStyle: style, ...(opt.bpm && cfg.bpm === other.bpm ? { bpm: opt.bpm } : {}) });
        }
        this.showToast(opt.toast);
      });
    });

    // v6: Desert Acoustic's physically modeled dusk voices & throat chants
    this.root.querySelectorAll<HTMLButtonElement>('[data-desert-voice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.desertVoice as DesertVoiceId;
        const opt = DESERT_VOICES.find((v) => v.id === id);
        if (!opt) return;
        const cfg = this.store.get().config;
        const patch: Partial<DipLoFiConfig> = { desertVoice: id };
        if (cfg.vocals < 0.05) {
          patch.vocals = 0.6;
          this.store.updateConfig(patch);
          this.showToast(`Desert voices: ${opt.label}. Voices raised to 60%.`);
          return;
        }
        if (cfg.desertVoice === id) return;
        this.store.updateConfig(patch);
        this.showToast(opt.toast);
      });
    });
    $('slider-desert-vocals').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value) / 100;
      if (this.store.get().quietHours.active) {
        this.store.updateQuietHours({ active: false, startedAt: null, endsAt: null });
        this.showToast('Quiet hours ended. The mixer is yours again.');
      }
      this.store.updateConfig({ vocals: v });
    });

    // Global choir voice selector (Fine-tune -> Layers)
    this.root.querySelectorAll<HTMLButtonElement>('[data-choir-voice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.choirVoice as ChoirVoiceId;
        const opt = CHOIR_VOICES.find((v) => v.id === id);
        if (!opt) return;
        const cfg = this.store.get().config;
        const patch: Partial<DipLoFiConfig> = { choirVoice: id };
        if (cfg.vocals < 0.05) {
          patch.vocals = 0.55;
          this.store.updateConfig(patch);
          this.showToast(`Choir voice: ${opt.label}. Voices raised to 55%.`);
          return;
        }
        if (cfg.choirVoice === id) return;
        this.store.updateConfig(patch);
        this.showToast(opt.toast);
      });
    });

    // v6: Space Ambient's lab, five layers switched while it plays (no restart: see ambient.ts)
    this.root.querySelectorAll<HTMLButtonElement>('[data-space-layer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.spaceLayer as SpaceLayerId;
        const cfg = this.store.get().config;
        const cur = cfg.spaceLayers ?? DEFAULT_SPACE_LAYERS;
        const on = !cur[id];
        this.store.updateConfig({ spaceLayers: { ...cur, [id]: on } });
        this.showToast(`${SPACE_LAYER_META[id].label}: ${on ? 'on' : 'off'}.`);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-space-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = SPACE_PRESETS.find((x) => x.id === btn.dataset.spacePreset);
        if (!p) return;
        this.store.updateConfig({ spaceLayers: { ...p.layers } });
        this.showToast(`Sound Lab: ${p.label}. ${p.note}.`);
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
          this.showToast('Quiet hours ended. The mixer is yours again.');
        }
        this.store.updateConfig(patch);
      });
    });
    $('slider-bpm').addEventListener('input', (e) => {
      this.store.updateConfig({ bpm: Number((e.target as HTMLInputElement).value) });
    });
    $('select-drum-pattern').addEventListener('change', (e) => {
      const drumPattern = (e.target as HTMLSelectElement).value as DrumPatternId;
      const patch: Partial<DipLoFiConfig> = { drumPattern };
      // A pattern picked with the drums at zero would be silent: bring them up, as picking Rain brings up the rain.
      if (drumPattern !== 'auto' && drumPattern !== 'none' && this.store.get().config.drumsLevel < 0.05) patch.drumsLevel = 0.55;
      this.store.updateConfig(patch);
      if (patch.drumsLevel) this.showToast('Drums raised to 55% so the pattern can be heard.');
    });
    $('btn-reset-mix').addEventListener('click', () => {
      const meta = GENRES[this.store.get().config.genre];
      this.changeMix(() => {
        this.store.loadMix({ ...meta.defaultMix, bpm: meta.defaultBpm, stationStyle: defaultStationStyle(meta.id), spaceLayers: { ...DEFAULT_SPACE_LAYERS }, choirVoice: 'classic', desertVoice: 'journey', locks: { chords: false, drums: false, melody: false }, layerSeeds: {}, ...(STATION_MODES[meta.id]?.key === 'pianoVoice' ? { pianoVoice: 'felt' as const } : {}) });
        return `${meta.name}: the whole mix is back to station defaults. Status quo ante.`;
      });
    });

    // ---- Backdrop
    // A backdrop picked by hand lasts until the station changes: each station brings its own world
    // unless "Backdrop follows station" is switched off.
    const pin = (patch: Partial<DipLoFiConfig>) => {
      this.store.updateConfig(patch);
      if (this.store.get().followStation && !this.pinHintShown) {
        this.pinHintShown = true;
        this.showToast('Backdrop changed. Switch off “Backdrop follows station” to keep it.', 5000);
      }
    };
    this.root.querySelectorAll<HTMLButtonElement>('[data-world]').forEach((btn) => {
      btn.addEventListener('click', () => pin({ world: btn.dataset.world as WorldId }));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-desktheme]').forEach((btn) => {
      btn.addEventListener('click', () => this.store.updateUI({ deskTheme: btn.dataset.desktheme as DeskTheme }));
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
      this.showToast(next ? 'Living sky on. The day will drift by.' : 'Sky held at the chosen hour.');
    });
    $('toggle-follow').addEventListener('click', () => {
      const next = !this.store.get().followStation;
      this.store.updateUI({ followStation: next });
      this.showToast(next ? 'Each station brings its own backdrop.' : 'Backdrop pinned. It stays when you change station.');
    });
    $('toggle-crt').addEventListener('click', () => this.store.updateConfig({ crt: !this.store.get().config.crt }));
    $('toggle-oncall').addEventListener('click', () => this.store.updateConfig({ onCall: !this.store.get().config.onCall }));
    $('toggle-pouchstrays').addEventListener('click', () => {
      const next = !this.store.get().pouchStrays;
      this.store.updateUI({ pouchStrays: next });
      this.showToast(next ? 'Postcards from the Pouch: the strays from moving day may drift past.' : 'Only stars and stone out here now.');
    });
    $('toggle-lowpower').addEventListener('click', () => this.toggleLowPower());
    $('toggle-audioonly').addEventListener('click', () => this.toggleAudioOnly());
    $('toggle-wakelock').addEventListener('click', () => this.toggleKeepAwake());
    $('btn-audioonly-off').addEventListener('click', () => this.toggleAudioOnly());

    // ---- Sprint timer, Handover Note & Quiet Hours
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
      this.showToast(next ? 'Handover note on. Sprints resolve gently.' : 'Handover note off.');
    });
    $('toggle-quiet').addEventListener('click', () => this.toggleQuietHours());

    // ---- Guide and shortcuts
    $('btn-close-shortcuts').addEventListener('click', () => this.store.updateUI({ shortcutsOpen: false }));
    $('shortcuts-modal').addEventListener('click', (e) => {
      if (e.target === $('shortcuts-modal')) this.store.updateUI({ shortcutsOpen: false });
    });
    // Keep Tab inside the guide modal while allowing keyboard access to all links, checkboxes, and buttons inside it.
    $('shortcuts-modal').addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const modal = $('shortcuts-modal');
      const focusable = Array.from(
        modal.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || !modal.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !modal.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    });

    // ---- Toast
    $('toast-close').addEventListener('click', () => this.hideToast());
  }

  /* ----------------------------------------------------------------------- *
   * Actions (also used by keyboard shortcuts and media keys)
   * ----------------------------------------------------------------------- */

  async enterAndPlay(): Promise<void> {
    this.store.updateUI({ hasEntered: true, stationsOpen: false });
    await this.startAudio();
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
      await this.startAudio();
    }
  }

  /**
   * Starts the engine and checks that sound is really running. A browser that refuses (no audio
   * device, sound blocked for the site, a policy on a managed laptop) gets a message that stays up
   * and says what to try, instead of a play button that quietly flips back.
   */
  private async startAudio(): Promise<void> {
    this.store.updateUI({ isPlaying: true });
    const started = this.audio.start().catch(() => undefined);
    const slow = await Promise.race([started.then(() => false), new Promise<boolean>((r) => window.setTimeout(() => r(true), 4000))]);
    if (this.audio.playing) {
      if (this.toastIsAudioNotice) this.hideToast();
      this.noteHeard();
      return;
    }
    this.store.updateUI({ isPlaying: false });
    trackError('E_AUDIO_START', 'audio'); // v5 WO-0.4
    this.showToast(AUDIO_FAILED, 0, { persistent: true });
    this.toastIsAudioNotice = true;
    // The browser may yet answer (a permission prompt, a device waking up).
    if (slow) {
      void started.then(() => {
        if (!this.audio.playing) return;
        this.store.updateUI({ isPlaying: true });
        if (this.toastIsAudioNotice) this.hideToast();
        this.noteHeard();
      });
    }
  }

  /** Every station actually heard at least once earns the every-post note (after the station's own note). */
  private noteHeard(): void {
    const s = this.store.get();
    if (!s.isPlaying || !this.audio.playing || s.config.genre === this.lastHeardGenre) return;
    this.lastHeardGenre = s.config.genre;
    if (this.store.noteStationHeard(s.config.genre)) this.milestone('allStations', '', 2900);
  }

  /**
   * Runs a change that replaces the mix and, once the listener is past the welcome screen, says what
   * happened (the text `change` returns) with an Undo that puts the exact previous mix back.
   */
  private changeMix(change: () => string): void {
    const before = this.store.snapshotMix();
    const quietWas = this.store.get().quietHours.active;
    let message = change();
    if (quietWas && !this.store.get().quietHours.active) message += ' Quiet hours cancelled: the new mix plays at its own levels.';
    if (!this.store.get().hasEntered) return;
    const after = this.store.snapshotMix();
    const now = (): string => {
      const c = this.store.get().config;
      return `${GENRES[c.genre].name} · ${c.seed}`;
    };
    this.offerUndo(message, {
      back: () => this.store.restoreMix(before),
      forth: () => this.store.restoreMix(after),
      describe: (undone) => `${undone ? 'Restored' : 'Redone'}: ${now()}.`,
    });
  }

  private offerUndo(message: string, entry: Omit<UndoEntry, 'undone'>): void {
    this.undoEntry = { ...entry, undone: false };
    this.showToast(message, UNDO_TOAST_MS, { action: { label: 'Undo', run: () => this.undo() } });
  }

  /** Takes back the last change of mix (or puts it forward again): one level, as a toggle. */
  undo(): void {
    const entry = this.undoEntry;
    if (!entry) {
      if (this.store.get().hasEntered) this.showToast('Nothing to undo. The record is clean.');
      return;
    }
    const quietWas = this.store.get().quietHours.active;
    if (entry.undone) entry.forth();
    else entry.back();
    entry.undone = !entry.undone;
    const quietNote = quietWas && !this.store.get().quietHours.active ? ' Quiet hours cancelled.' : '';
    this.showToast(entry.describe(entry.undone) + quietNote, UNDO_TOAST_MS, {
      action: { label: entry.undone ? 'Redo' : 'Undo', run: () => this.undo() },
    });
  }

  selectStation(genre: GenreId): void {
    this.changeMix(() => {
      this.store.selectGenre(genre);
      return `${GENRES[genre].name} · ${GENRES[genre].postTitle}`;
    });
  }

  /** v6.0, the Passport's bid list: tune straight into a post not yet served ("New posting: ..." with Undo). */
  postTo(genre: GenreId): void {
    setVia('button'); // analytics
    this.changeMix(() => {
      this.store.selectGenre(genre);
      return `New posting: ${GENRES[genre].postTitle}`;
    });
    const s = this.store.get();
    if (!s.hasEntered) void this.enterAndPlay();
    else if (!s.isPlaying) void this.togglePlayback();
  }

  stepStation(delta: number): void {
    setVia(delta > 0 ? 'next' : 'previous'); // analytics
    const i = GENRE_ORDER.indexOf(this.store.get().config.genre);
    this.selectStation(GENRE_ORDER[(i + delta + GENRE_ORDER.length) % GENRE_ORDER.length]);
  }

  private pickTasking(tasking: Tasking): void {
    setVia('tasking', tasking.id); // analytics
    this.changeMix(() => {
      const { cadence } = this.store.applyTasking(tasking);
      const [f, b] = tasking.cadence;
      const sprint = cadence === 'set' ? ` Sprint set to ${f}/${b}.` : cadence === 'kept' ? ` Your sprint under way is left as it is (this tasking runs ${f}/${b}).` : '';
      return `${tasking.label}: ${GENRES[tasking.genre].name} · ${GENRES[tasking.genre].postTitle}.${sprint}`;
    });
    if (!this.store.get().hasEntered) void this.enterAndPlay();
  }

  /** "Today's mix": the one the Duty Officer selected, the same for everyone today. */
  private dailyMix(): void {
    setVia('daily'); // analytics
    this.changeMix(() => `Today’s mix, selected by the Duty Officer: ${this.store.applyDailyCable()}`);
    if (!this.store.get().hasEntered) void this.enterAndPlay();
  }

  newVariation(): void {
    const cfg = this.store.get().config;
    const locks = cfg.locks;
    const beatless = (UNUSED_LAYERS[cfg.genre] ?? []).includes('drumsLevel');
    const activeKeys: LockKey[] = beatless ? ['chords', 'melody'] : ['chords', 'drums', 'melody'];
    const lockedCount = activeKeys.filter((k) => locks[k]).length;
    if (lockedCount === activeKeys.length) {
      this.showToast(`All ${activeKeys.length} parts are locked. The delegation refuses to budge: unlock one for a new variation.`, 3600);
      return;
    }
    this.changeMix(() => {
      const seed = this.store.mutateVariation();
      return lockedCount > 0 ? `New variation, locked parts kept: ${seed}. Reshuffle approved.` : `New variation: ${seed}`;
    });
  }

  /** "Surprise me": a random station and mix. */
  randomDispatch(): void {
    setVia('random'); // analytics
    const was = this.store.get().config;
    this.changeMix(() => {
      this.store.randomizeAll();
      const g = GENRES[this.store.get().config.genre];
      return `Surprise: ${g.name} · ${g.postTitle}. You left ${GENRES[was.genre].name} · ${was.seed}.`;
    });
    const s = this.store.get();
    if (!s.hasEntered) void this.enterAndPlay();
    else if (!s.isPlaying) void this.togglePlayback();
  }

  toggleTimer(): void {
    const t = this.store.get().timer;
    if (t.running) {
      const remaining = t.endsAt ? Math.max(1, Math.ceil((t.endsAt - Date.now()) / 1000)) : t.remainingSeconds;
      this.store.updateTimer({ running: false, endsAt: null, remainingSeconds: remaining });
    } else {
      this.store.updateTimer({ running: true, endsAt: Date.now() + t.remainingSeconds * 1000 });
      this.audio.unlock(); // a gesture: the chime at the end can sound even if the music is never played
      if (t.mode === 'focus' && t.remainingSeconds === t.focusMinutes * 60) this.showToast(pickSprintLine('start'), 4200);
    }
  }

  toggleQuietHours(): void {
    const s = this.store.get();
    if (s.quietHours.active) {
      // Cancelling puts back what the fade took away (the sky too, if it is still the fade's midnight);
      // finishing leaves the hush in place.
      const q = s.quietHours;
      this.store.updateQuietHours({ active: false, startedAt: null, endsAt: null, hushed: false });
      const patch: Partial<DipLoFiConfig> = { energy: q.startEnergy, drumsLevel: q.startDrums, vocals: q.startVocals };
      if (this.quietDimmed && q.startTimeOfDay && s.config.timeOfDay === 'midnight') patch.timeOfDay = q.startTimeOfDay;
      this.store.updateConfig(patch);
      this.quietPausedAt = null;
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
      startTimeOfDay: s.config.timeOfDay,
      hushed: false,
    });
    this.quietGenre = s.config.genre;
    this.quietDimmed = false;
    this.quietPausedAt = s.isPlaying ? null : now;
    this.showToast(`Quiet hours started. Music and lights easing down over ${s.quietHours.durationMinutes} min.`, 4200);
  }

  /** The hallway knock: the music drops well down for a word at the door, and D brings it back. */
  toggleDuck(): void {
    const next = !this.store.get().ducked;
    this.store.updateUI({ ducked: next });
    this.showToast(next ? 'Music ducked for the knock at the door. D brings it back.' : 'Music back up. As you were.');
  }

  private toggleAudioOnly(): void {
    const next = !this.store.get().audioOnly;
    this.store.updateUI({ audioOnly: next });
    this.showToast(next ? 'Audio only. The backdrop is off; the music plays on.' : 'Backdrop back on.');
  }

  private toggleLowPower(): void {
    const next = !this.store.get().config.lowPower;
    this.store.updateConfig({ lowPower: next });
    this.showToast(next ? 'Laptop saver on. Lower resolution, quieter fan.' : 'Laptop saver off. Full visual detail.');
  }

  private toggleKeepAwake(): void {
    const next = !this.store.get().keepAwake;
    this.store.updateUI({ keepAwake: next });
    this.showToast(next ? 'Keep screen awake: on while DipLoFi is in front and playing.' : 'The screen sleeps as usual again.');
  }

  /* ---- Space Ambient's Sound Lab: live activity dots ---------------------- */

  /** While the Mix tab shows the lab and the music plays, a dot on each layer's switch follows its level. */
  private syncLabMeter(on: boolean): void {
    if (on && this.labTimer === null) {
      const tick = (): void => {
        const a = this.audio.spaceActivity();
        this.root.querySelectorAll<HTMLElement>('[data-layer-dot]').forEach((dot) => {
          const v = a ? a[dot.dataset.layerDot as SpaceLayerId] : 0;
          dot.style.setProperty('--level', v.toFixed(2));
          dot.classList.toggle('is-live', v > 0.08);
        });
      };
      tick();
      this.labTimer = window.setInterval(tick, 160);
    } else if (!on && this.labTimer !== null) {
      window.clearInterval(this.labTimer);
      this.labTimer = null;
      this.root.querySelectorAll<HTMLElement>('[data-layer-dot]').forEach((dot) => { dot.classList.remove('is-live'); dot.style.setProperty('--level', '0'); });
    }
  }

  /* ---- Panels ------------------------------------------------------------ */

  /** Opens the stations panel on one of its three lists (the last one used when none is named). */
  openStations(view?: StationsView): void {
    const s = this.store.get();
    this.store.updateUI({
      stationsOpen: true,
      stationsView: view ?? s.stationsView,
      menuOpen: false,
      zenMode: false,
      drawerOpen: false,
    });
  }

  private openDrawer(tab?: DrawerTab): void {
    const s = this.store.get();
    this.store.updateUI({
      drawerOpen: true,
      drawerTab: tab ?? s.drawerTab,
      menuOpen: false,
      zenMode: false,
      stationsOpen: false,
    });
  }

  /** The settings panel (Mix, Backdrop, Sprint): the C key and the Mix button. */
  toggleDrawer(): void {
    if (this.store.get().drawerOpen) this.store.updateUI({ drawerOpen: false });
    else this.openDrawer();
  }

  /**
   * Esc, for the small things this class owns. True when something was dismissed, so the caller's
   * own ladder (guide, panels, hidden controls) stops there.
   */
  dismissTransient(): boolean {
    if (this.pouchPending === null) return false;
    this.askReplace(null);
    this.el('input-pouch').focus();
    return true;
  }

  /* ---- Saved mixes ("pouch") ---------------------------------------------- */

  /** Shows or clears the "Replace?" question for a name that is already in the pouch. */
  private askReplace(name: string | null): void {
    this.pouchPending = name;
    this.el('pouch-confirm').hidden = name === null;
    if (name !== null) {
      this.el('pouch-confirm-text').textContent = `“${name}” is already in the pouch. Replace it with this mix?`;
      this.el('btn-pouch-replace').focus();
    }
  }

  private savePouch(confirmed = false): void {
    const input = this.el<HTMLInputElement>('input-pouch');
    const s = this.store.get();
    const cfg = s.config;
    const name = Store.pouchName(input.value) || `${GENRES[cfg.genre].shortName} · ${cfg.seed}`;
    if (!confirmed && s.pouches.some((p) => p.name === name)) {
      this.askReplace(name);
      return;
    }
    this.askReplace(null);
    if (!this.store.savePouch(name)) return;
    track('diplofi_favorite_save', { station: cfg.genre }); // analytics
    input.value = '';
    if (!this.milestone('firstPouch', `Saved: ${name}. `)) {
      this.showToast(`Saved to the pouch: ${name}. Courier departs on your next visit.`, 3600);
    }
  }

  /* ---- Timers ------------------------------------------------------------ */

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
    const { config, isPlaying } = this.store.get();
    const { active, startedAt, endsAt } = this.store.get().quietHours;
    if (!active || !startedAt || !endsAt) {
      this.quietPausedAt = null;
      return;
    }
    const now = Date.now();
    // The fade follows the music: paused music holds it where it is, and it picks up on play.
    if (!isPlaying) {
      if (this.quietPausedAt === null) this.quietPausedAt = now;
      this.el('quiet-desc').textContent = `Paused with the music · ${formatClock(Math.max(0, (endsAt - this.quietPausedAt) / 1000))} left`;
      return;
    }
    if (this.quietPausedAt !== null) {
      const held = now - this.quietPausedAt;
      this.quietPausedAt = null;
      this.store.updateQuietHours({ startedAt: startedAt + held, endsAt: endsAt + held });
      return;
    }
    // A new station brings its own levels: carry on fading from those, not from the old station's.
    if (config.genre !== this.quietGenre) {
      this.quietGenre = config.genre;
      this.store.updateQuietHours({ startEnergy: config.energy, startDrums: config.drumsLevel, startVocals: config.vocals });
    }
    const quietHours = { ...this.store.get().quietHours, startedAt, endsAt };
    const total = Math.max(1, quietHours.endsAt - quietHours.startedAt);
    const p = Math.max(0, Math.min(1, (now - quietHours.startedAt) / total));
    const energy = Math.max(0.08, quietHours.startEnergy * (1 - p * 0.85));
    const drumsLevel = quietHours.startDrums * Math.pow(1 - p, 1.35);
    const vocals = quietHours.startVocals * Math.max(0.15, 1 - p * 0.85);
    const patch: Partial<DipLoFiConfig> = {};
    // Small steps are skipped while fading; the last step lands exactly on the hush (drums at 0, not 1%).
    const step = p >= 1 ? 0 : 0.01;
    if (Math.abs(energy - config.energy) > step || (p >= 1 && energy !== config.energy)) patch.energy = energy;
    if (Math.abs(drumsLevel - config.drumsLevel) > step || (p >= 1 && drumsLevel !== config.drumsLevel)) patch.drumsLevel = drumsLevel;
    if (Math.abs(vocals - config.vocals) > step || (p >= 1 && vocals !== config.vocals)) patch.vocals = vocals;
    // Halfway through, the sky goes to midnight once; after that the listener's own choice stands.
    if (p > 0.5 && !this.quietDimmed) {
      this.quietDimmed = true;
      if (config.timeOfDay !== 'midnight') patch.timeOfDay = 'midnight';
    }
    if (Object.keys(patch).length > 0) this.store.updateConfig(patch, false);

    // Refresh remaining minutes text in UI
    const leftSec = Math.max(0, (quietHours.endsAt - now) / 1000);
    this.el('quiet-desc').textContent = p >= 1 ? 'Midnight hush reached.' : `Fading into quiet hush · ${formatClock(leftSec)} left`;
    if (p >= 1) {
      this.store.updateQuietHours({ active: false, startedAt: null, endsAt: null, hushed: true });
      this.showToast('Quiet hours complete. The building is asleep.', 5000);
    }
  }

  /** Hands the link to the phone's share sheet where there is one, otherwise copies it. */
  private async copyShareUrl(): Promise<void> {
    const cfg = this.store.get().config;
    const url = `${window.location.origin}${window.location.pathname}${encodeConfigToHash(cfg)}`;
    const copied = (): void => {
      track('diplofi_share_copy', { station: cfg.genre }); // analytics
      if (!this.milestone('firstLink', `Link copied: ${cfg.seed}. `)) {
        this.showToast(`Link copied: ${cfg.seed}. Share it through official channels.`, 3200);
      }
    };
    if (typeof navigator.share === 'function' && window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      try {
        await navigator.share({ title: `DipLoFi · ${GENRES[cfg.genre].name}`, url });
        track('diplofi_share_copy', { station: cfg.genre }); // analytics
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return; // the listener closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      copied();
    } catch {
      this.showToast('Copy the address bar: the link there is this exact mix.', 4200);
    }
  }

  /* ---- Toast -------------------------------------------------------------- */

  showToast(message: string, ms = 2600, opts: ToastOptions = {}): void {
    const el = this.el('toast');
    if (!el || !message) return;
    this.el('toast-text').textContent = message;
    const action = this.el<HTMLButtonElement>('toast-action');
    action.hidden = !opts.action;
    action.textContent = opts.action?.label ?? '';
    action.onclick = opts.action ? opts.action.run : null;
    this.el('toast-close').hidden = !opts.persistent;
    el.classList.toggle('is-persistent', !!opts.persistent);
    el.classList.add('is-visible');
    document.body.classList.add('toast-up');
    document.body.style.setProperty('--toast-foot', `${el.offsetTop + el.offsetHeight}px`); // on a phone the stamp chip waits below it
    this.toastIsAudioNotice = false;
    if (this.toastTimeout !== null) clearTimeout(this.toastTimeout);
    this.toastTimeout = opts.persistent ? null : window.setTimeout(() => this.hideToast(), ms);
  }

  private hideToast(): void {
    const el = this.el('toast');
    if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    el.classList.remove('is-visible', 'is-persistent');
    document.body.classList.remove('toast-up');
    this.el('toast-action').hidden = true;
    this.el('toast-close').hidden = true;
    this.toastIsAudioNotice = false;
    if (this.toastTimeout !== null) clearTimeout(this.toastTimeout);
    this.toastTimeout = null;
  }

  /* ----------------------------------------------------------------------- *
   * State → DOM
   * ----------------------------------------------------------------------- */

  /** The bar may dim to the resting line only while music plays and nothing is open. */
  private mayRest(): boolean {
    const s = this.store.get();
    return s.hasEntered && s.isPlaying && !s.zenMode && !s.drawerOpen && !s.stationsOpen && !s.menuOpen && !s.shortcutsOpen && !this.palette.isOpen;
  }

  private syncTimerUI(state: AppState): void {
    const { timer, quietHours } = state;
    const $ = <T extends HTMLElement>(id: string) => this.el<T>(id);
    const idle = !timer.running && timer.mode === 'focus' && timer.remainingSeconds === timer.focusMinutes * 60;
    const clock = formatClock(timer.remainingSeconds);
    const pill = $('btn-timer-pill');
    pill.classList.toggle('is-running', timer.running || quietHours.active);
    pill.classList.toggle('has-count', !idle);
    const count = `${timer.mode === 'break' ? 'Break ' : ''}${clock}`;
    $('hud-timer-label').textContent = idle ? (quietHours.active ? 'Quiet' : 'Sprint') : `${count}${quietHours.active ? ' · Quiet' : ''}`;
    pill.setAttribute(
      'aria-label',
      `${idle ? 'Sprint timer' : `${timer.mode === 'focus' ? 'Sprint' : 'Break'}, ${clock} ${timer.running ? 'left' : 'left, paused'}`}${quietHours.active ? ', quiet hours on' : ''}. Open sprint settings`
    );
    // The countdown stays in view when the bar is resting or hidden.
    $('slim-sprint').hidden = !timer.running;
    $('slim-sprint-count').textContent = count;
    $('zen-sprint').hidden = !timer.running;
    $('zen-sprint').textContent = count;

    const title = timer.running
      ? `${clock} · ${timer.mode === 'focus' ? 'Sprint' : 'Break'} — DipLoFi`
      : this.baseTitle;
    if (document.title !== title) document.title = title;

    $('toggle-handover').setAttribute('aria-checked', String(timer.handoverNote));

    $('timer-mode-label').textContent = timer.mode === 'focus' ? 'Cable drafting sprint' : 'Diplomatic tea break';
    $('timer-clock').textContent = clock;
    $('btn-timer-toggle').textContent = timer.running ? 'Pause' : timer.mode === 'focus' ? 'Start sprint' : 'Start break';
    $('btn-timer-switch').textContent = timer.mode === 'focus' ? 'Skip to break' : 'Back to sprint';
    $('sprint-count').textContent = `Sprints completed today: ${timer.completedSprints}`;
    const cadence = `${timer.focusMinutes}-${timer.breakMinutes}`;
    this.root.querySelectorAll<HTMLButtonElement>('[data-cadence]').forEach((btn) => {
      const active = btn.dataset.cadence === cadence;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  /**
   * Opens or closes one of the surfaces and looks after focus: in when it was opened from the
   * keyboard, and back to whatever opened it when it is closed from the keyboard.
   */
  private syncSurface(key: 'sheet' | 'drawer' | 'menu' | 'modal', el: HTMLElement, open: boolean, focusIn: () => HTMLElement | null, fallback?: HTMLElement): void {
    const wasOpen = el.classList.contains('is-open');
    el.classList.toggle('is-open', open);
    el.toggleAttribute('inert', !open);
    if (open && !wasOpen) {
      const opener = focusedControl();
      // A menu item is no place to come back to: its menu closes as this opens.
      this.returnTo[key] = opener && !opener.closest('#more-menu') ? opener : fallback ?? null;
      const byKeyboard = this.rest.lastInputWasKeyboard();
      window.setTimeout(() => {
        const target = focusIn();
        if (!target) return;
        if (byKeyboard || key === 'modal' || key === 'menu') target.focus();
        else target.scrollIntoView({ block: 'nearest' });
      }, 60);
    } else if (!open && wasOpen) {
      const back = this.returnTo[key];
      this.returnTo[key] = null;
      const focusIsLost = el.contains(document.activeElement) || document.activeElement === document.body;
      if (!focusIsLost) return;
      if (back && back.isConnected && !back.closest('[inert]') && this.rest.lastInputWasKeyboard()) back.focus({ preventScroll: true });
      else (document.activeElement as HTMLElement | null)?.blur?.();
    }
  }

  private sync(state: AppState, changed?: Set<string>): void {
    const $ = <T extends HTMLElement>(id: string) => this.el<T>(id);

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
    const tasking = state.taskingId ? TASKINGS.find((t) => t.id === state.taskingId) : undefined;
    const coversBar = window.matchMedia(PANEL_COVERS_BAR).matches && (state.drawerOpen || state.stationsOpen);

    document.body.classList.toggle('crt-enabled', config.crt);
    document.body.classList.toggle('has-entered', state.hasEntered);
    document.body.classList.toggle('zen-mode', state.zenMode && state.hasEntered);
    document.body.classList.toggle('drawer-is-open', state.drawerOpen);
    document.body.classList.toggle('sheet-is-open', state.stationsOpen);
    document.body.classList.toggle('world-far', config.world === 'farStation'); // the shuttle's sill and pouch show past the scrim
    document.body.classList.toggle('world-border', config.world === 'borderPost'); // the crossing's events show past the scrim
    document.body.classList.toggle('world-low', LOW_WORLDS.has(config.world)); // and so do the events of these four

    // ---- Welcome screen
    $('landing-overlay').classList.toggle('is-hidden', state.hasEntered);
    $('landing-overlay').toggleAttribute('inert', state.hasEntered || state.shortcutsOpen);
    const resuming = this.options.resumed && encodeConfigToHash(config) === this.resumeHash;
    $('tune-in-label').textContent = `${resuming ? 'Resume' : 'Play'} ${meta.name}`;
    $('tune-in-what').textContent = resuming ? `${tasking ? `${tasking.label} · ` : ''}${meta.postTitle} · where you left off` : meta.postTitle;
    const last = this.options.lastConfig;
    const offerLast = !!last && !state.hasEntered && encodeConfigToHash(last) !== encodeConfigToHash(config);
    $('btn-landing-resume').hidden = !offerLast;
    if (offerLast && last) $('landing-resume-label').textContent = `${GENRES[last.genre].name} · ${GENRES[last.genre].postTitle}`;
    const world = WORLDS[config.world];
    const when = config.timeOfDay === 'dawn' ? 'This morning’s' : config.timeOfDay === 'golden' ? 'This evening’s' : 'Tonight’s';
    $('landing-view').textContent = `${when} view: ${world.view ?? `${world.name}, ${world.subtitle.charAt(0).toLowerCase()}${world.subtitle.slice(1)}`}`;

    // ---- Playing bar
    this.noteHeard();
    $('workspace-hud').classList.toggle('is-visible', state.hasEntered);
    $('workspace-hud').toggleAttribute('inert', !state.hasEntered || state.shortcutsOpen);
    // The docked mini player sits outside the app's regions: it waits behind the guide too.
    document.querySelector('.mini-dock')?.toggleAttribute('inert', state.shortcutsOpen);
    $('control-dock').toggleAttribute('inert', coversBar);
    $('hud-title').textContent = `DipLoFi, ${state.isPlaying ? 'playing' : 'paused on'} ${meta.name}`;

    $('tuner-name').textContent = meta.name;
    $('tuner-post').textContent = meta.postTitle;
    $('tuner-tasking').hidden = !tasking;
    $('tuner-tasking').textContent = tasking ? `Tasking · ${tasking.label}` : '';
    const stationBtn = $('btn-station-list');
    stationBtn.setAttribute('aria-expanded', String(state.stationsOpen));
    stationBtn.setAttribute(
      'aria-label',
      `Change station. Now ${state.isPlaying ? 'playing' : 'paused on'} ${meta.name}, ${meta.postTitle}${tasking ? `, for the tasking ${tasking.label}` : ''}`
    );
    $('slim-name').textContent = meta.name;
    $('slim-post').textContent = meta.postTitle;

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
    muteBtn.setAttribute('aria-label', state.muted ? 'Unmute' : 'Mute');

    const volSlider = $<HTMLInputElement>('slider-volume');
    if (document.activeElement !== volSlider) volSlider.value = String(Math.round(state.volume * 100));
    volSlider.setAttribute('aria-valuetext', state.muted ? 'Muted' : `${Math.round(state.volume * 100)}%${state.ducked ? ', ducked' : ''}`);
    volSlider.closest('.vol')?.classList.toggle('is-ducked', state.ducked);
    this.fill(volSlider);

    // ---- Stations panel
    const markCurrent = (selector: string, isCurrent: (btn: HTMLButtonElement) => boolean): void => {
      this.root.querySelectorAll<HTMLButtonElement>(selector).forEach((btn) => {
        const current = isCurrent(btn);
        btn.classList.toggle('is-current', current);
        if (current) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute('aria-current');
        const group = btn.closest<HTMLElement>('[data-roving]');
        // Each group's Tab stop is its current row when it has one.
        if (current && group && !group.contains(document.activeElement)) setRovingStop(group, btn);
      });
    };
    markCurrent('.row[data-genre]', (btn) => btn.dataset.genre === config.genre);
    markCurrent('.row[data-tasking]', (btn) => btn.dataset.tasking === state.taskingId);

    this.root.querySelectorAll<HTMLButtonElement>('[data-sheet-view]').forEach((btn) => {
      const active = btn.dataset.sheetView === state.stationsView;
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
      $(`sheet-panel-${btn.dataset.sheetView}`).hidden = !active;
    });
    if (!state.stationsOpen || state.stationsView !== 'pouch') {
      if (this.pouchPending !== null) this.askReplace(null);
    }

    const sheet = $('stations-sheet');
    const sheetWasOpen = sheet.classList.contains('is-open');
    this.syncSurface('sheet', sheet, state.stationsOpen, () => {
      if (state.stationsView === 'pouch') return $('input-pouch');
      const panel = $(`sheet-panel-${state.stationsView}`);
      return panel.querySelector<HTMLElement>('.row.is-current') ?? panel.querySelector<HTMLElement>('.row');
    });
    // Changing list while the panel is open (Save mix… from the mixer) goes to the name field.
    if (state.stationsOpen && sheetWasOpen && changed?.has('stationsView') && state.stationsView === 'pouch' && !sheet.contains(document.activeElement)) {
      $('input-pouch').focus();
    }

    // ---- Settings panel
    this.syncSurface('drawer', $('briefing-drawer'), state.drawerOpen, () => $(`tab-${state.drawerTab}`));
    $('btn-customize').setAttribute('aria-expanded', String(state.drawerOpen));
    $('btn-timer-pill').setAttribute('aria-expanded', String(state.drawerOpen && state.drawerTab === 'timer'));

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      const active = btn.dataset.tab === state.drawerTab;
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
    });
    $('panel-sound').hidden = state.drawerTab !== 'sound';
    $('panel-backdrop').hidden = state.drawerTab !== 'backdrop';
    $('panel-timer').hidden = state.drawerTab !== 'timer';

    const seedInput = $<HTMLInputElement>('input-seed');
    if (document.activeElement !== seedInput) seedInput.value = config.seed;

    // The atmosphere slider is named after the atmosphere it sets the level of.
    const ambMeta = AMBIENCE_META[config.ambienceMode];
    $('lbl-slider-rain').textContent = ambMeta.sliderLabel;
    $('sub-slider-rain').textContent = ambMeta.sub;
    $('sub-slider-vocals').textContent = config.genre === 'ambient' ? 'far-off voice' : 'chops & choir';
    $('lbl-slider-drumsLevel').textContent = isSpa(config) ? 'Singing bowls' : 'Drums';

    for (const spec of ALL_SLIDERS) {
      const input = $<HTMLInputElement>(`slider-${spec.key}`);
      const pct = Math.round(config[spec.key] * 100);
      if (document.activeElement !== input) input.value = String(pct);
      const text = pct === 0 && !spec.ends ? 'Off' : `${pct}%`;
      $(`val-${spec.key}`).textContent = text;
      input.setAttribute('aria-valuetext', spec.ends ? `${pct}% between ${spec.ends[0]} and ${spec.ends[1]}` : text);
      this.fill(input);
    }
    // A slider with nothing to change on this station is not shown (DP-5).
    const unused = UNUSED_LAYERS[config.genre] ?? [];
    for (const key of ['vocals', 'drumsLevel', 'chiptune'] as const) $(`slider-${key}`).closest<HTMLElement>('.slider-row')!.hidden = unused.includes(key);
    const beatless = unused.includes('drumsLevel');
    $('select-drum-pattern').closest<HTMLElement>('.slider-row')!.hidden = beatless;
    this.root.querySelector<HTMLElement>('[data-lock="drums"]')!.hidden = beatless;
    const bpm = $<HTMLInputElement>('slider-bpm');
    bpm.min = String(meta.bpmMin);
    bpm.max = String(meta.bpmMax);
    if (document.activeElement !== bpm) bpm.value = String(Math.round(config.bpm));
    $('val-bpm').textContent = `${Math.round(config.bpm)} BPM`;
    bpm.setAttribute('aria-valuetext', `${Math.round(config.bpm)} beats per minute`);
    this.fill(bpm);

    $<HTMLSelectElement>('select-drum-pattern').value = config.drumPattern;

    this.root.querySelectorAll<HTMLButtonElement>('[data-lock]').forEach((btn) => {
      const key = btn.dataset.lock as LockKey;
      btn.setAttribute('aria-checked', String(config.locks[key]));
      btn.setAttribute('aria-label', `Lock ${LOCK_LABELS[key].toLowerCase()}`);
    });

    this.syncPouch(state);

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
    $('station-mode-section').hidden = !modeSpec;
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

    // v6: Desert Acoustic's dusk voices & throat chants
    const isDesert = config.genre === 'desert';
    $('desert-voices-section').hidden = !isDesert;
    if (isDesert) {
      const dv = config.desertVoice ?? 'journey';
      this.root.querySelectorAll<HTMLButtonElement>('[data-desert-voice]').forEach((btn) => {
        const on = btn.dataset.desertVoice === dv;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      const vPct = Math.round(config.vocals * 100);
      const dvSlider = $('slider-desert-vocals') as HTMLInputElement;
      if (document.activeElement !== dvSlider) dvSlider.value = String(vPct);
      const dvText = config.vocals < 0.02 ? 'Off' : `${vPct}%`;
      $('val-desert-vocals').textContent = dvText;
      dvSlider.setAttribute('aria-valuetext', dvText);
      this.fill(dvSlider);
    }

    // Global choir voice selector (Fine-tune -> Layers, only on choir-enabled stations)
    const showChoirVoice = config.genre !== 'desert' && config.genre !== 'ambient' && STYLES[config.genre].vocal.oohs <= 1;
    $('choir-voice-row').hidden = !showChoirVoice;
    if (showChoirVoice) {
      const cv = config.choirVoice ?? 'classic';
      const cvMeta = CHOIR_VOICES.find((x) => x.id === cv) ?? CHOIR_VOICES[0];
      $('val-choir-voice').textContent = cvMeta.label;
      this.root.querySelectorAll<HTMLButtonElement>('[data-choir-voice]').forEach((btn) => {
        const on = btn.dataset.choirVoice === cv;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }

    // v6: Space Ambient's lab, only on Space Ambient
    const lab = config.genre === 'ambient';
    $('space-layers-section').hidden = !lab;
    if (lab) {
      const sl = config.spaceLayers ?? DEFAULT_SPACE_LAYERS;
      this.root.querySelectorAll<HTMLButtonElement>('[data-space-layer]').forEach((btn) => {
        const on = sl[btn.dataset.spaceLayer as SpaceLayerId] !== false;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      $('space-layers-hint').hidden = SPACE_LAYER_ORDER.some((id) => sl[id] !== false);
      this.root.querySelectorAll<HTMLButtonElement>('[data-space-preset]').forEach((btn) => {
        const p = SPACE_PRESETS.find((x) => x.id === btn.dataset.spacePreset);
        const on = !!p && SPACE_LAYER_ORDER.every((id) => (sl[id] !== false) === p.layers[id]);
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }
    this.syncLabMeter(lab && state.drawerOpen && state.drawerTab === 'sound' && state.isPlaying);

    mark('[data-world]', 'world', config.world);
    renderFieldLog(config.world, config.seed); // deepField
    mark('[data-tod]', 'tod', config.timeOfDay);
    mark('[data-weather]', 'weather', config.weather);

    const setSwitch = (id: string, on: boolean) => $(id).setAttribute('aria-checked', String(on));
    setSwitch('toggle-skydrift', config.skyDrift);
    setSwitch('toggle-follow', state.followStation);
    setSwitch('toggle-crt', config.crt);
    setSwitch('toggle-oncall', config.onCall);
    $('oncall-section').hidden = config.world !== 'tropicalCoast';
    $('desktheme-section').hidden = config.world !== 'deskInbox';
    // v5 WO-0.6; Far Station on any station: the moving box drifts past there only with this on
    $('pouchstrays-section').hidden = !(config.world === 'farStation' || (config.world === 'deepField' && GENRES[config.genre].driftJokes === false));
    setSwitch('toggle-pouchstrays', state.pouchStrays);
    mark('[data-desktheme]', 'desktheme', state.deskTheme);
    $('weather-section').hidden = SKYLESS_WORLDS.includes(config.world);
    setSwitch('toggle-lowpower', config.lowPower);
    setSwitch('menu-lowpower', config.lowPower);
    setSwitch('toggle-audioonly', state.audioOnly);
    setSwitch('menu-audioonly', state.audioOnly);
    $('wakelock-row').hidden = $('menu-wakelock').hidden = !('wakeLock' in navigator); // v5 WO-0.5
    setSwitch('toggle-wakelock', state.keepAwake);
    setSwitch('menu-wakelock', state.keepAwake);
    $('audio-only-card').hidden = !state.audioOnly;
    setSwitch('toggle-quiet', quietHours.active);
    if (!quietHours.active) {
      $('quiet-desc').textContent = 'Gradually fade energy, drums & voices into a midnight hush';
    }

    // ---- More menu
    const menu = $('more-menu');
    this.syncSurface('menu', menu, state.menuOpen, () => menu.querySelector<HTMLElement>('.menu-item:not([hidden])'), $('btn-more'));
    $('btn-more').setAttribute('aria-expanded', String(state.menuOpen));

    // ---- Guide and shortcuts
    this.syncSurface('modal', $('shortcuts-modal'), state.shortcutsOpen, () => $('btn-close-shortcuts'), $('btn-more'));

    // Only a change in whether the bar may rest restarts the wait: music state (a sprint tick, a new
    // section, a whisper line) changes all the time and must not keep waking the bar.
    const mayRest = this.mayRest();
    if (mayRest !== this.lastMayRest) {
      this.lastMayRest = mayRest;
      this.rest.poke();
    }
  }

  /** Paints the filled part of a slider's track up to its thumb. */
  private fill(input: HTMLInputElement): void {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const pct = max > min ? ((Number(input.value) - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--v', `${pct}%`);
  }

  private syncPouch(state: AppState): void {
    const pouchKey = state.pouches.map((p) => `${p.name}\u0000${p.hash}`).join('\u0001');
    if (pouchKey === this.lastPouchKey) return;
    this.lastPouchKey = pouchKey;
    const n = state.pouches.length;
    this.el('pouch-count').textContent = !n
      ? 'The pouch is empty. Find a mix you like and save it.'
      : n < POUCH_LIMIT
        ? `${n} of ${POUCH_LIMIT} saved.`
        : `${n} of ${POUCH_LIMIT} saved: the pouch is full. Saving another drops the oldest, “${state.pouches[n - 1].name}”.`;
    const list = this.el('pouch-list');
    list.replaceChildren();
    state.pouches.forEach((p, i) => {
      const saved = decodeConfigFromHash(p.hash);
      const row = document.createElement('div');
      row.className = 'pouch-row';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'row';
      open.dataset.pouch = String(i);
      const text = document.createElement('span');
      text.className = 'row-text';
      const name = document.createElement('span');
      name.className = 'row-name';
      name.textContent = p.name;
      const sub = document.createElement('span');
      sub.className = 'row-sub';
      sub.textContent = saved ? `${GENRES[saved.genre].name} · ${saved.seed}` : 'Unreadable';
      text.append(name, sub);
      open.append(text);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn pouch-delete';
      del.dataset.pouch = String(i);
      del.dataset.action = 'delete';
      del.setAttribute('aria-label', `Remove ${p.name} from the pouch`);
      del.innerHTML = ICONS.close;
      row.append(open, del);
      list.append(row);
    });
    setRovingStop(list);
  }

  dispose(): void {
    if (this.timerInterval !== null) clearInterval(this.timerInterval);
  }
}
