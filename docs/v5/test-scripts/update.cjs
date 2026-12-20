// v5 WO-0.1: release updates never interrupt the music, and What's new shows once.
// Builds the app twice (two build ids, so the bundle and the service worker differ) into one folder served by a
// plain static server, and checks:
//   - a returning browser that last ran an older version sees the What's new card once, and not on the next load;
//   - a first-time browser never sees it;
//   - while music plays, a newer release found by reg.update() waits: no reload, the music keeps running, the old
//     worker stays in control, the toast says it applies next time, and the guide offers Restart only once paused;
//   - Restart now takes the new release (the page reloads onto the new build id).
//   node docs/v5/test-scripts/update.cjs
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const DIR = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'diplofi-update-'));
const PORT = Number(process.env.PORT || 5194);
const BASE = `http://localhost:${PORT}/`;
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const VERSION = require(path.join(ROOT, 'package.json')).version;

let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const build = (sha) => execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', DIR, '--emptyOutDir'], { cwd: ROOT, env: { ...process.env, DIPLOFI_SHA: sha }, stdio: 'ignore' });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml' };
// Read from disk on every request, so a rebuild is served at once.
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, BASE).pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIR, p);
  if (!f.startsWith(DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
});

const buildId = (page) => page.evaluate(() => document.getElementById('help-version')?.textContent || '');

(async () => {
  build('aaaaaaa');
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch({ args: ARGS });
  try {
    // ---- 1. What's new: once for a returning browser, never for a new one ----
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(BASE);
      await page.evaluate(() => { localStorage.clear(); localStorage.setItem('diplofi:v2', JSON.stringify({ volume: 0.7 })); localStorage.setItem('diplofi:version-seen', '5.0.0'); });
      await page.reload();
      await page.waitForSelector('#btn-tune-in');
      await sleep(2000);
      const card = await page.evaluate(() => { const c = document.getElementById('whatsnew-card'); return { shown: !!c && !c.hidden, title: document.getElementById('whatsnew-title')?.textContent, items: document.querySelectorAll('#whatsnew-list li').length }; });
      ok(card.shown, 'a returning browser on an older version sees What’s new', card);
      ok(card.title === `What’s new in v${VERSION}`, 'the card names this version', card.title);
      const log0 = require(path.join(ROOT, 'src/changelog.json'))[0];
      const hl = log0.items.filter((i) => i.kind === 'highlights');
      ok(card.items >= 1 && card.items <= (hl.length ? 4 : 3), 'the card lists one to three changes (up to four Highlights)', card.items);
      if (hl.length) {
        const lines = await page.$$eval('#whatsnew-list li', (l) => l.map((x) => x.textContent));
        ok(JSON.stringify(lines) === JSON.stringify(hl.slice(0, 4).map((i) => i.text)), 'a release with Highlights shows exactly them', lines);
      }
      // a patch release keeps its feature release's news in front (5.2.1 still introduces Far Station)
      if (!/\.0$/.test(VERSION)) {
        const log = require(path.join(ROOT, 'src/changelog.json'));
        const base = log.find((v) => v.version === VERSION.replace(/\.\d+$/, '.0'));
        const lead = base && base.items.find((i) => i.kind === 'added');
        const first = await page.evaluate(() => document.querySelector('#whatsnew-list li')?.textContent);
        ok(!lead || first === lead.text, 'a patch release leads with its feature release’s news', first);
      }
      // a real click: it fails if anything lies over the button (the welcome screen did, through #app's pointer-events)
      const clicked = await page.click('#btn-whatsnew-close', { timeout: 3000 }).then(() => true, () => false);
      await sleep(200);
      ok(clicked && (await page.evaluate(() => document.getElementById('whatsnew-card').hidden)), 'the close button closes the card');
      ok(await page.evaluate(() => localStorage.getItem('diplofi:version-seen')) === VERSION, 'the version is recorded as seen');
      await page.reload();
      await page.waitForSelector('#btn-tune-in');
      await sleep(2000);
      ok(await page.evaluate(() => document.getElementById('whatsnew-card')?.hidden !== false), 'the card does not come back on the next load');
      await page.evaluate(() => { localStorage.clear(); });
      await page.reload();
      await page.waitForSelector('#btn-tune-in');
      await sleep(2000);
      ok(await page.evaluate(() => document.getElementById('whatsnew-card')?.hidden !== false), 'a first-time browser does not see it');
      ok((await buildId(page)).includes('aaaaaaa'), 'the guide shows the version and build', await buildId(page));
      await ctx.close();
    }

    // ---- 2. A new release while the music plays ----
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await ctx.addInitScript(() => {
        const AC = window.AudioContext;
        window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__ac = this; } };
      });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      await page.goto(BASE);
      await page.waitForSelector('#btn-tune-in');
      await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
      ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the first build’s worker controls the page');
      await page.click('#btn-tune-in');
      await sleep(1500);
      await page.evaluate(() => { window.__marker = 'same page'; });
      const oldScript = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);

      build('bbbbbbb');
      await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r?.update(); });
      await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting, null, { timeout: 20000 }).catch(() => {});
      await sleep(1500);
      const s = await page.evaluate(async () => {
        const r = await navigator.serviceWorker.getRegistration();
        return { waiting: !!r?.waiting, marker: window.__marker, ac: window.__ac?.state, toast: document.getElementById('toast-text')?.textContent, action: document.getElementById('toast-action')?.hidden === false, script: navigator.serviceWorker.controller?.scriptURL };
      });
      ok(s.waiting, 'the new release waits', s);
      ok(s.marker === 'same page', 'the page did not reload', s);
      ok(s.ac === 'running', 'the music keeps playing', s);
      ok(s.script === oldScript, 'the old worker stays in control', s);
      ok(/Update ready\. It applies the next time you open DipLoFi\./.test(s.toast || ''), 'the toast says it applies next time', s.toast);
      ok(!s.action, 'no Restart action while playing', s);
      ok((await buildId(page)).includes('aaaaaaa'), 'still on the first build', await buildId(page));

      await sleep(15000);
      ok(await page.evaluate(() => window.__ac?.state === 'running' && window.__marker === 'same page'), 'still playing 15 s later, same page');

      // Pause, then the guide's Restart button takes the new release.
      await page.keyboard.press('Space');
      await sleep(500);
      await page.keyboard.press('?');
      await sleep(600);
      const btn = await page.evaluate(() => { const b = document.getElementById('btn-update-restart'); return !!b && !b.hidden; });
      ok(btn, 'once paused, the guide offers Restart', btn);
      if (btn) {
        await Promise.all([page.waitForNavigation({ timeout: 20000 }).catch(() => null), page.click('#btn-update-restart')]);
        await page.waitForSelector('#btn-tune-in', { timeout: 15000 }).catch(() => {});
        await sleep(1000);
        ok((await buildId(page)).includes('bbbbbbb'), 'Restart opens the new build', await buildId(page));
      }
      ok(errs.length === 0, 'no page errors', errs);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(DIR, { recursive: true, force: true });
  }
  console.log(`update: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
