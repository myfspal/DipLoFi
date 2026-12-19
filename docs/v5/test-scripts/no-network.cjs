// v5 WO-0.4: the standalone build makes no request to any other site, and carries no analytics code.
// Serves a normal build (dist/, from `npm run build`) with `vite preview`, presses Play, listens for 60 s, switches
// station, listens a little more, and fails on any request that is not to the page's own origin (data: and blob:
// aside), on any gtag or diplofi_ event code in the bundle, and on any page error.
//   npm run build && node docs/v5/test-scripts/no-network.cjs
// DIST=<dir> picks another build; LISTEN_SECONDS=<n> shortens the listen (CI keeps the default 60).
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const DIST = path.resolve(process.env.DIST || path.join(ROOT, 'dist'));
const PORT = Number(process.env.PORT || 5193);
const BASE = `http://localhost:${PORT}/`;
const LISTEN_S = Number(process.env.LISTEN_SECONDS || 60);
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 800)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bundleText(dir) {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(js|html)$/.test(f)) out.push(fs.readFileSync(p, 'utf8'));
    }
  };
  walk(dir);
  return out.join('\n');
}

async function waitFor(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* not up yet */ }
    await sleep(300);
  }
  return false;
}

(async () => {
  ok(fs.existsSync(path.join(DIST, 'index.html')), `a build exists at ${DIST}`);
  if (fail) process.exit(1);

  // 1. The bundle itself: no Google tag, no analytics events, no address of another site it would load from.
  const text = bundleText(DIST);
  ok(!/gtag|googletagmanager|google-analytics/.test(text), 'the bundle has no Google tag code');
  ok(!/diplofi_(play|station|listen|setting|world|error|timing|update|webgl)/.test(text), 'the bundle has no analytics event names');

  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--outDir', DIST, '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  const stop = () => { try { server.kill(); } catch { /* gone */ } };
  process.on('exit', stop);
  try {
    ok(await waitFor(BASE, 20000), 'the preview server is up');

    const browser = await chromium.launch({ args: ARGS });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => {
      // Keep a handle on the AudioContext so the test can tell the music is really running.
      const AC = window.AudioContext;
      window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__ac = this; } };
    });
    const other = [];
    const own = [];
    const errs = [];
    const note = (url) => {
      if (url.startsWith('data:') || url.startsWith('blob:')) return;
      if (new URL(url).origin === new URL(BASE).origin) own.push(url);
      else other.push(url);
    };
    ctx.on('request', (r) => note(r.url())); // page and service-worker requests alike
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });

    await page.goto(BASE);
    await page.waitForSelector('#btn-tune-in');
    await page.click('#btn-tune-in');
    await sleep(2000);
    ok(await page.evaluate(() => window.__ac?.state === 'running'), 'the music is playing');
    ok(await page.evaluate(() => typeof window.gtag === 'undefined' && !('dataLayer' in window)), 'no gtag or dataLayer on the page');

    await sleep(LISTEN_S * 1000);
    await page.keyboard.press(']'); // next station
    await sleep(8000);
    ok(await page.evaluate(() => window.__ac?.state === 'running'), 'still playing after the station change');
    const sw = await page.evaluate(async () => !!(await navigator.serviceWorker?.getRegistration()));
    ok(sw, 'the service worker registered (its own requests are counted too)');

    ok(other.length === 0, 'no request to any other origin', other);
    ok(own.length > 0, 'own-origin requests were seen (the listener works)', own.length);
    ok(errs.length === 0, 'no page errors', errs);
    await browser.close();
  } finally {
    stop();
  }
  console.log(`no-network: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
