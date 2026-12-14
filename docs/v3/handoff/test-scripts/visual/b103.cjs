const { launch, sleep, click, enter, URL } = require('./lib.cjs');
(async () => {
  const { browser, page, errors } = await launch();
  await enter(page, null, ['[data-weather="clear"]']);
  // count frames that fell to the fallback (nothing from WebGL to draw), and frames drawn while a swap builds
  await page.evaluate(() => {
    const P = window.__r.constructor.prototype;
    const fb = P.renderCanvas2DFallback; window.__fb = 0; P.renderCanvas2DFallback = function (m) { window.__fb++; return fb.call(this, m); };
    const rw = P.renderWebGL; window.__gl = 0; window.__swapFrames = 0; P.renderWebGL = function (...a) { window.__gl++; if (this.rcSwap) window.__swapFrames++; return rw.apply(this, a); };
  });
  console.log('KHR_parallel_shader_compile here:', await page.evaluate(() => !!window.__r.parallelExt));
  if (process.env.SLOW) await page.evaluate(() => {
    // emulate a driver that takes 1.5 s to build a program in the background
    const r = window.__r, gl = r.gl, born = new WeakMap();
    if (!r.parallelExt) r.parallelExt = { COMPLETION_STATUS_KHR: 0x91b1 };
    const lp = gl.linkProgram.bind(gl); gl.linkProgram = (p) => { born.set(p, performance.now()); return lp(p); };
    const gp = gl.getProgramParameter.bind(gl);
    gl.getProgramParameter = (p, n) => (n === 0x91b1 ? performance.now() - (born.get(p) ?? 0) > 1500 : gp(p, n));
  });
  const s = () => page.evaluate(() => {
    const r = window.__r, gl = r.gl, e = r.programs.get(9);
    let src = null;
    if (e) { const sh = gl.getAttachedShaders(e.program) || []; const f = sh.map((x) => gl.getShaderSource(x) || '').find((t) => /renderRainCorridor/.test(t)); src = f ? /#define RC_LOW/.test(f) : 'detached'; }
    return JSON.stringify({ world: r.activeWorld, pending: r.pendingWorld, cfgLow: r.config.lowPower, has9: r.programs.has(9), progLow_recorded: e ? r.rcLowOf.get(e.program) : null, progLow_fromSource: src, building9: r.building.has(9), swap: !!r.rcSwap, fallbackFrames: window.__fb, glFrames: window.__gl, framesDuringSwap: window.__swapFrames, shaderErrors: r.shaderErrors.length });
  });
  const tog = () => click(page, '#toggle-lowpower');
  // 1. toggle during the corridor's first build
  await click(page, '[data-world="rainCorridor"]');
  console.log('1 just picked Rain Corridor         ', await s());
  await tog();
  console.log('1 Laptop saver ON mid-build         ', await s());
  await sleep(9000);
  console.log('1 settled                           ', await s());
  // 2. toggle on the running corridor: old program keeps drawing until the new one is in
  await tog();
  console.log('2 Laptop saver OFF, same tick       ', await s());
  await sleep(100); console.log('2 +100 ms                           ', await s());
  await sleep(8000); console.log('2 settled                           ', await s());
  // 3. on, then off again before the swap lands
  await tog(); await sleep(30); console.log('3 ON                                ', await s());
  await tog(); console.log('3 OFF again at once                 ', await s());
  await sleep(6000); console.log('3 settled                           ', await s());
  // 4. on then off then on, quickly
  await tog(); await tog(); await tog(); console.log('4 ON OFF ON in one go               ', await s());
  await sleep(9000); console.log('4 settled                           ', await s());
  // 5. toggle while on another world, then come back
  await click(page, '[data-world="studyWindow"]'); await sleep(2500);
  await tog(); await sleep(6000); console.log('5 on studyWindow, toggled OFF       ', await s());
  await click(page, '[data-world="rainCorridor"]'); await sleep(3000); console.log('5 back on the corridor              ', await s());
  console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
