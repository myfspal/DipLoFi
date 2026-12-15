// Screen-size checks from the owner's phone review (15 Dec 2026): the 8-Bit Woods courier clears the
// dock and the caption, the playing bar's labels never run into each other, and the renamed post title.
// Dev server only (it reads the renderer through the dev server's /src paths).
// Usage: BASE=http://localhost:5173/ node screens.cjs
const lib = require('../visual/lib.cjs');
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 400)); } };
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
// The longest caption in src/dispatches.ts (95 characters): the most lines the caption ever takes.
const LONG = 'The hand-carry suitcase holds the passports, the orders and one stuffed rabbit. Non-negotiable.';

(async () => {
  const b = await chromium.launch({ args: ARGS });

  // ---- The courier's feet stay above the caption at every screen size ----
  const sizes = [[412, 860, true], [390, 844, true], [360, 740, true], [375, 667, true], [768, 1024, true],
    [800, 600, false], [1024, 768, false], [1280, 720, false], [1440, 900, false], [1920, 1080, false], [2560, 1080, false]];
  for (const [w, h, mob] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob });
    const page = await ctx.newPage();
    await lib.enter(page, 'pixelForest');
    await page.keyboard.press('Escape'); await lib.sleep(300); await page.keyboard.press('Escape'); await lib.sleep(2500);
    const r = await page.evaluate((LONG) => {
      const cap = document.getElementById('dispatch-whisper');
      const lines = (txt) => { cap.textContent = txt; const lh = parseFloat(getComputedStyle(cap).lineHeight) || 1; return Math.round(cap.getBoundingClientRect().height / lh); };
      const n = lines(LONG);
      const cb = document.querySelector('canvas').getBoundingClientRect();
      const cv = document.querySelector('canvas');
      const pxS = Math.max(1, Math.floor(cv.height / 164 + 0.5));
      const footY = cb.bottom - (window.__r.pfWalker.trav[1] * pxS) / (cv.height / cb.height);
      return { lines: n, capTop: cap.getBoundingClientRect().top, footY, lift: window.__r.pfWalker.lift };
    }, LONG);
    const portrait = w < h;
    // the worst case each layout is sized for: three caption lines on portrait screens, two on landscape
    ok(r.lines <= (portrait ? 3 : 2) || r.footY <= r.capTop, `${w}x${h}: test caption wraps to at most the lines the lift allows for`, r);
    if (r.lines <= (portrait ? 3 : 2)) ok(r.footY <= r.capTop - 4, `${w}x${h}: courier's feet above the caption`, r);
    ok(r.lift >= 0.045 && r.lift <= 0.24, `${w}x${h}: lift within bounds`, r);
    await ctx.close();
  }

  // ---- Playing bar: no label runs into its neighbour at any desktop width ----
  {
    const page = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
    await lib.enter(page, null); await page.keyboard.press('Escape'); await lib.sleep(300); await page.keyboard.press('Escape');
    for (const w of [761, 900, 1040, 1100, 1180, 1280, 1366, 1440, 1499, 1500, 1536, 1920]) {
      await page.setViewportSize({ width: w, height: 900 }); await lib.sleep(200);
      const r = await page.evaluate(() => {
        const btns = [...document.querySelectorAll('.bar-right .bar-btn')].filter((e) => e.offsetWidth);
        const rect = (e) => e.getBoundingClientRect();
        // a label that is shown (not visually hidden) and wider than its button
        const clipped = btns.filter((e) => { const s = e.querySelector('span'); return s && rect(s).width > 2 && e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className);
        const overlap = btns.some((e, i) => i && rect(e).left < rect(btns[i - 1]).right - 0.5);
        const bar = rect(document.querySelector('.bar')); const right = rect(document.querySelector('.bar-right')); const tuner = rect(document.querySelector('.tuner'));
        return { clipped, overlap, inside: right.right <= bar.right + 0.5 && tuner.right <= right.left + 0.5, pop: document.getElementById('btn-popout').title };
      });
      ok(!r.clipped.length && !r.overlap && r.inside, `bar at ${w}px: labels fit, nothing overlaps`, r);
      if (w === 1440) ok(r.pop === 'Mini player', 'icon-only mini player button keeps its name as a tooltip', r);
    }
  }

  // ---- The Tropical House post title, with its ampersand, everywhere it is written ----
  {
    const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await page.goto(lib.URL, { waitUntil: 'load' }); await lib.sleep(1000);
    const r = await page.evaluate(async () => {
      const S = await import('/src/state.ts');
      const row = [...document.querySelectorAll('[data-genre="tropical"] .row-sub')].map((e) => e.textContent);
      return { title: S.GENRES.tropical.postTitle, row };
    });
    ok(r.title === 'R&R Daydreams', 'Tropical House post title is R&R Daydreams', r);
    ok(r.row.length > 0 && r.row.every((t) => t === 'R&R Daydreams'), 'the stations list shows it as written', r);
  }

  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
