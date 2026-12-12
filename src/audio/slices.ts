/**
 * Background work in small slices.
 *
 * Some sounds are computed in JavaScript before they can play (a grand piano key, a café murmur
 * loop): tens to hundreds of milliseconds of arithmetic each. Done in one go on the main thread
 * that stalls the scheduler, and notes start late. Here such a job is written as a generator that
 * yields every millisecond or two of work, and this runner gives it a few milliseconds at a time:
 *  - normally in the browser's idle moments (after a frame has been drawn);
 *  - back to back, with a breath in between for timers and frames, while a job is `urgent`
 *    (the music is waiting for it);
 *  - from the engine's own clock while the tab is hidden, where idle moments and timers are
 *    throttled to about one a second (see `pumpSlices`).
 * No single slice runs much longer than `SLICE_MS`, as long as each step of a job is short.
 */

export type SliceJob = Generator<void, void, void>;

interface Task {
  job: SliceJob;
  /** 0 (or false): wait for idle moments. Higher: run back to back, the highest first. */
  urgent: () => boolean | number;
  done?: () => void;
  dead: boolean;
}

/** Work per slice. A job's own steps (1-4 ms) can overshoot it by one step. */
const SLICE_MS = 6;
/** In a long idle moment (nothing else to draw or run) a slice may take this much. */
const IDLE_SLICE_MS = 10;
/** With no idle moment at all (a busy page), a slice runs anyway after this long. */
const IDLE_WAIT_MS = 32;

const tasks: Task[] = [];

type Deadline = { timeRemaining(): number; didTimeout?: boolean };
type IdleFn = (cb: (d: Deadline) => void, o?: { timeout: number }) => number;

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Runs queued jobs for about `budgetMs` (at least one step). Urgent jobs go first. */
function work(budgetMs: number): void {
  const t0 = now();
  for (;;) {
    let task: Task | undefined;
    let rank = 0;
    for (const t of tasks) {
      if (t.dead) continue;
      const r = Number(t.urgent());
      if (!task || r > rank) {
        task = t;
        rank = r;
      }
    }
    if (!task) break;
    let finished = false;
    try {
      finished = !!task.job.next().done;
    } catch (err) {
      finished = true;
      console.error(err);
    }
    if (finished) {
      task.dead = true;
      task.done?.();
    }
    if (now() - t0 >= budgetMs) break;
  }
  for (let i = tasks.length - 1; i >= 0; i--) if (tasks[i].dead) tasks.splice(i, 1);
}

let channel: MessageChannel | null = null;
/** How the next slice is coming: in an idle moment, or straight away. Each plan has a number; a superseded one does nothing. */
let planned: 'idle' | 'fast' | null = null;
let plan = 0;

function schedule(): void {
  if (tasks.length === 0 || typeof window === 'undefined') return;
  const urgent = tasks.some((t) => !t.dead && t.urgent());
  // Nothing to change, unless a job turned urgent while the next slice was waiting for an idle moment.
  if (planned === 'fast' || (planned === 'idle' && !urgent)) return;
  const id = ++plan;
  planned = urgent ? 'fast' : 'idle';
  const run = (budget: number): void => {
    if (id !== plan) return;
    planned = null;
    work(budget);
    schedule();
  };
  if (urgent) {
    // Back to back: a macrotask between slices lets the audio clock, timers and frames in.
    if (!channel && typeof MessageChannel !== 'undefined') channel = new MessageChannel();
    if (channel) {
      channel.port1.onmessage = () => run(SLICE_MS);
      channel.port2.postMessage(0);
    } else window.setTimeout(() => run(SLICE_MS), 0);
    return;
  }
  const idle = (window as Window & { requestIdleCallback?: IdleFn }).requestIdleCallback;
  if (idle) {
    idle.call(window, (d) => run(d.didTimeout ? SLICE_MS : Math.max(1, Math.min(IDLE_SLICE_MS, d.timeRemaining() - 1))), { timeout: IDLE_WAIT_MS });
  } else window.setTimeout(() => run(SLICE_MS), 12);
}

/**
 * Queues a job. `urgent` is asked before every slice; while it answers true (or a number above 0:
 * the higher goes first) the job runs back to back instead of waiting for idle moments. Returns a
 * function that drops the job.
 */
export function runSliced(job: SliceJob, opts: { urgent?: () => boolean | number; done?: () => void } = {}): () => void {
  const task: Task = { job, urgent: opts.urgent ?? (() => false), done: opts.done, dead: false };
  tasks.push(task);
  schedule();
  return () => {
    task.dead = true;
  };
}

/** A job became urgent (or stopped being so): re-plan the next slice. */
export function slicesChanged(): void {
  schedule();
}

/** True while any job is queued. */
export const slicesPending = (): boolean => tasks.some((t) => !t.dead);

/**
 * Runs queued jobs right now for about `budgetMs`. For callers that still get regular turns when
 * idle callbacks and timers do not: the engine's clock in a hidden tab, and offline tests.
 */
export function pumpSlices(budgetMs: number): void {
  if (tasks.length) work(budgetMs);
}

/** Runs a job to its end in one go (offline renders, where nothing is waiting on the thread). */
export function runNow<T>(job: Generator<void, T, void>): T {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}
