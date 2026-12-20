// v6 Part 4 (UI): the twenty stations, the Space Ambient lab, the new stations' controls and the Passport,
// at 1280x720 and 390x844, with no console or page errors. Saves screenshots to SHOTS (default /tmp/v6-shots).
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

  // Stations panel: twenty stations in four groups
  await page.click('#btn-station-list');
  await sleep(500);
  const panel = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('[data-genre]')].filter((b) => b.closest('[role="dialog"], .sheet, #stations') || true).map((b) => b.dataset.genre),
    visible: [...document.querySelectorAll('button.row[data-genre]')].filter((b) => b.getClientRects().length > 0).length,
  }));
  const ids = new Set(panel.rows);
  ok(ids.size === 20 && ['chamber', 'desert', 'amapiano', 'binaural'].every((g) => ids.has(g)), `${tag}: the stations panel lists twenty stations, the four new ones among them`, [...ids]);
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
  ok(L.shown && L.pills.length === 5 && L.pills.every(([, p]) => p === 'true'), `${tag}: Space Ambient shows its five layer pills, all on`, L);
  ok(!L.overflow, `${tag}: the pills fit`, L);
  await page.locator('#space-layers-section').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, `${tag}-lab.jpg`), quality: 70 });
  await page.click('[data-space-layer="pulse"]');
  await sleep(300);
  L = await lab();
  const decoded = (h) => JSON.parse(Buffer.from(h.slice(3), 'base64url').toString());
  ok(L.pills.find(([id]) => id === 'pulse')[1] === 'false' && decoded(L.hash).sl === 31 - 2, `${tag}: a pill switches its layer off and the link says so`, L);
  for (const id of ['nebula', 'motif', 'swells', 'beacon']) await page.click(`[data-space-layer="${id}"]`);
  await sleep(300);
  L = await lab();
  ok(L.hint && decoded(L.hash).sl === 0, `${tag}: all five off shows the hint`, L);
  await page.screenshot({ path: path.join(SHOTS, `${tag}-lab-all-off.jpg`), quality: 70 });
  // Reset Mix (in Fine-tune) brings them all back
  await page.click('#btn-fine-tune');
  await sleep(200);
  await page.locator('#btn-reset-mix').scrollIntoViewIfNeeded();
  await page.click('#btn-reset-mix');
  await sleep(500);
  L = await lab();
  ok(L.pills.every(([, p]) => p === 'true') && !('sl' in decoded(L.hash)), `${tag}: Reset Mix turns every layer back on`, L);

  // The new stations: their character choice, and Deep Focus's headphone note
  const close = async () => {
    await page.keyboard.press('Escape');
    await sleep(300);
    // the stations sheet on a phone: its own close button
    if (await page.evaluate(() => document.getElementById('stations-sheet').classList.contains('is-open'))) await page.click('#btn-close-stations');
    await sleep(300);
  };
  await close();
  for (const [g, heading] of [['chamber', 'Ensemble'], ['desert', 'Lead voice'], ['amapiano', null], ['binaural', 'Focus band']]) {
    await page.click('#btn-station-list');
    await sleep(300);
    await page.click(`button.row[data-genre="${g}"]`);
    await sleep(1200);
    await close();
    await page.click('#btn-customize');
    await sleep(400);
    const st = await page.evaluate(() => ({
      lab: !document.getElementById('space-layers-section').hidden,
      hint: !document.getElementById('binaural-hint').hidden,
      mode: document.getElementById('station-mode-section').hidden ? null : document.getElementById('lbl-station-mode').textContent,
      genre: JSON.parse(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'))).g,
    }));
    ok(st.genre === g && !st.lab && st.mode === heading && st.hint === (g === 'binaural'), `${tag}: ${g} plays, with its own controls`, st);
    if (g === 'binaural' || g === 'desert') await page.screenshot({ path: path.join(SHOTS, `${tag}-${g}-mix.jpg`), quality: 70 });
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
  ok(pp.open && /of 20 stations/.test(pp.head || ''), `${tag}: the Passport counts twenty stations`, pp.head);
  const want = ['THE CHANCERY DESK', 'NATIONAL DAY RECEPTION', 'ORBITAL ATTACHÉ', 'THE READING ROOM', 'DEEP READING PROTOCOL', 'COURTYARD AT DUSK', 'COMPOUND VERANDA'];
  const upper = pp.text.toUpperCase();
  ok(want.every((t) => upper.includes(t)), `${tag}: the old stamps are intact and the new stations are stamped`, { missing: want.filter((t) => !upper.includes(t)), stamps: pp.stamps });
  await page.screenshot({ path: path.join(SHOTS, `${tag}-passport.jpg`), quality: 70 });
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
