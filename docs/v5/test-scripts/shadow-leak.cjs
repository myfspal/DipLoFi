// v5.3 P0: the Shadow leaves nothing wired up after it fades or is cut. Counts live connections (every
// connect minus disconnect) across repeated Shadows, the way forceShadow() starts them.
// Usage: node shadow-leak.cjs http://localhost:5173/   (a dev server: it imports src/audio/shadow.ts)
const { chromium } = require('playwright');
const URL_ = process.argv[2] || 'http://localhost:5173/';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  await page.route('**/__leak__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>leak</title>' }));
  await page.goto(new URL('__leak__', URL_).href);
  const res = await page.evaluate(async () => {
    // count each node's outgoing connections
    const out = new Map();
    const proto = AudioNode.prototype;
    const c0 = proto.connect, d0 = proto.disconnect;
    proto.connect = function (dest, ...rest) { out.set(this, (out.get(this) ?? 0) + 1); return c0.call(this, dest, ...rest); };
    proto.disconnect = function (...args) { if (args.length === 0) out.set(this, 0); else out.set(this, Math.max(0, (out.get(this) ?? 0) - 1)); return d0.apply(this, args); };
    const live = () => [...out.values()].filter((n) => n > 0).length;
    const S = await import('/src/audio/shadow.ts');
    const ctx = new AudioContext();
    await ctx.resume();
    const master = ctx.createGain();
    const shade = S.createShade(ctx, master);
    const swell = new S.ShadowSwell(ctx, shade, master);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const base = live();
    const log = [];
    // three full shadows (12 s each, the shortest), each left to fade out
    for (let i = 0; i < 3; i++) {
      swell.start(12, i * 5);
      await sleep(300);
      log.push(['during', live()]);
      await sleep(15500);
      log.push(['after fade', live()]);
    }
    // three cut short (leaving the scene, night falling)
    for (let i = 0; i < 3; i++) {
      swell.start(40, i);
      await sleep(2000);
      swell.cut(1.5);
      await sleep(2300);
      log.push(['after cut', live()]);
    }
    // one shadow replacing another mid-way, then cut
    swell.start(40, 2); await sleep(1500); swell.start(40, 7); await sleep(1500); swell.cut(1.5); await sleep(2300);
    log.push(['after restart and cut', live()]);
    return { base, log, held: swell.liveNodes };
  });
  console.log(JSON.stringify(res));
  ok(res.log[0][1] > res.base, `a shadow wires nodes up while it plays (${res.log[0][1]} live against ${res.base} at rest)`);
  for (const [when, n] of res.log.filter(([w]) => w !== 'during')) ok(n === res.base, `${when}: back to ${res.base} live connections (${n})`);
  ok(res.held === 0, 'the swell holds no nodes once it has ended');
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
