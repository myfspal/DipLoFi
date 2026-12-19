// The Passport on the bar, and the stamp chip that says a stamp was earned (src/ui/passportChip.ts).
// Dev server: node docs/v5/test-scripts/passport-chip.cjs [base]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 500)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = (page) => page.evaluate(() => {
  const chip = document.getElementById('stamp-chip');
  const bar = document.getElementById('btn-bar-passport');
  const more = document.getElementById('btn-more');
  const r = (el) => { const b = el?.getBoundingClientRect(); return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
  return {
    chip: !!chip && !chip.hidden && chip.classList.contains('is-shown'),
    chipText: document.getElementById('stamp-chip-what')?.textContent,
    chipSub: document.getElementById('stamp-chip-sub')?.textContent,
    chipRect: r(chip),
    barShown: !!bar && !bar.hidden && bar.getClientRects().length > 0,
    barDot: !!bar && getComputedStyle(bar.querySelector('.new-dot')).display !== 'none',
    moreDot: !!more && getComputedStyle(more.querySelector('.new-dot')).display !== 'none',
    label: bar?.getAttribute('aria-label'),
    dockTop: document.getElementById('control-dock')?.getBoundingClientRect().top,
    ppOpen: !!document.querySelector('.pp-root'),
    seen: localStorage.getItem('diplofi:passport-seen'),
  };
});

async function fresh(browser, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 900, isMobile: false });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
  await page.goto(BASE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('#btn-tune-in');
  return { ctx, page, errs };
}

// Bar controls must not overlap one another.
const overlaps = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('#control-dock button, #control-dock input')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const out = [];
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
    if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push([els[i].id, els[j].id]);
  }
  return out;
});

(async () => {
  const browser = await chromium.launch({ args: ARGS });

  // ---- Desktop: the first stamp, then the next, then opening the passport
  {
    const { ctx, page, errs } = await fresh(browser, { width: 1440, height: 900 });
    let s = await state(page);
    ok(!s.chip && !s.barDot, 'nothing before the first play', s);
    await page.click('#btn-tune-in');
    await sleep(1500);
    s = await state(page);
    ok(s.barShown, 'the Passport is on the bar', s);
    ok(s.chip && s.chipText === 'Admitted · The Chancery Desk', 'the first play stamps the station and the chip says so', s);
    ok(s.chipSub === 'and one more · Diplomatic Passport', 'the cable code’s city stamp is counted underneath', s.chipSub);
    ok(s.barDot, 'the bar button carries a dot', s);
    ok(s.label === 'Diplomatic Passport, 2 new stamps', 'and says so to a screen reader', s.label);
    ok(s.chipRect && s.chipRect.y + s.chipRect.h <= s.dockTop, 'the chip sits above the bar', s);
    ok(s.chipRect && s.chipRect.x + s.chipRect.w <= 1440 - 8, 'at the bottom right', s.chipRect);
    await sleep(7800);
    s = await state(page);
    ok(!s.chip && s.barDot, 'the chip goes after a few seconds; the dot stays', s);

    await page.keyboard.press(']');
    await sleep(1500);
    s = await state(page);
    ok(s.chip && /^Admitted · /.test(s.chipText) && s.chipText !== 'Admitted · The Chancery Desk', 'a new station gets its own line', s.chipText);
    // the new station, its city, and CANCELLED for leaving the first one inside ten seconds
    ok(/^Diplomatic Passport, [45] new stamps$/.test(s.label || ''), 'the count grows', s.label);

    await page.click('#stamp-chip');
    await sleep(500);
    s = await state(page);
    ok(s.ppOpen, 'the chip opens the passport', s);
    ok(!s.barDot && !s.chip, 'opening it clears the dot', s);
    ok(JSON.parse(s.seen || '{}').st?.length === 2, 'both station stamps are recorded as seen', s.seen);
    await page.keyboard.press('Escape');
    await sleep(400);
    ok(await page.evaluate(() => document.activeElement?.id) === 'btn-bar-passport', 'closing returns focus to the bar button');

    await page.click('#btn-bar-passport');
    await sleep(400);
    ok((await state(page)).ppOpen, 'the bar button opens the passport');
    await page.keyboard.press('Escape');

    await page.reload();
    await page.waitForSelector('#btn-tune-in');
    await page.click('#btn-tune-in');
    await sleep(1500);
    s = await state(page);
    ok(!s.chip && !s.barDot, 'after a reload, a station already stamped says nothing', s);

    // Hidden controls: no chip, but the dot is kept for later.
    await page.keyboard.press('h');
    await sleep(300);
    await page.keyboard.press(']');
    await page.keyboard.press(']');
    await sleep(1500);
    s = await state(page);
    ok(!s.chip, 'no chip with the controls hidden', s);
    await page.keyboard.press('h');
    await sleep(300);
    ok((await state(page)).barDot, 'the dot is there when the controls come back');
    ok(errs.length === 0, 'no errors (desktop)', errs);
    await ctx.close();
  }

  // ---- A browser with a passport from before: nothing lights up at once
  {
    const { ctx, page } = await fresh(browser, { width: 1440, height: 900 });
    await page.click('#btn-tune-in');
    await sleep(1200);
    await page.keyboard.press(']');
    await sleep(1200);
    await page.evaluate(() => localStorage.removeItem('diplofi:passport-seen'));
    await page.reload();
    await page.waitForSelector('#btn-tune-in');
    await sleep(800);
    const s = await state(page);
    ok(!s.barDot && !s.chip, 'an existing record without a seen list starts as seen', s);
    await ctx.close();
  }

  // ---- Phone: the passport stays in More, which carries the dot; the chip above the bar
  {
    const { ctx, page, errs } = await fresh(browser, { width: 390, height: 844 });
    await page.click('#btn-tune-in');
    await sleep(1500);
    const s = await state(page);
    ok(!s.barShown, 'no Passport button on a phone bar', s);
    ok(s.moreDot, 'More carries the dot', s);
    ok(s.chip && s.chipRect.y >= 0 && s.chipRect.y < 120 && s.chipRect.x >= 0 && s.chipRect.x + s.chipRect.w <= 390, 'the chip fits at the top, clear of the dispatch line above the bar', s);
    await page.click('#btn-more');
    await sleep(300);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('#btn-passport .menu-title'), '::after').content !== 'none'), 'the menu entry carries the dot');
    await page.click('#btn-passport');
    await sleep(400);
    ok(!(await state(page)).moreDot, 'opening it from More clears the dot');
    ok(errs.length === 0, 'no errors (phone)', errs);
    await ctx.close();
  }

  // ---- No overlap on the bar at every viewport
  for (const [w, h] of [[1440, 900], [1366, 768], [1024, 768], [844, 390], [390, 844], [320, 568]]) {
    const { ctx, page } = await fresh(browser, { width: w, height: h });
    await page.click('#btn-tune-in');
    await sleep(1000);
    const o = await overlaps(page);
    ok(o.length === 0, `${w}x${h}: no bar controls overlap`, o);
    await ctx.close();
  }

  await browser.close();
  console.log(`passport-chip: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
