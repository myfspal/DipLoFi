// Fixed-size shader cost per world: each fragment shader is built from the dev server's sources,
// given the noise lattice and a plain twilight set of uniforms, and drawn N times into a 480x270
// framebuffer, waiting for each draw with a 1-pixel readPixels. Prints the median ms per draw.
// Under the software renderer the numbers are only good for comparing two builds on one machine.
// Usage: node gpubench.cjs http://localhost:5173/ [world index ...]
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:5173/';
const only = process.argv.slice(3).map(Number);
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  await page.goto(URL, { waitUntil: 'load' });
  const res = await page.evaluate(async (only) => {
    const idx = await import('/src/visuals/glsl/index.ts');
    // v4: each world's shader text is its own chunk; fetch them all before building
    if (idx.loadWorldShader) await Promise.all(Array.from({ length: idx.WORLD_COUNT }, (_, w) => idx.loadWorldShader(w)));
    const nz = await import('/src/visuals/noiseTexture.ts');
    const c = document.createElement('canvas'); c.width = 480; c.height = 270;
    const gl = c.getContext('webgl2');
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, nz.NOISE_SIZE, nz.NOISE_SIZE, 0, gl.RGBA, gl.FLOAT, nz.createNoiseData());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    const px = new Uint8Array(4);
    const out = {};
    for (let w = 0; w < idx.WORLD_COUNT; w++) {
      if (only.length && !only.includes(w)) continue;
      const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
      const p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, idx.VERTEX_SHADER)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, idx.buildFragmentShader(w)));
      gl.bindAttribLocation(p, 0, 'a_position'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { out[w] = 'link failed'; continue; }
      gl.useProgram(p);
      const U = (n) => gl.getUniformLocation(p, n);
      gl.uniform1i(U('u_noise'), 0);
      gl.uniform2f(U('u_resolution'), 480, 270);
      gl.uniform1f(U('u_time'), 12.5);
      gl.uniform4f(U('u_sky'), 0.55, 0.0, 0.35, 0.3);
      gl.uniform3f(U('u_skyTop'), 0.08, 0.1, 0.22); gl.uniform3f(U('u_skyMid'), 0.3, 0.25, 0.4); gl.uniform3f(U('u_horizon'), 0.8, 0.45, 0.35);
      gl.uniform3f(U('u_sunCol'), 1.0, 0.7, 0.45); gl.uniform3f(U('u_accent'), 0.9, 0.6, 0.3);
      gl.uniform1f(U('u_energy'), 0.5); gl.uniform1f(U('u_intensity'), 0.5);
      gl.uniform3f(U('u_ro'), 0.1, 4.8, 0.0); gl.uniform3f(U('u_fw'), 0.0, 0.06, 1.0); gl.uniform3f(U('u_sun'), 0.3, 0.1, 0.9);
      gl.uniform4f(U('u_pA'), 0.4, 1.0, 0.8, 1.0); gl.uniform4i(U('u_cell'), 100, 5000, 0, 0);
      gl.uniform4f(U('u_rcEnv'), 1.0, 0.0, 1.0, 1.0); gl.uniform4f(U('u_rc'), 0.0, 1.0, -1.0, 20.0);
      const times = [];
      for (let i = 0; i < 9; i++) {
        const t0 = performance.now();
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      out[w] = +times[4].toFixed(1);
      gl.deleteProgram(p);
    }
    return out;
  }, only);
  console.log(JSON.stringify(res));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
