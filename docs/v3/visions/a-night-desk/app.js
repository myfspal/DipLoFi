/* DipLoFi v3 · Vision A · "Night Desk" — static prototype.
   One page, five states chosen by ?s=arrive|playing|tune|passport|mini.
   ?still=1 finishes every entrance instantly (used for screenshots). */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var STATE = params.get('s') || 'arrive';
  var STILL = params.get('still') === '1';
  var VIEW = params.get('view') === 'tasking' ? 'tasking' : 'station';
  var phoneQuery = window.matchMedia('(max-width: 640px)');
  var isPhone = phoneQuery.matches;
  if (STILL) document.documentElement.classList.add('still');

  /* ------------------------------------------------------------ real copy (from src/state.ts) */
  var STATIONS = {
    lofi: { name: 'Lo-Fi Study', short: 'Lo-Fi', post: 'The Chancery Desk', key: ['1'] },
    piano: { name: 'Felt Piano', short: 'Piano', post: 'The Residence Salon', key: ['2'] },
    bossa: { name: 'Bossa Nova', short: 'Bossa', post: 'Consulate Veranda', key: ['3'] },
    tropical: { name: 'Tropical House', short: 'Tropical', post: 'Island Post', key: ['4'] },
    indie: { name: 'Melodic House', short: 'House', post: 'BCL Drafting', key: ['5'] },
    stutter: { name: 'Stutter Electronic', short: 'Stutter', post: 'Control Officer Cascade', key: ['6'] },
    synthwave: { name: 'Synthwave', short: 'Synthwave', post: 'Night Cable ’84', key: ['7'] },
    liquid: { name: 'Liquid Drum & Bass', short: 'Liquid', post: 'Country Team Prep', key: ['8'] },
    garage: { name: 'Future Garage', short: 'Garage', post: 'Night Duty Officer', key: ['9'] },
    dub: { name: 'Dub Techno', short: 'Dub', post: 'The Back Channel', key: ['0'] },
    ambient: { name: 'Space Ambient', short: 'Ambient', post: 'Orbital Attaché', key: ['Shift', '1'] },
    zen: { name: 'Zen Garden', short: 'Zen', post: 'The Tea Protocol', key: ['Shift', '2'] },
    chiptune: { name: '8-Bit Quest', short: '8-Bit', post: 'Side-Quest Desk', key: ['Shift', '3'] },
    jazz: { name: 'Café Jazz', short: 'Jazz', post: 'National Day Reception', key: ['Shift', '4'] },
    downtempo: { name: 'Downtempo', short: 'Downtempo', post: 'Surprise CODEL', key: ['Shift', '5'] },
    packout: { name: 'PCS Packout', short: 'Packout', post: 'Last Night at Post', key: ['Shift', '6'] }
  };
  /* Four groups of four, named from the music itself. */
  var STATION_GROUPS = [
    { name: 'Unhurried', note: 'little or no drums', ids: ['piano', 'zen', 'ambient', 'packout'] },
    { name: 'Steady', note: 'an easy backbeat', ids: ['lofi', 'bossa', 'jazz', 'downtempo'] },
    { name: 'Moving', note: 'a pulse you can lean on', ids: ['tropical', 'indie', 'dub', 'garage'] },
    { name: 'Driving', note: 'fast and bright', ids: ['synthwave', 'stutter', 'liquid', 'chiptune'] }
  ];
  var TASKINGS = {
    urgent: ['Urgent Cable', 'Due in an hour. Fast, steady, no surprises.'],
    analysis: ['Deep Analysis', 'One long thought, held.'],
    language: ['Language Study', 'No voices to compete with the vocabulary.'],
    nightshift: ['Ops Center Night Shift', 'Awake at 3 a.m. in a rain-lit megacity.'],
    talkers: ['Talking Points Sprint', 'Momentum, with a drop for every bullet.'],
    weekend: ['Staffer on Duty', 'On call from the beach. Do Not Disturb off. Vibes on.'],
    longhaul: ['Long-Haul Flight', 'Fourteen hours, window seat, orbital calm.'],
    inbox: ['Inbox Zero Push', 'Triage at speed. Delete without remorse.'],
    visaline: ['Visa Line Patience', 'The queue is long. You are calm.'],
    decompress: ['Post-Briefing Decompression', 'The meeting is over. Breathe out.'],
    reception: ['National Day Reception', 'Canapés, small talk, a quartet in the corner.'],
    codel: ['Surprise CODEL', 'Wheels down in ninety minutes. Nobody panic.'],
    packout: ['PCS Packout', 'The movers arrive at eight. The coffee maker is already in a crate.']
  };
  var TASKING_GROUPS = [
    { name: 'Against the clock', note: '', ids: ['urgent', 'talkers', 'inbox', 'codel'] },
    { name: 'One long thought', note: '', ids: ['analysis', 'language', 'nightshift', 'longhaul'] },
    { name: 'Holding the line', note: '', ids: ['visaline', 'weekend', 'packout'] },
    { name: 'Standing down', note: '', ids: ['decompress', 'reception'] }
  ];

  var SETUPS = {
    arrive: { scene: 'studyWindow' },
    playing: {
      scene: 'nightTrain', station: 'liquid', now: 'Fm9 · build · 174 BPM', sprint: '18:42', volume: 72,
      dispatch: 'The country team meets in ten minutes. The breakbeat has already arrived.'
    },
    tune: {
      scene: 'cloudSea', station: 'ambient', tasking: 'longhaul', now: 'Dmaj9 · breakdown · 64 BPM', sprint: null, volume: 64,
      dispatch: 'Overflight clearance: granted, permanently.',
      shape: [
        ['Energy', 52, '52%', 'calm', 'driving'],
        ['Journey', 72, '72%', 'steady loop', 'rises & falls'],
        ['Tone', 60, '60%', 'cozy', 'crisp'],
        ['Tempo', 41, '64 BPM', '50', '84']
      ],
      layers: [['Voices', 42], ['Lead melody', 68], ['Chords & keys', 80], ['Bass', 64], ['Drums', 18]],
      folds: [
        ['Atmosphere', 'Jet cabin, 28%'],
        ['Lock & Mutate', 'Nothing locked'],
        ['Drum pattern', 'Auto'],
        ['Backdrop', 'Above the Weather, twilight'],
        ['Sprint settings', '25 / 5, handover note off']
      ]
    },
    passport: { scene: 'deepField', station: 'liquid', sprint: '18:42' },
    mini: { scene: 'rainCorridor', station: 'garage', sprint: '18:42' }
  };
  var S = SETUPS[STATE] || SETUPS.arrive;
  if (!SETUPS[STATE]) STATE = 'arrive';

  /* ------------------------------------------------------------ icons: one stroke, drawn here */
  function ico(name, cls) {
    var d = {
      play: '<path class="solid" d="M8.2 5.2v13.6a.6.6 0 0 0 .92.5l10.4-6.8a.6.6 0 0 0 0-1L9.12 4.7a.6.6 0 0 0-.92.5z"/>',
      pause: '<rect class="solid" x="6.6" y="5" width="3.9" height="14" rx="1"/><rect class="solid" x="13.5" y="5" width="3.9" height="14" rx="1"/>',
      prev: '<path d="M14.5 6l-6 6 6 6"/>',
      next: '<path d="M9.5 6l6 6-6 6"/>',
      up: '<path d="M6 14.5l6-6 6 6"/>',
      down: '<path d="M6 9.5l6 6 6-6"/>',
      volume: '<path d="M4 10v4h3.4L12 18V6l-4.6 4H4z"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6"/><path d="M17.9 6.6a7.6 7.6 0 0 1 0 10.8"/>',
      mute: '<path d="M4 10v4h3.4L12 18V6l-4.6 4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
      timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.8M9.6 3.5h4.8M12 3.5v3"/>',
      sliders: '<path d="M4.5 7h8.5M17 7h2.5M4.5 12h2.5M11 12h8.5M4.5 17h7.5M16 17h3.5"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="14" cy="17" r="2"/>',
      more: '<circle class="solid" cx="5.5" cy="12" r="1.5"/><circle class="solid" cx="12" cy="12" r="1.5"/><circle class="solid" cx="18.5" cy="12" r="1.5"/>',
      close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
      link: '<path d="M10.2 13.8a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1.1 1.1"/><path d="M13.8 10.2a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1.1-1.1"/>',
      passport: '<rect x="5.5" y="3.5" width="13" height="17" rx="2"/><circle cx="12" cy="10.5" r="3"/><path d="M9.2 16.2h5.6"/>',
      pip: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><rect x="11.5" y="11.5" width="6.5" height="5" rx="1"/>',
      eyeoff: '<path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/><path d="M4.5 4.5l15 15"/>',
      keyboard: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><path d="M7 10.2h.01M10.3 10.2h.01M13.7 10.2h.01M17 10.2h.01M8 14h8"/>',
      back: '<path d="M13.5 4.5h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-5"/><path d="M3.5 12h10M10 8.5l3.5 3.5-3.5 3.5"/>',
      tasking: '<rect x="6" y="5" width="12" height="15.5" rx="2"/><path d="M9.5 5V3.8h5V5M9 10.5h6M9 14h6M9 17.2h3"/>',
      radio: '<rect x="3.5" y="8.5" width="17" height="11" rx="2"/><circle cx="8.6" cy="14" r="2.6"/><path d="M14.2 12.4h3.4M14.2 15.6h3.4M7 8.5l9.5-4.6"/>',
      duty: '<rect x="4.5" y="5.5" width="15" height="14" rx="2"/><path d="M4.5 10h15M8.5 3.5v4M15.5 3.5v4"/><circle class="solid" cx="12" cy="14.6" r="1.6"/>',
      flame: '<path d="M12 21a5.5 5.5 0 0 0 5.5-5.5c0-2.6-1.6-4.3-2.8-6-.3 1.3-1 2.2-1.9 2.7.2-3-1-6-3.3-8.2.2 3-1 4.8-2.2 6.5-.8 1.3-.8 3.1-.8 5A5.5 5.5 0 0 0 12 21z"/>'
    }[name];
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  }
  function link(s) {
    return '?s=' + s + (STILL ? '&still=1' : '');
  }

  /* ------------------------------------------------------------ shared pieces */
  function scene(name) {
    return '<div class="scene" style="background-image:url(../scenes/' + (isPhone ? 'p-' : 'd-') + name + '.jpg)"></div>';
  }

  function bar(opts) {
    var st = STATIONS[S.station];
    var sprint = S.sprint
      ? '<button class="bar-btn b-sprint is-running" type="button" aria-label="Sprint running, ' + S.sprint + ' left. Pause sprint">' + ico('timer') +
        '<span class="lbl-sprint">Sprint</span><span class="count">' + S.sprint + '</span></button>'
      : '<button class="bar-btn b-sprint" type="button" aria-label="Start a 25-minute drafting sprint">' + ico('timer') + '<span>Sprint</span></button>';
    return (
      '<div class="bar" role="region" aria-label="Player">' +
      '<div class="bar-left">' +
      '<button class="play" type="button" aria-label="Pause">' + ico('pause') + '</button>' +
      '<p class="now" title="Chord, section and tempo of what is playing right now">Now:<span class="mono">' + esc(S.now) + '</span></p>' +
      '</div>' +
      '<div class="tuner" role="group" aria-label="Station">' +
      '<button class="tuner-step" type="button" aria-label="Previous station">' + ico('prev') + '</button>' +
      '<button class="tuner-main" type="button" id="tuner" aria-haspopup="dialog" aria-expanded="' + !!opts.sheet + '" aria-label="' + esc(st.name) + ', ' + esc(st.post) + '. Open the station list">' +
      '<span class="tuner-text"><span class="tuner-name">' + esc(st.name) + '</span><span class="tuner-post">' + esc(st.post) + '</span></span>' +
      ico('up', 'tuner-caret') +
      '</button>' +
      '<button class="tuner-step" type="button" aria-label="Next station">' + ico('next') + '</button>' +
      '</div>' +
      '<div class="bar-right">' +
      '<div class="vol"><button class="icon-btn" type="button" aria-label="Mute">' + ico('volume') + '</button>' +
      '<input type="range" min="0" max="100" value="' + S.volume + '" aria-label="Volume"></div>' +
      sprint +
      '<button class="bar-btn b-mix" type="button" id="btn-mix" aria-expanded="' + !!opts.mix + '">' + ico('sliders') + '<span>Mix</span></button>' +
      '<button class="bar-btn b-more" type="button" id="btn-more" aria-haspopup="menu" aria-expanded="false">' + ico('more') + '<span>More</span></button>' +
      '</div>' +
      '</div>'
    );
  }

  function slim() {
    var st = STATIONS[S.station];
    return (
      '<div class="slim" role="region" aria-label="Player, resting">' +
      '<button class="icon-btn" type="button" aria-label="Pause">' + ico('pause') + '</button>' +
      '<span class="slim-id"><span class="slim-name">' + esc(st.name) + '</span> <span class="slim-post">' + esc(st.post) + '</span></span>' +
      (S.sprint ? '<span class="slim-sprint">' + ico('timer') + '<span class="vh">Sprint, time left</span><span class="count">' + S.sprint + '</span></span>' : '') +
      '</div>'
    );
  }

  function keycaps(keys) {
    return keys.map(function (k) { return '<kbd>' + k + '</kbd>'; }).join('');
  }

  function sheet(view) {
    var groups;
    if (view === 'tasking') {
      groups = TASKING_GROUPS.map(function (g) {
        return (
          '<section><div class="group-head"><h3>' + g.name + '</h3></div><ul>' +
          g.ids.map(function (id) {
            var t = TASKINGS[id];
            return '<li><button class="row' + (id === S.tasking ? ' is-current' : '') + '" type="button"><span class="row-text"><span class="row-name">' + esc(t[0]) +
              '</span><span class="row-sub">' + esc(t[1]) + '</span></span>' + (id === S.tasking ? '<span class="row-key"><span class="row-live">Set</span></span>' : '') + '</button></li>';
          }).join('') +
          '</ul></section>'
        );
      });
    } else {
      groups = STATION_GROUPS.map(function (g) {
        return (
          '<section><div class="group-head"><h3>' + g.name + '</h3><span>' + g.note + '</span></div><ul>' +
          g.ids.map(function (id) {
            var st = STATIONS[id];
            var cur = id === S.station;
            return '<li><button class="row' + (cur ? ' is-current' : '') + '" type="button"' + (cur ? ' aria-current="true"' : '') + '><span class="row-text"><span class="row-name">' + esc(st.name) +
              '</span><span class="row-sub">' + esc(st.post) + '</span></span><span class="row-key">' + (cur ? '<span class="row-live">Playing</span>' : '') + keycaps(st.key) + '</span></button></li>';
          }).join('') +
          '</ul></section>'
        );
      });
    }
    return (
      '<div class="sheet" id="sheet" role="dialog" aria-label="Stations">' +
      '<div class="sheet-grab" aria-hidden="true"></div>' +
      '<div class="sheet-head">' +
      '<div class="seg" role="group" aria-label="List by">' +
      '<button type="button" data-view="station" aria-pressed="' + (view !== 'tasking') + '">16 stations</button>' +
      '<button type="button" data-view="tasking" aria-pressed="' + (view === 'tasking') + '">By tasking</button>' +
      '</div>' +
      '<button class="icon-btn" type="button" id="sheet-close" aria-label="Close station list">' + ico('close') + '</button>' +
      '</div>' +
      '<div class="groups">' + groups.join('') + '</div>' +
      '</div>'
    );
  }

  function mix() {
    var T = SETUPS.tune;
    return (
      '<aside class="mix" id="mix" aria-label="Mix">' +
      '<div class="mix-head"><h2 class="mix-title">Mix</h2><div class="mix-head-tools">' +
      '<button class="text-btn" type="button">Reset to station</button>' +
      '<button class="icon-btn" type="button" id="mix-close" aria-label="Close mix">' + ico('close') + '</button></div></div>' +
      '<section class="mix-section"><h3>Shape</h3>' +
      T.shape.map(function (r, i) {
        return '<div class="shape-row"><label for="sh' + i + '">' + r[0] + '</label><output>' + r[2] + '</output>' +
          '<input id="sh' + i + '" type="range" min="0" max="100" value="' + r[1] + '">' +
          '<div class="ends" aria-hidden="true"><span>' + r[3] + '</span><span>' + r[4] + '</span></div></div>';
      }).join('') +
      '</section>' +
      '<section class="mix-section"><h3>Layers</h3>' +
      T.layers.map(function (r, i) {
        return '<div class="layer-row"><label for="ly' + i + '">' + r[0] + '</label><input id="ly' + i + '" type="range" min="0" max="100" value="' + r[1] + '"><output>' + r[1] + '%</output></div>';
      }).join('') +
      '</section>' +
      '<div class="folds">' +
      T.folds.map(function (f) {
        return '<button class="fold" type="button" aria-expanded="false"><span class="fold-name">' + f[0] + '</span><span class="fold-now">' + f[1] + '</span>' + ico('down') + '</button>';
      }).join('') +
      '</div>' +
      '</aside>'
    );
  }

  function menu(hot) {
    function item(icon, title, sub, key, href, isHot) {
      var tag = href ? 'a' : 'button';
      return '<' + tag + ' class="menu-item' + (isHot ? ' is-hot' : '') + '" role="menuitem"' + (href ? ' href="' + href + '"' : ' type="button"') + '>' + ico(icon) +
        '<span><span class="menu-title">' + title + '</span>' + (sub ? '<span class="menu-sub">' + sub + '</span>' : '') + '</span>' + (key ? '<kbd>' + key + '</kbd>' : '<span></span>') + '</' + tag + '>';
    }
    return (
      '<div class="menu" id="menu" role="menu" aria-label="More">' +
      '<div class="menu-group">' +
      item('link', 'Cable code &amp; share', '<span class="mono">26-DUBLIN-3592</span> \u00b7 copy code or link') +
      item('passport', 'Diplomatic Passport', 'Your private record of posts served', '', link('passport')) +
      '</div><div class="menu-group">' +
      item('pip', 'Mini player', 'On TDY: a small window that stays on top while you work elsewhere', '', link('mini'), hot === 'mini') +
      item('eyeoff', 'Hide controls', 'Leave only the view', 'H') +
      item('keyboard', 'Keyboard shortcuts', '', '?') +
      '</div></div>'
    );
  }

  /* ------------------------------------------------------------ states */
  function renderArrive() {
    return (
      scene(S.scene) +
      '<div class="arrive-scrim"></div>' +
      '<main class="arrive-block">' +
      '<h1 class="wordmark">DipLoFi</h1>' +
      '<p class="arrive-line">Focus radio for the long hours at post, composed live in your browser.</p>' +
      '<div class="arrive-actions">' +
      '<a class="tune-in" href="' + link('playing') + '"><span class="tune-in-disc">' + ico('play') + '</span>' +
      '<span class="tune-in-text"><span class="tune-in-verb">Tune in</span><span class="tune-in-what">Lo-Fi Study · The Chancery Desk</span></span></a>' +
      '<ul class="choices">' +
      '<li><a class="choice" href="' + link('tune') + '&view=tasking">' + ico('tasking') + 'Pick by tasking' + ico('next', 'chev') + '</a></li>' +
      '<li><a class="choice" href="' + link('tune') + '">' + ico('radio') + 'All 16 stations' + ico('next', 'chev') + '</a></li>' +
      '<li><a class="choice" href="' + link('playing') + '">' + ico('duty') + 'Today’s Duty Officer mix' + ico('next', 'chev') + '</a></li>' +
      '</ul></div></main>' +
      '<footer class="arrive-foot"><p><span>Nothing streamed</span><span>no accounts</span><span>works offline</span></p>' +
      '<p class="view">Tonight’s view: Embassy Window, a rainy capital skyline</p></footer>'
    );
  }

  function renderPlayer(open) {
    return (
      scene(S.scene) +
      '<h1 class="vh">DipLoFi, playing ' + esc(STATIONS[S.station].name) + '</h1>' +
      '<div class="bar-scrim"></div>' +
      (open.sheet ? '' : '<p class="dispatch" id="dispatch">' + esc(S.dispatch) + '</p>') +
      (open.mix && !isPhone ? mix() : '') +
      bar(open) +
      (STATE === 'playing' ? slim() : '') +
      (open.sheet ? sheet(VIEW) : '')
    );
  }

  /* ---- passport drawing ---- */
  function wave(cx, cy, w, amp, period) {
    var pts = [];
    for (var x = -w / 2; x <= w / 2; x += 1) {
      var env = amp * Math.exp(-Math.pow(x / (w * 0.26), 2)) + 1.2;
      pts.push((cx + x).toFixed(1) + ',' + (cy + env * Math.sin((x / period) * Math.PI * 2)).toFixed(2));
    }
    return 'M' + pts.join('L');
  }
  function device(cls) {
    /* invented device: a bare globe crossed by a sound wave */
    return (
      '<svg class="' + (cls || 'pp-device') + '" viewBox="0 0 104 104" aria-hidden="true">' +
      '<circle cx="52" cy="52" r="38"/>' +
      '<ellipse cx="52" cy="52" rx="17" ry="38"/>' +
      '<path d="M20.5 31h63M20.5 73h63"/>' +
      '<path d="' + wave(52, 52, 96, 13, 10.5) + '"/>' +
      '</svg>'
    );
  }
  function guilloche(w, h, variant) {
    var out = [];
    var k, x, t;
    /* lathe bands, top and bottom */
    function band(y0, amp, period, n, colour) {
      for (k = 0; k < n; k++) {
        var pts = [];
        for (x = -4; x <= w + 4; x += 3) {
          pts.push(x + ',' + (y0 + amp * Math.sin((x / period) * Math.PI * 2 + (k * Math.PI * 2) / n)).toFixed(2));
        }
        out.push('<path d="M' + pts.join('L') + '" stroke="' + colour + '"/>');
      }
    }
    if (!isPhone) {
      band(15, 10, 78, 7, 'rgba(160,128,58,0.36)');
      band(h - 15, 10, 78, 7, variant ? 'rgba(160,128,58,0.36)' : 'rgba(62,128,122,0.3)');
    }
    /* rosette */
    var cx = variant ? w * 0.62 : w * 0.3;
    var cy = variant ? h * 0.42 : h * 0.6;
    for (k = 0; k < 14; k++) {
      var p = [];
      var R = 54 + k * 13;
      for (t = 0; t <= 360; t += 1.5) {
        var a = (t * Math.PI) / 180;
        var r = R * (1 + 0.085 * Math.sin(12 * a + k * 0.5));
        p.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
      }
      out.push('<path d="M' + p.join('L') + 'Z" stroke="' + (k % 2 ? 'rgba(160,128,58,0.26)' : 'rgba(62,128,122,0.2)') + '"/>');
    }
    return '<svg class="guilloche" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid slice" fill="none" stroke-width="0.6" aria-hidden="true">' + out.join('') + '</svg>';
  }
  var INK = { blue: 'var(--stamp-blue)', red: 'var(--stamp-red)', green: 'var(--stamp-green)', violet: 'var(--stamp-violet)' };
  var stampN = 0;
  function entryStamp(s) {
    var title = s.title.toUpperCase();
    var oval = s.shape === 'oval';
    var w = Math.round(Math.max(156, title.length * 9.5 + (oval ? 62 : 30)));
    var h = oval ? 70 : 62;
    var c = INK[s.ink];
    var f = 'url(#ink' + ((stampN++ % 3) + 1) + ')';
    var frame, text;
    if (oval) {
      frame = '<ellipse cx="' + w / 2 + '" cy="35" rx="' + (w / 2 - 2) + '" ry="33" stroke-width="2.2"/><ellipse cx="' + w / 2 + '" cy="35" rx="' + (w / 2 - 6.5) + '" ry="28.5" stroke-width="0.8"/>';
      text =
        '<text x="' + w / 2 + '" y="19" text-anchor="middle" font-size="8" letter-spacing="1.8">ADMITTED</text>' +
        '<text x="' + w / 2 + '" y="39.5" text-anchor="middle" font-size="12.5" letter-spacing="0.7" textLength="' + (title.length * 9.3) + '">' + esc(title) + '</text>' +
        '<text x="' + w / 2 + '" y="55" text-anchor="middle" font-family="JetBrains Mono" font-weight="600" font-size="9.5" letter-spacing="0.6">' + s.date + '</text>';
    } else {
      frame = s.shape === 'notch'
        ? '<path d="M9 1.5H' + (w - 9) + 'L' + (w - 1.5) + ' 9V' + (h - 9) + 'L' + (w - 9) + ' ' + (h - 1.5) + 'H9L1.5 ' + (h - 9) + 'V9Z" stroke-width="2.2"/>'
        : '<rect x="1.5" y="1.5" width="' + (w - 3) + '" height="' + (h - 3) + '" rx="4" stroke-width="2.2"/><rect x="5.5" y="5.5" width="' + (w - 11) + '" height="' + (h - 11) + '" rx="2" stroke-width="0.8"/>';
      text =
        '<text x="13" y="19.5" font-size="8" letter-spacing="1.8">ADMITTED</text>' +
        '<text x="' + (w - 13) + '" y="19.5" text-anchor="end" font-family="JetBrains Mono" font-weight="600" font-size="9.5" letter-spacing="0.4">' + s.date + '</text>' +
        '<text x="' + w / 2 + '" y="38.5" text-anchor="middle" font-size="12.5" letter-spacing="0.7" textLength="' + (w - 28) + '">' + esc(title) + '</text>' +
        '<path d="M13 44.5H' + (w - 13) + '" stroke-width="0.8"/>' +
        '<text x="13" y="54" font-size="7.5" letter-spacing="1.4">' + esc(s.station.toUpperCase()) + '</text>';
    }
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Admitted, ' + esc(s.title) + ', ' + s.date + '">' +
      '<g filter="' + f + '" fill="none" stroke="' + c + '">' + frame + '<g fill="' + c + '" stroke="none" font-family="Inter" font-weight="800">' + text + '</g></g></svg>';
  }
  function cityStamp(s) {
    var c = INK[s.ink];
    var id = 'arc' + stampN;
    var f = 'url(#ink' + ((stampN++ % 3) + 1) + ')';
    return '<svg width="86" height="86" viewBox="0 0 88 88" role="img" aria-label="Cable-code city, ' + s.city + ', ' + s.date + '">' +
      '<defs><path id="' + id + 't" d="M16 44A28 28 0 0 1 72 44"/><path id="' + id + 'b" d="M9.5 44A34.5 34.5 0 0 0 78.5 44"/></defs>' +
      '<g filter="' + f + '" fill="none" stroke="' + c + '">' +
      '<circle cx="44" cy="44" r="41.5" stroke-width="2"/><circle cx="44" cy="44" r="37.6" stroke-width="0.7"/>' +
      '<path d="M14 37.5H74M14 51.5H74" stroke-width="0.8"/>' +
      '<g fill="' + c + '" stroke="none" font-family="Inter" font-weight="800">' +
      '<text font-size="' + (s.city.length > 7 ? 8.2 : 9.6) + '" letter-spacing="1.3"><textPath href="#' + id + 't" startOffset="50%" text-anchor="middle">' + s.city + '</textPath></text>' +
      '<text font-size="6" letter-spacing="1.5"><textPath href="#' + id + 'b" startOffset="50%" text-anchor="middle">CABLE ROUTE</textPath></text>' +
      '<text x="44" y="47.6" text-anchor="middle" font-family="JetBrains Mono" font-weight="600" font-size="9.4" letter-spacing="0.2">' + s.date + '</text>' +
      '</g></g></svg>';
  }
  function endorseStamp(lines, ink, rot) {
    var c = INK[ink];
    var longest = lines.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
    var w = Math.round(longest * 7.2 + 20);
    var h = 12 + lines.length * 12.6;
    var f = 'url(#ink' + ((stampN++ % 3) + 1) + ')';
    return '<svg width="' + w + '" height="' + (h + 6) + '" viewBox="0 -3 ' + w + ' ' + (h + 6) + '" role="img" aria-label="' + esc(lines.join(' ')) + '">' +
      '<g transform="rotate(' + rot + ' ' + w / 2 + ' ' + h / 2 + ')" filter="' + f + '" fill="none" stroke="' + c + '">' +
      '<rect x="1.5" y="1.5" width="' + (w - 3) + '" height="' + (h - 3) + '" rx="3" stroke-width="1.8"/>' +
      '<g fill="' + c + '" stroke="none" font-family="Inter" font-weight="800" font-size="9.8" letter-spacing="0.85">' +
      lines.map(function (l, i) { return '<text x="' + w / 2 + '" y="' + (16.2 + i * 12.6) + '" text-anchor="middle">' + esc(l) + '</text>'; }).join('') +
      '</g></g></svg>';
  }
  function inkFilters() {
    function f(id, seed, seed2) {
      return '<filter id="' + id + '" x="-6%" y="-10%" width="112%" height="120%" color-interpolation-filters="sRGB">' +
        '<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="' + seed + '" result="n"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="n" scale="1.5" xChannelSelector="R" yChannelSelector="G" result="d"/>' +
        '<feTurbulence type="fractalNoise" baseFrequency="0.03 0.07" numOctaves="3" seed="' + seed2 + '" result="b"/>' +
        '<feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.9 1.74" result="m"/>' +
        '<feComposite in="d" in2="m" operator="in"/></filter>';
    }
    return '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' + f('ink1', 3, 11) + f('ink2', 7, 23) + f('ink3', 12, 5) + '</defs></svg>';
  }
  function rosterChart() {
    var hrs = [3.6, 3.1, 2.1, 1.0, 0.4, 0, 0, 0.2, 0.7, 1.4, 1.7, 1.0, 0.4, 0.8, 1.5, 1.8, 1.4, 0.8, 0.6, 1.3, 3.2, 4.4, 5.0, 4.9];
    var W = 450, base = 62, step = W / 24, bw = 13;
    var bars = hrs.map(function (v, i) {
      var bh = Math.max(1.2, (v / 5) * 58);
      return '<rect x="' + (i * step + (step - bw) / 2).toFixed(2) + '" y="' + (base - bh).toFixed(1) + '" width="' + bw + '" height="' + bh.toFixed(1) + '" rx="1.5" fill="' + (i < 5 ? 'var(--stamp-red)' : 'var(--paper-ink)') + '"/>';
    }).join('');
    var ticks = [0, 6, 12, 18, 24].map(function (t) {
      var x = t * step;
      return '<path d="M' + x + ' ' + (base + 3) + 'v5" stroke="var(--paper-ink)" stroke-width="0.8"/>' +
        '<text x="' + x + '" y="' + (base + 20) + '" text-anchor="' + (t === 0 ? 'start' : t === 24 ? 'end' : 'middle') + '">' + (t < 10 ? '0' + t : t) + ':00</text>';
    }).join('');
    return '<svg viewBox="0 0 450 86" role="img" aria-label="Hours listened by hour of the day. Most listening falls between eight in the evening and two in the morning.">' + bars +
      '<path d="M0 ' + (base + 3) + 'H450" stroke="var(--paper-ink)" stroke-width="0.8"/>' +
      '<g font-family="JetBrains Mono" font-size="10" fill="var(--paper-ink)" opacity="0.8">' + ticks + '</g></svg>';
  }
  function portrait() {
    var rings = '';
    for (var k = 0; k < 9; k++) {
      var p = [];
      var R = 14 + k * 9;
      for (var t = 0; t <= 360; t += 2) {
        var a = (t * Math.PI) / 180;
        var r = R * (1 + 0.1 * Math.sin(10 * a + k * 0.6));
        p.push((62 + r * Math.cos(a)).toFixed(1) + ',' + (74 + r * Math.sin(a)).toFixed(1));
      }
      rings += '<path d="M' + p.join('L') + 'Z"/>';
    }
    return '<svg viewBox="0 0 124 158" role="img" aria-label="No photograph. A pair of headphones stands in for the bearer.">' +
      '<g fill="none" stroke="rgba(160,128,58,0.42)" stroke-width="0.6">' + rings + '</g>' +
      '<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M34 92V78a28 28 0 0 1 56 0v14"/>' +
      '<rect x="27" y="88" width="15" height="27" rx="6"/><rect x="82" y="88" width="15" height="27" rx="6"/>' +
      '</g></svg>';
  }

  var ENTRY = [
    { title: 'The Chancery Desk', station: 'Lo-Fi Study', date: '02 NOV 2026', ink: 'blue', shape: 'rect', x: 0, y: 6, r: -4 },
    { title: 'The Residence Salon', station: 'Felt Piano', date: '03 NOV 2026', ink: 'green', shape: 'notch', x: 238, y: 30, r: 3 },
    { title: 'Consulate Veranda', station: 'Bossa Nova', date: '07 NOV 2026', ink: 'violet', shape: 'oval', x: 10, y: 92, r: 3 },
    { title: 'National Day Reception', station: 'Caf\u00e9 Jazz', date: '09 NOV 2026', ink: 'red', shape: 'rect', x: 210, y: 164, r: -5 },
    { title: 'Night Duty Officer', station: 'Future Garage', date: '14 NOV 2026', ink: 'blue', shape: 'notch', x: 0, y: 184, r: -2 },
    { title: 'The Back Channel', station: 'Dub Techno', date: '21 NOV 2026', ink: 'violet', shape: 'rect', x: 28, y: 266, r: 4 },
    { title: 'Orbital Attach\u00e9', station: 'Space Ambient', date: '28 NOV 2026', ink: 'green', shape: 'oval', x: 242, y: 244, r: -3 },
    { title: 'The Tea Protocol', station: 'Zen Garden', date: '05 DEC 2026', ink: 'blue', shape: 'rect', x: 0, y: 344, r: -3 },
    { title: 'Country Team Prep', station: 'Liquid Drum & Bass', date: '13 DEC 2026', ink: 'red', shape: 'notch', x: 236, y: 368, r: 2 }
  ];
  var CITY = [
    { city: 'DUBLIN', date: '02 NOV 26', ink: 'red', x: 180, y: -12, r: 9, row: 0 },
    { city: 'KYOTO', date: '07 NOV 26', ink: 'blue', x: 352, y: 88, r: -11, row: 1 },
    { city: 'NAIROBI', date: '14 NOV 26', ink: 'green', x: 186, y: 216, r: 7, row: 2 },
    { city: 'GENEVA', date: '22 NOV 26', ink: 'violet', x: 366, y: 298, r: -6, row: 4 },
    { city: 'SUVA', date: '30 NOV 26', ink: 'red', x: 178, y: 312, r: 13, row: 5 },
    { city: 'REYKJAVIK', date: '13 DEC 26', ink: 'blue', x: 138, y: 384, r: -8, row: 7 }
  ];
  var BID = ['tropical', 'indie', 'stutter', 'synthwave', 'chiptune', 'downtempo', 'packout'];
  var ENDORSE = [
    [['CANCELLED', 'WITHOUT PREJUDICE'], 'red', -2.2, 'Skipped a station within ten seconds.'],
    [['HARDSHIP', 'DIFFERENTIAL 25%'], 'violet', 1.6, 'Ten hours between midnight and five.'],
    [['HANDSHAKE ACCEPTED'], 'green', -1.4, 'Opened a mix someone shared.'],
    [['CLEARED BY: EVERYONE'], 'blue', 2, 'Locked chords, beat and melody.'],
    [['R&R TAKEN'], 'green', -3, 'Sat through a whole break.'],
    [['CURTAILED', 'NO FAULT OF THE BEARER'], 'red', 1.2, 'Abandoned a sprint.']
  ];

  function stampsField() {
    var html = '';
    var i;
    if (isPhone) {
      for (i = 0; i < ENTRY.length; i++) {
        html += '<div class="stamp" style="' + (i % 2 ? 'right:0' : 'left:0') + ';top:' + (i * 76 + 6) + 'px;transform:rotate(' + ENTRY[i].r + 'deg)">' + entryStamp(ENTRY[i]) + '</div>';
      }
      for (i = 0; i < CITY.length; i++) {
        html += '<div class="stamp" style="' + (CITY[i].row % 2 ? 'left:2px' : 'right:0') + ';top:' + (CITY[i].row * 76 + 14) + 'px;transform:rotate(' + CITY[i].r + 'deg)">' + cityStamp(CITY[i]) + '</div>';
      }
    } else {
      ENTRY.forEach(function (s) {
        html += '<div class="stamp" style="left:' + s.x + 'px;top:' + s.y + 'px;transform:rotate(' + s.r + 'deg)">' + entryStamp(s) + '</div>';
      });
      CITY.forEach(function (s) {
        html += '<div class="stamp" style="left:' + s.x + 'px;top:' + s.y + 'px;transform:rotate(' + s.r + 'deg)">' + cityStamp(s) + '</div>';
      });
    }
    return '<div class="stamps">' + html + '</div>';
  }
  function field(label, value, cls, small) {
    return '<div class="field' + (cls && cls.indexOf('wide') > -1 ? ' wide' : '') + '"><dt>' + label + '</dt><dd' + (cls && cls.indexOf('mono') > -1 ? ' class="mono"' : '') + '>' + value + (small ? '<small>' + small + '</small>' : '') + '</dd></div>';
  }
  function mrz() {
    function pad(s) { while (s.length < 44) s += '<'; return s; }
    return '<p class="mrz" aria-label="Machine-readable zone, decorative. It encodes the numbers above.">' +
      esc(pad('P<DLF<LISTENER<<THE')) + '\n' + esc(pad('26DUBLIN3592<<0412H<<09P16<<037S<<006T')) + '</p>';
  }
  function endorsements() {
    return '<section class="endorse"><h2 class="p-h">Endorsements <small>earned, not requested</small></h2><div class="endorse-grid">' +
      ENDORSE.map(function (e) { return '<div class="endorse-cell">' + endorseStamp(e[0], e[1], e[2]) + '<p>' + e[3] + '</p></div>'; }).join('') +
      '</div></section>';
  }
  function roster() {
    return '<section class="roster"><h2 class="p-h">Duty roster <small>hours of the day in service; red is midnight to five</small></h2>' + rosterChart() + '</section>';
  }
  function footNote() {
    return '<p class="pp-kept">Kept only in this browser.</p>' +
      '<button class="burn" type="button">' + ico('flame') + '<span>Burn bag: erase this passport</span></button>';
  }

  function renderPassport() {
    var idFields =
      field('Bearer', 'The Listener') +
      field('Rank', 'First Secretary', '', 'Counselor at 60 h') +
      field('Issued, first visit', '02 Nov 2026') +
      field('No.', '26-DUBLIN-3592', 'mono');
    var numFields =
      field('Time in service', '41 h 20 min') +
      field('Posts served', '9 of 16') +
      field('Sprints filed', '37') +
      field('Longest tour', '6 days in a row');
    var bearer = isPhone
      ? '<div class="bearer"><div class="portrait">' + portrait() + '</div><dl class="fields">' + field('Bearer', 'The Listener') + field('Rank', 'First Secretary') + field('Issued', '02 Nov 2026') + '</dl>' +
        '<dl class="fields-more">' + numFields + '</dl></div>'
      : '<div class="bearer"><div class="portrait">' + portrait() + '</div><dl class="fields">' + idFields + numFields + '</dl></div>';

    var left =
      '<article class="page page-left" aria-label="Bearer page">' + guilloche(510, 736, 0) +
      '<header class="page-head"><span class="pm">DipLoFi</span><span class="pd">Diplomatic Passport · unofficial</span></header>' +
      bearer + (isPhone ? '' : endorsements()) + roster() + mrz() + '</article>';
    var right =
      '<article class="page page-right" aria-label="Stamps">' + guilloche(510, 736, 1) +
      '<h2 class="p-h" style="padding-bottom:9px;border-bottom:1px solid var(--paper-line)">Posts served <small>9 of 16 stations, and six cable-code cities</small></h2>' +
      stampsField() +
      '<section class="bid"><h2 class="p-h">Bid list <small>posts not yet served</small></h2><div class="bid-grid">' +
      BID.map(function (id) { return '<div class="bid-slot"><b>' + esc(STATIONS[id].post) + '</b>' + esc(STATIONS[id].name) + '</div>'; }).join('') +
      '</div></section></article>';
    var third = isPhone
      ? '<article class="page" aria-label="Endorsements">' + guilloche(358, 420, 0) + endorsements() + '</article><div class="pp-foot">' + footNote() + '</div>'
      : '';

    var side =
      '<aside class="pp-side">' +
      '<div class="pp-cover" role="img" aria-label="Passport cover: Diplomatic Passport, DipLoFi, unofficial">' +
      '<span class="pp-cover-title">Diplomatic<br>Passport</span>' + device() +
      '<span><span class="pp-cover-mark">DipLoFi</span><br><span class="pp-cover-note">Unofficial</span></span></div>' +
      '<p class="pp-blurb">A private record of where you have listened. It is not a travel document, and no border will honour it.</p>' +
      footNote() + '</aside>';

    return (
      scene(S.scene) + '<div class="pp-veil"></div>' + inkFilters() +
      (isPhone
        ? '<header class="pp-top">' + device('pp-device') + '<h1>Diplomatic Passport</h1><a class="pp-close" href="' + link('playing') + '" aria-label="Close passport">' + ico('close') + '</a></header>'
        : '<h1 class="vh">Diplomatic Passport</h1><a class="pp-close" href="' + link('playing') + '">' + ico('close') + '<span>Close passport</span></a>') +
      '<main class="pp">' + side + '<div class="booklet">' + left + right + third + '</div></main>' +
      slim()
    );
  }

  function renderMini() {
    var st = STATIONS[S.station];
    var doc =
      '<div class="work" aria-label="A work window: a cable being drafted">' +
      '<div class="work-bar"><span>Draft cable 0347, not yet cleared</span>' + ico('close') + '</div>' +
      '<div class="work-tools" aria-hidden="true"><i style="width:54px"></i><i style="width:38px"></i><i style="width:38px"></i><i style="width:86px"></i><i style="width:38px"></i><i style="width:64px"></i></div>' +
      '<div class="sheetdoc">' +
      '<p class="class" style="margin-top:0">UNCLASSIFIED (OBVIOUSLY)</p>' +
      '<dl><dt>From</dt><dd>The Chancery Desk</dd><dt>To</dt><dd>Whoever Is Still Awake</dd><dt>Subject</dt><dd>Request for extension of deadline, third and final (probably)</dd></dl>' +
      '<p>1. (U) Summary. Post regrets to report that the quarterly report remains in draft. Morale is high. Tempo is 132 BPM. The drafter assesses that completion is achievable before opening of business, weather and inbox permitting.</p>' +
      '<p>2. (U) Background. The drafter sat down at 2100 with tea and a clean inbox. The inbox did not remain clean. The tea did not remain hot. Neither development is assessed to be the fault of the bearer.</p>' +
      '<p>3. (U) Action request. Post requests one (1) additional sprint of twenty-five minutes, with a five-minute break held in reserve. Clearance has been obtained from everyone, which the drafter finds<span class="caret"></span></p>' +
      '<div class="ghost" aria-hidden="true"><i style="width:96%"></i><i style="width:88%"></i><i style="width:60%"></i><i style="width:0"></i><i style="width:92%"></i><i style="width:70%"></i><i style="width:83%"></i><i style="width:40%"></i></div>' +
      '</div></div>';

    var mini =
      '<section class="mini" style="left:668px;top:676px" aria-label="Mini player, standard size">' +
      '<div class="mini-top"><div><div class="mini-name">' + esc(st.name) + '</div><div class="mini-post">' + esc(st.post) + '</div></div>' +
      '<div class="mini-sprint"><span>Sprint</span><span class="count">' + S.sprint + '</span></div></div>' +
      '<div class="mini-ctl">' +
      '<button class="icon-btn" type="button" aria-label="Previous station">' + ico('prev') + '</button>' +
      '<button class="play" type="button" aria-label="Pause">' + ico('pause') + '</button>' +
      '<button class="icon-btn" type="button" aria-label="Next station">' + ico('next') + '</button>' +
      '<button class="icon-btn" type="button" aria-label="Mute">' + ico('volume') + '</button>' +
      '<a class="mini-back" href="' + link('playing') + '">' + ico('back') + 'Return to post</a>' +
      '</div></section>';

    var strip =
      '<section class="strip" style="left:748px;top:604px" aria-label="Mini player, compact strip">' +
      '<button class="play" type="button" aria-label="Pause">' + ico('pause') + '</button>' +
      '<div class="strip-text"><span class="strip-name">' + esc(st.name) + '</span><span class="strip-sub"><span class="count">' + S.sprint + '</span> left</span></div>' +
      '<button class="icon-btn" type="button" aria-label="Next station">' + ico('next') + '</button>' +
      '<button class="icon-btn" type="button" aria-label="Mute">' + ico('volume') + '</button>' +
      '<a class="icon-btn" href="' + link('playing') + '" aria-label="Return to post" title="Return to post">' + ico('back') + '</a>' +
      '</section>';

    var vignette =
      '<div class="vignette" style="background-image:url(../scenes/d-' + S.scene + '.jpg)" aria-label="The main player, with More open">' +
      menu('mini') +
      '<div class="v-bar">' +
      '<span class="bar-btn b-sprint is-running">' + ico('timer') + '<span class="count">' + S.sprint + '</span></span>' +
      '<span class="bar-btn">' + ico('sliders') + '<span>Mix</span></span>' +
      '<span class="bar-btn" aria-expanded="true">' + ico('more') + '<span>More</span></span>' +
      '</div></div>';

    return (
      '<div class="desk">' + doc + strip + mini +
      '<div class="story"><h1>Mini player</h1>' +
      '<p class="story-lede">On TDY (temporary duty, away from your home post): the player moves to a corner of your screen and stays on top while you work in another app. It starts under More.</p></div>' +
      vignette +
      '<span class="note-rule" style="left:1016px;top:632px;width:30px"></span>' +
      '<p class="note" style="left:1056px;top:612px;width:336px"><b>Compact strip, 260 × 56</b>Drag the window smaller and it folds down to this.</p>' +
      '<span class="note-rule" style="left:1016px;top:751px;width:30px"></span>' +
      '<p class="note" style="left:1056px;top:722px;width:336px"><b>Standard, 340 × 150</b>Station, sprint countdown, transport, mute, and one way back: Return to post.</p>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ mount + behaviour */
  var app = document.getElementById('app');
  var open = { sheet: STATE === 'tune', mix: STATE === 'tune' };

  function mount() {
    stampN = 0;
    if (STATE === 'arrive') app.innerHTML = renderArrive();
    else if (STATE === 'passport') app.innerHTML = renderPassport();
    else if (STATE === 'mini') app.innerHTML = renderMini();
    else app.innerHTML = renderPlayer(open);
    document.body.className = 's-' + STATE + (STATE === 'playing' ? ' has-rest' : '');
    document.querySelectorAll('input[type=range]').forEach(function (el) {
      var set = function () { el.style.setProperty('--v', ((el.value - el.min) / (el.max - el.min)) * 100 + '%'); };
      set();
      el.addEventListener('input', set);
    });
    wire();
  }

  function wire() {
    var tuner = document.getElementById('tuner');
    if (tuner) tuner.addEventListener('click', function () { open.sheet = !open.sheet; mount(); });
    var btnMix = document.getElementById('btn-mix');
    if (btnMix) btnMix.addEventListener('click', function () { open.mix = !open.mix; if (isPhone) open.sheet = false; mount(); });
    var sc = document.getElementById('sheet-close');
    if (sc) sc.addEventListener('click', function () { open.sheet = false; mount(); });
    var mc = document.getElementById('mix-close');
    if (mc) mc.addEventListener('click', function () { open.mix = false; mount(); });
    document.querySelectorAll('.seg button').forEach(function (b) {
      b.addEventListener('click', function () { VIEW = b.dataset.view; mount(); });
    });
    var btnMore = document.getElementById('btn-more');
    if (btnMore) btnMore.addEventListener('click', function () {
      var m = document.getElementById('menu');
      if (m) { m.remove(); btnMore.setAttribute('aria-expanded', 'false'); return; }
      app.insertAdjacentHTML('beforeend', menu());
      btnMore.setAttribute('aria-expanded', 'true');
    });
  }

  /* The signature move: after a few idle seconds the desk lamp turns down.
     The bar slides away and a slim resting line takes its place; any movement brings it back. */
  var restTimer = 0;
  function wake() {
    document.body.classList.remove('is-resting');
    clearTimeout(restTimer);
    if (STATE === 'playing' && !STILL && !open.sheet && !open.mix) {
      restTimer = setTimeout(function () {
        if (!document.getElementById('menu')) document.body.classList.add('is-resting');
      }, 6000);
    }
  }
  ['pointermove', 'pointerdown', 'keydown', 'focusin'].forEach(function (ev) { window.addEventListener(ev, wake, { passive: true }); });
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (STATE === 'passport' || STATE === 'mini') { location.search = link('playing'); return; }
    var m = document.getElementById('menu');
    if (m) { m.remove(); return; }
    if (open.sheet || open.mix) { open.sheet = false; open.mix = false; mount(); }
  });
  phoneQuery.addEventListener('change', function (e) { isPhone = e.matches; mount(); });

  mount();
  if (params.get('rest') === '1') document.body.classList.add('is-resting');
  else wake();
})();
