const { launch, sleep, click, enter, sample, ov } = require('./lib.cjs');
(async () => {
  {
    const { browser, page, errors } = await launch();
    await enter(page, 'visaWindow', ['[data-weather="rain"]']);
    await sample(page, 'visaWindow (rain), first 5 s', 5);
    for (const w of ['deskInbox', 'visaWindow', 'studyWindow', 'deskInbox', 'studyWindow']) { await click(page, `[data-world="${w}"]`); await sample(page, `-> ${w}`, 6); }
    console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
    await browser.close();
  }
  {
    const { browser, page, errors } = await launch();
    await enter(page, null, ['[data-weather="clear"]']);
    for (const w of ['visaWindow', 'residence', 'packout', 'deskInbox', 'studyWindow', 'rainCorridor']) {
      await click(page, `[data-world="${w}"]`); await sleep(7000);
      const a = await page.evaluate(() => ({ f: window.__frames, t: performance.now() })); await sleep(8000);
      const b = await page.evaluate(() => ({ f: window.__frames, t: performance.now(), d: window.__r.getDebugInfo() }));
      console.log(w.padEnd(13), 'id', b.d.world, 'targetMs', b.d.targetMs, 'fps', ((b.f - a.f) / ((b.t - a.t) / 1000)).toFixed(1), 'scale', b.d.scale.toFixed(2), 'canvas', b.d.width + 'x' + b.d.height);
    }
    console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
