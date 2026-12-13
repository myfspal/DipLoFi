/* DipLoFi v3 · Vision B "Departures" · static prototype.
   One page, five states chosen by ?s=arrive|playing|tune|passport|mini.
   ?still=1 (and prefers-reduced-motion) settles every flap at once. */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ data
     Copied from src/state.ts (GENRES, GENRE_ORDER, TASKINGS) and
     src/dispatches.ts. Nothing here is invented station copy. */
  const STATIONS = [
    { id: 'lofi', name: 'Lo-Fi Study', post: 'The Chancery Desk', bpm: 78, scene: 'studyWindow', tagline: 'Swung boom-bap, dusty keys, upright bass and tape hiss for cable drafting.' },
    { id: 'piano', name: 'Felt Piano', post: 'The Residence Salon', bpm: 66, scene: 'cloudSea', tagline: 'Unhurried solo felt piano. No drums, no words — just room to think.' },
    { id: 'bossa', name: 'Bossa Nova', post: 'Consulate Veranda', bpm: 68, scene: 'tropicalCoast', tagline: 'Nylon guitar, brushed percussion and a flute or tenor sax that never raises its voice.' },
    { id: 'tropical', name: 'Tropical House', post: 'Island Post', bpm: 106, scene: 'tropicalCoast', tagline: 'Wooden marimba, acoustic guitar, pan flute and a four-on-the-floor sea breeze.' },
    { id: 'indie', name: 'Melodic House', post: 'BCL Drafting', bpm: 122, scene: 'endlessRange', tagline: 'Rolling analog bass, long breathing pads, warm piano chords and slow builds toward the horizon.' },
    { id: 'stutter', name: 'Stutter Electronic', post: 'Control Officer Cascade', bpm: 150, scene: 'neonCity', tagline: 'Half-time snares, pitched vocal chops and supersaw chords that pump into big-sky drops.' },
    { id: 'synthwave', name: 'Synthwave', post: 'Night Cable ’84', bpm: 104, scene: 'rainCorridor', tagline: 'Gated snares, octave bass and neon rain corridors stretching forever.' },
    { id: 'liquid', name: 'Liquid Drum & Bass', post: 'Country Team Prep', bpm: 174, scene: 'nightTrain', tagline: '174 BPM rolling breaks, warm sub and soulful keys — fast hands, calm head.' },
    { id: 'garage', name: 'Future Garage', post: 'Night Duty Officer', bpm: 132, scene: 'rainCorridor', tagline: 'Shuffled two-step, deep sub and ghostly voices through neon rain.' },
    { id: 'dub', name: 'Dub Techno', post: 'The Back Channel', bpm: 120, scene: 'deepField', tagline: 'One chord, endless echoes. Hypnotic pulse for deep analysis.' },
    { id: 'ambient', name: 'Space Ambient', post: 'Orbital Attaché', bpm: 64, scene: 'deepField', tagline: 'Haunting slow-motion analog arps, cosmic brass swells and uncharted starlight.' },
    { id: 'zen', name: 'Zen Garden', post: 'The Tea Protocol', bpm: 60, scene: 'cascadeValley', tagline: 'Koto, bamboo flute, a far-off drum. Composure, rendered in pentatonic.' },
    { id: 'chiptune', name: '8-Bit Quest', post: 'Side-Quest Desk', bpm: 102, scene: 'pixelForest', tagline: 'Pulse-wave leads, triangle bass, noise-channel drums and frame-fast arpeggios.' },
    { id: 'jazz', name: 'Café Jazz', post: 'National Day Reception', bpm: 100, scene: 'residence', tagline: 'Brushes on the snare, a walking bass, and a different soloist working the room each set.' },
    { id: 'downtempo', name: 'Downtempo', post: 'Surprise CODEL', bpm: 90, scene: 'nightTrain', tagline: 'Heavy slow breaks, a gliding sub and strings with something to hide.' },
    { id: 'packout', name: 'PCS Packout', post: 'Last Night at Post', bpm: 88, scene: 'packout', tagline: 'Fingerpicked steel strings, a cajón on bare floorboards and a half-packed house that rings a little.' },
  ];
  const TASKINGS = [
    ['Urgent Cable', 'Due in an hour. Fast, steady, no surprises.'],
    ['Deep Analysis', 'One long thought, held.'],
    ['Language Study', 'No voices to compete with the vocabulary.'],
    ['Ops Center Night Shift', 'Awake at 3 a.m. in a rain-lit megacity.'],
    ['Talking Points Sprint', 'Momentum, with a drop for every bullet.'],
    ['Staffer on Duty', 'On call from the beach. Do Not Disturb off. Vibes on.'],
    ['Long-Haul Flight', 'Fourteen hours, window seat, orbital calm.'],
    ['Inbox Zero Push', 'Triage at speed. Delete without remorse.'],
    ['Visa Line Patience', 'The queue is long. You are calm.'],
    ['Post-Briefing Decompression', 'The meeting is over. Breathe out.'],
    ['National Day Reception', 'Canapés, small talk, a quartet in the corner.'],
    ['Surprise CODEL', 'Wheels down in ninety minutes. Nobody panic.'],
    ['PCS Packout', 'The movers arrive at eight. The coffee maker is already in a crate.'],
  ];
  const DISPATCH = {
    synthwave: 'The decade is over. The gated snare remains accredited.',
    liquid: 'The country team meets in ten minutes. The breakbeat has already arrived.',
    garage: 'Night duty officer’s log, 02:14. Rain. Nothing to report.',
    lofi: 'Rain on the Chancery window. Cable half-drafted. Perfect.',
  };

  /* Tile counts: the longest real string in each column, so nothing ever truncates.
     "Liquid Drum & Bass" and "Stutter Electronic" are 18; "Control Officer Cascade" is 23;
     "Post-Briefing Decompression" is 27. */
  const N_DEST = 18, N_POST = 23, N_TASK = 27, N_TIME = 5;

  const qs = new URLSearchParams(location.search);
  const STATE = ['arrive', 'playing', 'tune', 'passport', 'mini', 'purpose'].includes(qs.get('s')) ? qs.get('s') : 'arrive';
  const STILL = qs.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PHONE = matchMedia('(max-width: 640px)').matches;
  const byId = (id) => STATIONS.find((s) => s.id === id);

  document.documentElement.dataset.state = STATE;
  if (STILL) document.documentElement.dataset.still = '1';

  /* --------------------------------------------------------------- helpers */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function tile(c) {
    const blank = c === ' ';
    const cls = 't' + (blank ? ' b' : '') + (c === 'W' ? ' w' : '') + (c === '&' || c === 'M' ? ' m' : '');
    return `<span class="${cls}" aria-hidden="true"><i>${blank ? '' : esc(c)}</i></span>`;
  }
  /** A row of split-flap tiles. n is the fixed tile count; the readable text is kept for assistive tech. */
  function flap(text, n, cls) {
    const up = String(text).toUpperCase();
    const chars = Array.from(up.padEnd(n, ' ')).slice(0, n);
    return `<span class="flap ${cls || ''}" data-n="${n}"><span class="sr">${esc(text)}</span>${chars.map(tile).join('')}</span>`;
  }
  /** A word flap: one wide tile carrying a whole phrase, as real boards use for remarks. */
  const plate = (text, cls) => `<span class="plate ${cls || ''}"><i>${esc(text)}</i></span>`;

  const FLIP_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&-:·’';
  function setTile(t, c) {
    t.className = 't' + (c === ' ' ? ' b' : '') + (c === 'W' ? ' w' : '') + (c === '&' || c === 'M' ? ' m' : '');
    t.firstElementChild.textContent = c === ' ' ? '' : c;
  }
  /** The signature interaction: tiles flip through characters to the new text, cascading left to right.
      Only called when something has actually changed; about 600 ms for an 18-tile row. */
  function flipTo(el, text) {
    if (!el) return;
    const n = +el.dataset.n;
    const target = Array.from(String(text).toUpperCase().padEnd(n, ' ')).slice(0, n);
    el.querySelector('.sr').textContent = text;
    el.querySelectorAll('.t').forEach((t, i) => {
      const cur = t.firstElementChild.textContent || ' ';
      const to = target[i];
      if (cur === to) return;
      if (STILL) { setTile(t, to); return; }
      const steps = 3 + (i % 4);
      const from = Math.max(0, FLIP_CHARS.indexOf(cur));
      let k = 0;
      setTimeout(function tick() {
        k += 1;
        setTile(t, k >= steps ? to : FLIP_CHARS[(from + k * 7 + i) % FLIP_CHARS.length]);
        t.classList.remove('flip');
        void t.offsetWidth;
        t.classList.add('flip');
        if (k < steps) setTimeout(tick, 38);
      }, i * 22);
    });
  }

  /* Icons: one 24px grid, 1.75 stroke, round joins. */
  const svg = (d, extra) => `<svg class="ic" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" ${extra || ''}>${d}</svg>`;
  const IC = {
    play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>'),
    pause: svg('<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3"/>'),
    prev: svg('<path d="M17.5 6l-8 6 8 6zM6.5 6v12"/>'),
    next: svg('<path d="M6.5 6l8 6-8 6zM17.5 6v12"/>'),
    vol: svg('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9.5a3.5 3.5 0 010 5M18 7a7 7 0 010 10"/>'),
    mute: svg('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    chev: svg('<path d="M9.5 6l6 6-6 6"/>'),
    back: svg('<path d="M10 7l-5 5 5 5M5 12h10a4 4 0 014 4v1"/>'),
    pip: svg('<rect x="3" y="5" width="18" height="14" rx="1.5"/><rect x="12" y="11.5" width="6.5" height="5" rx=".75" fill="currentColor" stroke="none"/>'),
    passport: svg('<rect x="5" y="3" width="14" height="18" rx="1.5"/><circle cx="12" cy="10" r="3"/><path d="M9 16.5h6"/>'),
    timer: svg('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M9.5 3h5"/>'),
    scene: svg('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 16l5-5 4 4 3-3 6 5"/>'),
    copy: svg('<rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/><path d="M5 15.5v-9A1.5 1.5 0 016.5 5h9"/>'),
    shift: `<svg class="ic-shift" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 1.5L1.5 6.5h2.5v4h4v-4h2.5z"/></svg>`,
  };
  const screws = '<span class="screw tl"></span><span class="screw tr"></span><span class="screw bl"></span><span class="screw br"></span>';
  const keyLabel = (i) => (i < 10 ? `<span class="kb"><span class="sr">Key </span>${(i + 1) % 10}</span>` : `<span class="kb"><span class="sr">Shift </span>${IC.shift}${i - 9}</span>`);

  /* ------------------------------------------------------- shared furniture */
  /** The signed corner: the cable code, in the same corner of every screen, like a flight number. */
  function corner() {
    return `
    <button class="corner board" type="button" title="Cable code 26-DUBLIN-3592. The same code always composes the same mix. Press to copy a link.">
      <span class="rod l"></span><span class="rod r"></span>
      <span class="corner-label">Cable code</span>
      ${flap('DLF 3592 · Dublin', 17, 'f-corner')}
      <span class="sr">Copy a link to this mix</span>
    </button>`;
  }

  function levelBar(filled, total, cls) {
    let out = '';
    for (let i = 0; i < total; i += 1) out += `<span class="lt${i < filled ? ' on' : ''}"></span>`;
    return `<span class="bar ${cls || ''}" aria-hidden="true">${out}</span>`;
  }

  /** The gate display: what the board retracts to once the listener is settled. */
  function strip(o) {
    const st = byId(o.station);
    const live = o.playing ? ' live' : '';
    return `
    <footer class="board strip" aria-label="Player">
      <div class="strip-rail">
        <span class="colh">Remarks</span>
        ${plate(o.status || (o.playing ? 'Now playing' : 'On call'), 'status')}
        <p class="dispatch" aria-live="polite">${esc(o.dispatch || '')}</p>
        <p class="maker"><b>DipLoFi</b> Embassy Focus Frequency</p>
      </div>
      <div class="strip-main">
        <div class="transport">
          <button class="key ik" type="button" data-act="prev" aria-label="Previous station">${IC.prev}</button>
          <button class="key ik big" type="button" data-act="toggle" aria-label="${o.playing ? 'Pause' : 'Play'}">${o.playing ? IC.pause : IC.play}</button>
          <button class="key ik" type="button" data-act="next" aria-label="Next station">${IC.next}</button>
        </div>
        <div class="s-time">
          <span class="colh ph">${esc(o.timeShort)}</span>
          ${flap(o.time, N_TIME, 'f-main' + live)}
          <span class="under">${esc(o.timeLabel)}</span>
        </div>
        <div class="s-dest">
          ${flap(st.name, N_DEST, 'f-main f-name' + live)}
          <span class="colh ph">Post</span>
          ${flap(st.post, N_POST, 'f-sub f-post')}
        </div>
        <div class="s-vol">
          <button class="key ik" type="button" aria-label="Mute">${IC.vol}</button>
          <span class="vol-col" role="slider" tabindex="0" aria-label="Volume" aria-valuemin="0" aria-valuemax="10" aria-valuenow="7">${levelBar(7, 10, 'vol')}<span class="under">Volume</span></span>
        </div>
        <nav class="s-keys" aria-label="Panels">
          <button class="key tk" type="button" data-go="tune" aria-pressed="${o.active === 'departures'}"><b>Departures</b><span>16 stations</span></button>
          <button class="key tk" type="button" data-go="tune" aria-pressed="${o.active === 'mix'}"><b>Mix</b><span>shape the sound</span></button>
          <button class="key tk" type="button" data-act="more" aria-expanded="false" aria-pressed="${o.active === 'more'}"><b>More</b><span>sprint, passport</span></button>
        </nav>
      </div>
      ${screws}
    </footer>`;
  }

  /** The MORE panel: four rows, the rest one step further in. */
  function morePanel(focusMini) {
    const row = (icon, title, sub, attr, cls) => `
      <button class="more-row ${cls || ''}" type="button" ${attr || ''}>
        ${icon}<span class="more-text"><b>${title}</b><span>${sub}</span></span>${IC.chev}
      </button>`;
    return `
    <div class="board more-panel" id="more" role="group" aria-label="More">
      <h2 class="b-title">More</h2>
      ${row(IC.timer, 'Drafting Sprint', 'A work timer with a break: 25/5, 50/10, 15/3 or 90/15.')}
      ${row(IC.passport, 'Diplomatic Passport', 'Where you have listened, kept only in this browser.', 'data-go="passport"')}
      ${row(IC.pip, 'Mini player', 'Sends the player on TDY (temporary duty) to a small window that stays on top of your other work.', 'data-go="mini"', focusMini ? 'is-shown' : '')}
      ${row(IC.scene, 'Scene and atmosphere', 'The view outside, time of day, rain, café murmur, jet cabin.')}
      ${screws}
    </div>`;
  }

  /* ----------------------------------------------------------------- arrive */
  function arrive() {
    const s = byId('lofi');
    const teaser = [1, 2, 3].map((i) => {
      const t = STATIONS[i];
      return `<li><button class="row t-row" type="button" data-go="playing" aria-label="Play ${esc(t.name)}, ${esc(t.post)}">
        ${flap(t.name, N_DEST, 'f-list')}${plate(t.post, 'p-post')}${IC.chev}</button></li>`;
    }).join('');
    return `
    <main class="arrive">
      <section class="board hang a-board" aria-label="DipLoFi departures">
        <span class="rod l"></span><span class="rod r"></span>
        <header class="a-head">
          <h1 class="brand">${flap('DipLoFi', 7, 'f-brand')}</h1>
          <p class="lead">A focus radio for long days at post, composed live in your browser with nothing streamed.</p>
        </header>
        <div class="feature">
          <div class="f-cell fc-time"><span class="colh">Time</span>${flap('21:47', N_TIME, 'f-feat')}</div>
          <div class="f-cell fc-dest"><span class="colh">Destination</span>${flap(s.name, N_DEST, 'f-feat')}</div>
          <div class="f-cell fc-post"><span class="colh">Post</span>${flap(s.post, N_POST, 'f-featsub')}</div>
          <div class="f-cell fc-rem"><span class="colh">Remarks</span><p class="remark">${esc(s.tagline)}</p></div>
          <button class="play-key" type="button" data-go="playing">
            ${IC.play}<b>Play</b><span>Board now</span>
          </button>
        </div>
        <ul class="teaser" aria-label="Three more of the sixteen stations">${teaser}</ul>
        <nav class="choices" aria-label="Other ways to start">
          <button type="button" data-go="tune"><b>All 16 departures</b><span class="long">every station on one board</span><span class="short">every station</span></button>
          <button type="button" data-go="purpose"><b>Purpose of travel</b><span class="long">pick by the task in front of you</span><span class="short">pick by task</span></button>
          <button type="button" data-go="playing"><b>Today’s Duty Officer mix</b><span class="long">one mix a day, the same for everyone</span><span class="short">one mix a day</span></button>
        </nav>
        ${screws}
      </section>
      ${corner()}
    </main>`;
  }

  /* ---------------------------------------------------------------- playing */
  function playing() {
    const id = PHONE ? 'liquid' : 'synthwave';
    return `
    <main class="playing">
      <h1 class="sr">DipLoFi, now playing</h1>
      ${corner()}
      ${morePanel(false)}
      ${strip({ station: id, playing: true, time: '18:42', timeLabel: 'left in this sprint (25/5)', timeShort: 'Sprint 25/5', dispatch: DISPATCH[id], active: '' })}
    </main>`;
  }

  /* ------------------------------------------------------------------- tune */
  function depRow(s, i, current) {
    const on = s.id === current;
    return `<li><button class="row d-row${on ? ' on' : ''}" type="button" data-station="${s.id}" ${on ? 'aria-current="true"' : ''}>
      ${keyLabel(i)}
      ${flap(s.name, N_DEST, 'f-list' + (on ? ' live' : ''))}
      ${plate(s.post, 'p-post')}
      <span class="d-rem">${on ? plate('Now playing', 'p-rem') : ''}</span>
    </button></li>`;
  }
  function depBlocks(list, offset, current) {
    let out = '';
    for (let b = 0; b < list.length; b += 4) {
      out += `<ul class="block">${list.slice(b, b + 4).map((s, i) => depRow(s, offset + b + i, current)).join('')}</ul>`;
    }
    return out;
  }
  function ctl(name, value, filled, ends, text) {
    return `
    <div class="ctl${ends ? ' has-ends' : ''}" role="slider" tabindex="0" aria-label="${esc(name)}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${filled}" aria-valuetext="${esc(text || String(value))}">
      <span class="ctl-name">${esc(name)}</span>
      ${levelBar(filled, 10, 'mixbar')}
      ${flap(String(value).padStart(3, ' '), 3, 'f-num')}
      ${ends ? `<span class="ctl-ends" aria-hidden="true"><span>${esc(ends[0])}</span><span>${esc(ends[1])}</span></span>` : ''}
    </div>`;
  }
  function tune() {
    const cur = PHONE ? 'garage' : 'liquid';
    const st = byId(cur);
    const colHead = '<div class="colheads" aria-hidden="true"><span>Key</span><span>Destination</span><span>Post</span><span>Remarks</span></div>';
    const board = `
      <section class="board dep-board${PHONE ? ' has-seg' : ''}" aria-label="Departures: all sixteen stations">
        <header class="b-head">
          <h2 class="b-title">Departures</h2>
          <p class="b-note">Sixteen stations. Pick a row${PHONE ? '' : ', or press its key'}.</p>
          ${PHONE ? `<span class="seg" role="tablist" aria-label="Panel"><button class="key" role="tab" aria-selected="true" type="button">Departures</button><button class="key" role="tab" aria-selected="false" type="button">Mix</button></span>` : ''}
          <button class="key ik close" type="button" data-go="playing" aria-label="Close the board">${IC.close}</button>
        </header>
        <div class="dep-cols">
          <div class="dep-col">${colHead}${depBlocks(STATIONS.slice(0, 8), 0, cur)}</div>
          <div class="dep-col">${colHead}${depBlocks(STATIONS.slice(8), 8, cur)}</div>
        </div>
        <footer class="announce">
          <span class="colh">Remarks</span>
          <p id="announce"><b>${esc(st.name)}.</b> ${esc(st.tagline)}</p>
        </footer>
        ${screws}
      </section>`;
    const mix = `
      <section class="board mix-board" aria-label="Mix">
        <header class="b-head">
          <h2 class="b-title">Mix</h2>
        </header>
        <h3 class="grp">Shape</h3>
        ${ctl('Energy', 80, 8, ['calm', 'driving'], '80, toward driving')}
        ${ctl('Journey', 65, 7, ['steady loop', 'rises & falls'], '65, toward rises and falls')}
        ${ctl('Tone', 40, 4, ['cozy', 'crisp'], '40, toward cozy')}
        ${ctl('Tempo', 174, 7, ['164 BPM', '178 BPM'], '174 beats per minute')}
        <h3 class="grp">Layers</h3>
        ${ctl('Voices', 46, 5)}
        ${ctl('Lead melody', 66, 7)}
        ${ctl('Chords & keys', 72, 7)}
        ${ctl('Bass', 72, 7)}
        ${ctl('Drums', 74, 7)}
        <button class="row more-mix" type="button"><span><b>Atmosphere, lock and mutate</b><span>rain, jet cabin, café; freeze a layer</span></span>${IC.chev}</button>
        ${screws}
      </section>`;
    return `
    <main class="tune">
      <h1 class="sr">DipLoFi: choose a station and adjust the mix</h1>
      ${corner()}
      <div class="tune-wrap">${board}${PHONE ? '' : mix}</div>
      ${strip({ station: cur, playing: true, time: '21:47', timeLabel: 'local time', timeShort: 'Local time', dispatch: DISPATCH[cur], active: 'departures' })}
    </main>`;
  }

  /* Purpose of travel: the thirteen taskings on the same board (not one of the nine screenshots). */
  function purpose() {
    const rows = (list) => {
      let out = '';
      for (let b = 0; b < list.length; b += 4) {
        out += `<ul class="block">${list.slice(b, b + 4).map((t) => `<li><button class="row p-row" type="button" data-go="playing">${flap(t[0], N_TASK, 'f-list')}<span class="p-blurb">${esc(t[1])}</span></button></li>`).join('')}</ul>`;
      }
      return out;
    };
    return `
    <main class="tune purpose">
      <h1 class="sr">DipLoFi: pick by purpose of travel</h1>
      ${corner()}
      <div class="tune-wrap">
        <section class="board dep-board" aria-label="Purpose of travel: thirteen taskings">
          <header class="b-head">
            <h2 class="b-title">Purpose of travel</h2>
            <p class="b-note">Thirteen taskings. Each one picks a station, a mix and a view for the job.</p>
            <button class="key ik close" type="button" data-go="arrive" aria-label="Close the board">${IC.close}</button>
          </header>
          <div class="dep-cols"><div class="dep-col">${rows(TASKINGS.slice(0, 8))}</div><div class="dep-col">${rows(TASKINGS.slice(8))}</div></div>
          ${screws}
        </section>
      </div>
      ${strip({ station: 'lofi', playing: false, time: '21:47', timeLabel: 'local time', timeShort: 'Local time', dispatch: 'Opening of business. Coffee has been tasked.', active: '' })}
    </main>`;
  }

  /* --------------------------------------------------------------- passport */
  const INK = { indigo: '#2b3d7c', oxblood: '#8f2d2a', green: '#25604c', violet: '#5b3a72', black: '#2a2622' };
  let uid = 0;
  const fit = (text, max, width) => Math.min(max, width / (text.length * 0.5));

  /** Entry stamp: ADMITTED · post title · date, in one of four invented frames. */
  function entryStamp(s, date, shape, ink, rot, dx, dy) {
    const post = s.post.toUpperCase();
    const fs = fit(post, 13.5, shape === 'oval' ? 92 : shape === 'hex' ? 88 : 104);
    let frame = '';
    if (shape === 'rect') frame = '<rect x="3" y="5" width="118" height="66" rx="2" stroke-width="2.2"/><rect x="7" y="9" width="110" height="58" rx="1" stroke-width=".8"/>';
    if (shape === 'oval') frame = '<ellipse cx="62" cy="38" rx="59" ry="34" stroke-width="2.2"/><ellipse cx="62" cy="38" rx="54" ry="29.5" stroke-width=".8"/>';
    if (shape === 'hex') frame = '<path d="M20 4h84l18 34-18 34H20L2 38z" stroke-width="2.2"/><path d="M23 9h78l15.5 29L101 67H23L7.500 38z" stroke-width=".8"/>';
    if (shape === 'oct') frame = '<path d="M14 5h96l11 11v44l-11 11H14L3 60V16z" stroke-width="2.2"/><path d="M3 27h118M3 50h118" stroke-width=".8"/>';
    return `
    <svg class="stamp" viewBox="0 0 124 76" width="124" height="76" style="--rot:${rot}deg;--dx:${dx}px;--dy:${dy}px;color:${INK[ink]}" role="img" aria-label="Admitted, ${esc(s.post)}, ${date}">
      <g filter="url(#ink-${uid++ % 2 ? 'a' : 'b'})" fill="none" stroke="currentColor">
        ${frame}
        <g fill="currentColor" stroke="none" text-anchor="middle" font-family="Barlow Condensed" font-weight="600">
          <text x="62" y="23" font-size="9.5" letter-spacing="2.4">ADMITTED</text>
          <text x="62" y="${shape === 'oct' ? 43.5 : 42}" font-size="${fs.toFixed(1)}" letter-spacing=".4">${esc(post)}</text>
          <text x="62" y="${shape === 'oct' ? 63 : 58}" font-size="10" letter-spacing="1.2">${date}</text>
        </g>
      </g>
    </svg>`;
  }
  /** Round date stamp for a cable-code city. */
  function cityStamp(city, date, ink, rot, x, y) {
    const id = 'arc' + uid++;
    const fs = fit(city, 12, 80);
    return `
    <svg class="stamp city" viewBox="0 0 88 88" width="76" height="76" style="--rot:${rot}deg;left:${x};top:${y};color:${INK[ink]}" role="img" aria-label="${city}, ${date}">
      <defs><path id="${id}t" d="M14 44a30 30 0 0160 0"/><path id="${id}b" d="M10.500 44a33.500 33.500 0 0067 0"/></defs>
      <g filter="url(#ink-${uid % 2 ? 'a' : 'b'})" fill="none" stroke="currentColor">
        <circle cx="44" cy="44" r="40.500" stroke-width="2"/><circle cx="44" cy="44" r="22" stroke-width=".8"/>
        <path d="M22 44h44" stroke-width=".8"/>
        <g fill="currentColor" stroke="none" text-anchor="middle" font-family="Barlow Condensed" font-weight="600">
          <text font-size="${fs.toFixed(1)}" letter-spacing="1.5"><textPath href="#${id}t" startOffset="50%">${city}</textPath></text>
          <text font-size="7.5" letter-spacing="1.6"><textPath href="#${id}b" startOffset="50%">CABLE · PASSED THROUGH</textPath></text>
          <text x="44" y="40.500" font-size="9.5" letter-spacing=".6">${date.slice(0, 6)}</text>
          <text x="44" y="54.500" font-size="9.5" letter-spacing=".6">${date.slice(7)}</text>
        </g>
      </g>
    </svg>`;
  }
  /** Endorsement: a small boxed stamp with the reason it was earned written beside it. */
  function endorsement(lines, why, ink, rot) {
    const w = 150, h = lines.length > 1 ? 40 : 28;
    const longest = lines.reduce((a, b) => (a.length > b.length ? a : b));
    const fs = fit(longest, 13, 132);
    return `
    <li class="endo">
      <svg class="stamp" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="--rot:${rot}deg;color:${INK[ink]}" role="img" aria-label="${esc(lines.join(' '))}">
        <g filter="url(#ink-${uid++ % 2 ? 'a' : 'b'})" fill="none" stroke="currentColor">
          <rect x="2" y="2" width="${w - 4}" height="${h - 4}" stroke-width="2"/>
          <g fill="currentColor" stroke="none" text-anchor="middle" font-family="Barlow Condensed" font-weight="600" font-size="${fs.toFixed(1)}" letter-spacing=".8">
            ${lines.map((l, i) => `<text x="${w / 2}" y="${lines.length > 1 ? 17 + i * 14 : 19}">${esc(l)}</text>`).join('')}
          </g>
        </g>
      </svg>
      <span class="why">${esc(why)}</span>
    </li>`;
  }

  function passport() {
    const heard = {
      lofi: ['02 NOV 2026', 'rect', 'indigo', -4, 0, 2], piano: ['03 NOV 2026', 'oval', 'oxblood', 3, -2, 0],
      bossa: ['07 NOV 2026', 'hex', 'green', -2, 3, 4], synthwave: ['11 NOV 2026', 'oct', 'violet', 5, 4, -3],
      liquid: ['19 NOV 2026', 'rect', 'oxblood', 2, -3, 5], garage: ['21 NOV 2026', 'oval', 'indigo', -6, 2, 1],
      dub: ['28 NOV 2026', 'oct', 'green', 3, -4, -2], zen: ['06 DEC 2026', 'hex', 'indigo', -3, 0, 3],
      jazz: ['13 DEC 2026', 'rect', 'violet', 4, 3, -1],
    };
    const slots = STATIONS.map((s) => {
      const h = heard[s.id];
      return h
        ? `<li class="slot got"><span class="slot-name">${esc(s.name)}</span>${entryStamp(s, h[0], h[1], h[2], h[3], h[4], h[5])}</li>`
        : `<li class="slot bid"><span class="slot-name"><b>Bid list</b></span><span class="ruled" aria-hidden="true"></span><span class="slot-post">${esc(s.name)}</span></li>`;
    }).join('');
    const cities = PHONE
      ? cityStamp('DUBLIN', '13 DEC 2026', 'oxblood', -12, '152px', '114px') + cityStamp('KYOTO', '19 NOV 2026', 'green', 9, '120px', '316px') +
        cityStamp('NAIROBI', '28 NOV 2026', 'violet', -7, '104px', '512px') + cityStamp('LISBON', '07 NOV 2026', 'indigo', 14, '128px', '716px')
      : cityStamp('DUBLIN', '13 DEC 2026', 'oxblood', -12, '356px', '10px') + cityStamp('KYOTO', '19 NOV 2026', 'green', 9, '196px', '96px') +
        cityStamp('NAIROBI', '28 NOV 2026', 'violet', -7, '318px', '182px') + cityStamp('LISBON', '07 NOV 2026', 'indigo', 14, '72px', '266px') +
        cityStamp('SUVA', '06 DEC 2026', 'oxblood', 6, '338px', '270px');
    const endos = [
      endorsement(['CANCELLED', 'WITHOUT PREJUDICE'], 'Skipped a station within ten seconds.', 'oxblood', -3),
      endorsement(['HARDSHIP', 'DIFFERENTIAL 25%'], 'Ten hours between midnight and five.', 'indigo', 2),
      endorsement(['HANDSHAKE ACCEPTED'], 'Opened a mix someone shared.', 'green', -1.5),
      endorsement(['CLEARED BY: EVERYONE'], 'Locked chords, beat and melody at once.', 'violet', 2.5),
      endorsement(['R&R TAKEN'], 'Sat through a whole break.', 'green', -2.5),
      endorsement(['LANGUAGE-QUALIFIED 3/3'], 'Three hours of Language Study.', 'indigo', 1.5),
    ].join('');
    /* Duty roster: share of listening by hour of day, 0–5 tiles. */
    const hours = [4, 3, 2, 1, 0, 0, 0, 1, 2, 3, 2, 1, 0, 1, 2, 2, 1, 0, 0, 1, 3, 5, 5, 4];
    const roster = hours.map((v, h) => `<span class="hr" style="--v:${v}">${[4, 3, 2, 1, 0].map((r) => `<span class="lt${r < v ? ' on' : ''}"></span>`).join('')}<span class="hr-n">${h % 6 === 0 ? String(h).padStart(2, '0') : ''}</span></span>`).join('');
    const ranks = [['Third Secretary', '0 h'], ['Second Secretary', '10 h'], ['First Secretary', '50 h'], ['Counselor', '150 h'], ['Minister-Counselor', '400 h'], ['Chargé d’Affaires, a.i.', '800 h'], ['Ambassador Extraordinary and Plenipotentiary', '1,500 h']];
    const ladder = `<ol class="ranks" aria-label="Ranks, earned by hours in service">${ranks.map((r, i) => `<li class="${i < 2 ? 'on' : ''}${i === 1 ? ' cur' : ''}">${esc(r[0])} <span>${r[1]}</span></li>`).join('')}</ol>`;
    const mrz = ['P<DLF<LISTENER<<THE', '26DUBLIN3592<<0412H<<09P16<<037S<<006T'].map((l) => l.padEnd(44, '<'));
    return `
    <main class="passport">
      <h1 class="sr">Diplomatic Passport</h1>
      ${corner()}
      <section class="board pp-board" aria-label="Diplomatic Passport">
        <div class="booklet">
          <article class="page bearer">
            <header class="pp-top">
              <svg class="device" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6">
                <circle cx="24" cy="24" r="21"/><circle cx="24" cy="24" r="15.500"/><path d="M3 24h42"/><circle cx="24" cy="16" r="2.600" fill="currentColor" stroke="none"/><path d="M15 31.500h18M18.500 36h11"/>
              </svg>
              <div>
                <h3 class="pp-title">Diplomatic Passport</h3>
                <p class="pp-sub">Unofficial. Issued by DipLoFi to whoever is listening.</p>
              </div>
            </header>
            <div class="pp-id">
              <div class="photo" aria-hidden="true">
                <svg viewBox="0 0 96 120" width="96" height="120" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                  <path d="M22 70V58a26 26 0 0152 0v12"/><rect x="15" y="66" width="13" height="24" rx="5"/><rect x="68" y="66" width="13" height="24" rx="5"/>
                  <path d="M8 108h80" stroke-width="1"/>
                </svg>
              </div>
              <dl class="fields">
                <div class="wide"><dt>Bearer</dt><dd>The Listener</dd></div>
                <div class="wide"><dt>Rank, earned by hours</dt><dd>Second Secretary</dd>
                  <dd class="ladder"><span class="pips" aria-hidden="true">${ranks.map((r, i) => `<i class="${i < 2 ? 'on' : ''}"></i>`).join('')}</span> rank 2 of 7 · First Secretary at 50 h</dd></div>
                <div><dt>Issued</dt><dd>02 Nov 2026</dd></div>
                <div><dt>Time in service</dt><dd>41 h 20 min</dd></div>
                <div><dt>Posts served</dt><dd>9 of 16</dd></div>
                <div><dt>Sprints filed</dt><dd>37</dd></div>
                <div><dt>Longest tour</dt><dd>6 days running</dd></div>
                <div><dt>Home post</dt><dd>Dublin</dd></div>
              </dl>
              ${ladder}
              ${cityStamp('OSLO', '02 NOV 2026', 'indigo', -9, PHONE ? '6px' : '18px', PHONE ? '100px' : '134px')}
            </div>
            <figure class="roster">
              <figcaption><b>Duty roster</b> The hours you keep: mostly 21:00 to 02:00.</figcaption>
              <div class="roster-strip" role="img" aria-label="Listening by hour of day: heaviest from 21:00 to 02:00, a second watch from 08:00 to 10:00, little in the early morning.">${roster}</div>
            </figure>
            <p class="mrz" aria-label="Machine-readable zone, decorative: it encodes the numbers above."><span>${mrz[0].split('').map((c) => `<i>${esc(c)}</i>`).join('')}</span><span>${mrz[1].split('').map((c) => `<i>${esc(c)}</i>`).join('')}</span></p>
          </article>
          <article class="page stamps">
            <header class="pg-head"><h3>Entries</h3><p>One stamp for each station first heard. 9 of 16.</p></header>
            <div class="slots-wrap">
              <ul class="slots">${slots}</ul>
              ${cities}
            </div>
            <header class="pg-head"><h3>Endorsements</h3><p>Earned by behaviour. 6 of 9.</p></header>
            <ul class="endos">${endos}</ul>
          </article>
        </div>
        <footer class="pp-foot">
          <p>Kept only in this browser.</p>
          <button class="key tk burn" type="button"><b>Burn bag</b><span>erase this passport</span></button>
          <button class="key back" type="button" data-go="playing">${IC.back}<span>Return to the board</span></button>
        </footer>
        ${screws}
      </section>
      ${PHONE ? '' : strip({ station: 'piano', playing: true, time: '21:47', timeLabel: 'local time', timeShort: 'Local time', dispatch: 'Credentials presented. Proceedings may begin.', active: 'more' })}
    </main>`;
  }

  /* ------------------------------------------------------------------- mini */
  function mini() {
    const st = byId('liquid');
    const std = `
      <div class="pipwin std" role="group" aria-label="Mini player, standard size">
        <div class="pip-bar"><span>DipLoFi</span>${IC.close}</div>
        <div class="board mini">
          ${flap(st.name, N_DEST, 'f-mini live')}
          <div class="mini-sub"><span><span class="colh">Post</span>${flap(st.post, N_POST, 'f-minisub')}</span><span><span class="colh">Sprint</span>${flap('18:42', N_TIME, 'f-minisub f-count')}</span></div>
          <div class="mini-keys">
            <button class="key ik" type="button" aria-label="Previous station">${IC.prev}</button>
            <button class="key ik" type="button" aria-label="Pause">${IC.pause}</button>
            <button class="key ik" type="button" aria-label="Next station">${IC.next}</button>
            <button class="key ik" type="button" aria-label="Mute">${IC.vol}</button>
            <button class="key ret" type="button" data-go="playing">${IC.back}<span>Return to post</span></button>
          </div>
        </div>
      </div>`;
    const compact = `
      <div class="pipwin cmp" role="group" aria-label="Mini player, compact strip">
        <div class="board mini-strip">
          <button class="key ik" type="button" aria-label="Pause">${IC.pause}</button>
          ${flap(st.name, N_DEST, 'f-cmp live')}
        </div>
      </div>`;
    return `
    <main class="minidesk">
      <h1 class="sr">The floating mini player, shown over a work window</h1>
      <div class="workwin" aria-label="A cable being drafted in another app">
        <div class="ww-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>Draft cable · Scenesetter · not yet cleared</span></div>
        <div class="ww-body">
          <p class="ww-line"><b>FROM</b> Post</p>
          <p class="ww-line"><b>TO</b> The Department, for whoever is still awake</p>
          <p class="ww-line"><b>SUBJECT</b> Scenesetter for a surprise delegation, wheels down in ninety minutes</p>
          <hr>
          <p>1. (U) <b>Summary.</b> Post welcomes the delegation and has located the good coffee cups. The motorcade is two cars and a borrowed minibus. Nobody is panicking, on the record.</p>
          <p>2. (U) The control officer has not looked at the inbox since 0900 and intends to keep it that way until the first draft is done. The clearance chain is long, and it has been warned.</p>
          <p>3. (U) Talking points follow at paragraph 6. They are, for the moment, a heading.</p>
          <div class="grey" aria-hidden="true"><i style="width:96%"></i><i style="width:88%"></i><i style="width:93%"></i><i style="width:41%"></i></div>
          <div class="grey" aria-hidden="true"><i style="width:91%"></i><i style="width:97%"></i><i style="width:84%"></i><i style="width:90%"></i><i style="width:58%"></i></div>
          <div class="grey" aria-hidden="true"><i style="width:94%"></i><i style="width:86%"></i><i style="width:30%"></i></div>
        </div>
      </div>
      ${std}
      <p class="note n-std"><b>Standard, 340 × 150.</b> Station and post, previous, pause, next, mute, the sprint countdown, and one way back.</p>
      ${compact}
      <p class="note n-cmp"><b>Compact strip, 260 × 56.</b> One flap row and pause. Press the row to return to post.</p>
      <div class="launch">
        <p class="note n-launch"><b>Where it starts.</b> In the main player, MORE opens this panel. The third row launches the mini player.</p>
        ${morePanel(true)}
      </div>
    </main>`;
  }

  /* ------------------------------------------------------------------ mount */
  const SCENES = {
    arrive: 'studyWindow', playing: PHONE ? 'nightTrain' : 'rainCorridor', tune: PHONE ? 'rainCorridor' : 'nightTrain',
    passport: PHONE ? 'deepField' : 'cloudSea', purpose: 'studyWindow',
  };
  const scene = document.getElementById('scene');
  if (SCENES[STATE]) scene.style.backgroundImage = `url("../scenes/${PHONE ? 'p' : 'd'}-${SCENES[STATE]}.jpg")`;

  const app = document.getElementById('app');
  app.innerHTML = { arrive, playing, tune, passport, mini, purpose }[STATE]();

  /* ------------------------------------------------------------ behaviour */
  const go = (s) => { const q = new URLSearchParams(location.search); q.set('s', s); location.search = q.toString(); };
  let current = (app.querySelector('.strip .f-name .sr') || {}).textContent;
  let idx = Math.max(0, STATIONS.findIndex((s) => s.name === current));

  function tuneTo(i) {
    idx = (i + STATIONS.length) % STATIONS.length;
    const s = STATIONS[idx];
    flipTo(app.querySelector('.strip .f-name'), s.name);
    flipTo(app.querySelector('.strip .f-post'), s.post);
    const d = app.querySelector('.strip .dispatch');
    if (d) d.textContent = DISPATCH[s.id] || s.tagline;
    app.querySelectorAll('.d-row').forEach((r) => {
      const on = r.dataset.station === s.id;
      r.classList.toggle('on', on);
      on ? r.setAttribute('aria-current', 'true') : r.removeAttribute('aria-current');
      r.querySelector('.flap').classList.toggle('live', on);
      r.querySelector('.d-rem').innerHTML = on ? plate('Now playing', 'p-rem') : '';
    });
    const a = document.getElementById('announce');
    if (a) a.innerHTML = `<b>${esc(s.name)}.</b> ${esc(s.tagline)}`;
  }

  app.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.station) { tuneTo(STATIONS.findIndex((s) => s.id === b.dataset.station)); return; }
    if (b.dataset.act === 'next') tuneTo(idx + 1);
    else if (b.dataset.act === 'prev') tuneTo(idx - 1);
    else if (b.dataset.act === 'toggle') {
      const paused = b.getAttribute('aria-label') === 'Pause';
      b.setAttribute('aria-label', paused ? 'Play' : 'Pause');
      b.innerHTML = paused ? IC.play : IC.pause;
      app.querySelectorAll('.strip .f-main').forEach((f) => f.classList.toggle('live', !paused));
      const st = app.querySelector('.strip .status i');
      if (st) st.textContent = paused ? 'On call' : 'Now playing';
    } else if (b.dataset.act === 'more') {
      const m = document.getElementById('more');
      if (m) { const open = m.classList.toggle('open'); b.setAttribute('aria-expanded', open); b.setAttribute('aria-pressed', open); }
    } else if (b.dataset.go) go(b.dataset.go);
  });

  /* Level bars: click a tile or use the arrow keys; the number flips only when the value changes. */
  function setLevel(c, v) {
    v = Math.max(0, Math.min(10, v));
    if (+c.getAttribute('aria-valuenow') === v) return;
    c.setAttribute('aria-valuenow', v);
    c.querySelectorAll('.bar .lt').forEach((t, i) => t.classList.toggle('on', i < v));
    const num = c.querySelector('.f-num');
    if (num) flipTo(num, String(v * 10).padStart(3, ' '));
  }
  app.querySelectorAll('[role="slider"]').forEach((c) => {
    c.addEventListener('keydown', (e) => {
      const v = +c.getAttribute('aria-valuenow');
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setLevel(c, v + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setLevel(c, v - 1); e.preventDefault(); }
    });
    c.querySelectorAll('.bar .lt').forEach((t, i) => t.addEventListener('click', () => setLevel(c, i + 1)));
  });

  /* Station keys 1–0 and Shift 1–6, as on the board's painted labels. */
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea') || !app.querySelector('.strip')) return;
    const m = /^Digit(\d)$/.exec(e.code);
    if (m && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const d = +m[1];
      if (e.shiftKey && d >= 1 && d <= 6) tuneTo(9 + d);
      else if (!e.shiftKey) tuneTo(d === 0 ? 9 : d - 1);
    }
    if (e.key === 'Escape') { const m2 = document.getElementById('more'); if (m2) m2.classList.remove('open'); }
  });

  /* Hovering or focusing a row reads its tagline out on the remarks line; nothing else moves. */
  const ann = document.getElementById('announce');
  if (ann) {
    const say = (r) => { const s = byId(r.dataset.station); if (s) ann.innerHTML = `<b>${esc(s.name)}.</b> ${esc(s.tagline)}`; };
    app.querySelectorAll('.d-row').forEach((r) => { r.addEventListener('mouseenter', () => say(r)); r.addEventListener('focus', () => say(r)); });
  }

  /* Resting state: after 12 s without input the gate display dims to the flap row alone. Not in still mode. */
  const stripEl = app.querySelector('.playing .strip');
  if (stripEl && !STILL) {
    let t;
    const wake = () => { stripEl.classList.remove('rest'); clearTimeout(t); t = setTimeout(() => stripEl.classList.add('rest'), 12000); };
    ['pointermove', 'keydown', 'pointerdown', 'focusin'].forEach((ev) => document.addEventListener(ev, wake, { passive: true }));
    wake();
  }

  /* Arrival: the name settles onto the board once. This is the screen's one authored motion. */
  if (STATE === 'arrive' && !STILL) {
    const brand = app.querySelector('.f-brand');
    brand.querySelectorAll('.t').forEach((t) => setTile(t, ' '));
    setTimeout(() => flipTo(brand, 'DipLoFi'), 250);
  }
})();
