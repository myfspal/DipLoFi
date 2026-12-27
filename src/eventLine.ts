/**
 * Who has the dispatch line. A caption belongs to what is happening in the scene, so once one is up the planned
 * dispatches (every so often, and at the music's big moments) wait until it has had its time. What the listener
 * does still changes the line at once: a new station, tasking or mix writes its own, which ends the hold.
 */
import type { Store } from './state';

/** Longer than any event goes on after its caption appears (The Border's Milky Way: 58 s). */
export const HOLD_MS = 65_000;
/** A planned dispatch comes once the line has stood this long. */
export const FRESH_MS = 95_000;

export class EventLine {
  private held = '';
  private until = 0;
  private shown = '';
  private since = 0;
  private waiting: { line: string; code: string } | null = null;

  constructor(private readonly store: Store, private readonly now: () => number = () => performance.now()) {
    this.shown = store.get().dispatchLine;
    this.since = now();
    store.subscribe((s) => {
      if (s.dispatchLine === this.shown) return;
      this.shown = s.dispatchLine;
      this.since = this.now();
    });
  }

  /** An event's caption is up and has not had its time. */
  get holding(): boolean {
    return this.now() < this.until && this.store.get().dispatchLine === this.held;
  }

  /** The line has stood long enough for a planned dispatch. */
  get stale(): boolean {
    return !this.holding && this.now() - this.since >= FRESH_MS;
  }

  /** Something is happening in the scene now: its caption goes up and stays. */
  say(line: string): void {
    this.held = line;
    this.until = this.now() + HOLD_MS;
    this.store.updateUI({ dispatchLine: line });
  }

  /** News that can wait for the caption that is up (a landmark filed). Dropped if the cable code changes first. */
  sayNext(line: string): void {
    if (this.holding) this.waiting = { line, code: this.store.get().config.seed };
    else this.say(line);
  }

  /** Call now and then: brings up what was waiting. */
  tick(): void {
    const w = this.waiting;
    if (!w || this.holding) return;
    this.waiting = null;
    if (w.code === this.store.get().config.seed) this.say(w.line);
  }
}
