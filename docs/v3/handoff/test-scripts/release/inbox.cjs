// Inbox Desk around the story (DP-9): the Agenda reminder that snoozes itself, the notice strip, the battery
// that runs down and then charges from the transformer, the search box per chapter, the steaming mug, a new
// cable code picking another chapter; none of it takes a click. Dev server only (reads the live desk).
// Usage: BASE=http://localhost:5173/ node inbox.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEARCHES = ['per my last email', 'control officer', 'motorcade v5', 'bid list', 'name cards', 'where is car 3', 'voucher receipt', 'out of office'];

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const foreign = [];
  const open = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('request', (r) => { if (!r.url().startsWith(new URL(BASE).origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) foreign.push(r.url()); });
    await page.goto(BASE, { waitUntil: 'load' });
    await sleep(1200);
    await page.evaluate(async () => {
      // the module instance the page loaded (its URL may carry a version query)
      const ent = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/visuals\/renderer\.ts/.test(n));
      const m = await import(ent.length ? ent[ent.length - 1] : '/src/visuals/renderer.ts');
      const P = m.WorldRenderer.prototype;
      const orig = P.renderFrame;
      P.renderFrame = function (dt, now) { window.__r = this; return orig.call(this, dt, now); };
    });
    await page.click('#btn-tune-in');
    await sleep(1500);
    await page.evaluate(() => { document.querySelector('#btn-customize').click(); document.querySelector('#tab-backdrop').click(); document.querySelector('[data-world="deskInbox"]').click(); });
    await page.keyboard.press('Escape');
    await sleep(300);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__r && window.__r.desk && window.__r.desk.desk && document.querySelector('.dkx-root.is-on'), null, { timeout: 20000 });
    await sleep(800);
    return { ctx, page };
  };
  const D = (page, fn, arg) => page.evaluate(new Function('arg', `const d = window.__r.desk.desk; return (${fn})(d, arg);`), arg);

  const { ctx, page } = await open();
  const root = await page.evaluate(() => { const r = document.querySelector('.dkx-root'); return { pe: getComputedStyle(r).pointerEvents, hidden: r.getAttribute('aria-hidden') }; });
  ok(root.pe === 'none' && root.hidden === 'true', 'the desk takes no clicks and is hidden from screen readers', root);

  // ---- search box follows the chapter
  const s1 = await D(page, (d) => ({ ch: d.chapter, text: document.querySelector('.dkx-search-t').textContent }));
  ok(s1.text === `Search: “${SEARCHES[s1.ch]}”`, 'the search box holds the chapter’s search', s1);

  // ---- a new cable code starts the day at another chapter (picked by the code)
  const pick = (seed) => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 8; };
  let seed = 'TEST-1000';
  for (let i = 1001; pick(seed) === s1.ch; i++) seed = `TEST-${i}`;
  const s2 = await D(page, (d, sd) => { d.reseed(sd); return { ch: d.chapter, text: document.querySelector('.dkx-search-t').textContent, note: document.querySelector('.dkx-note-text').textContent }; }, seed);
  ok(s2.ch === pick(seed) && s2.ch !== s1.ch, 'a new cable code moves the day to its own chapter', [s1.ch, s2.ch, pick(seed)]);
  ok(s2.text === `Search: “${SEARCHES[s2.ch]}”`, 'and the search box with it', s2);
  const same = await D(page, (d, sd) => { const t = d.t; d.reseed(sd); return Math.abs(d.t - t) < 1; }, seed);
  ok(same, 'the same code again changes nothing');
  // through the renderer, as the app does it
  const viaHost = await page.evaluate(() => { const h = window.__r.desk; h.setConfig({ ...h.cfg, seed: 'HOST-CHANGE-7' }); return h.desk.seed; });
  ok(viaHost === 'HOST-CHANGE-7', 'the host passes a new cable code on', viaHost);

  // ---- the Agenda reminder: in, snoozes itself, out
  await D(page, (d) => { d.commit(); d.calAt = d.lt + 1; d.noteAt = d.lt + 400; d.schedule(); });
  await sleep(2200);
  const c1 = await page.evaluate(() => { const c = document.querySelector('.dkx-cal'); const r = c.getBoundingClientRect(); return { cls: c.className, title: c.querySelector('.dkx-cal-t').textContent, op: +getComputedStyle(c).opacity, r: [r.left, r.top, r.right, r.bottom], chat: document.querySelector('.dkx-chat').getBoundingClientRect().top }; });
  ok(/is-on/.test(c1.cls) && c1.title.length > 3, 'an Agenda reminder comes in', c1);
  ok(c1.r[2] <= 1440 && c1.r[1] >= c1.chat, 'over the Pings, inside the screen', c1.r);
  await sleep(6000);
  const c2 = await page.evaluate(() => { const c = document.querySelector('.dkx-cal'); return { cls: c.className, done: getComputedStyle(c.querySelector('.dkx-cal-done')).display, txt: c.querySelector('.dkx-cal-done').textContent }; });
  ok(/is-snoozed/.test(c2.cls) && c2.done === 'block' && c2.txt === 'Snoozed. Courage.', 'it snoozes itself', c2);
  await sleep(3500);
  ok(!(await page.evaluate(() => document.querySelector('.dkx-cal').classList.contains('is-on'))), 'and leaves');
  const nextCal = await D(page, (d) => d.calAt - d.lt);
  ok(nextCal > 150 && nextCal < 340, 'the next one is minutes away', nextCal);

  // ---- the notice strip
  await D(page, (d) => { d.commit(); d.noteAt = d.lt + 1; d.calAt = d.lt + 400; d.schedule(); });
  await sleep(2200);
  const n1 = await page.evaluate(() => { const n = document.querySelector('.dkx-notice'); const r = n.getBoundingClientRect(); const m = document.querySelector('.dkx-main').getBoundingClientRect(); return { on: n.classList.contains('is-on'), text: n.textContent, icon: !!n.querySelector('svg'), inside: r.left >= m.left - 1 && r.right <= m.right + 1 }; });
  ok(n1.on && n1.text.length > 10 && n1.icon && n1.inside, 'a notice drops over the mail list, inside the mail window', n1);
  // the VPN one counts its attempts
  await D(page, (d) => d.showNotice('vpn', ''));
  await sleep(3600);
  const vpn = await page.evaluate(() => document.querySelector('.dkx-notice-t').textContent);
  ok(/attempt 5 of ∞/.test(vpn), 'the VPN notice counts its attempts', vpn);
  await sleep(10500);
  ok(!(await page.evaluate(() => document.querySelector('.dkx-notice').classList.contains('is-on'))), 'the notice goes away');

  // ---- the battery
  const b0 = await D(page, (d) => { d.commit(); d.renderBattery(); return { pct: document.querySelector('.dkx-pct').textContent, lvl: +getComputedStyle(document.querySelector('.dkx-batt')).getPropertyValue('--dkx-lvl') }; });
  ok(/^\d+%$/.test(b0.pct) && +b0.pct.slice(0, -1) >= 25 && +b0.pct.slice(0, -1) <= 86, 'the battery starts part-charged', b0);
  ok(Math.abs(b0.lvl * 100 - parseInt(b0.pct)) < 1.5, 'the fill matches the number', b0);
  const b1 = await D(page, (d) => { d.battOff = (100 - 12.05) * 60 - d.lt; d.lt += 5; d.wasLow = false; d.renderBattery(); return { pct: document.querySelector('.dkx-pct').textContent, cls: document.querySelector('.dkx-batt').className, note: document.querySelector('.dkx-notice').classList.contains('is-on') && document.querySelector('.dkx-notice-t').textContent }; });
  ok(b1.pct === '12%' && /is-charging/.test(b1.cls), 'at 12% it is plugged in', b1);
  ok(/step-down transformer/.test(b1.note || ''), 'and says so in the notice strip', b1);
  const b2 = await D(page, (d) => { d.lt += 600; d.renderBattery(); return { pct: parseInt(document.querySelector('.dkx-pct').textContent), cls: document.querySelector('.dkx-batt').className }; });
  ok(b2.pct >= 60 && b2.pct <= 64 && /is-charging/.test(b2.cls), 'it charges 1% every 12 s', b2);
  const b3 = await D(page, (d) => { d.battOff = (100 - 18) * 60 - d.lt; d.renderBattery(); return document.querySelector('.dkx-batt').className; });
  ok(/is-low/.test(b3) && !/is-charging/.test(b3), 'under 20% and draining it shows low', b3);
  // listening drives it: paused, nothing moves
  await page.keyboard.press('Space');
  await sleep(400);
  const lt0 = await D(page, (d) => { d.commit(); return d.lt; });
  await sleep(2500);
  const lt1 = await D(page, (d) => { d.commit(); return d.lt; });
  ok(Math.abs(lt1 - lt0) < 0.05, 'paused, the desk clock holds', [lt0, lt1]);
  await page.keyboard.press('Space');

  // ---- the mug steams
  const steam = await page.evaluate(() => [...document.querySelectorAll('.dkx-steam')].map((p) => getComputedStyle(p).animationName));
  ok(steam.length === 3 && steam.every((a) => a === 'dkx-steam'), 'the mug steams', steam);
  await ctx.close();

  // ---- reduced motion: steam still, cards land in place
  const r = await open({ reducedMotion: 'reduce' });
  const still = await r.page.evaluate(() => ({ steam: [...document.querySelectorAll('.dkx-steam')].map((p) => getComputedStyle(p).animationName), still: document.querySelector('.dkx-root').classList.contains('dkx-still') }));
  ok(still.still && still.steam.every((a) => a === 'none'), 'reduced motion: the steam holds still', still);
  await D(r.page, (d) => d.showReminder());
  await sleep(100);
  const instant = await r.page.evaluate(() => +getComputedStyle(document.querySelector('.dkx-cal')).opacity);
  ok(instant === 1, 'reduced motion: the reminder lands in place', instant);
  await r.ctx.close();

  // ---- phone: no reminder card; the notice strip covers the list head
  const ph = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await D(ph.page, (d) => { d.showReminder(); d.showNotice('Commissary: the avocados have arrived. Shelf life: 11 minutes.', ''); });
  await sleep(900);
  const p1 = await ph.page.evaluate(() => { const n = document.querySelector('.dkx-notice').getBoundingClientRect(); const h = document.querySelector('.dkx-head').getBoundingClientRect(); return { cal: getComputedStyle(document.querySelector('.dkx-cal')).display, top: Math.round(n.top - h.top), h: Math.round(n.height), w: n.right <= 390 }; });
  ok(p1.cal === 'none', 'phone: no reminder card', p1);
  ok(p1.top === 0 && p1.h === 40 && p1.w, 'phone: the notice sits over the list head', p1);
  await ph.page.screenshot({ path: (process.env.SHOTS || '.') + '/inbox-phone.png' });
  await ph.ctx.close();

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  ok(foreign.length === 0, 'no requests to other sites', foreign.slice(0, 3));
  console.log(`inbox: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
