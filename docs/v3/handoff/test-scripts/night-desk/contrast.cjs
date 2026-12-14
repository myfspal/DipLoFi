// Text contrast measured against what is really behind it, over every world at every time of day.
// For each text element: hide all text, screenshot its box, take the 95th-percentile-brightest background
// pixel (the worst case for light ink), composite the text colour over it and compute the WCAG ratio.
// Text shadows are ignored, so the figures are conservative.
// Usage: BASE=http://localhost:5173/ node contrast.cjs [w h]
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const W = +(process.argv[2] || 1440), H = +(process.argv[3] || 900);

const LANDING = ['.landing-line', '#landing-question', '#landing-question span', '.featured-blurb', '.featured-plays', '.featured-name', '#btn-landing-taskings', '.pill-sub', '.landing-footnote p span', '#landing-view', '#tune-in-what'];
const PLAYING = ['#dispatch-whisper', '#tuner-name', '#tuner-post', '#tuner-tasking', '.now', '#hud-timer-label', '#btn-customize span', '#btn-more span'];
const RESTING = ['#slim-name', '#slim-post'];

function measure(page, sels) {
  return page.evaluate(async (sels) => {
    const out = [];
    for (const sel of sels) {
      for (const e of [...document.querySelectorAll(sel)].slice(0, 4)) {
        const r = e.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || e.closest('[inert]') || e.closest('[hidden]')) continue;
        const cs = getComputedStyle(e);
        if (cs.visibility === 'hidden' || +cs.opacity < 0.05) continue;
        const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own) continue;
        // effective opacity up the tree
        let op = 1;
        for (let x = e; x; x = x.parentElement) op *= +getComputedStyle(x).opacity;
        out.push({ sel, text: e.textContent.trim().slice(0, 30), color: cs.color, op, size: parseFloat(cs.fontSize), weight: +cs.fontWeight, box: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(innerWidth - Math.max(0, r.x), r.width), height: Math.min(innerHeight - Math.max(0, r.y), r.height) } });
      }
    }
    return out;
  }, sels);
}

const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** One screenshot of the page with all text hidden; the 95th-percentile-brightest pixel inside each box. */
async function bgPixels(page, boxes) {
  const buf = await page.screenshot();
  return page.evaluate(async ([b64, boxes]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    return boxes.map((bx) => {
      const d = x.getImageData(Math.floor(bx.x), Math.floor(bx.y), Math.max(1, Math.floor(bx.width)), Math.max(1, Math.floor(bx.height))).data;
      const px = [];
      for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2], 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]]);
      px.sort((a, b) => a[3] - b[3]);
      return px[Math.floor(px.length * 0.95)].slice(0, 3);
    });
  }, [buf.toString('base64'), boxes]);
}

async function sample(page, sels, label, world, tod, rows) {
  const items = (await measure(page, sels)).filter((it) => it.box.width >= 2 && it.box.height >= 2);
  await page.evaluate(() => { const st = document.createElement('style'); st.dataset.contrast = '1'; st.textContent = '* { color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } svg { visibility: hidden !important; } * { transition: none !important; }'; document.head.appendChild(st); });
  await page.waitForTimeout(60);
  const bgs = await bgPixels(page, items.map((i) => i.box));
  items.forEach((it, k) => {
    const bg = bgs[k];
    const m = it.color.match(/[\d.]+/g).map(Number);
    const a = (m[3] ?? 1) * it.op;
    const fg = [0, 1, 2].map((i) => m[i] * a + bg[i] * (1 - a));
    const large = it.size >= 24 || (it.size >= 18.66 && it.weight >= 700);
    rows.push({ state: label, world, tod, sel: it.sel, text: it.text, size: it.size, ratio: +ratio(fg, bg).toFixed(2), need: large ? 3 : 4.5 });
  });
  await page.evaluate(() => document.querySelectorAll('style[data-contrast]').forEach((s) => s.remove()));
}

(async () => {
  const b = await chromium.launch({ args: ARGS });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  const page = await ctx.newPage();
  await page.goto(BASE);
  // WORLDS=a,b and TODS=dawn,golden narrow a re-check; the default is every world at every time of day.
  const worlds = process.env.WORLDS ? process.env.WORLDS.split(',') : await page.evaluate(async () => (await import('/src/state.ts')).WORLD_ORDER);
  const rows = [];
  for (const world of worlds) {
    for (const tod of process.env.TODS ? process.env.TODS.split(',') : ['dawn', 'golden', 'twilight', 'midnight']) {
      const hash = await page.evaluate(async ([world, tod]) => { const st = await import('/src/state.ts'); const c = st.createDefaultConfig('lofi', '26-DUBLIN-3592'); c.world = world; c.timeOfDay = tod; c.weather = 'clear'; return st.encodeConfigToHash(c); }, [world, tod]);
      const p = await ctx.newPage();
      await p.goto(BASE + hash);
      await p.waitForSelector('#btn-tune-in');
      await p.waitForTimeout(2500);
      await sample(p, LANDING, 'landing', world, tod, rows);
      await p.click('#btn-tune-in');
      await p.mouse.move(2, 2);
      await p.waitForTimeout(2500);
      await sample(p, PLAYING, 'playing', world, tod, rows);
      await p.evaluate(() => document.activeElement?.blur());
      await p.waitForTimeout(6500);
      if (await p.evaluate(() => document.body.classList.contains('is-resting'))) await sample(p, RESTING, 'resting', world, tod, rows);
      await p.close();
      process.stderr.write('.');
    }
  }
  await b.close();
  const fails = rows.filter((r) => r.ratio < r.need);
  const bySel = {};
  for (const r of rows) { const k = `${r.state} ${r.sel}`; const s = (bySel[k] ||= { min: 99, n: 0, fail: 0, worst: '' }); s.n++; if (r.ratio < r.need) s.fail++; if (r.ratio < s.min) { s.min = r.ratio; s.worst = `${r.world}/${r.tod}`; } }
  console.log(`\n${W}x${H}: ${rows.length} samples, ${fails.length} under the bar`);
  for (const [k, s] of Object.entries(bySel)) console.log(`${s.fail ? 'FAIL' : 'PASS'} ${k}: min ${s.min} (${s.worst}), ${s.fail}/${s.n} under`);
  require('fs').writeFileSync(process.env.OUT || 'contrast.json', JSON.stringify(rows, null, 1));
  process.exit(fails.length ? 1 : 0);
})();
