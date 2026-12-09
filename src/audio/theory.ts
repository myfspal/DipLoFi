import { GenreId } from '../state';
import { SeededRng } from './prng';

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToName(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12];
}

export type ChordQuality =
  | 'maj9'
  | 'min9'
  | 'maj7'
  | 'min7'
  | 'add9'
  | 'sus2'
  | 'dom9'
  | 'lyd';

const CHORD_INTERVALS: Record<ChordQuality, number[]> = {
  maj9: [0, 4, 7, 11, 14],
  min9: [0, 3, 7, 10, 14],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  add9: [0, 4, 7, 14],
  sus2: [0, 2, 7, 14],
  dom9: [0, 4, 7, 10, 14],
  lyd: [0, 4, 7, 11, 18],
};

const QUALITY_LABELS: Record<ChordQuality, string> = {
  maj9: 'maj9',
  min9: 'm9',
  maj7: 'maj7',
  min7: 'm7',
  add9: 'add9',
  sus2: 'sus2',
  dom9: '9',
  lyd: 'maj7♯11',
};

export interface ChordStep {
  rootMidi: number;       // Bass register root (e.g. C2..B2)
  voicing: number[];      // Smoothly voice-led mid-register notes (MIDI ~53..74)
  chordTones: number[];   // Pitch classes / melodic tones in upper octave
  label: string;          // e.g. "Fmaj9"
}

export interface Progression {
  rootKey: number;        // 0..11
  scaleNotes: number[];   // Scale intervals from rootKey
  chords: ChordStep[];
  barsPerChord: number;
  swing: number;          // 0..0.14 (applied to even 16th/8th offbeats)
}

interface DegreeSpec {
  semitone: number;
  quality: ChordQuality;
}

const GENRE_PROGRESSIONS: Record<GenreId, DegreeSpec[][]> = {
  lofi: [
    [
      { semitone: 2, quality: 'min9' },
      { semitone: 7, quality: 'dom9' },
      { semitone: 0, quality: 'maj9' },
      { semitone: 9, quality: 'min9' },
    ],
    [
      { semitone: 5, quality: 'maj9' },
      { semitone: 4, quality: 'min7' },
      { semitone: 2, quality: 'min9' },
      { semitone: 0, quality: 'maj9' },
    ],
    [
      { semitone: 9, quality: 'min9' },
      { semitone: 5, quality: 'maj9' },
      { semitone: 2, quality: 'min9' },
      { semitone: 4, quality: 'min7' },
    ],
  ],
  tropical: [
    [
      { semitone: 9, quality: 'min7' },
      { semitone: 5, quality: 'maj7' },
      { semitone: 0, quality: 'add9' },
      { semitone: 7, quality: 'sus2' },
    ],
    [
      { semitone: 5, quality: 'maj9' },
      { semitone: 7, quality: 'add9' },
      { semitone: 9, quality: 'min7' },
      { semitone: 0, quality: 'maj7' },
    ],
    [
      { semitone: 0, quality: 'add9' },
      { semitone: 7, quality: 'sus2' },
      { semitone: 9, quality: 'min7' },
      { semitone: 5, quality: 'maj9' },
    ],
  ],
  indie: [
    // Deep emotional RÜFÜS DU SOL minor progressions (relative to natural minor root)
    [
      { semitone: 0, quality: 'min9' },
      { semitone: 8, quality: 'maj7' },
      { semitone: 3, quality: 'add9' },
      { semitone: 10, quality: 'sus2' },
    ],
    [
      { semitone: 0, quality: 'min9' },
      { semitone: 5, quality: 'min7' },
      { semitone: 8, quality: 'maj9' },
      { semitone: 10, quality: 'sus2' },
    ],
    [
      { semitone: 8, quality: 'maj9' },
      { semitone: 10, quality: 'sus2' },
      { semitone: 0, quality: 'min9' },
      { semitone: 3, quality: 'maj7' },
    ],
  ],
  stutter: [
    // Anthemic, nostalgic ODESZA major/minor progressions
    [
      { semitone: 5, quality: 'maj9' },
      { semitone: 0, quality: 'add9' },
      { semitone: 9, quality: 'min9' },
      { semitone: 7, quality: 'sus2' },
    ],
    [
      { semitone: 9, quality: 'min9' },
      { semitone: 5, quality: 'maj9' },
      { semitone: 0, quality: 'add9' },
      { semitone: 7, quality: 'add9' },
    ],
    [
      { semitone: 5, quality: 'maj7' },
      { semitone: 9, quality: 'min9' },
      { semitone: 7, quality: 'sus2' },
      { semitone: 0, quality: 'maj9' },
    ],
  ],
  synthwave: [
    // Iconic 80s neon night-drive progressions (natural minor)
    [
      { semitone: 0, quality: 'min7' },
      { semitone: 8, quality: 'maj7' },
      { semitone: 3, quality: 'add9' },
      { semitone: 10, quality: 'sus2' },
    ],
    [
      { semitone: 0, quality: 'min9' },
      { semitone: 10, quality: 'add9' },
      { semitone: 8, quality: 'maj7' },
      { semitone: 7, quality: 'sus2' },
    ],
    [
      { semitone: 8, quality: 'maj7' },
      { semitone: 10, quality: 'sus2' },
      { semitone: 0, quality: 'min9' },
      { semitone: 0, quality: 'min7' },
    ],
  ],
  ambient: [
    // Floating Lydian & suspended cosmic harmonies
    [
      { semitone: 0, quality: 'lyd' },
      { semitone: 2, quality: 'add9' },
      { semitone: 9, quality: 'min9' },
      { semitone: 7, quality: 'sus2' },
    ],
    [
      { semitone: 5, quality: 'maj9' },
      { semitone: 0, quality: 'maj9' },
      { semitone: 2, quality: 'sus2' },
      { semitone: 9, quality: 'min9' },
    ],
  ],
};

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const LYDIAN_SCALE = [0, 2, 4, 6, 7, 9, 11];

const GENRE_KEYS: Record<GenreId, number[]> = {
  lofi: [0, 2, 5, 7, 9, 10],      // C, D, F, G, A, Bb
  tropical: [0, 2, 5, 7, 9],      // C, D, F, G, A
  indie: [2, 4, 5, 7, 9, 11],     // Dm, Em, Fm, Gm, Am, Bm
  stutter: [0, 3, 5, 7, 8, 10],   // C, Eb, F, G, Ab, Bb
  synthwave: [0, 2, 4, 5, 7, 9],  // Cm, Dm, Em, Fm, Gm, Am
  ambient: [0, 2, 5, 7, 9, 10],
};

/**
 * Smoothly voice-lead chord notes into the warm mid-register (MIDI 55..74)
 * so transitions feel lush and played by human hands rather than jumping blocks.
 */
function voiceLead(rootKey: number, spec: DegreeSpec, prevCenter: number): number[] {
  const basePitchClass = (rootKey + spec.semitone) % 12;
  const intervals = CHORD_INTERVALS[spec.quality];
  const notes: number[] = [];

  for (const iv of intervals) {
    let midi = 48 + ((basePitchClass + iv) % 12);
    // Shift octave to land smoothly near prevCenter
    while (midi < prevCenter - 7) midi += 12;
    while (midi > prevCenter + 9) midi -= 12;
    notes.push(midi);
  }

  // Deduplicate & sort ascending
  return Array.from(new Set(notes)).sort((a, b) => a - b);
}

export function buildProgression(genre: GenreId, rng: SeededRng): Progression {
  const rootKey = rng.pick(GENRE_KEYS[genre]);
  const pattern = rng.pick(GENRE_PROGRESSIONS[genre]);

  const isMinor = genre === 'indie' || genre === 'synthwave';
  const scaleNotes = genre === 'ambient' ? LYDIAN_SCALE : isMinor ? MINOR_SCALE : MAJOR_SCALE;

  let center = 63; // Eb4 warm sweet spot
  const chords: ChordStep[] = pattern.map((spec) => {
    const absRoot = (rootKey + spec.semitone) % 12;
    // Keep bass in warm sub/low register (MIDI 36..47)
    const rootMidi = 36 + absRoot;
    const voicing = voiceLead(rootKey, spec, center);
    center = voicing.reduce((s, n) => s + n, 0) / voicing.length;

    const chordTones = CHORD_INTERVALS[spec.quality].map((iv) => 60 + ((absRoot + iv) % 12));
    const label = `${NOTE_NAMES[absRoot]}${QUALITY_LABELS[spec.quality]}`;

    return { rootMidi, voicing, chordTones, label };
  });

  const barsPerChord = genre === 'ambient' ? 2 : genre === 'indie' ? 2 : 1;
  const swing =
    genre === 'lofi'
      ? 0.085
      : genre === 'stutter'
        ? 0.035
        : genre === 'tropical'
          ? 0.02
          : 0;

  return { rootKey, scaleNotes, chords, barsPerChord, swing };
}

/**
 * Quantizes any target MIDI note to the nearest note in the active scale.
 */
export function quantizeToScale(midi: number, rootKey: number, scaleNotes: number[]): number {
  const rel = ((midi - rootKey) % 12 + 12) % 12;
  let best = scaleNotes[0];
  let bestDist = 99;
  for (const s of scaleNotes) {
    const d = Math.min(Math.abs(s - rel), 12 - Math.abs(s - rel));
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  const octaveBase = Math.floor((midi - rootKey) / 12) * 12 + rootKey;
  return octaveBase + best;
}
