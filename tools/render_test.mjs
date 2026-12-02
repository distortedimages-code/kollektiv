// Renders each machine (and a small mix) through web/kollektiv.wasm in node: levels, NaNs, CPU; WAVs in build/test.
//   node tools/render_test.mjs
import fs from 'fs';
import path from 'path';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100;

export async function load() {
  const bytes = fs.readFileSync(path.join(ROOT, 'web/kollektiv.wasm'));
  let mem;
  const wasi = { fd_close: () => 0, fd_seek: () => 0, fd_write: () => 0 };
  const { instance } = await WebAssembly.instantiate(bytes, { wasi_snapshot_preview1: wasi });
  const x = instance.exports; mem = x.memory;
  return x;
}

function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4);
    b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4);
  }
  fs.writeFileSync(file, b);
}

// render `sec` seconds, calling events(sampleIndex) at each 128-frame block
export function render(x, sec, events) {
  const N = Math.round(sec * SR), L = new Float32Array(N), R = new Float32Array(N);
  let t0 = performance.now();
  for (let i = 0; i < N; i += 128) {
    events && events(i);
    const n = Math.min(128, N - i);
    x.kv_process(n);
    const l = new Float32Array(x.memory.buffer, x.kv_out_l(), n), r = new Float32Array(x.memory.buffer, x.kv_out_r(), n);
    L.set(l, i); R.set(r, i);
  }
  const ms = performance.now() - t0;
  let pk = 0, rms = 0, bad = 0;
  for (let i = 0; i < N; i++) { const v = Math.abs(L[i]) + 0; if (!isFinite(L[i]) || !isFinite(R[i])) bad++; pk = Math.max(pk, v, Math.abs(R[i])); rms += L[i] * L[i]; }
  return { L, R, pk, rms: Math.sqrt(rms / N), bad, cpu: ms / (sec * 1000) };
}

if (process.argv[1] && process.argv[1].endsWith('render_test.mjs')) {
  const x = await load();
  x.kv_init(SR, 0);
  fs.mkdirSync(path.join(ROOT, 'build/test'), { recursive: true });
  const names = ['EPROM', 'HALO', 'CHOIR', 'TAURUS', 'MUTANT', 'REPLIK8'];
  const spb = SR * 60 / 120 / 4;
  for (let m = 0; m < 5; m++) {
    x.kv_init(SR, 0);
    x.kv_set_machine(0, m);
    if (m === 4) { const k = [0.3, 0.5, 0.3, 0.2, 0.3, 0.4, 0.5, 0.3, 0, 0.3]; k.forEach((v, i) => x.kv_set_kp(0, i, v)); }
    x.kv_set_scale(0b101010110101);     // C major
    x.kv_transport(1);
    const melody = [48, 52, 55, 59, 60, 59, 55, 52];
    const r = render(x, 4.5, i => {
      const s = Math.floor(i / spb), prev = Math.floor((i - 128) / spb);
      if (i === 0 || s !== prev) { if (s % 2 === 0 && s < 32) x.kv_note_on(0, melody[(s / 2) % 8] + (m === 2 ? 12 : 0), 0.9, (m === 1 || m === 2) ? 0 : spb * 1.5 / SR, 0); }
    });
    console.log(names[m].padEnd(8), 'peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
    wav(path.join(ROOT, 'build/test', names[m] + '.wav'), r.L, r.R);
  }
}
