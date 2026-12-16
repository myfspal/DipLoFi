// The Passport's new parts: endorsements as "n of N" with blank, unlabelled spaces; encounter stamps;
// and moving browsers (Copy passport gives a code, Restore passport merges it: higher hours, every stamp
// kept, the code never holds the passport's number, which is a cable code). Dev server only.
// Usage: BASE=http://localhost:5173/ node passport-move.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 500)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const day = 86400000;
const now = Date.now();
const hours = (h) => Array.from({ length: 24 }, (_, i) => (i === h ? 30 : 0));

const A = { since: now - 40 * day, seen: now - day, listenedMin: 600, hourMin: hours(9), languageMin: 0, sprints: 4, stamped: { lofi: now - 30 * day, jazz: now - 10 * day }, cities: { DUBLIN: now - 30 * day }, firstCode: '26-DUBLIN-3592', endorsed: { handshake: now - 20 * day }, encounters: { 'woods:sheep': now - 5 * day } };
const B = { since: now - 10 * day, seen: now - day, listenedMin: 900, hourMin: hours(14), languageMin: 0, sprints: 2, stamped: { lofi: now - 8 * day, dub: now - 2 * day }, cities: { OSLO: now - 8 * day }, firstCode: 'OSLO-1234', endorsed: { cleared: now - 3 * day }, encounters: {} };

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async (rec) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
    await ctx.addInitScript((r) => { if (!sessionStorage.getItem('__s')) { sessionStorage.setItem('__s', '1'); localStorage.clear(); localStorage.setItem('diplofi:passport', JSON.stringify(r)); } }, rec);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(BASE);
    await page.waitForSelector('#btn-tune-in');
    await page.click('#btn-tune-in');
    await sleep(1200);
    await page.mouse.move(3, 3);
    return { ctx, page };
  };
  const openBook = async (page) => {
    await page.click('#btn-more');
    await sleep(250);
    await page.click('#btn-passport');
    await sleep(400);
  };
  const shown = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => el.getClientRects().length > 0).length, sel);
  const clickShown = (page, sel) => page.evaluate((s) => { const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length > 0); if (!el) throw new Error('no ' + s); el.click(); }, sel);
  const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport')));

  // ---- 1. Endorsements: n of N, blank spaces all alike, nothing about how to earn them ----
  const a = await open(A);
  await openBook(a.page);
  const en = await a.page.evaluate(() => {
    const sec = document.querySelector('.pp-root .endorse');
    return { head: sec.querySelector('h3').textContent, cells: sec.querySelectorAll('.endorse-cell').length, blanks: sec.querySelectorAll('.endorse-blank').length, blankText: [...sec.querySelectorAll('.endorse-blank')].map((b) => b.textContent + (b.getAttribute('aria-label') || '')).join(''), text: sec.innerText };
  });
  const N = 19; // with the Inbox Desk burn bag's stamp and the woods' message in a bottle
  ok(/1 of 19/.test(en.head), 'the heading says 1 of 19', en.head);
  ok(en.cells === 1 && en.blanks === N - 1, 'one stamp and seventeen blank spaces', en);
  ok(en.blankText === '', 'the blanks carry no label', en.blankText);
  ok(!/Home leave|month away|Visa Window|Packout|pigeon|motorcade|field log/i.test(en.text), 'nothing says how an unearned stamp is earned', en.text);

  await a.page.keyboard.press('Escape');
  await sleep(300);

  // ---- 2. Copy passport ----
  await openBook(a.page);
  ok((await shown(a.page, '.pp-copy')) === 1 && (await shown(a.page, '.pp-restore')) === 1, 'Copy passport and Restore passport are on screen');
  await clickShown(a.page, '.pp-copy');
  await sleep(500);
  const code = await a.page.evaluate(() => navigator.clipboard.readText());
  const note = await a.page.evaluate(() => [...document.querySelectorAll('.pp-move-note')].find((e) => e.getClientRects().length > 0)?.textContent);
  ok(/^DIPLOFI-PASSPORT-1\.[A-Za-z0-9_-]+\.[0-9a-z]{4}$/.test(code), 'the code is one line of plain characters', code.slice(0, 60));
  ok(/copied/i.test(note || ''), 'it says it was copied', note);
  const body = Buffer.from(code.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
  ok(!/DUBLIN-3592|26-DUBLIN|firstCode|#v=/.test(body), 'the code holds no cable code or link', body.slice(0, 200));
  ok(code.length < 900, 'the code is short', code.length);
  await a.ctx.close();

  // ---- 3. Restore passport in the other browser: a bad code, then the real one ----
  const b = await open(B);
  await openBook(b.page);
  await clickShown(b.page, '.pp-restore');
  await sleep(200);
  const focusBox = await b.page.evaluate(() => document.activeElement?.classList.contains('pp-code'));
  ok(focusBox, 'Restore passport opens a paste box with focus in it');
  await b.page.keyboard.type(code.slice(0, -6));
  await clickShown(b.page, '.pp-restore-yes');
  await sleep(300);
  const bad = await b.page.evaluate(() => [...document.querySelectorAll('.pp-move-note')].find((e) => e.getClientRects().length > 0)?.textContent);
  ok(/not a passport code/i.test(bad || ''), 'a cut-short code is refused, with a reason', bad);
  ok((await stored(b.page)).listenedMin === 900, 'and nothing changes');
  await b.page.evaluate(() => { const t = [...document.querySelectorAll('.pp-code')].find((e) => e.getClientRects().length > 0); t.value = ''; });
  await b.page.evaluate((c) => { const t = [...document.querySelectorAll('.pp-code')].find((e) => e.getClientRects().length > 0); t.value = c; }, code);
  await clickShown(b.page, '.pp-restore-yes');
  await sleep(600);
  const r = await stored(b.page);
  const good = await b.page.evaluate(() => [...document.querySelectorAll('.pp-move-note')].find((e) => e.getClientRects().length > 0)?.textContent);
  ok(/Restored/.test(good || ''), 'it says the passports were merged', good);
  ok(r.listenedMin >= 900 && r.listenedMin < 901, 'hours: the higher of the two', r.listenedMin);
  ok(r.hourMin[9] === 30 && r.hourMin[14] === 30, 'the duty roster from both', r.hourMin);
  ok(r.sprints === 4, 'sprints: the higher of the two', r.sprints);
  ok(['lofi', 'jazz', 'dub'].every((g) => g in r.stamped) && Math.abs(r.stamped.lofi - A.stamped.lofi) < 60000, 'every station stamp kept, with the earlier date', r.stamped);
  ok('DUBLIN' in r.cities && 'OSLO' in r.cities, 'every city kept', r.cities);
  ok(r.endorsed.handshake && r.endorsed.cleared, 'every endorsement kept', r.endorsed);
  ok(r.encounters['woods:sheep'], 'encounters kept', r.encounters);
  ok(r.firstCode === 'OSLO-1234', 'this browser keeps its own passport number', r.firstCode);
  ok(Math.abs(r.since - A.since) < 60000, 'issued: the earlier date', [r.since, A.since]);
  const head = await b.page.evaluate(() => document.querySelector('.pp-root .endorse h3').textContent);
  ok(/2 of 19/.test(head), 'the book shows the merged stamps', head);
  // Esc: the restore box first, then the book
  await clickShown(b.page, '.pp-restore');
  await b.page.keyboard.press('Escape');
  await sleep(200);
  const st = await b.page.evaluate(() => ({ open: !!document.querySelector('.pp-root'), form: [...document.querySelectorAll('.pp-restore-form')].some((f) => !f.hidden) }));
  ok(st.open && !st.form, 'Esc closes the paste box first', st);
  await b.page.keyboard.press('Escape');
  await sleep(200);
  ok(!(await b.page.evaluate(() => !!document.querySelector('.pp-root'))), 'then the passport');

  // ---- 4. Encounter stamps (the record, through the dev module) ----
  const e = await b.page.evaluate(async () => {
    const P = await import('/src/passport.ts');
    localStorage.removeItem('diplofi:passport');
    const p = new P.Passport({ stationsHeard: [], lifetimeSprints: 0 });
    p.encountered('woods:teaCart');
    p.encountered('rare:motorcade');
    const E = await import('/src/encounters.ts');
    const before = !!p.get().endorsed.everything;
    for (const id of E.ENCOUNTER_IDS) if (!id.startsWith('rare:')) p.encountered(id);
    return { sighting: !!p.get().endorsed.sighting, motorcade: !!p.get().endorsed.motorcade, pigeon: !!p.get().endorsed.pigeon, before, everything: !!p.get().endorsed.everything };
  });
  ok(e.sighting, 'a woods encounter earns the courier sighting', e);
  ok(e.motorcade && !e.pigeon, 'a rare encounter earns its own stamp, and only that one', e);
  ok(!e.before && e.everything, 'every regular encounter seen earns one more', e);
  await b.ctx.close();

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  console.log(`passport-move: ${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
