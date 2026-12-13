// Longest main-thread task while a station starts on a fresh AudioContext (engine only, no visuals).
// node bench.cjs <genre> <seed> [seconds=8] [second genre to switch to and back]
const { chromium } = require('playwright');
const [genre = 'jazz', seed = 'GENEVA-BRIEFING-042', secs = '8', cpu = '1'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message)); page.on('console', (m) => { if (m.text().startsWith('ATNOTE')) console.log(m.text()); });
  await page.route('**/__bench__', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>bench</title>' }));
  await page.goto('http://localhost:5181/__bench__');
  if (Number(cpu) > 1) { const c = await page.context().newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: Number(cpu) }); }
  const r = await page.evaluate(async ({ genre, seed, secs }) => {
    const tasks = [];
    const timed = (label, fn) => function (...a) { const t0 = performance.now(); try { return fn.apply(this, a); } finally { const d = performance.now() - t0; if (d > 1) tasks.push({ label, at: t0, ms: d }); } };
    const ric = window.requestIdleCallback.bind(window);
    window.requestIdleCallback = (cb, o) => ric(timed('idle', cb), o);
    const st = window.setTimeout.bind(window);
    window.setTimeout = (cb, ms, ...a) => st(typeof cb === 'function' ? timed('timeout', cb) : cb, ms, ...a);
    const MC = window.MessageChannel;
    window.MessageChannel = function () { const c = new MC(); let h = null; Object.defineProperty(c.port1, 'onmessage', { set(f) { h = f; MC.prototype; c.port1.addEventListener('message', timed('channel', (e) => h && h(e))); c.port1.start(); Object.defineProperty(c.port1, 'onmessage', { set(g) { h = g; }, get() { return h; }, configurable: true }); }, get() { return h; }, configurable: true }); return c; };
    const long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push({ at: e.startTime, ms: e.duration }); }).observe({ entryTypes: ['longtask'] });
    const S = await import('/src/state.ts');
    const G = await import('/src/audio/engine.ts');
    const same = (p) => { const l = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes(p)); return l.find((n) => n.includes('?t=')) || p; };
    // Warm the JIT? No: a first visit is cold, and that is what is measured.
    const cfg = S.createDefaultConfig(genre, seed);
    const engine = new G.DipLoFiAudioEngine(cfg, {});
    const tick = engine.schedulerTick.bind(engine);
    engine.schedulerTick = timed('tick', tick);
    let firstSched = null;
    const tE = performance.now();
    engine.ensureContext();
    const ensureMs = performance.now() - tE;
    { const seq = engine.sequencer; const sn = seq.scheduleNext.bind(seq); seq.scheduleNext = () => { if (firstSched === null) firstSched = { ms: performance.now() - t0, lead: seq.nextTime - engine.ctx.currentTime }; sn(); }; }
    const t0 = performance.now();
    const p = engine.start();
    const startSync = performance.now() - t0;
    let J = null, GP = null; try { J = await import(same('/src/audio/stations/jazz.ts')); GP = await import(same('/src/audio/grandPiano.ts')); } catch {}
    await p;
    const ctx = engine.ctx;
    const spot = []; let lastG = 0, lastJ = 0;
    const poll = setInterval(() => { const g = GP ? GP.grandStats(ctx).atNoteTime : 0; const j = J && J.jazzStats ? J.jazzStats(ctx).atNoteTime : 0; if (g !== lastG || j !== lastJ) { spot.push({ ms: Math.round(performance.now() - t0), grand: g, jazz: j, bar: engine.sequencer.absBar, step: engine.sequencer.step }); lastG = g; lastJ = j; } }, 20);
    const startAudio = ctx.currentTime;
    const firstNote = engine.sequencer.nextTime;
    await new Promise((res) => st(res, secs * 1000));
    const seq = engine.sequencer;
    clearInterval(poll); const out = { ensureMs, spot, firstSched, jazz: J && J.jazzStats ? J.jazzStats(ctx) : null, grand: GP ? GP.grandStats(ctx) : null, startSync, tasks, long, t0, sampleRate: ctx.sampleRate, firstNoteLead: firstNote - startAudio, lineup: seq.comboMem.jazz ? seq.comboMem.jazz.lineup : null, state: ctx.state, audioTime: ctx.currentTime };
    engine.pause();
    return out;
  }, { genre, seed, secs: Number(secs) });
  await browser.close();
  const rel = r.tasks.map((t) => ({ ...t, at: t.at - r.t0 }));
  const top = [...rel].sort((a, b) => b.ms - a.ms).slice(0, 6).map((t) => `${t.label} ${t.ms.toFixed(1)}ms @${t.at.toFixed(0)}`);
  const sum = rel.reduce((s, t) => s + t.ms, 0);
  console.log(JSON.stringify({ genre, seed, cpu, lineup: r.lineup && `${r.lineup.lead}/${r.lineup.comp}`, contextAndSequencerMs: +r.ensureMs.toFixed(0), startSyncMs: +r.startSync.toFixed(1), firstBarScheduledAtMs: r.firstSched && +r.firstSched.ms.toFixed(0), firstBarLeadS: r.firstSched && +r.firstSched.lead.toFixed(3), jazz: r.jazz, spot: r.spot, grand: r.grand && { rendered: r.grand.rendered, atNoteTime: r.grand.atNoteTime, borrowed: r.grand.borrowed }, longestTaskMs: +Math.max(0, ...rel.map((t) => t.ms)).toFixed(1), totalTimedMs: +sum.toFixed(0), longtasksOver50: r.long.map((l) => `${l.ms.toFixed(0)}ms@${(l.at - r.t0).toFixed(0)}`), top, errs, state: r.state }));
})();
