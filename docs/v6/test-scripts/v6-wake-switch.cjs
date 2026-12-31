// v6: Keep screen awake sits with Laptop saver and Audio only, in the More menu and at the top of Backdrop.
// Both switches stay in step, ask for the wake lock, and are hidden where the browser has none.
//   node docs/v6/test-scripts/v6-wake-switch.cjs [http://localhost:5173/]      (SHOTS=<folder> saves screenshots)
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
const SHOTS = process.env.SHOTS;
let fail = 0;
const ok = (c, m, d) => { if (!c) fail++; console.log(c ? 'PASS' : 'FAIL', m, c || d === undefined ? '' : JSON.stringify(d)); };
const LOCK = (has) => {
  window.__asked = 0; window.__let = 0;
  if (!has) { delete Navigator.prototype.wakeLock; return; }
  Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => ({
    request: async () => { window.__asked++; const s = { released: false, addEventListener() {}, release: async () => { s.released = true; window.__let++; } }; return s; } }) });
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  for (const [tag, viewport, has] of [['desktop', { width: 1280, height: 720 }, true], ['phone', { width: 390, height: 844 }, true], ['small phone', { width: 320, height: 568 }, true], ['no wake lock', { width: 1280, height: 720 }, false]]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: viewport.width < 900 });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.addInitScript(LOCK, has);
    await page.goto(BASE);
    await page.click('#btn-tune-in');
    await page.waitForTimeout(1500);
    const st = () => page.evaluate(() => ({
      menu: document.querySelector('#menu-wakelock').getAttribute('aria-checked'), row: document.querySelector('#toggle-wakelock').getAttribute('aria-checked'), asked: window.__asked, let: window.__let }));

    await page.focus('#btn-more');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    const seen = [];
    for (let i = 0; i < 9; i++) { seen.push(await page.evaluate(() => document.activeElement.id)); await page.keyboard.press('ArrowDown'); }
    if (!has) {
      ok(!(await page.isVisible('#menu-wakelock')) && !seen.includes('menu-wakelock') && seen.includes('btn-zen-mode'), `${tag}: not in the menu, the arrow keys pass it by`, seen);
      ok(await page.evaluate(() => document.querySelector('#wakelock-row').hidden), `${tag}: not in Backdrop`);
    } else {
      ok(seen.indexOf('menu-wakelock') === seen.indexOf('menu-audioonly') + 1 && seen.includes('menu-audioonly'), `${tag}: in the menu right after Audio only, by keyboard`, seen);
      await page.click('#menu-wakelock');
      await page.waitForTimeout(300);
      let s = await st();
      ok(s.menu === 'true' && s.row === 'true' && s.asked === 1, `${tag}: the menu turns it on, both switches agree, the lock is asked for`, s);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag.replace(' ', '-')}-menu.png` });
      await page.keyboard.press('Escape');
      await page.click('#btn-customize');
      await page.waitForTimeout(400);
      await page.click('#tab-backdrop');
      await page.waitForTimeout(500);
      const order = await page.evaluate(() => [...document.querySelectorAll('#panel-backdrop .control-section:first-child .switch-row')].map((e) => e.id));
      ok(order.join() === 'toggle-lowpower,toggle-audioonly,toggle-wakelock,toggle-follow', `${tag}: in the first group of Backdrop`, order);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag.replace(' ', '-')}-backdrop.png` });
      await page.click('#toggle-wakelock');
      await page.waitForTimeout(300);
      s = await st();
      ok(s.menu === 'false' && s.row === 'false' && s.let === 1, `${tag}: Backdrop turns it off, both switches agree, the lock is let go`, s);
    }
    ok(errs.length === 0, `${tag}: no page errors`, errs);
    await ctx.close();
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
