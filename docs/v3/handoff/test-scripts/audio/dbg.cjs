const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.route('**/__bench__', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>bench</title>' }));
  await page.goto('http://localhost:5181/__bench__');
  const r = await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const G = await import('/src/audio/engine.ts');
    const same = (p) => { const l = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes(p)); return l.find((n) => n.includes('?t=')) || p; };
    const J = await import(same('/src/audio/stations/jazz.ts'));
    const engine = new G.DipLoFiAudioEngine(S.createDefaultConfig('jazz', 'GENEVA-BRIEFING-042'), {});
    await engine.start();
    const out = [];
    for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 500)); out.push(JSON.stringify(J.jazzStats(engine.ctx)) + ' hold=' + engine.sequencer.holding() + ' bar=' + engine.sequencer.absBar); }
    return { out, live: engine.ctx instanceof AudioContext, res: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /jazz|styles/.test(n)) };
  });
  console.log(r);
  await browser.close();
})();
