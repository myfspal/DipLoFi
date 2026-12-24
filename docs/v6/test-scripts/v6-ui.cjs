// v6 Part 4 (UI): the seventeen stations, the Space Ambient lab, Desert Acoustic's controls and the Passport,
// at 1280x720 and 390x844, with no console or page errors. Saves screenshots to SHOTS (default /tmp/v6-shots).
// v6.0 (Border Post & UX runbook, Part 5): the dust storm (BorderScene.force(BP_SANDSTORM)), the toast clear
// of Far Station's notice board, the three overlays never stacked, the Passport's bid list, the quick switcher.
//   npm run dev -- --port 5173      (or a preview of a build)
//   node docs/v6/test-scripts/v6-ui.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5173/';
const SHOTS = process.env.SHOTS || '/tmp/v6-shots';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('PASS', m); } else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(SHOTS, { recursive: true });

// An existing listener: three stations stamped, a city, and two endorsements, from before v6.
const OLD_PASSPORT = JSON.stringify({
  since: Date.now() - 86400000 * 40, seen: Date.now() - 86400000, listenedMin: 600, hourMin: new Array(24).fill(25), languageMin: 0, sprints: 12,
  stamped: { lofi: Date.now() - 86400000 * 40, jazz: Date.now() - 86400000 * 20, ambient: Date.now() - 86400000 * 3 },
  cities: {}, firstCode: 'GENEVA-BRIEFING-042', endorsed: {}, encounters: {},
});

async function run(browser, viewport, tag) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 900, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/GL Driver Message|WebGL/.test(m.text())) errs.push(m.text()); });
  // Seed the old Passport before the app first loads (a page that is already running would save its own over it).
  await page.addInitScript((pp) => {
    if (sessionStorage.getItem('v6-seeded')) return;
    sessionStorage.setItem('v6-seeded', '1');
    localStorage.clear();
    localStorage.setItem('diplofi:passport', pp);
  }, OLD_PASSPORT);
  await page.goto(BASE + '#v=' + Buffer.from(JSON.stringify({ s: 'GENEVA-BRIEFING-042', g: 'ambient' })).toString('base64url'));
  await page.waitForSelector('#btn-tune-in');
  await page.click('#btn-tune-in');
  await sleep(1500);

  // Stations panel: seventeen stations in four groups
  await page.click('#btn-station-list');
  await sleep(500);
  const panel = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('[data-genre]')].filter((b) => b.closest('[role="dialog"], .sheet, #stations') || true).map((b) => b.dataset.genre),
    visible: [...document.querySelectorAll('button.row[data-genre]')].filter((b) => b.getClientRects().length > 0).length,
  }));
  const ids = new Set(panel.rows);
  ok(ids.size === 17 && ids.has('desert'), `${tag}: the stations panel lists seventeen stations, Desert Acoustic among them`, [...ids]);
  await page.screenshot({ path: path.join(SHOTS, `${tag}-stations.jpg`), quality: 70 });
  await page.keyboard.press('Escape');
  await sleep(300);

  // The Mix tab on Space Ambient: the lab
  await page.click('#btn-customize');
  await sleep(500);
  const lab = () => page.evaluate(() => ({
    shown: !document.getElementById('space-layers-section').hidden,
    pills: [...document.querySelectorAll('[data-space-layer]')].map((b) => [b.dataset.spaceLayer, b.getAttribute('aria-pressed')]),
    hint: !document.getElementById('space-layers-hint').hidden,
    hash: location.hash,
    overflow: [...document.querySelectorAll('[data-space-layer]')].some((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > innerWidth),
  }));
  let L = await lab();
  ok(L.shown && L.pills.length === 6 && L.pills.every(([, p]) => p === 'true'), `${tag}: Space Ambient shows its six layer pills, all on`, L);
  ok(!L.overflow, `${tag}: the pills fit`, L);
  await page.locator('#space-layers-section').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, `${tag}-lab.jpg`), quality: 70 });
  await page.click('[data-space-layer="pulse"]');
  await sleep(300);
  L = await lab();
  const decoded = (h) => JSON.parse(Buffer.from(h.slice(3), 'base64url').toString());
  ok(L.pills.find(([id]) => id === 'pulse')[1] === 'false' && decoded(L.hash).sl === 64 + 63 - 2, `${tag}: a pill switches its layer off and the link says so`, L);
  for (const id of ['nebula', 'motif', 'swells', 'beacon', 'strings']) await page.click(`[data-space-layer="${id}"]`);
  await sleep(300);
  L = await lab();
  ok(L.hint && decoded(L.hash).sl === 64, `${tag}: all six off shows the hint`, L);
  await page.screenshot({ path: path.join(SHOTS, `${tag}-lab-all-off.jpg`), quality: 70 });
  // Reset Mix (in Fine-tune) brings them all back
  await page.click('#btn-fine-tune');
  await sleep(200);
  await page.locator('#btn-reset-mix').scrollIntoViewIfNeeded();
  await page.click('#btn-reset-mix');
  await sleep(500);
  L = await lab();
  ok(L.pills.every(([, p]) => p === 'true') && !('sl' in decoded(L.hash)), `${tag}: Reset Mix turns every layer back on`, L);

  // Space Ambient has no beat and no voices: the controls for them are not shown there (its other layers' are).
  const rows = () => page.evaluate(() => Object.fromEntries(['slider-vocals', 'slider-drumsLevel', 'slider-chiptune', 'select-drum-pattern', 'slider-melody', 'slider-bass']
    .map((id) => [id, !document.getElementById(id).closest('.slider-row').hidden]).concat([['beatLock', !document.querySelector('[data-lock="drums"]').hidden]])));
  let shown = await rows();
  ok(!shown['slider-vocals'] && !shown['slider-drumsLevel'] && !shown['slider-chiptune'] && !shown['select-drum-pattern'] && !shown.beatLock && shown['slider-melody'] && shown['slider-bass'], `${tag}: Space Ambient hides the controls that would do nothing`, shown);

  // The new station: its character choice
  const close = async () => {
    await page.keyboard.press('Escape');
    await sleep(300);
    // the stations sheet on a phone: its own close button
    if (await page.evaluate(() => document.getElementById('stations-sheet').classList.contains('is-open'))) await page.click('#btn-close-stations');
    await sleep(300);
  };
  await close();
  for (const [g, heading] of [['desert', 'Lead voice']]) {
    await page.click('#btn-station-list');
    await sleep(300);
    await page.click(`button.row[data-genre="${g}"]`);
    await sleep(1200);
    await close();
    await page.click('#btn-customize');
    await sleep(400);
    const st = await page.evaluate(() => ({
      lab: !document.getElementById('space-layers-section').hidden,
      mode: document.getElementById('station-mode-section').hidden ? null : document.getElementById('lbl-station-mode').textContent,
      genre: JSON.parse(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'))).g,
    }));
    ok(st.genre === g && !st.lab && st.mode === heading, `${tag}: ${g} plays, with its own controls`, st);
    await page.screenshot({ path: path.join(SHOTS, `${tag}-${g}-mix.jpg`), quality: 70 });
    shown = await rows();
    ok(Object.values(shown).every(Boolean), `${tag}: ${g} shows every layer control again`, shown);
    // Dragging a slider must not run the scene's clock ahead of the real one (drawing is stubbed: software GL is
    // too slow to reach the frame rate where it used to show).
    const drag = await page.evaluate(async () => {
      const R = window.__renderer, el = document.getElementById('slider-vocals'), was = el.value;
      const saved = [R.gl.drawArrays, R.gl.drawElements];
      R.gl.drawArrays = R.gl.drawElements = () => {};
      const s0 = R.simTime, t0 = performance.now();
      let n = 0;
      const h = setInterval(() => { el.value = String(n++ % 100); el.dispatchEvent(new Event('input', { bubbles: true })); }, 8);
      await new Promise((r) => setTimeout(r, 2000));
      clearInterval(h);
      const rate = (R.simTime - s0) / ((performance.now() - t0) / 1000);
      el.value = was;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      [R.gl.drawArrays, R.gl.drawElements] = saved;
      return +rate.toFixed(2);
    });
    ok(drag < 1.2, `${tag}: moving a slider leaves the scene at its own speed`, drag);
    await close();
  }
  await sleep(1500);

  // Passport: the old stamps are all there, and the new stations count
  await page.evaluate(() => (document.getElementById('btn-bar-passport').hidden ? document.getElementById('btn-passport') : document.getElementById('btn-bar-passport'))?.click());
  await sleep(800);
  const pp = await page.evaluate(() => ({
    open: !!document.querySelector('.pp-root'),
    head: document.querySelector('.pp-stamps-head small')?.textContent,
    stamps: document.querySelectorAll('.stamps .stamp').length,
    text: document.querySelector('.stamps')?.textContent ?? '',
  }));
  ok(pp.open && /of 17 stations/.test(pp.head || ''), `${tag}: the Passport counts seventeen stations`, pp.head);
  const want = ['THE CHANCERY DESK', 'NATIONAL DAY RECEPTION', 'ORBITAL ATTACHÉ', 'THE BORDER'];
  const upper = pp.text.toUpperCase();
  ok(want.every((t) => upper.includes(t)), `${tag}: the old stamps are intact and the new stations are stamped`, { missing: want.filter((t) => !upper.includes(t)), stamps: pp.stamps });
  await page.screenshot({ path: path.join(SHOTS, `${tag}-passport.jpg`), quality: 70 });

  // v6.0: the bid list's posts are buttons: one press closes the book, tunes in and says so
  const bid = await page.evaluate(() => {
    const b = document.querySelector('button.bid-slot[data-bid-genre]');
    return b ? b.dataset.bidGenre : null;
  });
  if (bid) {
    await page.click(`button.bid-slot[data-bid-genre="${bid}"]`);
    await sleep(900);
    const after = await page.evaluate(() => ({
      open: !!document.querySelector('.pp-root'),
      genre: JSON.parse(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'))).g,
      toast: document.querySelector('.toast.is-visible .toast-text')?.textContent ?? document.querySelector('.toast.is-visible')?.textContent ?? '',
    }));
    const S = await page.evaluate(async (g) => (await import('/src/state.ts')).GENRES[g].postTitle, bid);
    ok(!after.open && after.genre === bid && after.toast.includes(`New posting: ${S}`), `${tag}: a post on the bid list tunes in and says "New posting"`, { bid, ...after });
  } else ok(false, `${tag}: the bid list has a post to press`);

  // v6.0: the stations panel, the settings panel and the More menu never stack
  const surfaces = () => page.evaluate(() => {
    const st = (window.__store ?? null);
    return {
      sheet: document.getElementById('stations-sheet').classList.contains('is-open') || !document.getElementById('stations-sheet').hasAttribute('inert'),
      drawer: !document.getElementById('briefing-drawer').hasAttribute('inert'),
      menu: !document.getElementById('more-menu').hasAttribute('inert'),
      st,
    };
  });
  await page.click('#btn-station-list'); await sleep(350);
  await page.evaluate(() => document.getElementById('btn-customize').click()); await sleep(350);
  let o1 = await surfaces();
  await page.evaluate(() => document.getElementById('btn-more').click()); await sleep(350);
  let o2 = await surfaces();
  await page.evaluate(() => document.getElementById('btn-station-list').click()); await sleep(350);
  let o3 = await surfaces();
  const one = (o) => [o.sheet, o.drawer, o.menu].filter(Boolean).length === 1;
  ok(one(o1) && o1.drawer && one(o2) && o2.menu && one(o3) && o3.sheet, `${tag}: opening the stations panel, the settings panel or More closes the other two`, { o1, o2, o3 });
  await page.keyboard.press('Escape'); await sleep(300);
  if (await page.evaluate(() => !document.getElementById('stations-sheet').hasAttribute('inert'))) await page.click('#btn-close-stations');
  await sleep(300);

  // v6.0: the quick switcher: / and Ctrl+K open it, it filters, arrows move, Enter jumps, Escape closes
  if (!tag.startsWith('phone')) {
    await page.keyboard.press('/');
    await sleep(250);
    const p1 = await page.evaluate(() => ({ open: !document.getElementById('command-palette').hidden, focus: document.activeElement?.id, role: document.activeElement?.getAttribute('role'), n: document.querySelectorAll('#palette-list [role="option"]').length }));
    await page.keyboard.type('border');
    await sleep(200);
    const p2 = await page.evaluate(() => ({ opts: [...document.querySelectorAll('#palette-list [role="option"]')].map((li) => li.textContent), active: document.getElementById('palette-input').getAttribute('aria-activedescendant') }));
    await page.keyboard.press('ArrowDown');
    await sleep(100);
    const p3 = await page.evaluate(() => document.getElementById('palette-input').getAttribute('aria-activedescendant'));
    await page.keyboard.press('Escape');
    await sleep(200);
    const p4 = await page.evaluate(() => !document.getElementById('command-palette').hidden);
    await page.keyboard.press('Control+k');
    await sleep(250);
    const p5 = await page.evaluate(() => !document.getElementById('command-palette').hidden);
    await page.keyboard.type('zen gar');
    await sleep(150);
    await page.screenshot({ path: path.join(SHOTS, `${tag}-palette.jpg`), quality: 70 });
    await page.keyboard.press('Enter');
    await sleep(1000);
    const p6 = await page.evaluate(() => ({ open: !document.getElementById('command-palette').hidden, genre: JSON.parse(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'))).g }));
    // a backdrop through the palette too
    await page.keyboard.press('/');
    await sleep(200);
    await page.keyboard.type('the border backdrop');
    await page.keyboard.press('Enter');
    await sleep(600);
    const p7 = await page.evaluate(() => JSON.parse(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'))).sc);
    ok(p1.open && p1.focus === 'palette-input' && p1.role === 'combobox' && p1.n > 20, `${tag}: / opens the quick switcher on a combobox`, p1);
    ok(p2.opts.length >= 2 && p2.opts.some((t) => /Desert Acoustic/.test(t)) && p2.opts.some((t) => /Backdrop/.test(t)) && p2.active === 'palette-opt-0' && p3 === 'palette-opt-1', `${tag}: it filters stations and backdrops, and the arrows move the highlight`, { p2, p3 });
    ok(!p4 && p5, `${tag}: Escape closes it and Ctrl+K opens it`, { p4, p5 });
    ok(!p6.open && p6.genre === 'zen' && p7 === 'borderPost', `${tag}: Enter jumps to the station (Zen Garden) or the backdrop (The Border)`, { p6, p7 });
  }

  // v6.0: the dust storm at The Border: it plays, the Passport files it, and leaving the scene cuts its wind
  {
    await page.evaluate(() => { document.querySelector('#panel-backdrop [data-weather="clear"]').click(); document.querySelector('#panel-backdrop [data-world="borderPost"]').click(); });
    await sleep(1500);
    await page.evaluate(() => { const R = window.__renderer; R.bpForce(5); });
    await sleep(600);
    const s1 = await page.evaluate(() => ({ act: window.__renderer.bpActive, storm: window.__audio.bpStormState, playing: window.__audio.playing }));
    // to the moment it counts as seen (25 s)
    await page.evaluate(() => { window.__renderer.bp.t = 24.6; });
    await sleep(1500);
    await sleep(800);
    const s2 = await page.evaluate(() => ({ act: window.__renderer.bpActive, filed: Object.keys(JSON.parse(localStorage.getItem('diplofi:passport') || '{}').encounters || {}) }));
    await page.screenshot({ path: path.join(SHOTS, `${tag}-sandstorm.jpg`), quality: 70 });
    await page.evaluate(() => document.querySelector('#panel-backdrop [data-world="farStation"]').click());
    await sleep(2600);
    const s3 = await page.evaluate(() => ({ act: window.__renderer.bpActive, storm: window.__audio.bpStormState }));
    ok(s1.act.kind === 5 && (!s1.playing || s1.storm.running), `${tag}: BorderScene.force(BP_SANDSTORM) starts the storm and its shelter audio`, s1);
    ok(s2.filed.includes('border:sandstorm'), `${tag}: the Passport files 'border:sandstorm'`, s2);
    ok(s3.act.kind === 0 && !s3.storm.running && s3.storm.nodes === 0, `${tag}: leaving The Border ends the storm and unplugs its wind`, s3);
  }

  // v6.0: on Far Station the toast stays clear of the notice board (and of the stamp chip)
  {
    await sleep(1200);
    const fsShown = await page.evaluate(() => !!document.querySelector('.fs-board'));
    await page.keyboard.press('m');
    await sleep(500);
    const r = await page.evaluate(() => {
      const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width && b.height ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
      const t = document.querySelector('.toast.is-visible');
      const cs = t ? getComputedStyle(t) : null;
      return { toast: box(t), seen: cs ? { opacity: cs.opacity, visibility: cs.visibility } : null, board: box(document.querySelector('.fs-board')), chip: box(document.querySelector('.stamp-chip.is-shown')), whisper: box(document.getElementById('dispatch-whisper')) };
    });
    await page.screenshot({ path: path.join(SHOTS, `${tag}-far-toast.jpg`), quality: 70 });
    const hit = (a, b) => !!a && !!b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    ok(!!r.toast && !hit(r.toast, r.board) && !hit(r.toast, r.chip), `${tag}: on Far Station the toast is clear of the notice board and the stamp chip`, { fsShown, ...r });
    // a box is laid out even while hidden: the toast must really show, and the whisper come back after it
    ok(r.seen.opacity === '1' && r.seen.visibility === 'visible', `${tag}: a shown toast is really visible (opacity 1, visibility visible)`, r.seen);
    await page.evaluate(() => document.getElementById('toast-close')?.click());
    await page.waitForFunction(() => !document.querySelector('.toast.is-visible'), null, { timeout: 8000 }).catch(() => {});
    await sleep(400);
    const after = await page.evaluate(() => ({ up: document.body.classList.contains('toast-up'), whisper: getComputedStyle(document.getElementById('dispatch-whisper')).opacity }));
    ok(!after.up && after.whisper !== '0', `${tag}: once the toast goes, the dispatch whisper comes back`, after);
  }

  // v6.0: a toast on an ordinary world shows too (every toast was hidden once by a lost rule)
  {
    await page.evaluate(() => document.querySelector('#panel-backdrop [data-world="studyWindow"]')?.click());
    await sleep(400);
    await page.keyboard.press('m');
    await sleep(500);
    const seen = await page.evaluate(() => { const el = document.querySelector('.toast.is-visible'); if (!el) return null; const cs = getComputedStyle(el); return { opacity: cs.opacity, visibility: cs.visibility, pe: cs.pointerEvents }; });
    ok(!!seen && seen.opacity === '1' && seen.visibility === 'visible' && seen.pe === 'auto', `${tag}: a toast on an ordinary world is visible and clickable`, seen);
    await page.keyboard.press('m');
    await sleep(300);
  }

  // v6.0: in the More menu, the arrow keys skip a button CSS hides (Passport on desktop)
  if (!tag.startsWith('phone')) {
    await page.evaluate(() => { document.getElementById('btn-passport').hidden = false; document.getElementById('btn-more').click(); });
    await sleep(400);
    await page.evaluate(() => document.getElementById('btn-share-code').focus());
    await page.keyboard.press('ArrowDown');
    const r = await page.evaluate(() => ({ focus: document.activeElement?.id, passportShown: document.getElementById('btn-passport').getClientRects().length > 0 }));
    ok(!r.passportShown && r.focus && r.focus !== 'btn-passport' && r.focus !== 'btn-share-code', `${tag}: ArrowDown in the More menu skips the hidden Passport item`, r);
    await page.keyboard.press('Escape');
    await sleep(300);
  }

  ok(errs.length === 0, `${tag}: no console or page errors`, errs);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  await run(browser, { width: 1280, height: 720 }, 'desktop');
  await run(browser, { width: 390, height: 844 }, 'phone');
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed. Screenshots in ${SHOTS}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
