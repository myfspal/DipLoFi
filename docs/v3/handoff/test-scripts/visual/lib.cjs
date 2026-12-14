const { chromium } = require('playwright');
exports.launch = async (opts = {}) => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 300)));
  return { browser, ctx, page, errors };
};
exports.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
exports.click = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
// overlay state: inline style, computed opacity, share of non-transparent pixels on a sparse grid
exports.ov = (page) => page.evaluate(() => {
  const c = document.getElementById('overlay-canvas');
  const cs = getComputedStyle(c);
  let ink = -1;
  try {
    const g = c.getContext('2d');
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0, tot = 0;
    for (let i = 3; i < d.length; i += 4 * 37) { tot++; if (d[i] > 8) n++; }
    ink = +(n / tot).toFixed(4);
  } catch (e) { ink = -2; }
  return { css: c.style.cssText, op: +(+cs.opacity).toFixed(3), tr: cs.transitionProperty + ' ' + cs.transitionDuration, ink };
});
exports.sample = async (page, label, secs, stepMs = 150) => {
  const out = [];
  const t0 = Date.now();
  while (Date.now() - t0 < secs * 1000) {
    const s = await exports.ov(page);
    out.push({ t: +((Date.now() - t0) / 1000).toFixed(2), ...s });
    await exports.sleep(stepMs);
  }
  // compress: print only changes
  console.log(`--- ${label}`);
  let prev = '';
  for (const s of out) {
    const key = `${s.css}|${s.op}|${s.ink > 0.001 ? 'ink' : 'clear'}`;
    if (key !== prev) console.log(`  t=${s.t}s css="${s.css}" computedOpacity=${s.op} transition="${s.tr}" overlayInk=${s.ink}`);
    prev = key;
  }
  const last = out[out.length - 1];
  console.log(`  end: css="${last.css}" computedOpacity=${last.op} overlayInk=${last.ink}`);
  return out;
};
exports.URL = process.env.BASE || 'http://localhost:5182/';
// grab the live renderer instance by wrapping renderFrame on the prototype (dev server only; nothing in the repo changes)
exports.hook = (page) => page.evaluate(async () => {
  const ent = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/visuals\/renderer\.ts/.test(n));
  const m = await import(ent.length ? ent[ent.length - 1] : '/src/visuals/renderer.ts');
  const P = m.WorldRenderer.prototype;
  if (P.__hooked) return;
  P.__hooked = true;
  const orig = P.renderFrame;
  window.__dtSum = 0; window.__frames = 0; window.__blank = 0;
  P.renderFrame = function (dt, now) { window.__r = this; window.__dtSum += dt; window.__frames++; return orig.call(this, dt, now); };
});
exports.enter = async (page, world, extra = []) => {
  await page.goto(exports.URL, { waitUntil: 'load' });
  await exports.sleep(1200);
  await exports.hook(page);
  await exports.click(page, '#btn-tune-in');
  await exports.sleep(1500);
  await exports.click(page, '#btn-customize');
  await exports.click(page, '#tab-backdrop');
  for (const s of extra) await exports.click(page, s);
  if (world) await exports.click(page, `[data-world="${world}"]`);
};
