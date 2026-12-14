const { launch, sleep, URL } = require('./lib.cjs');
(async () => {
  const { browser, page } = await launch();
  const urls = [];
  page.on('request', (r) => { if (/renderer/.test(r.url())) urls.push(r.url()); });
  await page.goto(URL, { waitUntil: 'load' }); await sleep(1500);
  console.log(urls);
  console.log(await page.evaluate(async () => { const m = await import('/src/visuals/renderer.ts'); return [Object.keys(m), Object.getOwnPropertyNames(m.WorldRenderer.prototype).slice(0, 8)]; }));
  console.log(urls);
  await browser.close();
})();
