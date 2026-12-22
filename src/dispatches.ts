import { ShuffleBag } from './audio/prng';
import type { DipLoFiConfig, GenreId, WorldId } from './state';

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
  'If asked: “We do not comment on the beat.”',
  'Readout: the Minister of Treble met the Secretary of Bass. It went well.',
  'Deliverable for this meeting: you, uninterrupted.',
  'On background: this is a very good loop.',
  'Off the record, we are all just oscillators.',
  'Ratified without reservations.',
  'The parties exchanged views. The views were mostly chords.',
  'Both sides reaffirmed their commitment to the next bar.',
  'No agreement was reached on the snare. Talks continue.',
  'The delegation from Treble walked out. It came back for the chorus.',
  'Minutes of the meeting: four beats each.',
  'Read-ahead attached. It is mostly bass.',
  'Points of agreement: the groove. Points of disagreement: none recorded.',

  // The diplomatic lexicon
  'The Embassy of Focus presents its compliments to your inbox, and declines.',
  'Persona non grata: notifications.',
  'Agrément granted to this bassline.',
  'Taking Chargé of your attention span.',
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
  'Multilateral by design: seventeen stations, one consensus.',
  'Note verbale, delivered at a reasonable volume.',
  'Plenipotentiary powers delegated to the hi-hat.',
  'Reciprocity: you give it focus, it gives you flow.',
  'The Embassy would welcome an opportunity to hear the bridge.',
  'Bilateral agreement between your headphones and your deadline.',
  'Extraordinary and Plenipotentiary Ambassador to the Second Draft.',
  'Courtesy call paid. Back to work.',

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
  'Track changes accepted: all of them.',
  'Line clearance complete. The line was a bassline.',
  'This tempo has been deconflicted with your deadline.',
  'The front office is aware. The front office approves.',
  'The seventh floor wants it by close of business. You have got this.',
  'SUBJECT: Focus. REF: Everything else.',
  'SUMMARY: Going well. END SUMMARY.',
  'Comment: this is the part where you finish the paragraph. End comment.',
  'Paragraph 3 has been moved up. The tempo has not.',
  'Please advise. Actually, no rush.',
  'Draft 7 of 7. The final final one.',
  'Formatting fixed. Font: unclassified.',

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
  'Management notice: noise complaints this week: zero.',
  'Courier run in progress. The pouch contains only vibes.',
  'Wheels up when the timer says so.',
  'Control officer for this visit: you.',
  'Unaccompanied tour? Not with this rhythm section.',
  'Welcome cable for your new assignment: this paragraph.',
  'The residence has excellent acoustics.',
  'Visa interview: “Purpose of visit?” “Deep work.” Approved.',
  'Wait time for focus appointments: zero days.',
  'The Marine at Post One gave this tempo a nod.',
  'The generator test is at 10:00. The beat continues.',
  'Local holiday observed: your inbox.',
  'The commissary is out of everything except decaf.',
  'Mission-wide notice: the elevator is working. So are you.',
  'Shipment cleared customs. Contents: one bassline, slightly used.',
  'Swearing-in ceremony for your next paragraph.',
  'Hallway file: you, looking productive.',
  'Ambassador’s town hall cancelled. Use the hour wisely.',
  'Embassy softball game rained out. Rain sound left on.',
  'Annual leave approved for your second monitor.',
  'Plugged a 110V espresso machine into 220V once. Brief fireworks, permanent wisdom.',
  'SF-702 initialed: opened, closed, checked. Drawer pulled twice for peace of mind.',
  'Direct flight: 6 hours. Approved routing: three continents and a codeshare.',
  'Measured the box twice: length plus girth under 108 inches. Cleared for the DPO.',
  'Phone locked in cubby 14. Brain finally running at full clock speed.',

  // Meetings
  'This meeting could have been a playlist.',
  'Your camera can stay off. The synths are presentable.',
  'Agenda item 1: nothing. Agenda item 2: also nothing. Adjourned.',
  'You are on mute. Keep it that way.',
  'Last-minute interagency call declined with regret.',

  // Gentle self-care
  'Hydration has been added to the agenda.',
  'Shoulders down. That is an instruction from the front office.',
  'Posture check approved at the highest level.',
  'Blink. The memo will still be there.',

  // Diplomatic Security and the RSO
  'The RSO has reviewed this bassline. It may proceed unescorted.',
  'Security briefing summary: lock your screen, not your groove.',
  'The RSO approves of this tempo. Steady, predictable, no surprises.',
  'Diplomatic Security has swept the room. Only chords were found.',
  'Badge check complete. You are cleared for the chorus.',
  'Clean desk policy: observed. Clean mix policy: also observed.',

  // The DCM
  'The DCM would like a word. The word is “nice.”',
  'The DCM read your draft and made one edit. It was a comma.',
  'Country team agenda, per the DCM: 1. Focus. 2. Any other business.',
  'Acting DCM until the end of this sprint: you.',

  // Public Affairs
  'Public Affairs would like to post this chord. Pending clearance.',
  'Press guidance: “The beat is going well. We refer you to the beat.”',
  'Public Affairs has a hashtag ready. The bassline declined to comment.',
  'Embassy social media draft: “Focusing.” Cleared in record time.',

  // GSO
  'GSO says the furniture arrives Tuesday. Which Tuesday is unclear.',
  'GSO has approved one ergonomic chair and this exact reverb.',
  'The GSO warehouse holds 400 chairs and one perfect beat.',
  'Housing pool update: your flow state has been assigned a three-bedroom.',

  // Diplomatic Technology
  'Diplomatic Technology suggests turning the bassline off and on again.',
  'DT has pushed an update. The update is this chord.',
  'Help desk ticket closed: “User reports excellent focus.”',
  'DT reminds you: never reuse a password. Reusing a chorus is fine.',
  'The help desk put you on hold. This is better than the hold music.',

  // Titles
  'Deputy Assistant Secretary for Groove Affairs.',
  'Acting Under Secretary for Low Frequencies.',
  'Special Envoy to the Next Paragraph.',
  'Ambassador-at-Large for Getting It Done.',

  // Diplomatic lexicon & communiqué (expanded deck)
  'Aide-mémoire: you came into this document to finish paragraph four.',
  'The draft has entered bracketed text. Stay calm.',
  'Reservation entered under Article 19: no meetings before ten.',
  'Taken under advisement. Filed under “later.”',
  'Silence procedure expires at the end of this sprint. No objections received.',
  'Status of Forces Agreement: headphones on, chat closed.',
  'The spokesperson declined to characterize the tempo as “urgent.”',
  'Cleared with minor edits. (The edits were a new chord voicing.)',
  'An informal non-binding arrangement between you and the cursor.',
  'Observer status granted to your open browser tabs.',

  // Foreign Service & embassy life (expanded deck)
  'FSI language check: you can now explain this melody at a 2i.',
  'Your UAB arrived before the bass dropped. A historic first.',
  'The political section is writing a cable about why this chord feels unresolved.',
  'The econ section projects a 4% rise in output by the end of this sprint.',
  'Consular section reminder: if it is not on fire, it can wait until the break.',
  'The front office moved the deadline up by an hour. Nobody moved the tempo.',
  'Motor pool dispatch: your ride to flow state is waiting at the main gate.',
  'CLO newsletter item: this playlist is open to all mission personnel.',
  'The diplomatic pouch closes at 14:00. Finish the memo.',
  'Post report, housing section: quiet neighborhood, warm acoustics.',

  // myFSpal, the toolkit next door (myfspal.com)
  'myBidPal compared every chord on the bid list. This one ranked first, and the family agreed.',
  'myStuff inventory: one pair of headphones. Declared value: priceless. Hand-carry.',
  'The PCS Planner added a task: finish this paragraph. Due date: now.',
  'The Salary Calculator cannot put a number on an uninterrupted hour. It tried.',
  'Post Visualizer reports zero hardship differential at this desk.',
  'TQSA does not cover temporary quarters for your attention span. Settle in.',
  'The Pay Scale has no step for “finished the memo early.” It should.',
  'School Finder located an excellent school of thought: deep work.',
  'The comp time calculator has never once counted time spent rearranging browser tabs.',
  'The Pay and Funding Watch is keeping an eye on Congress. You keep an eye on the cursor.',
  'Bidding season survival kit: myBidPal in one tab, this station in the other.',
  'myStuff, packout notes: the good mug travels in the suitcase, not the sea freight.',
  'Somewhere, a PCS Planner checklist just got one item shorter. Be like that checklist.',
  'myFSpal does the allowance math. You do the paragraph.',
];

const BY_GENRE: Record<GenreId, readonly string[]> = {
  lofi: [
    'Rain on the Chancery window. Cable half-drafted. Perfect.',
    'Tape hiss: the original white-noise machine.',
    'The Chancery after hours, where the real drafting happens.',
    'The upright bass has asked for the floor. Briefly.',
    'The rain is unclassified. The coffee is cold. The cable is nearly done.',
    'Swing: late, on purpose, with full deniability.',
  ],
  piano: [
    'The residence piano, finally in tune.',
    'No percussion was cleared for this meeting.',
    'A solo instrument. The shortest clearance chain there is.',
    'Felt on the hammers, so as not to wake the Ambassador.',
    'The Ambassador asked for “something quiet.” This is the something.',
    'The facilities section tuned the piano. It sounds wonderful.',
    'One player, no clearance needed.',
    'No interagency concurrence required for a solo recital.',
    'The residence upright has survived four ambassadors and two humidifiers.',
  ],
  bossa: [
    'Representational event: you, a veranda, zero guests.',
    'The consulate veranda at four p.m. Nobody is in a hurry.',
    'Official position on the shaker: strongly in favor.',
    'Unhurried, by long-standing bilateral agreement.',
    'Consulate hours: whenever the guitar decides.',
    'The flute is speaking softly and carrying no stick.',
    'The veranda fan is set to “diplomatic.”',
    'Bilateral talks moved to the veranda due to exceptional weather.',
    'The nylon strings are operating on local time.',
  ],
  tropical: [
    'Island post. The differential is the sunset.',
    'Danger pay does not apply. It is a marimba.',
    'R&R, but make it a work day.',
    'Visiting delegation: one pan flute, traveling light.',
    'Hardship post, it says here. Allegedly.',
    'The motor pool is now a boat.',
    'Sunscreen is listed in the post report as essential equipment.',
  ],
  indie: [
    'The reception starts after one more build.',
    'A long build is just strategic patience you can dance to.',
    'The horizon has been tasked with getting closer.',
    'The build is still building. The paragraph is still paragraphing.',
    'One more filter sweep before the reception.',
    'Talking points, now with a drop.',
  ],
  stutter: [
    'The delegation speaks only in vowels. Progress is being made.',
    'The higher the peak, the better the drop.',
    'Interpretation is provided. The vowels need none.',
    'The interpreter is working from a chopped recording. It is a style.',
    'Re-re-re-reading the cable. It is fine.',
    'The delegation said yes, yes, yes, yes, no, yes.',
  ],
  synthwave: [
    'Night cable. Rain on neon glass, sky traffic overhead.',
    'Secure fax line to the future.',
    'The decade is over. The gated snare remains accredited.',
    'Corridor clearance granted across Sector Four.',
    'Night cable, 1984. The fax machine is warming up.',
    'The secure line glows a faint magenta.',
    'The drive back to the residence takes exactly one chorus.',
  ],
  liquid: [
    'Country team prep: 174 BPM, agenda hand-carried.',
    'The pouch must arrive today. So must this draft.',
    'Fast hands, calm head. Standard pre-brief procedure.',
    'Fast tempo, slow pulse. Like any good principal.',
    'The country team meets in ten minutes. The breakbeat has already arrived.',
    'The briefing book binds itself at 174 BPM.',
  ],
  garage: [
    'Night duty officer’s log, 02:14. Rain. Nothing to report.',
    'After-hours line. Leave a message at the sub-bass.',
    'The streets are wet and the voices are unattributed.',
    'The phone rang once at 03:00. It was the bassline.',
    'Overnight summary: rain, one taxi, no tasking.',
    'The streetlight below the window is on the duty roster.',
  ],
  dub: [
    'Back channel open. One chord is all we need to agree on.',
    'An echo is how the back channel says “message received.”',
    'No press. No minutes. Just the pulse.',
    'The chord is not repeating itself. It is reaffirming its position.',
    'Message received. Message received. Message received.',
    'The back channel has excellent reverb.',
    'Message acknowledged via an unnamed third party in a stairwell.',
  ],
  ambient: [
    'Orbital attaché reporting: charting uncharted worlds at 0 KB/s.',
    'Accredited to all star systems simultaneously.',
    'Weightless. Also meeting-less.',
    'Fly America routing: two layovers, 19 hours, one very calm playlist.',
    'Overflight clearance: granted, permanently.',
    'Diplomatic relations established with the outer planets. Cautiously.',
    'Satellite overhead. It also has nothing to report.',
    'The orbital attaché has gone very quiet. Professionally.',
    'Outer Space Treaty of 1967: peaceful uses of this synthesizer only.',
  ],
  zen: [
    'The tea protocol takes precedence over all other protocols.',
    'Seating chart: you, a stone, one very patient koto.',
    'Strategic patience, in pentatonic.',
    'Nothing to report. This is the report.',
    'The rake lines are straight. The inbox can wait.',
    'The kettle is the senior officer present.',
    'One bell. One breath. One paragraph.',
    'No cable is so urgent that the water cannot boil first.',
  ],
  chiptune: [
    'Side quest accepted: clear the inbox before dusk.',
    'Save point reached. Tea restored to full HP.',
    'You found a Legendary Drafting Cable (+5 Clarity).',
    'A wild clearance comment appeared. You used Strategic Patience.',
    'Quest log updated: “Finish the thing.”',
    'The innkeeper says you may rest when the timer runs out.',
    'Level up: Drafting skill +1.',
  ],
  jazz: [
    'National Day reception, 19:00. The quartet in the corner has been accredited.',
    'The soloist is working the room. It has already met everyone.',
    'The bass is walking. Protocol says you may remain seated.',
    'Trading fours: the drummer has the floor for four bars, then yields graciously.',
    'The changes keep moving. The conversation does not.',
    'The drummer keeps time so the Ambassador does not have to.',
    'A two-five-one: the most reliable resolution in the building.',
    'Canapé update: the drummer took the last one.',
    'Protocol note: you may nod along, provided you do not spill the sparkling water.',
    'The quartet was booked through representational funds. Worth every cent.',
  ],
  downtempo: [
    'Wheels down in ninety minutes. The bassline remains calm.',
    'Unannounced visit confirmed. The strings are keeping their cool.',
    'Site survey complete. The kick drum has been briefed.',
    'Schedule update: everything has moved. The groove has not.',
    'Name cards straightened. Water poured. Name cards straightened again.',
    'The control officer is smiling. That is how you know.',
    'Arrival time revised again. The bassline saw that coming.',
    'Motorcade route rehearsed twice. So was the snare.',
    'Advance team is at the airport. The delegation has not yet boarded.',
  ],
  packout: [ // packout
    'HHE goes by sea, UAB goes by air, storage gets the winter coats. The good scissors go missing.', // packout
    'Inventory item 47: “box, misc.” Nobody will ever know what is in box 47.', // packout
    'The hand-carry suitcase holds the passports, the orders and one stuffed rabbit. Non-negotiable.', // packout
    'The tape gun has been issued. It will not be returned.', // packout
    'The kids have labelled their toys DO NOT PACK. The movers have been briefed.', // packout
    'Every room echoes now. The guitar has never sounded better in this house.', // packout
    'Somewhere at the next post, a welcome kit with two plates and a kettle is waiting for you.', // packout
    'The cat has inspected the travel crate and filed a formal objection.', // packout
    'Last night at post: an air mattress, a borrowed lamp and the whole place to yourself.', // packout
    'The movers wrapped a single spoon in three layers of paper. Thoroughness noted.', // packout
    'Weight allowance check: the books are over. The books are always over.', // packout
    'HHE weight breakdown: 40% books, 35% step-down transformers, 25% mystery cords.', // packout
    'myStuff has the inventory list. You have the one box that matters: the one with the kettle.', // packout
    'The PCS Planner has one task left for today: say goodbye to the house.', // packout
  ], // packout
  desert: [ // v6
    'Courtyard gates closed. Mint tea poured. Inbox ignored.',
    'One frame drum, one oud, zero emergency taskers.',
    'Sunlight off terracotta. Cables filed before maghrib.',
    'Distant canyon echo confirms your memo arrived intact.',
    'The generator is off. Tonight belongs to the wind.',
    'Tea is poured from a height. So are the best opening statements.',
    'The echo came back from the far wall with minor edits.',
    'Sand found in the keyboard. Sand also found in the backup keyboard.',
    'The caravan departs at dusk and arrives when it arrives. The memo may do the same.',
    'The oud player has been tuning since Tuesday. Nobody wants it to stop.',
    'The frame drum speaks softly. Everyone leans in.',
    'There is one shaded parking spot. Taken up by a pallet.',
  ],
};

const BY_SECTION: Record<string, readonly string[]> = {
  intro: [
    'Credentials presented. Proceedings may begin.',
    'Opening statements. Please be seated.',
    'Credentials accepted. Please proceed to the music.',
    'The meeting has been called to order. By a kick drum.',
  ],
  build: [
    'Tensions are rising. Constructively.',
    'Negotiations are entering a decisive phase.',
    'Sources say a breakthrough is imminent.',
    'Delegations are returning to the table.',
    'Sources close to the hi-hat say something is coming.',
    'The delegations are leaning forward.',
  ],
  peak: [
    'Breakthrough. A joint communiqué has been issued.',
    'Agreement reached. Signing ceremony in progress.',
    'Deliverables: delivered.',
    'The summit has reached its summit.',
    'A breakthrough. Champagne on hold until close of business.',
    'Flags exchanged. Pens produced. Chord signed.',
  ],
  breakdown: [
    'Talks have paused for consultations with capitals.',
    'A brief recess. The interpreters need water.',
    'Both sides are reflecting.',
    'The delegations have stepped out to call capitals.',
    'Recess. Someone has found the good biscuits.',
  ],
  chapter: [
    'Next round of talks: new venue, new key.',
    'Change of venue. Same delegation.',
    'A new chapter of the bilateral relationship begins.',
    'New round of talks, same table, better coffee.',
    'Fresh credentials presented. Same ambassador.',
  ],
};

const LATE: readonly string[] = [
  'It is late at post. The night action cable can wait one more chorus.',
  'Watch-officer hours. You and the hum of the building.',
  'Somewhere it is already opening of business. Not here.',
  'The night guard has heard this song before. Approved.',
  'Even the cables are asleep.',
];
const EARLY: readonly string[] = [
  'Opening of business. Coffee has been tasked.',
  'First one in. The motor pool salutes you.',
  'Early. Quiet. The printer is not awake yet.',
  'You and the cleaning crew, holding the fort.',
];
const FRIDAY: readonly string[] = [
  'Close of business Friday is a state of mind.',
  'Weekend clearance: pending one last paragraph.',
  'The weekend is in transit. ETA: one more paragraph.',
  'The Friday cable is the shortest cable.',
];
const MONDAY: readonly string[] = [
  'Monday has been received and logged.',
  'Weekly staff meeting: postponed indefinitely, in spirit.',
];
const LUNCH: readonly string[] = [
  'Working lunch. The music is the lunch.',
  'Cafeteria report: soup of the day, beat of the hour.',
];
const WEEKEND: readonly string[] = [
  'It is the weekend. This is entirely voluntary.',
  'Weekend duty roster: you, the beat, a sandwich.',
];

export const SPRINT_LINES = {
  start: [
    'Sprint under way. Wheels up.',
    'Do not disturb: negotiations with the blank page in progress.',
    'Sprint under way. The delegation is in the room.',
    'Sprint under way. The door is closed. Diplomatically.',
    'The clock is running. The kettle is not.',
  ],
  done: [
    'Sprint complete. A tea break is a core diplomatic function.',
    'Sprint complete. Deliverable delivered — stand down for tea.',
    'Sprint complete. The delegation may now leave the room.',
    'Sprint complete. Credit to the whole delegation (you).',
    'Time. Please stand, stretch and return to your seat.',
  ],
  breakOver: [
    'Recess over. Delegations, please return to the table.',
    'Break over. Talks resume.',
    'Recess over. The music held your seat.',
    'Break concluded. Delegates are kindly asked to stop scrolling.',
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

/** Lines that only make sense before the music starts: they run on the welcome-screen wire. */
const WELCOME_WIRE: readonly string[] = [
  'Accredited to your focus since you opened this tab.',
  'Now receiving: no calls.',
  'The Embassy is open. The inbox is not.',
  'Please present your headphones at the door.',
];

/**
 * General lines that still make sense before anything is playing (nothing about
 * "this chord", mute or the rain sound), for the welcome-screen wire.
 */
const WIRE_DECK: readonly string[] = [
  'Full diplomatic immunity from ads, buffering and autoplay.',
  '0 KB/s streamed. Post management has no objection.',
  'No subscriptions. No cookies. Tea, however, is encouraged.',
  'The Embassy regrets it cannot stream. It can only synthesize.',
  'The Embassy of Focus presents its compliments to your inbox, and declines.',
  'Persona non grata: notifications.',
  'Détente between you and the blank page.',
  'Proximity talks between you and the deadline.',
  'Open skies. Closed tabs.',
  'Sanctions imposed on the “reply all” button.',
  'Multilateral by design: seventeen stations, one consensus.',
  'Article 22: the premises of your concentration shall be inviolable.',
  'Dress code: headphones. Black tie optional.',
  'RSVP: regrets only, and only to meetings.',
  'NODIS — No Distractions.',
  'Talking points: 1. Focus. 2. See point 1.',
  'Country clearance approved. Destination: flow state.',
  'Bid list, ranked: 1. Here. 2. Here. 3. Also here.',
  'The consular window is closed. The listening window is open.',
  'SUBJECT: Focus. REF: Everything else.',
  'Please advise. Actually, no rush.',
  'Visa interview: “Purpose of visit?” “Deep work.” Approved.',
  'Wait time for focus appointments: zero days.',
  'Local holiday observed: your inbox.',
  'This meeting could have been a playlist.',
  'Last-minute interagency call declined with regret.',
  'Special Envoy to the Next Paragraph.',
  'Ambassador-at-Large for Getting It Done.',
  'GSO says the furniture arrives Tuesday. Which Tuesday is unclear.',
  'The DCM read your draft and made one edit. It was a comma.',
  'Security briefing summary: lock your screen, not your groove.',
  'DT reminds you: never reuse a password. Reusing a chorus is fine.',
  'Help desk ticket closed: “User reports excellent focus.”',
  'Reservation entered under Article 19: no meetings before ten.',
  'Taken under advisement. Filed under “later.”',
  'Status of Forces Agreement: headphones on, chat closed.',
  'Observer status granted to your open browser tabs.',
  'Consular section reminder: if it is not on fire, it can wait until the break.',
  'Motor pool dispatch: your ride to flow state is waiting at the main gate.',
  'CLO newsletter item: this playlist is open to all mission personnel.',
  'The diplomatic pouch closes at 14:00. Finish the memo.',
  'myBidPal compared every chord on the bid list. This one ranked first, and the family agreed.',
  'The PCS Planner added a task: finish this paragraph. Due date: now.',
  'Post Visualizer reports zero hardship differential at this desk.',
  'School Finder located an excellent school of thought: deep work.',
  'myFSpal does the allowance math. You do the paragraph.',
];

/** The scrolling wire on the welcome screen: the welcome lines plus a handful from WIRE_DECK. */
export function pickWireLines(count = 10): string[] {
  const lines = [...WELCOME_WIRE];
  for (let i = 0; i < count; i++) lines.push(draw(WIRE_DECK));
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lines[i], lines[j]] = [lines[j], lines[i]];
  }
  return lines;
}

/** One-time notes for firsts. Each is shown once per browser and then retired. */
export const MILESTONE_LINES = {
  firstSprint: 'First sprint complete. Your tour has officially begun.',
  tenthSprint: 'Ten sprints. That is a whole tour of duty.',
  firstPouch: 'Your first diplomatic pouch. Handle with care.',
  firstLink: 'Your first cable to the outside world.',
  allStations: 'You have served at every post. Ambassador-at-Large.',
} as const;
export type MilestoneId = keyof typeof MILESTONE_LINES;

/**
 * Far Station (v5 WO-1.4): lines from the farthest post, shown only while it is the scene, on any station.
 * The owner's copy (19 Dec 2026).
 */
const FAR_STATION: readonly string[] = [
  'Far Station reporting: all modules nominal, low bandwidth.',
  'The pouch is due in eleven days. Nothing in it is urgent. Nothing ever is, out here.',
  'Night watch. One light on in the chancery. Post Duty Officer.',
  'Hardship differential: high. Commute: unbeatable.',
  'Home Leave transport expected 1237 days.',
  'The orbit is the only meeting today. It runs on time.',
  'PAPA ONE PAPA ONE, is there anybody out there?',
  'DISSENT CHANNEL: the coffee out here is bad.',
  'Post One reports no visitors today. Post One always reports no visitors.',
  'It’s a SCIF. But why?',
  'Proposal to rename it from Country Team to Planet Team: approved.',
  'Duty Officer received a distress call, from where?',
  'CLO Field Trip: Space Walk. Suits limited. Space Unlimited.',
  'The transport shuttle was Fly America Act compliant.',
];
/**
 * The Border (v6): lines from the crossing, shown only while it is the scene, on any station. Drafts for
 * the owner. The second list is for when snow has closed the road (rain falls as snow up there).
 */
const BORDER_POST: readonly string[] = [
  'Border guard reporting: one road, one lamp, many sudoku.',
  'Purpose of visit: focus. Length of stay: until the paragraph is done.',
  'Nothing to declare except a draft.',
  'The arm goes up for anyone with the right form. The right form is on order.',
  'That moth better have dual nationality.',
  'The next town is four hours away. So is the last one.',
  'Post report. Schools: none. Restaurants: none. Stars: all of them.',
  'The radio reaches the capital whenever the capital is awake.',
  'Country clearance required from both countries. Allow six weeks and stand on the line.',
  'The logbook has a column for remarks. It is mostly goats.',
  'Distractions turned back at the barrier today: eleven.',
  'The stamp has worn smooth. Everyone here knows what it says.',
  'The boundary commission meets every spring to confirm that the line is still there.',
  'Hardship differential: under review.',
  'The queue is one truck long. It is a patient truck.',
];
const BORDER_SNOW: readonly string[] = [
  'Snow on the pass. Nobody is late, because nobody is going anywhere.',
  'Road closed. The drivers have started a card game with rules of procedure.',
  'Travel advisory: stay where you are. Finish the memo.',
  'The burn bag is now used for heat.',
  'Snow day at the border. Both countries have been informed by the same guard.',
];
/** Embassy Window, Night Train, The Residence, Rain Corridor and Visa Window (v6): lines shown only while each is the scene. Drafts for the owner. */
const SCENE_LINES: Partial<Record<WorldId, readonly string[]>> = {
  studyWindow: [
    'Every light across the avenue is somebody else’s deadline.',
    'The dome is floodlit until midnight. The budget line for it is older than the dome.',
    'The plant on the sill has served under four ambassadors.',
    'Reporting from the window: the city is fine. Classified: nothing.',
    'The tram is on time. Request permission to report good news.',
    'Third floor, second window: still drafting.',
  ],
  nightTrain: [
    'The sleeper crosses two borders tonight. You may stay asleep for both.',
    'Overnight pouch run. The pouch has the lower berth.',
    'No signal until the next valley. The memo can wait there too.',
    'The kettle at the end of the car is under shared administration.',
    'Arriving at dawn. Talking points due at breakfast.',
    'The timetable is a treaty. It has been signed by everyone and read by one.',
  ],
  residence: [
    'The quartet knows eleven anthems and one request.',
    'Name tags at the door. Nobody will wear them.',
    'Canapés are circulating faster than the talking points.',
    'The guest list was final on Monday, and again on Thursday.',
    'Somebody important is by the window. Everyone is pretending not to know.',
    'The toast will be brief. This has been said before every toast.',
  ],
  rainCorridor: [ // drafts for the owner
    'The avenue goes on. So does the meeting it was built for.',
    'Forecast: rain. Outlook: also rain. Morale: dry.',
    'Every sign is lit. Nobody has translated the big one.',
    'The embassy is on the left. It has been on the left before.',
    'Traffic is moving at four altitudes. The motor pool is cleared for one.',
    'Night desk reports a green lamp and a cold cup of tea.',
  ],
  visaWindow: [
    'Number called. The room looks at its tickets as one.',
    'The plant in the waiting room has been here longer than any of the applicants.',
    'Please have your documents ready. Please have the other documents ready too.',
    'The clock in the waiting room is correct. Nobody believes it.',
    'The line is moving. Slowly, and in the right direction.',
    'The sign says to wait behind the yellow line. The yellow line is doing its best.',
  ],
};
/** ...and how often: these scenes open for several stations, so less than the two below. */
const SCENE_LINES_SHARE = 0.18;
/** How often a scene's own lines come up there (Far Station, The Border), of those not tied to the music or the hour. */
const SCENE_SHARE = 0.35;

export interface DispatchContext {
  genre: GenreId;
  /** The mix the line is for. Without it, lines that depend on the mix (see WHEN) are skipped. */
  config?: Pick<DipLoFiConfig, 'drumsLevel' | 'rain' | 'ambienceMode' | 'pianoVoice'> & { world?: WorldId; weather?: DipLoFiConfig['weather'] };
  /** A focus sprint is running. */
  sprint?: boolean;
  /** Arrangement section that just started, if the line should react to the music. */
  section?: string;
  now?: Date;
}

/** Stations with no drop to speak of (no build-and-release in the electronic sense). */
const NO_DROP: readonly GenreId[] = ['lofi', 'piano', 'bossa', 'zen', 'ambient', 'jazz', 'packout', 'desert'];
/** Stations whose bass comes in late (at the peaks), not first. */
const LATE_BASS: readonly GenreId[] = ['piano', 'zen'];

type Need = 'kit' | 'drums' | 'drop' | 'bassFirst' | 'sprint' | 'rainSound' | 'feltPiano';
/** Lines that are only true some of the time, and when. Every other line is true on every station. */
const WHEN: ReadonlyMap<string, Need> = new Map<string, Need>([
  ['A frank and candid exchange between kick and snare.', 'kit'],
  ['No agreement was reached on the snare. Talks continue.', 'kit'],
  ['Article 27: free communication between kick and bass shall be permitted.', 'kit'],
  ['Order of precedence: sub, kick, everyone else.', 'kit'],
  ['Clearance chain: kick, snare, hi-hat, front office.', 'kit'],
  ['Drafted: you. Cleared: the drummer. Approved: the bass.', 'kit'],
  ['Plenipotentiary powers delegated to the hi-hat.', 'kit'],
  ['The motor pool runs on time. So does this hi-hat.', 'kit'],
  ['Sources close to the hi-hat say something is coming.', 'kit'],
  ['The meeting has been called to order. By a kick drum.', 'kit'],
  ['The frame drum speaks softly. Everyone leans in.', 'drums'],
  ['One frame drum, one oud, zero emergency taskers.', 'drums'],
  ['A joint communiqué will follow the next drop.', 'drop'],
  ['Protocol dictates that the bass enters first.', 'bassFirst'],
  ['Embassy softball game rained out. Rain sound left on.', 'rainSound'],
  ['Acting DCM until the end of this sprint: you.', 'sprint'],
  ['The econ section projects a 4% rise in output by the end of this sprint.', 'sprint'],
  ['Silence procedure expires at the end of this sprint. No objections received.', 'sprint'],
  ['Felt on the hammers, so as not to wake the Ambassador.', 'feltPiano'],
  ['The residence upright has survived four ambassadors and two humidifiers.', 'feltPiano'],
]);

function holds(need: Need, ctx: DispatchContext): boolean {
  const c = ctx.config;
  switch (need) {
    case 'kit': return !!c && c.drumsLevel >= 0.1 && ctx.genre !== 'zen' && ctx.genre !== 'desert'; // Zen's percussion is taiko and wood, Desert's a frame drum: not a kit
    case 'drums': return !!c && c.drumsLevel >= 0.1;
    case 'drop': return !NO_DROP.includes(ctx.genre);
    case 'bassFirst': return !LATE_BASS.includes(ctx.genre);
    case 'sprint': return !!ctx.sprint;
    case 'rainSound': return !!c && c.ambienceMode === 'rain' && c.rain >= 0.1;
    case 'feltPiano': return !!c && c.pianoVoice === 'felt';
  }
}

/** The next line from a pool that is true for this moment. A line skipped here comes round again with the bag. */
function drawFor(pool: readonly string[], ctx: DispatchContext): string {
  let line = draw(pool);
  for (let i = 0; i < pool.length; i++) {
    const need = WHEN.get(line);
    if (!need || holds(need, ctx)) return line;
    line = draw(pool);
  }
  return line;
}

export function pickDispatch(ctx: DispatchContext): string {
  if (ctx.section) {
    const key = ctx.section === 'build2' ? 'build' : ctx.section === 'peak2' ? 'peak' : ctx.section;
    const pool = BY_SECTION[key];
    if (pool) return drawFor(pool, ctx);
  }
  const now = ctx.now ?? new Date();
  const hour = now.getHours();
  const roll = Math.random();
  if (roll < 0.1) {
    if (hour >= 23 || hour < 5) return draw(LATE);
    if (hour >= 5 && hour < 8) return draw(EARLY);
    const day = now.getDay();
    if (day === 5 && hour >= 15) return draw(FRIDAY);
    if (day === 0 || day === 6) return draw(WEEKEND);
    if (day === 1 && hour >= 8 && hour < 12) return draw(MONDAY);
    if (hour === 12) return draw(LUNCH);
  }
  if (ctx.config?.world === 'farStation' && Math.random() < SCENE_SHARE) return draw(FAR_STATION);
  if (ctx.config?.world === 'borderPost' && Math.random() < SCENE_SHARE) return draw(ctx.config.weather === 'rain' && Math.random() < 0.6 ? BORDER_SNOW : BORDER_POST);
  const own = ctx.config?.world && SCENE_LINES[ctx.config.world];
  if (own && Math.random() < SCENE_LINES_SHARE) return draw(own);
  if (roll < 0.34) return drawFor(BY_GENRE[ctx.genre], ctx);
  return drawFor(GENERAL, ctx);
}

export const DISPATCH_COUNT =
  GENERAL.length + FAR_STATION.length + BORDER_POST.length + BORDER_SNOW.length +
  Object.values(SCENE_LINES).reduce((n, a) => n + a.length, 0) +
  Object.values(BY_GENRE).reduce((n, a) => n + a.length, 0) +
  Object.values(BY_SECTION).reduce((n, a) => n + a.length, 0) +
  LATE.length + EARLY.length + FRIDAY.length + MONDAY.length + LUNCH.length + WEEKEND.length +
  SPRINT_LINES.start.length + SPRINT_LINES.done.length + SPRINT_LINES.breakOver.length +
  WELCOME_WIRE.length + Object.keys(MILESTONE_LINES).length;
