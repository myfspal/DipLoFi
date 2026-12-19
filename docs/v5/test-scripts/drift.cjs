// v5 WO-0.6: Space Ambient keeps the joke strays out; other stations unchanged. (Since WO-1.4 step 5 it opens on Far Station.)
// node docs/v5/test-scripts/drift.cjs [URL] [shotDir]   (dev server; default http://localhost:5173/)
const { launch, sleep } = require('../../v3/handoff/test-scripts/visual/lib.cjs');
const URL = process.argv[2] || 'http://localhost:5173/';
const SHOTS = process.argv[3] || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const { browser, page, errors } = await launch();
  await page.goto(URL, { waitUntil: 'load' }); await sleep(800);
  const r = await page.evaluate(async () => {
    const st = await import('/src/state.ts');
    const sd = await import('/src/visuals/spaceDrift.ts');
    const g = await import('/src/visuals/glsl/spaceDrift.ts');
    const out = { ambientWorld: st.createDefaultConfig('ambient').world, dubWorld: st.createDefaultConfig('dub').world, jokes: {}, kinds: {}, build: [] };
    for (const id of Object.keys(st.GENRES)) out.jokes[id] = st.GENRES[id].driftJokes !== false;
    // every kind's program compiles and links, the bare rock (10) included
    const c = document.createElement('canvas'); const gl = c.getContext('webgl2');
    const { VERTEX_SHADER } = await import('/src/visuals/glsl/common.ts');
    for (let k = 1; k <= 10; k++) {
      const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
      const vs = mk(gl.VERTEX_SHADER, VERTEX_SHADER), fs = mk(gl.FRAGMENT_SHADER, g.buildSpaceDriftShader(k));
      const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, 'a_position'); gl.linkProgram(p);
      out.build.push({ k, ok: !!gl.getProgramParameter(p, gl.LINK_STATUS), log: gl.getShaderInfoLog(fs) });
    }
    // eight simulated hours per scene, jokes on and off, at 0.25 s steps; record every kind that appears
    for (const world of [4, 8]) for (const jokes of [true, false]) {
      const d = new sd.SpaceDrift();
      d.setJokes(jokes);
      d.progs = { has: () => true }; // no GL here: treat every program as built
      const seen = new Set();
      for (let t = 0; t < 8 * 3600; t += 0.25) { d.update(t * 1000, world, 1, false, false, 16 / 9); if (d.a[3] > 0) seen.add(d.a[3]); }
      out.kinds[`${world}:${jokes ? 'on' : 'off'}`] = [...seen].sort((a, b) => a - b);
    }
    return out;
  });
  ok(r.ambientWorld === 'farStation', `Space Ambient opens on Far Station (${r.ambientWorld})`);
  ok(r.dubWorld === 'deepField', 'Dub Techno still opens on Deep Field');
  ok(r.jokes.ambient === false && Object.entries(r.jokes).every(([k, v]) => k === 'ambient' || v), 'only Space Ambient keeps the jokes out');
  ok(r.build.every((b) => b.ok), 'all ten drift programs link ' + JSON.stringify(r.build.filter((b) => !b.ok)));
  const J = [1, 2, 3, 4, 5, 8, 9];
  ok(J.every((k) => r.kinds['8:on'].includes(k)) && !r.kinds['8:on'].includes(10), `Deep Field, jokes on: the seven strays as before ${r.kinds['8:on']}`);
  ok(J.every((k) => r.kinds['4:on'].includes(k)) && r.kinds['4:on'].includes(6) && r.kinds['4:on'].includes(7), `Orbital Horizon, jokes on: all nine ${r.kinds['4:on']}`);
  ok(JSON.stringify(r.kinds['8:off']) === '[10]', `Deep Field, jokes off: only the bare asteroid ${r.kinds['8:off']}`);
  ok(r.kinds['4:off'].every((k) => [6, 7, 10].includes(k)) && r.kinds['4:off'].includes(10), `Orbital Horizon, jokes off: satellite, meteors, asteroid ${r.kinds['4:off']}`);

  // the toggle shows on Space Ambient's space scenes, and on Far Station on any station (its moving box)
  const vis = await page.evaluate(async () => {
    const st = await import('/src/state.ts');
    const res = {};
    for (const [g, w] of [['ambient', 'deepField'], ['ambient', 'orbitalHorizon'], ['ambient', 'cloudSea'], ['dub', 'deepField'], ['ambient', 'farStation'], ['lofi', 'farStation']]) {
      const cfg = { ...st.createDefaultConfig(g, '26-DUBLIN-35921'), world: w };
      res[`${g}:${w}`] = st.encodeConfigToHash(cfg);
    }
    return res;
  });
  const expect = { 'ambient:deepField': true, 'ambient:orbitalHorizon': true, 'ambient:cloudSea': false, 'dub:deepField': false, 'ambient:farStation': true, 'lofi:farStation': true };
  for (const [k, hash] of Object.entries(vis)) {
    await page.goto(URL + hash, { waitUntil: 'load' }); await sleep(900);
    const shown = await page.evaluate(() => !document.getElementById('pouchstrays-section').hidden);
    ok(shown === expect[k], `Postcards from the Pouch row ${expect[k] ? 'shown' : 'hidden'} on ${k}`);
  }
  // a forced encounter on Space Ambient / Deep Field draws the bare asteroid
  await page.goto(URL + vis['ambient:deepField'], { waitUntil: 'load' }); await sleep(1500);
  await page.evaluate(() => { const R = window.__renderer; const s = R.sd.scenes[8]; s.nextAt = s.sec + 2; });
  let kind = 0;
  for (let i = 0; i < 40 && !kind; i++) { await sleep(500); kind = await page.evaluate(() => window.__renderer.sd.a[3]); }
  ok(kind === 10, `forced encounter on Space Ambient is the bare asteroid (${kind})`);
  if (SHOTS) { await page.evaluate(() => { const s = window.__renderer.sd.scenes[8]; s.sec = s.cur.t0 + s.cur.dur * 0.5; }); await sleep(1500); await page.keyboard.press('h'); await sleep(800); await page.screenshot({ path: `${SHOTS}/ambient-deepfield-asteroid.png` }); }
  const real = errors.filter((e) => !e.includes('GL Driver Message'));
  ok(real.length === 0, 'no console errors ' + real.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
