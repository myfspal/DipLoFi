const { launch, sleep, click, URL } = require('./lib.cjs');
const st = (page) => page.evaluate(() => JSON.stringify({
  intro: !!document.getElementById('questIntro-screen') && !/questIntro-out|questIntro-slow/.test(document.getElementById('questIntro-screen').className),
  play: document.getElementById('btn-play-pause')?.getAttribute('aria-label'),
  drawer: document.getElementById('btn-customize')?.getAttribute('aria-expanded'),
  muted: document.getElementById('btn-mute')?.getAttribute('aria-pressed'),
  active: document.activeElement?.tagName + '#' + (document.activeElement?.id || ''),
}));
(async () => {
  const { browser, page, errors } = await launch();
  await page.goto(URL, { waitUntil: 'load' });
  await sleep(1200);
  await click(page, '.genre-tile[data-genre="chiptune"]');
  await sleep(2500);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  console.log('1 intro up (first visit), focus on body ', await st(page));
  await page.keyboard.press('Space'); await sleep(700);
  console.log('1 after Space: intro gone, still playing ', await st(page));
  await page.keyboard.press('Space'); await sleep(500);
  console.log('2 Space with no intro: pauses            ', await st(page));
  await page.keyboard.press('Space'); await sleep(500);
  console.log('2 Space again: resumes                   ', await st(page));
  await page.keyboard.press('q'); await sleep(1500);
  console.log('3 Q replays                              ', await st(page));
  await page.keyboard.press('Enter'); await sleep(700);
  console.log('3 after Enter                            ', await st(page));
  await page.keyboard.press('q'); await sleep(1500);
  await page.evaluate(() => document.getElementById('btn-play-pause').focus());
  console.log('4 intro up, focus on play button         ', await st(page));
  await page.keyboard.press('Space'); await sleep(700);
  console.log('4 after Space on focused button          ', await st(page));
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('q'); await sleep(1500);
  await page.keyboard.down('Space'); await sleep(60); await page.keyboard.down('Space'); await sleep(60); await page.keyboard.down('Space'); await sleep(400); await page.keyboard.down('Space'); await page.keyboard.up('Space'); await sleep(600);
  console.log('5 Space held (3 auto-repeats) on intro   ', await st(page));
  await page.keyboard.press('q'); await sleep(1500);
  await page.keyboard.press('m'); await sleep(700);
  console.log('6 M on intro: skips and mutes (passes on)', await st(page));
  await page.keyboard.press('m'); await sleep(300);
  await click(page, '#btn-customize'); await sleep(400);
  await page.evaluate(() => document.querySelector('#slider-energy').focus());
  await page.keyboard.press('q'); await sleep(1500);
  console.log('7 Q with range slider focused: replays   ', await st(page));
  await page.keyboard.press('Escape'); await sleep(700);
  console.log('8 Escape, intro up + drawer open         ', await st(page));
  // typing: a Space typed in a text field while the intro is armed is still typed
  await click(page, '#btn-customize'); await sleep(400);
  const txt = await page.evaluate(() => { const i = [...document.querySelectorAll('input')].find((x) => x.type === 'text' && x.offsetParent); if (!i) return null; i.value = 'ab'; i.focus(); i.setSelectionRange(2, 2); window.__ti = i; return i.id || i.name || i.className; });
  if (txt) {
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ' }))); await sleep(1500);
    console.log('9 intro forced up while typing in', txt, await st(page));
    await page.keyboard.press('Space'); await sleep(700);
    console.log('9 after Space in text field, value=' + JSON.stringify(await page.evaluate(() => window.__ti.value)), await st(page));
  } else console.log('9 no visible text input');
  console.log('errors', errors.filter((e) => !/ReadPixels|willReadFrequently/.test(e)));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
