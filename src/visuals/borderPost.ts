/**
 * The Border Post (Desert Acoustic, v6): the time of day the shader paints, whether the flags are up,
 * and now and then an encounter at the crossing. glsl/borderPost.ts draws and times each one.
 *
 * - Papers, please: a truck comes down from the pass, the guard checks it, a stamp, the arm goes up.
 * - Flags lowered: at dusk a guard lowers both flags together. They stay down through the night.
 * - The consular case (now and then): a traveller on foot whose papers do not check out, and the
 *   consulate's duty officer who comes up from our side to collect them.
 * - Two travellers (rare, a nod to The Man Who Would Be King): two riders on mules come down from the
 *   pass with a crate between them and a letter under an old seal. Purpose of visit: treaty.
 * - Dust storm (v6.0, now and then on a dry day): an ochre wash rolls over the pass, the barrier stays down
 *   with a ROAD CLOSED board, the flags whip, and it clears. While it sits on the pass the music is heard as
 *   if from inside the booth (audio/shelter.ts, through onStorm), never part of the composition.
 *
 * As at Poolside: the first truck soon after arriving, then one every 2.5-4 minutes; none while snow
 * has closed the road (rain falls as snow up here) and none under reduced motion.
 */

export const BP_NONE = 0;
export const BP_PAPERS = 1;
export const BP_FLAGS = 2;
export const BP_CONSULAR = 3;
export const BP_TRAVELLERS = 4;
export const BP_SANDSTORM = 5;

/** Seconds each plays (glsl/borderPost.ts times its beats to these). */
const DURATION = [0, 56, 40, 100, 82, 85];
/** When it counts as seen: the moment it is plainly happening. */
const SEEN_AT = [0, 26, 12, 40, 42, 25];
const IDS = ['', 'border:papers', 'border:flags', 'border:consular', 'border:travellers', 'border:sandstorm'];
/** One quiet caption each (drafts for the owner). Papers, please only shows its line on the first truck. */
const LINES = [
  '',
  'A truck down from the pass. Papers, a stamp, and the arm goes up.',
  'Both flags come down together at dusk. Same time, same pace, every night.',
  'A traveller with the wrong papers. The consulate’s duty officer is on the way.',
  'Two gentlemen down from the pass. Purpose of visit: treaty.',
  'Dust storm rolling through the pass. Barrier stays down until the air clears.',
];

export class BorderScene {
  /** kind, seconds in, seed, length: the shader's u_bpE. */
  readonly uni = new Float32Array(4);
  /** Eased weights of dawn, golden, twilight, midnight: u_bpW. */
  readonly w = new Float32Array([0, 0, 1, 0]);
  /** 1 while the flags are up, 0 once they have been lowered for the night. */
  flagsUp = 1;
  onSeen: ((id: string) => void) | null = null;
  onLine: ((line: string) => void) | null = null;
  /** The dust storm: its length in seconds as it begins, 0 when it ends (early or not). The shelter audio follows it. */
  onStorm: ((sec: number) => void) | null = null;
  private sceneSec = 0;
  private nextAt = 25 + Math.random() * 20;
  private kind = BP_NONE;
  private t = 0;
  private seed = 0;
  private reported = false;
  private trucks = 0;
  private sinceRare = 0;

  /** Arriving from another world: the weights and the flags snap to the time of day. */
  resettle(tod: number): void {
    this.ease(tod, 1);
    this.flagsUp = BorderScene.dark(tod) ? 0 : 1;
    this.cancel();
    this.kind = BP_NONE;
    this.sceneSec = 0;
    this.nextAt = 25 + Math.random() * 20;
  }

  /** Call each frame while the Border Post is on screen. tod: 0 dawn .. 3 midnight, wrapping. */
  update(dt: number, tod: number, snow: boolean, reducedMotion: boolean, mist = false): void {
    this.ease(tod, dt <= 0 ? 1 : 1 - Math.exp(-dt / 1.6));
    this.sceneSec += dt;
    const td = ((tod % 4) + 4) % 4;
    const dusk = td > 1.6 && td < 2.6;
    // flags go back up with the morning (not shown); at night they are down even if the ceremony was missed
    if ((td < 1.6 || td >= 3.6) && this.kind !== BP_FLAGS) this.flagsUp = 1;
    if (td > 2.6 && td < 3.6 && this.kind !== BP_FLAGS) this.flagsUp = 0;
    if (this.kind !== BP_NONE) {
      this.t += dt;
      if (!this.reported && this.t >= SEEN_AT[this.kind]) {
        this.reported = true;
        this.onSeen?.(IDS[this.kind]);
      }
      const len = DURATION[this.kind];
      // snow closing the road or reduced motion: skip to the end (the flags still come down)
      if (this.t >= len) this.end();
      else if ((snow || reducedMotion) && this.t < len - 1) {
        if (!this.reported) this.reported = true;
        this.t = len - 1;
      }
    } else if (reducedMotion) {
      if (dusk) this.flagsUp = 0;
    } else if (dusk && this.flagsUp > 0.5 && this.sceneSec > 6) {
      this.start(BP_FLAGS);
    } else if (this.sceneSec >= this.nextAt && !snow) {
      // after a few trucks, now and then something else comes down the road
      let kind = BP_PAPERS;
      if (this.sinceRare >= 3 && Math.random() < 0.3) {
        const r = Math.random();
        // the storm only on a dry day: never in mist (snow has already stopped the road above)
        kind = r < 0.3 ? BP_TRAVELLERS : r < 0.62 || mist ? BP_CONSULAR : BP_SANDSTORM;
      }
      this.start(kind);
    }
    this.uni[0] = this.kind;
    this.uni[1] = this.t;
    this.uni[2] = this.seed;
    this.uni[3] = DURATION[this.kind];
  }

  /** Tests: begin one now (kind as BP_*). */
  force(kind = BP_PAPERS): void { this.cancel(); this.start(kind); }

  /** The encounter on now (BP_*) and seconds into it. Tests. */
  get active(): { kind: number; t: number } { return { kind: this.kind, t: this.t }; }

  /** Leaving the scene (another world, Audio only): a storm on the pass lets the music go at once. */
  cancel(): void {
    if (this.kind === BP_SANDSTORM) this.onStorm?.(0);
    if (this.kind !== BP_NONE && this.kind !== BP_FLAGS) { this.kind = BP_NONE; this.t = 0; this.uni[0] = 0; }
  }

  private static dark(tod: number): boolean {
    const td = ((tod % 4) + 4) % 4;
    return td > 2.3 && td < 3.6;
  }

  private start(kind: number): void {
    this.kind = kind;
    this.t = 0;
    this.seed = Math.random();
    this.reported = false;
    if (kind === BP_PAPERS) {
      this.trucks++;
      this.sinceRare++;
      if (this.trucks === 1) this.onLine?.(LINES[kind]);
    } else {
      if (kind !== BP_FLAGS) this.sinceRare = 0;
      this.onLine?.(LINES[kind]);
      if (kind === BP_SANDSTORM) this.onStorm?.(DURATION[kind]);
    }
  }

  private end(): void {
    if (this.kind === BP_FLAGS) this.flagsUp = 0;
    if (this.kind === BP_SANDSTORM) this.onStorm?.(0);
    this.kind = BP_NONE;
    this.t = 0;
    this.sceneSec = 0;
    this.nextAt = 150 + Math.random() * 90;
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
