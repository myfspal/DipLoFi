const A = require('./' + process.argv[2]), Bf = require('./' + process.argv[3]);
const id = (n) => [n.where, n.string, n.start, n.gain, n.bufLen, n.rate, n.naturalEnd].join('|');
let same = 0, restored = 0, stillSil = 0, newSil = 0, cutChanged = 0, missing = 0, extra = 0, othersDiff = 0, total = 0;
const bySec = {}; const cutEx = [];
for (const seed of Object.keys(A)) {
  const a = A[seed], b = Bf[seed];
  const oa = [...a.others].sort(), ob = [...b.others].sort();
  if (oa.length !== ob.length || oa.some((x, i) => x !== ob[i])) othersDiff++;
  if (a.nodeCount !== b.nodeCount) console.log(seed, 'node count differs', a.nodeCount, b.nodeCount);
  const mb = new Map();
  for (const n of b.notes) { const k = id(n); (mb.get(k) || mb.set(k, []).get(k)).push(n); }
  for (const n of a.notes) {
    total++;
    const l = mb.get(id(n));
    if (!l || !l.length) { missing++; continue; }
    const m = l.shift();
    if (n.silenced && !m.silenced) { restored++; const s = n.where.split('/')[1]; bySec[s] = (bySec[s] || 0) + 1; }
    else if (n.silenced && m.silenced) stillSil++;
    else if (!n.silenced && m.silenced) newSil++;
    else if (n.finalStop !== m.finalStop || JSON.stringify(n.cutBy) !== JSON.stringify(m.cutBy)) { cutChanged++; if (cutEx.length < 6) cutEx.push({ seed, where: n.where, string: n.string, beat: n.beat, before: { stop: n.finalStop, cutBy: n.cutBy }, after: { stop: m.finalStop, cutBy: m.cutBy } }); const k = `beat ${n.beat.toFixed(2)}`; bySec['cut@' + k] = (bySec['cut@' + k] || 0) + 1; }
    else same++;
  }
  for (const l of mb.values()) extra += l.length;
}
console.log({ total, identical: same, restored, stillSilenced: stillSil, newlySilenced: newSil, sameNoteButCutDiffers: cutChanged, missingAfter: missing, extraAfter: extra, seedsWhereNonStringSourcesDiffer: othersDiff });
console.log(bySec); console.log(cutEx.map((x) => JSON.stringify(x)).join('\n'));
