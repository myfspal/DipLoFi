// Orbital Horizon is retired (23 Dec 2026): links, the last mix, saved mixes and passports that knew it still load.
// Dev server only: node docs/v6/test-scripts/v6-retired.cjs [base]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const HASH = '#v=' + b64({ g: 'dub', s: '26-DUBLIN-35921', b: 118, m: 40, sc: 'orbitalHorizon', t: 'dawn', wt: 'starlight' });
const T = 1700000000000;

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async (hash, store) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await ctx.addInitScript((s) => { if (sessionStorage.getItem('__s')) return; sessionStorage.setItem('__s', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, store);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(BASE + hash, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__renderer);
    await page.waitForTimeout(800);
    return { ctx, page };
  };
  const cfg = (page) => page.evaluate(() => window.__renderer.config);

  // ---- An old link: Far Station, the rest of the mix untouched, and it draws
  {
    const { ctx, page } = await open(HASH, {});
    let c = await cfg(page);
    ok(c.world === 'farStation' && c.genre === 'dub' && c.seed === '26-DUBLIN-35921' && c.bpm === 118 && c.melody === 0.4 && c.timeOfDay === 'dawn', 'an old link opens on Far Station with its own mix', c);
    await page.evaluate(() => document.getElementById('btn-tune-in').click());
    let drawn = false;
    for (let i = 0; i < 60 && !drawn; i++) { await page.waitForTimeout(500); drawn = await page.evaluate(() => { const R = window.__renderer; return R.activeWorld === 16 && !!R.programs.get(16); }); }
    ok(drawn, 'Far Station is on screen');
    ok(await page.evaluate(() => !document.querySelector('[data-world="orbitalHorizon"]') && document.querySelectorAll('[data-world]').length === 17), 'seventeen backdrops in the picker, none of them Orbital Horizon');
    const again = await page.evaluate(async () => { const S = await import('/src/state.ts'); return S.decodeConfigFromHash(S.encodeConfigToHash(window.__renderer.config)).world; });
    ok(again === 'farStation', 'a link made from it says Far Station', again);
    await ctx.close();
  }

  // ---- The last mix and a saved mix
  {
    const { ctx, page } = await open('', { 'diplofi:v2': { volume: 0.5, lastHash: HASH, pouches: [{ name: 'Old orbit', hash: HASH }] } });
    const p = await page.evaluate(async () => { const S = await import('/src/state.ts'); const q = S.loadPrefs(); return { n: q.pouches.length, name: q.pouches[0]?.name, w: S.decodeConfigFromHash(q.pouches[0]?.hash ?? '')?.world, last: S.decodeConfigFromHash(q.lastHash)?.world }; });
    ok(p.n === 1 && p.name === 'Old orbit' && p.w === 'farStation' && p.last === 'farStation', 'a saved mix and the last mix are kept and open on Far Station', p);
    ok((await cfg(page)).world === 'farStation', 'the last mix comes back on Far Station', (await cfg(page)).world);
    await ctx.close();
  }

  // ---- Passports
  {
    const { ctx, page } = await open('', {});
    const r = await page.evaluate(async (T) => {
      const P = await import('/src/passport.ts'); const E = await import('/src/encounters.ts');
      const K = 'diplofi:passport', known = { stationsHeard: [], lifetimeSprints: 0 };
      const rec = (ids) => ({ since: T, seen: T, listenedMin: 60, hourMin: new Array(24).fill(0), languageMin: 0, sprints: 3, stamped: {}, cities: {}, firstCode: '', endorsed: { handshake: T }, encounters: Object.fromEntries(ids.map((k) => [k, T])) });
      const load = (ids) => { localStorage.setItem(K, JSON.stringify(rec(ids))); return new P.Passport(known); };
      const regular = E.ENCOUNTER_IDS.filter((k) => !k.startsWith('rare:'));
      const some = load(['space:meteors', 'space:satellite', 'space:box']);
      const code = some.exportCode();
      const out = { kept: Object.keys(some.get().encounters).sort(), stamp: some.get().endorsed.handshake, sprints: some.get().sprints, early: 'everything' in some.get().endorsed };
      some.flush(); out.stored = Object.keys(JSON.parse(localStorage.getItem(K)).encounters).length;
      localStorage.removeItem(K);
      const other = new P.Passport(known); out.restored = other.restoreCode(code); out.moved = Object.keys(other.get().encounters).sort();
      out.allButRetired = 'everything' in load(regular).get().endorsed; // was two short before: complete now
      const short = load(regular.slice(1)); out.shortEarly = 'everything' in short.get().endorsed; short.encountered(regular[0]); out.shortThen = 'everything' in short.get().endorsed;
      return out;
    }, T);
    const three = JSON.stringify(['space:box', 'space:meteors', 'space:satellite']);
    ok(JSON.stringify(r.kept) === three && r.stored === 3 && r.stamp === T && r.sprints === 3 && !r.early, 'a passport keeps the satellite and the meteor shower', r);
    ok(r.restored && JSON.stringify(r.moved) === three, 'and so does its transfer code', r);
    ok(r.allButRetired && !r.shortEarly && r.shortThen, 'the stamp for every encounter does not ask for them', r);
    await ctx.close();
  }
  // ---- The Expired stamp: only for a passport that has one of them, and in no count
  for (const [ids, want] of [[['space:meteors', 'space:box'], 1], [['space:satellite', 'space:meteors'], 1], [['space:box'], 0]]) {
    for (const [width, height] of want ? [[1440, 900], [390, 844]] : [[1440, 900]]) {
      const { ctx, page } = await open('', { 'diplofi:passport': { since: T, seen: Date.now(), listenedMin: 60, hourMin: new Array(24).fill(1), languageMin: 0, sprints: 3, stamped: { lofi: T }, cities: {}, firstCode: '26-DUBLIN-35921', endorsed: { handshake: T, cleared: T, sighting: T }, encounters: Object.fromEntries(ids.map((k) => [k, T])) } });
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.getElementById('btn-tune-in').click());
      await page.waitForTimeout(600);
      await page.evaluate(() => (document.getElementById('btn-bar-passport').hidden ? document.getElementById('btn-passport') : document.getElementById('btn-bar-passport')).click());
      await page.waitForSelector('.pp-root');
      const s = await page.evaluate(async () => {
        const P = await import('/src/passport.ts');
        const x = [...document.querySelectorAll('.endorse-expired')];
        const page = document.querySelector('.page-left').getBoundingClientRect(), t = x[0]?.querySelector('span').getBoundingClientRect();
        return { n: x.length, label: x[0]?.querySelector('svg').getAttribute('aria-label'), sticker: x[0]?.textContent.includes('Expired'), inside: !t || (t.right < page.right && t.left > page.left), head: document.querySelector('.endorse small').textContent, more: document.querySelector('.endorse-more').textContent, total: Object.keys(P.ENDORSEMENTS).length };
      });
      ok(s.n === want && (!want || (s.sticker && s.inside && /Expired/.test(s.label))), `${ids.join(' + ')} at ${width}px: ${want ? 'one Expired stamp' : 'no Expired stamp'}`, s);
      ok(s.head.startsWith(`3 of ${s.total},`) && s.more.startsWith(`${s.total - 3} more`), 'and it is in no count', s);
      if (process.env.SHOTS && want && ids.length === 2) {
        await page.locator('.endorse-expired').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${process.env.SHOTS}/expired-${width}.png` });
      }
      await ctx.close();
    }
  }
  ok(errs.length === 0, 'no console or page errors', errs.slice(0, 3));
  console.log(`v6-retired: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
