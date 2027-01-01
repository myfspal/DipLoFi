// v6 Embassy Window, Night Train, The Residence, Rain Corridor, Visa Window and Packout Day: what happens there and when (visuals/sceneEvents.ts, run by
// hand on a fast clock), reduced motion, the Passport's ids and stamps and the dispatches; then each scene in the
// running app, with every event drawn and no console or page errors.
//   npm run dev -- --port 5173      (restart it after editing source)
//   node docs/v6/test-scripts/v6-scenes.cjs [http://localhost:5173/]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('PASS', m); } else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 600)); } };
const WORLDS = [['studyWindow', 0], ['nightTrain', 7], ['residence', 13], ['rainCorridor', 9], ['visaWindow', 11], ['packout', 14]];

function watch(page) {
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/GL Driver Message|WebGL/.test(m.text())) errs.push(m.text()); });
  return errs;
}

async function logic(browser) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(BASE);
  const r = await page.evaluate(async () => {
    const S = await import('/src/visuals/sceneEvents.ts');
    const E = await import('/src/encounters.ts');
    const P = await import('/src/passport.ts');
    const D = await import('/src/dispatches.ts');
    const run = (w, hours, { tod = 2, rain = false, still = false } = {}) => {
      const s = new S.SceneEvents();
      const out = { starts: [], gaps: [], seen: [], lines: [], moved: false };
      s.onSeen = (id) => out.seen.push(id); s.onLine = (l) => out.lines.push(l);
      s.enter(w);
      let was = null, idle = 0, pose = 0;
      for (let t = 0; t < hours * 3600; t += 0.25) {
        s.update(0.25, tod, rain, still);
        const id = s.active.id;
        if (id && !was) { out.starts.push(id); out.gaps.push(idle); idle = 0; pose = s.uni[1]; }
        if (id && still && s.uni[1] !== pose) out.moved = true;
        if (!id) idle += 0.25;
        was = id;
      }
      return out;
    };
    const res = { worlds: {}, bad: [], said: {} };
    for (const [w, list] of Object.entries(S.SCENE_EVENTS)) {
      for (const e of list) if (!(e.seen < e.dur && e.pose < e.dur && e.lines.length && E.ENCOUNTER_IDS.includes(e.id))) res.bad.push(e.id);
      const rain = w === 'rainCorridor'; // its umbrellas need rain
      res.worlds[w] = { ids: list.filter((e) => !e.rare && e.ok({ td: 2, rain })).map((e) => e.id), // what suits a clear evening (Rain Corridor: a wet one)
        night: run(w, 5, { rain }), dayRain: run(w, 5, { tod: 0, rain: true }), still: run(w, 5, { still: true, rain }) };
      localStorage.clear();
      const pp = new P.Passport({ stationsHeard: [], lifetimeSprints: 0 });
      const stamp = { studyWindow: 'window', nightTrain: 'train', residence: 'residence', rainCorridor: 'corridor', visaWindow: 'visaroom', packout: 'packout' }[w];
      list.slice(1).filter((e) => !e.rare).forEach((e) => pp.encountered(e.id));
      const early = stamp in pp.get().endorsed;
      pp.encountered(list[0].id);
      res.worlds[w].stamp = !early && stamp in pp.get().endorsed;
      const m = new Set();
      for (let i = 0; i < 3000; i++) m.add(D.pickDispatch({ genre: 'lofi', config: { drumsLevel: 0.6, rain: 0, ambienceMode: 'off', pianoVoice: 'rhodes', world: w, weather: 'clear' } }));
      res.said[w] = [...m];
    }
    res.shut = [...new Set(run('visaWindow', 3, { tod: 3 }).starts)].sort(); // after hours
    // the very rare ones: only when armed, once, with a stamp of their own; and again if cut short
    res.rares = [['studyWindow', 'windowCourier', 'windowcourier'], ['nightTrain', 'trainTunnel', 'traincourier'], ['packout', 'packoutCourier', 'packoutcourier']].map(([w, k, stamp]) => {
      const s = new S.SceneEvents(); const got = [];
      s.onSeen = (id) => got.push(id); s.armRare(k); s.enter(w);
      for (let t = 0; t < 7200; t += 0.25) s.update(0.25, 2, false, false);
      localStorage.clear();
      const pp = new P.Passport({ stationsHeard: [], lifetimeSprints: 0 }); pp.encountered('rare:' + k);
      const c = new S.SceneEvents(); c.enter(w); c.force(S.SCENE_EVENTS[w].find((e) => e.rare).kind); c.update(1, 2, false, false); c.enter(null);
      return { k, first: got[0], times: got.filter((x) => x === 'rare:' + k).length, unarmed: res.worlds[w].night.seen.some((x) => x.startsWith('rare:')), stamp: stamp in pp.get().endorsed, again: c.armed };
    });
    // WEATHERED / TOGETHER: the flight's four kinds of chapter; INBOX ZERO: every chapter of the desk's day
    const C = await import('/src/visuals/cloudSeaStory.ts');
    const fly = (reduced) => {
      const f = new C.CloudSeaStory(); let n = 0, at = 0, now = 0, z = 0; f.onAllSeen = () => { n++; at = f.sessionSec / 60; };
      for (const k of [1, 2, 3, 9, 10, 11]) f.progs.set(k, {});
      while (f.sessionSec < 5400) { now += 500; if (!reduced) z += 0.1; f.update(now, z, reduced, 'GENEVA-BRIEFING-042', 0.3); }
      return { n, at };
    };
    res.fly = [fly(false), fly(true)];
    const K = await import('/src/visuals/deskInbox.ts');
    const d = new K.DeskInbox({ seed: 'GENEVA-BRIEFING-042', lowPower: false, weather: 'clear' });
    let days = 0; d.onWholeDay = () => days++;
    d.commit = () => {}; d.schedule = () => {}; d.renderAll = () => {}; // its clock, by hand
    const loop = d.story.loop; const half = [];
    for (let t = 0; t < loop * 2.2; t += 5) { d.t += 5; d.step(); if (Math.abs(t - loop * 0.8) < 2.5) half.push(days); }
    res.desk = { days, half, loopMin: Math.round(loop / 60) };
    d.root.remove();
    const cut = new S.SceneEvents(); const seen = []; cut.onSeen = (id) => seen.push(id);
    cut.enter('studyWindow'); cut.force(5); for (let i = 0; i < 30; i++) cut.update(0.1, 1, false, false);
    cut.update(0.1, 1, true, false); for (let i = 0; i < 30; i++) cut.update(0.1, 1, true, false);
    res.cut = { active: cut.active.id, seen };
    // Rain Corridor: nothing begins while something else has the avenue, and umbrellas need rain
    const held = new S.SceneEvents(); held.enter('rainCorridor'); held.update(1e4, 1, true, false, true); const whileHeld = held.active.id; held.update(1, 1, true, false, false);
    const M = await import('/src/visuals/rcMotorcade.ts');
    const mot = (still) => { const m = new M.RcMotorcade(); const out = { seen: [], at: new Set(), max: 0, heldFor: 0 }; m.onSeen = (id) => out.seen.push(id); m.arm(); for (let t = 0; t < 600; t += 0.25) { m.update(0.25, still, t < 300); if (t < 300) out.heldFor = Math.max(out.heldFor, m.uni[0]); if (m.uni[0] > 0) out.at.add(m.uni[1]); out.max = Math.max(out.max, m.uni[0]); } return { ...out, at: out.at.size, end: m.uni[0] }; };
    res.corridor = { whileHeld, after: held.active.id, dry: run('rainCorridor', 5).starts.includes('corridor:umbrellas'), moving: mot(false), still: mot(true) };
    cut.enter(null); cut.update(1e4, 1, false, false); res.elsewhere = cut.active.id;
    localStorage.clear();
    return res;
  });
  ok(r.bad.length === 0, 'every event has its Passport id, a caption and its moments inside its length', r.bad);
  for (const [w] of WORLDS) {
    const x = r.worlds[w], n = x.ids.length;
    ok(new Set(x.night.starts.slice(0, n)).size === n, `${w}: of an evening each comes once before any comes twice`, x.night.starts.slice(0, n + 2));
    ok(x.night.starts.every((k, i, a) => !i || k !== a[i - 1]), `${w}: never the same twice running`);
    ok(x.night.gaps[0] >= 119 && x.night.gaps[0] <= 241 && x.night.gaps.slice(1).every((g) => g >= 359 && g <= 601), `${w}: the first in 2 to 4 minutes, then every 6 to 10`, x.night.gaps.slice(0, 5));
    ok(!x.dayRain.starts.some((k) => /fireworks|plane|lanterns|dance|flicker|kite/.test(k)) && x.dayRain.starts.length > 20, `${w}: a rainy dawn has only what suits it`, [...new Set(x.dayRain.starts)]);
    ok(new Set(x.still.starts).size === n && !x.still.moved && x.still.seen.length >= x.still.starts.length - 1, `${w}: reduced motion shows still pictures, filed all the same`);
    ok(x.stamp, `${w}: its stamp comes with the last one`);
  }
  ok(r.shut.join() === 'visa:guard,visa:polisher' && !r.worlds.visaWindow.night.starts.some((k) => r.shut.includes(k)), 'visaWindow: only the polisher and the guard come after hours, and only then', r.shut);
  for (const x of r.rares) ok(x.first === `rare:${x.k}` && x.times === 1 && !x.unarmed && x.stamp && x.again === x.k, `${x.k}: only when armed, then first and once, with its stamp`, x);
  ok(r.fly.every((f) => f.n === 1 && f.at < 75), 'Above the Weather: its stamp once all four chapters are flown, moving or still', r.fly);
  ok(r.desk.days === 1 && r.desk.half.every((n) => n === 0), 'Inbox Desk: INBOX ZERO once every chapter of the day is sat through', r.desk);
  console.log('    ', JSON.stringify(r.fly), JSON.stringify(r.desk));
  ok(r.cut.active === null && r.cut.seen.length === 0, 'rain stops the paper plane: it fades and is not filed', r.cut);
  const c = r.corridor;
  ok(c.whileHeld === null && c.after && !c.dry, 'Rain Corridor: an event waits for the motorcade or a corner, and umbrellas for rain', c);
  ok(c.moving.at > 20 && c.still.at === 1 && [c.moving, c.still].every((m) => m.seen.join() === 'rare:motorcade' && m.max === 1 && m.end === 0 && m.heldFor === 0), 'the motorcade waits its turn; under reduced motion it is one still picture, filed all the same', c);
  ok(r.elsewhere === null, 'nothing happens in a scene without events here');
  ok(r.said.studyWindow.some((l) => /plant on the sill/.test(l)) && !r.said.nightTrain.some((l) => /plant on the sill/.test(l)), 'each scene has its own dispatches, and only there');
}

// Endless Range: a launch is captioned on the page as it is filed
async function range(browser) {
  const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  const errs = watch(page);
  await page.goto(BASE + '#v=' + Buffer.from(JSON.stringify({ s: 'GENEVA-BRIEFING-042', g: 'lofi', sc: 'endlessRange' })).toString('base64url'));
  await page.click('#btn-tune-in');
  await page.waitForFunction(() => window.__renderer?.activeWorld === 5, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  for (const [kind, t, line] of [[1, 17.5, 'A launch, far off. Not ours.'], [2, 5.5, 'Fireworks beyond the ridge.']]) {
    await page.evaluate(([k, s]) => { const R = window.__renderer, r = R.rangeEv; R.updateConfig({ ...R.config, weather: 'clear' }); // rain cloud would hide it
      r.force(k); r.t = s; }, [kind, t]);
    const said = await page.waitForFunction((l) => document.body.innerText.includes(l), line, { timeout: 20000 }).then(() => true, () => false);
    ok(said, `endlessRange: "${line}" is shown as it happens`);
  }
  ok(errs.length === 0, 'endlessRange: no console or page errors', errs);
}

async function app(browser, [world, num]) {
  const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  const errs = watch(page);
  await page.goto(BASE + '#v=' + Buffer.from(JSON.stringify({ s: 'GENEVA-BRIEFING-042', g: 'lofi', sc: world })).toString('base64url'));
  await page.click('#btn-tune-in');
  await page.waitForFunction((n) => window.__renderer?.activeWorld === n && window.__renderer.ev, num, { timeout: 30000 });
  await page.waitForTimeout(2500);
  // each event changes the picture, frame against frame at the same moment
  const diffs = await page.evaluate(async (w) => {
    const R = window.__renderer, S = await import('/src/visuals/sceneEvents.ts');
    const draw = R.renderFrame; R.renderFrame = () => {};
    R.governScale = () => {}; R.scale = 1; R.updateConfig({ ...R.config, timeOfDay: 'twilight', weather: w === 'rainCorridor' ? 'rain' : 'clear' }); R.applyCanvasSize();
    const c = R.worldCanvas, gl = c.getContext('webgl2'), at = performance.now();
    const grab = () => { draw.call(R, 0.0001, at); const b = new Uint8Array(c.width * c.height * 4); gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    for (let i = 0; i < 3; i++) draw.call(R, 2, at);
    R.ev.cancel(); const base = grab(), out = {};
    for (const e of S.SCENE_EVENTS[w]) {
      R.ev.cancel(); R.evForce(e.kind, e.pose);
      const b = grab(); let n = 0;
      for (let i = 0; i < b.length; i += 4) if (Math.abs(b[i] - base[i]) + Math.abs(b[i + 1] - base[i + 1]) + Math.abs(b[i + 2] - base[i + 2]) > 24) n++;
      out[e.id] = +(100 * n / (b.length / 4)).toFixed(2);
    }
    R.ev.cancel(); R.renderFrame = draw;
    R.evForce(S.SCENE_EVENTS[w][0].kind, S.SCENE_EVENTS[w][0].seen - 1);
    return out;
  }, world);
  ok(Object.values(diffs).every((d) => d > 0.05), `${world}: every event is on screen (share of pixels changed, %)`, diffs);
  console.log('    ', JSON.stringify(diffs));
  const id = Object.keys(diffs)[0];
  const filed = await page.waitForFunction((k) => k in (JSON.parse(localStorage.getItem('diplofi:passport') || '{}').encounters || {}), id, { timeout: 30000 }).then(() => true, () => false);
  ok(filed, `${world}: ${id} is filed in the Passport`);
  if (world === 'rainCorridor') {
    // six hours of flight without drawing: a corner never cuts an encounter short, and none begins until it is well behind
    const long = await page.evaluate(() => {
      const R = window.__renderer, T = R.journey.rcTurns, draw = R.renderWebGL, seen = R.ev.onSeen, line = R.ev.onLine, turn = R.rcTurnFn;
      R.ev.onSeen = R.ev.onLine = R.rcTurnFn = null;
      R.renderWebGL = () => { R.journey.rainCorridor(0, 0, 0); }; // the turn is stepped in here
      R.ev.cancel(); R.rcMot.arm();
      const out = { events: 0, corners: 0, short: 0, overlap: 0, soon: 0, motorcade: 0 };
      let now = performance.now(), was = null, t = 0, dur = 0, mot = 0, swapped = -1e9;
      for (let i = 0; i < 216000; i++) {
        const c = T.count;
        R.renderFrame(0.1, (now += 100));
        if (T.count !== c) { out.corners++; swapped = i; }
        const id = R.ev.active.id, m = R.rcMot.uni[0] > 0;
        if (id && !was) { out.events++; dur = R.ev.cur.dur; if (i - swapped < 100) out.soon++; }
        if (!id && was && t < dur - 0.3) out.short++;
        if (m && !mot) out.motorcade++;
        if ((id || m) && T.planned) out.overlap++;
        was = id; t = R.ev.active.t; mot = m;
      }
      R.renderWebGL = draw; R.ev.onSeen = seen; R.ev.onLine = line; R.rcTurnFn = turn; R.fadeAlpha = 0;
      return out;
    });
    ok(long.events > 25 && long.corners > 40 && long.motorcade === 1 && !long.short && !long.overlap && !long.soon, 'rainCorridor: corners and encounters keep out of each other\u2019s way for six hours', long);
    console.log('    ', JSON.stringify(long));
    // the stamp for a corner: fly on until one has been taken
    const turned = await page.evaluate(() => { const R = window.__renderer, j = R.journey; R.ev.cancel(); R.rcMot.uni[0] = 0; const c = j.rcTurns.count; j.rcHold = false; j.rcTurns.nextAt = 0; R.renderFrame(0.01, performance.now()); const planned = j.rcTurns.planned; j.cityZ += 60; R.renderFrame(0.01, performance.now()); return { planned, taken: j.rcTurns.count - c }; });
    const stamped = await page.waitForFunction(() => 'detour' in (JSON.parse(localStorage.getItem('diplofi:passport') || '{}').endorsed || {}), null, { timeout: 30000 }).then(() => true, () => false);
    ok(turned.planned && turned.taken === 1 && stamped, 'rainCorridor: taking a corner earns its stamp', turned);
  }
  ok(errs.length === 0, `${world}: no console or page errors`, errs);
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  await logic(browser);
  // two pages at a time: more than that starve each other on a small machine, and clicks time out
  const jobs = [...WORLDS.map((w) => () => app(browser, w)), () => range(browser)];
  await Promise.all([0, 1].map(async () => { while (jobs.length) await jobs.shift()(); }));
  await browser.close();
  console.log(`v6-scenes: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
