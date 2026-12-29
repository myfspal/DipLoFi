import type { RareId } from '../encounters';
import { AudioMetrics } from '../audio/engine';
import { DipLoFiConfig, GENRES, SKYLESS_WORLDS, WeatherId, WorldId } from '../state';
import { BLIT_FRAGMENT, buildFragmentShader, loadWorldShader, VERTEX_SHADER, worldShaderReady } from './glsl/index';
import { DeepFieldSpotter } from './deepFieldSpotter'; // deepField
import { Journey } from './journey';
import type { PfTraveller } from './pfTraveller'; // pixelForest: its own chunk, with the woods' encounters
import { NightTrainStop } from './nightTrainStop'; // nightTrain
import type { CloudSeaStory } from './cloudSeaStory'; // cloudSea: its own chunk
import { createNoiseData, NOISE_SIZE } from './noiseTexture';
import { mixSky, skyAt, SkyState, TOD_INDEX } from './sky';
import { RainCorridorState } from './rainCorridorState'; // rainCorridor
import { RcMotorcade } from './rcMotorcade';
import { rainCorridorDefines, setRainCorridorLowPower } from './glsl/rcFlags'; // rainCorridor
import { VisaWindowDesk } from './visaWindowDesk'; // visaWindow
import { DeskInboxHost } from './deskInboxHost'; // deskInbox
import { PackoutState } from './packoutState'; // packout
import { PoolScene } from './poolside'; // poolside
import { BorderScene, BP_RARE, type BorderRare } from './borderPost'; // borderPost
import { NeonSky } from './neonSky'; // neonCity
import { SceneEvents, type EventWorld, type SceneRare } from './sceneEvents'; // studyWindow, nightTrain, residence, rainCorridor
import { RangeSky } from './rangeSky';
import { FarStationState } from './farStation'; // farStation
import { FsBoard, type FsTimer } from './fsBoard'; // farStation: the notice board on the shuttle's window
import { FsEncounters, FsLog, watchHeader, FAR_RARE, type FarRare, type FeKind } from './fsEncounters'; // farStation: step 4
import type { SpaceDrift } from './spaceDrift'; // spaceDrift: its own chunk

export const WORLD_INDEX: Record<WorldId, number> = {
  rainCorridor: 9,
  pixelForest: 10,
  endlessRange: 5,
  cloudSea: 6,
  nightTrain: 7,
  deepField: 8,
  studyWindow: 0,
  tropicalCoast: 1,
  cascadeValley: 2,
  neonCity: 3,
  visaWindow: 11, // visaWindow
  residence: 13, // residence
  deskInbox: 12, // deskInbox
  packout: 14, // packout
  poolside: 15, // poolside
  farStation: 16, // farStation
  borderPost: 17, // borderPost (v6)
};

/**
 * Worlds where rain, mist and motes must not fall across the whole screen: indoors (the weather shows in
 * their windows, if anywhere), in space, and above the cloud sea (its shader draws the storms below).
 * Visa Window (11) and Inbox Desk (12) have their own handling.
 */
/** The scenes whose events visuals/sceneEvents.ts deals. */
const EVENT_WORLDS: Partial<Record<number, EventWorld>> = { 0: 'studyWindow', 7: 'nightTrain', 9: 'rainCorridor', 11: 'visaWindow', 13: 'residence', 14: 'packout' };
const SHELTERED_WORLDS = new Set([0, 6, 8, 13, 14, 16, 17]); // studyWindow (its shader rains outside the glass), cloudSea, deepField, residence, packout, farStation, borderPost (its own snow)

/** How far the glow before distant thunder lifts the sky colours at its brightest: easy to see, but soft and slow. */
const STORM_LIFT = 0.5;
/** neonCity at midnight: its violet sky takes in little of the lift, so it gets more. */
const STORM_LIFT_NEON = 1.2;
/** No lift in the sky: cloudSea (above the weather; its storm cell glows instead), deepField (deep space), deskInbox (its sky is a wallpaper). */
const NO_STORM_LIFT = new Set([6, 8, 12]);

/** Raymarched worlds: rendered at 30 FPS and a conservative starting resolution. */
const HEAVY_WORLDS = new Set([5, 6, 9]);
/** The Passport id of a woods encounter: the very rare ones (pfEncounter.ts RARE_KINDS) are rare:<kind>. */
const pfEncId = (k: string): string => (k === 'pigeon' || k === 'bottle' ? `rare:${k}` : `woods:${k}`);

/**
 * Calm indoor rooms with long shaders: 30 FPS is plenty for them. Only the frame rate is capped; unlike
 * HEAVY_WORLDS they keep full resolution (Visa Window's ticket text must stay sharp).
 */
const CALM_WORLDS = new Set([2, 11, 13, 14, 16, 17]); // cascadeValley, visaWindow, residence, packout, farStation

/**
 * The most pixels drawn per screen point on a phone (1.5 elsewhere): over a third fewer pixels, so less heat and
 * battery, for a softness that is hard to see at that size. Chosen by eye from 1.5, 1.2 and 1.
 */
const PHONE_DPR = 1.2;
/** A touch screen with a short side of a phone's (a tablet's or a touch laptop's is 600 or more), either way up. */
function onPhone(): boolean {
  return Math.min(window.screen.width, window.screen.height) < 600 && window.matchMedia('(pointer: coarse)').matches;
}

const UNIFORM_NAMES = [
  'u_resolution',
  'u_time',
  'u_bass',
  'u_energy',
  'u_highs',
  'u_intensity',
  'u_pointer',
  'u_rain',
  'u_storm',
  'u_skyTop',
  'u_skyMid',
  'u_horizon',
  'u_accent',
  'u_sunCol',
  'u_sky',
  'u_cell',
  'u_frac',
  'u_seed',
  'u_pA',
  'u_pB',
  'u_pC',
  'u_pD',
  'u_c0',
  'u_c1',
  'u_c2',
  'u_ro',
  'u_fw',
  'u_sun',
  'u_gridPhase',
  'u_layerFrac',
  'u_layerCell',
  'u_noise',
  'u_onCall',
  'u_veranda', // tropicalCoast
  'u_sprintGlow',
  'u_rc', // rainCorridor
  'u_rcB', // rainCorridor
  'u_rcEnv', // rainCorridor
  'u_rcDist', // rainCorridor
  'u_rcDistB', // rainCorridor
  'u_rcMot', // rcMotorcade
  'u_rcTurn', // rcTurns
  'u_rcFA', // rcTurns
  'u_pfState', // pixelForest
  'u_pfLift', // pixelForest
  'u_pfTrav', // pixelForest
  'u_pfTravB', // pixelForest
  'u_pfTravRows', // pixelForest
  'u_pfEnc', // pfEncounter
  'u_pfEncTex', // pfEncounter
  'u_rangeX', // endlessRange
  'u_rangeY', // endlessRange
  'u_rangeE', // rangeSky
  'u_ntHalt', // nightTrain
  'u_ntLow', // nightTrain
  'u_ntDate', // nightTrain
  'u_ntStop', // nightTrain
  'u_ntStop2', // nightTrain
  'u_dfA', // deepField
  'u_csA', // cloudSea
  'u_csB', // cloudSea
  'u_csC', // cloudSea
  'u_vwA', // visaWindow
  'u_vwB', // visaWindow
  'u_vwC', // visaWindow
  'u_vwD', // visaWindow
  'u_vwFig', // visaWindow
  'u_resA', // residence
  'u_resB', // residence
  'u_resC', // residence
  'u_poolW', // poolside
  'u_poolE', // poolside
  'u_poolS', // poolside
  'u_bpW', // borderPost
  'u_bpE', // borderPost
  'u_bpR', // borderPost
  'u_bpS', // borderPost
  'u_neonE', // neonCity
  'u_neonS', // neonCity
  'u_evE', // sceneEvents
  'u_poA', // packout
  'u_fsA', // farStation
  'u_fsB', // farStation
  'u_fsC', // farStation
  'u_fsD', // farStation
  'u_fsE', // farStation
  'u_fsF', // farStation: the encounter
  'u_poB', // packout
  'u_poT', // packout
  'u_poS', // packout
  'u_poC', // packout
  'u_poD', // packout
] as const;

type UniformMap = Record<string, WebGLUniformLocation | null>;

interface WorldProgram {
  program: WebGLProgram;
  uniforms: UniformMap;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface RendererDebugInfo {
  webgl: boolean;
  world: number;
  scale: number;
  width: number;
  height: number;
  frameMs: number;
  targetMs: number;
  scaleChanges: number;
  reducedMotion: boolean;
  contextLost: boolean;
  shaderErrors: string[];
}

const FULL_CYCLE_SEC = 24 * 60; // Living Sky: one full day every 24 minutes
const TRANSITION_SEC = 0.9;

/**
 * Dual-layer procedural visual renderer.
 *
 * 1. WebGL2 world layer. Every world is its own lazily compiled program; four
 *    of them are infinite, seed-driven journeys (see journey.ts).
 * 2. Canvas2D overlay for rain streaks, mist and drifting starlight motes.
 *
 * Built for a locked-down 13" work laptop with integrated graphics:
 *  - dynamic resolution: the internal render size follows measured frame time
 *    (with hysteresis and probe back-off) instead of assuming the GPU can
 *    afford 1.5x DPR; CSS upscales the canvas;
 *  - raymarched worlds run at 30 FPS, Low-Power mode at 20 FPS and reduced size;
 *  - rendering stops entirely while the tab is hidden;
 *  - prefers-reduced-motion freezes all travel, scroll and twinkle;
 *  - a lost WebGL context (GPU process reset, driver update, dock/undock) is
 *    restored instead of leaving a black canvas for the rest of the day;
 *  - if WebGL2 or a shader is unavailable, a Canvas2D scene is painted instead.
 */
export class WorldRenderer {
  private worldCanvas: HTMLCanvasElement;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D | null;
  private world2d: CanvasRenderingContext2D | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private programs = new Map<number, WorldProgram | null>();
  /** Worlds whose program is being built in the background (KHR_parallel_shader_compile), by world index. */
  private building = new Map<number, { program: WebGLProgram; vs: WebGLShader; fs: WebGLShader }>();
  /** The world the listener picked while its program is still being built; the old world plays on until it is in. */
  private pendingWorld: number | null = null;
  /**
   * Skipping stations fast: a world's program is only compiled once the pick has rested a moment, so
   * the worlds skipped past are never built (where the browser cannot compile in the background, every
   * build stops the page). Its shader chunk is still fetched at once. The old world keeps moving meanwhile.
   */
  private buildHoldUntil = 0;
  private lastWorldPick = -1e9;
  /** The governor takes no evidence from frames around a world switch (builds and uploads, not the GPU's pace). */
  private governHoldUntil = 0;
  /** Worlds whose shader chunk could not be fetched (offline before it was ever cached): drawn by the fallback. */
  private srcFailed = new Set<number>();
  private sdFailed = false;
  private skySettled = false; // deskInbox idle rate
  private wakeAt = 0;
  private wasIdle = false;
  /** The snapshot on screen is held (not faded) until the pending world is ready. */
  private holdSnapshot = false;
  private blit: { program: WebGLProgram; tex: WebGLUniformLocation | null; alpha: WebGLUniformLocation | null } | null = null;
  private noiseTex: WebGLTexture | null = null;
  private snapshotTex: WebGLTexture | null = null;
  private contextLost = false;
  private shaderErrors: string[] = [];
  private parallelExt: { COMPLETION_STATUS_KHR: number } | null = null;
  private ntClockMs = -1e9;
  private ntDateVal = 0;
  private ntHourVal = 0;

  private config: DipLoFiConfig;
  private getMetrics: () => AudioMetrics;
  private journey = new Journey();

  private rafId = 0;
  private lastFrameMs = 0;
  /** Paint on the next animation frame without waiting out the frame interval (see wake). */
  private frameDue = false;
  private audioOnly = false;
  /** Audio only: the context was restored while nothing was drawn; it is set up again when the backdrop returns. */
  private glStale = false;
  /** Audio only: Laptop saver changed while nothing was drawn; the corridor's variant is rebuilt when the backdrop returns. */ // rainCorridor
  private rcStale = false; // rainCorridor
  private simTime = 0; // seconds fed to u_time; kept small (see wrapClock)
  private pointerX = 0;
  private pointerY = 0;
  private targetPointerX = 0;
  private targetPointerY = 0;

  // Sky
  private sky: SkyState;
  private driftSec = 0;
  private sprintProgress: number | null = null;
  private ntStop = new NightTrainStop(); // nightTrain: the train calls at a halt when a focus sprint completes
  private onCallTarget = 0;
  private entered = false;
  private cloudSeaSprintDoneMs = -1e9; // cloudSea: when the last focus sprint ran to its end
  private csStory: CloudSeaStory | null = null; // cloudSea: chapters of a long flight, driven by time on this world (loaded with the world)
  private onCall = 0;
  private veranda = 0; // tropicalCoast: Bossa Nova's Consulate Veranda (VD3), put away while on call
  private rcSessionSec = 0; // rainCorridor: real seconds since load (session details)
  private rcDoneSec = -1e9; // rainCorridor: session second the last focus sprint finished
  private rcQuiet = 0; // rainCorridor
  private rcQuietTarget = 0; // rainCorridor
  private rcMonth = new Date().getMonth() + 1; // rainCorridor: December brings string lights
  private rcTurnU = new Float32Array(4); // rcTurns: u_rcTurn
  private rcMot = new RcMotorcade(); // rcMotorcade: the very rare motorcade down the avenue
  private rcState = new RainCorridorState(); // rainCorridor: lens drops, wet streets, districts from the music
  private rcLowOf = new WeakMap<WebGLProgram, boolean>(); // rainCorridor: which variant (Laptop saver or not) each corridor program was built as
  private rcSwap: { program: WebGLProgram; vs: WebGLShader; fs: WebGLShader } | null = null; // rainCorridor: the other variant, building while the current one keeps drawing
  private pfSprintDoneAt = -1e12; // pixelForest: when the last focus sprint ran to completion (ms)
  private pfWalker: PfTraveller | null = null; // pixelForest: the courier on foot (loaded with the world)
  private pfBreak = false; // pixelForest: kept for the walker until it is loaded
  private pfLineFn: ((line: string) => void) | null = null; // pfEncounter
  private pfRare: 'pigeon' | 'bottle' | null = null; // pfEncounter: a rare one armed before the woods were ever loaded
  private pfNote: { show(text: string, still: boolean): void; stop(): void; dismiss(): boolean } | null = null; // the woods' 8-Bit Quest box (pfNote.ts)
  private seenFn: ((id: string) => void) | null = null;
  /** Scene scripts being fetched with their world's shader (world index). */
  private ctlPending = new Set<number>();
  private rangeWx = [0, 0]; // endlessRange
  private rangeDoneAt = -1; // endlessRange
  private rangeT0 = performance.now(); // endlessRange
  private rangeHold = [-1, -1]; // endlessRange
  private dfSprintDoneAt: number | null = null; // deepField: when the last focus sprint ran to the end (ms)
  private dfSpotter = new DeepFieldSpotter(); // deepField: files landmarks that were really on screen
  readonly vwDesk = new VisaWindowDesk(); // visaWindow: the queue, the ticket number and the red button
  /**
   * Opacity of the weather overlay canvas, owned here and nowhere else: 0 indoors (Visa Window, Inbox
   * Desk: no rain across the room), 1 everywhere else, and 1 at once whenever the Canvas2D fallback
   * has painted the scene onto that canvas.
   */
  private overlayAlpha = 1;
  private overlayAlphaCss = ''; // what the element's inline opacity was last set to
  private sceneOnOverlay = false; // this frame's scene is the Canvas2D fallback, painted on the overlay canvas
  private resW = [0, 0, 1, 0]; // residence: eased weights of the morning after, setup, reception, winding down
  private resToastAt = -1e9; // residence
  private pcSprintDoneAt = -1e9; // the classic postcards' sprint moment: when the last focus sprint ran to its end (ms)
  private resToast = 0; // residence: eased toast lift 0..1
  private resPlay = 0; // residence: eased 'the quartet is playing' 0..1
  private desk: DeskInboxHost; // deskInbox: the readable desktop is DOM, loaded on first use
  private po = new PackoutState(); // packout: time-of-day props, the box clock, the sprint box
  private fs = new FarStationState(); // farStation
  private fsBoardEl: FsBoard | null = null; // farStation: made on the first visit
  private fsQuiet = false; // farStation
  private fsEnc = new FsEncounters(); // farStation: encounters, the watch log and the shadow
  private fsLogEl: FsLog | null = null; // farStation: made on the first line
  private fsShadowFn: ((sec: number) => void) | null = null; // farStation: the music darkens with the shadow
  private get fsBoard(): FsBoard { // farStation
    if (!this.fsBoardEl) { this.fsBoardEl = new FsBoard(); this.fsBoardEl.setQuiet(this.fsQuiet); } // farStation
    return this.fsBoardEl; // farStation
  } // farStation
  private bp = new BorderScene(); // borderPost: time of day, the flags and the crossing's encounters
  private pool = new PoolScene(); // poolside: its own time-of-day palette, and the encounters on and over the pool
  private ev = new SceneEvents(); // studyWindow, nightTrain, residence, rainCorridor: what happens there now and then
  /** The glow in the clouds before distant thunder: eased level 0..1, and where along the skyline. */
  private storm = { level: 0, x: 0.5 };
  private neon = new NeonSky(); // neonCity: the airship now and then, and the wet grid in rain
  // neonCity: the rooftop beacons flash with the kick
  private nkEnv = 0;
  private nkLast = -1e9;
  private rangeEv = new RangeSky(); // rangeSky: now and then a far-off launch, or fireworks at night, over Endless Range
  private sd: SpaceDrift | null = null; // spaceDrift: now and then something drifts past in Deep Field (loaded on the first visit)
  private sdLoading = false; // spaceDrift

  // Transitions
  private activeWorld: number;
  private fadeAlpha = 0;
  private fadeSec = TRANSITION_SEC; // rcTurns: a turn's frame swap dissolves more slowly

  // Dynamic resolution
  private scale = 1;
  private emaMs = 0;
  private framesSinceChange = 0;
  private lastScaleChangeMs = 0;
  private nextProbeMs = 0;
  private probeBackoffMs = 8000;
  private probedAtMs = -1;
  private scaleBeforeProbe = 0;
  private scaleChanges = 0;
  private stallFrames = 0;

  // Motion preference
  private motionQuery: MediaQueryList | null = null;
  private reducedMotion = false;

  // Weather overlay
  private particles: Particle[] = [];
  private activeWeather: WeatherId;
  private overlayDirty = true;
  private moteSprite: HTMLCanvasElement | null = null;
  private mistSprite: HTMLCanvasElement | null = null;

  constructor(
    worldCanvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    initialConfig: DipLoFiConfig,
    getMetrics: () => AudioMetrics,
    audioOnly = false
  ) {
    this.audioOnly = audioOnly;
    this.fsWire(); // farStation
    this.worldCanvas = worldCanvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.config = { ...initialConfig };
    setRainCorridorLowPower(initialConfig.lowPower); // rainCorridor
    this.activeWeather = initialConfig.weather;
    this.getMetrics = getMetrics;
    this.activeWorld = WORLD_INDEX[initialConfig.world] ?? 0;
    this.ev.enter(EVENT_WORLDS[this.activeWorld] ?? null); // sceneEvents
    this.desk = new DeskInboxHost(initialConfig, audioOnly); // deskInbox
    this.desk.setActive(this.activeWorld === 12 && !audioOnly); // deskInbox
    this.sky = skyAt(TOD_INDEX[initialConfig.timeOfDay] ?? 3);
    this.journey.setSeed(initialConfig.seed);

    if (typeof window.matchMedia === 'function') {
      this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.motionQuery.matches;
      this.motionQuery.addEventListener?.('change', this.handleMotionChange);
    }

    this.worldCanvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.worldCanvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    // Audio only: no context is asked for until the backdrop is turned back on. A canvas that has handed
    // out a 2D context can never give a WebGL one, so nothing may draw on it until then either.
    this.needSource(this.activeWorld); // the scene's shader chunk, fetched alongside the rest of start-up (none in Audio only)
    if (!audioOnly) this.initWebGL();
    this.buildSprites();
    this.seedParticles(initialConfig.weather);
    this.resetScale();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.vwDesk.attach(() => this.activeWorld === 11 && !this.audioOnly && !this.contextLost && !!this.programs.get(11)); // visaWindow
    if (!audioOnly) this.rafId = requestAnimationFrame(this.loop);
  }

  /**
   * Audio only: stop drawing altogether (no frames, no shader builds, no scene timers). The world, the
   * journey and the config are kept, so turning it off picks the scene up where the listener left it.
   */
  setAudioOnly(on: boolean): void {
    if (on === this.audioOnly) return;
    this.audioOnly = on;
    if (on) this.pfNote?.stop();
    if (on) { this.fsBoardEl?.stop(); this.fsLogEl?.stop(); this.fsEnc.cancelShadow(); } // farStation
    if (on) this.bp.cancel(); // borderPost: the storm's wind stops with the scene
    this.wake();
    this.desk.setAudioOnly(on); // deskInbox
    this.desk.setActive(this.activeWorld === 12 && !on); // deskInbox
    if (on) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.vwDesk.rest(0); // visaWindow: the hand cursor goes with the scene
      return;
    }
    // The scene picked meanwhile is already the active one (updateConfig): no old world, no dissolve from it.
    this.pendingWorld = null;
    this.holdSnapshot = false;
    this.fadeAlpha = 0;
    if (!this.gl || this.glStale) {
      this.glStale = false;
      this.initWebGL();
    } else if (this.rcStale) this.rcRecompile(this.config.lowPower); // rainCorridor
    this.rcStale = false; // rainCorridor
    this.applyCanvasSize();
    // A lazy world switch still in flight when Audio only went on: pick it up again, or the canvas stays on the old world.
    const want = WORLD_INDEX[this.config.world] ?? 0;
    if (want !== this.activeWorld) {
      if (this.programs.has(want) || !this.programs.has(this.activeWorld)) this.switchWorld(want); // nothing built to dissolve from
      else {
        this.needSource(want);
        this.pendingWorld = want; // buildReady starts its build
      }
    }
    this.lastFrameMs = performance.now();
    this.emaMs = 0;
    this.framesSinceChange = 0;
    this.rafId = requestAnimationFrame(this.loop);
  }

  isAudioOnly(): boolean {
    return this.audioOnly;
  }

  /**
   * Building a program can freeze the page for seconds, so the engine first schedules enough music to play through it
   * (DipLoFiAudioEngine.reserve). False: not yet, ask again next frame. Asked on every frame of a build as well.
   */
  private roomToBuild: () => boolean = () => true;
  onBuild(ready: () => boolean): void { this.roomToBuild = ready; }

  // ---------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------

  updateConfig(next: DipLoFiConfig): void {
    this.wake();
    const prev = this.config;
    this.config = { ...next };

    if (next.timeOfDay !== prev.timeOfDay || next.skyDrift !== prev.skyDrift) this.driftSec = 0;

    const nextWorld = WORLD_INDEX[next.world] ?? 0;
    const seedChanged = next.seed !== prev.seed;
    const lookChanged = nextWorld !== this.activeWorld || (seedChanged && this.activeWorld >= 5);
    const worldChanged = nextWorld !== this.activeWorld;
    if (worldChanged) this.srcFailed.delete(nextWorld); // picked again: try its chunk again (the connection may be back)
    if (this.audioOnly) {
      // Audio only: nothing is built or drawn. The scene is only remembered, and built when the backdrop returns.
      this.pendingWorld = null;
      this.holdSnapshot = false;
      if (seedChanged) this.journey.setSeed(next.seed);
      if (worldChanged) this.switchWorld(nextWorld);
      if (next.lowPower !== prev.lowPower) {
        this.resetScale();
        setRainCorridorLowPower(next.lowPower); // rainCorridor: the next build is the right variant
        this.rcStale = true; // rainCorridor
      }
      if (next.weather !== this.activeWeather) this.seedParticles(next.weather);
      this.desk.setConfig(next); // deskInbox
      return;
    }
    if (worldChanged && !this.programs.has(nextWorld)) {
      if (this.pendingWorld !== null && this.pendingWorld !== nextWorld) this.dropBuild(this.pendingWorld);
      // Build the new world's program in the background. A plain world change keeps the old world
      // moving until it is ready, then dissolves; with a new seed too, the last frame is held instead
      // (the old world would otherwise jump to the new seed).
      const now = performance.now();
      this.buildHoldUntil = now + (now - this.lastWorldPick < 700 ? 500 : 250);
      this.lastWorldPick = now;
      this.needSource(nextWorld); // fetch its chunk now; buildReady compiles it once the pick has rested
      this.pendingWorld = nextWorld;
      if (seedChanged) {
        this.beginTransition();
        this.holdSnapshot = this.fadeAlpha > 0;
      }
      if (seedChanged) this.journey.setSeed(next.seed);
    } else {
      if (this.pendingWorld !== null) this.dropBuild(this.pendingWorld);
      this.pendingWorld = null;
      this.holdSnapshot = false;
      // Capture the frame on screen (old world, old seed) and dissolve it into the new one.
      if (lookChanged) this.beginTransition();
      if (seedChanged) this.journey.setSeed(next.seed);
      if (worldChanged) this.switchWorld(nextWorld);
    }
    if (next.lowPower !== prev.lowPower) this.resetScale();
    if (next.lowPower !== prev.lowPower) this.rcRecompile(next.lowPower); // rainCorridor
    if (next.weather !== this.activeWeather) this.seedParticles(next.weather);
    this.desk.setConfig(next); // deskInbox
  }

  private switchWorld(world: number): void {
    const profileChanged = HEAVY_WORLDS.has(world) !== HEAVY_WORLDS.has(this.activeWorld);
    this.activeWorld = world;
    this.storm.level = 0;
    this.sdFailed = false;
    if (world !== 10) this.pfNote?.stop(); // pfEncounter: the bottle's message goes with the woods
    if (world !== 16) { this.fsBoardEl?.stop(); this.fsLogEl?.stop(); this.fsEnc.cancelShadow(); } // farStation: the board goes with the shuttle
    this.governHoldUntil = performance.now() + 1500;
    this.desk.setActive(world === 12 && !this.audioOnly); // deskInbox
    if (world === 10) this.pfWalker?.enc.freshVisit(); // pfEncounter: arriving from another world starts the wait afresh (a hidden tab only pauses it)
    if (world === 14) this.po.resettle(); // packout: props snap to the current time of day
    if (world === 15) this.pool.resettle(this.poTod()); // poolside: the palette snaps to the time of day
    if (world === 17) this.bp.resettle(this.poTod()); // borderPost
    else this.bp.cancel(); // borderPost: a dust storm's shelter audio goes with the scene
    this.ev.enter(EVENT_WORLDS[world] ?? null); // sceneEvents
    if (world === 3) this.neon.resettle(this.config.weather === 'rain'); // neonCity: the grid is wet at once if it is raining
    if (profileChanged) this.resetScale();
  }

  /** neonCity: follow the kick the engine reports (an envelope from each kick as it is heard). */
  private neonKick(kick: number): void {
    if (kick > 0.05) this.nkLast = performance.now();
    this.nkEnv = kick;
  }

  /** neonCity: the kick envelope for the beacons, or -1 (their own slow blink) with no beat for 2.5 s or under reduced motion. */
  private neonBeat(): number {
    return !this.reducedMotion && performance.now() - this.nkLast < 2500 ? this.nkEnv : -1;
  }

  pfSprintDone(): void { this.pfSprintDoneAt = performance.now(); } // pixelForest: a focus sprint ran to completion
  pfSetBreak(on: boolean): void { this.pfBreak = on; if (this.pfWalker) this.pfWalker.breakOn = on; } // pixelForest: a timer break is running (the courier rests)
  pfOnEncounter(fn: (line: string) => void): void { this.pfLineFn = fn; if (this.pfWalker) this.pfWalker.enc.onLine = fn; } // pfEncounter: one quiet ticker line per encounter on the road
  poolOnEncounter(fn: (line: string) => void): void { this.pool.onLine = fn; } // poolside: one quiet caption when something drifts by
  poolForce(kind: number): void { this.pool.force(kind); } // poolside: tests
  bpOnEncounter(fn: (line: string) => void): void { this.bp.onLine = fn; } // borderPost: one quiet caption
  bpForce(kind: number, at = 0): void { this.bp.force(kind, at); } // borderPost: tests
  /** The Border: the dust storm begins (its seconds) or ends (0). main.ts gives the music its shelter. */ // borderPost
  bpOnStorm(fn: (sec: number) => void): void { this.bp.onStorm = fn; } // borderPost
  /** The Border: the encounter on now and seconds into it (tests). */ // borderPost
  get bpActive(): { kind: number; t: number } { return this.bp.active; } // borderPost
  /** Poolside: a focus sprint ran to its end: the pool lights swell and a ripple spreads (owner, 16 Dec 2026). */
  poolSprintDone(): void { this.poolDoneAt = performance.now(); } // poolside
  private fsMeasureIn = 0; // farStation
  /** Far Station: four times a second, how much of the screen's foot the control bar covers, so the sill sits above it. */ // farStation
  private fsMeasure(dt: number): void { // farStation
    this.fsMeasureIn -= dt; // farStation
    if (this.fsMeasureIn > 0) return; // farStation
    this.fsMeasureIn = 0.25; // farStation
    const vh = window.innerHeight; // farStation
    let top = vh; // farStation
    for (const id of ['control-dock', 'resting-line']) { // farStation
      const el = document.getElementById(id); // farStation
      if (!el) continue; // farStation
      const r = el.getBoundingClientRect(); // farStation
      const cs = getComputedStyle(el); // farStation
      if (r.width > 0 && r.height > 0 && r.top < vh - 1 && cs.visibility !== 'hidden' && +cs.opacity > 0.05) top = Math.min(top, r.top); // farStation
    } // farStation
    this.fs.setInset(vh > 0 ? (vh - top) / vh : 0); // farStation
  } // farStation
  /** Far Station: a sprint ran to its end: the dish sends a cable home. */ // farStation
  fsSprintDone(): void { this.fs.sprintDone(); if (this.activeWorld === 16 && !this.audioOnly) this.fsEnc.sprintCable(); } // farStation: filed and logged as the cable home
  /** Far Station: Quiet hours put the chancery's windows out one by one; the night watch's stays on. */ // farStation
  fsSetQuiet(on: boolean): void { this.fs.setQuiet(on); this.fsQuiet = on; this.fsBoardEl?.setQuiet(on); this.fsEnc.setQuiet(on); } // farStation
  /** Far Station: the shadow begins (seconds it lasts; 0: it was cut short). main.ts darkens the music with it. */ // farStation
  fsOnShadow(fn: (sec: number) => void): void { this.fsShadowFn = fn; } // farStation
  /** Far Station, tests: start an encounter or the shadow now. */ // farStation
  fsForce(kind: FeKind, at = 0): void { this.fsEnc.force(kind, at); } // farStation
  fsForceShadow(): void { this.fsEnc.forceShadow(); } // farStation
  /** Far Station: the encounter on now (tests), and the watch log's line. */ // farStation
  get fsEncounter(): string | null { return this.fsEnc.active; } // farStation
  get fsLogLine(): string { return this.fsLogEl?.line ?? ''; } // farStation
  private fsWire(): void { // farStation
    const e = this.fsEnc; // farStation
    e.onLog = (_k, log, board) => { // farStation
      (this.fsLogEl ??= new FsLog()).show(watchHeader(this.poTod(), this.config.skyDrift ? 0 : e.minutes), log, this.fsQuiet); // farStation
      this.fsBoardEl?.say(board); // farStation
    }; // farStation
    e.onShadow = (sec) => this.fsShadowFn?.(sec); // farStation
    e.onCable = () => this.fs.sprintDone(); // farStation
  } // farStation
  /** Far Station: the arrangement's section lights or dims the window band. */ // farStation
  fsSetSection(type: string | null): void { this.fs.setSection(type); this.fsBoardEl?.setSection(type); } // farStation
  /** Far Station: a timer break is running: a shuttle idles at the consular dock. */ // farStation
  fsSetBreak(on: boolean): void { this.fs.setBreak(on); } // farStation
  /** Far Station: every timer change, for the notice board's lines (arriving, final approach, the cable, the hold). */ // farStation
  fsTimer(t: FsTimer): void { this.fsLastTimer = t; this.fsBoardEl?.setTimer(t); } // farStation
  private fsLastTimer: FsTimer | null = null; // farStation
  /** Far Station: the line on the notice board now ('' when it is not up). For tests. */ // farStation
  get fsBoardLine(): string { return this.fsBoardEl?.showing ? this.fsBoardEl.line : ''; } // farStation
  private poolDoneAt = -1e9; // poolside
  /** Seconds since the last completed sprint while the payoff runs (32 s), else 0; held at 12 s under reduced motion. */
  private poolSprintSec(): number { // poolside
    const sec = (performance.now() - this.poolDoneAt) / 1000;
    if (sec <= 0 || sec >= 32) return 0;
    return this.reducedMotion ? 12 : sec;
  }
  evOnEncounter(fn: (line: string) => void): void { this.ev.onLine = fn; } // sceneEvents: one quiet caption
  evForce(kind: number, at = 0): void { this.ev.force(kind, at); } // sceneEvents: tests
  rangeOnEncounter(fn: (line: string) => void): void { this.rangeEv.onLine = fn; } // rangeSky: one short caption
  neonOnEncounter(fn: (line: string) => void): void { this.neon.onLine = fn; } // neonCity: a caption when the airship comes over
  private sdLineFn: ((line: string) => void) | null = null;
  sdOnEncounter(fn: (line: string) => void): void { this.sdLineFn = fn; if (this.sd) this.sd.onLine = fn; } // spaceDrift: one quiet caption as a stray goes by
  neonForce(): void { this.neon.force(); } // neonCity: tests

  /** Every encounter a scene shows, once each time it is seen (ids as in encounters.ts), for the Passport. */
  onEncounter(fn: (id: string) => void): void {
    this.seenFn = fn;
    if (this.pfWalker) this.pfWalker.enc.onSeen = (k) => fn(pfEncId(k));
    if (this.sd) this.sd.onSeen = fn;
    this.fsEnc.onSeen = fn; // farStation
    this.rangeEv.onSeen = fn;
    this.vwDesk.onSeen = fn;
    this.rcMot.onSeen = fn;
    this.pool.onSeen = fn; // poolside
    this.bp.onSeen = fn; // borderPost
    this.neon.onSeen = fn; // neonCity
    this.ev.onSeen = fn; // sceneEvents
    this.desk.onSeen = fn; // deskInbox: the courier's burn bag
  }

  private rcTurnFn: (() => void) | null = null;
  /** Rain Corridor: the flight has taken a corner. */ // rainCorridor
  rainCorridorOnTurn(fn: () => void): void { this.rcTurnFn = fn; } // rainCorridor

  private wholeFn: ((world: 'cloudSea' | 'deskInbox') => void) | null = null;
  /** A scene that tells one long story has been seen from end to end (Above the Weather, the Inbox Desk). */
  onWholeStory(fn: (world: 'cloudSea' | 'deskInbox') => void): void {
    this.wholeFn = fn;
    this.desk.onWholeDay = () => fn('deskInbox');
  }

  /** A very rare encounter armed at load: its scene plays it the next time it would show something. */
  armRare(id: RareId): void {
    if (id === 'pigeon' || id === 'bottle') { this.pfRare = id; this.pfWalker?.enc.armRare(id); }
    if (id === 'visaCourier') this.vwDesk.courierArmed = true;
    if (id === 'motorcade') this.rcMot.arm();
    if (id === 'inboxBurnBag') this.desk.armCourier(); // deskInbox
    if ((FAR_RARE as readonly string[]).includes(id)) this.fsEnc.armRare(id as FarRare); // farStation
    if (id in BP_RARE) this.bp.armRare(id as BorderRare); // borderPost
    if (id === 'windowCourier' || id === 'trainTunnel' || id === 'packoutCourier') this.ev.armRare(id satisfies SceneRare); // sceneEvents
  }
  /**
   * Optional: tie the sky to a focus sprint. Pass 0..1 as the sprint elapses and
   * the selected time of day deepens toward the next one (golden hour slides
   * into twilight, twilight into night); pass null when no sprint is running.
   * Ignored while Living Sky (config.skyDrift) is on.
   */
  setSprintProgress(progress: number | null): void {
    if (progress === null && this.sprintProgress !== null) this.rangeHold = [this.sprintProgress, performance.now()]; // endlessRange
    this.dfNoteSprint(progress); // deepField
    this.sprintProgress = progress === null ? null : Math.max(0, Math.min(1, progress));
    this.po.sprint(progress); // packout: a new sprint opens the next box
  }

  vwSprintDone(): void { this.vwDesk.sprintDone(); } // visaWindow: a focus sprint ran to its end
  ntSprintDone(): void { if (this.activeWorld === 7) this.ntStop.sprintDone(); } // nightTrain: a focus sprint ran to its end
  ntBreak(endsAt: number | null): void { this.ntStop.breakEndsAt = endsAt; } // nightTrain: the train may stand until the break ends

  deskSprintDone(): void { this.desk.sprintDone(); } // deskInbox: a focus sprint ran to its end
  deskSetPlaying(on: boolean): void { this.desk.setPlaying(on); } // deskInbox: the story follows listening time
  deskSetTheme(theme: 'auto' | 'light' | 'dark'): void { this.desk.setTheme(theme); } // deskInbox: the listener's light / dark choice
  /** v5 WO-0.2: the graphics card's name, as the browser reports it (null with no WebGL2, e.g. in Audio only before any scene). */
  glRenderer(): string | null {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof r === 'string' ? r : null;
  }
  /** "Postcards from the Pouch": the joke strays drift through every station's space scenes, Space Ambient's too (v5 WO-0.6). */
  setPouchStrays(on: boolean): void { this.pouchStrays = on; this.fsEnc.setStrays(on); }
  private pouchStrays = false;
  deskSetQuiet(on: boolean): void { this.desk.setQuiet(on); } // deskInbox: no courier visit in Quiet hours
  deskDismissCourier(): boolean { return this.desk.dismissCourier(); } // deskInbox: Esc sends the courier off
  pfDismissNote(): boolean { return this.pfNote?.dismiss() ?? false; } // pfEncounter: Esc closes the bottle's message
  deskForceCourier(): void { this.desk.forceCourier(); } // deskInbox: tests
  poSprintDone(): void { this.po.sprintDone(); } // packout: a focus sprint ran to its end: tape the box, tick the list

  rangeSprintDone(): void { this.rangeDoneAt = performance.now(); this.rangeHold = [-1, -1]; } // endlessRange

  /** deepField: a new sprint clears the last finished star (completion itself arrives via dfSprintDone). */
  private dfNoteSprint(progress: number | null): void {
    if (progress !== null && progress < 0.5) this.dfSprintDoneAt = null; // deepField: a new sprint takes over the globule
  }

  /** deepField: a focus sprint really completed (main.ts watches timer.completedSprints): the protostar stays lit. */ // deepField
  dfSprintDone(): void { // deepField
    this.dfSprintDoneAt = performance.now(); // deepField
    if (this.activeWorld === 8) this.dfSpotter.fileProtostar(this.config.seed); // deepField: file it in the field log
  } // deepField

  /** The four classic postcards: a focus sprint ran to its end, so each plays its own quiet moment (V4V-06). */
  postcardSprintDone(): void { this.pcSprintDoneAt = performance.now(); }
  /** (envelope 0..1, seconds since): ~32 s, in over 2 s and out over the last 10. Still under reduced motion. */
  private postcardGlow(): [number, number] {
    const sec = (performance.now() - this.pcSprintDoneAt) / 1000;
    if (sec < 0 || sec > 32) return [0, 0];
    const env = Math.min(1, sec / 2) * Math.min(1, (32 - sec) / 10);
    return [env * env * (3 - 2 * env), this.reducedMotion ? 12 : sec];
  }

  /** The Residence: a focus sprint really completed: the room raises a toast. */ // residence
  resSprintDone(): void { this.resToastAt = performance.now(); } // residence
  /** The Residence: ease the room's state (time of day, toast, music) toward its targets. */ // residence
  private resTick(dt: number, energy: number): void { // residence
    const base = TOD_INDEX[this.config.timeOfDay] ?? 3; // residence
    let tod = base; // residence
    if (this.config.skyDrift) tod = base + (this.driftSec / FULL_CYCLE_SEC) * 4; // residence
    else if (this.sprintProgress !== null && base < 3) tod = base + this.sprintProgress; // residence
    tod = ((tod % 4) + 4) % 4; // residence
    const k = dt <= 0 ? 1 : 1 - Math.exp(-dt / 1.4); // residence
    for (let i = 0; i < 4; i++) { // residence
      const d = Math.abs(tod - i); // residence
      const want = Math.max(0, 1 - Math.min(d, 4 - d)); // residence: linear between neighbouring times of day
      this.resW[i] += (want - this.resW[i]) * k; // residence
    } // residence
    const since = (performance.now() - this.resToastAt) / 1000; // residence
    const lift = since < 0 || since > 11 ? 0 : Math.min(1, since / 2.5) * Math.min(1, Math.max(0, (11 - since) / 3.5)); // residence
    this.resToast = lift * lift * (3 - 2 * lift); // residence
    const kp = dt <= 0 ? 1 : 1 - Math.exp(-dt / 2.2); // residence
    this.resPlay += ((energy > 0.015 ? 1 : 0) - this.resPlay) * kp; // residence
  } // residence
  /** The Residence uniforms: room state, low power + weather + toast + music, camera drift. */ // residence
  private resUniforms(u: UniformMap): void { // residence
    const gl = this.gl!; // residence
    const calm = this.reducedMotion ? 0 : 1; // residence
    const wx = { clear: 0, rain: 1, mist: 2, starlight: 3 }[this.config.weather] ?? 0; // residence
    gl.uniform4f(u.u_resA, this.resW[0], this.resW[1], this.resW[2], this.resW[3]); // residence
    gl.uniform4f(u.u_resB, this.config.lowPower ? 1 : 0, wx, this.resToast * calm, this.resPlay); // residence
    gl.uniform4f(u.u_resC, this.journey.resT, this.resToast, calm, 0); // residence
  } // residence

  /** Staffer on Duty: the beach scene shows the work laptop and phone (fades in and out). */
  setOnCall(on: boolean): void {
    this.onCallTarget = on ? 1 : 0;
  }

  /** Landing screen: hold encounter/event timers until the listener enters the app. */
  setEntered(entered: boolean): void {
    this.entered = entered;
  }

  /** Rain Corridor: quiet hours dim the signs and thin the sky traffic. */ // rainCorridor
  setRainCorridorQuiet(on: boolean): void { this.rcQuietTarget = on ? 1 : 0; } // rainCorridor
  /** Rain Corridor: a focus sprint really completed (not paused or stopped). */ // rainCorridor
  rainCorridorSprintDone(): void { this.rcDoneSec = this.rcSessionSec; } // rainCorridor
  /** Rain Corridor: the arrangement's current section drifts the flight between districts. */ // rainCorridor
  setRainCorridorSection(type: string | null): void { this.rcState.setSection(type); } // rainCorridor
  /** Rain Corridor: music audibly playing; silence or pause settles the city to neutral. */ // rainCorridor
  setRainCorridorPlaying(on: boolean): void { this.rcState.setPlaying(on); } // rainCorridor
  /** Rain Corridor: Low Power compiles a leaner variant of the corridor (see glsl/rainCorridor.ts). */ // rainCorridor
  private rcRecompile(low: boolean): void { // rainCorridor
    setRainCorridorLowPower(low); // rainCorridor
    const gl = this.gl; // rainCorridor
    if (!gl || this.contextLost) { this.programs.delete(9); this.rcSwap = null; return; } // rainCorridor: nothing to keep; the next build picks the variant up
    const drop = (b: { program: WebGLProgram; vs: WebGLShader; fs: WebGLShader }): void => { gl.deleteProgram(b.program); gl.deleteShader(b.vs); gl.deleteShader(b.fs); }; // rainCorridor
    // A build still in flight was started for the other variant: abandon it, whichever kind it is. // rainCorridor
    if (this.rcSwap) { drop(this.rcSwap); this.rcSwap = null; } // rainCorridor
    const first = this.building.get(9); // rainCorridor
    if (first) { drop(first); this.building.delete(9); this.startBuild(9); return; } // rainCorridor: the corridor's first build (it may be the pending world): start it again
    const cur = this.programs.get(9); // rainCorridor
    if (!cur) { this.programs.delete(9); return; } // rainCorridor: never built, or a failed build: compiled on next use
    if (this.rcLowOf.get(cur.program) === low) return; // rainCorridor: toggled back before the swap: the program in use is already the right one
    // Keep drawing with the program in use and build its replacement on the side (see rcSwapPoll). // rainCorridor
    this.rcSwap = this.compileAsync(9); // rainCorridor
    if (!this.rcSwap) { gl.deleteProgram(cur.program); this.programs.delete(9); } // rainCorridor: could not even start: fall back to a plain rebuild on next use
  } // rainCorridor
  /** Rain Corridor: once the other variant has finished building, it takes over from the one on screen. */ // rainCorridor
  private rcSwapPoll(): void { // rainCorridor
    const gl = this.gl; // rainCorridor
    const b = this.rcSwap; // rainCorridor
    if (!b || !gl || this.contextLost) return; // rainCorridor
    this.roomToBuild(); // rainCorridor
    const ext = this.parallelExt; // rainCorridor
    if (ext && !gl.getProgramParameter(b.program, ext.COMPLETION_STATUS_KHR)) return; // rainCorridor
    this.rcSwap = null; // rainCorridor
    const entry = this.finishBuild(9, b); // rainCorridor
    if (gl.isContextLost()) return; // rainCorridor
    const old = this.programs.get(9); // rainCorridor
    if (!entry) return; // rainCorridor: the variant would not build (logged): better the other variant than no corridor
    if (old) gl.deleteProgram(old.program); // rainCorridor
    this.programs.set(9, entry); // rainCorridor
    this.governHoldUntil = Math.max(this.governHoldUntil, performance.now() + 800);
  } // rainCorridor
  /** Above the Weather: a focus sprint just ran to its end (not paused or stopped). */ // cloudSea
  cloudSeaSprintDone(): void { this.cloudSeaSprintDoneMs = performance.now(); } // cloudSea
  /** Above the Weather: a 22-degree halo eases in for ~90 s after a completed sprint. */ // cloudSea
  private cloudSeaHalo(): number { // cloudSea
    const s = (performance.now() - this.cloudSeaSprintDoneMs) / 1000; // cloudSea
    return s < 0 || s > 100 ? 0 : Math.min(1, s / 6) * Math.min(1, (100 - s) / 20); // cloudSea
  } // cloudSea

  /** Diagnostics for tests and for a future "render stats" readout. */
  getDebugInfo(): RendererDebugInfo {
    return {
      webgl: !!this.gl && !this.contextLost,
      world: this.activeWorld,
      scale: this.scale,
      width: this.worldCanvas.width,
      height: this.worldCanvas.height,
      frameMs: this.emaMs,
      targetMs: this.targetMs(),
      scaleChanges: this.scaleChanges,
      reducedMotion: this.reducedMotion,
      contextLost: this.contextLost,
      shaderErrors: [...this.shaderErrors],
    };
  }

  /** Test hook: pretend `seconds` of travel and sky drift have elapsed. */
  debugSkip(seconds: number): void {
    this.journey.skip(seconds);
    this.simTime += seconds;
    this.rcSessionSec += seconds; // rainCorridor
    this.po.skip(seconds); // packout
    if (this.config.skyDrift) this.driftSec += seconds;
    this.wrapClock(false);
  }

  /** Test hook: draw one frame immediately (bypasses rAF pacing). */
  debugRenderNow(settleSky = true): void {
    if (this.audioOnly) return;
    if (settleSky) this.sky = this.targetSky();
    if (settleSky) this.po.resettle(); // packout
    this.fadeAlpha = 0;
    this.renderFrame(0, performance.now());
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.worldCanvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.worldCanvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.motionQuery?.removeEventListener?.('change', this.handleMotionChange);
    this.vwDesk.detach(); // visaWindow
    this.fsBoardEl?.stop(); // farStation
    this.fsLogEl?.stop(); // farStation
    this.fsEnc.cancelShadow(); // farStation
    this.bp.cancel(); // borderPost
    // release the GPU's copies too, rather than waiting for the context to be collected
    const gl = this.gl;
    if (gl && !this.contextLost) {
      for (const b of this.building.values()) {
        gl.deleteProgram(b.program);
        gl.deleteShader(b.vs);
        gl.deleteShader(b.fs);
      }
      this.building.clear();
      if (this.rcSwap) {
        gl.deleteProgram(this.rcSwap.program);
        gl.deleteShader(this.rcSwap.vs);
        gl.deleteShader(this.rcSwap.fs);
        this.rcSwap = null;
      }
      for (const p of this.programs.values()) if (p) gl.deleteProgram(p.program);
      this.programs.clear();
      if (this.blit) gl.deleteProgram(this.blit.program);
      if (this.snapshotTex) gl.deleteTexture(this.snapshotTex);
      if (this.noiseTex) gl.deleteTexture(this.noiseTex);
      this.blit = null;
      this.snapshotTex = null;
      this.noiseTex = null;
    }
  }

  // ---------------------------------------------------------------------
  // WebGL setup
  // ---------------------------------------------------------------------

  private initWebGL(): void {
    this.programs.clear();
    this.building.clear();
    this.rcSwap = null; // rainCorridor
    this.blit = null;
    this.noiseTex = null;
    this.snapshotTex = null;
    try {
      const gl =
        this.gl ??
        this.worldCanvas.getContext('webgl2', {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          powerPreference: 'default',
        });
      if (!gl) return;
      this.gl = gl;
      this.parallelExt = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      // Attribute 0 is bound to a_position for every program (see link()).
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      // Value-noise lattice (see noiseTexture.ts)
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.FLOAT, createNoiseData());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      this.noiseTex = tex;

      const blitProg = this.link(gl, VERTEX_SHADER, BLIT_FRAGMENT, 'blit');
      if (blitProg) {
        this.blit = {
          program: blitProg,
          tex: gl.getUniformLocation(blitProg, 'u_tex'),
          alpha: gl.getUniformLocation(blitProg, 'u_alpha'),
        };
      }
    } catch (err) {
      this.shaderErrors.push(`init: ${String(err)}`);
      this.gl = null;
    }
  }

  private link(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string, label: string): WebGLProgram | null {
    const compile = (type: number, src: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh) ?? 'unknown';
        if (!gl.isContextLost()) {
          this.shaderErrors.push(`${label}: ${log}`);
          console.warn(`DipLoFi shader compile error (${label}):`, log);
        }
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'a_position');
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) {
        const log = gl.getProgramInfoLog(prog) ?? 'unknown';
        this.shaderErrors.push(`${label}: ${log}`);
        console.warn(`DipLoFi shader link error (${label}):`, log);
      }
      return null;
    }
    return prog;
  }

  /** Start building a world's program without waiting on it (where the browser compiles in the background). */
  private startBuild(world: number): void {
    const gl = this.gl;
    if (!gl || this.contextLost || this.programs.has(world) || this.building.has(world)) return;
    if (!this.needSource(world)) return; // its chunk is on the way: buildReady starts the build when it is in
    const b = this.compileAsync(world);
    if (b) this.building.set(world, b);
  }

  /** Kick off a compile and link of a world's program; nothing here waits for the result. */
  private compileAsync(world: number): { program: WebGLProgram; vs: WebGLShader; fs: WebGLShader } | null {
    const gl = this.gl;
    if (!gl || this.contextLost) return null;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(vs, VERTEX_SHADER);
    gl.shaderSource(fs, buildFragmentShader(world));
    if (world === 9) this.rcLowOf.set(program, rainCorridorDefines() !== ''); // rainCorridor: the variant this source was written for
    gl.compileShader(vs);
    gl.compileShader(fs);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, 'a_position');
    gl.linkProgram(program);
    return { program, vs, fs };
  }

  /** Turn a finished background build into a usable program (null, with the error logged, if it failed). */
  private finishBuild(world: number, b: { program: WebGLProgram; vs: WebGLShader; fs: WebGLShader }): WorldProgram | null {
    const gl = this.gl!;
    let entry: WorldProgram | null = null;
    if (gl.getProgramParameter(b.program, gl.LINK_STATUS)) {
      const uniforms: UniformMap = {};
      for (const n of UNIFORM_NAMES) uniforms[n] = gl.getUniformLocation(b.program, n);
      entry = { program: b.program, uniforms };
    } else if (!gl.isContextLost()) {
      const log = gl.getShaderInfoLog(b.fs) || gl.getShaderInfoLog(b.vs) || gl.getProgramInfoLog(b.program) || 'unknown';
      this.shaderErrors.push(`world ${world}: ${log}`);
      console.warn(`DipLoFi shader build error (world ${world}):`, log);
      gl.deleteProgram(b.program);
    }
    gl.deleteShader(b.vs);
    gl.deleteShader(b.fs);
    return entry;
  }

  /**
   * A world's shader chunk is here (true), or has been asked for (false). Never fetches in Audio only,
   * and stops asking once a fetch has failed (offline before the chunk was ever cached).
   */
  private needSource(world: number): boolean {
    if (this.srcFailed.has(world)) return false;
    const shader = worldShaderReady(world);
    const ctl = this.ctlReady(world);
    if (shader && ctl) return true;
    if (this.audioOnly) return false;
    if (!shader) {
      void loadWorldShader(world).then((ok) => {
        if (!ok) this.srcFailed.add(world);
        this.wake();
      });
    }
    if (!ctl) this.loadCtl(world);
    return false;
  }

  /** The active world's chunk is still being fetched: nothing to draw yet, and no reason for the fallback. */
  private sourcePending(world: number): boolean {
    return !this.srcFailed.has(world) && (!worldShaderReady(world) || !this.ctlReady(world));
  }

  /** Everything a world needs is here, but its program has not been tried yet (a failed one is kept as null). */
  private awaitingBuild(world: number): boolean {
    return !this.srcFailed.has(world) && !this.programs.has(world);
  }

  /** The scene scripts a world cannot draw without are here (8-Bit Woods: the walker; Above the Weather: its chapters). */
  private ctlReady(world: number): boolean {
    return world === 10 ? !!this.pfWalker : world === 6 ? !!this.csStory : true;
  }

  /** Fetch a world's scene script (its own chunk). A failed fetch is treated like a failed shader chunk. */
  private loadCtl(world: number): void {
    if (this.ctlPending.has(world)) return;
    this.ctlPending.add(world);
    const done = (): void => { this.ctlPending.delete(world); this.wake(); };
    const fail = (): void => { this.srcFailed.add(world); done(); };
    if (world === 10) {
      import('./pfTraveller').then((m) => {
        const w = new m.PfTraveller();
        w.breakOn = this.pfBreak;
        if (this.pfLineFn) w.enc.onLine = this.pfLineFn;
        const fn = this.seenFn;
        if (fn) w.enc.onSeen = (k) => fn(pfEncId(k));
        if (this.pfRare) w.enc.armRare(this.pfRare);
        const note = new m.PfNote();
        this.pfNote = note;
        w.enc.onNote = (text, still) => (text ? note.show(text, still) : note.stop());
        this.pfWalker = w;
        done();
      }, fail);
    } else if (world === 6) {
      import('./cloudSeaStory').then((m) => { this.csStory = new m.CloudSeaStory(); this.csStory.onAllSeen = () => this.wholeFn?.('cloudSea'); done(); }, fail);
    } else done();
  }

  /** Space drift (Deep Field): fetched on the first visit; until then nothing drifts past. */
  private sdLoad(): void {
    if (this.sd || this.sdLoading || this.sdFailed || this.audioOnly) return;
    this.sdLoading = true;
    import('./spaceDrift').then((m) => {
      const d = new m.SpaceDrift();
      if (this.seenFn) d.onSeen = this.seenFn;
      d.roomToBuild = () => this.roomToBuild();
      d.onLine = this.sdLineFn;
      this.sd = d;
      this.governHoldUntil = Math.max(this.governHoldUntil, performance.now() + 800);
    }, () => {
      this.sdLoading = false;
      this.sdFailed = true;
    });
  }

  /** Drops an abandoned background program build so it never leaks or paralyzes the resolution governor. */
  private dropBuild(world: number): void {
    const b = this.building.get(world);
    if (!b) return;
    this.building.delete(world);
    const gl = this.gl;
    if (gl && !this.contextLost) {
      gl.deleteProgram(b.program);
      gl.deleteShader(b.vs);
      gl.deleteShader(b.fs);
    }
  }

  /** True once a world's program can be drawn without a wait (built, failed, or nothing to build). */
  private buildReady(world: number): boolean {
    if (this.programs.has(world)) return true;
    const gl = this.gl;
    if (!gl || this.contextLost) return true;
    if (!this.needSource(world)) return this.srcFailed.has(world); // still fetching; or failed, and the fallback draws it
    if (!this.building.has(world)) {
      if (performance.now() < this.buildHoldUntil) return false; // still skipping: wait for the pick to rest
      if (!this.roomToBuild()) return false;
      this.startBuild(world); // the chunk has just come in
      if (!this.building.has(world)) return true;
    }
    this.roomToBuild(); // keep the music's reserve through the build and the first frames after it
    const b = this.building.get(world)!;
    const ext = this.parallelExt;
    if (ext && !gl.getProgramParameter(b.program, ext.COMPLETION_STATUS_KHR)) return false;
    this.building.delete(world);
    const entry = this.finishBuild(world, b);
    if (!gl.isContextLost()) this.programs.set(world, entry);
    return true;
  }

  /** Compile a world's program on first use. Returns null if it cannot be built. */
  private programFor(world: number): WorldProgram | null {
    const gl = this.gl;
    if (!gl || this.contextLost) return null;
    if (world === 6 && this.csStory?.need && (!this.csStory.unbuilt || this.roomToBuild())) { const p = this.csStory.program(gl, VERTEX_SHADER, () => buildFragmentShader(6), UNIFORM_NAMES); if (p) { this.governHoldUntil = Math.max(this.governHoldUntil, performance.now() + 800); return p; } } // cloudSea: a chapter's build of the program
    if (this.programs.has(world)) return this.programs.get(world) ?? null;
    if (!this.needSource(world)) return null; // the chunk is on its way (see sourcePending)
    if (!this.roomToBuild()) return null; // a moment later (see awaitingBuild)
    if (this.building.has(world)) this.dropBuild(world);
    const program = this.link(gl, VERTEX_SHADER, buildFragmentShader(world), `world ${world}`);
    let entry: WorldProgram | null = null;
    if (program) {
      if (world === 9) this.rcLowOf.set(program, rainCorridorDefines() !== ''); // rainCorridor
      const uniforms: UniformMap = {};
      for (const n of UNIFORM_NAMES) uniforms[n] = gl.getUniformLocation(program, n);
      entry = { program, uniforms };
    }
    if (!gl.isContextLost()) this.programs.set(world, entry);
    return entry;
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault(); // required, or the browser never restores the context
    this.contextLost = true;
    this.programs.clear();
    this.building.clear();
    this.rcSwap = null; // rainCorridor
    this.csStory?.drop(); // cloudSea
    this.sd?.drop(); // spaceDrift
    this.blit = null;
    this.fadeAlpha = 0;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    // Audio only: nothing is compiled until the backdrop comes back (setAudioOnly sets the context up then).
    if (this.audioOnly) {
      this.glStale = true;
      return;
    }
    this.initWebGL();
    this.applyCanvasSize();
    // recompiling the shaders stalls a few frames; do not let the governor read that as load
    this.emaMs = 0;
    this.framesSinceChange = 0;
    this.lastScaleChangeMs = performance.now();
  };

  // ---------------------------------------------------------------------
  // Sizing & dynamic resolution
  // ---------------------------------------------------------------------

  /**
   * Inbox Desk (12) once everything has settled: the wallpaper behind the DOM desk is a still picture,
   * so one frame a second is enough. Any settings change wakes it for a few seconds (V4V-04).
   */
  private deskIdle(): boolean {
    return this.activeWorld === 12 && this.fadeAlpha <= 0 && this.pendingWorld === null && !this.config.skyDrift && this.skySettled && performance.now() - this.wakeAt > 3000;
  }

  /**
   * Back to full rate at once (a settings change). Only the wait for the next frame is skipped: the time since
   * the last one stays true. (Zeroing lastFrameMs here made every frame of a slider drag count as the longest
   * step allowed, so scenes ran up to six times too fast while a slider moved.)
   */
  private wake(): void {
    this.wakeAt = performance.now();
    this.frameDue = true;
  }

  private targetMs(): number {
    if (this.deskIdle()) return 1000;
    if (this.reducedMotion) return 250;
    if (this.config.lowPower) return 50;
    if (this.activeWorld === 12) return 33.3; // deskInbox: a still wallpaper behind the desk needs no more than 30 FPS
    if (CALM_WORLDS.has(this.activeWorld)) return 33.3;
    return HEAVY_WORLDS.has(this.activeWorld) ? 33.3 : 16.7;
  }

  private scaleBounds(): { min: number; max: number; start: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, onPhone() ? PHONE_DPR : 1.5);
    const heavy = HEAVY_WORLDS.has(this.activeWorld);
    if (this.config.lowPower) {
      return heavy ? { min: 0.28, max: 0.5, start: 0.38 } : { min: 0.3, max: 0.65, start: 0.65 };
    }
    return heavy
      ? { min: 0.35, max: Math.min(dpr, 1.0), start: 0.5 }
      : { min: 0.35, max: dpr, start: Math.min(dpr, 1.25) };
  }

  private resetScale(): void {
    const b = this.scaleBounds();
    this.scale = Math.max(b.min, Math.min(b.max, b.start));
    this.emaMs = 0;
    this.framesSinceChange = 0;
    this.lastScaleChangeMs = performance.now();
    this.probeBackoffMs = 8000;
    this.nextProbeMs = this.lastScaleChangeMs + 4000;
    this.probedAtMs = -1;
    this.applyCanvasSize();
  }

  private applyCanvasSize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cw = Math.max(1, Math.floor(w * this.scale));
    const ch = Math.max(1, Math.floor(h * this.scale));
    if (this.worldCanvas.width !== cw || this.worldCanvas.height !== ch) {
      this.worldCanvas.width = cw;
      this.worldCanvas.height = ch;
    }

    // the 2D overlay follows the governor: once it has had to lower the scene's resolution, rain and motes
    // are drawn at 1x too (V4V-04)
    const throttled = this.scale < this.scaleBounds().max - 0.05;
    const overlayDpr = this.config.lowPower || throttled ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const ow = Math.max(1, Math.floor(w * overlayDpr));
    const oh = Math.max(1, Math.floor(h * overlayDpr));
    if (this.overlayCanvas.width !== ow || this.overlayCanvas.height !== oh) {
      this.overlayCanvas.width = ow;
      this.overlayCanvas.height = oh;
    }
    this.overlayCtx?.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
    this.overlayDirty = true;
  }

  private setScale(next: number, now: number): void {
    const b = this.scaleBounds();
    const clamped = Math.max(b.min, Math.min(b.max, next));
    if (Math.abs(clamped - this.scale) < 0.02) return;
    this.scale = clamped;
    this.scaleChanges++;
    this.lastScaleChangeMs = now;
    this.framesSinceChange = 0;
    this.emaMs = 0;
    this.applyCanvasSize();
  }

  /**
   * Frame-time governor. rAF intervals lengthen as soon as the GPU cannot keep
   * up, so they are a portable load signal (no timer-query extension needed).
   *  - sustained slow frames  -> shrink the render size proportionally;
   *  - sustained on-time frames -> occasionally probe one step up; a probe that
   *    immediately causes slow frames is rolled back and the next probe is
   *    pushed out exponentially (8 s -> 16 s ... 10 min), so quality never
   *    oscillates visibly.
   */
  private governScale(deltaMs: number, now: number): void {
    if (this.reducedMotion) return;
    if (this.pendingWorld !== null || this.building.size > 0 || now < this.governHoldUntil) {
      // a world is loading or has just come in: these frames say nothing about the GPU's steady pace
      this.stallFrames = 0;
      this.framesSinceChange = 0;
      this.emaMs = 0;
      return;
    }
    // One long frame is a hiccup (GC, tab switch, shader compile) and is ignored;
    // three in a row is a machine that genuinely cannot keep up.
    if (deltaMs > 400) {
      if (++this.stallFrames < 3) return;
      deltaMs = 400;
    } else {
      this.stallFrames = 0;
    }
    // The first frames after a resize or world switch include buffer reallocation
    // and lazy shader compilation: not evidence about steady-state cost.
    if (this.framesSinceChange++ < 2) return;
    this.emaMs = this.emaMs === 0 ? deltaMs : this.emaMs * 0.88 + deltaMs * 0.12;
    const target = this.targetMs();
    // Normally wait for 14 frames of evidence; when badly over budget, 4 is plenty.
    const enough = this.framesSinceChange >= 14 || (this.framesSinceChange >= 4 && this.emaMs > target * 3);
    if (!enough || now - this.lastScaleChangeMs < 1100) return;

    const b = this.scaleBounds();
    if (this.emaMs > target * 1.3) {
      if (this.probedAtMs > 0 && now - this.probedAtMs < 6000) {
        // The last upscale was too ambitious: go back and wait longer before trying again.
        this.probeBackoffMs = Math.min(this.probeBackoffMs * 2, 600000);
        this.nextProbeMs = now + this.probeBackoffMs;
        this.probedAtMs = -1;
        this.setScale(this.scaleBeforeProbe, now);
        return;
      }
      if (this.scale > b.min + 0.01) {
        const ratio = Math.sqrt(target / this.emaMs) * 0.96;
        this.nextProbeMs = now + this.probeBackoffMs;
        this.setScale(this.scale * Math.max(0.6, Math.min(0.92, ratio)), now);
      }
    } else if (this.emaMs < target * 1.12) {
      if (this.probedAtMs > 0 && now - this.probedAtMs >= 6000) {
        this.probedAtMs = -1;
        this.probeBackoffMs = Math.max(8000, Math.round(this.probeBackoffMs * 0.5));
      }
      if (now >= this.nextProbeMs && this.scale < b.max - 0.01) {
        this.scaleBeforeProbe = this.scale;
        this.probedAtMs = now;
        this.nextProbeMs = now + this.probeBackoffMs;
        this.setScale(this.scale * 1.15, now);
      }
    }
  }

  private handleResize = (): void => {
    this.wake();
    this.applyCanvasSize();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.targetPointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.targetPointerY = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
  };

  private handleVisibility = (): void => {
    if (!document.hidden) {
      this.lastFrameMs = performance.now();
      this.emaMs = 0;
      this.framesSinceChange = 0;
      // Nobody was watching: a free moment to re-base the shader clock.
      this.wrapClock(false);
    }
  };

  private handleMotionChange = (e: MediaQueryListEvent): void => {
    this.reducedMotion = e.matches;
    this.resetScale();
  };

  // ---------------------------------------------------------------------
  // Frame loop
  // ---------------------------------------------------------------------

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    // No rendering at all while the tab is hidden (audio keeps playing).
    if (document.hidden) return;

    // 2 ms of tolerance: a 60 Hz display delivers frames 16.6 ms apart, and
    // v1's strict "< 16" test dropped every frame that arrived a hair early.
    const delta = now - this.lastFrameMs;
    const early = delta < this.targetMs() - 2;
    if (early && !this.frameDue) return;
    this.frameDue = false;
    this.lastFrameMs = now;
    const idle = this.deskIdle();
    if (idle !== this.wasIdle) { this.wasIdle = idle; this.emaMs = 0; this.framesSinceChange = 0; }
    // dt is capped so a hiccup cannot fling anything forward, but the cap has to cover the frame interval:
    // under reduced motion frames come 250 ms apart, and a 0.1 s cap ran every slow clock (time of day,
    // encounter waits, session details) at 0.4x. Travel and twinkle stay frozen there regardless (motion = 0).
    const dt = Math.min(Math.max(0.1, this.targetMs() * 0.0013), delta / 1000 || 0.016);

    if (!idle && !early) this.governScale(delta, now); // a deliberate 1 FPS, or a frame painted early, is no evidence about the GPU
    this.renderFrame(dt, now);
  };

  private targetSky(): SkyState {
    const base = TOD_INDEX[this.config.timeOfDay] ?? 3;
    let tod = base;
    if (this.config.skyDrift) {
      tod = base + (this.driftSec / FULL_CYCLE_SEC) * 4;
    } else if (this.sprintProgress !== null && base < 3) {
      tod = base + this.sprintProgress;
    }
    return skyAt(tod);
  }

  /** packout: the same time-of-day position targetSky() uses, for the room's props. */ // packout
  private poTod(): number { // packout
    const base = TOD_INDEX[this.config.timeOfDay] ?? 3; // packout
    if (this.config.skyDrift) return base + (this.driftSec / FULL_CYCLE_SEC) * 4; // packout
    return this.sprintProgress !== null && base < 3 ? base + this.sprintProgress : base; // packout
  } // packout

  /** Keep u_time small so sin()/fract() phases stay precise for days. */
  private wrapClock(allowFade: boolean): void {
    const LIMIT = 4 * 3600;
    if (this.simTime < (allowFade ? LIMIT : 1800)) return;
    if (allowFade) this.beginTransition();
    this.simTime %= 600;
  }

  private renderFrame(dt: number, _now: number): void {
    const motion = this.reducedMotion ? 0 : 1;
    const metrics = this.getMetrics();
    const intensity = Number.isFinite(metrics.intensity) ? metrics.intensity : 0.5;

    this.simTime += dt * motion;
    this.stormGlow(dt, metrics);
    this.wrapClock(true);
    if (this.config.skyDrift) this.driftSec += dt;
    if (this.activeWorld === 7) this.journey.ntSpeed = this.ntStop.update(dt, this.journey.ntPoles(), intensity, this.worldCanvas.width / Math.max(1, this.worldCanvas.height), this.reducedMotion); // nightTrain
    this.journey.advance(dt, this.activeWorld, intensity, motion);
    const evDt = this.entered ? dt : 0;
    if (this.activeWorld === 5) this.rangeEv.update(evDt, this.sky.night, this.config.weather === 'rain', this.reducedMotion); // rangeSky
    const pw = this.activeWorld === 10 ? this.pfWalker : null; // pixelForest
    if (pw) pw.setEnv(this.sky.night, this.config.weather === 'rain', this.config.lowPower); // pfEncounter
    if (pw) pw.viewH = this.worldCanvas.clientHeight || window.innerHeight; // pixelForest
    if (pw) this.journey.pfPace = pw.step(dt, this.journey.pfRef(), this.worldCanvas.width, this.worldCanvas.height, this.pfSprintDoneAt, this.reducedMotion); // pixelForest

    // Selected time of day / drift / sprint ease in over ~2 s instead of cutting.
    const k = dt <= 0 ? 0 : 1 - Math.exp(-dt / 0.55);
    const skyTo = this.targetSky();
    this.sky = mixSky(this.sky, skyTo, k);
    this.skySettled = Math.abs(this.sky.night - skyTo.night) < 0.002 && Math.abs(this.sky.ambient - skyTo.ambient) < 0.002 && Math.abs(this.sky.skyTop[2] - skyTo.skyTop[2]) < 0.002;
    if (this.activeWorld === 16) this.fsMeasure(dt); // farStation
    if (this.activeWorld === 16) { const b = this.fsBoard; if (!b.showing && this.fsLastTimer) b.setTimer(this.fsLastTimer); b.update(dt, this.poTod(), this.config.skyDrift, this.reducedMotion); } // farStation: the notice board (it catches up on the timer when it comes up)
    if (this.activeWorld === 16) { this.fsEnc.setSunlit(1 - this.fs.d[3]); this.fsEnc.update(evDt, this.reducedMotion); this.fs.setShade(this.fsEnc.shade[0], this.fsEnc.shade[1]); } // farStation: encounters and the shadow
    if (this.activeWorld === 16) this.fs.update(dt, this.poTod(), this.sprintProgress, intensity, this.reducedMotion, this.config.lowPower); // farStation
    if (this.activeWorld === 15) this.pool.update(evDt, this.poTod(), this.config.weather === 'rain', this.reducedMotion); // poolside
    if (this.activeWorld === 17) this.bp.update(evDt, this.poTod(), this.config.weather === 'rain', this.reducedMotion, this.config.weather === 'mist'); // borderPost: rain falls as snow and closes the road
    const rcBusy = this.activeWorld === 9 && (this.rcMot.uni[0] > 0 || this.journey.rcTurns.busy); // rainCorridor: nothing begins while the motorcade passes, or from when a corner is laid until it is well behind
    this.ev.update(evDt, this.poTod(), this.config.weather === 'rain', this.reducedMotion, rcBusy); // sceneEvents: does nothing in any other scene
    if (this.activeWorld === 3) this.neon.update(evDt, this.config.weather === 'rain', this.reducedMotion); // neonCity
    if (this.activeWorld === 14) this.po.update(this.poTod(), k, dt, this.reducedMotion, this.config.weather); // packout: the weather shows through its window
    if (this.activeWorld === 8 && !this.sd) this.sdLoad(); // spaceDrift
    if (this.activeWorld === 8) this.sd?.setJokes(this.pouchStrays || GENRES[this.config.genre]?.driftJokes !== false); // v5 WO-0.6
    if (this.activeWorld === 8 && this.entered) this.sd?.update(_now, this.reducedMotion, this.config.lowPower, this.worldCanvas.width / Math.max(1, this.worldCanvas.height), this.config.seed); // spaceDrift: strays seen in Deep Field go in its field log
    this.onCall += (this.onCallTarget - this.onCall) * k;
    this.veranda += ((this.config.genre === 'bossa' && this.onCallTarget === 0 ? 1 : 0) - this.veranda) * k; // tropicalCoast
    this.rcSessionSec += dt; // rainCorridor
    if (this.activeWorld === 11) this.vwDesk.update(dt, motion, this.sky.night, this.config.weather, metrics.energy, intensity, this.worldCanvas.width / Math.max(1, this.worldCanvas.height)); else this.vwDesk.rest(dt); // visaWindow
    if (this.activeWorld === 12) this.desk.setNight(this.sky.night); // deskInbox: the screen dims with the sky
    if (this.activeWorld === 6 && this.entered) this.csStory?.update(_now, this.journey.cloudSeaZ, this.reducedMotion, this.config.seed, this.journey.seedF[1], this.config.lowPower); // cloudSea
    this.rcQuiet += (this.rcQuietTarget - this.rcQuiet) * k * 0.1; // rainCorridor
    if (this.activeWorld === 13) this.resTick(dt, metrics.energy); // residence
    if (this.activeWorld === 3) this.neonKick(metrics.kick ?? 0); // neonCity
    if (this.activeWorld === 9) {
      this.rcState.tick(dt, { weather: this.config.weather, lowPower: this.config.lowPower, reducedMotion: this.reducedMotion, journey: this.config.journey, aspect: this.worldCanvas.width / Math.max(1, this.worldCanvas.height) }); // rainCorridor
      this.rcMot.update(evDt, this.reducedMotion, this.ev.active.id !== null || this.journey.rcTurns.busy); // rcMotorcade
      this.journey.rcHold = this.rcMot.uni[0] > 0 || this.ev.active.id !== null; // rcTurns: updated before rainCorridor() reads it
    }

    this.pointerX += (this.targetPointerX - this.pointerX) * 0.04;
    this.pointerY += (this.targetPointerY - this.pointerY) * 0.04;

    // A world picked while its program was still building comes in once the build is done.
    const pendingReady = this.pendingWorld !== null && this.buildReady(this.pendingWorld);
    if (pendingReady && this.holdSnapshot) {
      this.switchWorld(this.pendingWorld!);
      this.pendingWorld = null;
      this.holdSnapshot = false;
    }

    if (this.rcSwap) this.rcSwapPoll(); // rainCorridor: a Laptop saver toggle's rebuild comes in when it is ready
    const prog = this.programFor(this.activeWorld);
    this.sceneOnOverlay = false;
    if (prog && this.gl && this.holdSnapshot && this.fadeAlpha > 0) {
      this.drawTransition(0); // the last frame stays up until the new world is ready
    } else if (prog && this.gl) {
      this.renderWebGL(prog, metrics, intensity);
      if (this.fadeAlpha > 0) this.drawTransition(dt);
      if (this.activeWorld === 9 && this.journey.rcTurns.due) {
        // rcTurns: the turn into the boulevard is done. Swap the corridor's frame and dissolve from this
        // frame, so the few things laid along the old avenue (a sign's colour, a window) change softly.
        if (this.fadeAlpha <= 0) { this.captureSnapshot(); this.fadeSec = 2.2; }
        this.journey.rcTurnCommit();
        this.rcTurnFn?.();
        this.rcState.rebase();
      }
      if (pendingReady && this.pendingWorld !== null) {
        // dissolve from this very frame into the new world, from the next frame on
        this.captureSnapshot();
        this.switchWorld(this.pendingWorld);
        this.pendingWorld = null;
      }
    } else if (this.gl && !this.contextLost && (this.sourcePending(this.activeWorld) || this.awaitingBuild(this.activeWorld))) {
      // the first frames after load: the scene's shader chunk is still on its way, or the music is getting ahead of
      // its build; the canvas waits as it is
    } else {
      this.fadeAlpha = 0;
      this.renderCanvas2DFallback(metrics);
    }

    this.fadeOverlay(k);
    this.renderWeatherOverlay(dt, this.simTime, metrics);
  }

  /** Follow the engine's glow. It eases out if the rain is cut short, and there is none under reduced motion. */
  private stormGlow(dt: number, metrics: AudioMetrics): void {
    const g = metrics.thunder;
    const want = g && !this.reducedMotion ? g.level : 0;
    if (g && want > 0) this.storm.x = g.x;
    this.storm.level += (want - this.storm.level) * (1 - Math.exp(-dt * 6));
    if (this.storm.level < 0.002) this.storm.level = 0;
  }

  private renderWebGL(prog: WorldProgram, metrics: AudioMetrics, intensity: number): void {
    const gl = this.gl!;
    const u = prog.uniforms;
    const s = this.sky;
    const w = this.worldCanvas.width;
    const h = this.worldCanvas.height;
    const calm = this.reducedMotion ? 0 : 1; // no audio-reactive pulsing either

    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(prog.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.noiseTex);
    gl.uniform1i(u.u_noise, 0);

    gl.uniform2f(u.u_resolution, w, h);
    gl.uniform1f(u.u_time, this.simTime);
    gl.uniform4fv(u.u_evE, this.ev.uni); // sceneEvents (no such uniform in the other scenes)
    gl.uniform1f(u.u_bass, metrics.bass * calm);
    gl.uniform1f(u.u_energy, metrics.energy * calm);
    gl.uniform1f(u.u_highs, metrics.highs * calm);
    gl.uniform1f(u.u_intensity, intensity);
    gl.uniform1f(u.u_onCall, this.onCall);
    if (this.activeWorld === 1) gl.uniform1f(u.u_veranda, this.veranda); // tropicalCoast
    if (this.activeWorld <= 3) { const g = this.postcardGlow(); gl.uniform2f(u.u_sprintGlow, g[0], g[1]); } // the classic postcards
    gl.uniform2f(u.u_pointer, this.pointerX, this.pointerY);
    gl.uniform1f(u.u_rain, this.wetness());
    gl.uniform4f(u.u_storm, NO_STORM_LIFT.has(this.activeWorld) ? 0 : this.storm.level * (this.activeWorld === 3 ? STORM_LIFT + (STORM_LIFT_NEON - STORM_LIFT) * Math.max(0, (s.night - 0.7) / 0.3) : STORM_LIFT), this.storm.x, this.storm.level, 0);
    gl.uniform3fv(u.u_skyTop, s.skyTop);
    gl.uniform3fv(u.u_skyMid, s.skyMid);
    gl.uniform3fv(u.u_horizon, s.horizon);
    gl.uniform3fv(u.u_accent, s.accent);
    gl.uniform3fv(u.u_sunCol, s.sunCol);
    gl.uniform4f(u.u_sky, s.night, s.sunAlt, s.ambient, s.moon);
    gl.uniform4fv(u.u_seed, this.journey.seedF);
    gl.uniform1f(u.u_gridPhase, this.journey.gridPhase);

    const world = this.activeWorld;
    if (world === 5) {
      const j = this.journey.range(this.pointerX, this.pointerY, s.sunAlt);
      gl.uniform4iv(u.u_cell, j.cell);
      gl.uniform4fv(u.u_frac, j.frac);
      gl.uniform3fv(u.u_ro, j.ro);
      gl.uniform3fv(u.u_fw, j.fw);
      gl.uniform3fv(u.u_sun, j.sun);
      gl.uniform4fv(u.u_pA, j.pA);
      gl.uniform4fv(u.u_pB, j.pB);
      gl.uniform4fv(u.u_pC, j.pC);
      gl.uniform4fv(u.u_pD, j.pD);
      gl.uniform3fv(u.u_c0, j.c0);
      gl.uniform3fv(u.u_c1, j.c1);
      gl.uniform3fv(u.u_c2, j.c2);
      const wx = this.rangeWx; // endlessRange
      wx[0] += ((this.config.weather === 'rain' ? 1 : 0) - wx[0]) * 0.04; // endlessRange
      wx[1] += ((this.config.weather === 'mist' ? 1 : 0) - wx[1]) * 0.04; // endlessRange
      const doneSec = this.rangeDoneAt < 0 ? -1 : (performance.now() - this.rangeDoneAt) / 1000; // endlessRange
      const holdK = this.sprintProgress === null && this.rangeHold[1] >= 0 ? 1 - (performance.now() - this.rangeHold[1]) / 2500 : 1; // endlessRange
      gl.uniform4f(u.u_rangeX, wx[0], wx[1], this.sprintProgress ?? (holdK > 0 ? this.rangeHold[0] : -1), calm); // endlessRange
      gl.uniform4f(u.u_rangeY, this.config.lowPower ? 1 : 0, (performance.now() - this.rangeT0) / 60000, doneSec > 90 ? -1 : doneSec, Math.max(holdK, 0)); // endlessRange
      this.rangeEv.aim(j.fw[0], j.fw[2]); // rangeSky
      gl.uniform4fv(u.u_rangeE, this.rangeEv.uni); // rangeSky
    } else if (world === 6) {
      const j = this.journey.cloudSea(this.pointerX, this.pointerY, s.sunAlt);
      gl.uniform4iv(u.u_cell, j.cell);
      gl.uniform4fv(u.u_frac, j.frac);
      gl.uniform3fv(u.u_ro, j.ro);
      gl.uniform3fv(u.u_fw, j.fw);
      gl.uniform3fv(u.u_sun, j.sun);
      gl.uniform4fv(u.u_pA, j.pA);
      gl.uniform4f(u.u_pB, this.config.lowPower ? 1 : 0, ['clear', 'rain', 'mist', 'starlight'].indexOf(this.config.weather), this.cloudSeaHalo(), calm); // cloudSea
      const cs = this.csStory!; // cloudSea: loaded with the world (ctlReady)
      gl.uniform4fv(u.u_csA, cs.a); // cloudSea
      gl.uniform4fv(u.u_csB, cs.b); // cloudSea
      gl.uniform4fv(u.u_csC, cs.c); // cloudSea
    } else if (world === 7) {
      const j = this.journey.nightTrain();
      gl.uniform1iv(u.u_layerCell, j.layerCell);
      gl.uniform1fv(u.u_layerFrac, j.layerFrac);
      gl.uniform4iv(u.u_cell, j.cell);
      gl.uniform4fv(u.u_frac, j.frac);
      gl.uniform4fv(u.u_pA, j.pA);
      gl.uniform1i(u.u_ntHalt, this.ntStop.halt); // nightTrain
      const nt = this.ntStop; // nightTrain
      gl.uniform4f(u.u_ntStop, nt.alpha, nt.signal, nt.life, nt.shift); // nightTrain
      gl.uniform1f(u.u_ntLow, this.config.lowPower ? 1 : 0); // nightTrain
      const perfNow = performance.now(); // nightTrain
      if (perfNow - this.ntClockMs >= 1000) {
        this.ntClockMs = perfNow;
        const ntNow = new Date();
        this.ntDateVal = ntNow.getMonth() + ntNow.getDate() / 32;
        this.ntHourVal = ntNow.getHours() + ntNow.getMinutes() / 60 + ntNow.getSeconds() / 3600;
      }
      gl.uniform1f(u.u_ntDate, this.ntDateVal); // nightTrain
      gl.uniform2f(u.u_ntStop2, this.ntHourVal, nt.smoke(this.reducedMotion)); // nightTrain: station clock, chimney smoke
    } else if (world === 8) {
      const j = this.journey.deepField();
      gl.uniform4iv(u.u_cell, j.cell);
      gl.uniform4fv(u.u_frac, j.frac);
      gl.uniform4fv(u.u_pA, j.pA);
      gl.uniform4fv(u.u_pB, j.pB); // deepField
      const dfSince = this.dfSprintDoneAt === null ? 1e9 : (performance.now() - this.dfSprintDoneAt) / 1000; // deepField
      const dfStay = Math.max(0, Math.min(1, 1 - (dfSince - 20) / 130)); // deepField: the new star stays lit, then fades
      const dfBloom = this.reducedMotion ? 0 : Math.min(1, dfSince / 4) * dfStay; // deepField: extra halo only, no motion under reduced motion
      gl.uniform4f(u.u_dfA, this.sprintProgress ?? -1, dfStay, this.config.lowPower ? 1 : 0, dfBloom); // deepField
      this.dfSpotter.sample(j, this.worldCanvas, this.config.lowPower, this.config.seed); // deepField: field log, ~2 Hz, CPU only
    } else if (world === 9) {
      const j = this.journey.rainCorridor(this.pointerX, this.pointerY, s.sunAlt);
      gl.uniform4iv(u.u_cell, j.cell);
      gl.uniform4fv(u.u_frac, j.frac);
      gl.uniform3fv(u.u_ro, j.ro);
      gl.uniform3fv(u.u_fw, j.fw);
      gl.uniform3fv(u.u_sun, j.sun);
      gl.uniform4fv(u.u_pA, j.pA);
      this.rainCorridorUniforms(u); // rainCorridor
      this.rcState.upload(gl, u, { zc: j.cell[1], zf: j.frac[1], pA: j.pA, lowPower: this.config.lowPower }); // rainCorridor
      gl.uniform4fv(u.u_rcMot, this.rcMot.uni); // rcMotorcade
      this.journey.rcTurns.uniform(j.cell[1], this.rcTurnU); // rcTurns
      gl.uniform4fv(u.u_rcTurn, this.rcTurnU); // rcTurns
      gl.uniform4iv(u.u_rcFA, this.journey.rcTurns.A); // rcTurns
    } else if (world === 10) {
      const j = this.journey.pixelForest();
      gl.uniform1iv(u.u_layerCell, j.layerCell);
      gl.uniform1fv(u.u_layerFrac, j.layerFrac);
      gl.uniform4fv(u.u_pA, j.pA);
      const pfAge = (performance.now() - this.pfSprintDoneAt) / 1000; // pixelForest
      const pfLantern = pfAge > 150 ? -1 : this.reducedMotion ? 40 : pfAge; // pixelForest: held still under reduced motion
      gl.uniform4f(u.u_pfState, (this.config.lowPower ? 1 : 0) + (this.reducedMotion ? 2 : 0), performance.now() / 60000, this.sprintProgress ?? -1, pfLantern); // pixelForest
      const pw = this.pfWalker!; // pixelForest: loaded with the world (ctlReady)
      gl.uniform1f(u.u_pfLift, pw.lift); // pixelForest
      gl.uniform4fv(u.u_pfTrav, pw.trav); // pixelForest
      gl.uniform4fv(u.u_pfTravB, pw.travB); // pixelForest
      gl.uniform2iv(u.u_pfTravRows, pw.rows); // pixelForest
      pw.enc.upload(gl, u); // pfEncounter: the encounter overlay (nothing bound or read between encounters)
    } else if (world === 11) { // visaWindow
      this.vwDesk.upload(gl, u, this.config.lowPower, this.config.weather === 'starlight'); // visaWindow
    } else if (world === 15) { // poolside
      const wx = { clear: 0, rain: 1, mist: 2, starlight: 3 }[this.config.weather] ?? 0; // poolside
      gl.uniform4fv(u.u_poolW, this.pool.w); // poolside
      gl.uniform4fv(u.u_poolE, this.pool.uni); // poolside
      gl.uniform4f(u.u_poolS, this.config.lowPower ? 1 : 0, wx, this.reducedMotion ? 0 : 1, this.poolSprintSec()); // poolside
    } else if (world === 17) { // borderPost
      const wx = { clear: 0, rain: 1, mist: 2, starlight: 3 }[this.config.weather] ?? 0; // borderPost
      gl.uniform4fv(u.u_bpW, this.bp.w); // borderPost
      gl.uniform4fv(u.u_bpE, this.bp.uni); // borderPost
      gl.uniform4fv(u.u_bpR, this.bp.ride()); // borderPost
      gl.uniform4f(u.u_bpS, this.config.lowPower ? 1 : 0, wx, this.reducedMotion ? 0 : 1, this.bp.flagsUp); // borderPost
    } else if (world === 16) { // farStation
      gl.uniform4fv(u.u_fsA, this.fs.a); // farStation
      gl.uniform4fv(u.u_fsB, this.fs.b); // farStation
      gl.uniform4fv(u.u_fsC, this.fs.c); // farStation
      gl.uniform4fv(u.u_fsD, this.fs.d); // farStation
      gl.uniform4fv(u.u_fsE, this.fs.e); // farStation
      gl.uniform4fv(u.u_fsF, this.fsEnc.f); // farStation
    } else if (world === 3) { // neonCity
      gl.uniform4fv(u.u_neonE, this.neon.uni); // neonCity
      gl.uniform4f(u.u_neonS, this.neon.wet, this.config.lowPower ? 1 : 0, this.reducedMotion ? 0 : 1, this.neonBeat()); // neonCity
    } else if (world === 0) { // studyWindow: x Low Power (the city's small extras stay off), y motion allowed
      gl.uniform4f(u.u_pA, this.config.lowPower ? 1 : 0, this.reducedMotion ? 0 : 1, 0, 0);
    } else if (world === 14) { // packout
      this.po.upload(gl, u, this.config.lowPower, this.reducedMotion, this.sprintProgress, performance.now()); // packout
    }

    if (world === 13) this.resUniforms(u); // residence
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (world === 9) this.rcState.drawLens(gl, w, h, this.config.weather === 'mist'); // rainCorridor: drops on the lens, over the finished frame
    if (world === 8) this.sd?.draw(gl, w, h, this.simTime, this.wetness(), s); // spaceDrift: a passing object, over the finished frame
  }

  /**
   * Ease the weather overlay's opacity toward where it belongs and keep the element in step. Visa Window
   * (the weather shows in its small exterior window) and Inbox Desk (the weather is a word in the menu
   * bar) are indoors: rain, mist and motes fade out there. The fallback scene is never hidden.
   */
  private fadeOverlay(k: number): void {
    const w = this.activeWorld;
    const indoors = (w === 11 && !!this.programs.get(11)) || w === 12; // visaWindow, deskInbox
    const want = this.sceneOnOverlay || !indoors ? 1 : 0;
    if (this.sceneOnOverlay) this.overlayAlpha = 1;
    else if (this.overlayAlpha !== want) {
      this.overlayAlpha = Math.abs(want - this.overlayAlpha) < 0.01 ? want : this.overlayAlpha + (want - this.overlayAlpha) * k;
    }
    // Written from the value itself, not only while it moves, so the element can never keep a stale opacity.
    const css = this.overlayAlpha >= 1 ? '' : this.overlayAlpha.toFixed(3);
    if (css !== this.overlayAlphaCss) {
      this.overlayAlphaCss = css;
      this.overlayCanvas.style.opacity = css;
    }
  }

  /** Rain Corridor session state: low power, weather, sprint, session clock, salute, quiet hours, month. */ // rainCorridor
  private rainCorridorUniforms(u: UniformMap): void { // rainCorridor
    const gl = this.gl!; // rainCorridor
    const wx = { clear: 0, rain: 1, mist: 2, starlight: 3 }[this.config.weather] ?? 1; // rainCorridor
    const since = this.rcSessionSec - this.rcDoneSec; // rainCorridor
    // The salute swings the searchlights, so it is motion: none under reduced motion. // rainCorridor
    const salute = this.reducedMotion ? 0 : Math.min(1, since / 4) * (1 - Math.min(1, Math.max(0, (since - 22) / 8))); // rainCorridor
    gl.uniform4f(u.u_rc, this.config.lowPower ? 1 : 0, wx, this.sprintProgress ?? -1, this.rcSessionSec / 60); // rainCorridor
    gl.uniform4f(u.u_rcB, Math.max(0, salute), this.rcQuiet, Math.min(1e4, since / 60), this.rcMonth); // rainCorridor
  } // rainCorridor

  // ---------------------------------------------------------------------
  // World / seed transitions: dissolve from a snapshot of the last frame
  // ---------------------------------------------------------------------

  private beginTransition(): void {
    const gl = this.gl;
    if (!gl || this.contextLost || !this.blit || this.reducedMotion) return;
    try {
      // Re-draw the outgoing world so the back buffer is defined, then copy it.
      const prog = this.programFor(this.activeWorld);
      if (!prog) return;
      const m = this.getMetrics();
      this.renderWebGL(prog, m, Number.isFinite(m.intensity) ? m.intensity : 0.5);
      this.captureSnapshot();
    } catch {
      this.fadeAlpha = 0;
    }
  }

  /** Copy the frame just drawn into the snapshot and start the dissolve from it. */
  private captureSnapshot(): void {
    const gl = this.gl;
    if (!gl || this.contextLost || !this.blit || this.reducedMotion) return;
    try {
      if (!this.snapshotTex) this.snapshotTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.snapshotTex);
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, this.worldCanvas.width, this.worldCanvas.height, 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0);
      this.fadeAlpha = 1;
    } catch {
      this.fadeAlpha = 0;
    }
  }

  private drawTransition(dt: number): void {
    const gl = this.gl;
    if (!gl || !this.blit || !this.snapshotTex) {
      this.fadeAlpha = 0;
      return;
    }
    this.fadeAlpha = Math.max(0, this.fadeAlpha - dt / this.fadeSec);
    if (this.fadeAlpha <= 0) this.fadeSec = TRANSITION_SEC;
    if (this.fadeAlpha <= 0) {
      // the dissolve is over: give the full-screen snapshot's memory back (6-14 MB of VRAM) until the next one
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.snapshotTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      gl.activeTexture(gl.TEXTURE0);
      return;
    }
    const a = this.fadeAlpha * this.fadeAlpha * (3 - 2 * this.fadeAlpha);
    gl.useProgram(this.blit.program);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.snapshotTex);
    gl.uniform1i(this.blit.tex, 1);
    gl.uniform1f(this.blit.alpha, a);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
  }

  // ---------------------------------------------------------------------
  // Canvas2D fallback (no WebGL2, or a shader the driver rejected)
  // ---------------------------------------------------------------------

  private renderCanvas2DFallback(metrics: AudioMetrics): void {
    // A canvas that already owns a WebGL context can never hand out a 2D one
    // (v1 painted nothing in that case); fall back to the overlay canvas.
    let ctx: CanvasRenderingContext2D | null = null;
    let w = this.worldCanvas.width;
    let h = this.worldCanvas.height;
    if (!this.gl) {
      this.world2d = this.world2d ?? this.worldCanvas.getContext('2d');
      ctx = this.world2d;
    }
    if (!ctx) {
      ctx = this.overlayCtx;
      w = window.innerWidth;
      h = window.innerHeight;
      this.overlayDirty = true;
      this.sceneOnOverlay = !!ctx;
    }
    if (!ctx) return;

    const css = (c: [number, number, number], mul = 1) => {
      // match the shader's filmic curve so fallback colours sit in the same range
      const f = (v: number) => Math.round(255 * Math.pow(Math.max(0, (v * mul) / (v * mul + 0.88)), 0.94));
      return `rgb(${f(c[0])}, ${f(c[1])}, ${f(c[2])})`;
    };
    const s = this.sky;
    const world = this.activeWorld;
    const space = world === 8;
    const horizonY = space ? 1 : world === 0 ? 0.66 : world === 2 ? 0.74 : 0.56;

    const grad = ctx.createLinearGradient(0, 0, 0, h * horizonY);
    grad.addColorStop(0, css(s.skyTop, space ? 0.55 : 1));
    grad.addColorStop(0.6, css(s.skyMid, space ? 0.5 : 1));
    grad.addColorStop(1, css(space ? s.skyMid : s.horizon, space ? 0.8 : 1));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Sun / moon glow
    const cx = w * (space ? 0.68 : 0.5);
    const cy = h * (space ? 0.3 : horizonY - 0.1);
    const r = Math.min(w, h) * (0.13 + metrics.bass * 0.02);
    const orb = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 2.4);
    const sc = s.sunCol.map((v) => Math.round(v * 255));
    orb.addColorStop(0, `rgba(${sc[0]}, ${sc[1]}, ${sc[2]}, 0.5)`);
    orb.addColorStop(1, `rgba(${sc[0]}, ${sc[1]}, ${sc[2]}, 0)`);
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, w, h);

    if (!space) {
      // Layered silhouettes: ridges for landscapes, a flat sea / plain otherwise.
      const layers = world === 1 || world === 3 ? 1 : 4;
      const seed = this.journey.seedF[0] * 40;
      for (let i = 0; i < layers; i++) {
        const t = i / Math.max(1, layers - 1);
        const base = h * (horizonY + (layers === 1 ? 0 : (t - 0.35) * 0.2));
        const amp = layers === 1 ? 0 : h * (0.1 - t * 0.05) * (world === 6 ? 0.45 : 1);
        ctx.fillStyle = css(mix3(s.skyMid, s.skyTop, 0.3 + t * 0.6), 0.75 - t * 0.35);
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x < w + 12; x += 12) {
          const q = (x / h) * (1.6 + i * 0.9) + seed + i * 7.3;
          const y = base - amp * (Math.sin(q) * 0.6 + Math.sin(q * 2.3 + 1.1) * 0.3 + Math.sin(q * 5.1 + 0.4) * 0.1);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // ---------------------------------------------------------------------
  // Weather overlay
  // ---------------------------------------------------------------------

  /** Pre-rendered sprites: v1 built a new radial gradient per mote, per frame. */
  private buildSprites(): void {
    const mote = document.createElement('canvas');
    mote.width = mote.height = 64;
    const mc = mote.getContext('2d');
    if (mc) {
      const g = mc.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255, 232, 178, 1)');
      g.addColorStop(1, 'rgba(255, 232, 178, 0)');
      mc.fillStyle = g;
      mc.fillRect(0, 0, 64, 64);
      this.moteSprite = mote;
    }
    const mist = document.createElement('canvas');
    mist.width = 256;
    mist.height = 96;
    const sc = mist.getContext('2d');
    if (sc) {
      sc.translate(128, 48);
      sc.scale(1, 96 / 256);
      const g = sc.createRadialGradient(0, 0, 0, 0, 0, 128);
      g.addColorStop(0, 'rgba(218, 228, 240, 1)');
      g.addColorStop(1, 'rgba(218, 228, 240, 0)');
      sc.fillStyle = g;
      sc.fillRect(-128, -128, 256, 256);
      this.mistSprite = mist;
    }
  }

  /**
   * How wet the scene looks: the Rain weather, or the Rain ambience's level. Café murmur, surf, brown
   * noise, hearth and cabin share the one level slider but leave windows and roads dry. Space has no weather.
   */
  private wetness(): number {
    const c = this.config;
    if (SKYLESS_WORLDS.includes(c.world)) return 0;
    const rainSound = c.ambienceMode === 'rain' ? c.rain : 0;
    return c.weather === 'rain' ? Math.max(0.5, rainSound) : rainSound;
  }

  private seedParticles(weather: WeatherId): void {
    this.activeWeather = weather;
    this.overlayDirty = true;
    const count = weather === 'rain' ? 115 : weather === 'starlight' ? 48 : weather === 'mist' ? 18 : 0;
    this.particles = [];
    for (let i = 0; i < count; i++) {
      if (weather === 'rain') {
        this.particles.push({
          x: Math.random(),
          y: Math.random(),
          vx: -0.045 - Math.random() * 0.025,
          vy: 0.72 + Math.random() * 0.55,
          len: 14 + Math.random() * 24,
          size: 0.7 + Math.random() * 0.8,
          alpha: 0.14 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2,
        });
      } else if (weather === 'starlight') {
        this.particles.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.015,
          vy: -0.012 - Math.random() * 0.022,
          len: 0,
          size: 1.4 + Math.random() * 2.6,
          alpha: 0.25 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
        });
      } else if (weather === 'mist') {
        this.particles.push({
          x: Math.random(),
          y: 0.35 + Math.random() * 0.65,
          vx: 0.008 + Math.random() * 0.012,
          vy: 0,
          len: 180 + Math.random() * 240,
          size: 55 + Math.random() * 75,
          alpha: 0.03 + Math.random() * 0.045,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }

  private renderWeatherOverlay(dtRaw: number, elapsed: number, metrics: AudioMetrics): void {
    const ctx = this.overlayCtx;
    if (!ctx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    // When the 2D fallback has just painted the scene onto this canvas, draw
    // the weather on top of it instead of clearing.
    const sceneOnOverlay = this.sceneOnOverlay;
    if (this.overlayAlpha === 0 && !sceneOnOverlay) { if (this.overlayDirty) { ctx.clearRect(0, 0, w, h); this.overlayDirty = false; } return; } // indoors, nothing falls

    const weather = this.config.weather;
    if (this.activeWorld === 12 && this.fadeAlpha <= 0 && !sceneOnOverlay && !this.overlayDirty) return; // deskInbox: weather lives in the menu bar
    if (this.activeWorld === 12 && this.fadeAlpha <= 0 && !sceneOnOverlay) { ctx.clearRect(0, 0, w, h); this.overlayDirty = false; return; } // deskInbox
    if (weather === 'clear' || this.particles.length === 0) {
      // Nothing to draw: clear once, then leave the canvas alone (v1 cleared a
      // full-screen canvas 60 times a second for nothing).
      if (this.overlayDirty && !sceneOnOverlay) {
        ctx.clearRect(0, 0, w, h);
        this.overlayDirty = false;
      }
      return;
    }
    if (SHELTERED_WORLDS.has(this.activeWorld) && this.programs.get(this.activeWorld) && !this.contextLost) { if (this.overlayDirty) ctx.clearRect(0, 0, w, h); this.overlayDirty = false; return; } // nothing falls indoors, in space or above the clouds
    if (!sceneOnOverlay) ctx.clearRect(0, 0, w, h);
    this.overlayDirty = true;

    const dt = this.reducedMotion ? 0 : dtRaw;
    const calm = this.reducedMotion ? 0 : 1;

    // 8-Bit Woods (10): weather snapped to the scene's ~164-row virtual pixel grid, so no soft high-res
    // streaks or bokeh float over crisp pixel art (V4V-02).
    const pix = this.activeWorld === 10 ? Math.max(2, Math.round(h / 164)) : 0;
    const snap = (v: number) => Math.round(v / pix) * pix;
    if (weather === 'rain' && pix) {
      const rainIntensity = 0.55 + (this.config.ambienceMode === 'rain' ? this.config.rain : 0) * 0.55;
      for (const p of this.particles) {
        p.y += p.vy * dt * rainIntensity;
        if (p.y > 1.06) { p.y = -0.06; p.x = Math.random() * 1.15; }
      }
      for (let bucket = 0; bucket < 3; bucket++) {
        ctx.fillStyle = `rgba(196, 214, 240, ${(0.22 + bucket * 0.1) * Math.min(1, rainIntensity)})`;
        for (const p of this.particles) {
          if (Math.min(2, Math.floor((p.alpha - 0.14) / 0.085)) !== bucket) continue;
          ctx.fillRect(snap(p.x * w * 0.87), snap(p.y * h), pix, pix * (2 + bucket));
        }
      }
    } else if (weather === 'starlight' && pix) {
      for (const p of this.particles) {
        p.x += (p.vx + Math.sin(elapsed * 0.6 + p.phase) * 0.008) * dt;
        p.y += p.vy * dt;
        if (p.y < -0.04) { p.y = 1.04; p.x = Math.random(); }
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;
        // fireflies blink on and off in steps, as sprites do
        const on = Math.sin(elapsed * 1.6 + p.phase) + metrics.highs * 0.3 * calm > -0.2;
        if (!on) continue;
        ctx.fillStyle = p.size > 3 ? 'rgba(255, 236, 140, 0.85)' : 'rgba(200, 255, 170, 0.7)';
        ctx.fillRect(snap(p.x * w), snap(p.y * h), pix, pix);
      }
    } else if (weather === 'rain') {
      const rainIntensity = 0.55 + (this.config.ambienceMode === 'rain' ? this.config.rain : 0) * 0.55;
      for (const p of this.particles) {
        p.x += p.vx * dt * rainIntensity;
        p.y += p.vy * dt * rainIntensity;
        if (p.y > 1.06) {
          p.y = -0.06;
          p.x = Math.random() * 1.15;
        }
        if (p.x < -0.05) p.x += 1.1;
      }
      ctx.lineCap = 'round';
      // Three alpha buckets -> three strokes, instead of 115 style changes.
      // Rain Corridor (9): the drops catch the city's light in broad bands across the screen
      // (cool cyan, magenta down the middle, sodium amber), one gradient per bucket.
      const neonRain = this.activeWorld === 9;
      for (let bucket = 0; bucket < 3; bucket++) {
        const alpha = (0.18 + bucket * 0.085) * Math.min(1, rainIntensity);
        if (neonRain) {
          const g = ctx.createLinearGradient(0, 0, w, 0);
          g.addColorStop(0, `rgba(150, 228, 255, ${alpha})`);
          g.addColorStop(0.32, `rgba(200, 214, 250, ${alpha})`);
          g.addColorStop(0.5, `rgba(255, 170, 222, ${alpha})`);
          g.addColorStop(0.68, `rgba(236, 214, 236, ${alpha})`);
          g.addColorStop(1, `rgba(255, 206, 150, ${alpha})`);
          ctx.strokeStyle = g;
        } else ctx.strokeStyle = `rgba(210, 226, 245, ${alpha})`;
        ctx.lineWidth = 0.9 + bucket * 0.3;
        ctx.beginPath();
        for (const p of this.particles) {
          if (Math.min(2, Math.floor((p.alpha - 0.14) / 0.085)) !== bucket) continue;
          const px = p.x * w;
          const py = p.y * h;
          ctx.moveTo(px, py);
          ctx.lineTo(px + p.vx * 18, py + p.len);
        }
        ctx.stroke();
      }
    } else if (weather === 'starlight' && this.moteSprite) {
      for (const p of this.particles) {
        p.x += (p.vx + Math.sin(elapsed * 0.6 + p.phase) * 0.008) * dt;
        p.y += p.vy * dt;
        if (p.y < -0.04) {
          p.y = 1.04;
          p.x = Math.random();
        }
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;

        const pulse = 0.55 + 0.45 * Math.sin(elapsed * 1.6 + p.phase) + metrics.highs * 0.35 * calm;
        const r = p.size * (1 + metrics.energy * 0.45 * calm) * 3.5;
        ctx.globalAlpha = Math.max(0, Math.min(0.95, p.alpha * pulse));
        ctx.drawImage(this.moteSprite, p.x * w - r, p.y * h - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    } else if (weather === 'mist' && this.mistSprite) {
      for (const p of this.particles) {
        p.x += p.vx * dt;
        if (p.x > 1.25) p.x = -0.25;
        ctx.globalAlpha = p.alpha;
        ctx.drawImage(this.mistSprite, p.x * w - p.len, p.y * h - p.size, p.len * 2, p.size * 2);
      }
      ctx.globalAlpha = 1;
    }
  }
}

function mix3(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
