// Mini player and Diplomatic Passport: every flow by mouse and keyboard, plus screenshots.
// Usage: BASE=http://localhost:5173/ SHOTS=/some/dir node extras.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5173/';
const SHOTS = process.env.SHOTS || '.';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A passport that has been around a while, for the screenshots. */
const RICH = () => {
  const day = 86400000, now = Date.now();
  const hourMin = Array.from({ length: 24 }, (_, h) => (h >= 9 && h <= 17 ? 160 : h >= 20 ? 90 : h < 2 ? 40 : 0));
  return JSON.stringify({
    since: now - 40 * day, seen: now - day, listenedMin: 41 * 60 + 20, hourMin, languageMin: 95, sprints: 37,
    stamped: { lofi: 0, piano: now - 30 * day, bossa: now - 22 * day, jazz: now - 9 * day, synthwave: now - 5 * day, zen: now - 2 * day, liquid: now - day, garage: now - 3 * day, packout: now - 6 * day },
    cities: { DUBLIN: now - 30 * day, NAIROBI: now - 20 * day, LISBON: now - 9 * day, KYOTO: now - 4 * day, OSLO: now - 2 * day, GENEVA: now - day },
    firstCode: '26-DUBLIN-3592', endorsed: { handshake: now - 20 * day, cleared: now - 9 * day, curtailed: now - 3 * day, cancelled: now - 2 * day },
  });
};

async function open(browser, vp, { init, hash = '', coarse = false } = {}) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: coarse, isMobile: coarse });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const log = { errors: [], foreign: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => log.errors.push(String(e).slice(0, 200)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(new URL(BASE).origin) && !/^(data|blob|about):/.test(u)) log.foreign.push(u); });
  await page.goto(BASE + hash);
  await page.waitForSelector('#btn-tune-in');
  await sleep(800);
  return { ctx, page, log };
}
const enter = async (page) => { await page.click('#btn-tune-in'); await sleep(1500); await page.mouse.move(3, 3); };
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('diplofi:passport') || 'null'));
const focusInfo = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName);

async function passportFlows(browser, vp, tag) {
  const { ctx, page, log } = await open(browser, vp, { coarse: vp.width < 900, init: `localStorage.setItem('diplofi:passport', ${JSON.stringify(RICH())})` });
  await enter(page);
  // Mouse: More → Diplomatic Passport.
  await page.click('#btn-more');
  await sleep(250);
  const entry = await page.evaluate(() => { const b = document.getElementById('btn-passport'); return b && !b.hidden && b.textContent.trim(); });
  check(`${tag} passport: entry in More menu`, !!entry && /Diplomatic Passport/.test(entry), entry);
  await page.click('#btn-passport');
  await sleep(400);
  const dlg = await page.evaluate(() => { const r = document.querySelector('.pp-root'); return r && { role: r.getAttribute('role'), modal: r.getAttribute('aria-modal'), inert: document.getElementById('app').hasAttribute('inert'), menuOpen: !document.getElementById('more-menu').hasAttribute('inert') }; });
  check(`${tag} passport: opens as modal dialog, app inert, menu closed`, dlg && dlg.role === 'dialog' && dlg.modal === 'true' && dlg.inert && !dlg.menuOpen, dlg);
  check(`${tag} passport: focus on close button`, /pp-close/.test(await focusInfo(page)), await focusInfo(page));
  const text = await page.evaluate(() => document.querySelector('.pp-root').innerText);
  check(`${tag} passport: rank and next rank from hours`, /First Secretary/.test(text) && /Counselor at 60/.test(text), text.match(/.*Secretary.*/)?.[0]);
  check(`${tag} passport: no streak copy`, !/streak|in a row|longest tour|consecutive/i.test(text));
  check(`${tag} passport: on-file stamp for a station heard before the record`, /ON FILE/i.test(text));
  const overflow = await page.evaluate(() => { const r = document.querySelector('.pp-root'); return { sw: r.scrollWidth, cw: r.clientWidth, docW: document.documentElement.scrollWidth, vw: innerWidth }; });
  check(`${tag} passport: no sideways scroll`, overflow.sw <= overflow.cw + 1 && overflow.docW <= overflow.vw + 1, overflow);
  const small = await page.evaluate(() => [...document.querySelectorAll('.pp-root *')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && el.closest('svg') === null && !el.closest('[aria-hidden="true"]')).map((el) => parseFloat(getComputedStyle(el).fontSize)).filter((s) => s < 12).length);
  check(`${tag} passport: no readable text under 12px`, small === 0, small);
  const targets = await page.evaluate(() => [...document.querySelectorAll('.pp-root button')].filter((b) => !b.closest("[hidden]") && b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return [b.className, Math.round(r.width), Math.round(r.height)]; }));
  const min = vp.width < 900 ? 44 : 36;
  check(`${tag} passport: buttons at least ${min}px`, targets.every(([, w, h]) => w >= min && h >= min), targets);
  await page.screenshot({ path: `${SHOTS}/passport-${tag}.png` });
  const scroller = "[...document.querySelectorAll('.pp-root, .pp-root *')].find((el) => el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) || document.scrollingElement";
  await page.evaluate((s) => eval(s).scrollTo(0, 99999), scroller);
  await sleep(200);
  await page.screenshot({ path: `${SHOTS}/passport-${tag}-foot.png` });
  await page.evaluate((s) => eval(s).scrollTo(0, 0), scroller);

  // Shortcuts wait while it is open.
  const before = await page.evaluate(() => document.getElementById('btn-mute')?.getAttribute('aria-pressed'));
  await page.keyboard.press('m');
  await page.keyboard.press('h');
  await sleep(200);
  const after = await page.evaluate(() => ({ mute: document.getElementById('btn-mute')?.getAttribute('aria-pressed'), zen: document.body.classList.contains('is-zen') || document.body.classList.contains('zen-mode') }));
  check(`${tag} passport: M and H do nothing behind the dialog`, before === after.mute && !after.zen, { before, after });

  // Tab stays inside.
  for (let i = 0; i < 30; i++) await page.keyboard.press("Tab");
  const inside = await page.evaluate(() => !!document.activeElement?.closest('.pp-root'));
  check(`${tag} passport: Tab stays inside`, inside, await focusInfo(page));

  // Burn: ask first; Esc backs out of the question only; Keep keeps; Burn it erases the passport and nothing else.
  const prefsBefore = await page.evaluate(() => localStorage.getItem('diplofi:v2'));
  await page.evaluate(() => [...document.querySelectorAll('.pp-root .burn')].find((b) => b.getClientRects().length).scrollIntoView());
  await page.click('.pp-root .burn:visible');
  await sleep(150);
  const asked = await page.evaluate(() => { const c = [...document.querySelectorAll('.burn-confirm')].find((c) => !c.hidden && c.getClientRects().length); return c && c.innerText; });
  check(`${tag} passport: burn asks first`, !!asked && /Burn it/.test(asked) && /Keep it/.test(asked), asked);
  check(`${tag} passport: focus on Keep it`, /burn-keep/.test(await focusInfo(page)), await focusInfo(page));
  await page.keyboard.press('Escape');
  await sleep(150);
  const stillOpen = await page.evaluate(() => !!document.querySelector('.pp-root') && ![...document.querySelectorAll('.burn-confirm')].find((c) => !c.hidden && c.getClientRects().length));
  check(`${tag} passport: Esc closes the question, not the passport`, stillOpen);
  await page.click('.pp-root .burn:visible');
  await page.keyboard.press('Enter'); // on Keep it
  await sleep(150);
  check(`${tag} passport: Keep it keeps`, (await stored(page))?.listenedMin > 2000);
  await page.click('.pp-root .burn:visible');
  await page.click('.burn-confirm .burn-yes:visible');
  await sleep(300);
  const burnt = await stored(page);
  const prefsAfter = await page.evaluate(() => localStorage.getItem('diplofi:v2'));
  check(`${tag} passport: Burn it erases the record`, burnt && burnt.listenedMin < 1 && !Object.keys(burnt.stamped).length && !Object.keys(burnt.endorsed).length, burnt && { min: burnt.listenedMin, stamped: Object.keys(burnt.stamped) });
  check(`${tag} passport: saved mixes and settings untouched`, prefsBefore === prefsAfter || (JSON.parse(prefsBefore).pouch?.length === JSON.parse(prefsAfter).pouch?.length));
  check(`${tag} passport: focus after burn is inside`, await page.evaluate(() => !!document.activeElement?.closest('.pp-root')), await focusInfo(page));
  await page.screenshot({ path: `${SHOTS}/passport-${tag}-burnt.png` });

  // Esc closes, focus back on More.
  await page.keyboard.press('Escape');
  await sleep(200);
  const closed = await page.evaluate(() => !document.querySelector('.pp-root') && !document.getElementById('app').hasAttribute('inert'));
  check(`${tag} passport: Esc closes, app live again`, closed);
  check(`${tag} passport: focus back on More`, (await focusInfo(page)) === 'btn-more', await focusInfo(page));
  // Keyboard path in: More by keyboard, arrow to the entry, Enter.
  await page.focus('#btn-more');
  await page.keyboard.press('Enter');
  await sleep(250);
  let found = false;
  for (let i = 0; i < 12 && !found; i++) { found = (await focusInfo(page)) === 'btn-passport'; if (!found) await page.keyboard.press('ArrowDown'); }
  await page.keyboard.press('Enter');
  await sleep(300);
  check(`${tag} passport: opens by keyboard from the menu`, found && (await page.evaluate(() => !!document.querySelector('.pp-root'))));
  await page.keyboard.press('Escape');
  await sleep(150);
  // Space still plays/pauses after it closes.
  const playing0 = await page.evaluate(() => document.getElementById('btn-play-pause').getAttribute('aria-label'));
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Space');
  await sleep(400);
  const playing1 = await page.evaluate(() => document.getElementById('btn-play-pause').getAttribute('aria-label'));
  check(`${tag} passport: Space works again after closing`, playing0 !== playing1, { playing0, playing1 });
  check(`${tag} passport: no errors / other-origin requests`, !log.errors.length && !log.foreign.length, log);
  await ctx.close();
}

async function recordFlows(browser) {
  // A brand-new passport is seeded from the old prefs, then fills in from listening.
  const prefs = { volume: 0.5, stationsHeard: ['lofi', 'piano'], lifetimeSprints: 12 };
  const { ctx, page, log } = await open(browser, { width: 1280, height: 800 }, { init: `if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('diplofi:v2', ${JSON.stringify(JSON.stringify(prefs))}); }` });
  await enter(page);
  await sleep(500);
  let r = await stored(page);
  // The record is written within a second of the first change.
  await sleep(1200);
  r = await stored(page);
  check('record: first passport seeded from old prefs (stations, sprints)', r && r.stamped.lofi === 0 && r.stamped.piano === 0 && r.sprints === 12, r && { stamped: r.stamped, sprints: r.sprints });
  check('record: playing station city stamped', r && Object.keys(r.cities).length >= 1 && !!r.firstCode, r && { cities: r.cities, firstCode: r.firstCode });
  await sleep(16500);
  r = await stored(page);
  check('record: listening time counted while playing', r && r.listenedMin > 0.2 && r.listenedMin < 0.6, r && r.listenedMin);
  // Muted: no time counted.
  await page.keyboard.press('m');
  await sleep(1500); // the record is written a second after a change
  const m0 = (await stored(page)).listenedMin;
  await sleep(16500);
  const m1 = (await stored(page)).listenedMin;
  check('record: no time while muted', m1 - m0 < 0.02, { m0, m1 });
  await page.keyboard.press('m');
  // Leaving a station within ten seconds.
  await page.keyboard.press(']');
  await sleep(2500);
  await page.keyboard.press(']');
  await sleep(1500);
  r = await stored(page);
  check('record: CANCELLED for leaving within ten seconds', r && r.endorsed.cancelled > 0);
  // All three locks.
  await page.click('#btn-customize');
  await sleep(400);
  await page.click('#tab-sound');
  await sleep(200);
  if (await page.evaluate(() => document.getElementById('btn-fine-tune').getAttribute('aria-expanded') !== 'true')) await page.click('#btn-fine-tune');
  await sleep(300);
  for (const k of ['chords', 'drums', 'melody']) { await page.evaluate((k) => document.querySelector(`[data-lock="${k}"]`).scrollIntoView(), k); await page.click(`[data-lock="${k}"]`); }
  await sleep(1300);
  r = await stored(page);
  check('record: CLEARED BY EVERYONE for three locks', r && r.endorsed.cleared > 0);
  for (const k of ['chords', 'drums', 'melody']) await page.click(`[data-lock="${k}"]`);
  await page.keyboard.press('Escape');
  await sleep(300);
  // Twenty new variations (N key).
  await page.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 20; i++) { await page.keyboard.press('n'); await sleep(120); }
  await sleep(1300);
  r = await stored(page);
  check('record: OVERTAKEN BY EVENTS after twenty variations', r && r.endorsed.overtaken > 0, r && Object.keys(r.endorsed));
  check('record: new stations stamped with a date', r && Object.values(r.stamped).filter((v) => v > 0).length >= 1 && r.stamped.lofi === 0, r && r.stamped);
  // Reset a sprint before it is done.
  await page.keyboard.press('t');
  await sleep(2200);
  await page.click('#btn-customize');
  await sleep(300);
  await page.evaluate(() => document.getElementById('btn-timer-reset').click());
  await sleep(1300);
  r = await stored(page);
  check('record: CURTAILED for resetting a running sprint', r && r.endorsed.curtailed > 0);
  check('record: no handshake without a link', r && !r.endorsed.handshake);
  check('record: nothing in diplofi:v2 renamed or added by the passport', await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('diplofi:v2')); return !('passport' in p) && !('listenedMin' in p); }));
  check('record: no errors / other-origin requests', !log.errors.length && !log.foreign.length, log);
  await ctx.close();

  // A shared link earns the handshake; a month away earns Home leave.
  const away = JSON.stringify({ since: Date.now() - 90 * 86400000, seen: Date.now() - 40 * 86400000, listenedMin: 10, hourMin: Array(24).fill(0), stamped: {}, cities: {}, endorsed: {} });
  const two = await open(browser, { width: 1280, height: 800 }, { hash: '#v=' + Buffer.from('x').toString('base64'), init: `localStorage.setItem('diplofi:passport', ${JSON.stringify(away)})` });
  // A valid shared hash: make one from the app's own share link.
  await two.page.goto(BASE);
  await two.page.waitForSelector('#btn-tune-in');
  const hash = await two.page.evaluate(async () => { try { const st = await import('/src/state.ts'); return st.encodeConfigToHash(st.createDefaultConfig('jazz', '26-KYOTO-1234')); } catch { return null; } });
  await two.ctx.close();
  if (hash) {
    const three = await open(browser, { width: 1280, height: 800 }, { hash, init: `if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s','1'); localStorage.setItem('diplofi:passport', ${JSON.stringify(away)}); }` });
    await enter(three.page);
    await sleep(1300);
    const r3 = await stored(three.page);
    check('record: HANDSHAKE ACCEPTED for opening a shared link', r3 && r3.endorsed.handshake > 0, r3 && r3.endorsed);
    check('record: HOME LEAVE after a month away', r3 && r3.endorsed.homeleave > 0);
    check('record: shared link city stamped', r3 && r3.cities.KYOTO > 0, r3 && r3.cities);
    await three.ctx.close();
  } else console.log('SKIP handshake (no dev modules on this server)');
}

async function miniFlows(browser, vp, tag, { noPip }) {
  const init = noPip ? 'delete window.documentPictureInPicture; Object.defineProperty(window, "documentPictureInPicture", { value: undefined });' : undefined;
  const { ctx, page, log } = await open(browser, vp, { init, coarse: vp.width < 900 });
  await enter(page);
  const btn = await page.evaluate(() => { const b = document.getElementById('btn-popout'); const r = b.getBoundingClientRect(); return { hidden: b.hidden, label: b.textContent.trim(), visible: r.width > 0 && getComputedStyle(b).display !== 'none' }; });
  check(`${tag} mini: button in the bar`, !btn.hidden, btn);
  if (!btn.visible) { console.log(`NOTE ${tag} mini: bar button not shown at this width`, btn); }
  const hasPip = await page.evaluate(() => !!window.documentPictureInPicture);
  let pipPage = null;
  if (hasPip && !noPip) {
    const waiter = ctx.waitForEvent('page', { timeout: 4000 }).catch(() => null);
    await page.click('#btn-popout');
    pipPage = await waiter;
  } else if (btn.visible) await page.click('#btn-popout');
  else await page.evaluate(() => document.getElementById('btn-popout').click());
  await sleep(600);
  const docked = await page.evaluate(() => ({ dock: !!document.querySelector('.mini-dock'), cls: document.body.classList.contains('mini-docked'), barVis: getComputedStyle(document.querySelector('.dock-wrapper') || document.body).visibility }));
  if (pipPage) {
    check(`${tag} mini: floating window opened`, true);
    const p2 = pipPage;
    await sleep(500);
    const info = await p2.evaluate(() => ({ name: document.querySelector('[data-mini=name]')?.textContent, sheets: document.styleSheets.length, w: innerWidth, h: innerHeight, bg: getComputedStyle(document.body).backgroundColor }));
    check(`${tag} mini: window shows the station, styles loaded`, !!info.name && info.sheets > 0 && info.bg !== 'rgba(0, 0, 0, 0)', info);
    // Headless Chromium draws the window at the page's size: set the sizes a real window would have.
    await p2.setViewportSize({ width: 340, height: 150 });
    await sleep(200);
    await p2.screenshot({ path: `${SHOTS}/mini-window-${tag}.png` });
    const fits = await p2.evaluate(() => [...document.querySelectorAll('.mini button, .mini-name')].filter((el) => el.getClientRects().length).every((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
    check(`${tag} mini: everything fits 340x150`, fits);
    await p2.setViewportSize({ width: 340, height: 56 });
    await sleep(200);
    const strip = await p2.evaluate(() => ({ prev: getComputedStyle(document.querySelector('[data-mini=prev]')).display, fits: [...document.querySelectorAll('.mini button, .mini-name')].filter((el) => el.getClientRects().length).every((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5; }) }));
    check(`${tag} mini: folds into a 56px strip`, strip.prev === 'none' && strip.fits, strip);
    await p2.screenshot({ path: `${SHOTS}/mini-strip-${tag}.png` });
    await p2.setViewportSize({ width: 340, height: 150 });
    await p2.click('[data-mini=play]');
    await sleep(400);
    check(`${tag} mini: pause from the window`, await page.evaluate(() => document.getElementById('btn-play-pause').getAttribute('aria-label') === 'Play'));
    await p2.keyboard.press('Space');
    await sleep(400);
    check(`${tag} mini: Space in the window plays`, await page.evaluate(() => document.getElementById('btn-play-pause').getAttribute('aria-label') === 'Pause'));
    await p2.click('[data-mini=back]');
    await sleep(400);
    check(`${tag} mini: Return to post closes the window`, p2.isClosed());
  } else {
    check(`${tag} mini: docks in the page${noPip ? ' (no PiP)' : ' (PiP refused)'}`, docked.dock && docked.cls, docked);
    check(`${tag} mini: playing bar put away`, docked.barVis === 'hidden', docked);
    check(`${tag} mini: focus on its play button`, await page.evaluate(() => document.activeElement?.dataset.mini === 'play'));
    const box = await page.evaluate(() => { const r = document.querySelector('.mini').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight }; });
    check(`${tag} mini: dock on screen`, box.l >= 0 && box.t >= 0 && box.r <= box.vw && box.b <= box.vh, box);
    const targets = await page.evaluate(() => [...document.querySelectorAll('.mini button')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.mini, Math.round(r.width), Math.round(r.height)]; }));
    const min = vp.width < 900 ? 44 : 36;
    check(`${tag} mini: buttons at least ${min}px`, targets.every(([, w, h]) => w >= min && h >= min), targets);
    const n0 = await page.evaluate(() => document.querySelector('[data-mini=name]').textContent);
    await page.click('[data-mini=next]');
    await sleep(800);
    const n1 = await page.evaluate(() => document.querySelector('[data-mini=name]').textContent);
    check(`${tag} mini: next station from the dock`, n0 !== n1, { n0, n1 });
    await page.click('[data-mini=play]');
    await sleep(400);
    const lab = await page.evaluate(() => document.querySelector('[data-mini=play]').getAttribute('aria-label'));
    check(`${tag} mini: pause from the dock`, lab === 'Play', lab);
    await page.click('[data-mini=mute]');
    await sleep(200);
    check(`${tag} mini: mute from the dock`, await page.evaluate(() => document.querySelector('[data-mini=mute]').getAttribute('aria-pressed') === 'true'));
    await page.click('[data-mini=mute]');
    await page.click('[data-mini=play]');
    await page.keyboard.press('t');
    await sleep(1500);
    const sprint = await page.evaluate(() => { const s = document.querySelector('[data-mini=sprint]'); return !s.hidden && s.textContent; });
    check(`${tag} mini: sprint countdown shows`, !!sprint && /\d+:\d\d/.test(sprint), sprint);
    await page.screenshot({ path: `${SHOTS}/mini-dock-${tag}.png` });
    await page.keyboard.press('t');
    await page.focus('[data-mini=back]');
    await page.keyboard.press('Enter');
    await sleep(500);
    const back = await page.evaluate(() => ({ dock: !!document.querySelector('.mini-dock'), cls: document.body.classList.contains('mini-docked'), focus: document.activeElement?.id }));
    check(`${tag} mini: Return to post restores the bar`, !back.dock && !back.cls, back);
    check(`${tag} mini: focus back where it came from`, back.focus === 'btn-popout' || (!btn.visible && back.focus === 'btn-play-pause'), back);
  }
  check(`${tag} mini: no errors / other-origin requests`, !log.errors.length && !log.foreign.length, log);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const only = process.env.ONLY;
  if (!only || only === 'passport') {
    for (const [w, h] of [[1440, 900], [1366, 768], [390, 844], [320, 568], [844, 390]]) await passportFlows(browser, { width: w, height: h }, `${w}x${h}`);
  }
  if (!only || only === 'record') await recordFlows(browser);
  if (!only || only === 'mini') {
    await miniFlows(browser, { width: 1440, height: 900 }, '1440x900', { noPip: false });
    for (const [w, h] of [[1440, 900], [844, 390], [390, 844]]) await miniFlows(browser, { width: w, height: h }, `${w}x${h}-dock`, { noPip: true });
  }
  await browser.close();
  const fails = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
