// The pre-launch review (14 Dec 2026): one check for each finding, B1-B5 and M1-M8.
// Dev server only (it reads the store and modules through the dev server's /src paths).
// Usage: BASE=http://localhost:5173/ node prelaunch.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
// ONLY=B5,B3 runs just those groups (the group names below).
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (g) => !ONLY.length || ONLY.some((o) => g.split(', ').includes(o));
const T0 = Date.now(); const step = (m) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)} s] ${m}`);
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 400)); } };
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

// The store, the renderer and the sequencer, caught as they are used (nothing in the app changes).
const HOOKS = async (page) => { await HOOKS_(page); await page.keyboard.press('Shift'); await page.waitForFunction(() => !!window.__store, null, { timeout: 5000 }).catch(() => {}); }; // a key makes the app read its store
const HOOKS_ = async (page) => page.evaluate(async () => {
  const S = await import('/src/state.ts');
  const P = S.Store.prototype;
  if (!P.__h) { P.__h = 1; const get = P.get; P.get = function () { window.__store = this; return get.call(this); }; }
  const ent = performance.getEntriesByType('resource').map((e) => e.name);
  const find = (re, d) => ent.filter((n) => re.test(n)).pop() || d;
  const R = await import(find(/\/src\/visuals\/renderer\.ts/, '/src/visuals/renderer.ts'));
  const RP = R.WorldRenderer.prototype;
  if (!RP.__h) { RP.__h = 1; const rf = RP.renderFrame; RP.renderFrame = function (...a) { window.__r = this; window.__frameWorlds?.push(this.activeWorld); return rf.apply(this, a); }; }
  const Q = await import(find(/\/src\/audio\/sequencer\.ts/, '/src/audio/sequencer.ts'));
  const QP = Q.Sequencer.prototype;
  if (!QP.__h) { QP.__h = 1; const pb = QP.planBar; QP.planBar = function (...a) { window.__seq = this; return pb.apply(this, a); }; }
});
const st = (page) => page.evaluate(() => { const s = window.__store.get(); return { genre: s.config.genre, world: s.config.world, volume: s.volume, playing: s.isPlaying, muted: s.muted, ducked: s.ducked, guide: s.shortcutsOpen, zen: s.zenMode, q: s.quietHours.active, audioOnly: s.audioOnly, seed: s.config.seed }; });

async function open(browser, { blockStorage = false, clock = false, noPip = false, viewport = { width: 1440, height: 900 }, clipboard = true } = {}) {
  const ctx = await browser.newContext({ viewport, permissions: clipboard ? ['clipboard-read', 'clipboard-write'] : [] });
  await ctx.addInitScript(({ blockStorage, noPip }) => {
    if (noPip) { try { delete window.documentPictureInPicture; } catch {} Object.defineProperty(window, 'documentPictureInPicture', { value: undefined, configurable: true }); }
    if (blockStorage) {
      const deny = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
      Object.defineProperty(window, 'localStorage', { get: deny, configurable: true });
      Object.defineProperty(window, 'sessionStorage', { get: deny, configurable: true });
    } else if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); }
    window.__gl = { compile: 0, draw: 0 };
    const G = WebGL2RenderingContext.prototype;
    const c = G.compileShader, d = G.drawArrays;
    G.compileShader = function (...a) { window.__gl.compile++; return c.apply(this, a); };
    G.drawArrays = function (...a) { window.__gl.draw++; return d.apply(this, a); };
  }, { blockStorage, noPip });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  if (clock) await page.clock.install();
  return { ctx, page, errs };
}
const enter = async (page, hash = '') => {
  await page.goto(BASE + hash);
  await page.waitForSelector('#btn-tune-in');
  await HOOKS(page);
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1200);
};
const hashFor = (page, genre, seed = 'GENEVA-BRIEFING-042') => page.evaluate(async ({ genre, seed }) => { const S = await import('/src/state.ts'); return S.encodeConfigToHash(S.createDefaultConfig(genre, seed)); }, { genre, seed });

(async () => {
  const browser = await chromium.launch({ args: ARGS });

  if (want('B1')) {
  step('B1');
  // ---- B1: storage blocked outright: the app still starts, plays, answers keys and links.
    const { ctx, page, errs } = await open(browser, { blockStorage: true });
    await page.goto(BASE);
    await page.waitForSelector('#btn-tune-in');
    await HOOKS(page);
    const blocked = await page.evaluate(() => { try { void window.localStorage; return false; } catch { return true; } });
    ok(blocked, 'B1 storage really is blocked in this page');
    await page.click('#btn-tune-in');
    await page.waitForTimeout(1200);
    let s = await st(page);
    ok(s.playing, 'B1 plays with storage blocked', s);
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    ok(!(await st(page)).playing, 'B1 Space still pauses');
    const h = await hashFor(page, 'jazz');
    await page.evaluate((h) => { location.hash = h; }, h);
    await page.waitForTimeout(800);
    ok((await st(page)).genre === 'jazz', 'B1 a pasted link still tunes the station');
    await page.evaluate(() => document.getElementById('btn-passport').click());
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => !!document.querySelector('.pp-root')), 'B1 the Passport opens (for this visit only)');
    ok(errs.length === 0, 'B1 no page errors', errs);
    await ctx.close();
  }

  if (want('B2')) {
  step('B2');
  // ---- B2: the open Passport keeps scroll, focus and the copy message across listening ticks.
    const { ctx, page, errs } = await open(browser, { clock: true, viewport: { width: 1000, height: 640 } });
    await enter(page);
    await page.clock.runFor(1500);
    await page.evaluate(() => document.getElementById('btn-passport').click());
    await page.clock.runFor(300);
    const visible = (sel) => `[...document.querySelectorAll('${sel}')].find((el) => el.getClientRects().length > 0)`;
    await page.evaluate((v) => { const sc = document.querySelector('.pp'); sc.scrollTop = 260; eval(v).focus(); eval(v).click(); }, visible('.pp-copy'));
    await page.clock.runFor(500);
    const before = await page.evaluate((v) => { const f = document.querySelector('.fields'); f.__old = 1; return { top: document.querySelector('.pp').scrollTop, focus: document.activeElement?.className, note: eval(v)?.textContent }; }, visible('.pp-move-note'));
    ok(before.top > 100 && /pp-copy/.test(before.focus) && /Passport copied/.test(before.note || ''), 'B2 set-up: scrolled, Copy focused, copied note shown', before);
    await page.clock.fastForward(16_000); await page.clock.fastForward(16_000); // two listening ticks (a jump fires each timer once, no frame-by-frame)
    const after = await page.evaluate((v) => ({ replaced: !document.querySelector('.fields').__old, top: document.querySelector('.pp').scrollTop, focus: document.activeElement?.className, note: eval(v)?.textContent, mins: window.__store && 0 }), visible('.pp-move-note'));
    ok(after.replaced, 'B2 the counters were refreshed by the ticks');
    ok(after.top === before.top, 'B2 scroll kept', [before.top, after.top]);
    ok(after.focus === before.focus, 'B2 focus kept on Copy passport', after.focus);
    ok(after.note === before.note, 'B2 the copied note stays', after.note);
    // a new stamp (a station heard for the first time) redraws the page: still in place
    await page.evaluate(() => window.__store.selectGenre('dub'));
    await page.clock.runFor(3000);
    await page.clock.fastForward(16_000);
    const redraw = await page.evaluate((v) => ({ stamps: document.querySelector('.pp-stamps-head small')?.textContent, top: document.querySelector('.pp').scrollTop, focus: document.activeElement?.className, note: eval(v)?.textContent }), visible('.pp-move-note'));
    ok(/^2 of/.test(redraw.stamps || ''), 'B2 the new station stamp shows', redraw.stamps);
    ok(redraw.top === before.top && redraw.focus === before.focus && redraw.note === before.note, 'B2 a full redraw keeps scroll, focus and note', redraw);
    await page.keyboard.press('Escape');
    // the fallback when there is no clipboard: the code box stays open and selected through a tick
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')); document.getElementById('btn-passport').click(); });
    await page.clock.runFor(300);
    await page.evaluate((v) => eval(v).click(), visible('.pp-copy'));
    await page.clock.runFor(300);
    await page.clock.fastForward(16_000);
    const box = await page.evaluate((v) => { const t = eval(v); return { shown: !!t, len: t?.value.length || 0, focused: document.activeElement === t }; }, visible('.pp-code-out'));
    ok(box.shown && box.len > 20 && box.focused, 'B2 the code box stays open with the code, focused, across a tick', box);
    ok(errs.length === 0, 'B2 no page errors', errs);
    await ctx.close();
  }

  if (want('B4, M1, M2, Q')) {
  step('B4, M1, M2, Q');
  // ---- B4, M1, M2, Q: keys behind the guide, on the landing screen, the docked mini player, Q behind the Passport.
    const { ctx, page, errs } = await open(browser, { clock: false, noPip: true });
    await page.goto(BASE);
    await page.waitForSelector('#btn-tune-in');
    await HOOKS(page);
    // M1: on the landing screen the arrows are the page's (not volume), D does nothing, ] still picks the station
    await page.evaluate(() => { window.__dp = []; window.addEventListener('keydown', (e) => window.__dp.push(e.defaultPrevented)); });
    const l0 = await st(page);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('d');
    const l1 = await st(page);
    ok(l1.volume === l0.volume && (await page.evaluate(() => window.__dp[0])) === false, 'M1 ArrowDown on the landing screen scrolls, volume untouched');
    ok(!l1.ducked, 'M1 D on the landing screen does nothing');
    const cta0 = await page.textContent('#btn-tune-in');
    await page.keyboard.press(']');
    ok((await page.textContent('#btn-tune-in')) !== cta0, 'M1 ] on the landing screen still changes the station the button plays (by design)');
    await page.keyboard.press('[');
    await page.click('#btn-tune-in');
    await page.waitForTimeout(1200);
    // B4: the guide swallows the player's keys
    await page.keyboard.press('?');
    await page.waitForTimeout(200);
    let s = await st(page);
    ok(s.guide, 'B4 ? opens the guide');
    // (Focus starts on the guide's Close button, where Space presses it, as on any button: read from the text.)
    await page.evaluate(() => document.getElementById('shortcuts-card').focus());
    for (const k of ['ArrowDown', 'ArrowUp', 'Space', '3', 'm', 'd', 'n', ']', 'h', 'c', 'Control+z']) await page.keyboard.press(k);
    await page.waitForTimeout(300);
    const g = await st(page);
    ok(g.guide && g.volume === s.volume && g.playing === s.playing && g.genre === s.genre && g.muted === s.muted && !g.ducked && g.seed === s.seed && !g.zen, 'B4 behind the guide: no volume, play, station, mute, duck, variation, zen or undo', [s, g]);
    await page.keyboard.press('?');
    await page.waitForTimeout(200);
    ok(!(await st(page)).guide, 'B4 ? closes the guide');
    await page.keyboard.press('?');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    ok(!(await st(page)).guide, 'B4 Esc closes the guide');
    const v0 = (await st(page)).volume;
    await page.keyboard.press('ArrowDown');
    ok((await st(page)).volume < v0, 'B4 with the guide closed the arrows are volume again');
    // M2: docked mini player (no floating window in this browser)
    await page.evaluate(() => document.getElementById('btn-popout').click());
    await page.waitForTimeout(400);
    ok(await page.evaluate(() => !!document.querySelector('.mini-dock')), 'M2 the mini player docks');
    await page.keyboard.press('?');
    await page.waitForTimeout(200);
    ok(await page.evaluate(() => document.querySelector('.mini-dock').hasAttribute('inert')), 'M2 the dock waits behind the guide (inert)');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    ok(await page.evaluate(() => !document.querySelector('.mini-dock').hasAttribute('inert')), 'M2 and comes back when it closes');
    await page.evaluate(() => document.getElementById('btn-passport').click());
    await page.waitForTimeout(200);
    ok(await page.evaluate(() => document.querySelector('.mini-dock').hasAttribute('inert')), 'M2 the dock waits behind the Passport (inert)');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__store.updateUI({ volume: 0 }));
    await page.waitForTimeout(200);
    ok(await page.evaluate(() => document.querySelector('.mini-dock [data-mini="mute"]').innerHTML === document.getElementById('btn-mute')?.innerHTML), 'M2 volume at 0 shows the silent icon in the dock, as in the bar');
    await page.evaluate(() => window.__store.updateUI({ volume: 0.7 }));
    await page.keyboard.press('h');
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => { const a = document.querySelector('.zen-restore-btn').getBoundingClientRect(); const b = document.querySelector('.mini-dock').getBoundingClientRect(); return { a: [a.top, a.bottom, a.width], b: [b.top, b.bottom], overlap: a.width > 0 && !(a.bottom <= b.top || a.top >= b.bottom) }; });
    ok(r.a[2] > 0 && !r.overlap, 'M2 Zen "Show controls" sits above the dock, not under it', r);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => !document.querySelector('.mini-dock')), 'M2 Esc returns to post from the dock');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    ok(!(await st(page)).zen, 'M2 and the next Esc leaves zen');
    // Q behind the Passport
    await page.evaluate(() => window.__store.selectGenre('chiptune'));
    await page.waitForTimeout(800);
    await page.waitForFunction(() => !document.getElementById('questIntro-screen'), null, { timeout: 20_000 }).catch(() => {});
    await page.evaluate(() => document.getElementById('btn-passport').click());
    await page.waitForTimeout(200);
    await page.keyboard.press('q');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => !document.getElementById('questIntro-screen')), 'Q does not play the opening behind the Passport');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.keyboard.press('q');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => !!document.getElementById('questIntro-screen')), 'Q still replays it with the Passport closed');
    ok(errs.length === 0, 'keys: no page errors', errs);
    await ctx.close();
  }

  if (want('B5')) {
  step('B5');
  // ---- B5: across every section boundary the band is told the chord that really comes next (every station).
    const { ctx, page, errs } = await open(browser);
    await enter(page);
    const GEN = ['lofi', 'piano', 'bossa', 'tropical', 'indie', 'stutter', 'synthwave', 'liquid', 'garage', 'dub', 'ambient', 'zen', 'chiptune', 'jazz', 'downtempo', 'packout'];
    let mid = 0, jazzMid = 0;
    // Café Jazz: several cable codes, so that 32-bar standards (whose head ends mid-chorus) are among the tunes.
    const SEEDS = { jazz: ['26-GENEVA-0042', '26-LISBON-1207', '26-DUBLIN-3592', '26-KIGALI-1284', '26-HANOI-0815', '26-LIMA-2210'] };
    for (const g of GEN) {
      for (const [journey, seed] of [0.3, 0.8].flatMap((j) => (SEEDS[g] || [null]).map((sd) => [j, sd]))) {
        await page.evaluate(({ g, journey, seed }) => { window.__store.selectGenre(g); window.__store.updateConfig(seed ? { journey, seed } : { journey }); }, { g, journey, seed });
        await page.waitForTimeout(700);
        const res = await page.evaluate(() => {
          const q = window.__seq;
          if (!q) return { err: 'no sequencer' };
          const ch = q.chapter;
          const out = { bad: [], mid: 0, n: 0 };
          for (let bar = 0; bar < ch.totalBars - 1; bar++) {
            const b = q.planBar(bar), n = q.planBar(bar + 1);
            if (b.barInSection !== b.section.bars - 1) continue;
            out.n++;
            if ((bar + 1) % ch.phraseBars !== 0) out.mid++;
            if (JSON.stringify(b.nextChord) !== JSON.stringify(n.chord)) out.bad.push(bar);
          }
          return out;
        });
        ok(!res.err && res.bad.length === 0, `B5 ${g} journey ${journey}${seed ? ' ' + seed : ''}: next chord right at every section boundary`, res);
        mid += res.mid || 0;
        if (g === 'jazz') jazzMid += res.mid || 0;
      }
    }
    ok(jazzMid > 0, 'B5 Café Jazz has sections that end mid-chorus (the case the review found)', jazzMid);
    ok(errs.length === 0, 'B5 no page errors', errs);
    await ctx.close();
  }

  if (want('B3')) {
  step('B3');
  // ---- B3: Audio only builds and draws nothing, and turning it off shows the scene picked meanwhile.
    const { ctx, page, errs } = await open(browser);
    await enter(page);
    await page.waitForTimeout(800);
    ok(await page.evaluate(() => window.__gl.draw > 0), 'B3 set-up: the scene draws');
    // the Visa Window's hand cursor goes when the backdrop does
    await page.evaluate(() => { window.__store.selectGenre('lofi'); window.__store.updateConfig({ world: 'visaWindow' }); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const d = window.__r.vwDesk; d.hovering = true; document.documentElement.style.cursor = 'pointer'; });
    await page.evaluate(() => document.getElementById('toggle-audioonly').click());
    await page.waitForTimeout(400);
    ok(await page.evaluate(() => document.documentElement.style.cursor === ''), 'B3 the Visa Window hand cursor is given back');
    const g0 = await page.evaluate(() => ({ ...window.__gl }));
    await page.evaluate(() => { window.__store.selectGenre('ambient'); window.__store.updateConfig({ seed: 'LISBON-1207', lowPower: true }); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__store.selectGenre('synthwave'));
    await page.waitForTimeout(1500);
    const g1 = await page.evaluate(() => ({ ...window.__gl }));
    ok(g1.compile === g0.compile && g1.draw === g0.draw, 'B3 station, seed and saver changes in Audio only compile and draw nothing', [g0, g1]);
    const want = await page.evaluate(() => window.__store.get().config.world);
    await page.evaluate(() => { window.__frameWorlds = []; document.getElementById('toggle-audioonly').click(); });
    await page.waitForTimeout(1500);
    const fw = await page.evaluate(() => ({ frames: window.__frameWorlds.slice(0, 5), idx: window.__r.activeWorld }));
    ok(fw.frames.length > 0 && fw.frames.every((w) => w === fw.idx), 'B3 back from Audio only, the first frames are already the scene picked meanwhile (no old world)', { fw, want });
    ok(await page.evaluate(() => window.__gl.draw > 0), 'B3 and it draws again');
    // started in Audio only (kept setting): no context at all until the backdrop is turned on
    await page.evaluate(() => document.getElementById('toggle-audioonly').click());
    await page.waitForTimeout(1500);
    ok((await st(page)).audioOnly && (await page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:v2') || '{}').audioOnly)) === true, 'B3 set-up: Audio only on and kept');
    await page.reload();
    await page.waitForSelector('#btn-tune-in');
    await HOOKS(page);
    await page.click('#btn-tune-in');
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.__store.selectGenre('chiptune'));
    await page.waitForTimeout(1200);
    const g2 = await page.evaluate(() => ({ ...window.__gl }));
    ok(g2.compile === 0 && g2.draw === 0, 'B3 started in Audio only: nothing compiled or drawn after a station change', g2);
    ok(await page.evaluate(() => !document.getElementById('questIntro-screen')), 'B3 the 8-Bit Quest opening does not play in Audio only');
    await page.evaluate(() => { window.__frameWorlds = []; document.getElementById('toggle-audioonly').click(); });
    await page.waitForTimeout(1500);
    const fw2 = await page.evaluate(() => ({ frames: window.__frameWorlds.slice(0, 5), idx: window.__r?.activeWorld }));
    ok(fw2.frames.length > 0 && fw2.frames.every((w) => w === fw2.idx) && fw2.idx === 10, 'B3 turning the backdrop on shows 8-Bit Woods straight away', fw2);
    ok(await page.evaluate(() => !!document.getElementById('questIntro-screen')), 'B3 and the opening, held back until now, plays');
    ok(errs.length === 0, 'B3 no page errors', errs);
    await ctx.close();
  }

  if (want('M3, M4, M5, M6')) {
  step('M3, M4, M5, M6');
  // ---- M3, M4, M5, M6: Passport restore, Endless Range, Inbox Desk timers, Quiet Hours.
    const { ctx, page, errs } = await open(browser, { clock: true });
    await enter(page);
    await page.clock.runFor(1500);
    const m3 = await page.evaluate(async () => {
      const { Passport } = await import('/src/passport.ts');
      const { ENCOUNTER_IDS } = await import('/src/encounters.ts');
      const regular = ENCOUNTER_IDS.filter((k) => !k.startsWith('rare:'));
      const fresh = (heard = []) => { localStorage.removeItem('diplofi:passport'); return new Passport({ stationsHeard: heard, lifetimeSprints: 0 }); };
      const out = {};
      const a = fresh(['lofi']);
      regular.slice(0, Math.ceil(regular.length / 2)).forEach((k) => a.encountered(k));
      const b = fresh();
      regular.slice(Math.ceil(regular.length / 2)).forEach((k) => b.encountered(k));
      b.get().stamped.lofi = Date.UTC(2026, 0, 2);
      b.get().stamped.dub = 9e15; // past what a Date can hold
      out.everythingBefore = a.get().endorsed.everything !== undefined;
      out.restored = a.restoreCode(b.exportCode());
      out.everything = a.get().endorsed.everything !== undefined;
      out.lofi = a.get().stamped.lofi; // was 0 (ON FILE), b has a date
      out.dub = a.get().stamped.dub;
      out.dubDate = Number.isFinite(new Date(a.get().stamped.dub).getTime());
      const c = fresh();
      c.get().stamped.piano = Date.UTC(2026, 5, 1);
      const d = fresh(['piano']); // 0, ON FILE
      out.restored2 = c.restoreCode(d.exportCode());
      out.piano = c.get().stamped.piano;
      localStorage.removeItem('diplofi:passport');
      return out;
    });
    ok(!m3.everythingBefore && m3.restored && m3.everything, 'M3 two halves of the encounters, merged, earn Nothing Further to Report', m3);
    ok(m3.lofi === Date.UTC(2026, 0, 2), 'M3 a real date replaces ON FILE', m3.lofi);
    ok(m3.restored2 && m3.piano === Date.UTC(2026, 5, 1), 'M3 ON FILE never replaces a real date', m3.piano);
    ok(m3.dub <= 8.64e15 && m3.dubDate, 'M3 a date past what a Date can hold is clamped, never NaN', m3.dub);

    const m4 = await page.evaluate(async () => {
      const R = await import('/src/visuals/rangeSky.ts');
      const run = (rainAt) => {
        const sky = new R.RangeSky();
        const seen = [];
        sky.onSeen = (id) => seen.push(id);
        sky.start(R.RANGE_LAUNCH);
        for (let t = 0; t < 80; t += 0.1) sky.update(0.1, 0, t >= rainAt, false);
        return seen;
      };
      return { rainEarly: run(4), rainLate: run(30), dry: run(999) };
    });
    ok(m4.rainEarly.length === 0, 'M4 a launch cut short by rain before it cleared the ridges is not credited', m4);
    ok(m4.rainLate.length === 1 && m4.dry.length === 1, 'M4 one that was seen still is', m4);

    await page.evaluate(() => { window.__store.selectGenre('stutter'); window.__store.updateConfig({ world: 'deskInbox' }); });
    for (let i = 0; i < 20; i++) { await page.clock.runFor(500); if (await page.evaluate(() => !!window.__r?.desk?.desk)) break; }
    const m5 = await page.evaluate(() => {
      const d = window.__r.desk.desk;
      d.setActive(true);
      d.showReminder();
      d.showNotice('VPN', 'vpn');
      const had = d.calTimers.length + d.noteTimers.length;
      d.setActive(false);
      return { had, left: d.calTimers.length + d.noteTimers.length };
    });
    ok(m5.had > 0 && m5.left === 0, 'M5 leaving the Inbox Desk clears its reminder and notice timers', m5);

    for (const [how, fn] of [['Today’s mix', () => window.__store.applyDailyCable()], ['Surprise me', () => window.__store.randomizeAll()]]) {
      await page.evaluate(() => { if (!window.__store.get().quietHours.active) document.getElementById('toggle-quiet').click(); });
      await page.clock.runFor(1500);
      const on = (await st(page)).q;
      await page.evaluate(fn);
      await page.clock.runFor(500);
      ok(on && !(await st(page)).q, `M6 ${how} ends Quiet Hours`);
    }
    ok(errs.length === 0, 'M3-M6 no page errors', errs);
    await ctx.close();
  }

  if (want('M8')) {
  step('M8');
  // ---- M8: a scene's 15-minute stamp counts time with the page on screen, not a hidden tab's.
    const { ctx, page, errs } = await open(browser, { clock: true });
    await enter(page);
    await page.evaluate(() => { window.__store.selectGenre('lofi'); window.__store.updateConfig({ world: 'visaWindow' }); });
    await page.clock.runFor(2000);
    const hide = (on) => page.evaluate((on) => { Object.defineProperty(document, 'hidden', { get: () => on, configurable: true }); Object.defineProperty(document, 'visibilityState', { get: () => (on ? 'hidden' : 'visible'), configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, on);
    const stamped = () => page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || '{}').endorsed?.consular !== undefined);
    await hide(true);
    for (let i = 0; i < 12; i++) await page.clock.fastForward(85_000); // 17 min, one listening tick per jump
    ok(!(await stamped()), 'M8 17 minutes in a hidden tab do not earn the Visa Window stamp');
    await hide(false);
    for (let i = 0; i < 12; i++) await page.clock.fastForward(85_000);
    await page.clock.runFor(2000);
    ok(await stamped(), 'M8 16 minutes on screen do');
    ok(errs.length === 0, 'M8 no page errors', errs);
    await ctx.close();
  }

  await browser.close();
  console.log(`prelaunch: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
