import { DipLoFiConfig, DrumPatternId, GenreId } from '../state';
import { AudioEffectsBus, createEffectsBus } from './effects';
import {
  AmbienceBed,
  createNoiseBuffers,
  NoiseBuffers,
  playAnalogPadChord,
  playBassNote,
  playBellChime,
  playFormantVocalChop,
  playHat,
  playKick,
  playLeadNote,
  playRhodesNote,
  playSnare,
  playTropicalPluck,
} from './instruments';
import { SeededRng } from './prng';
import { buildProgression, Progression, quantizeToScale } from './theory';

/**
 * Lookahead Generative Music Engine with an inline Web Worker clock.
 * Why Web Worker? Browsers throttle setInterval on background tabs to 1000ms,
 * which breaks normal audio schedulers. An inline Blob Web Worker stays smooth
 * even when diplomats switch to Outlook, Word, or other tabs for hours.
 */

export interface AudioMetrics {
  energy: number;   // 0..1 overall smoothed energy
  bass: number;     // 0..1 low-end pulse (drives sun/horizon/camera pulse)
  highs: number;    // 0..1 upper shimmer (drives stars/motes)
  bins: Uint8Array; // raw frequency bins
}

interface MotifStep {
  step: number;     // 0..15 within bar
  degreeOffset: number;
  octaveShift: number;
  durationSteps: number;
  velocity: number;
}

export class DipLoFiAudioEngine {
  private ctx: AudioContext | null = null;
  private bus: AudioEffectsBus | null = null;
  private buffers: NoiseBuffers | null = null;
  private ambience: AmbienceBed | null = null;
  private worker: Worker | null = null;
  private fallbackTimer: number | null = null;

  private config: DipLoFiConfig;
  private volume = 0.82;
  private muted = false;
  private isPlaying = false;

  private progression: Progression;
  private motif: MotifStep[] = [];
  private vocalSteps: number[] = [];
  private stepRng: SeededRng;

  private currentStep = 0;      // 16th-note index
  private nextNoteTime = 0;
  private freqBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private smoothEnergy = 0;
  private smoothBass = 0;
  private smoothHighs = 0;

  private onChordChange?: (label: string) => void;

  constructor(initialConfig: DipLoFiConfig, onChordChange?: (label: string) => void) {
    this.config = { ...initialConfig };
    this.onChordChange = onChordChange;
    this.stepRng = new SeededRng(initialConfig.seed);
    this.progression = buildProgression(initialConfig.genre, this.stepRng);
    this.rebuildComposition(initialConfig.seed, initialConfig.genre);
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    this.bus = createEffectsBus(this.ctx);
    this.buffers = createNoiseBuffers(this.ctx);
    this.ambience = new AmbienceBed(this.ctx, this.bus, this.buffers);
    this.freqBins = new Uint8Array(new ArrayBuffer(this.bus.analyser.frequencyBinCount));
    this.applyRealtimeParams();
  }

  private startClock(): void {
    if (this.worker || this.fallbackTimer !== null) return;
    const tick = () => this.schedulerTick();

    try {
      const blob = new Blob(
        [
          `let id = null;
           self.onmessage = (e) => {
             if (e.data === 'start') {
               if (id) clearInterval(id);
               id = setInterval(() => self.postMessage('tick'), 25);
             } else if (e.data === 'stop') {
               if (id) clearInterval(id);
               id = null;
             }
           };`,
        ],
        { type: 'application/javascript' }
      );
      const url = URL.createObjectURL(blob);
      this.worker = new Worker(url);
      URL.revokeObjectURL(url);
      this.worker.onmessage = tick;
      this.worker.postMessage('start');
    } catch {
      this.fallbackTimer = window.setInterval(tick, 25);
    }
  }

  private stopClock(): void {
    if (this.worker) {
      this.worker.postMessage('stop');
      this.worker.terminate();
      this.worker = null;
    }
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private rebuildComposition(seed: string, genre: GenreId): void {
    const rng = new SeededRng(`${seed}:${genre}`);
    this.progression = buildProgression(genre, rng);
    this.stepRng = new SeededRng(`${seed}:${genre}:live`);

    // Build a memorable, genre-tailored melodic motif (4 to 8 notes per bar)
    const motif: MotifStep[] = [];
    const candidateSteps =
      genre === 'tropical'
        ? [0, 2, 3, 6, 8, 10, 12, 14]
        : genre === 'stutter'
          ? [0, 3, 4, 7, 8, 11, 14]
          : genre === 'synthwave'
            ? [0, 2, 4, 6, 8, 10, 12, 14]
            : genre === 'ambient'
              ? [0, 6, 12]
              : [0, 3, 6, 10, 12, 14];

    let prevDeg = rng.int(0, 4);
    for (const s of candidateSteps) {
      if (rng.chance(genre === 'ambient' ? 0.5 : 0.65)) {
        const delta = rng.pick([-2, -1, 0, 1, 2]);
        prevDeg = Math.max(0, Math.min(6, prevDeg + delta));
        motif.push({
          step: s,
          degreeOffset: prevDeg,
          octaveShift: rng.chance(0.25) ? 12 : 0,
          durationSteps: genre === 'tropical' ? 2 : genre === 'ambient' ? 6 : rng.pick([2, 3, 4]),
          velocity: rng.range(0.55, 0.92),
        });
      }
    }
    this.motif = motif;

    // Pick rhythmic slots for hypnotic formant vocal chops
    const vocalCandidates =
      genre === 'stutter'
        ? [0, 3, 6, 8, 11, 14]
        : genre === 'indie'
          ? [0, 6, 10]
          : genre === 'tropical'
            ? [2, 6, 10, 14]
            : [0, 8, 12];
    this.vocalSteps = vocalCandidates.filter(() => rng.chance(genre === 'stutter' ? 0.78 : 0.55));
    if (this.vocalSteps.length === 0) this.vocalSteps = [0, 8];

    if (this.onChordChange && this.progression.chords[0]) {
      this.onChordChange(this.progression.chords[0].label);
    }
  }

  async start(): Promise<void> {
    this.ensureContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.nextNoteTime = this.ctx.currentTime + 0.06;
    this.applyRealtimeParams();
    this.startClock();
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.stopClock();
    if (this.ctx && this.bus && this.ambience) {
      this.bus.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      this.ambience.setLevels(this.ctx, 0, 0, false);
    }
  }

  updateConfig(next: DipLoFiConfig): void {
    const structureChanged = next.seed !== this.config.seed || next.genre !== this.config.genre;
    this.config = { ...next };

    if (structureChanged) {
      this.rebuildComposition(next.seed, next.genre);
      this.currentStep = 0;
    }

    this.applyRealtimeParams();
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = volume;
    this.muted = muted;
    if (this.bus && this.isPlaying) {
      this.bus.setMasterVolume(this.volume, this.muted);
    }
  }

  /** Soft harmonic bell chord used when a Pomodoro Drafting Sprint completes */
  playFocusChime(isBreakStarting: boolean): void {
    this.ensureContext();
    if (!this.ctx || !this.bus) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime + 0.02;
    const notes = isBreakStarting ? [67, 71, 74, 79] : [64, 67, 71, 76];
    notes.forEach((n, idx) => {
      playBellChime(this.ctx!, this.bus!, n, now + idx * 0.14, 0.72);
    });
  }

  private applyRealtimeParams(): void {
    if (!this.ctx || !this.bus || !this.ambience) return;
    this.bus.setWarmth(this.config.warmth);
    this.bus.setTapeGrit(this.config.vinyl);
    this.bus.setDelayTimeForBpm(this.config.bpm);
    if (this.isPlaying) {
      this.bus.setMasterVolume(this.volume, this.muted);
    }
    this.ambience.setLevels(this.ctx, this.config.rain, this.config.vinyl, this.isPlaying);
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !this.ctx) return;
    const lookaheadSec = 0.14;

    // Guard against huge jumps after laptop sleep
    if (this.nextNoteTime < this.ctx.currentTime - 0.5) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    }

    while (this.nextNoteTime < this.ctx.currentTime + lookaheadSec) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      const sixteenthSec = 60 / this.config.bpm / 4;
      this.nextNoteTime += sixteenthSec;
      this.currentStep = (this.currentStep + 1) % (16 * this.progression.barsPerChord * this.progression.chords.length);
    }
  }

  private resolveDrumPattern(): Exclude<DrumPatternId, 'auto'> {
    if (this.config.drumPattern !== 'auto') return this.config.drumPattern;
    switch (this.config.genre) {
      case 'lofi':
        return 'boombap';
      case 'tropical':
      case 'indie':
      case 'synthwave':
        return 'fourOnFloor';
      case 'stutter':
        return 'stutterBreak';
      case 'ambient':
        return 'none';
    }
  }

  private scheduleStep(globalStep: number, baseTime: number): void {
    if (!this.ctx || !this.bus || !this.buffers) return;

    const cfg = this.config;
    const prog = this.progression;
    const stepInBar = globalStep % 16;
    const barIndex = Math.floor(globalStep / 16);
    const chordIdx = Math.floor(barIndex / prog.barsPerChord) % prog.chords.length;
    const isChordChange = globalStep % (16 * prog.barsPerChord) === 0;
    const chord = prog.chords[chordIdx];

    const sixteenthSec = 60 / cfg.bpm / 4;
    const barSec = sixteenthSec * 16;
    const chordSec = barSec * prog.barsPerChord;

    // Swing offset on odd 16ths
    const swingOffset = stepInBar % 2 === 1 ? sixteenthSec * prog.swing : 0;
    const time = baseTime + swingOffset;

    // Notify UI of active chord cleanly
    if (isChordChange && this.onChordChange) {
      const label = chord.label;
      const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
      window.setTimeout(() => this.onChordChange?.(label), delayMs);
    }

    const pattern = this.resolveDrumPattern();
    const drumsLvl = cfg.drumsLevel;

    // ------------------------------------------------------------------
    // 1. DRUMS & SIDECHAIN PULSE
    // ------------------------------------------------------------------
    let kickFired = false;
    if (pattern !== 'none' && drumsLvl > 0.02) {
      const isPunchy = cfg.genre === 'indie' || cfg.genre === 'synthwave' || cfg.genre === 'stutter';

      if (pattern === 'fourOnFloor') {
        if (stepInBar % 4 === 0) {
          playKick(this.ctx, this.bus, time, drumsLvl, isPunchy);
          kickFired = true;
        }
        if (stepInBar === 4 || stepInBar === 12) {
          const style = cfg.genre === 'tropical' ? 'snap' : cfg.genre === 'synthwave' ? 'gated' : 'crisp';
          playSnare(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.9, style);
        }
        if (stepInBar % 4 === 2) {
          playHat(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.85, cfg.genre === 'indie');
        } else if (stepInBar % 2 === 1 && cfg.genre !== 'tropical') {
          playHat(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.32, false);
        }
      } else if (pattern === 'boombap') {
        if (stepInBar === 0 || stepInBar === 7 || (stepInBar === 10 && this.stepRng.chance(0.75))) {
          playKick(this.ctx, this.bus, time, drumsLvl * (stepInBar === 0 ? 1 : 0.78), false);
          kickFired = stepInBar === 0 || stepInBar === 10;
        }
        if (stepInBar === 4 || stepInBar === 12) {
          playSnare(this.ctx, this.bus, this.buffers, time + 0.008, drumsLvl * 0.86, 'lofi');
        }
        if (stepInBar % 2 === 0) {
          const vel = stepInBar % 4 === 0 ? 0.62 : 0.42;
          playHat(this.ctx, this.bus, this.buffers, time, drumsLvl * vel, false);
        } else if (this.stepRng.chance(0.22)) {
          playHat(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.25, false);
        }
      } else if (pattern === 'stutterBreak') {
        // Signature ODESZA organic-electronic syncopated groove
        if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
          playKick(this.ctx, this.bus, time, drumsLvl * (stepInBar === 0 ? 1 : 0.82), true);
          kickFired = true;
        }
        if (stepInBar === 4 || stepInBar === 12) {
          playSnare(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.92, 'crisp');
        }
        // Occasional organic ghost rim/snap roll before turnaround
        if ((stepInBar === 14 || stepInBar === 15) && this.stepRng.chance(0.45)) {
          playSnare(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.42, 'snap');
        }
        if (stepInBar % 2 === 0 || stepInBar === 11) {
          playHat(this.ctx, this.bus, this.buffers, time, drumsLvl * (stepInBar % 4 === 2 ? 0.7 : 0.35), stepInBar === 14);
        }
      } else if (pattern === 'halftime') {
        if (stepInBar === 0 || (stepInBar === 11 && this.stepRng.chance(0.6))) {
          playKick(this.ctx, this.bus, time, drumsLvl * 0.9, false);
          kickFired = true;
        }
        if (stepInBar === 8) {
          playSnare(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.85, 'gated');
        }
        if (stepInBar % 4 === 2) {
          playHat(this.ctx, this.bus, this.buffers, time, drumsLvl * 0.5, false);
        }
      }

      if (kickFired) {
        const scDepth =
          cfg.genre === 'indie' || cfg.genre === 'stutter'
            ? 0.85
            : cfg.genre === 'synthwave' || cfg.genre === 'tropical'
              ? 0.65
              : 0.32;
        this.bus.triggerSidechain(time, scDepth * drumsLvl, sixteenthSec * 3.2);
      }
    }

    // ------------------------------------------------------------------
    // 2. HARMONIC CHORDS & PADS
    // ------------------------------------------------------------------
    if (isChordChange) {
      if (cfg.genre === 'lofi') {
        // Gently rolled Rhodes voicing (human arpeggiated feel)
        chord.voicing.forEach((n, i) => {
          playRhodesNote(this.ctx!, this.bus!, n, time + i * 0.028, chordSec * 0.92, 0.78, cfg.vinyl, false);
        });
      } else if (cfg.genre === 'tropical') {
        playAnalogPadChord(this.ctx, this.bus, chord.voicing, time, chordSec, 0.55, cfg.warmth, 0.25, true);
        chord.voicing.forEach((n, i) => {
          playRhodesNote(this.ctx!, this.bus!, n, time + i * 0.015, chordSec * 0.65, 0.55, cfg.vinyl * 0.4, true);
        });
      } else if (cfg.genre === 'indie') {
        // RÜFÜS DU SOL lush breathing Juno pad + subtle warm Rhodes layer
        playAnalogPadChord(this.ctx, this.bus, chord.voicing, time, chordSec, 0.85, 0.45 + cfg.warmth * 0.45, 0.45, true);
        if (this.stepRng.chance(0.7)) {
          chord.voicing.slice(0, 3).forEach((n, i) => {
            playRhodesNote(this.ctx!, this.bus!, n, time + i * 0.02, barSec * 0.85, 0.45, cfg.vinyl * 0.3, true);
          });
        }
      } else if (cfg.genre === 'stutter') {
        // ODESZA wide emotional swell pad
        playAnalogPadChord(this.ctx, this.bus, chord.voicing, time, chordSec, 0.82, 0.58 + cfg.warmth * 0.35, 0.28, true);
      } else if (cfg.genre === 'synthwave') {
        playAnalogPadChord(this.ctx, this.bus, chord.voicing, time, chordSec, 0.82, 0.65 + cfg.warmth * 0.3, 0.22, true);
      } else if (cfg.genre === 'ambient') {
        playAnalogPadChord(this.ctx, this.bus, chord.voicing, time, chordSec * 1.05, 0.92, 0.35 + cfg.warmth * 0.4, 1.35, false);
        playBellChime(this.ctx, this.bus, chord.voicing[chord.voicing.length - 1] + 12, time + 0.12, 0.55);
      }
    }

    // Tropical house offbeat chord marimba/pluck hits
    if (cfg.genre === 'tropical' && (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14)) {
      const note = chord.voicing[(stepInBar + barIndex) % chord.voicing.length] + (stepInBar === 6 ? 12 : 0);
      playTropicalPluck(this.ctx, this.bus, note, time, 0.68);
    }

    // Lo-fi mid-bar gentle Rhodes re-articulation
    if (cfg.genre === 'lofi' && stepInBar === 10 && this.stepRng.chance(0.45)) {
      const topTwo = chord.voicing.slice(-2);
      topTwo.forEach((n, i) => {
        playRhodesNote(this.ctx!, this.bus!, n, time + i * 0.022, sixteenthSec * 5, 0.5, cfg.vinyl, false);
      });
    }

    // ------------------------------------------------------------------
    // 3. BASSLINE
    // ------------------------------------------------------------------
    const bassStyle = cfg.chiptune > 0.6 ? 'chiptune' : cfg.genre === 'lofi' || cfg.genre === 'ambient' ? 'sub' : cfg.genre === 'synthwave' ? 'octave' : 'moog';

    if (cfg.genre === 'indie' || cfg.genre === 'synthwave') {
      // Rolling 8th/16th pulsing analog bass (signature RÜFÜS / Synthwave drive!)
      if (stepInBar % 2 === 0) {
        const octUp = cfg.genre === 'synthwave' && stepInBar % 4 === 2 ? 12 : 0;
        const vel = stepInBar % 4 === 0 ? 0.92 : 0.72;
        playBassNote(this.ctx, this.bus, chord.rootMidi + octUp, time, sixteenthSec * 1.65, vel, bassStyle);
      }
    } else if (cfg.genre === 'lofi') {
      if (stepInBar === 0 || stepInBar === 10) {
        const passing = stepInBar === 10 && this.stepRng.chance(0.4) ? 7 : 0;
        playBassNote(this.ctx, this.bus, chord.rootMidi + passing, time, sixteenthSec * (stepInBar === 0 ? 8 : 5), 0.82, bassStyle);
      }
    } else if (cfg.genre === 'tropical') {
      if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
        playBassNote(this.ctx, this.bus, chord.rootMidi, time, sixteenthSec * 3.5, 0.78, bassStyle);
      }
    } else if (cfg.genre === 'stutter') {
      if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14) {
        playBassNote(this.ctx, this.bus, chord.rootMidi, time, sixteenthSec * (stepInBar === 0 ? 5 : 2.5), 0.85, bassStyle);
      }
    } else if (cfg.genre === 'ambient' && isChordChange) {
      playBassNote(this.ctx, this.bus, chord.rootMidi, time, chordSec * 0.9, 0.65, 'sub');
    }

    // ------------------------------------------------------------------
    // 4. HYPNOTIC FORMANT VOCAL CHOPS & STUTTER LAYER
    // ------------------------------------------------------------------
    if (cfg.vocals > 0.04 && this.vocalSteps.includes(stepInBar)) {
      const triggerChance = 0.42 + cfg.vocals * 0.52;
      if (this.stepRng.chance(triggerChance)) {
        const tone = this.stepRng.pick(chord.chordTones);
        // Keep vocals in sweet alto/soprano range (MIDI 64..79)
        let vocalMidi = tone;
        while (vocalMidi < 64) vocalMidi += 12;
        while (vocalMidi > 79) vocalMidi -= 12;

        const stutterCount =
          cfg.genre === 'stutter'
            ? this.stepRng.pick([2, 3, 4])
            : cfg.genre === 'indie' && this.stepRng.chance(0.45)
              ? 2
              : 1;
        const dur =
          cfg.genre === 'ambient'
            ? sixteenthSec * 12
            : stutterCount > 1
              ? sixteenthSec * 4
              : sixteenthSec * 3.5;

        playFormantVocalChop(
          this.ctx,
          this.bus,
          vocalMidi,
          time,
          dur,
          cfg.vocals * 0.95,
          stutterCount,
          (chordIdx + stepInBar) % 4
        );
      }
    }

    // ------------------------------------------------------------------
    // 5. MELODY & VIDEO-GAME CHIPTUNE ARPEGGIOS
    // ------------------------------------------------------------------
    if (cfg.melody > 0.05) {
      const mStep = this.motif.find((m) => m.step === stepInBar);
      if (mStep && this.stepRng.chance(0.32 + cfg.melody * 0.65)) {
        const rawMidi =
          chord.chordTones[mStep.degreeOffset % chord.chordTones.length] +
          (cfg.genre === 'tropical' ? 12 : 0) +
          mStep.octaveShift;
        const noteMidi = quantizeToScale(rawMidi, prog.rootKey, prog.scaleNotes);

        if (cfg.genre === 'tropical' && cfg.chiptune < 0.35) {
          playTropicalPluck(this.ctx, this.bus, noteMidi, time, mStep.velocity * cfg.melody);
        } else if (cfg.genre === 'ambient' && cfg.chiptune < 0.3) {
          playBellChime(this.ctx, this.bus, noteMidi + 12, time, mStep.velocity * cfg.melody * 0.75);
        } else {
          playLeadNote(
            this.ctx,
            this.bus,
            noteMidi,
            time,
            sixteenthSec * mStep.durationSteps,
            mStep.velocity * cfg.melody,
            cfg.chiptune,
            Math.sin(globalStep * 0.5) * 0.45
          );
        }
      }
    }

    // Extra nostalgic 16-bit/8-bit video-game fast arpeggios when Chiptune > 0.25 OR Synthwave!
    if ((cfg.chiptune > 0.22 || cfg.genre === 'synthwave') && stepInBar % 2 === 0) {
      const arpEnergy = Math.max(cfg.chiptune, cfg.genre === 'synthwave' ? cfg.melody * 0.58 : 0);
      if (arpEnergy > 0.12 && this.stepRng.chance(0.45 + arpEnergy * 0.5)) {
        const arpNote = chord.voicing[Math.floor(stepInBar / 2) % chord.voicing.length] + 12;
        playLeadNote(
          this.ctx,
          this.bus,
          arpNote,
          time,
          sixteenthSec * 1.4,
          arpEnergy * 0.52,
          Math.max(cfg.chiptune, cfg.genre === 'synthwave' ? 0.35 : 0),
          (stepInBar % 4 === 0 ? -0.45 : 0.45)
        );
      }
    }
  }

  /** Returns smoothed real-time audio metrics for subtle audio-reactive visuals */
  getMetrics(): AudioMetrics {
    if (!this.bus || !this.isPlaying) {
      this.smoothEnergy *= 0.92;
      this.smoothBass *= 0.92;
      this.smoothHighs *= 0.92;
      return {
        energy: this.smoothEnergy,
        bass: this.smoothBass,
        highs: this.smoothHighs,
        bins: this.freqBins,
      };
    }

    this.bus.analyser.getByteFrequencyData(this.freqBins);
    let bassSum = 0;
    let midSum = 0;
    let highSum = 0;
    const len = this.freqBins.length;
    for (let i = 0; i < len; i++) {
      const v = this.freqBins[i] / 255;
      if (i < 8) bassSum += v;
      else if (i < 40) midSum += v;
      else highSum += v;
    }

    const bass = bassSum / 8;
    const energy = (bassSum + midSum + highSum) / len;
    const highs = highSum / Math.max(1, len - 40);

    this.smoothBass = this.smoothBass * 0.78 + bass * 0.22;
    this.smoothEnergy = this.smoothEnergy * 0.82 + energy * 0.18;
    this.smoothHighs = this.smoothHighs * 0.82 + highs * 0.18;

    return {
      energy: this.smoothEnergy,
      bass: this.smoothBass,
      highs: this.smoothHighs,
      bins: this.freqBins,
    };
  }
}
