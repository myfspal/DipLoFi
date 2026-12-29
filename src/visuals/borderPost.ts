/**
 * The Border (Desert Acoustic, v6): the time of day the shader paints, whether the flags are up,
 * and what comes and goes at the crossing. glsl/borderPost.ts draws and times each one from u_bpE.
 *
 * Every few minutes (the road's own rhythm):
 * - Papers, please: a truck comes down from the pass, the guard checks it, a stamp, the arm goes up. Its
 *   colour and its load change from one truck to the next.
 * Once, at dusk:
 * - Flags lowered: a guard from each side lowers their flag, in step. They stay down through the night.
 * Every other time something comes down the road, dealt from a shuffled bag so each is seen before any repeats:
 * - The consular case: a traveller whose papers do not check out, and the consulate's duty officer.
 * - Two travellers (a nod to The Man Who Would Be King): two riders on mules, a crate, a letter under an old seal.
 * - Dust storm (dry days only): the barrier stays down with a ROAD CLOSED board until it clears. While it sits
 *   on the pass the music is heard as if from inside the booth (audio/shelter.ts, through onStorm).
 * - Shift change: a second guard walks up; the logbook and the lamp change hands.
 * - The bus from the pass: everyone off, everyone stamped, everyone back on.
 * - Goats (not at midnight): a flock and its herder go round the end of the barrier.
 * - Tea at the line: a guard from each side and a small table, half in each country.
 * - The diplomatic courier: down from the pass on a camel. The pouch is not opened; the guard salutes.
 * - The Milky Way (a clear night only): both guards agree to put the floodlight out, and look up.
 * - Snowplow (only while snow has closed the road): it clears exactly as far as the line and turns round.
 * Very rare, armed by the one roll per load (encounters.ts), each with a stamp of its own:
 * - The crown: one of the two gentlemen, back from the pass, alone.
 * - The snow leopard: uses the crossing at its own convenience. After dark or in snow, if it can.
 * - The exchange: the booth goes dark and two people cross at the same moment, in opposite directions.
 *
 * The first truck comes soon after arriving, then something every 2.5-4 minutes. While snow has closed the
 * road (rain falls as snow up here) only what can happen in snow does, and half as often. Under reduced
 * motion each one is a still picture that fades in, rests for half a minute and fades out.
 */

import { borderRide } from './borderRide';

export const BP_NONE = 0;
export const BP_PAPERS = 1;
export const BP_FLAGS = 2;
export const BP_CONSULAR = 3;
export const BP_TRAVELLERS = 4;
export const BP_SANDSTORM = 5;
export const BP_SHIFT = 6;
export const BP_BUS = 7;
export const BP_GOATS = 8;
export const BP_TEA = 9;
export const BP_PLOW = 10;
export const BP_CROWN = 11;
export const BP_LEOPARD = 12;
export const BP_EXCHANGE = 13;
export const BP_COURIER = 14;
export const BP_MILKYWAY = 15;

/** The very rare ones (encounters.ts RARE) and their kinds here. */
export const BP_RARE = { crown: BP_CROWN, snowLeopard: BP_LEOPARD, exchange: BP_EXCHANGE } as const;
export type BorderRare = keyof typeof BP_RARE;

/** What the crossing is like now: snow falling, mist in the pass, and the time of day (0 dawn .. 3 midnight). */
interface Now { snow: boolean; mist: boolean; td: number }

interface Spec {
  /** Passport id (encounters.ts) */
  id: string;
  /** seconds it plays (glsl/borderPost.ts times its beats to these) */
  dur: number;
  /** when it counts as seen, and its caption is written: the moment it is plainly happening */
  seen: number;
  /** the second it rests at under reduced motion */
  pose: number;
  /** can it happen now? One under way winds down when this stops being true. */
  ok: (n: Now) => boolean;
  /** Captions, dealt in turn, the first one first. The owner's copy (22 Dec 2026) except where marked. */
  lines: readonly string[];
}

const dry = (n: Now): boolean => !n.snow;
const always = (): boolean => true;

export const BP_SPECS: Readonly<Record<number, Spec>> = {
  [BP_PAPERS]: {
    id: 'border:papers', dur: 56, seen: 26, pose: 32, ok: dry,
    lines: [
      'Papers in order, stamp applied, cigarettes and bootleg movies handed off, arm up. Not one word was exchanged.',
    ],
  },
  [BP_FLAGS]: {
    id: 'border:flags', dur: 40, seen: 12, pose: 19, ok: always,
    lines: [
      'Two flags, two ropes, one pace: protocol.',
    ],
  },
  [BP_CONSULAR]: {
    id: 'border:consular', dur: 100, seen: 40, pose: 78, ok: dry,
    lines: [
      'ACS case just showed up barefoot at a remote border with an expired passport.',
    ],
  },
  [BP_TRAVELLERS]: {
    id: 'border:travellers', dur: 82, seen: 42, pose: 50, ok: dry,
    lines: [
      'Two gentlemen down from the pass. They have a sealed letter. Don’t ask questions.',
    ],
  },
  [BP_SANDSTORM]: {
    id: 'border:sandstorm', dur: 85, seen: 25, pose: 40, ok: (n) => !n.snow && !n.mist,
    lines: [
      'Dust over the pass. The guard has shut the window and started on the crossword.',
    ],
  },
  [BP_SHIFT]: {
    id: 'border:shift', dur: 62, seen: 24, pose: 30, ok: always,
    lines: [
      'Shift change. The logbook and the lamp change hands. The kettle stays where it is.',
      'New shift. The handover note, in full: “Quiet. Moths.”',
    ],
  },
  [BP_BUS]: {
    id: 'border:bus', dur: 72, seen: 34, pose: 42, ok: dry,
    lines: [
      'The bus from the pass. Everyone off, everyone stamped. Sorry, no bathrooms.',
      'The bus is four hours late, which the timetable describes as early.',
    ],
  },
  [BP_GOATS]: {
    id: 'border:goats', dur: 64, seen: 24, pose: 30, ok: (n) => !n.snow && (n.td < 2.5 || n.td > 3.5),
    lines: [
      'The goats ate my BCL, for real this time.',
    ],
  },
  [BP_TEA]: {
    id: 'border:tea', dur: 66, seen: 22, pose: 30, ok: dry,
    lines: [
      'Tea at the line. Bilateral talks: Both sides are agreed on the sugar.',
    ],
  },
  [BP_PLOW]: {
    id: 'border:plow', dur: 66, seen: 30, pose: 34, ok: (n) => n.snow,
    lines: [
      'The procurement request for the plow on our side is still sitting with the supervisor on leave.',
    ],
  },
  [BP_COURIER]: {
    id: 'border:courier', dur: 82, seen: 46, pose: 51, ok: dry,
    lines: [
      'The diplomatic courier, by camel. The pouch will not be opened. Neither will the camel.',
      'Courier through, seals intact. The camel is traveling on its own papers.',
    ],
  },
  [BP_MILKYWAY]: {
    id: 'border:milkyway', dur: 84, seen: 26, pose: 38, ok: (n) => !n.snow && !n.mist && n.td > 2.6 && n.td < 3.5,
    lines: [
      'Floodlight off, by mutual agreement. The Milky Way crossed without papers.',
      'Both guards are looking up. Neither side has claimed it.',
    ],
  },
  [BP_CROWN]: {
    id: 'rare:crown', dur: 84, seen: 50, pose: 52, ok: always,
    lines: [
      'One of the two gentlemen, back from the pass, alone. Nothing to declare but a crown.',
    ],
  },
  [BP_LEOPARD]: {
    id: 'rare:snowLeopard', dur: 60, seen: 25, pose: 27, ok: always,
    lines: [
      'A snow leopard used the crossing at its own convenience. The guard was asleep, working a double.',
    ],
  },
  [BP_EXCHANGE]: {
    id: 'rare:exchange', dur: 76, seen: 37, pose: 36, ok: always,
    lines: [
      'Two people crossed at the same moment, in opposite directions. The logbook has no entry for this hour.',
    ],
  },
};

/** What the bag deals. The plow only ever comes up in snow, the rest mostly out of it. */
const BAG: readonly number[] = [BP_CONSULAR, BP_TRAVELLERS, BP_SANDSTORM, BP_SHIFT, BP_BUS, BP_GOATS, BP_TEA, BP_PLOW, BP_COURIER, BP_MILKYWAY];
/** Reduced motion: seconds a still picture stays, and its fade at each end. */
const STILL_S = 34;
const STILL_FADE = 3;
/** Seconds an encounter takes to fade when the weather (or the motion setting) stops it. */
const STOP_FADE = 2;
/** How many times a leopard or an exchange waits for the dark before it comes anyway. */
const RARE_WAIT = 2;

export class BorderScene {
  /** kind, seconds in, seed, opacity 0..1: the shader's u_bpE. */
  readonly uni = new Float32Array(4);
  /** Eased weights of dawn, golden, twilight, midnight: u_bpW. */
  readonly w = new Float32Array([0, 0, 1, 0]);
  /** 1 while the flags are up, 0 once they have been lowered for the night. */
  flagsUp = 1;
  onSeen: ((id: string) => void) | null = null;
  onLine: ((line: string) => void) | null = null;
  /** The dust storm: its length in seconds as it begins, 0 when it ends (early or not). The shelter audio follows it. */
  onStorm: ((sec: number) => void) | null = null;
  private readonly riders = new Float32Array(12);
  private sceneSec = 0;
  private nextAt = 25 + Math.random() * 20;
  private kind = BP_NONE;
  private t = 0;
  private seed = 0;
  private reported = false;
  /** this one is a still picture (reduced motion) */
  private still = false;
  /** 1, or falling to 0 while one is being wound down early */
  private fade = 1;
  private stopping = false;
  private trucks = 0;
  private trucksSince = 0;
  private bag: number[] = [];
  private last = BP_NONE;
  private readonly told: Record<number, number> = {};
  private rare: BorderRare | null = null;
  private rareWaited = 0;

  /** The one roll per load armed a very rare encounter for The Border: it plays once the first arrival has gone. */
  armRare(k: BorderRare): void { this.rare = k; this.rareWaited = 0; }
  /** The one armed and not yet shown. Tests. */
  get armed(): BorderRare | null { return this.rare; }

  /** Arriving from another world: the weights and the flags snap to the time of day. */
  resettle(tod: number): void {
    this.ease(tod, 1);
    this.cancel();
    this.flagsUp = BorderScene.dark(tod) ? 0 : 1;
    this.sceneSec = 0;
    this.nextAt = 25 + Math.random() * 20;
  }

  /** Call each frame while The Border is on screen. tod: 0 dawn .. 3 midnight, wrapping. */
  update(dt: number, tod: number, snow: boolean, reducedMotion: boolean, mist = false): void {
    this.ease(tod, dt <= 0 ? 1 : 1 - Math.exp(-dt / 1.6));
    this.sceneSec += dt;
    const td = ((tod % 4) + 4) % 4;
    const now: Now = { snow, mist, td };
    const dusk = td > 1.6 && td < 2.6;
    // flags go back up with the morning (not shown); at night they are down even if the ceremony was missed
    if ((td < 1.6 || td >= 3.6) && this.kind !== BP_FLAGS) this.flagsUp = 1;
    if (td > 2.6 && td < 3.6 && this.kind !== BP_FLAGS) this.flagsUp = 0;
    if (this.kind !== BP_NONE) {
      const s = BP_SPECS[this.kind];
      this.t += dt;
      if (!this.stopping && (!s.ok(now) || reducedMotion !== this.still)) this.stop();
      if (!this.reported && !this.stopping && this.t >= (this.still ? STILL_FADE : s.seen)) this.tell(s);
      if (this.stopping) this.fade -= dt / STOP_FADE;
      if (this.fade <= 0 || this.t >= (this.still ? STILL_S : s.dur)) this.end();
    } else if (dusk && this.flagsUp > 0.5 && this.sceneSec > 6) {
      this.start(BP_FLAGS, reducedMotion);
    } else if (this.sceneSec >= this.nextAt) {
      const kind = this.deal(now);
      if (kind) this.start(kind, reducedMotion);
      else this.nextAt = this.sceneSec + 60; // nothing suits just now: look again in a minute
    }
    this.uniforms();
  }

  /** Whoever rides through just now, for the shader's u_bpR. */
  ride(): Float32Array { return borderRide(this.kind, this.t, this.riders); }

  /** Tests: begin one now (kind as BP_*), `at` seconds in. */
  force(kind = BP_PAPERS, at = 0): void { this.cancel(); this.start(kind, false); this.t = at; }

  /** The encounter on now (BP_*) and seconds into it. Tests. */
  get active(): { kind: number; t: number } { return { kind: this.kind, t: this.t }; }

  /** Leaving the scene (another world, Audio only): a storm on the pass lets the music go at once. */
  cancel(): void {
    if (this.kind === BP_NONE) return;
    if (this.kind === BP_SANDSTORM && !this.stopping) this.onStorm?.(0);
    if (this.kind === BP_FLAGS) this.flagsUp = 0;
    this.rearm();
    this.kind = BP_NONE;
    this.t = 0;
    this.uni.fill(0);
  }

  private static dark(tod: number): boolean {
    const td = ((tod % 4) + 4) % 4;
    return td > 2.3 && td < 3.6;
  }

  /** What comes next: trucks and the bag's encounters turn about, a truck first; in snow, only what snow allows. */
  private deal(now: Now): number {
    if (this.rare && (this.trucks > 0 || now.snow)) {
      const k = this.rare;
      const wantsDark = k !== 'crown';
      if (!wantsDark || now.snow || now.td > 1.6 && now.td < 3.6 || this.rareWaited++ >= RARE_WAIT) {
        this.rare = null;
        return BP_RARE[k];
      }
    }
    if (!now.snow && this.trucksSince < (this.last === BP_NONE ? 2 : 1)) return BP_PAPERS;
    const fits = (k: number): boolean => k !== this.last && BP_SPECS[k].ok(now);
    let i = this.bag.findIndex(fits);
    if (i < 0) {
      // a fresh round; whatever the hour or the weather kept back stays at the front of it
      const kept = this.bag.slice();
      const rest = BAG.filter((k) => !kept.includes(k));
      for (let a = rest.length - 1; a > 0; a--) { const b = Math.floor(Math.random() * (a + 1)); [rest[a], rest[b]] = [rest[b], rest[a]]; }
      this.bag = [...kept, ...rest];
      i = this.bag.findIndex(fits);
    }
    if (i < 0) return now.snow ? BP_NONE : BP_PAPERS;
    return this.bag.splice(i, 1)[0];
  }

  private start(kind: number, still: boolean): void {
    this.kind = kind;
    this.t = 0;
    this.seed = Math.random();
    this.reported = false;
    this.still = still;
    this.fade = 1;
    this.stopping = false;
    if (kind === BP_PAPERS) { this.trucks++; this.trucksSince++; }
    else if (kind !== BP_FLAGS) { this.trucksSince = 0; if (BAG.includes(kind)) this.last = kind; }
    if (kind === BP_SANDSTORM) this.onStorm?.(still ? STILL_S : BP_SPECS[kind].dur);
  }

  /** Seen: filed in the Passport, and one quiet caption (for the trucks, only the first and then every third). */
  private tell(s: Spec): void {
    this.reported = true;
    this.onSeen?.(s.id);
    if (this.kind === BP_PAPERS && this.trucks % 3 !== 1) return;
    const n = this.told[this.kind] ?? 0;
    this.told[this.kind] = n + 1;
    this.onLine?.(s.lines[n % s.lines.length]);
  }

  /** The snow, the hour or the motion setting stops it: it fades where it stands (unseen, it does not count). */
  private stop(): void {
    this.stopping = true;
    if (this.kind === BP_SANDSTORM) this.onStorm?.(0);
  }

  private end(): void {
    const kind = this.kind;
    if (kind === BP_FLAGS) this.flagsUp = 0;
    if (kind === BP_SANDSTORM && !this.stopping) this.onStorm?.(0);
    this.rearm();
    this.kind = BP_NONE;
    this.t = 0;
    this.sceneSec = 0;
    this.nextAt = (150 + Math.random() * 90) * (kind === BP_PLOW ? 2 : 1);
  }

  /** A very rare one cut short before it was seen comes round again this visit. */
  private rearm(): void {
    if (this.reported) return;
    for (const k of Object.keys(BP_RARE) as BorderRare[]) if (BP_RARE[k] === this.kind) this.rare = k;
  }

  private uniforms(): void {
    if (this.kind === BP_NONE) { this.uni.fill(0); return; }
    const s = BP_SPECS[this.kind];
    let a = Math.max(0, this.fade);
    if (this.still) a *= smooth(0, STILL_FADE, this.t) * smooth(STILL_S, STILL_S - STILL_FADE, this.t);
    this.uni[0] = this.kind;
    this.uni[1] = this.still ? s.pose : this.t;
    this.uni[2] = this.seed;
    this.uni[3] = a;
  }

  private ease(tod: number, k: number): void {
    tod = ((tod % 4) + 4) % 4;
    for (let i = 0; i < 4; i++) {
      const d = Math.abs(tod - i);
      const want = Math.max(0, 1 - Math.min(d, 4 - d));
      this.w[i] += (want - this.w[i]) * k;
    }
  }
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
