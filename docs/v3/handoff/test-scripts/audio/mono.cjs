// Per string: is every note stopped by the note that next SOUNDS on that string (or left to ring out)?
const T = require('./' + process.argv[2]);
let ok = 0, bad = 0; const ex = [];
for (const seed of Object.keys(T)) {
  const by = {};
  for (const n of T[seed].notes) (by[n.string] ||= []).push(n);
  for (const [str, l] of Object.entries(by)) {
    l.sort((a, b) => a.start - b.start);
    const tail = str === 'bass' ? 0.1 : 0.09;
    for (let i = 0; i < l.length; i++) {
      const n = l[i], nx = l[i + 1];
      const want = nx && n.naturalEnd > nx.start ? Math.round((nx.start + tail) * 1e6) / 1e6 : n.naturalEnd;
      if (Math.abs(want - n.finalStop) < 2e-6) ok++; else { bad++; if (ex.length < 5) ex.push({ seed, where: n.where, str, start: n.start, finalStop: n.finalStop, want, silenced: n.silenced }); }
    }
  }
}
console.log(process.argv[2], { stoppedByNextSoundingNoteOrRingsOut: ok, other: bad }); for (const e of ex) console.log(JSON.stringify(e));
