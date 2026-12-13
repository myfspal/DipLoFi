// Scheduled-event trace of PCS Packout on a recording mock context. Math.random is pinned so the
// unseeded touch (human/jitter) is the same whatever order notes are scheduled in.
const path = require('path');
const B = require(path.resolve(process.argv[2]));
const out = process.argv[3];
const { makeCtx, makeBus, makeNoise } = require('./mock.cjs');
Math.random = () => 0.5;
const origSet = Map.prototype.set;
Map.prototype.set = function (k, v) { if (v && typeof v === 'object' && v.src && v.amp && 'end' in v) { v.src.ringKey = k; v.src.amp = v.amp; } return origSet.call(this, k, v); };
const seeds = ['GENEVA-BRIEFING-042', 'LAGOS-ANNEX-317', 'OSLO-DEMARCHE-908', '26-DUBLIN-3592', 'KYIV-1001', 'LIMA-7', 'DUBLIN-3592', '26-TOKYO-0007'];
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const res = {};
for (const seed of seeds) {
  const ctx = makeCtx();
  const bufId = new Map(); let nb = 0;
  const cfg = B.createDefaultConfig('packout', seed);
  const seq = new B.Sequencer(ctx, makeBus(ctx), makeNoise(ctx), {}, cfg, {});
  seq.nextTime = 0.1;
  const bars = [];
  let guard = 0;
  while (seq.chapterIndex < 3 && guard++ < 200000) {
    if (seq.step === 0) {
      const t = seq.nextTime, from = ctx.sources.length;
      seq.scheduleNext();
      const b = seq.barState;
      bars.push({ t, from, sec: b.section.type, chapter: seq.chapterIndex, bar: b.barInSection, chord: b.chord.label });
    } else seq.scheduleNext();
  }
  bars.forEach((b, i) => { b.to = i + 1 < bars.length ? bars[i + 1].from : ctx.sources.length; });
  const beat = 60 / cfg.bpm;
  const notes = [], others = [];
  for (const bar of bars) for (let i = bar.from; i < bar.to; i++) {
    const s = ctx.sources[i];
    if (s.startT === null) continue;
    const where = `${bar.chapter}/${bar.sec}/${bar.bar}`;
    if ("ringKey" in s) {
      const g = s.amp.gain.events;
      const level = g.find((e) => e[0] === 'setValueAtTime');
      const len = s.buffer ? s.buffer.length : 0;
      const last = s.stops[s.stops.length - 1];
      notes.push({ where, chord: bar.chord, string: s.ringKey, beat: r6((s.startT - bar.t) / beat), start: r6(s.startT), gain: r6(level[1]), bufLen: len,
        rate: JSON.stringify(s.playbackRate.events.map((e) => e.map((x) => typeof x === 'number' ? r6(x) : x))),
        naturalEnd: r6(s.stops[0]), finalStop: r6(last), silenced: last <= s.startT,
        cutBy: g.filter((e) => e[0] === 'setTargetAtTime' && e[1] === 0).map((e) => r6(e[2])) });
    } else {
      others.push(JSON.stringify([where, s.kind, r6(s.startT), s.stops.map(r6), s.buffer ? s.buffer.length : 0, "frequency" in s ? s.frequency.value : 0]));
    }
  }
  res[seed] = { notes, others, nodeCount: ctx.nodeCount };
}
require('fs').writeFileSync(out, JSON.stringify(res));
let n = 0, sil = 0; for (const s of seeds) { n += res[s].notes.length; sil += res[s].notes.filter((x) => x.silenced).length; }
console.log(out, 'string/bass notes', n, 'silenced (stopped at or before their start)', sil);
