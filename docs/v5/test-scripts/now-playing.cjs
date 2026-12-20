// The lock-screen / "Now Playing" claim is given back once the player has been paused out of sight
// for two minutes, and when the page goes away, so a headset or car "play" cannot restart a forgotten tab.
// Usage: node now-playing.cjs http://localhost:5173/
const { chromium } = require('playwright');
const URL_ = process.argv[2] || 'http://localhost:5173/';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  await page.clock.install();
  await page.addInitScript(() => {
    // a controllable document.hidden, and a record of the media session's handlers
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    window.__setHidden = (h) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')); };
    window.__handlers = {};
    const ms = navigator.mediaSession;
    const orig = ms.setActionHandler.bind(ms);
    ms.setActionHandler = (a, h) => { window.__handlers[a] = h; orig(a, h); };
  });
  await page.goto(URL_);
  await page.waitForFunction(() => !!window.__nowPlaying, null, { timeout: 30000 });
  const st = () => page.evaluate(() => {
    const a = [...document.querySelectorAll('audio')];
    return {
      held: window.__nowPlaying.held,
      play: typeof window.__handlers.play === 'function',
      state: navigator.mediaSession.playbackState,
      meta: !!navigator.mediaSession.metadata,
    };
  });
  ok(!(await st()).held, 'nothing claimed before the first Play');

  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => undefined);
  await page.evaluate(() => document.getElementById('btn-play-pause')?.click() ?? document.querySelector('[data-action="enter"], #btn-enter, .enter-btn')?.click());
  await page.clock.runFor(1500);
  let s = await st();
  if (!s.held) {
    // the welcome screen: enter first
    const btn = await page.$('button:has-text("Enter"), button:has-text("Tune in"), button:has-text("Play")');
    if (btn) await btn.click();
    await page.clock.runFor(1500);
    s = await st();
  }
  ok(s.held && s.play && s.state === 'playing' && s.meta, `playing holds the controls (${JSON.stringify(s)})`);

  // pause in view: kept
  await page.evaluate(() => window.__nowPlaying.setPlaying(false));
  await page.clock.fastForward(10 * 60_000);
  s = await st();
  ok(s.held && s.state === 'paused', 'paused in view keeps the controls');

  // hidden while paused: kept for the grace period, then given back
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.fastForward(60_000);
  ok((await st()).held, 'paused and hidden: still held after one minute (lock-screen resume works)');
  await page.clock.fastForward(70_000);
  s = await st();
  ok(!s.held && !s.play && s.state === 'none' && !s.meta, `paused and hidden: given back after two minutes (${JSON.stringify(s)})`);
  // playing again takes them back
  await page.evaluate(() => { window.__setHidden(false); window.__nowPlaying.setPlaying(true); });
  s = await st();
  ok(s.held && s.play && s.state === 'playing' && s.meta, 'Play takes the controls back');

  // playing while hidden: never given back
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.fastForward(10 * 60_000);
  ok((await st()).held, 'playing in the background keeps the controls');

  // returning to view before the grace ends cancels the release
  await page.evaluate(() => window.__nowPlaying.setPlaying(false));
  await page.clock.fastForward(90_000);
  await page.evaluate(() => window.__setHidden(false));
  await page.clock.fastForward(10 * 60_000);
  ok((await st()).held, 'back in view before two minutes: kept');

  // the page going away while paused gives them back at once
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  ok(!(await st()).held, 'pagehide while paused: given back');

  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
