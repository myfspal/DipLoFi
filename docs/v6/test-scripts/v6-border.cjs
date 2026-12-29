// v6 The Border's events: what comes down the road and when (visuals/borderPost.ts, run by hand on a fast
// clock), the very rare ones, snow, reduced motion, the captions, the Passport's stamps and the dispatches; then
// the same in the running app at 1280x720 and 390x844, with no console or page errors.
//   npm run dev -- --port 5173      (restart it after editing source)
//   node docs/v6/test-scripts/v6-border.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5173/';
const SHOTS = process.env.SHOTS || '/tmp/v6-shots';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('PASS', m); } else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const link = (extra) => '#v=' + Buffer.from(JSON.stringify({ s: 'GENEVA-BRIEFING-042', g: 'desert', ...extra })).toString('base64url');
fs.mkdirSync(SHOTS, { recursive: true });

function watch(page) {
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/GL Driver Message|WebGL/.test(m.text())) errs.push(m.text()); });
  return errs;
}

async function logic(browser) {
  const page = await (await browser.newContext()).newPage();
  const errs = watch(page);
  await page.goto(BASE);
  const r = await page.evaluate(async () => {
    const B = await import('/src/visuals/borderPost.ts');
    const E = await import('/src/encounters.ts');
    const P = await import('/src/passport.ts');
    const D = await import('/src/dispatches.ts');
    // Run a scene for some hours at 4 steps a second and note what starts, what is filed and what is said.
    const run = (hours, { tod = 1, snow = false, still = false, mist = false, rare = null } = {}) => {
      const s = new B.BorderScene();
      const out = { starts: [], gaps: [], seen: [], lines: [], storms: [], maxOpacity: 0, poseMoved: false };
      s.onSeen = (id) => out.seen.push(id); s.onLine = (l) => out.lines.push(l); s.onStorm = (x) => out.storms.push(x);
      s.resettle(tod);
      if (rare) s.armRare(rare);
      let was = 0, idle = 0, pose = null;
      for (let t = 0; t < hours * 3600; t += 0.25) {
        s.update(0.25, tod, snow, still, mist);
        const k = s.active.kind;
        if (k && !was) { out.starts.push(k); out.gaps.push(idle); idle = 0; pose = s.uni[1]; }
        if (k && still && s.uni[1] !== pose) out.poseMoved = true;
        if (!k) idle += 0.25;
        out.maxOpacity = Math.max(out.maxOpacity, s.uni[3]);
        was = k;
      }
      return out;
    };
    const res = { specs: Object.values(B.BP_SPECS).map((x) => ({ id: x.id, okTimes: x.seen < x.dur && x.pose < x.dur, lines: x.lines.length })), ids: E.ENCOUNTER_IDS.filter((k) => k.startsWith('border:') || ['rare:crown', 'rare:snowLeopard', 'rare:exchange'].includes(k)) };
    res.day = run(3); res.snow = run(3, { snow: true }); res.night = run(3, { tod: 3 }); res.still = run(3, { still: true }); res.mist = run(3, { mist: true }); res.mistNight = run(3, { mist: true, tod: 3 });
    res.dusk = run(0.1, { tod: 2 });
    const came = (k, o) => { const x = run(1.5, { rare: k, ...o }); const id = B.BP_RARE[k]; return { k, first: x.starts.indexOf(id), times: x.starts.filter((y) => y === id).length, filed: x.seen.includes('rare:' + k), before: x.starts.slice(0, 5) }; };
    res.rares = ['crown', 'snowLeopard', 'exchange'].map((k) => ({ day: came(k, {}), snow: came(k, { snow: true }), night: came(k, { tod: 3 }) }));
    // the riders go the way they face: heading against movement over the ground, wherever they are not waiting at the arm
    const { borderRide } = await import('/src/visuals/borderRide.ts');
    res.ride = {};
    for (const k of [B.BP_TRAVELLERS, B.BP_CROWN, B.BP_COURIER]) {
      let worst = 0, jump = 0, prev = null;
      for (let t = 20.5; t < B.BP_SPECS[k].dur; t += 0.05) {
        const r = Array.from(borderRide(k, t, new Float32Array(12)));
        for (const i of [0, 1]) if (prev) {
          const g = (q) => [q[i * 4] / q[i * 4 + 1], 0.9 / q[i * 4 + 1]];
          const [x0, z0] = g(prev), [x1, z1] = g(r), dx = x1 - x0, dz = z1 - z0;
          jump = Math.max(jump, Math.hypot(dx, dz), Math.abs(r[i * 4 + 2] - prev[i * 4 + 2]));
          const waiting = t > (k === B.BP_CROWN ? 41 : 38) && t < (k === B.BP_TRAVELLERS ? 60.5 : k === B.BP_CROWN ? 65.5 : 62.5);
          if (!waiting) worst = Math.max(worst, Math.abs(r[i * 4 + 2] - Math.atan2(-dz, -dx)));
        }
        prev = r;
      }
      res.ride[k] = { worst, jump, last: prev[0] };
    }
    // cut short by the weather: it fades, is not filed, and a rare one comes round again
    const cut = new B.BorderScene(); const seen = []; cut.onSeen = (id) => seen.push(id);
    cut.resettle(1); cut.force(B.BP_TEA); for (let i = 0; i < 40; i++) cut.update(0.1, 1, false, false);
    cut.update(0.1, 1, true, false); const mid = cut.uni[3];
    for (let i = 0; i < 30; i++) cut.update(0.1, 1, true, false);
    res.cut = { mid, kind: cut.active.kind, seen: seen.slice() };
    cut.force(B.BP_CROWN); cut.update(1, 1, false, false); cut.cancel(); res.rearmed = cut.armed;
    // the Passport
    localStorage.clear();
    const pp = new P.Passport({ stationsHeard: [], lifetimeSprints: 0 });
    const reg = E.ENCOUNTER_IDS.filter((k) => k.startsWith('border:'));
    reg.slice(0, -1).forEach((k) => pp.encountered(k)); res.logbookEarly = 'logbook' in pp.get().endorsed;
    pp.encountered(reg[reg.length - 1]); res.logbook = 'logbook' in pp.get().endorsed;
    ['crown', 'snowLeopard', 'exchange'].forEach((k) => pp.encountered('rare:' + k));
    res.rareStamps = ['crown', 'leopard'].every((k) => k in pp.get().endorsed) && !('exchange' in pp.get().endorsed) && 'rare:exchange' in pp.get().encounters;
    const code = pp.exportCode(); localStorage.clear();
    const other = new P.Passport({ stationsHeard: [], lifetimeSprints: 0 }); const counted = []; other.onEarned = (id) => counted.push(id); other.restoreCode(code); const quiet = counted.length === 0; other.endorse('rnr'); other.endorse('rnr'); res.counted = quiet && counted.join() === 'rnr';
    res.restored = ['logbook', 'crown', 'leopard'].filter((k) => k in other.get().endorsed);
    res.wide = Object.entries(P.ENDORSEMENTS).filter(([, e]) => e.lines.some((l) => l.length > 24)).map(([k]) => k);
    // the dispatches
    const ctx = (world, weather, genre = 'desert') => ({ genre, config: { drumsLevel: 0.6, rain: 0, ambienceMode: 'off', pianoVoice: 'rhodes', world, weather } });
    const many = (c, n = 4000) => { const m = new Set(); for (let i = 0; i < n; i++) m.add(D.pickDispatch(c)); return [...m]; };
    res.said = { clear: many(ctx('borderPost', 'clear')), snow: many(ctx('borderPost', 'rain')), away: many(ctx('farStation', 'clear')) };
    localStorage.clear();
    return res;
  });
  const names = (a) => [...new Set(a)].sort((x, y) => x - y).join(',');
  ok(Object.values(r.ride).every((x) => x.worst < 0.12 && x.jump < 0.2 && x.last < -1.2), 'the mules and the camel always walk the way they face, without a jump, and are off the picture at the end', r.ride);
  ok(r.specs.length === 15 && r.specs.every((s) => s.okTimes && s.lines > 0), 'fifteen encounters, each with a caption and its moments inside its length', r.specs);
  ok(r.specs.every((s) => r.ids.includes(s.id)) && r.ids.length === 15, 'each has its Passport id', r.ids);
  ok(names(r.day.starts) === '1,3,4,5,6,7,8,9,14', 'by day everything but the plow, the Milky Way, the flags and the rare ones comes by', names(r.day.starts));
  ok(r.day.starts[0] === 1 && r.day.starts[1] === 1 && r.day.starts[2] !== 1, 'two trucks first, then something else', r.day.starts.slice(0, 6));
  const other = r.day.starts.filter((k) => k !== 1);
  ok(names(other.slice(0, 8)) === '3,4,5,6,7,8,9,14', 'each comes once before any comes twice', other.slice(0, 8));
  ok(r.day.starts.every((k, i, a) => !i || k === 1 || k !== a[i - 1]), 'never the same thing twice running, trucks apart', r.day.starts);
  ok(r.day.gaps[0] < 46 && r.day.gaps.slice(1).every((g) => g >= 149 && g <= 241), 'the first within 45 s, then every 2.5 to 4 minutes', r.day.gaps.slice(0, 8));
  ok(names(r.snow.starts) === '6,10', 'in snow: the plow and the shift change', names(r.snow.starts));
  ok(!r.night.starts.includes(8) && names(r.night.starts) === '1,3,4,5,6,7,9,14,15', 'no goats at midnight, and the Milky Way only then', names(r.night.starts));
  ok(!r.mist.starts.includes(5) && !r.mistNight.starts.includes(15), 'no dust storm in mist, and no Milky Way', names(r.mist.starts));
  ok(r.dusk.starts[0] === 2, 'at dusk the flags come down first', r.dusk.starts);
  ok(names(r.still.starts) === names(r.day.starts) && !r.still.poseMoved && r.still.seen.length === r.still.starts.length, 'reduced motion: the same traffic as still pictures, filed all the same', { s: names(r.still.starts), moved: r.still.poseMoved });
  ok(r.day.seen.length >= r.day.starts.length - 1 && r.day.maxOpacity === 1, 'everything that plays is filed', [r.day.seen.length, r.day.starts.length]);
  const trucks = r.day.lines.filter((l) => /truck|guard|triplicate|Papers in order|Cargo/.test(l)).length;
  ok(r.day.lines.length < r.day.starts.length && trucks > 0, 'captions: not every truck gets one', [r.day.lines.length, r.day.starts.length]);
  ok(r.day.storms.length >= 2 && r.day.storms.every((x, i) => (i % 2 ? x === 0 : x > 0)), 'each storm that starts also ends for the music', r.day.storms);
  for (const { day, snow, night } of r.rares) {
    ok([day, snow, night].every((x) => x.times === 1 && x.filed), `${day.k}: armed, it comes once and is filed, by day, in snow or at night`, { day, snow, night });
    ok(day.first >= 1 && night.first === 1 && snow.first === 0, `${day.k}: after the first truck, or first of all in snow`, { day, snow, night });
  }
  ok(r.cut.mid > 0 && r.cut.mid <= 1 && r.cut.kind !== 9 && !r.cut.seen.includes('border:tea'), 'snow stops the tea: it fades and is not filed', r.cut);
  ok(r.rearmed === 'crown', 'a very rare one cut short comes round again', r.rearmed);
  ok(!r.logbookEarly && r.logbook && r.rareStamps, 'LOGBOOK FULL after the last regular one; the rare ones have their stamps, and the exchange none', r);
  ok(r.restored.length === 3, 'a passport code carries them to another browser', r.restored);
  ok(r.counted, 'restored stamps are not counted, and one earned here is counted once');
  ok(r.wide.length === 0, 'the stamps\' lines are short enough for their frames', r.wide);
  const post = /^(Border guard reporting|Purpose of visit: focus|The arm goes up|The logbook has a column)/, snow = /^(Snow on the pass|Road closed\. The drivers|The fire barrel|Snow day at the border)/;
  ok(r.said.clear.some((l) => post.test(l)) && !r.said.clear.some((l) => snow.test(l)), 'the crossing has its own dispatches, the snow ones only in snow');
  ok(r.said.snow.some((l) => snow.test(l)) && !r.said.away.some((l) => post.test(l) || snow.test(l)), 'and none of them anywhere else');
  ok(!r.said.clear.some((l) => /kick|snare|hi-hat/.test(l)), 'no line about a kick or a snare over a frame drum', r.said.clear.filter((l) => /kick|snare|hi-hat/.test(l)));
  ok(errs.length === 0, 'logic: no errors', errs);
}

async function app(browser, viewport, tag) {
  const ctx = await browser.newContext({ viewport, hasTouch: viewport.width < 900 });
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(BASE + '?rare=snowLeopard' + link({ sc: 'borderPost' }));
  await page.waitForSelector('#btn-tune-in');
  await page.click('#btn-tune-in');
  await page.waitForFunction(() => window.__renderer && window.__renderer.activeWorld === 17, null, { timeout: 30000 });
  await page.waitForFunction(() => /Please have your papers ready/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  const toast = await page.evaluate(() => /Please have your papers ready/.test(document.body.innerText));
  // the Passport saves a few seconds behind
  const filed = (part, key) => page.waitForFunction(([a, b]) => b in (JSON.parse(localStorage.getItem('diplofi:passport') || '{}')[a] || {}), [part, key], { timeout: 30000 }).then(() => true, () => false);
  const first = { toast, armed: await page.evaluate(() => window.__renderer.bp.armed), stamp: await filed('endorsed', 'borderpost') };
  ok(first.toast && first.stamp, `${tag}: arriving stamps the Passport and says where you are`, first);
  ok(first.armed === 'snowLeopard', `${tag}: ?rare= arms one here`, first);
  await page.evaluate(() => window.__renderer.bpForce(8, 23));
  const said = await page.waitForFunction(() => /ate my BCL/.test(document.body.innerText), null, { timeout: 30000 }).then(() => true, () => false);
  const g = { said, filed: await filed('encounters', 'border:goats') };
  ok(g.filed && g.said, `${tag}: the goats are filed and captioned while they are on screen`, g);
  // a full book: every endorsement there is
  await page.evaluate(async () => {
    const P = await import('/src/passport.ts');
    const r = JSON.parse(localStorage.getItem('diplofi:passport'));
    for (const k of Object.keys(P.ENDORSEMENTS)) r.endorsed[k] = Date.now();
    window.__full = JSON.stringify(r);
  });
  const full = await page.evaluate(() => window.__full);
  ok(errs.length === 0, `${tag}: no console or page errors`, errs);
  await ctx.close();
  const c2 = await browser.newContext({ viewport, hasTouch: viewport.width < 900, reducedMotion: 'reduce' });
  const p2 = await c2.newPage();
  const e2 = watch(p2);
  await p2.addInitScript((pp) => { if (!localStorage.getItem('diplofi:passport')) localStorage.setItem('diplofi:passport', pp); }, full);
  await p2.goto(BASE + link({ sc: 'borderPost' }));
  await p2.waitForSelector('#btn-tune-in');
  await p2.click('#btn-tune-in');
  await sleep(2500);
  await p2.evaluate(() => (document.getElementById('btn-bar-passport').hidden ? document.getElementById('btn-passport') : document.getElementById('btn-bar-passport'))?.click());
  await sleep(1200);
  const b = await p2.evaluate(() => {
    const t = (document.querySelector('.pp-root')?.textContent ?? '').toUpperCase();
    const root = document.querySelector('.pp-root');
    const els = [...document.querySelectorAll('.pp-root *')].filter((e) => e.children.length === 0 && /ENTRY PERMITTED|SNOW DAY|NEW ONE ON ORDER|BUT A CROWN|ON FOUR FEET/i.test(e.textContent));
    return { missing: ['ENTRY PERMITTED', 'SNOW DAY', 'NEW ONE ON ORDER', 'BUT A CROWN', 'ON FOUR FEET'].filter((x) => !t.includes(x)), found: els.length, wide: !!root && root.scrollWidth > root.clientWidth + 1 };
  });
  ok(b.missing.length === 0 && !b.wide, `${tag}: a full Passport shows all five new stamps and fits`, b);
  await p2.evaluate(() => { const e = [...document.querySelectorAll('.pp-root *')].filter((x) => x.children.length === 0 && /ENTRY PERMITTED/i.test(x.textContent))[0]; e?.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await p2.screenshot({ path: path.join(SHOTS, `${tag}-border-stamps.png`) });
  ok(e2.length === 0, `${tag}: no errors with a full Passport`, e2);
  await c2.close();
}

/** The storm's sound (audio/shelter.ts): whatever order it is cut in, every node it made is unplugged. */
async function shelter(browser) {
  const page = await browser.newPage();
  await page.goto(BASE);
  const left = await page.evaluate(async () => {
    const { Shelter } = await import('/src/audio/shelter.ts');
    const { createShade } = await import('/src/audio/shadow.ts');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const { connect, disconnect } = AudioNode.prototype;
    const live = new Set();
    AudioNode.prototype.connect = function (...a) { live.add(this); return connect.apply(this, a); };
    AudioNode.prototype.disconnect = function (...a) { live.delete(this); return disconnect.apply(this, a); };
    const run = async (cuts) => {
      const ctx = new AudioContext();
      await ctx.resume();
      const from = ctx.createGain();
      const s = new Shelter(ctx, createShade(ctx, from), ctx.destination, ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate));
      live.clear();
      s.start(85);
      await wait(200);
      const during = live.size;
      await cuts(s, ctx);
      await wait(2800);
      const after = live.size;
      await ctx.close();
      return { during, after };
    };
    const out = {
      once: await run(async (s) => { s.cut(1.5); }),
      twice: await run(async (s) => { s.cut(0.5); await wait(150); s.cut(1.5); }),
      paused: await run(async (s, ctx) => { s.cut(0.5); await wait(600); await ctx.suspend(); s.cut(1.5); await ctx.resume(); }),
      restarted: await run(async (s) => { s.start(85); await wait(150); s.cut(0.5); }),
    };
    Object.assign(AudioNode.prototype, { connect, disconnect });
    return out;
  });
  for (const [how, n] of Object.entries(left)) ok(n.during > 0 && n.after === 0, `the storm's sound is all unplugged after it is cut (${how})`, n);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  await logic(browser);
  await shelter(browser);
  await app(browser, { width: 1280, height: 720 }, 'desktop');
  await app(browser, { width: 390, height: 844 }, 'phone');
  await browser.close();
  console.log(`v6-border: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
