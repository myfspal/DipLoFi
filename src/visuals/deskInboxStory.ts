/**
 * Inbox Desk: the day-in-the-life script and its timeline.
 *
 * About two hours of a very busy embassy morning, in eight chapters: the
 * overnight cables, a short-notice visit, the control officer scramble, lunch
 * (theoretically), the reception, the visit itself, the thank-you notes and
 * receipts, and the quiet after, ending at inbox zero before it loops.
 *
 * Senders are roles and invented offices only. House style as in
 * dispatches.ts: dry, affectionate, insider-but-readable, never punching at a
 * country, a person, or anyone's security posture.
 *
 * Script format, one item per line:
 *   # Chapter title | sticky note (" / " breaks a line) | status bar line
 *   --                                    a burst boundary (a burst comes every one to two minutes)
 *   @ From | Subject | preview | fate | reply note
 *       fate: d delete, a archive, r reply, f flag for follow-up, k keep (read, then archived later);
 *       upper case = dealt with in the same burst; a "+" before the subject = has an attachment
 *   > From | ping text                    a ping in the corner panel
 *   ! From | ping text                    the closing pings, after inbox zero
 */
const SCRIPT = `
# The Overnight | TODAY: / 1. Inbox zero / 2. Water / 3. Do not reply-all | Overnight traffic: 214 items. Coffee: pending.
--
@ Operations Center | +Overnight summary (short version) | It is not short. | k
@ Front Office | Morning reading, ranked by sighs | Please skim items 1 to 40 before the 8:30. | f
@ Building Announcements | The elevator is working | We wanted to share some good news for once. | A
> Your future self | Good morning. I left you 214 unread. Sorry.
--
@ Cable Distribution | Five cables, all titled “Update” | One of them is the update. | k
@ Econ Section | Re: Re: Fwd: Re: Wheat | Adding everyone for visibility. | d
@ Help Desk | Your password expires in 3 days | It cannot be any of your last 24 passwords, or a word. | f
> Pol Section | are you in yet
--
@ Training Office | Mandatory training, due yesterday | 45 minutes. Three of them are a video of a hallway. | f
@ Cafeteria | Today’s soup: Bean, Diplomatic | Mild, non-committal, pairs with everything. | D
@ Consular | Good morning from the waiting room | Which is also the courtyard, today. | k
> Motor Pool | the car is washed. driver would like this noted
--
@ Front Office | 8:30 moved to 8:15 | Then 8:45. Then back to 8:30. Plan for all three. | r | Will attend all three.
@ Mailroom | A box is here for you | It is either printer toner or your sofa. | a
@ Everyone | RE: Who took my yogurt | Investigation ongoing. Leads are cold. | D
--
@ Pol Section | +Draft cable for clearance | “Light edits only,” says the drafter, who has never made a light edit. | r | Cleared, with one comma.
@ Language Program | Your test score is in | It is a number. Open when ready. | f
> Home | did you take both keys
> Home | found one. it was in the fridge
--
@ HR | Your performance report is due in 30 days | This reminder was sent 29 days ago. | f
@ Public Affairs | Can we post a photo of the meeting? | Only the side with the plant. | r | Yes. Plant side only.
@ Facilities | Water off 10:00 to 10:15 | Hydrate strategically. | A
> Front Office | quick question (it will not be quick)
--
@ Operations Center | Overnight summary, correction | We said Tuesday. It is Wednesday everywhere except item 4. | d
@ CLO | Trivia night, Thursday | Teams of four. Last year’s winners have asked to remain anonymous. | k
@ Language Program | Word of the day: “postponement” | Useful in every language spoken at post. | a
--
@ Econ Section | Re: Wheat (final) | Removing everyone for visibility. | D
@ Health Unit | Flu shots in the lobby | No appointment needed. Bring a sleeve. | a
> Pol Section | cleared??
> Pol Section | nvm saw it. thank you for the comma
--
@ Management | Office moves, phase 3 of 2 | We found a third phase. | k
@ Help Desk | Ticket closed: “printer sad” | Resolution: printer cheered up. | A
@ Cable Distribution | +A cable about cables | Guidance on the length of cables. It is 14 pages. | d
> Your future self | Drink the coffee while it is still a temperature.
--
@ Front Office | Please print the 8:30 deck | In color. The good color. | r | Printed in the good color.
@ Consular | Line update | The line now has a line. | k
@ GSO | Your chair request | Approved. The chair arrives in 6 to 8 weeks, or a season. | f
--
@ Everyone | Lost: blue umbrella | Last seen leaving with someone more prepared. | D
@ Management | Town hall moved online | Cameras optional. Plants encouraged. | a
> Motor Pool | the 8:30 car is here. the 8:30 is not
--
@ Pol Section | Re: Draft cable for clearance | One more comma. A different comma. | r | Comma approved.
@ HR | Reminder: your reminder | Please acknowledge the previous reminder. | d
> Your future self | That was a good morning. It is 9:14.

# Something Is Coming | VISIT?? / Thursday?? / THIS Thursday?? | Rumors: 3. Confirmed: 0.
--
@ Front Office | Heads up | A possible visit. Do not panic. Do not tell anyone. Tell everyone. | f
@ DCM’s Office | Who is free Thursday? | Asking for a delegation. | r | I am not free. I am available.
> Front Office | are you sitting down
--
@ Visitors Unit | Visit request received | 14 people. 2 days. 41 meetings. 1 control officer. | k
@ Ambassador’s Scheduler | Can you hold Thursday? | And Friday. And the weekend, softly. | r | Held. Softly.
> Pol Section | heard about the visit. left a muffin on your chair. sorry
--
@ Front Office | You are the control officer | Congratulations, and also sorry. | f
@ Travel Office | +Visit clearance request | Please complete the form, attach the form, and send the form as a form. | k
> Your future self | Tip: say yes to the hotel, say no to the boat.
--
@ Advance Team | Hello! + 63 questions | Question 1: what is the Wi-Fi password at the airport? | f
@ Advance Team | Question 64 | Sorry. Is the hotel carpet loud? | d
@ Management | Overtime guidance for the visit | Short version: yes. Long version: attached. | a
> Motor Pool | how many cars. ballpark. stadium-park
--
@ Protocol | +Order of precedence, draft | Everyone is ranked. Nobody is happy. This is correct. | k
@ Front Office | Visit theme? | Leadership would like a theme. Ideas so far: “Partnership.” | d
> Home | dinner thursday?
> Home | oh. the visit?
--
@ Pol Section | +Scenesetter, draft 1 | Setting the scene: it is going to be a lot. | r | Love it. Shorter?
@ Help Desk | Visitor laptops | We have 6 loaner laptops. 4 turn on. | f
@ Cafeteria | Reminder: the soup is still bean | We have made peace with it. | D
--
@ Advance Team | Is it cold there? | Packing question. Also an emotional one. | r | Bring layers. Both kinds.
@ Ambassador’s Scheduler | Draft schedule v1 | Lunch is listed as “TBD (aspirational).” | k
> Advance Team | also what is the time zone. asking for our bodies
--
@ Visitors Unit | Control officer handbook | Chapter 1: Stay calm. Chapter 2 is missing. | a
@ Front Office | Site officers needed | Volunteers wanted. Volunteers will be chosen. | f
@ Everyone | Lunch in the conference room? | Free sandwiches, left from a meeting nobody admits to. | D
--
@ Pol Section | Re: Scenesetter | Shorter version attached. It is longer. | r | Perfect. Ship it.
@ Mailroom | Pouch closes at 14:00 | 13:59 counts. 14:01 is a philosophy. | k
> Your future self | Make a list. Then make a list of the lists.

# Control Officer Mode | MOTORCADE / HOTEL / GIFTS / TALKING POINTS / breathe | Schedule v4 (current) · v5 (rumored)
--
@ Motor Pool | +Motorcade plan v1 | 6 cars, 2 vans, 1 bicycle (spare). | r | Approved, minus the bicycle.
@ Hotel Sales | Room block confirmed | 14 rooms, all facing the parking lot, as is tradition. | f
> Motor Pool | found the 7th car. it was the 6th car, parked differently
--
@ Protocol | Gift ideas? | Local, meaningful, modest, and fits in a carry-on. | f
@ GSO | Re: Gift ideas | We have 40 commemorative paperweights from a previous visit. | r | Perfect. Remove the old date.
--
@ Pol Section | +Talking points v1 | 3 pages. The principal asked for half a page. | k
@ Pol Section | +Talking points v2 | Half a page. Font size 6. | D
> Protocol | is the table flag the right way up. asking for the photo
--
@ Front Office | Talking points: one card, please | An index card. Large print. Optimism. | f
@ Ambassador’s Scheduler | Schedule v3 | Lunch moved to breakfast. Breakfast moved to “if time.” | k
@ Hotel Sales | Room block, revised | Good news: 12 rooms face the garden. Bad news: we have 12 rooms. | r | We will find two more rooms.
--
@ Ambassador’s Scheduler | Schedule v4 | Breakfast restored. Lunch is now “working.” | a
@ RSO Desk | Site survey, Wednesday 9:00 | Comfortable shoes. We are counting stairs. | f
> Hotel Sales | Is the principal tall? Bed question.
--
@ Ambassador’s Scheduler | Schedule v5 | Disregard v4. And v3. Hold v2 in reserve. | d
@ Facilities | The ramp | It exists. It is narrow. We have measured it twice. | a
> Your future self | Print two copies of everything. You will thank me Thursday.
--
@ Advance Team | Dietary requirements | 3 vegetarian, 1 no garlic, 1 “no surprises.” | r | Noted. Removing all surprises.
@ Financial Management | Fund cite for the visit | We need a fund cite. Any fund cite. Please. | f
@ Consular | Visa for the advance photographer | Approved. Lovely photo on the application. | A
--
@ Public Affairs | +Press plan | One photo op, one statement, zero questions (aspirational). | r | Aspirations noted.
@ Front Office | Who is your backup? | Asking for you. | r | My backup is coffee.
> Advance Team | can we see the meeting room. and the room next to it. and its feelings
--
@ Motor Pool | Motorcade plan v2 | The spare bicycle is back, by popular demand. | D
@ Warehouse | Podium located | It has a seal from a previous visit. We will tape over it. | a
@ Training Office | Your training is now overdue | The hallway video awaits. | d
--
@ HR | Timesheet reminder | Please record the hours you are working. All of them? All of them. | k
@ Protocol | +Name cards for the dinner | Two people want the seat facing the door. Both are polite about it. | f
> GSO | paperweights polished. one says “Partnershp”. we are on it
--
@ Ambassador’s Scheduler | Schedule v6 | Now with a 4-minute “cultural moment.” Please define. | r | A song, a view, or a pastry.
@ Help Desk | Re: Visitor laptops | 5 turn on now. One just makes a hopeful noise. | a
> Front Office | love the card. can it be smaller
--
@ Hotel Sales | Re: Room block, revised | 14 rooms. One is a suite, by accident. | k
@ Pol Section | +Talking points v3, cleared | Seven offices cleared it. Nobody changed the first line. | f
> Pol Section | tps cleared. i cried a little. good cry
--
@ Motor Pool | Dry run tomorrow, 6:00 | Please bring a stopwatch and a forgiving heart. | k
@ Visitors Unit | Welcome packets | 14 packets. Each has a map, a schedule, and a mint. | A
> Home | bought you snacks for the visit. they are in your bag. do not share

# Lunch, Theoretically | LUNCH (theoretical) / bid list?? / call home | Lunch: rescheduled to dinner.
--
@ CLO | Bidding season potluck | Bring a dish that travels well. Like you. | k
@ Note to self | myBidPal: my bids, side by side | Three posts, three good schools, one indecisive cat. | f
> Home | did you eat lunch
> Home | a granola bar is not lunch
--
@ HR | Bidding: a gentle reminder | A handshake is a metaphor. Please stop shaking hands in the cafeteria. | a
@ Note to self | Salary Calculator: the “what if” | I asked what if. It did the math. | a
@ Facilities | Office temperature survey | Too hot: 50%. Too cold: 50%. Perfect: one person, on leave. | D
--
@ Cafeteria | Lunch special: reception leftovers | From an event you were not invited to. | d
@ Management | Parking lot repainting | Lines will be theoretical until Friday. | a
> Pol Section | bid list??
> Pol Section | same. let us not talk about it
--
@ Health Unit | Ergonomics tip of the week | Your screen should be at eye level. Your inbox should be lower. | k
@ Your future self | PCS Planner: 3 tasks this week | Book the pet’s flight. Find the passports. Find the pet. | k
--
@ Everyone | Reply all: congratulations! | Congratulations! | D
@ Everyone | RE: Reply all: congratulations! | Congratulations! | D
@ Everyone | Please stop replying all | Sent to all. | D
> Your future self | Eat something green. A grape counts.
--
@ CLO | You signed up for “a dessert” | Which dessert? We need a vibe. | r | A dessert that travels well.
@ Language Program | Lunchtime conversation table | Today’s topic: the weather, in four tenses. | a
--
@ Help Desk | Scheduled maintenance tonight | Your computer will restart at 2:00 and think about its choices. | A
@ Note to self | Post Visualizer: the next post | It is very far away. I knew that. | k
> CLO | trivia team name ideas: “Inbox Zero”, “Reply None”, “The Pouch Closes”
--
@ Front Office | Lunch meeting moved | It is now a breakfast meeting. Tomorrow. | a
@ Mailroom | A second box is here for you | It is definitely the sofa. | f
> Home | call me when you can. nothing urgent. the cat did a thing
--
@ Everyone | Who has the good stapler? | The good stapler has not been seen since spring. | D
@ GSO | Your chair update | The chair has left the warehouse. The chair is on a journey. | k
> Your future self | Stand up. Stretch. The cables will wait 30 seconds.

# The Reception | RECEPTION 18:30 / name cards / ice / smile | RSVPs: 212 yes · 40 maybe · 1 “it depends”
--
@ Protocol | +Name cards, draft | 212 names, 3 spellings each. | f
@ Caterer | Canapé menu | Tiny food, big feelings. Final count by noon. | r | Count: yes.
> Protocol | receiving line rehearsal at 17:00. bring your handshake
--
@ Caterer | Re: Canapé menu | We can do 400 canapés or 200 impressive canapés. | r | Impressive, please.
@ Facilities | Ice | There will be ice. We cannot say more. | k
--
@ Public Affairs | +Remarks, 2 minutes | Currently 9 minutes. We believe in you. | f
@ Front Office | Remarks: please add a joke | Something warm. Nothing that could be a headline. | r | Added: “Thank you all for coming.”
> Caterer | the cheese has arrived. the cheese is magnificent
--
@ Motor Pool | Guest parking | 30 spaces, 212 RSVPs. Faith-based parking. | a
@ GSO | Extension cords | We found four. Two of them are friends. | d
@ Protocol | Receiving line order | Please stand where the tape is. The tape knows. | k
--
@ RSO Desk | Guest list check | Done. One guest is listed as a plus-one on both sides. | a
@ Ambassador’s Scheduler | Can the reception end at 20:00? | Asking for the Ambassador’s feet. | r | It will end at 20:00 in spirit.
> Your future self | Eat a canapé before the guests arrive. Trust me.
--
@ Caterer | The quartet would like a table | For five. The fifth is the cello. | A
@ Cafeteria | We are out of everything | The caterer took it all. Courage. | D
> Protocol | the receiving line is moving. like a glacier with manners
--
@ Public Affairs | Photographer: confirmed | Please smile with your eyes. And your mouth. Both. | k
@ Facilities | Re: Ice | The ice has arrived. The ice is nervous. | a
> Home | how is the party
> Home | sorry. how is the reception
--
@ Protocol | Name cards: final | 212 names, 1 spelling each. A miracle. | A
@ Front Office | Remarks went well | 2 minutes 40. A personal best. | k
> Front Office | the joke landed!! polite laughter, but laughter
--
@ Caterer | Leftovers | 61 impressive canapés remain. Please take some to the night shift. | r | Delivering to the night shift.
@ Motor Pool | A guest parked in the motorcade lane | Very confidently. | a
> Motor Pool | moved him. he was lovely about it
--
@ Everyone | Did anyone see a gray scarf? | Last seen at the reception, near the cheese. | d
@ CLO | Thank you, volunteers | We could not have poured the punch without you. | A
> Your future self | Go home. The name cards are not going anywhere. They are laminated.

# Wheels Down | WHEELS DOWN 07:10 / do not lose the principal | Delegation location: probably the lobby.
--
@ Advance Team | Wheels down 07:10 | Or 07:40. Or 06:55. The airplane is keeping it vague. | k
@ Motor Pool | All cars at the airport | Even the bicycle. | a
> Motor Pool | wheels down. everyone has their bags. almost everyone
--
@ Ambassador’s Scheduler | Schedule v9 (live) | Updated every five minutes. Please refresh your soul. | f
@ Hotel Sales | Early check-in | Done for 13 rooms. Room 14 is being emotionally prepared. | r | Thank you. Please hurry the emotions.
--
@ Delegation Staff | Coffee for the principal? | Large, black, “local.” | r | Coffee secured. Very local.
@ Delegation Staff | Re: Coffee | The principal loved it. Now wants the recipe. | f
> Advance Team | principal wants to walk. how far is “walk”
--
@ Pol Section | Meeting 3 is running long | Both sides agree on everything. They are just enjoying it. | k
@ Front Office | Lunch moved to the car | Please put sandwiches in the motorcade. | A
> Front Office | you are doing great. why are you running
--
@ Protocol | The gift exchange went well | They gave us a paperweight. It says “Partnership.” | a
@ Advance Team | Lost: one phone charger | Last seen in Meeting 2, or a dream. | r | Found it. It was in Meeting 4.
> Your future self | Breathe in. Breathe out. Check the second car.
--
@ Public Affairs | Photo op: done | Everyone blinked except the plant. | d
@ Delegation Staff | The principal asks who organized this | Said “remarkable.” Tone unclear. Choosing to read it as good. | f
--
@ RSO Desk | Route change | The short route is closed. The long route is scenic. | a
@ Motor Pool | Car 3 is lost | Car 3 is not lost. Car 3 is exploring. | D
> Delegation Staff | they want to see a local market. is it on the schedule
> Delegation Staff | it is now
--
@ Cafeteria | Your sandwich is in the fridge | Labeled “CONTROL OFFICER, DO NOT EAT.” | k
@ Ambassador’s Scheduler | Schedule v10 | The market is now on the schedule. So is a second market. | r | Both markets confirmed.
> Protocol | flag on car 1 is upside down
> Protocol | kidding. it is fine. it is beautiful
--
@ Pol Section | Meeting notes, meeting 3 | Summary: warm. Details: also warm. | k
@ Help Desk | The projector in Room B | It works if nobody looks at it directly. | d
> Home | are you alive. thumbs up if alive
--
@ Delegation Staff | Dinner seating | The principal would like to sit next to “the market person.” | r | The market person is honored.
@ Hotel Sales | Room 14 is ready | It has been emotionally prepared. | A
> Pol Section | meeting 3 finally ended. it was “productive”. (it was)
--
@ Motor Pool | Tomorrow: wheels up 16:20 | Cars at 14:00. Bicycle on standby. | k
@ Front Office | Long day | Thank you. Go eat the sandwich. | A
> Your future self | You did not lose the principal. Proud of us.

# Wheels Up | THANK-YOUS / receipts (all of them) / sleep | Wheels up 16:20. Receipts: everywhere.
--
@ Advance Team | Wheels up! | Thank you. We left a scarf. And the principal. Kidding. Just the scarf. | r | Scarf located. Coming by pouch.
@ Front Office | +Thank-you notes, draft 14 | Thank everyone, in a way that sounds new each time. | f
> Front Office | wheels up!!!
> Front Office | go home. we mean it
--
@ Financial Management | Vouchers due | All receipts, including the ones you are pretending not to have. | f
@ Travel Desk | Voucher returned for correction | Line item 4 ($3.80 metro ticket) requires an itemized hotel folio and three justifications. | r | Three justifications attached. One is the ticket.
@ Hotel Sales | +Final bill | Includes a minibar charge for one decorative almond. | r | Disputing the almond.
--
@ Hotel Sales | Re: Final bill | Almond removed. Our apologies to the almond. | A
@ Motor Pool | +Fuel receipts | 16 receipts and one napkin with numbers on it. | k
> Motor Pool | the bicycle was never used. we are proud of it anyway
--
@ Delegation Staff | Thank you!! | The principal called the visit “flawless.” The word “flawless” was used. | f
@ DCM’s Office | Nice work | Two words. Framing recommended. | k
> Advance Team | the principal asked for your name. for a thank-you note. (we hope)
--
@ Hotel Sales | Unpaid bills: all 14 rooms | Nobody settled their bill at checkout. Room 14 alone ordered $1,200 of shrimp from room service. | r | Forwarded to Financial Management, shrimp and all.
@ Ambassador’s Scheduler | Next visit? | Rumors of a next visit are just rumors. Rest anyway. | a
@ HR | Comp time | Please record the hours. We will be gentle. | f
> Your future self | Submit the voucher today. Tomorrow-you is tired.
--
@ Pol Section | +Reporting cable on the visit | Draft title: “A Successful Visit (Successful).” | r | Cleared. Love the title.
@ Protocol | Leftover paperweights | 39 left. We are calling it a strategic reserve. | a
> Home | are you coming home
> Home | made soup. not bean
--
@ Public Affairs | The post went up | 14 likes. 3 of them are us. | d
@ Awards Committee | You have been nominated | Category: Most Composed in a Moving Vehicle. | f
> Your future self | Did you spin the dial three times and sign the SF-702? Go check.
--
@ Financial Management | Re: Vouchers due | Received 41 receipts. Even the napkin. | A
@ Visitors Unit | Visit survey | How was your experience, from 1 to “please do not ask yet”? | d
> Pol Section | we did it
> Pol Section | you did it. i made another muffin
--
@ Note to self | myStuff: one item added | The good mug. Hand-carry. | k
@ Mailroom | The scarf has left by pouch | It is traveling better than most of us. | A
> Advance Team | scarf received. it says thank you
--
@ GSO | Your chair has arrived | It is beautiful. It is the wrong chair. We love it anyway. | k
@ Front Office | Long week | Take Friday afternoon. Gently. | r | Accepting, gently.
> Your future self | You can stop checking the motorcade channel now.

# The Quiet | inbox zero? / (yes) | Nothing urgent. This is unusual.
--
@ Front Office | No meeting today | Enjoy the gap. | A
@ Building Announcements | The elevator is still working | Two days in a row. | A
> Your future self | You can stop refreshing. It is fine.
--
@ Note to self | Checked Pay and Funding Watch | Nothing new today. Enjoy the calm. | a
@ CLO | Trivia results | You won Best Team Name. The name was “Inbox Zero.” | k
> Pol Section | lunch? real lunch. with chairs
--
@ Cafeteria | Soup today: the same soup | It has grown on us. | D
@ Your past self | Reminder: you said you would rest | This is that reminder. | r | Resting. Officially.
> Home | home by six?
> Home | will believe it when i see it
--
@ Financial Management | Voucher approved | All 41 receipts. Even the napkin. | A
@ HR | Comp time approved | Please use it before it becomes a legend. | a
> Front Office | nothing to report. we just wanted to say that
--
@ Help Desk | Your password was changed | It was you. Well done. | A
@ Language Program | Your test score, explained | The number is good. You may relax your shoulders. | a
@ Mailroom | A DPO package arrived | Ordered in September. Nobody remembers what is inside. Surprise! | k
--
@ GSO | Survey: how was your chair experience? | Please rate the wrong chair. | D
@ Operations Center | Tonight’s summary will be short | We promise. (Results may vary.) | k
> Your future self | Last few. Then tea.
--
@ DCM’s Office | Thank you | For everything this week. | a
! Your future self | Inbox zero. I am framing this one.
! Home | proud of you. come home. soup
`;

export type Fate = 'd' | 'a' | 'r' | 'f' | 'k';

export interface DeskMail {
  from: string;
  subj: string;
  snip: string;
  fate: Fate;
  reply: string;
  clip: boolean;
}

export interface DeskPing {
  from: string;
  text: string;
}

export interface DeskChapter {
  title: string;
  note: string;
  status: string;
  t: number;
}

/** Timeline event kinds: a mail arrives, is read, selected / unselected, flagged, deleted, archived or replied to; a ping is typed / arrives; a chapter begins. */
export type DeskEvKind = 'mail' | 'read' | 'sel' | 'unsel' | 'flag' | 'del' | 'arch' | 'reply' | 'typing' | 'ping' | 'chapter';

export interface DeskEv {
  t: number;
  k: DeskEvKind;
  i: number;
}

export interface DeskStory {
  mails: DeskMail[];
  pings: DeskPing[];
  chapters: DeskChapter[];
  events: DeskEv[];
  /** Seconds before the story loops. */
  loop: number;
}

interface Burst {
  mails: number[];
  pings: number[];
}

/** Small deterministic PRNG, so the day runs the same way every time. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Parses the script and lays out the two-hour timeline. */
export function buildDeskStory(): DeskStory {
  const mails: DeskMail[] = [];
  const pings: DeskPing[] = [];
  const finale: number[] = [];
  const chapters: Array<{ title: string; note: string; status: string; bursts: Burst[] }> = [];
  const immediate = new Set<number>();
  for (const raw of SCRIPT.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const ch = chapters[chapters.length - 1];
    const parts = line.slice(1).split('|').map((s) => s.trim());
    if (line[0] === '#') chapters.push({ title: parts[0], note: parts[1].split(' / ').join('\n'), status: parts[2], bursts: [] });
    else if (line === '--') ch.bursts.push({ mails: [], pings: [] });
    else if (line[0] === '@') {
      const f = parts[3] || 'k';
      const lower = f.toLowerCase() as Fate;
      if (f !== lower) immediate.add(mails.length);
      const clip = parts[1].startsWith('+');
      ch.bursts[ch.bursts.length - 1].mails.push(mails.length);
      mails.push({ from: parts[0], subj: clip ? parts[1].slice(1) : parts[1], snip: parts[2] || '', fate: lower, reply: parts[4] || '', clip });
    } else if (line[0] === '>' || line[0] === '!') {
      if (line[0] === '!') finale.push(pings.length);
      else ch.bursts[ch.bursts.length - 1].pings.push(pings.length);
      pings.push({ from: parts[0], text: parts[1] });
    }
  }

  const rnd = prng(0xd35c12);
  const events: DeskEv[] = [];
  const ev = (t: number, k: DeskEvKind, i: number) => events.push({ t: Math.round(t * 10) / 10, k, i });
  const out: DeskChapter[] = [];
  // a simulation of the inbox while laying out, so triage always picks mail that is really there
  const pending: number[] = []; // arrived, not yet dealt with (oldest first)
  const done: number[] = []; // dealt with but still in the inbox: flagged, replied, kept (oldest first)
  const unread = new Set<number>();
  const inbox: number[] = []; // newest first, as on screen
  const age = new Map<number, number>(); // burst number each mail arrived in
  let burstNo = 0;
  let t = 0;
  let tt = 0;
  const act = (id: number) => {
    const fate = mails[id].fate;
    ev(tt, 'sel', id);
    unread.delete(id);
    const k: DeskEvKind = fate === 'd' ? 'del' : fate === 'a' ? 'arch' : fate === 'r' ? 'reply' : fate === 'f' ? 'flag' : 'unsel';
    ev(tt + 1.5, k, id);
    if (k === 'reply' || k === 'flag') ev(tt + 3, 'unsel', id);
    if (fate === 'r' || fate === 'f' || fate === 'k') done.push(id);
    else inbox.splice(inbox.indexOf(id), 1);
    const p = pending.indexOf(id);
    if (p >= 0) pending.splice(p, 1);
    tt += 3.4 + rnd() * 1.6;
  };
  const archiveDone = (n: number) => {
    for (let s = 0; s < n && done.length; s++) {
      const id = done.shift()!;
      ev(tt, 'arch', id);
      inbox.splice(inbox.indexOf(id), 1);
      tt += 1.1 + rnd() * 0.5;
    }
  };

  chapters.forEach((c, ci) => {
    out.push({ title: c.title, note: c.note, status: c.status, t: Math.round(t * 10) / 10 }); // as its event is timed, so a seek to it lands in it
    ev(t, 'chapter', ci);
    t += 9;
    const last = ci === chapters.length - 1;
    c.bursts.forEach((b, bi) => {
      let x = t;
      for (const id of b.mails) {
        ev(x, 'mail', id);
        unread.add(id);
        inbox.unshift(id);
        age.set(id, burstNo);
        if (!immediate.has(id)) pending.push(id);
        x += 1.0 + rnd() * 0.9;
      }
      let pt = t + 3 + rnd() * 2;
      for (const p of b.pings) {
        ev(pt - 1.8, 'typing', p);
        ev(pt, 'ping', p);
        pt += 7 + rnd() * 5;
      }
      tt = x + 3.5;
      for (const id of b.mails) if (immediate.has(id)) act(id);
      // then one or two items near the top of the list, where they can be seen (people answer the newest first)
      const n = last ? 3 : pending.length > 7 ? 2 : pending.length > 0 ? 1 + (rnd() < 0.35 ? 1 : 0) : 0;
      for (let s = 0; s < n; s++) {
        const top = inbox.slice(0, 6).filter((id) => pending.includes(id));
        if (!top.length) break;
        act(top[Math.floor(rnd() * top.length)]);
      }
      // and anything that has waited too long is dealt with further down
      if (pending.length && burstNo - age.get(pending[0])! > 5) act(pending[0]);
      // follow-ups that are finished get archived, oldest first, so the inbox breathes instead of growing
      const lastBurst = last && bi === c.bursts.length - 1;
      if (lastBurst) {
        while (pending.length) act(pending[0]);
        archiveDone(done.length);
      } else archiveDone(Math.min(last ? 3 : 2, Math.max(0, done.length - (last ? 2 : 8))));
      const gap = last ? 62 + rnd() * 30 : 64 + rnd() * 54;
      // a quiet read in the lull: the unread count drifts
      const quiet = pending.filter((id) => unread.has(id) && !b.mails.includes(id));
      if (quiet.length) {
        const id = quiet[Math.floor(rnd() * quiet.length)];
        unread.delete(id);
        ev(t + gap * (0.45 + rnd() * 0.2), 'read', id);
      }
      if (lastBurst) {
        let ft = tt + 4;
        for (const p of finale) {
          ev(ft - 1.8, 'typing', p);
          ev(ft, 'ping', p);
          ft += 9;
        }
        t = ft + 100; // inbox zero, savored, before the morning starts again
      } else t += gap;
      burstNo++;
    });
  });
  events.sort((a, b) => a.t - b.t);
  return { mails, pings, chapters: out, events, loop: t };
}
