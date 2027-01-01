// Zen Garden's two styles (Dec 28 2026): it opens on Spa Calm however you get there (a last visit or a
// link from before the styles existed too), Temple Garden stays for whoever picked it, and switching restarts the piece at the other style's tempo unless the listener has set their own.
//   npm run dev -- --port 5173
//   node docs/v6/test-scripts/v6-zen.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
const SHOT = process.env.SHOT;
const KEY = 'diplofi:v2';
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
      noStyle: [60, 66].map((b) => S.decodeConfigFromHash('#v=' + btoa(JSON.stringify({ s: code, g: 'zen', b })))).map((c) => [c.stationStyle, c.bpm]),
      differ: S.compositionChanged(spa, temple), others: S.GENRE_ORDER.filter((g) => g !== 'zen' && S.createDefaultConfig(g).stationStyle !== 'classic'),
      bossa: S.compositionChanged(S.createDefaultConfig('bossa', code), { ...S.createDefaultConfig('bossa', code), stationStyle: 'alt' }),
      chords: [chords(spa), chords(temple)],
    };
  });
  ok(s.spa[0] === 'alt' && s.spa[1] === 52, 'the station opens on Spa Calm at 52 BPM', s.spa);
  ok(s.shared[0] === 'alt' && s.shared[1] === 'classic' && s.shared[2] === 60, 'a link keeps either style', s.shared);
  ok(s.noStyle.join() === 'alt,52,alt,66', "a link from before the styles opens on Spa Calm, keeping a tempo the listener chose", s.noStyle);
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
  ok(b.hash.sv === 'temple' && b.hash.b === 60 && b.on[1] === 'true', 'Temple Garden brings its 60 BPM', b);
  ok(c.hash.sv === 'alt' && c.hash.b === 52 && c.on[0] === 'true', 'Spa Calm brings back 52', c);
  await page.evaluate(() => { const e = document.getElementById('slider-bpm'); if (e) { e.value = '64'; e.dispatchEvent(new Event('input', { bubbles: true })); } });
  await page.waitForTimeout(500);
  const d = await press(1);
  ok(d.hash.b === 64, "a tempo of the listener's own is left alone", d.hash);
  if (SHOT) { await press(0); await page.keyboard.press('c'); await page.waitForTimeout(1200); await page.evaluate(() => document.querySelector('[data-station-mode]').scrollIntoView({ block: 'center' })); await page.waitForTimeout(500); await page.screenshot({ path: SHOT }); }

  // Every way into the station. PREFS: a last visit, as the app saves it.
  const visit = async (lastMix) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(String(e)));
    if (lastMix) await p.addInitScript(([k, h]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ lastHash: h })); }, [KEY, '#v=' + Buffer.from(JSON.stringify(lastMix)).toString('base64url')]);
    await p.goto(BASE);
    await p.waitForSelector('#btn-tune-in');
    await p.click('#btn-tune-in');
    await p.waitForTimeout(900);
    return p;
  };
  const mix = (p) => p.evaluate(() => { const h = JSON.parse(atob(location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/'))); return `${h.g} ${h.sv} ${h.b} ${document.querySelector('[data-station-mode="0"]').classList.contains('is-active')}`; });
  const click = async (p, sel) => { await p.evaluate((q) => document.querySelector(q).click(), sel); await p.waitForTimeout(700); };
  const old = await visit({ s: 'OSLO-DEMARCHE-908', g: 'zen', b: 60 });
  await old.evaluate(() => document.getElementById('slider-bpm').dispatchEvent(new Event('input', { bubbles: true })));
  await old.waitForTimeout(500);
  ok((await mix(old)) === 'zen alt 52 true', 'a last visit saved before the styles existed reopens on Spa Calm', await mix(old));
  await click(old, '[data-station-mode="1"]');
  await old.reload(); await old.waitForSelector('#btn-tune-in'); await old.click('#btn-tune-in'); await old.waitForTimeout(900);
  ok((await mix(old)) === 'zen temple 60 false', 'Temple Garden, once picked, is still there after a reload', await mix(old));
  await click(old, '#stations-sheet [data-genre="lofi"]'); await click(old, '#stations-sheet [data-genre="zen"]');
  ok((await mix(old)) === 'zen alt 52 true', 'picking the station again opens Spa Calm', await mix(old));
  await click(old, '#stations-sheet [data-genre="ambient"]'); await click(old, '#btn-next-station');
  ok((await mix(old)) === 'zen alt 52 true', 'the next-station arrow opens Spa Calm', await mix(old));
  await click(old, '#stations-sheet [data-genre="lofi"]'); await click(old, '#sheet-panel-tasking [data-tasking="decompress"]');
  ok((await mix(old)) === 'zen alt 52 true', 'its tasking opens Spa Calm', await mix(old));
  const surprises = await page.evaluate(async () => {
    const S = await import('/src/state.ts');
    const st = new S.Store(S.createDefaultConfig('zen'), S.loadPrefs(), false);
    let n = 0, temple = 0;
    for (let i = 0; i < 1500; i++) { st.randomizeAll(); const c = st.get().config; if (c.genre === 'zen') { n++; if (!S.isSpa(c)) temple++; } }
    return { n, temple };
  });
  ok(surprises.n > 20 && surprises.temple === 0, 'Surprise me never lands on Temple Garden', surprises);
  ok(errs.length === 0, 'no page errors', errs);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
