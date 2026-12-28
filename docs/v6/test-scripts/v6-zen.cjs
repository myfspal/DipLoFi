// Zen Garden's two styles (Dec 28 2026): it opens on Spa Calm, links from before the styles existed keep Temple
// Garden, and switching restarts the piece at the other style's tempo unless the listener has set their own.
//   npm run dev -- --port 5173
//   node docs/v6/test-scripts/v6-zen.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
const SHOT = process.env.SHOT;
let fail = 0;
const ok = (c, m, d) => { if (!c) fail++; console.log(c ? 'PASS' : 'FAIL', m, c ? '' : JSON.stringify(d)); };

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.route('**/__zen__', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(BASE + '__zen__');
  const s = await page.evaluate(async () => {
    const [S, A, Y] = await Promise.all(['state', 'audio/arrangement', 'audio/styles'].map((m) => import(`/src/${m}.ts`)));
    const code = 'OSLO-DEMARCHE-908', spa = S.createDefaultConfig('zen', code), temple = { ...spa, stationStyle: 'classic', bpm: 60 };
    const open = (c) => S.decodeConfigFromHash(S.encodeConfigToHash(c));
    const chords = (c) => {
      const y = Y.styleFor(c), seeds = { chords: code, drums: code, melody: code };
      return A.buildChapter(seeds, 'zen', 0, { form: y.form, lead: y.lead.profile, vocal: y.vocal.profile, spa: S.isSpa(c) }, c.bpm, c.journey).progA.chords.map((x) => x.quality);
    };
    return {
      spa: [spa.stationStyle, spa.bpm], shared: [open(spa).stationStyle, open(temple).stationStyle, open(temple).bpm],
      noStyle: S.decodeConfigFromHash('#v=' + btoa(JSON.stringify({ s: code, g: 'zen', b: 60 }))).stationStyle,
      differ: S.compositionChanged(spa, temple), others: S.GENRE_ORDER.filter((g) => g !== 'zen' && S.createDefaultConfig(g).stationStyle !== 'classic'),
      bossa: S.compositionChanged(S.createDefaultConfig('bossa', code), { ...S.createDefaultConfig('bossa', code), stationStyle: 'alt' }),
      chords: [chords(spa), chords(temple)],
    };
  });
  ok(s.spa[0] === 'alt' && s.spa[1] === 52, 'the station opens on Spa Calm at 52 BPM', s.spa);
  ok(s.shared[0] === 'alt' && s.shared[1] === 'classic' && s.shared[2] === 60, 'a link keeps either style', s.shared);
  ok(s.noStyle === 'classic', 'a link from before the styles plays Temple Garden', s.noStyle);
  ok(s.differ && !s.bossa, "the styles are two pieces of music; Bossa Nova's are still one", s);
  ok(s.others.length === 0, 'every other station opens as it did', s.others);
  ok(s.chords[0].join() !== s.chords[1].join() && !s.chords[0].includes('open5'), 'the same code has its own chords in each style', s.chords);

  await page.goto(BASE + '#v=' + Buffer.from(JSON.stringify({ s: 'OSLO-DEMARCHE-908', g: 'zen', b: 52, sv: 'alt' })).toString('base64url'));
  await page.waitForSelector('#btn-tune-in');
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1500);
  const read = () => page.evaluate(() => ({
    hash: JSON.parse(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'))),
    on: [...document.querySelectorAll('[data-station-mode]')].map((b) => b.getAttribute('aria-pressed') ?? b.getAttribute('aria-checked') ?? String(b.classList.contains('is-active'))),
    labels: [0, 1].map((i) => document.getElementById(`station-mode-lbl-${i}`).textContent),
  }));
  const press = async (i) => { await page.evaluate((n) => document.querySelector(`[data-station-mode="${n}"]`).click(), i); await page.waitForTimeout(700); return read(); };
  const a = await read(), b = await press(1), c = await press(0);
  ok(a.labels.join() === 'Spa Calm,Temple Garden' && a.on[0] === 'true' && a.on[1] === 'false', 'the Mix tab shows both, Spa Calm on', a);
  ok(b.hash.sv === undefined && b.hash.b === 60 && b.on[1] === 'true', 'Temple Garden brings its 60 BPM', b);
  ok(c.hash.sv === 'alt' && c.hash.b === 52 && c.on[0] === 'true', 'Spa Calm brings back 52', c);
  await page.evaluate(() => { const e = document.getElementById('slider-bpm'); if (e) { e.value = '64'; e.dispatchEvent(new Event('input', { bubbles: true })); } });
  await page.waitForTimeout(500);
  const d = await press(1);
  ok(d.hash.b === 64, "a tempo of the listener's own is left alone", d.hash);
  if (SHOT) { await press(0); await page.click('#btn-customize'); await page.waitForTimeout(1200); await page.evaluate(() => document.querySelector('[data-station-mode]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(500); await page.screenshot({ path: SHOT }); }
  ok(errs.length === 0, 'no page errors', errs);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
