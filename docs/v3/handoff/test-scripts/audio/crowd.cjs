// Café Jazz with the Café murmur up (the room's applause and glasses are live), then straight to Coastal surf
// and back, then a station change. Watches errors and that sound keeps coming.
// Usage: BASE=http://localhost:5173/ node crowd.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const log = { errors: [], pageErrors: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  await ctx.addInitScript(() => {
    const orig = AudioBufferSourceNode.prototype.start;
    window.__starts = 0;
    AudioBufferSourceNode.prototype.start = function (...a) { window.__starts++; return orig.apply(this, a); };
  });
  await page.goto(BASE);
  await page.click('#btn-landing-stations');
  await page.click('#stations-sheet [data-genre="jazz"]');
  await page.waitForTimeout(2000);
  await page.click('#btn-customize');
  await page.click('[data-ambience="cafe"]');
  const steps = [];
  const mark = async (what) => steps.push({ what, starts: await page.evaluate(() => window.__starts), button: await page.getAttribute('#btn-play-pause', 'aria-label') });
  await page.waitForTimeout(45000); await mark('jazz + cafe 45s');
  await page.click('[data-ambience="surf"]'); await page.waitForTimeout(400);
  await page.click('[data-ambience="cafe"]'); await page.waitForTimeout(400);
  await page.click('[data-ambience="surf"]'); await page.waitForTimeout(5000); await mark('cafe<->surf flips');
  await page.click('[data-ambience="cafe"]'); await page.waitForTimeout(8000); await mark('back to cafe');
  await page.keyboard.press(']'); await page.waitForTimeout(8000); await mark('next station');
  console.log(JSON.stringify({ steps, ...log }, null, 1));
  await browser.close();
  process.exit(log.errors.length || log.pageErrors.length ? 1 : 0);
})();
