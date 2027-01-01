/**
 * The club grand: Café Jazz's piano, rebuilt from measurements of a real one (clubPianoData.ts).
 *
 * The shared concert grand (grandPiano.ts) computes its overtones from a formula, in mono. A real
 * piano is less tidy, and the ear knows it: a few low partials carry the note, the ones above are
 * uneven, every partial beats and dies in its own way, and each reaches the two ears differently.
 * Here each key is the measured list of decaying sines of the nearest measured key (at most one
 * semitone away inside the measured range), in stereo, plus the knock of the action and the case.
 *
 * One buffer a key serves every touch: loud and soft strikes of a real grand differ almost only
 * above 1 kHz, and playGrand follows that with a shelf filter.
 */
import { isMobileDevice, renderRate } from './budget';
import { CLUB_KEYS, DIGITS } from './clubPianoData';

/** Sines per key: frequency offset (Hz), partial, decay (s), and the left and right level and phase. */
interface Sine { k: number; df: number; tau: number; l: number; r: number; pl: number; pr: number }
interface Key { midi: number; stiffness: number; sines: Sine[] }

let keys: Key[] | null = null;

function measured(): Key[] {
  if (keys) return keys;
  const n = DIGITS.length;
  const unit = (d: number): number => d / (n - 1);
  const level = (d: number): number => Math.pow(10, (unit(d) * 89 - 80) / 20);
  keys = CLUB_KEYS.map(([midi, stiffness, text]) => {
    const sines: Sine[] = [];
    for (let i = 0; i + 8 <= text.length; i += 8) {
      const d = (j: number): number => DIGITS.indexOf(text[i + j]);
      sines.push({
        k: d(0),
        df: ((d(1) * n + d(2)) / (n * n - 1)) * 90 - 45,
        tau: 0.025 * Math.pow(800, unit(d(3))),
        l: level(d(4)), r: level(d(5)),
        pl: unit(d(6)) * 2 * Math.PI, pr: unit(d(7)) * 2 * Math.PI,
      });
    }
    return { midi, stiffness, sines };
  });
  return keys;
}

/** Edges of the bands the knock is measured in (Hz). */
const KNOCK_EDGES = [45, 150, 300, 600, 1200, 2400, 4800, 9500];
/** Sines that make up each band's noise. */
const KNOCK_COUNT = [5, 7, 9, 11, 14, 20, 26];
/** How long each band's knock lasts (time constant, s). */
const KNOCK_TAU = [0.04, 0.032, 0.026, 0.022, 0.016, 0.012, 0.009];
/** The knock's level in each band against the note's own (dB), measured at five keys. */
const KNOCK: readonly (readonly [midi: number, db: readonly number[]])[] = [
  [48, [-10, -8, -16, -21, -24, -29, -33]],
  [60, [-17, -9, -11, -18, -21, -33, -38]],
  [72, [-19, -14, -12, -16, -24, -30, -35]],
  [84, [-9, -9, -8, -10, -12, -22, -31]],
  [96, [-11, -13, -9, -9, -9, -19, -30]],
];

function knockAt(midi: number): number[] {
  const m = Math.max(48, Math.min(96, midi));
  const i = Math.min(KNOCK.length - 2, Math.floor((m - 48) / 12));
  const f = (m - KNOCK[i][0]) / 12;
  return KNOCK[i][1].map((v, b) => v + (KNOCK[i + 1][1][b] - v) * f);
}

/** Adds one decaying sine to both channels. */
function addSine(L: Float32Array, R: Float32Array, sr: number, freq: number, tau: number, l: number, r: number, pl: number, pr: number, from = 0, to = L.length): void {
  const w = (2 * Math.PI * freq) / sr;
  const g = Math.exp(-1 / (tau * sr));
  const c = Math.cos(w) * g;
  const s = Math.sin(w) * g;
  const lc = l * Math.cos(pl);
  const ls = l * Math.sin(pl);
  const rc = r * Math.cos(pr);
  const rs = r * Math.sin(pr);
  let re = Math.exp(-from / (tau * sr)) * Math.cos(w * from);
  let im = Math.exp(-from / (tau * sr)) * Math.sin(w * from);
  for (let i = from; i < to; i++) {
    L[i] += re * lc - im * ls;
    R[i] += re * rc - im * rs;
    const n = re * c - im * s;
    im = re * s + im * c;
    re = n;
  }
}

/** Seconds a key's buffer lasts: shorter on a phone, so a chapter's keys fit its cache. */
function lengthFor(midi: number): number {
  const s = 5.5 * Math.pow(2, (60 - midi) / 26);
  return Math.max(1.4, Math.min(isMobileDevice() ? 2.4 : 6, s));
}

/** Average level (RMS, both channels) every key is set to over its first third of a second. */
const LEVEL = 0.17;

/**
 * Renders one key in stereo, tuned to `f0`. A generator that yields every millisecond or two of
 * work, like the concert grand's.
 */
export function* renderClubKey(ctx: BaseAudioContext, midi: number, f0: number): Generator<void, AudioBuffer, void> {
  const phone = isMobileDevice();
  const sr = renderRate(ctx, phone ? 24000 : 32000);
  const len = Math.floor(sr * lengthFor(midi));
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  yield;
  const from = measured().reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
  // A key between two measured ones: a little stiffer or slacker, ringing a little shorter or longer.
  const shift = midi - from.midi;
  const ratio = Math.pow(2, shift / 12);
  const B = from.stiffness * Math.pow(2, shift / 8);
  const unison = f0 / Math.sqrt(1 + B);
  const slice = sr >> 1;
  let acc = 0;
  for (const s of from.sines) {
    const freq = s.k * unison * Math.sqrt(1 + B * s.k * s.k) + s.df * ratio;
    if (freq > sr * 0.42) continue;
    const tau = s.tau / Math.sqrt(ratio);
    // (Followed until it has fallen 75 dB below the note.)
    const end = Math.min(len, Math.ceil(tau * sr * Math.max(1, Math.log(Math.max(s.l, s.r) * 5600))));
    for (let i = 0; i < end; i += slice) {
      const to = Math.min(end, i + slice);
      addSine(L, R, sr, freq, tau, s.l, s.r, s.pl, s.pr, i, to);
      acc += to - i;
      if (acc >= slice) {
        acc = 0;
        yield;
      }
    }
  }
  yield;
  const n = Math.min(len, Math.floor(sr * 0.33));
  let sum = 0;
  for (let i = 0; i < n; i++) sum += L[i] * L[i] + R[i] * R[i];
  const scale = LEVEL / Math.sqrt(sum / (2 * n) + 1e-12);
  for (let i = 0; i < len; i++) {
    L[i] *= scale;
    R[i] *= scale;
  }
  yield;
  // The action and the case: a short burst of many quick, unrelated modes, different at each ear.
  let seed = midi * 7919 + 17;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const knock = knockAt(midi);
  const knockEnd = Math.min(len, Math.floor(sr * 0.2));
  for (let b = 0; b < knock.length; b++) {
    const db = knock[b];
    const amp = LEVEL * Math.pow(10, db / 20) * Math.sqrt(2 / KNOCK_COUNT[b]) * 1.6;
    for (let j = 0; j < KNOCK_COUNT[b]; j++) {
      const freq = KNOCK_EDGES[b] * Math.pow(KNOCK_EDGES[b + 1] / KNOCK_EDGES[b], (j + rnd()) / KNOCK_COUNT[b]);
      if (freq < sr * 0.42) addSine(L, R, sr, freq, KNOCK_TAU[b] * (0.7 + 0.6 * rnd()), amp * (0.6 + 0.8 * rnd()), amp * (0.6 + 0.8 * rnd()), rnd() * 6.283, rnd() * 6.283, 0, knockEnd);
    }
    yield;
  }
  // The hammer stays on the string for a moment: the note rises over two milliseconds, not at once.
  const rise = Math.floor(sr * (0.0024 - 0.0012 * Math.max(0, Math.min(1, (midi - 48) / 40))));
  for (let i = 0; i < rise; i++) {
    const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / rise);
    L[i] *= g;
    R[i] *= g;
  }
  const fade = Math.floor(len * 0.2);
  for (let i = len - fade; i < len; i++) {
    const g = 0.5 + 0.5 * Math.cos((Math.PI * (i - len + fade)) / fade);
    L[i] *= g;
    R[i] *= g;
  }
  // Keep treble peaks under 0.92 before grandPiano's highshelf EQ.
  let maxPeak = 0;
  for (let i = 0; i < len; i++) {
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (p > maxPeak) maxPeak = p;
  }
  if (maxPeak > 0.92) {
    const k = 0.92 / maxPeak;
    for (let i = 0; i < len; i++) {
      L[i] *= k;
      R[i] *= k;
    }
  }
  return buf;
}
