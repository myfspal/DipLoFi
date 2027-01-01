import { compositionChanged, effectiveSeeds, isSpa } from '../state';
import type { DipLoFiConfig, DrumPatternId, GenreId } from '../state';
import {
  approachNote,
  buildChapter,
  Chapter,
  Intensities,
  journeyContrast,
  steadySection,
  layerIntensities,
  LayerName,
  motifBar,
  MotifNote,
  Section,
  sectionAt,
  sectionEnergy,
  SectionType,
} from './arrangement';
import type { AudioEffectsBus, Mix } from './effects';
import {
  BassStyle,
  HatType,
  NoiseBuffers,
  PercType,
  playBass,
  playChoir,
  playClap,
  playCrash,
  playDownlifter,
  playDrone,
  playFlute,
  playHat,
  playImpact,
  playKick,
  playLead,
  playMallet,
  playPad,
  playPerc,
  playPiano,
  playPluck,
  playRhodes,
  playRiser,
  playRpgArp,
  playRpgLead,
  playSnare,
  playSpaceBrassLead,
  playStab,
  playSynthPluck,
  playTropicalPluck, // tropical
  playPulseArp,
  playVocalChop,
  SampleBank,
  withVoiceGain,
} from './instruments';
import { playAcousticGuitar, playAcousticWind, playArchtopGuitar, playCrystalEp } from './acoustic';
import { grandForget, grandHard, grandReady, grandWant, playGrand, type GrandKey } from './grandPiano';
import { SeededRng } from './prng';
import { ChordLayer, DRUM_GRIDS, GridId, Lane, LaneKey, styleFor, StyleSpec, Tone } from './styles';
import { ChordStep, foldInto, openVoicing, Progression, signalRest } from './theory';
import { STATION_MIX_DB, stationMixDb } from './engine';
import type { ComboStep } from './stations/jazz'; // jazz
import { loadStation, stationModule, stationReady } from './stations/lazy'; // v6
import { lofiKeysStep } from './stations/lofi'; // lofi
import { feltLeftHand, feltRubato, pianoBar, pianoVoice, playFeltBass, playFeltTone } from './stations/piano'; // piano
import { playIslandSax, playPanFlute, playTropicalSub } from './stations/tropical'; // tropical
import { houseArpNote, houseLift, houseRoll, houseSweep, houseTop, playHouseArp, playHousePad, playHouseTop } from './stations/indie'; // indie
import { futureChordStep, futureGrandKeys } from './stations/stutter'; // stutter
import { playNeonLead, playNeonPad, playNeonToms, setNeonSixteenth } from './stations/synthwave'; // synthwave
import { dubEchoStep } from './stations/dub'; // dub
import { gardenStep, playMokugyo, playSoftKoto, playZenBass, playZenKoto, playZenShaku } from './stations/zen'; // zen
import { playChipLead } from './stations/chiptune'; // chiptune
import { noirChordStep, playNoirLead } from './stations/downtempo'; // downtempo

/**
 * The Chiptune blend's arpeggio and swapped-in synth lead play on the station's melody bus, whose
 * trim is set for that station's own lead (Dub's melodica sits 23 dB above Lo-Fi's keys). This
 * takes the trim back off, down to Lo-Fi's, so the blend is about as loud on every station at the
 * same slider setting. It never boosts.
 */
function chipBlendGain(cfg: DipLoFiConfig): number {
  const ref = STATION_MIX_DB.lofi.melody;
  const trim = stationMixDb(cfg)?.melody ?? ref;
  return Math.min(1, Math.pow(10, (ref - trim) / 20));
}

const HAT_TYPES: readonly string[] = ['closed', 'open', 'shaker', 'ride', 'tick', 'dusty', 'chip'];

const PATTERN_TO_GRID: Record<Exclude<DrumPatternId, 'auto'>, GridId> = {
  boombap: 'boombap',
  fourOnFloor: 'fourOnFloor',
  stutterBreak: 'stutterBreak',
  halftime: 'halftime',
  twoStep: 'twoStep',
  breakbeat: 'breakbeat',
  bossa: 'bossa',
  none: 'none',
};

const VELOCITY: Record<string, number> = { X: 1, x: 0.78, o: 0.55, '-': 0.3, r: 0.62 };

export const TONE_TRIM: Record<Tone, number> = {
  rhodes: 1.07, piano: 0.74, grand: 1.42, nylon: 1.68, steelGuitar: 1.25, archtop: 0.70, koto: 1.43, harp: 1.45,
  marimba: 0.92, vibes: 0.68, kalimba: 1.88, bell: 1.55, steelpan: 1.12, glass: 1.74, crystalEp: 1.15,
  pluck: 2.11, soft: 0.91, saw: 1.5, sine: 0.76, whistle: 0.68, flute: 0.6, shaku: 0.6, spaceBrass: 0.95, rpgPulse: 1.05,
  tenorSax: 0.90, mutedTrumpet: 0.90,
  felt: 1, // piano
  panflute: 0.48, islandSax: 0.56, tropicalPluck: 1, // tropical
  neonSaw: 1.5, neonBrass: 1.5, // synthwave
  zenShaku: 0.78, zenKoto: 1.86, spaShaku: 0.78, spaKotoLead: 1.86, spaKoto: 1.43, // zen
  chipPulse12: 1, chipPulse25: 1, chipPulse50: 1, // chiptune
  noirTwang: 1, // downtempo
  oud: 1, desertGuitar: 1, // v6
};

/** Hammer tone and trim of the sequencer's grand piano (the 'grand' tone in chords and leads). */
const GRAND_BRIGHT = 0.48;
const GRAND_GAIN = 1.05;
/** Longest a piece that opens on the grand waits for its first keys to be rendered (ms); see `Sequencer.holding`. */
const GRAND_HOLD_MS = 1500;
/** v6: longest a piece waits for its station's own chunk (a slow connection at a far post); it is precached offline. */
const STATION_HOLD_MS = 20000;
/** How many bars of a new piece a combo station is shown before it starts (StyleSpec.comboOpening). */ // jazz
const COMBO_OPENING_BARS = 4; // jazz
/** A new piece's first intro longer than this (and longer than 24 s) starts partway in; later chapters keep theirs whole. */
const FIRST_INTRO_SECONDS = 16;
/** Bars before a chapter ends at which the next chapter's grand keys start rendering in the background. */
const GRAND_AHEAD_BARS = 8;

/** A form without drops: long sustained chords and bass notes carry across bars instead of being re-struck. */
const sustainedForm = (form: StyleSpec['form']): boolean => form === 'drift' || form === 'intimate' || form === 'garden';

/** Handover Note: how long before a sprint's end the layers thin out, and how long they take to return. */
const HANDOVER_SECONDS = 28;
const HANDOVER_RETURN_SECONDS = 20;

const CHORD_OPEN: Record<SectionType, number> = {
  intro: 0.6, grooveA: 0.8, build: 1, peak: 1, breakdown: 0.5, grooveB: 0.85, build2: 1, peak2: 1, outro: 0.6,
};

interface Palette {
  lead: Tone;
  /** The lead in the drops and in the breakdown (StyleSpec.lead.dropTones / breakdownTones; else `lead`). */
  dropLead: Tone;
  breakLead: Tone;
  bass: BassStyle;
  chordTones: Tone[];
  /** The drum grid's bar order: bit 0 for the kick, snare and the rest, bit 1 for the hats (BUG-AUD-05). */
  variant: number;
  /** The chord and bass patterns' bar order, from the chords seed, so a new Beat leaves them alone. */
  chordVariant: number;
}

/** How many breath bars run on from `bar` (0 if `bar` is not one). */
function breathsFrom(breaths: Set<number> | undefined, bar: number): number {
  let n = 0;
  while (breaths?.has(bar + n)) n++;
  return n;
}

interface BarState {
  section: Section;
  nextSection: Section | null;
  barInSection: number;
  barInPhrase: number;
  phraseIndex: number;
  prog: Progression;
  chord: ChordStep;
  nextChord: ChordStep;
  chordIndex: number;
  isChordStart: boolean;
  chordBarsLeft: number;
  I: Intensities;
  tier: number;
  fillBar: boolean;
  lastBarOfBuild: boolean;
  /** Handover Note: 1 untouched, 0 fully thinned at the end of a sprint. */
  handover: number;
  /** MUS-05.2: a soft turnaround on this bar's last beat inside a long peak (1 every fourth bar, 2 every eighth). */
  turn: 0 | 1 | 2;
  /** A bar of ringing silence (StyleSpec.breathe): nothing new starts. */
  breath: boolean;
  /** Bars of breath right after this bar's chord ends: the piano's pedal stays down across them. */
  breathAfter: number;
}

export interface SequencerEvents {
  onChord?: (label: string, time: number) => void;
  onSection?: (type: SectionType, chapter: number, time: number) => void;
  onStationError?: (genre: GenreId) => void;
}

/** Which builds (of every three) Melodic House rolls into: 0, 1 or 2, from the drums seed. */
const ROLL_PHASE = new Map<string, number>();
function rollPhase(seed: string): number { // indie
  let p = ROLL_PHASE.get(seed);
  if (p === undefined) {
    p = new SeededRng(`${seed}:house:roll`).int(0, 2);
    if (ROLL_PHASE.size > 64) ROLL_PHASE.clear();
    ROLL_PHASE.set(seed, p);
  }
  return p;
} // indie

function laneAt(lane: Lane | undefined, bar: number, step: number): string {
  if (!lane) return '.';
  const s = typeof lane === 'string' ? lane : lane[bar % 2];
  return s[step] ?? '.';
}

export class Sequencer {
  nextTime = 0;
  energyNow = 0.5;
  /** Audio times and velocities of the kicks scheduled lately (for the visuals; the engine reads and prunes it). */
  kicks: Array<[number, number]> = [];
  sectionNow: SectionType = 'intro';
  /** Wall-clock ms when an active Focus Sprint ends (Handover Note gentle cadence). */
  private sprintEnd: number | null = null;
  /** After a sprint ends (or is stopped inside its last half-minute) the thinned layers ease back in. */
  private handoverReturn: { from: number; at: number } | null = null;

  get sprintEndsAt(): number | null {
    return this.sprintEnd;
  }

  set sprintEndsAt(endsAt: number | null) {
    if (endsAt === null && this.sprintEnd !== null) {
      const secLeft = (this.sprintEnd - Date.now()) / 1000;
      if (secLeft <= HANDOVER_SECONDS) this.handoverReturn = { from: Math.max(0, secLeft / HANDOVER_SECONDS), at: Date.now() };
    } else if (endsAt !== null) {
      this.handoverReturn = null;
    }
    this.sprintEnd = endsAt;
  }

  private cfg: DipLoFiConfig;
  private style: StyleSpec;
  private mix: Mix;
  private chapter!: Chapter;
  /** The key that is playing, as a pitch class (Far Station's shadow tunes to it). Read only. */
  get keyPc(): number { return this.chapter ? (((this.chapter.key % 12) + 12) % 12) : 2; }
  private chapterIndex = 0;
  private palette!: Palette;
  private bar = 0;
  private absBar = 0;
  private step = 0;
  private rng!: SeededRng;
  private barState!: BarState;
  private arpPos = 0;
  private lastBass: number | null = null;
  private boostUntil: Record<LayerName, number> = { drums: -1, bass: -1, chords: -1, melody: -1, vocals: -1 };
  private audition = new Set<LayerName>();
  /** Grand piano keys the first bar needs that are still being rendered, and until when (ms) the piece waits for them. */
  private opening: GrandKey[] = [];
  /** A combo station's own first-bar sounds: true once they are made (StyleSpec.comboOpening); null: nothing to wait for. */ // jazz
  private comboReady: (() => boolean) | null = null; // jazz
  private openingUntil = 0;
  /** v6: until when (performance.now ms) a piece waits for its station's chunk. */
  private stationUntil = 0;
  private gaveUp = false;
  private comboMem: Record<string, unknown> = {}; // jazz
  /** The first bar of a new piece counts as a section start even when it is not the intro's first bar. */
  private freshStart = true;
  /** Chapter tempo factor (StyleSpec.chapterTempo); 1 for every other station. */ // jazz
  private tempoScale = 1; // jazz

  get effectiveBpm(): number {
    return this.cfg.bpm * this.tempoScale;
  }

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly bus: AudioEffectsBus,
    private readonly buffers: NoiseBuffers,
    private readonly bank: SampleBank,
    config: DipLoFiConfig,
    private readonly events: SequencerEvents = {}
  ) {
    this.cfg = { ...config };
    this.style = styleFor(config);
    this.mix = bus.newEpoch(0.01);
    this.restart();
  }

  /** New station, cable code, or BPM update. */
  setConfig(next: DipLoFiConfig): void {
    const prev = this.cfg;
    const structural = compositionChanged(prev, next);
    const bpmChanged = next.bpm !== prev.bpm;
    this.cfg = { ...next };
    if (structural) {
      this.style.station?.teardown?.(this.ctx); // v6: the old piece's long-lived nodes (halls, echo loops, beds) let go
      this.style = styleFor(next);
      this.mix = this.bus.newEpoch(0.45);
      this.restart();
    } else if (bpmChanged) {
      // Keep dotted-eighth / quarter echoes tightly locked when the listener drags Tempo.
      this.bus.setDelayTimeForBpm(next.bpm * this.tempoScale, this.style.delayFeel);
    }
    if (!structural && next.genre === 'piano' && next.pianoVoice !== prev.pianoVoice) pianoVoice(this.ctx, next.pianoVoice, null); // piano
    if (!structural) this.style.station?.layers?.(this.ctx, this.cfg); // v6: Space Ambient's layers, a station's style, its sliders
    // The Chiptune blend swaps an acoustic lead for a synth one above 0.5: back below it, a grand lead needs its keys.
    if (!structural && (prev.chiptune > 0.5) !== (next.chiptune > 0.5)) this.wantGrand(this.chapter, this.palette, false);
  }

  /**
   * True while a piece that opens on the grand piano waits for its first keys (a live context
   * renders them in the background, in a few tenths of a second; see grandPiano.ts), or a combo
   * station for its first bar's own sounds (StyleSpec.comboOpening). The engine does not schedule
   * meanwhile, so the first bar starts a moment later instead of stalling the scheduler and
   * starting late. Gives up after `GRAND_HOLD_MS`.
   */
  private stationFailed = false;

  /** Retry loading the current lazy station chunk after a transient failure (e.g. Pause -> Play back online). */
  retryStation(): void {
    const g = this.cfg.genre;
    if (stationReady(g)) return;
    this.stationFailed = false;
    this.stationUntil = performance.now() + STATION_HOLD_MS;
    void loadStation(g).then(() => {
      if (this.cfg.genre !== g) return;
      this.style.station?.layers?.(this.ctx, this.cfg);
      if (this.comboReady) this.openingUntil = performance.now() + GRAND_HOLD_MS;
    }).catch(() => {
      if (this.cfg.genre !== g) return;
      this.stationFailed = true;
      this.stationUntil = 0;
      this.events.onStationError?.(g);
    });
  }

  holding(): boolean {
    // v6: a station whose engine is its own chunk (stations/lazy.ts) waits for it, up to STATION_HOLD_MS.
    if (!stationReady(this.cfg.genre) && !this.stationFailed && performance.now() < this.stationUntil) return true;
    if (!this.opening.length && !this.comboReady) return false;
    const ready = (!this.opening.length || grandReady(this.ctx, this.opening)) && (!this.comboReady || this.comboReady());
    if (ready || performance.now() > this.openingUntil) {
      this.opening = [];
      this.comboReady = null;
      this.gaveUp = !ready;
      return false;
    }
    return true;
  }

  /**
   * True once after `holding` gave up waiting (a slow or very busy device): the first bar may still
   * have to render a key on the spot, so the engine starts it a little further ahead.
   */
  openingGaveUp(): boolean {
    const g = this.gaveUp;
    this.gaveUp = false;
    return g;
  }

  touch(layer: LayerName): void {
    this.boostUntil[layer] = this.absBar + 3;
    if (layer === 'vocals' || layer === 'melody') this.audition.add(layer);
  }

  private restart(): void {
    this.chapterIndex = 0;
    this.bar = 0;
    this.step = 0;
    this.arpPos = 0;
    this.lastBass = null;
    this.comboMem = {}; // jazz
    // Grand piano keys another station was still waiting for are dropped; this one asks for its own.
    grandForget(this.ctx);
    stationModule('jazz')?.jazzForget(this.ctx); // jazz: so are the sounds Café Jazz was still making for its own band
    stationModule('packout')?.packoutForget(this.ctx); // packout: drop queued background string renders
    this.opening = [];
    this.comboReady = null;
    this.stationFailed = false;
    // v6: a station whose engine is its own chunk: fetch it now; the first bar waits for it (holding).
    if (!stationReady(this.cfg.genre)) {
      const g = this.cfg.genre;
      // once the chunk is in, tell it the listener's layers and style again: the call below reached nobody (v6 cold-load fix)
      void loadStation(g).then(() => {
        if (this.cfg.genre !== g) return;
        this.style.station?.layers?.(this.ctx, this.cfg);
        if (this.comboReady) this.openingUntil = performance.now() + GRAND_HOLD_MS;
      }).catch(() => {
        if (this.cfg.genre !== g) return;
        this.stationFailed = true;
        this.stationUntil = 0;
        this.events.onStationError?.(g);
      });
      this.stationUntil = performance.now() + STATION_HOLD_MS;
    }
    this.style.station?.layers?.(this.ctx, this.cfg); // v6
    this.loadChapter(true);
    this.bar = this.firstIntroSkip();
    this.freshStart = true;
    // A combo station is shown its first bars now, and makes their sounds ready before they are due. // jazz
    if (this.style.comboOpening) { // jazz
      const six = 60 / (this.cfg.bpm * this.tempoScale) / 4; // jazz
      const bars: ComboStep[] = []; // jazz
      for (let k = 0; k < Math.min(COMBO_OPENING_BARS, this.chapter.totalBars); k++) { // jazz
        bars.push(this.comboArgs(this.planBar(this.bar + k, this.absBar + k), Math.max(0, this.nextTime) + k * six * 16, six, {}, this.absBar + k)); // jazz
      } // jazz
      this.comboReady = this.style.comboOpening(bars); // jazz
      if (this.comboReady) this.openingUntil = Math.max(this.opening.length ? this.openingUntil : 0, performance.now() + GRAND_HOLD_MS); // jazz
    } // jazz
    this.bus.setRouting(this.style.routing);
    this.bus.setDelayTimeForBpm(this.cfg.bpm * this.tempoScale, this.style.delayFeel);
    this.bus.setDelayBand(this.style.delayBand?.[0] ?? 1500, this.style.delayBand?.[1] ?? 0.45);
    if (this.cfg.genre === 'piano') { // piano
      const first = this.chapter.sections[0]; // piano
      pianoVoice(this.ctx, this.cfg.pianoVoice ?? 'felt', (first.bank === 'A' ? this.chapter.progA : this.chapter.progB).chords[0]); // piano
      // The grand renders its opening keys right here; a piece that starts mid-play starts after that, not late. // piano
      if (this.cfg.pianoVoice === 'grand' && this.nextTime > 0 && this.nextTime < this.ctx.currentTime + 0.05) this.nextTime = this.ctx.currentTime + 0.05; // piano
    }
  }

  /**
   * MUS-05.3: the slow stations' first intro (Dub, Space Ambient, Zen Garden, Felt Piano, Noir: 29 to 43 s)
   * starts partway in, leaving about 16 s, so a listener hears the band soon after pressing play. It
   * starts on a chord change; on a station that may open on the grand piano, on a phrase start, where
   * the chord is the one whose keys were rendered for the first bar. Café Jazz (its head) and PCS
   * Packout (the guitar alone) keep their openings.
   */
  private firstIntroSkip(): number {
    const intro = this.chapter.sections[0];
    if (intro.type !== 'intro' || this.style.form === 'jazz' || this.style.form === 'packout') return 0;
    const barSec = 240 / (this.cfg.bpm * this.tempoScale);
    if (intro.bars * barSec <= 24) return 0;
    const prog = intro.bank === 'A' ? this.chapter.progA : this.chapter.progB;
    const grand = this.cfg.genre === 'piano' || this.style.chords.some((l) => l.mode === 'future')
      || this.palette.lead === 'grand' || this.palette.chordTones.includes('grand');
    const step = grand ? this.chapter.phraseBars : prog.barsPerChord;
    const keep = Math.max(step, Math.round(FIRST_INTRO_SECONDS / barSec / step) * step);
    return keep < intro.bars ? intro.bars - keep : 0;
  }

  /** The chapter at `index` and the instruments it picks (the same every time for a cable code). */
  private chapterAt(index: number): { chapter: Chapter; palette: Palette; tempoScale: number } {
    const seeds = effectiveSeeds(this.cfg);
    const tempoScale = this.style.chapterTempo ? this.style.chapterTempo(seeds, index, this.cfg.bpm) : 1; // jazz
    const spec = { form: this.style.form, lead: this.style.lead.profile, vocal: this.style.vocal.profile, slow: tempoScale < 0.95, breathe: this.style.breathe, spa: isSpa(this.cfg) };
    const chapter = buildChapter(seeds, this.cfg.genre, index, spec, this.cfg.bpm * tempoScale, this.cfg.journey);
    const L = this.style.lead;
    const lead = L.weights ? chapter.melodyRng.weighted(L.tones, L.weights) : chapter.melodyRng.pick(L.tones);
    const palette: Palette = {
      lead,
      dropLead: L.dropTones ? (L.dropTones.includes(lead) ? lead : L.dropTones[0]) : lead,
      breakLead: L.breakdownTones ? new SeededRng(`${seeds.melody}:${this.cfg.genre}:breaklead:${index}`).pick(L.breakdownTones) : lead,
      bass: chapter.rng.pick(this.style.bass.tones),
      chordTones: this.style.chords.map((l) => (l.tones ? chapter.rng.pick(l.tones) : 'rhodes')),
      variant: chapter.drumsRng.int(0, 3),
      chordVariant: chapter.rng.int(0, 1),
    };
    return { chapter, palette, tempoScale };
  }

  private loadChapter(opening = false): void {
    const seeds = effectiveSeeds(this.cfg);
    const next = this.chapterAt(this.chapterIndex);
    // A ballad chapter plays slower than the slider: its echoes follow the tempo actually played.
    if (next.tempoScale !== this.tempoScale) this.bus.setDelayTimeForBpm(this.cfg.bpm * next.tempoScale, this.style.delayFeel); // jazz
    this.tempoScale = next.tempoScale; // jazz
    this.chapter = next.chapter;
    this.palette = next.palette;
    this.rng = new SeededRng(`${seeds.melody}:${this.cfg.genre}:live:${this.chapterIndex}`);
    this.wantGrand(this.chapter, this.palette, opening, true);
  }

  /* ---------------------------------------------------------------------
   * Grand piano keys, rendered ahead of the music (live contexts; see grandPiano.ts)
   * ------------------------------------------------------------------- */

  /** True when this station can play the shared grand through the sequencer (chords, stutter's piano, or the lead). */
  private get grandStation(): boolean {
    const s = this.style;
    return s.lead.tones.includes('grand') || s.chords.some((l) => l.mode === 'future' || !!l.tones?.includes('grand'));
  }

  /**
   * Every grand piano key (and hammer layer) a chapter can ask for, in the order the music reaches
   * them; the first `opening` of them are needed by the very first bar. It mirrors the velocities
   * of `chords` (modes roll, stabs, comp, broken; stutter's own piano) and `melody` below: a key
   * is listed in the hard layer only where a note can be struck that hard.
   */
  private grandKeys(chapter: Chapter, palette: Palette): { keys: GrandKey[]; opening: number } {
    const { style, cfg } = this;
    const keys: GrandKey[] = [];
    if (!this.grandStation) return { keys, opening: 0 };
    const pedal = !style.grandDry;
    const seen = new Set<string>();
    const add = (midi: number, hard: boolean, ped = pedal): void => {
      const id = `${Math.round(midi / 2)}:${hard}:${ped}`;
      if (seen.has(id)) return;
      seen.add(id);
      keys.push({ midi, hard, pedal: ped });
    };
    /** Hammer layers a note needs when its velocity lies between `lo` and `hi`. */
    const layers = (lo: number, hi: number): boolean[] => {
      const a = grandHard(Math.min(1.3, lo), GRAND_BRIGHT);
      const b = grandHard(Math.min(1.3, hi), GRAND_BRIGHT);
      return a === b ? [a] : [false, true];
    };
    const first = chapter.sections[0];
    const I0 = layerIntensities(first.type, cfg.journey, cfg.energy, 0, style.form);
    const chords0 = cfg.chords < 0.02 ? 0 : I0.chords;
    const melody0 = cfg.melody < 0.02 ? 0 : Math.min(1, I0.melody * (0.6 + cfg.melody * 0.8));

    /** One chord's keys: every grand layer (`at0`: only the layers sounding at the first bar's intensity). */
    const chordKeys = (chord: ChordStep, at0: boolean): void => {
      style.chords.forEach((layer, li) => {
        if (at0 && (chords0 <= 0.02 || chords0 < layer.min || (layer.max !== undefined && chords0 >= layer.max))) return;
        if (layer.mode === 'future') { // stutter
          if (!at0 || chords0 < 0.62) for (const k of futureGrandKeys(chord.voicing)) add(k.midi, k.hard, k.pedal);
          return;
        }
        if (palette.chordTones[li] !== 'grand' || !layer.pattern) return;
        const oct = layer.octave ?? 0;
        const gLo = (layer.gain ?? 1) * (0.66 + Math.max(0.02, layer.min) * 0.34);
        const gHi = (layer.gain ?? 1) * (0.66 + (layer.max ?? 1) * 0.34);
        const chars = new Set((typeof layer.pattern === 'string' ? layer.pattern : layer.pattern.join('')).replace(/\./g, ''));
        const voicing = chord.voicing;
        for (const ch of chars) {
          if (layer.mode === 'roll') {
            const full = ch === 'X';
            const notes = full ? voicing : voicing.slice(-2);
            const v = (full ? 0.85 : 0.55) / Math.sqrt(notes.length / 2);
            for (const hard of layers(v * gLo * 0.9, v * gHi * 1.1)) for (const n of notes) add(n + oct, hard);
          } else if (layer.mode === 'stabs' || layer.mode === 'comp') {
            const notes = layer.mode === 'stabs' ? voicing.slice(-3) : voicing;
            const v = ((VELOCITY[ch] ?? 0.7) * 1.5) / Math.sqrt(notes.length);
            for (const hard of layers(v * gLo, v * gHi)) for (const n of notes) add(n + oct, hard);
          } else if (layer.mode === 'broken') {
            const notes = [chord.rootMidi + 12, ...voicing.map((n) => n + oct)].map((n) => foldInto(n, 40, 64));
            for (const hard of layers(0.48 * gLo * 0.85, 0.8 * gHi * 1.15)) for (const n of notes) add(n, hard);
          }
        }
      });
    };

    // The lead, when this chapter's is the grand (and the Chiptune blend has not swapped it for a synth).
    const grandLead = palette.lead === 'grand' && !(cfg.chiptune > 0.5 && cfg.genre !== 'chiptune') && !(cfg.genre === 'synthwave' && cfg.stationStyle === 'alt');
    const leadGain = style.lead.gain ?? 1;
    const hasPeak2 = chapter.sections.some((sec) => sec.type === 'peak2');
    const leadKeys = (bar: MotifNote[], at0: boolean): void => {
      for (const note of bar) {
        if (at0 && (melody0 <= 0.02 || note.rank > melody0)) continue;
        for (const hard of layers(note.vel * 0.75 * leadGain, note.vel * leadGain)) {
          add(note.midi, hard);
          // The octave lift in the peaks.
          if (!at0 && (style.lead.peakOctave || (hasPeak2 && !style.lead.noPeak2Lift)) && note.midi + 12 <= 93) add(note.midi + 12, hard);
        }
      }
    };

    // 1. The very first bar.
    const prog0 = first.bank === 'A' ? chapter.progA : chapter.progB;
    chordKeys(prog0.chords[0], true);
    if (grandLead) leadKeys((first.motif === 'A' ? chapter.motifA : chapter.motifB)[0] ?? [], true);
    const opening = keys.length;
    // 2. Every chord and melody note of the chapter, bank by bank as the form reaches them.
    const banks = [...new Set(chapter.sections.map((sec) => sec.bank))];
    for (const bank of banks) {
      const prog = bank === 'A' ? chapter.progA : chapter.progB;
      for (const chord of prog.chords) chordKeys(chord, false);
      if (grandLead) for (const bar of bank === 'A' ? chapter.motifA : chapter.motifB) leadKeys(bar, false);
    }
    // 3. The quiet harmony a third or so under the strongest melody notes in the last peak.
    if (grandLead && hasPeak2) {
      for (const motif of [chapter.motifA, chapter.motifB]) for (const bar of motif) for (const note of bar) {
        if (note.rank < 0.35) for (const d of [3, 4, 5]) add(note.midi - d, false);
      }
    }
    return { keys, opening };
  }

  /**
   * Asks for a chapter's grand piano keys. `opening`: a new piece starts on this chapter, so the
   * first bar's keys are rendered at once and the piece waits for them (see `holding`).
   * `replace`: forget keys queued for an earlier chapter.
   */
  private wantGrand(chapter: Chapter, palette: Palette, opening: boolean, replace = false): void {
    if (!this.grandStation) return;
    const plan = this.grandKeys(chapter, palette);
    if (!plan.keys.length) return;
    const rush = opening ? plan.opening : 0;
    grandWant(this.ctx, plan.keys, { replace, rush, rushMs: GRAND_HOLD_MS });
    if (rush > 0 && !grandReady(this.ctx, plan.keys.slice(0, rush))) {
      this.opening = plan.keys.slice(0, rush);
      this.openingUntil = performance.now() + GRAND_HOLD_MS;
    }
  }

  scheduleNext(): void {
    const six = 60 / (this.cfg.bpm * this.tempoScale) / 4;
    if (this.step === 0) this.beginBar(this.nextTime, six);
    this.scheduleStep(this.nextTime, six);
    this.nextTime += six;
    if (this.style.rubato) this.nextTime += six * (feltRubato(this.feltBar(), this.step, this.style.rubato) - 1); // piano
    this.step++;
    if (this.step >= 16) {
      this.step = 0;
      this.bar++;
      this.absBar++;
      if (this.bar >= this.chapter.totalBars) {
        this.bar = 0;
        this.chapterIndex++;
        this.loadChapter();
      }
    }
  }

  /* ---------------------------------------------------------------------
   * Bar-level decisions: where are we in the form, what should each layer do
   * ------------------------------------------------------------------- */
  private beginBar(time: number, six: number): void {
    const { cfg, chapter } = this;
    const b = (this.barState = this.planBar());
    const { section } = b;
    const barSec = six * 16;
    const contrast = journeyContrast(cfg.journey);
    const isBuild = section.type === 'build' || section.type === 'build2';

    // The next chapter is near: its grand piano keys (a new key, new chords) start rendering behind this one's.
    if (this.bar === Math.max(1, chapter.totalBars - GRAND_AHEAD_BARS) && this.grandStation) {
      const next = this.chapterAt(this.chapterIndex + 1);
      this.wantGrand(next.chapter, next.palette, false);
    }

    this.sectionNow = section.type;
    this.energyNow = sectionEnergy(section.type, cfg.journey, cfg.energy);
    if (cfg.genre === 'piano') pianoBar(this.ctx, time, six, this.barState); // piano

    // ---- Section boundary: filter moves, impacts, lifts --------------------
    this.beginBarFx(b, time, barSec, contrast, isBuild);
  }

  /**
   * Where the bar about to play sits in the form and how strongly each layer plays in it. Plays
   * nothing and keeps nothing: `beginBar` stores the result, and a combo station is shown its
   * first bars this way before the piece starts (StyleSpec.comboOpening; `bar` and `absBar` are
   * then bars of this chapter that are still to come).
   */
  private planBar(bar = this.bar, absBar = this.absBar): BarState {
    const { cfg, style, chapter } = this;
    const real = sectionAt(chapter, bar);
    const idx = chapter.sections.indexOf(real);
    const section = steadySection(real, cfg.journey, style.form);
    const nextReal = chapter.sections[idx + 1] ?? null;
    const nextSection = nextReal && steadySection(nextReal, cfg.journey, style.form);
    const barInSection = bar - section.startBar;
    const prog = section.bank === 'A' ? chapter.progA : chapter.progB;
    // Counted from the top of the chapter: the same as from the section for every form whose sections are whole
    // phrases, and right for a Café Jazz section that starts mid-chorus.
    const barInPhrase = bar % chapter.phraseBars;
    const chordIndex = Math.floor(barInPhrase / prog.barsPerChord) % prog.chords.length;
    const barInChord = barInPhrase % prog.barsPerChord;
    const chord = prog.chords[chordIndex];
    const isLastBar = barInSection === section.bars - 1;
    const nextProg = isLastBar && nextSection ? (nextSection.bank === 'A' ? chapter.progA : chapter.progB) : prog;
    // Across a section boundary the next chord is the one at the next bar's place in the phrase: the first
    // chord when the section ends with its phrase, but a Café Jazz head that ends halfway through a 32-bar
    // chorus leads into the bridge, not back to the top.
    const nextInPhrase = (bar + 1) % chapter.phraseBars;
    const nextChord =
      isLastBar && nextSection
        ? nextProg.chords[Math.floor(nextInPhrase / nextProg.barsPerChord) % nextProg.chords.length]
        : prog.chords[(chordIndex + 1) % prog.chords.length];
    const progress = barInSection / section.bars;
    const contrast = journeyContrast(cfg.journey);

    const I = layerIntensities(section.type, cfg.journey, cfg.energy, progress, style.form);
    // Handover Note: in the final ~28 seconds of a Focus Sprint, ease gently into a resolving outro cadence.
    let handover = 1; // 1 = untouched, 0 = fully thinned
    if (this.sprintEnd !== null) {
      const secLeft = (this.sprintEnd - Date.now()) / 1000;
      if (secLeft <= HANDOVER_SECONDS) handover = Math.max(0, secLeft / HANDOVER_SECONDS); // 1 → 0 as 00:00 approaches
    } else if (this.handoverReturn) {
      // The break has started: bring the layers back over a few bars instead of all at once.
      const t = (Date.now() - this.handoverReturn.at) / 1000 / HANDOVER_RETURN_SECONDS;
      if (t >= 1) this.handoverReturn = null;
      else handover = this.handoverReturn.from + (1 - this.handoverReturn.from) * t;
    }
    if (handover < 1) {
      I.drums *= handover * handover;
      I.bass *= 0.25 + 0.75 * handover;
      I.melody *= 0.35 + 0.65 * handover;
      I.vocals *= 0.4 + 0.6 * handover;
    }
    // The sliders set level; they also nudge density so "more" really is more.
    I.vocals = Math.min(1, I.vocals * (0.55 + cfg.vocals * 0.9));
    I.melody = Math.min(1, I.melody * (0.6 + cfg.melody * 0.8));
    I.drums = Math.min(1, I.drums * (0.75 + cfg.drumsLevel * 0.45));
    for (const k of Object.keys(I) as LayerName[]) {
      if (this.boostUntil[k] >= absBar) I[k] = Math.max(I[k], 0.92);
    }
    if (cfg.vocals < 0.02) I.vocals = 0;
    if (cfg.melody < 0.02) I.melody = 0;
    if (cfg.drumsLevel < 0.02) I.drums = 0;
    if (cfg.bass < 0.02) I.bass = 0;
    if (cfg.chords < 0.02) I.chords = 0;

    const tier = I.drums < 0.08 ? 0 : I.drums < 0.34 ? 1 : I.drums < 0.62 ? 2 : I.drums < 0.9 ? 3 : 4;
    const isBuild = section.type === 'build' || section.type === 'build2';
    const risingNext = !!nextSection && sectionEnergy(nextSection.type, 1, 1) > sectionEnergy(section.type, 1, 1);
    const fillBar = isLastBar && style.fill !== 'none' && tier >= 2 && (isBuild || risingNext) && contrast > 0.3;
    // Not on the hypnotic pulses (Dub Techno, Space Ambient) or Zen Garden, whose point is that the beat does not break.
    const inPeak = (section.type === 'peak' || section.type === 'peak2') && style.form !== 'dub' && style.form !== 'drift' && style.form !== 'garden';
    const turn: 0 | 1 | 2 = inPeak && tier >= 3 && contrast > 0.3 && !isLastBar && barInSection % 4 === 3 ? (barInSection % 8 === 7 ? 2 : 1) : 0;

    return {
      section, nextSection, barInSection, barInPhrase,
      phraseIndex: Math.floor(barInSection / chapter.phraseBars),
      prog, chord, nextChord, chordIndex,
      isChordStart: barInChord === 0,
      chordBarsLeft: prog.barsPerChord - barInChord,
      I, tier, fillBar, handover, turn,
      lastBarOfBuild: isLastBar && isBuild && contrast > 0.3,
      breath: !!chapter.breaths?.has(bar),
      breathAfter: breathsFrom(chapter.breaths, bar + prog.barsPerChord - barInChord),
    };
  }

  /** The audible part of a bar's start: section-boundary effects, the riser, the drone, the station's bar hook. */
  private beginBarFx(b: BarState, time: number, barSec: number, contrast: number, isBuild: boolean): void {
    const { cfg, style, chapter } = this;
    const { section, barInSection, barInPhrase, chord, I, tier } = b;
    const sectionStart = barInSection === 0 || this.freshStart;
    this.freshStart = false;
    if (sectionStart) {
      this.events.onSection?.(section.type, this.chapterIndex, time);
      const sectionSec = section.bars * barSec;
      const open = 1 - (1 - CHORD_OPEN[section.type]) * contrast;
      if (style.station?.ownMix) {
        this.bus.rampChordTone(1, time, 0.08);
      } else if (isBuild) {
        this.bus.rampChordTone(1 - 0.45 * contrast, time, 0.2);
        this.bus.rampChordTone(1, time + 0.25, sectionSec);
      } else {
        this.bus.rampChordTone(open, time, Math.min(2, barSec));
      }
      this.bus.rampLift(0, time, 0.06);
      const fx = contrast * (0.35 + cfg.energy * 0.65);
      if (style.station?.ownSectionFx) {
        // The station draws its own section-boundary effects in its bar hook. // ambient
      } else if ((section.type === 'peak' || section.type === 'peak2') && style.riser && fx > 0.25) {
        playImpact(this.ctx, this.mix.fx, this.mix.wet.fx, this.buffers, time, fx);
      } else if (section.type === 'breakdown' && style.riser && fx > 0.25) {
        playDownlifter(this.ctx, this.mix.fx, this.buffers, time, Math.min(3.5, barSec * 2), fx * 0.5);
      } else if ((section.type === 'peak' || section.type === 'peak2') && tier >= 2 && fx > 0.25 && cfg.drumPattern !== 'none') {
        if (style.chip?.drum) style.chip.drum(this.ctx, this.mix.drums, 'crash', time, 0.5 * fx); // chiptune
        else playCrash(this.ctx, this.mix.drums, this.buffers, time, 0.5 * fx);
      }
    }

    // ---- Riser + high-pass lift into the next section ----------------------
    if (isBuild && style.riser && contrast > 0.3) {
      const riserBars = Math.max(1, Math.min(section.bars, Math.round(6 / barSec)));
      if (barInSection === section.bars - riserBars) {
        const dur = riserBars * barSec;
        playRiser(this.ctx, this.mix.fx, this.buffers, time, dur, contrast * (0.3 + cfg.energy * 0.5));
        this.bus.rampLift(0.5 * contrast, time, dur);
      }
    }

    // ---- Drone bed for beatless stations -----------------------------------
    if (style.drone && barInPhrase === 0 && I.chords > 0.05) {
      const phraseSec = chapter.phraseBars * barSec;
      playDrone(this.ctx, this.mix.chords, 36 + ((chapter.key + 12 - 0) % 12), time, phraseSec, 0.35 + I.chords * 0.4);
    }
    style.station?.bar?.({ // ambient
      ctx: this.ctx, mix: this.mix, buffers: this.buffers, bank: this.bank, cfg: this.cfg, time, barSec, key: chapter.key, chord,
      barInPhrase, phraseBars: chapter.phraseBars, barInSection, section: section.type, absBar: this.absBar, I, contrast,
      chapterBarsLeft: chapter.totalBars - this.bar,
      scale: this.barState.prog.scale,
      chapterIndex: this.chapterIndex,
      sectionBars: section.bars,
      formSection: sectionAt(chapter, this.bar).type,
      barsOf: (type) => chapter.sections.find((s) => s.type === type)?.bars ?? 0,
      onChord: this.events.onChord,
    });
  }

  /* ---------------------------------------------------------------------
   * One 16th note
   * ------------------------------------------------------------------- */
  private scheduleStep(base: number, six: number): void {
    const { style } = this;
    const b = this.barState;
    const step = this.step;
    const swing = step % 2 === 1 ? six * style.swing : 0;
    const time = base + swing;
    const human = (): number => time + Math.random() * style.humanize;

    // A bar of ringing silence (Felt Piano, V4-26): the tails ring, nothing new starts, the chord readout stays (A4).
    if (style.breathe && b.breath) return; // piano
    if (style.station?.ownMix) return; // ambient v6.1: all six Sound Lab layers run in station.bar()
    if (step === 0 && b.isChordStart) this.events.onChord?.(b.chord.label, time);
    // A bar's second chord (ChordStep.half) reaches the readout too (A5); comboStep has its own.
    if (step === 8 && b.chord.half && !style.combo) this.events.onChord?.(b.chord.half.label, time); // bossa
    if (style.combo) return this.comboStep(time, six); // jazz
    // The beat before a drop is silent (V4-09): nothing new starts, and the dry mix dips under the echoes.
    if (style.dropGap && b.lastBarOfBuild && step >= 12 && this.cfg.drumPattern !== 'none') {
      if (step === 12) this.bus.gap(base, six * 4);
      return;
    }

    const hushDrums = style.hook ? this.stationHook(time, six) : false; // stutter
    if (!hushDrums) this.drums(time, six);
    this.bass(time, six);
    this.chords(time, six, human);
    this.melody(human, six);
    this.vocals(human, six);
    this.extras(time, six);
    if (style.stepHook) this.stationStep(style.stepHook, time, six); // bossa
  }

  /** The whole band from the station (StyleSpec.combo); a picked drum pattern still plays the shared grid. */ // jazz
  private comboStep(time: number, six: number): void { // jazz
    const b = this.barState;
    if (this.step === 8 && b.chord.half) this.events.onChord?.(b.chord.half.label, time);
    if (this.cfg.drumPattern !== 'auto') this.drums(time, six);
    this.style.combo!(this.comboArgs(b, time, six, this.comboMem));
  } // jazz

  /** What a combo station is handed for the 16th at `time` in bar `b`. */ // jazz
  private comboArgs(b: BarState, time: number, six: number, mem: Record<string, unknown>, absBar = this.absBar): ComboStep { // jazz
    return {
      ctx: this.ctx, mix: this.mix, buffers: this.buffers, bank: this.bank, cfg: this.cfg, time, six, step: this.step,
      absBar, chapterIndex: this.chapterIndex, I: b.I, tier: b.tier, chord: b.chord, nextChord: b.nextChord,
      section: b.section.type, barInSection: b.barInSection, sectionBars: b.section.bars, barInPhrase: b.barInPhrase,
      phraseBars: this.chapter.phraseBars, chartBank: b.section.bank, progA: this.chapter.progA, progB: this.chapter.progB,
      seeds: effectiveSeeds(this.cfg), mem,
      ambience: this.bus.ambienceIn, // jazz: the room's applause goes out with the background
      handover: b.handover,
      nextSection: b.nextSection?.type, // jazz
    };
  } // jazz

  /** Opt-in station hook (StyleSpec.stepHook): hands one step's context to station-owned voices. */ // bossa
  private stationStep(hook: NonNullable<StyleSpec['stepHook']>, time: number, six: number): void { // bossa
    const b = this.barState;
    hook({
      ctx: this.ctx, mix: this.mix, buffers: this.buffers, cfg: this.cfg, time, six, step: this.step,
      absBar: this.absBar, chapterIndex: this.chapterIndex, variant: this.palette.variant, chordVariant: this.palette.chordVariant, I: b.I, tier: b.tier,
      chord: b.chord, nextChord: b.nextChord, section: b.section.type, barInSection: b.barInSection,
      tone: (tone, out, midi, t, dur, vel, pan = 0, damp = false) => this.tone(tone, out, midi, t, dur, vel, pan, damp),
      isChordStart: b.isChordStart, chordBarsLeft: b.chordBarsLeft, barInPhrase: b.barInPhrase, phraseBars: this.chapter.phraseBars, // v6
      sectionBars: b.section.bars, seeds: effectiveSeeds(this.cfg), key: this.chapter.key, scale: b.prog.scale, // v6
    });
  }

  private drums(time: number, six: number): void {
    const { cfg, style, ctx, mix, buffers } = this;
    const b = this.barState;
    if (b.tier === 0) return;
    // Beatless & sparse-pulse stations still answer the Drums slider cleanly:
    // Felt Piano gets brushed boom-bap; Space Ambient steps up to a deep halftime pulse above 45%.
    const auto: GridId =
      style.grid === 'none' && cfg.drumsLevel > 0.05
        ? 'boombap'
        : style.grid === 'pulse' && cfg.drumsLevel > 0.45
          ? 'halftime'
          : style.grid;
    const gridId = cfg.drumPattern === 'auto' ? auto : PATTERN_TO_GRID[cfg.drumPattern];
    const grid = DRUM_GRIDS[gridId][b.tier - 1];
    if (cfg.drumPattern === 'auto' && style.voices?.drums) { // garage
      const sidechain = (t: number, amount: number, dur: number): void => { // garage: the station's own kit pumps the sidechain on each kick
        this.bus.triggerSidechain(t, amount, dur);
        if (this.kicks.length < 64) this.kicks.push([t, Math.min(1, amount / 0.4)]); // for the visuals
      }; // garage
      const tier = b.tier as 1 | 2 | 3 | 4; // garage
      const dyn = (0.82 + b.I.drums * 0.18) * (0.92 + Math.random() * 0.16); // garage
      const jitter = Math.random() * style.humanize * 0.4; // garage
      style.voices.drums({ ctx, out: mix.drums, wet: mix.wet.drums, buffers, time, six, step: this.step, tier, bar: this.absBar + this.palette.variant, dyn, jitter, fillBar: b.fillBar, kit: style.kit, swing: style.swing, sidechain }); // garage
      return; // garage
    } // garage
    const step = this.step;
    const kit = style.kit;
    const out = mix.drums;
    const wet = mix.wet.drums;
    const dyn = (0.82 + b.I.drums * 0.18) * (0.92 + Math.random() * 0.16);
    const jitter = Math.random() * style.humanize * 0.4;
    const cleared = b.fillBar && step >= 12;
    // Per-lane swing (StyleSpec.laneSwing): the off-beat of each pair where that lane's MPC setting puts it.
    const straight = step % 2 === 1 ? time - six * style.swing : time;
    const at = (key: LaneKey): number => {
      const ls = style.laneSwing?.[key];
      if (!ls) return time;
      const grid = ls.grid ?? 16;
      let d = 0;
      if (grid === 16 && step % 2 === 1) d = (2 * ls.mpc / 100 - 1) * six;
      else if (grid === 8 && step % 4 === 2) d = (2 * ls.mpc / 100 - 1) * 2 * six;
      else if (step % 2 === 1) d = six * style.swing;
      return straight + d + (ls.late ?? 0);
    };
    const dropKick = b.fillBar && style.fill === 'drop' && step >= 8; // lofi: the kick leaves two beats before a lift
    const dubDrop = style.form === 'dub' && b.section.type === 'breakdown' && b.barInSection < Math.min(4, b.section.bars); // dub: subtractive kick dropout into echoing chords
    const vd = style.chip?.drum; // chiptune

    // The second peak plays the grid's two bars the other way round, so it is not the first one again (MUS-05.2).
    const flip = b.section.type === 'peak2' ? 1 : 0;
    const gridBar = this.absBar + (this.palette.variant & 1) + flip;
    const hatBar = this.absBar + (this.palette.variant >> 1) + flip;
    const barFor = (key: LaneKey): number => (key === 'h' || key === 'o' ? hatBar : gridBar);
    const lane = (key: LaneKey): number => {
      const ch = laneAt(grid[key], barFor(key), step);
      return ch === '.' ? 0 : VELOCITY[ch] ?? 0;
    };
    const isRoll = (key: LaneKey): boolean => laneAt(grid[key], barFor(key), step) === 'r';

    const k = lane('k');
    if (k > 0 && !cleared && !dropKick && !dubDrop) {
      const kt = at('k');
      if (vd) vd(ctx, out, 'k', kt, k * dyn); // chiptune
      else playKick(ctx, out, kt, k * dyn * (style.kickGain ?? 1), kit.kick);
      this.bus.triggerSidechain(kt, style.duck * k, six * 3);
      if (this.kicks.length < 64) this.kicks.push([kt, Math.min(1, k * dyn)]);
    }
    const s = lane('s');
    if (kit.snare === 'neonGate') setNeonSixteenth(six); // synthwave
    if (s > 0 && !cleared && vd) vd(ctx, out, 's', at('s') + style.lateSnare + jitter, s * dyn); // chiptune
    else if (s > 0 && !cleared) playSnare(ctx, out, wet, buffers, at('s') + style.lateSnare + jitter, s * dyn, kit.snare);
    const c = lane('c');
    if (c > 0 && !cleared && vd) vd(ctx, out, 'c', at('c') + jitter, c * dyn * 0.9); // chiptune
    else if (c > 0 && !cleared) {
      playClap(ctx, out, wet, buffers, at('c') + jitter, c * dyn * 0.9, kit.clapTail);
      if (kit.snare === 'big' && c >= 1) playSnare(ctx, out, wet, buffers, time, 0.7 * dyn, 'big');
    }
    const h = lane('h');
    const ht = at('h');
    if (h > 0 && vd) vd(ctx, out, 'h', ht + jitter, h * dyn, step % 4 === 2 ? 0.18 : -0.12); // chiptune
    else if (h > 0) {
      const pan = step % 4 === 2 ? 0.18 : -0.12;
      if (isRoll('h')) {
        playHat(ctx, out, buffers, ht, h * dyn, kit.hat, pan);
        playHat(ctx, out, buffers, ht + six / 2, h * dyn * 0.8, kit.hat, pan);
      } else {
        playHat(ctx, out, buffers, ht + jitter, h * dyn, kit.hat, pan);
      }
    }
    const o = lane('o');
    if (o > 0 && vd) vd(ctx, out, 'o', at('o'), o * dyn); // chiptune
    else if (o > 0) playHat(ctx, out, buffers, at('o'), o * dyn, kit.open, 0.22);
    for (const key of ['p', 'q'] as const) {
      const v = lane(key);
      if (v <= 0) continue;
      const inst = kit[key];
      const pan = key === 'p' ? -0.25 : 0.3;
      const pt = at(key);
      if (style.garden && key === 'q') { playMokugyo(ctx, out, wet, pt + jitter, v * dyn, pan); continue; } // zen
      if (vd) { vd(ctx, out, key, pt + jitter, v * dyn, pan); continue; } // chiptune
      if (HAT_TYPES.includes(inst)) playHat(ctx, out, buffers, pt + jitter, v * dyn, inst as HatType, pan);
      else playPerc(ctx, inst === 'taiko' ? wet : out, pt + jitter, v * dyn * (inst === 'taiko' ? 0.5 : 1), inst as PercType, pan);
      if (inst === 'taiko') playPerc(ctx, out, pt + jitter, v * dyn, 'taiko', 0);
    }

    if (style.topHat && gridId === 'melodicHouse') { // indie
      playHouseTop(ctx, out, buffers, time + jitter, houseTop(b.tier, step) * dyn, step % 2 ? 0.32 : -0.28);
    }
    // "Beatless" means no percussion at all: no rolls, fills or tom runs either.
    if (cfg.drumPattern === 'none') return;
    // Melodic House rolls into one build in three (V4-27), the same ones for a cable code.
    if (style.buildRoll && (this.chapterIndex * 2 + (b.section.type === 'build2' ? 1 : 0) + rollPhase(effectiveSeeds(cfg).drums)) % 3 === 0) { // indie
      const roll = houseRoll(b.section.type, b.section.bars - b.barInSection, step);
      if (roll > 0) playSnare(ctx, out, wet, buffers, time, roll * dyn, kit.snare);
    }

    if (b.fillBar && step >= 8) {
      if (style.fill === 'snare') {
        const hits: Record<number, number> = { 8: 0.4, 10: 0.5, 12: 0.6, 13: 0.68, 14: 0.8, 15: 0.92 };
        if (hits[step]) playSnare(ctx, out, wet, buffers, time, hits[step] * dyn, kit.snare);
      } else if (style.fill === 'toms') {
        const toms: Record<number, PercType> = { 10: 'tomHigh', 11: 'tomHigh', 12: 'tomMid', 13: 'tomMid', 14: 'tomLow', 15: 'tomLow' };
        if (toms[step] && vd) vd(ctx, out, 'fill', time, (0.6 + (step - 10) * 0.07) * dyn, (step - 12.5) * 0.18, step); // chiptune
        else if (toms[step]) playPerc(ctx, out, time, (0.6 + (step - 10) * 0.07) * dyn, toms[step], (step - 12.5) * 0.18);
      }
    }
    // MUS-05.2: inside a long peak, a soft turnaround on the last beat of every fourth bar (a little more on the
    // eighth) so the groove does not repeat itself sixteen times over. Ghost notes only, well under the backbeat.
    if (b.turn && step >= 13 && style.grid !== 'station' && style.grid !== 'spa' && style.grid !== 'zen') {
      const ghost: Record<number, number> = b.turn === 2 ? { 13: 0.2, 14: 0.26, 15: 0.34 } : { 13: 0.18, 15: 0.26 };
      const v = ghost[step];
      if (v && vd) vd(ctx, out, 's', time + jitter, v * dyn); // chiptune
      else if (v) playSnare(ctx, out, wet, buffers, time + jitter, v * dyn, kit.snare);
    }
    if (style.fill === 'neonToms') playNeonToms(ctx, out, wet, buffers, time, step, b.tier, this.absBar + this.palette.variant, b.fillBar, dyn); // synthwave
  }

  private bass(time: number, six: number): void {
    const { cfg, style, ctx, mix } = this;
    const b = this.barState;
    // Below this the bass sits out, so intros and breakdowns really do open up at the default Journey.
    if (b.I.bass < 0.2) return;
    if (b.lastBarOfBuild && this.step >= 12) return;
    const lane = b.I.bass < 0.62 ? style.bass.lo : style.bass.hi;
    const str = typeof lane === 'string' ? lane : lane[(this.absBar + this.palette.chordVariant) % 2];
    const ch = str[this.step];
    if (!ch || ch === '.') return;
    if (style.bass.sustain && str.trim().replace(/\./g, '').length <= 1 && !b.isChordStart && sustainedForm(style.form)) return;

    let gap = 1;
    while (this.step + gap < 16 && str[this.step + gap] === '.') gap++;
    // A bar with two chords (ChordStep.half, Bossa Nova's ii-Vs): the second from the middle on, and a pickup root before it.
    const half = b.chord.half;
    const cs = half && (this.step >= 8 || (ch === 'r' && this.step === 7)) ? half : b.chord; // bossa
    const ahead = half && this.step < 8 ? half : b.nextChord; // bossa
    const root = cs.rootMidi;
    let midi = root;
    if (ch === 'o') midi = root + 12;
    else if (ch === 'f') midi = root + 7 > 47 ? root - 5 : root + 7;
    else if (ch === 'a') midi = approachNote(ahead.rootMidi, root);
    else if (ch === 't') midi = root + (cs.minor ? 3 : 4);
    else if (ch === 'v') { const d = cs.pcs.includes((cs.rootPc + 7) % 12) || !cs.pcs.includes((cs.rootPc + 6) % 12) ? 7 : 6; midi = root + d > 47 ? root + d - 12 : root + d; } // bossa: the chord's real fifth (b5 on dim/m7b5)
    let dur = gap * six * style.bass.legato;
    if (style.bass.sustain && gap + this.step >= 16) dur = Math.max(dur, gap * six + (b.chordBarsLeft - 1) * six * 16 * 0.98);
    const tone: BassStyle = cfg.chiptune > 0.6 ? 'chip' : this.palette.bass;
    const vel = (ch === 'R' ? 1 : 0.8) * (0.72 + b.I.bass * 0.28);
    const glide = style.bass.glide && this.lastBass !== null && this.lastBass !== midi && this.rng.chance(0.5) ? this.lastBass : undefined;
    if (tone === 'feltBass') { // piano
      playFeltBass(ctx, mix.bass, midi, time, dur, vel); // piano
      this.lastBass = midi; // piano
      return; // piano
    } // piano
    const voice = tone === 'chip' ? undefined : style.voices?.bass; // garage
    if (voice) { // garage
      voice(ctx, mix.bass, midi, time, dur, vel, glide, this.step, six); // garage
      this.lastBass = midi; // garage
      return; // garage
    } // garage
    if (style.garden && cfg.chiptune <= 0.6) { playZenBass(ctx, mix.bass, this.bank, midi, time, dur, vel); this.lastBass = midi; return; } // zen
    if (style.chip?.bass) style.chip.bass(ctx, mix.bass, midi, time, dur, vel, cfg.chiptune); // chiptune
    else playBass(ctx, mix.bass, midi, time, dur, vel, tone, glide);
    // The drops: a clean sine sub under the roots (Tropical House, V4-09).
    const drop = b.section.type === 'peak' || b.section.type === 'peak2';
    if (style.bass.subInDrops && drop && ch !== 'o' && ch !== 'a' && tone !== 'chip') playTropicalSub(ctx, mix.bass, midi, time, dur, vel); // tropical
    this.lastBass = midi;
  }

  private chords(time: number, six: number, human: () => number): void {
    const { cfg, style, ctx } = this;
    const b = this.barState;
    const I = b.I.chords;
    if (I <= 0.02) return;
    const step = this.step;
    const barSec = six * 16;
    const chordSec = b.chordBarsLeft * barSec;
    const out = this.layerOut('chords');
    const voicing = b.chord.voicing;
    const bright = 0.35 + cfg.warmth * 0.4 + this.energyNow * 0.25;

    style.chords.forEach((layer: ChordLayer, li: number) => {
      if (I < layer.min || (layer.max !== undefined && I >= layer.max)) return;
      // Space Ambient: below the Drums threshold the arp stays on as a whisper, in the grooves, build and peaks only
      const sec = b.section.type;
      const whisper = cfg.genre === 'ambient' && layer.mode === 'pulseArp' && layer.drumsMin !== undefined && cfg.drumsLevel < layer.drumsMin;
      if (whisper && sec !== 'grooveA' && sec !== 'build' && sec !== 'peak' && sec !== 'peak2') return;
      if (!whisper && layer.drumsMin !== undefined && cfg.drumsLevel < layer.drumsMin) return; // ambient
      const gain = (layer.gain ?? 1) * (0.66 + I * 0.34) * (whisper ? 0.3 : 1);
      const oct = layer.octave ?? 0;
      const tone = this.palette.chordTones[li];
      const ch = laneAt(layer.pattern, this.absBar + this.palette.chordVariant, step);

      switch (layer.mode) {
        case 'pad': {
          // A bar with two chords: each holds half the bar (Bossa Nova).
          const hc = b.chord.half;
          const padOpts = {
            type: layer.pad, attack: layer.attack, brightness: (layer.bright ?? 0.5) * (0.6 + bright * 0.6),
            release: sustainedForm(style.form) ? 2.6 : 0.7,
          };
          if (step === 0 && b.isChordStart) {
            // Space Ambient: in the breakdown and the second groove the same chord is voiced open and cold,
            // except open5 / maj7no3 / lyd whose intervals are already austere (openVoicing would overwrite them).
            const q = b.chord.quality;
            const keepAsIs = q === 'open5' || q === 'maj7no3' || q === 'lyd';
            const cold = cfg.genre === 'ambient' && !keepAsIs && (sec === 'breakdown' || sec === 'grooveB') ? openVoicing(b.chord) : voicing;
            playPad(ctx, out, this.bank, cold.map((n) => n + oct), time, (hc ? barSec * 0.5 : chordSec) * 0.98, gain, padOpts);
          } else if (step === 8 && hc) {
            playPad(ctx, out, this.bank, hc.voicing.map((n) => n + oct), time, barSec * 0.5 * 0.98, gain, padOpts);
          }
        }
          break;
        case 'gated':
          if (step === 0) {
            const str = typeof layer.pattern === 'string' ? layer.pattern : layer.pattern?.[b.chordIndex % 2] ?? '';
            const gate = Array.from(str).map((c) => (c === '.' ? 0 : VELOCITY[c] ?? 0.8));
            playPad(ctx, out, this.bank, voicing, time, barSec * 0.99, gain, {
              type: layer.pad, attack: 0.01, brightness: (layer.bright ?? 0.6) * (0.6 + bright * 0.6), release: 0.1,
              gate, sixteenth: six,
            });
          }
          break;
        case 'pulseArp': {
          // Slow, breathing analog pulse arpeggio.
          // Evolves slowly across bars & chapters with breathing pauses so 4-hour sessions stay fresh.
          if (ch === '.') break;
          if (b.section.type === 'breakdown' && b.barInSection % 2 === 1) break;
          const breath = 0.5 + 0.5 * Math.sin(this.absBar * 0.37 + step * 0.19);
          const seq = voicing.length > 2 ? [...voicing, ...voicing.slice(1, -1).reverse()] : voicing;
          const shift = this.chapterIndex % 3 === 2 && this.arpPos % (seq.length * 2) >= seq.length ? 12 : 0;
          const n = seq[this.arpPos % seq.length] + oct + shift;
          this.arpPos++;
          const vel = (VELOCITY[ch] ?? 0.75) * gain * (0.65 + 0.35 * breath);
          const pan = Math.sin(this.arpPos * 0.65) * 0.42;
          // v6: through the station's 'pulse' sub-bus (Space Ambient's lab fades it in and out)
          const dest = style.station?.bus?.(ctx, 'pulse', out) ?? out;
          playPulseArp(ctx, dest, n, time, (layer.dur ?? 2.0) * six, vel, (0.25 + bright * 0.55 + breath * 0.25) * (whisper ? 0.45 : 1), pan);
          break;
        }
        case 'roll': {
          if (ch === '.') break;
          const full = ch === 'X';
          const notes = full ? voicing : voicing.slice(-2);
          const spread =
            tone === 'spaKoto' ? 0.17 :
            tone === 'koto' || tone === 'harp' ? 0.07 :
            tone === 'nylon' ? 0.03 :
            tone === 'steelGuitar' || tone === 'archtop' ? 0.02 : 0.022;
          let gap = 1;
          const str = typeof layer.pattern === 'string' ? layer.pattern : layer.pattern![(this.absBar + this.palette.chordVariant) % 2];
          while (step + gap < 16 && str[step + gap] === '.') gap++;
          const dur = full && step + gap >= 16 ? gap * six + (b.chordBarsLeft - 1) * barSec : gap * six;
          const t0 = human();
          notes.forEach((n, i) => {
            const vel = (full ? 0.85 : 0.55) * gain * (0.9 + Math.random() * 0.2) / Math.sqrt(notes.length / 2);
            this.tone(tone, out, n + oct, t0 + i * spread, dur * 0.95, vel, (n - 62) * 0.03);
          });
          break;
        }
        case 'stabs':
        case 'comp': {
          if (ch === '.') break;
          const vel = (VELOCITY[ch] ?? 0.7) * gain;
          const notes = layer.mode === 'stabs' ? voicing.slice(-3) : voicing;
          const t0 = human();
          const strum = layer.mode === 'comp' ? (tone === 'steelGuitar' ? 0.018 : 0.011) : 0;
          const up = layer.mode === 'comp' && step % 4 !== 0;
          notes.forEach((n, i) => {
            const order = up ? notes.length - 1 - i : i;
            this.tone(tone, out, n + oct, t0 + order * strum, (layer.dur ?? 2) * six, (vel * 1.5) / Math.sqrt(notes.length), (n - 62) * 0.035, layer.mode === 'comp');
          });
          break;
        }
        case 'dubstab': {
          if (ch === '.') break;
          const drift = 0.3 + 0.35 * (0.5 + 0.5 * Math.sin(this.absBar * 0.19)) + this.energyNow * 0.2;
          playStab(ctx, out, voicing, time, (VELOCITY[ch] ?? 0.7) * gain * 0.75, drift, six * 1.4);
          break;
        }
        case 'arp': {
          if (ch === '.') break;
          const seq = layer.order === 'updown' && voicing.length > 2 ? [...voicing, ...voicing.slice(1, -1).reverse()] : voicing;
          const n = seq[this.arpPos % seq.length] + oct + (this.arpPos % (seq.length * 2) >= seq.length && layer.order === 'up' ? 12 : 0);
          this.arpPos++;
          playSynthPluck(ctx, out, n, time, (layer.dur ?? 1) * six, (VELOCITY[ch] ?? 0.7) * gain * 1.15, 0.2 + bright * 0.7, cfg.chiptune, step % 4 < 2 ? -0.3 : 0.3);
          break;
        }
        case 'rpgArp': {
          if (ch === '.') break;
          const seq = layer.order === 'updown' && voicing.length > 2 ? [...voicing, ...voicing.slice(1, -1).reverse()] : voicing;
          const n = seq[this.arpPos % seq.length] + oct + (this.chapterIndex % 3 === 2 && this.arpPos % (seq.length * 2) >= seq.length ? 12 : 0);
          this.arpPos++;
          const vel = (VELOCITY[ch] ?? 0.7) * gain * (0.9 + Math.sin(this.absBar * 0.35 + step * 0.4) * 0.1);
          const pan = Math.sin(this.arpPos * 0.85) * 0.42;
          playRpgArp(ctx, out, n, time, (layer.dur ?? 1.5) * six, vel, 0.35 + bright * 0.5, pan);
          break;
        }
        case 'neonPad': // synthwave
          if (step === 0 && b.isChordStart) playNeonPad(ctx, out, this.bank, voicing.map((n) => n + oct), time, chordSec * 0.98, gain, (layer.bright ?? 0.5) * (0.6 + bright * 0.6), layer.attack);
          break;
        case 'chip': { // chiptune
          if (ch === '.' || !style.chip?.chord) break;
          style.chip.chord(ctx, out, layer, voicing, time, six, (VELOCITY[ch] ?? 0.7) * gain, this.arpPos++, bright, cfg.chiptune);
          break;
        }
        case 'broken': {
          if (ch === '.') break;
          const str = typeof layer.pattern === 'string' ? layer.pattern : layer.pattern![this.palette.chordVariant];
          const d = Number(str[step]);
          if (Number.isNaN(d)) break;
          const n = d === 0 ? b.chord.rootMidi + 12 : voicing[(d - 1) % voicing.length] + oct;
          const vel = (step === 0 ? 0.8 : step % 4 === 0 ? 0.62 : 0.48) * gain * (0.85 + Math.random() * 0.3);
          this.tone(tone, out, foldInto(n, 40, 64), human(), six * (step === 0 ? 8 : 4), vel, -0.2);
          break;
        }
        case 'lofiKeys': // lofi
          lofiKeysStep(ctx, out, this.bank, tone, layer.pattern, {
            step, six, bar: this.absBar + this.palette.chordVariant, absBar: this.absBar, chord: b.chord, nextChord: b.nextChord,
            isChordStart: b.isChordStart, chordBarsLeft: b.chordBarsLeft, nextKnown: !!b.nextSection,
            bassOn: b.I.bass >= 0.2, gain, octave: oct, vinyl: cfg.vinyl, warmth: cfg.warmth, human,
            jazzGuitar: cfg.genre === 'lofi' && cfg.stationStyle === 'alt',
          });
          break;
        case 'felt': { // piano
          const bassOn = b.I.bass >= 0.2 && cfg.bass >= 0.02; // piano
          feltLeftHand(ctx, out, this.mix.wet.chords, step, time, six, this.feltBar(), I, gain, bassOn, this.chapterIndex * 2 + this.palette.chordVariant); // piano
          break; // piano
        } // piano
        case 'houseArp': { // indie
          if (ch === '.') break;
          const sweep = houseSweep(b.section.type, b.barInSection / b.section.bars, this.absBar, step);
          const n = houseArpNote(voicing, this.arpPos++, this.chapterIndex) + oct;
          playHouseArp(ctx, out, n, time, (layer.dur ?? 1.5) * six, (VELOCITY[ch] ?? 0.7) * gain, sweep, Math.sin(this.arpPos * 0.5) * 0.45);
          break;
        }
        case 'housePad': // indie
          if (step === 0 && b.isChordStart) {
            const sweep = houseSweep(b.section.type, b.barInSection / b.section.bars, this.absBar, 0);
            const lift = [b.barInSection, b.barInSection + b.chordBarsLeft].map((x) => houseLift(b.section.type, Math.min(1, x / b.section.bars)));
            playHousePad(ctx, out, this.bank, voicing.map((n) => n + oct), time, chordSec * 0.98, gain, sweep * (0.7 + cfg.warmth * 0.5), layer.attack, lift[0], lift[1]);
          }
          break;
        case 'future': // stutter
          futureChordStep({
            ctx, out, bank: this.bank, chord: b.chord, step, time, six, section: b.section.type,
            progress: (b.barInSection + step / 16) / b.section.bars, laneBar: this.absBar + this.palette.chordVariant,
            intensity: I, bright, gain, isChordStart: b.isChordStart, chordSec,
          });
          break;
        case 'dubEcho': // dub
          dubEchoStep(ctx, out, this.mix.wet.chords, this.buffers, time, { rootPc: b.chord.rootPc, pcs: b.chord.pcs, step, absBar: this.absBar, seed: this.chapter.key * 13 + this.palette.chordVariant, gain: layer.gain ?? 1, I, energy: this.energyNow, six }); // dub
          break; // dub
        case 'noir': // downtempo
          noirChordStep({ ctx, out, bank: this.bank, layer, ch, step, time, six, voicing, rootMidi: b.chord.rootMidi, bar: this.absBar, isChordStart: b.isChordStart, chordSec, section: b.section.type, gain, bright, human }); // downtempo
          break; // downtempo
      }
    });
  }

  private melody(human: () => number, six: number): void {
    const { cfg, style, chapter } = this;
    const b = this.barState;
    const step = this.step;
    const out = this.layerOut('melody');

    if (cfg.genre !== 'chiptune' && cfg.chiptune > 0.02 && cfg.melody > 0.02 && b.I.chords > 0.1) {
      const every = cfg.chiptune > 0.6 ? 1 : 2;
      if (step % every === 0 && this.rng.chance(0.55 + cfg.chiptune * 0.4)) {
        const v = b.chord.voicing;
        const n = v[(step / every + this.absBar) % v.length] + (step % 8 < 4 ? 12 : 24);
        playSynthPluck(this.ctx, out, n, human(), six * 0.9, 0.5 * cfg.chiptune * chipBlendGain(cfg), 0.8, 1, step % 4 < 2 ? -0.5 : 0.5);
      }
    }

    const I = b.I.melody;
    if (I <= 0.02) return;
    const motif = b.section.motif === 'A' ? chapter.motifA : chapter.motifB;
    const notes = motifBar(motif, chapter.phraseBars, b.barInSection);
    const peak = b.section.type === 'peak' || b.section.type === 'peak2';
    // Every other pass of the melody is thinned a little; an eight-bar theme over four-bar chords counts as one pass.
    const pass = motif.length > chapter.phraseBars ? Math.floor(b.barInSection / motif.length) : b.phraseIndex;
    let played = false;
    // Space Ambient: the lead leaves the breakdown to the station, and in the grooves it speaks in
    // statements of two to four bars with rests of two to six between (the station's signal answers in groove B)
    const sec = b.section.type;
    const rest = cfg.genre === 'ambient' && (sec === 'breakdown'
      || ((sec === 'grooveA' || sec === 'grooveB') && signalRest(b.barInSection, this.absBar - b.barInSection, cfg.seed)));
    for (const note of notes) {
      if (rest) break;
      if (note.step !== step) continue;
      const thin = pass % 2 === 1 && !peak ? 0.12 : 0;
      if (note.rank > I - thin) continue;
      if (!peak && style.leadFocus && note.rank > I - style.leadFocus) continue; // indie
      // The drops and the breakdown may have their own lead (StyleSpec.lead.dropTones / breakdownTones).
      const tone = peak ? this.palette.dropLead : b.section.type === 'breakdown' ? this.palette.breakLead : this.palette.lead;
      let midi = note.midi;
      if (tone === 'flute') {
        // The alto flute stays low: no octave lift in the peaks.
      } else if (peak && style.lead.dropOctave) {
        if (midi + 12 <= 93) midi += 12;
      } else if (peak && (style.lead.peakOctave || (b.section.type === 'peak2' && !style.lead.noPeak2Lift)) && midi + 12 <= 93 && b.phraseIndex % 2 === 1) midi += 12;
      const vel = note.vel * (0.75 + I * 0.25) * (style.lead.gain ?? 1) * (b.section.type === 'breakdown' ? style.lead.breakdownGain ?? 1 : 1);
      this.lead(out, midi, human(), note.dur * six, vel, tone);
      if ((b.section.type === 'peak2' || (cfg.genre === 'chiptune' && peak)) && note.rank < 0.35 && cfg.melody > 0.4) {
        // The harmony follows the bar's second chord from the middle on (A5).
        const pcs = (step >= 8 && b.chord.half ? b.chord.half : b.chord).pcs;
        const below = pcs.includes((midi - 3 + 120) % 12) ? midi - 3 : pcs.includes((midi - 4 + 120) % 12) ? midi - 4 : midi - 5;
        this.lead(out, below, human(), note.dur * six, vel * 0.45, tone);
      }
      played = true;
    }
    if (!played && this.audition.has('melody') && step % 2 === 0) {
      this.audition.delete('melody');
      const v = b.chord.voicing;
      this.lead(out, foldInto(v[v.length - 1], style.lead.profile.lo, style.lead.profile.hi), human(), six * 4, 0.85);
    } else if (played) {
      this.audition.delete('melody');
    }
  }

  private lead(out: AudioNode, midi: number, time: number, dur: number, vel: number, pick: Tone = this.palette.lead): void {
    const chip = this.cfg.chiptune;
    let tone = pick;
    const midnightSax = this.cfg.genre === 'synthwave' && this.cfg.stationStyle === 'alt'; // synthwave
    if (midnightSax) tone = 'tenorSax'; // synthwave: Midnight Sax mode
    const synth = tone === 'soft' || tone === 'saw' || tone === 'sine' || tone === 'whistle' || tone === 'pluck' || tone === 'spaceBrass' || tone === 'rpgPulse' || tone === 'tropicalPluck';
    // A high Chiptune blend swaps acoustic leads for a synth one, except on 8-Bit Quest, whose own
    // flute, harp and bell leads are part of the station and would otherwise never be heard.
    const neon = tone === 'neonSaw' || tone === 'neonBrass'; // synthwave
    // Midnight Sax is the whole point of that mode: the blend never swaps it out.
    const swapped = chip > 0.5 && !synth && !neon && !midnightSax && this.cfg.genre !== 'chiptune';
    if (swapped) tone = 'soft';
    const trimDb = this.style.lead.trim?.[tone] ?? 0;
    withVoiceGain(Math.pow(10, trimDb / 20) * (swapped ? chipBlendGain(this.cfg) : 1), () => {
      this.tone(tone, out, midi, time, dur, vel, Math.sin(this.absBar * 0.7 + this.step) * 0.3);
    });
  }

  private vocals(human: () => number, six: number): void {
    const { style, ctx, buffers, chapter } = this;
    const b = this.barState;
    const I = b.I.vocals;
    if (I <= 0.02) return;
    const step = this.step;
    const v = style.vocal;
    if (v.own) return void this.audition.delete('vocals');

    // A bar with two chords (ChordStep.half): the choir holds each for half the bar, as the pad does (A5).
    const half = b.chord.half;
    const choirAt = step === 0 && b.isChordStart ? b.chord : step === 8 && half ? half : null;
    if (choirAt && I >= v.oohs) {
      const top = choirAt.voicing.slice(-3).map((n) => foldInto(n, 57, 74));
      const [from, to] = this.rng.pick(v.vowels);
      const chordSec = half ? 8 * six : b.chordBarsLeft * six * 16;
      playChoir(ctx, this.layerOut('vocals'), this.bank, buffers, top, human(), chordSec * 0.92, (0.55 + I * 0.35) * (v.choirGain ?? 1), from === 'ee' ? 'ah' : from, to === 'ee' ? 'oo' : to, this.cfg.choirVoice, choirAt);
    }

    if (v.reverse && step === 8 && I >= 0.25) this.reverseSwell(this.nextTime, six); // garage

    const motif = b.section.motif === 'A' ? chapter.vocalA : chapter.vocalB;
    const notes = motif[b.barInPhrase] ?? [];
    let played = false;
    for (const note of notes) {
      if (note.step !== step || note.rank > I) continue;
      this.chop(note.midi, human(), note.dur, six, note.vel * (0.75 + I * 0.25));
      played = true;
    }
    if (!played && this.audition.has('vocals') && step % 2 === 0) {
      this.audition.delete('vocals');
      const tones = b.chord.voicing;
      this.chop(foldInto(tones[tones.length - 2] ?? tones[0], v.profile.lo, v.profile.hi), human(), 4, six, 0.9);
    } else if (played) {
      this.audition.delete('vocals');
    }
  }

  /** A reversed vocal ghost that swells over the last half bar of a phrase and stops dead on the next downbeat. */ // garage
  private reverseSwell(time: number, six: number): void { // garage
    const { style, mix, buffers } = this; // garage
    const b = this.barState; // garage
    const rev = style.vocal.reverse ?? 0; // garage
    // A phrase-end gesture: most likely into a new phrase or section, rarer at the 4-bar half, never mid-phrase. // garage
    const phraseEnd = b.barInPhrase === this.chapter.phraseBars - 1 || b.nextSection !== null && b.barInSection === b.section.bars - 1; // garage
    const odds = phraseEnd ? rev * (b.section.type === 'breakdown' ? 1.5 : 1.2) : b.barInPhrase % 4 === 3 ? rev * 0.3 : 0; // garage
    if (!style.voices?.reverseChop || !this.rng.chance(odds)) return; // garage
    const top = b.nextChord.voicing; // garage
    const midi = foldInto(top[this.rng.int(Math.max(0, top.length - 3), top.length - 1)], style.vocal.profile.lo, style.vocal.profile.hi); // garage
    const end = time + six * 8; // step 8 is on the beat, so this is the next bar's downbeat // garage
    const dur = Math.min(1.8, end - time); // garage
    style.voices.reverseChop(this.ctx, mix.vocals, mix.wet.vocals, buffers, midi, end - dur, dur, 0.55 + b.I.vocals * 0.3, this.rng.pick(style.vocal.vowels), this.rng.range(-0.45, 0.45)); // garage
  } // garage

  private chop(midi: number, time: number, durSteps: number, six: number, vel: number): void {
    const v = this.style.vocal;
    if (this.style.chip?.vocal) { // chiptune
      this.style.chip.vocal(this.ctx, this.mix.vocals, midi, time, durSteps * six * 0.92, vel * (v.chopGain ?? 1), this.rng.range(-0.4, 0.4), this.cfg.chiptune);
      return;
    }
    const [from, to] = this.rng.pick(v.vowels);
    let steps = durSteps;
    let stutter = 1;
    if (this.rng.chance(v.stutter)) {
      steps = Math.max(2, durSteps);
      stutter = Math.min(6, steps * (this.rng.chance(0.3) ? 2 : 1));
    }
    const voice = v.voice ?? playVocalChop; // stutter
    voice(this.ctx, this.layerOut('vocals'), this.bank, this.buffers, midi, time, steps * six * (stutter > 1 ? 1 : 0.92), vel * (v.chopGain ?? 1), {
      from, to, stutter, scoop: this.rng.range(0.1, 0.8), pan: this.rng.range(-0.4, 0.4),
    });
  }

  private extras(time: number, six: number): void {
    const { style, mix } = this;
    const b = this.barState;
    if (style.garden) { // zen
      gardenStep({ // zen
        ctx: this.ctx, bank: this.bank, buffers: this.buffers, rng: this.rng, drums: mix.drums, drumsWet: mix.wet.drums, chords: mix.chords, // zen
        step: this.step, time, six, absBar: this.absBar, barInSection: b.barInSection, barInPhrase: b.barInPhrase, section: b.section.type, // zen
        rootKey: b.prog.rootKey, scale: b.prog.scale, chordRoot: b.chord.rootMidi, chordPcs: b.chord.pcs, drumsI: b.I.drums, chordsI: b.I.chords, spa: isSpa(this.cfg), // zen
      }); // zen
    } // zen
    if (style.chip?.sparkle && b.I.melody > 0.02) { // chiptune
      style.chip.sparkle(this.ctx, mix.wet.melody, b.chord.voicing, time, b.I.melody, (p) => this.rng.chance(p), this.cfg.chiptune);
      return;
    }
    if (!style.extra || b.I.melody <= 0.02) return;
    if (style.extra === 'shimmer') {
      if (this.rng.chance(0.035 + b.I.melody * 0.05)) {
        const pcs = b.chord.voicing;
        const [slo, shi] = style.shimmerRange ?? [84, 98];
        const n = foldInto(this.rng.pick(pcs), slo, shi);
        const out = this.style.station?.wet?.(this.ctx, 'melody', mix.melody, mix.wet.melody) ?? mix.wet.melody; // ambient: into its long hall too
        playMallet(this.ctx, out, this.bank, this.rng.chance(0.5) ? 'glass' : 'bell', n, time + Math.random() * six, 0.5 + b.I.melody * 0.4, this.rng.range(-0.7, 0.7));
      }
    } else if (style.extra === 'chimes') {
      if (this.rng.chance(0.02 + b.I.melody * 0.03)) {
        const n = foldInto(this.rng.pick(b.chord.voicing), 86, 100);
        const t = time + Math.random() * six;
        playMallet(this.ctx, mix.wet.melody, this.bank, 'bell', n, t, 0.5, this.rng.range(-0.8, 0.8));
        if (this.rng.chance(0.5)) playMallet(this.ctx, mix.wet.melody, this.bank, 'bell', n + 7, t + 0.11, 0.35, this.rng.range(-0.8, 0.8));
      }
    }
  }

  private feltBar() { // piano
    const b = this.barState; // piano
    return { chord: b.chord, isChordStart: b.isChordStart, chordBarsLeft: b.chordBarsLeft, breathAfter: b.breathAfter, barInPhrase: b.barInPhrase, phraseBars: this.chapter.phraseBars, barInSection: b.barInSection, sectionBars: b.section.bars, sectionType: b.section.type, phraseKey: this.chapterIndex * 4096 + b.section.startBar * 8 + b.phraseIndex }; // piano
  } // piano
  /** Station-owned per-step extras (see StyleSpec.hook). */
  private stationHook(time: number, six: number): boolean { // stutter
    const b = this.barState;
    return this.style.hook!({
      ctx: this.ctx, mix: this.mix, bank: this.bank, buffers: this.buffers, step: this.step, time, six,
      section: b.section.type, barInSection: b.barInSection, sectionBars: b.section.bars, tier: b.tier,
      drums: b.I.drums, vocals: b.I.vocals, chord: b.chord, nextChord: b.nextChord, laneBar: this.absBar + this.palette.variant,
      beatless: this.cfg.drumPattern === 'none',
    });
  }

  /** A layer's input, wrapped by the station's own processing when it has any (opt-in). */
  private layerOut(layer: 'chords' | 'melody' | 'vocals'): AudioNode { // ambient
    const wrap = this.style.station?.out;
    return wrap ? wrap(this.ctx, layer, this.mix[layer]) : this.mix[layer];
  }

  private tone(tone: Tone, out: AudioNode, midi: number, time: number, dur: number, velocity: number, pan = 0, damp = false): void {
    if (this.style.station?.tone?.(this.ctx, tone, out, midi, time, dur, velocity, pan, damp)) return; // bossa
    playTone(this.ctx, out, this.bank, this.buffers, tone, midi, time, dur, velocity, pan, damp, this.cfg.vinyl, this.cfg.chiptune, !this.style.grandDry);
  }
}

export function playTone(
  ctx: BaseAudioContext, out: AudioNode, bank: SampleBank, buffers: NoiseBuffers, tone: Tone, midi: number,
  time: number, dur: number, velocity: number, pan = 0, damp = false, vinyl = 0.2, chiptune = 0, grandPedal = true
): void {
  const vel = Math.min(1.3, velocity);
  withVoiceGain(TONE_TRIM[tone], () => {
    switch (tone) {
      case 'rhodes':
        playRhodes(ctx, out, bank, midi, time, dur, vel, vinyl, 0.5);
        break;
      case 'piano':
        playPiano(ctx, out, bank, midi, time, dur, vel, pan);
        break;
      case 'grand':
        // One pedal state per station (StyleSpec.grandDry), so each key is rendered once, not twice.
        playGrand(ctx, out, midi, time, dur, vel, { pan, pedal: grandPedal, bright: GRAND_BRIGHT, gain: GRAND_GAIN });
        break;
      case 'nylon':
      case 'koto':
      case 'harp':
        playPluck(ctx, out, bank, tone, midi, time, vel, pan, damp ? dur : 0);
        break;
      case 'steelGuitar':
        playAcousticGuitar(ctx, out, midi, time, dur, vel, pan, damp);
        break;
      case 'archtop':
        playArchtopGuitar(ctx, out, midi, time, dur, vel, pan);
        break;
      case 'crystalEp':
        playCrystalEp(ctx, out, midi, time, dur, vel, pan);
        break;
      case 'tenorSax':
        playAcousticWind(ctx, out, buffers, 'tenor', foldInto(midi - 12, 50, 74), time, dur, vel, pan);
        break;
      case 'tropicalPluck': // tropical
        playTropicalPluck(ctx, out, midi, time, dur, vel, pan); // tropical
        break; // tropical
      case 'mutedTrumpet':
        playAcousticWind(ctx, out, buffers, 'trumpet', foldInto(midi, 60, 82), time, dur, vel, pan);
        break;
      case 'marimba':
      case 'vibes':
      case 'kalimba':
      case 'bell':
      case 'steelpan':
      case 'glass':
        playMallet(ctx, out, bank, tone, midi, time, vel, pan);
        break;
      case 'pluck':
        playSynthPluck(ctx, out, midi, time, dur, vel, 0.55, chiptune, pan);
        break;
      case 'flute':
        playFlute(ctx, out, buffers, midi, time, dur, vel, 0.35, pan);
        break;
      case 'shaku':
        playFlute(ctx, out, buffers, midi, time, dur, vel, 0.85, pan, 1);
        break;
      case 'spaceBrass':
        playSpaceBrassLead(ctx, out, bank, midi, time, dur, vel, pan);
        break;
      case 'rpgPulse':
        playRpgLead(ctx, out, midi, time, dur, vel, chiptune, pan);
        break;
      case 'felt': // piano
        playFeltTone(ctx, out, midi, time, dur, vel, pan); // piano
        break; // piano
      case 'panflute': // tropical
        playPanFlute(ctx, out, buffers, midi, time, dur, vel, pan); // tropical
        break; // tropical
      case 'islandSax': // tropical
        playIslandSax(ctx, out, buffers, midi, time, dur, vel, pan); // tropical
        break; // tropical
      case 'neonSaw': // synthwave
      case 'neonBrass': // synthwave
        playNeonLead(ctx, out, midi, time, dur, vel, tone === 'neonBrass' ? 1 : 0, pan);
        break;
      case 'zenShaku': // zen
        playZenShaku(ctx, out, buffers, midi, time, dur, vel, pan); // zen
        break; // zen
      case 'zenKoto': // zen
        playZenKoto(ctx, out, bank, buffers, midi, time, dur, vel, pan); // zen
        break; // zen
      case 'spaShaku': // zen
        playZenShaku(ctx, out, buffers, midi, time, dur, vel, pan, true); // zen
        break; // zen
      case 'spaKotoLead': // zen
        playZenKoto(ctx, out, bank, buffers, midi, time, dur, vel, pan, true); // zen
        break; // zen
      case 'spaKoto': // zen
        playSoftKoto(ctx, out, bank, midi, time, vel, pan); // zen
        break; // zen
      case 'chipPulse12': // chiptune
      case 'chipPulse25': // chiptune
      case 'chipPulse50': // chiptune
        playChipLead(ctx, out, midi, time, dur, vel, tone === 'chipPulse12' ? 0.125 : tone === 'chipPulse25' ? 0.25 : 0.5, chiptune, pan); // chiptune
        break; // chiptune
      case 'noirTwang': // downtempo
        playNoirLead(ctx, out, midi, time, dur, vel, pan); // downtempo
        break; // downtempo
      case 'oud': case 'desertGuitar': // v6: played by their station (StationHooks.tone)
        break;
      default:
        playLead(ctx, out, midi, time, dur, vel, tone, chiptune, pan);
    }
  });
}
