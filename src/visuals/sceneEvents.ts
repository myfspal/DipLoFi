/**
 * Things that happen now and then in Embassy Window, Night Train, The Residence, Rain Corridor, Visa Window and Packout Day (v6): one
 * scheduler for them all. Each scene's own shader draws its events from u_evE (glsl/sceneEvents.ts holds the
 * shared shapes; Rain Corridor's are in glsl/rcEvents.ts, Visa Window's visitors in glsl/visaFolk.ts).
 *
 * The first comes 2-4 minutes into the scene, then one every 6-10 minutes, dealt from a shuffled bag so each
 * is seen before any repeats, and never the same twice running. When one is plainly happening it is filed in
 * the Passport and one quiet caption is shown. Under reduced motion it is a still picture that fades in and
 * out. The very rare ones (`rare`) are never dealt: one armed by the roll at load (encounters.ts) takes the next
 * turn in its scene. If the weather, the hour or the motion setting stops one, it fades where it stands, and if it was not
 * yet seen it does not count.
 */
import type { WorldId } from '../state';

/** The scenes with events here, and the shader's number for each (WORLD_INDEX). */
export type EventWorld = Extract<WorldId, 'studyWindow' | 'nightTrain' | 'residence' | 'rainCorridor' | 'visaWindow' | 'packout'>;

/** What the scene is like now: the time of day (0 dawn .. 3 midnight, wrapping at 4), and rain. */
interface Now { td: number; rain: boolean }

/** The very rare ones here, as in encounters.ts RARE. */
export type SceneRare = 'windowCourier' | 'trainTunnel' | 'packoutCourier';

export interface EventSpec {
  /** Passport id (encounters.ts) */
  id: string;
  /** u_evE.x: the shader's number for it, one of a kind within its scene */
  kind: number;
  /** seconds it plays */
  dur: number;
  /** when it counts as seen and its caption is shown */
  seen: number;
  /** the second it rests at under reduced motion */
  pose: number;
  ok: (n: Now) => boolean;
  /** Captions, dealt in turn. The owner's copy (22 Dec 2026) except where marked. */
  lines: readonly string[];
  /** Very rare: only when armed. */
  rare?: SceneRare;
}

const always = (): boolean => true;
const dark = (n: Now): boolean => n.td > 1.6 && n.td < 3.6;
/** Visa Window: while the section is open, and after hours (visaWindowDesk.ts and the shader close it by the sky's night). */
const open = (n: Now): boolean => n.td < 2.5 || n.td > 3.3;
const shut = (n: Now): boolean => n.td > 2.85 && n.td < 3.15;

export const SCENE_EVENTS: Readonly<Record<EventWorld, readonly EventSpec[]>> = {
  studyWindow: [
    {
      id: 'window:motorcade', kind: 1, dur: 58, seen: 20, pose: 26, ok: always,
      lines: ['A motorcade on the avenue. Seven vehicles, one principal, nowhere to park.', 'Motorcade below. The advance team has been advancing since Tuesday.'],
    },
    {
      id: 'window:fireworks', kind: 2, dur: 56, seen: 12, pose: 14.6, ok: (n) => !n.rain && dark(n),
      lines: ['Fireworks over the old town. Somebody’s National Day. The card went out on time.', 'Fireworks over the dome. Protocol confirms they were on the program.'],
    },
    {
      id: 'window:blackout', kind: 3, dur: 34, seen: 10, pose: 14, ok: always,
      lines: ['The power is out along the avenue. The chancery has a generator, and opinions about it.', 'Lights out in the capital. The candle inventory is current.'],
    },
    {
      id: 'window:cat', kind: 4, dur: 70, seen: 22, pose: 30, ok: always,
      lines: ['A cat on the window ledge. It does not have an appointment.', 'The cat is back. It has been briefed and remains unconvinced.'],
    },
    {
      id: 'window:plane', kind: 5, dur: 34, seen: 12, pose: 15, ok: (n) => !n.rain,
      lines: ['A draft went past the window, folded into a plane. Cleared at every level.', 'A paper plane from the third floor. The Political Section calls it outreach.'],
    },
    {
      id: 'rare:windowCourier', kind: 6, dur: 50, seen: 17, pose: 25, ok: always, rare: 'windowCourier',
      lines: ['The diplomatic courier, going up. The front desk asked for a second form of ID.'], // draft
    },
  ],
  nightTrain: [
    {
      id: 'train:conductor', kind: 1, dur: 40, seen: 15, pose: 19, ok: always,
      lines: ['The conductor came by. The passport was looked at, then looked at again.', 'Tickets, please. The conductor admires a diplomatic visa and moves on.'],
    },
    {
      id: 'train:diner', kind: 2, dur: 30, seen: 13, pose: 15, ok: always,
      lines: ['The other train’s dining car went by. Someone raised a glass.', 'A dining car alongside, all white tablecloths. Ours has a kettle.'],
    },
    {
      id: 'train:lanterns', kind: 3, dur: 76, seen: 24, pose: 36, ok: (n) => !n.rain && dark(n),
      lines: ['A village is letting its lanterns go. Nobody asked for a permit.', 'Lanterns over the valley. The line slows down for this, unofficially.'],
    },
    {
      id: 'rare:trainTunnel', kind: 4, dur: 32, seen: 11, pose: 15, ok: always, rare: 'trainTunnel',
      lines: ['A tunnel. For a moment the window shows the compartment: one courier, asleep, pouch on lap.'],
    },
  ],
  residence: [
    {
      id: 'residence:dog', kind: 1, dur: 46, seen: 14, pose: 19, ok: always,
      lines: ['The ambassador’s dog has joined the receiving line.', 'The dog has worked the room and found the canapés.'],
    },
    {
      id: 'residence:gift', kind: 2, dur: 44, seen: 16, pose: 20, ok: always,
      lines: ['A gift has arrived. It is taller than the gift registry allows.', 'A very large box for the ambassador. The estimate on the form says “modest”.'],
    },
    {
      id: 'residence:dance', kind: 3, dur: 72, seen: 20, pose: 28, ok: dark,
      lines: ['Two people are dancing. The seating chart made no provision for this.', 'Two delegations are dancing. It is not in the talking points.'],
    },
    {
      id: 'residence:balloon', kind: 4, dur: 64, seen: 16, pose: 34, ok: always,
      lines: ['Balloon-at-large from the children’s party has reached the ceiling. Facilities has been notified.'],
    },
    {
      id: 'residence:flicker', kind: 5, dur: 26, seen: 8, pose: 10, ok: (n) => n.td > 0.6 && n.td < 3.6,
      lines: ['The lights dipped. Nobody stopped talking.', 'The lights went low for a moment. Three deals were nearly reached.'],
    },
  ],
  // Rain Corridor: every line is a draft for the owner.
  rainCorridor: [
    {
      id: 'corridor:courier', kind: 1, dur: 48, seen: 12, pose: 20.5, ok: always,
      lines: ['The diplomatic courier, in the next lane. The pouch has right of way.', 'The courier pulled alongside, waved, and declined to say where to.'],
    },
    {
      id: 'corridor:whale', kind: 2, dur: 62, seen: 24, pose: 31, ok: always,
      lines: ['A whale, projected. The Economic Section would like to know what it is selling.', 'The whale went through the building. The building has not commented.'],
    },
    {
      id: 'corridor:noodles', kind: 3, dur: 60, seen: 34, pose: 49.5, ok: always,
      lines: ['The noodle stall is open. It is better attended than the country team meeting.', 'Noodles at altitude. Receipts are available, in one language.'],
    },
    {
      id: 'corridor:drones', kind: 4, dur: 58, seen: 14, pose: 17, ok: always,
      lines: ['Deliveries, in formation. The last one has the correct address.', 'Nine parcels on schedule. The tenth is seeking clarification.'],
    },
    {
      id: 'corridor:nationalday', kind: 5, dur: 66, seen: 17, pose: 30, ok: always,
      lines: ['Somebody’s National Day. The whole avenue has changed color, with prior notice.', 'Teal and gold down the avenue. The embassy says it asked for something modest.'],
    },
    {
      id: 'corridor:umbrellas', kind: 6, dur: 54, seen: 17, pose: 25, ok: (n) => n.rain,
      lines: ['The wind has taken the umbrellas. Property Management has been informed.', 'Umbrellas, unaccompanied. The black one is on official business.'],
    },
  ],
  // Visa Window's regular visitors, beside the line at the rope. Captions are drafts for the owner.
  visaWindow: [
    {
      id: 'visa:cello', kind: 1, dur: 59, seen: 15, pose: 22, ok: open,
      lines: ['A cellist, with cello. The cello has its own ticket, and is ahead in the line.', 'Purpose of travel: one concert. Checked baggage: also one concert.'],
    },
    {
      id: 'visa:wedding', kind: 2, dur: 58, seen: 15, pose: 18, ok: open,
      lines: ['They came straight from the ceremony. Proof of relationship: extensive.', 'Newlyweds in the waiting room. The confetti is not on the list of permitted items.'],
    },
    {
      id: 'visa:team', kind: 3, dur: 58, seen: 20, pose: 25, ok: open,
      lines: ['The whole team is here. They were told to line up, and they know how.', 'Five visas, one ball. The ball is exempt.'],
    },
    {
      id: 'visa:child', kind: 4, dur: 48, seen: 11, pose: 20, ok: open,
      lines: ['Supporting evidence, submitted in crayon. Accepted into the file.', 'A drawing for the officer. The likeness is generous. So is the coffee.'],
    },
    {
      id: 'visa:pigeon', kind: 5, dur: 43, seen: 17, pose: 24, ok: open,
      lines: ['A pigeon stopped at the yellow line. First applicant today to read the sign.', 'A pigeon is waiting to be called. It has no appointment and no complaints.'],
    },
    {
      id: 'visa:polisher', kind: 6, dur: 62, seen: 18, pose: 30, ok: shut,
      lines: ['After hours, the floor gets the interview.', 'The polisher works the night shift. By morning, no trace of the line.'],
    },
    {
      id: 'visa:guard', kind: 7, dur: 47, seen: 14, pose: 24, ok: shut,
      lines: ['The guard is on rounds. All chairs present and accounted for.', 'A flashlight in the waiting room. The notice board has been read, for once.'],
    },
  ],
  packout: [ // all draft copy
    {
      id: 'packout:cat', kind: 1, dur: 58, seen: 21, pose: 30, ok: (n) => n.td < 2.6 || n.td > 3.4, // at midnight the carrier has gone ahead
      lines: ['The cat has packed itself. Box 47 now reads: misc., one cat.', 'The cat is in the box. The inventory has been amended.'],
    },
    {
      id: 'packout:movers', kind: 2, dur: 32, seen: 9, pose: 12, ok: (n) => n.td < 2.6 || n.td > 3.4,
      lines: ['The movers are on schedule. Nobody was ready for that.', 'Three more boxes out. One of them was the box with the tape.'],
    },
    {
      id: 'packout:kite', kind: 3, dur: 60, seen: 14, pose: 24, ok: (n) => !n.rain && !dark(n),
      lines: ['The neighbors’ kids have the kite up. It clears the rooftops, and then customs.', 'A kite over the rooftops. No export paperwork was filed.'],
    },
    {
      id: 'packout:moth', kind: 4, dur: 46, seen: 9, pose: 25, ok: (n) => n.td > 1.6 || n.td < 0.4, // while the lamp is on
      lines: ['A moth has found the only lamp left in the house.', 'One moth, one lamp. It is the best-attended farewell this week.'],
    },
    {
      id: 'packout:card', kind: 5, dur: 48, seen: 4, pose: 12, ok: always,
      lines: ['A card under the door. The whole street signed it.', 'A card from next door. They want to know who gets the plant.'],
    },
    {
      id: 'rare:packoutCourier', kind: 6, dur: 54, seen: 13, pose: 17, ok: always, rare: 'packoutCourier',
      lines: ['The diplomatic courier stopped by about box 47. It is not one of his. He checked twice.'],
    },
  ],
};

const STILL_S = 34;
const FADE_IN = 1.2;
const FADE_OUT = 2.5;
const STILL_FADE = 3;
const STOP_FADE = 2;

export class SceneEvents {
  /** kind, seconds in, seed, opacity 0..1: the shader's u_evE. */
  readonly uni = new Float32Array(4);
  onSeen: ((id: string) => void) | null = null;
  onLine: ((line: string) => void) | null = null;
  private world: EventWorld | null = null;
  private sec = 0;
  private nextAt = 0;
  private cur: EventSpec | null = null;
  private t = 0;
  private seed = 0;
  private still = false;
  private fade = 1;
  private stopping = false;
  private reported = false;
  private readonly bags: Partial<Record<EventWorld, EventSpec[]>> = {};
  private readonly last: Partial<Record<EventWorld, EventSpec>> = {};
  private readonly told: Record<string, number> = {};
  private rare: SceneRare | null = null;

  /** The one roll per load armed a very rare one: it takes the next turn in its scene. */
  armRare(k: SceneRare): void { this.rare = k; }
  /** The one armed and not yet shown. Tests. */
  get armed(): SceneRare | null { return this.rare; }

  /** Arriving in a scene (null: one without events here). The wait starts afresh; the bags are kept. */
  enter(world: EventWorld | null): void {
    this.cancel();
    this.world = world;
    this.sec = 0;
    this.nextAt = 120 + Math.random() * 120;
  }

  /** Call each frame while the scene is on screen. tod: 0 dawn .. 3 midnight, wrapping. hold: something else has the scene, so none begins. */
  update(dt: number, tod: number, rain: boolean, reducedMotion: boolean, hold = false): void {
    if (!this.world) return;
    this.sec += dt;
    const now: Now = { td: ((tod % 4) + 4) % 4, rain };
    const c = this.cur;
    if (c) {
      this.t += dt;
      if (!this.stopping && (!c.ok(now) || reducedMotion !== this.still)) this.stopping = true;
      if (!this.reported && !this.stopping && this.t >= (this.still ? STILL_FADE : c.seen)) this.tell(c);
      if (this.stopping) this.fade -= dt / STOP_FADE;
      if (this.fade <= 0 || this.t >= (this.still ? STILL_S : c.dur)) {
        this.cancel();
        this.sec = 0;
        this.nextAt = 360 + Math.random() * 240;
      }
    } else if (this.sec >= this.nextAt && !hold) {
      const e = this.deal(this.world, now);
      if (e) this.start(e, reducedMotion);
      else this.nextAt = this.sec + 60;
    }
    this.uniforms();
  }

  /** The event on now (its Passport id) and seconds into it. Tests. */
  get active(): { id: string | null; t: number } { return { id: this.cur?.id ?? null, t: this.t }; }

  /** Tests: begin one of this scene's now (its kind), `at` seconds in. */
  force(kind: number, at = 0): void {
    const e = this.world && SCENE_EVENTS[this.world].find((x) => x.kind === kind);
    if (!e) return;
    this.start(e, false);
    this.t = at;
  }

  cancel(): void {
    if (this.cur?.rare && !this.reported) this.rare = this.cur.rare; // cut short before it was seen: it comes round again
    this.cur = null;
    this.t = 0;
    this.uni.fill(0);
  }

  private deal(w: EventWorld, now: Now): EventSpec | null {
    const armed = SCENE_EVENTS[w].find((e) => e.rare && e.rare === this.rare && e.ok(now));
    if (armed) { this.rare = null; return armed; }
    const fits = (e: EventSpec): boolean => e !== this.last[w] && e.ok(now);
    let bag = this.bags[w] ?? [];
    if (!bag.some(fits)) {
      // a fresh round; whatever the hour or the weather kept back stays at the front of it
      const rest = SCENE_EVENTS[w].filter((e) => !e.rare && !bag.includes(e));
      for (let a = rest.length - 1; a > 0; a--) { const b = Math.floor(Math.random() * (a + 1)); [rest[a], rest[b]] = [rest[b], rest[a]]; }
      bag = [...bag, ...rest];
    }
    this.bags[w] = bag;
    const i = bag.findIndex(fits);
    if (i < 0) return null;
    return (this.last[w] = bag.splice(i, 1)[0]);
  }

  private start(e: EventSpec, still: boolean): void {
    this.cur = e;
    this.t = 0;
    this.seed = Math.random();
    this.still = still;
    this.fade = 1;
    this.stopping = false;
    this.reported = false;
  }

  private tell(e: EventSpec): void {
    this.reported = true;
    this.onSeen?.(e.id);
    const n = this.told[e.id] ?? 0;
    this.told[e.id] = n + 1;
    this.onLine?.(e.lines[n % e.lines.length]);
  }

  private uniforms(): void {
    const e = this.cur;
    if (!e) { this.uni.fill(0); return; }
    const len = this.still ? STILL_S : e.dur;
    const a = this.still ? STILL_FADE : FADE_IN, b = this.still ? STILL_FADE : FADE_OUT;
    this.uni[0] = e.kind;
    this.uni[1] = this.still ? e.pose : this.t;
    this.uni[2] = this.seed;
    this.uni[3] = Math.max(0, this.fade) * smooth(this.t / a) * smooth((len - this.t) / b);
  }
}

function smooth(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
