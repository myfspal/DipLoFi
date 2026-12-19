// Backwards compatibility: share hashes, cable codes and saved prefs made by the old app must give the
// same mix in the new one. Needs the old app (commit c544109) on OLD and this branch on NEW, both dev servers.
// Usage: OLD=http://localhost:5174/ NEW=http://localhost:5173/ node compat.cjs
const { chromium } = require('playwright');
const OLD = process.env.OLD || 'http://localhost:5174/';
const NEW = process.env.NEW || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'];
let fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail).slice(0, 600)}` : ''}`); };

(async () => {
  const b = await chromium.launch({ args: ARGS });
  const oldCtx = await b.newContext();
  const oldP = await oldCtx.newPage();
  await oldP.goto(OLD);
  await oldP.waitForTimeout(500);

  // 1. Hashes: every station, several codes, sliders moved, locks, layer seeds; made and read by the old app.
  const made = await oldP.evaluate(async () => {
    const st = await import('/src/state.ts');
    const out = [];
    let k = 0;
    const r = () => ((Math.sin(++k * 12.9898) * 43758.5453) % 1 + 1) % 1;
    for (const g of st.GENRE_ORDER) {
      for (const seed of ['26-DUBLIN-3592', 'KYOTO-0101', undefined]) {
        const c = st.createDefaultConfig(g, seed);
        c.energy = Math.round(r() * 100) / 100; c.journey = Math.round(r() * 100) / 100; c.vocals = Math.round(r() * 100) / 100;
        c.locks = { chords: r() > 0.5, drums: r() > 0.5, melody: r() > 0.5 };
        c.ambienceMode = st.AMBIENCE_MODES[Math.floor(r() * 6)];
        c.world = st.WORLD_ORDER[Math.floor(r() * st.WORLD_ORDER.length)];
        c.timeOfDay = st.TIMES_OF_DAY[Math.floor(r() * 4)];
        const hash = st.encodeConfigToHash(c);
        out.push({ hash, decoded: st.decodeConfigFromHash(hash) });
      }
    }
    // Both cable-code forms, as typed
    const codes = ['DUBLIN-3592', '26-DUBLIN-3592', 'test-1', ' kyoto 77 '].map((x) => ({ x, s: st.sanitizeSeed(x) }));
    return { out, codes };
  });
  const newP = await (await b.newContext()).newPage();
  await newP.goto(NEW);
  await newP.waitForTimeout(500);
  const read = await newP.evaluate(async (made) => {
    const st = await import('/src/state.ts');
    return { decoded: made.out.map((m) => st.decodeConfigFromHash(m.hash)), codes: made.codes.map((c) => st.sanitizeSeed(c.x)) };
  }, made);
  // Fields added since the old app may appear only at their defaults (an old link cannot have turned them on).
  const ADDED = { onCall: false };
  const sameAsOld = (o, n) => {
    if (!o || !n) return false;
    const m = { ...n };
    for (const [k, v] of Object.entries(ADDED)) if (!(k in o) && m[k] === v) delete m[k];
    return JSON.stringify(o) === JSON.stringify(m);
  };
  const diffs = made.out.map((m, i) => (sameAsOld(m.decoded, read.decoded[i]) ? null : { i, keys: Object.keys({ ...m.decoded, ...read.decoded[i] }).filter((k) => JSON.stringify(m.decoded?.[k]) !== JSON.stringify(read.decoded[i]?.[k])) })).filter((x) => x !== null);
  check(`hashes: ${made.out.length} old hashes decode to the same config`, !diffs.length && made.out.every((m) => m.decoded), diffs);
  check('cable codes: both forms sanitise the same', JSON.stringify(made.codes.map((c) => c.s)) === JSON.stringify(read.codes), [made.codes, read.codes]);

  // 2. A hash link opened in the new app plays that station and code
  for (const i of [0, 20, 47]) {
    const m = made.out[i];
    const p = await (await b.newContext()).newPage();
    await p.goto(NEW + m.hash);
    await p.waitForSelector('#btn-tune-in');
    await p.click('#btn-tune-in');
    await p.waitForTimeout(700);
    const got = await p.evaluate(() => ({ seed: document.querySelector('#hud-seed-label')?.textContent, hash: location.hash }));
    const name = await p.evaluate(async (g) => (await import('/src/state.ts')).GENRES[g].name, m.decoded.genre);
    const tuner = await p.textContent('#tuner-name');
    check(`link ${i}: opens as ${name} ${m.decoded.seed}`, tuner === name && got.seed === m.decoded.seed, { tuner, got });
    await p.context().close();
  }

  // 3. Prefs written by the old app, read by the new one
  await oldP.click('#btn-tune-in');
  await oldP.waitForTimeout(800);
  await oldP.evaluate(() => { const v = document.querySelector('#slider-volume'); if (v) { v.value = '37'; v.dispatchEvent(new Event('input', { bubbles: true })); } });
  await oldP.keyboard.press('t');
  await oldP.keyboard.press(']');
  await oldP.waitForTimeout(1500);
  const oldPrefs = await oldP.evaluate(async () => {
    const st = await import('/src/state.ts');
    const raw = JSON.parse(localStorage.getItem('diplofi:v2'));
    raw.pouches = [{ name: 'Old mix', hash: st.encodeConfigToHash(st.createDefaultConfig('dub', 'OSLO-1234')) }];
    raw.milestones = ['firstSprint'];
    raw.stationsHeard = ['lofi', 'dub', 'jazz'];
    raw.lifetimeSprints = 7;
    localStorage.setItem('diplofi:v2', JSON.stringify(raw));
    return { raw: localStorage.getItem('diplofi:v2'), loaded: st.loadPrefs() };
  });
  const ctx2 = await b.newContext();
  await ctx2.addInitScript((raw) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('diplofi:v2', raw); sessionStorage.setItem('seeded', '1'); } }, oldPrefs.raw);
  const p2 = await ctx2.newPage();
  await p2.goto(NEW);
  await p2.waitForSelector('#btn-tune-in');
  const loadedNew = await p2.evaluate(async () => (await import('/src/state.ts')).loadPrefs());
  // fields added since (optional, with their defaults): lastTasking, audioOnly (FEAT-03), deskTheme (v4 VD1)
  // v5.1: pouchStrays and keepAwake (both off). The old side may already know some of these (when OLD is a later
  // release than c544109), so they are set aside on both sides and their defaults checked on the new side.
  const PREFS_ADDED = ['lastTasking', 'audioOnly', 'deskTheme', 'pouchStrays', 'keepAwake'];
  const { lastTasking, audioOnly, deskTheme, pouchStrays, keepAwake, ...rest } = loadedNew;
  const o = { ...oldPrefs.loaded };
  for (const k of PREFS_ADDED) delete o[k];
  check('prefs: old diplofi:v2 loads to the same values (plus lastTasking, audioOnly off, deskTheme auto, pouchStrays and keepAwake off)', JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]])) === JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]])) && lastTasking === '' && audioOnly === false && deskTheme === 'auto' && pouchStrays === false && keepAwake === false, { o, rest });
  const ui = await p2.evaluate(() => ({ label: document.querySelector('#tune-in-label').textContent, vol: document.querySelector('#slider-volume').value }));
  check('prefs: welcome offers to resume the last station, volume kept', /^Resume /.test(ui.label) && ui.vol === '37', ui);
  await p2.click('#btn-station-list').catch(() => {});
  await p2.click('#btn-tune-in');
  await p2.waitForTimeout(600);
  await p2.click('#btn-station-list');
  await p2.click('#sheet-tab-pouch');
  const pouch = await p2.textContent('#pouch-list');
  check('prefs: old saved mix listed', /Old mix/.test(pouch), pouch);
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
