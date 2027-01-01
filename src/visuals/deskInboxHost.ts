import type { DipLoFiConfig } from '../state';
import type { DeskInbox } from './deskInbox';

/**
 * Inbox Desk (world 12) seen from the renderer: a few lines of glue that keep
 * the desk's script, styles and DOM out of the main bundle until someone
 * actually picks the scene (or its station or tasking).
 */
export class DeskInboxHost {
  private desk: DeskInbox | null = null;
  private loading = false;
  private active = false;
  private playing = false;
  private night = 0;
  private theme: 'auto' | 'light' | 'dark' = 'auto';
  private cfg: DipLoFiConfig;
  private courierArmed = false;
  private quiet = false;
  private seenFn: ((id: string) => void) | null = null;
  private wholeDayFn: (() => void) | null = null;

  private audioOnly: boolean;

  constructor(cfg: DipLoFiConfig, audioOnly = false) {
    this.cfg = cfg;
    this.audioOnly = audioOnly;
    if (cfg.world === 'deskInbox') this.load();
  }

  /** Audio only: nothing is fetched or mounted; turning it off loads the desk if it is the scene. */
  setAudioOnly(on: boolean): void {
    this.audioOnly = on;
    if (!on && this.cfg.world === 'deskInbox') this.load();
  }

  private load(): void {
    if (this.loading || this.audioOnly) return;
    this.loading = true;
    import('./deskInbox').then(
      (m) => {
        const d = new m.DeskInbox({ seed: this.cfg.seed, lowPower: this.cfg.lowPower, weather: this.cfg.weather });
        this.desk = d;
        d.setOptions(this.cfg.lowPower, this.cfg.weather);
        d.setTheme(this.theme);
        d.onSeen = this.seenFn;
        d.onWholeDay = this.wholeDayFn;
        d.setQuiet(this.quiet);
        if (this.courierArmed) d.armCourier();
        d.setNight(this.night);
        d.setPlaying(this.playing);
        d.setActive(this.active);
      },
      () => {
        this.loading = false; // offline before the chunk was ever cached: try again next time
      }
    );
  }

  /** The renderer switched worlds (after the dissolve has started). */
  setActive(on: boolean): void {
    this.active = on;
    if (on) this.load();
    this.desk?.setActive(on);
  }

  setConfig(cfg: DipLoFiConfig): void {
    this.cfg = cfg;
    if (cfg.world === 'deskInbox') this.load(); // fetch while the wallpaper shader builds
    this.desk?.setOptions(cfg.lowPower, cfg.weather);
    this.desk?.reseed(cfg.seed); // a new cable code: the day picks up at another chapter
  }

  setPlaying(on: boolean): void {
    this.playing = on;
    this.desk?.setPlaying(on);
  }

  setNight(night: number): void {
    this.night = night;
    this.desk?.setNight(night);
  }

  setTheme(theme: 'auto' | 'light' | 'dark'): void {
    this.theme = theme;
    this.desk?.setTheme(theme);
  }

  sprintDone(): void {
    this.desk?.sprintDone();
  }

  /** Encounters seen on the desk, for the Passport. */
  set onSeen(fn: ((id: string) => void) | null) {
    this.seenFn = fn;
    if (this.desk) this.desk.onSeen = fn;
  }

  /** The whole day at the desk has been sat through, for the Passport's INBOX ZERO. */
  set onWholeDay(fn: (() => void) | null) {
    this.wholeDayFn = fn;
    if (this.desk) this.desk.onWholeDay = fn;
  }

  /** The courier's very rare visit, rolled at load (encounters.ts: rare:inboxBurnBag). */
  armCourier(): void {
    this.courierArmed = true;
    this.desk?.armCourier();
  }

  setQuiet(on: boolean): void {
    this.quiet = on;
    this.desk?.setQuiet(on);
  }

  /** Esc: the courier goes. True when he was there. */
  dismissCourier(): boolean {
    return this.desk?.dismissCourier() ?? false;
  }

  /** Tests: the courier comes by now. */
  forceCourier(): void {
    this.desk?.forceCourier();
  }
}
