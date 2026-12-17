// Every flow in the Night Desk brief, by mouse and by keyboard, at the five viewports.
// Usage: BASE=http://localhost:5173/ node flows.cjs [only-viewport e.g. 390x844]
// Prints one line per check (PASS / FAIL) and a summary; exits 1 on any failure.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const VPS = [[1440, 900], [1366, 768], [390, 844], [320, 568], [844, 390]].filter(([w, h]) => !process.argv[2] || process.argv[2] === `${w}x${h}`);
const results = [];
let vpName = '';
const check = (name, ok, detail = '') => {
  results.push({ vp: vpName, name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${vpName} ${name}${detail ? ` :: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
};

async function fresh(browser, w, h, { touch = false, init = null, hash = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, permissions: ['clipboard-read', 'clipboard-write'] });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const log = { errors: [], foreign: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(new URL(BASE).origin) && !/^(data|blob):/.test(u)) log.foreign.push(u); });
  await page.goto(BASE + hash);
  await page.waitForSelector('#btn-tune-in');
  await page.waitForTimeout(400);
  return { ctx, page, log };
}
const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; }, sel);
const attr = (page, sel, a) => page.getAttribute(sel, a);
const active = (page) => page.evaluate(() => { const a = document.activeElement; return a ? a.id || a.dataset.genre || a.dataset.tasking || a.className || a.tagName : null; });
const has = (page, sel, cls) => page.evaluate(([s, c]) => document.querySelector(s)?.classList.contains(c), [sel, cls]);
const toast = (page) => page.evaluate(() => ({ text: document.querySelector('#toast-text')?.textContent, visible: document.querySelector('#toast')?.classList.contains('is-visible'), action: document.querySelector('#toast-action')?.hidden ? null : document.querySelector('#toast-action')?.textContent }));
const station = (page) => page.textContent('#tuner-name');
const seed = (page) => page.evaluate(() => document.querySelector('#hud-seed-label')?.textContent);
const playing = async (page) => (await attr(page, '#btn-play-pause', 'aria-label')) === 'Pause';
const inView = (r, w, h) => r && r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.r <= w + 0.5 && r.b <= h + 0.5;

async function landing(browser, w, h, touch) {
  const { ctx, page, log } = await fresh(browser, w, h, { touch });
  const tune = await rect(page, '#btn-tune-in');
  check('landing: primary button fully above the fold', inView(tune, w, h), tune);
  check('landing: primary says what it plays', /^Play .+/.test(await page.textContent('#tune-in-label')), await page.textContent('#tune-in-label'));
  await page.keyboard.press('Tab');
  check('landing: primary is first in tab order', (await active(page)) === 'btn-tune-in', await active(page));
  const feat = await page.$$eval('.featured-btn', (bs) => bs.map((b) => { const bl = b.querySelector('.featured-blurb'); const r = bl.getBoundingClientRect(); return { t: b.dataset.tasking, blurb: bl.textContent, vis: r.width > 0 && r.height > 0 && getComputedStyle(bl).visibility !== 'hidden' }; }));
  check('landing: four featured taskings with blurbs visible', feat.length === 4 && feat.every((f) => f.vis && f.blurb), feat.map((f) => f.t));
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('landing: no horizontal overflow', ov <= 0, ov);
  // More taskings and pick a station open the sheet on the right list
  await page.click('#btn-landing-taskings');
  await page.waitForTimeout(300);
  check('landing: "More taskings" opens the tasking list', (await has(page, '#stations-sheet', 'is-open')) && !(await page.$eval('#sheet-panel-tasking', (e) => e.hidden)));
  const stillLanding = !(await page.evaluate(() => document.body.classList.contains('has-entered')));
  check('landing: opening a list does not start playback', stillLanding && !(await playing(page)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('landing: Esc closes the list', !(await has(page, '#stations-sheet', 'is-open')));
  await page.click('#btn-landing-stations');
  await page.waitForTimeout(300);
  check('landing: "or pick a station" opens the station list', (await has(page, '#stations-sheet', 'is-open')) && !(await page.$eval('#sheet-panel-station', (e) => e.hidden)));
  await page.click('#stations-sheet [data-genre="dub"]');
  await page.waitForTimeout(800);
  check('landing: a station picked from the list plays at once', (await playing(page)) && (await station(page)) === 'Dub Techno', await station(page));
  check('landing: sheet closes after the pick', !(await has(page, '#stations-sheet', 'is-open')));
  check('landing: no errors / other-origin requests', !log.errors.length && !log.foreign.length, log);
  await ctx.close();

  // Featured tasking by mouse: plays and the tasking is carried as a label
  {
    const { ctx, page } = await fresh(browser, w, h, { touch });
    const t = await page.$eval('.featured-btn', (b) => ({ id: b.dataset.tasking, name: b.querySelector('.featured-name').textContent }));
    await page.click(`.featured-btn[data-tasking="${t.id}"]`);
    await page.waitForTimeout(800);
    check('tasking (mouse): plays at once', await playing(page));
    const lbl = await page.evaluate(() => { const e = document.querySelector('#tuner-tasking'); return { hidden: e.hidden, text: e.textContent, w: e.getBoundingClientRect().width }; });
    check('tasking: carried as a label in the bar', !lbl.hidden && lbl.w > 0 && lbl.text.includes(t.name), lbl);
    await ctx.close();
  }
  // Keyboard: Tab to a featured tasking, Enter
  {
    const { ctx, page } = await fresh(browser, w, h, { touch });
    let found = false;
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); if ((await page.evaluate(() => document.activeElement?.classList.contains('featured-btn')))) { found = true; break; } }
    check('landing (keyboard): featured taskings reached within 6 Tabs', found);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    check('landing (keyboard): Enter on a tasking plays', await playing(page));
    await ctx.close();
  }
  // Keyboard: Enter on primary
  {
    const { ctx, page } = await fresh(browser, w, h, { touch });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    check('landing (keyboard): Tab, Enter plays', await playing(page));
    await ctx.close();
  }
  // Surprise me / Today's mix from the landing
  for (const id of ['btn-landing-random', 'btn-landing-daily']) {
    const { ctx, page } = await fresh(browser, w, h, { touch });
    await page.click('#' + id);
    await page.waitForTimeout(800);
    check(`landing: ${id} plays at once`, await playing(page));
    await ctx.close();
  }
}

async function playingBar(browser, w, h, touch) {
  const { ctx, page, log } = await fresh(browser, w, h, { touch });
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1200);
  const names = [];
  for (const g of ['liquid', 'stutter', 'jazz', 'packout', 'garage', 'lofi']) {
    // The sheet stays open after a pick (to audition the next): close it to read the bar.
    await page.click('#btn-station-list');
    await page.waitForTimeout(300);
    await page.click(`#stations-sheet [data-genre="${g}"]`);
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    names.push(await page.evaluate(() => {
      const f = (s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { text: e.textContent, clipped: e.scrollWidth > e.clientWidth + 1, w: r.width, vis: r.width > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' }; };
      return { name: f('#tuner-name'), post: f('#tuner-post') };
    }));
  }
  const bad = names.filter((n) => n.name.clipped || n.post.clipped || !n.name.vis || !n.post.vis);
  check('bar: station and post shown in full (6 long names)', !bad.length, bad.map((b) => `${b.name.text}/${b.post.text}`));
  // Overlap between bar controls
  const overlaps = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#control-dock button, #control-dock input, #control-dock .now')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
    const out = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
      const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 1 && oy > 1) out.push(`${els[i].id || els[i].className}×${els[j].id || els[j].className}`);
    }
    return out;
  });
  check('bar: no controls overlap', !overlaps.length, overlaps);
  const barRect = await rect(page, '#control-dock');
  check('bar: inside the viewport', inView(barRect, w, h), barRect);
  // Rest after idle
  await page.mouse.move(5, 5);
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(7000);
  check('rest: bar rests after ~6 s idle', await page.evaluate(() => document.body.classList.contains('is-resting')));
  const slim = await page.evaluate(() => { const e = document.querySelector('#resting-line'); const r = e.getBoundingClientRect(); return { op: getComputedStyle(e).opacity, h: r.height, name: document.querySelector('#slim-name').textContent }; });
  check('rest: resting line shows the station', +slim.op > 0.5 && slim.h > 0 && slim.name.length > 0, slim);
  await page.mouse.move(50, 50);
  await page.waitForTimeout(200);
  check('rest: pointer move wakes the bar', !(await page.evaluate(() => document.body.classList.contains('is-resting'))));
  await page.waitForTimeout(7000);
  await page.keyboard.press('Shift');
  await page.waitForTimeout(200);
  check('rest: a key wakes the bar', !(await page.evaluate(() => document.body.classList.contains('is-resting'))));
  // Never rests with focus inside
  await page.focus('#btn-play-pause');
  await page.waitForTimeout(7000);
  check('rest: never rests with focus in the bar', !(await page.evaluate(() => document.body.classList.contains('is-resting'))));
  await page.evaluate(() => document.activeElement?.blur());
  // Never rests with a panel open
  await page.click('#btn-customize');
  await page.waitForTimeout(7000);
  check('rest: never rests with the drawer open', !(await page.evaluate(() => document.body.classList.contains('is-resting'))));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('esc: closes the drawer', !(await has(page, '#briefing-drawer', 'is-open')));
  // Sprint countdown in the resting line
  await page.keyboard.press('t');
  await page.evaluate(() => document.activeElement?.blur()); // Esc above put focus back on Mix, which holds the bar up
  await page.mouse.move(5, 5);
  await page.waitForTimeout(7200);
  const sp = await page.evaluate(() => ({ resting: document.body.classList.contains('is-resting'), hidden: document.querySelector('#slim-sprint').hidden, count: document.querySelector('#slim-sprint-count').textContent, title: document.title, w: document.querySelector('#slim-sprint').getBoundingClientRect().width }));
  check('rest: sprint countdown stays in the resting line', sp.resting && !sp.hidden && sp.w > 0 && /\d+:\d\d/.test(sp.count), sp);
  check('sprint: tab title carries the countdown', /\d+:\d\d · Sprint/.test(sp.title), sp.title);
  // Zen keeps the countdown
  await page.keyboard.press('h');
  await page.waitForTimeout(500);
  const zen = await page.evaluate(() => ({ zen: document.body.classList.contains('zen-mode'), sprint: !document.querySelector('#zen-sprint').hidden, restore: (() => { const r = document.querySelector('#btn-zen-restore').getBoundingClientRect(); return { w: r.width, h: r.height, op: getComputedStyle(document.querySelector('#btn-zen-restore')).opacity }; })() }));
  check('zen: H hides controls, countdown stays, restore visible', zen.zen && zen.sprint && zen.restore.w > 0 && +zen.restore.op >= 0.9, zen);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('zen: Esc restores the controls', !(await page.evaluate(() => document.body.classList.contains('zen-mode'))));
  await page.keyboard.press('t');
  check('bar: no errors / other-origin requests', !log.errors.length && !log.foreign.length, log);
  await ctx.close();
}

async function surfaces(browser, w, h, touch) {
  const { ctx, page, log } = await fresh(browser, w, h, { touch });
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1000);
  // Mouse: station name opens the stations sheet
  await page.click('#btn-station-list');
  await page.waitForTimeout(400);
  check('stations (mouse): station name opens the sheet', (await has(page, '#stations-sheet', 'is-open')) && (await attr(page, '#btn-station-list', 'aria-expanded')) === 'true');
  const al = await attr(page, '#btn-station-list', 'aria-label');
  check('stations: tuner button names its action', /station/i.test(al || '') && /Lo-Fi Study/.test(al || ''), al);
  const sheet = await rect(page, '#stations-sheet');
  check('stations: sheet inside the viewport', inView(sheet, w, h), sheet);
  await page.click('#sheet-tab-tasking');
  check('stations: tasking tab', !(await page.$eval('#sheet-panel-tasking', (e) => e.hidden)));
  await page.click('#sheet-tab-pouch');
  check('stations: saved mixes tab', !(await page.$eval('#sheet-panel-pouch', (e) => e.hidden)));
  await page.click('#sheet-tab-station');
  await page.click('#btn-close-stations');
  await page.waitForTimeout(300);
  check('stations: close button closes', !(await has(page, '#stations-sheet', 'is-open')));
  // Keyboard: focus the tuner, Enter, active station focused, arrows move, Enter picks, focus returns
  await page.focus('#btn-station-list');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const f1 = await active(page);
  check('stations (keyboard): Enter opens with the playing station focused', f1 === 'lofi', f1);
  await page.keyboard.press('ArrowDown');
  const f2 = await active(page);
  check('stations (keyboard): arrows move within the list', f2 && f2 !== 'lofi', f2);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  check('stations (keyboard): Enter picks and plays', (await station(page)) !== 'Lo-Fi Study' && (await playing(page)), await station(page));
  const t = await toast(page);
  check('undo: station change toast offers Undo', t.visible && t.action === 'Undo', t);
  const stay = await active(page);
  check('stations (keyboard): sheet stays open on the picked row', (await has(page, '#stations-sheet', 'is-open')) && stay !== 'lofi' && stay !== 'btn-station-list', stay);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check('stations (keyboard): Esc closes and returns focus', !(await has(page, '#stations-sheet', 'is-open')) && (await active(page)) === 'btn-station-list', await active(page));
  // Mix drawer by keyboard (C)
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('c');
  await page.waitForTimeout(500);
  check('mix (keyboard): C opens the drawer', await has(page, '#briefing-drawer', 'is-open'));
  const vis = await page.evaluate(() => {
    const v = (s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]'); };
    return { energy: v('#slider-energy'), journey: v('#slider-journey'), atmos: v('[data-ambience="rain"]'), tone: v('#slider-bpm'), fine: document.querySelector('#fine-tune').hidden, save: [...document.querySelectorAll('#panel-sound .section-heading')].some((h) => /Save/.test(h.textContent)) };
  });
  check('mix: Energy, Journey, Atmosphere showing; rest behind Fine-tune; Save & share present', vis.energy && vis.journey && vis.atmos && !vis.tone && vis.fine && vis.save, vis);
  await page.focus('#btn-fine-tune');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('mix (keyboard): Fine-tune opens', !(await page.$eval('#fine-tune', (e) => e.hidden)) && (await attr(page, '#btn-fine-tune', 'aria-expanded')) === 'true');
  const drawer = await rect(page, '#briefing-drawer');
  check('mix: drawer inside the viewport', inView(drawer, w, h), drawer);
  // tabs by arrows
  await page.focus('#tab-sound');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  check('drawer (keyboard): arrow moves to Backdrop tab', !(await page.$eval('#panel-backdrop', (e) => e.hidden)));
  // Laptop saver: first row in Backdrop, whole row toggles
  const lpFirst = await page.evaluate(() => document.querySelector('#panel-backdrop [role="switch"]')?.id);
  check('laptop saver: first control of Backdrop', lpFirst === 'toggle-lowpower', lpFirst);
  const before = await attr(page, '#toggle-lowpower', 'aria-checked');
  const textSel = await page.evaluate(() => { const s = document.querySelector('#toggle-lowpower'); const row = s.closest('.switch-row, label, .toggle-row') || s.parentElement; const t = row.querySelector('.toggle-desc, .toggle-title, span'); const r = (t || row).getBoundingClientRect(); return { x: r.x + 4, y: r.y + r.height / 2 }; });
  await page.mouse.click(textSel.x, textSel.y);
  await page.waitForTimeout(200);
  check('switch: clicking the row text toggles', (await attr(page, '#toggle-lowpower', 'aria-checked')) !== before);
  await page.mouse.click(textSel.x, textSel.y);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // More menu by keyboard; Laptop saver there
  await page.focus('#btn-more');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check('more (keyboard): opens with focus inside', (await has(page, '#more-menu', 'is-open')) && (await page.evaluate(() => document.querySelector('#more-menu').contains(document.activeElement))));
  const items = [];
  for (let i = 0; i < 6; i++) { items.push(await active(page)); await page.keyboard.press('ArrowDown'); }
  check('more: Laptop saver reachable in the menu', items.includes('menu-lowpower'), items);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('more: Esc closes, focus back on More', !(await has(page, '#more-menu', 'is-open')) && (await active(page)) === 'btn-more', await active(page));
  // Help sheet by ? and closed with Esc; mouse path focus return
  await page.click('#btn-more');
  await page.waitForTimeout(300);
  await page.click('#btn-shortcuts');
  await page.waitForTimeout(400);
  const card = await rect(page, '#shortcuts-card');
  check('help: opens from the menu, card fits the viewport', (await has(page, '#shortcuts-modal', 'is-open')) && card && card.y >= 0 && card.b <= h + 0.5, card);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check('help: Esc closes', !(await has(page, '#shortcuts-modal', 'is-open')));
  await page.keyboard.press('?');
  await page.waitForTimeout(300);
  check('help: ? opens', await has(page, '#shortcuts-modal', 'is-open'));
  await page.keyboard.press('Escape');
  check('surfaces: no errors', !log.errors.length && !log.foreign.length, log);
  await ctx.close();
}

async function undoFlows(browser, w, h, touch) {
  const { ctx, page, log } = await fresh(browser, w, h, { touch });
  await page.click('#btn-tune-in');
  await page.waitForTimeout(1000);
  const s0 = await seed(page);
  // ] then Undo by mouse
  await page.keyboard.press(']');
  await page.waitForTimeout(400);
  const n1 = await station(page);
  await page.click('#toast-action');
  await page.waitForTimeout(400);
  check('undo (mouse): station change undone, same code', (await station(page)) === 'Lo-Fi Study' && (await seed(page)) === s0, [n1, await station(page), await seed(page), s0]);
  // R then Z
  await page.keyboard.press('r');
  await page.waitForTimeout(500);
  const t = await toast(page);
  check('undo: Surprise toast names what was left and offers Undo', /You left/.test(t.text) && t.action === 'Undo', t.text);
  await page.keyboard.press('z');
  await page.waitForTimeout(400);
  check('undo (keyboard): Z undoes Surprise', (await station(page)) === 'Lo-Fi Study' && (await seed(page)) === s0);
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  check('undo: Z again redoes', (await seed(page)) !== s0);
  await page.keyboard.press('z');
  // Reset whole mix with undo
  await page.click('#btn-customize');
  await page.waitForTimeout(400);
  await page.fill('#slider-energy', '90').catch(() => {});
  await page.evaluate(() => { const e = document.querySelector('#slider-energy'); e.value = '90'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(200);
  await page.click('#btn-reset-mix');
  await page.waitForTimeout(300);
  const e1 = await page.$eval('#slider-energy', (e) => e.value);
  const tr = await toast(page);
  check('undo: reset offers Undo', tr.action === 'Undo', tr);
  await page.click('#toast-action');
  await page.waitForTimeout(300);
  const e2 = await page.$eval('#slider-energy', (e) => e.value);
  check('undo: reset undone restores the slider', e1 !== '90' && e2 === '90', [e1, e2]);
  // Invalid cable code
  await page.fill('#input-seed', '!!!');
  await page.click('#btn-apply-seed');
  await page.waitForTimeout(300);
  const err = await page.evaluate(() => ({ hidden: document.querySelector('#seed-error').hidden, text: document.querySelector('#seed-error').textContent }));
  check('errors: invalid cable code says so', !err.hidden && err.text.length > 5, err);
  // Both code forms
  await page.fill('#input-seed', 'DUBLIN-3592');
  await page.click('#btn-apply-seed');
  await page.waitForTimeout(300);
  const sa = await seed(page);
  await page.fill('#input-seed', '26-DUBLIN-3592');
  await page.click('#btn-apply-seed');
  await page.waitForTimeout(300);
  check('codes: both forms apply', /DUBLIN-3592/.test(sa) && /DUBLIN-3592/.test(await seed(page)), [sa, await seed(page)]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // Pouch: save, save same name -> confirm, delete -> undo
  await page.click('#btn-station-list');
  await page.waitForTimeout(300);
  await page.click('#sheet-tab-pouch');
  await page.fill('#input-pouch', 'Test mix');
  await page.click('#btn-save-pouch');
  await page.waitForTimeout(300);
  const c1 = await page.$$eval('#pouch-list .pouch-row, #pouch-list [data-pouch], #pouch-list > *', (e) => e.length);
  await page.fill('#input-pouch', 'Test mix');
  await page.click('#btn-save-pouch');
  await page.waitForTimeout(300);
  check('pouch: saving over a name asks first', !(await page.$eval('#pouch-confirm', (e) => e.hidden)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('pouch: Esc cancels the question', await page.$eval('#pouch-confirm', (e) => e.hidden));
  const del = await page.$('#pouch-list .pouch-delete, #pouch-list [data-pouch-delete], #pouch-list button[aria-label^="Delete"]');
  check('pouch: a saved mix is listed with delete', c1 > 0 && !!del, c1);
  if (del) {
    await del.click();
    await page.waitForTimeout(300);
    const td = await toast(page);
    const c2 = await page.$$eval('#pouch-list > *', (e) => e.length);
    check('pouch: delete offers Undo', td.action === 'Undo', td);
    await page.click('#toast-action');
    await page.waitForTimeout(300);
    const c3 = await page.$$eval('#pouch-list > *', (e) => e.length);
    check('pouch: undo brings it back', c3 > c2, [c1, c2, c3]);
  }
  // toast does not cover the open sheet's controls
  const tRect = await rect(page, '#toast');
  const hit = [];
  for (const sel of ['#sheet-tab-station', '#sheet-tab-tasking', '#sheet-tab-pouch', '#btn-close-stations', '#btn-sheet-random', '#btn-drawer-daily']) {
    const r = await rect(page, sel);
    if (tRect && r && r.w && !(tRect.b <= r.y || tRect.y >= r.b || tRect.r <= r.x || tRect.x >= r.r)) hit.push(sel);
  }
  check('toast: covers none of the open sheet\'s tabs, close or foot buttons', !hit.length, { hit, tRect });
  check('undo flows: no errors', !log.errors.length && !log.foreign.length, log);
  await ctx.close();
}

async function failures(browser, w, h, touch) {
  // Unreadable share link
  {
    const { ctx, page } = await fresh(browser, w, h, { touch, hash: '#v=%%%garbage' });
    await page.waitForTimeout(600);
    const t = await toast(page);
    check('errors: unreadable share link says so', t.visible && /link/i.test(t.text || ''), t);
    await ctx.close();
  }
  // Audio that will not start
  {
    const { ctx, page } = await fresh(browser, w, h, { touch, init: () => { AudioContext.prototype.resume = function () { return Promise.reject(new Error('blocked')); }; Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' }); } });
    await page.click('#btn-tune-in');
    await page.waitForTimeout(1500);
    const t = await toast(page);
    check('errors: audio start failure says so', t.visible && /No sound/.test(t.text || ''), t);
    await ctx.close();
  }
}

async function keys(browser, w, h) {
  const { ctx, page, log } = await fresh(browser, w, h);
  await page.keyboard.press('Space');
  await page.waitForTimeout(1000);
  check('keys: Space from the landing plays', await playing(page));
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  check('keys: Space pauses', !(await playing(page)));
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  await page.keyboard.press('3');
  await page.waitForTimeout(300);
  const s3 = await station(page);
  await page.keyboard.press('Shift+Digit1');
  await page.waitForTimeout(300);
  const s11 = await station(page);
  check('keys: digits and Shift+digit pick stations', s3 !== s11 && s3 && s11, [s3, s11]);
  await page.keyboard.press('m');
  check('keys: M mutes', (await attr(page, '#btn-mute', 'aria-pressed')) === 'true');
  await page.keyboard.press('m');
  const v0 = await page.$eval('#slider-volume', (e) => +e.value);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  check('keys: arrow down lowers volume', (await page.$eval('#slider-volume', (e) => +e.value)) < v0);
  const c0 = await seed(page);
  await page.keyboard.press('n');
  await page.waitForTimeout(300);
  check('keys: N makes a new variation', (await seed(page)) !== c0);
  check('keys: no errors', !log.errors.length, log);
  await ctx.close();
}

async function touchTargets(browser, w, h) {
  const { ctx, page } = await fresh(browser, w, h, { touch: true });
  const measure = (scope) => page.evaluate((scope) => {
    const out = [];
    for (const e of document.querySelectorAll(`${scope} button, ${scope} input, ${scope} select, ${scope} [role="tab"]`)) {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || e.closest('[inert]') || e.closest('[hidden]') || getComputedStyle(e).visibility === 'hidden') continue;
      // a range input's hit area is its box height
      if (r.height < 43.5 || r.width < 43.5) out.push(`${e.id || e.dataset.genre || e.dataset.tasking || e.dataset.ambience || e.className} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return out;
  }, scope);
  const land = await measure('#landing-overlay');
  check('touch: landing targets ≥44px', !land.length, land);
  await page.click('#btn-tune-in');
  await page.waitForTimeout(800);
  const barT = await measure('#control-dock');
  check('touch: bar targets ≥44px', !barT.length, barT);
  await page.click('#btn-station-list');
  await page.waitForTimeout(400);
  const sh = await measure('#stations-sheet');
  check('touch: stations sheet targets ≥44px', !sh.length, sh);
  await page.click('#btn-close-stations');
  await page.click('#btn-customize');
  await page.waitForTimeout(400);
  await page.click('#btn-fine-tune');
  const dr = [];
  for (const tab of ['tab-sound', 'tab-backdrop', 'tab-timer']) { await page.click('#' + tab); await page.waitForTimeout(150); dr.push(...(await measure('#briefing-drawer'))); }
  check('touch: drawer targets ≥44px (all tabs)', !dr.length, dr);
  await page.click('#btn-close-drawer');
  await page.waitForTimeout(300);
  await page.click('#btn-more');
  await page.waitForTimeout(300);
  const mm = await measure('#more-menu');
  check('touch: menu targets ≥44px', !mm.length, mm);
  await ctx.close();
}

async function typeFloor(browser, w, h) {
  const { ctx, page } = await fresh(browser, w, h);
  const small = async (label) => {
    const s = await page.evaluate(() => {
      const out = new Set();
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walk.nextNode())) {
        if (!n.textContent.trim()) continue;
        const e = n.parentElement;
        if (!e || e.closest('[inert]') || e.closest('[hidden]') || e.closest('[aria-hidden="true"]') && !e.closest('#resting-line')) continue;
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(e);
        if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        const fs = parseFloat(cs.fontSize);
        if (fs < 11.95) out.add(`${e.id || e.className || e.tagName} ${fs.toFixed(1)}px "${n.textContent.trim().slice(0, 24)}"`);
      }
      return [...out];
    });
    check(`type: 12px floor (${label})`, !s.length, s);
  };
  await small('landing');
  await page.click('#btn-tune-in');
  await page.waitForTimeout(800);
  await small('bar');
  await page.click('#btn-station-list');
  await page.waitForTimeout(400);
  await small('stations');
  await page.click('#btn-close-stations');
  await page.click('#btn-customize');
  await page.waitForTimeout(400);
  await page.click('#btn-fine-tune');
  for (const tab of ['tab-sound', 'tab-backdrop', 'tab-timer']) { await page.click('#' + tab); await page.waitForTimeout(150); await small(tab); }
  await page.click('#btn-close-drawer');
  await page.keyboard.press('?');
  await page.waitForTimeout(300);
  await small('help');
  // focus ring vs selection
  await page.keyboard.press('Escape');
  await page.click('#btn-station-list');
  await page.waitForTimeout(300);
  await page.focus('#stations-sheet [data-genre="zen"]');
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowDown');
  const ring = await page.evaluate(() => {
    const f = document.activeElement, a = document.querySelector('#stations-sheet [data-genre="lofi"]');
    const fc = getComputedStyle(f), ac = getComputedStyle(a);
    return { focusOutline: `${fc.outlineStyle} ${fc.outlineColor} ${fc.outlineWidth}`, activeBorder: ac.borderColor, activeOutline: `${ac.outlineStyle} ${ac.outlineColor}`, focusBorder: fc.borderColor };
  });
  check('focus ring distinct from selection', ring.focusOutline.startsWith('solid') && !ring.focusOutline.includes(ring.activeBorder), ring);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  for (const [w, h] of VPS) {
    vpName = `${w}x${h}`;
    const touch = w < 900;
    for (const f of [landing, playingBar, surfaces, undoFlows, failures]) {
      try { await f(browser, w, h, touch); } catch (e) { check(`${f.name}: ran to the end`, false, String(e).split("\n").slice(0,12).join(" | ")); }
    }
    try { if (!touch) await keys(browser, w, h); } catch (e) { check('keys: ran', false, String(e).split("\n").slice(0,12).join(" | ")); }
    try { if (touch) await touchTargets(browser, w, h); } catch (e) { check('touch: ran', false, String(e).split("\n").slice(0,12).join(" | ")); }
    try { await typeFloor(browser, w, h); } catch (e) { check('type: ran', false, String(e).split("\n").slice(0,12).join(" | ")); }
  }
  await browser.close();
  const fails = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  process.exit(fails.length ? 1 : 0);
})();
