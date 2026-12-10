import { ShuffleBag } from './audio/prng';
import type { GenreId } from './state';

/**
 * The whisper line above the dock. v1 had six static lines chosen once per
 * page load, so by day two the joke was wallpaper. v2 keeps a large deck,
 * never repeats a line until the deck is exhausted, and lets the line react to
 * the station, the local time, the sprint timer and where the music is in its
 * arc (a build "raises tensions, constructively"; a peak "issues a joint
 * communiqué").
 *
 * House style: dry, affectionate, insider-but-readable. One line, no emoji,
 * nothing that punches at a country, a person or anyone's security posture.
 */

const GENERAL: readonly string[] = [
  // The classics of the genre
  'Full diplomatic immunity from ads, buffering and autoplay.',
  '0 KB/s streamed. Post management has no objection.',
  'Transmitting from browser memory. No satellite hop required.',
  'No subscriptions. No cookies. Tea, however, is encouraged.',
  'The Embassy regrets it cannot stream. It can only synthesize.',
  'This message contains no classified information. Only chords.',

  // Communiqué-speak
  'A frank and candid exchange between kick and snare.',
  'Talks proceeded in a warm and cordial atmosphere. Reverb: hall.',
  'Both delegations agreed to keep the groove going.',
  'A joint communiqué will follow the next drop.',
  'Summit conclusions, adopted by consensus: carry on.',
  'We have nothing to announce at this time. Except this chord.',
  'If asked: “We do not comment on ongoing concentrations.”',
  'Readout: the Minister of Treble met the Secretary of Bass. It went well.',
  'Deliverable for this meeting: you, uninterrupted.',
  'On background: this is a very good loop.',
  'Off the record, we are all just oscillators.',
  'Ratified without reservations.',

  // The diplomatic lexicon
  'The Embassy of Focus presents its compliments to your inbox, and declines.',
  'Persona non grata: notifications.',
  'Agrément granted to this bassline.',
  'Chargé d’affaires a.i. of your attention span.',
  'The démarche has been delivered. To your to-do list.',
  'Constructive ambiguity, resolved to the tonic.',
  'Shuttle diplomacy between your left ear and your right.',
  'Détente between you and the blank page.',
  'Good offices, offered by the rhythm section.',
  'Proximity talks between you and the deadline.',
  'Ceasefire holding between tasks and distractions.',
  'Status quo ante: before you opened your email.',
  'Modus vivendi: you work, it plays.',
  'Ad referendum: pending your approval, the beat continues.',
  'Track II diplomacy: the B-section.',
  'Non-paper. Non-stop.',
  'Quiet diplomacy. Reasonable volume.',
  'Soft power. Softer synths.',
  'Strategic patience, at exactly this tempo.',
  'Peace through superior chord voicings.',
  'Open skies. Closed tabs.',
  'Sanctions imposed on the “reply all” button.',
  'Multilateral by design: thirteen stations, one consensus.',

  // Vienna Convention
  'Article 22: the premises of your concentration shall be inviolable.',
  'Vienna Convention on Diplomatic Relaxations, now in force.',
  'Article 27: free communication between kick and bass shall be permitted.',
  'The pouch is sealed. So is your calendar.',

  // Protocol
  'Protocol dictates that the bass enters first.',
  'Order of precedence: sub, kick, everyone else.',
  'Dress code: headphones. Black tie optional.',
  'RSVP: regrets only, and only to meetings.',
  'Seating chart: you, next to productivity. It was a hard-fought placement.',
  'A tea break is a core diplomatic function.',

  // Cable culture
  'Drafted: you. Cleared: the drummer. Approved: the bass.',
  'Clearance chain: kick, snare, hi-hat, front office.',
  'This groove has been cleared by all relevant bureaus.',
  'Reftel: your last productive hour. Septel: this one.',
  'Precedence: IMMEDIATE. Vibes: ROUTINE.',
  'Action: you. Info: everyone else.',
  'NODIS — No Distractions.',
  'LIMDIS — Limited Distractions.',
  'Handling caveat: Sensitive But Unbothered.',
  'ALDAC: all diplomatic and consular posts are advised to keep going.',
  'Talking points: 1. Focus. 2. See point 1.',
  'Cable drafted in one sitting. It could happen.',
  'Track changes accepted: all of them. It is only a key change.',
  'Line clearance complete. The line was a bassline.',
  'This tempo has been deconflicted with your deadline.',
  'The front office is aware. The front office approves.',
  'The seventh floor wants it by close of business. You have got this.',

  // Life at post
  'Country clearance approved. Destination: flow state.',
  'TDY to deep work. Per diem: one chord progression.',
  'Hardship differential: 25% for working without music.',
  'Pack out your distractions. HHE arrives in eight to twelve weeks.',
  'Consumables shipment: 2,000 pounds of ninth chords.',
  'Bid list, ranked: 1. Here. 2. Here. 3. Also here.',
  'EER bullet: “Sustained exemplary focus under conditions of extreme inbox.”',
  'The motor pool runs on time. So does this hi-hat.',
  'The consular window is closed. The listening window is open.',
  'GSO work order: more cowbell. Status: pending funding.',
  'The housing board approved this reverb. It is within space standards.',
  'The duty officer is on call. Tonight it is the bassist.',
  'Post One reports all quiet on the bandwidth front.',
  'Home leave for your working memory.',
  'R&R point: wherever these headphones are.',
  'Language-designated position: fluent in ninth chords, 3/3.',
  'Management notice: quiet hours are in effect. Musically.',
  'Courier run in progress. The pouch contains only vibes.',
  'Wheels up when the timer says so.',
  'Control officer for this visit: you.',
  'Unaccompanied tour? Not with this rhythm section.',
  'Welcome cable for your new assignment: this paragraph.',
  'The residence has excellent acoustics tonight.',

  // Titles
  'Deputy Assistant Secretary for Groove Affairs.',
  'Acting Under Secretary for Low Frequencies.',
  'Special Envoy to the Next Paragraph.',
  'Ambassador-at-Large for Getting It Done.',
];

const BY_GENRE: Record<GenreId, readonly string[]> = {
  lofi: [
    'Rain on the Chancery window. Cable half-drafted. Perfect.',
    'Tape hiss: the original white-noise machine.',
    'The Chancery after hours, where the real drafting happens.',
    'The upright bass has asked for the floor. Briefly.',
  ],
  piano: [
    'The residence piano, finally in tune.',
    'No percussion was cleared for this meeting.',
    'A solo instrument. The shortest clearance chain there is.',
    'Felt on the hammers, so as not to wake the Ambassador.',
  ],
  bossa: [
    'Representational event: you, a veranda, zero guests.',
    'The consulate veranda at four p.m. Nobody is in a hurry.',
    'Official position on the shaker: strongly in favor.',
    'Unhurried, by long-standing bilateral agreement.',
  ],
  tropical: [
    'Island post. The differential is the sunset.',
    'Danger pay does not apply. It is a marimba.',
    'R&R, but make it a work day.',
    'Visiting delegation: one pan flute, traveling light.',
  ],
  indie: [
    'The reception starts after one more build.',
    'A long build is just strategic patience you can dance to.',
    'The horizon has been tasked with getting closer.',
  ],
  stutter: [
    'The delegation speaks only in vowels. Progress is being made.',
    'Control officer cascade: the higher the peak, the better the drop.',
    'Interpretation is provided. The vowels need none.',
  ],
  synthwave: [
    'Night cable, 2049. Rain on neon glass, spinners overhead.',
    'Secure fax line to the future.',
    'The decade is over. The gated snare remains accredited.',
    'Corridor clearance granted across Sector Four.',
  ],
  liquid: [
    'Country team prep: 170 BPM, agenda hand-carried.',
    'The pouch must arrive today. So must this draft.',
    'Fast hands, calm head. Standard pre-brief procedure.',
  ],
  garage: [
    'Night duty officer’s log, 02:14. Rain. Nothing to report.',
    'After-hours line. Leave a message at the sub-bass.',
    'The streets are wet and the voices are unattributed.',
  ],
  dub: [
    'Back channel open. One chord is all we need to agree on.',
    'An echo is how the back channel says “message received.”',
    'No press. No minutes. Just the pulse.',
  ],
  ambient: [
    'Orbital attaché reporting: charting uncharted worlds at 0 KB/s.',
    'Accredited to all star systems simultaneously.',
    'Weightless. Also meeting-less.',
    'Overflight clearance: granted, permanently.',
  ],
  zen: [
    'The tea protocol takes precedence over all other protocols.',
    'Seating chart: you, a stone, one very patient koto.',
    'Strategic patience, in pentatonic.',
    'Nothing to report. This is the report.',
  ],
  chiptune: [
    'Side quest accepted: clear the inbox before dusk.',
    'Save point reached. Tea restored to full HP.',
    'You found a Legendary Drafting Cable (+5 Clarity).',
    'A wild clearance comment appeared. You used Strategic Patience.',
  ],
};

const BY_SECTION: Record<string, readonly string[]> = {
  intro: ['Credentials presented. Proceedings may begin.', 'Opening statements. Please be seated.'],
  build: [
    'Tensions are rising. Constructively.',
    'Negotiations are entering a decisive phase.',
    'Sources say a breakthrough is imminent.',
    'Delegations are returning to the table.',
  ],
  peak: [
    'Breakthrough. A joint communiqué has been issued.',
    'Agreement reached. Signing ceremony in progress.',
    'Deliverables: delivered.',
    'The summit has reached its summit.',
  ],
  breakdown: [
    'Talks have paused for consultations with capitals.',
    'A brief recess. The interpreters need water.',
    'Both sides are reflecting.',
  ],
  chapter: [
    'Next round of talks: new venue, new key.',
    'Change of venue. Same delegation.',
    'A new chapter of the bilateral relationship begins.',
  ],
};

const LATE: readonly string[] = [
  'It is late at post. The night action cable can wait one more chorus.',
  'Watch-officer hours. You and the hum of the building.',
  'Somewhere it is already opening of business. Not here.',
];
const EARLY: readonly string[] = [
  'Opening of business. Coffee has been tasked.',
  'First one in. The motor pool salutes you.',
];
const FRIDAY: readonly string[] = [
  'Close of business Friday is a state of mind.',
  'Weekend clearance: pending one last paragraph.',
];

export const SPRINT_LINES = {
  start: [
    'Sprint under way. Wheels up.',
    'Do not disturb: negotiations with the blank page in progress.',
    'Sprint under way. The delegation is in the room.',
  ],
  done: [
    'Sprint complete. A tea break is a core diplomatic function.',
    'Sprint complete. Deliverable delivered — stand down for tea.',
    'Sprint complete. The delegation may now leave the room.',
  ],
  breakOver: [
    'Recess over. Delegations, please return to the table.',
    'Break over. Talks resume.',
  ],
} as const;

const bags = new Map<readonly string[], ShuffleBag<string>>();
function draw(pool: readonly string[]): string {
  let bag = bags.get(pool);
  if (!bag) {
    bag = new ShuffleBag(pool);
    bags.set(pool, bag);
  }
  return bag.next();
}

export function pickSprintLine(kind: keyof typeof SPRINT_LINES): string {
  return draw(SPRINT_LINES[kind]);
}

export interface DispatchContext {
  genre: GenreId;
  /** Arrangement section that just started, if the line should react to the music. */
  section?: string;
  now?: Date;
}

export function pickDispatch(ctx: DispatchContext): string {
  if (ctx.section) {
    const key = ctx.section === 'build2' ? 'build' : ctx.section === 'peak2' ? 'peak' : ctx.section;
    const pool = BY_SECTION[key];
    if (pool) return draw(pool);
  }
  const now = ctx.now ?? new Date();
  const hour = now.getHours();
  const roll = Math.random();
  if (roll < 0.1) {
    if (hour >= 23 || hour < 5) return draw(LATE);
    if (hour >= 5 && hour < 8) return draw(EARLY);
    if (now.getDay() === 5 && hour >= 15) return draw(FRIDAY);
  }
  if (roll < 0.34) return draw(BY_GENRE[ctx.genre]);
  return draw(GENERAL);
}

export const DISPATCH_COUNT =
  GENERAL.length +
  Object.values(BY_GENRE).reduce((n, a) => n + a.length, 0) +
  Object.values(BY_SECTION).reduce((n, a) => n + a.length, 0) +
  LATE.length + EARLY.length + FRIDAY.length +
  SPRINT_LINES.start.length + SPRINT_LINES.done.length + SPRINT_LINES.breakOver.length;
