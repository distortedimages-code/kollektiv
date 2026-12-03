// 0.12.0: 808·OVR and SDS·8 through web/kollektiv.wasm: each pad (peak, length), a beat, CPU, WAVs
import fs from 'fs';
import path from 'path';
import { load, render } from './render_test.mjs';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const SR = 44100, spb = SR * 60 / 110 / 4;
const x = await load();
function wav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4); }
  fs.writeFileSync(file, b);
}
export const V808_DEFAULT = [0.4, 0.55, 0.4, 0.3, 0.1, 0.05, 0.3, 0.8,  0.5, 0.5, 0.55, 0.45, 0.15, 0.1, 0.25, 0.7,
  0.5, 0.5, 0.5, 0.5, 0.35, 0.05, 0.25, 0.7,  0.4, 0.5, 0.55, 0.5, 0.5, 0.5, 0.4, 0.6,  0.5, 0.5, 0.5, 0.5, 0.4, 0.5, 0.3, 0.7,
  0.4, 0.12, 0.08, 0.6, 0.5, 0.35, 0.35, 0.75];
export const SDS_DEFAULT = [0.5, 0.715, 0.52, 0.55, 0.45, 0.1, 0.6, 0.8,  0.5, 0.56, 0.57, 0.78, 0.55, 0.6, 0.22, 0.75,
  0.5, 0.765, 0.64, 0.55, 0.55, 0.16, 0.42, 0.75,  0.6, 0.45, 0.2, 0.25, 0.5, 0.4, 0.4, 0.75];
const N8 = ['KICK', 'SNARE', 'CLAP', 'RIM', 'CL HAT', 'OP HAT', 'CYMBAL', 'COWBELL', 'LO TOM', 'MID TOM', 'HI TOM', 'LO CONGA', 'MID CONGA', 'HI CONGA', 'CLAVES', 'MARACAS'];
const NS = ['KICK', 'SNARE', 'HI TOM', 'MID TOM', 'LOW TOM', 'KICK HARD', 'RIM', 'PERC', 'TOM 1', 'TOM 2', 'TOM 3', 'TOM 4', 'TOM 5', 'TOM 6', 'TOM 7', 'TOM 8'];
function setup(m, kp) {
  x.kv_init(SR, 0);
  x.kv_set_g(15, 0); x.kv_set_g(27, 0); x.kv_set_g(26, 0);
  x.kv_set_scale(0b101010110101);
  x.kv_set_machine(0, m);
  kp.forEach((v, i) => x.kv_set_kp(0, i, v));
  x.kv_transport(1);
}
for (const [m, kp, names] of [[13, V808_DEFAULT, N8], [14, SDS_DEFAULT, NS]]) {
  for (let p = 0; p < 16; p++) {
    setup(m, kp);
    const r = render(x, 2, i => { if (i === 0) x.kv_note_on(0, 36 + p, 0.85, 0.1, 0); });
    let last = 0; for (let i = 0; i < r.L.length; i++) if (Math.abs(r.L[i]) > 0.001) last = i;
    console.log((m === 13 ? '808 ' : 'SDS ') + names[p].padEnd(10), 'peak', r.pk.toFixed(3), 'length', (last / SR).toFixed(2) + 's', 'NaN', r.bad);
  }
}
const beat8 = { 0: [0], 3: [0], 4: [1], 6: [4], 7: [0], 8: [4, 7], 10: [0, 4], 12: [1, 2], 14: [4, 5], 2: [4] };
const beatS = { 0: [0], 4: [1], 8: [0], 10: [0], 12: [1], 13: [10], 14: [12], 15: [14] };
for (const [name, m, kp, beat] of [['808', 13, V808_DEFAULT, beat8], ['SDS', 14, SDS_DEFAULT, beatS]]) {
  setup(m, kp);
  const r = render(x, 4.4, i => {
    const s = Math.floor(i / spb), prev = Math.floor((i - 128) / spb);
    if (i === 0 || s !== prev) for (const p of (beat[s % 16] || [])) x.kv_note_on(0, 36 + p, s % 8 === 0 ? 1 : 0.75, 0.1, 0);
  });
  console.log(name.padEnd(4), 'beat peak', r.pk.toFixed(3), 'rms', r.rms.toFixed(4), 'NaN', r.bad, 'cpu', (r.cpu * 100).toFixed(1) + '%');
  wav(path.join(ROOT, 'build/test', 'BEAT_' + name + '.wav'), r.L, r.R);
}
