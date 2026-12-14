// The slow endorsements and the promotion toast, on a fake clock: R&R (a whole break), Hardship (10 h after
// midnight), Language Study (3 h on the tasking), Second Secretary at 8 h. Usage: BASE=... node slow.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let fails = 0;
const check = (n, ok, d) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? ' :: ' + JSON.stringify(d) : ''}`); };
const rec = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || 'null'));
async function run(p, minutes) { for (let m = 0; m < minutes; m += 10) await p.clock.runFor(10 * 60_000); }
(async () => {
  const b = await chromium.launch({ args: ARGS });
  // Starts at 00:30 local time.
  const start = new Date(2026, 11, 14, 0, 30).getTime();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const toasts = [];
  await p.exposeFunction('__toast', (t) => toasts.push(t));
  await p.addInitScript(() => { new MutationObserver(() => { const t = document.querySelector('.toast.is-visible'); if (t && t.textContent !== window.__last) { window.__last = t.textContent; window.__toast(t.textContent); } }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); });
  await p.clock.install({ time: start });
  await p.goto(BASE);
  await p.waitForSelector('#btn-tune-in');
  await p.click('#btn-tune-in');
  await p.clock.runFor(2000);
  // A whole sprint, then a whole break.
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('t');
  await run(p, 31);
  let r = await rec(p);
  check('R&R TAKEN after a whole break', r?.endorsed.rnr > 0, r && Object.keys(r.endorsed));
  check('sprint filed', r?.sprints >= 1, r?.sprints);
  // Keep listening to 10 h after midnight in total: play through to 05:00 and on, two nights' worth.
  await run(p, 8 * 60);
  r = await rec(p);
  check('Second Secretary promotion toast at 8 h', toasts.some((t) => /Promoted to Second Secretary/.test(t)), toasts.filter((t) => /Promoted/.test(t)));
  check('hours counted into the local hours they fell in', r && r.hourMin[1] > 55 && r.hourMin[1] < 61 && r.hourMin[7] > 55, r && r.hourMin.map((x) => Math.round(x)));
  check('no Hardship yet (4.5 h after midnight)', !r?.endorsed.hardship, Math.round(r ? r.hourMin.slice(0, 5).reduce((a, b) => a + b, 0) : 0));
  // Language Study: three hours on the tasking.
  await p.click('#btn-station-list');
  await p.clock.runFor(800);
  await p.click('[role=tab]:has-text("By tasking")').catch(() => {});
  await p.clock.runFor(500);
  const ok = await p.evaluate(() => { const el = [...document.querySelectorAll('button')].find((x) => /Language Study/.test(x.textContent) && x.getClientRects().length); el?.click(); return !!el; });
  await p.clock.runFor(1500);
  await p.keyboard.press('Escape');
  await run(p, 16 * 60); // on to the next night: 05:00 … 21:00 … and through midnight to 03:00
  r = await rec(p);
  check('LANGUAGE-QUALIFIED after 3 h on Language Study', ok && r?.endorsed.language > 0, { picked: ok, languageMin: r && Math.round(r.languageMin) });
  await run(p, 6 * 60);
  r = await rec(p);
  check('HARDSHIP after 10 h after midnight', r?.endorsed.hardship > 0, Math.round(r.hourMin.slice(0, 5).reduce((a, b) => a + b, 0)));
  check('promotions mentioned once each, no endorsement toasts', toasts.filter((t) => /Promoted to Second/.test(t)).length === 1 && !toasts.some((t) => /endorse|HARDSHIP|R&R/i.test(t)), toasts.filter((t) => /Promoted|endorse/i.test(t)));
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
