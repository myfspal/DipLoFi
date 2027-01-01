// The site copy's analytics (DIPLOFI_ANALYTICS=site): which events reach the host page's Google tag, with what,
// and what never does. A stub window.gtag stands in for the site's tag and records every call.
// Needs a site build served without the dev server, e.g.
//   DIPLOFI_ANALYTICS=site npx vite build --outDir /tmp/dist-site && npx vite preview --outDir /tmp/dist-site --port 5191
//   BASE=http://localhost:5191/ node analytics.cjs
// Also pass STD=<path to a normal build's dist> to check that the standalone bundle has no analytics code at all.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:5191/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// What a listener types or carries in a link: none of it may ever appear in an event.
const POUCH = 'Ambassador Smith 0412';
const SECRETS = [/[A-Z]{3,}-\d{4}/, /#v=/, /eyJ/, /Ambassador/i, /Smith/i];

const T0 = Date.now(); const log = (m) => process.env.TRACE && console.log(((Date.now() - T0) / 1000).toFixed(1), m);
(async () => {
  if (process.env.STD) {
    const js = fs.readdirSync(path.join(process.env.STD, 'assets')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(process.env.STD, 'assets', f), 'utf8')).join('\n');
    ok(!/diplofi_(play|station|listen|setting|world|stamp|passport_open)|gtag|data-mfp-cookie-settings|myfspal\.com\/privacy/.test(js), 'the standalone bundle has no analytics code');
  }

  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const other = [];
  const open = async (hash = '', { clock = false, gtag = true } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript((withTag) => {
      if (!sessionStorage.getItem('__seeded')) { localStorage.clear(); sessionStorage.setItem('__seeded', '1'); }
      window.__ga = [];
      // the host page's Google tag, as the site sets it up before the app runs
      if (withTag) window.gtag = function () { window.__ga.push(JSON.parse(JSON.stringify(Array.from(arguments)))); };
    }, gtag);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) other.push(r.url()); });
    if (clock) await page.clock.install();
    await page.goto(BASE + hash, { waitUntil: 'load' });
    await page.waitForSelector('#btn-tune-in');
    return { ctx, page };
  };
  const calls = (page) => page.evaluate(() => window.__ga);
  const events = async (page, name) => (await calls(page)).filter((c) => c[0] === 'event' && (!name || c[1] === name));
  const click = (page, s) => page.evaluate((q) => { const el = document.querySelector(q); if (!el) throw new Error('no ' + q); el.click(); }, s);
  const everyParamClean = (all) => all.every((c) => c[0] !== 'event' || Object.entries(c[2] || {}).every(([k, v]) => k === 'page_location' || typeof v === 'number' || /^[A-Za-z0-9_-]{1,32}$/.test(String(v)) || (k === 'app_version' && /^\d+\.\d+\.\d+$/.test(String(v)))));
  // v5: every event also carries app_version, build, platform and display; the checks below look past them.
  const COMMON = ['app_version', 'build', 'platform', 'display'];
  const own = (p) => Object.keys(p).filter((k) => !COMMON.includes(k)).sort().join();
  const noSecrets = (all) => !SECRETS.some((re) => re.test(JSON.stringify(all)));

  // ---- 1. A normal visit: the footnote, play, stations by several routes, settings, a pouch, a share link, a sprint ----
  log('part 1');
  {
    const { ctx, page } = await open();
    const foot = await page.evaluate(() => {
      const f = document.querySelector('.landing-footnote');
      return { text: f.textContent.replace(/\s+/g, ' ').trim(), settings: !!f.querySelector('button[data-mfp-cookie-settings]'), privacy: f.querySelector('a')?.getAttribute('href') };
    });
    ok(/No accounts or ads/.test(foot.text) && !/trackers/i.test(foot.text), 'the footnote says "No accounts or ads"', foot);
    ok(foot.settings && foot.privacy === 'https://www.myfspal.com/privacy-policy', 'it links Cookie settings and Privacy', foot);
    const set = (await calls(page)).find((c) => c[0] === 'set');
    ok(set && set[1].page_location === new URL(BASE).origin + new URL(BASE).pathname, 'the page address is set without the mix', set);
    ok((await events(page)).length === 0, 'nothing is sent before play', await events(page));

    await click(page, '#btn-tune-in');
    await sleep(1500);
    const play = await events(page, 'diplofi_play');
    ok(play.length === 1 && /^[a-z]+$/.test(play[0][2].station), 'one play event with the station', play);
    await page.locator('body').click({ position: { x: 640, y: 200 } }).catch(() => {});

    // a station by key, by ] and by a click in the list
    await page.keyboard.press('3');
    await sleep(400);
    await page.keyboard.press(']');
    await sleep(400);
    await click(page, '#btn-station-list');
    await sleep(300);
    await click(page, '[data-genre="jazz"]');
    await sleep(600);
    const st = (await events(page, 'diplofi_station')).map((c) => c[2]);
    ok(st.length === 3 && st[0].via === 'keyboard' && st[1].via === 'next' && st[2].via === 'button' && st[2].station === 'jazz', 'stations: keyboard, next, button', st);
    await page.keyboard.press('Escape');

    // a setting changed and changed back within the settle time: nothing; changed and left: once
    await click(page, '#btn-customize');
    await click(page, '#tab-sound');
    const amb = await page.evaluate(() => [...document.querySelectorAll('[data-ambience]')].map((b) => ({ id: b.dataset.ambience, on: b.classList.contains('is-active') || b.getAttribute('aria-pressed') === 'true' })));
    const from = (amb.find((a) => a.on) || amb[0]).id;
    const to = amb.find((a) => a.id !== from).id;
    await click(page, `[data-ambience="${to}"]`);
    await sleep(500);
    await click(page, `[data-ambience="${from}"]`);
    await sleep(4800);
    ok((await events(page, 'diplofi_setting')).length === 0, 'a setting put back within 4 s is not counted', await events(page, 'diplofi_setting'));
    await click(page, `[data-ambience="${to}"]`);
    await sleep(1000);
    ok((await events(page, 'diplofi_setting')).length === 0, 'a change waits to settle', await events(page, 'diplofi_setting'));
    await sleep(4200);
    const setting = (await events(page, 'diplofi_setting')).map((c) => c[2]);
    ok(setting.length === 1 && setting[0].setting === 'ambienceMode' && setting[0].setting_value === to && setting[0].station === 'jazz', 'once settled, the new value is sent once', setting);

    // a world, settled
    await click(page, '#tab-backdrop');
    await click(page, '[data-world="pixelForest"]');
    await sleep(4800);
    const world = (await events(page, 'diplofi_world')).map((c) => c[2]);
    ok(world.length === 1 && world[0].world === 'pixelForest', 'a world chosen is sent once settled', world);

    // a sprint
    await click(page, '#tab-timer');
    await click(page, '#btn-timer-toggle');
    await sleep(500);
    const sprint = (await events(page, 'diplofi_sprint_start')).map((c) => c[2]);
    ok(sprint.length === 1 && typeof sprint[0].minutes === 'number', 'a sprint start is sent with its length', sprint);
    await click(page, '#btn-timer-toggle');
    await page.keyboard.press('Escape');
    await sleep(300);

    // a pouch with a name that must never be sent, and a share link
    await click(page, '#btn-station-list');
    await sleep(300);
    await click(page, '#sheet-tab-pouch');
    await page.fill('#input-pouch', POUCH);
    await click(page, '#btn-save-pouch');
    await sleep(400);
    const fav = (await events(page, 'diplofi_favorite_save')).map((c) => c[2]);
    ok(fav.length === 1 && own(fav[0]) === 'page_location,station', 'a saved mix sends the station only', fav);
    await page.keyboard.press('Escape');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await click(page, '#btn-customize');
    await click(page, '#tab-backdrop');
    await click(page, '#btn-copy-link').catch(() => {});
    await sleep(600);
    const share = (await events(page, 'diplofi_share_copy')).map((c) => c[2]);
    ok(share.length === 1 && own(share[0]) === 'page_location,station', 'a copied link sends the station only', share);

    const all = await calls(page);
    ok(everyParamClean(all), 'every parameter is a short id or a number', all);
    ok(noSecrets(all), 'no cable code, link, hash or pouch name in any event', all);
    ok(all.every((c) => c[0] !== 'event' || /^diplofi_[a-z_]+$/.test(c[1])), 'every event is named diplofi_…', all.map((c) => c[1]));
    ok(all.every((c) => c[0] !== 'event' || (c[2].app_version === require('../../../../../package.json').version && /^[0-9a-f]{7}$|^unknown$/.test(c[2].build) && c[2].platform === 'linux' && c[2].display === 'browser')), 'every event carries the version, build, platform and display', all.slice(0, 2));
    ok(all.every((c) => c[0] !== 'event' || c[2].page_location === new URL(BASE).origin + new URL(BASE).pathname), 'every event carries the address without the mix');
    await ctx.close();
  }

  // ---- 2. Opened from a shared link: counted as a link, the mix itself never sent ----
  log('part 2');
  {
    const hash = '#v=eyJzIjoiMjYtT1NMTy05OTYyIiwiZyI6InN5bnRod2F2ZSIsImIiOjEwNCwidiI6ODMsIm0iOjc2LCJjaCI6NzAsImJhIjo3NCwiYyI6MCwiZCI6NzgsInAiOiJhdXRvIiwiciI6MjgsImFtIjoiY2FmZSIsIm4iOjE1LCJ3Ijo4MCwiZSI6NDcsImoiOjcwLCJzYyI6InN0dWR5V2luZG93IiwidCI6ImRhd24iLCJ3dCI6InJhaW4iLCJjcnQiOjAsInNkIjowLCJsayI6Im0ifQ';
    const { ctx, page } = await open(hash);
    await sleep(800);
    const link = await events(page, 'diplofi_link_open');
    const st = await events(page, 'diplofi_station');
    ok(link.length === 1 && link[0][2].station === 'synthwave', 'a shared link is counted once, with its station', link);
    ok(st.length === 1 && st[0][2].via === 'link', 'and as a station picked by link', st);
    const all = await calls(page);
    ok(noSecrets(all) && everyParamClean(all), 'the link, its cable code and its mix are not sent', all);
    await ctx.close();
  }

  // ---- 3. Listening time: 5-minute pings while playing, the remainder on pause; paused time is not counted ----
  log('part 3');
  {
    const { ctx, page } = await open('', { clock: true });
    await click(page, '#btn-tune-in');
    await page.clock.runFor(1500);
    // 15 s jumps (the listening tick's period): each fires the due timers once, without rendering every frame between
    const jump = async (minutes) => { for (let i = 0; i < minutes * 4; i++) await page.clock.fastForward(15000); };
    await jump(11);
    let listen = (await events(page, 'diplofi_listen')).map((c) => c[2].minutes);
    ok(listen.length === 2 && listen.every((m) => m === 5), 'two 5-minute pings in 11 minutes', listen);
    await page.keyboard.press('Space');
    await page.clock.runFor(1000);
    listen = (await events(page, 'diplofi_listen')).map((c) => c[2].minutes);
    ok(listen.length === 3 && listen[2] >= 1 && listen[2] <= 2, 'the remainder is sent on pause', listen);
    await jump(20);
    listen = (await events(page, 'diplofi_listen')).map((c) => c[2].minutes);
    ok(listen.length === 3, 'paused time is not counted', listen);
    await ctx.close();
  }

  // ---- 4. No Google tag on the page (banner refused, blocked, or not set up): nothing breaks ----
  log('part 4');
  {
    const { ctx, page } = await open('', { gtag: false });
    await click(page, '#btn-tune-in');
    await sleep(1500);
    const playing = await page.evaluate(() => document.documentElement.className + ' ' + !!document.querySelector('#btn-station-list'));
    ok(/true/.test(playing), 'without a tag the app plays as usual', playing);
    await ctx.close();
  }

  // ---- 5. The Passport (6.0): a stamp as it is earned, and an opening, with nothing of the record itself ----
  log('part 5');
  {
    const { ctx, page } = await open();
    await click(page, '#btn-tune-in');
    await sleep(1500);
    await page.keyboard.press('2'); await sleep(700);
    await page.keyboard.press('3'); await sleep(700); // left a station within ten seconds: CANCELLED
    const st = (await events(page, 'diplofi_stamp')).map((c) => c[2]);
    ok(st.length === 1 && st[0].stamp === 'cancelled' && typeof st[0].world === 'string' && own(st[0]) === 'page_location,stamp,world', 'a stamp is counted once, by id, with the scene showing', st);
    await page.evaluate(() => (document.getElementById('btn-bar-passport').hidden ? document.getElementById('btn-passport') : document.getElementById('btn-bar-passport')).click());
    await sleep(600);
    const op = (await events(page, 'diplofi_passport_open')).map((c) => c[2]);
    ok(op.length === 1 && op[0].stamps === 1 && own(op[0]) === 'page_location,stamps', 'opening the Passport is counted, with how many stamps are in it', op);
    ok(await page.evaluate(() => /Stamps are counted, without names/.test(document.querySelector('.pp-root')?.textContent || '')), 'and the Passport says so');
    const all = await calls(page);
    ok(everyParamClean(all) && noSecrets(all), 'and no code or name goes with them');
    await ctx.close();
  }

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  ok(other.length === 0, 'no requests to other origins (the stub tag sends nothing)', other.slice(0, 5));
  console.log(`analytics: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
