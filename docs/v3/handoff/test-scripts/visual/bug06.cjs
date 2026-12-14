const { launch, sleep, click } = require('./lib.cjs');
const st = (page) => page.evaluate(() => ({
  intro: !!document.getElementById('questIntro-screen'),
  introCls: document.getElementById('questIntro-screen')?.className ?? null,
  play: document.getElementById('btn-play-pause')?.getAttribute('aria-label'),
  drawer: document.getElementById('btn-customize')?.getAttribute('aria-expanded'),
  live: (document.getElementById('questIntro-sr')?.textContent || '').slice(0, 40),
  active: document.activeElement?.tagName + '#' + (document.activeElement?.id || ''),
}));
(async () => {
  // A: Space while the intro is up
  {
    const { browser, page, errors } = await launch();
    await page.goto('http://localhost:5182/', { waitUntil: 'load' });
    await sleep(1200);
    await click(page, '.genre-tile[data-genre="chiptune"]');
    await sleep(2500);
    console.log('A before Space', await st(page));
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    console.log('A after blur  ', await st(page));
    await page.keyboard.press('Space');
    await sleep(700);
    console.log('A after Space ', await st(page));
    await page.screenshot({ path: 'after-b06-after-space.png' });
    // replay with Q, then Escape with drawer open
    await page.keyboard.press('Space'); await sleep(500);
    console.log('A resumed     ', await st(page));
    await page.keyboard.press('q'); await sleep(1200);
    console.log('A after Q     ', await st(page));
    await page.screenshot({ path: 'after-b06-intro.png' });
    await page.keyboard.press('Enter'); await sleep(700);
    console.log('A after Enter ', await st(page));
    // Q with focus on a range input
    await click(page, '#btn-customize'); await sleep(400);
    const hasRange = await page.evaluate(() => { const r = document.querySelector('#briefing-drawer input[type=range]'); if (!r) return false; r.focus(); return document.activeElement === r; });
    await page.keyboard.press('q'); await sleep(900);
    console.log('A Q on focused range (focused=' + hasRange + ')', await st(page));
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('q'); await sleep(900);
    console.log('A Q after blur, drawer open', await st(page));
    await page.keyboard.press('Escape'); await sleep(700);
    console.log('A after Escape (intro up + drawer open)', await st(page));
    console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
