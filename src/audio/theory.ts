import type { GenreId } from '../state';
import { SeededRng } from './prng';
import { JAZZ_KEYS, jazzProgression } from './stations/jazzChart'; // jazz

const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToName(midi: number): string {
  return NOTE_NAMES[((midi % 12) + 12) % 12];
}

export type ChordQuality =
  | 'maj' | 'maj7' | 'maj9' | 'six9' | 'add9' | 'lyd'
  | 'sus2' | 'sus4' | 'sus7' | 'open5' | 'quartal' | 'maj7no3'
  | 'dom7' | 'dom9' | 'dom13' | 'dom7b9'
  | 'min' | 'min7' | 'min9' | 'min11' | 'madd9' | 'min6' | 'm7b5' | 'dim7'
  | 'mMaj7'; // downtempo

const CHORD_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  maj7: [0, 4, 7, 11],
  maj9: [0, 4, 7, 11, 14],
  six9: [0, 4, 7, 9, 14],
  add9: [0, 4, 7, 14],
  lyd: [0, 4, 7, 11, 18],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  sus7: [0, 5, 7, 10, 14],
  open5: [0, 7, 12],
  maj7no3: [0, 7, 11], // v6 Space Ambient: a major seventh with no third, cold and open
  quartal: [0, 5, 10, 15],
  dom7: [0, 4, 7, 10],
  dom9: [0, 4, 7, 10, 14],
  dom13: [0, 4, 10, 14, 21],
  dom7b9: [0, 4, 7, 10, 13],
  min: [0, 3, 7],
  min7: [0, 3, 7, 10],
  min9: [0, 3, 7, 10, 14],
  min11: [0, 3, 7, 10, 14, 17],
  madd9: [0, 3, 7, 14],
  min6: [0, 3, 7, 9],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  mMaj7: [0, 3, 7, 11], // downtempo
};

const QUALITY_LABELS: Record<ChordQuality, string> = {
  maj: '', maj7: 'maj7', maj9: 'maj9', six9: '6/9', add9: 'add9', lyd: 'maj7♯11',
  sus2: 'sus2', sus4: 'sus4', sus7: '9sus', open5: '5', quartal: 'sus4(7)', maj7no3: 'maj7(no3)',
  dom7: '7', dom9: '9', dom13: '13', dom7b9: '7♭9',
  min: 'm', min7: 'm7', min9: 'm9', min11: 'm11', madd9: 'm(add9)', min6: 'm6', m7b5: 'm7♭5', dim7: '°7',
  mMaj7: 'm(maj7)', // downtempo
};

export interface ChordStep {
  rootMidi: number;       // bass register root (MIDI 33..45)
  rootPc: number;         // pitch class 0..11
  voicing: number[];      // voice-led mid-register notes (MIDI ~52..76), ascending
  pcs: number[];          // chord pitch classes
  minor: boolean;
  label: string;
  /** The chord's quality name (theory.ts ChordQuality, or Café Jazz's JazzQuality), for audits and station voices. */
  quality?: string;
  /** A second chord on beats 3-4 of the bar (only Café Jazz charts have them). */ // jazz
  half?: ChordStep; // jazz
}

export interface Progression {
  rootKey: number;        // 0..11
  scale: number[];        // scale intervals from rootKey
  chords: ChordStep[];
  barsPerChord: number;
}

/** A chord for the bar, or two (the second from the middle of the bar on: ChordStep.half). */
type Deg = [semitone: number, quality: ChordQuality] | [semitone: number, quality: ChordQuality, semitone2: number, quality2: ChordQuality];
type Bank = Deg[][];

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  majPent: [0, 2, 4, 7, 9],
  minPent: [0, 3, 5, 7, 10],
  hirajoshi: [0, 2, 3, 7, 8],
  yo: [0, 2, 5, 7, 9],
  phrygian: [0, 1, 3, 5, 7, 8, 10], // v6: Desert Acoustic
  hijaz: [0, 1, 4, 5, 7, 8, 10], // v6: Desert Acoustic's bank B (Phrygian dominant: the raised third)
} as const;

export type ScaleId = keyof typeof SCALES;

interface HarmonySpec {
  scale: ScaleId;
  /** Scale used for melodies when it should be simpler than the harmony (e.g. pentatonic over jazz changes). */
  melodyScale?: ScaleId;
  keys: number[];
  barsPerChord: number;
  A: Bank;
  B: Bank;
  /** Extra bank-B progressions in their own scale (v6 Space Ambient's austere Phrygian set), drawn from with B. */
  /** `lead`: the melody also plays in that scale over those progressions (Desert's Hijaz, Space Ambient's Phrygian). */
  austereB?: { scale: ScaleId; patterns: Bank; lead?: boolean };
  /** Station-built chart that replaces the banks (see stations/jazzChart.ts). */ // jazz
  chart?: (rootKey: number, bank: 'A' | 'B', tune: { seed: string; index: number }) => Progression; // jazz
}

/**
 * Two progression banks per station: A carries the verse/groove sections,
 * B is the contrasting bank used for the second groove and the final peak,
 * so a chapter has real harmonic movement instead of one 4-bar loop.
 */
const HARMONY: Record<GenreId, HarmonySpec> = {
  lofi: {
    scale: 'major', melodyScale: 'majPent', keys: [0, 2, 3, 5, 7, 8, 10], barsPerChord: 1,
    A: [
      [[2, 'min9'], [7, 'dom13'], [0, 'maj9'], [9, 'min7']],
      [[5, 'maj9'], [4, 'min7'], [2, 'min9'], [7, 'dom9']],
      [[0, 'maj9'], [9, 'min9'], [2, 'min11'], [7, 'dom7b9']],
      [[5, 'maj7'], [7, 'dom9'], [4, 'min7'], [9, 'min9']],
      [[9, 'min9'], [2, 'dom9'], [9, 'min9'], [2, 'dom9']],
      // Two-chord vamps and two-bar holds (V4-25).
      [[2, 'min9'], [7, 'dom13'], [2, 'min9'], [7, 'dom13']],
      [[0, 'maj9'], [0, 'maj9'], [9, 'min9'], [9, 'min9']],
      [[5, 'maj9'], [5, 'maj9'], [4, 'min7'], [9, 'min9']],
    ],
    B: [
      [[9, 'min9'], [2, 'min9'], [7, 'dom13'], [0, 'six9']],
      [[2, 'min11'], [2, 'min11'], [7, 'dom9'], [7, 'dom9']],
      [[0, 'maj9'], [5, 'maj9'], [0, 'maj9'], [5, 'maj9']],
      [[5, 'maj9'], [5, 'min6'], [0, 'maj9'], [9, 'dom7b9']],
      [[2, 'min9'], [7, 'dom13'], [0, 'maj9'], [0, 'six9']],
      [[2, 'min11'], [7, 'sus7'], [0, 'maj9'], [5, 'lyd']],
    ],
  },
  tropical: {
    // Sunny and plain (V4-05): triads first, add9 and sus4 for colour, a seventh now and then (about 5 %).
    // Every progression is eight bars, a four-bar idea and its answer, so a phrase is eight bars in both banks.
    scale: 'major', melodyScale: 'majPent', keys: [0, 2, 4, 5, 7, 9, 10], barsPerChord: 1,
    A: [
      [[9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj'], [0, 'add9'], [7, 'sus4']],
      [[0, 'add9'], [7, 'maj'], [9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj'], [9, 'min7'], [5, 'add9']],
      [[5, 'maj'], [0, 'add9'], [7, 'maj'], [9, 'min'], [5, 'maj7'], [0, 'maj'], [7, 'sus4'], [7, 'maj']],
      [[0, 'maj'], [9, 'min'], [5, 'add9'], [7, 'maj'], [0, 'maj'], [9, 'min7'], [5, 'maj'], [7, 'sus4']],
      [[9, 'min'], [7, 'maj'], [5, 'maj'], [7, 'maj'], [9, 'min'], [7, 'maj'], [5, 'add9'], [7, 'sus4']],
      [[0, 'add9'], [4, 'min'], [5, 'maj'], [0, 'maj'], [9, 'min'], [7, 'maj'], [5, 'maj'], [5, 'add9']],
      [[5, 'add9'], [7, 'maj'], [0, 'maj'], [9, 'min'], [5, 'maj'], [7, 'sus4'], [0, 'add9'], [0, 'maj']],
      [[0, 'maj'], [7, 'maj'], [5, 'maj'], [5, 'add9'], [9, 'min'], [7, 'maj'], [5, 'maj'], [7, 'sus4']],
    ],
    B: [
      [[9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj'], [2, 'min'], [5, 'maj'], [0, 'add9'], [7, 'sus4']],
      [[5, 'maj'], [9, 'min'], [7, 'maj'], [7, 'sus4'], [5, 'add9'], [9, 'min'], [0, 'maj'], [7, 'maj']],
      [[2, 'min7'], [5, 'maj'], [0, 'add9'], [7, 'maj'], [2, 'min'], [5, 'maj'], [0, 'maj'], [7, 'sus4']],
      [[9, 'min'], [4, 'min'], [5, 'maj'], [0, 'maj'], [9, 'min7'], [4, 'min'], [5, 'add9'], [7, 'sus4']],
      [[5, 'maj'], [0, 'maj'], [10, 'maj'], [5, 'maj'], [5, 'maj'], [0, 'add9'], [7, 'sus4'], [7, 'maj']],
      [[0, 'add9'], [7, 'maj'], [9, 'min'], [4, 'min'], [5, 'maj'], [0, 'maj'], [5, 'maj'], [7, 'sus4']],
    ],
  },
  indie: {
    scale: 'minor', keys: [2, 4, 5, 7, 9, 11, 0], barsPerChord: 2,
    A: [
      [[0, 'min9'], [8, 'maj7'], [3, 'add9'], [10, 'sus2']],
      [[0, 'madd9'], [5, 'min7'], [8, 'maj9'], [10, 'add9']],
      [[8, 'maj9'], [10, 'sus2'], [0, 'min9'], [0, 'min7']],
      [[0, 'min9'], [7, 'min7'], [8, 'maj9'], [5, 'min9']],
    ],
    B: [
      [[5, 'min9'], [0, 'min7'], [8, 'maj7'], [7, 'min7']],
      [[3, 'maj9'], [10, 'add9'], [5, 'min9'], [8, 'maj7']],
      [[0, 'min11'], [3, 'maj9'], [10, 'sus2'], [8, 'maj7']],
    ],
  },
  stutter: {
    // Bright, emotional major-key loops with sevenths and ninths; two bars per chord at half-time
    // tempo. Includes the IV-V-iii-vi climb and a borrowed minor iv for the bittersweet turn.
    scale: 'major', melodyScale: 'majPent', keys: [0, 1, 3, 5, 7, 8, 10], barsPerChord: 2,
    A: [
      [[5, 'maj9'], [7, 'add9'], [4, 'min7'], [9, 'min9']],
      [[9, 'min9'], [5, 'maj9'], [0, 'add9'], [7, 'sus4']],
      [[0, 'add9'], [7, 'add9'], [9, 'min9'], [5, 'maj7']],
      [[5, 'maj9'], [0, 'add9'], [9, 'min9'], [7, 'sus4']],
    ],
    B: [
      [[2, 'min9'], [5, 'maj9'], [9, 'min7'], [7, 'add9']],
      [[5, 'maj7'], [7, 'dom9'], [4, 'min7'], [9, 'madd9']],
      [[5, 'maj9'], [5, 'min6'], [0, 'add9'], [7, 'sus4']],
    ],
  },
  synthwave: {
    scale: 'minor', keys: [0, 2, 4, 5, 7, 9], barsPerChord: 1,
    A: [
      [[0, 'min'], [8, 'maj'], [3, 'maj'], [10, 'maj']],
      [[0, 'min7'], [10, 'add9'], [8, 'maj7'], [7, 'min']],
      [[8, 'maj7'], [10, 'maj'], [0, 'min9'], [0, 'min']],
      // i–iv(sus)–bVI–bVII: the open sus2 on iv lifts without a third clashing with the minor-scale melody.
      [[0, 'madd9'], [5, 'sus2'], [8, 'maj7'], [10, 'sus4']],
      [[0, 'min'], [3, 'add9'], [10, 'maj'], [8, 'maj7']],
    ],
    B: [
      [[5, 'min7'], [8, 'maj'], [10, 'sus4'], [10, 'maj']],
      [[3, 'maj7'], [10, 'maj'], [5, 'min7'], [0, 'min']],
      // bVI–bVII–i rise, then the minor v to pull back home.
      [[8, 'maj7'], [10, 'add9'], [0, 'min9'], [7, 'min7']],
    ],
  },
  ambient: {
    // Modal and static: a Dorian shuttle (i <-> IV, the major IV carrying the raised sixth)
    // in bank A, and a Lydian float on the relative bIII (bIII maj7#11 <-> IV, the Lydian
    // I <-> II) in bank B. Ten bars a chord (V4-24): at the default 64 BPM a move every 37 s,
    // and never under 30 s below 80 BPM. No dominant, no cadence.
    scale: 'dorian', keys: [2, 4, 5, 7, 9, 0], barsPerChord: 4,
    A: [
      [[0, 'min9'], [5, 'six9']],
      [[0, 'min11'], [10, 'add9']],
      [[0, 'quartal'], [5, 'add9']],
      [[0, 'min11'], [5, 'six9']],
      [[0, 'min9'], [2, 'min7']],
    ],
    B: [
      [[3, 'lyd'], [5, 'six9']],
      [[3, 'maj9'], [0, 'min11']],
      [[10, 'add9'], [3, 'lyd']],
      [[5, 'add9'], [3, 'maj9']],
    ],
    // v6 (owner, Dec 2026): the runbook's austere, bittersweet palette joins bank B, in Phrygian: i(add9) to
    // a thirdless bVI maj7, the Phrygian bII maj7#11 settling on a bare fifth, vsus4 to the bare fifth, and
    // bVI to bII. This changes the chords of existing Space Ambient cable codes, by the owner's choice.
    austereB: {
      scale: 'phrygian',
      lead: true,
      patterns: [
        [[0, 'madd9'], [8, 'maj7no3']],
        [[1, 'lyd'], [0, 'open5']],
        [[7, 'sus4'], [0, 'open5']],
        [[8, 'maj7no3'], [1, 'lyd']],
      ],
    },
  },
  piano: {
    // Diatonic and unhurried: I, vi, IV and V coloured with added ninths and suspensions,
    // plus the plagal and deceptive turns that keep a quiet piece from ever quite resolving.
    // Two bars a chord, and a chord held twice is a four-bar hold (V4-26); neighbours share notes.
    scale: 'major', keys: [0, 2, 3, 5, 7, 8, 10], barsPerChord: 2,
    A: [
      [[0, 'add9'], [9, 'min7'], [5, 'maj7'], [7, 'sus4']],
      [[9, 'madd9'], [5, 'maj9'], [0, 'add9'], [4, 'min7']],
      [[5, 'maj7'], [0, 'maj'], [2, 'min7'], [7, 'add9']],
      [[0, 'maj7'], [4, 'min7'], [9, 'madd9'], [5, 'six9']],
      [[5, 'add9'], [0, 'sus2'], [7, 'sus4'], [9, 'min7']],
      [[0, 'add9'], [0, 'add9'], [5, 'maj9'], [5, 'maj9']],
      [[9, 'min7'], [9, 'min7'], [5, 'maj7'], [7, 'sus4']],
    ],
    B: [
      [[2, 'min9'], [7, 'sus4'], [4, 'min7'], [9, 'min7']],
      [[5, 'add9'], [7, 'add9'], [9, 'min7'], [0, 'maj9']],
      [[9, 'min7'], [7, 'sus2'], [5, 'maj7'], [5, 'min6']],
      [[5, 'maj9'], [5, 'maj9'], [0, 'add9'], [7, 'sus4']],
    ],
  },
  bossa: {
    // A bar is two bars of the cut-time feel. A single chord holds both; a pair is a ii-V (or a
    // tritone slide), one feel bar each (ChordStep.half). Major-key jazz harmony with the genre's
    // chromatic habits: I-VI7-ii-V turnarounds, the IV to minor iv drop, passing diminished chords,
    // a tritone-substitute dominant sliding down by semitone, and a backdoor bVII9. The A sections
    // are eight bars, a statement and an answer with its own cadence; the bridges (bank B, the
    // breakdown and second groove) lean gently towards another key, the IV, the ii, the bIII or the
    // vi, and turn for home (V4-23).
    scale: 'major', keys: [0, 2, 5, 7, 9, 10], barsPerChord: 1,
    A: [
      [[0, 'maj9'], [2, 'dom9'], [2, 'min9', 1, 'dom9'], [0, 'maj9', 1, 'dom9'], [0, 'maj9'], [2, 'dom9'], [2, 'min9', 1, 'dom9'], [0, 'six9']],
      [[2, 'min9', 7, 'dom13'], [0, 'maj9'], [0, 'min9', 5, 'dom9'], [10, 'maj9'], [10, 'min9', 3, 'dom9'], [8, 'maj9'], [2, 'm7b5', 7, 'dom7b9'], [0, 'six9']],
      [[0, 'maj9'], [9, 'dom7b9'], [2, 'min9'], [7, 'dom13'], [4, 'min7', 9, 'dom7b9'], [2, 'min9', 7, 'dom13'], [0, 'maj9', 9, 'dom7b9'], [2, 'min9', 7, 'dom9']],
      [[5, 'maj9'], [5, 'min6'], [4, 'min7', 9, 'dom9'], [2, 'min9', 7, 'dom13'], [5, 'maj9'], [5, 'min6'], [4, 'min7', 3, 'dim7'], [2, 'min9', 7, 'dom7b9']],
      [[0, 'six9'], [1, 'dim7'], [2, 'min9'], [7, 'dom9'], [4, 'min7', 3, 'dim7'], [2, 'min9', 7, 'dom13'], [0, 'maj9'], [0, 'six9']],
      [[2, 'min9'], [1, 'dom9'], [0, 'maj9'], [9, 'dom7b9'], [2, 'min9', 1, 'dom9'], [0, 'maj9', 9, 'dom7b9'], [2, 'min9', 7, 'dom13'], [0, 'maj9']],
      [[0, 'maj9'], [0, 'maj9'], [5, 'min9', 10, 'dom9'], [0, 'maj9'], [4, 'm7b5', 9, 'dom7b9'], [2, 'min9'], [5, 'min6', 10, 'dom9'], [0, 'six9']],
    ],
    B: [
      [[7, 'min9', 0, 'dom9'], [5, 'maj9'], [5, 'min9', 10, 'dom9'], [3, 'maj9'], [2, 'm7b5', 7, 'dom7b9'], [0, 'maj9'], [4, 'm7b5', 9, 'dom7b9'], [2, 'min9', 7, 'dom13']],
      [[4, 'm7b5'], [9, 'dom7b9'], [2, 'min9'], [2, 'min9'], [7, 'min9', 0, 'dom9'], [5, 'maj9'], [5, 'min6'], [2, 'min9', 7, 'dom7b9']],
      [[10, 'min9', 3, 'dom9'], [8, 'maj9'], [8, 'min6'], [2, 'min9', 7, 'dom13'], [10, 'min9', 3, 'dom9'], [8, 'maj9'], [2, 'm7b5', 7, 'dom7b9'], [0, 'maj9']],
      [[11, 'm7b5', 4, 'dom7b9'], [9, 'min9'], [7, 'min9', 0, 'dom9'], [5, 'maj9'], [5, 'min6'], [4, 'min7', 9, 'dom7b9'], [2, 'min9'], [2, 'min9', 7, 'dom7b9']],
      [[5, 'maj9'], [4, 'min7'], [3, 'dim7'], [2, 'min9'], [5, 'min9', 10, 'dom9'], [4, 'min7', 9, 'dom7b9'], [2, 'min9', 1, 'dom9'], [0, 'maj9']],
      [[9, 'min9'], [2, 'dom9'], [7, 'min9', 0, 'dom9'], [5, 'maj9'], [5, 'min9', 10, 'dom9'], [3, 'maj9'], [2, 'min9', 7, 'dom13'], [2, 'min9', 7, 'dom7b9']],
    ],
  },
  dub: {
    scale: 'dorian', melodyScale: 'minPent', keys: [0, 2, 3, 5, 7, 9], barsPerChord: 8,
    // Two long chords a phrase. More of them (MUS-04), so a new chapter is seldom the one just heard: i to the
    // flat seven, to the flat three, to the minor five; in the second bank ii, the flat three to IV.
    A: [
      [[0, 'min9'], [0, 'min11']],
      [[0, 'min7'], [5, 'min9']],
      [[0, 'min11'], [10, 'maj9']],
      [[0, 'min9'], [3, 'maj9']],
      [[0, 'min7'], [7, 'min9']],
    ],
    B: [
      [[5, 'min9'], [0, 'min11']],
      [[10, 'maj9'], [0, 'min9']],
      [[3, 'maj9'], [5, 'min9']],
      [[2, 'min7'], [0, 'min9']],
      [[3, 'maj9'], [5, 'dom9']],
    ],
  },
  liquid: {
    scale: 'minor', melodyScale: 'minPent', keys: [0, 2, 4, 5, 7, 9], barsPerChord: 2,
    A: [
      [[0, 'min9'], [8, 'maj9'], [3, 'maj9'], [10, 'dom9']],
      [[8, 'maj9'], [10, 'add9'], [0, 'min11'], [7, 'min7']],
      [[5, 'min9'], [10, 'dom13'], [3, 'maj9'], [8, 'maj7']],
    ],
    B: [
      [[3, 'maj9'], [5, 'min9'], [0, 'min9'], [10, 'add9']],
      [[8, 'maj7'], [7, 'min7'], [5, 'min9'], [10, 'sus7']],
      // Five more (V4-27): the rising i-bVII-bVI-bVII, a iv-led lift, the relative-major glow,
      // the minor-plagal close and a Dorian IV.
      [[0, 'min9'], [10, 'add9'], [8, 'maj9'], [10, 'sus4']],
      [[5, 'min9'], [3, 'maj9'], [8, 'maj7'], [10, 'add9']],
      [[3, 'maj9'], [10, 'add9'], [8, 'maj9'], [7, 'min7']],
      [[8, 'maj9'], [5, 'min9'], [0, 'min9'], [0, 'min11']],
      [[0, 'min11'], [5, 'add9'], [3, 'maj9'], [10, 'dom9']],
    ],
  },
  garage: {
    scale: 'minor', melodyScale: 'minPent', keys: [1, 3, 4, 6, 8, 10, 11], barsPerChord: 2,
    A: [
      [[0, 'min9'], [8, 'maj7'], [5, 'min7'], [7, 'min7']],
      [[0, 'madd9'], [3, 'maj7'], [8, 'maj9'], [10, 'sus2']],
      [[0, 'min9'], [10, 'add9'], [8, 'maj7'], [7, 'min7']],
      [[5, 'min9'], [0, 'min9'], [8, 'maj9'], [10, 'sus4']],
    ],
    B: [
      [[8, 'maj9'], [10, 'add9'], [0, 'min9'], [0, 'min11']],
      [[5, 'min9'], [8, 'maj7'], [0, 'min7'], [10, 'sus4']],
      [[3, 'maj9'], [10, 'add9'], [5, 'min9'], [7, 'min7']],
      [[8, 'maj7'], [0, 'min9'], [3, 'maj7'], [10, 'sus2']],
    ],
  },
  zen: {
    // Hirajoshi is also the koto's standard tuning. Every chord stays inside it: open fifths and
    // sus shapes on the tonic and fifth, the tonic with its minor third and ninth, and the
    // flat-sixth major seventh (all five scale tones but one) as the one warm colour.
    scale: 'hirajoshi', keys: [0, 2, 4, 5, 7, 9], barsPerChord: 2,
    A: [
      [[0, 'open5'], [7, 'sus4'], [0, 'madd9'], [8, 'open5']],
      [[0, 'sus2'], [8, 'maj7'], [7, 'open5'], [0, 'open5']],
      [[0, 'open5'], [0, 'sus2'], [8, 'open5'], [7, 'sus4']],
    ],
    B: [
      [[8, 'maj7'], [7, 'sus4'], [0, 'madd9'], [0, 'sus2']],
      [[7, 'open5'], [8, 'maj7'], [0, 'sus2'], [0, 'open5']],
    ],
  },
  chiptune: {
    // Modal overworld harmony: Dorian minor with its bright major IV, the bVII and the relative-major bIII.
    // Triads and plain sevenths, since an arpeggio on one channel spells out every note it is given.
    scale: 'dorian', melodyScale: 'dorian', keys: [0, 2, 4, 5, 7, 9], barsPerChord: 1,
    A: [
      [[0, 'min'], [10, 'maj'], [5, 'maj'], [0, 'min']],
      [[0, 'min7'], [5, 'dom7'], [0, 'min7'], [5, 'maj']],
      [[0, 'madd9'], [3, 'maj7'], [10, 'maj'], [5, 'add9']],
      [[0, 'min'], [7, 'min7'], [10, 'maj'], [5, 'sus2']],
      // Heroic chapters: the mode's relative major (bVII as home), I-IV-V-I and I-vi-IV-V, all still diatonic.
      [[10, 'maj'], [3, 'maj'], [5, 'maj'], [10, 'maj']],
      [[10, 'add9'], [7, 'min7'], [3, 'maj'], [5, 'sus4']],
    ],
    B: [
      [[3, 'maj7'], [5, 'maj'], [10, 'add9'], [0, 'min']],
      [[5, 'maj'], [7, 'min7'], [3, 'maj'], [10, 'sus4']],
      [[10, 'maj'], [5, 'maj'], [3, 'add9'], [7, 'sus4']],
      [[2, 'min7'], [5, 'maj'], [10, 'maj'], [0, 'sus2']],
      [[3, 'maj'], [10, 'maj'], [5, 'maj'], [5, 'sus4']],
    ],
  },
  jazz: {
    // A whole tune per chapter, from stations/jazzChart.ts; the banks are only a fallback.
    scale: 'major', keys: JAZZ_KEYS, barsPerChord: 1,
    A: [[[2, 'min9'], [7, 'dom13'], [0, 'maj9'], [9, 'dom7b9']]],
    B: [[[2, 'min9'], [7, 'dom13'], [0, 'maj9'], [9, 'dom7b9']]],
    chart: jazzProgression,
  },
  downtempo: {
    // Minor-key suspense, two bars a chord, triads and plain sevenths only: the descending line
    // cliché (i, i(maj7), i7, i6), i-bVI-bVII, the phrygian flat-two, i-iv against the minor-major
    // seventh, the descending i-bVII-bVI-V and a harmonic-minor V7b9 turn home.
    scale: 'minor', melodyScale: 'minor', keys: [0, 2, 4, 5, 7, 9, 10], barsPerChord: 2,
    A: [
      [[0, 'min'], [0, 'mMaj7'], [0, 'min7'], [0, 'min6']],
      [[0, 'min'], [8, 'maj7'], [10, 'maj'], [0, 'mMaj7']],
      [[0, 'min'], [1, 'maj'], [0, 'min'], [1, 'maj7']],
      [[0, 'min'], [5, 'min'], [0, 'mMaj7'], [5, 'min6']],
    ],
    B: [
      [[8, 'maj7'], [7, 'dom7b9'], [0, 'min'], [0, 'mMaj7']],
      [[5, 'min'], [1, 'maj7'], [0, 'min'], [7, 'sus4']],
      [[0, 'min7'], [10, 'maj'], [8, 'maj'], [7, 'dom7']],
    ],
  },
  packout: { // packout
    // Open-string guitar keys, a chord a bar in eight-bar forms (V4-19): I, IV, V and vi with add9 // packout
    // and sus colours, and the borrowed chords that make leaving sound like leaving (the minor iv as // packout
    // iv6, the flat seven, the flat six). Several hold still over the tonic (I-Isus4, I-IV-I) so the // packout
    // guitar's pedal can ring under them. // packout
    scale: 'major', melodyScale: 'majPent', keys: [7, 2, 0, 9, 4], barsPerChord: 1, // packout
    A: [ // packout
      [[0, 'add9'], [5, 'add9'], [0, 'add9'], [7, 'sus4'], [9, 'min7'], [5, 'add9'], [0, 'sus2'], [7, 'sus4']], // packout
      [[0, 'maj'], [9, 'min7'], [5, 'add9'], [0, 'add9'], [0, 'maj'], [9, 'min7'], [5, 'min6'], [0, 'sus2']], // packout
      [[0, 'add9'], [10, 'maj'], [5, 'add9'], [0, 'add9'], [9, 'min7'], [5, 'maj7'], [7, 'sus4'], [7, 'maj']], // packout
      [[9, 'min7'], [5, 'maj7'], [0, 'add9'], [7, 'sus4'], [9, 'min7'], [5, 'maj7'], [2, 'min7'], [7, 'sus4']], // packout
      [[0, 'maj7'], [4, 'min7'], [5, 'add9'], [5, 'min6'], [0, 'maj7'], [4, 'min7'], [2, 'min7'], [7, 'sus4']], // packout
      [[0, 'add9'], [0, 'sus4'], [5, 'add9'], [5, 'maj7'], [0, 'add9'], [7, 'sus4'], [5, 'add9'], [0, 'add9']], // packout
      [[0, 'add9'], [7, 'maj'], [9, 'min7'], [4, 'min7'], [5, 'add9'], [0, 'add9'], [5, 'add9'], [7, 'sus4']], // packout
      [[0, 'maj'], [2, 'min7'], [5, 'add9'], [0, 'maj'], [0, 'maj'], [2, 'min7'], [5, 'min6'], [0, 'add9']], // packout
    ], // packout
    B: [ // packout
      [[5, 'add9'], [0, 'add9'], [7, 'maj'], [9, 'min7'], [5, 'add9'], [0, 'add9'], [2, 'min7'], [7, 'sus4']], // packout
      [[9, 'min7'], [7, 'sus4'], [5, 'maj7'], [5, 'min6'], [9, 'min7'], [7, 'sus4'], [5, 'maj7'], [0, 'add9']], // packout
      [[5, 'maj7'], [5, 'min6'], [0, 'add9'], [10, 'add9'], [5, 'maj7'], [5, 'min6'], [0, 'sus2'], [7, 'sus4']], // packout
      [[2, 'min7'], [5, 'add9'], [0, 'sus2'], [7, 'sus4'], [2, 'min7'], [5, 'add9'], [8, 'maj7'], [7, 'sus4']], // packout
      [[8, 'maj7'], [10, 'add9'], [0, 'add9'], [0, 'sus4'], [8, 'maj7'], [10, 'add9'], [5, 'min6'], [0, 'add9']], // packout
      [[4, 'min7'], [9, 'min7'], [5, 'add9'], [0, 'add9'], [2, 'min7'], [7, 'sus4'], [5, 'add9'], [5, 'min6']], // packout
    ], // packout
  }, // packout
  desert: { // v6
    // Phrygian on a pedal: i to the flat two and back, the flat seven as the way home; bank B leans on the
    // flat two, flat three and true Hijaz (Phrygian dominant) chapters so long sessions keep unfolding.
    scale: 'phrygian', melodyScale: 'phrygian', keys: [2, 4, 7, 9, 0], barsPerChord: 2,
    A: [
      [[0, 'min'], [1, 'maj'], [0, 'min'], [10, 'min']],
      [[0, 'min'], [0, 'min'], [1, 'maj'], [0, 'min']],
      [[0, 'min'], [10, 'min'], [8, 'maj'], [1, 'maj']],
      [[0, 'sus4'], [0, 'min'], [1, 'maj7'], [0, 'min']],
      [[0, 'min'], [1, 'maj7'], [10, 'min'], [0, 'min']],
      [[0, 'min'], [8, 'maj'], [10, 'min'], [1, 'maj']],
    ],
    B: [
      [[1, 'maj7'], [3, 'maj'], [1, 'maj'], [0, 'sus4']],
      [[8, 'maj'], [1, 'maj'], [10, 'min'], [0, 'sus4']],
      [[1, 'maj'], [0, 'min'], [3, 'maj'], [0, 'sus4']],
      [[3, 'maj'], [1, 'maj7'], [8, 'maj'], [0, 'sus4']],
    ],
    // True Hijaz (Phrygian dominant, the raised third): the tonic turns major and the lead & ney sing the major
    // third over it, against the flat two.
    austereB: {
      scale: 'hijaz',
      lead: true,
      patterns: [
        [[0, 'maj'], [1, 'maj'], [0, 'maj'], [10, 'min']],
        [[0, 'maj'], [5, 'min'], [1, 'maj'], [0, 'maj']],
        [[5, 'min'], [1, 'maj'], [0, 'sus4'], [0, 'maj']],
        [[0, 'maj'], [1, 'maj'], [5, 'min'], [0, 'maj']],
      ],
    },
  },
};

/**
 * Zen Garden's Spa Calm: the major pentatonic, with no semitone anywhere in the melody, over warm added-note
 * chords that never pull hard towards each other.
 */
const SPA_HARMONY: HarmonySpec = {
  scale: 'majPent', keys: [0, 2, 3, 5, 7], barsPerChord: 2,
  A: [
    [[0, 'add9'], [9, 'min7'], [0, 'add9'], [7, 'sus2']],
    [[0, 'add9'], [5, 'maj9'], [0, 'add9'], [5, 'maj9']],
    [[9, 'min7'], [5, 'maj9'], [0, 'add9'], [7, 'sus4']],
  ],
  B: [
    [[5, 'maj9'], [0, 'add9'], [2, 'min9'], [0, 'add9']],
    [[9, 'min7'], [0, 'add9'], [5, 'maj9'], [0, 'add9']],
  ],
};

export function harmonyFor(genre: GenreId, spa = false): HarmonySpec {
  return spa ? SPA_HARMONY : HARMONY[genre];
}

/** Voice-lead chord notes near the previous voicing's centre so changes glide instead of jumping. */
function voiceLead(pcRoot: number, quality: ChordQuality, prevCenter: number): number[] {
  const notes: number[] = [];
  for (const iv of CHORD_INTERVALS[quality]) {
    let midi = 48 + ((pcRoot + iv) % 12);
    while (midi < prevCenter - 7) midi += 12;
    while (midi > prevCenter + 8) midi -= 12;
    notes.push(midi);
  }
  return Array.from(new Set(notes)).sort((a, b) => a - b);
}

export function buildProgression(genre: GenreId, rootKey: number, bank: 'A' | 'B', rng: SeededRng, tune?: { seed: string; index: number }, spa = false): Progression {
  const h = harmonyFor(genre, spa);
  if (h.chart && tune) return h.chart(rootKey, bank, tune); // jazz
  const pool = bank === 'B' && h.austereB ? [...h.B, ...h.austereB.patterns] : h[bank];
  const pattern = rng.pick(pool);
  const scale = bank === 'B' && h.austereB && h.austereB.patterns.includes(pattern) ? h.austereB.scale : h.scale;
  let center = 62;
  const step = (semi: number, quality: ChordQuality): ChordStep => {
    const rootPc = (rootKey + semi) % 12;
    // Bass root in A1..A2: low enough to feel like bass, high enough that its
    // second harmonic survives 13" laptop speakers.
    let rootMidi = 36 + rootPc;
    if (rootMidi > 45) rootMidi -= 12;
    const voicing = voiceLead(rootPc, quality, center);
    center = voicing.reduce((s, n) => s + n, 0) / voicing.length;
    center = Math.max(57, Math.min(67, center));
    const pcs = Array.from(new Set(CHORD_INTERVALS[quality].map((iv) => (rootPc + iv) % 12)));
    return {
      rootMidi,
      rootPc,
      voicing,
      pcs,
      minor: CHORD_INTERVALS[quality][1] === 3,
      label: `${NOTE_NAMES[rootPc]}${QUALITY_LABELS[quality]}`,
      quality,
    };
  };
  const chords: ChordStep[] = pattern.map((d) => {
    const first = step(d[0], d[1]);
    if (d.length === 4) first.half = step(d[2], d[3]);
    return first;
  });
  return { rootKey, scale: [...SCALES[scale]], chords, barsPerChord: h.barsPerChord };
}

/** Related keys for chapter-to-chapter modulation: fourth, fifth, relative, whole step. */
const KEY_MOVES = [5, 7, 7, 5, 3, 9, 2, 10];

export function relatedKey(key: number, rng: SeededRng): number {
  const move = rng.pick(KEY_MOVES);
  return (key + move) % 12;
}

/**
 * A related key that is one of `keys` (PCS Packout's open-string guitar keys, MUS-04): the move picked as
 * relatedKey picks it, or the next move in the list that lands on one of them; no move at all if none does.
 */
export function relatedKeyIn(key: number, rng: SeededRng, keys: readonly number[]): number {
  const at = KEY_MOVES.indexOf(rng.pick(KEY_MOVES));
  for (let i = 0; i < KEY_MOVES.length; i++) {
    const k = (key + KEY_MOVES[(at + i) % KEY_MOVES.length]) % 12;
    if (keys.includes(k)) return k;
  }
  return key;
}

/** Ascending list of MIDI notes of the scale between lo and hi (inclusive). */
export function scaleLadder(rootKey: number, scale: readonly number[], lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) {
    const rel = (((m - rootKey) % 12) + 12) % 12;
    if (scale.includes(rel)) out.push(m);
  }
  return out;
}

/** Index of the ladder note nearest to `target` that belongs to the chord (falls back to nearest scale note). */
export function nearestChordIndex(ladder: number[], pcs: number[], target: number): number {
  let best = 0;
  let bestD = 1e9;
  for (let i = 0; i < ladder.length; i++) {
    const isChord = pcs.includes(((ladder[i] % 12) + 12) % 12);
    const d = Math.abs(ladder[i] - target) + (isChord ? 0 : 2.6);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Fold a MIDI note into [lo, hi] by octaves. */
export function foldInto(midi: number, lo: number, hi: number): number {
  let m = midi;
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

/** An open, cold voicing of a chord: root, fifth, ninth and the third an octave up, anchored at its lowest note. */
export function openVoicing(chord: { rootMidi: number; voicing: number[]; pcs: number[] }): number[] {
  const lo = Math.min(...chord.voicing);
  const rpc = ((chord.rootMidi % 12) + 12) % 12;
  const r = lo - ((((lo - rpc) % 12) + 12) % 12);
  const has = (iv: number): boolean => chord.pcs.includes((rpc + iv) % 12);
  const third = has(3) ? 3 : has(4) ? 4 : has(2) ? 2 : 5;
  return [r, r + 7, r + 14, r + 12 + third];
}

/**
 * Space Ambient's lead phrasing: is this bar of a section a rest? Statements of two to four bars, rests
 * of two to six, from a hash of the code and the section's start. No RNG draws, so every code keeps its notes.
 */
export function signalRest(barInSection: number, sectionStart: number, seed: string): boolean {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  const r = (k: number): number => { const x = Math.sin((h % 7919 + sectionStart * 31 + k * 17) * 12.9898) * 43758.5453; return x - Math.floor(x); };
  let pos = 0;
  for (let k = 0; k < 64; k++) {
    const play = 2 + Math.floor(r(k * 2) * 3);
    const rest = 2 + Math.floor(r(k * 2 + 1) * 5);
    if (barInSection < pos + play) return false;
    if (barInSection < pos + play + rest) return true;
    pos += play + rest;
  }
  return false;
}
