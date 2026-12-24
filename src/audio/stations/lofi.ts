import { kBiquad, lofiNylonNote, playArchtopGuitar } from '../acoustic';
import type { SampleBank } from '../instruments';
import type { Lane, Tone } from '../styles';
import type { ChordStep } from '../theory';

/**
 * Lo-Fi Study: the keys (or jazz archtop guitar) bed.
 *
 * The station's chords are meant to sound like a jazz record played off a
 * tired cassette: rootless extended voicings (the upright bass owns the
 * root), a soft upward roll, a dusty low-pass, a slow autopan, and, most of
 * all, wow and flutter. The tape speed is a function of absolute time, so
 * every note sounding at a given moment bends by the same amount, the way a
 * whole warped loop drifts together. It costs no running oscillators: each
 * note carries a short playbackRate curve. The Vinyl slider sets how worn
 * the tape is.
 *
 * Pattern characters for the 'lofiKeys' chord layer:
 *   X / x  full voicing, held to the next hit      o  top two notes, a soft re-strike
 *   p      push: on a chord's last bar, the NEXT chord arrives early and is tied
 *          over the bar line (the downbeat that follows is not struck again);
 *          on any other bar, or when the next chord is not known (end of a
 *          chapter, where the next one may change key), it plays like 'o'.
 */

const TWO_PI = Math.PI * 2;

/** Fractional tape-speed deviation at time t (s). Two slow incommensurate wows plus a light flutter. */
function tapeSpeed(t: number, wear: number): number {
  const wow = 0.0042 * Math.sin(TWO_PI * 0.43 * t) + 0.0021 * Math.sin(TWO_PI * 0.177 * t + 1.3);
  const flutter = 0.0006 * Math.sin(TWO_PI * 6.3 * t + 0.4);
  return (wow + flutter) * wear;
}

const CURVE_RATE = 40; // points per second: enough for 6.3 Hz flutter

interface KeysVoice {
  gain: number;
  /** Low-pass cutoff (Hz) for a velocity, before the Warmth scaling. */
  lp: (vel: number) => number;
  spread: number;
}

/** Warmth slider (0 dark .. 1 open) opens the keys' dust filter a little, like the pad's brightness. */
const warmthLp = (warmth: number): number => 1.2 + 0.7 * Math.max(0, Math.min(1, warmth));

const VOICES: Partial<Record<Tone, KeysVoice>> = {
  rhodes: { gain: 0.3, lp: (v) => 2300 + v * 2100, spread: 0.018 },
  piano: { gain: 0.36, lp: (v) => 1900 + v * 2500, spread: 0.012 },
  nylon: { gain: 0.4, lp: (v) => 1800 + v * 1800, spread: 0.03 },
};

function source(ctx: BaseAudioContext, bank: SampleBank, tone: Tone, midi: number, vel: number): { buffer: AudioBuffer; rate: number } {
  if (tone === 'piano') return bank.piano(midi);
  if (tone === 'nylon') return lofiNylonNote(ctx, midi);
  return bank.rhodes(midi, vel);
}

/** One worn-tape key note. Disconnects itself when it ends. */
export function playTapeKey(
  ctx: BaseAudioContext, out: AudioNode, bank: SampleBank, tone: Tone, midi: number, time: number,
  dur: number, vel: number, level: number, wear: number, lpMul = 1
): void {
  const voice = VOICES[tone] ?? VOICES.rhodes!;
  const { buffer, rate } = source(ctx, bank, tone, midi, vel);
  const plucked = tone === 'nylon';
  const len = Math.min(dur + (plucked ? 1.2 : 0.6), buffer.duration / rate - 0.01);
  if (len <= 0.05) return;

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const n = Math.max(2, Math.ceil(len * CURVE_RATE));
  const curve = new Float32Array(n);
  const drift = 1 + (Math.random() - 0.5) * 0.003; // a few cents of per-note looseness
  for (let i = 0; i < n; i++) curve[i] = rate * drift * (1 + tapeSpeed(time + (i / (n - 1)) * len, wear));
  src.playbackRate.setValueCurveAtTime(curve, time, len);

  const lp = kBiquad(ctx, 'lowpass', Math.min(9000, voice.lp(vel) * lpMul), 0.5);

  const amp = ctx.createGain();
  const peak = voice.gain * level * (0.3 + 0.7 * vel);
  amp.gain.setValueAtTime(peak, time);
  if (!plucked || dur < len) amp.gain.setTargetAtTime(0.0001, time + dur, plucked ? 0.08 : 0.14);

  // Slow, shared autopan: the whole bed sways a little, like a stereo tremolo turned way down.
  const pan = ctx.createStereoPanner();
  const pn = Math.max(2, Math.ceil(len * 8));
  const pc = new Float32Array(pn);
  const base = Math.max(-0.3, Math.min(0.3, (midi - 62) * 0.025));
  for (let i = 0; i < pn; i++) pc[i] = base + 0.28 * Math.sin(TWO_PI * 0.37 * (time + (i / (pn - 1)) * len));
  pan.pan.setValueCurveAtTime(pc, time, len);

  src.connect(lp);
  lp.connect(amp);
  amp.connect(pan);
  pan.connect(out);
  src.onended = () => pan.disconnect();
  src.start(time);
  src.stop(time + len);
}

export interface KeysStep {
  step: number;
  six: number;
  /** Bar index used for two-bar pattern alternation. */
  bar: number;
  /** Monotonic bar counter (does not jump at chapter changes). */
  absBar: number;
  chord: ChordStep;
  nextChord: ChordStep;
  isChordStart: boolean;
  chordBarsLeft: number;
  /** False on a chapter's very last bar: the next chapter may change key, so nextChord is a guess. */
  nextKnown: boolean;
  /** Is the bass playing this bar? Rootless voicings only make sense when it is. */
  bassOn: boolean;
  gain: number;
  octave: number;
  /** Vinyl slider (0..1): how worn the tape is. */
  vinyl: number;
  /** Warmth slider (0..1). */
  warmth: number;
  /** When true (Lo-Fi "Jazz Guitar" character), play warm hollow-body archtop guitar chords. */
  jazzGuitar?: boolean;
  human: () => number;
}

/** Absolute bar of the last push that actually sounded, per audio context (live and offline renders are separate). */
const lastPush = new WeakMap<BaseAudioContext, number>();

const laneOf = (lane: Lane | undefined, bar: number): string =>
  !lane ? '' : typeof lane === 'string' ? lane : lane[((bar % 2) + 2) % 2];

/** Rootless voicing: the bass plays the root, so the keys leave it out once there are enough other colours. */
function rootless(c: ChordStep, bassOn: boolean): number[] {
  if (!bassOn) return c.voicing;
  const v = c.voicing.filter((n) => ((n % 12) + 12) % 12 !== c.rootPc);
  return v.length >= 3 ? v : c.voicing;
}

/** Plays one 16th of the 'lofiKeys' chord layer. */
export function lofiKeysStep(ctx: BaseAudioContext, out: AudioNode, bank: SampleBank, tone: Tone, pattern: Lane | undefined, s: KeysStep): void {
  const str = laneOf(pattern, s.bar);
  let ch = str[s.step] ?? '.';
  if (ch === '.') return;
  const lastBar = s.chordBarsLeft === 1;
  if (ch === 'p' && (!lastBar || !s.nextKnown)) ch = 'o';
  // The previous bar really pushed this chord in early: it is already ringing, so do not strike the downbeat.
  if (s.step === 0 && s.isChordStart && lastPush.get(ctx) === s.absBar - 1) return;

  const push = ch === 'p';
  const chord = push ? s.nextChord : s.chord;
  const full = ch === 'X' || ch === 'x' || push;
  if (push) lastPush.set(ctx, s.absBar);
  const voicing = rootless(chord, s.bassOn);
  const notes = full ? voicing : voicing.slice(-2);

  let gap = 1;
  while (s.step + gap < 16 && str[s.step + gap] === '.') gap++;
  let dur = gap * s.six;
  if (push) {
    // Tie over the bar line to the next hit of the following bar.
    const next = laneOf(pattern, s.bar + 1);
    let k = 1;
    while (k < 16 && (next[k] ?? '.') === '.') k++;
    dur += k * s.six;
  } else if (full && s.step + gap >= 16) {
    dur += (s.chordBarsLeft - 1) * 16 * s.six;
  }

  const vel0 = ch === 'X' ? 0.86 : ch === 'x' || push ? 0.72 : 0.5;
  const wear = 0.2 + s.vinyl * 0.8;
  const lpMul = warmthLp(s.warmth);
  const spread = s.jazzGuitar ? 0.022 : (VOICES[tone] ?? VOICES.rhodes!).spread;
  const t0 = s.human();
  const scale = s.gain / Math.sqrt(notes.length / 2);
  notes.forEach((n, i) => {
    const top = i === notes.length - 1 ? 1.12 : 1;
    const vel = Math.min(1, vel0 * top * (0.88 + Math.random() * 0.2));
    if (s.jazzGuitar) {
      playArchtopGuitar(ctx, out, n + s.octave, t0 + i * spread, dur * 0.94, vel * scale * 0.78, Math.max(-0.35, Math.min(0.35, (n - 62) * 0.025)));
    } else {
      playTapeKey(ctx, out, bank, tone, n + s.octave, t0 + i * spread, dur * 0.97, vel, scale, wear, lpMul);
    }
  });
}
