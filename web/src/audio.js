// KOLLEKTIV — the page's side of the engine: the AudioContext at 44.1 kHz (MIFM1's TAURUS is tuned for it), the
// worklet, the samples decoded and sent, and what the worklet reports.
const VERSION = '0.10.0';
export let ctx = null, node = null;
export const live = { tick: null, ready: false, error: null };
const listeners = new Set();
export const onTick = f => { listeners.add(f); return () => listeners.delete(f); };
let recHandler = null, patHandler = null;
export const onRec = f => { recHandler = f; };
export const onPat = f => { patHandler = f; };        // (0.8.0) the pattern the sequencer moved on to

// a silent <audio> element playing alongside: iOS then plays Web Audio even with the ringer switch on silent
function silentWav(sr) {
  const n = sr / 10, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
let silent = null;

export async function start() {
  if (ctx) { if (ctx.state !== 'running') await ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  try { ctx = new AC({ sampleRate: 44100, latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
  ctx.resume && ctx.resume().catch(() => {});
  // (iOS suspends the sound after a call, the lock screen, another app: the next touch wakes it)
  const wake = () => { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); if (silent && silent.paused) silent.play().catch(() => {}); };
  document.addEventListener('pointerdown', wake, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  try { silent = new Audio(silentWav(44100)); silent.loop = true; silent.setAttribute('playsinline', ''); silent.play().catch(() => {}); } catch (e) {}
  const [wasm] = await Promise.all([
    fetch('kollektiv.wasm?v=' + VERSION).then(r => r.arrayBuffer()),
    ctx.audioWorklet.addModule('worklet.js?v=' + VERSION),
  ]);
  const lite = /iPhone|iPod|Android/.test(navigator.userAgent) ? 0 : 0;
  node = new AudioWorkletNode(ctx, 'kollektiv', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { wasm, lite } });
  node.connect(ctx.destination);
  await new Promise((res, rej) => {
    node.port.onmessage = e => {
      const d = e.data;
      if (d.type === 'ready') { live.ready = true; res(); }
      else if (d.type === 'error') { live.error = d.message; rej(new Error(d.message)); }
      else if (d.type === 'tick') { live.tick = d; for (const f of listeners) f(d); }
      else if (d.type === 'rec' || d.type === 'reclen') { recHandler && recHandler(d); }
      else if (d.type === 'pat') { patHandler && patHandler(d); }
    };
  });
  if (ctx.state !== 'running') await ctx.resume();
}

export const send = (msg, transfer) => { if (node) node.port.postMessage(msg, transfer || []); };

// ---- samples: decoded to mono at their own rate (at most 44.1 kHz, at most 30 s), cached by URL
const decoded = new Map();
export async function decode(url) {
  if (decoded.has(url)) return decoded.get(url);
  const p = (async () => {
    const buf = await (await fetch(url)).arrayBuffer();
    return decodeBuffer(buf);
  })();
  decoded.set(url, p);
  try { return await p; } catch (e) { decoded.delete(url); throw e; }
}
// (a sample just decoded on the page: kept, so that its upload's URL is not fetched again)
export function prime(url, s) { decoded.set(url, Promise.resolve(s)); }
export async function decodeBuffer(buf) {
  const c = ctx || new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
  const ab = await new Promise((res, rej) => { const r = c.decodeAudioData(buf.slice(0), res, rej); if (r && r.then) r.then(res, rej); });
  const n = Math.min(ab.length, Math.round(ab.sampleRate * 30));
  const mono = new Float32Array(n);
  for (let ch = 0; ch < ab.numberOfChannels; ch++) { const d = ab.getChannelData(ch); for (let i = 0; i < n; i++) mono[i] += d[i] / ab.numberOfChannels; }
  return { data: mono, rate: ab.sampleRate };
}
// a sample into an engine slot (copied: the cache keeps its own)
export function loadSlot(slot, s, root = 60, ls = 0, le = 0) {
  send({ type: 'sample', slot, data: s.data.slice(), rate: s.rate, root, ls, le });
}
export const sampleRate = () => (ctx ? ctx.sampleRate : 44100);
export { VERSION };
