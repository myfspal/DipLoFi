/* DipLoFi v3 · Vision C · "Sixteen Keys"
 * Static prototype. Real copy is lifted from src/state.ts and src/dispatches.ts.
 * The only thing that moves is the chase light (see startChase). */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ data */

  const QUARTERS = [
    { id: 'q1', name: 'Calm' },
    { id: 'q2', name: 'Steady' },
    { id: 'q3', name: 'Moving' },
    { id: 'q4', name: 'Driving' },
  ];

  // Sixteen stations in the new order: four quarters of four, by what the music is like.
  const S = (id, name, short, post, tag, bpm, min, max, mix, postLines) =>
    ({ id, name, short, post, tag, bpm, min, max, mix, postLines });
  const STATIONS = [
    S('piano', 'Felt Piano', 'Piano', 'The Residence Salon', 'Unhurried solo felt piano. No drums, no words — just room to think.', 66, 54, 84, [40, 60, 50, 0, 66, 78, 42, 0], ['THE RESIDENCE', 'SALON']),
    S('zen', 'Zen Garden', 'Zen', 'The Tea Protocol', 'Koto, bamboo flute, a far-off drum. Composure, rendered in pentatonic.', 60, 48, 76, [40, 62, 56, 0, 70, 70, 45, 50], ['THE TEA', 'PROTOCOL']),
    S('ambient', 'Space Ambient', 'Ambient', 'Orbital Attaché', 'Haunting slow-motion analog arps, cosmic brass swells and uncharted starlight.', 64, 50, 84, [52, 70, 60, 42, 68, 80, 64, 18], ['ORBITAL', 'ATTACHÉ']),
    S('packout', 'PCS Packout', 'Packout', 'Last Night at Post', 'Fingerpicked steel strings, a cajón on bare floorboards and a half-packed house that rings a little.', 88, 76, 104, [50, 60, 60, 0, 66, 74, 62, 56], ['LAST NIGHT', 'AT POST']),
    S('lofi', 'Lo-Fi Study', 'Lo-Fi', 'The Chancery Desk', 'Swung boom-bap, dusty keys, upright bass and tape hiss for cable drafting.', 78, 66, 92, [50, 55, 42, 22, 62, 72, 68, 70], ['THE CHANCERY', 'DESK']),
    S('bossa', 'Bossa Nova', 'Bossa', 'Consulate Veranda', 'Nylon guitar, brushed percussion and a flute or tenor sax that never raises its voice.', 68, 60, 82, [50, 50, 62, 0, 68, 72, 66, 60], ['CONSULATE', 'VERANDA']),
    S('jazz', 'Café Jazz', 'Jazz', 'National Day Reception', 'Brushes on the snare, a walking bass, and a different soloist working the room each set.', 100, 84, 116, [50, 55, 58, 0, 70, 66, 72, 36], ['NATIONAL DAY', 'RECEPTION']),
    S('downtempo', 'Downtempo', 'Downtempo', 'Surprise CODEL', 'Heavy slow breaks, a gliding sub and strings with something to hide.', 90, 84, 98, [50, 60, 55, 42, 64, 72, 74, 74], ['SURPRISE', 'CODEL']),
    S('tropical', 'Tropical House', 'Tropical', 'Island Post', 'Wooden marimba, acoustic guitar, pan flute and a four-on-the-floor sea breeze.', 106, 96, 118, [65, 65, 74, 44, 72, 68, 70, 74], ['ISLAND', 'POST']),
    S('indie', 'Melodic House', 'House', 'BCL Drafting', 'Rolling analog bass, long breathing pads, warm piano chords and slow builds toward the horizon.', 122, 116, 126, [70, 65, 88, 48, 56, 72, 74, 76], ['BCL', 'DRAFTING']),
    S('dub', 'Dub Techno', 'Dub', 'The Back Channel', 'One chord, endless echoes. Hypnotic pulse for deep analysis.', 120, 115, 125, [50, 30, 50, 20, 30, 74, 72, 70], ['THE BACK', 'CHANNEL']),
    S('garage', 'Future Garage', 'Garage', 'Night Duty Officer', 'Shuffled two-step, deep sub and ghostly voices through neon rain.', 132, 124, 140, [60, 60, 50, 72, 55, 68, 72, 70], ['NIGHT DUTY', 'OFFICER']),
    S('synthwave', 'Synthwave', 'Synthwave', 'Night Cable ’84', 'Gated snares, octave bass and neon rain corridors stretching forever.', 104, 88, 118, [72, 60, 80, 18, 76, 70, 74, 78], ['NIGHT CABLE', '’84']),
    S('stutter', 'Stutter Electronic', 'Stutter', 'Control Officer Cascade', 'Half-time snares, pitched vocal chops and supersaw chords that pump into big-sky drops.', 150, 136, 164, [75, 75, 70, 80, 66, 70, 72, 78], ['CONTROL OFFICER', 'CASCADE']),
    S('liquid', 'Liquid Drum & Bass', 'Liquid', 'Country Team Prep', '174 BPM rolling breaks, warm sub and soulful keys — fast hands, calm head.', 174, 164, 178, [80, 65, 66, 46, 66, 72, 72, 74], ['COUNTRY TEAM', 'PREP']),
    S('chiptune', '8-Bit Quest', '8-Bit', 'Side-Quest Desk', 'Pulse-wave leads, triangle bass, noise-channel drums and frame-fast arpeggios.', 102, 84, 124, [60, 68, 68, 45, 74, 72, 72, 68], ['SIDE-QUEST', 'DESK']),
  ];
  STATIONS.forEach((s, i) => { s.n = i + 1; s.q = Math.floor(i / 4); s.num = String(i + 1).padStart(2, '0'); });
  const byId = Object.fromEntries(STATIONS.map((s) => [s.id, s]));

  // Thirteen taskings, here called programs: each sets a key and the knobs at once.
  const PROGRAMS = [
    ['Urgent Cable', 'Due in an hour. Fast, steady, no surprises.', 'liquid'],
    ['Deep Analysis', 'One long thought, held.', 'dub'],
    ['Language Study', 'No voices to compete with the vocabulary.', 'piano'],
    ['Ops Center Night Shift', 'Awake at 3 a.m. in a rain-lit megacity.', 'garage'],
    ['Talking Points Sprint', 'Momentum, with a drop for every bullet.', 'indie'],
    ['Staffer on Duty', 'On call from the beach. Do Not Disturb off. Vibes on.', 'bossa'],
    ['Long-Haul Flight', 'Fourteen hours, window seat, orbital calm.', 'ambient'],
    ['Inbox Zero Push', 'Triage at speed. Delete without remorse.', 'stutter'],
    ['Visa Line Patience', 'The queue is long. You are calm.', 'lofi'],
    ['Post-Briefing Decompression', 'The meeting is over. Breathe out.', 'zen'],
    ['National Day Reception', 'Canapés, small talk, a quartet in the corner.', 'jazz'],
    ['Surprise CODEL', 'Wheels down in ninety minutes. Nobody panic.', 'downtempo'],
    ['PCS Packout', 'The movers arrive at eight. The coffee maker is already in a crate.', 'packout'],
  ].map(([label, blurb, genre], i) => ({ label, blurb, genre, num: String(i + 1).padStart(2, '0') }));

  const SCENES = { arrive: 'studyWindow', playing: 'nightTrain', tune: 'deepField', passport: 'cloudSea' };
  const WORLD_NAMES = { studyWindow: 'Embassy Window', nightTrain: 'Night Train', deepField: 'Deep Field', cloudSea: 'Above the Weather' };
  const DISPATCH = 'Both sides reaffirmed their commitment to the next bar.';
  const CABLE = '26-DUBLIN-3592';

  /* ----------------------------------------------------------------- state */

  const params = new URLSearchParams(location.search);
  const STILL = params.get('still') === '1';
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const VALID = ['arrive', 'playing', 'tune', 'passport', 'mini'];
  const state = {
    s: VALID.includes(params.get('s')) ? params.get('s') : 'arrive',
    st: byId[params.get('st')] ? params.get('st') : null,
    paused: false,
    muted: false,
    program: null,
    page: params.get('page') === '2' ? 2 : 1,
  };
  if (!state.st) state.st = state.s === 'tune' ? 'dub' : 'lofi';
  if (state.s === 'tune' && state.st === 'dub') state.program = 1;
  const cur = () => byId[state.st];

  /* ----------------------------------------------------------------- icons */

  const I = (d, extra = '') => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"${extra}>${d}</svg>`;
  const ICON = {
    play: I('<path d="M8 5.5v13l10.5-6.5z"/>'),
    pause: I('<rect x="7" y="5.5" width="3.5" height="13" rx=".6"/><rect x="13.5" y="5.5" width="3.5" height="13" rx=".6"/>'),
    prev: I('<path d="M18 6v12l-9-6z"/><path d="M6.5 6v12"/>'),
    next: I('<path d="M6 6v12l9-6z"/><path d="M17.5 6v12"/>'),
    vol: I('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5"/><path d="M18 7a7 7 0 0 1 0 10"/>'),
    mute: I('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
    raise: I('<path d="M6.5 12l5.5-5.5 5.5 5.5"/><path d="M5 18.5h14"/>'),
    lower: I('<path d="M6.5 7l5.5 5.5L17.5 7"/><path d="M5 18.5h14"/>'),
    timer: I('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M9.5 3.5h5M12 3.5v3"/>'),
    passport: I('<rect x="5.5" y="3.5" width="13" height="17" rx="1.5"/><circle cx="12" cy="10" r="3"/><path d="M9 16.5h6"/>'),
    mini: I('<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><rect x="11.5" y="11.5" width="6.5" height="5" rx=".8"/>'),
    ret: I('<path d="M9 7l-5 5 5 5"/><path d="M4 12h10.5a5.5 5.5 0 0 0 5.5-5.5"/>'),
    close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
    up: I('<path d="M6.5 14.5l5.5-5.5 5.5 5.5"/>'),
    down: I('<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>'),
    list: I('<path d="M9 7h10.5M9 12h10.5M9 17h10.5"/><path d="M4.5 7h1M4.5 12h1M4.5 17h1"/>'),
    day: I('<rect x="4" y="5.5" width="16" height="14.5" rx="1.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>'),
    help: I('<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9"/><path d="M12 16.6v.2"/>'),
    rain: I('<path d="M7 15.5a4 4 0 0 1 .6-7.9 5 5 0 0 1 9.6 1.4 3.3 3.3 0 0 1-.4 6.5z"/><path d="M9 18.5l-.8 2M13 18.5l-.8 2M17 18.5l-.8 2"/>'),
    lock: I('<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
    scene: I('<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 16l4.5-4.5 3.5 3.5 3-3 6 5"/>'),
    flame: I('<path d="M12 3.5c.6 3.2-3.8 4.8-3.8 9.3a5.6 5.6 0 0 0 11.3.4c0-2.2-1-3.8-2.1-4.9-.3 1.6-1 2.5-2.1 2.8.5-3.2-.9-5.8-3.3-7.600z"/>'),
    page: I('<path d="M6 4.500h8l4 4V19.5H6z"/><path d="M14 4.500v4h4"/><path d="M10 15l2.500 2.500L15 15M12.500 17.500V11"/>'),
    more: I('<path d="M5.500 12h.2M12 12h.2M18.500 12h.2" stroke-width="2.600"/>'),
  };

  /* -------------------------------------------------- seven-segment digits */

  function seg(str, cls = '') {
    const W = 12, H = 22, T = 2.7, G = 0.55, ADV = 16.5;
    const h = (x1, x2, y) => `M${x1} ${y}l${T / 2} ${-T / 2}H${x2 - T / 2}l${T / 2} ${T / 2}l${-T / 2} ${T / 2}H${x1 + T / 2}z`;
    const v = (x, y1, y2) => `M${x} ${y1}l${T / 2} ${T / 2}V${y2 - T / 2}l${-T / 2} ${T / 2}l${-T / 2} ${-T / 2}V${y1 + T / 2}z`;
    const SEG = {
      a: h(T / 2 + G, W - T / 2 - G, T / 2), g: h(T / 2 + G, W - T / 2 - G, H / 2), d: h(T / 2 + G, W - T / 2 - G, H - T / 2),
      f: v(T / 2, T / 2 + G, H / 2 - G), b: v(W - T / 2, T / 2 + G, H / 2 - G),
      e: v(T / 2, H / 2 + G, H - T / 2 - G), c: v(W - T / 2, H / 2 + G, H - T / 2 - G),
    };
    const MAP = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', ' ': '', '-': 'g' };
    let x = 0, out = '';
    for (const ch of String(str)) {
      if (ch === ':') {
        out += `<rect class="on" x="${x + 0.6}" y="${H * 0.27}" width="${T}" height="${T}" rx=".4"/><rect class="on" x="${x + 0.6}" y="${H * 0.63}" width="${T}" height="${T}" rx=".4"/>`;
        x += 7.5; continue;
      }
      const lit = MAP[ch] || '';
      out += `<g transform="translate(${x})">` + Object.keys(SEG).map((k) => `<path class="${lit.includes(k) ? 'on' : 'off'}" d="${SEG[k]}"/>`).join('') + '</g>';
      x += ADV;
    }
    const w = x - (ADV - W) + 2.5;
    return `<svg class="seg ${cls}" viewBox="-1.5 0 ${w} ${H}" role="img" aria-label="${String(str).trim()}"><g transform="skewX(-5) translate(1.6 0)">${out}</g></svg>`;
  }

  /* -------------------------------------------------------- knobs & faders */

  function knob({ id, label, value, min = 0, max = 100, lo, hi, unit = '', size = '', aria }) {
    const t = (value - min) / (max - min);
    let ticks = '';
    for (let i = 0; i <= 10; i++) {
      const a = (-135 + i * 27) * Math.PI / 180;
      const r1 = 39, r2 = i % 5 === 0 ? 47.5 : 44;
      ticks += `<path d="M${(50 + r1 * Math.sin(a)).toFixed(2)} ${(50 - r1 * Math.cos(a)).toFixed(2)}L${(50 + r2 * Math.sin(a)).toFixed(2)} ${(50 - r2 * Math.cos(a)).toFixed(2)}"/>`;
    }
    return `<div class="knob ${size}" style="--t:${t.toFixed(3)}">
      <label class="silk" for="k-${id}">${label}</label>
      <div class="dial">
        <svg class="scale" viewBox="0 0 100 100" aria-hidden="true">${ticks}</svg>
        <span class="kcap"><i></i></span>
        <input id="k-${id}" type="range" min="${min}" max="${max}" value="${value}" data-knob aria-label="${aria || label}">
      </div>
      ${lo ? `<div class="kfoot"><span>${lo}</span><output for="k-${id}"><b>${value}</b>${unit ? ' ' + unit : ''}</output><span>${hi}</span></div>`
        : `<output for="k-${id}"><b>${value}</b></output>`}
    </div>`;
  }

  function fader({ id, label, value, aria }) {
    return `<div class="fader" style="--t:${(value / 100).toFixed(3)}">
      <label class="silk" for="f-${id}">${label}</label>
      <div class="slot">
        <span class="fscale" aria-hidden="true"></span>
        <span class="ftrack" aria-hidden="true"></span>
        <span class="fcap" aria-hidden="true"></span>
        <input id="f-${id}" type="range" min="0" max="100" value="${value}" data-fader aria-label="${aria}" aria-orientation="vertical">
      </div>
      <output for="f-${id}">${value}</output>
    </div>`;
  }

  /* ------------------------------------------------------------- the panel */

  function keyRow(mode) {
    const playing = mode !== 'arrive' && !state.paused;
    const groups = QUARTERS.map((q, qi) => {
      const keys = STATIONS.slice(qi * 4, qi * 4 + 4).map((s) => {
        const sel = s.id === state.st;
        const cls = sel ? (playing ? ' lit' : ' soft') : '';
        return `<div class="step">
          <i class="led" data-step="${s.n - 1}"></i>
          <button class="key${cls}" type="button" data-station="${s.id}" aria-pressed="${sel}" aria-label="Station ${s.n}: ${s.name}, ${s.post}">
            <span class="num">${s.num}</span><span class="nm">${s.short}</span>
          </button>
        </div>`;
      }).join('');
      return `<div class="quarter ${q.id}" role="group" aria-label="${q.name} stations">${keys}<div class="qlabel"><span class="silk">${q.name}</span></div></div>`;
    }).join('');
    return `<div class="row" data-chase>${groups}</div>`;
  }

  function readout(mode) {
    const s = cur();
    const line = mode === 'lowered'
      ? `<p class="r-line">${state.paused ? 'Paused. Talks have paused for consultations with capitals.' : DISPATCH}</p>`
      : `<p class="r-line r-tag">${s.tag}</p>`;
    const sprint = mode === 'arrive' ? '' : `<div class="r-num"><span class="silk">Sprint</span>${seg('18:42')}<span class="unit">min left</span></div>`;
    return `<div class="read" role="status" aria-live="polite">
      <div class="r-main">
        <div class="r-name">${s.name}</div>
        <div class="r-post">${s.post}</div>
        ${line}
      </div>
      <div class="r-nums">
        <div class="r-num"><span class="silk">Tempo</span>${seg(String(s.bpm).padStart(3, ' '))}<span class="unit">BPM</span></div>
        ${sprint}
      </div>
    </div>`;
  }

  function transport() {
    const p = !state.paused;
    return `<div class="trans" role="group" aria-label="Transport">
      <div class="tcell"><button class="tkey" type="button" data-act="prev" aria-label="Previous station">${ICON.prev}</button><span class="silk">Prev</span></div>
      <div class="tcell"><button class="tkey play${p ? ' lit' : ''}" type="button" data-act="toggle" aria-label="${p ? 'Pause' : 'Play'}">${p ? ICON.pause : ICON.play}</button><span class="silk">${p ? 'Pause' : 'Play'}</span></div>
      <div class="tcell"><button class="tkey" type="button" data-act="next" aria-label="Next station">${ICON.next}</button><span class="silk">Next</span></div>
    </div>`;
  }

  function volume() {
    return `<div class="vol" role="group" aria-label="Volume">
      ${knob({ id: 'vol', label: 'Volume', value: 72, size: 'sm' })}
      <div class="vfader"><span class="silk" aria-hidden="true">Vol</span><span class="vtrack" style="--t:.72"><i></i><input type="range" min="0" max="100" value="72" data-hfader aria-label="Volume"></span></div>
      <div class="tcell"><button class="tkey sm${state.muted ? ' lit' : ''}" type="button" data-act="mute" aria-pressed="${state.muted}" aria-label="Mute">${state.muted ? ICON.mute : ICON.vol}</button><span class="silk">Mute</span></div>
    </div>`;
  }

  const pbtn = (act, icon, label, sub = '', extra = '') =>
    `<button class="pbtn${sub ? ' two' : ''}" type="button" data-act="${act}"${extra}>${icon}<span class="pb-t"><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</span></button>`;

  function buttons(mode) {
    const raise = mode === 'raised' ? pbtn('lower', ICON.lower, 'Lower panel') : pbtn('raise', ICON.raise, 'Raise panel');
    const desk = `${raise}${pbtn('sprint', ICON.timer, 'Sprint')}${pbtn('passport', ICON.passport, 'Passport')}${pbtn('mini', ICON.mini, 'Mini player', '', ' title="On TDY: a small window that stays on top while you work elsewhere"')}`;
    const phone = mode === 'raised'
      ? `${raise}${pbtn('programs', ICON.list, 'Programs')}${pbtn('atmos', ICON.rain, 'Atmosphere')}${pbtn('more', ICON.more, 'More')}`
      : `${raise}${pbtn('sprint', ICON.timer, 'Sprint')}${pbtn('passport', ICON.passport, 'Passport')}`;
    return `<div class="btns only-d" role="group" aria-label="Panel">${desk}</div><div class="btns only-p n${mode === 'raised' ? 4 : 3}" role="group" aria-label="Panel">${phone}</div>`;
  }

  const progStart = () => state.progTop != null ? state.progTop : Math.max(0, Math.min(PROGRAMS.length - 4, (state.program == null ? 0 : state.program) - 1));

  function programs() {
    const sel = state.program == null ? 0 : state.program;
    const start = progStart();
    const rows = PROGRAMS.slice(start, start + 4).map((p, i) => {
      const idx = start + i, s = byId[p.genre], on = state.program === idx;
      return `<button class="prow${on ? ' on' : ''}" type="button" data-program="${idx}" aria-pressed="${on}">
        <i class="led${on ? ' on' : ''}"></i><span class="p-chip q${s.q + 1}">Key ${s.num}</span><span class="p-name">${p.label}</span>
      </button>`;
    }).join('');
    const p = PROGRAMS[sel];
    return `<div class="group g-prog">
      <div class="glrow">
        <h2 class="silk gl">Programs</h2>
        <span class="pcount">${start + 1} to ${start + 4} of 13</span>
        <button class="sbtn" type="button" data-act="prog-up" aria-label="Earlier programs">${ICON.up}</button>
        <button class="sbtn" type="button" data-act="prog-down" aria-label="More programs">${ICON.down}</button>
      </div>
      <div class="pwin"><div class="plist">${rows}</div></div>
      <p class="pnote">${state.program == null ? 'Thirteen taskings. Each sets a key and the knobs at once.' : `<b>${p.label}.</b> ${p.blurb} Sets key ${byId[p.genre].num} and the knobs.`}</p>
    </div>`;
  }

  function mixer() {
    const s = cur(), m = s.mix;
    const world = WORLD_NAMES[SCENES[state.s]] || 'Embassy Window';
    return `<div class="mixer">
      <div class="group g-shape">
        <h2 class="silk gl">Shape</h2>
        <div class="knobs">
          ${knob({ id: 'energy', label: 'Energy', value: m[0], lo: 'calm', hi: 'driving' })}
          ${knob({ id: 'journey', label: 'Journey', value: state.program === 1 ? 30 : m[1], lo: 'steady loop', hi: 'rises &amp; falls' })}
          ${knob({ id: 'tone', label: 'Tone', value: m[2], lo: 'cozy', hi: 'crisp' })}
          ${knob({ id: 'tempo', label: 'Tempo', value: s.bpm, min: s.min, max: s.max, lo: String(s.min), hi: String(s.max), aria: 'Tempo, beats per minute' })}
        </div>
      </div>
      <div class="group g-layers">
        <h2 class="silk gl">Layers</h2>
        <div class="faders">
          ${fader({ id: 'voices', label: 'Voices', value: m[3], aria: 'Voices level' })}
          ${fader({ id: 'lead', label: 'Lead', value: m[4], aria: 'Lead melody level' })}
          ${fader({ id: 'chords', label: 'Chords', value: m[5], aria: 'Chords and keys level' })}
          ${fader({ id: 'bass', label: 'Bass', value: m[6], aria: 'Bass level' })}
          ${fader({ id: 'drums', label: 'Drums', value: m[7], aria: 'Drums level' })}
        </div>
      </div>
      ${programs()}
      <div class="group g-more">
        <h2 class="silk gl">More</h2>
        <div class="morebtns">
          ${pbtn('atmos', ICON.rain, 'Atmosphere', 'Brown noise, 18')}
          ${pbtn('lockmut', ICON.lock, 'Lock &amp; Mutate', 'Nothing locked')}
          ${pbtn('backdrop', ICON.scene, 'Backdrop', world)}
        </div>
      </div>
    </div>`;
  }

  function panel(mode) {
    const s = cur();
    let top = '';
    if (mode === 'arrive') {
      top = `<div class="name big"><span class="wordmark">DipLoFi</span>
          <p class="pitch">A focus radio that composes its music and its scenery live in your browser. Nothing is streamed.</p></div>
        <div class="start">
          <button class="run" type="button" data-act="run">${ICON.play}<span>Play · ${s.name}</span></button>
          <div class="quiet" role="group" aria-label="Other ways to start">
            <button class="qbtn" type="button" data-act="programs">${ICON.list}<span>Pick by tasking</span></button>
            <button class="qbtn" type="button" data-act="duty">${ICON.day}<span>Today’s Duty Officer mix</span></button>
            <button class="qbtn" type="button" data-act="help">${ICON.help}<span>What is this?</span></button>
          </div>
        </div>
        ${readout(mode)}`;
    } else if (mode !== 'stowed') {
      top = `<div class="name"><span class="wordmark">DipLoFi</span><span class="sub">Embassy Focus Frequency</span></div>
        ${transport()}
        ${readout(mode)}
        ${volume()}
        <div class="serial"><span class="silk">Cable code</span> <button class="code" type="button" data-act="copy" title="Copy this cable code. The same code always composes the same piece.">${CABLE}</button></div>
        ${buttons(mode)}`;
    }
    const hint = mode === 'arrive' ? '<p class="hint">Sixteen stations, calm to driving. Press any key to start there instead.</p>' : '';
    return `<section class="panel m-${mode}" aria-label="DipLoFi panel">
      ${top}
      ${keyRow(mode)}
      ${mode === 'raised' ? mixer() : ''}
      ${hint}
    </section>`;
  }

  const scene = (key) => `<picture class="scene"><source media="(max-width: 720px)" srcset="../scenes/p-${key}.jpg"><img src="../scenes/d-${key}.jpg" alt=""></picture>`;

  /* -------------------------------------------------------------- passport */

  const INK = { q1: '#6b6253', q2: '#7d5a0c', q3: '#1c6a63', q4: '#7b3f75', k: '#26231f' };
  // Stations already heard, with the date each was first tuned in.
  const HEARD = { lofi: '02 NOV 2026', piano: '03 NOV 2026', bossa: '07 NOV 2026', zen: '11 NOV 2026', jazz: '14 NOV 2026', garage: '19 NOV 2026', dub: '24 NOV 2026', downtempo: '02 DEC 2026', synthwave: '13 DEC 2026' };

  let rnd = 7;
  const rand = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };

  function entryStamp(s) {
    const rot = (rand() * 9 - 4.5).toFixed(1), dx = (rand() * 10 - 5).toFixed(0), dy = (rand() * 8 - 2).toFixed(0);
    const f = s.n % 2 ? 'ink' : 'ink2';
    return `<svg class="stamp" viewBox="0 0 124 72" width="116" height="67.4" style="transform:translate(${dx}px,${dy}px) rotate(${rot}deg);color:${INK['q' + (s.q + 1)]}" role="img" aria-label="Admitted, ${s.post}, ${HEARD[s.id]}">
      <g filter="url(#${f})"><rect x="2.500" y="2.500" width="119" height="67" rx="6" fill="none" stroke="currentColor" stroke-width="2.200"/>
      <rect x="6.500" y="6.500" width="111" height="59" rx="3.500" fill="none" stroke="currentColor" stroke-width=".9"/>
      <g fill="currentColor" text-anchor="middle">
        <text class="st-silk" x="62" y="20.500">ADMITTED</text>
        <text class="st-big" x="62" y="34.500">${s.postLines[0]}</text>
        <text class="st-big" x="62" y="46.500">${s.postLines[1]}</text>
        <text class="st-date" x="62" y="60.500">${HEARD[s.id]}</text>
      </g></g></svg>`;
  }

  function cityStamp(city, date, ink, rot, x, y, f = 'ink') {
    const id = 'arc-' + city + '-' + Math.round(x);
    return `<svg class="cstamp" viewBox="0 0 92 92" width="84" height="84" style="left:${x}px;top:${y}px;transform:rotate(${rot}deg);color:${ink}" role="img" aria-label="In transit, ${city}, ${date}">
      <defs><path id="${id}" d="M 14.5 46 A 31.5 31.5 0 0 1 77.5 46"/>
        <mask id="m-${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="92" height="92"><rect width="92" height="92" fill="#fff"/><rect x="0" y="37.5" width="92" height="18" fill="#000"/></mask></defs>
      <g filter="url(#${f})">
        <g mask="url(#m-${id})" fill="none" stroke="currentColor"><circle cx="46" cy="46" r="43" stroke-width="2.2"/><circle cx="46" cy="46" r="24.5" stroke-width=".9"/></g>
        <path d="M3.5 37.5h85M3.5 55.5h85" stroke="currentColor" stroke-width="1.1" fill="none"/>
        <g fill="currentColor" text-anchor="middle">
          <text class="st-arc"><textPath href="#${id}" startOffset="50%">IN TRANSIT</textPath></text>
          <text class="st-city" x="46" y="51">${city}</text>
          <text class="st-date" x="46" y="71.5">${date}</text>
        </g>
      </g></svg>`;
  }

  function endorsement(lines, note, ink, rot, f = 'ink') {
    const w = 168, h = lines.length > 1 ? 44 : 30;
    return `<div class="endo">
      <svg class="estamp" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="transform:rotate(${rot}deg);color:${ink}" role="img" aria-label="${lines.join(' ')}">
        <g filter="url(#${f})"><rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="2.500" fill="none" stroke="currentColor" stroke-width="2"/>
        <g fill="currentColor" text-anchor="middle">${lines.map((l, i) => `<text class="st-big" x="${w / 2}" y="${(lines.length > 1 ? 18.500 : 19.500) + i * 14}">${l}</text>`).join('')}</g></g>
      </svg>
      <p>${note}</p>
    </div>`;
  }

  function device(size = 56) {
    let dots = '';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = 22;
      dots += `<circle cx="${(28 + r * Math.sin(a)).toFixed(2)}" cy="${(28 - r * Math.cos(a)).toFixed(2)}" r="${i % 4 === 0 ? 3 : 1.900}"/>`;
    }
    return `<svg class="device" viewBox="0 0 56 56" width="${size}" height="${size}" aria-hidden="true"><g fill="currentColor">${dots}</g><circle cx="28" cy="28" r="13.500" fill="none" stroke="currentColor" stroke-width="1.500"/><path d="M24.500 21.500v13l10.500-6.500z" fill="currentColor"/></svg>`;
  }

  function roster() {
    // Share of listening by hour of day, 0–4 (how strongly the key is inked).
    const hours = [3, 3, 2, 1, 1, 0, 0, 0, 1, 2, 2, 1, 0, 1, 3, 3, 2, 1, 0, 1, 2, 4, 4, 4];
    const names = ['Night', 'Morning', 'Afternoon', 'Evening'];
    const groups = [0, 1, 2, 3].map((g) => {
      const keys = hours.slice(g * 6, g * 6 + 6).map((v, i) => `<i class="rk v${v}" title="${String(g * 6 + i).padStart(2, '0')}:00"></i>`).join('');
      return `<div class="rq q${g + 1}"><div class="rkeys">${keys}</div><div class="rlab"><span class="rh">${String(g * 6).padStart(2, '0')}</span><span class="silk">${names[g]}</span></div></div>`;
    }).join('');
    return `<div class="roster" role="img" aria-label="Duty roster: listening by hour of day. Busiest from 21:00 to 01:00, with a second watch from 14:00 to 16:00.">${groups}</div>`;
  }

  function mrz() {
    const l1 = 'P<DLF<LISTENER<<THE<<<<<<<<<<<<<<<<<<<<<<<<<', l2 = '26DUBLIN3592<<0412H<<09P16<<037S<<006T<<<<<<';
    const cells = (l) => [...l].map((c) => `<i>${c === '<' ? '&lt;' : c}</i>`).join('');
    return `<div class="mrz" aria-label="Machine-readable zone, decorative">${`<div>${cells(l1)}</div><div>${cells(l2)}</div>`}</div>`;
  }

  function passport() {
    rnd = 7;
    const slots = STATIONS.map((s) => HEARD[s.id]
      ? `<div class="pslot heard q${s.q + 1}"><span class="snum">${s.num}</span>${entryStamp(s)}</div>`
      : `<div class="pslot bid q${s.q + 1}"><span class="snum">${s.num}</span><span class="bl">Bid list</span><span class="bn">${s.name}</span></div>`).join('');
    const cities = [
      cityStamp('DUBLIN', '13 DEC 26', INK.k, -8, 4, 2),
      cityStamp('KYOTO', '11 NOV 26', INK.q3, 6, 83, -5, 'ink2'),
      cityStamp('NAIROBI', '19 NOV 26', INK.q4, -3, 163, 4),
      cityStamp('LISBON', '24 NOV 26', INK.k, 9, 243, -4, 'ink2'),
      cityStamp('TALLINN', '02 DEC 26', INK.q2, -6, 322, 3),
      cityStamp('OSLO', '07 NOV 26', INK.q3, 4, 400, -3, 'ink2'),
    ].join('');
    const endos = [
      endorsement(['CANCELLED', 'WITHOUT PREJUDICE'], 'Skipped a station within ten seconds.', INK.q4, -2.500),
      endorsement(['HARDSHIP', 'DIFFERENTIAL 25%'], 'Ten hours between midnight and five.', INK.k, 1.800, 'ink2'),
      endorsement(['HANDSHAKE', 'ACCEPTED'], 'Opened a mix someone shared.', INK.q3, -1.200),
      endorsement(['CLEARED BY:', 'EVERYONE'], 'Locked chords, beat and melody at once.', INK.q2, 2.400, 'ink2'),
      endorsement(['R&amp;R TAKEN'], 'Sat through a whole break.', INK.q3, -3),
      endorsement(['CURTAILED · NO FAULT', 'OF THE BEARER'], 'Abandoned a sprint.', INK.k, 1.200, 'ink2'),
    ].join('');
    const ranks = ['Third Secretary', 'Second Secretary', 'First Secretary', 'Counselor', 'Minister-Counselor', 'Chargé d’Affaires, a.i.', 'Ambassador Extraordinary and Plenipotentiary'];
    const pips = ranks.map((r, i) => `<i class="${i <= 2 ? 'on' : ''}" title="${r}"></i>`).join('');
    return `<div class="scrim"></div>
    <main class="booklet" data-page="${state.page}" role="dialog" aria-label="Diplomatic Passport">
      <section class="page bearer" aria-label="Bearer page">
        <header class="phead">
          ${device(54)}
          <div><h1 class="ptitle">Diplomatic Passport</h1><p class="punoff">Unofficial. Issued by DipLoFi, which is a radio.</p></div>
          <button class="pclose only-p" type="button" data-act="close-passport" aria-label="Close passport">${ICON.close}</button>
        </header>
        <dl class="fields">
          <div class="f-wide"><dt class="silk">Bearer</dt><dd>The Listener</dd></div>
          <div><dt class="silk">Issued</dt><dd>2 Nov 2026</dd></div>
          <div class="f-rank"><dt class="silk">Rank</dt><dd>First Secretary</dd><div class="pips" aria-hidden="true">${pips}</div><p class="fnote">Third of seven. Counselor at 60 hours.</p></div>
          <div><dt class="silk">Time in service</dt><dd>41 h 20 min</dd></div>
          <div><dt class="silk">Posts served</dt><dd>9 of 16</dd></div>
          <div><dt class="silk">Sprints filed</dt><dd>37</dd></div>
          <div><dt class="silk">Longest tour</dt><dd>6 days in a row</dd></div>
        </dl>
        <section class="rosterbox">
          <h2 class="silk">Duty roster</h2>
          <p class="rsub">When the bearer listens, hour by hour. Darker keys, more hours.</p>
          ${roster()}
          <p class="rsub rcap">Busiest from 21:00 to 01:00, with a second watch after lunch.</p>
        </section>
        <div class="teaser only-p" aria-hidden="true">${entryStamp(byId.synthwave)}${cityStamp('DUBLIN', '13 DEC 26', INK.k, -8, 150, -4)}</div>
        ${mrz()}
        <button class="turn only-p" type="button" data-act="turn">${ICON.page}<span>Turn the page: stamps and endorsements</span></button>
      </section>
      <section class="page visas" aria-label="Stamps and endorsements">
        <header class="vhead">
          <h2 class="silk">Entry stamps</h2><span class="vcount">9 posts stamped, 7 still on the bid list</span>
          <button class="pclose" type="button" data-act="close-passport">${ICON.close}<span>Close</span></button>
        </header>
        <div class="slots">${slots}</div>
        <div class="cities" aria-label="Cable-code cities passed through">${cities}</div>
        <h2 class="silk eh">Endorsements</h2>
        <div class="endos">${endos}</div>
        <footer class="pfoot">
          <span>Kept only in this browser.</span>
          <button class="burn" type="button" data-act="burn">${ICON.flame}<span>Burn bag: erase this passport</span></button>
        </footer>
        <button class="turn only-p" type="button" data-act="turn">${ICON.page}<span>Turn back: the bearer page</span></button>
      </section>
    </main>
    <div class="strip dock only-p">${compactStrip()}</div>`;
  }

  /* ------------------------------------------------------------------ mini */

  function dotLine() {
    return `<span class="dots" data-chase aria-hidden="true">${STATIONS.map((s) => `<i class="led q${s.q + 1}${s.id === state.st ? ' here' : ''}" data-step="${s.n - 1}"></i>`).join('')}</span>`;
  }

  function compactStrip() {
    const s = cur(), p = !state.paused;
    return `<button class="tkey sm play${p ? ' lit' : ''}" type="button" data-act="toggle" aria-label="${p ? 'Pause' : 'Play'}">${p ? ICON.pause : ICON.play}</button>
      <div class="cs-main"><span class="cs-name">${s.name}</span>${dotLine()}</div>
      <button class="ibtn" type="button" data-act="return" aria-label="Return to post" title="Return to post">${ICON.ret}</button>`;
  }

  function miniStandard() {
    const s = cur(), p = !state.paused;
    const q = QUARTERS[s.q];
    const keys = STATIONS.slice(s.q * 4, s.q * 4 + 4).map((k) => `<div class="step"><i class="led" data-step="${k.n - 1}"></i>
      <button class="key mk${k.id === s.id ? (p ? ' lit' : ' soft') : ''}" type="button" data-station="${k.id}" aria-pressed="${k.id === s.id}"><span class="num">${k.num}</span><span class="nm">${k.short}</span></button></div>`).join('');
    return `<div class="mini-a">
        <div class="read mread"><div class="r-main"><div class="r-name">${s.name}</div><div class="r-post">${s.post}</div></div></div>
        <div class="mtrans" role="group" aria-label="Transport">
          <button class="tkey xs" type="button" data-act="prev" aria-label="Previous station">${ICON.prev}</button>
          <button class="tkey xs play${p ? ' lit' : ''}" type="button" data-act="toggle" aria-label="${p ? 'Pause' : 'Play'}">${p ? ICON.pause : ICON.play}</button>
          <button class="tkey xs" type="button" data-act="next" aria-label="Next station">${ICON.next}</button>
          <button class="tkey xs" type="button" data-act="mute" aria-label="Mute">${ICON.vol}</button>
        </div>
      </div>
      <div class="quarter ${q.id} mrow" data-chase>${keys}</div>
      <div class="mini-c">
        <span class="msprint"><span class="silk">Sprint</span>${seg('18:42')}</span>
        <button class="pbtn mret" type="button" data-act="return">${ICON.ret}<span class="pb-t"><span>Return to post</span></span></button>
      </div>`;
  }

  function mini() {
    const grey = (n, w) => Array.from({ length: n }, (_, i) => `<i style="width:${w[i % w.length]}%"></i>`).join('');
    return `<div class="desk">
      <div class="win" aria-label="A work window: a cable being drafted">
        <div class="wbar"><span class="wdots"><i></i><i></i><i></i></span><span class="wtitle">Draft cable: quarterly reporting</span></div>
        <div class="doc">
          <p class="d-class">UNCLASSIFIED</p>
          <p class="d-meta"><b>SUBJECT:</b> Quarterly reporting: steady progress, adequate tea</p>
          <p class="d-meta"><b>REF:</b> The last one of these, which nobody read</p>
          <p><b>1. Summary.</b> Post reports steady progress on every front that can be reported on in a quarterly cable. The drafting officer has been at this desk since 0900 and has reorganised it twice. Morale is described as adequate. Tea stocks remain sufficient. End summary.</p>
          <p><b>2. Background.</b> As noted in the reference, the previous quarter also contained events. This quarter builds on that foundation. Contacts across the spectrum agree that things are, on the whole, continuing.</p>
          <p><b>3. Comment.</b> Post would welcome guidance or, failing that, a longer afternoon. This cable was drafted to music composed live in a browser tab, which asked for nothing in return.</p>
          <div class="greys">${grey(4, [96, 100, 92, 64])}</div>
          <div class="greys">${grey(5, [100, 94, 98, 90, 41])}</div>
          <div class="greys">${grey(3, [97, 100, 58])}</div>
        </div>
      </div>

      <div class="float f-std">
        <div class="pipbar"><span>DipLoFi · on TDY</span>${ICON.close}</div>
        <div class="mini-std" role="group" aria-label="DipLoFi mini player">${miniStandard()}</div>
      </div>
      <p class="cap c-std"><b>Standard, 340 × 150</b> Station and post title, previous, play or pause, next, mute, and the sprint countdown when one is running. The four keys are the current quarter; the lit one is playing. Return to post closes it and brings the full player back.</p>

      <div class="float f-strip">
        <div class="strip" role="group" aria-label="DipLoFi compact strip">${compactStrip()}</div>
      </div>
      <p class="cap c-strip"><b>Compact strip, 260 × 56</b> Play or pause, the station, the way back, and all sixteen steps as a line of dots.</p>

      <aside class="where">
        <h1>The mini player</h1>
        <p class="lead">A small window that stays on top of your other work, so the essentials are in reach without going back to the tab.</p>
        <h2>Where it starts</h2>
        <div class="frag">
          <div class="serial"><span class="silk">Cable code</span> <span class="code">${CABLE}</span></div>
          <div class="btns" role="group" aria-label="Panel">
            ${pbtn('raise', ICON.raise, 'Raise panel')}${pbtn('sprint', ICON.timer, 'Sprint')}${pbtn('passport', ICON.passport, 'Passport')}
            <button class="pbtn hot" type="button" data-act="mini">${ICON.mini}<span class="pb-t"><span>Mini player</span></span></button>
          </div>
          <div class="tip"><b>Mini player</b><span>Sends the player on TDY (temporary duty) to a corner of your screen.</span></div>
        </div>
        <p class="fragnote">One of the four buttons at the right of the main panel.</p>
      </aside>
    </div>`;
  }

  /* ---------------------------------------------------------------- render */

  const app = document.getElementById('app');

  function render() {
    const s = state.s;
    document.body.className = 's-' + s + (STILL ? ' still' : '');
    let html = '';
    if (s === 'arrive') html = scene(SCENES.arrive) + panel('arrive');
    else if (s === 'playing') html = scene(SCENES.playing) + panel('lowered');
    else if (s === 'tune') html = scene(SCENES.tune) + panel('raised');
    else if (s === 'passport') html = scene(SCENES.passport) + passport() + panel('stowed');
    else html = mini();
    app.innerHTML = html;
    paintChase();
  }

  function go(next) {
    Object.assign(state, next);
    const q = new URLSearchParams();
    q.set('s', state.s);
    if (state.st !== 'lofi') q.set('st', state.st);
    if (STILL) q.set('still', '1');
    try { history.replaceState(null, '', '?' + q.toString()); } catch (e) { /* file:// may refuse */ }
    render();
  }

  /* ------------------------------------------------------- the chase light */

  let step = 6; // step 7 of 16, the frozen frame used for screenshots
  let timer = null;

  function paintChase() {
    const run = state.s !== 'arrive' && !state.paused;
    const fixed = REDUCED && !STILL; // reduced motion: no chase, the playing key's light stays on
    const at = fixed ? cur().n - 1 : step;
    document.querySelectorAll('[data-chase] .led').forEach((el) => {
      const i = Number(el.dataset.step);
      el.classList.toggle('on', run && i === at);
      el.classList.toggle('acc', run && i === at && i % 4 === 0);
      el.classList.toggle('was', (run && !fixed && i === (at + 15) % 16) || (state.s === 'arrive' && i === cur().n - 1));
    });
  }

  function startChase() {
    clearInterval(timer);
    if (STILL || REDUCED) return;
    // One step per sixteenth note: 78 BPM is one step every 192 ms.
    timer = setInterval(() => {
      if (state.s === 'arrive' || state.paused) return;
      step = (step + 1) % 16;
      paintChase();
    }, 60000 / cur().bpm / 4);
  }

  /* ---------------------------------------------------------------- events */

  function setStation(id, extra = {}) {
    const from = state.s === 'arrive' ? { s: 'playing' } : {};
    go(Object.assign({ st: id, paused: false, program: null, progTop: null }, from, extra));
    startChase();
  }

  app.addEventListener('click', (e) => {
    const key = e.target.closest('[data-station]');
    if (key) return setStation(key.dataset.station);
    const prog = e.target.closest('[data-program]');
    if (prog) { const i = Number(prog.dataset.program); return setStation(PROGRAMS[i].genre, { program: i }); }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const i = cur().n - 1;
    switch (b.dataset.act) {
      case 'run': go({ s: 'playing', paused: false }); startChase(); break;
      case 'toggle': go({ paused: !state.paused }); break;
      case 'mute': go({ muted: !state.muted }); break;
      case 'prev': setStation(STATIONS[(i + 15) % 16].id); break;
      case 'next': setStation(STATIONS[(i + 1) % 16].id); break;
      case 'raise': case 'programs': go({ s: 'tune' }); break;
      case 'lower': case 'close-passport': case 'return': go({ s: 'playing' }); break;
      case 'passport': go({ s: 'passport', page: 1 }); break;
      case 'mini': go({ s: 'mini' }); break;
      case 'turn': go({ page: state.page === 1 ? 2 : 1 }); break;
      case 'prog-up': go({ progTop: Math.max(0, progStart() - 1) }); break;
      case 'prog-down': go({ progTop: Math.min(PROGRAMS.length - 4, progStart() + 1) }); break;
      default: break; // Sprint, Atmosphere, Lock & Mutate, Backdrop, help: described, not built
    }
  });

  app.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches('input[type=range]')) return;
    const t = (el.value - el.min) / (el.max - el.min);
    const host = el.closest('.knob, .fader, .vtrack');
    host.style.setProperty('--t', t.toFixed(3));
    const out = host.querySelector('output');
    if (out) { const b = out.querySelector('b'); (b || out).textContent = el.value; }
  });

  render();
  startChase();
})();
