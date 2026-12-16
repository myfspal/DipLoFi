const { launch, sleep, URL } = require('./lib.cjs');
(async () => {
  const { browser, page, errors } = await launch();
  await page.goto(URL, { waitUntil: 'load' }); await sleep(1000);
  const res = await page.evaluate(async () => {
    const idx = await import('/src/visuals/glsl/index.ts');
    // v4: each world's shader text is its own chunk; fetch them all before building
    if (idx.loadWorldShader) await Promise.all(Array.from({ length: idx.WORLD_COUNT }, (_, w) => idx.loadWorldShader(w)));
    // v4: the Low Power switch lives in rcFlags.ts (the corridor's shader text is its own chunk)
    const rc = await import('/src/visuals/glsl/rcFlags.ts').catch(() => import('/src/visuals/glsl/rainCorridor.ts'));
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const gl = c.getContext('webgl2');
    if (!gl) return 'no webgl2';
    const out = [{ renderer: gl.getParameter(gl.RENDERER), version: gl.getParameter(gl.VERSION), worldCount: idx.WORLD_COUNT }];
    const build = (label, fsSrc) => {
      const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
      const vs = mk(gl.VERTEX_SHADER, idx.VERTEX_SHADER), fs = mk(gl.FRAGMENT_SHADER, fsSrc);
      const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, 'a_position'); gl.linkProgram(p);
      const r = { label, bytes: fsSrc.length, vsOk: gl.getShaderParameter(vs, gl.COMPILE_STATUS), fsOk: gl.getShaderParameter(fs, gl.COMPILE_STATUS), linkOk: gl.getProgramParameter(p, gl.LINK_STATUS), log: [gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(p)].join('').trim() };
      if (r.linkOk) { // and it draws without a GL error
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.useProgram(p); gl.uniform2f(gl.getUniformLocation(p, 'u_resolution'), 64, 64); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.finish(); r.glError = gl.getError();
      }
      gl.deleteProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
      return r;
    };
    const srcs = new Set();
    for (const low of [false, true]) {
      rc.setRainCorridorLowPower(low);
      for (let w = 0; w < idx.WORLD_COUNT; w++) {
        const src = idx.buildFragmentShader(w);
        if (low && srcs.has(src)) continue; // identical to the normal variant
        srcs.add(src);
        out.push(build(`world ${w}${low ? ' (Laptop saver variant)' : ''}`, src));
      }
    }
    rc.setRainCorridorLowPower(false);
    out.push(build('blit', idx.BLIT_FRAGMENT));
    return out;
  });
  for (const r of res) console.log(JSON.stringify(r));
  const bad = res.slice(1).filter((r) => !r.vsOk || !r.fsOk || !r.linkOk || r.log || r.glError);
  console.log('programs', res.length - 1, 'failed or with a log/GL error:', bad.length);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
