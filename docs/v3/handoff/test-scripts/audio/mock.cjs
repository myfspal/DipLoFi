// Minimal recording mock of BaseAudioContext for scheduling-order checks (no audio is rendered).
const PARAM_METHODS = ['setValueAtTime','linearRampToValueAtTime','exponentialRampToValueAtTime','setTargetAtTime','setValueCurveAtTime','cancelScheduledValues','cancelAndHoldAtTime'];
function param(v = 0) {
  const p = { value: v, events: [] };
  for (const m of PARAM_METHODS) p[m] = (...a) => { p.events.push([m, ...a]); return p; };
  return p;
}
function node(kind, extra = {}) {
  const n = { kind, connect(x) { return x; }, disconnect() {}, setPeriodicWave() {}, ...extra };
  return new Proxy(n, {
    get(t, k) { if (k in t) return t[k]; if (typeof k === 'symbol' || k === 'then' || k === 'onended') return undefined; t[k] = param(); return t[k]; },
    set(t, k, v) { t[k] = v; return true; },
  });
}
function makeCtx(sampleRate = 48000) {
  const sources = [];
  const bufferLog = [];
  let nodes = 0;
  const src = (kind) => { nodes++; const s = node(kind, { startT: null, stops: [], seq: sources.length, start(t) { this.startT = t ?? 0; }, stop(t) { this.stops.push(t ?? 0); } }); sources.push(s); bufferLog.push({ ev: 'src', at: performance.now() }); return s; };
  const mk = (kind) => () => { nodes++; return node(kind); };
  const ctx = {
    sampleRate, currentTime: 0, destination: node('dest'), sources, bufferLog,
    get nodeCount() { return nodes; },
    createGain: mk('gain'), createBiquadFilter: mk('biquad'), createStereoPanner: mk('panner'), createDelay: mk('delay'),
    createWaveShaper: mk('shaper'), createConvolver: mk('conv'), createDynamicsCompressor: mk('comp'), createAnalyser: mk('an'),
    createOscillator: () => src('osc'), createBufferSource: () => src('buf'), createConstantSource: () => src('const'),
    createPeriodicWave: () => ({}),
    createBuffer(ch, len, sr) {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      bufferLog.push({ ev: 'buffer', len, ch, at: performance.now() });
      return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (c) => data[c] };
    },
  };
  return ctx;
}
function makeBus(ctx) {
  const noop = () => {};
  return {
    ambienceIn: ctx.createGain(), masterGain: ctx.createGain(), analyser: ctx.createAnalyser(),
    newEpoch() { const mix = { wet: {} }; for (const id of ['drums','bass','chords','melody','vocals','fx']) { mix[id] = ctx.createGain(); mix.wet[id] = ctx.createGain(); } return mix; },
    setLayerLevel: noop, setRouting: noop, setWarmth: noop, setTapeGrit: noop, setDelayTimeForBpm: noop, setMasterVolume: noop,
    triggerSidechain: noop, rampChordTone: noop, rampLift: noop,
  };
}
function makeNoise(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  return new Proxy({}, { get: () => b });
}
module.exports = { makeCtx, makeBus, makeNoise };
